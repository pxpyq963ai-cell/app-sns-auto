// 「未来の答え合わせ」の投稿係（X @config.account だけ。占いの queue/ は見ない）
// 流れ：予定を読む → 時刻まで待つ → 最新の予定を読み直す → 点検 → アカウント名を確認 → 投稿 → 記録
// 使い方: node mirai/post.js            本番（config.json の enabled が true のときだけ出る）
//        node mirai/post.js check       鍵がどのアカウントのものかだけ確認（投稿しない）
//        node mirai/post.js list        予定と点検結果の一覧（通信しない）
//        DRY_RUN=1 node mirai/post.js   投稿せずに流れだけ確認（通信しない。NOW=日時 で時刻も選べる）
const fs = require('fs'); const path = require('path'); const { execFileSync } = require('child_process');
const L = require('./lib');
const LEG_MS = 5 * 3600e3;   // GitHubの1回の実行は最大6時間。5時間待ってもまだなら、次の実行に引き継ぐ

function files(dir) {
  const f = n => path.join(dir, n);
  const read = (n, d) => fs.existsSync(f(n)) ? JSON.parse(fs.readFileSync(f(n), 'utf8')) : d;
  return {
    config: () => read('config.json', { enabled: false }), posts: () => read('posts.json', []), log: () => read('posted.json', {}),
    save: log => fs.writeFileSync(f('posted.json'), JSON.stringify(log, null, 2) + '\n'),
    image: n => f(path.join('images', path.basename(n))) };
}
// deps：テストで差し替えられるように、外とのやりとりはここにまとめる
async function run(dir, deps) {
  const F = files(dir); const { now, sleep, refresh, handoff, X, dry, say } = deps;
  if (!F.config().enabled) { say('停止中です（mirai/config.json の enabled が false）'); return 0; }
  let step = L.plan(F.posts(), F.log(), now());
  if (step.action === 'wait') {
    say(`… ${step.p.id} まで ${Math.round(step.waitMs / 60e3)} 分待ちます`);
    if (step.waitMs > LEG_MS) { await sleep(LEG_MS); await handoff(); say('次の実行に引き継ぎました'); return 0; }
    await sleep(step.waitMs);
    await refresh();   // 待っている間の「止める」「直す」を反映する
    if (!F.config().enabled) { say('待っている間に停止されました'); return 0; }
    step = L.plan(F.posts(), F.log(), now());
  }
  const log = F.log(); let bad = 0;
  for (const m of step.missed) {
    say(`× ${m.id} 時刻を過ぎたので見送りました（あとから勝手には出しません）`); bad = 1;
    if (!dry) log[m.id] = { missed: true, at: new Date(now()).toISOString() };
  }
  const done = () => { if (!dry) F.save(log); return bad; };
  if (step.action !== 'post') { say('いま出す投稿はありません'); return done(); }
  const p = step.p; const rec = log[p.id] || {};
  const ng = L.problems(p, n => fs.existsSync(F.image(n)));
  if (ng.length) { say(`× ${p.id} 点検で止めました: ${ng.join(' / ')}`); bad = 1; return done(); }
  if ((rec.tries || 0) >= 2) { say(`× ${p.id} 2回失敗したので、もう試しません`); bad = 1; return done(); }
  if (dry) { say(`（練習）${p.id} を出す場面です\n${p.text}${p.reply ? '\n--- 返信 ---\n' + p.reply : ''}`); return done(); }
  try {
    const who = await X.username(); const want = F.config().account;
    if (String(who).toLowerCase() !== String(want).toLowerCase()) throw new Error(`鍵のアカウントが @${who}。@${want} ではないので出しません`);
    log[p.id] = { ...rec, tries: (rec.tries || 0) + 1, at: new Date(now()).toISOString() };
    F.save(log);
    const id = await X.postOne({ text: p.text, image: p.image ? F.image(p.image) : null });
    log[p.id].id = id; delete log[p.id].error; F.save(log);   // 本体が出たらすぐ記録（二重投稿を防ぐ）
    say(`○ ${p.id} 投稿しました https://x.com/i/web/status/${id}`);
    if (p.reply) {
      try { log[p.id].reply_id = await X.postOne({ text: p.reply, replyTo: id }); say('○ 判定のしかたを返信に付けました'); }
      catch (e) { log[p.id].reply_error = e.message; say('× 返信だけ失敗（本体は出ています）: ' + e.message); bad = 1; }
    }
  } catch (e) { log[p.id] = { ...(log[p.id] || rec), error: e.message }; say(`× ${p.id} 失敗: ${e.message}`); bad = 1; }
  return done();
}
function list(dir) {
  const F = files(dir); const log = F.log();
  for (const p of F.posts()) {
    const ng = L.problems(p, n => fs.existsSync(F.image(n)));
    const st = log[p.id] ? (log[p.id].id ? '投稿済み' : log[p.id].missed ? '見送り' : '失敗') : p.manual ? '自動にしない' : L.approved(p) ? 'OK済み' : 'OK待ち';
    console.log(`${p.at}  ${st}  本文${L.weight(p.text) / 2}字${p.reply ? ` 返信${L.weight(p.reply) / 2}字` : ''}  ${p.id}  ${ng.length ? '⚠ ' + ng.join(' / ') : '点検よし'}`);
  }
}
if (require.main === module) {
  const X = require('../lib/x'); const mode = process.argv[2] || 'post'; const git = (...a) => execFileSync('git', a, { stdio: 'inherit' });
  (async () => {
    if (mode === 'list') return list(__dirname);
    if (mode === 'check') { console.log('この鍵のアカウント: @' + await X.username()); return; }
    // 練習のときは時計だけ進めて、実際には待たない（NOW=2026-12-25T18:00:00+09:00 のように時刻も選べる）
    const dry = !!process.env.DRY_RUN; let clock = dry && process.env.NOW ? Date.parse(process.env.NOW) : Date.now();
    process.exitCode = await run(__dirname, {
      now: dry ? () => clock : Date.now, sleep: async ms => { if (dry) clock += ms; else await new Promise(r => setTimeout(r, ms)); }, X, dry, say: s => console.log(s),
      refresh: async () => { if (process.env.GITHUB_ACTIONS) { git('fetch', '--depth=1', 'origin', 'main'); git('reset', '--hard', 'FETCH_HEAD'); } },
      handoff: async () => { if (process.env.GITHUB_ACTIONS) execFileSync('gh', ['workflow', 'run', 'mirai-post.yml', '--ref', 'main', '--repo', process.env.GITHUB_REPOSITORY], { stdio: 'inherit' }); } });
  })().catch(e => { console.error('失敗:', e.message); process.exit(1); });
}
module.exports = { run, LEG_MS };
