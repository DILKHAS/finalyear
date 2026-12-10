"""
Standalone Evaluation & Ablation Study Script (Section 3.10).
Run via:
  .venv\Scripts\python.exe scripts\evaluate_ablation.py
"""

import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.main import ensure_schema, seed_database
from app.database import SessionLocal
from app.services.evaluation_service import run_ablation_study


def main():
    ensure_schema()
    seed_database()
    db = SessionLocal()
    try:
        report = run_ablation_study(db)
        print("=" * 72)
        print("TRUSTLENS AI — PHASE II EVALUATION & ABLATION STUDY")
        print("=" * 72)
        cm = report["classifier_metrics"]
        print(f"BERT Backend        : {cm['bert_backend']}")
        print(f"Dataset Split       : {cm['train_size']} train / {cm['test_size']} test")
        print(
            f"Classifier Metrics  : Acc={cm['accuracy']:.2%} | "
            f"Prec={cm['precision']:.2%} | Rec={cm['recall']:.2%} | F1={cm['f1_score']:.2%}"
        )
        print(f"Confusion Matrix    : {cm['confusion_matrix']}")
        print("-" * 72)
        print(f"Ablation across {report['ablation_products_count']} labeled products:")
        for row in report["weight_comparison"]:
            print(
                f"  {row['label']:<46} | Guarded Acc={row['accuracy']:.2%} F1={row['f1_score']:.2%} | "
                f"Raw Acc={row['raw_threshold_accuracy']:.2%} F1={row['raw_threshold_f1']:.2%} | Mean PTS={row['mean_pts']}"
            )
        print("=" * 72)
        out_path = os.path.join(os.path.dirname(os.path.dirname(__file__)), "evaluation_report.json")
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump(report, f, indent=2)
        print(f"Saved JSON report to: {out_path}")
    finally:
        db.close()


if __name__ == "__main__":
    main()
