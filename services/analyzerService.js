const fs = require('fs');
const path = require('path');

// Load ingredient database
const ingredientsDbPath = path.join(__dirname, '../database/ingredients.json');
let ingredientsDb = [];
try {
  ingredientsDb = JSON.parse(fs.readFileSync(ingredientsDbPath, 'utf8'));
} catch (err) {
  console.error("Error loading ingredients database:", err);
}

/**
 * Intelligent parsing of ingredient label text
 * Handles parentheses, percentages, multiple separators, and noisy OCR text
 */
function parseIngredients(rawText) {
  if (!rawText || typeof rawText !== 'string') return [];

  // 1. Strip common header phrases
  let cleaned = rawText
    .replace(/(?:INGREDIENTS?|Active Ingredients?|Inactive Ingredients?|Composition|Contains|Other Ingredients?)\s*:?/gi, '')
    .trim();

  // 2. Tokenize while respecting parentheses (don't split commas inside brackets)
  const tokens = [];
  let current = '';
  let parenDepth = 0;

  for (let i = 0; i < cleaned.length; i++) {
    const char = cleaned[i];
    if (char === '(' || char === '[' || char === '{') parenDepth++;
    else if (char === ')' || char === ']' || char === '}') parenDepth = Math.max(0, parenDepth - 1);

    if ((char === ',' || char === ';' || char === '•' || char === '\n' || char === '|') && parenDepth === 0) {
      if (current.trim()) tokens.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  if (current.trim()) tokens.push(current.trim());

  // 3. Clean up individual ingredient strings
  return tokens
    .map(t => t.replace(/^[•\-\*\s]+/, '').replace(/[\.\s]+$/, '').trim())
    .filter(t => t.length > 1 && !/^\d+(\.\d+)?%?$/.test(t));
}

/**
 * Match an extracted ingredient token against scientific database
 */
function matchIngredient(token) {
  const normalized = token.toLowerCase().trim();

  // Try exact match on name
  let match = ingredientsDb.find(ing => ing.name.toLowerCase() === normalized);

  // Try alias match
  if (!match) {
    match = ingredientsDb.find(ing => 
      ing.aliases && ing.aliases.some(alias => normalized === alias.toLowerCase() || normalized.includes(alias.toLowerCase()))
    );
  }

  // Try fuzzy inclusion
  if (!match) {
    match = ingredientsDb.find(ing => {
      const dbName = ing.name.toLowerCase();
      return normalized.includes(dbName) || dbName.includes(normalized);
    });
  }

  if (match) {
    return {
      raw: token,
      matched: true,
      name: match.name,
      hazardScore: match.hazardScore,
      comedogenicScore: match.comedogenicScore,
      category: match.category,
      description: match.description,
      concerns: match.concerns || [],
      babySafe: match.babySafe !== false,
      pregnancySafe: match.pregnancySafe !== false,
      fitnessClean: match.fitnessClean !== false
    };
  }

  // Heuristic assessment for unknown ingredients
  let estimatedCategory = "Cosmetic/Formula Component";
  let estimatedHazard = 2; // default low-moderate
  const concerns = [];
  let comedogenic = 0;

  if (/paraben/i.test(normalized)) {
    estimatedCategory = "Paraben Preservative";
    estimatedHazard = 7;
    concerns.push("Endocrine disruption flag");
  } else if (/sulfate|sulphate/i.test(normalized)) {
    estimatedCategory = "Surfactant / Cleanser";
    estimatedHazard = 4;
    concerns.push("Potential skin and eye irritant");
  } else if (/extract|juice|leaf|flower|root/i.test(normalized)) {
    estimatedCategory = "Botanical Extract";
    estimatedHazard = 1;
  } else if (/oil/i.test(normalized)) {
    estimatedCategory = "Plant/Mineral Oil";
    estimatedHazard = 2;
    comedogenic = 2;
  } else if (/fragrance|parfum|perfume/i.test(normalized)) {
    estimatedCategory = "Scenting Agent";
    estimatedHazard = 8;
    concerns.push("High allergy and contact dermatitis risk");
  } else if (/glycol|alcohol/i.test(normalized)) {
    estimatedCategory = "Alcohol / Solvent";
    estimatedHazard = 3;
  }

  return {
    raw: token,
    matched: false,
    name: token,
    hazardScore: estimatedHazard,
    comedogenicScore: comedogenic,
    category: estimatedCategory,
    description: `Standard formulation ingredient evaluated via INCI nomenclature heuristics.`,
    concerns: concerns,
    babySafe: estimatedHazard <= 3 && !/paraben|fragrance|sulfate/i.test(normalized),
    pregnancySafe: estimatedHazard <= 5 && !/retin|salicyl|paraben/i.test(normalized),
    fitnessClean: estimatedHazard <= 3 && !/sweetener|dye|color/i.test(normalized)
  };
}

/**
 * Weighted Mathematical Hazard & Safety Index Algorithm
 * Evaluates raw list against user persona, allergens, and scientific thresholds
 */
function analyzeProduct(rawIngredientsText, userProfile = {}) {
  const persona = userProfile.persona || 'general'; // 'general', 'baby', 'skincare', 'pregnancy', 'fitness'
  const userAllergens = (userProfile.allergens || []).map(a => a.toLowerCase().trim());

  const tokens = parseIngredients(rawIngredientsText);
  if (tokens.length === 0) {
    return {
      success: false,
      error: "No readable ingredients found in the scanned text. Please ensure the label is clearly visible."
    };
  }

  const analyzedIngredients = tokens.map((token, index) => {
    const item = matchIngredient(token);
    // Position weight: First 5 ingredients represent 80-90% of product volume in FDA labeling laws
    const positionWeight = index < 3 ? 1.5 : index < 7 ? 1.2 : 1.0;
    return { ...item, positionIndex: index + 1, positionWeight };
  });

  // Calculate Weighted Hazard Deduction
  let totalDeductions = 0;
  let highHazardCount = 0;
  let moderateHazardCount = 0;
  let cleanCount = 0;
  let maxComedogenic = 0;

  const detectedAllergens = [];
  const profileWarnings = [];

  analyzedIngredients.forEach(item => {
    const score = item.hazardScore;
    if (score >= 7) highHazardCount++;
    else if (score >= 3) moderateHazardCount++;
    else cleanCount++;

    if (item.comedogenicScore > maxComedogenic) {
      maxComedogenic = item.comedogenicScore;
    }

    // Deduction formula: EWG score > 2 creates penalizing points weighted by formulation placement
    if (score > 2) {
      const hazardFactor = (score - 2) * 2.8;
      totalDeductions += hazardFactor * item.positionWeight;
    }

    // Check user custom allergens
    const itemText = (item.name + ' ' + item.raw).toLowerCase();
    userAllergens.forEach(allergen => {
      if (allergen && itemText.includes(allergen)) {
        if (!detectedAllergens.includes(allergen)) {
          detectedAllergens.push(allergen);
        }
      }
    });

    // Persona-specific evaluations
    if (persona === 'baby' && !item.babySafe) {
      profileWarnings.push({
        ingredient: item.name,
        type: 'baby',
        severity: 'high',
        message: `Caution for Infants: ${item.name} may disrupt delicate baby skin barrier or endocrine systems.`
      });
      totalDeductions += 6 * item.positionWeight;
    }

    if (persona === 'pregnancy' && !item.pregnancySafe) {
      profileWarnings.push({
        ingredient: item.name,
        type: 'pregnancy',
        severity: 'critical',
        message: `Pregnancy Warning: ${item.name} is advised to be avoided during pregnancy/nursing.`
      });
      totalDeductions += 10 * item.positionWeight;
    }

    if ((persona === 'skincare' || persona === 'acne') && item.comedogenicScore >= 3) {
      profileWarnings.push({
        ingredient: item.name,
        type: 'comedogenic',
        severity: item.comedogenicScore >= 4 ? 'high' : 'medium',
        message: `Pore Clogging Alert (Score ${item.comedogenicScore}/5): High likelihood of triggering blackheads or acne breakouts.`
      });
      totalDeductions += item.comedogenicScore * 2;
    }

    if (persona === 'fitness' && !item.fitnessClean) {
      profileWarnings.push({
        ingredient: item.name,
        type: 'fitness',
        severity: 'medium',
        message: `Supplement Purity: Contains additive or artificial compound (${item.name}).`
      });
      totalDeductions += 4 * item.positionWeight;
    }
  });

  // Allergen penalty: If user's specified allergen is found, deduct 20 points
  if (detectedAllergens.length > 0) {
    totalDeductions += detectedAllergens.length * 20;
  }

  // Normalize final safety score between 0 and 100
  let safetyScore = Math.max(5, Math.min(100, Math.round(100 - totalDeductions)));

  // Categorization & Badging
  let ratingGrade = "Clean & Safe";
  let badgeColor = "emerald"; // green
  let statusIcon = "shield-check";

  if (safetyScore < 50 || highHazardCount >= 2 || detectedAllergens.length > 0) {
    ratingGrade = "High Hazard / Toxic Concern";
    badgeColor = "rose"; // red
    statusIcon = "alert-triangle";
  } else if (safetyScore < 80 || highHazardCount === 1 || moderateHazardCount >= 3) {
    ratingGrade = "Moderate Caution";
    badgeColor = "amber"; // yellow/orange
    statusIcon = "alert-circle";
  }

  // Formulate Positive Highlights (e.g., "Paraben Free", "Fragrance Free")
  const fullTextLower = rawIngredientsText.toLowerCase();
  const highlights = [];
  if (!/paraben/i.test(fullTextLower)) highlights.push("Paraben-Free");
  if (!/fragrance|parfum|perfume/i.test(fullTextLower)) highlights.push("Fragrance-Free");
  if (!/sulfate|sulphate|sls|sles/i.test(fullTextLower)) highlights.push("Sulfate-Free");
  if (!/phthalate/i.test(fullTextLower)) highlights.push("Phthalate-Free");
  if (maxComedogenic <= 1) highlights.push("Non-Comedogenic");
  if (!/oxybenzone|octinoxate/i.test(fullTextLower)) highlights.push("Reef-Safe UV");
  if (!/sucralose|aspartame|acesulfame/i.test(fullTextLower) && persona === 'fitness') highlights.push("Artificial Sweetener Free");

  return {
    success: true,
    totalIngredients: analyzedIngredients.length,
    safetyScore,
    ratingGrade,
    badgeColor,
    statusIcon,
    summaryMetrics: {
      cleanCount,
      moderateHazardCount,
      highHazardCount,
      maxComedogenic
    },
    highlights,
    detectedAllergens,
    profileWarnings,
    categorized: {
      safe: analyzedIngredients.filter(i => i.hazardScore <= 2),
      moderate: analyzedIngredients.filter(i => i.hazardScore >= 3 && i.hazardScore <= 6),
      highHazard: analyzedIngredients.filter(i => i.hazardScore >= 7)
    },
    ingredients: analyzedIngredients
  };
}

module.exports = {
  parseIngredients,
  matchIngredient,
  analyzeProduct
};
