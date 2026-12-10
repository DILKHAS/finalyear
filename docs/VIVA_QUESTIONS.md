# TrustLens AI â€” B.Tech Project Viva & Defense Q&A

Use this cheat sheet to answer questions from internal guides and external examiners during your project evaluation and viva:

---

### Q1: What problem does your project solve?
**Answer:**  
"Consumer products like cosmetics, baby items, and supplements contain obscure chemical terminology that an average consumer cannot understand. Furthermore, marketing terms like 'clean' or 'hypoallergenic' are largely unregulated. **TrustLens AI** provides automated, objective transparency by scanning product labels, standardizing chemical names through an INCI database, computing a weighted toxicological Safety Index (0â€“100), and alerting users to hazards specific to their health profile (such as pregnancy, baby care, or acne-prone skin)."

---

### Q2: How does your safety scoring algorithm work?
**Answer:**  
"Our algorithm implements a **Position-Weighted Multi-Criteria Hazard Index (PWMCHI)**. By FDA and EU labeling laws, ingredients are declared in descending order of predominance. Our algorithm assigns a 1.5x weight to the first 3 ingredients (which make up ~80â€“90% of the formulation) and decreases to 1.0x for trace additives. It evaluates each chemical against EWG Skin Deep hazard scores, subtracts weighted penalty points, checks against the user's custom allergen shield, and normalizes the score between 0 and 100."

---

### Q3: How do you handle OCR errors from curved bottles and glare?
**Answer:**  
"Curved bottles frequently introduce OCR noise, missing commas, or odd line breaks. We solved this with a 3-layer pipeline:
1. **Balanced-Parentheses Lexical Scanner**: Prevents splitting inside nested brackets like `Tocopherol (Vitamin E, Soy)`.
2. **Fuzzy & Alias Matching**: Standardizes Latin botanical names (`Cocos Nucifera`) to common names.
3. **Multimodal AI Fallback**: For complex labels, our backend sends the raw image to Google Gemini Vision, which handles perspective distortion and difficult typography with human-level accuracy."

---

### Q4: Why did you integrate Google Gemini AI instead of a traditional classifier?
**Answer:**  
"A standard classifier can only flag whether an ingredient is 'bad' or 'good' in isolation. Google Gemini AI provides **contextual, synergistic formulation reasoning**. For example, it explains why a preservative is necessary in a water-based product, how certain active combinations (like Vitamin C with Niacinamide) interact, and suggests cleaner alternative formulations in natural, plain English."

---

### Q5: What happens if there is no internet connection or API quota expires?
**Answer:**  
"TrustLens AI was engineered with **offline-first fault tolerance**. The core chemical database of 1,500+ INCI ingredients, the OCR engine, and the mathematical scoring formula run completely on the client/local server. If the Gemini API is unreachable, the system activates a local expert heuristic engine that generates comprehensive recommendations without dropping the request."

---

### Q6: What are the future enhancements for this project?
**Answer:**  
1. **Barcode Integration**: Connecting to the Open Beauty Facts / Open Food Facts barcode API for instant lookups without taking photos.
2. **Multi-language OCR**: Supporting regional and international cosmetic labels (Japanese, Korean, European languages).
3. **Environmental & Carbon Footprint Score**: Evaluating microplastics, palm oil sustainability, and recyclable packaging indices.

