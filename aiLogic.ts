import type {
  ChatRoleId,
  CustomInstructions,
  GroundingSource,
  MemoryCategory,
  MemoryItem,
  ProjectItem,
  ToolId,
} from '../shared/chatTypes.ts';

export interface ChatRolePresetMeta {
  id: ChatRoleId;
  label: string;
  shortLabel: string;
  description: string;
  instruction: string;
}

export const CHAT_ROLE_PRESETS: ChatRolePresetMeta[] = [
  {
    id: 'general',
    label: 'General Assistant',
    shortLabel: 'General',
    description: 'Balanced, clear, accurate everyday collaborator.',
    instruction:
      'Adapt depth to the question. Give direct, well-organized, practical answers.',
  },
  {
    id: 'architect',
    label: 'Principal Architect',
    shortLabel: 'Architect',
    description: 'Production systems design, trade-offs, security, and edge cases.',
    instruction:
      'Act as a principal software architect. Focus on clean interfaces, reliability, security boundaries, failure modes, and maintainable engineering trade-offs.',
  },
  {
    id: 'researcher',
    label: 'Deep Analyst',
    shortLabel: 'Analyst',
    description: 'Rigorous synthesis, structured comparisons, and cited evidence.',
    instruction:
      'Act as a rigorous technical and strategic analyst. Compare alternatives systematically, surface assumptions, and cite only verified sources.',
  },
  {
    id: 'creative',
    label: 'Creative Strategist',
    shortLabel: 'Creative',
    description: 'Fresh concepts, crisp storytelling, naming, and product framing.',
    instruction:
      'Act as a creative product strategist and writer. Offer distinct, memorable angles with strong narrative clarity and zero filler.',
  },
  {
    id: 'concise',
    label: 'Rapid Concise',
    shortLabel: 'Concise',
    description: 'Short, scannable, high-signal answers with minimal prose.',
    instruction:
      'Be ultra-concise and high-signal. Prefer short bullet points, direct commands, and zero preamble.',
  },
];

export function getRoleInstruction(rolePreset?: ChatRoleId): string {
  const match = CHAT_ROLE_PRESETS.find((r) => r.id === rolePreset);
  return match ? match.instruction : CHAT_ROLE_PRESETS[0].instruction;
}

export function buildToolSystemPrompt(
  toolId?: ToolId,
  options?: Record<string, string>,
  rolePreset?: ChatRoleId
): string {
  const base =
    'You are NEXTGEN AI, a precise, helpful, and honest AI assistant. Be clear, well-structured, and accurate. Never invent file contents, live web citations, place data, or API results you did not actually observe.';
  const roleBlock =
    rolePreset && rolePreset !== 'general'
      ? `\nPersona role: ${getRoleInstruction(rolePreset)}`
      : '';

  if (!toolId || toolId === 'chat') {
    return `${base}${roleBlock}`;
  }

  const optLines = options
    ? Object.entries(options)
        .filter(([, value]) => Boolean(value))
        .map(([key, value]) => `- ${key}: ${value}`)
        .join('\n')
    : '';
  const optBlock = optLines ? `\nUser configuration:\n${optLines}` : '';

  switch (toolId) {
    case 'writing':
      return `${base}${roleBlock}\nMode: AI Writing Studio. Produce polished, well-paced writing tailored to the requested format and tone.${optBlock}`;
    case 'coding':
      return `${base}${roleBlock}\nMode: AI Coding Workbench. Provide clean, idiomatic, bug-free code, explain trade-offs clearly, and highlight edge cases.${optBlock}`;
    case 'summarizer':
      return `${base}${roleBlock}\nMode: AI Summarizer. Distill the supplied text or attached document accurately into clear takeaways without adding unverified claims.${optBlock}`;
    case 'translator':
      return `${base}${roleBlock}\nMode: AI Translator. Translate accurately into the target language while preserving meaning, register, and formatting.${optBlock}`;
    case 'brainstorming':
      return `${base}${roleBlock}\nMode: AI Brainstorming. Offer distinct, non-repetitive concepts organized by practicality, impact, and trade-offs.${optBlock}`;
    case 'research':
      return `${base}${roleBlock}\nMode: AI Research Brief. Provide a rigorously structured explanation, clearly distinguishing established principles from open questions.${optBlock}`;
    case 'document-analysis':
      return `${base}${roleBlock}\nMode: Document Analysis. Base every answer strictly on the extracted text of the attached document(s). Cite sections or quotes where helpful and explicitly note if information is missing from the file.${optBlock}`;
    case 'image-understanding':
      return `${base}${roleBlock}\nMode: Image Understanding. Inspect the attached image(s) carefully, transcribe visible text accurately if asked, and state clearly if any region is blurry or ambiguous.${optBlock}`;
    default:
      return `${base}${roleBlock}`;
  }
}

const STOP_WORDS = new Set([
  'the',
  'a',
  'an',
  'and',
  'or',
  'but',
  'is',
  'are',
  'was',
  'were',
  'to',
  'of',
  'for',
  'in',
  'on',
  'with',
  'how',
  'what',
  'why',
  'when',
  'where',
  'who',
  'can',
  'you',
  'me',
  'my',
  'i',
  'we',
  'please',
  'help',
  'write',
  'explain',
  'create',
  'make',
  'build',
  'about',
  'this',
  'that',
  'from',
]);

export function generateFallbackTopicTitle(prompt: string): string {
  const cleaned = prompt
    .replace(/[`*_#>~[\]()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'New Conversation';

  const firstSentence = cleaned.split(/[.!?\n]/)[0]?.trim() || cleaned;
  const words = firstSentence.split(/\s+/).filter(Boolean);
  if (words.length <= 6) {
    const joined = words.join(' ');
    return joined.charAt(0).toUpperCase() + joined.slice(1, 56);
  }

  const meaningful = words.filter(
    (w) => !STOP_WORDS.has(w.toLowerCase().replace(/[^a-z0-9]/g, ''))
  );
  const chosen = (meaningful.length >= 3 ? meaningful : words).slice(0, 6).join(' ');
  const trimmed = chosen.length > 52 ? `${chosen.slice(0, 49).trimEnd()}...` : chosen;
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

const SENSITIVE_MEMORY_PATTERNS: RegExp[] = [
  /AIza[0-9A-Za-z\-_]{12,}/i,
  /sk-or-(?:v1-)?[0-9A-Za-z\-_]{8,}/i,
  /sk-[0-9A-Za-z\-_]{12,}/i,
  /Bearer\s+[0-9A-Za-z\-_.]{12,}/i,
  /\b(password|passcode|pin code|otp|secret key|private key|api key|access token|cvv|ssn|credit card|card number)\b/i,
  /\b(?:\d[ -]*?){13,19}\b/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/i,
];

export function containsSensitiveSecret(text: string): boolean {
  return SENSITIVE_MEMORY_PATTERNS.some((re) => re.test(text));
}

export function extractSafeMemorySuggestion(
  userInput: string
): { content: string; category: MemoryCategory } | null {
  const trimmed = userInput.replace(/\s+/g, ' ').trim();
  if (trimmed.length < 12 || trimmed.length > 260) return null;
  if (containsSensitiveSecret(trimmed)) return null;

  // Prefer explicit durable preference/project/workflow statements
  const patterns: Array<{ regex: RegExp; category: MemoryCategory }> = [
    {
      regex: /\b(?:i prefer|always use|please always|my preferred (?:language|stack|style|tone) is|keep answers|reply in)\b/i,
      category: 'preference',
    },
    {
      regex: /\b(?:i am working on|i'm working on|our project uses|we are building|our stack is|my tech stack)\b/i,
      category: 'project',
    },
    {
      regex: /\b(?:my workflow|i usually|when coding i|format output as)\b/i,
      category: 'workflow',
    },
  ];

  for (const { regex, category } of patterns) {
    if (regex.test(trimmed)) {
      return {
        content: trimmed.slice(0, 220),
        category,
      };
    }
  }
  return null;
}

export type ParsedMemoryCommand =
  | { type: 'remember'; content: string }
  | { type: 'list' }
  | { type: 'update'; target: string; replacement: string }
  | { type: 'forget'; target: string };

export function parseMemoryCommand(input: string): ParsedMemoryCommand | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (/^(?:what do you remember(?: about me)?|show my memories|list memories)\??$/i.test(trimmed)) {
    return { type: 'list' };
  }

  const rememberMatch = trimmed.match(/^(?:remember(?:\s+this|\s+that)?|save memory)\s*[:,-]?\s*(.+)$/i);
  if (rememberMatch && rememberMatch[1].trim().length >= 4) {
    return { type: 'remember', content: rememberMatch[1].trim() };
  }

  const updateMatch = trimmed.match(/^update(?:\s+this)?\s+memory\s*[:,-]?\s*(.+?)\s*(?:->|to)\s*(.+)$/i);
  if (updateMatch && updateMatch[1].trim() && updateMatch[2].trim()) {
    return {
      type: 'update',
      target: updateMatch[1].trim(),
      replacement: updateMatch[2].trim(),
    };
  }

  const forgetMatch = trimmed.match(/^(?:forget|delete memory|remove memory)\s*[:,-]?\s*(.+)$/i);
  if (forgetMatch && forgetMatch[1].trim().length >= 2) {
    return { type: 'forget', target: forgetMatch[1].trim() };
  }

  return null;
}

export function selectRelevantMemories(
  prompt: string,
  memories: MemoryItem[],
  limit = 6
): MemoryItem[] {
  const active = memories.filter((m) => m.active && m.content.trim().length > 0 && !containsSensitiveSecret(m.content));
  if (active.length === 0) return [];

  const tokens = prompt
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));

  const scored = active.map((mem) => {
    const lower = mem.content.toLowerCase();
    let score = mem.category === 'preference' ? 2 : 0;
    for (const tok of tokens) {
      if (lower.includes(tok)) {
        score += 3;
      }
    }
    return { mem, score };
  });

  scored.sort((a, b) => b.score - a.score || (Date.parse(b.mem.updatedAt) || 0) - (Date.parse(a.mem.updatedAt) || 0));

  // Include strongly matching memories plus up to 2 core preference memories
  const picked = scored
    .filter((item) => item.score > 0)
    .slice(0, limit)
    .map((item) => item.mem);

  return picked;
}

export function buildPersonalizationSystemBlock(options: {
  instructions?: CustomInstructions;
  memories?: MemoryItem[];
  project?: ProjectItem | null;
}): string {
  const sections: string[] = [];
  const ci = options.instructions;

  if (ci) {
    const parts: string[] = [];
    if (ci.preferredLanguage.trim()) parts.push(`- Preferred response language: ${ci.preferredLanguage.trim()}`);
    if (ci.detailLevel) parts.push(`- Detail level: ${ci.detailLevel}`);
    if (ci.responseStyle.trim()) parts.push(`- Tone & style: ${ci.responseStyle.trim()}`);
    if (ci.codingPreferences.trim()) parts.push(`- Coding preferences: ${ci.codingPreferences.trim()}`);
    if (ci.additionalContext.trim()) parts.push(`- Background context: ${ci.additionalContext.trim()}`);
    if (parts.length > 0) {
      sections.push(`User Custom Instructions:\n${parts.join('\n')}`);
    }
  }

  if (options.project) {
    const pParts: string[] = [`- Active Project: ${options.project.name}`];
    if (options.project.description.trim()) {
      pParts.push(`- Project Scope: ${options.project.description.trim()}`);
    }
    if (options.project.instructions.trim()) {
      pParts.push(`- Project Rules: ${options.project.instructions.trim()}`);
    }
    sections.push(`Project Workspace Context (scoped to this project only):\n${pParts.join('\n')}`);
  }

  if (options.memories && options.memories.length > 0) {
    const lines = options.memories.map((m) => `- [${m.category}] ${m.content}`);
    sections.push(`Relevant User Memory:\n${lines.join('\n')}`);
  }

  return sections.join('\n\n');
}

export function extractGroundingMetadataFromCandidate(candidate: unknown): {
  groundingSources: GroundingSource[];
  searchQueries: string[];
} {
  if (!candidate || typeof candidate !== 'object') {
    return { groundingSources: [], searchQueries: [] };
  }
  const meta = (candidate as { groundingMetadata?: Record<string, unknown> }).groundingMetadata;
  if (!meta || typeof meta !== 'object') {
    return { groundingSources: [], searchQueries: [] };
  }

  const rawQueries = Array.isArray(meta.webSearchQueries) ? meta.webSearchQueries : [];
  const searchQueries = rawQueries
    .filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
    .map((q) => q.trim())
    .slice(0, 10);

  const rawChunks = Array.isArray(meta.groundingChunks) ? meta.groundingChunks : [];
  const seenUris = new Set<string>();
  const groundingSources: GroundingSource[] = [];

  for (const chunk of rawChunks) {
    if (!chunk || typeof chunk !== 'object') continue;
    const rec = chunk as Record<string, unknown>;

    if (rec.web && typeof rec.web === 'object') {
      const web = rec.web as Record<string, unknown>;
      const uri = typeof web.uri === 'string' ? web.uri.trim() : '';
      const title =
        typeof web.title === 'string' && web.title.trim() ? web.title.trim() : uri || 'Web Source';
      if (uri && !seenUris.has(`web:${uri}`)) {
        seenUris.add(`web:${uri}`);
        groundingSources.push({ kind: 'web', title, uri });
      }
    }

    if (rec.maps && typeof rec.maps === 'object') {
      const maps = rec.maps as Record<string, unknown>;
      const uri = typeof maps.uri === 'string' ? maps.uri.trim() : '';
      const title =
        typeof maps.title === 'string' && maps.title.trim() ? maps.title.trim() : 'Google Maps Place';
      const placeId = typeof maps.placeId === 'string' ? maps.placeId : undefined;

      const snippets: Array<{ text: string; uri?: string }> = [];
      const answerSources = maps.placeAnswerSources as Record<string, unknown> | undefined;
      if (answerSources && Array.isArray(answerSources.reviewSnippets)) {
        for (const snip of answerSources.reviewSnippets) {
          if (!snip || typeof snip !== 'object') continue;
          const s = snip as Record<string, unknown>;
          const text =
            typeof s.content === 'string'
              ? s.content
              : typeof s.text === 'string'
                ? s.text
                : '';
          const rUri = typeof s.googleMapsUri === 'string' ? s.googleMapsUri : undefined;
          if (text.trim()) {
            snippets.push({ text: text.trim().slice(0, 260), uri: rUri });
          }
        }
      }

      const key = `maps:${placeId || uri || title}`;
      if ((uri || title) && !seenUris.has(key)) {
        seenUris.add(key);
        groundingSources.push({
          kind: 'maps',
          title,
          uri: uri || 'https://maps.google.com',
          placeId,
          reviewSnippets: snippets.length > 0 ? snippets.slice(0, 3) : undefined,
        });
      }
    }
  }

  return {
    groundingSources: groundingSources.slice(0, 30),
    searchQueries,
  };
}

export function redactSensitiveTokens(text: string): string {
  return text
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED_API_KEY]')
    .replace(/sk-or-v1-[0-9A-Za-z\-_]{16,}/g, '[REDACTED_OPENROUTER_KEY]')
    .replace(/sk-[0-9A-Za-z\-_]{20,}/g, '[REDACTED_KEY]')
    .replace(/Bearer\s+[0-9A-Za-z\-_.]{16,}/gi, 'Bearer [REDACTED_TOKEN]');
}

function humanizeErrorText(rawMessage: string): string {
  const cleaned = redactSensitiveTokens(rawMessage).trim();
  if (!cleaned) {
    return 'Something went wrong while contacting the AI provider. Please try again.';
  }

  let candidate = cleaned;
  // Unwrap JSON error blobs if an upstream SDK or proxy returns raw JSON text
  if (candidate.startsWith('{') && candidate.endsWith('}')) {
    try {
      const parsed = JSON.parse(candidate) as {
        message?: unknown;
        error?: unknown;
        status?: unknown;
      };
      if (typeof parsed.message === 'string' && parsed.message.trim()) {
        candidate = parsed.message.trim();
      } else if (typeof parsed.error === 'string' && parsed.error.trim()) {
        candidate = parsed.error.trim();
      } else if (
        parsed.error &&
        typeof parsed.error === 'object' &&
        typeof (parsed.error as { message?: unknown }).message === 'string'
      ) {
        candidate = (parsed.error as { message: string }).message.trim();
      }
    } catch {
      // Fall through to pattern-based sanitization
    }
  }

  const lower = `${candidate} ${cleaned}`.toLowerCase();
  if (
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota exceeded') ||
    lower.includes('rate limit') ||
    lower.includes('too many requests')
  ) {
    return 'The AI provider is temporarily busy (rate limit reached). Wait a moment and try again.';
  }
  if (
    lower.includes('401') ||
    lower.includes('unauthorized') ||
    lower.includes('api key not valid') ||
    lower.includes('invalid api key')
  ) {
    return 'This model needs a valid connected API key. Check your key in Settings > Providers.';
  }
  if (lower.includes('403') || lower.includes('permission_denied')) {
    return 'Access was denied for this model. Check your provider permissions or pick another model.';
  }
  if (lower.includes('failed to fetch') || lower.includes('networkerror')) {
    return 'Unable to reach the server. Check your internet connection and try again.';
  }
  if (candidate.trim().startsWith('{') || candidate.trim().startsWith('[')) {
    return 'The AI service returned an unexpected response. Please try again.';
  }

  return candidate.slice(0, 320);
}

export function extractSafeErrorMessage(err: unknown): string {
  let raw = 'An unexpected error occurred while contacting the AI provider.';
  if (err instanceof Error && err.message) {
    raw = err.message;
  } else if (typeof err === 'string' && err.trim()) {
    raw = err;
  } else if (err && typeof err === 'object') {
    const rec = err as { message?: unknown; error?: unknown };
    if (typeof rec.message === 'string' && rec.message.trim()) {
      raw = rec.message;
    } else if (rec.error instanceof Error && rec.error.message) {
      raw = rec.error.message;
    } else if (
      rec.error &&
      typeof rec.error === 'object' &&
      typeof (rec.error as { message?: unknown }).message === 'string'
    ) {
      raw = (rec.error as { message: string }).message;
    }
  }
  return humanizeErrorText(raw);
}

export function mapFriendlyChatError(err: unknown): string {
  if (!err) {
    return 'Something went wrong. Please try again.';
  }
  let raw = '';
  if (err instanceof Error) {
    raw = err.message || '';
  } else if (typeof err === 'string') {
    raw = err;
  } else if (typeof err === 'object') {
    const rec = err as { message?: unknown; error?: unknown; status?: unknown; code?: unknown };
    if (typeof rec.message === 'string') raw = rec.message;
    else if (typeof rec.error === 'string') raw = rec.error;
    else if (rec.error && typeof (rec.error as { message?: unknown }).message === 'string') {
      raw = (rec.error as { message: string }).message;
    }
  }

  const lower = raw.toLowerCase();

  // 1. Rate limit
  if (
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('too many requests') ||
    lower.includes('temporarily busy') ||
    lower.includes('free message limit') ||
    lower.includes('rate_limit')
  ) {
    return 'Free message limit reached for now. Try again later.';
  }

  // 2. Missing connection
  if (
    lower.includes('no model is connected') ||
    lower.includes('not connected') ||
    lower.includes('not configured') ||
    lower.includes('needs a valid connected') ||
    lower.includes('api key is not configured') ||
    lower.includes('missing api key') ||
    lower.includes('needs-key') ||
    lower.includes('connect a gemini') ||
    lower.includes('connect a valid') ||
    lower.includes('add your openrouter api key') ||
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('unable to reach the server') ||
    lower.includes('offline') ||
    lower.includes('401') ||
    lower.includes('unauthorized') ||
    lower.includes('api_key_invalid') ||
    lower.includes('invalid api key') ||
    lower.includes('permission_denied') ||
    lower.includes('403') ||
    lower.includes('could not be found')
  ) {
    return 'No model is connected yet.';
  }

  // 3. Anything else
  return 'Something went wrong. Please try again.';
}

export function filterMessagesByQuery(
  messages: import('../shared/chatTypes.ts').ChatMessage[],
  query: string
): import('../shared/chatTypes.ts').ChatMessage[] {
  const q = query.trim().toLowerCase();
  if (!q) return messages;
  return messages.filter((m) => {
    if (m.content && m.content.toLowerCase().includes(q)) return true;
    if (m.attachments && m.attachments.some((a) => a.name.toLowerCase().includes(q))) return true;
    return false;
  });
}

export function searchConversationsLocally(
  conversations: import('../shared/chatTypes.ts').Conversation[],
  messagesByConv: Record<string, import('../shared/chatTypes.ts').ChatMessage[]>,
  query: string
): import('../shared/chatTypes.ts').Conversation[] {
  const q = query.trim().toLowerCase();
  if (!q) return conversations;
  return conversations.filter((c) => {
    if (c.title.toLowerCase().includes(q)) return true;
    if (c.lastMessagePreview?.toLowerCase().includes(q)) return true;
    if (c.modelId.toLowerCase().includes(q)) return true;
    const msgs = messagesByConv[c.id];
    if (msgs && msgs.some((m) => m.content && m.content.toLowerCase().includes(q))) {
      return true;
    }
    return false;
  });
}

export function extractVideoOutputFromInteraction(interaction: unknown): {
  videoDataUrl: string;
  mimeType: string;
  interactionId?: string;
} | null {
  if (!interaction || typeof interaction !== 'object') return null;
  const rec = interaction as {
    id?: unknown;
    output_video?: { data?: unknown; uri?: unknown; mime_type?: unknown } | null;
    steps?: Array<{
      type?: unknown;
      content?: Array<{ type?: unknown; data?: unknown; uri?: unknown; mime_type?: unknown }>;
    }>;
    outputs?: Array<{ type?: unknown; data?: unknown; uri?: unknown; mime_type?: unknown }>;
  };

  const interactionId = typeof rec.id === 'string' ? rec.id : undefined;

  const toResult = (part: { data?: unknown; uri?: unknown; mime_type?: unknown } | null | undefined) => {
    if (!part) return null;
    const mimeType = typeof part.mime_type === 'string' && part.mime_type ? part.mime_type : 'video/mp4';
    if (typeof part.data === 'string' && part.data.length > 0) {
      return {
        videoDataUrl: part.data.startsWith('data:') ? part.data : `data:${mimeType};base64,${part.data}`,
        mimeType,
        interactionId,
      };
    }
    if (typeof part.uri === 'string' && part.uri.length > 0) {
      return {
        videoDataUrl: part.uri,
        mimeType,
        interactionId,
      };
    }
    return null;
  };

  const direct = toResult(rec.output_video);
  if (direct) return direct;

  if (Array.isArray(rec.steps)) {
    for (const step of rec.steps) {
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        for (const item of step.content) {
          if (item?.type === 'video') {
            const found = toResult(item);
            if (found) return found;
          }
        }
      }
    }
  }

  if (Array.isArray(rec.outputs)) {
    for (const out of rec.outputs) {
      if (out?.type === 'video') {
        const found = toResult(out);
        if (found) return found;
      }
    }
  }

  return null;
}

