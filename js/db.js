// 本地存储层：决策记录放 IndexedDB，设置与自定义名单放 localStorage。
// 所有 API 都不依赖 DOM；浏览器隐私模式或 Node 环境下自动降级为内存存储。
import { AI_PRESETS } from './ai.js';
import { validateBackup, withNewIds, sanitizeRoster } from './offline-engine.js';

export const SETTINGS_KEY = 'life-council.settings.v1';
export const ROSTER_KEY = 'life-council.roster.v1';
export const DB_NAME = 'life-council-db';
export const STORE_NAME = 'decisions';
export const DB_VERSION = 1;

const DEFAULT_SETTINGS = Object.freeze({
  endpoint: AI_PRESETS[0].endpoint,
  model: AI_PRESETS[0].model,
  apiKey: '',
});

const memoryDecisions = new Map();
let memorySettings = { ...DEFAULT_SETTINGS };
let memoryRoster = null;
let backendPromise = null;

function safeStorage() {
  try {
    if (typeof localStorage !== 'undefined' && localStorage) return localStorage;
  } catch {
    // 某些浏览器隐私设置会禁止访问 localStorage
  }
  return null;
}

function normalizeSettings(raw) {
  const input = raw && typeof raw === 'object' ? raw : {};
  return {
    endpoint: typeof input.endpoint === 'string' ? input.endpoint : DEFAULT_SETTINGS.endpoint,
    model: typeof input.model === 'string' ? input.model : DEFAULT_SETTINGS.model,
    apiKey: typeof input.apiKey === 'string' ? input.apiKey : DEFAULT_SETTINGS.apiKey,
  };
}

/** 打开真实 IndexedDB；不可用时 reject（上层 API 会降级到内存）。 */
export function openDB() {
  return new Promise((resolve, reject) => {
    let factory;
    try {
      factory = typeof indexedDB !== 'undefined' ? indexedDB : null;
    } catch (err) {
      reject(err);
      return;
    }
    if (!factory) {
      reject(new Error('IndexedDB is not available'));
      return;
    }
    let request;
    try {
      request = factory.open(DB_NAME, DB_VERSION);
    } catch (err) {
      reject(err);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        try {
          store.createIndex('updatedAt', 'updatedAt', { unique: false });
        } catch {
          // 索引不是必需的
        }
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB open failed'));
    request.onblocked = () => reject(new Error('IndexedDB open blocked'));
  });
}

async function ensureBackend() {
  if (!backendPromise) {
    backendPromise = (async () => {
      try {
        const db = await openDB();
        return { type: 'idb', db };
      } catch (err) {
        console.warn('[life-council] IndexedDB 不可用，已降级为内存存储（刷新后记录会丢失）：', err);
        return { type: 'memory', map: memoryDecisions };
      }
    })();
  }
  return backendPromise;
}

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB request failed'));
  });
}

function transactionDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
  });
}

function sortByUpdatedDesc(items) {
  return [...items].sort((a, b) => (Number(b?.updatedAt) || 0) - (Number(a?.updatedAt) || 0));
}

export async function listDecisions() {
  const backend = await ensureBackend();
  if (backend.type === 'memory') return sortByUpdatedDesc([...backend.map.values()].map((d) => structuredCloneSafe(d)));
  const tx = backend.db.transaction(STORE_NAME, 'readonly');
  const done = transactionDone(tx);
  const request = tx.objectStore(STORE_NAME).getAll();
  const items = await requestResult(request);
  await done;
  return sortByUpdatedDesc(Array.isArray(items) ? items : []);
}

export async function getDecision(id) {
  const backend = await ensureBackend();
  if (backend.type === 'memory') return backend.map.has(id) ? structuredCloneSafe(backend.map.get(id)) : null;
  const tx = backend.db.transaction(STORE_NAME, 'readonly');
  const done = transactionDone(tx);
  const request = tx.objectStore(STORE_NAME).get(id);
  const result = await requestResult(request);
  await done;
  return result || null;
}

export async function saveDecision(decision) {
  if (!decision || typeof decision !== 'object' || !decision.id) {
    throw new Error('决策记录缺少 id');
  }
  const backend = await ensureBackend();
  const record = structuredCloneSafe(decision);
  if (backend.type === 'memory') {
    backend.map.set(record.id, record);
    return record;
  }
  const tx = backend.db.transaction(STORE_NAME, 'readwrite');
  tx.objectStore(STORE_NAME).put(record);
  await transactionDone(tx);
  return record;
}

export async function deleteDecision(id) {
  const backend = await ensureBackend();
  if (backend.type === 'memory') {
    backend.map.delete(id);
    return;
  }
  const tx = backend.db.transaction(STORE_NAME, 'readwrite');
  tx.objectStore(STORE_NAME).delete(id);
  await transactionDone(tx);
}

export async function clearDecisions() {
  const backend = await ensureBackend();
  if (backend.type === 'memory') {
    backend.map.clear();
    return;
  }
  const tx = backend.db.transaction(STORE_NAME, 'readwrite');
  tx.objectStore(STORE_NAME).clear();
  await transactionDone(tx);
}

export function getSettings() {
  const storage = safeStorage();
  if (storage) {
    try {
      const raw = storage.getItem(SETTINGS_KEY);
      if (!raw) return { ...DEFAULT_SETTINGS };
      const parsed = JSON.parse(raw);
      return normalizeSettings(parsed);
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }
  return { ...memorySettings };
}

export function saveSettings(settings) {
  const normalized = normalizeSettings(settings);
  memorySettings = { ...normalized };
  const storage = safeStorage();
  if (storage) storage.setItem(SETTINGS_KEY, JSON.stringify(normalized));
  return normalized;
}

export function getCustomRoster() {
  const storage = safeStorage();
  if (!storage) return memoryRoster ? structuredCloneSafe(memoryRoster) : null;
  try {
    const raw = storage.getItem(ROSTER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length !== 4) return null;
    const dims = new Set(parsed.map((s) => (s && typeof s === 'object' ? s.dimension : null)));
    const namesOk = parsed.every((s) => s && typeof s.name === 'string' && s.name.trim());
    if (namesOk && dims.size === 4 && ['resources', 'path', 'options', 'cost'].every((d) => dims.has(d))) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveCustomRoster(roster) {
  const storage = safeStorage();
  const normalized = sanitizeRoster(roster);
  memoryRoster = normalized;
  if (storage) storage.setItem(ROSTER_KEY, JSON.stringify(normalized));
  return normalized;
}

export function clearCustomRoster() {
  memoryRoster = null;
  const storage = safeStorage();
  if (storage) storage.removeItem(ROSTER_KEY);
}

/** 备份只含决策记录与自定义名单；绝不读取设置或 API Key。 */
export async function exportBackup() {
  const decisions = await listDecisions();
  const customRoster = getCustomRoster();
  return {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    decisions,
    customRoster,
  };
}

/** 导入前先校验；无效文件抛中文错误且不写入任何记录。 */
export async function importBackup(data) {
  const validated = validateBackup(data);
  const fresh = withNewIds(validated.decisions);
  for (const decision of fresh) {
    await saveDecision(decision);
  }
  return { imported: fresh.length, skipped: validated.skippedInvalid };
}

/** 清除本机全部数据：决策记录 + 设置 + 自定义名单。 */
export async function clearAll() {
  await clearDecisions();
  memorySettings = { ...DEFAULT_SETTINGS };
  memoryRoster = null;
  const storage = safeStorage();
  if (storage) {
    storage.removeItem(SETTINGS_KEY);
    storage.removeItem(ROSTER_KEY);
  }
}

function structuredCloneSafe(value) {
  try {
    if (typeof structuredClone === 'function') return structuredClone(value);
    return JSON.parse(JSON.stringify(value));
  } catch {
    return JSON.parse(JSON.stringify(value));
  }
}
