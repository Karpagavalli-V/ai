import axios from 'axios';

const AUTH_STORAGE_KEY = 'rp_auth_token';

export function getStoredAuthToken() {
  try {
    return window.sessionStorage.getItem(AUTH_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredAuthToken(token) {
  try {
    if (token) {
      window.sessionStorage.setItem(AUTH_STORAGE_KEY, token);
    } else {
      window.sessionStorage.removeItem(AUTH_STORAGE_KEY);
    }
  } catch {
    // Ignore storage unavailability in constrained browser contexts.
  }
}

export const apiClient = axios.create({
  baseURL: '/api',
  timeout: 15000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use((config) => {
  const token = getStoredAuthToken();
  if (token) {
    config.headers = config.headers || {};
    if (!config.headers.Authorization) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

export function extractApiError(error, fallbackMessage = 'Request failed') {
  if (error?.response?.data?.error) {
    const apiErr = error.response.data.error;
    if (Array.isArray(apiErr.details) && apiErr.details.length > 0) {
      const detailText = apiErr.details
        .map((d) => (d.path ? `${d.path}: ${d.message}` : d.message))
        .join('; ');
      return `${apiErr.message} (${detailText})`;
    }
    return apiErr.message || fallbackMessage;
  }

  if (error?.message) {
    return error.message;
  }

  return fallbackMessage;
}
