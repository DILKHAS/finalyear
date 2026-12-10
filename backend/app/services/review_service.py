"""
Review Trust Analysis Service (Process 2: BERT + Behavioural Classifier + SHAP XAI)
Implements Corrected Eq (1) & Eq (2):
  Ci = 100 * P_auth,i * (0.30*V + 0.25*S + 0.15*H + 0.15*U + 0.15*O)
  RTS = Sum(Ci * R_norm,i) / Sum(Ci),  Auth% = (1/N) * Sum(Ci)
"""

import re
import math
from typing import List, Dict, Any, Tuple
import numpy as np
import shap
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split
from sklearn.metrics import precision_score, recall_score, f1_score, confusion_matrix, accuracy_score

from ..data.review_benchmark import BENCHMARK_REVIEWS

FEATURE_NAMES = [
    "Verified Purchase (V)",
    "Review Specificity (S)",
    "Helpfulness Ratio (H)",
    "Reviewer History (U)",
    "Originality Score (O)",
    "BERT Contextual Signal",
    "Low-Spam / Clean Punctuation",
]

DETAIL_KEYWORDS = {
    "skin", "absorb", "texture", "scent", "fragrance", "irritat", "rash", "redness",
    "peeling", "dry", "oily", "acne", "pore", "moisture", "barrier", "stinging",
    "burn", "week", "day", "night", "morning", "bottle", "pump", "cream", "serum",
    "sunscreen", "cast", "sticky", "gentle", "sensitive", "flaking", "hydration"
}

SPAM_PATTERNS = [
    r"\bbuy now\b", r"\bclick link\b", r"\bdiscount\b", r"\blimited offer\b",
    r"\bmiracle\b", r"\b100%\s*(magic|guaranteed|original)\b", r"\binstant\s*(white|fairness|lift)\b",
    r"\bfive star", r"\b5 star", r"\bbest ever\b", r"\bpromo\b", r"\bguarantee"
]

POSITIVE_WORDS = {
    "smooth", "repaired", "calm", "gentle", "hydrat", "love", "works", "reliable",
    "soothing", "cleared", "clean", "great", "solid", "nice", "good", "fast", "absorbs"
}
NEGATIVE_WORDS = {
    "burn", "burned", "burning", "stung", "stinging", "rash", "redness", "peeling",
    "irritat", "worst", "terrible", "broke out", "breakout", "returning", "harsh",
    "damaged", "dry", "flaky", "headache", "clog", "garbage", "scam"
}


class ReviewTrustEngine:
    def __init__(self):
        self.bert_tokenizer = None
        self.bert_model = None
        self.bert_backend = "heuristic_fallback"
        self.classifier = None
        self.explainer = None
        self.eval_metrics: Dict[str, Any] = {}
        self._init_bert()
        self._train_classifier()

    def _init_bert(self):
        """Load lightweight pretrained BERT from local backend/bert_model or HuggingFace."""
        import os
        try:
            import torch
            from transformers import AutoTokenizer, AutoModel

            local_dir = os.path.abspath(
                os.path.join(os.path.dirname(__file__), "..", "..", "bert_model")
            )
            if os.path.isdir(local_dir):
                self.bert_tokenizer = AutoTokenizer.from_pretrained(local_dir, local_files_only=True)
                self.bert_model = AutoModel.from_pretrained(local_dir, local_files_only=True)
                self.bert_backend = "transformers (google/bert_uncased_L-2_H-128_A-2 local)"
            else:
                model_name = "google/bert_uncased_L-2_H-128_A-2"
                self.bert_tokenizer = AutoTokenizer.from_pretrained(model_name, local_files_only=True)
                self.bert_model = AutoModel.from_pretrained(model_name, local_files_only=True)
                self.bert_backend = f"transformers ({model_name})"
            self.bert_model.eval()
        except Exception as exc:
            # Graceful offline fallback if model download is unavailable
            self.bert_tokenizer = None
            self.bert_model = None
            self.bert_backend = f"contextual_fallback ({type(exc).__name__})"

    def _compute_bert_contextual_signal(self, text: str) -> float:
        """
        Extract [CLS] contextual embedding from BERT and map linguistic stability/coherence
        to a bounded [0, 1] contextual authenticity feature.
        """
        if self.bert_model is not None and self.bert_tokenizer is not None:
            try:
                import torch
                encoded = self.bert_tokenizer(
                    text,
                    truncation=True,
                    max_length=96,
                    return_tensors="pt"
                )
                with torch.no_grad():
                    outputs = self.bert_model(**encoded)
                    cls_vec = outputs.last_hidden_state[:, 0, :].squeeze(0).numpy()
                # Normalized contextual representation energy combined with lexical coherence
                norm_val = float(np.tanh(np.linalg.norm(cls_vec) / 14.0))
                # Penalize repetitive token spam while keeping genuine BERT signal high
                tokens = re.findall(r"\b\w+\b", text.lower())
                unique_ratio = len(set(tokens)) / max(1, len(tokens))
                return round(float(np.clip(0.55 * norm_val + 0.45 * unique_ratio, 0.05, 0.99)), 4)
            except Exception:
                pass

        # Fallback contextual signal if BERT weights couldn't download
        tokens = re.findall(r"\b\w+\b", text.lower())
        unique_ratio = len(set(tokens)) / max(1, len(tokens))
        length_factor = min(1.0, len(tokens) / 18.0)
        return round(float(np.clip(0.5 * unique_ratio + 0.5 * length_factor, 0.05, 0.99)), 4)

    def _compute_specificity(self, text: str) -> float:
        words = re.findall(r"\b\w+\b", text.lower())
        word_score = min(1.0, len(words) / 24.0)
        detail_hits = sum(1 for w in words if any(k in w for k in DETAIL_KEYWORDS))
        detail_score = min(1.0, detail_hits / 4.0)
        return round(float(0.55 * word_score + 0.45 * detail_score), 4)

    def _compute_clean_punctuation_signal(self, text: str) -> float:
        if not text:
            return 0.5
        excl_count = text.count("!")
        alpha_chars = [c for c in text if c.isalpha()]
        caps_ratio = sum(1 for c in alpha_chars if c.isupper()) / max(1, len(alpha_chars))
        spam_hits = sum(1 for pat in SPAM_PATTERNS if re.search(pat, text.lower()))
        penalty = min(0.95, excl_count * 0.12 + max(0.0, caps_ratio - 0.25) * 0.8 + spam_hits * 0.30)
        return round(float(np.clip(1.0 - penalty, 0.02, 1.0)), 4)

    def _compute_originality(self, text: str, all_texts: List[str]) -> float:
        tokens = set(re.findall(r"\b\w+\b", text.lower()))
        if not tokens:
            return 0.2
        words_list = re.findall(r"\b\w+\b", text.lower())
        lexical_div = len(tokens) / max(1, len(words_list))
        max_sim = 0.0
        for other in all_texts:
            if other == text:
                continue
            other_tokens = set(re.findall(r"\b\w+\b", other.lower()))
            if not other_tokens:
                continue
            jaccard = len(tokens & other_tokens) / len(tokens | other_tokens)
            if jaccard > max_sim:
                max_sim = jaccard
        return round(float(np.clip(0.55 * lexical_div + 0.45 * (1.0 - max_sim), 0.1, 1.0)), 4)

    def _compute_sentiment_score(self, text: str, rating: float) -> float:
        """Compute normalized review sentiment/experience R_norm in [0, 100]."""
        lower = text.lower()
        pos_hits = sum(1 for w in POSITIVE_WORDS if w in lower)
        neg_hits = sum(1 for w in NEGATIVE_WORDS if w in lower)
        text_sent = 0.5 + 0.15 * (pos_hits - neg_hits)
        text_sent = float(np.clip(text_sent, 0.0, 1.0))
        rating_norm = float(np.clip((rating - 1.0) / 4.0, 0.0, 1.0))
        return round(100.0 * (0.65 * rating_norm + 0.35 * text_sent), 2)

    def _extract_feature_vector(
        self,
        text: str,
        rating: float,
        verified: bool,
        helpfulness: float,
        history: float,
        all_texts: List[str],
    ) -> Tuple[np.ndarray, Dict[str, float]]:
        v = 1.0 if verified else 0.0
        s = self._compute_specificity(text)
        h = float(np.clip(helpfulness, 0.0, 1.0))
        u = float(np.clip(history, 0.0, 1.0))
        o = self._compute_originality(text, all_texts)
        bert_sig = self._compute_bert_contextual_signal(text)
        clean_sig = self._compute_clean_punctuation_signal(text)

        vec = np.array([v, s, h, u, o, bert_sig, clean_sig], dtype=float)
        factors = {
            "V": v,
            "S": s,
            "H": h,
            "U": u,
            "O": o,
            "bert_signal": bert_sig,
            "clean_signal": clean_sig,
        }
        return vec, factors

    def _train_classifier(self):
        """Train LogisticRegression fake-review classifier and initialize SHAP LinearExplainer."""
        all_texts = [row[0] for row in BENCHMARK_REVIEWS]
        X_list, y_list = [], []
        for text, rating, verified, helpful, hist, label in BENCHMARK_REVIEWS:
            vec, _ = self._extract_feature_vector(text, rating, verified, helpful, hist, all_texts)
            X_list.append(vec)
            y_list.append(label)

        X = np.vstack(X_list)
        y = np.array(y_list)

        X_train, X_test, y_train, y_test = train_test_split(
            X, y, test_size=0.30, random_state=42, stratify=y
        )

        self.classifier = LogisticRegression(C=2.0, max_iter=500, random_state=42)
        self.classifier.fit(X_train, y_train)

        y_pred = self.classifier.predict(X_test)
        cm = confusion_matrix(y_test, y_pred).tolist()
        self.eval_metrics = {
            "dataset_size": len(BENCHMARK_REVIEWS),
            "train_size": int(len(X_train)),
            "test_size": int(len(X_test)),
            "accuracy": round(float(accuracy_score(y_test, y_pred)), 4),
            "precision": round(float(precision_score(y_test, y_pred, zero_division=0)), 4),
            "recall": round(float(recall_score(y_test, y_pred, zero_division=0)), 4),
            "f1_score": round(float(f1_score(y_test, y_pred, zero_division=0)), 4),
            "confusion_matrix": cm,
            "bert_backend": self.bert_backend,
        }

        # Real SHAP LinearExplainer for feature attributions (Section 2.8 & 3.3.5)
        self.explainer = shap.LinearExplainer(self.classifier, X_train)

    def analyze_reviews(self, reviews: List[Dict[str, Any]]) -> Dict[str, Any]:
        if not reviews:
            return {
                "review_count": 0,
                "rts": None,
                "avg_authenticity": None,
                "suspicious_count": 0,
                "reviews": [],
                "shap_summary": [],
                "bert_backend": self.bert_backend,
            }

        all_texts = [r["review_text"] for r in reviews]
        feature_rows = []
        parsed_reviews = []

        for r in reviews:
            vec, factors = self._extract_feature_vector(
                text=r["review_text"],
                rating=float(r.get("rating", 5.0)),
                verified=bool(r.get("verified_purchase", True)),
                helpfulness=float(r.get("helpfulness", 0.5)),
                history=float(r.get("reviewer_history", 0.5)),
                all_texts=all_texts,
            )
            feature_rows.append(vec)
            parsed_reviews.append((r, factors))

        X_batch = np.vstack(feature_rows)
        probs = self.classifier.predict_proba(X_batch)[:, 1]
        shap_vals = self.explainer.shap_values(X_batch)
        if isinstance(shap_vals, list):
            shap_vals = shap_vals[1]

        analyzed_list = []
        weighted_sum = 0.0
        credibility_sum = 0.0
        suspicious_count = 0

        for idx, (r, factors) in enumerate(parsed_reviews):
            p_auth = float(probs[idx])
            suspicious_flag = p_auth < 0.50
            if suspicious_flag:
                suspicious_count += 1

            # Corrected Eq (1): BERT-Gated Review Credibility Ci
            base_score = (
                0.30 * factors["V"]
                + 0.25 * factors["S"]
                + 0.15 * factors["H"]
                + 0.15 * factors["U"]
                + 0.15 * factors["O"]
            )
            c_i = round(100.0 * p_auth * base_score, 2)
            r_norm = self._compute_sentiment_score(r["review_text"], float(r.get("rating", 5.0)))

            weighted_sum += c_i * r_norm
            credibility_sum += c_i

            row_shap = [
                {
                    "feature": FEATURE_NAMES[f_idx],
                    "value": round(float(X_batch[idx, f_idx]), 3),
                    "shap_value": round(float(shap_vals[idx, f_idx]), 4),
                }
                for f_idx in range(len(FEATURE_NAMES))
            ]

            analyzed_list.append({
                "review_text": r["review_text"],
                "rating": float(r.get("rating", 5.0)),
                "verified_purchase": bool(r.get("verified_purchase", True)),
                "specificity": factors["S"],
                "helpfulness": factors["H"],
                "reviewer_history": factors["U"],
                "originality": factors["O"],
                "authenticity_prob": round(p_auth, 4),
                "credibility_score": c_i,
                "sentiment_rating_norm": r_norm,
                "suspicious_flag": suspicious_flag,
                "shap_contributions": row_shap,
            })

        avg_authenticity = round(credibility_sum / len(reviews), 2)
        # Corrected Eq (2): Credibility-Weighted RTS
        if credibility_sum > 0:
            rts = round(weighted_sum / credibility_sum, 2)
        else:
            rts = round(sum(x["sentiment_rating_norm"] for x in analyzed_list) / len(analyzed_list), 2)

        # Mean absolute/signed SHAP attribution across submitted reviews
        mean_shap = np.mean(shap_vals, axis=0)
        shap_summary = sorted(
            [
                {
                    "feature": FEATURE_NAMES[i],
                    "mean_shap": round(float(mean_shap[i]), 4),
                    "direction": "increases_trust" if mean_shap[i] >= 0 else "reduces_trust",
                }
                for i in range(len(FEATURE_NAMES))
            ],
            key=lambda x: abs(x["mean_shap"]),
            reverse=True,
        )

        return {
            "review_count": len(reviews),
            "rts": rts,
            "avg_authenticity": avg_authenticity,
            "suspicious_count": suspicious_count,
            "reviews": analyzed_list,
            "shap_summary": shap_summary,
            "bert_backend": self.bert_backend,
        }


# Singleton engine initialized at import/startup
review_engine = ReviewTrustEngine()
