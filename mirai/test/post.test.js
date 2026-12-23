const test = require('node:test'); const assert = require('node:assert/strict');
const fs = require('fs'); const os = require('os'); const path = require('path');
const L = require('../lib'); const { run, LEG_MS } = require('../post');
const H = 3600e3; const T = Date.parse('2026-12-25T20:00:00+09:00');
const mk = (o = {}) => { const p = { id: 'a', at: '2026-12-25T20:00:00+09:00', text: '予測です。', ...o }; return { ...p, ok: 'ok' in o ? o.ok : L.stamp(p) }; };
function world({ posts, now = T, config = { enabled: true, account: 'tkver005' }, user = 'tkver005', log = {}, fail = [], onRefresh, dry = false }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mirai-')); fs.mkdirSync(path.join(dir, 'images'));
  const w = (n, d) => fs.writeFileSync(path.join(dir, n), JSON.stringify(d)); w('config.json', config); w('posts.json', posts); w('posted.json', log);
  const s = { dir, w, sent: [], said: [], handoffs: 0, clock: now, log: () => JSON.parse(fs.readFileSync(path.join(dir, 'posted.json'))) };
  s.go = () => run(dir, { now: () => s.clock, sleep: async ms => { s.clock += ms; }, dry, say: t => s.said.push(t),
    refresh: async () => { if (onRefresh) onRefresh(s); }, handoff: async () => { s.handoffs++; },
    X: { username: async () => user, postOne: async a => { const n = s.sent.length + 1; if (fail.includes(n)) { s.sent.push(null); throw new Error('X 500'); } s.sent.push(a); return 'id' + n; } } });
  return s;
}
test('OK済みの投稿が時刻に出て、返信も付き、2回目は出ない', async () => {
  const s = world({ posts: [mk({ reply: '判定のしかた' })], now: T - 2 * H });
  assert.equal(await s.go(), 0); assert.equal(s.clock, T); assert.equal(s.sent.length, 2); assert.equal(s.sent[1].replyTo, 'id1');
  assert.equal(await s.go(), 0); assert.equal(s.sent.length, 2);
});
test('スイッチが切なら出ない', async () => { const s = world({ posts: [mk()], config: { enabled: false, account: 'tkver005' } }); await s.go(); assert.equal(s.sent.length, 0); });
test('OKの印がない・OK後に文や日時が変わった投稿は出ない', async () => {
  const p = mk(); const s = world({ posts: [mk({ ok: undefined }), { ...p, id: 'b', text: '書き換え' }, { ...p, id: 'c', at: '2026-12-25T19:00:00+09:00' }] });
  await s.go(); assert.equal(s.sent.length, 0);
});
test('点検に引っかかる投稿は出ない', async () => {
  for (const text of ['結果：〔出た／出なかった〕', 'あ'.repeat(141), '必ず来る', 'https://example.com']) {
    const s = world({ posts: [mk({ text })] }); assert.equal(await s.go(), 1); assert.equal(s.sent.length, 0);
  }
  const s = world({ posts: [mk({ image: 'nai.jpg' })] }); assert.equal(await s.go(), 1); assert.equal(s.sent.length, 0);
});
test('別のアカウントの鍵なら出ない', async () => { const s = world({ posts: [mk()], user: 'tkver003' }); assert.equal(await s.go(), 1); assert.equal(s.sent.length, 0); });
test('3時間を過ぎたら見送り、あとからも出ない', async () => {
  const s = world({ posts: [mk()], now: T + 3.1 * H }); assert.equal(await s.go(), 1); assert.equal(s.sent.length, 0); assert.ok(s.log().a.missed);
  assert.equal(await s.go(), 0); assert.equal(s.sent.length, 0);
});
test('遅れても3時間以内なら出る', async () => { const s = world({ posts: [mk()], now: T + 2.9 * H }); await s.go(); assert.equal(s.sent.length, 1); });
test('待ちが長いときは引き継ぎ、早すぎるときは何もしない', async () => {
  const s = world({ posts: [mk()], now: T - 10 * H }); await s.go(); assert.equal(s.handoffs, 1); assert.equal(s.sent.length, 0); assert.equal(s.clock, T - 10 * H + LEG_MS);
  await s.go(); await s.go(); assert.equal(s.sent.length, 1);
  const e = world({ posts: [mk()], now: T - 16 * H }); await e.go(); assert.equal(e.clock, T - 16 * H); assert.equal(e.sent.length, 0);
});
test('待っている間に止めた・直した・よそで出た場合は出ない', async () => {
  for (const onRefresh of [s => s.w('config.json', { enabled: false, account: 'tkver005' }), s => s.w('posts.json', [{ ...mk(), text: '直し中' }]), s => s.w('posted.json', { a: { id: 'x' } })]) {
    const s = world({ posts: [mk()], now: T - H, onRefresh }); await s.go(); assert.equal(s.sent.length, 0);
  }
});
test('返信だけ失敗しても本体は二重に出ない', async () => {
  const s = world({ posts: [mk({ reply: 'r' })], fail: [2] }); assert.equal(await s.go(), 1); assert.equal(s.log().a.id, 'id1');
  await s.go(); assert.equal(s.sent.length, 2);
});
test('失敗は2回まで', async () => { const s = world({ posts: [mk()], fail: [1, 2, 3] }); await s.go(); await s.go(); await s.go(); assert.equal(s.sent.length, 2); });
test('練習では送信も記録もしない', async () => { const s = world({ posts: [mk()], dry: true }); await s.go(); assert.equal(s.sent.length, 0); assert.deepEqual(s.log(), {}); });
test('占いの queue を読まない', () => {
  for (const f of ['../post.js', '../lib.js', '../approve.js']) assert.ok(!/['"`](\.\.\/)?queue/.test(fs.readFileSync(path.join(__dirname, f), 'utf8')));
  const y = fs.readFileSync(path.join(__dirname, '../../.github/workflows/mirai-post.yml'), 'utf8'); assert.ok(!/THREADS|IG_ACCESS|scripts\/post/.test(y));
});
