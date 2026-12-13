import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppShell } from './components/layout/AppShell';
import { OverviewDashboard } from './components/dashboard/OverviewDashboard';
import { DisasterMap } from './components/map/DisasterMap';
import { HazardDetailView } from './components/hazards/HazardDetailView';
import { HazardsDirectoryView } from './components/hazards/HazardsDirectoryView';
import { ReportEmergencyModal } from './components/reporting/ReportEmergencyModal';
import { PrepareViews } from './components/lifecycle/PrepareViews';
import { RespondViews } from './components/lifecycle/RespondViews';
import { RecoverSupportViews } from './components/lifecycle/RecoverSupportViews';
import { RoleAuthModal } from './components/relief/RoleAuthModal';
import { CitizenAssistancePortal } from './components/relief/CitizenAssistancePortal';
import { DistrictReliefDashboard } from './components/relief/DistrictReliefDashboard';
import { AllocationInventoryView } from './components/relief/AllocationInventoryView';
import { DistributionTrackingView, NgoDonorPortalView } from './components/relief/DistributionNgoViews';
import { ReliefAdminAnalyticsView, ReliefOperationsMapView } from './components/relief/ReliefMapAndAdminViews';
import { reliefApi, type ReliefStateResponse } from './lib/reliefApi';
import { LiveMonitoringCenter } from './modules/live-monitoring/components/LiveMonitoringCenter';
import { LIVE_MONITORING_ENABLED, useLiveMonitoring } from './modules/live-monitoring/hooks/useLiveMonitoring';
import {
  INITIAL_ALERTS,
  INITIAL_INCIDENTS,
  INITIAL_RECOVERY_PROJECTS,
  INITIAL_RESCUE_REQUESTS,
  INITIAL_SHELTERS,
  MONITORING_REGIONS,
} from './data/bangladeshData';
import {
  deriveOverallSituation,
  evaluateCycloneRisk,
  evaluateEarthquakeRisk,
  evaluateFireRisk,
  evaluateFloodRisk,
  evaluateLandslideRisk,
} from './lib/riskEngine';
import { transitionIncident } from './lib/incidentWorkflow';
import {
  signInWithGoogle,
  signOutUser,
  subscribeAuth,
  syncIncidentToFirestoreIfSignedIn,
} from './lib/firebase';
import type {
  DataSourceStatus,
  DisasterAlert,
  EmergencyIncident,
  HazardId,
  IncidentStatus,
  Language,
  LiveWeatherTelemetry,
  NavSectionId,
  RecoveryProject,
  RescueRequest,
  SeismicEvent,
  ShelterFacility,
  UserRole,
} from './types/disaster';
import type { ReliefUserSession } from './types/relief';

const STORAGE_KEYS = {
  incidents: 'pashe_achi_incidents_v2',
  alerts: 'pashe_achi_alerts_v2',
  rescue: 'pashe_achi_rescue_v2',
  shelters: 'pashe_achi_shelters_v2',
  recovery: 'pashe_achi_recovery_v2',
  lang: 'pashe_achi_lang_v2',
};

function loadStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [activeNav, setActiveNav] = useState<NavSectionId>('overview');
  const [lang, setLang] = useState<Language>(() => loadStored<Language>(STORAGE_KEYS.lang, 'en'));
  const [selectedRegionId, setSelectedRegionId] = useState<string>('sylhet');
  const [searchQuery, setSearchQuery] = useState('');

  // Role & Firebase Auth
  const [userRole, setUserRole] = useState<UserRole>('responder');
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [userDisplayName, setUserDisplayName] = useState<string>('Duty Responder');

  // Core Operational State (persisted locally + mirrored to Firestore when signed in)
  const [incidents, setIncidents] = useState<EmergencyIncident[]>(() =>
    loadStored(STORAGE_KEYS.incidents, INITIAL_INCIDENTS)
  );
  const [alerts, setAlerts] = useState<DisasterAlert[]>(() =>
    loadStored(STORAGE_KEYS.alerts, INITIAL_ALERTS)
  );
  const [rescueRequests, setRescueRequests] = useState<RescueRequest[]>(() =>
    loadStored(STORAGE_KEYS.rescue, INITIAL_RESCUE_REQUESTS)
  );
  const [shelters, setShelters] = useState<ShelterFacility[]>(() =>
    loadStored(STORAGE_KEYS.shelters, INITIAL_SHELTERS)
  );
  const [recoveryProjects, setRecoveryProjects] = useState<RecoveryProject[]>(() =>
    loadStored(STORAGE_KEYS.recovery, INITIAL_RECOVERY_PROJECTS)
  );

  // Live Telemetry State
  const [weatherByRegion, setWeatherByRegion] = useState<Record<string, LiveWeatherTelemetry | null>>({});
  const [seismicEvents, setSeismicEvents] = useState<SeismicEvent[]>([]);
  const [usgsAvailable, setUsgsAvailable] = useState<boolean>(true);
  const [ffwcReachable, setFfwcReachable] = useState<boolean>(false);
  const [loadingTelemetry, setLoadingTelemetry] = useState<boolean>(false);

  // Report Modal
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportPresetHazard, setReportPresetHazard] = useState<HazardId>('flood');

  // Relief Operations Portal Auth & State (token kept strictly in React memory, never localStorage)
  const [reliefToken, setReliefToken] = useState<string | null>(null);
  const [reliefSession, setReliefSession] = useState<ReliefUserSession | null>(null);
  const [reliefData, setReliefData] = useState<ReliefStateResponse | null>(null);
  const [roleAuthOpen, setRoleAuthOpen] = useState(false);
  const [districtReliefContextId, setDistrictReliefContextId] = useState<string>('all');

  // Additive Live Monitoring Center state (independently removable via VITE_ENABLE_LIVE_MONITORING=false)
  const liveMonitoring = useLiveMonitoring(
    selectedRegionId,
    reliefToken,
    reliefSession?.role === 'super_admin'
  );

  const selectedRegion = useMemo(
    () => MONITORING_REGIONS.find((r) => r.id === selectedRegionId) || MONITORING_REGIONS[0],
    [selectedRegionId]
  );

  // Load read-only district monitoring context for authorized officers on District Relief Ops
  useEffect(() => {
    if (!LIVE_MONITORING_ENABLED || activeNav !== 'relief-district' || !reliefToken || !reliefSession) {
      return;
    }
    if (reliefSession.role !== 'district_officer' && reliefSession.role !== 'super_admin') {
      return;
    }
    let targetDistrict =
      districtReliefContextId !== 'all' ? districtReliefContextId : selectedRegionId;
    if (
      reliefSession.role === 'district_officer' &&
      !reliefSession.assignedDistrictIds.includes(targetDistrict)
    ) {
      targetDistrict = reliefSession.assignedDistrictIds[0] || targetDistrict;
    }
    void liveMonitoring.loadDistrictContext(targetDistrict);
  }, [
    activeNav,
    districtReliefContextId,
    selectedRegionId,
    reliefToken,
    reliefSession,
    liveMonitoring.loadDistrictContext,
  ]);

  // Persist operational state
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.incidents, JSON.stringify(incidents));
      localStorage.setItem(STORAGE_KEYS.alerts, JSON.stringify(alerts));
      localStorage.setItem(STORAGE_KEYS.rescue, JSON.stringify(rescueRequests));
      localStorage.setItem(STORAGE_KEYS.shelters, JSON.stringify(shelters));
      localStorage.setItem(STORAGE_KEYS.recovery, JSON.stringify(recoveryProjects));
      localStorage.setItem(STORAGE_KEYS.lang, JSON.stringify(lang));
    } catch {
      // ignore storage quota limits
    }
  }, [incidents, alerts, rescueRequests, shelters, recoveryProjects, lang]);

  // Firebase Auth Subscription
  useEffect(() => {
    const unsub = subscribeAuth((user) => {
      if (user) {
        setUserEmail(user.email || null);
        setUserDisplayName(user.displayName || user.email || 'Verified User');
        if (user.email === 'groupstudy.hsc@gmail.com' || user.email === 'alamfahim1990f@gmail.com') {
          setUserRole('admin');
        }
      } else {
        setUserEmail(null);
      }
    });
    return () => unsub();
  }, []);

  // Fetch Live External Feeds via Server Proxy
  const fetchTelemetry = useCallback(async (regionId: string) => {
    setLoadingTelemetry(true);
    try {
      const [wRes, eqRes, srcRes] = await Promise.allSettled([
        fetch(`/api/hazards/weather?regionId=${encodeURIComponent(regionId)}`),
        fetch('/api/hazards/earthquakes'),
        fetch('/api/hazards/sources'),
      ]);

      if (wRes.status === 'fulfilled') {
        const wData: LiveWeatherTelemetry = await wRes.value.json();
        setWeatherByRegion((prev) => ({ ...prev, [regionId]: wData }));
      }

      if (eqRes.status === 'fulfilled' && eqRes.value.ok) {
        const eqData = await eqRes.value.json();
        setUsgsAvailable(Boolean(eqData.available));
        setSeismicEvents(Array.isArray(eqData.events) ? eqData.events : []);
      } else {
        setUsgsAvailable(false);
      }

      if (srcRes.status === 'fulfilled' && srcRes.value.ok) {
        const srcData = await srcRes.value.json();
        setFfwcReachable(Boolean(srcData.ffwcReachable));
      }
    } finally {
      setLoadingTelemetry(false);
    }
  }, []);

  useEffect(() => {
    fetchTelemetry(selectedRegionId);
  }, [selectedRegionId, fetchTelemetry]);

  // Fetch Relief Operations State (scoped server-side by authenticated Bearer token)
  const refreshReliefState = useCallback(async (overrideToken?: string | null) => {
    const activeToken = overrideToken !== undefined ? overrideToken : reliefToken;
    if (!activeToken) return;
    try {
      const state = await reliefApi.fetchState(activeToken);
      setReliefData(state);
      if (state.user) {
        setReliefSession(state.user);
      }
    } catch {
      // Keep previous state cleanly if network hiccups
    }
  }, [reliefToken]);

  // Bootstrap default development officer session in memory so relief dashboards load immediately
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await reliefApi.login('officer.sunamganj@pasheachi.org.bd', 'Officer@2026');
        if (!active) return;
        setReliefToken(res.token);
        setReliefSession(res.user);
        setUserDisplayName(res.user.name);
        const state = await reliefApi.fetchState(res.token);
        if (active) setReliefData(state);
      } catch {
        // Session stays unauthenticated until user opens Role Login
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleReliefAuthenticated = useCallback(
    async (token: string, user: ReliefUserSession) => {
      setReliefToken(token);
      setReliefSession(user);
      setUserDisplayName(user.name);
      if (user.role === 'citizen') setUserRole('citizen');
      else if (user.role === 'super_admin') setUserRole('admin');
      else setUserRole('responder');

      await refreshReliefState(token);

      if (user.role === 'citizen') setActiveNav('relief-portal');
      else if (user.role === 'district_officer') setActiveNav('relief-district');
      else if (user.role === 'ngo') setActiveNav('relief-ngo');
      else if (user.role === 'super_admin') setActiveNav('relief-admin');
    },
    [refreshReliefState]
  );

  const handleMarkReliefNotificationsRead = useCallback(async () => {
    if (!reliefToken) return;
    try {
      await reliefApi.markNotificationsRead(reliefToken);
      await refreshReliefState(reliefToken);
    } catch {
      // ignore
    }
  }, [reliefToken, refreshReliefState]);

  const currentWeather = weatherByRegion[selectedRegion.id] ?? null;

  // Compute Multi-Hazard Risk Assessments
  const assessments = useMemo(() => {
    const regionFloodIncidents = incidents.filter(
      (i) => i.hazard === 'flood' && i.regionId === selectedRegion.id && i.status !== 'Resolved' && i.status !== 'Rejected'
    );
    return [
      evaluateFloodRisk(selectedRegion, currentWeather, regionFloodIncidents),
      evaluateCycloneRisk(selectedRegion, currentWeather),
      evaluateEarthquakeRisk(selectedRegion, seismicEvents, usgsAvailable),
      evaluateLandslideRisk(selectedRegion, currentWeather),
      evaluateFireRisk(selectedRegion, incidents),
    ];
  }, [selectedRegion, currentWeather, seismicEvents, usgsAvailable, incidents]);

  const overallSituation = useMemo(() => deriveOverallSituation(assessments), [assessments]);

  const dataSources: DataSourceStatus[] = useMemo(
    () => [
      {
        id: 'open-meteo',
        name: 'Open-Meteo Weather & GloFAS v4 River Discharge',
        hazards: ['flood', 'cyclone', 'landslide'],
        updateFrequency: '10 min cache / hourly model',
        lastUpdated: currentWeather?.fetchedAt ?? null,
        status: currentWeather && currentWeather.provenance !== 'unavailable' ? 'Operational' : 'Unavailable',
        provenance: currentWeather?.provenance ?? 'unavailable',
        attribution: 'Open-Meteo & Copernicus GloFAS (Non-commercial guidance)',
      },
      {
        id: 'usgs',
        name: 'USGS FDSN Earthquake Event Web Service',
        hazards: ['earthquake'],
        updateFrequency: '10 min cache / near real-time',
        lastUpdated: seismicEvents[0]?.timeIso ?? null,
        status: usgsAvailable ? 'Operational' : 'Unavailable',
        provenance: usgsAvailable ? 'live_observation' : 'unavailable',
        attribution: 'U.S. Geological Survey (M2.5+ Bangladesh Region)',
      },
      {
        id: 'ffwc',
        name: 'FFWC Bangladesh Official API Probe',
        hazards: ['flood'],
        updateFrequency: '5 min status check',
        lastUpdated: new Date().toISOString(),
        status: ffwcReachable ? 'Operational' : 'Demo Fallback',
        provenance: ffwcReachable ? 'official_forecast' : 'demo',
        attribution: 'Flood Forecasting & Warning Centre (BWDB)',
      },
      {
        id: 'bmd',
        name: 'Bangladesh Meteorological Department (BMD)',
        hazards: ['cyclone', 'flood'],
        updateFrequency: 'Official manual verification',
        lastUpdated: null,
        status: 'Demo Fallback',
        provenance: 'demo',
        attribution: 'Official storm tracks only via verified BMD bulletins',
      },
      {
        id: 'osm',
        name: 'OpenStreetMap Geospatial Tiles',
        hazards: ['flood', 'cyclone', 'earthquake', 'landslide', 'fire'],
        updateFrequency: 'Live tile layer',
        lastUpdated: new Date().toISOString(),
        status: 'Operational',
        provenance: 'live_observation',
        attribution: '© OpenStreetMap contributors',
      },
    ],
    [currentWeather, seismicEvents, usgsAvailable, ffwcReachable]
  );

  const handleOpenHazard = (hazard: HazardId) => {
    setActiveNav(`hazard-${hazard}` as NavSectionId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenReportModal = (preset?: HazardId) => {
    setReportPresetHazard(preset ?? 'flood');
    setReportModalOpen(true);
  };

  const handleSubmitIncident = (newIncident: EmergencyIncident) => {
    setIncidents((prev) => [newIncident, ...prev]);
    // Mirror into existing Flood-to-Action Firestore if signed in
    void syncIncidentToFirestoreIfSignedIn(newIncident);
  };

  const handleTransitionIncident = (
    incidentId: string,
    nextStatus: IncidentStatus,
    note: string,
    assignedTeam?: string
  ) => {
    setIncidents((prev) =>
      prev.map((inc) => {
        if (inc.id !== incidentId) return inc;
        const result = transitionIncident(
          inc,
          nextStatus,
          userDisplayName,
          userRole,
          note,
          assignedTeam
        );
        return result.ok ? result.incident : inc;
      })
    );
  };

  const handlePublishAlert = (newAlert: DisasterAlert) => {
    setAlerts((prev) => [newAlert, ...prev]);
  };

  const handleApproveRescue = (rescueId: string, unitName: string) => {
    setRescueRequests((prev) =>
      prev.map((r) =>
        r.id === rescueId
          ? { ...r, humanApproved: true, assignedUnit: unitName, status: 'Team Dispatched' }
          : r
      )
    );
  };

  const handleAdvanceRescue = (rescueId: string, nextStatus: RescueRequest['status']) => {
    setRescueRequests((prev) =>
      prev.map((r) => (r.id === rescueId ? { ...r, status: nextStatus } : r))
    );
  };

  const handleUpdateShelterStatus = (shelterId: string, status: ShelterFacility['status']) => {
    setShelters((prev) => prev.map((s) => (s.id === shelterId ? { ...s, status } : s)));
  };

  const handleAddRecoveryProject = (project: RecoveryProject) => {
    setRecoveryProjects((prev) => [project, ...prev]);
  };

  const handleGoogleSignIn = async () => {
    try {
      await signInWithGoogle();
    } catch {
      // Popup closed or blocked in preview iframe — continue cleanly in pilot session
    }
  };

  const handleSignOut = async () => {
    try {
      await signOutUser();
    } catch {
      // ignore
    }
  };

  const renderActiveHazardPage = (hazard: HazardId) => {
    const assessment = assessments.find((a) => a.hazard === hazard) || assessments[0];
    return (
      <HazardDetailView
        hazard={hazard}
        lang={lang}
        regions={MONITORING_REGIONS}
        selectedRegion={selectedRegion}
        onSelectRegion={setSelectedRegionId}
        assessment={assessment}
        weather={currentWeather}
        seismicEvents={seismicEvents}
        alerts={alerts}
        incidents={incidents}
        shelters={shelters}
        onBack={() => setActiveNav('overview')}
        onOpenReportModal={handleOpenReportModal}
      />
    );
  };

  return (
    <>
      <AppShell
        activeNav={activeNav}
        onNavigate={setActiveNav}
        lang={lang}
        onToggleLang={() => setLang((prev) => (prev === 'en' ? 'bn' : 'en'))}
        regions={MONITORING_REGIONS}
        selectedRegion={selectedRegion}
        onSelectRegion={setSelectedRegionId}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        alerts={alerts}
        userRole={userRole}
        onRoleChange={setUserRole}
        userEmail={userEmail}
        onSignInGoogle={handleGoogleSignIn}
        onSignOut={handleSignOut}
        onOpenReportModal={() => handleOpenReportModal()}
        reliefSession={reliefSession}
        reliefNotifications={reliefData?.state.notifications ?? []}
        onOpenRoleAuth={() => setRoleAuthOpen(true)}
        onMarkReliefNotificationsRead={handleMarkReliefNotificationsRead}
      >
        {activeNav === 'overview' && (
          <OverviewDashboard
            lang={lang}
            regions={MONITORING_REGIONS}
            selectedRegion={selectedRegion}
            onSelectRegion={setSelectedRegionId}
            assessments={assessments}
            situationStatus={overallSituation.status}
            hasMissingData={overallSituation.hasMissingData}
            alerts={alerts}
            incidents={incidents}
            shelters={shelters}
            rescueRequests={rescueRequests}
            seismicEvents={seismicEvents}
            loadingTelemetry={loadingTelemetry}
            onRefreshTelemetry={() => fetchTelemetry(selectedRegion.id)}
            onOpenHazard={handleOpenHazard}
            onNavigate={setActiveNav}
            onOpenReportModal={handleOpenReportModal}
          />
        )}

        {activeNav === 'live-monitoring' && LIVE_MONITORING_ENABLED && (
          <LiveMonitoringCenter
            lang={lang}
            regions={MONITORING_REGIONS}
            selectedRegion={selectedRegion}
            onSelectRegion={setSelectedRegionId}
            session={reliefSession}
            token={reliefToken}
            overview={liveMonitoring.overview}
            history={liveMonitoring.history}
            telemetryRecords={liveMonitoring.telemetryRecords}
            adminLogs={liveMonitoring.adminLogs}
            loading={liveMonitoring.loading}
            error={liveMonitoring.error}
            autoRefreshEnabled={liveMonitoring.autoRefreshEnabled}
            lastUiRefreshedAt={liveMonitoring.lastUiRefreshedAt}
            onToggleAutoRefresh={liveMonitoring.toggleAutoRefresh}
            onRefresh={liveMonitoring.refresh}
            onOpenRoleAuth={() => setRoleAuthOpen(true)}
            onPromoteAlert={handlePublishAlert}
          />
        )}

        {activeNav === 'map' && (
          <div className="space-y-4">
            <DisasterMap
              regions={MONITORING_REGIONS}
              selectedRegion={selectedRegion}
              assessments={assessments}
              incidents={incidents}
              shelters={shelters}
              seismicEvents={seismicEvents}
              monitoringEvents={LIVE_MONITORING_ENABLED ? (liveMonitoring.overview?.events ?? []) : undefined}
              lang={lang}
              heightClass="h-[calc(100vh-190px)] min-h-[480px]"
              onSelectRegion={setSelectedRegionId}
            />
          </div>
        )}

        {activeNav === 'hazards' && (
          <HazardsDirectoryView
            lang={lang}
            selectedRegion={selectedRegion}
            assessments={assessments}
            onOpenHazard={handleOpenHazard}
          />
        )}

        {activeNav === 'hazard-flood' && renderActiveHazardPage('flood')}
        {activeNav === 'hazard-cyclone' && renderActiveHazardPage('cyclone')}
        {activeNav === 'hazard-earthquake' && renderActiveHazardPage('earthquake')}
        {activeNav === 'hazard-landslide' && renderActiveHazardPage('landslide')}
        {activeNav === 'hazard-fire' && renderActiveHazardPage('fire')}

        {(activeNav === 'risk-assessment' || activeNav === 'prevention' || activeNav === 'early-warnings') && (
          <PrepareViews
            mode={activeNav}
            lang={lang}
            regions={MONITORING_REGIONS}
            selectedRegion={selectedRegion}
            onSelectRegion={setSelectedRegionId}
            assessments={assessments}
            alerts={alerts}
            userRole={userRole}
            onPublishAlert={handlePublishAlert}
            onOpenHazard={handleOpenHazard}
          />
        )}

        {(activeNav === 'incidents' || activeNav === 'rescue' || activeNav === 'shelters') && (
          <RespondViews
            mode={activeNav}
            lang={lang}
            userRole={userRole}
            searchQuery={searchQuery}
            incidents={incidents}
            rescueRequests={rescueRequests}
            shelters={shelters}
            onTransitionIncident={handleTransitionIncident}
            onApproveRescue={handleApproveRescue}
            onAdvanceRescue={handleAdvanceRescue}
            onUpdateShelterStatus={handleUpdateShelterStatus}
            onOpenReportModal={handleOpenReportModal}
          />
        )}

        {(activeNav === 'recovery' || activeNav === 'assistant' || activeNav === 'help-safety' || activeNav === 'settings') && (
          <RecoverSupportViews
            mode={activeNav}
            lang={lang}
            selectedRegion={selectedRegion}
            assessments={assessments}
            alerts={alerts}
            incidents={incidents}
            shelters={shelters}
            recoveryProjects={recoveryProjects}
            dataSources={dataSources}
            userRole={userRole}
            userEmail={userEmail}
            onAddRecoveryProject={handleAddRecoveryProject}
            onSignInGoogle={handleGoogleSignIn}
            onSignOut={handleSignOut}
            onRoleChange={setUserRole}
          />
        )}
        {activeNav === 'relief-portal' && (
          <CitizenAssistancePortal
            lang={lang}
            token={reliefToken}
            session={reliefSession}
            regions={MONITORING_REGIONS}
            requests={reliefData?.state.requests ?? []}
            distributions={reliefData?.state.distributions ?? []}
            notifications={reliefData?.state.notifications ?? []}
            onRefreshState={() => refreshReliefState()}
            onOpenAuth={() => setRoleAuthOpen(true)}
            onNavigate={setActiveNav}
            onOpenReportEmergency={() => handleOpenReportModal('flood')}
          />
        )}

        {activeNav === 'relief-district' && (
          <DistrictReliefDashboard
            lang={lang}
            token={reliefToken}
            session={reliefSession}
            regions={MONITORING_REGIONS}
            requests={reliefData?.state.requests ?? []}
            inventory={reliefData?.state.inventory ?? []}
            distributions={reliefData?.state.distributions ?? []}
            monitoringContext={LIVE_MONITORING_ENABLED ? liveMonitoring.districtContext : null}
            onDistrictFilterChange={setDistrictReliefContextId}
            onRefreshState={() => refreshReliefState()}
            onNavigate={setActiveNav}
            onOpenAuth={() => setRoleAuthOpen(true)}
          />
        )}

        {activeNav === 'relief-allocation' && (
          <AllocationInventoryView
            lang={lang}
            token={reliefToken}
            session={reliefSession}
            regions={MONITORING_REGIONS}
            requests={reliefData?.state.requests ?? []}
            inventory={reliefData?.state.inventory ?? []}
            allocations={reliefData?.state.allocations ?? []}
            recommendations={reliefData?.recommendations ?? []}
            onRefreshState={() => refreshReliefState()}
            onNavigate={setActiveNav}
            onOpenAuth={() => setRoleAuthOpen(true)}
          />
        )}

        {activeNav === 'relief-distribution' && (
          <DistributionTrackingView
            lang={lang}
            token={reliefToken}
            session={reliefSession}
            distributions={reliefData?.state.distributions ?? []}
            onRefreshState={() => refreshReliefState()}
            onOpenAuth={() => setRoleAuthOpen(true)}
          />
        )}

        {activeNav === 'relief-ngo' && (
          <NgoDonorPortalView
            lang={lang}
            token={reliefToken}
            session={reliefSession}
            regions={MONITORING_REGIONS}
            organizations={reliefData?.state.organizations ?? []}
            offers={reliefData?.state.offers ?? []}
            distributions={reliefData?.state.distributions ?? []}
            onRefreshState={() => refreshReliefState()}
            onOpenAuth={() => setRoleAuthOpen(true)}
          />
        )}

        {activeNav === 'relief-map' && (
          <ReliefOperationsMapView
            lang={lang}
            session={reliefSession}
            clusters={reliefData?.mapClusters ?? []}
            requests={reliefData?.state.requests ?? []}
            shelters={shelters}
            onSelectDistrict={setSelectedRegionId}
          />
        )}

        {activeNav === 'relief-admin' && (
          <ReliefAdminAnalyticsView
            lang={lang}
            token={reliefToken}
            session={reliefSession}
            regions={MONITORING_REGIONS}
            analytics={reliefData?.analytics ?? null}
            organizations={reliefData?.state.organizations ?? []}
            requests={reliefData?.state.requests ?? []}
            auditLogs={reliefData?.state.auditLogs ?? []}
            usersSummary={reliefData?.usersSummary}
            onRefreshState={() => refreshReliefState()}
            onOpenAuth={() => setRoleAuthOpen(true)}
          />
        )}
      </AppShell>

      <RoleAuthModal
        open={roleAuthOpen}
        onClose={() => setRoleAuthOpen(false)}
        lang={lang}
        regions={MONITORING_REGIONS}
        currentSession={reliefSession}
        onAuthenticated={handleReliefAuthenticated}
        onSignInGoogle={handleGoogleSignIn}
      />

      <ReportEmergencyModal
        open={reportModalOpen}
        onClose={() => setReportModalOpen(false)}
        lang={lang}
        regions={MONITORING_REGIONS}
        defaultRegionId={selectedRegion.id}
        defaultHazard={reportPresetHazard}
        reporterName={userDisplayName}
        onSubmitIncident={handleSubmitIncident}
      />
    </>
  );
}
