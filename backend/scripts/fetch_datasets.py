"""
Dataset Collector Script for TrustLens AI (Phase II)
Fetches real cosmetic products and INCI ingredient lists from the public
Open Beauty Facts API (https://world.openbeautyfacts.org/) and exports
curated datasets into backend/datasets/.
"""

import csv
import os
import sys
import httpx

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from app.data.seed_ingredients import SEED_INGREDIENTS
from app.data.review_benchmark import BENCHMARK_REVIEWS

DATASETS_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "datasets")


def fetch_open_beauty_facts(limit_pages: int = 3):
    os.makedirs(DATASETS_DIR, exist_ok=True)
    url = "https://world.openbeautyfacts.org/api/v2/search"
    products = []
    seen_codes = set()

    for page in range(1, limit_pages + 1):
        try:
            r = httpx.get(
                url,
                params={
                    "page": page,
                    "page_size": 100,
                    "fields": "code,product_name,brands,categories,ingredients_text",
                },
                timeout=20.0,
            )
            if r.status_code != 200:
                continue
            for p in r.json().get("products", []):
                code = str(p.get("code") or "").strip()
                name = str(p.get("product_name") or "").strip()
                ing = str(p.get("ingredients_text") or "").strip().replace("\n", " ")
                if code and code not in seen_codes and name and len(ing) > 25:
                    seen_codes.add(code)
                    products.append({
                        "barcode": code,
                        "product_name": name,
                        "brand": str(p.get("brands") or "Unknown").strip(),
                        "categories": str(p.get("categories") or "").strip(),
                        "ingredients_text": ing,
                        "product_url": f"https://world.openbeautyfacts.org/product/{code}",
                    })
        except Exception as exc:
            print(f"Page {page} warning: {exc}")

    out_csv = os.path.join(DATASETS_DIR, "openbeautyfacts_products.csv")
    with open(out_csv, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(
            f,
            fieldnames=["barcode", "product_name", "brand", "categories", "ingredients_text", "product_url"],
        )
        writer.writeheader()
        writer.writerows(products)
    print(f"Saved {len(products)} Open Beauty Facts products -> {out_csv}")
    return len(products)


def export_knowledge_base_csv():
    os.makedirs(DATASETS_DIR, exist_ok=True)
    out_csv = os.path.join(DATASETS_DIR, "cosing_ingredients_kb.csv")
    with open(out_csv, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(
            f,
            fieldnames=["name", "aliases", "risk_value", "category", "source_reference", "description"],
        )
        writer.writeheader()
        writer.writerows(SEED_INGREDIENTS)
    print(f"Saved {len(SEED_INGREDIENTS)} CosIng-referenced ingredients -> {out_csv}")


def export_reviews_dataset_csv():
    os.makedirs(DATASETS_DIR, exist_ok=True)
    out_csv = os.path.join(DATASETS_DIR, "beauty_reviews_dataset.csv")
    with open(out_csv, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(
            f,
            fieldnames=["review_text", "rating", "verified_purchase", "helpfulness", "reviewer_history", "label"],
        )
        writer.writeheader()
        for row in BENCHMARK_REVIEWS:
            writer.writerow({
                "review_text": row[0],
                "rating": row[1],
                "verified_purchase": row[2],
                "helpfulness": row[3],
                "reviewer_history": row[4],
                "label": row[5],
            })
    print(f"Saved {len(BENCHMARK_REVIEWS)} labeled beauty reviews -> {out_csv}")


if __name__ == "__main__":
    fetch_open_beauty_facts()
    export_knowledge_base_csv()
    export_reviews_dataset_csv()
