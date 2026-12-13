import { initializeApp, getApps } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged, type User } from 'firebase/auth';
import { getFirestore, collection, addDoc, doc, getDocFromServer, serverTimestamp } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { EmergencyIncident } from '../types/disaster';
import type { AssistanceRequest } from '../types/relief';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId || '(default)');
const googleProvider = new GoogleAuthProvider();

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): FirestoreErrorInfo {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  return errInfo;
}

// Validate connection to Firestore on boot without blocking offline/demo usage
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
if (typeof window !== 'undefined') {
  void testConnection();
}

export function subscribeAuth(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

/**
 * Mirrors verified citizen multi-hazard reports into the user's existing
 * Flood-to-Action Firestore collection when authenticated, without blocking offline/demo usage.
 */
export async function syncIncidentToFirestoreIfSignedIn(incident: EmergencyIncident): Promise<boolean> {
  const user = auth.currentUser;
  if (!user) return false;

  const path = 'helpRequests';
  try {
    const needMap: Record<string, string> = {
      rescue: 'safe_transport',
      shelter: 'shelter',
      medical: 'medical',
      safe_water: 'safe_water',
      food: 'food',
      fire_suppression: 'other',
    };
    const mappedNeeds = Array.from(
      new Set(incident.supportNeeds.map((n) => needMap[n] || 'other'))
    ).slice(0, 6);

    await addDoc(collection(db, path), {
      code: incident.code,
      submitterUid: user.uid,
      areaId: null,
      transcript: `[${incident.hazard.toUpperCase()}] ${incident.locationText}: ${incident.description}`.slice(0, 1180),
      supportNeeds: mappedNeeds.length > 0 ? mappedNeeds : ['other'],
      urgency: incident.severity === 'CRITICAL' || incident.severity === 'SEVERE' ? 'urgent' : incident.severity === 'HIGH' ? 'soon' : 'normal',
      status: 'new',
      confidence: incident.aiClassification?.confidence ?? 0.75,
      source: incident.inputChannel === 'voice' ? 'বাসিন্দার অডিও (ট্রান্সক্রিপ্ট)' : 'বাসিন্দার রিপোর্ট',
      consent: true,
      inputChannel: incident.inputChannel === 'voice' ? 'audio' : 'text',
      isDemo: incident.provenance === 'demo',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
    return false;
  }
}

/**
 * Mirrors submitted citizen relief requests into the existing Firestore helpRequests collection when signed in.
 */
export async function syncReliefRequestToFirestoreIfSignedIn(request: AssistanceRequest): Promise<boolean> {
  const user = auth.currentUser;
  if (!user) return false;

  const path = 'helpRequests';
  try {
    const catMap: Record<string, string> = {
      food_nutrition: 'food',
      drinking_water: 'safe_water',
      medical: 'medical',
      shelter_clothing: 'shelter',
      rescue_emergency: 'safe_transport',
      family_special: 'other',
    };
    const needs = Array.from(new Set(request.items.map((i) => catMap[i.category] || 'other'))).slice(0, 6);

    await addDoc(collection(db, path), {
      code: request.id,
      submitterUid: user.uid,
      areaId: null,
      transcript: `[RELIEF:${request.hazard.toUpperCase()}] ${request.upazila}, ${request.districtName}: ${request.description}`.slice(0, 1180),
      supportNeeds: needs.length > 0 ? needs : ['other'],
      urgency: request.urgency === 'CRITICAL' ? 'urgent' : request.urgency === 'HIGH' ? 'soon' : 'normal',
      status: 'new',
      confidence: request.aiSuggestion?.confidence ?? 0.8,
      source: 'PASHE ACHI Relief Portal',
      consent: request.locationConsent,
      inputChannel: request.voiceTranscript ? 'audio' : 'text',
      isDemo: Boolean(request.isSeedData),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
    return false;
  }
}
