import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearAll,
  clearDecisions,
  clearCustomRoster,
  deleteDecision,
  exportBackup,
  getDecision,
  getSettings,
  importBackup,
  listDecisions,
  saveDecision,
  saveCustomRoster,
  saveSettings,
  SETTINGS_KEY,
  ROSTER_KEY,
} from '../js/db.js';
import { makeDecision, DEFAULT_ROSTER } from '../js/offline-engine.js';

test('存储层在无浏览器环境下安全降级，并满足备份/导入/清除契约', async () => {
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    assert.equal(SETTINGS_KEY, 'life-council.settings.v1');
    assert.equal(ROSTER_KEY, 'life-council.roster.v1');
    await clearAll();
    assert.deepEqual(getSettings(), {
      endpoint: 'https://api.deepseek.com',
      model: 'deepseek-chat',
      apiKey: '',
    });

    saveSettings({ endpoint: 'https://example.com', model: 'm1', apiKey: 'sk-secret' });
    assert.deepEqual(getSettings(), {
      endpoint: 'https://example.com',
      model: 'm1',
      apiKey: 'sk-secret',
    });

    const older = makeDecision({ description: '要不要转行做产品经理', createdAt: 1000, updatedAt: 1000 });
    const newer = makeDecision({ description: '要不要辞职去创业开咖啡店', createdAt: 2000, updatedAt: 2000 });
    await saveDecision(older);
    await saveDecision(newer);
    const listed = await listDecisions();
    assert.equal(listed.length, 2);
    assert.equal(listed[0].id, newer.id);
    assert.equal((await getDecision(older.id)).description, older.description);

    await saveCustomRoster(DEFAULT_ROSTER);
    const backup = await exportBackup();
    assert.equal(backup.schemaVersion, 1);
    assert.equal(typeof backup.exportedAt, 'string');
    assert.equal(backup.decisions.length, 2);
    assert.ok(Array.isArray(backup.customRoster));
    assert.ok(!('settings' in backup));
    assert.ok(!('apiKey' in backup));
    assert.ok(!JSON.stringify(backup).includes('sk-secret'));

    const beforeCount = (await listDecisions()).length;
    await assert.rejects(() => importBackup({ schemaVersion: 2, decisions: [] }), /备份文件格式不正确/);
    assert.equal((await listDecisions()).length, beforeCount);

    const importResult = await importBackup({
      schemaVersion: 1,
      decisions: [{ ...older }, { id: 'bad' }, { ...newer }],
    });
    assert.deepEqual(importResult, { imported: 2, skipped: 1 });
    const afterImport = await listDecisions();
    assert.equal(afterImport.length, 4);
    assert.equal(new Set(afterImport.map((d) => d.id)).size, 4);

    await deleteDecision(older.id);
    assert.equal(await getDecision(older.id), null);
    await clearCustomRoster();
    assert.equal((await exportBackup()).customRoster, null);
    await clearDecisions();
    assert.equal((await listDecisions()).length, 0);
    await clearAll();
    assert.deepEqual(getSettings(), {
      endpoint: 'https://api.deepseek.com',
      model: 'deepseek-chat',
      apiKey: '',
    });
  } finally {
    console.warn = originalWarn;
    await clearAll();
  }
});
