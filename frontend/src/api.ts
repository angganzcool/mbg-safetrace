async function req<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
    ...options,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.detail || `HTTP ${res.status}`);
  }
  return res.json();
}

export const api = {
  getOverview: () => req<import('./types').OverviewData>('/v1/dashboard/overview'),
  getSppgs: () => req<import('./types').SPPG[]>('/v1/sppg'),
  getSchools: (sppgId?: string) =>
    req<import('./types').School[]>(sppgId ? `/v1/schools?sppg_id=${sppgId}` : '/v1/schools'),
  getMenus: () => req<import('./types').MenuItem[]>('/v1/menu-items'),
  getBatches: () => req<import('./types').Batch[]>('/v1/batches'),
  createBatch: (data: {
    sppg_id: string;
    menu_item_id?: string;
    menu_note?: string;
    portions: number;
    schools: Array<{ school_id: string; portions?: number }>;
  }) => req<import('./types').Batch>('/v1/batches', { method: 'POST', body: JSON.stringify(data) }),
  addBatchEvent: (
    batchId: string,
    data: {
      event_type: string;
      temperature_c?: number;
      photo_key?: string;
      note?: string;
      school_id?: string;
    }
  ) =>
    req<import('./types').Batch>(`/v1/batches/${batchId}/events`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getAlerts: () => req<import('./types').AlertItem[]>('/v1/alerts'),
  updateAlertStatus: (id: string, status: string) =>
    req<import('./types').AlertItem>(`/v1/alerts/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  submitReport: (data: {
    sppg_id?: string;
    school_id?: string;
    menu_note?: string;
    symptoms: string[];
    affected_est: number;
    free_text?: string;
    contact?: string;
    consent_given: boolean;
  }) => req<{ id: string }>('/v1/reports', { method: 'POST', body: JSON.stringify(data) }),
  uploadReportPhoto: async (reportId: string, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch(`/v1/reports/${reportId}/media`, { method: 'POST', body: fd });
    if (!res.ok) throw new Error('Gagal mengunggah foto');
    return res.json();
  },
  getRules: () => req<import('./types').RuleItem[]>('/v1/rules'),
  updateRule: (code: string, data: { params?: Record<string, unknown>; enabled?: boolean; severity?: string }) =>
    req<import('./types').RuleItem>(`/v1/rules/${code}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
};
