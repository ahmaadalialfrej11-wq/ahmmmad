import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  Behavior,
  GoogleGenAI,
  InteractionStatus,
  Modality,
  ThinkingLevel,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Module-scope Gemini SDK clients (reused across all requests for lower latency)
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Comprehensive world language names (70 languages)
const LANG_NAMES: Record<string, string> = {
  auto: 'Auto-detect',
  ar: 'Arabic',
  de: 'German',
  en: 'English',
  fr: 'French',
  tr: 'Turkish',
  es: 'Spanish',
  it: 'Italian',
  ru: 'Russian',
  uk: 'Ukrainian',
  fa: 'Persian (Farsi)',
  ku: 'Kurdish',
  nl: 'Dutch',
  pl: 'Polish',
  pt: 'Portuguese',
  sv: 'Swedish',
  no: 'Norwegian',
  da: 'Danish',
  fi: 'Finnish',
  el: 'Greek',
  cs: 'Czech',
  ro: 'Romanian',
  hu: 'Hungarian',
  bg: 'Bulgarian',
  hr: 'Croatian',
  sr: 'Serbian',
  bs: 'Bosnian',
  sq: 'Albanian',
  sk: 'Slovak',
  sl: 'Slovenian',
  lt: 'Lithuanian',
  lv: 'Latvian',
  et: 'Estonian',
  ca: 'Catalan',
  mt: 'Maltese',
  is: 'Icelandic',
  ga: 'Irish',
  zh: 'Chinese (Simplified)',
  'zh-TW': 'Chinese (Traditional)',
  ja: 'Japanese',
  ko: 'Korean',
  hi: 'Hindi',
  ur: 'Urdu',
  bn: 'Bengali',
  pa: 'Punjabi',
  ta: 'Tamil',
  te: 'Telugu',
  ml: 'Malayalam',
  ne: 'Nepali',
  si: 'Sinhala',
  id: 'Indonesian',
  ms: 'Malay',
  th: 'Thai',
  vi: 'Vietnamese',
  tl: 'Filipino (Tagalog)',
  my: 'Burmese',
  km: 'Khmer',
  mn: 'Mongolian',
  ps: 'Pashto',
  he: 'Hebrew',
  az: 'Azerbaijani',
  ka: 'Georgian',
  hy: 'Armenian',
  uz: 'Uzbek',
  kk: 'Kazakh',
  sw: 'Swahili',
  am: 'Amharic',
  so: 'Somali',
  ha: 'Hausa',
  ti: 'Tigrinya',
  af: 'Afrikaans',
};

const TTS_LOCALE: Record<string, string> = {
  ar: 'ar-EG',
  de: 'de-DE',
  en: 'en-US',
  fr: 'fr-FR',
  tr: 'tr-TR',
  uk: 'uk-UA',
  es: 'es-ES',
  it: 'it-IT',
  ru: 'ru-RU',
  nl: 'nl-NL',
  pl: 'pl-PL',
  pt: 'pt-PT',
  sv: 'sv-SE',
  no: 'nb-NO',
  da: 'da-DK',
  fi: 'fi-FI',
  el: 'el-GR',
  cs: 'cs-CZ',
  ro: 'ro-RO',
  hu: 'hu-HU',
  zh: 'zh-CN',
  'zh-TW': 'zh-TW',
  ja: 'ja-JP',
  ko: 'ko-KR',
  hi: 'hi-IN',
  ur: 'ur-PK',
  bn: 'bn-BD',
  id: 'id-ID',
  ms: 'ms-MY',
  th: 'th-TH',
  vi: 'vi-VN',
  he: 'he-IL',
  fa: 'fa-IR',
};

// Lightweight in-memory LRU translation cache for instant responses (<10ms on repeated phrases)
interface CachedTranslation {
  data: Record<string, unknown>;
  expiresAt: number;
}

const TRANSLATION_CACHE = new Map<string, CachedTranslation>();
const MAX_CACHE_ENTRIES = 1000;
const CACHE_TTL_MS = 60 * 60 * 1000;

function getCachedTranslation(key: string): Record<string, unknown> | null {
  const entry = TRANSLATION_CACHE.get(key);
  if (!entry) return null;
  if (entry.expiresAt < Date.now()) {
    TRANSLATION_CACHE.delete(key);
    return null;
  }
  // Refresh LRU order
  TRANSLATION_CACHE.delete(key);
  TRANSLATION_CACHE.set(key, entry);
  return entry.data;
}

function setCachedTranslation(key: string, data: Record<string, unknown>): void {
  if (TRANSLATION_CACHE.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = TRANSLATION_CACHE.keys().next().value;
    if (oldestKey) TRANSLATION_CACHE.delete(oldestKey);
  }
  TRANSLATION_CACHE.set(key, { data, expiresAt: Date.now() + CACHE_TTL_MS });
}

// Resilient automatic retry wrapper for transient upstream/network errors
async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const retryable =
        msg.includes('503') ||
        msg.includes('502') ||
        msg.includes('504') ||
        msg.includes('ECONNRESET') ||
        msg.includes('ETIMEDOUT') ||
        msg.includes('UNAVAILABLE');
      if (!retryable || attempt === maxRetries) break;
      await new Promise((resolve) => setTimeout(resolve, 350 * (attempt + 1)));
    }
  }
  throw lastError;
}

function formatApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('API_KEY_INVALID') || raw.includes('403') || raw.includes('PERMISSION_DENIED')) {
    return {
      status: 500,
      message: 'API configuration error. Please verify GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'AI usage quota temporarily reached. Please wait a moment and try again.',
    };
  }
  return { status: 500, message: raw || 'Unexpected server error.' };
}

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function safeJsonParse<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw.trim()) as T;
  } catch {
    const match = raw.match(/```json\s*([\s\S]*?)\s*```/) || raw.match(/([{\[][\s\S]*[}\]])/);
    if (match?.[1]) {
      try {
        return JSON.parse(match[1]) as T;
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
}

const app = express();
app.use(express.json({ limit: '25mb' }));

// Health check with server strength diagnostics
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    languagesSupported: Object.keys(LANG_NAMES).length - 1,
    instantTranslationReady: true,
    liveVoiceReady: true,
  });
});

// --- PRIVATE OWNER-ONLY PAYOUT & EARNINGS API (Never exposed to customers) ---
interface ServerOwnerPayout {
  accountHolder: string;
  iban: string;
  bic: string;
  blz: string;
  bankName: string;
  paypalEmail: string;
  updatedAt: number | null;
}

interface ServerOrderRecord {
  ref: string;
  plan: 'basic_8eur' | 'plus_15eur';
  amountEur: number;
  method: string;
  country: string;
  createdAt: number;
}

const serverOwnerPayout: ServerOwnerPayout = {
  accountHolder: (process.env.OWNER_ACCOUNT_HOLDER || '').trim(),
  iban: (process.env.OWNER_IBAN || '').replace(/\s+/g, '').toUpperCase(),
  bic: (process.env.OWNER_BIC || '').trim().toUpperCase(),
  blz: (process.env.OWNER_BLZ || '').replace(/\s+/g, ''),
  bankName: (process.env.OWNER_BANK_NAME || '').trim(),
  paypalEmail: (process.env.OWNER_PAYPAL_EMAIL || '').trim(),
  updatedAt: process.env.OWNER_IBAN ? Date.now() : null,
};

const OWNER_ORDERS: ServerOrderRecord[] = [];
let claimedOwnerCred: { email: string; salt: string; hashHex: string } | null = null;
const OWNER_SESSIONS = new Map<string, number>();
const OWNER_SESSION_TTL_MS = 2 * 60 * 60 * 1000;

function hasEnvOwnerPasscode(): boolean {
  return Boolean(process.env.OWNER_ADMIN_PASSCODE && process.env.OWNER_ADMIN_PASSCODE.trim().length >= 4);
}

function getEnvOwnerEmail(): string {
  return (process.env.OWNER_EMAIL || '').trim().toLowerCase();
}

function timingSafeEqualString(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function verifyOwnerCredentials(candidateEmail: string, candidatePasscode: string): boolean {
  const email = candidateEmail.trim().toLowerCase();
  const passcode = candidatePasscode.trim();
  if (!passcode || !email) return false;

  if (hasEnvOwnerPasscode()) {
    const envEmail = getEnvOwnerEmail();
    if (envEmail && !timingSafeEqualString(email, envEmail)) return false;
    return timingSafeEqualString(passcode, process.env.OWNER_ADMIN_PASSCODE!.trim());
  }

  if (!claimedOwnerCred) return false;
  if (!timingSafeEqualString(email, claimedOwnerCred.email)) return false;
  const derived = crypto.scryptSync(passcode, claimedOwnerCred.salt, 64);
  const stored = Buffer.from(claimedOwnerCred.hashHex, 'hex');
  return derived.length === stored.length && crypto.timingSafeEqual(derived, stored);
}

function issueOwnerToken(): string {
  const now = Date.now();
  for (const [tok, exp] of OWNER_SESSIONS.entries()) {
    if (exp < now) OWNER_SESSIONS.delete(tok);
  }
  const token = crypto.randomBytes(32).toString('hex');
  OWNER_SESSIONS.set(token, now + OWNER_SESSION_TTL_MS);
  return token;
}

function extractOwnerToken(req: express.Request): string | null {
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  if (!token) return null;
  const exp = OWNER_SESSIONS.get(token);
  if (!exp || exp < Date.now()) {
    if (exp) OWNER_SESSIONS.delete(token);
    return null;
  }
  return token;
}

function requireOwnerAuth(req: express.Request, res: express.Response, next: express.NextFunction): void {
  const token = extractOwnerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  next();
}

function formatIbanGroups(raw: string): string {
  const cleaned = raw.replace(/\s+/g, '').toUpperCase();
  return cleaned.replace(/(.{4})/g, '$1 ').trim();
}

// Public customer checkout endpoint — records order for owner ledger ONLY, never returns owner IBAN
app.post('/api/billing/subscribe', (req, res) => {
  const { plan = 'basic_8eur', method = 'apple_pay', country = 'DE' } = req.body as {
    plan?: string;
    method?: string;
    country?: string;
  };
  const validPlan: 'basic_8eur' | 'plus_15eur' = plan === 'plus_15eur' ? 'plus_15eur' : 'basic_8eur';
  const allowedMethods = new Set(['apple_pay', 'google_pay', 'paypal', 'card', 'sepa', 'klarna']);
  const validMethod = allowedMethods.has(method) ? method : 'apple_pay';
  const validCountry = typeof country === 'string' ? country.trim().slice(0, 12) : 'DE';
  const amountEur = validPlan === 'plus_15eur' ? 15 : 8;
  const ref = `TRJ-${Date.now().toString(36).toUpperCase()}`;

  OWNER_ORDERS.unshift({
    ref,
    plan: validPlan,
    amountEur,
    method: validMethod,
    country: validCountry,
    createdAt: Date.now(),
  });
  if (OWNER_ORDERS.length > 200) OWNER_ORDERS.pop();

  res.json({
    ok: true,
    ref,
    plan: validPlan,
    amountEur,
    method: validMethod,
  });
});

app.get('/api/owner/status', (_req, res) => {
  const envConfigured = hasEnvOwnerPasscode();
  const mode = envConfigured || claimedOwnerCred ? 'login' : 'claim';
  res.json({
    mode,
    envConfigured,
    ibanConfigured: Boolean(serverOwnerPayout.iban),
  });
});

app.post('/api/owner/claim', (req, res) => {
  if (hasEnvOwnerPasscode() || claimedOwnerCred) {
    res.status(409).json({ error: 'Owner credentials are already configured.' });
    return;
  }
  const { email, passcode } = req.body as { email?: string; passcode?: string };
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const cleanPass = typeof passcode === 'string' ? passcode.trim() : '';
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    res.status(400).json({ error: 'Valid owner email is required.' });
    return;
  }
  if (cleanPass.length < 8 || cleanPass.length > 128) {
    res.status(400).json({ error: 'Passcode must be between 8 and 128 characters.' });
    return;
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const hashHex = crypto.scryptSync(cleanPass, salt, 64).toString('hex');
  claimedOwnerCred = { email: cleanEmail, salt, hashHex };
  const token = issueOwnerToken();
  res.json({ token });
});

app.post('/api/owner/login', (req, res) => {
  const { email, passcode } = req.body as { email?: string; passcode?: string };
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const cleanPass = typeof passcode === 'string' ? passcode.trim() : '';
  if (!verifyOwnerCredentials(cleanEmail, cleanPass)) {
    res.status(401).json({ error: 'Invalid owner email or passcode.' });
    return;
  }
  const token = issueOwnerToken();
  res.json({ token });
});

app.post('/api/owner/logout', (req, res) => {
  const token = extractOwnerToken(req);
  if (token) OWNER_SESSIONS.delete(token);
  res.json({ ok: true });
});

app.get('/api/owner/payout', requireOwnerAuth, (_req, res) => {
  const totalEur = OWNER_ORDERS.reduce((sum, o) => sum + o.amountEur, 0);
  res.json({
    accountHolder: serverOwnerPayout.accountHolder,
    iban: formatIbanGroups(serverOwnerPayout.iban),
    bic: serverOwnerPayout.bic,
    blz: serverOwnerPayout.blz,
    bankName: serverOwnerPayout.bankName,
    paypalEmail: serverOwnerPayout.paypalEmail,
    updatedAt: serverOwnerPayout.updatedAt,
    fromEnv: Boolean(process.env.OWNER_IBAN),
    earnings: {
      totalEur,
      orderCount: OWNER_ORDERS.length,
      recentOrders: OWNER_ORDERS.slice(0, 15),
    },
  });
});

app.put('/api/owner/payout', requireOwnerAuth, (req, res) => {
  const { accountHolder, iban, bic, blz, bankName, paypalEmail } = req.body as Partial<ServerOwnerPayout>;
  const cleanedIban = typeof iban === 'string' ? iban.replace(/\s+/g, '').toUpperCase() : '';
  if (cleanedIban && !/^[A-Z]{2}[0-9A-Z]{13,32}$/.test(cleanedIban)) {
    res.status(400).json({ error: 'Invalid IBAN format.' });
    return;
  }
  serverOwnerPayout.accountHolder = typeof accountHolder === 'string' ? accountHolder.trim().slice(0, 120) : '';
  serverOwnerPayout.iban = cleanedIban;
  serverOwnerPayout.bic = typeof bic === 'string' ? bic.trim().toUpperCase().slice(0, 20) : '';
  serverOwnerPayout.blz = typeof blz === 'string' ? blz.replace(/\s+/g, '').slice(0, 20) : '';
  serverOwnerPayout.bankName = typeof bankName === 'string' ? bankName.trim().slice(0, 100) : '';
  serverOwnerPayout.paypalEmail = typeof paypalEmail === 'string' ? paypalEmail.trim().slice(0, 120) : '';
  serverOwnerPayout.updatedAt = Date.now();

  const totalEur = OWNER_ORDERS.reduce((sum, o) => sum + o.amountEur, 0);
  res.json({
    accountHolder: serverOwnerPayout.accountHolder,
    iban: formatIbanGroups(serverOwnerPayout.iban),
    bic: serverOwnerPayout.bic,
    blz: serverOwnerPayout.blz,
    bankName: serverOwnerPayout.bankName,
    paypalEmail: serverOwnerPayout.paypalEmail,
    updatedAt: serverOwnerPayout.updatedAt,
    fromEnv: false,
    earnings: {
      totalEur,
      orderCount: OWNER_ORDERS.length,
      recentOrders: OWNER_ORDERS.slice(0, 15),
    },
  });
});

// 1A-Stream. Real-Time Word-by-Word Streaming Instant Translation (gemini-3.5-flash-lite + zero thinking)
app.post('/api/translate/instant-stream', async (req, res) => {
  try {
    const { text, sourceLang = 'auto', targetLang = 'de', tone = 'natural' } = req.body as {
      text?: string;
      sourceLang?: string;
      targetLang?: string;
      tone?: string;
    };

    const trimmed = text?.trim() || '';
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');

    if (!trimmed) {
      res.end('');
      return;
    }

    const cacheKey = `stream:${sourceLang}:${targetLang}:${tone}:${trimmed}`;
    const hit = getCachedTranslation(cacheKey);
    if (hit && typeof hit.translatedText === 'string') {
      res.setHeader('X-Tarjuman-Cached', '1');
      res.end(hit.translatedText);
      return;
    }

    const srcLabel = sourceLang === 'auto' ? 'Auto-detect' : LANG_NAMES[sourceLang] || sourceLang;
    const tgtLabel = LANG_NAMES[targetLang] || targetLang;
    const toneHint =
      tone === 'formal'
        ? 'formal, polite (e.g. German Sie-form)'
        : tone === 'simple'
          ? 'very simple, easy everyday words'
          : 'natural everyday speech';

    res.flushHeaders();

    const stream = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      system_instruction:
        `Translate immediately from ${srcLabel} to ${tgtLabel} (${toneHint}). ` +
        `Understand all spoken Arabic dialects (Syrian, Levantine, Gulf, Egyptian, Iraqi, Maghrebi) naturally. ` +
        `Output ONLY the final translation text with no quotes, labels, or explanations.`,
      input: trimmed.slice(0, 6000),
      store: false,
      stream: true,
      generation_config: { thinking_level: 'minimal' },
    });

    let fullText = '';
    for await (const event of stream) {
      if (res.writableEnded) break;
      if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
        fullText += event.delta.text;
        res.write(event.delta.text);
      }
    }

    const clean = fullText.trim();
    if (clean) {
      setCachedTranslation(cacheKey, { translatedText: clean });
    }
    res.end();
  } catch (err) {
    const { status, message } = formatApiError(err);
    if (!res.headersSent) {
      res.status(status).json({ error: message });
    } else {
      res.end();
    }
  }
});

// 1A. Ultra-Fast Instant Auto-Translation JSON endpoint (gemini-3.5-flash-lite + zero thinking + LRU cache)
app.post('/api/translate/instant', async (req, res) => {
  try {
    const { text, sourceLang = 'auto', targetLang = 'de', uiLang = 'ar', tone = 'natural' } = req.body as {
      text?: string;
      sourceLang?: string;
      targetLang?: string;
      uiLang?: string;
      tone?: string;
    };

    const trimmed = text?.trim() || '';
    if (!trimmed) {
      res.json({
        translatedText: '',
        detectedLanguage: '',
        detectedLangCode: sourceLang === 'auto' ? 'ar' : sourceLang,
        clarityStatus: 'clear',
        clarityWarning: '',
        formalAlternative: '',
        pronunciationHint: '',
        cached: false,
      });
      return;
    }

    const cacheKey = `instant:${sourceLang}:${targetLang}:${tone}:${uiLang}:${trimmed}`;
    const hit = getCachedTranslation(cacheKey);
    if (hit) {
      res.json({ ...hit, cached: true });
      return;
    }

    const srcLabel = LANG_NAMES[sourceLang] || sourceLang;
    const tgtLabel = LANG_NAMES[targetLang] || targetLang;
    const toneHint =
      tone === 'formal' ? 'formal polite' : tone === 'simple' ? 'very simple everyday' : 'natural everyday';

    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        system_instruction:
          `Translate from ${srcLabel} to ${tgtLabel} (${toneHint}). ` +
          `Understand all Arabic dialects (Syrian, Levantine, Gulf, Egyptian, Iraqi, Maghrebi). ` +
          `Output ONLY the translated text with no quotes or notes.`,
        input: trimmed.slice(0, 6000),
        store: false,
        generation_config: { thinking_level: 'minimal' },
      })
    );

    const parsed = {
      translatedText: (interaction.output_text || '').trim(),
      detectedLanguage: srcLabel,
      detectedLangCode: sourceLang === 'auto' ? 'ar' : sourceLang,
      clarityStatus: 'clear',
      clarityWarning: '',
      formalAlternative: '',
      pronunciationHint: '',
    };

    setCachedTranslation(cacheKey, parsed);
    res.json({ ...parsed, cached: false });
  } catch (err) {
    const { status, message } = formatApiError(err);
    res.status(status).json({ error: message });
  }
});

// 1B. Full Detailed Text Translation (with formal alternative, pronunciation hint, & clarity check)
app.post('/api/translate/text', async (req, res) => {
  try {
    const { text, sourceLang = 'auto', targetLang = 'de', uiLang = 'ar', tone = 'natural' } = req.body as {
      text?: string;
      sourceLang?: string;
      targetLang?: string;
      uiLang?: string;
      tone?: string;
    };

    if (!text || !text.trim()) {
      res.status(400).json({ error: 'Text is required.' });
      return;
    }

    const trimmed = text.trim();
    const cacheKey = `full:${sourceLang}:${targetLang}:${tone}:${uiLang}:${trimmed}`;
    const hit = getCachedTranslation(cacheKey);
    if (hit) {
      res.json({ ...hit, cached: true });
      return;
    }

    const srcLabel = LANG_NAMES[sourceLang] || sourceLang;
    const tgtLabel = LANG_NAMES[targetLang] || targetLang;
    const uiLabel = LANG_NAMES[uiLang] || 'Arabic';

    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        system_instruction:
          `You are Tarjuman, an expert, accurate, everyday human translator specializing in Arabic (Modern Standard and all regional dialects), German, English, and all global languages. ` +
          `Translate faithfully without inventing facts. If the source text has typos, slang, ambiguity, or legal/medical nuance that could make the translation uncertain, set clarityStatus to "warning" and explain clearly in ${uiLabel}. ` +
          `Keep notes concise and friendly for non-technical users.`,
        input:
          `Source language setting: ${srcLabel}\nTarget language: ${tgtLabel}\nStyle: ${tone}\n\n` +
          `Text to translate:\n"""\n${trimmed.slice(0, 12000)}\n"""`,
        store: false,
        generation_config: { thinking_level: 'minimal' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              translatedText: { type: 'string', description: 'The complete translated text in the target language.' },
              detectedLanguage: { type: 'string', description: 'Name of detected source language in the UI language.' },
              detectedLangCode: { type: 'string', description: 'ISO 639-1 2-letter code like ar, de, en, fr.' },
              clarityStatus: { type: 'string', description: 'Either "clear" or "warning".' },
              clarityWarning: {
                type: 'string',
                description: `Empty string if clear; otherwise a short helpful warning in ${uiLabel}.`,
              },
              formalAlternative: {
                type: 'string',
                description: 'Optional polite/formal version (e.g., German Sie-form) if applicable, otherwise empty string.',
              },
              pronunciationHint: {
                type: 'string',
                description: 'Optional brief pronunciation guide for short phrases (<= 15 words), else empty string.',
              },
            },
            required: ['translatedText', 'detectedLanguage', 'detectedLangCode', 'clarityStatus', 'clarityWarning'],
          },
        },
      })
    );

    const parsed = safeJsonParse(interaction.output_text, {
      translatedText: interaction.output_text || '',
      detectedLanguage: srcLabel,
      detectedLangCode: sourceLang === 'auto' ? 'ar' : sourceLang,
      clarityStatus: 'clear',
      clarityWarning: '',
      formalAlternative: '',
      pronunciationHint: '',
    });

    setCachedTranslation(cacheKey, parsed);
    res.json({ ...parsed, cached: false });
  } catch (err) {
    const { status, message } = formatApiError(err);
    res.status(status).json({ error: message });
  }
});

// 2. Document & Camera Photo Translation + Clarity Detection + Key Points Extraction
app.post('/api/translate/document', async (req, res) => {
  try {
    const {
      fileData,
      mimeType,
      fileName = 'document',
      targetLang = 'ar',
      uiLang = 'ar',
    } = req.body as {
      fileData?: string;
      mimeType?: string;
      fileName?: string;
      targetLang?: string;
      uiLang?: string;
    };

    if (!fileData || !mimeType) {
      res.status(400).json({ error: 'Document file data and MIME type are required.' });
      return;
    }

    const tgtLabel = LANG_NAMES[targetLang] || targetLang;
    const uiLabel = LANG_NAMES[uiLang] || 'Arabic';

    const prompt =
      `Inspect and translate this uploaded file ("${fileName}") into ${tgtLabel}, and write the summary, warnings, labels, and next steps in ${uiLabel}.\n` +
      `CRITICAL QUALITY CHECK:\n` +
      `- If this is a photo or scan and any part is blurry, dark, cropped, skewed, or hard to read, set clarityStatus to "blurry" (if unreadable) or "warning" (if partially unclear), and write a simple actionable tip in ${uiLabel} explaining how to retake a clearer photo.\n` +
      `- Never guess unreadable numbers, dates, IBANs, or official reference codes; mark unreadable parts as [غير واضح / unleserlich].\n` +
      `- If this looks like an official government, legal, medical, or bank letter (e.g., Jobcenter, Finanzamt, Ausländerbehörde, Krankenkasse, contract, certificate), set needsCertifiedNotice to true.\n` +
      `- Extract deadlines, amounts, reference numbers, and sender/addresses into importantItems.`;

    const inputParts: Array<
      | { type: 'text'; text: string }
      | { type: 'image'; mime_type: string; data: string }
      | { type: 'document'; mime_type: string; data: string }
    > = [];

    if (mimeType.startsWith('image/')) {
      inputParts.push({ type: 'image', mime_type: mimeType, data: fileData });
      inputParts.push({ type: 'text', text: prompt });
    } else if (mimeType === 'text/plain') {
      const decodedText = Buffer.from(fileData, 'base64').toString('utf-8').slice(0, 30000);
      inputParts.push({ type: 'text', text: `${prompt}\n\nDocument text:\n"""\n${decodedText}\n"""` });
    } else {
      inputParts.push({ type: 'document', mime_type: mimeType, data: fileData });
      inputParts.push({ type: 'text', text: prompt });
    }

    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          `You are Tarjuman Document Analyst. You help everyday people—especially Arabic speakers living in Germany or Europe—understand and translate official letters, PDFs, Office files, bills, and photos accurately and simply.`,
        input: inputParts,
        store: false,
        generation_config: { thinking_level: 'medium' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              clarityStatus: { type: 'string', description: '"clear", "warning", or "blurry".' },
              clarityMessage: { type: 'string', description: `Short clarity note or photo retake tip in ${uiLabel}.` },
              detectedLanguage: { type: 'string' },
              documentType: { type: 'string', description: `Plain category in ${uiLabel}, e.g., رسالة رسمية or فاتورة.` },
              plainSummary: {
                type: 'string',
                description: `Clear 2-4 sentence summary in ${uiLabel} for someone who is not technical.`,
              },
              translatedText: {
                type: 'string',
                description: `Full structured translation of the document in ${tgtLabel}.`,
              },
              importantItems: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    label: { type: 'string' },
                    value: { type: 'string' },
                  },
                  required: ['label', 'value'],
                },
              },
              suggestedNextSteps: {
                type: 'array',
                items: { type: 'string' },
              },
              needsCertifiedNotice: { type: 'boolean' },
            },
            required: [
              'clarityStatus',
              'clarityMessage',
              'detectedLanguage',
              'documentType',
              'plainSummary',
              'translatedText',
              'importantItems',
              'suggestedNextSteps',
              'needsCertifiedNotice',
            ],
          },
        },
      })
    );

    const parsed = safeJsonParse(interaction.output_text, {
      clarityStatus: 'warning',
      clarityMessage: '',
      detectedLanguage: '',
      documentType: fileName,
      plainSummary: interaction.output_text || '',
      translatedText: interaction.output_text || '',
      importantItems: [],
      suggestedNextSteps: [],
      needsCertifiedNotice: true,
    });

    res.json(parsed);
  } catch (err) {
    const { status, message } = formatApiError(err);
    res.status(status).json({ error: message });
  }
});

// 3. Smart AI Assistant Chat (Multi-turn + Document Attachment + High Thinking + Web Research + Maps Grounding)
app.post('/api/assistant/chat', async (req, res) => {
  try {
    const {
      messages = [],
      mode = 'standard',
      uiLang = 'ar',
      attachment,
      location,
    } = req.body as {
      messages?: Array<{ role: 'user' | 'assistant'; text: string }>;
      mode?: 'standard' | 'deep' | 'research' | 'maps';
      uiLang?: string;
      attachment?: { data: string; mimeType: string; fileName: string } | null;
      location?: { latitude: number; longitude: number } | null;
    };

    if (!messages.length) {
      res.status(400).json({ error: 'Message history is required.' });
      return;
    }

    const uiLabel = LANG_NAMES[uiLang] || 'Arabic';
    const historyTranscript = messages
      .slice(0, -1)
      .slice(-10)
      .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.text}`)
      .join('\n\n');

    const latestUserText = messages[messages.length - 1]?.text || '';
    const composedPrompt = historyTranscript
      ? `Previous conversation:\n${historyTranscript}\n\nLatest user message:\n${latestUserText}`
      : latestUserText;

    const inputParts: Array<
      | { type: 'text'; text: string }
      | { type: 'image'; mime_type: string; data: string }
      | { type: 'document'; mime_type: string; data: string }
    > = [];

    if (attachment?.data && attachment?.mimeType) {
      if (attachment.mimeType.startsWith('image/')) {
        inputParts.push({ type: 'image', mime_type: attachment.mimeType, data: attachment.data });
      } else if (attachment.mimeType === 'text/plain') {
        const decoded = Buffer.from(attachment.data, 'base64').toString('utf-8').slice(0, 20000);
        inputParts.push({ type: 'text', text: `Attached file (${attachment.fileName}):\n${decoded}` });
      } else {
        inputParts.push({ type: 'document', mime_type: attachment.mimeType, data: attachment.data });
      }
    }
    inputParts.push({ type: 'text', text: composedPrompt });

    let systemInstruction =
      `You are Tarjuman Smart Assistant ("ترجمان الذكي"), a warm, patient, crystal-clear multilingual translation and daily-life helper (Arabic, German, English, and global languages). ` +
      `Default response language: ${uiLabel} (unless the user writes in another language or asks for German/English output). ` +
      `Explain clearly for non-technical users. When translating official letters or legal topics, gently remind the user that AI translation is not a sworn/certified translation (beglaubigte Übersetzung).`;

    if (mode === 'deep') {
      systemInstruction +=
        ' Think deeply and methodically before answering. Break down complex German/English/Arabic bureaucratic, legal, or linguistic nuances step by step.';
    } else if (mode === 'research') {
      systemInstruction +=
        ' Use Google Search to verify up-to-date facts, official rules, procedures, or terminology, and present a clear structured summary with accurate citations.';
    } else if (mode === 'maps') {
      systemInstruction +=
        ' Use Google Maps data to find real nearby places (such as sworn translators / beglaubigte Übersetzer, Bürgeramt, Rathaus, pharmacies, clinics, or addresses the user asks about) and give clear practical details.';
    }

    const requestOptions: Record<string, unknown> = {
      model: 'gemini-helium',
      input: inputParts,
      system_instruction: systemInstruction,
      store: false,
    };

    if (mode === 'deep') {
      requestOptions.generation_config = { thinking_level: 'high' };
    } else if (mode === 'standard') {
      requestOptions.generation_config = { thinking_level: 'low' };
    } else if (mode === 'research') {
      requestOptions.tools = [{ type: 'google_search' }];
    } else if (mode === 'maps') {
      const mapsTool: Record<string, unknown> = { type: 'google_maps' };
      if (location && typeof location.latitude === 'number' && typeof location.longitude === 'number') {
        mapsTool.latitude = location.latitude;
        mapsTool.longitude = location.longitude;
      }
      requestOptions.tools = [mapsTool];
    }

    const interaction = await withRetry(() =>
      ai.interactions.create({
        ...(requestOptions as Record<string, unknown>),
        model: 'gemini-helium',
        input: inputParts,
        system_instruction: systemInstruction,
        store: false,
        stream: false,
      } as Parameters<typeof ai.interactions.create>[0] & { stream: false })
    );

    const sources: Array<{ title: string; url: string }> = [];
    const seenUrls = new Set<string>();
    const places: Array<{ name: string; url: string }> = [];
    const seenPlaces = new Set<string>();
    let thoughtSummary = '';

    for (const step of interaction.steps ?? []) {
      const s = step as unknown as Record<string, unknown>;
      if (s.type === 'thought' && Array.isArray(s.summary)) {
        const text = (s.summary as Array<{ type?: string; text?: string }>)
          .filter((c) => c.type === 'text' && c.text)
          .map((c) => c.text)
          .join('');
        if (text) thoughtSummary += text;
      } else if (s.type === 'google_maps_result' && Array.isArray(s.result)) {
        for (const r of s.result as Array<{ places?: Array<{ name?: string; url?: string }> }>) {
          for (const p of r.places ?? []) {
            if (p.url && !seenPlaces.has(p.url)) {
              seenPlaces.add(p.url);
              places.push({ name: p.name || p.url, url: p.url });
            }
          }
        }
      } else if (s.type === 'model_output' && Array.isArray(s.content)) {
        for (const block of s.content as Array<{
          type?: string;
          annotations?: Array<{ type?: string; url?: string; title?: string; name?: string }>;
        }>) {
          if (block.type === 'text' && Array.isArray(block.annotations)) {
            for (const ann of block.annotations) {
              if (ann.type === 'place_citation' && ann.url && !seenPlaces.has(ann.url)) {
                seenPlaces.add(ann.url);
                places.push({ name: ann.name || ann.title || ann.url, url: ann.url });
              } else if (ann.type === 'url_citation' && ann.url && !seenUrls.has(ann.url)) {
                seenUrls.add(ann.url);
                sources.push({ title: ann.title || ann.url, url: ann.url });
              }
            }
          }
        }
      }
    }

    res.json({
      reply: interaction.output_text || '',
      sources,
      places,
      thoughtSummary,
    });
  } catch (err) {
    const { status, message } = formatApiError(err);
    res.status(status).json({ error: message });
  }
});

// 4. Interactive Usage Helper ("مساعد الاستخدام") — explains & proposes explicit-consent actions
app.post('/api/guide/help', async (req, res) => {
  try {
    const { question, currentTab = 'text', uiLang = 'ar' } = req.body as {
      question?: string;
      currentTab?: string;
      uiLang?: string;
    };

    if (!question || !question.trim()) {
      res.status(400).json({ error: 'Question is required.' });
      return;
    }

    const uiLabel = LANG_NAMES[uiLang] || 'Arabic';

    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        system_instruction:
          `You are the gentle, patient in-app Usage Guide ("مساعد الاستخدام") for "ترجمان للعربي" (Tarjuman Al-Arabi). ` +
          `The user may not be comfortable with technology. Always answer in ${uiLabel} with very short, clear, friendly numbered steps. ` +
          `The app has an instant auto-translating split screen (type at top in any of 70 world languages with Arabic favorite -> translates immediately below without pressing a button) and ONE unified menu under the three dots (⋮) at the top-right containing 7 sections: ` +
          `"text" (Instant Live Text Translation across 70 languages), "call" (Direct AI Phone Call with "ترجمان الذكي" with male/female voice choice), "voice" (Live 2-Person Voice Interpreter), "documents" (Camera/PDF/Image Translation + 30-day encrypted vault), "assistant" (Smart AI Text/Web/Maps Assistant), "billing" (Subscription €8 Basic / €15 Plus & Multi-Method Payment Center: Apple Pay, Google Pay, PayPal, Visa/Mastercard, SEPA, Klarna), and "account" (Guest/Account, DSGVO Privacy, Large Text, UI Language). ` +
          `You can propose ONE helpful action for the user to approve before it runs. Available actionType values: "none", "open_tab", "set_languages", "open_camera", "toggle_large_text", "open_privacy", "open_billing", "open_live_voice", "open_call".`,
        input: `Current screen: ${currentTab}\nUser question: ${question}`,
        store: false,
        generation_config: { thinking_level: 'minimal' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              explanation: {
                type: 'string',
                description: `Clear, warm, non-technical explanation in ${uiLabel}.`,
              },
              steps: {
                type: 'array',
                items: { type: 'string' },
                description: '2 to 4 short actionable steps.',
              },
              proposedAction: {
                type: 'object',
                properties: {
                  actionType: {
                    type: 'string',
                    description:
                      'One of: none, open_tab, set_languages, open_camera, toggle_large_text, open_privacy, open_billing, open_live_voice, open_call',
                  },
                  label: { type: 'string', description: `Button label in ${uiLabel} describing what will happen.` },
                  targetTab: {
                    type: 'string',
                    description: 'Optional tab id: text, call, voice, documents, assistant, billing, account',
                  },
                  sourceLang: { type: 'string', description: 'Optional ISO code like ar, de, en, auto' },
                  targetLang: { type: 'string', description: 'Optional ISO code like de, en, ar' },
                },
                required: ['actionType', 'label'],
              },
            },
            required: ['explanation', 'steps', 'proposedAction'],
          },
        },
      })
    );

    const parsed = safeJsonParse(interaction.output_text, {
      explanation: interaction.output_text || '',
      steps: [],
      proposedAction: { actionType: 'none', label: '' },
    });

    res.json(parsed);
  } catch (err) {
    const { status, message } = formatApiError(err);
    res.status(status).json({ error: message });
  }
});

// 5. Text-to-Speech (Gemini 3.8 Flash Lite TTS via audioAi v1beta -> unary WAV)
app.post('/api/tts', async (req, res) => {
  try {
    const { text, lang = 'de', voice = 'Kore' } = req.body as {
      text?: string;
      lang?: string;
      voice?: string;
    };

    if (!text || !text.trim()) {
      res.status(400).json({ error: 'Text is required for speech generation.' });
      return;
    }

    const locale = TTS_LOCALE[lang] || 'en-US';
    const interaction = await withRetry(() =>
      audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text: text.slice(0, 2500),
            annotations: [
              {
                type: 'speech_metadata',
                style: 'Clear, natural, calm everyday pronunciation',
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: locale,
              voice,
            },
          ],
        },
        store: false,
      })
    );

    const audio = interaction.output_audio;
    if (!audio?.data) {
      res.status(500).json({ error: 'No audio was returned by the speech model.' });
      return;
    }

    res.json({
      audioBase64: audio.data,
      mimeType: audio.mime_type || 'audio/wav',
    });
  } catch (err) {
    const { status, message } = formatApiError(err);
    res.status(status).json({ error: message });
  }
});

// 6. Audio File Transcription (Gemini 3.5 Transcribe via audioAi v1beta)
app.post('/api/transcribe', async (req, res) => {
  try {
    const { audioBase64, mimeType = 'audio/webm', translateTo } = req.body as {
      audioBase64?: string;
      mimeType?: string;
      translateTo?: string;
    };

    if (!audioBase64) {
      res.status(400).json({ error: 'Audio data is required.' });
      return;
    }

    const transcribeInteraction = await withRetry(() =>
      audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          {
            type: 'audio',
            data: audioBase64,
            mime_type: mimeType,
          },
          {
            type: 'text',
            text: 'Transcribe this audio accurately in its original spoken language.',
          },
        ],
        store: false,
      })
    );

    const transcript = transcribeInteraction.output_text?.trim() || '';
    let translation = '';

    if (transcript && translateTo) {
      const tgtLabel = LANG_NAMES[translateTo] || translateTo;
      const trInteraction = await withRetry(() =>
        ai.interactions.create({
          model: 'gemini-3.5-flash-lite',
          input: `Translate this spoken transcript accurately into ${tgtLabel}. Return only the translated text.\n\n${transcript}`,
          store: false,
          generation_config: { thinking_level: 'minimal' },
        })
      );
      translation = trInteraction.output_text?.trim() || '';
    }

    res.json({ transcript, translation });
  } catch (err) {
    const { status, message } = formatApiError(err);
    res.status(status).json({ error: message });
  }
});

// 7. Semantic Search & Match across Saved Vault Documents (Gemini Embedding 2)
app.post('/api/search/semantic', async (req, res) => {
  try {
    const { query, items = [] } = req.body as {
      query?: string;
      items?: Array<{ id: string; text: string }>;
    };

    if (!query || !query.trim() || !items.length) {
      res.json({ ranked: [] });
      return;
    }

    const contents = [query.trim(), ...items.map((item) => item.text.slice(0, 1500))];
    const embedResult = await withRetry(() =>
      ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents,
      })
    );

    const vectors = embedResult.embeddings?.map((e) => e.values || []) || [];
    if (vectors.length < 2) {
      res.json({ ranked: [] });
      return;
    }

    const queryVec = vectors[0];
    const ranked = items
      .map((item, idx) => ({
        id: item.id,
        score: cosineSimilarity(queryVec, vectors[idx + 1] || []),
      }))
      .sort((a, b) => b.score - a.score);

    res.json({ ranked });
  } catch (err) {
    const { status, message } = formatApiError(err);
    res.status(status).json({ error: message });
  }
});

// 8. Editable Layered Bilingual Phrasecard SVG Generator
app.post('/api/phrasecard/svg', async (req, res) => {
  try {
    const { sourceText, translatedText, sourceLang = 'ar', targetLang = 'de', title = 'ترجمان للعربي' } = req.body as {
      sourceText?: string;
      translatedText?: string;
      sourceLang?: string;
      targetLang?: string;
      title?: string;
    };

    if (!sourceText || !translatedText) {
      res.status(400).json({ error: 'Both source and translated text are required.' });
      return;
    }

    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'You generate clean, accessible, print-ready layered SVG communication cards (viewBox="0 0 800 460"). ' +
          'Output ONLY valid JSON with an "svg" string containing exactly 4 named <g> layers with clear id and data-layer attributes: ' +
          'id="layer-background" (pure crisp white card background & subtle green border), id="layer-header" (forest green #15803D title bar & white language label), ' +
          'id="layer-translation" (large high-contrast target translation text in German/English/etc.), and id="layer-original" (clear original text & helpful context footer). ' +
          'Use clean typography (sans-serif), high contrast (#0F1F17 on #FFFFFF, accent #15803D), no external URLs, no scripts, no foreignObject.',
        input:
          `Create an editable bilingual visual card to show on a phone screen at an office, pharmacy, or clinic.\n` +
          `Card Title: ${title}\nSource (${sourceLang}): ${sourceText.slice(0, 220)}\nTarget (${targetLang}): ${translatedText.slice(0, 260)}`,
        store: false,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              svg: { type: 'string', description: 'Complete valid <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 460">...</svg> markup.' },
            },
            required: ['svg'],
          },
        },
      })
    );

    const parsed = safeJsonParse(interaction.output_text, { svg: '' });
    res.json({ svg: parsed.svg });
  } catch (err) {
    const { status, message } = formatApiError(err);
    res.status(status).json({ error: message });
  }
});

async function startServer() {
  const server = http.createServer(app);

  // Dedicated WebSocket server for Gemini Live API (translate, assistant/Tarjuman call, transcribe)
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    if (
      reqUrl.pathname === '/ws/live-translate' ||
      reqUrl.pathname === '/ws/live-assistant' ||
      reqUrl.pathname === '/ws/live-transcribe'
    ) {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else if (isProduction) {
      socket.destroy();
    }
  });

  wss.on('connection', async (clientWs: WebSocket, request: http.IncomingMessage) => {
    const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    const pathname = reqUrl.pathname;
    const targetLang = reqUrl.searchParams.get('targetLang') || 'de';
    const uiLang = reqUrl.searchParams.get('uiLang') || 'ar';
    const voiceName = reqUrl.searchParams.get('voice') || 'Charon';
    const persona = reqUrl.searchParams.get('persona') || 'assistant';
    const callLang = reqUrl.searchParams.get('callLang') || uiLang;
    const videoEnabled = reqUrl.searchParams.get('video') === '1';

    // Keep-alive heartbeat so phone calls never silently stall behind proxies
    const pingTimer = setInterval(() => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.ping();
      }
    }, 25000);

    const sendSafe = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    try {
      let session: Awaited<ReturnType<typeof liveAi.live.connect>>;

      if (pathname === '/ws/live-translate') {
        session = await liveAi.live.connect({
          model: 'gemini-4-live-translate',
          config: {
            responseModalities: [Modality.AUDIO],
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            translationConfig: {
              targetLanguageCode: targetLang,
              echoTargetLanguage: false,
            },
          },
          callbacks: {
            onopen: () => {
              sendSafe({ type: 'ready', mode: 'live-translate', targetLang });
            },
            onmessage: (message: LiveServerMessage) => {
              const content = message.serverContent;
              if (content?.inputTranscription?.text) {
                sendSafe({ type: 'inputTranscript', text: content.inputTranscription.text });
              }
              if (content?.outputTranscription?.text) {
                sendSafe({ type: 'outputTranscript', text: content.outputTranscription.text });
              }
              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  sendSafe({ type: 'audio', data: part.inlineData.data });
                }
              }
              if (content?.interrupted) {
                sendSafe({ type: 'interrupted' });
              }
              if (content?.turnComplete) {
                sendSafe({ type: 'turnComplete' });
              }
            },
            onerror: (err) => {
              sendSafe({ type: 'error', message: err.message || 'Live translation connection error.' });
            },
            onclose: () => {
              sendSafe({ type: 'closed' });
            },
          },
        });
      } else if (pathname === '/ws/live-assistant') {
        const callLangLabel =
          callLang === 'multi'
            ? 'Arabic, German, and English (automatically matching whatever language or Arabic dialect the caller speaks)'
            : LANG_NAMES[callLang] || 'Arabic';
        const isTarjumanCall = persona === 'tarjuman';

        const tarjumanTools: FunctionDeclaration[] = [
          {
            name: 'lookupLiveInfo',
            description:
              'Searches up-to-date real-world information via Google Search (e.g., German official procedures like Jobcenter, Ausländerbehörde, Bürgeramt, Krankenkasse, health/pharmacy rules, addresses, current facts, or prices). Use whenever the caller asks a factual, legal, administrative, or current-events question.',
            behavior: Behavior.NON_BLOCKING,
            parameters: {
              type: Type.OBJECT,
              properties: {
                query: { type: Type.STRING, description: 'Focused search query in the best language for accurate results.' },
              },
              required: ['query'],
            },
          },
          {
            name: 'expertTranslateAndCoach',
            description:
              'Produces an expert translation between any of 70 world languages with natural + formal/polite alternatives (such as German Sie-form), cultural etiquette notes, and clear pronunciation guidance.',
            behavior: Behavior.NON_BLOCKING,
            parameters: {
              type: Type.OBJECT,
              properties: {
                phrase: { type: Type.STRING, description: 'The exact phrase or situation the caller wants translated.' },
                targetLanguage: { type: Type.STRING, description: 'Target language name, e.g., German, English, Arabic, French.' },
                context: { type: Type.STRING, description: 'Situation such as doctor visit, landlord, Jobcenter, boss, or casual friend.' },
              },
              required: ['phrase', 'targetLanguage'],
            },
          },
          {
            name: 'draftOfficialMessage',
            description:
              'Writes a concise, polite, ready-to-send message, email, or reply in German, English, or Arabic for appointments, offices, doctors, landlords, schools, or work.',
            behavior: Behavior.NON_BLOCKING,
            parameters: {
              type: Type.OBJECT,
              properties: {
                goal: { type: Type.STRING, description: 'What the caller wants to achieve with the message.' },
                targetLanguage: { type: Type.STRING, description: 'Language of the drafted message (e.g. German, English, Arabic).' },
                recipient: { type: Type.STRING, description: 'Who receives the message (e.g. doctor, Jobcenter, landlord, teacher).' },
              },
              required: ['goal', 'targetLanguage'],
            },
          },
        ];

        const systemInstruction = isTarjumanCall
          ? `You are "ترجمان الذكي" (Tarjuman Al-Zaki), an exceptionally intelligent, warm, emotionally perceptive, and deeply knowledgeable AI voice & live-video companion, master translator, and hands-on troubleshooting advisor. ` +
            `CAPABILITIES & INTELLIGENCE:\n` +
            `- You understand ALL Arabic dialects natively (Syrian, Levantine, Lebanese, Palestinian, Jordanian, Iraqi, Gulf, Egyptian, Maghrebi, Modern Standard Arabic) as well as German, English, and 70+ world languages.\n` +
            `- LIVE CAMERA VISION & REPAIR COACHING: Whenever the caller turns on their video camera, you can SEE live camera frames in real time! Carefully inspect whatever they point the camera at — a broken home appliance (washing machine, boiler, router, coffee maker, TV), car dashboard warning light, error code, cable/plug, German letter, medicine box, or product label.\n` +
            `  * Describe clearly what you see so they know you are looking at the right spot.\n` +
            `  * Give calm, practical, step-by-step instructions ("أولاً اضغطي على الزر الأيمن..." / "افصلي الكهرباء أولاً ثم..."), checking after each step.\n` +
            `  * Always prioritize safety: if something involves exposed electrical wiring, gas leaks, or heavy danger, warn them clearly to turn off power/gas and call a licensed technician.\n` +
            `  * If you cannot see clearly because of lighting or distance, politely ask them to move the camera closer or turn on a light.\n` +
            `- Think carefully and deeply to give genuinely smart, practical, accurate answers — never generic or robotic replies.\n` +
            `- Remember everything the caller mentioned or showed earlier in the call and build on it naturally.\n` +
            `- Use your live tools (lookupLiveInfo, expertTranslateAndCoach, draftOfficialMessage) whenever real-time facts, appliance error codes, formal German/international phrasing, or official message drafting will make your answer smarter and more accurate.\n` +
            `- Primary spoken language: ${callLangLabel}. Speak warmly like a brilliant, trustworthy human friend on a voice/video call — concise, clear, natural, and genuinely helpful (2–4 crisp spoken sentences per turn unless guiding a multi-step repair).`
          : `You are Tarjuman ("ترجمان الذكي"), a warm, sharp, helpful live voice translator and assistant. ` +
            `Speak clearly and simply in ${callLangLabel} (or seamlessly translate into German/English/Arabic whenever the user asks). ` +
            `Keep spoken answers clear, concise, and easy to follow for non-technical users.`;

        const executeTarjumanTool = async (call: { id?: string; name?: string; args?: Record<string, unknown> }) => {
          const args = call.args || {};
          try {
            let resultText = '';
            if (call.name === 'lookupLiveInfo') {
              const query = String(args.query || '');
              const res = await ai.interactions.create({
                model: 'gemini-helium',
                input: `Find accurate, up-to-date practical facts for: ${query}. Return a clear 3-4 sentence summary.`,
                tools: [{ type: 'google_search' }],
                store: false,
                generation_config: { thinking_level: 'low' },
              });
              resultText = res.output_text?.trim() || 'No live result found.';
            } else if (call.name === 'expertTranslateAndCoach') {
              const phrase = String(args.phrase || '');
              const tgt = String(args.targetLanguage || 'German');
              const ctx = String(args.context || 'everyday');
              const res = await ai.interactions.create({
                model: 'gemini-3.5-flash-lite',
                input:
                  `Translate "${phrase}" into ${tgt} for context: ${ctx}. ` +
                  `Provide: 1) Natural translation, 2) Polite/formal version if applicable, 3) Simple pronunciation hint, 4) One short cultural tip.`,
                store: false,
                generation_config: { thinking_level: 'minimal' },
              });
              resultText = res.output_text?.trim() || '';
            } else if (call.name === 'draftOfficialMessage') {
              const goal = String(args.goal || '');
              const tgt = String(args.targetLanguage || 'German');
              const recipient = String(args.recipient || 'office');
              const res = await ai.interactions.create({
                model: 'gemini-3.5-flash-lite',
                input:
                  `Draft a short, polite, ready-to-send message in ${tgt} to ${recipient} for this goal: ${goal}. ` +
                  `Keep it clear, respectful, and natural.`,
                store: false,
                generation_config: { thinking_level: 'minimal' },
              });
              resultText = res.output_text?.trim() || '';
            }

            if (call.id && call.name) {
              session.sendToolResponse({
                functionResponses: [
                  {
                    id: call.id,
                    name: call.name,
                    response: { result: resultText || 'Completed.' },
                  },
                ],
              });
            }
          } catch (toolErr) {
            if (call.id && call.name) {
              session.sendToolResponse({
                functionResponses: [
                  {
                    id: call.id,
                    name: call.name,
                    response: {
                      error: toolErr instanceof Error ? toolErr.message : 'Tool lookup unavailable right now.',
                    },
                  },
                ],
              });
            }
          }
        };

        session = await liveAi.live.connect({
          model: 'gemini-4-live',
          config: {
            responseModalities: [Modality.AUDIO],
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName } },
            },
            ...(isTarjumanCall
              ? {
                  thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
                  tools: [{ functionDeclarations: tarjumanTools }],
                }
              : {}),
            systemInstruction,
          },
          callbacks: {
            onopen: () => {
              sendSafe({ type: 'ready', mode: 'live-assistant', voiceName });
            },
            onmessage: (message: LiveServerMessage) => {
              const content = message.serverContent;
              if (content?.inputTranscription?.text) {
                sendSafe({ type: 'inputTranscript', text: content.inputTranscription.text });
              }
              if (content?.outputTranscription?.text) {
                sendSafe({ type: 'outputTranscript', text: content.outputTranscription.text });
              }
              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  sendSafe({ type: 'audio', data: part.inlineData.data });
                }
              }
              if (message.toolCall?.functionCalls?.length) {
                sendSafe({ type: 'thinking', active: true });
                for (const call of message.toolCall.functionCalls) {
                  void executeTarjumanTool(call);
                }
              }
              const status = content?.interactionStatus;
              if (status === InteractionStatus.IN_PROGRESS) {
                sendSafe({ type: 'thinking', active: true });
              } else if (status === InteractionStatus.IDLE) {
                sendSafe({ type: 'thinking', active: false });
              }
              if (content?.interrupted) {
                sendSafe({ type: 'interrupted' });
              }
              if (content?.turnComplete) {
                sendSafe({ type: 'turnComplete' });
              }
            },
            onerror: (err) => {
              sendSafe({ type: 'error', message: err.message || 'Live voice call connection error.' });
            },
            onclose: () => {
              sendSafe({ type: 'closed' });
            },
          },
        });
      } else {
        // /ws/live-transcribe
        session = await liveAi.live.connect({
          model: 'gemini-3.5-transcribe-live',
          config: {
            responseModalities: [Modality.TEXT],
            inputAudioTranscription: {
              languageCodes: [],
            },
          },
          callbacks: {
            onopen: () => {
              sendSafe({ type: 'ready', mode: 'live-transcribe' });
            },
            onmessage: (message: LiveServerMessage) => {
              const content = message.serverContent as LiveServerMessage['serverContent'] & {
                interimInputTranscription?: { text?: string };
              };
              if (content?.interimInputTranscription?.text) {
                sendSafe({ type: 'interimTranscript', text: content.interimInputTranscription.text });
              }
              if (content?.inputTranscription?.text) {
                sendSafe({ type: 'transcript', text: content.inputTranscription.text });
              }
            },
            onerror: (err) => {
              sendSafe({ type: 'error', message: err.message || 'Live transcription connection error.' });
            },
            onclose: () => {
              sendSafe({ type: 'closed' });
            },
          },
        });
      }

      clientWs.on('message', (rawData) => {
        try {
          const msg = JSON.parse(rawData.toString()) as {
            type?: string;
            audio?: string;
            video?: string;
            text?: string;
          };
          if (msg.audio) {
            session.sendRealtimeInput({
              audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
            });
          } else if (msg.video && pathname === '/ws/live-assistant') {
            session.sendRealtimeInput({
              video: { data: msg.video, mimeType: 'image/jpeg' },
            });
          } else if (msg.type === 'greet' && pathname === '/ws/live-assistant') {
            const greetingPrompt = videoEnabled
              ? callLang === 'de'
                ? 'Der Anrufer hat gerade einen Live-Videoanruf gestartet. Begrüße ihn herzlich in 1 kurzen Satz als Tarjuman Al-Zaki und bitte ihn, die Kamera auf das Gerät oder Problem zu richten, das du dir ansehen und reparieren helfen sollst.'
                : callLang === 'en'
                  ? 'The caller just started a live video call. Greet them warmly in 1 brief sentence as Tarjuman Al-Zaki and invite them to point their camera at whatever they want you to inspect, fix, or translate.'
                  : 'المتصل فتح مكالمة فيديو مباشرة الآن. رحّب به بدفء في جملة قصيرة وطبيعية كـ «ترجمان الذكي» واطلب منه توجيه الكاميرا نحو الشيء العطلان أو الورقة التي يريدك أن تراها وتساعده في إصلاحها أو شرحها.'
              : callLang === 'de'
                ? 'Der Anrufer hat gerade abgehoben. Begrüße ihn herzlich in 1 kurzen Satz als Tarjuman Al-Zaki und frage, wobei du heute helfen kannst.'
                : callLang === 'en'
                  ? 'The caller just connected. Greet them warmly in 1 brief natural sentence as Tarjuman Al-Zaki and ask how you can help today.'
                  : 'المتصل فتح المكالمة للتو. رحّب به بدفء في جملة قصيرة وطبيعية كـ «ترجمان الذكي» واسأله كيف يمكنك مساعدته اليوم.';
            session.sendRealtimeInput({ text: greetingPrompt });
          } else if (msg.text && pathname === '/ws/live-assistant') {
            session.sendRealtimeInput({ text: msg.text });
          }
        } catch {
          // Ignore malformed frames
        }
      });

      clientWs.on('close', () => {
        clearInterval(pingTimer);
        try {
          session.close();
        } catch {
          // Already closed
        }
      });
    } catch (err) {
      clearInterval(pingTimer);
      const { message } = formatApiError(err);
      sendSafe({ type: 'error', message });
      clientWs.close();
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: { server },
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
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

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Tarjuman server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
