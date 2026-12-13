import React, { useRef, useState } from 'react';
import { AlertTriangle, Camera, CheckCircle2, Mic, MicOff, Sparkles, X } from 'lucide-react';
import type { EmergencyIncident, HazardId, Language, MonitoringRegion } from '../../types/disaster';
import { HAZARD_META, t } from '../../data/i18n';
import { classifyIncidentDeterministic } from '../../lib/incidentWorkflow';

interface ReportEmergencyModalProps {
  open: boolean;
  onClose: () => void;
  lang: Language;
  regions: MonitoringRegion[];
  defaultRegionId: string;
  defaultHazard?: HazardId;
  reporterName: string;
  onSubmitIncident: (incident: EmergencyIncident) => void;
}

type SupportNeed = EmergencyIncident['supportNeeds'][number];

const SUPPORT_OPTIONS: Array<{ id: SupportNeed; en: string; bn: string }> = [
  { id: 'rescue', en: 'Rescue / Evacuation', bn: 'উদ্ধার ও সরিয়ে নেওয়া' },
  { id: 'shelter', en: 'Safe Shelter', bn: 'নিরাপদ আশ্রয়কেন্দ্র' },
  { id: 'medical', en: 'Medical Aid', bn: 'জরুরি চিকিৎসা' },
  { id: 'safe_water', en: 'Safe Drinking Water', bn: 'বিশুদ্ধ পানীয় জল' },
  { id: 'food', en: 'Dry Food / Relief', bn: 'শুকনো খাবার / ত্রাণ' },
  { id: 'fire_suppression', en: 'Fire Coordination', bn: 'অগ্নিনির্বাপণ সহায়তা' },
];

async function stripExifAndEncode(file: File): Promise<{ dataUrl: string; base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image format.'));
      img.onload = () => {
        const maxDim = 960;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas unavailable.'));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        const base64 = dataUrl.split(',')[1] || '';
        resolve({ dataUrl, base64, mimeType: 'image/jpeg' });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function ReportEmergencyModal({
  open,
  onClose,
  lang,
  regions,
  defaultRegionId,
  defaultHazard = 'flood',
  reporterName,
  onSubmitIncident,
}: ReportEmergencyModalProps) {
  const [hazard, setHazard] = useState<HazardId>(defaultHazard);
  const [regionId, setRegionId] = useState(defaultRegionId);
  const [locationText, setLocationText] = useState('');
  const [description, setDescription] = useState('');
  const [needs, setNeeds] = useState<SupportNeed[]>(['rescue']);
  const [peopleAffected, setPeopleAffected] = useState('10');
  const [inputChannel, setInputChannel] = useState<'text' | 'voice'>('text');

  const [photoDataUrl, setPhotoDataUrl] = useState<string | undefined>(undefined);
  const [photoBase64, setPhotoBase64] = useState<string | undefined>(undefined);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const [classifying, setClassifying] = useState(false);
  const [aiPreview, setAiPreview] = useState<EmergencyIncident['aiClassification'] | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [submittedCode, setSubmittedCode] = useState<string | null>(null);

  React.useEffect(() => {
    if (open) {
      setHazard(defaultHazard);
      setRegionId(defaultRegionId);
      setValidationError(null);
      setSubmittedCode(null);
    }
  }, [open, defaultHazard, defaultRegionId]);

  if (!open) return null;

  const toggleNeed = (need: SupportNeed) => {
    setNeeds((prev) => (prev.includes(need) ? prev.filter((n) => n !== need) : [...prev, need]));
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setPhotoError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
      setPhotoError(t(lang, 'Only JPEG, PNG, or WebP images are supported.', 'শুধুমাত্র JPEG, PNG বা WebP ছবি আপলোড করুন।'));
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setPhotoError(t(lang, 'Photo must be 2MB or smaller.', 'ছবির আকার সর্বোচ্চ ২ মেগাবাইট হতে হবে।'));
      return;
    }
    try {
      const processed = await stripExifAndEncode(file);
      setPhotoDataUrl(processed.dataUrl);
      setPhotoBase64(processed.base64);
    } catch {
      setPhotoError(t(lang, 'Could not process image.', 'ছবি প্রক্রিয়াকরণ ব্যর্থ হয়েছে।'));
    }
  };

  const toggleVoiceRecording = async () => {
    setVoiceStatus(null);
    if (recording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setVoiceStatus(t(lang, 'Microphone recording is not supported in this browser.', 'এই ব্রাউজারে মাইক্রোফোন রেকর্ডিং সমর্থিত নয়।'));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        setTranscribing(true);
        try {
          const base64 = await new Promise<string>((res, rej) => {
            const reader = new FileReader();
            reader.onloadend = () => res(String(reader.result).split(',')[1] || '');
            reader.onerror = () => rej(new Error('Audio read error'));
            reader.readAsDataURL(blob);
          });
          const resp = await fetch('/api/ai/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ audioBase64: base64, mimeType: blob.type || 'audio/webm', language: lang }),
          });
          const data = await resp.json();
          if (!resp.ok) throw new Error(data.error || 'Transcription unavailable');
          if (data.transcript) {
            setDescription((prev) => (prev ? `${prev} ${data.transcript}` : data.transcript));
            setInputChannel('voice');
            setVoiceStatus(t(lang, 'Voice note transcribed into report text (raw audio discarded).', 'ভয়েস বার্তা টেক্সটে রূপান্তর হয়েছে (অডিও সংরক্ষণ করা হয়নি)।'));
          }
        } catch (err: any) {
          setVoiceStatus(
            err?.message ||
              t(lang, 'Voice transcription unavailable; please type your report below.', 'ভয়েস ট্রান্সক্রিপশন অনুপলব্ধ; অনুগ্রহ করে নিচে লিখে রিপোর্ট করুন।')
          );
        } finally {
          setTranscribing(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setVoiceStatus(t(lang, 'Microphone permission denied. Please type your report.', 'মাইক্রোফোন অনুমতি পাওয়া যায়নি। অনুগ্রহ করে লিখে রিপোর্ট করুন।'));
    }
  };

  const handleAnalyzeWithAI = async () => {
    if (description.trim().length < 6) {
      setValidationError(t(lang, 'Please describe the situation before running classification.', 'বিশ্লেষণের আগে অনুগ্রহ করে সংক্ষিপ্ত বিবরণ লিখুন।'));
      return;
    }
    setValidationError(null);
    setClassifying(true);
    try {
      const resp = await fetch('/api/ai/classify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          description: description.trim(),
          imageBase64: photoBase64,
          imageMimeType: photoBase64 ? 'image/jpeg' : undefined,
        }),
      });
      if (resp.ok) {
        const data = await resp.json();
        setAiPreview(data);
        if (data.suggestedHazard) setHazard(data.suggestedHazard);
        setClassifying(false);
        return;
      }
    } catch {
      // fall through to deterministic pre-classifier
    }
    const fallback = classifyIncidentDeterministic(description, hazard);
    setAiPreview(fallback);
    setHazard(fallback.suggestedHazard);
    setClassifying(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (locationText.trim().length < 3) {
      setValidationError(t(lang, 'Please provide the specific area, ward, or landmark.', 'অনুগ্রহ করে নির্দিষ্ট এলাকা, ওয়ার্ড বা স্থানের নাম লিখুন।'));
      return;
    }
    if (description.trim().length < 8) {
      setValidationError(t(lang, 'Please describe what is happening (at least 8 characters).', 'কী ঘটছে তা সংক্ষেপে লিখুন (অন্তত ৮ অক্ষর)।'));
      return;
    }

    const region = regions.find((r) => r.id === regionId) || regions[0];
    const classification = aiPreview ?? classifyIncidentDeterministic(description, hazard);
    const codePrefix: Record<HazardId, string> = {
      flood: 'FLD',
      cyclone: 'CYC',
      earthquake: 'EQK',
      landslide: 'LND',
      fire: 'FIR',
    };
    const code = `PA-${codePrefix[hazard]}-${Math.floor(300 + Math.random() * 699)}`;
    const nowIso = new Date().toISOString();

    const newIncident: EmergencyIncident = {
      id: `inc-${Date.now()}`,
      code,
      hazard,
      regionId: region.id,
      locationText: locationText.trim(),
      lat: region.lat + (Math.random() - 0.5) * 0.08,
      lng: region.lng + (Math.random() - 0.5) * 0.08,
      severity: classification.suggestedSeverity,
      description: description.trim(),
      supportNeeds: needs.length > 0 ? needs : ['rescue'],
      status: 'Submitted',
      reporterName: reporterName || 'Citizen Reporter',
      inputChannel,
      photoDataUrl,
      aiClassification: classification,
      peopleAffected: Math.max(1, parseInt(peopleAffected, 10) || 1),
      provenance: 'live_observation',
      createdAt: nowIso,
      updatedAt: nowIso,
      auditLog: [
        {
          timestamp: nowIso,
          actor: reporterName || 'Citizen Reporter',
          role: 'citizen',
          note: 'Citizen report submitted for human responder verification.',
        },
      ],
    };

    onSubmitIncident(newIncident);
    setSubmittedCode(code);
    setLocationText('');
    setDescription('');
    setPhotoDataUrl(undefined);
    setPhotoBase64(undefined);
    setAiPreview(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#10243A]/55 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
    >
      <div className="bg-white border border-[#E2E8F0] rounded-xl shadow-xl w-full max-w-xl max-h-[92vh] overflow-y-auto">
        <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between gap-3 sticky top-0 bg-white z-10">
          <div>
            <h2 id="report-modal-title" className="text-base font-bold text-[#10243A]">
              {t(lang, 'Report Emergency Incident', 'জরুরি দুর্যোগ রিপোর্ট করুন')}
            </h2>
            <p className="text-xs text-[#64748B]">
              {t(lang, 'Enters human verification queue · Never auto-dispatches 999', 'মানব যাচাই সারিতে যুক্ত হবে · জরুরি প্রয়োজনে সরাসরি ৯৯৯ কল করুন')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t(lang, 'Close dialog', 'বন্ধ করুন')}
            className="p-1.5 rounded-lg text-[#64748B] hover:text-[#10243A] hover:bg-[#F1F5F9]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {submittedCode ? (
          <div className="p-6 text-center space-y-4">
            <CheckCircle2 className="w-11 h-11 text-[#16A36A] mx-auto" />
            <div>
              <h3 className="text-lg font-bold text-[#10243A]">
                {t(lang, 'Report Recorded for Verification', 'আপনার রিপোর্ট যাচাইয়ের জন্য জমা হয়েছে')}
              </h3>
              <p className="text-sm text-[#475569] mt-1">
                {t(lang, 'Tracking Code:', 'ট্র্যাকিং নম্বর:')}{' '}
                <span className="font-mono-num font-bold text-[#10243A]">{submittedCode}</span>
              </p>
              <p className="text-xs text-[#64748B] mt-2 max-w-md mx-auto">
                {t(
                  lang,
                  'Authorized responders can now review and verify this report under Emergency Incidents. If anyone is in immediate danger, call 999 or Fire Service 16163.',
                  'অনুমোদিত রেসপন্ডাররা এখন জরুরি রিপোর্ট তালিকা থেকে এটি যাচাই করতে পারবেন। তাৎক্ষণিক জীবনহানির ঝুঁকি থাকলে সরাসরি ৯৯৯ বা ফায়ার সার্ভিস ১৬১৬৩ নম্বরে কল করুন।'
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 text-sm font-semibold text-white bg-[#10243A] hover:bg-[#1E3A5F] rounded-lg"
            >
              {t(lang, 'Done', 'সম্পন্ন')}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            {/* Safety Notice */}
            <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] flex items-start gap-2.5 text-xs text-[#991B1B]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#DC2626]" />
              <span>
                {t(
                  lang,
                  'This form does not automatically dispatch emergency services. For active fire or life-threatening emergencies, call 999 or 16163 immediately.',
                  'এই ফর্ম স্বয়ংক্রিয়ভাবে উদ্ধার দল বা ফায়ার সার্ভিস পাঠায় না। তাৎক্ষণিক জরুরি অবস্থায় সরাসরি ৯৯৯ বা ১৬১৬৩-এ কল করুন।'
                )}
              </span>
            </div>

            {/* Hazard Type */}
            <div>
              <label className="block text-xs font-semibold text-[#10243A] mb-1.5">
                {t(lang, 'Hazard Category', 'দুর্যোগের ধরন')}
              </label>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {(['flood', 'cyclone', 'earthquake', 'landslide', 'fire'] as HazardId[]).map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => setHazard(h)}
                    className={`py-2 px-2 text-xs font-semibold rounded-lg border transition-colors ${
                      hazard === h
                        ? 'bg-[#10243A] text-white border-[#10243A]'
                        : 'bg-[#F8FAFC] text-[#334155] border-[#E2E8F0] hover:bg-[#EFF6FF]'
                    }`}
                  >
                    {lang === 'bn' ? HAZARD_META[h].nameBn : HAZARD_META[h].nameEn}
                  </button>
                ))}
              </div>
            </div>

            {/* Region & Specific Location */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="report-region" className="block text-xs font-semibold text-[#10243A] mb-1">
                  {t(lang, 'District / Basin', 'জেলা / অঞ্চল')}
                </label>
                <select
                  id="report-region"
                  value={regionId}
                  onChange={(e) => setRegionId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#CBD5E1] rounded-lg text-[#10243A] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
                >
                  {regions.map((r) => (
                    <option key={r.id} value={r.id}>
                      {lang === 'bn' ? r.nameBn : r.nameEn}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="report-location" className="block text-xs font-semibold text-[#10243A] mb-1">
                  {t(lang, 'Exact Ward / Landmark', 'নির্দিষ্ট ওয়ার্ড / এলাকা')}
                </label>
                <input
                  id="report-location"
                  type="text"
                  required
                  value={locationText}
                  onChange={(e) => setLocationText(e.target.value)}
                  placeholder={t(lang, 'e.g., Mirpur-10 Block C, Ward 4', 'যেমন: মিরপুর-১০ ব্লক সি, ওয়ার্ড ৪')}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#CBD5E1] rounded-lg text-[#10243A] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
                />
              </div>
            </div>

            {/* Description + Voice Input */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label htmlFor="report-description" className="text-xs font-semibold text-[#10243A]">
                  {t(lang, 'Situation Description (English or Bengali)', 'পরিস্থিতির বিবরণ (বাংলা বা ইংরেজি)')}
                </label>
                <button
                  type="button"
                  onClick={toggleVoiceRecording}
                  disabled={transcribing}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md border transition-colors ${
                    recording
                      ? 'bg-[#DC2626] text-white border-[#DC2626]'
                      : 'bg-[#F8FAFC] text-[#10243A] border-[#E2E8F0] hover:bg-[#EFF6FF]'
                  }`}
                >
                  {recording ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5 text-[#2563EB]" />}
                  {recording
                    ? t(lang, 'Stop Voice', 'থামুন')
                    : transcribing
                      ? t(lang, 'Transcribing...', 'রূপান্তর হচ্ছে...')
                      : t(lang, 'Bengali Voice Report', 'বাংলা ভয়েস রিপোর্ট')}
                </button>
              </div>
              <textarea
                id="report-description"
                rows={3}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t(
                  lang,
                  'Describe water level, smoke/fire severity, blocked roads, or families needing help...',
                  'পানির উচ্চতা, আগুন বা ধোঁয়ার তীব্রতা, রাস্তা বন্ধ হওয়া বা সহায়তার প্রয়োজনীয়তা লিখুন...'
                )}
                className="w-full px-3 py-2 text-sm bg-white border border-[#CBD5E1] rounded-lg text-[#10243A] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
              />
              {voiceStatus && <p className="text-[11px] text-[#475569] mt-1">{voiceStatus}</p>}
            </div>

            {/* Support Needs & People Affected */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <span className="block text-xs font-semibold text-[#10243A] mb-1.5">
                  {t(lang, 'Immediate Support Needed', 'প্রয়োজনীয় সহায়তা')}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {SUPPORT_OPTIONS.map((opt) => {
                    const active = needs.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => toggleNeed(opt.id)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors ${
                          active
                            ? 'bg-[#EFF6FF] text-[#2563EB] border-[#93C5FD]'
                            : 'bg-white text-[#475569] border-[#E2E8F0] hover:bg-[#F8FAFC]'
                        }`}
                      >
                        {lang === 'bn' ? opt.bn : opt.en}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                <label htmlFor="report-people" className="block text-xs font-semibold text-[#10243A] mb-1.5">
                  {t(lang, 'Est. People Affected', 'আনুমানিক ক্ষতিগ্রস্ত মানুষ')}
                </label>
                <input
                  id="report-people"
                  type="number"
                  min={1}
                  max={50000}
                  value={peopleAffected}
                  onChange={(e) => setPeopleAffected(e.target.value)}
                  className="w-full px-3 py-1.5 text-sm font-mono-num bg-white border border-[#CBD5E1] rounded-lg text-[#10243A]"
                />
              </div>
            </div>

            {/* Optional Photo Upload + AI Pre-Triage */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#F1F5F9]">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#10243A] bg-[#F8FAFC] hover:bg-[#EFF6FF] border border-[#E2E8F0] rounded-lg cursor-pointer">
                <Camera className="w-3.5 h-3.5 text-[#2563EB]" />
                <span>{t(lang, 'Attach Photo (EXIF stripped)', 'ছবি যুক্ত করুন (সর্বোচ্চ ২MB)')}</span>
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handlePhotoUpload} className="hidden" />
              </label>

              <button
                type="button"
                onClick={handleAnalyzeWithAI}
                disabled={classifying}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#2563EB] bg-[#EFF6FF] hover:bg-[#DBEAFE] rounded-lg transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {classifying
                  ? t(lang, 'Analyzing...', 'বিশ্লেষণ হচ্ছে...')
                  : t(lang, 'AI Triage Check', 'এআই প্রাথমিক যাচাই')}
              </button>
            </div>

            {photoError && <p className="text-xs text-[#DC2626]">{photoError}</p>}
            {photoDataUrl && (
              <div className="flex items-center gap-3 p-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
                <img src={photoDataUrl} alt="Uploaded incident preview" className="w-16 h-12 object-cover rounded" />
                <div className="text-xs text-[#475569] flex-1">
                  {t(lang, 'Photo ready (metadata stripped for privacy).', 'ছবি প্রস্তুত (গোপনীয়তার জন্য মেটাডেটা মুছে ফেলা হয়েছে)।')}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPhotoDataUrl(undefined);
                    setPhotoBase64(undefined);
                  }}
                  className="text-xs font-semibold text-[#DC2626]"
                >
                  {t(lang, 'Remove', 'মুছুন')}
                </button>
              </div>
            )}

            {aiPreview && (
              <div className="p-3 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] text-xs text-[#1E3A8A] space-y-1">
                <div className="font-semibold">
                  {t(lang, 'Pre-Triage Suggestion:', 'প্রাথমিক শ্রেণিবিন্যাস:')}{' '}
                  <span className="uppercase">{aiPreview.suggestedHazard}</span> · {aiPreview.suggestedSeverity} (
                  {Math.round(aiPreview.confidence * 100)}%)
                </div>
                <p>{aiPreview.rationale}</p>
              </div>
            )}

            {validationError && (
              <p className="text-xs font-medium text-[#DC2626]" role="alert">
                {validationError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#E2E8F0]">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-[#475569] hover:text-[#10243A]"
              >
                {t(lang, 'Cancel', 'বাতিল')}
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-sm font-semibold text-white bg-[#DC2626] hover:bg-[#B91C1C] rounded-lg transition-colors"
              >
                {t(lang, 'Submit Report', 'রিপোর্ট জমা দিন')}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
