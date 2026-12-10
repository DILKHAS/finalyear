# TrustLens AI â€” System Architecture & Design Specification

## 1. High-Level System Architecture

TrustLens AI follows a modern, decoupled client-server architecture with an integrated on-device edge OCR engine and cloud AI fallback.

```mermaid
flowchart TD
    User["ðŸ“± Mobile User / Client Browser"]
    
    subgraph ClientLayer ["Client Presentation Layer (PWA / Mobile Shell)"]
        UI["Mobile-First UI (HTML5, Tailwind, Lucide)"]
        CamView["Camera Viewfinder & Capture Module"]
        Tess["On-Device Tesseract.js OCR Engine"]
        ProfileStore["Local Profile & Allergen Shield Store"]
    end

    subgraph ServerLayer ["TrustLens AI Core Server (Node.js & Express)"]
        API["REST API Router (/api/analyze, /api/compare)"]
        Parser["INCI Balanced-Parentheses Tokenizer"]
        HazardEngine["Weighted Hazard Scoring Algorithm"]
        DbService["INCI & Food Toxicology DB (database/ingredients.json)"]
        GeminiService["Google Gemini 2.0 Multimodal AI Service"]
    end

    subgraph ExternalServices ["External Cloud & Knowledge Bases"]
        GeminiAPI["Google Gemini Multimodal API (Vision & Reasoning)"]
        Standards["EWG Skin Deep & CIR Toxicological Standards"]
    end

    User --> UI
    UI --> CamView
    CamView --> Tess
    Tess --> UI
    UI -->|JSON Payload: Raw Text + Profile| API
    
    API --> Parser
    Parser --> HazardEngine
    HazardEngine <--> DbService
    HazardEngine --> GeminiService
    GeminiService <-->|HTTPS API Key| GeminiAPI
    API -->|Aggregated Safety Report| UI
```

---

## 2. Data Flow Diagram (DFD)

### 2.1. Level 0 DFD (Context Diagram)
```mermaid
flowchart LR
    User(["Consumer / User"])
    System["TrustLens AI System"]
    GeminiCloud(["Google Gemini AI Cloud"])
    DB[(Toxicology Database)]

    User -->|Product Label Image or Text| System
    System -->|Prompt + Formulations| GeminiCloud
    GeminiCloud -->|Dermatologist Insights & Alternatives| System
    System <-->|INCI Chemical Queries| DB
    System -->|Safety Index, Allergen Alerts, Report| User
```

### 2.2. Level 1 DFD (Process Decomposition)
```mermaid
flowchart TD
    RawImage["Image / Label Text"] --> P1["Process 1: OCR & Text Clean-up"]
    P1 --> CleanText["Cleaned Ingredient String"]
    CleanText --> P2["Process 2: Tokenization & INCI Entity Matching"]
    P2 <--> DB[(Ingredients DB)]
    P2 --> MatchedList["Normalized Ingredients List"]
    MatchedList --> P3["Process 3: Multi-Criteria Hazard Scoring"]
    Profile[(User Profile & Allergens)] --> P3
    P3 --> ScoreCard["Calculated Safety Score & Flags"]
    ScoreCard --> P4["Process 4: Generative AI Reasoning"]
    P4 <--> Gemini["Gemini 2.0 API"]
    P4 --> FinalReport["Comprehensive Toxicological Report"]
```

---

## 3. Sequence Diagram: Scan to Report Flow

```mermaid
sequenceDiagram
    autonumber
    actor User as Consumer
    participant Client as Mobile App (PWA)
    participant Server as TrustLens Backend
    participant DB as Ingredients DB
    participant AI as Gemini 2.0 Flash

    User->>Client: Point camera at bottle or select preset
    Client->>Client: Capture frame & extract text (OCR)
    Client->>Server: POST /api/analyze (Text, Persona, Allergens)
    Server->>Server: Parse & Tokenize (strip brackets/percentages)
    Server->>DB: Match tokens against 1,500+ INCI records
    DB-->>Server: Return Hazard Scores, Comedogenic & Safety flags
    Server->>Server: Compute Weighted Safety Index (0-100)
    Server->>Server: Check User Allergen Shield
    Server->>AI: Request contextual summary & cleaner alternatives
    AI-->>Server: Return JSON Insights (Verdict, Risks, Alternatives)
    Server-->>Client: 200 OK (Full Report Object)
    Client->>User: Render Animated Gauge, Highlights & Alert Banners
```

---

## 4. Key Engineering Highlights for Viva / Examiners
1. **Hybrid Edge-Cloud Architecture**: Can operate offline using built-in Tesseract.js OCR and local 1,500+ INCI database, with automatic cloud uplift via Gemini API when an internet connection/API key is present.
2. **Tolerance to Curved Bottle OCR Noise**: Uses balanced-parentheses lexical scanners rather than naive comma splitting, preventing formulation disruption.
3. **FDA Compliance Heuristic**: Integrates descending predominance concentration weighting ($W_i$) reflecting legal cosmetics packaging statutes.

