import React from 'react';
import { ArrowRight } from 'lucide-react';
import type { HazardId, Language, MonitoringRegion, RiskAssessment } from '../../types/disaster';
import { HAZARD_VISUALS } from '../../data/bangladeshData';
import { formatRelativeMinutes, HAZARD_META, t } from '../../data/i18n';
import { DisasterImage, HazardIcon, ProvenanceLabel, RiskIndicator } from '../ui/Primitives';

interface HazardsDirectoryViewProps {
  lang: Language;
  selectedRegion: MonitoringRegion;
  assessments: RiskAssessment[];
  onOpenHazard: (hazard: HazardId) => void;
}

export function HazardsDirectoryView({
  lang,
  selectedRegion,
  assessments,
  onOpenHazard,
}: HazardsDirectoryViewProps) {
  return (
    <div className="space-y-6">
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-6">
        <h2 className="text-xl font-bold text-[#10243A]">
          {t(lang, 'Multi-Hazard Intelligence Modules', 'পাঁচটি দুর্যোগ বিশ্লেষণ মডিউল')}
        </h2>
        <p className="text-sm text-[#475569] mt-1">
          {t(
            lang,
            `Dedicated risk scoring, map layers, and preparedness protocols for ${selectedRegion.nameEn}.`,
            `${selectedRegion.nameBn} এলাকার জন্য পৃথক ঝুঁকি বিশ্লেষণ, মানচিত্র স্তর ও প্রস্তুতি নির্দেশিকা।`
          )}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {assessments.map((a) => {
          const meta = HAZARD_META[a.hazard];
          const visual = HAZARD_VISUALS[a.hazard];
          return (
            <article
              key={a.hazard}
              className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden flex flex-col"
            >
              <DisasterImage
                src={visual.src}
                alt={lang === 'bn' ? visual.altBn : visual.altEn}
                caption={lang === 'bn' ? visual.captionBn : visual.captionEn}
                hazard={a.hazard}
                className="w-full h-44 object-cover"
              />
              <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <HazardIcon hazard={a.hazard} className="w-4 h-4 text-[#2563EB]" />
                      <h3 className="text-base font-bold text-[#10243A]">
                        {lang === 'bn' ? meta.nameBn : meta.nameEn}
                      </h3>
                    </div>
                    <RiskIndicator level={a.riskLevel} lang={lang} />
                  </div>
                  <p className="text-sm text-[#475569] mt-2 leading-relaxed">
                    {lang === 'bn' ? a.summaryBn : a.summaryEn}
                  </p>
                  <p className="text-xs text-[#64748B] mt-2">
                    <strong className="text-[#10243A]">
                      {lang === 'bn' ? a.keyMetricLabelBn : a.keyMetricLabelEn}:
                    </strong>{' '}
                    <span className="font-mono-num">{a.keyMetricValue}</span>
                  </p>
                </div>

                <div className="pt-3 border-t border-[#F1F5F9] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs text-[#64748B]">
                    <ProvenanceLabel provenance={a.provenance} lang={lang} />
                    <span>·</span>
                    <span className="font-mono-num">{formatRelativeMinutes(a.freshnessMinutes, lang)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenHazard(a.hazard)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#10243A] hover:bg-[#1E3A5F] rounded-lg transition-colors whitespace-nowrap"
                  >
                    {t(lang, `Open ${meta.nameEn} Module`, `${meta.nameBn} মডিউল খুলুন`)}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
