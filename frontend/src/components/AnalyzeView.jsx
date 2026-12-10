import React, { useState, useRef, useEffect, useMemo } from 'react'
import { apiUrl } from '../api.js'
import {
  Link2,
  Camera,
  Video,
  VideoOff,
  Aperture,
  Image,
  Plus,
  Trash2,
  FileSpreadsheet,
  Sparkles,
  MessageSquareWarning,
  Globe,
  Sun,
  Smartphone,
  RotateCw,
  Copy,
  Check,
  Leaf,
} from 'lucide-react'

const SAMPLE_OBF_URLS = [
  {
    label: 'INCIdecoder (SkinCeuticals)',
    url: 'https://incidecoder.com/products/skinceuticals-serum-20-aox',
  },
  {
    label: 'Open Beauty Facts',
    url: 'https://world.openbeautyfacts.org/product/0022796180322',
  },
  {
    label: 'Sample Store (Ing + Reviews)',
    url: typeof window !== 'undefined' ? `${window.location.origin}/demo-store/cerave-cream.html` : 'http://localhost:8000/demo-store/cerave-cream.html',
  },
]

export default function AnalyzeView({ token, initialPreset, initialQuickAction, onAnalysisComplete }) {
  // 3 Modes: 'url' (Product Link), 'ocr' (OCR + Reviews), 'reviews_only' (Review Only -> INCOMPLETE)
  const [scanMode, setScanMode] = useState(initialQuickAction === 'url' ? 'url' : 'ocr')
  const [productName, setProductName] = useState('')
  const [brand, setBrand] = useState('')
  const [productType, setProductType] = useState('Skin care')
  const [productUrl, setProductUrl] = useState('')
  const [ingredientsText, setIngredientsText] = useState('')
  const [reviews, setReviews] = useState([
    {
      review_text: '',
      rating: 5,
      verified_purchase: true,
      helpfulness: 0.7,
      reviewer_history: 0.7,
    },
  ])
  const [cameraOn, setCameraOn] = useState(false)
  const [ocrReading, setOcrReading] = useState(false)
  const [copied, setCopied] = useState(false)
  const [statusMsg, setStatusMsg] = useState('')
  const [fetchingUrl, setFetchingUrl] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const uploadInputRef = useRef(null)
  const pasteAreaRef = useRef(null)

  useEffect(() => {
    if (initialPreset) {
      setProductName(initialPreset.name)
      setBrand(initialPreset.brand)
      setIngredientsText(initialPreset.ingredients_text)
      setReviews(initialPreset.reviews)
    }
  }, [initialPreset])

  useEffect(() => {
    if (!initialQuickAction) return
    if (initialQuickAction === 'url') {
      setScanMode('url')
      stopCamera()
    } else if (initialQuickAction === 'upload') {
      setScanMode('ocr')
      stopCamera()
      setTimeout(() => uploadInputRef.current?.click(), 180)
    } else if (initialQuickAction === 'paste') {
      setScanMode('ocr')
      stopCamera()
      setTimeout(() => pasteAreaRef.current?.focus(), 180)
    } else if (initialQuickAction === 'camera') {
      setScanMode('ocr')
    }
  }, [initialQuickAction])

  useEffect(() => {
    return () => stopCamera()
  }, [])

  const parsedIngredientList = useMemo(() => {
    if (!ingredientsText.trim()) return []
    return ingredientsText
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 1)
  }, [ingredientsText])

  const switchMode = (mode) => {
    setScanMode(mode)
    setError('')
    setStatusMsg('')
    if (mode !== 'ocr') stopCamera()
  }

  const startCamera = async () => {
    setError('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      })
      streamRef.current = stream
      if (videoRef.current) videoRef.current.srcObject = stream
      setCameraOn(true)
    } catch (err) {
      setError('Camera unavailable (' + err.message + '). You can upload a label photo or paste text below.')
    }
  }

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    setCameraOn(false)
  }

  const handleFetchUrl = async (targetUrl = productUrl) => {
    if (!targetUrl.trim()) {
      setError('Please enter a product URL first.')
      return
    }
    setFetchingUrl(true)
    setError('')
    setStatusMsg('Fetching product details, ingredients & reviews from URL...')
    try {
      const res = await fetch(apiUrl('/api/fetch-url'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ url: targetUrl.trim() }),
      })
      const data = await res.json()
      setFetchingUrl(false)
      if (data.success) {
        setProductUrl(targetUrl.trim())
        if (data.product_name) setProductName(data.product_name)
        if (data.brand) setBrand(data.brand)
        if (data.ingredients_text !== undefined) setIngredientsText(data.ingredients_text)
        if (data.reviews && data.reviews.length > 0) setReviews(data.reviews)
        setStatusMsg(`${data.source}: ${data.note}`)
      } else {
        setStatusMsg('')
        setError(data.error || 'Could not extract product info from URL.')
      }
    } catch (err) {
      setFetchingUrl(false)
      setStatusMsg('')
      setError('URL fetch error: ' + err.message)
    }
  }

  const runOcrBlob = async (blob, filename = 'capture.jpg') => {
    setOcrReading(true)
    setStatusMsg('Reading the ingredient label...')
    setError('')
    const formData = new FormData()
    formData.append('file', blob, filename)
    try {
      const res = await fetch(apiUrl('/api/ocr'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      })
      const data = await res.json()
      setOcrReading(false)
      if (data.success && data.text) {
        setIngredientsText(data.text)
        const cntText = data.ingredient_count ? `${data.ingredient_count} comma-separated ingredients ` : ''
        setStatusMsg(`Extracted ${cntText}via ${data.engine || 'EasyOCR'}`)
      } else {
        setStatusMsg('')
        setError(data.error || 'Could not extract clear text from image.')
      }
    } catch (err) {
      setOcrReading(false)
      setStatusMsg('')
      setError('OCR error: ' + err.message)
    }
  }

  const captureFrame = () => {
    const video = videoRef.current
    if (!video || !cameraOn) return
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth || 640
    canvas.height = video.videoHeight || 480
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height)
    canvas.toBlob((blob) => {
      if (blob) runOcrBlob(blob, 'camera_label.jpg')
    }, 'image/jpeg', 0.9)
  }

  const handleImageUpload = (e) => {
    const file = e.target.files?.[0]
    if (file) runOcrBlob(file, file.name)
  }

  const handleCopyIngredients = () => {
    if (!ingredientsText.trim()) return
    navigator.clipboard?.writeText(ingredientsText)
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  const handleCsvUpload = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = (evt) => {
      const lines = String(evt.target.result || '')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
      if (lines.length < 2) {
        setError('CSV must have header + at least 1 review row.')
        return
      }
      const parsed = []
      for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].match(/(".*?"|[^",]+)(?=\s*,|\s*$)/g) || []
        const clean = (s) => (s || '').replace(/^"|"$/g, '').trim()
        const text = clean(cols[0])
        if (!text) continue
        parsed.push({
          review_text: text,
          rating: Math.min(5, Math.max(1, parseFloat(clean(cols[1])) || 5)),
          verified_purchase: clean(cols[2]).toLowerCase() !== 'false' && clean(cols[2]) !== '0',
          helpfulness: Math.min(1, Math.max(0, parseFloat(clean(cols[3])) || 0.5)),
          reviewer_history: Math.min(1, Math.max(0, parseFloat(clean(cols[4])) || 0.5)),
        })
      }
      if (parsed.length > 0) {
        setReviews(parsed)
        setError('')
      }
    }
    reader.readAsText(file)
  }

  const updateReview = (idx, field, val) => {
    setReviews((prev) => prev.map((r, i) => (i === idx ? { ...r, [field]: val } : r)))
  }

  const handleAnalyze = async (e) => {
    e.preventDefault()
    if (!productName.trim()) {
      setError('Enter a product name first.')
      return
    }
    const cleanReviews = reviews.filter((r) => r.review_text && r.review_text.trim().length > 0)
    if (scanMode === 'reviews_only' && cleanReviews.length === 0) {
      setError('Please enter at least one review for Review-Only Analysis.')
      return
    }

    setLoading(true)
    setError('')
    try {
      const res = await fetch(apiUrl('/api/analyze'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          product_name: productName,
          brand: brand || 'Unknown',
          product_url: scanMode === 'url' ? productUrl || null : null,
          ingredients_text: scanMode === 'reviews_only' ? '' : ingredientsText,
          reviews: cleanReviews,
        }),
      })
      const data = await res.json()
      setLoading(false)
      if (res.ok && data.success) {
        stopCamera()
        onAnalysisComplete(data)
      } else {
        setError(data.detail || 'Analysis failed.')
      }
    } catch (err) {
      setLoading(false)
      setError('Server error: ' + err.message)
    }
  }

  const hasReviewsEntered = reviews.some((r) => r.review_text && r.review_text.trim().length > 0)

  return (
    <div className="anim-enter" style={{ position: 'relative' }}>
      {/* Animated Fullscreen Reading / Analyzing Overlay (Screenshot 10) */}
      {(ocrReading || loading) && (
        <div className="scan-overlay">
          <div className="scan-bracket-box">
            <div className="scan-corner scan-tl" />
            <div className="scan-corner scan-tr" />
            <div className="scan-corner scan-bl" />
            <div className="scan-corner scan-br" />
            <div className="scan-laser" />
            <Leaf size={44} color="#2f8f6b" strokeWidth={2.2} />
          </div>
          <h3 style={{ fontSize: '1.15rem', fontWeight: 800, color: '#112e24', marginBottom: 6 }}>
            {ocrReading ? 'Reading photos...' : 'Analyzing Safety...'}
          </h3>
          <p style={{ fontSize: '0.82rem', color: '#5b7269' }}>
            {ocrReading
              ? 'Reading the ingredient label'
              : 'Evaluating against 38,023 CosIng/Food rules & BERT + SHAP'}
          </p>
        </div>
      )}

      {/* 3 Analysis Mode Selector */}
      <div className="card" style={{ padding: 10, marginBottom: 12 }}>
        <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#4c665d', marginBottom: 7, letterSpacing: '0.03em' }}>
          SELECT INPUT METHOD (3 MODES)
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6 }}>
          <button
            type="button"
            className={`btn ${scanMode === 'url' ? 'btn-primary' : 'btn-secondary'}`}
            style={{ padding: '8px 4px', fontSize: '0.7rem', flexDirection: 'column', gap: 3 }}
            onClick={() => switchMode('url')}
          >
            <Link2 size={15} />
            <span>1. Product Link</span>
          </button>
          <button
            type="button"
            className={`btn ${scanMode === 'ocr' ? 'btn-primary' : 'btn-secondary'}`}
            style={{ padding: '8px 4px', fontSize: '0.7rem', flexDirection: 'column', gap: 3 }}
            onClick={() => switchMode('ocr')}
          >
            <Camera size={15} />
            <span>2. OCR + Reviews</span>
          </button>
          <button
            type="button"
            className={`btn ${scanMode === 'reviews_only' ? 'btn-primary' : 'btn-secondary'}`}
            style={{ padding: '8px 4px', fontSize: '0.7rem', flexDirection: 'column', gap: 3 }}
            onClick={() => switchMode('reviews_only')}
          >
            <MessageSquareWarning size={15} />
            <span>3. Review Only</span>
          </button>
        </div>
      </div>

      {/* OPTION 1: PRODUCT LINK FETCH */}
      {scanMode === 'url' && (
        <div className="card anim-enter">
          <div className="card-title">
            <Globe size={16} color="#1d5c48" />
            <span>Option 1: Fetch via Product Link</span>
          </div>
          <p className="card-desc">
            Paste a public product URL (e.g. Open Beauty Facts or INCIdecoder) to extract ingredients &amp; reviews automatically.
          </p>
          <label className="input-label">Product URL</label>
          <input
            className="input-field"
            value={productUrl}
            onChange={(e) => setProductUrl(e.target.value)}
            placeholder="https://world.openbeautyfacts.org/product/..."
          />
          <button
            type="button"
            className="btn btn-primary btn-pill-cta"
            style={{ width: '100%', marginBottom: 10 }}
            onClick={() => handleFetchUrl(productUrl)}
            disabled={fetchingUrl}
          >
            <Link2 size={15} />
            <span>{fetchingUrl ? 'Fetching Link Data...' : 'Fetch Ingredients & Reviews'}</span>
          </button>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {SAMPLE_OBF_URLS.map((s) => (
              <button
                key={s.url}
                type="button"
                className="btn btn-secondary"
                style={{ fontSize: '0.67rem', padding: '5px 9px' }}
                onClick={() => {
                  setProductUrl(s.url)
                  handleFetchUrl(s.url)
                }}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* OPTION 2: CAMERA + EASYOCR (Screenshot 3) */}
      {scanMode === 'ocr' && (
        <div className="card anim-enter" style={{ padding: 14 }}>
          <div style={{ textAlign: 'center', marginBottom: 10 }}>
            <div style={{ fontSize: '0.96rem', fontWeight: 800, color: '#112e24' }}>
              Let&apos;s capture your product details
            </div>
            <div style={{ fontSize: '0.71rem', color: '#5b7269' }}>
              Take clear photos of the ingredients list or upload from gallery.
            </div>
          </div>

          <div className="camera-box">
            <div className="camera-hint-pill">Keep 10–15 cm away &bull; tap to focus</div>
            <video
              ref={videoRef}
              autoPlay
              playsInline
              className="camera-video"
              style={{ display: cameraOn ? 'block' : 'none' }}
            />
            {cameraOn && <div className="scan-laser" />}
            <div className="scan-frame" />
            {!cameraOn && (
              <div style={{ color: '#a7d7c5', textAlign: 'center', padding: 16 }}>
                <Camera size={38} style={{ opacity: 0.75, marginBottom: 6 }} />
                <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#ffffff' }}>Live Label Camera Ready</div>
                <div style={{ fontSize: '0.69rem', opacity: 0.8 }}>Start camera or upload packaging photo below</div>
              </div>
            )}
          </div>

          {/* 3 Tips Row matching Screenshot 3 */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6, marginBottom: 12, textAlign: 'center' }}>
            <div>
              <div className="action-tile-circle" style={{ width: 34, height: 34, margin: '0 auto 4px' }}>
                <Sun size={16} />
              </div>
              <div style={{ fontSize: '0.66rem', fontWeight: 700, color: '#112e24' }}>Use good lighting</div>
            </div>
            <div>
              <div className="action-tile-circle" style={{ width: 34, height: 34, margin: '0 auto 4px' }}>
                <Smartphone size={16} />
              </div>
              <div style={{ fontSize: '0.66rem', fontWeight: 700, color: '#112e24' }}>Keep it steady</div>
            </div>
            <div>
              <div className="action-tile-circle" style={{ width: 34, height: 34, margin: '0 auto 4px' }}>
                <RotateCw size={16} />
              </div>
              <div style={{ fontSize: '0.66rem', fontWeight: 700, color: '#112e24' }}>Flat label side</div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={cameraOn ? stopCamera : startCamera}
              style={{ fontSize: '0.78rem' }}
            >
              {cameraOn ? <VideoOff size={15} /> : <Video size={15} />}
              <span>{cameraOn ? 'Stop Camera' : 'Start Camera'}</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={!cameraOn}
              onClick={captureFrame}
              style={{ fontSize: '0.78rem', opacity: cameraOn ? 1 : 0.55 }}
            >
              <Aperture size={15} />
              <span>Capture OCR</span>
            </button>
          </div>

          <label className="btn btn-secondary" style={{ width: '100%', fontSize: '0.8rem', marginBottom: 0 }}>
            <Image size={15} />
            <span>Upload Packaging Photo / Screenshot</span>
            <input ref={uploadInputRef} type="file" accept="image/*" onChange={handleImageUpload} hidden />
          </label>
        </div>
      )}

      {/* OPTION 3: REVIEW-ONLY WARNING */}
      {scanMode === 'reviews_only' && (
        <div className="alert-box alert-warn anim-enter">
          <MessageSquareWarning size={18} style={{ flexShrink: 0, marginTop: 1 }} />
          <div>
            <strong>Option 3 — Review-Only Mode (Not Recommended):</strong> Because ingredient evidence is skipped,
            TrustLens AI will analyze review credibility (RTS + SHAP) only and mark the product{' '}
            <strong>INCOMPLETE</strong> instead of Safe to Buy.
          </div>
        </div>
      )}

      {statusMsg && <div className="alert-box alert-info anim-enter">{statusMsg}</div>}
      {error && <div className="alert-box alert-danger anim-enter">{error}</div>}

      <form onSubmit={handleAnalyze}>
        {/* Ingredients Pill Preview + Product Info (Screenshot 4) */}
        <div className="card anim-enter">
          {scanMode !== 'reviews_only' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <div className="card-title" style={{ marginBottom: 0 }}>
                  Ingredients {parsedIngredientList.length > 0 ? `(${parsedIngredientList.length})` : ''}
                </div>
                {ingredientsText.trim() && (
                  <button
                    type="button"
                    onClick={handleCopyIngredients}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#1d5c48',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 4,
                      cursor: 'pointer',
                    }}
                  >
                    {copied ? <Check size={14} /> : <Copy size={14} />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                )}
              </div>

              {parsedIngredientList.length > 0 && (
                <div style={{ maxHeight: 190, overflowY: 'auto', marginBottom: 10, paddingRight: 2 }}>
                  {parsedIngredientList.map((tok, i) => (
                    <div key={i} className="ing-pill-row">
                      <span className="ing-pill-num">{i + 1}</span>
                      <span>{tok.toUpperCase()}</span>
                    </div>
                  ))}
                </div>
              )}

              <label className="input-label">Ingredients List (Comma-Separated INCI)</label>
              <textarea
                ref={pasteAreaRef}
                className="textarea-field"
                rows={3}
                value={ingredientsText}
                onChange={(e) => setIngredientsText(e.target.value)}
                placeholder="Aqua, Glycerin, Niacinamide, Ceramide NP..."
              />
            </>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <div>
              <label className="input-label">Product type</label>
              <select
                className="select-field"
                value={productType}
                onChange={(e) => setProductType(e.target.value)}
              >
                <option value="Skin care">Skin care</option>
                <option value="Personal care">Personal care</option>
                <option value="Food & Beverage">Food &amp; Beverage</option>
              </select>
            </div>
            <div>
              <label className="input-label">Brand</label>
              <input
                className="input-field"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="e.g. CeraVe"
              />
            </div>
          </div>

          <label className="input-label">Product name *</label>
          <input
            className="input-field"
            style={{ marginBottom: 0 }}
            value={productName}
            onChange={(e) => setProductName(e.target.value)}
            placeholder="e.g. Blue Hyaluronic Water Cream"
          />
        </div>

        {/* Reviews Section */}
        <div className="card anim-enter">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
            <div className="card-title" style={{ marginBottom: 0 }}>
              Customer Reviews ({reviews.filter((r) => r.review_text && r.review_text.trim()).length})
              {scanMode !== 'reviews_only' && (
                <span style={{ fontSize: '0.68rem', fontWeight: 500, color: '#6b8078', marginLeft: 5 }}>(Optional)</span>
              )}
            </div>
            <label className="btn btn-secondary" style={{ padding: '4px 9px', fontSize: '0.72rem' }}>
              <FileSpreadsheet size={13} />
              <span>CSV</span>
              <input type="file" accept=".csv,text/csv" onChange={handleCsvUpload} hidden />
            </label>
          </div>
          {scanMode !== 'reviews_only' && (
            <p className="card-desc" style={{ marginBottom: 8 }}>
              Leave empty to calculate score <strong>100% from Ingredients</strong> (no 30/70 review fusion).
            </p>
          )}

          {reviews.map((rev, idx) => (
            <div
              key={idx}
              style={{
                border: '1px solid #dfece7',
                borderRadius: 14,
                padding: 10,
                marginBottom: 8,
                background: '#f7fbf9',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
                <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#164a39' }}>Review #{idx + 1}</span>
                <button
                  type="button"
                  onClick={() => setReviews((prev) => prev.filter((_, i) => i !== idx))}
                  style={{ background: 'none', border: 'none', color: '#dc2626', cursor: 'pointer' }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
              <textarea
                className="textarea-field"
                rows={2}
                style={{ marginBottom: 6 }}
                value={rev.review_text}
                onChange={(e) => updateReview(idx, 'review_text', e.target.value)}
                placeholder="Paste review text..."
              />
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, fontSize: '0.72rem', alignItems: 'center' }}>
                <select
                  value={rev.rating}
                  onChange={(e) => updateReview(idx, 'rating', Number(e.target.value))}
                  style={{ padding: '3px 6px', borderRadius: 8, border: '1px solid #cfe0d9' }}
                >
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={n}>{n} ★</option>
                  ))}
                </select>
                <label style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <input
                    type="checkbox"
                    checked={rev.verified_purchase}
                    onChange={(e) => updateReview(idx, 'verified_purchase', e.target.checked)}
                  />
                  Verified
                </label>
                <label>
                  Help:
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="1"
                    value={rev.helpfulness}
                    onChange={(e) => updateReview(idx, 'helpfulness', Number(e.target.value))}
                    style={{ width: 46, marginLeft: 3, padding: '2px 4px', borderRadius: 6, border: '1px solid #cfe0d9' }}
                  />
                </label>
              </div>
            </div>
          ))}

          <button
            type="button"
            className="btn btn-secondary"
            style={{ width: '100%', fontSize: '0.78rem' }}
            onClick={() =>
              setReviews((prev) => [
                ...prev,
                { review_text: '', rating: 5, verified_purchase: true, helpfulness: 0.6, reviewer_history: 0.6 },
              ])
            }
          >
            <Plus size={14} />
            <span>Add Review</span>
          </button>
        </div>

        {scanMode !== 'reviews_only' && (
          <div className="alert-box alert-info" style={{ marginBottom: 10 }}>
            {hasReviewsEntered
              ? 'Fusion Mode: Confidence-adjusted Evidence Fusion (up to 30% Review / 70% Ingredient).'
              : 'Ingredient-Only Mode: No reviews entered — Trust Score will be calculated 100% from Ingredients (no 30/70).'}
          </div>
        )}

        <button type="submit" className="btn btn-primary btn-pill-cta" style={{ width: '100%' }} disabled={loading}>
          <Sparkles size={16} />
          <span>
            {scanMode === 'reviews_only' ? 'Analyse Reviews Only (Incomplete Safety)' : 'Analyse Safety'}
          </span>
        </button>
      </form>
    </div>
  )
}
