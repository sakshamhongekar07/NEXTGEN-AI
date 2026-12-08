const TTS_VOLUME_KEY = 'nextgen_tts_volume_v1';

export type TtsPlaybackStatus = 'idle' | 'playing' | 'paused';

export interface TtsStateSnapshot {
  messageId: string | null;
  status: TtsPlaybackStatus;
  volume: number;
  supported: boolean;
}

/**
 * Strips Markdown syntax, code fences, URLs, and symbols so speech synthesis
 * reads natural prose cleanly across desktop and mobile voices.
 */
export function stripMarkdownForSpeech(markdown: string): string {
  if (!markdown) return '';
  return markdown
    // Remove fenced code block markers while keeping readable code identifiers brief
    .replace(/```[\w-]*\n?/g, ' ')
    // Replace markdown links [text](url) with just text
    .replace(/\[([^\]]+)\]\((?:https?:\/\/|mailto:|\/)[^)]+\)/g, '$1')
    // Replace inline code backticks
    .replace(/`([^`]+)`/g, '$1')
    // Remove heading hashes, bold/italic markers, blockquote markers, list bullets
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*>\s+/gm, '')
    .replace(/[*_~]+/g, '')
    // Collapse HTML-like tags if any leaked
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Splits long text into natural sentence chunks (<= maxChunkLen chars)
 * to prevent Chrome/Android/iOS Web Speech API cutoffs on long AI replies.
 */
export function splitSpeechChunks(text: string, maxChunkLen = 175): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxChunkLen) return [cleaned];

  const sentenceTokens = cleaned.split(/(?<=[.!?])\s+/);
  const chunks: string[] = [];
  let current = '';

  const pushOversized = (segment: string) => {
    const words = segment.split(' ');
    let line = '';
    for (const word of words) {
      if (!line) {
        line = word;
      } else if (line.length + 1 + word.length <= maxChunkLen) {
        line += ` ${word}`;
      } else {
        chunks.push(line);
        line = word;
      }
    }
    if (line) chunks.push(line);
  };

  for (const token of sentenceTokens) {
    const trimmed = token.trim();
    if (!trimmed) continue;
    if (trimmed.length > maxChunkLen) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      pushOversized(trimmed);
      continue;
    }
    if (!current) {
      current = trimmed;
    } else if (current.length + 1 + trimmed.length <= maxChunkLen) {
      current += ` ${trimmed}`;
    } else {
      chunks.push(current);
      current = trimmed;
    }
  }

  if (current) {
    chunks.push(current);
  }
  return chunks;
}

export function clampTtsVolume(value: number): number {
  if (!Number.isFinite(value)) return 0.85;
  return Math.min(1, Math.max(0, Math.round(value * 100) / 100));
}

export function loadSavedTtsVolume(): number {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 0.85;
    const raw = window.localStorage.getItem(TTS_VOLUME_KEY);
    if (raw === null) return 0.85;
    return clampTtsVolume(Number(raw));
  } catch {
    return 0.85;
  }
}

export function saveTtsVolume(volume: number): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(TTS_VOLUME_KEY, String(clampTtsVolume(volume)));
  } catch {
    // Ignore storage errors
  }
}

export function isWebSpeechSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  );
}
