import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { COPY } from '../i18n';
import type { UiLang } from '../types';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  uiLang: UiLang;
  variant?: 'full' | 'compact';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ uiLang, variant = 'full' }) => {
  const t = COPY[uiLang].pwa;
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`${
          variant === 'full' ? 'w-full min-h-[48px] px-4 py-2.5' : 'min-h-[42px] px-3.5 py-2'
        } rounded-xl border border-green-700 bg-[#F0F7F3] text-green-900 hover:bg-green-700 hover:text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>{t.installBtn}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`${
            variant === 'full' ? 'w-full min-h-[48px] px-4 py-2.5' : 'min-h-[42px] px-3.5 py-2'
          } rounded-xl border border-[#C6DFD0] bg-[#F0F7F3] text-green-900 hover:bg-green-100 font-semibold text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap`}
        >
          <Smartphone className="w-4 h-4 shrink-0 text-green-700" />
          <span>{t.installIosBtn}</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 bg-[#0F1F17]/50 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-[#D9E8DF] max-w-sm w-full p-6 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-base font-bold text-[#0F1F17]">{t.iosTitle}</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1.5 rounded-lg text-[#4D6859] hover:bg-[#F0F7F3]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-2 text-sm text-[#2A4235] leading-relaxed">
                <p>{t.iosStep1}</p>
                <p>{t.iosStep2}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full min-h-[44px] rounded-xl bg-green-700 text-white font-semibold text-sm hover:bg-green-800"
              >
                {t.iosClose}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
