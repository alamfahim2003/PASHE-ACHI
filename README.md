# PASHE ACHI AI (পাশে আছি)

**One Platform. Five Hazards. Every Community. Every Stage.**

PASHE ACHI AI upgrades the original Flood-to-Action Bangladesh disaster-response foundation into an AI-powered, multi-hazard disaster intelligence and emergency response platform covering **Flood, Cyclone, Earthquake, Landslide, and Fire** across **Prevention, Preparedness & Early Warning, Emergency Response, and Recovery**.

---

## Core Capabilities

- **Five Dedicated Hazard Modules**: Flood (rainfall & river discharge), Cyclone (coastal wind/pressure & BMD official warning guidance — never fabricates storm tracks), Earthquake (USGS seismic events & BNBC 2020 seismic zoning — never claims earthquake prediction), Landslide (72-hour antecedent rainfall & hill slope susceptibility), and Fire (community & factory incident reporting, verification queue, and Fire Service station discovery — never auto-dispatches).
- **Full Disaster Lifecycle**: Prevention & Risk Matrix, Early Warnings with mandatory human approval gate, Citizen Reporting (text, Bengali/English voice transcription, EXIF-stripped photo upload), Incident Verification & Rescue Coordination, Shelters & Fire Stations directory, and Recovery & Relief tracking.
- **Interactive Multi-Hazard Map**: Leaflet + OpenStreetMap map with toggleable layers for risk zones, community incidents, verified shelters/fire stations/hospitals, and live USGS seismic events.
- **Bilingual Experience**: Instant English and natural Bengali (`বাংলা`) language switcher.
- **Multi-Agent AI Assistant**: Server-side Gemini integration for hazard Q&A, report triage pre-classification, and voice transcription with strict scientific honesty and non-auto-dispatch safeguards.

---

## Data Sources & Provenance

Every module displays explicit provenance tags (`Live`, `Official`, `Model`, `Historical`, `Demo`, or `Unavailable`) and never shows "All Clear" when live feeds are unreachable:

- **Live**:
  - **Open-Meteo Weather API** (precipitation, 24h/72h rainfall, wind speed/gusts, surface pressure, 7-day forecast)
  - **Open-Meteo GloFAS v4 Flood API** (river discharge modeling for Bangladesh basins)
  - **USGS FDSN Earthquake API** (verified M2.5+ seismic events in the Bangladesh region)
  - **FFWC Bangladesh API Probe** (live reachability check via server proxy)
- **Structured Pilot / Demo Operational Data**:
  - Sample active alerts, initial incident queue, rescue requests, recovery projects, and verified shelter/BFSCD reference coordinates (explicitly labeled as Demo/Reference).
- **Firebase Foundation Preserved**:
  - Uses the existing `firebase-applet-config.json` (`liquid-robot-l7cdj`) for optional Google Sign-In and Firestore mirroring of submitted help requests (`helpRequests`), with seamless local persistence fallback for offline/pilot usage.

---

## Setup & Deployment

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Environment variables** (configure via `.env` or AI Studio Secrets — never commit real keys):
   - `GEMINI_API_KEY`: Server-side key for `/api/ai/chat`, `/api/ai/classify`, and `/api/ai/transcribe`.
   - `APP_URL`: Public deployment URL.
3. **Development**:
   ```bash
   npm run dev
   ```
   Runs `server.ts` (Express API proxy + Vite middleware) on port `3000`.
4. **Unit tests**:
   ```bash
   npx --yes tsx --test src/lib/riskEngine.test.ts src/lib/incidentWorkflow.test.ts
   ```
5. **Production Build & Start**:
   ```bash
   npm run build
   npm start
   ```

---

## Emergency Notice

PASHE ACHI AI is a decision-support and community coordination platform. It does **not** automatically dispatch emergency services. In an immediate life-threatening emergency in Bangladesh, dial **999** (National Emergency), **16163** (Fire Service & Civil Defence), or **1090** (Disaster Weather Hotline).
