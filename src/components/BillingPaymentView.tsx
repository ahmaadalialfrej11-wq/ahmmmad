import React, { useState } from 'react';
import { Building2, Check, CreditCard, ShieldCheck, Smartphone, Wallet } from 'lucide-react';
import { COPY } from '../i18n';
import type { DailyUsage, PaymentMethodId, SubscriptionPlanId, UiLang, UserProfile } from '../types';
import { FREE_TRIAL_DAILY_LIMIT, THREE_DAYS_MS } from '../utils/cryptoVault';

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

  const handleConfirmSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    let ref = `TRJ-${Date.now().toString(36).toUpperCase()}`;
    try {
      const res = await fetch('/api/billing/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          plan: selectedPlan,
          method: selectedMethod,
          country,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { ref?: string };
        if (data.ref) ref = data.ref;
      }
    } catch {
      // Keep client fallback reference if offline
    }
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

      {/* Step 3: Clean Customer Checkout Confirmation (Zero Owner Info Exposed) */}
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
    </div>
  );
};
