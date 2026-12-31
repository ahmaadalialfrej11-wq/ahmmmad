import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  CreditCard,
  Download,
  Globe,
  ShieldCheck,
  Trash2,
  Type,
  UserPlus,
} from 'lucide-react';
import { COPY } from '../i18n';
import type { UiLang, UserProfile, VaultItem } from '../types';

interface AccountPrivacyViewProps {
  uiLang: UiLang;
  largeText: boolean;
  profile: UserProfile;
  vaultItems: VaultItem[];
  onChangeUiLang: (lang: UiLang) => void;
  onToggleLargeText: () => void;
  onUpdateProfile: (profile: UserProfile) => void;
  onOpenBilling: () => void;
  onDeleteAllDocs: () => Promise<void>;
  onDeleteAccount: () => void;
}

export const AccountPrivacyView: React.FC<AccountPrivacyViewProps> = ({
  uiLang,
  largeText,
  profile,
  vaultItems,
  onChangeUiLang,
  onToggleLargeText,
  onUpdateProfile,
  onOpenBilling,
  onDeleteAllDocs,
  onDeleteAccount,
}) => {
  const t = COPY[uiLang].account;
  const [name, setName] = useState(profile.name);
  const [email, setEmail] = useState(profile.email);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const handleRegister = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) return;
    onUpdateProfile({
      ...profile,
      mode: 'registered',
      name: name.trim(),
      email: email.trim(),
    });
    setStatusNotice(t.registeredStatus);
  };

  const handleSignOutToGuest = () => {
    onUpdateProfile({
      ...profile,
      mode: 'guest',
    });
    setStatusNotice(t.guestStatus);
  };

  const handleExportDsgvo = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      standard: 'EU-DSGVO / GDPR Article 20 Data Portability',
      profile,
      savedDocumentsCount: vaultItems.length,
      savedDocuments: vaultItems,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tarjuman-dsgvo-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#0F1F17] tracking-tight">{t.title}</h1>
        <p className="mt-1.5 text-[#3F594A] text-sm sm:text-base">{t.subtitle}</p>
      </div>

      {statusNotice && (
        <div className="p-3.5 rounded-xl bg-green-50 border border-green-200 text-green-900 text-sm flex items-center gap-2">
          <Check className="w-4 h-4 text-green-700 shrink-0" />
          <span>{statusNotice}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Account Card */}
        <section className="bg-white border border-[#D9E8DF] rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E6F0EA]">
            <h2 className="text-lg font-bold text-[#0F1F17]">{t.profileCardTitle}</h2>
            <span className="text-xs font-semibold text-green-800">
              {profile.mode === 'registered' ? t.registeredStatus : t.guestStatus}
            </span>
          </div>

          {profile.mode === 'registered' ? (
            <div className="space-y-4">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-xl bg-green-700 text-white font-bold text-lg flex items-center justify-center shrink-0">
                  {(profile.name || 'U').charAt(0).toUpperCase()}
                </div>
                <div>
                  <p className="font-bold text-[#0F1F17]">{profile.name}</p>
                  <p className="text-sm text-[#4D6859]">{profile.email}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleSignOutToGuest}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-[#D9E8DF] text-sm font-medium text-[#2A4235] hover:bg-[#F0F7F3]"
              >
                {t.signOutBtn}
              </button>
            </div>
          ) : (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div>
                <label htmlFor="acc-name" className="block text-xs font-medium text-[#4D6859] mb-1">
                  {t.nameLabel}
                </label>
                <input
                  id="acc-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 py-2 rounded-xl border border-[#D9E8DF] bg-[#F7FAF8] text-[#0F1F17] focus:outline-none focus:bg-white focus:border-green-700"
                />
              </div>
              <div>
                <label htmlFor="acc-email" className="block text-xs font-medium text-[#4D6859] mb-1">
                  {t.emailLabel}
                </label>
                <input
                  id="acc-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 py-2 rounded-xl border border-[#D9E8DF] bg-[#F7FAF8] text-[#0F1F17] focus:outline-none focus:bg-white focus:border-green-700"
                />
              </div>
              <button
                type="submit"
                className="w-full min-h-[48px] px-5 py-2.5 rounded-xl bg-green-700 text-white font-semibold text-sm hover:bg-green-800 flex items-center justify-center gap-2 transition-colors"
              >
                <UserPlus className="w-4 h-4" />
                <span>{t.saveAccountBtn}</span>
              </button>
            </form>
          )}
        </section>

        {/* UI Language, Readability & Billing Link */}
        <section className="bg-white border border-[#D9E8DF] rounded-2xl p-5 sm:p-6 space-y-5">
          <h2 className="text-lg font-bold text-[#0F1F17] pb-3 border-b border-[#E6F0EA]">{t.uiSettingsTitle}</h2>

          <div className="space-y-2">
            <p className="text-xs font-medium text-[#4D6859] flex items-center gap-1.5">
              <Globe className="w-4 h-4 text-green-700" />
              <span>{t.uiLanguageLabel}</span>
            </p>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { code: 'ar', label: 'العربية' },
                  { code: 'de', label: 'Deutsch' },
                  { code: 'en', label: 'English' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => onChangeUiLang(opt.code)}
                  className={`min-h-[46px] px-3 py-2 rounded-xl border text-sm font-semibold transition-colors ${
                    uiLang === opt.code
                      ? 'bg-green-700 border-green-700 text-white'
                      : 'bg-[#F7FAF8] border-[#D9E8DF] text-[#0F1F17] hover:border-green-700'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-[#E6F0EA] flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <Type className="w-5 h-5 text-green-700 shrink-0" />
              <div>
                <p className="text-sm font-semibold text-[#0F1F17]">{t.largeTextLabel}</p>
                <p className="text-xs text-[#4D6859]">{largeText ? t.largeTextOn : t.largeTextOff}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleLargeText}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                largeText
                  ? 'bg-green-700 text-white'
                  : 'bg-[#F0F7F3] text-[#0F1F17] hover:bg-[#E2EFE8]'
              }`}
            >
              {largeText ? 'A+' : 'A'}
            </button>
          </div>

          <div className="pt-3 border-t border-[#E6F0EA]">
            <button
              type="button"
              onClick={onOpenBilling}
              className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-[#F0F7F3] border border-[#C6DFD0] text-green-800 hover:bg-green-700 hover:text-white hover:border-green-700 text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <CreditCard className="w-4 h-4 shrink-0" />
              <span>{t.goToBillingBtn}</span>
            </button>
          </div>
        </section>

        {/* DSGVO / GDPR Privacy & Data Control */}
        <section className="bg-white border border-[#D9E8DF] rounded-2xl p-5 sm:p-6 space-y-5 lg:col-span-2">
          <div className="flex items-center gap-2 pb-3 border-b border-[#E6F0EA]">
            <ShieldCheck className="w-5 h-5 text-green-700 shrink-0" />
            <h2 className="text-lg font-bold text-[#0F1F17]">{t.dsgvoTitle}</h2>
          </div>

          <ul className="space-y-2.5 text-sm text-[#2A4235] leading-relaxed list-disc list-inside">
            {t.dsgvoPoints.map((pt, idx) => (
              <li key={idx}>{pt}</li>
            ))}
          </ul>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2">
            <button
              type="button"
              onClick={handleExportDsgvo}
              className="min-h-[46px] px-4 py-2.5 rounded-xl border border-[#D9E8DF] text-[#0F1F17] hover:border-green-700 hover:bg-[#F7FAF8] text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <Download className="w-4 h-4 text-green-700" />
              <span>{t.exportDataBtn}</span>
            </button>

            <button
              type="button"
              onClick={async () => {
                await onDeleteAllDocs();
                setStatusNotice(t.deleteDocsBtn);
              }}
              className="min-h-[46px] px-4 py-2.5 rounded-xl border border-rose-200 text-rose-800 hover:bg-rose-50 text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <Trash2 className="w-4 h-4" />
              <span>
                {t.deleteDocsBtn} ({vaultItems.length})
              </span>
            </button>

            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              className="min-h-[46px] px-4 py-2.5 rounded-xl bg-rose-600 text-white hover:bg-rose-700 text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <Trash2 className="w-4 h-4" />
              <span>{t.deleteAccountBtn}</span>
            </button>
          </div>
        </section>
      </div>

      {/* Store Publishing & Owner Action Guide */}
      <section className="bg-white border border-[#D9E8DF] rounded-2xl p-5 sm:p-6 space-y-3">
        <h2 className="text-base sm:text-lg font-bold text-[#0F1F17]">{t.roadmapTitle}</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm text-[#2A4235] leading-relaxed">
          {t.roadmapSteps.map((step, idx) => (
            <div key={idx} className="p-3.5 rounded-xl bg-[#F7FAF8] border border-[#E6F0EA]">
              {step}
            </div>
          ))}
        </div>
      </section>

      {/* Confirm Account Deletion Modal */}
      {confirmDeleteOpen && (
        <div className="fixed inset-0 z-50 bg-[#0F1F17]/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#D9E8DF] max-w-md w-full p-6 space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-lg font-bold text-[#0F1F17]">{t.confirmDeleteTitle}</h3>
                <p className="text-sm text-[#3F594A] mt-1 leading-relaxed">{t.confirmDeleteDesc}</p>
              </div>
            </div>
            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(false)}
                className="flex-1 min-h-[46px] rounded-xl border border-[#D9E8DF] text-[#2A4235] font-semibold text-sm hover:bg-[#F7FAF8]"
              >
                {t.confirmCancel}
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteOpen(false);
                  onDeleteAccount();
                }}
                className="flex-1 min-h-[46px] rounded-xl bg-rose-600 text-white font-semibold text-sm hover:bg-rose-700"
              >
                {t.confirmYes}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
