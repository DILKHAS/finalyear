"""
OCR Service using EasyOCR (Table 3.3) to extract ONLY verified/clean cosmetic & consumer
ingredients from packaging images, with image upscaling/enhancement, distributor/address
filtering, and typo-tolerant comma-separated splitting.
"""

import io
import json
import os
import re
from typing import Dict, Any, List, Optional, Set, Tuple
import numpy as np
from PIL import Image, ImageFilter, ImageOps

try:
    from rapidfuzz import fuzz, process as rf_process
except ImportError:
    fuzz = None
    rf_process = None

_reader = None
_ocr_error = None
_COSING_TOKENS: Optional[Set[str]] = None
_COSING_BUCKETS: Optional[Dict[int, List[str]]] = None

# Header keywords marking the start of an ingredient list (including common OCR misreads)
START_HEADER_RE = re.compile(
    r"(?:active|inactive|key|other|full)?\s*(?:[il1]ngred[il1]ents?(?:\s+list)?|composit[il1]on|inci\s+list)\s*[:;\-]?\s*",
    re.IGNORECASE,
)

# Section markers indicating non-ingredient packaging text AFTER ingredients end
STOP_MARKER_RE = re.compile(
    r"(?:"
    r"\bwarnings?\b|\bcautions?\b|\bprecautions?\b|\bnote\s*:|"
    r"\bdirections?(?:\s+for\s+use)?\b|\bhow\s+to\s+use\b|\busage\b|\bapplication\b|"
    r"\bfor\s+external\s+use\b|\bkeep\s+out\s+of\s+reach\b|\bavoid\s+contact\b|"
    r"\bdiscontinue\s+use\b|\bstorage\b|\bstore\s+in\b|"
    r"\bmanufactured\s+by\b|\bmfg\.?\s*by\b|\bmfd\.?\s*by\b|\bmarketed\s+by\b|"
    r"\bdistributed\s+by\b|\bdist\.?\b|\bimported\s+by\b|\bpacked\s+by\b|"
    r"\bmade\s+in\b|\bcrafted\s+in\b|\bcountry\s+of\s+origin\b|"
    r"\bnot\s+tested\s+on\s+animals\b|\bamericains?\b|\bus\s+and\s+non[\s\-]?us\b|"
    r"\bnet\s*(?:wt\.?|weight|vol\.?|qty|content)\b|\bbatch\s*no\b|\bm\.?r\.?p\.?\b|"
    r"\bexp\.?\s*date\b|\bbest\s+before\b|\buse\s+before\b|"
    r"\bcustomer\s+care\b|\bconsumer\s+care\b|\bquestions\s*\??\b|"
    r"\bdermatologist\s+tested\b|\bsuitable\s+for\b|"
    r"\blondon\b|\bdublin\b|\breynoldsburg\b|\bohio\b|\b\d{5}\s*usa\b|\b\d{1,2}m\b|"
    r"\bpat\.?\s*w+|\bpatents?\b|bbwinc|https?://|www\."
    r")",
    re.IGNORECASE,
)

# Sentence/fragment filter for non-ingredient packaging clutter & address/batch tokens
NON_INGREDIENT_PHRASE_RE = re.compile(
    r"(?:"
    r"\bapply\b|\bmassage\b|\brinse\b|\bwash\s+off\b|\btake\s+a\b|"
    r"\bexternal\s+use\b|\bchildren\b|\beyes\b|\bphysician\b|\birritation\s+occurs\b|"
    r"\bsunlight\b|\bcool\s+(?:and\s+)?dry\b|\bbatch\b|\bexpiry\b|\bm\.?r\.?p\b|"
    r"\bmanufactured\b|\bmarketed\b|\bdistributed\b|\bdist\b|\bhelpline\b|\bemail\b|"
    r"\bparaben[\s\-]*free\b|\bsulfate[\s\-]*free\b|\bcruelty[\s\-]*free\b|"
    r"\bvegan\b|\bclinically\s+proven\b|\bday\s+and\s+night\b|"
    r"\blondon\b|\bdublin\b|\bdubin\b|\busa\b|\bohio\b|\bohie\b|\breynoldsbur|\bpvt\b|\bltd\b|"
    r"\bpatents?\b|\bbbwin[c]?\b|\bcem/|\bcom/|\bwww|\bamericains\b|\b\d{1,2}m\b|"
    r"^[a-f0-9]{6,}$"
    r")",
    re.IGNORECASE,
)


def _load_cosing_lexicon() -> Tuple[Set[str], Dict[int, List[str]]]:
    """Load 37k+ lowercase INCI/Food names & length buckets for smart OCR splitting & typo repair."""
    global _COSING_TOKENS, _COSING_BUCKETS
    if _COSING_TOKENS is not None and _COSING_BUCKETS is not None:
        return _COSING_TOKENS, _COSING_BUCKETS

    tokens: Set[str] = set()
    buckets: Dict[int, List[str]] = {}
    kb_path = os.path.join(
        os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
        "data",
        "cosing_expanded_kb.json",
    )
    if os.path.exists(kb_path):
        try:
            with open(kb_path, encoding="utf-8") as f:
                data = json.load(f)
            for item in data:
                for raw_cand in [item.get("name") or ""] + (item.get("aliases") or "").split(","):
                    al = raw_cand.strip().lower()
                    if len(al) >= 3 and al not in tokens:
                        tokens.add(al)
                        if 5 <= len(al) <= 35 and not any(c.isdigit() for c in al):
                            buckets.setdefault(len(al), []).append(al)
        except Exception:
            pass
    _COSING_TOKENS = tokens
    _COSING_BUCKETS = buckets
    return _COSING_TOKENS, _COSING_BUCKETS


def _fuzzy_lookup_kb(cand: str, buckets: Dict[int, List[str]], cutoff: float = 82.0) -> Optional[str]:
    if rf_process is None or not buckets or len(cand) < 5 or any(c.isdigit() for c in cand):
        return None
    cands: List[str] = []
    nlen = len(cand)
    for l in range(max(5, nlen - 2), min(36, nlen + 3)):
        cands.extend(buckets.get(l, ()))
    if not cands:
        return None
    hit = rf_process.extractOne(cand, cands, scorer=fuzz.ratio, score_cutoff=cutoff)
    return hit[0] if hit else None


def get_easyocr_reader():
    global _reader, _ocr_error
    if _reader is None and _ocr_error is None:
        try:
            import easyocr
            _reader = easyocr.Reader(["en"], gpu=False, verbose=False)
        except Exception as exc:
            _ocr_error = str(exc)
    return _reader


def _preprocess_image_for_ocr(image: Image.Image) -> np.ndarray:
    """Upscale small label photos & enhance contrast/sharpness for cleaner EasyOCR reading."""
    rgb = image.convert("RGB")
    w, h = rgb.size
    if w < 1400:
        scale = min(2.4, 1400.0 / max(1, w))
        rgb = rgb.resize((int(w * scale), int(h * scale)), Image.Resampling.LANCZOS)
    gray = ImageOps.grayscale(rgb)
    enhanced = ImageOps.autocontrast(gray, cutoff=1)
    sharpened = enhanced.filter(ImageFilter.SHARPEN)
    return np.array(sharpened.convert("RGB"))


def _sort_ocr_boxes_into_lines(boxes: List[Any]) -> List[str]:
    """Sort EasyOCR detail=1 bounding boxes in natural top-to-bottom, left-to-right reading order."""
    items = []
    for entry in boxes:
        if not entry or len(entry) < 2:
            continue
        bbox, text = entry[0], str(entry[1]).strip()
        if not text:
            continue
        xs = [pt[0] for pt in bbox]
        ys = [pt[1] for pt in bbox]
        items.append((min(ys), sum(ys) / len(ys), min(xs), max(ys) - min(ys), text))

    if not items:
        return []

    items.sort(key=lambda it: (it[1], it[2]))
    lines: List[List[Any]] = []
    for it in items:
        placed = False
        for line in lines:
            avg_y = sum(x[1] for x in line) / len(line)
            avg_h = max(8.0, sum(x[3] for x in line) / len(line))
            if abs(it[1] - avg_y) <= 0.65 * avg_h:
                line.append(it)
                placed = True
                break
        if not placed:
            lines.append([it])

    ordered_lines = []
    for line in lines:
        line.sort(key=lambda it: it[2])
        ordered_lines.append(" ".join(it[4] for it in line).strip())
    return ordered_lines


def _split_merged_cosing_phrases(
    segment: str,
    kb_tokens: Set[str],
    kb_buckets: Dict[int, List[str]],
) -> List[str]:
    """
    If OCR dropped commas across a multi-ingredient chunk (even with 1-2 char typos like
    'Glcerin Cetyl Acohel Cocos Hucifeta'), split & repair phrases using longest-match + fuzzy KB lookup.
    """
    words = segment.split()
    if len(words) < 2 or not kb_tokens:
        return [segment]

    seg_low = re.sub(r"\([^)]*\)", "", segment).strip().lower()
    if seg_low in kb_tokens:
        return [segment]

    matched_parts: List[str] = []
    unmatched_buf: List[str] = []
    i = 0
    found_kb_count = 0

    while i < len(words):
        hit_end = None
        hit_display = None

        # 1. Longest exact phrase match (6 words down to 1)
        for span in range(min(6, len(words) - i), 0, -1):
            cand_raw = " ".join(words[i : i + span])
            cand_clean = re.sub(r"^[^a-zA-Z0-9]+|[^a-zA-Z0-9\.\)]+$", "", cand_raw).lower()
            cand_no_paren = re.sub(r"\([^)]*\)", "", cand_clean).strip()
            if cand_clean in kb_tokens or (cand_no_paren and cand_no_paren in kb_tokens):
                hit_end = i + span
                hit_display = cand_raw
                break

        # 2. Fuzzy phrase match (2 words down to 1) for OCR typos like 'Glcerin', 'Cetyl Acohel'
        if hit_end is None:
            for span in range(min(2, len(words) - i), 0, -1):
                cand_raw = " ".join(words[i : i + span])
                cand_clean = re.sub(r"[^a-zA-Z\s\-]", "", cand_raw).strip().lower()
                fuzzy_hit = _fuzzy_lookup_kb(cand_clean, kb_buckets, cutoff=83.0)
                if fuzzy_hit:
                    hit_end = i + span
                    hit_display = fuzzy_hit.title()
                    break

        if hit_end is not None and hit_display is not None:
            if unmatched_buf:
                matched_parts.append(" ".join(unmatched_buf))
                unmatched_buf = []
            matched_parts.append(hit_display)
            found_kb_count += 1
            i = hit_end
        else:
            unmatched_buf.append(words[i])
            i += 1

    if unmatched_buf:
        matched_parts.append(" ".join(unmatched_buf))

    if found_kb_count >= 2:
        return matched_parts
    return [segment]


def _looks_like_garbage_token(tok: str) -> bool:
    """Detect addresses, batch codes, URLs, or garbled alphanumeric packaging junk."""
    if not tok or len(tok) < 2:
        return True
    if NON_INGREDIENT_PHRASE_RE.search(tok):
        return True
    if "/" in tok and any(x in tok.lower() for x in ("patents", "www", ".com", "cem")):
        return True
    # Pure numbers or mostly numeric hex/batch/postal codes
    digits = sum(c.isdigit() for c in tok)
    letters = sum(c.isalpha() for c in tok)
    if letters < 2 or digits > letters:
        return True
    return False


def _looks_like_ingredient(tok: str, kb_tokens: Set[str], kb_buckets: Dict[int, List[str]]) -> bool:
    """Filter out remaining non-ingredient noise lines when label has no explicit header."""
    if _looks_like_garbage_token(tok) or len(tok.split()) > 9:
        return False
    low = re.sub(r"\([^)]*\)", "", tok).replace("*", "").strip().lower()
    if low in kb_tokens:
        return True
    if _fuzzy_lookup_kb(low, kb_buckets, cutoff=80.0):
        return True
    if re.search(
        r"(?:water|aqua|glycerin|alcohol|acid|extract|oil|butter|oxide|dimethicone|glycol|paraben|"
        r"sulfate|phosphate|benzoate|sorbate|citrate|lactate|stearate|oleate|palmitate|olivate|"
        r"carbonate|caprate|caprylate|chloride|hydroxide|edta|peg\-|ppg\-|ci\s*\d{4,5}|"
        r"ceramide|peptide|tocopherol|panthenol|niacinamide|allantoin|parfum|fragrance|"
        r"ferment|crosspolymer|copolymer|polysorbate|ceteareth|betaine|squalane)",
        tok,
        re.IGNORECASE,
    ):
        return True
    return False


def extract_ingredients_from_ocr_text(raw_lines: List[str]) -> str:
    """
    Isolate the ingredients section from raw OCR text lines, repair/split comma-less runs,
    filter packaging/address clutter, and return a strictly comma-separated ingredient list.
    """
    if not raw_lines:
        return ""

    kb_tokens, kb_buckets = _load_cosing_lexicon()
    joined = "\n".join(line.strip() for line in raw_lines if line and line.strip())
    if not joined:
        return ""

    has_header = False
    m_start = START_HEADER_RE.search(joined)
    if m_start:
        has_header = True
        body = joined[m_start.end() :]
    else:
        body = joined

    m_stop = STOP_MARKER_RE.search(body)
    if m_stop and m_stop.start() > 5:
        body = body[: m_stop.start()]

    body = re.sub(r"\bmay\s+contain\s*(?:\(\+/\-\)|\[\+/\-\])?\s*:?", ",", body, flags=re.IGNORECASE)
    body = body.replace("[+/-", ",").replace("+/-", ",")
    body = re.sub(r"\s*\(and\)\s*|\s+&\s+", ", ", body, flags=re.IGNORECASE)
    body = re.sub(r"(?<!Denat)(?<!\d)\.(?!\d)\s+", ", ", body)
    body = re.sub(r"[\n;|•·!]+", ", ", body)
    body = re.sub(r"(?<=\d),(?=\d)", "##NUMCOMMA##", body)

    raw_tokens: List[str] = []
    buf: List[str] = []
    depth = 0
    for ch in body:
        if ch in "([{":
            depth += 1
            buf.append(ch)
        elif ch in ")]}":
            depth = max(0, depth - 1)
            buf.append(ch)
        elif ch == "," and depth == 0:
            tok = "".join(buf).replace("##NUMCOMMA##", ",").strip()
            if tok:
                raw_tokens.append(tok)
            buf = []
        else:
            buf.append(ch)
    last = "".join(buf).replace("##NUMCOMMA##", ",").strip()
    if last:
        raw_tokens.append(last)

    final_ingredients: List[str] = []
    seen_low: Set[str] = set()

    for raw_tok in raw_tokens:
        cleaned = re.sub(r"^[•\-\*\s:\[\]]+", "", raw_tok)
        cleaned = re.sub(r"[\.\s\]\*:]+$", "", cleaned)
        if re.search(r"\bdenat$", cleaned, re.IGNORECASE):
            cleaned += "."
        cleaned = re.sub(r"\s+", " ", cleaned).strip()

        if _looks_like_garbage_token(cleaned):
            continue

        expanded_parts = _split_merged_cosing_phrases(cleaned, kb_tokens, kb_buckets)
        for part in expanded_parts:
            p = re.sub(r"^[•\-\*\s:\[\]]+|[\s\]\*:]+$", "", part).strip()
            if _looks_like_garbage_token(p) or len(p.split()) > 9:
                continue
            if not has_header and not _looks_like_ingredient(p, kb_tokens, kb_buckets):
                continue
            p_low = p.lower()
            if p_low not in seen_low:
                seen_low.add(p_low)
                final_ingredients.append(p)

    return ", ".join(final_ingredients)


def extract_text_from_image_bytes(image_bytes: bytes) -> Dict[str, Any]:
    try:
        image = Image.open(io.BytesIO(image_bytes))
        img_array = _preprocess_image_for_ocr(image)
    except Exception as exc:
        return {"success": False, "text": "", "error": f"Invalid image file: {exc}"}

    reader = get_easyocr_reader()
    if reader is None:
        return {
            "success": False,
            "text": "",
            "error": f"EasyOCR unavailable: {_ocr_error}",
        }

    try:
        boxes = reader.readtext(
            img_array,
            detail=1,
            paragraph=False,
            contrast_ths=0.1,
            adjust_contrast=0.5,
        )
        ordered_lines = _sort_ocr_boxes_into_lines(boxes)
        ingredients_only = extract_ingredients_from_ocr_text(ordered_lines)
        if not ingredients_only:
            return {
                "success": False,
                "text": "",
                "error": "No clear ingredient list detected in image. Try cropping closer to the Ingredients section.",
            }
        count = len([t for t in ingredients_only.split(", ") if t.strip()])
        return {
            "success": True,
            "text": ingredients_only,
            "ingredient_count": count,
            "engine": "EasyOCR (en) • Upscaled + Fuzzy INCI Filter",
        }
    except Exception as exc:
        return {"success": False, "text": "", "error": f"EasyOCR read error: {exc}"}
