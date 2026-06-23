const DEFAULT_PLATFORMS = [
  {
    id: "nvidia",
    name: "英伟达",
    shortName: "NVIDIA",
    accent: "#2a9d47",
    maxCards: 8,
  },
  {
    id: "iluvatar",
    name: "天数智芯",
    shortName: "Iluvatar CoreX",
    accent: "#d97706",
    maxCards: 8,
  },
  {
    id: "metax",
    name: "沐曦",
    shortName: "MetaX",
    accent: "#0f8f8c",
    maxCards: 8,
  },
  {
    id: "mthreads",
    name: "摩尔线程",
    shortName: "Moore Threads",
    accent: "#5468c7",
    maxCards: 8,
  },
];

const DEFAULT_MODELS = ["九格 8B", "Qwen 32B", "Llama 8B", "DeepSeek 8B"];
const ROLE_LABELS = { none: "不参与", p: "P 节点", d: "D 节点" };
const DEFAULT_ASSIGNMENTS = [
  { id: "nvidia", role: "p", cards: 1 },
  { id: "iluvatar", role: "none", cards: 0 },
  { id: "metax", role: "none", cards: 0 },
  { id: "mthreads", role: "d", cards: 1 },
];

const state = {
  platforms: DEFAULT_PLATFORMS,
  models: DEFAULT_MODELS,
  assignments: new Map(DEFAULT_ASSIGNMENTS.map((item) => [item.id, { role: item.role, cards: item.cards }])),
  resources: [],
  runtime: {
    status: "idle",
    model: DEFAULT_MODELS[0],
    log: "选择模型和 P/D 节点后启动服务。",
  },
  service: {
    stage: "idle",
    label: "未启动",
    processAlive: false,
    apiReady: false,
    remotePid: null,
    port: 30000,
    checkedAt: null,
  },
  chat: [],
  monitorTimer: null,
  statusTimer: null,
  statusRefreshing: false,
};

const els = {
  runtimeSummary: document.querySelector("#pdRuntimeSummary"),
  serviceState: document.querySelector("#pdServiceState"),
  modelSelect: document.querySelector("#pdModelSelect"),
  startButton: document.querySelector("#pdStartButton"),
  stopButton: document.querySelector("#pdStopButton"),
  statusStrip: document.querySelector("#pdServiceStatusStrip"),
  runtimeLog: document.querySelector("#pdRuntimeLog"),
  platformGrid: document.querySelector("#pdPlatformGrid"),
  resourceGrid: document.querySelector("#pdResourceGrid"),
  monitorStamp: document.querySelector("#pdMonitorStamp"),
  chatMessages: document.querySelector("#pdChatMessages"),
  chatForm: document.querySelector("#pdChatForm"),
  chatInput: document.querySelector("#pdChatInput"),
};

function assignmentFor(id) {
  return state.assignments.get(id) || { role: "none", cards: 0 };
}

function setServiceState(text, online) {
  els.serviceState.textContent = text;
  els.serviceState.dataset.online = online ? "true" : "false";
}

function statusText(status) {
  const labels = {
    idle: "未启动",
    starting: "启动中",
    stopping: "中止中",
    stopped: "已中止",
    running: "运行中",
    error: "异常",
  };
  return labels[status] || "未知";
}

function serviceStageText(stage) {
  const labels = {
    idle: "未启动",
    starting: "进程启动中",
    loading_model: "正在读取模型",
    warming_up: "正在预热",
    ready: "服务已就绪",
    stopping: "正在中止",
    stopped: "未运行",
    error: "状态检查失败",
  };
  return labels[stage] || "未知状态";
}

function serviceTone(value, type) {
  if (type === "api") return value ? "good" : "warn";
  if (type === "process") return value ? "good" : "bad";
  if (["ready"].includes(value)) return "good";
  if (["starting", "loading_model", "warming_up", "stopping"].includes(value)) return "warn";
  if (["error"].includes(value)) return "bad";
  return "";
}

function formatCheckedAt(value) {
  if (!value) return "未检查";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "未检查";
  return date.toLocaleTimeString("zh-CN", { hour12: false });
}

function renderStatusStrip() {
  const service = state.service || {};
  const items = [
    {
      label: "服务阶段",
      value: service.label || serviceStageText(service.stage),
      tone: serviceTone(service.stage),
    },
    {
      label: "远端进程",
      value: service.processAlive
        ? `运行中${service.remotePid ? ` · PID ${service.remotePid}` : ""}`
        : "未发现",
      tone: serviceTone(service.processAlive, "process"),
    },
    {
      label: "模型 API",
      value: service.apiReady ? `已就绪 · :${service.port || 30000}` : `未就绪 · :${service.port || 30000}`,
      tone: serviceTone(service.apiReady, "api"),
    },
    {
      label: "最近检查",
      value: formatCheckedAt(service.checkedAt),
      tone: "",
    },
  ];

  els.statusStrip.replaceChildren(
    ...items.map((item) => {
      const node = document.createElement("div");
      node.className = "pd-status-item";
      if (item.tone) node.dataset.tone = item.tone;

      const label = document.createElement("strong");
      label.textContent = item.label;
      const value = document.createElement("span");
      value.textContent = item.value;
      value.title = item.value;
      node.append(label, value);
      return node;
    }),
  );
}

function updateRuntimeControls() {
  const runtimeStatus = state.runtime.status;
  const serviceStage = state.service?.stage;
  const busy = ["starting", "stopping"].includes(runtimeStatus) || serviceStage === "stopping";
  const runningLike = ["starting", "loading_model", "warming_up", "ready"].includes(serviceStage) || runtimeStatus === "running";

  els.startButton.disabled = busy || runningLike;
  els.stopButton.disabled = !runningLike || serviceStage === "stopped";
}

function serializeAssignments() {
  return state.platforms.map((platform) => ({
    id: platform.id,
    role: assignmentFor(platform.id).role,
    cards: assignmentFor(platform.id).cards,
  }));
}

function activeAssignments() {
  return serializeAssignments().filter((item) => item.role !== "none" && item.cards > 0);
}

function updateRuntimeView() {
  const participating = activeAssignments();
  const pCards = participating.filter((item) => item.role === "p").reduce((sum, item) => sum + item.cards, 0);
  const dCards = participating.filter((item) => item.role === "d").reduce((sum, item) => sum + item.cards, 0);

  els.runtimeSummary.textContent = `${statusText(state.runtime.status)} · P ${pCards} 卡 / D ${dCards} 卡`;
  els.runtimeLog.textContent = state.runtime.log || "等待启动。";
  renderStatusStrip();
  updateRuntimeControls();
}

function renderModelOptions() {
  els.modelSelect.replaceChildren(
    ...state.models.map((model) => {
      const option = document.createElement("option");
      option.value = model;
      option.textContent = model;
      option.selected = model === state.runtime.model;
      return option;
    }),
  );
}

function makeRoleButton(platform, role) {
  const current = assignmentFor(platform.id);
  const button = document.createElement("button");
  button.type = "button";
  button.className = "pd-role-button";
  button.dataset.role = role;
  button.setAttribute("aria-pressed", current.role === role ? "true" : "false");
  button.textContent = ROLE_LABELS[role];
  button.addEventListener("click", () => {
    const nextCards = role === "none" ? 0 : Math.max(1, current.cards || 1);
    state.assignments.set(platform.id, { role, cards: nextCards });
    renderPlatformGrid();
    refreshResources();
  });
  return button;
}

function makeCardSelect(platform) {
  const current = assignmentFor(platform.id);
  const select = document.createElement("select");
  select.className = "pd-card-select";
  select.setAttribute("aria-label", `${platform.name} 卡数`);
  select.disabled = current.role === "none";

  for (let value = 0; value <= platform.maxCards; value += 1) {
    const option = document.createElement("option");
    option.value = String(value);
    option.textContent = value === 0 ? "0 张卡" : `${value} 张卡`;
    option.selected = value === current.cards;
    select.appendChild(option);
  }

  select.addEventListener("change", () => {
    const cards = Number(select.value);
    const role = cards === 0 ? "none" : current.role === "none" ? "p" : current.role;
    state.assignments.set(platform.id, { role, cards });
    renderPlatformGrid();
    refreshResources();
  });

  return select;
}

function createPlatformCard(platform) {
  const assignment = assignmentFor(platform.id);
  const card = document.createElement("article");
  card.className = "pd-platform-card";
  card.style.setProperty("--platform-accent", platform.accent);
  card.dataset.role = assignment.role;

  const header = document.createElement("header");
  const titleWrap = document.createElement("div");
  const title = document.createElement("h3");
  title.textContent = platform.name;
  const meta = document.createElement("span");
  meta.textContent = platform.shortName;
  titleWrap.append(title, meta);

  const cardSelect = makeCardSelect(platform);
  header.append(titleWrap, cardSelect);

  const roleGroup = document.createElement("div");
  roleGroup.className = "pd-role-group";
  roleGroup.append(
    makeRoleButton(platform, "none"),
    makeRoleButton(platform, "p"),
    makeRoleButton(platform, "d"),
  );

  const summary = document.createElement("p");
  summary.className = "pd-platform-summary";
  summary.textContent =
    assignment.role === "none"
      ? "本轮推理不使用该平台"
      : `${ROLE_LABELS[assignment.role]} · ${assignment.cards} 张卡`;

  card.append(header, roleGroup, summary);
  return card;
}

function renderPlatformGrid() {
  els.platformGrid.replaceChildren(...state.platforms.map(createPlatformCard));
  updateRuntimeView();
}

function resourceForPlatform(id) {
  return state.resources.find((resource) => resource.id === id);
}

function createGpuBar(card) {
  const bar = document.createElement("div");
  bar.className = "pd-gpu-bar";
  bar.dataset.used = card.used ? "true" : "false";
  bar.style.setProperty("--gpu-fill", `${Math.max(0, Math.min(100, card.utilization || 0))}%`);

  const fill = document.createElement("span");
  fill.className = "pd-gpu-fill";

  const label = document.createElement("strong");
  label.textContent = `卡 ${card.index}`;

  const value = document.createElement("small");
  value.textContent = card.used ? `${Math.round(card.utilization)}%` : "空闲";

  bar.append(fill, label, value);
  return bar;
}

function createResourceCard(platform) {
  const assignment = assignmentFor(platform.id);
  const resource = resourceForPlatform(platform.id);
  const cards =
    resource?.cards ||
    Array.from({ length: platform.maxCards }, (_, index) => ({
      index,
      used: false,
      utilization: 0,
      role: assignment.role,
    }));

  const card = document.createElement("article");
  card.className = "pd-resource-card";
  card.style.setProperty("--platform-accent", platform.accent);

  const header = document.createElement("header");
  const titleWrap = document.createElement("div");
  const title = document.createElement("h3");
  title.textContent = platform.name;
  const meta = document.createElement("span");
  meta.textContent = `${ROLE_LABELS[assignment.role]} · ${assignment.cards} 张卡`;
  titleWrap.append(title, meta);

  const source = document.createElement("strong");
  source.textContent = resource?.source || "模拟监控";
  header.append(titleWrap, source);

  const bars = document.createElement("div");
  bars.className = "pd-gpu-grid";
  bars.append(...cards.map(createGpuBar));

  card.append(header, bars);
  return card;
}

function renderResources() {
  els.resourceGrid.replaceChildren(...state.platforms.map(createResourceCard));
  els.monitorStamp.textContent = new Date().toLocaleTimeString("zh-CN", { hour12: false });
}

function addChatMessage(role, content) {
  const message = { role, content };
  state.chat.push(message);
  renderChat();
  return message;
}

function updateChatMessage(message, content) {
  message.content = content;
  renderChat();
}

function renderChat() {
  if (state.chat.length === 0) {
    const empty = document.createElement("div");
    empty.className = "pd-chat-empty";
    empty.textContent = "推理服务启动后，对话内容会显示在这里。";
    els.chatMessages.replaceChildren(empty);
    return;
  }

  els.chatMessages.replaceChildren(
    ...state.chat.map((message) => {
      const item = document.createElement("div");
      item.className = `pd-chat-message ${message.role}`;
      item.textContent = message.content;
      return item;
    }),
  );
  els.chatMessages.scrollTop = els.chatMessages.scrollHeight;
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

async function loadConfig() {
  const response = await fetch("/api/pd/config");
  if (!response.ok) throw new Error("无法加载 PD 配置");
  const data = await response.json();
  state.platforms = data.platforms || DEFAULT_PLATFORMS;
  state.models = data.models || DEFAULT_MODELS;
  state.runtime = { ...state.runtime, ...(data.runtime || {}) };
  state.service = { ...state.service, ...(data.runtime?.serviceStatus || {}), ...(data.service || {}) };
  state.assignments = new Map(
    state.platforms.map((platform) => {
      const existing = data.assignments?.find((item) => item.id === platform.id);
      const fallback = DEFAULT_ASSIGNMENTS.find((item) => item.id === platform.id) || {
        role: "none",
        cards: 0,
      };
      return [platform.id, existing || fallback];
    }),
  );
}

async function refreshServiceStatus() {
  if (state.statusRefreshing) return;
  state.statusRefreshing = true;

  try {
    const response = await fetch("/api/pd/status");
    if (!response.ok) {
      const message = await response.text();
      throw new Error(message || `请求失败：${response.status}`);
    }

    const data = await response.json();
    if (data.runtime) state.runtime = { ...state.runtime, ...data.runtime };
    if (data.service) state.service = { ...state.service, ...data.service };

    const online = state.service.stage !== "error" && state.service.stage !== "stopped" && state.service.stage !== "idle";
    setServiceState(state.service.label || serviceStageText(state.service.stage), online);
  } catch (error) {
    state.service = {
      ...state.service,
      stage: "error",
      label: "状态检查失败",
      checkedAt: new Date().toISOString(),
    };
    setServiceState("状态检查失败", false);
  } finally {
    state.statusRefreshing = false;
    updateRuntimeView();
  }
}

async function refreshResources() {
  try {
    const data = await postJson("/api/pd/resources", {
      assignments: serializeAssignments(),
    });
    state.resources = data.resources || [];
    if (data.runtime) state.runtime = { ...state.runtime, ...data.runtime };
    if (!state.service?.label) setServiceState("监控在线", true);
  } catch (error) {
    setServiceState("监控离线", false);
    state.resources = state.platforms.map((platform) => ({
      id: platform.id,
      source: "本地预览",
      cards: Array.from({ length: platform.maxCards }, (_, index) => ({
        index,
        used: false,
        utilization: 0,
      })),
    }));
  }

  renderResources();
  updateRuntimeView();
}

async function startRuntime() {
  const model = els.modelSelect.value;
  const active = activeAssignments();

  if (active.length === 0) {
    state.runtime = {
      ...state.runtime,
      status: "idle",
      model,
      log: "请至少选择一个平台作为 P 节点或 D 节点，并设置卡数后再启动。",
    };
    setServiceState("等待 P/D 编排", false);
    updateRuntimeView();
    return;
  }

  state.runtime = {
    ...state.runtime,
    status: "starting",
    model,
    log: "正在向后端服务器发送启动命令...",
  };
  state.service = {
    ...state.service,
    stage: "starting",
    label: "正在发送启动命令",
    processAlive: false,
    apiReady: false,
    checkedAt: new Date().toISOString(),
  };
  updateRuntimeView();
  setServiceState("启动中", true);

  try {
    const data = await postJson("/api/pd/start", {
      model,
      assignments: serializeAssignments(),
    });
    state.runtime = data.runtime;
    state.resources = data.resources || state.resources;
    if (data.service) state.service = { ...state.service, ...data.service };
    setServiceState(state.service.label || "启动命令已提交", true);
    await refreshServiceStatus();
  } catch (error) {
    const hint =
      error.message === "Failed to fetch"
        ? "本地服务未启动或页面不是通过 http://127.0.0.1:8787 打开的。请先运行 start-demo.ps1。"
        : error.message;
    state.runtime = {
      ...state.runtime,
      status: "error",
      log: `启动失败：${hint}`,
    };
    state.service = {
      ...state.service,
      stage: "error",
      label: "启动失败",
      checkedAt: new Date().toISOString(),
    };
    setServiceState("启动失败", false);
  }

  renderResources();
  updateRuntimeView();
}

async function stopRuntime() {
  state.runtime = {
    ...state.runtime,
    status: "stopping",
    log: `${state.runtime.log || ""}\n\n正在发送远端中止命令...`.trim(),
  };
  state.service = {
    ...state.service,
    stage: "stopping",
    label: "正在中止服务",
    checkedAt: new Date().toISOString(),
  };
  updateRuntimeView();
  setServiceState("中止中", true);

  try {
    const data = await postJson("/api/pd/stop", {});
    if (data.runtime) state.runtime = { ...state.runtime, ...data.runtime };
    if (data.resources) state.resources = data.resources;
    if (data.service) state.service = { ...state.service, ...data.service };

    const online = state.service.stage === "ready";
    setServiceState(state.service.label || "已中止", online);
  } catch (error) {
    const hint =
      error.message === "Failed to fetch"
        ? "本地服务未启动或页面不是通过 http://127.0.0.1:8787 打开的。请先运行 start-demo.ps1。"
        : error.message;
    state.runtime = {
      ...state.runtime,
      status: "error",
      log: `${state.runtime.log || ""}\n\n中止失败：${hint}`.trim(),
    };
    state.service = {
      ...state.service,
      stage: "error",
      label: "中止失败",
      checkedAt: new Date().toISOString(),
    };
    setServiceState("中止失败", false);
  }

  renderResources();
  updateRuntimeView();
}

async function sendChat(content) {
  addChatMessage("user", content);
  const assistantMessage = addChatMessage("assistant", "正在生成...");
  els.chatInput.value = "";
  els.chatInput.disabled = true;

  try {
    const response = await fetch("/api/pd/chat/stream", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: content,
        model: state.runtime.model,
        messages: state.chat.filter((message) => message.content !== "正在生成..."),
      }),
    });

    if (!response.ok || !response.body) {
      const message = await response.text();
      throw new Error(message || `请求失败：${response.status}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";
    let reply = "";

    function handleEvent(block) {
      const lines = block.split(/\r?\n/);
      const eventLine = lines.find((line) => line.startsWith("event:"));
      const dataLines = lines.filter((line) => line.startsWith("data:"));
      const eventName = eventLine ? eventLine.slice(6).trim() : "message";
      const dataText = dataLines.map((line) => line.slice(5).trimStart()).join("\n");
      if (!dataText) return;

      let payload = null;
      try {
        payload = JSON.parse(dataText);
      } catch {
        payload = { delta: dataText };
      }

      if (eventName === "delta") {
        reply += payload.delta || "";
        updateChatMessage(assistantMessage, reply || "正在生成...");
      }

      if (eventName === "done") {
        reply = payload.reply || reply;
        if (payload.runtime) state.runtime = { ...state.runtime, ...payload.runtime };
        updateChatMessage(assistantMessage, reply || "生成完成，但没有返回文本。");
        updateRuntimeView();
      }
    }

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split(/\n\n/);
      buffer = blocks.pop() || "";
      blocks.forEach(handleEvent);
    }

    buffer += decoder.decode();
    if (buffer.trim()) {
      handleEvent(buffer);
    }

    if (!reply) {
      updateChatMessage(assistantMessage, "生成完成，但没有返回文本。");
    }

    setServiceState("服务在线", true);
  } catch (error) {
    updateChatMessage(assistantMessage, `对话接口暂不可用：${error.message}`);
    setServiceState("对话离线", false);
  } finally {
    els.chatInput.disabled = false;
    els.chatInput.focus();
  }
}

function bindControls() {
  els.startButton.addEventListener("click", startRuntime);
  els.stopButton.addEventListener("click", stopRuntime);

  els.modelSelect.addEventListener("change", () => {
    state.runtime.model = els.modelSelect.value;
    updateRuntimeView();
  });

  els.chatForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const content = els.chatInput.value.trim();
    if (!content) return;
    sendChat(content);
  });
}

async function init() {
  bindControls();
  renderModelOptions();
  renderPlatformGrid();
  renderResources();
  renderChat();

  try {
    await loadConfig();
    renderModelOptions();
    renderPlatformGrid();
    renderChat();
    await refreshServiceStatus();
    await refreshResources();
  } catch (error) {
    setServiceState("本地服务未启动", false);
  }

  state.monitorTimer = setInterval(refreshResources, 2500);
  state.statusTimer = setInterval(refreshServiceStatus, 3000);
}

init();
