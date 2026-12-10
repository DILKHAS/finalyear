# TrustLens AI â€” Algorithmic & Mathematical Hazard Model

## 1. Overview
In consumer protection toxicology and cosmetic regulation (FDA 21 CFR Â§ 701.3 & EU Regulation 1223/2009), ingredients on packaging labels are required by law to be declared in **descending order of predominance by concentration** until the 1% concentration threshold is reached.

TrustLens AI leverages this legal convention to implement a **Position-Weighted Multi-Criteria Hazard Index (PWMCHI)** combined with persona-specific sensitivity penalties.

---

## 2. Mathematical Formulation

### 2.1. Concentration Position Weight ($W_i$)
For any ingredient $i$ located at index $1 \le i \le N$ in the declared label list:

$$W_i = \begin{cases} 
1.5 & \text{if } i \le 3 \quad (\text{Primary bulk formulation, typically 80â€“90\% of volume}) \\
1.2 & \text{if } 4 \le i \le 6 \quad (\text{Secondary functional actives / emulsifiers}) \\
1.0 & \text{if } i \ge 7 \quad (\text{Low-concentration additives, preservatives, colorants})
\end{cases}$$

---

### 2.2. Base Hazard Deduction ($H_i$)
Each identified ingredient is mapped to an **EWG Skin Deep / CIR Hazard Score** ($S_i \in [1, 10]$):
- $S_i \in [1, 2]$: Safe / Low Concern (Deduction = 0)
- $S_i \ge 3$: Hazardous or Irritant Compound

$$H_i = \max(0, S_i - 2) \times 2.8 \times W_i$$

---

### 2.3. Persona Sensitivity Penalty ($\phi_{\text{persona}}$)
Depending on the user's selected health profile $P$:

$$\phi_{\text{persona}}(i) = \begin{cases}
6.0 \times W_i & \text{if } P = \text{'Baby'} \land \neg \text{BabySafe}(i) \\
10.0 \times W_i & \text{if } P = \text{'Pregnancy'} \land \neg \text{PregnancySafe}(i) \\
2.0 \times C_i & \text{if } P = \text{'Acne'} \land C_i \ge 3 \quad (C_i = \text{Comedogenic Rating } \in [0, 5]) \\
4.0 \times W_i & \text{if } P = \text{'Fitness'} \land \neg \text{FitnessClean}(i) \\
0 & \text{otherwise}
\end{cases}$$

---

### 2.4. Personal Allergen Shield Deduction ($A$)
For a user-defined set of allergens $\mathcal{A}_{\text{user}} = \{a_1, a_2, \dots, a_k\}$:

$$\Omega_{\text{allergen}} = \sum_{a \in \mathcal{A}_{\text{user}}} \mathbb{I}(a \in \text{Ingredients}) \times 20.0$$

Where $\mathbb{I}(\cdot)$ is the indicator function.

---

### 2.5. Final Safety Index Formula

$$\text{Safety Index} = \max\left(5, \; \min\left(100, \; 100 - \sum_{i=1}^{N} \Big( H_i + \phi_{\text{persona}}(i) \Big) - \Omega_{\text{allergen}}\right)\right)$$

---

## 3. Threshold Classification & Badging

| Calculated Safety Index | Grade Classification | Badge Color | Recommended Consumer Action |
| :---: | :---: | :---: | :--- |
| **80 â€“ 100** | **Clean & Safe** | ðŸŸ¢ Emerald Green | Safe for daily, long-term application. Hypoallergenic profile. |
| **50 â€“ 79** | **Moderate Caution** | ðŸŸ¡ Amber Yellow | Patch test recommended. Contains mild sensitizers or synthetic preservatives. |
| **5 â€“ 49** | **High Hazard / Toxic Concern** | ðŸ”´ Rose Red | High concern. Contains banned endocrine disruptors, allergens, or harsh chemicals. |

---

## 4. OCR Tokenization & INCI Parsing Pipeline
1. **Pre-processing**: Strips regulatory prefixes (`INGREDIENTS:`, `Active Ingredients:`, `Composition:`).
2. **Balanced-Parentheses Tokenization**: Prevents premature splitting of complex chemical names containing nested commas (e.g. `Tocopherol (Vitamin E, Non-GMO Soy)`).
3. **Synonym Matching**: Matches against the INCI Latin standard dictionary (`Cocos Nucifera` $\rightarrow$ Coconut Oil, `Aqua` $\rightarrow$ Water).
4. **Heuristic Morphological Fallback**: Unlisted chemical tokens are analyzed by morphological suffixes (`-paraben` $\rightarrow$ Hazard 7, `-sulfate` $\rightarrow$ Hazard 4, `-extract` $\rightarrow$ Hazard 1).

