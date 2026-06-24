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

const state = {
  platforms: DEFAULT_PLATFORMS,
  open: new Set(),
  sessions: new Map(),
  eventSource: null,
};

const els = {
  platformButtons: document.querySelector("#platformButtons"),
  terminalGrid: document.querySelector("#terminalGrid"),
  commandForm: document.querySelector("#commandForm"),
  modelSelect: document.querySelector("#modelSelect"),
  commandInput: document.querySelector("#commandInput"),
  selectedCount: document.querySelector("#selectedCount"),
  serviceState: document.querySelector("#serviceState"),
  startDocker: document.querySelector("#startDocker"),
  enterDocker: document.querySelector("#enterDocker"),
  goDemoDir: document.querySelector("#goDemoDir"),
  goInfiniLM: document.querySelector("#goInfiniLM"),
  goTopoProfiler: document.querySelector("#goTopoProfiler"),
  topoCommand: document.querySelector("#topoCommand"),
  reconnectOpen: document.querySelector("#reconnectOpen"),
  clearOpen: document.querySelector("#clearOpen"),
  closeOpen: document.querySelector("#closeOpen"),
};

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
  els.selectedCount.textContent = `${count} 个 Shell 窗口`;
  els.commandInput.disabled = count === 0;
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

  els.modelSelect.addEventListener("change", () => {
    if (!els.modelSelect.value) return;
    els.commandInput.value = els.modelSelect.value;
  });

  els.startDocker.addEventListener("click", () => {
    els.commandInput.value = "docker start pepe_demo";
    els.commandInput.focus();
  });

  els.enterDocker.addEventListener("click", () => {
    els.commandInput.value = "docker exec -it pepe_demo bash";
    els.commandInput.focus();
  });

  els.goDemoDir.addEventListener("click", () => {
    els.commandInput.value = "cd $DEMO";
    els.commandInput.focus();
  });

  els.goInfiniLM.addEventListener("click", () => {
    els.commandInput.value = "cd $DEMO/InfiniLM";
    els.commandInput.focus();
  });

  els.goTopoProfiler.addEventListener("click", () => {
    els.commandInput.value = "cd $DEMO/Topo-profiler";
    els.commandInput.focus();
  });

  els.topoCommand.addEventListener("click", () => {
    els.commandInput.value = "python main.py";
    els.commandInput.focus();
  });

  els.commandForm.addEventListener("submit", (event) => {
    event.preventDefault();
    submitCommand(els.commandInput.value.trim()).catch((error) => {
      setServiceState("命令执行失败", false);
      showClientError(openIds(), error.message);
    });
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
}

init();
