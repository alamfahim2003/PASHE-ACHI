export type ProviderId =
  | 'open_meteo_weather'
  | 'glofas_flood'
  | 'usgs_earthquake'
  | 'ffwc_bangladesh'
  | 'bmd_bangladesh'
  | 'nasa_firms_fire'
  | 'landslide_susceptibility';

export type ProviderConnectionStatus =
  | 'CONNECTED'
  | 'DEGRADED'
  | 'STALE'
  | 'DISCONNECTED'
  | 'UNAVAILABLE'
  | 'CONFIGURATION_REQUIRED';

export type ExtendedHazardType =
  | 'flood'
  | 'cyclone'
  | 'earthquake'
  | 'landslide'
  | 'fire'
  | 'heatwave'
  | 'drought'
  | 'lightning'
  | 'severe_storm'
  | 'industrial_accident'
  | 'chemical_leakage'
  | 'disease_outbreak';

export type MonitoringDataType =
  | 'live_observation'
  | 'model_forecast'
  | 'satellite_detection'
  | 'official_bulletin'
  | 'assessment_based'
  | 'historical_reference'
  | 'manual_reported';

export type ValidationStatus = 'VALID' | 'PARTIAL' | 'INVALID' | 'NOT_CONFIGURED' | 'FETCH_FAILED';

export type FreshnessStatus = 'FRESH' | 'AGING' | 'STALE' | 'EXPIRED' | 'UNKNOWN';

export type MonitoringRiskLevel = 'LOW' | 'MODERATE' | 'HIGH' | 'SEVERE' | 'CRITICAL' | 'UNAVAILABLE';

export interface MonitoringLocation {
  regionId: string;
  nameEn: string;
  nameBn: string;
  lat: number;
  lng: number;
}

/**
 * Canonical normalized telemetry record preserving exact separation between
 * source observation/issue time and backend fetch time.
 */
export interface NormalizedTelemetryRecord {
  id: string;
  provider_id: ProviderId;
  hazard_type: ExtendedHazardType;
  location: MonitoringLocation;
  observed_at: string | null;
  issued_at: string | null;
  fetched_at: string;
  valid_from: string | null;
  valid_until: string | null;
  data_type: MonitoringDataType;
  source_url: string;
  validation_status: ValidationStatus;
  freshness_status: FreshnessStatus;
  metrics: Record<string, number | string | boolean | null>;
  summaryEn: string;
  summaryBn: string;
}

export interface MonitoringEvent {
  id: string;
  provider_id: ProviderId;
  hazard_type: ExtendedHazardType;
  severity: Exclude<MonitoringRiskLevel, 'UNAVAILABLE'>;
  titleEn: string;
  titleBn: string;
  locationName: string;
  regionId: string | null;
  lat: number;
  lng: number;
  observed_at: string;
  fetched_at: string;
  valid_until: string | null;
  data_type: MonitoringDataType;
  verification_status: 'Verified Observation' | 'Satellite Detection (Unconfirmed)' | 'Model Forecast' | 'Human-Verified Bulletin';
  source_name: string;
  source_url: string;
  evidence: string;
  metrics?: Record<string, number | string | null>;
}

export interface ProviderSourceRecord {
  id: ProviderId;
  name: string;
  nameBn: string;
  hazards: ExtendedHazardType[];
  coverageEn: string;
  coverageBn: string;
  dataType: MonitoringDataType;
  docsUrl: string;
  endpointInfo: string;
  requiresCredentials: boolean;
  requiresAuthorization: boolean;
  credentialEnvVar?: string;
  enabled: boolean;
  refreshIntervalMinutes: number;
  staleThresholdMinutes: number;
  status: ProviderConnectionStatus;
  lastSuccessfulFetch: string | null;
  lastAttemptedFetch: string | null;
  lastObservedAt: string | null;
  nextScheduledRefresh: string | null;
  freshnessStatus: FreshnessStatus;
  consecutiveFailures: number;
  lastError: string | null;
  latestSummaryEn: string;
  latestSummaryBn: string;
  recordCount: number;
}

export interface MultiHazardRiskAssessment {
  hazard: ExtendedHazardType;
  nameEn: string;
  nameBn: string;
  regionId: string;
  regionNameEn: string;
  regionNameBn: string;
  riskLevel: MonitoringRiskLevel;
  assessmentMethod: 'Rule-Based Live Telemetry' | 'Model Forecast Analysis' | 'Terrain + Rainfall Susceptibility' | 'Manual Incident Tracking' | 'Unavailable / Configuration Required';
  dataType: MonitoringDataType;
  assessedAt: string;
  observedAt: string | null;
  sources: string[];
  evidence: string[];
  uncertaintyNoteEn: string;
  uncertaintyNoteBn: string;
  recommendedActionsEn: string[];
  recommendedActionsBn: string[];
}

export interface AlertRecommendation {
  id: string;
  dedupKey: string;
  hazard: ExtendedHazardType;
  severity: Exclude<MonitoringRiskLevel, 'UNAVAILABLE'>;
  regionId: string;
  locationEn: string;
  locationBn: string;
  source: string;
  evidence: string;
  issuedAt: string;
  expiresAt: string;
  verificationStatus: 'Pending Human Approval' | 'Human-Verified Bulletin';
  recommendedActionEn: string;
  recommendedActionBn: string;
}

export interface OfficialBulletinInput {
  agency: 'BMD' | 'FFWC' | 'DDM';
  hazard: ExtendedHazardType;
  regionId: string;
  severity: Exclude<MonitoringRiskLevel, 'UNAVAILABLE'>;
  bulletinNumber: string;
  titleEn: string;
  titleBn?: string;
  summaryEn: string;
  validHours?: number;
  sourceUrl?: string;
}

export interface MonitoringSyncLog {
  id: string;
  timestamp: string;
  provider_id: ProviderId;
  trigger: 'scheduler' | 'manual' | 'startup';
  actorName?: string;
  status: ProviderConnectionStatus;
  validationStatus: ValidationStatus;
  recordsIngested: number;
  durationMs: number;
  message: string;
}

export interface MonitoringHistoryPoint {
  id: string;
  timestamp: string;
  regionId: string;
  provider_id: ProviderId;
  temperatureC: number | null;
  rainfall24hMm: number | null;
  windSpeedKmh: number | null;
  riverDischargeM3s: number | null;
  freshness_status: FreshnessStatus;
}

export interface MonitoringOverviewResponse {
  enabled: boolean;
  schedulerActive: boolean;
  selectedRegionId: string;
  latestSyncAt: string | null;
  summary: {
    totalSources: number;
    connectedSources: number;
    attentionSources: number;
    staleSources: number;
    unavailableSources: number;
  };
  sources: ProviderSourceRecord[];
  assessments: MultiHazardRiskAssessment[];
  events: MonitoringEvent[];
  alertRecommendations: AlertRecommendation[];
}

export interface DistrictMonitoringContext {
  districtId: string;
  districtNameEn: string;
  checkedAt: string;
  activeWarnings: AlertRecommendation[];
  elevatedHazards: MultiHazardRiskAssessment[];
  liveMetrics: {
    temperatureC: number | null;
    humidityPct: number | null;
    rainfall24hMm: number | null;
    rainfall72hMm: number | null;
    windSpeedKmh: number | null;
    windGustKmh: number | null;
    riverDischargeM3s: number | null;
    riverDischargeMedianM3s: number | null;
    observedAt: string | null;
    freshness: FreshnessStatus;
  };
  prioritizationNoteEn: string;
  prioritizationNoteBn: string;
}
