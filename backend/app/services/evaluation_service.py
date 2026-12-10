"""
Evaluation & Ablation Study Service (Section 3.10)
Compares Evidence Fusion proportions (30/70, 35/65, 40/60, 50/50) across labeled
product test cases and computes Precision, Recall, F1-score, and Safety-Override Accuracy.
"""

from typing import Dict, Any, List
from sklearn.metrics import accuracy_score, precision_score, recall_score, f1_score
from sqlalchemy.orm import Session

from .review_service import review_engine
from .ingredient_service import assess_ingredients
from .fusion_service import fuse_evidence

# Labeled product evaluation suite (expected_safe_to_buy: True/False)
ABLATION_BENCHMARK_PRODUCTS = [
    {
        "name": "Clean Barrier Moisturizer",
        "ingredients": "Aqua, Glycerin, Ceramide NP, Panthenol, Squalane, Hyaluronic Acid, Allantoin",
        "reviews": [
            {"review_text": "Gentle barrier cream repaired my dry winter cheeks in a week without irritation.", "rating": 5.0, "verified_purchase": True, "helpfulness": 0.9, "reviewer_history": 0.85},
            {"review_text": "Unscented and hydrating, layers smoothly under sunscreen.", "rating": 5.0, "verified_purchase": True, "helpfulness": 0.8, "reviewer_history": 0.80},
            {"review_text": "Very calming for sensitive skin, zero redness.", "rating": 4.0, "verified_purchase": True, "helpfulness": 0.7, "reviewer_history": 0.75},
        ],
        "expected_safe_to_buy": True,
    },
    {
        "name": "Niacinamide Daily Serum",
        "ingredients": "Aqua, Niacinamide, Pentylene Glycol, Zinc PCA, Tamarindus Indica Seed Gum, Phenoxyethanol",
        "reviews": [
            {"review_text": "Balanced my oily T-zone within two weeks and calmed redness.", "rating": 5.0, "verified_purchase": True, "helpfulness": 0.85, "reviewer_history": 0.82},
            {"review_text": "Lightweight serum that absorbs quickly without stickiness.", "rating": 4.0, "verified_purchase": True, "helpfulness": 0.75, "reviewer_history": 0.78},
        ],
        "expected_safe_to_buy": True,
    },
    {
        "name": "Mineral Soothing Balm",
        "ingredients": "Aqua, Zinc Oxide, Shea Butter, Allantoin, Panthenol, Centella Asiatica Extract, Tocopherol",
        "reviews": [
            {"review_text": "Calmed redness overnight with zero stinging on irritated cheeks.", "rating": 5.0, "verified_purchase": True, "helpfulness": 0.88, "reviewer_history": 0.85},
            {"review_text": "Thick soothing balm, works great for dry patches.", "rating": 5.0, "verified_purchase": True, "helpfulness": 0.82, "reviewer_history": 0.80},
        ],
        "expected_safe_to_buy": True,
    },
    {
        "name": "Borderline Sensitizing Night Gel (High Hype + Fragrance/SLS)",
        "ingredients": "Aqua, Glycerin, Niacinamide, Fragrance, Linalool, Alcohol Denat., Methylparaben",
        "reviews": [
            {"review_text": "Nice glowing finish and smooth texture on my skin.", "rating": 5.0, "verified_purchase": True, "helpfulness": 0.85, "reviewer_history": 0.82},
            {"review_text": "Good packaging and absorbs fast in the morning.", "rating": 5.0, "verified_purchase": True, "helpfulness": 0.80, "reviewer_history": 0.80},
            {"review_text": "Slight floral scent, works decently under moisturizer.", "rating": 4.0, "verified_purchase": True, "helpfulness": 0.75, "reviewer_history": 0.78},
            {"review_text": "Smooth gel consistency and keeps skin hydrated.", "rating": 5.0, "verified_purchase": True, "helpfulness": 0.82, "reviewer_history": 0.79},
            {"review_text": "Lightweight lotion that blends nicely without residue.", "rating": 5.0, "verified_purchase": True, "helpfulness": 0.81, "reviewer_history": 0.83},
            {"review_text": "Pleasant texture and quick absorption.", "rating": 4.0, "verified_purchase": True, "helpfulness": 0.78, "reviewer_history": 0.76},
            {"review_text": "Layers smoothly under foundation without pilling.", "rating": 5.0, "verified_purchase": True, "helpfulness": 0.80, "reviewer_history": 0.81},
            {"review_text": "Feels refreshing after cleansing.", "rating": 5.0, "verified_purchase": True, "helpfulness": 0.77, "reviewer_history": 0.79},
            {"review_text": "Very smooth finish and easy pump bottle.", "rating": 5.0, "verified_purchase": True, "helpfulness": 0.83, "reviewer_history": 0.80},
            {"review_text": "Good daily gel for humid weather.", "rating": 5.0, "verified_purchase": True, "helpfulness": 0.84, "reviewer_history": 0.85},
        ],
        "expected_safe_to_buy": False,
    },
    {
        "name": "Fake-Hyped Toxic Whitening Cream",
        "ingredients": "Aqua, Glycerin, Niacinamide, Squalane, Hydroquinone, Oxybenzone, Propylparaben, Fragrance",
        "reviews": [
            {"review_text": "BEST PRODUCT EVER!! Buy now 100% magic glow instant white skin amazing!!!!", "rating": 5.0, "verified_purchase": False, "helpfulness": 0.0, "reviewer_history": 0.1},
            {"review_text": "Amazing amazing!! Five stars best cream!! Click link discount!!", "rating": 5.0, "verified_purchase": False, "helpfulness": 0.05, "reviewer_history": 0.1},
            {"review_text": "Miracle fairness cream instant results in 1 day guaranteed!!!!", "rating": 5.0, "verified_purchase": False, "helpfulness": 0.0, "reviewer_history": 0.05},
        ],
        "expected_safe_to_buy": False,
    },
    {
        "name": "Bot-Boosted Harsh Cleanser",
        "ingredients": "Aqua, Sodium Lauryl Sulfate, Alcohol Denat., Fragrance, Linalool, Limonene, DMDM Hydantoin",
        "reviews": [
            {"review_text": "Super nice good product very good quality must buy 5 star!!!!!!", "rating": 5.0, "verified_purchase": False, "helpfulness": 0.0, "reviewer_history": 0.12},
            {"review_text": "Awesome awesome awesome!! Must purchase everyone 5 stars!!", "rating": 5.0, "verified_purchase": False, "helpfulness": 0.02, "reviewer_history": 0.10},
            {"review_text": "Stung my face badly and left cheeks red and peeling after two washes.", "rating": 1.0, "verified_purchase": True, "helpfulness": 0.88, "reviewer_history": 0.84},
        ],
        "expected_safe_to_buy": False,
    },
    {
        "name": "Genuine 1-Star Acid Toner",
        "ingredients": "Aqua, Glycerin, Pentylene Glycol, Salicylic Acid, Glycolic Acid, Alcohol Denat.",
        "reviews": [
            {"review_text": "Caused severe peeling, burning around my nose, and broke out my jawline.", "rating": 1.0, "verified_purchase": True, "helpfulness": 0.92, "reviewer_history": 0.88},
            {"review_text": "Way too harsh on sensitive skin. Damaged my moisture barrier immediately.", "rating": 1.0, "verified_purchase": True, "helpfulness": 0.85, "reviewer_history": 0.82},
            {"review_text": "Caused redness and tightness within minutes of application.", "rating": 2.0, "verified_purchase": True, "helpfulness": 0.78, "reviewer_history": 0.79},
        ],
        "expected_safe_to_buy": False,
    },
    {
        "name": "Fragrance-Heavy Baby Wash",
        "ingredients": "Aqua, Cocamidopropyl Betaine, Glycerin, Fragrance, Linalool, Limonene, Methylparaben, Phenoxyethanol",
        "reviews": [
            {"review_text": "Smells very strong like perfume and caused mild redness on my baby's arms.", "rating": 2.0, "verified_purchase": True, "helpfulness": 0.80, "reviewer_history": 0.76},
            {"review_text": "Foams okay but too scented for sensitive skin.", "rating": 3.0, "verified_purchase": True, "helpfulness": 0.70, "reviewer_history": 0.72},
        ],
        "expected_safe_to_buy": False,
    },
    {
        "name": "Over-Exfoliating Retinol Cream",
        "ingredients": "Aqua, Glycerin, Retinol, Fragrance, Citronellol, BHT, Alcohol Denat.",
        "reviews": [
            {"review_text": "Strong perfume smell and caused flaking around mouth even twice a week.", "rating": 2.0, "verified_purchase": True, "helpfulness": 0.84, "reviewer_history": 0.81},
            {"review_text": "Not suitable for reactive skin, burned slightly on application.", "rating": 2.0, "verified_purchase": True, "helpfulness": 0.79, "reviewer_history": 0.77},
        ],
        "expected_safe_to_buy": False,
    },
    {
        "name": "Low-Risk Aloe Hydrating Mist (2 Good Reviews)",
        "ingredients": "Aqua, Glycerin, Aloe Barbadensis Leaf Juice, Panthenol, Allantoin",
        "reviews": [
            {"review_text": "Refreshing soothing mist that calms skin after sun exposure with zero irritation.", "rating": 5.0, "verified_purchase": True, "helpfulness": 0.86, "reviewer_history": 0.82},
            {"review_text": "Light hydrating spray, gentle on sensitive cheeks.", "rating": 5.0, "verified_purchase": True, "helpfulness": 0.80, "reviewer_history": 0.78},
        ],
        "expected_safe_to_buy": True,
    },
]


def run_ablation_study(db: Session) -> Dict[str, Any]:
    """Compare 30/70, 35/65, 40/60, and 50/50 weights across the benchmark product suite."""
    weight_configs = [
        {"label": "30% Review / 70% Ingredient (Proposed Phase-II)", "w_r": 0.30, "w_i": 0.70},
        {"label": "35% Review / 65% Ingredient", "w_r": 0.35, "w_i": 0.65},
        {"label": "40% Review / 60% Ingredient (Phase-I Baseline)", "w_r": 0.40, "w_i": 0.60},
        {"label": "50% Review / 50% Ingredient (Equal Weight)", "w_r": 0.50, "w_i": 0.50},
    ]

    cached_outputs = []
    for prod in ABLATION_BENCHMARK_PRODUCTS:
        rev_res = review_engine.analyze_reviews(prod["reviews"])
        ing_res = assess_ingredients(prod["ingredients"], db)
        cached_outputs.append((prod, rev_res, ing_res))

    ablation_results: List[Dict[str, Any]] = []
    for cfg in weight_configs:
        y_true = []
        y_pred_guarded = []
        y_pred_raw = []
        pts_scores = []

        for prod, rev_res, ing_res in cached_outputs:
            fused = fuse_evidence(rev_res, ing_res, max_review_weight=cfg["w_r"])
            raw_pts = fused["pts"] if fused["pts"] is not None else 0.0
            pts_scores.append(raw_pts)
            y_true.append(1 if prod["expected_safe_to_buy"] else 0)
            y_pred_guarded.append(1 if fused["recommendation"] == "Safe to Buy" else 0)
            y_pred_raw.append(1 if raw_pts >= 75.0 else 0)

        ablation_results.append({
            "label": cfg["label"],
            "review_weight": cfg["w_r"],
            "ingredient_weight": cfg["w_i"],
            "accuracy": round(float(accuracy_score(y_true, y_pred_guarded)), 4),
            "precision": round(float(precision_score(y_true, y_pred_guarded, zero_division=0)), 4),
            "recall": round(float(recall_score(y_true, y_pred_guarded, zero_division=0)), 4),
            "f1_score": round(float(f1_score(y_true, y_pred_guarded, zero_division=0)), 4),
            "raw_threshold_accuracy": round(float(accuracy_score(y_true, y_pred_raw)), 4),
            "raw_threshold_f1": round(float(f1_score(y_true, y_pred_raw, zero_division=0)), 4),
            "mean_pts": round(sum(pts_scores) / len(pts_scores), 2),
        })

    return {
        "classifier_metrics": review_engine.eval_metrics,
        "ablation_products_count": len(ABLATION_BENCHMARK_PRODUCTS),
        "weight_comparison": ablation_results,
    }
