const https = require('https');

/**
 * Perform deep contextual AI evaluation via Google Gemini API
 * Fallback to intelligent rule-based synthesis if no API key is configured
 */
async function getGeminiInsights(ingredientsText, analysisResult, userProfile = {}) {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey || apiKey === 'YOUR_GEMINI_API_KEY_HERE') {
    return generateLocalInsights(analysisResult, userProfile);
  }

  const personaPrompt = userProfile.persona 
    ? `User Profile/Persona: ${userProfile.persona} (Allergens to avoid: ${(userProfile.allergens || []).join(', ') || 'None specified'})`
    : 'User Profile: General Consumer';

  const prompt = `
You are TrustLens AI, an expert cosmetic chemist, toxicologist, and health safety evaluator.
Analyze the following product ingredients list:
"""
${ingredientsText}
"""
${personaPrompt}

Pre-computed algorithmic analysis:
- Safety Score: ${analysisResult.safetyScore}/100 (${analysisResult.ratingGrade})
- High Hazard Ingredients: ${analysisResult.categorized.highHazard.map(i => i.name).join(', ') || 'None'}
- Moderate Concern: ${analysisResult.categorized.moderate.map(i => i.name).join(', ') || 'None'}
- Flagged Allergens: ${analysisResult.detectedAllergens.join(', ') || 'None'}

Please provide a concise, high-impact JSON response with this exact schema:
{
  "executiveVerdict": "A 2-sentence clear summary of whether this product is safe, who it is best for, and any major cautions.",
  "dermatologistNote": "Professional scientific observation about the formulation synergy, skin barrier impact, or preservative system.",
  "cleanerAlternatives": ["Suggest 2 cleaner or safer product types / alternative ingredients"],
  "targetedPersonaAdvice": "Specific advice tailored strictly to the user's selected persona.",
  "keyBenefit": "Primary benefit provided by the formulation (e.g., Hydration, Barrier repair, UV defense)",
  "primaryRisk": "Primary risk factor identified (e.g., Allergic contact dermatitis, Endocrine disruption, Pore clogging)"
}
Return ONLY valid raw JSON without markdown code fences or backticks.
`;

  try {
    const postData = JSON.stringify({
      contents: [{
        parts: [{ text: prompt }]
      }],
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 600,
        responseMimeType: "application/json"
      }
    });

    const options = {
      hostname: 'generativelanguage.googleapis.com',
      port: 443,
      path: `/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData)
      }
    };

    const responseText = await new Promise((resolve, reject) => {
      const req = https.request(options, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => resolve(data));
      });
      req.on('error', reject);
      req.write(postData);
      req.end();
    });

    const parsedResponse = JSON.parse(responseText);
    const candidateText = parsedResponse.candidates?.[0]?.content?.parts?.[0]?.text;
    if (candidateText) {
      // Clean possible markdown fences just in case
      const cleaned = candidateText.replace(/```json|```/g, '').trim();
      return JSON.parse(cleaned);
    }
    return generateLocalInsights(analysisResult, userProfile);
  } catch (error) {
    console.warn("Gemini API call failed or timed out, using local expert synthesis:", error.message);
    return generateLocalInsights(analysisResult, userProfile);
  }
}

/**
 * Local AI synthesizer (expert fallback engine)
 */
function generateLocalInsights(analysisResult, userProfile = {}) {
  const { safetyScore, ratingGrade, categorized, detectedAllergens, highlights } = analysisResult;
  const persona = userProfile.persona || 'general';

  let executiveVerdict = "";
  let dermatologistNote = "";
  let primaryRisk = "Minimal toxicological risk detected.";
  let keyBenefit = "Skin conditioning and daily barrier support.";

  if (categorized.safe.length > 0) {
    const heroes = categorized.safe.slice(0, 3).map(i => i.name).join(', ');
    keyBenefit = `Features beneficial nourishing actives including ${heroes}.`;
  }

  if (categorized.highHazard.length > 0) {
    const highNames = categorized.highHazard.map(i => i.name).join(', ');
    primaryRisk = `Contains high-concern compounds: ${highNames}.`;
    executiveVerdict = `Exercise caution: This product scores ${safetyScore}/100 due to presence of flagged chemicals (${highNames}) linked to hormonal or barrier disruption.`;
    dermatologistNote = `Formulation relies on traditional preservative/chemical systems that have modern, cleaner hypoallergenic replacements.`;
  } else if (categorized.moderate.length > 0) {
    const modNames = categorized.moderate.slice(0, 2).map(i => i.name).join(', ');
    primaryRisk = `Potential irritation from ${modNames}.`;
    executiveVerdict = `Moderately balanced formulation (${safetyScore}/100). Safe for regular use, but individuals with reactive skin or sensitive barriers should patch-test first.`;
    dermatologistNote = `Standard commercial grade formulation with stable emollients and controlled active concentrations.`;
  } else {
    executiveVerdict = `Outstanding clean profile (${safetyScore}/100). Formulated with biocompatible ingredients with exceptionally low irritancy index.`;
    dermatologistNote = `Hypoallergenic profile with high lipid compatibility and safe preservation system.`;
  }

  let targetedPersonaAdvice = "Suitable for everyday personal care routines.";
  if (persona === 'baby') {
    targetedPersonaAdvice = analysisResult.profileWarnings.some(w => w.type === 'baby')
      ? "âš ï¸ Not recommended for infant skin: Contains potential irritants or synthetic fragrance unsuited for immature baby skin barriers."
      : "âœ… Baby Safe: Gentle formulation free of aggressive detergents and endocrine-disrupting parabens.";
  } else if (persona === 'skincare' || persona === 'acne') {
    targetedPersonaAdvice = analysisResult.summaryMetrics.maxComedogenic >= 3
      ? "âš ï¸ Acne Trigger: Contains comedogenic oils/esters that may clog pores and induce microcomedones."
      : "âœ… Acne-Safe: Low comedogenic index, unlikely to clog pores or trigger breakouts.";
  } else if (persona === 'pregnancy') {
    targetedPersonaAdvice = analysisResult.profileWarnings.some(w => w.type === 'pregnancy')
      ? "ðŸ›‘ Pregnancy Alert: Contains actives (e.g. retinoids or chemical UV filters) that health authorities advise avoiding during pregnancy/nursing."
      : "âœ… Pregnancy Safe: No teratogenic or high-risk systemic absorption ingredients detected.";
  } else if (persona === 'fitness') {
    targetedPersonaAdvice = analysisResult.profileWarnings.some(w => w.type === 'fitness')
      ? "âš ï¸ Supplement Note: Contains artificial sweeteners or fillers that may trigger gut bloating in sensitive athletes."
      : "âœ… Clean Fuel: Free from banned dyes, excessive artificial sweeteners, and hidden fillers.";
  }

  const cleanerAlternatives = [];
  if (categorized.highHazard.some(i => /paraben/i.test(i.name))) {
    cleanerAlternatives.push("Products preserved with Sodium Benzoate, Potassium Sorbate, or Ethylhexylglycerin");
  }
  if (categorized.highHazard.some(i => /oxybenzone/i.test(i.name))) {
    cleanerAlternatives.push("100% Mineral Non-Nano Zinc Oxide Sunscreens");
  }
  if (analysisResult.summaryMetrics.maxComedogenic >= 3) {
    cleanerAlternatives.push("Non-comedogenic Squalane or Jojoba-based moisturizers");
  }
  if (cleanerAlternatives.length === 0) {
    cleanerAlternatives.push("Fragrance-free barrier repair balms", "Ceramide & Centella soothing serums");
  }

  return {
    executiveVerdict,
    dermatologistNote,
    cleanerAlternatives,
    targetedPersonaAdvice,
    keyBenefit,
    primaryRisk
  };
}

module.exports = {
  getGeminiInsights
};

