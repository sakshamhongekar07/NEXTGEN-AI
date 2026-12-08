import type { AIModel } from '../shared/chatTypes.ts';

export type StarterPromptCategory =
  | 'education'
  | 'writing'
  | 'research'
  | 'productivity'
  | 'business'
  | 'everyday'
  | 'coding';

export interface StarterPromptItem {
  id: string;
  category: StarterPromptCategory;
  categoryLabel: string;
  title: string;
  prompt: string;
  requiresReasoning?: boolean;
  searchAffinity?: boolean;
  mapsAffinity?: boolean;
}

export const STARTER_PROMPT_POOL: StarterPromptItem[] = [
  // Education & Learning
  {
    id: 'edu-quantum',
    category: 'education',
    categoryLabel: 'Education',
    title: 'Explain quantum computing simply',
    prompt:
      'Explain how quantum computing works using everyday analogies, then contrast qubits with classical bits.',
  },
  {
    id: 'edu-math',
    category: 'education',
    categoryLabel: 'Education',
    title: "Teach Bayes' theorem step by step",
    prompt:
      "Teach me Bayes' theorem step by step with an intuitive medical-testing example and a quick practice problem.",
    requiresReasoning: true,
  },
  {
    id: 'edu-revision',
    category: 'education',
    categoryLabel: 'Education',
    title: 'Create a 7-day exam revision plan',
    prompt:
      'Create a focused 7-day exam revision schedule using spaced repetition and active recall techniques.',
  },

  // Writing & Creativity
  {
    id: 'write-scifi',
    category: 'writing',
    categoryLabel: 'Creativity',
    title: 'Create an imaginative sci-fi story',
    prompt:
      'Write a vivid 400-word sci-fi short story about an archivist who discovers an unspoken message inside Earth’s oldest orbital satellite.',
  },
  {
    id: 'write-polish',
    category: 'writing',
    categoryLabel: 'Writing',
    title: 'Elevate an article opening hook',
    prompt:
      'Give me 3 compelling ways to rewrite a dry essay introduction so readers immediately care about the central question.',
  },
  {
    id: 'write-brainstorm',
    category: 'writing',
    categoryLabel: 'Creativity',
    title: 'Brainstorm creative campaign themes',
    prompt:
      'Brainstorm 6 memorable storytelling angles and visual taglines for launching an independent eco-friendly design studio.',
  },

  // Research & Knowledge
  {
    id: 'res-energy',
    category: 'research',
    categoryLabel: 'Research',
    title: 'Compare electric and hydrogen vehicles',
    prompt:
      'Compare battery-electric and hydrogen fuel-cell vehicles across energy efficiency, refueling speed, infrastructure cost, and heavy-transport use cases.',
    searchAffinity: true,
  },
  {
    id: 'res-crispr',
    category: 'research',
    categoryLabel: 'Research',
    title: 'Explore CRISPR gene editing breakthroughs',
    prompt:
      'Summarize recent milestones in CRISPR base editing and prime editing, including key clinical applications and ethical safeguards.',
    searchAffinity: true,
    requiresReasoning: true,
  },
  {
    id: 'res-cities',
    category: 'research',
    categoryLabel: 'Explore',
    title: 'Plan a walkable weekend city itinerary',
    prompt:
      'Suggest a balanced 2-day walkable cultural and food itinerary with neighborhoods, transit tips, and hidden local spots.',
    mapsAffinity: true,
  },

  // Productivity & Planning
  {
    id: 'prod-study',
    category: 'productivity',
    categoryLabel: 'Productivity',
    title: 'Build a productive weekly study plan',
    prompt:
      'Design a realistic weekly study and deep-work timetable balancing focused 50-minute blocks, breaks, and Friday review.',
  },
  {
    id: 'prod-presentation',
    category: 'productivity',
    categoryLabel: 'Planning',
    title: 'Structure a 10-minute presentation',
    prompt:
      'Outline a crisp 8-slide structure for a 10-minute presentation that persuades skeptical stakeholders with clear evidence.',
  },
  {
    id: 'prod-project',
    category: 'productivity',
    categoryLabel: 'Planning',
    title: 'Organize a 4-week project milestone map',
    prompt:
      'Break a 4-week team launch down into weekly milestones, owner roles, risk checks, and lightweight status rituals.',
  },

  // Business & Innovation
  {
    id: 'biz-startup',
    category: 'business',
    categoryLabel: 'Business',
    title: 'Develop a sustainable startup concept',
    prompt:
      'Develop a practical startup concept tackling neighborhood food waste, including target users, unit economics, and MVP validation.',
  },
  {
    id: 'biz-spec',
    category: 'business',
    categoryLabel: 'Innovation',
    title: 'Draft a crisp product concept brief',
    prompt:
      'Turn a rough app idea into a one-page product concept covering problem statement, target persona, differentiation, and launch risks.',
  },
  {
    id: 'biz-challenge',
    category: 'business',
    categoryLabel: 'Strategy',
    title: 'Analyze a customer retention drop',
    prompt:
      'Walk through a structured root-cause framework to diagnose why mobile user retention drops after week two and propose high-leverage experiments.',
    requiresReasoning: true,
  },

  // Everyday Assistance
  {
    id: 'life-simplify',
    category: 'everyday',
    categoryLabel: 'Everyday',
    title: 'Explain inflation & interest rates simply',
    prompt:
      'Explain how central bank interest rates affect everyday mortgages, savings accounts, and grocery prices in plain language.',
  },
  {
    id: 'life-translate',
    category: 'everyday',
    categoryLabel: 'Everyday',
    title: 'Translate & adapt natural travel phrases',
    prompt:
      'Teach me 10 polite, natural Japanese phrases for cafes, trains, and asking directions with pronunciation tips.',
  },
  {
    id: 'life-meal',
    category: 'everyday',
    categoryLabel: 'Everyday',
    title: 'Plan a quick 5-day weeknight menu',
    prompt:
      'Create a 5-day 25-minute weeknight dinner plan with overlapping fresh ingredients and a compact grocery list.',
  },

  // Technology & Coding (balanced minority, never dominates)
  {
    id: 'tech-api',
    category: 'coding',
    categoryLabel: 'Tech & Code',
    title: 'Design a resilient TypeScript API',
    prompt:
      'Design clean Express + TypeScript error-handling middleware with typed error codes and request validation.',
  },
  {
    id: 'tech-react',
    category: 'coding',
    categoryLabel: 'Tech & Code',
    title: 'Fix race conditions in async React',
    prompt:
      'Explain why race conditions happen in async React effects and show how AbortController prevents stale updates.',
  },
];

const CATEGORY_ROTATION_SETS: StarterPromptCategory[][] = [
  ['education', 'writing', 'productivity', 'research'],
  ['research', 'business', 'everyday', 'coding'],
  ['education', 'business', 'writing', 'everyday'],
  ['productivity', 'research', 'coding', 'writing'],
  ['everyday', 'education', 'research', 'business'],
];

export function selectDiverseStarterPrompts(options: {
  model?: AIModel;
  searchEnabled?: boolean;
  mapsEnabled?: boolean;
  rotationSeed?: number;
}): StarterPromptItem[] {
  const { model, searchEnabled = false, mapsEnabled = false, rotationSeed = 0 } = options;
  const seed = Math.abs(Math.floor(rotationSeed));

  const supportsReasoning = Boolean(model?.capabilities?.includes('reasoning'));
  const supportsCoding = Boolean(model?.capabilities?.includes('coding'));

  let categories = [
    ...CATEGORY_ROTATION_SETS[seed % CATEGORY_ROTATION_SETS.length],
  ];

  // Prioritize Search/Maps-friendly exploration when grounding is active
  if ((searchEnabled || mapsEnabled) && !categories.includes('research')) {
    categories[categories.length - 1] = 'research';
  }
  // Keep coding balanced (never more than 1 slot, and skip coding if model lacks coding tag)
  if (!supportsCoding) {
    categories = categories.map((c) => (c === 'coding' ? 'everyday' : c));
  }

  // Ensure strictly 4 unique categories
  const uniqueCategories: StarterPromptCategory[] = [];
  for (const cat of categories) {
    if (!uniqueCategories.includes(cat)) {
      uniqueCategories.push(cat);
    }
  }
  const fallbackOrder: StarterPromptCategory[] = [
    'education',
    'writing',
    'research',
    'productivity',
    'business',
    'everyday',
  ];
  for (const fb of fallbackOrder) {
    if (uniqueCategories.length >= 4) break;
    if (!uniqueCategories.includes(fb)) uniqueCategories.push(fb);
  }

  return uniqueCategories.slice(0, 4).map((cat, idx) => {
    const candidates = STARTER_PROMPT_POOL.filter((item) => item.category === cat);
    const prioritized = [...candidates].sort((a, b) => {
      let scoreA = 0;
      let scoreB = 0;
      if (mapsEnabled) {
        if (a.mapsAffinity) scoreA += 4;
        if (b.mapsAffinity) scoreB += 4;
      }
      if (searchEnabled) {
        if (a.searchAffinity) scoreA += 3;
        if (b.searchAffinity) scoreB += 3;
      }
      if (supportsReasoning) {
        if (a.requiresReasoning) scoreA += 2;
        if (b.requiresReasoning) scoreB += 2;
      }
      return scoreB - scoreA;
    });

    const pickIdx = (seed + idx) % prioritized.length;
    return prioritized[pickIdx];
  });
}
