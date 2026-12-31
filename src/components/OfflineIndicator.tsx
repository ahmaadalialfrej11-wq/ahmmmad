import React from 'react';
import { WifiOff } from 'lucide-react';
import { COPY } from '../i18n';
import type { UiLang } from '../types';
import { useOnlineStatus } from '../hooks/usePWAInstall';

export const OfflineIndicator: React.FC<{ uiLang: UiLang }> = ({ uiLang }) => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 inset-x-4 sm:inset-x-auto sm:start-4 z-50 flex items-center gap-2.5 rounded-xl bg-amber-600 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-lg">
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>{COPY[uiLang].pwa.offlineNotice}</span>
    </div>
  );
};
