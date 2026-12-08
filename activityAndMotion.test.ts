import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyGroundingActivity,
  applyServerActivityEvent,
  cancelActivityState,
  completeActivityState,
  createInitialActivityState,
  failActivityState,
  getCurrentActivitySummary,
  mapPhaseToOrbMode,
  transitionToGenerating,
} from '../src/utils/chatActivityLogic.ts';

test('simple chat lifecycle progresses through real phases without fake search or test steps', () => {
  const t0 = 1000;
  let state = createInitialActivityState({
    messageId: 'm1',
    modelLabel: 'gemini-4-hydrogen',
    now: t0,
  });

  assert.equal(state.phase, 'preparing');
  assert.equal(mapPhaseToOrbMode(state.phase), 'preparing');
  assert.equal(state.steps.length, 1);
  assert.equal(state.steps[0].kind, 'understanding');
  assert.equal(state.steps[0].status, 'active');

  state = applyServerActivityEvent(
    state,
    { kind: 'thinking', title: 'Thinking', status: 'active' },
    t0 + 40
  );
  assert.equal(state.phase, 'thinking');
  assert.equal(mapPhaseToOrbMode(state.phase), 'thinking');
  assert.equal(state.steps.find((s) => s.kind === 'understanding')?.status, 'completed');
  assert.equal(state.steps.find((s) => s.kind === 'thinking')?.status, 'active');

  state = transitionToGenerating(state, t0 + 300);
  assert.equal(state.phase, 'generating');
  assert.equal(mapPhaseToOrbMode(state.phase), 'streaming');
  assert.equal(state.steps.find((s) => s.kind === 'thinking')?.status, 'completed');
  assert.equal(state.steps.find((s) => s.kind === 'generating')?.status, 'active');

  state = completeActivityState(state, t0 + 900);
  assert.equal(state.phase, 'completed');
  assert.equal(mapPhaseToOrbMode(state.phase), 'completed');
  assert.ok(state.steps.every((s) => s.status === 'completed'));
  assert.equal(state.steps.some((s) => s.kind === 'searching'), false);
  const summary = getCurrentActivitySummary(state);
  assert.equal(summary.label, 'Completed');
  assert.equal(summary.isProcessing, false);
});

test('document and image attachments record real reading and image steps only when attached', () => {
  const t0 = 2000;
  let state = createInitialActivityState({
    messageId: 'm2',
    attachments: [
      {
        id: 'a1',
        name: 'architecture.pdf',
        kind: 'document',
        mimeType: 'application/pdf',
        sizeBytes: 2048,
      },
      {
        id: 'a2',
        name: 'diagram.png',
        kind: 'image',
        mimeType: 'image/png',
        sizeBytes: 1024,
      },
    ],
    now: t0,
  });

  assert.equal(state.steps.some((s) => s.kind === 'reading-files' && s.status === 'pending'), true);
  assert.equal(
    state.steps.some((s) => s.kind === 'understanding-image' && s.status === 'pending'),
    true
  );

  state = applyServerActivityEvent(
    state,
    {
      kind: 'reading-files',
      title: 'Reading uploaded files',
      detail: 'architecture.pdf',
      status: 'active',
    },
    t0 + 25
  );
  state = applyServerActivityEvent(
    state,
    {
      kind: 'analyzing-documents',
      title: 'Analyzing documents',
      detail: '1 document attached',
      status: 'active',
    },
    t0 + 60
  );
  state = applyServerActivityEvent(
    state,
    {
      kind: 'understanding-image',
      title: 'Understanding an image',
      detail: 'diagram.png',
      status: 'active',
    },
    t0 + 90
  );

  assert.equal(state.steps.find((s) => s.kind === 'reading-files')?.status, 'completed');
  assert.equal(state.steps.find((s) => s.kind === 'analyzing-documents')?.status, 'completed');
  assert.equal(state.steps.find((s) => s.kind === 'understanding-image')?.status, 'active');
});

test('grounding search steps appear only when genuine search queries or sources arrive', () => {
  const t0 = 3000;
  let state = createInitialActivityState({ messageId: 'm3', now: t0 });

  // Empty grounding metadata should not fabricate search steps
  state = applyGroundingActivity(state, { searchQueries: [], groundingSources: [] }, t0 + 10);
  assert.equal(state.steps.some((s) => s.kind === 'searching'), false);

  state = applyGroundingActivity(
    state,
    {
      searchQueries: ['latest typescript release'],
      groundingSources: [
        { kind: 'web', title: 'TypeScript Docs', uri: 'https://typescriptlang.org' },
      ],
    },
    t0 + 120
  );

  assert.equal(state.steps.find((s) => s.kind === 'searching')?.status, 'completed');
  assert.equal(state.steps.find((s) => s.kind === 'gathering')?.detail, '1 source gathered');
  assert.equal(state.steps.find((s) => s.kind === 'checking-results')?.status, 'active');

  state = transitionToGenerating(state, t0 + 200);
  assert.equal(state.steps.find((s) => s.kind === 'checking-results')?.status, 'completed');
});

test('cancelling mid-flight marks active and pending steps cancelled and never completed', () => {
  const t0 = 4000;
  let state = createInitialActivityState({
    messageId: 'm4',
    attachments: [
      {
        id: 'd1',
        name: 'notes.md',
        kind: 'document',
        mimeType: 'text/markdown',
        sizeBytes: 512,
      },
    ],
    now: t0,
  });

  state = applyServerActivityEvent(
    state,
    { kind: 'thinking', title: 'Thinking', status: 'active' },
    t0 + 50
  );
  state = cancelActivityState(state, t0 + 150);

  assert.equal(state.phase, 'stopped');
  assert.equal(mapPhaseToOrbMode(state.phase), 'stopped');
  assert.equal(state.steps.find((s) => s.kind === 'understanding')?.status, 'completed');
  assert.equal(state.steps.find((s) => s.kind === 'thinking')?.status, 'cancelled');
  assert.equal(state.steps.find((s) => s.kind === 'reading-files')?.status, 'cancelled');

  // Subsequent late events after stop must be ignored
  const afterLateEvent = applyServerActivityEvent(
    state,
    { kind: 'generating', title: 'Generating response', status: 'active' },
    t0 + 200
  );
  assert.equal(afterLateEvent.phase, 'stopped');
  assert.equal(getCurrentActivitySummary(afterLateEvent).label, 'Response stopped');
});

test('failing a request marks the active step failed and never marks it completed', () => {
  const t0 = 5000;
  let state = createInitialActivityState({ messageId: 'm5', now: t0 });
  state = applyServerActivityEvent(
    state,
    { kind: 'thinking', title: 'Thinking', status: 'active' },
    t0 + 40
  );
  state = failActivityState(state, 'Network connection lost.', t0 + 120);

  assert.equal(state.phase, 'error');
  assert.equal(mapPhaseToOrbMode(state.phase), 'error');
  assert.equal(state.errorMessage, 'Network connection lost.');
  const failedStep = state.steps.find((s) => s.kind === 'thinking');
  assert.equal(failedStep?.status, 'failed');
  assert.equal(failedStep?.detail, 'Network connection lost.');
  assert.equal(getCurrentActivitySummary(state).label, 'Request failed');
});

test('coding tool uses genuine writing-code label on generation without fake test runner steps', () => {
  const t0 = 6000;
  let state = createInitialActivityState({
    messageId: 'm6',
    toolId: 'coding',
    now: t0,
  });
  state = transitionToGenerating(state, t0 + 100);
  assert.equal(state.steps.some((s) => s.kind === 'writing-code' && s.status === 'active'), true);
  assert.equal(
    state.steps.some((s) => s.title.toLowerCase().includes('running tests')),
    false
  );
});
