import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeReliefRequestDeterministic,
  canOfficerAccessDistrict,
  commitResourceAllocation,
  computeReliefAnalytics,
  computeSupplyDemandGap,
  confirmBeneficiaryReceipt,
  createDistributionFromAllocation,
  detectPotentialDuplicates,
  projectRequestsForUser,
  recommendSmartAllocations,
  transitionReliefRequest,
  updateDistributionProgress,
} from './reliefEngine';
import { createInitialReliefState } from '../data/reliefSeedData';
import type { ReliefUserSession } from '../types/relief';

const citizenSunamganj: ReliefUserSession = {
  id: 'usr-citizen-1',
  email: 'citizen@pasheachi.org.bd',
  name: 'Rahima Begum',
  role: 'citizen',
  assignedDistrictIds: [],
  authProvider: 'session',
};

const officerSunamganj: ReliefUserSession = {
  id: 'usr-officer-1',
  email: 'officer.sunamganj@pasheachi.org.bd',
  name: 'Md. Kamrul Hasan',
  role: 'district_officer',
  assignedDistrictIds: ['sunamganj', 'sylhet'],
  authProvider: 'session',
};

const ngoPartner: ReliefUserSession = {
  id: 'usr-ngo-1',
  email: 'ngo@pasheachi.org.bd',
  name: 'Shohojogi Relief Foundation',
  role: 'ngo',
  assignedDistrictIds: [],
  organizationId: 'org-shohojogi-ngo',
  organizationName: 'Shohojogi Relief Foundation (NGO)',
  authProvider: 'session',
};

const superAdmin: ReliefUserSession = {
  id: 'usr-admin-1',
  email: 'admin@pasheachi.org.bd',
  name: 'National Relief Director',
  role: 'super_admin',
  assignedDistrictIds: ['sunamganj', 'sylhet', 'kurigram', 'coxsbazar', 'bandarban', 'chattogram', 'khulna', 'dhaka'],
  authProvider: 'session',
};

test('Bengali AI fallback extracts flood hazard, food + water needs, family size 5, and HIGH urgency', () => {
  const analysis = analyzeReliefRequestDeterministic({
    description: 'আমাদের বাড়িতে বন্যার পানি ঢুকেছে। পরিবারে পাঁচজন মানুষ। খাবার এবং বিশুদ্ধ পানির খুব প্রয়োজন।',
    districtId: 'sunamganj',
    upazila: 'Sunamganj Sadar',
    unionWardVillage: 'Gourarang',
    contactNumber: '01712345699',
  });
  assert.equal(analysis.detectedHazard, 'flood');
  assert.equal(analysis.extractedFamilySize, 5);
  assert.equal(analysis.suggestedUrgency, 'HIGH');
  assert.ok(analysis.detectedCategories.includes('food_nutrition'));
  assert.ok(analysis.detectedCategories.includes('drinking_water'));
  assert.match(analysis.disclaimer, /Human officer/i);
});

test('District isolation blocks Sunamganj officer from approving Kurigram request and redacts citizen PII for NGOs', () => {
  const state = createInitialReliefState();
  assert.equal(canOfficerAccessDistrict(officerSunamganj, 'sunamganj'), true);
  assert.equal(canOfficerAccessDistrict(officerSunamganj, 'kurigram'), false);

  const kurigramReq = state.requests.find((r) => r.districtId === 'kurigram')!;
  const blocked = transitionReliefRequest(kurigramReq, 'Under Review', officerSunamganj, 'Attempt cross-district');
  assert.equal(blocked.ok, false);

  const citizenView = projectRequestsForUser(state.requests, citizenSunamganj);
  assert.equal(citizenView.every((r) => r.citizenUserId === citizenSunamganj.id), true);

  const ngoView = projectRequestsForUser(state.requests, ngoPartner, new Set(['REQ-SUN-2026-101']));
  assert.equal(ngoView.length, 1);
  assert.equal(ngoView[0].contactNumber, 'Redacted (District Officer managed)');
  assert.equal(ngoView[0].exactLocationRedacted, true);
  assert.equal(ngoView[0].photos.length, 0);
});

test('Duplicate detector flags matching phone number or village + overlapping items', () => {
  const state = createInitialReliefState();
  const dups = detectPotentialDuplicates(
    {
      contactNumber: '01712345601',
      districtId: 'sunamganj',
      upazila: 'Tahirpur',
      unionWardVillage: 'Uttar Sreepur, Ward 4, Haorpara',
      items: [{ itemCode: 'food_package' }, { itemCode: 'safe_drinking_water' }],
    },
    state.requests
  );
  assert.ok(dups.includes('REQ-SUN-2026-101'));
});

test('Smart allocation prevents overselling / negative inventory and tracks partial fulfillment accurately', () => {
  let state = createInitialReliefState();
  // Restrict medical kit inventory in Sunamganj to 1 kit to test partial fulfillment & anti-overselling
  state = {
    ...state,
    inventory: state.inventory.map((inv) =>
      inv.id === 'inv-sun-med' ? { ...inv, totalQty: 1, reservedQty: 0, availableQty: 1 } : inv
    ),
  };

  // REQ-SUN-2026-102 needs 4 food packages, 10 water bottles, 2 medical kits
  const recs = recommendSmartAllocations(state.requests, state.inventory, 'sunamganj');
  const rec102 = recs.find((r) => r.requestId === 'REQ-SUN-2026-102');
  assert.ok(rec102);
  assert.equal(rec102.unmetItems.length, 1);
  assert.equal(rec102.unmetItems[0].itemCode, 'essential_medicines');
  assert.equal(rec102.unmetItems[0].shortageQty, 1);

  // Attempting to oversell medical kits (2 when only 1 available) MUST FAIL
  const oversell = commitResourceAllocation(
    state,
    {
      requestId: 'REQ-SUN-2026-102',
      lines: [{ requestItemId: 'ri-102-3', inventoryItemId: 'inv-sun-med', quantity: 2 }],
      reason: 'Oversell test',
    },
    officerSunamganj
  );
  assert.equal(oversell.ok, false);

  // Valid partial allocation (4 food, 10 water, 1 medical kit out of 2 requested)
  const partialCommit = commitResourceAllocation(
    state,
    {
      requestId: 'REQ-SUN-2026-102',
      lines: [
        { requestItemId: 'ri-102-1', inventoryItemId: 'inv-sun-food', quantity: 4 },
        { requestItemId: 'ri-102-2', inventoryItemId: 'inv-sun-water', quantity: 10 },
        { requestItemId: 'ri-102-3', inventoryItemId: 'inv-sun-med', quantity: 1 },
      ],
      reason: 'Partial allocation due to medical kit shortage',
    },
    officerSunamganj
  );
  assert.equal(partialCommit.ok, true);
  if (!partialCommit.ok) return;
  assert.equal(partialCommit.allocation.isPartial, true);
  const medInvAfter = partialCommit.state.inventory.find((i) => i.id === 'inv-sun-med')!;
  assert.equal(medInvAfter.availableQty, 0);
  assert.equal(medInvAfter.reservedQty, 1);

  // Create distribution -> dispatch -> deliver -> offline confirm -> must remain Partially Fulfilled (NEVER Fulfilled!)
  const distRes = createDistributionFromAllocation(
    partialCommit.state,
    { allocationId: partialCommit.allocation.id, assignedResponderName: 'Sunamganj Boat Team B' },
    officerSunamganj
  );
  assert.equal(distRes.ok, true);
  if (!distRes.ok) return;

  const delRes = updateDistributionProgress(
    distRes.state,
    { distributionId: distRes.distribution.id, nextStatus: 'Delivered', handoverNotes: 'Handed over at Gourarang Ghat' },
    officerSunamganj
  );
  assert.equal(delRes.ok, true);
  if (!delRes.ok) return;

  const reqAfterDelivery = delRes.state.requests.find((r) => r.id === 'REQ-SUN-2026-102')!;
  assert.equal(reqAfterDelivery.fulfillmentState, 'Partially Fulfilled');

  const offlineConf = confirmBeneficiaryReceipt(
    delRes.state,
    { distributionId: distRes.distribution.id, method: 'officer_offline', notes: 'Beneficiary signed paper muster roll' },
    officerSunamganj
  );
  assert.equal(offlineConf.ok, true);
  if (!offlineConf.ok) return;
  const reqFinal = offlineConf.state.requests.find((r) => r.id === 'REQ-SUN-2026-102')!;
  assert.equal(reqFinal.fulfillmentState, 'Partially Fulfilled');

  // Verify Supply/Demand gap still reports 1 remaining medical kit shortage
  const gaps = computeSupplyDemandGap(offlineConf.state.requests, offlineConf.state.inventory, 'sunamganj');
  const medGap = gaps.find((g) => g.itemCode === 'essential_medicines');
  assert.ok(medGap);
  assert.equal(medGap.shortage, 1);
});

test('Full end-to-end delivery confirmation and real-record analytics reflect verified deliveries only', () => {
  const state = createInitialReliefState();
  // Deliver DIST-2026-101 and have Rahima Begum confirm digitally
  const delivered = updateDistributionProgress(
    state,
    { distributionId: 'DIST-2026-101', nextStatus: 'Delivered', handoverNotes: 'Delivered via boat at Tahirpur' },
    ngoPartner
  );
  assert.equal(delivered.ok, true);
  if (!delivered.ok) return;

  const confirmed = confirmBeneficiaryReceipt(
    delivered.state,
    { distributionId: 'DIST-2026-101', method: 'citizen_digital' },
    citizenSunamganj
  );
  assert.equal(confirmed.ok, true);
  if (!confirmed.ok) return;

  const req101 = confirmed.state.requests.find((r) => r.id === 'REQ-SUN-2026-101')!;
  assert.equal(req101.status, 'Beneficiary Confirmed');
  assert.equal(req101.fulfillmentState, 'Fulfilled');

  // Analytics strictly matches actual delivered records
  const analytics = computeReliefAnalytics(confirmed.state, [
    { id: 'sunamganj', nameEn: 'Sunamganj Haor', nameBn: 'সুনামগঞ্জ হাওর' },
    { id: 'coxsbazar', nameEn: "Cox's Bazar Coast", nameBn: 'কক্সবাজার উপকূল' },
  ]);
  assert.equal(analytics.confirmedDeliveries, 2);
  assert.equal(analytics.foodDelivered, 5); // 3 in Sunamganj + 2 in Cox's Bazar
  assert.equal(analytics.waterDelivered, 8);
  assert.equal(analytics.medicalDelivered, 2);

  // Failed delivery restores reserved stock back to available inventory
  const state2 = createInitialReliefState();
  const failed = updateDistributionProgress(
    state2,
    { distributionId: 'DIST-2026-101', nextStatus: 'Delivery Failed', failureReason: 'Stormy wind blocked boat crossing' },
    superAdmin
  );
  assert.equal(failed.ok, true);
  if (!failed.ok) return;
  const sunFoodAfterFail = failed.state.inventory.find((i) => i.id === 'inv-sun-food')!;
  assert.equal(sunFoodAfterFail.availableQty, 200);
  assert.equal(sunFoodAfterFail.reservedQty, 0);
});
