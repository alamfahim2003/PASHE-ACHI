# Flood-to-Action (`ঝুঁকি দেখুন • সহায়তা পৌঁছান`)

**Flood-to-Action** is a Bangladesh-focused, visual-first civic-tech web platform for live community flood coordination, consent-based Bengali help requests, privacy-preserving risk mapping, human-approved local notices, and verified shelter directories.

> **Important Safety Notice:** Flood-to-Action is a community decision-support platform — it is **not** an official government warning authority, a validated flood prediction model, or a replacement for official emergency services. In real emergencies, always follow **FFWC**, **BMD**, local administration, and Bangladesh National Emergency Service **999**.

---

## Live Architecture (Firebase Firestore + Auth + Express)

- **Database & Real-Time Sync**: Firebase Firestore (`firebase-applet-config.json`) with deployed security rules (`firestore.rules`) and data schema (`firebase-blueprint.json`).
- **Authentication & RBAC**: Firebase Google Sign-In (`signInWithPopup`) with strict separation between:
  - **Public visitors**: View aggregated area risk, k-anonymity request summaries (`>= 5` threshold), coverage gap flags (`সম্ভাব্য ঘাটতি—যাচাই প্রয়োজন`), verified shelters, and human-approved live community notices (`approved_live`). Zero resident PII or individual requests are readable publicly.
  - **Signed-in residents**: Submit consent-based Bengali text/audio requests (no raw audio stored, no phone/address required) and track only their own submitted requests.
  - **Authorized Admins & Field Operators**: Review and triage incoming anonymous help requests, sync aggregated `areaStats`, update live river/hazard levels, add or CSV-import verified shelters (auto-stripping phone/contact columns), publish 3-step human-approved community notices, and manage field operators (`/admins/{uid}`).
- **First-Time Launch Setup**:
  1. Sign in via **লগইন (Google)** using the bootstrapped admin account (`groupstudy.hsc@gmail.com`).
  2. Click **"লাইভ এলাকা ও পর্যবেক্ষণ চালু করুন"** on the Overview screen to initialize the baseline Bangladesh river-basin monitoring areas and zeroed live stats.
  3. Add verified shelters manually or via CSV import, update river hazard levels, and add additional field operators by UID under **ডেটা ও পদ্ধতি**.
- **Security Rules Review**: Before broad public rollout, review `firestore.rules` and `security_spec.md` carefully to ensure they match your operational team's exact governance requirements.

---

## Startup Commands

```bash
npm install
npm run dev
```

For production builds:

```bash
npm run build
npm start
```

Run pure-logic unit tests:

```bash
npx tsx --test src/lib/geo/classifier.test.ts src/lib/geo/coverageGap.test.ts
```

Lint Firestore security rules:

```bash
npx eslint firestore.rules
```

---

## Live External Providers & Credits

- **Open-Meteo & GloFAS**: Non-commercial rainfall & river discharge model guidance (`/api/providers/weather`).
- **FFWC Bangladesh**: Official endpoint status check (`https://api.ffwc.gov.bd/?format=api`) without guessing undocumented endpoints.
- **Local Whisper ASR (Optional)**: Configure `LOCAL_WHISPER_URL` for local/self-hosted Bengali transcription. Raw audio is never persisted or sent to paid cloud ASR services.
- **OpenStreetMap**: Map tiles © OpenStreetMap contributors (`VITE_MAP_TILE_URL` configurable).
- **Bangladesh Imagery Credits**: Hero monsoon delta artwork generated locally for Flood-to-Action (`src/assets/images/bangladesh_monsoon_delta_1795185126398.jpg`) with original CC0 SVG fallback (`public/images/bangladesh-delta-fallback.svg`).
