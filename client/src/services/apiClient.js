import axios from 'axios';

export const apiClient = axios.create({
  baseURL: '/api',
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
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
