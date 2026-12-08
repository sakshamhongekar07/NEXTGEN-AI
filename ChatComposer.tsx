import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  BookOpen,
  ChevronDown,
  EyeOff,
  FileText,
  FolderKanban,
  Globe,
  GraduationCap,
  Image as ImageIcon,
  Loader2,
  Lock,
  LogIn,
  MapPin,
  Mic,
  MicOff,
  Paperclip,
  Plus,
  RefreshCw,
  Sparkles,
  Square,
  UserCheck,
  UserCog,
  Wand2,
  WifiOff,
  X,
} from 'lucide-react';
import { AI_TOOLS } from '../../config/models.ts';
import { useWorkspace } from '../../contexts/AppContext.tsx';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useConnectivity } from '../../contexts/ConnectivityContext.tsx';
import { transcribeAudioBlob } from '../../services/apiClient.ts';
import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_PROVIDER,
  MAX_ATTACHMENTS_PER_MESSAGE,
  type AttachmentInput,
  type ChatRoleId,
  type PromptSnippet,
} from '../../shared/chatTypes.ts';
import { CHAT_ROLE_PRESETS } from '../../utils/aiLogic.ts';
import {
  GUEST_LIMIT_REACHED_TEXT,
  GUEST_LOCKED_LABEL,
  consumeGuestDailyMessage,
  formatGuestRemainingLabel,
  getRemainingGuestMessages,
  subscribeGuestUsage,
} from '../../utils/guestMode.ts';
import { validateAttachmentMeta } from '../../utils/validation.ts';
import {
  findVerifiedFreeTextModel,
  findVerifiedFreeVisionModel,
} from '../../utils/modelCatalog.ts';
import {
  applySnippetTemplate,
  filterPromptSnippets,
  parseSlashTrigger,
} from '../../utils/workspaceExpansionLogic.ts';
import { PromptLibraryModal } from './PromptLibraryModal.tsx';

function readBrowserLocation(): Promise<{ latitude: number; longitude: number } | undefined> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve(undefined);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        }),
      () => resolve(undefined),
      { enableHighAccuracy: false, timeout: 3500 }
    );
  });
}

interface BrowserSpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
}

export const ChatComposer = memo(function ChatComposer() {
  const {
    models,
    providers,
    selectedProvider,
    selectedModelId,
    activeToolId,
    setActiveToolId,
    rolePreset,
    setRolePreset,
    groundingSearch,
    setGroundingSearch,
    groundingMaps,
    setGroundingMaps,
    temporaryMode,
    setTemporaryMode,
    projects,
    activeProjectId,
    setActiveProjectId,
    personas,
    activePersonaId,
    setActivePersonaId,
    promptSnippets,
    incrementSnippetUsage,
    openSettingsTab,
    pendingAttachments,
    setPendingAttachments,
    composerDraft: input,
    setComposerDraft: setInput,
    addAnalyzedFile,
    sendChatTurn,
    stopGeneration,
    isStreaming,
    setModelPickerOpen,
    addToast,
  } = useWorkspace();
  const { isGuest, openSignInModal } = useAuth();
  const { isOffline, isChecking: checkingConnection, retryConnection } = useConnectivity();

  const [uploadingFile, setUploadingFile] = useState(false);
  const [recordingMic, setRecordingMic] = useState(false);
  const [transcribingMic, setTranscribingMic] = useState(false);
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const [promptLibraryOpen, setPromptLibraryOpen] = useState(false);
  const [slashDismissed, setSlashDismissed] = useState(false);
  const [slashIndex, setSlashIndex] = useState(0);
  const [preservedRetryError, setPreservedRetryError] = useState<string | null>(null);
  const [remainingGuestMessages, setRemainingGuestMessages] = useState<number>(() =>
    getRemainingGuestMessages()
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const plusMenuRef = useRef<HTMLDivElement | null>(null);
  const plusButtonRef = useRef<HTMLButtonElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const speechRecRef = useRef<BrowserSpeechRecognition | null>(null);
  const recordedChunksRef = useRef<BlobPart[]>([]);

  const slashTrigger = parseSlashTrigger(input);
  const matchingSnippets = slashTrigger.active
    ? filterPromptSnippets(promptSnippets, slashTrigger.query)
    : [];
  const slashMenuVisible = slashTrigger.active && !slashDismissed;

  const adjustTextareaHeight = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    // Grow cleanly up to ~6 lines (156px), then scroll
    el.style.height = `${Math.min(el.scrollHeight, 156)}px`;
  }, []);

  useEffect(() => {
    adjustTextareaHeight();
  }, [input, adjustTextareaHeight]);

  useEffect(() => {
    setSlashIndex(0);
    if (!input.startsWith('/')) {
      setSlashDismissed(false);
    }
  }, [input]);

  useEffect(() => {
    if (!plusMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        plusMenuRef.current &&
        !plusMenuRef.current.contains(target) &&
        plusButtonRef.current &&
        !plusButtonRef.current.contains(target)
      ) {
        setPlusMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPlusMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [plusMenuOpen]);

  useEffect(() => {
    return () => {
      speechRecRef.current?.stop();
    };
  }, []);

  const handleEnhancePrompt = () => {
    setPlusMenuOpen(false);
    if (!input.trim()) {
      addToast('info', 'Type a prompt draft first to enhance it.');
      return;
    }
    const enhanced = `Act as an expert AI consultant and specialist. ${input.trim()}\n\nRequirements & Guidelines:\n1. Provide a rigorous, production-grade, and thorough response.\n2. Outline key edge cases, failure modes, and best practices.\n3. Include a concise executive summary followed by concrete actionable steps.`;
    setInput(enhanced);
    addToast('success', 'Prompt enhanced with structured instructions.');
    window.setTimeout(() => {
      adjustTextareaHeight();
      textareaRef.current?.focus();
    }, 10);
  };

  const handleSelectSlashSnippet = (snippet: PromptSnippet) => {
    setInput(applySnippetTemplate(snippet.content));
    setSlashDismissed(false);
    void incrementSnippetUsage(snippet.id);
    window.setTimeout(() => {
      adjustTextareaHeight();
      textareaRef.current?.focus();
    }, 10);
  };

  useEffect(() => {
    setRemainingGuestMessages(getRemainingGuestMessages());
    return subscribeGuestUsage(() => setRemainingGuestMessages(getRemainingGuestMessages()));
  }, []);

  const guestLimitReached = isGuest && remainingGuestMessages <= 0;

  const verifiedFreeVisionModel = React.useMemo(
    () => findVerifiedFreeVisionModel(models, providers, selectedProvider, selectedModelId),
    [models, providers, selectedProvider, selectedModelId]
  );
  const verifiedFreeTextModel = React.useMemo(
    () => findVerifiedFreeTextModel(models, providers, selectedProvider, selectedModelId),
    [models, providers, selectedProvider, selectedModelId]
  );

  const activeModel = isGuest
    ? models.find((m) => m.provider === DEFAULT_PROVIDER && m.id === DEFAULT_GEMINI_MODEL)
    : models.find((m) => m.provider === selectedProvider && m.id === selectedModelId);
  const activeTool = AI_TOOLS.find((t) => t.id === activeToolId);
  const isGemini = isGuest ? true : selectedProvider === 'gemini';
  const studyModeActive = activeToolId === 'research';
  const hasActivePlusOptions =
    temporaryMode ||
    (isGemini && !isGuest && (groundingSearch || groundingMaps)) ||
    activeToolId !== 'chat' ||
    recordingMic ||
    uploadingFile;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;

    if (pendingAttachments.length + files.length > MAX_ATTACHMENTS_PER_MESSAGE) {
      addToast('error', `You can attach up to ${MAX_ATTACHMENTS_PER_MESSAGE} files per message.`);
      return;
    }

    setUploadingFile(true);
    try {
      for (const file of files) {
        const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(file.name);
        if (isImage && !verifiedFreeVisionModel) {
          addToast('error', 'Needs a vision model. Please connect a vision-capable free model.');
          continue;
        }
        if (!isImage && !verifiedFreeTextModel) {
          addToast('error', 'No model is connected yet.');
          continue;
        }

        const precheck = validateAttachmentMeta(file.name, file.type, file.size);
        if (!precheck.ok) {
          addToast('error', precheck.error || 'Unsupported file.');
          continue;
        }
        const analyzed = await addAnalyzedFile(file);
        setPendingAttachments((prev) => [...prev, analyzed]);
      }
    } catch (err) {
      addToast(
        'error',
        err instanceof Error ? err.message : 'Unable to process uploaded file.'
      );
    } finally {
      setUploadingFile(false);
    }
  };

  const toggleMicDictation = async () => {
    setPlusMenuOpen(false);
    if (recordingMic) {
      speechRecRef.current?.stop();
      speechRecRef.current = null;
      mediaRecorderRef.current?.stop();
      setRecordingMic(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const SpeechRecCtor = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (SpeechRecCtor) {
      try {
        const rec = new SpeechRecCtor();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = typeof navigator !== 'undefined' ? navigator.language || 'en-US' : 'en-US';
        const baseText = input.trim();

        rec.onresult = (event) => {
          let spoken = '';
          for (let i = 0; i < event.results.length; i += 1) {
            spoken += event.results[i][0].transcript;
          }
          const combined = baseText ? `${baseText} ${spoken.trim()}` : spoken.trim();
          setInput(combined);
          window.setTimeout(() => adjustTextareaHeight(), 0);
        };
        rec.onerror = (ev) => {
          setRecordingMic(false);
          speechRecRef.current = null;
          if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
            addToast('error', 'Microphone permission was denied. Enable mic access to dictate.');
          } else if (ev.error === 'audio-capture') {
            addToast('error', 'No microphone was detected on this device.');
          } else if (ev.error === 'no-speech') {
            addToast('info', 'No speech detected. Try speaking again.');
          } else if (ev.error && ev.error !== 'aborted') {
            addToast('error', `Voice dictation stopped (${ev.error}).`);
          }
        };
        rec.onend = () => {
          setRecordingMic(false);
          speechRecRef.current = null;
        };

        speechRecRef.current = rec;
        rec.start();
        setRecordingMic(true);
        return;
      } catch {
        speechRecRef.current = null;
      }
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      addToast('error', 'Microphone recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      recordedChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recordedChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        if (blob.size < 400) {
          addToast('info', 'Recording was too short or silent to transcribe.');
          return;
        }
        setTranscribingMic(true);
        void transcribeAudioBlob(blob)
          .then(({ transcript }) => {
            setInput((prev: string) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
            window.setTimeout(() => {
              adjustTextareaHeight();
              textareaRef.current?.focus();
            }, 10);
            addToast('success', 'Voice note transcribed with Gemini 3.5 Transcribe.');
          })
          .catch((err) => {
            addToast(
              'error',
              err instanceof Error ? err.message : 'Audio transcription failed.'
            );
          })
          .finally(() => {
            setTranscribingMic(false);
          });
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecordingMic(true);
    } catch {
      addToast('error', 'Microphone permission was denied or unavailable.');
    }
  };

  const dispatchPromptTurn = async (promptText: string, attachments: AttachmentInput[] = []) => {
    if (isStreaming || uploadingFile || transcribingMic) return false;
    if (!promptText.trim() && attachments.length === 0) return false;
    if (isOffline) {
      addToast('info', 'Connect to the internet to send messages.');
      return false;
    }

    if (isGuest) {
      const quota = consumeGuestDailyMessage();
      setRemainingGuestMessages(quota.remaining);
      if (!quota.allowed) {
        addToast('info', GUEST_LIMIT_REACHED_TEXT);
        openSignInModal();
        return false;
      }
    }

    let userLocation: { latitude: number; longitude: number } | undefined;
    if (!isGuest && isGemini && groundingMaps) {
      userLocation = await readBrowserLocation();
    }

    const result = await sendChatTurn({
      prompt: promptText,
      attachments: isGuest ? [] : attachments,
      toolId: activeToolId,
      rolePreset,
      grounding:
        !isGuest && isGemini && (groundingSearch || groundingMaps)
          ? {
              googleSearch: groundingSearch,
              googleMaps: groundingMaps,
              userLocation,
            }
          : undefined,
    });

    if (!result.ok && result.connectivityError) {
      setInput(promptText);
      if (attachments.length > 0) {
        setPendingAttachments(attachments);
      }
      setPreservedRetryError(result.error || 'Unable to send message due to connection failure.');
      window.setTimeout(() => adjustTextareaHeight(), 10);
      return false;
    }
    return true;
  };

  const handleSubmit = async () => {
    if (guestLimitReached) return;
    if (isStreaming || uploadingFile || transcribingMic) return;
    if (!input.trim() && pendingAttachments.length === 0) return;
    if (isOffline) {
      addToast('info', 'Connect to the internet to send messages.');
      return;
    }

    const promptText = input;
    const attachments: AttachmentInput[] = [...pendingAttachments];
    setPreservedRetryError(null);
    setInput('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }

    await dispatchPromptTurn(promptText, attachments);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (slashMenuVisible) {
      if (e.key === 'ArrowDown' && matchingSnippets.length > 0) {
        e.preventDefault();
        setSlashIndex((i) => (i + 1) % matchingSnippets.length);
        return;
      }
      if (e.key === 'ArrowUp' && matchingSnippets.length > 0) {
        e.preventDefault();
        setSlashIndex((i) => (i - 1 + matchingSnippets.length) % matchingSnippets.length);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setSlashDismissed(true);
        return;
      }
      if (e.key === 'Enter' && !e.shiftKey && matchingSnippets[slashIndex]) {
        e.preventDefault();
        handleSelectSlashSnippet(matchingSnippets[slashIndex]);
        return;
      }
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit();
    }
  };

  const canSend =
    !guestLimitReached &&
    !isOffline &&
    !uploadingFile &&
    !transcribingMic &&
    (Boolean(input.trim()) || pendingAttachments.length > 0);

  return (
    <div className="border-t border-[var(--ng-border)] bg-[var(--ng-bg-elevated)]/95 px-3 sm:px-4 py-2.5 sm:py-3 shrink-0">
      <div className="max-w-[720px] mx-auto space-y-2">
        {/* Guest Daily Quota Limit Reached Banner */}
        {isGuest && guestLimitReached && (
          <div
            data-testid="guest-limit-reached-banner"
            className="rounded-xl border border-[var(--ng-warning)]/45 bg-[var(--ng-warning-soft)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ng-text)]"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Lock className="w-3.5 h-3.5 text-[var(--ng-warning)] shrink-0" />
              <span>{GUEST_LIMIT_REACHED_TEXT}</span>
            </div>
            <button
              type="button"
              data-testid="guest-limit-sign-in-btn"
              onClick={openSignInModal}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign in</span>
            </button>
          </div>
        )}

        {/* Offline or Preserved Retry Draft Banner */}
        {isOffline ? (
          <div className="rounded-xl border border-[var(--ng-danger)]/40 bg-[var(--ng-danger-soft)] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ng-text)]">
            <div className="flex items-center gap-2">
              <WifiOff className="w-3.5 h-3.5 text-[var(--ng-danger)] shrink-0" />
              <span>Connect to the internet to send messages.</span>
            </div>
            <button
              type="button"
              disabled={checkingConnection}
              onClick={() => void retryConnection()}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--ng-bg-elevated)] border border-[var(--ng-border-strong)] text-xs font-semibold text-[var(--ng-text)] cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3 h-3 ${checkingConnection ? 'animate-spin' : ''}`} />
              <span>{checkingConnection ? 'Checking...' : 'Retry Connection'}</span>
            </button>
          </div>
        ) : (
          preservedRetryError && (
            <div className="rounded-xl border border-[var(--ng-warning)]/45 bg-[var(--ng-warning-soft)] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ng-text)]">
              <span>{preservedRetryError} Your message draft was preserved.</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleSubmit()}
                  className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--ng-accent)] text-[var(--ng-accent-fg)] text-xs font-semibold cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Retry Send</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreservedRetryError(null)}
                  aria-label="Dismiss draft error"
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center text-[var(--ng-text-soft)] hover:text-[var(--ng-text)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )
        )}

        {/* Compact Model + Persona + Active State Chip Row */}
        <div
          data-testid="composer-chip-row"
          className="flex items-center gap-1.5 flex-nowrap sm:flex-wrap overflow-x-auto ng-scrollbar pb-0.5"
        >
          {/* Active Model Chip (locked to default model in Guest Mode) */}
          <button
            type="button"
            onClick={() => (isGuest ? openSignInModal() : setModelPickerOpen(true))}
            aria-label={isGuest ? `Default model (${GUEST_LOCKED_LABEL})` : 'Select AI model (Alt+M)'}
            title={isGuest ? `Default model — ${GUEST_LOCKED_LABEL}` : 'Switch AI model (Alt+M)'}
            data-testid="composer-model-chip"
            className="min-h-[44px] sm:min-h-[34px] max-w-[210px] sm:max-w-[235px] px-2.5 inline-flex items-center gap-1.5 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] text-xs font-medium text-[var(--ng-text)] transition-colors cursor-pointer ng-press shrink-0"
          >
            <span className="w-2 h-2 rounded-full bg-[var(--ng-cyan)] shrink-0" aria-hidden="true" />
            <span className="truncate">{activeModel?.name || DEFAULT_GEMINI_MODEL}</span>
            {isGuest ? (
              <Lock className="w-3 h-3 text-[var(--ng-text-soft)] shrink-0" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-[var(--ng-text-soft)] shrink-0" />
            )}
          </button>

          {/* Role Preset Chip (General / Coding / etc.) */}
          <label className="min-h-[44px] sm:min-h-[34px] px-2.5 inline-flex items-center gap-1.5 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] text-xs text-[var(--ng-text-muted)] transition-colors shrink-0">
            <UserCheck className="w-3.5 h-3.5 text-[var(--ng-cyan)] shrink-0" />
            <select
              aria-label="Assistant role preset"
              value={rolePreset}
              onChange={(e) => setRolePreset(e.target.value as ChatRoleId)}
              className="bg-transparent text-xs font-medium text-[var(--ng-text)] focus:outline-none cursor-pointer pr-1 min-h-[32px]"
            >
              {CHAT_ROLE_PRESETS.map((role) => (
                <option key={role.id} value={role.id} className="bg-[var(--ng-surface)]">
                  {role.shortLabel}
                </option>
              ))}
            </select>
          </label>

          {/* Custom AI Persona Chip (No Persona / custom) */}
          <label className="min-h-[44px] sm:min-h-[34px] px-2.5 inline-flex items-center gap-1.5 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] text-xs text-[var(--ng-text-muted)] transition-colors shrink-0">
            <UserCog className="w-3.5 h-3.5 text-[var(--ng-cyan)] shrink-0" />
            <select
              aria-label="Custom AI persona"
              value={activePersonaId ?? ''}
              onChange={(e) => setActivePersonaId(e.target.value || null)}
              className="bg-transparent text-xs font-medium text-[var(--ng-text)] focus:outline-none cursor-pointer max-w-[125px] min-h-[32px]"
            >
              <option value="">No Persona</option>
              {personas.map((persona) => (
                <option key={persona.id} value={persona.id} className="bg-[var(--ng-surface)]">
                  {persona.name}
                </option>
              ))}
            </select>
          </label>

          {/* Prompt Library Quick Access Chip */}
          <button
            type="button"
            onClick={() => setPromptLibraryOpen(true)}
            data-testid="composer-prompt-library-btn"
            aria-label="Open Prompt Library"
            title="Browse categorized prompt templates"
            className="min-h-[44px] sm:min-h-[34px] px-2.5 inline-flex items-center gap-1.5 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] text-xs font-medium text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] transition-colors cursor-pointer ng-press whitespace-nowrap shrink-0"
          >
            <BookOpen className="w-3.5 h-3.5 text-[var(--ng-cyan)] shrink-0" />
            <span>Prompts</span>
          </button>

          {/* Active Feature Indicator Chips (tap to clear) */}
          {temporaryMode && (
            <button
              type="button"
              onClick={() => setTemporaryMode(false)}
              title="Temporary Chat is ON (click to disable)"
              className="ng-chip-enter min-h-[44px] sm:min-h-[34px] px-2.5 inline-flex items-center gap-1 rounded-xl border border-[var(--ng-cyan)]/50 bg-[var(--ng-cyan-soft)] text-xs font-medium text-[var(--ng-cyan)] cursor-pointer whitespace-nowrap shrink-0"
            >
              <EyeOff className="w-3 h-3 shrink-0" />
              <span>Temp Chat</span>
              <X className="w-3 h-3 opacity-80" />
            </button>
          )}

          {isGemini && groundingSearch && (
            <button
              type="button"
              onClick={() => setGroundingSearch(false)}
              title="Google Search grounding ON (click to disable)"
              className="ng-chip-enter min-h-[44px] sm:min-h-[34px] px-2.5 inline-flex items-center gap-1 rounded-xl border border-[var(--ng-cyan)]/50 bg-[var(--ng-cyan-soft)] text-xs font-medium text-[var(--ng-cyan)] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Globe className="w-3 h-3 shrink-0" />
              <span>Search</span>
              <X className="w-3 h-3 opacity-80" />
            </button>
          )}

          {isGemini && groundingMaps && (
            <button
              type="button"
              onClick={() => setGroundingMaps(false)}
              title="Google Maps grounding ON (click to disable)"
              className="ng-chip-enter min-h-[44px] sm:min-h-[34px] px-2.5 inline-flex items-center gap-1 rounded-xl border border-[var(--ng-cyan)]/50 bg-[var(--ng-cyan-soft)] text-xs font-medium text-[var(--ng-cyan)] cursor-pointer whitespace-nowrap shrink-0"
            >
              <MapPin className="w-3 h-3 shrink-0" />
              <span>Maps</span>
              <X className="w-3 h-3 opacity-80" />
            </button>
          )}

          {activeTool && activeTool.id !== 'chat' && (
            <button
              type="button"
              onClick={() => setActiveToolId('chat')}
              title={`${activeTool.shortName} active (click to clear)`}
              className="ng-chip-enter min-h-[44px] sm:min-h-[34px] px-2.5 inline-flex items-center gap-1 rounded-xl border border-[var(--ng-border-strong)] bg-[var(--ng-accent-soft)] text-xs font-medium text-[var(--ng-text)] cursor-pointer whitespace-nowrap shrink-0"
            >
              {studyModeActive ? (
                <GraduationCap className="w-3 h-3 text-[var(--ng-cyan)] shrink-0" />
              ) : (
                <Sparkles className="w-3 h-3 text-[var(--ng-cyan)] shrink-0" />
              )}
              <span>{studyModeActive ? 'Study Mode' : activeTool.shortName}</span>
              <X className="w-3 h-3 opacity-80" />
            </button>
          )}

          {recordingMic && (
            <button
              type="button"
              onClick={() => void toggleMicDictation()}
              className="ng-chip-enter min-h-[44px] sm:min-h-[34px] px-2.5 inline-flex items-center gap-1.5 rounded-xl border border-[var(--ng-danger)] bg-[var(--ng-danger-soft)] text-xs font-semibold text-[var(--ng-danger)] cursor-pointer"
            >
              <MicOff className="w-3.5 h-3.5" />
              <span>Stop Voice</span>
            </button>
          )}

          {transcribingMic && (
            <span className="min-h-[34px] px-2.5 inline-flex items-center gap-1.5 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] text-xs text-[var(--ng-cyan)]">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Transcribing...</span>
            </span>
          )}
        </div>

        {/* Pending Attachments */}
        {pendingAttachments.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {pendingAttachments.map((att) => (
              <div
                key={att.id}
                className="ng-chip-enter inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] text-xs text-[var(--ng-text)] max-w-[240px]"
              >
                {att.kind === 'image' && att.previewUrl ? (
                  <img
                    src={att.previewUrl}
                    alt={att.name}
                    className="w-6 h-6 rounded object-cover shrink-0"
                  />
                ) : att.kind === 'image' ? (
                  <ImageIcon className="w-4 h-4 text-[var(--ng-cyan)] shrink-0" />
                ) : (
                  <FileText className="w-4 h-4 text-[var(--ng-cyan)] shrink-0" />
                )}
                <span className="truncate">{att.name}</span>
                {att.shortened && (
                  <span
                    data-testid="file-shortened-badge"
                    title="This file was shortened to fit."
                    className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[var(--ng-warning-soft)] text-[var(--ng-warning)] shrink-0"
                  >
                    Shortened
                  </span>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setPendingAttachments((prev) => prev.filter((item) => item.id !== att.id))
                  }
                  aria-label={`Remove ${att.name}`}
                  className="min-w-[44px] min-h-[44px] sm:min-w-[28px] sm:min-h-[28px] -mr-1.5 flex items-center justify-center text-[var(--ng-text-soft)] hover:text-[var(--ng-danger)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Hidden File Input */}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={
            verifiedFreeVisionModel
              ? '.png,.jpg,.jpeg,.webp,.txt,.md,.markdown'
              : '.txt,.md,.markdown'
          }
          className="hidden"
          onChange={handleFileChange}
        />

        {/* Single Clean Composer Input Box */}
        <div
          data-testid="composer-shell"
          className={`relative rounded-2xl border p-1.5 sm:p-2 ng-composer-shell bg-[var(--ng-surface)] ${
            input.trim().length > 0 ? 'ng-composer-typing' : ''
          } ${
            temporaryMode
              ? 'border-[var(--ng-cyan)]'
              : 'border-[var(--ng-border)] focus-within:border-[var(--ng-border-strong)]'
          }`}
        >
          {/* Slash Command Autocomplete Menu (only shown when typing "/") */}
          {slashMenuVisible && (
            <div
              data-testid="slash-command-menu"
              role="listbox"
              aria-label="Slash prompt snippets"
              className="ng-popover-enter absolute bottom-full left-0 right-0 mb-2 rounded-2xl border border-[var(--ng-border-strong)] bg-[var(--ng-bg-elevated)] p-2 z-50"
              style={{ boxShadow: 'var(--ng-shadow-lg)' }}
            >
              <div className="flex items-center justify-between gap-2 px-2 py-1 border-b border-[var(--ng-border)] text-[11px] font-semibold text-[var(--ng-text-muted)]">
                <span>/ Slash Prompts ({matchingSnippets.length}) — Arrows &amp; Enter to insert</span>
                <button
                  type="button"
                  onClick={() => openSettingsTab('personas')}
                  className="text-[var(--ng-cyan)] hover:underline cursor-pointer whitespace-nowrap"
                >
                  Manage
                </button>
              </div>
              {matchingSnippets.length === 0 ? (
                <div className="px-3 py-3 text-xs text-[var(--ng-text-soft)] flex items-center justify-between gap-2">
                  <span>No prompt snippet matched &ldquo;/{slashTrigger.query}&rdquo;.</span>
                  <button
                    type="button"
                    onClick={() => openSettingsTab('personas')}
                    className="text-[var(--ng-cyan)] font-medium hover:underline cursor-pointer"
                  >
                    Create /{slashTrigger.query || 'snippet'}
                  </button>
                </div>
              ) : (
                <div className="max-h-56 overflow-y-auto ng-scrollbar space-y-1 pt-1">
                  {matchingSnippets.map((snippet, idx) => {
                    const active = idx === slashIndex;
                    return (
                      <button
                        key={snippet.id}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => handleSelectSlashSnippet(snippet)}
                        className={`w-full min-h-[44px] text-left px-2.5 py-2 rounded-xl text-xs flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                          active
                            ? 'bg-[var(--ng-accent-soft)] text-[var(--ng-text)]'
                            : 'hover:bg-[var(--ng-surface-2)] text-[var(--ng-text)]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-[var(--ng-cyan)]">
                              /{snippet.slug}
                            </span>
                            <span className="font-semibold truncate">{snippet.title}</span>
                          </div>
                          <p className="text-[11px] text-[var(--ng-text-muted)] truncate mt-0.5">
                            {snippet.content.replace(/\s+/g, ' ')}
                          </p>
                        </div>
                        <span className="text-[10px] px-1.5 py-0.5 rounded-md border border-[var(--ng-border)] text-[var(--ng-text-soft)] shrink-0">
                          {snippet.category}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Subtle "/" hint banner shown ONLY when user begins typing "/" */}
          {input.startsWith('/') && !slashDismissed && (
            <div className="px-2 pb-1 flex items-center justify-between text-[11px] text-[var(--ng-cyan)]">
              <span>Slash mode active — pick a snippet or keep typing</span>
            </div>
          )}

          <div className="flex items-end gap-1.5 sm:gap-2">
            {/* Single Left "+" Button */}
            <div className="relative shrink-0">
              <button
                ref={plusButtonRef}
                type="button"
                onClick={() => setPlusMenuOpen((v) => !v)}
                aria-expanded={plusMenuOpen}
                aria-label="Open composer options"
                title="Attach, Voice, Search, Maps, Temp chat, Study mode & Prompts"
                data-testid="composer-plus-btn"
                className={`relative w-11 h-11 flex items-center justify-center rounded-xl border transition-colors cursor-pointer ng-press ${
                  plusMenuOpen
                    ? 'border-[var(--ng-border-strong)] bg-[var(--ng-accent-soft)] text-[var(--ng-text)]'
                    : 'border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] hover:bg-[var(--ng-surface-2)] text-[var(--ng-text-muted)] hover:text-[var(--ng-text)]'
                }`}
              >
                {uploadingFile ? (
                  <Loader2 className="w-5 h-5 animate-spin text-[var(--ng-cyan)]" />
                ) : (
                  <Plus
                    className={`w-5 h-5 transition-transform duration-150 ${
                      plusMenuOpen ? 'rotate-45' : ''
                    }`}
                  />
                )}
                {hasActivePlusOptions && !uploadingFile && (
                  <span
                    aria-hidden="true"
                    className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[var(--ng-cyan)]"
                  />
                )}
              </button>

              {/* Bottom Sheet (mobile) / Popover (desktop) */}
              {plusMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 bg-black/55 backdrop-blur-[1px] sm:hidden z-40"
                    onClick={() => setPlusMenuOpen(false)}
                    aria-hidden="true"
                  />
                  <div
                    ref={plusMenuRef}
                    role="dialog"
                    aria-label="Composer tools and options"
                    data-testid="composer-plus-menu"
                    className="ng-popover-enter fixed inset-x-0 bottom-0 sm:inset-auto sm:absolute sm:bottom-full sm:left-0 sm:mb-2.5 w-full sm:w-80 rounded-t-3xl sm:rounded-2xl border border-[var(--ng-border-strong)] bg-[var(--ng-bg-elevated)] p-3 sm:p-2.5 z-50 space-y-2 max-h-[78dvh] overflow-y-auto ng-scrollbar"
                    style={{ boxShadow: 'var(--ng-shadow-lg)' }}
                  >
                    {/* Mobile grab handle */}
                    <div className="sm:hidden w-10 h-1 rounded-full bg-[var(--ng-border-strong)] mx-auto mb-1" />

                    <div className="flex items-center justify-between px-1.5 pb-1 border-b border-[var(--ng-border)] sm:hidden">
                      <span className="font-display font-semibold text-sm text-[var(--ng-text)]">
                        Tools &amp; Input Options
                      </span>
                      <button
                        type="button"
                        onClick={() => setPlusMenuOpen(false)}
                        aria-label="Close options"
                        className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[var(--ng-text-muted)]"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Group: Input & Media */}
                    <div className="space-y-1">
                      <p className="px-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--ng-text-soft)]">
                        Input &amp; Files
                      </p>
                      <button
                        type="button"
                        data-testid="plus-attach-btn"
                        disabled={
                          !isGuest &&
                          (uploadingFile ||
                            isStreaming ||
                            (!verifiedFreeTextModel && !verifiedFreeVisionModel))
                        }
                        title={
                          isGuest
                            ? GUEST_LOCKED_LABEL
                            : !verifiedFreeTextModel && !verifiedFreeVisionModel
                              ? 'No model connected'
                              : verifiedFreeVisionModel
                                ? 'Attach text or image files'
                                : 'Attach .txt or .md files (Needs a vision model for images)'
                        }
                        onClick={() => {
                          setPlusMenuOpen(false);
                          if (isGuest) {
                            openSignInModal();
                            return;
                          }
                          if (!verifiedFreeTextModel && !verifiedFreeVisionModel) {
                            addToast('error', 'No model is connected yet.');
                            return;
                          }
                          fileInputRef.current?.click();
                        }}
                        className="w-full min-h-[44px] px-2.5 py-2 rounded-xl hover:bg-[var(--ng-surface-2)] flex items-center justify-between gap-2 text-xs font-medium text-[var(--ng-text)] cursor-pointer disabled:opacity-45"
                      >
                        <span className="inline-flex items-center gap-2.5">
                          <Paperclip className="w-4 h-4 text-[var(--ng-cyan)]" />
                          <span>Attach file</span>
                        </span>
                        {isGuest ? (
                          <span className="inline-flex items-center gap-1 text-[11px] text-[var(--ng-text-soft)]">
                            <Lock className="w-3 h-3" />
                            <span>{GUEST_LOCKED_LABEL}</span>
                          </span>
                        ) : !verifiedFreeTextModel && !verifiedFreeVisionModel ? (
                          <span className="text-[11px] text-[var(--ng-text-soft)]">No model connected</span>
                        ) : verifiedFreeVisionModel ? (
                          <span className="text-[11px] text-[var(--ng-text-soft)]">Text, Images</span>
                        ) : (
                          <span className="text-[11px] text-[var(--ng-text-soft)]">Text (.txt, .md)</span>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={isStreaming || transcribingMic}
                        onClick={() => void toggleMicDictation()}
                        className="w-full min-h-[44px] px-2.5 py-2 rounded-xl hover:bg-[var(--ng-surface-2)] flex items-center justify-between gap-2 text-xs font-medium text-[var(--ng-text)] cursor-pointer disabled:opacity-45"
                      >
                        <span className="inline-flex items-center gap-2.5">
                          {recordingMic ? (
                            <MicOff className="w-4 h-4 text-[var(--ng-danger)]" />
                          ) : (
                            <Mic className="w-4 h-4 text-[var(--ng-cyan)]" />
                          )}
                          <span>{recordingMic ? 'Stop voice input' : 'Voice input'}</span>
                        </span>
                        <span className="text-[11px] text-[var(--ng-text-soft)]">
                          {recordingMic ? 'Recording' : 'Dictate'}
                        </span>
                      </button>
                    </div>

                    {/* Group: Grounding & Modes */}
                    <div className="space-y-1 pt-1 border-t border-[var(--ng-border)]/70">
                      <p className="px-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--ng-text-soft)]">
                        Modes &amp; Grounding
                      </p>

                      <button
                        type="button"
                        disabled={!isGuest && !isGemini}
                        title={isGuest ? GUEST_LOCKED_LABEL : 'Google Search grounding'}
                        onClick={() => {
                          setPlusMenuOpen(false);
                          if (isGuest) {
                            openSignInModal();
                            return;
                          }
                          setGroundingSearch((prev) => !prev);
                        }}
                        className="w-full min-h-[44px] px-2.5 py-2 rounded-xl hover:bg-[var(--ng-surface-2)] flex items-center justify-between gap-2 text-xs font-medium text-[var(--ng-text)] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <span className="inline-flex items-center gap-2.5">
                          <Globe className="w-4 h-4 text-[var(--ng-cyan)]" />
                          <span>Search</span>
                        </span>
                        {isGuest ? (
                          <span className="inline-flex items-center gap-1 text-[11px] text-[var(--ng-text-soft)]">
                            <Lock className="w-3 h-3" />
                            <span>{GUEST_LOCKED_LABEL}</span>
                          </span>
                        ) : (
                          <span
                            className={`text-[11px] font-semibold ${
                              isGemini && groundingSearch
                                ? 'text-[var(--ng-cyan)]'
                                : 'text-[var(--ng-text-soft)]'
                            }`}
                          >
                            {!isGemini ? 'Gemini only' : groundingSearch ? 'ON' : 'OFF'}
                          </span>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={!isGuest && !isGemini}
                        title={isGuest ? GUEST_LOCKED_LABEL : 'Google Maps grounding'}
                        onClick={() => {
                          setPlusMenuOpen(false);
                          if (isGuest) {
                            openSignInModal();
                            return;
                          }
                          setGroundingMaps((prev) => !prev);
                        }}
                        className="w-full min-h-[44px] px-2.5 py-2 rounded-xl hover:bg-[var(--ng-surface-2)] flex items-center justify-between gap-2 text-xs font-medium text-[var(--ng-text)] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <span className="inline-flex items-center gap-2.5">
                          <MapPin className="w-4 h-4 text-[var(--ng-cyan)]" />
                          <span>Maps</span>
                        </span>
                        {isGuest ? (
                          <span className="inline-flex items-center gap-1 text-[11px] text-[var(--ng-text-soft)]">
                            <Lock className="w-3 h-3" />
                            <span>{GUEST_LOCKED_LABEL}</span>
                          </span>
                        ) : (
                          <span
                            className={`text-[11px] font-semibold ${
                              isGemini && groundingMaps
                                ? 'text-[var(--ng-cyan)]'
                                : 'text-[var(--ng-text-soft)]'
                            }`}
                          >
                            {!isGemini ? 'Gemini only' : groundingMaps ? 'ON' : 'OFF'}
                          </span>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setTemporaryMode(!temporaryMode);
                          setPlusMenuOpen(false);
                        }}
                        className="w-full min-h-[44px] px-2.5 py-2 rounded-xl hover:bg-[var(--ng-surface-2)] flex items-center justify-between gap-2 text-xs font-medium text-[var(--ng-text)] cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-2.5">
                          <EyeOff className="w-4 h-4 text-[var(--ng-cyan)]" />
                          <span>Temp chat</span>
                        </span>
                        <span
                          className={`text-[11px] font-semibold ${
                            temporaryMode ? 'text-[var(--ng-cyan)]' : 'text-[var(--ng-text-soft)]'
                          }`}
                        >
                          {temporaryMode ? 'ON' : 'OFF'}
                        </span>
                      </button>

                      <button
                        type="button"
                        title={isGuest ? GUEST_LOCKED_LABEL : 'Deep Research / Study mode'}
                        onClick={() => {
                          setPlusMenuOpen(false);
                          if (isGuest) {
                            openSignInModal();
                            return;
                          }
                          setActiveToolId(studyModeActive ? 'chat' : 'research');
                        }}
                        className="w-full min-h-[44px] px-2.5 py-2 rounded-xl hover:bg-[var(--ng-surface-2)] flex items-center justify-between gap-2 text-xs font-medium text-[var(--ng-text)] cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-2.5">
                          <GraduationCap className="w-4 h-4 text-[var(--ng-cyan)]" />
                          <span>Study mode</span>
                        </span>
                        {isGuest ? (
                          <span className="inline-flex items-center gap-1 text-[11px] text-[var(--ng-text-soft)]">
                            <Lock className="w-3 h-3" />
                            <span>{GUEST_LOCKED_LABEL}</span>
                          </span>
                        ) : (
                          <span
                            className={`text-[11px] font-semibold ${
                              studyModeActive ? 'text-[var(--ng-cyan)]' : 'text-[var(--ng-text-soft)]'
                            }`}
                          >
                            {studyModeActive ? 'ON' : 'OFF'}
                          </span>
                        )}
                      </button>
                    </div>

                    {/* Group: Prompts & Project Scope */}
                    <div className="space-y-1 pt-1 border-t border-[var(--ng-border)]/70">
                      <p className="px-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--ng-text-soft)]">
                        Prompts &amp; Refinement
                      </p>

                      <button
                        type="button"
                        onClick={() => {
                          setPlusMenuOpen(false);
                          setPromptLibraryOpen(true);
                        }}
                        className="w-full min-h-[44px] px-2.5 py-2 rounded-xl hover:bg-[var(--ng-surface-2)] flex items-center justify-between gap-2 text-xs font-medium text-[var(--ng-text)] cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-2.5">
                          <BookOpen className="w-4 h-4 text-[var(--ng-cyan)]" />
                          <span>Prompt Library</span>
                        </span>
                        <span className="text-[11px] text-[var(--ng-text-soft)]">Templates</span>
                      </button>

                      <button
                        type="button"
                        disabled={!input.trim()}
                        onClick={handleEnhancePrompt}
                        className="w-full min-h-[44px] px-2.5 py-2 rounded-xl hover:bg-[var(--ng-surface-2)] flex items-center justify-between gap-2 text-xs font-medium text-[var(--ng-text)] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <span className="inline-flex items-center gap-2.5">
                          <Wand2 className="w-4 h-4 text-[var(--ng-warning)]" />
                          <span>Enhance prompt</span>
                        </span>
                        <span className="text-[11px] text-[var(--ng-text-soft)]">Structure</span>
                      </button>

                      {!isGuest && projects.length > 0 && (
                        <label className="w-full min-h-[44px] px-2.5 py-1.5 rounded-xl bg-[var(--ng-surface)] border border-[var(--ng-border)] flex items-center justify-between gap-2 text-xs text-[var(--ng-text)]">
                          <span className="inline-flex items-center gap-2 shrink-0">
                            <FolderKanban className="w-4 h-4 text-[var(--ng-cyan)]" />
                            <span>Project</span>
                          </span>
                          <select
                            aria-label="Active project workspace"
                            value={activeProjectId ?? ''}
                            onChange={(e) => setActiveProjectId(e.target.value || null)}
                            className="bg-transparent text-xs font-medium text-[var(--ng-text)] focus:outline-none cursor-pointer max-w-[140px]"
                          >
                            <option value="">None</option>
                            {projects.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Auto-growing Textarea (max ~6 lines = 156px) */}
            <textarea
              ref={textareaRef}
              data-testid="chat-composer-input"
              rows={1}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                setSlashDismissed(false);
                adjustTextareaHeight();
              }}
              onKeyDown={handleKeyDown}
              placeholder="Message NEXTGEN AI..."
              aria-label="Message input"
              className="flex-1 min-w-0 resize-none bg-transparent text-sm sm:text-[15px] text-[var(--ng-text)] placeholder:text-[var(--ng-text-soft)] focus:outline-none max-h-[156px] overflow-y-auto ng-scrollbar leading-relaxed py-2.5 px-1"
            />

            {/* Right Round Send / Stop Button (44x44px) */}
            {isStreaming ? (
              <button
                type="button"
                onClick={stopGeneration}
                aria-label="Stop generation"
                title="Stop generation"
                data-testid="composer-stop-btn"
                className="relative w-11 h-11 shrink-0 flex items-center justify-center rounded-full bg-[var(--ng-danger-soft)] hover:bg-[var(--ng-danger)]/25 text-[var(--ng-danger)] cursor-pointer ng-press"
              >
                <span
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full border-2 border-[var(--ng-danger)]/25 border-t-[var(--ng-danger)] ng-stop-ring pointer-events-none"
                />
                <Square className="w-3.5 h-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleSubmit()}
                disabled={!canSend}
                aria-label="Send message"
                title={isOffline ? 'Connect to the internet to send messages.' : 'Send message'}
                data-testid="composer-send-btn"
                className={`w-11 h-11 shrink-0 flex items-center justify-center rounded-full transition-all duration-150 ng-press ${
                  canSend
                    ? 'text-white cursor-pointer'
                    : 'bg-[var(--ng-surface-2)] text-[var(--ng-text-soft)] opacity-55 cursor-not-allowed'
                }`}
                style={
                  canSend
                    ? {
                        backgroundImage: 'var(--ng-accent-gradient)',
                        boxShadow: 'var(--ng-accent-glow)',
                      }
                    : undefined
                }
              >
                <ArrowUp className="w-5 h-5 stroke-[2.25]" />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 pt-0.5 text-[11px] sm:text-xs text-[var(--ng-text-muted)] text-center leading-snug select-none">
          {isGuest && (
            <span
              data-testid="guest-remaining-count"
              className="font-medium text-[var(--ng-cyan)]"
            >
              {formatGuestRemainingLabel(remainingGuestMessages)}
            </span>
          )}
          <span data-testid="chat-accuracy-disclaimer">
            NEXTGEN can make mistakes. Check important info.
          </span>
        </div>
      </div>

      {/* Prompt Library Modal */}
      <PromptLibraryModal
        open={promptLibraryOpen}
        onClose={() => setPromptLibraryOpen(false)}
        isOffline={isOffline}
        currentDraft={input}
        onInsertPrompt={(prompt) => {
          setInput(prompt);
          window.setTimeout(() => {
            adjustTextareaHeight();
            textareaRef.current?.focus();
          }, 10);
        }}
        onSendPrompt={(prompt) => {
          void dispatchPromptTurn(prompt);
        }}
      />
    </div>
  );
});
