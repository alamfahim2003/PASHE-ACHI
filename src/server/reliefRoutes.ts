import crypto from 'node:crypto';
import type { Express, Request, Response, NextFunction } from 'express';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { createInitialReliefState } from '../data/reliefSeedData.ts';
import { ALL_CATALOG_ITEMS } from '../data/reliefCatalog.ts';
import {
  analyzeReliefRequestDeterministic,
  canAllocateResources,
  canOfficerAccessDistrict,
  canVerifyRequests,
  commitResourceAllocation,
  computeReliefAnalytics,
  confirmBeneficiaryReceipt,
  createDistributionFromAllocation,
  projectRequestsForUser,
  recommendSmartAllocations,
  transitionReliefRequest,
  updateDistributionProgress,
} from '../lib/reliefEngine.ts';
import type {
  AssistanceCategoryId,
  AssistanceRequest,
  PortalRole,
  ReliefSystemState,
  ReliefUrgency,
  ReliefUserSession,
  ResourceInventoryItem,
  ResourceOffer,
} from '../types/relief';
import type { HazardId } from '../types/disaster';

interface StoredAccount {
  id: string;
  email: string;
  name: string;
  role: PortalRole;
  assignedDistrictIds: string[];
  organizationId?: string;
  organizationName?: string;
  phone?: string;
  districtId?: string;
  upazila?: string;
  familySize?: number;
  passwordSalt: string;
  passwordHash: string;
}

const ALL_DISTRICTS: Array<{ id: string; nameEn: string; nameBn: string }> = [
  { id: 'sylhet', nameEn: 'Sylhet Basin', nameBn: 'সিলেট অববাহিকা' },
  { id: 'kurigram', nameEn: 'Kurigram & Brahmaputra', nameBn: 'কুড়িগ্রাম ও ব্রহ্মপুত্র' },
  { id: 'sunamganj', nameEn: 'Sunamganj Haor', nameBn: 'সুনামগঞ্জ হাওর' },
  { id: 'coxsbazar', nameEn: "Cox's Bazar Coast", nameBn: 'কক্সবাজার উপকূল' },
  { id: 'bandarban', nameEn: 'Bandarban Hill Tracts', nameBn: 'বান্দরবান পার্বত্য অঞ্চল' },
  { id: 'chattogram', nameEn: 'Chattogram Coast & Port', nameBn: 'চট্টগ্রাম উপকূল ও বন্দর' },
  { id: 'khulna', nameEn: 'Khulna & Sundarbans', nameBn: 'খুলনা ও সুন্দরবন' },
  { id: 'dhaka', nameEn: 'Dhaka Metropolitan', nameBn: 'ঢাকা মহানগর' },
];

const DISTRICT_COORDS: Record<string, { lat: number; lng: number }> = {
  sylhet: { lat: 24.8949, lng: 91.8687 },
  kurigram: { lat: 25.8054, lng: 89.6362 },
  sunamganj: { lat: 25.0658, lng: 91.395 },
  coxsbazar: { lat: 21.4272, lng: 92.0058 },
  bandarban: { lat: 22.1953, lng: 92.2184 },
  chattogram: { lat: 22.3569, lng: 91.7832 },
  khulna: { lat: 22.8456, lng: 89.5403 },
  dhaka: { lat: 23.8103, lng: 90.4125 },
};

const SESSION_SECRET = process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

function hashPassword(password: string, salt?: string): { salt: string; hash: string } {
  const s = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, s, 64).toString('hex');
  return { salt: s, hash };
}

function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const actual = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHash, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function signToken(userId: string): string {
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, exp: Date.now() + 24 * 3_600_000 })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid?: string;
      exp?: number;
    };
    if (!parsed.uid || !parsed.exp || Date.now() > parsed.exp) return null;
    return parsed.uid;
  } catch {
    return null;
  }
}

function toPublicSession(account: StoredAccount): ReliefUserSession {
  return {
    id: account.id,
    email: account.email,
    name: account.name,
    role: account.role,
    assignedDistrictIds: [...account.assignedDistrictIds],
    organizationId: account.organizationId,
    organizationName: account.organizationName,
    phone: account.phone,
    districtId: account.districtId,
    upazila: account.upazila,
    familySize: account.familySize,
    authProvider: 'session',
  };
}

function createInitialAccounts(): { accounts: StoredAccount[]; adminConfiguredViaEnv: boolean } {
  const citizenCred = hashPassword(process.env.DEV_CITIZEN_PASSCODE?.trim() || 'Citizen@2026');
  const officerCred = hashPassword(process.env.DEV_OFFICER_PASSCODE?.trim() || 'Officer@2026');
  const ngoCred = hashPassword(process.env.DEV_NGO_PASSCODE?.trim() || 'NgoPartner@2026');
  const envAdminPasscode = process.env.ADMIN_PASSCODE?.trim() || '';
  const adminConfiguredViaEnv = envAdminPasscode.length > 0;
  const adminCred = adminConfiguredViaEnv ? hashPassword(envAdminPasscode) : { salt: '', hash: '' };

  return {
    adminConfiguredViaEnv,
    accounts: [
      {
        id: 'usr-citizen-1',
        email: 'citizen@pasheachi.org.bd',
        name: 'Rahima Begum',
        role: 'citizen',
        assignedDistrictIds: [],
        phone: '01712345601',
        districtId: 'sunamganj',
        upazila: 'Tahirpur',
        familySize: 5,
        passwordSalt: citizenCred.salt,
        passwordHash: citizenCred.hash,
      },
      {
        id: 'usr-officer-1',
        email: 'officer.sunamganj@pasheachi.org.bd',
        name: 'Md. Kamrul Hasan (DRO Sunamganj)',
        role: 'district_officer',
        assignedDistrictIds: ['sunamganj', 'sylhet'],
        districtId: 'sunamganj',
        organizationId: 'org-district-sunamganj',
        organizationName: 'Sunamganj District Relief Warehouse (DDM)',
        passwordSalt: officerCred.salt,
        passwordHash: officerCred.hash,
      },
      {
        id: 'usr-ngo-1',
        email: 'ngo@pasheachi.org.bd',
        name: 'Farhana Akter (Shohojogi NGO)',
        role: 'ngo',
        assignedDistrictIds: [],
        organizationId: 'org-shohojogi-ngo',
        organizationName: 'Shohojogi Relief Foundation (NGO)',
        passwordSalt: ngoCred.salt,
        passwordHash: ngoCred.hash,
      },
      {
        id: 'usr-admin-1',
        email: 'admin@pasheachi.org.bd',
        name: 'National Relief Director',
        role: 'super_admin',
        assignedDistrictIds: ALL_DISTRICTS.map((d) => d.id),
        passwordSalt: adminCred.salt,
        passwordHash: adminCred.hash,
      },
    ],
  };
}

interface AuthedRequest extends Request {
  reliefUser?: ReliefUserSession;
}

export function registerReliefRoutes(
  app: Express,
  createGeminiClient: () => GoogleGenAI | null,
  checkRateLimit: (ip: string, limit?: number, windowMs?: number) => boolean
): { resolveUserFromRequest: (req: Request) => ReliefUserSession | null } {
  const initialAuth = createInitialAccounts();
  const accounts: StoredAccount[] = initialAuth.accounts;
  const adminConfiguredViaEnv = initialAuth.adminConfiguredViaEnv;
  let adminClaimed = adminConfiguredViaEnv;
  let reliefState: ReliefSystemState = createInitialReliefState();

  function findAccountById(id: string): StoredAccount | undefined {
    return accounts.find((a) => a.id === id);
  }

  function resolveUserFromRequest(req: Request): ReliefUserSession | null {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.slice(7).trim();
    const uid = verifyToken(token);
    if (!uid) return null;
    const account = findAccountById(uid);
    return account ? toPublicSession(account) : null;
  }

  function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
    const user = resolveUserFromRequest(req);
    if (!user) {
      return res.status(401).json({ error: 'Authentication required. Please sign in to a relief portal role.' });
    }
    req.reliefUser = user;
    return next();
  }

  // --- Auth Endpoints ---

  app.get('/api/auth/admin-status', (_req, res) => {
    return res.json({
      configuredViaEnv: adminConfiguredViaEnv,
      claimed: adminClaimed,
    });
  });

  app.post('/api/auth/admin-claim', (req, res) => {
    const ip = req.ip || 'local';
    if (!checkRateLimit(`admin-claim:${ip}`, 10, 60_000)) {
      return res.status(429).json({ error: 'Too many setup attempts. Wait a moment.' });
    }
    if (adminConfiguredViaEnv || adminClaimed) {
      return res.status(409).json({
        error: 'Super Admin passcode is already configured. Sign in with your admin passcode.',
      });
    }
    const { password } = req.body ?? {};
    if (typeof password !== 'string' || password.trim().length < 5) {
      return res.status(400).json({
        error: 'Choose a Super Admin passcode of at least 5 characters (12+ characters recommended for production).',
      });
    }
    const adminAccount = accounts.find((a) => a.role === 'super_admin');
    if (!adminAccount) {
      return res.status(500).json({ error: 'Super Admin account not initialized.' });
    }
    const cred = hashPassword(password.trim());
    adminAccount.passwordSalt = cred.salt;
    adminAccount.passwordHash = cred.hash;
    adminClaimed = true;

    const session = toPublicSession(adminAccount);
    const token = signToken(adminAccount.id);
    reliefState.auditLogs.unshift({
      id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      actorId: adminAccount.id,
      actorName: adminAccount.name,
      actorRole: adminAccount.role,
      action: 'FIRST_RUN_ADMIN_CLAIMED',
      entityType: 'auth',
      entityId: adminAccount.id,
      details: 'First-run Super Admin passcode claimed and securely hashed on server.',
    });
    return res.status(201).json({ token, user: session });
  });

  app.post('/api/auth/login', (req, res) => {
    const ip = req.ip || 'local';
    if (!checkRateLimit(`login:${ip}`, 30, 60_000)) {
      return res.status(429).json({ error: 'Too many login attempts. Wait a moment.' });
    }
    const { email, password } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ error: 'Email and password are required.' });
    }
    const normalizedEmail = email.trim().toLowerCase();
    const account = accounts.find((a) => a.email.toLowerCase() === normalizedEmail);
    if (account?.role === 'super_admin' && !adminClaimed) {
      return res.status(403).json({
        error: 'Super Admin passcode is not set yet. Use First-Run Admin Setup in the login dialog or configure ADMIN_PASSCODE in Settings -> Secrets.',
      });
    }
    if (!account || !account.passwordHash || !verifyPassword(password, account.passwordSalt, account.passwordHash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const session = toPublicSession(account);
    const token = signToken(account.id);
    reliefState.auditLogs.unshift({
      id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      actorId: session.id,
      actorName: session.name,
      actorRole: session.role,
      action: 'PORTAL_LOGIN',
      entityType: 'auth',
      entityId: session.id,
      details: `Authenticated as ${session.role}`,
    });

    return res.json({ token, user: session });
  });

  app.post('/api/auth/register', (req, res) => {
    const ip = req.ip || 'local';
    if (!checkRateLimit(`reg:${ip}`, 15, 60_000)) {
      return res.status(429).json({ error: 'Too many registration requests.' });
    }
    const { name, email, password, phone, districtId, upazila, familySize, accountType, organizationName } = req.body ?? {};
    if (typeof name !== 'string' || name.trim().length < 2 || name.length > 100) {
      return res.status(400).json({ error: 'Valid full name is required.' });
    }
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return res.status(400).json({ error: 'Valid email address is required.' });
    }
    if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (accounts.some((a) => a.email.toLowerCase() === normalizedEmail)) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    // Security: self-registration can ONLY create 'citizen' or 'ngo' partner accounts, never officer/admin
    const role: PortalRole = accountType === 'ngo' ? 'ngo' : 'citizen';
    const { salt, hash } = hashPassword(password);
    let orgId: string | undefined;
    let orgName: string | undefined;

    if (role === 'ngo') {
      orgId = `org-${Date.now().toString().slice(-6)}`;
      orgName = typeof organizationName === 'string' && organizationName.trim().length >= 2
        ? organizationName.trim().slice(0, 120)
        : `${name.trim()} Relief Group`;
      reliefState.organizations.unshift({
        id: orgId,
        name: orgName,
        type: 'NGO',
        verified: false, // Requires admin verification
        headquartersDistrictId: typeof districtId === 'string' && DISTRICT_COORDS[districtId] ? districtId : 'dhaka',
        contactEmail: normalizedEmail,
        operatingDistrictIds: [typeof districtId === 'string' && DISTRICT_COORDS[districtId] ? districtId : 'dhaka'],
        createdAt: new Date().toISOString(),
      });
    }

    const newAccount: StoredAccount = {
      id: `usr-${role}-${Date.now().toString().slice(-6)}`,
      email: normalizedEmail,
      name: name.trim(),
      role,
      assignedDistrictIds: [],
      organizationId: orgId,
      organizationName: orgName,
      phone: typeof phone === 'string' ? phone.trim().slice(0, 20) : undefined,
      districtId: typeof districtId === 'string' && DISTRICT_COORDS[districtId] ? districtId : 'sunamganj',
      upazila: typeof upazila === 'string' ? upazila.trim().slice(0, 80) : undefined,
      familySize: typeof familySize === 'number' && familySize >= 1 && familySize <= 30 ? Math.floor(familySize) : 4,
      passwordSalt: salt,
      passwordHash: hash,
    };

    accounts.push(newAccount);
    const session = toPublicSession(newAccount);
    const token = signToken(newAccount.id);

    return res.status(201).json({ token, user: session });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    return res.json({ user: req.reliefUser });
  });

  // --- Role-Scoped Relief State ---

  app.get('/api/relief/state', requireAuth, (req: AuthedRequest, res) => {
    const user = req.reliefUser!;

    // Determine NGO-assigned request IDs strictly from their own assigned distributions
    const ngoDistributions =
      user.role === 'ngo'
        ? reliefState.distributions.filter((d) => d.assignedOrganizationId === user.organizationId)
        : user.role === 'district_officer'
          ? reliefState.distributions.filter((d) => user.assignedDistrictIds.includes(d.districtId))
          : user.role === 'citizen'
            ? reliefState.distributions.filter((d) => {
                const reqMatch = reliefState.requests.find((r) => r.id === d.requestId);
                return reqMatch?.citizenUserId === user.id;
              })
            : reliefState.distributions;

    const ngoReqIds = new Set(ngoDistributions.map((d) => d.requestId));
    const projectedRequests = projectRequestsForUser(reliefState.requests, user, ngoReqIds);

    const scopedInventory =
      user.role === 'district_officer'
        ? reliefState.inventory.filter(
            (i) => user.assignedDistrictIds.includes(i.districtId) || i.districtId === 'dhaka'
          )
        : user.role === 'ngo'
          ? reliefState.inventory.filter((i) => i.organizationId === user.organizationId)
          : user.role === 'citizen'
            ? []
            : reliefState.inventory;

    const scopedOffers =
      user.role === 'ngo'
        ? reliefState.offers.filter((o) => o.organizationId === user.organizationId)
        : user.role === 'citizen'
          ? []
          : reliefState.offers;

    const scopedAllocations =
      user.role === 'district_officer'
        ? reliefState.allocations.filter((a) => user.assignedDistrictIds.includes(a.districtId))
        : user.role === 'ngo'
          ? reliefState.allocations.filter((a) => a.items.some((i) => i.organizationId === user.organizationId))
          : user.role === 'citizen'
            ? reliefState.allocations.filter((a) => projectedRequests.some((r) => r.id === a.requestId))
            : reliefState.allocations;

    const scopedNotifications = reliefState.notifications.filter((n) => {
      if (n.targetUserId && n.targetUserId === user.id) return true;
      if (n.targetRole === 'all') return true;
      if (n.targetRole === user.role) {
        if (user.role === 'district_officer' && n.targetDistrictId) {
          return user.assignedDistrictIds.includes(n.targetDistrictId);
        }
        if (user.role === 'citizen' && n.targetUserId && n.targetUserId !== user.id) return false;
        return true;
      }
      return false;
    });

    const scopedAuditLogs =
      user.role === 'super_admin'
        ? reliefState.auditLogs
        : user.role === 'district_officer'
          ? reliefState.auditLogs.filter((l) => !l.districtId || user.assignedDistrictIds.includes(l.districtId))
          : reliefState.auditLogs.filter((l) => l.actorId === user.id);

    const analytics = computeReliefAnalytics(reliefState, ALL_DISTRICTS);
    const recommendations =
      user.role === 'district_officer'
        ? user.assignedDistrictIds.flatMap((dId) =>
            recommendSmartAllocations(reliefState.requests, reliefState.inventory, dId)
          )
        : user.role === 'super_admin'
          ? recommendSmartAllocations(reliefState.requests, reliefState.inventory)
          : [];

    // Aggregated district clusters for Relief Operations Map (privacy-safe)
    const mapClusters = ALL_DISTRICTS.map((d) => {
      const distReqs = reliefState.requests.filter((r) => r.districtId === d.id && r.status !== 'Rejected');
      const verifiedCount = distReqs.filter((r) => !['Submitted', 'Under Review', 'Additional Information Required'].includes(r.status)).length;
      const criticalCount = distReqs.filter((r) => (r.verifiedUrgency || r.urgency) === 'CRITICAL' && r.fulfillmentState !== 'Fulfilled').length;
      const categoriesNeeded = Array.from(new Set(distReqs.flatMap((r) => r.items.map((i) => i.category))));
      const warehouseUnits = reliefState.inventory
        .filter((i) => i.districtId === d.id)
        .reduce((s, i) => s + i.availableQty, 0);
      const completedDistributions = reliefState.distributions.filter(
        (dist) => dist.districtId === d.id && (dist.status === 'Delivered' || dist.status === 'Partially Delivered')
      ).length;
      const activeDeliveries = reliefState.distributions.filter(
        (dist) => dist.districtId === d.id && ['Assigned', 'Dispatched', 'In Transit'].includes(dist.status)
      ).length;
      return {
        districtId: d.id,
        nameEn: d.nameEn,
        nameBn: d.nameBn,
        lat: DISTRICT_COORDS[d.id].lat,
        lng: DISTRICT_COORDS[d.id].lng,
        totalRequests: distReqs.length,
        verifiedRequests: verifiedCount,
        criticalNeeds: criticalCount,
        categoriesNeeded,
        warehouseUnits,
        activeDeliveries,
        completedDistributions,
      };
    });

    return res.json({
      user,
      state: {
        organizations: reliefState.organizations,
        requests: projectedRequests,
        inventory: scopedInventory,
        offers: scopedOffers,
        allocations: scopedAllocations,
        distributions: ngoDistributions,
        notifications: scopedNotifications,
        auditLogs: scopedAuditLogs,
      },
      analytics,
      recommendations,
      mapClusters,
      usersSummary:
        user.role === 'super_admin'
          ? accounts.map((a) => ({
              id: a.id,
              name: a.name,
              email: a.email,
              role: a.role,
              assignedDistrictIds: a.assignedDistrictIds,
              organizationName: a.organizationName,
            }))
          : undefined,
    });
  });

  // --- Citizen Assistance Request Submission & Update ---

  app.post('/api/relief/requests', requireAuth, (req: AuthedRequest, res) => {
    const user = req.reliefUser!;
    const body = req.body ?? {};
    const {
      citizenName,
      contactNumber,
      districtId,
      upazila,
      unionWardVillage,
      lat,
      lng,
      locationConsent,
      hazard,
      familySize,
      vulnerableMembers,
      description,
      urgency,
      items,
      photos,
      voiceTranscript,
    } = body;

    if (typeof citizenName !== 'string' || citizenName.trim().length < 2 || citizenName.length > 120) {
      return res.status(400).json({ error: 'Citizen full name is required.' });
    }
    if (typeof contactNumber !== 'string' || contactNumber.replace(/\D/g, '').length < 8) {
      return res.status(400).json({ error: 'Valid contact phone number is required.' });
    }
    if (typeof districtId !== 'string' || !DISTRICT_COORDS[districtId]) {
      return res.status(400).json({ error: 'Valid Bangladesh district is required.' });
    }
    if (typeof description !== 'string' || description.trim().length < 10 || description.length > 2000) {
      return res.status(400).json({ error: 'Situation description must be 10–2000 characters.' });
    }
    if (!Array.isArray(items) || items.length === 0 || items.length > 20) {
      return res.status(400).json({ error: 'Select at least one required assistance item.' });
    }

    const districtMeta = ALL_DISTRICTS.find((d) => d.id === districtId)!;
    const baseCoord = DISTRICT_COORDS[districtId];
    const safeLat = typeof lat === 'number' && lat >= 20 && lat <= 27 ? lat : baseCoord.lat;
    const safeLng = typeof lng === 'number' && lng >= 88 && lng <= 93 ? lng : baseCoord.lng;
    const safeHazard: HazardId = ['flood', 'cyclone', 'earthquake', 'landslide', 'fire'].includes(hazard)
      ? hazard
      : 'flood';
    const safeUrgency: ReliefUrgency = ['CRITICAL', 'HIGH', 'MODERATE', 'LOW'].includes(urgency)
      ? urgency
      : 'HIGH';
    const safeFamily = typeof familySize === 'number' && familySize >= 1 && familySize <= 40 ? Math.floor(familySize) : 4;

    const sanitizedItems = items.map((it: any, idx: number) => {
      const catDef = ALL_CATALOG_ITEMS.find((c) => c.itemCode === it.itemCode);
      const validCat: AssistanceCategoryId = [
        'food_nutrition',
        'drinking_water',
        'medical',
        'shelter_clothing',
        'rescue_emergency',
        'family_special',
      ].includes(it.category)
        ? it.category
        : catDef?.category || 'food_nutrition';
      return {
        id: `ri-${Date.now()}-${idx}`,
        category: validCat,
        itemCode: typeof it.itemCode === 'string' && it.itemCode.trim() ? it.itemCode.trim().slice(0, 50) : 'custom_item',
        itemName: typeof it.itemName === 'string' && it.itemName.trim() ? it.itemName.trim().slice(0, 100) : catDef?.nameEn || 'Custom Relief Item',
        requestedQty: Math.max(1, Math.min(500, Math.floor(Number(it.requestedQty) || 1))),
        approvedQty: 0,
        allocatedQty: 0,
        deliveredQty: 0,
        unit: typeof it.unit === 'string' && it.unit.trim() ? it.unit.trim().slice(0, 30) : catDef?.defaultUnit || 'units',
        priority: ['CRITICAL', 'HIGH', 'MODERATE', 'LOW'].includes(it.priority) ? it.priority : safeUrgency,
        notes: typeof it.notes === 'string' ? it.notes.trim().slice(0, 200) : undefined,
      };
    });

    const sanitizedPhotos = Array.isArray(photos)
      ? photos
          .slice(0, 4)
          .filter(
            (p: any) =>
              typeof p?.dataUrl === 'string' &&
              /^data:image\/(jpeg|png|webp);base64,/.test(p.dataUrl) &&
              p.dataUrl.length < 3_500_000
          )
          .map((p: any, idx: number) => ({
            id: `ph-${Date.now()}-${idx}`,
            dataUrl: p.dataUrl,
            caption: typeof p.caption === 'string' ? p.caption.trim().slice(0, 140) : 'Citizen submitted photo',
            uploadedAt: new Date().toISOString(),
            aiVisualCategory: typeof p.aiVisualCategory === 'string' ? p.aiVisualCategory.slice(0, 60) : undefined,
            isPrivate: true as const,
          }))
      : [];

    const aiSuggestion = analyzeReliefRequestDeterministic(
      {
        description: description.trim(),
        hazard: safeHazard,
        familySize: safeFamily,
        items: sanitizedItems,
        contactNumber: contactNumber.trim(),
        districtId,
        upazila: typeof upazila === 'string' ? upazila.trim() : '',
        unionWardVillage: typeof unionWardVillage === 'string' ? unionWardVillage.trim() : '',
        photosCount: sanitizedPhotos.length,
      },
      reliefState.requests
    );

    const nowIso = new Date().toISOString();
    const prefix = districtId.slice(0, 3).toUpperCase();
    const seq = 200 + reliefState.requests.length + 1;
    const newReq: AssistanceRequest = {
      id: `REQ-${prefix}-2026-${seq}`,
      citizenUserId: user.id,
      citizenName: citizenName.trim(),
      contactNumber: contactNumber.trim(),
      districtId,
      districtName: districtMeta.nameEn,
      upazila: typeof upazila === 'string' && upazila.trim() ? upazila.trim().slice(0, 80) : `${districtMeta.nameEn} Sadar`,
      unionWardVillage: typeof unionWardVillage === 'string' && unionWardVillage.trim() ? unionWardVillage.trim().slice(0, 120) : 'Ward 1',
      lat: safeLat,
      lng: safeLng,
      locationConsent: Boolean(locationConsent),
      hazard: safeHazard,
      familySize: safeFamily,
      vulnerableMembers: {
        infants: Math.max(0, Math.min(10, Math.floor(Number(vulnerableMembers?.infants) || 0))),
        elderly: Math.max(0, Math.min(10, Math.floor(Number(vulnerableMembers?.elderly) || 0))),
        disabledOrMedical: Math.max(0, Math.min(10, Math.floor(Number(vulnerableMembers?.disabledOrMedical) || 0))),
      },
      description: description.trim(),
      urgency: safeUrgency,
      items: sanitizedItems,
      photos: sanitizedPhotos,
      voiceTranscript: typeof voiceTranscript === 'string' ? voiceTranscript.trim().slice(0, 1000) : undefined,
      status: 'Submitted',
      fulfillmentState: 'Unfulfilled',
      aiSuggestion,
      duplicateFlag: aiSuggestion.potentialDuplicateIds.length > 0,
      duplicateOfId: aiSuggestion.potentialDuplicateIds[0],
      verificationHistory: [
        {
          id: `vh-${Date.now()}`,
          timestamp: nowIso,
          actorId: user.id,
          actorName: user.name,
          actorRole: user.role,
          previousStatus: 'Submitted',
          newStatus: 'Submitted',
          reason: 'Citizen submitted assistance request',
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    reliefState = {
      ...reliefState,
      requests: [newReq, ...reliefState.requests],
      notifications: [
        {
          id: `ntf-${Date.now()}-c`,
          targetRole: 'citizen',
          targetUserId: user.id,
          targetDistrictId: districtId,
          titleEn: `Request Received (${newReq.id})`,
          titleBn: `আবেদন গৃহীত হয়েছে (${newReq.id})`,
          bodyEn: 'Your assistance request has been received and queued for District Relief Officer verification.',
          bodyBn: 'আপনার সহায়তার আবেদন জমা হয়েছে এবং জেলা ত্রাণ কর্মকর্তার যাচাইকরণের জন্য অপেক্ষমাণ।',
          severity: 'info',
          relatedRequestId: newReq.id,
          read: false,
          createdAt: nowIso,
        },
        {
          id: `ntf-${Date.now()}-o`,
          targetRole: 'district_officer',
          targetDistrictId: districtId,
          titleEn: `${safeUrgency === 'CRITICAL' ? 'CRITICAL ' : ''}New Relief Request (${newReq.id})`,
          titleBn: `নতুন ত্রাণ আবেদন (${newReq.id})`,
          bodyEn: `${newReq.upazila}: Family of ${newReq.familySize} requesting ${sanitizedItems.map((i) => i.itemName).join(', ')}.`,
          bodyBn: `${newReq.upazila}: ${newReq.familySize} সদস্যের পরিবারের জন্য নতুন আবেদন জমা হয়েছে।`,
          severity: safeUrgency === 'CRITICAL' ? 'critical' : 'warning',
          relatedRequestId: newReq.id,
          read: false,
          createdAt: nowIso,
        },
        ...reliefState.notifications,
      ],
      auditLogs: [
        {
          id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: nowIso,
          actorId: user.id,
          actorName: user.name,
          actorRole: user.role,
          action: 'REQUEST_SUBMITTED',
          entityType: 'request',
          entityId: newReq.id,
          districtId,
          details: `Submitted ${sanitizedItems.length} requested items (${safeUrgency}) in ${newReq.upazila}`,
        },
        ...reliefState.auditLogs,
      ],
    };

    return res.status(201).json({ request: newReq });
  });

  // --- Request Verification / Citizen Update ---

  app.patch('/api/relief/requests/:id', requireAuth, (req: AuthedRequest, res) => {
    const user = req.reliefUser!;
    const reqId = req.params.id;
    const target = reliefState.requests.find((r) => r.id === reqId);
    if (!target) return res.status(404).json({ error: 'Assistance request not found.' });

    const { action, nextStatus, reason, notes, verifiedUrgency, approvedQuantities, duplicateFlag, verificationVisitAssignedTo, updatedDescription } =
      req.body ?? {};

    // Citizen updating their own open request when circumstances change
    if (action === 'citizen_update') {
      if (user.role !== 'citizen' || target.citizenUserId !== user.id) {
        return res.status(403).json({ error: 'Only the requesting citizen can update their situation notes.' });
      }
      if (typeof updatedDescription !== 'string' || updatedDescription.trim().length < 5) {
        return res.status(400).json({ error: 'Updated description is required.' });
      }
      const nowIso = new Date().toISOString();
      const updatedReq: AssistanceRequest = {
        ...target,
        description: `${target.description}\n[Citizen Update ${nowIso.slice(0, 10)}]: ${updatedDescription.trim().slice(0, 600)}`,
        status: target.status === 'Additional Information Required' ? 'Under Review' : target.status,
        updatedAt: nowIso,
        verificationHistory: [
          {
            id: `vh-${Date.now()}`,
            timestamp: nowIso,
            actorId: user.id,
            actorName: user.name,
            actorRole: user.role,
            previousStatus: target.status,
            newStatus: target.status === 'Additional Information Required' ? 'Under Review' : target.status,
            reason: 'Citizen updated situation details',
            notes: updatedDescription.trim().slice(0, 300),
          },
          ...target.verificationHistory,
        ],
      };
      reliefState = {
        ...reliefState,
        requests: reliefState.requests.map((r) => (r.id === reqId ? updatedReq : r)),
      };
      return res.json({ request: updatedReq });
    }

    // Officer / Admin verification transition
    if (!nextStatus || typeof nextStatus !== 'string') {
      return res.status(400).json({ error: 'nextStatus is required.' });
    }
    const result = transitionReliefRequest(
      target,
      nextStatus as any,
      user,
      typeof reason === 'string' ? reason : `Updated to ${nextStatus}`,
      {
        notes: typeof notes === 'string' ? notes : undefined,
        verifiedUrgency: ['CRITICAL', 'HIGH', 'MODERATE', 'LOW'].includes(verifiedUrgency) ? verifiedUrgency : undefined,
        approvedQuantities: typeof approvedQuantities === 'object' && approvedQuantities ? approvedQuantities : undefined,
        duplicateFlag: typeof duplicateFlag === 'boolean' ? duplicateFlag : undefined,
        verificationVisitAssignedTo:
          typeof verificationVisitAssignedTo === 'string' ? verificationVisitAssignedTo.trim().slice(0, 100) : undefined,
      }
    );

    if (!result.ok) {
      return res.status(403).json({ error: result.error });
    }

    const nowIso = new Date().toISOString();
    const citizenNotif = {
      id: `ntf-${Date.now()}-v`,
      targetRole: 'citizen' as const,
      targetUserId: target.citizenUserId,
      targetDistrictId: target.districtId,
      titleEn: `Request ${target.id}: ${result.request.status}`,
      titleBn: `আবেদন ${target.id}: ${result.request.status}`,
      bodyEn: typeof reason === 'string' && reason.trim() ? reason.trim() : `Status changed to ${result.request.status}.`,
      bodyBn: typeof reason === 'string' && reason.trim() ? reason.trim() : `আবেদনের অবস্থা পরিবর্তিত হয়েছে: ${result.request.status}।`,
      severity:
        result.request.status === 'Approved'
          ? ('success' as const)
          : result.request.status === 'Rejected' || result.request.status === 'Additional Information Required'
            ? ('warning' as const)
            : ('info' as const),
      relatedRequestId: target.id,
      read: false,
      createdAt: nowIso,
    };

    reliefState = {
      ...reliefState,
      requests: reliefState.requests.map((r) => (r.id === reqId ? result.request : r)),
      notifications: [citizenNotif, ...reliefState.notifications],
      auditLogs: [result.auditLog, ...reliefState.auditLogs],
    };

    return res.json({ request: result.request });
  });

  // --- Inventory & NGO Resource Offers ---

  app.post('/api/relief/inventory', requireAuth, (req: AuthedRequest, res) => {
    const user = req.reliefUser!;
    if (!canVerifyRequests(user.role)) {
      return res.status(403).json({ error: 'Only District Relief Officers or Super Admins can add warehouse stock.' });
    }
    const { districtId, warehouseLocation, itemCode, quantity, notes } = req.body ?? {};
    if (typeof districtId !== 'string' || !DISTRICT_COORDS[districtId]) {
      return res.status(400).json({ error: 'Valid districtId is required.' });
    }
    if (user.role === 'district_officer' && !canOfficerAccessDistrict(user, districtId)) {
      return res.status(403).json({ error: 'Not authorized to manage inventory for this district.' });
    }
    const qty = Math.floor(Number(quantity));
    if (!Number.isFinite(qty) || qty <= 0 || qty > 50000) {
      return res.status(400).json({ error: 'Quantity must be between 1 and 50,000.' });
    }
    const catItem = ALL_CATALOG_ITEMS.find((c) => c.itemCode === itemCode);
    if (!catItem) return res.status(400).json({ error: 'Valid catalog itemCode is required.' });

    const nowIso = new Date().toISOString();
    const newInv: ResourceInventoryItem = {
      id: `inv-${Date.now().toString().slice(-6)}`,
      organizationId: user.organizationId || 'org-district-sunamganj',
      organizationName: user.organizationName || 'District Relief Warehouse (DDM)',
      districtId,
      warehouseLocation:
        typeof warehouseLocation === 'string' && warehouseLocation.trim()
          ? warehouseLocation.trim().slice(0, 120)
          : `${districtId.toUpperCase()} Central Store`,
      category: catItem.category,
      itemCode: catItem.itemCode,
      itemName: catItem.nameEn,
      totalQty: qty,
      reservedQty: 0,
      availableQty: qty,
      unit: catItem.defaultUnit,
      lastUpdated: nowIso,
    };

    reliefState = {
      ...reliefState,
      inventory: [newInv, ...reliefState.inventory],
      auditLogs: [
        {
          id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: nowIso,
          actorId: user.id,
          actorName: user.name,
          actorRole: user.role,
          action: 'INVENTORY_ADDED',
          entityType: 'inventory',
          entityId: newInv.id,
          districtId,
          details: `Added ${qty} ${catItem.defaultUnit} of ${catItem.nameEn} at ${newInv.warehouseLocation}${notes ? ` (${String(notes).slice(0, 80)})` : ''}`,
        },
        ...reliefState.auditLogs,
      ],
    };

    return res.status(201).json({ inventoryItem: newInv });
  });

  app.post('/api/relief/offers', requireAuth, (req: AuthedRequest, res) => {
    const user = req.reliefUser!;
    if (user.role !== 'ngo' && user.role !== 'super_admin') {
      return res.status(403).json({ error: 'Only verified NGOs / Donor organizations can submit resource offers.' });
    }
    const { districtId, warehouseLocation, itemCode, quantity, availability, notes } = req.body ?? {};
    if (typeof districtId !== 'string' || !DISTRICT_COORDS[districtId]) {
      return res.status(400).json({ error: 'Valid districtId is required.' });
    }
    const qty = Math.floor(Number(quantity));
    if (!Number.isFinite(qty) || qty <= 0 || qty > 50000) {
      return res.status(400).json({ error: 'Quantity must be between 1 and 50,000.' });
    }
    const catItem = ALL_CATALOG_ITEMS.find((c) => c.itemCode === itemCode);
    if (!catItem) return res.status(400).json({ error: 'Valid catalog itemCode is required.' });

    const nowIso = new Date().toISOString();
    const orgId = user.organizationId || 'org-shohojogi-ngo';
    const orgName = user.organizationName || 'Verified Relief Partner';
    const loc =
      typeof warehouseLocation === 'string' && warehouseLocation.trim()
        ? warehouseLocation.trim().slice(0, 120)
        : `${districtId.toUpperCase()} Partner Depot`;
    const invId = `inv-ngo-${Date.now().toString().slice(-6)}`;

    const invItem: ResourceInventoryItem = {
      id: invId,
      organizationId: orgId,
      organizationName: orgName,
      districtId,
      warehouseLocation: loc,
      category: catItem.category,
      itemCode: catItem.itemCode,
      itemName: catItem.nameEn,
      totalQty: qty,
      reservedQty: 0,
      availableQty: qty,
      unit: catItem.defaultUnit,
      lastUpdated: nowIso,
    };

    const offer: ResourceOffer = {
      id: `OFF-${Date.now().toString().slice(-6)}`,
      organizationId: orgId,
      organizationName: orgName,
      districtId,
      warehouseLocation: loc,
      category: catItem.category,
      itemCode: catItem.itemCode,
      itemName: catItem.nameEn,
      quantity: qty,
      remainingQty: qty,
      unit: catItem.defaultUnit,
      availability: ['Ready for Dispatch', 'Available in 24h', 'On Standby'].includes(availability)
        ? availability
        : 'Ready for Dispatch',
      status: 'Available',
      notes: typeof notes === 'string' ? notes.trim().slice(0, 240) : undefined,
      inventoryItemId: invId,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    reliefState = {
      ...reliefState,
      inventory: [invItem, ...reliefState.inventory],
      offers: [offer, ...reliefState.offers],
      notifications: [
        {
          id: `ntf-${Date.now()}-ngo`,
          targetRole: 'district_officer',
          targetDistrictId: districtId,
          titleEn: `New NGO Supply Offer (${offer.id})`,
          titleBn: `নতুন এনজিও ত্রাণ প্রস্তাব (${offer.id})`,
          bodyEn: `${orgName} offered ${qty} ${catItem.defaultUnit} of ${catItem.nameEn} in ${loc}.`,
          bodyBn: `${orgName} ${qty} ${catItem.defaultUnit} ${catItem.nameBn} সরবরাহের প্রস্তাব দিয়েছে।`,
          severity: 'success',
          read: false,
          createdAt: nowIso,
        },
        ...reliefState.notifications,
      ],
      auditLogs: [
        {
          id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: nowIso,
          actorId: user.id,
          actorName: user.name,
          actorRole: user.role,
          action: 'NGO_OFFER_SUBMITTED',
          entityType: 'offer',
          entityId: offer.id,
          districtId,
          details: `${orgName} offered ${qty} ${catItem.defaultUnit} ${catItem.nameEn} (${offer.availability})`,
        },
        ...reliefState.auditLogs,
      ],
    };

    return res.status(201).json({ offer, inventoryItem: invItem });
  });

  // --- Human-Approved Resource Allocation ---

  app.post('/api/relief/allocations', requireAuth, (req: AuthedRequest, res) => {
    const user = req.reliefUser!;
    if (!canAllocateResources(user.role)) {
      return res.status(403).json({ error: 'Only District Relief Officers or Super Admins can approve allocations.' });
    }
    const { requestId, lines, reason } = req.body ?? {};
    if (typeof requestId !== 'string' || !Array.isArray(lines)) {
      return res.status(400).json({ error: 'requestId and lines array are required.' });
    }

    const result = commitResourceAllocation(
      reliefState,
      {
        requestId,
        lines,
        reason: typeof reason === 'string' ? reason : 'Coordinator approved smart allocation',
      },
      user
    );

    if (!result.ok) {
      return res.status(400).json({ error: result.error });
    }

    reliefState = result.state;
    return res.status(201).json({ allocation: result.allocation });
  });

  // --- Distribution & Delivery Tracking ---

  app.post('/api/relief/distributions', requireAuth, (req: AuthedRequest, res) => {
    const user = req.reliefUser!;
    const { allocationId, assignedResponderName, expectedDeliveryHours } = req.body ?? {};
    if (typeof allocationId !== 'string') {
      return res.status(400).json({ error: 'allocationId is required.' });
    }
    const result = createDistributionFromAllocation(
      reliefState,
      {
        allocationId,
        assignedResponderName: typeof assignedResponderName === 'string' ? assignedResponderName : 'District Field Team',
        expectedDeliveryHours: typeof expectedDeliveryHours === 'number' ? expectedDeliveryHours : 6,
      },
      user
    );
    if (!result.ok) {
      return res.status(400).json({ error: result.error });
    }
    reliefState = result.state;
    return res.status(201).json({ distribution: result.distribution });
  });

  app.patch('/api/relief/distributions/:id', requireAuth, (req: AuthedRequest, res) => {
    const user = req.reliefUser!;
    const { nextStatus, deliveredQuantities, handoverNotes, proofPhotoDataUrl, failureReason } = req.body ?? {};
    if (typeof nextStatus !== 'string') {
      return res.status(400).json({ error: 'nextStatus is required.' });
    }
    const safePhoto =
      typeof proofPhotoDataUrl === 'string' &&
      /^data:image\/(jpeg|png|webp);base64,/.test(proofPhotoDataUrl) &&
      proofPhotoDataUrl.length < 3_500_000
        ? proofPhotoDataUrl
        : undefined;

    const result = updateDistributionProgress(
      reliefState,
      {
        distributionId: req.params.id,
        nextStatus: nextStatus as any,
        deliveredQuantities: typeof deliveredQuantities === 'object' ? deliveredQuantities : undefined,
        handoverNotes: typeof handoverNotes === 'string' ? handoverNotes : undefined,
        proofPhotoDataUrl: safePhoto,
        failureReason: typeof failureReason === 'string' ? failureReason : undefined,
      },
      user
    );
    if (!result.ok) {
      return res.status(400).json({ error: result.error });
    }
    reliefState = result.state;
    return res.json({ distribution: result.distribution });
  });

  app.post('/api/relief/distributions/:id/confirm', requireAuth, (req: AuthedRequest, res) => {
    const user = req.reliefUser!;
    const { method, notes } = req.body ?? {};
    const safeMethod = method === 'officer_offline' ? 'officer_offline' : 'citizen_digital';
    const result = confirmBeneficiaryReceipt(
      reliefState,
      {
        distributionId: req.params.id,
        method: safeMethod,
        notes: typeof notes === 'string' ? notes : undefined,
      },
      user
    );
    if (!result.ok) {
      return res.status(400).json({ error: result.error });
    }
    reliefState = result.state;
    return res.json({ confirmed: true });
  });

  app.post('/api/relief/organizations/:id/verify', requireAuth, (req: AuthedRequest, res) => {
    const user = req.reliefUser!;
    if (user.role !== 'super_admin') {
      return res.status(403).json({ error: 'Only Super Admins can verify relief organizations.' });
    }
    const orgId = req.params.id;
    const org = reliefState.organizations.find((o) => o.id === orgId);
    if (!org) return res.status(404).json({ error: 'Organization not found.' });
    const nowIso = new Date().toISOString();
    reliefState = {
      ...reliefState,
      organizations: reliefState.organizations.map((o) => (o.id === orgId ? { ...o, verified: !o.verified } : o)),
      auditLogs: [
        {
          id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: nowIso,
          actorId: user.id,
          actorName: user.name,
          actorRole: user.role,
          action: org.verified ? 'ORG_UNVERIFIED' : 'ORG_VERIFIED',
          entityType: 'organization',
          entityId: orgId,
          details: `Updated verification status for ${org.name}`,
        },
        ...reliefState.auditLogs,
      ],
    };
    return res.json({ ok: true });
  });

  app.post('/api/relief/notifications/read', requireAuth, (req: AuthedRequest, res) => {
    const user = req.reliefUser!;
    reliefState = {
      ...reliefState,
      notifications: reliefState.notifications.map((n) =>
        n.targetUserId === user.id || n.targetRole === user.role ? { ...n, read: true } : n
      ),
    };
    return res.json({ ok: true });
  });

  // --- AI Agents for Relief Operations (Gemini + Deterministic Fallback) ---

  app.post('/api/relief/ai/analyze', requireAuth, async (req: AuthedRequest, res) => {
    const ip = req.ip || 'local';
    if (!checkRateLimit(`relief-ai:${ip}`, 25, 60_000)) {
      return res.status(429).json({ error: 'Rate limit exceeded. Please wait.' });
    }
    const { description, hazard, familySize, districtId, upazila, unionWardVillage, contactNumber, imageBase64, imageMimeType } =
      req.body ?? {};
    if (typeof description !== 'string' || description.trim().length < 5 || description.length > 2000) {
      return res.status(400).json({ error: 'Please provide a situation description (5–2000 characters).' });
    }

    const fallback = analyzeReliefRequestDeterministic(
      {
        description,
        hazard,
        familySize: typeof familySize === 'number' ? familySize : undefined,
        districtId,
        upazila,
        unionWardVillage,
        contactNumber,
        photosCount: imageBase64 ? 1 : 0,
      },
      reliefState.requests
    );

    const ai = createGeminiClient();
    if (!ai) {
      return res.json({ analysis: fallback });
    }

    try {
      const parts: any[] = [
        {
          text: [
            'You are PASHE ACHI AI Relief Needs Classification & Summarization Agent for Bangladesh.',
            'Analyze this citizen disaster assistance request (may be in Bengali or English).',
            'RULES: Never verify identity, never prove household eligibility, never auto-approve aid, never invent quantities. Label conclusions strictly as suggestions for District Officer review.',
            `Description: ${description.trim()}`,
            `District: ${districtId || 'Unspecified'}, Upazila: ${upazila || 'Unspecified'}, Village: ${unionWardVillage || 'Unspecified'}`,
          ].join('\n'),
        },
      ];

      if (
        typeof imageBase64 === 'string' &&
        imageBase64.length > 0 &&
        imageBase64.length < 3_500_000 &&
        typeof imageMimeType === 'string' &&
        /^image\/(jpeg|png|webp)$/.test(imageMimeType)
      ) {
        parts.unshift({ inlineData: { mimeType: imageMimeType, data: imageBase64 } });
      }

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              detectedHazard: { type: Type.STRING, enum: ['flood', 'cyclone', 'earthquake', 'landslide', 'fire'] },
              detectedCategories: {
                type: Type.ARRAY,
                items: {
                  type: Type.STRING,
                  enum: ['food_nutrition', 'drinking_water', 'medical', 'shelter_clothing', 'rescue_emergency', 'family_special'],
                },
              },
              extractedFamilySize: { type: Type.NUMBER },
              suggestedUrgency: { type: Type.STRING, enum: ['CRITICAL', 'HIGH', 'MODERATE', 'LOW'] },
              summaryEn: { type: Type.STRING },
              summaryBn: { type: Type.STRING },
              missingInformation: { type: Type.ARRAY, items: { type: Type.STRING } },
              recommendedNextStep: { type: Type.STRING },
              visualCategoryHint: { type: Type.STRING },
            },
            required: ['detectedHazard', 'detectedCategories', 'suggestedUrgency', 'summaryEn', 'summaryBn', 'recommendedNextStep'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      return res.json({
        analysis: {
          ...fallback,
          detectedHazard: parsed.detectedHazard || fallback.detectedHazard,
          detectedCategories:
            Array.isArray(parsed.detectedCategories) && parsed.detectedCategories.length > 0
              ? parsed.detectedCategories
              : fallback.detectedCategories,
          extractedFamilySize:
            typeof parsed.extractedFamilySize === 'number' && parsed.extractedFamilySize > 0
              ? Math.round(parsed.extractedFamilySize)
              : fallback.extractedFamilySize,
          suggestedUrgency: parsed.suggestedUrgency || fallback.suggestedUrgency,
          summaryEn: parsed.summaryEn || fallback.summaryEn,
          summaryBn: parsed.summaryBn || fallback.summaryBn,
          missingInformation: Array.isArray(parsed.missingInformation)
            ? parsed.missingInformation
            : fallback.missingInformation,
          recommendedNextStep: parsed.recommendedNextStep || fallback.recommendedNextStep,
          sourceModel: 'gemini-4-hydrogen',
          disclaimer:
            'AI suggestion via Gemini — does not verify identity, prove eligibility, or authorize aid. Human officer review required.',
          analyzedAt: new Date().toISOString(),
        },
        visualCategoryHint: parsed.visualCategoryHint || undefined,
      });
    } catch {
      return res.json({ analysis: fallback });
    }
  });

  app.post('/api/relief/ai/report', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.reliefUser!;
    if (!canVerifyRequests(user.role)) {
      return res.status(403).json({ error: 'Only District Relief Officers or Super Admins can generate operational reports.' });
    }
    const { districtId, language } = req.body ?? {};
    const analytics = computeReliefAnalytics(reliefState, ALL_DISTRICTS);
    const scopeRow =
      typeof districtId === 'string' && districtId !== 'all'
        ? analytics.byDistrict.find((d) => d.districtId === districtId)
        : null;

    const deterministicBrief = scopeRow
      ? language === 'bn'
        ? `${scopeRow.districtNameBn} জেলা ত্রাণ প্রতিবেদন: মোট আবেদন ${scopeRow.totalRequests}টি, যাচাইকৃত/অনুমোদিত ${scopeRow.verifiedOrApproved}টি, অতি জরুরি অপূরণীয় চাহিদা ${scopeRow.criticalNeeds}টি। বিতরণ সম্পন্ন ${scopeRow.completedDeliveries}টি (নাগরিক নিশ্চিত ${scopeRow.confirmedDeliveries}টি)। খাদ্য ${scopeRow.foodDelivered}, পানি ${scopeRow.waterDelivered}, চিকিৎসা কিট ${scopeRow.medicalDelivered} ইউনিট বিতরণ হয়েছে।`
        : `${scopeRow.districtNameEn} District Relief Report: ${scopeRow.totalRequests} total requests (${scopeRow.verifiedOrApproved} verified/approved, ${scopeRow.pendingVerification} pending verification, ${scopeRow.criticalNeeds} critical active needs). Completed deliveries: ${scopeRow.completedDeliveries} (${scopeRow.confirmedDeliveries} beneficiary confirmed, ${scopeRow.deliverySuccessRatePct}% delivery success). Verified units delivered: ${scopeRow.foodDelivered} food, ${scopeRow.waterDelivered} water, ${scopeRow.medicalDelivered} medical. Available stock: ${scopeRow.availableUnits} units.`
      : language === 'bn'
        ? `জাতীয় ত্রাণ প্রতিবেদন: মোট আবেদন ${analytics.totalRequests}টি, যাচাইকৃত ${analytics.verifiedRequests}টি, সক্রিয় বিতরণ ${analytics.activeDistributions}টি, সম্পন্ন বিতরণ ${analytics.completedDeliveries}টি (নাগরিক নিশ্চিত ${analytics.confirmedDeliveries}টি)। নজরদারি প্রয়োজন এমন জেলা: ${analytics.districtsNeedingAttention}টি।`
        : `National Relief Operations Brief: ${analytics.totalRequests} requests logged across Bangladesh (${analytics.verifiedRequests} verified, ${analytics.pendingVerification} pending review, ${analytics.criticalActiveNeeds} critical active needs). ${analytics.completedDeliveries} verified deliveries completed (${analytics.confirmedDeliveries} confirmed by beneficiaries, ${analytics.deliverySuccessRatePct}% success rate). Verified items delivered: ${analytics.foodDelivered} food, ${analytics.waterDelivered} water, ${analytics.medicalDelivered} medical. ${analytics.districtsNeedingAttention} districts currently have active unmet needs.`;

    const ai = createGeminiClient();
    if (!ai) {
      return res.json({
        reportText: deterministicBrief,
        generatedAt: new Date().toISOString(),
        source: 'verified-database-aggregation',
      });
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Write a crisp 4-bullet operational relief brief in ${language === 'bn' ? 'Bengali' : 'English'} strictly using ONLY these verified database figures (never invent any number):\n${deterministicBrief}`,
        config: { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
      });
      return res.json({
        reportText: response.text?.trim() || deterministicBrief,
        generatedAt: new Date().toISOString(),
        source: 'gemini-4-hydrogen + verified-db',
      });
    } catch {
      return res.json({
        reportText: deterministicBrief,
        generatedAt: new Date().toISOString(),
        source: 'verified-database-aggregation',
      });
    }
  });

  return { resolveUserFromRequest };
}
