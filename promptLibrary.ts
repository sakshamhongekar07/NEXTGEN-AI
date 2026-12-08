export type PromptCategory =
  | 'Coding'
  | 'Writing'
  | 'Analysis'
  | 'Research'
  | 'Productivity'
  | 'Translation';

export interface PromptLibraryTemplate {
  id: string;
  title: string;
  category: PromptCategory;
  description: string;
  template: string;
  tags: string[];
}

export interface TemplateVariableDef {
  key: string;
  label: string;
  placeholder: string;
  multiline: boolean;
}

export const PROMPT_CATEGORIES: Array<'All' | PromptCategory> = [
  'All',
  'Coding',
  'Writing',
  'Analysis',
  'Research',
  'Productivity',
  'Translation',
];

export const PROMPT_LIBRARY_TEMPLATES: PromptLibraryTemplate[] = [
  {
    id: 'code-review-security',
    title: 'Code Review & Security Audit',
    category: 'Coding',
    description: 'Audit code for edge cases, security risks, performance bottlenecks, and clean fixes.',
    tags: ['security', 'bugfix', 'refactor'],
    template:
      'Review this {{language}} code focusing on {{focus}}. Identify bugs, security risks, and performance issues, then provide an improved version.\n\n```{{language}}\n{{code}}\n```',
  },
  {
    id: 'debug-root-cause',
    title: 'Debug Root Cause & Fix',
    category: 'Coding',
    description: 'Diagnose an error message and isolate the exact root cause with a verified fix.',
    tags: ['debugging', 'error', 'stacktrace'],
    template:
      'Help me debug this issue.\n\nError or symptom:\n{{error_message}}\n\nRelevant code:\n```\n{{code_snippet}}\n```\n\nExplain why it happens and show the cleanest fix.',
  },
  {
    id: 'system-architecture',
    title: 'System & API Architecture',
    category: 'Coding',
    description: 'Design scalable data models, API boundaries, caching, and failure handling.',
    tags: ['architecture', 'api', 'backend'],
    template:
      'Design a clean, resilient system architecture for {{system_goal}}.\n\nKey constraints & scale:\n{{constraints}}\n\nInclude component boundaries, data model, API endpoints, and failure modes.',
  },
  {
    id: 'write-executive-brief',
    title: 'Executive Summary & Takeaways',
    category: 'Writing',
    description: 'Distill dense notes or articles into crisp takeaways for a specific audience.',
    tags: ['summary', 'executive', 'notes'],
    template:
      'Summarize the following content for {{audience}} in a {{tone}} tone. Lead with the top 3 takeaways, key risks, and recommended next actions.\n\nContent:\n{{source_text}}',
  },
  {
    id: 'write-email-proposal',
    title: 'Polished Email or Proposal',
    category: 'Writing',
    description: 'Craft a clear, persuasive message tailored to your recipient and goal.',
    tags: ['email', 'communication', 'draft'],
    template:
      'Write a {{tone}} message to {{recipient}} with the goal of {{goal}}.\n\nKey points to include:\n{{key_points}}',
  },
  {
    id: 'write-article-outline',
    title: 'Article Hook & Structure',
    category: 'Writing',
    description: 'Generate compelling opening hooks and a tight outline for essays or posts.',
    tags: ['essay', 'storytelling', 'blog'],
    template:
      'Create 3 distinct opening hooks and a structured outline about {{topic}} aimed at {{target_reader}}.',
  },
  {
    id: 'analysis-decision-matrix',
    title: 'Decision & Trade-off Matrix',
    category: 'Analysis',
    description: 'Compare options objectively across weighted criteria, risks, and hidden costs.',
    tags: ['comparison', 'strategy', 'decision'],
    template:
      'Build a structured decision matrix to evaluate {{decision}}.\n\nCriteria that matter most:\n{{criteria}}\n\nConstraints:\n{{constraints}}\n\nEnd with a clear recommendation.',
  },
  {
    id: 'analysis-data-insights',
    title: 'Document & Findings Breakdown',
    category: 'Analysis',
    description: 'Extract patterns, anomalies, and concrete questions from raw text or reports.',
    tags: ['insights', 'audit', 'extraction'],
    template:
      'Analyze the material below and answer these questions: {{questions}}\n\nHighlight concrete facts, contradictions, and missing data.\n\nMaterial:\n{{material}}',
  },
  {
    id: 'research-first-principles',
    title: 'First-Principles Concept Guide',
    category: 'Research',
    description: 'Learn any complex subject via intuitive analogies and progressive depth.',
    tags: ['learning', 'mental-model', 'study'],
    template:
      'Explain {{concept}} from first principles for someone at a {{experience_level}} level. Use a memorable real-world analogy, key mechanics, and 2 common misconceptions.',
  },
  {
    id: 'research-tech-compare',
    title: 'Technology & Approach Comparison',
    category: 'Research',
    description: 'Contrast two tools, frameworks, or methods with concrete pros and cons.',
    tags: ['compare', 'benchmarks', 'evaluation'],
    template:
      'Compare {{option_a}} vs {{option_b}} specifically for {{use_case}}. Contrast developer ergonomics, performance, limitations, and when to choose each.',
  },
  {
    id: 'productivity-study-plan',
    title: 'Focused Study & Recall Plan',
    category: 'Productivity',
    description: 'Turn a syllabus or topic into a structured active-recall study schedule.',
    tags: ['study', 'flashcards', 'schedule'],
    template:
      'Build a {{duration}} active-recall study plan to master {{subject}} with {{daily_time}} per day. Include practice milestones and review checkpoints.',
  },
  {
    id: 'productivity-meeting-actions',
    title: 'Meeting Notes to Action Items',
    category: 'Productivity',
    description: 'Convert messy meeting transcripts into decisions, owners, and open questions.',
    tags: ['meeting', 'tasks', 'summary'],
    template:
      'Turn these raw notes into structured Decisions Made, Action Items (with suggested owners), and Open Questions:\n\n{{notes}}',
  },
  {
    id: 'translation-nuanced',
    title: 'Nuanced Context Translation',
    category: 'Translation',
    description: 'Translate text accurately while preserving register, idioms, and formatting.',
    tags: ['translate', 'localization', 'language'],
    template:
      'Translate the text below into {{target_language}} using a {{register}} register. Preserve formatting and explain any tricky idiomatic choices briefly.\n\nText:\n{{text}}',
  },
];

const MULTILINE_KEYS = new Set([
  'code',
  'code_snippet',
  'error_message',
  'source_text',
  'key_points',
  'constraints',
  'material',
  'notes',
  'text',
  'questions',
  'criteria',
]);

function humanizeVariableKey(key: string): string {
  return key
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

/**
 * Extracts ordered, unique {{variable}} tokens from a prompt template.
 */
export function extractTemplateVariables(template: string): TemplateVariableDef[] {
  const seen = new Set<string>();
  const vars: TemplateVariableDef[] = [];
  const regex = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(template)) !== null) {
    const key = match[1];
    if (seen.has(key)) continue;
    seen.add(key);
    const label = humanizeVariableKey(key);
    vars.push({
      key,
      label,
      placeholder: `Enter ${label.toLowerCase()}...`,
      multiline: MULTILINE_KEYS.has(key),
    });
  }

  return vars;
}

/**
 * Substitutes {{variable}} tokens in a template with user-provided values.
 * Unfilled variables gracefully render as [variable label] so users notice remaining slots.
 */
export function interpolatePromptTemplate(
  template: string,
  values: Record<string, string>
): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key: string) => {
    const val = values[key]?.trim();
    if (val) return val;
    return `[${humanizeVariableKey(key)}]`;
  });
}

/**
 * Filters prompt templates by category and free-text search query.
 */
export function filterPromptLibrary(
  templates: PromptLibraryTemplate[],
  options: { category?: 'All' | PromptCategory; query?: string }
): PromptLibraryTemplate[] {
  const { category = 'All', query = '' } = options;
  const q = query.trim().toLowerCase();

  return templates.filter((item) => {
    if (category !== 'All' && item.category !== category) {
      return false;
    }
    if (!q) return true;
    return (
      item.title.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q) ||
      item.tags.some((t) => t.toLowerCase().includes(q))
    );
  });
}

// Templates are stored only on this device in localStorage (user text only; no keys, tokens, or server data).
export interface UserPromptTemplate {
  id: string;
  name: string;
  text: string;
  createdAt: string;
}

const USER_TEMPLATES_STORAGE_KEY = 'nextgen_user_prompt_templates_v1';

export function loadUserPromptTemplates(): UserPromptTemplate[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(USER_TEMPLATES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is UserPromptTemplate =>
        Boolean(
          item &&
          typeof item === 'object' &&
          typeof item.id === 'string' &&
          typeof item.name === 'string' &&
          typeof item.text === 'string'
        )
      )
      .map((item) => ({
        id: String(item.id).slice(0, 64),
        name: String(item.name).slice(0, 80),
        text: String(item.text).slice(0, 10000),
        createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
      }));
  } catch {
    return [];
  }
}

export function saveUserPromptTemplate(name: string, text: string): UserPromptTemplate | null {
  const trimmedName = name.trim();
  const trimmedText = text.trim();
  if (!trimmedName || !trimmedText) return null;
  const current = loadUserPromptTemplates();
  const newTemplate: UserPromptTemplate = {
    id: `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: trimmedName.slice(0, 80),
    text: trimmedText.slice(0, 10000),
    createdAt: new Date().toISOString(),
  };
  const updated = [newTemplate, ...current.filter((t) => t.id !== newTemplate.id)].slice(0, 50);
  try {
    window.localStorage.setItem(USER_TEMPLATES_STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // quota or storage disabled
  }
  return newTemplate;
}

export function deleteUserPromptTemplate(id: string): void {
  const current = loadUserPromptTemplates();
  const updated = current.filter((t) => t.id !== id);
  try {
    window.localStorage.setItem(USER_TEMPLATES_STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // ignore
  }
}
