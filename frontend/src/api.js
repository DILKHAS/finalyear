export function getApiBase() {
  if (typeof window === 'undefined') return ''
  return (localStorage.getItem('trustlens_api_base') || '').trim().replace(/\/+$/, '')
}

export function setApiBase(url) {
  if (typeof window === 'undefined') return ''
  const clean = (url || '').trim().replace(/\/+$/, '')
  if (clean) {
    localStorage.setItem('trustlens_api_base', clean)
  } else {
    localStorage.removeItem('trustlens_api_base')
  }
  return clean
}

export function apiUrl(path) {
  if (!path) return path
  if (/^https?:\/\//i.test(path)) return path
  const base = getApiBase()
  const normPath = path.startsWith('/') ? path : `/${path}`
  return base ? `${base}${normPath}` : normPath
}
