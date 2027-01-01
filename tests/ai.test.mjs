import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AiError,
  AI_PRESETS,
  normalizeEndpoint,
  buildSystemPrompt,
  testConnection,
  streamChat,
} from '../js/ai.js';
import { DEFAULT_ROSTER } from '../js/offline-engine.js';

const sseResponse = (payload, chunkSizes) => {
  const bytes = new TextEncoder().encode(payload);
  let offset = 0;
  let index = 0;
  const stream = new ReadableStream({
    pull(controller) {
      if (offset >= bytes.length) {
        controller.close();
        return;
      }
      const size = chunkSizes[index % chunkSizes.length];
      index += 1;
      controller.enqueue(bytes.slice(offset, offset + size));
      offset += size;
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { 'content-type': 'text/event-stream; charset=utf-8' },
  });
};

test('normalizeEndpoint 规范化在末尾补 /chat/completions，且不重复拼', () => {
  assert.equal(normalizeEndpoint('https://api.deepseek.com/'), 'https://api.deepseek.com/chat/completions');
  assert.equal(normalizeEndpoint('  https://api.deepseek.com  '), 'https://api.deepseek.com/chat/completions');
  assert.equal(
    normalizeEndpoint('https://api.deepseek.com/chat/completions'),
    'https://api.deepseek.com/chat/completions',
  );
  assert.equal(
    normalizeEndpoint('https://example.com/v1/chat/completions/'),
    'https://example.com/v1/chat/completions',
  );
  assert.equal(normalizeEndpoint('https://example.com/v1'), 'https://example.com/v1/chat/completions');
  assert.throws(() => normalizeEndpoint('   '), (err) => err instanceof AiError && err.code === 'config');
  assert.throws(() => normalizeEndpoint('not a url'), (err) => err instanceof AiError && err.code === 'config');
});

test('buildSystemPrompt 内置 Skill 全文与默认四席，占位席明确禁止编造', () => {
  const base = buildSystemPrompt(DEFAULT_ROSTER);
  assert.match(base, /四人智囊团/);
  for (const name of ['曹操', '诸葛亮', '马斯克', '巴菲特']) assert.ok(base.includes(name));
  assert.match(base, /当前无联网工具/);
  assert.match(base, /待核实/);

  const withCustom = DEFAULT_ROSTER.map((slot) =>
    slot.dimension === 'cost'
      ? { ...slot, id: 'munger', name: '查理·芒格', glyph: '芒', notes: '', isCustom: true }
      : slot,
  );
  const customPrompt = buildSystemPrompt(withCustom);
  assert.ok(customPrompt.includes('查理·芒格'));
  assert.ok(customPrompt.includes('未提供方法资料，仅占位'));
  assert.ok(customPrompt.includes('不得编造其观点/口吻/公开言论'));

  const withNotes = withCustom.map((slot) =>
    slot.dimension === 'cost' ? { ...slot, notes: '看长期激励与误判心理' } : slot,
  );
  const notesPrompt = buildSystemPrompt(withNotes);
  assert.ok(notesPrompt.includes('看长期激励与误判心理'));
  assert.ok(!notesPrompt.includes('不得编造其观点/口吻/公开言论'));
});

test('streamChat 正确拼装请求并跨任意字节边界解析 UTF-8 SSE', async () => {
  const payload = [
    'data: {"choices":[{"delta":{"content":"你"}}]}\n\n',
    'data: {"choices":[{"delta":{"content":"好"}}]}\r\n\r\n',
    'data: {"choices":[{"delta":{"content":"，先别急"}}]}\n\n',
    'data: [DONE]\n\n',
  ].join('');
  let captured = null;
  const mockFetch = async (url, options) => {
    captured = { url, options };
    return sseResponse(payload, [1, 2, 4, 7, 3, 5, 8, 6]);
  };
  const deltas = [];
  const result = await streamChat({
    endpoint: 'https://api.deepseek.com/',
    apiKey: 'sk-test',
    model: 'deepseek-chat',
    messages: [{ role: 'user', content: '你好' }],
    onDelta: (delta) => deltas.push(delta),
    fetchImpl: mockFetch,
    maxTokens: 64,
  });

  assert.equal(result.content, '你好，先别急');
  assert.deepEqual(deltas, ['你', '好', '，先别急']);
  assert.equal(captured.url, 'https://api.deepseek.com/chat/completions');
  assert.equal(captured.options.method, 'POST');
  assert.equal(captured.options.headers.Authorization, 'Bearer sk-test');
  assert.equal(captured.options.headers['Content-Type'], 'application/json');
  assert.equal(captured.options.headers.Accept, 'text/event-stream');
  const body = JSON.parse(captured.options.body);
  assert.equal(body.model, 'deepseek-chat');
  assert.equal(body.stream, true);
  assert.equal(body.temperature, 0.6);
  assert.equal(body.max_tokens, 64);
  assert.deepEqual(body.messages, [{ role: 'user', content: '你好' }]);
});

test('streamChat 兼容非流式 JSON 响应', async () => {
  const mockFetch = async () =>
    new Response(JSON.stringify({ choices: [{ message: { content: '非流式回复' } }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  const deltas = [];
  const result = await streamChat({
    endpoint: 'https://api.deepseek.com',
    apiKey: 'sk-test',
    model: 'deepseek-chat',
    messages: [{ role: 'user', content: '你好' }],
    onDelta: (delta) => deltas.push(delta),
    fetchImpl: mockFetch,
  });
  assert.equal(result.content, '非流式回复');
  assert.deepEqual(deltas, ['非流式回复']);
});

test('HTTP 401/402/429/500 与网络错误映射为带 code 的 AiError', async () => {
  const cases = [
    [401, 'auth', /API Key 无效或已过期/],
    [402, 'balance', /账户余额不足/],
    [429, 'rate_limit', /请求太频繁，请稍后再试/],
    [500, 'http', /500/],
  ];
  for (const [status, code, pattern] of cases) {
    const mockFetch = async () =>
      new Response(JSON.stringify({ error: { message: 'server detail' } }), {
        status,
        headers: { 'content-type': 'application/json' },
      });
    await assert.rejects(
      () =>
        streamChat({
          endpoint: 'https://api.deepseek.com',
          apiKey: 'sk-test',
          model: 'deepseek-chat',
          messages: [{ role: 'user', content: '你好' }],
          onDelta: () => {},
          fetchImpl: mockFetch,
        }),
      (err) => {
        assert.ok(err instanceof AiError);
        assert.equal(err.code, code);
        assert.match(err.message, pattern);
        if (status === 500) assert.match(err.message, /server detail/);
        return true;
      },
    );
  }

  await assert.rejects(
    () =>
      streamChat({
        endpoint: 'https://api.deepseek.com',
        apiKey: 'sk-test',
        model: 'deepseek-chat',
        messages: [{ role: 'user', content: '你好' }],
        onDelta: () => {},
        fetchImpl: async () => {
          throw new TypeError('fetch failed');
        },
      }),
    (err) => err instanceof AiError && err.code === 'network' && /无法连接 AI 服务/.test(err.message),
  );
});

test('streamChat 中止后抛出 AbortError/aborted，已收到的内容不回滚', async () => {
  const payload =
    'data: {"choices":[{"delta":{"content":"第"}}]}\n\n' +
    'data: {"choices":[{"delta":{"content":"二"}}]}\n\n' +
    'data: [DONE]\n\n';
  const controller = new AbortController();
  const deltas = [];
  const mockFetch = async (_url, options) => {
    assert.equal(options.signal, controller.signal);
    return sseResponse(payload, [4, 5, 3]);
  };
  await assert.rejects(
    () =>
      streamChat({
        endpoint: 'https://api.deepseek.com',
        apiKey: 'sk-test',
        model: 'deepseek-chat',
        messages: [{ role: 'user', content: '你好' }],
        onDelta: (delta) => {
          deltas.push(delta);
          controller.abort();
        },
        signal: controller.signal,
        fetchImpl: mockFetch,
      }),
    (err) => err.name === 'AbortError' || err.code === 'aborted',
  );
  assert.deepEqual(deltas, ['第']);
});

test('testConnection 使用非流式请求并兼容 reasoning_content', async () => {
  let captured = null;
  const mockFetch = async (url, options) => {
    captured = { url, options };
    return new Response(
      JSON.stringify({ choices: [{ message: { content: null, reasoning_content: '连接成功' } }] }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  };
  const result = await testConnection({
    endpoint: 'https://api.deepseek.com',
    apiKey: 'sk-test',
    model: 'deepseek-reasoner',
    fetchImpl: mockFetch,
  });
  assert.deepEqual(result, { ok: true });
  const body = JSON.parse(captured.options.body);
  assert.equal(captured.options.headers.Authorization, 'Bearer sk-test');
  assert.equal(body.model, 'deepseek-reasoner');
  assert.equal(body.stream, false);
  assert.equal(body.max_tokens, 16);
  assert.deepEqual(body.messages, [{ role: 'user', content: '只回复：连接成功' }]);

  await assert.rejects(
    () =>
      testConnection({
        endpoint: 'https://api.deepseek.com',
        apiKey: 'sk-test',
        model: 'deepseek-chat',
        fetchImpl: async () =>
          new Response(JSON.stringify({ choices: [] }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
      }),
    (err) => err instanceof AiError && err.code === 'bad_response',
  );
});

test('AI_PRESETS 提供 DeepSeek 两个预设', () => {
  assert.equal(AI_PRESETS.length, 2);
  assert.deepEqual(AI_PRESETS[0], {
    label: 'DeepSeek',
    endpoint: 'https://api.deepseek.com',
    model: 'deepseek-chat',
  });
  assert.equal(AI_PRESETS[1].model, 'deepseek-reasoner');
});
