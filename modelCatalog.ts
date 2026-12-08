import type { AIModel, ModelCategory, ModelPricingTier, ProviderId } from '../shared/chatTypes.ts';

export const MODEL_CATEGORIES: Array<{
  id: ModelCategory;
  title: string;
  description: string;
}> = [
  {
    id: 'gemini',
    title: 'Google Gemini',
    description: 'Official Gemini API models including Hydrogen, Flash Lite, Neon, Carbon, and discovered models.',
  },
  {
    id: 'openrouter',
    title: 'OpenRouter',
    description: 'OpenRouter Free Models Router and dynamically retrieved multi-provider models.',
  },
  {
    id: 'free',
    title: 'Free Models',
    description: 'Models with verified zero-cost tier or openrouter/free routing.',
  },
  {
    id: 'advanced',
    title: 'Advanced Models',
    description: 'High-reasoning, deep-research, and frontier coding models.',
  },
];

export interface OpenRouterPricingInput {
  prompt?: string;
  completion?: string;
  image?: string;
  request?: string;
}

export function formatOpenRouterPricing(
  pricing?: OpenRouterPricingInput,
  modelId?: string
): {
  label: string;
  isFreeVerified: boolean;
  pricingTier: ModelPricingTier;
} {
  if (modelId === 'openrouter/free') {
    return {
      label: '$0.00 — Verified Free Models Router (auto-routes to free models)',
      isFreeVerified: true,
      pricingTier: 'router',
    };
  }

  if (!pricing || pricing.prompt === undefined || pricing.completion === undefined) {
    return {
      label: 'Pricing Unknown — verify on OpenRouter before use',
      isFreeVerified: false,
      pricingTier: 'unknown',
    };
  }

  const promptNum = Number.parseFloat(pricing.prompt);
  const completionNum = Number.parseFloat(pricing.completion);
  const imageNum = pricing.image !== undefined ? Number.parseFloat(pricing.image) : 0;
  const requestNum = pricing.request !== undefined ? Number.parseFloat(pricing.request) : 0;

  if (Number.isNaN(promptNum) || Number.isNaN(completionNum)) {
    return {
      label: 'Pricing Unknown — verify on OpenRouter before use',
      isFreeVerified: false,
      pricingTier: 'unknown',
    };
  }

  // OpenRouter uses negative sentinel values (e.g. -1) for dynamic/meta routers
  if (promptNum < 0 || completionNum < 0 || imageNum < 0 || requestNum < 0) {
    return {
      label: 'Dynamic router pricing (varies by routed model)',
      isFreeVerified: false,
      pricingTier: 'router',
    };
  }

  const safeImageNum = Number.isNaN(imageNum) ? 0 : imageNum;
  const safeRequestNum = Number.isNaN(requestNum) ? 0 : requestNum;

  if (promptNum === 0 && completionNum === 0 && safeImageNum === 0 && safeRequestNum === 0) {
    return {
      label: '$0.00 — Verified free tier on OpenRouter',
      isFreeVerified: true,
      pricingTier: 'verified-free',
    };
  }

  if (promptNum === 0 && completionNum === 0 && (safeImageNum > 0 || safeRequestNum > 0)) {
    return {
      label: `Paid per-image / per-request charges ($${safeImageNum.toFixed(4)} img / $${safeRequestNum.toFixed(4)} req)`,
      isFreeVerified: false,
      pricingTier: 'paid',
    };
  }

  const promptPerM = (promptNum * 1_000_000).toFixed(2);
  const compPerM = (completionNum * 1_000_000).toFixed(2);
  return {
    label: `$${promptPerM} in / $${compPerM} out per 1M tokens`,
    isFreeVerified: false,
    pricingTier: 'paid',
  };
}

export function isVerifiedFreeModel(model: AIModel): boolean {
  if (model.requiresPaidTier) return false;
  if (model.availability === 'paid-tier') return false;
  if (model.pricingTier === 'paid' || model.pricingTier === 'unknown') return false;
  if (model.id === 'openrouter/free') return true;
  return model.isFreeVerified === true;
}

export function isAdvancedModel(model: AIModel): boolean {
  if (model.capabilities.includes('reasoning')) return true;
  if (model.requiresPaidTier) return true;
  return /(neon|carbon|argon|pro|ultra|sonnet|opus|deepseek-r1|o1|o3|codex|70b|72b|405b)/i.test(
    model.id
  );
}

export interface DetailedModelStatus {
  label: string;
  tone: 'success' | 'cyan' | 'warning' | 'danger' | 'neutral';
  description: string;
}

export function getDetailedModelStatus(model: AIModel): DetailedModelStatus {
  if (model.availability === 'needs-key') {
    return {
      label: 'API Key Required',
      tone: 'warning',
      description: `Connect a valid ${model.provider === 'gemini' ? 'Google Gemini' : 'OpenRouter'} API key to use this model.`,
    };
  }
  if (model.verificationStatus === 'unauthorized') {
    return {
      label: 'Unauthorized',
      tone: 'danger',
      description: model.verificationNote || 'API key rejected or lacks permission for this model.',
    };
  }
  if (model.verificationStatus === 'rate-limited') {
    return {
      label: 'Rate Limited',
      tone: 'warning',
      description: model.verificationNote || 'Provider quota or rate limit temporarily reached.',
    };
  }
  if (model.verificationStatus === 'paid-tier-required' || model.availability === 'paid-tier') {
    return {
      label: 'Paid Tier',
      tone: 'warning',
      description: model.verificationNote || 'Requires paid billing or explicit paid-model confirmation.',
    };
  }
  if (model.verificationStatus === 'unavailable' || model.availability === 'unavailable') {
    return {
      label: 'Unavailable',
      tone: 'danger',
      description: model.verificationNote || 'Model is unavailable or unsupported on the active account.',
    };
  }
  if (model.verificationStatus === 'verification-failed') {
    return {
      label: 'Verification Failed',
      tone: 'danger',
      description: model.verificationNote || 'Live probe failed — verify key or retry.',
    };
  }
  if (isVerifiedFreeModel(model)) {
    return {
      label: model.verificationStatus === 'verified' ? 'Verified Free' : 'Free Tier',
      tone: 'success',
      description: model.verificationNote || 'Verified zero-cost inference path.',
    };
  }
  if (model.pricingTier === 'unknown' && model.verificationStatus === 'unverified') {
    return {
      label: 'Pricing Unknown',
      tone: 'neutral',
      description: model.verificationNote || 'Live pricing has not been confirmed yet.',
    };
  }
  if (model.verificationStatus === 'verified' || model.availability === 'ready') {
    return {
      label: model.verificationStatus === 'verified' ? 'Available' : 'Ready',
      tone: model.verificationStatus === 'verified' ? 'success' : 'cyan',
      description: model.verificationNote || 'Connected and ready for requests.',
    };
  }
  return {
    label: 'Unverified',
    tone: 'neutral',
    description: model.verificationNote || 'Run live verification to confirm availability.',
  };
}

export function categorizeModels(models: AIModel[]): Record<ModelCategory, AIModel[]> {
  const result: Record<ModelCategory, AIModel[]> = {
    gemini: [],
    openrouter: [],
    free: [],
    advanced: [],
  };

  for (const model of models) {
    if (model.provider === 'gemini') {
      result.gemini.push(model);
    } else if (model.provider === 'openrouter') {
      result.openrouter.push(model);
    }

    if (isVerifiedFreeModel(model)) {
      result.free.push(model);
    }
    if (isAdvancedModel(model)) {
      result.advanced.push(model);
    }
  }

  return result;
}

export function filterModels(
  models: AIModel[],
  options: {
    query?: string;
    category?: 'all' | ModelCategory;
    provider?: 'all' | ProviderId;
    freeOnly?: boolean;
  }
): AIModel[] {
  const q = (options.query ?? '').trim().toLowerCase();
  const category = options.category ?? 'all';
  const provider = options.provider ?? 'all';
  const freeOnly = options.freeOnly ?? false;

  return models.filter((model) => {
    if (provider !== 'all' && model.provider !== provider) return false;
    if (freeOnly && !isVerifiedFreeModel(model)) return false;

    if (category === 'gemini' && model.provider !== 'gemini') return false;
    if (category === 'openrouter' && model.provider !== 'openrouter') return false;
    if (category === 'free' && !isVerifiedFreeModel(model)) return false;
    if (category === 'advanced' && !isAdvancedModel(model)) return false;

    if (!q) return true;
    return (
      model.name.toLowerCase().includes(q) ||
      model.id.toLowerCase().includes(q) ||
      model.description.toLowerCase().includes(q) ||
      model.provider.toLowerCase().includes(q) ||
      model.pricingLabel.toLowerCase().includes(q) ||
      model.capabilities.some((c) => c.toLowerCase().includes(q))
    );
  });
}

export function findVerifiedFreeTextModel(
  models: AIModel[],
  providers: import('../shared/chatTypes.ts').AIProviderStatus[],
  preferredProvider?: ProviderId,
  preferredModelId?: string
): AIModel | null {
  const isProvReady = (provId: ProviderId) => {
    const prov = providers.find((p) => p.id === provId);
    return prov ? prov.available : false;
  };

  const eligible = models.filter(
    (m) =>
      isProvReady(m.provider) &&
      m.availability === 'ready' &&
      isVerifiedFreeModel(m) &&
      m.supportsDocuments
  );

  if (eligible.length === 0) return null;

  if (preferredModelId) {
    const prefMatch = eligible.find(
      (m) => m.id === preferredModelId && (!preferredProvider || m.provider === preferredProvider)
    );
    if (prefMatch) return prefMatch;
  }

  // Prefer default gemini model first if ready and free
  const def = eligible.find((m) => m.id === 'gemini-4-hydrogen' && m.provider === 'gemini');
  if (def) return def;

  return eligible[0];
}

export function findVerifiedFreeVisionModel(
  models: AIModel[],
  providers: import('../shared/chatTypes.ts').AIProviderStatus[],
  preferredProvider?: ProviderId,
  preferredModelId?: string
): AIModel | null {
  const isProvReady = (provId: ProviderId) => {
    const prov = providers.find((p) => p.id === provId);
    return prov ? prov.available : false;
  };

  const eligible = models.filter(
    (m) =>
      isProvReady(m.provider) &&
      m.availability === 'ready' &&
      isVerifiedFreeModel(m) &&
      m.supportsVision &&
      !m.isRouter
  );

  if (eligible.length === 0) return null;

  if (preferredModelId) {
    const prefMatch = eligible.find(
      (m) => m.id === preferredModelId && (!preferredProvider || m.provider === preferredProvider)
    );
    if (prefMatch) return prefMatch;
  }

  const def = eligible.find((m) => m.id === 'gemini-4-hydrogen' && m.provider === 'gemini');
  if (def) return def;

  return eligible[0];
}
