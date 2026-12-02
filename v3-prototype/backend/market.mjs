export const CONDITION_IDS = ['theme', 'risk'];
export const SOURCE_TYPES = ['metric', 'product_news', 'holdings', 'company_risk', 'company_news', 'industry_background'];
export const SOURCE_STATES = ['ok', 'no_articles', 'no_data', 'partial', 'failed', 'not_requested'];
export const CALL_TYPES = ['llm', 'v1', 'search', 'decisions', 'holdings', 'company'];

export class RunError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

export function record(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function validId(value) {
  return typeof value === 'string' && /^[A-Za-z0-9._:-]{1,100}$/.test(value);
}

function string(value, length) {
  return typeof value === 'string' ? value.slice(0, length) : '';
}

function httpLink(value) {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : undefined;
  } catch {
    return undefined;
  }
}

export function cleanEvidence(raw, candidateId) {
  if (!record(raw) || raw.candidateId !== candidateId || !validId(raw.id) || !validId(raw.sourceId) ||
      !SOURCE_TYPES.includes(raw.type)) return null;
  if (['company_news', 'company_risk'].includes(raw.type) && !validId(raw.companyId)) return null;
  if (raw.type === 'holdings' && !Array.isArray(raw.companies)) return null;
  const companies = (Array.isArray(raw.companies) ? raw.companies : undefined)?.filter(company => validId(company?.id) && Number.isFinite(company.weight) &&
    company.weight >= 0 && company.weight <= 100).map(company => ({
    id: company.id, name: string(company.name, 100), weight: company.weight,
  }));
  return {
    id: raw.id, candidateId, type: raw.type, sourceId: raw.sourceId, source: string(raw.source, 120),
    title: string(raw.title, 180), asOf: string(raw.asOf, 40), observedAt: string(raw.observedAt, 40),
    scope: string(raw.scope, 200), reference: httpLink(raw.reference), companyId: raw.companyId,
    holdingsAsOf: string(raw.holdingsAsOf, 40), decision: raw.decision === 'direct' ? 'direct' : undefined,
    eventKeys: Array.isArray(raw.eventKeys) ? [...new Set(raw.eventKeys.filter(validId))] : [],
    value: typeof raw.value === 'number' && Number.isFinite(raw.value) ? raw.value : undefined,
    unit: string(raw.unit, 40), coverage: Number.isFinite(raw.coverage) && raw.coverage >= 0 && raw.coverage <= 100 ? raw.coverage : undefined,
    companies,
  };
}

export function addEvidence(candidate, incoming = []) {
  const added = [];
  let rejected = 0;
  if (!Array.isArray(incoming)) return { added, rejected: 1 };
  for (const item of incoming) {
    const evidence = cleanEvidence(item, candidate.id);
    if (!evidence) {
      rejected++;
      continue;
    }
    const previous = candidate.evidence.find(old => old.id === evidence.id);
    if (previous) {
      if (JSON.stringify(previous) !== JSON.stringify(evidence)) rejected++;
      continue;
    }
    candidate.evidence.push(evidence);
    added.push(evidence.id);
  }
  return { added, rejected };
}

export function sourceStatuses(raw) {
  return Object.fromEntries(SOURCE_TYPES.map(type => [type,
    SOURCE_STATES.includes(raw?.[type]) ? raw[type] : 'not_requested']));
}

export function createCandidates(items) {
  if (!Array.isArray(items) || items.length > 5) throw new RunError('input_error');
  const ids = new Set();
  const ranks = new Set();
  return items.map((item, i) => {
    if (!validId(item?.id) || !Number.isSafeInteger(item.rank) || item.rank < 1 || ids.has(item.id) ||
        ranks.has(item.rank) || (i && items[i - 1].rank >= item.rank) || !Number.isFinite(item.score) ||
        typeof item.name !== 'string' || !item.name.trim() || !Array.isArray(item.metrics)) {
      throw new RunError('input_error');
    }
    ids.add(item.id);
    ranks.add(item.rank);
    const candidate = {
      id: item.id, rank: item.rank, score: item.score, name: string(item.name, 120),
      kind: string(item.kind, 30), metrics: item.metrics.map(metric => ({
        label: string(metric?.label, 60), display: string(metric?.display, 60), asOf: string(metric?.asOf, 40),
      })),
      sourceStates: sourceStatuses(item.sourceStates), evidence: [], status: 'unreviewed',
      attempts: [], questions: [], analysis: null, reason: null, lookupStates: {},
    };
    candidate.rejected = addEvidence(candidate, item.evidence ?? []).rejected;
    return candidate;
  });
}

export function validBudget(budget) {
  return Number.isSafeInteger(budget?.calls) && budget.calls > 0 && Number.isSafeInteger(budget?.milliseconds) &&
    budget.milliseconds > 0 && Number.isFinite(budget?.cost) && budget.cost >= 0 && CALL_TYPES.every(type =>
    Number.isSafeInteger(budget.byType?.[type]) && budget.byType[type] >= 0);
}

export function usableEvidence(evidence, policy, now) {
  if (!policy || !evidence.source || !evidence.title || !evidence.scope ||
      (evidence.type === 'product_news' && evidence.decision !== 'direct')) return false;
  const date = Date.parse(evidence.asOf);
  const observedAt = Date.parse(evidence.observedAt);
  const nowMs = Date.parse(now);
  const maxAge = policy.maxAgeDays?.[evidence.type];
  if (!Number.isFinite(date) || !Number.isFinite(observedAt) || date > nowMs || observedAt > nowMs ||
      !Number.isFinite(maxAge) || maxAge < 0 || nowMs - date > maxAge * 86_400_000) return false;
  if (!policy.fixture && !evidence.reference) return false;
  return true;
}
