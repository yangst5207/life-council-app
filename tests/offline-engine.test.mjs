import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DIMENSIONS,
  DEFAULT_ROSTER,
  CATEGORIES,
  detectCategory,
  getQuestions,
  makeDecision,
  sanitizeRoster,
  buildReport,
  createInitialMessage,
  exportDecisionMarkdown,
  validateBackup,
  withNewIds,
} from '../js/offline-engine.js';

const ans = (value, label = String(value)) => ({ value: String(value), label });

function make(category, answers = {}, extra = {}) {
  return makeDecision({
    title: '一个测试决策',
    description: '原始困境描述：我该不该迈出这一步？',
    category,
    answers,
    ...extra,
  });
}

test('DIMENSIONS 和默认四席结构正确', () => {
  assert.deepEqual(Object.keys(DIMENSIONS), ['resources', 'path', 'options', 'cost']);
  assert.equal(DEFAULT_ROSTER.length, 4);
  assert.deepEqual(DEFAULT_ROSTER.map((s) => s.name), ['曹操', '诸葛亮', '马斯克', '巴菲特']);
  assert.deepEqual(DEFAULT_ROSTER.map((s) => s.dimension), ['resources', 'path', 'options', 'cost']);
  for (const slot of DEFAULT_ROSTER) {
    assert.ok(slot.id && slot.title && slot.coreQuestion);
    assert.ok(Array.isArray(slot.prompts) && slot.prompts.length >= 2);
    assert.ok(slot.notes.length > 0);
    assert.equal(slot.isCustom, false);
  }
});

test('detectCategory 能从自然语言识别五个方向', () => {
  assert.equal(detectCategory('想转行，但怕收入下降'), 'career');
  assert.equal(detectCategory('朋友拉我合伙开店'), 'venture');
  assert.equal(detectCategory('家里要换车，预算二十万'), 'spend');
  assert.equal(detectCategory('想读一个两年的硕士'), 'study');
  assert.equal(detectCategory('要不要搬家'), 'generic');
  assert.equal(detectCategory(''), 'generic');
  assert.equal(detectCategory('完全没有关键词的普通文本'), 'generic');
});

test('每个分类有 5–6 道题、id 唯一且覆盖四个维度', () => {
  const ids = new Set();
  for (const cat of CATEGORIES) {
    const qs = getQuestions(cat.id);
    assert.ok(qs.length >= 5 && qs.length <= 6, `${cat.id} has ${qs.length} questions`);
    const dims = new Set(qs.map((q) => q.dimension));
    assert.deepEqual([...dims].sort(), ['cost', 'options', 'path', 'resources']);
    for (const q of qs) {
      assert.ok(q.id && q.prompt, `question in ${cat.id} needs id and prompt`);
      assert.ok(!ids.has(q.id), `duplicate qid ${q.id}`);
      ids.add(q.id);
      assert.ok(['single', 'yesno', 'number', 'text'].includes(q.type));
      if (q.type === 'single' || q.type === 'yesno') {
        assert.ok(Array.isArray(q.options) && q.options.length >= 2, `${q.id} needs options`);
        for (const o of q.options) assert.ok(o.value && o.label);
      }
    }
  }
  assert.deepEqual(getQuestions('not-a-category').map((q) => q.id), getQuestions('generic').map((q) => q.id));
});

test('职业高风险：储备不足 3 个月 + 只听说过新方向 → pause', () => {
  const d = make('career', {
    career_understanding: ans('heard', '只听说过/看过网上的说法'),
    career_test: ans('no', '很难，必须辞职后才能试'),
    career_runway: ans('2', '2 个月'),
    career_drop: ans('severe', '下降超过 50% 或短期归零'),
  });
  const r = buildReport(d, d.rosterSnapshot);
  assert.equal(r.stage.code, 'pause');
  assert.ok(r.flags.some((f) => f.level === 'high' && f.text.includes('应急储备不足 3 个月')));
  assert.ok(r.flags.some((f) => f.text.includes('只停留在听说')));
  assert.ok(r.stage.reasons.length >= 2);
});

test('职业条件基本具备 → small_step；全部未答 → validate + unknowns', () => {
  const good = make('career', {
    career_understanding: ans('deep', '做过相关项目或长期研究'),
    career_test: ans('yes', '可以，有具体办法'),
    career_runway: ans('12', '12 个月'),
    career_drop: ans('none', '基本不降 / 略有上升'),
  });
  const goodReport = buildReport(good, good.rosterSnapshot);
  assert.equal(goodReport.stage.code, 'small_step');
  assert.equal(goodReport.unknowns.length, 0);
  assert.ok(goodReport.perspectives.length === 4);
  assert.ok(goodReport.actions.length >= 1 && goodReport.actions.length <= 3);

  const empty = make('career', {});
  const emptyReport = buildReport(empty, empty.rosterSnapshot);
  assert.equal(emptyReport.stage.code, 'validate');
  assert.ok(emptyReport.unknowns.length >= 3);
  assert.ok(emptyReport.actions.some((a) => a.text.includes('最关键')));
});

test('创业风险与可推进条件', () => {
  const bad = make('venture', {
    venture_role: ans('founder_fulltime', '全职创业'),
    venture_stake: ans('over', '超过 50%'),
    venture_loss: ans('cannot', '扛不住'),
    venture_partner: ans('tested_clear', '合作过且书面写清'),
    venture_validate: ans('no', '没有'),
  });
  const badReport = buildReport(bad, bad.rosterSnapshot);
  assert.equal(badReport.stage.code, 'pause');
  assert.ok(badReport.flags.some((f) => f.level === 'high' && f.text.includes('最坏损失')));
  assert.ok(badReport.flags.some((f) => f.level === 'high' && f.text.includes('低成本验证')));

  const good = make('venture', {
    venture_role: ans('side', '先兼职/副业试水'),
    venture_stake: ans('low', '10% 以内'),
    venture_loss: ans('fine', '扛得住'),
    venture_partner: ans('tested_clear', '合作过且书面写清'),
    venture_validate: ans('yes', '有：先小范围试卖'),
  });
  assert.equal(buildReport(good, good.rosterSnapshot).stage.code, 'small_step');
});

test('大额支出与长期学习的红线规则', () => {
  const spend = make('spend', {
    spend_need: ans('want', '主要为了体验或提前享受'),
    spend_alternative: ans('no', '没有'),
    spend_emergency: ans('1', '1 个月'),
    spend_finance: ans('debt', '需要借钱或长期分期'),
    spend_regret: ans('no', '会明显心疼，影响生活'),
  });
  const spendReport = buildReport(spend, spend.rosterSnapshot);
  assert.equal(spendReport.stage.code, 'pause');
  assert.ok(spendReport.flags.some((f) => f.text.includes('应急储备不足 3 个月')));
  assert.ok(spendReport.flags.some((f) => f.text.includes('借钱或长期分期')));

  const study = make('study', {
    study_goal: ans('career', '换工作/升职'),
    study_trial: ans('no', '不能'),
    study_time: ans('5', '5 小时'),
    study_cost: ans('high', '会影响应急金或基本生活'),
    study_quit: ans('no_exit', '已经全款且不能退'),
  });
  const studyReport = buildReport(study, study.rosterSnapshot);
  assert.equal(studyReport.stage.code, 'pause');
  assert.ok(studyReport.flags.some((f) => f.level === 'high' && f.text.includes('应急金')));
});

test('其他重大选择：不可逆 + 无法验证 → pause', () => {
  const d = make('generic', {
    generic_irreversible: ans('hard', '几乎不可逆'),
    generic_goal: ans('想换个城市生活', '想换个城市生活'),
    generic_resources: ans('有一点存款', '有一点存款'),
    generic_assumptions: ans('no', '没有'),
    generic_third: ans('还没想', '还没想'),
    generic_cost: ans('cannot', '扛不住'),
  });
  const r = buildReport(d, d.rosterSnapshot);
  assert.equal(r.stage.code, 'pause');
  assert.ok(r.stage.reasons.some((x) => x.includes('不可逆') || x.includes('扛不住')));
});

test('报告包含四视角、按维度归集事实、自定义顾问未填资料时明确占位', () => {
  const roster = DEFAULT_ROSTER.map((s) => ({ ...s }));
  roster[3] = {
    ...roster[3],
    id: 'munger',
    name: '查理·芒格',
    title: '长期代价',
    notes: '',
    prompts: [],
    isCustom: true,
  };
  const d = make('career', {
    career_understanding: ans('deep', '做过相关项目'),
    career_test: ans('yes', '可以'),
    career_runway: ans('6', '6 个月'),
    career_drop: ans('mild', '下降 20% 以内'),
    career_transfer: ans('有作品集和客户资源', '有作品集和客户资源'),
  }, { rosterSnapshot: roster });
  const r = buildReport(d, d.rosterSnapshot);
  assert.equal(r.perspectives.length, 4);
  assert.equal(r.perspectives[3].name, '查理·芒格');
  assert.equal(r.perspectives[3].customNote, '未提供方法资料，仅占位');
  assert.ok(r.perspectives[0].facts.some((f) => f.answer.includes('作品集')));
  assert.ok(r.perspectives[0].facts.every((f) => f.prompt.includes('资源') || f.prompt.includes('经验') || f.prompt.includes('技能') || f.prompt.includes('钱') || f.prompt.includes('渠道') || f.prompt.includes('项目')));
  assert.ok(Array.isArray(r.perspectives[1].prompts));
});

test('AI 首条消息包含困境、分类与回答；导出 Markdown 包含完整内容且不含设置 Key', () => {
  const d = make('career', {
    career_understanding: ans('deep', '做过相关项目'),
    career_test: ans('yes', '可以，有具体办法'),
  });
  const initial = createInitialMessage(d);
  assert.ok(initial.includes(d.description));
  assert.ok(initial.includes('换工作 / 转行'));
  assert.ok(initial.includes('做过相关项目'));
  assert.ok(initial.includes('3–6'));

  const roster = d.rosterSnapshot;
  const md = exportDecisionMarkdown({
    ...d,
    messages: [
      { role: 'user', content: initial },
      { role: 'assistant', content: '综合判断：先做小验证。' },
    ],
  }, roster);
  for (const needle of ['离线规则整理', '四个视角', '下一步行动', '复盘与退出条件', 'AI 对话', d.description, '综合判断：先做小验证。']) {
    assert.ok(md.includes(needle), `missing ${needle}`);
  }
  assert.ok(md.includes('不是 AI 推演'));
  const settings = { apiKey: 'sk-test-secret-123' };
  assert.ok(!md.includes(settings.apiKey));
});

test('validateBackup 校验版本、跳过坏条目并保留 roster 快照', () => {
  const d = make('study', { study_goal: ans('interest', '兴趣') });
  const data = {
    schemaVersion: 1,
    decisions: [d, null, { id: 'bad' }, { ...d, id: 'd2', description: '' }],
    customRoster: null,
  };
  const res = validateBackup(data);
  assert.equal(res.decisions.length, 1);
  assert.equal(res.decisions[0].id, d.id);
  assert.equal(res.skippedInvalid, 3);
  assert.equal(res.customRoster, null);
  assert.throws(() => validateBackup({ schemaVersion: 2, decisions: [] }), /备份文件格式不正确/);
  assert.throws(() => validateBackup({ schemaVersion: 1 }), /备份文件格式不正确/);
  assert.throws(() => validateBackup(null), /备份文件格式不正确/);
  assert.equal(validateBackup({ schemaVersion: 1, decisions: [] }).decisions.length, 0);
});

test('withNewIds 不修改原数组；sanitizeRoster 拒绝缺席/重复维度并回退默认', () => {
  const d1 = make('generic', { generic_assumptions: ans('yes', '有') });
  const d2 = make('spend', { spend_finance: ans('none', '不用') });
  const originals = [d1, d2];
  const before = JSON.stringify(originals);
  let n = 0;
  const copies = withNewIds(originals, () => `imported_${++n}`);
  assert.deepEqual(copies.map((d) => d.id), ['imported_1', 'imported_2']);
  assert.equal(JSON.stringify(originals), before);
  assert.equal(d1.id.startsWith('d_'), true);

  const bad1 = DEFAULT_ROSTER.slice(0, 3);
  const dup = DEFAULT_ROSTER.map((s, i) => (i === 3 ? { ...s, dimension: 'resources' } : s));
  for (const roster of [bad1, dup, 'oops', null, [1, 2, 3, 4]]) {
    const fixed = sanitizeRoster(roster);
    assert.equal(fixed.length, 4);
    assert.deepEqual(fixed.map((s) => s.name), ['曹操', '诸葛亮', '马斯克', '巴菲特']);
    assert.notEqual(fixed, DEFAULT_ROSTER);
  }

  const roster = sanitizeRoster(DEFAULT_ROSTER.map((s) => ({ ...s, prompts: [...s.prompts] })));
  assert.notEqual(roster[0], DEFAULT_ROSTER[0]);
  assert.notEqual(roster[0].prompts, DEFAULT_ROSTER[0].prompts);
  roster[0].name = '测试';
  assert.equal(DEFAULT_ROSTER[0].name, '曹操');
});

test('makeDecision 生成稳定字段并规范化标题/分类/时间', () => {
  const d = makeDecision({
    description: '第一行描述\n第二行细节',
    answers: {},
  });
  assert.match(d.id, /^d_[a-z0-9]+$/);
  assert.equal(d.category, 'generic');
  assert.equal(d.title.includes('\n'), false);
  assert.equal(d.messages.length, 0);
  assert.deepEqual(d.actionChecks, {});
  assert.equal(d.rosterSnapshot.length, 4);
  assert.ok(d.createdAt > 0 && d.updatedAt >= d.createdAt);
});
