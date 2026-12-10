import { apiClient } from './apiClient.js';

export async function fetchHealth() {
  const response = await apiClient.get('/health');
  return response.data;
}

export async function fetchProducts(params = {}) {
  const response = await apiClient.get('/products', { params });
  return response.data.data || [];
}

export async function fetchBatches(params = {}) {
  const response = await apiClient.get('/batches', { params });
  return response.data.data || [];
}

export async function fetchBatchById(batchId) {
  const response = await apiClient.get(`/batches/${encodeURIComponent(batchId)}`);
  return response.data.data;
}

export async function fetchBatchEvents(batchId) {
  const response = await apiClient.get(`/batches/${encodeURIComponent(batchId)}/events`);
  return response.data.data || [];
}

export async function fetchIncidents(params = {}) {
  const response = await apiClient.get('/incidents', { params });
  return response.data.data || [];
}

export async function createIncident(payload) {
  const response = await apiClient.post('/incidents', payload);
  return response.data.data;
}

export async function fetchInvestigations(params = {}) {
  const response = await apiClient.get('/investigations', { params });
  return response.data.data || [];
}

export async function fetchInvestigationById(id) {
  const response = await apiClient.get(`/investigations/${encodeURIComponent(id)}`);
  return response.data.data;
}

export async function startInvestigation(payload) {
  const response = await apiClient.post('/investigations', payload, { timeout: 600000 });
  return response.data.data;
}

export async function resumeInvestigation(id, payload) {
  const response = await apiClient.post(
    `/investigations/${encodeURIComponent(id)}/resume`,
    payload,
    { timeout: 600000 }
  );
  return response.data.data;
}
