// Image de présentation du Play Store : 1024 × 500. Usage : node visuel-play.js   (sortie : captures/play/image-presentation.png)
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { ROOT } from '../load-rules.js';

const LIBS = join(homedir(), '.local', 'share', 'superbebe', 'libs', 'usr', 'lib', 'x86_64-linux-gnu');
const env = existsSync(LIBS) ? { ...process.env, LD_LIBRARY_PATH: `${LIBS}:${process.env.LD_LIBRARY_PATH ?? ''}` } : process.env;
const OUT = join(ROOT, 'tools', 'e2e', 'captures', 'play');
mkdirSync(OUT, { recursive: true });
const font = pathToFileURL(join(ROOT, 'app', 'fonts', 'jakarta-latin.woff2')).href;
const icon = pathToFileURL(join(ROOT, 'app', 'icons', 'icon-512.png')).href;
const shots = ['1-exterieur', '4-interieur-nuit'].map((n) => pathToFileURL(join(OUT, `${n}.png`)).href);

const html = `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:J;src:url(${font});font-weight:200 800}
*{box-sizing:border-box;margin:0}
body{width:1024px;height:500px;overflow:hidden;font-family:J,sans-serif;color:#fff;
 background:linear-gradient(135deg,#2a5bd7 0%,#4a95f7 60%,#8cc0fb 100%);position:relative}
.txt{position:absolute;left:64px;top:0;bottom:0;width:560px;display:flex;flex-direction:column;justify-content:center;gap:18px}
.logo{display:flex;align-items:center;gap:16px}
.logo img{width:72px;height:72px;border-radius:18px;box-shadow:0 6px 18px #0003}
.logo b{font-size:34px;font-weight:800;letter-spacing:-.5px}
h1{font-size:54px;line-height:1.05;font-weight:800;letter-spacing:-1.5px}
p{font-size:23px;font-weight:500;opacity:.95;line-height:1.3}
.ph{position:absolute;width:210px;height:373px;border-radius:26px;overflow:hidden;border:5px solid #0b1430;box-shadow:0 14px 34px #0005;background:#0b1430}
.ph img{width:100%;height:100%;object-fit:cover;object-position:top}
.a{left:640px;top:70px;transform:rotate(-4deg)}
.b{left:810px;top:105px;transform:rotate(4deg)}
</style>
<div class="txt"><div class="logo"><img src="${icon}"><b>Superbébé</b></div>
<h1>Comment habiller bébé aujourd'hui&nbsp;?</h1>
<p>Selon la météo : dehors, maison, nuit.<br>Repères officiels cités.</p></div>
<div class="ph a"><img src="${shots[0]}"></div><div class="ph b"><img src="${shots[1]}"></div>`;

const browser = await chromium.launch({ channel: 'chromium', env });
const page = await browser.newPage({ viewport: { width: 1024, height: 500 }, deviceScaleFactor: 1 });
const dir = mkdtempSync(join(tmpdir(), 'sb-visuel-'));
writeFileSync(join(dir, 'visuel.html'), html);
await page.goto(pathToFileURL(join(dir, 'visuel.html')).href);
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(500);
await page.screenshot({ path: join(OUT, 'image-presentation.png') });
await browser.close();
