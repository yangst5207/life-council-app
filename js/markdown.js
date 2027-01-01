// 安全的轻量 Markdown 渲染器：先转义 HTML，再解析有限语法；绝不输出原始 HTML。
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeUrl(url) {
  const trimmed = String(url || '').trim();
  if (/^(https?:\/\/|mailto:)/i.test(trimmed)) return trimmed;
  return null;
}

function renderInline(rawText) {
  let text = escapeHtml(rawText);
  const tokens = [];
  const stash = (html) => {
    const id = tokens.length;
    tokens.push(html);
    return `\u0000T${id}\u0000`;
  };

  // 行内代码优先保护，内部不再解析任何 Markdown
  text = text.replace(/`([^`\n]+)`/g, (_match, code) => stash(`<code>${code}</code>`));

  // Markdown 链接 [文字](地址)
  text = text.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_match, label, url) => {
    const href = safeUrl(url);
    if (!href) return label;
    return stash(
      `<a href="${href}" target="_blank" rel="noopener noreferrer">${label}</a>`,
    );
  });

  // 裸链接（http(s) 或 mailto）
  text = text.replace(/(^|[\s(])((?:https?:\/\/|mailto:)[^\s<)\u0000]+)/g, (_match, prefix, url) => {
    const href = safeUrl(url);
    if (!href) return `${prefix}${url}`;
    return `${prefix}${stash(
      `<a href="${href}" target="_blank" rel="noopener noreferrer">${url}</a>`,
    )}`;
  });

  text = text.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
  text = text.replace(/\u0000T(\d+)\u0000/g, (_match, id) => tokens[Number(id)] ?? '');
  return text;
}

const FENCE = /^\s*```/;
const HEADING = /^(#{1,3})\s+(.*)$/;
const QUOTE = /^\s*>\s?(.*)$/;
const UNORDERED = /^\s*[-*]\s+(.*)$/;
const ORDERED = /^\s*\d+\.\s+(.*)$/;
const HR = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;

function isBlockStart(line) {
  return (
    !line.trim() ||
    FENCE.test(line) ||
    HEADING.test(line) ||
    QUOTE.test(line) ||
    HR.test(line) ||
    UNORDERED.test(line) ||
    ORDERED.test(line)
  );
}

export function renderMarkdown(markdown) {
  if (typeof markdown !== 'string' || markdown.trim() === '') return '';
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const html = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i += 1;
      continue;
    }

    if (FENCE.test(line)) {
      i += 1;
      const code = [];
      while (i < lines.length && !FENCE.test(lines[i])) {
        code.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1; // 跳过闭合 ```
      html.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`);
      continue;
    }

    if (HR.test(line)) {
      html.push('<hr>');
      i += 1;
      continue;
    }

    const heading = line.match(HEADING);
    if (heading) {
      const level = heading[1].length;
      html.push(`<h${level}>${renderInline(heading[2].trim())}</h${level}>`);
      i += 1;
      continue;
    }

    if (QUOTE.test(line)) {
      const quoteLines = [];
      while (i < lines.length && QUOTE.test(lines[i])) {
        quoteLines.push(lines[i].match(QUOTE)[1]);
        i += 1;
      }
      const inner = renderMarkdown(quoteLines.join('\n'));
      html.push(`<blockquote>${inner}</blockquote>`);
      continue;
    }

    if (UNORDERED.test(line)) {
      const items = [];
      while (i < lines.length && UNORDERED.test(lines[i])) {
        items.push(`<li>${renderInline(lines[i].match(UNORDERED)[1])}</li>`);
        i += 1;
      }
      html.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    if (ORDERED.test(line)) {
      const items = [];
      while (i < lines.length && ORDERED.test(lines[i])) {
        items.push(`<li>${renderInline(lines[i].match(ORDERED)[1])}</li>`);
        i += 1;
      }
      html.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    const paragraph = [];
    while (i < lines.length && !isBlockStart(lines[i])) {
      paragraph.push(lines[i]);
      i += 1;
    }
    // 防御：如果首行因某种原因未匹配且未推进，强制前进避免死循环
    if (!paragraph.length) {
      paragraph.push(lines[i]);
      i += 1;
    }
    html.push(`<p>${renderInline(paragraph.join('\n')).replace(/\n/g, '<br>')}</p>`);
  }

  return html.join('\n');
}
