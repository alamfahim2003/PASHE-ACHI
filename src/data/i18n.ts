import type { HazardId, Language, NavSectionId, RiskLevel, SituationStatus } from '../types/disaster';

export const HAZARD_META: Record<
  HazardId,
  { nameEn: string; nameBn: string; subtitleEn: string; subtitleBn: string }
> = {
  flood: {
    nameEn: 'Flood',
    nameBn: 'বন্যা',
    subtitleEn: 'River, flash & urban flood monitoring',
    subtitleBn: 'নদী, আকস্মিক ও নগর বন্যা পর্যবেক্ষণ',
  },
  cyclone: {
    nameEn: 'Cyclone',
    nameBn: 'ঘূর্ণিঝড়',
    subtitleEn: 'Coastal weather & shelter readiness',
    subtitleBn: 'উপকূলীয় আবহাওয়া ও আশ্রয়কেন্দ্র প্রস্তুতি',
  },
  earthquake: {
    nameEn: 'Earthquake',
    nameBn: 'ভূমিকম্প',
    subtitleEn: 'Verified USGS events & structural safety',
    subtitleBn: 'যাচাইকৃত ভূকম্পন তথ্য ও ভবন নিরাপত্তা',
  },
  landslide: {
    nameEn: 'Landslide',
    nameBn: 'ভূমিধস',
    subtitleEn: 'Hill slope susceptibility & rainfall triggers',
    subtitleBn: 'পাহাড়ি ঢালের ঝুঁকি ও ভারী বৃষ্টি বিশ্লেষণ',
  },
  fire: {
    nameEn: 'Fire',
    nameBn: 'অগ্নিকাণ্ড',
    subtitleEn: 'Building & factory incident coordination',
    subtitleBn: 'ভবন ও কারখানা অগ্নিকাণ্ড ব্যবস্থাপনা',
  },
};

export const RISK_LABELS: Record<RiskLevel, { en: string; bn: string }> = {
  LOW: { en: 'Low Risk', bn: 'নিম্ন ঝুঁকি' },
  MODERATE: { en: 'Moderate Risk', bn: 'মাঝারি ঝুঁকি' },
  HIGH: { en: 'High Risk', bn: 'উচ্চ ঝুঁকি' },
  SEVERE: { en: 'Severe Risk', bn: 'তীব্র ঝুঁকি' },
  CRITICAL: { en: 'Critical Risk', bn: 'অতি গুরুতর ঝুঁকি' },
  INSUFFICIENT_DATA: { en: 'Insufficient Data', bn: 'পর্যাপ্ত তথ্য নেই' },
};

export const SITUATION_LABELS: Record<SituationStatus, { en: string; bn: string }> = {
  ALL_CLEAR: { en: 'All Clear', bn: 'স্বাভাবিক পরিস্থিতি' },
  MONITORING: { en: 'Monitoring', bn: 'পর্যবেক্ষণাধীন' },
  ELEVATED_RISK: { en: 'Elevated Risk', bn: 'বর্ধিত ঝুঁকি' },
  ACTIVE_EMERGENCY: { en: 'Active Emergency', bn: 'সক্রিয় জরুরি অবস্থা' },
  INSUFFICIENT_DATA: { en: 'Insufficient Data', bn: 'তথ্য অসম্পূর্ণ' },
};

export const NAV_LABELS: Record<NavSectionId, { en: string; bn: string }> = {
  overview: { en: 'Overview', bn: 'সারসংক্ষেপ' },
  'live-monitoring': { en: 'Live Monitoring', bn: 'লাইভ পর্যবেক্ষণ' },
  map: { en: 'Disaster Map', bn: 'দুর্যোগ মানচিত্র' },
  hazards: { en: 'Hazard Intelligence', bn: 'দুর্যোগ বিশ্লেষণ' },
  'hazard-flood': { en: 'Flood Intelligence', bn: 'বন্যা বিশ্লেষণ' },
  'hazard-cyclone': { en: 'Cyclone Intelligence', bn: 'ঘূর্ণিঝড় বিশ্লেষণ' },
  'hazard-earthquake': { en: 'Earthquake Intelligence', bn: 'ভূমিকম্প বিশ্লেষণ' },
  'hazard-landslide': { en: 'Landslide Intelligence', bn: 'ভূমিধস বিশ্লেষণ' },
  'hazard-fire': { en: 'Fire Intelligence', bn: 'অগ্নিকাণ্ড বিশ্লেষণ' },
  'risk-assessment': { en: 'Risk Assessment', bn: 'ঝুঁকি মূল্যায়ন' },
  prevention: { en: 'Prevention', bn: 'প্রতিরোধ ও প্রস্তুতি' },
  'early-warnings': { en: 'Early Warnings', bn: 'আগাম সতর্কতা' },
  incidents: { en: 'Emergency Incidents', bn: 'জরুরি রিপোর্ট' },
  rescue: { en: 'Rescue Coordination', bn: 'উদ্ধার সমন্বয়' },
  shelters: { en: 'Shelters & Resources', bn: 'আশ্রয়কেন্দ্র ও সম্পদ' },
  recovery: { en: 'Recovery & Reports', bn: 'পুনর্বাসন ও প্রতিবেদন' },
  'relief-portal': { en: 'My Assistance', bn: 'আমার সহায়তা' },
  'relief-district': { en: 'District Relief Ops', bn: 'জেলা ত্রাণ কার্যক্রম' },
  'relief-allocation': { en: 'Inventory & Allocation', bn: 'মজুদ ও স্মার্ট বরাদ্দ' },
  'relief-distribution': { en: 'Distribution Tracking', bn: 'ত্রাণ বিতরণ ট্র্যাকিং' },
  'relief-ngo': { en: 'NGO & Donor Portal', bn: 'এনজিও ও দাতা পোর্টাল' },
  'relief-map': { en: 'Relief Operations Map', bn: 'ত্রাণ কার্যক্রম মানচিত্র' },
  'relief-admin': { en: 'Relief Analytics & Audit', bn: 'ত্রাণ বিশ্লেষণ ও অডিট' },
  assistant: { en: 'AI Assistant', bn: 'এআই সহায়তা' },
  'help-safety': { en: 'Help & Safety', bn: 'নিরাপত্তা নির্দেশিকা' },
  settings: { en: 'Settings', bn: 'সেটিংস ও ডেটা' },
};

export function t(lang: Language, en: string, bn: string): string {
  return lang === 'bn' ? bn : en;
}

export function formatRelativeMinutes(minutes: number | null, lang: Language): string {
  if (minutes === null) return lang === 'bn' ? 'সময় অনুপলব্ধ' : 'Timestamp unavailable';
  if (minutes < 1) return lang === 'bn' ? 'এইমাত্র হালনাগাদ' : 'Updated just now';
  if (minutes < 60) return lang === 'bn' ? `${minutes} মিনিট আগে` : `${minutes}m ago`;
  const hrs = Math.floor(minutes / 60);
  if (hrs < 24) return lang === 'bn' ? `${hrs} ঘণ্টা আগে` : `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return lang === 'bn' ? `${days} দিন আগে` : `${days}d ago`;
}
