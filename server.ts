import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { registerReliefRoutes } from './src/server/reliefRoutes.ts';
import { registerLiveMonitoringRoutes } from './src/server/modules/live-monitoring/routes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '10mb' }));

// Allowed Bangladesh monitoring coordinates (prevents arbitrary SSRF URL targets)
const MONITORING_COORDS: Record<string, { lat: number; lng: number; name: string }> = {
  sylhet: { lat: 24.8949, lng: 91.8687, name: 'Sylhet Basin' },
  kurigram: { lat: 25.8054, lng: 89.6362, name: 'Kurigram / Brahmaputra' },
  sunamganj: { lat: 25.0658, lng: 91.395, name: 'Sunamganj Haor' },
  coxsbazar: { lat: 21.4272, lng: 92.0058, name: "Cox's Bazar Coast" },
  chattogram: { lat: 22.3569, lng: 91.7832, name: 'Chattogram Coast & Hills' },
  bandarban: { lat: 22.1953, lng: 92.2184, name: 'Bandarban Hill Tracts' },
  khulna: { lat: 22.8456, lng: 89.5403, name: 'Khulna / Sundarbans Coast' },
  dhaka: { lat: 23.8103, lng: 90.4125, name: 'Dhaka Metropolitan' },
};

// Simple in-memory TTL cache to protect upstream free APIs and improve speed in Bangladesh
interface CacheEntry<T> {
  expiresAt: number;
  data: T;
}
const cache = new Map<string, CacheEntry<unknown>>();
function getCached<T>(key: string): T | null {
  const entry = cache.get(key);
  if (!entry || Date.now() > entry.expiresAt) return null;
  return entry.data as T;
}
function setCached<T>(key: string, data: T, ttlMs: number): void {
  cache.set(key, { expiresAt: Date.now() + ttlMs, data });
}

// Lightweight rate limiter for AI endpoints
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(ip: string, limit = 30, windowMs = 60_000): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(ip);
  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(ip, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (bucket.count >= limit) return false;
  bucket.count += 1;
  return true;
}

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function fetchWithTimeout(url: string, timeoutMs = 6500): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
  } finally {
    clearTimeout(timer);
  }
}

// 1. Live Open-Meteo Weather + GloFAS River Discharge endpoint (allowlisted regions only)
app.get('/api/hazards/weather', async (req, res) => {
  const regionId = typeof req.query.regionId === 'string' && MONITORING_COORDS[req.query.regionId]
    ? req.query.regionId
    : 'sylhet';
  const coords = MONITORING_COORDS[regionId];
  const cacheKey = `weather:${regionId}`;
  const cached = getCached<Record<string, unknown>>(cacheKey);
  if (cached) {
    return res.json(cached);
  }

  try {
    const weatherUrl =
      `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat}&longitude=${coords.lng}` +
      `&current=temperature_2m,precipitation,wind_speed_10m,wind_gusts_10m,surface_pressure` +
      `&daily=precipitation_sum,wind_speed_10m_max&past_days=3&forecast_days=5&timezone=Asia%2FDhaka`;

    const floodUrl =
      `https://flood-api.open-meteo.com/v1/flood?latitude=${coords.lat}&longitude=${coords.lng}` +
      `&daily=river_discharge,river_discharge_median&past_days=3&forecast_days=5`;

    const [wResp, fResp] = await Promise.allSettled([
      fetchWithTimeout(weatherUrl),
      fetchWithTimeout(floodUrl),
    ]);

    let weatherJson: any = null;
    if (wResp.status === 'fulfilled' && wResp.value.ok) {
      weatherJson = await wResp.value.json();
    }

    let floodJson: any = null;
    if (fResp.status === 'fulfilled' && fResp.value.ok) {
      floodJson = await fResp.value.json();
    }

    if (!weatherJson && !floodJson) {
      return res.status(502).json({
        regionId,
        fetchedAt: new Date().toISOString(),
        provenance: 'unavailable',
        source: 'Open-Meteo / GloFAS',
        temperatureC: null,
        rainfall24hMm: null,
        rainfall72hMm: null,
        windSpeedKmh: null,
        windGustKmh: null,
        surfacePressureHpa: null,
        riverDischargeM3s: null,
        riverDischargeMedianM3s: null,
        dailyForecast: [],
        error: 'Upstream meteorological services temporarily unreachable.',
      });
    }

    const dailyDates: string[] = weatherJson?.daily?.time ?? [];
    const dailyRain: number[] = weatherJson?.daily?.precipitation_sum ?? [];
    const dailyWind: number[] = weatherJson?.daily?.wind_speed_10m_max ?? [];
    const floodDates: string[] = floodJson?.daily?.time ?? [];
    const floodDisch: Array<number | null> = floodJson?.daily?.river_discharge ?? [];
    const floodMedian: Array<number | null> = floodJson?.daily?.river_discharge_median ?? [];

    // Today index is around index 3 (since past_days=3)
    const todayIdx = Math.min(3, Math.max(0, dailyRain.length - 1));
    const rain24h = typeof dailyRain[todayIdx] === 'number' ? dailyRain[todayIdx] : (weatherJson?.current?.precipitation ?? 0);
    const rain72h = dailyRain
      .slice(Math.max(0, todayIdx - 2), todayIdx + 1)
      .reduce((acc, v) => acc + (typeof v === 'number' ? v : 0), 0);

    const floodTodayIdx = Math.min(3, Math.max(0, floodDisch.length - 1));
    const riverDischarge = typeof floodDisch[floodTodayIdx] === 'number' ? floodDisch[floodTodayIdx] : null;
    const riverMedian = typeof floodMedian[floodTodayIdx] === 'number' ? floodMedian[floodTodayIdx] : null;

    const dailyForecast = dailyDates.map((date, idx) => {
      const fIdx = floodDates.indexOf(date);
      return {
        date,
        rainMm: typeof dailyRain[idx] === 'number' ? Math.round(dailyRain[idx] * 10) / 10 : 0,
        maxWindKmh: typeof dailyWind[idx] === 'number' ? Math.round(dailyWind[idx] * 10) / 10 : 0,
        dischargeM3s: fIdx >= 0 && typeof floodDisch[fIdx] === 'number' ? Math.round(floodDisch[fIdx] as number) : null,
      };
    });

    const payload = {
      regionId,
      fetchedAt: new Date().toISOString(),
      provenance: 'model_guidance',
      source: floodJson ? 'Open-Meteo Weather + GloFAS v4' : 'Open-Meteo Weather API',
      temperatureC: typeof weatherJson?.current?.temperature_2m === 'number' ? weatherJson.current.temperature_2m : null,
      rainfall24hMm: Math.round(rain24h * 10) / 10,
      rainfall72hMm: Math.round(rain72h * 10) / 10,
      windSpeedKmh: typeof weatherJson?.current?.wind_speed_10m === 'number' ? weatherJson.current.wind_speed_10m : null,
      windGustKmh: typeof weatherJson?.current?.wind_gusts_10m === 'number' ? weatherJson.current.wind_gusts_10m : null,
      surfacePressureHpa: typeof weatherJson?.current?.surface_pressure === 'number' ? weatherJson.current.surface_pressure : null,
      riverDischargeM3s: riverDischarge !== null ? Math.round(riverDischarge) : null,
      riverDischargeMedianM3s: riverMedian !== null ? Math.round(riverMedian) : null,
      dailyForecast,
    };

    setCached(cacheKey, payload, 10 * 60 * 1000);
    return res.json(payload);
  } catch {
    return res.status(502).json({
      regionId,
      fetchedAt: new Date().toISOString(),
      provenance: 'unavailable',
      source: 'Open-Meteo / GloFAS',
      temperatureC: null,
      rainfall24hMm: null,
      rainfall72hMm: null,
      windSpeedKmh: null,
      windGustKmh: null,
      surfacePressureHpa: null,
      riverDischargeM3s: null,
      riverDischargeMedianM3s: null,
      dailyForecast: [],
      error: 'Failed to reach weather telemetry provider.',
    });
  }
});

// 2. Live USGS Verified Earthquake Feed (Bangladesh & Northeast India / Bay of Bengal region)
app.get('/api/hazards/earthquakes', async (_req, res) => {
  const cacheKey = 'usgs:bangladesh';
  const cached = getCached<Record<string, unknown>>(cacheKey);
  if (cached) return res.json(cached);

  try {
    const start = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const url =
      `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson` +
      `&starttime=${start}&minlatitude=18&maxlatitude=28&minlongitude=85&maxlongitude=96&minmagnitude=2.5&limit=25&orderby=time`;
    const resp = await fetchWithTimeout(url, 7000);
    if (!resp.ok) {
      throw new Error(`USGS status ${resp.status}`);
    }
    const json: any = await resp.json();
    const events = Array.isArray(json?.features)
      ? json.features.map((f: any) => ({
          id: String(f.id ?? Math.random()),
          magnitude: typeof f.properties?.mag === 'number' ? Math.round(f.properties.mag * 10) / 10 : 0,
          depthKm: typeof f.geometry?.coordinates?.[2] === 'number' ? Math.round(f.geometry.coordinates[2] * 10) / 10 : 10,
          place: String(f.properties?.place ?? 'Bangladesh Regional Seismic Zone'),
          timeIso: typeof f.properties?.time === 'number' ? new Date(f.properties.time).toISOString() : new Date().toISOString(),
          lat: Number(f.geometry?.coordinates?.[1] ?? 24.0),
          lng: Number(f.geometry?.coordinates?.[0] ?? 91.0),
          source: 'USGS FDSN Event Web Service',
          provenance: 'live_observation',
          url: typeof f.properties?.url === 'string' && f.properties.url.startsWith('https://') ? f.properties.url : undefined,
        }))
      : [];

    const payload = {
      available: true,
      fetchedAt: new Date().toISOString(),
      source: 'USGS FDSN Event Web Service',
      events,
    };
    setCached(cacheKey, payload, 10 * 60 * 1000);
    return res.json(payload);
  } catch {
    return res.json({
      available: false,
      fetchedAt: new Date().toISOString(),
      source: 'USGS FDSN Event Web Service',
      events: [],
      error: 'USGS live seismic feed temporarily unreachable.',
    });
  }
});

// 3. FFWC Official Endpoint Health Probe (no guessed undocumented endpoints)
app.get('/api/hazards/sources', async (_req, res) => {
  const cacheKey = 'sources:health';
  const cached = getCached<Record<string, unknown>>(cacheKey);
  if (cached) return res.json(cached);

  let ffwcReachable = false;
  try {
    const ffwcUrl = process.env.FFWC_API_URL || 'https://api.ffwc.gov.bd/?format=api';
    const parsed = new URL(ffwcUrl);
    if (parsed.protocol === 'https:' && parsed.hostname.endsWith('ffwc.gov.bd')) {
      const r = await fetchWithTimeout(ffwcUrl, 4000);
      ffwcReachable = r.ok;
    }
  } catch {
    ffwcReachable = false;
  }

  const payload = {
    checkedAt: new Date().toISOString(),
    ffwcReachable,
    geminiConfigured: Boolean(createGeminiClient()),
  };
  setCached(cacheKey, payload, 5 * 60 * 1000);
  return res.json(payload);
});

// 4. Server-side Gemini AI Assistant & Multi-Agent Orchestrator
app.post('/api/ai/chat', async (req, res) => {
  const ip = req.ip || 'local';
  if (!checkRateLimit(ip, 30, 60_000)) {
    return res.status(429).json({ error: 'Rate limit exceeded. Please wait a moment.' });
  }

  const { message, language, regionName, activeRisks, agentRole } = req.body ?? {};
  if (typeof message !== 'string' || message.trim().length === 0 || message.length > 2000) {
    return res.status(400).json({ error: 'Message must be a non-empty string under 2000 characters.' });
  }

  const ai = createGeminiClient();
  if (!ai) {
    return res.status(503).json({
      error: 'Gemini AI Assistant is unavailable because GEMINI_API_KEY is not configured in server secrets.',
    });
  }

  const langInstruction =
    language === 'bn'
      ? 'Respond in clear, natural, respectful Bengali (বাংলা). Keep advice concise, practical, and easy to follow.'
      : 'Respond in clear, concise, practical English appropriate for citizens and emergency operations coordinators.';

  const systemInstruction = [
    'You are PASHE ACHI AI (পাশে আছি এআই), a Bangladesh-focused multi-hazard disaster intelligence and preparedness assistant covering Flood, Cyclone, Earthquake, Landslide, and Fire.',
    langInstruction,
    `Active specialized agent role: ${typeof agentRole === 'string' ? agentRole : 'Orchestrator Agent'}.`,
    `Selected geographic area: ${typeof regionName === 'string' ? regionName : 'Bangladesh'}.`,
    `Current verified risk snapshot: ${typeof activeRisks === 'string' ? activeRisks : 'Monitoring active'}.`,
    'CRITICAL SAFETY RULES:',
    '1. Never invent official cyclone tracks, rainfall figures, or river levels.',
    '2. Never claim to predict the exact time or location of future earthquakes.',
    '3. Never imply you automatically dispatch rescue teams or fire trucks. Always remind users to call Bangladesh National Emergency 999 or Fire Service 16163 in life-threatening emergencies, and follow FFWC / BMD / DDM official warnings.',
    '4. Distinguish between verified data and preparedness guidance. Keep answers structured in 3-5 short bullet points or 2 brief paragraphs.',
  ].join('\n');

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: message.trim(),
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });
    return res.json({
      reply: response.text?.trim() || 'Unable to generate guidance at this moment.',
      agent: typeof agentRole === 'string' ? agentRole : 'Orchestrator Agent',
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    return res.status(502).json({
      error: err?.message || 'AI assistant request failed. Please try again.',
    });
  }
});

// 5. Server-side Gemini Incident Classification (text + optional image)
app.post('/api/ai/classify', async (req, res) => {
  const ip = req.ip || 'local';
  if (!checkRateLimit(ip, 25, 60_000)) {
    return res.status(429).json({ error: 'Rate limit exceeded.' });
  }

  const { description, imageBase64, imageMimeType } = req.body ?? {};
  if (typeof description !== 'string' || description.trim().length < 5 || description.length > 1500) {
    return res.status(400).json({ error: 'Description must be between 5 and 1500 characters.' });
  }

  const ai = createGeminiClient();
  if (!ai) {
    return res.status(503).json({ error: 'GEMINI_API_KEY not configured on server.' });
  }

  try {
    const parts: any[] = [
      {
        text: `Classify this Bangladesh citizen disaster report into one of the five hazards (flood, cyclone, earthquake, landslide, fire) and estimate initial severity (LOW, MODERATE, HIGH, SEVERE, CRITICAL) for human responder triage. Never claim auto-dispatch.\nReport: ${description.trim()}`,
      },
    ];

    if (
      typeof imageBase64 === 'string' &&
      imageBase64.length > 0 &&
      imageBase64.length < 4_000_000 &&
      typeof imageMimeType === 'string' &&
      /^image\/(jpeg|png|webp)$/.test(imageMimeType)
    ) {
      parts.unshift({
        inlineData: {
          mimeType: imageMimeType,
          data: imageBase64,
        },
      });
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
            suggestedHazard: {
              type: Type.STRING,
              enum: ['flood', 'cyclone', 'earthquake', 'landslide', 'fire'],
            },
            suggestedSeverity: {
              type: Type.STRING,
              enum: ['LOW', 'MODERATE', 'HIGH', 'SEVERE', 'CRITICAL'],
            },
            confidence: { type: Type.NUMBER },
            rationale: { type: Type.STRING },
          },
          required: ['suggestedHazard', 'suggestedSeverity', 'confidence', 'rationale'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    return res.json(parsed);
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || 'AI classification failed.' });
  }
});

// 6. Server-side Bengali / English Voice Report Transcription via gemini-3.5-transcribe
app.post('/api/ai/transcribe', async (req, res) => {
  const ip = req.ip || 'local';
  if (!checkRateLimit(ip, 15, 60_000)) {
    return res.status(429).json({ error: 'Rate limit exceeded.' });
  }

  const { audioBase64, mimeType, language } = req.body ?? {};
  if (
    typeof audioBase64 !== 'string' ||
    audioBase64.length === 0 ||
    audioBase64.length > 5_000_000 ||
    typeof mimeType !== 'string' ||
    !/^audio\/(webm|mp4|mpeg|wav|ogg|mp3)/.test(mimeType)
  ) {
    return res.status(400).json({ error: 'Valid audio payload (under 3.5MB) is required.' });
  }

  const ai = createGeminiClient();
  if (!ai) {
    return res.status(503).json({ error: 'GEMINI_API_KEY not configured on server for audio transcription.' });
  }

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType,
              data: audioBase64,
            },
          },
          {
            text:
              language === 'bn'
                ? 'Transcribe this Bengali emergency report accurately in Bengali script without inventing details.'
                : 'Transcribe this disaster report accurately in its spoken language (Bengali or English) without inventing details.',
          },
        ],
      },
    });

    return res.json({
      transcript: response.text?.trim() || '',
    });
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || 'Audio transcription failed.' });
  }
});

// 7. Smart Citizen Assistance, Verification, Allocation & Distribution APIs
const { resolveUserFromRequest } = registerReliefRoutes(app, createGeminiClient, checkRateLimit);

// 8. Additive & Independently Reversible Real-Time Live Monitoring Center Module
if (process.env.ENABLE_LIVE_MONITORING !== 'false') {
  registerLiveMonitoringRoutes(app, resolveUserFromRequest, checkRateLimit);
}

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PASHE ACHI AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
