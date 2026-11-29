const requestedApiPort = new URLSearchParams(window.location.search).get("api_port") || "8000";
const apiPort = /^\d{1,5}$/.test(requestedApiPort) && Number(requestedApiPort) > 0 && Number(requestedApiPort) <= 65535
  ? requestedApiPort
  : "8000";
const API_BASE = `http://127.0.0.1:${apiPort}/api/v1`;

const pageShell = document.querySelector(".page-shell");
const form = document.querySelector("#recommendation-form");
const submitButton = document.querySelector("#submit-button");
const statusMessage = document.querySelector("#status-message");
const resultsSection = document.querySelector("#results-section");
const resultSummary = document.querySelector("#result-summary");
const candidateList = document.querySelector("#candidate-list");
const investmentAmountInput = document.querySelector("#investment-amount");
const amountStepButtons = [...document.querySelectorAll(".amount-step-option")];
const segmentControls = {
  investment_period_id: document.querySelector("#investment-period-control"),
  risk_profile_id: document.querySelector("#risk-profile-control"),
};
const selects = { theme_id: document.querySelector("#theme-id") };
let optionsVersion = null;
let investmentAmountStep = 1;

const numberFormatter = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 2 });
const filterGuideItems = [
  ["국내주식형", "공식 분류표에서 국내주식형으로 확인되고 승인된 제외 유형이 아닙니다."],
  ["동일 기준일", "전체 자료의 최신 거래 기준일과 후보의 기준일이 같습니다."],
  ["산업/테마", "공식 종목명 또는 기초지수명에서 선택한 테마의 키워드 근거를 찾았습니다."],
  ["투자금 기준 1좌", "기준일 종가 기준 1좌 가격이 입력한 투자금 이하입니다."],
  ["필수 지표", "필요한 가격 이력과 여섯 가지 정량 지표를 계산했습니다."],
];

function showStatus(state, message) {
  statusMessage.dataset.state = state;
  statusMessage.replaceChildren();
  const statusText = document.createElement("p");
  statusText.className = "status-copy";
  statusText.textContent = message;
  statusMessage.append(statusText);
  if (state === "pending") {
    const progress = document.createElement("div");
    progress.className = "loading-track";
    progress.setAttribute("role", "progressbar");
    progress.setAttribute("aria-label", "ETF 후보 비교 진행 중");
    progress.setAttribute("aria-valuetext", "자료 확인 및 지표 계산 중");
    const indicator = document.createElement("span");
    indicator.className = "loading-indicator";
    progress.append(indicator);
    statusMessage.append(progress);
  }
  statusMessage.hidden = false;
}

function validationMessage(body) {
  const detail = body?.detail;
  if (detail && typeof detail === "object" && !Array.isArray(detail)) {
    return detail.message || "요청을 처리하지 못했습니다.";
  }
  if (!Array.isArray(detail)) {
    return "입력값 또는 서버 상태를 확인해 주세요.";
  }

  const details = detail
    .map((item) => {
      const field = Array.isArray(item.loc) ? item.loc.at(-1) : null;
      return field ? `${field}: ${item.msg}` : item.msg;
    })
    .filter(Boolean);

  return details.length ? details.join(" · ") : "입력값을 확인해 주세요.";
}

function addOptions(select, options) {
  for (const option of options) {
    const element = document.createElement("option");
    element.value = option.id;
    element.textContent = option.label;
    select.append(element);
  }
}

function addSegmentOptions(container, name, options) {
  for (const option of options) {
    const label = document.createElement("label");
    label.className = "segment-option";
    label.dataset.value = option.id;
    const input = document.createElement("input");
    input.type = "radio";
    input.name = name;
    input.value = option.id;
    input.required = true;
    input.checked = container.childElementCount === 0;
    addText(label, "span", "", option.label);
    label.prepend(input);
    input.addEventListener("change", () => {
      container.dataset.selected = option.id;
      for (const sibling of container.querySelectorAll(".segment-option")) {
        sibling.classList.toggle("is-selected", sibling === label && input.checked);
      }
    });
    container.append(label);
    if (input.checked) {
      container.dataset.selected = option.id;
      label.classList.add("is-selected");
    }
  }
}

function selectedOptionLabel(name) {
  const selectedSegment = form.querySelector(`input[name="${name}"]:checked`);
  if (selectedSegment) return selectedSegment.closest("label")?.textContent.trim() || "";
  return selects[name]?.selectedOptions[0]?.textContent || "";
}

async function loadOptions() {
  try {
    const response = await fetch(`${API_BASE}/options`);
    const catalog = await response.json();
    if (!response.ok) throw new Error("입력 선택지를 불러오지 못했습니다.");
    addSegmentOptions(segmentControls.investment_period_id, "investment_period_id", catalog.periods || []);
    addOptions(selects.theme_id, catalog.themes || []);
    selects.theme_id.selectedIndex = 1;
    addSegmentOptions(segmentControls.risk_profile_id, "risk_profile_id", catalog.risk_profiles || []);
    optionsVersion = catalog.options_version;
    submitButton.disabled = false;
  } catch {
    showStatus("error", "Backend에서 선택지를 불러오지 못했습니다. Backend 서버를 먼저 실행해 주세요.");
    submitButton.disabled = true;
  }
}

function addText(parent, tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.textContent = text;
  parent.append(element);
  return element;
}

function formatMetric(metric) {
  const value = numberFormatter.format(metric.value);
  return metric.unit === "원" ? `${value}원` : `${value}${metric.unit}`;
}

function formatLocalDateTime(value) {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.valueOf())
    ? new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeStyle: "short" }).format(date)
    : "확인 불가";
}

function appendNaverMarkup(parent, value) {
  const parsed = new DOMParser().parseFromString(`<body>${value}</body>`, "text/html");
  const appendNodes = (source, target) => {
    for (const node of source.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        target.append(document.createTextNode(node.nodeValue || ""));
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        if (["B", "STRONG"].includes(node.tagName)) {
          const destination = document.createElement("strong");
          target.append(destination);
          appendNodes(node, destination);
        } else {
          // Parse in a detached document, then rebuild only text and safe emphasis nodes.
          appendNodes(node, target);
        }
      }
    }
  };
  appendNodes(parsed.body, parent);
}

function renderNews(newsPanel, resultId, candidate) {
  const summary = document.createElement("summary");
  summary.textContent = "네이버 뉴스 검색결과";
  newsPanel.append(summary);

  addText(newsPanel, "p", "news-policy-note", "검색 결과를 제공된 순서와 내용으로 표시합니다. ETF와 기사의 직접 관련성 판정은 제공하지 않습니다.");
  const button = document.createElement("button");
  button.className = "news-button";
  button.type = "button";
  button.textContent = "다시 검색";
  button.hidden = true;
  const status = addText(newsPanel, "p", "news-status", "뉴스 검색을 준비하고 있습니다.");
  const list = addText(newsPanel, "div", "news-list", "");

  const loadNews = async () => {
    button.disabled = true;
    button.hidden = false;
    button.textContent = "검색 중…";
    status.textContent = "네이버 뉴스 검색결과를 불러오는 중입니다.";
    list.replaceChildren();
    try {
      const path = `${API_BASE}/recommendations/${encodeURIComponent(resultId)}/candidates/${encodeURIComponent(candidate.etf_code)}/news`;
      const response = await fetch(path, { headers: { Accept: "application/json" }, cache: "no-store" });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(validationMessage(body));
      if (body.status === "no_results") {
        status.textContent = `검색 결과 없음 · 서버 수신 ${formatLocalDateTime(body.received_at)}`;
        newsPanel.dataset.loaded = "true";
        return;
      }

      status.textContent = `네이버 검색결과 ${body.items.length}건 · 결과 생성 ${body.last_build_date || "확인 불가"} · 서버 수신 ${formatLocalDateTime(body.received_at)}`;
      for (const item of body.items) {
        const article = document.createElement("article");
        article.className = "news-item";
        const title = document.createElement("h4");
        appendNaverMarkup(title, item.title);
        article.append(title);
        const date = document.createElement("time");
        date.className = "news-date";
        date.dateTime = item.pubDate;
        date.textContent = item.pubDate;
        article.append(date);
        const description = document.createElement("p");
        description.className = "news-description";
        appendNaverMarkup(description, item.description);
        article.append(description);

        const links = document.createElement("div");
        links.className = "news-links";
        if (item.originallink) {
          const original = addText(links, "a", "", "원문 보기");
          original.href = item.originallink;
          original.target = "_blank";
          original.rel = "noopener noreferrer";
        }
        const naverLink = addText(links, "a", "", "네이버 뉴스 보기");
        naverLink.href = item.link;
        naverLink.target = "_blank";
        naverLink.rel = "noopener noreferrer";
        article.append(links);
        list.append(article);
      }
      newsPanel.dataset.loaded = "true";
    } catch (error) {
      status.textContent = error.message || "뉴스 검색에 실패했습니다. 잠시 후 다시 시도해 주세요.";
    } finally {
      button.disabled = false;
      button.textContent = newsPanel.dataset.loaded === "true" ? "다시 검색" : "다시 시도";
    }
  };

  button.addEventListener("click", loadNews);
  newsPanel.append(button, status, list);
  newsPanel.addEventListener("toggle", () => {
    if (newsPanel.open && newsPanel.dataset.loaded !== "true" && !button.disabled) loadNews();
  });
}

function renderCandidate(candidate, resultId, themeId) {
  const card = document.createElement("article");
  card.className = "candidate-card";
  card.dataset.theme = themeId || "";
  const heading = document.createElement("div");
  heading.className = "candidate-heading";
  addText(heading, "span", "rank-badge", `#${candidate.rank}`);
  const title = document.createElement("div");
  addText(title, "h3", "candidate-name", candidate.official_name);
  addText(title, "p", "candidate-meta", `${candidate.etf_code}${candidate.index_name ? ` · ${candidate.index_name}` : ""}`);
  heading.append(title);
  addText(heading, "span", "score-badge", `${numberFormatter.format(candidate.score)}점`);
  card.append(heading);

  const metrics = document.createElement("dl");
  metrics.className = "metric-grid";
  for (const metric of candidate.metrics || []) {
    const item = document.createElement("div");
    item.className = "metric-item";
    item.dataset.metric = metric.id;
    addText(item, "dt", "", metric.label);
    addText(item, "dd", "", formatMetric(metric));
    metrics.append(item);
  }
  card.append(metrics);

  const evidence = document.createElement("details");
  evidence.className = "evidence-block";
  addText(evidence, "summary", "", "테마 매칭 근거");
  for (const item of candidate.theme_evidence || []) {
    addText(evidence, "p", "evidence-line", `${item.field}: “${item.matched_text}” · 일치 키워드 ${item.matched_keyword}`);
  }
  card.append(evidence);

  const filters = document.createElement("ul");
  filters.className = "filter-list";
  for (const item of candidate.filter_results || []) {
    const row = document.createElement("li");
    row.dataset.passed = String(item.passed);
    row.className = "filter-badge";
    row.setAttribute("aria-label", `${item.label}: ${item.passed ? "통과" : "미통과"}`);
    addText(row, "span", "filter-badge-state", item.passed ? "✓" : "!");
    addText(row, "span", "filter-badge-label", item.label);
    filters.append(row);
  }
  card.append(filters);

  const newsPanel = document.createElement("details");
  newsPanel.className = "news-panel";
  renderNews(newsPanel, resultId, candidate);
  card.append(newsPanel);
  return card;
}

function renderResult(result) {
  pageShell.classList.add("has-results");
  resultsSection.hidden = false;
  resultSummary.replaceChildren();
  candidateList.replaceChildren();
  resultSummary.classList.add("dashboard-overview");
  const resultStateLabels = {
    COMPLETED: "비교 완료",
    DATA_INSUFFICIENT: "자료 부족",
    NO_THEME_MATCH: "테마 매칭 후보 없음",
    NO_ELIGIBLE_CANDIDATES: "조건 충족 후보 없음",
  };
  addText(resultSummary, "p", "dashboard-eyebrow", "ETF 추천 대시보드");
  addText(resultSummary, "p", "result-state", resultStateLabels[result.status] || "비교 불가");
  addText(resultSummary, "h2", "", result.message);
  addText(
    resultSummary,
    "p",
    "result-meta",
    `후보 ${result.candidate_count}개 · KRX 기준일 ${result.as_of_date || "확인 불가"} · 수집 ${new Date(result.collected_at).toLocaleString("ko-KR")}`,
  );
  addText(resultSummary, "p", "result-id", `결과 ID ${result.result_id} · 규칙 ${result.rule_version}`);
  if (result.request_summary) {
    const summary = result.request_summary;
    const criteria = addText(resultSummary, "div", "dashboard-criteria", "");
    const theme = addText(criteria, "span", "criteria-chip", `테마 · ${selectedOptionLabel("theme_id") || "확인 불가"}`);
    theme.dataset.theme = summary.theme_id || "";
    const period = addText(criteria, "span", "criteria-chip", `기간 · ${selectedOptionLabel("investment_period_id") || "확인 불가"}`);
    period.dataset.kind = "period";
    const profile = addText(criteria, "span", "criteria-chip", `성향 · ${selectedOptionLabel("risk_profile_id") || "확인 불가"}`);
    profile.dataset.profile = summary.risk_profile_id || "";
    const budget = addText(criteria, "span", "criteria-chip", `투자금 · ${numberFormatter.format(summary.investment_amount)}원`);
    budget.dataset.kind = "budget";
  }
  const filterGuide = document.createElement("section");
  filterGuide.className = "filter-guide";
  addText(filterGuide, "h3", "filter-guide-title", "후보 필터 기준 · 카드의 뱃지로 통과 여부를 확인하세요");
  const guideList = addText(filterGuide, "ul", "filter-guide-list", "");
  for (const [label, description] of filterGuideItems) {
    const item = document.createElement("li");
    addText(item, "strong", "", label);
    addText(item, "span", "", description);
    guideList.append(item);
  }
  resultSummary.append(filterGuide);
  for (const reason of result.excluded_reasons || []) addText(resultSummary, "p", "excluded-note", reason);
  const missingCloseCount = result.data_quality?.missing_close_observation_count || 0;
  const affectedEtfCount = result.data_quality?.affected_etf_count || 0;
  if (missingCloseCount > 0) {
    addText(
      resultSummary,
      "p",
      "excluded-note",
      `종가 누락 관측 ${missingCloseCount}건(${affectedEtfCount}개 ETF): 해당 날짜만 계산에서 제외했으며 가격을 보간하지 않았습니다.`,
    );
  }
  for (const candidate of result.candidates || []) candidateList.append(renderCandidate(candidate, result.result_id, result.request_summary?.theme_id));
}

loadOptions();

for (const button of amountStepButtons) {
  button.addEventListener("click", () => {
    investmentAmountStep = Number(button.dataset.step);
    button.parentElement.dataset.selected = button.dataset.step;
    for (const sibling of amountStepButtons) {
      const selected = sibling === button;
      sibling.classList.toggle("is-selected", selected);
      sibling.setAttribute("aria-pressed", String(selected));
    }
  });
}

document.querySelector("#amount-decrease").addEventListener("click", () => {
  const current = investmentAmountInput.value === "" ? 1 : Number(investmentAmountInput.value);
  investmentAmountInput.value = String(Math.max(1, current - investmentAmountStep));
});

document.querySelector("#amount-increase").addEventListener("click", () => {
  const current = investmentAmountInput.value === "" ? 0 : Number(investmentAmountInput.value);
  investmentAmountInput.value = String(current + investmentAmountStep);
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  statusMessage.hidden = true;
  resultsSection.hidden = true;

  if (!form.reportValidity()) {
    return;
  }

  const formData = new FormData(form);
  const investmentAmountManwon = Number(formData.get("investment_amount"));
  if (!Number.isSafeInteger(investmentAmountManwon) || investmentAmountManwon <= 0 || investmentAmountManwon > Math.floor(Number.MAX_SAFE_INTEGER / 10000)) {
    showStatus("error", "투자금은 만원 단위의 양의 정수로 입력해 주세요.");
    return;
  }
  const investmentAmount = investmentAmountManwon * 10000;

  const payload = {
    investment_amount: investmentAmount,
    options_version: optionsVersion,
    investment_period_id: String(formData.get("investment_period_id")).trim(),
    theme_id: String(formData.get("theme_id")).trim(),
    risk_profile_id: String(formData.get("risk_profile_id")).trim(),
  };

  submitButton.disabled = true;
  showStatus("pending", "KRX 자료를 확인하고 후보 지표를 계산하고 있습니다. 자료 수집에 시간이 걸릴 수 있습니다.");

  try {
    const response = await fetch(`${API_BASE}/recommendations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = await response.json().catch(() => ({}));

    if (response.status === 422) {
      showStatus("error", validationMessage(body));
      return;
    }

    if (!response.ok) {
      showStatus("error", validationMessage(body));
      return;
    }

    renderResult(body);
    showStatus(body.status === "COMPLETED" ? "success" : "error", body.message);
  } catch {
    showStatus("error", "Backend에 연결할 수 없습니다. Backend 서버가 실행 중인지 확인해 주세요.");
  } finally {
    submitButton.disabled = false;
  }
});
