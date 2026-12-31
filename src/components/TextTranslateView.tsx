import React, { useCallback, useEffect, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import {
  AlertTriangle,
  ArrowUpDown,
  BookmarkCheck,
  BookmarkPlus,
  Check,
  ChevronDown,
  Copy,
  Download,
  Eye,
  EyeOff,
  Globe,
  Layers,
  Loader2,
  Mic,
  MicOff,
  RefreshCw,
  Star,
  Volume2,
  X,
} from 'lucide-react';
import { COPY, getLangLabel, isRtlLanguage } from '../i18n';
import type { LangCode, UiLang, VaultItem } from '../types';
import { THIRTY_DAYS_MS } from '../utils/cryptoVault';
import { float32ToPcm16Base64, getWsUrl, speakWithGeminiTts } from '../utils/audioLive';
import { LanguagePickerModal } from './LanguagePickerModal';

interface TextTranslateViewProps {
  uiLang: UiLang;
  sourceLang: LangCode;
  targetLang: LangCode;
  onChangeSourceLang: (lang: LangCode) => void;
  onChangeTargetLang: (lang: LangCode) => void;
  canConsumeAction: () => boolean;
  onActionConsumed: () => void;
  onSaveToVault: (item: VaultItem) => Promise<void>;
}

interface TranslateResult {
  translatedText: string;
  detectedLanguage: string;
  detectedLangCode: string;
  clarityStatus: string;
  clarityWarning: string;
  formalAlternative?: string;
  pronunciationHint?: string;
}

interface SvgLayerState {
  id: string;
  label: string;
  visible: boolean;
}

export const TextTranslateView: React.FC<TextTranslateViewProps> = ({
  uiLang,
  sourceLang,
  targetLang,
  onChangeSourceLang,
  onChangeTargetLang,
  canConsumeAction,
  onActionConsumed,
  onSaveToVault,
}) => {
  const t = COPY[uiLang].text;
  const [inputText, setInputText] = useState('');
  const [tone, setTone] = useState<'natural' | 'formal' | 'simple'>('natural');
  const [result, setResult] = useState<TranslateResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  // Searchable 70-language modal
  const [pickerMode, setPickerMode] = useState<'source' | 'target' | null>(null);

  // Live dictation state (gemini-3.5-transcribe-live)
  const [isDictating, setIsDictating] = useState(false);
  const [interimText, setInterimText] = useState('');
  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  // Instant auto-translate controller, client 0ms cache, & throttling refs
  const abortRef = useRef<AbortController | null>(null);
  const clientCacheRef = useRef<Map<string, TranslateResult>>(new Map());
  const lastBilledRef = useRef<{ key: string; at: number }>({ key: '', at: 0 });
  const canConsumeRef = useRef(canConsumeAction);
  const onActionConsumedRef = useRef(onActionConsumed);
  canConsumeRef.current = canConsumeAction;
  onActionConsumedRef.current = onActionConsumed;

  // Editable SVG Phrasecard state
  const [cardLoading, setCardLoading] = useState(false);
  const [cardModalOpen, setCardModalOpen] = useState(false);
  const [rawSvg, setRawSvg] = useState('');
  const [layers, setLayers] = useState<SvgLayerState[]>([]);
  const [editableLines, setEditableLines] = useState<Array<{ index: number; text: string }>>([]);
  const [accentColor, setAccentColor] = useState('#15803D');

  const stopDictation = () => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      void audioCtxRef.current.close();
      audioCtxRef.current = null;
    }
    setIsDictating(false);
    setInterimText('');
  };

  useEffect(() => {
    return () => {
      stopDictation();
      abortRef.current?.abort();
    };
  }, []);

  const runTranslation = useCallback(
    async (textToTranslate: string, instant: boolean) => {
      const trimmed = textToTranslate.trim();
      if (!trimmed) {
        abortRef.current?.abort();
        setResult(null);
        setLoading(false);
        setError(null);
        return;
      }

      const cacheKey = `${instant ? 's' : 'f'}:${sourceLang}:${targetLang}:${tone}:${trimmed}`;
      const localHit = clientCacheRef.current.get(cacheKey);
      if (localHit) {
        setResult(localHit);
        setLoading(false);
        setError(null);
        return;
      }

      if (!canConsumeRef.current()) {
        setError(COPY[uiLang].usageLimitReached);
        setLoading(false);
        return;
      }

      // Cancel any older in-flight request so newest typing always wins
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setLoading(true);
      setError(null);
      setSaved(false);

      try {
        if (instant) {
          const res = await fetch('/api/translate/instant-stream', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              text: trimmed,
              sourceLang,
              targetLang,
              tone,
            }),
          });

          if (!res.ok) {
            const errBody = (await res.json().catch(() => ({}))) as { error?: string };
            throw new Error(errBody.error || 'Translation failed.');
          }

          const wasCached = res.headers.get('X-Tarjuman-Cached') === '1';
          const baseMeta = {
            detectedLanguage: getLangLabel(sourceLang, uiLang),
            detectedLangCode: sourceLang === 'auto' ? 'ar' : sourceLang,
            clarityStatus: 'clear',
            clarityWarning: '',
            formalAlternative: '',
            pronunciationHint: '',
          };

          let streamed = '';
          if (res.body) {
            const reader = res.body.getReader();
            const decoder = new TextDecoder();
            while (true) {
              const { value, done } = await reader.read();
              if (controller.signal.aborted) {
                void reader.cancel();
                return;
              }
              if (value) {
                streamed += decoder.decode(value, { stream: true });
                setResult({ ...baseMeta, translatedText: streamed });
              }
              if (done) break;
            }
            streamed += decoder.decode();
          } else {
            streamed = await res.text();
          }

          if (controller.signal.aborted) return;
          const finalResult: TranslateResult = { ...baseMeta, translatedText: streamed.trim() };
          setResult(finalResult);
          if (finalResult.translatedText) {
            if (clientCacheRef.current.size > 200) {
              const firstKey = clientCacheRef.current.keys().next().value;
              if (firstKey) clientCacheRef.current.delete(firstKey);
            }
            clientCacheRef.current.set(cacheKey, finalResult);
          }

          // Fair usage billing: don't charge on cached hits or rapid keystroke revisions within 8s
          const billingKey = `${sourceLang}:${targetLang}:${tone}:${trimmed.slice(0, 40)}`;
          const now = Date.now();
          if (!wasCached && (lastBilledRef.current.key !== billingKey || now - lastBilledRef.current.at > 8000)) {
            lastBilledRef.current = { key: billingKey, at: now };
            onActionConsumedRef.current();
          }
          return;
        }

        const res = await fetch('/api/translate/text', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            text: trimmed,
            sourceLang,
            targetLang,
            uiLang,
            tone,
          }),
        });
        const data = (await res.json()) as TranslateResult & { error?: string; cached?: boolean };
        if (controller.signal.aborted) return;
        if (!res.ok) throw new Error(data.error || 'Translation failed.');

        setResult(data);
        clientCacheRef.current.set(cacheKey, data);

        const billingKey = `${sourceLang}:${targetLang}:${tone}:${trimmed.slice(0, 40)}`;
        const now = Date.now();
        if (!data.cached && (lastBilledRef.current.key !== billingKey || now - lastBilledRef.current.at > 8000)) {
          lastBilledRef.current = { key: billingKey, at: now };
          onActionConsumedRef.current();
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Translation failed.');
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    },
    [sourceLang, targetLang, uiLang, tone]
  );

  // Automatic real-time streaming translation while typing (150ms snappy debounce — zero button click needed!)
  useEffect(() => {
    const trimmed = inputText.trim();
    if (!trimmed) {
      abortRef.current?.abort();
      setResult(null);
      setLoading(false);
      setError(null);
      return;
    }

    const timer = window.setTimeout(() => {
      void runTranslation(trimmed, true);
    }, 150);

    return () => {
      window.clearTimeout(timer);
    };
  }, [inputText, sourceLang, targetLang, tone, uiLang, runTranslation]);

  const toggleDictation = async () => {
    if (isDictating) {
      stopDictation();
      return;
    }
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const ws = new WebSocket(getWsUrl('/ws/live-transcribe'));
      wsRef.current = ws;

      ws.onopen = () => {
        setIsDictating(true);
        const ctx = new AudioContext({ sampleRate: 16000 });
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const processor = ctx.createScriptProcessor(4096, 1, 1);
        source.connect(processor);
        processor.connect(ctx.destination);

        processor.onaudioprocess = (e) => {
          if (ws.readyState === WebSocket.OPEN) {
            const b64 = float32ToPcm16Base64(e.inputBuffer.getChannelData(0), ctx.sampleRate, 16000);
            ws.send(JSON.stringify({ audio: b64 }));
          }
        };
      };

      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data) as {
          type?: string;
          text?: string;
          message?: string;
        };
        if (msg.type === 'interimTranscript' && msg.text) {
          setInterimText(msg.text);
        } else if (msg.type === 'transcript' && msg.text) {
          setInterimText('');
          setInputText((prev) => (prev ? `${prev.trim()} ${msg.text}` : msg.text || ''));
        } else if (msg.type === 'error') {
          setError(msg.message || 'Microphone transcription error.');
          stopDictation();
        }
      };

      ws.onerror = () => {
        setError('Could not connect to live dictation.');
        stopDictation();
      };
      ws.onclose = () => {
        setIsDictating(false);
        setInterimText('');
      };
    } catch {
      setError('Microphone permission was denied or unavailable.');
      stopDictation();
    }
  };

  const handleSwap = () => {
    const nextSource = targetLang;
    const nextTarget: LangCode = sourceLang === 'auto' ? result?.detectedLangCode || 'ar' : sourceLang;
    onChangeSourceLang(nextSource);
    onChangeTargetLang(nextTarget === 'auto' ? 'ar' : nextTarget);
    if (result?.translatedText) {
      setInputText(result.translatedText);
    }
  };

  const handleSpeak = async (textToSpeak: string, lang: string) => {
    if (!textToSpeak.trim()) return;
    setSpeaking(true);
    setError(null);
    try {
      await speakWithGeminiTts(textToSpeak, lang);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Audio playback failed.');
    } finally {
      setSpeaking(false);
    }
  };

  const handleCopy = async (textToCopy: string) => {
    await navigator.clipboard.writeText(textToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleSave = async () => {
    if (!result) return;
    const now = Date.now();
    await onSaveToVault({
      id: `txt_${now}`,
      kind: 'text',
      title: inputText.trim().slice(0, 60),
      sourceLang: result.detectedLangCode || sourceLang,
      targetLang,
      sourceText: inputText.trim(),
      translatedText: result.translatedText,
      createdAt: now,
      expiresAt: now + THIRTY_DAYS_MS,
    });
    setSaved(true);
  };

  const hydrateSvgMeta = (svgMarkup: string) => {
    const clean = DOMPurify.sanitize(svgMarkup, { USE_PROFILES: { svg: true } });
    setRawSvg(clean);
    const parser = new DOMParser();
    const doc = parser.parseFromString(clean, 'image/svg+xml');
    const gNodes = Array.from(doc.querySelectorAll('svg > g'));
    setLayers(
      gNodes.map((g, idx) => ({
        id: g.getAttribute('id') || `layer-${idx + 1}`,
        label: g.getAttribute('id')?.replace(/^layer-/, '') || `Layer ${idx + 1}`,
        visible: g.getAttribute('display') !== 'none',
      }))
    );
    const textNodes = Array.from(doc.querySelectorAll('text'));
    setEditableLines(
      textNodes.map((node, index) => ({
        index,
        text: node.textContent || '',
      }))
    );
  };

  const handleGeneratePhrasecard = async () => {
    if (!result?.translatedText) return;
    setCardLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/phrasecard/svg', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceText: inputText.trim(),
          translatedText: result.translatedText,
          sourceLang: result.detectedLangCode || sourceLang,
          targetLang,
          title: `ترجمان للعربي · ${getLangLabel(result.detectedLangCode || sourceLang, uiLang)} → ${getLangLabel(targetLang, uiLang)}`,
        }),
      });
      const data = (await res.json()) as { svg?: string; error?: string };
      if (!res.ok || !data.svg) throw new Error(data.error || 'Could not create visual card.');
      hydrateSvgMeta(data.svg);
      setCardModalOpen(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create visual card.');
    } finally {
      setCardLoading(false);
    }
  };

  const updateSvgDom = (
    nextLayers: SvgLayerState[],
    nextLines: Array<{ index: number; text: string }>,
    nextAccent: string
  ) => {
    const parser = new DOMParser();
    const doc = parser.parseFromString(rawSvg, 'image/svg+xml');
    const gNodes = Array.from(doc.querySelectorAll('svg > g'));
    gNodes.forEach((g, idx) => {
      const layer = nextLayers[idx];
      if (layer) g.setAttribute('display', layer.visible ? 'inline' : 'none');
    });
    const textNodes = Array.from(doc.querySelectorAll('text'));
    nextLines.forEach((line) => {
      if (textNodes[line.index]) textNodes[line.index].textContent = line.text;
    });
    const headerRects = doc.querySelectorAll('#layer-header rect, #layer-header path');
    headerRects.forEach((el) => {
      if (el.getAttribute('fill') && el.getAttribute('fill') !== 'none' && el.getAttribute('fill') !== '#FFFFFF') {
        el.setAttribute('fill', nextAccent);
      }
    });
    const serialized = new XMLSerializer().serializeToString(doc.documentElement);
    const clean = DOMPurify.sanitize(serialized, { USE_PROFILES: { svg: true } });
    setRawSvg(clean);
  };

  const handleToggleLayer = (id: string) => {
    const next = layers.map((l) => (l.id === id ? { ...l, visible: !l.visible } : l));
    setLayers(next);
    updateSvgDom(next, editableLines, accentColor);
  };

  const handleEditSvgLine = (index: number, value: string) => {
    const next = editableLines.map((l) => (l.index === index ? { ...l, text: value } : l));
    setEditableLines(next);
    updateSvgDom(layers, next, accentColor);
  };

  const handleChangeAccent = (color: string) => {
    setAccentColor(color);
    updateSvgDom(layers, editableLines, color);
  };

  const handleDownloadSvg = () => {
    const blob = new Blob([rawSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tarjuman-card-${Date.now()}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Calm Split Phone-Style Card: Top Half (70 World Languages, Arabic ★) — Bottom Half (Live Auto-Translation) */}
      <div className="bg-white border border-[#D9E8DF] rounded-3xl overflow-hidden shadow-xs">
        {/* TOP HALF — Source Input (Arabic Favorite ★ + All 70 World Languages) */}
        <div className="p-5 sm:p-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            {/* Top Searchable World Language Trigger */}
            <button
              type="button"
              onClick={() => setPickerMode('source')}
              aria-label={t.from}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F0F7F3] border border-[#C6DFD0] text-green-900 hover:bg-green-100 font-bold text-sm sm:text-base flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              {sourceLang === 'ar' ? (
                <Star className="w-4 h-4 fill-green-700 text-green-700 shrink-0" />
              ) : (
                <Globe className="w-4 h-4 text-green-700 shrink-0" />
              )}
              <span>{getLangLabel(sourceLang, uiLang)}</span>
              <ChevronDown className="w-4 h-4 text-green-700 shrink-0" />
            </button>

            {/* Loved Tone Selector: Natural / Formal / Simple */}
            <div className="flex items-center gap-1 bg-[#F7FAF8] p-1 rounded-xl border border-[#E6F0EA]">
              {(['natural', 'formal', 'simple'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setTone(mode)}
                  className={`min-h-[36px] px-3 py-1 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                    tone === mode ? 'bg-white text-green-800 shadow-xs' : 'text-[#4D6859] hover:text-[#0F1F17]'
                  }`}
                >
                  {mode === 'natural' ? t.toneNatural : mode === 'formal' ? t.toneFormal : t.toneSimple}
                </button>
              ))}
            </div>
          </div>

          <textarea
            dir={isRtlLanguage(sourceLang) ? 'rtl' : 'auto'}
            value={inputText + (interimText ? ` ${interimText}` : '')}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={t.placeholder}
            rows={4}
            className="w-full resize-none bg-transparent text-[#0F1F17] placeholder:text-[#7A9686] text-lg sm:text-xl leading-relaxed focus:outline-none"
          />

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleDictation}
                className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap ${
                  isDictating
                    ? 'bg-rose-600 text-white hover:bg-rose-700'
                    : 'bg-[#F0F7F3] text-green-900 hover:bg-green-100'
                }`}
              >
                {isDictating ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                <span>{isDictating ? t.dictateStop : t.dictateStart}</span>
              </button>

              {inputText && (
                <button
                  type="button"
                  onClick={() => {
                    abortRef.current?.abort();
                    setInputText('');
                    setResult(null);
                    setError(null);
                  }}
                  className="min-h-[44px] px-3 py-2 text-sm text-[#4D6859] hover:text-[#0F1F17]"
                >
                  {t.clearBtn}
                </button>
              )}
            </div>

            {/* Quiet Live Status / Optional Refresh */}
            <div className="flex items-center gap-2 text-xs sm:text-sm text-[#3F594A]">
              {loading ? (
                <span className="inline-flex items-center gap-1.5 text-green-800 font-semibold">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{t.translating}</span>
                </span>
              ) : (
                <span className="text-xs text-[#4D6859]">{t.autoLiveHint}</span>
              )}
              {inputText.trim() && !loading && (
                <button
                  type="button"
                  onClick={() => void runTranslation(inputText, false)}
                  title={t.translateBtn}
                  aria-label={t.translateBtn}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-[#F0F7F3] text-green-800 hover:bg-green-100 transition-colors"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* CENTER SPLIT DIVIDER: Target World Language Picker + Swap + Quick Favorites */}
        <div className="px-4 sm:px-5 py-3 bg-[#F7FAF8] border-y border-[#D9E8DF] flex flex-wrap items-center justify-between gap-2.5">
          {/* Bottom Searchable World Language Trigger */}
          <button
            type="button"
            onClick={() => setPickerMode('target')}
            aria-label={t.to}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white border border-[#C6DFD0] text-green-800 hover:border-green-700 font-bold text-sm sm:text-base flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            {targetLang === 'ar' ? (
              <Star className="w-4 h-4 fill-green-700 text-green-700 shrink-0" />
            ) : (
              <Globe className="w-4 h-4 text-green-700 shrink-0" />
            )}
            <span>{getLangLabel(targetLang, uiLang)}</span>
            <ChevronDown className="w-4 h-4 text-green-700 shrink-0" />
          </button>

          <button
            type="button"
            onClick={handleSwap}
            title={t.swap}
            aria-label={t.swap}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-green-700 text-white hover:bg-green-800 transition-colors shrink-0"
          >
            <ArrowUpDown className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-1.5">
            {(
              [
                { code: 'ar', label: t.quickArabic, star: true },
                { code: 'de', label: t.quickGerman, star: false },
                { code: 'en', label: t.quickEnglish, star: false },
              ] as const
            ).map((q) => (
              <button
                key={q.code}
                type="button"
                onClick={() => onChangeTargetLang(q.code)}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap flex items-center gap-1 ${
                  targetLang === q.code
                    ? 'bg-green-700 text-white'
                    : 'bg-white text-[#2A4235] border border-[#D9E8DF] hover:border-green-700'
                }`}
              >
                {q.star && (
                  <Star
                    className={`w-3.5 h-3.5 shrink-0 ${
                      targetLang === q.code ? 'fill-white text-white' : 'fill-green-700 text-green-700'
                    }`}
                  />
                )}
                <span>{q.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* BOTTOM HALF — Instant Live Translation Output */}
        <div className="p-5 sm:p-7 bg-[#F0F7F3]/60 min-h-[210px] flex flex-col justify-between gap-5">
          {result && result.translatedText ? (
            <div className="space-y-4">
              {result.clarityStatus === 'warning' && result.clarityWarning && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-sm flex items-start gap-2.5">
                  <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">{t.clarityAlertTitle}</p>
                    <p className="mt-0.5 text-amber-800">{result.clarityWarning}</p>
                  </div>
                </div>
              )}

              <div
                dir={isRtlLanguage(targetLang) ? 'rtl' : 'ltr'}
                className={`text-xl sm:text-2xl font-semibold text-[#0F1F17] leading-relaxed whitespace-pre-wrap transition-opacity ${
                  loading ? 'opacity-65' : 'opacity-100'
                }`}
              >
                {result.translatedText}
              </div>

              {result.formalAlternative && (
                <div className="pt-3 border-t border-[#D9E8DF] space-y-1">
                  <p className="text-xs font-semibold text-green-800">{t.formalVersion}</p>
                  <p
                    dir={isRtlLanguage(targetLang) ? 'rtl' : 'ltr'}
                    className="text-sm sm:text-base text-[#1E3529] leading-relaxed"
                  >
                    {result.formalAlternative}
                  </p>
                </div>
              )}

              {result.pronunciationHint && (
                <p className="text-xs sm:text-sm text-[#3F594A]">
                  <span className="font-semibold text-[#0F1F17]">{t.pronunciation}: </span>
                  {result.pronunciationHint}
                </p>
              )}
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center text-center text-[#5C7A68] text-base py-8">
              {loading ? (
                <span className="inline-flex items-center gap-2 text-green-800 font-medium">
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>{t.translating}</span>
                </span>
              ) : (
                t.outputPlaceholder
              )}
            </div>
          )}

          {result && result.translatedText && (
            <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#D9E8DF]">
              <button
                type="button"
                disabled={speaking}
                onClick={() => handleSpeak(result.translatedText, targetLang)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-white border border-[#D9E8DF] text-green-900 hover:border-green-700 text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <Volume2 className="w-4 h-4 text-green-700" />
                <span>{speaking ? t.listening : t.listen}</span>
              </button>

              <button
                type="button"
                onClick={() => handleCopy(result.translatedText)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-white border border-[#D9E8DF] text-[#0F1F17] hover:border-green-700 text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                {copied ? <Check className="w-4 h-4 text-green-700" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? t.copied : t.copy}</span>
              </button>

              <button
                type="button"
                onClick={handleSave}
                disabled={saved}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-white border border-[#D9E8DF] text-[#0F1F17] hover:border-green-700 disabled:text-green-700 text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                {saved ? <BookmarkCheck className="w-4 h-4 text-green-700" /> : <BookmarkPlus className="w-4 h-4" />}
                <span>{saved ? t.saved : t.saveToVault}</span>
              </button>

              <button
                type="button"
                disabled={cardLoading}
                onClick={handleGeneratePhrasecard}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-white border border-[#D9E8DF] text-[#0F1F17] hover:border-green-700 text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                {cardLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Layers className="w-4 h-4 text-green-700" />}
                <span>{cardLoading ? t.phrasecardGenerating : t.phrasecardBtn}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-sm flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 text-rose-700" />
          <span>{error}</span>
        </div>
      )}

      {/* Searchable 70-World-Language Picker Modal */}
      <LanguagePickerModal
        open={pickerMode !== null}
        mode={pickerMode || 'source'}
        uiLang={uiLang}
        selectedCode={pickerMode === 'target' ? targetLang : sourceLang}
        onSelect={(code) => {
          if (pickerMode === 'source') {
            onChangeSourceLang(code);
          } else if (pickerMode === 'target') {
            onChangeTargetLang(code);
          }
        }}
        onClose={() => setPickerMode(null)}
      />

      {/* Editable Layered SVG Phrasecard Modal */}
      {cardModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#0F1F17]/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#D9E8DF] max-w-4xl w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-[#0F1F17]">{t.phrasecardTitle}</h2>
                <p className="text-sm text-[#3F594A] mt-0.5">{t.phrasecardHint}</p>
              </div>
              <button
                type="button"
                onClick={() => setCardModalOpen(false)}
                aria-label={t.close}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#4D6859] hover:bg-[#F0F7F3]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-5 items-start">
              <div
                className="w-full rounded-xl border border-[#D9E8DF] bg-[#F7FAF8] p-3 overflow-hidden"
                dangerouslySetInnerHTML={{ __html: rawSvg }}
              />

              <div className="space-y-4">
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[#4D6859]">Layers</p>
                  <div className="space-y-1.5">
                    {layers.map((layer) => (
                      <button
                        key={layer.id}
                        type="button"
                        onClick={() => handleToggleLayer(layer.id)}
                        className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#D9E8DF] flex items-center justify-between text-sm text-[#0F1F17] hover:bg-[#F0F7F3]"
                      >
                        <span className="capitalize">{layer.label}</span>
                        {layer.visible ? <Eye className="w-4 h-4 text-green-700" /> : <EyeOff className="w-4 h-4 text-[#7A9686]" />}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[#4D6859]">Accent Color</p>
                  <div className="flex items-center gap-2">
                    {['#15803D', '#166534', '#047857', '#1D4ED8', '#334155'].map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => handleChangeAccent(hex)}
                        aria-label={hex}
                        className={`w-9 h-9 rounded-lg border-2 ${
                          accentColor === hex ? 'border-[#0F1F17] scale-105' : 'border-transparent'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </div>

                {editableLines.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-[#4D6859]">Edit Card Text</p>
                    <div className="space-y-2 max-h-44 overflow-y-auto">
                      {editableLines.map((line) => (
                        <input
                          key={line.index}
                          type="text"
                          value={line.text}
                          onChange={(e) => handleEditSvgLine(line.index, e.target.value)}
                          className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[#D9E8DF] text-sm text-[#0F1F17] focus:outline-none focus:border-green-700"
                        />
                      ))}
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleDownloadSvg}
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-green-700 text-white font-semibold text-sm hover:bg-green-800 flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  <span>{t.downloadSvg}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
