export type Language = 'en' | 'bn';

export type HazardId = 'flood' | 'cyclone' | 'earthquake' | 'landslide' | 'fire';

export type RiskLevel =
  | 'LOW'
  | 'MODERATE'
  | 'HIGH'
  | 'SEVERE'
  | 'CRITICAL'
  | 'INSUFFICIENT_DATA';

export type SituationStatus =
  | 'ALL_CLEAR'
  | 'MONITORING'
  | 'ELEVATED_RISK'
  | 'ACTIVE_EMERGENCY'
  | 'INSUFFICIENT_DATA';

export type DataProvenance =
  | 'live_observation'
  | 'official_forecast'
  | 'model_guidance'
  | 'historical'
  | 'demo'
  | 'unavailable';

export type IncidentStatus =
  | 'Submitted'
  | 'Under Review'
  | 'Verified'
  | 'Assigned'
  | 'In Progress'
  | 'Resolved'
  | 'Rejected';

export type UserRole = 'citizen' | 'responder' | 'coordinator' | 'admin';

export type NavSectionId =
  | 'overview'
  | 'live-monitoring'
  | 'map'
  | 'hazards'
  | 'hazard-flood'
  | 'hazard-cyclone'
  | 'hazard-earthquake'
  | 'hazard-landslide'
  | 'hazard-fire'
  | 'risk-assessment'
  | 'prevention'
  | 'early-warnings'
  | 'incidents'
  | 'rescue'
  | 'shelters'
  | 'recovery'
  | 'relief-portal'
  | 'relief-district'
  | 'relief-allocation'
  | 'relief-distribution'
  | 'relief-ngo'
  | 'relief-map'
  | 'relief-admin'
  | 'assistant'
  | 'help-safety'
  | 'settings';

export interface MonitoringRegion {
  id: string;
  nameEn: string;
  nameBn: string;
  divisionEn: string;
  divisionBn: string;
  lat: number;
  lng: number;
  population: number;
  primaryHazards: HazardId[];
  seismicZone: 'Zone 1 (Low)' | 'Zone 2 (Moderate)' | 'Zone 3 (High)' | 'Zone 4 (Very High)';
  coastalExposure: 'None' | 'Moderate' | 'High' | 'Very High';
  slopeSusceptibility: 'Low' | 'Moderate' | 'High' | 'Very High';
  riverBasinEn: string;
  riverBasinBn: string;
  dangerLevelMeters?: number;
}

export interface RiskAssessment {
  hazard: HazardId;
  regionId: string;
  regionNameEn: string;
  regionNameBn: string;
  riskLevel: RiskLevel;
  score: number | null;
  assessedAt: string;
  dataSource: string;
  provenance: DataProvenance;
  freshnessMinutes: number | null;
  confidence: 'High' | 'Moderate' | 'Low' | 'Unavailable';
  summaryEn: string;
  summaryBn: string;
  explanationEn: string;
  explanationBn: string;
  recommendedActionEn: string;
  recommendedActionBn: string;
  keyMetricLabelEn: string;
  keyMetricLabelBn: string;
  keyMetricValue: string;
  factors: Array<{
    nameEn: string;
    nameBn: string;
    value: string;
    impact: 'low' | 'moderate' | 'high';
  }>;
}

export interface LiveWeatherTelemetry {
  regionId: string;
  fetchedAt: string;
  provenance: DataProvenance;
  source: string;
  temperatureC: number | null;
  rainfall24hMm: number | null;
  rainfall72hMm: number | null;
  windSpeedKmh: number | null;
  windGustKmh: number | null;
  surfacePressureHpa: number | null;
  riverDischargeM3s: number | null;
  riverDischargeMedianM3s: number | null;
  dailyForecast: Array<{
    date: string;
    rainMm: number;
    maxWindKmh: number;
    dischargeM3s: number | null;
  }>;
  error?: string;
}

export interface SeismicEvent {
  id: string;
  magnitude: number;
  depthKm: number;
  place: string;
  timeIso: string;
  lat: number;
  lng: number;
  source: string;
  provenance: DataProvenance;
  url?: string;
  distanceFromSelectedKm?: number;
}

export interface DisasterAlert {
  id: string;
  code: string;
  hazard: HazardId;
  regionId: string;
  areaEn: string;
  areaBn: string;
  severity: Exclude<RiskLevel, 'INSUFFICIENT_DATA'>;
  titleEn: string;
  titleBn: string;
  messageEn: string;
  messageBn: string;
  issuedAt: string;
  source: string;
  provenance: DataProvenance;
  verificationStatus: 'Human Approved' | 'Official Bulletin' | 'Draft Pending Review';
  approvedBy?: string;
  checks?: {
    sourceVerified: boolean;
    areaTimeVerified: boolean;
    officerApproved: boolean;
  };
}

export interface EmergencyIncident {
  id: string;
  code: string;
  hazard: HazardId;
  regionId: string;
  locationText: string;
  lat: number;
  lng: number;
  severity: Exclude<RiskLevel, 'INSUFFICIENT_DATA'>;
  description: string;
  supportNeeds: Array<'rescue' | 'shelter' | 'medical' | 'safe_water' | 'food' | 'fire_suppression'>;
  status: IncidentStatus;
  reporterName: string;
  inputChannel: 'text' | 'voice';
  photoDataUrl?: string;
  aiClassification?: {
    suggestedHazard: HazardId;
    suggestedSeverity: Exclude<RiskLevel, 'INSUFFICIENT_DATA'>;
    confidence: number;
    rationale: string;
  };
  assignedTeam?: string;
  peopleAffected?: number;
  provenance: 'live_observation' | 'demo';
  createdAt: string;
  updatedAt: string;
  auditLog: Array<{
    timestamp: string;
    actor: string;
    role: UserRole;
    note: string;
  }>;
}

export interface ShelterFacility {
  id: string;
  nameEn: string;
  nameBn: string;
  type: 'flood_shelter' | 'cyclone_shelter' | 'fire_station' | 'hospital' | 'emergency_hub';
  regionId: string;
  addressEn: string;
  addressBn: string;
  lat: number;
  lng: number;
  capacity: number;
  occupancy: number;
  status: 'Open' | 'Standby' | 'Full' | 'Needs Verification';
  accessibilityEn: string;
  accessibilityBn: string;
  hazardsSupported: HazardId[];
  lastVerifiedAt: string;
  source: string;
  provenance: DataProvenance;
}

export interface RescueRequest {
  id: string;
  code: string;
  incidentId?: string;
  hazard: HazardId;
  regionId: string;
  locationText: string;
  peopleCount: number;
  priority: 'Immediate' | 'High' | 'Standard';
  assignedUnit: string;
  status: 'Pending Approval' | 'Team Dispatched' | 'On Scene' | 'Evacuated';
  humanApproved: boolean;
  createdAt: string;
  notes: string;
}

export interface RecoveryProject {
  id: string;
  titleEn: string;
  titleBn: string;
  hazard: HazardId;
  regionId: string;
  stage: 'Damage Assessment' | 'Relief Distribution' | 'Rehabilitation' | 'Completed';
  householdsAssisted: number;
  targetHouseholds: number;
  completionPct: number;
  leadAgency: string;
  updatedAt: string;
  provenance: DataProvenance;
}

export interface DataSourceStatus {
  id: string;
  name: string;
  hazards: HazardId[];
  updateFrequency: string;
  lastUpdated: string | null;
  status: 'Operational' | 'Degraded' | 'Demo Fallback' | 'Unavailable';
  provenance: DataProvenance;
  attribution: string;
}

export interface AgentReport {
  agentId:
    | 'detection'
    | 'risk'
    | 'vulnerability'
    | 'early_warning'
    | 'response'
    | 'resource'
    | 'recovery'
    | 'orchestrator';
  nameEn: string;
  nameBn: string;
  status: 'Active' | 'Advisory Ready' | 'Requires Human Approval';
  summary: string;
  findings: string[];
  recommendedAction: string;
  confidence: 'High' | 'Moderate' | 'Low';
  provenance: string;
  timestamp: string;
}
