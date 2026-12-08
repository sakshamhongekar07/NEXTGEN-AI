import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampTtsVolume,
  splitSpeechChunks,
  stripMarkdownForSpeech,
} from '../src/utils/ttsEngine.ts';
import {
  PROMPT_LIBRARY_TEMPLATES,
  extractTemplateVariables,
  filterPromptLibrary,
  interpolatePromptTemplate,
} from '../src/utils/promptLibrary.ts';

test('stripMarkdownForSpeech cleans headings, links, inline code, and bullets cleanly', () => {
  const input = '## Architecture Summary\n\n- Uses **Web Speech** via [MDN Docs](https://developer.mozilla.org)\n- Call `speak()` cleanly.';
  const cleaned = stripMarkdownForSpeech(input);
  assert.equal(
    cleaned,
    'Architecture Summary Uses Web Speech via MDN Docs Call speak() cleanly.'
  );
});

test('splitSpeechChunks breaks long responses along sentence boundaries for desktop and mobile reliability', () => {
  const longText =
    'First sentence explains the setup clearly. Second sentence covers mobile playback constraints in detail. Third sentence ensures no utterance exceeds browser timeout limits. Fourth sentence wraps up cleanly.';
  const chunks = splitSpeechChunks(longText, 95);
  assert.ok(chunks.length >= 2);
  for (const chunk of chunks) {
    assert.ok(chunk.length <= 95, `chunk exceeded limit: ${chunk.length}`);
  }
  assert.equal(chunks.join(' '), longText);
});

test('clampTtsVolume constrains volume within 0 to 1 with safe fallback', () => {
  assert.equal(clampTtsVolume(-0.4), 0);
  assert.equal(clampTtsVolume(1.5), 1);
  assert.equal(clampTtsVolume(Number.NaN), 0.85);
  assert.equal(clampTtsVolume(0.65), 0.65);
});

test('extractTemplateVariables extracts deduplicated variables in order and detects multiline fields', () => {
  const tpl =
    'Review {{language}} code for {{focus}}:\n```{{language}}\n{{code}}\n```';
  const vars = extractTemplateVariables(tpl);
  assert.deepEqual(
    vars.map((v) => v.key),
    ['language', 'focus', 'code']
  );
  assert.equal(vars[0].multiline, false);
  assert.equal(vars[2].multiline, true);
});

test('interpolatePromptTemplate inserts user variables and preserves clean fallback markers for blanks', () => {
  const tpl = 'Translate into {{target_language}} ({{register}}):\n{{text}}';
  const filled = interpolatePromptTemplate(tpl, {
    target_language: 'Japanese',
    text: 'Good morning!',
  });
  assert.equal(filled, 'Translate into Japanese ([Register]):\nGood morning!');
});

test('filterPromptLibrary filters by category and search query accurately', () => {
  const codingOnly = filterPromptLibrary(PROMPT_LIBRARY_TEMPLATES, {
    category: 'Coding',
  });
  assert.ok(codingOnly.length >= 3);
  assert.ok(codingOnly.every((item) => item.category === 'Coding'));

  const securitySearch = filterPromptLibrary(PROMPT_LIBRARY_TEMPLATES, {
    category: 'All',
    query: 'security',
  });
  assert.ok(securitySearch.some((item) => item.id === 'code-review-security'));
});
