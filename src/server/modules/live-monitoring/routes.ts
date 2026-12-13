import type { Express, Request, Response } from 'express';
import type {
  ExtendedHazardType,
  MonitoringRiskLevel,
  ProviderId,
} from '../../../modules/live-monitoring/types/monitoring';
import type { ReliefUserSession } from '../../../types/relief';
import { LiveMonitoringService } from './syncService.ts';

const VALID_PROVIDER_IDS = new Set<ProviderId>([
  'open_meteo_weather',
  'glofas_flood',
  'usgs_earthquake',
  'ffwc_bangladesh',
  'bmd_bangladesh',
  'nasa_firms_fire',
  'landslide_susceptibility',
]);

const VALID_HAZARDS = new Set<ExtendedHazardType>([
  'flood',
  'cyclone',
  'earthquake',
  'landslide',
  'fire',
  'heatwave',
  'drought',
  'lightning',
  'severe_storm',
  'industrial_accident',
  'chemical_leakage',
  'disease_outbreak',
]);

const VALID_SEVERITIES = new Set<Exclude<MonitoringRiskLevel, 'UNAVAILABLE'>>([
  'LOW',
  'MODERATE',
  'HIGH',
  'SEVERE',
  'CRITICAL',
]);

export function registerLiveMonitoringRoutes(
  app: Express,
  resolveUserFromRequest: (req: Request) => ReliefUserSession | null,
  checkRateLimit: (ip: string, limit?: number, windowMs?: number) => boolean
): LiveMonitoringService {
  const service = new LiveMonitoringService();
  service.startScheduler();

  // 1. Public-safe overview (aggregated telemetry & provider health; zero private citizen data)
  app.get('/api/monitoring/overview', (req, res) => {
    const regionId = typeof req.query.regionId === 'string' ? req.query.regionId : 'sylhet';
    return res.json(service.getOverview(regionId));
  });

  // 2. All configured sources & real connection statuses
  app.get('/api/monitoring/sources', (_req, res) => {
    return res.json({
      checkedAt: new Date().toISOString(),
      sources: service.getSources(),
    });
  });

  // 3. Single provider detail + latest normalized records + recent status logs
  app.get('/api/monitoring/sources/:id', (req, res) => {
    const id = req.params.id as ProviderId;
    if (!VALID_PROVIDER_IDS.has(id)) {
      return res.status(404).json({ error: 'Monitoring provider not found.' });
    }
    const detail = service.getSourceDetail(id);
    if (!detail) return res.status(404).json({ error: 'Monitoring provider not found.' });
    // Redact detailed operator actor names if caller is not super_admin
    const user = resolveUserFromRequest(req);
    const logs =
      user?.role === 'super_admin'
        ? detail.recentLogs
        : detail.recentLogs.map(({ actorName: _omit, ...rest }) => rest);
    return res.json({ ...detail, recentLogs: logs });
  });

  // 4. Privileged manual sync trigger (district_officer or super_admin only)
  app.post('/api/monitoring/sources/:id/sync', async (req: Request, res: Response) => {
    const user = resolveUserFromRequest(req);
    if (!user || (user.role !== 'super_admin' && user.role !== 'district_officer')) {
      return res.status(403).json({
        error: 'Authorized District Relief Officer or Super Admin sign-in is required to trigger live provider sync.',
      });
    }
    const ip = req.ip || 'local';
    if (!checkRateLimit(`mon-sync:${ip}`, 15, 60_000)) {
      return res.status(429).json({ error: 'Manual sync rate limit reached. Wait a moment.' });
    }

    const id = req.params.id;
    if (id === 'all') {
      await service.syncAll('manual', user.name);
      return res.json({ synced: 'all', sources: service.getSources() });
    }
    if (!VALID_PROVIDER_IDS.has(id as ProviderId)) {
      return res.status(404).json({ error: 'Monitoring provider not found.' });
    }
    const updated = await service.syncProvider(id as ProviderId, 'manual', user.name);
    return res.json({ synced: id, source: updated });
  });

  // 5. Super Admin provider configuration (enable/disable or refresh interval)
  app.post('/api/monitoring/sources/:id/config', (req: Request, res: Response) => {
    const user = resolveUserFromRequest(req);
    if (!user || user.role !== 'super_admin') {
      return res.status(403).json({
        error: 'Only Super Admin can modify data provider configuration and sync intervals.',
      });
    }
    const id = req.params.id as ProviderId;
    if (!VALID_PROVIDER_IDS.has(id)) {
      return res.status(404).json({ error: 'Monitoring provider not found.' });
    }
    const { enabled, refreshIntervalMinutes } = req.body ?? {};
    const updated = service.updateProviderConfig(
      id,
      {
        enabled: typeof enabled === 'boolean' ? enabled : undefined,
        refreshIntervalMinutes:
          typeof refreshIntervalMinutes === 'number' ? refreshIntervalMinutes : undefined,
      },
      user.name
    );
    return res.json({ source: updated });
  });

  // 6. Human-Verified Official Bulletin Workflow (BMD / FFWC / DDM — officer or super_admin only)
  app.post('/api/monitoring/bulletins', (req: Request, res: Response) => {
    const user = resolveUserFromRequest(req);
    if (!user || (user.role !== 'super_admin' && user.role !== 'district_officer')) {
      return res.status(403).json({
        error: 'Only authorized District Officers or Super Admins can log human-verified official bulletins.',
      });
    }
    const { agency, hazard, regionId, severity, bulletinNumber, titleEn, titleBn, summaryEn, validHours, sourceUrl } =
      req.body ?? {};
    if (
      (agency !== 'BMD' && agency !== 'FFWC' && agency !== 'DDM') ||
      !VALID_HAZARDS.has(hazard) ||
      !VALID_SEVERITIES.has(severity) ||
      typeof bulletinNumber !== 'string' ||
      bulletinNumber.trim().length === 0 ||
      typeof titleEn !== 'string' ||
      titleEn.trim().length < 5 ||
      typeof summaryEn !== 'string' ||
      summaryEn.trim().length < 8
    ) {
      return res.status(400).json({
        error: 'Provide valid agency (BMD/FFWC/DDM), hazard, severity, bulletin number, title, and summary.',
      });
    }
    const event = service.addOfficialBulletin(
      {
        agency,
        hazard,
        regionId: typeof regionId === 'string' ? regionId : 'sylhet',
        severity,
        bulletinNumber: bulletinNumber.trim().slice(0, 40),
        titleEn: titleEn.trim().slice(0, 140),
        titleBn: typeof titleBn === 'string' ? titleBn.trim().slice(0, 140) : undefined,
        summaryEn: summaryEn.trim().slice(0, 500),
        validHours: typeof validHours === 'number' ? validHours : 24,
        sourceUrl: typeof sourceUrl === 'string' ? sourceUrl.trim() : undefined,
      },
      user.name
    );
    return res.status(201).json({ event });
  });

  // 7. Normalized telemetry records
  app.get('/api/monitoring/telemetry', (req, res) => {
    const regionId = typeof req.query.regionId === 'string' ? req.query.regionId : undefined;
    return res.json({
      fetchedAt: new Date().toISOString(),
      records: service.getAllTelemetry(regionId),
    });
  });

  // 8. Monitoring hazard events (earthquakes, satellite hotspots, threshold events, official bulletins)
  app.get('/api/monitoring/events', (req, res) => {
    const hazard = typeof req.query.hazard === 'string' ? req.query.hazard : undefined;
    return res.json({
      fetchedAt: new Date().toISOString(),
      events: service.getAllEvents(hazard),
    });
  });

  // 9. Historical monitoring snapshots
  app.get('/api/monitoring/history', (req, res) => {
    const regionId = typeof req.query.regionId === 'string' ? req.query.regionId : undefined;
    return res.json({
      history: service.getHistory(regionId),
    });
  });

  // 10. System monitoring health
  app.get('/api/monitoring/health', (_req, res) => {
    return res.json(service.getHealth());
  });

  // 11. Sensitive sync logs (Super Admin only)
  app.get('/api/monitoring/logs', (req, res) => {
    const user = resolveUserFromRequest(req);
    if (!user || user.role !== 'super_admin') {
      return res.status(403).json({
        error: 'Super Admin authentication is required to view detailed provider synchronization logs.',
      });
    }
    return res.json({ logs: service.getLogs() });
  });

  // 12. Supplementary district monitoring context for District Relief Officers & Super Admins
  app.get('/api/monitoring/district-context/:districtId', (req, res) => {
    const user = resolveUserFromRequest(req);
    if (!user || (user.role !== 'super_admin' && user.role !== 'district_officer')) {
      return res.status(403).json({ error: 'Authorized District Officer or Super Admin session required.' });
    }
    const districtId = req.params.districtId;
    if (user.role === 'district_officer' && !user.assignedDistrictIds.includes(districtId)) {
      return res.status(403).json({ error: 'District isolation enforced: you are not assigned to this district.' });
    }
    return res.json(service.getDistrictContext(districtId));
  });

  return service;
}
