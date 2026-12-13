import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Camera,
  CheckCircle2,
  Lock,
  Package,
  Plus,
  Send,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import type { Language, MonitoringRegion } from '../../types/disaster';
import type {
  DeliveryStatus,
  DistributionRecord,
  ReliefOrganization,
  ReliefUserSession,
  ResourceOffer,
} from '../../types/relief';
import { ALL_CATALOG_ITEMS, RELIEF_VISUALS } from '../../data/reliefCatalog';
import { reliefApi } from '../../lib/reliefApi';
import { t } from '../../data/i18n';
import { DisasterImage } from '../ui/Primitives';

interface DistributionTrackingViewProps {
  lang: Language;
  token: string | null;
  session: ReliefUserSession | null;
  distributions: DistributionRecord[];
  onRefreshState: () => Promise<void>;
  onOpenAuth: () => void;
}

export function DistributionTrackingView({
  lang,
  token,
  session,
  distributions,
  onRefreshState,
  onOpenAuth,
}: DistributionTrackingViewProps) {
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [handoverNotes, setHandoverNotes] = useState<Record<string, string>>({});
  const [offlineNotes, setOfflineNotes] = useState<Record<string, string>>({});
  const [proofPhotos, setProofPhotos] = useState<Record<string, string>>({});
  const [deliveredQtyMap, setDeliveredQtyMap] = useState<Record<string, Record<string, number>>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canAct = session && (session.role === 'district_officer' || session.role === 'super_admin' || session.role === 'ngo');

  const filtered = useMemo(
    () =>
      statusFilter === 'all'
        ? distributions
        : distributions.filter((d) => d.status === statusFilter),
    [distributions, statusFilter]
  );

  const handlePhotoUpload = (distId: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type)) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setProofPhotos((prev) => ({ ...prev, [distId]: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleProgress = async (dist: DistributionRecord, nextStatus: DeliveryStatus) => {
    if (!token) return;
    setBusyId(dist.id);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const customQtys = deliveredQtyMap[dist.id];
      await reliefApi.updateDistribution(token, dist.id, {
        nextStatus,
        deliveredQuantities:
          nextStatus === 'Delivered' || nextStatus === 'Partially Delivered' ? customQtys : undefined,
        handoverNotes: handoverNotes[dist.id] || 'Safely handed over to beneficiary household representative.',
        proofPhotoDataUrl: proofPhotos[dist.id],
        failureReason:
          nextStatus === 'Delivery Failed'
            ? handoverNotes[dist.id] || 'Flooded approach road — reserved stock returned to warehouse for boat retry.'
            : undefined,
      });
      setFeedback(t(lang, `Distribution ${dist.id} updated to ${nextStatus}.`, `বিতরণ ${dist.id} হালনাগাদ হয়েছে: ${nextStatus}।`));
      await onRefreshState();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Distribution update failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleOfflineConfirm = async (dist: DistributionRecord) => {
    if (!token) return;
    const notes = offlineNotes[dist.id]?.trim() || '';
    if (notes.length < 5) {
      setErrorMsg(t(lang, 'Enter supporting notes (e.g. paper receipt / witness) for offline confirmation.', 'অফলাইন নিশ্চিতকরণের জন্য সহায়ক নোট লিখুন।'));
      return;
    }
    setBusyId(`off-${dist.id}`);
    setErrorMsg(null);
    setFeedback(null);
    try {
      await reliefApi.confirmReceipt(token, dist.id, { method: 'officer_offline', notes });
      setFeedback(t(lang, `Offline beneficiary confirmation recorded for ${dist.id}.`, `${dist.id}-এর অফলাইন প্রাপ্তি নিশ্চিত হয়েছে।`));
      await onRefreshState();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Offline confirmation failed.');
    } finally {
      setBusyId(null);
    }
  };

  if (!session) {
    return (
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-8 max-w-xl mx-auto text-center space-y-3">
        <Lock className="w-8 h-8 text-[#2563EB] mx-auto" />
        <h2 className="text-lg font-bold text-[#10243A]">
          {t(lang, 'Sign in to track relief distributions', 'ত্রাণ বিতরণ দেখতে লগইন করুন')}
        </h2>
        <button type="button" onClick={onOpenAuth} className="px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] rounded-lg">
          {t(lang, 'Sign In', 'লগইন করুন')}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-8 p-6 flex flex-col justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-[#0891B2]">
                {t(lang, 'Last-Mile Humanitarian Logistics & Proof of Delivery', 'শেষ প্রান্তে ত্রাণ বিতরণ ও প্রাপ্তি প্রমাণ')}
              </p>
              <h2 className="text-2xl font-bold tracking-tight text-[#10243A] mt-1">
                {t(lang, 'Distribution & Delivery Tracking', 'ত্রাণ বিতরণ ট্র্যাকিং')}
              </h2>
              <p className="text-sm text-[#475569] mt-1">
                {t(
                  lang,
                  'Track every dispatch from warehouse preparation to safe community handover, proof of delivery, and beneficiary receipt confirmation.',
                  'গুদাম থেকে যাত্রা, পথে অবস্থান, নিরাপদ হস্তান্তর এবং নাগরিকের প্রাপ্তি নিশ্চিতকরণ পর্যন্ত প্রতিটি ধাপ পর্যবেক্ষণ করুন।'
                )}
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5 pt-3 border-t border-[#F1F5F9]">
              {['all', 'Assigned', 'Dispatched', 'In Transit', 'Delivered', 'Partially Delivered', 'Delivery Failed'].map(
                (st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border ${
                      statusFilter === st
                        ? 'bg-[#10243A] text-white border-[#10243A]'
                        : 'bg-[#F8FAFC] text-[#475569] border-[#E2E8F0]'
                    }`}
                  >
                    {st === 'all' ? t(lang, 'All Deliveries', 'সব বিতরণ') : st}
                  </button>
                )
              )}
            </div>
          </div>
          <div className="lg:col-span-4 relative min-h-[180px] lg:min-h-full">
            <DisasterImage
              src={RELIEF_VISUALS.supplyDelivery.src}
              alt={RELIEF_VISUALS.supplyDelivery.altEn}
              caption={RELIEF_VISUALS.supplyDelivery.captionEn}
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

      {filtered.length === 0 ? (
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-8 text-center text-xs text-[#64748B]">
          {t(lang, 'No distribution records match the current filter.', 'বর্তমান ফিল্টারে কোনো বিতরণ রেকর্ড নেই।')}
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((dist) => {
            const isComplete = dist.status === 'Delivered' || dist.status === 'Partially Delivered';
            const isFailed = dist.status === 'Delivery Failed' || dist.status === 'Returned';
            return (
              <article key={dist.id} className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#F1F5F9]">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono-num font-bold text-[#10243A]">{dist.id}</span>
                      <span>·</span>
                      <span className="font-mono-num text-[#475569]">Request: {dist.requestId}</span>
                      <span>·</span>
                      <span
                        className={`font-bold ${
                          isComplete ? 'text-[#16A36A]' : isFailed ? 'text-[#DC2626]' : 'text-[#2563EB]'
                        }`}
                      >
                        {dist.status}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-[#10243A] mt-1">{dist.beneficiarySummary}</h3>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      {dist.deliveryAreaLabel} · {dist.assignedOrganizationName} · Team: <strong>{dist.assignedResponderName}</strong>
                    </p>
                  </div>
                  <div className="text-right text-[11px] text-[#64748B] font-mono-num">
                    {dist.dispatchedAt && <div>Dispatched: {new Date(dist.dispatchedAt).toLocaleString()}</div>}
                    {dist.actualDeliveryAt && (
                      <div className="text-[#16A36A] font-semibold">
                        Delivered: {new Date(dist.actualDeliveryAt).toLocaleString()}
                      </div>
                    )}
                  </div>
                </div>

                {/* Items table with editable delivered quantities before delivery */}
                <div className="border border-[#E2E8F0] rounded-lg overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0]">
                      <tr>
                        <th className="py-2 px-3">Supply Item</th>
                        <th className="py-2 px-3 text-right">Assigned Qty</th>
                        <th className="py-2 px-3 text-right">Delivered Qty</th>
                        <th className="py-2 px-3 text-right">Unit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F5F9]">
                      {dist.items.map((item) => (
                        <tr key={item.requestItemId}>
                          <td className="py-2 px-3 font-medium text-[#10243A]">{item.itemName}</td>
                          <td className="py-2 px-3 text-right font-mono-num">{item.assignedQty}</td>
                          <td className="py-2 px-3 text-right font-mono-num">
                            {canAct && !isComplete && !isFailed ? (
                              <input
                                type="number"
                                min={0}
                                max={item.assignedQty}
                                value={deliveredQtyMap[dist.id]?.[item.requestItemId] ?? item.assignedQty}
                                onChange={(e) => {
                                  const val = Math.max(0, Math.min(item.assignedQty, Number(e.target.value) || 0));
                                  setDeliveredQtyMap((prev) => ({
                                    ...prev,
                                    [dist.id]: { ...(prev[dist.id] || {}), [item.requestItemId]: val },
                                  }));
                                }}
                                aria-label={`Delivered quantity for ${item.itemName}`}
                                className="w-16 px-2 py-1 text-xs font-mono-num text-right border border-[#E2E8F0] rounded"
                              />
                            ) : (
                              <span className="font-semibold text-[#16A36A]">{item.deliveredQty}</span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right text-[#64748B]">{item.unit}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Proof of Delivery & Beneficiary Confirmation Summary */}
                {dist.proofOfDelivery && (
                  <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-xs space-y-1.5">
                    <div className="font-semibold text-[#10243A]">
                      Proof of Delivery · Recorded by {dist.proofOfDelivery.recordedBy}
                    </div>
                    <p className="text-[#475569]">{dist.proofOfDelivery.handoverNotes}</p>
                    {dist.proofOfDelivery.photoDataUrl && (
                      <img
                        src={dist.proofOfDelivery.photoDataUrl}
                        alt="Proof of relief handover"
                        className="w-40 h-24 object-cover rounded border border-[#E2E8F0] mt-1"
                      />
                    )}
                  </div>
                )}

                {dist.beneficiaryConfirmation?.confirmed ? (
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#065F46] bg-[#ECFDF5] border border-[#A7F3D0] rounded-lg px-3.5 py-2.5">
                    <CheckCircle2 className="w-4 h-4 text-[#16A36A]" />
                    <span>
                      Confirmed by {dist.beneficiaryConfirmation.confirmedByName} (
                      {dist.beneficiaryConfirmation.method === 'citizen_digital'
                        ? 'Citizen Digital Confirmation'
                        : 'Authorized Officer Offline Confirmation'}
                      ) · {dist.beneficiaryConfirmation.notes}
                    </span>
                  </div>
                ) : isComplete && (session.role === 'district_officer' || session.role === 'super_admin') ? (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={offlineNotes[dist.id] || ''}
                      onChange={(e) => setOfflineNotes((p) => ({ ...p, [dist.id]: e.target.value }))}
                      placeholder={t(
                        lang,
                        'Offline confirmation note (if beneficiary has no smartphone access)...',
                        'অফলাইন প্রাপ্তি নোট (স্মার্টফোন না থাকলে)...'
                      )}
                      className="flex-1 min-w-[220px] px-3 py-1.5 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg"
                    />
                    <button
                      type="button"
                      disabled={busyId === `off-${dist.id}`}
                      onClick={() => handleOfflineConfirm(dist)}
                      className="px-3 py-1.5 text-xs font-semibold text-[#10243A] bg-[#F1F5F9] hover:bg-[#E2E8F0] rounded-lg whitespace-nowrap"
                    >
                      {t(lang, 'Record Offline Confirmation', 'অফলাইন নিশ্চিতকরণ')}
                    </button>
                  </div>
                ) : null}

                {/* Responder / Officer Actions */}
                {canAct && !isComplete && !isFailed && (
                  <div className="space-y-2.5 pt-2 border-t border-[#F1F5F9]">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={handoverNotes[dist.id] || ''}
                        onChange={(e) => setHandoverNotes((p) => ({ ...p, [dist.id]: e.target.value }))}
                        placeholder={t(lang, 'Handover notes or delivery status remarks...', 'হস্তান্তর নোট বা মন্তব্য...')}
                        className="flex-1 min-w-[220px] px-3 py-1.5 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg"
                      />
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#10243A] bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg cursor-pointer hover:bg-[#F1F5F9]">
                        <Camera className="w-3.5 h-3.5 text-[#2563EB]" />
                        <span>{proofPhotos[dist.id] ? t(lang, 'Proof Attached ✓', 'প্রমাণ সংযুক্ত ✓') : t(lang, 'Attach Proof Photo', 'প্রমাণের ছবি')}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(e) => handlePhotoUpload(dist.id, e)}
                          className="hidden"
                        />
                      </label>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {dist.status === 'Assigned' && (
                        <button
                          type="button"
                          disabled={busyId === dist.id}
                          onClick={() => handleProgress(dist, 'Dispatched')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg"
                        >
                          <Truck className="w-3.5 h-3.5" />
                          {t(lang, 'Confirm Dispatch', 'যাত্রা নিশ্চিত করুন')}
                        </button>
                      )}
                      {dist.status === 'Dispatched' && (
                        <button
                          type="button"
                          disabled={busyId === dist.id}
                          onClick={() => handleProgress(dist, 'In Transit')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0891B2] rounded-lg"
                        >
                          {t(lang, 'Mark In Transit', 'পথে আছে')}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busyId === dist.id}
                        onClick={() => handleProgress(dist, 'Delivered')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#16A36A] hover:bg-[#15803D] rounded-lg"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {t(lang, 'Record Delivery & Proof', 'বিতরণ সম্পন্ন রেকর্ড')}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === dist.id}
                        onClick={() => handleProgress(dist, 'Delivery Failed')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#B91C1C] bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FECACA] rounded-lg"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        {t(lang, 'Mark Delivery Failed (Return Stock)', 'বিতরণ ব্যর্থ (মজুদ ফেরত)')}
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface NgoDonorPortalViewProps {
  lang: Language;
  token: string | null;
  session: ReliefUserSession | null;
  regions: MonitoringRegion[];
  organizations: ReliefOrganization[];
  offers: ResourceOffer[];
  distributions: DistributionRecord[];
  onRefreshState: () => Promise<void>;
  onOpenAuth: () => void;
}

export function NgoDonorPortalView({
  lang,
  token,
  session,
  regions,
  organizations,
  offers,
  distributions,
  onRefreshState,
  onOpenAuth,
}: NgoDonorPortalViewProps) {
  const [districtId, setDistrictId] = useState('sunamganj');
  const [warehouseLocation, setWarehouseLocation] = useState('Dhaka / Sunamganj Relief Hub');
  const [itemCode, setItemCode] = useState('food_package');
  const [quantity, setQuantity] = useState(100);
  const [availability, setAvailability] = useState<'Ready for Dispatch' | 'Available in 24h' | 'On Standby'>('Ready for Dispatch');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canOffer = session && (session.role === 'ngo' || session.role === 'super_admin');
  const myOrg = organizations.find((o) => o.id === session?.organizationId);
  const verifiedDeliveries = distributions.filter((d) => d.status === 'Delivered' || d.status === 'Partially Delivered');
  const totalDeliveredUnits = verifiedDeliveries.reduce(
    (s, d) => s + d.items.reduce((s2, i) => s2 + i.deliveredQty, 0),
    0
  );

  const handleSubmitOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      onOpenAuth();
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await reliefApi.submitOffer(token, {
        districtId,
        warehouseLocation,
        itemCode,
        quantity,
        availability,
        notes,
      });
      setFeedback(
        t(
          lang,
          `Supply offer ${res.offer.id} published! District coordinators can now allocate your supplies to verified affected families.`,
          `ত্রাণ প্রস্তাব ${res.offer.id} জমা হয়েছে! জেলা সমন্বয়কারীরা এখন যাচাইকৃত পরিবারে বরাদ্দ দিতে পারবেন।`
        )
      );
      setNotes('');
      await onRefreshState();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to submit resource offer.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-8 p-6 flex flex-col justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
                <span className="font-semibold text-[#16A36A] inline-flex items-center gap-1">
                  <Building2 className="w-3.5 h-3.5" />
                  {myOrg?.name || session?.organizationName || t(lang, 'NGO & Humanitarian Partner Network', 'এনজিও ও দাতা নেটওয়ার্ক')}
                </span>
                {myOrg && (
                  <>
                    <span>·</span>
                    <span className={myOrg.verified ? 'text-[#16A36A] font-semibold' : 'text-[#B45309]'}>
                      {myOrg.verified ? 'Verified Relief Partner' : 'Pending Verification'}
                    </span>
                  </>
                )}
              </div>
              <h2 className="text-2xl font-bold tracking-tight text-[#10243A] mt-1.5">
                {t(lang, 'NGO & Donor Resource Contribution Portal', 'এনজিও ও দাতা ত্রাণ সহায়তা পোর্টাল')}
              </h2>
              <p className="text-sm text-[#475569] mt-1">
                {t(
                  lang,
                  'Contribute available food packages, safe water, medicine, or shelter materials and fulfill district-approved humanitarian assignments.',
                  'আপনার সংস্থার খাদ্য প্যাকেট, নিরাপদ পানি, ওষুধ বা আশ্রয় সামগ্রী নিবন্ধন করুন এবং অনুমোদিত বিতরণে অংশ নিন।'
                )}
              </p>
            </div>

            <div className="flex items-start gap-2 text-[11px] text-[#475569] bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg p-3">
              <Lock className="w-4 h-4 text-[#16A36A] shrink-0 mt-0.5" />
              <span>
                {t(
                  lang,
                  'Beneficiary Privacy Boundary: Verified NGOs receive only anonymized household summaries and delivery drop points needed for their approved assignments — never private citizen phone numbers or household photos.',
                  'গোপনীয়তা সুরক্ষা: এনজিও ও দাতা সংস্থাগুলো কেবল অনুমোদিত বিতরণের জন্য প্রয়োজনীয় এলাকা ও পরিমাণ দেখতে পায় — কোনো ব্যক্তিগত ফোন নম্বর বা ছবি নয়।'
                )}
              </span>
            </div>
          </div>

          <div className="lg:col-span-4 relative min-h-[180px] lg:min-h-full">
            <DisasterImage
              src={RELIEF_VISUALS.waterHandover.src}
              alt={RELIEF_VISUALS.waterHandover.altEn}
              caption={RELIEF_VISUALS.waterHandover.captionEn}
              hazard="flood"
              className="w-full h-full min-h-[180px] object-cover"
            />
          </div>
        </div>
      </section>

      {/* Verified Contribution Impact */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-4">
          <p className="text-xs text-[#64748B]">{t(lang, 'Active Supply Offers', 'সক্রিয় ত্রাণ প্রস্তাব')}</p>
          <p className="text-2xl font-bold font-mono-num text-[#10243A] mt-1">{offers.length}</p>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-4">
          <p className="text-xs text-[#64748B]">{t(lang, 'Assigned Distributions', 'নির্ধারিত বিতরণ')}</p>
          <p className="text-2xl font-bold font-mono-num text-[#2563EB] mt-1">{distributions.length}</p>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-4">
          <p className="text-xs text-[#64748B]">{t(lang, 'Verified Deliveries', 'যাচাইকৃত বিতরণ সম্পন্ন')}</p>
          <p className="text-2xl font-bold font-mono-num text-[#16A36A] mt-1">{verifiedDeliveries.length}</p>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-4">
          <p className="text-xs text-[#64748B]">{t(lang, 'Verified Units Delivered', 'মোট বিতরণকৃত ইউনিট')}</p>
          <p className="text-2xl font-bold font-mono-num text-[#0891B2] mt-1">{totalDeliveredUnits}</p>
        </div>
      </div>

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

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Submit Resource Offer Form */}
        <div className="xl:col-span-5 bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#F1F5F9]">
            <h3 className="text-sm font-bold text-[#10243A] flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-[#2563EB]" />
              {t(lang, 'Submit Available Supply Offer', 'উপলব্ধ ত্রাণ সামগ্রীর প্রস্তাব দিন')}
            </h3>
          </div>

          {!canOffer ? (
            <div className="space-y-3 py-2">
              <p className="text-xs text-[#475569]">
                {t(
                  lang,
                  'Sign in with an NGO / Donor partner account to register available supplies and receive approved delivery assignments.',
                  'ত্রাণ সরবরাহের প্রস্তাব দিতে এনজিও বা দাতা সংস্থা হিসেবে লগইন করুন।'
                )}
              </p>
              <button
                type="button"
                onClick={onOpenAuth}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] rounded-lg"
              >
                {t(lang, 'Sign In as NGO Partner', 'এনজিও হিসেবে লগইন করুন')}
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmitOffer} className="space-y-3">
              <label className="block">
                <span className="text-xs font-semibold text-[#334155]">Supply Item</span>
                <select
                  value={itemCode}
                  onChange={(e) => setItemCode(e.target.value)}
                  className="mt-1 w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg"
                >
                  {ALL_CATALOG_ITEMS.map((c) => (
                    <option key={c.itemCode} value={c.itemCode}>
                      {lang === 'bn' ? `${c.nameBn} (${c.unitBn})` : `${c.nameEn} (${c.defaultUnit})`}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-semibold text-[#334155]">Quantity</span>
                  <input
                    type="number"
                    min={1}
                    max={50000}
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
                    className="mt-1 w-full px-3 py-2 text-xs font-mono-num bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-[#334155]">Availability</span>
                  <select
                    value={availability}
                    onChange={(e) => setAvailability(e.target.value as any)}
                    className="mt-1 w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg"
                  >
                    <option value="Ready for Dispatch">Ready for Dispatch</option>
                    <option value="Available in 24h">Available in 24h</option>
                    <option value="On Standby">On Standby</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-semibold text-[#334155]">Target / Staging District</span>
                  <select
                    value={districtId}
                    onChange={(e) => setDistrictId(e.target.value)}
                    className="mt-1 w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg"
                  >
                    {regions.map((r) => (
                      <option key={r.id} value={r.id}>
                        {lang === 'bn' ? r.nameBn : r.nameEn}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-[#334155]">Warehouse / Collection Hub</span>
                  <input
                    type="text"
                    required
                    value={warehouseLocation}
                    onChange={(e) => setWarehouseLocation(e.target.value)}
                    className="mt-1 w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg"
                  />
                </label>
              </div>

              <label className="block">
                <span className="text-xs font-semibold text-[#334155]">Package Contents / Handling Notes</span>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Sealed 5kg rice, 2kg lentils, salt, ORS, waterproof packaging"
                  className="mt-1 w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg"
                />
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-xs font-semibold text-white bg-[#16A36A] hover:bg-[#15803D] rounded-lg disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" />
                {submitting ? t(lang, 'Submitting Offer...', 'জমা হচ্ছে...') : t(lang, 'Submit Supply Offer', 'ত্রাণ প্রস্তাব জমা দিন')}
              </button>
            </form>
          )}
        </div>

        {/* Offer History */}
        <div className="xl:col-span-7 bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
          <div className="p-4 border-b border-[#E2E8F0]">
            <h3 className="text-sm font-bold text-[#10243A] flex items-center gap-1.5">
              <Package className="w-4 h-4 text-[#16A36A]" />
              {t(lang, 'Contribution Offer History', 'ত্রাণ প্রস্তাবের তালিকা')}
            </h3>
          </div>
          {offers.length === 0 ? (
            <p className="p-6 text-xs text-[#64748B]">
              {t(lang, 'No resource offers recorded for this session yet.', 'এখনো কোনো ত্রাণ প্রস্তাব জমা হয়নি।')}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="py-2.5 px-3">Offer ID & Item</th>
                    <th className="py-2.5 px-3">Location</th>
                    <th className="py-2.5 px-3 text-right">Remaining / Total</th>
                    <th className="py-2.5 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {offers.map((offer) => (
                    <tr key={offer.id}>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-[#10243A]">{offer.itemName}</div>
                        <div className="text-[11px] font-mono-num text-[#64748B]">
                          {offer.id} · {offer.organizationName}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-[#475569]">{offer.warehouseLocation}</td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-[#10243A]">
                        {offer.remainingQty} / {offer.quantity} <span className="font-normal text-[#64748B]">{offer.unit}</span>
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2563EB]">
                          <ShieldCheck className="w-3.5 h-3.5 text-[#16A36A]" />
                          {offer.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
