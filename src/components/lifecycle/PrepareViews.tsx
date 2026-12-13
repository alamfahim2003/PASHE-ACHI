import React, { useState } from 'react';
import { CheckCircle2, Lock, Plus, ShieldCheck } from 'lucide-react';
import type {
  DisasterAlert,
  HazardId,
  Language,
  MonitoringRegion,
  RiskAssessment,
  RiskLevel,
  UserRole,
} from '../../types/disaster';
import { HAZARD_META, t } from '../../data/i18n';
import { canPublishOfficialAlert } from '../../lib/incidentWorkflow';
import { HazardIcon, ProvenanceLabel, RiskIndicator } from '../ui/Primitives';

interface PrepareViewsProps {
  mode: 'risk-assessment' | 'prevention' | 'early-warnings';
  lang: Language;
  regions: MonitoringRegion[];
  selectedRegion: MonitoringRegion;
  onSelectRegion: (id: string) => void;
  assessments: RiskAssessment[];
  alerts: DisasterAlert[];
  userRole: UserRole;
  onPublishAlert: (alert: DisasterAlert) => void;
  onOpenHazard: (hazard: HazardId) => void;
}

export function PrepareViews({
  mode,
  lang,
  regions,
  selectedRegion,
  onSelectRegion,
  assessments,
  alerts,
  userRole,
  onPublishAlert,
  onOpenHazard,
}: PrepareViewsProps) {
  const [alertHazard, setAlertHazard] = useState<HazardId>('flood');
  const [alertSeverity, setAlertSeverity] = useState<Exclude<RiskLevel, 'INSUFFICIENT_DATA'>>('HIGH');
  const [alertTitle, setAlertTitle] = useState('');
  const [alertMessage, setAlertMessage] = useState('');
  const [checkSource, setCheckSource] = useState(false);
  const [checkAreaTime, setCheckAreaTime] = useState(false);
  const [checkOfficer, setCheckOfficer] = useState(false);
  const [publishFeedback, setPublishFeedback] = useState<string | null>(null);

  const canPublish = canPublishOfficialAlert(userRole);

  const handleCreateAlert = (e: React.FormEvent) => {
    e.preventDefault();
    setPublishFeedback(null);
    if (!canPublish) {
      setPublishFeedback(t(lang, 'Only Coordinators or Admins can publish verified warnings.', 'শুধুমাত্র সমন্বয়কারী বা অ্যাডমিন সতর্কতা প্রকাশ করতে পারবেন।'));
      return;
    }
    if (!checkSource || !checkAreaTime || !checkOfficer) {
      setPublishFeedback(t(lang, 'All 3 human verification checkboxes are required before publishing.', 'সতর্কতা প্রকাশের আগে তিনটি মানব-যাচাই চেকবক্স নিশ্চিত করতে হবে।'));
      return;
    }
    if (alertTitle.trim().length < 5 || alertMessage.trim().length < 10) {
      setPublishFeedback(t(lang, 'Enter a clear title and actionable safety message.', 'স্পষ্ট শিরোনাম এবং কার্যকর নিরাপত্তা বার্তা লিখুন।'));
      return;
    }
    const newAlert: DisasterAlert = {
      id: `al-${Date.now()}`,
      code: `PA-ALT-${Math.floor(200 + Math.random() * 799)}`,
      hazard: alertHazard,
      regionId: selectedRegion.id,
      areaEn: selectedRegion.nameEn,
      areaBn: selectedRegion.nameBn,
      severity: alertSeverity,
      titleEn: alertTitle.trim(),
      titleBn: alertTitle.trim(),
      messageEn: alertMessage.trim(),
      messageBn: alertMessage.trim(),
      issuedAt: new Date().toISOString(),
      source: `Authorized ${userRole} (Human Verified)`,
      provenance: 'live_observation',
      verificationStatus: 'Human Approved',
      approvedBy: userRole,
      checks: { sourceVerified: true, areaTimeVerified: true, officerApproved: true },
    };
    onPublishAlert(newAlert);
    setAlertTitle('');
    setAlertMessage('');
    setCheckSource(false);
    setCheckAreaTime(false);
    setCheckOfficer(false);
    setPublishFeedback(t(lang, 'Verified warning published to live community alerts.', 'যাচাইকৃত সতর্কতা সফলভাবে প্রকাশিত হয়েছে।'));
  };

  if (mode === 'risk-assessment') {
    return (
      <div className="space-y-6">
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-6">
          <h2 className="text-xl font-bold text-[#10243A]">
            {t(lang, 'Multi-Hazard Risk Assessment Matrix', 'বহু-দুর্যোগ ঝুঁকি মূল্যায়ন ম্যাট্রিক্স')}
          </h2>
          <p className="text-sm text-[#475569] mt-1">
            {t(
              lang,
              `Transparent risk evaluation for ${selectedRegion.nameEn}. Missing feeds always display Insufficient Data rather than synthetic scores.`,
              `${selectedRegion.nameBn} এলাকার স্বচ্ছ ঝুঁকি মূল্যায়ন। লাইভ তথ্য না থাকলে কখনো কাল্পনিক স্কোর দেখানো হয় না।`
            )}
          </p>

          <div className="mt-5 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-xs text-[#64748B]">
                  <th className="py-2.5 pr-4 font-semibold">{t(lang, 'Hazard', 'দুর্যোগ')}</th>
                  <th className="py-2.5 pr-4 font-semibold">{t(lang, 'Risk Level', 'ঝুঁকির মাত্রা')}</th>
                  <th className="py-2.5 pr-4 font-semibold">{t(lang, 'Key Indicator', 'প্রধান সূচক')}</th>
                  <th className="py-2.5 pr-4 font-semibold">{t(lang, 'Provenance', 'উৎসের ধরন')}</th>
                  <th className="py-2.5 pr-4 font-semibold">{t(lang, 'Confidence', 'নির্ভরযোগ্যতা')}</th>
                  <th className="py-2.5 text-right font-semibold">{t(lang, 'Action', 'পদক্ষেপ')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {assessments.map((a) => (
                  <tr key={a.hazard} className="hover:bg-[#F8FAFC]">
                    <td className="py-3 pr-4 font-semibold text-[#10243A]">
                      <span className="inline-flex items-center gap-2">
                        <HazardIcon hazard={a.hazard} className="w-4 h-4 text-[#2563EB]" />
                        {lang === 'bn' ? HAZARD_META[a.hazard].nameBn : HAZARD_META[a.hazard].nameEn}
                      </span>
                    </td>
                    <td className="py-3 pr-4">
                      <RiskIndicator level={a.riskLevel} lang={lang} />
                    </td>
                    <td className="py-3 pr-4 font-mono-num text-xs text-[#334155]">{a.keyMetricValue}</td>
                    <td className="py-3 pr-4">
                      <ProvenanceLabel provenance={a.provenance} lang={lang} />
                    </td>
                    <td className="py-3 pr-4 text-xs text-[#475569]">{a.confidence}</td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenHazard(a.hazard)}
                        className="text-xs font-semibold text-[#2563EB] hover:underline whitespace-nowrap"
                      >
                        {t(lang, 'Inspect', 'বিস্তারিত')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Regional Exposure Comparison */}
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-6">
          <h3 className="text-base font-bold text-[#10243A]">
            {t(lang, 'Bangladesh Monitoring Regions Baseline Exposure', 'বাংলাদেশের পর্যবেক্ষণ অঞ্চলের ভিত্তিগত ঝুঁকি')}
          </h3>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-xs text-[#64748B]">
                  <th className="py-2 pr-3 font-semibold">{t(lang, 'Region', 'অঞ্চল')}</th>
                  <th className="py-2 pr-3 font-semibold">{t(lang, 'River Basin', 'নদী অববাহিকা')}</th>
                  <th className="py-2 pr-3 font-semibold">{t(lang, 'Seismic Zone', 'সিসমিক জোন')}</th>
                  <th className="py-2 pr-3 font-semibold">{t(lang, 'Coastal Exposure', 'উপকূলীয় ঝুঁকি')}</th>
                  <th className="py-2 pr-3 font-semibold">{t(lang, 'Hill Slope', 'পাহাড়ি ঢাল')}</th>
                  <th className="py-2 text-right font-semibold">{t(lang, 'Population', 'জনসংখ্যা')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {regions.map((r) => (
                  <tr
                    key={r.id}
                    className={r.id === selectedRegion.id ? 'bg-[#EFF6FF]/60' : 'hover:bg-[#F8FAFC]'}
                  >
                    <td className="py-2.5 pr-3 font-semibold text-[#10243A]">
                      <button
                        type="button"
                        onClick={() => onSelectRegion(r.id)}
                        className="hover:text-[#2563EB] text-left"
                      >
                        {lang === 'bn' ? r.nameBn : r.nameEn}
                      </button>
                    </td>
                    <td className="py-2.5 pr-3 text-[#475569]">{lang === 'bn' ? r.riverBasinBn : r.riverBasinEn}</td>
                    <td className="py-2.5 pr-3 text-[#334155]">{r.seismicZone}</td>
                    <td className="py-2.5 pr-3 text-[#334155]">{r.coastalExposure}</td>
                    <td className="py-2.5 pr-3 text-[#334155]">{r.slopeSusceptibility}</td>
                    <td className="py-2.5 text-right font-mono-num text-[#334155]">
                      {(r.population / 1_000_000).toFixed(2)}M
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'prevention') {
    const mitigationMeasures = [
      {
        hazard: 'flood' as HazardId,
        titleEn: 'Embankment Integrity & Haor Drainage Clearance',
        titleBn: 'বাঁধের সুরক্ষা ও হাওর পানি নিষ্কাশন পরিষ্কার রাখা',
        detailEn: 'Pre-monsoon inspection of submersible embankments, raised tube-well platforms, and community boat readiness across Sylhet, Sunamganj, and Kurigram.',
        detailBn: 'বর্ষার আগে সিলেট, সুনামগঞ্জ ও কুড়িগ্রামে বাঁধ পরিদর্শন, উঁচু নলকূপ স্থাপন ও উদ্ধার নৌকা প্রস্তুত রাখা।',
      },
      {
        hazard: 'cyclone' as HazardId,
        titleEn: 'Coastal Shelter Maintenance & Mangrove Buffering',
        titleBn: 'ঘূর্ণিঝড় আশ্রয়কেন্দ্র রক্ষণাবেক্ষণ ও উপকূলীয় সবুজ বেষ্টনী',
        detailEn: 'Verify elevated RCC shelter solar lighting, potable water tanks, and CPP volunteer VHF communication before cyclone seasons (April–May, Oct–Nov).',
        detailBn: 'ঘূর্ণিঝড় মৌসুমের আগে আশ্রয়কেন্দ্রের সোলার বিদ্যুৎ, পানির ট্যাংক এবং সিপিপি স্বেচ্ছাসেবকদের যোগাযোগ ব্যবস্থা যাচাই করা।',
      },
      {
        hazard: 'earthquake' as HazardId,
        titleEn: 'BNBC 2020 Structural Compliance & Retrofitting Awareness',
        titleBn: 'BNBC ২০২০ ভবন নির্মাণ বিধি ও কাঠামোগত নিরাপত্তা',
        detailEn: 'Identify soft-story buildings, unreinforced masonry schools, and hospital backup power in Seismic Zones 3 & 4 (Sylhet, Dhaka, Chattogram).',
        detailBn: 'জোন ৩ ও ৪-এ (সিলেট, ঢাকা, চট্টগ্রাম) ঝুঁকিপূর্ণ ভবন, স্কুল ও হাসপাতালের কাঠামোগত নিরাপত্তা মূল্যায়ন ও সচেতনতা।',
      },
      {
        hazard: 'landslide' as HazardId,
        titleEn: 'Hill-Cutting Prevention & Slope Terracing',
        titleBn: 'পাহাড় কাটা প্রতিরোধ ও ঢাল সুরক্ষা ব্যবস্থা',
        detailEn: 'Protect natural vegetation cover, maintain hillside runoff drains, and map high-susceptibility settlements in Bandarban, Rangamati, and Cox’s Bazar.',
        detailBn: 'বান্দরবান, রাঙামাটি ও কক্সবাজারে পাহাড়ের প্রাকৃতিক বনায়ন রক্ষা, নালা পরিষ্কার রাখা ও ঝুঁকিপূর্ণ বসতি চিহ্নিতকরণ।',
      },
      {
        hazard: 'fire' as HazardId,
        titleEn: 'Industrial Electrical Safety & Hydrant Access Clearance',
        titleBn: 'কারখানার বৈদ্যুতিক নিরাপত্তা ও ফায়ার হাইড্রেন্ট সহজলভ্যতা',
        detailEn: 'Keep factory fire exits unlocked, separate chemical storage from residential floors, and maintain unobstructed access roads for BFSCD engines.',
        detailBn: 'কারখানার জরুরি সিঁড়ি খোলা রাখা, আবাসিক ভবনে রাসায়নিক মজুদ বন্ধ করা এবং ফায়ার সার্ভিসের গাড়ি প্রবেশের পথ উন্মুক্ত রাখা।',
      },
    ];

    return (
      <div className="space-y-6">
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-6">
          <h2 className="text-xl font-bold text-[#10243A]">
            {t(lang, 'Prevention & Mitigation Programs', 'দুর্যোগ প্রতিরোধ ও ঝুঁকি হ্রাস কার্যক্রম')}
          </h2>
          <p className="text-sm text-[#475569] mt-1">
            {t(
              lang,
              'Proactive structural, environmental, and community-level vulnerability reduction before hazards strike.',
              'দুর্যোগ আঘাত হানার আগেই কাঠামোগত, পরিবেশগত ও কমিউনিটি-ভিত্তিক ঝুঁকি হ্রাসের পদক্ষেপ।'
            )}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {mitigationMeasures.map((m) => (
            <div key={m.hazard} className="bg-white border border-[#E2E8F0] rounded-xl p-5 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-[#2563EB]">
                  <HazardIcon hazard={m.hazard} className="w-4 h-4" />
                  <span>{lang === 'bn' ? HAZARD_META[m.hazard].nameBn : HAZARD_META[m.hazard].nameEn}</span>
                </div>
                <h3 className="text-base font-bold text-[#10243A] mt-2">
                  {lang === 'bn' ? m.titleBn : m.titleEn}
                </h3>
                <p className="text-sm text-[#475569] mt-1.5 leading-relaxed">
                  {lang === 'bn' ? m.detailBn : m.detailEn}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenHazard(m.hazard)}
                className="self-start text-xs font-semibold text-[#2563EB] hover:underline"
              >
                {t(lang, 'Open hazard checklist →', 'প্রস্তুতি চেকলিস্ট দেখুন →')}
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Early Warnings view
  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <div className="xl:col-span-7 space-y-4">
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
          <h2 className="text-lg font-bold text-[#10243A]">
            {t(lang, 'Verified Early Warnings & Community Advisories', 'যাচাইকৃত আগাম সতর্কতা ও জনসচেতনতা বার্তা')}
          </h2>
          <p className="text-xs text-[#64748B] mt-1">
            {t(
              lang,
              'Every public warning requires 3-step human coordinator verification against official FFWC/BMD/DDM data.',
              'প্রতিটি সতর্কবার্তা প্রকাশের আগে সরকারি তথ্যের সাথে ৩ ধাপে মানব-যাচাই আবশ্যক।'
            )}
          </p>

          <div className="mt-4 divide-y divide-[#F1F5F9]">
            {alerts.map((alert) => (
              <div key={alert.id} className="py-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#10243A]">
                    <HazardIcon hazard={alert.hazard} className="w-4 h-4 text-[#2563EB]" />
                    <span className="font-mono-num text-[#64748B]">{alert.code}</span>
                    <span>·</span>
                    <span>{lang === 'bn' ? alert.areaBn : alert.areaEn}</span>
                  </div>
                  <RiskIndicator level={alert.severity} lang={lang} />
                </div>
                <h3 className="text-sm font-bold text-[#10243A]">
                  {lang === 'bn' ? alert.titleBn : alert.titleEn}
                </h3>
                <p className="text-sm text-[#475569] leading-relaxed">
                  {lang === 'bn' ? alert.messageBn : alert.messageEn}
                </p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#64748B]">
                  <span className="inline-flex items-center gap-1 text-[#15803D] font-medium">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {alert.verificationStatus}
                  </span>
                  <span>{alert.source}</span>
                  <ProvenanceLabel provenance={alert.provenance} lang={lang} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 3-Step Human-Approved Alert Publisher */}
      <div className="xl:col-span-5 bg-white border border-[#E2E8F0] rounded-xl p-5">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#F1F5F9]">
          <h3 className="text-sm font-bold text-[#10243A]">
            {t(lang, 'Publish Verified Early Warning', 'যাচাইকৃত সতর্কতা প্রকাশ করুন')}
          </h3>
          {!canPublish && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#B45309]">
              <Lock className="w-3.5 h-3.5" />
              {t(lang, 'Coordinator / Admin Only', 'সমন্বয়কারী প্রয়োজন')}
            </span>
          )}
        </div>

        <form onSubmit={handleCreateAlert} className="mt-4 space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#10243A] mb-1">
                {t(lang, 'Hazard', 'দুর্যোগ')}
              </label>
              <select
                value={alertHazard}
                onChange={(e) => setAlertHazard(e.target.value as HazardId)}
                className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
              >
                {(['flood', 'cyclone', 'earthquake', 'landslide', 'fire'] as HazardId[]).map((h) => (
                  <option key={h} value={h}>
                    {lang === 'bn' ? HAZARD_META[h].nameBn : HAZARD_META[h].nameEn}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#10243A] mb-1">
                {t(lang, 'Severity', 'তীব্রতা')}
              </label>
              <select
                value={alertSeverity}
                onChange={(e) => setAlertSeverity(e.target.value as Exclude<RiskLevel, 'INSUFFICIENT_DATA'>)}
                className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
              >
                <option value="LOW">LOW</option>
                <option value="MODERATE">MODERATE</option>
                <option value="HIGH">HIGH</option>
                <option value="SEVERE">SEVERE</option>
                <option value="CRITICAL">CRITICAL</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#10243A] mb-1">
              {t(lang, `Headline (${selectedRegion.nameEn})`, `শিরোনাম (${selectedRegion.nameBn})`)}
            </label>
            <input
              type="text"
              value={alertTitle}
              onChange={(e) => setAlertTitle(e.target.value)}
              placeholder={t(lang, 'Concise, clear public advisory headline', 'সংক্ষিপ্ত ও স্পষ্ট সতর্কতা শিরোনাম')}
              className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#10243A] mb-1">
              {t(lang, 'Actionable Guidance Message', 'করণীয় নির্দেশনা বার্তা')}
            </label>
            <textarea
              rows={3}
              value={alertMessage}
              onChange={(e) => setAlertMessage(e.target.value)}
              placeholder={t(lang, 'Specify affected wards, official source reference, and safe shelter actions...', 'আক্রান্ত এলাকা, সরকারি সূত্র ও করণীয় লিখুন...')}
              className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
            />
          </div>

          <div className="space-y-2 pt-2 border-t border-[#F1F5F9] text-xs text-[#334155]">
            <p className="font-semibold text-[#10243A]">
              {t(lang, 'Mandatory 3-Step Human Approval Gate', 'বাধ্যতামূলক ৩ ধাপ মানব-অনুমোদন')}
            </p>
            <label className="flex items-start gap-2 cursor-pointer">
              <input type="checkbox" checked={checkSource} onChange={(e) => setCheckSource(e.target.checked)} className="mt-0.5" />
              <span>{t(lang, 'Cross-checked against official FFWC / BMD / DDM / USGS source.', 'সরকারি FFWC / BMD / DDM / USGS তথ্যের সাথে মিলিয়ে যাচাই করা হয়েছে।')}</span>
            </label>
            <label className="flex items-start gap-2 cursor-pointer">
              <input type="checkbox" checked={checkAreaTime} onChange={(e) => setCheckAreaTime(e.target.checked)} className="mt-0.5" />
              <span>{t(lang, 'Affected geography and timestamp are verified accurate.', 'আক্রান্ত এলাকা ও সময় সঠিকভাবে যাচাই করা হয়েছে।')}</span>
            </label>
            <label className="flex items-start gap-2 cursor-pointer">
              <input type="checkbox" checked={checkOfficer} onChange={(e) => setCheckOfficer(e.target.checked)} className="mt-0.5" />
              <span>{t(lang, 'Authorized duty officer approves public publication.', 'দায়িত্বপ্রাপ্ত কর্মকর্তা জনসমক্ষে প্রকাশের অনুমোদন দিচ্ছেন।')}</span>
            </label>
          </div>

          {publishFeedback && (
            <p className="text-xs font-medium text-[#2563EB] flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              {publishFeedback}
            </p>
          )}

          <button
            type="submit"
            disabled={!canPublish}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:bg-[#94A3B8] rounded-lg transition-colors"
          >
            <Plus className="w-4 h-4" />
            {t(lang, 'Publish Verified Alert', 'যাচাইকৃত সতর্কতা প্রকাশ করুন')}
          </button>
        </form>
      </div>
    </div>
  );
}
