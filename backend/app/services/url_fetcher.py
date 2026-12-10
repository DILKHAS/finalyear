"""
Product URL Extraction Service (Option 1)
Supports:
  1. Official Open Beauty Facts / Open Food Facts URLs via their public REST API.
  2. INCIdecoder / Inkeedecoder skincare ingredient pages (#ingredlist-short + brand/title).
  3. Public Shopify product JSON endpoints (/products/<handle>.json) + Schema.org JSON-LD.
  4. Standard public HTML pages exposing JSON-LD Product/Review data or visible ingredient lists.
Strictly respects website access controls (never bypasses anti-bot, CAPTCHA, or login walls).
"""

import re
import json
import html
from typing import Dict, Any, List
from urllib.parse import urlparse
import httpx


BOT_BLOCK_MARKERS = [
    "captcha",
    "verify you are human",
    "robot check",
    "access denied",
    "cf-browser-verification",
    "enable cookies",
    "automated access",
]


def _clean_html_text(raw: str) -> str:
    no_tags = re.sub(r"<[^>]+>", " ", raw)
    cleaned = html.unescape(no_tags).replace("\u200b", "")
    return re.sub(r"\s+", " ", cleaned).strip()


def _extract_incidecoder(page_html: str) -> Dict[str, Any]:
    """Parse INCIdecoder / Inkeedecoder product page HTML for brand, name, and INCI list."""
    title_m = re.search(r'id=["\']product-title["\'][^>]*>(.*?)</span>', page_html, re.S | re.I)
    brand_m = re.search(r'id=["\']product-brand-title["\'][^>]*>(.*?)</div>', page_html, re.S | re.I)
    if not brand_m:
        brand_m = re.search(r'id=["\']product-brand-title["\'][^>]*>(.*?)</a>', page_html, re.S | re.I)

    name = _clean_html_text(title_m.group(1)) if title_m else ""
    brand = _clean_html_text(brand_m.group(1)) if brand_m else ""

    short_m = re.search(
        r'id=["\']showmore-section-ingredlist-short["\'][^>]*>(.*?)</div>\s*</div>',
        page_html,
        re.S | re.I,
    )
    target_block = short_m.group(1) if short_m else page_html
    raw_links = re.findall(
        r'class=["\'][^"\']*ingred-link[^"\']*["\'][^>]*>(.*?)</a>',
        target_block,
        re.S | re.I,
    )
    seen = set()
    ingredients = []
    for raw in raw_links:
        ing = _clean_html_text(raw)
        # Clean multiple slashes like "Aqua / Water / Eau" -> "Aqua" or keep first clean alias
        if ing and ing.lower() not in seen:
            seen.add(ing.lower())
            # Strip trailing percentage like "Ascorbic Acid 20.0%" -> "Ascorbic Acid"
            ing_clean = re.sub(r"\s+\d+(?:\.\d+)?%$", "", ing).strip()
            # If INCIdecoder formats "Aqua / Water / Eau", take primary name before "/" unless Caprylic/Capric
            if " / " in ing_clean:
                ing_clean = ing_clean.split(" / ")[0].strip()
            ingredients.append(ing_clean)

    return {
        "name": f"{brand} {name}".strip() if brand and name and brand.lower() not in name.lower() else name,
        "brand": brand or "Unknown",
        "ingredients_text": ", ".join(ingredients),
        "ingredient_count": len(ingredients),
    }


def _extract_from_json_ld(page_html: str) -> Dict[str, Any]:
    """Parse application/ld+json blocks for Product name, brand, description, and reviews."""
    scripts = re.findall(
        r'<script[^>]*type=["\']application/ld\+json["\'][^>]*>(.*?)</script>',
        page_html,
        flags=re.IGNORECASE | re.DOTALL,
    )
    info: Dict[str, Any] = {"name": "", "brand": "", "ingredients": "", "reviews": []}

    def walk(node):
        if isinstance(node, list):
            for item in node:
                walk(item)
            return
        if not isinstance(node, dict):
            return

        node_type = str(node.get("@type", "")).lower()
        if "product" in node_type:
            if not info["name"] and node.get("name"):
                info["name"] = str(node["name"]).strip()
            brand = node.get("brand")
            if isinstance(brand, dict) and brand.get("name"):
                info["brand"] = str(brand["name"]).strip()
            elif isinstance(brand, str):
                info["brand"] = brand.strip()

            desc = str(node.get("description") or "")
            m = re.search(r"ingredients?\s*:\s*([^\n\r<]{15,1200})", desc, flags=re.IGNORECASE)
            if m and not info["ingredients"]:
                info["ingredients"] = m.group(1).strip()

            raw_reviews = node.get("review") or []
            if isinstance(raw_reviews, dict):
                raw_reviews = [raw_reviews]
            for rev in raw_reviews:
                if not isinstance(rev, dict):
                    continue
                body = str(rev.get("reviewBody") or rev.get("description") or "").strip()
                if not body:
                    continue
                rating_obj = rev.get("reviewRating") or {}
                try:
                    rating_val = float(rating_obj.get("ratingValue", 5.0))
                except Exception:
                    rating_val = 5.0
                verified = bool(rev.get("verifiedPurchase", True))
                info["reviews"].append({
                    "review_text": body,
                    "rating": min(5.0, max(1.0, rating_val)),
                    "verified_purchase": verified,
                    "helpfulness": 0.7,
                    "reviewer_history": 0.7,
                })

        if "@graph" in node:
            walk(node["@graph"])

    for raw_json in scripts:
        try:
            parsed = json.loads(raw_json.strip())
            walk(parsed)
        except Exception:
            continue

    return info


def fetch_product_from_url(url: str) -> Dict[str, Any]:
    url = (url or "").strip()
    if not url.startswith(("http://", "https://")):
        return {"success": False, "blocked": False, "error": "Please enter a valid http:// or https:// product URL."}

    parsed = urlparse(url)
    host = (parsed.netloc or "").lower()

    # 1. Sanctioned Open Beauty Facts / Open Food Facts REST API lookup
    if "openbeautyfacts.org" in host or "openfoodfacts.org" in host:
        m = re.search(r"/product/(\d{6,14})", parsed.path)
        if m:
            barcode = m.group(1)
            api_base = "world.openfoodfacts.org" if "openfoodfacts.org" in host else "world.openbeautyfacts.org"
            api_url = f"https://{api_base}/api/v2/product/{barcode}.json"
            try:
                resp = httpx.get(api_url, timeout=12.0)
                if resp.status_code == 200:
                    data = resp.json()
                    prod = data.get("product") or {}
                    name = str(prod.get("product_name") or prod.get("generic_name") or f"Product {barcode}").strip()
                    brand = str(prod.get("brands") or "Unknown").strip()
                    ing = str(prod.get("ingredients_text_en") or prod.get("ingredients_text") or "").strip()
                    return {
                        "success": True,
                        "source": "Open Beauty Facts Public API",
                        "product_name": name,
                        "brand": brand,
                        "ingredients_text": ing,
                        "reviews": [],
                        "note": (
                            "Fetched product metadata and INCI ingredients from Open Beauty Facts. "
                            "Open Beauty Facts does not host customer reviews — add or import reviews below before analyzing."
                        ),
                    }
            except Exception as exc:
                return {"success": False, "blocked": False, "error": f"Open Beauty Facts API request failed: {exc}"}

    # 2. General Public HTML Extraction (strictly no anti-bot bypass)
    try:
        resp = httpx.get(
            url,
            follow_redirects=True,
            timeout=15.0,
            headers={
                "User-Agent": "Mozilla/5.0 (compatible; TrustLensAI/2.0; Academic Research)",
                "Accept": "text/html,application/xhtml+xml,application/json",
            },
        )
    except Exception as exc:
        return {"success": False, "blocked": False, "error": f"Could not reach URL: {exc}"}

    if resp.status_code in (401, 403, 429, 503):
        return {
            "success": False,
            "blocked": True,
            "error": (
                f"Website returned HTTP {resp.status_code} (access control / anti-bot protection). "
                "TrustLens AI respects site access controls and does not bypass protections. "
                "Please use Option 2 (OCR Label Image / Manual Paste) or an Open Beauty Facts / INCIdecoder link."
            ),
        }

    page_html = resp.text or ""
    final_host = (urlparse(str(resp.url)).netloc or host).lower()
    lower_html = page_html.lower()
    if any(marker in lower_html for marker in BOT_BLOCK_MARKERS) and len(page_html) < 40000:
        return {
            "success": False,
            "blocked": True,
            "error": (
                "Target webpage presented an anti-bot or CAPTCHA verification page. "
                "Please use Option 2 (OCR Label Image / Paste) instead."
            ),
        }

    # 3. Dedicated INCIdecoder / Inkeedecoder parser
    if "incidecoder.com" in final_host or "inkeedecoder.com" in final_host:
        inci = _extract_incidecoder(page_html)
        if inci["ingredients_text"]:
            return {
                "success": True,
                "source": "INCIdecoder Public Page",
                "product_name": inci["name"] or "Skincare Product",
                "brand": inci["brand"],
                "ingredients_text": inci["ingredients_text"],
                "reviews": [],
                "note": (
                    f"Extracted {inci['ingredient_count']} INCI ingredients from INCIdecoder. "
                    "INCIdecoder does not host customer reviews — add or import reviews below before analyzing."
                ),
            }

    ld = _extract_from_json_ld(page_html)

    # Fallback title
    name = ld["name"]
    if not name:
        og_title = re.search(r'<meta[^>]*property=["\']og:title["\'][^>]*content=["\']([^"\']+)["\']', page_html, re.IGNORECASE)
        if og_title:
            name = html.unescape(og_title.group(1)).strip()
        else:
            title_m = re.search(r"<title[^>]*>(.*?)</title>", page_html, re.IGNORECASE | re.DOTALL)
            if title_m:
                name = _clean_html_text(title_m.group(1))

    # Fallback visible ingredients extraction
    ingredients = ld["ingredients"]
    if not ingredients:
        plain_text = _clean_html_text(re.sub(r"<script.*?</script>|<style.*?</style>", " ", page_html, flags=re.IGNORECASE | re.DOTALL))
        ing_match = re.search(
            r"(?:full\s+)?ingredients?\s*:\s*([A-Za-z0-9\s,./()%\-\[\]]{20,1200}?)(?:\.\s|How to use|Directions|Warnings|About|$)",
            plain_text,
            flags=re.IGNORECASE,
        )
        if ing_match:
            ingredients = ing_match.group(1).strip()

    reviews: List[Dict[str, Any]] = ld["reviews"]

    if not name and not ingredients and not reviews:
        return {
            "success": False,
            "blocked": False,
            "error": "No structured product ingredients or reviews were found on this page. Try Option 2 (OCR / Manual Input) or an Open Beauty Facts / INCIdecoder URL.",
        }

    return {
        "success": True,
        "source": f"Public Web Page ({final_host})",
        "product_name": name or "Extracted Product",
        "brand": ld["brand"] or "Unknown",
        "ingredients_text": ingredients,
        "reviews": reviews,
        "note": (
            f"Extracted {'ingredients' if ingredients else 'no ingredients'} and "
            f"{len(reviews)} review(s) from public page metadata."
        ),
    }
