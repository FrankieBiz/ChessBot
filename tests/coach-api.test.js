import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AI_PRESETS, coachEndpoint, coachRequestBody, migrateCoachSettings } from '../coach-api.js';

test('migrates saved defaults while preserving user-selected models and custom URLs', () => {
  const previous = { ...AI_PRESETS.openai, preset: 'openai', model: 'gpt-4o-mini', apiKey: 'test' };
  assert.deepEqual(migrateCoachSettings(previous), { ...previous, model: 'gpt-6.2-sol' });
  for (const settings of [{ ...previous, endpoint: 'https://example.com/chat' }, { ...previous, model: 'my-model' }]) {
    assert.deepEqual(migrateCoachSettings(settings), settings);
  }
});

test('puts provider-specific controls and selected-move evidence in the request body', () => {
  const evidence = { played: 'Nf6', bestLine: 'g6 Qf3', playedLine: 'Nf6 Qxf7#' };
  const openai = coachRequestBody(AI_PRESETS.openai, evidence);
  assert.equal(openai.reasoning_effort, 'low');
  assert.ok(openai.max_completion_tokens > 0);
  assert.equal(openai.max_tokens, undefined);
  assert.deepEqual(JSON.parse(openai.messages[1].content), evidence);
  const deepseek = coachRequestBody(AI_PRESETS.deepseek, evidence);
  assert.deepEqual(deepseek.thinking, { type: 'disabled' });
  assert.ok(deepseek.max_tokens > 0);
  const gemini = coachRequestBody(AI_PRESETS.gemini, evidence);
  assert.equal(gemini.reasoning_effort, 'low');
  assert.ok(gemini.max_tokens > 0);
});

test('requires HTTPS for remote providers and permits HTTP local inference', () => {
  assert.throws(() => coachEndpoint('http://example.com/v1/chat/completions'));
  assert.throws(() => coachEndpoint('https://user:password@example.com/chat'));
  assert.equal(coachEndpoint('http://127.0.0.1:1234/chat').hostname, '127.0.0.1');
});

test('a provider reply whose content is not text is an incomplete explanation, not a TypeError', async () => {
  const { coachReplyText, CoachError } = await import('../coach-api.js');
  assert.equal(coachReplyText({ choices: [{ message: { content: '  Nf6 loses the queen.  ' } }] }), 'Nf6 loses the queen.');
  for (const data of [{ choices: [{ message: { content: 17 } }] }, { choices: [] }, null, { choices: [{ message: { content: 'x' }, finish_reason: 'length' }] }]) {
    assert.throws(() => coachReplyText(data), (error) => error instanceof CoachError && error.message === 'The provider returned an incomplete explanation.');
  }
});

test('AI Coach failures read as ChessBot messages, never the browser or parser text', async () => {
  const { coachErrorMessage, coachFetchError, CoachError } = await import('../coach-api.js');
  assert.match(coachErrorMessage(coachFetchError(new TypeError('NetworkError when attempting to fetch resource.'))), /^Couldn't reach the AI provider\. .*redirect/);
  assert.match(coachErrorMessage(coachFetchError(new TypeError('Failed to fetch'))), /^Couldn't reach the AI provider/);
  assert.equal(coachErrorMessage(new DOMException('signal timed out', 'TimeoutError')), 'The AI provider took too long to answer.');
  assert.equal(coachErrorMessage(new SyntaxError('Unexpected token < in JSON at position 0')), "The AI provider sent a response ChessBot couldn't read.");
  assert.equal(coachErrorMessage(new CoachError('Permission was declined for this provider.')), 'Permission was declined for this provider.');
  assert.equal(coachErrorMessage(new Error('data?.choices?.[0]?.message?.content?.trim is not a function')), 'Something went wrong while asking the AI provider.');
  assert.throws(() => coachEndpoint('nope'), CoachError);
});

test('only a failed fetch is blamed on the network; another TypeError is a plain failure', async () => {
  const { coachErrorMessage, coachFetchError } = await import('../coach-api.js');
  assert.equal(coachErrorMessage(new TypeError("Cannot read properties of undefined (reading 'request')")), 'Something went wrong while asking the AI provider.');
  const timeout = new DOMException('signal timed out', 'TimeoutError');
  assert.equal(coachFetchError(timeout), timeout);
  assert.equal(coachFetchError(new TypeError('Failed to fetch')).cause.message, 'Failed to fetch');
});

test('the AI Coach button is busy only for the shown move while its own request is out', async () => {
  const { coachButtonState } = await import('../coach-api.js');
  const idle = { disabled: false, label: 'AI explain' };
  const busy = { disabled: true, label: 'Thinking…' };
  assert.deepEqual(coachButtonState(null, { ply: 5, runId: 1 }), idle);
  assert.deepEqual(coachButtonState({ ply: 5, runId: 1 }, { ply: 5, runId: 1 }), busy);
  // Stepping to another move, or a new review run, gives a fresh button.
  assert.deepEqual(coachButtonState({ ply: 5, runId: 1 }, { ply: 6, runId: 1 }), idle);
  assert.deepEqual(coachButtonState({ ply: 5, runId: 1 }, { ply: 5, runId: 2 }), idle);
});
