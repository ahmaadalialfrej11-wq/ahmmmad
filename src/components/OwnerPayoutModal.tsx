import React, { useEffect, useState } from 'react';
import { Check, Landmark, Loader2, Lock, LogOut, ShieldCheck, Wallet, X } from 'lucide-react';
import type { OwnerOrderRecord, OwnerPayoutSettings, UiLang } from '../types';

interface OwnerPayoutModalProps {
  open: boolean;
  uiLang: UiLang;
  onClose: () => void;
}

interface OwnerEarningsSummary {
  totalEur: number;
  orderCount: number;
  recentOrders: OwnerOrderRecord[];
}

export const OwnerPayoutModal: React.FC<OwnerPayoutModalProps> = ({ open, uiLang, onClose }) => {
  const isAr = uiLang === 'ar';
  const [statusLoading, setStatusLoading] = useState(false);
  const [authMode, setAuthMode] = useState<'claim' | 'login'>('login');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [payout, setPayout] = useState<OwnerPayoutSettings>({
    accountHolder: '',
    iban: '',
    bic: '',
    blz: '',
    bankName: '',
    paypalEmail: '',
  });
  const [earnings, setEarnings] = useState<OwnerEarningsSummary>({
    totalEur: 0,
    orderCount: 0,
    recentOrders: [],
  });
  const [saveNotice, setSaveNotice] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setAuthError(null);
    setSaveError(null);
    setSaveNotice(false);
    if (token) return;

    setStatusLoading(true);
    fetch('/api/owner/status')
      .then((res) => res.json())
      .then((data: { mode?: 'claim' | 'login' }) => {
        setAuthMode(data.mode === 'claim' ? 'claim' : 'login');
      })
      .catch(() => {
        setAuthError(isAr ? 'تعذّر الاتصال بالخادم.' : 'Could not reach server.');
      })
      .finally(() => setStatusLoading(false));
  }, [open, token, isAr]);

  const applyOwnerPayload = (data: OwnerPayoutSettings & { earnings?: OwnerEarningsSummary }) => {
    setPayout({
      accountHolder: data.accountHolder || '',
      iban: data.iban || '',
      bic: data.bic || '',
      blz: data.blz || '',
      bankName: data.bankName || '',
      paypalEmail: data.paypalEmail || '',
      updatedAt: data.updatedAt,
    });
    if (data.earnings) {
      setEarnings(data.earnings);
    }
  };

  const loadPayout = async (bearer: string) => {
    const res = await fetch('/api/owner/payout', {
      headers: { Authorization: `Bearer ${bearer}` },
    });
    if (!res.ok) {
      setToken(null);
      return;
    }
    const data = (await res.json()) as OwnerPayoutSettings & { earnings?: OwnerEarningsSummary };
    applyOwnerPayload(data);
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    if (!ownerEmail.trim() || !ownerEmail.includes('@')) {
      setAuthError(isAr ? 'يرجى إدخال بريدكِ الإلكتروني الخاص.' : 'Please enter your private owner email.');
      return;
    }

    if (authMode === 'claim') {
      if (passcode.trim().length < 8) {
        setAuthError(isAr ? 'يجب أن تكون كلمة السر 8 أحرف أو أرقام على الأقل.' : 'Passcode must be at least 8 characters.');
        return;
      }
      if (passcode !== confirmPasscode) {
        setAuthError(isAr ? 'كلمتا السر غير متطابقتين.' : 'Passcodes do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const endpoint = authMode === 'claim' ? '/api/owner/claim' : '/api/owner/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: ownerEmail.trim(), passcode }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        throw new Error(
          isAr ? 'البريد الإلكتروني أو كلمة السر غير صحيحة.' : data.error || 'Authentication failed.'
        );
      }
      setToken(data.token);
      setPasscode('');
      setConfirmPasscode('');
      await loadPayout(data.token);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSavePayout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setSaveError(null);
    setSaveNotice(false);
    setSubmitting(true);
    try {
      const res = await fetch('/api/owner/payout', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payout),
      });
      const data = (await res.json()) as OwnerPayoutSettings & {
        earnings?: OwnerEarningsSummary;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(
          isAr
            ? 'تأكدي من صيغة رقم الآيبان (22 خانة لألمانيا، تبدأ بـ DE متبوعاً بالأرقام بدون تكرار).'
            : data.error || 'Could not save IBAN.'
        );
      }
      applyOwnerPayload(data);
      setSaveNotice(true);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    if (token) {
      await fetch('/api/owner/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => undefined);
    }
    setToken(null);
    setPayout({ accountHolder: '', iban: '', bic: '', blz: '', bankName: '', paypalEmail: '' });
    setEarnings({ totalEur: 0, orderCount: 0, recentOrders: [] });
    onClose();
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-[#0F1F17]/55 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-[#D9E8DF] rounded-3xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#E6F0EA]">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-green-700 text-white flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#0F1F17]">
                {isAr ? 'لوحة المالك الخاصة (محمية ومخفية عن الزبائن)' : 'Private Owner Payout Vault'}
              </h2>
              <p className="text-xs text-[#4D6859]">
                {isAr
                  ? 'لا يرى الزبائن هذه اللوحة ولا رقم الآيبان أبداً — خاصة بإيميلكِ وكلمة سركِ فقط.'
                  : 'Never visible to customers — locked strictly to your owner email and passcode.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#4D6859] hover:bg-[#F0F7F3]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {statusLoading ? (
          <div className="py-10 flex items-center justify-center text-green-800 gap-2 text-sm">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span>{isAr ? 'جاري التحقق الآمن...' : 'Checking secure access...'}</span>
          </div>
        ) : !token ? (
          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <div className="p-3.5 rounded-xl bg-[#F0F7F3] border border-[#C6DFD0] text-xs sm:text-sm text-[#1E3529] leading-relaxed">
              {authMode === 'claim'
                ? isAr
                  ? 'أول دخول للمالك: أدخلي إيميلكِ الخاص واختاري كلمة سر قوية (8 أحرف على الأقل) لقفل لوحة الآيبان والأرباح بحيث لا يستطيع أي شخص آخر الدخول إليها.'
                  : 'First-time owner setup: enter your private email and choose a strong passcode (8+ characters) to lock this vault exclusively to you.'
                : isAr
                  ? 'أدخلي إيميل المالك وكلمة السر الخاصة لفتح حساب البنك والأرباح.'
                  : 'Enter your private owner email and passcode to unlock your payout vault.'}
            </div>

            <div>
              <label htmlFor="owner-email" className="block text-xs font-semibold text-[#3F594A] mb-1.5">
                {isAr ? 'إيميل المالك الخاص' : 'Owner Email'}
              </label>
              <input
                id="owner-email"
                type="email"
                dir="ltr"
                required
                value={ownerEmail}
                onChange={(e) => setOwnerEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full min-h-[46px] px-4 py-2 rounded-xl border border-[#D9E8DF] bg-[#F7FAF8] text-sm text-[#0F1F17] focus:outline-none focus:bg-white focus:border-green-700"
              />
            </div>

            <div>
              <label htmlFor="owner-pass" className="block text-xs font-semibold text-[#3F594A] mb-1.5">
                {isAr ? 'كلمة سر المالك' : 'Owner Passcode'}
              </label>
              <input
                id="owner-pass"
                type="password"
                required
                minLength={authMode === 'claim' ? 8 : 4}
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                className="w-full min-h-[46px] px-4 py-2 rounded-xl border border-[#D9E8DF] bg-[#F7FAF8] text-sm text-[#0F1F17] focus:outline-none focus:bg-white focus:border-green-700"
              />
            </div>

            {authMode === 'claim' && (
              <div>
                <label htmlFor="owner-pass-confirm" className="block text-xs font-semibold text-[#3F594A] mb-1.5">
                  {isAr ? 'تأكيد كلمة السر' : 'Confirm Passcode'}
                </label>
                <input
                  id="owner-pass-confirm"
                  type="password"
                  required
                  minLength={8}
                  value={confirmPasscode}
                  onChange={(e) => setConfirmPasscode(e.target.value)}
                  className="w-full min-h-[46px] px-4 py-2 rounded-xl border border-[#D9E8DF] bg-[#F7FAF8] text-sm text-[#0F1F17] focus:outline-none focus:bg-white focus:border-green-700"
                />
              </div>
            )}

            {authError && (
              <p className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm">
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] px-5 py-2.5 rounded-xl bg-green-700 text-white hover:bg-green-800 font-bold text-sm flex items-center justify-center gap-2"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
              <span>
                {authMode === 'claim'
                  ? isAr
                    ? 'قفل اللوحة بإيميلي وكلمة سري'
                    : 'Claim & Unlock Owner Vault'
                  : isAr
                    ? 'دخول المالك'
                    : 'Unlock Owner Vault'}
              </span>
            </button>
          </form>
        ) : (
          <div className="space-y-5">
            {/* Private Owner Earnings Summary (Visible ONLY to Owner) */}
            <div className="grid grid-cols-2 gap-3">
              <div className="p-4 rounded-2xl bg-[#F0F7F3] border border-[#C6DFD0]">
                <p className="text-xs font-medium text-[#3F594A] flex items-center gap-1.5">
                  <Wallet className="w-4 h-4 text-green-700" />
                  <span>{isAr ? 'إجمالي اشتراكات الجلسة' : 'Recorded Subscriptions'}</span>
                </p>
                <p className="text-2xl font-bold text-green-900 font-mono-num mt-1">
                  {earnings.totalEur.toFixed(2)} €
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-[#F7FAF8] border border-[#D9E8DF]">
                <p className="text-xs font-medium text-[#3F594A]">
                  {isAr ? 'عدد عمليات الدفع' : 'Checkout Orders'}
                </p>
                <p className="text-2xl font-bold text-[#0F1F17] font-mono-num mt-1">
                  {earnings.orderCount}
                </p>
              </div>
            </div>

            <form onSubmit={handleSavePayout} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label htmlFor="priv-holder" className="block text-xs font-semibold text-[#3F594A] mb-1">
                    {isAr ? 'الاسم الكامل لصاحبة الحساب (كما في البنك)' : 'Account Holder Name'}
                  </label>
                  <input
                    id="priv-holder"
                    type="text"
                    value={payout.accountHolder}
                    onChange={(e) => {
                      setPayout((p) => ({ ...p, accountHolder: e.target.value }));
                      setSaveNotice(false);
                    }}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#D9E8DF] bg-[#F7FAF8] text-sm text-[#0F1F17] focus:outline-none focus:bg-white focus:border-green-700"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="priv-iban" className="block text-xs font-semibold text-[#3F594A] mb-1">
                    {isAr ? 'رقم الآيبان الخاص بكِ فقط (IBAN)' : 'Your Private IBAN'}
                  </label>
                  <input
                    id="priv-iban"
                    type="text"
                    dir="ltr"
                    value={payout.iban}
                    onChange={(e) => {
                      setPayout((p) => ({ ...p, iban: e.target.value.toUpperCase() }));
                      setSaveNotice(false);
                      setSaveError(null);
                    }}
                    placeholder="DE00 0000 0000 0000 0000 00"
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#D9E8DF] bg-[#F7FAF8] font-mono-num text-sm text-[#0F1F17] focus:outline-none focus:bg-white focus:border-green-700"
                  />
                </div>

                <div>
                  <label htmlFor="priv-bic" className="block text-xs font-semibold text-[#3F594A] mb-1">
                    BIC / SWIFT
                  </label>
                  <input
                    id="priv-bic"
                    type="text"
                    dir="ltr"
                    value={payout.bic}
                    onChange={(e) => {
                      setPayout((p) => ({ ...p, bic: e.target.value.toUpperCase() }));
                      setSaveNotice(false);
                    }}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#D9E8DF] bg-[#F7FAF8] font-mono-num text-sm text-[#0F1F17] focus:outline-none focus:bg-white focus:border-green-700"
                  />
                </div>

                <div>
                  <label htmlFor="priv-blz" className="block text-xs font-semibold text-[#3F594A] mb-1">
                    {isAr ? 'رمز البنك (BLZ)' : 'Bank Code (BLZ)'}
                  </label>
                  <input
                    id="priv-blz"
                    type="text"
                    dir="ltr"
                    value={payout.blz}
                    onChange={(e) => {
                      setPayout((p) => ({ ...p, blz: e.target.value }));
                      setSaveNotice(false);
                    }}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#D9E8DF] bg-[#F7FAF8] font-mono-num text-sm text-[#0F1F17] focus:outline-none focus:bg-white focus:border-green-700"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="priv-bank" className="block text-xs font-semibold text-[#3F594A] mb-1">
                    {isAr ? 'اسم البنك (مثال: Sparkasse Kassel)' : 'Bank Name'}
                  </label>
                  <input
                    id="priv-bank"
                    type="text"
                    value={payout.bankName}
                    onChange={(e) => {
                      setPayout((p) => ({ ...p, bankName: e.target.value }));
                      setSaveNotice(false);
                    }}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#D9E8DF] bg-[#F7FAF8] text-sm text-[#0F1F17] focus:outline-none focus:bg-white focus:border-green-700"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="priv-paypal" className="block text-xs font-semibold text-[#3F594A] mb-1">
                    {isAr ? 'إيميل PayPal Business المرتبط بحسابكِ البنكي (اختياري)' : 'PayPal Business Email (optional)'}
                  </label>
                  <input
                    id="priv-paypal"
                    type="email"
                    dir="ltr"
                    value={payout.paypalEmail}
                    onChange={(e) => {
                      setPayout((p) => ({ ...p, paypalEmail: e.target.value }));
                      setSaveNotice(false);
                    }}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#D9E8DF] bg-[#F7FAF8] text-sm text-[#0F1F17] focus:outline-none focus:bg-white focus:border-green-700"
                  />
                </div>
              </div>

              {saveError && (
                <p className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm">
                  {saveError}
                </p>
              )}

              {saveNotice && (
                <p className="p-3 rounded-xl bg-[#F0F7F3] border border-green-300 text-green-900 text-xs sm:text-sm font-semibold flex items-center gap-2">
                  <Check className="w-4 h-4 text-green-700 shrink-0" />
                  <span>
                    {isAr
                      ? 'تم حفظ بيانات البنك على السيرفر بشكل خاص بكِ فقط (مخفية تماماً عن الزبائن).'
                      : 'Saved privately on the server (completely hidden from customers).'}
                  </span>
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[46px] px-5 py-2.5 rounded-xl bg-green-700 text-white hover:bg-green-800 font-bold text-sm flex items-center gap-2"
                >
                  <Landmark className="w-4 h-4" />
                  <span>{isAr ? 'حفظ بيانات البنك الخاصة' : 'Save Private Bank Details'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleLogout}
                  className="min-h-[46px] px-4 py-2.5 rounded-xl border border-[#D9E8DF] text-[#2A4235] hover:bg-[#F7FAF8] text-xs sm:text-sm font-semibold flex items-center gap-1.5"
                >
                  <LogOut className="w-4 h-4" />
                  <span>{isAr ? 'قفل اللوحة' : 'Lock Vault'}</span>
                </button>
              </div>
            </form>

            {earnings.recentOrders.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-bold text-[#3F594A]">
                  {isAr ? 'آخر عمليات الاشتراك المسجّلة:' : 'Recent Subscription Orders:'}
                </p>
                <div className="space-y-1.5 max-h-36 overflow-y-auto">
                  {earnings.recentOrders.map((order) => (
                    <div
                      key={order.ref}
                      className="px-3 py-2 rounded-xl bg-[#F7FAF8] border border-[#E6F0EA] flex items-center justify-between text-xs"
                    >
                      <span className="font-mono-num font-semibold text-[#0F1F17]">{order.ref}</span>
                      <span className="text-[#4D6859]">{order.method}</span>
                      <span className="font-bold text-green-800 font-mono-num">{order.amountEur} €</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="p-4 rounded-2xl bg-[#F7FAF8] border border-[#E6F0EA] space-y-2.5 text-xs sm:text-sm text-[#2A4235] leading-relaxed">
              <p className="font-bold text-[#0F1F17] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-green-700 shrink-0" />
                <span>
                  {isAr
                    ? 'لتحويل الأموال فعلياً وتلقائياً إلى حسابكِ في Sparkasse:'
                    : 'To receive real payouts automatically in your Sparkasse account:'}
                </span>
              </p>
              <ol className="list-decimal list-inside space-y-1.5">
                <li>
                  {isAr
                    ? 'للحفظ الدائم بعد إعادة تشغيل السيرفر، ضعي OWNER_EMAIL و OWNER_ADMIN_PASSCODE و OWNER_IBAN و OWNER_BIC و OWNER_BLZ في Settings → Secrets.'
                    : 'For permanent storage across restarts, add OWNER_EMAIL, OWNER_ADMIN_PASSCODE, OWNER_IBAN, OWNER_BIC, and OWNER_BLZ in Settings → Secrets.'}
                </li>
                <li>
                  {isAr
                    ? 'اربطي نفس الآيبان ورمز BIC في Stripe أو PayPal Business لمدفوعات الموقع، وفي App Store Connect و Google Play Console لاشتراكات الآيفون والسامسونج.'
                    : 'Link the same IBAN & BIC in Stripe / PayPal Business for web checkout, and in App Store Connect & Google Play Console for iPhone & Android subscriptions.'}
                </li>
              </ol>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
