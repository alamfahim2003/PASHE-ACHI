import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckSquare,
  ExternalLink,
  Info,
  Phone,
  ShieldCheck,
  Square,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  DisasterAlert,
  EmergencyIncident,
  HazardId,
  Language,
  LiveWeatherTelemetry,
  MonitoringRegion,
  RiskAssessment,
  SeismicEvent,
  ShelterFacility,
} from '../../types/disaster';
import { HAZARD_CHECKLISTS, HAZARD_VISUALS } from '../../data/bangladeshData';
import { formatRelativeMinutes, HAZARD_META, t } from '../../data/i18n';
import {
  DisasterImage,
  EmptyState,
  HazardIcon,
  IncidentStatusLabel,
  ProvenanceLabel,
  RiskIndicator,
} from '../ui/Primitives';
import { DisasterMap } from '../map/DisasterMap';

interface HazardDetailViewProps {
  hazard: HazardId;
  lang: Language;
  regions: MonitoringRegion[];
  selectedRegion: MonitoringRegion;
  onSelectRegion: (regionId: string) => void;
  assessment: RiskAssessment;
  weather: LiveWeatherTelemetry | null;
  seismicEvents: SeismicEvent[];
  alerts: DisasterAlert[];
  incidents: EmergencyIncident[];
  shelters: ShelterFacility[];
  onBack: () => void;
  onOpenReportModal: (hazard: HazardId) => void;
}

export function HazardDetailView({
  hazard,
  lang,
  regions,
  selectedRegion,
  onSelectRegion,
  assessment,
  weather,
  seismicEvents,
  alerts,
  incidents,
  shelters,
  onBack,
  onOpenReportModal,
}: HazardDetailViewProps) {
  const meta = HAZARD_META[hazard];
  const visual = HAZARD_VISUALS[hazard];
  const checklist = HAZARD_CHECKLISTS[hazard];

  const storageKey = `pashe_achi_checklist_${hazard}`;
  const [checkedIds, setCheckedIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      setCheckedIds(saved ? JSON.parse(saved) : []);
    } catch {
      setCheckedIds([]);
    }
  }, [storageKey]);

  const toggleCheck = (id: string) => {
    setCheckedIds((prev) => {
      const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
      return next;
    });
  };

  const hazardAlerts = alerts.filter((a) => a.hazard === hazard);
  const hazardIncidents = incidents.filter((i) => i.hazard === hazard);
  const relevantShelters = shelters.filter((s) => s.hazardsSupported.includes(hazard));
  const susceptibleRegions = regions.filter((r) => r.primaryHazards.includes(hazard));

  const forecastSeries = (weather?.dailyForecast ?? []).map((d) => ({
    date: d.date.slice(5),
    rainMm: d.rainMm,
    windKmh: d.maxWindKmh,
    discharge: d.dischargeM3s ?? 0,
  }));

  const seismicChartData = seismicEvents.slice(0, 8).map((ev) => ({
    label: ev.timeIso.slice(5, 10),
    magnitude: ev.magnitude,
    depthKm: ev.depthKm,
  }));

  return (
    <div className="space-y-6">
      {/* Breadcrumb & Action Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#475569] hover:text-[#10243A]"
        >
          <ArrowLeft className="w-4 h-4" />
          {t(lang, 'Back to Overview', 'সারসংক্ষেপে ফিরুন')}
        </button>

        <button
          type="button"
          onClick={() => onOpenReportModal(hazard)}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#DC2626] hover:bg-[#B91C1C] rounded-lg transition-colors whitespace-nowrap"
        >
          <AlertTriangle className="w-4 h-4" />
          {t(lang, `Report ${meta.nameEn} Incident`, `${meta.nameBn} রিপোর্ট করুন`)}
        </button>
      </div>

      {/* Hero Header with Documentary Visual */}
      <section className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-7 p-6 flex flex-col justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB]">
                <HazardIcon hazard={hazard} className="w-4 h-4" />
                {lang === 'bn' ? meta.subtitleBn : meta.subtitleEn}
              </span>
              <span className="text-[#CBD5E1]" aria-hidden="true">·</span>
              <RiskIndicator level={assessment.riskLevel} lang={lang} />
            </div>

            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#10243A] mt-3">
              {lang === 'bn'
                ? `${meta.nameBn} বিশ্লেষণ — ${selectedRegion.nameBn}`
                : `${meta.nameEn} Intelligence — ${selectedRegion.nameEn}`}
            </h2>
            <p className="text-sm text-[#334155] mt-2 leading-relaxed">
              {lang === 'bn' ? assessment.summaryBn : assessment.summaryEn}
            </p>
            <p className="text-xs text-[#64748B] mt-2 leading-relaxed">
              {lang === 'bn' ? assessment.explanationBn : assessment.explanationEn}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 border-t border-[#F1F5F9]">
            <div>
              <p className="text-[11px] font-medium text-[#64748B]">
                {lang === 'bn' ? assessment.keyMetricLabelBn : assessment.keyMetricLabelEn}
              </p>
              <p className="text-sm font-bold font-mono-num text-[#10243A] mt-0.5">
                {assessment.keyMetricValue}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-[#64748B]">
                {t(lang, 'Source & Provenance', 'তথ্যের উৎস ও ধরন')}
              </p>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                <ProvenanceLabel provenance={assessment.provenance} lang={lang} />
              </div>
              <p className="text-[11px] text-[#64748B] truncate">{assessment.dataSource}</p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-[#64748B]">
                {t(lang, 'Freshness & Confidence', 'হালনাগাদ ও নির্ভরযোগ্যতা')}
              </p>
              <p className="text-sm font-semibold font-mono-num text-[#10243A] mt-0.5">
                {formatRelativeMinutes(assessment.freshnessMinutes, lang)} · {assessment.confidence}
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 min-h-[220px]">
          <DisasterImage
            src={visual.src}
            alt={lang === 'bn' ? visual.altBn : visual.altEn}
            caption={lang === 'bn' ? visual.captionBn : visual.captionEn}
            hazard={hazard}
            className="w-full h-full min-h-[220px] object-cover"
          />
        </div>
      </section>

      {/* Hazard-Specific Safety / Scientific Integrity Callout */}
      {hazard === 'cyclone' && (
        <div className="bg-[#EFF6FF] border border-[#BFDBFE] rounded-xl px-4 py-3 flex items-start gap-3 text-xs text-[#1E3A8A]">
          <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#2563EB]" />
          <p>
            {t(
              lang,
              'Official Forecast Policy: Pashe Achi AI never invents storm tracks or cyclone landfall cones. Currently no active cyclone track is declared by BMD; coastal wind and surface pressure below are live Open-Meteo meteorological observations.',
              'সরকারি পূর্বাভাস নীতি: পাশে আছি এআই কখনো অনুমাননির্ভর ঘূর্ণিঝড়ের গতিপথ তৈরি করে না। বর্তমানে BMD কর্তৃক কোনো সক্রিয় ঘূর্ণিঝড় গতিপথ ঘোষিত হয়নি; নিচে প্রদর্শিত বাতাস ও বায়ুচাপ Open-Meteo থেকে প্রাপ্ত।'
            )}
          </p>
        </div>
      )}

      {hazard === 'earthquake' && (
        <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-xl px-4 py-3 flex items-start gap-3 text-xs text-[#92400E]">
          <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#D97706]" />
          <p>
            {t(
              lang,
              'Scientific Integrity Notice: Earthquakes cannot be predicted by exact time or location. This module tracks verified USGS seismic events, BNBC 2020 structural zoning, and rapid post-quake preparedness.',
              'বৈজ্ঞানিক সতর্কতা: ভূমিকম্পের সুনির্দিষ্ট সময় বা স্থান পূর্বাভাস দেওয়া সম্ভব নয়। এই মডিউলটি USGS-এর যাচাইকৃত ভূকম্পন তথ্য, BNBC ২০২০ সিসমিক জোন এবং ভূমিকম্প-পরবর্তী দ্রুত সাড়াদানে সহায়তা করে।'
            )}
          </p>
        </div>
      )}

      {hazard === 'fire' && (
        <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#991B1B]">
          <div className="flex items-start gap-2.5">
            <Phone className="w-4 h-4 shrink-0 mt-0.5 text-[#DC2626]" />
            <p>
              {t(
                lang,
                'No Automatic Dispatch: Submitting a fire report starts human responder verification and does not automatically dispatch fire engines. Call Bangladesh Fire Service (16163) or 999 immediately for active fires.',
                'স্বয়ংক্রিয় ডিসপ্যাচ নয়: এখানে রিপোর্ট করলে তা মানব যাচাই প্রক্রিয়ায় যায়, স্বয়ংক্রিয়ভাবে ফায়ার সার্ভিস পাঠানো হয় না। সক্রিয় অগ্নিকাণ্ডে অবিলম্বে ১৬১৬৩ বা ৯৯৯ নম্বরে কল করুন।'
              )}
            </p>
          </div>
          <span className="font-mono-num font-bold text-[#DC2626]">BFSCD 16163 · 999</span>
        </div>
      )}

      {/* Key Monitoring Factors + Meaningful Chart / Data Table */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left: Risk Factors & Recommended Preventive Action */}
        <div className="xl:col-span-5 bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-5">
          <div>
            <h3 className="text-sm font-bold text-[#10243A]">
              {t(lang, 'Assessment Factors', 'ঝুঁকি নির্ণায়ক সূচকসমূহ')}
            </h3>
            <div className="mt-3 divide-y divide-[#F1F5F9]">
              {assessment.factors.length > 0 ? (
                assessment.factors.map((f) => (
                  <div key={f.nameEn} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                    <span className="text-[#475569]">{lang === 'bn' ? f.nameBn : f.nameEn}</span>
                    <span className="font-semibold font-mono-num text-[#10243A]">{f.value}</span>
                  </div>
                ))
              ) : (
                <p className="text-xs text-[#64748B] py-2">
                  {t(lang, 'Insufficient live observations to compute factor breakdown.', 'সূচক বিশ্লেষণের জন্য পর্যাপ্ত লাইভ তথ্য নেই।')}
                </p>
              )}
            </div>
          </div>

          <div className="pt-4 border-t border-[#F1F5F9]">
            <h4 className="text-xs font-semibold text-[#64748B]">
              {t(lang, 'Recommended Next Action', 'প্রস্তাবিত পরবর্তী পদক্ষেপ')}
            </h4>
            <p className="text-sm font-medium text-[#10243A] mt-1.5 leading-relaxed">
              {lang === 'bn' ? assessment.recommendedActionBn : assessment.recommendedActionEn}
            </p>
          </div>

          <div className="pt-4 border-t border-[#F1F5F9]">
            <h4 className="text-xs font-semibold text-[#64748B] mb-2">
              {t(lang, 'Exposed / Priority Monitoring Regions', 'সংবেদনশীল ও অগ্রাধিকার এলাকা')}
            </h4>
            <div className="flex flex-wrap gap-2">
              {susceptibleRegions.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onSelectRegion(r.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors ${
                    r.id === selectedRegion.id
                      ? 'bg-[#10243A] text-white border-[#10243A]'
                      : 'bg-[#F8FAFC] text-[#334155] border-[#E2E8F0] hover:bg-[#EFF6FF]'
                  }`}
                >
                  {lang === 'bn' ? r.nameBn : r.nameEn}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Meaningful Hazard-Specific Visualization */}
        <div className="xl:col-span-7 bg-white border border-[#E2E8F0] rounded-xl p-5">
          {(hazard === 'flood' || hazard === 'landslide') && (
            <>
              <div className="flex items-center justify-between gap-2 mb-4">
                <div>
                  <h3 className="text-sm font-bold text-[#10243A]">
                    {hazard === 'flood'
                      ? t(lang, '8-Day Rainfall & River Discharge Trend', '৮ দিনের বৃষ্টিপাত ও নদী প্রবাহের ধারা')
                      : t(lang, '8-Day Cumulative Rainfall Saturation Window', '৮ দিনের বৃষ্টিপাত ও পাহাড়ি মাটির আর্দ্রতা')}
                  </h3>
                  <p className="text-xs text-[#64748B]">
                    {weather?.source || 'Open-Meteo / GloFAS'} · {lang === 'bn' ? selectedRegion.nameBn : selectedRegion.nameEn}
                  </p>
                </div>
                <ProvenanceLabel provenance={assessment.provenance} lang={lang} />
              </div>

              {forecastSeries.length > 0 ? (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    {hazard === 'flood' ? (
                      <AreaChart data={forecastSeries} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} />
                        <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                        <Tooltip />
                        <Area
                          type="monotone"
                          dataKey="rainMm"
                          name="Rainfall (mm)"
                          stroke="#0891B2"
                          fill="#0891B2"
                          fillOpacity={0.18}
                          strokeWidth={2}
                        />
                      </AreaChart>
                    ) : (
                      <BarChart data={forecastSeries} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} />
                        <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                        <Tooltip />
                        <Bar dataKey="rainMm" name="Daily Rainfall (mm)" fill="#92400E" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    )}
                  </ResponsiveContainer>
                </div>
              ) : (
                <EmptyState
                  title={t(lang, 'Telemetry Chart Unavailable', 'তথ্য চার্ট অনুপলব্ধ')}
                  description={t(
                    lang,
                    'Live rainfall series could not be fetched from Open-Meteo. No synthetic chart data is fabricated.',
                    'Open-Meteo থেকে লাইভ বৃষ্টিপাতের তথ্য পাওয়া যায়নি। কোনো কাল্পনিক চার্ট দেখানো হচ্ছে না।'
                  )}
                />
              )}
            </>
          )}

          {hazard === 'cyclone' && (
            <>
              <div className="flex items-center justify-between gap-2 mb-4">
                <div>
                  <h3 className="text-sm font-bold text-[#10243A]">
                    {t(lang, 'Coastal Wind Velocity Forecast (km/h)', 'উপকূলীয় বাতাসের গতি পূর্বাভাস (কিমি/ঘণ্টা)')}
                  </h3>
                  <p className="text-xs text-[#64748B]">
                    {weather?.source || 'Open-Meteo Marine/Wind'} · {t(lang, 'No active BMD cyclone track', 'সক্রিয় BMD ঘূর্ণিঝড় গতিপথ নেই')}
                  </p>
                </div>
                <ProvenanceLabel provenance={assessment.provenance} lang={lang} />
              </div>

              {forecastSeries.length > 0 ? (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={forecastSeries} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                      <Tooltip />
                      <Area
                        type="monotone"
                        dataKey="windKmh"
                        name="Max Wind (km/h)"
                        stroke="#2563EB"
                        fill="#2563EB"
                        fillOpacity={0.16}
                        strokeWidth={2}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <EmptyState
                  title={t(lang, 'Wind Forecast Unavailable', 'বাতাসের পূর্বাভাস অনুপলব্ধ')}
                  description={t(
                    lang,
                    'Live wind readings are currently offline. Follow official BMD marine bulletins.',
                    'লাইভ বাতাসের তথ্য পাওয়া যাচ্ছে না। আবহাওয়া অধিদপ্তরের সরকারি বুলেটিন দেখুন।'
                  )}
                />
              )}
            </>
          )}

          {hazard === 'earthquake' && (
            <>
              <div className="flex items-center justify-between gap-2 mb-4">
                <div>
                  <h3 className="text-sm font-bold text-[#10243A]">
                    {t(lang, 'Verified Regional Seismic Events (Last 30 Days)', 'গত ৩০ দিনের যাচাইকৃত আঞ্চলিক ভূকম্পন')}
                  </h3>
                  <p className="text-xs text-[#64748B]">
                    USGS FDSN Event Web Service (M2.5+, 18°–28°N, 85°–96°E)
                  </p>
                </div>
                <ProvenanceLabel provenance="live_observation" lang={lang} />
              </div>

              {seismicChartData.length > 0 ? (
                <div className="space-y-4">
                  <div className="h-44 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={seismicChartData} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} />
                        <YAxis domain={[0, 7]} tick={{ fontSize: 11, fill: '#64748B' }} />
                        <Tooltip />
                        <Bar dataKey="magnitude" name="Magnitude (M)" fill="#D97706" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#E2E8F0] text-[#64748B]">
                          <th className="py-2 font-semibold">{t(lang, 'Mag', 'মাত্রা')}</th>
                          <th className="py-2 font-semibold">{t(lang, 'Location', 'অবস্থান')}</th>
                          <th className="py-2 font-semibold text-right">{t(lang, 'Depth', 'গভীরতা')}</th>
                          <th className="py-2 font-semibold text-right">{t(lang, 'Date', 'তারিখ')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1F5F9]">
                        {seismicEvents.slice(0, 5).map((ev) => (
                          <tr key={ev.id}>
                            <td className="py-2 font-mono-num font-bold text-[#B45309]">M{ev.magnitude.toFixed(1)}</td>
                            <td className="py-2 text-[#10243A] pr-2">
                              {ev.url ? (
                                <a
                                  href={ev.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="hover:text-[#2563EB] inline-flex items-center gap-1"
                                >
                                  {ev.place}
                                  <ExternalLink className="w-3 h-3 text-[#94A3B8]" />
                                </a>
                              ) : (
                                ev.place
                              )}
                            </td>
                            <td className="py-2 text-right font-mono-num text-[#475569]">{ev.depthKm} km</td>
                            <td className="py-2 text-right font-mono-num text-[#64748B]">{ev.timeIso.slice(0, 10)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <EmptyState
                  title={t(lang, 'No Recent M2.5+ Seismic Events Logged', 'সাম্প্রতিক কোনো M2.5+ ভূকম্পন রেকর্ড নেই')}
                  description={t(
                    lang,
                    'No qualifying USGS events were returned in the Bangladesh monitoring bounding box over the last 30 days.',
                    'গত ৩০ দিনে বাংলাদেশ অঞ্চলে USGS-এ M2.5+ কোনো ভূকম্পন রেকর্ড পাওয়া যায়নি।'
                  )}
                />
              )}
            </>
          )}

          {hazard === 'fire' && (
            <>
              <div className="flex items-center justify-between gap-2 mb-4">
                <div>
                  <h3 className="text-sm font-bold text-[#10243A]">
                    {t(lang, 'Active Fire Reports & Nearby Fire Stations', 'সক্রিয় অগ্নিকাণ্ড রিপোর্ট ও নিকটস্থ ফায়ার স্টেশন')}
                  </h3>
                  <p className="text-xs text-[#64748B]">
                    {t(lang, 'Human verification queue + BFSCD reference directory', 'মানব যাচাই সারি ও ফায়ার সার্ভিস স্টেশন তালিকা')}
                  </p>
                </div>
                <span className="text-xs font-mono-num font-semibold text-[#DC2626]">
                  {hazardIncidents.length} {t(lang, 'reports', 'রিপোর্ট')}
                </span>
              </div>

              <div className="space-y-3">
                {relevantShelters
                  .filter((s) => s.type === 'fire_station')
                  .map((station) => (
                    <div
                      key={station.id}
                      className="p-3.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <p className="text-sm font-semibold text-[#10243A]">
                          {lang === 'bn' ? station.nameBn : station.nameEn}
                        </p>
                        <p className="text-xs text-[#64748B]">
                          {lang === 'bn' ? station.addressBn : station.addressEn} ·{' '}
                          {lang === 'bn' ? station.accessibilityBn : station.accessibilityEn}
                        </p>
                      </div>
                      <span className="text-xs font-semibold text-[#15803D]">{station.status}</span>
                    </div>
                  ))}
              </div>
            </>
          )}
        </div>
      </section>

      {/* Interactive Hazard Map */}
      <DisasterMap
        regions={regions}
        selectedRegion={selectedRegion}
        assessments={[assessment]}
        incidents={incidents}
        shelters={shelters}
        seismicEvents={seismicEvents}
        lang={lang}
        focusHazard={hazard}
        heightClass="h-[360px]"
        onSelectRegion={onSelectRegion}
      />

      {/* Preparedness Checklist + Related Incidents & Alerts */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 bg-white border border-[#E2E8F0] rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#F1F5F9]">
            <div>
              <h3 className="text-sm font-bold text-[#10243A]">
                {t(lang, 'Preparedness Checklist', 'প্রস্তুতি ও নিরাপত্তা চেকলিস্ট')}
              </h3>
              <p className="text-xs text-[#64748B]">
                {t(lang, 'Saved locally for offline reference', 'অফলাইনে দেখার জন্য ব্রাউজারে সংরক্ষিত')}
              </p>
            </div>
            <span className="text-xs font-mono-num font-semibold text-[#2563EB]">
              {checkedIds.length}/{checklist.length}
            </span>
          </div>

          <div className="mt-3 space-y-2.5">
            {checklist.map((item) => {
              const checked = checkedIds.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggleCheck(item.id)}
                  className="w-full text-left flex items-start gap-3 p-2.5 rounded-lg hover:bg-[#F8FAFC] transition-colors"
                >
                  {checked ? (
                    <CheckSquare className="w-4 h-4 text-[#16A36A] shrink-0 mt-0.5" />
                  ) : (
                    <Square className="w-4 h-4 text-[#94A3B8] shrink-0 mt-0.5" />
                  )}
                  <span className={`text-sm leading-snug ${checked ? 'line-through text-[#94A3B8]' : 'text-[#10243A]'}`}>
                    {lang === 'bn' ? item.bn : item.en}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-6 bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-5">
          <div>
            <h3 className="text-sm font-bold text-[#10243A]">
              {t(lang, `Related ${meta.nameEn} Incidents`, `সংশ্লিষ্ট ${meta.nameBn} রিপোর্ট`)}
            </h3>
            {hazardIncidents.length > 0 ? (
              <div className="mt-2.5 divide-y divide-[#F1F5F9]">
                {hazardIncidents.slice(0, 4).map((inc) => (
                  <div key={inc.id} className="py-2.5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#10243A] truncate">
                        {inc.code} · {inc.locationText}
                      </p>
                      <p className="text-xs text-[#64748B] line-clamp-2 mt-0.5">{inc.description}</p>
                    </div>
                    <div className="text-right shrink-0 space-y-1">
                      <RiskIndicator level={inc.severity} lang={lang} compact />
                      <div>
                        <IncidentStatusLabel status={inc.status} lang={lang} />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#64748B] mt-2">
                {t(lang, 'No active citizen reports logged for this hazard.', 'এই দুর্যোগের জন্য বর্তমানে কোনো সক্রিয় রিপোর্ট নেই।')}
              </p>
            )}
          </div>

          <div className="pt-4 border-t border-[#F1F5F9]">
            <h3 className="text-sm font-bold text-[#10243A]">
              {t(lang, 'Verified Shelters & Emergency Facilities', 'যাচাইকৃত আশ্রয়কেন্দ্র ও জরুরি কেন্দ্র')}
            </h3>
            <div className="mt-2.5 divide-y divide-[#F1F5F9]">
              {relevantShelters.slice(0, 3).map((s) => (
                <div key={s.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-semibold text-[#10243A]">{lang === 'bn' ? s.nameBn : s.nameEn}</p>
                    <p className="text-[#64748B]">{lang === 'bn' ? s.addressBn : s.addressEn}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-semibold text-[#15803D]">{s.status}</span>
                    <p className="font-mono-num text-[#64748B]">
                      {s.occupancy}/{s.capacity}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {hazardAlerts.length > 0 && (
            <div className="pt-4 border-t border-[#F1F5F9]">
              <h3 className="text-sm font-bold text-[#10243A]">
                {t(lang, 'Latest Hazard Alerts', 'সাম্প্রতিক সতর্কতা')}
              </h3>
              {hazardAlerts.slice(0, 2).map((a) => (
                <div key={a.id} className="mt-2 text-xs">
                  <div className="flex items-center gap-1.5 text-[#10243A] font-semibold">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#16A36A]" />
                    <span>{lang === 'bn' ? a.titleBn : a.titleEn}</span>
                  </div>
                  <p className="text-[#475569] mt-0.5">{lang === 'bn' ? a.messageBn : a.messageEn}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
