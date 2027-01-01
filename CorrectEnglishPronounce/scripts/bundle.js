// index.html と js/ を1つのHTMLファイルにまとめる: node scripts/bundle.js 出力先
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const out = html.replace(/<script src="(.+?)"><\/script>/g, (_, src) => `<script>\n${fs.readFileSync(path.join(root, src), 'utf8')}</script>`);
fs.writeFileSync(process.argv[2] || path.join(root, 'vowel-ring.html'), out);
