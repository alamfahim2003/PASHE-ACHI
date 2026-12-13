import type { HazardId } from '../types/disaster';
import type {
  AIAnalysisSuggestion,
  AllocatedItemLine,
  AllocationRecommendation,
  AssistanceCategoryId,
  AssistanceRequest,
  AssistanceRequestItem,
  DeliveryProof,
  DeliveryStatus,
  DistrictAnalyticsRow,
  DistributionRecord,
  FulfillmentState,
  PortalRole,
  ReliefAnalyticsSummary,
  ReliefAuditLog,
  ReliefRequestStatus,
  ReliefSystemState,
  ReliefUrgency,
  ReliefUserSession,
  ResourceAllocation,
  ResourceInventoryItem,
  SupplyDemandRow,
} from '../types/relief';

// --- 1. Role-Based Access Control & District Isolation ---

export function canVerifyRequests(role: PortalRole): boolean {
  return role === 'district_officer' || role === 'super_admin';
}

export function canAllocateResources(role: PortalRole): boolean {
  return role === 'district_officer' || role === 'super_admin';
}

export function canManageDistributions(role: PortalRole): boolean {
  return role === 'district_officer' || role === 'super_admin' || role === 'ngo';
}

export function canOfficerAccessDistrict(user: ReliefUserSession, districtId: string): boolean {
  if (user.role === 'super_admin') return true;
  if (user.role === 'district_officer') {
    return user.assignedDistrictIds.includes(districtId);
  }
  return false;
}

/**
 * Privacy & Data Minimization Projection:
 * - Citizens see only their own full private requests.
 * - District Officers see full details strictly for their assigned districts.
 * - Super Admins see nationwide requests for audit/monitoring.
 * - NGOs NEVER receive private citizen phone numbers, private household photos, or exact GPS pins.
 */
export function projectRequestsForUser(
  requests: AssistanceRequest[],
  user: ReliefUserSession,
  assignedRequestIdsForNgo: Set<string> = new Set()
): AssistanceRequest[] {
  if (user.role === 'super_admin') {
    return requests;
  }

  if (user.role === 'citizen') {
    return requests.filter((r) => r.citizenUserId === user.id);
  }

  if (user.role === 'district_officer') {
    return requests.filter((r) => user.assignedDistrictIds.includes(r.districtId));
  }

  // NGO role: strict data minimization — only requests tied to their approved assignments,
  // with phone numbers, private household photos, and exact coordinates redacted.
  return requests
    .filter((r) => assignedRequestIdsForNgo.has(r.id))
    .map((r) => ({
      ...r,
      citizenName: `Beneficiary Household (${r.id})`,
      contactNumber: 'Redacted (District Officer managed)',
      photos: [],
      lat: Math.round(r.lat * 100) / 100, // generalized to ~1km grid
      lng: Math.round(r.lng * 100) / 100,
      exactLocationRedacted: true,
      description: r.aiSuggestion.summaryEn,
    }));
}

// --- 2. Bilingual AI-Assisted Needs Classification & Duplicate Detection ---

const BENGALI_NUMBERS: Record<string, number> = {
  'একজন': 1, '১': 1, 'দুইজন': 2, '২': 2, 'তিনজন': 3, '৩': 3, 'চারজন': 4, '৪': 4,
  'পাঁচজন': 5, '৫': 5, 'ছয়জন': 6, '৬': 6, 'সাতজন': 7, '৭': 7, 'আটজন': 8, '৮': 8,
  'নয়জন': 9, '৯': 9, 'দশজন': 10, '১০': 10,
};

export function extractFamilySizeFromText(text: string): number | null {
  for (const [token, val] of Object.entries(BENGALI_NUMBERS)) {
    if (text.includes(token)) return val;
  }
  const enWordMap: Record<string, number> = {
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  };
  const lower = text.toLowerCase();
  const digitMatch = lower.match(/(?:family\s+of|members?|people|persons?)\s*[:\-]?\s*(\d{1,2})|(\d{1,2})\s*(?:family\s+members|people|persons|members)/);
  if (digitMatch) {
    const n = Number(digitMatch[1] || digitMatch[2]);
    if (n >= 1 && n <= 30) return n;
  }
  for (const [w, val] of Object.entries(enWordMap)) {
    if (lower.includes(`family of ${w}`) || lower.includes(`${w} people`) || lower.includes(`${w} members`)) {
      return val;
    }
  }
  return null;
}

export function detectPotentialDuplicates(
  candidate: {
    id?: string;
    contactNumber: string;
    districtId: string;
    upazila: string;
    unionWardVillage: string;
    items: Array<{ itemCode: string }>;
  },
  existingRequests: AssistanceRequest[]
): string[] {
  const normalizedPhone = candidate.contactNumber.replace(/\D/g, '');
  const candidateVillage = candidate.unionWardVillage.trim().toLowerCase();
  const candidateCodes = new Set(candidate.items.map((i) => i.itemCode));

  const matches: string[] = [];
  for (const req of existingRequests) {
    if (candidate.id && req.id === candidate.id) continue;
    if (req.status === 'Rejected' || req.status === 'Closed') continue;

    const reqPhone = req.contactNumber.replace(/\D/g, '');
    const samePhone = normalizedPhone.length >= 8 && normalizedPhone === reqPhone;
    const sameArea =
      req.districtId === candidate.districtId &&
      req.upazila.toLowerCase() === candidate.upazila.toLowerCase() &&
      candidateVillage.length > 2 &&
      req.unionWardVillage.trim().toLowerCase() === candidateVillage;

    const sharedItemCount = req.items.filter((i) => candidateCodes.has(i.itemCode)).length;
    if (samePhone || (sameArea && sharedItemCount >= 2)) {
      matches.push(req.id);
    }
  }
  return matches;
}

export function analyzeReliefRequestDeterministic(
  input: {
    description: string;
    hazard?: HazardId;
    familySize?: number;
    items?: Array<{ category: AssistanceCategoryId; itemCode: string }>;
    contactNumber?: string;
    districtId?: string;
    upazila?: string;
    unionWardVillage?: string;
    photosCount?: number;
  },
  existingRequests: AssistanceRequest[] = []
): AIAnalysisSuggestion {
  const text = input.description.trim();
  const lower = text.toLowerCase();

  // Hazard detection
  let detectedHazard: HazardId = input.hazard || 'flood';
  if (/ঘূর্ণিঝড়|জলোচ্ছ্বাস|সাইক্লোন|cyclone|storm surge/.test(lower)) detectedHazard = 'cyclone';
  else if (/ভূমিকম্প|কম্পন|earthquake|tremor|collapse/.test(lower)) detectedHazard = 'earthquake';
  else if (/ভূমিধস|পাহাড়|ধস|landslide|mudslide|hill slope/.test(lower)) detectedHazard = 'landslide';
  else if (/আগুন|অগ্নিকাণ্ড|ধোঁয়া|fire|blaze|smoke|burn/.test(lower)) detectedHazard = 'fire';
  else if (/বন্যা|পানি ঢুকেছে|হাওর|প্লাবিত|ডুবে|flood|inundat|water/.test(lower)) detectedHazard = 'flood';

  // Needs categories
  const catSet = new Set<AssistanceCategoryId>((input.items || []).map((i) => i.category));
  if (/খাবার|চাল|খাদ্য|শুকনো|food|rice|meal|hungry|ration/.test(lower)) catSet.add('food_nutrition');
  if (/পানি|বিশুদ্ধ পানি|পানীয়|water|drink|purif|tube.?well/.test(lower)) catSet.add('drinking_water');
  if (/ওষুধ|চিকিৎসা|ডাক্তার|অসুস্থ|জ্বর|ডায়রিয়া|medicine|medical|doctor|injury|ors|fever/.test(lower)) catSet.add('medical');
  if (/আশ্রয়|ত্রিপল|কম্বল|কাপড়|ঘর ভেঙে|shelter|tarpaulin|blanket|cloth|roof/.test(lower)) catSet.add('shelter_clothing');
  if (/উদ্ধার|নৌকা|আটকা|ডুবে যাচ্ছে|rescue|boat|trapped|evacuat|stranded/.test(lower)) catSet.add('rescue_emergency');
  if (/শিশু|বাচ্চা|বৃদ্ধ|প্রবীণ|গর্ভবতী|প্রতিবন্ধী|baby|infant|elderly|pregnant|disab|sanitary/.test(lower)) catSet.add('family_special');
  if (catSet.size === 0) catSet.add('food_nutrition');

  const detectedCategories = Array.from(catSet);
  const extractedFamilySize = extractFamilySizeFromText(text) ?? (input.familySize && input.familySize > 0 ? input.familySize : null);

  // Urgency suggestion
  let suggestedUrgency: ReliefUrgency = 'MODERATE';
  if (/আটকা|ডুবে যাচ্ছে|জীবন|গুরুতর|অচেতন|উদ্ধার|trapped|stranded|critical|life|emergency rescue|boat rescue|bleeding/.test(lower) || detectedCategories.includes('rescue_emergency')) {
    suggestedUrgency = 'CRITICAL';
  } else if (/খুব প্রয়োজন|জরুরি|খাবার.*পানি|ওষুধ|শিশু|বৃদ্ধ|urgent|medicine|food|drinking water|flooded|পানি ঢুকেছে/.test(lower) || detectedCategories.includes('medical') || (detectedCategories.includes('food_nutrition') && detectedCategories.includes('drinking_water'))) {
    suggestedUrgency = 'HIGH';
  } else if (text.length < 20) {
    suggestedUrgency = 'LOW';
  }

  // Missing info flags
  const missingInformation: string[] = [];
  if (!input.unionWardVillage || input.unionWardVillage.trim().length < 2) {
    missingInformation.push('Specific Union / Ward / Village landmark missing');
  }
  if (!input.contactNumber || input.contactNumber.replace(/\D/g, '').length < 10) {
    missingInformation.push('Valid 11-digit Bangladesh mobile contact number missing');
  }
  if (!extractedFamilySize) {
    missingInformation.push('Affected household headcount not explicitly stated');
  }
  if (!input.photosCount || input.photosCount === 0) {
    missingInformation.push('Optional site photo not attached (not mandatory for aid eligibility)');
  }

  const potentialDuplicateIds =
    input.contactNumber && input.districtId
      ? detectPotentialDuplicates(
          {
            contactNumber: input.contactNumber,
            districtId: input.districtId,
            upazila: input.upazila || '',
            unionWardVillage: input.unionWardVillage || '',
            items: input.items || [],
          },
          existingRequests
        )
      : [];

  const catLabelsEn: Record<AssistanceCategoryId, string> = {
    food_nutrition: 'Food',
    drinking_water: 'Drinking Water',
    medical: 'Medical Support',
    shelter_clothing: 'Shelter & Clothing',
    rescue_emergency: 'Emergency Rescue',
    family_special: 'Family / Special Needs',
  };
  const catLabelsBn: Record<AssistanceCategoryId, string> = {
    food_nutrition: 'খাদ্য',
    drinking_water: 'বিশুদ্ধ পানি',
    medical: 'চিকিৎসা সহায়তা',
    shelter_clothing: 'আশ্রয় ও বস্ত্র',
    rescue_emergency: 'জরুরি উদ্ধার',
    family_special: 'পরিবার ও বিশেষ চাহিদা',
  };

  const needsEn = detectedCategories.map((c) => catLabelsEn[c]).join(', ');
  const needsBn = detectedCategories.map((c) => catLabelsBn[c]).join(', ');
  const famEn = extractedFamilySize ? `Household of ${extractedFamilySize}` : 'Affected household';
  const famBn = extractedFamilySize ? `${extractedFamilySize} সদস্যের পরিবার` : 'ক্ষতিগ্রস্ত পরিবার';

  return {
    detectedHazard,
    detectedCategories,
    extractedFamilySize,
    suggestedUrgency,
    summaryEn: `${famEn} affected by ${detectedHazard}; requesting ${needsEn}. Suggested priority: ${suggestedUrgency}. Verification pending district officer review.`,
    summaryBn: `${famBn} (${detectedHazard}) — প্রয়োজন: ${needsBn}। প্রস্তাবিত অগ্রাধিকার: ${suggestedUrgency}। জেলা কর্মকর্তার যাচাইকরণ অপেক্ষমাণ।`,
    missingInformation,
    potentialDuplicateIds,
    recommendedNextStep:
      potentialDuplicateIds.length > 0
        ? 'Human duplicate check required before approval'
        : suggestedUrgency === 'CRITICAL'
          ? 'Escalate immediately to District Relief Officer for priority verification'
          : 'District officer review & eligibility verification',
    confidence: text.length >= 25 ? 0.84 : 0.68,
    sourceModel: 'deterministic-bilingual-fallback',
    disclaimer: 'AI suggestion only — does not verify identity, prove eligibility, or authorize distribution. Human officer decision required.',
    analyzedAt: new Date().toISOString(),
  };
}

// --- 3. 12-State Request Verification Workflow ---

const ALLOWED_REQUEST_TRANSITIONS: Record<ReliefRequestStatus, ReliefRequestStatus[]> = {
  Submitted: ['Under Review', 'Additional Information Required', 'Verified', 'Rejected'],
  'Under Review': ['Additional Information Required', 'Verified', 'Approved', 'Rejected'],
  'Additional Information Required': ['Under Review', 'Verified', 'Rejected'],
  Verified: ['Approved', 'Additional Information Required', 'Rejected'],
  Approved: ['Resource Allocated', 'Additional Information Required', 'Rejected'],
  Rejected: ['Under Review'],
  'Resource Allocated': ['Distribution Assigned', 'Approved'],
  'Distribution Assigned': ['Out for Delivery', 'Resource Allocated'],
  'Out for Delivery': ['Delivered', 'Distribution Assigned'],
  Delivered: ['Beneficiary Confirmed', 'Closed', 'Resource Allocated'], // Resource Allocated allows follow-up allocation on partial delivery
  'Beneficiary Confirmed': ['Closed', 'Resource Allocated'],
  Closed: [],
};

export function computeFulfillmentState(items: AssistanceRequestItem[]): FulfillmentState {
  if (items.length === 0) return 'Unfulfilled';
  const totalRequested = items.reduce((sum, i) => sum + Math.max(0, i.approvedQty || i.requestedQty), 0);
  const totalDelivered = items.reduce((sum, i) => sum + Math.max(0, i.deliveredQty), 0);
  if (totalDelivered <= 0) return 'Unfulfilled';
  const allItemsComplete = items.every((i) => i.deliveredQty >= (i.approvedQty || i.requestedQty));
  if (allItemsComplete && totalDelivered >= totalRequested) return 'Fulfilled';
  return 'Partially Fulfilled';
}

export function transitionReliefRequest(
  request: AssistanceRequest,
  nextStatus: ReliefRequestStatus,
  actor: ReliefUserSession,
  reason: string,
  options?: {
    notes?: string;
    verifiedUrgency?: ReliefUrgency;
    approvedQuantities?: Record<string, number>;
    duplicateFlag?: boolean;
    verificationVisitAssignedTo?: string;
  }
): { ok: true; request: AssistanceRequest; auditLog: ReliefAuditLog } | { ok: false; error: string } {
  // Citizens can only confirm receipt or resubmit info
  if (actor.role === 'citizen') {
    const citizenAllowed =
      request.citizenUserId === actor.id &&
      ((request.status === 'Delivered' && nextStatus === 'Beneficiary Confirmed') ||
        (request.status === 'Additional Information Required' && nextStatus === 'Under Review'));
    if (!citizenAllowed) {
      return { ok: false, error: 'Citizens cannot approve, verify, or reject requests.' };
    }
  } else if (actor.role === 'ngo') {
    return { ok: false, error: 'NGO partners cannot change request verification status directly.' };
  } else if (actor.role === 'district_officer') {
    if (!canOfficerAccessDistrict(actor, request.districtId)) {
      return { ok: false, error: `Officer is not authorized to manage district "${request.districtId}".` };
    }
  }

  const allowed = ALLOWED_REQUEST_TRANSITIONS[request.status] || [];
  if (!allowed.includes(nextStatus)) {
    return {
      ok: false,
      error: `Invalid transition from "${request.status}" to "${nextStatus}".`,
    };
  }

  if (nextStatus === 'Rejected' && reason.trim().length < 4) {
    return { ok: false, error: 'A clear rejection reason is required.' };
  }

  const now = new Date().toISOString();
  const updatedItems = request.items.map((item) => {
    if (options?.approvedQuantities && typeof options.approvedQuantities[item.id] === 'number') {
      return {
        ...item,
        approvedQty: Math.max(0, Math.min(item.requestedQty * 2, Math.floor(options.approvedQuantities[item.id]))),
      };
    }
    if ((nextStatus === 'Verified' || nextStatus === 'Approved') && item.approvedQty === 0) {
      return { ...item, approvedQty: item.requestedQty };
    }
    return item;
  });

  const historyEntry = {
    id: `vh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: now,
    actorId: actor.id,
    actorName: actor.name,
    actorRole: actor.role,
    previousStatus: request.status,
    newStatus: nextStatus,
    reason: reason.trim() || `Status updated to ${nextStatus}`,
    notes: options?.notes?.trim() || undefined,
  };

  const updated: AssistanceRequest = {
    ...request,
    status: nextStatus,
    items: updatedItems,
    verifiedUrgency: options?.verifiedUrgency ?? request.verifiedUrgency ?? (nextStatus === 'Verified' || nextStatus === 'Approved' ? request.urgency : undefined),
    duplicateFlag: typeof options?.duplicateFlag === 'boolean' ? options.duplicateFlag : request.duplicateFlag,
    verificationVisitAssignedTo: options?.verificationVisitAssignedTo ?? request.verificationVisitAssignedTo,
    officerNotes: options?.notes ? options.notes.trim() : request.officerNotes,
    rejectionReason: nextStatus === 'Rejected' ? reason.trim() : request.rejectionReason,
    verifiedAt: nextStatus === 'Verified' || nextStatus === 'Approved' ? request.verifiedAt || now : request.verifiedAt,
    updatedAt: now,
    verificationHistory: [historyEntry, ...request.verificationHistory],
  };

  const auditLog: ReliefAuditLog = {
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: now,
    actorId: actor.id,
    actorName: actor.name,
    actorRole: actor.role,
    action: `REQUEST_${nextStatus.toUpperCase().replace(/\s+/g, '_')}`,
    entityType: 'request',
    entityId: request.id,
    districtId: request.districtId,
    details: `${request.status} -> ${nextStatus}: ${reason.trim()}`,
  };

  return { ok: true, request: updated, auditLog };
}

// --- 4. Smart Resource Allocation Engine (Anti-Oversell, Partial Fulfillment) ---

const URGENCY_WEIGHT: Record<ReliefUrgency, number> = {
  CRITICAL: 100,
  HIGH: 70,
  MODERATE: 40,
  LOW: 15,
};

export function computeSupplyDemandGap(
  requests: AssistanceRequest[],
  inventory: ResourceInventoryItem[],
  districtFilter?: string
): SupplyDemandRow[] {
  const demandMap = new Map<
    string,
    { districtId: string; itemCode: string; itemName: string; category: AssistanceCategoryId; unit: string; demand: number }
  >();

  for (const req of requests) {
    if (districtFilter && req.districtId !== districtFilter) continue;
    if (!['Verified', 'Approved', 'Resource Allocated', 'Distribution Assigned', 'Out for Delivery', 'Delivered'].includes(req.status)) {
      continue;
    }
    for (const item of req.items) {
      const target = item.approvedQty > 0 ? item.approvedQty : item.requestedQty;
      const remaining = Math.max(0, target - item.allocatedQty);
      if (remaining <= 0) continue;
      const key = `${req.districtId}::${item.itemCode}`;
      const existing = demandMap.get(key);
      if (existing) {
        existing.demand += remaining;
      } else {
        demandMap.set(key, {
          districtId: req.districtId,
          itemCode: item.itemCode,
          itemName: item.itemName,
          category: item.category,
          unit: item.unit,
          demand: remaining,
        });
      }
    }
  }

  const supplyMap = new Map<
    string,
    { districtId: string; itemCode: string; itemName: string; category: AssistanceCategoryId; unit: string; supply: number }
  >();
  for (const inv of inventory) {
    if (districtFilter && inv.districtId !== districtFilter) continue;
    const key = `${inv.districtId}::${inv.itemCode}`;
    const existing = supplyMap.get(key);
    if (existing) {
      existing.supply += Math.max(0, inv.availableQty);
    } else {
      supplyMap.set(key, {
        districtId: inv.districtId,
        itemCode: inv.itemCode,
        itemName: inv.itemName,
        category: inv.category,
        unit: inv.unit,
        supply: Math.max(0, inv.availableQty),
      });
    }
  }

  const allKeys = new Set([...demandMap.keys(), ...supplyMap.keys()]);
  const rows: SupplyDemandRow[] = [];

  for (const key of allKeys) {
    const d = demandMap.get(key);
    const s = supplyMap.get(key);
    const verifiedDemand = d?.demand ?? 0;
    const availableSupply = s?.supply ?? 0;
    const meta = d || s!;
    rows.push({
      districtId: meta.districtId,
      itemCode: meta.itemCode,
      itemName: meta.itemName,
      category: meta.category,
      unit: meta.unit,
      verifiedDemand,
      availableSupply,
      shortage: Math.max(0, verifiedDemand - availableSupply),
      surplus: Math.max(0, availableSupply - verifiedDemand),
    });
  }

  return rows.sort((a, b) => b.shortage - a.shortage || b.verifiedDemand - a.verifiedDemand);
}

export function scoreRequestPriority(req: AssistanceRequest, nowMs = Date.now()): number {
  const effectiveUrgency = req.verifiedUrgency || req.urgency;
  const base = URGENCY_WEIGHT[effectiveUrgency];
  const waitHours = Math.max(0, (nowMs - new Date(req.createdAt).getTime()) / 3_600_000);
  const waitBonus = Math.min(30, Math.round(waitHours * 1.5));
  const familyBonus = Math.min(20, req.familySize * 2);
  const vulnBonus =
    req.vulnerableMembers.infants * 6 +
    req.vulnerableMembers.elderly * 5 +
    req.vulnerableMembers.disabledOrMedical * 7;
  return base + waitBonus + familyBonus + Math.min(25, vulnBonus);
}

export function recommendSmartAllocations(
  requests: AssistanceRequest[],
  inventory: ResourceInventoryItem[],
  districtFilter?: string
): AllocationRecommendation[] {
  const eligible = requests
    .filter((r) => {
      if (districtFilter && r.districtId !== districtFilter) return false;
      if (r.duplicateFlag) return false; // Never auto-recommend flagged duplicates
      if (!['Approved', 'Verified', 'Delivered', 'Beneficiary Confirmed', 'Resource Allocated'].includes(r.status)) {
        return false;
      }
      return r.items.some((i) => (i.approvedQty || i.requestedQty) - i.allocatedQty > 0);
    })
    .map((r) => ({ req: r, score: scoreRequestPriority(r) }))
    .sort((a, b) => b.score - a.score);

  // Clone remaining stock so multiple recommendations don't double-promise the same pallet
  const simStock = new Map<string, number>();
  for (const inv of inventory) {
    simStock.set(inv.id, Math.max(0, inv.availableQty));
  }

  const recommendations: AllocationRecommendation[] = [];

  for (const { req, score } of eligible) {
    const lines: AllocationRecommendation['lines'] = [];
    const unmetItems: AllocationRecommendation['unmetItems'] = [];

    for (const item of req.items) {
      const targetQty = item.approvedQty > 0 ? item.approvedQty : item.requestedQty;
      let stillNeeded = Math.max(0, targetQty - item.allocatedQty);
      if (stillNeeded <= 0) continue;

      // Prefer inventory in the same district first, then national hubs (e.g., Dhaka)
      const matchingInv = inventory
        .filter((inv) => inv.itemCode === item.itemCode && (simStock.get(inv.id) || 0) > 0)
        .sort((a, b) => {
          const aLocal = a.districtId === req.districtId ? 0 : 1;
          const bLocal = b.districtId === req.districtId ? 0 : 1;
          if (aLocal !== bLocal) return aLocal - bLocal;
          return (simStock.get(b.id) || 0) - (simStock.get(a.id) || 0);
        });

      for (const inv of matchingInv) {
        if (stillNeeded <= 0) break;
        const avail = simStock.get(inv.id) || 0;
        if (avail <= 0) continue;
        const take = Math.min(stillNeeded, avail);
        simStock.set(inv.id, avail - take);
        stillNeeded -= take;
        lines.push({
          requestItemId: item.id,
          itemCode: item.itemCode,
          itemName: item.itemName,
          category: item.category,
          neededQty: targetQty - item.allocatedQty,
          recommendedQty: take,
          unit: item.unit,
          inventoryItemId: inv.id,
          organizationId: inv.organizationId,
          organizationName: inv.organizationName,
          isPartial: stillNeeded > 0,
        });
      }

      if (stillNeeded > 0) {
        unmetItems.push({
          itemCode: item.itemCode,
          itemName: item.itemName,
          shortageQty: stillNeeded,
          unit: item.unit,
        });
      }
    }

    if (lines.length > 0 || unmetItems.length > 0) {
      const effUrg = req.verifiedUrgency || req.urgency;
      recommendations.push({
        requestId: req.id,
        districtId: req.districtId,
        priorityScore: score,
        urgency: effUrg,
        familySize: req.familySize,
        rationale: `${effUrg} urgency · Family of ${req.familySize} (${req.vulnerableMembers.infants} infants, ${req.vulnerableMembers.elderly} elderly, ${req.vulnerableMembers.disabledOrMedical} medical/disability) · District stock prioritized`,
        lines,
        unmetItems,
      });
    }
  }

  return recommendations;
}

/**
 * Transactional Allocation Commit:
 * Validates human authorization, prevents negative inventory, prevents over-allocation,
 * and updates request status + stock reservations atomically.
 */
export function commitResourceAllocation(
  state: ReliefSystemState,
  input: {
    requestId: string;
    lines: Array<{
      requestItemId: string;
      inventoryItemId: string;
      quantity: number;
    }>;
    reason: string;
  },
  actor: ReliefUserSession
): { ok: true; state: ReliefSystemState; allocation: ResourceAllocation } | { ok: false; error: string } {
  if (!canAllocateResources(actor.role)) {
    return { ok: false, error: 'Only authorized District Relief Officers or Super Admins can approve allocations.' };
  }

  const req = state.requests.find((r) => r.id === input.requestId);
  if (!req) return { ok: false, error: 'Assistance request not found.' };
  if (actor.role === 'district_officer' && !canOfficerAccessDistrict(actor, req.districtId)) {
    return { ok: false, error: `Officer is not authorized for district "${req.districtId}".` };
  }
  if (!['Verified', 'Approved', 'Resource Allocated', 'Delivered', 'Beneficiary Confirmed'].includes(req.status)) {
    return { ok: false, error: `Request must be Verified or Approved before resource allocation (current: ${req.status}).` };
  }
  if (input.lines.length === 0) {
    return { ok: false, error: 'At least one supply allocation line is required.' };
  }

  // Stage and validate every line before committing anything (transactional guarantee)
  const stagedInventory = new Map<string, ResourceInventoryItem>(
    state.inventory.map((inv) => [inv.id, { ...inv }])
  );
  const stagedReqItems = new Map<string, AssistanceRequestItem>(
    req.items.map((item) => [item.id, { ...item }])
  );

  const committedLines: AllocatedItemLine[] = [];
  const now = new Date().toISOString();

  for (const line of input.lines) {
    const qty = Math.floor(line.quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      return { ok: false, error: 'Allocation quantity must be a positive whole number.' };
    }
    const inv = stagedInventory.get(line.inventoryItemId);
    if (!inv) {
      return { ok: false, error: `Inventory item "${line.inventoryItemId}" not found.` };
    }
    if (inv.availableQty < qty) {
      return {
        ok: false,
        error: `Insufficient stock for ${inv.itemName} at ${inv.warehouseLocation}: requested ${qty}, available ${inv.availableQty}.`,
      };
    }

    const reqItem = stagedReqItems.get(line.requestItemId);
    if (!reqItem) {
      return { ok: false, error: `Requested item "${line.requestItemId}" does not belong to ${req.id}.` };
    }
    if (reqItem.itemCode !== inv.itemCode) {
      return { ok: false, error: `Item mismatch: cannot allocate "${inv.itemName}" to "${reqItem.itemName}".` };
    }

    const approvedCap = reqItem.approvedQty > 0 ? reqItem.approvedQty : reqItem.requestedQty;
    const remainingNeed = Math.max(0, approvedCap - reqItem.allocatedQty);
    if (qty > remainingNeed) {
      return {
        ok: false,
        error: `Over-allocation prevented for ${reqItem.itemName}: remaining verified need is ${remainingNeed} ${reqItem.unit}.`,
      };
    }

    // Apply staged updates
    inv.availableQty -= qty;
    inv.reservedQty += qty;
    inv.lastUpdated = now;
    reqItem.allocatedQty += qty;
    if (reqItem.approvedQty === 0) reqItem.approvedQty = reqItem.requestedQty;

    committedLines.push({
      requestItemId: reqItem.id,
      itemCode: reqItem.itemCode,
      itemName: reqItem.itemName,
      category: reqItem.category,
      allocatedQty: qty,
      unit: reqItem.unit,
      inventoryItemId: inv.id,
      organizationId: inv.organizationId,
      organizationName: inv.organizationName,
    });
  }

  const updatedReqItems = Array.from(stagedReqItems.values());
  const isPartial = updatedReqItems.some((item) => item.allocatedQty < (item.approvedQty || item.requestedQty));

  const allocation: ResourceAllocation = {
    id: `ALLOC-${Date.now().toString().slice(-6)}`,
    requestId: req.id,
    districtId: req.districtId,
    approvedByUserId: actor.id,
    approvedByName: actor.name,
    approvedByRole: actor.role,
    items: committedLines,
    isPartial,
    allocationReason: input.reason.trim() || 'Approved district allocation based on verified need',
    createdAt: now,
  };

  const updatedReq: AssistanceRequest = {
    ...req,
    status: 'Resource Allocated',
    items: updatedReqItems,
    updatedAt: now,
    verificationHistory: [
      {
        id: `vh-${Date.now()}`,
        timestamp: now,
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.role,
        previousStatus: req.status,
        newStatus: 'Resource Allocated',
        reason: isPartial
          ? `Partial resource allocation approved (${allocation.id})`
          : `Full resource allocation approved (${allocation.id})`,
        notes: allocation.allocationReason,
      },
      ...req.verificationHistory,
    ],
  };

  // Sync NGO offer remaining quantities where linked
  const updatedOffers = state.offers.map((offer) => {
    const linkedInv = offer.inventoryItemId ? stagedInventory.get(offer.inventoryItemId) : undefined;
    if (!linkedInv) return offer;
    const rem = Math.min(offer.quantity, linkedInv.availableQty);
    return {
      ...offer,
      remainingQty: rem,
      status: rem === 0 ? ('Allocated' as const) : rem < offer.quantity ? ('Partially Allocated' as const) : offer.status,
      updatedAt: now,
    };
  });

  const auditLog: ReliefAuditLog = {
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: now,
    actorId: actor.id,
    actorName: actor.name,
    actorRole: actor.role,
    action: isPartial ? 'PARTIAL_RESOURCE_ALLOCATED' : 'RESOURCE_ALLOCATED',
    entityType: 'allocation',
    entityId: allocation.id,
    districtId: req.districtId,
    details: `Allocated ${committedLines.map((l) => `${l.allocatedQty} ${l.unit} ${l.itemName}`).join(', ')} to ${req.id}`,
  };

  const notification = {
    id: `ntf-${Date.now()}`,
    targetRole: 'citizen' as const,
    targetUserId: req.citizenUserId,
    targetDistrictId: req.districtId,
    titleEn: isPartial ? 'Partial Relief Supplies Allocated' : 'Relief Supplies Allocated',
    titleBn: isPartial ? 'আংশিক ত্রাণ সামগ্রী বরাদ্দ হয়েছে' : 'ত্রাণ সামগ্রী বরাদ্দ হয়েছে',
    bodyEn: `${allocation.id} assigned supplies for request ${req.id}. Delivery scheduling is underway.`,
    bodyBn: `${req.id} আবেদনের জন্য ত্রাণ সামগ্রী বরাদ্দ হয়েছে (${allocation.id})। দ্রুত বিতরণের প্রস্তুতি চলছে।`,
    severity: 'info' as const,
    relatedRequestId: req.id,
    read: false,
    createdAt: now,
  };

  return {
    ok: true,
    allocation,
    state: {
      ...state,
      inventory: Array.from(stagedInventory.values()),
      offers: updatedOffers,
      requests: state.requests.map((r) => (r.id === req.id ? updatedReq : r)),
      allocations: [allocation, ...state.allocations],
      notifications: [notification, ...state.notifications],
      auditLogs: [auditLog, ...state.auditLogs],
    },
  };
}

// --- 5. Distribution, Proof of Delivery & Citizen Confirmation ---

export function createDistributionFromAllocation(
  state: ReliefSystemState,
  input: {
    allocationId: string;
    assignedResponderName: string;
    expectedDeliveryHours?: number;
  },
  actor: ReliefUserSession
): { ok: true; state: ReliefSystemState; distribution: DistributionRecord } | { ok: false; error: string } {
  if (!canAllocateResources(actor.role)) {
    return { ok: false, error: 'Only District Relief Officers or Super Admins can assign distributions.' };
  }
  const alloc = state.allocations.find((a) => a.id === input.allocationId);
  if (!alloc) return { ok: false, error: 'Allocation record not found.' };
  if (alloc.distributionId) {
    return { ok: false, error: `Allocation ${alloc.id} is already assigned to distribution ${alloc.distributionId}.` };
  }
  const req = state.requests.find((r) => r.id === alloc.requestId);
  if (!req) return { ok: false, error: 'Linked request not found.' };
  if (actor.role === 'district_officer' && !canOfficerAccessDistrict(actor, req.districtId)) {
    return { ok: false, error: 'Officer not authorized for this district.' };
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const expectedIso = new Date(now.getTime() + (input.expectedDeliveryHours || 6) * 3_600_000).toISOString();
  const primaryOrg = alloc.items[0];

  const distribution: DistributionRecord = {
    id: `DIST-${Date.now().toString().slice(-6)}`,
    allocationId: alloc.id,
    requestId: req.id,
    districtId: req.districtId,
    deliveryAreaLabel: `${req.unionWardVillage}, ${req.upazila}, ${req.districtName}`,
    beneficiarySummary: `Household of ${req.familySize} (${req.id}) · ${req.upazila}`,
    assignedOrganizationId: primaryOrg.organizationId,
    assignedOrganizationName: primaryOrg.organizationName,
    assignedResponderName: input.assignedResponderName.trim() || 'District Rapid Relief Unit',
    items: alloc.items.map((l) => ({
      requestItemId: l.requestItemId,
      itemCode: l.itemCode,
      itemName: l.itemName,
      category: l.category,
      assignedQty: l.allocatedQty,
      deliveredQty: 0,
      unit: l.unit,
    })),
    status: 'Assigned',
    expectedDeliveryAt: expectedIso,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const updatedReq: AssistanceRequest = {
    ...req,
    status: 'Distribution Assigned',
    updatedAt: nowIso,
    verificationHistory: [
      {
        id: `vh-${Date.now()}`,
        timestamp: nowIso,
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.role,
        previousStatus: req.status,
        newStatus: 'Distribution Assigned',
        reason: `Assigned to ${distribution.assignedResponderName} (${distribution.id})`,
      },
      ...req.verificationHistory,
    ],
  };

  const auditLog: ReliefAuditLog = {
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: nowIso,
    actorId: actor.id,
    actorName: actor.name,
    actorRole: actor.role,
    action: 'DISTRIBUTION_ASSIGNED',
    entityType: 'distribution',
    entityId: distribution.id,
    districtId: req.districtId,
    details: `Created distribution ${distribution.id} for ${req.id} via ${distribution.assignedOrganizationName}`,
  };

  return {
    ok: true,
    distribution,
    state: {
      ...state,
      allocations: state.allocations.map((a) => (a.id === alloc.id ? { ...a, distributionId: distribution.id } : a)),
      requests: state.requests.map((r) => (r.id === req.id ? updatedReq : r)),
      distributions: [distribution, ...state.distributions],
      auditLogs: [auditLog, ...state.auditLogs],
    },
  };
}

export function updateDistributionProgress(
  state: ReliefSystemState,
  input: {
    distributionId: string;
    nextStatus: DeliveryStatus;
    deliveredQuantities?: Record<string, number>;
    handoverNotes?: string;
    proofPhotoDataUrl?: string;
    failureReason?: string;
  },
  actor: ReliefUserSession
): { ok: true; state: ReliefSystemState; distribution: DistributionRecord } | { ok: false; error: string } {
  if (!canManageDistributions(actor.role)) {
    return { ok: false, error: 'Unauthorized role for distribution updates.' };
  }
  const dist = state.distributions.find((d) => d.id === input.distributionId);
  if (!dist) return { ok: false, error: 'Distribution record not found.' };
  if (actor.role === 'district_officer' && !canOfficerAccessDistrict(actor, dist.districtId)) {
    return { ok: false, error: 'Officer not authorized for this district.' };
  }
  if (actor.role === 'ngo' && dist.assignedOrganizationId !== actor.organizationId) {
    return { ok: false, error: 'NGO can only update distributions assigned to their own organization.' };
  }

  const nowIso = new Date().toISOString();
  const req = state.requests.find((r) => r.id === dist.requestId);
  if (!req) return { ok: false, error: 'Linked request not found.' };

  let updatedDistItems = dist.items.map((item) => ({ ...item }));
  let proof: DeliveryProof | undefined = dist.proofOfDelivery;
  let updatedInventory = [...state.inventory];
  let nextReqStatus: ReliefRequestStatus = req.status;

  if (input.nextStatus === 'Dispatched' || input.nextStatus === 'In Transit') {
    nextReqStatus = 'Out for Delivery';
  }

  if (input.nextStatus === 'Delivered' || input.nextStatus === 'Partially Delivered') {
    updatedDistItems = dist.items.map((item) => {
      const provided = input.deliveredQuantities?.[item.requestItemId];
      const qty =
        typeof provided === 'number'
          ? Math.max(0, Math.min(item.assignedQty, Math.floor(provided)))
          : input.nextStatus === 'Delivered'
            ? item.assignedQty
            : Math.max(1, Math.floor(item.assignedQty / 2));
      return { ...item, deliveredQty: qty };
    });

    proof = {
      photoDataUrl: input.proofPhotoDataUrl || dist.proofOfDelivery?.photoDataUrl,
      handoverNotes: input.handoverNotes?.trim() || 'Handed over safely at community distribution point.',
      deliveredAt: nowIso,
      recordedBy: actor.name,
    };

    // Release reserved stock and return any undelivered balance back to available stock
    const alloc = state.allocations.find((a) => a.id === dist.allocationId);
    if (alloc) {
      updatedInventory = state.inventory.map((inv) => {
        const line = alloc.items.find((l) => l.inventoryItemId === inv.id);
        if (!line) return inv;
        const distLine = updatedDistItems.find((di) => di.requestItemId === line.requestItemId);
        const delivered = distLine?.deliveredQty ?? line.allocatedQty;
        const returned = Math.max(0, line.allocatedQty - delivered);
        return {
          ...inv,
          reservedQty: Math.max(0, inv.reservedQty - line.allocatedQty),
          totalQty: Math.max(0, inv.totalQty - delivered),
          availableQty: inv.availableQty + returned,
          lastUpdated: nowIso,
        };
      });
    }
    nextReqStatus = 'Delivered';
  } else if (input.nextStatus === 'Delivery Failed' || input.nextStatus === 'Returned') {
    // Return reserved stock to available inventory when delivery fails/returns
    const alloc = state.allocations.find((a) => a.id === dist.allocationId);
    if (alloc) {
      updatedInventory = state.inventory.map((inv) => {
        const line = alloc.items.find((l) => l.inventoryItemId === inv.id);
        if (!line) return inv;
        return {
          ...inv,
          reservedQty: Math.max(0, inv.reservedQty - line.allocatedQty),
          availableQty: inv.availableQty + line.allocatedQty,
          lastUpdated: nowIso,
        };
      });
    }
    nextReqStatus = 'Approved'; // Return request to Approved queue for re-allocation
  }

  const allAssignedDelivered = updatedDistItems.every((i) => i.deliveredQty >= i.assignedQty);
  const resolvedDistStatus: DeliveryStatus =
    input.nextStatus === 'Delivered' && !allAssignedDelivered ? 'Partially Delivered' : input.nextStatus;

  const updatedDist: DistributionRecord = {
    ...dist,
    items: updatedDistItems,
    status: resolvedDistStatus,
    dispatchedAt:
      input.nextStatus === 'Dispatched' || input.nextStatus === 'In Transit'
        ? dist.dispatchedAt || nowIso
        : dist.dispatchedAt,
    actualDeliveryAt:
      resolvedDistStatus === 'Delivered' || resolvedDistStatus === 'Partially Delivered'
        ? nowIso
        : dist.actualDeliveryAt,
    proofOfDelivery: proof,
    failureReason:
      resolvedDistStatus === 'Delivery Failed' || resolvedDistStatus === 'Returned'
        ? input.failureReason?.trim() || 'Access road flooded — scheduled for boat re-dispatch'
        : dist.failureReason,
    updatedAt: nowIso,
  };

  // Update request delivered quantities & fulfillment state accurately (never mark Fulfilled if partial)
  const updatedReqItems = req.items.map((reqItem) => {
    const distLine = updatedDistItems.find((di) => di.requestItemId === reqItem.id);
    if (!distLine) return reqItem;
    if (resolvedDistStatus === 'Delivered' || resolvedDistStatus === 'Partially Delivered') {
      const nextDelivered = Math.min(reqItem.approvedQty || reqItem.requestedQty, reqItem.deliveredQty + distLine.deliveredQty);
      return { ...reqItem, deliveredQty: nextDelivered };
    }
    if (resolvedDistStatus === 'Delivery Failed' || resolvedDistStatus === 'Returned') {
      return { ...reqItem, allocatedQty: Math.max(reqItem.deliveredQty, reqItem.allocatedQty - distLine.assignedQty) };
    }
    return reqItem;
  });

  const fulfillmentState = computeFulfillmentState(updatedReqItems);

  const updatedReq: AssistanceRequest = {
    ...req,
    items: updatedReqItems,
    status: nextReqStatus,
    fulfillmentState,
    updatedAt: nowIso,
    verificationHistory:
      nextReqStatus !== req.status
        ? [
            {
              id: `vh-${Date.now()}`,
              timestamp: nowIso,
              actorId: actor.id,
              actorName: actor.name,
              actorRole: actor.role,
              previousStatus: req.status,
              newStatus: nextReqStatus,
              reason: `Distribution ${dist.id} updated to ${resolvedDistStatus}`,
              notes: proof?.handoverNotes || updatedDist.failureReason,
            },
            ...req.verificationHistory,
          ]
        : req.verificationHistory,
  };

  const notifications = [...state.notifications];
  if (resolvedDistStatus === 'Dispatched' || resolvedDistStatus === 'Delivered' || resolvedDistStatus === 'Partially Delivered') {
    notifications.unshift({
      id: `ntf-${Date.now()}`,
      targetRole: 'citizen',
      targetUserId: req.citizenUserId,
      targetDistrictId: req.districtId,
      titleEn:
        resolvedDistStatus === 'Dispatched'
          ? 'Relief Delivery Dispatched'
          : resolvedDistStatus === 'Partially Delivered'
            ? 'Partial Relief Supplies Delivered — Please Confirm'
            : 'Relief Supplies Delivered — Please Confirm Receipt',
      titleBn:
        resolvedDistStatus === 'Dispatched'
          ? 'আপনার ত্রাণ সামগ্রী রওনা হয়েছে'
          : 'ত্রাণ সামগ্রী পৌঁছেছে — অনুগ্রহ করে প্রাপ্তি নিশ্চিত করুন',
      bodyEn: `${dist.assignedResponderName} updated ${dist.id} to ${resolvedDistStatus}.`,
      bodyBn: `${dist.assignedResponderName} (${dist.id}) অবস্থা হালনাগাদ করেছেন: ${resolvedDistStatus}।`,
      severity: resolvedDistStatus === 'Dispatched' ? 'info' : 'success',
      relatedRequestId: req.id,
      read: false,
      createdAt: nowIso,
    });
  } else if (resolvedDistStatus === 'Delivery Failed') {
    notifications.unshift({
      id: `ntf-${Date.now()}`,
      targetRole: 'super_admin',
      targetDistrictId: req.districtId,
      titleEn: `Delivery Failed (${dist.id})`,
      titleBn: `বিতরণ ব্যর্থ হয়েছে (${dist.id})`,
      bodyEn: updatedDist.failureReason || 'Re-allocation needed.',
      bodyBn: updatedDist.failureReason || 'পুনরায় বরাদ্দ প্রয়োজন।',
      severity: 'critical',
      relatedRequestId: req.id,
      read: false,
      createdAt: nowIso,
    });
  }

  const auditLog: ReliefAuditLog = {
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: nowIso,
    actorId: actor.id,
    actorName: actor.name,
    actorRole: actor.role,
    action: `DISTRIBUTION_${resolvedDistStatus.toUpperCase().replace(/\s+/g, '_')}`,
    entityType: 'distribution',
    entityId: dist.id,
    districtId: dist.districtId,
    details: `${dist.status} -> ${resolvedDistStatus} (${fulfillmentState})`,
  };

  return {
    ok: true,
    distribution: updatedDist,
    state: {
      ...state,
      inventory: updatedInventory,
      requests: state.requests.map((r) => (r.id === req.id ? updatedReq : r)),
      distributions: state.distributions.map((d) => (d.id === dist.id ? updatedDist : d)),
      notifications,
      auditLogs: [auditLog, ...state.auditLogs],
    },
  };
}

export function confirmBeneficiaryReceipt(
  state: ReliefSystemState,
  input: {
    distributionId: string;
    method: 'citizen_digital' | 'officer_offline';
    notes?: string;
  },
  actor: ReliefUserSession
): { ok: true; state: ReliefSystemState } | { ok: false; error: string } {
  const dist = state.distributions.find((d) => d.id === input.distributionId);
  if (!dist) return { ok: false, error: 'Distribution record not found.' };
  const req = state.requests.find((r) => r.id === dist.requestId);
  if (!req) return { ok: false, error: 'Linked request not found.' };

  if (dist.status !== 'Delivered' && dist.status !== 'Partially Delivered') {
    return { ok: false, error: 'Receipt can only be confirmed after supplies are delivered.' };
  }

  if (input.method === 'citizen_digital') {
    if (actor.role !== 'citizen' || req.citizenUserId !== actor.id) {
      return { ok: false, error: 'Only the requesting citizen can submit digital beneficiary confirmation.' };
    }
  } else {
    if (!canVerifyRequests(actor.role)) {
      return { ok: false, error: 'Only authorized officers can record offline beneficiary confirmation.' };
    }
    if (actor.role === 'district_officer' && !canOfficerAccessDistrict(actor, req.districtId)) {
      return { ok: false, error: 'Officer not authorized for this district.' };
    }
    if (!input.notes || input.notes.trim().length < 5) {
      return { ok: false, error: 'Offline confirmation requires supporting officer notes.' };
    }
  }

  const nowIso = new Date().toISOString();
  const updatedDist: DistributionRecord = {
    ...dist,
    beneficiaryConfirmation: {
      confirmed: true,
      confirmedAt: nowIso,
      method: input.method,
      confirmedByName: actor.name,
      notes: input.notes?.trim() || 'Citizen confirmed receipt via My Assistance portal.',
    },
    updatedAt: nowIso,
  };

  const fulfillmentState = computeFulfillmentState(req.items);
  const nextReqStatus: ReliefRequestStatus = fulfillmentState === 'Fulfilled' ? 'Beneficiary Confirmed' : 'Delivered';

  const updatedReq: AssistanceRequest = {
    ...req,
    status: nextReqStatus,
    fulfillmentState,
    updatedAt: nowIso,
    verificationHistory: [
      {
        id: `vh-${Date.now()}`,
        timestamp: nowIso,
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.role,
        previousStatus: req.status,
        newStatus: nextReqStatus,
        reason:
          input.method === 'citizen_digital'
            ? `Citizen confirmed receipt (${fulfillmentState})`
            : `Officer recorded offline receipt confirmation (${fulfillmentState})`,
        notes: input.notes?.trim(),
      },
      ...req.verificationHistory,
    ],
  };

  const auditLog: ReliefAuditLog = {
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: nowIso,
    actorId: actor.id,
    actorName: actor.name,
    actorRole: actor.role,
    action: input.method === 'citizen_digital' ? 'BENEFICIARY_CONFIRMED' : 'OFFLINE_RECEIPT_CONFIRMED',
    entityType: 'distribution',
    entityId: dist.id,
    districtId: dist.districtId,
    details: `${actor.name} confirmed delivery for ${req.id} (${fulfillmentState})`,
  };

  return {
    ok: true,
    state: {
      ...state,
      requests: state.requests.map((r) => (r.id === req.id ? updatedReq : r)),
      distributions: state.distributions.map((d) => (d.id === dist.id ? updatedDist : d)),
      auditLogs: [auditLog, ...state.auditLogs],
    },
  };
}

// --- 6. Real-Record Relief Analytics (No Fabricated Metrics) ---

export function computeReliefAnalytics(
  state: ReliefSystemState,
  districts: Array<{ id: string; nameEn: string; nameBn: string }>
): ReliefAnalyticsSummary {
  const byDistrict: DistrictAnalyticsRow[] = districts.map((d) => {
    const reqs = state.requests.filter((r) => r.districtId === d.id);
    const invs = state.inventory.filter((i) => i.districtId === d.id);
    const dists = state.distributions.filter((x) => x.districtId === d.id);

    const completed = dists.filter((x) => x.status === 'Delivered' || x.status === 'Partially Delivered');
    const confirmed = dists.filter((x) => x.beneficiaryConfirmation?.confirmed);
    const active = dists.filter((x) => ['Prepared', 'Assigned', 'Dispatched', 'In Transit'].includes(x.status));
    const attempted = completed.length + dists.filter((x) => x.status === 'Delivery Failed' || x.status === 'Returned').length;

    let foodDelivered = 0;
    let waterDelivered = 0;
    let medicalDelivered = 0;
    for (const dist of completed) {
      for (const item of dist.items) {
        if (item.category === 'food_nutrition') foodDelivered += item.deliveredQty;
        if (item.category === 'drinking_water') waterDelivered += item.deliveredQty;
        if (item.category === 'medical') medicalDelivered += item.deliveredQty;
      }
    }

    return {
      districtId: d.id,
      districtNameEn: d.nameEn,
      districtNameBn: d.nameBn,
      totalRequests: reqs.length,
      pendingVerification: reqs.filter((r) => ['Submitted', 'Under Review', 'Additional Information Required'].includes(r.status)).length,
      verifiedOrApproved: reqs.filter((r) => !['Submitted', 'Under Review', 'Additional Information Required', 'Rejected'].includes(r.status)).length,
      criticalNeeds: reqs.filter((r) => (r.verifiedUrgency || r.urgency) === 'CRITICAL' && r.status !== 'Closed' && r.status !== 'Rejected' && r.fulfillmentState !== 'Fulfilled').length,
      fulfilledRequests: reqs.filter((r) => r.fulfillmentState === 'Fulfilled').length,
      partiallyFulfilledRequests: reqs.filter((r) => r.fulfillmentState === 'Partially Fulfilled').length,
      unfulfilledRequests: reqs.filter((r) => r.status !== 'Rejected' && r.fulfillmentState === 'Unfulfilled').length,
      availableUnits: invs.reduce((s, i) => s + Math.max(0, i.availableQty), 0),
      activeDistributions: active.length,
      completedDeliveries: completed.length,
      confirmedDeliveries: confirmed.length,
      foodDelivered,
      waterDelivered,
      medicalDelivered,
      deliverySuccessRatePct: attempted > 0 ? Math.round((completed.length / attempted) * 100) : 100,
    };
  });

  // Compute real verification and delivery durations from timestamps
  const verHours: number[] = [];
  for (const r of state.requests) {
    if (r.verifiedAt) {
      const diff = (new Date(r.verifiedAt).getTime() - new Date(r.createdAt).getTime()) / 3_600_000;
      if (diff >= 0 && Number.isFinite(diff)) verHours.push(diff);
    }
  }
  const delHours: number[] = [];
  for (const d of state.distributions) {
    if (d.dispatchedAt && d.actualDeliveryAt) {
      const diff = (new Date(d.actualDeliveryAt).getTime() - new Date(d.dispatchedAt).getTime()) / 3_600_000;
      if (diff >= 0 && Number.isFinite(diff)) delHours.push(diff);
    }
  }

  const completedAll = state.distributions.filter((d) => d.status === 'Delivered' || d.status === 'Partially Delivered');
  const failedAll = state.distributions.filter((d) => d.status === 'Delivery Failed' || d.status === 'Returned');
  const attemptedAll = completedAll.length + failedAll.length;

  const byOrganization = state.organizations.map((org) => {
    const orgOffers = state.offers.filter((o) => o.organizationId === org.id);
    const orgDists = state.distributions.filter((d) => d.assignedOrganizationId === org.id);
    const verifiedDels = orgDists.filter((d) => d.status === 'Delivered' || d.status === 'Partially Delivered');
    const totalUnitsDelivered = verifiedDels.reduce(
      (sum, dist) => sum + dist.items.reduce((s2, i) => s2 + i.deliveredQty, 0),
      0
    );
    return {
      organizationId: org.id,
      organizationName: org.name,
      offersCount: orgOffers.length,
      assignedDistributions: orgDists.length,
      verifiedDeliveries: verifiedDels.length,
      totalUnitsDelivered,
    };
  });

  return {
    totalRequests: state.requests.length,
    pendingVerification: byDistrict.reduce((s, r) => s + r.pendingVerification, 0),
    verifiedRequests: state.requests.filter((r) => !['Submitted', 'Under Review', 'Additional Information Required', 'Rejected'].includes(r.status)).length,
    approvedRequests: state.requests.filter((r) => ['Approved', 'Resource Allocated', 'Distribution Assigned', 'Out for Delivery', 'Delivered', 'Beneficiary Confirmed', 'Closed'].includes(r.status)).length,
    criticalActiveNeeds: byDistrict.reduce((s, r) => s + r.criticalNeeds, 0),
    fulfilledRequests: byDistrict.reduce((s, r) => s + r.fulfilledRequests, 0),
    partiallyFulfilledRequests: byDistrict.reduce((s, r) => s + r.partiallyFulfilledRequests, 0),
    unfulfilledVerifiedRequests: state.requests.filter((r) => ['Verified', 'Approved', 'Resource Allocated'].includes(r.status) && r.fulfillmentState !== 'Fulfilled').length,
    totalAvailableInventoryUnits: byDistrict.reduce((s, r) => s + r.availableUnits, 0),
    activeDistributions: byDistrict.reduce((s, r) => s + r.activeDistributions, 0),
    completedDeliveries: completedAll.length,
    confirmedDeliveries: state.distributions.filter((d) => d.beneficiaryConfirmation?.confirmed).length,
    failedDeliveries: failedAll.length,
    deliverySuccessRatePct: attemptedAll > 0 ? Math.round((completedAll.length / attemptedAll) * 100) : 100,
    avgVerificationHours: verHours.length > 0 ? Math.round((verHours.reduce((a, b) => a + b, 0) / verHours.length) * 10) / 10 : null,
    avgDeliveryHours: delHours.length > 0 ? Math.round((delHours.reduce((a, b) => a + b, 0) / delHours.length) * 10) / 10 : null,
    foodDelivered: byDistrict.reduce((s, r) => s + r.foodDelivered, 0),
    waterDelivered: byDistrict.reduce((s, r) => s + r.waterDelivered, 0),
    medicalDelivered: byDistrict.reduce((s, r) => s + r.medicalDelivered, 0),
    districtsNeedingAttention: byDistrict.filter((d) => d.criticalNeeds > 0 || d.unfulfilledRequests > 0).length,
    suspiciousOrDuplicateCount: state.requests.filter((r) => r.duplicateFlag || r.aiSuggestion.potentialDuplicateIds.length > 0).length,
    byDistrict,
    byOrganization,
  };
}
