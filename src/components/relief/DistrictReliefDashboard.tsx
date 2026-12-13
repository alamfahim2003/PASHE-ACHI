import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Lock,
  MapPin,
  Package,
  Radio,
  ShieldAlert,
  Truck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import type { Language, MonitoringRegion, NavSectionId } from '../../types/disaster';
import type { DistrictMonitoringContext } from '../../modules/live-monitoring/types/monitoring';
import type {
  AssistanceRequest,
  DistributionRecord,
  ReliefRequestStatus,
  ReliefUrgency,
  ReliefUserSession,
  ResourceInventoryItem,
} from '../../types/relief';
import { RELIEF_VISUALS, URGENCY_META } from '../../data/reliefCatalog';
import { reliefApi } from '../../lib/reliefApi';
import { t } from '../../data/i18n';
import { DisasterImage } from '../ui/Primitives';

interface DistrictReliefDashboardProps {
  lang: Language;
  token: string | null;
  session: ReliefUserSession | null;
  regions: MonitoringRegion[];
  requests: AssistanceRequest[];
  inventory: ResourceInventoryItem[];
  distributions: DistributionRecord[];
  monitoringContext?: DistrictMonitoringContext | null;
  onDistrictFilterChange?: (districtId: string) => void;
  onRefreshState: () => Promise<void>;
  onNavigate: (nav: NavSectionId) => void;
  onOpenAuth: () => void;
}

export function DistrictReliefDashboard({
  lang,
  token,
  session,
  regions,
  requests,
  inventory,
  distributions,
  monitoringContext,
  onDistrictFilterChange,
  onRefreshState,
  onNavigate,
  onOpenAuth,
}: DistrictReliefDashboardProps) {
  const [districtFilter, setDistrictFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [officerNotes, setOfficerNotes] = useState('');
  const [verifiedUrgency, setVerifiedUrgency] = useState<ReliefUrgency>('HIGH');
  const [visitAssignee, setVisitAssignee] = useState('');
  const [approvedQtys, setApprovedQtys] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [districtReport, setDistrictReport] = useState<string | null>(null);
  const [generatingReport, setGeneratingReport] = useState(false);

  const isAuthorized = session && (session.role === 'district_officer' || session.role === 'super_admin');

  const accessibleDistricts = useMemo(() => {
    if (!session) return [];
    if (session.role === 'super_admin') return regions;
    return regions.filter((r) => session.assignedDistrictIds.includes(r.id));
  }, [session, regions]);

  const filteredRequests = useMemo(() => {
    return requests.filter((r) => {
      if (districtFilter !== 'all' && r.districtId !== districtFilter) return false;
      if (statusFilter === 'pending') {
        return ['Submitted', 'Under Review', 'Additional Information Required'].includes(r.status);
      }
      if (statusFilter === 'verified') {
        return ['Verified', 'Approved', 'Resource Allocated'].includes(r.status);
      }
      if (statusFilter === 'critical') {
        return (r.verifiedUrgency || r.urgency) === 'CRITICAL';
      }
      return true;
    });
  }, [requests, districtFilter, statusFilter]);

  const selectedReq = useMemo(
    () => filteredRequests.find((r) => r.id === selectedId) || filteredRequests[0] || null,
    [filteredRequests, selectedId]
  );

  const kpis = useMemo(() => {
    const scopedReqs = districtFilter === 'all' ? requests : requests.filter((r) => r.districtId === districtFilter);
    const scopedInv = districtFilter === 'all' ? inventory : inventory.filter((i) => i.districtId === districtFilter);
    const scopedDist = districtFilter === 'all' ? distributions : distributions.filter((d) => d.districtId === districtFilter);

    return {
      newRequests: scopedReqs.filter((r) => r.status === 'Submitted').length,
      pendingVerification: scopedReqs.filter((r) => ['Submitted', 'Under Review', 'Additional Information Required'].includes(r.status)).length,
      verifiedRequests: scopedReqs.filter((r) => !['Submitted', 'Under Review', 'Additional Information Required', 'Rejected'].includes(r.status)).length,
      criticalNeeds: scopedReqs.filter((r) => (r.verifiedUrgency || r.urgency) === 'CRITICAL' && r.fulfillmentState !== 'Fulfilled' && r.status !== 'Rejected').length,
      availableUnits: scopedInv.reduce((sum, i) => sum + i.availableQty, 0),
      pendingDeliveries: scopedDist.filter((d) => ['Prepared', 'Assigned', 'Dispatched', 'In Transit'].includes(d.status)).length,
    };
  }, [requests, inventory, distributions, districtFilter]);

  const handleSelectRequest = (req: AssistanceRequest) => {
    setSelectedId(req.id);
    setVerifiedUrgency(req.verifiedUrgency || req.urgency);
    setOfficerNotes(req.officerNotes || '');
    setReason('');
    const map: Record<string, number> = {};
    req.items.forEach((it) => {
      map[it.id] = it.approvedQty > 0 ? it.approvedQty : it.requestedQty;
    });
    setApprovedQtys(map);
    setFeedback(null);
    setErrorMsg(null);
  };

  const handleTransition = async (nextStatus: ReliefRequestStatus, flagDuplicate?: boolean) => {
    if (!token || !selectedReq) return;
    if (nextStatus === 'Rejected' && reason.trim().length < 4) {
      setErrorMsg(t(lang, 'Enter a clear rejection reason before rejecting.', 'প্রত্যাখ্যানের স্পষ্ট কারণ লিখুন।'));
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      await reliefApi.updateRequest(token, selectedReq.id, {
        nextStatus,
        reason: reason.trim() || `District officer marked request as ${nextStatus}`,
        notes: officerNotes,
        verifiedUrgency,
        approvedQuantities: approvedQtys,
        duplicateFlag: flagDuplicate,
        verificationVisitAssignedTo: visitAssignee.trim() || undefined,
      });
      setFeedback(t(lang, `Updated ${selectedReq.id} to ${nextStatus}. Audit log recorded.`, `${selectedReq.id} হালনাগাদ হয়েছে: ${nextStatus}।`));
      setReason('');
      await onRefreshState();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Verification action failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateDistrictReport = async () => {
    if (!token) return;
    setGeneratingReport(true);
    try {
      const targetDistrict = districtFilter !== 'all' ? districtFilter : accessibleDistricts[0]?.id || 'sunamganj';
      const res = await reliefApi.generateReportAI(token, { districtId: targetDistrict, language: lang });
      setDistrictReport(res.reportText);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Report generation failed.');
    } finally {
      setGeneratingReport(false);
    }
  };

  if (!isAuthorized) {
    return (
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-8 max-w-xl mx-auto text-center space-y-3">
        <Lock className="w-8 h-8 text-[#2563EB] mx-auto" />
        <h2 className="text-lg font-bold text-[#10243A]">
          {t(lang, 'District Relief Operations — Authorized Personnel Only', 'জেলা ত্রাণ কার্যক্রম — কেবল অনুমোদিত কর্মকর্তাদের জন্য')}
        </h2>
        <p className="text-xs text-[#475569]">
          {t(
            lang,
            'Sign in as a District Relief Officer (Sunamganj / Sylhet) or Super Admin to verify citizen requests, inspect private evidence, and manage district allocations.',
            'নাগরিক আবেদন যাচাই ও জেলা ত্রাণ পরিচালনার জন্য জেলা ত্রাণ কর্মকর্তা বা সুপার অ্যাডমিন হিসেবে লগইন করুন।'
          )}
        </p>
        <button
          type="button"
          onClick={onOpenAuth}
          className="px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg"
        >
          {t(lang, 'Sign In as District Officer', 'জেলা কর্মকর্তা হিসেবে লগইন করুন')}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Dedicated District Relief Operations Header */}
      <section className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-8 p-6 flex flex-col justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
                <span className="font-semibold text-[#0891B2]">
                  {session.role === 'super_admin'
                    ? t(lang, 'All 8 Districts (Admin Oversight)', 'সকল ৮টি জেলা (অ্যাডমিন)')
                    : `${t(lang, 'Assigned Districts', 'দায়িত্বপ্রাপ্ত জেলা')}: ${accessibleDistricts.map((d) => (lang === 'bn' ? d.nameBn : d.nameEn)).join(', ')}`}
                </span>
                <span>·</span>
                <span>{session.name}</span>
              </div>
              <h2 className="text-2xl font-bold tracking-tight text-[#10243A] mt-1.5">
                {t(lang, 'District Relief Operations', 'জেলা ত্রাণ কার্যক্রম')}
              </h2>
              <p className="text-sm text-[#475569] mt-1">
                {t(
                  lang,
                  'Verify citizen relief requests with human-in-the-loop review, enforce district stock integrity, and coordinate last-mile deliveries.',
                  'মানব-যাচাইকৃত প্রক্রিয়ায় নাগরিক আবেদন অনুমোদন, জেলা গুদাম ব্যবস্থাপনা এবং ত্রাণ বিতরণ সমন্বয় করুন।'
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#F1F5F9]">
              <select
                value={districtFilter}
                onChange={(e) => {
                  setDistrictFilter(e.target.value);
                  onDistrictFilterChange?.(e.target.value);
                }}
                aria-label="Filter assigned district"
                className="px-3 py-1.5 text-xs font-semibold bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg text-[#10243A]"
              >
                <option value="all">{t(lang, 'All Assigned Districts', 'সব দায়িত্বপ্রাপ্ত জেলা')}</option>
                {accessibleDistricts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {lang === 'bn' ? d.nameBn : d.nameEn}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => onNavigate('relief-allocation')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg"
              >
                <Package className="w-3.5 h-3.5" />
                {t(lang, 'Smart Allocation & Inventory', 'স্মার্ট বরাদ্দ ও মজুদ')}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('relief-distribution')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#10243A] bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#E2E8F0] rounded-lg"
              >
                <Truck className="w-3.5 h-3.5 text-[#0891B2]" />
                {t(lang, 'Manage Deliveries', 'বিতরণ পরিচালনা')}
              </button>
              <button
                type="button"
                disabled={generatingReport}
                onClick={handleGenerateDistrictReport}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#10243A] bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#E2E8F0] rounded-lg"
              >
                <FileText className="w-3.5 h-3.5 text-[#16A36A]" />
                {generatingReport ? t(lang, 'Generating...', 'তৈরি হচ্ছে...') : t(lang, 'Generate District Report', 'জেলা প্রতিবেদন')}
              </button>
            </div>
          </div>

          <div className="lg:col-span-4 relative min-h-[180px] lg:min-h-full">
            <DisasterImage
              src={RELIEF_VISUALS.districtCoordination.src}
              alt={RELIEF_VISUALS.districtCoordination.altEn}
              caption={RELIEF_VISUALS.districtCoordination.captionEn}
              hazard="flood"
              className="w-full h-full min-h-[180px] object-cover"
            />
          </div>
        </div>
      </section>

      {districtReport && (
        <div className="p-4 rounded-xl bg-white border border-[#BFDBFE] space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#1D4ED8]">
              {t(lang, 'Verified District Relief Brief', 'যাচাইকৃত জেলা ত্রাণ প্রতিবেদন')}
            </span>
            <button
              type="button"
              onClick={() => setDistrictReport(null)}
              className="text-xs text-[#64748B] hover:text-[#10243A]"
            >
              {t(lang, 'Close', 'বন্ধ')}
            </button>
          </div>
          <p className="text-xs text-[#334155] whitespace-pre-line leading-relaxed">{districtReport}</p>
        </div>
      )}

      {/* Optional Read-Only Supplementary Live Monitoring Context (Never Auto-Approves Relief) */}
      {monitoringContext && (
        <section
          aria-label="Supplementary live hazard context"
          className="bg-white border border-[#CBD5E1] rounded-xl p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#10243A]">
                <Radio className="w-4 h-4 text-[#0891B2]" />
                {t(lang, 'Live Hazard Context', 'লাইভ দুর্যোগ প্রেক্ষাপট')}: {monitoringContext.districtNameEn}
              </span>
              <span className="px-2 py-0.5 text-[11px] font-semibold rounded border border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]">
                {monitoringContext.liveMetrics.freshness}
              </span>
              {monitoringContext.activeWarnings.length > 0 && (
                <span className="px-2 py-0.5 text-[11px] font-semibold rounded border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]">
                  {monitoringContext.activeWarnings.length} {t(lang, 'Active Warning(s)', 'সক্রিয় সতর্কতা')}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => onNavigate('live-monitoring')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-[#1D4ED8] bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#BFDBFE] rounded-lg"
            >
              <Activity className="w-3.5 h-3.5" />
              {t(lang, 'Open Live Monitoring Center', 'লাইভ পর্যবেক্ষণ কেন্দ্র খুলুন')}
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg px-3 py-2">
              <p className="text-[11px] text-[#64748B]">{t(lang, 'Observed Temp', 'তাপমাত্রা')}</p>
              <p className="font-mono-num font-bold text-[#10243A] mt-0.5">
                {monitoringContext.liveMetrics.temperatureC != null
                  ? `${monitoringContext.liveMetrics.temperatureC.toFixed(1)} °C`
                  : '—'}
              </p>
            </div>
            <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg px-3 py-2">
              <p className="text-[11px] text-[#64748B]">{t(lang, '24h / 72h Rain', '২৪ঘ / ৭২ঘ বৃষ্টি')}</p>
              <p className="font-mono-num font-bold text-[#10243A] mt-0.5">
                {monitoringContext.liveMetrics.rainfall24hMm != null
                  ? `${monitoringContext.liveMetrics.rainfall24hMm.toFixed(1)} / ${(monitoringContext.liveMetrics.rainfall72hMm ?? 0).toFixed(1)} mm`
                  : '—'}
              </p>
            </div>
            <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg px-3 py-2">
              <p className="text-[11px] text-[#64748B]">{t(lang, 'Wind / Gust', 'বাতাস / ঝোড়ো')}</p>
              <p className="font-mono-num font-bold text-[#10243A] mt-0.5">
                {monitoringContext.liveMetrics.windSpeedKmh != null
                  ? `${monitoringContext.liveMetrics.windSpeedKmh.toFixed(0)} / ${(monitoringContext.liveMetrics.windGustKmh ?? 0).toFixed(0)} km/h`
                  : '—'}
              </p>
            </div>
            <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg px-3 py-2">
              <p className="text-[11px] text-[#64748B]">{t(lang, 'GloFAS Discharge (Model)', 'GloFAS নদী প্রবাহ (মডেল)')}</p>
              <p className="font-mono-num font-bold text-[#0891B2] mt-0.5">
                {monitoringContext.liveMetrics.riverDischargeM3s != null
                  ? `${monitoringContext.liveMetrics.riverDischargeM3s.toFixed(0)} m³/s`
                  : '—'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#475569]">
            <p>
              {lang === 'bn' ? monitoringContext.prioritizationNoteBn : monitoringContext.prioritizationNoteEn}
            </p>
            <span className="text-[#64748B] shrink-0">
              {t(
                lang,
                'Advisory context only — human officer review required for all relief actions',
                'কেবল সহায়ক প্রেক্ষাপট — প্রতিটি ত্রাণ সিদ্ধান্তে কর্মকর্তার অনুমোদন বাধ্যতামূলক'
              )}
            </span>
          </div>
        </section>
      )}

      {/* 6 Essential Overview Cards */}
      <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
        {[
          { label: t(lang, 'New Requests', 'নতুন আবেদন'), value: kpis.newRequests, tone: 'text-[#10243A]' },
          { label: t(lang, 'Pending Verification', 'যাচাই অপেক্ষমাণ'), value: kpis.pendingVerification, tone: 'text-[#B45309]' },
          { label: t(lang, 'Verified Requests', 'যাচাইকৃত আবেদন'), value: kpis.verifiedRequests, tone: 'text-[#2563EB]' },
          { label: t(lang, 'Critical Needs', 'অতি জরুরি চাহিদা'), value: kpis.criticalNeeds, tone: 'text-[#DC2626]' },
          { label: t(lang, 'Available Stock', 'মজুদ ইউনিট'), value: kpis.availableUnits, tone: 'text-[#16A36A]' },
          { label: t(lang, 'Pending Deliveries', 'চলমান বিতরণ'), value: kpis.pendingDeliveries, tone: 'text-[#0891B2]' },
        ].map((card) => (
          <div key={card.label} className="bg-white border border-[#E2E8F0] rounded-xl p-4">
            <p className="text-[11px] font-medium text-[#64748B] truncate">{card.label}</p>
            <p className={`text-2xl font-bold font-mono-num mt-1 ${card.tone}`}>{card.value}</p>
          </div>
        ))}
      </section>

      {feedback && (
        <div className="px-4 py-3 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-xs font-medium text-[#065F46]">
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="px-4 py-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs font-medium text-[#B91C1C]">
          {errorMsg}
        </div>
      )}

      {/* Main Split: Incoming Requests Queue + Verification Center */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Incoming Requests Queue */}
        <div className="xl:col-span-5 bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
          <div className="p-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#10243A]">
              {t(lang, 'Incoming Requests Queue', 'আগত আবেদন তালিকা')} ({filteredRequests.length})
            </h3>
            <div className="flex items-center gap-1 bg-[#F1F5F9] p-0.5 rounded-lg text-[11px]">
              {[
                { id: 'all', label: t(lang, 'All', 'সব') },
                { id: 'pending', label: t(lang, 'Pending', 'অপেক্ষমাণ') },
                { id: 'verified', label: t(lang, 'Verified', 'যাচাইকৃত') },
                { id: 'critical', label: t(lang, 'Critical', 'অতি জরুরি') },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={`px-2 py-1 rounded font-semibold ${
                    statusFilter === f.id ? 'bg-white text-[#10243A] shadow-xs' : 'text-[#64748B]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-[#F1F5F9] max-h-[640px] overflow-y-auto">
            {filteredRequests.length === 0 ? (
              <p className="p-6 text-xs text-[#64748B] text-center">
                {t(lang, 'No requests match the selected district/status filter.', 'নির্বাচিত ফিল্টারে কোনো আবেদন নেই।')}
              </p>
            ) : (
              filteredRequests.map((req) => {
                const effUrg = req.verifiedUrgency || req.urgency;
                const active = selectedReq?.id === req.id;
                return (
                  <button
                    key={req.id}
                    type="button"
                    onClick={() => handleSelectRequest(req)}
                    className={`w-full text-left p-4 transition-colors ${
                      active ? 'bg-[#EFF6FF]/75' : 'hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-mono-num font-bold text-[#10243A]">{req.id}</span>
                      <span className={`text-[11px] font-bold ${URGENCY_META[effUrg].textClass}`}>{effUrg}</span>
                    </div>
                    <p className="text-xs font-semibold text-[#10243A] mt-1">
                      {req.citizenName} · {t(lang, `Family of ${req.familySize}`, `${req.familySize} সদস্য`)}
                    </p>
                    <p className="text-[11px] text-[#64748B] mt-0.5">
                      {req.upazila}, {req.districtName} · {req.items.map((i) => i.itemName).slice(0, 2).join(', ')}
                    </p>
                    <div className="flex items-center justify-between gap-2 mt-2 text-[11px]">
                      <span className="font-semibold text-[#2563EB]">{req.status}</span>
                      <span className="text-[#94A3B8] font-mono-num">
                        {req.duplicateFlag ? '⚠ Duplicate Flag · ' : ''}
                        {new Date(req.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Officer Verification Interface */}
        <div className="xl:col-span-7 bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-5">
          {!selectedReq ? (
            <p className="text-xs text-[#64748B]">
              {t(lang, 'Select a request from the queue to review evidence and take verification actions.', 'যাচাই করতে বাম পাশ থেকে একটি আবেদন নির্বাচন করুন।')}
            </p>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-[#F1F5F9]">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
                    <span className="font-mono-num font-bold text-[#10243A]">{selectedReq.id}</span>
                    <span>·</span>
                    <span className="capitalize">{selectedReq.hazard}</span>
                    <span>·</span>
                    <span className="font-semibold text-[#2563EB]">{selectedReq.status}</span>
                  </div>
                  <h3 className="text-lg font-bold text-[#10243A] mt-1">{selectedReq.citizenName}</h3>
                  <p className="text-xs text-[#475569] mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-mono-num">Phone: {selectedReq.contactNumber}</span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
                      {selectedReq.unionWardVillage}, {selectedReq.upazila}, {selectedReq.districtName}
                    </span>
                  </p>
                </div>
                <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg px-3 py-2 text-left sm:text-right text-xs text-[#475569] shrink-0">
                  <div>
                    {t(lang, 'Family Size:', 'পরিবারের সদস্য:')}{' '}
                    <strong className="font-mono-num text-[#10243A]">{selectedReq.familySize}</strong>
                  </div>
                  <div className="text-[11px] text-[#64748B] mt-0.5 font-mono-num">
                    Infants: {selectedReq.vulnerableMembers.infants} · Elderly: {selectedReq.vulnerableMembers.elderly} · Med: {selectedReq.vulnerableMembers.disabledOrMedical}
                  </div>
                </div>
              </div>

              {/* Citizen Situation Description */}
              <div className="space-y-1">
                <p className="text-xs font-semibold text-[#334155]">
                  {t(lang, 'Applicant Situation Statement', 'আবেদনকারীর বিবরণ')}
                </p>
                <p className="text-sm text-[#10243A] bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg p-3 whitespace-pre-line">
                  {selectedReq.description}
                </p>
              </div>

              {/* AI-Generated Summary & Suggestion Box (Never Auto-Approves) */}
              <div className="p-3.5 rounded-lg bg-[#F8FAFC] border border-[#CBD5E1] space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-bold text-[#10243A]">
                    <Bot className="w-4 h-4 text-[#2563EB]" />
                    {t(lang, 'AI-Assisted Relief Needs Summary (Advisory Only)', 'এআই সহায়তা সারসংক্ষেপ (কেবল পরামর্শ)')}
                  </span>
                  <span className="text-[11px] font-semibold text-[#B45309]">
                    Suggested: {selectedReq.aiSuggestion.suggestedUrgency}
                  </span>
                </div>
                <p className="text-xs text-[#334155]">
                  {lang === 'bn' ? selectedReq.aiSuggestion.summaryBn : selectedReq.aiSuggestion.summaryEn}
                </p>
                {selectedReq.aiSuggestion.potentialDuplicateIds.length > 0 && (
                  <p className="text-xs font-semibold text-[#B91C1C]">
                    Potential duplicate matches detected: {selectedReq.aiSuggestion.potentialDuplicateIds.join(', ')} — human check required.
                  </p>
                )}
                <p className="text-[11px] text-[#64748B]">{selectedReq.aiSuggestion.disclaimer}</p>
              </div>

              {/* Private Photos (Officer/Admin Only) */}
              {selectedReq.photos.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[#334155] flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-[#16A36A]" />
                    {t(lang, 'Private Citizen Photos (Restricted Officer Review)', 'গোপন নাগরিক ছবি (কর্মকর্তা যাচাই)')}
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {selectedReq.photos.map((ph) => (
                      <div key={ph.id} className="border border-[#E2E8F0] rounded-lg overflow-hidden">
                        <img src={ph.dataUrl} alt={ph.caption} className="w-full h-24 object-cover" />
                        <p className="p-1.5 text-[11px] text-[#475569] truncate">{ph.caption}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Requested vs Approved Quantities */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#334155]">
                  {t(lang, 'Requested Assistance & Approved Quantities', 'আবেদিত ও অনুমোদিত পরিমাণ')}
                </p>
                <div className="border border-[#E2E8F0] rounded-lg overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0]">
                      <tr>
                        <th className="py-2 px-3">Item</th>
                        <th className="py-2 px-3 text-right">Requested</th>
                        <th className="py-2 px-3 text-right">Approved Qty</th>
                        <th className="py-2 px-3 text-right">Allocated</th>
                        <th className="py-2 px-3 text-right">Delivered</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F5F9]">
                      {selectedReq.items.map((it) => (
                        <tr key={it.id}>
                          <td className="py-2 px-3 font-medium text-[#10243A]">
                            {it.itemName} <span className="text-[#64748B]">({it.unit})</span>
                          </td>
                          <td className="py-2 px-3 text-right font-mono-num">{it.requestedQty}</td>
                          <td className="py-2 px-3 text-right">
                            <input
                              type="number"
                              min={0}
                              max={it.requestedQty * 2}
                              value={approvedQtys[it.id] ?? (it.approvedQty || it.requestedQty)}
                              onChange={(e) =>
                                setApprovedQtys((prev) => ({
                                  ...prev,
                                  [it.id]: Math.max(0, Number(e.target.value) || 0),
                                }))
                              }
                              aria-label={`Approved quantity for ${it.itemName}`}
                              className="w-16 px-2 py-1 text-xs font-mono-num text-right bg-white border border-[#E2E8F0] rounded"
                            />
                          </td>
                          <td className="py-2 px-3 text-right font-mono-num text-[#2563EB]">{it.allocatedQty}</td>
                          <td className="py-2 px-3 text-right font-mono-num text-[#16A36A]">{it.deliveredQty}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Officer Decision Controls */}
              <div className="space-y-3 pt-3 border-t border-[#F1F5F9]">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="block">
                    <span className="text-xs font-semibold text-[#334155]">
                      {t(lang, 'Verified Urgency', 'যাচাইকৃত অগ্রাধিকার')}
                    </span>
                    <select
                      value={verifiedUrgency}
                      onChange={(e) => setVerifiedUrgency(e.target.value as ReliefUrgency)}
                      className="mt-1 w-full px-3 py-1.5 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg"
                    >
                      <option value="CRITICAL">CRITICAL</option>
                      <option value="HIGH">HIGH</option>
                      <option value="MODERATE">MODERATE</option>
                      <option value="LOW">LOW</option>
                    </select>
                  </label>
                  <label className="block sm:col-span-2">
                    <span className="text-xs font-semibold text-[#334155]">
                      {t(lang, 'Decision Reason (Recorded in Audit Log)', 'সিদ্ধান্তের কারণ (অডিট লগে সংরক্ষিত হবে)')}
                    </span>
                    <input
                      type="text"
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder={t(lang, 'e.g. Verified with Union Parishad focal person', 'যেমন: ইউনিয়ন প্রতিনিধি কর্তৃক যাচাইকৃত')}
                      className="mt-1 w-full px-3 py-1.5 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-xs font-semibold text-[#334155]">
                      {t(lang, 'Verification Notes', 'কর্মকর্তার নোট')}
                    </span>
                    <input
                      type="text"
                      value={officerNotes}
                      onChange={(e) => setOfficerNotes(e.target.value)}
                      placeholder={t(lang, 'Supporting field notes...', 'মাঠ পর্যায়ের নোট...')}
                      className="mt-1 w-full px-3 py-1.5 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-semibold text-[#334155]">
                      {t(lang, 'Assign Field Verification Visit (Optional)', 'মাঠ পরিদর্শনকারী (ঐচ্ছিক)')}
                    </span>
                    <input
                      type="text"
                      value={visitAssignee}
                      onChange={(e) => setVisitAssignee(e.target.value)}
                      placeholder={t(lang, 'e.g. Union Volunteer Rafiq', 'যেমন: স্বেচ্ছাসেবক রফিক')}
                      className="mt-1 w-full px-3 py-1.5 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {selectedReq.status === 'Submitted' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleTransition('Under Review')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#10243A] bg-[#F1F5F9] hover:bg-[#E2E8F0] rounded-lg"
                    >
                      <UserCheck className="w-3.5 h-3.5 text-[#2563EB]" />
                      {t(lang, 'Start Review', 'পর্যালোচনা শুরু')}
                    </button>
                  )}
                  {['Submitted', 'Under Review', 'Additional Information Required'].includes(selectedReq.status) && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleTransition('Verified')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0891B2] hover:bg-[#0E7490] rounded-lg"
                    >
                      <ClipboardCheck className="w-3.5 h-3.5" />
                      {t(lang, 'Verify Application', 'যাচাই সম্পন্ন')}
                    </button>
                  )}
                  {['Under Review', 'Verified'].includes(selectedReq.status) && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleTransition('Approved', false)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#16A36A] hover:bg-[#15803D] rounded-lg"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {t(lang, 'Approve Assistance', 'সহায়তা অনুমোদন')}
                    </button>
                  )}
                  {['Submitted', 'Under Review', 'Verified', 'Approved'].includes(selectedReq.status) && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleTransition('Additional Information Required')}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#B45309] bg-[#FFFBEB] hover:bg-[#FEF3C7] border border-[#FDE68A] rounded-lg"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        {t(lang, 'Request More Info', 'আরও তথ্য চান')}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleTransition('Under Review', true)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#7C2D12] bg-[#FFF7ED] hover:bg-[#FFEDD5] border border-[#FED7AA] rounded-lg"
                      >
                        <ShieldAlert className="w-3.5 h-3.5" />
                        {t(lang, 'Flag Duplicate', 'ডুপ্লিকেট চিহ্নিত')}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleTransition('Rejected')}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#B91C1C] bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FECACA] rounded-lg"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        {t(lang, 'Reject', 'প্রত্যাখ্যান')}
                      </button>
                    </>
                  )}
                  {selectedReq.status === 'Approved' && (
                    <button
                      type="button"
                      onClick={() => onNavigate('relief-allocation')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg ml-auto"
                    >
                      <Package className="w-3.5 h-3.5" />
                      {t(lang, 'Proceed to Smart Allocation', 'বরাদ্দে যান')}
                    </button>
                  )}
                </div>
              </div>

              {/* Verification History Trail */}
              {selectedReq.verificationHistory.length > 0 && (
                <div className="pt-3 border-t border-[#F1F5F9] space-y-1.5">
                  <p className="text-xs font-semibold text-[#334155]">
                    {t(lang, 'Verification Audit History', 'যাচাইকরণ ইতিহাস')}
                  </p>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {selectedReq.verificationHistory.map((h) => (
                      <div key={h.id} className="text-[11px] flex justify-between gap-2 text-[#475569] py-1 border-b border-[#F8FAFC]">
                        <span>
                          <strong className="text-[#10243A]">{h.actorName}</strong>: {h.previousStatus} →{' '}
                          <strong className="text-[#2563EB]">{h.newStatus}</strong> ({h.reason})
                        </span>
                        <span className="font-mono-num text-[#94A3B8] shrink-0">
                          {new Date(h.timestamp).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
