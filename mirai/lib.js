// 「未来の答え合わせ」の点検：この点検を全部通った投稿だけが出る
const crypto = require('crypto');

// Xの数え方：日本語や記号は2、英数字は1。合計280まで（全角140字）
function weight(text) {
  let n = 0;
  for (const ch of text.normalize('NFC')) {
    const c = ch.codePointAt(0);
    n += (c <= 4351 || (c >= 8192 && c <= 8205) || (c >= 8208 && c <= 8223) || (c >= 8242 && c <= 8247)) ? 1 : 2;
  }
  return n;
}
// OKの印：日時・本文・返信・画像から作る短い記号。1文字でも変わると合わなくなり、投稿は止まる
function stamp(p) {
  return crypto.createHash('sha256').update(JSON.stringify([p.at, p.text, p.reply || '', p.image || ''])).digest('hex').slice(0, 16);
}
const BAD = [/必ず/, /絶対/, /https?:\/\//i, /www\./i];
function problems(p, imageExists = () => true) {
  const out = [];
  if (!p.id || !p.at || Number.isNaN(Date.parse(p.at)) || !/[+-]\d\d:\d\d$/.test(p.at)) out.push('IDか日時がおかしい');
  if (!p.text) out.push('本文がない');
  for (const [name, t] of [['本文', p.text], ['返信', p.reply]]) {
    if (!t) continue;
    if (weight(t) > 280) out.push(`${name}が長すぎる（${weight(t) / 2}字）`);
    if (/[〔〕]/.test(t)) out.push(`${name}に〔 〕が残っている`);
    for (const r of BAD) if (r.test(t)) out.push(`${name}に使わない言葉: ${r.source}`);
  }
  if (p.image && !imageExists(p.image)) out.push('画像がない: ' + p.image);
  return out;
}
const approved = p => typeof p.ok === 'string' && p.ok === stamp(p);
const HOUR = 3600e3;
// 今どうするか。posts＝予定、log＝投稿記録、now＝今の時刻
//  post：いま出す ／ wait：時刻まで待つ ／ none：何もしない。missed：時刻を過ぎて出せなかったもの
function plan(posts, log, now, { earlyH = 15, lateH = 3 } = {}) {
  const open = posts.filter(p => approved(p) && !(log[p.id] && (log[p.id].id || log[p.id].missed)))
    .map(p => ({ p, t: Date.parse(p.at) })).sort((a, b) => a.t - b.t);
  const missed = open.filter(x => now - x.t > lateH * HOUR).map(x => x.p);
  const next = open.find(x => now - x.t <= lateH * HOUR);
  if (!next || next.t - now > earlyH * HOUR) return { action: 'none', missed };
  return { action: next.t <= now ? 'post' : 'wait', p: next.p, waitMs: Math.max(0, next.t - now), missed };
}
module.exports = { weight, stamp, problems, approved, plan };
