import type {
  MonitoringEvent,
  NormalizedTelemetryRecord,
  ProviderConnectionStatus,
  ValidationStatus,
} from '../../../modules/live-monitoring/types/monitoring';
import {
  BANGLADESH_MONITORING_LOCATIONS,
  buildLandslideSusceptibilityRecord,
  parseNasaFirmsCsv,
  validateAndNormalizeGlofasFlood,
  validateAndNormalizeOpenMeteoWeather,
  validateAndNormalizeUsgsEvents,
} from './validators.ts';

export interface AdapterSyncResult {
  status: ProviderConnectionStatus;
  validationStatus: ValidationStatus;
  telemetryRecords: NormalizedTelemetryRecord[];
  events: MonitoringEvent[];
  observedAt: string | null;
  error: string | null;
  summaryEn: string;
  summaryBn: string;
}

// Strict outbound SSRF host allowlist for live disaster data providers
const ALLOWED_PROVIDER_HOSTS = new Set([
  'api.open-meteo.com',
  'flood-api.open-meteo.com',
  'earthquake.usgs.gov',
  'firms.modaps.eosdis.nasa.gov',
]);

function isAllowedProviderUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (ALLOWED_PROVIDER_HOSTS.has(parsed.hostname)) return true;
    if (parsed.hostname === 'ffwc.gov.bd' || parsed.hostname.endsWith('.ffwc.gov.bd')) return true;
    return false;
  } catch {
    return false;
  }
}

async function fetchWithRetry(
  url: string,
  options: RequestInit = {},
  timeoutMs = 7000,
  retries = 1
): Promise<Response> {
  if (!isAllowedProviderUrl(url)) {
    throw new Error('Blocked outbound URL outside allowlisted disaster telemetry domains.');
  }
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch(url, {
        ...options,
        signal: controller.signal,
        headers: {
          'User-Agent': 'PASHE-ACHI-AI-LiveMonitor/1.0',
          ...(options.headers || {}),
        },
      });
      clearTimeout(timer);
      if (resp.status >= 500 && attempt < retries) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
        continue;
      }
      return resp;
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Upstream provider fetch failed');
}

export async function syncOpenMeteoWeather(): Promise<AdapterSyncResult> {
  const fetchedAt = new Date().toISOString();
  const records: NormalizedTelemetryRecord[] = [];
  const events: MonitoringEvent[] = [];
  let failedCount = 0;

  // Batch 4 stations at a time with 2 retries to avoid burst throttling on Open-Meteo
  for (let i = 0; i < BANGLADESH_MONITORING_LOCATIONS.length; i += 4) {
    const batch = BANGLADESH_MONITORING_LOCATIONS.slice(i, i + 4);
    await Promise.all(
      batch.map(async (loc) => {
        const url =
          `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lng}` +
          `&current=temperature_2m,relative_humidity_2m,precipitation,rain,wind_speed_10m,wind_direction_10m,wind_gusts_10m,surface_pressure` +
          `&daily=precipitation_sum,temperature_2m_max,wind_speed_10m_max&past_days=3&forecast_days=5&timezone=Asia%2FDhaka`;
        try {
          const resp = await fetchWithRetry(url, { headers: { Accept: 'application/json' } }, 10_000, 2);
          if (!resp.ok) {
            failedCount += 1;
            return;
          }
          const json = await resp.json();
        const normalized = validateAndNormalizeOpenMeteoWeather(
          json,
          { regionId: loc.id, nameEn: loc.nameEn, nameBn: loc.nameBn, lat: loc.lat, lng: loc.lng },
          fetchedAt,
          url
        );
        if (!normalized) {
          failedCount += 1;
          return;
        }
        records.push(normalized);

        // Emit threshold-based weather event only when real validated metrics cross thresholds
        const gust = typeof normalized.metrics.windGustKmh === 'number' ? normalized.metrics.windGustKmh : 0;
        const rain24h = typeof normalized.metrics.rainfall24hMm === 'number' ? normalized.metrics.rainfall24hMm : 0;
        const temp = typeof normalized.metrics.temperatureC === 'number' ? normalized.metrics.temperatureC : 0;
        if (gust >= 55) {
          events.push({
            id: `omw-storm-${loc.id}`,
            provider_id: 'open_meteo_weather',
            hazard_type: 'severe_storm',
            severity: gust >= 80 ? 'SEVERE' : 'HIGH',
            titleEn: `High Wind Gusts (${gust} km/h) — ${loc.nameEn}`,
            titleBn: `তীব্র দমকা বাতাস (${gust} কিমি/ঘণ্টা) — ${loc.nameBn}`,
            locationName: loc.nameEn,
            regionId: loc.id,
            lat: loc.lat,
            lng: loc.lng,
            observed_at: normalized.observed_at ?? fetchedAt,
            fetched_at: fetchedAt,
            valid_until: normalized.valid_until,
            data_type: 'live_observation',
            verification_status: 'Verified Observation',
            source_name: 'Open-Meteo Weather API',
            source_url: 'https://open-meteo.com/en/docs',
            evidence: `Validated wind gusts at ${gust} km/h with pressure ${normalized.metrics.surfacePressureHpa ?? 'N/A'} hPa.`,
          });
        }
        if (rain24h >= 60) {
          events.push({
            id: `omw-rain-${loc.id}`,
            provider_id: 'open_meteo_weather',
            hazard_type: 'flood',
            severity: rain24h >= 110 ? 'SEVERE' : 'HIGH',
            titleEn: `Heavy Rainfall (${rain24h} mm / 24h) — ${loc.nameEn}`,
            titleBn: `ভারী বৃষ্টিপাত (${rain24h} মিমি / ২৪ ঘণ্টা) — ${loc.nameBn}`,
            locationName: loc.nameEn,
            regionId: loc.id,
            lat: loc.lat,
            lng: loc.lng,
            observed_at: normalized.observed_at ?? fetchedAt,
            fetched_at: fetchedAt,
            valid_until: normalized.valid_until,
            data_type: 'live_observation',
            verification_status: 'Verified Observation',
            source_name: 'Open-Meteo Weather API',
            source_url: 'https://open-meteo.com/en/docs',
            evidence: `24-hour precipitation ${rain24h} mm (72h total ${normalized.metrics.rainfall72hMm ?? 'N/A'} mm).`,
          });
        }
        if (temp >= 38) {
          events.push({
            id: `omw-heat-${loc.id}`,
            provider_id: 'open_meteo_weather',
            hazard_type: 'heatwave',
            severity: temp >= 40 ? 'SEVERE' : 'HIGH',
            titleEn: `Heatwave Threshold (${temp}°C) — ${loc.nameEn}`,
            titleBn: `তাপপ্রবাহ (${temp}°সে) — ${loc.nameBn}`,
            locationName: loc.nameEn,
            regionId: loc.id,
            lat: loc.lat,
            lng: loc.lng,
            observed_at: normalized.observed_at ?? fetchedAt,
            fetched_at: fetchedAt,
            valid_until: normalized.valid_until,
            data_type: 'live_observation',
            verification_status: 'Verified Observation',
            source_name: 'Open-Meteo Weather API',
            source_url: 'https://open-meteo.com/en/docs',
            evidence: `Observed temperature ${temp}°C with relative humidity ${normalized.metrics.humidityPct ?? 'N/A'}%.`,
          });
        }
        } catch {
          failedCount += 1;
        }
      })
    );
  }

  if (records.length === 0) {
    return {
      status: 'UNAVAILABLE',
      validationStatus: 'FETCH_FAILED',
      telemetryRecords: [],
      events: [],
      observedAt: null,
      error: 'Open-Meteo Weather API could not be reached for any Bangladesh monitoring station.',
      summaryEn: 'Weather feed unreachable; retaining prior valid snapshot if available.',
      summaryBn: 'আবহাওয়া ফিড সংযোগ বিচ্ছিন্ন; পূর্বের যাচাইকৃত তথ্য সংরক্ষিত।',
    };
  }

  const observedAt = records.find((r) => r.observed_at)?.observed_at ?? null;
  const degraded = failedCount > 0;
  return {
    status: degraded ? 'DEGRADED' : 'CONNECTED',
    validationStatus: degraded ? 'PARTIAL' : 'VALID',
    telemetryRecords: records,
    events,
    observedAt,
    error: degraded ? `${failedCount} of ${BANGLADESH_MONITORING_LOCATIONS.length} stations failed validation.` : null,
    summaryEn: `Validated live weather telemetry across ${records.length}/${BANGLADESH_MONITORING_LOCATIONS.length} Bangladesh regions.`,
    summaryBn: `বাংলাদেশের ${records.length}/${BANGLADESH_MONITORING_LOCATIONS.length}টি অঞ্চলের লাইভ আবহাওয়া তথ্য যাচাইকৃত।`,
  };
}

export async function syncGlofasFlood(): Promise<AdapterSyncResult> {
  const fetchedAt = new Date().toISOString();
  const records: NormalizedTelemetryRecord[] = [];
  const events: MonitoringEvent[] = [];
  let failedCount = 0;

  await Promise.all(
    BANGLADESH_MONITORING_LOCATIONS.map(async (loc) => {
      const url =
        `https://flood-api.open-meteo.com/v1/flood?latitude=${loc.lat}&longitude=${loc.lng}` +
        `&daily=river_discharge,river_discharge_mean,river_discharge_median,river_discharge_max&past_days=3&forecast_days=7`;
      try {
        const resp = await fetchWithRetry(url, { headers: { Accept: 'application/json' } });
        if (!resp.ok) {
          failedCount += 1;
          return;
        }
        const json = await resp.json();
        const normalized = validateAndNormalizeGlofasFlood(
          json,
          { regionId: loc.id, nameEn: loc.nameEn, nameBn: loc.nameBn, lat: loc.lat, lng: loc.lng },
          fetchedAt,
          url
        );
        if (!normalized) {
          failedCount += 1;
          return;
        }
        records.push(normalized);

        const ratio = typeof normalized.metrics.dischargeRatio === 'number' ? normalized.metrics.dischargeRatio : 0;
        if (ratio >= 1.8) {
          events.push({
            id: `glofas-elev-${loc.id}`,
            provider_id: 'glofas_flood',
            hazard_type: 'flood',
            severity: ratio >= 2.5 ? 'CRITICAL' : 'HIGH',
            titleEn: `Elevated Modelled River Discharge (${ratio}x median) — ${loc.nameEn}`,
            titleBn: `বর্ধিত মডেল নদী প্রবাহ (${ratio}x গড়) — ${loc.nameBn}`,
            locationName: loc.nameEn,
            regionId: loc.id,
            lat: loc.lat,
            lng: loc.lng,
            observed_at: normalized.observed_at ?? fetchedAt,
            fetched_at: fetchedAt,
            valid_until: normalized.valid_until,
            data_type: 'model_forecast',
            verification_status: 'Model Forecast',
            source_name: 'Copernicus GloFAS v4 (Open-Meteo Flood API)',
            source_url: 'https://global-flood.emergency.copernicus.eu/',
            evidence: `Modelled discharge ${normalized.metrics.riverDischargeM3s} m³/s vs median ${normalized.metrics.riverDischargeMedianM3s} m³/s. Hydrological forecast model, NOT a physical river gauge.`,
          });
        }
      } catch {
        failedCount += 1;
      }
    })
  );

  if (records.length === 0) {
    return {
      status: 'UNAVAILABLE',
      validationStatus: 'FETCH_FAILED',
      telemetryRecords: [],
      events: [],
      observedAt: null,
      error: 'Copernicus GloFAS v4 Flood API unreachable.',
      summaryEn: 'GloFAS river discharge forecast unavailable.',
      summaryBn: 'GloFAS নদী প্রবাহ পূর্বাভাস অনুপলব্ধ।',
    };
  }

  const observedAt = records.find((r) => r.observed_at)?.observed_at ?? null;
  const degraded = failedCount > 0;
  return {
    status: degraded ? 'DEGRADED' : 'CONNECTED',
    validationStatus: degraded ? 'PARTIAL' : 'VALID',
    telemetryRecords: records,
    events,
    observedAt,
    error: degraded ? `${failedCount} river basin points failed validation.` : null,
    summaryEn: `Modelled GloFAS v4 discharge active for ${records.length} river basins (forecast model, not gauge).`,
    summaryBn: `${records.length}টি নদী অববাহিকার GloFAS v4 পূর্বাভাস মডেল সক্রিয় (সরাসরি গেজ নয়)।`,
  };
}

export async function syncUsgsEarthquakes(): Promise<AdapterSyncResult> {
  const fetchedAt = new Date().toISOString();
  const url =
    'https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson' +
    '&minlatitude=18&maxlatitude=28&minlongitude=85&maxlongitude=96&minmagnitude=2.5&limit=25&orderby=time';
  try {
    const resp = await fetchWithRetry(url, { headers: { Accept: 'application/json' } });
    if (!resp.ok) {
      return {
        status: 'UNAVAILABLE',
        validationStatus: 'FETCH_FAILED',
        telemetryRecords: [],
        events: [],
        observedAt: null,
        error: `USGS API returned HTTP ${resp.status}.`,
        summaryEn: 'USGS live seismic feed temporarily unavailable.',
        summaryBn: 'USGS লাইভ ভূকম্পন ফিড সাময়িকভাবে অনুপলব্ধ।',
      };
    }
    const json = await resp.json();
    const events = validateAndNormalizeUsgsEvents(json, fetchedAt, url);
    if (events === null) {
      return {
        status: 'DEGRADED',
        validationStatus: 'INVALID',
        telemetryRecords: [],
        events: [],
        observedAt: null,
        error: 'USGS GeoJSON response failed schema validation.',
        summaryEn: 'USGS payload failed validation.',
        summaryBn: 'USGS ডেটা যাচাই ব্যর্থ হয়েছে।',
      };
    }
    const latestObserved = events[0]?.observed_at ?? null;
    const summaryRecord: NormalizedTelemetryRecord = {
      id: 'usgs-regional-summary',
      provider_id: 'usgs_earthquake',
      hazard_type: 'earthquake',
      location: {
        regionId: 'national',
        nameEn: 'Bangladesh & Northeast Regional Seismic Box',
        nameBn: 'বাংলাদেশ ও উত্তর-পূর্ব আঞ্চলিক ভূকম্পন অঞ্চল',
        lat: 23.8103,
        lng: 90.4125,
      },
      observed_at: latestObserved,
      issued_at: latestObserved,
      fetched_at: fetchedAt,
      valid_from: latestObserved,
      valid_until: null,
      data_type: 'live_observation',
      source_url: 'https://earthquake.usgs.gov/fdsnws/event/1/',
      validation_status: 'VALID',
      freshness_status: 'FRESH',
      metrics: {
        verifiedEventsCount: events.length,
        latestMagnitude: events[0]?.metrics?.magnitude ?? null,
        latestPlace: events[0]?.locationName ?? 'None',
        predictionClaimed: false,
      },
      summaryEn:
        events.length > 0
          ? `${events.length} verified M2.5+ regional events (latest M${events[0].metrics?.magnitude} · ${events[0].locationName})`
          : '0 verified M2.5+ regional events returned by USGS.',
      summaryBn:
        events.length > 0
          ? `${events.length}টি যাচাইকৃত M2.5+ ভূকম্পন (সর্বশেষ মাত্রা ${events[0].metrics?.magnitude})`
          : 'কোনো সাম্প্রতিক M2.5+ ভূকম্পন পাওয়া যায়নি।',
    };

    return {
      status: 'CONNECTED',
      validationStatus: 'VALID',
      telemetryRecords: [summaryRecord],
      events,
      observedAt: latestObserved,
      error: null,
      summaryEn: summaryRecord.summaryEn,
      summaryBn: summaryRecord.summaryBn,
    };
  } catch (err: any) {
    return {
      status: 'UNAVAILABLE',
      validationStatus: 'FETCH_FAILED',
      telemetryRecords: [],
      events: [],
      observedAt: null,
      error: err?.message || 'Unable to reach USGS FDSN service.',
      summaryEn: 'USGS service unreachable.',
      summaryBn: 'USGS সেবায় সংযোগ করা যায়নি।',
    };
  }
}

export async function syncFfwcBangladesh(): Promise<AdapterSyncResult> {
  const token = process.env.FFWC_API_TOKEN?.trim();
  const apiUrl = process.env.FFWC_API_URL?.trim() || 'https://api.ffwc.gov.bd/data_load/stations/';
  if (!token) {
    return {
      status: 'CONFIGURATION_REQUIRED',
      validationStatus: 'NOT_CONFIGURED',
      telemetryRecords: [],
      events: [],
      observedAt: null,
      error:
        'Authorized FFWC API security credentials (FFWC_API_TOKEN) are required. Public endpoint returns HTML or 403 Invalid Security Header — never marked CONNECTED without validated river-gauge JSON.',
      summaryEn: 'Authorization required: configure FFWC_API_TOKEN to ingest official BWDB river water & danger levels.',
      summaryBn: 'অনুমোদন প্রয়োজন: সরকারি FFWC নদীর পানির স্তরের ডেটার জন্য FFWC_API_TOKEN সেট করুন।',
    };
  }

  const fetchedAt = new Date().toISOString();
  try {
    const resp = await fetchWithRetry(
      apiUrl,
      {
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
        },
      },
      6000,
      0
    );
    const contentType = resp.headers.get('content-type') || '';
    if (!resp.ok || !contentType.includes('application/json')) {
      return {
        status: resp.status === 401 || resp.status === 403 ? 'CONFIGURATION_REQUIRED' : 'UNAVAILABLE',
        validationStatus: 'INVALID',
        telemetryRecords: [],
        events: [],
        observedAt: null,
        error: `FFWC returned HTTP ${resp.status} (${contentType || 'non-JSON'}). Validated JSON river-station feed required.`,
        summaryEn: 'FFWC endpoint did not return validated station JSON.',
        summaryBn: 'FFWC থেকে যাচাইকৃত JSON স্টেশন ডেটা পাওয়া যায়নি।',
      };
    }

    const json = await resp.json();
    const list = Array.isArray(json) ? json : Array.isArray(json?.results) ? json.results : [];
    const validStations = list.filter(
      (s: any) => s && typeof s.name === 'string' && Number.isFinite(Number(s.lat)) && Number.isFinite(Number(s.long ?? s.lng))
    );
    if (validStations.length === 0) {
      return {
        status: 'DEGRADED',
        validationStatus: 'INVALID',
        telemetryRecords: [],
        events: [],
        observedAt: null,
        error: 'FFWC JSON payload contained 0 validated river station records.',
        summaryEn: 'FFWC JSON contained no valid station schema.',
        summaryBn: 'FFWC ডেটায় কোনো বৈধ স্টেশন পাওয়া যায়নি।',
      };
    }

    const records: NormalizedTelemetryRecord[] = validStations.slice(0, 12).map((s: any, idx: number) => ({
      id: `ffwc-${s.id ?? idx}`,
      provider_id: 'ffwc_bangladesh',
      hazard_type: 'flood',
      location: {
        regionId: String(s.district || 'national').toLowerCase(),
        nameEn: `${s.name} (${s.river || 'River Gauge'})`,
        nameBn: `${s.name} (${s.river || 'নদী গেজ'})`,
        lat: Number(s.lat),
        lng: Number(s.long ?? s.lng),
      },
      observed_at: typeof s.wl_date === 'string' ? s.wl_date : null,
      issued_at: typeof s.wl_date === 'string' ? s.wl_date : null,
      fetched_at: fetchedAt,
      valid_from: fetchedAt,
      valid_until: new Date(Date.parse(fetchedAt) + 6 * 3_600_000).toISOString(),
      data_type: 'live_observation',
      source_url: 'https://ffwc.gov.bd/',
      validation_status: 'VALID',
      freshness_status: 'FRESH',
      metrics: {
        waterLevelM: Number.isFinite(Number(s.water_level)) ? Number(s.water_level) : null,
        dangerLevelM: Number.isFinite(Number(s.dangerlevel)) ? Number(s.dangerlevel) : null,
        river: s.river || null,
      },
      summaryEn: `Station ${s.name}: WL ${s.water_level ?? 'N/A'} m / Danger ${s.dangerlevel ?? 'N/A'} m`,
      summaryBn: `স্টেশন ${s.name}: পানির স্তর ${s.water_level ?? 'নেই'} মি / বিপৎসীমা ${s.dangerlevel ?? 'নেই'} মি`,
    }));

    return {
      status: 'CONNECTED',
      validationStatus: 'VALID',
      telemetryRecords: records,
      events: [],
      observedAt: records[0]?.observed_at ?? fetchedAt,
      error: null,
      summaryEn: `Validated ${records.length} official FFWC river stations.`,
      summaryBn: `${records.length}টি সরকারি FFWC নদী স্টেশন যাচাইকৃত।`,
    };
  } catch (err: any) {
    return {
      status: 'UNAVAILABLE',
      validationStatus: 'FETCH_FAILED',
      telemetryRecords: [],
      events: [],
      observedAt: null,
      error: err?.message || 'FFWC API request failed.',
      summaryEn: 'FFWC API temporarily unreachable.',
      summaryBn: 'FFWC API সাময়িকভাবে অনুপলব্ধ।',
    };
  }
}

export async function syncNasaFirmsFire(): Promise<AdapterSyncResult> {
  const mapKey = process.env.NASA_FIRMS_MAP_KEY?.trim();
  if (!mapKey) {
    return {
      status: 'CONFIGURATION_REQUIRED',
      validationStatus: 'NOT_CONFIGURED',
      telemetryRecords: [],
      events: [],
      observedAt: null,
      error:
        'NASA_FIRMS_MAP_KEY is not configured in server secrets. Obtain a free MAP_KEY from firms.modaps.eosdis.nasa.gov to ingest live VIIRS satellite hotspots.',
      summaryEn: 'Credentials required: set NASA_FIRMS_MAP_KEY for live VIIRS satellite thermal hotspot detections.',
      summaryBn: 'কী প্রয়োজন: লাইভ স্যাটেলাইট হটস্পটের জন্য NASA_FIRMS_MAP_KEY সেট করুন।',
    };
  }

  const fetchedAt = new Date().toISOString();
  const safeKey = encodeURIComponent(mapKey);
  // Bangladesh bounding box: west=88, south=20, east=93, north=27 (last 24h = 1 day)
  const url = `https://firms.modaps.eosdis.nasa.gov/api/area/csv/${safeKey}/VIIRS_SNPP_NRT/88,20,93,27/1`;
  const publicDocUrl = 'https://firms.modaps.eosdis.nasa.gov/';

  try {
    const resp = await fetchWithRetry(url, { headers: { Accept: 'text/csv' } }, 8000, 1);
    const text = await resp.text();
    if (!resp.ok || text.toLowerCase().includes('invalid map_key')) {
      return {
        status: 'CONFIGURATION_REQUIRED',
        validationStatus: 'INVALID',
        telemetryRecords: [],
        events: [],
        observedAt: null,
        error: `NASA FIRMS rejected request (HTTP ${resp.status}). Verify NASA_FIRMS_MAP_KEY.`,
        summaryEn: 'NASA FIRMS key rejected or endpoint error.',
        summaryBn: 'NASA FIRMS কী যাচাই ব্যর্থ হয়েছে।',
      };
    }

    const events = parseNasaFirmsCsv(text, fetchedAt, publicDocUrl);
    if (events === null) {
      return {
        status: 'DEGRADED',
        validationStatus: 'INVALID',
        telemetryRecords: [],
        events: [],
        observedAt: null,
        error: 'NASA FIRMS CSV header failed validation.',
        summaryEn: 'NASA FIRMS CSV validation failed.',
        summaryBn: 'NASA FIRMS ডেটা যাচাই ব্যর্থ।',
      };
    }

    const latestObserved = events[0]?.observed_at ?? fetchedAt;
    const summaryRecord: NormalizedTelemetryRecord = {
      id: 'firms-bd-summary',
      provider_id: 'nasa_firms_fire',
      hazard_type: 'fire',
      location: {
        regionId: 'national',
        nameEn: 'Bangladesh Satellite Coverage (VIIRS SNPP)',
        nameBn: 'বাংলাদেশ স্যাটেলাইট কভারেজ (VIIRS SNPP)',
        lat: 23.8103,
        lng: 90.4125,
      },
      observed_at: latestObserved,
      issued_at: latestObserved,
      fetched_at: fetchedAt,
      valid_from: latestObserved,
      valid_until: new Date(Date.parse(fetchedAt) + 24 * 3_600_000).toISOString(),
      data_type: 'satellite_detection',
      source_url: publicDocUrl,
      validation_status: 'VALID',
      freshness_status: 'FRESH',
      metrics: {
        hotspotsLast24h: events.length,
        confirmedFireIncident: false,
      },
      summaryEn: `${events.length} VIIRS thermal hotspot(s) in last 24h (unconfirmed satellite detections).`,
      summaryBn: `গত ২৪ ঘণ্টায় ${events.length}টি VIIRS তাপীয় হটস্পট (অযাচাইকৃত স্যাটেলাইট শনাক্তকরণ)।`,
    };

    return {
      status: 'CONNECTED',
      validationStatus: 'VALID',
      telemetryRecords: [summaryRecord],
      events,
      observedAt: latestObserved,
      error: null,
      summaryEn: summaryRecord.summaryEn,
      summaryBn: summaryRecord.summaryBn,
    };
  } catch (err: any) {
    return {
      status: 'UNAVAILABLE',
      validationStatus: 'FETCH_FAILED',
      telemetryRecords: [],
      events: [],
      observedAt: null,
      error: err?.message || 'NASA FIRMS request failed.',
      summaryEn: 'NASA FIRMS temporarily unreachable.',
      summaryBn: 'NASA FIRMS সাময়িকভাবে অনুপলব্ধ।',
    };
  }
}

export function syncBmdWorkflow(humanBulletins: MonitoringEvent[]): AdapterSyncResult {
  const bmdBulletins = humanBulletins.filter((b) => b.provider_id === 'bmd_bangladesh');
  const latest = bmdBulletins[0]?.observed_at ?? null;
  return {
    status: 'CONFIGURATION_REQUIRED',
    validationStatus: 'NOT_CONFIGURED',
    telemetryRecords: [],
    events: bmdBulletins,
    observedAt: latest,
    error:
      'BMD (bmd.gov.bd) does not expose an authorized open JSON forecast API. Automated ingestion is disabled; authorized officers can log human-verified official BMD bulletins below.',
    summaryEn:
      bmdBulletins.length > 0
        ? `Manual verified bulletin workflow active (${bmdBulletins.length} human-verified BMD bulletin logged).`
        : 'Automated BMD JSON API unavailable; use human-verified official bulletin workflow.',
    summaryBn:
      bmdBulletins.length > 0
        ? `যাচাইকৃত BMD বুলেটিন ওয়ার্কফ্লো সক্রিয় (${bmdBulletins.length}টি সরকারি বুলেটিন নথিভুক্ত)।`
        : 'স্বয়ংক্রিয় BMD JSON API অনুপলব্ধ; মানব-যাচাইকৃত সরকারি বুলেটিন ওয়ার্কফ্লো ব্যবহার করুন।',
  };
}

export function computeLandslideSusceptibilityBatch(
  weatherRecords: NormalizedTelemetryRecord[]
): AdapterSyncResult {
  const fetchedAt = new Date().toISOString();
  const byRegion = new Map(weatherRecords.map((r) => [r.location.regionId, r]));
  const records = BANGLADESH_MONITORING_LOCATIONS.map((profile) =>
    buildLandslideSusceptibilityRecord(profile, byRegion.get(profile.id), fetchedAt)
  );
  const validCount = records.filter((r) => r.validation_status === 'VALID').length;
  if (validCount === 0) {
    return {
      status: 'DEGRADED',
      validationStatus: 'PARTIAL',
      telemetryRecords: records,
      events: [],
      observedAt: null,
      error: 'Live 72h rainfall input unavailable; terrain slope profile only.',
      summaryEn: 'Awaiting live Open-Meteo rainfall to score hillside landslide susceptibility.',
      summaryBn: 'পাহাড়ি ভূমিধস ঝুঁকি মূল্যায়নে লাইভ ৭২ ঘণ্টার বৃষ্টির তথ্যের অপেক্ষায়।',
    };
  }

  const highEvents: MonitoringEvent[] = records
    .filter((r) => r.metrics.susceptibilityTier === 'HIGH' || r.metrics.susceptibilityTier === 'SEVERE')
    .map((r) => ({
      id: `ls-susc-${r.location.regionId}`,
      provider_id: 'landslide_susceptibility',
      hazard_type: 'landslide',
      severity: r.metrics.susceptibilityTier === 'SEVERE' ? 'SEVERE' : 'HIGH',
      titleEn: `${r.metrics.susceptibilityTier} Landslide Susceptibility — ${r.location.nameEn}`,
      titleBn: `${r.metrics.susceptibilityTier} ভূমিধস প্রবণতা — ${r.location.nameBn}`,
      locationName: r.location.nameEn,
      regionId: r.location.regionId,
      lat: r.location.lat,
      lng: r.location.lng,
      observed_at: r.observed_at ?? fetchedAt,
      fetched_at: fetchedAt,
      valid_until: r.valid_until,
      data_type: 'assessment_based',
      verification_status: 'Model Forecast',
      source_name: 'PASHE ACHI Terrain + 72h Rainfall Susceptibility Model',
      source_url: 'https://open-meteo.com/en/docs',
      evidence: `Slope: ${r.metrics.slopeSusceptibility}, 72h rain: ${r.metrics.rainfall72hMm} mm. Susceptibility assessment — NOT a confirmed landslide.`,
    }));

  return {
    status: 'CONNECTED',
    validationStatus: 'VALID',
    telemetryRecords: records,
    events: highEvents,
    observedAt: records.find((r) => r.observed_at)?.observed_at ?? fetchedAt,
    error: null,
    summaryEn: `Scored terrain + 72h rainfall susceptibility across ${validCount} regions (${highEvents.length} elevated).`,
    summaryBn: `${validCount}টি অঞ্চলে পাহাড়ি ঢাল ও ৭২ ঘণ্টার বৃষ্টি-ভিত্তিক সম্ভাব্যতা মূল্যায়িত (${highEvents.length}টি উচ্চ ঝুঁকি)।`,
  };
}
