const stageLabels = {
  v1: "V1 후보 추천",
  v2_a: "V2-A 상품 뉴스",
  v2_b: "V2-B 편입기업 분석",
};
const statusLabels = {
  not_implemented: "구현 전",
  blocked: "실행 차단",
};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function renderStages(stages) {
  const grid = document.querySelector("#stage-grid");
  grid.replaceChildren();
  stages.forEach((stage) => {
    const card = el("article", "stage-card");
    const top = el("div", "stage-top");
    top.append(el("span", "stage-kicker", stage.stage.toUpperCase().replace("_", "-")));
    top.append(el("span", `stage-badge ${stage.status}`, statusLabels[stage.status] || "상태 확인 필요"));
    card.append(top, el("h3", "", stage.title || stageLabels[stage.stage] || "분석 단계"));
    const list = el("ul", "stage-reasons");
    stage.reasons.forEach((reason) => list.append(el("li", "", reason)));
    card.append(list);
    grid.append(card);
  });
}

function renderCredentials(stages) {
  const target = document.querySelector("#credential-list");
  const status = new Map();
  stages.flatMap((stage) => stage.credentials || []).forEach((credential) => {
    status.set(credential.name, credential.configured);
  });
  target.replaceChildren();
  ["KRX_AUTH_KEY", "NEWS_API_KEY", "DECISIONS_API_KEY", "COMPANY_DATA_API_KEY"].forEach((name) => {
    const row = el("div", "credential-row");
    const configured = status.get(name) === true;
    row.append(el("code", "", name));
    row.append(el("span", `credential-state ${configured ? "configured" : "missing"}`, configured ? "값 설정됨" : "값 없음"));
    target.append(row);
  });
}

async function loadStatus() {
  const overall = document.querySelector("#overall-status");
  try {
    const response = await fetch("/api/etf/status", { headers: { Accept: "application/json" }, cache: "no-store" });
    if (!response.ok) throw new Error("상태 정보를 불러오지 못했습니다.");
    const data = await response.json();
    renderStages(data.stages || []);
    renderCredentials(data.stages || []);
    const checkedAt = data.checked_at ? new Date(data.checked_at) : null;
    document.querySelector("#checked-at").textContent = checkedAt && !Number.isNaN(checkedAt.valueOf())
      ? `상태 확인 ${new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeStyle: "short" }).format(checkedAt)}`
      : "상태 확인 완료";
    overall.lastChild.textContent = data.recommendation_available ? "추천 기준 사용 가능" : "추천 계산 비활성";
  } catch {
    overall.lastChild.textContent = "상태 API 연결 실패 · 추천 실행 안 함";
    const grid = document.querySelector("#stage-grid");
    grid.replaceChildren(el("article", "stage-card", "서버 상태를 확인하지 못했습니다. 추천 계산은 실행되지 않았습니다."));
    document.querySelector("#checked-at").textContent = "상태 조회 실패";
  }
}

document.addEventListener("DOMContentLoaded", loadStatus);
