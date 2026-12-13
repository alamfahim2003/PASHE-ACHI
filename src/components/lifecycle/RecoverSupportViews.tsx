import React, { useMemo, useState } from 'react';
import {
  Bot,
  Database,
  Phone,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type {
  AgentReport,
  DataSourceStatus,
  DisasterAlert,
  EmergencyIncident,
  HazardId,
  Language,
  MonitoringRegion,
  RecoveryProject,
  RiskAssessment,
  ShelterFacility,
  UserRole,
} from '../../types/disaster';
import { EMERGENCY_HOTLINES, HAZARD_CHECKLISTS } from '../../data/bangladeshData';
import { HAZARD_META, t } from '../../data/i18n';
import { HazardIcon, ProvenanceLabel } from '../ui/Primitives';

interface RecoverSupportViewsProps {
  mode: 'recovery' | 'assistant' | 'help-safety' | 'settings';
  lang: Language;
  selectedRegion: MonitoringRegion;
  assessments: RiskAssessment[];
  alerts: DisasterAlert[];
  incidents: EmergencyIncident[];
  shelters: ShelterFacility[];
  recoveryProjects: RecoveryProject[];
  dataSources: DataSourceStatus[];
  userRole: UserRole;
  userEmail: string | null;
  onAddRecoveryProject: (project: RecoveryProject) => void;
  onSignInGoogle: () => void;
  onSignOut: () => void;
  onRoleChange: (role: UserRole) => void;
}

export function RecoverSupportViews({
  mode,
  lang,
  selectedRegion,
  assessments,
  alerts,
  incidents,
  shelters,
  recoveryProjects,
  dataSources,
  userRole,
  userEmail,
  onAddRecoveryProject,
  onSignInGoogle,
  onSignOut,
  onRoleChange,
}: RecoverSupportViewsProps) {
  // Recovery form state
  const [recTitle, setRecTitle] = useState('');
  const [recHazard, setRecHazard] = useState<HazardId>('flood');
  const [recTarget, setRecTarget] = useState('250');

  // AI Assistant chat state
  const [activeAgent, setActiveAgent] = useState<AgentReport['agentId']>('orchestrator');
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [messages, setMessages] = useState<Array<{ role: 'user' | 'assistant'; text: string; agent?: string }>>([
    {
      role: 'assistant',
      agent: 'Orchestrator Agent',
      text:
        lang === 'bn'
          ? 'নমস্কার! আমি পাশে আছি এআই। বন্যা, ঘূর্ণিঝড়, ভূমিকম্প, ভূমিধস বা অগ্নিকাণ্ডের প্রস্তুতি, নিকটস্থ আশ্রয়কেন্দ্র বা ঝুঁকি বিশ্লেষণ সম্পর্কে প্রশ্ন করুন।'
          : 'Welcome to PASHE ACHI AI. Ask about local multi-hazard risks, shelter readiness, evacuation checklists, or response coordination for your selected area.',
    },
  ]);

  // Deterministic 8-Agent Multi-Agent Telemetry Summary
  const agentReports: AgentReport[] = useMemo(() => {
    const now = new Date().toISOString();
    const highest = assessments.reduce((acc, a) => ((a.score ?? 0) > (acc.score ?? 0) ? a : acc), assessments[0]);
    const activeInc = incidents.filter((i) => i.status !== 'Resolved' && i.status !== 'Rejected');
    const openShelters = shelters.filter((s) => s.status === 'Open');

    return [
      {
        agentId: 'orchestrator',
        nameEn: 'Orchestrator Agent',
        nameBn: 'অর্কেস্ট্রেটর এজেন্ট',
        status: 'Active',
        summary: `Coordinating 7 specialized agents across ${selectedRegion.nameEn}. Primary focus: ${highest?.hazard ?? 'flood'} (${highest?.riskLevel ?? 'MONITORING'}).`,
        findings: [
          `${activeInc.length} active incident(s) tracked across Bangladesh`,
          `${alerts.length} verified advisory/alert notices active`,
          'Human approval enforced on all public warnings and dispatches',
        ],
        recommendedAction: 'Review highest-severity hazard module and verify pending citizen reports.',
        confidence: 'High',
        provenance: 'Deterministic Rule Orchestration + Gemini Synthesis',
        timestamp: now,
      },
      {
        agentId: 'detection',
        nameEn: 'Hazard Detection Agent',
        nameBn: 'দুর্যোগ শনাক্তকরণ এজেন্ট',
        status: 'Active',
        summary: 'Continuously ingests Open-Meteo rainfall/wind, GloFAS river discharge, and USGS seismic feeds.',
        findings: assessments.map((a) => `${a.hazard.toUpperCase()}: ${a.keyMetricValue}`),
        recommendedAction: 'Monitor upstream catchment rainfall and USGS M4.0+ regional tremors.',
        confidence: 'Moderate',
        provenance: 'Live Open-Meteo / GloFAS / USGS APIs',
        timestamp: now,
      },
      {
        agentId: 'risk',
        nameEn: 'Risk Assessment Agent',
        nameBn: 'ঝুঁকি মূল্যায়ন এজেন্ট',
        status: 'Advisory Ready',
        summary: `Highest evaluated hazard in ${selectedRegion.nameEn} is ${highest?.hazard.toUpperCase()} (${highest?.riskLevel}).`,
        findings: [
          `Seismic baseline: ${selectedRegion.seismicZone}`,
          `Coastal exposure: ${selectedRegion.coastalExposure} · Slope: ${selectedRegion.slopeSusceptibility}`,
        ],
        recommendedAction: highest?.recommendedActionEn || 'Maintain baseline preparedness.',
        confidence: 'Moderate',
        provenance: 'Multi-Hazard Deterministic Engine',
        timestamp: now,
      },
      {
        agentId: 'vulnerability',
        nameEn: 'Vulnerability Agent',
        nameBn: 'সংবেদনশীলতা বিশ্লেষণ এজেন্ট',
        status: 'Advisory Ready',
        summary: `Tracking ${(selectedRegion.population / 1_000_000).toFixed(2)}M residents across ${selectedRegion.nameEn} (${selectedRegion.riverBasinEn}).`,
        findings: [
          `Primary regional hazards: ${selectedRegion.primaryHazards.join(', ')}`,
          'Prioritizes elderly, children, char/haor settlements, and steep hillside communities',
        ],
        recommendedAction: 'Pre-position safe drinking water and mobility assistance near low-lying wards.',
        confidence: 'Moderate',
        provenance: 'Regional Demographic Baseline',
        timestamp: now,
      },
      {
        agentId: 'early_warning',
        nameEn: 'Early Warning Agent',
        nameBn: 'আগাম সতর্কতা এজেন্ট',
        status: 'Requires Human Approval',
        summary: 'Drafts bilingual Bengali/English advisories; strictly blocked from publishing without 3-step officer approval.',
        findings: [`${alerts.length} human-verified advisories currently published`],
        recommendedAction: 'Cross-check FFWC and BMD bulletins before issuing any elevated alert.',
        confidence: 'High',
        provenance: '3-Step Human Verification Gate',
        timestamp: now,
      },
      {
        agentId: 'response',
        nameEn: 'Emergency Response Agent',
        nameBn: 'জরুরি সাড়াদান এজেন্ট',
        status: 'Requires Human Approval',
        summary: `Pre-classifies incoming citizen reports; ${activeInc.filter((i) => i.status === 'Submitted').length} report(s) awaiting responder review.`,
        findings: [
          `Verified active reports: ${activeInc.filter((i) => i.status === 'Verified').length}`,
          'Automatic dispatch disabled by policy — human authorization mandatory',
        ],
        recommendedAction: 'Triage pending reports in Emergency Incidents and confirm caller safety.',
        confidence: 'High',
        provenance: 'Incident Verification Workflow',
        timestamp: now,
      },
      {
        agentId: 'resource',
        nameEn: 'Resource Optimization Agent',
        nameBn: 'সম্পদ ও আশ্রয়কেন্দ্র এজেন্ট',
        status: 'Advisory Ready',
        summary: `${openShelters.length} emergency facilities currently Open across monitored divisions.`,
        findings: openShelters.slice(0, 3).map((s) => `${s.nameEn}: ${s.occupancy}/${s.capacity}`),
        recommendedAction: 'Route new evacuees to shelters below 70% occupancy with accessible facilities.',
        confidence: 'Moderate',
        provenance: 'Shelter Registry Telemetry',
        timestamp: now,
      },
      {
        agentId: 'recovery',
        nameEn: 'Recovery Agent',
        nameBn: 'পুনর্বাসন ট্র্যাকিং এজেন্ট',
        status: 'Active',
        summary: `Tracking ${recoveryProjects.length} active damage assessment, relief, and rehabilitation initiatives.`,
        findings: [
          `Total households assisted: ${recoveryProjects.reduce((sum, p) => sum + p.householdsAssisted, 0).toLocaleString()}`,
        ],
        recommendedAction: 'Focus relief audits on safe drinking water and hillside drainage reinforcement.',
        confidence: 'Moderate',
        provenance: 'Recovery Ledger',
        timestamp: now,
      },
    ];
  }, [selectedRegion, assessments, alerts, incidents, shelters, recoveryProjects]);

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const prompt = chatInput.trim();
    if (!prompt || chatLoading) return;
    setChatError(null);
    setChatInput('');
    setMessages((prev) => [...prev, { role: 'user', text: prompt }]);
    setChatLoading(true);

    const activeRisksStr = assessments.map((a) => `${a.hazard}:${a.riskLevel}(${a.keyMetricValue})`).join('; ');
    const selectedAgentObj = agentReports.find((a) => a.agentId === activeAgent);

    try {
      const resp = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: prompt,
          language: lang,
          regionName: lang === 'bn' ? selectedRegion.nameBn : selectedRegion.nameEn,
          activeRisks: activeRisksStr,
          agentRole: selectedAgentObj?.nameEn || 'Orchestrator Agent',
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'AI service returned an error.');
      }
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: data.reply, agent: data.agent || selectedAgentObj?.nameEn },
      ]);
    } catch (err: any) {
      setChatError(err?.message || 'Unable to reach AI assistant right now.');
    } finally {
      setChatLoading(false);
    }
  };

  if (mode === 'recovery') {
    const handleAddProject = (e: React.FormEvent) => {
      e.preventDefault();
      if (recTitle.trim().length < 5) return;
      onAddRecoveryProject({
        id: `rec-${Date.now()}`,
        titleEn: recTitle.trim(),
        titleBn: recTitle.trim(),
        hazard: recHazard,
        regionId: selectedRegion.id,
        stage: 'Damage Assessment',
        householdsAssisted: 0,
        targetHouseholds: Math.max(10, parseInt(recTarget, 10) || 100),
        completionPct: 5,
        leadAgency: `Local Recovery Desk (${userRole})`,
        updatedAt: new Date().toISOString(),
        provenance: 'live_observation',
      });
      setRecTitle('');
    };

    return (
      <div className="space-y-6">
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-[#10243A]">
              {t(lang, 'Recovery, Relief & Rehabilitation Tracker', 'পুনর্বাসন, ত্রাণ ও ক্ষয়ক্ষতি প্রতিবেদন')}
            </h2>
            <p className="text-sm text-[#475569] mt-1">
              {t(
                lang,
                'Track post-disaster damage assessments, relief distribution, and long-term community rebuilding.',
                'দুর্যোগ-পরবর্তী ক্ষয়ক্ষতি নিরূপণ, ত্রাণ বিতরণ এবং দীর্ঘমেয়াদি পুনর্বাসন অগ্রগতি পর্যবেক্ষণ করুন।'
              )}
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs text-[#64748B]">{t(lang, 'Households Assisted', 'সহায়তাপ্রাপ্ত পরিবার')}</p>
            <p className="text-2xl font-bold font-mono-num text-[#16A36A]">
              {recoveryProjects.reduce((sum, p) => sum + p.householdsAssisted, 0).toLocaleString()}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-8 space-y-4">
            {recoveryProjects.map((p) => (
              <div key={p.id} className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#2563EB]">
                    <HazardIcon hazard={p.hazard} className="w-4 h-4" />
                    <span>{lang === 'bn' ? HAZARD_META[p.hazard].nameBn : HAZARD_META[p.hazard].nameEn}</span>
                    <span className="text-[#CBD5E1]">·</span>
                    <span className="text-[#475569]">{p.stage}</span>
                  </div>
                  <ProvenanceLabel provenance={p.provenance} lang={lang} />
                </div>
                <h3 className="text-base font-bold text-[#10243A]">
                  {lang === 'bn' ? p.titleBn : p.titleEn}
                </h3>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-[#64748B]">
                    <span>{p.leadAgency}</span>
                    <span className="font-mono-num font-semibold text-[#10243A]">
                      {p.householdsAssisted.toLocaleString()} / {p.targetHouseholds.toLocaleString()} ({p.completionPct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full bg-[#F1F5F9] rounded-full overflow-hidden">
                    <div className="h-full bg-[#2563EB] rounded-full" style={{ width: `${p.completionPct}%` }} />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <form onSubmit={handleAddProject} className="lg:col-span-4 bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3.5">
            <h3 className="text-sm font-bold text-[#10243A]">
              {t(lang, 'Log Damage Assessment / Recovery Initiative', 'নতুন পুনর্বাসন বা ক্ষয়ক্ষতি প্রতিবেদন যুক্ত করুন')}
            </h3>
            <div>
              <label className="block text-xs font-semibold text-[#10243A] mb-1">
                {t(lang, 'Project / Assessment Title', 'প্রকল্প বা মূল্যায়নের নাম')}
              </label>
              <input
                type="text"
                required
                value={recTitle}
                onChange={(e) => setRecTitle(e.target.value)}
                placeholder={t(lang, 'e.g., Ward 5 School Roof Repair', 'যেমন: ওয়ার্ড ৫ স্কুল ও রাস্তা মেরামত')}
                className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#10243A] mb-1">
                  {t(lang, 'Hazard', 'দুর্যোগ')}
                </label>
                <select
                  value={recHazard}
                  onChange={(e) => setRecHazard(e.target.value as HazardId)}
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
                  {t(lang, 'Target Households', 'লক্ষ্য পরিবার')}
                </label>
                <input
                  type="number"
                  min={10}
                  value={recTarget}
                  onChange={(e) => setRecTarget(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono-num border border-[#CBD5E1] rounded-lg"
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 py-2 px-4 text-sm font-semibold text-white bg-[#10243A] hover:bg-[#1E3A5F] rounded-lg"
            >
              <Plus className="w-4 h-4" />
              {t(lang, 'Add Recovery Record', 'প্রতিবেদন সংরক্ষণ করুন')}
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (mode === 'assistant') {
    const activeReport = agentReports.find((a) => a.agentId === activeAgent) || agentReports[0];
    return (
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Multi-Agent System Architecture Panel */}
        <div className="xl:col-span-5 bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
          <div>
            <h2 className="text-base font-bold text-[#10243A] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#2563EB]" />
              {t(lang, 'Multi-Agent Disaster Intelligence', 'মাল্টি-এজেন্ট দুর্যোগ বিশ্লেষণ')}
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              {t(
                lang,
                'Select a specialized agent to inspect its live findings or focus your AI assistant query.',
                'যেকোনো বিশেষায়িত এজেন্ট নির্বাচন করে বিশ্লেষণ দেখুন বা প্রশ্ন করুন।'
              )}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {agentReports.map((ag) => (
              <button
                key={ag.agentId}
                type="button"
                onClick={() => setActiveAgent(ag.agentId)}
                className={`text-left p-2.5 rounded-lg border transition-colors ${
                  activeAgent === ag.agentId
                    ? 'bg-[#10243A] text-white border-[#10243A]'
                    : 'bg-[#F8FAFC] text-[#10243A] border-[#E2E8F0] hover:bg-[#EFF6FF]'
                }`}
              >
                <p className="text-xs font-semibold truncate">
                  {lang === 'bn' ? ag.nameBn : ag.nameEn}
                </p>
                <p
                  className={`text-[10px] mt-0.5 truncate ${
                    activeAgent === ag.agentId ? 'text-white/70' : 'text-[#64748B]'
                  }`}
                >
                  {ag.status}
                </p>
              </button>
            ))}
          </div>

          <div className="pt-3 border-t border-[#F1F5F9] space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-[#10243A]">
                {lang === 'bn' ? activeReport.nameBn : activeReport.nameEn}
              </span>
              <span className="text-[#2563EB] font-medium">{activeReport.status}</span>
            </div>
            <p className="text-xs text-[#334155] leading-relaxed">{activeReport.summary}</p>
            <ul className="space-y-1 text-xs text-[#475569] list-disc pl-4">
              {activeReport.findings.slice(0, 4).map((f, idx) => (
                <li key={idx}>{f}</li>
              ))}
            </ul>
            <p className="text-[11px] text-[#64748B] pt-1">
              {activeReport.provenance} · {t(lang, 'Confidence:', 'নির্ভরযোগ্যতা:')} {activeReport.confidence}
            </p>
          </div>
        </div>

        {/* Conversational Gemini Assistant */}
        <div className="xl:col-span-7 bg-white border border-[#E2E8F0] rounded-xl flex flex-col h-[560px]">
          <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bot className="w-4 h-4 text-[#2563EB]" />
              <div>
                <h3 className="text-sm font-bold text-[#10243A]">
                  {t(lang, 'PASHE ACHI AI Assistant', 'পাশে আছি এআই সহায়তা')}
                </h3>
                <p className="text-[11px] text-[#64748B]">
                  {t(lang, `Context: ${selectedRegion.nameEn} · ${activeReport.nameEn}`, `প্রেক্ষাপট: ${selectedRegion.nameBn} · ${activeReport.nameBn}`)}
                </p>
              </div>
            </div>
            <span className="text-[11px] text-[#64748B]">
              {t(lang, 'Advisory only · Call 999 for rescue', 'সহায়ক পরামর্শ · জরুরি ৯৯৯')}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-3.5">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'bg-[#10243A] text-white'
                      : 'bg-[#F8FAFC] border border-[#E2E8F0] text-[#10243A]'
                  }`}
                >
                  {m.agent && (
                    <p className="text-[10px] font-semibold text-[#2563EB] mb-1">{m.agent}</p>
                  )}
                  {m.text}
                </div>
              </div>
            ))}
            {chatLoading && (
              <div className="text-xs text-[#64748B]">
                {t(lang, 'Consulting disaster guidance...', 'দুর্যোগ নির্দেশিকা তৈরি হচ্ছে...')}
              </div>
            )}
            {chatError && (
              <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">
                {chatError}
              </div>
            )}
          </div>

          <form onSubmit={handleSendChat} className="p-3.5 border-t border-[#E2E8F0] flex items-center gap-2">
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder={t(
                lang,
                'Ask in English or Bengali (e.g., What should our family pack for monsoon floods?)',
                'বাংলা বা ইংরেজিতে প্রশ্ন করুন (যেমন: বন্যার আগে কী কী জরুরি জিনিস গুছিয়ে রাখব?)'
              )}
              className="flex-1 px-3.5 py-2 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
            />
            <button
              type="submit"
              disabled={chatLoading || !chatInput.trim()}
              aria-label={t(lang, 'Send message', 'বার্তা পাঠান')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:bg-[#94A3B8] rounded-lg whitespace-nowrap"
            >
              <Send className="w-4 h-4" />
              {t(lang, 'Send', 'পাঠান')}
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (mode === 'help-safety') {
    return (
      <div className="space-y-6">
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-6">
          <h2 className="text-xl font-bold text-[#10243A]">
            {t(lang, 'Emergency Contacts & Offline Safety Guides', 'জরুরি যোগাযোগ ও নিরাপত্তা নির্দেশিকা')}
          </h2>
          <p className="text-sm text-[#475569] mt-1">
            {t(
              lang,
              'Always contact official Bangladesh emergency services directly during life-threatening incidents.',
              'জীবনহানির ঝুঁকিপূর্ণ জরুরি অবস্থায় সরাসরি বাংলাদেশের সরকারি জরুরি সেবা নম্বরে কল করুন।'
            )}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-5">
            {EMERGENCY_HOTLINES.map((h) => (
              <div key={h.number} className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                <div className="flex items-center gap-2 text-[#DC2626]">
                  <Phone className="w-4 h-4" />
                  <span className="text-xl font-bold font-mono-num">{h.number}</span>
                </div>
                <p className="text-sm font-bold text-[#10243A] mt-2">
                  {lang === 'bn' ? h.nameBn : h.nameEn}
                </p>
                <p className="text-xs text-[#64748B] mt-0.5">
                  {lang === 'bn' ? h.detailBn : h.detailEn}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(['flood', 'cyclone', 'earthquake', 'landslide', 'fire'] as HazardId[]).map((hazard) => (
            <div key={hazard} className="bg-white border border-[#E2E8F0] rounded-xl p-5">
              <h3 className="text-sm font-bold text-[#10243A] flex items-center gap-2">
                <HazardIcon hazard={hazard} className="w-4 h-4 text-[#2563EB]" />
                {lang === 'bn'
                  ? `${HAZARD_META[hazard].nameBn} নিরাপত্তা নির্দেশিকা`
                  : `${HAZARD_META[hazard].nameEn} Safety Essentials`}
              </h3>
              <ul className="mt-3 space-y-2 text-xs text-[#475569] list-disc pl-4">
                {HAZARD_CHECKLISTS[hazard].map((item) => (
                  <li key={item.id}>{lang === 'bn' ? item.bn : item.en}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Settings & Data Source Monitoring
  return (
    <div className="space-y-6">
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Database className="w-5 h-5 text-[#2563EB]" />
          <h2 className="text-lg font-bold text-[#10243A]">
            {t(lang, 'Data Sources & Provenance Monitor', 'তথ্য উৎস ও হালনাগাদ পর্যবেক্ষণ')}
          </h2>
        </div>
        <p className="text-xs text-[#64748B]">
          {t(
            lang,
            'Pashe Achi AI strictly separates live telemetry, official forecasts, historical references, and demo mode seeds.',
            'পাশে আছি এআই লাইভ তথ্য, সরকারি পূর্বাভাস, ঐতিহাসিক তথ্য এবং ডেমো তথ্যকে স্পষ্টভাবে আলাদা করে দেখায়।'
          )}
        </p>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-[#E2E8F0] text-xs text-[#64748B]">
                <th className="py-2 pr-3 font-semibold">{t(lang, 'Source', 'উৎস')}</th>
                <th className="py-2 pr-3 font-semibold">{t(lang, 'Update Cadence', 'হালনাগাদ হার')}</th>
                <th className="py-2 pr-3 font-semibold">{t(lang, 'Status', 'অবস্থা')}</th>
                <th className="py-2 pr-3 font-semibold">{t(lang, 'Provenance', 'ধরন')}</th>
                <th className="py-2 font-semibold">{t(lang, 'Attribution', 'সূত্র')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {dataSources.map((src) => (
                <tr key={src.id}>
                  <td className="py-2.5 pr-3 font-semibold text-[#10243A]">{src.name}</td>
                  <td className="py-2.5 pr-3 font-mono-num text-xs text-[#475569]">{src.updateFrequency}</td>
                  <td className="py-2.5 pr-3">
                    <span
                      className={`text-xs font-semibold ${
                        src.status === 'Operational'
                          ? 'text-[#15803D]'
                          : src.status === 'Demo Fallback'
                            ? 'text-[#B45309]'
                            : 'text-[#64748B]'
                      }`}
                    >
                      {src.status}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3">
                    <ProvenanceLabel provenance={src.provenance} lang={lang} />
                  </td>
                  <td className="py-2.5 text-xs text-[#64748B]">{src.attribution}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Security & RBAC Control Panel */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-[#16A36A]" />
          <h3 className="text-base font-bold text-[#10243A]">
            {t(lang, 'Authentication & Role-Based Access Control (RBAC)', 'প্রমাণীকরণ ও ভূমিকা-ভিত্তিক নিয়ন্ত্রণ')}
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
          <div className="p-4 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] space-y-2">
            <p className="text-xs font-semibold text-[#64748B]">
              {t(lang, 'Firebase Account (Flood-to-Action Compatible)', 'ফায়ারবেস অ্যাকাউন্ট')}
            </p>
            <p className="font-semibold text-[#10243A]">
              {userEmail || t(lang, 'Not signed in (Local Pilot Mode active)', 'লগইন করা নেই (লোকাল পাইলট মোড চালু)')}
            </p>
            {userEmail ? (
              <button
                type="button"
                onClick={onSignOut}
                className="px-3 py-1.5 text-xs font-semibold text-[#DC2626] border border-[#FECACA] bg-white rounded-lg"
              >
                {t(lang, 'Sign Out', 'লগ আউট')}
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignInGoogle}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-[#10243A] hover:bg-[#1E3A5F] rounded-lg"
              >
                {t(lang, 'Sign in with Google', 'গুগল লগইন')}
              </button>
            )}
          </div>

          <div className="p-4 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] space-y-2">
            <p className="text-xs font-semibold text-[#64748B]">
              {t(lang, 'Active Session Role (Demo RBAC Testing)', 'সক্রিয় ভূমিকা')}
            </p>
            <div className="flex flex-wrap gap-2">
              {(['citizen', 'responder', 'coordinator', 'admin'] as UserRole[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => onRoleChange(r)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg border capitalize ${
                    userRole === r
                      ? 'bg-[#2563EB] text-white border-[#2563EB]'
                      : 'bg-white text-[#334155] border-[#CBD5E1]'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
