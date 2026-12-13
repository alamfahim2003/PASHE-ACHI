import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  CloudRain,
  ExternalLink,
  FileText,
  MapPin,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Thermometer,
  Waves,
  Wind,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DisasterAlert, HazardId, Language, MonitoringRegion } from '../../../types/disaster';
import type { ReliefUserSession } from '../../../types/relief';
import type {
  AlertRecommendation,
  ExtendedHazardType,
  MonitoringEvent,
  MonitoringHistoryPoint,
  MonitoringOverviewResponse,
  MonitoringRiskLevel,
  MonitoringSyncLog,
  NormalizedTelemetryRecord,
  ProviderConnectionStatus,
  ProviderId,
  ProviderSourceRecord,
} from '../types/monitoring';
import { monitoringApi } from '../services/monitoringApi';
import { LiveSegmentMap } from './LiveSegmentMap';
import { t } from '../../../data/i18n';

interface LiveMonitoringCenterProps {
  lang: Language;
  regions: MonitoringRegion[];
  selectedRegion: MonitoringRegion;
  onSelectRegion: (regionId: string) => void;
  session: ReliefUserSession | null;
  token: string | null;
  overview: MonitoringOverviewResponse | null;
  history: MonitoringHistoryPoint[];
  telemetryRecords: NormalizedTelemetryRecord[];
  adminLogs: MonitoringSyncLog[];
  loading: boolean;
  error: string | null;
  autoRefreshEnabled: boolean;
  lastUiRefreshedAt: string | null;
  onToggleAutoRefresh: () => void;
  onRefresh: () => Promise<void>;
  onOpenRoleAuth: () => void;
  onPromoteAlert: (alert: DisasterAlert) => void;
}

const STATUS_STYLE: Record<ProviderConnectionStatus, string> = {
  CONNECTED: 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]',
  DEGRADED: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
  STALE: 'bg-[#FFF7ED] text-[#C2410C] border-[#FED7AA]',
  DISCONNECTED: 'bg-[#F1F5F9] text-[#475569] border-[#CBD5E1]',
  UNAVAILABLE: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]',
  CONFIGURATION_REQUIRED: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]',
};

const RISK_STYLE: Record<MonitoringRiskLevel, string> = {
  LOW: 'text-[#15803D] bg-[#ECFDF5] border-[#A7F3D0]',
  MODERATE: 'text-[#B45309] bg-[#FFFBEB] border-[#FDE68A]',
  HIGH: 'text-[#C2410C] bg-[#FFF7ED] border-[#FED7AA]',
  SEVERE: 'text-[#B91C1C] bg-[#FEF2F2] border-[#FECACA]',
  CRITICAL: 'text-white bg-[#DC2626] border-[#DC2626]',
  UNAVAILABLE: 'text-[#475569] bg-[#F1F5F9] border-[#CBD5E1]',
};

function formatTime(iso: string | null, lang: Language): string {
  if (!iso) return t(lang, 'Not available', 'তথ্য নেই');
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(lang === 'bn' ? 'bn-BD' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatChartTime(iso: string, lang: Language): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString(lang === 'bn' ? 'bn-BD' : 'en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function asNum(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

function mapToCoreHazard(h: ExtendedHazardType): HazardId {
  if (h === 'flood' || h === 'cyclone' || h === 'earthquake' || h === 'landslide' || h === 'fire') {
    return h;
  }
  if (h === 'severe_storm' || h === 'lightning') return 'cyclone';
  if (h === 'industrial_accident' || h === 'chemical_leakage') return 'fire';
  return 'flood';
}

export function LiveMonitoringCenter({
  lang,
  regions,
  selectedRegion,
  onSelectRegion,
  session,
  token,
  overview,
  history,
  telemetryRecords,
  adminLogs,
  loading,
  error,
  autoRefreshEnabled,
  lastUiRefreshedAt,
  onToggleAutoRefresh,
  onRefresh,
  onOpenRoleAuth,
  onPromoteAlert,
}: LiveMonitoringCenterProps) {
  const [activeTab, setActiveTab] = useState<'sources' | 'hazards' | 'events' | 'history'>('sources');
  const [selectedHazard, setSelectedHazard] = useState<ExtendedHazardType>('flood');
  const [focusedEventId, setFocusedEventId] = useState<string | null>(null);
  const [chartMetric, setChartMetric] = useState<'temperatureC' | 'rainfall24hMm' | 'riverDischargeM3s'>('temperatureC');

  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [selectedSourceDetail, setSelectedSourceDetail] = useState<{
    source: ProviderSourceRecord;
    telemetry: NormalizedTelemetryRecord[];
    events: MonitoringEvent[];
    recentLogs: MonitoringSyncLog[];
  } | null>(null);

  // Human-Verified Official Bulletin Form (BMD / FFWC / DDM)
  const [bulletinAgency, setBulletinAgency] = useState<'BMD' | 'FFWC' | 'DDM'>('BMD');
  const [bulletinHazard, setBulletinHazard] = useState<ExtendedHazardType>('cyclone');
  const [bulletinSeverity, setBulletinSeverity] = useState<'MODERATE' | 'HIGH' | 'SEVERE' | 'CRITICAL'>('HIGH');
  const [bulletinNumber, setBulletinNumber] = useState('');
  const [bulletinTitle, setBulletinTitle] = useState('');
  const [bulletinSummary, setBulletinSummary] = useState('');
  const [submittingBulletin, setSubmittingBulletin] = useState(false);

  const canTriggerSync = session && (session.role === 'super_admin' || session.role === 'district_officer');
  const isSuperAdmin = session?.role === 'super_admin';

  const summary = overview?.summary ?? {
    totalSources: 0,
    connectedSources: 0,
    attentionSources: 0,
    staleSources: 0,
    unavailableSources: 0,
  };

  const sources = overview?.sources ?? [];
  const assessments = overview?.assessments ?? [];
  const events = overview?.events ?? [];
  const alertRecommendations = overview?.alertRecommendations ?? [];

  const sortedEvents = useMemo(
    () => [...events].sort((a, b) => Date.parse(b.observed_at) - Date.parse(a.observed_at)),
    [events]
  );

  // Extract real observed metrics for the selected district
  const selectedRegionTelemetry = useMemo(() => {
    const weather = telemetryRecords.find(
      (r) => r.location.regionId === selectedRegion.id && r.provider_id === 'open_meteo_weather'
    );
    const glofas = telemetryRecords.find(
      (r) => r.location.regionId === selectedRegion.id && r.provider_id === 'glofas_flood'
    );
    return {
      temp: asNum(weather?.metrics.temperatureC),
      humidity: asNum(weather?.metrics.humidityPct),
      rain24: asNum(weather?.metrics.rainfall24hMm),
      wind: asNum(weather?.metrics.windSpeedKmh),
      gust: asNum(weather?.metrics.windGustKmh),
      discharge: asNum(glofas?.metrics.riverDischargeM3s),
      dischargeRatio: asNum(glofas?.metrics.dischargeRatio),
      observedAt: weather?.observed_at ?? glofas?.observed_at ?? null,
    };
  }, [telemetryRecords, selectedRegion.id]);

  // Prepare chronological chart series for selected region history
  const chartData = useMemo(() => {
    return [...history]
      .slice(0, 24)
      .reverse()
      .map((pt) => ({
        label: formatChartTime(pt.timestamp, lang),
        temperatureC: pt.temperatureC,
        rainfall24hMm: pt.rainfall24hMm,
        riverDischargeM3s: pt.riverDischargeM3s,
      }));
  }, [history, lang]);

  const handleManualSync = async (providerId: ProviderId | 'all') => {
    if (!token || !canTriggerSync) {
      setActionError(
        t(
          lang,
          'Sign in as a District Officer or Super Admin to trigger live provider synchronization.',
          'লাইভ সিঙ্ক চালু করতে জেলা কর্মকর্তা বা সুপার অ্যাডমিন হিসেবে লগইন করুন।'
        )
      );
      return;
    }
    setSyncingId(providerId);
    setActionError(null);
    setActionBanner(null);
    try {
      await monitoringApi.triggerSync(providerId, token);
      await onRefresh();
      setActionBanner(
        providerId === 'all'
          ? t(lang, 'All enabled live data providers synchronized and validated.', 'সকল সক্রিয় উৎস হালনাগাদ ও যাচাই সম্পন্ন হয়েছে।')
          : t(lang, `Synchronized provider: ${providerId}`, `উৎস হালনাগাদ সম্পন্ন: ${providerId}`)
      );
    } catch (err: any) {
      setActionError(err?.message || 'Synchronization failed.');
    } finally {
      setSyncingId(null);
    }
  };

  const handleInspectSource = async (id: ProviderId) => {
    setActionError(null);
    try {
      const detail = await monitoringApi.getSourceDetail(id, token);
      setSelectedSourceDetail(detail);
    } catch (err: any) {
      setActionError(err?.message || 'Unable to load source detail.');
    }
  };

  const handleUpdateConfig = async (
    id: ProviderId,
    payload: { enabled?: boolean; refreshIntervalMinutes?: number }
  ) => {
    if (!token || !isSuperAdmin) return;
    setActionError(null);
    try {
      await monitoringApi.updateConfig(id, payload, token);
      await onRefresh();
      setActionBanner(
        t(lang, `Updated monitoring configuration for ${id}.`, `${id} এর কনফিগারেশন হালনাগাদ হয়েছে।`)
      );
    } catch (err: any) {
      setActionError(err?.message || 'Configuration update failed.');
    }
  };

  const handlePublishRecommendation = (rec: AlertRecommendation) => {
    if (!canTriggerSync) {
      setActionError(
        t(
          lang,
          'Human approval by a District Officer or Super Admin is required before publishing official alerts.',
          'সতর্কতা প্রকাশের জন্য জেলা কর্মকর্তা বা সুপার অ্যাডমিনের অনুমোদন প্রয়োজন।'
        )
      );
      return;
    }
    const coreHazard = mapToCoreHazard(rec.hazard);
    const alert: DisasterAlert = {
      id: `mon-alert-${Date.now()}`,
      code: `MON-${String(Date.now()).slice(-4)}`,
      hazard: coreHazard,
      severity: rec.severity === 'CRITICAL' ? 'CRITICAL' : rec.severity === 'SEVERE' ? 'SEVERE' : rec.severity === 'HIGH' ? 'HIGH' : 'MODERATE',
      regionId: rec.regionId,
      areaEn: rec.locationEn,
      areaBn: rec.locationBn,
      titleEn: `${rec.hazard.replace(/_/g, ' ').toUpperCase()} Alert — ${rec.locationEn}`,
      titleBn: `${rec.locationBn} — ${rec.hazard} সতর্কতা`,
      messageEn: `${rec.evidence} Recommended action: ${rec.recommendedActionEn}`,
      messageBn: `${rec.recommendedActionBn} (${rec.source})`,
      source: `${rec.source} (Human-Approved by ${session.name})`,
      issuedAt: new Date().toISOString(),
      provenance: 'live_observation',
      verificationStatus: 'Human Approved',
      approvedBy: session.name,
      checks: {
        sourceVerified: true,
        areaTimeVerified: true,
        officerApproved: true,
      },
    };
    onPromoteAlert(alert);
    setActionBanner(
      t(
        lang,
        `Alert approved and published to Pashe Achi Early Warnings (${rec.locationEn}).`,
        `সতর্কতা অনুমোদিত হয়ে আগাম সতর্কবার্তা প্যানেলে প্রকাশিত হয়েছে (${rec.locationBn})।`
      )
    );
  };

  const handleSubmitOfficialBulletin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !canTriggerSync) {
      setActionError(
        t(
          lang,
          'Sign in as District Officer or Super Admin to log human-verified official bulletins.',
          'সরকারি বুলেটিন যুক্ত করতে জেলা কর্মকর্তা বা সুপার অ্যাডমিন হিসেবে লগইন করুন।'
        )
      );
      return;
    }
    setSubmittingBulletin(true);
    setActionError(null);
    try {
      await monitoringApi.logOfficialBulletin(
        {
          agency: bulletinAgency,
          hazard: bulletinHazard,
          regionId: selectedRegion.id,
          severity: bulletinSeverity,
          bulletinNumber,
          titleEn: bulletinTitle,
          summaryEn: bulletinSummary,
          validHours: 24,
        },
        token
      );
      setBulletinNumber('');
      setBulletinTitle('');
      setBulletinSummary('');
      await onRefresh();
      setActionBanner(
        t(
          lang,
          `Human-verified ${bulletinAgency} bulletin recorded and plotted on live monitoring maps.`,
          `যাচাইকৃত ${bulletinAgency} সরকারি বুলেটিন সংরক্ষণ ও লাইভ ম্যাপে যুক্ত হয়েছে।`
        )
      );
    } catch (err: any) {
      setActionError(err?.message || 'Unable to log official bulletin.');
    } finally {
      setSubmittingBulletin(false);
    }
  };

  const isLiveSchedulerActive = Boolean(overview?.schedulerActive);

  return (
    <div className="space-y-5 max-w-full">
      {/* 1. Upgraded Live Monitoring Command Header Banner */}
      <section className="rounded-2xl bg-[#10243A] text-white border border-[#1E3A5F] shadow-sm overflow-hidden">
        <div className="p-5 sm:p-6 flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5 text-xs font-semibold">
              <span className="inline-flex items-center gap-1.5 text-[#38BDF8] uppercase tracking-wider">
                <span
                  className={`w-2 h-2 rounded-full ${
                    isLiveSchedulerActive && autoRefreshEnabled ? 'bg-[#22C55E] animate-pulse' : 'bg-[#F59E0B]'
                  }`}
                />
                {isLiveSchedulerActive
                  ? t(lang, 'Live Monitoring Active', 'লাইভ মনিটরিং চালু আছে')
                  : t(lang, 'Monitoring Standby', 'মনিটরিং স্ট্যান্ডবাই')}
              </span>
              <span className="text-[#475569]">·</span>
              <span className="text-[#CBD5E1] font-mono-num">
                {t(lang, 'Last Sync:', 'সর্বশেষ সিঙ্ক:')} {formatTime(overview?.latestSyncAt ?? lastUiRefreshedAt, lang)}
              </span>
            </div>

            <h1 className="text-xl sm:text-2xl font-bold tracking-tight mt-1.5 text-white">
              {t(lang, 'Real-Time Multi-Hazard Live Monitoring Center', 'রিয়েল-টাইম বহু-দুর্যোগ লাইভ মনিটরিং সেন্টার')}
            </h1>
            <p className="text-sm text-[#CBD5E1] mt-1 max-w-3xl leading-relaxed">
              {t(
                lang,
                'Verified live weather, modelled river discharge, USGS seismic tracking, and human-verified BMD/FFWC bulletins — with interactive live maps across every monitoring segment.',
                'যাচাইকৃত লাইভ আবহাওয়া, নদী প্রবাহ মডেল, USGS ভূমিকম্প পর্যবেক্ষণ এবং সরকারি বুলেটিন — প্রতিটি সেগমেন্টের জন্য সরাসরি লাইভ ম্যাপসহ।'
              )}
            </p>
          </div>

          {/* Primary Controls */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleAutoRefresh}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border whitespace-nowrap transition-colors ${
                autoRefreshEnabled
                  ? 'bg-[#064E3B]/60 border-[#10B981]/60 text-[#A7F3D0] hover:bg-[#064E3B]'
                  : 'bg-[#1E293B] border-[#475569] text-[#CBD5E1] hover:bg-[#334155]'
              }`}
              title={t(lang, 'Toggle automatic 30s live updates', '৩০ সেকেন্ড পরপর লাইভ আপডেট চালু/বন্ধ করুন')}
            >
              {autoRefreshEnabled ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {autoRefreshEnabled
                ? t(lang, 'Auto-Live: ON', 'অটো-লাইভ: চালু')
                : t(lang, 'Auto-Live: Paused', 'অটো-লাইভ: বন্ধ')}
            </button>

            <div className="relative">
              <select
                aria-label={t(lang, 'Select monitoring district', 'জেলা নির্বাচন করুন')}
                value={selectedRegion.id}
                onChange={(e) => onSelectRegion(e.target.value)}
                className="bg-[#1B3554] border border-[#3B5B82] rounded-lg px-3 py-2 text-xs font-semibold text-white focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
              >
                {regions.map((r) => (
                  <option key={r.id} value={r.id} className="bg-[#10243A] text-white">
                    {lang === 'bn' ? r.nameBn : r.nameEn}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => void onRefresh()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-[#1B3554] hover:bg-[#24456C] border border-[#3B5B82] text-white whitespace-nowrap disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              {t(lang, 'Reload', 'রিফ্রেশ')}
            </button>

            {canTriggerSync ? (
              <button
                type="button"
                onClick={() => void handleManualSync('all')}
                disabled={syncingId !== null}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#2563EB] hover:bg-[#1D4ED8] text-white whitespace-nowrap disabled:opacity-60"
              >
                <Radio className={`w-3.5 h-3.5 ${syncingId === 'all' ? 'animate-pulse' : ''}`} />
                {syncingId === 'all'
                  ? t(lang, 'Syncing…', 'সিঙ্ক হচ্ছে…')
                  : t(lang, 'Sync All Providers', 'সব উৎস সিঙ্ক করুন')}
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenRoleAuth}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#2563EB] hover:bg-[#1D4ED8] text-white whitespace-nowrap"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                {t(lang, 'Officer / Admin Sign In', 'অফিসার / অ্যাডমিন লগইন')}
              </button>
            )}
          </div>
        </div>

        {/* Selected District Live Observed Telemetry Strip */}
        <div className="px-5 sm:px-6 py-3.5 bg-[#0C1B2D] border-t border-[#1E3A5F] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs text-[#94A3B8]">
            <MapPin className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
            <span className="font-bold text-white">
              {lang === 'bn' ? selectedRegion.nameBn : selectedRegion.nameEn}
            </span>
            <span>·</span>
            <span>{lang === 'bn' ? selectedRegion.divisionBn : selectedRegion.divisionEn}</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-6 w-full lg:w-auto">
            <div className="flex items-center gap-2">
              <Thermometer className="w-4 h-4 text-[#F59E0B] shrink-0" />
              <div>
                <div className="text-[10px] uppercase tracking-wide text-[#94A3B8]">
                  {t(lang, 'Temperature', 'তাপমাত্রা')}
                </div>
                <div className="text-sm font-bold font-mono-num text-white">
                  {selectedRegionTelemetry.temp !== null ? `${selectedRegionTelemetry.temp}°C` : '—'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <CloudRain className="w-4 h-4 text-[#38BDF8] shrink-0" />
              <div>
                <div className="text-[10px] uppercase tracking-wide text-[#94A3B8]">
                  {t(lang, '24h Rain', '২৪ঘ বৃষ্টি')}
                </div>
                <div className="text-sm font-bold font-mono-num text-white">
                  {selectedRegionTelemetry.rain24 !== null ? `${selectedRegionTelemetry.rain24} mm` : '—'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Wind className="w-4 h-4 text-[#A78BFA] shrink-0" />
              <div>
                <div className="text-[10px] uppercase tracking-wide text-[#94A3B8]">
                  {t(lang, 'Wind / Gust', 'বাতাস / দমকা')}
                </div>
                <div className="text-sm font-bold font-mono-num text-white">
                  {selectedRegionTelemetry.wind !== null
                    ? `${selectedRegionTelemetry.wind}${selectedRegionTelemetry.gust !== null ? `/${selectedRegionTelemetry.gust}` : ''} km/h`
                    : '—'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Waves className="w-4 h-4 text-[#2DD4BF] shrink-0" />
              <div>
                <div className="text-[10px] uppercase tracking-wide text-[#94A3B8]">
                  {t(lang, 'River Model', 'নদী প্রবাহ')}
                </div>
                <div className="text-sm font-bold font-mono-num text-white">
                  {selectedRegionTelemetry.discharge !== null
                    ? `${Math.round(selectedRegionTelemetry.discharge)} m³/s`
                    : '—'}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Feedback Banners */}
      {(error || actionError) && (
        <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-sm text-[#991B1B] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error || actionError}</span>
          </div>
          <button type="button" onClick={() => setActionError(null)} className="text-[#991B1B] hover:opacity-75">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {actionBanner && (
        <div className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] px-4 py-3 text-sm text-[#065F46] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{actionBanner}</span>
          </div>
          <button type="button" onClick={() => setActionBanner(null)} className="text-[#065F46] hover:opacity-75">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 2. Clean KPI Metric Strip */}
      <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <div className="bg-white rounded-xl border border-[#E2E8F0] px-4 py-3">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
            {t(lang, 'Total Providers', 'মোট উৎস')}
          </div>
          <div className="mt-1 text-2xl font-bold font-mono-num text-[#10243A]">{summary.totalSources}</div>
        </div>
        <div className="bg-white rounded-xl border border-[#E2E8F0] px-4 py-3">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#047857]">
            {t(lang, 'Live Connected', 'সক্রিয় যুক্ত')}
          </div>
          <div className="mt-1 text-2xl font-bold font-mono-num text-[#047857]">{summary.connectedSources}</div>
        </div>
        <div className="bg-white rounded-xl border border-[#E2E8F0] px-4 py-3">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#1D4ED8]">
            {t(lang, 'Config / Auth', 'কনফিগারেশন')}
          </div>
          <div className="mt-1 text-2xl font-bold font-mono-num text-[#1D4ED8]">{summary.attentionSources}</div>
        </div>
        <div className="bg-white rounded-xl border border-[#E2E8F0] px-4 py-3">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#C2410C]">
            {t(lang, 'Stale / Unavail.', 'পুরনো / বিচ্ছিন্ন')}
          </div>
          <div className="mt-1 text-2xl font-bold font-mono-num text-[#C2410C]">
            {summary.staleSources + summary.unavailableSources}
          </div>
        </div>
        <div className="bg-white rounded-xl border border-[#E2E8F0] px-4 py-3">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
            {t(lang, 'Active Events', 'সক্রিয় ঘটনা')}
          </div>
          <div className="mt-1 text-2xl font-bold font-mono-num text-[#10243A]">{events.length}</div>
        </div>
        <div className="bg-white rounded-xl border border-[#E2E8F0] px-4 py-3">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#B45309]">
            {t(lang, 'Alert Queue', 'সতর্কতা সারি')}
          </div>
          <div className="mt-1 text-2xl font-bold font-mono-num text-[#B45309]">{alertRecommendations.length}</div>
        </div>
      </section>

      {/* 3. Segmented Workspace Navigation */}
      <div
        role="tablist"
        aria-label={t(lang, 'Live Monitoring Segments', 'লাইভ মনিটরিং সেগমেন্ট')}
        className="bg-white border border-[#E2E8F0] rounded-xl p-1.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-1.5"
      >
        {(
          [
            {
              id: 'sources',
              icon: Server,
              en: 'Provider Health & Sync',
              bn: 'উৎসের অবস্থা ও সিঙ্ক',
              count: sources.length,
            },
            {
              id: 'hazards',
              icon: ShieldAlert,
              en: '12-Hazard Risk Matrix',
              bn: '১২ দুর্যোগ ঝুঁকি ম্যাট্রিক্স',
              count: assessments.length,
            },
            {
              id: 'events',
              icon: Activity,
              en: 'Events, Alerts & Bulletins',
              bn: 'ঘটনা, সতর্কতা ও বুলেটিন',
              count: events.length,
            },
            {
              id: 'history',
              icon: Clock,
              en: 'History & Sync Logs',
              bn: 'ইতিহাস ও সিঙ্ক লগ',
              count: history.length,
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              role="tab"
              aria-selected={active}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors text-left ${
                active
                  ? 'bg-[#10243A] text-white shadow-xs'
                  : 'text-[#334155] hover:bg-[#F1F5F9]'
              }`}
            >
              <span className="inline-flex items-center gap-2 min-w-0 truncate">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{lang === 'bn' ? tab.bn : tab.en}</span>
              </span>
              <span
                className={`font-mono-num text-[11px] px-2 py-0.5 rounded-md shrink-0 ${
                  active ? 'bg-white/15 text-white' : 'bg-[#F1F5F9] text-[#475569]'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* ===================================================================== */}
      {/* SEGMENT 1: PROVIDER HEALTH & SYNC + LIVE COVERAGE MAP                 */}
      {/* ===================================================================== */}
      {activeTab === 'sources' && (
        <div className="space-y-4">
          <LiveSegmentMap
            mode="sources"
            lang={lang}
            regions={regions}
            selectedRegion={selectedRegion}
            onSelectRegion={onSelectRegion}
            telemetryRecords={telemetryRecords}
            sources={sources}
            events={sortedEvents}
            assessments={assessments}
          />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {sources.map((src) => (
              <div
                key={src.id}
                className="bg-white rounded-xl border border-[#E2E8F0] p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-[#10243A] leading-snug">
                        {lang === 'bn' ? src.nameBn : src.name}
                      </h3>
                      <p className="text-xs text-[#64748B] mt-0.5">
                        {lang === 'bn' ? src.coverageBn : src.coverageEn}
                      </p>
                    </div>
                    <span
                      className={`text-[11px] font-bold px-2.5 py-1 rounded-md border whitespace-nowrap shrink-0 ${STATUS_STYLE[src.status]}`}
                    >
                      {src.status.replace(/_/g, ' ')}
                    </span>
                  </div>

                  <p className="text-xs text-[#334155] bg-[#F8FAFC] rounded-lg px-3 py-2 border border-[#E2E8F0]">
                    {lang === 'bn' ? src.latestSummaryBn : src.latestSummaryEn}
                  </p>

                  <div className="grid grid-cols-2 gap-2 text-[11px] text-[#475569]">
                    <div>
                      <span className="text-[#64748B]">{t(lang, 'Observed:', 'পর্যবেক্ষণ:')}</span>{' '}
                      <span className="font-mono-num font-medium text-[#10243A]">
                        {formatTime(src.lastObservedAt, lang)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#64748B]">{t(lang, 'Fetched:', 'সংগ্রহ:')}</span>{' '}
                      <span className="font-mono-num font-medium text-[#10243A]">
                        {formatTime(src.lastSuccessfulFetch, lang)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#64748B]">{t(lang, 'Freshness:', 'তাজাত্ব:')}</span>{' '}
                      <span className="font-semibold text-[#10243A]">{src.freshnessStatus}</span>
                    </div>
                    <div>
                      <span className="text-[#64748B]">{t(lang, 'Records:', 'রেকর্ড:')}</span>{' '}
                      <span className="font-mono-num font-semibold text-[#10243A]">{src.recordCount}</span>
                    </div>
                  </div>

                  {src.requiresCredentials && src.status === 'CONFIGURATION_REQUIRED' && (
                    <div className="text-[11px] text-[#1E40AF] bg-[#EFF6FF] border border-[#BFDBFE] rounded-lg px-3 py-2">
                      {t(
                        lang,
                        `Requires server environment variable ${src.credentialEnvVar ?? 'credentials'} — never fabricated.`,
                        `সার্ভারে ${src.credentialEnvVar ?? 'অনুমোদিত কী'} যুক্ত করা প্রয়োজন — কোনো ভুয়া তথ্য দেখানো হয় না।`
                      )}
                    </div>
                  )}

                  {src.lastError && src.status !== 'CONFIGURATION_REQUIRED' && (
                    <div className="text-[11px] text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">
                      {src.lastError}
                    </div>
                  )}
                </div>

                {/* Actions Footer */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#E2E8F0]">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleInspectSource(src.id)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#CBD5E1] text-[#10243A] whitespace-nowrap"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      {t(lang, 'Inspect Data', 'তথ্য দেখুন')}
                    </button>
                    <a
                      href={src.docsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[#2563EB] hover:bg-[#EFF6FF] whitespace-nowrap"
                    >
                      {t(lang, 'Source', 'উৎস')}
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>

                  <div className="flex items-center gap-2">
                    {isSuperAdmin && (
                      <button
                        type="button"
                        onClick={() => void handleUpdateConfig(src.id, { enabled: !src.enabled })}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-[#CBD5E1] text-[#334155] hover:bg-[#F8FAFC] whitespace-nowrap"
                      >
                        <Sliders className="w-3 h-3" />
                        {src.enabled ? t(lang, 'Disable', 'বন্ধ') : t(lang, 'Enable', 'চালু')}
                      </button>
                    )}
                    {canTriggerSync && (
                      <button
                        type="button"
                        onClick={() => void handleManualSync(src.id)}
                        disabled={syncingId !== null}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#10243A] hover:bg-[#1E3A5F] text-white whitespace-nowrap disabled:opacity-60"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${syncingId === src.id ? 'animate-spin' : ''}`} />
                        {t(lang, 'Sync', 'সিঙ্ক')}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Expandable Provider Detail Modal / Drawer */}
          {selectedSourceDetail && (
            <div className="bg-white rounded-xl border border-[#2563EB]/40 p-5 shadow-sm space-y-4">
              <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] pb-3">
                <div>
                  <h3 className="text-base font-bold text-[#10243A]">
                    {lang === 'bn' ? selectedSourceDetail.source.nameBn : selectedSourceDetail.source.name}
                  </h3>
                  <p className="text-xs text-[#64748B] mt-0.5">{selectedSourceDetail.source.endpointInfo}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedSourceDetail(null)}
                  className="p-1.5 rounded-lg hover:bg-[#F1F5F9] text-[#475569]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {selectedSourceDetail.telemetry.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#F8FAFC] text-[#475569] border-y border-[#E2E8F0]">
                      <tr>
                        <th className="py-2 px-3 font-semibold">{t(lang, 'Region', 'অঞ্চল')}</th>
                        <th className="py-2 px-3 font-semibold">{t(lang, 'Observed Summary', 'পর্যবেক্ষিত তথ্য')}</th>
                        <th className="py-2 px-3 font-semibold">{t(lang, 'Observed At', 'পর্যবেক্ষণ সময়')}</th>
                        <th className="py-2 px-3 font-semibold">{t(lang, 'Validation', 'যাচাই')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {selectedSourceDetail.telemetry.map((rec) => (
                        <tr key={rec.id} className="hover:bg-[#F8FAFC]">
                          <td className="py-2 px-3 font-semibold text-[#10243A]">
                            {lang === 'bn' ? rec.location.nameBn : rec.location.nameEn}
                          </td>
                          <td className="py-2 px-3 text-[#334155]">
                            {lang === 'bn' ? rec.summaryBn : rec.summaryEn}
                          </td>
                          <td className="py-2 px-3 font-mono-num text-[#475569]">
                            {formatTime(rec.observed_at, lang)}
                          </td>
                          <td className="py-2 px-3 font-semibold text-[#047857]">
                            {rec.validation_status} · {rec.freshness_status}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {selectedSourceDetail.telemetry.length === 0 && selectedSourceDetail.events.length === 0 && (
                <p className="text-xs text-[#64748B]">
                  {t(
                    lang,
                    'No active telemetry records for this provider yet. Verify credentials or run synchronization.',
                    'এই উৎসের জন্য এখনো কোনো লাইভ রেকর্ড নেই। কনফিগারেশন যাচাই করুন অথবা সিঙ্ক চালান।'
                  )}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* SEGMENT 2: 12-HAZARD RISK MATRIX + INTERACTIVE HAZARD FOCUS LIVE MAP  */}
      {/* ===================================================================== */}
      {activeTab === 'hazards' && (
        <div className="space-y-4">
          <LiveSegmentMap
            mode="hazards"
            lang={lang}
            regions={regions}
            selectedRegion={selectedRegion}
            onSelectRegion={onSelectRegion}
            telemetryRecords={telemetryRecords}
            sources={sources}
            events={sortedEvents}
            assessments={assessments}
            selectedHazard={selectedHazard}
          />

          {/* Quick Hazard Selector Strip */}
          <div className="bg-white rounded-xl border border-[#E2E8F0] p-3 flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-[#64748B] px-1.5">
              {t(lang, 'Map Layer:', 'ম্যাপ লেয়ার:')}
            </span>
            {assessments.map((a) => {
              const isSelected = selectedHazard === a.hazard;
              return (
                <button
                  key={a.hazard}
                  type="button"
                  onClick={() => setSelectedHazard(a.hazard)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors border ${
                    isSelected
                      ? 'bg-[#10243A] text-white border-[#10243A]'
                      : 'bg-[#F8FAFC] text-[#334155] border-[#E2E8F0] hover:bg-[#F1F5F9]'
                  }`}
                >
                  {lang === 'bn' ? a.nameBn : a.nameEn}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {assessments.map((a) => {
              const isFocused = selectedHazard === a.hazard;
              return (
                <button
                  key={a.hazard}
                  type="button"
                  onClick={() => setSelectedHazard(a.hazard)}
                  className={`text-left bg-white rounded-xl border p-4 flex flex-col justify-between gap-3 transition-all ${
                    isFocused
                      ? 'border-[#2563EB] ring-2 ring-[#2563EB]/20 shadow-sm'
                      : 'border-[#E2E8F0] hover:border-[#94A3B8]'
                  }`}
                >
                  <div className="space-y-2.5 w-full">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-[#10243A]">
                          {lang === 'bn' ? a.nameBn : a.nameEn}
                        </h3>
                        <p className="text-[11px] text-[#64748B] mt-0.5">
                          {a.assessmentMethod} · {lang === 'bn' ? a.regionNameBn : a.regionNameEn}
                        </p>
                      </div>
                      <span
                        className={`text-[11px] font-bold px-2.5 py-1 rounded-md border whitespace-nowrap ${RISK_STYLE[a.riskLevel]}`}
                      >
                        {a.riskLevel}
                      </span>
                    </div>

                    {a.evidence.length > 0 && (
                      <ul className="space-y-1 text-xs text-[#334155]">
                        {a.evidence.slice(0, 3).map((ev, i) => (
                          <li key={i} className="leading-snug">
                            • {ev}
                          </li>
                        ))}
                      </ul>
                    )}

                    <p className="text-[11px] text-[#475569] bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg px-2.5 py-2">
                      {lang === 'bn' ? a.uncertaintyNoteBn : a.uncertaintyNoteEn}
                    </p>
                  </div>

                  <div className="w-full pt-2.5 border-t border-[#E2E8F0] flex items-center justify-between gap-2 text-[11px] text-[#64748B]">
                    <span className="truncate">{a.sources.join(', ') || t(lang, 'No active source', 'উৎস নেই')}</span>
                    <span className="font-semibold text-[#2563EB] whitespace-nowrap">
                      {isFocused
                        ? t(lang, 'Showing on Map', 'ম্যাপে সক্রিয়')
                        : t(lang, 'Focus on Map', 'ম্যাপে দেখুন')}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SEGMENT 3: EVENTS, ALERTS & BMD BULLETINS + LIVE EVENT MAP            */}
      {/* ===================================================================== */}
      {activeTab === 'events' && (
        <div className="space-y-4">
          <LiveSegmentMap
            mode="events"
            lang={lang}
            regions={regions}
            selectedRegion={selectedRegion}
            onSelectRegion={onSelectRegion}
            telemetryRecords={telemetryRecords}
            sources={sources}
            events={sortedEvents}
            assessments={assessments}
            focusedEventId={focusedEventId}
            onSelectEvent={setFocusedEventId}
          />

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            {/* Left Column: Alert Recommendations + Plotted Events List */}
            <div className="xl:col-span-7 space-y-4">
              {/* Alert Recommendations */}
              <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] pb-2.5">
                  <h3 className="text-sm font-bold text-[#10243A]">
                    {t(lang, 'Deduplicated Alert Recommendations', 'সতর্কতা সুপারিশ (মানব অনুমোদন সাপেক্ষে)')}
                  </h3>
                  <span className="text-xs font-mono-num text-[#64748B]">{alertRecommendations.length}</span>
                </div>

                {alertRecommendations.length === 0 ? (
                  <p className="text-xs text-[#64748B] py-2">
                    {t(
                      lang,
                      'No high-severity automated alert recommendations currently active across monitored thresholds.',
                      'বর্তমানে উচ্চ-ঝুঁকিপূর্ণ কোনো স্বয়ংক্রিয় সতর্কতা সুপারিশ নেই।'
                    )}
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {alertRecommendations.map((rec) => (
                      <div
                        key={rec.id}
                        className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className={`font-bold px-2 py-0.5 rounded border ${RISK_STYLE[rec.severity]}`}>
                              {rec.severity}
                            </span>
                            <span className="font-bold text-[#10243A]">
                              {lang === 'bn' ? rec.locationBn : rec.locationEn} · {rec.hazard}
                            </span>
                            <span className="text-[#64748B]">· {rec.verificationStatus}</span>
                          </div>
                          <p className="text-xs text-[#334155]">{rec.evidence}</p>
                          <p className="text-[11px] text-[#475569]">
                            {lang === 'bn' ? rec.recommendedActionBn : rec.recommendedActionEn}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handlePublishRecommendation(rec)}
                          className="px-3 py-2 rounded-lg text-xs font-semibold bg-[#2563EB] hover:bg-[#1D4ED8] text-white whitespace-nowrap shrink-0"
                        >
                          {t(lang, 'Approve & Publish', 'অনুমোদন ও প্রকাশ')}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Verified Events List */}
              <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] pb-2.5">
                  <h3 className="text-sm font-bold text-[#10243A]">
                    {t(lang, 'Live Hazard Events & Official Bulletins', 'লাইভ দুর্যোগ ঘটনা ও সরকারি বুলেটিন')}
                  </h3>
                  <span className="text-xs text-[#64748B]">
                    {t(lang, 'Click a row to locate on map', 'ম্যাপে দেখতে সারিতে ক্লিক করুন')}
                  </span>
                </div>

                {sortedEvents.length === 0 ? (
                  <p className="text-xs text-[#64748B] py-2">
                    {t(lang, 'No active hazard events reported in the latest window.', 'সর্বশেষ সময়ে কোনো সক্রিয় দুর্যোগ ঘটনা পাওয়া যায়নি।')}
                  </p>
                ) : (
                  <div className="divide-y divide-[#E2E8F0] max-h-[420px] overflow-y-auto pr-1">
                    {sortedEvents.map((ev) => {
                      const isFocused = focusedEventId === ev.id;
                      return (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() => setFocusedEventId(ev.id)}
                          className={`w-full text-left py-3 px-2.5 rounded-lg transition-colors flex flex-col gap-1 ${
                            isFocused ? 'bg-[#EFF6FF]' : 'hover:bg-[#F8FAFC]'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                              <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${RISK_STYLE[ev.severity]}`}>
                                {ev.severity}
                              </span>
                              <span className="text-xs font-bold text-[#10243A] truncate">
                                {lang === 'bn' ? ev.titleBn : ev.titleEn}
                              </span>
                            </div>
                            <span className="text-[11px] font-mono-num text-[#64748B] whitespace-nowrap">
                              {formatTime(ev.observed_at, lang)}
                            </span>
                          </div>
                          <p className="text-xs text-[#475569]">{ev.evidence}</p>
                          <div className="text-[11px] text-[#64748B] flex flex-wrap items-center gap-2">
                            <span>{ev.source_name}</span>
                            <span>·</span>
                            <span className="font-semibold text-[#1E40AF]">{ev.verification_status}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Right Column: Human-Verified Official Bulletin Form */}
            <div className="xl:col-span-5">
              <form
                onSubmit={handleSubmitOfficialBulletin}
                className="bg-white rounded-xl border border-[#E2E8F0] p-4 sm:p-5 space-y-3.5"
              >
                <div className="border-b border-[#E2E8F0] pb-3">
                  <h3 className="text-sm font-bold text-[#10243A]">
                    {t(lang, 'Log Human-Verified Official Bulletin', 'যাচাইকৃত সরকারি বুলেটিন যুক্ত করুন (BMD / FFWC / DDM)')}
                  </h3>
                  <p className="text-xs text-[#64748B] mt-1">
                    {t(
                      lang,
                      'Authorized officers can log official BMD, FFWC, or DDM bulletins. Logged bulletins immediately appear on the live event map.',
                      'দায়িত্বপ্রাপ্ত কর্মকর্তা বা অ্যাডমিন সরকারি BMD, FFWC বা DDM বুলেটিন যুক্ত করলে তা সাথে সাথে লাইভ ম্যাপে প্রদর্শিত হবে।'
                    )}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                      {t(lang, 'Agency', 'সংস্থা')}
                    </label>
                    <select
                      value={bulletinAgency}
                      onChange={(e) => setBulletinAgency(e.target.value as 'BMD' | 'FFWC' | 'DDM')}
                      className="w-full border border-[#CBD5E1] rounded-lg px-2.5 py-2 text-xs font-medium bg-white"
                    >
                      <option value="BMD">BMD</option>
                      <option value="FFWC">FFWC</option>
                      <option value="DDM">DDM</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                      {t(lang, 'Hazard', 'দুর্যোগ')}
                    </label>
                    <select
                      value={bulletinHazard}
                      onChange={(e) => setBulletinHazard(e.target.value as ExtendedHazardType)}
                      className="w-full border border-[#CBD5E1] rounded-lg px-2.5 py-2 text-xs font-medium bg-white"
                    >
                      <option value="cyclone">{t(lang, 'Cyclone', 'ঘূর্ণিঝড়')}</option>
                      <option value="flood">{t(lang, 'Flood', 'বন্যা')}</option>
                      <option value="landslide">{t(lang, 'Landslide', 'ভূমিধস')}</option>
                      <option value="severe_storm">{t(lang, 'Severe Storm', 'কালবৈশাখী')}</option>
                      <option value="heatwave">{t(lang, 'Heatwave', 'তাপপ্রবাহ')}</option>
                      <option value="earthquake">{t(lang, 'Earthquake', 'ভূমিকম্প')}</option>
                      <option value="fire">{t(lang, 'Fire', 'অগ্নিকাণ্ড')}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                      {t(lang, 'Severity', 'তীব্রতা')}
                    </label>
                    <select
                      value={bulletinSeverity}
                      onChange={(e) =>
                        setBulletinSeverity(e.target.value as 'MODERATE' | 'HIGH' | 'SEVERE' | 'CRITICAL')
                      }
                      className="w-full border border-[#CBD5E1] rounded-lg px-2.5 py-2 text-xs font-medium bg-white"
                    >
                      <option value="MODERATE">MODERATE</option>
                      <option value="HIGH">HIGH</option>
                      <option value="SEVERE">SEVERE</option>
                      <option value="CRITICAL">CRITICAL</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                    {t(lang, 'Official Bulletin Number', 'সরকারি বুলেটিন নম্বর')}
                  </label>
                  <input
                    type="text"
                    required
                    value={bulletinNumber}
                    onChange={(e) => setBulletinNumber(e.target.value)}
                    placeholder={t(lang, 'e.g. BMD-SWB-14', 'যেমন: BMD-SWB-14')}
                    className="w-full border border-[#CBD5E1] rounded-lg px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                    {t(lang, 'Bulletin Headline', 'বুলেটিন শিরোনাম')}
                  </label>
                  <input
                    type="text"
                    required
                    minLength={5}
                    value={bulletinTitle}
                    onChange={(e) => setBulletinTitle(e.target.value)}
                    placeholder={t(lang, 'Cautionary Signal No. 4 for Coastal Ports', 'উপকূলীয় বন্দরে ৪ নম্বর সতর্ক সংকেত')}
                    className="w-full border border-[#CBD5E1] rounded-lg px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                    {t(lang, 'Verified Summary & Action Guidance', 'যাচাইকৃত বিবরণ ও করণীয়')}
                  </label>
                  <textarea
                    rows={3}
                    required
                    minLength={8}
                    value={bulletinSummary}
                    onChange={(e) => setBulletinSummary(e.target.value)}
                    placeholder={t(
                      lang,
                      'Exact official warning text and coastal / basin directives...',
                      'সরকারি সতর্কতার বিস্তারিত বিবরণ ও প্রস্তুতির নির্দেশনা...'
                    )}
                    className="w-full border border-[#CBD5E1] rounded-lg px-3 py-2 text-xs"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-[#64748B]">
                    {t(lang, 'Target District:', 'লক্ষ্য জেলা:')}{' '}
                    <strong className="text-[#10243A]">
                      {lang === 'bn' ? selectedRegion.nameBn : selectedRegion.nameEn}
                    </strong>
                  </span>
                  <button
                    type="submit"
                    disabled={submittingBulletin || !canTriggerSync}
                    className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#10243A] hover:bg-[#1E3A5F] text-white whitespace-nowrap disabled:opacity-50"
                  >
                    {submittingBulletin
                      ? t(lang, 'Saving…', 'সংরক্ষণ হচ্ছে…')
                      : t(lang, 'Publish Verified Bulletin', 'যাচাইকৃত বুলেটিন প্রকাশ')}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SEGMENT 4: TELEMETRY HISTORY & SYNC LOGS + STATION MAP + LIVE CHART   */}
      {/* ===================================================================== */}
      {activeTab === 'history' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            {/* Station Selector Live Map */}
            <div className="xl:col-span-6">
              <LiveSegmentMap
                mode="history"
                lang={lang}
                regions={regions}
                selectedRegion={selectedRegion}
                onSelectRegion={onSelectRegion}
                telemetryRecords={telemetryRecords}
                sources={sources}
                events={sortedEvents}
                assessments={assessments}
                heightClass="h-[320px]"
              />
            </div>

            {/* Live Recharts Telemetry Trend Panel */}
            <div className="xl:col-span-6 bg-white rounded-xl border border-[#E2E8F0] p-4 flex flex-col justify-between gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
                <div>
                  <h3 className="text-sm font-bold text-[#10243A]">
                    {t(
                      lang,
                      `Live Telemetry Trend — ${selectedRegion.nameEn}`,
                      `লাইভ টেলিমেট্রি গ্রাফ — ${selectedRegion.nameBn}`
                    )}
                  </h3>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    {t(
                      lang,
                      `${chartData.length} recorded snapshots from validated live feeds`,
                      `যাচাইকৃত লাইভ ফিড থেকে ${chartData.length}টি স্ন্যাপশট`
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-1 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg p-1">
                  {(
                    [
                      { id: 'temperatureC', en: 'Temp (°C)', bn: 'তাপমাত্রা' },
                      { id: 'rainfall24hMm', en: 'Rain (mm)', bn: 'বৃষ্টি' },
                      { id: 'riverDischargeM3s', en: 'River (m³/s)', bn: 'নদী প্রবাহ' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setChartMetric(m.id)}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap ${
                        chartMetric === m.id
                          ? 'bg-[#10243A] text-white'
                          : 'text-[#475569] hover:bg-[#E2E8F0]/60'
                      }`}
                    >
                      {lang === 'bn' ? m.bn : m.en}
                    </button>
                  ))}
                </div>
              </div>

              {/* Latest snapshot quick readout */}
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] px-2.5 py-1.5">
                  <div className="text-[10px] font-semibold text-[#64748B]">{t(lang, 'Latest Temp', 'সর্বশেষ তাপমাত্রা')}</div>
                  <div className="text-sm font-bold font-mono-num text-[#EA580C]">
                    {selectedRegionTelemetry.temp !== null ? `${selectedRegionTelemetry.temp}°C` : '—'}
                  </div>
                </div>
                <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] px-2.5 py-1.5">
                  <div className="text-[10px] font-semibold text-[#64748B]">{t(lang, 'Latest 24h Rain', '২৪ঘ বৃষ্টি')}</div>
                  <div className="text-sm font-bold font-mono-num text-[#2563EB]">
                    {selectedRegionTelemetry.rain24 !== null ? `${selectedRegionTelemetry.rain24} mm` : '—'}
                  </div>
                </div>
                <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] px-2.5 py-1.5">
                  <div className="text-[10px] font-semibold text-[#64748B]">{t(lang, 'Latest River Model', 'নদী প্রবাহ')}</div>
                  <div className="text-sm font-bold font-mono-num text-[#0891B2]">
                    {selectedRegionTelemetry.discharge !== null
                      ? `${Math.round(selectedRegionTelemetry.discharge)} m³/s`
                      : '—'}
                  </div>
                </div>
              </div>

              <div className="h-[220px] w-full">
                {chartData.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartData} margin={{ top: 10, right: 12, left: -10, bottom: 0 }}>
                      <defs>
                        <linearGradient id="pasheMetricGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop
                            offset="5%"
                            stopColor={
                              chartMetric === 'temperatureC'
                                ? '#EA580C'
                                : chartMetric === 'rainfall24hMm'
                                ? '#2563EB'
                                : '#0891B2'
                            }
                            stopOpacity={0.28}
                          />
                          <stop
                            offset="95%"
                            stopColor={
                              chartMetric === 'temperatureC'
                                ? '#EA580C'
                                : chartMetric === 'rainfall24hMm'
                                ? '#2563EB'
                                : '#0891B2'
                            }
                            stopOpacity={0.02}
                          />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                      <Tooltip
                        contentStyle={{
                          fontSize: '12px',
                          borderRadius: '8px',
                          border: '1px solid #CBD5E1',
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey={chartMetric}
                        stroke={
                          chartMetric === 'temperatureC'
                            ? '#EA580C'
                            : chartMetric === 'rainfall24hMm'
                            ? '#2563EB'
                            : '#0891B2'
                        }
                        strokeWidth={2}
                        dot={{ r: 5, strokeWidth: 2, fill: '#FFFFFF' }}
                        activeDot={{ r: 6 }}
                        fill="url(#pasheMetricGrad)"
                        connectNulls
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-[#64748B]">
                    {t(lang, 'Waiting for validated telemetry snapshots…', 'যাচাইকৃত টেলিমেট্রি স্ন্যাপশটের জন্য অপেক্ষা করা হচ্ছে…')}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Historical Telemetry Table */}
          <div className="bg-white rounded-xl border border-[#E2E8F0] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#10243A]">
                {t(
                  lang,
                  `Recorded Telemetry Snapshots (${selectedRegion.nameEn})`,
                  `সংরক্ষিত টেলিমেট্রি স্ন্যাপশট (${selectedRegion.nameBn})`
                )}
              </h3>
              <span className="text-xs font-mono-num text-[#64748B]">{history.length}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">{t(lang, 'Timestamp', 'সময়')}</th>
                    <th className="py-2.5 px-4 font-semibold">{t(lang, 'Provider', 'উৎস')}</th>
                    <th className="py-2.5 px-4 font-semibold">{t(lang, 'Temp (°C)', 'তাপমাত্রা')}</th>
                    <th className="py-2.5 px-4 font-semibold">{t(lang, '24h Rain (mm)', '২৪ঘ বৃষ্টি')}</th>
                    <th className="py-2.5 px-4 font-semibold">{t(lang, 'Wind (km/h)', 'বাতাস')}</th>
                    <th className="py-2.5 px-4 font-semibold">{t(lang, 'Discharge (m³/s)', 'নদী প্রবাহ')}</th>
                    <th className="py-2.5 px-4 font-semibold">{t(lang, 'Freshness', 'তাজাত্ব')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {history.slice(0, 20).map((pt) => (
                    <tr key={pt.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-2.5 px-4 font-mono-num text-[#10243A] whitespace-nowrap">
                        {formatTime(pt.timestamp, lang)}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-[#334155]">{pt.provider_id}</td>
                      <td className="py-2.5 px-4 font-mono-num">{pt.temperatureC ?? '—'}</td>
                      <td className="py-2.5 px-4 font-mono-num">{pt.rainfall24hMm ?? '—'}</td>
                      <td className="py-2.5 px-4 font-mono-num">{pt.windSpeedKmh ?? '—'}</td>
                      <td className="py-2.5 px-4 font-mono-num">{pt.riverDischargeM3s ?? '—'}</td>
                      <td className="py-2.5 px-4 font-semibold text-[#047857]">{pt.freshness_status}</td>
                    </tr>
                  ))}
                  {history.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-[#64748B]">
                        {t(lang, 'No snapshots recorded for this region yet.', 'এই অঞ্চলের কোনো স্ন্যাপশট এখনো সংরক্ষিত হয়নি।')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Super Admin Sync Audit Logs */}
          {isSuperAdmin && (
            <div className="bg-white rounded-xl border border-[#E2E8F0] overflow-hidden">
              <div className="px-4 py-3 border-b border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#10243A]">
                  {t(lang, 'Super Admin Provider Sync Audit Logs', 'সুপার অ্যাডমিন সিঙ্ক অডিট লগ')}
                </h3>
                <span className="text-xs font-mono-num text-[#64748B]">{adminLogs.length}</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                    <tr>
                      <th className="py-2.5 px-4 font-semibold">{t(lang, 'Time', 'সময়')}</th>
                      <th className="py-2.5 px-4 font-semibold">{t(lang, 'Provider', 'উৎস')}</th>
                      <th className="py-2.5 px-4 font-semibold">{t(lang, 'Trigger', 'ধরন')}</th>
                      <th className="py-2.5 px-4 font-semibold">{t(lang, 'Status', 'অবস্থা')}</th>
                      <th className="py-2.5 px-4 font-semibold">{t(lang, 'Records', 'রেকর্ড')}</th>
                      <th className="py-2.5 px-4 font-semibold">{t(lang, 'Duration', 'সময়কাল')}</th>
                      <th className="py-2.5 px-4 font-semibold">{t(lang, 'Message', 'বিবরণ')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {adminLogs.slice(0, 25).map((log) => (
                      <tr key={log.id} className="hover:bg-[#F8FAFC]">
                        <td className="py-2 px-4 font-mono-num whitespace-nowrap">{formatTime(log.timestamp, lang)}</td>
                        <td className="py-2 px-4 font-semibold text-[#10243A]">{log.provider_id}</td>
                        <td className="py-2 px-4 text-[#475569]">{log.trigger}</td>
                        <td className="py-2 px-4">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${STATUS_STYLE[log.status]}`}>
                            {log.status}
                          </span>
                        </td>
                        <td className="py-2 px-4 font-mono-num">{log.recordsIngested}</td>
                        <td className="py-2 px-4 font-mono-num">{log.durationMs}ms</td>
                        <td className="py-2 px-4 text-[#334155]">{log.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
