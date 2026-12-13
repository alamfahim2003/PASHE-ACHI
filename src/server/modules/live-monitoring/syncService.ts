import type {
  AlertRecommendation,
  DistrictMonitoringContext,
  MonitoringEvent,
  MonitoringHistoryPoint,
  MonitoringOverviewResponse,
  MonitoringSyncLog,
  NormalizedTelemetryRecord,
  OfficialBulletinInput,
  ProviderConnectionStatus,
  ProviderId,
  ProviderSourceRecord,
} from '../../../modules/live-monitoring/types/monitoring';
import {
  computeLandslideSusceptibilityBatch,
  syncBmdWorkflow,
  syncFfwcBangladesh,
  syncGlofasFlood,
  syncNasaFirmsFire,
  syncOpenMeteoWeather,
  syncUsgsEarthquakes,
  type AdapterSyncResult,
} from './adapters.ts';
import {
  BANGLADESH_MONITORING_LOCATIONS,
  buildMultiHazardAssessments,
  computeFreshnessStatus,
  generateDeduplicatedAlertRecommendations,
} from './validators.ts';

function createInitialSources(): Map<ProviderId, ProviderSourceRecord> {
  const list: ProviderSourceRecord[] = [
    {
      id: 'open_meteo_weather',
      name: 'Open-Meteo Weather & Forecasts',
      nameBn: 'ওপেন-মেটিও আবহাওয়া ও পূর্বাভাস',
      hazards: ['flood', 'cyclone', 'heatwave', 'drought', 'lightning', 'severe_storm'],
      coverageEn: 'All 8 Bangladesh monitoring divisions & basins',
      coverageBn: 'বাংলাদেশের ৮টি প্রধান পর্যবেক্ষণ অঞ্চল',
      dataType: 'live_observation',
      docsUrl: 'https://open-meteo.com/en/docs',
      endpointInfo: 'https://api.open-meteo.com/v1/forecast',
      requiresCredentials: false,
      requiresAuthorization: false,
      enabled: true,
      refreshIntervalMinutes: 10,
      staleThresholdMinutes: 45,
      status: 'DISCONNECTED',
      lastSuccessfulFetch: null,
      lastAttemptedFetch: null,
      lastObservedAt: null,
      nextScheduledRefresh: null,
      freshnessStatus: 'UNKNOWN',
      consecutiveFailures: 0,
      lastError: null,
      latestSummaryEn: 'Awaiting initial synchronization...',
      latestSummaryBn: 'প্রাথমিক তথ্য হালনাগাদের অপেক্ষায়...',
      recordCount: 0,
    },
    {
      id: 'glofas_flood',
      name: 'Copernicus GloFAS v4 Flood Forecast',
      nameBn: 'কোপার্নিকাস GloFAS v4 বন্যা পূর্বাভাস মডেল',
      hazards: ['flood'],
      coverageEn: 'Surma–Kushiyara, Brahmaputra–Jamuna, Meghna & Coastal Basins',
      coverageBn: 'সুরমা-কুশিয়ারা, ব্রহ্মপুত্র-যমুনা ও মেঘনা অববাহিকা',
      dataType: 'model_forecast',
      docsUrl: 'https://global-flood.emergency.copernicus.eu/',
      endpointInfo: 'https://flood-api.open-meteo.com/v1/flood',
      requiresCredentials: false,
      requiresAuthorization: false,
      enabled: true,
      refreshIntervalMinutes: 30,
      staleThresholdMinutes: 180,
      status: 'DISCONNECTED',
      lastSuccessfulFetch: null,
      lastAttemptedFetch: null,
      lastObservedAt: null,
      nextScheduledRefresh: null,
      freshnessStatus: 'UNKNOWN',
      consecutiveFailures: 0,
      lastError: null,
      latestSummaryEn: 'Awaiting initial GloFAS hydrological model sync...',
      latestSummaryBn: 'GloFAS পূর্বাভাস মডেল হালনাগাদের অপেক্ষায়...',
      recordCount: 0,
    },
    {
      id: 'usgs_earthquake',
      name: 'USGS FDSN Earthquake Event Service',
      nameBn: 'USGS যাচাইকৃত ভূকম্পন পর্যবেক্ষণ',
      hazards: ['earthquake'],
      coverageEn: 'Bangladesh & Northeast India / Bay of Bengal (18°–28°N, 85°–96°E)',
      coverageBn: 'বাংলাদেশ ও পার্শ্ববর্তী আঞ্চলিক ভূকম্পন বলয়',
      dataType: 'live_observation',
      docsUrl: 'https://earthquake.usgs.gov/fdsnws/event/1/',
      endpointInfo: 'https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson',
      requiresCredentials: false,
      requiresAuthorization: false,
      enabled: true,
      refreshIntervalMinutes: 5,
      staleThresholdMinutes: 30,
      status: 'DISCONNECTED',
      lastSuccessfulFetch: null,
      lastAttemptedFetch: null,
      lastObservedAt: null,
      nextScheduledRefresh: null,
      freshnessStatus: 'UNKNOWN',
      consecutiveFailures: 0,
      lastError: null,
      latestSummaryEn: 'Awaiting USGS live seismic feed...',
      latestSummaryBn: 'USGS লাইভ ভূকম্পন তথ্যের অপেক্ষায়...',
      recordCount: 0,
    },
    {
      id: 'landslide_susceptibility',
      name: 'Landslide Terrain + 72h Rainfall Model',
      nameBn: 'ভূমিধস ঢাল ও ৭২ ঘণ্টা বৃষ্টিপাত মূল্যায়ন',
      hazards: ['landslide'],
      coverageEn: 'Bandarban, Chattogram, Cox’s Bazar & Sylhet hill slopes',
      coverageBn: 'বান্দরবান, চট্টগ্রাম, কক্সবাজার ও সিলেটের পাহাড়ি এলাকা',
      dataType: 'assessment_based',
      docsUrl: 'https://open-meteo.com/en/docs',
      endpointInfo: 'Derived from Open-Meteo 72h Rainfall + Terrain Slope Profile',
      requiresCredentials: false,
      requiresAuthorization: false,
      enabled: true,
      refreshIntervalMinutes: 15,
      staleThresholdMinutes: 60,
      status: 'DISCONNECTED',
      lastSuccessfulFetch: null,
      lastAttemptedFetch: null,
      lastObservedAt: null,
      nextScheduledRefresh: null,
      freshnessStatus: 'UNKNOWN',
      consecutiveFailures: 0,
      lastError: null,
      latestSummaryEn: 'Awaiting rainfall telemetry for slope susceptibility scoring...',
      latestSummaryBn: 'পাহাড়ি ঝুঁকি মূল্যায়নের জন্য বৃষ্টিপাতের তথ্যের অপেক্ষায়...',
      recordCount: 0,
    },
    {
      id: 'ffwc_bangladesh',
      name: 'Bangladesh FFWC (BWDB River Gauges)',
      nameBn: 'বাংলাদেশ বন্যা পূর্বাভাস ও সতর্কীকরণ কেন্দ্র (FFWC)',
      hazards: ['flood'],
      coverageEn: 'Official BWDB river water-level & danger-level stations',
      coverageBn: 'সরকারি পাউবো নদী পানি ও বিপৎসীমা স্টেশন',
      dataType: 'live_observation',
      docsUrl: 'https://ffwc.gov.bd/',
      endpointInfo: 'https://api.ffwc.gov.bd/data_load/stations/ (Auth Token Required)',
      requiresCredentials: true,
      requiresAuthorization: true,
      credentialEnvVar: 'FFWC_API_TOKEN',
      enabled: true,
      refreshIntervalMinutes: 15,
      staleThresholdMinutes: 90,
      status: 'CONFIGURATION_REQUIRED',
      lastSuccessfulFetch: null,
      lastAttemptedFetch: null,
      lastObservedAt: null,
      nextScheduledRefresh: null,
      freshnessStatus: 'UNKNOWN',
      consecutiveFailures: 0,
      lastError: null,
      latestSummaryEn: 'Requires authorized FFWC_API_TOKEN security header.',
      latestSummaryBn: 'অনুমোদিত FFWC_API_TOKEN প্রয়োজন।',
      recordCount: 0,
    },
    {
      id: 'bmd_bangladesh',
      name: 'Bangladesh Meteorological Department (BMD)',
      nameBn: 'বাংলাদেশ আবহাওয়া অধিদপ্তর (BMD)',
      hazards: ['cyclone', 'severe_storm', 'heatwave'],
      coverageEn: 'Official maritime & inland warnings via Human-Verified Bulletin Workflow',
      coverageBn: 'সরকারি সামুদ্রিক ও অভ্যন্তরীণ সতর্কতা (মানব-যাচাইকৃত বুলেটিন)',
      dataType: 'official_bulletin',
      docsUrl: 'https://bmd.gov.bd/',
      endpointInfo: 'https://bmd.gov.bd/ (Human-Verified Bulletin Workflow)',
      requiresCredentials: false,
      requiresAuthorization: true,
      enabled: true,
      refreshIntervalMinutes: 30,
      staleThresholdMinutes: 180,
      status: 'CONFIGURATION_REQUIRED',
      lastSuccessfulFetch: null,
      lastAttemptedFetch: null,
      lastObservedAt: null,
      nextScheduledRefresh: null,
      freshnessStatus: 'UNKNOWN',
      consecutiveFailures: 0,
      lastError: null,
      latestSummaryEn: 'No open automated JSON feed; human-verified BMD bulletin workflow active.',
      latestSummaryBn: 'স্বয়ংক্রিয় JSON ফিড অনুপলব্ধ; মানব-যাচাইকৃত বুলেটিন ওয়ার্কফ্লো সক্রিয়।',
      recordCount: 0,
    },
    {
      id: 'nasa_firms_fire',
      name: 'NASA FIRMS Satellite Fire Hotspots (VIIRS)',
      nameBn: 'নাসা FIRMS স্যাটেলাইট অগ্নি হটস্পট (VIIRS)',
      hazards: ['fire'],
      coverageEn: 'Bangladesh Satellite Bounding Box (88°–93°E, 20°–27°N)',
      coverageBn: 'বাংলাদেশ স্যাটেলাইট এলাকা (VIIRS তাপীয় শনাক্তকরণ)',
      dataType: 'satellite_detection',
      docsUrl: 'https://firms.modaps.eosdis.nasa.gov/',
      endpointInfo: 'https://firms.modaps.eosdis.nasa.gov/api/area/csv/{MAP_KEY}/VIIRS_SNPP_NRT/88,20,93,27/1',
      requiresCredentials: true,
      requiresAuthorization: false,
      credentialEnvVar: 'NASA_FIRMS_MAP_KEY',
      enabled: true,
      refreshIntervalMinutes: 15,
      staleThresholdMinutes: 90,
      status: 'CONFIGURATION_REQUIRED',
      lastSuccessfulFetch: null,
      lastAttemptedFetch: null,
      lastObservedAt: null,
      nextScheduledRefresh: null,
      freshnessStatus: 'UNKNOWN',
      consecutiveFailures: 0,
      lastError: null,
      latestSummaryEn: 'Set NASA_FIRMS_MAP_KEY to enable live VIIRS satellite hotspot ingestion.',
      latestSummaryBn: 'লাইভ VIIRS হটস্পটের জন্য NASA_FIRMS_MAP_KEY সেট করুন।',
      recordCount: 0,
    },
  ];
  return new Map(list.map((s) => [s.id, s]));
}

export class LiveMonitoringService {
  // Structured collections matching Section 15 (isolated from existing relief/disaster collections)
  private monitoring_sources: Map<ProviderId, ProviderSourceRecord> = createInitialSources();
  private monitoring_telemetry: Map<ProviderId, NormalizedTelemetryRecord[]> = new Map();
  private monitoring_events: Map<ProviderId, MonitoringEvent[]> = new Map();
  private humanBulletins: MonitoringEvent[] = [];
  private monitoring_logs: MonitoringSyncLog[] = [];
  private monitoring_history: MonitoringHistoryPoint[] = [];

  private timers: Map<ProviderId, NodeJS.Timeout> = new Map();
  private inFlight: Set<ProviderId> = new Set();
  private schedulerActive = false;

  private readonly adapterOverrides?: Partial<Record<ProviderId, () => Promise<AdapterSyncResult>>>;

  constructor(
    adapterOverrides?: Partial<Record<ProviderId, () => Promise<AdapterSyncResult>>>
  ) {
    this.adapterOverrides = adapterOverrides;
  }

  public startScheduler(): void {
    if (this.schedulerActive) return;
    this.schedulerActive = true;

    // Trigger non-blocking initial sync right after boot so dashboard populates automatically
    void this.syncAll('startup').catch(() => {
      // Never allow monitoring startup failures to impact the main server
    });

    for (const source of this.monitoring_sources.values()) {
      this.scheduleProvider(source.id);
    }
  }

  public stopScheduler(): void {
    this.schedulerActive = false;
    for (const timer of this.timers.values()) {
      clearInterval(timer);
    }
    this.timers.clear();
  }

  private scheduleProvider(id: ProviderId): void {
    const existing = this.timers.get(id);
    if (existing) clearInterval(existing);
    const source = this.monitoring_sources.get(id);
    if (!source || !source.enabled || !this.schedulerActive) return;

    const intervalMs = Math.max(1, source.refreshIntervalMinutes) * 60_000;
    source.nextScheduledRefresh = new Date(Date.now() + intervalMs).toISOString();
    const timer = setInterval(() => {
      void this.syncProvider(id, 'scheduler').catch(() => {
        // Isolated scheduler fault handling
      });
    }, intervalMs);
    // Avoid blocking graceful Node shutdown
    if (typeof timer.unref === 'function') timer.unref();
    this.timers.set(id, timer);
  }

  public async syncAll(trigger: 'startup' | 'manual' | 'scheduler' = 'manual', actorName?: string): Promise<void> {
    // Run primary providers first so landslide susceptibility consumes fresh rainfall
    await Promise.allSettled([
      this.syncProvider('open_meteo_weather', trigger, actorName),
      this.syncProvider('glofas_flood', trigger, actorName),
      this.syncProvider('usgs_earthquake', trigger, actorName),
      this.syncProvider('ffwc_bangladesh', trigger, actorName),
      this.syncProvider('bmd_bangladesh', trigger, actorName),
      this.syncProvider('nasa_firms_fire', trigger, actorName),
    ]);
    await this.syncProvider('landslide_susceptibility', trigger, actorName);
  }

  public async syncProvider(
    id: ProviderId,
    trigger: 'startup' | 'manual' | 'scheduler' = 'manual',
    actorName?: string
  ): Promise<ProviderSourceRecord> {
    const source = this.monitoring_sources.get(id);
    if (!source) {
      throw new Error(`Unknown monitoring provider: ${id}`);
    }
    if (!source.enabled) {
      return { ...source };
    }
    if (this.inFlight.has(id)) {
      return { ...source };
    }

    this.inFlight.add(id);
    const startedMs = Date.now();
    const attemptedAt = new Date(startedMs).toISOString();
    source.lastAttemptedFetch = attemptedAt;

    try {
      const result = await this.executeAdapter(id);
      const durationMs = Date.now() - startedMs;
      const hasPriorTelemetry = (this.monitoring_telemetry.get(id)?.length ?? 0) > 0;

      if (result.status === 'CONNECTED' || result.status === 'DEGRADED') {
        source.status = result.status;
        source.lastSuccessfulFetch = attemptedAt;
        source.lastObservedAt = result.observedAt ?? source.lastObservedAt;
        source.consecutiveFailures = 0;
        source.lastError = result.error;
        source.latestSummaryEn = result.summaryEn;
        source.latestSummaryBn = result.summaryBn;
        source.freshnessStatus = computeFreshnessStatus(
          result.observedAt ?? attemptedAt,
          source.staleThresholdMinutes
        );
        if (result.telemetryRecords.length > 0) {
          this.monitoring_telemetry.set(id, result.telemetryRecords);
          source.recordCount = result.telemetryRecords.length;
          this.appendHistorySnapshot(id, result.telemetryRecords, attemptedAt);
        }
        this.monitoring_events.set(id, result.events);
      } else if (result.status === 'CONFIGURATION_REQUIRED') {
        source.status = 'CONFIGURATION_REQUIRED';
        source.lastError = result.error;
        source.latestSummaryEn = result.summaryEn;
        source.latestSummaryBn = result.summaryBn;
        source.freshnessStatus = result.events.length > 0 ? 'FRESH' : 'UNKNOWN';
        if (id === 'bmd_bangladesh') {
          this.monitoring_events.set(id, result.events);
          source.recordCount = result.events.length;
        }
      } else {
        // Provider failed: NEVER invent fake values! Retain last known valid record with STALE status.
        source.consecutiveFailures += 1;
        source.lastError = result.error || 'Provider fetch failed.';
        if (hasPriorTelemetry) {
          source.status = 'STALE';
          source.freshnessStatus = 'STALE';
          const prior = this.monitoring_telemetry.get(id) || [];
          this.monitoring_telemetry.set(
            id,
            prior.map((rec) => ({ ...rec, freshness_status: 'STALE' }))
          );
          source.latestSummaryEn = `Sync failed (${source.consecutiveFailures}x); retaining last valid record marked STALE.`;
          source.latestSummaryBn = `হালনাগাদ ব্যর্থ (${source.consecutiveFailures}x); পূর্বের যাচাইকৃত তথ্য STALE হিসেবে সংরক্ষিত।`;
        } else {
          source.status = 'UNAVAILABLE';
          source.freshnessStatus = 'UNKNOWN';
          source.latestSummaryEn = result.summaryEn;
          source.latestSummaryBn = result.summaryBn;
        }
      }

      if (this.schedulerActive) {
        source.nextScheduledRefresh = new Date(
          Date.now() + source.refreshIntervalMinutes * 60_000
        ).toISOString();
      }

      this.appendLog({
        id: `mlog-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: attemptedAt,
        provider_id: id,
        trigger,
        actorName,
        status: source.status,
        validationStatus: result.validationStatus,
        recordsIngested: result.telemetryRecords.length + result.events.length,
        durationMs,
        message: result.error || result.summaryEn,
      });

      // Recompute landslide susceptibility automatically after Open-Meteo updates
      if (id === 'open_meteo_weather' && (source.status === 'CONNECTED' || source.status === 'DEGRADED')) {
        await this.syncProvider('landslide_susceptibility', trigger, actorName);
      }

      return { ...source };
    } catch (err: any) {
      const durationMs = Date.now() - startedMs;
      const errMessage = err?.message || 'Unexpected provider adapter exception.';
      source.consecutiveFailures += 1;
      source.lastError = errMessage;
      const hasPrior = (this.monitoring_telemetry.get(id)?.length ?? 0) > 0;
      source.status = hasPrior ? 'STALE' : 'UNAVAILABLE';
      source.freshnessStatus = hasPrior ? 'STALE' : 'UNKNOWN';
      this.appendLog({
        id: `mlog-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: attemptedAt,
        provider_id: id,
        trigger,
        actorName,
        status: source.status,
        validationStatus: 'FETCH_FAILED',
        recordsIngested: 0,
        durationMs,
        message: errMessage,
      });
      return { ...source };
    } finally {
      this.inFlight.delete(id);
    }
  }

  private async executeAdapter(id: ProviderId): Promise<AdapterSyncResult> {
    const custom = this.adapterOverrides?.[id];
    if (custom) return custom();

    switch (id) {
      case 'open_meteo_weather':
        return syncOpenMeteoWeather();
      case 'glofas_flood':
        return syncGlofasFlood();
      case 'usgs_earthquake':
        return syncUsgsEarthquakes();
      case 'ffwc_bangladesh':
        return syncFfwcBangladesh();
      case 'bmd_bangladesh':
        return syncBmdWorkflow(this.humanBulletins);
      case 'nasa_firms_fire':
        return syncNasaFirmsFire();
      case 'landslide_susceptibility':
        return computeLandslideSusceptibilityBatch(this.monitoring_telemetry.get('open_meteo_weather') || []);
    }
  }

  private appendHistorySnapshot(
    providerId: ProviderId,
    records: NormalizedTelemetryRecord[],
    timestamp: string
  ): void {
    if (providerId !== 'open_meteo_weather' && providerId !== 'glofas_flood') return;
    for (const rec of records) {
      this.monitoring_history.unshift({
        id: `mhist-${Date.now()}-${rec.location.regionId}-${Math.random().toString(36).slice(2, 5)}`,
        timestamp,
        regionId: rec.location.regionId,
        provider_id: providerId,
        temperatureC: typeof rec.metrics.temperatureC === 'number' ? rec.metrics.temperatureC : null,
        rainfall24hMm: typeof rec.metrics.rainfall24hMm === 'number' ? rec.metrics.rainfall24hMm : null,
        windSpeedKmh: typeof rec.metrics.windSpeedKmh === 'number' ? rec.metrics.windSpeedKmh : null,
        riverDischargeM3s: typeof rec.metrics.riverDischargeM3s === 'number' ? rec.metrics.riverDischargeM3s : null,
        freshness_status: rec.freshness_status,
      });
    }
    if (this.monitoring_history.length > 240) {
      this.monitoring_history.length = 240;
    }
  }

  private appendLog(log: MonitoringSyncLog): void {
    this.monitoring_logs.unshift(log);
    if (this.monitoring_logs.length > 200) {
      this.monitoring_logs.length = 200;
    }
  }

  public updateProviderConfig(
    id: ProviderId,
    patch: { enabled?: boolean; refreshIntervalMinutes?: number },
    actorName: string
  ): ProviderSourceRecord {
    const source = this.monitoring_sources.get(id);
    if (!source) throw new Error(`Unknown provider: ${id}`);
    if (typeof patch.enabled === 'boolean') {
      source.enabled = patch.enabled;
      if (!patch.enabled) {
        source.status = 'DISCONNECTED';
        source.nextScheduledRefresh = null;
      }
    }
    if (
      typeof patch.refreshIntervalMinutes === 'number' &&
      Number.isFinite(patch.refreshIntervalMinutes) &&
      patch.refreshIntervalMinutes >= 2 &&
      patch.refreshIntervalMinutes <= 180
    ) {
      source.refreshIntervalMinutes = Math.round(patch.refreshIntervalMinutes);
    }
    this.scheduleProvider(id);
    this.appendLog({
      id: `mlog-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      provider_id: id,
      trigger: 'manual',
      actorName,
      status: source.status,
      validationStatus: 'VALID',
      recordsIngested: 0,
      durationMs: 0,
      message: `Configuration updated by ${actorName}: enabled=${source.enabled}, interval=${source.refreshIntervalMinutes}m`,
    });
    return { ...source };
  }

  public addOfficialBulletin(input: OfficialBulletinInput, actorName: string): MonitoringEvent {
    const nowIso = new Date().toISOString();
    const loc =
      BANGLADESH_MONITORING_LOCATIONS.find((l) => l.id === input.regionId) ||
      BANGLADESH_MONITORING_LOCATIONS[0];
    const providerId: ProviderId = input.agency === 'FFWC' ? 'ffwc_bangladesh' : 'bmd_bangladesh';
    const validHours = Math.max(1, Math.min(168, Number(input.validHours) || 24));
    const safeUrl =
      input.sourceUrl && /^https:\/\/(bmd\.gov\.bd|ffwc\.gov\.bd|ddm\.gov\.bd)/i.test(input.sourceUrl)
        ? input.sourceUrl
        : input.agency === 'FFWC'
          ? 'https://ffwc.gov.bd/'
          : 'https://bmd.gov.bd/';

    const ev: MonitoringEvent = {
      id: `bul-${input.agency.toLowerCase()}-${Date.now()}`,
      provider_id: providerId,
      hazard_type: input.hazard,
      severity: input.severity,
      titleEn: `[${input.agency} Bulletin #${input.bulletinNumber}] ${input.titleEn}`,
      titleBn: `[${input.agency} বুলেটিন #${input.bulletinNumber}] ${input.titleBn || input.titleEn}`,
      locationName: loc.nameEn,
      regionId: loc.id,
      lat: loc.lat,
      lng: loc.lng,
      observed_at: nowIso,
      fetched_at: nowIso,
      valid_until: new Date(Date.now() + validHours * 3_600_000).toISOString(),
      data_type: 'official_bulletin',
      verification_status: 'Human-Verified Bulletin',
      source_name: `${input.agency} Official Bulletin (Logged by ${actorName})`,
      source_url: safeUrl,
      evidence: input.summaryEn,
    };

    this.humanBulletins.unshift(ev);
    const bmdSource = this.monitoring_sources.get('bmd_bangladesh');
    if (bmdSource && providerId === 'bmd_bangladesh') {
      this.monitoring_events.set('bmd_bangladesh', this.humanBulletins.filter((b) => b.provider_id === 'bmd_bangladesh'));
      bmdSource.recordCount = this.humanBulletins.filter((b) => b.provider_id === 'bmd_bangladesh').length;
      bmdSource.lastObservedAt = nowIso;
    }

    this.appendLog({
      id: `mlog-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: nowIso,
      provider_id: providerId,
      trigger: 'manual',
      actorName,
      status: this.monitoring_sources.get(providerId)?.status ?? 'CONFIGURATION_REQUIRED',
      validationStatus: 'VALID',
      recordsIngested: 1,
      durationMs: 0,
      message: `Human-verified ${input.agency} bulletin #${input.bulletinNumber} logged by ${actorName}.`,
    });

    return ev;
  }

  private refreshFreshnessStates(): ProviderSourceRecord[] {
    const nowMs = Date.now();
    const sources: ProviderSourceRecord[] = [];
    for (const src of this.monitoring_sources.values()) {
      if (src.status === 'CONNECTED' || src.status === 'DEGRADED') {
        const fresh = computeFreshnessStatus(
          src.lastSuccessfulFetch ?? src.lastObservedAt,
          src.staleThresholdMinutes,
          nowMs
        );
        src.freshnessStatus = fresh;
        if (fresh === 'STALE' || fresh === 'EXPIRED') {
          src.status = 'STALE';
        }
      }
      sources.push({ ...src });
    }
    return sources;
  }

  public getSources(): ProviderSourceRecord[] {
    return this.refreshFreshnessStates();
  }

  public getSourceDetail(id: ProviderId): {
    source: ProviderSourceRecord;
    telemetry: NormalizedTelemetryRecord[];
    events: MonitoringEvent[];
    recentLogs: MonitoringSyncLog[];
  } | null {
    const src = this.refreshFreshnessStates().find((s) => s.id === id);
    if (!src) return null;
    return {
      source: src,
      telemetry: this.monitoring_telemetry.get(id) || [],
      events: this.monitoring_events.get(id) || [],
      recentLogs: this.monitoring_logs.filter((l) => l.provider_id === id).slice(0, 15),
    };
  }

  public getAllTelemetry(regionId?: string): NormalizedTelemetryRecord[] {
    const all: NormalizedTelemetryRecord[] = [];
    for (const recs of this.monitoring_telemetry.values()) {
      for (const r of recs) {
        if (!regionId || r.location.regionId === regionId || r.location.regionId === 'national') {
          all.push(r);
        }
      }
    }
    return all;
  }

  public getAllEvents(hazard?: string): MonitoringEvent[] {
    const merged: MonitoringEvent[] = [...this.humanBulletins];
    const seen = new Set(merged.map((e) => e.id));
    for (const list of this.monitoring_events.values()) {
      for (const ev of list) {
        if (!seen.has(ev.id)) {
          seen.add(ev.id);
          merged.push(ev);
        }
      }
    }
    merged.sort((a, b) => Date.parse(b.observed_at) - Date.parse(a.observed_at));
    if (hazard && hazard !== 'all') {
      return merged.filter((e) => e.hazard_type === hazard);
    }
    return merged;
  }

  public getHistory(regionId?: string): MonitoringHistoryPoint[] {
    if (regionId && regionId !== 'all') {
      return this.monitoring_history.filter((h) => h.regionId === regionId).slice(0, 80);
    }
    return this.monitoring_history.slice(0, 80);
  }

  public getLogs(): MonitoringSyncLog[] {
    return this.monitoring_logs.slice(0, 100);
  }

  public getHealth(): {
    status: 'HEALTHY' | 'DEGRADED' | 'OFFLINE';
    schedulerActive: boolean;
    checkedAt: string;
    sources: Array<{
      id: ProviderId;
      status: ProviderConnectionStatus;
      freshness: string;
      lastSuccessfulFetch: string | null;
      consecutiveFailures: number;
    }>;
  } {
    const sources = this.refreshFreshnessStates();
    const connected = sources.filter((s) => s.status === 'CONNECTED').length;
    const status = connected >= 2 ? 'HEALTHY' : connected >= 1 ? 'DEGRADED' : 'OFFLINE';
    return {
      status,
      schedulerActive: this.schedulerActive,
      checkedAt: new Date().toISOString(),
      sources: sources.map((s) => ({
        id: s.id,
        status: s.status,
        freshness: s.freshnessStatus,
        lastSuccessfulFetch: s.lastSuccessfulFetch,
        consecutiveFailures: s.consecutiveFailures,
      })),
    };
  }

  public getOverview(regionId: string = 'sylhet'): MonitoringOverviewResponse {
    const sources = this.refreshFreshnessStates();
    const profile =
      BANGLADESH_MONITORING_LOCATIONS.find((l) => l.id === regionId) ||
      BANGLADESH_MONITORING_LOCATIONS[0];
    const nowIso = new Date().toISOString();

    const weatherRec = (this.monitoring_telemetry.get('open_meteo_weather') || []).find(
      (r) => r.location.regionId === profile.id
    );
    const glofasRec = (this.monitoring_telemetry.get('glofas_flood') || []).find(
      (r) => r.location.regionId === profile.id
    );
    const landslideRec = (this.monitoring_telemetry.get('landslide_susceptibility') || []).find(
      (r) => r.location.regionId === profile.id
    );
    const events = this.getAllEvents();
    const assessments = buildMultiHazardAssessments(profile, weatherRec, glofasRec, landslideRec, events, nowIso);
    const alertRecommendations = generateDeduplicatedAlertRecommendations(assessments, events, nowIso);

    const connectedSources = sources.filter((s) => s.status === 'CONNECTED').length;
    const staleSources = sources.filter((s) => s.status === 'STALE').length;
    const unavailableSources = sources.filter(
      (s) => s.status === 'UNAVAILABLE' || s.status === 'DISCONNECTED'
    ).length;
    const attentionSources = sources.filter(
      (s) => s.status === 'DEGRADED' || s.status === 'STALE' || s.status === 'CONFIGURATION_REQUIRED' || s.status === 'UNAVAILABLE'
    ).length;

    const latestSyncAt =
      sources
        .map((s) => s.lastSuccessfulFetch)
        .filter((d): d is string => Boolean(d))
        .sort()
        .pop() ?? null;

    return {
      enabled: true,
      schedulerActive: this.schedulerActive,
      selectedRegionId: profile.id,
      latestSyncAt,
      summary: {
        totalSources: sources.length,
        connectedSources,
        attentionSources,
        staleSources,
        unavailableSources,
      },
      sources,
      assessments,
      events,
      alertRecommendations,
    };
  }

  public getDistrictContext(districtId: string): DistrictMonitoringContext {
    const overview = this.getOverview(districtId);
    const profile =
      BANGLADESH_MONITORING_LOCATIONS.find((l) => l.id === districtId) ||
      BANGLADESH_MONITORING_LOCATIONS[0];
    const weatherRec = (this.monitoring_telemetry.get('open_meteo_weather') || []).find(
      (r) => r.location.regionId === profile.id
    );
    const glofasRec = (this.monitoring_telemetry.get('glofas_flood') || []).find(
      (r) => r.location.regionId === profile.id
    );

    const elevatedHazards = overview.assessments.filter(
      (a) => a.riskLevel === 'HIGH' || a.riskLevel === 'SEVERE' || a.riskLevel === 'CRITICAL'
    );
    const activeWarnings = overview.alertRecommendations.filter(
      (r) => r.regionId === profile.id || r.regionId === 'national'
    );

    const prioritizationNoteEn =
      elevatedHazards.length > 0
        ? `Live telemetry indicates elevated ${elevatedHazards.map((h) => h.nameEn).join(', ')} risk in ${profile.nameEn}. Prioritize vulnerable families in low-lying unions during officer review (human approval still required).`
        : `Live weather & river model feeds show baseline conditions in ${profile.nameEn}. Continue standard officer verification queue.`;
    const prioritizationNoteBn =
      elevatedHazards.length > 0
        ? `লাইভ তথ্যে ${profile.nameBn} এলাকায় ${elevatedHazards.map((h) => h.nameBn).join(', ')} ঝুঁকি বৃদ্ধি পেয়েছে। যাচাইয়ের সময় ঝুঁকিপূর্ণ পরিবারগুলোকে অগ্রাধিকার দিন (চূড়ান্ত অনুমোদন কর্মকর্তার)।`
        : `${profile.nameBn} এলাকায় বর্তমানে স্বাভাবিক পর্যবেক্ষণ পরিস্থিতি বিরাজ করছে।`;

    return {
      districtId: profile.id,
      districtNameEn: profile.nameEn,
      checkedAt: new Date().toISOString(),
      activeWarnings,
      elevatedHazards,
      liveMetrics: {
        temperatureC: typeof weatherRec?.metrics.temperatureC === 'number' ? weatherRec.metrics.temperatureC : null,
        humidityPct: typeof weatherRec?.metrics.humidityPct === 'number' ? weatherRec.metrics.humidityPct : null,
        rainfall24hMm: typeof weatherRec?.metrics.rainfall24hMm === 'number' ? weatherRec.metrics.rainfall24hMm : null,
        rainfall72hMm: typeof weatherRec?.metrics.rainfall72hMm === 'number' ? weatherRec.metrics.rainfall72hMm : null,
        windSpeedKmh: typeof weatherRec?.metrics.windSpeedKmh === 'number' ? weatherRec.metrics.windSpeedKmh : null,
        windGustKmh: typeof weatherRec?.metrics.windGustKmh === 'number' ? weatherRec.metrics.windGustKmh : null,
        riverDischargeM3s: typeof glofasRec?.metrics.riverDischargeM3s === 'number' ? glofasRec.metrics.riverDischargeM3s : null,
        riverDischargeMedianM3s:
          typeof glofasRec?.metrics.riverDischargeMedianM3s === 'number' ? glofasRec.metrics.riverDischargeMedianM3s : null,
        observedAt: weatherRec?.observed_at ?? glofasRec?.observed_at ?? null,
        freshness: weatherRec?.freshness_status ?? 'UNKNOWN',
      },
      prioritizationNoteEn,
      prioritizationNoteBn,
    };
  }
}
