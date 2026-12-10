// TrustLens AI - Client Application Controller

// State Management
const state = {
  activeTab: 'tabHome',
  userProfile: {
    persona: localStorage.getItem('trustlens_persona') || 'general',
    allergens: JSON.parse(localStorage.getItem('trustlens_allergens') || '["fragrance", "paraben", "sulfate"]')
  },
  presets: [],
  recentScans: JSON.parse(localStorage.getItem('trustlens_history') || '[]'),
  cameraStream: null,
  currentReport: null
};

// Initialize Application
document.addEventListener('DOMContentLoaded', () => {
  initIcons();
  initNavigation();
  initProfile();
  initPresets();
  initCameraControls();
  initManualAnalysis();
  initComparison();
  initSearch();
  renderRecentScans();
});

function initIcons() {
  if (window.lucide) {
    window.lucide.createIcons();
  }
}

// ================= Navigation =================
function initNavigation() {
  const navItems = document.querySelectorAll('.nav-item, .nav-center-scan-btn');
  navItems.forEach(btn => {
    btn.addEventListener('click', () => {
      const targetTab = btn.getAttribute('data-tab');
      if (targetTab) switchTab(targetTab);
    });
  });

  const heroCta = document.getElementById('heroScanCta');
  if (heroCta) {
    heroCta.addEventListener('click', () => switchTab('tabScanner'));
  }

  const headerPersonaBtn = document.getElementById('headerPersonaBtn');
  if (headerPersonaBtn) {
    headerPersonaBtn.addEventListener('click', () => switchTab('tabProfile'));
  }

  // Modal Close
  document.getElementById('modalCloseBtn').addEventListener('click', () => {
    document.getElementById('reportOverlay').style.display = 'none';
  });

  document.getElementById('modalPrintBtn').addEventListener('click', () => {
    window.print();
  });
}

function switchTab(tabId) {
  state.activeTab = tabId;
  document.querySelectorAll('.tab-content').forEach(tab => tab.classList.remove('active'));
  const target = document.getElementById(tabId);
  if (target) target.classList.add('active');

  document.querySelectorAll('.nav-item').forEach(item => {
    if (item.getAttribute('data-tab') === tabId) {
      item.classList.add('active');
    } else {
      item.classList.remove('active');
    }
  });

  // Stop camera if navigating away from scanner
  if (tabId !== 'tabScanner' && state.cameraStream) {
    stopCamera();
  }

  initIcons();
}

// ================= Presets & Categories =================
async function initPresets() {
  try {
    const res = await fetch('/api/presets');
    const data = await res.json();
    if (data.success && data.presets) {
      state.presets = data.presets;
      renderPresets('all');
    }
  } catch (err) {
    console.error("Failed to load presets:", err);
  }

  // Category filter chips
  const chips = document.querySelectorAll('.cat-chip');
  chips.forEach(chip => {
    chip.addEventListener('click', () => {
      chips.forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      const cat = chip.getAttribute('data-cat');
      renderPresets(cat);
    });
  });
}

function renderPresets(category = 'all') {
  const container = document.getElementById('presetsContainer');
  if (!container) return;

  const filtered = category === 'all' 
    ? state.presets 
    : state.presets.filter(p => p.category === category);

  container.innerHTML = filtered.map(p => `
    <div class="preset-card" onclick="runPresetAnalysis('${p.id}')">
      <div style="width: 38px; height: 38px; border-radius: 10px; background: #ecfdf5; display: flex; align-items: center; justify-content: center; margin-bottom: 8px;">
        <i data-lucide="${p.icon || 'droplets'}" style="color: #10b981; width: 20px; height: 20px;"></i>
      </div>
      <div class="preset-name">${p.name}</div>
      <div class="preset-brand">${p.brand} &bull; ${p.category}</div>
    </div>
  `).join('');

  initIcons();
}

window.runPresetAnalysis = function(presetId) {
  const preset = state.presets.find(p => p.id === presetId);
  if (!preset) return;
  analyzeIngredientsText(preset.ingredientsText, preset.name, preset.brand, preset.category);
};

// ================= Camera & OCR Scanner =================
function initCameraControls() {
  const btnToggle = document.getElementById('btnToggleCamera');
  const btnCapture = document.getElementById('btnCapturePhoto');
  const fileInput = document.getElementById('imageFileInput');
  const btnUpload = document.getElementById('btnUploadImage');

  btnToggle.addEventListener('click', toggleCamera);
  btnCapture.addEventListener('click', captureCameraFrame);
  btnUpload.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', handleFileUpload);
}

async function toggleCamera() {
  const video = document.getElementById('cameraVideo');
  const placeholder = document.getElementById('scannerPlaceholder');
  const btnText = document.getElementById('cameraBtnText');
  const btnCapture = document.getElementById('btnCapturePhoto');
  const laser = document.getElementById('scanLaser');

  if (state.cameraStream) {
    stopCamera();
    btnText.textContent = "Start Camera";
    btnCapture.disabled = true;
    laser.style.display = 'none';
  } else {
    try {
      showLoading("Accessing camera...");
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' }
      });
      state.cameraStream = stream;
      video.srcObject = stream;
      video.style.display = 'block';
      placeholder.style.display = 'none';
      btnText.textContent = "Stop Camera";
      btnCapture.disabled = false;
      laser.style.display = 'block';
      hideLoading();
    } catch (err) {
      hideLoading();
      alert("Camera access denied or unavailable: " + err.message + "\nYou can still upload a photo or screenshot!");
    }
  }
}

function stopCamera() {
  if (state.cameraStream) {
    state.cameraStream.getTracks().forEach(track => track.stop());
    state.cameraStream = null;
    const video = document.getElementById('cameraVideo');
    if (video) video.style.display = 'none';
    const placeholder = document.getElementById('scannerPlaceholder');
    if (placeholder) placeholder.style.display = 'flex';
    const btnText = document.getElementById('cameraBtnText');
    if (btnText) btnText.textContent = "Start Camera";
    const btnCapture = document.getElementById('btnCapturePhoto');
    if (btnCapture) btnCapture.disabled = true;
    const laser = document.getElementById('scanLaser');
    if (laser) laser.style.display = 'none';
  }
}

async function captureCameraFrame() {
  const video = document.getElementById('cameraVideo');
  if (!video || !state.cameraStream) return;

  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth || 640;
  canvas.height = video.videoHeight || 480;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

  const base64Image = canvas.toDataURL('image/jpeg', 0.85);
  processImageOCR(base64Image);
}

function handleFileUpload(e) {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function(evt) {
    processImageOCR(evt.target.result);
  };
  reader.readAsDataURL(file);
}

async function processImageOCR(base64Data) {
  showLoading("Scanning image with OCR...");

  try {
    // 1. Try Client-side Tesseract.js for fast on-device recognition
    if (window.Tesseract) {
      showLoading("Running on-device OCR recognition...");
      const worker = await Tesseract.createWorker('eng');
      const ret = await worker.recognize(base64Data);
      await worker.terminate();

      const extracted = ret.data.text;
      if (extracted && extracted.trim().length > 10) {
        hideLoading();
        analyzeIngredientsText(extracted, "Photo Scan", "Camera/Upload", "Scanned");
        return;
      }
    }

    // 2. Try Server-side Gemini Vision OCR if available
    showLoading("Running AI Vision text extraction...");
    const res = await fetch('/api/scan-image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64: base64Data,
        userProfile: state.userProfile
      })
    });
    const result = await res.json();
    hideLoading();

    if (result.success && result.data) {
      displayReport(result.data);
    } else {
      alert(result.error || "Could not read clear ingredient text. Please try a sharper photo or paste text directly.");
    }
  } catch (err) {
    hideLoading();
    console.error("OCR Error:", err);
    alert("OCR processing encountered an issue: " + err.message + ". Please try typing or pasting the ingredient list.");
  }
}

// ================= Manual Analysis =================
function initManualAnalysis() {
  const btn = document.getElementById('btnAnalyzeManual');
  const input = document.getElementById('manualIngredientsInput');

  btn.addEventListener('click', () => {
    const text = input.value.trim();
    if (!text) {
      alert("Please enter or paste an ingredient list to analyze.");
      return;
    }
    analyzeIngredientsText(text, "Manual Formulation", "Custom", "General");
  });
}

async function analyzeIngredientsText(text, productName = "Scanned Item", brand = "Brand", category = "General") {
  showLoading("TrustLens AI analyzing ingredients...");

  try {
    const res = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text,
        userProfile: state.userProfile,
        productName,
        brand,
        category
      })
    });

    const result = await res.json();
    hideLoading();

    if (result.success && result.data) {
      // Save to recent scans history
      saveToHistory(result.data);
      displayReport(result.data);
    } else {
      alert(result.error || "Failed to analyze ingredients.");
    }
  } catch (err) {
    hideLoading();
    console.error("Analysis Error:", err);
    alert("Connection error: " + err.message);
  }
}

// ================= Full Analysis Report Renderer =================
function displayReport(data) {
  state.currentReport = data;
  const { analysis, aiInsights, productName, brand, timestamp } = data;

  document.getElementById('modalProductName').textContent = productName;
  document.getElementById('modalTimestamp').textContent = new Date(timestamp).toLocaleDateString() + ' ' + new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const contentBox = document.getElementById('modalReportContent');

  // Determine badge styling
  const colorClass = analysis.badgeColor; // emerald, amber, rose

  // Allergen Alert Banner
  let allergenHtml = '';
  if (analysis.detectedAllergens.length > 0) {
    allergenHtml = `
      <div class="alert-banner-box alert-danger">
        <i data-lucide="alert-octagon" style="width: 22px; height: 22px; flex-shrink: 0; color: #e11d48;"></i>
        <div>
          <strong>ALLERGEN SHIELD TRIGGERED!</strong>
          <p style="margin-top: 2px;">This product contains ingredients matching your flagged allergens: <strong>${analysis.detectedAllergens.join(', ')}</strong>.</p>
        </div>
      </div>
    `;
  }

  // Persona Specific Warnings
  let profileWarningsHtml = '';
  if (analysis.profileWarnings && analysis.profileWarnings.length > 0) {
    profileWarningsHtml = analysis.profileWarnings.map(w => `
      <div class="alert-banner-box alert-warning">
        <i data-lucide="alert-circle" style="width: 20px; height: 20px; flex-shrink: 0; color: #d97706;"></i>
        <div>
          <strong>${w.ingredient}:</strong> ${w.message}
        </div>
      </div>
    `).join('');
  }

  // Highlights tags
  let highlightsHtml = '';
  if (analysis.highlights && analysis.highlights.length > 0) {
    highlightsHtml = `
      <div style="display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; margin-top: 10px;">
        ${analysis.highlights.map(h => `
          <span style="font-size: 0.72rem; font-weight: 700; background: white; border: 1px solid #cbd5e1; padding: 3px 10px; border-radius: 9999px; color: var(--slate-700); display: inline-flex; align-items: center; gap: 4px;">
            <i data-lucide="check" style="width: 12px; height: 12px; color: #10b981;"></i>
            <span>${h}</span>
          </span>
        `).join('')}
      </div>
    `;
  }

  // AI Insights Card
  let aiHtml = '';
  if (aiInsights) {
    aiHtml = `
      <div class="ai-insights-card">
        <span class="ai-card-badge">AI INSIGHTS</span>
        <div class="ai-section-title">
          <i data-lucide="sparkles" style="width: 16px; height: 16px; color: #8b5cf6;"></i>
          <span>Executive Toxicological Verdict</span>
        </div>
        <p class="ai-text-para"><strong>${aiInsights.executiveVerdict || ''}</strong></p>
        
        <div style="font-size: 0.78rem; color: var(--slate-600); margin-bottom: 8px;">
          <strong>Dermatologist Note:</strong> ${aiInsights.dermatologistNote || 'Formulation assessed according to standard cosmetic toxicology standards.'}
        </div>

        <div style="font-size: 0.78rem; color: #047857; background: #ecfdf5; padding: 8px 10px; border-radius: 8px; margin-top: 8px;">
          <strong>Persona Guidance:</strong> ${aiInsights.targetedPersonaAdvice || 'Safe for routine application.'}
        </div>

        ${aiInsights.cleanerAlternatives && aiInsights.cleanerAlternatives.length > 0 ? `
          <div style="margin-top: 10px; font-size: 0.76rem; color: var(--slate-600);">
            <strong>Cleaner Alternatives:</strong> ${aiInsights.cleanerAlternatives.join(' &bull; ')}
          </div>
        ` : ''}
      </div>
    `;
  }

  // Categorized Ingredients lists
  const renderIngList = (items, hazardLevel) => {
    if (!items || items.length === 0) return `<p style="font-size: 0.78rem; color: var(--slate-400); padding: 8px 0;">None detected</p>`;
    return items.map(ing => {
      let tagClass = 'hazard-low';
      if (ing.hazardScore >= 7) tagClass = 'hazard-high';
      else if (ing.hazardScore >= 3) tagClass = 'hazard-mid';

      return `
        <div class="ingredient-row">
          <div class="ing-name-bar">
            <span class="ing-name-text">${ing.name}</span>
            <span class="ing-hazard-tag ${tagClass}">EWG ${ing.hazardScore}/10</span>
          </div>
          <div style="font-size: 0.7rem; color: var(--slate-500); margin-bottom: 2px;">
            ${ing.category} ${ing.comedogenicScore > 0 ? `&bull; Comedogenic: ${ing.comedogenicScore}/5` : ''}
          </div>
          <div class="ing-desc-text">${ing.description || ''}</div>
          ${ing.concerns && ing.concerns.length > 0 ? `
            <div style="font-size: 0.68rem; color: #b91c1c; margin-top: 3px; display: flex; align-items: center; gap: 4px;">
              <i data-lucide="alert-triangle" style="width: 12px; height: 12px; flex-shrink: 0;"></i>
              <span>${ing.concerns.join(', ')}</span>
            </div>
          ` : ''}
        </div>
      `;
    }).join('');
  };

  contentBox.innerHTML = `
    <!-- Top Gauge Score Card -->
    <div class="safety-gauge-card">
      <div class="gauge-circle ${colorClass}">
        <span class="gauge-score-num">${analysis.safetyScore}</span>
        <span class="gauge-score-label">Safety Index</span>
      </div>
      <div>
        <span class="gauge-grade-badge badge-${colorClass}">${analysis.ratingGrade}</span>
      </div>
      ${highlightsHtml}
    </div>

    <!-- Allergen Warnings -->
    ${allergenHtml}
    ${profileWarningsHtml}

    <!-- AI Evaluation -->
    ${aiHtml}

    <!-- Summary Metrics -->
    <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; margin-bottom: 16px; text-align: center;">
      <div style="background: #f0fdf4; border: 1px solid #bbf7d0; padding: 10px 4px; border-radius: 10px;">
        <div style="font-size: 1.2rem; font-weight: 800; color: #15803d;">${analysis.summaryMetrics.cleanCount}</div>
        <div style="font-size: 0.68rem; font-weight: 600; color: #166534;">Safe & Hero</div>
      </div>
      <div style="background: #fffbeb; border: 1px solid #fde68a; padding: 10px 4px; border-radius: 10px;">
        <div style="font-size: 1.2rem; font-weight: 800; color: #b45309;">${analysis.summaryMetrics.moderateHazardCount}</div>
        <div style="font-size: 0.68rem; font-weight: 600; color: #92400e;">Moderate</div>
      </div>
      <div style="background: #fff1f2; border: 1px solid #fecdd3; padding: 10px 4px; border-radius: 10px;">
        <div style="font-size: 1.2rem; font-weight: 800; color: #be123c;">${analysis.summaryMetrics.highHazardCount}</div>
        <div style="font-size: 0.68rem; font-weight: 600; color: #9f1239;">High Hazard</div>
      </div>
    </div>

    <!-- Detailed Ingredient Groups -->
    <h4 style="font-size: 0.88rem; font-weight: 700; color: var(--dark); margin-bottom: 10px;">Full Formulation Breakdown</h4>

    <!-- High Hazard Group -->
    <div class="ingredient-group-card" style="border-left: 4px solid var(--danger-rose);">
      <div class="group-header">
        <span style="display: flex; align-items: center; gap: 8px;">
          <span class="status-dot dot-rose"></span>
          <span style="color: #9f1239;">High Hazard Chemicals</span>
        </span>
        <span class="group-count">${analysis.categorized.highHazard.length}</span>
      </div>
      <div class="ingredient-items-list">
        ${renderIngList(analysis.categorized.highHazard, 'high')}
      </div>
    </div>

    <!-- Moderate Hazard Group -->
    <div class="ingredient-group-card" style="border-left: 4px solid var(--warning-amber);">
      <div class="group-header">
        <span style="display: flex; align-items: center; gap: 8px;">
          <span class="status-dot dot-amber"></span>
          <span style="color: #92400e;">Moderate Caution Ingredients</span>
        </span>
        <span class="group-count">${analysis.categorized.moderate.length}</span>
      </div>
      <div class="ingredient-items-list">
        ${renderIngList(analysis.categorized.moderate, 'mid')}
      </div>
    </div>

    <!-- Safe Group -->
    <div class="ingredient-group-card" style="border-left: 4px solid var(--safe-green);">
      <div class="group-header">
        <span style="display: flex; align-items: center; gap: 8px;">
          <span class="status-dot dot-emerald"></span>
          <span style="color: #065f46;">Safe &amp; Beneficial Actives</span>
        </span>
        <span class="group-count">${analysis.categorized.safe.length}</span>
      </div>
      <div class="ingredient-items-list">
        ${renderIngList(analysis.categorized.safe, 'low')}
      </div>
    </div>
  `;

  document.getElementById('reportOverlay').style.display = 'block';
  initIcons();
}

// ================= History =================
function saveToHistory(reportData) {
  const item = {
    id: reportData.id,
    productName: reportData.productName,
    safetyScore: reportData.analysis.safetyScore,
    badgeColor: reportData.analysis.badgeColor,
    ratingGrade: reportData.analysis.ratingGrade,
    timestamp: reportData.timestamp
  };
  state.recentScans.unshift(item);
  if (state.recentScans.length > 20) state.recentScans.pop();
  localStorage.setItem('trustlens_history', JSON.stringify(state.recentScans));
  renderRecentScans();
}

function renderRecentScans() {
  const container = document.getElementById('recentScansContainer');
  if (!container) return;

  if (state.recentScans.length === 0) {
    container.innerHTML = `<p style="font-size: 0.8rem; color: var(--slate-400); text-align: center; padding: 14px 0;">No scans yet. Start scanning to see history!</p>`;
    return;
  }

  container.innerHTML = state.recentScans.slice(0, 5).map(item => `
    <div style="background: white; border-radius: 12px; padding: 12px; border: 1px solid #e2e8f0; margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center;">
      <div>
        <div style="font-size: 0.84rem; font-weight: 700; color: var(--dark);">${item.productName}</div>
        <div style="font-size: 0.7rem; color: var(--slate-500);">${new Date(item.timestamp).toLocaleDateString()}</div>
      </div>
      <div style="text-align: right;">
        <span class="gauge-grade-badge badge-${item.badgeColor}" style="font-size: 0.72rem; padding: 4px 8px;">
          ${item.safetyScore}/100
        </span>
      </div>
    </div>
  `).join('');
}

// ================= Product Comparison Duel =================
function initComparison() {
  const btn = document.getElementById('btnRunComparison');
  btn.addEventListener('click', async () => {
    const nameA = document.getElementById('compNameA').value.trim() || 'Product A';
    const textA = document.getElementById('compTextA').value.trim();
    const nameB = document.getElementById('compNameB').value.trim() || 'Product B';
    const textB = document.getElementById('compTextB').value.trim();

    if (!textA || !textB) {
      alert("Please enter ingredients for both Product A and Product B to compare.");
      return;
    }

    showLoading("Comparing formulations...");

    try {
      const res = await fetch('/api/compare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productA: { name: nameA, ingredientsText: textA },
          productB: { name: nameB, ingredientsText: textB },
          userProfile: state.userProfile
        })
      });

      const result = await res.json();
      hideLoading();

      if (result.success && result.comparison) {
        renderComparisonResult(result.comparison);
      } else {
        alert(result.error || "Comparison failed.");
      }
    } catch (err) {
      hideLoading();
      alert("Comparison error: " + err.message);
    }
  });
}

function renderComparisonResult(comp) {
  const box = document.getElementById('comparisonResultBox');
  box.style.display = 'block';

  box.innerHTML = `
    <div class="manual-input-card" style="border: 2px solid var(--primary); background: #f0fdf4;">
      <div style="text-align: center; margin-bottom: 14px;">
        <span style="font-size: 0.72rem; font-weight: 800; background: var(--primary); color: white; padding: 3px 12px; border-radius: 9999px;">
          VERDICT: ${comp.winner.toUpperCase()} IS CLEANER
        </span>
        <p style="font-size: 0.82rem; font-weight: 600; color: #065f46; margin-top: 6px;">
          ${comp.verdictSummary}
        </p>
      </div>

      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 14px;">
        <!-- Side A -->
        <div style="background: white; padding: 12px; border-radius: 10px; border: 1px solid #e2e8f0; text-align: center;">
          <strong style="font-size: 0.82rem;">${comp.productA.name}</strong>
          <div style="font-size: 1.8rem; font-weight: 800; color: var(--${comp.productA.analysis.badgeColor === 'emerald' ? 'safe-green' : comp.productA.analysis.badgeColor === 'amber' ? 'warning-amber' : 'danger-rose'});">
            ${comp.productA.analysis.safetyScore}
          </div>
          <div style="font-size: 0.7rem; color: var(--slate-500);">${comp.productA.analysis.ratingGrade}</div>
          <div style="font-size: 0.68rem; color: #b91c1c; margin-top: 4px;">High Hazards: ${comp.productA.analysis.summaryMetrics.highHazardCount}</div>
        </div>

        <!-- Side B -->
        <div style="background: white; padding: 12px; border-radius: 10px; border: 1px solid #e2e8f0; text-align: center;">
          <strong style="font-size: 0.82rem;">${comp.productB.name}</strong>
          <div style="font-size: 1.8rem; font-weight: 800; color: var(--${comp.productB.analysis.badgeColor === 'emerald' ? 'safe-green' : comp.productB.analysis.badgeColor === 'amber' ? 'warning-amber' : 'danger-rose'});">
            ${comp.productB.analysis.safetyScore}
          </div>
          <div style="font-size: 0.7rem; color: var(--slate-500);">${comp.productB.analysis.ratingGrade}</div>
          <div style="font-size: 0.68rem; color: #b91c1c; margin-top: 4px;">High Hazards: ${comp.productB.analysis.summaryMetrics.highHazardCount}</div>
        </div>
      </div>

      <div style="font-size: 0.76rem; color: var(--slate-700);">
        <strong>Shared Ingredients (${comp.sharedIngredientsCount}):</strong>
        <div style="color: var(--slate-500); margin-top: 2px;">${comp.sharedIngredients.slice(0, 10).join(', ') || 'None'}</div>
      </div>
    </div>
  `;
}

// ================= Ingredient Database Search =================
function initSearch() {
  const input = document.getElementById('searchDbInput');
  const resultsContainer = document.getElementById('searchResultsList');

  let debounceTimer = null;
  input.addEventListener('input', () => {
    clearTimeout(debounceTimer);
    const query = input.value.trim();
    if (query.length < 2) {
      resultsContainer.innerHTML = '';
      return;
    }

    debounceTimer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
        const data = await res.json();
        if (data.success && data.results) {
          renderSearchResults(data.results);
        }
      } catch (err) {
        console.error("Search error:", err);
      }
    }, 250);
  });
}

function renderSearchResults(results) {
  const container = document.getElementById('searchResultsList');
  if (results.length === 0) {
    container.innerHTML = `<p style="font-size: 0.8rem; color: var(--slate-400); text-align: center; padding: 20px;">No matching chemical ingredients found in database.</p>`;
    return;
  }

  container.innerHTML = results.map(item => {
    let tagClass = 'hazard-low';
    if (item.hazardScore >= 7) tagClass = 'hazard-high';
    else if (item.hazardScore >= 3) tagClass = 'hazard-mid';

    return `
      <div class="manual-input-card" style="margin-bottom: 10px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
          <strong style="font-size: 0.85rem; color: var(--dark);">${item.name}</strong>
          <span class="ing-hazard-tag ${tagClass}">EWG ${item.hazardScore}/10</span>
        </div>
        <div style="font-size: 0.72rem; color: var(--slate-500); margin-bottom: 4px;">
          ${item.category} &bull; Comedogenic: ${item.comedogenicScore}/5
        </div>
        <p style="font-size: 0.76rem; color: var(--slate-700); line-height: 1.4;">${item.description}</p>
        ${item.concerns && item.concerns.length > 0 ? `
          <div style="font-size: 0.7rem; color: #b91c1c; margin-top: 4px; display: flex; align-items: center; gap: 4px;">
            <i data-lucide="alert-triangle" style="width: 12px; height: 12px;"></i>
            <span>Concerns: ${item.concerns.join(', ')}</span>
          </div>
        ` : ''}
      </div>
    `;
  }).join('');

  initIcons();
}

// ================= Safety Profile & Allergen Shield =================
function initProfile() {
  const personaRadios = document.querySelectorAll('input[name="userPersona"]');
  personaRadios.forEach(radio => {
    if (radio.value === state.userProfile.persona) {
      radio.checked = true;
    }
    radio.addEventListener('change', () => {
      state.userProfile.persona = radio.value;
      localStorage.setItem('trustlens_persona', radio.value);
      updatePersonaHeader();
    });
  });

  updatePersonaHeader();
  renderAllergenChips();

  // Add Allergen
  const addBtn = document.getElementById('btnAddAllergen');
  const input = document.getElementById('newAllergenInput');

  const addAction = () => {
    const val = input.value.trim().toLowerCase();
    if (val && !state.userProfile.allergens.includes(val)) {
      state.userProfile.allergens.push(val);
      localStorage.setItem('trustlens_allergens', JSON.stringify(state.userProfile.allergens));
      renderAllergenChips();
      input.value = '';
    }
  };

  addBtn.addEventListener('click', addAction);
  input.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') addAction();
  });
}

function updatePersonaHeader() {
  const textElem = document.getElementById('headerPersonaText');
  const map = {
    general: 'General',
    baby: 'Baby Care',
    skincare: 'Acne-Prone',
    pregnancy: 'Pregnancy',
    fitness: 'Fitness'
  };
  if (textElem) textElem.textContent = map[state.userProfile.persona] || 'General';
}

function renderAllergenChips() {
  const container = document.getElementById('allergenChipsContainer');
  if (!container) return;

  container.innerHTML = state.userProfile.allergens.map(a => `
    <span style="display: inline-flex; align-items: center; gap: 4px; font-size: 0.74rem; background: #fee2e2; color: #991b1b; padding: 4px 10px; border-radius: 9999px; font-weight: 600;">
      <span>${a}</span>
      <i data-lucide="x" style="width: 12px; height: 12px; cursor: pointer;" onclick="removeAllergen('${a}')"></i>
    </span>
  `).join('');

  initIcons();
}

window.removeAllergen = function(allergen) {
  state.userProfile.allergens = state.userProfile.allergens.filter(a => a !== allergen);
  localStorage.setItem('trustlens_allergens', JSON.stringify(state.userProfile.allergens));
  renderAllergenChips();
};

// ================= Loader Helpers =================
function showLoading(msg = "Processing...") {
  const overlay = document.getElementById('loadingOverlay');
  const text = document.getElementById('loadingText');
  if (text) text.textContent = msg;
  if (overlay) overlay.style.display = 'flex';
}

function hideLoading() {
  const overlay = document.getElementById('loadingOverlay');
  if (overlay) overlay.style.display = 'none';
}
