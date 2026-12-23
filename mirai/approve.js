// TKさんがOKした投稿に「OKの印」を付ける。使い方: node mirai/approve.js 投稿ID [投稿ID ...]
const fs = require('fs'); const path = require('path'); const L = require('./lib');
const f = path.join(__dirname, 'posts.json'); const posts = JSON.parse(fs.readFileSync(f, 'utf8')); let bad = false;
for (const id of process.argv.slice(2)) {
  const p = posts.find(x => x.id === id);
  const ng = !p ? ['見つからない'] : p.manual ? ['自動にしない投稿'] : L.problems(p, n => fs.existsSync(path.join(__dirname, 'images', path.basename(n))));
  if (ng.length) { console.log(`× ${id} ${ng.join(' / ')}`); bad = true; continue; }
  p.ok = L.stamp(p); console.log(`○ ${id} ${p.at}`);
}
fs.writeFileSync(f, JSON.stringify(posts, null, 2) + '\n'); if (bad) process.exitCode = 1;
