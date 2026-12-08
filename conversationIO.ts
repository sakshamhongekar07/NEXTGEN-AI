import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_PROVIDER,
  type ChatMessage,
  type Conversation,
  type ProviderId,
  type ToolId,
} from '../shared/chatTypes.ts';
import { sanitizeConversationTitle } from './validation.ts';

export const CONVERSATION_EXPORT_FORMAT = 'nextgen-ai-conversation-v1';

export interface ExportedConversationBundle {
  format: typeof CONVERSATION_EXPORT_FORMAT;
  exportedAt: string;
  conversations: Array<{
    conversation: Conversation;
    messages: ChatMessage[];
  }>;
}

function defaultIdFactory(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ng_imp_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function safeProvider(raw: unknown): ProviderId {
  return raw === 'openrouter' ? 'openrouter' : DEFAULT_PROVIDER;
}

function safeToolId(raw: unknown): ToolId | undefined {
  const allowed: ToolId[] = [
    'chat',
    'writing',
    'coding',
    'summarizer',
    'translator',
    'brainstorming',
    'research',
    'document-analysis',
    'image-understanding',
  ];
  return typeof raw === 'string' && allowed.includes(raw as ToolId)
    ? (raw as ToolId)
    : undefined;
}

function safeIso(raw: unknown, fallback: string): string {
  if (typeof raw === 'string' && !Number.isNaN(Date.parse(raw))) {
    return new Date(Date.parse(raw)).toISOString();
  }
  return fallback;
}

export function exportConversationToJson(
  conversation: Conversation,
  messages: ChatMessage[]
): string {
  const payload: ExportedConversationBundle = {
    format: CONVERSATION_EXPORT_FORMAT,
    exportedAt: new Date().toISOString(),
    conversations: [
      {
        conversation,
        messages,
      },
    ],
  };
  return JSON.stringify(payload, null, 2);
}

export function exportAllConversationsToJson(
  conversations: Conversation[],
  messagesByConv: Record<string, ChatMessage[]>
): string {
  const payload: ExportedConversationBundle = {
    format: CONVERSATION_EXPORT_FORMAT,
    exportedAt: new Date().toISOString(),
    conversations: conversations.map((conv) => ({
      conversation: conv,
      messages: messagesByConv[conv.id] ?? [],
    })),
  };
  return JSON.stringify(payload, null, 2);
}

export function exportConversationToMarkdown(
  conversation: Conversation,
  messages: ChatMessage[]
): string {
  const lines: string[] = [
    `# ${conversation.title}`,
    '',
    `- **Format**: ${CONVERSATION_EXPORT_FORMAT}`,
    `- **Provider**: ${conversation.provider}`,
    `- **Model**: ${conversation.modelId}`,
    `- **Created**: ${conversation.createdAt}`,
    `- **Updated**: ${conversation.updatedAt}`,
    '',
    '---',
    '',
  ];

  for (const msg of messages) {
    const roleLabel =
      msg.role === 'user' ? 'User' : msg.role === 'assistant' ? 'Assistant' : 'System';
    const modelTag =
      msg.role === 'assistant' && msg.modelId
        ? msg.resolvedModelId && msg.resolvedModelId !== msg.modelId
          ? ` | ${msg.modelId} -> ${msg.resolvedModelId}`
          : ` | ${msg.modelId}`
        : '';

    lines.push(`## ${roleLabel} (${msg.createdAt}${modelTag})`);
    lines.push('');

    if (msg.attachments && msg.attachments.length > 0) {
      lines.push(
        `> Attachments: ${msg.attachments.map((a) => `${a.name} (${a.kind})`).join(', ')}`
      );
      lines.push('');
    }

    if (msg.error) {
      lines.push(`> Error: ${msg.error}`);
      lines.push('');
    } else {
      lines.push(msg.content);
      if (msg.groundingSources && msg.groundingSources.length > 0) {
        lines.push('');
        lines.push('Sources:');
        for (const src of msg.groundingSources) {
          lines.push(`- [${src.title}](${src.uri})`);
        }
      }
      lines.push('');
    }
  }

  return lines.join('\n').trim() + '\n';
}

export function buildSafeExportFileName(title: string, ext: 'json' | 'md'): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${slug || 'nextgen-conversation'}.${ext}`;
}

function normalizeImportedEntry(
  rawConv: Record<string, unknown> | undefined,
  rawMsgs: unknown[],
  idFactory: () => string
): { conversation: Conversation; messages: ChatMessage[] } | null {
  const now = new Date().toISOString();
  const newConvId = idFactory();
  const provider = safeProvider(rawConv?.provider);
  const modelId =
    typeof rawConv?.modelId === 'string' && rawConv.modelId.trim()
      ? rawConv.modelId.trim().slice(0, 160)
      : DEFAULT_GEMINI_MODEL;
  const toolId = safeToolId(rawConv?.toolId);

  const normalizedMessages: ChatMessage[] = [];
  for (let i = 0; i < rawMsgs.length; i += 1) {
    const item = rawMsgs[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const role =
      rec.role === 'assistant' || rec.role === 'system' || rec.role === 'user'
        ? rec.role
        : 'user';
    const content = typeof rec.content === 'string' ? rec.content.slice(0, 100000) : '';
    const error = typeof rec.error === 'string' && rec.error.trim() ? rec.error.slice(0, 1000) : undefined;
    if (!content.trim() && !error) continue;

    const msgTime = safeIso(rec.createdAt, new Date(Date.now() + i * 5).toISOString());
    const msgUpdated = safeIso(rec.updatedAt, msgTime);
    const msgProvider = rec.provider ? safeProvider(rec.provider) : role === 'assistant' ? provider : undefined;
    const msgModelId =
      typeof rec.modelId === 'string' && rec.modelId.trim()
        ? rec.modelId.trim().slice(0, 160)
        : role === 'assistant'
          ? modelId
          : undefined;
    const resolvedModelId =
      typeof rec.resolvedModelId === 'string' && rec.resolvedModelId.trim()
        ? rec.resolvedModelId.trim().slice(0, 180)
        : undefined;

    normalizedMessages.push({
      id: idFactory(),
      conversationId: newConvId,
      role,
      content,
      provider: msgProvider,
      modelId: msgModelId,
      resolvedModelId,
      toolId: safeToolId(rec.toolId) ?? toolId,
      error,
      createdAt: msgTime,
      updatedAt: msgUpdated,
    });
  }

  if (normalizedMessages.length === 0) {
    return null;
  }

  const fallbackTitle =
    normalizedMessages.find((m) => m.role === 'user')?.content || 'Imported Conversation';
  const title = sanitizeConversationTitle(
    typeof rawConv?.title === 'string' ? rawConv.title : fallbackTitle
  );
  const createdAt = safeIso(rawConv?.createdAt, normalizedMessages[0].createdAt || now);
  const updatedAt = safeIso(
    rawConv?.updatedAt,
    normalizedMessages[normalizedMessages.length - 1].updatedAt || now
  );
  const lastMsg = normalizedMessages[normalizedMessages.length - 1];

  const conversation: Conversation = {
    id: newConvId,
    title,
    provider,
    modelId,
    toolId,
    messageCount: normalizedMessages.length,
    lastMessagePreview: (lastMsg.content || lastMsg.error || '').slice(0, 160),
    createdAt,
    updatedAt,
  };

  return { conversation, messages: normalizedMessages };
}

function parseMarkdownConversation(
  rawContent: string,
  fileName: string,
  idFactory: () => string
): { conversation: Conversation; messages: ChatMessage[] } {
  const lines = rawContent.replace(/\r\n/g, '\n').split('\n');
  let title = '';
  let provider: ProviderId = DEFAULT_PROVIDER;
  let modelId = DEFAULT_GEMINI_MODEL;
  let createdAt = new Date().toISOString();
  let updatedAt = createdAt;

  const messages: Array<{
    role: 'user' | 'assistant' | 'system';
    content: string;
    createdAt?: string;
    modelId?: string;
    resolvedModelId?: string;
  }> = [];

  let current: {
    role: 'user' | 'assistant' | 'system';
    lines: string[];
    createdAt?: string;
    modelId?: string;
    resolvedModelId?: string;
  } | null = null;

  const flushCurrent = () => {
    if (!current) return;
    const text = current.lines.join('\n').trim();
    if (text) {
      messages.push({
        role: current.role,
        content: text,
        createdAt: current.createdAt,
        modelId: current.modelId,
        resolvedModelId: current.resolvedModelId,
      });
    }
    current = null;
  };

  for (const line of lines) {
    if (!current && !title && line.startsWith('# ')) {
      title = line.slice(2).trim();
      continue;
    }

    if (!current) {
      const provMatch = line.match(/^- \*\*Provider\*\*:\s*(.+)$/i);
      if (provMatch) {
        provider = safeProvider(provMatch[1].trim().toLowerCase());
        continue;
      }
      const modelMatch = line.match(/^- \*\*Model\*\*:\s*(.+)$/i);
      if (modelMatch) {
        modelId = modelMatch[1].trim();
        continue;
      }
      const createdMatch = line.match(/^- \*\*Created\*\*:\s*(.+)$/i);
      if (createdMatch) {
        createdAt = safeIso(createdMatch[1].trim(), createdAt);
        continue;
      }
      const updatedMatch = line.match(/^- \*\*Updated\*\*:\s*(.+)$/i);
      if (updatedMatch) {
        updatedAt = safeIso(updatedMatch[1].trim(), updatedAt);
        continue;
      }
    }

    const headingMatch = line.match(/^##\s+(User|Assistant|System)(?:\s+\(([^)]+)\))?\s*$/i);
    if (headingMatch) {
      flushCurrent();
      const role = headingMatch[1].toLowerCase() as 'user' | 'assistant' | 'system';
      const metaRaw = headingMatch[2] ?? '';
      const metaParts = metaRaw.split('|').map((s) => s.trim());
      const msgTime = metaParts[0] ? safeIso(metaParts[0], new Date().toISOString()) : undefined;
      let msgModel: string | undefined;
      let resolvedModel: string | undefined;
      if (metaParts[1]) {
        const arrowParts = metaParts[1].split('->').map((s) => s.trim());
        msgModel = arrowParts[0] || undefined;
        resolvedModel = arrowParts[1] || undefined;
      }
      current = {
        role,
        lines: [],
        createdAt: msgTime,
        modelId: msgModel,
        resolvedModelId: resolvedModel,
      };
      continue;
    }

    if (current) {
      current.lines.push(line);
    }
  }
  flushCurrent();

  if (messages.length === 0) {
    throw new Error(
      `Could not find conversation turns ("## User" / "## Assistant") in "${fileName}".`
    );
  }

  const normalized = normalizeImportedEntry(
    {
      title: title || fileName.replace(/\.(md|markdown)$/i, ''),
      provider,
      modelId,
      createdAt,
      updatedAt,
    },
    messages,
    idFactory
  );

  if (!normalized) {
    throw new Error(`No valid messages found in "${fileName}".`);
  }
  return normalized;
}

export function parseImportedConversationFile(
  fileName: string,
  rawContent: string,
  idFactory: () => string = defaultIdFactory
): {
  conversations: Array<{ conversation: Conversation; messages: ChatMessage[] }>;
  warnings: string[];
} {
  const trimmed = rawContent.trim();
  if (!trimmed) {
    throw new Error(`The file "${fileName}" is empty.`);
  }

  const lowerName = fileName.toLowerCase();
  const warnings: string[] = [];

  if (lowerName.endsWith('.md') || lowerName.endsWith('.markdown') || trimmed.startsWith('# ')) {
    const parsed = parseMarkdownConversation(trimmed, fileName, idFactory);
    return { conversations: [parsed], warnings };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(trimmed);
  } catch {
    throw new Error(
      `Unable to parse "${fileName}". Please upload a valid NEXTGEN JSON (.json) or Markdown (.md) conversation file.`
    );
  }

  if (!parsedJson || typeof parsedJson !== 'object') {
    throw new Error(`Invalid conversation JSON structure in "${fileName}".`);
  }

  const root = parsedJson as Record<string, unknown>;
  const results: Array<{ conversation: Conversation; messages: ChatMessage[] }> = [];

  if (Array.isArray(root.conversations)) {
    for (const entry of root.conversations) {
      if (!entry || typeof entry !== 'object') continue;
      const entryRec = entry as Record<string, unknown>;
      const convObj =
        entryRec.conversation && typeof entryRec.conversation === 'object'
          ? (entryRec.conversation as Record<string, unknown>)
          : entryRec;
      const msgsArr = Array.isArray(entryRec.messages) ? entryRec.messages : [];
      const normalized = normalizeImportedEntry(convObj, msgsArr, idFactory);
      if (normalized) {
        results.push(normalized);
      } else {
        warnings.push('Skipped an empty conversation entry inside the uploaded bundle.');
      }
    }
  } else if (Array.isArray(root.messages)) {
    const convObj =
      root.conversation && typeof root.conversation === 'object'
        ? (root.conversation as Record<string, unknown>)
        : root;
    const normalized = normalizeImportedEntry(convObj, root.messages, idFactory);
    if (normalized) {
      results.push(normalized);
    }
  } else if (Array.isArray(parsedJson)) {
    const normalized = normalizeImportedEntry(
      { title: fileName.replace(/\.json$/i, '') },
      parsedJson,
      idFactory
    );
    if (normalized) {
      results.push(normalized);
    }
  }

  if (results.length === 0) {
    throw new Error(
      `No valid conversation messages were found in "${fileName}". Expected NEXTGEN JSON or Markdown format.`
    );
  }

  return { conversations: results, warnings };
}
