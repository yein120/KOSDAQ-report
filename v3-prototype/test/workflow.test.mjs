import assert from 'node:assert/strict';
import { test } from 'node:test';
import { demo } from '../backend/demo.mjs';
import { createEngine } from '../backend/engine.mjs';
import { runGraph } from '../backend/graph.mjs';
import { createStore } from '../backend/store.mjs';

const selection = { theme: 'chips', profile: 'balanced' };

function setup(t, overrides = {}) {
  const store = createStore();
  t.after(() => store.close());
  return { store, engine: createEngine({ ...demo, ...overrides }, store, runGraph) };
}

test('T-01 and T-03: all five ranks are preserved, including those after a fit or violation', async t => {
  const { engine } = setup(t);
  const result = await engine.start(selection);
  assert.deepEqual(result.candidates.map(item => item.rank), [1, 2, 3, 4, 5]);
  assert.deepEqual(result.candidates.map(item => item.analysis.overall), ['fit', 'caution', 'fit', 'unsuitable', 'held']);
  assert.deepEqual(engine.trail(result.id).filter(item => item.event === 'candidate_selected').map(item => item.candidate_id),
    result.candidates.map(item => item.id));
  assert.equal(result.candidates[1].sourceStates.product_news, 'no_articles');
  assert.equal(result.candidates[3].reason, 'condition_violated');
  assert.deepEqual(result.summary.counts, { total: 5, evaluated: 4, held: 1, unreviewed: 0 });
});

test('T-02: simulated lookup has separate proposals, attempts, evidence and a new judgment', async t => {
  const { engine } = setup(t);
  const result = await engine.start(selection);
  const trail = engine.trail(result.id).filter(item => item.candidate_id === 'sample-3');
  assert.equal(trail.filter(item => item.event === 'judgment_proposed').length, 2);
  assert.equal(trail.filter(item => item.event === 'new_evidence').length, 1);
  assert.equal(trail.filter(item => item.event === 'call_started' && item.details.type === 'company').length, 1);
  assert.ok(trail.filter(item => item.event === 'call_started').every(item => item.details.simulated === true));
  assert.ok(result.candidates[2].analysis.usedEvidenceIds.includes('sample-3:risk'));
});

test('T-04: empty results preserve missing evidence, failure preserves call failure', async t => {
  for (const status of ['no_data', 'failed']) {
    const { engine } = setup(t, { tools: { v2b: { lookup: async () => ({ status, evidence: [] }) } } });
    const result = await engine.start(selection);
    const candidate = result.candidates[2];
    assert.equal(candidate.analysis.overall, 'held');
    assert.equal(candidate.lookupStates['risk-coverage'], status);
    assert.equal(candidate.reason, status === 'failed' ? 'call_failed' : 'insufficient_evidence');
  }
});

test('T-05: a different candidate ID, foreign evidence and nonexistent evidence are rejected', async t => {
  for (const wrong of ['candidate', 'foreign', 'missing']) {
    const { engine } = setup(t, { async judge(input) {
      assert.ok(input.evidence.every(item => item.id.startsWith(input.candidateId)));
      const answer = await demo.judge(input);
      if (input.candidateId === 'sample-1') {
        if (wrong === 'candidate') answer.candidateId = 'sample-2';
        else answer.conditions.theme = { ...answer.conditions.theme, ids: [wrong === 'foreign' ? 'sample-2:holdings' : 'unknown-id'] };
      }
      return answer;
    } });
    const result = await engine.start(selection);
    assert.equal(result.candidates[0].reason, 'validation_failed');
    assert.equal(result.candidates[0].analysis.overall, 'held');
  }
});

test('T-06: plausible IDs alone cannot authorize a false reason or fit', async t => {
  const { engine } = setup(t, { async judge(input) {
    const answer = await demo.judge(input);
    if (input.candidateId === 'sample-1') answer.conditions.theme = { ...answer.conditions.theme, reason: '편입 비중은 100%입니다.' };
    if (input.candidateId === 'sample-5') answer.overall = 'fit';
    return answer;
  } });
  const result = await engine.start(selection);
  for (const index of [0, 4]) assert.equal(result.candidates[index].reason, 'validation_failed');
});

test('T-07: invalid tool, arguments or shape cannot cause a call', async t => {
  for (const broken of ['tool', 'args', 'json']) {
    const { engine } = setup(t, { async judge(input) {
      const answer = await demo.judge(input);
      if (input.candidateId !== 'sample-3') return answer;
      if (broken === 'json') return 'invalid';
      if (broken === 'tool') answer.action.tool = 'unknown-tool';
      if (broken === 'args') answer.action.args = { ...answer.action.args, candidateId: 'sample-1' };
      return answer;
    } });
    const result = await engine.start(selection);
    assert.equal(result.candidates[2].reason, 'validation_failed');
    assert.equal(result.usage.byType.company, 0);
  }
});

test('T-07: a repeated proposal with the same normalized arguments does not call again', async t => {
  let first;
  const { engine } = setup(t, { async judge(input) {
    const answer = await demo.judge(input);
    if (input.candidateId !== 'sample-3') return answer;
    if (first) answer.action = first;
    else first = answer.action;
    return answer;
  } });
  const result = await engine.start(selection);
  assert.equal(result.usage.byType.company, 1);
  assert.equal(result.candidates[2].reason, 'validation_failed');
});

test('T-08: aggregate budget is carried to the next candidate and lookup reserves the return judgment', async t => {
  const { engine } = setup(t, { budget: { ...demo.budget, calls: 4 } });
  const result = await engine.start(selection);
  assert.equal(result.summary.reason, 'limit_reached');
  assert.equal(result.summary.partial, true);
  assert.deepEqual(result.summary.counts, { total: 5, evaluated: 2, held: 1, unreviewed: 2 });
  assert.equal(result.usage.calls, 3);
  assert.equal(result.usage.byType.company, 0);
});

test('T-08 and T-11: resume does not retry a pending call or reset usage', async t => {
  const { engine, store } = setup(t);
  const run = await engine.start(selection);
  const state = store.read(run.id);
  state.summary = null;
  state.candidates[4].status = 'reviewing';
  state.currentId = state.candidates[4].id;
  state.pending = { callId: 'pending-call', type: 'llm', candidateId: state.currentId };
  store.save(state);
  const resumed = await engine.resume(run.id);
  assert.equal(resumed.usage.calls, run.usage.calls);
  assert.equal(resumed.candidates[4].reason, 'interrupted_call');
  assert.ok(engine.trail(run.id).some(item => item.event === 'interrupted_call_not_repeated'));
});

test('T-09: all candidates must actually be evaluated with a verified condition violation', async t => {
  const { engine } = setup(t, { async upstream(input) {
    const source = await demo.upstream(input);
    return { ...source, candidates: source.candidates.filter(item => [2, 4].includes(item.rank)) };
  } });
  const result = await engine.start(selection);
  assert.equal(result.summary.reason, 'all_violated');
  assert.equal(result.candidates.filter(item => item.analysis.overall === 'unsuitable').length, 1);
});

test('T-10: stale and unlinked company evidence cannot fulfill the risk condition', async t => {
  const { engine } = setup(t, { async upstream(input) {
    const response = await demo.upstream(input);
    response.candidates[0].evidence.find(item => item.type === 'company_risk').companyId = 'unlinked';
    response.candidates[1].evidence.find(item => item.type === 'company_risk').asOf = '2000-01-01';
    return response;
  } });
  const result = await engine.start(selection);
  assert.ok(result.candidates.slice(0, 2).every(item => item.analysis.conditions.risk.state === 'unknown'));
});

test('T-11: secrets and raw article details do not enter candidate state or audit', async t => {
  const { engine, store } = setup(t, { async upstream(input) {
    const response = await demo.upstream(input);
    Object.assign(response.candidates[0].evidence[0], { apiKey: 'EXAMPLE_SECRET_VALUE', body: 'UNAPPROVED_ARTICLE_BODY' });
    return response;
  } });
  const result = await engine.start(selection);
  const stored = JSON.stringify([store.read(result.id), engine.trail(result.id)]);
  assert.doesNotMatch(stored, /EXAMPLE_SECRET_VALUE|UNAPPROVED_ARTICLE_BODY/);
  assert.throws(() => createStore({ path: 'should-not-be-created.sqlite' }), /retention/);
});

test('T-12: zero, maximum, duplicate and oversized candidate inputs', async t => {
  for (const shape of ['zero', 'max', 'duplicate', 'oversized']) {
    const { engine } = setup(t, { async upstream(input) {
      const response = await demo.upstream(input);
      if (shape === 'zero') response.candidates = [];
      if (shape === 'oversized') response.candidates.push(response.candidates[0]);
      if (shape === 'duplicate') response.candidates[1].id = response.candidates[0].id;
      return response;
    } });
    const result = await engine.start(selection);
    assert.equal(result.summary.reason, { zero: 'no_candidates', max: 'review_finished', duplicate: 'input_error', oversized: 'input_error' }[shape]);
    if (shape !== 'max') assert.equal(result.usage.calls, 0);
  }
});

test('T-13: missing policy never calls the judge or marks any candidate fit', async t => {
  const { engine } = setup(t, { policy: null });
  const result = await engine.start(selection);
  assert.equal(result.usage.calls, 0);
  assert.ok(result.candidates.every(item => item.status === 'held' && item.reason === 'policy_missing'));
});
