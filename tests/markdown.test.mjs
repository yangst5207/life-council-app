import test from 'node:test';
import assert from 'node:assert/strict';
import { renderMarkdown } from '../js/markdown.js';

test('renderMarkdown 转义所有原始 HTML 和 XSS 输入', () => {
  const script = renderMarkdown('<script>alert(1)</script>');
  assert.ok(script.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!script.includes('<script'));
  assert.ok(!/<script/i.test(script));

  const img = renderMarkdown('<img src=x onerror=alert(1)>');
  assert.ok(img.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(!img.includes('<img'));
  assert.ok(!/<[^>]*onerror/i.test(img));

  const rawAnchor = renderMarkdown('<a href="javascript:alert(1)">点我</a>');
  assert.ok(!rawAnchor.includes('href="javascript'));
  assert.ok(!rawAnchor.includes('<a '));

  const fence = renderMarkdown('```\n<script>alert(1)</script>\n```');
  assert.ok(!fence.includes('<script'));
  assert.ok(fence.includes('<pre><code>'));
  assert.ok(fence.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
});

test('renderMarkdown 支持标题、加粗、斜体、列表、引用、分隔线、代码和换行', () => {
  const md = [
    '# 一级标题',
    '',
    '## 二级标题',
    '',
    '**加粗** 和 *斜体* 还有 `行内代码`',
    '',
    '- 第一项',
    '- 第二项',
    '',
    '1. 第一步',
    '2. 第二步',
    '',
    '> 引用一句',
    '',
    '---',
    '',
    '第一行',
    '第二行',
  ].join('\n');
  const html = renderMarkdown(md);
  assert.match(html, /<h1>一级标题<\/h1>/);
  assert.match(html, /<h2>二级标题<\/h2>/);
  assert.match(html, /<strong>加粗<\/strong>/);
  assert.match(html, /<em>斜体<\/em>/);
  assert.match(html, /<code>行内代码<\/code>/);
  assert.match(html, /<ul><li>第一项<\/li><li>第二项<\/li><\/ul>/);
  assert.match(html, /<ol><li>第一步<\/li><li>第二步<\/li><\/ol>/);
  assert.match(html, /<blockquote>.*引用一句.*<\/blockquote>/s);
  assert.match(html, /<hr>/);
  assert.match(html, /第一行<br>第二行/);
});

test('renderMarkdown 只允许 http(s) 与 mailto 链接，拒绝 javascript:', () => {
  const md = [
    '[官网](https://example.com)',
    '和 [邮件](mailto:hi@example.com)',
    '裸链接 https://example.com/docs?a=1&b=2',
    '[恶意](javascript:alert(1))',
    '[大写恶意](JaVaScRiPt:alert(1))',
  ].join('\n');
  const html = renderMarkdown(md);
  assert.match(
    html,
    /<a href="https:\/\/example\.com" target="_blank" rel="noopener noreferrer">官网<\/a>/,
  );
  assert.match(
    html,
    /<a href="mailto:hi@example\.com" target="_blank" rel="noopener noreferrer">邮件<\/a>/,
  );
  assert.match(
    html,
    /<a href="https:\/\/example\.com\/docs\?a=1&amp;b=2" target="_blank" rel="noopener noreferrer">https:\/\/example\.com\/docs\?a=1&amp;b=2<\/a>/,
  );
  assert.ok(!/href\s*=\s*["']?\s*javascript/i.test(html));
  assert.ok(!html.includes('<a href="javascript'));
  assert.ok(html.includes('恶意'));
  assert.ok(html.includes('大写恶意'));
});

test('renderMarkdown 空输入返回空字符串', () => {
  assert.equal(renderMarkdown(''), '');
  assert.equal(renderMarkdown('   \n\n  '), '');
  assert.equal(renderMarkdown(null), '');
  assert.equal(renderMarkdown(undefined), '');
});
