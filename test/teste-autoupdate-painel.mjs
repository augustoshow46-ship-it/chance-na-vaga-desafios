// Teste LOCAL da ETAPA 75 — ATUALIZAÇÃO AUTOMÁTICA DO PAINEL
// (28 dez 2026, pedido do Augusto: "Limpa aí, agilize aí" — ele
// não quer fechar o app pela multitarefa a cada publicação).
// CONVENÇÃO DE VERSIONAMENTO (vale para TODA publicação futura
// do painel): subir o número em VERSAO_PAINEL (painel/index.html)
// E em painel/versao.json, NO MESMO DEPLOY — este teste trava os
// dois iguais. Prova:
// - ESTÁTICO: painel/versao.json existe, é JSON válido e a sua
//   versão é EXATAMENTE a constante VERSAO_PAINEL da página; o
//   bloco autoupdate-js aparece uma vez, depois das Etapas 73/74,
//   com fetch('versao.json', {cache:'no-store'}), ciclo de 5 min,
//   visibilitychange, trava anti-loop no sessionStorage, aviso
//   "Atualizando o painel…" e a regra de adiar (campo focado /
//   #dir-senha2 preenchido).
// - NAVEGADOR (servidor local servindo a pasta painel/, com a
//   versão do "servidor" controlada pelo teste):
//   A) versão igual → nenhum reload, nenhum aviso;
//   B) versão diferente → aviso aparece e a página recarrega
//      EXATAMENTE 1 vez; mesmo com o servidor ainda entregando a
//      versão diferente (CDN atrasado), NÃO recarrega de novo
//      dentro da janela de 5 min (trava anti-loop);
//   C) versão diferente MAS digitando (campo focado com texto, e
//      depois #dir-senha2 preenchido) → reload ADIADO; limpou e
//      desfocou → a próxima conferência recarrega.
// TUDO fictício/local. Rode: node test/teste-autoupdate-painel.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const DIR_PAINEL = path.join(aqui, '..', 'painel');
const ARQ = path.join(DIR_PAINEL, 'index.html');
const ARQ_VERSAO = path.join(DIR_PAINEL, 'versao.json');
const CAP_DIR = path.join(aqui, '..', '..', 'subida-autoupdate-28dez', 'capturas');
fs.mkdirSync(CAP_DIR, { recursive: true });
const html = fs.readFileSync(ARQ, 'utf8');

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}
const conta = (s, t) => s.split(t).length - 1;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

/* ================= ESTÁTICO ================= */
let versaoJson = null;
try { versaoJson = JSON.parse(fs.readFileSync(ARQ_VERSAO, 'utf8')); } catch (e) {}
check('E1: painel/versao.json existe e é JSON válido com "versao" texto', !!versaoJson && typeof versaoJson.versao === 'string' && versaoJson.versao.length > 0, JSON.stringify(versaoJson));
const mVer = html.match(/VERSAO_PAINEL\s*=\s*'([^']+)'/) || html.match(/VERSAO_PAINEL\s*=\s*"([^"]+)"/);
check('E2: constante VERSAO_PAINEL da página == versao.json (convenção travada)', !!mVer && !!versaoJson && mVer[1] === versaoJson.versao, `pagina=${mVer && mVer[1]} json=${versaoJson && versaoJson.versao}`);
check('E3: bloco autoupdate-js uma única vez', conta(html, 'id="autoupdate-js"') === 1);
const bloco = html.slice(html.indexOf('id="autoupdate-js"'));
check('E4: bloco vem depois das Etapas 73/74 (é o último script)', html.indexOf('id="autoupdate-js"') > html.indexOf('recolherColchetes74') && html.indexOf('id="autoupdate-js"') > html.indexOf('recolherColchetesConsulta'));
check('E5: confere versao.json SEM cache', bloco.includes("fetch('versao.json'") && bloco.includes("cache: 'no-store'"));
check('E6: gatilhos — ao carregar, ciclo de 5 min e visibilitychange', bloco.includes('setInterval(verificar, CICLO_MS)') && bloco.includes('5 * 60 * 1000') && bloco.includes("addEventListener('visibilitychange'") && bloco.includes('verificar();'));
check('E7: trava anti-loop no sessionStorage (1 reload a cada 5 min)', bloco.includes('sessionStorage') && bloco.includes('painel-autoupdate-tentativa') && bloco.includes('agora - ultima < CICLO_MS'));
check('E8: aviso discreto + reload único', bloco.includes('Atualizando o painel para a versão nova') && bloco.includes('autoupdate-aviso') && conta(bloco, 'location.reload()') === 1);
check('E9: adiamento seguro — campo focado e #dir-senha2 preenchido', bloco.includes('dir-senha2') && bloco.includes('activeElement') && bloco.includes('alguemDigitando()'));
check('E10: falha de rede em silêncio (catch sem reload)', /\.catch\(function \(\) \{ if \(timer\) clearTimeout\(timer\);/.test(bloco));

/* ================= NAVEGADOR ================= */
// Servidor local: serve a pasta painel/ de verdade, MAS o
// versao.json sai da variável do teste (a "versão do servidor").
let versaoServidor = versaoJson.versao;
const server = http.createServer((req, res) => {
  const url = (req.url || '/').split('?')[0];
  if (url === '/versao.json' || url === '/painel/versao.json') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ versao: versaoServidor }));
    return;
  }
  if (url.startsWith('/api/')) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end('{"ok":false,"erro":"teste"}');
    return;
  }
  let rel = url === '/' || url === '/painel/' || url === '/painel' ? 'index.html' : url.replace(/^\//, '').replace(/^painel\//, '');
  const caminho = path.join(DIR_PAINEL, rel);
  if (!caminho.startsWith(DIR_PAINEL) || !fs.existsSync(caminho) || fs.statSync(caminho).isDirectory()) {
    res.writeHead(404); res.end('nf'); return;
  }
  const tipos = { '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
  res.writeHead(200, { 'Content-Type': tipos[path.extname(caminho)] || 'application/octet-stream' });
  res.end(fs.readFileSync(caminho));
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
async function novaPagina(ctx) {
  const page = await ctx.newPage();
  await page.setViewport({ width: 390, height: 844 });
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    if (req.url().startsWith(base)) req.continue();
    else req.abort();
  });
  let loads = 0;
  page.on('load', () => { loads++; });
  return { page, loads: () => loads };
}
async function esperarAviso(page, msMax) {
  const t0 = Date.now();
  while (Date.now() - t0 < msMax) {
    const tem = await page.evaluate(() => !!document.getElementById('autoupdate-aviso')).catch(() => false);
    if (tem) return true;
    await esperar(200);
  }
  return false;
}

try {
  // ---- Cenário A: versão igual → nada acontece
  {
    versaoServidor = versaoJson.versao;
    const ctx = await browser.createBrowserContext();
    const { page, loads } = await novaPagina(ctx);
    await page.goto(base + '/painel/', { waitUntil: 'load' });
    await esperar(3500);
    check('N1: versão igual — nenhum reload', loads() === 1, `loads=${loads()}`);
    const temAviso = await page.evaluate(() => !!document.getElementById('autoupdate-aviso'));
    check('N2: versão igual — nenhum aviso na tela', !temAviso);
    await ctx.close();
  }
  // ---- Cenário B: versão diferente → 1 reload só (anti-loop)
  {
    versaoServidor = versaoJson.versao; // entra igual…
    const ctx = await browser.createBrowserContext();
    const { page, loads } = await novaPagina(ctx);
    await page.goto(base + '/painel/', { waitUntil: 'load' });
    await esperar(600);
    versaoServidor = '99.9-teste'; // …o servidor "publica" outra versão
    await page.evaluate(() => window.verificarAtualizacaoPainel());
    const viuAviso = await esperarAviso(page, 3000);
    if (viuAviso) await page.screenshot({ path: path.join(CAP_DIR, 'autoupdate-aviso-390.png') }).catch(() => {});
    check('N3: versão diferente — aviso "Atualizando o painel…" apareceu', viuAviso);
    await esperar(4500); // ~2s do aviso + reload + nova conferência
    check('N4: versão diferente — recarregou EXATAMENTE 1 vez', loads() === 2, `loads=${loads()}`);
    const carimbo = await page.evaluate(() => sessionStorage.getItem('painel-autoupdate-tentativa')).catch(() => null);
    check('N5: tentativa carimbada no sessionStorage', !!carimbo && Number(carimbo) > 0, `carimbo=${carimbo}`);
    await esperar(3000);
    check('N6: servidor ainda diferente (CDN atrasado) — NENHUM reload novo (anti-loop)', loads() === 2, `loads=${loads()}`);
    await ctx.close();
  }
  // ---- Cenário C: digitando → adia; limpou → recarrega
  {
    versaoServidor = versaoJson.versao;
    const ctx = await browser.createBrowserContext();
    const { page, loads } = await novaPagina(ctx);
    await page.goto(base + '/painel/', { waitUntil: 'load' });
    await esperar(600);
    versaoServidor = '99.9-teste';
    await page.focus('#usuario');
    await page.type('#usuario', 'augusto');
    await page.evaluate(() => window.verificarAtualizacaoPainel());
    await esperar(3000);
    check('N7: digitando no campo focado — reload ADIADO', loads() === 1, `loads=${loads()}`);
    await page.evaluate(() => {
      document.activeElement.blur();
      document.getElementById('dir-senha2').value = '12345678';
      return window.verificarAtualizacaoPainel();
    });
    await esperar(3000);
    check('N8: segunda senha da diretoria digitada — reload ADIADO', loads() === 1, `loads=${loads()}`);
    await page.evaluate(() => {
      document.getElementById('dir-senha2').value = '';
      document.getElementById('usuario').value = '';
      return window.verificarAtualizacaoPainel();
    });
    const viuAviso = await esperarAviso(page, 3000);
    await esperar(4000);
    check('N9: limpou os campos — próxima conferência avisa e recarrega', viuAviso && loads() === 2, `aviso=${viuAviso} loads=${loads()}`);
    await ctx.close();
  }
} finally {
  await browser.close();
  server.close();
}

console.log(`\n${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
