import React, { useState } from 'react'
import { User, ShieldCheck, LogOut, CheckCircle2, Server } from 'lucide-react'
import { apiUrl, getApiBase, setApiBase } from '../api.js'

export default function ProfileView({ user, onLogout }) {
  const isAdmin = user?.role === 'admin'
  const [serverUrl, setServerUrl] = useState(() => getApiBase())
  const [serverMsg, setServerMsg] = useState('')

  const handleSaveServer = async () => {
    const saved = setApiBase(serverUrl)
    setServerMsg('Checking server...')
    try {
      const r = await fetch(apiUrl('/api/health'))
      const d = await r.json()
      setServerMsg(r.ok ? `Connected (${saved || 'default local'}) • ${d.status}` : 'Unexpected server response.')
    } catch (err) {
      setServerMsg('Connection error: ' + err.message)
    }
  }

  return (
    <div>
      <div className="card" style={{ textAlign: 'center', padding: '22px 16px' }}>
        <div
          style={{
            width: 60,
            height: 60,
            borderRadius: '50%',
            background: isAdmin ? '#ede9fe' : '#d1fae5',
            color: isAdmin ? '#5b21b6' : '#065f46',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 10px',
          }}
        >
          {isAdmin ? <ShieldCheck size={30} /> : <User size={30} />}
        </div>
        <h2 style={{ fontSize: '1.1rem', fontWeight: 800 }}>{user?.full_name}</h2>
        <div style={{ fontSize: '0.78rem', color: '#64748b', marginBottom: 8 }}>{user?.email}</div>
        <span className={`role-pill ${isAdmin ? 'role-pill-admin' : 'role-pill-user'}`}>
          {isAdmin ? 'Admin Role (Reference Data Manager)' : 'Consumer User Role'}
        </span>
      </div>

      <div className="card">
        <div className="card-title">Role Capabilities (Use Case Fig. 4.7)</div>
        {isAdmin ? (
          <div style={{ fontSize: '0.78rem', color: '#334155', display: 'flex', flexDirection: 'column', gap: 7, marginTop: 6 }}>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}><CheckCircle2 size={15} color="#059669" /> Manage INCI Ingredient Knowledge Base (Add / Delete)</div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}><CheckCircle2 size={15} color="#059669" /> View BERT Classifier Metrics &amp; 30/70 Weight Ablation</div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}><CheckCircle2 size={15} color="#059669" /> Audit Platform-wide SQL Analysis Results</div>
          </div>
        ) : (
          <div style={{ fontSize: '0.78rem', color: '#334155', display: 'flex', flexDirection: 'column', gap: 7, marginTop: 6 }}>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}><CheckCircle2 size={15} color="#059669" /> Scan Product Labels via Camera / EasyOCR</div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}><CheckCircle2 size={15} color="#059669" /> Analyze Reviews &amp; Ingredients (30/70 Evidence Fusion)</div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}><CheckCircle2 size={15} color="#059669" /> Inspect SHAP Explanations &amp; Personal Scan History</div>
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-title">
          <Server size={15} color="#1d5c48" />
          <span>Backend Server URL (APK Mode)</span>
        </div>
        <p className="card-desc" style={{ marginBottom: 8 }}>
          When running as an Android APK, enter your hosted FastAPI URL or laptop LAN IP. Leave blank on laptop web.
        </p>
        <input
          className="input-field"
          value={serverUrl}
          onChange={(e) => setServerUrl(e.target.value)}
          placeholder="e.g. https://your-backend.onrender.com"
        />
        <button type="button" className="btn btn-secondary" style={{ width: '100%', fontSize: '0.78rem' }} onClick={handleSaveServer}>
          Save &amp; Test Backend Connection
        </button>
        {serverMsg && (
          <div style={{ fontSize: '0.7rem', color: '#1d5c48', marginTop: 6, fontWeight: 600 }}>{serverMsg}</div>
        )}
      </div>

      <button type="button" className="btn btn-danger" style={{ width: '100%', padding: '12px' }} onClick={onLogout}>
        <LogOut size={16} />
        <span>Sign Out &amp; Switch Account</span>
      </button>
    </div>
  )
}
