"""
Pre-loaded test products for live demo & viva edge-case verification:
1. Safe Product (High RTS + High ISS -> Safe to Buy)
2. Critical Toxin Diluted by Safe Fillers (Safety Override -> Not Recommended)
3. Genuine 1-Star Complaints on Safe Base (Low RTS -> Buy with Caution)
4. Fake Bot / Spam Review Attack (Suspicious reviews suppressed -> Buy with Caution)
5. Missing / Unverifiable Ingredients (INCOMPLETE)
"""

DEMO_PRESETS = [
    {
        "id": "cerave-safe",
        "name": "CeraVe Moisturizing Cream",
        "brand": "CeraVe",
        "badge": "Safe to Buy Demo",
        "ingredients_text": "Aqua / Water, Glycerin, Cetearyl Alcohol, Caprylic/Capric Triglyceride, Cetyl Alcohol, Petrolatum, Ceramide NP, Dimethicone, Hyaluronic Acid, Cholesterol, Phytosphingosine, Xanthan Gum, Tocopherol, Phenoxyethanol",
        "reviews": [
            {
                "review_text": "Dermatologist recommended this for my dry winter skin. Absorbs smoothly within 2 minutes without fragrance irritation and repaired my flaky patches after 10 days.",
                "rating": 5.0,
                "verified_purchase": True,
                "helpfulness": 0.9,
                "reviewer_history": 0.85
            },
            {
                "review_text": "Thick barrier cream that actually keeps hydration locked in overnight. Zero stinging around my cheeks and works well under sunscreen.",
                "rating": 5.0,
                "verified_purchase": True,
                "helpfulness": 0.8,
                "reviewer_history": 0.75
            },
            {
                "review_text": "Solid daily moisturizer for sensitive skin, though the tub packaging requires clean hands.",
                "rating": 4.0,
                "verified_purchase": True,
                "helpfulness": 0.7,
                "reviewer_history": 0.8
            }
        ]
    },
    {
        "id": "toxic-sunscreen-override",
        "name": "BrightGlow SPF 50 Whitening Cream",
        "brand": "SunGlow Pro",
        "badge": "Critical Override Demo",
        "ingredients_text": "Aqua, Glycerin, Niacinamide, Squalane, Allantoin, Shea Butter, Panthenol, Centella Asiatica, Cetearyl Alcohol, Dimethicone, Oxybenzone, Propylparaben, Hydroquinone, Fragrance, BHT",
        "reviews": [
            {
                "review_text": "BEST PRODUCT EVER!! Buy now 100% magic glow instant white skin amazing!!!!",
                "rating": 5.0,
                "verified_purchase": False,
                "helpfulness": 0.0,
                "reviewer_history": 0.1
            },
            {
                "review_text": "Amazing amazing!! Five stars best cream!! Click link discount!!",
                "rating": 5.0,
                "verified_purchase": False,
                "helpfulness": 0.05,
                "reviewer_history": 0.1
            },
            {
                "review_text": "Gave me redness and burning after three days of sun exposure. Strong perfume smell.",
                "rating": 1.0,
                "verified_purchase": True,
                "helpfulness": 0.85,
                "reviewer_history": 0.8
            }
        ]
    },
    {
        "id": "genuine-complaints-demo",
        "name": "PureMist Exfoliating Toner",
        "brand": "ClearLab",
        "badge": "Genuine 1-Star Warning",
        "ingredients_text": "Aqua, Glycerin, Pentylene Glycol, Salicylic Acid, Glycolic Acid, Allantoin, Panthenol, Alcohol Denat.",
        "reviews": [
            {
                "review_text": "I really wanted to like this toner, but after using it twice a week for two weeks it caused severe peeling, burning around my nose, and broke out my jawline.",
                "rating": 1.0,
                "verified_purchase": True,
                "helpfulness": 0.92,
                "reviewer_history": 0.88
            },
            {
                "review_text": "Way too harsh on sensitive skin. The alcohol and acid combination stung immediately and damaged my moisture barrier. Returning it.",
                "rating": 1.0,
                "verified_purchase": True,
                "helpfulness": 0.85,
                "reviewer_history": 0.82
            },
            {
                "review_text": "Caused redness and tightness within minutes of application. Not gentle at all despite the label claims.",
                "rating": 2.0,
                "verified_purchase": True,
                "helpfulness": 0.78,
                "reviewer_history": 0.79
            }
        ]
    },
    {
        "id": "incomplete-label-demo",
        "name": "Unlabeled Herbal Serum",
        "brand": "Unknown Botanical",
        "badge": "INCOMPLETE Demo",
        "ingredients_text": "Proprietary Herbal Complex X9, Secret Botanical Extract, Unknown Peptide Mix, Miracle Root Oil",
        "reviews": [
            {
                "review_text": "Nice lightweight texture and mild scent, used for a week so far.",
                "rating": 4.0,
                "verified_purchase": True,
                "helpfulness": 0.6,
                "reviewer_history": 0.7
            }
        ]
    }
]
