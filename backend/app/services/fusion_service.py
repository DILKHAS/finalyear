"""
Evidence Fusion & Decision Layer Service (Process 4, Table 3.1, Corrected Eq 4)
Weights: Confidence-adjusted 30/70 proportion:
  w_R = 0.30 * min(1, N / 10)
  w_I = 1 - w_R
  PTS = w_R * RTS + w_I * ISS
Safety Overrides:
  - Missing/unverifiable ingredient evidence (coverage < 0.60 or 0 tokens) -> INCOMPLETE
  - Critical ingredient (r_j == 1.0) -> Never "Safe to Buy" (Not Recommended if ISS < 50 or PTS < 50, else Buy with Caution)
  - ISS < 50 -> Not Recommended
  - RTS < 40 (when reviews exist) -> Caps recommendation at "Buy with Caution"
"""

from typing import Dict, Any, List, Optional


def fuse_evidence(
    review_result: Dict[str, Any],
    ingredient_result: Dict[str, Any],
    max_review_weight: float = 0.30,
    mercury_match: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    n_reviews = review_result.get("review_count", 0)
    rts = review_result.get("rts")
    iss = ingredient_result.get("iss")
    ing_status = ingredient_result.get("status", "INCOMPLETE")
    critical_flagged = bool(ingredient_result.get("critical_flagged", False)) or bool(mercury_match)

    # Confidence-adjusted weights
    if n_reviews > 0 and rts is not None:
        w_r = round(max_review_weight * min(1.0, n_reviews / 10.0), 4)
    else:
        w_r = 0.0
    w_i = round(1.0 - w_r, 4)

    override_reasons: List[str] = []
    if mercury_match:
        override_reasons.append(
            f"MERCURY ALERT WATCHLIST: '{mercury_match['matched_name']}' is reported by health authorities & accredited laboratories for mercury contamination."
        )

    # 1. Incomplete Ingredient Evidence Rule
    if ing_status == "INCOMPLETE" or iss is None:
        reason_text = (
            ingredient_result.get("reason")
            or "Ingredient data is missing or cannot be verified against the knowledge base."
        )
        if mercury_match:
            override_reasons.append(reason_text)
            incomplete_xai = {
                "mode": "mercury_watchlist_override",
                "baseline": 100.0,
                "summary": (
                    f"CRITICAL MERCURY HAZARD ALERT: '{mercury_match['matched_name']}' matched the verified Mercury Alerts watchlist. "
                    f"Even without complete label ingredients, this product is rated Not Recommended due to reported mercury risk."
                ),
                "branches": [],
                "ingredient_causes": [],
                "safe_ingredient_count": 0,
                "review_shift": 0.0,
                "top_review_drivers": review_result.get("shap_summary", [])[:3],
            }
            return {
                "status": "Complete",
                "recommendation": "Not Recommended",
                "fusion_mode": "mercury_watchlist",
                "pts": 10.0,
                "rts": rts,
                "iss": 0.0,
                "review_weight": w_r,
                "ingredient_weight": w_i,
                "critical_flagged": True,
                "mercury_alert": mercury_match,
                "override_reasons": override_reasons,
                "score_xai": incomplete_xai,
            }

        override_reasons.append(reason_text)
        incomplete_xai = {
            "mode": "incomplete",
            "baseline": 100.0,
            "summary": (
                f"Trust Score is N/A (INCOMPLETE): {reason_text} "
                + (
                    f"Even though {n_reviews} review(s) produced RTS {rts}/100, TrustLens AI prohibits recommending a purchase without >=60% verified ingredients."
                    if n_reviews > 0 and rts is not None
                    else "Provide a valid ingredient label via Link, OCR Photo, or INCI Paste."
                )
            ),
            "branches": [],
            "ingredient_causes": [],
            "safe_ingredient_count": 0,
            "review_shift": 0.0,
            "top_review_drivers": review_result.get("shap_summary", [])[:3],
        }
        return {
            "status": "Incomplete",
            "recommendation": "INCOMPLETE",
            "fusion_mode": "incomplete",
            "pts": None,
            "rts": rts,
            "iss": None,
            "review_weight": w_r,
            "ingredient_weight": w_i,
            "critical_flagged": critical_flagged,
            "mercury_alert": None,
            "override_reasons": override_reasons,
            "score_xai": incomplete_xai,
        }

    # 2. Compute Product Trust Score (PTS)
    effective_rts = rts if rts is not None else 0.0
    pts = round((w_r * effective_rts) + (w_i * iss), 2)

    # 3. Apply Decision Rule & Safety Overrides
    if pts >= 75.0:
        recommendation = "Safe to Buy"
    elif pts >= 50.0:
        recommendation = "Buy with Caution"
    else:
        recommendation = "Not Recommended"

    if critical_flagged:
        if mercury_match:
            pts = min(pts, 15.0)
            recommendation = "Not Recommended"
        else:
            override_reasons.append(
                "Critical ingredient (risk 1.0) detected — safety override prevents 'Safe to Buy'."
            )
            if iss < 50.0 or pts < 50.0:
                recommendation = "Not Recommended"
            elif recommendation == "Safe to Buy":
                recommendation = "Buy with Caution"

    if iss < 50.0:
        override_reasons.append(
            f"Ingredient Safety Score ({iss}/100) is below 50 — downgraded to 'Not Recommended'."
        )
        recommendation = "Not Recommended"

    if n_reviews > 0 and rts is not None and rts < 40.0:
        override_reasons.append(
            f"Low Review Trust Score ({rts}/100) due to suspicious patterns or negative verified feedback."
        )
        if recommendation == "Safe to Buy":
            recommendation = "Buy with Caution"

    # 4. Unified Score Cause XAI Breakdown
    xai_attrs = ingredient_result.get("xai_attributions", [])
    penalized = [a for a in xai_attrs if a["total_penalty"] < 0]
    safe_count = sum(1 for a in xai_attrs if a["risk_value"] == 0.0)
    total_matched = max(1, ingredient_result.get("matched_count", 1))

    ingredient_causes = []
    for a in penalized:
        pts_impact = round(w_i * a["total_penalty"], 2)
        parts = []
        if a["peak_penalty"] < 0:
            parts.append(f"{a['peak_penalty']:+.2f} peak risk")
        if a["mean_penalty"] < 0:
            parts.append(f"{a['mean_penalty']:+.2f} formula avg")
        ingredient_causes.append({
            "name": a["name"],
            "risk_value": a["risk_value"],
            "category": a["category"],
            "source_reference": a["source_reference"],
            "iss_impact": a["total_penalty"],
            "pts_impact": pts_impact,
            "is_peak": a["is_peak"],
            "detail": " | ".join(parts),
        })

    branches = [
        {
            "branch": "Ingredient Safety (ISS)",
            "raw_score": iss,
            "weight": w_i,
            "pts_contribution": round(w_i * iss, 2),
        }
    ]
    if n_reviews > 0 and rts is not None:
        branches.append({
            "branch": "Review Trust (RTS)",
            "raw_score": rts,
            "weight": w_r,
            "pts_contribution": round(w_r * rts, 2),
        })

    review_shift = round(pts - iss, 2) if (n_reviews > 0 and rts is not None) else 0.0
    top_risk_names = ", ".join(c["name"] for c in ingredient_causes[:3])
    if n_reviews == 0:
        if ingredient_causes:
            cause_summary = (
                f"Score is {pts}/100 ({recommendation}) in 100% Ingredient-Only mode (no reviews provided). "
                f"Starting from a 100.0 clean baseline, {len(ingredient_causes)} risk-flagged ingredient(s) "
                f"({top_risk_names}) reduced the score by {round(iss - 100.0, 2):.2f} pts, "
                f"while {safe_count} of {total_matched} matched ingredients had 0.0 low risk."
            )
        else:
            cause_summary = (
                f"Score is {pts}/100 ({recommendation}) in 100% Ingredient-Only mode: all {total_matched} matched "
                f"ingredients are Tier 0.0 (Low Risk / Unrestricted in EU CosIng), resulting in 0.00 safety deductions."
            )
    else:
        shift_word = f"raised PTS by +{review_shift:.2f}" if review_shift >= 0 else f"pulled PTS down by {review_shift:.2f}"
        ing_clause = (
            f"Ingredient deductions were led by {top_risk_names}"
            if ingredient_causes
            else f"All {total_matched} ingredients are Tier 0.0 safe"
        )
        cause_summary = (
            f"Score is {pts}/100 ({recommendation}), fusing Ingredient Safety ({iss} × {int(round(w_i*100))}%) "
            f"and Review Trust ({rts} × {int(round(w_r*100))}%). {ing_clause}; "
            f"{n_reviews} review(s) {shift_word} pts relative to ISS."
        )
    if override_reasons:
        cause_summary += f" Override active: {override_reasons[0]}"

    score_xai = {
        "mode": "ingredient_only" if n_reviews == 0 else "evidence_fusion",
        "baseline": 100.0,
        "summary": cause_summary,
        "branches": branches,
        "ingredient_causes": ingredient_causes,
        "safe_ingredient_count": safe_count,
        "review_shift": review_shift,
        "top_review_drivers": review_result.get("shap_summary", [])[:3] if n_reviews > 0 else [],
    }

    return {
        "status": "Complete",
        "recommendation": recommendation,
        "fusion_mode": "mercury_watchlist" if mercury_match else ("ingredient_only" if n_reviews == 0 else "evidence_fusion"),
        "pts": pts,
        "rts": rts,
        "iss": iss,
        "review_weight": w_r,
        "ingredient_weight": w_i,
        "critical_flagged": critical_flagged,
        "mercury_alert": mercury_match,
        "override_reasons": override_reasons,
        "score_xai": score_xai,
    }
