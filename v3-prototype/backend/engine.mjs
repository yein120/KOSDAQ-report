import { randomUUID } from 'node:crypto';
import { CALL_TYPES, CONDITION_IDS, SOURCE_STATES, SOURCE_TYPES, RunError, addEvidence, createCandidates,
  record, usableEvidence, validBudget, validId } from './market.mjs';

const CONDITION_STATES = ['met', 'violated', 'unknown'];
const OUTCOMES = ['fit', 'caution', 'unsuitable', 'held'];
const TOOLS = ['v1', 'v2a', 'v2b'];
const GUARANTEE = /수익\s*(보장|확정)|원금\s*(보장|안전)|무위험\s*투자/;

function event(event, candidate, details) {
  return { event, candidateId: candidate?.id, details };
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (!record(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
}

function same(a, b) {
  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
}

function safeText(text) {
  return typeof text === 'string' && text.length > 0 && text.length <= 500 && !GUARANTEE.test(text);
}

function holdAnalysis(reason, attested) {
  return { overall: 'held', conditions: attested?.conditions ?? Object.fromEntries(CONDITION_IDS.map(key => [key,
    { state: 'unknown', ids: [], reason: '판정에 필요한 정책 또는 유효한 근거를 확인하지 못했습니다.' }])),
  usedEvidenceIds: [...new Set(Object.values(attested?.conditions ?? {}).flatMap(condition => condition.ids))],
  questions: attested?.questions ?? [], reason };
}

export function createEngine(config, store, graph) {
  const budget = validBudget(config.budget) ? config.budget : null;
  const approved = config.mode === 'demo' ? config.policy?.fixture === true : config.policy?.approved === true && !config.policy.fixture;
  const requiredTypes = SOURCE_TYPES.every(type => Number.isFinite(config.policy?.maxAgeDays?.[type]) && config.policy.maxAgeDays[type] >= 0);
  const policy = approved && budget && validId(config.policy.version) && typeof config.policy.assess === 'function' && requiredTypes ? config.policy : null;
  const tools = Object.fromEntries(TOOLS.filter(key => typeof config.tools?.[key]?.lookup === 'function' &&
    (config.mode === 'demo' || config.tools[key].approved === true)).map(key => [key, config.tools[key]]));
  const inProgress = new Set();

  function remaining(state) {
    if (!budget) return null;
    return { calls: budget.calls - state.usage.calls, milliseconds: budget.milliseconds - (Date.now() - state.startedAt),
      cost: budget.cost - state.usage.cost,
      byType: Object.fromEntries(CALL_TYPES.map(type => [type, budget.byType[type] - state.usage.byType[type]])) };
  }

  function assertBudget(state, plan = []) {
    const left = remaining(state);
    if (!left || left.calls <= 0 || left.milliseconds <= 0 || left.calls < plan.length ||
        left.cost < plan.reduce((sum, item) => sum + item.cost, 0) || CALL_TYPES.some(type =>
          left.byType[type] < plan.filter(item => item.type === type).length)) throw new RunError('limit_reached');
    return left;
  }

  async function metered(state, candidate, type, cost, operation) {
    if (!CALL_TYPES.includes(type) || !Number.isFinite(cost) || cost < 0 || typeof operation !== 'function') throw new RunError('invalid_call_plan');
    if (state.pending) throw new RunError('invalid_call_plan');
    const left = assertBudget(state, [{ type, cost }]);
    const callId = randomUUID();
    state.usage.calls++;
    state.usage.byType[type]++;
    state.usage.cost += cost;
    state.pending = { callId, type, candidateId: candidate?.id };
    store.save(state, [event('call_started', candidate, { callId, type, cost, simulated: config.mode === 'demo' })]);
    let status = 'failed';
    try {
      const signal = AbortSignal.timeout(Math.max(1, left.milliseconds));
      const result = await operation(signal);
      if (signal.aborted || remaining(state).milliseconds <= 0) throw new RunError('limit_reached');
      status = 'returned';
      return result;
    } catch (error) {
      if (error instanceof RunError) throw error;
      if (remaining(state).milliseconds <= 0) throw new RunError('limit_reached');
      throw new RunError('call_failed');
    } finally {
      state.pending = null;
      store.save(state, [event('call_finished', candidate, { callId, type, status })]);
    }
  }

  function approvedPlan(adapter, input) {
    if (config.mode === 'demo') return [];
    const plan = adapter?.plan?.(input);
    if (!Array.isArray(plan) || !plan.length || plan.some(item => !CALL_TYPES.includes(item?.type) ||
        !Number.isFinite(item.cost) || item.cost < 0)) throw new RunError('invalid_call_plan');
    return plan;
  }

  function openQuestions(attested) {
    return Array.isArray(attested.questions) ? attested.questions.filter(safeText).slice(0, 10) : [];
  }

  function eligibleEvidence(candidate) {
    const current = new Date().toISOString();
    const fresh = candidate.evidence.filter(item => usableEvidence(item, policy, current));
    return fresh.filter(item => !['company_risk', 'company_news'].includes(item.type) || fresh.some(holding =>
      holding.type === 'holdings' && Date.parse(holding.asOf) === Date.parse(item.holdingsAsOf) &&
      holding.companies.some(company => company.id === item.companyId)));
  }

  function attest(candidate, state) {
    const approvedEvidence = eligibleEvidence(candidate);
    const raw = policy.assess(structuredClone({ candidate, options: state.options, evidence: approvedEvidence, asOf: state.now }));
    if (!record(raw) || typeof raw.sufficient !== 'boolean' || !OUTCOMES.includes(raw.overall)) throw new RunError('invalid_policy_result');
    const eligible = new Map(approvedEvidence.map(item => [item.id, item]));
    const conditions = Object.fromEntries(CONDITION_IDS.map(key => {
      const data = raw.conditions?.[key];
      if (!CONDITION_STATES.includes(data?.state) || !safeText(data.reason) || !Array.isArray(data.ids) ||
          data.ids.some(id => !eligible.has(id)) || (data.state !== 'unknown' && !data.ids.length)) {
        throw new RunError('invalid_evidence');
      }
      if (key === 'theme' && data.state !== 'unknown' && data.ids.every(id => !['holdings', 'metric'].includes(eligible.get(id).type))) {
        throw new RunError('invalid_evidence');
      }
      return [key, { state: data.state, ids: [...new Set(data.ids)], reason: data.reason }];
    }));
    const mandatory = policy.mandatory ?? [];
    const knownViolation = mandatory.some(key => conditions[key]?.state === 'violated');
    const missing = !raw.sufficient || mandatory.some(key => conditions[key]?.state !== 'met');
    const overall = knownViolation ? 'unsuitable' : missing ? 'held' : raw.overall;
    if (overall === 'fit' && CONDITION_IDS.some(key => conditions[key].state !== 'met')) throw new RunError('invalid_policy_result');
    const queries = (Array.isArray(raw.queries) && !knownViolation ? raw.queries : []).filter(query => validId(query?.id) &&
      tools[query.tool] && record(query.args) && query.args.candidateId === candidate.id && safeText(query.question) &&
      JSON.stringify(query.args).length <= 1500 && !candidate.attempts.some(previous => previous.key === queryKey(query)));
    return { conditions, overall, queries, questions: openQuestions(raw), evidence: approvedEvidence };
  }

  function queryKey(query) {
    return `${query.tool}:${JSON.stringify(canonical(query.args))}`;
  }

  function verify(output, attested, candidate) {
    if (!record(output) || output.candidateId !== candidate.id || !record(output.action) ||
        !same(output.conditions, attested.conditions) || output.overall !== attested.overall ||
        !same(output.questions, attested.questions)) throw new RunError('validation_failed');
    const { action } = output;
    if (action.kind === 'lookup') {
      const query = attested.queries.find(item => item.id === action.id && item.tool === action.tool &&
        item.question === action.question && same(item.args, action.args));
      if (!query || candidate.attempts.some(previous => previous.key === queryKey(query))) throw new RunError('validation_failed');
      return { kind: 'lookup', query };
    }
    if (action.kind === 'hold' && attested.overall === 'held') return { kind: 'hold' };
    if (['complete', 'next'].includes(action.kind) && attested.overall !== 'held') return { kind: 'complete' };
    throw new RunError('validation_failed');
  }

  function finalizeCandidate(state, candidate, result, reason) {
    candidate.analysis = result;
    candidate.questions = result.questions;
    candidate.reason = reason;
    candidate.status = result.overall === 'held' ? 'held' : 'evaluated';
    state.previousCandidateId = candidate.id;
    const sources = candidate.evidence.filter(item => result.usedEvidenceIds.includes(item.id)).map(item => ({
      id: item.id, sourceId: item.sourceId, type: item.type, asOf: item.asOf, observedAt: item.observedAt, scope: item.scope,
    }));
    store.save(state, [event('candidate_result', candidate, { outcome: result.overall, reason,
      conditions: result.conditions, evidenceIds: result.usedEvidenceIds, sources })]);
  }

  async function initialize(state) {
    if (state.initialized) return;
    try {
      const snapshot = await config.upstream({ ...state.options, now: state.now, call: (type, cost, operation) =>
        metered(state, null, type, cost, operation) });
      if (!validId(snapshot?.upstreamId)) throw new RunError('input_error');
      state.candidates = createCandidates(snapshot.candidates);
      state.upstreamId = snapshot.upstreamId;
      state.initialized = true;
      store.save(state, [event('upstream_received', null, { upstreamId: state.upstreamId,
        candidates: state.candidates.map(item => ({ id: item.id, rank: item.rank, rejected: item.rejected })) })]);
    } catch (error) {
      state.initialized = true;
      state.stop = error instanceof RunError && ['input_error', 'limit_reached'].includes(error.code) ? error.code : 'failed';
    }
  }

  function select(state) {
    if (state.stop || !state.candidates.some(candidate => ['unreviewed', 'reviewing'].includes(candidate.status))) return 'finish';
    if (budget && (remaining(state).calls <= 0 || remaining(state).milliseconds <= 0)) {
      state.stop = 'limit_reached';
      return 'finish';
    }
    const candidate = state.candidates.find(item => ['unreviewed', 'reviewing'].includes(item.status));
    const resuming = candidate.status === 'reviewing';
    candidate.status = 'reviewing';
    state.currentId = candidate.id;
    store.save(state, [event(resuming ? 'candidate_resumed' : 'candidate_selected', candidate,
      { from: state.previousCandidateId, reason: resuming ? 'resume' : state.previousCandidateId ? 'next_v1_rank' : 'first_v1_rank' })]);
    return 'judge';
  }

  async function judge(state) {
    const candidate = state.candidates.find(item => item.id === state.currentId);
    let attested;
    try {
      if (!policy) throw new RunError('policy_missing');
      attested = attest(candidate, state);
      if (typeof config.judge !== 'function' || (config.mode !== 'demo' && (config.externalLlmApproved !== true ||
          !Number.isFinite(config.llmCost) || config.llmCost < 0))) throw new RunError('judge_unavailable');
      const input = { candidateId: candidate.id, options: state.options, asOf: state.now,
        preference: { theme: 'preferred', risk: 'preferred' }, policyVersion: policy.version,
        attested: { conditions: attested.conditions, overall: attested.overall, questions: attested.questions },
        evidence: attested.evidence.map(({ id, type, sourceId, asOf, scope, value, unit, coverage }) =>
          ({ id, type, sourceId, asOf, scope, value, unit, coverage })),
        queries: attested.queries, previousLookups: candidate.lookupStates, remaining: remaining(state) };
      state.inFlight = 'judgment';
      const output = await metered(state, candidate, 'llm', config.mode === 'demo' ? 0 : config.llmCost,
        signal => config.judge(structuredClone(input), signal));
      store.save(state, [event('judgment_proposed', candidate, { kind: output?.action?.kind === 'lookup' ? 'lookup' :
        ['complete', 'next', 'hold'].includes(output?.action?.kind) ? output.action.kind : 'invalid' })]);
      const accepted = verify(output, attested, candidate);
      state.inFlight = null;
      store.save(state, [event('judgment_validated', candidate, { kind: accepted.kind,
        tool: accepted.query?.tool, questionId: accepted.query?.id })]);
      if (accepted.kind === 'lookup') {
        state.query = accepted.query;
        return 'lookup';
      }
      const reason = accepted.kind === 'hold' ? (Object.values(candidate.lookupStates).includes('failed') ||
        Object.values(candidate.sourceStates).includes('failed') ? 'call_failed' : 'insufficient_evidence') :
        Object.values(attested.conditions).some(condition => condition.state === 'violated') ? 'condition_violated' : 'review_complete';
      finalizeCandidate(state, candidate, { ...attested, queries: undefined, evidence: undefined,
        usedEvidenceIds: [...new Set(Object.values(attested.conditions).flatMap(condition => condition.ids))] }, reason);
    } catch (error) {
      state.inFlight = null;
      const code = error instanceof RunError ? error.code : 'validation_failed';
      store.save(state, [event('judgment_rejected', candidate, { reason: code })]);
      finalizeCandidate(state, candidate, holdAnalysis(code, attested), code);
      if (code === 'limit_reached') state.stop = code;
    }
    return 'select';
  }

  async function lookup(state) {
    const candidate = state.candidates.find(item => item.id === state.currentId);
    const query = state.query;
    state.query = null;
    const adapter = tools[query.tool];
    const input = { args: query.args, now: state.now };
    const attempt = { id: query.id, tool: query.tool, key: queryKey(query) };
    candidate.attempts.push(attempt);
    let status = 'failed';
    let added = [];
    let rejected = 0;
    let accepted = [];
    try {
      const plan = approvedPlan(adapter, input);
      assertBudget(state, config.mode === 'demo' ? [{ type: 'company', cost: 0 }, { type: 'llm', cost: 0 }] :
        [...plan, { type: 'llm', cost: config.llmCost }]);
      state.inFlight = 'lookup';
      store.save(state, [event('lookup_started', candidate, { id: query.id, tool: query.tool, question: query.question })]);
      const remainingPlan = [...plan];
      const call = (type, cost, operation) => {
        const index = remainingPlan.findIndex(item => item.type === type && item.cost === cost);
        if (index < 0) throw new RunError('invalid_call_plan');
        remainingPlan.splice(index, 1);
        return metered(state, candidate, type, cost, operation);
      };
      const result = config.mode === 'demo' ? await metered(state, candidate, 'company', 0, () => adapter.lookup(input)) :
        await adapter.lookup({ ...input, call });
      if (config.mode !== 'demo' && remainingPlan.length === plan.length) throw new RunError('invalid_call_plan');
      if (!SOURCE_STATES.includes(result?.status) || !Array.isArray(result.evidence)) throw new RunError('validation_failed');
      status = result.status;
      if (['ok', 'partial'].includes(status)) ({ added, rejected } = addEvidence(candidate, result.evidence));
      accepted = eligibleEvidence(candidate).filter(item => added.includes(item.id)).map(item => item.id);
      for (const [key, value] of Object.entries(result.sourceStates ?? {})) {
        if (SOURCE_TYPES.includes(key) && SOURCE_STATES.includes(value)) candidate.sourceStates[key] = value;
      }
      if (status === 'ok' && !accepted.length) status = rejected ? 'failed' : 'no_data';
    } catch (error) {
      if (error instanceof RunError && error.code === 'limit_reached') {
        state.stop = 'limit_reached';
        finalizeCandidate(state, candidate, holdAnalysis('limit_reached'), 'limit_reached');
      }
    } finally {
      state.inFlight = null;
      candidate.lookupStates[query.id] = status;
      store.save(state, [event('lookup_result', candidate, { id: query.id, tool: query.tool, status, rejected }),
        ...(added.length ? [event('evidence_received', candidate, { ids: added })] : []),
        ...(accepted.length ? [event('new_evidence', candidate, { ids: accepted })] : [])]);
    }
    return state.stop ? 'select' : 'judge';
  }

  function finish(state) {
    if (state.stop === 'limit_reached') {
      for (const candidate of state.candidates.filter(item => item.status === 'reviewing')) {
        finalizeCandidate(state, candidate, holdAnalysis(state.stop), state.stop);
      }
    }
    const evaluated = state.candidates.filter(item => item.status === 'evaluated');
    const held = state.candidates.filter(item => item.status === 'held');
    const unreviewed = state.candidates.filter(item => item.status === 'unreviewed');
    const allViolated = state.candidates.length > 0 && state.candidates.every(item => item.status === 'evaluated' && item.analysis &&
      Object.values(item.analysis.conditions).some(condition => condition.state === 'violated'));
    state.summary = {
      reason: state.stop ?? (!state.candidates.length ? 'no_candidates' : allViolated ? 'all_violated' : 'review_finished'),
      counts: { total: state.candidates.length, evaluated: evaluated.length, held: held.length, unreviewed: unreviewed.length },
      partial: evaluated.length > 0 && evaluated.length < state.candidates.length,
      allViolated, reasons: [...new Set(held.map(item => item.reason))], elapsedMs: Date.now() - state.startedAt,
    };
    store.save(state, [event('run_finished', null, { ...state.summary, usage: state.usage })]);
  }

  function publicRun(state) {
    return { id: state.id, mode: state.mode, options: state.options, upstreamId: state.upstreamId,
      policyVersion: state.policyVersion, usage: state.usage, summary: state.summary, budget,
      candidates: state.candidates.map(({ attempts, rejected, ...candidate }) => candidate) };
  }

  async function execute(state) {
    inProgress.add(state.id);
    try {
      await graph({ initialize, select, judge, lookup, finish }, state);
      return publicRun(state);
    } finally {
      inProgress.delete(state.id);
    }
  }

  return {
    status: { mode: config.mode, policyReady: Boolean(policy), upstreamReady: config.upstreamReady !== false,
      judgeReady: config.mode === 'demo' || (config.externalLlmApproved === true && typeof config.judge === 'function' &&
        Number.isFinite(config.llmCost) && config.llmCost >= 0), tools: Object.keys(tools), options: config.options },
    async start(options) {
      if (!record(options) || Object.keys(options).length !== 2 || !config.options.themes.some(item => item.value === options.theme) ||
          !config.options.profiles.some(item => item.value === options.profile)) throw new RunError('input_error');
      const state = { id: randomUUID(), mode: config.mode, options, policyVersion: policy?.version ?? null, initialized: false,
        startedAt: Date.now(), now: new Date().toISOString(), candidates: [], usage: { calls: 0, cost: 0,
          byType: Object.fromEntries(CALL_TYPES.map(type => [type, 0])) } };
      store.save(state, [event('run_started', null, { policyVersion: state.policyVersion })]);
      return execute(state);
    },
    async resume(id) {
      if (inProgress.has(id)) throw new RunError('conflict');
      const state = store.read(id);
      if (!state) throw new RunError('not_found');
      if (state.summary) return publicRun(state);
      if (state.mode !== config.mode || state.policyVersion !== (policy?.version ?? null)) throw new RunError('conflict');
      if (state.pending || state.inFlight) {
        const candidate = state.candidates.find(item => item.id === state.currentId && item.status === 'reviewing');
        const callId = state.pending?.callId;
        if (candidate) finalizeCandidate(state, candidate, holdAnalysis('interrupted_call'), 'interrupted_call');
        else state.stop = 'failed';
        state.pending = null;
        state.inFlight = null;
        store.save(state, [event('interrupted_call_not_repeated', candidate, { callId })]);
      }
      return execute(state);
    },
    read(id) {
      const state = store.read(id);
      return state ? publicRun(state) : null;
    },
    trail(id) { return store.trail(id); },
  };
}
