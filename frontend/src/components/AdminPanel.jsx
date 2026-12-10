import React, { useState, useEffect } from 'react'
import { Database, Plus, Trash2, Search } from 'lucide-react'
import { apiUrl } from '../api.js'

export default function AdminPanel({ token }) {
  const [ingredients, setIngredients] = useState([])
  const [totalCount, setTotalCount] = useState(0)
  const [query, setQuery] = useState('')
  const [form, setForm] = useState({
    name: '',
    aliases: '',
    risk_value: 0.3,
    category: 'Cosmetic Ingredient',
    source_reference: 'EU CosIng',
    description: '',
  })
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  const loadIngredients = async (search = query) => {
    if (!token) return
    const res = await fetch(apiUrl(`/api/admin/ingredients?q=${encodeURIComponent(search)}&limit=100`), {
      headers: { Authorization: `Bearer ${token}` },
    })
    const data = await res.json()
    if (data.success) {
      setIngredients(data.ingredients)
      setTotalCount(data.total_count ?? data.ingredients.length)
    }
  }

  useEffect(() => {
    loadIngredients('')
  }, [token])

  const handleAdd = async (e) => {
    e.preventDefault()
    if (!form.name.trim()) return
    setMsg('')
    setErr('')
    const res = await fetch(apiUrl('/api/admin/ingredients'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(form),
    })
    const data = await res.json()
    if (res.ok && data.success) {
      setMsg(`Added "${form.name}" to Knowledge Base.`)
      setForm({
        name: '',
        aliases: '',
        risk_value: 0.3,
        category: 'Cosmetic Ingredient',
        source_reference: 'EU CosIng',
        description: '',
      })
      loadIngredients(query)
    } else {
      setErr(data.detail || 'Could not add ingredient.')
    }
  }

  const handleDelete = async (id, name) => {
    const res = await fetch(apiUrl(`/api/admin/ingredients/${id}`), {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    })
    if (res.ok) {
      setMsg(`Removed "${name}".`)
      loadIngredients(query)
    }
  }

  return (
    <div>
      <div className="card">
        <div className="card-title">
          <Database size={16} color="#5b21b6" />
          <span>Add Safety Reference Ingredient</span>
        </div>
        <p className="card-desc">Admin-only control for INCI risk tiers (Fig. 4.7).</p>
        {msg && <div className="alert-box alert-info">{msg}</div>}
        {err && <div className="alert-box alert-danger">{err}</div>}

        <form onSubmit={handleAdd}>
          <label className="input-label">Ingredient Name *</label>
          <input
            className="input-field"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="e.g. Kojic Acid"
          />
          <label className="input-label">Aliases (comma-separated)</label>
          <input
            className="input-field"
            value={form.aliases}
            onChange={(e) => setForm({ ...form, aliases: e.target.value })}
            placeholder="kojic acid"
          />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <div>
              <label className="input-label">Risk Tier</label>
              <select
                className="select-field"
                value={form.risk_value}
                onChange={(e) => setForm({ ...form, risk_value: Number(e.target.value) })}
              >
                <option value={0.0}>0.0 Low</option>
                <option value={0.3}>0.3 Attention</option>
                <option value={0.7}>0.7 Significant</option>
                <option value={1.0}>1.0 Critical</option>
              </select>
            </div>
            <div>
              <label className="input-label">Category</label>
              <input
                className="input-field"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              />
            </div>
          </div>
          <label className="input-label">Source Reference</label>
          <input
            className="input-field"
            value={form.source_reference}
            onChange={(e) => setForm({ ...form, source_reference: e.target.value })}
          />
          <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
            <Plus size={15} />
            <span>Add Reference Entry</span>
          </button>
        </form>
      </div>

      <div className="card">
        <div className="card-title">
          Reference Database ({totalCount.toLocaleString()} entries)
        </div>
        <p className="card-desc" style={{ marginBottom: 8 }}>
          Showing {ingredients.length} of {totalCount.toLocaleString()} matching EU CosIng &amp; clinical records.
        </p>
        <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
          <input
            className="input-field"
            style={{ marginBottom: 0 }}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              loadIngredients(e.target.value)
            }}
            placeholder="Search ingredient..."
          />
          <button type="button" className="btn btn-secondary" onClick={() => loadIngredients(query)}>
            <Search size={15} />
          </button>
        </div>
        <table className="data-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Risk</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {ingredients.map((ing) => (
              <tr key={ing.ingredient_id}>
                <td>
                  <strong>{ing.name}</strong>
                  <div style={{ fontSize: '0.68rem', color: '#64748b' }}>{ing.source_reference}</div>
                </td>
                <td><strong>{ing.risk_value}</strong></td>
                <td>
                  <button
                    type="button"
                    className="btn btn-danger"
                    style={{ padding: '4px 7px' }}
                    onClick={() => handleDelete(ing.ingredient_id, ing.name)}
                  >
                    <Trash2 size={13} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
