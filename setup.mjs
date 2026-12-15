#!/usr/bin/env node
/**
 * sillytavern-ggtoken — 一键把 SillyTavern 接到 OpenAI 兼容端点
 *
 * 用法：node setup.mjs --key sk-xxx [--st <SillyTavern目录>] [--base-url ...] [--model ...]
 * 支持 Windows / Linux / macOS；写文件不带 BOM。
 */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import crypto from 'node:crypto';

const DEFAULT_BASE = 'https://api.ggtoken.net/v1';
const DEFAULT_MODEL = 'deepseek-v4.1-flash-abliterated';
const DEFAULT_CONTEXT = 32768;
const DEFAULT_MAX_TOKENS = 1024;

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    if (['dry-run', 'test', 'help'].includes(key)) { out[key] = true; continue; }
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) { out[key] = true; continue; }
    out[key] = v; i++;
  }
  return out;
}

function help() {
  console.log(`sillytavern-ggtoken setup

用法: node setup.mjs --key <API_KEY> [选项]

选项:
  --key <KEY>         API Key（省略则交互式输入）
  --st <DIR>          SillyTavern 目录（自动查找）
  --base-url <URL>    OpenAI 兼容 base URL，默认 ${DEFAULT_BASE}
  --model <NAME>      模型名，默认 ${DEFAULT_MODEL}
  --context <N>       上下文窗口 tokens，默认 ${DEFAULT_CONTEXT}
  --max-tokens <N>    单次输出上限，默认 ${DEFAULT_MAX_TOKENS}
  --test              配置后请求 /models 验证连通性
  --dry-run           只打印将要做的事，不写文件
  --help              显示帮助
`);
}

const args = parseArgs(process.argv.slice(2));
if (args.help) { help(); process.exit(0); }

const stripBom = (s) => (s.charCodeAt(0) === 0xFEFF ? s.slice(1) : s);
const readJson = (p) => JSON.parse(stripBom(fs.readFileSync(p, 'utf8')));
const writeJson = (p, v) => fs.writeFileSync(p, JSON.stringify(v, null, 4) + '\n', 'utf8');

function findUserDir(grid) {
  const home = process.env.USERPROFILE || process.env.HOME || '';
  const candidates = [];
  if (args.st) {
    candidates.push(args.st);
  }
  candidates.push(
    process.cwd(),
    path.join(home, 'SillyTavern'),
    path.join(home, 'SillyTavern', 'app'),
    '/opt/SillyTavern',
    '/opt/SillyTavern/app',
    path.join(home, 'Desktop', 'SillyTavern'),
  );
  // Windows 常见盘符
  if (process.platform === 'win32') {
    for (const d of ['C', 'D', 'E']) {
      candidates.push(`${d}:\\SillyTavern`, `${d}:\\SillyTavern\\app`);
    }
  }

  const tried = [];
  for (const c of candidates) {
    if (!c) continue;
    const attempts = [
      path.join(c, 'data', 'default-user'),
      path.join(c, 'app', 'data', 'default-user'),
      c,
    ];
    for (const u of attempts) {
      tried.push(u);
      if (fs.existsSync(path.join(u, 'settings.json'))) return u;
    }
  }

  console.error('找不到 SillyTavern 的 data/default-user/settings.json。');
  console.error('请确认 SillyTavern 至少启动过一次，或用 --st 指定目录（例如 --st "D:\\SillyTavern\\app"）。');
  console.error('尝试过的位置：');
  for (const t of tried.slice(0, 12)) console.error('  ' + t);
  process.exit(1);
}

async function askKey() {
  if (!process.stdin.isTTY) {
    console.error('未提供 --key，且当前不是交互式终端。请显式传入 --key。');
    process.exit(1);
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return await new Promise((resolve) => {
    rl.question('粘贴你的 API Key（输入不可见）：', (a) => { rl.close(); resolve(a.trim()); });
  });
}

const baseUrl = String(args['base-url'] || DEFAULT_BASE).replace(/\/+$/, '');
const model = String(args.model || DEFAULT_MODEL);
const context = Number(args.context || DEFAULT_CONTEXT);
const maxTokens = Number(args['max-tokens'] || DEFAULT_MAX_TOKENS);
const userDir = findUserDir();
const settingsPath = path.join(userDir, 'settings.json');
const secretsPath = path.join(userDir, 'secrets.json');

let key = args.key ? String(args.key).trim() : '';
if (!key) key = await askKey();
if (!key) { console.error('API Key 为空，已取消。'); process.exit(1); }
if (!/^sk-/.test(key)) console.warn('提示：Key 看起来不像 sk- 开头，仍继续。');

console.log(`SillyTavern 用户目录: ${userDir}`);
console.log(`端点: ${baseUrl}   模型: ${model}   上下文: ${context}   输出上限: ${maxTokens}`);
if (args['dry-run']) {
  console.log('[dry-run] 将写入 settings.json 和 secrets.json（不改动）。');
  process.exit(0);
}

// 1. 备份
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
for (const [src] of [[settingsPath], [secretsPath]]) {
  if (fs.existsSync(src)) {
    const bak = `${src}.bak-${stamp}`;
    fs.copyFileSync(src, bak);
    console.log(`备份: ${bak}`);
  }
}

// 2. settings.json
let settings;
try {
  settings = readJson(settingsPath);
} catch (e) {
  console.error(`settings.json 解析失败: ${e.message}`);
  console.error('常见原因：文件带 BOM 或之前被破坏。备份已保留，请用 SillyTavern 启动一次自动修复。');
  process.exit(1);
}
settings.main_api = 'openai';
settings.oai_settings = settings.oai_settings || {};
Object.assign(settings.oai_settings, {
  chat_completion_source: 'custom',
  custom_url: baseUrl,
  custom_model: model,
  openai_max_context: context,
  openai_max_tokens: maxTokens,
  streaming: true,
});
settings.max_context = context;
writeJson(settingsPath, settings);
readJson(settingsPath); // 回读校验
console.log('已写入 settings.json（无 BOM）。');

// 3. secrets.json
let secrets = {};
if (fs.existsSync(secretsPath)) {
  try { secrets = readJson(secretsPath); } catch { secrets = {}; }
} else {
  console.warn('secrets.json 不存在，将新建。若 ST 之前已运行过，请确认 data 目录正确。');
}
const list = Array.isArray(secrets.api_key_custom) ? secrets.api_key_custom : [];
list.forEach((x) => { x.active = false; });
const secretId = crypto.randomUUID();
list.push({ id: secretId, value: key, label: 'GGtoken', active: true });
secrets.api_key_custom = list;
writeJson(secretsPath, secrets);
readJson(secretsPath);
console.log('已写入 secrets.json（无 BOM）。');

// 4. 连通性验证（可选）
if (args.test) {
  console.log(`测试 ${baseUrl}/models ...`);
  try {
    const res = await fetch(`${baseUrl}/models`, {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) {
      console.error(`连接失败: HTTP ${res.status} ${await res.text().catch(() => '')}`);
      process.exitCode = 1;
    } else {
      const data = await res.json().catch(() => ({}));
      const ids = (data.data || []).map((m) => m.id);
      console.log(`连接成功，可用模型 ${ids.length} 个` + (ids.includes(model) ? `，包含 ${model} ✔` : `（未看到 ${model}，请检查模型名）`));
    }
  } catch (e) {
    console.error(`连接失败: ${e.message}`);
    process.exitCode = 1;
  }
}

console.log('完成。重启 SillyTavern 后生效（或刷新页面）。');
