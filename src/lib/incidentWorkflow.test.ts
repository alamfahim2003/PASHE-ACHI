import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canManageIncidents,
  canPublishOfficialAlert,
  canTransitionIncidentStatus,
  classifyIncidentDeterministic,
  transitionIncident,
} from './incidentWorkflow';
import type { EmergencyIncident } from '../types/disaster';

const baseIncident: EmergencyIncident = {
  id: 'inc-1',
  code: 'PA-2026-001',
  hazard: 'fire',
  regionId: 'dhaka',
  locationText: 'Mirpur-10 Industrial Block',
  lat: 23.8069,
  lng: 90.3687,
  severity: 'HIGH',
  description: 'Thick smoke from textile warehouse ground floor',
  supportNeeds: ['fire_suppression'],
  status: 'Submitted',
  reporterName: 'Rahim',
  inputChannel: 'text',
  provenance: 'live_observation',
  createdAt: '2026-12-12T10:00:00.000Z',
  updatedAt: '2026-12-12T10:00:00.000Z',
  auditLog: [],
};

test('RBAC blocks citizens from managing incidents or publishing official alerts', () => {
  assert.equal(canManageIncidents('citizen'), false);
  assert.equal(canPublishOfficialAlert('citizen'), false);
  assert.equal(canPublishOfficialAlert('responder'), false);
  assert.equal(canManageIncidents('responder'), true);
  assert.equal(canPublishOfficialAlert('coordinator'), true);
  assert.equal(canPublishOfficialAlert('admin'), true);
});

test('incident transitions enforce workflow order and append audit log', () => {
  assert.equal(canTransitionIncidentStatus('Submitted', 'Resolved', 'responder'), false);
  assert.equal(canTransitionIncidentStatus('Submitted', 'Under Review', 'citizen'), false);
  assert.equal(canTransitionIncidentStatus('Submitted', 'Under Review', 'responder'), true);

  const blocked = transitionIncident(baseIncident, 'Verified', 'Citizen', 'citizen', 'self verify');
  assert.equal(blocked.ok, false);

  const review = transitionIncident(baseIncident, 'Under Review', 'Officer Karim', 'responder', 'Checking call');
  assert.equal(review.ok, true);
  if (review.ok) {
    assert.equal(review.incident.status, 'Under Review');
    assert.equal(review.incident.auditLog.length, 1);

    const verified = transitionIncident(review.incident, 'Verified', 'Officer Karim', 'responder', 'Confirmed visually');
    assert.equal(verified.ok, true);
    if (verified.ok) {
      assert.equal(verified.incident.status, 'Verified');
      assert.equal(verified.incident.auditLog.length, 2);
    }
  }
});

test('bilingual deterministic hazard classifier identifies Bengali and English reports accurately', () => {
  const fireBn = classifyIncidentDeterministic('মিরপুরের কারখানায় আগুন লেগেছে এবং ধোঁয়া ছড়িয়ে পড়ছে', 'flood');
  assert.equal(fireBn.suggestedHazard, 'fire');
  assert.equal(fireBn.suggestedSeverity, 'CRITICAL');

  const landslideEn = classifyIncidentDeterministic('Heavy rain causing mud and soil slope landslide near Bandarban hill', 'flood');
  assert.equal(landslideEn.suggestedHazard, 'landslide');
  assert.ok(['HIGH', 'SEVERE', 'CRITICAL'].includes(landslideEn.suggestedSeverity));
});
