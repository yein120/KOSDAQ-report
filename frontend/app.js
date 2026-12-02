const requestedPort = new URLSearchParams(location.search).get("api_port") || "8000";
const apiPort = /^\d{1,5}$/.test(requestedPort) && +requestedPort > 0 && +requestedPort < 65536 ? requestedPort : "8000";
const API_BASE = `http://127.0.0.1:${apiPort}/api/v1`;
const $ = (selector) => document.querySelector(selector);
const form = $("#recommendation-form");
const submitButton = $("#submit-button");
const selectedCategories = new Set();
const number = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 2 });
let catalog = null;
let lastResult = null;

function text(parent, tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = value;
  parent.append(node);
  return node;
}

function showStatus(state, message) {
  const status = $("#status-message");
  status.replaceChildren();
  status.dataset.state = state;
  text(status, "p", "", message);
  if (state === "pending") {
    const track = text(status, "div", "loading-track", "");
    track.setAttribute("role", "progressbar");
    track.setAttribute("aria-label", "ETF 자료 수집 중");
    text(track, "span", "loading-indicator", "");
  }
  status.hidden = false;
}

function errorMessage(body) {
  if (Array.isArray(body?.detail)) return body.detail.map(item => `${item.loc?.at(-1) || "입력"}: ${item.msg}`).join(" · ");
  return body?.detail?.message || "요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.";
}

function showView(name) {
  $("#explore-view").hidden = name !== "explore";
  $("#results-view").hidden = name !== "results";
  $("#nav-explore").classList.toggle("is-active", name === "explore");
  $("#nav-results").classList.toggle("is-active", name === "results");
  $("#status-message").hidden = true;
  window.scrollTo({ top: 0, behavior: "auto" });
  if (name === "results") $("#results-title").focus({ preventScroll: true });
  requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: "instant" }));
}

function updateSelection() {
  const names = (catalog?.themes || []).filter(c => selectedCategories.has(c.id)).map(c => c.label);
  $("#selection-count").textContent = names.length ? `${names.length}개 분류 선택` : "전체 ETF";
  $("#selected-summary").textContent = names.length ? names.join(" · ") : "전체 ETF에서 비교";
}

function renderCategories() {
  const container = $("#category-groups");
  container.replaceChildren();
  for (const group of catalog.category_groups || []) {
    const section = text(container, "section", "category-group", "");
    const title = text(section, "h3", "", group.label);
    title.id = `group-${group.id}`;
    section.setAttribute("aria-labelledby", title.id);
    const choices = text(section, "div", "category-options", "");
    for (const category of catalog.themes.filter(c => c.group === group.id)) {
      const label = text(choices, "label", "category-option", "");
      label.dataset.id = category.id;
      label.title = category.description;
      const input = document.createElement("input");
      input.type = "checkbox";
      input.name = "theme_ids";
      input.value = category.id;
      input.checked = selectedCategories.has(category.id);
      input.addEventListener("change", () => {
        input.checked ? selectedCategories.add(category.id) : selectedCategories.delete(category.id);
        updateSelection();
      });
      label.append(input);
      text(label, "span", "", category.label);
      const count = text(label, "span", "category-count", "");
      count.setAttribute("aria-hidden", "true");
    }
  }
}

$("#category-search").addEventListener("input", event => {
  const query = event.target.value.trim().toLocaleLowerCase();
  let visible = 0;
  for (const section of document.querySelectorAll(".category-group")) {
    let groupVisible = 0;
    for (const label of section.querySelectorAll(".category-option")) {
      const category = catalog.themes.find(c => c.id === label.dataset.id);
      label.hidden = !`${category.label} ${category.description}`.toLocaleLowerCase().includes(query);
      if (!label.hidden) { groupVisible++; visible++; }
    }
    section.hidden = groupVisible === 0;
  }
  $("#no-category-match").hidden = visible > 0;
});

$("#clear-categories").addEventListener("click", () => {
  selectedCategories.clear();
  for (const input of form.querySelectorAll('input[name="theme_ids"]')) input.checked = false;
  updateSelection();
});

async function loadUniverse() {
  try {
    const response = await fetch(`${API_BASE}/universe`);
    const body = await response.json();
    if (!response.ok) throw new Error(errorMessage(body));
    $("#universe-total").textContent = number.format(body.total);
    $("#universe-date").textContent = `${body.as_of_date} 기준 · 중복 제외`;
    for (const label of document.querySelectorAll(".category-option")) {
      const count = body.category_counts[label.dataset.id] || 0;
      label.querySelector(".category-count").textContent = number.format(count);
      label.title += ` · 기준일 ${count}개 ETF`;
    }
  } catch (error) {
    $("#universe-total").textContent = "—";
    $("#universe-date").textContent = "자료 연결 확인 필요";
    $("#universe-date").title = error.message;
    showStatus("error", `ETF 목록 확인: ${error.message}`);
  }
}

async function loadOptions() {
  try {
    const response = await fetch(`${API_BASE}/options`);
    if (!response.ok) throw new Error();
    catalog = await response.json();
    renderCategories();
    const descriptions = { conservative: "안정성 중심", balanced: "균형 있는 비교", growth: "성장성 중심", aggressive: "수익률 중심" };
    for (const profile of catalog.risk_profiles) {
      const label = text($("#risk-profile-control"), "label", "profile-option", "");
      const input = document.createElement("input");
      input.type = "radio"; input.name = "risk_profile_id"; input.value = profile.id; input.required = true;
      input.checked = profile.id === "balanced";
      label.append(input);
      text(label, "strong", "", profile.label);
      text(label, "small", "", descriptions[profile.id] || "");
    }
    submitButton.disabled = false;
    loadUniverse();
  } catch {
    $("#universe-date").textContent = "서버 연결 확인 필요";
    showStatus("error", `백엔드 서버에 연결하지 못했습니다. ${apiPort}번 포트로 실행 중인지 확인해 주세요.`);
  }
}

function signed(value) {
  return `${value > 0 ? "+" : ""}${number.format(value)}%`;
}

function renderReturns(result) {
  const tbody = $("#returns-body");
  tbody.replaceChildren();
  for (const candidate of result.candidates || []) {
    const row = text(tbody, "tr", "", "");
    const name = text(row, "td", "", "");
    text(name, "div", "table-name", candidate.official_name);
    text(name, "div", "table-code", candidate.etf_code);
    for (const months of [1, 3, 6, 9, 12]) {
      const entry = candidate.cumulative_returns?.find(item => item.months === months);
      const available = entry?.status === "available" && Number.isFinite(entry.value);
      const cell = text(row, "td", available ? entry.value > 0 ? "return-positive" : entry.value < 0 ? "return-negative" : "" : "return-missing", available ? signed(entry.value) : "자료 부족");
      if (available) cell.title = `${entry.start_date} ~ ${entry.end_date} · 종가 기준`;
    }
  }
  if (!result.candidates?.length) {
    const cell = text(text(tbody, "tr", "", ""), "td", "return-missing", "조건에 맞는 비교 후보가 없습니다.");
    cell.colSpan = 6;
  }
}

function plainMarkup(value) {
  const doc = new DOMParser().parseFromString(String(value || ""), "text/html");
  return doc.body.textContent || "";
}

function safeNewsUrl(value) {
  try { const url = new URL(value); return ["https:", "http:"].includes(url.protocol) ? url.href : null; } catch { return null; }
}

function localDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? "날짜 확인 불가" : new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium" }).format(date);
}

function createNews(panel, resultId, candidate) {
  const heading = text(panel, "div", "news-heading", "");
  text(heading, "h4", "", "관련 뉴스");
  const retry = text(heading, "button", "news-button", "새로고침");
  retry.type = "button";
  const status = text(panel, "p", "news-status", "네이버 뉴스를 불러오는 중입니다.");
  const list = text(panel, "div", "news-list", "");
  const fallback = text(panel, "a", "news-search-link", "네이버에서 ETF 뉴스 더 보기");
  fallback.href = `https://search.naver.com/search.naver?where=news&query=${encodeURIComponent(candidate.official_name)}`;
  fallback.target = "_blank"; fallback.rel = "noopener noreferrer";
  let busy = false;
  const load = async () => {
    if (busy) return;
    busy = true; retry.disabled = true; retry.textContent = "조회 중";
    status.dataset.error = "false";
    status.textContent = "네이버 뉴스를 불러오는 중입니다.";
    list.replaceChildren();
    try {
      const path = `${API_BASE}/recommendations/${encodeURIComponent(resultId)}/candidates/${encodeURIComponent(candidate.etf_code)}/news`;
      const response = await fetch(path, { cache: "no-store", headers: { Accept: "application/json" } });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(errorMessage(body));
      const items = (Array.isArray(body.items) ? body.items : []).slice(0, 3);
      status.textContent = items.length ? `네이버 검색결과 ${items.length}건 · 최신순 · 상품명 검색 기준` : "해당 ETF 상품명의 뉴스 검색결과가 없습니다.";
      for (const item of items) {
        const href = safeNewsUrl(item.originallink) || safeNewsUrl(item.link);
        if (!href) continue;
        const article = text(list, "article", "news-item", "");
        const title = text(article, "h5", "", "");
        const link = text(title, "a", "", plainMarkup(item.title));
        link.href = href; link.target = "_blank"; link.rel = "noopener noreferrer";
        text(article, "p", "news-description", plainMarkup(item.description));
        const time = text(article, "time", "news-date", localDate(item.pubDate));
        if (!Number.isNaN(new Date(item.pubDate).valueOf())) time.dateTime = new Date(item.pubDate).toISOString();
      }
    } catch (error) {
      status.dataset.error = "true";
      status.textContent = error.message || "뉴스 연결을 확인해 주세요.";
    } finally { busy = false; retry.disabled = false; retry.textContent = "다시 조회"; }
  };
  retry.addEventListener("click", load);
  return load;
}

function metricValue(metric) {
  if (metric.unit === "원" && metric.value >= 100000000) return `${number.format(metric.value / 100000000)}억 원`;
  return `${number.format(metric.value)}${metric.unit}`;
}

function createCandidate(candidate, resultId) {
  const card = document.createElement("article"); card.className = "candidate-card";
  const header = text(card, "div", "candidate-header", "");
  text(header, "span", "rank-badge", String(candidate.rank).padStart(2, "0"));
  const names = text(header, "div", "", "");
  text(names, "h3", "candidate-name", candidate.official_name);
  text(names, "p", "candidate-meta", `${candidate.etf_code}${candidate.latest_price ? ` · 기준일 종가 ${number.format(candidate.latest_price)}원` : ""}`);
  const score = text(header, "div", "score-block", "");
  text(score, "strong", "", `${number.format(candidate.score)}`);
  text(score, "small", "", "상대 비교점수 / 100");
  const categories = text(card, "div", "candidate-categories", "");
  for (const label of candidate.categories || []) text(categories, "span", `category-tag${["레버리지", "인버스"].includes(label) ? " is-risk" : ""}`, label);
  if (/합성/.test(candidate.official_name)) text(categories, "span", "category-tag is-risk", "합성 구조");
  const metrics = text(card, "dl", "metric-grid", "");
  for (const metric of candidate.metrics || []) {
    const item = text(metrics, "div", "", "");
    text(item, "dt", "", metric.label);
    const value = text(item, "dd", metric.id === "return" ? metric.value > 0 ? "return-positive" : metric.value < 0 ? "return-negative" : "" : "", metricValue(metric));
    value.title = `${metric.observation_start || metric.observation_end} ~ ${metric.observation_end}`;
  }
  const panel = text(card, "section", "news-panel", "");
  const loadNews = createNews(panel, resultId, candidate);
  const evidence = text(card, "details", "evidence-block", "");
  text(evidence, "summary", "", "분류 근거와 비교 조건");
  for (const item of candidate.theme_evidence || []) text(evidence, "p", "evidence-line", `${item.field}: ${item.matched_text} · 분류 키워드 ‘${item.matched_keyword}’`);
  for (const item of candidate.filter_results || []) text(evidence, "p", "evidence-line", `${item.label} · ${item.reason}`);
  return { card, loadNews };
}

async function loadNewsQueue(tasks) {
  const pending = [...tasks];
  async function worker() { while (pending.length) await pending.shift()(); }
  await Promise.all([worker(), worker()]);
}

function renderResult(result) {
  lastResult = result;
  $("#nav-results").disabled = false;
  $("#result-meta").textContent = `KRX ${result.as_of_date || "기준일 확인 불가"} 기준 · 비교 후보 ${result.candidate_count}개 · 최근 12개월 공통 관측`;
  const summary = $("#result-summary"); summary.replaceChildren();
  const overview = text(summary, "div", "report-overview", "");
  const copy = text(overview, "div", "", "");
  text(copy, "h2", "", result.message);
  text(copy, "p", "", `전체 ${number.format(result.data_quality?.universe_count || 0)}개 · 선택 분류 ${number.format(result.data_quality?.category_matched_count || 0)}개 · 지표 충족 ${number.format(result.data_quality?.eligible_count || 0)}개`);
  const chips = text(overview, "div", "criteria-chips", "");
  const themes = catalog.themes.filter(c => result.request_summary?.theme_ids?.includes(c.id));
  for (const label of themes.length ? themes.map(c => c.label) : ["전체 ETF"]) text(chips, "span", "criteria-chip", label);
  const profile = catalog.risk_profiles.find(p => p.id === result.request_summary?.risk_profile_id);
  if (profile) text(chips, "span", "criteria-chip", profile.label);
  renderReturns(result);
  const list = $("#candidate-list"); list.replaceChildren();
  const jobs = [];
  for (const candidate of result.candidates || []) {
    const entry = createCandidate(candidate, result.result_id);
    list.append(entry.card); jobs.push(entry.loadNews);
  }
  const quality = $("#quality-content"); quality.replaceChildren();
  text(quality, "p", "", "상품명·기초지수에 따른 분류이며, 복수 선택은 하나 이상 일치하는 ETF를 포함합니다. 전체 국내 상장 ETF(해외자산·레버리지·인버스 포함)를 대상으로, 필수 12개월 지표를 갖춘 후보에서 상대점수를 계산합니다.");
  text(quality, "p", "", "신규 상장 등으로 12개월 비교 이력이 부족하거나 필수 지표가 없으면 비교 후보에서 제외합니다. 뉴스는 상품명 검색 결과이며 개별 기사의 직접 관련성을 보증하지 않습니다.");
  for (const reason of result.excluded_reasons || []) text(quality, "p", "", reason);
  text(quality, "p", "", `수집 ${localDate(result.collected_at)} · 규칙 ${result.rule_version} · 결과 ${result.result_id}`);
  showView("results");
  loadNewsQueue(jobs);
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  if (!catalog || !form.reportValidity() || submitButton.disabled) return;
  const payload = { options_version: catalog.options_version, theme_ids: [...selectedCategories], risk_profile_id: new FormData(form).get("risk_profile_id") };
  submitButton.disabled = true;
  submitButton.textContent = "자료 확인 중…";
  form.setAttribute("aria-busy", "true");
  showStatus("pending", "KRX의 최근 12개월 자료를 수집하고 있습니다. 첫 조회는 수 분 걸릴 수 있으며, 다음 비교에는 수집된 자료를 재사용합니다.");
  $("#status-message").scrollIntoView({ block: "nearest", behavior: "smooth" });
  try {
    const response = await fetch(`${API_BASE}/recommendations`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(errorMessage(body));
    renderResult(body);
  } catch (error) {
    showStatus("error", error.message === "Failed to fetch" ? "백엔드 서버와 연결이 끊어졌습니다. 서버 실행 상태를 확인해 주세요." : error.message);
  } finally {
    submitButton.disabled = false; submitButton.textContent = "ETF 비교 리포트 만들기";
    form.removeAttribute("aria-busy");
  }
});

$("#nav-explore").addEventListener("click", () => showView("explore"));
$("#edit-criteria").addEventListener("click", () => showView("explore"));
$("#nav-results").addEventListener("click", () => { if (lastResult) showView("results"); });
loadOptions();
