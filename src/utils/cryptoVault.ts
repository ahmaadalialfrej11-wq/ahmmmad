import type { DailyUsage, OwnerPayoutSettings, UserProfile, VaultItem } from '../types';

const VAULT_STORAGE_KEY = 'tarjuman_encrypted_vault_v1';
const CRYPTO_KEY_STORAGE = 'tarjuman_device_aes_key_v1';
const PROFILE_STORAGE_KEY = 'tarjuman_user_profile_v1';
const USAGE_STORAGE_KEY = 'tarjuman_daily_usage_v1';
const PREFS_STORAGE_KEY = 'tarjuman_ui_prefs_v1';
const OWNER_PAYOUT_STORAGE_KEY = 'tarjuman_owner_payout_v1';

export const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
export const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;
export const FREE_TRIAL_DAILY_LIMIT = 25;

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(str: string): Uint8Array<ArrayBuffer> {
  const binary = atob(str);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function getOrCreateAesKey(): Promise<CryptoKey | null> {
  if (typeof window === 'undefined' || !window.crypto?.subtle) return null;
  try {
    const stored = localStorage.getItem(CRYPTO_KEY_STORAGE);
    if (stored) {
      const raw = fromBase64(stored);
      return await window.crypto.subtle.importKey('raw', raw, 'AES-GCM', true, ['encrypt', 'decrypt']);
    }
    const key = await window.crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
    const exported = new Uint8Array(await window.crypto.subtle.exportKey('raw', key));
    localStorage.setItem(CRYPTO_KEY_STORAGE, toBase64(exported));
    return key;
  } catch {
    return null;
  }
}

export async function loadEncryptedVault(): Promise<VaultItem[]> {
  try {
    const raw = localStorage.getItem(VAULT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { encrypted?: boolean; iv?: string; cipher?: string; items?: VaultItem[] };
    let items: VaultItem[] = [];

    if (parsed.encrypted && parsed.iv && parsed.cipher) {
      const key = await getOrCreateAesKey();
      if (!key) return [];
      const decrypted = await window.crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: fromBase64(parsed.iv) },
        key,
        fromBase64(parsed.cipher)
      );
      items = JSON.parse(new TextDecoder().decode(decrypted)) as VaultItem[];
    } else if (Array.isArray(parsed.items)) {
      items = parsed.items;
    }

    // Automatically purge expired items older than 30 days
    const now = Date.now();
    const valid = items.filter((item) => item.expiresAt > now);
    if (valid.length !== items.length) {
      await saveEncryptedVault(valid);
    }
    return valid;
  } catch {
    return [];
  }
}

export async function saveEncryptedVault(items: VaultItem[]): Promise<void> {
  const now = Date.now();
  const valid = items.filter((item) => item.expiresAt > now).slice(0, 60);
  const key = await getOrCreateAesKey();

  if (key && window.crypto?.subtle) {
    const iv = window.crypto.getRandomValues(new Uint8Array(12));
    const encoded = new TextEncoder().encode(JSON.stringify(valid));
    const encrypted = new Uint8Array(await window.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded));
    localStorage.setItem(
      VAULT_STORAGE_KEY,
      JSON.stringify({
        encrypted: true,
        iv: toBase64(iv),
        cipher: toBase64(encrypted),
      })
    );
  } else {
    localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify({ encrypted: false, items: valid }));
  }
}

export function loadUserProfile(): UserProfile {
  const now = Date.now();
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<UserProfile>;
      return {
        mode: parsed.mode === 'registered' ? 'registered' : 'guest',
        name: parsed.name || '',
        email: parsed.email || '',
        createdAt: parsed.createdAt || now,
        trialStartedAt: parsed.trialStartedAt || now,
        subscriptionStatus:
          parsed.subscriptionStatus === 'active' || parsed.subscriptionStatus === 'cancelled'
            ? parsed.subscriptionStatus
            : 'trial',
        subscriptionPlan: parsed.subscriptionPlan === 'plus_15eur' ? 'plus_15eur' : 'basic_8eur',
        paymentMethod: parsed.paymentMethod || 'apple_pay',
        lastPaymentRef: parsed.lastPaymentRef,
        lastPaymentAt: parsed.lastPaymentAt,
        dsgvoConsentAt: parsed.dsgvoConsentAt || now,
      };
    }
  } catch {
    // fallback below
  }
  const fresh: UserProfile = {
    mode: 'guest',
    name: '',
    email: '',
    createdAt: now,
    trialStartedAt: now,
    subscriptionStatus: 'trial',
    subscriptionPlan: 'basic_8eur',
    paymentMethod: 'apple_pay',
    dsgvoConsentAt: now,
  };
  localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(fresh));
  return fresh;
}

export function saveUserProfile(profile: UserProfile): void {
  localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
}

export function loadDailyUsage(): DailyUsage {
  const today = new Date().toISOString().slice(0, 10);
  try {
    const raw = localStorage.getItem(USAGE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DailyUsage;
      if (parsed.dateKey === today) return parsed;
    }
  } catch {
    // fallback
  }
  return { dateKey: today, count: 0 };
}

export function incrementDailyUsage(): DailyUsage {
  const current = loadDailyUsage();
  const next = { dateKey: current.dateKey, count: current.count + 1 };
  localStorage.setItem(USAGE_STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function loadUiPrefs(): { uiLang: 'ar' | 'de' | 'en'; largeText: boolean } {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { uiLang?: 'ar' | 'de' | 'en'; largeText?: boolean };
      return {
        uiLang: parsed.uiLang === 'de' || parsed.uiLang === 'en' ? parsed.uiLang : 'ar',
        largeText: Boolean(parsed.largeText),
      };
    }
  } catch {
    // ignore
  }
  return { uiLang: 'ar', largeText: false };
}

export function saveUiPrefs(prefs: { uiLang: 'ar' | 'de' | 'en'; largeText: boolean }): void {
  localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
}

export function loadOwnerPayoutSettings(): OwnerPayoutSettings {
  try {
    const raw = localStorage.getItem(OWNER_PAYOUT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<OwnerPayoutSettings>;
      return {
        accountHolder: parsed.accountHolder || '',
        iban: parsed.iban || '',
        bic: parsed.bic || '',
        bankName: parsed.bankName || '',
        paypalEmail: parsed.paypalEmail || '',
        updatedAt: parsed.updatedAt,
      };
    }
  } catch {
    // ignore
  }
  return {
    accountHolder: '',
    iban: '',
    bic: '',
    bankName: '',
    paypalEmail: '',
  };
}

export function saveOwnerPayoutSettings(settings: OwnerPayoutSettings): void {
  localStorage.setItem(
    OWNER_PAYOUT_STORAGE_KEY,
    JSON.stringify({ ...settings, updatedAt: Date.now() })
  );
}

export function purgeAllUserData(): void {
  localStorage.removeItem(VAULT_STORAGE_KEY);
  localStorage.removeItem(CRYPTO_KEY_STORAGE);
  localStorage.removeItem(PROFILE_STORAGE_KEY);
  localStorage.removeItem(USAGE_STORAGE_KEY);
}
