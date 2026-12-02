import { CALL_TYPES, SOURCE_TYPES } from './market.mjs';

export const demoOptions = {
  themes: [{ value: 'chips', label: '반도체' }, { value: 'battery', label: '2차전지' }, { value: 'bio', label: '바이오' }],
  profiles: [{ value: 'stable', label: '안정형' }, { value: 'balanced', label: '중립형' }, { value: 'growth', label: '적극형' }],
};

const holdings = [
  { name: '테마 핵심기업 ETF', weights: [76, 12, 3], risk: 34, kind: 'ETF' },
  { name: '국내 혁신산업 ETF', weights: [58, 54, 25], risk: 65, kind: 'ETF' },
  { name: '성장기업 셀렉트 펀드', weights: [62, 68, 67], risk: 45, kind: '펀드' },
  { name: '국내 혼합산업 ETF', weights: [22, 24, 18], risk: 82, kind: 'ETF' },
  { name: '국내 테마 리서치 펀드', weights: [49, 60, 72], risk: 56, kind: '펀드' },
];

function snapshot(index, now) {
  const number = index + 1;
  const id = `sample-${number}`;
  const date = now.slice(0, 10);
  const item = holdings[index];
  const base = { candidateId: id, asOf: date, observedAt: now, source: '로컬 검증 시나리오' };
  return {
    item, id, date,
    allocation: (themeIndex, title) => ({ ...base, id: `${id}:holdings`, type: 'holdings', sourceId: 'fixture-holdings',
      title, scope: '가상 전체 편입내역', value: item.weights[themeIndex], unit: '%', coverage: 100,
      companies: [{ id: `entity-${number}`, name: '가상 테마 편입기업군', weight: item.weights[themeIndex] },
        { id: `other-${number}`, name: '기타 가상 편입기업군', weight: 100 - item.weights[themeIndex] }] }),
    risk: { ...base, id: `${id}:risk`, type: 'company_risk', companyId: `entity-${number}`, holdingsAsOf: date,
      sourceId: 'fixture-risk', title: '기업 위험 검증값', scope: '가상 편입기업 분석 비중 100%', coverage: 100,
      value: item.risk, unit: '점', eventKeys: [`${id}:event`] },
    article: { ...base, id: `${id}:article`, type: 'product_news', sourceId: 'fixture-news',
      title: '상품 공시를 소개하는 가상 기사', scope: '상품 직접 기사 1건', decision: 'direct', eventKeys: [`${id}:event`] },
    metric: { ...base, id: `${id}:metric`, type: 'metric', sourceId: 'fixture-v1',
      title: 'V1 가상 정량지표', scope: '가상 공통 지표 1개', value: 92 - index * 5, unit: '점' },
  };
}

async function getUpstream({ theme, now }) {
  const themeIndex = demoOptions.themes.findIndex(option => option.value === theme);
  const themeLabel = demoOptions.themes[themeIndex].label;
  return { upstreamId: 'fixture-v1', candidates: holdings.map((item, index) => {
    const snap = snapshot(index, now);
    return {
      id: snap.id, rank: index + 1, name: `가상 ${item.name}`, kind: item.kind, score: snap.metric.value,
      metrics: [{ label: `${themeLabel} 편입 비중`, display: `${item.weights[themeIndex]}%`, asOf: snap.date }],
      sourceStates: { metric: 'ok', holdings: 'ok', company_risk: index === 2 ? 'not_requested' : index === 4 ? 'partial' : 'ok',
        product_news: index === 1 ? 'no_articles' : 'ok' },
      evidence: [snap.metric, snap.allocation(themeIndex, `${themeLabel} 편입내역`), ...(index === 1 ? [] : [snap.article]),
        ...(index === 2 || index === 4 ? [] : [snap.risk])],
    };
  }) };
}

function assess({ candidate, options, evidence }) {
  const allocation = evidence.find(item => item.type === 'holdings');
  const risk = evidence.find(item => item.type === 'company_risk' && item.coverage >= 85 &&
    allocation?.companies?.some(company => company.id === item.companyId) && item.holdingsAsOf === allocation.asOf);
  const maxRisk = { stable: 38, balanced: 58, growth: 72 }[options.profile];
  const conditions = {
    theme: allocation ? { state: allocation.value >= 50 ? 'met' : 'violated', ids: [allocation.id],
      reason: `가상 편입 비중 ${allocation.value}%를 검증용 기준 50%와 비교했습니다.` } :
      { state: 'unknown', ids: [], reason: '유효한 편입내역을 확인하지 못했습니다.' },
    risk: risk ? { state: risk.value <= maxRisk ? 'met' : 'violated', ids: [risk.id, allocation.id],
      reason: `가상 기업 위험 ${risk.value}점을 선택 성향의 검증용 허용 상한 ${maxRisk}점과 비교했습니다.` } :
      { state: 'unknown', ids: [], reason: '정책에 필요한 범위의 기업 위험 자료가 없습니다.' },
  };
  const query = candidate.id === 'sample-3' && !risk && !candidate.lookupStates['risk-coverage'] ?
    [{ id: 'risk-coverage', tool: 'v2b', args: { candidateId: candidate.id, asOf: allocation?.asOf },
      question: '공식 편입 기준일의 기업 위험 분석 범위를 확인할 수 있나요?' }] : [];
  const overall = !allocation || !risk ? 'held' : conditions.theme.state === 'met' && conditions.risk.state === 'met' ? 'fit' :
    conditions.theme.state === 'violated' && conditions.risk.state === 'violated' ? 'unsuitable' : 'caution';
  return { conditions, overall, sufficient: Boolean(allocation && risk), queries: query,
    questions: !risk ? ['편입기업 위험의 분석 범위와 결과를 확인해야 합니다.'] : [] };
}

const budget = { calls: 20, milliseconds: 15_000, cost: 0, byType: Object.fromEntries(CALL_TYPES.map(type => [type, 20])) };

export const demo = {
  mode: 'demo', options: demoOptions, upstream: getUpstream, budget,
  policy: { version: 'fixture-only', fixture: true, assess,
    maxAgeDays: Object.fromEntries(SOURCE_TYPES.map(type => [type, 3])) },
  async judge(input) {
    const query = input.queries[0];
    return { candidateId: input.candidateId, conditions: input.attested.conditions, overall: input.attested.overall,
      questions: input.attested.questions,
      action: query ? { kind: 'lookup', ...query } : { kind: input.attested.overall === 'held' ? 'hold' : 'complete' } };
  },
  tools: {
    v2b: {
      async lookup({ args, now }) {
        if (args.candidateId !== 'sample-3') return { status: 'failed', evidence: [] };
        return { status: 'ok', evidence: [snapshot(2, now).risk], sourceStates: { company_risk: 'ok' } };
      },
    },
  },
};
