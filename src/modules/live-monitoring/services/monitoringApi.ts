import type {
  DistrictMonitoringContext,
  MonitoringEvent,
  MonitoringHistoryPoint,
  MonitoringOverviewResponse,
  MonitoringSyncLog,
  NormalizedTelemetryRecord,
  OfficialBulletinInput,
  ProviderId,
  ProviderSourceRecord,
} from '../types/monitoring';

async function monitoringFetch<T>(url: string, token?: string | null, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init?.headers as Record<string, string>),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const resp = await fetch(url, { ...init, headers });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data?.error || `Monitoring request failed (${resp.status})`);
  }
  return data as T;
}

export const monitoringApi = {
  getOverview(regionId: string) {
    return monitoringFetch<MonitoringOverviewResponse>(
      `/api/monitoring/overview?regionId=${encodeURIComponent(regionId)}`
    );
  },
  getSourceDetail(id: ProviderId, token?: string | null) {
    return monitoringFetch<{
      source: ProviderSourceRecord;
      telemetry: NormalizedTelemetryRecord[];
      events: MonitoringEvent[];
      recentLogs: MonitoringSyncLog[];
    }>(`/api/monitoring/sources/${encodeURIComponent(id)}`, token);
  },
  triggerSync(id: ProviderId | 'all', token: string) {
    return monitoringFetch<{ synced: string; source?: ProviderSourceRecord; sources?: ProviderSourceRecord[] }>(
      `/api/monitoring/sources/${encodeURIComponent(id)}/sync`,
      token,
      { method: 'POST' }
    );
  },
  updateConfig(
    id: ProviderId,
    payload: { enabled?: boolean; refreshIntervalMinutes?: number },
    token: string
  ) {
    return monitoringFetch<{ source: ProviderSourceRecord }>(
      `/api/monitoring/sources/${encodeURIComponent(id)}/config`,
      token,
      { method: 'POST', body: JSON.stringify(payload) }
    );
  },
  logOfficialBulletin(payload: OfficialBulletinInput, token: string) {
    return monitoringFetch<{ event: MonitoringEvent }>('/api/monitoring/bulletins', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  getHistory(regionId?: string) {
    const qs = regionId ? `?regionId=${encodeURIComponent(regionId)}` : '';
    return monitoringFetch<{ history: MonitoringHistoryPoint[] }>(`/api/monitoring/history${qs}`);
  },
  getTelemetry(regionId?: string) {
    const qs = regionId ? `?regionId=${encodeURIComponent(regionId)}` : '';
    return monitoringFetch<{ fetchedAt: string; records: NormalizedTelemetryRecord[] }>(
      `/api/monitoring/telemetry${qs}`
    );
  },
  getAdminLogs(token: string) {
    return monitoringFetch<{ logs: MonitoringSyncLog[] }>('/api/monitoring/logs', token);
  },
  getDistrictContext(districtId: string, token: string) {
    return monitoringFetch<DistrictMonitoringContext>(
      `/api/monitoring/district-context/${encodeURIComponent(districtId)}`,
      token
    );
  },
};
