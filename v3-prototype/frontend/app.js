'use strict';

const element = id => document.getElementById(id);
let demoSelection = null;
const labels = {
  fit: '적합', caution: '주의 필요', unsuitable: '부적합', held: '판단 보류', unreviewed: '미검토', reviewing: '검토 중',
  met: '충족', violated: '위반', unknown: '미확인', theme: '산업·테마 부합도', risk: '기업 위험',
  metric: 'V1 정량지표', product_news: '상품 직접 기사', holdings: '공식 편입내역', company_risk: '기업 위험',
  company_news: '편입기업 직접 기사', industry_background: '산업 배경 자료', ok: '확인 완료', no_articles: '직접 기사 없음',
  no_data: '자료 없음', partial: '부분 분석', failed: '조회 실패', not_requested: '미조회',
  limit_reached: '요청 한도 도달', no_candidates: '후보 없음', all_violated: '모든 후보에서 조건 위반 확인',
  review_finished: '전체 검토 종료', policy_missing: '필수 정책값 또는 정책 버전 미연결',
  judge_unavailable: '판단 모델 미연결', insufficient_evidence: '필수 근거 부족', call_failed: '조회 또는 모델 호출 실패',
  validation_failed: '입력된 판단을 검증하지 못했습니다', invalid_evidence: '유효한 근거 부족',
  invalid_policy_result: '승인 정책의 판정 결과 오류', invalid_call_plan: '호출 계획 오류',
  interrupted_call: '중단된 호출의 결과 미확인', input_error: '입력 또는 V1 결과 오류',
  backend_unavailable: '백엔드에 연결할 수 없습니다', upstream_unavailable: 'V1·V2 결과 연동을 확인해 주세요',
  internal_error: '검토 요청을 처리하지 못했습니다', condition_violated: '선택 조건 위반 확인', review_complete: '평가 완료',
};

function node(tag, className, text) {
  const result = document.createElement(tag);
  if (className) result.className = className;
  if (text !== undefined) result.textContent = text;
  return result;
}

function badge(status) {
  const value = node('span', 'badge', labels[status] ?? status);
  value.dataset.state = status;
  return value;
}

function makeBlock(parent, title, items) {
  if (!items.length) return;
  const block = node('div', 'detail-block');
  const list = node('ul', 'detail-list');
  for (const item of items) list.append(item);
  block.append(node('h4', '', title), list);
  parent.append(block);
}

function itemText(text) { return node('li', '', text); }

function sourceItem(item) {
  const li = node('li');
  let title = node('span', '', item.title || labels[item.type]);
  if (item.reference && /^https?:\/\//i.test(item.reference)) {
    title = node('a', '', title.textContent);
    title.href = item.reference;
    title.target = '_blank';
    title.rel = 'noopener noreferrer';
  }
  li.append(title, ` · ${[labels[item.type], item.source, `기준일 ${item.asOf || '미확인'}`, item.scope,
    Number.isFinite(item.coverage) ? `분석 비중 ${item.coverage}%` : '', `근거 ${item.id}`].filter(Boolean).join(' · ')}`);
  if (item.companies?.length) {
    const list = node('ul', 'detail-list');
    for (const company of item.companies) list.append(itemText(`${company.name || company.id} ${company.weight}%`));
    li.append(list);
  }
  return li;
}

function makeCandidate(candidate) {
  const card = node('article', 'candidate');
  const head = node('div', 'candidate-head');
  const rank = node('span', 'rank', String(candidate.rank));
  rank.setAttribute('aria-label', `V1 순위 ${candidate.rank}위`);
  const name = node('div', 'candidate-name');
  name.append(node('h3', '', candidate.name), node('p', 'meta', [candidate.kind, `V1 점수 ${candidate.score}`,
    ...candidate.metrics.map(metric => `${metric.label} ${metric.display}${metric.asOf ? ` (${metric.asOf})` : ''}`)].filter(Boolean).join(' · ')));
  head.append(rank, name, badge(candidate.analysis?.overall ?? candidate.status));
  card.append(head);

  const holdings = candidate.evidence.find(item => item.type === 'holdings');
  const riskRows = (holdings?.companies ?? []).map(company => {
    const risk = candidate.evidence.find(item => item.type === 'company_risk' && item.companyId === company.id &&
      item.holdingsAsOf === holdings.asOf);
    return { company, risk };
  });
  const coveredWeight = riskRows.reduce((sum, item) => sum + (item.risk ? item.company.weight : 0), 0);
  const weightedRisk = coveredWeight ? riskRows.reduce((sum, item) => sum + (item.risk ? item.risk.value * item.company.weight : 0), 0) / coveredWeight : null;
  const riskCard = node('div', 'risk-score');
  riskCard.append(node('strong', '', '기업 위험지수'), node('strong', 'score', Number.isFinite(weightedRisk) ? `${weightedRisk.toFixed(1)}점` : '미산정'),
    node('small', '', `분석된 편입 비중 ${coveredWeight.toFixed(1)}% · ${riskRows.filter(item => item.risk).length}/${riskRows.length}개 기업 · ${holdings?.asOf ?? '기준일 미확인'}`));
  for (const { company, risk } of riskRows) {
    const detail = risk ? `위험 ${risk.value}${risk.unit || '점'}` : '위험 자료 미확인';
    riskCard.append(node('small', '', `${company.name || company.id} · 편입 ${company.weight}% · ${detail}`));
  }
  card.append(riskCard);
  if (candidate.reason === 'insufficient_evidence' || candidate.reason === 'limit_reached') {
    card.append(node('p', 'candidate-note', labels[candidate.reason] ?? candidate.reason));
  }

  const details = node('details');
  details.append(node('summary', '', '근거와 분석 범위 보기'));
  const ids = new Set(riskRows.filter(item => item.risk).map(item => item.risk.id));
  if (holdings) ids.add(holdings.id);
  const used = candidate.evidence.filter(item => ids.has(item.id));
  makeBlock(details, 'V3 판단에 사용한 근거', used.map(sourceItem));
  makeBlock(details, '상품 직접 뉴스', candidate.evidence.filter(item => item.type === 'product_news' && item.decision === 'direct').slice(0, 3).map(sourceItem));
  const other = candidate.evidence.filter(item => item.type !== 'product_news' && !ids.has(item.id));
  makeBlock(details, '조회한 기타 자료', other.map(sourceItem));
  makeBlock(details, '자료 조회 상태', Object.entries(candidate.sourceStates).map(([type, state]) => itemText(`${labels[type]} · ${labels[state]}`)));
  makeBlock(details, '미확인 질문', candidate.questions.map(itemText));
  card.append(details);
  return card;
}

function render(run) {
  const { summary } = run;
  element('run-note').textContent = '편입기업의 기존 V2-B 위험점수를 비중 가중 평균으로 표시합니다.';
  element('run-status').textContent = summary.partial ? '일부 후보 자료 미확인' : '기업 위험 분석';
  element('totals').replaceChildren(...Object.entries({ total: '검토 대상', evaluated: '평가 완료', held: '판단 보류', unreviewed: '미검토' }).map(([key, title]) => {
    const total = node('div', 'total');
    total.append(node('span', '', title), node('strong', '', `${summary.counts[key]}개`));
    return total;
  }));
  element('candidate-list').replaceChildren(...run.candidates.map(makeCandidate));
  element('results').hidden = false;
  element('feedback').textContent = run.candidates.length ? '' : (labels[summary.reason] ?? '표시할 후보가 없습니다.');
}

async function request(path, init) {
  const response = await fetch(path, init);
  const data = await response.json();
  if (!response.ok) throw new Error(labels[data.error] ?? '서버 응답을 확인해 주세요.');
  return data;
}

async function submit() {
  element('feedback').textContent = 'ETF별 편입기업 위험을 확인하고 있습니다.';
  try {
    const result = await request('/api/runs', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(demoSelection) });
    render(result);
  } catch (error) {
    element('feedback').textContent = error.message;
  }
}

(async function initialize() {
  try {
    const health = await request('/api/health');
    const demo = health.mode === 'demo';
    element('mode').textContent = demo ? '로컬 검증 모드' : '운영 연동 모드';
    const issues = [!health.upstreamReady && 'V1·V2 결과 연동', !health.policyReady && '정책값',
      !health.judgeReady && '판단 모델', !health.tools.length && '추가 조사 도구'].filter(Boolean);
    const notice = element('environment');
    notice.textContent = demo ? '가상 후보와 검증용 정책값을 표시합니다. 상품명·수치·기사·출처는 예시입니다.' :
      issues.length ? `확인이 필요한 항목 · ${issues.join(' · ')}` : '';
    notice.hidden = !notice.textContent;
    element('feedback').textContent = '';
    if (demo) {
      demoSelection = { theme: health.options.themes[0].value, profile: health.options.profiles[0].value };
      await submit();
    }
  } catch (error) {
    element('mode').textContent = '연결 오류';
    element('feedback').textContent = error.message;
  }
}());
