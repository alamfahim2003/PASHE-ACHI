import type {
  AIAnalysisSuggestion,
  AllocationRecommendation,
  AssistanceRequest,
  DeliveryStatus,
  DistributionRecord,
  PortalRole,
  ReliefAnalyticsSummary,
  ReliefRequestStatus,
  ReliefSystemState,
  ReliefUrgency,
  ReliefUserSession,
  ResourceAllocation,
  ResourceInventoryItem,
  ResourceOffer,
} from '../types/relief';

export interface MapClusterSummary {
  districtId: string;
  nameEn: string;
  nameBn: string;
  lat: number;
  lng: number;
  totalRequests: number;
  verifiedRequests: number;
  criticalNeeds: number;
  categoriesNeeded: string[];
  warehouseUnits: number;
  activeDeliveries: number;
  completedDistributions: number;
}

export interface ReliefStateResponse {
  user: ReliefUserSession;
  state: ReliefSystemState;
  analytics: ReliefAnalyticsSummary;
  recommendations: AllocationRecommendation[];
  mapClusters: MapClusterSummary[];
  usersSummary?: Array<{
    id: string;
    name: string;
    email: string;
    role: PortalRole;
    assignedDistrictIds: string[];
    organizationName?: string;
  }>;
}

async function apiFetch<T>(url: string, token: string | null, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init?.headers as Record<string, string>),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const resp = await fetch(url, { ...init, headers });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data?.error || `Request failed (${resp.status})`);
  }
  return data as T;
}

export const reliefApi = {
  login(email: string, password: string) {
    return apiFetch<{ token: string; user: ReliefUserSession }>('/api/auth/login', null, {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },
  register(payload: {
    name: string;
    email: string;
    password: string;
    phone?: string;
    districtId?: string;
    upazila?: string;
    familySize?: number;
    accountType?: 'citizen' | 'ngo';
    organizationName?: string;
  }) {
    return apiFetch<{ token: string; user: ReliefUserSession }>('/api/auth/register', null, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  getAdminStatus() {
    return apiFetch<{ configuredViaEnv: boolean; claimed: boolean }>('/api/auth/admin-status', null);
  },
  claimAdminPasscode(password: string) {
    return apiFetch<{ token: string; user: ReliefUserSession }>('/api/auth/admin-claim', null, {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
  },
  fetchState(token: string) {
    return apiFetch<ReliefStateResponse>('/api/relief/state', token);
  },
  submitRequest(token: string, payload: Record<string, unknown>) {
    return apiFetch<{ request: AssistanceRequest }>('/api/relief/requests', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  updateRequest(
    token: string,
    id: string,
    payload: {
      action?: 'citizen_update';
      nextStatus?: ReliefRequestStatus;
      reason?: string;
      notes?: string;
      verifiedUrgency?: ReliefUrgency;
      approvedQuantities?: Record<string, number>;
      duplicateFlag?: boolean;
      verificationVisitAssignedTo?: string;
      updatedDescription?: string;
    }
  ) {
    return apiFetch<{ request: AssistanceRequest }>(`/api/relief/requests/${encodeURIComponent(id)}`, token, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
  addInventory(
    token: string,
    payload: { districtId: string; warehouseLocation: string; itemCode: string; quantity: number; notes?: string }
  ) {
    return apiFetch<{ inventoryItem: ResourceInventoryItem }>('/api/relief/inventory', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  submitOffer(
    token: string,
    payload: {
      districtId: string;
      warehouseLocation: string;
      itemCode: string;
      quantity: number;
      availability: 'Ready for Dispatch' | 'Available in 24h' | 'On Standby';
      notes?: string;
    }
  ) {
    return apiFetch<{ offer: ResourceOffer; inventoryItem: ResourceInventoryItem }>('/api/relief/offers', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  commitAllocation(
    token: string,
    payload: {
      requestId: string;
      lines: Array<{ requestItemId: string; inventoryItemId: string; quantity: number }>;
      reason: string;
    }
  ) {
    return apiFetch<{ allocation: ResourceAllocation }>('/api/relief/allocations', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  createDistribution(
    token: string,
    payload: { allocationId: string; assignedResponderName: string; expectedDeliveryHours?: number }
  ) {
    return apiFetch<{ distribution: DistributionRecord }>('/api/relief/distributions', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  updateDistribution(
    token: string,
    id: string,
    payload: {
      nextStatus: DeliveryStatus;
      deliveredQuantities?: Record<string, number>;
      handoverNotes?: string;
      proofPhotoDataUrl?: string;
      failureReason?: string;
    }
  ) {
    return apiFetch<{ distribution: DistributionRecord }>(`/api/relief/distributions/${encodeURIComponent(id)}`, token, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
  confirmReceipt(
    token: string,
    distributionId: string,
    payload: { method: 'citizen_digital' | 'officer_offline'; notes?: string }
  ) {
    return apiFetch<{ confirmed: boolean }>(
      `/api/relief/distributions/${encodeURIComponent(distributionId)}/confirm`,
      token,
      { method: 'POST', body: JSON.stringify(payload) }
    );
  },
  toggleVerifyOrg(token: string, orgId: string) {
    return apiFetch<{ ok: boolean }>(`/api/relief/organizations/${encodeURIComponent(orgId)}/verify`, token, {
      method: 'POST',
    });
  },
  markNotificationsRead(token: string) {
    return apiFetch<{ ok: boolean }>('/api/relief/notifications/read', token, {
      method: 'POST',
    });
  },
  analyzeRequestAI(
    token: string,
    payload: {
      description: string;
      hazard?: string;
      familySize?: number;
      districtId?: string;
      upazila?: string;
      unionWardVillage?: string;
      contactNumber?: string;
      imageBase64?: string;
      imageMimeType?: string;
    }
  ) {
    return apiFetch<{ analysis: AIAnalysisSuggestion; visualCategoryHint?: string }>(
      '/api/relief/ai/analyze',
      token,
      { method: 'POST', body: JSON.stringify(payload) }
    );
  },
  generateReportAI(token: string, payload: { districtId?: string; language: 'en' | 'bn' }) {
    return apiFetch<{ reportText: string; generatedAt: string; source: string }>('/api/relief/ai/report', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
