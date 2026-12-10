const { analyzeProduct } = require('./analyzerService');

/**
 * Compare two products side-by-side
 */
function compareProducts(productA, productB, userProfile = {}) {
  const analysisA = analyzeProduct(productA.ingredientsText, userProfile);
  const analysisB = analyzeProduct(productB.ingredientsText, userProfile);

  if (!analysisA.success || !analysisB.success) {
    return {
      success: false,
      error: "Could not successfully analyze both products for comparison."
    };
  }

  const scoreDiff = analysisA.safetyScore - analysisB.safetyScore;
  let winner = "Tie";
  let verdictSummary = "Both products have equivalent safety profiles.";

  if (scoreDiff > 3) {
    winner = "Product A";
    verdictSummary = `${productA.name || 'Product A'} is significantly cleaner (+${scoreDiff} pts) with fewer hazardous additives.`;
  } else if (scoreDiff < -3) {
    winner = "Product B";
    verdictSummary = `${productB.name || 'Product B'} is significantly cleaner (+${Math.abs(scoreDiff)} pts) with fewer hazardous additives.`;
  }

  // Find common and unique ingredients
  const namesA = analysisA.ingredients.map(i => i.name.toLowerCase());
  const namesB = analysisB.ingredients.map(i => i.name.toLowerCase());

  const shared = analysisA.ingredients.filter(i => namesB.includes(i.name.toLowerCase()));
  const uniqueToA = analysisA.ingredients.filter(i => !namesB.includes(i.name.toLowerCase()));
  const uniqueToB = analysisB.ingredients.filter(i => !namesA.includes(i.name.toLowerCase()));

  return {
    success: true,
    comparison: {
      productA: {
        name: productA.name || "Product A",
        brand: productA.brand || "Brand A",
        analysis: analysisA
      },
      productB: {
        name: productB.name || "Product B",
        brand: productB.brand || "Brand B",
        analysis: analysisB
      },
      winner,
      scoreDifference: scoreDiff,
      verdictSummary,
      sharedIngredientsCount: shared.length,
      sharedIngredients: shared.map(s => s.name),
      uniqueToA: uniqueToA.map(u => ({ name: u.name, hazard: u.hazardScore })),
      uniqueToB: uniqueToB.map(u => ({ name: u.name, hazard: u.hazardScore }))
    }
  };
}

module.exports = {
  compareProducts
};
