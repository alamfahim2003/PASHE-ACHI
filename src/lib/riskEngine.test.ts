import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deriveOverallSituation,
  evaluateCycloneRisk,
  evaluateEarthquakeRisk,
  evaluateFireRisk,
  evaluateFloodRisk,
  evaluateLandslideRisk,
  haversineDistanceKm,
  scoreToRiskLevel,
} from './riskEngine';
import type { EmergencyIncident, LiveWeatherTelemetry, MonitoringRegion, SeismicEvent } from '../types/disaster';

const sampleRegion: MonitoringRegion = {
  id: 'sylhet',
  nameEn: 'Sylhet Basin',
  nameBn: 'সিলেট অববাহিকা',
  divisionEn: 'Sylhet',
  divisionBn: 'সিলেট',
  lat: 24.8949,
  lng: 91.8687,
  population: 3850000,
  primaryHazards: ['flood', 'earthquake', 'landslide'],
  seismicZone: 'Zone 4 (Very High)',
  coastalExposure: 'None',
  slopeSusceptibility: 'High',
  riverBasinEn: 'Surma-Kushiyara',
  riverBasinBn: 'সুরমা-কুশিয়ারা',
  dangerLevelMeters: 10.8,
};

const heavyMonsoonWeather: LiveWeatherTelemetry = {
  regionId: 'sylhet',
  fetchedAt: new Date().toISOString(),
  provenance: 'live_observation',
  source: 'Open-Meteo + GloFAS',
  temperatureC: 27,
  rainfall24hMm: 95,
  rainfall72hMm: 210,
  windSpeedKmh: 28,
  windGustKmh: 42,
  surfacePressureHpa: 1004,
  riverDischargeM3s: 2800,
  riverDischargeMedianM3s: 1400,
  dailyForecast: [],
};

test('scoreToRiskLevel maps thresholds accurately and handles null', () => {
  assert.equal(scoreToRiskLevel(null), 'INSUFFICIENT_DATA');
  assert.equal(scoreToRiskLevel(10), 'LOW');
  assert.equal(scoreToRiskLevel(30), 'MODERATE');
  assert.equal(scoreToRiskLevel(55), 'HIGH');
  assert.equal(scoreToRiskLevel(72), 'SEVERE');
  assert.equal(scoreToRiskLevel(92), 'CRITICAL');
});

test('evaluateFloodRisk returns INSUFFICIENT_DATA when live telemetry is missing', () => {
  const result = evaluateFloodRisk(sampleRegion, null, []);
  assert.equal(result.riskLevel, 'INSUFFICIENT_DATA');
  assert.equal(result.score, null);
  assert.equal(result.provenance, 'unavailable');
});

test('evaluateFloodRisk elevates risk under heavy rainfall and high GloFAS discharge', () => {
  const result = evaluateFloodRisk(sampleRegion, heavyMonsoonWeather, []);
  assert.ok(['HIGH', 'SEVERE', 'CRITICAL'].includes(result.riskLevel));
  assert.ok((result.score ?? 0) >= 60);
});

test('evaluateCycloneRisk never invents storm tracks and flags INSUFFICIENT_DATA if unavailable', () => {
  const missing = evaluateCycloneRisk(sampleRegion, null);
  assert.equal(missing.riskLevel, 'INSUFFICIENT_DATA');
  assert.match(missing.explanationEn, /never invents cyclone tracks/i);
});

test('evaluateEarthquakeRisk includes explicit no-prediction disclaimer and scores verified USGS event', () => {
  const quake: SeismicEvent = {
    id: 'usgs-test-1',
    magnitude: 5.2,
    depthKm: 18,
    place: 'Near Sylhet, Bangladesh',
    timeIso: new Date().toISOString(),
    lat: 25.0,
    lng: 91.9,
    source: 'USGS FDSN Event Web Service',
    provenance: 'live_observation',
  };
  const result = evaluateEarthquakeRisk(sampleRegion, [quake], true);
  assert.ok(['SEVERE', 'HIGH', 'CRITICAL'].includes(result.riskLevel));
  assert.match(result.explanationEn, /never predicts future earthquake/i);
});

test('evaluateLandslideRisk elevates risk on steep hills with high 72h rainfall', () => {
  const result = evaluateLandslideRisk(sampleRegion, heavyMonsoonWeather);
  assert.ok(['HIGH', 'SEVERE', 'CRITICAL'].includes(result.riskLevel));
});

test('evaluateFireRisk elevates risk when verified fire incidents exist in selected region', () => {
  const fireInc: EmergencyIncident = {
    id: 'inc-fire-1',
    code: 'PA-FIRE-01',
    hazard: 'fire',
    regionId: 'sylhet',
    locationText: 'Industrial Road, Sylhet',
    lat: 24.89,
    lng: 91.87,
    severity: 'SEVERE',
    description: 'Factory warehouse smoke reported',
    supportNeeds: ['fire_suppression'],
    status: 'Verified',
    reporterName: 'Citizen',
    inputChannel: 'text',
    provenance: 'live_observation',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    auditLog: [],
  };
  const result = evaluateFireRisk(sampleRegion, [fireInc]);
  assert.ok(['HIGH', 'SEVERE', 'CRITICAL'].includes(result.riskLevel));
  assert.match(result.explanationEn, /Never auto-dispatches/i);
});

test('deriveOverallSituation never returns ALL_CLEAR when any hazard has INSUFFICIENT_DATA', () => {
  const missing = evaluateFloodRisk(sampleRegion, null, []);
  const lowFire = evaluateFireRisk(sampleRegion, []);
  const overall = deriveOverallSituation([missing, lowFire]);
  assert.notEqual(overall.status, 'ALL_CLEAR');
  assert.equal(overall.hasMissingData, true);
});

test('haversineDistanceKm calculates Dhaka to Sylhet roughly 190-210 km', () => {
  const d = haversineDistanceKm(23.8103, 90.4125, 24.8949, 91.8687);
  assert.ok(d > 175 && d < 220, `Expected ~195 km, got ${d}`);
});
