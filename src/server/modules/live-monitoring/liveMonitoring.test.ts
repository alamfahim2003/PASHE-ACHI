import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BANGLADESH_MONITORING_LOCATIONS,
  buildLandslideSusceptibilityRecord,
  buildMultiHazardAssessments,
  computeFreshnessStatus,
  generateDeduplicatedAlertRecommendations,
  parseNasaFirmsCsv,
  validateAndNormalizeGlofasFlood,
  validateAndNormalizeOpenMeteoWeather,
  validateAndNormalizeUsgsEvents,
} from './validators';
import { LiveMonitoringService } from './syncService';

test('validateAndNormalizeOpenMeteoWeather preserves source observed_at separately from fetched_at', () => {
  const raw = {
    current: {
      time: '2026-12-12T18:00',
      temperature_2m: 28.4,
      relative_humidity_2m: 79,
      precipitation: 4.2,
      rain: 4.2,
      wind_speed_10m: 18.5,
      wind_direction_10m: 145,
      wind_gusts_10m: 31.2,
      surface_pressure: 1006.3,
    },
    daily: {
      time: ['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'],
      precipitation_sum: [12, 20, 35, 42, 18],
      temperature_2m_max: [29, 30, 28, 29, 31],
      wind_speed_10m_max: [20, 22, 25, 29, 18],
    },
  };
  const fetchedAt = '2026-12-12T12:20:00.000Z';
  const rec = validateAndNormalizeOpenMeteoWeather(
    raw,
    { regionId: 'sylhet', nameEn: 'Sylhet Basin', nameBn: 'সিলেট', lat: 24.89, lng: 91.86 },
    fetchedAt,
    'https://api.open-meteo.com/v1/forecast'
  );
  assert.ok(rec);
  assert.equal(rec.observed_at, '2026-12-12T12:00:00.000Z');
  assert.equal(rec.fetched_at, fetchedAt);
  assert.notEqual(rec.observed_at, rec.fetched_at);
  assert.equal(rec.metrics.rainfall24hMm, 42);
  assert.equal(rec.metrics.rainfall72hMm, 97);
  assert.equal(rec.metrics.humidityPct, 79);
  assert.equal(rec.validation_status, 'VALID');
});

test('validateAndNormalizeGlofasFlood explicitly marks modelled forecast data as non-gauge', () => {
  const raw = {
    daily: {
      time: ['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'],
      river_discharge: [120, 140, 200, 320, 290],
      river_discharge_median: [110, 110, 110, 110, 110],
      river_discharge_max: [150, 180, 250, 380, 350],
    },
  };
  const rec = validateAndNormalizeGlofasFlood(
    raw,
    { regionId: 'sunamganj', nameEn: 'Sunamganj Haor', nameBn: 'সুনামগঞ্জ', lat: 25.06, lng: 91.39 },
    '2026-12-12T12:20:00.000Z',
    'https://flood-api.open-meteo.com/v1/flood'
  );
  assert.ok(rec);
  assert.equal(rec.data_type, 'model_forecast');
  assert.equal(rec.metrics.isModelledForecast, true);
  assert.equal(rec.metrics.riverDischargeM3s, 320);
  assert.ok(Number(rec.metrics.dischargeRatio) > 2.5);
});

test('parseNasaFirmsCsv labels thermal detections as unconfirmed satellite detections', () => {
  const csv = [
    'latitude,longitude,bright_ti4,scan,track,acq_date,acq_time,satellite,instrument,confidence,version,bright_ti5,frp,daynight',
    '22.356,91.783,335.2,0.4,0.4,2026-12-12,0630,N,VIIRS,h,2.0NRT,295.1,18.4,D',
  ].join('\n');
  const events = parseNasaFirmsCsv(csv, '2026-12-12T12:20:00.000Z', 'https://firms.modaps.eosdis.nasa.gov/');
  assert.ok(events);
  assert.equal(events.length, 1);
  assert.equal(events[0].data_type, 'satellite_detection');
  assert.equal(events[0].verification_status, 'Satellite Detection (Unconfirmed)');
  assert.equal(events[0].severity, 'HIGH');
});

test('validateAndNormalizeUsgsEvents rejects invalid payloads and validates GeoJSON earthquakes', () => {
  assert.equal(validateAndNormalizeUsgsEvents({ invalid: true }, '2026-12-12T12:20:00.000Z', 'https://usgs.gov'), null);
  const valid = validateAndNormalizeUsgsEvents(
    {
      type: 'FeatureCollection',
      features: [
        {
          id: 'us123',
          geometry: { coordinates: [94.8, 25.1, 35.4] },
          properties: { mag: 4.8, place: '79 km SE of Phek, India', time: Date.parse('2026-12-09T17:32:00.000Z') },
        },
      ],
    },
    '2026-12-12T12:20:00.000Z',
    'https://earthquake.usgs.gov/fdsnws/event/1/'
  );
  assert.ok(valid);
  assert.equal(valid.length, 1);
  assert.equal(valid[0].observed_at, '2026-12-09T17:32:00.000Z');
  assert.equal(valid[0].severity, 'HIGH');
});

test('computeFreshnessStatus detects FRESH, AGING, STALE, and EXPIRED accurately', () => {
  const now = Date.parse('2026-12-12T12:00:00.000Z');
  assert.equal(computeFreshnessStatus('2026-12-12T11:50:00.000Z', 45, now), 'FRESH');
  assert.equal(computeFreshnessStatus('2026-12-12T11:25:00.000Z', 45, now), 'AGING');
  assert.equal(computeFreshnessStatus('2026-12-12T10:30:00.000Z', 45, now), 'STALE');
  assert.equal(computeFreshnessStatus('2026-12-12T11:50:00.000Z', 45, now, '2026-12-12T11:55:00.000Z'), 'EXPIRED');
});

test('LiveMonitoringService retains prior valid record marked STALE on subsequent provider failure without inventing fake data', async () => {
  let shouldFail = false;
  const svc = new LiveMonitoringService({
    open_meteo_weather: async () => {
      if (shouldFail) {
        return {
          status: 'UNAVAILABLE',
          validationStatus: 'FETCH_FAILED',
          telemetryRecords: [],
          events: [],
          observedAt: null,
          error: 'Simulated upstream timeout',
          summaryEn: 'Unreachable',
          summaryBn: 'অনুপলব্ধ',
        };
      }
      const freshObservedIso = new Date(Date.now() - 2 * 60_000).toISOString();
      const fetchedIso = new Date().toISOString();
      const validUntilIso = new Date(Date.now() + 6 * 3600_000).toISOString();
      return {
        status: 'CONNECTED',
        validationStatus: 'VALID',
        telemetryRecords: [
          {
            id: 'omw-sylhet',
            provider_id: 'open_meteo_weather',
            hazard_type: 'severe_storm',
            location: { regionId: 'sylhet', nameEn: 'Sylhet Basin', nameBn: 'সিলেট', lat: 24.89, lng: 91.86 },
            observed_at: freshObservedIso,
            issued_at: freshObservedIso,
            fetched_at: fetchedIso,
            valid_from: freshObservedIso,
            valid_until: validUntilIso,
            data_type: 'live_observation',
            source_url: 'https://api.open-meteo.com/v1/forecast',
            validation_status: 'VALID',
            freshness_status: 'FRESH',
            metrics: { temperatureC: 27, rainfall24hMm: 10, rainfall72hMm: 22, windSpeedKmh: 12 },
            summaryEn: '27°C',
            summaryBn: '২৭°সে',
          },
        ],
        events: [],
        observedAt: freshObservedIso,
        error: null,
        summaryEn: 'OK',
        summaryBn: 'সচল',
      };
    },
  });

  const first = await svc.syncProvider('open_meteo_weather', 'manual', 'Test');
  assert.equal(first.status, 'CONNECTED');
  assert.equal(first.freshnessStatus, 'FRESH');

  shouldFail = true;
  const second = await svc.syncProvider('open_meteo_weather', 'manual', 'Test');
  assert.equal(second.status, 'STALE');
  assert.equal(second.freshnessStatus, 'STALE');
  const detail = svc.getSourceDetail('open_meteo_weather');
  assert.equal(detail?.telemetry.length, 1);
  assert.equal(detail?.telemetry[0].freshness_status, 'STALE');
  assert.equal(detail?.telemetry[0].metrics.temperatureC, 27);
});

test('12-hazard risk assessment and deduplicated alert recommendations cover all 12 hazards transparently', () => {
  const profile = BANGLADESH_MONITORING_LOCATIONS.find((l) => l.id === 'bandarban')!;
  const weatherRec = validateAndNormalizeOpenMeteoWeather(
    {
      current: {
        time: '2026-12-12T18:00',
        temperature_2m: 39.2,
        relative_humidity_2m: 68,
        precipitation: 15,
        rain: 15,
        wind_speed_10m: 30,
        wind_direction_10m: 180,
        wind_gusts_10m: 58,
        surface_pressure: 1001,
      },
      daily: {
        time: ['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12'],
        precipitation_sum: [55, 60, 50, 80],
        temperature_2m_max: [38, 39, 39.5, 40.2],
        wind_speed_10m_max: [40, 45, 50, 60],
      },
    },
    { regionId: profile.id, nameEn: profile.nameEn, nameBn: profile.nameBn, lat: profile.lat, lng: profile.lng },
    '2026-12-12T12:05:00.000Z',
    'https://api.open-meteo.com/v1/forecast'
  )!;
  const lsRec = buildLandslideSusceptibilityRecord(profile, weatherRec, '2026-12-12T12:05:00.000Z');
  const assessments = buildMultiHazardAssessments(profile, weatherRec, undefined, lsRec, [], '2026-12-12T12:05:00.000Z');
  assert.equal(assessments.length, 12);
  assert.equal(assessments.find((a) => a.hazard === 'landslide')?.riskLevel, 'SEVERE');
  assert.equal(assessments.find((a) => a.hazard === 'industrial_accident')?.riskLevel, 'UNAVAILABLE');
  const recs = generateDeduplicatedAlertRecommendations(assessments, [], '2026-12-12T12:05:00.000Z');
  const uniqueKeys = new Set(recs.map((r) => r.dedupKey));
  assert.equal(recs.length, uniqueKeys.size);
  assert.ok(recs.every((r) => r.verificationStatus === 'Pending Human Approval'));
});
