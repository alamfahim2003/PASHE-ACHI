import React, { useState } from 'react';
import { AlertTriangle, Building2, CheckCircle2, Lock, Plus, ShieldCheck, UserCheck } from 'lucide-react';
import type {
  EmergencyIncident,
  HazardId,
  IncidentStatus,
  Language,
  RescueRequest,
  ShelterFacility,
  UserRole,
} from '../../types/disaster';
import { HAZARD_META, t } from '../../data/i18n';
import { canManageIncidents } from '../../lib/incidentWorkflow';
import { EmptyState, HazardIcon, RiskIndicator } from '../ui/Primitives';
import { EmergencyIncidentsWorkspace } from './EmergencyIncidentsWorkspace';

interface RespondViewsProps {
  mode: 'incidents' | 'rescue' | 'shelters';
  lang: Language;
  userRole: UserRole;
  searchQuery: string;
  incidents: EmergencyIncident[];
  rescueRequests: RescueRequest[];
  shelters: ShelterFacility[];
  onTransitionIncident: (incidentId: string, nextStatus: IncidentStatus, note: string, assignedTeam?: string) => void;
  onApproveRescue: (rescueId: string, unitName: string) => void;
  onAdvanceRescue: (rescueId: string, nextStatus: RescueRequest['status']) => void;
  onUpdateShelterStatus: (shelterId: string, status: ShelterFacility['status']) => void;
  onOpenReportModal: (hazard?: HazardId) => void;
}

export function RespondViews({
  mode,
  lang,
  userRole,
  searchQuery,
  incidents,
  rescueRequests,
  shelters,
  onTransitionIncident,
  onApproveRescue,
  onAdvanceRescue,
  onUpdateShelterStatus,
  onOpenReportModal,
}: RespondViewsProps) {
  const [shelterTypeFilter, setShelterTypeFilter] = useState<ShelterFacility['type'] | 'all'>('all');

  const canManage = canManageIncidents(userRole);
  const q = searchQuery.trim().toLowerCase();

  if (mode === 'incidents') {
    return (
      <EmergencyIncidentsWorkspace
        lang={lang}
        userRole={userRole}
        searchQuery={searchQuery}
        incidents={incidents}
        onTransitionIncident={onTransitionIncident}
        onOpenReportModal={onOpenReportModal}
      />
    );
  }

  if (mode === 'rescue') {
    return (
      <div className="space-y-5">
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#10243A]">
              {t(lang, 'Rescue Coordination & Human Dispatch Approval', 'উদ্ধার সমন্বয় ও মানব-অনুমোদিত ডিসপ্যাচ')}
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              {t(
                lang,
                'No rescue unit is dispatched automatically. Authorized responders must approve and assign verified field units.',
                'স্বয়ংক্রিয়ভাবে কোনো উদ্ধার দল পাঠানো হয় না। অনুমোদিত রেসপন্ডারদের যাচাই ও অনুমোদন আবশ্যক।'
              )}
            </p>
          </div>
          <span className="text-xs font-mono-num font-semibold text-[#10243A]">
            999 · BFSCD 16163
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {rescueRequests.map((req) => (
            <div key={req.id} className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#10243A]">
                  <HazardIcon hazard={req.hazard} className="w-4 h-4 text-[#DC2626]" />
                  <span className="font-mono-num">{req.code}</span>
                  <span>·</span>
                  <span className="text-[#C2410C]">{req.priority}</span>
                </div>
                <span className="text-xs font-semibold text-[#2563EB]">{req.status}</span>
              </div>

              <div>
                <h3 className="text-sm font-bold text-[#10243A]">{req.locationText}</h3>
                <p className="text-xs text-[#475569] mt-1">{req.notes}</p>
              </div>

              <div className="flex items-center justify-between text-xs text-[#64748B] pt-2 border-t border-[#F1F5F9]">
                <span>
                  {t(lang, 'People:', 'মানুষ:')}{' '}
                  <strong className="font-mono-num text-[#10243A]">{req.peopleCount}</strong>
                </span>
                <span>
                  {t(lang, 'Assigned:', 'দল:')} <strong className="text-[#10243A]">{req.assignedUnit}</strong>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2">
                {!req.humanApproved ? (
                  <button
                    type="button"
                    disabled={!canManage}
                    onClick={() => onApproveRescue(req.id, `${req.hazard.toUpperCase()} Rapid Field Team`)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:bg-[#94A3B8] rounded-lg"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    {t(lang, 'Approve & Assign Unit', 'অনুমোদন ও দল নির্ধারণ')}
                  </button>
                ) : req.status !== 'Evacuated' ? (
                  <button
                    type="button"
                    disabled={!canManage}
                    onClick={() =>
                      onAdvanceRescue(req.id, req.status === 'Team Dispatched' ? 'On Scene' : 'Evacuated')
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#16A36A] hover:bg-[#15803D] disabled:bg-[#94A3B8] rounded-lg"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {req.status === 'Team Dispatched'
                      ? t(lang, 'Mark On Scene', 'ঘটনাস্থলে পৌঁছেছে')
                      : t(lang, 'Mark Evacuated', 'উদ্ধার সম্পন্ন')}
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#15803D]">
                    <ShieldCheck className="w-4 h-4" />
                    {t(lang, 'Evacuation Completed', 'নিরাপদ উদ্ধার সম্পন্ন')}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Shelters & Resources view
  const filteredShelters = shelters.filter((s) => {
    if (shelterTypeFilter !== 'all' && s.type !== shelterTypeFilter) return false;
    if (q && !`${s.nameEn} ${s.nameBn} ${s.addressEn} ${s.addressBn}`.toLowerCase().includes(q)) return false;
    return true;
  });

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#10243A]">
            {t(lang, 'Verified Shelters, Fire Stations & Emergency Facilities', 'যাচাইকৃত আশ্রয়কেন্দ্র, ফায়ার স্টেশন ও জরুরি কেন্দ্র')}
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            {t(
              lang,
              'Zero private personal phone numbers stored. Displays verified accessibility and capacity status.',
              'ব্যক্তিগত ফোন নম্বর সংরক্ষণ করা হয় না। যাচাইকৃত ধারণক্ষমতা ও প্রবেশযোগ্যতা তথ্য প্রদর্শিত।'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
          {(
            [
              { id: 'all', en: 'All', bn: 'সব' },
              { id: 'flood_shelter', en: 'Flood', bn: 'বন্যা' },
              { id: 'cyclone_shelter', en: 'Cyclone', bn: 'ঘূর্ণিঝড়' },
              { id: 'fire_station', en: 'Fire Stations', bn: 'ফায়ার স্টেশন' },
              { id: 'hospital', en: 'Hospitals', bn: 'হাসপাতাল' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setShelterTypeFilter(f.id)}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                shelterTypeFilter === f.id ? 'bg-[#10243A] text-white' : 'text-[#475569] hover:text-[#10243A]'
              }`}
            >
              {lang === 'bn' ? f.bn : f.en}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredShelters.map((s) => {
          const pct = Math.min(100, Math.round((s.occupancy / Math.max(1, s.capacity)) * 100));
          return (
            <div key={s.id} className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-medium text-[#64748B]">
                    <Building2 className="w-3.5 h-3.5 text-[#2563EB]" />
                    <span className="capitalize">{s.type.replace('_', ' ')}</span>
                  </div>
                  <h3 className="text-sm font-bold text-[#10243A] mt-1">
                    {lang === 'bn' ? s.nameBn : s.nameEn}
                  </h3>
                  <p className="text-xs text-[#64748B]">{lang === 'bn' ? s.addressBn : s.addressEn}</p>
                </div>
                <span
                  className={`text-xs font-semibold whitespace-nowrap ${
                    s.status === 'Open'
                      ? 'text-[#15803D]'
                      : s.status === 'Full'
                        ? 'text-[#DC2626]'
                        : 'text-[#2563EB]'
                  }`}
                >
                  {s.status}
                </span>
              </div>

              <p className="text-xs text-[#475569]">
                {lang === 'bn' ? s.accessibilityBn : s.accessibilityEn}
              </p>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs text-[#64748B]">
                  <span>{t(lang, 'Occupancy', 'বর্তমান অবস্থান')}</span>
                  <span className="font-mono-num font-semibold text-[#10243A]">
                    {s.occupancy} / {s.capacity} ({pct}%)
                  </span>
                </div>
                <div className="h-1.5 w-full bg-[#F1F5F9] rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${pct > 85 ? 'bg-[#DC2626]' : pct > 55 ? 'bg-[#F59E0B]' : 'bg-[#16A36A]'}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#F1F5F9] text-[11px] text-[#64748B]">
                <span className="truncate">{s.source}</span>
                {canManage && (
                  <select
                    value={s.status}
                    onChange={(e) => onUpdateShelterStatus(s.id, e.target.value as ShelterFacility['status'])}
                    aria-label={`Update status for ${s.nameEn}`}
                    className="px-2 py-1 text-xs border border-[#CBD5E1] rounded bg-white text-[#10243A]"
                  >
                    <option value="Open">Open</option>
                    <option value="Standby">Standby</option>
                    <option value="Full">Full</option>
                    <option value="Needs Verification">Needs Verification</option>
                  </select>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
