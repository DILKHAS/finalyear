import React, { useState } from 'react'
import { Shield, LogIn, UserPlus, Server, CheckCircle2 } from 'lucide-react'
import { apiUrl, getApiBase, setApiBase } from '../api.js'

export default function LoginView({ onAuthSuccess }) {
  const [mode, setMode] = useState('login') // 'login' | 'register'
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showServerConfig, setShowServerConfig] = useState(false)
  const [serverUrl, setServerUrl] = useState(() => getApiBase())
  const [serverStatus, setServerStatus] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleTestServer = async () => {
    const saved = setApiBase(serverUrl)
    setServerStatus('Testing connection...')
    try {
      const r = await fetch(apiUrl('/api/health'))
      const d = await r.json()
      if (r.ok && d.status === 'online') {
        setServerStatus(`Connected to ${saved || 'same-origin'} (${d.bert_backend})`)
      } else {
        setServerStatus('Server responded with unexpected status.')
      }
    } catch (err) {
      setServerStatus('Cannot reach server: ' + err.message)
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      const endpoint = mode === 'login' ? apiUrl('/api/auth/login') : apiUrl('/api/auth/register')
      const body =
        mode === 'login'
          ? { email, password }
          : { full_name: fullName, email, password }

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await res.json()
      setLoading(false)
      if (res.ok && data.success) {
        onAuthSuccess(data.access_token, data.user)
      } else {
        setError(data.detail || 'Authentication failed.')
      }
    } catch (err) {
      setLoading(false)
      setError('Server connection error: ' + err.message)
    }
  }

  return (
    <div className="app-viewport-login">
      <div style={{ textAlign: 'center', margin: '18px 0 24px' }}>
        <div
          className="brand-icon-box"
          style={{ width: 64, height: 64, borderRadius: 18, margin: '0 auto 12px' }}
        >
          <Shield size={32} />
        </div>
        <h1 style={{ fontSize: '1.45rem', fontWeight: 800, color: '#064e3b' }}>TrustLens AI</h1>
        <p style={{ fontSize: '0.8rem', color: '#475569', marginTop: 4 }}>
          Explainable Consumer Trust &amp; Product Safety App
        </p>
      </div>

      {/* Clean Login / Register Card (No exposed credentials) */}
      <div className="card" style={{ padding: 18 }}>
        <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
          <button
            type="button"
            className={`btn ${mode === 'login' ? 'btn-primary' : 'btn-secondary'}`}
            style={{ flex: 1, padding: '9px', fontSize: '0.82rem' }}
            onClick={() => {
              setMode('login')
              setError('')
            }}
          >
            <LogIn size={14} />
            <span>Sign In</span>
          </button>
          <button
            type="button"
            className={`btn ${mode === 'register' ? 'btn-primary' : 'btn-secondary'}`}
            style={{ flex: 1, padding: '9px', fontSize: '0.82rem' }}
            onClick={() => {
              setMode('register')
              setEmail('')
              setPassword('')
              setError('')
            }}
          >
            <UserPlus size={14} />
            <span>Create Account</span>
          </button>
        </div>

        {error && <div className="alert-box alert-danger">{error}</div>}

        <form onSubmit={handleSubmit}>
          {mode === 'register' && (
            <>
              <label className="input-label">Full Name</label>
              <input
                className="input-field"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Enter your full name"
                required
              />
            </>
          )}

          <label className="input-label">
            {mode === 'login' ? 'Username or Email' : 'Email Address'}
          </label>
          <input
            type={mode === 'login' ? 'text' : 'email'}
            className="input-field"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={mode === 'login' ? 'Enter username or email' : 'Enter email address'}
            autoComplete="username"
            required
          />

          <label className="input-label">Password</label>
          <input
            type="password"
            className="input-field"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter password"
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            required
          />

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%', padding: '12px', marginTop: 4 }}
            disabled={loading}
          >
            {loading
              ? 'Authenticating...'
              : mode === 'login'
              ? 'Sign In'
              : 'Create Consumer Account'}
          </button>
        </form>
      </div>

      {/* Collapsible Server URL Config for Android APK */}
      <div style={{ marginTop: 12, textAlign: 'center' }}>
        <button
          type="button"
          onClick={() => setShowServerConfig((s) => !s)}
          style={{
            background: 'none',
            border: 'none',
            color: '#1d5c48',
            fontSize: '0.73rem',
            fontWeight: 700,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
          }}
        >
          <Server size={13} />
          <span>{showServerConfig ? 'Hide APK Server URL' : 'APK / Mobile Server URL Settings'}</span>
        </button>

        {showServerConfig && (
          <div className="card" style={{ marginTop: 8, textAlign: 'left', padding: 14 }}>
            <label className="input-label">Backend Server URL (leave blank on laptop web)</label>
            <input
              className="input-field"
              value={serverUrl}
              onChange={(e) => setServerUrl(e.target.value)}
              placeholder="e.g. https://your-backend.onrender.com or http://192.168.1.10:8000"
            />
            <button
              type="button"
              className="btn btn-secondary"
              style={{ width: '100%', fontSize: '0.78rem' }}
              onClick={handleTestServer}
            >
              <CheckCircle2 size={14} />
              <span>Save &amp; Test Connection</span>
            </button>
            {serverStatus && (
              <div style={{ fontSize: '0.7rem', color: '#1d5c48', marginTop: 6, fontWeight: 600 }}>
                {serverStatus}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
