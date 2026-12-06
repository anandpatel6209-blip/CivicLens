const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');

const STORAGE_KEY = 'civiclens_auth_tokens';

export function getStoredTokens() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setStoredTokens(tokens) {
  if (!tokens) {
    localStorage.removeItem(STORAGE_KEY);
    return;
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tokens));
}

function extractErrorMessage(payload, fallback = 'Request failed. Please try again.') {
  if (!payload) return fallback;
  if (typeof payload === 'string') return payload;
  if (payload.detail) return payload.detail;
  const firstKey = Object.keys(payload)[0];
  if (firstKey) {
    const val = payload[firstKey];
    if (Array.isArray(val) && val.length > 0) return `${firstKey}: ${val[0]}`;
    if (typeof val === 'string') return `${firstKey}: ${val}`;
  }
  return fallback;
}

async function refreshAccessToken() {
  const tokens = getStoredTokens();
  if (!tokens?.refresh) return null;
  try {
    const res = await fetch(`${API_BASE}/auth/token/refresh/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh: tokens.refresh }),
    });
    if (!res.ok) {
      setStoredTokens(null);
      return null;
    }
    const data = await res.json();
    const updated = { ...tokens, access: data.access };
    setStoredTokens(updated);
    return data.access;
  } catch {
    return null;
  }
}

export async function apiRequest(path, options = {}) {
  const {
    method = 'GET',
    body = null,
    isFormData = false,
    auth = true,
    retry = true,
    allowAnonymousFallback = false,
  } = options;
  const tokens = getStoredTokens();
  const headers = {};
  if (!isFormData) {
    headers['Content-Type'] = 'application/json';
  }
  if (auth && tokens?.access) {
    headers.Authorization = `Bearer ${tokens.access}`;
  }

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body ? (isFormData ? body : JSON.stringify(body)) : undefined,
    });
  } catch (err) {
    const networkErr = new Error('Unable to reach the CivicLens backend server. Please verify the API is running.');
    networkErr.status = 0;
    throw networkErr;
  }

  if (response.status === 401 && auth && retry) {
    if (tokens?.refresh) {
      const newAccess = await refreshAccessToken();
      if (newAccess) {
        return apiRequest(path, { ...options, retry: false });
      }
    }
    setStoredTokens(null);
    if (allowAnonymousFallback) {
      return apiRequest(path, { ...options, auth: false, retry: false });
    }
  }

  let data = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await response.json();
  }

  if (!response.ok) {
    const error = new Error(extractErrorMessage(data, `HTTP ${response.status}`));
    error.status = response.status;
    error.payload = data;
    throw error;
  }

  return data;
}

export const authApi = {
  register: (payload) => apiRequest('/auth/register/', { method: 'POST', body: payload, auth: false }),
  login: (payload) => apiRequest('/auth/login/', { method: 'POST', body: payload, auth: false }),
  staffLogin: (payload) => apiRequest('/auth/staff/login/', { method: 'POST', body: payload, auth: false }),
  me: () => apiRequest('/auth/me/'),
  updateMe: (payload) => apiRequest('/auth/me/', { method: 'PATCH', body: payload }),
  departments: () => apiRequest('/auth/departments/', { auth: false }),
  staffMembers: (departmentId) =>
    apiRequest(`/auth/staff-members/${departmentId ? `?department=${departmentId}` : ''}`),
};

export const issuesApi = {
  publicStats: () => apiRequest('/issues/stats/public/', { auth: false }),
  list: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, v);
    });
    const query = qs.toString();
    return apiRequest(`/issues/${query ? `?${query}` : ''}`, { allowAnonymousFallback: true });
  },
  nearby: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, v);
    });
    return apiRequest(`/issues/nearby/?${qs.toString()}`, { allowAnonymousFallback: true });
  },
  detail: (id) => apiRequest(`/issues/${id}/`, { allowAnonymousFallback: true }),
  analyzeImage: (formData) =>
    apiRequest('/issues/analyze-image/', { method: 'POST', body: formData, isFormData: true }),
  checkDuplicates: (payload) =>
    apiRequest('/issues/check-duplicates/', { method: 'POST', body: payload }),
  create: (payload) =>
    apiRequest('/issues/', { method: 'POST', body: payload }),
  myReports: (page = 1) => apiRequest(`/issues/my-reports/?page=${page}`),
  citizenSummary: () => apiRequest('/issues/citizen-summary/'),
  confirm: (id, payload) => apiRequest(`/issues/${id}/confirm/`, { method: 'POST', body: payload }),
};

export const staffApi = {
  overview: () => apiRequest('/staff/overview/'),
  assign: (id, payload) => apiRequest(`/staff/issues/${id}/assign/`, { method: 'POST', body: payload }),
  updateStatus: (id, payload) =>
    apiRequest(`/staff/issues/${id}/status/`, { method: 'PATCH', body: payload }),
  uploadResolutionProof: (id, formData) =>
    apiRequest(`/staff/issues/${id}/resolution-proof/`, { method: 'POST', body: formData, isFormData: true }),
  retryAi: (id) => apiRequest(`/staff/issues/${id}/retry-ai/`, { method: 'POST' }),
  mergeDuplicate: (id, payload) =>
    apiRequest(`/staff/issues/${id}/merge-duplicate/`, { method: 'POST', body: payload }),
};

