export type UiLang = 'ar' | 'de' | 'en';

export type AppTab = 'text' | 'call' | 'voice' | 'documents' | 'assistant' | 'billing' | 'account';

export type SubscriptionPlanId = 'basic_8eur' | 'plus_15eur';

export type PaymentMethodId = 'apple_pay' | 'google_pay' | 'paypal' | 'card' | 'sepa' | 'klarna';

export type TarjumanVoiceGender = 'male' | 'female';

// Supports 'auto' plus all 70 world ISO language codes in src/data/worldLanguages.ts
export type LangCode = string;

export interface VaultItem {
  id: string;
  kind: 'text' | 'document' | 'conversation';
  title: string;
  sourceLang: string;
  targetLang: string;
  sourceText: string;
  translatedText: string;
  summary?: string;
  importantItems?: Array<{ label: string; value: string }>;
  createdAt: number;
  expiresAt: number;
}

export interface UserProfile {
  mode: 'guest' | 'registered';
  name: string;
  email: string;
  createdAt: number;
  trialStartedAt: number;
  subscriptionStatus: 'trial' | 'active' | 'cancelled';
  subscriptionPlan: SubscriptionPlanId;
  paymentMethod: PaymentMethodId;
  lastPaymentRef?: string;
  lastPaymentAt?: number;
  dsgvoConsentAt: number;
}

export interface DailyUsage {
  dateKey: string;
  count: number;
}

export interface OwnerPayoutSettings {
  accountHolder: string;
  iban: string;
  bic: string;
  blz: string;
  bankName: string;
  paypalEmail: string;
  updatedAt?: number;
}

export interface OwnerOrderRecord {
  ref: string;
  plan: SubscriptionPlanId;
  amountEur: number;
  method: PaymentMethodId;
  country: string;
  createdAt: number;
}

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  attachmentName?: string;
  sources?: Array<{ title: string; url: string }>;
  places?: Array<{ name: string; url: string }>;
  thoughtSummary?: string;
  timestamp: number;
}

export interface GuideAction {
  actionType:
    | 'none'
    | 'open_tab'
    | 'set_languages'
    | 'open_camera'
    | 'toggle_large_text'
    | 'open_privacy'
    | 'open_billing'
    | 'open_live_voice'
    | 'open_call';
  label: string;
  targetTab?: AppTab;
  sourceLang?: LangCode;
  targetLang?: LangCode;
}
