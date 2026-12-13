import { useCallback, useEffect, useState } from 'react';
import type {
  DistrictMonitoringContext,
  MonitoringHistoryPoint,
  MonitoringOverviewResponse,
  MonitoringSyncLog,
  NormalizedTelemetryRecord,
} from '../types/monitoring';
import { monitoringApi } from '../services/monitoringApi';

export const LIVE_MONITORING_ENABLED = import.meta.env.VITE_ENABLE_LIVE_MONITORING !== 'false';

export function useLiveMonitoring(regionId: string, token: string | null, isSuperAdmin: boolean) {
  const [overview, setOverview] = useState<MonitoringOverviewResponse | null>(null);
  const [history, setHistory] = useState<MonitoringHistoryPoint[]>([]);
  const [telemetryRecords, setTelemetryRecords] = useState<NormalizedTelemetryRecord[]>([]);
  const [adminLogs, setAdminLogs] = useState<MonitoringSyncLog[]>([]);
  const [districtContext, setDistrictContext] = useState<DistrictMonitoringContext | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [autoRefreshEnabled, setAutoRefreshEnabled] = useState<boolean>(true);
  const [lastUiRefreshedAt, setLastUiRefreshedAt] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!LIVE_MONITORING_ENABLED) return;
    setLoading(true);
    setError(null);
    try {
      const [ov, hist, tel] = await Promise.all([
        monitoringApi.getOverview(regionId),
        monitoringApi.getHistory(regionId),
        monitoringApi.getTelemetry(),
      ]);
      setOverview(ov);
      setHistory(hist.history);
      setTelemetryRecords(tel.records);
      setLastUiRefreshedAt(new Date().toISOString());
      if (token && isSuperAdmin) {
        try {
          const logsRes = await monitoringApi.getAdminLogs(token);
          setAdminLogs(logsRes.logs);
        } catch {
          setAdminLogs([]);
        }
      } else {
        setAdminLogs([]);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load Live Monitoring Center data.');
    } finally {
      setLoading(false);
    }
  }, [regionId, token, isSuperAdmin]);

  useEffect(() => {
    void refresh();
    if (!LIVE_MONITORING_ENABLED || !autoRefreshEnabled) return;
    // Live UI poll every 30s reading backend's scheduled cache (never hits upstream directly)
    const timer = setInterval(() => {
      void refresh();
    }, 30_000);
    return () => clearInterval(timer);
  }, [refresh, autoRefreshEnabled]);

  const toggleAutoRefresh = useCallback(() => {
    setAutoRefreshEnabled((prev) => !prev);
  }, []);

  const loadDistrictContext = useCallback(
    async (districtId: string) => {
      if (!LIVE_MONITORING_ENABLED || !token) {
        setDistrictContext(null);
        return;
      }
      try {
        const ctx = await monitoringApi.getDistrictContext(districtId, token);
        setDistrictContext(ctx);
      } catch {
        setDistrictContext(null);
      }
    },
    [token]
  );

  return {
    enabled: LIVE_MONITORING_ENABLED,
    overview,
    history,
    telemetryRecords,
    adminLogs,
    districtContext,
    loading,
    error,
    autoRefreshEnabled,
    lastUiRefreshedAt,
    toggleAutoRefresh,
    refresh,
    loadDistrictContext,
  };
}
