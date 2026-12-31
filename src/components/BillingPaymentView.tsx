import React, { useState } from 'react';
import {
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  CreditCard,
  Landmark,
  ShieldCheck,
  Smartphone,
  Wallet,
} from 'lucide-react';
import { COPY } from '../i18n';
import type {
  DailyUsage,
  OwnerPayoutSettings,
  PaymentMethodId,
  SubscriptionPlanId,
  UiLang,
  UserProfile,
} from '../types';
import {
  FREE_TRIAL_DAILY_LIMIT,
  THREE_DAYS_MS,
  loadOwnerPayoutSettings,
  saveOwnerPayoutSettings,
} from '../utils/cryptoVault';

interface BillingPaymentViewProps {
  uiLang: UiLang;
  profile: UserProfile;
  usage: DailyUsage;
  onUpdateProfile: (next: UserProfile) => void;
}

const COUNTRIES = [
  { code: 'DE', ar: 'ألمانيا (EUR €)', de: 'Deutschland (EUR €)', en: 'Germany (EUR €)' },
  { code: 'AT', ar: 'النمسا (EUR €)', de: 'Österreich (EUR €)', en: 'Austria (EUR €)' },
  { code: 'CH', ar: 'سويسرا (CHF / EUR)', de: 'Schweiz (CHF / EUR)', en: 'Switzerland (CHF / EUR)' },
  { code: 'EU', ar: 'الاتحاد الأوروبي (EUR €)', de: 'Europäische Union (EUR €)', en: 'European Union (EUR €)' },
  { code: 'INT', ar: 'دولي — جميع دول العالم', de: 'International — Weltweit', en: 'International — Worldwide' },
];

function formatIbanDisplay(raw: string): string {
  const cleaned = raw.replace(/\s+/g, '').toUpperCase();
  return cleaned.replace(/(.{4})/g, '$1 ').trim();
}

function isValidIbanFormat(raw: string): boolean {
  const cleaned = raw.replace(/\s+/g, '').toUpperCase();
  return /^[A-Z]{2}[0-9A-Z]{13,32}$/.test(cleaned);
}

export const BillingPaymentView: React.FC<BillingPaymentViewProps> = ({
  uiLang,
  profile,
  usage,
  onUpdateProfile,
}) => {
  const t = COPY[uiLang].billing;
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlanId>(profile.subscriptionPlan || 'basic_8eur');
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethodId>(profile.paymentMethod || 'apple_pay');
  const [payerEmail, setPayerEmail] = useState(profile.email || '');
  const [country, setCountry] = useState('DE');
  const [confirmedNotice, setConfirmedNotice] = useState<string | null>(null);

  // Owner payout & IBAN configuration
  const [payout, setPayout] = useState<OwnerPayoutSettings>(() => loadOwnerPayoutSettings());
  const [ownerPanelOpen, setOwnerPanelOpen] = useState<boolean>(() => !loadOwnerPayoutSettings().iban);
  const [ownerSavedNotice, setOwnerSavedNotice] = useState(false);
  const [ownerError, setOwnerError] = useState<string | null>(null);
  const [ibanCopied, setIbanCopied] = useState(false);

  const trialDaysLeft = Math.max(
    0,
    Math.ceil((profile.trialStartedAt + THREE_DAYS_MS - Date.now()) / (24 * 60 * 60 * 1000))
  );

  const planPriceLabel = selectedPlan === 'plus_15eur' ? t.plusPrice : t.basicPrice;
  const planTitleLabel = selectedPlan === 'plus_15eur' ? t.plusName : t.basicName;
  const methodInfo = t.methods[selectedMethod];

  const paymentMethodList: Array<{ id: PaymentMethodId; icon: typeof CreditCard }> = [
    { id: 'apple_pay', icon: Smartphone },
    { id: 'google_pay', icon: Smartphone },
    { id: 'paypal', icon: Wallet },
    { id: 'card', icon: CreditCard },
    { id: 'sepa', icon: Building2 },
    { id: 'klarna', icon: CreditCard },
  ];

  const handleConfirmSubscription = (e: React.FormEvent) => {
    e.preventDefault();
    const ref = `TRJ-${Date.now().toString(36).toUpperCase()}`;
    onUpdateProfile({
      ...profile,
      email: payerEmail.trim() || profile.email,
      subscriptionStatus: 'active',
      subscriptionPlan: selectedPlan,
      paymentMethod: selectedMethod,
      lastPaymentRef: ref,
      lastPaymentAt: Date.now(),
    });
    setConfirmedNotice(
      t.activeBanner.replace('{plan}', planTitleLabel).replace('{method}', methodInfo.name)
    );
  };

  const handleSaveOwnerPayout = (e: React.FormEvent) => {
    e.preventDefault();
    setOwnerError(null);
    setOwnerSavedNotice(false);

    const formattedIban = formatIbanDisplay(payout.iban);
    if (formattedIban && !isValidIbanFormat(formattedIban)) {
      setOwnerError(t.ownerInvalidIban);
      return;
    }

    const updated: OwnerPayoutSettings = {
      accountHolder: payout.accountHolder.trim(),
      iban: formattedIban,
      bic: payout.bic.trim().toUpperCase(),
      bankName: payout.bankName.trim(),
      paypalEmail: payout.paypalEmail.trim(),
    };
    setPayout(updated);
    saveOwnerPayoutSettings(updated);
    setOwnerSavedNotice(true);
  };

  const handleCopyIban = async () => {
    if (!payout.iban) return;
    await navigator.clipboard.writeText(payout.iban.replace(/\s+/g, ''));
    setIbanCopied(true);
    setTimeout(() => setIbanCopied(false), 1800);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0F1F17] tracking-tight">{t.title}</h1>
          <p className="mt-1.5 text-slate-600 text-sm sm:text-base">{t.subtitle}</p>
        </div>
        <div className="text-xs sm:text-sm text-green-800 font-medium tabular-nums">
          {t.trialSummary.replace('{n}', String(trialDaysLeft))} · {COPY[uiLang].usageLimitBanner}: {usage.count}/
          {profile.subscriptionStatus === 'active' ? '∞' : FREE_TRIAL_DAILY_LIMIT}
        </div>
      </div>

      {/* Active Subscription Banner */}
      {profile.subscriptionStatus === 'active' && (
        <div className="p-4 sm:p-5 rounded-2xl bg-[#F0F7F3] border border-green-300 text-green-950 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="font-bold text-sm sm:text-base flex items-center gap-2">
              <Check className="w-5 h-5 text-green-700 shrink-0" />
              <span>
                {confirmedNotice ||
                  t.activeBanner
                    .replace('{plan}', profile.subscriptionPlan === 'plus_15eur' ? t.plusName : t.basicName)
                    .replace('{method}', t.methods[profile.paymentMethod || 'apple_pay'].name)}
              </span>
            </p>
            {profile.lastPaymentRef && (
              <p className="text-xs text-green-800 font-mono-num">
                {t.receiptRef} {profile.lastPaymentRef}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              onUpdateProfile({ ...profile, subscriptionStatus: 'cancelled' });
              setConfirmedNotice(null);
            }}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-white border border-green-300 text-green-900 text-xs sm:text-sm font-semibold hover:bg-green-50 whitespace-nowrap"
          >
            {t.cancelSubBtn}
          </button>
        </div>
      )}

      {profile.subscriptionStatus === 'cancelled' && (
        <div className="p-4 rounded-2xl bg-white border border-[#D9E8DF] text-slate-700 text-sm">
          {t.cancelledMsg}
        </div>
      )}

      {/* Step 1: Choose €8 or €15 Plan */}
      <section className="space-y-3">
        <h2 className="text-base sm:text-lg font-bold text-[#0F1F17]">{t.choosePlanTitle}</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(
            [
              {
                id: 'basic_8eur' as const,
                name: t.basicName,
                price: t.basicPrice,
                desc: t.basicDesc,
                features: t.basicFeatures,
              },
              {
                id: 'plus_15eur' as const,
                name: t.plusName,
                price: t.plusPrice,
                desc: t.plusDesc,
                features: t.plusFeatures,
              },
            ] as const
          ).map((plan) => {
            const active = selectedPlan === plan.id;
            return (
              <button
                key={plan.id}
                type="button"
                onClick={() => setSelectedPlan(plan.id)}
                className={`text-start p-5 sm:p-6 rounded-2xl border transition-colors flex flex-col justify-between gap-4 ${
                  active
                    ? 'bg-[#F0F7F3] border-green-700 ring-1 ring-green-700'
                    : 'bg-white border-[#D9E8DF] hover:border-green-500'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-lg font-bold text-[#0F1F17]">{plan.name}</span>
                    <span className="text-lg font-bold text-green-800 font-mono-num">{plan.price}</span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-600">{plan.desc}</p>
                </div>

                <ul className="space-y-2 text-sm text-slate-700 pt-3 border-t border-[#D9E8DF]">
                  {plan.features.map((feat, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-green-700 shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </button>
            );
          })}
        </div>
      </section>

      {/* Step 2: Choose Payment Method Everywhere */}
      <section className="space-y-3">
        <h2 className="text-base sm:text-lg font-bold text-[#0F1F17]">{t.chooseMethodTitle}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {paymentMethodList.map(({ id, icon: Icon }) => {
            const info = t.methods[id];
            const active = selectedMethod === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setSelectedMethod(id)}
                className={`min-h-[76px] p-4 rounded-2xl border text-start transition-colors flex items-start gap-3 ${
                  active
                    ? 'bg-[#F0F7F3] border-green-700 ring-1 ring-green-700'
                    : 'bg-white border-[#D9E8DF] hover:border-green-500'
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    active ? 'bg-green-700 text-white' : 'bg-[#F0F7F3] text-green-800'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-sm text-[#0F1F17]">{info.name}</p>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{info.desc}</p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Step 3: Transparent Checkout Review */}
      <form
        onSubmit={handleConfirmSubscription}
        className="bg-white border border-[#D9E8DF] rounded-2xl p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E6F0EA]">
          <h2 className="text-base sm:text-lg font-bold text-[#0F1F17]">{t.checkoutTitle}</h2>
          <span className="text-sm font-bold text-green-800 font-mono-num">
            {planTitleLabel} · {planPriceLabel}
          </span>
        </div>

        {/* Live SEPA Bank Transfer Box showing Owner's saved IBAN */}
        {selectedMethod === 'sepa' && (
          <div className="p-4 rounded-xl bg-[#F0F7F3] border border-green-300 space-y-2.5">
            <p className="text-xs sm:text-sm font-bold text-green-900 flex items-center gap-2">
              <Landmark className="w-4 h-4 text-green-700 shrink-0" />
              <span>{t.sepaTransferTitle}</span>
            </p>
            {payout.iban ? (
              <div className="space-y-2 text-xs sm:text-sm text-[#0F1F17]">
                {payout.accountHolder && (
                  <p>
                    <span className="text-[#4D6859]">{t.ownerHolderLabel}: </span>
                    <span className="font-semibold">{payout.accountHolder}</span>
                  </p>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-white border border-[#C6DFD0]">
                  <span dir="ltr" className="font-mono-num font-bold text-sm sm:text-base text-green-900 tracking-wide">
                    {payout.iban}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyIban}
                    className="min-h-[36px] px-3 py-1 rounded-lg bg-green-700 text-white hover:bg-green-800 text-xs font-semibold flex items-center gap-1.5"
                  >
                    {ibanCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{ibanCopied ? t.ibanCopied : t.copyIbanBtn}</span>
                  </button>
                </div>
                <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-[#3F594A]">
                  {payout.bic && (
                    <span>
                      BIC: <strong dir="ltr" className="font-mono-num text-[#0F1F17]">{payout.bic}</strong>
                    </span>
                  )}
                  {payout.bankName && (
                    <span>
                      {payout.bankName}
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-xs sm:text-sm text-[#3F594A]">{t.sepaNoIbanYet}</p>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="pay-email" className="block text-xs font-medium text-slate-600 mb-1.5">
              {t.payerEmailLabel}
            </label>
            <input
              id="pay-email"
              type="email"
              value={payerEmail}
              onChange={(e) => setPayerEmail(e.target.value)}
              placeholder={t.payerEmailPlaceholder}
              className="w-full min-h-[46px] px-4 py-2 rounded-xl border border-[#D9E8DF] bg-[#F7FAF8] text-sm text-[#0F1F17] focus:outline-none focus:bg-white focus:border-green-700"
            />
          </div>

          <div>
            <label htmlFor="pay-country" className="block text-xs font-medium text-slate-600 mb-1.5">
              {t.countryLabel}
            </label>
            <select
              id="pay-country"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="w-full min-h-[46px] px-4 py-2 rounded-xl border border-[#D9E8DF] bg-[#F7FAF8] text-sm text-[#0F1F17] focus:outline-none focus:bg-white focus:border-green-700"
            >
              {COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c[uiLang]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#F7FAF8] border border-[#E6F0EA] space-y-2">
          <p className="text-xs font-bold text-[#0F1F17] flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-green-700 shrink-0" />
            <span>{t.termsTitle}</span>
          </p>
          <ul className="space-y-1.5 text-xs sm:text-sm text-slate-700 list-disc list-inside">
            {t.termsList.map((term, idx) => (
              <li key={idx}>{term}</li>
            ))}
          </ul>
        </div>

        <button
          type="submit"
          className="w-full min-h-[52px] px-6 py-3 rounded-2xl bg-green-700 text-white hover:bg-green-800 font-bold text-sm sm:text-base transition-colors"
        >
          {t.confirmPayBtn.replace('{method}', methodInfo.name).replace('{price}', planPriceLabel)}
        </button>
      </form>

      {/* Owner Payout & IBAN Configuration Section */}
      <section className="bg-white border border-[#D9E8DF] rounded-2xl overflow-hidden">
        <button
          type="button"
          onClick={() => setOwnerPanelOpen((prev) => !prev)}
          className="w-full p-5 sm:p-6 flex items-center justify-between gap-4 text-start hover:bg-[#F7FAF8] transition-colors"
        >
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#F0F7F3] text-green-800 flex items-center justify-center shrink-0">
              <Landmark className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-[#0F1F17]">{t.ownerToggleTitle}</h2>
              <p className="text-xs sm:text-sm text-[#4D6859] mt-0.5">{t.ownerToggleSubtitle}</p>
            </div>
          </div>
          {ownerPanelOpen ? (
            <ChevronUp className="w-5 h-5 text-green-800 shrink-0" />
          ) : (
            <ChevronDown className="w-5 h-5 text-green-800 shrink-0" />
          )}
        </button>

        {ownerPanelOpen && (
          <form onSubmit={handleSaveOwnerPayout} className="px-5 sm:px-6 pb-6 pt-2 space-y-5 border-t border-[#E6F0EA]">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3">
              <div>
                <label htmlFor="owner-holder" className="block text-xs font-semibold text-[#3F594A] mb-1.5">
                  {t.ownerHolderLabel}
                </label>
                <input
                  id="owner-holder"
                  type="text"
                  value={payout.accountHolder}
                  onChange={(e) => {
                    setPayout((prev) => ({ ...prev, accountHolder: e.target.value }));
                    setOwnerSavedNotice(false);
                  }}
                  placeholder={t.ownerHolderPlaceholder}
                  className="w-full min-h-[46px] px-4 py-2 rounded-xl border border-[#D9E8DF] bg-[#F7FAF8] text-sm text-[#0F1F17] focus:outline-none focus:bg-white focus:border-green-700"
                />
              </div>

              <div>
                <label htmlFor="owner-iban" className="block text-xs font-semibold text-[#3F594A] mb-1.5">
                  {t.ownerIbanLabel}
                </label>
                <input
                  id="owner-iban"
                  type="text"
                  dir="ltr"
                  value={payout.iban}
                  onChange={(e) => {
                    setPayout((prev) => ({ ...prev, iban: e.target.value.toUpperCase() }));
                    setOwnerSavedNotice(false);
                    setOwnerError(null);
                  }}
                  placeholder={t.ownerIbanPlaceholder}
                  className="w-full min-h-[46px] px-4 py-2 rounded-xl border border-[#D9E8DF] bg-[#F7FAF8] font-mono-num text-sm text-[#0F1F17] focus:outline-none focus:bg-white focus:border-green-700"
                />
              </div>

              <div>
                <label htmlFor="owner-bic" className="block text-xs font-semibold text-[#3F594A] mb-1.5">
                  {t.ownerBicLabel}
                </label>
                <input
                  id="owner-bic"
                  type="text"
                  dir="ltr"
                  value={payout.bic}
                  onChange={(e) => {
                    setPayout((prev) => ({ ...prev, bic: e.target.value.toUpperCase() }));
                    setOwnerSavedNotice(false);
                  }}
                  placeholder={t.ownerBicPlaceholder}
                  className="w-full min-h-[46px] px-4 py-2 rounded-xl border border-[#D9E8DF] bg-[#F7FAF8] font-mono-num text-sm text-[#0F1F17] focus:outline-none focus:bg-white focus:border-green-700"
                />
              </div>

              <div>
                <label htmlFor="owner-bank" className="block text-xs font-semibold text-[#3F594A] mb-1.5">
                  {t.ownerBankLabel}
                </label>
                <input
                  id="owner-bank"
                  type="text"
                  value={payout.bankName}
                  onChange={(e) => {
                    setPayout((prev) => ({ ...prev, bankName: e.target.value }));
                    setOwnerSavedNotice(false);
                  }}
                  placeholder={t.ownerBankPlaceholder}
                  className="w-full min-h-[46px] px-4 py-2 rounded-xl border border-[#D9E8DF] bg-[#F7FAF8] text-sm text-[#0F1F17] focus:outline-none focus:bg-white focus:border-green-700"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="owner-paypal" className="block text-xs font-semibold text-[#3F594A] mb-1.5">
                  {t.ownerPaypalLabel}
                </label>
                <input
                  id="owner-paypal"
                  type="email"
                  dir="ltr"
                  value={payout.paypalEmail}
                  onChange={(e) => {
                    setPayout((prev) => ({ ...prev, paypalEmail: e.target.value }));
                    setOwnerSavedNotice(false);
                  }}
                  placeholder={t.ownerPaypalPlaceholder}
                  className="w-full min-h-[46px] px-4 py-2 rounded-xl border border-[#D9E8DF] bg-[#F7FAF8] text-sm text-[#0F1F17] focus:outline-none focus:bg-white focus:border-green-700"
                />
              </div>
            </div>

            {ownerError && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs sm:text-sm">
                {ownerError}
              </div>
            )}

            {ownerSavedNotice && (
              <div className="p-3.5 rounded-xl bg-[#F0F7F3] border border-green-300 text-green-900 text-xs sm:text-sm font-semibold flex items-center gap-2">
                <Check className="w-4 h-4 text-green-700 shrink-0" />
                <span>{t.ownerSavedMsg}</span>
              </div>
            )}

            <button
              type="submit"
              className="min-h-[48px] px-6 py-2.5 rounded-xl bg-green-700 text-white hover:bg-green-800 font-bold text-sm transition-colors"
            >
              {t.ownerSaveBtn}
            </button>

            {/* Clear Explanation of How Subscription Money Reaches Owner's IBAN */}
            <div className="p-4 rounded-xl bg-[#F7FAF8] border border-[#E6F0EA] space-y-2.5">
              <p className="text-xs sm:text-sm font-bold text-[#0F1F17]">{t.ownerHowMoneyTitle}</p>
              <ol className="space-y-2 text-xs sm:text-sm text-[#2A4235] list-decimal list-inside leading-relaxed">
                {t.ownerHowMoneySteps.map((step, idx) => (
                  <li key={idx}>{step}</li>
                ))}
              </ol>
            </div>
          </form>
        )}
      </section>
    </div>
  );
};
