"""
Ingredient Safety Assessment Service (Process 3)
Implements Corrected Eq (3):
  r_eff = 0.50 * mean(r_j) + 0.50 * max(r_j)
  ISS = 100 * (1 - r_eff)
  Coverage = M_matched / M_total
Rules:
  - Unknown or missing ingredients are NEVER treated as safe.
  - Coverage < 0.60 or M_total == 0 -> status = "INCOMPLETE".
  - Any matched ingredient with risk_value >= 1.0 -> critical_flagged = True.
"""

import re
from typing import List, Dict, Any, Optional, Tuple
from sqlalchemy import func
from sqlalchemy.orm import Session
from ..models import Ingredient

try:
    from rapidfuzz import fuzz, process as rf_process
except ImportError:
    fuzz = None
    rf_process = None

COVERAGE_THRESHOLD = 0.60

# In-memory O(1) + fuzzy bucketed lookup index across 37,900+ CosIng & Food records
_KB_CACHE: Dict[str, Any] = {
    "count": -1,
    "exact_map": {},
    "alias_map": {},
    "hyphen_map": {},
    "fuzzy_buckets": {},
    "fuzzy_key_to_rec": {},
    "curated_rows": [],
}


def invalidate_kb_cache() -> None:
    """Reset in-memory KB lookup cache after Admin add/edit/delete or reseed."""
    _KB_CACHE["count"] = -1
    _KB_CACHE["exact_map"] = {}
    _KB_CACHE["alias_map"] = {}
    _KB_CACHE["hyphen_map"] = {}
    _KB_CACHE["fuzzy_buckets"] = {}
    _KB_CACHE["fuzzy_key_to_rec"] = {}
    _KB_CACHE["curated_rows"] = []


def _get_kb_index(db: Session) -> Dict[str, Any]:
    total = db.query(func.count(Ingredient.ingredient_id)).scalar() or 0
    if _KB_CACHE["count"] == total and _KB_CACHE["exact_map"]:
        return _KB_CACHE

    rows = db.query(
        Ingredient.ingredient_id,
        Ingredient.name,
        Ingredient.aliases,
        Ingredient.risk_value,
        Ingredient.category,
        Ingredient.source_reference,
        Ingredient.description,
    ).all()

    exact_map: Dict[str, Tuple] = {}
    alias_map: Dict[str, Tuple] = {}
    hyphen_map: Dict[str, Tuple] = {}
    fuzzy_buckets: Dict[int, List[str]] = {}
    fuzzy_key_to_rec: Dict[str, Tuple] = {}
    curated_rows: List[Tuple] = []

    def register_fuzzy(key: str, rec: Tuple) -> None:
        if len(key) >= 5 and len(key) <= 45 and not any(c.isdigit() for c in key):
            if key not in fuzzy_key_to_rec:
                fuzzy_key_to_rec[key] = rec
                fuzzy_buckets.setdefault(len(key), []).append(key)

    for idx, row in enumerate(rows):
        rec = (
            row.ingredient_id,
            row.name,
            row.aliases or "",
            float(row.risk_value),
            row.category or "Cosmetic Ingredient",
            row.source_reference or "EU CosIng",
            row.description or "",
        )
        nm_lower = row.name.lower().strip()
        if nm_lower not in exact_map:
            exact_map[nm_lower] = rec
        nm_hyph = re.sub(r"[-\s]+", " ", nm_lower).strip()
        if nm_hyph not in hyphen_map:
            hyphen_map[nm_hyph] = rec
        register_fuzzy(nm_hyph, rec)

        for a in (row.aliases or "").split(","):
            al = a.strip().lower()
            if al:
                if al not in alias_map:
                    alias_map[al] = rec
                al_hyph = re.sub(r"[-\s]+", " ", al).strip()
                if al_hyph not in hyphen_map:
                    hyphen_map[al_hyph] = rec
                register_fuzzy(al_hyph, rec)

        if idx < 150:
            curated_rows.append(rec)

    _KB_CACHE["count"] = total
    _KB_CACHE["exact_map"] = exact_map
    _KB_CACHE["alias_map"] = alias_map
    _KB_CACHE["hyphen_map"] = hyphen_map
    _KB_CACHE["fuzzy_buckets"] = fuzzy_buckets
    _KB_CACHE["fuzzy_key_to_rec"] = fuzzy_key_to_rec
    _KB_CACHE["curated_rows"] = curated_rows
    return _KB_CACHE


def tokenize_ingredients(raw_text: str) -> List[str]:
    """Balanced-parentheses INCI tokenizer handling blends '(and)', '&', numeric commas (1,2-Hexanediol), and percentages."""
    if not raw_text or not isinstance(raw_text, str):
        return []

    cleaned = re.sub(
        r"(?:INGREDIENTS?|Active Ingredients?|Inactive Ingredients?|Composition|Contains|Other Ingredients?|May Contain(?:\s*\(\s*\+/\-\s*\))?)\s*:?",
        ",",
        raw_text,
        flags=re.IGNORECASE,
    ).strip()
    cleaned = cleaned.replace("[+/-", ",").replace("+/-", ",")
    # Split supplier blend connectors like "Cetearyl Olivate (and) Sorbitan Olivate" or "A & B"
    cleaned = re.sub(r"\s*\(and\)\s*|\s+&\s+", ",", cleaned, flags=re.IGNORECASE)
    # Preserve chemical numbering commas like "1,2-Hexanediol"
    cleaned = re.sub(r"(?<=\d),(?=\d)", "##NUMCOMMA##", cleaned)

    tokens = []
    current = []
    depth = 0
    for ch in cleaned:
        if ch in "([{":
            depth += 1
            current.append(ch)
        elif ch in ")]}":
            depth = max(0, depth - 1)
            current.append(ch)
        elif ch in ",;\n|•" and depth == 0:
            tok = "".join(current).replace("##NUMCOMMA##", ",").strip()
            if tok:
                tokens.append(tok)
            current = []
        else:
            current.append(ch)

    last_tok = "".join(current).replace("##NUMCOMMA##", ",").strip()
    if last_tok:
        tokens.append(last_tok)

    result = []
    for tok in tokens:
        t = re.sub(r"^[•\-\*\s:\[\]]+", "", tok)
        t = re.sub(r"[\.\s\]\*]+$", "", t).strip()
        if len(t) > 1 and not re.match(r"^\d+(\.\d+)?%?$", t):
            result.append(t)
    return result


def normalize_token(token: str) -> str:
    t = token.replace("\u200b", "").replace("*", "").lower().strip()
    t = re.sub(r"^(?:may contain|eyeshadow|lip gloss|blush)\s*:?\s*", "", t).strip()
    t = re.sub(r"\[[^\]]*\]", "", t).strip()
    t = re.sub(r"\([^)]*\)", "", t).strip()
    t = re.sub(r"\s+\d+(?:\.\d+)?%$", "", t).strip()
    t = re.sub(r"\s+", " ", t)
    return t


def _lookup_record(token: str, index: Dict[str, Any]) -> Tuple[Optional[Tuple], bool]:
    exact_map = index["exact_map"]
    alias_map = index["alias_map"]
    hyphen_map = index["hyphen_map"]
    fuzzy_buckets = index["fuzzy_buckets"]
    fuzzy_key_to_rec = index["fuzzy_key_to_rec"]
    curated_rows = index["curated_rows"]

    tok_lower = token.replace("\u200b", "").lower().strip()
    norm = normalize_token(token)
    norm_hyph = re.sub(r"[-\s]+", " ", norm).strip()

    # 1. Exact name match
    if tok_lower in exact_map:
        return exact_map[tok_lower], False
    if norm in exact_map:
        return exact_map[norm], False

    # 2. Alias match
    if tok_lower in alias_map:
        return alias_map[tok_lower], False
    if norm in alias_map:
        return alias_map[norm], False

    # 3. Hyphen/whitespace-normalized exact/alias match
    if norm_hyph in hyphen_map:
        return hyphen_map[norm_hyph], False

    # 4. Bilingual slash-separated label resolution (e.g. "aqua/water/eau", "parfum/fragrance", "ci 42090/blue 1")
    if "/" in norm:
        for part in norm.split("/"):
            p = part.strip()
            if len(p) >= 2:
                if p in exact_map:
                    return exact_map[p], False
                if p in alias_map:
                    return alias_map[p], False
                p_hyph = re.sub(r"[-\s]+", " ", p).strip()
                if p_hyph in hyphen_map:
                    return hyphen_map[p_hyph], False

    # 5. Safe partial containment restricted to the curated clinical core
    if len(norm) >= 5:
        for rec in curated_rows:
            ing_lower = rec[1].lower()
            if norm in ing_lower or ing_lower in norm:
                return rec, False
            aliases = [a.strip().lower() for a in rec[2].split(",") if a.strip()]
            if any(len(a) >= 5 and (a in tok_lower or tok_lower in a) for a in aliases):
                return rec, False

    # 6. High-precision OCR typo-tolerant fuzzy match via rapidfuzz (non-digit tokens >= 5 chars)
    if rf_process is not None and 5 <= len(norm_hyph) <= 45 and not any(c.isdigit() for c in norm_hyph):
        candidates: List[str] = []
        nlen = len(norm_hyph)
        for l in range(max(5, nlen - 2), min(46, nlen + 3)):
            candidates.extend(fuzzy_buckets.get(l, ()))
        if candidates:
            hit = rf_process.extractOne(norm_hyph, candidates, scorer=fuzz.ratio, score_cutoff=80.0)
            if hit:
                matched_key, score, _ = hit
                return fuzzy_key_to_rec[matched_key], True

    return None, False


def assess_ingredients(raw_text: str, db: Session) -> Dict[str, Any]:
    tokens = tokenize_ingredients(raw_text)
    if not tokens:
        return {
            "status": "INCOMPLETE",
            "reason": "No ingredient list was provided or extracted.",
            "total_tokens": 0,
            "matched_count": 0,
            "unknown_count": 0,
            "coverage": 0.0,
            "average_risk": None,
            "max_risk": None,
            "effective_risk": None,
            "iss": None,
            "critical_flagged": False,
            "matched_ingredients": [],
            "unknown_ingredients": [],
            "xai_attributions": [],
        }

    index = _get_kb_index(db)

    matched_items = []
    unknown_items = []

    for token in tokens:
        found, is_fuzzy = _lookup_record(token, index)

        if found:
            src_ref = f"{found[5]} (OCR Fuzzy Match)" if is_fuzzy else found[5]
            matched_items.append({
                "ingredient_id": found[0],
                "raw_token": token,
                "name": found[1],
                "risk_value": found[3],
                "category": found[4],
                "source_reference": src_ref,
                "description": found[6],
                "matched": True,
            })
        else:
            unknown_items.append({
                "ingredient_id": None,
                "raw_token": token,
                "name": token,
                "risk_value": None,
                "category": "Unverified / Not in Knowledge Base",
                "source_reference": "Unverified",
                "description": "Not found in verified safety knowledge base; never assumed safe.",
                "matched": False,
            })

    total_tokens = len(tokens)
    matched_count = len(matched_items)
    unknown_count = len(unknown_items)
    coverage = round(matched_count / total_tokens, 4)

    critical_items = [m for m in matched_items if m["risk_value"] >= 1.0]
    critical_flagged = len(critical_items) > 0

    if matched_count == 0 or coverage < COVERAGE_THRESHOLD:
        return {
            "status": "INCOMPLETE",
            "reason": (
                f"Only {matched_count} of {total_tokens} ingredients ({int(coverage * 100)}%) "
                f"could be verified against the knowledge base (minimum {int(COVERAGE_THRESHOLD * 100)}% required)."
            ),
            "total_tokens": total_tokens,
            "matched_count": matched_count,
            "unknown_count": unknown_count,
            "coverage": coverage,
            "average_risk": None,
            "max_risk": None,
            "effective_risk": None,
            "iss": None,
            "critical_flagged": critical_flagged,
            "matched_ingredients": matched_items,
            "unknown_ingredients": unknown_items,
            "xai_attributions": [],
        }

    risks = [m["risk_value"] for m in matched_items]
    avg_risk = sum(risks) / len(risks)
    max_risk = max(risks)
    # Corrected Eq (3): Peak-Aware Ingredient Safety Score
    effective_risk = 0.50 * avg_risk + 0.50 * max_risk
    iss = round(100.0 * (1.0 - effective_risk), 2)

    # Exact Additive XAI Attribution of Eq (3): ISS = 100 - sum(mean_penalty + peak_penalty)
    peak_count = sum(1 for r in risks if r == max_risk and max_risk > 0.0)
    xai_attributions = []
    for m in matched_items:
        r_val = m["risk_value"]
        mean_pen = round(-(50.0 / matched_count) * r_val, 2)
        peak_pen = round(-(50.0 / peak_count) * max_risk, 2) if (max_risk > 0.0 and r_val == max_risk and peak_count > 0) else 0.0
        total_pen = round(mean_pen + peak_pen, 2)
        xai_attributions.append({
            "name": m["name"],
            "raw_token": m["raw_token"],
            "risk_value": r_val,
            "category": m["category"],
            "source_reference": m["source_reference"],
            "mean_penalty": mean_pen,
            "peak_penalty": peak_pen,
            "total_penalty": total_pen,
            "is_peak": peak_pen < 0.0,
        })
    xai_attributions.sort(key=lambda x: (x["total_penalty"], -x["risk_value"]))

    return {
        "status": "COMPLETE",
        "reason": "Ingredient evidence verified against knowledge base.",
        "total_tokens": total_tokens,
        "matched_count": matched_count,
        "unknown_count": unknown_count,
        "coverage": coverage,
        "average_risk": round(avg_risk, 4),
        "max_risk": round(max_risk, 4),
        "effective_risk": round(effective_risk, 4),
        "iss": iss,
        "critical_flagged": critical_flagged,
        "matched_ingredients": matched_items,
        "unknown_ingredients": unknown_items,
        "xai_attributions": xai_attributions,
    }
