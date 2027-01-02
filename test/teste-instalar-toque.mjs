// Teste do BOTÃO INSTALAR COM TOQUE REAL — ETAPA 103 (30 dez 2026).
// O Augusto tocou na pílula "Instale o Chance na Vaga" no iPhone DELE
// e nada aconteceu — de novo (a reclamação era de 29 dez, Etapa 85).
// A bateria da Etapa 85 simulava iPhone no Chromium (Puppeteer com UA
// de iPhone) — nunca rodou no motor do Safari. ESTA bateria usa
// WebKit DE VERDADE (Playwright) pro iPhone e Chromium pro Android,
// com TAP REAL (touchscreen), contra o pacote servido localmente:
//   1. iPhone 390 (WebKit): tap na pílula abre a telinha iOS, sem erro de JS.
//   2. iPhone 393 (WebKit, tamanho do iPhone 16 dele): idem.
//   3. iPhone 390 SABOTADO: scripts do corpo lançando erro — a telinha
//      abre do mesmo jeito (o dono do toque mora no <head>, Etapa 103).
//   4. iPhone 390: touchend sem click (navegador que suprime o click)
//      — a rede de segurança de 450 ms trata o toque à mão.
//   5. Android 390 e 412 (Chromium): tap abre a telinha Android.
//   6. Android com beforeinstallprompt: o tap dispara o prompt nativo
//      e a telinha NÃO abre.
//   7. Standalone (já instalado): a pílula some.
//   8. Estrutura: script velho do corpo (icone-app-js) NÃO existe mais;
//      o dono é o icone-app-head-js; a página do participante NÃO tem
//      pílula de instalar (nada a tocar lá — conferido).
// Rode: node test/teste-instalar-toque.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { webkit } from '/home/hatch/workspace/tools/pw/node_modules/playwright-core/index.mjs';
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(aqui, '..');
const CAP = '/home/hatch/workspace/goals/desafio-das-profiss-es-launch/hidden_files/etapa103-instalar-iphone/capturas';
fs.mkdirSync(CAP, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, nome, extra = '') => { if (c) { pass++; console.log('PASS', nome); } else { fail++; console.log('FAIL', nome, extra); } };
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

const UA_IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const UA_AND = 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.css': 'text/css', '.jpg': 'image/jpeg', '.mp4': 'video/mp4' };

const htmlProfissoes = fs.readFileSync(path.join(RAIZ, 'desafios', 'profissoes.html'), 'utf8');
const htmlSabotado = htmlProfissoes
  .replace('<body>', '<body><script>throw new Error("sabotagem103-corpo-inicio");</script>')
  .replace('</body>', '<script>throw new Error("sabotagem103-corpo-fim");</script></body>');

const htmlSemManifest = htmlProfissoes.replace(/<link rel="manifest"[^>]*>/, '');
const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/desafios/sabotada.html') { res.statusCode = 200; res.setHeader('Content-Type', 'text/html; charset=utf-8'); return res.end(htmlSabotado); }
  if (url === '/desafios/profissoes-sem-manifest.html') { res.statusCode = 200; res.setHeader('Content-Type', 'text/html; charset=utf-8'); return res.end(htmlSemManifest); }
  let rel = decodeURIComponent(url);
  if (rel === '/') rel = '/index.html'; // Etapa 110: a home mora na raiz
  if (rel.endsWith('/')) rel += 'index.html';
  const arq = path.join(RAIZ, rel);
  if (arq.startsWith(RAIZ) && fs.existsSync(arq) && fs.statSync(arq).isFile()) {
    res.statusCode = 200;
    res.setHeader('Content-Type', MIME[path.extname(arq)] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-store');
    return res.end(fs.readFileSync(arq));
  }
  res.statusCode = 404; return res.end('nf');
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;

// ---------- estrutura ----------
ok(!htmlProfissoes.includes('id="icone-app-js"'), 'estrutura: script velho do corpo (icone-app-js) removido');
ok(htmlProfissoes.includes('id="icone-app-head-js"'), 'estrutura: dono novo no <head> (icone-app-head-js)');
ok(htmlProfissoes.indexOf('id="icone-app-head-js"') < htmlProfissoes.indexOf('</head>'), 'estrutura: dono novo está dentro do <head>');
ok((htmlProfissoes.match(/id="instalar-modal-css"/g) || []).length === 1, 'estrutura: um único CSS da telinha');
ok(!fs.readFileSync(path.join(RAIZ, 'participante', 'index.html'), 'utf8').includes('btnInstalarApp'), 'participante: não tem pílula de instalar (nada a tocar lá)');
ok(JSON.parse(fs.readFileSync(path.join(RAIZ, 'versao-candidato.json'), 'utf8')).versao === '1.26', 'versão do candidato = 1.26 (Etapa 111)');

// ---------- WebKit (iPhone de verdade) ----------
const wk = await webkit.launch({ headless: true });
async function paginaWK(largura, opts = {}) {
  const ctx = await wk.newContext({ viewport: { width: largura, height: 844 }, userAgent: UA_IOS, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const erros = [];
  page.on('pageerror', (e) => erros.push(e.message));
  if (opts.standalone) {
    await page.addInitScript(() => {
      const orig = window.matchMedia.bind(window);
      window.matchMedia = (q) => (String(q).includes('display-mode: standalone') ? { matches: true, media: q, addEventListener() {}, addListener() {} } : orig(q));
    });
  }
  await page.goto(opts.url || `${base}/desafios/profissoes.html`, { waitUntil: 'load' });
  await page.waitForTimeout(1800);
  return { ctx, page, erros };
}
async function tapNaPilula(page) {
  await page.evaluate(() => document.getElementById('btnInstalarApp').scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(500);
  const box = await page.evaluate(() => {
    const b = document.getElementById('btnInstalarApp').getBoundingClientRect();
    return { cx: b.left + b.width / 2, cy: b.top + b.height / 2 };
  });
  await page.touchscreen.tap(box.cx, box.cy);
  await page.waitForTimeout(900);
}
const modalAberto = (page) => page.evaluate(() => {
  const m = document.getElementById('modalInstalarApp');
  return !!m && !m.hidden && m.getBoundingClientRect().height > 0;
});

// 1) iPhone 390
{
  const { ctx, page, erros } = await paginaWK(390);
  await tapNaPilula(page);
  ok(await modalAberto(page), 'WK iPhone 390: tap real abre a telinha');
  const txt = await page.evaluate(() => document.getElementById('modalInstalarApp').textContent);
  ok(txt.includes('Compartilhar') && txt.includes('Adicionar à Tela de Início'), 'WK iPhone 390: telinha com os passos do iOS');
  ok(erros.length === 0, 'WK iPhone 390: zero erro de JS', erros.join(' | '));
  await page.screenshot({ path: `${CAP}/home-instalar-telinha-390.png` });
  // fecha no Entendi e reabre no toque seguinte (sem duplicar a telinha)
  await page.evaluate(() => document.querySelector('#modalInstalarApp [data-iam-fechar].iam-entendi, #modalInstalarApp .iam-entendi').click());
  await page.waitForTimeout(300);
  ok(!(await modalAberto(page)), 'WK iPhone 390: telinha fecha no Entendi');
  await tapNaPilula(page);
  const qtd = await page.evaluate(() => document.querySelectorAll('#modalInstalarApp').length);
  ok((await modalAberto(page)) && qtd === 1, 'WK iPhone 390: reabre no toque seguinte, telinha única');
  await ctx.close();
}
// 2) iPhone 393 (iPhone 16 dele)
{
  const { ctx, page, erros } = await paginaWK(393);
  await tapNaPilula(page);
  ok(await modalAberto(page), 'WK iPhone 393: tap real abre a telinha');
  ok(erros.length === 0, 'WK iPhone 393: zero erro de JS', erros.join(' | '));
  await page.screenshot({ path: `${CAP}/home-instalar-telinha-393.png` });
  await ctx.close();
}
// 3) Sabotagem: scripts do corpo lançando erro
{
  const { ctx, page } = await paginaWK(390, { url: `${base}/desafios/sabotada.html` });
  await tapNaPilula(page);
  ok(await modalAberto(page), 'WK sabotado: telinha abre mesmo com scripts do corpo quebrados');
  await ctx.close();
}
// 4) touchend sem click (rede de segurança)
{
  const { ctx, page } = await paginaWK(390);
  await page.evaluate(() => {
    const b = document.getElementById('btnInstalarApp');
    b.dispatchEvent(new TouchEvent('touchend', { bubbles: true, cancelable: true }));
  });
  await page.waitForTimeout(800);
  ok(await modalAberto(page), 'WK touchend-sem-click: rede de 450 ms abre a telinha');
  await ctx.close();
}
// 7) Standalone: pílula some
{
  const { ctx, page } = await paginaWK(390, { standalone: true });
  const some = await page.evaluate(() => document.getElementById('btnInstalarApp').hidden);
  ok(some === true, 'WK standalone (já instalado): a pílula some');
  await ctx.close();
}
await wk.close();

// ---------- Chromium (Android) ----------
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
async function paginaAndroid(largura, comPrompt, semManifest) {
  const page = await browser.newPage();
  await page.emulate({ viewport: { width: largura, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, userAgent: UA_AND });
  const erros = [];
  page.on('pageerror', (e) => erros.push(e.message));
  if (comPrompt) {
    await page.evaluateOnNewDocument(() => {
      window.__promptChamado = 0;
      window.addEventListener('load', () => {
        const ev = new Event('beforeinstallprompt');
        ev.prompt = () => { window.__promptChamado++; };
        ev.userChoice = Promise.resolve({ outcome: 'accepted' });
        window.dispatchEvent(ev);
      });
    });
  }
  await page.goto(`${base}/${comPrompt || semManifest ? 'desafios/profissoes-sem-manifest.html' : 'desafios/profissoes.html'}`, { waitUntil: 'load' });
  await esperar(1500);
  return { page, erros };
}
// 5) Android 390 e 412 sem prompt: telinha Android
for (const largura of [390, 412]) {
  const { page, erros } = await paginaAndroid(largura, false, true);
  await page.evaluate(() => document.getElementById('btnInstalarApp').scrollIntoView({ block: 'center' }));
  await esperar(400);
  await page.tap('#btnInstalarApp');
  await esperar(700);
  const aberto = await page.evaluate(() => { const m = document.getElementById('modalInstalarApp'); return !!m && !m.hidden; });
  const txt = await page.evaluate(() => { const m = document.getElementById('modalInstalarApp'); return m ? m.textContent : ''; });
  ok(aberto && txt.includes('Instalar aplicativo'), `Android ${largura}: tap abre a telinha Android`);
  ok(erros.length === 0, `Android ${largura}: zero erro de JS`, erros.join(' | '));
  await page.close();
}
// 5b) Android COM manifest: o Chromium dispara um beforeinstallprompt
// REAL (provado na Etapa 103) — o tap chama o prompt nativo do sistema
// e a telinha NÃO abre. Num celular de verdade, é a janelinha do
// Chrome que aparece: comportamento certo do produto.
{
  const { page, erros } = await paginaAndroid(390, false, false);
  await page.evaluate(() => document.getElementById('btnInstalarApp').scrollIntoView({ block: 'center' }));
  await esperar(400);
  await page.tap('#btnInstalarApp');
  await esperar(700);
  const aberto = await page.evaluate(() => { const m = document.getElementById('modalInstalarApp'); return !!m && !m.hidden; });
  ok(!aberto, 'Android com manifest: tap chama o prompt nativo (telinha não abre)');
  ok(erros.length === 0, 'Android com manifest: zero erro de JS', erros.join(' | '));
  await page.close();
}
// 6) Android com beforeinstallprompt: prompt nativo, sem telinha
{
  const { page } = await paginaAndroid(390, true);
  await page.evaluate(() => document.getElementById('btnInstalarApp').scrollIntoView({ block: 'center' }));
  await esperar(400);
  await page.tap('#btnInstalarApp');
  await esperar(700);
  const r = await page.evaluate(() => {
    const m = document.getElementById('modalInstalarApp');
    return { prompt: window.__promptChamado, telinha: !!m && !m.hidden };
  });
  ok(r.prompt === 1 && !r.telinha, 'Android com prompt: tap dispara o prompt nativo e a telinha NÃO abre', JSON.stringify(r));
  await page.close();
}
await browser.close();
server.close();
console.log(`\nRESULTADO: ${pass}·${fail}`);
process.exit(fail ? 1 : 0);
