const $ = selector => document.querySelector(selector);
const number = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 2 });
const integer = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 0 });
const apiPort = new URLSearchParams(location.search).get("api_port") || "8000";
const NEWS_API = "http://127.0.0.1:" + apiPort + "/api/v1/kosdaq";
const financialRequests = new Map();

function element(parent, tag, className = "", value = "") {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = value == null ? "" : String(value);
  parent.append(node);
  return node;
}

function signed(value, suffix = "%") {
  if (!Number.isFinite(value)) return "—";
  return `${value > 0 ? "+" : ""}${number.format(value)}${suffix}`;
}

function money(value) {
  if (!Number.isFinite(value)) return "—";
  const trillion = 1_000_000_000_000;
  const hundredMillion = 100_000_000;
  if (value >= trillion) return `${number.format(value / trillion)}조 ${number.format((value % trillion) / hundredMillion)}억`;
  if (value >= hundredMillion) return `${number.format(value / hundredMillion)}억`;
  return `${integer.format(value)}원`;
}

function render(result) {
  const excluded = result.excluded_insufficient_history ? ` · 이력 부족 제외 ${integer.format(result.excluded_insufficient_history)}개` : "";
  $("#recommendation-meta").textContent = `${result.profile.label} · ${result.as_of_date} 기준 · 비교 후보 ${integer.format(result.candidate_count)}개 · 상위 ${(result.candidates || []).length}개${excluded}`;
  $("#recommendation-message").textContent = result.message;
  const host = $("#recommendation-list");
  for (const candidate of result.candidates || []) {
    const card = element(host, "article", "recommendation-card");
    card.id = "recommendation-" + String(candidate.code);
    const head = element(card, "div", "recommendation-head");
    element(head, "span", "rank", String(candidate.rank).padStart(2, "0"));
    const identity = element(head, "div", "recommendation-identity");
    element(identity, "strong", "", candidate.name);
    element(identity, "span", "muted", `${candidate.code} · ${candidate.industry_label || "분류 확인 필요"}`);
    const score = element(head, "div", "score");
    const scoreRow = element(score, "div", "score-row");
    element(scoreRow, "strong", "", number.format(candidate.score));
    const gradeButton = element(scoreRow, "button", "financial-grade financial-grade-link pending", "재무 조회 중");
    gradeButton.type = "button";
    gradeButton.setAttribute("aria-label", candidate.name + " 재무분석으로 이동");
    gradeButton.addEventListener("click", () => showView(true, candidate.code));
    loadFinancialBadge(candidate, gradeButton);
    element(score, "span", "", "상대점수 / 100");
    const metrics = element(card, "div", "recommendation-metrics");
    const entries = [
      ["최근 20거래일 수익률", candidate.metrics.return_20d_pct, "%"],
      ["20거래일 변동성", candidate.metrics.volatility_20d_pct, "%"],
      ["최대 낙폭", candidate.metrics.max_drawdown_20d_pct, "%"],
      ["상승일 거래량 비중", candidate.metrics.up_volume_share_pct, "%"],
      ["상승일 비율", candidate.metrics.positive_day_ratio_pct, "%"],
      ["평균 거래대금", money(candidate.metrics.average_traded_value_20d), ""],
    ];
    for (const [label, value, suffix] of entries) {
      const item = element(metrics, "div", "metric-item");
      element(item, "span", "", label);
      element(item, "strong", "", typeof value === "number" ? signed(value, suffix) : value);
    }
    appendCandidateNews(card, candidate);
  }
  const criteria = $("#result-criteria");
  const labels = result.criteria?.metric_labels || {};
  const weights = Object.entries(result.criteria?.weights || {}).map(([id, value]) => `${labels[id] || id} ${Math.round(value * 100)}%`).join(" · ");
  element(criteria, "p", "", `가중치 ${weights}`);
  element(criteria, "p", "", result.criteria?.volume_measure || "실제 매수·매도 비율과 외국인·기관 순매수는 점수에 포함하지 않습니다.");
}



function financialGradeClass(grade) {
  return grade === "위험" ? "risk-high" : grade === "보통" ? "risk-mid" : grade === "안정" ? "risk-low" : "pending";
}

function getFinancialData(candidate, refresh = false) {
  const key = String(candidate.code);
  if (refresh) financialRequests.delete(key);
  if (!financialRequests.has(key)) {
    const request = (async () => {
      try {
        const response = await fetch(NEWS_API + "/stocks/" + encodeURIComponent(key) + "/financials");
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body?.detail?.message || "재무자료를 불러오지 못했습니다.");
        return { body };
      } catch (error) {
        return { error: error.message || "재무자료를 불러오지 못했습니다." };
      }
    })();
    financialRequests.set(key, request);
  }
  return financialRequests.get(key);
}

async function loadFinancialBadge(candidate, button) {
  const result = await getFinancialData(candidate);
  if (!button.isConnected) return;
  if (result.error) {
    button.className = "financial-grade financial-grade-link pending";
    button.textContent = "판정 보류";
    button.title = result.error;
    button.setAttribute("aria-label", candidate.name + " 재무분석으로 이동, 판정 보류");
    return;
  }
  const grade = result.body.grade || "판정 보류";
  button.className = "financial-grade financial-grade-link " + financialGradeClass(grade);
  button.textContent = grade;
  button.title = "눌러서 " + candidate.name + " 종목별 재무분석 보기";
  button.setAttribute("aria-label", candidate.name + " 재무분석으로 이동, 평가 " + grade);
}

function renderFinancials(candidates) {
  const host = $("#financial-list");
  host.replaceChildren();
  if (!candidates.length) {
    element(host, "p", "financial-empty", "재무 분석을 연결할 추천 기업이 없습니다.");
    return;
  }
  for (const candidate of candidates) {
    const card = element(host, "article", "financial-card");
    card.id = "financial-" + String(candidate.code);
    const head = element(card, "div", "financial-head");
    element(head, "span", "rank", String(candidate.rank).padStart(2, "0"));
    const identity = element(head, "div", "financial-identity");
    const companyLink = element(identity, "button", "financial-company-link", candidate.name);
    companyLink.type = "button";
    companyLink.setAttribute("aria-label", candidate.name + " 추천 종목 평가로 이동");
    companyLink.addEventListener("click", () => showView(false, candidate.code));
    element(identity, "span", "muted", candidate.code + " · OpenDART 기업 식별자 조회");
    const badge = element(head, "span", "financial-grade pending", "조회 중");
    const retry = element(head, "button", "news-button", "다시 조회");
    retry.type = "button";
    const content = element(card, "div", "financial-content");
    const status = element(content, "p", "financial-status", "OpenDART 재무자료를 조회하고 있습니다.");

    const load = async (refresh = false) => {
      badge.className = "financial-grade pending";
      badge.textContent = "조회 중";
      status.dataset.error = "false";
      status.textContent = "OpenDART 재무자료를 조회하고 있습니다.";
      content.querySelectorAll(".financial-details").forEach(node => node.remove());
      const result = await getFinancialData(candidate, refresh);
      if (result.error) {
        badge.className = "financial-grade pending";
        badge.textContent = "판정 보류";
        status.dataset.error = "true";
        status.textContent = result.error + " V1 추천과 V2-A 뉴스 결과는 유지됩니다.";
        return;
      }

      const body = result.body;
      const messages = {
        available: "분석 자료 확인",
        insufficient_data: "필수 지표 부족",
        not_configured: "OpenDART 인증 설정 필요",
        temporarily_unavailable: "OpenDART 일시 오류",
        no_data: "해당 기간 재무자료 없음",
        provider_error: "OpenDART 응답 확인 필요",
        not_found: "기업 식별 실패",
        unmatched: "종목코드 매핑 실패"
      };
      const grade = body.grade || "판정 보류";
      badge.className = "financial-grade " + financialGradeClass(grade);
      badge.textContent = grade;
      status.textContent = messages[body.status] || "분석 상태 확인 필요";

      const details = element(content, "div", "financial-details");
      const facts = element(details, "div", "financial-facts");
      element(facts, "span", "", "기준 " + (body.as_of || "—") + " · " + (body.fiscal_year || "—") + " 사업연도 · " + (body.statement_type === "CFS" ? "연결" : body.statement_type === "OFS" ? "별도" : "재무제표 구분 확인 필요"));
      element(facts, "span", "", "corp_code " + (body.corp_code || "확인 불가") + " · 산식 " + (body.formula_version || "—") + " · 자료 충족도 " + (Number.isFinite(body.completeness) ? Math.round(body.completeness * 100) + "%" : "—"));
      if (body.score != null) element(facts, "strong", "financial-score", number.format(body.score) + " / " + (body.score_max ?? 100) + "점");
      const metrics = element(details, "div", "financial-metrics");
      for (const metric of body.metrics || []) {
        const row = element(metrics, "div", "financial-metric");
        element(row, "span", "", metric.label || metric.id);
        element(row, "strong", "", metric.value == null ? "자료 없음" : metric.unit === "%" ? number.format(metric.value) + "%" : money(metric.value));
      }
      if (body.grade_basis) element(details, "p", "financial-basis", body.grade_basis);
      if (body.status !== "available") status.textContent = (messages[body.status] || "분석 자료 확인 필요") + " · 위험이 없다는 뜻이 아닙니다.";
    };

    retry.addEventListener("click", () => load(true));
    load();
  }
}

function showView(financial, focusCode) {
  $("#recommendation-view").hidden = financial;
  $("#financial-view").hidden = !financial;
  $("#show-recommendations").classList.toggle("is-active", !financial);
  $("#show-financials").classList.toggle("is-active", financial);
  if (financial && !$("#financial-list").dataset.loaded) {
    $("#financial-list").dataset.loaded = "true";
    renderFinancials(window.kosdaqCandidates || []);
  }
  if (focusCode) {
    window.setTimeout(() => {
      const prefix = financial ? "financial-" : "recommendation-";
      const target = document.getElementById(prefix + String(focusCode));
      if (target) target.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 0);
  }
}

$("#show-recommendations").addEventListener("click", () => showView(false));
$("#show-financials").addEventListener("click", () => showView(true));
function appendCandidateNews(card, candidate) {
  const panel = element(card, "section", "news-panel");
  const heading = element(panel, "div", "news-heading");
  element(heading, "h4", "", "네이버 뉴스 · 최대 3건");
  const retry = element(heading, "button", "news-button", "새로고침");
  retry.type = "button";
  const status = element(panel, "p", "news-status", "네이버 뉴스를 불러오는 중입니다.");
  const list = element(panel, "div", "news-list");
  const fallback = element(panel, "a", "news-search-link", "네이버에서 더 보기");
  fallback.href = "https://search.naver.com/search.naver?where=news&query=" + encodeURIComponent(candidate.name);
  fallback.target = "_blank";
  fallback.rel = "noopener noreferrer";

  const load = async () => {
    retry.disabled = true;
    status.dataset.error = "false";
    status.textContent = "네이버 뉴스를 불러오는 중입니다.";
    list.replaceChildren();
    try {
      const response = await fetch(NEWS_API + "/stocks/" + encodeURIComponent(candidate.code) + "/news");
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body?.detail?.message || "뉴스를 불러오지 못했습니다.");
      if (!Array.isArray(body.items) || body.items.length === 0) {
        status.textContent = "검색된 뉴스가 없습니다.";
        return;
      }
      const items = body.items.slice(0, 3);
      status.textContent = items.length + "건 · 공식 기업명 “" + body.official_name + "”으로 검색";
      for (const item of items) {
        const article = element(list, "article", "news-item");
        const title = element(article, "h5");
        const linkUrl = safeNewsUrl(item.originallink || item.link);
        const titleText = plainNaverText(item.title);
        if (linkUrl) {
          const link = element(title, "a", "", titleText);
          link.href = linkUrl;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
        } else {
          title.textContent = titleText;
        }
        if (item.description) element(article, "p", "news-description", plainNaverText(item.description));
        const published = new Date(item.pubDate);
        const dateLabel = Number.isNaN(published.getTime())
          ? item.pubDate
          : new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeStyle: "short" }).format(published);
        element(article, "time", "news-date", newsSourceHost(linkUrl) + " · " + dateLabel);
      }
    } catch (error) {
      status.dataset.error = "true";
      status.textContent = error.message + " 추천 종목과 점수는 그대로 유지됩니다.";
    } finally {
      retry.disabled = false;
    }
  };

  retry.addEventListener("click", load);
  load();
}

function safeNewsUrl(value) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

function newsSourceHost(value) {
  if (!value) return "출처 확인 불가";
  try { return new URL(value).hostname.replace(/^www\\./, ""); }
  catch { return "출처 확인 불가"; }
}

function plainNaverText(value) {
  return String(value || "").replace(/<[^>]*>/g, "").trim();
}

$("#back-to-selection").href = `/${location.search}`;
try {
  const result = JSON.parse(sessionStorage.getItem("kosdaq-v1-recommendation") || "null");
  if (result?.profile && Array.isArray(result.candidates)) { window.kosdaqCandidates = result.candidates; render(result); }
  else {
    $("#recommendation-message").textContent = "저장된 추천 결과가 없습니다. 첫 화면에서 종목 추천을 다시 실행해 주세요.";
    $("#criteria-details").hidden = true;
  }
} catch {
  $("#recommendation-message").textContent = "추천 결과를 표시하지 못했습니다. 첫 화면에서 다시 실행해 주세요.";
  $("#criteria-details").hidden = true;
}
