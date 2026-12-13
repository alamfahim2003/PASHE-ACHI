import type { AssistanceCategoryId, ReliefRequestStatus, ReliefUrgency } from '../types/relief';

export const RELIEF_VISUALS = {
  citizenRequest: {
    src: '/src/assets/images/relief_citizen_smartphone_1797105778994.jpg',
    altEn: 'A rural Bangladeshi family on elevated ground using a smartphone to request flood relief assistance',
    altBn: 'বন্যাকবলিত এলাকায় উঁচু স্থানে দাঁড়িয়ে স্মার্টফোনে ত্রাণ সহায়তার অনুরোধ করছেন এক দম্পতি',
    captionEn: 'Illustrative visual · Citizen Assistance Request',
    captionBn: 'দৃষ্টান্তমূলক চিত্র · নাগরিক সহায়তা আবেদন',
  },
  warehousePacking: {
    src: '/src/assets/images/relief_warehouse_packing_1797105777595.jpg',
    altEn: 'Humanitarian volunteers packing rice, dry food packages, and bottled water inside a Bangladesh district relief warehouse',
    altBn: 'জেলা ত্রাণ গুদামে চাল, শুকনো খাবার ও বিশুদ্ধ পানির প্যাকেট প্রস্তুত করছেন স্বেচ্ছাসেবকরা',
    captionEn: 'Illustrative visual · District Warehouse & Supply Preparation',
    captionBn: 'দৃষ্টান্তমূলক চিত্র · জেলা গুদাম ও ত্রাণ প্রস্তুতি',
  },
  districtCoordination: {
    src: '/src/assets/images/relief_district_coordination_1797105777365.jpg',
    altEn: 'District relief officers reviewing a flood map and coordination dashboard inside a civic operations room',
    altBn: 'জেলা ত্রাণ কর্মকর্তারা মানচিত্র ও ড্যাশবোর্ডে সহায়তা বিতরণ সমন্বয় করছেন',
    captionEn: 'Illustrative visual · District Relief Coordination Center',
    captionBn: 'দৃষ্টান্তমূলক চিত্র · জেলা ত্রাণ সমন্বয় কেন্দ্র',
  },
  supplyDelivery: {
    src: '/src/assets/images/relief_supply_delivery_1797105779252.jpg',
    altEn: 'Relief truck and local volunteers transferring emergency food and water supplies onto a wooden boat along a rural embankment',
    altBn: 'ত্রাণবাহী ট্রাক থেকে নৌকায় করে দুর্গত এলাকায় খাবার ও বিশুদ্ধ পানি পৌঁছে দেওয়া হচ্ছে',
    captionEn: 'Illustrative visual · Last-Mile Relief Transport & Dispatch',
    captionBn: 'দৃষ্টান্তমূলক চিত্র · ত্রাণ পরিবহন ও বিতরণ যাত্রা',
  },
  waterHandover: {
    src: '/src/assets/images/relief_water_handover_1797105780404.jpg',
    altEn: 'Volunteer respectfully handing sealed drinking water jerrycans and a food parcel to a Bangladeshi family at a community center',
    altBn: 'কমিউনিটি বিতরণ কেন্দ্রে পরিবারের হাতে নিরাপদ পানির পাত্র ও খাদ্য প্যাকেট তুলে দেওয়া হচ্ছে',
    captionEn: 'Illustrative visual · Dignified Community Handover',
    captionBn: 'দৃষ্টান্তমূলক চিত্র · নিরাপদ ও সম্মানজনক ত্রাণ হস্তান্তর',
  },
  medicalElderly: {
    src: '/src/assets/images/relief_medical_elderly_1797105780205.jpg',
    altEn: 'Community health worker checking blood pressure and providing essential medicines to an elderly resident at a shelter clinic',
    altBn: 'আশ্রয়কেন্দ্রে প্রবীণ নাগরিকের স্বাস্থ্য পরীক্ষা ও জরুরি ওষুধ সরবরাহ করছেন স্বাস্থ্যকর্মী',
    captionEn: 'Illustrative visual · Medical & Vulnerable Family Support',
    captionBn: 'দৃষ্টান্তমূলক চিত্র · চিকিৎসা ও প্রবীণ সহায়তা',
  },
} as const;

export interface CatalogItemDef {
  itemCode: string;
  category: AssistanceCategoryId;
  nameEn: string;
  nameBn: string;
  defaultUnit: string;
  unitBn: string;
  defaultQty: number;
}

export const ASSISTANCE_CATEGORIES: Array<{
  id: AssistanceCategoryId;
  labelEn: string;
  labelBn: string;
  items: CatalogItemDef[];
}> = [
  {
    id: 'food_nutrition',
    labelEn: 'Food & Nutrition',
    labelBn: 'খাদ্য ও পুষ্টি',
    items: [
      { itemCode: 'food_package', category: 'food_nutrition', nameEn: 'Emergency Food Package', nameBn: 'জরুরি খাদ্য প্যাকেট', defaultUnit: 'packages', unitBn: 'প্যাকেট', defaultQty: 2 },
      { itemCode: 'rice', category: 'food_nutrition', nameEn: 'Rice', nameBn: 'চাল', defaultUnit: 'kg', unitBn: 'কেজি', defaultQty: 10 },
      { itemCode: 'dry_food', category: 'food_nutrition', nameEn: 'Dry Food (Chira / Gur / Biscuits)', nameBn: 'শুকনো খাবার (চিড়া/গুড়/বিস্কুট)', defaultUnit: 'packs', unitBn: 'প্যাক', defaultQty: 4 },
      { itemCode: 'baby_food', category: 'food_nutrition', nameEn: 'Baby Food & Formula', nameBn: 'শিশু খাদ্য', defaultUnit: 'tins', unitBn: 'টিন', defaultQty: 2 },
      { itemCode: 'cooked_meals', category: 'food_nutrition', nameEn: 'Cooked Meals', nameBn: 'রান্না করা খাবার', defaultUnit: 'meals', unitBn: 'প্যাকেট', defaultQty: 5 },
    ],
  },
  {
    id: 'drinking_water',
    labelEn: 'Drinking Water',
    labelBn: 'বিশুদ্ধ পানীয় জল',
    items: [
      { itemCode: 'safe_drinking_water', category: 'drinking_water', nameEn: 'Safe Drinking Water', nameBn: 'বিশুদ্ধ পানীয় জল', defaultUnit: 'bottles (5L)', unitBn: 'বোতল (৫ লি.)', defaultQty: 6 },
      { itemCode: 'water_purification_tabs', category: 'drinking_water', nameEn: 'Water Purification Tablets', nameBn: 'পানি বিশুদ্ধকরণ ট্যাবলেট', defaultUnit: 'strips', unitBn: 'পাতা', defaultQty: 4 },
      { itemCode: 'water_filter', category: 'drinking_water', nameEn: 'Household Water Filter', nameBn: 'পানি ফিল্টার', defaultUnit: 'units', unitBn: 'টি', defaultQty: 1 },
      { itemCode: 'water_containers', category: 'drinking_water', nameEn: 'Sealed Water Jerrycans', nameBn: 'পানির জারিকেন', defaultUnit: 'cans', unitBn: 'টি', defaultQty: 2 },
    ],
  },
  {
    id: 'medical',
    labelEn: 'Medical Assistance',
    labelBn: 'চিকিৎসা সহায়তা',
    items: [
      { itemCode: 'essential_medicines', category: 'medical', nameEn: 'Essential Medicines & ORS Kit', nameBn: 'জরুরি ওষুধ ও খাবার স্যালাইন', defaultUnit: 'kits', unitBn: 'কিট', defaultQty: 2 },
      { itemCode: 'first_aid', category: 'medical', nameEn: 'First Aid Kit', nameBn: 'প্রাথমিক চিকিৎসা বক্স', defaultUnit: 'kits', unitBn: 'কিট', defaultQty: 1 },
      { itemCode: 'medical_supplies', category: 'medical', nameEn: 'Antiseptic & Bandage Supplies', nameBn: 'অ্যান্টিসেপটিক ও ব্যান্ডেজ', defaultUnit: 'packs', unitBn: 'প্যাক', defaultQty: 2 },
      { itemCode: 'emergency_medical_support', category: 'medical', nameEn: 'Emergency Paramedic / Doctor Visit', nameBn: 'জরুরি চিকিৎসক সহায়তা', defaultUnit: 'visits', unitBn: 'বার', defaultQty: 1 },
    ],
  },
  {
    id: 'shelter_clothing',
    labelEn: 'Shelter & Clothing',
    labelBn: 'আশ্রয় ও বস্ত্র',
    items: [
      { itemCode: 'tarpaulin', category: 'shelter_clothing', nameEn: 'Waterproof Tarpaulin Sheet', nameBn: 'ত্রিপল / তাবু', defaultUnit: 'sheets', unitBn: 'টি', defaultQty: 2 },
      { itemCode: 'temporary_shelter', category: 'shelter_clothing', nameEn: 'Temporary Shelter Placement', nameBn: 'অস্থায়ী আশ্রয় ব্যবস্থা', defaultUnit: 'family spaces', unitBn: 'পরিবার স্থান', defaultQty: 1 },
      { itemCode: 'blankets', category: 'shelter_clothing', nameEn: 'Blankets & Sleeping Mats', nameBn: 'কম্বল ও মাদুর', defaultUnit: 'sets', unitBn: 'সেট', defaultQty: 3 },
      { itemCode: 'clothing', category: 'shelter_clothing', nameEn: 'Dry Clothing Pack', nameBn: 'শুকনো কাপড়ের সেট', defaultUnit: 'packs', unitBn: 'সেট', defaultQty: 2 },
    ],
  },
  {
    id: 'rescue_emergency',
    labelEn: 'Rescue & Emergency',
    labelBn: 'উদ্ধার ও জরুরি সেবা',
    items: [
      { itemCode: 'boat_rescue', category: 'rescue_emergency', nameEn: 'Boat Rescue / Water Evacuation', nameBn: 'নৌকা দিয়ে উদ্ধার', defaultUnit: 'trips', unitBn: 'ট্রিপ', defaultQty: 1 },
      { itemCode: 'emergency_evacuation', category: 'rescue_emergency', nameEn: 'Emergency Family Evacuation', nameBn: 'জরুরি নিরাপদ স্থানান্তর', defaultUnit: 'trips', unitBn: 'ট্রিপ', defaultQty: 1 },
      { itemCode: 'transport_support', category: 'rescue_emergency', nameEn: 'Medical / Shelter Transport', nameBn: 'পরিবহন সহায়তা', defaultUnit: 'trips', unitBn: 'ট্রিপ', defaultQty: 1 },
      { itemCode: 'missing_person', category: 'rescue_emergency', nameEn: 'Missing-Person Tracing Support', nameBn: 'নিখোঁজ ব্যক্তি অনুসন্ধান', defaultUnit: 'cases', unitBn: 'কেস', defaultQty: 1 },
    ],
  },
  {
    id: 'family_special',
    labelEn: 'Family & Special Needs',
    labelBn: 'পরিবার ও বিশেষ চাহিদা',
    items: [
      { itemCode: 'baby_supplies', category: 'family_special', nameEn: 'Baby Care & Diaper Kit', nameBn: 'শিশু যত্ন সামগ্রী', defaultUnit: 'kits', unitBn: 'কিট', defaultQty: 1 },
      { itemCode: 'elderly_assistance', category: 'family_special', nameEn: 'Elderly Care & Mobility Support', nameBn: 'প্রবীণ সহায়তা', defaultUnit: 'kits', unitBn: 'কিট', defaultQty: 1 },
      { itemCode: 'disability_support', category: 'family_special', nameEn: 'Disability-Specific Assistance', nameBn: 'প্রতিবন্ধী ব্যক্তি সহায়তা', defaultUnit: 'kits', unitBn: 'কিট', defaultQty: 1 },
      { itemCode: 'sanitary_supplies', category: 'family_special', nameEn: 'Women Dignity & Sanitary Kit', nameBn: 'নারী স্বাস্থ্য ও স্যানিটারি কিট', defaultUnit: 'kits', unitBn: 'কিট', defaultQty: 2 },
    ],
  },
];

export const ALL_CATALOG_ITEMS: CatalogItemDef[] = ASSISTANCE_CATEGORIES.flatMap((c) => c.items);

export const DISTRICT_UPAZILAS: Record<string, string[]> = {
  sunamganj: ['Sunamganj Sadar', 'Tahirpur', 'Bishwambharpur', 'Chhatak', 'Derai', 'Dowarabazar'],
  sylhet: ['Sylhet Sadar', 'Companiganj', 'Gowainghat', 'Kanaighat', 'Jaintiapur', 'Fenchuganj'],
  kurigram: ['Kurigram Sadar', 'Chilmari', 'Ulipur', 'Rowmari', 'Nageshwari'],
  coxsbazar: ["Cox's Bazar Sadar", 'Teknaf', 'Ukhiya', 'Maheshkhali', 'Kutubdia'],
  bandarban: ['Bandarban Sadar', 'Lama', 'Thanchi', 'Ruma', 'Naikhongchhari'],
  chattogram: ['Chattogram Metro', 'Sitakunda', 'Sandwip', 'Banshkhali', 'Mirsharai'],
  khulna: ['Khulna Sadar', 'Koyra', 'Dacope', 'Paikgachha', 'Batiaghata'],
  dhaka: ['Mirpur', 'Old Dhaka (Lalbagh)', 'Demra', 'Savar', 'Keraniganj'],
};

export const URGENCY_META: Record<
  ReliefUrgency,
  { en: string; bn: string; descEn: string; descBn: string; textClass: string; dotClass: string }
> = {
  CRITICAL: {
    en: 'Critical',
    bn: 'অতি জরুরি',
    descEn: 'Immediate threat to life or essential survival needs.',
    descBn: 'জীবনের তাৎক্ষণিক ঝুঁকি বা বেঁচে থাকার জরুরি প্রয়োজন।',
    textClass: 'text-[#B91C1C]',
    dotClass: 'bg-[#DC2626]',
  },
  HIGH: {
    en: 'High',
    bn: 'উচ্চ অগ্রাধিকার',
    descEn: 'Urgent need for food, drinking water, shelter, or medicine.',
    descBn: 'খাদ্য, নিরাপদ পানি, আশ্রয় বা ওষুধের জরুরি প্রয়োজন।',
    textClass: 'text-[#C2410C]',
    dotClass: 'bg-[#EA580C]',
  },
  MODERATE: {
    en: 'Moderate',
    bn: 'মাঝারি',
    descEn: 'Important assistance needed soon.',
    descBn: 'অল্প সময়ের মধ্যে প্রয়োজনীয় সহায়তা।',
    textClass: 'text-[#B45309]',
    dotClass: 'bg-[#D97706]',
  },
  LOW: {
    en: 'Low',
    bn: 'সাধারণ',
    descEn: 'Non-immediate recovery or supplementary support.',
    descBn: 'তাৎক্ষণিক নয় এমন সহায়তা বা পুনর্বাসন চাহিদা।',
    textClass: 'text-[#15803D]',
    dotClass: 'bg-[#16A36A]',
  },
};

export const REQUEST_STATUS_META: Record<
  ReliefRequestStatus,
  { en: string; bn: string; stepIndex: number; tone: string }
> = {
  Submitted: { en: 'Submitted', bn: 'জমা হয়েছে', stepIndex: 0, tone: 'text-[#475569]' },
  'Under Review': { en: 'Under Review', bn: 'পর্যালোচনাধীন', stepIndex: 1, tone: 'text-[#1D4ED8]' },
  'Additional Information Required': { en: 'More Info Needed', bn: 'অতিরিক্ত তথ্য প্রয়োজন', stepIndex: 1, tone: 'text-[#B45309]' },
  Verified: { en: 'Verified', bn: 'যাচাইকৃত', stepIndex: 2, tone: 'text-[#0369A1]' },
  Approved: { en: 'Approved', bn: 'অনুমোদিত', stepIndex: 3, tone: 'text-[#15803D]' },
  Rejected: { en: 'Rejected', bn: 'প্রত্যাখ্যাত', stepIndex: -1, tone: 'text-[#B91C1C]' },
  'Resource Allocated': { en: 'Resource Allocated', bn: 'সম্পদ বরাদ্দ হয়েছে', stepIndex: 3, tone: 'text-[#1D4ED8]' },
  'Distribution Assigned': { en: 'Distribution Assigned', bn: 'বিতরণ দল নির্ধারিত', stepIndex: 4, tone: 'text-[#1D4ED8]' },
  'Out for Delivery': { en: 'Out for Delivery', bn: 'পথে রয়েছে', stepIndex: 4, tone: 'text-[#C2410C]' },
  Delivered: { en: 'Delivered', bn: 'পৌঁছে দেওয়া হয়েছে', stepIndex: 5, tone: 'text-[#15803D]' },
  'Beneficiary Confirmed': { en: 'Receipt Confirmed', bn: 'নাগরিক নিশ্চিত করেছেন', stepIndex: 5, tone: 'text-[#15803D]' },
  Closed: { en: 'Closed', bn: 'সম্পন্ন', stepIndex: 5, tone: 'text-[#334155]' },
};
