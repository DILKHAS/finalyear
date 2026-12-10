import React, { useState, useEffect } from 'react'
import { ShieldAlert, Search, ChevronLeft, AlertTriangle, ShieldCheck } from 'lucide-react'
import { apiUrl } from '../api.js'

export default function MercuryAlertsView({ onBack, onTestProduct }) {
  const [alerts, setAlerts] = useState([])
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)

  const fetchAlerts = async (search = '') => {
    setLoading(true)
    try {
      const res = await fetch(apiUrl(`/api/mercury-alerts?q=${encodeURIComponent(search)}`))
      const data = await res.json()
      if (data.success) setAlerts(data.alerts || [])
    } catch {
      // ignore network error
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchAlerts('')
  }, [])

  return (
    <div>
      {/* Top Bar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        <button
          type="button"
          onClick={onBack}
          style={{
            width: 34,
            height: 34,
            borderRadius: 10,
            border: '1px solid #cbd5e1',
            background: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
        >
          <ChevronLeft size={18} color="#0f5132" />
        </button>
        <div>
          <h2 style={{ fontSize: '1.05rem', fontWeight: 800, color: '#14532d', margin: 0 }}>
            Mercury Alerts
          </h2>
          <div style={{ fontSize: '0.68rem', color: '#64748b' }}>
            Verified Laboratory &amp; Regulatory Watchlist
          </div>
        </div>
      </div>

      {/* Verified Mercury Reports Banner (matching reference UI) */}
      <div
        className="card"
        style={{
          background: 'linear-gradient(135deg, #ecfdf5 0%, #f0fdfa 100%)',
          border: '1px solid #a7f3d0',
          display: 'flex',
          alignItems: 'flex-start',
          gap: 10,
          marginBottom: 12,
        }}
      >
        <ShieldCheck size={22} color="#15803d" style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#14532d' }}>
            Verified mercury reports
          </div>
          <div style={{ fontSize: '0.72rem', color: '#334155', marginTop: 2 }}>
            Reported by health authorities and accredited laboratories. Scanning any of these products triggers a Critical Hazard Override.
          </div>
        </div>
      </div>

      {/* Search Box */}
      <div style={{ position: 'relative', marginBottom: 8 }}>
        <Search
          size={16}
          color="#64748b"
          style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }}
        />
        <input
          className="input-field"
          style={{ paddingLeft: 36, marginBottom: 0, borderRadius: 12 }}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            fetchAlerts(e.target.value)
          }}
          placeholder="Search product or brand (e.g. Goree, KIM, Faiza)"
        />
      </div>

      <div style={{ fontSize: '0.68rem', color: '#64748b', fontStyle: 'italic', marginBottom: 12 }}>
        Reports apply to tested samples; packaging may change.
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <h3 style={{ fontSize: '0.92rem', fontWeight: 700, color: '#14532d' }}>
          Reported products ({alerts.length})
        </h3>
      </div>

      {loading ? (
        <div className="card" style={{ textAlign: 'center', color: '#64748b', fontSize: '0.8rem' }}>
          Loading Mercury Watchlist...
        </div>
      ) : alerts.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', color: '#64748b', fontSize: '0.8rem' }}>
          No mercury alert products matching "{query}".
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          {alerts.map((item) => (
            <div
              key={item.id}
              className="card"
              style={{
                padding: 12,
                marginBottom: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                textAlign: 'center',
                gap: 7,
                border: '1px solid #fed7aa',
              }}
            >
              <div
                style={{
                  width: '100%',
                  height: 92,
                  borderRadius: 10,
                  background: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                }}
              >
                {item.image_url ? (
                  <img
                    src={item.image_url}
                    alt={item.name}
                    loading="lazy"
                    style={{ maxWidth: '100%', maxHeight: '88px', objectFit: 'contain' }}
                  />
                ) : (
                  <ShieldAlert size={28} color="#c2410c" />
                )}
              </div>
              <span
                style={{
                  background: '#ffedd5',
                  color: '#9a3412',
                  fontSize: '0.62rem',
                  fontWeight: 800,
                  padding: '3px 8px',
                  borderRadius: 999,
                  letterSpacing: '0.03em',
                }}
              >
                MERCURY ALERT
              </span>
              <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#0f172a', lineHeight: 1.25 }}>
                {item.name}
              </div>
              <div style={{ fontSize: '0.66rem', color: '#64748b' }}>{item.brand}</div>
              {onTestProduct && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ width: '100%', padding: '5px 8px', fontSize: '0.68rem', marginTop: 'auto' }}
                  onClick={() => onTestProduct(item)}
                >
                  <AlertTriangle size={12} />
                  <span>Check Alert</span>
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
