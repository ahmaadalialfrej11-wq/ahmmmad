import { useEffect, useState } from 'react';
import {
  CreditCard,
  FileText,
  HelpCircle,
  Home,
  Languages,
  Lock,
  MessageSquare,
  Mic,
  MoreVertical,
  Phone,
  Type,
  User,
  X,
} from 'lucide-react';
import { COPY } from './i18n';
import type { AppTab, DailyUsage, GuideAction, LangCode, UiLang, UserProfile, VaultItem } from './types';
import {
  FREE_TRIAL_DAILY_LIMIT,
  incrementDailyUsage,
  loadDailyUsage,
  loadEncryptedVault,
  loadUiPrefs,
  loadUserProfile,
  purgeAllUserData,
  saveEncryptedVault,
  saveUiPrefs,
  saveUserProfile,
} from './utils/cryptoVault';
import { WelcomeCover } from './components/WelcomeCover';
import { TextTranslateView } from './components/TextTranslateView';
import { TarjumanCallView } from './components/TarjumanCallView';
import { VoiceConversationView } from './components/VoiceConversationView';
import { DocumentsView } from './components/DocumentsView';
import { AssistantView } from './components/AssistantView';
import { BillingPaymentView } from './components/BillingPaymentView';
import { AccountPrivacyView } from './components/AccountPrivacyView';
import { UsageGuideDrawer } from './components/UsageGuideDrawer';
import { OwnerPayoutModal } from './components/OwnerPayoutModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

const FRIENDLY_ICON = '/src/assets/images/tarjuman_friendly_icon_1798712975204.jpg';

export default function App() {
  const initialPrefs = loadUiPrefs();
  const [uiLang, setUiLang] = useState<UiLang>(initialPrefs.uiLang);
  const [largeText, setLargeText] = useState<boolean>(initialPrefs.largeText);
  const [showWelcome, setShowWelcome] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<AppTab>('text');
  // Arabic pinned as default favorite source, German as default target
  const [sourceLang, setSourceLang] = useState<LangCode>('ar');
  const [targetLang, setTargetLang] = useState<LangCode>('de');

  const [profile, setProfile] = useState<UserProfile>(() => loadUserProfile());
  const [usage, setUsage] = useState<DailyUsage>(() => loadDailyUsage());
  const [vaultItems, setVaultItems] = useState<VaultItem[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [ownerModalOpen, setOwnerModalOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('owner') === '1';
  });
  const [cameraTrigger, setCameraTrigger] = useState(0);
  const [emblemError, setEmblemError] = useState(false);

  const t = COPY[uiLang];

  // Sync HTML dir, lang, and accessible large-text scale
  useEffect(() => {
    document.documentElement.lang = uiLang;
    document.documentElement.dir = COPY[uiLang].dir;
    document.documentElement.classList.toggle('text-scale-large', largeText);
    saveUiPrefs({ uiLang, largeText });
  }, [uiLang, largeText]);

  // Load encrypted 30-day vault (auto-purges expired documents)
  useEffect(() => {
    void loadEncryptedVault().then(setVaultItems);
  }, []);

  const canConsumeAction = () => {
    if (profile.subscriptionStatus === 'active') return true;
    return usage.count < FREE_TRIAL_DAILY_LIMIT;
  };

  const handleActionConsumed = () => {
    const next = incrementDailyUsage();
    setUsage(next);
  };

  const handleSaveToVault = async (item: VaultItem) => {
    const next = [item, ...vaultItems];
    setVaultItems(next);
    await saveEncryptedVault(next);
  };

  const handleDeleteVaultItem = async (id: string) => {
    const next = vaultItems.filter((item) => item.id !== id);
    setVaultItems(next);
    await saveEncryptedVault(next);
  };

  const handleDeleteAllDocs = async () => {
    setVaultItems([]);
    await saveEncryptedVault([]);
  };

  const handleUpdateProfile = (next: UserProfile) => {
    setProfile(next);
    saveUserProfile(next);
  };

  const handleDeleteAccount = () => {
    purgeAllUserData();
    setVaultItems([]);
    setProfile(loadUserProfile());
    setUsage(loadDailyUsage());
  };

  const handleExecuteGuideAction = (action: GuideAction) => {
    setShowWelcome(false);
    switch (action.actionType) {
      case 'open_tab':
        if (action.targetTab) setActiveTab(action.targetTab);
        break;
      case 'set_languages':
        if (action.sourceLang) setSourceLang(action.sourceLang);
        if (action.targetLang) setTargetLang(action.targetLang);
        setActiveTab('text');
        break;
      case 'open_camera':
        setActiveTab('documents');
        setCameraTrigger((n) => n + 1);
        break;
      case 'open_call':
        setActiveTab('call');
        break;
      case 'open_live_voice':
        setActiveTab('voice');
        break;
      case 'toggle_large_text':
        setLargeText((prev) => !prev);
        break;
      case 'open_billing':
        setActiveTab('billing');
        break;
      case 'open_privacy':
        setActiveTab('account');
        break;
      default:
        break;
    }
  };

  if (showWelcome) {
    return (
      <>
        <WelcomeCover
          uiLang={uiLang}
          onChangeUiLang={setUiLang}
          onStart={() => {
            setActiveTab('text');
            setShowWelcome(false);
          }}
          onStartCall={() => {
            setActiveTab('call');
            setShowWelcome(false);
          }}
          onOpenBilling={() => {
            setActiveTab('billing');
            setShowWelcome(false);
          }}
        />
        <OfflineIndicator uiLang={uiLang} />
        <OwnerPayoutModal
          open={ownerModalOpen}
          uiLang={uiLang}
          onClose={() => setOwnerModalOpen(false)}
        />
      </>
    );
  }

  const menuSections: Array<{ id: AppTab; label: string; icon: typeof Languages }> = [
    { id: 'text', label: t.nav.text, icon: Languages },
    { id: 'call', label: t.nav.call, icon: Phone },
    { id: 'voice', label: t.nav.voice, icon: Mic },
    { id: 'documents', label: t.nav.documents, icon: FileText },
    { id: 'assistant', label: t.nav.assistant, icon: MessageSquare },
    { id: 'billing', label: t.nav.billing, icon: CreditCard },
    { id: 'account', label: t.nav.account, icon: User },
  ];

  return (
    <div className="min-h-screen bg-[#F7FAF8] text-[#0F1F17] flex flex-col">
      {/* Ultra-Clean White & Green Top Bar with Top-Right Three-Dots Menu (⋮) */}
      <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-md border-b border-[#D9E8DF]">
        <div className="max-w-5xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-3">
          {/* Top-Right in Arabic RTL: Unified Three-Dots Menu Button (⋮) */}
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label={t.menu.buttonLabel}
            className="min-h-[44px] min-w-[44px] px-3 rounded-xl border border-[#D9E8DF] bg-[#F7FAF8] text-green-900 hover:bg-[#F0F7F3] flex items-center justify-center gap-1.5 transition-colors shrink-0"
          >
            <MoreVertical className="w-5 h-5" />
            <span className="hidden sm:inline text-sm font-semibold whitespace-nowrap">{t.menu.buttonLabel}</span>
          </button>

          {/* Center Brand Title: ترجمان للعربي */}
          <button
            type="button"
            onClick={() => setActiveTab('text')}
            className="flex items-center gap-2.5 min-w-0"
          >
            {!emblemError ? (
              <img
                src={FRIENDLY_ICON}
                alt="ترجمان للعربي"
                referrerPolicy="no-referrer"
                onError={() => setEmblemError(true)}
                className="w-9 h-9 rounded-xl object-cover border border-[#D9E8DF] shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-xl bg-green-700 text-white flex items-center justify-center shrink-0">
                <Languages className="w-4 h-4" />
              </div>
            )}
            <span className="font-bold text-base sm:text-lg text-green-800 whitespace-nowrap truncate">
              {t.brand}
            </span>
          </button>

          {/* Opposite Side: Quick One-Tap Tarjuman AI Voice Call Button */}
          <button
            type="button"
            onClick={() => setActiveTab(activeTab === 'call' ? 'text' : 'call')}
            aria-label={t.nav.call}
            className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'call'
                ? 'bg-[#F0F7F3] border border-green-700 text-green-900'
                : 'bg-green-700 text-white hover:bg-green-800'
            }`}
          >
            <Phone className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">{t.nav.call}</span>
          </button>
        </div>
      </header>

      {/* Main Content Area — Calm & Uncluttered */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {activeTab === 'text' && (
          <TextTranslateView
            uiLang={uiLang}
            sourceLang={sourceLang}
            targetLang={targetLang}
            onChangeSourceLang={setSourceLang}
            onChangeTargetLang={setTargetLang}
            canConsumeAction={canConsumeAction}
            onActionConsumed={handleActionConsumed}
            onSaveToVault={handleSaveToVault}
          />
        )}

        {activeTab === 'call' && (
          <TarjumanCallView
            uiLang={uiLang}
            canConsumeAction={canConsumeAction}
            onActionConsumed={handleActionConsumed}
            onSaveToVault={handleSaveToVault}
          />
        )}

        {activeTab === 'voice' && (
          <VoiceConversationView
            uiLang={uiLang}
            canConsumeAction={canConsumeAction}
            onActionConsumed={handleActionConsumed}
            onSaveToVault={handleSaveToVault}
          />
        )}

        {activeTab === 'documents' && (
          <DocumentsView
            uiLang={uiLang}
            vaultItems={vaultItems}
            autoOpenCameraSignal={cameraTrigger}
            canConsumeAction={canConsumeAction}
            onActionConsumed={handleActionConsumed}
            onSaveToVault={handleSaveToVault}
            onDeleteVaultItem={handleDeleteVaultItem}
          />
        )}

        {activeTab === 'assistant' && (
          <AssistantView
            uiLang={uiLang}
            canConsumeAction={canConsumeAction}
            onActionConsumed={handleActionConsumed}
          />
        )}

        {activeTab === 'billing' && (
          <BillingPaymentView
            uiLang={uiLang}
            profile={profile}
            usage={usage}
            onUpdateProfile={handleUpdateProfile}
          />
        )}

        {activeTab === 'account' && (
          <AccountPrivacyView
            uiLang={uiLang}
            largeText={largeText}
            profile={profile}
            vaultItems={vaultItems}
            onChangeUiLang={setUiLang}
            onToggleLargeText={() => setLargeText((prev) => !prev)}
            onUpdateProfile={handleUpdateProfile}
            onOpenBilling={() => setActiveTab('billing')}
            onDeleteAllDocs={handleDeleteAllDocs}
            onDeleteAccount={handleDeleteAccount}
          />
        )}
      </main>

      {/* Quiet Footer Disclaimer */}
      <footer className="border-t border-[#E6F0EA] bg-white">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 text-xs text-[#4D6859]">
          <span>{t.disclaimerShort}</span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setActiveTab('billing')}
              className="text-green-800 font-semibold hover:underline whitespace-nowrap"
            >
              {t.nav.billing}
            </button>
            <button
              type="button"
              onClick={() => setOwnerModalOpen(true)}
              aria-label="Private access"
              className="p-1.5 rounded-lg text-[#9DB5A7] hover:text-green-800 hover:bg-[#F0F7F3] transition-colors"
            >
              <Lock className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </footer>

      {/* Unified Three-Dots Slide-Over Menu (Opens cleanly from start/right in RTL) */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 bg-[#0F1F17]/40 backdrop-blur-xs flex justify-start">
          <div className="w-[86vw] max-w-sm bg-white h-full border-e border-[#D9E8DF] flex flex-col justify-between shadow-xl">
            <div className="p-5 border-b border-[#E6F0EA] flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-green-800">{t.menu.title}</h2>
                <p className="text-xs text-[#4D6859] mt-0.5">{t.menu.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label="Close menu"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#4D6859] hover:bg-[#F0F7F3]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="All sections">
              {menuSections.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMenuOpen(false);
                    }}
                    className={`w-full min-h-[50px] px-4 py-3 rounded-xl flex items-center gap-3 text-sm sm:text-base font-semibold transition-colors ${
                      active
                        ? 'bg-green-700 text-white'
                        : 'text-[#0F1F17] hover:bg-[#F0F7F3] hover:text-green-900'
                    }`}
                  >
                    <Icon className="w-5 h-5 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}

              <div className="my-3 border-t border-[#E6F0EA]" />

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setGuideOpen(true);
                }}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl flex items-center gap-3 text-sm font-medium text-[#2A4235] hover:bg-[#F0F7F3]"
              >
                <HelpCircle className="w-5 h-5 text-green-700 shrink-0" />
                <span>{t.guideButton}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setShowWelcome(true);
                }}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl flex items-center gap-3 text-sm font-medium text-[#2A4235] hover:bg-[#F0F7F3]"
              >
                <Home className="w-5 h-5 text-green-700 shrink-0" />
                <span>{t.menu.backToWelcome}</span>
              </button>

              <div className="pt-2 px-1">
                <PWAInstallButton uiLang={uiLang} variant="full" />
              </div>
            </nav>

            {/* Quick Language & Large Text Footer inside Menu */}
            <div className="p-4 border-t border-[#E6F0EA] bg-[#F7FAF8] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#4D6859]">{t.menu.languageLabel}</span>
                <div className="flex items-center gap-1">
                  {(
                    [
                      { code: 'ar', label: 'عربي' },
                      { code: 'de', label: 'DE' },
                      { code: 'en', label: 'EN' },
                    ] as const
                  ).map((lang) => (
                    <button
                      key={lang.code}
                      type="button"
                      onClick={() => setUiLang(lang.code)}
                      className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold ${
                        uiLang === lang.code
                          ? 'bg-green-700 text-white'
                          : 'bg-white border border-[#D9E8DF] text-[#2A4235]'
                      }`}
                    >
                      {lang.label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setLargeText((prev) => !prev)}
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-white border border-[#D9E8DF] text-xs sm:text-sm font-semibold text-[#0F1F17] flex items-center justify-between"
              >
                <span className="flex items-center gap-2">
                  <Type className="w-4 h-4 text-green-700" />
                  <span>{t.menu.largeTextLabel}</span>
                </span>
                <span className={largeText ? 'text-green-700' : 'text-[#7A9686]'}>{largeText ? 'A+' : 'A'}</span>
              </button>
            </div>
          </div>

          {/* Clickable Backdrop */}
          <button
            type="button"
            aria-label="Close menu backdrop"
            onClick={() => setMenuOpen(false)}
            className="flex-1 h-full"
          />
        </div>
      )}

      {/* Interactive Usage Helper Drawer */}
      <UsageGuideDrawer
        open={guideOpen}
        uiLang={uiLang}
        currentTab={activeTab}
        onClose={() => setGuideOpen(false)}
        onExecuteAction={handleExecuteGuideAction}
      />

      {/* Private Owner-Only Payout Modal */}
      <OwnerPayoutModal
        open={ownerModalOpen}
        uiLang={uiLang}
        onClose={() => setOwnerModalOpen(false)}
      />

      {/* Offline Status Banner */}
      <OfflineIndicator uiLang={uiLang} />
    </div>
  );
}
