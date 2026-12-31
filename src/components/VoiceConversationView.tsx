import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookmarkCheck,
  BookmarkPlus,
  Loader2,
  Mic,
  Send,
  Square,
  Upload,
  Volume2,
} from 'lucide-react';
import { COPY, TARGET_LANGUAGES, getLangLabel } from '../i18n';
import type { LangCode, UiLang, VaultItem } from '../types';
import { THIRTY_DAYS_MS } from '../utils/cryptoVault';
import { Pcm24kPlayer, float32ToPcm16Base64, getWsUrl, speakWithGeminiTts } from '../utils/audioLive';

interface VoiceConversationViewProps {
  uiLang: UiLang;
  canConsumeAction: () => boolean;
  onActionConsumed: () => void;
  onSaveToVault: (item: VaultItem) => Promise<void>;
}

interface ConversationTurn {
  id: string;
  speaker: 'mine' | 'other';
  sourceLang: LangCode;
  targetLang: LangCode;
  originalText: string;
  translatedText: string;
  timestamp: number;
}

export const VoiceConversationView: React.FC<VoiceConversationViewProps> = ({
  uiLang,
  canConsumeAction,
  onActionConsumed,
  onSaveToVault,
}) => {
  const t = COPY[uiLang].voice;
  const [subMode, setSubMode] = useState<'live' | 'audioFile'>('live');
  const [myLang, setMyLang] = useState<LangCode>('ar');
  const [otherLang, setOtherLang] = useState<LangCode>('de');

  // Live speech-to-speech state (gemini-4-live-translate)
  const [activeSpeaker, setActiveSpeaker] = useState<'mine' | 'other' | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [liveInputBuffer, setLiveInputBuffer] = useState('');
  const [liveOutputBuffer, setLiveOutputBuffer] = useState('');
  const [turns, setTurns] = useState<ConversationTurn[]>([]);
  const [typedText, setTypedText] = useState('');
  const [sendingTyped, setSendingTyped] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedConv, setSavedConv] = useState(false);

  // Audio upload transcription state (gemini-3.5-transcribe)
  const [audioLoading, setAudioLoading] = useState(false);
  const [audioResult, setAudioResult] = useState<{ transcript: string; translation: string; fileName: string } | null>(
    null
  );

  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const playerRef = useRef<Pcm24kPlayer | null>(null);
  const activeSpeakerRef = useRef<'mine' | 'other' | null>(null);
  const inBufRef = useRef('');
  const outBufRef = useRef('');

  const flushCurrentTurn = () => {
    const spk = activeSpeakerRef.current;
    const orig = inBufRef.current.trim();
    const trans = outBufRef.current.trim();
    if (spk && (orig || trans)) {
      const src = spk === 'mine' ? myLang : otherLang;
      const tgt = spk === 'mine' ? otherLang : myLang;
      setTurns((prev) => [
        ...prev,
        {
          id: `turn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          speaker: spk,
          sourceLang: src,
          targetLang: tgt,
          originalText: orig || '...',
          translatedText: trans || '...',
          timestamp: Date.now(),
        },
      ]);
      inBufRef.current = '';
      outBufRef.current = '';
      setLiveInputBuffer('');
      setLiveOutputBuffer('');
    }
  };

  const stopLiveSession = () => {
    flushCurrentTurn();
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    if (inputCtxRef.current && inputCtxRef.current.state !== 'closed') {
      void inputCtxRef.current.close();
      inputCtxRef.current = null;
    }
    if (playerRef.current) {
      playerRef.current.close();
      playerRef.current = null;
    }
    activeSpeakerRef.current = null;
    setActiveSpeaker(null);
    setConnecting(false);
  };

  useEffect(() => {
    return () => stopLiveSession();
  }, []);

  const startLiveSession = async (speaker: 'mine' | 'other') => {
    if (activeSpeaker === speaker) {
      stopLiveSession();
      return;
    }
    stopLiveSession();

    if (!canConsumeAction()) {
      setError(COPY[uiLang].usageLimitReached);
      return;
    }

    setError(null);
    setConnecting(true);
    setSavedConv(false);
    const targetCode = speaker === 'mine' ? otherLang : myLang;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const player = new Pcm24kPlayer();
      playerRef.current = player;

      const ws = new WebSocket(getWsUrl(`/ws/live-translate?targetLang=${encodeURIComponent(targetCode)}`));
      wsRef.current = ws;
      activeSpeakerRef.current = speaker;

      ws.onopen = () => {
        onActionConsumed();
        const ctx = new AudioContext({ sampleRate: 16000 });
        inputCtxRef.current = ctx;
        const src = ctx.createMediaStreamSource(stream);
        const proc = ctx.createScriptProcessor(4096, 1, 1);
        src.connect(proc);
        proc.connect(ctx.destination);

        proc.onaudioprocess = (e) => {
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
          data?: string;
          message?: string;
        };
        if (msg.type === 'ready') {
          setConnecting(false);
          setActiveSpeaker(speaker);
        } else if (msg.type === 'inputTranscript' && msg.text) {
          inBufRef.current += msg.text;
          setLiveInputBuffer(inBufRef.current);
        } else if (msg.type === 'outputTranscript' && msg.text) {
          outBufRef.current += msg.text;
          setLiveOutputBuffer(outBufRef.current);
        } else if (msg.type === 'audio' && msg.data) {
          player.enqueueBase64(msg.data);
        } else if (msg.type === 'interrupted') {
          player.interrupt();
        } else if (msg.type === 'turnComplete') {
          flushCurrentTurn();
        } else if (msg.type === 'error') {
          setError(msg.message || 'Live translation error.');
          stopLiveSession();
        }
      };

      ws.onerror = () => {
        setError('Live voice connection failed. Please try again.');
        stopLiveSession();
      };

      ws.onclose = () => {
        setConnecting(false);
        setActiveSpeaker(null);
      };
    } catch {
      setError('Microphone permission is required for live voice translation.');
      stopLiveSession();
    }
  };

  const handleSendTyped = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!typedText.trim()) return;
    if (!canConsumeAction()) {
      setError(COPY[uiLang].usageLimitReached);
      return;
    }

    setSendingTyped(true);
    setError(null);
    setSavedConv(false);
    const original = typedText.trim();
    setTypedText('');

    try {
      const res = await fetch('/api/translate/text', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: original,
          sourceLang: myLang,
          targetLang: otherLang,
          uiLang,
        }),
      });
      const data = (await res.json()) as { translatedText?: string; error?: string };
      if (!res.ok || !data.translatedText) throw new Error(data.error || 'Translation failed.');
      onActionConsumed();

      setTurns((prev) => [
        ...prev,
        {
          id: `typed_${Date.now()}`,
          speaker: 'mine',
          sourceLang: myLang,
          targetLang: otherLang,
          originalText: original,
          translatedText: data.translatedText || '',
          timestamp: Date.now(),
        },
      ]);

      // Automatically speak translated reply aloud for the other person
      void speakWithGeminiTts(data.translatedText, otherLang).catch(() => {});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Translation failed.');
    } finally {
      setSendingTyped(false);
    }
  };

  const handleAudioFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!canConsumeAction()) {
      setError(COPY[uiLang].usageLimitReached);
      return;
    }

    setAudioLoading(true);
    setError(null);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const str = String(reader.result || '');
          resolve(str.split(',')[1] || '');
        };
        reader.onerror = () => reject(new Error('Failed to read audio file.'));
        reader.readAsDataURL(file);
      });

      const res = await fetch('/api/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: base64,
          mimeType: file.type || 'audio/mp3',
          translateTo: otherLang,
        }),
      });
      const data = (await res.json()) as { transcript?: string; translation?: string; error?: string };
      if (!res.ok) throw new Error(data.error || 'Transcription failed.');
      onActionConsumed();
      setAudioResult({
        transcript: data.transcript || '',
        translation: data.translation || '',
        fileName: file.name,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not transcribe audio.');
    } finally {
      setAudioLoading(false);
      e.target.value = '';
    }
  };

  const handleSaveConversation = async () => {
    if (!turns.length) return;
    const now = Date.now();
    await onSaveToVault({
      id: `conv_${now}`,
      kind: 'conversation',
      title: `${getLangLabel(myLang, uiLang)} ↔ ${getLangLabel(otherLang, uiLang)} (${turns.length})`,
      sourceLang: myLang,
      targetLang: otherLang,
      sourceText: turns.map((tr) => tr.originalText).join('\n'),
      translatedText: turns.map((tr) => tr.translatedText).join('\n'),
      createdAt: now,
      expiresAt: now + THIRTY_DAYS_MS,
    });
    setSavedConv(true);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0F1F17] tracking-tight">{t.title}</h1>
          <p className="mt-1.5 text-[#3F594A] text-sm sm:text-base">{t.subtitle}</p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#F0F7F3] border border-[#D9E8DF] rounded-xl">
          <button
            type="button"
            onClick={() => setSubMode('live')}
            className={`min-h-[42px] px-4 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              subMode === 'live' ? 'bg-white text-green-800 shadow-sm' : 'text-[#3F594A] hover:text-[#0F1F17]'
            }`}
          >
            {t.modeLive}
          </button>
          <button
            type="button"
            onClick={() => {
              stopLiveSession();
              setSubMode('audioFile');
            }}
            className={`min-h-[42px] px-4 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              subMode === 'audioFile' ? 'bg-white text-green-800 shadow-sm' : 'text-[#3F594A] hover:text-[#0F1F17]'
            }`}
          >
            {t.modeAudioFile}
          </button>
        </div>
      </div>

      {/* Two-Person Language Pair */}
      <div className="bg-white border border-[#D9E8DF] rounded-2xl p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="flex flex-col gap-1">
          <label htmlFor="my-lang" className="text-xs font-medium text-[#4D6859]">
            {t.myLang}
          </label>
          <select
            id="my-lang"
            value={myLang}
            disabled={Boolean(activeSpeaker)}
            onChange={(e) => setMyLang(e.target.value as LangCode)}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#D9E8DF] bg-[#F7FAF8] font-semibold text-[#0F1F17] focus:outline-none focus:border-green-700"
          >
            {TARGET_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l[uiLang]}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="other-lang" className="text-xs font-medium text-[#4D6859]">
            {t.otherLang}
          </label>
          <select
            id="other-lang"
            value={otherLang}
            disabled={Boolean(activeSpeaker)}
            onChange={(e) => setOtherLang(e.target.value as LangCode)}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#D9E8DF] bg-[#F7FAF8] font-semibold text-green-800 focus:outline-none focus:border-green-700"
          >
            {TARGET_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l[uiLang]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {subMode === 'live' ? (
        <div className="space-y-5">
          {/* Two Large Speaker Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => startLiveSession('mine')}
              className={`min-h-[92px] p-5 rounded-2xl border text-start transition-colors flex items-center justify-between gap-4 ${
                activeSpeaker === 'mine'
                  ? 'bg-rose-600 border-rose-700 text-white'
                  : 'bg-green-700 border-green-800 text-white hover:bg-green-800'
              }`}
            >
              <div>
                <div className="text-base sm:text-lg font-bold">
                  {activeSpeaker === 'mine' ? t.stopLive : t.speakMine}
                </div>
                <div className="text-xs sm:text-sm opacity-90 mt-1">
                  {getLangLabel(myLang, uiLang)} → {getLangLabel(otherLang, uiLang)}
                </div>
              </div>
              <div className="w-12 h-12 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                {activeSpeaker === 'mine' ? <Square className="w-5 h-5" /> : <Mic className="w-6 h-6" />}
              </div>
            </button>

            <button
              type="button"
              onClick={() => startLiveSession('other')}
              className={`min-h-[92px] p-5 rounded-2xl border text-start transition-colors flex items-center justify-between gap-4 ${
                activeSpeaker === 'other'
                  ? 'bg-rose-600 border-rose-700 text-white'
                  : 'bg-white border-[#C6DFD0] text-[#0F1F17] hover:border-green-700'
              }`}
            >
              <div>
                <div className="text-base sm:text-lg font-bold">
                  {activeSpeaker === 'other' ? t.stopLive : t.speakOther}
                </div>
                <div className="text-xs sm:text-sm opacity-80 mt-1">
                  {getLangLabel(otherLang, uiLang)} → {getLangLabel(myLang, uiLang)}
                </div>
              </div>
              <div
                className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${
                  activeSpeaker === 'other' ? 'bg-white/15 text-white' : 'bg-[#F0F7F3] text-green-800'
                }`}
              >
                {activeSpeaker === 'other' ? <Square className="w-5 h-5" /> : <Mic className="w-6 h-6" />}
              </div>
            </button>
          </div>

          {(connecting || activeSpeaker) && (
            <div className="p-4 rounded-xl bg-green-50 border border-green-200 text-green-900 text-sm font-medium flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {connecting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mic className="w-4 h-4 text-green-700" />}
                <span>{connecting ? t.connecting : t.liveActive}</span>
              </div>
              <button
                type="button"
                onClick={stopLiveSession}
                className="px-3 py-1.5 rounded-lg bg-white border border-green-300 text-green-900 text-xs font-semibold hover:bg-green-100"
              >
                {t.stopLive}
              </button>
            </div>
          )}

          {/* Live Transcript & History Thread */}
          <div className="bg-white border border-[#D9E8DF] rounded-2xl p-4 sm:p-6 space-y-4 min-h-[260px]">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E6F0EA]">
              <span className="text-sm font-semibold text-[#0F1F17]">
                {getLangLabel(myLang, uiLang)} · {getLangLabel(otherLang, uiLang)}
              </span>
              {turns.length > 0 && (
                <button
                  type="button"
                  disabled={savedConv}
                  onClick={handleSaveConversation}
                  className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#D9E8DF] text-xs sm:text-sm font-medium text-[#2A4235] hover:border-green-700 flex items-center gap-1.5"
                >
                  {savedConv ? <BookmarkCheck className="w-4 h-4 text-green-700" /> : <BookmarkPlus className="w-4 h-4" />}
                  <span>{savedConv ? COPY[uiLang].text.saved : t.saveConversation}</span>
                </button>
              )}
            </div>

            {turns.length === 0 && !liveInputBuffer && !liveOutputBuffer ? (
              <p className="text-center text-[#5C7A68] py-10 text-sm sm:text-base">{t.conversationEmpty}</p>
            ) : (
              <div className="space-y-3.5 max-h-[380px] overflow-y-auto">
                {turns.map((turn) => (
                  <div
                    key={turn.id}
                    className={`p-4 rounded-xl border space-y-2 ${
                      turn.speaker === 'mine'
                        ? 'bg-[#F0F7F3] border-[#C6DFD0]'
                        : 'bg-[#F7FAF8] border-[#E6F0EA]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-[#4D6859]">
                      <span>
                        {getLangLabel(turn.sourceLang, uiLang)} → {getLangLabel(turn.targetLang, uiLang)}
                      </span>
                      <button
                        type="button"
                        onClick={() => void speakWithGeminiTts(turn.translatedText, turn.targetLang).catch(() => {})}
                        className="min-h-[36px] px-2.5 py-1 rounded-lg bg-white border border-[#D9E8DF] text-[#2A4235] hover:text-green-800 hover:border-green-700 flex items-center gap-1"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        <span>{COPY[uiLang].text.listen}</span>
                      </button>
                    </div>
                    <p className="text-sm text-[#3F594A]">{turn.originalText}</p>
                    <p className="text-base sm:text-lg font-semibold text-[#0F1F17]">{turn.translatedText}</p>
                  </div>
                ))}

                {(liveInputBuffer || liveOutputBuffer) && (
                  <div className="p-4 rounded-xl border border-green-300 bg-green-50/60 space-y-1.5">
                    {liveInputBuffer && <p className="text-sm text-[#3F594A]">{liveInputBuffer}</p>}
                    {liveOutputBuffer && <p className="text-base font-semibold text-green-900">{liveOutputBuffer}</p>}
                  </div>
                )}
              </div>
            )}

            {/* Type instead bar inside conversation */}
            <form onSubmit={handleSendTyped} className="pt-3 border-t border-[#E6F0EA] flex items-center gap-2">
              <input
                type="text"
                value={typedText}
                onChange={(e) => setTypedText(e.target.value)}
                placeholder={t.typeInsteadPlaceholder}
                className="flex-1 min-h-[48px] px-4 py-2.5 rounded-xl border border-[#D9E8DF] bg-[#F7FAF8] text-[#0F1F17] text-sm sm:text-base focus:outline-none focus:bg-white focus:border-green-700"
              />
              <button
                type="submit"
                disabled={sendingTyped || !typedText.trim()}
                className="min-h-[48px] px-5 py-2.5 rounded-xl bg-green-700 text-white font-semibold text-sm hover:bg-green-800 disabled:opacity-45 flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                {sendingTyped ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                <span className="hidden sm:inline">{t.sendTyped}</span>
              </button>
            </form>
          </div>
        </div>
      ) : (
        /* Pre-recorded Audio File Transcription & Translation */
        <div className="bg-white border border-[#D9E8DF] rounded-2xl p-6 space-y-5">
          <div>
            <h2 className="text-lg font-bold text-[#0F1F17]">{t.audioUploadTitle}</h2>
            <p className="text-sm text-[#3F594A] mt-1">{t.audioUploadDesc}</p>
          </div>

          <label className="min-h-[54px] px-5 py-3 rounded-xl bg-green-700 text-white font-semibold text-sm sm:text-base hover:bg-green-800 cursor-pointer inline-flex items-center gap-2.5 transition-colors">
            {audioLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Upload className="w-5 h-5" />}
            <span>{audioLoading ? t.transcribing : t.chooseAudio}</span>
            <input type="file" accept="audio/*" onChange={handleAudioFileUpload} className="hidden" />
          </label>

          {audioResult && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-[#E6F0EA]">
              <div className="p-4 rounded-xl bg-[#F7FAF8] border border-[#E6F0EA] space-y-2">
                <p className="text-xs font-semibold text-[#4D6859]">
                  {t.transcriptLabel} · {audioResult.fileName}
                </p>
                <p className="text-[#0F1F17] text-sm sm:text-base leading-relaxed whitespace-pre-wrap">
                  {audioResult.transcript}
                </p>
              </div>
              <div className="p-4 rounded-xl bg-[#F0F7F3] border border-[#C6DFD0] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-green-800">
                    {t.translatedLabel} ({getLangLabel(otherLang, uiLang)})
                  </p>
                  <button
                    type="button"
                    onClick={() => void speakWithGeminiTts(audioResult.translation, otherLang).catch(() => {})}
                    className="min-h-[36px] px-2.5 py-1 rounded-lg bg-white border border-[#C6DFD0] text-green-800 text-xs font-medium flex items-center gap-1"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>{COPY[uiLang].text.listen}</span>
                  </button>
                </div>
                <p className="text-[#0F1F17] text-base font-medium leading-relaxed whitespace-pre-wrap">
                  {audioResult.translation}
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-sm flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 text-rose-700" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
};
