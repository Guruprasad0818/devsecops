const API_URL = import.meta.env.VITE_API_URL || 'http://127.0.0.1:3000'

export function getToken() {
  return localStorage.getItem('lifelink.token')
}

export function getSession() {
  const value = localStorage.getItem('lifelink.user')
  if (!value) return null
  try {
    return JSON.parse(value)
  } catch {
    clearSession()
    return null
  }
}

export function saveSession(token, user) {
  localStorage.setItem('lifelink.token', token)
  localStorage.setItem('lifelink.user', JSON.stringify(user))
}

export function clearSession() {
  localStorage.removeItem('lifelink.token')
  localStorage.removeItem('lifelink.user')
}

async function apiRequest(path, options = {}) {
  const token = getToken()
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  })
  const text = await response.text()
  const body = text ? JSON.parse(text) : null
  if (!response.ok) throw new Error(body?.error || 'Request failed')
  return body
}

export const api = {
  register: data => apiRequest('/api/auth/register', { method: 'POST', body: JSON.stringify(data) }),
  login: data => apiRequest('/api/auth/login', { method: 'POST', body: JSON.stringify(data) }),
  profile: () => apiRequest('/api/profile'),
  requests: params => {
    const search = new URLSearchParams(params).toString()
    return apiRequest(`/api/requests${search ? `?${search}` : ''}`)
  },
  createRequest: data => apiRequest('/api/requests', { method: 'POST', body: JSON.stringify(data) }),
  notifications: () => apiRequest('/api/notifications/history'),
  respondToNotification: (notificationId, response) => apiRequest(`/api/notifications/${notificationId}/respond`, {
    method: 'POST',
    body: JSON.stringify({ response }),
  }),
  requestResponses: requestId => apiRequest(`/api/requests/${requestId}/responses`),
  updateRequestStatus: (requestId, status) => apiRequest(`/api/requests/${requestId}`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  }),
}
