import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Lock,
  Package,
  Plus,
  Truck,
} from 'lucide-react';
import type { Language, MonitoringRegion, NavSectionId } from '../../types/disaster';
import type {
  AllocationRecommendation,
  AssistanceRequest,
  ReliefUserSession,
  ResourceAllocation,
  ResourceInventoryItem,
} from '../../types/relief';
import { ALL_CATALOG_ITEMS, RELIEF_VISUALS, URGENCY_META } from '../../data/reliefCatalog';
import { computeSupplyDemandGap } from '../../lib/reliefEngine';
import { reliefApi } from '../../lib/reliefApi';
import { t } from '../../data/i18n';
import { DisasterImage } from '../ui/Primitives';

interface AllocationInventoryViewProps {
  lang: Language;
  token: string | null;
  session: ReliefUserSession | null;
  regions: MonitoringRegion[];
  requests: AssistanceRequest[];
  inventory: ResourceInventoryItem[];
  allocations: ResourceAllocation[];
  recommendations: AllocationRecommendation[];
  onRefreshState: () => Promise<void>;
  onNavigate: (nav: NavSectionId) => void;
  onOpenAuth: () => void;
}

export function AllocationInventoryView({
  lang,
  token,
  session,
  regions,
  requests,
  inventory,
  allocations,
  recommendations,
  onRefreshState,
  onNavigate,
  onOpenAuth,
}: AllocationInventoryViewProps) {
  const [districtFilter, setDistrictFilter] = useState<string>('all');
  const [showAddStock, setShowAddStock] = useState(false);
  const [stockDistrict, setStockDistrict] = useState(session?.assignedDistrictIds[0] || 'sunamganj');
  const [stockWarehouse, setStockWarehouse] = useState('Sunamganj District DDM Central Store');
  const [stockItemCode, setStockItemCode] = useState('food_package');
  const [stockQty, setStockQty] = useState(100);
  const [responderByAlloc, setResponderByAlloc] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isAuthorized = session && (session.role === 'district_officer' || session.role === 'super_admin');

  const supplyDemandRows = useMemo(
    () => computeSupplyDemandGap(requests, inventory, districtFilter === 'all' ? undefined : districtFilter),
    [requests, inventory, districtFilter]
  );

  const filteredRecommendations = useMemo(
    () =>
      districtFilter === 'all'
        ? recommendations
        : recommendations.filter((r) => r.districtId === districtFilter),
    [recommendations, districtFilter]
  );

  const filteredInventory = useMemo(
    () =>
      districtFilter === 'all'
        ? inventory
        : inventory.filter((i) => i.districtId === districtFilter),
    [inventory, districtFilter]
  );

  const unassignedAllocations = useMemo(
    () => allocations.filter((a) => !a.distributionId && (districtFilter === 'all' || a.districtId === districtFilter)),
    [allocations, districtFilter]
  );

  const handleAddStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setBusyId('add-stock');
    setErrorMsg(null);
    setFeedback(null);
    try {
      await reliefApi.addInventory(token, {
        districtId: stockDistrict,
        warehouseLocation: stockWarehouse,
        itemCode: stockItemCode,
        quantity: stockQty,
      });
      setShowAddStock(false);
      setFeedback(t(lang, 'Warehouse stock recorded and available for smart allocation.', 'গুদামের মজুদ সফলভাবে যুক্ত হয়েছে।'));
      await onRefreshState();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to add inventory.');
    } finally {
      setBusyId(null);
    }
  };

  const handleApproveRecommendation = async (rec: AllocationRecommendation) => {
    if (!token || rec.lines.length === 0) return;
    setBusyId(rec.requestId);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await reliefApi.commitAllocation(token, {
        requestId: rec.requestId,
        lines: rec.lines.map((l) => ({
          requestItemId: l.requestItemId,
          inventoryItemId: l.inventoryItemId,
          quantity: l.recommendedQty,
        })),
        reason: `Officer approved smart allocation (${rec.rationale})`,
      });
      setFeedback(
        t(
          lang,
          `Allocation ${res.allocation.id} approved and inventory reserved safely (${res.allocation.isPartial ? 'Partial fulfillment' : 'Full fulfillment'}).`,
          `বরাদ্দ ${res.allocation.id} অনুমোদিত হয়েছে এবং মজুদ সংরক্ষিত হয়েছে।`
        )
      );
      await onRefreshState();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Allocation failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateDistribution = async (alloc: ResourceAllocation) => {
    if (!token) return;
    setBusyId(alloc.id);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const teamName = responderByAlloc[alloc.id]?.trim() || 'Sunamganj Rapid Boat Relief Team';
      const res = await reliefApi.createDistribution(token, {
        allocationId: alloc.id,
        assignedResponderName: teamName,
        expectedDeliveryHours: 6,
      });
      setFeedback(
        t(
          lang,
          `Distribution ${res.distribution.id} assigned to ${teamName}. Track it in Distribution Tracking.`,
          `বিতরণ ${res.distribution.id} দল ${teamName}-কে নির্ধারণ করা হয়েছে।`
        )
      );
      await onRefreshState();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Distribution assignment failed.');
    } finally {
      setBusyId(null);
    }
  };

  if (!isAuthorized) {
    return (
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-8 max-w-xl mx-auto text-center space-y-3">
        <Lock className="w-8 h-8 text-[#2563EB] mx-auto" />
        <h2 className="text-lg font-bold text-[#10243A]">
          {t(lang, 'Inventory & Smart Resource Allocation — Officers Only', 'মজুদ ও স্মার্ট বরাদ্দ — কেবল কর্মকর্তাদের জন্য')}
        </h2>
        <p className="text-xs text-[#475569]">
          {t(
            lang,
            'Sign in as a District Relief Officer or Super Admin to manage warehouses, inspect supply shortages, and approve human-verified allocations.',
            'গুদাম মজুদ ও স্মার্ট ত্রাণ বরাদ্দ অনুমোদনের জন্য জেলা কর্মকর্তা বা সুপার অ্যাডমিন হিসেবে লগইন করুন।'
          )}
        </p>
        <button
          type="button"
          onClick={onOpenAuth}
          className="px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] rounded-lg"
        >
          {t(lang, 'Sign In to Relief Portal', 'লগইন করুন')}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-8 p-6 flex flex-col justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-[#2563EB]">
                {t(lang, 'Smart Resource Matching · Transactional Stock Integrity', 'স্মার্ট সম্পদ সমন্বয় · নিরাপদ মজুদ নিয়ন্ত্রণ')}
              </p>
              <h2 className="text-2xl font-bold tracking-tight text-[#10243A] mt-1">
                {t(lang, 'Resource Inventory & Smart Allocation', 'ত্রাণ মজুদ ও স্মার্ট বরাদ্দ')}
              </h2>
              <p className="text-sm text-[#475569] mt-1">
                {t(
                  lang,
                  'Match verified citizen needs against district warehouses and NGO offers. Prevents negative stock, duplicate allocation, and tracks partial fulfillment transparently.',
                  'যাচাইকৃত নাগরিক চাহিদার সাথে জেলা গুদাম ও এনজিও মজুদের সমন্বয় করুন। অতিরিক্ত বরাদ্দ ও ঘাটতি স্পষ্টভাবে চিহ্নিত হয়।'
                )}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#F1F5F9]">
              <select
                value={districtFilter}
                onChange={(e) => setDistrictFilter(e.target.value)}
                aria-label="Filter district inventory"
                className="px-3 py-1.5 text-xs font-semibold bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg"
              >
                <option value="all">{t(lang, 'All Accessible Districts', 'সকল প্রাপ্য জেলা')}</option>
                {regions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {lang === 'bn' ? r.nameBn : r.nameEn}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setShowAddStock((s) => !s)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                {t(lang, 'Add Warehouse Stock', 'গুদামে মজুদ যোগ করুন')}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('relief-distribution')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#10243A] bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg hover:bg-[#F1F5F9]"
              >
                <Truck className="w-3.5 h-3.5 text-[#0891B2]" />
                {t(lang, 'Open Distribution Tracking', 'বিতরণ ট্র্যাকিং')}
              </button>
            </div>
          </div>
          <div className="lg:col-span-4 relative min-h-[180px] lg:min-h-full">
            <DisasterImage
              src={RELIEF_VISUALS.warehousePacking.src}
              alt={RELIEF_VISUALS.warehousePacking.altEn}
              caption={RELIEF_VISUALS.warehousePacking.captionEn}
              hazard="flood"
              className="w-full h-full min-h-[180px] object-cover"
            />
          </div>
        </div>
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

      {/* Add Stock Form */}
      {showAddStock && (
        <form onSubmit={handleAddStock} className="bg-white border border-[#BFDBFE] rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#10243A]">
            {t(lang, 'Record District Warehouse Stock Intake', 'জেলা গুদামে নতুন মজুদ নিবন্ধন')}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">District</span>
              <select
                value={stockDistrict}
                onChange={(e) => setStockDistrict(e.target.value)}
                className="mt-1 w-full px-3 py-1.5 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg"
              >
                {regions
                  .filter((r) => session.role === 'super_admin' || session.assignedDistrictIds.includes(r.id))
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.nameEn}
                    </option>
                  ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Warehouse / Hub Location</span>
              <input
                type="text"
                required
                value={stockWarehouse}
                onChange={(e) => setStockWarehouse(e.target.value)}
                className="mt-1 w-full px-3 py-1.5 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Relief Item</span>
              <select
                value={stockItemCode}
                onChange={(e) => setStockItemCode(e.target.value)}
                className="mt-1 w-full px-3 py-1.5 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg"
              >
                {ALL_CATALOG_ITEMS.map((c) => (
                  <option key={c.itemCode} value={c.itemCode}>
                    {c.nameEn} ({c.defaultUnit})
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Quantity</span>
              <input
                type="number"
                min={1}
                max={50000}
                required
                value={stockQty}
                onChange={(e) => setStockQty(Math.max(1, Number(e.target.value) || 1))}
                className="mt-1 w-full px-3 py-1.5 text-xs font-mono-num bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg"
              />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddStock(false)}
              className="px-3 py-1.5 text-xs text-[#64748B]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busyId === 'add-stock'}
              className="px-4 py-1.5 text-xs font-semibold text-white bg-[#2563EB] rounded-lg"
            >
              Save Stock
            </button>
          </div>
        </form>
      )}

      {/* 1. AI-Recommended Smart Allocations (Human Approval Required) */}
      <section className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#F1F5F9]">
          <div>
            <h3 className="text-base font-bold text-[#10243A] flex items-center gap-2">
              <Bot className="w-4 h-4 text-[#2563EB]" />
              {t(lang, 'Smart Allocation Recommendations (Requires Human Officer Approval)', 'স্মার্ট বরাদ্দ প্রস্তাবনা (কর্মকর্তার অনুমোদন আবশ্যক)')}
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              {t(
                lang,
                'Ranked transparently by verified urgency, waiting time, household size, vulnerability (infants/elderly/medical), and local district stock.',
                'যাচাইকৃত অগ্রাধিকার, অপেক্ষার সময়, পরিবার সংখ্যা, ঝুঁকিপূর্ণ সদস্য ও স্থানীয় মজুদের ভিত্তিতে সাজানো।'
              )}
            </p>
          </div>
        </div>

        {filteredRecommendations.length === 0 ? (
          <p className="text-xs text-[#64748B] py-4">
            {t(
              lang,
              'All verified/approved requests in the selected district currently have allocations assigned.',
              'নির্বাচিত জেলায় সকল অনুমোদিত আবেদনের বরাদ্দ সম্পন্ন হয়েছে।'
            )}
          </p>
        ) : (
          <div className="space-y-3">
            {filteredRecommendations.map((rec) => (
              <div key={rec.requestId} className="border border-[#E2E8F0] rounded-lg p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono-num font-bold text-[#10243A]">{rec.requestId}</span>
                      <span>·</span>
                      <span className={`font-bold ${URGENCY_META[rec.urgency].textClass}`}>{rec.urgency}</span>
                      <span>·</span>
                      <span className="text-[#475569]">Priority Score: <strong className="font-mono-num">{rec.priorityScore}</strong></span>
                      {rec.unmetItems.length > 0 && (
                        <>
                          <span>·</span>
                          <span className="text-[#B45309] font-semibold">Partial Match (Shortage Detected)</span>
                        </>
                      )}
                    </div>
                    <p className="text-xs text-[#64748B] mt-1">{rec.rationale}</p>
                  </div>
                  <button
                    type="button"
                    disabled={rec.lines.length === 0 || busyId === rec.requestId}
                    onClick={() => handleApproveRecommendation(rec)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#16A36A] hover:bg-[#15803D] rounded-lg disabled:opacity-50 whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {busyId === rec.requestId
                      ? t(lang, 'Reserving...', 'সংরক্ষণ হচ্ছে...')
                      : rec.unmetItems.length > 0
                        ? t(lang, 'Approve Partial Allocation', 'আংশিক বরাদ্দ অনুমোদন')
                        : t(lang, 'Approve & Reserve Stock', 'অনুমোদন ও মজুদ সংরক্ষণ')}
                  </button>
                </div>

                {rec.lines.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                    {rec.lines.map((line, i) => (
                      <div key={`${line.requestItemId}-${i}`} className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg p-2.5 text-xs">
                        <div className="font-semibold text-[#10243A]">{line.itemName}</div>
                        <div className="font-mono-num text-[#2563EB] font-bold mt-0.5">
                          {line.recommendedQty} / {line.neededQty} {line.unit}
                        </div>
                        <div className="text-[11px] text-[#64748B] mt-0.5 truncate">
                          Source: {line.organizationName}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {rec.unmetItems.length > 0 && (
                  <div className="flex items-start gap-2 text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg p-2.5">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      <strong>Unmet Shortage: </strong>
                      {rec.unmetItems.map((u) => `${u.shortageQty} ${u.unit} ${u.itemName}`).join(', ')} — request remains open for NGO supply offers.
                    </span>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 2. Approved Allocations Ready to Assign Distribution Team */}
      {unassignedAllocations.length > 0 && (
        <section className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3">
          <h3 className="text-base font-bold text-[#10243A]">
            {t(lang, 'Approved Allocations Ready for Distribution Assignment', 'বিতরণ দল নির্ধারণের জন্য প্রস্তুত বরাদ্দ')} ({unassignedAllocations.length})
          </h3>
          <div className="space-y-2.5">
            {unassignedAllocations.map((alloc) => (
              <div
                key={alloc.id}
                className="flex flex-wrap items-center justify-between gap-3 p-3.5 border border-[#E2E8F0] rounded-lg"
              >
                <div className="text-xs">
                  <div className="font-bold text-[#10243A] font-mono-num">
                    {alloc.id} → {alloc.requestId}{' '}
                    {alloc.isPartial && <span className="text-[#B45309] font-sans">(Partial Allocation)</span>}
                  </div>
                  <div className="text-[#475569] mt-0.5">
                    {alloc.items.map((i) => `${i.allocatedQty} ${i.unit} ${i.itemName}`).join(' · ')}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={responderByAlloc[alloc.id] ?? ''}
                    onChange={(e) => setResponderByAlloc((p) => ({ ...p, [alloc.id]: e.target.value }))}
                    placeholder={t(lang, 'Responder team name...', 'উদ্ধার/বিতরণ দলের নাম...')}
                    className="px-3 py-1.5 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg w-52"
                  />
                  <button
                    type="button"
                    disabled={busyId === alloc.id}
                    onClick={() => handleCreateDistribution(alloc)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg whitespace-nowrap"
                  >
                    <Truck className="w-3.5 h-3.5" />
                    {t(lang, 'Assign Distribution', 'বিতরণ নির্ধারণ')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 3. Supply vs Verified Demand Gap + Warehouse Stock Table */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-5 bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
          <div className="p-4 border-b border-[#E2E8F0]">
            <h3 className="text-sm font-bold text-[#10243A]">
              {t(lang, 'Verified Demand vs Available Supply', 'যাচাইকৃত চাহিদা বনাম মজুদ')}
            </h3>
            <p className="text-xs text-[#64748B]">Shortages & surpluses across active requests</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0]">
                <tr>
                  <th className="py-2 px-3">District / Item</th>
                  <th className="py-2 px-3 text-right">Demand</th>
                  <th className="py-2 px-3 text-right">Supply</th>
                  <th className="py-2 px-3 text-right">Shortage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {supplyDemandRows.map((row) => (
                  <tr key={`${row.districtId}-${row.itemCode}`}>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-[#10243A]">{row.itemName}</div>
                      <div className="text-[11px] text-[#64748B] capitalize">{row.districtId} · {row.unit}</div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num">{row.verifiedDemand}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-[#16A36A]">{row.availableSupply}</td>
                    <td className={`py-2.5 px-3 text-right font-mono-num font-bold ${row.shortage > 0 ? 'text-[#DC2626]' : 'text-[#94A3B8]'}`}>
                      {row.shortage > 0 ? `-${row.shortage}` : '0'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="xl:col-span-7 bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
          <div className="p-4 border-b border-[#E2E8F0] flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-[#10243A] flex items-center gap-1.5">
                <Package className="w-4 h-4 text-[#2563EB]" />
                {t(lang, 'Warehouse & Partner Stock Inventory', 'গুদাম ও অংশীদার মজুদ তালিকা')}
              </h3>
              <p className="text-xs text-[#64748B]">Real-time available & reserved quantities</p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0]">
                <tr>
                  <th className="py-2 px-3">Item & Source</th>
                  <th className="py-2 px-3">Warehouse</th>
                  <th className="py-2 px-3 text-right">Available</th>
                  <th className="py-2 px-3 text-right">Reserved</th>
                  <th className="py-2 px-3 text-right">Unit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {filteredInventory.map((inv) => (
                  <tr key={inv.id}>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-[#10243A]">{inv.itemName}</div>
                      <div className="text-[11px] text-[#64748B]">{inv.organizationName}</div>
                    </td>
                    <td className="py-2.5 px-3 text-[#475569]">{inv.warehouseLocation}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-bold text-[#16A36A]">{inv.availableQty}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-[#B45309]">{inv.reservedQty}</td>
                    <td className="py-2.5 px-3 text-right text-[#64748B]">{inv.unit}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
