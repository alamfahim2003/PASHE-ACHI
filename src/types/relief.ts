import type { HazardId } from './disaster';

export type PortalRole = 'citizen' | 'district_officer' | 'ngo' | 'super_admin';

export type ReliefUrgency = 'CRITICAL' | 'HIGH' | 'MODERATE' | 'LOW';

export type AssistanceCategoryId =
  | 'food_nutrition'
  | 'drinking_water'
  | 'medical'
  | 'shelter_clothing'
  | 'rescue_emergency'
  | 'family_special';

export type ReliefRequestStatus =
  | 'Submitted'
  | 'Under Review'
  | 'Additional Information Required'
  | 'Verified'
  | 'Approved'
  | 'Rejected'
  | 'Resource Allocated'
  | 'Distribution Assigned'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Beneficiary Confirmed'
  | 'Closed';

export type FulfillmentState = 'Unfulfilled' | 'Partially Fulfilled' | 'Fulfilled';

export type DeliveryStatus =
  | 'Prepared'
  | 'Assigned'
  | 'Dispatched'
  | 'In Transit'
  | 'Delivered'
  | 'Partially Delivered'
  | 'Delivery Failed'
  | 'Returned';

export type OfferStatus = 'Available' | 'Partially Allocated' | 'Allocated' | 'Dispatched' | 'Completed';

export interface ReliefUserSession {
  id: string;
  email: string;
  name: string;
  role: PortalRole;
  assignedDistrictIds: string[]; // empty for citizen, specific district IDs for district_officer, all for super_admin
  organizationId?: string;
  organizationName?: string;
  phone?: string;
  districtId?: string;
  upazila?: string;
  familySize?: number;
  authProvider: 'session' | 'firebase';
}

export interface ReliefOrganization {
  id: string;
  name: string;
  type: 'NGO' | 'Government Warehouse' | 'Donor Organization' | 'Volunteer Network';
  verified: boolean;
  headquartersDistrictId: string;
  contactEmail: string;
  operatingDistrictIds: string[];
  createdAt: string;
}

export interface AssistanceRequestItem {
  id: string;
  category: AssistanceCategoryId;
  itemCode: string;
  itemName: string;
  requestedQty: number;
  approvedQty: number;
  allocatedQty: number;
  deliveredQty: number;
  unit: string;
  priority: ReliefUrgency;
  notes?: string;
}

export interface RequestPhoto {
  id: string;
  dataUrl: string;
  caption: string;
  uploadedAt: string;
  aiVisualCategory?: string;
  isPrivate: true;
}

export interface AIAnalysisSuggestion {
  detectedHazard: HazardId;
  detectedCategories: AssistanceCategoryId[];
  extractedFamilySize: number | null;
  suggestedUrgency: ReliefUrgency;
  summaryEn: string;
  summaryBn: string;
  missingInformation: string[];
  potentialDuplicateIds: string[];
  recommendedNextStep: string;
  confidence: number;
  sourceModel: 'gemini-4-hydrogen' | 'deterministic-bilingual-fallback';
  disclaimer: string;
  analyzedAt: string;
}

export interface VerificationHistoryEntry {
  id: string;
  timestamp: string;
  actorId: string;
  actorName: string;
  actorRole: PortalRole;
  previousStatus: ReliefRequestStatus;
  newStatus: ReliefRequestStatus;
  reason: string;
  notes?: string;
}

export interface AssistanceRequest {
  id: string; // e.g. REQ-SUN-2026-001
  citizenUserId: string;
  citizenName: string;
  contactNumber: string; // Redacted for unauthorized roles / NGOs
  districtId: string;
  districtName: string;
  upazila: string;
  unionWardVillage: string;
  lat: number; // Generalized to district/upazila centroid for non-authorized views
  lng: number;
  exactLocationRedacted?: boolean;
  locationConsent: boolean;
  hazard: HazardId;
  familySize: number;
  vulnerableMembers: {
    infants: number;
    elderly: number;
    disabledOrMedical: number;
  };
  description: string;
  urgency: ReliefUrgency;
  verifiedUrgency?: ReliefUrgency;
  items: AssistanceRequestItem[];
  photos: RequestPhoto[];
  voiceTranscript?: string;
  status: ReliefRequestStatus;
  fulfillmentState: FulfillmentState;
  aiSuggestion: AIAnalysisSuggestion;
  duplicateFlag: boolean;
  duplicateOfId?: string;
  verificationVisitAssignedTo?: string;
  officerNotes?: string;
  rejectionReason?: string;
  verificationHistory: VerificationHistoryEntry[];
  createdAt: string;
  updatedAt: string;
  verifiedAt?: string;
  isSeedData?: boolean;
}

export interface ResourceInventoryItem {
  id: string;
  organizationId: string;
  organizationName: string;
  districtId: string;
  warehouseLocation: string;
  category: AssistanceCategoryId;
  itemCode: string;
  itemName: string;
  totalQty: number;
  reservedQty: number;
  availableQty: number;
  unit: string;
  lastUpdated: string;
}

export interface ResourceOffer {
  id: string;
  organizationId: string;
  organizationName: string;
  districtId: string;
  warehouseLocation: string;
  category: AssistanceCategoryId;
  itemCode: string;
  itemName: string;
  quantity: number;
  remainingQty: number;
  unit: string;
  availability: 'Ready for Dispatch' | 'Available in 24h' | 'On Standby';
  status: OfferStatus;
  notes?: string;
  inventoryItemId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AllocatedItemLine {
  requestItemId: string;
  itemCode: string;
  itemName: string;
  category: AssistanceCategoryId;
  allocatedQty: number;
  unit: string;
  inventoryItemId: string;
  organizationId: string;
  organizationName: string;
}

export interface ResourceAllocation {
  id: string; // e.g. ALLOC-2026-001
  requestId: string;
  districtId: string;
  approvedByUserId: string;
  approvedByName: string;
  approvedByRole: PortalRole;
  items: AllocatedItemLine[];
  isPartial: boolean;
  allocationReason: string;
  createdAt: string;
  distributionId?: string;
}

export interface DeliveryProof {
  photoDataUrl?: string;
  handoverNotes: string;
  deliveredAt: string;
  gpsLat?: number;
  gpsLng?: number;
  recordedBy: string;
}

export interface BeneficiaryConfirmation {
  confirmed: boolean;
  confirmedAt: string;
  method: 'citizen_digital' | 'officer_offline';
  confirmedByName: string;
  notes?: string;
}

export interface DistributionItemLine {
  requestItemId: string;
  itemCode: string;
  itemName: string;
  category: AssistanceCategoryId;
  assignedQty: number;
  deliveredQty: number;
  unit: string;
}

export interface DistributionRecord {
  id: string; // e.g. DIST-2026-001
  allocationId: string;
  requestId: string;
  districtId: string;
  deliveryAreaLabel: string; // Union / Upazila safe label
  beneficiarySummary: string; // e.g. "Family of 5 · Sunamganj Sadar" (no private phone for NGO)
  assignedOrganizationId: string;
  assignedOrganizationName: string;
  assignedResponderName: string;
  items: DistributionItemLine[];
  status: DeliveryStatus;
  dispatchedAt?: string;
  expectedDeliveryAt?: string;
  actualDeliveryAt?: string;
  proofOfDelivery?: DeliveryProof;
  beneficiaryConfirmation?: BeneficiaryConfirmation;
  failureReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReliefNotification {
  id: string;
  targetRole: PortalRole | 'all';
  targetUserId?: string;
  targetDistrictId?: string;
  titleEn: string;
  titleBn: string;
  bodyEn: string;
  bodyBn: string;
  severity: 'info' | 'warning' | 'critical' | 'success';
  relatedRequestId?: string;
  read: boolean;
  createdAt: string;
}

export interface ReliefAuditLog {
  id: string;
  timestamp: string;
  actorId: string;
  actorName: string;
  actorRole: PortalRole;
  action: string;
  entityType: 'request' | 'inventory' | 'offer' | 'allocation' | 'distribution' | 'auth' | 'organization';
  entityId: string;
  districtId?: string;
  details: string;
}

export interface AllocationRecommendation {
  requestId: string;
  districtId: string;
  priorityScore: number;
  rationale: string;
  urgency: ReliefUrgency;
  familySize: number;
  lines: Array<{
    requestItemId: string;
    itemCode: string;
    itemName: string;
    category: AssistanceCategoryId;
    neededQty: number;
    recommendedQty: number;
    unit: string;
    inventoryItemId: string;
    organizationId: string;
    organizationName: string;
    isPartial: boolean;
  }>;
  unmetItems: Array<{
    itemCode: string;
    itemName: string;
    shortageQty: number;
    unit: string;
  }>;
}

export interface SupplyDemandRow {
  districtId: string;
  itemCode: string;
  itemName: string;
  category: AssistanceCategoryId;
  unit: string;
  verifiedDemand: number;
  availableSupply: number;
  shortage: number;
  surplus: number;
}

export interface DistrictAnalyticsRow {
  districtId: string;
  districtNameEn: string;
  districtNameBn: string;
  totalRequests: number;
  pendingVerification: number;
  verifiedOrApproved: number;
  criticalNeeds: number;
  fulfilledRequests: number;
  partiallyFulfilledRequests: number;
  unfulfilledRequests: number;
  availableUnits: number;
  activeDistributions: number;
  completedDeliveries: number;
  confirmedDeliveries: number;
  foodDelivered: number;
  waterDelivered: number;
  medicalDelivered: number;
  deliverySuccessRatePct: number;
}

export interface ReliefAnalyticsSummary {
  totalRequests: number;
  pendingVerification: number;
  verifiedRequests: number;
  approvedRequests: number;
  criticalActiveNeeds: number;
  fulfilledRequests: number;
  partiallyFulfilledRequests: number;
  unfulfilledVerifiedRequests: number;
  totalAvailableInventoryUnits: number;
  activeDistributions: number;
  completedDeliveries: number;
  confirmedDeliveries: number;
  failedDeliveries: number;
  deliverySuccessRatePct: number;
  avgVerificationHours: number | null;
  avgDeliveryHours: number | null;
  foodDelivered: number;
  waterDelivered: number;
  medicalDelivered: number;
  districtsNeedingAttention: number;
  suspiciousOrDuplicateCount: number;
  byDistrict: DistrictAnalyticsRow[];
  byOrganization: Array<{
    organizationId: string;
    organizationName: string;
    offersCount: number;
    assignedDistributions: number;
    verifiedDeliveries: number;
    totalUnitsDelivered: number;
  }>;
}

export interface ReliefSystemState {
  organizations: ReliefOrganization[];
  requests: AssistanceRequest[];
  inventory: ResourceInventoryItem[];
  offers: ResourceOffer[];
  allocations: ResourceAllocation[];
  distributions: DistributionRecord[];
  notifications: ReliefNotification[];
  auditLogs: ReliefAuditLog[];
}
