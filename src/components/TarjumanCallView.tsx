import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookmarkCheck,
  BookmarkPlus,
  Eye,
  Loader2,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  SwitchCamera,
  UserRound,
  Video,
  VideoOff,
  Volume2,
} from 'lucide-react';
import { COPY } from '../i18n';
import type { TarjumanVoiceGender, UiLang, VaultItem } from '../types';
import { THIRTY_DAYS_MS } from '../utils/cryptoVault';
import { Pcm24kPlayer, float32ToPcm16Base64, getWsUrl } from '../utils/audioLive';

const TARJUMAN_PORTRAIT = '/src/assets/images/tarjuman_cover_portrait_1798712992330.jpg';

interface TarjumanCallViewProps {
  uiLang: UiLang;
  canConsumeAction: () => boolean;
  onActionConsumed: () => void;
  onSaveToVault: (item: VaultItem) => Promise<void>;
}

interface CallTurn {
  id: string;
  speaker: 'user' | 'tarjuman';
  text: string;
}

export const TarjumanCallView: React.FC<TarjumanCallViewProps> = ({
  uiLang,
  canConsumeAction,
  onActionConsumed,
  onSaveToVault,
}) => {
  const t = COPY[uiLang].call;
  const [voiceGender, setVoiceGender] = useState<TarjumanVoiceGender>('male');
  const [callLang, setCallLang] = useState<'ar' | 'de' | 'en' | 'multi'>('multi');
  const [callStatus, setCallStatus] = useState<'idle' | 'connecting' | 'active'>('idle');
  const [muted, setMuted] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [turns, setTurns] = useState<CallTurn[]>([]);
  const [liveUserText, setLiveUserText] = useState('');
  const [liveModelText, setLiveModelText] = useState('');
  const [savedCall, setSavedCall] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const videoStreamRef = useRef<MediaStream | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const videoTimerRef = useRef<number | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const playerRef = useRef<Pcm24kPlayer | null>(null);
  const mutedRef = useRef(false);
  const userBufRef = useRef('');
  const modelBufRef = useRef('');
  const speakTimeoutRef = useRef<number | null>(null);

  mutedRef.current = muted;

  const stopVideoFeed = () => {
    if (videoTimerRef.current) {
      window.clearInterval(videoTimerRef.current);
      videoTimerRef.current = null;
    }
    if (videoStreamRef.current) {
      videoStreamRef.current.getTracks().forEach((track) => track.stop());
      videoStreamRef.current = null;
    }
    if (videoElRef.current) {
      videoElRef.current.srcObject = null;
    }
    setCameraOn(false);
  };

  const startVideoFeed = async (preferredFacing: 'environment' | 'user') => {
    stopVideoFeed();
    try {
      let vStream: MediaStream;
      try {
        vStream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: preferredFacing },
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
        });
      } catch {
        vStream = await navigator.mediaDevices.getUserMedia({ video: true });
      }
      videoStreamRef.current = vStream;
      setCameraOn(true);
      setFacingMode(preferredFacing);

      // Attach stream once video element mounts and send 1 FPS JPEG frames to Gemini Live
      window.setTimeout(() => {
        if (videoElRef.current && videoStreamRef.current) {
          videoElRef.current.srcObject = videoStreamRef.current;
          void videoElRef.current.play().catch(() => undefined);
        }
      }, 60);

      const canvas = document.createElement('canvas');
      videoTimerRef.current = window.setInterval(() => {
        const video = videoElRef.current;
        const ws = wsRef.current;
        if (!video || !ws || ws.readyState !== WebSocket.OPEN) return;
        if (video.readyState < 2 || video.videoWidth === 0) return;

        const maxW = 640;
        const scale = Math.min(1, maxW / video.videoWidth);
        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);
        const c2d = canvas.getContext('2d');
        if (!c2d) return;
        c2d.drawImage(video, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.7);
        const base64 = dataUrl.split(',')[1];
        if (base64) {
          ws.send(JSON.stringify({ video: base64 }));
        }
      }, 1000);
    } catch {
      setError(
        uiLang === 'ar'
          ? 'تعذّر فتح الكاميرا — يرجى السماح بإذن الكاميرا لتشغيل مكالمة الفيديو.'
          : 'Camera permission was denied or unavailable.'
      );
      stopVideoFeed();
    }
  };

  // Keep video preview attached if React re-renders the <video> node
  useEffect(() => {
    if (cameraOn && videoElRef.current && videoStreamRef.current && videoElRef.current.srcObject !== videoStreamRef.current) {
      videoElRef.current.srcObject = videoStreamRef.current;
      void videoElRef.current.play().catch(() => undefined);
    }
  }, [cameraOn, callStatus]);

  const stopCall = () => {
    stopVideoFeed();
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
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
    if (speakTimeoutRef.current) {
      window.clearTimeout(speakTimeoutRef.current);
      speakTimeoutRef.current = null;
    }
    setCallStatus('idle');
    setMuted(false);
    setIsSpeaking(false);
    setLiveUserText('');
    setLiveModelText('');
    userBufRef.current = '';
    modelBufRef.current = '';
  };

  useEffect(() => {
    return () => stopCall();
  }, []);

  // Call duration timer
  useEffect(() => {
    if (callStatus !== 'active') {
      setElapsedSec(0);
      return;
    }
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [callStatus]);

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60)
      .toString()
      .padStart(2, '0');
    const s = (sec % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  const startCall = async (withVideo: boolean) => {
    if (!canConsumeAction()) {
      setError(COPY[uiLang].usageLimitReached);
      return;
    }

    stopCall();
    setError(null);
    setSavedCall(false);
    setCallStatus('connecting');

    // Verified Gemini 4 Live preset voices: Charon (calm male) & Zephyr (calm female)
    const selectedVoice = voiceGender === 'male' ? 'Charon' : 'Zephyr';

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const player = new Pcm24kPlayer();
      playerRef.current = player;

      if (withVideo) {
        await startVideoFeed('environment');
      }

      const wsUrl = getWsUrl(
        `/ws/live-assistant?persona=tarjuman&voice=${encodeURIComponent(selectedVoice)}&callLang=${encodeURIComponent(callLang)}&uiLang=${encodeURIComponent(uiLang)}&video=${withVideo ? '1' : '0'}`
      );
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        onActionConsumed();
        const ctx = new AudioContext({ sampleRate: 16000 });
        ctxRef.current = ctx;
        const src = ctx.createMediaStreamSource(stream);
        const proc = ctx.createScriptProcessor(2048, 1, 1);
        src.connect(proc);
        proc.connect(ctx.destination);

        proc.onaudioprocess = (e) => {
          if (ws.readyState === WebSocket.OPEN && !mutedRef.current) {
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
          active?: boolean;
          message?: string;
        };

        if (msg.type === 'ready') {
          setCallStatus('active');
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'greet' }));
          }
        } else if (msg.type === 'thinking') {
          if (msg.active) setIsSpeaking(true);
        } else if (msg.type === 'inputTranscript' && msg.text) {
          userBufRef.current += msg.text;
          setLiveUserText(userBufRef.current);
        } else if (msg.type === 'outputTranscript' && msg.text) {
          modelBufRef.current += msg.text;
          setLiveModelText(modelBufRef.current);
        } else if (msg.type === 'audio' && msg.data) {
          player.enqueueBase64(msg.data);
          setIsSpeaking(true);
          if (speakTimeoutRef.current) window.clearTimeout(speakTimeoutRef.current);
          speakTimeoutRef.current = window.setTimeout(() => setIsSpeaking(false), 900);
        } else if (msg.type === 'interrupted') {
          player.interrupt();
          setIsSpeaking(false);
        } else if (msg.type === 'turnComplete') {
          const u = userBufRef.current.trim();
          const m = modelBufRef.current.trim();
          const next: CallTurn[] = [];
          if (u) next.push({ id: `cu_${Date.now()}`, speaker: 'user', text: u });
          if (m) next.push({ id: `cm_${Date.now() + 1}`, speaker: 'tarjuman', text: m });
          if (next.length) {
            setTurns((prev) => [...prev, ...next]);
          }
          userBufRef.current = '';
          modelBufRef.current = '';
          setLiveUserText('');
          setLiveModelText('');
        } else if (msg.type === 'error') {
          setError(msg.message || 'Voice call error.');
          stopCall();
        }
      };

      ws.onerror = () => {
        setError('Could not connect call. Please try again.');
        stopCall();
      };

      ws.onclose = () => {
        stopVideoFeed();
        setCallStatus('idle');
        setIsSpeaking(false);
      };
    } catch {
      setError('Microphone permission is required for a voice or video call with Tarjuman.');
      stopCall();
    }
  };

  const handleToggleCamera = () => {
    if (cameraOn) {
      stopVideoFeed();
    } else {
      void startVideoFeed(facingMode);
    }
  };

  const handleFlipCamera = () => {
    const nextFacing = facingMode === 'environment' ? 'user' : 'environment';
    void startVideoFeed(nextFacing);
  };

  const handleSaveTranscript = async () => {
    if (!turns.length) return;
    const now = Date.now();
    await onSaveToVault({
      id: `call_${now}`,
      kind: 'conversation',
      title: `${t.personaName} (${turns.length})`,
      sourceLang: callLang === 'multi' ? 'ar' : callLang,
      targetLang: uiLang,
      sourceText: turns
        .filter((tr) => tr.speaker === 'user')
        .map((tr) => tr.text)
        .join('\n'),
      translatedText: turns.map((tr) => `${tr.speaker === 'user' ? t.youLabel : t.tarjumanLabel}: ${tr.text}`).join('\n'),
      createdAt: now,
      expiresAt: now + THIRTY_DAYS_MS,
    });
    setSavedCall(true);
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="text-center space-y-1.5">
        <h1 className="text-2xl sm:text-3xl font-bold text-[#0F1F17] tracking-tight">{t.title}</h1>
        <p className="text-sm sm:text-base text-[#3F594A] max-w-xl mx-auto">{t.subtitle}</p>
      </div>

      {/* Natural Voice + Live AI Video Inspection & Repair Card */}
      <div className="bg-white border border-[#D9E8DF] rounded-3xl p-6 sm:p-8 flex flex-col items-center text-center space-y-6 shadow-xs">
        {/* Live Video Stream Preview when Camera is ON, otherwise Tarjuman AI Avatar */}
        {cameraOn ? (
          <div className="w-full max-w-md space-y-2.5">
            <div className="relative w-full aspect-[4/3] rounded-2xl overflow-hidden border-2 border-green-700 bg-[#0F1F17] shadow-md">
              <video
                ref={videoElRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
              <div className="absolute top-3 start-3 px-3 py-1.5 rounded-xl bg-[#0F1F17]/75 backdrop-blur-xs text-white text-xs font-semibold flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5 text-green-400 shrink-0" />
                <span>{t.videoLiveBadge}</span>
              </div>
              <button
                type="button"
                onClick={handleFlipCamera}
                title={t.flipCameraBtn}
                aria-label={t.flipCameraBtn}
                className="absolute top-3 end-3 min-h-[40px] min-w-[40px] px-2.5 rounded-xl bg-white/90 text-green-900 hover:bg-white flex items-center justify-center gap-1.5 text-xs font-bold shadow-xs"
              >
                <SwitchCamera className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">{t.flipCameraBtn}</span>
              </button>
            </div>
            <p className="text-xs text-[#3F594A]">{t.videoHint}</p>
          </div>
        ) : (
          <div className="relative flex items-center justify-center">
            {callStatus === 'active' && (
              <>
                <span
                  className={`absolute w-40 h-40 rounded-full border-2 border-green-500/40 ${
                    isSpeaking ? 'animate-ping' : 'animate-pulse'
                  }`}
                />
                <span className="absolute w-36 h-36 rounded-full bg-green-100/70" />
              </>
            )}

            <div className="relative z-10 w-28 h-28 sm:w-32 sm:h-32 rounded-full overflow-hidden border-4 border-green-700 bg-[#F0F7F3] flex items-center justify-center shadow-md">
              {!avatarError ? (
                <img
                  src={TARJUMAN_PORTRAIT}
                  alt={t.personaName}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarError(true)}
                  className="w-full h-full object-cover object-top scale-125"
                />
              ) : (
                <UserRound className="w-12 h-12 text-green-700" />
              )}
            </div>
          </div>
        )}

        {/* Persona Name & Live Timer */}
        <div className="space-y-1">
          <h2 className="text-2xl font-bold text-[#0F1F17]">{t.personaName}</h2>
          <p className="text-sm text-green-800 font-medium">{t.personaRole}</p>

          {callStatus === 'active' && (
            <div className="pt-2 space-y-1">
              <p className="text-2xl font-mono-num font-bold text-green-700">{formatTimer(elapsedSec)}</p>
              <p className="text-xs sm:text-sm text-[#3F594A] flex items-center justify-center gap-1.5">
                {muted ? <MicOff className="w-4 h-4 text-rose-600" /> : <Volume2 className="w-4 h-4 text-green-700" />}
                <span>{muted ? t.mutedHint : t.ringingHint}</span>
              </p>
            </div>
          )}

          {callStatus === 'connecting' && (
            <p className="pt-2 text-sm font-semibold text-green-800 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{t.connecting}</span>
            </p>
          )}
        </div>

        {/* Voice Gender & Language Selection (before calling) */}
        {callStatus === 'idle' && (
          <div className="w-full max-w-md space-y-4 text-start pt-2">
            <div className="space-y-2">
              <p className="text-xs font-bold text-[#3F594A] text-center">{t.chooseVoiceLabel}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setVoiceGender('male')}
                  className={`min-h-[64px] p-3.5 rounded-2xl border-2 text-start transition-colors ${
                    voiceGender === 'male'
                      ? 'border-green-700 bg-[#F0F7F3] text-[#0F1F17]'
                      : 'border-[#D9E8DF] bg-white text-[#2A4235] hover:border-green-600'
                  }`}
                >
                  <div className="font-bold text-sm text-green-900">{t.maleVoice}</div>
                  <div className="text-xs text-[#4D6859] mt-0.5">{t.maleVoiceDesc}</div>
                </button>

                <button
                  type="button"
                  onClick={() => setVoiceGender('female')}
                  className={`min-h-[64px] p-3.5 rounded-2xl border-2 text-start transition-colors ${
                    voiceGender === 'female'
                      ? 'border-green-700 bg-[#F0F7F3] text-[#0F1F17]'
                      : 'border-[#D9E8DF] bg-white text-[#2A4235] hover:border-green-600'
                  }`}
                >
                  <div className="font-bold text-sm text-green-900">{t.femaleVoice}</div>
                  <div className="text-xs text-[#4D6859] mt-0.5">{t.femaleVoiceDesc}</div>
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold text-[#3F594A] text-center">{t.chooseLangLabel}</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(
                  [
                    { id: 'multi', label: uiLang === 'ar' ? 'تلقائي' : 'Auto' },
                    { id: 'ar', label: 'العربية' },
                    { id: 'de', label: 'Deutsch' },
                    { id: 'en', label: 'English' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setCallLang(item.id)}
                    className={`min-h-[42px] px-3 py-1.5 rounded-xl border text-xs sm:text-sm font-semibold transition-colors ${
                      callLang === item.id
                        ? 'bg-green-700 border-green-700 text-white'
                        : 'bg-[#F7FAF8] border-[#D9E8DF] text-[#2A4235] hover:border-green-700'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Primary Voice & Video Call Controls */}
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2 w-full">
          {callStatus === 'idle' ? (
            <>
              <button
                type="button"
                onClick={() => void startCall(false)}
                className="min-h-[56px] px-7 py-3.5 rounded-full bg-green-700 text-white hover:bg-green-800 font-bold text-sm sm:text-base flex items-center justify-center gap-2.5 shadow-md transition-colors"
              >
                <Phone className="w-5 h-5 shrink-0" />
                <span>{t.startCallBtn}</span>
              </button>

              <button
                type="button"
                onClick={() => void startCall(true)}
                className="min-h-[56px] px-7 py-3.5 rounded-full bg-white border-2 border-green-700 text-green-800 hover:bg-[#F0F7F3] font-bold text-sm sm:text-base flex items-center justify-center gap-2.5 shadow-xs transition-colors"
              >
                <Video className="w-5 h-5 shrink-0" />
                <span>{t.startVideoCallBtn}</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleToggleCamera}
                className={`min-h-[54px] px-5 py-3 rounded-full border font-semibold text-sm flex items-center gap-2 transition-colors ${
                  cameraOn
                    ? 'bg-green-700 border-green-700 text-white hover:bg-green-800'
                    : 'bg-[#F0F7F3] border-[#C6DFD0] text-green-900 hover:bg-green-100'
                }`}
              >
                {cameraOn ? <VideoOff className="w-5 h-5 shrink-0" /> : <Video className="w-5 h-5 shrink-0" />}
                <span>{cameraOn ? t.cameraOffBtn : t.cameraOnBtn}</span>
              </button>

              <button
                type="button"
                onClick={() => setMuted((prev) => !prev)}
                className={`min-h-[54px] px-5 py-3 rounded-full border font-semibold text-sm flex items-center gap-2 transition-colors ${
                  muted
                    ? 'bg-amber-50 border-amber-300 text-amber-900'
                    : 'bg-[#F0F7F3] border-[#C6DFD0] text-green-900 hover:bg-green-100'
                }`}
              >
                {muted ? <MicOff className="w-5 h-5 shrink-0" /> : <Mic className="w-5 h-5 shrink-0" />}
                <span>{muted ? t.unmuteBtn : t.muteBtn}</span>
              </button>

              <button
                type="button"
                onClick={stopCall}
                className="min-h-[54px] px-7 py-3 rounded-full bg-rose-600 text-white hover:bg-rose-700 font-bold text-sm sm:text-base flex items-center gap-2 shadow-md transition-colors"
              >
                <PhoneOff className="w-5 h-5 shrink-0" />
                <span>{t.endCallBtn}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-sm flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 text-rose-700" />
          <span>{error}</span>
        </div>
      )}

      {/* Live Call Transcript Card */}
      <div className="bg-white border border-[#D9E8DF] rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#E6F0EA]">
          <h3 className="text-sm sm:text-base font-bold text-[#0F1F17]">{t.liveTranscriptTitle}</h3>
          {turns.length > 0 && (
            <button
              type="button"
              disabled={savedCall}
              onClick={handleSaveTranscript}
              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#D9E8DF] text-xs sm:text-sm font-semibold text-[#2A4235] hover:border-green-700 flex items-center gap-1.5"
            >
              {savedCall ? <BookmarkCheck className="w-4 h-4 text-green-700" /> : <BookmarkPlus className="w-4 h-4" />}
              <span>{savedCall ? t.savedCall : t.saveCallBtn}</span>
            </button>
          )}
        </div>

        {turns.length === 0 && !liveUserText && !liveModelText ? (
          <div className="space-y-3 py-2">
            <p className="text-sm text-[#4D6859] text-center">{t.transcriptEmpty}</p>
            <div className="grid grid-cols-1 gap-2 pt-2">
              {t.tips.map((tip, idx) => (
                <div key={idx} className="p-3 rounded-xl bg-[#F7FAF8] border border-[#E6F0EA] text-xs sm:text-sm text-[#2A4235]">
                  {tip}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-3 max-h-[340px] overflow-y-auto">
            {turns.map((turn) => (
              <div
                key={turn.id}
                className={`p-3.5 rounded-xl border text-sm sm:text-base leading-relaxed ${
                  turn.speaker === 'user'
                    ? 'bg-[#F0F7F3] border-[#C6DFD0] text-[#0F1F17]'
                    : 'bg-[#F7FAF8] border-[#E6F0EA] text-[#0F1F17]'
                }`}
              >
                <p className="text-xs font-bold text-green-800 mb-1">
                  {turn.speaker === 'user' ? t.youLabel : t.tarjumanLabel}
                </p>
                <p>{turn.text}</p>
              </div>
            ))}

            {liveUserText && (
              <div className="p-3.5 rounded-xl border border-green-300 bg-green-50/70 text-sm text-green-900">
                <p className="text-xs font-bold mb-0.5">{t.youLabel}</p>
                <p>{liveUserText}</p>
              </div>
            )}

            {liveModelText && (
              <div className="p-3.5 rounded-xl border border-[#C6DFD0] bg-[#F7FAF8] text-sm text-[#0F1F17]">
                <p className="text-xs font-bold text-green-800 mb-0.5">{t.tarjumanLabel}</p>
                <p>{liveModelText}</p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
