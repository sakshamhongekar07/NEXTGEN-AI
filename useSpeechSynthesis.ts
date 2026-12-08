import { useCallback, useEffect, useRef, useState } from 'react';
import {
  clampTtsVolume,
  isWebSpeechSupported,
  loadSavedTtsVolume,
  saveTtsVolume,
  splitSpeechChunks,
  stripMarkdownForSpeech,
  type TtsPlaybackStatus,
} from '../utils/ttsEngine.ts';

export interface SpeechControllerState {
  activeMessageId: string | null;
  status: TtsPlaybackStatus;
  volume: number;
  supported: boolean;
}

export function useSpeechSynthesis(onUnsupported?: () => void) {
  const [activeMessageId, setActiveMessageId] = useState<string | null>(null);
  const [status, setStatus] = useState<TtsPlaybackStatus>('idle');
  const [volume, setVolumeState] = useState<number>(() => loadSavedTtsVolume());
  const supported = isWebSpeechSupported();

  const chunksRef = useRef<string[]>([]);
  const chunkIndexRef = useRef<number>(0);
  const sessionTokenRef = useRef<number>(0);
  const volumeRef = useRef<number>(volume);
  const activeIdRef = useRef<string | null>(null);
  const statusRef = useRef<TtsPlaybackStatus>('idle');

  volumeRef.current = volume;
  activeIdRef.current = activeMessageId;
  statusRef.current = status;

  const stop = useCallback(() => {
    sessionTokenRef.current += 1;
    chunksRef.current = [];
    chunkIndexRef.current = 0;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setStatus('idle');
    setActiveMessageId(null);
  }, []);

  const speakChunkAt = useCallback((idx: number, token: number) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (token !== sessionTokenRef.current) return;

    const chunks = chunksRef.current;
    if (idx >= chunks.length) {
      chunksRef.current = [];
      chunkIndexRef.current = 0;
      setStatus('idle');
      setActiveMessageId(null);
      return;
    }

    chunkIndexRef.current = idx;
    const utterance = new SpeechSynthesisUtterance(chunks[idx]);
    utterance.volume = volumeRef.current;

    utterance.onend = () => {
      if (token !== sessionTokenRef.current) return;
      if (statusRef.current === 'paused') return;
      speakChunkAt(idx + 1, token);
    };

    utterance.onerror = () => {
      if (token !== sessionTokenRef.current) return;
      // Ignore canceled utterance errors triggered intentionally by pause/stop
      if (statusRef.current === 'paused') return;
      chunksRef.current = [];
      chunkIndexRef.current = 0;
      setStatus('idle');
      setActiveMessageId(null);
    };

    window.speechSynthesis.speak(utterance);
  }, []);

  const startSpeaking = useCallback(
    (messageId: string, markdownContent: string) => {
      if (!isWebSpeechSupported()) {
        onUnsupported?.();
        return;
      }
      const cleanText = stripMarkdownForSpeech(markdownContent);
      const chunks = splitSpeechChunks(cleanText);
      if (chunks.length === 0) return;

      window.speechSynthesis.cancel();
      const token = sessionTokenRef.current + 1;
      sessionTokenRef.current = token;
      chunksRef.current = chunks;
      chunkIndexRef.current = 0;

      setActiveMessageId(messageId);
      setStatus('playing');
      statusRef.current = 'playing';
      speakChunkAt(0, token);
    },
    [onUnsupported, speakChunkAt]
  );

  const pause = useCallback(() => {
    if (statusRef.current !== 'playing') return;
    sessionTokenRef.current += 1;
    statusRef.current = 'paused';
    setStatus('paused');
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      // Cancel cleanly so mobile Safari/Chrome don't freeze the audio session;
      // chunkIndexRef retains current position for deterministic Resume.
      window.speechSynthesis.cancel();
    }
  }, []);

  const resume = useCallback(() => {
    if (statusRef.current !== 'paused' || !activeIdRef.current) return;
    if (!isWebSpeechSupported()) return;

    const token = sessionTokenRef.current + 1;
    sessionTokenRef.current = token;
    statusRef.current = 'playing';
    setStatus('playing');
    speakChunkAt(chunkIndexRef.current, token);
  }, [speakChunkAt]);

  const toggleListen = useCallback(
    (messageId: string, markdownContent: string) => {
      if (activeIdRef.current === messageId) {
        if (statusRef.current === 'playing') {
          pause();
          return;
        }
        if (statusRef.current === 'paused') {
          resume();
          return;
        }
      }
      startSpeaking(messageId, markdownContent);
    },
    [pause, resume, startSpeaking]
  );

  const setVolume = useCallback(
    (nextVolume: number) => {
      const clamped = clampTtsVolume(nextVolume);
      volumeRef.current = clamped;
      setVolumeState(clamped);
      saveTtsVolume(clamped);

      // If actively speaking, restart current chunk with updated volume so mobile/desktop hear it right away
      if (statusRef.current === 'playing' && isWebSpeechSupported()) {
        const currentIdx = chunkIndexRef.current;
        const token = sessionTokenRef.current + 1;
        sessionTokenRef.current = token;
        window.speechSynthesis.cancel();
        speakChunkAt(currentIdx, token);
      }
    },
    [speakChunkAt]
  );

  useEffect(() => {
    return () => {
      sessionTokenRef.current += 1;
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  return {
    activeMessageId,
    status,
    volume,
    supported,
    toggleListen,
    pause,
    resume,
    stop,
    setVolume,
  };
}
