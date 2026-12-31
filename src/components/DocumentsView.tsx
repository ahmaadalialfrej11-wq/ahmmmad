import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookmarkCheck,
  BookmarkPlus,
  Camera,
  Check,
  Copy,
  FileText,
  Loader2,
  Lock,
  Search,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { COPY, TARGET_LANGUAGES, getLangLabel } from '../i18n';
import type { LangCode, UiLang, VaultItem } from '../types';
import { THIRTY_DAYS_MS } from '../utils/cryptoVault';
import { speakWithGeminiTts } from '../utils/audioLive';

interface DocumentsViewProps {
  uiLang: UiLang;
  vaultItems: VaultItem[];
  autoOpenCameraSignal: number;
  canConsumeAction: () => boolean;
  onActionConsumed: () => void;
  onSaveToVault: (item: VaultItem) => Promise<void>;
  onDeleteVaultItem: (id: string) => Promise<void>;
}

interface DocAnalysisResult {
  clarityStatus: 'clear' | 'warning' | 'blurry';
  clarityMessage: string;
  detectedLanguage: string;
  documentType: string;
  plainSummary: string;
  translatedText: string;
  importantItems: Array<{ label: string; value: string }>;
  suggestedNextSteps: string[];
  needsCertifiedNotice: boolean;
}

export const DocumentsView: React.FC<DocumentsViewProps> = ({
  uiLang,
  vaultItems,
  autoOpenCameraSignal,
  canConsumeAction,
  onActionConsumed,
  onSaveToVault,
  onDeleteVaultItem,
}) => {
  const t = COPY[uiLang].documents;
  const [targetLang, setTargetLang] = useState<LangCode>(uiLang === 'ar' ? 'ar' : 'de');
  const [analyzing, setAnalyzing] = useState(false);
  const [currentFileName, setCurrentFileName] = useState('');
  const [analysis, setAnalysis] = useState<DocAnalysisResult | null>(null);
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Camera capture modal state
  const [cameraOpen, setCameraOpen] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mobileCamInputRef = useRef<HTMLInputElement | null>(null);

  // Semantic search state (gemini-embedding-2)
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [rankedIds, setRankedIds] = useState<string[] | null>(null);
  const [expandedVaultId, setExpandedVaultId] = useState<string | null>(null);

  const closeCamera = () => {
    if (camStreamRef.current) {
      camStreamRef.current.getTracks().forEach((tr) => tr.stop());
      camStreamRef.current = null;
    }
    setCameraOpen(false);
  };

  const openCamera = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      mobileCamInputRef.current?.click();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
      });
      camStreamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }, 60);
    } catch {
      mobileCamInputRef.current?.click();
    }
  };

  useEffect(() => {
    if (autoOpenCameraSignal > 0) {
      void openCamera();
    }
  }, [autoOpenCameraSignal]);

  useEffect(() => {
    return () => closeCamera();
  }, []);

  const analyzeBase64File = async (base64: string, mimeType: string, fileName: string) => {
    if (!canConsumeAction()) {
      setError(COPY[uiLang].usageLimitReached);
      return;
    }
    setAnalyzing(true);
    setError(null);
    setSaved(false);
    setCurrentFileName(fileName);

    try {
      const res = await fetch('/api/translate/document', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileData: base64,
          mimeType,
          fileName,
          targetLang,
          uiLang,
        }),
      });
      const data = (await res.json()) as DocAnalysisResult & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Document analysis failed.');
      setAnalysis(data);
      onActionConsumed();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document translation failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleCaptureFrame = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 960;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    closeCamera();
    const base64 = dataUrl.split(',')[1] || '';
    void analyzeBase64File(base64, 'image/jpeg', `camera-scan-${new Date().toISOString().slice(0, 10)}.jpg`);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
      reader.onerror = () => reject(new Error('Failed to read file.'));
      reader.readAsDataURL(file);
    });
    const mimeType =
      file.type ||
      (file.name.endsWith('.pdf')
        ? 'application/pdf'
        : file.name.endsWith('.docx')
          ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
          : file.name.endsWith('.xlsx')
            ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
            : file.name.endsWith('.pptx')
              ? 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
              : 'image/jpeg');
    e.target.value = '';
    void analyzeBase64File(base64, mimeType, file.name);
  };

  const handleSaveDoc = async () => {
    if (!analysis) return;
    const now = Date.now();
    await onSaveToVault({
      id: `doc_${now}`,
      kind: 'document',
      title: `${analysis.documentType} — ${currentFileName}`,
      sourceLang: analysis.detectedLanguage || 'auto',
      targetLang,
      sourceText: currentFileName,
      translatedText: analysis.translatedText,
      summary: analysis.plainSummary,
      importantItems: analysis.importantItems,
      createdAt: now,
      expiresAt: now + THIRTY_DAYS_MS,
    });
    setSaved(true);
  };

  const handleSemanticSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim() || vaultItems.length === 0) {
      setRankedIds(null);
      return;
    }
    setSearching(true);
    setError(null);
    try {
      const res = await fetch('/api/search/semantic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: searchQuery,
          items: vaultItems.map((item) => ({
            id: item.id,
            text: `${item.title}\n${item.summary || ''}\n${item.translatedText}\n${item.sourceText}`,
          })),
        }),
      });
      const data = (await res.json()) as { ranked?: Array<{ id: string; score: number }>; error?: string };
      if (!res.ok) throw new Error(data.error || 'Search failed.');
      const filtered = (data.ranked || []).filter((r) => r.score > 0.25).map((r) => r.id);
      setRankedIds(filtered);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Semantic search failed.');
    } finally {
      setSearching(false);
    }
  };

  const displayedVault = rankedIds
    ? rankedIds.map((id) => vaultItems.find((v) => v.id === id)).filter(Boolean) as VaultItem[]
    : vaultItems;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#0F1F17] tracking-tight">{t.title}</h1>
        <p className="mt-1.5 text-[#3F594A] text-sm sm:text-base">{t.subtitle}</p>
      </div>

      {/* Upload & Camera Card */}
      <div className="bg-white border border-[#D9E8DF] rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label htmlFor="doc-target-lang" className="text-sm font-semibold text-[#0F1F17]">
            {t.targetLabel}
          </label>
          <select
            id="doc-target-lang"
            value={targetLang}
            onChange={(e) => setTargetLang(e.target.value as LangCode)}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-[#D9E8DF] bg-[#F7FAF8] font-semibold text-green-800 text-sm focus:outline-none focus:border-green-700"
          >
            {TARGET_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l[uiLang]}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button
            type="button"
            disabled={analyzing}
            onClick={openCamera}
            className="min-h-[72px] px-5 py-4 rounded-2xl bg-green-700 text-white hover:bg-green-800 disabled:opacity-50 font-semibold text-base flex items-center justify-center gap-3 transition-colors"
          >
            <Camera className="w-6 h-6 shrink-0" />
            <span>{t.cameraBtn}</span>
          </button>

          <button
            type="button"
            disabled={analyzing}
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[72px] px-5 py-4 rounded-2xl bg-[#F0F7F3] border border-[#C6DFD0] text-[#0F1F17] hover:bg-[#E2EFE8] disabled:opacity-50 font-semibold text-base flex items-center justify-center gap-3 transition-colors"
          >
            <Upload className="w-6 h-6 shrink-0 text-green-800" />
            <span>{t.uploadBtn}</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,.pdf,.docx,.xlsx,.pptx,.txt"
            onChange={handleFileChange}
            className="hidden"
          />
          <input
            ref={mobileCamInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>

        <p className="text-xs text-[#4D6859] text-center">{t.supportedFormats}</p>

        {analyzing && (
          <div className="p-5 rounded-xl bg-green-50 border border-green-200 text-green-900 flex items-center justify-center gap-3 text-sm sm:text-base font-medium">
            <Loader2 className="w-5 h-5 animate-spin text-green-700" />
            <span>{t.analyzing}</span>
          </div>
        )}
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-sm flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 text-rose-700" />
          <span>{error}</span>
        </div>
      )}

      {/* Document Analysis Result */}
      {analysis && (
        <div className="bg-white border border-[#D9E8DF] rounded-2xl p-5 sm:p-6 space-y-6">
          {/* Clarity Warning */}
          {analysis.clarityStatus !== 'clear' && (
            <div
              className={`p-4 rounded-xl border flex flex-wrap items-start justify-between gap-3 ${
                analysis.clarityStatus === 'blurry'
                  ? 'bg-rose-50 border-rose-200 text-rose-900'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-sm">
                    {analysis.clarityStatus === 'blurry' ? t.blurryAlertTitle : t.warningAlertTitle}
                  </p>
                  <p className="text-sm mt-0.5">{analysis.clarityMessage}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={openCamera}
                className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-white border border-current text-xs font-semibold whitespace-nowrap shrink-0"
              >
                {t.retakePhoto}
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E6F0EA]">
            <div>
              <div className="text-xs text-[#4D6859]">
                {analysis.documentType} · {analysis.detectedLanguage} · {currentFileName}
              </div>
              <h2 className="text-xl font-bold text-[#0F1F17] mt-1">{t.summaryTitle}</h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void speakWithGeminiTts(analysis.plainSummary, uiLang).catch(() => {})}
                className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#D9E8DF] text-sm font-medium text-[#0F1F17] hover:border-green-700 flex items-center gap-1.5"
              >
                <Volume2 className="w-4 h-4 text-green-700" />
                <span>{COPY[uiLang].text.listen}</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(analysis.translatedText);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                }}
                className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#D9E8DF] text-sm font-medium text-[#0F1F17] hover:border-green-700 flex items-center gap-1.5"
              >
                {copied ? <Check className="w-4 h-4 text-green-700" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? COPY[uiLang].text.copied : COPY[uiLang].text.copy}</span>
              </button>
              <button
                type="button"
                disabled={saved}
                onClick={handleSaveDoc}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-green-700 text-white hover:bg-green-800 disabled:bg-green-600 text-sm font-semibold flex items-center gap-1.5"
              >
                {saved ? <BookmarkCheck className="w-4 h-4" /> : <BookmarkPlus className="w-4 h-4" />}
                <span>{saved ? COPY[uiLang].text.saved : COPY[uiLang].text.saveToVault}</span>
              </button>
            </div>
          </div>

          <p className="text-base sm:text-lg text-[#0F1F17] leading-relaxed">{analysis.plainSummary}</p>

          {analysis.importantItems.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-sm font-bold text-[#0F1F17]">{t.importantTitle}</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {analysis.importantItems.map((item, idx) => (
                  <div key={idx} className="p-3.5 rounded-xl bg-[#F7FAF8] border border-[#E6F0EA]">
                    <div className="text-xs text-[#4D6859]">{item.label}</div>
                    <div className="text-sm sm:text-base font-semibold text-[#0F1F17] mt-0.5 tabular-nums">
                      {item.value}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {analysis.suggestedNextSteps.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-bold text-[#0F1F17]">{t.nextStepsTitle}</h3>
              <ol className="space-y-1.5 text-sm sm:text-base text-[#2A4235] list-decimal list-inside">
                {analysis.suggestedNextSteps.map((step, idx) => (
                  <li key={idx}>{step}</li>
                ))}
              </ol>
            </div>
          )}

          <div className="pt-4 border-t border-[#E6F0EA] space-y-2.5">
            <h3 className="text-sm font-bold text-[#0F1F17]">
              {t.fullTranslationTitle} ({getLangLabel(targetLang, uiLang)})
            </h3>
            <div
              dir={targetLang === 'ar' || targetLang === 'fa' || targetLang === 'ku' ? 'rtl' : 'ltr'}
              className="p-4 rounded-xl bg-[#F7FAF8] border border-[#E6F0EA] text-sm sm:text-base text-[#0F1F17] leading-relaxed whitespace-pre-wrap"
            >
              {analysis.translatedText}
            </div>
          </div>

          {analysis.needsCertifiedNotice && (
            <p className="text-xs sm:text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3.5">
              {COPY[uiLang].disclaimerShort}
            </p>
          )}
        </div>
      )}

      {/* 30-Day Encrypted Vault + Semantic Search (gemini-embedding-2) */}
      <div className="bg-white border border-[#D9E8DF] rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#0F1F17] flex items-center gap-2">
              <Lock className="w-4 h-4 text-green-700 shrink-0" />
              <span>{t.vaultTitle}</span>
            </h2>
            <p className="text-xs sm:text-sm text-[#4D6859] mt-1">{t.vaultSubtitle}</p>
          </div>
          <span className="text-xs font-mono-num text-[#4D6859] shrink-0">{vaultItems.length}</span>
        </div>

        {vaultItems.length > 0 && (
          <form onSubmit={handleSemanticSearch} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-[#5C7A68] absolute top-1/2 -translate-y-1/2 start-3.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.semanticPlaceholder}
                className="w-full min-h-[44px] ps-10 pe-4 py-2 rounded-xl border border-[#D9E8DF] bg-[#F7FAF8] text-sm text-[#0F1F17] focus:outline-none focus:bg-white focus:border-green-700"
              />
            </div>
            <button
              type="submit"
              disabled={searching}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-green-700 text-white text-sm font-medium hover:bg-green-800 whitespace-nowrap shrink-0 flex items-center gap-2"
            >
              {searching && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{searching ? t.searching : t.semanticSearchBtn}</span>
            </button>
            {rankedIds && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setRankedIds(null);
                }}
                className="min-h-[44px] px-3 py-2 text-sm text-[#3F594A] hover:text-[#0F1F17]"
              >
                {t.clearSearch}
              </button>
            )}
          </form>
        )}

        {displayedVault.length === 0 ? (
          <p className="text-sm text-[#5C7A68] text-center py-8">{t.vaultEmpty}</p>
        ) : (
          <div className="divide-y divide-[#E6F0EA]">
            {displayedVault.map((item) => {
              const daysLeft = Math.max(1, Math.ceil((item.expiresAt - Date.now()) / (24 * 60 * 60 * 1000)));
              const isOpen = expandedVaultId === item.id;
              return (
                <div key={item.id} className="py-4 first:pt-1 last:pb-1 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setExpandedVaultId(isOpen ? null : item.id)}
                      className="text-start flex-1 group"
                    >
                      <div className="flex items-center gap-2">
                        <FileText className="w-4 h-4 text-green-700 shrink-0" />
                        <span className="font-semibold text-[#0F1F17] group-hover:text-green-800 text-sm sm:text-base">
                          {item.title}
                        </span>
                      </div>
                      <div className="text-xs text-[#4D6859] mt-1 tabular-nums">
                        {getLangLabel(item.targetLang, uiLang)} · {t.daysLeft.replace('{n}', String(daysLeft))}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => void onDeleteVaultItem(item.id)}
                      aria-label={t.deleteItem}
                      className="min-h-[40px] px-3 py-1.5 rounded-lg text-rose-700 hover:bg-rose-50 text-xs font-medium flex items-center gap-1.5 shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span className="hidden sm:inline">{t.deleteItem}</span>
                    </button>
                  </div>

                  {isOpen && (
                    <div className="p-4 rounded-xl bg-[#F7FAF8] border border-[#E6F0EA] space-y-2 text-sm text-[#0F1F17]">
                      {item.summary && <p className="font-medium text-[#0F1F17]">{item.summary}</p>}
                      <p className="whitespace-pre-wrap leading-relaxed">{item.translatedText}</p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Live Camera Capture Modal */}
      {cameraOpen && (
        <div className="fixed inset-0 z-50 bg-[#0F1F17]/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full overflow-hidden border border-[#D9E8DF]">
            <div className="px-5 py-4 flex items-center justify-between border-b border-[#E6F0EA]">
              <h2 className="font-bold text-[#0F1F17]">{t.captureTitle}</h2>
              <button
                type="button"
                onClick={closeCamera}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#4D6859] hover:bg-[#F0F7F3]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 space-y-4">
              <video ref={videoRef} autoPlay playsInline className="w-full rounded-xl bg-[#0F1F17] aspect-[4/3] object-cover" />
              <p className="text-xs sm:text-sm text-[#3F594A] text-center">{t.captureHint}</p>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={closeCamera}
                  className="flex-1 min-h-[48px] rounded-xl border border-[#D9E8DF] text-[#2A4235] font-medium hover:bg-[#F7FAF8]"
                >
                  {t.cancel}
                </button>
                <button
                  type="button"
                  onClick={handleCaptureFrame}
                  className="flex-1 min-h-[48px] rounded-xl bg-green-700 text-white font-semibold hover:bg-green-800"
                >
                  {t.captureNow}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
