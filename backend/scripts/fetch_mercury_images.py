import html as htmllib
import json
import os
import re
import subprocess
import sys
import urllib.parse
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from app.data.mercury_products import MERCURY_WATCHLIST_PRODUCTS

try:
    from rapidfuzz import fuzz
except ImportError:
    fuzz = None

HTML_PATH = "datasets/raw_cosing/cdph_mercury.html"
OUT_DIR = os.path.abspath(os.path.join("..", "frontend", "public", "mercury-images"))
MAP_OUT = os.path.abspath(os.path.join("app", "data", "mercury_image_map.json"))
os.makedirs(OUT_DIR, exist_ok=True)

raw_html = open(HTML_PATH, encoding="utf-8", errors="ignore").read()
img_matches = re.findall(r'<img[^>]+src=["\']([^"\']*PublishingImages[^"\']+)["\'][^>]*>', raw_html, re.I)

cdph_items = []
seen_src = set()
for src in img_matches:
    clean_src = htmllib.unescape(src).strip()
    if clean_src.lower().endswith(".svg") or "tiktok.png" in clean_src.lower():
        continue
    if clean_src in seen_src:
        continue
    seen_src.add(clean_src)
    fname = clean_src.rsplit("/", 1)[-1]
    base_name = re.sub(r"\.[a-zA-Z0-9]+$", "", urllib.parse.unquote(fname))
    base_clean = re.sub(r"[_\-]+", " ", base_name).strip()
    cdph_items.append((clean_src, base_clean, fname))

EXPLICIT_CDPH_HINTS = {
    "Dia": "Unlabeled%20-%20_Dia.png",
    "Noche": "Unlabeled%20-%20_Noche.png",
    "L.E. Creams Crema Aclarante de Dia": "LECreams_Dia.png",
    "L.E. Creams Crema Aclarante de Noche": "LECreams_Noche.png",
    "Chandni Whitening Cream": "Chandni%20Lightening%20Cream.png",
    "Best": "Best.png",
    "Goree Beauty Cream": "Goree%20Beauty%20Cream.png",
    "Goree Day & Night Beauty Cream": "Goree%20Day%20&%20Night%20Beauty%20Cream.png",
    "Pomada de la Campana del Dr. Bell": "Pomada%20de%20la%20Campana.png",
    "Natural Body Recipe Skin Whitening": "Natural%20Body%20Recipe%20Skin%20Whitening%20Powder.png",
    "Eskinol Skin Therapy Gluta-Milk": "Eskinol%20Skin%20Therapy%20Gluta-Milk%20Whitening%20Face%20Powder.png",
    "Super White Beauty Cream": "Super_White.png",
    "Aina Whitening Cream": None,
    "F Tune": None,
    "Faiza": None,
    "Luca": None,
}

def slugify(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")

def norm(s: str) -> str:
    return re.sub(r"[^a-z0-9\s]", " ", s.lower()).strip()

downloads = []
url_map = {}

for prod in MERCURY_WATCHLIST_PRODUCTS:
    pname = prod["name"]
    chosen_src = None
    if pname in EXPLICIT_CDPH_HINTS:
        hint = EXPLICIT_CDPH_HINTS[pname]
        if hint is not None:
            for src, _, fname in cdph_items:
                if fname.lower() == hint.lower():
                    chosen_src = src
                    break
    else:
        pn = norm(pname)
        best_score = 0
        for src, bclean, fname in cdph_items:
            bn = norm(bclean)
            if "unlabeled" in bn and len(bn.replace("unlabeled", "").strip()) < 3:
                continue
            if pn == bn or pn in bn or bn in pn:
                score = 100
            elif fuzz is not None:
                score = fuzz.token_set_ratio(pn, bn)
            else:
                score = 0
            if score > best_score:
                best_score = score
                chosen_src = src if score >= 76 else chosen_src

    if chosen_src:
        ext = os.path.splitext(chosen_src.split("?")[0])[1].lower() or ".png"
        local_name = f"{slugify(pname)}{ext}"
        local_path = os.path.join(OUT_DIR, local_name)
        full_url = "https://www.cdph.ca.gov" + chosen_src.replace(" ", "%20")
        downloads.append((pname, full_url, local_path, f"/mercury-images/{local_name}"))

def dl_one(task):
    pname, full_url, local_path, web_path = task
    if os.path.exists(local_path) and os.path.getsize(local_path) > 500:
        return pname, web_path, True
    res = subprocess.run(
        ["curl.exe", "-s", "-L", "--fail", full_url, "-o", local_path],
        capture_output=True,
    )
    ok = res.returncode == 0 and os.path.exists(local_path) and os.path.getsize(local_path) > 500
    if not ok and os.path.exists(local_path):
        os.remove(local_path)
    return pname, web_path, ok

with ThreadPoolExecutor(max_workers=8) as ex:
    results = list(ex.map(dl_one, downloads))

ok_count = 0
for pname, web_path, ok in results:
    if ok:
        url_map[pname] = web_path
        ok_count += 1
    else:
        print("FAILED download:", pname)

with open(MAP_OUT, "w", encoding="utf-8") as f:
    json.dump(url_map, f, indent=2)

print(f"Downloaded {ok_count} / {len(MERCURY_WATCHLIST_PRODUCTS)} official CDPH photos -> {OUT_DIR}")
missing = [p["name"] for p in MERCURY_WATCHLIST_PRODUCTS if p["name"] not in url_map]
print("Remaining without photo:", missing)
