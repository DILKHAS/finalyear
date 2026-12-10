import React, { useState, useEffect } from 'react'
import { History } from 'lucide-react'
import { apiUrl } from '../api.js'

export default function HistoryView({ token, isAdmin }) {
  const [rows, setRows] = useState([])

  useEffect(() => {
    if (!token) return
    fetch(apiUrl('/api/history'), {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setRows(d.history || [])
      })
      .catch(() => {})
  }, [token])

  return (
    <div>
      <div className="card">
        <div className="card-title">
          <History size={16} color="#059669" />
          <span>{isAdmin ? 'All Users SQL Audit Log' : 'My Scan History'}</span>
        </div>
        <p className="card-desc">
          {isAdmin
            ? 'Platform-wide AnalysisResult records stored in the 6-table relational database.'
            : 'Your saved product analyses from SQLite / PostgreSQL.'}
        </p>

        {rows.length === 0 ? (
          <p style={{ color: '#64748b', fontSize: '0.8rem' }}>No saved analyses yet.</p>
        ) : (
          rows.map((r) => (
            <div
              key={r.analysis_id}
              style={{
                borderBottom: '1px solid #f1f5f9',
                padding: '10px 0',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <div>
                <div style={{ fontSize: '0.82rem', fontWeight: 700 }}>{r.product_name}</div>
                <div style={{ fontSize: '0.7rem', color: '#64748b' }}>
                  {r.brand} &bull; RTS {r.review_score ?? 'N/A'} &bull; ISS {r.ingredient_score ?? 'INCOMPLETE'}
                </div>
                {isAdmin && r.user_email && (
                  <div style={{ fontSize: '0.66rem', color: '#7c3aed' }}>User: {r.user_email}</div>
                )}
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '0.82rem', fontWeight: 800 }}>
                  {r.product_trust_score !== null ? `${r.product_trust_score}/100` : 'N/A'}
                </div>
                <span
                  className={`badge ${
                    r.recommendation === 'Safe to Buy'
                      ? 'badge-safe'
                      : r.recommendation === 'Buy with Caution'
                      ? 'badge-caution'
                      : r.recommendation === 'Not Recommended'
                      ? 'badge-danger'
                      : 'badge-incomplete'
                  }`}
                >
                  {r.recommendation}
                </span>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
