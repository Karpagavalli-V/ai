import { apiClient } from './apiClient.js';

export async function fetchHealth() {
  const response = await apiClient.get('/health');
  return response.data;
}

export async function fetchOperators() {
  const response = await apiClient.get('/auth/operators');
  return response.data.data || [];
}

export async function loginOperator(payload) {
  const response = await apiClient.post('/auth/login', payload);
  return response.data.data;
}

export async function logoutOperator() {
  const response = await apiClient.post('/auth/logout');
  return response.data.data;
}

export async function fetchCurrentUser() {
  const response = await apiClient.get('/auth/me');
  return response.data.data;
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

export async function fetchApprovalActionTypes() {
  const response = await apiClient.get('/approvals/action-types');
  return response.data.data;
}

export async function fetchPendingApprovals(params = {}) {
  const response = await apiClient.get('/approvals/pending', { params });
  return response.data.data || [];
}

export async function fetchApprovals(params = {}) {
  const response = await apiClient.get('/approvals', { params });
  return response.data.data || [];
}

export async function fetchApprovalById(approvalId) {
  const response = await apiClient.get(`/approvals/${encodeURIComponent(approvalId)}`);
  return response.data.data;
}

export async function createApprovalRequest(payload) {
  const response = await apiClient.post('/approvals', payload);
  return response.data.data;
}

export async function approveApprovalRequest(approvalId, payload = {}) {
  const response = await apiClient.post(
    `/approvals/${encodeURIComponent(approvalId)}/approve`,
    payload
  );
  return response.data.data;
}

export async function rejectApprovalRequest(approvalId, payload) {
  const response = await apiClient.post(
    `/approvals/${encodeURIComponent(approvalId)}/reject`,
    payload
  );
  return response.data.data;
}

export async function executeApprovalRequest(approvalId, payload = { confirmed: true }) {
  const response = await apiClient.post(
    `/approvals/${encodeURIComponent(approvalId)}/execute`,
    payload
  );
  return response.data.data;
}

export async function fetchAuditLogs(params = {}) {
  const cleanParams = Object.fromEntries(
    Object.entries(params).filter(
      ([, value]) => value !== '' && value !== null && value !== undefined && value !== 'ALL'
    )
  );
  const response = await apiClient.get('/audit-logs', { params: cleanParams });
  return response.data;
}

export async function fetchAuditLogById(auditId) {
  const response = await apiClient.get(`/audit-logs/${encodeURIComponent(auditId)}`);
  return response.data.data;
}

export async function fetchGovernanceWorkbook() {
  const response = await apiClient.get('/sheets/workbook');
  return response.data.data;
}

export async function downloadGovernanceTabCsv(tabName = 'Overview') {
  const response = await apiClient.get('/sheets/export.csv', {
    params: { tab: tabName },
    responseType: 'blob',
  });

  const dateStamp = new Date().toISOString().slice(0, 10);
  const fileName = `RecallPilot_${String(tabName).replace(/[^A-Za-z0-9_-]/g, '_')}_${dateStamp}.csv`;
  const blobUrl = window.URL.createObjectURL(new Blob([response.data], { type: 'text/csv;charset=utf-8;' }));

  try {
    const link = document.createElement('a');
    link.href = blobUrl;
    link.setAttribute('download', fileName);
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    window.URL.revokeObjectURL(blobUrl);
  }

  return fileName;
}

export async function syncGovernanceWebhook() {
  const response = await apiClient.post('/sheets/sync');
  return response.data;
}
