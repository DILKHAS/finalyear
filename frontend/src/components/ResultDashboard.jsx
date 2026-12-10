import React, { useState, useEffect } from 'react'
import {
  ShieldCheck,
  AlertTriangle,
  ShieldAlert,
  HelpCircle,
  Cpu,
  FlaskConical,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Home,
  ScrollText,
  Droplets,
  Baby,
  CalendarClock,
  Globe,
  Flower2,
  UserCheck,
  Award,
} from 'lucide-react'

function getToneMeta(rec, pts) {
  if (rec === 'INCOMPLETE' || pts === null || pts === undefined) {
    return { tone: 'incomplete', pill: 'INCOMPLETE', badgeCls: 'badge-incomplete', stroke: '#94a3b8', band: 'Insufficient Evidence' }
  }
  if (rec === 'Not Recommended' || pts < 50) {
    return { tone: 'danger', pill: 'HIGH RISK', badgeCls: 'badge-danger', stroke: '#dc2626', band: '0 – 49 • Avoid / Hazardous' }
  }
  if (rec === 'Safe to Buy' && pts >= 85) {
    return { tone: 'safe', pill: 'SAFE', badgeCls: 'badge-safe', stroke: '#3da97c', band: '85 – 100 • Verified Clean' }
  }
  if (rec === 'Safe to Buy') {
    return { tone: 'safe', pill: 'LOW RISK', badgeCls: 'badge-low-risk', stroke: '#ecc066', band: '75 – 84 • Mild Concern' }
  }
  return { tone: 'caution', pill: 'CAUTION', badgeCls: 'badge-caution', stroke: '#f59e0b', band: '50 – 74 • Careful Use' }
}

function getRiskLabel(risk) {
  if (risk === null || risk === undefined) return { text: 'Unverified', cls: 'badge-incomplete' }
  if (risk >= 1.0) return { text: '1.0 Critical', cls: 'badge-danger' }
  if (risk >= 0.7) return { text: '0.7 Significant', cls: 'badge-danger' }
  if (risk >= 0.3) return { text: '0.3 Attention', cls: 'badge-caution' }
  return { text: '0.0 Low', cls: 'badge-safe' }
}

function computeSafetyDomains(ingredientAnalysis, fusion) {
  const matched = ingredientAnalysis?.matched_ingredients || []
  const namesBlob = matched.map((m) => `${m.name} ${m.category} ${m.source_reference}`.toLowerCase()).join(' | ')
  const hasCritical = Boolean(fusion?.critical_flagged) || Boolean(fusion?.mercury_alert)

  const allergenItems = matched.filter(
    (m) =>
      m.risk_value >= 0.7 &&
      (/allergen|fragrance|parfum|linalool|limonene|citronellol|geraniol|eugenol|hydroxycitronellal|coumarin|peanut|milk|gluten|wheat/i.test(
        `${m.name} ${m.category}`
      ))
  )
  const irritantItems = matched.filter(
    (m) =>
      m.risk_value >= 0.3 &&
      (/irritant|detergent|lauryl sulfate|sls|alcohol|exfoliant|salicylic|glycolic|peroxide|resorcinol/i.test(
        `${m.name} ${m.category} ${m.description}`
      ))
  )
  const pregnancyRisk = hasCritical || /retinol|retinyl|tretinoin|hydroquinone|mercury|salicylic|bha|paraben|phthalate/i.test(namesBlob)
  const babyRisk =
    hasCritical ||
    allergenItems.length > 0 ||
    matched.some((m) => m.risk_value >= 0.7) ||
    /fragrance|parfum|phenoxyethanol|salicylic|retinol|essential oil|iodopropynyl/i.test(namesBlob)
  const dailyRisk = hasCritical || matched.some((m) => m.risk_value >= 0.7) || irritantItems.length > 0

  const makeBadge = (flag, moderate = false) => {
    if (fusion?.recommendation === 'INCOMPLETE') return { text: 'INCOMPLETE', cls: 'badge-incomplete' }
    if (flag === 'high') return { text: 'AVOID', cls: 'badge-danger' }
    if (flag === 'low') return { text: 'LOW RISK', cls: 'badge-low-risk' }
    if (moderate) return { text: 'LOW RISK', cls: 'badge-low-risk' }
    return { text: 'SAFE', cls: 'badge-safe' }
  }

  return {
    overall: getToneMeta(fusion?.recommendation, fusion?.pts),
    allergens: makeBadge(allergenItems.length > 0 ? 'high' : matched.some((m) => m.risk_value >= 0.3) ? 'low' : 'safe'),
    irritants: makeBadge(irritantItems.some((m) => m.risk_value >= 0.7) ? 'high' : irritantItems.length > 0 ? 'low' : 'safe'),
    pregnancy: makeBadge(pregnancyRisk ? (hasCritical ? 'high' : 'low') : 'safe'),
    babySafe: makeBadge(babyRisk ? (hasCritical ? 'high' : 'low') : 'safe'),
    dailyUse: makeBadge(dailyRisk ? (hasCritical ? 'high' : 'low') : 'safe'),
    hormones: makeBadge(
      hasCritical || /paraben|oxybenzone|homosalate|octinoxate|resorcinol|bht|bha|triclosan|phthalate/i.test(namesBlob)
        ? 'high'
        : 'safe'
    ),
    euLegal: matched.some((m) => m.risk_value >= 1.0) || fusion?.mercury_alert
      ? { label: 'Prohibited / Watchlist', cls: 'legal-danger' }
      : matched.some((m) => m.risk_value >= 0.3)
      ? { label: 'Restricted Limits', cls: '' }
      : { label: 'Compliant', cls: 'legal-safe' },
    usLegal: fusion?.mercury_alert || /hydroquinone|mercury|lead acetate|triclosan/i.test(namesBlob)
      ? { label: 'FDA Alert / Restricted', cls: 'legal-danger' }
      : matched.some((m) => m.risk_value >= 0.3)
      ? { label: 'CIR Attention', cls: '' }
      : { label: 'Compliant', cls: 'legal-safe' },
  }
}

export default function ResultDashboard({ result, onGoHome }) {
  const [viewMode, setViewMode] = useState('summary') // 'summary' | 'details'
  const [verdictExpanded, setVerdictExpanded] = useState(false)
  const [expandedWarning, setExpandedWarning] = useState(null)
  const [animScore, setAnimScore] = useState(0)

  useEffect(() => {
    setViewMode('summary')
    setVerdictExpanded(false)
    setExpandedWarning(null)
    const target = result?.fusion?.pts ?? 0
    setAnimScore(0)
    const timer = setTimeout(() => setAnimScore(target), 80)
    return () => clearTimeout(timer)
  }, [result])

  if (!result) {
    return (
      <div className="card anim-enter" style={{ textAlign: 'center', padding: 36 }}>
        <HelpCircle size={38} color="#7ea898" style={{ marginBottom: 8 }} />
        <h3 style={{ fontSize: '1rem', color: '#112e24' }}>No Scan Selected Yet</h3>
        <p style={{ fontSize: '0.78rem', color: '#5b7269', marginTop: 4 }}>
          Tap Scan Label on Home or test any preset product to see the animated Trust Score &amp; XAI explanation.
        </p>
      </div>
    )
  }

  const { product, review_analysis, ingredient_analysis, fusion } = result
  const meta = getToneMeta(fusion.recommendation, fusion.pts)
  const domains = computeSafetyDomains(ingredient_analysis, fusion)
  const scoreXai = fusion.score_xai || null
  const ingCauses = scoreXai?.ingredient_causes || []
  const maxIngImpact = Math.max(1, ...ingCauses.map((c) => Math.abs(c.pts_impact)))
  const maxShap = Math.max(0.05, ...(review_analysis.shap_summary || []).map((s) => Math.abs(s.mean_shap)))

  // SVG Ring math
  const radius = 62
  const circumference = 2 * Math.PI * radius
  const dashOffset =
    fusion.pts !== null && fusion.pts !== undefined
      ? circumference * (1 - Math.max(0, Math.min(100, animScore)) / 100)
      : circumference * 0.25

  // Tier histogram for Detail Insights "Ingredient Highlights"
  const matchedList = ingredient_analysis?.matched_ingredients || []
  const totalM = Math.max(1, matchedList.length)
  const tier0Count = matchedList.filter((m) => m.risk_value === 0.0).length
  const tier3Count = matchedList.filter((m) => m.risk_value > 0.0 && m.risk_value < 0.7).length
  const tier7Count = matchedList.filter((m) => m.risk_value >= 0.7 && m.risk_value < 1.0).length
  const tier10Count = matchedList.filter((m) => m.risk_value >= 1.0).length
  const chartBars = [
    { label: 'Safe 0.0', pct: Math.round((tier0Count / totalM) * 100), color: '#3da97c' },
    { label: 'Attn 0.3', pct: Math.round((tier3Count / totalM) * 100), color: '#ecc066' },
    { label: 'Risk 0.7', pct: Math.round((tier7Count / totalM) * 100), color: '#e26d5a' },
    { label: 'Ban 1.0', pct: Math.round((tier10Count / totalM) * 100), color: '#dc2626' },
  ]

  // =========================================================================
  // VIEW 2: DETAIL INSIGHTS (Screenshots 2, 6, 7, 8, 9)
  // =========================================================================
  if (viewMode === 'details') {
    return (
      <div className="anim-enter">
        {/* Top Nav Row */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button type="button" className="header-pill-btn" onClick={() => setViewMode('summary')}>
              <ChevronLeft size={19} />
            </button>
            <h2 style={{ fontSize: '1.12rem', fontWeight: 800, color: '#112e24' }}>Detail Insights</h2>
          </div>
          {onGoHome && (
            <button type="button" className="header-pill-btn" onClick={onGoHome}>
              <Home size={18} />
            </button>
          )}
        </div>

        {/* Ingredient Highlights Vertical Bar Chart (Screenshot 6) */}
        {fusion.recommendation !== 'INCOMPLETE' && (
          <div className="card anim-enter stagger-1">
            <div className="card-title">
              <FlaskConical size={18} color="#3da97c" />
              <span>Ingredient Highlights</span>
            </div>
            <div className="vbar-chart">
              {chartBars.map((b) => (
                <div key={b.label} className="vbar-col">
                  <div style={{ fontSize: '0.64rem', fontWeight: 700, color: '#4c665d', marginBottom: 4 }}>
                    {b.pct}%
                  </div>
                  <div
                    className="vbar-rect"
                    style={{
                      height: `${Math.max(8, b.pct)}%`,
                      background: b.color,
                    }}
                  />
                </div>
              ))}
            </div>
            <div className="vbar-labels">
              {chartBars.map((b) => (
                <span key={b.label}>{b.label}</span>
              ))}
            </div>
          </div>
        )}

        {/* Health & Risk Analysis (Screenshot 6) */}
        <div className="card anim-enter stagger-2">
          <div className="card-title">
            <ShieldCheck size={18} color="#3da97c" />
            <span>Health &amp; Risk Analysis</span>
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 10,
              background: '#f6fbf9',
              padding: 12,
              borderRadius: 16,
              marginTop: 8,
            }}
          >
            <div style={{ textAlign: 'center' }}>
              <span className={`badge ${domains.allergens.cls}`} style={{ width: '100%', padding: '7px 10px' }}>
                {domains.allergens.text}
              </span>
              <div style={{ fontSize: '0.73rem', fontWeight: 700, marginTop: 6, color: '#112e24' }}>Allergens</div>
            </div>
            <div style={{ textAlign: 'center' }}>
              <span className={`badge ${domains.hormones.cls}`} style={{ width: '100%', padding: '7px 10px' }}>
                {domains.hormones.text}
              </span>
              <div style={{ fontSize: '0.73rem', fontWeight: 700, marginTop: 6, color: '#112e24' }}>Hormones</div>
            </div>
          </div>
        </div>

        {/* Specific Safety Cards (Screenshot 9) */}
        <div className="card anim-enter stagger-2">
          <div className="card-title">
            <Flower2 size={18} color="#1d5c48" />
            <span>Allergen Check</span>
          </div>
          <span className={`badge ${domains.allergens.cls}`} style={{ width: '100%', padding: '10px', marginTop: 6, fontSize: '0.78rem' }}>
            {domains.allergens.text}
          </span>
        </div>

        <div className="card anim-enter stagger-3">
          <div className="card-title">
            <Droplets size={18} color="#1d5c48" />
            <span>Irritants &amp; Sensitivity</span>
          </div>
          <span className={`badge ${domains.irritants.cls}`} style={{ width: '100%', padding: '10px', marginTop: 6, fontSize: '0.78rem' }}>
            {domains.irritants.text}
          </span>
        </div>

        <div className="card anim-enter stagger-3">
          <div className="card-title">
            <UserCheck size={18} color="#1d5c48" />
            <span>Pregnancy &amp; Nursing Guidance</span>
          </div>
          <span className={`badge ${domains.pregnancy.cls}`} style={{ width: '100%', padding: '10px', marginTop: 6, fontSize: '0.78rem' }}>
            {domains.pregnancy.text}
          </span>
        </div>

        {/* Global Legal Check (Screenshot 7) */}
        <div className="card anim-enter stagger-3">
          <div className="card-title" style={{ marginBottom: 10 }}>
            <Globe size={18} color="#1d5c48" />
            <span>Global Legal Check</span>
          </div>
          <div className={`legal-row-bar ${domains.euLegal.cls}`}>
            <span>European Union (EC 1223/2009)</span>
            <span>{domains.euLegal.label}</span>
          </div>
          <div className={`legal-row-bar ${domains.usLegal.cls}`}>
            <span>United States (FDA / CIR)</span>
            <span>{domains.usLegal.label}</span>
          </div>
          <div className={`legal-row-bar ${fusion.mercury_alert ? 'legal-danger' : 'legal-safe'}`}>
            <span>Mercury Watchlist (85 Alerts)</span>
            <span>{fusion.mercury_alert ? 'FLAGGED' : 'Clear'}</span>
          </div>
        </div>

        {/* Warnings & Interactions + Unified XAI Score Cause Attribution (Screenshot 2) */}
        <div className="card anim-enter stagger-4">
          <div className="card-title" style={{ marginBottom: 8 }}>
            <AlertTriangle size={18} color="#d97706" />
            <span>Warnings &amp; XAI Cause Attribution</span>
          </div>
          {scoreXai && (
            <div className="alert-box alert-info" style={{ marginBottom: 10 }}>
              <div style={{ fontSize: '0.75rem', lineHeight: 1.45 }}>{scoreXai.summary}</div>
            </div>
          )}
          {ingCauses.length === 0 ? (
            <div style={{ marginBottom: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem', marginBottom: 3 }}>
                <span style={{ fontWeight: 700, color: '#164a39' }}>All {scoreXai?.safe_ingredient_count || 0} Tier 0.0 Ingredients Clean</span>
                <span style={{ fontWeight: 800, color: '#3da97c' }}>0.00 penalty</span>
              </div>
              <div className="shap-track">
                <div className="shap-pos" style={{ width: '100%' }} />
              </div>
            </div>
          ) : (
            ingCauses.map((c, idx) => {
              const barPct = Math.min(100, Math.max(10, (Math.abs(c.pts_impact) / maxIngImpact) * 100))
              const isOpen = expandedWarning === idx
              return (
                <div
                  key={idx}
                  className={`warning-pill-bar ${c.risk_value >= 0.7 ? 'severity-high' : ''}`}
                  onClick={() => setExpandedWarning(isOpen ? null : idx)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.76rem', fontWeight: 700 }}>
                    <span>&#9888; {c.name}</span>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      {c.pts_impact.toFixed(2)} pts {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    </span>
                  </div>
                  <div style={{ marginTop: 5, height: 5, background: 'rgba(255,255,255,0.28)', borderRadius: 99 }}>
                    <div style={{ width: `${barPct}%`, height: '100%', background: '#ffffff', borderRadius: 99 }} />
                  </div>
                  {isOpen && (
                    <div style={{ fontSize: '0.69rem', marginTop: 6, background: 'rgba(0,0,0,0.12)', padding: '6px 8px', borderRadius: 8 }}>
                      <strong>Tier {c.risk_value} ({c.category}):</strong> {c.detail} &bull; {c.source_reference}
                    </div>
                  )}
                </div>
              )
            })
          )}
        </div>

        {/* SHAP Review Explainability (XAI) when reviews exist */}
        {review_analysis.review_count > 0 && (
          <div className="card anim-enter stagger-4">
            <div className="card-title">
              <Cpu size={16} color="#1d5c48" />
              <span>SHAP Review Explainability (XAI)</span>
            </div>
            <p className="card-desc">NLP Engine: {review_analysis.bert_backend}</p>
            {(review_analysis.shap_summary || []).map((item) => {
              const pct = Math.min(100, (Math.abs(item.mean_shap) / maxShap) * 100)
              const isPos = item.mean_shap >= 0
              return (
                <div key={item.feature} style={{ marginBottom: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.73rem', marginBottom: 2 }}>
                    <span style={{ fontWeight: 600 }}>{item.feature}</span>
                    <span style={{ fontWeight: 700, color: isPos ? '#166534' : '#dc2626' }}>
                      {item.mean_shap >= 0 ? '+' : ''}{item.mean_shap.toFixed(3)}
                    </span>
                  </div>
                  <div className="shap-track">
                    <div className={isPos ? 'shap-pos' : 'shap-neg'} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* Final Advice Card (Screenshot 8) */}
        <div className="card anim-enter stagger-4">
          <h3 style={{ fontSize: '0.96rem', fontWeight: 800, color: '#112e24', marginBottom: 10 }}>
            Final <strong>Advice</strong>
          </h3>
          <div
            style={{
              background: '#edf5f1',
              borderRadius: 16,
              padding: 14,
              display: 'flex',
              gap: 12,
              alignItems: 'flex-start',
              marginBottom: 10,
            }}
          >
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: '50%',
                background: '#d8b768',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Award size={20} />
            </div>
            <div>
              <div style={{ fontSize: '0.88rem', fontWeight: 800, color: '#112e24', marginBottom: 4 }}>
                {fusion.recommendation === 'Safe to Buy'
                  ? 'Safe for Regular Use'
                  : fusion.recommendation === 'Buy with Caution'
                  ? 'Use with Moderation'
                  : fusion.recommendation === 'Not Recommended'
                  ? 'Not Recommended / Avoid Use'
                  : 'Incomplete Evidence'}
              </div>
              <div style={{ fontSize: '0.75rem', color: '#4c665d', lineHeight: 1.45 }}>
                {scoreXai?.summary}
              </div>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <div style={{ background: '#d8b768', color: '#fff', borderRadius: 12, padding: '8px 10px', fontSize: '0.7rem', fontWeight: 700, textAlign: 'center' }}>
              Patch test recommended
            </div>
            <div style={{ background: '#1d5c48', color: '#fff', borderRadius: 12, padding: '8px 10px', fontSize: '0.7rem', fontWeight: 700, textAlign: 'center' }}>
              {review_analysis.review_count === 0 ? '100% Ingredient Mode' : '30/70 Review + INCI Fusion'}
            </div>
          </div>
        </div>

        {/* Full Verified Ingredient Table */}
        <div className="card">
          <div className="card-title">
            <FlaskConical size={16} color="#1d5c48" />
            <span>Full Ingredient Verification ({ingredient_analysis.matched_count}/{ingredient_analysis.total_tokens})</span>
          </div>
          <table className="data-table">
            <thead>
              <tr>
                <th>Ingredient</th>
                <th>Risk</th>
                <th>Source</th>
              </tr>
            </thead>
            <tbody>
              {[...ingredient_analysis.matched_ingredients, ...ingredient_analysis.unknown_ingredients].map((ing, i) => {
                const rl = getRiskLabel(ing.risk_value)
                return (
                  <tr key={i}>
                    <td><strong>{ing.name}</strong></td>
                    <td><span className={`badge ${rl.cls}`}>{rl.text}</span></td>
                    <td style={{ fontSize: '0.67rem', color: '#5b7269' }}>{ing.source_reference}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    )
  }

  // =========================================================================
  // VIEW 1: ANALYSIS RESULT OVERVIEW (Screenshots 1 & 5)
  // =========================================================================
  return (
    <div className="anim-enter">
      {/* Top Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {onGoHome && (
            <button type="button" className="header-pill-btn" onClick={onGoHome}>
              <ChevronLeft size={19} />
            </button>
          )}
          <h2 style={{ fontSize: '1.12rem', fontWeight: 800, color: '#112e24' }}>Analysis Result</h2>
        </div>
        {onGoHome && (
          <button type="button" className="header-pill-btn" onClick={onGoHome}>
            <Home size={18} />
          </button>
        )}
      </div>

      <div style={{ textAlign: 'center', fontSize: '0.95rem', fontWeight: 800, color: '#112e24', marginBottom: 10 }}>
        {product.name} {product.brand && product.brand !== 'Unknown' ? `• ${product.brand}` : ''}
      </div>

      {/* Mercury Watchlist Alert Banner */}
      {fusion.mercury_alert && (
        <div
          className="alert-box alert-danger anim-enter"
          style={{ border: '2px solid #dc2626', background: '#fef2f2', marginBottom: 12, alignItems: 'center' }}
        >
          {fusion.mercury_alert.image_url ? (
            <img
              src={fusion.mercury_alert.image_url}
              alt={fusion.mercury_alert.matched_name}
              style={{ width: 54, height: 54, objectFit: 'contain', borderRadius: 10, background: '#fff', flexShrink: 0 }}
            />
          ) : (
            <ShieldAlert size={22} color="#dc2626" style={{ flexShrink: 0 }} />
          )}
          <div>
            <div style={{ fontWeight: 800, color: '#991b1b', fontSize: '0.84rem' }}>
              MERCURY ALERT: {fusion.mercury_alert.matched_name}
            </div>
            <div style={{ fontSize: '0.72rem', color: '#7f1d1d', marginTop: 2 }}>
              {fusion.mercury_alert.risk_note} ({fusion.mercury_alert.source_reference})
            </div>
          </div>
        </div>
      )}

      {/* Overall Result Glass Card with Animated SVG Ring (Screenshot 5) */}
      <div className="overall-result-card anim-enter stagger-1">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <span style={{ fontSize: '0.84rem', fontWeight: 800, color: '#112e24' }}>Overall Result</span>
          <span
            style={{
              background: '#ffffff',
              border: '1px solid #d5e5df',
              borderRadius: 999,
              padding: '3px 10px',
              fontSize: '0.69rem',
              fontWeight: 700,
              color: '#1d5c48',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
            }}
          >
            <ShieldCheck size={13} /> AI Checked
          </span>
        </div>

        <div className="gauge-svg-wrap">
          <svg width="152" height="152" style={{ position: 'absolute', transform: 'rotate(-90deg)' }}>
            <circle cx="76" cy="76" r={radius} fill="none" stroke="#e5eee9" strokeWidth="13" />
            <circle
              cx="76"
              cy="76"
              r={radius}
              fill="none"
              stroke={meta.stroke}
              strokeWidth="13"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              style={{ transition: 'stroke-dashoffset 0.9s cubic-bezier(0.22, 1, 0.36, 1)' }}
            />
          </svg>
          <div className="gauge-svg-center">
            <span className="gauge-score-big">{fusion.pts !== null ? Math.round(fusion.pts) : 'N/A'}</span>
            <span className="gauge-sub">/100</span>
          </div>
        </div>

        <div>
          <span className={`badge ${meta.badgeCls}`} style={{ fontSize: '0.84rem', padding: '7px 22px' }}>
            {fusion.recommendation}
          </span>
        </div>
        <div style={{ fontSize: '0.73rem', fontWeight: 700, color: '#4c665d', marginTop: 8 }}>
          {meta.band}
        </div>
        <div style={{ fontSize: '0.68rem', color: '#6b8078', marginTop: 4 }}>
          {fusion.recommendation === 'INCOMPLETE'
            ? 'Not Recommended for final purchase without >=60% verified ingredients.'
            : review_analysis.review_count === 0
            ? '100% Ingredient-Only Mode (No reviews provided — 30/70 skipped)'
            : `Fusion Weights: ${(fusion.review_weight * 100).toFixed(0)}% Review / ${(fusion.ingredient_weight * 100).toFixed(0)}% Ingredient`}
        </div>
      </div>

      {/* Verdict Summary Cream Card (Screenshots 1 & 5) */}
      <div
        className={`verdict-card anim-enter stagger-2 ${
          meta.tone === 'safe' ? 'verdict-safe' : meta.tone === 'danger' ? 'verdict-danger' : ''
        }`}
      >
        <div className="verdict-icon-box">
          <ScrollText size={24} />
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
            <span style={{ fontSize: '0.94rem', fontWeight: 800, color: '#112e24' }}>Verdict</span>
            <span className={`badge ${meta.badgeCls}`} style={{ fontSize: '0.64rem' }}>{meta.pill}</span>
          </div>
          <div style={{ fontSize: '0.76rem', color: '#334e44', lineHeight: 1.42 }}>
            {verdictExpanded || !scoreXai?.summary || scoreXai.summary.length <= 115
              ? scoreXai?.summary
              : `${scoreXai.summary.slice(0, 112)}...`}
          </div>
          {scoreXai?.summary && scoreXai.summary.length > 115 && (
            <button
              type="button"
              onClick={() => setVerdictExpanded((v) => !v)}
              style={{
                background: 'none',
                border: 'none',
                color: '#1d5c48',
                fontSize: '0.74rem',
                fontWeight: 700,
                marginTop: 5,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 3,
              }}
            >
              <span>{verdictExpanded ? 'Show less' : 'View more'}</span>
              {verdictExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
          )}
        </div>
      </div>

      {/* 6-Tile Quick Results Grid (Screenshot 1) */}
      <h3 style={{ fontSize: '0.96rem', fontWeight: 800, color: '#112e24', marginBottom: 10 }}>Quick Results</h3>
      <div className="quick-results-grid anim-enter stagger-3">
        <div className="quick-tile">
          <ShieldCheck size={22} color="#1d5c48" />
          <div className="quick-tile-label">Overall</div>
          <span className={`badge ${domains.overall.badgeCls}`} style={{ fontSize: '0.61rem', padding: '3px 8px' }}>
            {domains.overall.pill}
          </span>
        </div>
        <div className="quick-tile">
          <AlertTriangle size={22} color="#d99b26" />
          <div className="quick-tile-label">Allergens</div>
          <span className={`badge ${domains.allergens.cls}`} style={{ fontSize: '0.61rem', padding: '3px 8px' }}>
            {domains.allergens.text}
          </span>
        </div>
        <div className="quick-tile">
          <Droplets size={22} color="#9f5f65" />
          <div className="quick-tile-label">Irritants</div>
          <span className={`badge ${domains.irritants.cls}`} style={{ fontSize: '0.61rem', padding: '3px 8px' }}>
            {domains.irritants.text}
          </span>
        </div>
        <div className="quick-tile">
          <UserCheck size={22} color="#7c5295" />
          <div className="quick-tile-label">Pregnancy</div>
          <span className={`badge ${domains.pregnancy.cls}`} style={{ fontSize: '0.61rem', padding: '3px 8px' }}>
            {domains.pregnancy.text}
          </span>
        </div>
        <div className="quick-tile">
          <Baby size={22} color="#a47a3f" />
          <div className="quick-tile-label">Baby Safe</div>
          <span className={`badge ${domains.babySafe.cls}`} style={{ fontSize: '0.61rem', padding: '3px 8px' }}>
            {domains.babySafe.text}
          </span>
        </div>
        <div className="quick-tile">
          <CalendarClock size={22} color="#4c665d" />
          <div className="quick-tile-label">Daily Use</div>
          <span className={`badge ${domains.dailyUse.cls}`} style={{ fontSize: '0.61rem', padding: '3px 8px' }}>
            {domains.dailyUse.text}
          </span>
        </div>
      </div>

      {/* Personalized Insights / XAI Row -> Opens Detail Insights (Screenshot 1) */}
      <button
        type="button"
        className="card anim-enter stagger-4"
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          cursor: 'pointer',
          textAlign: 'left',
          padding: '13px 15px',
        }}
        onClick={() => setViewMode('details')}
      >
        <div
          style={{
            width: 44,
            height: 44,
            borderRadius: 14,
            background: '#edf5f1',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#1d5c48',
            flexShrink: 0,
          }}
        >
          <Sparkles size={20} />
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: '0.9rem', fontWeight: 800, color: '#112e24' }}>
            XAI Score &amp; Safety Insights
          </div>
          <div style={{ fontSize: '0.73rem', color: '#5b7269' }}>
            {ingredient_analysis.matched_count}/{ingredient_analysis.total_tokens} KB verified &bull; {ingCauses.length} deduction drivers
          </div>
        </div>
        <ChevronRight size={18} color="#6b8078" />
      </button>

      {/* Big Dark Emerald Pill CTA Button (Screenshot 1) */}
      <button
        type="button"
        className="btn btn-primary btn-pill-cta anim-enter stagger-4"
        style={{ width: '100%', marginBottom: 10 }}
        onClick={() => setViewMode('details')}
      >
        View Full Report
      </button>
    </div>
  )
}
