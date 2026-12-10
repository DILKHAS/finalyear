import React, { useState, useEffect } from 'react'
import { BarChart3, RefreshCw } from 'lucide-react'
import { apiUrl } from '../api.js'

export default function EvaluationLab({ token }) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)

  const loadEval = async () => {
    if (!token) return
    setLoading(true)
    try {
      const res = await fetch(apiUrl('/api/evaluation'), {
        headers: { Authorization: `Bearer ${token}` },
      })
      const json = await res.json()
      if (json.success) setData(json)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadEval()
  }, [token])

  if (!data) {
    return (
      <div className="card">
        <p style={{ fontSize: '0.82rem' }}>{loading ? 'Running BERT & ablation evaluation...' : 'Metrics unavailable.'}</p>
      </div>
    )
  }

  const cm = data.classifier_metrics
  const matrix = cm.confusion_matrix || [[0, 0], [0, 0]]

  return (
    <div>
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <div className="card-title" style={{ marginBottom: 0 }}>
            <BarChart3 size={16} color="#059669" />
            <span>Model Metrics &amp; Ablation</span>
          </div>
          <button className="btn btn-secondary" style={{ padding: '5px 9px', fontSize: '0.72rem' }} onClick={loadEval} disabled={loading}>
            <RefreshCw size={13} />
            <span>Re-run</span>
          </button>
        </div>
        <p className="card-desc">{cm.bert_backend}</p>

        <div className="mini-metrics-row">
          <div className="mini-metric-box">
            <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748b' }}>ACCURACY</div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#065f46' }}>{(cm.accuracy * 100).toFixed(0)}%</div>
          </div>
          <div className="mini-metric-box">
            <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748b' }}>F1-SCORE</div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#059669' }}>{(cm.f1_score * 100).toFixed(0)}%</div>
          </div>
        </div>

        <h4 style={{ fontSize: '0.8rem', marginBottom: 6 }}>Confusion Matrix (n={cm.test_size})</h4>
        <table className="data-table" style={{ marginBottom: 14 }}>
          <thead>
            <tr>
              <th>Actual \ Pred</th>
              <th>Suspicious</th>
              <th>Genuine</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Suspicious</strong></td>
              <td style={{ background: '#ecfdf5', fontWeight: 700 }}>{matrix[0][0]}</td>
              <td>{matrix[0][1]}</td>
            </tr>
            <tr>
              <td><strong>Genuine</strong></td>
              <td>{matrix[1][0]}</td>
              <td style={{ background: '#ecfdf5', fontWeight: 700 }}>{matrix[1][1]}</td>
            </tr>
          </tbody>
        </table>

        <h4 style={{ fontSize: '0.8rem', marginBottom: 6 }}>Weight Ablation ({data.ablation_products_count} Products)</h4>
        <table className="data-table">
          <thead>
            <tr>
              <th>Ratio (w<sub>R</sub>/w<sub>I</sub>)</th>
              <th>Acc</th>
              <th>F1</th>
              <th>Mean PTS</th>
            </tr>
          </thead>
          <tbody>
            {data.weight_comparison.map((row) => (
              <tr key={row.label} style={row.review_weight === 0.3 ? { background: '#ecfdf5', fontWeight: 700 } : {}}>
                <td>{(row.review_weight * 100).toFixed(0)}/{(row.ingredient_weight * 100).toFixed(0)}</td>
                <td>{(row.accuracy * 100).toFixed(0)}%</td>
                <td>{(row.f1_score * 100).toFixed(0)}%</td>
                <td>{row.mean_pts}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
