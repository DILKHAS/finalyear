import React, { useState, useEffect } from 'react'
import { Shield, Home, History, Scan, BarChart3, User, Database, FileCheck2 } from 'lucide-react'
import { apiUrl } from './api.js'
import LoginView from './components/LoginView.jsx'
import HomeView from './components/HomeView.jsx'
import AnalyzeView from './components/AnalyzeView.jsx'
import ResultDashboard from './components/ResultDashboard.jsx'
import HistoryView from './components/HistoryView.jsx'
import AdminPanel from './components/AdminPanel.jsx'
import EvaluationLab from './components/EvaluationLab.jsx'
import ProfileView from './components/ProfileView.jsx'
import MercuryAlertsView from './components/MercuryAlertsView.jsx'

export default function App() {
  const [token, setToken] = useState(() => localStorage.getItem('trustlens_token') || '')
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('trustlens_user') || 'null')
    } catch {
      return null
    }
  })
  const [activeTab, setActiveTab] = useState('home')
  const [quickAction, setQuickAction] = useState(null)
  const [selectedPreset, setSelectedPreset] = useState(null)
  const [latestResult, setLatestResult] = useState(null)
  const [loadingPreset, setLoadingPreset] = useState(false)

  useEffect(() => {
    if (!token) return
    fetch(apiUrl('/api/auth/me'), { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && d.success) {
          setUser(d.user)
          setActiveTab((prev) => {
            if (d.user.role === 'admin' && !['admin_kb', 'metrics', 'history', 'profile'].includes(prev)) {
              return 'admin_kb'
            }
            if (d.user.role === 'user' && ['admin_kb', 'metrics'].includes(prev)) {
              return 'home'
            }
            return prev
          })
        } else {
          handleLogout()
        }
      })
      .catch(() => {})
  }, [token])

  const handleAuthSuccess = (newToken, newUser) => {
    localStorage.setItem('trustlens_token', newToken)
    localStorage.setItem('trustlens_user', JSON.stringify(newUser))
    setToken(newToken)
    setUser(newUser)
    setLatestResult(null)
    setActiveTab(newUser.role === 'admin' ? 'admin_kb' : 'home')
  }

  const handleLogout = () => {
    localStorage.removeItem('trustlens_token')
    localStorage.removeItem('trustlens_user')
    setToken('')
    setUser(null)
    setLatestResult(null)
    setSelectedPreset(null)
  }

  const handleOpenScan = (action = 'camera') => {
    setQuickAction(action)
    setActiveTab('scan')
  }

  const handleQuickRunPreset = async (preset) => {
    setSelectedPreset(preset)
    setLoadingPreset(true)
    try {
      const res = await fetch(apiUrl('/api/analyze'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          product_name: preset.name,
          brand: preset.brand,
          ingredients_text: preset.ingredients_text,
          reviews: preset.reviews,
        }),
      })
      const data = await res.json()
      setLoadingPreset(false)
      if (res.ok && data.success) {
        setLatestResult(data)
        setActiveTab('report')
      }
    } catch {
      setLoadingPreset(false)
      setActiveTab('scan')
    }
  }

  const isLoggedIn = Boolean(token && user)
  const isAdmin = user?.role === 'admin'

  return (
    <div className="mobile-shell">
      {/* App Header */}
      <header className="app-header">
        <div className="brand-row">
          <div className="brand-icon-box">
            <Shield size={19} />
          </div>
          <div>
            <div className="brand-title">TrustLens AI</div>
            <div className="brand-sub">
              {isAdmin ? 'Admin Reference Console' : 'Consumer Safety App'}
            </div>
          </div>
        </div>
        {isLoggedIn && (
          <span
            className={`role-pill ${isAdmin ? 'role-pill-admin' : 'role-pill-user'}`}
            onClick={() => setActiveTab('profile')}
          >
            {isAdmin ? 'Admin' : 'User'}
          </span>
        )}
      </header>

      {/* Main Content */}
      {!isLoggedIn ? (
        <LoginView onAuthSuccess={handleAuthSuccess} />
      ) : (
        <>
          <main className="app-viewport">
            {loadingPreset && (
              <div className="alert-box alert-info">
                Running BERT, SHAP &amp; Evidence Fusion...
              </div>
            )}

            {!isAdmin && activeTab === 'home' && (
              <HomeView
                token={token}
                user={user}
                onOpenScan={handleOpenScan}
                onQuickRunPreset={handleQuickRunPreset}
                onOpenHistory={() => setActiveTab('history')}
                onOpenMercuryAlerts={() => setActiveTab('mercury')}
              />
            )}
            {!isAdmin && activeTab === 'mercury' && (
              <MercuryAlertsView
                onBack={() => setActiveTab('home')}
                onTestProduct={(item) =>
                  handleQuickRunPreset({
                    name: item.name,
                    brand: item.brand,
                    ingredients_text: 'Aqua, Glycerin, Petrolatum, Stearic Acid',
                    reviews: [],
                  })
                }
              />
            )}
            {!isAdmin && activeTab === 'scan' && (
              <AnalyzeView
                token={token}
                initialPreset={selectedPreset}
                initialQuickAction={quickAction}
                onAnalysisComplete={(data) => {
                  setLatestResult(data)
                  setActiveTab('report')
                }}
              />
            )}
            {!isAdmin && activeTab === 'report' && (
              <ResultDashboard
                result={latestResult}
                onGoHome={() => setActiveTab('home')}
              />
            )}

            {isAdmin && activeTab === 'admin_kb' && <AdminPanel token={token} />}
            {isAdmin && activeTab === 'metrics' && <EvaluationLab token={token} />}

            {activeTab === 'history' && <HistoryView token={token} isAdmin={isAdmin} />}
            {activeTab === 'profile' && <ProfileView user={user} onLogout={handleLogout} />}
          </main>

          {/* Role-Specific Bottom Navigation Bar */}
          {!isAdmin ? (
            <nav className="bottom-nav">
              <button className={`nav-btn ${activeTab === 'home' ? 'active' : ''}`} onClick={() => setActiveTab('home')}>
                <Home size={19} />
                <span>Home</span>
              </button>
              <button className={`nav-btn ${activeTab === 'history' ? 'active' : ''}`} onClick={() => setActiveTab('history')}>
                <History size={19} />
                <span>History</span>
              </button>
              <button className="nav-scan-fab" onClick={() => handleOpenScan('camera')} title="Scan Label">
                <Scan size={23} />
              </button>
              <button className={`nav-btn ${activeTab === 'report' ? 'active' : ''}`} onClick={() => setActiveTab('report')}>
                <FileCheck2 size={19} />
                <span>Report</span>
              </button>
              <button className={`nav-btn ${activeTab === 'profile' ? 'active' : ''}`} onClick={() => setActiveTab('profile')}>
                <User size={19} />
                <span>Profile</span>
              </button>
            </nav>
          ) : (
            <nav className="bottom-nav">
              <button className={`nav-btn ${activeTab === 'admin_kb' ? 'active' : ''}`} onClick={() => setActiveTab('admin_kb')}>
                <Database size={19} />
                <span>Ref KB</span>
              </button>
              <button className={`nav-btn ${activeTab === 'metrics' ? 'active' : ''}`} onClick={() => setActiveTab('metrics')}>
                <BarChart3 size={19} />
                <span>Ablation</span>
              </button>
              <button className={`nav-btn ${activeTab === 'history' ? 'active' : ''}`} onClick={() => setActiveTab('history')}>
                <History size={19} />
                <span>All Scans</span>
              </button>
              <button className={`nav-btn ${activeTab === 'profile' ? 'active' : ''}`} onClick={() => setActiveTab('profile')}>
                <User size={19} />
                <span>Admin</span>
              </button>
            </nav>
          )}
        </>
      )}
    </div>
  )
}
