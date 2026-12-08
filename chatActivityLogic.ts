import type {
  ActivityStep,
  ActivityStepKind,
  AttachmentMetadata,
  GroundingSource,
  LiveActivityState,
  RequestLifecyclePhase,
  ServerActivityEventPayload,
  ToolId,
} from '../shared/chatTypes.ts';

export type CoordinatedOrbMode =
  | 'idle'
  | 'preparing'
  | 'thinking'
  | 'streaming'
  | 'completed'
  | 'stopped'
  | 'error';

export function mapPhaseToOrbMode(phase: RequestLifecyclePhase): CoordinatedOrbMode {
  switch (phase) {
    case 'preparing':
      return 'preparing';
    case 'thinking':
      return 'thinking';
    case 'generating':
      return 'streaming';
    case 'completed':
      return 'completed';
    case 'stopped':
      return 'stopped';
    case 'error':
      return 'error';
    case 'idle':
    default:
      return 'idle';
  }
}

export function createInitialActivityState(options: {
  messageId: string;
  modelLabel?: string;
  toolId?: ToolId;
  attachments?: AttachmentMetadata[];
  now?: number;
}): LiveActivityState {
  const now = options.now ?? Date.now();
  const docs = (options.attachments ?? []).filter((a) => a.kind === 'document');
  const images = (options.attachments ?? []).filter((a) => a.kind === 'image');

  const steps: ActivityStep[] = [
    {
      id: 'understanding',
      kind: 'understanding',
      title: 'Understanding your question',
      status: 'active',
      startedAt: now,
    },
  ];

  if (docs.length > 0) {
    const names = docs.map((d) => d.name).slice(0, 2).join(', ');
    const extra = docs.length > 2 ? ` +${docs.length - 2} more` : '';
    steps.push({
      id: 'reading-files',
      kind: 'reading-files',
      title: 'Reading uploaded files',
      detail: `${names}${extra}`,
      status: 'pending',
      startedAt: now,
    });
  }

  if (images.length > 0) {
    const names = images.map((i) => i.name).slice(0, 2).join(', ');
    const extra = images.length > 2 ? ` +${images.length - 2} more` : '';
    steps.push({
      id: 'understanding-image',
      kind: 'understanding-image',
      title: images.length > 1 ? 'Understanding images' : 'Understanding an image',
      detail: `${names}${extra}`,
      status: 'pending',
      startedAt: now,
    });
  }

  return {
    messageId: options.messageId,
    phase: 'preparing',
    steps,
    startedAt: now,
    modelLabel: options.modelLabel,
    toolId: options.toolId,
  };
}

function upsertStep(
  steps: ActivityStep[],
  kind: ActivityStepKind,
  title: string,
  status: ActivityStep['status'],
  now: number,
  detail?: string
): ActivityStep[] {
  const next = steps.map((s) => {
    if (status === 'active' && s.kind !== kind && s.status === 'active') {
      return {
        ...s,
        status: 'completed' as const,
        completedAt: s.completedAt ?? now,
      };
    }
    return s;
  });

  const existingIdx = next.findIndex((s) => s.kind === kind);
  if (existingIdx >= 0) {
    const existing = next[existingIdx];
    next[existingIdx] = {
      ...existing,
      title: title || existing.title,
      detail: detail ?? existing.detail,
      status,
      completedAt: status === 'completed' ? existing.completedAt ?? now : undefined,
    };
    return next;
  }

  const firstPendingIdx = next.findIndex((s) => s.status === 'pending');
  const inserted: ActivityStep = {
    id: kind,
    kind,
    title,
    detail,
    status,
    startedAt: now,
    completedAt: status === 'completed' ? now : undefined,
  };

  if (firstPendingIdx >= 0 && status !== 'pending') {
    next.splice(firstPendingIdx, 0, inserted);
  } else {
    next.push(inserted);
  }
  return next;
}

export function applyServerActivityEvent(
  state: LiveActivityState,
  event: ServerActivityEventPayload,
  now = Date.now()
): LiveActivityState {
  if (state.phase === 'stopped' || state.phase === 'completed' || state.phase === 'error') {
    return state;
  }

  const nextSteps = upsertStep(
    state.steps,
    event.kind,
    event.title,
    event.status,
    now,
    event.detail
  );

  let nextPhase: RequestLifecyclePhase = state.phase;
  if (event.kind === 'generating' || event.kind === 'writing-code') {
    nextPhase = 'generating';
  } else if (state.phase === 'preparing') {
    nextPhase = 'thinking';
  }

  return {
    ...state,
    phase: nextPhase,
    steps: nextSteps,
  };
}

export function applyGroundingActivity(
  state: LiveActivityState,
  meta: {
    searchQueries?: string[];
    groundingSources?: GroundingSource[];
  },
  now = Date.now()
): LiveActivityState {
  if (state.phase === 'stopped' || state.phase === 'completed' || state.phase === 'error') {
    return state;
  }

  const queries = (meta.searchQueries ?? []).filter((q) => Boolean(q && q.trim()));
  const sources = meta.groundingSources ?? [];
  if (queries.length === 0 && sources.length === 0) {
    return state;
  }

  let steps = state.steps;
  const querySummary =
    queries.length > 0 ? queries.slice(0, 2).join(' · ') : undefined;

  if (queries.length > 0) {
    steps = upsertStep(
      steps,
      'searching',
      'Searching for information',
      sources.length > 0 ? 'completed' : 'active',
      now,
      querySummary
    );
  }

  if (sources.length > 0) {
    const mapsCount = sources.filter((s) => s.kind === 'maps').length;
    const detail =
      mapsCount > 0 && mapsCount === sources.length
        ? `${sources.length} place${sources.length === 1 ? '' : 's'} verified`
        : `${sources.length} source${sources.length === 1 ? '' : 's'} gathered`;
    steps = upsertStep(steps, 'gathering', 'Gathering information', 'completed', now, detail);
    steps = upsertStep(steps, 'checking-results', 'Checking results', 'active', now);
  }

  return {
    ...state,
    phase: state.phase === 'preparing' ? 'thinking' : state.phase,
    steps,
  };
}

export function transitionToGenerating(
  state: LiveActivityState,
  now = Date.now()
): LiveActivityState {
  if (state.phase === 'stopped' || state.phase === 'completed' || state.phase === 'error') {
    return state;
  }

  const settledSteps = state.steps
    .filter((s) => s.status !== 'pending')
    .map((s) =>
      s.status === 'active' && s.kind !== 'generating' && s.kind !== 'writing-code'
        ? { ...s, status: 'completed' as const, completedAt: s.completedAt ?? now }
        : s
    );

  const isCoding = state.toolId === 'coding';
  const genKind: ActivityStepKind = isCoding ? 'writing-code' : 'generating';
  const genTitle = isCoding ? 'Writing code' : 'Generating response';

  const nextSteps = upsertStep(settledSteps, genKind, genTitle, 'active', now);

  return {
    ...state,
    phase: 'generating',
    steps: nextSteps,
  };
}

export function completeActivityState(
  state: LiveActivityState,
  now = Date.now()
): LiveActivityState {
  if (state.phase === 'stopped' || state.phase === 'error') {
    return state;
  }

  const completedSteps = state.steps
    .filter((s) => s.status !== 'pending')
    .map((s) =>
      s.status === 'active'
        ? { ...s, status: 'completed' as const, completedAt: s.completedAt ?? now }
        : s
    );

  return {
    ...state,
    phase: 'completed',
    steps: completedSteps,
    endedAt: state.endedAt ?? now,
  };
}

export function cancelActivityState(
  state: LiveActivityState,
  now = Date.now()
): LiveActivityState {
  if (state.phase === 'completed' || state.phase === 'error') {
    return state;
  }

  const cancelledSteps = state.steps.map((s) =>
    s.status === 'active' || s.status === 'pending'
      ? { ...s, status: 'cancelled' as const, completedAt: s.completedAt ?? now }
      : s
  );

  return {
    ...state,
    phase: 'stopped',
    steps: cancelledSteps,
    endedAt: state.endedAt ?? now,
  };
}

export function failActivityState(
  state: LiveActivityState,
  errorMessage: string,
  now = Date.now()
): LiveActivityState {
  const cleanMsg = errorMessage.trim() || 'Request failed.';
  const hadActive = state.steps.some((s) => s.status === 'active');

  let failedSteps: ActivityStep[] = state.steps
    .filter((s) => s.status !== 'pending')
    .map((s) => {
      if (s.status === 'active') {
        return {
          ...s,
          status: 'failed' as const,
          detail: cleanMsg,
          completedAt: s.completedAt ?? now,
        };
      }
      return s;
    });

  if (!hadActive) {
    failedSteps = [
      ...failedSteps,
      {
        id: 'thinking',
        kind: 'thinking',
        title: 'Request interrupted',
        detail: cleanMsg,
        status: 'failed',
        startedAt: now,
        completedAt: now,
      },
    ];
  }

  return {
    ...state,
    phase: 'error',
    steps: failedSteps,
    endedAt: now,
    errorMessage: cleanMsg,
  };
}

export function getCurrentActivitySummary(state: LiveActivityState): {
  label: string;
  detail?: string;
  completedCount: number;
  totalCount: number;
  isProcessing: boolean;
} {
  const visibleSteps = state.steps.filter((s) => s.status !== 'pending');
  const completedCount = visibleSteps.filter((s) => s.status === 'completed').length;
  const activeStep = visibleSteps.find((s) => s.status === 'active');
  const failedStep = visibleSteps.find((s) => s.status === 'failed');
  const cancelledStep = visibleSteps.find((s) => s.status === 'cancelled');
  const lastCompleted = [...visibleSteps].reverse().find((s) => s.status === 'completed');

  if (state.phase === 'stopped') {
    return {
      label: 'Response stopped',
      detail: cancelledStep ? `Stopped during ${cancelledStep.title.toLowerCase()}` : undefined,
      completedCount,
      totalCount: visibleSteps.length,
      isProcessing: false,
    };
  }

  if (state.phase === 'error') {
    return {
      label: 'Request failed',
      detail: state.errorMessage || failedStep?.detail,
      completedCount,
      totalCount: visibleSteps.length,
      isProcessing: false,
    };
  }

  if (state.phase === 'completed') {
    return {
      label: 'Completed',
      detail:
        completedCount > 1
          ? `${completedCount} steps finished`
          : lastCompleted?.title || 'Response ready',
      completedCount,
      totalCount: visibleSteps.length,
      isProcessing: false,
    };
  }

  return {
    label: activeStep?.title || (state.phase === 'generating' ? 'Generating response' : 'Thinking'),
    detail: activeStep?.detail,
    completedCount,
    totalCount: state.steps.length,
    isProcessing: true,
  };
}
