import type {
  AlertRecommendation,
  ExtendedHazardType,
  FreshnessStatus,
  MonitoringEvent,
  MonitoringLocation,
  MonitoringRiskLevel,
  MultiHazardRiskAssessment,
  NormalizedTelemetryRecord,
} from '../../../modules/live-monitoring/types/monitoring';

export interface RegionTerrainProfile {
  id: string;
  nameEn: string;
  nameBn: string;
  lat: number;
  lng: number;
  coastalExposure: 'None' | 'Moderate' | 'High' | 'Very High';
  slopeSusceptibility: 'Low' | 'Moderate' | 'High' | 'Very High';
  elevationM: number;
  seismicZone: string;
  historicalLandslideZone: boolean;
}

export const BANGLADESH_MONITORING_LOCATIONS: RegionTerrainProfile[] = [
  {
    id: 'sylhet',
    nameEn: 'Sylhet Basin',
    nameBn: 'সিলেট অববাহিকা',
    lat: 24.8949,
    lng: 91.8687,
    coastalExposure: 'None',
    slopeSusceptibility: 'High',
    elevationM: 22,
    seismicZone: 'Zone 4 (Very High)',
    historicalLandslideZone: true,
  },
  {
    id: 'sunamganj',
    nameEn: 'Sunamganj Haor',
    nameBn: 'সুনামগঞ্জ হাওর',
    lat: 25.0658,
    lng: 91.395,
    coastalExposure: 'None',
    slopeSusceptibility: 'Moderate',
    elevationM: 12,
    seismicZone: 'Zone 4 (Very High)',
    historicalLandslideZone: false,
  },
  {
    id: 'kurigram',
    nameEn: 'Kurigram & Brahmaputra',
    nameBn: 'কুড়িগ্রাম ও ব্রহ্মপুত্র',
    lat: 25.8054,
    lng: 89.6362,
    coastalExposure: 'None',
    slopeSusceptibility: 'Low',
    elevationM: 28,
    seismicZone: 'Zone 3 (High)',
    historicalLandslideZone: false,
  },
  {
    id: 'coxsbazar',
    nameEn: "Cox's Bazar Coast",
    nameBn: 'কক্সবাজার উপকূল',
    lat: 21.4272,
    lng: 92.0058,
    coastalExposure: 'Very High',
    slopeSusceptibility: 'High',
    elevationM: 14,
    seismicZone: 'Zone 3 (High)',
    historicalLandslideZone: true,
  },
  {
    id: 'bandarban',
    nameEn: 'Bandarban Hill Tracts',
    nameBn: 'বান্দরবান পার্বত্য অঞ্চল',
    lat: 22.1953,
    lng: 92.2184,
    coastalExposure: 'Moderate',
    slopeSusceptibility: 'Very High',
    elevationM: 190,
    seismicZone: 'Zone 3 (High)',
    historicalLandslideZone: true,
  },
  {
    id: 'chattogram',
    nameEn: 'Chattogram Coast & Port',
    nameBn: 'চট্টগ্রাম উপকূল ও বন্দর',
    lat: 22.3569,
    lng: 91.7832,
    coastalExposure: 'Very High',
    slopeSusceptibility: 'High',
    elevationM: 25,
    seismicZone: 'Zone 3 (High)',
    historicalLandslideZone: true,
  },
  {
    id: 'khulna',
    nameEn: 'Khulna & Sundarbans',
    nameBn: 'খুলনা ও সুন্দরবন',
    lat: 22.8456,
    lng: 89.5403,
    coastalExposure: 'Very High',
    slopeSusceptibility: 'Low',
    elevationM: 6,
    seismicZone: 'Zone 1 (Low)',
    historicalLandslideZone: false,
  },
  {
    id: 'dhaka',
    nameEn: 'Dhaka Metropolitan',
    nameBn: 'ঢাকা মহানগর',
    lat: 23.8103,
    lng: 90.4125,
    coastalExposure: 'None',
    slopeSusceptibility: 'Low',
    elevationM: 11,
    seismicZone: 'Zone 2 (Moderate)',
    historicalLandslideZone: false,
  },
];

export function computeFreshnessStatus(
  referenceIso: string | null,
  staleThresholdMinutes: number,
  nowMs: number = Date.now(),
  validUntilIso?: string | null
): FreshnessStatus {
  if (validUntilIso) {
    const validMs = Date.parse(validUntilIso);
    if (!Number.isNaN(validMs) && nowMs > validMs) {
      return 'EXPIRED';
    }
  }
  if (!referenceIso) return 'UNKNOWN';
  const refMs = Date.parse(referenceIso);
  if (Number.isNaN(refMs)) return 'UNKNOWN';
  const ageMin = (nowMs - refMs) / 60_000;
  if (ageMin <= staleThresholdMinutes * 0.65) return 'FRESH';
  if (ageMin <= staleThresholdMinutes) return 'AGING';
  return 'STALE';
}

function finiteNum(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) ? Math.round(val * 10) / 10 : null;
}

export function validateAndNormalizeOpenMeteoWeather(
  raw: any,
  loc: MonitoringLocation,
  fetchedAt: string,
  sourceUrl: string
): NormalizedTelemetryRecord | null {
  if (!raw || typeof raw !== 'object' || !raw.current || typeof raw.current !== 'object') {
    return null;
  }
  const cur = raw.current;
  const temp = finiteNum(cur.temperature_2m);
  const humidity = finiteNum(cur.relative_humidity_2m);
  const precip = finiteNum(cur.precipitation);
  const rain = finiteNum(cur.rain);
  const windSpeed = finiteNum(cur.wind_speed_10m);
  const windDir = finiteNum(cur.wind_direction_10m);
  const windGust = finiteNum(cur.wind_gusts_10m);
  const pressure = finiteNum(cur.surface_pressure);

  if (temp === null && windSpeed === null && precip === null) {
    return null;
  }

  const dailyRain: number[] = Array.isArray(raw.daily?.precipitation_sum) ? raw.daily.precipitation_sum : [];
  const dailyMaxTemp: number[] = Array.isArray(raw.daily?.temperature_2m_max) ? raw.daily.temperature_2m_max : [];
  const dailyMaxWind: number[] = Array.isArray(raw.daily?.wind_speed_10m_max) ? raw.daily.wind_speed_10m_max : [];
  const todayIdx = Math.min(3, Math.max(0, dailyRain.length - 1));
  const rain24h = finiteNum(dailyRain[todayIdx]) ?? precip ?? 0;
  const rain72h =
    Math.round(
      dailyRain
        .slice(Math.max(0, todayIdx - 2), todayIdx + 1)
        .reduce((acc, v) => acc + (typeof v === 'number' && Number.isFinite(v) ? v : 0), 0) * 10
    ) / 10;
  const forecastMaxRain =
    dailyRain.slice(todayIdx).reduce((m, v) => (typeof v === 'number' && v > m ? v : m), 0) || 0;
  const forecastMaxTemp =
    dailyMaxTemp.slice(todayIdx).reduce((m, v) => (typeof v === 'number' && v > m ? v : m), -99);
  const forecastMaxWind =
    dailyMaxWind.slice(todayIdx).reduce((m, v) => (typeof v === 'number' && v > m ? v : m), 0) || 0;

  // Source observation time (Open-Meteo returns ISO local time in Asia/Dhaka, append +06:00 if no TZ)
  let observedAt: string | null = null;
  if (typeof cur.time === 'string' && cur.time.length >= 16) {
    const hasTz = /[zZ]|[+-]\d{2}:\d{2}$/.test(cur.time);
    const parsed = Date.parse(hasTz ? cur.time : `${cur.time}:00+06:00`);
    if (!Number.isNaN(parsed)) observedAt = new Date(parsed).toISOString();
  }

  const validUntil = new Date(Date.parse(fetchedAt) + 6 * 3_600_000).toISOString();
  const freshness = computeFreshnessStatus(observedAt ?? fetchedAt, 45, Date.parse(fetchedAt), validUntil);

  return {
    id: `omw-${loc.regionId}`,
    provider_id: 'open_meteo_weather',
    hazard_type: 'severe_storm',
    location: loc,
    observed_at: observedAt,
    issued_at: observedAt,
    fetched_at: fetchedAt,
    valid_from: observedAt ?? fetchedAt,
    valid_until: validUntil,
    data_type: 'live_observation',
    source_url: sourceUrl,
    validation_status: 'VALID',
    freshness_status: freshness,
    metrics: {
      temperatureC: temp,
      humidityPct: humidity,
      precipitationMm: precip,
      rainMm: rain,
      rainfall24hMm: rain24h,
      rainfall72hMm: rain72h,
      windSpeedKmh: windSpeed,
      windDirectionDeg: windDir,
      windGustKmh: windGust,
      surfacePressureHpa: pressure,
      forecastMaxRainMm: Math.round(forecastMaxRain * 10) / 10,
      forecastMaxTempC: forecastMaxTemp > -50 ? Math.round(forecastMaxTemp * 10) / 10 : null,
      forecastMaxWindKmh: Math.round(forecastMaxWind * 10) / 10,
    },
    summaryEn: `${temp ?? 'N/A'}°C · Hum ${humidity ?? 'N/A'}% · Rain 24h ${rain24h}mm · Wind ${windSpeed ?? 'N/A'} km/h`,
    summaryBn: `${temp ?? 'নেই'}°সে · আর্দ্রতা ${humidity ?? 'নেই'}% · ২৪ ঘণ্টা বৃষ্টি ${rain24h} মিমি · বাতাস ${windSpeed ?? 'নেই'} কিমি/ঘণ্টা`,
  };
}

export function validateAndNormalizeGlofasFlood(
  raw: any,
  loc: MonitoringLocation,
  fetchedAt: string,
  sourceUrl: string
): NormalizedTelemetryRecord | null {
  if (!raw || typeof raw !== 'object' || !raw.daily || !Array.isArray(raw.daily.time)) {
    return null;
  }
  const times: string[] = raw.daily.time;
  const disch: Array<number | null> = Array.isArray(raw.daily.river_discharge) ? raw.daily.river_discharge : [];
  const median: Array<number | null> = Array.isArray(raw.daily.river_discharge_median) ? raw.daily.river_discharge_median : [];
  const maxArr: Array<number | null> = Array.isArray(raw.daily.river_discharge_max) ? raw.daily.river_discharge_max : [];
  if (times.length === 0 || disch.length === 0) return null;

  const todayIdx = Math.min(3, Math.max(0, times.length - 1));
  const todayDisch = finiteNum(disch[todayIdx]);
  const todayMedian = finiteNum(median[todayIdx]);
  const forecastPeak = maxArr
    .slice(todayIdx)
    .reduce<number | null>((acc, v) => (typeof v === 'number' && Number.isFinite(v) ? (acc === null || v > acc ? v : acc) : acc), null);
  const ratio =
    todayDisch !== null && todayMedian !== null && todayMedian > 0
      ? Math.round((todayDisch / todayMedian) * 100) / 100
      : null;

  const modelDate = times[todayIdx] ? `${times[todayIdx]}T00:00:00.000Z` : null;
  const validUntil = times[times.length - 1] ? `${times[times.length - 1]}T23:59:59.000Z` : null;
  const freshness = computeFreshnessStatus(fetchedAt, 180, Date.parse(fetchedAt), validUntil);

  // Explicit modelled flood probability tier (NOT physical river gauge)
  const floodProbTier =
    ratio === null ? 'Unknown' : ratio >= 2.2 ? 'Elevated Model Signal' : ratio >= 1.5 ? 'Moderate Model Signal' : 'Baseline Model Signal';

  return {
    id: `glofas-${loc.regionId}`,
    provider_id: 'glofas_flood',
    hazard_type: 'flood',
    location: loc,
    observed_at: modelDate,
    issued_at: modelDate,
    fetched_at: fetchedAt,
    valid_from: modelDate,
    valid_until: validUntil,
    data_type: 'model_forecast',
    source_url: sourceUrl,
    validation_status: todayDisch !== null ? 'VALID' : 'PARTIAL',
    freshness_status: freshness,
    metrics: {
      riverDischargeM3s: todayDisch,
      riverDischargeMedianM3s: todayMedian,
      forecastPeakDischargeM3s: forecastPeak !== null ? Math.round(forecastPeak * 10) / 10 : null,
      dischargeRatio: ratio,
      floodProbabilitySignal: floodProbTier,
      isModelledForecast: true,
    },
    summaryEn: `Modelled discharge ${todayDisch ?? 'N/A'} m³/s (median ${todayMedian ?? 'N/A'} m³/s · Forecast model, not physical gauge)`,
    summaryBn: `মডেল নদী প্রবাহ ${todayDisch ?? 'নেই'} m³/s (গড় ${todayMedian ?? 'নেই'} m³/s · পূর্বাভাস মডেল, সরাসরি গেজ নয়)`,
  };
}

export function validateAndNormalizeUsgsEvents(
  raw: any,
  fetchedAt: string,
  sourceUrl: string
): MonitoringEvent[] | null {
  if (!raw || raw.type !== 'FeatureCollection' || !Array.isArray(raw.features)) {
    return null;
  }
  const events: MonitoringEvent[] = [];
  for (const f of raw.features) {
    const coords = f?.geometry?.coordinates;
    const props = f?.properties;
    if (!Array.isArray(coords) || coords.length < 2 || !props) continue;
    const lng = Number(coords[0]);
    const lat = Number(coords[1]);
    const depthKm = Number.isFinite(Number(coords[2])) ? Math.round(Number(coords[2]) * 10) / 10 : 10;
    const mag = Number.isFinite(Number(props.mag)) ? Math.round(Number(props.mag) * 10) / 10 : null;
    const timeMs = typeof props.time === 'number' ? props.time : NaN;
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || mag === null || Number.isNaN(timeMs)) continue;

    const severity: Exclude<MonitoringRiskLevel, 'UNAVAILABLE'> =
      mag >= 6.5 ? 'CRITICAL' : mag >= 5.5 ? 'SEVERE' : mag >= 4.5 ? 'HIGH' : mag >= 3.5 ? 'MODERATE' : 'LOW';
    const observedAt = new Date(timeMs).toISOString();
    const url = typeof props.url === 'string' && props.url.startsWith('https://') ? props.url : sourceUrl;

    events.push({
      id: `usgs-${String(f.id ?? timeMs)}`,
      provider_id: 'usgs_earthquake',
      hazard_type: 'earthquake',
      severity,
      titleEn: `M${mag.toFixed(1)} Earthquake — ${String(props.place ?? 'Regional Seismic Zone')}`,
      titleBn: `মাত্রা ${mag.toFixed(1)} ভূমিকম্প — ${String(props.place ?? 'আঞ্চলিক ভূকম্পন এলাকা')}`,
      locationName: String(props.place ?? 'Bangladesh Regional Seismic Zone'),
      regionId: null,
      lat,
      lng,
      observed_at: observedAt,
      fetched_at: fetchedAt,
      valid_until: null,
      data_type: 'live_observation',
      verification_status: 'Verified Observation',
      source_name: 'USGS FDSN Event Web Service',
      source_url: url,
      evidence: `Magnitude ${mag.toFixed(1)}, depth ${depthKm} km. Verified seismic observation (earthquake timing cannot be predicted).`,
      metrics: {
        magnitude: mag,
        depthKm,
      },
    });
  }
  return events;
}

export function parseNasaFirmsCsv(csvText: string, fetchedAt: string, sourceUrl: string): MonitoringEvent[] | null {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 1) return null;
  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const latIdx = headers.indexOf('latitude');
  const lngIdx = headers.indexOf('longitude');
  const dateIdx = headers.indexOf('acq_date');
  const timeIdx = headers.indexOf('acq_time');
  const confIdx = headers.indexOf('confidence');
  const satIdx = headers.indexOf('satellite');
  const frpIdx = headers.indexOf('frp');
  if (latIdx < 0 || lngIdx < 0 || dateIdx < 0) return null;

  const events: MonitoringEvent[] = [];
  for (let i = 1; i < Math.min(lines.length, 41); i += 1) {
    const cols = lines[i].split(',');
    const lat = Number(cols[latIdx]);
    const lng = Number(cols[lngIdx]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const acqDate = cols[dateIdx] || '';
    const rawTime = (cols[timeIdx] || '0000').padStart(4, '0');
    const hh = rawTime.slice(0, 2);
    const mm = rawTime.slice(2, 4);
    const parsedIso = Date.parse(`${acqDate}T${hh}:${mm}:00Z`);
    const observedAt = Number.isNaN(parsedIso) ? fetchedAt : new Date(parsedIso).toISOString();
    const confidence = (cols[confIdx] || 'nominal').trim();
    const satellite = (cols[satIdx] || 'VIIRS').trim();
    const frp = frpIdx >= 0 && Number.isFinite(Number(cols[frpIdx])) ? Number(cols[frpIdx]) : null;
    const severity: Exclude<MonitoringRiskLevel, 'UNAVAILABLE'> =
      confidence.toLowerCase() === 'h' || confidence.toLowerCase() === 'high' ? 'HIGH' : 'MODERATE';

    events.push({
      id: `firms-${acqDate}-${rawTime}-${lat.toFixed(3)}-${lng.toFixed(3)}`,
      provider_id: 'nasa_firms_fire',
      hazard_type: 'fire',
      severity,
      titleEn: `Satellite Thermal Hotspot (${satellite} · Unconfirmed)`,
      titleBn: `স্যাটেলাইট তাপীয় হটস্পট (${satellite} · অযাচাইকৃত)`,
      locationName: `${lat.toFixed(3)}°N, ${lng.toFixed(3)}°E`,
      regionId: null,
      lat,
      lng,
      observed_at: observedAt,
      fetched_at: fetchedAt,
      valid_until: new Date(Date.parse(observedAt) + 24 * 3_600_000).toISOString(),
      data_type: 'satellite_detection',
      verification_status: 'Satellite Detection (Unconfirmed)',
      source_name: `NASA FIRMS (${satellite})`,
      source_url: sourceUrl,
      evidence: `Thermal anomaly detected by ${satellite} (confidence: ${confidence}${frp !== null ? `, FRP ${frp} MW` : ''}). Satellite hotspot is NOT automatically a confirmed fire incident — requires field verification.`,
      metrics: { confidence, satellite, frp },
    });
  }
  return events;
}

export function buildLandslideSusceptibilityRecord(
  profile: RegionTerrainProfile,
  weatherRecord: NormalizedTelemetryRecord | undefined,
  fetchedAt: string
): NormalizedTelemetryRecord {
  const rain24h = typeof weatherRecord?.metrics.rainfall24hMm === 'number' ? weatherRecord.metrics.rainfall24hMm : null;
  const rain72h = typeof weatherRecord?.metrics.rainfall72hMm === 'number' ? weatherRecord.metrics.rainfall72hMm : null;

  const slopeWeight: Record<RegionTerrainProfile['slopeSusceptibility'], number> = {
    Low: 10,
    Moderate: 28,
    High: 52,
    'Very High': 72,
  };
  const rainFactor =
    rain72h === null ? null : rain72h >= 150 ? 28 : rain72h >= 80 ? 18 : rain72h >= 35 ? 10 : 4;
  const susceptibilityScore =
    rainFactor === null ? null : Math.min(100, slopeWeight[profile.slopeSusceptibility] + rainFactor);
  const tier =
    susceptibilityScore === null
      ? 'Unavailable'
      : susceptibilityScore >= 85
        ? 'SEVERE'
        : susceptibilityScore >= 65
          ? 'HIGH'
          : susceptibilityScore >= 40
            ? 'MODERATE'
            : 'LOW';

  return {
    id: `landslide-${profile.id}`,
    provider_id: 'landslide_susceptibility',
    hazard_type: 'landslide',
    location: {
      regionId: profile.id,
      nameEn: profile.nameEn,
      nameBn: profile.nameBn,
      lat: profile.lat,
      lng: profile.lng,
    },
    observed_at: weatherRecord?.observed_at ?? null,
    issued_at: fetchedAt,
    fetched_at: fetchedAt,
    valid_from: fetchedAt,
    valid_until: new Date(Date.parse(fetchedAt) + 6 * 3_600_000).toISOString(),
    data_type: 'assessment_based',
    source_url: 'https://open-meteo.com/en/docs',
    validation_status: rain72h !== null ? 'VALID' : 'PARTIAL',
    freshness_status: weatherRecord?.freshness_status ?? 'UNKNOWN',
    metrics: {
      slopeSusceptibility: profile.slopeSusceptibility,
      elevationM: profile.elevationM,
      historicalLandslideZone: profile.historicalLandslideZone,
      rainfall24hMm: rain24h,
      rainfall72hMm: rain72h,
      susceptibilityScore,
      susceptibilityTier: tier,
      isConfirmedEvent: false,
    },
    summaryEn:
      rain72h !== null
        ? `${tier} susceptibility (slope: ${profile.slopeSusceptibility}, 72h rain: ${rain72h} mm · Assessment only, not confirmed slide)`
        : `Terrain slope: ${profile.slopeSusceptibility}; awaiting live 72h rainfall feed`,
    summaryBn:
      rain72h !== null
        ? `${tier} ঝুঁকি প্রবণতা (ঢাল: ${profile.slopeSusceptibility}, ৭২ ঘণ্টা বৃষ্টি: ${rain72h} মিমি · কেবল সম্ভাব্যতা মূল্যায়ন)`
        : `পাহাড়ি ঢাল: ${profile.slopeSusceptibility}; ৭২ ঘণ্টার বৃষ্টির তথ্যের অপেক্ষায়`,
  };
}

export function buildMultiHazardAssessments(
  profile: RegionTerrainProfile,
  weatherRec: NormalizedTelemetryRecord | undefined,
  glofasRec: NormalizedTelemetryRecord | undefined,
  landslideRec: NormalizedTelemetryRecord | undefined,
  events: MonitoringEvent[],
  nowIso: string
): MultiHazardRiskAssessment[] {
  const temp = typeof weatherRec?.metrics.temperatureC === 'number' ? weatherRec.metrics.temperatureC : null;
  const humidity = typeof weatherRec?.metrics.humidityPct === 'number' ? weatherRec.metrics.humidityPct : null;
  const rain24h = typeof weatherRec?.metrics.rainfall24hMm === 'number' ? weatherRec.metrics.rainfall24hMm : null;
  const rain72h = typeof weatherRec?.metrics.rainfall72hMm === 'number' ? weatherRec.metrics.rainfall72hMm : null;
  const wind = typeof weatherRec?.metrics.windSpeedKmh === 'number' ? weatherRec.metrics.windSpeedKmh : null;
  const gust = typeof weatherRec?.metrics.windGustKmh === 'number' ? weatherRec.metrics.windGustKmh : null;
  const pressure = typeof weatherRec?.metrics.surfacePressureHpa === 'number' ? weatherRec.metrics.surfacePressureHpa : null;
  const forecastMaxTemp = typeof weatherRec?.metrics.forecastMaxTempC === 'number' ? weatherRec.metrics.forecastMaxTempC : null;

  const disch = typeof glofasRec?.metrics.riverDischargeM3s === 'number' ? glofasRec.metrics.riverDischargeM3s : null;
  const dischRatio = typeof glofasRec?.metrics.dischargeRatio === 'number' ? glofasRec.metrics.dischargeRatio : null;

  const recentEq = events.filter((e) => e.hazard_type === 'earthquake');
  const maxEqMag = recentEq.reduce((m, e) => Math.max(m, Number(e.metrics?.magnitude ?? 0)), 0);
  const fireHotspots = events.filter((e) => e.provider_id === 'nasa_firms_fire');
  const bmdBulletins = events.filter((e) => e.provider_id === 'bmd_bangladesh' && (!e.regionId || e.regionId === profile.id));

  // 1. Flood
  const floodLevel: MonitoringRiskLevel =
    dischRatio === null && rain24h === null
      ? 'UNAVAILABLE'
      : (dischRatio !== null && dischRatio >= 2.5) || (rain24h !== null && rain24h >= 120)
        ? 'CRITICAL'
        : (dischRatio !== null && dischRatio >= 1.8) || (rain24h !== null && rain24h >= 75)
          ? 'SEVERE'
          : (dischRatio !== null && dischRatio >= 1.35) || (rain24h !== null && rain24h >= 40)
            ? 'HIGH'
            : (rain72h !== null && rain72h >= 30)
              ? 'MODERATE'
              : 'LOW';

  // 2. Cyclone
  const cycloneLevel: MonitoringRiskLevel =
    bmdBulletins.some((b) => b.hazard_type === 'cyclone')
      ? bmdBulletins.find((b) => b.hazard_type === 'cyclone')!.severity
      : wind === null
        ? 'UNAVAILABLE'
        : profile.coastalExposure === 'None'
          ? 'LOW'
          : (gust !== null && gust >= 90) || (pressure !== null && pressure <= 992)
            ? 'SEVERE'
            : (gust !== null && gust >= 65) || (pressure !== null && pressure <= 1000)
              ? 'HIGH'
              : gust !== null && gust >= 45
                ? 'MODERATE'
                : 'LOW';

  // 3. Earthquake (verified observations only — NEVER prediction)
  const eqLevel: MonitoringRiskLevel =
    recentEq.length === 0
      ? profile.seismicZone.includes('Zone 4')
        ? 'MODERATE'
        : 'LOW'
      : maxEqMag >= 6.0
        ? 'SEVERE'
        : maxEqMag >= 5.0
          ? 'HIGH'
          : 'MODERATE';

  // 4. Landslide
  const lsTier = String(landslideRec?.metrics.susceptibilityTier ?? 'Unavailable');
  const lsLevel: MonitoringRiskLevel =
    lsTier === 'SEVERE' || lsTier === 'HIGH' || lsTier === 'MODERATE' || lsTier === 'LOW'
      ? lsTier
      : 'UNAVAILABLE';

  // 5. Fire
  const fireLevel: MonitoringRiskLevel =
    fireHotspots.length >= 5 ? 'HIGH' : fireHotspots.length >= 1 ? 'MODERATE' : 'LOW';

  // 6. Heatwave (BMD heatwave threshold: >=36°C mild, >=38°C moderate, >=40°C severe, >=42°C extreme)
  const peakTemp = Math.max(temp ?? -99, forecastMaxTemp ?? -99);
  const heatLevel: MonitoringRiskLevel =
    peakTemp < -50
      ? 'UNAVAILABLE'
      : peakTemp >= 42
        ? 'CRITICAL'
        : peakTemp >= 40
          ? 'SEVERE'
          : peakTemp >= 38
            ? 'HIGH'
            : peakTemp >= 36
              ? 'MODERATE'
              : 'LOW';

  // 7. Drought (72h precipitation deficit + elevated temperature)
  const droughtLevel: MonitoringRiskLevel =
    rain72h === null || temp === null
      ? 'UNAVAILABLE'
      : rain72h < 1 && temp >= 37 && (humidity ?? 60) < 40
        ? 'HIGH'
        : rain72h < 2 && temp >= 34 && (humidity ?? 60) < 50
          ? 'MODERATE'
          : 'LOW';

  // 8. Lightning (convective rainfall + humidity proxy — assessment-based)
  const lightningLevel: MonitoringRiskLevel =
    rain24h === null
      ? 'UNAVAILABLE'
      : rain24h >= 40 && (gust ?? 0) >= 35
        ? 'HIGH'
        : rain24h >= 15
          ? 'MODERATE'
          : 'LOW';

  // 9. Severe Storm / Kalboishakhi
  const stormLevel: MonitoringRiskLevel =
    wind === null && gust === null
      ? 'UNAVAILABLE'
      : (gust ?? 0) >= 75
        ? 'SEVERE'
        : (gust ?? 0) >= 50 || (wind ?? 0) >= 38
          ? 'HIGH'
          : (gust ?? 0) >= 35
            ? 'MODERATE'
            : 'LOW';

  const base = (
    hazard: ExtendedHazardType,
    nameEn: string,
    nameBn: string,
    riskLevel: MonitoringRiskLevel,
    assessmentMethod: MultiHazardRiskAssessment['assessmentMethod'],
    dataType: MultiHazardRiskAssessment['dataType'],
    observedAt: string | null,
    sources: string[],
    evidence: string[],
    uncertaintyNoteEn: string,
    uncertaintyNoteBn: string,
    recommendedActionsEn: string[],
    recommendedActionsBn: string[]
  ): MultiHazardRiskAssessment => ({
    hazard,
    nameEn,
    nameBn,
    regionId: profile.id,
    regionNameEn: profile.nameEn,
    regionNameBn: profile.nameBn,
    riskLevel,
    assessmentMethod,
    dataType,
    assessedAt: nowIso,
    observedAt,
    sources,
    evidence,
    uncertaintyNoteEn,
    uncertaintyNoteBn,
    recommendedActionsEn,
    recommendedActionsBn,
  });

  return [
    base(
      'flood',
      'Flood',
      'বন্যা',
      floodLevel,
      'Model Forecast Analysis',
      'model_forecast',
      glofasRec?.observed_at ?? weatherRec?.observed_at ?? null,
      ['Copernicus GloFAS v4 (Model)', 'Open-Meteo Rainfall', 'FFWC (Auth Required)'],
      [
        `Modelled discharge: ${disch ?? 'N/A'} m³/s (ratio to median: ${dischRatio ?? 'N/A'}x)`,
        `24h / 72h rainfall: ${rain24h ?? 'N/A'} mm / ${rain72h ?? 'N/A'} mm`,
        'FFWC physical river-gauge feed requires authorized token; confirm against ffwc.gov.bd.',
      ],
      'Based on hydrological model forecast & rainfall — NOT physical river gauge readings.',
      'হাইড্রোলজিক্যাল মডেল পূর্বাভাসের ওপর ভিত্তি করে — সরাসরি নদী গেজ পাঠ নয়।',
      ['Monitor local FFWC danger level bulletins', 'Stage boats & elevated drinking-water reserves in haor/char zones'],
      ['স্থানীয় FFWC বিপৎসীমা বুলেটিন পর্যবেক্ষণ করুন', 'হাওর ও চরাঞ্চলে নৌকা ও বিশুদ্ধ পানির মজুদ প্রস্তুত রাখুন']
    ),
    base(
      'cyclone',
      'Cyclone',
      'ঘূর্ণিঝড়',
      cycloneLevel,
      'Rule-Based Live Telemetry',
      bmdBulletins.length > 0 ? 'official_bulletin' : 'live_observation',
      weatherRec?.observed_at ?? null,
      ['Open-Meteo Wind & Pressure', 'BMD Human-Verified Bulletin Workflow'],
      [
        `Coastal exposure: ${profile.coastalExposure}`,
        `Surface wind / gust: ${wind ?? 'N/A'} / ${gust ?? 'N/A'} km/h · Pressure: ${pressure ?? 'N/A'} hPa`,
        bmdBulletins.length > 0
          ? `${bmdBulletins.length} human-verified BMD bulletin(s) active.`
          : 'No automated BMD cyclone track active; verify official BMD signal numbers.',
      ],
      'Atmospheric telemetry does not replace official BMD cyclone warning signals.',
      'আবহাওয়া তথ্য সরকারি BMD ঘূর্ণিঝড় সতর্কতা সংকেতের বিকল্প নয়।',
      ['Check official BMD maritime & inland port signal bulletins', 'Verify coastal shelter capacity and dry-food stock'],
      ['সরকারি BMD সতর্কতা সংকেত যাচাই করুন', 'উপকূলীয় আশ্রয়কেন্দ্র ও শুকনো খাবারের মজুদ পরীক্ষা করুন']
    ),
    base(
      'earthquake',
      'Earthquake',
      'ভূমিকম্প',
      eqLevel,
      'Rule-Based Live Telemetry',
      'live_observation',
      recentEq[0]?.observed_at ?? null,
      ['USGS FDSN Verified Seismic Feed', 'BNBC Seismic Zoning'],
      [
        `Area seismic zone: ${profile.seismicZone}`,
        `${recentEq.length} verified regional M2.5+ tremor(s) in live feed (max M${maxEqMag ? maxEqMag.toFixed(1) : '0.0'}).`,
      ],
      'Earthquake occurrence time cannot be predicted; reflects verified USGS observations & static zone exposure only.',
      'ভূমিকম্পের নির্দিষ্ট সময় পূর্বাভাস দেওয়া সম্ভব নয়; কেবল যাচাইকৃত USGS তথ্য ও জোন ঝুঁকি প্রদর্শিত হয়েছে।',
      ['Keep emergency exit corridors unobstructed', 'Practice Drop, Cover, and Hold On drills'],
      ['জরুরি বহির্গমন পথ খোলা রাখুন', 'নিরাপদ আশ্রয় মহড়া অনুশীলন করুন']
    ),
    base(
      'landslide',
      'Landslide',
      'ভূমিধস',
      lsLevel,
      'Terrain + Rainfall Susceptibility',
      'assessment_based',
      landslideRec?.observed_at ?? null,
      ['Open-Meteo 72h Rainfall', 'Bangladesh Terrain Slope & Historical Zone Profile'],
      [
        `Slope susceptibility: ${profile.slopeSusceptibility} (elevation ~${profile.elevationM} m)`,
        `72h cumulative rainfall: ${rain72h ?? 'N/A'} mm`,
      ],
      'Susceptibility index only — does not confirm an active landslide event without field verification.',
      'কেবল সম্ভাব্যতা সূচক — মাঠ পর্যায়ের যাচাই ছাড়া নিশ্চিত ভূমিধস নির্দেশ করে না।',
      ['Inspect hillside drainage channels and retaining walls', 'Prepare early evacuation for steep-slope settlements during heavy rain'],
      ['পাহাড়ি ঢালের ড্রেনেজ ও ফাটল পর্যবেক্ষণ করুন', 'ভারী বৃষ্টিতে ঝুঁকিপূর্ণ ঢাল থেকে নিরাপদ স্থানে সরার প্রস্তুতি রাখুন']
    ),
    base(
      'fire',
      'Fire',
      'অগ্নিকাণ্ড',
      fireLevel,
      fireHotspots.length > 0 ? 'Rule-Based Live Telemetry' : 'Manual Incident Tracking',
      fireHotspots.length > 0 ? 'satellite_detection' : 'manual_reported',
      fireHotspots[0]?.observed_at ?? null,
      ['NASA FIRMS VIIRS (Key Optional)', 'Verified Citizen & Fire Service Incidents'],
      [
        fireHotspots.length > 0
          ? `${fireHotspots.length} satellite thermal detection(s) logged — unconfirmed until field verification.`
          : 'No active satellite hotspots ingested (set NASA_FIRMS_MAP_KEY for live VIIRS detections).',
      ],
      'Satellite thermal anomalies are not confirmed fires; urban/factory fires depend on verified incident reports (16163).',
      'স্যাটেলাইট তাপীয় সংকেত নিশ্চিত অগ্নিকাণ্ড নয়; নগর অগ্নিকাণ্ডে ফায়ার সার্ভিস ১৬১৬৩-এ যোগাযোগ করুন।',
      ['Verify hydrant access and industrial fire exits', 'Report smoke or structural fire immediately via 16163 / 999'],
      ['অগ্নিনির্বাপণ পথ ও পানির উৎস সচল রাখুন', 'অগ্নিকাণ্ড দেখলে দ্রুত ১৬১৬৩ বা ৯৯৯ নম্বরে জানান']
    ),
    base(
      'heatwave',
      'Heatwave',
      'তাপপ্রবাহ',
      heatLevel,
      'Rule-Based Live Telemetry',
      'live_observation',
      weatherRec?.observed_at ?? null,
      ['Open-Meteo Temperature & Humidity'],
      [
        `Current temp: ${temp ?? 'N/A'}°C · Forecast max: ${forecastMaxTemp ?? 'N/A'}°C`,
        `Relative humidity: ${humidity ?? 'N/A'}%`,
      ],
      'Evaluated against BMD temperature bands (≥36°C mild, ≥38°C moderate, ≥40°C severe).',
      'BMD তাপমাত্রা মানদণ্ড অনুযায়ী মূল্যায়িত (≥৩৬°সে মৃদু, ≥৩৮°সে মাঝারি, ≥৪০°সে তীব্র)।',
      ['Distribute oral rehydration saline (ORS) & shade points for outdoor workers', 'Check on elderly and infants during peak noon heat'],
      ['বাইরের শ্রমজীবীদের জন্য খাবার স্যালাইন ও ছায়ার ব্যবস্থা করুন', 'দুপুরে শিশু ও বয়স্কদের বিশেষ যত্ন নিন']
    ),
    base(
      'drought',
      'Drought',
      'খরা',
      droughtLevel,
      'Model Forecast Analysis',
      'assessment_based',
      weatherRec?.observed_at ?? null,
      ['Open-Meteo Short-Range Precipitation Deficit'],
      [
        `72h rainfall: ${rain72h ?? 'N/A'} mm · Temp: ${temp ?? 'N/A'}°C · Humidity: ${humidity ?? 'N/A'}%`,
      ],
      'Short-range meteorological dryness indicator only; agricultural drought requires multi-month soil moisture data.',
      'স্বল্পমেয়াদী শুষ্কতা সূচক; দীর্ঘমেয়াদী কৃষি খরার জন্য মাটির আর্দ্রতা তথ্য প্রয়োজন।',
      ['Monitor shallow tube-well water levels and irrigation schedules'],
      ['অগভীর নলকূপের পানির স্তর ও সেচ ব্যবস্থাপনা পর্যবেক্ষণ করুন']
    ),
    base(
      'lightning',
      'Lightning',
      'বজ্রপাত',
      lightningLevel,
      'Rule-Based Live Telemetry',
      'assessment_based',
      weatherRec?.observed_at ?? null,
      ['Open-Meteo Convective Rainfall & Gust Proxy'],
      [
        `Convective rainfall proxy: 24h ${rain24h ?? 'N/A'} mm, wind gust ${gust ?? 'N/A'} km/h`,
      ],
      'No real-time lightning strike sensor network connected; reflects convective storm conditions only.',
      'সরাসরি বজ্রপাত সেন্সর যুক্ত নয়; কেবল বজ্রঝড়ের অনুকূল আবহাওয়া পরিস্থিতি নির্দেশ করে।',
      ['Avoid open haor fields, tall lone trees, and metal boats during thunderclouds'],
      ['মেঘ গর্জন করলে খোলা হাওর, মাঠ ও উঁচু গাছের নিচ থেকে নিরাপদ আশ্রয়ে যান']
    ),
    base(
      'severe_storm',
      'Severe Storm / Kalboishakhi',
      'কালবৈশাখী / তীব্র ঝড়',
      stormLevel,
      'Rule-Based Live Telemetry',
      'live_observation',
      weatherRec?.observed_at ?? null,
      ['Open-Meteo Wind Gust & Pressure Feed'],
      [
        `Sustained wind: ${wind ?? 'N/A'} km/h · Gusts: ${gust ?? 'N/A'} km/h · Pressure: ${pressure ?? 'N/A'} hPa`,
      ],
      'Localized squalls can intensify faster than hourly gridded forecasts.',
      'স্থানীয় কালবৈশাখী ঝড় প্রতি ঘণ্টার মডেলের চেয়ে দ্রুত তীব্র হতে পারে।',
      ['Secure tin roofs, loose signage, and river-ferry operations during high gusts'],
      ['দমকা বাতাসে টিনের চাল ও নৌযান চলাচলে সতর্কতা অবলম্বন করুন']
    ),
    base(
      'industrial_accident',
      'Industrial Accident',
      'শিল্প দুর্ঘটনা',
      'UNAVAILABLE',
      'Manual Incident Tracking',
      'manual_reported',
      null,
      ['Verified Emergency Incidents Queue (Manual Reporting)'],
      ['No automated industrial telemetry sensor connected; tracked exclusively via verified human incident reports.'],
      'Cannot be predicted via weather APIs; relies on Fire Service & verified citizen reports.',
      'আবহাওয়া এপিআই দিয়ে পূর্বাভাস সম্ভব নয়; যাচাইকৃত রিপোর্টের মাধ্যমে পর্যবেক্ষণ করা হয়।',
      ['Use Emergency Incidents reporting or call 16163 / 999 for immediate response'],
      ['তাৎক্ষণিক সাড়ার জন্য ১৬১৬৩ বা ৯৯৯ নম্বরে যোগাযোগ করুন']
    ),
    base(
      'chemical_leakage',
      'Chemical Leakage',
      'রাসায়নিক নির্গমন',
      'UNAVAILABLE',
      'Manual Incident Tracking',
      'manual_reported',
      null,
      ['Verified Emergency Incidents Queue (Manual Reporting)'],
      ['No automated hazmat sensor feed connected; tracked via verified human reports & Fire Service hazmat advisories.'],
      'Manual report-driven hazard category; do not assume absence of reports means zero local industrial risk.',
      'ম্যানুয়াল রিপোর্টভিত্তিক ঝুঁকি বিভাগ; কোনো গন্ধ বা ধোঁয়া দেখলে অবিলম্বে রিপোর্ট করুন।',
      ['Evacuate upwind immediately if chemical odor or plume is observed; dial 16163 / 999'],
      ['রাসায়নিক গন্ধ বা ধোঁয়া দেখলে বাতাসের বিপরীত দিকে সরে যান ও ১৬১৬৩ নম্বরে কল করুন']
    ),
    base(
      'disease_outbreak',
      'Post-Disaster Disease Outbreak',
      'দুর্যোগ-পরবর্তী রোগ প্রাদুর্ভাব',
      floodLevel === 'HIGH' || floodLevel === 'SEVERE' || floodLevel === 'CRITICAL' ? 'MODERATE' : 'LOW',
      'Manual Incident Tracking',
      'assessment_based',
      weatherRec?.observed_at ?? null,
      ['DGHS / IEDCR Manual Verification', 'Flood-Linked Waterborne Advisory'],
      [
        floodLevel === 'HIGH' || floodLevel === 'SEVERE' || floodLevel === 'CRITICAL'
          ? 'Elevated flood signal increases waterborne illness preparedness priority (ORS, purification tablets).'
          : 'No verified outbreak bulletin logged; relies on official DGHS / IEDCR health feeds.',
      ],
      'No automated clinical surveillance API connected; reflects public-health preparedness guidance only.',
      'কোনো সরাসরি ক্লিনিক্যাল সার্ভে এপিআই যুক্ত নয়; কেবল জনস্বাস্থ্য প্রস্তুতি নির্দেশিকা।',
      ['Prioritize safe drinking water, water purification tablets, and ORS kits in flood-affected unions'],
      ['বন্যাদুর্গত ইউনিয়নে বিশুদ্ধ পানি, পানি বিশুদ্ধকরণ ট্যাবলেট ও খাবার স্যালাইন অগ্রাধিকার দিন']
    ),
  ];
}

export function generateDeduplicatedAlertRecommendations(
  assessments: MultiHazardRiskAssessment[],
  events: MonitoringEvent[],
  nowIso: string
): AlertRecommendation[] {
  const seen = new Set<string>();
  const recommendations: AlertRecommendation[] = [];
  const expiresAt = new Date(Date.parse(nowIso) + 12 * 3_600_000).toISOString();

  for (const a of assessments) {
    if (a.riskLevel === 'HIGH' || a.riskLevel === 'SEVERE' || a.riskLevel === 'CRITICAL') {
      const dedupKey = `${a.hazard}:${a.regionId}:${a.riskLevel}`;
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);
      recommendations.push({
        id: `rec-${a.hazard}-${a.regionId}`,
        dedupKey,
        hazard: a.hazard,
        severity: a.riskLevel,
        regionId: a.regionId,
        locationEn: a.regionNameEn,
        locationBn: a.regionNameBn,
        source: a.sources.join(' + '),
        evidence: a.evidence.slice(0, 2).join(' | '),
        issuedAt: a.observedAt ?? nowIso,
        expiresAt,
        verificationStatus: 'Pending Human Approval',
        recommendedActionEn: a.recommendedActionsEn[0] || 'Review telemetry and prepare local response.',
        recommendedActionBn: a.recommendedActionsBn[0] || 'তথ্য যাচাই করে স্থানীয় প্রস্তুতি নিন।',
      });
    }
  }

  for (const ev of events) {
    if (ev.severity === 'HIGH' || ev.severity === 'SEVERE' || ev.severity === 'CRITICAL') {
      const dedupKey = `ev:${ev.id}`;
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);
      recommendations.push({
        id: `rec-${ev.id}`,
        dedupKey,
        hazard: ev.hazard_type,
        severity: ev.severity,
        regionId: ev.regionId || 'national',
        locationEn: ev.locationName,
        locationBn: ev.locationName,
        source: ev.source_name,
        evidence: ev.evidence,
        issuedAt: ev.observed_at,
        expiresAt: ev.valid_until ?? expiresAt,
        verificationStatus:
          ev.verification_status === 'Human-Verified Bulletin' ? 'Human-Verified Bulletin' : 'Pending Human Approval',
        recommendedActionEn:
          ev.hazard_type === 'earthquake'
            ? 'Verify local infrastructure safety & hospital readiness.'
            : 'Coordinate with district officers and verify official guidance before public broadcast.',
        recommendedActionBn:
          ev.hazard_type === 'earthquake'
            ? 'স্থানীয় অবকাঠামো ও হাসপাতালের প্রস্তুতি যাচাই করুন।'
            : 'জনসতর্কতা প্রকাশের আগে জেলা কর্মকর্তা ও সরকারি বুলেটিন যাচাই করুন।',
      });
    }
  }

  return recommendations;
}
