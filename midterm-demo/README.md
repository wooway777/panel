# Midterm Demo 展示平台配置清单

这个目录是验收展示平台的独立应用代码。当前应用包含首页、统一代码多平台运行展示页、异构 PD 分离推理展示页，以及本地 Node.js 后端代理。

## 启动方式

在 Windows PowerShell 中进入本目录后运行：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\start-demo.ps1
```

默认访问地址：

```text
http://127.0.0.1:8787
```

## 运行环境

| 项目 | 当前要求 | 说明 |
| --- | --- | --- |
| Node.js | 必需 | `start-demo.ps1` 会优先使用 PATH 中的 `node`，否则尝试使用 Codex bundled Node。 |
| Git Bash / OpenSSH | 建议安装 | Windows 下用于 `ssh`、`chmod` 等命令。 |
| 远端服务器 SSH | 必需 | shell 展示、PD 服务启动、状态检查、模型对话都会通过 SSH 到远端执行。 |
| 浏览器 | 必需 | 推荐使用 Chrome 或 Edge 访问本地页面。 |

## 页面清单

| 页面 | 文件 | 功能 |
| --- | --- | --- |
| 首页 | `index.html` | 项目展示入口。 |
| 全平台运行展示 | `platform.html` / `platform.js` | 选择加速卡平台，创建对应 SSH shell 窗口，并向多个窗口同步 shell 命令。 |
| 异构 PD 分离推理 | `pd.html` / `pd.js` | 配置 P/D 节点、卡数、模型，启动或中止远端推理服务，查看资源监控和模型对话。 |
| 本地后端 | `server.js` | 静态资源服务、SSH 代理、PD 启停、状态检查、聊天接口代理。 |

## 默认平台

| 平台 ID | 展示名称 | 当前用途 |
| --- | --- | --- |
| `nvidia` | 英伟达 | 全平台 shell 展示；PD 展示 P/D 节点。 |
| `iluvatar` | 天数智芯 | 全平台 shell 展示；PD 展示 P/D 节点。 |
| `metax` | 沐曦 | 全平台 shell 展示；PD 展示 P/D 节点。 |
| `mthreads` | 摩尔线程 | 全平台 shell 展示；PD 展示 P/D 节点。 |
| `cambricon` | 寒武纪 | 全平台 shell 展示。 |

当前 PD 页面默认编排：

| 平台 | 默认角色 | 默认卡数 |
| --- | --- | --- |
| 英伟达 | P 节点 | 1 |
| 天数智芯 | 不参与 | 0 |
| 沐曦 | 不参与 | 0 |
| 摩尔线程 | D 节点 | 1 |

## SSH 配置

默认 SSH 目标在 `server.js` 中配置，也可以通过环境变量覆盖。

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `DEMO_SSH_HOST` | `8.130.141.118` | 远端服务器地址。 |
| `DEMO_SSH_USER` | `haojie` | SSH 用户名。 |
| `DEMO_SSH_PORT` | `22` | SSH 端口。 |
| `DEMO_SSH_KEY_PATH` | `.secrets/demo_ssh_key` | 私钥路径。不要提交到 GitHub。 |
| `DEMO_SSH_BIN` | 自动检测 | 可指定 `ssh.exe` 路径，例如 Git Bash 的 SSH。 |

### 平台独立 SSH 配置

后续如果每个平台需要连接不同服务器，可以在项目根目录新增 `platforms.local.json`。该文件建议只在本地保存，不提交仓库。

示例：

```json
{
  "nvidia": {
    "ssh": {
      "host": "8.130.141.118",
      "user": "haojie",
      "port": 22,
      "identityFile": ".secrets/nvidia_key"
    },
    "maxCards": 8,
    "monitorCommand": "nvidia-smi --query-gpu=index,utilization.gpu,memory.used,memory.total --format=csv,noheader,nounits"
  },
  "iluvatar": {
    "ssh": {
      "host": "替换为天数服务器",
      "user": "替换为用户名",
      "port": 22,
      "identityFile": ".secrets/iluvatar_key"
    },
    "pd": {
      "maxCards": 8,
      "monitorCommand": "替换为天数资源监控命令"
    }
  },
  "metax": {
    "ssh": {
      "host": "替换为沐曦服务器",
      "user": "替换为用户名",
      "port": 22,
      "identityFile": ".secrets/metax_key"
    },
    "pd": {
      "maxCards": 8,
      "monitorCommand": "替换为沐曦资源监控命令"
    }
  },
  "mthreads": {
    "ssh": {
      "host": "替换为摩尔线程服务器",
      "user": "替换为用户名",
      "port": 22,
      "identityFile": ".secrets/mthreads_key"
    },
    "pd": {
      "maxCards": 8,
      "monitorCommand": "替换为摩尔线程资源监控命令"
    }
  }
}
```

## PD 推理服务配置

PD 页面目前使用远端目录中的 SGLang 服务脚本模拟后端推理服务。

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `PD_SERVER_DIR` | `/mnt/data/sglang-qwen8b` | 远端启动目录。 |
| `PD_SERVER_LOG` | `/tmp/midterm-pd-sglang.log` | 远端服务日志路径。状态栏会读取该日志尾部。 |
| `PD_SERVICE_PORT` | `30000` | SGLang OpenAI 接口端口。 |
| `PD_SERVICE_PROCESS_PATTERN` | `[s]glang.launch_server\|[s]glang serve\|[s]tart_server.sh` | 状态检查和中止服务时匹配的远端进程。 |
| `PD_CHAT_PORTS` | `30000,8000,8080,21002` | 聊天接口会按顺序尝试这些端口。 |
| `PD_CHAT_MODEL` | 自动从 `/v1/models` 获取 | 可强制指定 OpenAI 兼容接口中的模型名。 |
| `PD_CHAT_MAX_TOKENS` | `2048` | 单次回复最大 token 数。 |
| `PD_CHAT_ENDPOINT` | 空 | 如果设置，则改用本地或外部 HTTP 模型接口。 |
| `PD_CHAT_API_KEY` | 空 | 调用 `PD_CHAT_ENDPOINT` 时使用的 Bearer Token。 |
| `DEMO_ALLOW_PD_SIMULATION` | 非 `false` | 启动失败时是否允许进入演示模拟态。 |

启动服务时，后端会在远端执行：

```bash
cd /mnt/data/sglang-qwen8b
nohup bash ./start_server.sh > /tmp/midterm-pd-sglang.log 2>&1 < /dev/null &
```

中止服务时，后端会优先停止当前启动记录的 PID；如果 PID 丢失，会根据 `PD_SERVICE_PROCESS_PATTERN` 查找匹配进程并停止。

## PD 状态栏含义

| 状态 | 含义 |
| --- | --- |
| 未启动 | 本地还没有提交启动命令。 |
| 进程启动中 | 已发现远端进程，但模型 API 尚未可用。 |
| 正在读取模型 | 日志中出现模型加载、权重读取、分片加载等关键字。 |
| 正在预热 | 日志中出现 warmup、capture、graph、profile 等关键字。 |
| 服务已就绪 | `/v1/models` 可访问，或日志中出现 `Application startup complete` / `Uvicorn running`。 |
| 正在中止 | 已向远端提交中止命令。 |
| 未运行 | 未发现匹配进程。 |
| 状态检查失败 | SSH、curl 或远端命令异常。 |

## 模型选项

当前前端模型下拉框包含：

| 模型名称 | 当前用途 |
| --- | --- |
| 九格 8B | 默认展示模型。 |
| Qwen 32B | 展示选项，后续可绑定实际启动参数。 |
| Llama 8B | 展示选项，后续可绑定实际启动参数。 |
| DeepSeek 8B | 展示选项，后续可绑定实际启动参数。 |

目前启动脚本统一调用远端 `start_server.sh`。如果后续不同模型需要不同启动命令，可以在 `server.js` 的 `pdStartCommand()` 中按模型名称分支，或把模型到命令的映射抽到配置文件中。

## 本地 API 清单

| 接口 | 方法 | 用途 |
| --- | --- | --- |
| `/api/platforms` | GET | 获取全平台 shell 展示页的平台配置和会话状态。 |
| `/api/terminal/open` | POST | 打开某个平台的 SSH 会话。 |
| `/api/terminal/command` | POST | 向选中的 shell 会话发送命令。 |
| `/api/terminal/close` | POST | 关闭某个平台的 shell 会话。 |
| `/api/pd/config` | GET | 获取 PD 页面平台、模型、默认编排和运行状态。 |
| `/api/pd/resources` | POST | 刷新各平台加速卡资源占用。 |
| `/api/pd/start` | POST | 启动远端推理服务。 |
| `/api/pd/status` | GET | 查询远端推理服务状态。 |
| `/api/pd/stop` | POST | 中止远端推理服务。 |
| `/api/pd/chat/stream` | POST | 流式模型对话接口。 |
| `/api/pd/chat` | POST | 非流式模型对话接口。 |

## 发布到 GitHub 前检查

不要提交以下内容：

```gitignore
.secrets/
platforms.local.json
node_modules/
*.log
__pycache__/
*.pyc
```

尤其注意：

| 文件或目录 | 原因 |
| --- | --- |
| `.secrets/` | 包含 SSH 私钥。 |
| `platforms.local.json` | 可能包含服务器地址、用户名、私钥路径和内部命令。 |
| 远端日志文件 | 可能包含模型路径、服务参数或错误信息。 |

建议发布前执行：

```powershell
Get-ChildItem -Force
Get-ChildItem -Recurse -File -Force |
  Where-Object { $_.FullName -notmatch "\\.git\\|\\node_modules\\|README\\.md$" } |
  Select-String -Pattern "PRIVATE KEY","PD_CHAT_API_KEY","Bearer "
```

确认没有私钥、Token 或内部账号密码后再提交。

## 常见替换点

| 需求 | 修改位置 |
| --- | --- |
| 修改默认服务器 | 环境变量 `DEMO_SSH_HOST` / `DEMO_SSH_USER`，或 `platforms.local.json`。 |
| 为不同平台配置不同服务器 | 新增 `platforms.local.json`。 |
| 修改 PD 服务目录 | 环境变量 `PD_SERVER_DIR`。 |
| 修改服务日志路径 | 环境变量 `PD_SERVER_LOG`。 |
| 修改状态检查端口 | 环境变量 `PD_SERVICE_PORT`。 |
| 修改聊天端口候选 | 环境变量 `PD_CHAT_PORTS`。 |
| 改成外部模型 API | 设置 `PD_CHAT_ENDPOINT`、`PD_CHAT_MODEL`、`PD_CHAT_API_KEY`。 |
| 修改资源监控命令 | `platforms.local.json` 中的 `monitorCommand` 或 `pd.monitorCommand`。 |
