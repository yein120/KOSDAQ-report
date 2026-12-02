const $ = selector => document.querySelector(selector);
const port = new URLSearchParams(location.search).get("api_port") || "8000";
const API = `http://127.0.0.1:${port}/api/v1/kosdaq`;
const number = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 2 });
const integer = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 0 });
const state = { catalog: null, industryData: null, stocks: [], selectedIndustries: new Set(), selectedCodes: [], profile: "stable" };
const SELECTION_KEY = "kosdaq-v1-selection";
const RESULT_KEY = "kosdaq-v1-recommendation";

try {
  const previous = JSON.parse(sessionStorage.getItem(SELECTION_KEY) || "null");
  if (previous && typeof previous.profile === "string") state.profile = previous.profile;
  if (Array.isArray(previous?.industry_ids)) state.selectedIndustries = new Set(previous.industry_ids);
  if (Array.isArray(previous?.stock_codes)) state.selectedCodes = previous.stock_codes.slice(0, 100);
} catch { /* 저장된 선택이 없거나 잘못된 경우 기본 상태를 사용한다. */ }

function element(parent, tag, className = "", value = "") {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined && value !== null) node.textContent = String(value);
  parent.append(node);
  return node;
}

function errorText(body) {
  return body?.detail?.message || body?.message || "자료를 불러오지 못했습니다. 백엔드와 KRX 이용 권한을 확인해 주세요.";
}

function setStatus(message, kind = "info") {
  const box = $("#status-message");
  box.textContent = message;
  box.dataset.kind = kind;
  box.hidden = !message;
}

async function getJson(path) {
  const response = await fetch(`${API}${path}`);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(errorText(body));
  return body;
}

function signed(value, suffix = "%") {
  if (!Number.isFinite(value)) return "—";
  return `${value > 0 ? "+" : ""}${number.format(value)}${suffix}`;
}

function renderIndustries(data) {
  const host = $("#industry-list"); host.replaceChildren();
  for (const industry of data.industries || []) {
    const label = element(host, "label", "industry-option");
    const input = document.createElement("input");
    input.type = "checkbox"; input.value = industry.id; input.checked = state.selectedIndustries.has(industry.id);
    input.addEventListener("change", () => {
      input.checked ? state.selectedIndustries.add(industry.id) : state.selectedIndustries.delete(industry.id);
      renderIndustries(data); renderCompanies(); updateSelection();
    });
    label.append(input);
    element(label, "span", "industry-label", industry.label);
    element(label, "span", "industry-count", integer.format(industry.count || 0));
  }
  if (!data.industries?.length) element(host, "p", "muted", "산업 분류 데이터가 확인되지 않았습니다.");
}

function renderCompanies() {
  const host = $("#company-groups"); host.replaceChildren();
  const query = $("#stock-search").value.trim().toLocaleLowerCase();
  const filtered = state.stocks.filter(stock => {
    const industryMatch = !state.selectedIndustries.size || state.selectedIndustries.has(stock.industry_group);
    const searchMatch = !query || `${stock.name} ${stock.code} ${stock.industry_name || ""}`.toLocaleLowerCase().includes(query);
    return industryMatch && searchMatch;
  });
  const groups = new Map();
  for (const stock of filtered) {
    const id = stock.industry_group || "other";
    if (!groups.has(id)) groups.set(id, { label: stock.industry_label || "기타·분류 확인", items: [] });
    groups.get(id).items.push(stock);
  }
  for (const [id, group] of groups) {
    const section = element(host, "section", "company-group");
    const heading = element(section, "div", "company-group-heading");
    element(heading, "h4", "", group.label);
    element(heading, "span", "muted", `${group.items.length}개`);
    const list = element(section, "div", "company-list");
    for (const stock of group.items) {
      const row = element(list, "div", "company-row");
      const detail = element(row, "div", "company-detail");
      element(detail, "strong", "company-name", stock.name);
      element(detail, "span", "company-code", stock.code);
      if (stock.industry_name) element(detail, "span", "company-subindustry", stock.industry_name);
      const price = element(row, "div", "company-price");
      element(price, "strong", "", number.format(stock.close));
      const rate = element(price, "span", stock.change_rate > 0 ? "up" : stock.change_rate < 0 ? "down" : "", signed(stock.change_rate));
      const add = element(row, "button", "add-stock", "＋ 추가");
      add.type = "button"; add.setAttribute("aria-label", `${stock.name} ${stock.code} 선택에 추가`);
      add.addEventListener("click", () => {
        if (state.selectedCodes.length >= 100) { setStatus("기업 선택은 최대 100건까지 가능합니다. 선택 목록에서 일부를 해제해 주세요.", "error"); return; }
        state.selectedCodes.push(stock.code); updateSelection();
      });
    }
  }
  $("#no-company-match").hidden = filtered.length > 0;
  $("#stock-list-meta").textContent = `${filtered.length}개 표시 · ${$("#as-of-date").textContent} 기준`;
}

function renderProfiles() {
  const host = $("#profile-list"); host.replaceChildren();
  for (const profile of state.catalog.profiles || []) {
    const label = element(host, "label", `profile-card ${profile.id === state.profile ? "is-selected" : ""}`);
    const input = document.createElement("input"); input.type = "radio"; input.name = "profile_id"; input.value = profile.id;
    input.checked = profile.id === state.profile;
    input.addEventListener("change", () => { state.profile = profile.id; renderProfiles(); });
    label.append(input);
    element(label, "strong", "", profile.label);
    element(label, "span", "", profile.summary);
    const chip = element(label, "small", "", profile.focus || profile.summary);
    label.append(chip);
  }
  renderProfileCriteria();
}

function renderProfileCriteria() {
  const profile = state.catalog?.profiles?.find(item => item.id === state.profile);
  const box = $("#profile-criteria"); box.replaceChildren();
  if (!profile) return;
  element(box, "strong", "criteria-heading", `${profile.label} 추천 가중치`);
  const list = element(box, "div", "criteria-tags");
  for (const [label, weight] of Object.entries(profile.weights || {})) element(list, "span", "criteria-tag", `${label} ${weight}%`);
  element(box, "p", "criteria-caption", "후보 집합 안에서 지표별 백분위 점수를 계산한 뒤 가중합으로 정렬합니다. 동점이면 최대 낙폭과 종목코드 순으로 정렬합니다.");
}

function updateSelection() {
  const host = $("#selected-stocks"); host.replaceChildren();
  const counts = new Map();
  state.selectedCodes.forEach(code => counts.set(code, (counts.get(code) || 0) + 1));
  if (!state.selectedCodes.length) element(host, "span", "empty-selection", "아직 선택한 기업이 없습니다.");
  else state.selectedCodes.forEach((code, index) => {
    const stock = state.stocks.find(item => item.code === code);
    const chip = element(host, "span", "selected-chip");
    element(chip, "span", "", stock ? stock.name : code);
    const occurrence = state.selectedCodes.slice(0, index + 1).filter(item => item === code).length;
    element(chip, "small", "", `#${occurrence}`);
    const remove = element(chip, "button", "remove-chip", "×"); remove.type = "button";
    remove.setAttribute("aria-label", `${stock?.name || code} 선택 한 건 해제`);
    remove.addEventListener("click", () => { state.selectedCodes.splice(index, 1); updateSelection(); });
  });
  $("#selected-count").textContent = `${state.selectedCodes.length}개 선택`;
  $("#unique-count").textContent = `고유 종목 ${counts.size}개`;
  $("#recommend-summary").textContent = state.selectedIndustries.size || state.selectedCodes.length
    ? `산업 ${state.selectedIndustries.size}개 · 기업 선택 ${state.selectedCodes.length}건`
    : "선택하지 않으면 전체 코스닥 종목을 대상으로 합니다.";
}

async function load() {
  try {
    state.catalog = await getJson("/catalog");
    if (!state.catalog.profiles?.some(profile => profile.id === state.profile)) state.profile = "stable";
    renderProfiles(); updateSelection();
    const stocks = await getJson("/stocks");
    state.industryData = stocks;
    state.stocks = stocks.stocks || [];
    const knownCodes = new Set(state.stocks.map(stock => stock.code));
    state.selectedCodes = state.selectedCodes.filter(code => knownCodes.has(code));
    const knownIndustries = new Set((stocks.industries || []).map(industry => industry.id));
    state.selectedIndustries = new Set([...state.selectedIndustries].filter(id => knownIndustries.has(id)));
    $("#as-of-date").textContent = stocks.as_of_date || "확인 불가";
    renderIndustries(stocks); renderCompanies(); updateSelection();
    $("#source-state").textContent = `KRX 종목 · ${stocks.industry_source || "KIND 업종"}`;
    $("#stock-total").textContent = integer.format(stocks.total || 0);
    $("#industry-note").textContent = stocks.industry_data_status === "available"
      ? `${stocks.industry_retrieved_date} 업종 자료 · ${integer.format(stocks.classified_count)}개 분류 · ${integer.format(stocks.unclassified_count)}개 확인 필요`
      : "산업 업종 자료를 확인할 수 없어 분류 확인 필요로 표시합니다.";
    $("#recommend-button").disabled = state.stocks.length === 0;
  } catch (error) {
    $("#as-of-date").textContent = "자료 연결 실패";
    $("#source-state").textContent = error.message;
    $("#recommend-button").disabled = true;
    $("#company-groups").textContent = "종목 자료 연결에 실패했습니다. KRX 코스닥 일별매매정보 승인과 백엔드 로그를 확인해 주세요.";
    setStatus(`코스닥 종목을 불러오지 못했습니다. ${error.message}`, "error");
  }
}

$("#stock-search").addEventListener("input", renderCompanies);
$("#clear-industries").addEventListener("click", () => { state.selectedIndustries.clear(); renderIndustries(state.industryData || { industries: state.catalog?.industries || [] }); renderCompanies(); updateSelection(); });
$("#clear-stocks").addEventListener("click", () => { state.selectedCodes = []; updateSelection(); });
$("#recommend-button").addEventListener("click", async event => {
  const button = event.currentTarget;
  if (!state.catalog || button.disabled) return;
  button.disabled = true; button.textContent = "추천 계산 중…"; setStatus("최근 20거래일 KRX 종목 자료로 상대 순위를 계산하고 있습니다.", "pending");
  try {
    const response = await fetch(`${API}/recommendations`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ catalog_version: state.catalog.version, profile_id: state.profile,
        industry_ids: [...state.selectedIndustries], stock_codes: [...state.selectedCodes] }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(errorText(body));
    const selection = { profile: state.profile, industry_ids: [...state.selectedIndustries], stock_codes: [...state.selectedCodes] };
    sessionStorage.setItem(SELECTION_KEY, JSON.stringify(selection));
    sessionStorage.setItem(RESULT_KEY, JSON.stringify(body));
    location.href = `recommendations.html${location.search}`;
  } catch (error) { setStatus(`추천을 계산하지 못했습니다. ${error.message}`, "error"); }
  finally { button.disabled = false; button.textContent = "추천종목 보기"; }
});

load();
