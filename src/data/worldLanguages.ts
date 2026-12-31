export interface WorldLanguage {
  code: string;
  ar: string;
  de: string;
  en: string;
  native: string;
  dir: 'rtl' | 'ltr';
  favorite?: boolean;
}

export const AUTO_DETECT_LANGUAGE: WorldLanguage = {
  code: 'auto',
  ar: 'اكتشاف تلقائي',
  de: 'Automatisch erkennen',
  en: 'Auto-detect',
  native: 'Auto',
  dir: 'ltr',
};

// 68 world languages with Arabic pinned first as the favorite language
export const WORLD_LANGUAGES: WorldLanguage[] = [
  { code: 'ar', ar: 'العربية', de: 'Arabisch', en: 'Arabic', native: 'العربية', dir: 'rtl', favorite: true },
  { code: 'de', ar: 'الألمانية', de: 'Deutsch', en: 'German', native: 'Deutsch', dir: 'ltr', favorite: true },
  { code: 'en', ar: 'الإنجليزية', de: 'Englisch', en: 'English', native: 'English', dir: 'ltr', favorite: true },
  { code: 'fr', ar: 'الفرنسية', de: 'Französisch', en: 'French', native: 'Français', dir: 'ltr', favorite: true },
  { code: 'tr', ar: 'التركية', de: 'Türkisch', en: 'Turkish', native: 'Türkçe', dir: 'ltr', favorite: true },
  { code: 'es', ar: 'الإسبانية', de: 'Spanisch', en: 'Spanish', native: 'Español', dir: 'ltr', favorite: true },
  { code: 'it', ar: 'الإيطالية', de: 'Italienisch', en: 'Italian', native: 'Italiano', dir: 'ltr' },
  { code: 'ru', ar: 'الروسية', de: 'Russisch', en: 'Russian', native: 'Русский', dir: 'ltr' },
  { code: 'uk', ar: 'الأوكرانية', de: 'Ukrainisch', en: 'Ukrainian', native: 'Українська', dir: 'ltr' },
  { code: 'fa', ar: 'الفارسية', de: 'Persisch', en: 'Persian', native: 'فارسی', dir: 'rtl' },
  { code: 'ku', ar: 'الكردية', de: 'Kurdisch', en: 'Kurdish', native: 'کوردی / Kurdî', dir: 'rtl' },
  { code: 'nl', ar: 'الهولندية', de: 'Niederländisch', en: 'Dutch', native: 'Nederlands', dir: 'ltr' },
  { code: 'pl', ar: 'البولندية', de: 'Polnisch', en: 'Polish', native: 'Polski', dir: 'ltr' },
  { code: 'pt', ar: 'البرتغالية', de: 'Portugiesisch', en: 'Portuguese', native: 'Português', dir: 'ltr' },
  { code: 'sv', ar: 'السويدية', de: 'Schwedisch', en: 'Swedish', native: 'Svenska', dir: 'ltr' },
  { code: 'no', ar: 'النرويجية', de: 'Norwegisch', en: 'Norwegian', native: 'Norsk', dir: 'ltr' },
  { code: 'da', ar: 'الدنماركية', de: 'Dänisch', en: 'Danish', native: 'Dansk', dir: 'ltr' },
  { code: 'fi', ar: 'الفنلندية', de: 'Finnisch', en: 'Finnish', native: 'Suomi', dir: 'ltr' },
  { code: 'el', ar: 'اليونانية', de: 'Griechisch', en: 'Greek', native: 'Ελληνικά', dir: 'ltr' },
  { code: 'cs', ar: 'التشيكية', de: 'Tschechisch', en: 'Czech', native: 'Čeština', dir: 'ltr' },
  { code: 'ro', ar: 'الرومانية', de: 'Rumänisch', en: 'Romanian', native: 'Română', dir: 'ltr' },
  { code: 'hu', ar: 'المجرية', de: 'Ungarisch', en: 'Hungarian', native: 'Magyar', dir: 'ltr' },
  { code: 'bg', ar: 'البلغارية', de: 'Bulgarisch', en: 'Bulgarian', native: 'Български', dir: 'ltr' },
  { code: 'hr', ar: 'الكرواتية', de: 'Kroatisch', en: 'Croatian', native: 'Hrvatski', dir: 'ltr' },
  { code: 'sr', ar: 'الصربية', de: 'Serbisch', en: 'Serbian', native: 'Српски', dir: 'ltr' },
  { code: 'bs', ar: 'البوسنية', de: 'Bosnisch', en: 'Bosnian', native: 'Bosanski', dir: 'ltr' },
  { code: 'sq', ar: 'الألبانية', de: 'Albanisch', en: 'Albanian', native: 'Shqip', dir: 'ltr' },
  { code: 'sk', ar: 'السلوفاكية', de: 'Slowakisch', en: 'Slovak', native: 'Slovenčina', dir: 'ltr' },
  { code: 'sl', ar: 'السلوفينية', de: 'Slowenisch', en: 'Slovenian', native: 'Slovenščina', dir: 'ltr' },
  { code: 'lt', ar: 'الليتوانية', de: 'Litauisch', en: 'Lithuanian', native: 'Lietuvių', dir: 'ltr' },
  { code: 'lv', ar: 'اللاتفية', de: 'Lettisch', en: 'Latvian', native: 'Latviešu', dir: 'ltr' },
  { code: 'et', ar: 'الإستونية', de: 'Estnisch', en: 'Estonian', native: 'Eesti', dir: 'ltr' },
  { code: 'ca', ar: 'الكتالونية', de: 'Katalanisch', en: 'Catalan', native: 'Català', dir: 'ltr' },
  { code: 'mt', ar: 'المالطية', de: 'Maltesisch', en: 'Maltese', native: 'Malti', dir: 'ltr' },
  { code: 'is', ar: 'الآيسلندية', de: 'Isländisch', en: 'Icelandic', native: 'Íslenska', dir: 'ltr' },
  { code: 'ga', ar: 'الأيرلندية', de: 'Irisch', en: 'Irish', native: 'Gaeilge', dir: 'ltr' },
  { code: 'zh', ar: 'الصينية (المبسّطة)', de: 'Chinesisch (Vereinfacht)', en: 'Chinese (Simplified)', native: '中文 (简体)', dir: 'ltr' },
  { code: 'zh-TW', ar: 'الصينية (التقليدية)', de: 'Chinesisch (Traditionell)', en: 'Chinese (Traditional)', native: '中文 (繁體)', dir: 'ltr' },
  { code: 'ja', ar: 'اليابانية', de: 'Japanisch', en: 'Japanese', native: '日本語', dir: 'ltr' },
  { code: 'ko', ar: 'الكورية', de: 'Koreanisch', en: 'Korean', native: '한국어', dir: 'ltr' },
  { code: 'hi', ar: 'الهندية', de: 'Hindi', en: 'Hindi', native: 'हिन्दी', dir: 'ltr' },
  { code: 'ur', ar: 'الأردية', de: 'Urdu', en: 'Urdu', native: 'اردو', dir: 'rtl' },
  { code: 'bn', ar: 'البنغالية', de: 'Bengalisch', en: 'Bengali', native: 'বাংলা', dir: 'ltr' },
  { code: 'pa', ar: 'البنجابية', de: 'Panjabi', en: 'Punjabi', native: 'ਪੰਜਾਬੀ', dir: 'ltr' },
  { code: 'ta', ar: 'التاميلية', de: 'Tamil', en: 'Tamil', native: 'தமிழ்', dir: 'ltr' },
  { code: 'te', ar: 'التيلوغوية', de: 'Telugu', en: 'Telugu', native: 'తెలుగు', dir: 'ltr' },
  { code: 'ml', ar: 'المالايالامية', de: 'Malayalam', en: 'Malayalam', native: 'മലയാളം', dir: 'ltr' },
  { code: 'ne', ar: 'النيبالية', de: 'Nepalesisch', en: 'Nepali', native: 'नेपाली', dir: 'ltr' },
  { code: 'si', ar: 'السنهالية', de: 'Singhalesisch', en: 'Sinhala', native: 'සිංහල', dir: 'ltr' },
  { code: 'id', ar: 'الإندونيسية', de: 'Indonesisch', en: 'Indonesian', native: 'Bahasa Indonesia', dir: 'ltr' },
  { code: 'ms', ar: 'الماليزية', de: 'Malaiisch', en: 'Malay', native: 'Bahasa Melayu', dir: 'ltr' },
  { code: 'th', ar: 'التايلاندية', de: 'Thailändisch', en: 'Thai', native: 'ไทย', dir: 'ltr' },
  { code: 'vi', ar: 'الفيتنامية', de: 'Vietnamesisch', en: 'Vietnamese', native: 'Tiếng Việt', dir: 'ltr' },
  { code: 'tl', ar: 'الفلبينية (التاغالوغ)', de: 'Filipino (Tagalog)', en: 'Filipino (Tagalog)', native: 'Filipino', dir: 'ltr' },
  { code: 'my', ar: 'البورمية', de: 'Birmanisch', en: 'Burmese', native: 'မြန်မာဘာသာ', dir: 'ltr' },
  { code: 'km', ar: 'الخميرية', de: 'Khmer', en: 'Khmer', native: 'ភាសាខ្មែរ', dir: 'ltr' },
  { code: 'mn', ar: 'المنغولية', de: 'Mongolisch', en: 'Mongolian', native: 'Монгол', dir: 'ltr' },
  { code: 'ps', ar: 'البشتو', de: 'Paschtu', en: 'Pashto', native: 'پښتو', dir: 'rtl' },
  { code: 'he', ar: 'العبرية', de: 'Hebräisch', en: 'Hebrew', native: 'עברית', dir: 'rtl' },
  { code: 'az', ar: 'الأذربيجانية', de: 'Aserbaidschanisch', en: 'Azerbaijani', native: 'Azərbaycan', dir: 'ltr' },
  { code: 'ka', ar: 'الجورجية', de: 'Georgisch', en: 'Georgian', native: 'ქართული', dir: 'ltr' },
  { code: 'hy', ar: 'الأرمينية', de: 'Armenisch', en: 'Armenian', native: 'Հայերեն', dir: 'ltr' },
  { code: 'uz', ar: 'الأوزبكية', de: 'Usbekisch', en: 'Uzbek', native: 'Oʻzbek', dir: 'ltr' },
  { code: 'kk', ar: 'الكازاخية', de: 'Kasachisch', en: 'Kazakh', native: 'Қазақша', dir: 'ltr' },
  { code: 'sw', ar: 'السواحيلية', de: 'Swahili', en: 'Swahili', native: 'Kiswahili', dir: 'ltr' },
  { code: 'am', ar: 'الأمهرية', de: 'Amharisch', en: 'Amharic', native: 'አማርኛ', dir: 'ltr' },
  { code: 'so', ar: 'الصومالية', de: 'Somali', en: 'Somali', native: 'Soomaali', dir: 'ltr' },
  { code: 'ha', ar: 'الهوسا', de: 'Hausa', en: 'Hausa', native: 'Hausa', dir: 'ltr' },
  { code: 'ti', ar: 'التغرينية', de: 'Tigrinya', en: 'Tigrinya', native: 'ትግርኛ', dir: 'ltr' },
  { code: 'af', ar: 'الأفريقانية', de: 'Afrikaans', en: 'Afrikaans', native: 'Afrikaans', dir: 'ltr' },
];

export const ALL_SOURCE_LANGUAGES: WorldLanguage[] = [AUTO_DETECT_LANGUAGE, ...WORLD_LANGUAGES];
export const ALL_TARGET_LANGUAGES: WorldLanguage[] = WORLD_LANGUAGES;

const RTL_CODES = new Set(['ar', 'fa', 'ku', 'ur', 'ps', 'he']);

export function isRtlLanguage(code: string): boolean {
  return RTL_CODES.has(code);
}
