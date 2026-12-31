import React, { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import {
  AlertTriangle,
  Brain,
  ExternalLink,
  Globe,
  Loader2,
  MapPin,
  Paperclip,
  Phone,
  PhoneOff,
  Send,
  Volume2,
  X,
} from 'lucide-react';
import { COPY } from '../i18n';
import type { AssistantMessage, UiLang } from '../types';
import { Pcm24kPlayer, float32ToPcm16Base64, getWsUrl, speakWithGeminiTts } from '../utils/audioLive';

interface AssistantViewProps {
  uiLang: UiLang;
  canConsumeAction: () => boolean;
  onActionConsumed: () => void;
}

export const AssistantView: React.FC<AssistantViewProps> = ({
  uiLang,
  canConsumeAction,
  onActionConsumed,
}) => {
  const t = COPY[uiLang].assistant;
  const [mode, setMode] = useState<'standard' | 'deep' | 'research' | 'maps'>('standard');
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [attachment, setAttachment] = useState<{ data: string; mimeType: string; fileName: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Live voice assistant call state (gemini-4-live)
  const [voiceActive, setVoiceActive] = useState(false);
  const [voiceConnecting, setVoiceConnecting] = useState(false);
  const [liveUserSpeech, setLiveUserSpeech] = useState('');
  const [liveAssistantSpeech, setLiveAssistantSpeech] = useState('');

  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const playerRef = useRef<Pcm24kPlayer | null>(null);
  const userSpkBuf = useRef('');
  const modelSpkBuf = useRef('');
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const stopVoiceCall = () => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    if (ctxRef.current && ctxRef.current.state !== 'closed') {
      void ctxRef.current.close();
      ctxRef.current = null;
    }
    if (playerRef.current) {
      playerRef.current.close();
      playerRef.current = null;
    }
    setVoiceActive(false);
    setVoiceConnecting(false);
    setLiveUserSpeech('');
    setLiveAssistantSpeech('');
  };

  useEffect(() => {
    return () => stopVoiceCall();
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, liveAssistantSpeech]);

  const toggleVoiceCall = async () => {
    if (voiceActive || voiceConnecting) {
      stopVoiceCall();
      return;
    }
    if (!canConsumeAction()) {
      setError(COPY[uiLang].usageLimitReached);
      return;
    }

    setError(null);
    setVoiceConnecting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const player = new Pcm24kPlayer();
      playerRef.current = player;

      const ws = new WebSocket(getWsUrl(`/ws/live-assistant?uiLang=${uiLang}&voice=Zephyr`));
      wsRef.current = ws;

      ws.onopen = () => {
        onActionConsumed();
        const ctx = new AudioContext({ sampleRate: 16000 });
        ctxRef.current = ctx;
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
          setVoiceConnecting(false);
          setVoiceActive(true);
        } else if (msg.type === 'inputTranscript' && msg.text) {
          userSpkBuf.current += msg.text;
          setLiveUserSpeech(userSpkBuf.current);
        } else if (msg.type === 'outputTranscript' && msg.text) {
          modelSpkBuf.current += msg.text;
          setLiveAssistantSpeech(modelSpkBuf.current);
        } else if (msg.type === 'audio' && msg.data) {
          player.enqueueBase64(msg.data);
        } else if (msg.type === 'interrupted') {
          player.interrupt();
        } else if (msg.type === 'turnComplete') {
          const uText = userSpkBuf.current.trim();
          const aText = modelSpkBuf.current.trim();
          const additions: AssistantMessage[] = [];
          if (uText) {
            additions.push({ id: `vu_${Date.now()}`, role: 'user', text: uText, timestamp: Date.now() });
          }
          if (aText) {
            additions.push({ id: `va_${Date.now() + 1}`, role: 'assistant', text: aText, timestamp: Date.now() });
          }
          if (additions.length) {
            setMessages((prev) => [...prev, ...additions]);
          }
          userSpkBuf.current = '';
          modelSpkBuf.current = '';
          setLiveUserSpeech('');
          setLiveAssistantSpeech('');
        } else if (msg.type === 'error') {
          setError(msg.message || 'Voice call error.');
          stopVoiceCall();
        }
      };

      ws.onerror = () => {
        setError('Could not connect to live voice assistant.');
        stopVoiceCall();
      };
      ws.onclose = () => {
        setVoiceActive(false);
        setVoiceConnecting(false);
      };
    } catch {
      setError('Microphone permission is required for live voice conversation.');
      stopVoiceCall();
    }
  };

  const handleAttachFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
      reader.onerror = () => reject(new Error('Could not read file.'));
      reader.readAsDataURL(file);
    });
    setAttachment({
      data: base64,
      mimeType: file.type || 'application/pdf',
      fileName: file.name,
    });
    e.target.value = '';
  };

  const getBrowserLocation = (): Promise<{ latitude: number; longitude: number } | null> => {
    if (mode !== 'maps' || !navigator.geolocation) return Promise.resolve(null);
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
        () => resolve(null),
        { timeout: 3500 }
      );
    });
  };

  const sendMessage = async (textOverride?: string) => {
    const content = (textOverride ?? draft).trim();
    if (!content && !attachment) return;
    if (!canConsumeAction()) {
      setError(COPY[uiLang].usageLimitReached);
      return;
    }

    const userMsg: AssistantMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: content || attachment?.fileName || '',
      attachmentName: attachment?.fileName,
      timestamp: Date.now(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setDraft('');
    const fileToSend = attachment;
    setAttachment(null);
    setSending(true);
    setError(null);

    try {
      const location = await getBrowserLocation();
      const res = await fetch('/api/assistant/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextHistory.map((m) => ({ role: m.role, text: m.text })),
          mode,
          uiLang,
          attachment: fileToSend,
          location,
        }),
      });
      const data = (await res.json()) as {
        reply?: string;
        sources?: Array<{ title: string; url: string }>;
        places?: Array<{ name: string; url: string }>;
        thoughtSummary?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Assistant failed.');
      onActionConsumed();

      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: data.reply || '',
          sources: data.sources,
          places: data.places,
          thoughtSummary: data.thoughtSummary,
          timestamp: Date.now(),
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Assistant error.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0F1F17] tracking-tight">{t.title}</h1>
          <p className="mt-1.5 text-[#3F594A] text-sm sm:text-base">{t.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={toggleVoiceCall}
          className={`min-h-[48px] px-5 py-2.5 rounded-xl font-semibold text-sm flex items-center gap-2.5 transition-colors whitespace-nowrap shrink-0 ${
            voiceActive || voiceConnecting
              ? 'bg-rose-600 text-white hover:bg-rose-700'
              : 'bg-green-700 text-white hover:bg-green-800'
          }`}
        >
          {voiceConnecting ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : voiceActive ? (
            <PhoneOff className="w-4 h-4" />
          ) : (
            <Phone className="w-4 h-4" />
          )}
          <span>{voiceActive || voiceConnecting ? t.endVoiceCall : t.startVoiceCall}</span>
        </button>
      </div>

      {/* Mode Selector */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#F0F7F3] border border-[#D9E8DF] rounded-xl w-fit">
        {(
          [
            { id: 'standard', label: t.modeStandard, icon: null },
            { id: 'deep', label: t.modeDeep, icon: Brain },
            { id: 'research', label: t.modeResearch, icon: Globe },
            { id: 'maps', label: t.modeMaps, icon: MapPin },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setMode(item.id)}
              className={`min-h-[40px] px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                mode === item.id ? 'bg-white text-green-800 shadow-sm' : 'text-[#3F594A] hover:text-[#0F1F17]'
              }`}
            >
              {Icon && <Icon className="w-4 h-4" />}
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {voiceActive && (
        <div className="p-4 rounded-xl bg-green-50 border border-green-200 text-green-900 text-sm font-medium flex items-center justify-between gap-3">
          <span>{t.voiceCallActive}</span>
          <button
            type="button"
            onClick={stopVoiceCall}
            className="px-3 py-1.5 rounded-lg bg-white border border-green-300 text-xs font-semibold text-green-900"
          >
            {t.endVoiceCall}
          </button>
        </div>
      )}

      {/* Chat Thread */}
      <div className="bg-white border border-[#D9E8DF] rounded-2xl flex flex-col min-h-[420px]">
        <div className="flex-1 p-4 sm:p-6 space-y-4 overflow-y-auto max-h-[520px]">
          {messages.length === 0 && !liveUserSpeech && !liveAssistantSpeech ? (
            <div className="py-8 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {t.quickPrompts.map((prompt, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      if (idx === 2) setMode('maps');
                      void sendMessage(prompt);
                    }}
                    className="p-4 rounded-xl border border-[#D9E8DF] bg-[#F7FAF8] hover:border-green-700 hover:bg-white text-start text-sm text-[#0F1F17] leading-relaxed transition-colors"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[88%] sm:max-w-[80%] rounded-2xl px-4 py-3.5 text-sm sm:text-base leading-relaxed space-y-2.5 ${
                    msg.role === 'user'
                      ? 'bg-green-700 text-white'
                      : 'bg-[#F7FAF8] border border-[#E6F0EA] text-[#0F1F17]'
                  }`}
                >
                  {msg.attachmentName && (
                    <div className="text-xs opacity-90 flex items-center gap-1.5">
                      <Paperclip className="w-3.5 h-3.5" />
                      <span>{msg.attachmentName}</span>
                    </div>
                  )}

                  {msg.role === 'assistant' ? (
                    <div className="prose prose-sm sm:prose-base max-w-none prose-slate">
                      <ReactMarkdown>{msg.text}</ReactMarkdown>
                    </div>
                  ) : (
                    <p className="whitespace-pre-wrap">{msg.text}</p>
                  )}

                  {msg.places && msg.places.length > 0 && (
                    <div className="pt-2.5 border-t border-[#D9E8DF] space-y-1.5">
                      <p className="text-xs font-semibold text-[#4D6859]">{t.placesTitle}</p>
                      <div className="flex flex-wrap gap-2">
                        {msg.places.map((p, idx) => (
                          <a
                            key={idx}
                            href={p.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#D9E8DF] text-xs font-medium text-green-800 hover:border-green-700"
                          >
                            <MapPin className="w-3.5 h-3.5 shrink-0" />
                            <span>{p.name}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}

                  {msg.sources && msg.sources.length > 0 && (
                    <div className="pt-2.5 border-t border-[#D9E8DF] space-y-1">
                      <p className="text-xs font-semibold text-[#4D6859]">{t.sourcesTitle}</p>
                      <div className="flex flex-wrap gap-2">
                        {msg.sources.slice(0, 5).map((s, idx) => (
                          <a
                            key={idx}
                            href={s.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-green-800 underline hover:text-green-900"
                          >
                            <span>{s.title}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}

                  {msg.role === 'assistant' && (
                    <div className="pt-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() => void speakWithGeminiTts(msg.text, uiLang).catch(() => {})}
                        className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white border border-[#D9E8DF] text-xs text-[#2A4235] hover:text-green-800 hover:border-green-700 flex items-center gap-1"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        <span>{COPY[uiLang].text.listen}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}

          {(liveUserSpeech || liveAssistantSpeech) && (
            <div className="space-y-2">
              {liveUserSpeech && (
                <div className="p-3 rounded-xl bg-green-50 text-green-900 text-sm">{liveUserSpeech}</div>
              )}
              {liveAssistantSpeech && (
                <div className="p-3 rounded-xl bg-[#F0F7F3] text-[#0F1F17] text-sm">{liveAssistantSpeech}</div>
              )}
            </div>
          )}

          {sending && (
            <div className="flex items-center gap-2 text-sm text-[#4D6859]">
              <Loader2 className="w-4 h-4 animate-spin text-green-700" />
              <span>{t.thinking}</span>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Composer */}
        <div className="p-3.5 sm:p-4 border-t border-[#E6F0EA] bg-[#F7FAF8] space-y-2.5 rounded-b-2xl">
          {attachment && (
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white border border-[#D9E8DF] text-xs text-[#2A4235]">
              <span className="truncate">{attachment.fileName}</span>
              <button
                type="button"
                onClick={() => setAttachment(null)}
                className="text-[#5C7A68] hover:text-[#0F1F17]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="flex items-center gap-2"
          >
            <label
              title={t.attachFile}
              className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-xl border border-[#D9E8DF] bg-white text-[#2A4235] hover:border-green-700 hover:text-green-800 cursor-pointer shrink-0"
            >
              <Paperclip className="w-5 h-5" />
              <input
                type="file"
                accept="image/*,.pdf,.docx,.xlsx,.pptx,.txt"
                onChange={handleAttachFile}
                className="hidden"
              />
            </label>

            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={t.placeholder}
              className="flex-1 min-h-[48px] px-4 py-2.5 rounded-xl border border-[#D9E8DF] bg-white text-[#0F1F17] text-sm sm:text-base focus:outline-none focus:border-green-700"
            />

            <button
              type="submit"
              disabled={sending || (!draft.trim() && !attachment)}
              className="min-h-[48px] px-5 py-2.5 rounded-xl bg-green-700 text-white font-semibold text-sm hover:bg-green-800 disabled:opacity-45 flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">{t.send}</span>
            </button>
          </form>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-sm flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 text-rose-700" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
};
