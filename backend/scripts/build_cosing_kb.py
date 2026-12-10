"""
Build Expanded Ingredient Knowledge Base for TrustLens AI (Phase II).

Combines:
  1. Curated Clinical Core (app.data.seed_ingredients.SEED_INGREDIENTS - 99 high-priority entries)
  2. Official EU CosIng Ingredients & Fragrance Inventory (24,124 INCI entries)
  3. EU Reg. (EC) No 1223/2009 Annex II (Prohibited -> 1.0), Annex III (Restricted -> 0.3 / 0.7),
     Annex IV (Permitted Colorants -> 0.0 / 0.3), Annex V (Preservatives -> 0.3),
     Annex VI (UV Filters -> 0.3)
  4. Open Beauty Facts Ingredient Taxonomy multilingual/common synonyms (22,286 nodes)
  5. Common US FD&C Colorants & INCI shorthand aliases

Outputs:
  - backend/app/data/cosing_expanded_kb.json (fast startup loader for SQLite/PostgreSQL)
  - backend/datasets/cosing_ingredients_kb.csv (full inspectable CSV dataset)
"""

import csv
import json
import os
import re
import sys
from collections import Counter

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND_DIR)

from app.data.seed_ingredients import SEED_INGREDIENTS

RAW_DIR = os.path.join(BACKEND_DIR, "datasets", "raw_cosing")
OUT_JSON = os.path.join(BACKEND_DIR, "app", "data", "cosing_expanded_kb.json")
OUT_CSV = os.path.join(BACKEND_DIR, "datasets", "cosing_ingredients_kb.csv")

# Additional real-world label variants & US FD&C dye aliases often omitted in EU-only CosIng strings
EXTRA_LABEL_ENTRIES = [
    {
        "name": "FD&C Yellow No. 5 (CI 19140 / Tartrazine)",
        "aliases": "yellow 5,yellow 5 lake,fd&c yellow 5,fd&c yellow no. 5,tartrazine,ci 19140,acid yellow 23",
        "risk_value": 0.3,
        "category": "Synthetic Colorant (Annex IV)",
        "source_reference": "Reg. (EC) 1223/2009 Annex IV (CI 19140) / US FDA",
        "description": "Synthetic yellow azo dye permitted in cosmetics; occasional sensitivity in aspirin-intolerant individuals.",
    },
    {
        "name": "FD&C Blue No. 1 (CI 42090)",
        "aliases": "blue 1,blue 1 lake,fd&c blue 1,fd&c blue no. 1,brilliant blue fcf,ci 42090",
        "risk_value": 0.3,
        "category": "Synthetic Colorant (Annex IV)",
        "source_reference": "Reg. (EC) 1223/2009 Annex IV (CI 42090) / US FDA",
        "description": "Synthetic triarylmethane blue cosmetic dye permitted under EU Annex IV.",
    },
    {
        "name": "FD&C Red No. 40 (CI 16035 / Allura Red)",
        "aliases": "red 40,red 40 lake,fd&c red 40,fd&c red no. 40,allura red ac,ci 16035",
        "risk_value": 0.3,
        "category": "Synthetic Colorant (Annex IV)",
        "source_reference": "Reg. (EC) 1223/2009 Annex IV (CI 16035) / US FDA",
        "description": "Synthetic red azo pigment permitted for cosmetic coloration.",
    },
    {
        "name": "D&C Red No. 33 (CI 17200)",
        "aliases": "red 33,red 33 lake,d&c red 33,d&c red no. 33,ci 17200,acid red 33",
        "risk_value": 0.3,
        "category": "Synthetic Colorant (Annex IV)",
        "source_reference": "Reg. (EC) 1223/2009 Annex IV (CI 17200) / US FDA",
        "description": "Synthetic monoazo cosmetic dye restricted in lip products under FDA rules.",
    },
    {
        "name": "FD&C Yellow No. 6 (CI 15985 / Sunset Yellow)",
        "aliases": "yellow 6,yellow 6 lake,fd&c yellow 6,sunset yellow fcf,ci 15985",
        "risk_value": 0.3,
        "category": "Synthetic Colorant (Annex IV)",
        "source_reference": "Reg. (EC) 1223/2009 Annex IV (CI 15985) / US FDA",
        "description": "Synthetic yellow-orange azo colorant permitted under EU Annex IV.",
    },
    {
        "name": "Camellia Sinensis (Green Tea) Leaf Extract",
        "aliases": "green tea leaf extract,green tea extract,camellia sinensis leaf extract,camellia sinensis extract",
        "risk_value": 0.0,
        "category": "Antioxidant Botanical",
        "source_reference": "EU CosIng (CAS 84650-60-2)",
        "description": "Polyphenol-rich botanical extract providing soothing and antioxidant protection.",
    },
    {
        "name": "Citrus Aurantium Peel Oil",
        "aliases": "citrus aurantium peel oil,orange peel oil,bitter orange peel oil",
        "risk_value": 0.7,
        "category": "Fragrance Allergen / Citrus Oil",
        "source_reference": "Reg. (EC) 1223/2009 Annex III (Fragrance Allergen Group)",
        "description": "Citrus essential oil containing limonene/linalool terpenes and potential phototoxic furocoumarins.",
    },
]

# Keywords indicating high sensitization, endocrine, or corrosive hazard within Annex III
HIGH_CONCERN_ANNEX3_KEYWORDS = (
    "phenylenediamine",
    "toluene-2,5-diamine",
    "diaminophenol",
    "aminophenol",
    "resorcinol",
    "pyrogallol",
    "formaldehyde",
    "hydroquinone",
    "hydrogen peroxide",
    "thioglycolic",
    "boric acid",
    "borate",
    "tetraborate",
    "ammonia",
    "naphthyl",
    "silver nitrate",
    "selenium",
    "lead",
    "mercury",
    "cadmium",
    "chrom",
    "linalool",
    "limonene",
    "citronellol",
    "geraniol",
    "eugenol",
    "isoeugenol",
    "cinnamal",
    "cinnamyl",
    "coumarin",
    "citral",
    "farnesol",
    "evernia",
    "oakmoss",
    "treemoss",
    "benzyl salicylate",
    "benzyl cinnamate",
    "benzyl benzoate",
    "benzyl alcohol",
    "anise alcohol",
    "hexyl cinnamal",
    "hydroxycitronellal",
    "alpha-isomethyl ionone",
    "amyl cinnamal",
    "musk",
    "peroxide",
    "retinol",
    "retinyl",
    "talc",
)

PROHIBITED_KEYWORDS = (
    "formaldehyde",
    "butylphenyl methylpropional",
    "lilial",
    "methylisothiazolinone",
    "methylchloroisothiazolinone",
    "hydroquinone",
    "triclosan",
    "mercury",
    "lead acetate",
    "phthalate",
)


def clean_str(val: str) -> str:
    return " ".join((val or "").replace("\u200b", "").split()).strip()


def clean_alias_token(val: str) -> str:
    t = clean_str(val).lower()
    t = re.sub(r"^\(\*\)", "", t).strip()
    return t


def load_annex_sets():
    """Extract reference numbers and chemical/INCI tokens from Annexes II-VI."""
    annex2_tokens = set()
    annex2_refs = set()
    annex3_high_refs = set()
    annex3_refs = set()
    annex5_refs = set()
    annex6_refs = set()

    def parse_semi_tokens(text: str):
        out = []
        for part in re.split(r"[;/]", text or ""):
            tok = clean_alias_token(part)
            if tok and len(tok) >= 3 and len(tok) <= 120:
                out.append(tok)
        return out

    # Annex II (Prohibited)
    p2 = os.path.join(RAW_DIR, "COSING_Annex.II_v2.csv")
    if os.path.exists(p2):
        with open(p2, encoding="utf-8", errors="replace") as f:
            for r in csv.DictReader(f):
                ref = clean_str(r.get("Reference Number"))
                if ref:
                    annex2_refs.add(ref)
                for col in ("Identified INGREDIENTS or substances e.g.", "Chemical name / INN"):
                    for tok in parse_semi_tokens(r.get(col)):
                        # Only treat as safe exact INCI/substance token if not overly noisy punctuation
                        if re.match(r"^[a-z0-9\s\-,\.'()]+$", tok):
                            annex2_tokens.add(tok)

    # Annex III (Restricted)
    p3 = os.path.join(RAW_DIR, "COSING_Annex.III_v2.csv")
    if os.path.exists(p3):
        with open(p3, encoding="utf-8", errors="replace") as f:
            for r in csv.DictReader(f):
                ref = clean_str(r.get("Reference number"))
                if ref:
                    annex3_refs.add(ref)
                    blob = (
                        (r.get("Name of Common Ingredients Glossary") or "")
                        + " "
                        + (r.get("Chemical name / INN") or "")
                        + " "
                        + (r.get("Identified INGREDIENTS or substances e.g.") or "")
                        + " "
                        + (r.get("Wording of conditions of use and warnings") or "")
                    ).lower()
                    if any(kw in blob for kw in HIGH_CONCERN_ANNEX3_KEYWORDS):
                        annex3_high_refs.add(ref)

    # Annex V (Preservatives)
    p5 = os.path.join(RAW_DIR, "COSING_Annex.V_v2.csv")
    if os.path.exists(p5):
        with open(p5, encoding="utf-8", errors="replace") as f:
            for r in csv.DictReader(f):
                ref = clean_str(r.get("Reference number"))
                if ref:
                    annex5_refs.add(ref)

    # Annex VI (UV Filters)
    p6 = os.path.join(RAW_DIR, "COSING_Annex.VI_v2.csv")
    if os.path.exists(p6):
        with open(p6, encoding="utf-8", errors="replace") as f:
            for r in csv.DictReader(f):
                ref = clean_str(r.get("Reference number"))
                if ref:
                    annex6_refs.add(ref)

    return {
        "annex2_tokens": annex2_tokens,
        "annex2_refs": annex2_refs,
        "annex3_refs": annex3_refs,
        "annex3_high_refs": annex3_high_refs,
        "annex5_refs": annex5_refs,
        "annex6_refs": annex6_refs,
    }


def load_obf_synonyms():
    """Map COSING Ref No and normalized names to English/French/common synonyms from Open Beauty Facts taxonomy."""
    obf_path = os.path.join(RAW_DIR, "obf_ingredients_taxonomy.json")
    ref_to_aliases = {}
    name_to_aliases = {}
    if not os.path.exists(obf_path):
        return ref_to_aliases, name_to_aliases

    with open(obf_path, encoding="utf-8") as f:
        data = json.load(f)

    for _, node in data.items():
        cosing_refs = []
        cosing_obj = node.get("cosing") or {}
        if isinstance(cosing_obj, dict):
            for val in cosing_obj.values():
                for part in str(val).split(","):
                    p = part.strip()
                    if p.isdigit():
                        cosing_refs.append(p)

        names_dict = node.get("name") or {}
        syns_dict = node.get("synonyms") or {}
        collected = set()
        for lang in ("en", "fr", "es", "de", "it", "pt"):
            nm = clean_str(names_dict.get(lang, "")).lower()
            if nm and 2 <= len(nm) <= 120:
                collected.add(nm)
            for s in (syns_dict.get(lang) or []):
                st = clean_str(s).lower()
                if st and 2 <= len(st) <= 120:
                    collected.add(st)

        en_main = clean_str(names_dict.get("en", "")).lower()
        for ref in cosing_refs:
            ref_to_aliases.setdefault(ref, set()).update(collected)
        if en_main and collected:
            name_to_aliases.setdefault(en_main, set()).update(collected)

    return ref_to_aliases, name_to_aliases


def load_fragrance_allergens():
    """Load 81 official EU Fragrance Allergens from Reg. (EU) 2023/1545 (INCIDB dataset)."""
    path = os.path.join(RAW_DIR, "eu_fragrance_allergens.json")
    allergen_names = set()
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
        for entry in data.get("entries", []):
            for nm in (entry.get("legal_names") or []):
                c = clean_str(nm).lower()
                if len(c) >= 3:
                    allergen_names.add(c)
            if entry.get("label_as"):
                c = clean_str(entry["label_as"]).lower()
                if len(c) >= 3:
                    allergen_names.add(c)
    return allergen_names


def classify_cosing_row(inci_name: str, restriction: str, function: str, cmr_hit: bool, annex_info: dict, allergen_names: set):
    """Determine (risk_value, category, source_reference) using EC 1223/2009 Annex rules."""
    inci_lower = inci_name.lower()
    res_clean = clean_str(restriction)
    res_upper = res_clean.upper()
    func_clean = clean_str(function)
    primary_cat = func_clean.split(",")[0].strip().title() if func_clean else "Cosmetic Ingredient"
    if len(primary_cat) > 120:
        primary_cat = primary_cat[:117] + "..."

    # 1. Annex II Prohibited -> 1.0 Critical
    if (
        re.search(r"\bII\s*/", res_upper)
        or "ANNEX II" in res_upper
        or inci_lower in annex_info["annex2_tokens"]
        or any(kw in inci_lower for kw in PROHIBITED_KEYWORDS)
        or cmr_hit
    ):
        ref_tag = f"Reg. (EC) 1223/2009 Annex II ({res_clean})" if res_clean else "Reg. (EC) 1223/2009 Annex II (Prohibited)"
        return 1.0, f"Prohibited / {primary_cat}"[:140], ref_tag[:240]

    # 2. Annex III Restricted or EU 2023/1545 Fragrance Allergen -> 0.7 if sensitizer/allergen/corrosive, else 0.3
    m3 = re.findall(r"\bIII\s*/\s*(\d+[a-z]?)", res_upper)
    if inci_lower in allergen_names:
        return 0.7, f"EU Fragrance Allergen ({primary_cat})"[:140], "Reg. (EU) 2023/1545 / EU CosIng Allergen"

    if m3 or "ANNEX III" in res_upper:
        is_high = any(ref.lower() in annex_info["annex3_high_refs"] for ref in m3) or any(
            kw in inci_lower for kw in HIGH_CONCERN_ANNEX3_KEYWORDS
        )
        risk = 0.7 if is_high else 0.3
        label = "Restricted Sensitizer / Allergen" if is_high else "Restricted Concentration Limit"
        return risk, f"{label} ({primary_cat})"[:140], f"Reg. (EC) 1223/2009 {res_clean}"[:240]

    # 3. Annex V Preservatives -> 0.3 (unless critical already handled by SEED_INGREDIENTS / Annex II)
    if re.search(r"\bV\s*/", res_upper) or "ANNEX V" in res_upper:
        return 0.3, f"Regulated Preservative ({primary_cat})"[:140], f"Reg. (EC) 1223/2009 Annex V ({res_clean})"[:240]

    # 4. Annex VI UV Filters -> 0.3
    if re.search(r"\bVI\s*/", res_upper) or "ANNEX VI" in res_upper:
        return 0.3, f"Regulated UV Filter ({primary_cat})"[:140], f"Reg. (EC) 1223/2009 Annex VI ({res_clean})"[:240]

    # 5. Annex IV Permitted Colorants -> 0.0
    if re.search(r"\bIV\s*/", res_upper) or "ANNEX IV" in res_upper:
        return 0.0, f"Permitted Cosmetic Colorant ({primary_cat})"[:140], f"Reg. (EC) 1223/2009 Annex IV ({res_clean})"[:240]

    # 6. Unrestricted Official EU CosIng Inventory -> 0.0 Low Risk
    return 0.0, primary_cat or "Cosmetic Ingredient", "EU CosIng Inventory"


def main():
    annex_info = load_annex_sets()
    allergen_names = load_fragrance_allergens()
    ref_to_aliases, name_to_aliases = load_obf_synonyms()

    entries = []
    seen_names = set()
    claimed_tokens = set()

    def register_claimed(name_str: str, aliases_str: str):
        seen_names.add(name_str.lower())
        claimed_tokens.add(name_str.lower())
        for a in aliases_str.split(","):
            at = clean_str(a).lower()
            if at:
                claimed_tokens.add(at)

    # 1. Curated clinical core + extra label entries FIRST (highest priority)
    for row in SEED_INGREDIENTS + EXTRA_LABEL_ENTRIES:
        nm = clean_str(row["name"])
        if not nm or nm.lower() in seen_names:
            continue
        aliases_list = [clean_str(a).lower() for a in (row.get("aliases") or "").split(",") if clean_str(a)]
        # Enrich curated entries with OBF synonyms if exact match exists
        for candidate in [nm.lower()] + aliases_list:
            if candidate in name_to_aliases:
                for syn in name_to_aliases[candidate]:
                    if syn not in aliases_list and syn != nm.lower():
                        aliases_list.append(syn)
        aliases_str = ",".join(dict.fromkeys(aliases_list))
        item = {
            "name": nm[:250],
            "aliases": aliases_str[:2000],
            "risk_value": float(row["risk_value"]),
            "category": clean_str(row.get("category") or "Cosmetic Ingredient")[:150],
            "source_reference": clean_str(row.get("source_reference") or "EU CosIng")[:250],
            "description": clean_str(row.get("description") or "")[:1000],
        }
        entries.append(item)
        register_claimed(item["name"], item["aliases"])

    # 2. Official EU CosIng Inventories: 2026 HF dump (30,080 rows) first, then OBF 2018-2020 dump (24,124 rows)
    inventory_sources = [
        (os.path.join(RAW_DIR, "COSING_HF_Inventory_v2.csv"), 0),
        (os.path.join(RAW_DIR, "COSING_Ingredients-Fragrance.Inventory_v2.csv"), 6),
    ]
    for inv_path, skip_lines in inventory_sources:
        if not os.path.exists(inv_path):
            continue
        with open(inv_path, encoding="utf-8", errors="replace") as f:
            for _ in range(skip_lines):
                next(f)
            for r in csv.DictReader(f):
                inci_raw = clean_str(r.get("INCI name"))
                if not inci_raw or len(inci_raw) < 2 or len(inci_raw) > 245:
                    continue
                inci_lower = inci_raw.lower()
                if inci_lower in seen_names or inci_lower in claimed_tokens:
                    continue

                ref_no = clean_str(r.get("COSING Ref No"))
                inn_name = clean_str(r.get("INN name"))
                cas_no = clean_str(r.get("CAS No"))
                desc = clean_str(r.get("Chem/IUPAC Name / Description"))
                restr = clean_str(r.get("Restriction"))
                func = clean_str(r.get("Function"))

                risk_val, cat, src_ref = classify_cosing_row(inci_raw, restr, func, False, annex_info, allergen_names)
                if ref_no:
                    src_ref = f"{src_ref} (CosIng #{ref_no}" + (f", CAS {cas_no}" if cas_no and cas_no != "-" else "") + ")"

                alias_set = {inci_lower}
                if inn_name and 2 <= len(inn_name) <= 120:
                    alias_set.add(inn_name.lower())
                if ref_no and ref_no in ref_to_aliases:
                    alias_set.update(ref_to_aliases[ref_no])
                if inci_lower in name_to_aliases:
                    alias_set.update(name_to_aliases[inci_lower])

                if inci_raw.startswith("CI "):
                    display_name = inci_raw
                else:
                    display_name = inci_raw.title()

                if display_name.lower() in seen_names:
                    continue

                aliases_str = ",".join(sorted(a for a in alias_set if a and a not in claimed_tokens)[:25])
                final_desc = desc if desc else f"Official EU CosIng substance ({cat})."
                item = {
                    "name": display_name[:250],
                    "aliases": aliases_str[:2000],
                    "risk_value": risk_val,
                    "category": cat[:150],
                    "source_reference": src_ref[:500],
                    "description": final_desc[:1000],
                }
                entries.append(item)
                register_claimed(item["name"], item["aliases"])

    # 3. Also ensure all explicit Annex II named INCI/substances from COSING_Annex.II_v2.csv are present at risk 1.0
    p2 = os.path.join(RAW_DIR, "COSING_Annex.II_v2.csv")
    with open(p2, encoding="utf-8", errors="replace") as f:
        for r in csv.DictReader(f):
            ref = clean_str(r.get("Reference Number"))
            chem = clean_str(r.get("Chemical name / INN"))
            ident = clean_str(r.get("Identified INGREDIENTS or substances e.g."))
            candidates = []
            if ident:
                for p in re.split(r"[;]", ident):
                    c = clean_str(re.sub(r"^\(\*\)", "", p))
                    if 3 <= len(c) <= 120:
                        candidates.append(c)
            elif chem and 3 <= len(chem) <= 120:
                candidates.append(chem)

            for cand in candidates:
                cl = cand.lower()
                if cl in seen_names or cl in claimed_tokens:
                    continue
                if not re.match(r"^[a-z0-9\s\-,\.'()]+$", cl):
                    continue
                display_name = cand if cand.startswith("CI ") else cand.title()
                if display_name.lower() in seen_names:
                    continue
                item = {
                    "name": display_name[:250],
                    "aliases": cl[:500],
                    "risk_value": 1.0,
                    "category": "Prohibited Substance (Annex II)",
                    "source_reference": f"Reg. (EC) 1223/2009 Annex II Ref #{ref}"[:250],
                    "description": f"Prohibited substance under EU Cosmetic Regulation Annex II ({chem[:200]})."[:1000],
                }
                entries.append(item)
                register_claimed(item["name"], item["aliases"])

    # 4. Open Food Facts Food Additives (E-numbers with EFSA/ANSES signals)
    add_path = os.path.join(RAW_DIR, "off_additives_taxonomy.json")
    if os.path.exists(add_path):
        with open(add_path, encoding="utf-8") as f:
            off_add = json.load(f)
        high_concern_e = {
            "e102", "e104", "e110", "e122", "e124", "e127", "e129", "e131", "e132", "e133",
            "e150c", "e150d", "e171", "e210", "e211", "e212", "e213", "e214", "e218", "e220",
            "e249", "e250", "e251", "e252", "e284", "e285", "e320", "e321", "e407", "e433",
            "e466", "e621", "e950", "e951", "e954", "e955",
        }
        for key, node in off_add.items():
            if not key.startswith("en:"):
                continue
            code = key.split(":", 1)[1].strip().lower()
            en_name = clean_str((node.get("name") or {}).get("en", ""))
            if not en_name or len(en_name) < 2:
                continue
            name_low = en_name.lower()
            if name_low in seen_names or code in claimed_tokens:
                continue
            efsa_over = ((node.get("efsa_evaluation_overexposure") or {}).get("en") or "").lower() == "yes"
            anses_hit = ((node.get("anses_additives_of_interest") or {}).get("en") or "").lower() == "yes"
            classes_en = ((node.get("additives_classes") or {}).get("en") or "").replace("en:", "")

            if code in high_concern_e or efsa_over:
                risk = 0.7
                src = "Open Food Facts / EFSA Overexposure & Additive Watch"
            elif anses_hit or any(c in classes_en for c in ("preservative", "colour", "sweetener", "emulsifier")):
                risk = 0.3
                src = "Open Food Facts / ANSES Food Additive Assessment"
            else:
                risk = 0.0
                src = "Open Food Facts Additives Taxonomy"

            aliases = {code, name_low}
            if " - " in name_low:
                parts = [p.strip() for p in name_low.split(" - ", 1)]
                aliases.update(parts)
            for s in ((node.get("synonyms") or {}).get("en") or []):
                cs = clean_str(s).lower()
                if 2 <= len(cs) <= 120:
                    aliases.add(cs)
            aliases_str = ",".join(sorted(a for a in aliases if a and a not in claimed_tokens)[:20])
            item = {
                "name": en_name[:250],
                "aliases": aliases_str[:1500],
                "risk_value": risk,
                "category": f"Food Additive ({classes_en[:80]})" if classes_en else "Food Additive",
                "source_reference": src,
                "description": f"Food additive {en_name} ({classes_en or 'regulated additive'})."[:1000],
            }
            entries.append(item)
            register_claimed(item["name"], item["aliases"])

    # 5. Open Food Facts Food Ingredients (6,899 nodes)
    food_path = os.path.join(RAW_DIR, "off_ingredients_taxonomy.json")
    if os.path.exists(food_path):
        with open(food_path, encoding="utf-8") as f:
            off_food = json.load(f)
        allergen_or_processed_kw = (
            "peanut", "almond", "hazelnut", "walnut", "cashew", "pecan", "pistachio",
            "gluten", "wheat", "soy", "soya", "milk", "lactose", "whey", "casein",
            "egg", "crustacean", "shrimp", "fish", "sesame", "mustard", "celery", "lupin",
            "palm oil", "high fructose", "corn syrup", "hydrogenated", "trans fat",
            "artificial flav", "artificial colour", "monosodium glutamate", "sulfite", "sulphite",
        )
        for key, node in off_food.items():
            if not key.startswith("en:"):
                continue
            en_name = clean_str((node.get("name") or {}).get("en", ""))
            if not en_name or len(en_name) < 2 or len(en_name) > 200:
                continue
            nl = en_name.lower()
            if nl in seen_names or nl in claimed_tokens:
                continue
            is_attn = any(kw in nl for kw in allergen_or_processed_kw)
            risk = 0.3 if is_attn else 0.0
            cat = "Food Allergen / Processed Lipid-Sweetener" if is_attn else "Food Ingredient"
            aliases = {nl}
            for lang in ("en", "fr", "es", "de"):
                lnm = clean_str((node.get("name") or {}).get(lang, "")).lower()
                if 2 <= len(lnm) <= 100:
                    aliases.add(lnm)
            for s in ((node.get("synonyms") or {}).get("en") or []):
                cs = clean_str(s).lower()
                if 2 <= len(cs) <= 100:
                    aliases.add(cs)
            aliases_str = ",".join(sorted(a for a in aliases if a and a not in claimed_tokens)[:20])
            display_name = en_name.title() if en_name.islower() else en_name
            if display_name.lower() in seen_names:
                continue
            item = {
                "name": display_name[:250],
                "aliases": aliases_str[:1500],
                "risk_value": risk,
                "category": cat,
                "source_reference": "Open Food Facts Ingredients Taxonomy",
                "description": f"Verified consumer food ingredient ({cat}).",
            }
            entries.append(item)
            register_claimed(item["name"], item["aliases"])

    os.makedirs(os.path.dirname(OUT_JSON), exist_ok=True)
    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(entries, f, ensure_ascii=False)

    os.makedirs(os.path.dirname(OUT_CSV), exist_ok=True)
    with open(OUT_CSV, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(
            f,
            fieldnames=["name", "aliases", "risk_value", "category", "source_reference", "description"],
        )
        writer.writeheader()
        writer.writerows(entries)

    counts = Counter(e["risk_value"] for e in entries)
    print(f"Built Expanded Knowledge Base: {len(entries)} unique ingredients")
    print(f"Risk tier distribution: {dict(sorted(counts.items()))}")
    print(f"Saved JSON -> {OUT_JSON} ({os.path.getsize(OUT_JSON) / 1024 / 1024:.2f} MB)")
    print(f"Saved CSV  -> {OUT_CSV} ({os.path.getsize(OUT_CSV) / 1024 / 1024:.2f} MB)")


if __name__ == "__main__":
    main()
