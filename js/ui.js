// UI 通用辅助：转义、Toast、确认弹窗、下载、复制、路由与日期。
import { escapeHtml } from './markdown.js';

export { escapeHtml };

export function toast(message, tone = 'info') {
  if (typeof document === 'undefined' || !document.body) return;
  let root = document.getElementById('toast-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'toast-root';
    root.className = 'toast-root';
    root.setAttribute('aria-live', 'polite');
    document.body.appendChild(root);
  }
  const item = document.createElement('div');
  const allowed = ['info', 'success', 'error', 'warn'];
  item.className = `toast toast--${allowed.includes(tone) ? tone : 'info'}`;
  item.setAttribute('role', 'status');
  item.textContent = String(message ?? '');
  root.appendChild(item);
  const remove = () => {
    item.classList.add('toast--leaving');
    setTimeout(() => item.remove(), 220);
  };
  setTimeout(remove, 3200);
}

export function openConfirm({
  title = '请确认',
  message = '',
  confirmText = '确认',
  cancelText = '取消',
  danger = false,
} = {}) {
  if (typeof document === 'undefined' || !document.body) return Promise.resolve(false);
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'confirm-overlay';
    const card = document.createElement('div');
    card.className = 'confirm-card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-label', title);

    const heading = document.createElement('h2');
    heading.className = 'confirm-title';
    heading.textContent = title;
    const body = document.createElement('p');
    body.className = 'confirm-message';
    body.textContent = message;

    const actions = document.createElement('div');
    actions.className = 'confirm-actions';
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn btn--ghost';
    cancelBtn.textContent = cancelText;
    const confirmBtn = document.createElement('button');
    confirmBtn.type = 'button';
    confirmBtn.className = danger ? 'btn btn--danger' : 'btn btn--primary';
    confirmBtn.textContent = confirmText;
    actions.append(cancelBtn, confirmBtn);
    card.append(heading, body, actions);
    overlay.appendChild(card);

    const previousFocus = document.activeElement;
    let closed = false;
    const close = (value) => {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKey, true);
      overlay.remove();
      if (previousFocus && typeof previousFocus.focus === 'function') {
        try {
          previousFocus.focus();
        } catch {
          // 忽略已移除元素的聚焦错误
        }
      }
      resolve(value);
    };
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close(false);
        return;
      }
      if (event.key === 'Tab') {
        const focusables = [cancelBtn, confirmBtn];
        const current = focusables.indexOf(document.activeElement);
        event.preventDefault();
        const next = event.shiftKey
          ? current <= 0
            ? focusables.length - 1
            : current - 1
          : current === focusables.length - 1
            ? 0
            : current + 1;
        focusables[next].focus();
      }
    };
    cancelBtn.addEventListener('click', () => close(false));
    confirmBtn.addEventListener('click', () => close(true));
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) close(false);
    });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(overlay);
    (danger ? cancelBtn : confirmBtn).focus();
  });
}

export function downloadText(filename, text, mime = 'text/plain;charset=utf-8') {
  if (
    typeof document === 'undefined' ||
    typeof Blob === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return false;
  }
  const blob = new Blob([String(text ?? '')], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename || 'download.txt';
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return true;
}

export async function copyText(text) {
  const value = String(text ?? '');
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // 继续尝试降级方案
  }
  if (typeof document === 'undefined' || !document.body || typeof document.execCommand !== 'function') {
    return false;
  }
  const textarea = document.createElement('textarea');
  textarea.value = value;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '0';
  textarea.style.left = '-9999px';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  textarea.remove();
  return Boolean(ok);
}

export function navigate(hash) {
  if (typeof location === 'undefined' || typeof window === 'undefined') return;
  const raw = String(hash || '#/home');
  const target = raw.startsWith('#') ? raw : `#${raw}`;
  if (location.hash === target) {
    try {
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    } catch {
      // 极旧环境没有 HashChangeEvent 时忽略
    }
  } else {
    location.hash = target;
  }
}

export function formatDate(ts) {
  const date = new Date(Number(ts));
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
