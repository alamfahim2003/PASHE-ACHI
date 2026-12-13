import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Baby,
  BookOpen,
  Bot,
  Camera,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Droplets,
  Flame,
  HandHelping,
  Home,
  Lock,
  MapPin,
  Mic,
  Minus,
  Mountain,
  Package,
  PhoneCall,
  Pill,
  Plus,
  Send,
  ShieldCheck,
  Shirt,
  Square,
  Trash2,
  Truck,
  Upload,
  Users,
  Volume2,
  VolumeX,
  Waves,
  Wind,
} from 'lucide-react';
import type { HazardId, Language, MonitoringRegion, NavSectionId } from '../../types/disaster';
import type {
  AIAnalysisSuggestion,
  AssistanceCategoryId,
  AssistanceRequest,
  DistributionRecord,
  ReliefNotification,
  ReliefRequestStatus,
  ReliefUrgency,
  ReliefUserSession,
} from '../../types/relief';
import {
  ALL_CATALOG_ITEMS,
  ASSISTANCE_CATEGORIES,
  DISTRICT_UPAZILAS,
  RELIEF_VISUALS,
  REQUEST_STATUS_META,
  URGENCY_META,
} from '../../data/reliefCatalog';
import { reliefApi } from '../../lib/reliefApi';
import { syncReliefRequestToFirestoreIfSignedIn } from '../../lib/firebase';
import { t } from '../../data/i18n';
import { DisasterImage } from '../ui/Primitives';

interface CitizenAssistancePortalProps {
  lang: Language;
  token: string | null;
  session: ReliefUserSession | null;
  regions: MonitoringRegion[];
  requests: AssistanceRequest[];
  distributions: DistributionRecord[];
  notifications: ReliefNotification[];
  onRefreshState: () => Promise<void>;
  onOpenAuth: () => void;
  onNavigate: (nav: NavSectionId) => void;
  onOpenReportEmergency: () => void;
}

interface DraftItem {
  category: AssistanceCategoryId;
  itemCode: string;
  itemName: string;
  requestedQty: number;
  unit: string;
  priority: ReliefUrgency;
  notes: string;
}

interface DraftPhoto {
  id: string;
  dataUrl: string;
  caption: string;
}

const CITIZEN_STEPS = [
  { key: 'Submitted', num: '১', numEn: '1', en: 'Sent', bn: 'জমা হয়েছে' },
  { key: 'Under Review', num: '২', numEn: '2', en: 'Checking', bn: 'দেখা হচ্ছে' },
  { key: 'Verified', num: '৩', numEn: '3', en: 'Verified', bn: 'যাচাই শেষ' },
  { key: 'Approved', num: '৪', numEn: '4', en: 'Approved', bn: 'মঞ্জুর হয়েছে' },
  { key: 'Out for Delivery', num: '৫', numEn: '5', en: 'On the Way', bn: 'ত্রাণ আসছে' },
  { key: 'Delivered', num: '৬', numEn: '6', en: 'Received', bn: 'হাতে পেয়েছেন' },
];

const PLAIN_STATUS_GUIDANCE: Record<
  ReliefRequestStatus,
  { headlineEn: string; headlineBn: string; nextStepEn: string; nextStepBn: string; toneBg: string; toneText: string }
> = {
  Submitted: {
    headlineEn: 'Your request has been received',
    headlineBn: 'আপনার আবেদন আমাদের কাছে পৌঁছেছে',
    nextStepEn: 'A district officer will review it shortly. Keep your phone on.',
    nextStepBn: 'জেলা ত্রাণ কর্মকর্তা শিগগিরই এটি দেখবেন। আপনার মোবাইল ফোন খোলা রাখুন।',
    toneBg: 'bg-[#EFF6FF] border-[#BFDBFE]',
    toneText: 'text-[#1D4ED8]',
  },
  'Under Review': {
    headlineEn: 'Officer is checking your request',
    headlineBn: 'কর্মকর্তা আপনার আবেদন যাচাই করছেন',
    nextStepEn: 'Wait for confirmation or a phone call from your local relief office.',
    nextStepBn: 'স্থানীয় ত্রাণ অফিস থেকে ফোন আসতে পারে — ফোন কাছে রাখুন।',
    toneBg: 'bg-[#EFF6FF] border-[#BFDBFE]',
    toneText: 'text-[#1D4ED8]',
  },
  'Additional Information Required': {
    headlineEn: 'Officer asked for a little more info',
    headlineBn: 'কর্মকর্তা আরও একটু তথ্য জানতে চেয়েছেন',
    nextStepEn: 'Write or speak a short update in the box below so we can approve faster.',
    nextStepBn: 'নিচের বাক্সে আপনার বর্তমান অবস্থা লিখে বা বলে পাঠিয়ে দিন।',
    toneBg: 'bg-[#FFFBEB] border-[#FDE68A]',
    toneText: 'text-[#B45309]',
  },
  Verified: {
    headlineEn: 'Your need is verified',
    headlineBn: 'আপনার আবেদন যাচাই সম্পন্ন হয়েছে',
    nextStepEn: 'Approval and relief items are being arranged for your family.',
    nextStepBn: 'আপনার পরিবারের জন্য ত্রাণ বরাদ্দের প্রস্তুতি চলছে।',
    toneBg: 'bg-[#ECFEFF] border-[#A5F3FC]',
    toneText: 'text-[#0E7490]',
  },
  Approved: {
    headlineEn: 'Help Approved! Preparing supplies',
    headlineBn: 'সাহায্য মঞ্জুর হয়েছে! ত্রাণ গোছানো হচ্ছে',
    nextStepEn: 'Your supplies are approved and waiting for warehouse dispatch.',
    nextStepBn: 'আপনার ত্রাণ অনুমোদিত হয়েছে, গুদাম থেকে পাঠানোর ব্যবস্থা হচ্ছে।',
    toneBg: 'bg-[#ECFDF5] border-[#A7F3D0]',
    toneText: 'text-[#047857]',
  },
  'Resource Allocated': {
    headlineEn: 'Relief items are packed for you',
    headlineBn: 'আপনার জন্য ত্রাণ বরাদ্দ করা হয়েছে',
    nextStepEn: 'A relief delivery team will be assigned to bring it to your area.',
    nextStepBn: 'খুব দ্রুত একটি ত্রাণ টিম আপনার এলাকায় পৌঁছে দেবে।',
    toneBg: 'bg-[#ECFDF5] border-[#A7F3D0]',
    toneText: 'text-[#047857]',
  },
  'Distribution Assigned': {
    headlineEn: 'Delivery team assigned',
    headlineBn: 'ত্রাণ পৌঁছে দেওয়ার টিম নির্ধারিত হয়েছে',
    nextStepEn: 'Volunteers are preparing to leave with your supplies.',
    nextStepBn: 'স্বেচ্ছাসেবক দল আপনার ত্রাণ নিয়ে রওনা হওয়ার প্রস্তুতি নিচ্ছে।',
    toneBg: 'bg-[#ECFEFF] border-[#A5F3FC]',
    toneText: 'text-[#0E7490]',
  },
  'Out for Delivery': {
    headlineEn: 'Relief team is on the way to you!',
    headlineBn: 'ত্রাণ নিয়ে টিম আপনার দিকে আসছে!',
    nextStepEn: 'Keep your mobile phone switched on. Tap the green button once you receive the items.',
    nextStepBn: 'মোবাইল ফোন খোলা রাখুন। ত্রাণ হাতে পাওয়ার পর নিচের সবুজ বোতামে চাপ দিন।',
    toneBg: 'bg-[#ECFDF5] border-[#6EE7B7]',
    toneText: 'text-[#065F46]',
  },
  Delivered: {
    headlineEn: 'Relief delivered — please confirm',
    headlineBn: 'ত্রাণ পৌঁছে দেওয়া হয়েছে — হাতে পেলে জানান',
    nextStepEn: 'Press the green "Yes, I received help" button below to complete your record.',
    nextStepBn: 'আপনি ত্রাণ হাতে পেয়ে থাকলে নিচের সবুজ বোতামে চাপ দিয়ে নিশ্চিত করুন।',
    toneBg: 'bg-[#ECFDF5] border-[#A7F3D0]',
    toneText: 'text-[#065F46]',
  },
  'Beneficiary Confirmed': {
    headlineEn: 'Thank you! Receipt confirmed',
    headlineBn: 'ধন্যবাদ! আপনি ত্রাণ হাতে পেয়েছেন বলে নিশ্চিত হয়েছে',
    nextStepEn: 'Your delivery record is complete. Tap "Ask for Help" anytime if your family needs aid again.',
    nextStepBn: 'আপনার ত্রাণ প্রাপ্তি নিশ্চিত হয়েছে। আবার প্রয়োজন হলে উপরের নীল বোতামে চাপ দিন।',
    toneBg: 'bg-[#ECFDF5] border-[#A7F3D0]',
    toneText: 'text-[#047857]',
  },
  Closed: {
    headlineEn: 'Completed — Assistance received',
    headlineBn: 'সম্পন্ন হয়েছে — সহায়তা হাতে পেয়েছেন',
    nextStepEn: 'If your family needs help again, tap "Ask for Help" at the top.',
    nextStepBn: 'আবার কোনো প্রয়োজন হলে উপরের নীল "সাহায্য চান" বোতামে চাপ দিন।',
    toneBg: 'bg-[#F8FAFC] border-[#CBD5E1]',
    toneText: 'text-[#334155]',
  },
  Rejected: {
    headlineEn: 'Request could not be approved',
    headlineBn: 'আবেদনটি অনুমোদন করা যায়নি',
    nextStepEn: 'Check the officer note below or call 999 / submit a corrected request.',
    nextStepBn: 'নিচে কর্মকর্তার মন্তব্য দেখুন অথবা সঠিক তথ্য দিয়ে নতুন আবেদন করুন।',
    toneBg: 'bg-[#FEF2F2] border-[#FECACA]',
    toneText: 'text-[#B91C1C]',
  },
};

const QUICK_HAZARDS: Array<{
  id: HazardId;
  en: string;
  bn: string;
  hintEn: string;
  hintBn: string;
  Icon: React.ComponentType<{ className?: string }>;
  activeClass: string;
}> = [
  {
    id: 'flood',
    en: 'Flood',
    bn: 'বন্যা / পানি উঠেছে',
    hintEn: 'Water in home or road',
    hintBn: 'বাড়িতে বা রাস্তায় পানি',
    Icon: Waves,
    activeClass: 'bg-[#EFF6FF] border-[#2563EB] text-[#1D4ED8]',
  },
  {
    id: 'cyclone',
    en: 'Cyclone / Storm',
    bn: 'ঘূর্ণিঝড় / তুফান',
    hintEn: 'High wind or roof damage',
    hintBn: 'ঝড় বা ঘর ভেঙেছে',
    Icon: Wind,
    activeClass: 'bg-[#ECFEFF] border-[#0891B2] text-[#0E7490]',
  },
  {
    id: 'fire',
    en: 'Fire',
    bn: 'আগুন লেগেছে',
    hintEn: 'House or market fire',
    hintBn: 'বাড়ি বা বাজারে আগুন',
    Icon: Flame,
    activeClass: 'bg-[#FEF2F2] border-[#DC2626] text-[#B91C1C]',
  },
  {
    id: 'landslide',
    en: 'Landslide',
    bn: 'পাহাড় / মাটি ধস',
    hintEn: 'Hill slope collapse',
    hintBn: 'পাহাড় বা মাটি ভেঙে পড়া',
    Icon: Mountain,
    activeClass: 'bg-[#FFFBEB] border-[#D97706] text-[#B45309]',
  },
  {
    id: 'earthquake',
    en: 'Earthquake',
    bn: 'ভূমিকম্প',
    hintEn: 'Building cracks or quake',
    hintBn: 'বাড়িতে ফাটল বা কম্পন',
    Icon: Activity,
    activeClass: 'bg-[#FFF7ED] border-[#EA580C] text-[#C2410C]',
  },
];

const QUICK_NEEDS: Array<{
  itemCode: string;
  category: AssistanceCategoryId;
  en: string;
  bn: string;
  unitEn: string;
  unitBn: string;
  defaultQty: number;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    itemCode: 'food_package',
    category: 'food_nutrition',
    en: 'Food Pack',
    bn: 'খাবার (চাল-ডাল)',
    unitEn: 'packages',
    unitBn: 'প্যাকেট',
    defaultQty: 3,
    Icon: Package,
  },
  {
    itemCode: 'safe_drinking_water',
    category: 'drinking_water',
    en: 'Clean Water',
    bn: 'খাওয়ার পানি',
    unitEn: 'bottles (5L)',
    unitBn: 'বোতল (৫ লিটার)',
    defaultQty: 6,
    Icon: Droplets,
  },
  {
    itemCode: 'essential_medicines',
    category: 'medical',
    en: 'Medicine & ORS',
    bn: 'ওষুধ ও স্যালাইন',
    unitEn: 'kits',
    unitBn: 'কিট',
    defaultQty: 2,
    Icon: Pill,
  },
  {
    itemCode: 'baby_food',
    category: 'food_nutrition',
    en: 'Baby Food',
    bn: 'শিশুর খাবার',
    unitEn: 'packs',
    unitBn: 'প্যাকেট',
    defaultQty: 2,
    Icon: Baby,
  },
  {
    itemCode: 'tarpaulin',
    category: 'shelter_clothing',
    en: 'Shelter / Tarp',
    bn: 'ত্রিপল / আশ্রয়',
    unitEn: 'sheets',
    unitBn: 'টি',
    defaultQty: 2,
    Icon: Home,
  },
  {
    itemCode: 'blankets',
    category: 'shelter_clothing',
    en: 'Blankets / Mats',
    bn: 'কম্বল / কাপড়',
    unitEn: 'sets',
    unitBn: 'সেট',
    defaultQty: 3,
    Icon: Shirt,
  },
  {
    itemCode: 'boat_rescue',
    category: 'rescue_emergency',
    en: 'Boat / Rescue',
    bn: 'নৌকা / উদ্ধার',
    unitEn: 'trips',
    unitBn: 'ট্রিপ',
    defaultQty: 1,
    Icon: Truck,
  },
];

const ONE_TAP_TEMPLATES = [
  {
    id: 'flood_water_food',
    bn: 'আমাদের বাড়িতে বন্যার পানি ঢুকেছে। পরিবারে ছোট শিশু ও বৃদ্ধ আছে। জরুরি খাবার ও বিশুদ্ধ পানি দরকার।',
    en: 'Floodwater has entered our home. We have children and elderly family members and urgently need food and clean drinking water.',
  },
  {
    id: 'medical_help',
    bn: 'বাড়িতে অসুস্থ মানুষ আছে। জরুরি ওষুধ, খাবার স্যালাইন এবং চিকিৎসার সাহায্য প্রয়োজন।',
    en: 'Someone in our family is sick. We urgently need medicine, oral saline, and medical help.',
  },
  {
    id: 'shelter_damaged',
    bn: 'ঝড় ও পানিতে আমাদের ঘর ক্ষতিগ্রস্ত হয়েছে। নিরাপদ আশ্রয়, ত্রিপল ও শুকনো খাবার দরকার।',
    en: 'Our house is damaged by storm and floodwater. We need safe shelter, tarpaulin, and dry food.',
  },
  {
    id: 'stuck_rescue',
    bn: 'আমরা পানিতে আটকা পড়েছি, বাইরে বের হতে পারছি না। দ্রুত নৌকা ও উদ্ধার দল পাঠান।',
    en: 'We are trapped by rising water and cannot get out. Please send a rescue boat urgently.',
  },
];

function getItemLabelBn(itemCode: string, fallbackName: string): string {
  const found = ALL_CATALOG_ITEMS.find((c) => c.itemCode === itemCode);
  return found ? found.nameBn : fallbackName;
}

export function CitizenAssistancePortal({
  lang,
  token,
  session,
  regions,
  requests,
  distributions,
  notifications,
  onRefreshState,
  onOpenAuth,
  onNavigate,
  onOpenReportEmergency,
}: CitizenAssistancePortalProps) {
  const [viewMode, setViewMode] = useState<'dashboard' | 'new_request'>('dashboard');
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3 | 4>(1);
  const [showAllCategories, setShowAllCategories] = useState(false);
  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(null);
  const [updateNoteText, setUpdateNoteText] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [confirmingDistId, setConfirmingDistId] = useState<string | null>(null);
  const [submittedRequestId, setSubmittedRequestId] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Audio Guide (Web Speech Synthesis) so non-literate users can listen to instructions in Bengali or English
  const [speakingTag, setSpeakingTag] = useState<string | null>(null);
  const speechSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  const stopSpeaking = () => {
    if (speechSupported) {
      window.speechSynthesis.cancel();
    }
    setSpeakingTag(null);
  };

  const speakText = (tag: string, textBn: string, textEn: string) => {
    if (!speechSupported) {
      setActionMsg(
        t(
          lang,
          'Voice guide is not supported in this browser — follow the numbered picture buttons.',
          'এই ব্রাউজারে অডিও গাইড চালু নেই — ছবির বোতামগুলো দেখে সহজেই কাজ করতে পারবেন।'
        )
      );
      return;
    }
    if (speakingTag === tag) {
      stopSpeaking();
      return;
    }
    window.speechSynthesis.cancel();
    const text = lang === 'bn' ? textBn : textEn;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang === 'bn' ? 'bn-BD' : 'en-US';
    utterance.rate = 0.92;
    utterance.onend = () => setSpeakingTag(null);
    utterance.onerror = () => setSpeakingTag(null);
    setSpeakingTag(tag);
    window.speechSynthesis.speak(utterance);
  };

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Request Form State
  const [citizenName, setCitizenName] = useState(session?.name || 'Rahima Begum');
  const [contactNumber, setContactNumber] = useState(session?.phone || '01712345601');
  const [districtId, setDistrictId] = useState(session?.districtId || 'sunamganj');
  const [upazila, setUpazila] = useState(session?.upazila || 'Sunamganj Sadar');
  const [unionWardVillage, setUnionWardVillage] = useState('');
  const [lat, setLat] = useState<number>(25.0658);
  const [lng, setLng] = useState<number>(91.395);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [locationConsent, setLocationConsent] = useState(true);
  const [hazard, setHazard] = useState<HazardId>('flood');
  const [familySize, setFamilySize] = useState(session?.familySize || 5);
  const [infants, setInfants] = useState(1);
  const [elderly, setElderly] = useState(1);
  const [disabledOrMedical, setDisabledOrMedical] = useState(0);
  const [description, setDescription] = useState('');
  const [urgency, setUrgency] = useState<ReliefUrgency>('HIGH');
  const [activeCategory, setActiveCategory] = useState<AssistanceCategoryId>('food_nutrition');
  const [draftItems, setDraftItems] = useState<DraftItem[]>([
    {
      category: 'food_nutrition',
      itemCode: 'food_package',
      itemName: 'Emergency Food Package',
      requestedQty: 3,
      unit: 'packages',
      priority: 'HIGH',
      notes: '',
    },
    {
      category: 'drinking_water',
      itemCode: 'safe_drinking_water',
      itemName: 'Safe Drinking Water',
      requestedQty: 6,
      unit: 'bottles (5L)',
      priority: 'HIGH',
      notes: '',
    },
  ]);
  const [customItemName, setCustomItemName] = useState('');
  const [customItemQty, setCustomItemQty] = useState(1);
  const [customItemUnit, setCustomItemUnit] = useState('units');
  const [photos, setPhotos] = useState<DraftPhoto[]>([]);
  const [aiPreview, setAiPreview] = useState<AIAnalysisSuggestion | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Voice recording state
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const myRequests = useMemo(() => {
    if (!session) return [];
    return requests;
  }, [requests, session]);

  const activeRequest = useMemo(
    () => myRequests.find((r) => r.id === selectedRequestId) || myRequests[0] || null,
    [myRequests, selectedRequestId]
  );

  const upazilaList = DISTRICT_UPAZILAS[districtId] || ['Sadar'];

  const handleDistrictChange = (newDistId: string) => {
    setDistrictId(newDistId);
    const reg = regions.find((r) => r.id === newDistId);
    if (reg) {
      setLat(reg.lat);
      setLng(reg.lng);
    }
    const list = DISTRICT_UPAZILAS[newDistId];
    if (list && list.length > 0) setUpazila(list[0]);
  };

  const handleGetGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus(
        t(
          lang,
          'GPS unavailable in browser — using your selected district location.',
          'ফোনে জিপিএস চালু নেই — আপনার নির্বাচিত জেলার অবস্থান রাখা হয়েছে।'
        )
      );
      return;
    }
    setGpsStatus(t(lang, 'Finding your location...', 'আপনার অবস্থান খোঁজা হচ্ছে...'));
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(Math.round(pos.coords.latitude * 10000) / 10000);
        setLng(Math.round(pos.coords.longitude * 10000) / 10000);
        setGpsStatus(t(lang, 'Your location has been captured safely.', 'আপনার সঠিক অবস্থান যুক্ত হয়েছে।'));
      },
      () => {
        setGpsStatus(
          t(
            lang,
            'Location permission declined — selected district location kept.',
            'লোকেশন অনুমতি মেলেনি — আপনার নির্বাচিত জেলার অবস্থান রাখা হয়েছে।'
          )
        );
      },
      { timeout: 6000 }
    );
  };

  const toggleCatalogItem = (itemCode: string) => {
    const exists = draftItems.find((i) => i.itemCode === itemCode);
    if (exists) {
      setDraftItems((prev) => prev.filter((i) => i.itemCode !== itemCode));
      return;
    }
    const def = ALL_CATALOG_ITEMS.find((c) => c.itemCode === itemCode);
    if (!def) return;
    setDraftItems((prev) => [
      ...prev,
      {
        category: def.category,
        itemCode: def.itemCode,
        itemName: def.nameEn,
        requestedQty: def.defaultQty,
        unit: def.defaultUnit,
        priority: urgency,
        notes: '',
      },
    ]);
  };

  const adjustDraftItemQty = (itemCode: string, delta: number) => {
    setDraftItems((prev) =>
      prev.map((it) =>
        it.itemCode === itemCode
          ? { ...it, requestedQty: Math.max(1, Math.min(500, it.requestedQty + delta)) }
          : it
      )
    );
  };

  const handleAddCustomItem = () => {
    if (customItemName.trim().length < 2) return;
    setDraftItems((prev) => [
      ...prev,
      {
        category: activeCategory,
        itemCode: `custom_${Date.now().toString().slice(-4)}`,
        itemName: customItemName.trim(),
        requestedQty: Math.max(1, customItemQty),
        unit: customItemUnit.trim() || 'units',
        priority: urgency,
        notes: '',
      },
    ]);
    setCustomItemName('');
    setCustomItemQty(1);
  };

  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    Array.from(files)
      .slice(0, Math.max(0, 4 - photos.length))
      .forEach((file) => {
        if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return;
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            setPhotos((prev) => [
              ...prev,
              {
                id: `p-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                dataUrl: reader.result as string,
                caption: file.name.replace(/\.[^/.]+$/, '').slice(0, 80),
              },
            ]);
          }
        };
        reader.readAsDataURL(file);
      });
    e.target.value = '';
  };

  const toggleVoiceRecording = async () => {
    if (recording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecording(false);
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
        const reader = new FileReader();
        reader.onloadend = async () => {
          const base64 = String(reader.result || '').split(',')[1];
          if (!base64) return;
          setTranscribing(true);
          try {
            const resp = await fetch('/api/ai/transcribe', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ audioBase64: base64, mimeType: blob.type || 'audio/webm', language: lang }),
            });
            const data = await resp.json();
            if (resp.ok && data.transcript) {
              setDescription((prev) => (prev ? `${prev} ${data.transcript}` : data.transcript));
            } else {
              setErrorMsg(
                data.error ||
                  t(
                    lang,
                    'Voice transcription is not available right now — tap one of the ready-made sentences below instead.',
                    'ভয়েস লেখা এখন চালু নেই — নিচের তৈরি বাক্যগুলোতে চাপ দিয়েই সহজে লিখতে পারবেন।'
                  )
              );
            }
          } catch {
            setErrorMsg(
              t(
                lang,
                'Voice recording could not be converted — tap a quick sentence below.',
                'ভয়েস রূপান্তর হয়নি — নিচের সহজ বাক্যগুলোতে চাপ দিন।'
              )
            );
          } finally {
            setTranscribing(false);
          }
        };
        reader.readAsDataURL(blob);
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setErrorMsg(
        t(
          lang,
          'Microphone permission is off — tap one of the ready-made sentences below instead.',
          'মাইক্রোফোন অনুমতি বন্ধ আছে — নিচের তৈরি বাক্যগুলোতে চাপ দিয়ে সহজেই জানাতে পারবেন।'
        )
      );
    }
  };

  const handleAnalyzeAI = async () => {
    if (!token) {
      onOpenAuth();
      return;
    }
    if (description.trim().length < 5) {
      setErrorMsg(
        t(
          lang,
          'Please tap a quick sentence or speak/write your situation first.',
          'অনুগ্রহ করে প্রথমে মুখে বলুন অথবা নিচের যেকোনো একটি বাক্যে চাপ দিন।'
        )
      );
      return;
    }
    setErrorMsg(null);
    setAiLoading(true);
    try {
      const firstPhoto = photos[0];
      const match = firstPhoto?.dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
      const res = await reliefApi.analyzeRequestAI(token, {
        description,
        hazard,
        familySize,
        districtId,
        upazila,
        unionWardVillage,
        contactNumber,
        imageMimeType: match?.[1],
        imageBase64: match?.[2],
      });
      setAiPreview(res.analysis);
      setHazard(res.analysis.detectedHazard);
      setUrgency(res.analysis.suggestedUrgency);
      if (res.analysis.extractedFamilySize) {
        setFamilySize(res.analysis.extractedFamilySize);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'AI analysis failed.');
    } finally {
      setAiLoading(false);
    }
  };

  const goToNextStep = () => {
    setErrorMsg(null);
    if (wizardStep === 1 && draftItems.length === 0) {
      setErrorMsg(
        t(
          lang,
          'Please tap at least one item you need (such as Food or Clean Water).',
          'অনুগ্রহ করে আপনার কী দরকার (যেমন খাবার বা পানি) অন্তত একটিতে চাপ দিন।'
        )
      );
      return;
    }
    if (wizardStep === 2 && description.trim().length < 4) {
      setErrorMsg(
        t(
          lang,
          'Tap one ready-made sentence, speak with the microphone, or write a short line about your problem.',
          'আপনার সমস্যাটি মুখে বলুন, লিখুন অথবা নিচের যেকোনো একটি তৈরি বাক্যে চাপ দিন।'
        )
      );
      return;
    }
    if (wizardStep === 3) {
      if (citizenName.trim().length < 2) {
        setErrorMsg(t(lang, 'Please enter your name.', 'অনুগ্রহ করে আপনার নাম লিখুন।'));
        return;
      }
      if (contactNumber.trim().length < 6) {
        setErrorMsg(t(lang, 'Please enter your mobile phone number.', 'অনুগ্রহ করে আপনার মোবাইল নম্বর লিখুন।'));
        return;
      }
      if (unionWardVillage.trim().length < 2) {
        setErrorMsg(
          t(lang, 'Please write your village or ward name so the team can find you.', 'আপনার গ্রাম বা ওয়ার্ডের নাম লিখুন যাতে ত্রাণ টিম আপনাকে খুঁজে পায়।')
        );
        return;
      }
    }
    setWizardStep((prev) => (prev < 4 ? ((prev + 1) as 1 | 2 | 3 | 4) : 4));
  };

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      onOpenAuth();
      return;
    }
    if (draftItems.length === 0) {
      setErrorMsg(
        t(lang, 'Please select at least one needed supply item.', 'অনুগ্রহ করে অন্তত একটি প্রয়োজনীয় সামগ্রী নির্বাচন করুন।')
      );
      setWizardStep(1);
      return;
    }
    if (description.trim().length < 4) {
      setErrorMsg(t(lang, 'Please describe your situation in Step 2.', 'ধাপ ২-এ আপনার পরিস্থিতির বিবরণ দিন।'));
      setWizardStep(2);
      return;
    }
    if (citizenName.trim().length < 2 || contactNumber.trim().length < 6) {
      setErrorMsg(t(lang, 'Please enter your name and mobile number in Step 3.', 'ধাপ ৩-এ আপনার নাম ও মোবাইল নম্বর দিন।'));
      setWizardStep(3);
      return;
    }
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await reliefApi.submitRequest(token, {
        citizenName,
        contactNumber,
        districtId,
        upazila,
        unionWardVillage: unionWardVillage.trim() || 'Ward 1',
        lat,
        lng,
        locationConsent,
        hazard,
        familySize,
        vulnerableMembers: { infants, elderly, disabledOrMedical },
        description,
        urgency,
        items: draftItems,
        photos,
      });
      void syncReliefRequestToFirestoreIfSignedIn(res.request);
      setSubmittedRequestId(res.request.id);
      setSelectedRequestId(res.request.id);
      setViewMode('dashboard');
      setWizardStep(1);
      setDescription('');
      setPhotos([]);
      setAiPreview(null);
      await onRefreshState();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to submit request.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCitizenUpdate = async (reqId: string) => {
    if (!token || updateNoteText.trim().length < 5) return;
    setUpdatingId(reqId);
    setErrorMsg(null);
    try {
      await reliefApi.updateRequest(token, reqId, {
        action: 'citizen_update',
        updatedDescription: updateNoteText.trim(),
      });
      setUpdateNoteText('');
      setActionMsg(
        t(
          lang,
          'Your update has been sent to the District Relief Officer.',
          'আপনার নতুন তথ্য জেলা ত্রাণ কর্মকর্তার কাছে পৌঁছে গেছে।'
        )
      );
      await onRefreshState();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Update failed.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleConfirmReceipt = async (distId: string) => {
    if (!token) return;
    setConfirmingDistId(distId);
    setErrorMsg(null);
    try {
      await reliefApi.confirmReceipt(token, distId, {
        method: 'citizen_digital',
        notes: 'Confirmed receipt via My Assistance dashboard.',
      });
      setActionMsg(
        t(
          lang,
          'Thank you — we recorded that your family received the assistance.',
          'ধন্যবাদ — আপনি ত্রাণ হাতে পেয়েছেন বলে নিশ্চিত করা হয়েছে।'
        )
      );
      await onRefreshState();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Confirmation failed.');
    } finally {
      setConfirmingDistId(null);
    }
  };

  const activeCategoryObj = ASSISTANCE_CATEGORIES.find((c) => c.id === activeCategory) || ASSISTANCE_CATEGORIES[0];
  const selectedRegionName = useMemo(() => {
    const r = regions.find((reg) => reg.id === districtId);
    return r ? (lang === 'bn' ? r.nameBn : r.nameEn) : districtId;
  }, [regions, districtId, lang]);

  const activeStatusGuide = activeRequest ? PLAIN_STATUS_GUIDANCE[activeRequest.status] : null;

  return (
    <div className="space-y-6">
      {/* 1. Simple Welcome Banner + Voice Guide + 4 Big Numbered Visual Action Tiles */}
      <section className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden">
        <div className="p-5 sm:p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
                <span className="font-semibold text-[#2563EB]">
                  {t(lang, 'Citizen Assistance Center', 'আমার সহায়তা কেন্দ্র')}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {session
                    ? session.name
                    : t(lang, 'Free Humanitarian Help', 'সম্পূর্ণ বিনামূল্যে সরকারি ও মানবিক সহায়তা')}
                </span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#10243A]">
                {t(lang, 'How can we help your family today?', 'আজ আপনার পরিবারকে কীভাবে সাহায্য করতে পারি?')}
              </h2>
              <p className="text-sm sm:text-base text-[#475569] max-w-2xl">
                {t(
                  lang,
                  'Tap any big button below. No hard forms — you can pick pictures or speak in your own voice.',
                  'নিচের যেকোনো বড় বোতামে চাপ দিন। লিখতে না পারলেও সমস্যা নেই — ছবি দেখে বা মুখে বলেই সাহায্য চাইতে পারবেন।'
                )}
              </p>
            </div>

            {/* Big Friendly Listen / Audio Guide Button */}
            <button
              type="button"
              onClick={() =>
                speakText(
                  'portal-welcome',
                  'আমার সহায়তা কেন্দ্রে স্বাগতম। এখানে আপনি বিনামূল্যে খাবার, পানি, ওষুধ বা আশ্রয়ের সাহায্য চাইতে পারবেন। ১ নম্বর নীল বোতামে চাপ দিলে নতুন সাহায্যের আবেদন করা যাবে। ২ নম্বর সবুজ বোতামে আপনার আবেদনের অবস্থা দেখতে পারবেন। খুব বড় বিপদে ৩ নম্বর লাল বোতামে চাপ দিন অথবা ৯৯৯ নম্বরে কল করুন।',
                  'Welcome to My Assistance Center. Tap button 1 in blue to ask for food, water, medicine, or shelter. Tap button 2 in green to check where your delivery is. For life-threatening danger, tap button 3 in red or call 999.'
                )
              }
              className={`min-h-[52px] px-4 py-3 rounded-xl border text-sm font-bold inline-flex items-center justify-center gap-2.5 transition-colors shrink-0 ${
                speakingTag === 'portal-welcome'
                  ? 'bg-[#10243A] text-white border-[#10243A]'
                  : 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE] hover:bg-[#DBEAFE]'
              }`}
            >
              {speakingTag === 'portal-welcome' ? (
                <VolumeX className="w-5 h-5 shrink-0" />
              ) : (
                <Volume2 className="w-5 h-5 shrink-0" />
              )}
              <span className="whitespace-nowrap">
                {speakingTag === 'portal-welcome'
                  ? t(lang, 'Stop Voice Guide', 'অডিও থামান')
                  : t(lang, 'Listen Guide (Audio)', 'শুনে বুঝুন (অডিও গাইড)')}
              </span>
            </button>
          </div>

          {/* 4 Big Unmistakable Numbered Picture Action Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5" role="group" aria-label="Main citizen actions">
            {/* Action 1: Ask for Help */}
            <button
              type="button"
              onClick={() => {
                setViewMode('new_request');
                setWizardStep(1);
                setErrorMsg(null);
              }}
              className={`min-h-[104px] text-left p-4 rounded-xl border-2 transition-colors flex items-start gap-3.5 ${
                viewMode === 'new_request'
                  ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                  : 'bg-[#2563EB] text-white border-[#2563EB] hover:bg-[#1D4ED8]'
              }`}
            >
              <div className="w-12 h-12 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <HandHelping className="w-6 h-6 text-white" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white/85">
                  {t(lang, 'Step 1 · Start Here', '১. নতুন আবেদন')}
                </p>
                <p className="text-base font-bold text-white leading-snug mt-0.5">
                  {t(lang, 'Ask for Help', 'সাহায্য চান')}
                </p>
                <p className="text-xs text-white/90 mt-1 leading-snug">
                  {t(lang, 'Food, water, medicine or shelter', 'খাবার, পানি, ওষুধ বা আশ্রয়')}
                </p>
              </div>
            </button>

            {/* Action 2: Track My Help */}
            <button
              type="button"
              onClick={() => {
                setViewMode('dashboard');
                setErrorMsg(null);
              }}
              className={`min-h-[104px] text-left p-4 rounded-xl border-2 transition-colors flex items-start gap-3.5 ${
                viewMode === 'dashboard'
                  ? 'bg-[#ECFDF5] border-[#16A36A] text-[#065F46]'
                  : 'bg-white border-[#E2E8F0] hover:border-[#16A36A] text-[#10243A]'
              }`}
            >
              <div className="w-12 h-12 rounded-xl bg-[#16A36A]/15 flex items-center justify-center shrink-0">
                <ClipboardCheck className="w-6 h-6 text-[#16A36A]" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#047857]">
                  {t(lang, `2. My Status (${myRequests.length})`, `২. আমার অবস্থা (${myRequests.length})`)}
                </p>
                <p className="text-base font-bold text-[#10243A] leading-snug mt-0.5">
                  {t(lang, 'Track My Help', 'ত্রাণ কতদূর এসেছে')}
                </p>
                <p className="text-xs text-[#475569] mt-1 leading-snug">
                  {t(lang, 'Check progress & confirm delivery', 'আবেদনের খবর দেখুন ও প্রাপ্তি জানান')}
                </p>
              </div>
            </button>

            {/* Action 3: Emergency Danger */}
            <button
              type="button"
              onClick={onOpenReportEmergency}
              className="min-h-[104px] text-left p-4 rounded-xl border-2 border-[#FECACA] bg-[#FEF2F2] hover:bg-[#FEE2E2] transition-colors flex items-start gap-3.5"
            >
              <div className="w-12 h-12 rounded-xl bg-[#DC2626] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-6 h-6 text-white" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#B91C1C]">
                  {t(lang, '3. Urgent Danger', '৩. বড় বিপদ')}
                </p>
                <p className="text-base font-bold text-[#991B1B] leading-snug mt-0.5">
                  {t(lang, 'Report Emergency', 'জরুরি বিপদ জানান')}
                </p>
                <p className="text-xs text-[#991B1B]/80 mt-1 leading-snug">
                  {t(lang, 'Send SOS alert or call 999', 'বিপদের খবর পাঠান বা ৯৯৯ কল করুন')}
                </p>
              </div>
            </button>

            {/* Action 4: Safety & Nearby Shelters */}
            <button
              type="button"
              onClick={() => onNavigate('help-safety')}
              className="min-h-[104px] text-left p-4 rounded-xl border-2 border-[#E2E8F0] bg-[#F8FAFC] hover:bg-[#F1F5F9] hover:border-[#CBD5E1] transition-colors flex items-start gap-3.5"
            >
              <div className="w-12 h-12 rounded-xl bg-[#0891B2]/15 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-6 h-6 text-[#0891B2]" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#0E7490]">
                  {t(lang, '4. Stay Safe', '৪. নিরাপদ থাকুন')}
                </p>
                <p className="text-base font-bold text-[#10243A] leading-snug mt-0.5">
                  {t(lang, 'Safety & Shelters', 'বাঁচার নিয়ম ও আশ্রয়')}
                </p>
                <p className="text-xs text-[#475569] mt-1 leading-snug">
                  {t(lang, 'What to do & helpline numbers', 'বিপদে করণীয় ও জরুরি নম্বর')}
                </p>
              </div>
            </button>
          </div>
        </div>
      </section>

      {/* Success / Info / Error Feedback Banners */}
      {submittedRequestId && (
        <div className="p-5 rounded-2xl bg-[#ECFDF5] border-2 border-[#6EE7B7] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3 text-sm sm:text-base text-[#065F46]">
            <CheckCircle2 className="w-6 h-6 text-[#16A36A] shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">
                {t(
                  lang,
                  'Your help request has been sent successfully!',
                  'আপনার সাহায্যের আবেদন সফলভাবে পাঠানো হয়েছে!'
                )}
              </p>
              <p className="text-xs sm:text-sm mt-0.5">
                {t(lang, 'Keep this tracking number: ', 'এই নম্বরটি মনে রাখুন: ')}
                <strong className="font-mono-num">{submittedRequestId}</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSubmittedRequestId(null)}
            className="min-h-[44px] px-4 py-2 text-sm font-bold text-[#065F46] bg-white border border-[#A7F3D0] rounded-xl"
          >
            {t(lang, 'OK, Got It', 'ঠিক আছে')}
          </button>
        </div>
      )}

      {actionMsg && (
        <div className="px-5 py-4 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-sm font-semibold text-[#1E40AF]">
          {actionMsg}
        </div>
      )}
      {errorMsg && (
        <div className="px-5 py-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-sm font-semibold text-[#B91C1C]">
          {errorMsg}
        </div>
      )}

      {viewMode === 'new_request' ? (
        /* ==============================================================
           GUIDED 4-STEP EASY CITIZEN REQUEST WIZARD
           ============================================================== */
        <form onSubmit={handleSubmitRequest} className="bg-white border border-[#E2E8F0] rounded-2xl p-5 sm:p-7 space-y-6">
          {/* Wizard Header + Visual 4-Step Progress Bar */}
          <div className="space-y-4 pb-5 border-b border-[#E2E8F0]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-[#2563EB]">
                  {t(lang, `Easy Guided Form · Step ${wizardStep} of 4`, `সহজ আবেদন ফরম · ধাপ ${wizardStep} / ৪`)}
                </p>
                <h3 className="text-xl sm:text-2xl font-bold text-[#10243A] mt-0.5">
                  {wizardStep === 1 && t(lang, '1. What happened & what do you need?', '১. কী বিপদ হয়েছে এবং কী সাহায্য দরকার?')}
                  {wizardStep === 2 && t(lang, '2. Tell us in voice or tap a sentence', '২. মুখে বলুন বা সহজ বাক্যে চাপ দিন')}
                  {wizardStep === 3 && t(lang, '3. Your name, phone & home address', '৩. আপনার নাম, মোবাইল ও বাড়ির ঠিকানা')}
                  {wizardStep === 4 && t(lang, '4. Add photo (optional) & send request', '৪. ছবি দিন (ঐচ্ছিক) এবং আবেদন পাঠান')}
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const stepAudio: Record<number, { bn: string; en: string }> = {
                      1: {
                        bn: 'ধাপ এক। প্রথমে আপনার কী বিপদ হয়েছে যেমন বন্যা বা ঝড় তাতে চাপ দিন। এরপর আপনার কী দরকার যেমন খাবার, পানি বা ওষুধের ছবিতে চাপ দিয়ে পরের ধাপে যান।',
                        en: 'Step 1. Tap the disaster affecting you, then tap the pictures of supplies you need such as food, clean water, or medicine, then tap Next.',
                      },
                      2: {
                        bn: 'ধাপ দুই। কতটা জরুরি তা বেছে নিন। লিখতে না পারলে বড় লাল বা নীল মাইক বোতামে চাপ দিয়ে মুখে বলুন, অথবা নিচের তৈরি বাক্যে চাপ দিন।',
                        en: 'Step 2. Choose how urgent your need is. Press the big microphone button to speak, or tap one of the ready-made sentences.',
                      },
                      3: {
                        bn: 'ধাপ তিন। আপনার নাম, মোবাইল নম্বর এবং গ্রামের নাম লিখুন। জিপিএস বোতামে চাপ দিলে আপনার অবস্থান নিজে থেকেই যুক্ত হয়ে যাবে।',
                        en: 'Step 3. Enter your name, mobile number, and village. Tap the blue location button to capture your address automatically.',
                      },
                      4: {
                        bn: 'ধাপ চার। চাইলে ক্যামেরা দিয়ে পরিস্থিতির ছবি তুলতে পারেন, তবে ছবি না দিলেও সাহায্য পাবেন। সব ঠিক থাকলে নিচের বড় সবুজ আবেদন পাঠান বোতামে চাপ দিন।',
                        en: 'Step 4. You may take a photo if you wish, or skip it. Review your summary and press the big green Send Request button.',
                      },
                    };
                    speakText(`wizard-step-${wizardStep}`, stepAudio[wizardStep].bn, stepAudio[wizardStep].en);
                  }}
                  className="min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-bold text-[#1D4ED8] bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#BFDBFE] rounded-xl"
                >
                  {speakingTag === `wizard-step-${wizardStep}` ? (
                    <VolumeX className="w-4 h-4" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                  {t(lang, 'Hear This Step', 'এই ধাপ শুনুন')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDistrictId('sunamganj');
                    setUpazila('Sunamganj Sadar');
                    setUnionWardVillage('Gourarang Union, Ward 5, Haorpara');
                    setFamilySize(5);
                    setInfants(1);
                    setElderly(1);
                    setHazard('flood');
                    setDescription(
                      'আমাদের বাড়িতে বন্যার পানি ঢুকেছে। পরিবারে পাঁচজন মানুষ। খাবার, বিশুদ্ধ পানি এবং জরুরি ওষুধের খুব প্রয়োজন।'
                    );
                    setDraftItems([
                      {
                        category: 'food_nutrition',
                        itemCode: 'food_package',
                        itemName: 'Emergency Food Package',
                        requestedQty: 3,
                        unit: 'packages',
                        priority: 'HIGH',
                        notes: 'For 5 family members',
                      },
                      {
                        category: 'drinking_water',
                        itemCode: 'safe_drinking_water',
                        itemName: 'Safe Drinking Water',
                        requestedQty: 8,
                        unit: 'bottles (5L)',
                        priority: 'HIGH',
                        notes: 'Tube well underwater',
                      },
                      {
                        category: 'medical',
                        itemCode: 'essential_medicines',
                        itemName: 'Essential Medicines & ORS Kit',
                        requestedQty: 2,
                        unit: 'kits',
                        priority: 'HIGH',
                        notes: 'ORS and basic fever medicine',
                      },
                    ]);
                    setActionMsg(
                      t(
                        lang,
                        'Sample flood request filled — you can review each step or go straight to Step 4 to send.',
                        'নমুনা তথ্য পূরণ করা হয়েছে — চাইলে এখনই দেখে আবেদন পাঠাতে পারেন।'
                      )
                    );
                  }}
                  className="min-h-[44px] px-3.5 py-2 text-xs font-semibold text-[#334155] bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#E2E8F0] rounded-xl whitespace-nowrap"
                >
                  {t(lang, 'Fill Example', 'নমুনা পূরণ')}
                </button>
              </div>
            </div>

            {/* Clickable 4-Step Visual Progress Bar */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5" role="list" aria-label="Form progress">
              {[
                { num: 1 as const, bn: '১. কী দরকার', en: '1. Needs' },
                { num: 2 as const, bn: '২. সমস্যা বলুন', en: '2. Situation' },
                { num: 3 as const, bn: '৩. নাম ও ঠিকানা', en: '3. Address' },
                { num: 4 as const, bn: '৪. ছবি ও জমা', en: '4. Send' },
              ].map((s) => {
                const isDone = wizardStep > s.num;
                const isActive = wizardStep === s.num;
                return (
                  <button
                    key={s.num}
                    type="button"
                    onClick={() => {
                      setErrorMsg(null);
                      setWizardStep(s.num);
                    }}
                    className={`min-h-[48px] px-3.5 py-2.5 rounded-xl border text-left flex items-center gap-2.5 transition-colors ${
                      isActive
                        ? 'bg-[#2563EB] text-white border-[#2563EB] font-bold'
                        : isDone
                          ? 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0] font-semibold'
                          : 'bg-[#F8FAFC] text-[#64748B] border-[#E2E8F0] hover:bg-[#F1F5F9]'
                    }`}
                  >
                    <span
                      className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                        isActive
                          ? 'bg-white text-[#2563EB]'
                          : isDone
                            ? 'bg-[#16A36A] text-white'
                            : 'bg-white text-[#64748B] border border-[#CBD5E1]'
                      }`}
                    >
                      {isDone ? <Check className="w-4 h-4" /> : s.num}
                    </span>
                    <span className="text-xs sm:text-sm truncate">{lang === 'bn' ? s.bn : s.en}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* STEP 1: Choose Disaster + Big Picture Supply Cards with +/- Steppers */}
          {wizardStep === 1 && (
            <div className="space-y-6">
              <div className="space-y-3">
                <p className="text-sm sm:text-base font-bold text-[#10243A]">
                  {t(lang, 'A. What disaster hit your area? (Tap one)', 'ক. আপনার এলাকায় কী বিপদ হয়েছে? (একটিতে চাপ দিন)')}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                  {QUICK_HAZARDS.map(({ id, en, bn, hintEn, hintBn, Icon, activeClass }) => {
                    const selected = hazard === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setHazard(id)}
                        className={`min-h-[96px] p-4 rounded-xl border-2 text-left transition-colors flex flex-col justify-between gap-2 ${
                          selected
                            ? activeClass
                            : 'bg-white border-[#E2E8F0] text-[#10243A] hover:bg-[#F8FAFC]'
                        }`}
                      >
                        <Icon className="w-7 h-7" />
                        <div>
                          <p className="text-sm font-bold leading-snug">{lang === 'bn' ? bn : en}</p>
                          <p className="text-[11px] opacity-80 mt-0.5">{lang === 'bn' ? hintBn : hintEn}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-3 pt-2 border-t border-[#F1F5F9]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm sm:text-base font-bold text-[#10243A]">
                    {t(lang, 'B. What supplies does your family need? (Tap as many as needed)', 'খ. আপনার পরিবারের কী কী জিনিস দরকার? (দরকারিগুলোতে চাপ দিন)')}
                  </p>
                  <span className="text-xs font-bold text-[#2563EB]">
                    {t(lang, `${draftItems.length} selected`, `${draftItems.length}টি বাছাই করা হয়েছে`)}
                  </span>
                </div>

                {/* Big Picture Cards for Top 7 Everyday Needs */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                  {QUICK_NEEDS.map(({ itemCode, en, bn, unitEn, unitBn, Icon }) => {
                    const current = draftItems.find((d) => d.itemCode === itemCode);
                    const selected = Boolean(current);
                    return (
                      <div
                        key={itemCode}
                        className={`rounded-xl border-2 p-3.5 transition-colors flex flex-col justify-between gap-3 ${
                          selected ? 'border-[#2563EB] bg-[#EFF6FF]/70' : 'border-[#E2E8F0] bg-white'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => toggleCatalogItem(itemCode)}
                          className="w-full text-left flex items-center justify-between gap-3 min-h-[48px]"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                                selected ? 'bg-[#2563EB] text-white' : 'bg-[#F1F5F9] text-[#334155]'
                              }`}
                            >
                              <Icon className="w-5 h-5" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-[#10243A] leading-snug">
                                {lang === 'bn' ? bn : en}
                              </p>
                              <p className="text-xs text-[#64748B]">{lang === 'bn' ? unitBn : unitEn}</p>
                            </div>
                          </div>
                          <span
                            className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 border ${
                              selected
                                ? 'bg-[#16A36A] border-[#16A36A] text-white'
                                : 'bg-white border-[#CBD5E1] text-[#64748B]'
                            }`}
                          >
                            {selected ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                          </span>
                        </button>

                        {current && (
                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#BFDBFE]">
                            <span className="text-xs font-semibold text-[#1E3A5F]">
                              {t(lang, 'How many?', 'কতগুলো?')}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                aria-label={`Decrease ${en}`}
                                onClick={() => adjustDraftItemQty(itemCode, -1)}
                                className="w-10 h-10 rounded-lg bg-white border border-[#CBD5E1] hover:bg-[#F8FAFC] flex items-center justify-center text-[#10243A]"
                              >
                                <Minus className="w-4 h-4" />
                              </button>
                              <span className="min-w-[36px] text-center text-base font-bold font-mono-num text-[#10243A]">
                                {current.requestedQty}
                              </span>
                              <button
                                type="button"
                                aria-label={`Increase ${en}`}
                                onClick={() => adjustDraftItemQty(itemCode, 1)}
                                className="w-10 h-10 rounded-lg bg-white border border-[#CBD5E1] hover:bg-[#F8FAFC] flex items-center justify-center text-[#10243A]"
                              >
                                <Plus className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Optional Drawer for More Specialized Items */}
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setShowAllCategories((v) => !v)}
                    className="min-h-[44px] px-4 py-2 text-xs sm:text-sm font-semibold text-[#334155] bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#E2E8F0] rounded-xl"
                  >
                    {showAllCategories
                      ? t(lang, 'Hide extra items', 'অন্যান্য সামগ্রী লুকান')
                      : t(lang, '+ Need something else? (More items & custom)', '+ অন্য কোনো জিনিস দরকার? (আরও তালিকা)')}
                  </button>
                </div>

                {showAllCategories && (
                  <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-3">
                    <div className="flex flex-wrap gap-1.5">
                      {ASSISTANCE_CATEGORIES.map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setActiveCategory(cat.id)}
                          className={`min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                            activeCategory === cat.id
                              ? 'bg-[#10243A] text-white border-[#10243A]'
                              : 'bg-white text-[#334155] border-[#E2E8F0]'
                          }`}
                        >
                          {lang === 'bn' ? cat.labelBn : cat.labelEn}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {activeCategoryObj.items.map((item) => {
                        const selected = draftItems.some((d) => d.itemCode === item.itemCode);
                        return (
                          <button
                            key={item.itemCode}
                            type="button"
                            onClick={() => toggleCatalogItem(item.itemCode)}
                            className={`min-h-[44px] text-left px-3 py-2 rounded-lg border text-xs transition-colors flex items-center justify-between gap-2 ${
                              selected
                                ? 'border-[#2563EB] bg-[#EFF6FF] text-[#10243A] font-semibold'
                                : 'border-[#E2E8F0] bg-white text-[#334155]'
                            }`}
                          >
                            <span className="truncate">{lang === 'bn' ? item.nameBn : item.nameEn}</span>
                            <span className="text-[11px] text-[#64748B] shrink-0">
                              {selected ? '✓' : '+'} {item.defaultUnit}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E2E8F0]">
                      <input
                        type="text"
                        value={customItemName}
                        onChange={(e) => setCustomItemName(e.target.value)}
                        placeholder={t(lang, 'Type another needed item...', 'অন্য প্রয়োজনীয় জিনিসের নাম লিখুন...')}
                        className="flex-1 min-w-[200px] min-h-[44px] px-3 py-2 text-sm bg-white border border-[#E2E8F0] rounded-lg"
                      />
                      <input
                        type="number"
                        min={1}
                        value={customItemQty}
                        onChange={(e) => setCustomItemQty(Number(e.target.value) || 1)}
                        aria-label="Custom item quantity"
                        className="w-20 min-h-[44px] px-2.5 py-2 text-sm font-mono-num bg-white border border-[#E2E8F0] rounded-lg"
                      />
                      <input
                        type="text"
                        value={customItemUnit}
                        onChange={(e) => setCustomItemUnit(e.target.value)}
                        aria-label="Custom item unit"
                        placeholder={t(lang, 'unit', 'টি/কেজি')}
                        className="w-24 min-h-[44px] px-2.5 py-2 text-sm bg-white border border-[#E2E8F0] rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={handleAddCustomItem}
                        className="min-h-[44px] px-4 py-2 text-sm font-bold text-white bg-[#10243A] hover:bg-[#1E3A5F] rounded-lg"
                      >
                        {t(lang, '+ Add', '+ যোগ করুন')}
                      </button>
                    </div>
                  </div>
                )}

                {/* Compact Selected Basket Summary */}
                {draftItems.length > 0 && (
                  <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2">
                    <p className="text-xs font-bold text-[#334155]">
                      {t(lang, 'Your selected supplies:', 'আপনার বাছাই করা জিনিসগুলো:')}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {draftItems.map((item, idx) => (
                        <div
                          key={`${item.itemCode}-${idx}`}
                          className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-white border border-[#CBD5E1] text-xs font-semibold text-[#10243A]"
                        >
                          <span>
                            {lang === 'bn' ? getItemLabelBn(item.itemCode, item.itemName) : item.itemName}
                          </span>
                          <span className="font-mono-num text-[#2563EB]">
                            ×{item.requestedQty}
                          </span>
                          <button
                            type="button"
                            aria-label={`Remove ${item.itemName}`}
                            onClick={() => setDraftItems((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-1 text-[#64748B] hover:text-[#DC2626]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* STEP 2: Speak by Voice OR Tap Ready-Made Sentence + Choose Urgency */}
          {wizardStep === 2 && (
            <div className="space-y-6">
              {/* Big Prominent Voice Microphone Option */}
              <div className="p-5 rounded-2xl bg-[#EFF6FF] border border-[#BFDBFE] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-base font-bold text-[#10243A]">
                    {t(lang, 'Cannot type? Just press and speak!', 'লিখতে কষ্ট হচ্ছে? বোতামে চাপ দিয়ে মুখে বলুন!')}
                  </p>
                  <p className="text-xs sm:text-sm text-[#334155]">
                    {t(
                      lang,
                      'Speak clearly in Bengali or English about your problem, and we will write it for you.',
                      'বাংলায় আপনার সমস্যার কথা বলুন — আমরা নিজে থেকেই লিখে নেব।'
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={toggleVoiceRecording}
                  disabled={transcribing}
                  className={`min-h-[56px] px-6 py-3 rounded-xl font-bold text-sm sm:text-base inline-flex items-center justify-center gap-2.5 transition-colors shrink-0 ${
                    recording
                      ? 'bg-[#DC2626] text-white'
                      : 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]'
                  }`}
                >
                  {recording ? <Square className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                  {transcribing
                    ? t(lang, 'Writing your voice...', 'আপনার কথা লেখা হচ্ছে...')
                    : recording
                      ? t(lang, 'Tap to Stop', 'বলা শেষ — থামান')
                      : t(lang, 'Tap & Speak Now', 'চাপ দিন ও মুখে বলুন')}
                </button>
              </div>

              {/* 1-Tap Ready-Made Everyday Situation Cards */}
              <div className="space-y-2.5">
                <p className="text-sm font-bold text-[#10243A]">
                  {t(lang, 'Or tap one ready-made message:', 'অথবা নিচের যেকোনো একটি সহজ বাক্যে চাপ দিন:')}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {ONE_TAP_TEMPLATES.map((tpl) => {
                    const textVal = lang === 'bn' ? tpl.bn : tpl.en;
                    const chosen = description.trim() === textVal;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => setDescription(textVal)}
                        className={`min-h-[56px] text-left p-3.5 rounded-xl border-2 text-sm leading-snug transition-colors ${
                          chosen
                            ? 'bg-[#EFF6FF] border-[#2563EB] text-[#10243A] font-semibold'
                            : 'bg-white border-[#E2E8F0] text-[#334155] hover:bg-[#F8FAFC]'
                        }`}
                      >
                        {textVal}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Textarea + Optional AI Assist */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="citizen-situation-desc" className="text-sm font-bold text-[#10243A]">
                    {t(lang, 'Your message (you can edit or add more):', 'আপনার সমস্যার কথা (চাইলে পরিবর্তন করতে পারবেন):')} *
                  </label>
                  <button
                    type="button"
                    onClick={handleAnalyzeAI}
                    disabled={aiLoading}
                    className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#2563EB] bg-[#EFF6FF] hover:bg-[#DBEAFE] rounded-lg"
                  >
                    <Bot className="w-4 h-4" />
                    {aiLoading
                      ? t(lang, 'Organizing...', 'সাজানো হচ্ছে...')
                      : t(lang, 'Auto-Organize (AI)', 'সহজ করে সাজিয়ে নিন (AI)')}
                  </button>
                </div>
                <textarea
                  id="citizen-situation-desc"
                  required
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={t(
                    lang,
                    'Write or speak here... e.g. Floodwater entered our house, 5 people need food and water.',
                    'এখানে লিখুন বা উপরের বাক্যে চাপ দিন... যেমন: আমাদের বাড়িতে বন্যার পানি ঢুকেছে, খাবার ও পানি দরকার।'
                  )}
                  className="w-full px-4 py-3 text-base bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
                />

                {aiPreview && (
                  <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#CBD5E1] space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-[#10243A]">
                        {t(lang, 'AI Summary (Officer will verify)', 'এআই সারসংক্ষেপ (কর্মকর্তা যাচাই করবেন)')}
                      </span>
                      <span className="text-[11px] font-mono-num text-[#475569]">
                        {Math.round(aiPreview.confidence * 100)}%
                      </span>
                    </div>
                    <p className="text-sm text-[#334155]">{lang === 'bn' ? aiPreview.summaryBn : aiPreview.summaryEn}</p>
                    <p className="text-xs text-[#64748B]">{aiPreview.disclaimer}</p>
                  </div>
                )}
              </div>

              {/* Big Urgency Selection Cards */}
              <div className="space-y-2.5 pt-2 border-t border-[#F1F5F9]">
                <p className="text-sm sm:text-base font-bold text-[#10243A]">
                  {t(lang, 'How urgently do you need help?', 'আপনার সাহায্য কতটা জরুরি?')}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {(['CRITICAL', 'HIGH', 'MODERATE', 'LOW'] as ReliefUrgency[]).map((u) => {
                    const meta = URGENCY_META[u];
                    const active = urgency === u;
                    return (
                      <button
                        key={u}
                        type="button"
                        onClick={() => setUrgency(u)}
                        className={`min-h-[84px] text-left p-4 rounded-xl border-2 transition-colors ${
                          active ? 'border-[#2563EB] bg-[#EFF6FF]' : 'border-[#E2E8F0] bg-white hover:bg-[#F8FAFC]'
                        }`}
                      >
                        <p className={`text-sm font-bold ${meta.textClass}`}>
                          {lang === 'bn' ? meta.bn : meta.en}
                        </p>
                        <p className="text-xs text-[#475569] mt-1 leading-snug">
                          {lang === 'bn' ? meta.descBn : meta.descEn}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: Name, Mobile, Address, One-Tap GPS & Family +/- Counters */}
          {wizardStep === 3 && (
            <div className="space-y-6">
              {/* Big One-Tap Location Button */}
              <div className="p-4 sm:p-5 rounded-2xl bg-[#F0FDF4] border border-[#BBF7D0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-sm sm:text-base font-bold text-[#065F46]">
                    {t(lang, 'Share your location with 1 tap', 'এক চাপে আপনার বাড়ির লোকেশন দিন')}
                  </p>
                  <p className="text-xs text-[#047857]">
                    {gpsStatus ||
                      t(
                        lang,
                        'Helps the relief boat or truck find your house faster. Kept strictly private.',
                        'এতে ত্রাণ গাড়ি বা নৌকা সহজেই আপনার বাড়ি খুঁজে পাবে। এটি সম্পূর্ণ গোপন থাকবে।'
                      )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleGetGps}
                  className="min-h-[48px] px-5 py-2.5 text-sm font-bold text-white bg-[#16A36A] hover:bg-[#15803D] rounded-xl inline-flex items-center justify-center gap-2 shrink-0"
                >
                  <MapPin className="w-5 h-5" />
                  {t(lang, 'Use My GPS Location', 'আমার লোকেশন নিন (GPS)')}
                </button>
              </div>

              {/* Large Clear Text Fields */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="block">
                  <span className="text-sm font-bold text-[#10243A]">
                    {t(lang, 'Your Full Name', 'আপনার নাম')} *
                  </span>
                  <input
                    type="text"
                    required
                    value={citizenName}
                    onChange={(e) => setCitizenName(e.target.value)}
                    placeholder={t(lang, 'e.g. Rahima Begum', 'যেমন: রহিমা বেগম')}
                    className="mt-1.5 w-full min-h-[48px] px-4 py-2.5 text-base bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl"
                  />
                </label>

                <label className="block">
                  <span className="text-sm font-bold text-[#10243A]">
                    {t(lang, 'Mobile Phone Number', 'আপনার মোবাইল নম্বর')} *
                  </span>
                  <input
                    type="tel"
                    required
                    value={contactNumber}
                    onChange={(e) => setContactNumber(e.target.value)}
                    placeholder="017XXXXXXXX"
                    className="mt-1.5 w-full min-h-[48px] px-4 py-2.5 text-base bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl font-mono-num"
                  />
                </label>

                <label className="block">
                  <span className="text-sm font-bold text-[#10243A]">{t(lang, 'District', 'জেলা')} *</span>
                  <select
                    value={districtId}
                    onChange={(e) => handleDistrictChange(e.target.value)}
                    className="mt-1.5 w-full min-h-[48px] px-4 py-2.5 text-base bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl"
                  >
                    {regions.map((r) => (
                      <option key={r.id} value={r.id}>
                        {lang === 'bn' ? r.nameBn : r.nameEn}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="text-sm font-bold text-[#10243A]">{t(lang, 'Upazila / Thana', 'উপজেলা / থানা')} *</span>
                  <select
                    value={upazila}
                    onChange={(e) => setUpazila(e.target.value)}
                    className="mt-1.5 w-full min-h-[48px] px-4 py-2.5 text-base bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl"
                  >
                    {upazilaList.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block md:col-span-2">
                  <span className="text-sm font-bold text-[#10243A]">
                    {t(lang, 'Village / Ward / House Landmark', 'গ্রাম / ওয়ার্ড / বাড়ির পাশের পরিচিত জায়গা')} *
                  </span>
                  <input
                    type="text"
                    required
                    value={unionWardVillage}
                    onChange={(e) => setUnionWardVillage(e.target.value)}
                    placeholder={t(lang, 'e.g. Gourarang Union, Ward 4, near primary school', 'যেমন: গৌরারং ইউনিয়ন, ৪ নং ওয়ার্ড, প্রাইমারি স্কুলের পাশে')}
                    className="mt-1.5 w-full min-h-[48px] px-4 py-2.5 text-base bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl"
                  />
                </label>
              </div>

              {/* Big +/- Family Size Counters (Zero Typing Needed!) */}
              <div className="space-y-3 pt-2 border-t border-[#F1F5F9]">
                <p className="text-sm sm:text-base font-bold text-[#10243A] flex items-center gap-2">
                  <Users className="w-5 h-5 text-[#2563EB]" />
                  {t(lang, 'How many people are in your family? (Tap + or -)', 'আপনার পরিবারে কতজন মানুষ আছেন? (+ বা - চাপুন)')}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {[
                    {
                      label: t(lang, 'Total People', 'মোট মানুষ'),
                      value: familySize,
                      min: 1,
                      max: 30,
                      set: setFamilySize,
                    },
                    {
                      label: t(lang, 'Young Children (<5y)', 'ছোট শিশু'),
                      value: infants,
                      min: 0,
                      max: 10,
                      set: setInfants,
                    },
                    {
                      label: t(lang, 'Elderly (60+)', 'বয়স্ক মানুষ'),
                      value: elderly,
                      min: 0,
                      max: 10,
                      set: setElderly,
                    },
                    {
                      label: t(lang, 'Sick / Disabled', 'অসুস্থ / প্রতিবন্ধী'),
                      value: disabledOrMedical,
                      min: 0,
                      max: 10,
                      set: setDisabledOrMedical,
                    },
                  ].map((counter) => (
                    <div
                      key={counter.label}
                      className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-between gap-2"
                    >
                      <span className="text-xs sm:text-sm font-bold text-[#10243A]">{counter.label}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          aria-label={`Decrease ${counter.label}`}
                          onClick={() => counter.set(Math.max(counter.min, counter.value - 1))}
                          className="w-10 h-10 rounded-lg bg-white border border-[#CBD5E1] hover:bg-[#F1F5F9] flex items-center justify-center text-[#10243A]"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <span className="min-w-[28px] text-center text-base font-bold font-mono-num text-[#10243A]">
                          {counter.value}
                        </span>
                        <button
                          type="button"
                          aria-label={`Increase ${counter.label}`}
                          onClick={() => counter.set(Math.min(counter.max, counter.value + 1))}
                          className="w-10 h-10 rounded-lg bg-white border border-[#CBD5E1] hover:bg-[#F1F5F9] flex items-center justify-center text-[#10243A]"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-xs sm:text-sm text-[#334155]">
                <input
                  type="checkbox"
                  checked={locationConsent}
                  onChange={(e) => setLocationConsent(e.target.checked)}
                  className="mt-1 w-4 h-4"
                />
                <span>
                  {t(
                    lang,
                    'Share my exact location only with verified District Relief Officers to deliver aid safely.',
                    'সঠিকভাবে ত্রাণ পৌঁছে দিতে আমার ঠিকানা কেবল অনুমোদিত জেলা ত্রাণ কর্মকর্তার সাথে শেয়ার করা হোক।'
                  )}
                </span>
              </label>
            </div>
          )}

          {/* STEP 4: Optional Photo + Easy Visual Summary + Big Green Submit Button */}
          {wizardStep === 4 && (
            <div className="space-y-6">
              {/* Optional Photo Upload */}
              <div className="p-5 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-base font-bold text-[#10243A]">
                      {t(lang, 'Take a Photo (Optional — You can skip this)', 'পরিস্থিতির ছবি দিন (বাধ্যতামূলক নয় — না দিলেও চলবে)')}
                    </p>
                    <p className="text-xs sm:text-sm text-[#475569] mt-0.5">
                      {t(
                        lang,
                        'Show floodwater or house damage if you want. Only the district officer can see it.',
                        'চাইলে ঘরের বা বন্যার পানির ছবি তুলতে পারেন। এটি কেবল জেলা কর্মকর্তা দেখবেন।'
                      )}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <label className="min-h-[48px] inline-flex items-center gap-2 px-4 py-2.5 text-sm font-bold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl cursor-pointer">
                      <Camera className="w-5 h-5" />
                      <span>{t(lang, 'Open Camera', 'ক্যামেরা দিয়ে তুলুন')}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        capture="environment"
                        onChange={handlePhotoSelect}
                        className="hidden"
                      />
                    </label>
                    <label className="min-h-[48px] inline-flex items-center gap-2 px-4 py-2.5 text-sm font-bold text-[#10243A] bg-white hover:bg-[#F1F5F9] border border-[#CBD5E1] rounded-xl cursor-pointer">
                      <Upload className="w-5 h-5 text-[#2563EB]" />
                      <span>{t(lang, 'Pick From Phone', 'ফোন থেকে দিন')}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        multiple
                        onChange={handlePhotoSelect}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                <div className="flex items-start gap-2 text-xs text-[#475569]">
                  <Lock className="w-4 h-4 text-[#16A36A] shrink-0 mt-0.5" />
                  <span>
                    {t(
                      lang,
                      'Your photos are 100% private and never published publicly.',
                      'আপনার ছবি সম্পূর্ণ গোপন থাকবে এবং কখনোই বাইরে প্রকাশ করা হবে না।'
                    )}
                  </span>
                </div>

                {photos.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                    {photos.map((p) => (
                      <div key={p.id} className="border border-[#CBD5E1] rounded-xl overflow-hidden bg-white">
                        <img src={p.dataUrl} alt={p.caption} className="w-full h-28 object-cover" />
                        <div className="p-2 flex items-center justify-between gap-1">
                          <span className="text-[11px] text-[#475569] truncate">{p.caption}</span>
                          <button
                            type="button"
                            aria-label="Remove photo"
                            onClick={() => setPhotos((prev) => prev.filter((x) => x.id !== p.id))}
                            className="p-1.5 text-[#DC2626]"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Plain-Language Final Review Summary */}
              <div className="p-5 rounded-2xl bg-white border-2 border-[#BFDBFE] space-y-3">
                <p className="text-base font-bold text-[#10243A]">
                  {t(lang, 'Quick Check Before Sending', 'পাঠানোর আগে একবার মিলিয়ে নিন')}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-[#334155]">
                  <div>
                    <span className="text-xs text-[#64748B] block">{t(lang, 'Name & Phone', 'নাম ও মোবাইল')}</span>
                    <strong className="text-[#10243A]">
                      {citizenName} · <span className="font-mono-num">{contactNumber}</span>
                    </strong>
                  </div>
                  <div>
                    <span className="text-xs text-[#64748B] block">{t(lang, 'Address', 'ঠিকানা')}</span>
                    <strong className="text-[#10243A]">
                      {unionWardVillage || 'Ward 1'}, {upazila}, {selectedRegionName}
                    </strong>
                  </div>
                  <div>
                    <span className="text-xs text-[#64748B] block">{t(lang, 'Family Members', 'পরিবারের সদস্য')}</span>
                    <strong className="text-[#10243A] font-mono-num">
                      {familySize} ({t(lang, `Children: ${infants}, Elderly: ${elderly}`, `শিশু: ${infants}, প্রবীণ: ${elderly}`)})
                    </strong>
                  </div>
                  <div>
                    <span className="text-xs text-[#64748B] block">{t(lang, 'Requested Supplies', 'যে সাহায্য চেয়েছেন')}</span>
                    <strong className="text-[#2563EB]">
                      {draftItems
                        .map(
                          (it) =>
                            `${lang === 'bn' ? getItemLabelBn(it.itemCode, it.itemName) : it.itemName} (×${it.requestedQty})`
                        )
                        .join(', ')}
                    </strong>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Big Thumb-Friendly Bottom Navigation Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-5 border-t border-[#E2E8F0]">
            {wizardStep > 1 ? (
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setWizardStep((prev) => (prev > 1 ? ((prev - 1) as 1 | 2 | 3 | 4) : 1));
                }}
                className="min-h-[52px] px-5 py-3 text-sm sm:text-base font-bold text-[#10243A] bg-[#F1F5F9] hover:bg-[#E2E8F0] rounded-xl inline-flex items-center gap-2"
              >
                <ArrowLeft className="w-5 h-5" />
                {t(lang, 'Previous Step', 'আগের ধাপ')}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setViewMode('dashboard')}
                className="min-h-[52px] px-5 py-3 text-sm font-semibold text-[#475569] hover:text-[#10243A]"
              >
                {t(lang, 'Cancel', 'ফিরে যান')}
              </button>
            )}

            {wizardStep < 4 ? (
              <button
                type="button"
                onClick={goToNextStep}
                className="min-h-[52px] px-7 py-3 text-sm sm:text-base font-bold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl inline-flex items-center gap-2"
              >
                {t(lang, 'Next Step', 'পরের ধাপে যান')}
                <ArrowRight className="w-5 h-5" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[56px] px-8 py-3.5 text-base font-bold text-white bg-[#16A36A] hover:bg-[#15803D] rounded-xl inline-flex items-center gap-2.5 disabled:opacity-60"
              >
                <Send className="w-5 h-5" />
                {submitting
                  ? t(lang, 'Sending Your Request...', 'আবেদন পাঠানো হচ্ছে...')
                  : t(lang, 'Send Help Request Now', 'এখনই আবেদন পাঠান')}
              </button>
            )}
          </div>
        </form>
      ) : (
        /* ==============================================================
           SIMPLE CITIZEN TRACKING DASHBOARD + PLAIN-LANGUAGE GUIDANCE
           ============================================================== */
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Left Main Column: How It Works + Clear Request Status */}
          <div className="xl:col-span-8 space-y-5">
            {/* Simple 3-Step Visual Explainer ("কীভাবে সাহায্য পাবেন?") */}
            <section className="bg-white border border-[#E2E8F0] rounded-2xl p-5">
              <p className="text-sm font-bold text-[#10243A] mb-3">
                {t(lang, 'How to get help in 3 easy steps', 'মাত্র ৩টি সহজ ধাপে সাহায্য পান')}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  {
                    num: lang === 'bn' ? '১' : '1',
                    title: t(lang, 'Ask for Help', 'সাহায্য চান'),
                    desc: t(lang, 'Tap pictures or speak your need', 'ছবি দেখে বেছে নিন বা মুখে বলুন'),
                    bg: 'bg-[#EFF6FF] text-[#1D4ED8]',
                  },
                  {
                    num: lang === 'bn' ? '২' : '2',
                    title: t(lang, 'Officer Approves', 'অফিসার যাচাই করবেন'),
                    desc: t(lang, 'Local relief office checks & packs aid', 'জেলা অফিস যাচাই করে ত্রাণ পাঠাবে'),
                    bg: 'bg-[#ECFEFF] text-[#0E7490]',
                  },
                  {
                    num: lang === 'bn' ? '৩' : '3',
                    title: t(lang, 'Receive & Confirm', 'হাতে পেয়ে জানান'),
                    desc: t(lang, 'Tap the green button when aid arrives', 'ত্রাণ পেলে সবুজ বোতামে চাপ দিন'),
                    bg: 'bg-[#ECFDF5] text-[#047857]',
                  },
                ].map((s) => (
                  <div key={s.num} className="flex items-start gap-3 p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                    <span className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold shrink-0 ${s.bg}`}>
                      {s.num}
                    </span>
                    <div>
                      <p className="text-sm font-bold text-[#10243A]">{s.title}</p>
                      <p className="text-xs text-[#475569] mt-0.5 leading-snug">{s.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {!session ? (
              <div className="bg-white border border-[#E2E8F0] rounded-2xl p-8 text-center space-y-4">
                <h3 className="text-lg font-bold text-[#10243A]">
                  {t(lang, 'Sign in to check your family’s help requests', 'আপনার পরিবারের আবেদনের অবস্থা দেখতে লগইন করুন')}
                </h3>
                <p className="text-sm text-[#475569] max-w-md mx-auto">
                  {t(
                    lang,
                    'Signing in keeps your mobile number and home address completely private.',
                    'লগইন করলে আপনার মোবাইল নম্বর ও ঠিকানা সম্পূর্ণ নিরাপদ ও গোপন থাকবে।'
                  )}
                </p>
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="min-h-[48px] px-6 py-3 text-base font-bold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl"
                >
                  {t(lang, 'Sign In / Register', 'লগইন / নিবন্ধন করুন')}
                </button>
              </div>
            ) : myRequests.length === 0 ? (
              <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden grid grid-cols-1 sm:grid-cols-12">
                <div className="sm:col-span-5">
                  <DisasterImage
                    src={RELIEF_VISUALS.waterHandover.src}
                    alt={lang === 'bn' ? RELIEF_VISUALS.waterHandover.altBn : RELIEF_VISUALS.waterHandover.altEn}
                    caption={lang === 'bn' ? RELIEF_VISUALS.waterHandover.captionBn : RELIEF_VISUALS.waterHandover.captionEn}
                    hazard="flood"
                    className="w-full h-52 sm:h-full object-cover"
                  />
                </div>
                <div className="sm:col-span-7 p-6 flex flex-col justify-center gap-3.5">
                  <h3 className="text-lg font-bold text-[#10243A]">
                    {t(lang, 'You have not asked for help yet', 'আপনি এখনো কোনো সাহায্যের আবেদন করেননি')}
                  </h3>
                  <p className="text-sm text-[#475569] leading-relaxed">
                    {t(
                      lang,
                      'Need food, clean drinking water, medicine, or safe shelter? Tap the big blue button below to start.',
                      'খাবার, বিশুদ্ধ পানি, ওষুধ বা আশ্রয়ের প্রয়োজন হলে নিচের বড় নীল বোতামে চাপ দিন।'
                    )}
                  </p>
                  <div>
                    <button
                      type="button"
                      onClick={() => {
                        setViewMode('new_request');
                        setWizardStep(1);
                      }}
                      className="min-h-[52px] inline-flex items-center gap-2 px-6 py-3 text-base font-bold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl"
                    >
                      <HandHelping className="w-5 h-5" />
                      {t(lang, 'Ask for Help Now', 'এখনই সাহায্য চান')}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <>
                {/* Request Selector Buttons */}
                {myRequests.length > 1 && (
                  <div className="flex flex-wrap items-center gap-2">
                    {myRequests.map((req) => (
                      <button
                        key={req.id}
                        type="button"
                        onClick={() => setSelectedRequestId(req.id)}
                        className={`min-h-[44px] px-4 py-2 rounded-xl border text-xs sm:text-sm font-bold transition-colors ${
                          activeRequest?.id === req.id
                            ? 'bg-[#10243A] text-white border-[#10243A]'
                            : 'bg-white text-[#334155] border-[#E2E8F0] hover:bg-[#F8FAFC]'
                        }`}
                      >
                        <span className="font-mono-num">{req.id}</span> ·{' '}
                        {lang === 'bn' ? REQUEST_STATUS_META[req.status].bn : REQUEST_STATUS_META[req.status].en}
                      </button>
                    ))}
                  </div>
                )}

                {activeRequest && activeStatusGuide && (
                  <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 sm:p-6 space-y-5">
                    {/* Big Plain-Language Current Status Box + Hear Status Button */}
                    <div className={`p-4 sm:p-5 rounded-2xl border ${activeStatusGuide.toneBg} flex flex-col sm:flex-row sm:items-center justify-between gap-4`}>
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#475569]">
                          <span className="font-mono-num font-bold text-[#10243A]">{activeRequest.id}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {activeRequest.upazila}, {activeRequest.districtName}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {t(lang, `Family of ${activeRequest.familySize}`, `${activeRequest.familySize} জনের পরিবার`)}
                          </span>
                        </div>
                        <h3 className={`text-lg sm:text-xl font-bold ${activeStatusGuide.toneText}`}>
                          {lang === 'bn' ? activeStatusGuide.headlineBn : activeStatusGuide.headlineEn}
                        </h3>
                        <p className="text-sm text-[#334155]">
                          {lang === 'bn' ? activeStatusGuide.nextStepBn : activeStatusGuide.nextStepEn}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          speakText(
                            `status-${activeRequest.id}`,
                            `আপনার আবেদন নম্বর ${activeRequest.id}। বর্তমান অবস্থা: ${activeStatusGuide.headlineBn}। ${activeStatusGuide.nextStepBn}`,
                            `Your request ${activeRequest.id}. Status: ${activeStatusGuide.headlineEn}. ${activeStatusGuide.nextStepEn}`
                          )
                        }
                        className="min-h-[46px] px-4 py-2 rounded-xl bg-white border border-[#CBD5E1] text-xs sm:text-sm font-bold text-[#10243A] hover:bg-[#F8FAFC] inline-flex items-center justify-center gap-2 shrink-0"
                      >
                        {speakingTag === `status-${activeRequest.id}` ? (
                          <VolumeX className="w-4 h-4 text-[#DC2626]" />
                        ) : (
                          <Volume2 className="w-4 h-4 text-[#2563EB]" />
                        )}
                        {t(lang, 'Hear Status', 'অবস্থা শুনুন')}
                      </button>
                    </div>

                    {/* Visual Numbered Progress Tracker */}
                    <div aria-label="Request tracking timeline" className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
                      {CITIZEN_STEPS.map((step, idx) => {
                        const currentIdx = REQUEST_STATUS_META[activeRequest.status].stepIndex;
                        const completed = currentIdx >= idx;
                        const isCurrent = currentIdx === idx;
                        return (
                          <div
                            key={step.key}
                            className={`p-2.5 rounded-xl border text-center space-y-1.5 ${
                              isCurrent
                                ? 'bg-[#EFF6FF] border-[#2563EB]'
                                : completed
                                  ? 'bg-[#F0FDF4] border-[#BBF7D0]'
                                  : 'bg-[#F8FAFC] border-[#E2E8F0]'
                            }`}
                          >
                            <div
                              className={`w-7 h-7 rounded-full mx-auto flex items-center justify-center text-xs font-bold ${
                                activeRequest.status === 'Rejected'
                                  ? 'bg-[#FCA5A5] text-[#991B1B]'
                                  : isCurrent
                                    ? 'bg-[#2563EB] text-white'
                                    : completed
                                      ? 'bg-[#16A36A] text-white'
                                      : 'bg-white text-[#94A3B8] border border-[#CBD5E1]'
                              }`}
                            >
                              {completed && activeRequest.status !== 'Rejected' ? (
                                <Check className="w-4 h-4" />
                              ) : lang === 'bn' ? (
                                step.num
                              ) : (
                                step.numEn
                              )}
                            </div>
                            <p
                              className={`text-xs leading-tight ${
                                isCurrent
                                  ? 'font-bold text-[#1D4ED8]'
                                  : completed
                                    ? 'font-semibold text-[#065F46]'
                                    : 'text-[#64748B]'
                              }`}
                            >
                              {lang === 'bn' ? step.bn : step.en}
                            </p>
                          </div>
                        );
                      })}
                    </div>

                    {/* Huge One-Tap Green Delivery Confirmation Banner */}
                    {distributions
                      .filter(
                        (d) =>
                          d.requestId === activeRequest.id &&
                          (d.status === 'Delivered' || d.status === 'Partially Delivered') &&
                          !d.beneficiaryConfirmation?.confirmed
                      )
                      .map((dist) => (
                        <div
                          key={dist.id}
                          className="p-5 rounded-2xl bg-[#ECFDF5] border-2 border-[#16A36A] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                        >
                          <div>
                            <p className="text-base font-bold text-[#065F46]">
                              {t(lang, 'Did your family receive the relief?', 'আপনার পরিবার কি ত্রাণ হাতে পেয়েছে?')}
                            </p>
                            <p className="text-xs sm:text-sm text-[#047857] mt-0.5">
                              {dist.assignedResponderName} · {dist.proofOfDelivery?.handoverNotes}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={confirmingDistId === dist.id}
                            onClick={() => handleConfirmReceipt(dist.id)}
                            className="min-h-[52px] inline-flex items-center justify-center gap-2 px-5 py-3 text-sm sm:text-base font-bold text-white bg-[#16A36A] hover:bg-[#15803D] rounded-xl whitespace-nowrap"
                          >
                            <CheckCircle2 className="w-5 h-5" />
                            {confirmingDistId === dist.id
                              ? t(lang, 'Saving...', 'সংরক্ষণ হচ্ছে...')
                              : t(lang, 'Yes, I Received Help', 'হ্যাঁ, আমি ত্রাণ পেয়েছি')}
                          </button>
                        </div>
                      ))}

                    {/* Easy Visual Supply Cards (Instead of dense spreadsheet) */}
                    <div className="space-y-2.5">
                      <p className="text-sm font-bold text-[#10243A]">
                        {t(lang, 'Your Requested Relief Items', 'আপনার চাওয়া ত্রাণ সামগ্রী')}
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {activeRequest.items.map((item) => {
                          const target = item.approvedQty > 0 ? item.approvedQty : item.requestedQty;
                          const pct = target > 0 ? Math.min(100, Math.round((item.deliveredQty / target) * 100)) : 0;
                          return (
                            <div
                              key={item.id}
                              className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <p className="text-sm font-bold text-[#10243A]">
                                  {lang === 'bn' ? getItemLabelBn(item.itemCode, item.itemName) : item.itemName}
                                </p>
                                <span className="text-xs text-[#64748B] shrink-0">{item.unit}</span>
                              </div>
                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                                <span className="text-[#475569]">
                                  {t(lang, 'Asked:', 'চেয়েছেন:')}{' '}
                                  <strong className="font-mono-num text-[#10243A]">{item.requestedQty}</strong>
                                </span>
                                <span className="text-[#1D4ED8]">
                                  {t(lang, 'Approved:', 'মঞ্জুর:')}{' '}
                                  <strong className="font-mono-num">{item.approvedQty || '—'}</strong>
                                </span>
                                <span className="text-[#047857]">
                                  {t(lang, 'Received:', 'পেয়েছেন:')}{' '}
                                  <strong className="font-mono-num">{item.deliveredQty}</strong>
                                </span>
                              </div>
                              <div className="h-2 rounded-full bg-[#E2E8F0] overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-[#16A36A] transition-all"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Easy Update Note Box for Citizens */}
                    {session.role === 'citizen' &&
                      activeRequest.status !== 'Closed' &&
                      activeRequest.status !== 'Rejected' && (
                        <div className="pt-4 border-t border-[#E2E8F0] space-y-2">
                          <label htmlFor="citizen-update-note" className="text-sm font-bold text-[#10243A]">
                            {t(
                              lang,
                              'Did your situation change? Send a message to the officer',
                              'পরিস্থিতি বদলেছে? কর্মকর্তাকে নতুন খবর পাঠান'
                            )}
                          </label>
                          <div className="flex flex-col sm:flex-row gap-2.5">
                            <input
                              id="citizen-update-note"
                              type="text"
                              value={updateNoteText}
                              onChange={(e) => setUpdateNoteText(e.target.value)}
                              placeholder={t(
                                lang,
                                'e.g. Water rose higher; we moved to the school shelter.',
                                'যেমন: পানি আরও বেড়েছে, আমরা এখন স্কুল আশ্রয়কেন্দ্রে আছি।'
                              )}
                              className="flex-1 min-h-[48px] px-4 py-2.5 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl"
                            />
                            <button
                              type="button"
                              disabled={updatingId === activeRequest.id || updateNoteText.trim().length < 5}
                              onClick={() => handleCitizenUpdate(activeRequest.id)}
                              className="min-h-[48px] px-5 py-2.5 text-sm font-bold text-white bg-[#10243A] hover:bg-[#1E3A5F] rounded-xl disabled:opacity-50 whitespace-nowrap"
                            >
                              {t(lang, 'Send Update', 'খবর পাঠান')}
                            </button>
                          </div>
                        </div>
                      )}

                    {/* Latest Updates */}
                    {activeRequest.verificationHistory.length > 0 && (
                      <div className="pt-4 border-t border-[#E2E8F0] space-y-2">
                        <p className="text-sm font-bold text-[#10243A]">
                          {t(lang, 'Latest Updates', 'সর্বশেষ অগ্রগতি')}
                        </p>
                        <div className="divide-y divide-[#F1F5F9]">
                          {activeRequest.verificationHistory.slice(0, 4).map((h) => (
                            <div key={h.id} className="text-xs sm:text-sm flex items-start justify-between gap-3 py-2">
                              <div>
                                <span className="font-bold text-[#10243A]">
                                  {lang === 'bn' ? REQUEST_STATUS_META[h.newStatus].bn : REQUEST_STATUS_META[h.newStatus].en}
                                </span>
                                <span className="text-[#475569]"> — {h.reason}</span>
                              </div>
                              <span className="text-xs font-mono-num text-[#64748B] whitespace-nowrap">
                                {new Date(h.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Right Column: Emergency One-Tap Phone Numbers + Notifications + Free Aid Guarantee */}
          <div className="xl:col-span-4 space-y-5">
            {/* Big Clear Emergency Call Card */}
            <div className="bg-white border-2 border-[#FECACA] rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-[#DC2626] flex items-center justify-center shrink-0">
                  <PhoneCall className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#991B1B]">
                    {t(lang, 'Need Immediate Phone Help?', 'জরুরি ফোনে সাহায্য চান?')}
                  </h3>
                  <p className="text-xs text-[#7F1D1D]">
                    {t(lang, 'Tap a number to call for free', 'ফ্রি কল করতে নম্বরে চাপ দিন')}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-2">
                {[
                  { num: '999', label: t(lang, 'National Emergency (Rescue / Police)', 'জাতীয় জরুরি সেবা (উদ্ধার / পুলিশ)') },
                  { num: '1090', label: t(lang, 'Disaster & Weather Helpline', 'দুর্যোগ ও আবহাওয়া তথ্য (ফ্রি)') },
                  { num: '16163', label: t(lang, 'Fire Service & Civil Defence', 'ফায়ার সার্ভিস ও সিভিল ডিফেন্স') },
                ].map((line) => (
                  <a
                    key={line.num}
                    href={`tel:${line.num}`}
                    className="min-h-[48px] px-4 py-2.5 rounded-xl bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FECACA] flex items-center justify-between gap-2 transition-colors"
                  >
                    <span className="text-xs sm:text-sm font-semibold text-[#7F1D1D]">{line.label}</span>
                    <span className="text-base font-bold font-mono-num text-[#DC2626] shrink-0">{line.num}</span>
                  </a>
                ))}
              </div>
            </div>

            {/* My Notifications */}
            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-3">
              <h3 className="text-base font-bold text-[#10243A]">
                {t(lang, 'Messages for You', 'আপনার জন্য বার্তা')}
              </h3>
              {notifications.length === 0 ? (
                <p className="text-sm text-[#64748B]">
                  {t(lang, 'No new messages right now.', 'এখন কোনো নতুন বার্তা নেই।')}
                </p>
              ) : (
                <div className="divide-y divide-[#F1F5F9]">
                  {notifications.slice(0, 5).map((n) => (
                    <div key={n.id} className="py-3 space-y-0.5">
                      <p className="text-sm font-bold text-[#10243A]">
                        {lang === 'bn' ? n.titleBn : n.titleEn}
                      </p>
                      <p className="text-xs text-[#475569] leading-relaxed">
                        {lang === 'bn' ? n.bodyBn : n.bodyEn}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Reassuring Free & Dignified Help Card */}
            <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden">
              <DisasterImage
                src={RELIEF_VISUALS.medicalElderly.src}
                alt={lang === 'bn' ? RELIEF_VISUALS.medicalElderly.altBn : RELIEF_VISUALS.medicalElderly.altEn}
                caption={lang === 'bn' ? RELIEF_VISUALS.medicalElderly.captionBn : RELIEF_VISUALS.medicalElderly.captionEn}
                hazard="flood"
                className="w-full h-40 object-cover"
              />
              <div className="p-5 space-y-2">
                <h4 className="text-base font-bold text-[#10243A]">
                  {t(lang, 'All Help is 100% Free', 'সকল ত্রাণ ও সহায়তা সম্পূর্ণ বিনামূল্যে')}
                </h4>
                <p className="text-sm text-[#475569] leading-relaxed">
                  {t(
                    lang,
                    'Never pay anyone for relief food, water, or medicine. You do not need to upload a personal photo to receive help.',
                    'ত্রাণ পাওয়ার জন্য কাউকে কোনো টাকা দেবেন না। খাবার, পানি বা ওষুধ পাওয়ার জন্য ছবি দেওয়া বাধ্যতামূলক নয়।'
                  )}
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('help-safety')}
                  className="min-h-[44px] w-full mt-1 inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-bold text-[#10243A] bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#E2E8F0] rounded-xl"
                >
                  <BookOpen className="w-4 h-4 text-[#16A36A]" />
                  {t(lang, 'Read Safety Guide', 'নিরাপত্তা নির্দেশিকা দেখুন')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
