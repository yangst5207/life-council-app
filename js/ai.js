// AI 客户端：浏览器直连 OpenAI 兼容接口（BYOK），不经过任何中间服务器。
import { SKILL_MD } from './skill-content.js';
import { DEFAULT_ROSTER, DIMENSIONS, sanitizeRoster } from './offline-engine.js';

export class AiError extends Error {
  constructor(message, code = 'unknown', status = 0) {
    super(message);
    this.name = 'AiError';
    this.code = code;
    this.status = status;
  }
}

export const AI_PRESETS = Object.freeze([
  Object.freeze({ label: 'DeepSeek', endpoint: 'https://api.deepseek.com', model: 'deepseek-chat' }),
  Object.freeze({ label: 'DeepSeek Reasoner', endpoint: 'https://api.deepseek.com', model: 'deepseek-reasoner' }),
]);

export function normalizeEndpoint(endpoint) {
  const raw = String(endpoint || '').trim().replace(/\/+$/, '');
  if (!raw) throw new AiError('请先填写接口地址', 'config');
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new AiError('接口地址格式不正确，请填写完整的 https:// 地址', 'config');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new AiError('接口地址格式不正确，请填写完整的 https:// 地址', 'config');
  }
  if (/\/chat\/completions$/i.test(raw)) return raw;
  return `${raw}/chat/completions`;
}

function makeAbortError() {
  if (typeof DOMException === 'function') {
    return new DOMException('生成已停止', 'AbortError');
  }
  const err = new Error('生成已停止');
  err.name = 'AbortError';
  return err;
}

function isAbortError(err, signal) {
  return Boolean(signal && signal.aborted) || err?.name === 'AbortError' || err?.code === 'aborted';
}

export function buildSystemPrompt(roster) {
  const slots = sanitizeRoster(Array.isArray(roster) && roster.length === 4 ? roster : DEFAULT_ROSTER);
  const lines = [];
  lines.push(SKILL_MD.trim());
  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push('## 应用内置说明（当前对话）');
  lines.push('');
  lines.push('1. 你正在「人生选择智囊团」应用里为用户提供决策支持。**当前无联网工具**：涉及最新事实、人物公开资料、政策、市场数据时，必须标明“待核实”，不得编造；不要声称你刚刚检索过。');
  lines.push('2. 四个席位固定对应四种功能，顺序与名称不得调换；如果用户要求换人，只能替换该席位的人选，四种功能保持不变。');
  lines.push('3. 每位顾问基于公开思想归纳视角，不代表本人、其授权或背书；不模仿口头禅，不编造名言、来源、数据、概率、评分或四人投票。允许分歧，不强行凑成一致。');
  lines.push('4. 全程使用简体中文和大白话，先给清楚判断，再说明成立条件、共识与分歧、什么证据会改判和可执行的小步行动。');
  lines.push('');
  lines.push('### 当前智囊团名单');
  lines.push('');
  for (const slot of slots) {
    const def = DEFAULT_ROSTER.find((d) => d.dimension === slot.dimension);
    const dimensionLabel = DIMENSIONS[slot.dimension] || slot.title;
    const changed =
      slot.isCustom === true ||
      !def ||
      slot.name !== def.name ||
      String(slot.notes || '').trim() !== def.notes;
    const notes = String(slot.notes || '').trim();
    lines.push(`- **${slot.name}｜${dimensionLabel}**（核心追问：${slot.coreQuestion || (def && def.coreQuestion) || ''}）`);
    if (changed && !notes) {
      lines.push(`  - 未提供方法资料，仅占位，不得编造其观点/口吻/公开言论。如果用户一定要这位顾问发言，只能明确说明资料不足并请求补充用户自己的方法资料。`);
    } else if (notes) {
      const sourceLabel = slot.isCustom ? '用户提供的方法资料（未联网核实）' : '公开思想归纳要点';
      lines.push(`  - ${sourceLabel}：${notes}`);
    }
  }
  lines.push('');
  lines.push('回答时请使用「【曹操视角｜资源与权责】」这类标签，不要写“曹操说：”或角色扮演。');
  return lines.join('\n');
}

async function readErrorMessage(response) {
  let text = '';
  try {
    text = await response.text();
  } catch {
    return '';
  }
  if (!text) return '';
  try {
    const json = JSON.parse(text);
    const msg = json?.error?.message || json?.message || json?.error;
    if (typeof msg === 'string') return msg.slice(0, 400);
  } catch {
    // 不是 JSON 就截取原文
  }
  return text.trim().slice(0, 300);
}

async function throwForStatus(response) {
  const message = await readErrorMessage(response);
  if (response.status === 401) {
    throw new AiError('API Key 无效或已过期，请到设置里检查。', 'auth', response.status);
  }
  if (response.status === 402) {
    throw new AiError('账户余额不足，请先充值或更换 API Key。', 'balance', response.status);
  }
  if (response.status === 429) {
    throw new AiError('请求太频繁，请稍后再试。', 'rate_limit', response.status);
  }
  throw new AiError(
    `AI 服务返回错误（${response.status}）${message ? `：${message}` : ''}`,
    'http',
    response.status,
  );
}

const HEADERS = (apiKey) => ({
  'Content-Type': 'application/json',
  Accept: 'text/event-stream',
  ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
});

function extractNonStreamContent(data) {
  const message = data?.choices?.[0]?.message;
  const content = message?.content ?? message?.reasoning_content;
  if (typeof content !== 'string') return null;
  return content;
}

export async function testConnection({ endpoint, apiKey, model, fetchImpl = fetch }) {
  const url = normalizeEndpoint(endpoint);
  const body = {
    model,
    messages: [{ role: 'user', content: '只回复：连接成功' }],
    max_tokens: 16,
    stream: false,
  };
  let response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
      body: JSON.stringify(body),
    });
  } catch (err) {
    throw new AiError('无法连接 AI 服务，请检查接口地址和网络或浏览器跨域限制。', 'network');
  }
  if (!response.ok) await throwForStatus(response);
  let data;
  try {
    data = await response.json();
  } catch {
    throw new AiError('AI 服务返回格式异常，无法解析响应。', 'bad_response', response.status);
  }
  const content = extractNonStreamContent(data);
  if (typeof content !== 'string') {
    throw new AiError('AI 服务返回格式异常：没有找到回复内容。', 'bad_response', response.status);
  }
  return { ok: true };
}

function parseJsonData(data) {
  try {
    return JSON.parse(data);
  } catch {
    return null;
  }
}

async function consumeSSE(response, signal, onJson) {
  const handleLine = (line) => {
    let clean = line;
    if (clean.endsWith('\r')) clean = clean.slice(0, -1);
    if (!clean.startsWith('data:')) return false;
    const data = clean.slice(5).trim();
    if (!data) return false;
    if (data === '[DONE]') return true;
    const json = parseJsonData(data);
    if (json) onJson(json);
    return false;
  };

  if (!response.body || typeof response.body.getReader !== 'function') {
    const text = await response.text();
    for (const line of text.split('\n')) {
      if (signal && signal.aborted) throw makeAbortError();
      if (handleLine(line)) break;
    }
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let finished = false;
  try {
    while (!finished) {
      if (signal && signal.aborted) throw makeAbortError();
      const { value, done } = await reader.read();
      if (done) {
        buffer += decoder.decode();
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      let newline;
      while (!finished && (newline = buffer.indexOf('\n')) >= 0) {
        if (signal && signal.aborted) throw makeAbortError();
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        finished = handleLine(line);
      }
      if (signal && signal.aborted) throw makeAbortError();
    }
    if (!finished && buffer.trim()) {
      if (signal && signal.aborted) throw makeAbortError();
      handleLine(buffer);
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
      // 流可能已结束或被取消，忽略
    }
    try {
      reader.releaseLock();
    } catch {
      // 忽略释放失败
    }
  }
}

export async function streamChat({
  endpoint,
  apiKey,
  model,
  messages,
  signal,
  onDelta,
  fetchImpl = fetch,
  maxTokens,
}) {
  const url = normalizeEndpoint(endpoint);
  const body = {
    model,
    messages,
    stream: true,
    temperature: 0.6,
    ...(maxTokens ? { max_tokens: maxTokens } : {}),
  };
  let response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers: HEADERS(apiKey),
      body: JSON.stringify(body),
      ...(signal ? { signal } : {}),
    });
  } catch (err) {
    if (isAbortError(err, signal)) throw makeAbortError();
    throw new AiError('无法连接 AI 服务，请检查接口地址和网络或浏览器跨域限制。', 'network');
  }
  if (!response.ok) await throwForStatus(response);

  const contentType = String(response.headers?.get?.('content-type') || '').toLowerCase();
  if (contentType.includes('application/json') && !contentType.includes('text/event-stream')) {
    let data;
    try {
      data = await response.json();
    } catch {
      throw new AiError('AI 服务返回格式异常，无法解析响应。', 'bad_response', response.status);
    }
    const content = extractNonStreamContent(data);
    if (typeof content !== 'string') {
      throw new AiError('AI 服务返回格式异常：没有找到回复内容。', 'bad_response', response.status);
    }
    if (content && typeof onDelta === 'function') onDelta(content);
    return { content };
  }

  let content = '';
  try {
    await consumeSSE(response, signal, (json) => {
      if (signal && signal.aborted) throw makeAbortError();
      const delta = json?.choices?.[0]?.delta?.content;
      if (typeof delta === 'string' && delta.length > 0) {
        content += delta;
        if (typeof onDelta === 'function') onDelta(delta);
      }
    });
  } catch (err) {
    if (isAbortError(err, signal)) throw makeAbortError();
    throw err;
  }
  return { content };
}
