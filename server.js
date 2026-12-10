const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const https = require('https');
require('dotenv').config();

const { analyzeProduct, parseIngredients } = require('./services/analyzerService');
const { getGeminiInsights } = require('./services/geminiService');
const { compareProducts } = require('./services/comparisonService');

const app = express();
const PORT = process.env.PORT || 5000;

// Middlewares
app.use(cors());
app.use(express.json({ limit: '20mb' }));
app.use(express.urlencoded({ extended: true, limit: '20mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// In-memory scan history for the session
const scanHistory = [];

// Helper: load presets
function getPresets() {
  try {
    const data = fs.readFileSync(path.join(__dirname, 'database/presets.json'), 'utf8');
    return JSON.parse(data);
  } catch (err) {
    return [];
  }
}

// Helper: load ingredients database
function getIngredientsDb() {
  try {
    const data = fs.readFileSync(path.join(__dirname, 'database/ingredients.json'), 'utf8');
    return JSON.parse(data);
  } catch (err) {
    return [];
  }
}

// 1. Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'online',
    appName: 'TrustLens AI Server',
    version: '1.0.0',
    geminiConfigured: !!(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'YOUR_GEMINI_API_KEY_HERE')
  });
});

// 2. Presets list
app.get('/api/presets', (req, res) => {
  res.json({ success: true, presets: getPresets() });
});

// 3. Search ingredients in scientific database
app.get('/api/search', (req, res) => {
  const query = (req.query.q || '').toLowerCase().trim();
  if (!query) return res.json({ results: [] });

  const db = getIngredientsDb();
  const results = db.filter(item => {
    return item.name.toLowerCase().includes(query) ||
      (item.aliases && item.aliases.some(a => a.toLowerCase().includes(query))) ||
      (item.category && item.category.toLowerCase().includes(query));
  }).slice(0, 20);

  res.json({ success: true, query, results });
});

// 4. Core Analyze endpoint
app.post('/api/analyze', async (req, res) => {
  try {
    const { text, userProfile, productName, brand, category } = req.body;
    if (!text || typeof text !== 'string' || text.trim().length === 0) {
      return res.status(400).json({ success: false, error: "Ingredient text is required." });
    }

    // 1. Algorithmic scientific evaluation
    const analysis = analyzeProduct(text, userProfile || {});
    if (!analysis.success) {
      return res.status(422).json(analysis);
    }

    // 2. AI insights via Gemini / Local Expert
    const aiInsights = await getGeminiInsights(text, analysis, userProfile || {});

    // 3. Package response and log to history
    const fullReport = {
      id: 'scan_' + Date.now(),
      timestamp: new Date().toISOString(),
      productName: productName || 'Scanned Product',
      brand: brand || 'Unknown Brand',
      category: category || 'General',
      rawText: text,
      analysis,
      aiInsights
    };

    scanHistory.unshift({
      id: fullReport.id,
      timestamp: fullReport.timestamp,
      productName: fullReport.productName,
      safetyScore: analysis.safetyScore,
      ratingGrade: analysis.ratingGrade,
      badgeColor: analysis.badgeColor,
      highHazardCount: analysis.summaryMetrics.highHazardCount,
      allergensFound: analysis.detectedAllergens.length
    });

    if (scanHistory.length > 50) scanHistory.pop();

    res.json({ success: true, data: fullReport });
  } catch (error) {
    console.error("Analysis route error:", error);
    res.status(500).json({ success: false, error: "Internal server error during analysis." });
  }
});

// 5. Multimodal Vision OCR via Gemini (reads photos directly)
app.post('/api/scan-image', async (req, res) => {
  try {
    const { imageBase64, mimeType = 'image/jpeg', userProfile } = req.body;
    if (!imageBase64) {
      return res.status(400).json({ success: false, error: "Base64 image data is required." });
    }

    const apiKey = process.env.GEMINI_API_KEY;

    // Clean base64 header if included
    const pureBase64 = imageBase64.replace(/^data:image\/[a-z]+;base64,/, '');

    if (apiKey && apiKey !== 'YOUR_GEMINI_API_KEY_HERE') {
      // Use Gemini Vision to transcribe the label with high accuracy
      const postData = JSON.stringify({
        contents: [{
          parts: [
            {
              text: "Extract and return ONLY the full list of ingredients from this product label packaging image. Do not include introductory text, headers, marketing claims, or explanations. If multiple languages are visible, prefer the English INCI list. Format as comma-separated ingredients."
            },
            {
              inlineData: {
                mimeType: mimeType,
                data: pureBase64
              }
            }
          ]
        }]
      });

      const options = {
        hostname: 'generativelanguage.googleapis.com',
        port: 443,
        path: `/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(postData)
        }
      };

      const responseText = await new Promise((resolve, reject) => {
        const geminiReq = https.request(options, (geminiRes) => {
          let data = '';
          geminiRes.on('data', chunk => data += chunk);
          geminiRes.on('end', () => resolve(data));
        });
        geminiReq.on('error', reject);
        geminiReq.write(postData);
        geminiReq.end();
      });

      const parsed = JSON.parse(responseText);
      const extractedText = parsed.candidates?.[0]?.content?.parts?.[0]?.text;

      if (extractedText && extractedText.trim()) {
        const analysis = analyzeProduct(extractedText, userProfile || {});
        const aiInsights = await getGeminiInsights(extractedText, analysis, userProfile || {});
        return res.json({
          success: true,
          extractedText: extractedText.trim(),
          data: {
            id: 'scan_' + Date.now(),
            timestamp: new Date().toISOString(),
            productName: 'Scanned Label',
            rawText: extractedText.trim(),
            analysis,
            aiInsights
          }
        });
      }
    }

    // Fallback message if no API key is provided
    res.json({
      success: false,
      extractedText: "",
      error: "AI Vision Scanner requires a Gemini API key. Please use the Manual Input / Preset tab or add your key in .env!"
    });
  } catch (err) {
    console.error("Scan image route error:", err);
    res.status(500).json({ success: false, error: "Image scanning failed: " + err.message });
  }
});

// 6. Side-by-side Product Comparison
app.post('/api/compare', (req, res) => {
  const { productA, productB, userProfile } = req.body;
  if (!productA || !productB) {
    return res.status(400).json({ success: false, error: "Both productA and productB are required." });
  }
  const result = compareProducts(productA, productB, userProfile || {});
  res.json(result);
});

// 7. Scan History
app.get('/api/history', (req, res) => {
  res.json({ success: true, history: scanHistory });
});

// 8. Delete History item
app.delete('/api/history/:id', (req, res) => {
  const idx = scanHistory.findIndex(h => h.id === req.params.id);
  if (idx !== -1) scanHistory.splice(idx, 1);
  res.json({ success: true });
});

// Start Server
app.listen(PORT, '0.0.0.0', () => {
  console.log(`=======================================================`);
  console.log(` TrustLens AI Server listening on http://localhost:${PORT}`);
  console.log(` Local Network Access: http://0.0.0.0:${PORT}`);
  console.log(`=======================================================`);
});

