# sillytavern-ggtoken

一键把 [SillyTavern](https://github.com/SillyTavern/SillyTavern) 接到 [GGtoken](https://ggtoken.net)（或任意 OpenAI 兼容端点）的配置脚本。

不用手动翻 `settings.json` 和 `secrets.json`，一条命令搞定，自动备份、自动校验、不会带 BOM。

## 用法

需要本机装有 Node.js（装 SillyTavern 本来就需要它）。

```bash
# 自动查找 SillyTavern 目录；不给 --key 会交互式提示输入
node setup.mjs --key sk-你的key

# 手动指定 SillyTavern 目录
node setup.mjs --st "D:\SillyTavern\app" --key sk-你的key

# 换任意 OpenAI 兼容端点
node setup.mjs --key sk-你的key --base-url https://api.openai.com/v1 --model gpt-4o
```

Windows 下如果在 PowerShell 里，把 `node setup.mjs ...` 照抄即可。

参数：

| 参数 | 默认 | 说明 |
|---|---|---|
| `--key` | 交互输入 | API Key |
| `--base-url` | `https://api.ggtoken.net/v1` | OpenAI 兼容的 base URL |
| `--model` | `deepseek-v4.1-flash-abliterated` | 模型名 |
| `--st` | 自动查找 | SillyTavern 目录（含 `data/default-user/settings.json` 的那层，或它的上级） |
| `--context` | 32768 | 上下文窗口（tokens） |
| `--max-tokens` | 1024 | 单次输出上限 |
| `--test` | 关 | 配置后立刻请求 `/models` 验证连通性 |
| `--dry-run` | 关 | 只显示要改什么，不写文件 |

脚本做的事：备份 `settings.json` / `secrets.json`（带时间戳），写入 `Chat Completion → Custom (OpenAI-compatible)` 配置，把 Key 存进 `secrets.json`（不写进 settings），最后校验 JSON 合法。

## 手动配置（不想用脚本）

1. 打开 SillyTavern → 右上角插头图标 → `Chat Completion` → 下面的 API 选 `Custom (OpenAI-compatible)`
2. 地址填 `https://api.ggtoken.net/v1`
3. Key 填你的
4. 模型名手填 `deepseek-v4.1-flash-abliterated`
5. 点连接

> 别选 Anthropic 那个选项——SillyTavern 的 Anthropic 通道走 `/v1/messages`，base 不带 `/v1` 才不重复。

## 注意

- 脚本作用于 `data/default-user/`（ST 的默认用户）。如果你用别的用户名或多用户，把 `--st` 指到该用户的上一级（含 `settings.json` 的那层）。
- 文件按 UTF-8 无 BOM 写，避免 SillyTavern 前端 `JSON.parse` 报错卡在初始化。
- 支持多平台：Windows / Linux / macOS。

---

默认指向 [GGtoken](https://ggtoken.net)（自部署 B300 算力，无审查 deepseek4.1，OpenAI 协议兼容），用 `--base-url` 可以换成任意兼容端点。
