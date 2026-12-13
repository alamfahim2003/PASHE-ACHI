import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import type {
  EmergencyIncident,
  HazardId,
  Language,
  MonitoringRegion,
  RiskAssessment,
  SeismicEvent,
  ShelterFacility,
} from '../../types/disaster';
import { t } from '../../data/i18n';
import type { MonitoringEvent } from '../../modules/live-monitoring/types/monitoring';

interface DisasterMapProps {
  regions: MonitoringRegion[];
  selectedRegion: MonitoringRegion;
  assessments: RiskAssessment[];
  incidents: EmergencyIncident[];
  shelters: ShelterFacility[];
  seismicEvents: SeismicEvent[];
  monitoringEvents?: MonitoringEvent[];
  lang: Language;
  focusHazard?: HazardId | 'all';
  heightClass?: string;
  onSelectRegion?: (regionId: string) => void;
}

const RISK_HEX: Record<string, string> = {
  LOW: '#16A36A',
  MODERATE: '#F59E0B',
  HIGH: '#EA580C',
  SEVERE: '#DC2626',
  CRITICAL: '#991B1B',
  INSUFFICIENT_DATA: '#64748B',
};

const HAZARD_HEX: Record<HazardId, string> = {
  flood: '#0891B2',
  cyclone: '#2563EB',
  earthquake: '#D97706',
  landslide: '#92400E',
  fire: '#DC2626',
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function DisasterMap({
  regions,
  selectedRegion,
  assessments,
  incidents,
  shelters,
  seismicEvents,
  monitoringEvents,
  lang,
  focusHazard = 'all',
  heightClass = 'h-[420px]',
  onSelectRegion,
}: DisasterMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const [showZones, setShowZones] = useState(true);
  const [showIncidents, setShowIncidents] = useState(true);
  const [showShelters, setShowShelters] = useState(true);
  const [showSeismic, setShowSeismic] = useState(focusHazard === 'all' || focusHazard === 'earthquake');
  const [showMonitoringEvents, setShowMonitoringEvents] = useState(true);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [selectedRegion.lat, selectedRegion.lng],
      zoom: 7,
      scrollWheelZoom: false,
      zoomControl: true,
    });

    const tileUrl =
      import.meta.env.VITE_MAP_TILE_URL || 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
    const attribution =
      import.meta.env.VITE_MAP_ATTRIBUTION || '&copy; OpenStreetMap contributors';

    L.tileLayer(tileUrl, {
      attribution,
      maxZoom: 18,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  // Re-center gently when selected region changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setView([selectedRegion.lat, selectedRegion.lng], focusHazard === 'all' ? 7 : 8, {
      animate: true,
      duration: 0.4,
    });
  }, [selectedRegion.id, selectedRegion.lat, selectedRegion.lng, focusHazard]);

  // Render map layers cleanly
  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    // 1. Monitoring risk zones
    if (showZones) {
      regions.forEach((region) => {
        const isSelected = region.id === selectedRegion.id;
        let zoneColor = '#2563EB';
        if (isSelected) {
          const relevant =
            focusHazard === 'all'
              ? assessments
              : assessments.filter((a) => a.hazard === focusHazard);
          const highest = relevant.reduce((acc, a) => {
            const rank: Record<string, number> = {
              INSUFFICIENT_DATA: 0,
              LOW: 1,
              MODERATE: 2,
              HIGH: 3,
              SEVERE: 4,
              CRITICAL: 5,
            };
            return (rank[a.riskLevel] ?? 0) > (rank[acc] ?? 0) ? a.riskLevel : acc;
          }, 'LOW');
          zoneColor = RISK_HEX[highest] || '#2563EB';
        } else if (focusHazard !== 'all' && region.primaryHazards.includes(focusHazard)) {
          zoneColor = HAZARD_HEX[focusHazard];
        } else {
          zoneColor = '#64748B';
        }

        const circle = L.circle([region.lat, region.lng], {
          radius: isSelected ? 34000 : 22000,
          color: zoneColor,
          weight: isSelected ? 2.5 : 1.5,
          fillColor: zoneColor,
          fillOpacity: isSelected ? 0.2 : 0.1,
        });

        const name = escapeHtml(lang === 'bn' ? region.nameBn : region.nameEn);
        const basin = escapeHtml(lang === 'bn' ? region.riverBasinBn : region.riverBasinEn);
        circle.bindPopup(
          `<div style="font-size:12px;line-height:1.45;min-width:170px;">
            <strong style="color:#10243A;">${name}</strong><br/>
            <span style="color:#475569;">${basin}</span><br/>
            <span style="color:#64748B;">Seismic: ${escapeHtml(region.seismicZone)}</span>
          </div>`
        );
        if (onSelectRegion) {
          circle.on('click', () => onSelectRegion(region.id));
        }
        circle.addTo(group);
      });
    }

    // 2. Shelters & Emergency Facilities
    if (showShelters) {
      const visibleShelters =
        focusHazard === 'all'
          ? shelters
          : shelters.filter((s) => s.hazardsSupported.includes(focusHazard));

      visibleShelters.forEach((s) => {
        const isFire = s.type === 'fire_station';
        const marker = L.circleMarker([s.lat, s.lng], {
          radius: 7,
          color: '#FFFFFF',
          weight: 2,
          fillColor: isFire ? '#DC2626' : '#16A36A',
          fillOpacity: 0.95,
        });
        const name = escapeHtml(lang === 'bn' ? s.nameBn : s.nameEn);
        const addr = escapeHtml(lang === 'bn' ? s.addressBn : s.addressEn);
        marker.bindPopup(
          `<div style="font-size:12px;line-height:1.45;min-width:185px;">
            <strong style="color:#10243A;">${name}</strong><br/>
            <span style="color:#475569;">${addr}</span><br/>
            <span style="color:#15803D;font-weight:600;">${escapeHtml(s.status)}</span> · Cap ${s.occupancy}/${s.capacity}
          </div>`
        );
        marker.addTo(group);
      });
    }

    // 3. Active Incidents
    if (showIncidents) {
      const visibleIncidents = incidents.filter(
        (inc) =>
          inc.status !== 'Resolved' &&
          inc.status !== 'Rejected' &&
          (focusHazard === 'all' || inc.hazard === focusHazard)
      );

      visibleIncidents.forEach((inc) => {
        const color = HAZARD_HEX[inc.hazard] || '#DC2626';
        const marker = L.circleMarker([inc.lat, inc.lng], {
          radius: 8,
          color: '#10243A',
          weight: 2,
          fillColor: color,
          fillOpacity: 0.92,
        });
        marker.bindPopup(
          `<div style="font-size:12px;line-height:1.45;min-width:190px;">
            <strong style="color:#10243A;">${escapeHtml(inc.code)} (${escapeHtml(inc.hazard.toUpperCase())})</strong><br/>
            <span style="color:#334155;">${escapeHtml(inc.locationText)}</span><br/>
            <span style="color:#B91C1C;font-weight:600;">${escapeHtml(inc.severity)}</span> · ${escapeHtml(inc.status)}
          </div>`
        );
        marker.addTo(group);
      });
    }

    // 4. Verified USGS Seismic Events
    if (showSeismic) {
      seismicEvents.slice(0, 15).forEach((ev) => {
        const marker = L.circleMarker([ev.lat, ev.lng], {
          radius: Math.max(5, Math.min(12, ev.magnitude * 1.9)),
          color: '#FFFFFF',
          weight: 1.5,
          fillColor: '#D97706',
          fillOpacity: 0.85,
        });
        marker.bindPopup(
          `<div style="font-size:12px;line-height:1.45;min-width:185px;">
            <strong style="color:#10243A;">M${ev.magnitude.toFixed(1)} · USGS Verified</strong><br/>
            <span style="color:#475569;">${escapeHtml(ev.place)}</span><br/>
            <span style="color:#64748B;">Depth: ${ev.depthKm} km</span>
          </div>`
        );
        marker.addTo(group);
      });
    }
    // 5. Optional Live Monitoring Center Events & Human-Verified Official Bulletins
    if (showMonitoringEvents && monitoringEvents && monitoringEvents.length > 0) {
      monitoringEvents
        .filter((ev) => {
          if (showSeismic && ev.provider_id === 'usgs_earthquake') return false;
          if (focusHazard !== 'all' && ev.hazard_type !== focusHazard) return false;
          return Number.isFinite(ev.lat) && Number.isFinite(ev.lng);
        })
        .slice(0, 30)
        .forEach((ev) => {
          const isBulletin = ev.verification_status === 'Human-Verified Bulletin';
          const isSatellite = ev.verification_status === 'Satellite Detection (Unconfirmed)';
          const fillHex = isBulletin
            ? '#7C3AED'
            : isSatellite
              ? '#EA580C'
              : ev.severity === 'CRITICAL' || ev.severity === 'SEVERE'
                ? '#DC2626'
                : '#2563EB';
          const marker = L.circleMarker([ev.lat, ev.lng], {
            radius: isBulletin ? 9 : 7,
            color: '#FFFFFF',
            weight: 2,
            fillColor: fillHex,
            fillOpacity: 0.9,
          });
          const title = escapeHtml(lang === 'bn' ? ev.titleBn : ev.titleEn);
          const observedLabel = escapeHtml(
            new Date(ev.observed_at).toLocaleString(lang === 'bn' ? 'bn-BD' : 'en-GB', {
              day: '2-digit',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
            })
          );
          marker.bindPopup(
            `<div style="font-size:12px;line-height:1.45;min-width:205px;">
              <strong style="color:#10243A;">${title}</strong><br/>
              <span style="color:#6D28D9;font-weight:600;">${escapeHtml(ev.verification_status)}</span> · ${escapeHtml(ev.severity)}<br/>
              <span style="color:#475569;">${escapeHtml(ev.source_name)}</span><br/>
              <span style="color:#64748B;">Observed: ${observedLabel}</span>
            </div>`
          );
          marker.addTo(group);
        });
    }
  }, [
    regions,
    selectedRegion.id,
    assessments,
    incidents,
    shelters,
    seismicEvents,
    monitoringEvents,
    showZones,
    showIncidents,
    showShelters,
    showSeismic,
    showMonitoringEvents,
    focusHazard,
    lang,
    onSelectRegion,
  ]);

  return (
    <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
      {/* Clean Layer Toolbar */}
      <div className="px-4 py-3 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[#10243A]">
            {t(lang, 'Interactive Multi-Hazard Map', 'ইন্টারঅ্যাক্টিভ বহু-দুর্যোগ মানচিত্র')}
          </h3>
          <p className="text-xs text-[#64748B]">
            {t(
              lang,
              'Click markers or monitoring zones for verified details · OpenStreetMap',
              'বিস্তারিত জানতে মার্কার বা পর্যবেক্ষণ এলাকায় ক্লিক করুন · OpenStreetMap'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Map layer controls">
          <button
            type="button"
            onClick={() => setShowZones((v) => !v)}
            aria-pressed={showZones}
            className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
              showZones
                ? 'bg-[#10243A] text-white border-[#10243A]'
                : 'bg-white text-[#475569] border-[#E2E8F0] hover:bg-[#F8FAFC]'
            }`}
          >
            {t(lang, 'Risk Zones', 'ঝুঁকি এলাকা')}
          </button>
          <button
            type="button"
            onClick={() => setShowIncidents((v) => !v)}
            aria-pressed={showIncidents}
            className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
              showIncidents
                ? 'bg-[#DC2626] text-white border-[#DC2626]'
                : 'bg-white text-[#475569] border-[#E2E8F0] hover:bg-[#F8FAFC]'
            }`}
          >
            {t(lang, 'Incidents', 'রিপোর্ট')}
          </button>
          <button
            type="button"
            onClick={() => setShowShelters((v) => !v)}
            aria-pressed={showShelters}
            className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
              showShelters
                ? 'bg-[#16A36A] text-white border-[#16A36A]'
                : 'bg-white text-[#475569] border-[#E2E8F0] hover:bg-[#F8FAFC]'
            }`}
          >
            {t(lang, 'Shelters & Stations', 'আশ্রয়কেন্দ্র')}
          </button>
          <button
            type="button"
            onClick={() => setShowSeismic((v) => !v)}
            aria-pressed={showSeismic}
            className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
              showSeismic
                ? 'bg-[#D97706] text-white border-[#D97706]'
                : 'bg-white text-[#475569] border-[#E2E8F0] hover:bg-[#F8FAFC]'
            }`}
          >
            {t(lang, 'USGS Seismic', 'ভূকম্পন')}
          </button>
          {monitoringEvents !== undefined && (
            <button
              type="button"
              onClick={() => setShowMonitoringEvents((v) => !v)}
              aria-pressed={showMonitoringEvents}
              className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                showMonitoringEvents
                  ? 'bg-[#7C3AED] text-white border-[#7C3AED]'
                  : 'bg-white text-[#475569] border-[#E2E8F0] hover:bg-[#F8FAFC]'
              }`}
            >
              {t(lang, 'Live Events', 'লাইভ ঘটনা')} ({monitoringEvents.length})
            </button>
          )}
        </div>
      </div>

      {/* Map Viewport */}
      <div
        ref={containerRef}
        data-testid="disaster-leaflet-map"
        className={`w-full ${heightClass} bg-[#E2E8F0]`}
      />

      {/* Compact Legend */}
      <div className="px-4 py-2 bg-[#F8FAFC] border-t border-[#E2E8F0] flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px] text-[#475569]">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#16A36A] inline-block" />
          {t(lang, 'Shelter', 'আশ্রয়কেন্দ্র')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#DC2626] inline-block" />
          {t(lang, 'Fire Station / Incident', 'ফায়ার স্টেশন / রিপোর্ট')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#0891B2] inline-block" />
          {t(lang, 'Flood Zone / Report', 'বন্যা এলাকা / রিপোর্ট')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#D97706] inline-block" />
          {t(lang, 'Verified USGS Tremor', 'যাচাইকৃত ভূকম্পন')}
        </span>
        {monitoringEvents !== undefined && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#7C3AED] inline-block" />
            {t(lang, 'Live Monitoring Event / Bulletin', 'লাইভ পর্যবেক্ষণ / বুলেটিন')}
          </span>
        )}
      </div>
    </div>
  );
}
