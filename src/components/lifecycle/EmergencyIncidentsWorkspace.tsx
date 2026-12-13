import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Lock,
  MapPin,
  Plus,
  Send,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type {
  EmergencyIncident,
  HazardId,
  IncidentStatus,
  Language,
  UserRole,
} from '../../types/disaster';
import { HAZARD_META, t } from '../../data/i18n';
import { canManageIncidents, canTransitionIncidentStatus } from '../../lib/incidentWorkflow';
import { EmptyState, HazardIcon, IncidentStatusLabel, RiskIndicator } from '../ui/Primitives';

interface EmergencyIncidentsWorkspaceProps {
  lang: Language;
  userRole: UserRole;
  searchQuery: string;
  incidents: EmergencyIncident[];
  onTransitionIncident: (
    incidentId: string,
    nextStatus: IncidentStatus,
    note: string,
    assignedTeam?: string
  ) => void;
  onOpenReportModal: (hazard?: HazardId) => void;
}

const PROGRESS_STAGES: Array<{ id: string; en: string; bn: string; match: IncidentStatus[] }> = [
  { id: 'submitted', en: 'Received', bn: 'গৃহীত', match: ['Submitted', 'Under Review'] },
  { id: 'verified', en: 'Verified', bn: 'যাচাইকৃত', match: ['Verified'] },
  { id: 'active', en: 'Team Sent', bn: 'দল সক্রিয়', match: ['Assigned', 'In Progress'] },
  { id: 'done', en: 'Resolved', bn: 'সমাধান', match: ['Resolved'] },
];

function getStageIndex(status: IncidentStatus): number {
  if (status === 'Rejected') return -1;
  const idx = PROGRESS_STAGES.findIndex((s) => s.match.includes(status));
  return idx >= 0 ? idx : 0;
}

function localizeStatusAction(status: IncidentStatus, lang: Language): string {
  const map: Record<IncidentStatus, { en: string; bn: string }> = {
    Submitted: { en: 'Mark Submitted', bn: 'জমা হিসেবে চিহ্নিত' },
    'Under Review': { en: 'Start Review', bn: 'পর্যালোচনা শুরু করুন' },
    Verified: { en: 'Verify Report', bn: 'রিপোর্ট যাচাই করুন' },
    Assigned: { en: 'Assign Team', bn: 'দল নির্ধারণ করুন' },
    'In Progress': { en: 'Mark In Progress', bn: 'কাজ শুরু হয়েছে' },
    Resolved: { en: 'Mark Resolved', bn: 'সমাধান সম্পন্ন' },
    Rejected: { en: 'Reject', bn: 'বাতিল করুন' },
  };
  return lang === 'bn' ? map[status].bn : map[status].en;
}

/**
 * Architectural 3D isometric status stage for the header — GPU-composited,
 * pointer-reactive 3D perspective planes, zero React bundler issues.
 */
function IsometricResponseStage3D({
  lang,
  total,
  pending,
  active,
}: {
  lang: Language;
  total: number;
  pending: number;
  active: number;
}) {
  const [rot, setRot] = useState({ x: 9, y: -10 });

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setRot({
      x: 9 - py * 16,
      y: -10 + px * 20,
    });
  };

  const handleLeave = () => {
    setRot({ x: 9, y: -10 });
  };

  return (
    <div
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      className="relative h-[168px] w-full flex items-center justify-center select-none"
      style={{ perspective: '950px' }}
      aria-hidden="true"
    >
      <div
        className="relative w-[272px] sm:w-[296px] h-[146px] transition-transform duration-300 ease-out"
        style={{
          transformStyle: 'preserve-3d',
          transform: `rotateX(${rot.x}deg) rotateY(${rot.y}deg)`,
        }}
      >
        {/* Base 3D architectural grid plate */}
        <div
          className="absolute inset-0 rounded-2xl border border-[#38BDF8]/25 bg-gradient-to-br from-[#173659] to-[#0C1D33] shadow-[0_26px_48px_rgba(0,0,0,0.45)]"
          style={{ transform: 'translateZ(0px)' }}
        >
          <div
            className="absolute inset-0 rounded-2xl opacity-20"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(148,163,184,0.32) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.32) 1px, transparent 1px)',
              backgroundSize: '24px 24px',
            }}
          />
        </div>

        {/* Floating Layer 1: Total Incidents */}
        <div className="pashe-float-a absolute left-3 top-3 w-[124px] rounded-xl bg-white/10 backdrop-blur-md border border-white/20 px-3 py-2.5 shadow-lg">
          <p className="text-[10px] font-medium text-[#CBD5E1]">
            {t(lang, 'Total Reports', 'মোট রিপোর্ট')}
          </p>
          <p className="text-xl font-bold font-mono-num text-white mt-0.5">{total}</p>
        </div>

        {/* Floating Layer 2: Needs Review */}
        <div className="pashe-float-b absolute right-3 top-4 w-[128px] rounded-xl bg-[#2563EB]/95 border border-[#93C5FD]/45 px-3 py-2.5 shadow-xl">
          <p className="text-[10px] font-medium text-[#DBEAFE]">
            {t(lang, 'Needs Review', 'যাচাই বাকি')}
          </p>
          <p className="text-xl font-bold font-mono-num text-white mt-0.5">{pending}</p>
        </div>

        {/* Floating Layer 3: Verified / Active */}
        <div className="pashe-float-c absolute left-7 bottom-3 right-7 rounded-xl bg-[#0E2842]/95 border border-[#38BDF8]/40 px-3.5 py-2 flex items-center justify-between shadow-lg">
          <span className="text-[11px] font-semibold text-[#E2E8F0]">
            {t(lang, 'Verified / Active', 'যাচাইকৃত ও সক্রিয়')}
          </span>
          <span className="text-sm font-bold font-mono-num text-[#34D399]">{active}</span>
        </div>
      </div>
    </div>
  );
}

/**
 * Smooth 3D pointer-tilt incident card button — executive single-elevation depth,
 * minimal scannable copy, GPU-only transform transition.
 */
function IncidentCard3D({
  incident,
  selected,
  lang,
  onSelect,
}: {
  incident: EmergencyIncident;
  selected: boolean;
  lang: Language;
  onSelect: () => void;
}) {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, hover: false });

  const handleMouseMove = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ rx: -py * 4.5, ry: px * 4.5, hover: true });
  };

  const resetTilt = () => setTilt({ rx: 0, ry: 0, hover: false });

  return (
    <button
      type="button"
      onClick={onSelect}
      onMouseMove={handleMouseMove}
      onMouseLeave={resetTilt}
      style={{
        transform: `perspective(1000px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) translateY(${
          tilt.hover || selected ? '-2px' : '0px'
        })`,
        transition: 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1), border-color 180ms ease, box-shadow 180ms ease',
      }}
      className={`w-full text-left rounded-xl p-4 border will-change-transform ${
        selected
          ? 'bg-white border-[#2563EB] shadow-[0_14px_30px_-14px_rgba(37,99,235,0.32)]'
          : 'bg-white border-[#E2E8F0] hover:border-[#94A3B8] hover:shadow-[0_12px_26px_-14px_rgba(16,36,58,0.22)]'
      }`}
    >
      {/* Top quiet unboxed metadata */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-[#64748B] min-w-0">
          <HazardIcon hazard={incident.hazard} className="w-4 h-4 text-[#2563EB] shrink-0" />
          <span className="font-mono-num font-semibold text-[#10243A]">{incident.code}</span>
          <span aria-hidden="true">·</span>
          <span className="truncate">
            {lang === 'bn' ? HAZARD_META[incident.hazard].nameBn : HAZARD_META[incident.hazard].nameEn}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-num shrink-0">{incident.createdAt.slice(11, 16)}</span>
        </div>
        <RiskIndicator level={incident.severity} lang={lang} compact />
      </div>

      {/* Location Title + Single Concise Line */}
      <p className="text-[15px] font-bold text-[#10243A] mt-2 leading-snug truncate">
        {incident.locationText}
      </p>
      <p className="text-xs text-[#475569] mt-1 truncate">{incident.description}</p>

      {/* Clean Footer Action Cue */}
      <div className="mt-3 pt-2.5 border-t border-[#F1F5F9] flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <IncidentStatusLabel status={incident.status} lang={lang} />
          {incident.assignedTeam && (
            <>
              <span className="text-[#CBD5E1]" aria-hidden="true">·</span>
              <span className="text-[#0891B2] font-medium truncate">{incident.assignedTeam}</span>
            </>
          )}
        </div>
        <span
          className={`inline-flex items-center gap-1 font-semibold whitespace-nowrap shrink-0 ${
            selected ? 'text-[#2563EB]' : 'text-[#64748B]'
          }`}
        >
          {selected ? t(lang, 'Selected', 'নির্বাচিত') : t(lang, 'Open', 'দেখুন')}
          <ArrowRight className="w-3.5 h-3.5" />
        </span>
      </div>
    </button>
  );
}

export function EmergencyIncidentsWorkspace({
  lang,
  userRole,
  searchQuery,
  incidents,
  onTransitionIncident,
  onOpenReportModal,
}: EmergencyIncidentsWorkspaceProps) {
  const [hazardFilter, setHazardFilter] = useState<HazardId | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<IncidentStatus | 'all'>('all');
  const [selectedIncidentId, setSelectedIncidentId] = useState<string | null>(incidents[0]?.id ?? null);
  const [triageNote, setTriageNote] = useState('');
  const [teamInput, setTeamInput] = useState('');
  const [showAuditLog, setShowAuditLog] = useState(false);

  const canManage = canManageIncidents(userRole);
  const q = searchQuery.trim().toLowerCase();

  const stats = useMemo(() => {
    const pending = incidents.filter(
      (i) => i.status === 'Submitted' || i.status === 'Under Review'
    ).length;
    const active = incidents.filter(
      (i) => i.status === 'Verified' || i.status === 'Assigned' || i.status === 'In Progress'
    ).length;
    return { total: incidents.length, pending, active };
  }, [incidents]);

  const filtered = useMemo(
    () =>
      incidents.filter((inc) => {
        if (hazardFilter !== 'all' && inc.hazard !== hazardFilter) return false;
        if (statusFilter !== 'all' && inc.status !== statusFilter) return false;
        if (
          q &&
          !`${inc.code} ${inc.locationText} ${inc.description} ${inc.hazard}`
            .toLowerCase()
            .includes(q)
        ) {
          return false;
        }
        return true;
      }),
    [incidents, hazardFilter, statusFilter, q]
  );

  const activeIncident = filtered.find((i) => i.id === selectedIncidentId) || filtered[0] || null;

  const nextOptions: IncidentStatus[] = (
    ['Under Review', 'Verified', 'Assigned', 'In Progress', 'Resolved', 'Rejected'] as IncidentStatus[]
  ).filter((st) => activeIncident && canTransitionIncidentStatus(activeIncident.status, st, userRole));

  const stageIdx = activeIncident ? getStageIndex(activeIncident.status) : 0;

  return (
    <div className="space-y-5 max-w-full">
      {/* 1. Clean Executive Header with Interactive 3D Isometric Stage & 3-Step Visual Guide */}
      <div className="rounded-2xl bg-[#10243A] text-white border border-[#1E3A5F] overflow-hidden shadow-sm">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-center gap-5 p-5 sm:p-6">
          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                  {t(lang, 'Emergency Incidents', 'জরুরি রিপোর্ট ব্যবস্থাপনা')}
                </h2>
                <p className="text-xs sm:text-sm text-[#94A3B8] mt-1">
                  {t(lang, 'Select a report, verify details, and dispatch help.', 'রিপোর্ট বাছুন, যাচাই করুন এবং দ্রুত সাহায্য পাঠান।')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenReportModal()}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-[#DC2626] hover:bg-[#B91C1C] rounded-xl whitespace-nowrap shrink-0 transition-colors shadow-sm"
              >
                <Plus className="w-4 h-4" />
                {t(lang, 'New Report', 'নতুন রিপোর্ট')}
              </button>
            </div>

            {/* Ultra-clear 3-Step Guide for First-Time Users */}
            <div className="grid grid-cols-3 gap-2 sm:gap-2.5 pt-1">
              {[
                {
                  num: '01',
                  title: t(lang, 'Select Report', 'রিপোর্ট বাছুন'),
                  icon: MapPin,
                },
                {
                  num: '02',
                  title: t(lang, 'Verify Details', 'যাচাই করুন'),
                  icon: ShieldCheck,
                },
                {
                  num: '03',
                  title: t(lang, 'Send Team', 'দল পাঠান'),
                  icon: Send,
                },
              ].map((step) => {
                const Icon = step.icon;
                return (
                  <div
                    key={step.num}
                    className="rounded-xl bg-white/[0.06] border border-white/10 px-2.5 py-2.5 sm:px-3 flex flex-col items-center text-center sm:flex-row sm:items-center sm:text-left gap-1.5 sm:gap-2.5"
                  >
                    <span className="w-7 h-7 rounded-lg bg-[#2563EB]/25 text-[#60A5FA] flex items-center justify-center shrink-0">
                      <Icon className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0">
                      <span className="block text-[10px] font-mono-num text-[#94A3B8] leading-none">
                        {step.num}
                      </span>
                      <span className="block text-[11px] sm:text-xs font-semibold text-white leading-tight mt-0.5">
                        {step.title}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Interactive 3D Isometric Response Stage */}
          <div className="lg:col-span-5">
            <IsometricResponseStage3D
              lang={lang}
              total={stats.total}
              pending={stats.pending}
              active={stats.active}
            />
          </div>
        </div>
      </div>

      {/* 2. Clean Single-Row Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-1 p-1 bg-white border border-[#E2E8F0] rounded-xl overflow-x-auto max-w-full">
          {(['all', 'flood', 'cyclone', 'earthquake', 'landslide', 'fire'] as const).map((h) => (
            <button
              key={h}
              type="button"
              onClick={() => setHazardFilter(h)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                hazardFilter === h
                  ? 'bg-[#10243A] text-white'
                  : 'text-[#475569] hover:bg-[#F8FAFC] hover:text-[#10243A]'
              }`}
            >
              {h === 'all'
                ? t(lang, 'All', 'সব')
                : lang === 'bn'
                ? HAZARD_META[h].nameBn
                : HAZARD_META[h].nameEn}
            </button>
          ))}
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as IncidentStatus | 'all')}
          aria-label={t(lang, 'Filter by status', 'অবস্থা অনুযায়ী ফিল্টার')}
          className="px-3 py-2 text-xs font-semibold bg-white border border-[#E2E8F0] rounded-xl text-[#10243A] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
        >
          <option value="all">{t(lang, 'All Statuses', 'সব অবস্থা')}</option>
          <option value="Submitted">{t(lang, 'Submitted', 'জমা দেওয়া')}</option>
          <option value="Under Review">{t(lang, 'Under Review', 'পর্যালোচনাধীন')}</option>
          <option value="Verified">{t(lang, 'Verified', 'যাচাইকৃত')}</option>
          <option value="Assigned">{t(lang, 'Assigned', 'দল নির্ধারিত')}</option>
          <option value="In Progress">{t(lang, 'In Progress', 'চলমান')}</option>
          <option value="Resolved">{t(lang, 'Resolved', 'সমাধান হয়েছে')}</option>
        </select>
      </div>

      {/* 3. Main Split: 3D Interactive Queue Cards + Clean Action Inspector */}
      {filtered.length === 0 ? (
        <EmptyState
          title={t(lang, 'No Reports Found', 'কোনো রিপোর্ট নেই')}
          description={t(
            lang,
            'Clear filters or add a new emergency report.',
            'ফিল্টার পরিবর্তন করুন অথবা নতুন জরুরি রিপোর্ট দিন।'
          )}
          actionLabel={t(lang, 'New Report', 'নতুন রিপোর্ট')}
          onAction={() => onOpenReportModal()}
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Left: Airy 3D Incident Card Queue */}
          <div className="xl:col-span-7 space-y-3">
            {filtered.map((inc) => (
              <IncidentCard3D
                key={inc.id}
                incident={inc}
                selected={activeIncident?.id === inc.id}
                lang={lang}
                onSelect={() => {
                  setSelectedIncidentId(inc.id);
                  setShowAuditLog(false);
                }}
              />
            ))}
          </div>

          {/* Right: Clean, Focused Verification & Dispatch Panel */}
          {activeIncident && (
            <div className="xl:col-span-5 xl:sticky xl:top-20">
              <div
                key={activeIncident.id}
                className="pashe-panel-3d-in bg-white border border-[#E2E8F0] rounded-2xl p-5 sm:p-6 space-y-5 shadow-[0_14px_34px_-18px_rgba(16,36,58,0.18)]"
              >
                {/* Top Summary */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-[#64748B]">
                      <span className="font-mono-num font-bold text-[#10243A]">
                        {activeIncident.code}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {lang === 'bn'
                          ? HAZARD_META[activeIncident.hazard].nameBn
                          : HAZARD_META[activeIncident.hazard].nameEn}
                      </span>
                    </div>
                    <h3 className="text-lg font-bold text-[#10243A] mt-1 leading-snug">
                      {activeIncident.locationText}
                    </h3>
                  </div>
                  <RiskIndicator level={activeIncident.severity} lang={lang} />
                </div>

                {/* Clean 4-Step Visual Progress Stepper */}
                {stageIdx >= 0 && (
                  <div className="grid grid-cols-4 gap-1.5 pt-1">
                    {PROGRESS_STAGES.map((st, idx) => {
                      const completed = idx <= stageIdx;
                      const current = idx === stageIdx;
                      return (
                        <div key={st.id} className="space-y-1.5">
                          <div
                            className={`h-1.5 rounded-full transition-colors ${
                              completed ? 'bg-[#2563EB]' : 'bg-[#E2E8F0]'
                            }`}
                          />
                          <p
                            className={`text-[11px] font-semibold truncate ${
                              current
                                ? 'text-[#2563EB]'
                                : completed
                                ? 'text-[#10243A]'
                                : 'text-[#94A3B8]'
                            }`}
                          >
                            {lang === 'bn' ? st.bn : st.en}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Concise Description + Reporter Info */}
                <div className="space-y-2.5 pt-2 border-t border-[#F1F5F9]">
                  <p className="text-sm text-[#334155] leading-relaxed">
                    {activeIncident.description}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#64748B]">
                    <span className="inline-flex items-center gap-1">
                      <UserCheck className="w-3.5 h-3.5 text-[#94A3B8]" />
                      {activeIncident.reporterName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 font-mono-num">
                      <Clock className="w-3.5 h-3.5 text-[#94A3B8]" />
                      {activeIncident.createdAt.slice(0, 16).replace('T', ' ')}
                    </span>
                    {activeIncident.aiClassification && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-[#10243A]">
                          {t(lang, 'Confidence', 'নিশ্চয়তা')}:{' '}
                          <span className="font-mono-num">
                            {Math.round(activeIncident.aiClassification.confidence * 100)}%
                          </span>
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {activeIncident.photoDataUrl && (
                  <img
                    src={activeIncident.photoDataUrl}
                    alt={t(lang, 'Incident photo', 'ঘটনার ছবি')}
                    className="w-full h-40 object-cover rounded-xl border border-[#E2E8F0]"
                  />
                )}

                {/* Action Zone — Crisp, Self-Explanatory */}
                <div className="pt-4 border-t border-[#F1F5F9] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#10243A]">
                      {t(lang, 'Next Action', 'পরবর্তী পদক্ষেপ')}
                    </span>
                    <IncidentStatusLabel status={activeIncident.status} lang={lang} />
                  </div>

                  {!canManage ? (
                    <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-xs text-[#475569] flex items-center gap-2.5">
                      <Lock className="w-4 h-4 text-[#64748B] shrink-0" />
                      <span>
                        {t(
                          lang,
                          'View-only mode. Switch to Responder in the top menu to verify.',
                          'শুধু দেখার মোড। যাচাই করতে উপরের মেনু থেকে রেসপন্ডার চালু করুন।'
                        )}
                      </span>
                    </div>
                  ) : nextOptions.length === 0 ? (
                    <div className="p-3 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-xs font-semibold text-[#065F46] flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-[#16A36A] shrink-0" />
                      <span>{t(lang, 'Completed.', 'কার্যক্রম সম্পন্ন হয়েছে।')}</span>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={teamInput}
                          onChange={(e) => setTeamInput(e.target.value)}
                          placeholder={t(lang, 'Team name (optional)', 'দলের নাম (ঐচ্ছিক)')}
                          className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
                        />
                        <input
                          type="text"
                          value={triageNote}
                          onChange={(e) => setTriageNote(e.target.value)}
                          placeholder={t(lang, 'Short note (optional)', 'সংক্ষিপ্ত নোট (ঐচ্ছিক)')}
                          className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
                        />
                      </div>

                      <div className="flex flex-wrap gap-2 pt-1">
                        {nextOptions.map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => {
                              onTransitionIncident(
                                activeIncident.id,
                                st,
                                triageNote,
                                teamInput.trim() || undefined
                              );
                              setTriageNote('');
                              setTeamInput('');
                            }}
                            className={`px-4 py-2 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap ${
                              st === 'Rejected'
                                ? 'bg-[#F1F5F9] text-[#475569] hover:bg-[#E2E8F0]'
                                : 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]'
                            }`}
                          >
                            {localizeStatusAction(st, lang)}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Collapsible Audit History — Keeps Workspace Uncluttered */}
                <div className="pt-3 border-t border-[#F1F5F9]">
                  <button
                    type="button"
                    onClick={() => setShowAuditLog((v) => !v)}
                    className="w-full flex items-center justify-between text-xs font-semibold text-[#64748B] hover:text-[#10243A] transition-colors"
                  >
                    <span>
                      {t(lang, 'Activity History', 'কার্যক্রমের ইতিহাস')} (
                      <span className="font-mono-num">{activeIncident.auditLog.length}</span>)
                    </span>
                    {showAuditLog ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>

                  {showAuditLog && (
                    <div className="mt-3 space-y-2 max-h-40 overflow-y-auto pr-1">
                      {activeIncident.auditLog.map((entry, idx) => (
                        <div
                          key={idx}
                          className="text-xs text-[#475569] flex items-start justify-between gap-2"
                        >
                          <span className="leading-snug">
                            <strong className="text-[#10243A]">{entry.actor}</strong>:{' '}
                            {entry.note}
                          </span>
                          <span className="font-mono-num text-[10px] text-[#94A3B8] shrink-0">
                            {entry.timestamp.slice(11, 16)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
