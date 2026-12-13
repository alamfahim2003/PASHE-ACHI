import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { Crosshair, Layers, MapPin, Radio, ShieldAlert } from 'lucide-react';
import type { Language, MonitoringRegion } from '../../../types/disaster';
import type {
  ExtendedHazardType,
  MonitoringEvent,
  MonitoringRiskLevel,
  MultiHazardRiskAssessment,
  NormalizedTelemetryRecord,
  ProviderId,
  ProviderSourceRecord,
} from '../types/monitoring';
import { t } from '../../../data/i18n';

export type LiveSegmentMapMode = 'sources' | 'hazards' | 'events' | 'history';

interface LiveSegmentMapProps {
  mode: LiveSegmentMapMode;
  lang: Language;
  regions: MonitoringRegion[];
  selectedRegion: MonitoringRegion;
  onSelectRegion: (regionId: string) => void;
  telemetryRecords: NormalizedTelemetryRecord[];
  sources: ProviderSourceRecord[];
  events: MonitoringEvent[];
  assessments: MultiHazardRiskAssessment[];
  selectedHazard?: ExtendedHazardType;
  focusedEventId?: string | null;
  onSelectEvent?: (eventId: string) => void;
  heightClass?: string;
}

const BANGLADESH_CENTER: [number, number] = [23.685, 90.3563];

const SEVERITY_HEX: Record<MonitoringRiskLevel, string> = {
  LOW: '#16A36A',
  MODERATE: '#F59E0B',
  HIGH: '#EA580C',
  SEVERE: '#DC2626',
  CRITICAL: '#991B1B',
  UNAVAILABLE: '#64748B',
};

const HAZARD_LABELS: Record<ExtendedHazardType, { en: string; bn: string }> = {
  flood: { en: 'Flood', bn: 'বন্যা' },
  cyclone: { en: 'Cyclone', bn: 'ঘূর্ণিঝড়' },
  earthquake: { en: 'Earthquake', bn: 'ভূমিকম্প' },
  landslide: { en: 'Landslide', bn: 'ভূমিধস' },
  fire: { en: 'Fire / Wildfire', bn: 'অগ্নিকাণ্ড' },
  heatwave: { en: 'Heatwave', bn: 'তাপপ্রবাহ' },
  drought: { en: 'Drought', bn: 'খরা' },
  lightning: { en: 'Lightning', bn: 'বজ্রপাত' },
  severe_storm: { en: 'Severe Storm', bn: 'কালবৈশাখী / ঝড়' },
  industrial_accident: { en: 'Industrial Accident', bn: 'শিল্প দুর্ঘটনা' },
  chemical_leakage: { en: 'Chemical Leakage', bn: 'রাসায়নিক নির্গমন' },
  disease_outbreak: { en: 'Disease Outbreak', bn: 'রোগের প্রাদুর্ভাব' },
};

function escapeHtml(text: string): string {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function asNum(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

function formatShortTime(iso: string | null, lang: Language): string {
  if (!iso) return t(lang, 'N/A', 'তথ্য নেই');
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(lang === 'bn' ? 'bn-BD' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function deriveRegionHazardSignal(
  hazard: ExtendedHazardType,
  weather: NormalizedTelemetryRecord | undefined,
  glofas: NormalizedTelemetryRecord | undefined,
  landslide: NormalizedTelemetryRecord | undefined,
  regionEvents: MonitoringEvent[]
): { color: string; labelEn: string; labelBn: string; detailEn: string; detailBn: string } {
  const temp = asNum(weather?.metrics.temperatureC);
  const rain24 = asNum(weather?.metrics.rainfall24hMm);
  const rain72 = asNum(weather?.metrics.rainfall72hMm);
  const wind = asNum(weather?.metrics.windSpeedKmh);
  const gust = asNum(weather?.metrics.windGustKmh);
  const discharge = asNum(glofas?.metrics.riverDischargeM3s);
  const ratio = asNum(glofas?.metrics.dischargeRatio);

  if (hazard === 'flood') {
    const color =
      (ratio !== null && ratio >= 2.2) || (rain24 !== null && rain24 >= 100)
        ? SEVERITY_HEX.SEVERE
        : (ratio !== null && ratio >= 1.5) || (rain24 !== null && rain24 >= 50)
        ? SEVERITY_HEX.HIGH
        : (ratio !== null && ratio >= 1.15) || (rain24 !== null && rain24 >= 20)
        ? SEVERITY_HEX.MODERATE
        : discharge !== null || rain24 !== null
        ? SEVERITY_HEX.LOW
        : SEVERITY_HEX.UNAVAILABLE;
    return {
      color,
      labelEn: discharge !== null ? `${Math.round(discharge)} m³/s` : rain24 !== null ? `${rain24} mm` : 'No data',
      labelBn: discharge !== null ? `${Math.round(discharge)} m³/s` : rain24 !== null ? `${rain24} মিমি` : 'তথ্য নেই',
      detailEn: `Modelled discharge: ${discharge !== null ? `${discharge} m³/s` : 'N/A'}${ratio !== null ? ` (${ratio}x median)` : ''} · 24h Rain: ${rain24 !== null ? `${rain24} mm` : 'N/A'}`,
      detailBn: `মডেল নদী প্রবাহ: ${discharge !== null ? `${discharge} m³/s` : 'তথ্য নেই'}${ratio !== null ? ` (${ratio}x গড়)` : ''} · ২৪ ঘণ্টা বৃষ্টি: ${rain24 !== null ? `${rain24} মিমি` : 'তথ্য নেই'}`,
    };
  }

  if (hazard === 'cyclone' || hazard === 'severe_storm' || hazard === 'lightning') {
    const peak = Math.max(wind ?? 0, gust ?? 0);
    const color =
      peak >= 80
        ? SEVERITY_HEX.SEVERE
        : peak >= 55
        ? SEVERITY_HEX.HIGH
        : peak >= 35
        ? SEVERITY_HEX.MODERATE
        : wind !== null
        ? SEVERITY_HEX.LOW
        : SEVERITY_HEX.UNAVAILABLE;
    return {
      color,
      labelEn: gust !== null ? `${Math.round(gust)} km/h` : wind !== null ? `${Math.round(wind)} km/h` : 'No data',
      labelBn: gust !== null ? `${Math.round(gust)} কিমি/ঘ` : wind !== null ? `${Math.round(wind)} কিমি/ঘ` : 'তথ্য নেই',
      detailEn: `Wind: ${wind !== null ? `${wind} km/h` : 'N/A'} · Gust: ${gust !== null ? `${gust} km/h` : 'N/A'} · Rain 24h: ${rain24 !== null ? `${rain24} mm` : 'N/A'}`,
      detailBn: `বাতাস: ${wind !== null ? `${wind} কিমি/ঘণ্টা` : 'তথ্য নেই'} · দমকা: ${gust !== null ? `${gust} কিমি/ঘণ্টা` : 'তথ্য নেই'} · ২৪ ঘণ্টা বৃষ্টি: ${rain24 !== null ? `${rain24} মিমি` : 'তথ্য নেই'}`,
    };
  }

  if (hazard === 'landslide') {
    const lsLevel = typeof landslide?.metrics.susceptibilityLevel === 'string' ? landslide.metrics.susceptibilityLevel : null;
    const color =
      lsLevel === 'CRITICAL'
        ? SEVERITY_HEX.CRITICAL
        : lsLevel === 'SEVERE'
        ? SEVERITY_HEX.SEVERE
        : lsLevel === 'HIGH'
        ? SEVERITY_HEX.HIGH
        : lsLevel === 'MODERATE'
        ? SEVERITY_HEX.MODERATE
        : lsLevel
        ? SEVERITY_HEX.LOW
        : SEVERITY_HEX.UNAVAILABLE;
    return {
      color,
      labelEn: lsLevel ?? (rain72 !== null ? `${rain72} mm/72h` : 'Baseline'),
      labelBn: lsLevel ?? (rain72 !== null ? `${rain72} মিমি/৭২ঘ` : 'স্বাভাবিক'),
      detailEn: `Susceptibility: ${lsLevel ?? 'Baseline'} · 72h Rainfall: ${rain72 !== null ? `${rain72} mm` : 'N/A'}`,
      detailBn: `ঝুঁকির স্তর: ${lsLevel ?? 'স্বাভাবিক'} · ৭২ ঘণ্টা বৃষ্টি: ${rain72 !== null ? `${rain72} মিমি` : 'তথ্য নেই'}`,
    };
  }

  if (hazard === 'heatwave') {
    const color =
      temp === null
        ? SEVERITY_HEX.UNAVAILABLE
        : temp >= 40
        ? SEVERITY_HEX.SEVERE
        : temp >= 38
        ? SEVERITY_HEX.HIGH
        : temp >= 35
        ? SEVERITY_HEX.MODERATE
        : SEVERITY_HEX.LOW;
    return {
      color,
      labelEn: temp !== null ? `${temp.toFixed(1)}°C` : 'No data',
      labelBn: temp !== null ? `${temp.toFixed(1)}°সে` : 'তথ্য নেই',
      detailEn: `Temperature: ${temp !== null ? `${temp}°C` : 'N/A'} · Humidity: ${asNum(weather?.metrics.humidityPct) ?? 'N/A'}%`,
      detailBn: `তাপমাত্রা: ${temp !== null ? `${temp}°সে` : 'তথ্য নেই'} · আর্দ্রতা: ${asNum(weather?.metrics.humidityPct) ?? 'তথ্য নেই'}%`,
    };
  }

  if (hazard === 'drought') {
    const color =
      rain72 === null
        ? SEVERITY_HEX.UNAVAILABLE
        : rain72 <= 1 && (temp ?? 0) >= 36
        ? SEVERITY_HEX.HIGH
        : rain72 <= 3
        ? SEVERITY_HEX.MODERATE
        : SEVERITY_HEX.LOW;
    return {
      color,
      labelEn: rain72 !== null ? `${rain72} mm/72h` : 'No data',
      labelBn: rain72 !== null ? `${rain72} মিমি/৭২ঘ` : 'তথ্য নেই',
      detailEn: `72h Precipitation: ${rain72 !== null ? `${rain72} mm` : 'N/A'} · Temp: ${temp !== null ? `${temp}°C` : 'N/A'}`,
      detailBn: `৭২ ঘণ্টা বৃষ্টি: ${rain72 !== null ? `${rain72} মিমি` : 'তথ্য নেই'} · তাপমাত্রা: ${temp !== null ? `${temp}°সে` : 'তথ্য নেই'}`,
    };
  }

  if (hazard === 'earthquake') {
    const eqCount = regionEvents.filter((e) => e.hazard_type === 'earthquake').length;
    return {
      color: eqCount > 0 ? SEVERITY_HEX.HIGH : '#0891B2',
      labelEn: eqCount > 0 ? `${eqCount} events` : 'Seismic station',
      labelBn: eqCount > 0 ? `${eqCount}টি কম্পন` : 'স্টেশন সক্রিয়',
      detailEn: `USGS real-time regional earthquake monitoring active (cannot predict timing).`,
      detailBn: `USGS রিয়েল-টাইম ভূমিকম্প পর্যবেক্ষণ সক্রিয় (ভূমিকম্প পূর্বাভাসযোগ্য নয়)।`,
    };
  }

  const matched = regionEvents.filter((e) => e.hazard_type === hazard);
  if (matched.length > 0) {
    return {
      color: SEVERITY_HEX[matched[0].severity] || SEVERITY_HEX.HIGH,
      labelEn: `${matched.length} active`,
      labelBn: `${matched.length}টি সক্রিয়`,
      detailEn: matched[0].titleEn,
      detailBn: matched[0].titleBn,
    };
  }

  return {
    color: SEVERITY_HEX.UNAVAILABLE,
    labelEn: 'No live feed',
    labelBn: 'ফিড নেই',
    detailEn: 'Requires configured API credentials or human-verified official bulletin.',
    detailBn: 'সক্রিয় API কী অথবা যাচাইকৃত সরকারি বুলেটিন প্রয়োজন।',
  };
}

export function LiveSegmentMap({
  mode,
  lang,
  regions,
  selectedRegion,
  onSelectRegion,
  telemetryRecords,
  sources,
  events,
  assessments,
  selectedHazard = 'flood',
  focusedEventId = null,
  onSelectEvent,
  heightClass = 'h-[340px] sm:h-[380px]',
}: LiveSegmentMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const eventMarkersRef = useRef<Map<string, L.CircleMarker>>(new Map());

  // Mode-specific interactive layer filters
  const [sourceLayer, setSourceLayer] = useState<'all' | ProviderId>('all');
  const [eventFilter, setEventFilter] = useState<'all' | 'earthquake' | 'weather_flood' | 'bulletin'>('all');

  // Index live telemetry by regionId & provider_id
  const telemetryIndex = useMemo(() => {
    const byRegion = new Map<
      string,
      {
        weather?: NormalizedTelemetryRecord;
        glofas?: NormalizedTelemetryRecord;
        landslide?: NormalizedTelemetryRecord;
      }
    >();
    for (const rec of telemetryRecords) {
      const rid = rec.location.regionId;
      const entry = byRegion.get(rid) || {};
      if (rec.provider_id === 'open_meteo_weather') entry.weather = rec;
      else if (rec.provider_id === 'glofas_flood') entry.glofas = rec;
      else if (rec.provider_id === 'landslide_susceptibility') entry.landslide = rec;
      byRegion.set(rid, entry);
    }
    return byRegion;
  }, [telemetryRecords]);

  // Active hazard assessment for selected region (used for mode='hazards' status banner)
  const activeHazardAssessment = useMemo(
    () => assessments.find((a) => a.hazard === selectedHazard) || null,
    [assessments, selectedHazard]
  );

  // Filtered events for mode='events'
  const filteredEvents = useMemo(() => {
    if (eventFilter === 'all') return events;
    if (eventFilter === 'earthquake') return events.filter((e) => e.hazard_type === 'earthquake');
    if (eventFilter === 'bulletin') {
      return events.filter((e) => e.verification_status === 'Human-Verified Bulletin');
    }
    return events.filter(
      (e) =>
        e.hazard_type === 'flood' ||
        e.hazard_type === 'severe_storm' ||
        e.hazard_type === 'cyclone' ||
        e.hazard_type === 'heatwave' ||
        e.hazard_type === 'landslide'
    );
  }, [events, eventFilter]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: BANGLADESH_CENTER,
      zoom: 7,
      scrollWheelZoom: false,
      zoomControl: true,
    });

    const tileUrl =
      import.meta.env.VITE_MAP_TILE_URL || 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
    const attribution =
      import.meta.env.VITE_MAP_ATTRIBUTION ||
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

    L.tileLayer(tileUrl, { attribution, maxZoom: 18 }).addTo(map);
    const group = L.layerGroup().addTo(map);

    mapRef.current = map;
    layerGroupRef.current = group;

    // Ensure proper layout sizing after mount/tab transitions
    const resizeTimer = setTimeout(() => {
      map.invalidateSize();
    }, 150);

    const observer = new ResizeObserver(() => {
      map.invalidateSize();
    });
    observer.observe(containerRef.current);

    return () => {
      clearTimeout(resizeTimer);
      observer.disconnect();
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  // Re-render map overlays cleanly whenever mode, telemetry, events, filters, or selectedRegion change
  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();
    eventMarkersRef.current.clear();

    // Helper: draw Bangladesh monitoring stations
    const drawStations = (styleMode: 'sources' | 'hazards' | 'history') => {
      for (const region of regions) {
        const idx = telemetryIndex.get(region.id);
        const weather = idx?.weather;
        const glofas = idx?.glofas;
        const landslide = idx?.landslide;
        const isSelected = region.id === selectedRegion.id;

        const temp = asNum(weather?.metrics.temperatureC);
        const rain24 = asNum(weather?.metrics.rainfall24hMm);
        const wind = asNum(weather?.metrics.windSpeedKmh);
        const discharge = asNum(glofas?.metrics.riverDischargeM3s);
        const ratio = asNum(glofas?.metrics.dischargeRatio);
        const lsLevel = typeof landslide?.metrics.susceptibilityLevel === 'string' ? landslide.metrics.susceptibilityLevel : null;

        let color = '#2563EB';
        let shortMetric = '';
        let popupDetailHtml = '';

        if (styleMode === 'sources') {
          if (sourceLayer === 'glofas_flood') {
            color =
              ratio !== null && ratio >= 1.8
                ? '#DC2626'
                : ratio !== null && ratio >= 1.25
                ? '#F59E0B'
                : discharge !== null
                ? '#0891B2'
                : '#64748B';
            shortMetric = discharge !== null ? `${Math.round(discharge)} m³/s` : '—';
          } else if (sourceLayer === 'landslide_susceptibility') {
            color =
              lsLevel === 'HIGH' || lsLevel === 'SEVERE' || lsLevel === 'CRITICAL'
                ? '#DC2626'
                : lsLevel === 'MODERATE'
                ? '#F59E0B'
                : lsLevel
                ? '#16A36A'
                : '#64748B';
            shortMetric = lsLevel ?? '—';
          } else if (sourceLayer === 'open_meteo_weather') {
            color =
              (rain24 ?? 0) >= 50 || (temp ?? 0) >= 38
                ? '#EA580C'
                : temp !== null
                ? '#16A36A'
                : '#64748B';
            shortMetric = temp !== null ? `${temp.toFixed(0)}°C · ${rain24 ?? 0}mm` : '—';
          } else {
            // 'all' or 'usgs_earthquake'
            const hasLive = Boolean(weather || glofas);
            color = hasLive ? (isSelected ? '#2563EB' : '#0891B2') : '#64748B';
            shortMetric = temp !== null ? `${temp.toFixed(0)}°C` : '—';
          }

          popupDetailHtml = `
            <div style="margin-top:6px;font-size:11px;line-height:1.5;color:#334155;">
              <div><strong>${escapeHtml(t(lang, 'Weather', 'আবহাওয়া'))}:</strong> ${
                temp !== null ? `${temp}°C · ${escapeHtml(t(lang, 'Rain 24h', '২৪ঘ বৃষ্টি'))} ${rain24 ?? 0}mm · ${wind ?? '—'} km/h` : escapeHtml(t(lang, 'No live reading', 'তথ্য নেই'))
              }</div>
              <div><strong>${escapeHtml(t(lang, 'GloFAS Model', 'গ্লোফাস মডেল'))}:</strong> ${
                discharge !== null ? `${discharge} m³/s${ratio !== null ? ` (${ratio}x)` : ''}` : escapeHtml(t(lang, 'Not available', 'তথ্য নেই'))
              }</div>
              ${lsLevel ? `<div><strong>${escapeHtml(t(lang, 'Landslide', 'ভূমিধস'))}:</strong> ${escapeHtml(lsLevel)}</div>` : ''}
              <div style="margin-top:4px;font-size:10px;color:#64748B;">${escapeHtml(t(lang, 'Observed', 'পর্যবেক্ষণ'))}: ${escapeHtml(formatShortTime(weather?.observed_at ?? glofas?.observed_at ?? null, lang))}</div>
            </div>
          `;
        } else if (styleMode === 'hazards') {
          const regionEvents = events.filter((e) => e.regionId === region.id);
          const signal = deriveRegionHazardSignal(selectedHazard, weather, glofas, landslide, regionEvents);
          color = signal.color;
          shortMetric = lang === 'bn' ? signal.labelBn : signal.labelEn;
          popupDetailHtml = `
            <div style="margin-top:6px;font-size:11px;line-height:1.5;color:#334155;">
              <div><strong>${escapeHtml(lang === 'bn' ? HAZARD_LABELS[selectedHazard].bn : HAZARD_LABELS[selectedHazard].en)}:</strong> ${escapeHtml(shortMetric)}</div>
              <div style="margin-top:2px;">${escapeHtml(lang === 'bn' ? signal.detailBn : signal.detailEn)}</div>
            </div>
          `;
        } else {
          // history station selector
          color = isSelected ? '#2563EB' : weather ? '#16A36A' : '#64748B';
          shortMetric = temp !== null ? `${temp.toFixed(0)}°C · ${rain24 ?? 0}mm` : '—';
          popupDetailHtml = `
            <div style="margin-top:6px;font-size:11px;line-height:1.5;color:#334155;">
              <div><strong>${escapeHtml(t(lang, 'Latest Snapshot', 'সর্বশেষ স্ন্যাপশট'))}:</strong> ${
                temp !== null ? `${temp}°C · ${rain24 ?? 0} mm · ${discharge !== null ? `${discharge} m³/s` : '—'}` : escapeHtml(t(lang, 'Pending sync', 'সিঙ্ক অপেক্ষমাণ'))
              }</div>
              <div style="margin-top:3px;color:#2563EB;font-weight:600;">${escapeHtml(t(lang, 'Click station to view historical trend', 'ইতিহাস দেখতে স্টেশনে ক্লিক করুন'))}</div>
            </div>
          `;
        }

        // Soft outer halo for selected district
        if (isSelected) {
          L.circle([region.lat, region.lng], {
            radius: 34000,
            color: '#2563EB',
            weight: 1.5,
            fillColor: '#2563EB',
            fillOpacity: 0.12,
            interactive: false,
          }).addTo(group);
        }

        const marker = L.circleMarker([region.lat, region.lng], {
          radius: isSelected ? 10 : 7.5,
          color: isSelected ? '#10243A' : '#FFFFFF',
          weight: isSelected ? 2.5 : 2,
          fillColor: color,
          fillOpacity: 0.92,
        }).addTo(group);

        const regionName = lang === 'bn' ? region.nameBn : region.nameEn;
        marker.bindTooltip(
          `<span style="font-weight:700;color:#10243A;">${escapeHtml(regionName)}</span>${
            shortMetric ? ` <span style="color:#475569;font-family:monospace;">· ${escapeHtml(shortMetric)}</span>` : ''
          }`,
          {
            direction: 'top',
            offset: [0, -8],
            permanent: isSelected,
            className: 'pashe-live-tooltip',
          }
        );

        const divisionName = lang === 'bn' ? region.divisionBn : region.divisionEn;
        marker.bindPopup(`
          <div style="font-family:Inter,sans-serif;min-width:210px;max-width:260px;">
            <div style="font-size:13px;font-weight:700;color:#10243A;">${escapeHtml(regionName)}</div>
            <div style="font-size:11px;color:#64748B;">${escapeHtml(divisionName)}</div>
            ${popupDetailHtml}
          </div>
        `);

        marker.on('click', () => {
          onSelectRegion(region.id);
        });
      }
    };

    // Helper: draw MonitoringEvent markers
    const drawEventMarkers = (list: MonitoringEvent[]) => {
      for (const ev of list) {
        const isBulletin = ev.verification_status === 'Human-Verified Bulletin';
        const isFocused = focusedEventId === ev.id;
        const fillHex = isBulletin ? '#1D4ED8' : SEVERITY_HEX[ev.severity] || '#EA580C';
        const mag = asNum(ev.metrics?.magnitude);
        const radius = isFocused ? 12 : mag !== null ? Math.max(7, Math.min(14, mag * 2)) : isBulletin ? 9.5 : 8;

        if (isFocused || ev.severity === 'CRITICAL' || ev.severity === 'SEVERE') {
          L.circle([ev.lat, ev.lng], {
            radius: isFocused ? 42000 : 28000,
            color: fillHex,
            weight: isFocused ? 2 : 1,
            dashArray: isBulletin ? undefined : '4 4',
            fillColor: fillHex,
            fillOpacity: isFocused ? 0.16 : 0.08,
            interactive: false,
          }).addTo(group);
        }

        const marker = L.circleMarker([ev.lat, ev.lng], {
          radius,
          color: isFocused ? '#10243A' : '#FFFFFF',
          weight: isFocused ? 2.5 : 2,
          fillColor: fillHex,
          fillOpacity: 0.92,
        }).addTo(group);

        const title = lang === 'bn' ? ev.titleBn : ev.titleEn;
        marker.bindPopup(`
          <div style="font-family:Inter,sans-serif;min-width:220px;max-width:270px;">
            <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:${escapeHtml(fillHex)};">
              ${escapeHtml(ev.severity)} · ${escapeHtml(ev.verification_status)}
            </div>
            <div style="font-size:13px;font-weight:700;color:#10243A;margin-top:2px;">${escapeHtml(title)}</div>
            <div style="font-size:11px;color:#475569;margin-top:4px;">${escapeHtml(ev.evidence)}</div>
            <div style="font-size:10px;color:#64748B;margin-top:6px;">
              <strong>${escapeHtml(t(lang, 'Source', 'উৎস'))}:</strong> ${escapeHtml(ev.source_name)}<br/>
              <strong>${escapeHtml(t(lang, 'Observed', 'পর্যবেক্ষণ'))}:</strong> ${escapeHtml(formatShortTime(ev.observed_at, lang))}
            </div>
          </div>
        `);

        marker.on('click', () => {
          onSelectEvent?.(ev.id);
        });

        eventMarkersRef.current.set(ev.id, marker);
      }
    };

    if (mode === 'sources') {
      drawStations('sources');
      if (sourceLayer === 'all' || sourceLayer === 'usgs_earthquake') {
        drawEventMarkers(events.filter((e) => e.provider_id === 'usgs_earthquake'));
      }
    } else if (mode === 'hazards') {
      drawStations('hazards');
      const matchingEvents = events.filter((e) => {
        if (selectedHazard === 'cyclone') return e.hazard_type === 'cyclone' || e.hazard_type === 'severe_storm';
        return e.hazard_type === selectedHazard;
      });
      drawEventMarkers(matchingEvents);
    } else if (mode === 'events') {
      // Subtle reference station dots in background so geography is crystal clear
      for (const region of regions) {
        const isSelected = region.id === selectedRegion.id;
        L.circleMarker([region.lat, region.lng], {
          radius: isSelected ? 5.5 : 4,
          color: isSelected ? '#2563EB' : '#94A3B8',
          weight: 1.5,
          fillColor: isSelected ? '#DBEAFE' : '#F8FAFC',
          fillOpacity: 0.9,
        })
          .bindTooltip(escapeHtml(lang === 'bn' ? region.nameBn : region.nameEn), { direction: 'top' })
          .on('click', () => onSelectRegion(region.id))
          .addTo(group);
      }
      drawEventMarkers(filteredEvents);
    } else if (mode === 'history') {
      drawStations('history');
    }
  }, [
    mode,
    lang,
    regions,
    selectedRegion,
    telemetryIndex,
    events,
    filteredEvents,
    sourceLayer,
    selectedHazard,
    focusedEventId,
    onSelectRegion,
    onSelectEvent,
  ]);

  // Smoothly pan & open popup when user clicks an event card in mode='events'
  useEffect(() => {
    if (mode !== 'events' || !focusedEventId || !mapRef.current) return;
    const marker = eventMarkersRef.current.get(focusedEventId);
    const ev = events.find((e) => e.id === focusedEventId);
    if (marker && ev) {
      mapRef.current.setView([ev.lat, ev.lng], Math.max(mapRef.current.getZoom(), 8), { animate: true });
      marker.openPopup();
    }
  }, [mode, focusedEventId, events]);

  const handleResetView = () => {
    mapRef.current?.setView(BANGLADESH_CENTER, 7, { animate: true });
  };

  const handleFocusSelectedRegion = () => {
    mapRef.current?.setView([selectedRegion.lat, selectedRegion.lng], 8, { animate: true });
  };

  const connectedProvidersCount = sources.filter((s) => s.status === 'CONNECTED').length;
  const degradedProvidersCount = sources.filter((s) => s.status === 'DEGRADED').length;

  const headerMeta = useMemo(() => {
    if (mode === 'sources') {
      const degradedSuffixEn = degradedProvidersCount > 0 ? ` (${degradedProvidersCount} partial)` : '';
      const degradedSuffixBn = degradedProvidersCount > 0 ? ` (${degradedProvidersCount}টি আংশিক)` : '';
      return {
        title: t(lang, 'Live Provider Coverage & Station Map', 'লাইভ উৎস কাভারেজ ও স্টেশন ম্যাপ'),
        subtitle: t(
          lang,
          `${connectedProvidersCount}/${sources.length} providers connected${degradedSuffixEn} · Click any district station to inspect live telemetry`,
          `${connectedProvidersCount}/${sources.length}টি উৎস যুক্ত${degradedSuffixBn} · লাইভ ডেটা দেখতে যেকোনো জেলা স্টেশনে ক্লিক করুন`
        ),
      };
    }
    if (mode === 'hazards') {
      const hName = lang === 'bn' ? HAZARD_LABELS[selectedHazard].bn : HAZARD_LABELS[selectedHazard].en;
      return {
        title: t(lang, `Live Hazard Focus Map — ${hName}`, `লাইভ দুর্যোগ ফোকাস ম্যাপ — ${hName}`),
        subtitle: t(
          lang,
          'Click any hazard card below or district pin on the map to compare real-time regional readings.',
          'নিচের যেকোনো দুর্যোগ কার্ড বা ম্যাপের জেলায় ক্লিক করে সরাসরি পরিস্থিতি দেখুন।'
        ),
      };
    }
    if (mode === 'events') {
      return {
        title: t(lang, 'Live Hazard Events & Official Bulletins Map', 'লাইভ দুর্যোগ ঘটনা ও সরকারি বুলেটিন ম্যাপ'),
        subtitle: t(
          lang,
          `${filteredEvents.length} plotted events · Click any marker or event row to inspect verified evidence`,
          `${filteredEvents.length}টি চিহ্নিত ঘটনা · যাচাইকৃত তথ্য দেখতে ম্যাপের চিহ্ন বা তালিকায় ক্লিক করুন`
        ),
      };
    }
    return {
      title: t(lang, 'Monitoring Station Selector Map', 'পর্যবেক্ষণ স্টেশন নির্বাচন ম্যাপ'),
      subtitle: t(
        lang,
        `Active station: ${selectedRegion.nameEn} · Click another district on the map to switch historical snapshots`,
        `নির্বাচিত স্টেশন: ${selectedRegion.nameBn} · অন্য জেলার ইতিহাস দেখতে ম্যাপে ক্লিক করুন`
      ),
    };
  }, [mode, lang, connectedProvidersCount, degradedProvidersCount, sources.length, selectedHazard, filteredEvents.length, selectedRegion]);

  return (
    <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-xs overflow-hidden">
      {/* Top Toolbar */}
      <div className="px-4 py-3 border-b border-[#E2E8F0] bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Radio className="w-4 h-4 text-[#2563EB] shrink-0" />
            <h3 className="text-sm font-bold text-[#10243A] truncate">{headerMeta.title}</h3>
          </div>
          <p className="text-xs text-[#64748B] mt-0.5">{headerMeta.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Segment-specific layer controls */}
          {mode === 'sources' && (
            <div className="flex flex-wrap items-center gap-1 bg-white border border-[#E2E8F0] rounded-lg p-1">
              {(
                [
                  { id: 'all', en: 'All', bn: 'সব' },
                  { id: 'open_meteo_weather', en: 'Weather', bn: 'আবহাওয়া' },
                  { id: 'glofas_flood', en: 'GloFAS', bn: 'নদী মডেল' },
                  { id: 'usgs_earthquake', en: 'USGS', bn: 'ভূমিকম্প' },
                  { id: 'landslide_susceptibility', en: 'Landslide', bn: 'ভূমিধস' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSourceLayer(item.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
                    sourceLayer === item.id
                      ? 'bg-[#10243A] text-white'
                      : 'text-[#475569] hover:bg-[#F1F5F9]'
                  }`}
                >
                  {lang === 'bn' ? item.bn : item.en}
                </button>
              ))}
            </div>
          )}

          {mode === 'events' && (
            <div className="flex flex-wrap items-center gap-1 bg-white border border-[#E2E8F0] rounded-lg p-1">
              {(
                [
                  { id: 'all', en: 'All', bn: 'সব' },
                  { id: 'earthquake', en: 'Seismic', bn: 'ভূমিকম্প' },
                  { id: 'weather_flood', en: 'Weather / Flood', bn: 'আবহাওয়া / বন্যা' },
                  { id: 'bulletin', en: 'Official Bulletins', bn: 'সরকারি বুলেটিন' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setEventFilter(item.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
                    eventFilter === item.id
                      ? 'bg-[#10243A] text-white'
                      : 'text-[#475569] hover:bg-[#F1F5F9]'
                  }`}
                >
                  {lang === 'bn' ? item.bn : item.en}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={handleFocusSelectedRegion}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white border border-[#CBD5E1] text-[#1E293B] hover:bg-[#F1F5F9] whitespace-nowrap"
            title={t(lang, 'Focus selected district', 'নির্বাচিত জেলায় ফোকাস করুন')}
          >
            <MapPin className="w-3.5 h-3.5 text-[#2563EB]" />
            {lang === 'bn' ? selectedRegion.nameBn : selectedRegion.nameEn}
          </button>

          <button
            type="button"
            onClick={handleResetView}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white border border-[#CBD5E1] text-[#475569] hover:bg-[#F1F5F9] whitespace-nowrap"
            title={t(lang, 'Reset Bangladesh view', 'সম্পূর্ণ বাংলাদেশ দেখুন')}
          >
            <Crosshair className="w-3.5 h-3.5" />
            {t(lang, 'Bangladesh', 'বাংলাদেশ')}
          </button>
        </div>
      </div>

      {/* Honest data-availability notice in hazards mode when selected hazard has no live automated feed */}
      {mode === 'hazards' && activeHazardAssessment?.riskLevel === 'UNAVAILABLE' && (
        <div className="px-4 py-2 bg-[#EFF6FF] border-b border-[#BFDBFE] flex items-center gap-2 text-xs text-[#1E40AF]">
          <ShieldAlert className="w-4 h-4 shrink-0 text-[#2563EB]" />
          <span>
            {lang === 'bn'
              ? activeHazardAssessment.uncertaintyNoteBn
              : activeHazardAssessment.uncertaintyNoteEn}
          </span>
        </div>
      )}

      {/* Map Canvas */}
      <div className="relative w-full">
        <div ref={containerRef} className={`w-full ${heightClass} z-0`} />
      </div>

      {/* Compact Legend Footer */}
      <div className="px-4 py-2.5 border-t border-[#E2E8F0] bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#475569]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 font-medium text-[#10243A]">
            <Layers className="w-3.5 h-3.5 text-[#64748B]" />
            {t(lang, 'Legend:', 'নির্দেশিকা:')}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#16A36A] inline-block" />
            {t(lang, 'Low / Active', 'স্বাভাবিক / সক্রিয়')}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#F59E0B] inline-block" />
            {t(lang, 'Moderate', 'মাঝারি')}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#EA580C] inline-block" />
            {t(lang, 'High', 'উচ্চ ঝুঁকি')}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#DC2626] inline-block" />
            {t(lang, 'Severe / Critical', 'অতি ঝুঁকিপূর্ণ')}
          </span>
          {mode === 'events' && (
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-[#1D4ED8] inline-block" />
              {t(lang, 'Official Bulletin', 'সরকারি বুলেটিন')}
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#64748B] inline-block" />
            {t(lang, 'No Feed / Config Required', 'ফিড অনুপলব্ধ')}
          </span>
        </div>
        <span className="font-mono-num text-[11px] text-[#64748B]">
          {t(lang, `${regions.length} stations · ${telemetryRecords.length} live feeds`, `${regions.length}টি স্টেশন · ${telemetryRecords.length}টি লাইভ ফিড`)}
        </span>
      </div>
    </div>
  );
}
