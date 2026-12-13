import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Building2,
  Compass,
  HeartHandshake,
  MapPin,
  Quote,
  RefreshCw,
} from 'lucide-react';
import type {
  DisasterAlert,
  EmergencyIncident,
  HazardId,
  Language,
  MonitoringRegion,
  NavSectionId,
  RescueRequest,
  RiskAssessment,
  SeismicEvent,
  ShelterFacility,
  SituationStatus,
} from '../../types/disaster';
import { HAZARD_VISUALS } from '../../data/bangladeshData';
import { formatRelativeMinutes, HAZARD_META, t } from '../../data/i18n';
import {
  DisclaimerBanner,
  DisasterImage,
  HazardIcon,
  ProvenanceLabel,
  RiskIndicator,
  SituationBadge,
} from '../ui/Primitives';
import { DisasterMap } from '../map/DisasterMap';

interface OverviewDashboardProps {
  lang: Language;
  regions: MonitoringRegion[];
  selectedRegion: MonitoringRegion;
  onSelectRegion: (regionId: string) => void;
  assessments: RiskAssessment[];
  situationStatus: SituationStatus;
  hasMissingData: boolean;
  alerts: DisasterAlert[];
  incidents: EmergencyIncident[];
  shelters: ShelterFacility[];
  rescueRequests: RescueRequest[];
  seismicEvents: SeismicEvent[];
  loadingTelemetry: boolean;
  onRefreshTelemetry: () => void;
  onOpenHazard: (hazard: HazardId) => void;
  onNavigate: (nav: NavSectionId) => void;
  onOpenReportModal: (presetHazard?: HazardId) => void;
}

export function OverviewDashboard({
  lang,
  regions,
  selectedRegion,
  onSelectRegion,
  assessments,
  situationStatus,
  hasMissingData,
  alerts,
  incidents,
  shelters,
  rescueRequests,
  seismicEvents,
  loadingTelemetry,
  onRefreshTelemetry,
  onOpenHazard,
  onNavigate,
  onOpenReportModal,
}: OverviewDashboardProps) {
  const activeIncidents = incidents.filter((i) => i.status !== 'Resolved' && i.status !== 'Rejected');
  const verifiedIncidents = activeIncidents.filter(
    (i) => i.status === 'Verified' || i.status === 'Assigned' || i.status === 'In Progress'
  );
  const availableShelters = shelters.filter(
    (s) =>
      (s.type === 'flood_shelter' || s.type === 'cyclone_shelter' || s.type === 'emergency_hub') &&
      s.status !== 'Full'
  );
  const pendingRescue = rescueRequests.filter((r) => r.status !== 'Evacuated');

  const kpiItems = [
    {
      label: t(lang, 'Active Incidents', 'সক্রিয় রিপোর্ট'),
      value: activeIncidents.length,
      meta: t(lang, '5 hazard types', '৫ দুর্যোগ বিভাগ'),
      tone: 'text-[#10243A]',
      nav: 'incidents' as NavSectionId,
    },
    {
      label: t(lang, 'Verified Reports', 'যাচাইকৃত'),
      value: verifiedIncidents.length,
      meta: t(lang, 'Responder confirmed', 'দল নিশ্চিত'),
      tone: 'text-[#2563EB]',
      nav: 'incidents' as NavSectionId,
    },
    {
      label: t(lang, 'Open Shelters', 'প্রস্তুত আশ্রয়কেন্দ্র'),
      value: availableShelters.length,
      meta: t(lang, 'Ready for families', 'খোলা ও প্রস্তুত'),
      tone: 'text-[#16A36A]',
      nav: 'shelters' as NavSectionId,
    },
    {
      label: t(lang, 'Rescue Queue', 'উদ্ধার অনুরোধ'),
      value: pendingRescue.length,
      meta: t(lang, 'Human approved', 'অনুমোদন সাপেক্ষে'),
      tone: 'text-[#C2410C]',
      nav: 'rescue' as NavSectionId,
    },
  ];

  return (
    <div className="space-y-6 max-w-full">
      {/* 1. Executive Silicon Valley Hero Overview */}
      <section className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(16,36,58,0.04)]">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          {/* Left Editorial Command Pane */}
          <div className="lg:col-span-7 p-6 sm:p-7 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              {/* Quiet Location & Status Row */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-medium text-[#64748B]">
                  <MapPin className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
                  <span className="font-semibold text-[#10243A]">
                    {lang === 'bn' ? selectedRegion.nameBn : selectedRegion.nameEn}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{lang === 'bn' ? selectedRegion.divisionBn : selectedRegion.divisionEn}</span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onRefreshTelemetry}
                    disabled={loadingTelemetry}
                    aria-label={t(lang, 'Refresh live telemetry', 'লাইভ তথ্য রিফ্রেশ করুন')}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#475569] hover:text-[#10243A] bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#E2E8F0] rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingTelemetry ? 'animate-spin' : ''}`} />
                    {loadingTelemetry
                      ? t(lang, 'Syncing', 'হালনাগাদ')
                      : t(lang, 'Refresh', 'রিফ্রেশ')}
                  </button>
                  <SituationBadge status={situationStatus} lang={lang} />
                </div>
              </div>

              {/* Clean Display Headline */}
              <h2 className="text-2xl sm:text-[32px] font-bold tracking-tight text-[#10243A] leading-[1.15]">
                {t(lang, 'Disaster Intelligence Overview', 'দুর্যোগ পরিস্থিতি সারসংক্ষেপ')}
              </h2>

              {/* Refined Quoted Mission Statement (Replaces Dense Paragraphs) */}
              <figure className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]/80 px-4 py-3.5">
                <blockquote className="flex items-start gap-2.5 text-sm sm:text-[15px] text-[#334155] leading-relaxed">
                  <Quote className="w-4 h-4 text-[#2563EB]/70 shrink-0 mt-1" aria-hidden="true" />
                  <span>
                    {t(
                      lang,
                      '“Right warning, right assistance — reaching the right people at the right time.”',
                      '“সঠিক সময়ে, সঠিক মানুষের কাছে, সঠিক সতর্কতা ও সহায়তা পৌঁছে দেওয়াই আমাদের অঙ্গীকার।”'
                    )}
                  </span>
                </blockquote>
                {hasMissingData && (
                  <figcaption className="mt-2 pl-6.5 text-[11px] font-medium text-[#B45309]">
                    {t(
                      lang,
                      'Some live feeds are syncing · All Clear withheld until verified.',
                      'কিছু লাইভ ফিড হালনাগাদ হচ্ছে · যাচাই সম্পন্ন না হওয়া পর্যন্ত সতর্ক পর্যবেক্ষণ চালু।'
                    )}
                  </figcaption>
                )}
              </figure>
            </div>

            {/* Clean Action Hierarchy: 2 Primary CTAs + 3 Quiet Utility Links */}
            <div className="space-y-3 pt-4 border-t border-[#F1F5F9]">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onOpenReportModal()}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#DC2626] hover:bg-[#B91C1C] rounded-xl transition-colors whitespace-nowrap shadow-xs"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  {t(lang, 'Report Emergency', 'জরুরি রিপোর্ট')}
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('relief-portal')}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl transition-colors whitespace-nowrap shadow-xs"
                >
                  <HeartHandshake className="w-4 h-4 shrink-0" />
                  {t(lang, 'Request Assistance', 'ত্রাণ সহায়তা চান')}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-semibold text-[#475569]">
                <button
                  type="button"
                  onClick={() => onNavigate('shelters')}
                  className="inline-flex items-center gap-1.5 hover:text-[#2563EB] transition-colors whitespace-nowrap"
                >
                  <Building2 className="w-3.5 h-3.5 text-[#2563EB]" />
                  {t(lang, 'Shelters', 'আশ্রয়কেন্দ্র')}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('risk-assessment')}
                  className="inline-flex items-center gap-1.5 hover:text-[#0891B2] transition-colors whitespace-nowrap"
                >
                  <Compass className="w-3.5 h-3.5 text-[#0891B2]" />
                  {t(lang, 'Risk Check', 'ঝুঁকি যাচাই')}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('help-safety')}
                  className="inline-flex items-center gap-1.5 hover:text-[#16A36A] transition-colors whitespace-nowrap"
                >
                  <BookOpen className="w-3.5 h-3.5 text-[#16A36A]" />
                  {t(lang, 'Safety Guide', 'নিরাপত্তা নির্দেশিকা')}
                </button>
              </div>
            </div>
          </div>

          {/* Right Full-Bleed Visual Anchor */}
          <div className="lg:col-span-5 relative min-h-[220px] lg:min-h-full bg-[#0F2237]">
            <DisasterImage
              src={HAZARD_VISUALS.hero.src}
              alt={lang === 'bn' ? HAZARD_VISUALS.hero.altBn : HAZARD_VISUALS.hero.altEn}
              hazard="hero"
              className="w-full h-full min-h-[220px] object-cover"
            />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0A192A]/85 via-[#0A192A]/35 to-transparent px-5 py-4">
              <p className="text-xs font-semibold text-white">
                {lang === 'bn' ? selectedRegion.riverBasinBn : selectedRegion.riverBasinEn}
              </p>
              <p className="text-[11px] text-white/75 mt-0.5">
                {t(lang, 'Live Multi-Hazard Watch · Bangladesh', 'বহু-দুর্যোগ পর্যবেক্ষণ · বাংলাদেশ')}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Unified Silicon Valley Metric Strip */}
      <section aria-label={t(lang, 'Response Snapshot', 'সাড়াদান সারসংক্ষেপ')}>
        <div className="bg-[#F1F5F9] border border-[#E2E8F0] rounded-2xl grid grid-cols-2 lg:grid-cols-4 gap-px overflow-hidden">
          {kpiItems.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => onNavigate(item.nav)}
              className="group text-left bg-white px-5 py-4 hover:bg-[#F8FAFC] transition-colors flex flex-col justify-between gap-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#64748B] truncate">{item.label}</span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[#CBD5E1] group-hover:text-[#2563EB] transition-colors shrink-0" />
              </div>
              <p className={`text-2xl sm:text-3xl font-bold font-mono-num tracking-tight ${item.tone}`}>
                {item.value}
              </p>
              <p className="text-[11px] text-[#94A3B8] truncate">{item.meta}</p>
            </button>
          ))}
        </div>
      </section>

      {/* 3. Five Core Hazards — Clean, Minimalist Visual Cards */}
      <section aria-labelledby="hazards-heading">
        <div className="flex items-center justify-between gap-4 mb-3.5">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
            <h3 id="hazards-heading" className="text-base sm:text-lg font-bold tracking-tight text-[#10243A]">
              {t(lang, 'Five Core Hazards', 'পাঁচটি প্রধান দুর্যোগ')}
            </h3>
            <span className="text-xs text-[#64748B]">
              · {lang === 'bn' ? selectedRegion.nameBn : selectedRegion.nameEn}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('hazards')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:text-[#1D4ED8] whitespace-nowrap"
          >
            {t(lang, 'Compare all', 'তুলনা করুন')}
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
          {assessments.map((assessment) => {
            const visual = HAZARD_VISUALS[assessment.hazard];
            const meta = HAZARD_META[assessment.hazard];
            return (
              <button
                key={assessment.hazard}
                type="button"
                onClick={() => onOpenHazard(assessment.hazard)}
                className="group text-left bg-white border border-[#E2E8F0] hover:border-[#94A3B8] hover:shadow-[0_10px_24px_-16px_rgba(16,36,58,0.28)] rounded-2xl overflow-hidden flex flex-col transition-all"
              >
                <div className="relative h-28 w-full overflow-hidden bg-[#0F2237]">
                  <DisasterImage
                    src={visual.src}
                    alt={lang === 'bn' ? visual.altBn : visual.altEn}
                    hazard={assessment.hazard}
                    className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-300"
                  />
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between gap-3 w-full">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-[#10243A] min-w-0">
                        <HazardIcon hazard={assessment.hazard} className="w-4 h-4 text-[#2563EB] shrink-0" />
                        <h4 className="text-sm font-bold truncate">
                          {lang === 'bn' ? meta.nameBn : meta.nameEn}
                        </h4>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-[#CBD5E1] group-hover:text-[#2563EB] group-hover:translate-x-0.5 transition-all shrink-0" />
                    </div>

                    <RiskIndicator level={assessment.riskLevel} lang={lang} compact />

                    <div className="pt-1">
                      <p className="text-[11px] text-[#64748B] truncate">
                        {lang === 'bn' ? assessment.keyMetricLabelBn : assessment.keyMetricLabelEn}
                      </p>
                      <p
                        title={assessment.keyMetricValue}
                        className="text-sm font-bold font-mono-num text-[#10243A] truncate mt-0.5"
                      >
                        {assessment.keyMetricValue}
                      </p>
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-[#F1F5F9] flex items-center justify-between gap-2 text-[11px] text-[#64748B]">
                    <ProvenanceLabel provenance={assessment.provenance} lang={lang} />
                    <span className="font-mono-num whitespace-nowrap shrink-0">
                      {formatRelativeMinutes(assessment.freshnessMinutes, lang)}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. Interactive Disaster Map + Clean Recent Alerts */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-8">
          <DisasterMap
            regions={regions}
            selectedRegion={selectedRegion}
            assessments={assessments}
            incidents={incidents}
            shelters={shelters}
            seismicEvents={seismicEvents}
            lang={lang}
            heightClass="h-[430px]"
            onSelectRegion={onSelectRegion}
          />
        </div>

        {/* Clean Recent Alerts Panel */}
        <div className="xl:col-span-4 bg-white border border-[#E2E8F0] rounded-2xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-[#F1F5F9]">
            <h3 className="text-sm font-bold text-[#10243A]">
              {t(lang, 'Recent Alerts', 'সাম্প্রতিক সতর্কতা')}
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('early-warnings')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:text-[#1D4ED8] whitespace-nowrap"
            >
              {t(lang, 'View all', 'সব দেখুন')}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-[#F1F5F9] flex-1">
            {alerts.slice(0, 4).map((alert) => {
              const meta = HAZARD_META[alert.hazard];
              return (
                <button
                  key={alert.id}
                  type="button"
                  onClick={() => onOpenHazard(alert.hazard)}
                  className="group w-full text-left py-3.5 first:pt-3 last:pb-1 space-y-1.5 hover:bg-[#F8FAFC] -mx-2 px-2 rounded-lg transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#64748B] inline-flex items-center gap-1.5">
                      <HazardIcon hazard={alert.hazard} className="w-3.5 h-3.5 text-[#2563EB]" />
                      {lang === 'bn' ? meta.nameBn : meta.nameEn}
                    </span>
                    <RiskIndicator level={alert.severity} lang={lang} compact />
                  </div>
                  <p className="text-sm font-semibold text-[#10243A] group-hover:text-[#2563EB] leading-snug line-clamp-2 transition-colors">
                    {lang === 'bn' ? alert.titleBn : alert.titleEn}
                  </p>
                  <p className="text-xs text-[#64748B] truncate">
                    {lang === 'bn' ? alert.areaBn : alert.areaEn}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <DisclaimerBanner lang={lang} />
    </div>
  );
}
