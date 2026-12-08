import {
  ALLOWED_DOC_EXTENSIONS,
  ALLOWED_DOC_MIMES,
  ALLOWED_IMAGE_EXTENSIONS,
  ALLOWED_IMAGE_MIMES,
  MAX_DOCUMENT_BYTES,
  MAX_IMAGE_BYTES,
  type AttachmentKind,
  type Conversation,
  type ProviderId,
} from '../shared/chatTypes.ts';

export interface AttachmentValidationResult {
  ok: boolean;
  kind?: AttachmentKind;
  error?: string;
}

export function getFileExtension(fileName: string): string {
  const trimmed = fileName.trim().toLowerCase();
  const lastDot = trimmed.lastIndexOf('.');
  if (lastDot < 0) return '';
  return trimmed.slice(lastDot);
}

export function validateAttachmentMeta(
  fileName: string,
  mimeType: string,
  sizeBytes: number
): AttachmentValidationResult {
  const normalizedMime = mimeType.trim().toLowerCase();
  const ext = getFileExtension(fileName);

  const isImage =
    (ALLOWED_IMAGE_MIMES as readonly string[]).includes(normalizedMime) ||
    (ALLOWED_IMAGE_EXTENSIONS as readonly string[]).includes(ext);

  if (isImage) {
    if (sizeBytes <= 0) {
      return { ok: false, error: 'Image file appears to be empty.' };
    }
    if (sizeBytes > MAX_IMAGE_BYTES) {
      return {
        ok: false,
        error: `Image "${fileName}" exceeds the 8 MB limit (${(sizeBytes / (1024 * 1024)).toFixed(1)} MB).`,
      };
    }
    return { ok: true, kind: 'image' };
  }

  if (ext === '.pdf' || normalizedMime === 'application/pdf') {
    return {
      ok: false,
      error: 'PDF support coming soon. Only .txt and .md files up to 10 MB are currently supported.',
    };
  }

  const isDocument =
    (ALLOWED_DOC_MIMES as readonly string[]).includes(normalizedMime) ||
    (ALLOWED_DOC_EXTENSIONS as readonly string[]).includes(ext);

  if (isDocument) {
    if (sizeBytes <= 0) {
      return { ok: false, error: 'Document file appears to be empty.' };
    }
    if (sizeBytes > MAX_DOCUMENT_BYTES) {
      return {
        ok: false,
        error: `Document "${fileName}" exceeds the 10 MB limit (${(sizeBytes / (1024 * 1024)).toFixed(1)} MB).`,
      };
    }
    return { ok: true, kind: 'document' };
  }

  return {
    ok: false,
    error: `Unsupported file format for "${fileName}". Allowed: PNG, JPG, JPEG, WebP images (<= 8 MB) and TXT, Markdown documents (<= 10 MB).`,
  };
}

export function processBrowserTextDocument(
  rawText: string,
  maxChars = 24000
): { extractedText: string; shortened: boolean; excerpt: string } {
  const cleaned = rawText.replace(/\r\n/g, '\n').replace(/\u0000/g, '').trim();
  const shortened = cleaned.length > maxChars;
  const extractedText = shortened ? cleaned.slice(0, maxChars) : cleaned;
  const excerpt = extractedText.replace(/\s+/g, ' ').slice(0, 160);
  return { extractedText, shortened, excerpt };
}

export function maskApiKey(key: string): string {
  const trimmed = key.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 8) return '••••••••';
  return `${trimmed.slice(0, 5)}••••${trimmed.slice(-4)}`;
}

export function validateProviderKeyFormat(
  provider: ProviderId,
  apiKey: string
): { valid: boolean; reason?: string } {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    return { valid: false, reason: 'Please enter an API key.' };
  }
  if (/\s/.test(trimmed)) {
    return { valid: false, reason: 'API key must not contain spaces or line breaks.' };
  }
  if (trimmed.length < 16) {
    return { valid: false, reason: 'API key appears too short to be valid.' };
  }
  if (provider === 'openrouter' && !trimmed.startsWith('sk-or-')) {
    return {
      valid: false,
      reason: 'OpenRouter API keys typically start with "sk-or-". Check your key and try again.',
    };
  }
  return { valid: true };
}

export function sanitizeConversationTitle(rawTitle: string): string {
  const cleaned = rawTitle.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'New Conversation';
  if (cleaned.length <= 64) return cleaned;
  return `${cleaned.slice(0, 61).trimEnd()}...`;
}

export function mergeConversations(
  primary: Conversation[],
  secondary: Conversation[]
): Conversation[] {
  const map = new Map<string, Conversation>();
  for (const conv of secondary) {
    map.set(conv.id, conv);
  }
  for (const conv of primary) {
    const existing = map.get(conv.id);
    if (!existing) {
      map.set(conv.id, conv);
    } else {
      const primaryTime = Date.parse(conv.updatedAt) || 0;
      const existingTime = Date.parse(existing.updatedAt) || 0;
      map.set(conv.id, primaryTime >= existingTime ? conv : existing);
    }
  }
  return Array.from(map.values()).sort((a, b) => {
    const tA = Date.parse(a.updatedAt) || 0;
    const tB = Date.parse(b.updatedAt) || 0;
    return tB - tA;
  });
}

export function trimContextMessages<T extends { role: string; content: string }>(
  messages: T[],
  maxMessages = 24,
  maxChars = 48000
): T[] {
  if (messages.length === 0) return [];
  const sliced = messages.slice(-maxMessages);
  const kept: T[] = [];
  let charBudget = maxChars;

  for (let i = sliced.length - 1; i >= 0; i--) {
    const msg = sliced[i];
    const len = msg.content.length;
    if (kept.length > 0 && charBudget - len < 0) {
      break;
    }
    kept.unshift(msg);
    charBudget -= len;
  }
  return kept;
}
