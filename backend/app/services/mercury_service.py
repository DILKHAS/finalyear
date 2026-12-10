"""
Mercury Watchlist Check Service.
Cross-checks scanned product names & brands against the regulatory-verified
Mercury Alerts database (85 cosmetic products flagged for mercury contamination).
"""

import re
from typing import Optional, Dict, Any
from sqlalchemy.orm import Session
from ..models import MercuryAlertProduct

try:
    from rapidfuzz import fuzz
except ImportError:
    fuzz = None


def _norm(s: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"['’`]", "", (s or "").lower())).strip()


def check_mercury_watchlist(product_name: str, brand: str, db: Session) -> Optional[Dict[str, Any]]:
    pname = _norm(product_name)
    bname = _norm(brand)
    combined = f"{bname} {pname}".strip() if bname and bname != "unknown" else pname
    if not pname or len(pname) < 2:
        return None

    records = db.query(MercuryAlertProduct).all()
    for rec in records:
        rname = _norm(rec.name)
        aliases = [_norm(a) for a in (rec.aliases or "").split(",") if _norm(a)]
        candidates = [rname] + aliases

        # 1. Exact or alias match on product name or combined brand+name
        if pname in candidates or combined in candidates:
            return {
                "matched_name": rec.name,
                "brand": rec.brand,
                "image_url": rec.image_url,
                "source_reference": rec.source_reference,
                "risk_note": rec.risk_note,
            }

        if rec.exact_only:
            continue

        # 2. Substring match for distinctive multi-word mercury product names (>= 7 chars)
        for cand in candidates:
            if len(cand) >= 7 and (cand in pname or cand in combined):
                return {
                    "matched_name": rec.name,
                    "brand": rec.brand,
                    "image_url": rec.image_url,
                    "source_reference": rec.source_reference,
                    "risk_note": rec.risk_note,
                }

        # 3. High-precision typo match (ratio >= 88%) for multi-word names (>= 8 chars)
        if fuzz is not None and len(pname) >= 8:
            for cand in candidates:
                if len(cand) >= 8 and fuzz.ratio(pname, cand) >= 88.0:
                    return {
                        "matched_name": rec.name,
                        "brand": rec.brand,
                        "image_url": rec.image_url,
                        "source_reference": rec.source_reference,
                        "risk_note": rec.risk_note,
                    }

    return None
