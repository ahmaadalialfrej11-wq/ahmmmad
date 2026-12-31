import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, CreditCard, Languages, Phone } from 'lucide-react';
import { COPY } from '../i18n';
import type { UiLang } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

const PORTRAIT_COVER = '/src/assets/images/tarjuman_cover_portrait_1798712992330.jpg';
const FRIENDLY_ICON = '/src/assets/images/tarjuman_friendly_icon_1798712975204.jpg';

interface WelcomeCoverProps {
  uiLang: UiLang;
  onChangeUiLang: (lang: UiLang) => void;
  onStart: () => void;
  onStartCall: () => void;
  onOpenBilling: () => void;
}

export const WelcomeCover: React.FC<WelcomeCoverProps> = ({
  uiLang,
  onChangeUiLang,
  onStart,
  onStartCall,
  onOpenBilling,
}) => {
  const t = COPY[uiLang].welcome;
  const isRtl = COPY[uiLang].dir === 'rtl';
  const [heroError, setHeroError] = useState(false);
  const [iconError, setIconError] = useState(false);

  return (
    <div className="min-h-screen bg-[#F7FAF8] text-[#0F1F17] flex flex-col">
      {/* Minimal Crisp Top Bar */}
      <header className="w-full max-w-5xl mx-auto px-5 sm:px-8 py-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {!iconError ? (
            <img
              src={FRIENDLY_ICON}
              alt="ترجمان للعربي"
              referrerPolicy="no-referrer"
              onError={() => setIconError(true)}
              className="w-11 h-11 rounded-2xl object-cover border border-[#D9E8DF] shadow-xs"
            />
          ) : (
            <div className="w-11 h-11 rounded-2xl bg-green-700 text-white flex items-center justify-center">
              <Languages className="w-5 h-5" />
            </div>
          )}
          <span className="font-bold text-lg text-green-800 whitespace-nowrap">ترجمان للعربي</span>
        </div>

        <div className="flex items-center gap-1 p-1 bg-white border border-[#D9E8DF] rounded-xl">
          {(
            [
              { code: 'ar', label: 'العربية' },
              { code: 'de', label: 'DE' },
              { code: 'en', label: 'EN' },
            ] as const
          ).map((item) => (
            <button
              key={item.code}
              type="button"
              onClick={() => onChangeUiLang(item.code)}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                uiLang === item.code
                  ? 'bg-green-700 text-white'
                  : 'text-[#3F594A] hover:text-green-800'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      {/* Main Vertical White & Green Exterior App Cover + Launch Actions */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-5 sm:px-8 py-5 sm:py-8 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-[0.95fr_1.05fr] gap-8 lg:gap-12 items-center">
          {/* Vertical Portrait Exterior Cover Card ("من برا من الطول") in Crisp White & Forest Green */}
          <div className="mx-auto w-full max-w-[360px] sm:max-w-[390px] bg-white rounded-[2rem] border-2 border-green-700 overflow-hidden shadow-md flex flex-col">
            {/* Forest Green Top Title Strip */}
            <div className="bg-green-700 text-white px-6 py-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-xl sm:text-2xl font-bold tracking-tight">ترجمان للعربي</p>
                <p className="text-xs text-green-100 mt-0.5">العربية ★ · 70 لغة عالمية</p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <Languages className="w-5 h-5 text-white" />
              </div>
            </div>

            {/* Vertical Friendly Translator Character Illustration */}
            <div className="relative bg-white aspect-[3/4] w-full overflow-hidden">
              {!heroError ? (
                <img
                  src={PORTRAIT_COVER}
                  alt="ترجمان للعربي — شخصية المترجم بالأبيض والأخضر"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroError(true)}
                  className="w-full h-full object-cover object-center"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-b from-white via-[#F0F7F3] to-green-100 flex items-center justify-center">
                  <Languages className="w-16 h-16 text-green-700" />
                </div>
              )}

              {/* Bottom Crisp White & Green Nameplate Overlay */}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-white via-white/95 to-transparent pt-10 pb-5 px-6 text-center">
                <h2 className="text-2xl sm:text-3xl font-bold text-green-800 tracking-tight">
                  ترجمان للعربي
                </h2>
                <p className="text-xs sm:text-sm font-medium text-[#3F594A] mt-1">
                  العربية ↔ Deutsch · English · العالم
                </p>
              </div>
            </div>
          </div>

          {/* Calm Purpose & Direct Launch Buttons */}
          <div className="flex flex-col justify-center space-y-6">
            <div className="space-y-3">
              <h1 className="text-3xl sm:text-5xl font-bold text-[#0F1F17] leading-tight tracking-tight">
                {t.title}
              </h1>
              <p className="text-lg sm:text-xl font-semibold text-green-800 leading-snug">{t.tagline}</p>
              <p className="text-base text-[#3F594A] leading-relaxed max-w-xl">{t.mission}</p>
            </div>

            <div className="flex flex-col gap-3 pt-1">
              <button
                type="button"
                onClick={onStart}
                className="w-full min-h-[56px] px-7 py-3.5 rounded-2xl bg-green-700 text-white hover:bg-green-800 font-bold text-base sm:text-lg flex items-center justify-center gap-2.5 transition-colors shadow-xs"
              >
                <span>{t.startBtn}</span>
                {isRtl ? <ArrowLeft className="w-5 h-5" /> : <ArrowRight className="w-5 h-5" />}
              </button>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={onStartCall}
                  className="min-h-[52px] px-5 py-3 rounded-2xl bg-[#F0F7F3] border border-green-700 text-green-900 hover:bg-green-100 font-bold text-sm sm:text-base flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                >
                  <Phone className="w-4 h-4 text-green-700 shrink-0" />
                  <span>{t.callTarjumanBtn}</span>
                </button>

                <button
                  type="button"
                  onClick={onOpenBilling}
                  className="min-h-[52px] px-5 py-3 rounded-2xl bg-white border border-[#D9E8DF] text-green-800 hover:border-green-700 font-semibold text-sm sm:text-base flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                >
                  <CreditCard className="w-4 h-4 shrink-0" />
                  <span>{t.openBillingBtn}</span>
                </button>
              </div>

              <PWAInstallButton uiLang={uiLang} variant="full" />
            </div>

            <p className="text-xs sm:text-sm text-[#4D6859] pt-3 border-t border-[#D9E8DF]">{t.trialNote}</p>
          </div>
        </div>
      </main>
    </div>
  );
};
