const DEFAULT_PLATFORMS = [
  {
    id: "nvidia",
    name: "英伟达",
    shortName: "NVIDIA",
    accent: "#2a9d47",
    target: "haojie@8.130.141.118",
  },
  {
    id: "iluvatar",
    name: "天数智芯",
    shortName: "Iluvatar CoreX",
    accent: "#d97706",
    target: "haojie@8.130.141.118",
  },
  {
    id: "metax",
    name: "沐曦",
    shortName: "MetaX",
    accent: "#0f8f8c",
    target: "haojie@8.130.141.118",
  },
  {
    id: "mthreads",
    name: "摩尔线程",
    shortName: "Moore Threads",
    accent: "#5468c7",
    target: "haojie@8.130.141.118",
  },
  {
    id: "cambricon",
    name: "寒武纪",
    shortName: "Cambricon",
    accent: "#bc4160",
    target: "haojie@8.130.141.118",
  },
];

const COMMAND_TEMPLATE_STORAGE_KEY = "midterm-demo-command-templates";

const state = {
  platforms: DEFAULT_PLATFORMS,
  open: new Set(),
  sessions: new Map(),
  commandTemplates: loadCommandTemplates(),
  eventSource: null,
};

const els = {
  platformButtons: document.querySelector("#platformButtons"),
  terminalGrid: document.querySelector("#terminalGrid"),
  commandForm: document.querySelector("#commandForm"),
  commandInput: document.querySelector("#commandInput"),
  commandTemplateForm: document.querySelector("#commandTemplateForm"),
  commandNameInput: document.querySelector("#commandNameInput"),
  commandTemplateInput: document.querySelector("#commandTemplateInput"),
  commandTemplateList: document.querySelector("#commandTemplateList"),
  selectedCount: document.querySelector("#selectedCount"),
  serviceState: document.querySelector("#serviceState"),
  reconnectOpen: document.querySelector("#reconnectOpen"),
  clearOpen: document.querySelector("#clearOpen"),
  closeOpen: document.querySelector("#closeOpen"),
};

function commandTemplateId() {
  return "tpl-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}

function loadCommandTemplates() {
  try {
    const raw = localStorage.getItem(COMMAND_TEMPLATE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    return parsed
      .map((item) => ({
        id: item && item.id ? item.id : commandTemplateId(),
        name: typeof item?.name === "string" ? item.name.trim() : "",
        command: typeof item?.command === "string" ? item.command.trim() : "",
      }))
      .filter((item) => item.name && item.command);
  } catch {
    return [];
  }
}

function saveCommandTemplates() {
  try {
    localStorage.setItem(COMMAND_TEMPLATE_STORAGE_KEY, JSON.stringify(state.commandTemplates));
  } catch {
    // Storage 不可用时直接跳过持久化
  }
}

function addCommandTemplate(name, command) {
  state.commandTemplates.unshift({
    id: commandTemplateId(),
    name,
    command,
  });
  saveCommandTemplates();
  renderCommandTemplateList();
}

function fillCommandTemplate(template) {
  els.commandInput.value = template.command;
  els.commandTemplateInput.value = template.command;
  els.commandInput.focus();
}

function removeCommandTemplate(id) {
  state.commandTemplates = state.commandTemplates.filter((item) => item.id !== id);
  saveCommandTemplates();
  renderCommandTemplateList();
}

function renderCommandTemplateList() {
  if (!els.commandTemplateList) return;

  if (state.commandTemplates.length === 0) {
    const empty = document.createElement("p");
    empty.className = "command-template-empty";
    empty.textContent = "暂无已保存命令。";
    els.commandTemplateList.replaceChildren(empty);
    return;
  }

  const rows = state.commandTemplates.map((item) => {
    const row = document.createElement("div");
    row.className = "command-template-item";

    const meta = document.createElement("div");
    meta.className = "command-template-meta";

    const name = document.createElement("div");
    name.className = "command-template-name";
    name.textContent = item.name;

    const command = document.createElement("pre");
    command.className = "command-template-command";
    command.textContent = item.command;
    command.title = item.command;

    meta.append(name, command);

    const actions = document.createElement("div");
    actions.className = "command-template-actions";

    const fillButton = document.createElement("button");
    fillButton.type = "button";
    fillButton.className = "command-template-fill";
    fillButton.textContent = "填充";
    fillButton.setAttribute("aria-label", "填充 " + item.name + " 命令");
    fillButton.addEventListener("click", () => fillCommandTemplate(item));

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "command-template-delete";
    deleteButton.textContent = "删除";
    deleteButton.setAttribute("aria-label", "删除 " + item.name + " 命令");
    deleteButton.addEventListener("click", () => removeCommandTemplate(item.id));

    actions.append(fillButton, deleteButton);
    row.append(meta, actions);
    return row;
  });

  els.commandTemplateList.replaceChildren(...rows);
}

function platformById(id) {
  return state.platforms.find((platform) => platform.id === id);
}

function openIds() {
  return state.platforms.filter((platform) => state.open.has(platform.id)).map((platform) => platform.id);
}

function setServiceState(text, online) {
  els.serviceState.textContent = text;
  els.serviceState.dataset.online = online ? "true" : "false";
}

function updateWindowCount() {
  const count = state.open.size;
  els.selectedCount.textContent = count + " 个 Shell 窗口";
}

function statusText(status) {
  const labels = {
    idle: "未连接",
    connecting: "连接中",
    connected: "已连接",
    closed: "已关闭",
    error: "异常",
  };
  return labels[status] || "未知";
}

function showClientError(targets, message) {
  targets.forEach((id) => {
    state.sessions.set(id, {
      id,
      status: "error",
      log: `${message}\n\n请确认已通过本地服务打开页面，并且服务端可以访问 SSH。`,
      updatedAt: Date.now(),
    });
  });
  renderTerminals();
}

function createPlatformButton(platform) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "accelerator-button";
  button.dataset.platformId = platform.id;
  button.style.setProperty("--platform-accent", platform.accent);
  button.setAttribute("aria-pressed", state.open.has(platform.id) ? "true" : "false");

  const name = document.createElement("strong");
  name.textContent = platform.name;

  const meta = document.createElement("span");
  meta.textContent = platform.shortName;

  button.append(name, meta);
  return button;
}

function renderPlatformButtons() {
  els.platformButtons.replaceChildren(...state.platforms.map(createPlatformButton));
}

function updatePlatformButtonState() {
  els.platformButtons.querySelectorAll(".accelerator-button").forEach((button) => {
    const isOpen = state.open.has(button.dataset.platformId);
    button.setAttribute("aria-pressed", isOpen ? "true" : "false");
  });
}

function createTerminalCard(platform, session) {
  const currentSession =
    session ||
    ({
      status: "connecting",
      log: "正在创建 SSH 连接...",
    });

  const article = document.createElement("article");
  article.className = "terminal-card";
  article.style.setProperty("--platform-accent", platform.accent);

  const header = document.createElement("header");
  header.className = "terminal-header";

  const titleWrap = document.createElement("div");
  const title = document.createElement("h2");
  title.textContent = platform.name;
  const subtitle = document.createElement("span");
  subtitle.textContent = platform.target;
  titleWrap.append(title, subtitle);

  const headerActions = document.createElement("div");
  headerActions.className = "terminal-header-actions";

  const badge = document.createElement("span");
  badge.className = "terminal-status";
  badge.dataset.status = currentSession.status;
  badge.textContent = statusText(currentSession.status);

  const closeButton = document.createElement("button");
  closeButton.type = "button";
  closeButton.className = "terminal-close";
  closeButton.setAttribute("aria-label", `关闭 ${platform.name} Shell 窗口`);
  closeButton.title = "关闭窗口";
  closeButton.textContent = "×";
  closeButton.addEventListener("click", () => closeTerminal(platform.id));

  headerActions.append(badge, closeButton);
  header.append(titleWrap, headerActions);

  const output = document.createElement("pre");
  output.className = "terminal-output";
  output.textContent = currentSession.log || "正在等待远端 shell 输出...";

  article.append(header, output);
  requestAnimationFrame(() => {
    output.scrollTop = output.scrollHeight;
  });
  return article;
}

function renderTerminals() {
  const activePlatforms = state.platforms.filter((platform) => state.open.has(platform.id));

  if (activePlatforms.length === 0) {
    const empty = document.createElement("section");
    empty.className = "terminal-empty";
    empty.textContent = "点击上方平台按钮创建 SSH Shell 窗口。";
    els.terminalGrid.replaceChildren(empty);
    updateWindowCount();
    updatePlatformButtonState();
    return;
  }

  const cards = activePlatforms.map((platform) =>
    createTerminalCard(platform, state.sessions.get(platform.id)),
  );
  els.terminalGrid.replaceChildren(...cards);
  updateWindowCount();
  updatePlatformButtonState();
}

function upsertSession(session) {
  state.sessions.set(session.id, session);
  if (state.open.has(session.id)) {
    renderTerminals();
  }
}

async function postJson(path, payload) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || `请求失败：${response.status}`);
  }

  return response.json();
}

async function connectTargets(targets) {
  if (targets.length === 0) return;
  const data = await postJson("/api/connect", { targets });
  data.sessions.forEach(upsertSession);
}

async function reconnectTargets(targets) {
  if (targets.length === 0) return;
  const data = await postJson("/api/reconnect", { targets });
  data.sessions.forEach(upsertSession);
}

async function clearTargets(targets) {
  if (targets.length === 0) return;
  const data = await postJson("/api/clear", { targets });
  data.sessions.forEach(upsertSession);
}

async function closeTargets(targets) {
  if (targets.length === 0) return;
  await postJson("/api/close", { targets });
  targets.forEach((id) => state.sessions.delete(id));
}

async function submitCommand(command) {
  const targets = openIds();
  if (!command || targets.length === 0) return;

  const data = await postJson("/api/command", { command, targets });
  data.sessions.forEach(upsertSession);
  els.commandInput.value = "";
  els.commandInput.focus();
}

function openPlatform(id) {
  if (!platformById(id)) return;

  if (state.open.has(id)) {
    return;
  }

  state.open.add(id);
  state.sessions.delete(id);
  renderTerminals();

  connectTargets([id])
    .then(() => setServiceState("服务在线", true))
    .catch((error) => {
      setServiceState("连接失败", false);
      showClientError([id], error.message);
    });
}

function closeTerminal(id) {
  if (!state.open.has(id)) return;

  state.open.delete(id);
  state.sessions.delete(id);
  renderTerminals();

  closeTargets([id]).catch((error) => {
    setServiceState(error.message, false);
  });
}

function bindControls() {
  els.platformButtons.addEventListener("click", (event) => {
    const button = event.target.closest(".accelerator-button");
    if (!button) return;
    openPlatform(button.dataset.platformId);
  });

  els.commandForm.addEventListener("submit", (event) => {
    event.preventDefault();
    submitCommand(els.commandInput.value.trim()).catch((error) => {
      setServiceState("命令执行失败", false);
      showClientError(openIds(), error.message);
    });
  });

  els.commandTemplateForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const name = els.commandNameInput.value.trim();
    const command = els.commandTemplateInput.value.trim();

    if (!name || !command) {
      setServiceState("请输入命令名称与内容", false);
      return;
    }

    addCommandTemplate(name, command);
    els.commandNameInput.value = "";
    els.commandTemplateInput.value = "";
    els.commandNameInput.focus();
  });

  els.reconnectOpen.addEventListener("click", () => {
    const targets = openIds();
    targets.forEach((id) => state.sessions.delete(id));
    renderTerminals();
    reconnectTargets(targets)
      .then(() => setServiceState("服务在线", true))
      .catch((error) => {
        setServiceState("重连失败", false);
        showClientError(targets, error.message);
      });
  });

  els.clearOpen.addEventListener("click", () => {
    clearTargets(openIds()).catch((error) => setServiceState(error.message, false));
  });

  els.closeOpen.addEventListener("click", () => {
    const targets = openIds();
    state.open.clear();
    targets.forEach((id) => state.sessions.delete(id));
    renderTerminals();
    closeTargets(targets).catch((error) => setServiceState(error.message, false));
  });
}

function openEventStream() {
  if (state.eventSource) state.eventSource.close();

  const source = new EventSource("/api/events");
  state.eventSource = source;

  source.addEventListener("open", () => {
    setServiceState("服务在线", true);
  });

  source.addEventListener("snapshot", (event) => {
    const data = JSON.parse(event.data);
    data.sessions.forEach(upsertSession);
    setServiceState("服务在线", true);
  });

  source.addEventListener("terminal", (event) => {
    upsertSession(JSON.parse(event.data));
    setServiceState("服务在线", true);
  });

  source.addEventListener("error", () => {
    setServiceState("服务断开", false);
  });
}

async function loadPlatforms() {
  const response = await fetch("/api/platforms");
  if (!response.ok) throw new Error("无法加载平台配置");
  const data = await response.json();
  state.platforms = data.platforms;
  state.sessions = new Map(data.sessions.map((session) => [session.id, session]));
}

async function init() {
  bindControls();
  renderPlatformButtons();
  renderTerminals();

  try {
    await loadPlatforms();
    renderPlatformButtons();
    renderTerminals();
    openEventStream();
    setServiceState("服务在线", true);
  } catch (error) {
    setServiceState("本地服务未启动", false);
  }

  renderCommandTemplateList();
}

init();
