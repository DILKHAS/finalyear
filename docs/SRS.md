# Software Requirements Specification (SRS)
## Project: TrustLens AI â€” Automated Ingredient Safety & Toxicological Analyzer
**Academic Year:** Final Year B.Tech Project  
**Standard:** IEEE Std 830-1998  

---

## 1. Introduction

### 1.1. Purpose
This document specifies the software requirements for **TrustLens AI**, an AI-powered consumer health and product transparency mobile web application designed to scan, parse, evaluate, and explain chemical ingredient lists on personal care, cosmetics, baby products, food, and dietary supplements.

### 1.2. Scope
The system allows users to capture product packaging labels using a smartphone camera or image upload, tokenize complex multi-compound INCI lists, calculate a weighted toxicological Safety Index (0â€“100), flag user-specific allergens and health hazards, and receive personalized formulation verdicts powered by Google Gemini AI.

### 1.3. Definitions, Acronyms, and Abbreviations
- **INCI**: International Nomenclature of Cosmetic Ingredients.
- **EWG**: Environmental Working Group (Skin Deep database safety scoring standard).
- **OCR**: Optical Character Recognition.
- **LLM**: Large Language Model.
- **PWA**: Progressive Web Application.
- **Comedogenic Rating**: Scaled index (0â€“5) representing the likelihood of an ingredient to clog pores and induce acne lesions.

---

## 2. Overall Description

### 2.1. Product Perspective
TrustLens AI functions as an independent, cross-platform decision-support tool. It bridges the gap between opaque chemical terminology on consumer packaging and user-specific health constraints (e.g., pregnancy safety, infant skin sensitivity, acne vulnerability, dietary allergies).

### 2.2. User Classes and Characteristics
1. **General Consumers**: Seek quick verification of "clean" vs "toxic" claims.
2. **Parents of Infants**: Require strict detection of endocrine disruptors, phenoxyethanol, parabens, and synthetic fragrance.
3. **Acne/Dermatology Patients**: Need identification of high comedogenic esters and skin-stripping alcohols.
4. **Pregnant/Nursing Women**: Require immediate warnings against teratogenic retinoids, high-percentage salicylic acid, and chemical UV filters.
5. **Athletes & Fitness Enthusiasts**: Require supplement transparency regarding artificial sweeteners, heavy metal impurities, and bulking agents.

---

## 3. Specific Requirements

### 3.1. Functional Requirements (FR)
- **FR-01 (Label Capture & OCR)**: The system shall capture live camera video frames or read user-uploaded images and extract textual data via OCR.
- **FR-02 (INCI Tokenization)**: The system shall tokenize raw label text, ignoring nested commas inside chemical synonyms/brackets.
- **FR-03 (Toxicology Database Mapping)**: The system shall match extracted compounds against a curated database of 1,500+ INCI records, retrieving hazard scores (1â€“10) and comedogenic ratings (0â€“5).
- **FR-04 (Position-Weighted Safety Index)**: The system shall calculate an overall 0â€“100 safety score, applying higher penalty weights to bulk ingredients listed at the beginning of the label.
- **FR-05 (Personalized Allergen Shield)**: The system shall trigger an immediate visual alert if an ingredient matches user-configured allergen keywords.
- **FR-06 (Persona-Specific Rule Engine)**: The system shall adjust hazard deductions based on user persona (Baby, Skincare, Pregnancy, Fitness).
- **FR-07 (Generative AI Synthesis)**: The system shall integrate with Google Gemini API to generate executive verdicts, dermatologist notes, and safer alternative product suggestions.
- **FR-08 (Side-by-Side Comparison Duel)**: The system shall accept two product formulations and compute the comparative safety delta ($\Delta \text{Score}$), highlighting winner status and shared/unique chemicals.
- **FR-09 (Chemical Encyclopedia Search)**: The system shall provide an instant search interface to look up any ingredient's safety profile.
- **FR-10 (Report Export & History)**: The system shall persist scan history locally and support printing/exporting reports.

### 3.2. Non-Functional Requirements (NFR)
- **NFR-01 (Performance & Latency)**: Rule-based toxicology scoring shall execute in $< 50\text{ ms}$. Complete AI report generation shall complete within $< 2.5\text{ seconds}$.
- **NFR-02 (Reliability & Offline Tolerance)**: If the external Gemini API is unreachable, the system shall seamlessly fall back to local rule-based synthesis without crashing.
- **NFR-03 (Usability & Responsiveness)**: The UI shall be optimized for mobile viewports ($\le 440\text{px}$) with standard native gestures, while maintaining accessibility on desktop monitors.
- **NFR-04 (Security & Privacy)**: Scanned packaging images and user health profiles shall not be stored on third-party tracking servers.

