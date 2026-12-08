import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import { validateAttachmentMeta } from '../../src/utils/validation.ts';
import { MAX_DOCUMENT_TEXT_CHARS, type AttachmentKind } from '../../src/shared/chatTypes.ts';

const require = createRequire(import.meta.url);
// Import internal pdf-parse module directly to bypass index.js debug self-test behavior
const pdfParse = require('pdf-parse/lib/pdf-parse.js') as (
  buffer: Buffer
) => Promise<{ text: string; numpages?: number }>;

const MAX_EXTRACTED_CHARS = MAX_DOCUMENT_TEXT_CHARS;

export interface AnalyzedAttachment {
  id: string;
  name: string;
  kind: AttachmentKind;
  mimeType: string;
  sizeBytes: number;
  extractedText?: string;
  excerpt?: string;
}

function normalizeExtractedText(raw: string): { text: string; excerpt: string } {
  const cleaned = raw.replace(/\r\n/g, '\n').replace(/\u0000/g, '').trim();
  const truncated =
    cleaned.length > MAX_EXTRACTED_CHARS
      ? `${cleaned.slice(0, MAX_EXTRACTED_CHARS)}\n\n[Document truncated at ${MAX_EXTRACTED_CHARS.toLocaleString()} characters for context window safety.]`
      : cleaned;
  const excerpt = cleaned.replace(/\s+/g, ' ').slice(0, 180);
  return { text: truncated, excerpt };
}

export async function analyzeUploadedFile(params: {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  base64Data: string;
}): Promise<AnalyzedAttachment> {
  const { fileName, mimeType, sizeBytes, base64Data } = params;
  const validation = validateAttachmentMeta(fileName, mimeType, sizeBytes);
  if (!validation.ok || !validation.kind) {
    throw new Error(validation.error || 'Invalid file attachment.');
  }

  const buffer = Buffer.from(base64Data, 'base64');
  if (buffer.byteLength === 0) {
    throw new Error(`Uploaded file "${fileName}" could not be decoded.`);
  }

  // Re-verify actual decoded size against limits
  const decodedValidation = validateAttachmentMeta(fileName, mimeType, buffer.byteLength);
  if (!decodedValidation.ok) {
    throw new Error(decodedValidation.error || 'File exceeds size limits.');
  }

  if (validation.kind === 'image') {
    return {
      id: crypto.randomUUID(),
      name: fileName,
      kind: 'image',
      mimeType,
      sizeBytes: buffer.byteLength,
      excerpt: `Image (${(buffer.byteLength / 1024).toFixed(0)} KB)`,
    };
  }

  const isPdf =
    mimeType.toLowerCase() === 'application/pdf' ||
    fileName.trim().toLowerCase().endsWith('.pdf');

  if (isPdf) {
    throw new Error('PDF support coming soon. Only .txt and .md files up to 10 MB are currently supported.');
  }

  const rawText = buffer.toString('utf8');
  if (!rawText.trim()) {
    throw new Error(`Document "${fileName}" is empty.`);
  }

  const { text, excerpt } = normalizeExtractedText(rawText);

  return {
    id: crypto.randomUUID(),
    name: fileName,
    kind: 'document',
    mimeType,
    sizeBytes: buffer.byteLength,
    extractedText: text,
    excerpt,
  };
}
