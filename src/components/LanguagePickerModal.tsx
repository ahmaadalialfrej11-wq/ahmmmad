import React, { useMemo, useState } from 'react';
import { Check, Globe, Search, Star, X } from 'lucide-react';
import { COPY, LANGUAGE_OPTIONS, TARGET_LANGUAGES, type WorldLanguage } from '../i18n';
import type { LangCode, UiLang } from '../types';

interface LanguagePickerModalProps {
  open: boolean;
  mode: 'source' | 'target';
  uiLang: UiLang;
  selectedCode: LangCode;
  onSelect: (code: LangCode) => void;
  onClose: () => void;
}

export const LanguagePickerModal: React.FC<LanguagePickerModalProps> = ({
  open,
  mode,
  uiLang,
  selectedCode,
  onSelect,
  onClose,
}) => {
  const t = COPY[uiLang].langPicker;
  const [query, setQuery] = useState('');

  const allItems: WorldLanguage[] = mode === 'source' ? LANGUAGE_OPTIONS : TARGET_LANGUAGES;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allItems;
    return allItems.filter(
      (item) =>
        item.ar.toLowerCase().includes(q) ||
        item.de.toLowerCase().includes(q) ||
        item.en.toLowerCase().includes(q) ||
        item.native.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q)
    );
  }, [allItems, query]);

  const favorites = useMemo(() => {
    if (query.trim()) return [];
    return allItems.filter((item) => item.favorite || item.code === 'auto');
  }, [allItems, query]);

  if (!open) return null;

  const handleChoose = (code: LangCode) => {
    onSelect(code);
    setQuery('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0F1F17]/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl border border-[#D9E8DF] max-h-[86vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E6F0EA] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Globe className="w-5 h-5 text-green-700 shrink-0" />
            <h2 className="text-base sm:text-lg font-bold text-[#0F1F17] truncate">
              {mode === 'source' ? t.titleSource : t.titleTarget}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl text-[#4D6859] hover:bg-[#F0F7F3] shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Instant Search Input */}
        <div className="p-4 border-b border-[#E6F0EA] bg-[#F7FAF8]">
          <div className="relative">
            <Search className="w-4 h-4 text-[#5C7A68] absolute top-1/2 -translate-y-1/2 start-3.5" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="w-full min-h-[46px] ps-10 pe-10 py-2.5 rounded-xl border border-[#D9E8DF] bg-white text-sm sm:text-base text-[#0F1F17] focus:outline-none focus:border-green-700"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute top-1/2 -translate-y-1/2 end-2.5 p-1 text-[#5C7A68] hover:text-[#0F1F17]"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Scrollable World Languages List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {favorites.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold text-green-800 px-1 flex items-center gap-1.5">
                <Star className="w-3.5 h-3.5 fill-green-700 text-green-700" />
                <span>{t.favoritesHeading}</span>
              </p>
              <div className="grid grid-cols-2 gap-2">
                {favorites.map((item) => {
                  const active = selectedCode === item.code;
                  const isArabic = item.code === 'ar';
                  return (
                    <button
                      key={`fav_${item.code}`}
                      type="button"
                      onClick={() => handleChoose(item.code)}
                      className={`min-h-[48px] px-3.5 py-2.5 rounded-xl border text-start flex items-center justify-between gap-2 transition-colors ${
                        active
                          ? 'bg-green-700 border-green-700 text-white'
                          : isArabic
                            ? 'bg-[#F0F7F3] border-green-600 text-green-900 hover:bg-green-100'
                            : 'bg-white border-[#D9E8DF] text-[#0F1F17] hover:border-green-700'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-bold truncate flex items-center gap-1.5">
                          <span>{item[uiLang]}</span>
                          {isArabic && (
                            <Star
                              className={`w-3.5 h-3.5 shrink-0 ${
                                active ? 'fill-white text-white' : 'fill-green-700 text-green-700'
                              }`}
                            />
                          )}
                        </div>
                        {item.code !== 'auto' && item.native !== item[uiLang] && (
                          <div className={`text-xs truncate ${active ? 'text-green-100' : 'text-[#4D6859]'}`}>
                            {item.native}
                          </div>
                        )}
                      </div>
                      {active && <Check className="w-4 h-4 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-2">
            {!query.trim() && (
              <p className="text-xs font-bold text-[#4D6859] px-1">
                {t.allHeading} ({allItems.length})
              </p>
            )}

            {filtered.length === 0 ? (
              <p className="text-center text-sm text-[#5C7A68] py-8">{t.noResults}</p>
            ) : (
              <div className="divide-y divide-[#E6F0EA] border border-[#E6F0EA] rounded-2xl overflow-hidden">
                {filtered.map((item) => {
                  const active = selectedCode === item.code;
                  const isArabic = item.code === 'ar';
                  return (
                    <button
                      key={item.code}
                      type="button"
                      onClick={() => handleChoose(item.code)}
                      className={`w-full min-h-[50px] px-4 py-2.5 flex items-center justify-between gap-3 text-start transition-colors ${
                        active ? 'bg-green-50 text-green-900' : 'bg-white text-[#0F1F17] hover:bg-[#F7FAF8]'
                      }`}
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        {isArabic && <Star className="w-4 h-4 fill-green-700 text-green-700 shrink-0" />}
                        <div className="min-w-0">
                          <div className="text-sm sm:text-base font-semibold truncate">
                            {item[uiLang]}
                            {isArabic && (
                              <span className="ms-2 text-xs font-bold text-green-700">({t.favoriteBadge})</span>
                            )}
                          </div>
                          {item.code !== 'auto' && item.native !== item[uiLang] && (
                            <div className="text-xs text-[#4D6859] truncate">{item.native}</div>
                          )}
                        </div>
                      </div>
                      {active && <Check className="w-5 h-5 text-green-700 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
