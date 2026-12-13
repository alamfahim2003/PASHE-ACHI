import React, { useState } from 'react';
import type { DataProvenance, HazardId, IncidentStatus, Language, RiskLevel, SituationStatus } from '../../types/disaster';
import { RISK_LABELS, SITUATION_LABELS, t } from '../../data/i18n';
import {
  AlertTriangle,
  CloudRain,
  Flame,
  Info,
  Mountain,
  ShieldCheck,
  Waves,
  Wind,
  Activity,
} from 'lucide-react';

export function getRiskColors(level: RiskLevel): {
  text: string;
  dot: string;
  surface: string;
  border: string;
} {
  switch (level) {
    case 'LOW':
      return {
        text: 'text-[#15803D]',
        dot: 'bg-[#16A36A]',
        surface: 'bg-[#F0FDF4]',
        border: 'border-[#BBF7D0]',
      };
    case 'MODERATE':
      return {
        text: 'text-[#B45309]',
        dot: 'bg-[#F59E0B]',
        surface: 'bg-[#FFFBEB]',
        border: 'border-[#FDE68A]',
      };
    case 'HIGH':
      return {
        text: 'text-[#C2410C]',
        dot: 'bg-[#EA580C]',
        surface: 'bg-[#FFF7ED]',
        border: 'border-[#FED7AA]',
      };
    case 'SEVERE':
      return {
        text: 'text-[#DC2626]',
        dot: 'bg-[#DC2626]',
        surface: 'bg-[#FEF2F2]',
        border: 'border-[#FECACA]',
      };
    case 'CRITICAL':
      return {
        text: 'text-[#991B1B]',
        dot: 'bg-[#991B1B]',
        surface: 'bg-[#FEF2F2]',
        border: 'border-[#FCA5A5]',
      };
    default:
      return {
        text: 'text-[#475569]',
        dot: 'bg-[#94A3B8]',
        surface: 'bg-[#F8FAFC]',
        border: 'border-[#E2E8F0]',
      };
  }
}

export function RiskIndicator({
  level,
  lang,
  compact = false,
}: {
  level: RiskLevel;
  lang: Language;
  compact?: boolean;
}) {
  const styles = getRiskColors(level);
  const label = lang === 'bn' ? RISK_LABELS[level].bn : RISK_LABELS[level].en;
  return (
    <span
      className={`inline-flex items-center gap-1.5 font-semibold whitespace-nowrap shrink-0 ${
        compact ? 'text-xs' : 'text-xs px-2.5 py-1 rounded-md border'
      } ${styles.text} ${compact ? '' : `${styles.surface} ${styles.border}`}`}
    >
      <span className={`w-2 h-2 rounded-sm ${styles.dot}`} aria-hidden="true" />
      {label}
    </span>
  );
}

export function SituationBadge({ status, lang }: { status: SituationStatus; lang: Language }) {
  const map: Record<SituationStatus, { style: string; icon: React.ReactNode }> = {
    ALL_CLEAR: {
      style: 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]',
      icon: <ShieldCheck className="w-4 h-4 shrink-0" />,
    },
    MONITORING: {
      style: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]',
      icon: <Info className="w-4 h-4 shrink-0" />,
    },
    ELEVATED_RISK: {
      style: 'bg-[#FFF7ED] text-[#C2410C] border-[#FED7AA]',
      icon: <AlertTriangle className="w-4 h-4 shrink-0" />,
    },
    ACTIVE_EMERGENCY: {
      style: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]',
      icon: <AlertTriangle className="w-4 h-4 shrink-0" />,
    },
    INSUFFICIENT_DATA: {
      style: 'bg-[#F8FAFC] text-[#475569] border-[#CBD5E1]',
      icon: <Info className="w-4 h-4 shrink-0" />,
    },
  };
  const cfg = map[status];
  const label = lang === 'bn' ? SITUATION_LABELS[status].bn : SITUATION_LABELS[status].en;
  return (
    <div
      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-sm font-semibold whitespace-nowrap shrink-0 ${cfg.style}`}
    >
      {cfg.icon}
      <span>{label}</span>
    </div>
  );
}

export function ProvenanceLabel({ provenance, lang }: { provenance: DataProvenance; lang: Language }) {
  const labels: Record<DataProvenance, { en: string; bn: string; color: string }> = {
    live_observation: { en: 'Live Observation', bn: 'লাইভ পর্যবেক্ষণ', color: 'text-[#0891B2]' },
    official_forecast: { en: 'Official Forecast', bn: 'সরকারি পূর্বাভাস', color: 'text-[#2563EB]' },
    model_guidance: { en: 'Model Guidance', bn: 'মডেল বিশ্লেষণ', color: 'text-[#475569]' },
    historical: { en: 'Historical Reference', bn: 'ঐতিহাসিক তথ্য', color: 'text-[#64748B]' },
    demo: { en: 'Demo Mode Data', bn: 'ডেমো তথ্য', color: 'text-[#B45309]' },
    unavailable: { en: 'Feed Unavailable', bn: 'তথ্য অনুপলব্ধ', color: 'text-[#64748B]' },
  };
  const item = labels[provenance];
  return (
    <span className={`text-xs font-medium whitespace-nowrap ${item.color}`}>
      {lang === 'bn' ? item.bn : item.en}
    </span>
  );
}

export function IncidentStatusLabel({ status, lang }: { status: IncidentStatus; lang: Language }) {
  const map: Record<IncidentStatus, { bn: string; cls: string }> = {
    Submitted: { bn: 'জমা হয়েছে', cls: 'text-[#475569]' },
    'Under Review': { bn: 'পর্যালোচনাধীন', cls: 'text-[#B45309]' },
    Verified: { bn: 'যাচাইকৃত', cls: 'text-[#2563EB]' },
    Assigned: { bn: 'দল নির্ধারিত', cls: 'text-[#0891B2]' },
    'In Progress': { bn: 'কার্যক্রম চলমান', cls: 'text-[#C2410C]' },
    Resolved: { bn: 'সমাধান হয়েছে', cls: 'text-[#15803D]' },
    Rejected: { bn: 'বাতিল', cls: 'text-[#64748B]' },
  };
  return (
    <span className={`text-xs font-semibold whitespace-nowrap ${map[status].cls}`}>
      {lang === 'bn' ? map[status].bn : status}
    </span>
  );
}

export function HazardIcon({ hazard, className = 'w-4 h-4' }: { hazard: HazardId; className?: string }) {
  switch (hazard) {
    case 'flood':
      return <Waves className={className} />;
    case 'cyclone':
      return <Wind className={className} />;
    case 'earthquake':
      return <Activity className={className} />;
    case 'landslide':
      return <Mountain className={className} />;
    case 'fire':
      return <Flame className={className} />;
    default:
      return <CloudRain className={className} />;
  }
}

export function DisasterImage({
  src,
  alt,
  caption,
  hazard,
  className = 'w-full h-44 object-cover',
  containerClassName = '',
}: {
  src: string;
  alt: string;
  caption?: string;
  hazard: HazardId | 'hero';
  className?: string;
  containerClassName?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#E2E8F0] text-[#334155] p-4 ${containerClassName} ${className}`}
        role="img"
        aria-label={alt}
      >
        {hazard !== 'hero' && <HazardIcon hazard={hazard} className="w-7 h-7 mb-2 text-[#10243A]" />}
        <span className="text-xs font-medium text-center">{caption || alt}</span>
      </div>
    );
  }

  const fillsHeight = className.includes('h-full');

  return (
    <div className={`relative overflow-hidden bg-[#10243A]/10 ${fillsHeight ? 'w-full h-full' : ''} ${containerClassName}`}>
      <img
        src={src}
        alt={alt}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={className}
      />
      {caption && (
        <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-[#10243A]/85 via-[#10243A]/40 to-transparent px-3 py-2">
          <p className="text-[11px] font-medium text-white/95 truncate">{caption}</p>
        </div>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="bg-white border border-[#E2E8F0] rounded-xl p-8 text-center">
      <p className="text-sm font-semibold text-[#10243A]">{title}</p>
      <p className="text-sm text-[#64748B] mt-1 max-w-md mx-auto">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 inline-flex items-center justify-center px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors whitespace-nowrap"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function DisclaimerBanner({ lang }: { lang: Language }) {
  return (
    <div className="bg-white border border-[#E2E8F0] rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#475569]">
      <span>
        {t(
          lang,
          'Decision-support platform. Always verify official warnings from FFWC, BMD & DDM. In life-threatening emergencies call 999 or Fire Service 16163.',
          'এটি দুর্যোগ সিদ্ধান্ত-সহায়ক প্ল্যাটফর্ম। সর্বদা FFWC, BMD ও DDM-এর সরকারি সতর্কতা অনুসরণ করুন। জরুরি প্রয়োজনে ৯৯৯ বা ফায়ার সার্ভিস ১৬১৬৩ নম্বরে কল করুন।'
        )}
      </span>
      <span className="font-mono-num font-semibold text-[#10243A] whitespace-nowrap">
        999 · 16163 · 1090
      </span>
    </div>
  );
}
