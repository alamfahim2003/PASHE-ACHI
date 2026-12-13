import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  Bot,
  Boxes,
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Compass,
  FileCheck2,
  Globe,
  HeartHandshake,
  HelpCircle,
  KeyRound,
  LayoutDashboard,
  LifeBuoy,
  Map as MapIcon,
  MapPin,
  Menu,
  Radio,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  Siren,
  Truck,
  UserCheck,
  X,
} from 'lucide-react';
import type { DisasterAlert, Language, MonitoringRegion, NavSectionId, UserRole } from '../../types/disaster';
import type { ReliefNotification, ReliefUserSession } from '../../types/relief';
import { NAV_LABELS, t } from '../../data/i18n';
import { RiskIndicator } from '../ui/Primitives';

interface AppShellProps {
  activeNav: NavSectionId;
  onNavigate: (nav: NavSectionId) => void;
  lang: Language;
  onToggleLang: () => void;
  regions: MonitoringRegion[];
  selectedRegion: MonitoringRegion;
  onSelectRegion: (regionId: string) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  alerts: DisasterAlert[];
  userRole: UserRole;
  onRoleChange: (role: UserRole) => void;
  userEmail: string | null;
  onSignInGoogle: () => void;
  onSignOut: () => void;
  onOpenReportModal: () => void;
  reliefSession: ReliefUserSession | null;
  reliefNotifications: ReliefNotification[];
  onOpenRoleAuth: () => void;
  onMarkReliefNotificationsRead: () => void;
  children: React.ReactNode;
}

interface NavGroup {
  labelEn: string;
  labelBn: string;
  items: Array<{ id: NavSectionId; icon: React.ReactNode }>;
}

const LIVE_MONITORING_UI_ENABLED = import.meta.env.VITE_ENABLE_LIVE_MONITORING !== 'false';

const NAV_GROUPS: NavGroup[] = [
  {
    labelEn: 'Main',
    labelBn: 'মূল মেনু',
    items: [
      { id: 'overview', icon: <LayoutDashboard className="w-4 h-4 shrink-0" /> },
      ...(LIVE_MONITORING_UI_ENABLED
        ? [{ id: 'live-monitoring' as NavSectionId, icon: <Radio className="w-4 h-4 shrink-0" /> }]
        : []),
      { id: 'map', icon: <MapIcon className="w-4 h-4 shrink-0" /> },
      { id: 'hazards', icon: <Compass className="w-4 h-4 shrink-0" /> },
    ],
  },
  {
    labelEn: 'Relief Operations',
    labelBn: 'ত্রাণ কার্যক্রম',
    items: [
      { id: 'relief-portal', icon: <HeartHandshake className="w-4 h-4 shrink-0" /> },
      { id: 'relief-district', icon: <ClipboardCheck className="w-4 h-4 shrink-0" /> },
      { id: 'relief-allocation', icon: <Boxes className="w-4 h-4 shrink-0" /> },
      { id: 'relief-distribution', icon: <Truck className="w-4 h-4 shrink-0" /> },
      { id: 'relief-ngo', icon: <Building2 className="w-4 h-4 shrink-0" /> },
      { id: 'relief-map', icon: <MapPin className="w-4 h-4 shrink-0" /> },
      { id: 'relief-admin', icon: <BarChart3 className="w-4 h-4 shrink-0" /> },
    ],
  },
  {
    labelEn: 'Prepare',
    labelBn: 'প্রস্তুতি',
    items: [
      { id: 'risk-assessment', icon: <Activity className="w-4 h-4 shrink-0" /> },
      { id: 'prevention', icon: <Shield className="w-4 h-4 shrink-0" /> },
      { id: 'early-warnings', icon: <Radio className="w-4 h-4 shrink-0" /> },
    ],
  },
  {
    labelEn: 'Respond',
    labelBn: 'সাড়াদান',
    items: [
      { id: 'incidents', icon: <Siren className="w-4 h-4 shrink-0" /> },
      { id: 'rescue', icon: <LifeBuoy className="w-4 h-4 shrink-0" /> },
      { id: 'shelters', icon: <Building2 className="w-4 h-4 shrink-0" /> },
    ],
  },
  {
    labelEn: 'Recover',
    labelBn: 'পুনর্বাসন',
    items: [{ id: 'recovery', icon: <FileCheck2 className="w-4 h-4 shrink-0" /> }],
  },
  {
    labelEn: 'Support',
    labelBn: 'সহায়তা',
    items: [
      { id: 'assistant', icon: <Bot className="w-4 h-4 shrink-0" /> },
      { id: 'help-safety', icon: <HelpCircle className="w-4 h-4 shrink-0" /> },
    ],
  },
  {
    labelEn: 'System',
    labelBn: 'সিস্টেম',
    items: [{ id: 'settings', icon: <Settings className="w-4 h-4 shrink-0" /> }],
  },
];

export function AppShell({
  activeNav,
  onNavigate,
  lang,
  onToggleLang,
  regions,
  selectedRegion,
  onSelectRegion,
  searchQuery,
  onSearchChange,
  alerts,
  userRole,
  onRoleChange,
  userEmail,
  onSignInGoogle,
  onSignOut,
  onOpenReportModal,
  reliefSession,
  reliefNotifications,
  onOpenRoleAuth,
  onMarkReliefNotificationsRead,
  children,
}: AppShellProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const toggleGroup = (groupKey: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [groupKey]: !prev[groupKey] }));
  };

  const pageTitle = lang === 'bn' ? NAV_LABELS[activeNav].bn : NAV_LABELS[activeNav].en;
  const highPriorityAlerts = alerts.filter((a) => a.severity === 'HIGH' || a.severity === 'SEVERE' || a.severity === 'CRITICAL');
  const unreadReliefNotifs = reliefNotifications.filter((n) => !n.read);
  const totalBadgeCount = highPriorityAlerts.length + unreadReliefNotifs.length;

  const portalRoleLabel = reliefSession
    ? reliefSession.role === 'citizen'
      ? t(lang, 'Citizen', 'নাগরিক')
      : reliefSession.role === 'district_officer'
        ? t(lang, 'District Officer', 'জেলা কর্মকর্তা')
        : reliefSession.role === 'ngo'
          ? t(lang, 'NGO Partner', 'এনজিও পার্টনার')
          : t(lang, 'Super Admin', 'সুপার অ্যাডমিন')
    : userRole === 'citizen'
      ? t(lang, 'Citizen', 'নাগরিক')
      : userRole === 'responder'
        ? t(lang, 'Responder', 'রেসপন্ডার')
        : userRole === 'coordinator'
          ? t(lang, 'Coordinator', 'সমন্বয়কারী')
          : t(lang, 'Admin', 'অ্যাডমিন');

  const isNavActive = (id: NavSectionId) => {
    if (id === 'hazards' && activeNav.startsWith('hazard-')) return true;
    return activeNav === id;
  };

  const renderSidebarContent = (isMobile = false) => {
    const compact = sidebarCollapsed && !isMobile;

    return (
      <div className="flex flex-col h-full bg-[#0B192C] text-white select-none">
        {/* Executive Brand Lockup Header */}
        <div
          className={`h-16 flex items-center justify-between border-b border-white/[0.08] shrink-0 ${
            compact ? 'px-3 justify-center' : 'px-4'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              onNavigate('overview');
              if (isMobile) setMobileDrawerOpen(false);
            }}
            className="flex items-center gap-3 text-left min-w-0 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA]/50 rounded-xl"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-b from-[#3B82F6] to-[#1D4ED8] ring-1 ring-white/20 shadow-[0_6px_16px_-4px_rgba(37,99,235,0.65)] flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:scale-[1.03]">
              <ShieldAlert className="w-[18px] h-[18px] text-white" />
            </div>
            {!compact && (
              <div className="leading-tight min-w-0">
                <div className="text-[14px] font-bold tracking-[-0.01em] whitespace-nowrap text-white flex items-center gap-1">
                  <span>PASHE ACHI</span>
                  <span className="text-[#60A5FA] font-semibold">AI</span>
                </div>
                <div className="text-[11px] font-medium text-[#8BA3BE] whitespace-nowrap truncate mt-0.5">
                  {lang === 'bn' ? 'পাশে আছি · দুর্যোগ ব্যবস্থাপনা' : 'Disaster Intelligence'}
                </div>
              </div>
            )}
          </button>

          {isMobile ? (
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(false)}
              aria-label={t(lang, 'Close navigation', 'মেনু বন্ধ করুন')}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8BA3BE] hover:text-white hover:bg-white/[0.08] transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          ) : !compact ? (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(true)}
              aria-label="Collapse sidebar"
              className="w-7 h-7 rounded-lg flex items-center justify-center text-[#7E95B0] hover:text-white hover:bg-white/[0.08] transition-colors shrink-0"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          ) : null}
        </div>

        {/* Expand Toggle when Desktop Sidebar is Collapsed */}
        {compact && (
          <div className="px-3 pt-3 flex justify-center">
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              aria-label="Expand sidebar"
              className="w-9 h-8 rounded-lg flex items-center justify-center text-[#8BA3BE] hover:text-white hover:bg-white/[0.08] transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Executive Collapsible Navigation List */}
        <nav
          className="flex-1 overflow-y-auto sidebar-scroll px-3 py-4 space-y-4"
          aria-label="Main navigation"
        >
          {NAV_GROUPS.map((group, groupIdx) => {
            const hasActiveChild = group.items.some((item) => isNavActive(item.id));
            const isGroupCollapsed = !compact && Boolean(collapsedGroups[group.labelEn]) && !hasActiveChild;

            return (
              <div
                key={group.labelEn}
                className={groupIdx > 0 && compact ? 'pt-3 border-t border-white/[0.07]' : ''}
              >
                {!compact && (
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.labelEn)}
                    aria-expanded={!isGroupCollapsed}
                    className="w-full flex items-center justify-between px-2.5 py-1 mb-1 rounded-md text-[11px] font-semibold tracking-[0.03em] text-[#7E95B0] hover:text-[#CBD5E1] transition-colors group"
                  >
                    <span className="truncate">{lang === 'bn' ? group.labelBn : group.labelEn}</span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 text-[#58708C] group-hover:text-[#94A3B8] transition-transform duration-150 shrink-0 ${
                        isGroupCollapsed ? '-rotate-90' : ''
                      }`}
                    />
                  </button>
                )}

                {!isGroupCollapsed && (
                  <div className="space-y-0.5">
                    {group.items.map((item) => {
                      const active = isNavActive(item.id);
                      const label = lang === 'bn' ? NAV_LABELS[item.id].bn : NAV_LABELS[item.id].en;
                      const showAlertCount = item.id === 'early-warnings' && highPriorityAlerts.length > 0;

                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            onNavigate(item.id);
                            if (isMobile) setMobileDrawerOpen(false);
                          }}
                          title={compact ? label : undefined}
                          aria-current={active ? 'page' : undefined}
                          className={`group relative w-full flex items-center gap-2.5 h-9 px-2.5 rounded-lg text-[13px] transition-all duration-150 ${
                            active
                              ? 'bg-white/[0.11] text-white font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                              : 'text-[#A6BBD1] font-medium hover:text-white hover:bg-white/[0.06]'
                          } ${compact ? 'justify-center px-0' : ''}`}
                        >
                          {active && !compact && (
                            <span
                              aria-hidden="true"
                              className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-full bg-[#3B82F6]"
                            />
                          )}
                          <span
                            className={`shrink-0 transition-colors ${
                              active ? 'text-[#60A5FA]' : 'text-[#6E87A3] group-hover:text-[#93C5FD]'
                            }`}
                          >
                            {item.icon}
                          </span>
                          {!compact && (
                            <span className="truncate flex-1 text-left">{label}</span>
                          )}
                          {!compact && showAlertCount && (
                            <span className="text-[11px] font-mono-num font-semibold text-[#FCA5A5] shrink-0">
                              {highPriorityAlerts.length}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* Refined Executive Footer: Portal Identity + Emergency Action */}
        <div className="p-3 border-t border-white/[0.08] space-y-2.5 shrink-0 bg-[#091526]/70">
          {!compact && (
            <button
              type="button"
              onClick={() => {
                onOpenRoleAuth();
                if (isMobile) setMobileDrawerOpen(false);
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.07] transition-colors text-left group"
            >
              <div className="w-7 h-7 rounded-lg bg-[#1E3A5F] text-[#93C5FD] flex items-center justify-center shrink-0 text-xs font-bold">
                <UserCheck className="w-3.5 h-3.5" />
              </div>
              <div className="min-w-0 flex-1 leading-tight">
                <p className="text-xs font-semibold text-white truncate">
                  {reliefSession ? reliefSession.name : portalRoleLabel}
                </p>
                <p className="text-[10.5px] text-[#7E95B0] truncate mt-0.5">
                  {reliefSession
                    ? portalRoleLabel
                    : t(lang, 'Switch portal role', 'পোর্টাল ভূমিকা পরিবর্তন')}
                </p>
              </div>
              <KeyRound className="w-3.5 h-3.5 text-[#6E87A3] group-hover:text-[#93C5FD] shrink-0 transition-colors" />
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              onOpenReportModal();
              if (isMobile) setMobileDrawerOpen(false);
            }}
            title={compact ? t(lang, 'Report Emergency', 'জরুরি রিপোর্ট করুন') : undefined}
            className="w-full h-10 flex items-center justify-center gap-2 px-3 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] active:scale-[0.99] text-white text-[13px] font-semibold shadow-[0_8px_20px_-6px_rgba(220,38,38,0.6)] ring-1 ring-white/10 transition-all whitespace-nowrap"
          >
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {!compact && (
              <span>{t(lang, 'Report Emergency', 'জরুরি রিপোর্ট করুন')}</span>
            )}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen flex bg-[#F5F7FA] text-[#10243A]">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 transition-[width] duration-200 border-r border-[#0B192C]/15 ${
          sidebarCollapsed ? 'w-[72px]' : 'w-[260px]'
        }`}
      >
        <div className="sticky top-0 h-screen">{renderSidebarContent(false)}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#081322]/60 backdrop-blur-[2px]"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <div className="relative w-[280px] max-w-[84vw] h-full z-10 shadow-[0_24px_60px_rgba(0,0,0,0.45)]">
            {renderSidebarContent(true)}
          </div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Navigation Bar */}
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-[#E2E8F0] px-3 sm:px-4 lg:px-6 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label={t(lang, 'Open navigation menu', 'মেনু খুলুন')}
              className="lg:hidden p-2 -ml-1 rounded-lg text-[#10243A] hover:bg-[#F1F5F9] shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-sm sm:text-base lg:text-lg font-bold tracking-tight text-[#10243A] truncate">
              {pageTitle}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {/* Location Selector (sm+ inline in header) */}
            <label className="hidden sm:flex relative items-center">
              <span className="sr-only">{t(lang, 'Select monitoring area', 'পর্যবেক্ষণ এলাকা নির্বাচন করুন')}</span>
              <MapPin className="w-3.5 h-3.5 text-[#2563EB] absolute left-2.5 pointer-events-none" />
              <select
                value={selectedRegion.id}
                onChange={(e) => onSelectRegion(e.target.value)}
                aria-label={t(lang, 'Monitoring Area', 'পর্যবেক্ষণ এলাকা')}
                className="pl-8 pr-7 py-1.5 text-sm font-medium bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg text-[#10243A] hover:border-[#CBD5E1] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 max-w-[200px] truncate"
              >
                {regions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {lang === 'bn' ? r.nameBn : r.nameEn}
                  </option>
                ))}
              </select>
            </label>

            {/* Search Input (desktop/tablet) */}
            <div className="hidden md:flex items-center relative">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={t(lang, 'Search alerts, shelters...', 'সতর্কতা, আশ্রয়কেন্দ্র খুঁজুন...')}
                aria-label={t(lang, 'Search platform', 'অনুসন্ধান করুন')}
                className="w-48 xl:w-60 pl-9 pr-3 py-1.5 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg text-[#10243A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:bg-white"
              />
            </div>

            {/* Language Switcher */}
            <button
              type="button"
              onClick={onToggleLang}
              aria-label={t(lang, 'Switch language to Bengali', 'Switch language to English')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs sm:text-sm font-semibold bg-[#F8FAFC] hover:bg-[#EFF6FF] text-[#10243A] border border-[#E2E8F0] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Globe className="w-3.5 h-3.5 text-[#2563EB]" />
              <span>{lang === 'en' ? 'বাংলা' : 'EN'}</span>
            </button>

            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotificationsOpen((o) => !o);
                  setProfileOpen(false);
                }}
                aria-label={t(lang, 'Open alerts notifications', 'সতর্কতা বিজ্ঞপ্তি দেখুন')}
                className="relative p-2 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-[#10243A] transition-colors"
              >
                <Bell className="w-4 h-4" />
                {totalBadgeCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#DC2626] text-white text-[10px] font-bold flex items-center justify-center font-mono-num">
                    {totalBadgeCount}
                  </span>
                )}
              </button>

              {notificationsOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-[#E2E8F0] rounded-xl shadow-lg p-4 z-40">
                  {reliefNotifications.length > 0 && (
                    <div className="mb-3 pb-2.5 border-b border-[#E2E8F0]">
                      <div className="flex items-center justify-between pb-1.5">
                        <span className="text-xs font-bold text-[#10243A]">
                          {t(lang, 'Relief Operations Updates', 'ত্রাণ কার্যক্রম আপডেট')}
                        </span>
                        {unreadReliefNotifs.length > 0 && (
                          <button
                            type="button"
                            onClick={onMarkReliefNotificationsRead}
                            className="text-[11px] font-semibold text-[#2563EB] hover:underline"
                          >
                            {t(lang, 'Mark read', 'পঠিত করুন')}
                          </button>
                        )}
                      </div>
                      <div className="space-y-2 max-h-40 overflow-y-auto">
                        {reliefNotifications.slice(0, 4).map((n) => (
                          <div
                            key={n.id}
                            className={`p-2 rounded-lg text-xs border ${
                              n.read ? 'bg-[#F8FAFC] border-[#F1F5F9]' : 'bg-[#EFF6FF] border-[#BFDBFE]'
                            }`}
                          >
                            <p className="font-semibold text-[#10243A]">
                              {lang === 'bn' ? n.titleBn : n.titleEn}
                            </p>
                            <p className="text-[11px] text-[#475569] mt-0.5 line-clamp-2">
                              {lang === 'bn' ? n.bodyBn : n.bodyEn}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between pb-2 border-b border-[#F1F5F9]">
                    <span className="text-sm font-semibold text-[#10243A]">
                      {t(lang, 'Recent Hazard Alerts', 'সাম্প্রতিক দুর্যোগ সতর্কতা')}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setNotificationsOpen(false);
                        onNavigate('early-warnings');
                      }}
                      className="text-xs font-semibold text-[#2563EB] hover:underline"
                    >
                      {t(lang, 'View all', 'সব দেখুন')}
                    </button>
                  </div>
                  <div className="divide-y divide-[#F1F5F9] max-h-56 overflow-y-auto mt-1">
                    {alerts.slice(0, 4).map((alert) => (
                      <div key={alert.id} className="py-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#10243A] truncate">
                            {lang === 'bn' ? alert.titleBn : alert.titleEn}
                          </span>
                          <RiskIndicator level={alert.severity} lang={lang} compact />
                        </div>
                        <p className="text-xs text-[#64748B] mt-1 line-clamp-2">
                          {lang === 'bn' ? alert.areaBn : alert.areaEn} · {alert.verificationStatus}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Direct Role Portal Login / Switcher Button */}
            <button
              type="button"
              onClick={onOpenRoleAuth}
              data-testid="open-role-auth-btn"
              className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] hover:bg-[#DBEAFE] text-xs font-semibold text-[#1D4ED8] transition-colors whitespace-nowrap shrink-0"
            >
              <KeyRound className="w-3.5 h-3.5 shrink-0" />
              <span>{t(lang, 'Role Login', 'পোর্টাল লগইন')}</span>
            </button>

            {/* Profile & Access Role Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((o) => !o);
                  setNotificationsOpen(false);
                }}
                aria-label={t(lang, 'Open user profile and role menu', 'ব্যবহারকারী ও ভূমিকা মেনু')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-xs sm:text-sm font-medium text-[#10243A] whitespace-nowrap shrink-0"
              >
                <UserCheck className="w-4 h-4 text-[#2563EB]" />
                <span className="hidden sm:inline">{portalRoleLabel}</span>
                <ChevronDown className="w-3.5 h-3.5 text-[#64748B]" />
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-72 bg-white border border-[#E2E8F0] rounded-xl shadow-lg p-3 z-40">
                  <div className="pb-2.5 border-b border-[#F1F5F9]">
                    <p className="text-xs font-bold text-[#10243A] truncate">
                      {reliefSession ? reliefSession.name : userEmail || t(lang, 'Guest / Pilot Session', 'অতিথি / পাইলট সেশন')}
                    </p>
                    <p className="text-[11px] text-[#64748B] mt-0.5 truncate">
                      {reliefSession
                        ? `${reliefSession.email} · ${portalRoleLabel}`
                        : t(lang, 'Switch role or sign in to Relief Portal', 'ত্রাণ পোর্টালে লগইন বা ভূমিকা পরিবর্তন করুন')}
                    </p>
                    {reliefSession && reliefSession.assignedDistrictIds.length > 0 && (
                      <p className="text-[11px] text-[#2563EB] mt-0.5">
                        {t(lang, 'Districts:', 'জেলা:')} {reliefSession.assignedDistrictIds.join(', ')}
                      </p>
                    )}
                  </div>

                  <div className="py-2 border-b border-[#F1F5F9]">
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        onOpenRoleAuth();
                      }}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      {t(lang, 'Switch Relief Role / Sign In', 'ত্রাণ পোর্টাল লগইন / ভূমিকা বদল')}
                    </button>
                  </div>

                  <div className="py-2 space-y-1">
                    <p className="px-2 text-[10px] font-semibold uppercase tracking-wide text-[#64748B]">
                      {t(lang, 'Incident Workflow Role', 'দুর্যোগ সাড়াদান ভূমিকা')}
                    </p>
                    {(['citizen', 'responder', 'coordinator', 'admin'] as UserRole[]).map((role) => (
                      <button
                        key={role}
                        type="button"
                        onClick={() => {
                          onRoleChange(role);
                          setProfileOpen(false);
                        }}
                        className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center justify-between ${
                          userRole === role
                            ? 'bg-[#EFF6FF] text-[#2563EB] font-semibold'
                            : 'text-[#334155] hover:bg-[#F8FAFC]'
                        }`}
                      >
                        <span className="capitalize">{role}</span>
                        <span className="text-[10px] text-[#64748B]">
                          {role === 'citizen'
                            ? 'Report'
                            : role === 'responder'
                              ? 'Verify'
                              : role === 'coordinator'
                                ? 'Publish'
                                : 'Full'}
                        </span>
                      </button>
                    ))}
                  </div>
                  <div className="pt-2 border-t border-[#F1F5F9]">
                    {userEmail ? (
                      <button
                        type="button"
                        onClick={() => {
                          onSignOut();
                          setProfileOpen(false);
                        }}
                        className="w-full py-1.5 px-3 text-xs font-semibold text-[#DC2626] hover:bg-[#FEF2F2] rounded-lg transition-colors"
                      >
                        {t(lang, 'Sign out Google', 'লগ আউট করুন')}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          onSignInGoogle();
                          setProfileOpen(false);
                        }}
                        className="w-full py-1.5 px-3 text-xs font-semibold text-white bg-[#10243A] hover:bg-[#1E3A5F] rounded-lg transition-colors"
                      >
                        {t(lang, 'Sign in with Google', 'গুগল দিয়ে লগইন করুন')}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Compact Mobile Monitoring Area Selector */}
        <div className="sm:hidden bg-white border-b border-[#E2E8F0] px-3 py-2 flex items-center gap-2">
          <MapPin className="w-4 h-4 text-[#2563EB] shrink-0" />
          <label className="flex-1 min-w-0">
            <span className="sr-only">{t(lang, 'Select monitoring area', 'পর্যবেক্ষণ এলাকা নির্বাচন করুন')}</span>
            <select
              value={selectedRegion.id}
              onChange={(e) => onSelectRegion(e.target.value)}
              aria-label={t(lang, 'Monitoring Area', 'পর্যবেক্ষণ এলাকা')}
              className="w-full py-1 px-2 text-xs font-semibold bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg text-[#10243A] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
            >
              {regions.map((r) => (
                <option key={r.id} value={r.id}>
                  {lang === 'bn' ? `${r.nameBn} — ${r.divisionBn}` : `${r.nameEn} — ${r.divisionEn}`}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Main Workspace Viewport */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto pb-20 lg:pb-8">
          {children}
        </main>

        {/* Mobile Bottom Quick Nav (compact, <= 56px = ~6.6% of 844px mobile height) */}
        <nav
          className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-white border-t border-[#E2E8F0] grid grid-cols-5"
          aria-label="Mobile navigation"
        >
          {(
            [
              { id: 'overview', icon: <LayoutDashboard className="w-4 h-4" />, en: 'Home', bn: 'হোম' },
              { id: 'relief-portal', icon: <HeartHandshake className="w-4 h-4" />, en: 'Relief', bn: 'ত্রাণ' },
              { id: 'map', icon: <MapIcon className="w-4 h-4" />, en: 'Map', bn: 'মানচিত্র' },
              { id: 'incidents', icon: <Siren className="w-4 h-4" />, en: 'Respond', bn: 'রিপোর্ট' },
              { id: 'assistant', icon: <Bot className="w-4 h-4" />, en: 'AI', bn: 'সহায়তা' },
            ] as const
          ).map((tab) => {
            const active = isNavActive(tab.id);
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onNavigate(tab.id)}
                className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                  active ? 'text-[#2563EB]' : 'text-[#64748B]'
                }`}
              >
                {tab.icon}
                <span className="truncate">{lang === 'bn' ? tab.bn : tab.en}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
