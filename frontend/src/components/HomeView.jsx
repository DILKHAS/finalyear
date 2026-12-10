import React, { useState, useEffect } from 'react'
import { apiUrl } from '../api.js'
import {
  Scan,
  Upload,
  FileText,
  ChevronRight,
  ShieldCheck,
  ShieldAlert,
  Bell,
  Link2,
  Sparkles,
  FlaskConical,
} from 'lucide-react'

function SerumBottleIllustration() {
  return (
    <svg
      width="112"
      height="130"
      viewBox="0 0 120 140"
      fill="none"
      className="hero-bottle-float"
      aria-hidden="true"
    >
      {/* Soft Halo */}
      <circle cx="62" cy="76" r="46" fill="#FFFFFF" fillOpacity="0.6" />
      {/* Botanical Leaves */}
      <path d="M22 102 C10 88, 12 72, 26 68 C32 82, 30 96, 22 102Z" fill="#5DBB87" />
      <path d="M98 102 C110 86, 108 68, 94 64 C88 80, 90 96, 98 102Z" fill="#3D9C6F" />
      <path d="M88 112 C104 106, 110 94, 102 84 C90 90, 84 102, 88 112Z" fill="#7CD4A0" />
      {/* Dropper Cap */}
      <rect x="52" y="10" width="16" height="24" rx="8" fill="#FFFFFF" />
      <rect x="44" y="30" width="32" height="12" rx="4" fill="#F1F5F9" />
      <rect x="47" y="42" width="26" height="8" rx="2" fill="#D1FAE5" />
      {/* Serum Bottle */}
      <rect x="34" y="49" width="52" height="72" rx="12" fill="url(#bottleGrad)" />
      <rect x="39" y="60" width="42" height="52" rx="6" fill="#FFFFFF" />
      {/* Label Text */}
      <text x="44" y="72" fill="#164A39" fontSize="7" fontWeight="800" fontFamily="Inter, sans-serif">
        Ingredients
      </text>
      <rect x="44" y="77" width="30" height="2.5" rx="1.2" fill="#64748B" />
      <rect x="44" y="82" width="24" height="2.5" rx="1.2" fill="#94A3B8" />
      <rect x="44" y="87" width="28" height="2.5" rx="1.2" fill="#94A3B8" />
      <rect x="44" y="92" width="20" height="2.5" rx="1.2" fill="#94A3B8" />
      <rect x="44" y="101" width="18" height="2" rx="1" fill="#3DA97C" />
      <defs>
        <linearGradient id="bottleGrad" x1="34" y1="49" x2="86" y2="121" gradientUnits="userSpaceOnUse">
          <stop stopColor="#2F8F6B" />
          <stop offset="1" stopColor="#134232" />
        </linearGradient>
      </defs>
    </svg>
  )
}

export default function HomeView({
  token,
  user,
  onOpenScan,
  onQuickRunPreset,
  onOpenHistory,
  onOpenMercuryAlerts,
}) {
  const [presets, setPresets] = useState([])
  const [recent, setRecent] = useState([])
  const [mercuryCount, setMercuryCount] = useState(85)

  useEffect(() => {
    fetch(apiUrl('/api/presets'))
      .then((r) => r.json())
      .then((d) => {
        if (d.success && d.presets) setPresets(d.presets)
      })
      .catch(() => {})

    fetch(apiUrl('/api/mercury-alerts'))
      .then((r) => r.json())
      .then((d) => {
        if (d.success && typeof d.count === 'number') setMercuryCount(d.count)
      })
      .catch(() => {})

    if (token) {
      fetch(apiUrl('/api/history?limit=4'), {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then((r) => r.json())
        .then((d) => {
          if (d.success && d.history) setRecent(d.history)
        })
        .catch(() => {})
    }
  }, [token])

  const firstName = user?.full_name ? user.full_name.split(' ')[0] : 'there'

  return (
    <div className="anim-enter">
      {/* Top Greeting & Animated Bell Alert Row (Screenshot 11) */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
        <div style={{ fontSize: '0.88rem', fontWeight: 700, color: '#1d5c48' }}>
          Hi {firstName}! 👋
        </div>
        <button
          type="button"
          className="bell-btn"
          onClick={onOpenMercuryAlerts}
          title="Open Mercury Alerts Watchlist"
        >
          <Bell size={18} />
          <span className="bell-badge">{mercuryCount}</span>
        </button>
      </div>

      {/* Hero Split Banner */}
      <div className="home-hero-wrap">
        <div>
          <h1
            style={{
              fontSize: '1.65rem',
              fontWeight: 900,
              color: '#112e24',
              lineHeight: 1.12,
              letterSpacing: '-0.5px',
              marginBottom: 8,
            }}
          >
            Know What&apos;s
            <br />
            Inside.
          </h1>
          <p style={{ fontSize: '0.8rem', color: '#2b4d41', lineHeight: 1.4 }}>
            <strong>Choose Smarter.</strong> Scan ingredients
            <br />
            &amp; reviews to check product safety.
          </p>
        </div>
        <SerumBottleIllustration />
      </div>

      {/* Primary Dark Emerald CTA Card: Scan Label */}
      <button
        type="button"
        className="cta-scan-card anim-enter stagger-1"
        onClick={() => onOpenScan('camera')}
      >
        <div className="cta-icon-circle">
          <Scan size={24} color="#FFFFFF" />
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: '1.05rem', fontWeight: 800, marginBottom: 2 }}>Scan Label</div>
          <div style={{ fontSize: '0.74rem', color: '#d1fae5' }}>
            Scan ingredients now to check product safety.
          </div>
        </div>
        <div className="cta-arrow-circle">
          <ChevronRight size={20} strokeWidth={2.6} />
        </div>
      </button>

      {/* Two Action Tiles: Upload Photo & Paste Ingredients */}
      <div className="action-tile-grid anim-enter stagger-2">
        <button
          type="button"
          className="action-tile-card"
          onClick={() => onOpenScan('upload')}
        >
          <div className="action-tile-circle">
            <Upload size={21} />
          </div>
          <div style={{ fontSize: '0.9rem', fontWeight: 800, color: '#112e24' }}>Upload Photo</div>
          <div style={{ fontSize: '0.7rem', color: '#5b7269', lineHeight: 1.35 }}>
            Upload an image of the ingredients list
          </div>
        </button>

        <button
          type="button"
          className="action-tile-card"
          onClick={() => onOpenScan('paste')}
        >
          <div className="action-tile-circle">
            <FileText size={21} />
          </div>
          <div style={{ fontSize: '0.9rem', fontWeight: 800, color: '#112e24' }}>Paste Ingredients</div>
          <div style={{ fontSize: '0.7rem', color: '#5b7269', lineHeight: 1.35 }}>
            Paste or type the ingredients to analyze
          </div>
        </button>
      </div>

      {/* Soft Feature Row + Product Link & Mercury Watchlist Shortcuts */}
      <div
        className="card anim-enter stagger-3"
        style={{
          background: '#edf3f1',
          border: 'none',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: '13px 15px',
        }}
      >
        <div
          style={{
            width: 44,
            height: 44,
            borderRadius: '50%',
            background: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            color: '#1d5c48',
          }}
        >
          <ShieldCheck size={22} />
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: '0.84rem', fontWeight: 800, color: '#112e24' }}>
            Your Safety. Our Priority.
          </div>
          <div style={{ fontSize: '0.71rem', color: '#4c665d' }}>
            38,023 CosIng + Food entries &amp; {mercuryCount} Mercury Alerts.
          </div>
        </div>
        <FlaskConical size={22} color="#3da97c" style={{ flexShrink: 0, opacity: 0.75 }} />
      </div>

      {/* Quick Shortcuts for Link & Mercury Watchlist */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 16 }} className="anim-enter stagger-3">
        <button
          type="button"
          className="btn btn-secondary"
          style={{ fontSize: '0.76rem', padding: '10px 8px' }}
          onClick={() => onOpenScan('url')}
        >
          <Link2 size={15} color="#1d5c48" />
          <span>Scan Product Link</span>
        </button>
        <button
          type="button"
          className="btn"
          style={{
            background: '#fff7ed',
            color: '#9a3412',
            border: '1px solid #fdba74',
            fontSize: '0.76rem',
            padding: '10px 8px',
          }}
          onClick={onOpenMercuryAlerts}
        >
          <ShieldAlert size={15} />
          <span>Mercury Alerts ({mercuryCount})</span>
        </button>
      </div>

      {/* Quick Test Products */}
      <div
        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}
        className="anim-enter stagger-4"
      >
        <h3 style={{ fontSize: '0.9rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6, color: '#112e24' }}>
          <Sparkles size={15} color="#2f8f6b" />
          <span>Quick Test Products</span>
        </h3>
        <span style={{ fontSize: '0.68rem', color: '#5b7269' }}>Tap to analyze</span>
      </div>

      <div className="preset-grid anim-enter stagger-4" style={{ marginBottom: 18 }}>
        {presets.map((p) => (
          <button
            key={p.id}
            type="button"
            className="preset-card"
            onClick={() => onQuickRunPreset(p)}
          >
            <div style={{ fontSize: '0.79rem', fontWeight: 700, color: '#112e24', lineHeight: 1.25 }}>
              {p.name}
            </div>
            <div style={{ fontSize: '0.68rem', color: '#5b7269' }}>
              {p.brand} &bull; {p.reviews.length} reviews
            </div>
            <span className="badge badge-safe" style={{ alignSelf: 'flex-start', marginTop: 'auto', fontSize: '0.64rem' }}>
              {p.badge}
            </span>
          </button>
        ))}
      </div>

      {/* Recent Scans */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <h3 style={{ fontSize: '0.9rem', fontWeight: 800, color: '#112e24' }}>Recent Scans</h3>
        <button
          type="button"
          onClick={onOpenHistory}
          style={{
            background: 'none',
            border: 'none',
            color: '#1d5c48',
            fontSize: '0.74rem',
            fontWeight: 700,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: 2,
          }}
        >
          <span>View All</span>
          <ChevronRight size={14} />
        </button>
      </div>

      {recent.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', color: '#5b7269', fontSize: '0.76rem' }}>
          <ShieldCheck size={24} color="#7ea898" style={{ marginBottom: 4 }} />
          <div>No saved scans yet. Tap a test product or Scan Label!</div>
        </div>
      ) : (
        recent.map((r) => (
          <div
            key={r.analysis_id}
            className="card"
            style={{ padding: '11px 14px', marginBottom: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
          >
            <div>
              <div style={{ fontSize: '0.81rem', fontWeight: 700, color: '#112e24' }}>{r.product_name}</div>
              <div style={{ fontSize: '0.68rem', color: '#5b7269' }}>
                RTS: {r.review_score ?? 'N/A'} &bull; ISS: {r.ingredient_score ?? 'INCOMPLETE'}
              </div>
            </div>
            <span
              className={`badge ${
                r.recommendation === 'Safe to Buy'
                  ? 'badge-safe'
                  : r.recommendation === 'Buy with Caution'
                  ? 'badge-low-risk'
                  : r.recommendation === 'Not Recommended'
                  ? 'badge-danger'
                  : 'badge-incomplete'
              }`}
            >
              {r.product_trust_score !== null ? `${r.product_trust_score}` : 'INCOMPLETE'}
            </span>
          </div>
        ))
      )}
    </div>
  )
}
