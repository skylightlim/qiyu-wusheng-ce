// 裁剪字体：只保留用到的字。需要 pyftsubset（pip install fonttools brotli）。改字后运行 npm run fonts。
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
const R = new URL('..', import.meta.url).pathname, py = process.env.PYFTSUBSET || [R + '.venv-tools/bin/pyftsubset', R + '../qiyu-wusheng/.venv-tools/bin/pyftsubset'].find(existsSync) || 'pyftsubset';
const all = readdirSync(R + 'src').map((f) => readFileSync(R + 'src/' + f, 'utf8')).join('') + readFileSync(R + 'index.html', 'utf8');
const chars = [...new Set(all + Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('') + '，。！？、；：“”‘’（）《》「」【】—…·')].filter((c) => c >= ' ').join('');
writeFileSync(R + 'fonts/chars.txt', chars); writeFileSync(R + 'fonts/kai.txt', '柳赵');
const SRC = [['QY Title', 400, 'title', R + 'fonts/src/MaShanZheng-Regular.ttf', 'chars'], ['QY Song', 700, 'song', '/usr/share/fonts/noto-cjk/NotoSerifCJK-Bold.ttc', 'chars', '2'], ['QY Kai', 700, 'kai', R + 'fonts/src/LXGWWenKaiTC-Bold.ttf', 'kai']];
let css = '';
for (const [fam, wt, name, src, txt, num] of SRC) {
  if (existsSync(src)) execFileSync(py, [src, `--text-file=${R}fonts/${txt}.txt`, '--flavor=woff2', `--output-file=${R}fonts/${name}.woff2`, '--layout-features=', ...(num ? [`--font-number=${num}`] : [])], { stdio: ['ignore', 'ignore', 'inherit'] });
  css += `@font-face{font-family:"${fam}";font-weight:${wt};font-display:block;src:url(./${name}.woff2) format("woff2")}\n`;
}
writeFileSync(R + 'fonts/fonts.css', css); console.log(chars.length, 'glyphs');
