const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { URL } = require("node:url");

const rootDir = __dirname;
const host = process.env.HOST || "127.0.0.1";
const port = Number(process.env.PORT || process.env.DEMO_PORT || 8787);
const sshBin = process.env.DEMO_SSH_BIN || detectSshBinary();
const configuredIdentityFile =
  process.env.DEMO_SSH_KEY_PATH || path.join(rootDir, ".secrets", "demo_ssh_key");
const defaultIdentityFile = prepareRuntimeKey(resolveHomePath(configuredIdentityFile));

const defaultSsh = {
  host: process.env.DEMO_SSH_HOST || "8.130.141.118",
  user: process.env.DEMO_SSH_USER || "haojie",
  port: Number(process.env.DEMO_SSH_PORT || 22),
  identityFile: defaultIdentityFile,
};

const basePlatforms = [
  {
    id: "nvidia",
    name: "英伟达",
    shortName: "NVIDIA",
    accent: "#2a9d47",
  },
  {
    id: "iluvatar",
    name: "天数智芯",
    shortName: "Iluvatar CoreX",
    accent: "#d97706",
  },
  {
    id: "metax",
    name: "沐曦",
    shortName: "MetaX",
    accent: "#0f8f8c",
  },
  {
    id: "mthreads",
    name: "摩尔线程",
    shortName: "Moore Threads",
    accent: "#5468c7",
  },
  {
    id: "cambricon",
    name: "寒武纪",
    shortName: "Cambricon",
    accent: "#bc4160",
    },
  {
    id: "ascend",
    name: "昇腾",
    shortName: "Ascend",
    accent: "#1472d0",
  },
  {
    id: "alippu",
    name: "阿里PPU",
    shortName: "Ali PPU",
    accent: "#0f766e",
  },
  {
    id: "hygon",
    name: "海光",
    shortName: "Hygon",
    accent: "#7c3aed",
  },
  {
    id: "hpcc",
    name: "沐曦HPCC",
    shortName: "HPCC",
    accent: "#2f855a",
  },
  {
    id: "tg150",
    name: "天数TG150",
    shortName: "TG150",
    accent: "#1d4ed8",
  }
];

const mimeTypes = new Map([
  [".html", "text/html; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".svg", "image/svg+xml"],
  [".png", "image/png"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
]);

const clients = new Set();
const terminals = new Map();

function firstExisting(paths) {
  return paths.find((candidate) => {
    try {
      return candidate && fs.existsSync(candidate);
    } catch {
      return false;
    }
  });
}

function detectGitTool(name) {
  return firstExisting([
    path.join(process.env.ProgramFiles || "C:\\Program Files", "Git", "usr", "bin", name),
    path.join(process.env.ProgramFiles || "C:\\Program Files", "Git", "bin", name),
    path.join(process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "Git", "usr", "bin", name),
    path.join(process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "Git", "bin", name),
  ]);
}

function detectSshBinary() {
  return detectGitTool("ssh.exe") || "ssh";
}

function resolveHomePath(filePath) {
  if (!filePath) return filePath;
  if (filePath === "~") return os.homedir();
  if (filePath.startsWith("~/") || filePath.startsWith("~\\")) {
    return path.join(os.homedir(), filePath.slice(2));
  }
  return filePath;
}

function prepareRuntimeKey(sourcePath) {
  if (!sourcePath || !fs.existsSync(sourcePath)) return sourcePath;

  const runtimeDir = path.join(os.tmpdir(), "midterm-demo-ssh");
  const runtimePath = path.join(runtimeDir, "demo_ssh_key");

  try {
    fs.mkdirSync(runtimeDir, { recursive: true });
    fs.copyFileSync(sourcePath, runtimePath);

    const chmod = detectGitTool("chmod.exe");
    if (chmod) {
      spawnSync(chmod, ["600", runtimePath], { windowsHide: true, stdio: "ignore" });
    }

    return runtimePath;
  } catch (error) {
    console.error(`Failed to prepare runtime SSH key: ${error.message}`);
    return sourcePath;
  }
}

function loadLocalConfig() {
  const configPath = path.join(rootDir, "platforms.local.json");
  if (!fs.existsSync(configPath)) return {};

  try {
    return JSON.parse(fs.readFileSync(configPath, "utf8"));
  } catch (error) {
    console.error(`Failed to read ${configPath}: ${error.message}`);
    return {};
  }
}

const localConfig = loadLocalConfig();
const platforms = basePlatforms.map((platform) => {
  const override = localConfig[platform.id] || {};
  const ssh = {
    ...defaultSsh,
    ...(override.ssh || override),
  };
  ssh.identityFile = prepareRuntimeKey(resolveHomePath(ssh.identityFile));

  return {
    ...platform,
    ssh,
  };
});
const platformById = new Map(platforms.map((platform) => [platform.id, platform]));

function publicPlatform(platform) {
  return {
    id: platform.id,
    name: platform.name,
    shortName: platform.shortName,
    accent: platform.accent,
    target: `${platform.ssh.user}@${platform.ssh.host}`,
  };
}

const pdPlatformIds = ["nvidia", "iluvatar", "metax", "mthreads"];
const pdModels = ["九格 8B", "Qwen 32B", "Llama 8B", "DeepSeek 8B"];
const pdPlatforms = pdPlatformIds
  .map((id) => platforms.find((platform) => platform.id === id))
  .filter(Boolean)
  .map((platform) => ({
    ...platform,
    maxCards: Number(localConfig[platform.id]?.pd?.maxCards || localConfig[platform.id]?.maxCards || 8),
    monitorCommand:
      localConfig[platform.id]?.pd?.monitorCommand ||
      localConfig[platform.id]?.monitorCommand ||
      "nvidia-smi --query-gpu=index,utilization.gpu,memory.used,memory.total --format=csv,noheader,nounits",
  }));

const pdPlatformById = new Map(pdPlatforms.map((platform) => [platform.id, platform]));
const pdServerDir = process.env.PD_SERVER_DIR || "/mnt/data/sglang-qwen8b";
const pdServerLog = process.env.PD_SERVER_LOG || "/tmp/midterm-pd-sglang.log";
const pdServicePort = Number(process.env.PD_SERVICE_PORT || 30000);
const pdProcessPattern = process.env.PD_SERVICE_PROCESS_PATTERN || "[s]glang.launch_server|[s]glang serve|[s]tart_server.sh";
const defaultPdAssignments = [
  { id: "nvidia", role: "p", cards: 1 },
  { id: "iluvatar", role: "none", cards: 0 },
  { id: "metax", role: "none", cards: 0 },
  { id: "mthreads", role: "d", cards: 1 },
].filter((item) => pdPlatformById.has(item.id));
const pdState = {
  status: "idle",
  model: pdModels[0],
  assignments: pdPlatforms.map((platform) => {
    const fallback = defaultPdAssignments.find((item) => item.id === platform.id);
    return fallback || { id: platform.id, role: "none", cards: 0 };
  }),
  log: "选择模型和 P/D 节点后启动服务。",
  resources: [],
  startedAt: null,
  controlTarget: null,
  controlPlatformId: null,
  remotePid: null,
  serviceStage: "idle",
  serviceStatus: null,
  statusCheckedAt: null,
  chatMessages: [],
};

function publicPdPlatform(platform) {
  return {
    id: platform.id,
    name: platform.name,
    shortName: platform.shortName,
    accent: platform.accent,
    target: `${platform.ssh.user}@${platform.ssh.host}`,
    maxCards: platform.maxCards,
  };
}

function pdRuntimeSnapshot() {
  return {
    status: pdState.status,
    model: pdState.model,
    log: pdState.log,
    startedAt: pdState.startedAt,
    controlTarget: pdState.controlTarget,
    controlPlatformId: pdState.controlPlatformId,
    remotePid: pdState.remotePid,
    serviceStage: pdState.serviceStage,
    serviceStatus: pdState.serviceStatus,
    statusCheckedAt: pdState.statusCheckedAt,
  };
}

function normalizedPdAssignments(input) {
  const incoming = Array.isArray(input) ? input : [];
  return pdPlatforms.map((platform) => {
    const raw = incoming.find((item) => item && item.id === platform.id) || {};
    const role = ["none", "p", "d"].includes(raw.role) ? raw.role : "none";
    const cards = role === "none" ? 0 : Math.max(0, Math.min(platform.maxCards, Number(raw.cards) || 0));
    return {
      id: platform.id,
      role: cards === 0 ? "none" : role,
      cards,
    };
  });
}

function activePdAssignments(assignments = pdState.assignments) {
  return assignments.filter((item) => item.role !== "none" && item.cards > 0);
}

function shQuote(value) {
  return `'${String(value).replace(/'/g, "'\\''")}'`;
}

function sshCommandArgs(ssh, command) {
  const args = [
    "-o",
    "BatchMode=yes",
    "-o",
    "StrictHostKeyChecking=accept-new",
    "-o",
    "ServerAliveInterval=20",
    "-o",
    "ServerAliveCountMax=2",
    "-o",
    "LogLevel=ERROR",
    "-p",
    String(ssh.port || 22),
  ];

  const forwardList = Array.isArray(ssh.remoteForwards)
    ? ssh.remoteForwards
    : ssh.remoteForward
    ? [ssh.remoteForward]
    : [];

  for (const forward of forwardList) {
    if (!forward) continue;
    if (typeof forward === "string") {
      const parts = forward.trim().split(/\s+/);
      if (parts.length === 2) {
        args.push("-R", parts[0] + ":" + parts[1]);
      } else {
        args.push("-R", forward.trim());
      }
    } else if (Array.isArray(forward) && forward.length >= 2) {
      args.push("-R", String(forward[0]) + ":" + String(forward[1]));
    } else if (typeof forward === "object") {
      const listenPort = forward.listenPort || forward.bindPort;
      const host = forward.host;
      const hostPort = forward.hostPort;
      if (listenPort && host && hostPort) {
        args.push("-R", String(listenPort) + ":" + host + ":" + hostPort);
      }
    }
  }

  if (ssh.identityFile && fs.existsSync(ssh.identityFile)) {
    args.push("-i", ssh.identityFile);
  }

  args.push(`${ssh.user}@${ssh.host}`, command);
  return args;
}


function runRemoteCommand(platform, command, timeoutMs = 7000) {
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let settled = false;
    const proc = spawn(sshBin, sshCommandArgs(platform.ssh, command), {
      cwd: rootDir,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      proc.kill();
      resolve({
        code: null,
        stdout,
        stderr: `${stderr}\n远端命令超时。`.trim(),
        timedOut: true,
      });
    }, timeoutMs);

    proc.stdout.on("data", (data) => {
      stdout += stripAnsi(data);
    });
    proc.stderr.on("data", (data) => {
      stderr += stripAnsi(data);
    });
    proc.on("error", (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code: null, stdout, stderr: error.message, timedOut: false });
    });
    proc.on("exit", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, stdout, stderr, timedOut: false });
    });
  });
}

function parseGpuCsv(output, maxCards, assignment, platform) {
  const cards = [];
  const lines = String(output)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  for (const line of lines) {
    const parts = line.split(",").map((part) => part.trim());
    const index = Number(parts[0]);
    const utilization = Number(parts[1]);
    const memoryUsed = Number(parts[2]);
    const memoryTotal = Number(parts[3]);

    if (!Number.isFinite(index)) continue;
    cards.push({
      index,
      used: Number.isFinite(utilization) ? utilization > 8 : false,
      utilization: Number.isFinite(utilization) ? utilization : 0,
      memoryRatio:
        Number.isFinite(memoryUsed) && Number.isFinite(memoryTotal) && memoryTotal > 0
          ? Math.round((memoryUsed / memoryTotal) * 100)
          : 0,
      role: index < assignment.cards ? assignment.role : "none",
    });
  }

  if (cards.length === 0) return null;

  for (let index = cards.length; index < maxCards; index += 1) {
    cards.push({
      index,
      used: false,
      utilization: 0,
      memoryRatio: 0,
      role: index < assignment.cards ? assignment.role : "none",
    });
  }

  return {
    id: platform.id,
    source: platform.id === "nvidia" ? "nvidia-smi" : "资源命令",
    cards: cards.slice(0, maxCards),
  };
}

function syntheticResource(platform, assignment, running) {
  const now = Date.now();
  const roleBoost = assignment.role === "p" ? 10 : assignment.role === "d" ? 20 : 0;

  return {
    id: platform.id,
    source: running ? "演示监控" : "等待启动",
    cards: Array.from({ length: platform.maxCards }, (_, index) => {
      const used = running && assignment.role !== "none" && index < assignment.cards;
      const wave = Math.round(((Math.sin(now / 1200 + index) + 1) / 2) * 18);
      return {
        index,
        used,
        utilization: used ? Math.min(98, 66 + roleBoost + wave) : 0,
        memoryRatio: used ? Math.min(96, 54 + roleBoost + wave) : 0,
        role: used ? assignment.role : "none",
      };
    }),
  };
}

async function pdResources(assignments = pdState.assignments) {
  const running = ["starting", "running"].includes(pdState.status);
  const resources = await Promise.all(
    pdPlatforms.map(async (platform) => {
      const assignment = assignments.find((item) => item.id === platform.id) || {
        id: platform.id,
        role: "none",
        cards: 0,
      };

      if (!running || assignment.role === "none" || assignment.cards === 0) {
        return syntheticResource(platform, assignment, false);
      }

      const result = await runRemoteCommand(platform, platform.monitorCommand, 2200);
      if (result.code === 0) {
        const parsed = parseGpuCsv(result.stdout, platform.maxCards, assignment, platform);
        if (parsed) return parsed;
      }

      return syntheticResource(platform, assignment, true);
    }),
  );

  pdState.resources = resources;
  return resources;
}

function pdStartCommand(model, assignments) {
  const payload = {
    model,
    assignments,
    generatedAt: new Date().toISOString(),
  };
  const exports = `export MIDTERM_MODEL=${shQuote(model)} MIDTERM_PD_ASSIGNMENTS=${shQuote(JSON.stringify(payload))}`;
  return [
    `cd ${shQuote(pdServerDir)}`,
    exports,
    `(nohup bash ./start_server.sh > ${shQuote(pdServerLog)} 2>&1 < /dev/null & echo $!)`,
  ].join(" && ");
}

function firstPid(value) {
  const match = String(value || "").match(/\b\d{2,}\b/);
  return match ? match[0] : null;
}

function pdStageLabel(stage) {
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

function pdServiceSnapshot(overrides = {}) {
  const stage = overrides.stage || pdState.serviceStage || "idle";
  return {
    stage,
    label: overrides.label || pdStageLabel(stage),
    processAlive: false,
    apiReady: false,
    remotePid: pdState.remotePid,
    pids: pdState.remotePid ? [pdState.remotePid] : [],
    port: pdServicePort,
    checkedAt: new Date().toISOString(),
    logTail: "",
    ...overrides,
  };
}

function pdStatusCommand() {
  const knownPid = firstPid(pdState.remotePid) || "";
  const script = [
    `KNOWN_PID=${shQuote(knownPid)}`,
    `PORT=${shQuote(String(pdServicePort))}`,
    `LOG=${shQuote(pdServerLog)}`,
    `PATTERN=${shQuote(pdProcessPattern)}`,
    "user_name=$(id -un 2>/dev/null || whoami)",
    "pids=\"\"",
    "alive=0",
    "if [ -n \"$KNOWN_PID\" ] && kill -0 \"$KNOWN_PID\" 2>/dev/null; then pids=\"$KNOWN_PID\"; fi",
    "extra=$(ps -u \"$user_name\" -ww -o pid=,cmd= 2>/dev/null | grep -E \"$PATTERN\" | grep -v grep | awk '{print $1}' | tr \"\\n\" \" \")",
    "pids=$(printf \"%s %s\" \"$pids\" \"$extra\" | tr \" \" \"\\n\" | sed '/^$/d' | sort -u | tr \"\\n\" \" \")",
    "if [ -n \"$pids\" ]; then alive=1; fi",
    "models=$(curl -sS --max-time 2 \"http://127.0.0.1:$PORT/v1/models\" 2>&1)",
    "curl_code=$?",
    "tail_log=$(tail -n 100 \"$LOG\" 2>/dev/null)",
    "printf \"__PD_STATUS_BEGIN__\\n\"",
    "printf \"alive=%s\\n\" \"$alive\"",
    "printf \"pids=%s\\n\" \"$pids\"",
    "printf \"curl_code=%s\\n\" \"$curl_code\"",
    "printf \"__PD_MODELS_BEGIN__\\n%s\\n__PD_MODELS_END__\\n\" \"$models\"",
    "printf \"__PD_LOG_BEGIN__\\n%s\\n__PD_LOG_END__\\n\" \"$tail_log\"",
  ].join("; ");
  return `sh -lc ${shQuote(script)}`;
}

function pdStopCommand() {
  const knownPid = firstPid(pdState.remotePid) || "";
  const script = [
    `KNOWN_PID=${shQuote(knownPid)}`,
    `PATTERN=${shQuote(pdProcessPattern)}`,
    "user_name=$(id -un 2>/dev/null || whoami)",
    "pids=\"\"",
    "if [ -n \"$KNOWN_PID\" ] && kill -0 \"$KNOWN_PID\" 2>/dev/null; then pids=\"$KNOWN_PID\"; fi",
    "extra=$(ps -u \"$user_name\" -ww -o pid=,cmd= 2>/dev/null | grep -E \"$PATTERN\" | grep -v grep | awk '{print $1}' | tr \"\\n\" \" \")",
    "pids=$(printf \"%s %s\" \"$pids\" \"$extra\" | tr \" \" \"\\n\" | sed '/^$/d' | sort -u | tr \"\\n\" \" \")",
    "if [ -z \"$pids\" ]; then echo \"未发现匹配的 SGLang 进程。\"; exit 0; fi",
    "echo \"准备中止 PID: $pids\"",
    "for pid in $pids; do kill \"$pid\" 2>/dev/null || true; done",
    "sleep 1",
    "for pid in $pids; do if kill -0 \"$pid\" 2>/dev/null; then kill -9 \"$pid\" 2>/dev/null || true; fi; done",
    "echo \"中止命令已发送。\"",
  ].join("; ");
  return `sh -lc ${shQuote(script)}`;
}

function textBetween(textValue, startMarker, endMarker) {
  const textBody = String(textValue || "");
  const start = textBody.indexOf(startMarker);
  const end = textBody.indexOf(endMarker);
  if (start < 0 || end < 0 || end <= start) return "";
  return textBody.slice(start + startMarker.length, end).trim();
}

function inferPdStage(processAlive, apiReady, logTail) {
  if (!processAlive) return pdState.status === "idle" ? "idle" : "stopped";
  if (apiReady || /Application startup complete|Uvicorn running/i.test(logTail)) return "ready";
  if (/load weight|loading.*shard|load.*model|read.*model|initializing|download/i.test(logTail)) {
    return "loading_model";
  }
  if (/capture|warm|graph|profile|max_total_num_tokens|cuda graph/i.test(logTail)) {
    return "warming_up";
  }
  return "starting";
}

function parsePdStatusOutput(output) {
  const meta = {};
  String(output || "")
    .split(/\r?\n/)
    .forEach((line) => {
      const match = line.match(/^([a-z_]+)=(.*)$/);
      if (match) meta[match[1]] = match[2].trim();
    });

  const modelText = textBetween(output, "__PD_MODELS_BEGIN__", "__PD_MODELS_END__");
  const logTail = textBetween(output, "__PD_LOG_BEGIN__", "__PD_LOG_END__");
  const modelData = safeJsonParse(modelText);
  const pids = (meta.pids || "").match(/\b\d+\b/g) || [];
  const processAlive = meta.alive === "1" || pids.length > 0;
  const apiReady = meta.curl_code === "0" && Boolean(modelData?.data || modelData?.object);
  const stage = inferPdStage(processAlive, apiReady, logTail);

  return pdServiceSnapshot({
    stage,
    label: pdStageLabel(stage),
    processAlive,
    apiReady,
    remotePid: pids[0] || null,
    pids,
    modelId: modelData?.data?.[0]?.id || modelData?.model_id || null,
    logTail: logTail.slice(-8000),
  });
}

function rememberPdServiceStatus(service) {
  pdState.serviceStage = service.stage;
  pdState.serviceStatus = service;
  pdState.statusCheckedAt = service.checkedAt;

  if (service.remotePid) {
    pdState.remotePid = service.remotePid;
  }

  if (service.stage === "ready") {
    pdState.status = "running";
  } else if (["starting", "loading_model", "warming_up"].includes(service.stage)) {
    pdState.status = "starting";
  } else if (service.stage === "stopped") {
    pdState.status = "stopped";
    pdState.remotePid = null;
  } else if (service.stage === "idle" && pdState.status !== "error") {
    pdState.status = "idle";
  }

  return service;
}

async function pdServiceStatus() {
  const platform = pdControlPlatform();
  const result = await runRemoteCommand(platform, pdStatusCommand(), 6500);

  if (result.code !== 0) {
    return rememberPdServiceStatus(
      pdServiceSnapshot({
        stage: "error",
        label: "状态检查失败",
        logTail: (result.stderr || result.stdout || `ssh exit ${result.code}`).trim(),
      }),
    );
  }

  return rememberPdServiceStatus(parsePdStatusOutput(result.stdout));
}

function syntheticChatReply(message) {
  const active = activePdAssignments()
    .map((item) => {
      const platform = pdPlatformById.get(item.id);
      return `${platform?.name || item.id} ${item.role.toUpperCase()} ${item.cards}卡`;
    })
    .join("，");
  return `已收到：${message}\n\n当前演示模型为 ${pdState.model}，编排为 ${active || "尚未选择 P/D 节点"}。实际模型 API 接入后，这里会替换为后端大模型的回复。`;
}

function safeJsonParse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function extractChatReply(data) {
  return (
    data?.choices?.[0]?.message?.content ||
    data?.choices?.[0]?.text ||
    data?.message?.content ||
    data?.message ||
    data?.text ||
    data?.response ||
    data?.generated_text ||
    ""
  );
}

function extractStreamDelta(data) {
  return (
    data?.choices?.[0]?.delta?.content ||
    data?.choices?.[0]?.text ||
    data?.delta ||
    data?.text ||
    data?.response ||
    data?.token?.text ||
    ""
  );
}

function pdMaxTokens() {
  const value = Number(process.env.PD_CHAT_MAX_TOKENS || 2048);
  return Number.isFinite(value) && value > 0 ? value : 2048;
}

function normalizeChatMessages(messages, latestMessage) {
  const normalized = Array.isArray(messages)
    ? messages
        .filter((item) => item && ["system", "user", "assistant"].includes(item.role))
        .map((item) => ({
          role: item.role,
          content: String(item.content || ""),
        }))
        .filter((item) => item.content)
    : [];

  if (normalized.length === 0 || normalized.at(-1)?.content !== latestMessage) {
    normalized.push({ role: "user", content: latestMessage });
  }

  return normalized.slice(-12);
}

function messagesToPrompt(messages) {
  return messages
    .map((message) => {
      const role = message.role === "assistant" ? "助手" : message.role === "system" ? "系统" : "用户";
      return `${role}：${message.content}`;
    })
    .join("\n\n")
    .concat("\n\n助手：");
}

async function callLocalChatEndpoint(endpoint, payload) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(process.env.PD_CHAT_API_KEY ? { Authorization: `Bearer ${process.env.PD_CHAT_API_KEY}` } : {}),
    },
    body: JSON.stringify(payload),
  });

  const textBody = await response.text();
  const data = safeJsonParse(textBody);

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${textBody.slice(0, 600)}`);
  }

  const reply = extractChatReply(data) || textBody;
  if (!reply) {
    throw new Error("后端响应为空。");
  }

  return reply;
}

function pdControlPlatform() {
  if (pdState.controlPlatformId && pdPlatformById.has(pdState.controlPlatformId)) {
    return pdPlatformById.get(pdState.controlPlatformId);
  }

  const active = activePdAssignments();
  const controlAssignment = active[0];
  return pdPlatformById.get(controlAssignment?.id) || pdPlatforms[0];
}

async function remoteCurlJson(platform, method, url, payload, timeoutMs) {
  const args = ["curl", "-sS", "--max-time", String(Math.ceil(timeoutMs / 1000))];

  if (method === "POST") {
    args.push("-X", "POST", "-H", "Content-Type: application/json", "-d", JSON.stringify(payload));
  }

  args.push(url);

  const command = args.map(shQuote).join(" ");
  const result = await runRemoteCommand(platform, command, timeoutMs + 2000);

  if (result.code !== 0) {
    throw new Error((result.stderr || result.stdout || `curl exit ${result.code}`).trim());
  }

  const data = safeJsonParse(result.stdout);
  if (!data) {
    throw new Error(`非 JSON 响应：${result.stdout.slice(0, 600)}`);
  }

  return data;
}

function remoteCurlStream(platform, method, url, payload, timeoutMs, onDelta) {
  return new Promise((resolve, reject) => {
    const args = ["curl", "-N", "-sS", "--max-time", String(Math.ceil(timeoutMs / 1000))];

    if (method === "POST") {
      args.push("-X", "POST", "-H", "Content-Type: application/json", "-d", JSON.stringify(payload));
    }

    args.push(url);

    const command = args.map(shQuote).join(" ");
    const proc = spawn(sshBin, sshCommandArgs(platform.ssh, command), {
      cwd: rootDir,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let buffer = "";
    let rawOutput = "";
    let stderr = "";
    let fullText = "";
    let settled = false;

    function handleLine(rawLine) {
      const line = rawLine.trimEnd();
      if (!line) return;

      if (line.startsWith("data:")) {
        const dataText = line.slice(5).trim();
        if (!dataText || dataText === "[DONE]") return;
        const data = safeJsonParse(dataText);
        const delta = extractStreamDelta(data);
        if (delta) {
          fullText += delta;
          onDelta(delta);
        }
        return;
      }

      const data = safeJsonParse(line);
      const delta = extractStreamDelta(data);
      if (delta) {
        fullText += delta;
        onDelta(delta);
      }
    }

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      proc.kill();
      reject(new Error(`${stderr}\n远端流式请求超时。`.trim()));
    }, timeoutMs + 5000);

    proc.stdout.on("data", (chunk) => {
      const textChunk = stripAnsi(chunk);
      rawOutput += textChunk;
      buffer += textChunk;
      const lines = buffer.split(/\n/);
      buffer = lines.pop() || "";
      lines.forEach(handleLine);
    });

    proc.stderr.on("data", (chunk) => {
      stderr += stripAnsi(chunk);
    });

    proc.on("error", (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    });

    proc.on("exit", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);

      if (buffer.trim()) {
        handleLine(buffer);
      }

      if (code !== 0) {
        reject(new Error((stderr || rawOutput || `curl exit ${code}`).trim()));
        return;
      }

      if (!fullText) {
        const data = safeJsonParse(rawOutput);
        fullText = extractChatReply(data) || rawOutput.trim();
        if (fullText) onDelta(fullText);
      }

      resolve(fullText);
    });
  });
}

async function discoverRemoteOpenAiModel(platform, port) {
  const url = `http://127.0.0.1:${port}/v1/models`;
  const data = await remoteCurlJson(platform, "GET", url, null, 3500);
  return data?.data?.[0]?.id || process.env.PD_CHAT_MODEL || pdState.model || "default";
}

async function callRemoteSglangChat(message, messages) {
  if (pdState.status !== "running") {
    return "推理服务还没有处于运行状态，请先点击“启动推理服务”。";
  }

  const platform = pdControlPlatform();
  const ports = (process.env.PD_CHAT_PORTS || "30000,8000,8080,21002")
    .split(",")
    .map((item) => Number(item.trim()))
    .filter((item) => Number.isFinite(item) && item > 0);
  const errors = [];
  const normalizedMessages = normalizeChatMessages(messages, message);

  for (const port of ports) {
    try {
      let modelId = process.env.PD_CHAT_MODEL || "default";
      try {
        modelId = await discoverRemoteOpenAiModel(platform, port);
      } catch (error) {
        errors.push(`:${port} /v1/models ${error.message}`);
      }
      const data = await remoteCurlJson(
        platform,
        "POST",
        `http://127.0.0.1:${port}/v1/chat/completions`,
        {
          model: modelId,
          messages: normalizedMessages,
          temperature: 0.2,
          max_tokens: pdMaxTokens(),
          stream: false,
        },
        90000,
      );
      const reply = extractChatReply(data);
      if (reply) return reply;
      errors.push(`:${port} 返回 JSON，但没有可识别的文本字段`);
    } catch (error) {
      errors.push(`:${port} /v1/chat/completions ${error.message}`);
    }

    try {
      const data = await remoteCurlJson(
        platform,
        "POST",
        `http://127.0.0.1:${port}/generate`,
        {
          text: messagesToPrompt(normalizedMessages),
          sampling_params: {
            temperature: 0.2,
            max_new_tokens: pdMaxTokens(),
          },
        },
        90000,
      );
      const reply = extractChatReply(data);
      if (reply) return reply;
      errors.push(`:${port} /generate 返回 JSON，但没有可识别的文本字段`);
    } catch (error) {
      errors.push(`:${port} /generate ${error.message}`);
    }
  }

  throw new Error(`未能连通远端 SGLang OpenAI 接口。已尝试 ${errors.join("；")}`);
}

async function callRemoteSglangChatStream(message, messages, onDelta) {
  if (pdState.status !== "running") {
    const reply = "推理服务还没有处于运行状态，请先点击“启动推理服务”。";
    onDelta(reply);
    return reply;
  }

  const platform = pdControlPlatform();
  const ports = (process.env.PD_CHAT_PORTS || "30000,8000,8080,21002")
    .split(",")
    .map((item) => Number(item.trim()))
    .filter((item) => Number.isFinite(item) && item > 0);
  const errors = [];
  const normalizedMessages = normalizeChatMessages(messages, message);

  for (const port of ports) {
    try {
      let modelId = process.env.PD_CHAT_MODEL || "default";
      try {
        modelId = await discoverRemoteOpenAiModel(platform, port);
      } catch (error) {
        errors.push(`:${port} /v1/models ${error.message}`);
      }

      const reply = await remoteCurlStream(
        platform,
        "POST",
        `http://127.0.0.1:${port}/v1/chat/completions`,
        {
          model: modelId,
          messages: normalizedMessages,
          temperature: 0.2,
          max_tokens: pdMaxTokens(),
          stream: true,
        },
        180000,
        onDelta,
      );

      if (reply) return reply;
      errors.push(`:${port} /v1/chat/completions 流式响应为空`);
    } catch (error) {
      errors.push(`:${port} /v1/chat/completions ${error.message}`);
    }

    try {
      const reply = await remoteCurlStream(
        platform,
        "POST",
        `http://127.0.0.1:${port}/generate`,
        {
          text: messagesToPrompt(normalizedMessages),
          sampling_params: {
            temperature: 0.2,
            max_new_tokens: pdMaxTokens(),
          },
          stream: true,
        },
        180000,
        onDelta,
      );

      if (reply) return reply;
      errors.push(`:${port} /generate 流式响应为空`);
    } catch (error) {
      errors.push(`:${port} /generate ${error.message}`);
    }
  }

  throw new Error(`未能连通远端 SGLang 流式接口。已尝试 ${errors.join("；")}`);
}

function stripAnsi(value) {
  return String(value)
    .replace(/\u001b\][^\u0007]*(?:\u0007|\u001b\\)/g, "")
    .replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n");
}

function sshArgs(ssh) {
  const args = [
    "-tt",
    "-o",
    "StrictHostKeyChecking=accept-new",
    "-o",
    "ServerAliveInterval=20",
    "-o",
    "ServerAliveCountMax=3",
    "-o",
    "LogLevel=ERROR",
    "-p",
    String(ssh.port || 22),
  ];

  const forwardList = Array.isArray(ssh.remoteForwards)
    ? ssh.remoteForwards
    : ssh.remoteForward
    ? [ssh.remoteForward]
    : [];

  for (const forward of forwardList) {
    if (!forward) continue;
    if (typeof forward === "string") {
      const parts = forward.trim().split(/\s+/);
      if (parts.length === 2) {
        args.push("-R", parts[0] + ":" + parts[1]);
      } else {
        args.push("-R", forward.trim());
      }
    } else if (Array.isArray(forward) && forward.length >= 2) {
      args.push("-R", String(forward[0]) + ":" + String(forward[1]));
    } else if (typeof forward === "object") {
      const listenPort = forward.listenPort || forward.bindPort;
      const host = forward.host;
      const hostPort = forward.hostPort;
      if (listenPort && host && hostPort) {
        args.push("-R", String(listenPort) + ":" + host + ":" + hostPort);
      }
    }
  }

  if (ssh.identityFile && fs.existsSync(ssh.identityFile)) {
    args.push("-i", ssh.identityFile);
  }

  args.push(`${ssh.user}@${ssh.host}`);
  return args;
}


function broadcast(event, payload) {
  const message = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of clients) {
    client.write(message);
  }
}

class TerminalSession {
  constructor(platform) {
    this.platform = platform;
    this.status = "connecting";
    this.log = "";
    this.updatedAt = Date.now();
    this.proc = null;
    this.start();
  }

  snapshot() {
    return {
      id: this.platform.id,
      status: this.status,
      log: this.log,
      updatedAt: this.updatedAt,
    };
  }

  emit() {
    broadcast("terminal", this.snapshot());
  }

  append(message) {
    const text = stripAnsi(message);
    if (!text) return;

    if (this.status === "connecting") {
      this.status = "connected";
    }

    this.log += text;
    if (this.log.length > 80000) {
      this.log = this.log.slice(-80000);
    }
    this.updatedAt = Date.now();
    this.emit();
  }

  start() {
    const target = `${this.platform.ssh.user}@${this.platform.ssh.host}`;
    const keyPath = this.platform.ssh.identityFile;

    this.log = `$ ssh ${target}\n`;
    if (!keyPath || !fs.existsSync(keyPath)) {
      this.log += "未找到本地演示密钥，将尝试使用系统 SSH 配置或 ssh-agent。\n";
    }
    this.emit();

    this.proc = spawn(sshBin, sshArgs(this.platform.ssh), {
      cwd: rootDir,
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
    });

    this.proc.stdout.on("data", (data) => this.append(data));
    this.proc.stderr.on("data", (data) => this.append(data));

    this.proc.on("error", (error) => {
      this.status = "error";
      this.append(`\n本地 SSH 进程启动失败：${error.message}\n`);
      this.emit();
    });

    this.proc.on("exit", (code, signal) => {
      this.status = code === 0 ? "closed" : "error";
      this.proc = null;
      this.append(`\nSSH 会话已结束，code=${code ?? "null"} signal=${signal ?? "null"}\n`);
      this.emit();
    });
  }

  send(command) {
    if (!this.proc || !this.proc.stdin.writable) {
      this.status = "error";
      this.append("\n当前 SSH 会话不可写，请重连后再执行命令。\n");
      return false;
    }

    this.log += `\n$ ${command}\n`;
    this.proc.stdin.write(`${command}\n`);
    this.updatedAt = Date.now();
    this.emit();
    return true;
  }

  clear() {
    this.log = "";
    this.updatedAt = Date.now();
    this.emit();
  }

  reconnect() {
    if (this.proc) {
      this.proc.kill();
    }
    this.status = "connecting";
    this.log = "";
    this.updatedAt = Date.now();
    this.start();
  }

  close() {
    if (this.proc) {
      this.proc.kill();
      this.proc = null;
    }
    this.status = "closed";
    this.log += "\nShell 窗口已关闭。\n";
    this.updatedAt = Date.now();
    this.emit();
  }
}

function sessionFor(id) {
  const platform = platformById.get(id);
  if (!platform) return null;

  if (!terminals.has(id)) {
    terminals.set(id, new TerminalSession(platform));
  }

  return terminals.get(id);
}

function snapshots() {
  return Array.from(terminals.values()).map((session) => session.snapshot());
}

function json(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

function text(res, statusCode, body) {
  res.writeHead(statusCode, {
    "Content-Type": "text/plain; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

function sse(res, event, payload) {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

function streamTextAsDeltas(res, textValue) {
  const textValueString = String(textValue || "");
  const segmenter =
    typeof Intl !== "undefined" && Intl.Segmenter
      ? new Intl.Segmenter("zh-CN", { granularity: "grapheme" })
      : null;
  const units = segmenter
    ? Array.from(segmenter.segment(textValueString), (item) => item.segment)
    : Array.from(textValueString);
  let chunk = "";

  for (const unit of units) {
    chunk += unit;
    if (chunk.length >= 8 || /[。！？\n]/.test(unit)) {
      sse(res, "delta", { delta: chunk });
      chunk = "";
    }
  }

  if (chunk) {
    sse(res, "delta", { delta: chunk });
  }
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1024 * 1024) {
        reject(new Error("请求体过大"));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!body) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(body));
      } catch (error) {
        reject(error);
      }
    });
    req.on("error", reject);
  });
}

function normalizedTargets(input) {
  const ids = Array.isArray(input) ? input : [];
  return ids.filter((id) => platformById.has(id));
}

async function handleApi(req, res, url) {
  if (req.method === "GET" && url.pathname === "/api/platforms") {
    json(res, 200, {
      platforms: platforms.map(publicPlatform),
      sessions: snapshots(),
    });
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/pd/config") {
    json(res, 200, {
      platforms: pdPlatforms.map(publicPdPlatform),
      models: pdModels,
      assignments: pdState.assignments,
      runtime: pdRuntimeSnapshot(),
      resources: pdState.resources,
      service: pdState.serviceStatus || pdServiceSnapshot(),
    });
    return true;
  }

  if (req.method === "POST" && url.pathname === "/api/pd/resources") {
    const body = await readJson(req);
    pdState.assignments = normalizedPdAssignments(body.assignments);
    const resources = await pdResources(pdState.assignments);
    json(res, 200, {
      resources,
      assignments: pdState.assignments,
      runtime: pdRuntimeSnapshot(),
    });
    return true;
  }

  if (req.method === "POST" && url.pathname === "/api/pd/start") {
    const body = await readJson(req);
    const model = pdModels.includes(body.model) ? body.model : pdModels[0];
    const assignments = normalizedPdAssignments(body.assignments);
    const active = activePdAssignments(assignments);

    if (active.length === 0) {
      text(res, 400, "请至少选择一个 P 节点或 D 节点。");
      return true;
    }

    pdState.status = "starting";
    pdState.model = model;
    pdState.assignments = assignments;
    pdState.startedAt = new Date().toISOString();
    pdState.remotePid = null;
    pdState.serviceStage = "starting";
    pdState.serviceStatus = pdServiceSnapshot({
      stage: "starting",
      label: "正在发送启动命令",
      checkedAt: pdState.startedAt,
    });

    const controlAssignment = active[0];
    const controlPlatform = pdPlatformById.get(controlAssignment.id) || pdPlatforms[0];
    pdState.controlPlatformId = controlPlatform.id;
    pdState.controlTarget = `${controlPlatform.ssh.user}@${controlPlatform.ssh.host}`;
    pdState.log = [
      `模型：${model}`,
      `控制节点：${controlPlatform.name} (${pdState.controlTarget})`,
      `启动目录：${pdServerDir}`,
      `启动脚本：start_server.sh`,
      "正在发送远端启动命令...",
    ].join("\n");

    const result = await runRemoteCommand(controlPlatform, pdStartCommand(model, assignments), 9000);

    if (result.code === 0) {
      const remotePid = firstPid(result.stdout);
      pdState.status = "starting";
      pdState.remotePid = remotePid;
      pdState.serviceStage = "starting";
      pdState.serviceStatus = pdServiceSnapshot({
        stage: "starting",
        label: "启动命令已提交",
        processAlive: Boolean(remotePid),
        remotePid,
        pids: remotePid ? [remotePid] : [],
      });
      pdState.log = [
        pdState.log,
        "",
        `远端启动命令已提交。`,
        remotePid ? `远端 PID：${remotePid}` : "",
        `PID/输出：${result.stdout.trim() || "无输出"}`,
      ]
        .filter(Boolean)
        .join("\n");
    } else {
      pdState.status = process.env.DEMO_ALLOW_PD_SIMULATION === "false" ? "error" : "running";
      pdState.serviceStage = "error";
      pdState.serviceStatus = pdServiceSnapshot({
        stage: "error",
        label: "启动命令失败",
        logTail: (result.stderr || result.stdout || `ssh exit ${result.code}`).trim(),
      });
      pdState.log = [
        pdState.log,
        "",
        "远端启动命令暂未成功返回，当前进入演示模拟态。",
        "稍后替换服务器信息和启动命令后，该接口会直接驱动真实推理服务。",
        result.stderr ? `错误信息：${result.stderr.trim()}` : "",
      ]
        .filter(Boolean)
        .join("\n");
    }

    const resources = await pdResources(pdState.assignments);
    json(res, 200, {
      runtime: pdRuntimeSnapshot(),
      resources,
      assignments: pdState.assignments,
      service: pdState.serviceStatus,
    });
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/pd/status") {
    const service = await pdServiceStatus();
    json(res, 200, {
      runtime: pdRuntimeSnapshot(),
      service,
    });
    return true;
  }

  if (req.method === "POST" && url.pathname === "/api/pd/stop") {
    const stoppedAt = new Date().toISOString();
    pdState.status = "stopping";
    pdState.serviceStage = "stopping";
    pdState.serviceStatus = pdServiceSnapshot({
      stage: "stopping",
      label: "正在中止远端服务",
      processAlive: Boolean(pdState.remotePid),
      checkedAt: stoppedAt,
    });
    pdState.log = [pdState.log, "", "正在发送远端中止命令..."].filter(Boolean).join("\n");

    const controlPlatform = pdControlPlatform();
    const result = await runRemoteCommand(controlPlatform, pdStopCommand(), 10000);
    const stopOutput = [result.stdout.trim(), result.stderr.trim()].filter(Boolean).join("\n");

    pdState.status = result.code === 0 ? "stopped" : "error";
    pdState.serviceStage = result.code === 0 ? "stopped" : "error";
    pdState.remotePid = null;
    pdState.log = [
      pdState.log,
      "",
      result.code === 0 ? "远端中止命令已提交。" : "远端中止命令返回异常。",
      stopOutput || "无输出",
    ].join("\n");

    let service = pdServiceSnapshot({
      stage: pdState.serviceStage,
      label: pdStageLabel(pdState.serviceStage),
      logTail: stopOutput,
    });
    if (result.code === 0) {
      service = await pdServiceStatus();
    } else {
      rememberPdServiceStatus(service);
    }

    const resources = await pdResources(pdState.assignments);
    json(res, 200, {
      runtime: pdRuntimeSnapshot(),
      resources,
      assignments: pdState.assignments,
      service,
    });
    return true;
  }

  if (req.method === "POST" && url.pathname === "/api/pd/chat/stream") {
    const body = await readJson(req);
    const message = String(body.message || "").trim();

    if (!message) {
      text(res, 400, "消息不能为空");
      return true;
    }

    pdState.chatMessages.push({ role: "user", content: message });

    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });

    let reply = "";
    const endpoint = process.env.PD_CHAT_ENDPOINT;
    const messages = normalizeChatMessages(body.messages || pdState.chatMessages, message);

    try {
      if (endpoint) {
        reply = await callLocalChatEndpoint(endpoint, {
          model: process.env.PD_CHAT_MODEL || body.model || pdState.model,
          messages,
          temperature: 0.2,
          max_tokens: pdMaxTokens(),
          stream: false,
        });
        streamTextAsDeltas(res, reply);
      } else {
        reply = await callRemoteSglangChatStream(message, messages, (delta) => {
          sse(res, "delta", { delta });
        });
      }
    } catch (error) {
      reply =
        pdState.status === "running"
          ? `模型接口尚未连通：${error.message}`
          : syntheticChatReply(message);
      streamTextAsDeltas(res, reply);
    }

    pdState.chatMessages.push({ role: "assistant", content: reply });
    sse(res, "done", {
      reply,
      runtime: pdRuntimeSnapshot(),
    });
    res.end();
    return true;
  }

  if (req.method === "POST" && url.pathname === "/api/pd/chat") {
    const body = await readJson(req);
    const message = String(body.message || "").trim();

    if (!message) {
      text(res, 400, "消息不能为空");
      return true;
    }

    pdState.chatMessages.push({ role: "user", content: message });

    let reply = "";
    const endpoint = process.env.PD_CHAT_ENDPOINT;
    const messages = normalizeChatMessages(body.messages || pdState.chatMessages, message);

    if (endpoint) {
      try {
        reply = await callLocalChatEndpoint(endpoint, {
          model: process.env.PD_CHAT_MODEL || body.model || pdState.model,
          messages,
          temperature: 0.2,
          max_tokens: pdMaxTokens(),
          stream: false,
        });
      } catch (error) {
        reply = `模型 API 调用失败：${error.message}`;
      }
    } else {
      try {
        reply = await callRemoteSglangChat(message, messages);
      } catch (error) {
        reply =
          pdState.status === "running"
            ? `模型接口尚未连通：${error.message}`
            : syntheticChatReply(message);
      }
    }

    pdState.chatMessages.push({ role: "assistant", content: reply });
    json(res, 200, {
      reply,
      runtime: pdRuntimeSnapshot(),
    });
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/events") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    });
    res.write(`event: snapshot\ndata: ${JSON.stringify({ sessions: snapshots() })}\n\n`);
    clients.add(res);
    req.on("close", () => clients.delete(res));
    return true;
  }

  if (req.method === "POST" && url.pathname === "/api/connect") {
    const body = await readJson(req);
    const sessions = normalizedTargets(body.targets).map((id) => sessionFor(id).snapshot());
    json(res, 200, { sessions });
    return true;
  }

  if (req.method === "POST" && url.pathname === "/api/reconnect") {
    const body = await readJson(req);
    const sessions = normalizedTargets(body.targets).map((id) => {
      const session = sessionFor(id);
      session.reconnect();
      return session.snapshot();
    });
    json(res, 200, { sessions });
    return true;
  }

  if (req.method === "POST" && url.pathname === "/api/clear") {
    const body = await readJson(req);
    const sessions = normalizedTargets(body.targets).map((id) => {
      const session = sessionFor(id);
      session.clear();
      return session.snapshot();
    });
    json(res, 200, { sessions });
    return true;
  }

  if (req.method === "POST" && url.pathname === "/api/close") {
    const body = await readJson(req);
    const sessions = normalizedTargets(body.targets).map((id) => {
      const session = terminals.get(id);
      if (!session) {
        return {
          id,
          status: "closed",
          log: "",
          updatedAt: Date.now(),
        };
      }
      session.close();
      const snapshot = session.snapshot();
      terminals.delete(id);
      return snapshot;
    });
    json(res, 200, { sessions });
    return true;
  }

  if (req.method === "POST" && url.pathname === "/api/command") {
    const body = await readJson(req);
    const command = String(body.command || "").trim();
    const targets = normalizedTargets(body.targets);

    if (!command) {
      text(res, 400, "命令不能为空");
      return true;
    }

    const sessions = targets.map((id) => {
      const session = sessionFor(id);
      session.send(command);
      return session.snapshot();
    });

    json(res, 200, { sessions });
    return true;
  }

  return false;
}

function serveStatic(req, res, url) {
  const requestPath = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
  const filePath = path.normalize(path.join(rootDir, requestPath));

  if (!filePath.startsWith(rootDir)) {
    text(res, 403, "Forbidden");
    return;
  }

  fs.stat(filePath, (error, stat) => {
    if (error || !stat.isFile()) {
      text(res, 404, "Not found");
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      "Content-Type": mimeTypes.get(ext) || "application/octet-stream",
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

  try {
    if (await handleApi(req, res, url)) return;
    serveStatic(req, res, url);
  } catch (error) {
    text(res, 500, error.message);
  }
});

server.listen(port, host, () => {
  console.log(`Midterm demo server: http://${host}:${port}/`);
  console.log(`Platform demo: http://${host}:${port}/platform.html`);
  console.log(`SSH binary: ${sshBin}`);
  console.log(`SSH key: ${defaultIdentityFile}`);
});
