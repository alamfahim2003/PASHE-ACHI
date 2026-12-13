import type {
  DataProvenance,
  EmergencyIncident,
  HazardId,
  LiveWeatherTelemetry,
  MonitoringRegion,
  RiskAssessment,
  RiskLevel,
  SeismicEvent,
  SituationStatus,
} from '../types/disaster';

export const RISK_SEVERITY_ORDER: Record<RiskLevel, number> = {
  INSUFFICIENT_DATA: 0,
  LOW: 1,
  MODERATE: 2,
  HIGH: 3,
  SEVERE: 4,
  CRITICAL: 5,
};

export function scoreToRiskLevel(score: number | null): RiskLevel {
  if (score === null || Number.isNaN(score)) return 'INSUFFICIENT_DATA';
  if (score >= 85) return 'CRITICAL';
  if (score >= 68) return 'SEVERE';
  if (score >= 48) return 'HIGH';
  if (score >= 25) return 'MODERATE';
  return 'LOW';
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(earthRadiusKm * c * 10) / 10;
}

export function computeFreshnessMinutes(isoTime: string | null | undefined, nowMs = Date.now()): number | null {
  if (!isoTime) return null;
  const parsed = Date.parse(isoTime);
  if (Number.isNaN(parsed)) return null;
  return Math.max(0, Math.round((nowMs - parsed) / 60000));
}

export function evaluateFloodRisk(
  region: MonitoringRegion,
  weather: LiveWeatherTelemetry | null,
  activeFloodIncidents: EmergencyIncident[]
): RiskAssessment {
  const nowIso = new Date().toISOString();
  if (!weather || (weather.rainfall24hMm === null && weather.riverDischargeM3s === null)) {
    return {
      hazard: 'flood',
      regionId: region.id,
      regionNameEn: region.nameEn,
      regionNameBn: region.nameBn,
      riskLevel: 'INSUFFICIENT_DATA',
      score: null,
      assessedAt: nowIso,
      dataSource: 'Open-Meteo / GloFAS / FFWC',
      provenance: 'unavailable',
      freshnessMinutes: null,
      confidence: 'Unavailable',
      summaryEn: 'Live rainfall and river discharge telemetry is currently unavailable for this area.',
      summaryBn: 'এই এলাকার জন্য লাইভ বৃষ্টিপাত ও নদীর প্রবাহ তথ্য এই মুহূর্তে পাওয়া যাচ্ছে না।',
      explanationEn: 'Risk cannot be scored without verified hydrometeorological readings. Follow FFWC bulletins directly.',
      explanationBn: 'যাচাইকৃত বৃষ্টিপাত ও নদীর পানির তথ্য ছাড়া ঝুঁকি নির্ধারণ করা হয় না। সরাসরি FFWC বুলেটিন অনুসরণ করুন।',
      recommendedActionEn: 'Check official FFWC Bangladesh river bulletins and keep emergency contacts ready.',
      recommendedActionBn: 'সরকারি FFWC বাংলাদেশের নদ-নদীর বুলেটিন দেখুন এবং জরুরি নম্বর প্রস্তুত রাখুন।',
      keyMetricLabelEn: '24h Rainfall / Discharge',
      keyMetricLabelBn: '২৪ ঘণ্টায় বৃষ্টি / প্রবাহ',
      keyMetricValue: 'Unavailable',
      factors: [],
    };
  }

  const rain24 = weather.rainfall24hMm ?? 0;
  const rain72 = weather.rainfall72hMm ?? rain24;
  const discharge = weather.riverDischargeM3s ?? 0;
  const median = weather.riverDischargeMedianM3s && weather.riverDischargeMedianM3s > 0
    ? weather.riverDischargeMedianM3s
    : null;
  const dischargeRatio = median ? discharge / median : 1;
  const verifiedReports = activeFloodIncidents.filter((i) => i.status === 'Verified' || i.status === 'In Progress').length;
  const basinExposureBonus = region.primaryHazards.includes('flood') ? 14 : 4;

  const rainScore = Math.min(40, rain24 * 0.45 + rain72 * 0.12);
  const riverScore = median ? Math.min(35, Math.max(0, (dischargeRatio - 0.8) * 32)) : 8;
  const incidentScore = Math.min(18, verifiedReports * 9);
  const rawScore = Math.min(100, Math.round(rainScore + riverScore + incidentScore + basinExposureBonus));
  const riskLevel = scoreToRiskLevel(rawScore);

  const summaryByLevel: Record<Exclude<RiskLevel, 'INSUFFICIENT_DATA'>, { en: string; bn: string; actionEn: string; actionBn: string }> = {
    LOW: {
      en: `Monitored river flow and rainfall in ${region.nameEn} remain within normal seasonal range.`,
      bn: `${region.nameBn} এলাকায় নদীর প্রবাহ ও বৃষ্টিপাত স্বাভাবিক মৌসুমি সীমার মধ্যে রয়েছে।`,
      actionEn: 'Review nearest flood shelter locations and keep dry documents sealed.',
      actionBn: 'নিকটস্থ আশ্রয়কেন্দ্রের অবস্থান জেনে রাখুন ও প্রয়োজনীয় কাগজপত্র নিরাপদ রাখুন।',
    },
    MODERATE: {
      en: `Moderate rainfall accumulation detected in ${region.nameEn}; low-lying drainage areas need monitoring.`,
      bn: `${region.nameBn} এলাকায় মাঝারি বৃষ্টিপাত রেকর্ড হয়েছে; নিচু ও জলাবদ্ধতা-প্রবণ এলাকায় নজরদারি প্রয়োজন।`,
      actionEn: 'Clear local drainage paths and monitor FFWC water-level updates every 6 hours.',
      actionBn: 'স্থানীয় পানি নিষ্কাশন পথ পরিষ্কার রাখুন এবং প্রতি ৬ ঘণ্টায় FFWC আপডেট দেখুন।',
    },
    HIGH: {
      en: `Elevated rainfall and rising river discharge in ${region.riverBasinEn}; flash or bank flooding possible.`,
      bn: `${region.riverBasinBn} অববাহিকায় ভারী বৃষ্টি ও পানির প্রবাহ বাড়ছে; নিচু এলাকায় প্লাবনের ঝুঁকি রয়েছে।`,
      actionEn: 'Move livestock, dry food, and medical supplies to higher ground; prepare family evacuation kit.',
      actionBn: 'গবাদিপশু, শুকনো খাবার ও ওষুধ উঁচু স্থানে সরান এবং আশ্রয়কেন্দ্রে যাওয়ার প্রস্তুতি নিন।',
    },
    SEVERE: {
      en: `Sustained heavy rainfall and high river discharge indicate severe flood exposure across ${region.nameEn}.`,
      bn: `${region.nameBn} এলাকায় টানা ভারী বৃষ্টি ও উচ্চ নদী প্রবাহের কারণে তীব্র বন্যার ঝুঁকি তৈরি হয়েছে।`,
      actionEn: 'Relocate vulnerable household members to verified shelters before dark; avoid flooded roads.',
      actionBn: 'সন্ধ্যার আগেই শিশু, বয়স্ক ও ঝুঁকিপূর্ণ সদস্যদের যাচাইকৃত আশ্রয়কেন্দ্রে নিয়ে যান।',
    },
    CRITICAL: {
      en: `Critical hydrological indicators and verified ground reports in ${region.nameEn} require immediate protective action.`,
      bn: `${region.nameBn} এলাকায় অতি ঝুঁকিপূর্ণ পানি প্রবাহ ও যাচাইকৃত মাঠ রিপোর্ট পাওয়া গেছে; দ্রুত নিরাপদ স্থানে যান।`,
      actionEn: 'Evacuate immediately to elevated shelters and contact local administration or 999 if stranded.',
      actionBn: 'অবিলম্বে উঁচু আশ্রয়কেন্দ্রে আশ্রয় নিন এবং আটকে পড়লে স্থানীয় প্রশাসন বা ৯৯৯-এ যোগাযোগ করুন।',
    },
  };

  const copy = summaryByLevel[riskLevel as Exclude<RiskLevel, 'INSUFFICIENT_DATA'>];

  return {
    hazard: 'flood',
    regionId: region.id,
    regionNameEn: region.nameEn,
    regionNameBn: region.nameBn,
    riskLevel,
    score: rawScore,
    assessedAt: nowIso,
    dataSource: weather.source,
    provenance: weather.provenance,
    freshnessMinutes: computeFreshnessMinutes(weather.fetchedAt),
    confidence: weather.provenance === 'live_observation' || weather.provenance === 'model_guidance' ? 'Moderate' : 'Low',
    summaryEn: copy.en,
    summaryBn: copy.bn,
    explanationEn: `Calculated from 24h rainfall (${rain24.toFixed(1)} mm), 72h total (${rain72.toFixed(1)} mm), GloFAS river discharge (${discharge.toFixed(0)} m³/s), and ${verifiedReports} verified local reports. Model guidance only — verify against FFWC official danger levels.`,
    explanationBn: `২৪ ঘণ্টার বৃষ্টিপাত (${rain24.toFixed(1)} মি.মি.), ৭২ ঘণ্টার মোট বৃষ্টি (${rain72.toFixed(1)} মি.মি.), GloFAS নদী প্রবাহ (${discharge.toFixed(0)} ঘনমি./সে.) এবং ${verifiedReports}টি যাচাইকৃত রিপোর্টের ভিত্তিতে নির্ধারিত। এটি সহায়ক মডেল তথ্য—সরকারি FFWC বিপৎসীমা যাচাই করুন।`,
    recommendedActionEn: copy.actionEn,
    recommendedActionBn: copy.actionBn,
    keyMetricLabelEn: '24h Rain / River Flow',
    keyMetricLabelBn: '২৪ ঘণ্টার বৃষ্টি / প্রবাহ',
    keyMetricValue: `${rain24.toFixed(1)} mm · ${discharge > 0 ? `${Math.round(discharge)} m³/s` : 'N/A'}`,
    factors: [
      { nameEn: '24h Precipitation', nameBn: '২৪ ঘণ্টায় বৃষ্টিপাত', value: `${rain24.toFixed(1)} mm`, impact: rain24 >= 50 ? 'high' : rain24 >= 20 ? 'moderate' : 'low' },
      { nameEn: 'GloFAS Discharge', nameBn: 'GloFAS নদী প্রবাহ', value: discharge > 0 ? `${Math.round(discharge)} m³/s` : 'Unavailable', impact: dischargeRatio >= 1.5 ? 'high' : dischargeRatio >= 1.15 ? 'moderate' : 'low' },
      { nameEn: 'Verified Reports', nameBn: 'যাচাইকৃত রিপোর্ট', value: `${verifiedReports}`, impact: verifiedReports >= 2 ? 'high' : verifiedReports === 1 ? 'moderate' : 'low' },
    ],
  };
}

export function evaluateCycloneRisk(
  region: MonitoringRegion,
  weather: LiveWeatherTelemetry | null
): RiskAssessment {
  const nowIso = new Date().toISOString();
  if (!weather || weather.windSpeedKmh === null) {
    return {
      hazard: 'cyclone',
      regionId: region.id,
      regionNameEn: region.nameEn,
      regionNameBn: region.nameBn,
      riskLevel: 'INSUFFICIENT_DATA',
      score: null,
      assessedAt: nowIso,
      dataSource: 'BMD / Open-Meteo Coastal Marine',
      provenance: 'unavailable',
      freshnessMinutes: null,
      confidence: 'Unavailable',
      summaryEn: 'Live coastal wind and barometric data is currently unavailable. No official storm track verified.',
      summaryBn: 'উপকূলীয় বাতাস ও বায়ুচাপের লাইভ তথ্য এই মুহূর্তে পাওয়া যাচ্ছে না। কোনো সরকারি ঘূর্ণিঝড় গতিপথ নিশ্চিত হয়নি।',
      explanationEn: 'Pashe Achi AI never invents cyclone tracks. Check Bangladesh Meteorological Department (BMD) special weather bulletins.',
      explanationBn: 'পাশে আছি এআই কখনোই অনুমাননির্ভর ঘূর্ণিঝড়ের গতিপথ তৈরি করে না। আবহাওয়া অধিদপ্তরের (BMD) বিশেষ বুলেটিন দেখুন।',
      recommendedActionEn: 'Monitor BMD Warning Signals (1–10) and keep coastal radio/SMS alerts enabled.',
      recommendedActionBn: 'আবহাওয়া অধিদপ্তরের সংকেত (১–১০) অনুসরণ করুন এবং উপকূলীয় সতর্কতা চালু রাখুন।',
      keyMetricLabelEn: 'Wind / Pressure',
      keyMetricLabelBn: 'বাতাস / বায়ুচাপ',
      keyMetricValue: 'Unavailable',
      factors: [],
    };
  }

  const wind = weather.windSpeedKmh;
  const gust = weather.windGustKmh ?? wind;
  const pressure = weather.surfacePressureHpa ?? 1012;
  const coastalWeight =
    region.coastalExposure === 'Very High' ? 22 : region.coastalExposure === 'High' ? 14 : region.coastalExposure === 'Moderate' ? 6 : 0;

  const windScore = Math.min(45, Math.max(0, (gust - 20) * 0.75));
  const pressureDropScore = pressure < 1005 ? Math.min(35, (1005 - pressure) * 2.2) : 0;
  const rawScore = Math.min(100, Math.round(windScore + pressureDropScore + coastalWeight * (wind > 35 ? 1 : 0.45)));
  const riskLevel = scoreToRiskLevel(rawScore);

  const isStormWatch = gust >= 62 || pressure < 998;

  return {
    hazard: 'cyclone',
    regionId: region.id,
    regionNameEn: region.nameEn,
    regionNameBn: region.nameBn,
    riskLevel,
    score: rawScore,
    assessedAt: nowIso,
    dataSource: `${weather.source} (Check BMD Official Signals)`,
    provenance: weather.provenance,
    freshnessMinutes: computeFreshnessMinutes(weather.fetchedAt),
    confidence: weather.provenance === 'live_observation' || weather.provenance === 'model_guidance' ? 'Moderate' : 'Low',
    summaryEn: isStormWatch
      ? `Strong wind gusts (${Math.round(gust)} km/h) and lowered pressure (${Math.round(pressure)} hPa) observed near ${region.nameEn}. Verify BMD signal.`
      : `No active official cyclone landfall track reported for ${region.nameEn}; coastal wind gusts at ${Math.round(gust)} km/h.`,
    summaryBn: isStormWatch
      ? `${region.nameBn} এলাকায় তীব্র ঝোড়ো হাওয়া (${Math.round(gust)} কিমি/ঘণ্টা) ও নিম্ন বায়ুচাপ (${Math.round(pressure)} hPa) লক্ষ্য করা গেছে। BMD সংকেত যাচাই করুন।`
      : `${region.nameBn} এলাকার জন্য কোনো সরকারি ঘূর্ণিঝড় গতিপথ সক্রিয় নেই; বাতাসের গতি ${Math.round(gust)} কিমি/ঘণ্টা।`,
    explanationEn: `Derived from coastal exposure (${region.coastalExposure}), surface wind (${Math.round(wind)} km/h), gusts (${Math.round(gust)} km/h), and barometric pressure (${Math.round(pressure)} hPa). Official cyclone tracks are only displayed when published by BMD/RSMC.`,
    explanationBn: `উপকূলীয় ঝুঁকি (${region.coastalExposure}), বাতাসের গতি (${Math.round(wind)} কিমি/ঘণ্টা), দমকা হাওয়া (${Math.round(gust)} কিমি/ঘণ্টা) ও বায়ুচাপ (${Math.round(pressure)} hPa) বিশ্লেষণে নির্ধারিত। সরকারি BMD/RSMC বুলেটিন ছাড়া কোনো ঘূর্ণিঝড়ের গতিপথ দেখানো হয় না।`,
    recommendedActionEn: isStormWatch
      ? 'Follow BMD official warning signal immediately, secure roofs/boats, and identify nearest multi-purpose cyclone shelter.'
      : 'Maintain coastal preparedness kit, verify nearest cyclone shelter route, and monitor BMD weather bulletins.',
    recommendedActionBn: isStormWatch
      ? 'অবিলম্বে BMD সতর্কতা সংকেত অনুসরণ করুন, নৌকা ও ঘর সুরক্ষিত করুন এবং নিকটস্থ ঘূর্ণিঝড় আশ্রয়কেন্দ্র চিনে রাখুন।'
      : 'উপকূলীয় জরুরি ব্যাগ প্রস্তুত রাখুন, নিকটস্থ ঘূর্ণিঝড় আশ্রয়কেন্দ্র জেনে রাখুন এবং BMD বুলেটিন দেখুন।',
    keyMetricLabelEn: 'Wind Gust / Pressure',
    keyMetricLabelBn: 'দমকা হাওয়া / বায়ুচাপ',
    keyMetricValue: `${Math.round(gust)} km/h · ${Math.round(pressure)} hPa`,
    factors: [
      { nameEn: 'Wind Gusts', nameBn: 'দমকা বাতাস', value: `${Math.round(gust)} km/h`, impact: gust >= 60 ? 'high' : gust >= 38 ? 'moderate' : 'low' },
      { nameEn: 'Surface Pressure', nameBn: 'বায়ুচাপ', value: `${Math.round(pressure)} hPa`, impact: pressure < 998 ? 'high' : pressure < 1006 ? 'moderate' : 'low' },
      { nameEn: 'Coastal Exposure', nameBn: 'উপকূলীয় সংবেদনশীলতা', value: region.coastalExposure, impact: region.coastalExposure === 'Very High' ? 'high' : region.coastalExposure === 'High' ? 'moderate' : 'low' },
    ],
  };
}

export function evaluateEarthquakeRisk(
  region: MonitoringRegion,
  events: SeismicEvent[],
  usgsAvailable: boolean
): RiskAssessment {
  const nowIso = new Date().toISOString();
  if (!usgsAvailable && events.length === 0) {
    return {
      hazard: 'earthquake',
      regionId: region.id,
      regionNameEn: region.nameEn,
      regionNameBn: region.nameBn,
      riskLevel: 'INSUFFICIENT_DATA',
      score: null,
      assessedAt: nowIso,
      dataSource: 'USGS FDSN / BNBC Seismic Zoning',
      provenance: 'unavailable',
      freshnessMinutes: null,
      confidence: 'Unavailable',
      summaryEn: 'Live USGS seismic feed could not be reached. Earthquake timing cannot be predicted; maintain structural readiness.',
      summaryBn: 'USGS ভূমিকম্প লাইভ ফিডে সংযোগ পাওয়া যায়নি। ভূমিকম্পের পূর্বাভাস দেওয়া সম্ভব নয়; ভবনের নিরাপত্তা প্রস্তুতি বজায় রাখুন।',
      explanationEn: 'Earthquakes cannot be predicted in advance. Vulnerability awareness relies on BNBC seismic zone mapping and verified post-event telemetry.',
      explanationBn: 'ভূমিকম্পের সুনির্দিষ্ট সময় বা স্থান পূর্বাভাস দেওয়া যায় না। BNBC সিসমিক জোন ও যাচাইকৃত ভূমিকম্প তথ্যের ভিত্তিতে প্রস্তুতি নিতে হবে।',
      recommendedActionEn: 'Practice Drop-Cover-Hold On and inspect gas/electrical shutoff valves.',
      recommendedActionBn: 'বসে পড়ুন-আশ্রয় নিন-ধরে রাখুন অনুশীলন করুন এবং গ্যাস ও বিদ্যুৎ সংযোগ বন্ধের সুইচ চিনে রাখুন।',
      keyMetricLabelEn: 'BNBC Zone / Recent Events',
      keyMetricLabelBn: 'BNBC জোন / সাম্প্রতিক ঘটনা',
      keyMetricValue: `${region.seismicZone} · Feed Offline`,
      factors: [],
    };
  }

  const nearbyEvents = events
    .map((e) => ({
      ...e,
      distanceKm: haversineDistanceKm(region.lat, region.lng, e.lat, e.lng),
    }))
    .sort((a, b) => b.magnitude - a.magnitude);

  const recentStrong = nearbyEvents.find((e) => e.distanceKm <= 250 && e.magnitude >= 4.5);
  const zoneBase =
    region.seismicZone.startsWith('Zone 4')
      ? 42
      : region.seismicZone.startsWith('Zone 3')
        ? 30
        : region.seismicZone.startsWith('Zone 2')
          ? 20
          : 12;

  const eventBoost = recentStrong
    ? Math.min(45, Math.round((recentStrong.magnitude - 3.5) * 18))
    : nearbyEvents.some((e) => e.distanceKm <= 300)
      ? 10
      : 0;

  const rawScore = Math.min(100, zoneBase + eventBoost);
  const riskLevel = scoreToRiskLevel(rawScore);
  const latest = nearbyEvents[0];

  return {
    hazard: 'earthquake',
    regionId: region.id,
    regionNameEn: region.nameEn,
    regionNameBn: region.nameBn,
    riskLevel,
    score: rawScore,
    assessedAt: nowIso,
    dataSource: latest ? latest.source : 'USGS FDSN & BNBC 2020 Seismic Zones',
    provenance: latest ? latest.provenance : 'live_observation',
    freshnessMinutes: latest ? computeFreshnessMinutes(latest.timeIso) : 0,
    confidence: 'High',
    summaryEn: recentStrong
      ? `Verified M${recentStrong.magnitude.toFixed(1)} seismic event detected ${recentStrong.distanceKm} km away. Monitor for aftershocks and check building cracks.`
      : `${region.nameEn} lies in ${region.seismicZone}. ${nearbyEvents.length} verified regional tremors logged in last 30 days (no prediction claimed).`,
    summaryBn: recentStrong
      ? `${recentStrong.distanceKm} কিমি দূরে M${recentStrong.magnitude.toFixed(1)} মাত্রার যাচাইকৃত ভূমিকম্প রেকর্ড হয়েছে। আফটারশক ও ভবনের ফাটল পরীক্ষা করুন।`
      : `${region.nameBn} এলাকা ${region.seismicZone}-এ অবস্থিত। গত ৩০ দিনে আঞ্চলিকভাবে ${nearbyEvents.length}টি ভূকম্পন রেকর্ড হয়েছে (কোনো পূর্বাভাস দাবি করা হয় না)।`,
    explanationEn: `Reflects baseline structural seismic exposure (${region.seismicZone}) and verified USGS post-event recordings within 500 km. Pashe Achi AI never predicts future earthquake times or epicenters.`,
    explanationBn: `ভিত্তিগত ভূমিকম্প ঝুঁকি জোন (${region.seismicZone}) ও ৫০০ কিমি ব্যাসার্ধে USGS যাচাইকৃত ভূকম্পন রেকর্ডের ভিত্তিতে প্রদর্শিত। ভবিষ্যৎ ভূমিকম্পের সময় বা স্থান পূর্বাভাস দেওয়া সম্ভব নয়।`,
    recommendedActionEn: recentStrong
      ? 'Inspect load-bearing columns for diagonal cracks, stay clear of damaged masonry, and report structural hazards.'
      : 'Secure heavy shelves, identify safe open assembly grounds, and keep a 72-hour emergency grab bag.',
    recommendedActionBn: recentStrong
      ? 'ভবনের পিলার ও দেয়ালে বড় ফাটল আছে কিনা পরীক্ষা করুন, ক্ষতিগ্রস্ত অংশ থেকে দূরে থাকুন এবং ঝুঁকি রিপোর্ট করুন।'
      : 'ভারী আসবাবপত্র দেয়ালে আটকে রাখুন, কাছের খোলা মাঠ চিনে রাখুন এবং ৭২ ঘণ্টার জরুরি ব্যাগ প্রস্তুত রাখুন।',
    keyMetricLabelEn: 'BNBC Seismic Zone',
    keyMetricLabelBn: 'BNBC ভূমিকম্প জোন',
    keyMetricValue: latest ? `${region.seismicZone} · Max M${latest.magnitude.toFixed(1)}` : region.seismicZone,
    factors: [
      { nameEn: 'Seismic Zone (BNBC)', nameBn: 'সিসমিক জোন (BNBC)', value: region.seismicZone, impact: region.seismicZone.includes('4') ? 'high' : region.seismicZone.includes('3') ? 'moderate' : 'low' },
      { nameEn: '30-Day Regional Events', nameBn: '৩০ দিনে আঞ্চলিক ভূকম্পন', value: `${nearbyEvents.length} verified`, impact: recentStrong ? 'high' : nearbyEvents.length > 3 ? 'moderate' : 'low' },
      { nameEn: 'Largest Recorded', nameBn: 'সর্বোচ্চ মাত্রা', value: latest ? `M${latest.magnitude.toFixed(1)} (${latest.depthKm} km)` : 'None >= M2.5', impact: latest && latest.magnitude >= 5 ? 'high' : latest && latest.magnitude >= 4 ? 'moderate' : 'low' },
    ],
  };
}

export function evaluateLandslideRisk(
  region: MonitoringRegion,
  weather: LiveWeatherTelemetry | null
): RiskAssessment {
  const nowIso = new Date().toISOString();
  if (!weather || weather.rainfall72hMm === null) {
    return {
      hazard: 'landslide',
      regionId: region.id,
      regionNameEn: region.nameEn,
      regionNameBn: region.nameBn,
      riskLevel: 'INSUFFICIENT_DATA',
      score: null,
      assessedAt: nowIso,
      dataSource: 'Open-Meteo Rainfall / Hill Terrain Index',
      provenance: 'unavailable',
      freshnessMinutes: null,
      confidence: 'Unavailable',
      summaryEn: '72-hour cumulative rainfall data unavailable for hillside saturation analysis.',
      summaryBn: 'পাহাড়ি মাটির আর্দ্রতা বিশ্লেষণের জন্য ৭২ ঘণ্টার বৃষ্টিপাতের তথ্য পাওয়া যাচ্ছে না।',
      explanationEn: 'Rainfall-triggered landslide assessment requires antecedent 72-hour rainfall readings.',
      explanationBn: 'বৃষ্টিজনিত ভূমিধস মূল্যায়নের জন্য গত ৭২ ঘণ্টার বৃষ্টিপাতের তথ্য প্রয়োজন।',
      recommendedActionEn: 'Avoid living or sheltering directly below steep cut slopes during heavy monsoon rain.',
      recommendedActionBn: 'ভারী বর্ষণে খাড়া পাহাড়ের পাদদেশে বসবাস বা অবস্থান করা থেকে বিরত থাকুন।',
      keyMetricLabelEn: '72h Rain / Terrain',
      keyMetricLabelBn: '৭২ ঘণ্টার বৃষ্টি / ঢাল',
      keyMetricValue: 'Unavailable',
      factors: [],
    };
  }

  const rain72 = weather.rainfall72hMm;
  const rain24 = weather.rainfall24hMm ?? 0;
  const terrainFactor =
    region.slopeSusceptibility === 'Very High'
      ? 1.0
      : region.slopeSusceptibility === 'High'
        ? 0.78
        : region.slopeSusceptibility === 'Moderate'
          ? 0.4
          : 0.12;

  const baseTerrainScore =
    region.slopeSusceptibility === 'Very High'
      ? 34
      : region.slopeSusceptibility === 'High'
        ? 24
        : region.slopeSusceptibility === 'Moderate'
          ? 12
          : 5;

  const rainTriggerScore = Math.min(66, (rain72 * 0.42 + rain24 * 0.5) * terrainFactor);
  const rawScore = Math.min(100, Math.round(baseTerrainScore + rainTriggerScore));
  const riskLevel = scoreToRiskLevel(rawScore);

  return {
    hazard: 'landslide',
    regionId: region.id,
    regionNameEn: region.nameEn,
    regionNameBn: region.nameBn,
    riskLevel,
    score: rawScore,
    assessedAt: nowIso,
    dataSource: `${weather.source} + CHT/Sylhet Slope Susceptibility`,
    provenance: weather.provenance,
    freshnessMinutes: computeFreshnessMinutes(weather.fetchedAt),
    confidence: region.slopeSusceptibility === 'Very High' || region.slopeSusceptibility === 'High' ? 'Moderate' : 'High',
    summaryEn:
      region.slopeSusceptibility === 'Low'
        ? `Flat alluvial terrain in ${region.nameEn} has low natural landslide susceptibility; monitor riverbank erosion instead.`
        : `Hillside susceptibility is ${region.slopeSusceptibility} in ${region.nameEn} with ${rain72.toFixed(1)} mm 72h rainfall accumulation.`,
    summaryBn:
      region.slopeSusceptibility === 'Low'
        ? `${region.nameBn} সমতল এলাকায় ভূমিধসের প্রাকৃতিক ঝুঁকি কম; নদী ভাঙনের দিকে নজর রাখুন।`
        : `${region.nameBn} পাহাড়ি অঞ্চলে ভূমিধস প্রবণতা ${region.slopeSusceptibility} এবং গত ৭২ ঘণ্টায় ${rain72.toFixed(1)} মি.মি. বৃষ্টি হয়েছে।`,
    explanationEn: `Combines slope susceptibility (${region.slopeSusceptibility}) with 72-hour antecedent rainfall (${rain72.toFixed(1)} mm) and 24h intensity (${rain24.toFixed(1)} mm). Sustained >100 mm/72h on steep cut slopes significantly raises failure potential.`,
    explanationBn: `পাহাড়ের ঢালের সংবেদনশীলতা (${region.slopeSusceptibility}) ও ৭২ ঘণ্টার মোট বৃষ্টিপাত (${rain72.toFixed(1)} মি.মি.) সমন্বয়ে মূল্যায়িত। খাড়া পাহাড়ে ৭২ ঘণ্টায় ১০০ মি.মি.-এর বেশি বৃষ্টি ভূমিধসের ঝুঁকি বাড়ায়।`,
    recommendedActionEn:
      riskLevel === 'HIGH' || riskLevel === 'SEVERE' || riskLevel === 'CRITICAL'
        ? 'Evacuate homes below steep unconsolidated slopes immediately; watch for muddy runoff, tilting trees, or new soil cracks.'
        : 'Keep hillside drainage channels unblocked, avoid hill-cutting, and review early evacuation routes.',
    recommendedActionBn:
      riskLevel === 'HIGH' || riskLevel === 'SEVERE' || riskLevel === 'CRITICAL'
        ? 'খাড়া পাহাড়ের নিচের বসতি দ্রুত নিরাপদ আশ্রয়কেন্দ্রে সরিয়ে নিন; ঘোলা পানি, হেলে পড়া গাছ বা মাটিতে ফাটল দেখলে সতর্ক হোন।'
        : 'পাহাড়ি পানির নালা পরিষ্কার রাখুন, পাহাড় কাটা থেকে বিরত থাকুন এবং নিরাপদ আশ্রয় পথ জেনে রাখুন।',
    keyMetricLabelEn: '72h Rain / Slope',
    keyMetricLabelBn: '৭২ ঘণ্টার বৃষ্টি / ঢাল',
    keyMetricValue: `${rain72.toFixed(1)} mm · ${region.slopeSusceptibility}`,
    factors: [
      { nameEn: 'Terrain Susceptibility', nameBn: 'ভূমির ঢাল প্রবণতা', value: region.slopeSusceptibility, impact: region.slopeSusceptibility === 'Very High' ? 'high' : region.slopeSusceptibility === 'High' ? 'moderate' : 'low' },
      { nameEn: '72h Antecedent Rain', nameBn: '৭২ ঘণ্টার মোট বৃষ্টি', value: `${rain72.toFixed(1)} mm`, impact: rain72 >= 100 ? 'high' : rain72 >= 45 ? 'moderate' : 'low' },
      { nameEn: '24h Intensity', nameBn: '২৪ ঘণ্টার বৃষ্টি', value: `${rain24.toFixed(1)} mm`, impact: rain24 >= 50 ? 'high' : rain24 >= 20 ? 'moderate' : 'low' },
    ],
  };
}

export function evaluateFireRisk(
  region: MonitoringRegion,
  incidents: EmergencyIncident[]
): RiskAssessment {
  const nowIso = new Date().toISOString();
  const regionFireIncidents = incidents.filter(
    (inc) => inc.hazard === 'fire' && inc.regionId === region.id && inc.status !== 'Resolved' && inc.status !== 'Rejected'
  );
  const allActiveFires = incidents.filter(
    (inc) => inc.hazard === 'fire' && inc.status !== 'Resolved' && inc.status !== 'Rejected'
  );
  const verifiedRegionFires = regionFireIncidents.filter(
    (inc) => inc.status === 'Verified' || inc.status === 'Assigned' || inc.status === 'In Progress'
  );

  const urbanDensityBase = region.primaryHazards.includes('fire') ? 32 : 18;
  const severityBonus = verifiedRegionFires.reduce((sum, inc) => {
    if (inc.severity === 'CRITICAL') return sum + 20;
    if (inc.severity === 'SEVERE') return sum + 14;
    if (inc.severity === 'HIGH') return sum + 8;
    return sum + 4;
  }, 0);
  const incidentScore = verifiedRegionFires.length * 28 + severityBonus + (regionFireIncidents.length - verifiedRegionFires.length) * 14;
  const rawScore = Math.min(100, urbanDensityBase + incidentScore);
  const riskLevel = scoreToRiskLevel(rawScore);

  const hasLive = regionFireIncidents.some((i) => i.provenance === 'live_observation');
  const provenance: DataProvenance = regionFireIncidents.length > 0 ? (hasLive ? 'live_observation' : 'demo') : 'historical';

  return {
    hazard: 'fire',
    regionId: region.id,
    regionNameEn: region.nameEn,
    regionNameBn: region.nameBn,
    riskLevel,
    score: rawScore,
    assessedAt: nowIso,
    dataSource: regionFireIncidents.length > 0 ? 'Community Reports + Responder Verification Queue' : 'Urban Density & BFSCD Readiness Baseline',
    provenance,
    freshnessMinutes: regionFireIncidents[0] ? computeFreshnessMinutes(regionFireIncidents[0].updatedAt) : 5,
    confidence: verifiedRegionFires.length > 0 ? 'High' : 'Moderate',
    summaryEn:
      regionFireIncidents.length > 0
        ? `${regionFireIncidents.length} active fire report(s) in ${region.nameEn} (${verifiedRegionFires.length} verified). Human approval required before dispatch.`
        : `No active uncontained fire incidents reported in ${region.nameEn}. ${allActiveFires.length} active nationwide in queue.`,
    summaryBn:
      regionFireIncidents.length > 0
        ? `${region.nameBn} এলাকায় ${regionFireIncidents.length}টি সক্রিয় অগ্নিকাণ্ড রিপোর্ট (${verifiedRegionFires.length}টি যাচাইকৃত)। ডিসপ্যাচের আগে অনুমোদন আবশ্যক।`
        : `${region.nameBn} এলাকায় বর্তমানে কোনো সক্রিয় অগ্নিকাণ্ডের রিপোর্ট নেই। সারা দেশে ${allActiveFires.length}টি রিপোর্ট প্রক্রিয়াধীন।`,
    explanationEn: `Evaluates verified & pending fire incident reports in ${region.nameEn} alongside industrial/urban building density. Never auto-dispatches Fire Service — call 16163 or 999 directly in emergencies.`,
    explanationBn: `${region.nameBn} এলাকার যাচাইকৃত ও প্রক্রিয়াধীন অগ্নিকাণ্ড রিপোর্ট এবং নগর/শিল্প ঘনত্বের সমন্বয়ে মূল্যায়িত। সিস্টেম স্বয়ংক্রিয়ভাবে ফায়ার সার্ভিস পাঠায় না—জরুরি প্রয়োজনে সরাসরি ১৬১৬৩ বা ৯৯৯ নম্বরে কল করুন।`,
    recommendedActionEn:
      regionFireIncidents.length > 0
        ? 'Keep access roads clear for Fire Service vehicles, evacuate upwind of smoke, and call 16163 / 999.'
        : 'Verify building fire exits remain unlocked, inspect electrical distribution panels, and keep extinguishers accessible.',
    recommendedActionBn:
      regionFireIncidents.length > 0
        ? 'ফায়ার সার্ভিসের গাড়ির জন্য রাস্তা ফাঁকা রাখুন, ধোঁয়ার বিপরীত দিকে নিরাপদ স্থানে সরে যান এবং ১৬১৬৩ বা ৯৯৯-এ কল করুন।'
        : 'ভবনের জরুরি বহির্গমন পথ খোলা রাখুন, বৈদ্যুতিক সংযোগ পরীক্ষা করুন এবং অগ্নিনির্বাপক যন্ত্র হাতের কাছে রাখুন।',
    keyMetricLabelEn: 'Active Fire Reports',
    keyMetricLabelBn: 'সক্রিয় অগ্নিকাণ্ড রিপোর্ট',
    keyMetricValue: `${regionFireIncidents.length} local · ${verifiedRegionFires.length} verified`,
    factors: [
      { nameEn: 'Local Active Reports', nameBn: 'স্থানীয় সক্রিয় রিপোর্ট', value: `${regionFireIncidents.length}`, impact: regionFireIncidents.length >= 2 ? 'high' : regionFireIncidents.length === 1 ? 'moderate' : 'low' },
      { nameEn: 'Verified by Responders', nameBn: 'রেসপন্ডার যাচাইকৃত', value: `${verifiedRegionFires.length}`, impact: verifiedRegionFires.length >= 1 ? 'high' : 'low' },
      { nameEn: 'Urban / Factory Density', nameBn: 'নগর / কারখানা ঘনত্ব', value: region.primaryHazards.includes('fire') ? 'High' : 'Moderate', impact: region.primaryHazards.includes('fire') ? 'moderate' : 'low' },
    ],
  };
}

export function deriveOverallSituation(assessments: RiskAssessment[]): {
  status: SituationStatus;
  highestRisk: RiskLevel;
  hasMissingData: boolean;
} {
  if (assessments.length === 0) {
    return { status: 'INSUFFICIENT_DATA', highestRisk: 'INSUFFICIENT_DATA', hasMissingData: true };
  }

  const missingCount = assessments.filter((a) => a.riskLevel === 'INSUFFICIENT_DATA').length;
  const hasMissingData = missingCount > 0;

  if (missingCount === assessments.length) {
    return { status: 'INSUFFICIENT_DATA', highestRisk: 'INSUFFICIENT_DATA', hasMissingData: true };
  }

  const highest = assessments.reduce<RiskLevel>((acc, curr) => {
    return RISK_SEVERITY_ORDER[curr.riskLevel] > RISK_SEVERITY_ORDER[acc] ? curr.riskLevel : acc;
  }, 'INSUFFICIENT_DATA');

  if (highest === 'CRITICAL' || highest === 'SEVERE') {
    return { status: 'ACTIVE_EMERGENCY', highestRisk: highest, hasMissingData };
  }
  if (highest === 'HIGH') {
    return { status: 'ELEVATED_RISK', highestRisk: highest, hasMissingData };
  }
  // Never display All Clear if any hazard module has unavailable data
  if (hasMissingData || highest === 'MODERATE') {
    return { status: 'MONITORING', highestRisk: highest, hasMissingData };
  }
  return { status: 'ALL_CLEAR', highestRisk: 'LOW', hasMissingData: false };
}
