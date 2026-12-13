import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  FileText,
  Lock,
  MapPin,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { Language, MonitoringRegion, ShelterFacility } from '../../types/disaster';
import type {
  AssistanceRequest,
  ReliefAnalyticsSummary,
  ReliefAuditLog,
  ReliefOrganization,
  ReliefUserSession,
} from '../../types/relief';
import type { MapClusterSummary } from '../../lib/reliefApi';
import { reliefApi } from '../../lib/reliefApi';
import { t } from '../../data/i18n';

interface ReliefOperationsMapViewProps {
  lang: Language;
  session: ReliefUserSession | null;
  clusters: MapClusterSummary[];
  requests: AssistanceRequest[];
  shelters: ShelterFacility[];
  onSelectDistrict?: (districtId: string) => void;
}

export function ReliefOperationsMapView({
  lang,
  session,
  clusters,
  requests,
  shelters,
}: ReliefOperationsMapViewProps) {
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [showClusters, setShowClusters] = useState(true);
  const [showWarehouses, setShowWarehouses] = useState(true);
  const [showShelters, setShowShelters] = useState(true);
  const [showExactAuthorized, setShowExactAuthorized] = useState(false);

  const canViewExact = session && (session.role === 'district_officer' || session.role === 'super_admin');

  useEffect(() => {
    if (!mapElRef.current || mapRef.current) return;
    const map = L.map(mapElRef.current, {
      center: [23.85, 90.35],
      zoom: 7,
      zoomControl: true,
    });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap contributors',
      maxZoom: 17,
    }).addTo(map);
    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    const filteredClusters = clusters.filter((c) => {
      if (categoryFilter === 'all') return true;
      return c.categoriesNeeded.includes(categoryFilter);
    });

    if (showClusters) {
      filteredClusters.forEach((c) => {
        const radius = Math.max(11, Math.min(28, 10 + c.totalRequests * 4 + c.criticalNeeds * 3));
        const color = c.criticalNeeds > 0 ? '#DC2626' : c.verifiedRequests > 0 ? '#2563EB' : '#64748B';
        const marker = L.circleMarker([c.lat, c.lng], {
          radius,
          color,
          fillColor: color,
          fillOpacity: 0.28,
          weight: 2,
        });
        marker.bindPopup(
          `<div style="font-family:Plus Jakarta Sans,sans-serif;font-size:12px;line-height:1.45;">
            <strong>${c.nameEn}</strong><br/>
            Requests: <b>${c.totalRequests}</b> (Verified: ${c.verifiedRequests})<br/>
            Critical Unmet Needs: <b style="color:#DC2626">${c.criticalNeeds}</b><br/>
            Active Deliveries: ${c.activeDeliveries} · Completed: ${c.completedDistributions}
          </div>`
        );
        marker.addTo(group);
      });
    }

    if (showWarehouses) {
      clusters
        .filter((c) => c.warehouseUnits > 0)
        .forEach((c) => {
          const wh = L.circleMarker([c.lat + 0.08, c.lng + 0.09], {
            radius: 7,
            color: '#16A36A',
            fillColor: '#16A36A',
            fillOpacity: 0.85,
            weight: 2,
          });
          wh.bindPopup(
            `<div style="font-family:Plus Jakarta Sans,sans-serif;font-size:12px;">
              <strong>Relief Warehouse · ${c.nameEn}</strong><br/>
              Available Stock Units: <b>${c.warehouseUnits}</b>
            </div>`
          );
          wh.addTo(group);
        });
    }

    if (showShelters) {
      shelters.forEach((sh) => {
        const m = L.circleMarker([sh.lat, sh.lng], {
          radius: 5,
          color: '#0891B2',
          fillColor: '#0891B2',
          fillOpacity: 0.8,
          weight: 1.5,
        });
        m.bindPopup(
          `<div style="font-family:Plus Jakarta Sans,sans-serif;font-size:12px;">
            <strong>${sh.nameEn}</strong><br/>
            Status: ${sh.status} · Capacity: ${sh.occupancy}/${sh.capacity}
          </div>`
        );
        m.addTo(group);
      });
    }

    if (canViewExact && showExactAuthorized) {
      requests
        .filter((r) => !r.exactLocationRedacted && r.status !== 'Rejected')
        .forEach((r) => {
          const pin = L.circleMarker([r.lat, r.lng], {
            radius: 6,
            color: '#7C2D12',
            fillColor: '#EA580C',
            fillOpacity: 0.9,
            weight: 2,
          });
          pin.bindPopup(
            `<div style="font-family:Plus Jakarta Sans,sans-serif;font-size:12px;">
              <strong>${r.id} (Authorized Officer View)</strong><br/>
              ${r.upazila} · Family of ${r.familySize}<br/>
              Status: ${r.status} (${r.verifiedUrgency || r.urgency})
            </div>`
          );
          pin.addTo(group);
        });
    }
  }, [clusters, shelters, requests, categoryFilter, showClusters, showWarehouses, showShelters, canViewExact, showExactAuthorized]);

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        <div className="p-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#10243A]">
              {t(lang, 'Relief Operations & Needs Map', 'ত্রাণ কার্যক্রম ও চাহিদা মানচিত্র')}
            </h2>
            <p className="text-xs text-[#64748B]">
              {t(
                lang,
                'Aggregated district demand clusters protect beneficiary privacy. Exact pins are restricted to authorized officers.',
                'গোপনীয়তা রক্ষার্থে জেলা-ভিত্তিক সমষ্টিগত চাহিদা দেখানো হয়েছে। সঠিক অবস্থান কেবল অনুমোদিত কর্মকর্তাদের জন্য।'
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter needs category"
              className="px-2.5 py-1.5 text-xs font-semibold bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg"
            >
              <option value="all">{t(lang, 'All Needs', 'সব চাহিদা')}</option>
              <option value="food_nutrition">{t(lang, 'Food', 'খাদ্য')}</option>
              <option value="drinking_water">{t(lang, 'Drinking Water', 'পানি')}</option>
              <option value="medical">{t(lang, 'Medical', 'চিকিৎসা')}</option>
              <option value="shelter_clothing">{t(lang, 'Shelter', 'আশ্রয়')}</option>
              <option value="rescue_emergency">{t(lang, 'Rescue', 'উদ্ধার')}</option>
            </select>
            <button
              type="button"
              onClick={() => setShowClusters((v) => !v)}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border ${
                showClusters ? 'bg-[#10243A] text-white border-[#10243A]' : 'bg-white text-[#475569] border-[#E2E8F0]'
              }`}
            >
              Demand Clusters
            </button>
            <button
              type="button"
              onClick={() => setShowWarehouses((v) => !v)}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border ${
                showWarehouses ? 'bg-[#16A36A] text-white border-[#16A36A]' : 'bg-white text-[#475569] border-[#E2E8F0]'
              }`}
            >
              Warehouses
            </button>
            <button
              type="button"
              onClick={() => setShowShelters((v) => !v)}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border ${
                showShelters ? 'bg-[#0891B2] text-white border-[#0891B2]' : 'bg-white text-[#475569] border-[#E2E8F0]'
              }`}
            >
              Shelters
            </button>
            {canViewExact && (
              <button
                type="button"
                onClick={() => setShowExactAuthorized((v) => !v)}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border ${
                  showExactAuthorized
                    ? 'bg-[#EA580C] text-white border-[#EA580C]'
                    : 'bg-[#FFF7ED] text-[#9A3412] border-[#FED7AA]'
                }`}
              >
                Authorized Pins
              </button>
            )}
          </div>
        </div>

        <div ref={mapElRef} className="w-full h-[500px] z-0" />

        <div className="px-4 py-2.5 bg-[#F8FAFC] border-t border-[#E2E8F0] flex flex-wrap items-center gap-4 text-[11px] text-[#475569]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#DC2626]" /> Critical Demand Cluster
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#2563EB]" /> Verified Needs Cluster
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#16A36A]" /> Relief Warehouse
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#0891B2]" /> Shelter Facility
          </span>
        </div>
      </div>
    </div>
  );
}

interface ReliefAdminAnalyticsViewProps {
  lang: Language;
  token: string | null;
  session: ReliefUserSession | null;
  regions: MonitoringRegion[];
  analytics: ReliefAnalyticsSummary | null;
  organizations: ReliefOrganization[];
  requests: AssistanceRequest[];
  auditLogs: ReliefAuditLog[];
  usersSummary?: Array<{
    id: string;
    name: string;
    email: string;
    role: string;
    assignedDistrictIds: string[];
    organizationName?: string;
  }>;
  onRefreshState: () => Promise<void>;
  onOpenAuth: () => void;
}

export function ReliefAdminAnalyticsView({
  lang,
  token,
  session,
  analytics,
  organizations,
  requests,
  auditLogs,
  usersSummary,
  onRefreshState,
  onOpenAuth,
}: ReliefAdminAnalyticsViewProps) {
  const [drillDistrict, setDrillDistrict] = useState<string>('all');
  const [reportText, setReportText] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);

  const isAdminOrOfficer = session && (session.role === 'super_admin' || session.role === 'district_officer');

  const funnelStages = useMemo(() => {
    const scoped = drillDistrict === 'all' ? requests : requests.filter((r) => r.districtId === drillDistrict);
    return [
      { label: 'Submitted', count: scoped.length },
      { label: 'Verified', count: scoped.filter((r) => !['Submitted', 'Under Review', 'Additional Information Required', 'Rejected'].includes(r.status)).length },
      { label: 'Approved', count: scoped.filter((r) => ['Approved', 'Resource Allocated', 'Distribution Assigned', 'Out for Delivery', 'Delivered', 'Beneficiary Confirmed', 'Closed'].includes(r.status)).length },
      { label: 'Allocated', count: scoped.filter((r) => ['Resource Allocated', 'Distribution Assigned', 'Out for Delivery', 'Delivered', 'Beneficiary Confirmed', 'Closed'].includes(r.status)).length },
      { label: 'Dispatched', count: scoped.filter((r) => ['Distribution Assigned', 'Out for Delivery', 'Delivered', 'Beneficiary Confirmed', 'Closed'].includes(r.status)).length },
      { label: 'Delivered', count: scoped.filter((r) => ['Delivered', 'Beneficiary Confirmed', 'Closed'].includes(r.status)).length },
      { label: 'Confirmed', count: scoped.filter((r) => r.status === 'Beneficiary Confirmed' || r.status === 'Closed').length },
    ];
  }, [requests, drillDistrict]);

  const handleGenerateReport = async () => {
    if (!token) return;
    setGenerating(true);
    try {
      const res = await reliefApi.generateReportAI(token, {
        districtId: drillDistrict,
        language: lang,
      });
      setReportText(`${res.reportText}\n\n[Source: ${res.source} · ${new Date(res.generatedAt).toLocaleString()}]`);
    } finally {
      setGenerating(false);
    }
  };

  const handleToggleOrgVerify = async (orgId: string) => {
    if (!token || session?.role !== 'super_admin') return;
    await reliefApi.toggleVerifyOrg(token, orgId);
    await onRefreshState();
  };

  if (!isAdminOrOfficer || !analytics) {
    return (
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-8 max-w-xl mx-auto text-center space-y-3">
        <Lock className="w-8 h-8 text-[#DC2626] mx-auto" />
        <h2 className="text-lg font-bold text-[#10243A]">
          {t(lang, 'National Relief Analytics & Audit — Super Admin Access', 'জাতীয় ত্রাণ বিশ্লেষণ ও অডিট — সুপার অ্যাডমিন')}
        </h2>
        <p className="text-xs text-[#475569]">
          {t(
            lang,
            'Sign in as Super Admin to monitor all districts, audit logs, suspicious/duplicate activity, and verify NGO organizations.',
            'সারা দেশের জেলা তুলনা, অডিট লগ এবং সংস্থা যাচাই করতে সুপার অ্যাডমিন হিসেবে লগইন করুন।'
          )}
        </p>
        <button type="button" onClick={onOpenAuth} className="px-4 py-2 text-sm font-semibold text-white bg-[#10243A] rounded-lg">
          {t(lang, 'Sign In as Super Admin', 'সুপার অ্যাডমিন লগইন')}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#DC2626]">
            {session.role === 'super_admin'
              ? t(lang, 'Super Admin · Nationwide Humanitarian Oversight', 'সুপার অ্যাডমিন · জাতীয় পর্যবেক্ষণ')
              : t(lang, 'District Oversight Analytics', 'জেলা ত্রাণ বিশ্লেষণ')}
          </p>
          <h2 className="text-2xl font-bold tracking-tight text-[#10243A] mt-1">
            {t(lang, 'National Relief Analytics, Transparency & Audit', 'জাতীয় ত্রাণ বিশ্লেষণ, স্বচ্ছতা ও অডিট')}
          </h2>
          <p className="text-xs text-[#64748B] mt-1">
            {t(
              lang,
              'Every metric below is calculated strictly from verified database records — no estimated or fabricated delivery figures.',
              'নিচের প্রতিটি পরিসংখ্যান কেবল যাচাইকৃত ডাটাবেস রেকর্ড থেকে সরাসরি গণনা করা হয়েছে।'
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={drillDistrict}
            onChange={(e) => setDrillDistrict(e.target.value)}
            aria-label="Drill down into district"
            className="px-3 py-2 text-xs font-semibold bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg"
          >
            <option value="all">{t(lang, 'All Districts (National)', 'সকল জেলা (জাতীয়)')}</option>
            {analytics.byDistrict.map((d) => (
              <option key={d.districtId} value={d.districtId}>
                {lang === 'bn' ? d.districtNameBn : d.districtNameEn}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={generating}
            onClick={handleGenerateReport}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg"
          >
            <FileText className="w-3.5 h-3.5" />
            {generating ? t(lang, 'Generating...', 'তৈরি হচ্ছে...') : t(lang, 'Generate AI Executive Report', 'প্রতিবেদন তৈরি করুন')}
          </button>
        </div>
      </div>

      {reportText && (
        <div className="bg-white border border-[#BFDBFE] rounded-xl p-5 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#1D4ED8]">Generated Verified Relief Summary</span>
            <button type="button" onClick={() => setReportText(null)} className="text-xs text-[#64748B]">
              Dismiss
            </button>
          </div>
          <p className="text-xs text-[#10243A] whitespace-pre-line leading-relaxed">{reportText}</p>
        </div>
      )}

      {/* National Overview KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Total Requests', value: analytics.totalRequests, sub: `${analytics.pendingVerification} pending review`, tone: 'text-[#10243A]' },
          { label: 'Verified & Approved', value: analytics.verifiedRequests, sub: `Avg verify: ${analytics.avgVerificationHours ?? '—'}h`, tone: 'text-[#2563EB]' },
          { label: 'Critical Active Needs', value: analytics.criticalActiveNeeds, sub: `${analytics.districtsNeedingAttention} districts needing attention`, tone: 'text-[#DC2626]' },
          { label: 'Completed Deliveries', value: analytics.completedDeliveries, sub: `${analytics.confirmedDeliveries} confirmed · ${analytics.deliverySuccessRatePct}% success`, tone: 'text-[#16A36A]' },
          { label: 'Available Stock Units', value: analytics.totalAvailableInventoryUnits, sub: `${analytics.activeDistributions} active dispatches`, tone: 'text-[#0891B2]' },
          { label: 'Food Delivered (Verified)', value: analytics.foodDelivered, sub: 'Confirmed handout records', tone: 'text-[#10243A]' },
          { label: 'Water Delivered (Verified)', value: analytics.waterDelivered, sub: 'Confirmed handout records', tone: 'text-[#10243A]' },
          { label: 'Duplicate / Flagged Review', value: analytics.suspiciousOrDuplicateCount, sub: `${analytics.failedDeliveries} failed deliveries`, tone: 'text-[#B45309]' },
        ].map((k) => (
          <div key={k.label} className="bg-white border border-[#E2E8F0] rounded-xl p-4">
            <p className="text-xs text-[#64748B]">{k.label}</p>
            <p className={`text-2xl font-bold font-mono-num mt-1 ${k.tone}`}>{k.value}</p>
            <p className="text-[11px] text-[#64748B] mt-1">{k.sub}</p>
          </div>
        ))}
      </div>

      {/* Operational Transparency Timeline Funnel */}
      <section className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3">
        <h3 className="text-sm font-bold text-[#10243A]">
          {t(lang, 'End-to-End Operational Transparency Funnel', 'আবেদন থেকে প্রাপ্তি নিশ্চিতকরণ পর্যন্ত স্বচ্ছতা ধাপ')}
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          {funnelStages.map((st, idx) => (
            <div key={st.label} className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg p-3">
              <div className="text-[11px] text-[#64748B]">0{idx + 1}. {st.label}</div>
              <div className="text-xl font-bold font-mono-num text-[#10243A] mt-1">{st.count}</div>
            </div>
          ))}
        </div>
      </section>

      {/* District Comparison Table + Chart */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-7 bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
          <div className="p-4 border-b border-[#E2E8F0]">
            <h3 className="text-sm font-bold text-[#10243A]">
              {t(lang, 'District Performance & Unmet Demand', 'জেলা-ভিত্তিক চাহিদা ও বিতরণ অগ্রগতি')}
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0]">
                <tr>
                  <th className="py-2.5 px-3">District</th>
                  <th className="py-2.5 px-3 text-right">Verified</th>
                  <th className="py-2.5 px-3 text-right">Critical</th>
                  <th className="py-2.5 px-3 text-right">Unfulfilled</th>
                  <th className="py-2.5 px-3 text-right">Stock</th>
                  <th className="py-2.5 px-3 text-right">Delivered</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {analytics.byDistrict.map((d) => (
                  <tr
                    key={d.districtId}
                    onClick={() => setDrillDistrict(d.districtId)}
                    className={`cursor-pointer hover:bg-[#F8FAFC] ${
                      drillDistrict === d.districtId ? 'bg-[#EFF6FF]/60' : ''
                    }`}
                  >
                    <td className="py-2.5 px-3 font-semibold text-[#10243A] flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#2563EB]" />
                      {lang === 'bn' ? d.districtNameBn : d.districtNameEn}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num">{d.verifiedOrApproved}</td>
                    <td className={`py-2.5 px-3 text-right font-mono-num font-bold ${d.criticalNeeds > 0 ? 'text-[#DC2626]' : 'text-[#94A3B8]'}`}>
                      {d.criticalNeeds}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-[#B45309]">{d.unfulfilledRequests}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-[#16A36A]">{d.availableUnits}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-[#2563EB]">{d.completedDeliveries}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="xl:col-span-5 bg-white border border-[#E2E8F0] rounded-xl p-5 flex flex-col">
          <h3 className="text-sm font-bold text-[#10243A] mb-3">
            {t(lang, 'District Requests vs Verified Deliveries', 'জেলা-ভিত্তিক আবেদন বনাম সম্পন্ন বিতরণ')}
          </h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.byDistrict.filter((d) => d.totalRequests > 0 || d.availableUnits > 0)}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="districtId" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip />
                <Bar dataKey="totalRequests" name="Requests" fill="#2563EB" radius={[4, 4, 0, 0]} />
                <Bar dataKey="completedDeliveries" name="Deliveries" fill="#16A36A" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* NGO Organizations & Users Management + Immutable Audit Log */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-6 bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-bold text-[#10243A] flex items-center gap-1.5">
            <Building2 className="w-4 h-4 text-[#16A36A]" />
            {t(lang, 'Verified Relief Organizations & Partner Contributions', 'এনজিও ও অংশীদার সংস্থা ব্যবস্থাপনা')}
          </h3>
          <div className="divide-y divide-[#F1F5F9]">
            {organizations.map((org) => {
              const stat = analytics.byOrganization.find((o) => o.organizationId === org.id);
              return (
                <div key={org.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-semibold text-[#10243A]">{org.name}</div>
                    <div className="text-[11px] text-[#64748B]">
                      {org.type} · Offers: {stat?.offersCount ?? 0} · Verified Deliveries: {stat?.verifiedDeliveries ?? 0} ({stat?.totalUnitsDelivered ?? 0} units)
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`font-semibold text-[11px] ${org.verified ? 'text-[#16A36A]' : 'text-[#B45309]'}`}>
                      {org.verified ? 'Verified' : 'Unverified'}
                    </span>
                    {session.role === 'super_admin' && (
                      <button
                        type="button"
                        onClick={() => handleToggleOrgVerify(org.id)}
                        className="px-2.5 py-1 text-[11px] font-semibold border border-[#E2E8F0] rounded-lg hover:bg-[#F8FAFC]"
                      >
                        {org.verified ? 'Revoke' : 'Verify'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {usersSummary && usersSummary.length > 0 && (
            <div className="pt-3 border-t border-[#F1F5F9] space-y-2">
              <h4 className="text-xs font-bold text-[#10243A] flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[#2563EB]" />
                Registered Portal Accounts ({usersSummary.length})
              </h4>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {usersSummary.map((u) => (
                  <div key={u.id} className="text-[11px] flex justify-between gap-2 py-1 border-b border-[#F8FAFC]">
                    <span className="font-medium text-[#10243A]">{u.name} <span className="text-[#64748B]">({u.email})</span></span>
                    <span className="font-mono-num text-[#2563EB]">{u.role}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Immutable Audit Trail */}
        <div className="xl:col-span-6 bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#10243A] flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#2563EB]" />
              {t(lang, 'Traceable Operational Audit Log', 'অডিট ও কার্যক্রম লগ')} ({auditLogs.length})
            </h3>
            {analytics.suspiciousOrDuplicateCount > 0 && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#B45309]">
                <AlertTriangle className="w-3.5 h-3.5" />
                {analytics.suspiciousOrDuplicateCount} duplicate flags
              </span>
            )}
          </div>
          <div className="divide-y divide-[#F1F5F9] max-h-[380px] overflow-y-auto">
            {auditLogs.slice(0, 20).map((log) => (
              <div key={log.id} className="py-2.5 text-xs space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-num font-bold text-[#10243A] text-[11px]">{log.action}</span>
                  <span className="text-[10px] font-mono-num text-[#94A3B8]">
                    {new Date(log.timestamp).toLocaleString()}
                  </span>
                </div>
                <p className="text-[11px] text-[#475569]">{log.details}</p>
                <p className="text-[10px] text-[#64748B]">
                  Actor: {log.actorName} ({log.actorRole}) · Entity: <span className="font-mono-num">{log.entityId}</span>
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
