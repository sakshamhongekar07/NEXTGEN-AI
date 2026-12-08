import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  Film,
  Image as ImageIcon,
  Loader2,
  Mic,
  MicOff,
  Music,
  Pause,
  PenTool,
  PhoneCall,
  PhoneOff,
  Play,
  RefreshCw,
  Send,
  Settings,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from 'lucide-react';
import { NextgenEnergyOrb } from '../components/common/NextgenEnergyOrb.tsx';
import {
  InlineBanner,
  PageContainer,
  SegmentedTabs,
} from '../components/common/WorkspaceUI.tsx';
import { useApp } from '../contexts/AppContext.tsx';
import { useConnectivity } from '../contexts/ConnectivityContext.tsx';
import {
  fileToBase64,
  generateStudioImage,
  generateStudioMusic,
  generateStudioVideo,
  getVolatileSessionToken,
  runSingleChatTurn,
  transcribeAudioBlob,
} from '../services/apiClient.ts';
import { estimateTokenCount, recordRequestTelemetry } from '../services/telemetryService.ts';
import type { GroundingSource, ProviderId } from '../shared/chatTypes.ts';
import {
  buildCreativeStudioPrompt,
  classifyConnectivityError,
  type CreativeMode,
  type CreativeTone,
} from '../utils/networkLogic.ts';

type StudioTab = 'creative' | 'voice' | 'image' | 'music' | 'video' | 'transcribe' | 'live';

interface TranscriptTurn {
  id: string;
  speaker: 'You' | 'Gemini Live';
  text: string;
}

interface BrowserSpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  abort?: () => void;
  onstart: (() => void) | null;
  onresult:
    | ((ev: {
        resultIndex: number;
        results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
      }) => void)
    | null;
  onerror: ((ev: { error: string; message?: string }) => void) | null;
  onend: (() => void) | null;
}

const LIVE_VOICES = ['Zephyr', 'Puck', 'Charon', 'Kore', 'Fenrir'] as const;

const CREATIVE_MODES: Array<{ id: CreativeMode; label: string; hint: string; placeholder: string }> = [
  {
    id: 'story',
    label: 'Story',
    hint: 'Original narrative fiction with vivid scenes',
    placeholder: 'e.g., A lone lighthouse keeper receives Morse code from an extinct ship...',
  },
  {
    id: 'poem',
    label: 'Poem',
    hint: 'Evocative verse with rhythm and imagery',
    placeholder: 'e.g., Write a poem about midnight rain over an empty train station...',
  },
  {
    id: 'script',
    label: 'Script',
    hint: 'Dialogue, scenes, and camera or stage cues',
    placeholder: 'e.g., Two rival architects trapped in an elevator pitch their dream city...',
  },
  {
    id: 'ideas',
    label: 'Ideas & Brainstorm',
    hint: '6–8 distinctive concepts and creative angles',
    placeholder: 'e.g., Brainstorm memorable launch ideas for an indie cozy sci-fi game...',
  },
  {
    id: 'rewrite',
    label: 'Rewrite',
    hint: 'Polish flow, clarity, and impact',
    placeholder: 'Paste your draft text here to elevate its phrasing and structure...',
  },
  {
    id: 'tone',
    label: 'Tone Adjust',
    hint: 'Adapt any text to your selected tone',
    placeholder: 'Paste any message or paragraph you want shifted into the chosen tone...',
  },
  {
    id: 'prompts',
    label: 'Creative Prompts',
    hint: 'Generate inspiring writing or visual starters',
    placeholder: 'e.g., Give me 6 surprising near-future mystery story prompts...',
  },
];

const CREATIVE_TONES: CreativeTone[] = [
  'Engaging',
  'Dramatic',
  'Poetic',
  'Concise',
  'Playful',
  'Professional',
  'Cinematic',
];

const CREATIVE_STARTERS: Record<CreativeMode, string[]> = {
  story: [
    'A clockmaker discovers a pocket watch that ticks backwards toward a forgotten summer.',
    'Two astronauts hear a familiar street melody over an unallocated radio frequency.',
  ],
  poem: [
    'Midnight rain over neon rooftops and quiet footsteps home.',
    'Autumn wind carrying letters never mailed across a harbor.',
  ],
  script: [
    'A late-night radio host gets a call from someone claiming to broadcast from 1999.',
    'An AI lab researcher negotiates with a stubborn espresso machine before a demo.',
  ],
  ideas: [
    'Creative community weekend challenges for photographers and illustrators.',
    'Interactive onboarding moments for an indie productivity workspace.',
  ],
  rewrite: [
    'We built a new tool that helps teams write faster and organize ideas in one place without switching tabs.',
  ],
  tone: [
    'Hi everyone, our release is delayed until Friday while we finish testing a few edge cases.',
  ],
  prompts: [
    'Generate creative writing prompts set in a floating botanical archive.',
  ],
};

const SPEECH_LANGUAGES = [
  { code: 'en-US', label: 'English (US)' },
  { code: 'en-GB', label: 'English (UK)' },
  { code: 'es-ES', label: 'Spanish' },
  { code: 'fr-FR', label: 'French' },
  { code: 'de-DE', label: 'German' },
  { code: 'hi-IN', label: 'Hindi' },
  { code: 'ja-JP', label: 'Japanese' },
];

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToUint8Array(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function downsampleTo16kInt16(float32: Float32Array, inputRate: number): ArrayBuffer {
  const targetRate = 16000;
  const ratio = inputRate / targetRate;
  const outLength = Math.max(1, Math.floor(float32.length / ratio));
  const out = new Int16Array(outLength);
  for (let i = 0; i < outLength; i += 1) {
    const idx = Math.min(float32.length - 1, Math.floor(i * ratio));
    const sample = Math.max(-1, Math.min(1, float32[idx]));
    out[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
  }
  return out.buffer;
}

function mapSpeechRecognitionError(code: string): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone permission was denied or blocked by your browser. Allow microphone access in browser settings and try again.';
    case 'audio-capture':
      return 'No working microphone was detected. Connect a microphone or check device input settings.';
    case 'no-speech':
      return 'No speech was detected before timing out. Speak clearly near your microphone and try again.';
    case 'network':
      return 'Speech recognition could not reach your browser speech service. Check your connection or try Audio Transcribe file upload.';
    case 'aborted':
      return 'Voice listening was stopped.';
    default:
      return `Speech recognition stopped (${code || 'unknown error'}).`;
  }
}

export function StudioPage() {
  const {
    models,
    providers,
    selectedProvider,
    selectedModelId,
    sendChatTurn,
    setSection,
    setModelPickerOpen,
    openInCanvas,
    addToast,
  } = useApp();
  const { isOffline, isChecking: checkingConnection, retryConnection, reportRequestFailure } =
    useConnectivity();

  const [tab, setTab] = useState<StudioTab>('creative');

  // Resolve a connected AI model automatically when active model's provider isn't ready
  const readyProviders = useMemo(() => providers.filter((p) => p.available), [providers]);
  const hasConnectedProvider = readyProviders.length > 0;

  const activeCreativeModel = useMemo(() => {
    const exact = models.find(
      (m) =>
        m.provider === selectedProvider &&
        m.id === selectedModelId &&
        m.availability === 'ready' &&
        providers.some((p) => p.id === m.provider && p.available)
    );
    if (exact) return exact;

    const freeReady = models.find(
      (m) =>
        m.availability === 'ready' &&
        !m.requiresPaidTier &&
        providers.some((p) => p.id === m.provider && p.available)
    );
    if (freeReady) return freeReady;

    return (
      models.find(
        (m) =>
          m.availability === 'ready' &&
          providers.some((p) => p.id === m.provider && p.available)
      ) ||
      models.find((m) => providers.some((p) => p.id === m.provider && p.available)) ||
      null
    );
  }, [models, providers, selectedProvider, selectedModelId]);

  // --- Creative Studio State ---
  const [creativeMode, setCreativeMode] = useState<CreativeMode>('story');
  const [creativeTone, setCreativeTone] = useState<CreativeTone>('Engaging');
  const [creativeLength, setCreativeLength] = useState<'Short' | 'Medium' | 'Detailed'>('Medium');
  const [creativeInput, setCreativeInput] = useState('');
  const [creativeOutput, setCreativeOutput] = useState('');
  const [creativeModelUsed, setCreativeModelUsed] = useState<string>('');
  const [creativeLoading, setCreativeLoading] = useState(false);
  const [creativeError, setCreativeError] = useState<string | null>(null);
  const [creativeSuccessAt, setCreativeSuccessAt] = useState<string | null>(null);
  const [creativeCopied, setCreativeCopied] = useState(false);

  // --- Voice Studio (Free Browser Speech Input & Output) State ---
  const speechRecCtor = useMemo(() => {
    if (typeof window === 'undefined') return null;
    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    return win.SpeechRecognition || win.webkitSpeechRecognition || null;
  }, []);
  const speechInputSupported = Boolean(speechRecCtor);
  const speechOutputSupported =
    typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';

  const [micPermission, setMicPermission] = useState<'granted' | 'prompt' | 'denied' | 'unknown'>('unknown');
  const [voiceInputState, setVoiceInputState] = useState<'idle' | 'listening' | 'stopped' | 'error'>('idle');
  const [voiceInputLang, setVoiceInputLang] = useState('en-US');
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [voiceInterim, setVoiceInterim] = useState('');
  const [voiceInputError, setVoiceInputError] = useState<string | null>(null);
  const [voiceCopied, setVoiceCopied] = useState(false);
  const [handsFreeVoice, setHandsFreeVoice] = useState(false);
  const voiceRecRef = useRef<BrowserSpeechRecognition | null>(null);
  const voiceBaseTextRef = useRef('');
  const handsFreeVoiceRef = useRef(false);
  handsFreeVoiceRef.current = handsFreeVoice;
  const voiceAutoRestartTimerRef = useRef<number | null>(null);
  const startVoiceListeningRef = useRef<(() => Promise<void>) | null>(null);

  const [ttsState, setTtsState] = useState<'stopped' | 'speaking' | 'paused'>('stopped');
  const [ttsText, setTtsText] = useState(
    'Welcome to NEXTGEN Voice Studio. Type or paste any text here and click Speak to listen.'
  );
  const [ttsVoices, setTtsVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [ttsSelectedVoiceURI, setTtsSelectedVoiceURI] = useState('');
  const [ttsRate, setTtsRate] = useState(1);
  const [ttsPitch, setTtsPitch] = useState(1);
  const [ttsError, setTtsError] = useState<string | null>(null);

  // --- Image Lab State ---
  const [imgPrompt, setImgPrompt] = useState('');
  const [imgAspect, setImgAspect] = useState<'1:1' | '16:9' | '9:16' | '4:3' | '3:4'>('1:1');
  const [imgSize, setImgSize] = useState<'1K' | '2K' | '4K'>('1K');
  const [imgSearchGround, setImgSearchGround] = useState(false);
  const [imgRef, setImgRef] = useState<{
    name: string;
    mimeType: string;
    base64Data: string;
    preview: string;
  } | null>(null);
  const [imgLoading, setImgLoading] = useState(false);
  const [imgError, setImgError] = useState<string | null>(null);
  const [imgOutputs, setImgOutputs] = useState<Array<{ mimeType: string; dataUrl: string }>>([]);
  const [imgNote, setImgNote] = useState('');
  const [imgSources, setImgSources] = useState<GroundingSource[]>([]);

  // --- Music Lab State ---
  const [musicPrompt, setMusicPrompt] = useState('');
  const [musicModel, setMusicModel] = useState<'lyria-3-clip-preview' | 'lyria-3-pro-preview'>(
    'lyria-3-clip-preview'
  );
  const [musicRef, setMusicRef] = useState<{
    name: string;
    mimeType: string;
    base64Data: string;
    preview: string;
  } | null>(null);
  const [musicLoading, setMusicLoading] = useState(false);
  const [musicError, setMusicError] = useState<string | null>(null);
  const [musicResult, setMusicResult] = useState<{
    audioDataUrl: string;
    lyrics: string;
    modelId: string;
  } | null>(null);

  // --- Video Studio State ---
  const [videoPrompt, setVideoPrompt] = useState('');
  const [videoAspect, setVideoAspect] = useState<'16:9' | '9:16'>('16:9');
  const [videoRef, setVideoRef] = useState<{
    name: string;
    mimeType: string;
    base64Data: string;
    preview: string;
  } | null>(null);
  const [videoLoading, setVideoLoading] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [videoResult, setVideoResult] = useState<{ videoDataUrl: string; modelId: string } | null>(null);

  // --- Audio Transcribe State ---
  const [transPrompt, setTransPrompt] = useState('');
  const [transRecording, setTransRecording] = useState(false);
  const [transSeconds, setTransSeconds] = useState(0);
  const [transLoading, setTransLoading] = useState(false);
  const [transError, setTransError] = useState<string | null>(null);
  const [transResult, setTransResult] = useState('');
  const [transCopied, setTransCopied] = useState(false);
  const [transModelUsed, setTransModelUsed] = useState<string>('gemini-3.5-transcribe');
  const transRecorderRef = useRef<MediaRecorder | null>(null);
  const transChunksRef = useRef<BlobPart[]>([]);
  const transTimerRef = useRef<number | null>(null);

  // --- Live Voice State ---
  const [liveVoice, setLiveVoice] = useState<(typeof LIVE_VOICES)[number]>('Zephyr');
  const [liveStatus, setLiveStatus] = useState<'idle' | 'connecting' | 'connected' | 'error'>('idle');
  const [liveError, setLiveError] = useState<string | null>(null);
  const [liveTurns, setLiveTurns] = useState<TranscriptTurn[]>([]);
  const [liveTextInput, setLiveTextInput] = useState('');
  const [liveMicMuted, setLiveMicMuted] = useState(false);
  const liveMicMutedRef = useRef(false);
  const liveWsRef = useRef<WebSocket | null>(null);
  const liveAudioCtxRef = useRef<AudioContext | null>(null);
  const livePlayCtxRef = useRef<AudioContext | null>(null);
  const liveStreamRef = useRef<MediaStream | null>(null);
  const liveNextPlayTimeRef = useRef(0);
  const liveActiveSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const liveErrorRef = useRef<string | null>(null);
  const liveReadyRef = useRef(false);

  useEffect(() => {
    liveMicMutedRef.current = liveMicMuted;
  }, [liveMicMuted]);

  // Query microphone permission status safely
  useEffect(() => {
    let statusObj: PermissionStatus | null = null;
    if (typeof navigator === 'undefined' || !navigator.permissions?.query) return;
    navigator.permissions
      .query({ name: 'microphone' as PermissionName })
      .then((res) => {
        statusObj = res;
        if (res.state === 'granted' || res.state === 'prompt' || res.state === 'denied') {
          setMicPermission(res.state);
        }
        res.onchange = () => {
          if (res.state === 'granted' || res.state === 'prompt' || res.state === 'denied') {
            setMicPermission(res.state);
          }
        };
      })
      .catch(() => {
        // Firefox / Safari may throw for 'microphone' permission query — safely ignore
      });

    return () => {
      if (statusObj) statusObj.onchange = null;
    };
  }, []);

  // Load browser SpeechSynthesis voices
  useEffect(() => {
    if (!speechOutputSupported) return;
    const syncVoices = () => {
      const available = window.speechSynthesis.getVoices();
      setTtsVoices(available);
      setTtsSelectedVoiceURI((prev) => {
        if (prev && available.some((v) => v.voiceURI === prev)) return prev;
        const preferred =
          available.find((v) => v.default) ||
          available.find((v) => v.lang.startsWith('en')) ||
          available[0];
        return preferred?.voiceURI || '';
      });
    };
    syncVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', syncVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', syncVoices);
    };
  }, [speechOutputSupported]);

  const stopLiveSession = useCallback((preserveError = false) => {
    try {
      liveWsRef.current?.close();
    } catch {
      // ignore
    }
    liveWsRef.current = null;
    liveStreamRef.current?.getTracks().forEach((t) => t.stop());
    liveStreamRef.current = null;
    void liveAudioCtxRef.current?.close().catch(() => {});
    liveAudioCtxRef.current = null;
    for (const src of liveActiveSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // ignore
      }
    }
    liveActiveSourcesRef.current = [];
    void livePlayCtxRef.current?.close().catch(() => {});
    livePlayCtxRef.current = null;
    liveNextPlayTimeRef.current = 0;
    setLiveStatus(preserveError && liveErrorRef.current ? 'error' : 'idle');
  }, []);

  useEffect(() => {
    return () => {
      stopLiveSession();
      if (transTimerRef.current) clearInterval(transTimerRef.current);
      if (voiceAutoRestartTimerRef.current !== null) {
        window.clearTimeout(voiceAutoRestartTimerRef.current);
        voiceAutoRestartTimerRef.current = null;
      }
      try {
        voiceRecRef.current?.stop();
      } catch {
        // ignore
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [stopLiveSession]);

  // --- Shared Voice Output (TTS) helpers ---
  const stopSpeaking = useCallback(() => {
    if (voiceAutoRestartTimerRef.current !== null) {
      window.clearTimeout(voiceAutoRestartTimerRef.current);
      voiceAutoRestartTimerRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setTtsState('stopped');
  }, []);

  const speakText = useCallback(
    (textToSpeak: string) => {
      if (voiceAutoRestartTimerRef.current !== null) {
        window.clearTimeout(voiceAutoRestartTimerRef.current);
        voiceAutoRestartTimerRef.current = null;
      }
      const cleaned = textToSpeak.replace(/[`*_#>]/g, ' ').replace(/\s+/g, ' ').trim();
      if (!speechOutputSupported) {
        setTtsError('Browser voice output (SpeechSynthesis) is not supported in this browser.');
        return;
      }
      if (!cleaned) {
        setTtsError('Enter or generate some text first before playing voice output.');
        return;
      }
      setTtsError(null);
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(cleaned);
        const chosenVoice = ttsVoices.find((v) => v.voiceURI === ttsSelectedVoiceURI);
        if (chosenVoice) utter.voice = chosenVoice;
        utter.rate = ttsRate;
        utter.pitch = ttsPitch;
        utter.onstart = () => setTtsState('speaking');
        utter.onpause = () => setTtsState('paused');
        utter.onresume = () => setTtsState('speaking');
        utter.onend = () => {
          setTtsState('stopped');
          if (handsFreeVoiceRef.current && !voiceRecRef.current) {
            voiceAutoRestartTimerRef.current = window.setTimeout(() => {
              voiceAutoRestartTimerRef.current = null;
              if (handsFreeVoiceRef.current && !voiceRecRef.current) {
                void startVoiceListeningRef.current?.();
              }
            }, 320);
          }
        };
        utter.onerror = (ev) => {
          setTtsState('stopped');
          if (ev.error !== 'interrupted' && ev.error !== 'canceled') {
            setTtsError(
              ev.error === 'synthesis-failed' || ev.error === 'synthesis-unavailable'
                ? 'Voice playback unavailable: this browser or device has no speech synthesis voice installed.'
                : `Voice output failed (${ev.error || 'playback error'}).`
            );
          }
        };
        setTtsState('speaking');
        window.speechSynthesis.speak(utter);
      } catch (err) {
        setTtsState('stopped');
        setTtsError(err instanceof Error ? err.message : 'Unable to start voice playback.');
      }
    },
    [speechOutputSupported, ttsVoices, ttsSelectedVoiceURI, ttsRate, ttsPitch]
  );

  const togglePauseSpeech = () => {
    if (!speechOutputSupported) return;
    if (ttsState === 'speaking') {
      window.speechSynthesis.pause();
      setTtsState('paused');
    } else if (ttsState === 'paused') {
      window.speechSynthesis.resume();
      setTtsState('speaking');
    }
  };

  // --- Creative Studio Handler ---
  const handleCreativeGenerate = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!creativeInput.trim() || creativeLoading) return;

    if (isOffline) {
      setCreativeError(
        'Connect to the internet to generate AI creative content. Existing drafts in the output box remain editable offline.'
      );
      return;
    }

    if (!activeCreativeModel) {
      setCreativeError(
        'No AI provider is connected right now. Open Settings to connect a Gemini or OpenRouter API key.'
      );
      return;
    }

    setCreativeLoading(true);
    setCreativeError(null);
    setCreativeSuccessAt(null);
    const startMs = Date.now();
    const { systemPrompt, userPrompt } = buildCreativeStudioPrompt({
      mode: creativeMode,
      tone: creativeTone,
      length: creativeLength,
      input: creativeInput,
    });

    try {
      const res = await runSingleChatTurn({
        provider: activeCreativeModel.provider as ProviderId,
        modelId: activeCreativeModel.id,
        prompt: userPrompt,
        systemPrompt,
      });

      if (!res.text.trim()) {
        throw new Error('The AI model returned an empty response. Try adjusting your prompt.');
      }

      const usedModel = res.resolvedModelId || activeCreativeModel.id;
      setCreativeOutput(res.text);
      setCreativeModelUsed(usedModel);
      setCreativeSuccessAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));

      const promptTokens = estimateTokenCount(`${systemPrompt}\n${userPrompt}`);
      const completionTokens = estimateTokenCount(res.text);
      recordRequestTelemetry({
        conversationId: `studio-creative-${creativeMode}`,
        conversationTitle: `Creative Studio (${creativeMode})`,
        provider: activeCreativeModel.provider,
        modelId: usedModel,
        promptTokens,
        completionTokens,
        totalTokens: promptTokens + completionTokens,
        durationMs: Math.max(120, Date.now() - startMs),
        status: 'success',
      });
    } catch (err) {
      const classified = classifyConnectivityError(err);
      if (classified.isConnectivityIssue) {
        reportRequestFailure(err);
      }
      setCreativeError(classified.message);
    } finally {
      setCreativeLoading(false);
    }
  };

  // --- Voice Studio (Web Speech Recognition) Handlers ---
  const stopVoiceListening = () => {
    if (voiceAutoRestartTimerRef.current !== null) {
      window.clearTimeout(voiceAutoRestartTimerRef.current);
      voiceAutoRestartTimerRef.current = null;
    }
    try {
      voiceRecRef.current?.stop();
    } catch {
      // ignore
    }
    voiceRecRef.current = null;
    setVoiceInterim('');
    setVoiceInputState('stopped');
  };

  const startVoiceListening = async () => {
    setVoiceInputError(null);
    if (!speechRecCtor) {
      setVoiceInputState('error');
      setVoiceInputError(
        'Live Speech-to-Text (Web Speech API) is not supported in this browser. Try Chrome/Edge or use Audio Transcribe with file upload.'
      );
      return;
    }

    try {
      // Trigger permission check cleanly if getUserMedia is available so denied mic shows an honest error
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((t) => t.stop());
        setMicPermission('granted');
      }
    } catch (err) {
      const domName = err instanceof DOMException ? err.name : '';
      if (domName === 'NotAllowedError' || domName === 'PermissionDeniedError') {
        setMicPermission('denied');
        setVoiceInputState('error');
        setVoiceInputError(mapSpeechRecognitionError('not-allowed'));
        return;
      }
      if (domName === 'NotFoundError' || domName === 'DevicesNotFoundError') {
        setVoiceInputState('error');
        setVoiceInputError(mapSpeechRecognitionError('audio-capture'));
        return;
      }
    }

    try {
      const rec = new speechRecCtor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = voiceInputLang;
      voiceBaseTextRef.current = voiceTranscript.trim();

      rec.onstart = () => {
        setVoiceInputState('listening');
      };

      rec.onresult = (event) => {
        let finalized = '';
        let interim = '';
        for (let i = 0; i < event.results.length; i += 1) {
          const piece = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) {
            finalized += `${piece} `;
          } else {
            interim += piece;
          }
        }
        const combinedFinal = [voiceBaseTextRef.current, finalized.trim()]
          .filter(Boolean)
          .join(' ')
          .trim();
        setVoiceTranscript(combinedFinal);
        setVoiceInterim(interim.trim());
      };

      rec.onerror = (ev) => {
        const msg = mapSpeechRecognitionError(ev.error);
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          setMicPermission('denied');
        }
        setVoiceInputError(msg);
        setVoiceInputState('error');
        setVoiceInterim('');
        voiceRecRef.current = null;
      };

      rec.onend = () => {
        voiceRecRef.current = null;
        setVoiceInterim('');
        setVoiceInputState((prev) => (prev === 'error' ? 'error' : 'stopped'));
      };

      voiceRecRef.current = rec;
      rec.start();
      setVoiceInputState('listening');
    } catch (err) {
      setVoiceInputState('error');
      setVoiceInputError(
        err instanceof Error ? err.message : 'Unable to initialize speech recognition.'
      );
    }
  };
  startVoiceListeningRef.current = startVoiceListening;

  // --- Shared Reference Image Picker ---
  const pickImageRef = async (
    file: File | undefined,
    setter: React.Dispatch<
      React.SetStateAction<{
        name: string;
        mimeType: string;
        base64Data: string;
        preview: string;
      } | null>
    >
  ) => {
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
      addToast('error', 'Please choose a PNG, JPG, or WebP image.');
      return;
    }
    const base64Data = await fileToBase64(file);
    setter({
      name: file.name,
      mimeType: file.type,
      base64Data,
      preview: `data:${file.type};base64,${base64Data}`,
    });
  };

  // --- Image Lab Handler ---
  const handleGenerateImage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!imgPrompt.trim() || imgLoading) return;
    if (isOffline) {
      setImgError('Connect to the internet to generate or edit images.');
      return;
    }
    setImgLoading(true);
    setImgError(null);
    try {
      const useNanoBanana = imgSize !== '1K' || imgSearchGround;
      const res = await generateStudioImage({
        prompt: imgPrompt.trim(),
        modelId: useNanoBanana ? 'gemini-nano-banana-2.1' : 'gemini-3.1-flash-lite-image',
        aspectRatio: imgAspect,
        imageSize: imgSize,
        useSearchGrounding: imgSearchGround,
        referenceImage: imgRef
          ? { mimeType: imgRef.mimeType, base64Data: imgRef.base64Data }
          : undefined,
      });
      setImgOutputs(res.images);
      setImgNote(res.text);
      setImgSources(res.groundingSources ?? []);
    } catch (err) {
      const classified = classifyConnectivityError(err);
      if (classified.isConnectivityIssue) reportRequestFailure(err);
      setImgError(classified.message);
    } finally {
      setImgLoading(false);
    }
  };

  // --- Music Lab Handler ---
  const handleGenerateMusic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!musicPrompt.trim() || musicLoading) return;
    if (isOffline) {
      setMusicError('Connect to the internet to compose music with Lyria.');
      return;
    }
    setMusicLoading(true);
    setMusicError(null);
    try {
      const res = await generateStudioMusic({
        prompt: musicPrompt.trim(),
        modelId: musicModel,
        referenceImage: musicRef
          ? { mimeType: musicRef.mimeType, base64Data: musicRef.base64Data }
          : undefined,
      });
      setMusicResult({
        audioDataUrl: res.audioDataUrl,
        lyrics: res.lyrics,
        modelId: res.modelId,
      });
    } catch (err) {
      const classified = classifyConnectivityError(err);
      if (classified.isConnectivityIssue) reportRequestFailure(err);
      setMusicError(classified.message);
    } finally {
      setMusicLoading(false);
    }
  };

  // --- Video Lab Handler ---
  const handleGenerateVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!videoPrompt.trim() || videoLoading) return;
    if (isOffline) {
      setVideoError('Connect to the internet to generate or animate video.');
      return;
    }
    setVideoLoading(true);
    setVideoError(null);
    try {
      const res = await generateStudioVideo({
        prompt: videoPrompt.trim(),
        aspectRatio: videoAspect,
        referenceImage: videoRef
          ? { mimeType: videoRef.mimeType, base64Data: videoRef.base64Data }
          : undefined,
      });
      setVideoResult({ videoDataUrl: res.videoDataUrl, modelId: res.modelId });
    } catch (err) {
      const classified = classifyConnectivityError(err);
      if (classified.isConnectivityIssue) reportRequestFailure(err);
      setVideoError(classified.message);
    } finally {
      setVideoLoading(false);
    }
  };

  // --- Audio Transcribe Handlers ---
  const toggleTranscribeRecord = async () => {
    if (transRecording) {
      transRecorderRef.current?.stop();
      setTransRecording(false);
      if (transTimerRef.current) {
        clearInterval(transTimerRef.current);
        transTimerRef.current = null;
      }
      return;
    }

    if (isOffline) {
      setTransError('Connect to the internet to transcribe audio with Gemini.');
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setTransError('Microphone audio recording is not supported in this browser.');
      return;
    }

    setTransError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      setMicPermission('granted');
      const recorder = new MediaRecorder(stream);
      transChunksRef.current = [];
      setTransSeconds(0);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) transChunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(transChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        if (blob.size < 400) {
          setTransError(
            'Recording was too short or silent. Speak clearly for at least 1 second and try again.'
          );
          return;
        }
        setTransLoading(true);
        void transcribeAudioBlob(blob, transPrompt.trim() || undefined)
          .then((res) => {
            setTransResult(res.transcript);
            setTransModelUsed(res.modelId);
          })
          .catch((err) => {
            const classified = classifyConnectivityError(err);
            if (classified.isConnectivityIssue) reportRequestFailure(err);
            setTransError(classified.message);
          })
          .finally(() => {
            setTransLoading(false);
          });
      };

      transRecorderRef.current = recorder;
      recorder.start();
      setTransRecording(true);
      transTimerRef.current = window.setInterval(() => {
        setTransSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      const domName = err instanceof DOMException ? err.name : '';
      if (domName === 'NotAllowedError' || domName === 'PermissionDeniedError') {
        setMicPermission('denied');
      }
      setTransError(
        'Microphone permission denied or no microphone available. Check browser permissions or upload an audio file instead.'
      );
    }
  };

  const handleTranscribeFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (isOffline) {
      setTransError('Connect to the internet to transcribe uploaded audio files.');
      return;
    }
    setTransLoading(true);
    setTransError(null);
    try {
      const res = await transcribeAudioBlob(file, transPrompt.trim() || undefined);
      setTransResult(res.transcript);
      setTransModelUsed(res.modelId);
    } catch (err) {
      const classified = classifyConnectivityError(err);
      if (classified.isConnectivityIssue) reportRequestFailure(err);
      setTransError(classified.message);
    } finally {
      setTransLoading(false);
    }
  };

  // --- Live Voice Session ---
  const startLiveSession = async () => {
    if (liveStatus === 'connected' || liveStatus === 'connecting') return;
    if (isOffline) {
      setLiveError('Connect to the internet to start a Gemini Live voice session.');
      setLiveStatus('error');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setLiveError('Microphone capture is not supported in this browser.');
      setLiveStatus('error');
      return;
    }

    liveErrorRef.current = null;
    liveReadyRef.current = false;
    setLiveError(null);
    setLiveStatus('connecting');

    try {
      const micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      setMicPermission('granted');
      liveStreamRef.current = micStream;

      const playCtx = new AudioContext({ sampleRate: 24000 });
      livePlayCtxRef.current = playCtx;
      liveNextPlayTimeRef.current = playCtx.currentTime;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const token = getVolatileSessionToken();
      const params = new URLSearchParams({ voice: liveVoice });
      if (token) params.set('sessionToken', token);
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/live?${params.toString()}`);
      liveWsRef.current = ws;

      ws.onopen = () => {
        const capCtx = new AudioContext();
        liveAudioCtxRef.current = capCtx;
        const source = capCtx.createMediaStreamSource(micStream);
        const processor = capCtx.createScriptProcessor(4096, 1, 1);

        processor.onaudioprocess = (ev) => {
          if (liveMicMutedRef.current || ws.readyState !== WebSocket.OPEN) return;
          const floatData = ev.inputBuffer.getChannelData(0);
          const pcmBuffer = downsampleTo16kInt16(floatData, capCtx.sampleRate);
          ws.send(
            JSON.stringify({
              type: 'audio',
              data: arrayBufferToBase64(pcmBuffer),
            })
          );
        };

        source.connect(processor);
        processor.connect(capCtx.destination);
      };

      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data as string) as {
          type: string;
          data?: string;
          text?: string;
          message?: string;
          reason?: string;
        };

        if (msg.type === 'ready') {
          liveReadyRef.current = true;
          setLiveStatus('connected');
          addToast('success', `Connected to Gemini 3.8 Live (${liveVoice}).`);
        } else if (msg.type === 'interrupted') {
          for (const src of liveActiveSourcesRef.current) {
            try {
              src.stop();
            } catch {
              // ignore
            }
          }
          liveActiveSourcesRef.current = [];
          if (livePlayCtxRef.current) {
            liveNextPlayTimeRef.current = livePlayCtxRef.current.currentTime;
          }
        } else if (msg.type === 'audio' && msg.data && livePlayCtxRef.current) {
          const ctx = livePlayCtxRef.current;
          if (ctx.state === 'suspended') {
            void ctx.resume();
          }
          const rawBytes = base64ToUint8Array(msg.data);
          const int16 = new Int16Array(
            rawBytes.buffer,
            rawBytes.byteOffset,
            Math.floor(rawBytes.byteLength / 2)
          );
          const audioBuf = ctx.createBuffer(1, int16.length, 24000);
          const channel = audioBuf.getChannelData(0);
          for (let i = 0; i < int16.length; i += 1) {
            channel[i] = int16[i] / 32768;
          }
          const srcNode = ctx.createBufferSource();
          srcNode.buffer = audioBuf;
          srcNode.connect(ctx.destination);
          const startAt = Math.max(ctx.currentTime, liveNextPlayTimeRef.current);
          srcNode.start(startAt);
          liveNextPlayTimeRef.current = startAt + audioBuf.duration;
          liveActiveSourcesRef.current.push(srcNode);
          srcNode.onended = () => {
            liveActiveSourcesRef.current = liveActiveSourcesRef.current.filter((n) => n !== srcNode);
          };
        } else if (msg.type === 'input_transcript' && msg.text) {
          setLiveTurns((prev) => {
            const last = prev[prev.length - 1];
            if (last && last.speaker === 'You') {
              return [...prev.slice(0, -1), { ...last, text: `${last.text} ${msg.text}`.trim() }];
            }
            return [...prev, { id: `${Date.now()}-u`, speaker: 'You', text: msg.text! }];
          });
        } else if (msg.type === 'output_transcript' && msg.text) {
          setLiveTurns((prev) => {
            const last = prev[prev.length - 1];
            if (last && last.speaker === 'Gemini Live') {
              return [...prev.slice(0, -1), { ...last, text: `${last.text}${msg.text}` }];
            }
            return [...prev, { id: `${Date.now()}-a`, speaker: 'Gemini Live', text: msg.text! }];
          });
        } else if (msg.type === 'error') {
          const errMsg = msg.message || 'Live Voice connection failed.';
          liveErrorRef.current = errMsg;
          setLiveError(errMsg);
          setLiveStatus('error');
        } else if (msg.type === 'closed') {
          if (!liveReadyRef.current && !liveErrorRef.current) {
            const closedMsg =
              msg.reason ||
              'Live Voice session closed before connecting (gemini-3.8-live may be unavailable on this API key).';
            liveErrorRef.current = closedMsg;
            setLiveError(closedMsg);
          }
          stopLiveSession(true);
        }
      };

      ws.onerror = () => {
        const errMsg =
          liveErrorRef.current ||
          'Unable to connect to the Live Voice WebSocket (/ws/live). Ensure the backend server is running.';
        liveErrorRef.current = errMsg;
        setLiveError(errMsg);
        setLiveStatus('error');
      };

      ws.onclose = () => {
        if (liveWsRef.current === ws) {
          if (!liveReadyRef.current && !liveErrorRef.current) {
            const msg = 'Live Voice WebSocket disconnected before session setup completed.';
            liveErrorRef.current = msg;
            setLiveError(msg);
          }
          stopLiveSession(true);
        }
      };
    } catch (err) {
      const domName = err instanceof DOMException ? err.name : '';
      if (domName === 'NotAllowedError' || domName === 'PermissionDeniedError') {
        setMicPermission('denied');
      }
      const errMsg = err instanceof Error ? err.message : 'Unable to start microphone session.';
      liveErrorRef.current = errMsg;
      stopLiveSession(true);
      setLiveError(errMsg);
      setLiveStatus('error');
    }
  };

  const sendLiveTextTurn = (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !liveTextInput.trim() ||
      !liveWsRef.current ||
      liveWsRef.current.readyState !== WebSocket.OPEN
    ) {
      return;
    }
    const text = liveTextInput.trim();
    setLiveTextInput('');
    setLiveTurns((prev) => [...prev, { id: `${Date.now()}-tu`, speaker: 'You', text }]);
    liveWsRef.current.send(JSON.stringify({ type: 'text', text }));
  };

  const renderProviderOrBillingError = (message: string) => {
    const needsSetup =
      /api key|not connected|billing|paid|quota|unavailable/i.test(message);
    return (
      <div className="rounded-xl border border-[var(--ng-danger)]/40 bg-[var(--ng-danger-soft)] p-4 space-y-3 text-sm text-[var(--ng-text)]">
        <div className="flex items-start gap-2.5">
          <AlertCircle className="w-5 h-5 text-[var(--ng-danger)] shrink-0 mt-0.5" />
          <p className="leading-relaxed">{message}</p>
        </div>
        {needsSetup && (
          <div className="flex flex-wrap gap-2 pl-7">
            <button
              type="button"
              onClick={() => setSection('settings')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--ng-border-strong)] bg-[var(--ng-bg-elevated)] hover:bg-[var(--ng-surface-2)] text-xs font-medium text-[var(--ng-text)] cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5 text-[var(--ng-cyan)]" />
              <span>Configure Provider / Key</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('creative')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--ng-accent-soft)] border border-[var(--ng-border)] text-xs font-medium text-[var(--ng-cyan)] cursor-pointer"
            >
              <PenTool className="w-3.5 h-3.5" />
              <span>Use Creative Writing Studio</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  const creativeWordCount = creativeOutput.trim() ? creativeOutput.trim().split(/\s+/).length : 0;
  const currentCreativeModeMeta =
    CREATIVE_MODES.find((m) => m.id === creativeMode) ?? CREATIVE_MODES[0];

  return (
    <PageContainer maxWidth="max-w-5xl">
      {/* Studio Header & Navigation Back to Chat */}
      <header className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-[var(--ng-border)]">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-3 flex-wrap">
            <button
              type="button"
              onClick={() => setSection('chat')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] text-xs font-medium text-[var(--ng-text)] transition-colors cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[var(--ng-cyan)]" />
              <span>Back to AI Chat</span>
            </button>
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                isOffline
                  ? 'text-[var(--ng-danger)]'
                  : hasConnectedProvider
                    ? 'text-[var(--ng-text-muted)]'
                    : 'text-[var(--ng-warning)]'
              }`}
            >
              {isOffline ? (
                <>
                  <WifiOff className="w-3.5 h-3.5 shrink-0" />
                  <span>Offline &middot; Browser Voice Output &amp; Drafts Ready</span>
                </>
              ) : activeCreativeModel ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[var(--ng-success)] shrink-0" />
                  <span>Model Ready: {activeCreativeModel.name}</span>
                </>
              ) : (
                <>
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>No AI Provider Connected</span>
                </>
              )}
            </span>
          </div>

          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--ng-text)] tracking-tight pt-1">
            Creative &amp; Voice Studio
          </h1>
          <p className="text-sm text-[var(--ng-text-muted)] max-w-2xl leading-relaxed">
            Write, rewrite, brainstorm, speak with browser Voice Input &amp; Read Aloud, or explore multimodal Gemini labs.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setModelPickerOpen(true)}
            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] text-xs font-medium text-[var(--ng-text)] cursor-pointer whitespace-nowrap"
          >
            Switch Model
          </button>
          <button
            type="button"
            onClick={() => setSection('settings')}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] text-xs font-medium text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] cursor-pointer whitespace-nowrap"
          >
            <Settings className="w-3.5 h-3.5 text-[var(--ng-cyan)]" />
            <span>Providers</span>
          </button>
        </div>
      </header>

      {/* Offline / Disconnected Provider Notice */}
      {isOffline ? (
        <InlineBanner
          tone="danger"
          title="You are currently offline"
          message="AI generation, transcription, and media labs require internet. Voice Output (Read Aloud) and local text editing remain usable."
          action={
            <button
              type="button"
              disabled={checkingConnection}
              onClick={() => void retryConnection()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--ng-bg-elevated)] border border-[var(--ng-border-strong)] text-xs font-semibold text-[var(--ng-text)] cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingConnection ? 'animate-spin' : ''}`} />
              <span>{checkingConnection ? 'Checking...' : 'Retry Connection'}</span>
            </button>
          }
        />
      ) : (
        !hasConnectedProvider && (
          <InlineBanner
            tone="warning"
            title="Connect an AI Provider to Generate"
            message="Add a Google Gemini or OpenRouter API key in Settings to run Creative Studio and media labs. Free Browser Voice Input & Output still work right away."
            action={
              <button
                type="button"
                onClick={() => setSection('settings')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--ng-accent)] text-[var(--ng-accent-fg)] text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Connect Provider</span>
              </button>
            }
          />
        )
      )}

      {/* Studio Tabs */}
      <SegmentedTabs<StudioTab>
        ariaLabel="Creative and Voice Studio sections"
        activeId={tab}
        onChange={setTab}
        items={[
          { id: 'creative', label: 'Creative Studio', icon: <PenTool className="w-3.5 h-3.5 text-[var(--ng-cyan)]" /> },
          { id: 'voice', label: 'Voice Studio', icon: <Mic className="w-3.5 h-3.5 text-[var(--ng-cyan)]" /> },
          { id: 'image', label: 'Image Lab', icon: <ImageIcon className="w-3.5 h-3.5 text-[var(--ng-cyan)]" /> },
          { id: 'music', label: 'Music Lab', icon: <Music className="w-3.5 h-3.5 text-[var(--ng-cyan)]" /> },
          { id: 'video', label: 'Video & Animate', icon: <Film className="w-3.5 h-3.5 text-[var(--ng-cyan)]" /> },
          { id: 'transcribe', label: 'Audio Transcribe', icon: <Upload className="w-3.5 h-3.5 text-[var(--ng-cyan)]" /> },
          { id: 'live', label: 'Live Voice', icon: <PhoneCall className="w-3.5 h-3.5 text-[var(--ng-cyan)]" /> },
        ]}
      />

        {/* TAB 0: CREATIVE STUDIO */}
        {tab === 'creative' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <form
              onSubmit={(e) => void handleCreativeGenerate(e)}
              className="lg:col-span-5 rounded-2xl border border-[var(--ng-border)] bg-[var(--ng-surface)] p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display font-semibold text-base text-[var(--ng-text)]">
                    Creative Writing &amp; Brainstorm
                  </h2>
                  <p className="text-[11px] text-[var(--ng-text-soft)]">
                    {currentCreativeModeMeta.hint}
                  </p>
                </div>
                <span className="text-[11px] font-mono text-[var(--ng-cyan)] truncate max-w-[140px]">
                  {activeCreativeModel?.id || 'No model'}
                </span>
              </div>

              <div>
                <span className="block text-xs font-medium text-[var(--ng-text-muted)] mb-1.5">
                  Creative Mode
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {CREATIVE_MODES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setCreativeMode(m.id)}
                      className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                        creativeMode === m.id
                          ? 'border-[var(--ng-border-strong)] bg-[var(--ng-accent-soft)] text-[var(--ng-text)]'
                          : 'border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-[var(--ng-text-muted)] hover:text-[var(--ng-text)]'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="creative-tone"
                    className="block text-xs font-medium text-[var(--ng-text-muted)] mb-1"
                  >
                    Tone
                  </label>
                  <select
                    id="creative-tone"
                    value={creativeTone}
                    onChange={(e) => setCreativeTone(e.target.value as CreativeTone)}
                    className="w-full h-10 px-2.5 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-xs text-[var(--ng-text)]"
                  >
                    {CREATIVE_TONES.map((tone) => (
                      <option key={tone} value={tone}>
                        {tone}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="creative-length"
                    className="block text-xs font-medium text-[var(--ng-text-muted)] mb-1"
                  >
                    Length
                  </label>
                  <select
                    id="creative-length"
                    value={creativeLength}
                    onChange={(e) =>
                      setCreativeLength(e.target.value as 'Short' | 'Medium' | 'Detailed')
                    }
                    className="w-full h-10 px-2.5 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-xs text-[var(--ng-text)]"
                  >
                    <option value="Short">Short</option>
                    <option value="Medium">Medium</option>
                    <option value="Detailed">Detailed</option>
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="creative-prompt-input"
                    className="block text-xs font-medium text-[var(--ng-text-muted)]"
                  >
                    {creativeMode === 'rewrite' || creativeMode === 'tone'
                      ? 'Draft or Source Text'
                      : 'Topic, Premise, or Prompt'}
                  </label>
                  {creativeInput && (
                    <button
                      type="button"
                      onClick={() => setCreativeInput('')}
                      className="text-[11px] text-[var(--ng-text-soft)] hover:text-[var(--ng-danger)] cursor-pointer"
                    >
                      Clear Input
                    </button>
                  )}
                </div>
                <textarea
                  id="creative-prompt-input"
                  rows={5}
                  value={creativeInput}
                  onChange={(e) => setCreativeInput(e.target.value)}
                  placeholder={currentCreativeModeMeta.placeholder}
                  className="w-full rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] p-3 text-sm text-[var(--ng-text)] focus:outline-none focus:border-[var(--ng-border-strong)]"
                />
              </div>

              {/* Starter Prompt Chips */}
              <div className="space-y-1.5">
                <span className="block text-[11px] text-[var(--ng-text-soft)]">Quick starters:</span>
                <div className="flex flex-wrap gap-1.5">
                  {(CREATIVE_STARTERS[creativeMode] || []).map((starter, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setCreativeInput(starter)}
                      className="text-left px-2.5 py-1.5 rounded-lg border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] hover:bg-[var(--ng-surface-2)] text-[11px] text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] transition-colors cursor-pointer line-clamp-1"
                    >
                      {starter}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={!creativeInput.trim() || creativeLoading || isOffline || !activeCreativeModel}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {creativeLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Generating Creative Output...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Generate</span>
                  </>
                )}
              </button>
            </form>

            {/* Editable Creative Output Panel */}
            <div className="lg:col-span-7 rounded-2xl border border-[var(--ng-border)] bg-[var(--ng-surface)] p-5 flex flex-col min-h-[400px] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ng-border)] pb-3">
                <div>
                  <h3 className="font-display font-semibold text-sm text-[var(--ng-text)]">
                    Editable Creative Output
                  </h3>
                  <p className="text-[11px] text-[var(--ng-text-soft)]">
                    {creativeOutput
                      ? `${creativeWordCount} words · ${creativeOutput.length} chars${creativeModelUsed ? ` · ${creativeModelUsed}` : ''}${creativeSuccessAt ? ` · Updated ${creativeSuccessAt}` : ''}`
                      : 'Edit generated content directly, read it aloud, or send to Canvas / Chat.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!creativeOutput.trim()}
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(creativeOutput);
                        setCreativeCopied(true);
                        addToast('success', 'Creative text copied to clipboard.');
                        setTimeout(() => setCreativeCopied(false), 1600);
                      } catch {
                        addToast('error', 'Clipboard copy was blocked by browser permissions.');
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] hover:bg-[var(--ng-surface-2)] text-xs text-[var(--ng-text)] cursor-pointer disabled:opacity-40"
                  >
                    {creativeCopied ? (
                      <Check className="w-3.5 h-3.5 text-[var(--ng-success)]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{creativeCopied ? 'Copied' : 'Copy'}</span>
                  </button>

                  {speechOutputSupported && (
                    <button
                      type="button"
                      disabled={!creativeOutput.trim()}
                      onClick={() =>
                        ttsState === 'speaking' ? stopSpeaking() : speakText(creativeOutput)
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] hover:bg-[var(--ng-surface-2)] text-xs text-[var(--ng-text)] cursor-pointer disabled:opacity-40"
                    >
                      {ttsState === 'speaking' ? (
                        <VolumeX className="w-3.5 h-3.5 text-[var(--ng-danger)]" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5 text-[var(--ng-cyan)]" />
                      )}
                      <span>{ttsState === 'speaking' ? 'Stop Audio' : 'Read Aloud'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={!creativeOutput.trim()}
                    onClick={() =>
                      void openInCanvas({
                        title: `Creative ${currentCreativeModeMeta.label}`,
                        content: creativeOutput,
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] hover:bg-[var(--ng-surface-2)] text-xs text-[var(--ng-text)] cursor-pointer disabled:opacity-40"
                  >
                    <FileCode2 className="w-3.5 h-3.5 text-[var(--ng-cyan)]" />
                    <span>Canvas</span>
                  </button>

                  <button
                    type="button"
                    disabled={!creativeOutput && !creativeError}
                    onClick={() => {
                      setCreativeOutput('');
                      setCreativeError(null);
                      setCreativeSuccessAt(null);
                      setCreativeModelUsed('');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] hover:text-[var(--ng-danger)] text-xs text-[var(--ng-text-muted)] cursor-pointer disabled:opacity-40"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear</span>
                  </button>
                </div>
              </div>

              {creativeError && (
                <div className="space-y-2">
                  {renderProviderOrBillingError(creativeError)}
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={creativeLoading || isOffline || !creativeInput.trim()}
                      onClick={() => void handleCreativeGenerate()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--ng-accent)] text-[var(--ng-accent-fg)] text-xs font-semibold cursor-pointer disabled:opacity-40"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Retry Generation</span>
                    </button>
                  </div>
                </div>
              )}

              {creativeLoading ? (
                <div className="flex-1 flex flex-col items-center justify-center gap-3.5 text-sm text-[var(--ng-text-muted)] py-12">
                  <NextgenEnergyOrb
                    size={64}
                    label={`Generating ${currentCreativeModeMeta.label}`}
                  />
                  <span>
                    Crafting your {currentCreativeModeMeta.label.toLowerCase()} with{' '}
                    {activeCreativeModel?.name || 'AI'}...
                  </span>
                </div>
              ) : creativeOutput ? (
                <textarea
                  aria-label="Editable generated creative content"
                  value={creativeOutput}
                  onChange={(e) => setCreativeOutput(e.target.value)}
                  className="flex-1 min-h-[270px] w-full rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] p-4 text-sm text-[var(--ng-text)] leading-relaxed focus:outline-none focus:border-[var(--ng-border-strong)] resize-y"
                />
              ) : !creativeError ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center space-y-2 text-sm text-[var(--ng-text-muted)] py-12">
                  <PenTool className="w-10 h-10 text-[var(--ng-cyan)] opacity-70" />
                  <p className="font-medium text-[var(--ng-text)]">Ready to create</p>
                  <p className="text-xs max-w-md text-[var(--ng-text-soft)]">
                    Choose a creative mode, tone, and length on the left, enter your topic or draft, and click Generate. You can freely edit the result right here.
                  </p>
                </div>
              ) : null}

              {creativeOutput.trim() && (
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={isOffline}
                    onClick={() => {
                      setSection('chat');
                      void sendChatTurn({
                        prompt: `Continue or discuss this creative draft:\n\n${creativeOutput}`,
                      });
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-xs font-semibold cursor-pointer disabled:opacity-40"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Continue in AI Chat</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 1: VOICE STUDIO (FREE BROWSER STT + TTS) */}
        {tab === 'voice' && (
          <div className="space-y-4">
            {/* Browser Capability & Permission Summary */}
            <div className="rounded-2xl border border-[var(--ng-border)] bg-[var(--ng-surface)] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-[var(--ng-text)]">
                  <Mic className="w-3.5 h-3.5 text-[var(--ng-cyan)]" />
                  <span>
                    Speech Input: {speechInputSupported ? 'Browser Supported' : 'Unsupported'}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-[var(--ng-text)]">
                  <Volume2 className="w-3.5 h-3.5 text-[var(--ng-cyan)]" />
                  <span>
                    Voice Output: {speechOutputSupported ? 'Browser Supported' : 'Unsupported'}
                  </span>
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border ${
                    micPermission === 'denied'
                      ? 'border-[var(--ng-danger)]/50 bg-[var(--ng-danger-soft)] text-[var(--ng-danger)]'
                      : micPermission === 'granted'
                        ? 'border-[var(--ng-success)]/40 bg-[var(--ng-success-soft)] text-[var(--ng-success)]'
                        : 'border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-[var(--ng-text-muted)]'
                  }`}
                >
                  <span>
                    Mic Permission:{' '}
                    {micPermission === 'granted'
                      ? 'Granted'
                      : micPermission === 'denied'
                        ? 'Blocked / Denied'
                        : micPermission === 'prompt'
                          ? 'Prompt on Start'
                          : 'Checks on Start'}
                  </span>
                </span>
              </div>
              <div className="flex items-center gap-3 flex-wrap">
                <label className="inline-flex items-center gap-2 text-xs text-[var(--ng-text)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={handsFreeVoice}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setHandsFreeVoice(next);
                      if (!next && voiceAutoRestartTimerRef.current !== null) {
                        window.clearTimeout(voiceAutoRestartTimerRef.current);
                        voiceAutoRestartTimerRef.current = null;
                      }
                    }}
                  />
                  <span className="font-medium">Hands-Free Continuous Voice</span>
                </label>
                <span className="text-[11px] text-[var(--ng-text-soft)]">
                  Auto-resumes microphone after Read Aloud finishes
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Speech-to-Text Panel */}
              <div className="lg:col-span-6 rounded-2xl border border-[var(--ng-border)] bg-[var(--ng-surface)] p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display font-semibold text-base text-[var(--ng-text)]">
                      Voice Input (Speech-to-Text)
                    </h2>
                    <p className="text-[11px] text-[var(--ng-text-soft)]">
                      Dictate live into text, edit freely, then send to Creative Studio or AI Chat.
                    </p>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                      voiceInputState === 'listening'
                        ? 'border-[var(--ng-cyan)] bg-[var(--ng-cyan-soft)] text-[var(--ng-cyan)]'
                        : voiceInputState === 'error'
                          ? 'border-[var(--ng-danger)]/50 bg-[var(--ng-danger-soft)] text-[var(--ng-danger)]'
                          : 'border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-[var(--ng-text-muted)]'
                    }`}
                  >
                    {voiceInputState === 'listening'
                      ? 'Listening...'
                      : voiceInputState === 'stopped'
                        ? 'Stopped'
                        : voiceInputState === 'error'
                          ? 'Error'
                          : 'Mic Ready'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Speech recognition language"
                    value={voiceInputLang}
                    disabled={voiceInputState === 'listening'}
                    onChange={(e) => setVoiceInputLang(e.target.value)}
                    className="h-10 px-3 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-xs text-[var(--ng-text)] disabled:opacity-50"
                  >
                    {SPEECH_LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.label}
                      </option>
                    ))}
                  </select>

                  {voiceInputState === 'listening' ? (
                    <button
                      type="button"
                      onClick={stopVoiceListening}
                      className="flex-1 min-h-[40px] px-4 rounded-xl bg-[var(--ng-danger)] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <MicOff className="w-4 h-4" />
                      <span>Stop Listening</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void startVoiceListening()}
                      className="flex-1 min-h-[40px] px-4 rounded-xl bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Mic className="w-4 h-4" />
                      <span>Start Listening</span>
                    </button>
                  )}
                </div>

                {voiceInputError && (
                  <div className="rounded-xl border border-[var(--ng-danger)]/40 bg-[var(--ng-danger-soft)] p-3 flex items-start gap-2 text-xs text-[var(--ng-text)]">
                    <AlertCircle className="w-4 h-4 text-[var(--ng-danger)] shrink-0 mt-0.5" />
                    <div className="space-y-1.5">
                      <p>{voiceInputError}</p>
                      <button
                        type="button"
                        onClick={() => setTab('transcribe')}
                        className="text-[var(--ng-cyan)] hover:underline font-medium cursor-pointer"
                      >
                        Switch to Audio File Transcribe &rarr;
                      </button>
                    </div>
                  </div>
                )}

                {voiceInterim && (
                  <div className="rounded-xl border border-[var(--ng-cyan)]/40 bg-[var(--ng-cyan-soft)] px-3 py-2 text-xs text-[var(--ng-text)]">
                    <span className="font-semibold text-[var(--ng-cyan)]">Live: </span>
                    <span>{voiceInterim}</span>
                  </div>
                )}

                <textarea
                  rows={6}
                  aria-label="Voice transcript editor"
                  value={voiceTranscript}
                  onChange={(e) => setVoiceTranscript(e.target.value)}
                  placeholder="Your dictated speech appears here (you can also type or edit text directly)..."
                  className="w-full rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] p-3 text-sm text-[var(--ng-text)] focus:outline-none focus:border-[var(--ng-border-strong)]"
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!voiceTranscript.trim()}
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(voiceTranscript);
                          setVoiceCopied(true);
                          setTimeout(() => setVoiceCopied(false), 1500);
                        } catch {
                          addToast('error', 'Clipboard copy was blocked by browser permissions.');
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--ng-border)] text-xs text-[var(--ng-text)] cursor-pointer disabled:opacity-40"
                    >
                      {voiceCopied ? <Check className="w-3.5 h-3.5 text-[var(--ng-success)]" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{voiceCopied ? 'Copied' : 'Copy'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={!voiceTranscript}
                      onClick={() => {
                        setVoiceTranscript('');
                        setVoiceInterim('');
                        setVoiceInputError(null);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--ng-border)] text-xs text-[var(--ng-text-muted)] hover:text-[var(--ng-danger)] cursor-pointer disabled:opacity-40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Clear</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!voiceTranscript.trim()}
                      onClick={() => {
                        setCreativeInput(voiceTranscript);
                        setTab('creative');
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-[var(--ng-border-strong)] bg-[var(--ng-accent-soft)] text-xs font-medium text-[var(--ng-cyan)] cursor-pointer disabled:opacity-40"
                    >
                      Use in Creative
                    </button>
                    <button
                      type="button"
                      disabled={!voiceTranscript.trim() || isOffline}
                      onClick={() => {
                        setSection('chat');
                        void sendChatTurn({ prompt: voiceTranscript });
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--ng-accent)] text-[var(--ng-accent-fg)] text-xs font-semibold cursor-pointer disabled:opacity-40"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Send to Chat</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Text-to-Speech Panel */}
              <div className="lg:col-span-6 rounded-2xl border border-[var(--ng-border)] bg-[var(--ng-surface)] p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display font-semibold text-base text-[var(--ng-text)]">
                      Voice Output (Read Aloud)
                    </h2>
                    <p className="text-[11px] text-[var(--ng-text-soft)]">
                      Read generated stories, transcripts, or custom notes aloud using device voices.
                    </p>
                  </div>
                  <span
                    className={`text-xs font-semibold whitespace-nowrap shrink-0 ${
                      ttsState === 'speaking'
                        ? 'text-[var(--ng-cyan)]'
                        : ttsState === 'paused'
                          ? 'text-[var(--ng-warning)]'
                          : 'text-[var(--ng-text-soft)]'
                    }`}
                  >
                    {!speechOutputSupported
                      ? 'Unsupported'
                      : ttsState === 'speaking'
                        ? 'Speaking'
                        : ttsState === 'paused'
                          ? 'Paused'
                          : 'Stopped'}
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={!creativeOutput.trim()}
                    onClick={() => setTtsText(creativeOutput)}
                    className="px-2.5 py-1 rounded-lg border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-[11px] text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] cursor-pointer disabled:opacity-40"
                  >
                    Load Creative Output
                  </button>
                  <button
                    type="button"
                    disabled={!voiceTranscript.trim()}
                    onClick={() => setTtsText(voiceTranscript)}
                    className="px-2.5 py-1 rounded-lg border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-[11px] text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] cursor-pointer disabled:opacity-40"
                  >
                    Load Voice Transcript
                  </button>
                  <button
                    type="button"
                    disabled={!ttsText}
                    onClick={() => {
                      stopSpeaking();
                      setTtsText('');
                    }}
                    className="px-2.5 py-1 rounded-lg border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-[11px] text-[var(--ng-text-muted)] hover:text-[var(--ng-danger)] cursor-pointer disabled:opacity-40"
                  >
                    Clear Text
                  </button>
                </div>

                <textarea
                  rows={5}
                  aria-label="Voice output text"
                  value={ttsText}
                  onChange={(e) => setTtsText(e.target.value)}
                  placeholder="Enter or paste text to read aloud..."
                  className="w-full rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] p-3 text-sm text-[var(--ng-text)] focus:outline-none focus:border-[var(--ng-border-strong)]"
                />

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-1">
                    <label
                      htmlFor="tts-voice-select"
                      className="block text-[11px] font-medium text-[var(--ng-text-muted)] mb-1"
                    >
                      Voice ({ttsVoices.length})
                    </label>
                    <select
                      id="tts-voice-select"
                      value={ttsSelectedVoiceURI}
                      onChange={(e) => setTtsSelectedVoiceURI(e.target.value)}
                      disabled={!speechOutputSupported || ttsVoices.length === 0}
                      className="w-full h-9 px-2 rounded-lg border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-xs text-[var(--ng-text)] disabled:opacity-50"
                    >
                      {ttsVoices.length === 0 ? (
                        <option value="">Default System Voice</option>
                      ) : (
                        ttsVoices.map((v) => (
                          <option key={v.voiceURI} value={v.voiceURI}>
                            {v.name} ({v.lang})
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="tts-rate-range"
                      className="block text-[11px] font-medium text-[var(--ng-text-muted)] mb-1"
                    >
                      Speed: {ttsRate.toFixed(1)}x
                    </label>
                    <input
                      id="tts-rate-range"
                      type="range"
                      min="0.7"
                      max="1.6"
                      step="0.1"
                      value={ttsRate}
                      onChange={(e) => setTtsRate(Number(e.target.value))}
                      className="w-full accent-[var(--ng-cyan)]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="tts-pitch-range"
                      className="block text-[11px] font-medium text-[var(--ng-text-muted)] mb-1"
                    >
                      Pitch: {ttsPitch.toFixed(1)}
                    </label>
                    <input
                      id="tts-pitch-range"
                      type="range"
                      min="0.7"
                      max="1.4"
                      step="0.1"
                      value={ttsPitch}
                      onChange={(e) => setTtsPitch(Number(e.target.value))}
                      className="w-full accent-[var(--ng-cyan)]"
                    />
                  </div>
                </div>

                {ttsError && (
                  <div className="rounded-xl border border-[var(--ng-danger)]/40 bg-[var(--ng-danger-soft)] p-3 flex items-start gap-2 text-xs text-[var(--ng-text)]">
                    <AlertCircle className="w-4 h-4 text-[var(--ng-danger)] shrink-0 mt-0.5" />
                    <p>{ttsError}</p>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!speechOutputSupported || !ttsText.trim()}
                    onClick={() => speakText(ttsText)}
                    className="flex-1 min-h-[42px] px-4 rounded-xl bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40"
                  >
                    <Play className="w-4 h-4" />
                    <span>{ttsState === 'speaking' ? 'Restart Speech' : 'Speak Text'}</span>
                  </button>

                  {(ttsState === 'speaking' || ttsState === 'paused') && (
                    <button
                      type="button"
                      onClick={togglePauseSpeech}
                      className="min-h-[42px] px-3.5 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] hover:bg-[var(--ng-surface-2)] text-xs font-medium text-[var(--ng-text)] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {ttsState === 'paused' ? (
                        <>
                          <Play className="w-3.5 h-3.5 text-[var(--ng-cyan)]" />
                          <span>Resume</span>
                        </>
                      ) : (
                        <>
                          <Pause className="w-3.5 h-3.5 text-[var(--ng-cyan)]" />
                          <span>Pause</span>
                        </>
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={ttsState === 'stopped'}
                    onClick={stopSpeaking}
                    className="min-h-[42px] px-3.5 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] hover:text-[var(--ng-danger)] text-xs font-medium text-[var(--ng-text-muted)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span>Stop</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: IMAGE LAB */}
        {tab === 'image' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <form
              onSubmit={(e) => void handleGenerateImage(e)}
              className="lg:col-span-5 rounded-2xl border border-[var(--ng-border)] bg-[var(--ng-surface)] p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display font-semibold text-base text-[var(--ng-text)]">
                  Create &amp; Edit Images
                </h2>
                <span className="text-[11px] font-mono text-[var(--ng-cyan)]">
                  {imgSize !== '1K' || imgSearchGround
                    ? 'gemini-nano-banana-2.1'
                    : 'gemini-3.1-flash-lite-image'}
                </span>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--ng-text-muted)] mb-1.5">
                  Prompt
                </label>
                <textarea
                  rows={4}
                  value={imgPrompt}
                  onChange={(e) => setImgPrompt(e.target.value)}
                  placeholder="Describe the artwork to create, or upload an image below and describe how to edit it..."
                  className="w-full rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] p-3 text-sm text-[var(--ng-text)] focus:outline-none focus:border-[var(--ng-border-strong)]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--ng-text-muted)] mb-1">
                    Aspect Ratio
                  </label>
                  <select
                    value={imgAspect}
                    onChange={(e) => setImgAspect(e.target.value as typeof imgAspect)}
                    className="w-full h-10 px-2.5 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-xs text-[var(--ng-text)]"
                  >
                    <option value="1:1">1:1 Square</option>
                    <option value="16:9">16:9 Landscape</option>
                    <option value="9:16">9:16 Portrait</option>
                    <option value="4:3">4:3 Classic</option>
                    <option value="3:4">3:4 Editorial</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--ng-text-muted)] mb-1">
                    Resolution
                  </label>
                  <select
                    value={imgSize}
                    onChange={(e) => setImgSize(e.target.value as typeof imgSize)}
                    className="w-full h-10 px-2.5 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-xs text-[var(--ng-text)]"
                  >
                    <option value="1K">1K Standard</option>
                    <option value="2K">2K High</option>
                    <option value="4K">4K Ultra</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--ng-text-muted)] mb-1.5">
                  Optional Image to Edit
                </label>
                {imgRef ? (
                  <div className="flex items-center gap-3 p-2 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)]">
                    <img
                      src={imgRef.preview}
                      alt={imgRef.name}
                      className="w-12 h-12 rounded-lg object-cover"
                    />
                    <span className="text-xs text-[var(--ng-text)] truncate flex-1">
                      {imgRef.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => setImgRef(null)}
                      aria-label="Remove reference image"
                      className="p-1.5 rounded-lg text-[var(--ng-text-muted)] hover:text-[var(--ng-danger)] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <label className="flex items-center justify-center gap-2 h-11 px-3 rounded-xl border border-dashed border-[var(--ng-border)] hover:border-[var(--ng-border-strong)] bg-[var(--ng-bg-elevated)] text-xs text-[var(--ng-text-muted)] cursor-pointer">
                    <Upload className="w-4 h-4 text-[var(--ng-cyan)]" />
                    <span>Upload PNG / JPG / WebP to edit</span>
                    <input
                      type="file"
                      accept=".png,.jpg,.jpeg,.webp"
                      className="hidden"
                      onChange={(e) => void pickImageRef(e.target.files?.[0], setImgRef)}
                    />
                  </label>
                )}
              </div>

              <label className="flex items-center gap-2 text-xs text-[var(--ng-text-muted)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={imgSearchGround}
                  onChange={(e) => setImgSearchGround(e.target.checked)}
                />
                <span>Use Google Search grounding for factual visual details</span>
              </label>

              <button
                type="submit"
                disabled={!imgPrompt.trim() || imgLoading || isOffline}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                {imgLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Generating Image...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>{imgRef ? 'Edit Image' : 'Generate Image'}</span>
                  </>
                )}
              </button>
            </form>

            <div className="lg:col-span-7 rounded-2xl border border-[var(--ng-border)] bg-[var(--ng-surface)] p-5 flex flex-col justify-center min-h-[340px]">
              {imgLoading ? (
                <div className="flex-1 flex flex-col items-center justify-center gap-3.5 text-sm text-[var(--ng-text-muted)] py-12">
                  <NextgenEnergyOrb size={64} label="Generating image" />
                  <span>Generating artwork...</span>
                </div>
              ) : imgError ? (
                renderProviderOrBillingError(imgError)
              ) : imgOutputs.length > 0 ? (
                <div className="space-y-4">
                  {imgOutputs.map((out, i) => (
                    <div key={i} className="space-y-2">
                      <img
                        src={out.dataUrl}
                        alt={`Generated artwork ${i + 1}`}
                        className="w-full max-h-[480px] object-contain rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg)]"
                      />
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-[var(--ng-text-muted)]">
                          {imgAspect} · {imgSize}
                        </span>
                        <a
                          href={out.dataUrl}
                          download={`nextgen-image-${Date.now()}.png`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] hover:bg-[var(--ng-surface-2)] text-xs font-medium text-[var(--ng-text)]"
                        >
                          <Download className="w-3.5 h-3.5 text-[var(--ng-cyan)]" />
                          <span>Download Image</span>
                        </a>
                      </div>
                    </div>
                  ))}
                  {imgNote && <p className="text-xs text-[var(--ng-text-muted)]">{imgNote}</p>}
                  {imgSources.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {imgSources.map((s, idx) => (
                        <a
                          key={idx}
                          href={s.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--ng-border)] text-xs text-[var(--ng-cyan)]"
                        >
                          <span>{s.title}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-center space-y-2 text-sm text-[var(--ng-text-muted)]">
                  <ImageIcon className="w-10 h-10 mx-auto text-[var(--ng-cyan)] opacity-70" />
                  <p>Generated or edited images appear here.</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: MUSIC LAB */}
        {tab === 'music' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <form
              onSubmit={(e) => void handleGenerateMusic(e)}
              className="lg:col-span-5 rounded-2xl border border-[var(--ng-border)] bg-[var(--ng-surface)] p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display font-semibold text-base text-[var(--ng-text)]">
                  Generate Music
                </h2>
                <span className="text-[11px] font-mono text-[var(--ng-cyan)]">{musicModel}</span>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--ng-text-muted)] mb-1.5">
                  Track Mode
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setMusicModel('lyria-3-clip-preview')}
                    className={`p-2.5 rounded-xl border text-left text-xs cursor-pointer ${
                      musicModel === 'lyria-3-clip-preview'
                        ? 'border-[var(--ng-border-strong)] bg-[var(--ng-accent-soft)] text-[var(--ng-text)]'
                        : 'border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-[var(--ng-text-muted)]'
                    }`}
                  >
                    <p className="font-semibold">30s Clip</p>
                    <p className="text-[11px] opacity-80">lyria-3-clip-preview</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMusicModel('lyria-3-pro-preview')}
                    className={`p-2.5 rounded-xl border text-left text-xs cursor-pointer ${
                      musicModel === 'lyria-3-pro-preview'
                        ? 'border-[var(--ng-border-strong)] bg-[var(--ng-accent-soft)] text-[var(--ng-text)]'
                        : 'border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-[var(--ng-text-muted)]'
                    }`}
                  >
                    <p className="font-semibold">Full Track</p>
                    <p className="text-[11px] opacity-80">lyria-3-pro-preview</p>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--ng-text-muted)] mb-1.5">
                  Musical Prompt (Genre, Mood, BPM, Instruments)
                </label>
                <textarea
                  rows={4}
                  value={musicPrompt}
                  onChange={(e) => setMusicPrompt(e.target.value)}
                  placeholder="Upbeat synthwave electro-pop at 118 BPM with shimmering analog arpeggios, crisp percussion, and dreamy pads..."
                  className="w-full rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] p-3 text-sm text-[var(--ng-text)] focus:outline-none focus:border-[var(--ng-border-strong)]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--ng-text-muted)] mb-1.5">
                  Optional Visual Inspiration Image
                </label>
                {musicRef ? (
                  <div className="flex items-center gap-3 p-2 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)]">
                    <img
                      src={musicRef.preview}
                      alt={musicRef.name}
                      className="w-12 h-12 rounded-lg object-cover"
                    />
                    <span className="text-xs text-[var(--ng-text)] truncate flex-1">
                      {musicRef.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => setMusicRef(null)}
                      aria-label="Remove music inspiration image"
                      className="p-1.5 rounded-lg text-[var(--ng-text-muted)] hover:text-[var(--ng-danger)] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <label className="flex items-center justify-center gap-2 h-11 px-3 rounded-xl border border-dashed border-[var(--ng-border)] hover:border-[var(--ng-border-strong)] bg-[var(--ng-bg-elevated)] text-xs text-[var(--ng-text-muted)] cursor-pointer">
                    <Upload className="w-4 h-4 text-[var(--ng-cyan)]" />
                    <span>Optional: generate soundtrack from image</span>
                    <input
                      type="file"
                      accept=".png,.jpg,.jpeg,.webp"
                      className="hidden"
                      onChange={(e) => void pickImageRef(e.target.files?.[0], setMusicRef)}
                    />
                  </label>
                )}
              </div>

              <button
                type="submit"
                disabled={!musicPrompt.trim() || musicLoading || isOffline}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                {musicLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Composing Music...</span>
                  </>
                ) : (
                  <>
                    <Music className="w-4 h-4" />
                    <span>Generate Music</span>
                  </>
                )}
              </button>
            </form>

            <div className="lg:col-span-7 rounded-2xl border border-[var(--ng-border)] bg-[var(--ng-surface)] p-5 flex flex-col justify-center min-h-[320px]">
              {musicLoading ? (
                <div className="flex-1 flex flex-col items-center justify-center gap-3.5 text-sm text-[var(--ng-text-muted)] py-12">
                  <NextgenEnergyOrb size={64} label="Composing music" />
                  <span>Composing audio track with Lyria...</span>
                </div>
              ) : musicError ? (
                renderProviderOrBillingError(musicError)
              ) : musicResult ? (
                <div className="space-y-4">
                  <div className="rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-mono text-[var(--ng-cyan)]">
                        {musicResult.modelId}
                      </span>
                      <a
                        href={musicResult.audioDataUrl}
                        download={`nextgen-track-${Date.now()}.mp3`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--ng-border)] bg-[var(--ng-surface)] text-xs font-medium text-[var(--ng-text)]"
                      >
                        <Download className="w-3.5 h-3.5 text-[var(--ng-cyan)]" />
                        <span>Download Audio</span>
                      </a>
                    </div>
                    <audio controls src={musicResult.audioDataUrl} className="w-full" />
                  </div>
                  {musicResult.lyrics && (
                    <div className="rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] p-4 space-y-1.5">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ng-text-soft)]">
                        Lyrics &amp; Track Notes
                      </h3>
                      <pre className="text-xs text-[var(--ng-text)] whitespace-pre-wrap font-sans leading-relaxed">
                        {musicResult.lyrics}
                      </pre>
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-center space-y-2 text-sm text-[var(--ng-text-muted)]">
                  <Music className="w-10 h-10 mx-auto text-[var(--ng-cyan)] opacity-70" />
                  <p>Generated Lyria audio tracks and lyrics appear here.</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: VIDEO & ANIMATE */}
        {tab === 'video' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <form
              onSubmit={(e) => void handleGenerateVideo(e)}
              className="lg:col-span-5 rounded-2xl border border-[var(--ng-border)] bg-[var(--ng-surface)] p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display font-semibold text-base text-[var(--ng-text)]">
                  Generate &amp; Animate Video
                </h2>
                <span className="text-[11px] font-mono text-[var(--ng-cyan)]">
                  gemini-omni-1.2-flash
                </span>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--ng-text-muted)] mb-1.5">
                  Motion / Scene Prompt
                </label>
                <textarea
                  rows={4}
                  value={videoPrompt}
                  onChange={(e) => setVideoPrompt(e.target.value)}
                  placeholder="Describe the camera motion and scene, or upload a still image below to animate it..."
                  className="w-full rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] p-3 text-sm text-[var(--ng-text)] focus:outline-none focus:border-[var(--ng-border-strong)]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--ng-text-muted)] mb-1">
                  Aspect Ratio
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(['16:9', '9:16'] as const).map((ar) => (
                    <button
                      key={ar}
                      type="button"
                      onClick={() => setVideoAspect(ar)}
                      className={`h-10 rounded-xl border text-xs font-medium cursor-pointer ${
                        videoAspect === ar
                          ? 'border-[var(--ng-border-strong)] bg-[var(--ng-accent-soft)] text-[var(--ng-text)]'
                          : 'border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-[var(--ng-text-muted)]'
                      }`}
                    >
                      {ar === '16:9' ? '16:9 Widescreen' : '9:16 Vertical'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--ng-text-muted)] mb-1.5">
                  Optional Image to Animate
                </label>
                {videoRef ? (
                  <div className="flex items-center gap-3 p-2 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)]">
                    <img
                      src={videoRef.preview}
                      alt={videoRef.name}
                      className="w-12 h-12 rounded-lg object-cover"
                    />
                    <span className="text-xs text-[var(--ng-text)] truncate flex-1">
                      {videoRef.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => setVideoRef(null)}
                      aria-label="Remove video reference image"
                      className="p-1.5 rounded-lg text-[var(--ng-text-muted)] hover:text-[var(--ng-danger)] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <label className="flex items-center justify-center gap-2 h-11 px-3 rounded-xl border border-dashed border-[var(--ng-border)] hover:border-[var(--ng-border-strong)] bg-[var(--ng-bg-elevated)] text-xs text-[var(--ng-text-muted)] cursor-pointer">
                    <Upload className="w-4 h-4 text-[var(--ng-cyan)]" />
                    <span>Upload photo to animate into video</span>
                    <input
                      type="file"
                      accept=".png,.jpg,.jpeg,.webp"
                      className="hidden"
                      onChange={(e) => void pickImageRef(e.target.files?.[0], setVideoRef)}
                    />
                  </label>
                )}
              </div>

              <button
                type="submit"
                disabled={!videoPrompt.trim() || videoLoading || isOffline}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                {videoLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Rendering Video (up to ~3m)...</span>
                  </>
                ) : (
                  <>
                    <Film className="w-4 h-4" />
                    <span>{videoRef ? 'Animate Image' : 'Generate Video'}</span>
                  </>
                )}
              </button>
            </form>

            <div className="lg:col-span-7 rounded-2xl border border-[var(--ng-border)] bg-[var(--ng-surface)] p-5 flex flex-col justify-center min-h-[320px]">
              {videoLoading ? (
                <div className="flex-1 flex flex-col items-center justify-center gap-3.5 text-sm text-[var(--ng-text-muted)] py-12">
                  <NextgenEnergyOrb size={64} label="Rendering video" />
                  <span>Rendering video frames...</span>
                </div>
              ) : videoError ? (
                renderProviderOrBillingError(videoError)
              ) : videoResult ? (
                <div className="space-y-3">
                  <video
                    controls
                    playsInline
                    loop
                    src={videoResult.videoDataUrl}
                    className="w-full max-h-[460px] rounded-xl border border-[var(--ng-border)] bg-black"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono text-[var(--ng-cyan)]">
                      {videoResult.modelId} · {videoAspect}
                    </span>
                    <a
                      href={videoResult.videoDataUrl}
                      download={`nextgen-video-${Date.now()}.mp4`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-xs font-medium text-[var(--ng-text)]"
                    >
                      <Download className="w-3.5 h-3.5 text-[var(--ng-cyan)]" />
                      <span>Download Video</span>
                    </a>
                  </div>
                </div>
              ) : (
                <div className="text-center space-y-2 text-sm text-[var(--ng-text-muted)]">
                  <Film className="w-10 h-10 mx-auto text-[var(--ng-cyan)] opacity-70" />
                  <p>Generated or animated videos play here.</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 5: AUDIO TRANSCRIBE */}
        {tab === 'transcribe' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-5 rounded-2xl border border-[var(--ng-border)] bg-[var(--ng-surface)] p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display font-semibold text-base text-[var(--ng-text)]">
                  Transcribe Audio
                </h2>
                <span className="text-[11px] font-mono text-[var(--ng-cyan)]">
                  {transModelUsed}
                </span>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--ng-text-muted)] mb-1.5">
                  Optional Transcription Instruction
                </label>
                <input
                  type="text"
                  value={transPrompt}
                  onChange={(e) => setTransPrompt(e.target.value)}
                  placeholder="e.g., Include timestamps or translate speech to Spanish"
                  className="w-full h-10 px-3 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-xs text-[var(--ng-text)] focus:outline-none focus:border-[var(--ng-border-strong)]"
                />
              </div>

              <button
                type="button"
                onClick={() => void toggleTranscribeRecord()}
                disabled={transLoading || isOffline}
                className={`w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-50 ${
                  transRecording
                    ? 'bg-[var(--ng-danger)] text-white'
                    : 'bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)]'
                }`}
              >
                {transRecording ? (
                  <>
                    <MicOff className="w-4 h-4" />
                    <span>Stop Recording ({transSeconds}s)</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-4 h-4" />
                    <span>Record Microphone</span>
                  </>
                )}
              </button>

              <label className="flex items-center justify-center gap-2 h-11 px-3 rounded-xl border border-dashed border-[var(--ng-border)] hover:border-[var(--ng-border-strong)] bg-[var(--ng-bg-elevated)] text-xs text-[var(--ng-text-muted)] cursor-pointer">
                <Upload className="w-4 h-4 text-[var(--ng-cyan)]" />
                <span>Or upload audio (.mp3, .wav, .webm, .ogg, .m4a)</span>
                <input
                  type="file"
                  accept="audio/*,.mp3,.wav,.webm,.ogg,.m4a"
                  className="hidden"
                  onChange={(e) => void handleTranscribeFileUpload(e)}
                />
              </label>
            </div>

            <div className="lg:col-span-7 rounded-2xl border border-[var(--ng-border)] bg-[var(--ng-surface)] p-5 flex flex-col justify-between min-h-[280px] space-y-4">
              {transLoading ? (
                <div className="flex-1 flex flex-col items-center justify-center gap-3 text-sm text-[var(--ng-text-muted)] py-8">
                  <NextgenEnergyOrb size={56} label="Transcribing audio" />
                  <span>Transcribing audio with Gemini...</span>
                </div>
              ) : transError ? (
                renderProviderOrBillingError(transError)
              ) : transResult ? (
                <div className="space-y-3 flex-1 flex flex-col">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[var(--ng-text-soft)]">
                      Transcript
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      {speechOutputSupported && (
                        <button
                          type="button"
                          onClick={() => speakText(transResult)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--ng-border)] text-xs text-[var(--ng-text)] cursor-pointer"
                        >
                          <Volume2 className="w-3.5 h-3.5 text-[var(--ng-cyan)]" />
                          <span>Read Aloud</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(transResult);
                            setTransCopied(true);
                            setTimeout(() => setTransCopied(false), 1600);
                          } catch {
                            addToast('error', 'Clipboard copy was blocked by browser permissions.');
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--ng-border)] text-xs text-[var(--ng-text)] cursor-pointer"
                      >
                        {transCopied ? (
                          <Check className="w-3.5 h-3.5 text-[var(--ng-success)]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{transCopied ? 'Copied' : 'Copy'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isOffline}
                        onClick={() => {
                          setSection('chat');
                          void sendChatTurn({ prompt: transResult });
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--ng-accent)] text-[var(--ng-accent-fg)] text-xs font-semibold cursor-pointer disabled:opacity-40"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Send to Chat</span>
                      </button>
                    </div>
                  </div>
                  <div className="flex-1 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] p-4 text-sm text-[var(--ng-text)] whitespace-pre-wrap leading-relaxed">
                    {transResult}
                  </div>
                </div>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center text-center space-y-2 text-sm text-[var(--ng-text-muted)]">
                  <Mic className="w-10 h-10 text-[var(--ng-cyan)] opacity-70" />
                  <p>Record from your microphone or upload an audio clip to transcribe it.</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 6: LIVE VOICE */}
        {tab === 'live' && (
          <div className="rounded-2xl border border-[var(--ng-border)] bg-[var(--ng-surface)] p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-semibold text-base text-[var(--ng-text)]">
                  Real-Time Voice Conversation
                </h2>
                <p className="text-xs text-[var(--ng-text-muted)]">
                  Bidirectional low-latency audio streaming via{' '}
                  <span className="font-mono text-[var(--ng-cyan)]">gemini-3.8-live</span>
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <select
                  aria-label="Live voice preset"
                  disabled={liveStatus === 'connected' || liveStatus === 'connecting'}
                  value={liveVoice}
                  onChange={(e) => setLiveVoice(e.target.value as (typeof LIVE_VOICES)[number])}
                  className="h-10 px-3 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-xs text-[var(--ng-text)] disabled:opacity-50"
                >
                  {LIVE_VOICES.map((v) => (
                    <option key={v} value={v}>
                      Voice: {v}
                    </option>
                  ))}
                </select>

                {liveStatus === 'connected' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setLiveMicMuted((m) => !m)}
                      className={`h-10 px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                        liveMicMuted
                          ? 'border-[var(--ng-danger)] bg-[var(--ng-danger-soft)] text-[var(--ng-danger)]'
                          : 'border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-[var(--ng-text)]'
                      }`}
                    >
                      {liveMicMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                      <span>{liveMicMuted ? 'Muted' : 'Mic Live'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => stopLiveSession(false)}
                      className="h-10 px-4 rounded-xl bg-[var(--ng-danger)] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <PhoneOff className="w-4 h-4" />
                      <span>End Call</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={liveStatus === 'connecting' || isOffline}
                    onClick={() => void startLiveSession()}
                    className="h-10 px-4 rounded-xl bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {liveStatus === 'connecting' ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Connecting...</span>
                      </>
                    ) : (
                      <>
                        <PhoneCall className="w-4 h-4" />
                        <span>Start Live Voice</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            {liveError && renderProviderOrBillingError(liveError)}

            <div className="rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] p-4 min-h-[220px] max-h-[360px] overflow-y-auto ng-scrollbar space-y-2.5">
              {liveTurns.length === 0 ? (
                <p className="text-xs text-[var(--ng-text-soft)] text-center py-12">
                  {liveStatus === 'connected'
                    ? 'Listening — speak naturally or send a text cue below.'
                    : 'Press Start Live Voice to begin a real-time spoken conversation, or use the free Voice Studio tab for browser speech input & Read Aloud.'}
                </p>
              ) : (
                liveTurns.map((t) => (
                  <div
                    key={t.id}
                    className={`rounded-xl px-3 py-2 text-xs leading-relaxed ${
                      t.speaker === 'You'
                        ? 'bg-[var(--ng-accent-soft)] border border-[var(--ng-border-strong)] text-[var(--ng-text)] ml-8'
                        : 'bg-[var(--ng-surface)] border border-[var(--ng-border)] text-[var(--ng-text)] mr-8'
                    }`}
                  >
                    <p className="font-semibold text-[10px] uppercase tracking-wider text-[var(--ng-text-soft)] mb-0.5">
                      {t.speaker}
                    </p>
                    <p>{t.text}</p>
                  </div>
                ))
              )}
            </div>

            <form onSubmit={sendLiveTextTurn} className="flex gap-2">
              <input
                type="text"
                disabled={liveStatus !== 'connected'}
                value={liveTextInput}
                onChange={(e) => setLiveTextInput(e.target.value)}
                placeholder={
                  liveStatus === 'connected'
                    ? 'Optional: type a quick prompt into the live voice session...'
                    : 'Connect Live Voice first to send cues'
                }
                className="flex-1 h-10 px-3 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-xs text-[var(--ng-text)] focus:outline-none disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={liveStatus !== 'connected' || !liveTextInput.trim()}
                className="h-10 px-4 rounded-xl bg-[var(--ng-accent)] text-[var(--ng-accent-fg)] text-xs font-semibold cursor-pointer disabled:opacity-40"
              >
                Send
              </button>
            </form>
          </div>
        )}
    </PageContainer>
  );
}
