# TrustLens AI — Dataset Collection & Knowledge Base Sources

This document answers **"Which datasets are used in TrustLens AI, how many records do we have, and where did we collect them from?"** for your Phase-II evaluation and viva defense.

---

## 1. Datasets Saved Locally in `backend/datasets/`

| Local File | Records | Purpose in TrustLens AI | Source |
| :--- | :---: | :--- | :--- |
| **`cosing_ingredients_kb.csv`** | **99 curated INCI compounds** | Ingredient safety knowledge base (`0.0, 0.3, 0.7, 1.0` risk tiers + regulatory citations) | European Commission **CosIng Database** & **Regulation (EC) No 1223/2009** (Annexes II, III, V, VI), **SCCS Opinions**, **CIR** |
| **`openbeautyfacts_products.csv`** | **168 real products** | Real-world skincare/cosmetic products with barcodes, brands, and raw INCI ingredient lists for URL & OCR testing | **Open Beauty Facts** Public REST API (`https://world.openbeautyfacts.org/api/v2/search`) |
| **`beauty_reviews_dataset.csv`** | **100 labeled reviews** (50 genuine, 50 suspicious) | Trains & evaluates the BERT + Behavioural fake-review classifier (`70/30` train/test split) | Engineered following **McAuley Lab Amazon Reviews 2023 (`All_Beauty`)** feature schema & literature [1]–[3] |

---

## 2. Official External Dataset Sources (To Cite in Report & Viva)

### A. Ingredient Safety Knowledge Base Sources
1. **European Commission CosIng (Cosmetic Ingredient Database)**  
   - Portal: `https://single-market-economy.ec.europa.eu/sectors/cosmetics/cosing_en`  
   - Regulation: **Regulation (EC) No 1223/2009** (Annex II = Prohibited substances &rarr; risk `1.0`; Annex III = Restricted substances &rarr; risk `0.3–0.7`; Annex V = Allowed preservatives; Annex VI = Allowed UV filters).
   - Open CSV Annex Mirrors: OpenBeautyFacts GitHub (`COSING_Annex.III_v2.csv`, etc.).
2. **Open Beauty Facts (Crowdsourced Cosmetic Product Database)**  
   - Portal & Bulk Data: `https://world.openbeautyfacts.org/`  
   - Public REST API used directly in **Option 1 (Product URL Analysis)**:  
     `https://world.openbeautyfacts.org/api/v2/product/{barcode}.json` and `https://world.openbeautyfacts.org/api/v2/search`
3. **Skin Sensitization Literature References (Report Refs [4]–[6])**  
   - **ExSERA** (Ambe et al., 2026) — 154 substances + external cosmetic dataset  
   - **Skin Doctor** (Wilm et al., 2019) — LLNA chemical sensitization dataset  
   - **SkinCast** (Lee et al., 2026) — Consumer fragrance ingredients dataset

### B. Customer Review & Behavioural Datasets
1. **McAuley Lab — Amazon Reviews 2023 (`All_Beauty` Category)**  
   - Official Site: `https://amazon-reviews-2023.github.io/`  
   - Hugging Face Repository: `https://huggingface.co/datasets/McAuley-Lab/Amazon-Reviews-2023` (`raw_review_All_Beauty`)  
   - Provides real beauty product `rating`, `review_text`, `verified_purchase`, `helpful_vote`, and `user_id` attributes matching our Eq. (1) variables ($V, S, H, U, O$).
2. **Sephora Beauty Reviews Literature (Kim et al. [1], IEEE Access 2025)**  
   - Supports review helpfulness and specificity features in beauty/skincare products.

---

## 3. How to Refresh / Expand Open Beauty Facts Products Locally
Run the collector script anytime:
```powershell
cd backend
.\.venv\Scripts\python.exe scripts\fetch_datasets.py
```
This queries the live Open Beauty Facts API and updates `backend/datasets/openbeautyfacts_products.csv`, `cosing_ingredients_kb.csv`, and `beauty_reviews_dataset.csv`.
