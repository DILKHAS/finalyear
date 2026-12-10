# TrustLens AI: An Explainable AI-Based Consumer Trust and Product Safety Analysis Platform

> **Final Year B.Tech Project (Phase II Implementation)** — Group No. 13  
> Department of Computer Science & Engineering, College of Engineering Trikaripur

---

## Overview
**TrustLens AI** is an explainable AI consumer decision-support platform that combines **fake-review & credibility analysis** with **INCI ingredient safety assessment** into a unified **Product Trust Score (PTS)** and consumer recommendation (`Safe to Buy`, `Buy with Caution`, `Not Recommended`, or `INCOMPLETE`).

### Technology Stack (Report Table 3.3)
| Layer | Implementation |
| :--- | :--- |
| **Frontend** | React.js (`frontend/`, Vite) |
| **Backend / API** | Python + FastAPI (`backend/app/main.py`) |
| **NLP / Deep Learning** | PyTorch + HuggingFace Transformers (`prajjwal1/bert-tiny`) |
| **Fake-Review Classifier** | BERT contextual features + behavioural signals (`LogisticRegression`) |
| **Explainability (XAI)** | `shap.LinearExplainer` feature attribution |
| **OCR** | `EasyOCR` (`backend/app/services/ocr_service.py`) |
| **Database** | SQLAlchemy 6-table schema (`Product`, `Review`, `Ingredient`, `ProductIngredient`, `AnalysisResult`, `AnalysisDetail`) — SQLite default / PostgreSQL via `DATABASE_URL` |

---

## Corrected Phase-II Mathematical Model

1. **BERT-Gated Review Credibility ($C_i$):**
   $$C_i = 100 \times P_{\text{auth},i} \times (0.30V + 0.25S + 0.15H + 0.15U + 0.15O)$$
2. **Credibility-Weighted Review Trust Score ($\text{RTS}$):**
   $$\text{RTS} = \frac{\sum_{i=1}^N C_i \cdot R_{\text{norm},i}}{\sum_{i=1}^N C_i}, \qquad \text{Auth\%} = \frac{1}{N}\sum_{i=1}^N C_i$$
3. **Peak-Aware Ingredient Safety Score ($\text{ISS}$):**
   $$r_{\text{eff}} = 0.50\,\bar{r} + 0.50\,r_{\max}, \qquad \text{ISS} = 100 \times (1 - r_{\text{eff}}), \qquad \text{Coverage} = \frac{M_{\text{matched}}}{M_{\text{total}}}$$
   *(Unknown ingredients are never treated as safe; $\text{Coverage} < 0.60 \implies \text{INCOMPLETE}$.)*
4. **Confidence-Adjusted 30/70 Evidence Fusion ($\text{PTS}$) & Safety Overrides:**
   $$w_R = 0.30 \times \min\!\left(1, \frac{N}{10}\right), \qquad w_I = 1 - w_R, \qquad \text{PTS} = w_R \cdot \text{RTS} + w_I \cdot \text{ISS}$$

---

## How to Run

### Option 1: One-Click Launcher (Windows)
Double-click **`start_trustlens.bat`** in the project root folder, then open:
**`http://localhost:8000`**

### Option 2: Manual Commands
1. **Start Backend (port 8000, serves built React UI + API):**
   ```powershell
   cd backend
   .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000
   ```
2. **Optional React Dev Server (port 5173 with hot reload):**
   ```powershell
   cd frontend
   npm run dev
   ```
3. **Run Pytest Verification Suite:**
   ```powershell
   cd backend
   .\.venv\Scripts\python.exe -m pytest -v
   ```
4. **Run Phase-II Classifier & Weight Ablation Study:**
   ```powershell
   cd backend
   .\.venv\Scripts\python.exe scripts\evaluate_ablation.py
   ```
