import type { EmergencyIncident, HazardId, IncidentStatus, RiskLevel, UserRole } from '../types/disaster';

export const INCIDENT_STATUS_FLOW: IncidentStatus[] = [
  'Submitted',
  'Under Review',
  'Verified',
  'Assigned',
  'In Progress',
  'Resolved',
  'Rejected',
];

const ALLOWED_TRANSITIONS: Record<IncidentStatus, IncidentStatus[]> = {
  Submitted: ['Under Review', 'Verified', 'Rejected'],
  'Under Review': ['Verified', 'Assigned', 'Rejected'],
  Verified: ['Assigned', 'In Progress', 'Resolved', 'Rejected'],
  Assigned: ['In Progress', 'Resolved'],
  'In Progress': ['Resolved'],
  Resolved: [],
  Rejected: [],
};

export function canTransitionIncidentStatus(
  from: IncidentStatus,
  to: IncidentStatus,
  role: UserRole
): boolean {
  if (role === 'citizen') {
    return false;
  }
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function canPublishOfficialAlert(role: UserRole): boolean {
  return role === 'coordinator' || role === 'admin';
}

export function canManageIncidents(role: UserRole): boolean {
  return role === 'responder' || role === 'coordinator' || role === 'admin';
}

export function transitionIncident(
  incident: EmergencyIncident,
  nextStatus: IncidentStatus,
  actor: string,
  role: UserRole,
  note: string,
  assignedTeam?: string
): { ok: true; incident: EmergencyIncident } | { ok: false; error: string } {
  if (!canManageIncidents(role)) {
    return { ok: false, error: 'Only authorized responders or coordinators can change incident verification status.' };
  }
  if (!canTransitionIncidentStatus(incident.status, nextStatus, role)) {
    return { ok: false, error: `Invalid transition from ${incident.status} to ${nextStatus}.` };
  }
  const nowIso = new Date().toISOString();
  return {
    ok: true,
    incident: {
      ...incident,
      status: nextStatus,
      assignedTeam: assignedTeam ?? incident.assignedTeam,
      updatedAt: nowIso,
      auditLog: [
        {
          timestamp: nowIso,
          actor,
          role,
          note: note.trim() || `Status updated to ${nextStatus}`,
        },
        ...incident.auditLog,
      ],
    },
  };
}

export function classifyIncidentDeterministic(text: string, fallbackHazard: HazardId = 'flood'): {
  suggestedHazard: HazardId;
  suggestedSeverity: Exclude<RiskLevel, 'INSUFFICIENT_DATA'>;
  confidence: number;
  rationale: string;
} {
  const normalized = text.toLowerCase();
  const scores: Record<HazardId, number> = {
    flood: 0,
    cyclone: 0,
    earthquake: 0,
    landslide: 0,
    fire: 0,
  };

  const keywords: Record<HazardId, string[]> = {
    flood: ['flood', 'water', 'river', 'embankment', 'submerged', 'boat', 'rain', 'বন্যা', 'পানি', 'নদী', 'বাঁধ', 'ডুবে', 'নৌকা', 'জলাবদ্ধতা'],
    cyclone: ['cyclone', 'storm', 'surge', 'wind', 'coast', 'signal', 'ঘূর্ণিঝড়', 'ঝড়', 'জলোচ্ছ্বাস', 'বাতাস', 'উপকূল', 'সংকেত'],
    earthquake: ['earthquake', 'tremor', 'quake', 'crack', 'building', 'collapsed', 'ভূমিকম্প', 'কম্পন', 'ফাটল', 'ভবন', 'ধসে'],
    landslide: ['landslide', 'hill', 'slope', 'mud', 'soil', 'পাহাড়', 'ভূমিধস', 'মাটি', 'ঢাল', 'পাহাড়'],
    fire: ['fire', 'smoke', 'flame', 'burn', 'factory', 'cylinder', 'gas', 'আগুন', 'ধোঁয়া', 'অগ্নিকাণ্ড', 'কারখানা', 'গ্যাস', 'ধোঁয়া'],
  };

  (Object.keys(keywords) as HazardId[]).forEach((hazard) => {
    for (const kw of keywords[hazard]) {
      if (normalized.includes(kw)) {
        scores[hazard] += 1;
      }
    }
  });

  let bestHazard: HazardId = fallbackHazard;
  let bestScore = 0;
  (Object.keys(scores) as HazardId[]).forEach((hazard) => {
    if (scores[hazard] > bestScore) {
      bestScore = scores[hazard];
      bestHazard = hazard;
    }
  });

  const criticalTerms = ['trapped', 'collapsed', 'unconscious', 'spreading fast', 'submerged roof', 'আটকে', 'ধসে পড়েছে', 'ছড়িয়ে পড়ছে', 'ডুবে গেছে', 'জরুরি উদ্ধার'];
  const severeTerms = ['rising fast', 'heavy smoke', 'injured', 'evacuate', 'উদ্ধার', 'আহত', 'তীব্র', 'ধোঁয়া'];
  const highTerms = ['blocked road', 'factory', 'embankment', 'পানি ঢুকছে', 'রাস্তা বন্ধ', 'কারখানা'];

  let suggestedSeverity: Exclude<RiskLevel, 'INSUFFICIENT_DATA'> = 'MODERATE';
  if (criticalTerms.some((t) => normalized.includes(t))) {
    suggestedSeverity = 'CRITICAL';
  } else if (severeTerms.some((t) => normalized.includes(t))) {
    suggestedSeverity = 'SEVERE';
  } else if (highTerms.some((t) => normalized.includes(t)) || bestScore >= 2) {
    suggestedSeverity = 'HIGH';
  }

  return {
    suggestedHazard: bestHazard,
    suggestedSeverity,
    confidence: bestScore >= 2 ? 0.84 : bestScore === 1 ? 0.68 : 0.45,
    rationale:
      bestScore > 0
        ? `Matched ${bestScore} verified ${bestHazard} hazard keyword(s) in report text (deterministic pre-triage; requires responder review).`
        : 'No strong hazard keyword match; defaulted to user-selected hazard category pending human review.',
  };
}
