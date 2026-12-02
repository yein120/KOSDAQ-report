const API = "/api/v1";
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const today = new Date();
const todayISO = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const colors = ["#7089df", "#62a78a", "#d89a59", "#9a7bd0", "#5b9db2", "#d27878"];
let cachedProjects = [];
let cachedTasks = [];
let attentionData = { late: [], due: [] };
let projectSummariesCache = new Map();

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined && text !== null) element.textContent = text;
  return element;
}

function toast(message, kind = "success", duration = 4200) {
  const region = $("#toast-region");
  if (!region) return;
  const item = node("div", `toast ${kind}`, message);
  region.append(item);
  window.setTimeout(() => item.remove(), duration);
}

async function api(path, options = {}) {
  let response;
  try {
    response = await fetch(`${API}${path}`, {
      ...options,
      headers: { ...(options.body ? { "Content-Type": "application/json" } : {}), ...options.headers },
    });
  } catch {
    throw new Error("서버에 연결할 수 없습니다. 앱이 실행 중인지 확인해 주세요.");
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = payload.error;
    const fields = error?.field_errors ? Object.values(error.field_errors).join(" ") : "";
    throw new Error([error?.message || "요청을 처리하지 못했습니다.", fields].filter(Boolean).join(" "));
  }
  return payload;
}

function percent(value) { return `${Number(value || 0).toLocaleString("ko-KR", { maximumFractionDigits: 1 })}%`; }
function formatDate(value) {
  if (!value) return "날짜 미정";
  const date = new Date(`${value}T00:00:00`);
  return new Intl.DateTimeFormat("ko-KR", { month: "short", day: "numeric" }).format(date);
}
function formatRange(start, end) { return `${formatDate(start)} – ${formatDate(end)}`; }
function projectColor(id) { return colors[Math.abs(Number(id) || 0) % colors.length]; }
function statusLabel(status) { return ({ todo: "대기", in_progress: "진행 중", done: "완료" })[status] || status; }
function riskLabel(risk) { return ({ late: "지연", due_soon: "마감 임박", in_progress: "진행 중", normal: "일반" })[risk] || risk; }
function initial(name) { return [...(name || "P")][0].toUpperCase(); }

function emptyState(title, description, symbol = "☷") {
  const wrapper = node("div", "empty-state");
  wrapper.append(node("span", "empty-illustration", symbol), node("strong", "", title), node("p", "", description));
  return wrapper;
}

async function loadProjects() {
  const response = await api("/projects");
  cachedProjects = response.projects;
  return cachedProjects;
}

async function loadTasks(projectId) {
  if (!projectId) return [];
  const response = await api(`/projects/${projectId}/tasks`);
  return response.tasks;
}

function setTodayLabel() {
  const label = $("#today-label");
  if (label) label.textContent = new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "long", day: "numeric", weekday: "short" }).format(today);
}

async function initDashboard() {
  const data = await api(`/dashboard?as_of=${todayISO}`);
  const totals = data.totals;
  for (const [key, value] of Object.entries(totals)) {
    const target = $(`[data-metric="${key}"]`);
    if (target) target.textContent = key.endsWith("percent") ? percent(value) : Number(value).toLocaleString("ko-KR");
  }
  $("#project-count").textContent = `프로젝트 ${totals.project_count}개`;
  const projects = data.projects;
  const projectList = $("#dashboard-projects");
  projectList.replaceChildren();
  if (!projects.length) {
    projectList.append(emptyState("아직 프로젝트가 없어요", "첫 프로젝트를 만들어 진행 상황을 관리해 보세요.", "▦"));
  } else {
    projects.slice(0, 5).forEach((project) => {
      const row = node("div", "summary-project");
      const label = node("div", "summary-project-name");
      const link = node("a", "", project.project_name); link.href = `/tasks?project_id=${project.project_id}`;
      label.append(link, node("small", "", `${project.completed_tasks} / ${project.total_tasks}개 완료`));
      const track = node("div", "progress-track"); const fill = node("div", "progress-fill"); fill.style.width = `${project.progress_percent}%`; fill.style.background = projectColor(project.project_id); track.append(fill);
      row.append(label, track, node("div", "progress-percent", percent(project.progress_percent)));
      projectList.append(row);
    });
  }
  const quick = $("#quick-projects"); quick.replaceChildren();
  if (!projects.length) {
    const createLink = node("a", "quick-project-card"); createLink.href = "/projects";
    createLink.append(node("strong", "", "＋ 첫 프로젝트 만들기"), node("small", "", "프로젝트를 추가하고 작업을 시작하세요.")); quick.append(createLink);
  } else {
    projects.slice(0, 3).forEach((project) => {
      const link = node("a", "quick-project-card"); link.href = `/tasks?project_id=${project.project_id}`;
      const dot = node("i", "project-color"); dot.style.background = projectColor(project.project_id);
      link.append(dot, node("strong", "", project.project_name), node("small", "", `작업 ${project.total_tasks}개 · 완료 ${percent(project.completion_percent)}`)); quick.append(link);
    });
  }
  attentionData = { late: data.late_tasks, due: data.due_soon_tasks };
  $("#late-tab-count").textContent = attentionData.late.length;
  $("#due-tab-count").textContent = attentionData.due.length;
  $("#attention-count").textContent = attentionData.late.length + attentionData.due.length;
  $$("[data-attention-tab]").forEach((button) => button.addEventListener("click", () => {
    $$("[data-attention-tab]").forEach((tab) => tab.classList.toggle("active", tab === button));
    renderAttention(button.dataset.attentionTab);
  }));
  renderAttention("late");
}

function renderAttention(type) {
  const list = $("#attention-list"); if (!list) return;
  const entries = type === "late" ? attentionData.late : attentionData.due;
  list.replaceChildren();
  if (!entries.length) { list.append(emptyState(type === "late" ? "지연된 작업이 없습니다" : "임박한 작업이 없습니다", "현재 확인이 필요한 작업이 없어요.", "✓")); return; }
  entries.slice(0, 4).forEach((task) => {
    const row = node("div", "attention-item"); const detail = node("div");
    detail.append(node("div", "attention-item-title", task.title), node("div", "attention-item-meta", `${task.assignee || "담당자 미지정"} · ${formatDate(task.due_date)} 마감`));
    row.append(detail, node("span", `risk-chip ${type === "late" ? "risk-late" : "risk-due_soon"}`, type === "late" ? "지연" : "임박")); list.append(row);
  });
}

async function initProjects() {
  const form = $("#project-form");
  const list = $("#projects-list");
  const search = $("#project-search");
  await reloadProjectsUI(list);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    try {
      await api("/projects", { method: "POST", body: JSON.stringify(data) });
      form.reset(); toast("프로젝트를 만들었습니다.");
      await reloadProjectsUI(list);
    } catch (error) { toast(error.message, "error"); }
  });
  search.addEventListener("input", () => {
    const needle = search.value.trim().toLocaleLowerCase("ko-KR");
      renderProjects(cachedProjects.filter((project) => `${project.name} ${project.description || ""}`.toLocaleLowerCase("ko-KR").includes(needle)), projectSummariesCache, list);
  });
}

async function reloadProjectsUI(list) {
  try {
    const dashboard = await api(`/dashboard?as_of=${todayISO}`);
    projectSummariesCache = new Map(dashboard.projects.map((summary) => [summary.project_id, summary]));
    await loadProjects();
    $("#projects-count").textContent = cachedProjects.length;
    const needle = $("#project-search").value.trim().toLocaleLowerCase("ko-KR");
    const filtered = cachedProjects.filter((project) => `${project.name} ${project.description || ""}`.toLocaleLowerCase("ko-KR").includes(needle));
    renderProjects(filtered, projectSummariesCache, list);
  } catch (error) { list.replaceChildren(emptyState("프로젝트를 불러오지 못했습니다", error.message, "!")); }
}

function renderProjects(projects, summaries, container) {
  container.replaceChildren();
  if (!projects.length) { container.append(emptyState("표시할 프로젝트가 없습니다", "왼쪽에서 새 프로젝트를 만들어 보세요.", "▦")); return; }
  projects.forEach((project) => {
    const summary = summaries.get(project.id) || { total_tasks: 0, progress_percent: 0, completed_tasks: 0 };
    const row = node("article", "project-row"); const main = node("div", "project-row-main");
    const badge = node("span", "project-initial", initial(project.name)); badge.style.background = `${projectColor(project.id)}18`; badge.style.color = projectColor(project.id);
    const nameWrap = node("div"); nameWrap.append(node("strong", "", project.name), node("small", "", project.description || "작업을 추가해 프로젝트를 시작하세요.")); main.append(badge, nameWrap);
    const progress = node("div", "project-row-progress"); const track = node("div", "progress-track"); const fill = node("div", "progress-fill"); fill.style.width = `${summary.progress_percent}%`; fill.style.background = projectColor(project.id); track.append(fill); progress.append(track, node("small", "", percent(summary.progress_percent)));
    const meta = node("span", "project-row-meta", `${summary.completed_tasks}/${summary.total_tasks} 완료`);
    const actions = node("div", "row-actions");
    const taskLink = node("a", "button-outline", "작업 보기 →"); taskLink.href = `/tasks?project_id=${project.id}`;
    const scheduleLink = node("a", "button-outline", "일정"); scheduleLink.href = `/schedule?project_id=${project.id}`;
    actions.append(taskLink, scheduleLink); row.append(main, progress, meta, actions); container.append(row);
  });
}

async function initProjectSelect(select, selectedId) {
  const projects = await loadProjects();
  select.replaceChildren(new Option("프로젝트 선택", ""));
  projects.forEach((project) => select.add(new Option(project.name, project.id)));
  if (selectedId && projects.some((project) => String(project.id) === String(selectedId))) select.value = String(selectedId);
  return projects;
}

function resetTaskForm() {
  const form = $("#task-form"); form.reset(); form.elements.namedItem("status").value = "todo";
  form.elements.namedItem("start_date").value = todayISO; form.elements.namedItem("due_date").value = todayISO;
  delete form.dataset.editId;
  $("#task-form-title").textContent = "작업 추가"; $("#task-form-eyebrow").textContent = "NEW TASK";
  $("#task-submit").innerHTML = "작업 저장 <span>→</span>"; $("#task-cancel-edit").classList.add("hidden");
}

function renderTasks(tasks, filter = "all") {
  const list = $("#tasks-list"); const visible = filter === "all" ? tasks : tasks.filter((task) => task.status === filter);
  $("#task-count").textContent = `${visible.length}개`;
  list.replaceChildren();
  if (!visible.length) { list.append(emptyState(filter === "all" ? "아직 작업이 없습니다" : "이 상태의 작업이 없습니다", "왼쪽 입력창에서 첫 작업을 추가해 보세요.", "☷")); return; }
  visible.forEach((task) => {
    const row = node("article", "task-row"); const main = node("div", "task-main");
    main.append(node("span", "task-title", task.title), node("span", "task-description", task.description || "설명 없음"));
    const status = node("span", `status-chip status-${task.status}`, statusLabel(task.status));
    const owner = node("span", "task-assignee", task.assignee || "담당자 미지정");
    const dates = node("span", "task-dates", formatRange(task.start_date, task.due_date));
    const priority = node("span", "priority-chip", task.priority);
    const actions = node("div", "task-row-actions");
    const edit = node("button", "icon-button", "수정"); edit.type = "button"; edit.addEventListener("click", () => editTask(task));
    const done = node("button", "icon-button", task.status === "done" ? "완료됨" : "완료"); done.type = "button"; done.disabled = task.status === "done";
    if (task.status === "done") done.style.opacity = ".55";
    done.addEventListener("click", async () => {
      try { await api(`/tasks/${task.id}`, { method: "PATCH", body: JSON.stringify({ status: "done" }) }); toast("작업을 완료 처리했습니다."); await refreshTasks(); }
      catch (error) { toast(error.message, "error"); }
    });
    actions.append(edit, done); row.append(main, status, owner, dates, priority, actions); list.append(row);
  });
}

function editTask(task) {
  const form = $("#task-form");
  form.dataset.editId = task.id;
  for (const field of ["title", "description", "assignee", "start_date", "due_date", "priority", "status"]) form.elements.namedItem(field).value = task[field] || "";
  $("#task-form-title").textContent = "작업 수정"; $("#task-form-eyebrow").textContent = `EDIT TASK · #${task.id}`;
  $("#task-submit").innerHTML = "변경사항 저장 <span>→</span>"; $("#task-cancel-edit").classList.remove("hidden");
  form.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function refreshTasks() {
  const projectId = $("#task-project-select").value;
  if (!projectId) return;
  cachedTasks = await loadTasks(projectId);
  renderTasks(cachedTasks, $("#task-filter").value);
}

async function initTasks() {
  const select = $("#task-project-select"); const params = new URLSearchParams(location.search);
  try {
    const projects = await initProjectSelect(select, params.get("project_id"));
    const current = projects.find((project) => String(project.id) === select.value);
    if (current) { $("#selected-project-name").textContent = current.name; await refreshTasks(); }
    else if (!projects.length) $("#tasks-list").replaceChildren(emptyState("프로젝트가 아직 없습니다", "먼저 프로젝트를 만든 다음 작업을 추가하세요.", "▦"));
  } catch (error) { toast(error.message, "error"); }
  select.addEventListener("change", async () => {
    const project = cachedProjects.find((item) => String(item.id) === select.value);
    $("#selected-project-name").textContent = project?.name || "작업 목록";
    resetTaskForm();
    history.replaceState({}, "", select.value ? `/tasks?project_id=${select.value}` : "/tasks");
    try { await refreshTasks(); } catch (error) { toast(error.message, "error"); }
  });
  $("#task-filter").addEventListener("change", () => renderTasks(cachedTasks, $("#task-filter").value));
  $("#task-cancel-edit").addEventListener("click", resetTaskForm);
  const form = $("#task-form"); form.elements.namedItem("start_date").value = todayISO; form.elements.namedItem("due_date").value = todayISO;
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!select.value) { toast("먼저 프로젝트를 선택해 주세요.", "warning"); return; }
    const values = Object.fromEntries(new FormData(form));
    values.assignee = values.assignee.trim() || null; values.description = values.description.trim() || null;
    try {
      let result;
      if (form.dataset.editId) result = await api(`/tasks/${form.dataset.editId}`, { method: "PATCH", body: JSON.stringify(values) });
      else result = await api(`/projects/${select.value}/tasks`, { method: "POST", body: JSON.stringify(values) });
      resetTaskForm();
      if (result.warnings?.length) toast(`저장했습니다. ${result.warnings.length}건의 담당자 일정 충돌이 있습니다.`, "warning", 6500);
      else toast("작업을 저장했습니다.");
      await refreshTasks();
    } catch (error) { toast(error.message, "error", 6500); }
  });
}

async function initSchedule() {
  const select = $("#schedule-project-select"); const params = new URLSearchParams(location.search);
  try {
    await initProjectSelect(select, params.get("project_id"));
    if (select.value) await refreshSchedule();
  } catch (error) { toast(error.message, "error"); }
  select.addEventListener("change", async () => {
    history.replaceState({}, "", select.value ? `/schedule?project_id=${select.value}` : "/schedule");
    try { await refreshSchedule(); } catch (error) { toast(error.message, "error"); }
  });
}

async function refreshSchedule() {
  const projectId = $("#schedule-project-select").value; const list = $("#schedule-list");
  if (!projectId) { list.replaceChildren(emptyState("프로젝트를 선택해 주세요", "선택한 프로젝트의 작업 일정을 표시합니다.", "▤")); $("#schedule-project-name").textContent = "작업 타임라인"; return; }
  const selected = cachedProjects.find((project) => String(project.id) === projectId);
  $("#schedule-project-name").textContent = selected?.name || "작업 타임라인";
  const data = await api(`/projects/${projectId}/schedule?as_of=${todayISO}`); list.replaceChildren();
  if (!data.items.length) { list.append(emptyState("일정이 비어 있습니다", "작업을 추가하면 이곳에 기간이 표시됩니다.", "▤")); return; }
  const dates = data.items.flatMap((item) => [new Date(`${item.task.start_date}T00:00:00`).getTime(), new Date(`${item.task.due_date}T00:00:00`).getTime()]);
  let min = Math.min(...dates), max = Math.max(...dates); if (min === max) max += 86400000;
  const span = Math.max(max - min, 86400000);
  data.items.forEach(({ task, risk_type }) => {
    const start = new Date(`${task.start_date}T00:00:00`).getTime(); const end = new Date(`${task.due_date}T00:00:00`).getTime();
    const left = Math.max(0, ((start - min) / span) * 100); const width = Math.max(3, ((end - start + 86400000) / span) * 100);
    const row = node("article", "schedule-row"); const title = node("div", "schedule-task");
    title.append(node("strong", "", task.title), node("small", "", `${task.assignee || "담당자 미지정"} · ${statusLabel(task.status)}`));
    const track = node("div", "timeline-track"); const bar = node("div", `timeline-bar ${risk_type}`); bar.style.left = `${left}%`; bar.style.width = `${Math.min(width, 100 - left)}%`; track.append(bar);
    row.append(title, track, node("span", "schedule-dates", formatRange(task.start_date, task.due_date)), node("span", `risk-chip risk-${risk_type}`, riskLabel(risk_type))); list.append(row);
  });
}

document.addEventListener("DOMContentLoaded", async () => {
  setTodayLabel();
  try {
    const page = document.body.dataset.page;
    if (page === "dashboard") await initDashboard();
    else if (page === "projects") await initProjects();
    else if (page === "tasks") await initTasks();
    else if (page === "schedule") await initSchedule();
  } catch (error) { toast(error.message || "화면을 불러오지 못했습니다.", "error"); }
});
