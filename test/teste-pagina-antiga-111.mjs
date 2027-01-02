// Teste da ETAPA 111 — TELA ANTIGA PRESA NO APARELHO (02 jan 2027).
// O Augusto abriu a ferramenta pelo ícone/aba guardados no iPhone
// e viu a home ANTIGA (v1.24, a que vivia em /desafios/): o
// servidor estava limpo (só a home nova, com no-store) e nunca
// houve service worker de cache na raiz — a página velha vive SÓ
// no aparelho: o ícone/aba guarda o endereço antigo /desafios/ e
// o iOS restaura a página salva SEM navegar; o autoupdate antigo
// recarregava a MESMA URL e dependia de um redirect 307.
// A correção provada aqui:
//   1) vercel.json: /desafios, /desafios/ e /desafios/index.html
//      viram REWRITE pra /index.html — a home nova é servida NO
//      endereço antigo (200 + no-store), sem salto de redirect;
//      /sw.js ganha header no-store.
//   2) /sw.js NOVO na raiz: skipWaiting; no activate APAGA TODOS
//      os caches e clients.claim; fetch rede-primeiro SÓ pras
//      navegações do candidato (painel/API intocados).
//   3) Autoupdate v2 nas 9 páginas do candidato (versão 1.26):
//      na divergência, location.replace() pra mesma URL +
//      ?atualizacao=<versão> (endereço nunca cacheado), limpeza
//      do parâmetro via history.replaceState, gatilho extra em
//      pageshow persistido e registro do /sw.js.
// Cenários de navegador (Puppeteer):
//   A) APARELHO PRESO: a 1ª carga de /desafios/ é respondida com
//      a página v1.24 (fixture test/fixtures/pagina-antiga-124.html
//      — a cópia salva no aparelho); o autoupdate DELA percebe a
//      versão nova e recarrega; o servidor (rewrite) entrega a
//      home nova NO MESMO endereço, status 200, SEM nenhum gesto.
//   B) PÁGINA NOVA × CACHE-ETERNO: a URL pura "/" é respondida
//      sempre com a cópia atual (1.26) enquanto o servidor já
//      anuncia 1.27 — a página escapa pela URL ?atualizacao=1.27
//      (nunca cacheada), recebe a página nova e limpa o parâmetro.
//   C) SERVICE WORKER: caches lixo pré-semeados somem no activate;
//      offline, a navegação do candidato sai da última cópia; o
//      PAINEL, offline, NÃO é interceptado (a navegação falha —
//      o worker não toca no painel).
// Rode: node test/teste-pagina-antiga-111.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';

const RAIZ = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

/* ================= FONTE ================= */
const vercel = JSON.parse(fs.readFileSync(path.join(RAIZ, 'vercel.json'), 'utf8'));
{
  const red = (s) => (vercel.redirects || []).find((r) => r.source === s);
  const rew = (s) => (vercel.rewrites || []).find((r) => r.source === s);
  check('F1 vercel.json: /desafios, /desafios/ e /desafios/index.html SEM redirect e COM rewrite pra /index.html',
    !red('/desafios') && !red('/desafios/') && !red('/desafios/index.html') &&
    ['/desafios', '/desafios/', '/desafios/index.html'].every((s) => rew(s) && rew(s).destination === '/index.html'));
  const hdr = (s) => { const h = (vercel.headers || []).find((x) => x.source === s); return h ? (h.headers || []).find((y) => y.key === 'Cache-Control') : null; };
  check('F2 vercel.json: /sw.js com Cache-Control no-store', Boolean(hdr('/sw.js')) && /no-store/.test(hdr('/sw.js').value));
  check('F3 vercel.json: rewrites do /painel1 intactos (painel intocado)',
    (vercel.rewrites || []).filter((r) => r.source.startsWith('/painel1')).length === 3);
}
const sw = fs.readFileSync(path.join(RAIZ, 'sw.js'), 'utf8');
{
  check('F4 sw.js: install com skipWaiting + activate apagando TODOS os caches + clients.claim',
    sw.includes('skipWaiting') && sw.includes('caches.keys()') && sw.includes('caches.delete') && sw.includes('clients.claim'));
  check('F5 sw.js: fetch SÓ em navegação (mode navigate) e SÓ página do candidato; rede-primeiro com fallback pra cópia',
    sw.includes("req.mode !== 'navigate'") && sw.includes('ehPaginaCandidato') &&
    sw.indexOf('fetch(req)') > 0 && sw.indexOf('fetch(req)') < sw.indexOf('caches.match'));
  check('F6 sw.js: NÃO registra handler de push (o push é do /participante/sw.js, intocado)',
    !sw.includes("addEventListener('push'"));
}
const PAGINAS = ['index.html', 'ajuda.html', 'vagas.html', 'atualizacoes/index.html',
  'desafios/profissoes.html', 'desafios/olho-vivo.html', 'desafios/mente-magica.html',
  'participante/index.html', 'tutorial/index.html'];
{
  const blocos = PAGINAS.map((p) => {
    const html = fs.readFileSync(path.join(RAIZ, p), 'utf8');
    const m = html.match(/<script id="autoupdate-candidato-js">[\s\S]*?<\/script>/);
    return m ? m[0] : '';
  });
  check('F7 autoupdate v2: as 9 páginas com o bloco byte-idêntico',
    blocos.every((b) => b && b === blocos[0]), blocos.map((b) => b.length).join(','));
  const b = blocos[0];
  check('F8 autoupdate v2: versão 1.26 + replace com ?atualizacao= + replaceState + pageshow persistido + registro do /sw.js',
    b.includes("var VERSAO_CANDIDATO = '1.26';") && b.includes('location.replace') &&
    b.includes("searchParams.set('atualizacao'") && b.includes('history.replaceState') &&
    b.includes('pageshow') && b.includes('e.persisted') && b.includes("serviceWorker.register('/sw.js')"));
  check('F9 versao-candidato.json = 1.26',
    JSON.parse(fs.readFileSync(path.join(RAIZ, 'versao-candidato.json'), 'utf8')).versao === '1.26');
  const painel = fs.readFileSync(path.join(RAIZ, 'painel/index.html'), 'utf8');
  check('F10 painel INTOCADO: 94.9 e sem registro do /sw.js da raiz',
    painel.includes("var VERSAO_PAINEL = '94.9'") && !painel.includes("register('/sw.js')"));
  const antiga = fs.readFileSync(path.join(RAIZ, 'test/fixtures/pagina-antiga-124.html'), 'utf8');
  check('F11 fixture é a página antiga de verdade (v1.24, reload simples, marcadores antigos)',
    antiga.includes("var VERSAO_CANDIDATO = '1.24';") && antiga.includes('location.reload()') &&
    antiga.includes('ENVIE SEU CURRÍCULO') && antiga.includes('ACOMPANHAR MINHAS CANDIDATURAS'));
}

/* ================= SERVIDOR (estático + rewrites do vercel.json) ================= */
const REWRITES = Object.fromEntries((vercel.rewrites || []).map((r) => [r.source, r.destination]));
const homeNova = fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8');
const paginaAntiga = fs.readFileSync(path.join(RAIZ, 'test/fixtures/pagina-antiga-124.html'), 'utf8');
const home127 = homeNova.replace("var VERSAO_CANDIDATO = '1.26';", "var VERSAO_CANDIDATO = '1.27';");
// Cenário B é dirigido pelo SERVIDOR (não por interceptação da
// página): documentos servidos via req.respond() fazem o Chrome
// resolver a navegação com query na memória, sem requisição
// observável — artefato do laboratório, não do mecanismo (em
// produção quem serve é a Vercel, HTTP de verdade). Com o
// modoB ligado, o servidor faz o papel do "cache-eterno": a URL
// pura "/" devolve sempre a cópia 1.26 (o arquivo real), o JSON
// de versão anuncia 1.27 e a URL ?atualizacao=1.27 — que o
// "cache" nunca viu — recebe a página nova de verdade.
let modoB = false;
const pedidosModoB = [];
const server = http.createServer((req, res) => {
  if (modoB) {
    pedidosModoB.push(req.url);
    const caminhoB = req.url.split('?')[0];
    const queryB = new URLSearchParams(req.url.split('?')[1] || '');
    if (caminhoB === '/versao-candidato.json') {
      res.statusCode = 200; res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify({ versao: '1.27', data: '2027-01-02T06:00:00-03:00' }));
    }
    if (caminhoB === '/' && queryB.get('atualizacao') === '1.27') {
      res.statusCode = 200; res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.end(home127);
    }
  }
  let rel = decodeURIComponent(req.url.split('?')[0]);
  if (rel === '/__sem-sw.html') {
    res.statusCode = 200; res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.end('<!doctype html><html><body>página de teste sem service worker</body></html>');
  }
  if (REWRITES[rel]) rel = REWRITES[rel];
  if (rel.endsWith('/')) rel += 'index.html';
  const arq = path.join(RAIZ, rel);
  if (arq.startsWith(RAIZ) && fs.existsSync(arq) && fs.statSync(arq).isFile()) {
    const ext = path.extname(arq);
    res.statusCode = 200;
    res.setHeader('Content-Type', ext === '.json' ? 'application/json' : ext === '.js' ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8');
    return res.end(fs.readFileSync(arq));
  }
  res.statusCode = 404; return res.end('nf');
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'], protocolTimeout: 240000 });

/* ================= CENÁRIO A — APARELHO PRESO ================= */
{
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: 390, height: 900 });
  const respostasDoc = [];
  page.on('response', (r) => { if (r.request().resourceType() === 'document') respostasDoc.push(`${r.url()} -> ${r.status()}`); });
  let primeiraCarga = true;
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const url = new URL(req.url());
    if (primeiraCarga && req.resourceType() === 'document' && url.pathname === '/desafios/') {
      primeiraCarga = false;
      return req.respond({ status: 200, contentType: 'text/html; charset=utf-8', body: paginaAntiga });
    }
    return req.continue().catch(() => {});
  });
  await page.goto(`${base}/desafios/`, { waitUntil: 'load', timeout: 60000 });
  await esperar(600);
  const textoAntigo = await page.evaluate(() => document.body.innerText);
  check('A1 aparelho preso REPRODUZIDO: /desafios/ abre a página ANTIGA (a cópia do aparelho)',
    textoAntigo.includes('ACOMPANHAR MINHAS CANDIDATURAS') && textoAntigo.includes('ENVIE SEU CURRÍCULO'),
    textoAntigo.slice(0, 120));
  // NENHUM gesto: só o autoupdate da página velha + o rewrite agem.
  let virou = true;
  await page.waitForFunction(() => {
    const t = document.body.innerText;
    return t.includes('VAGAS E OPORTUNIDADES') && !t.includes('ACOMPANHAR MINHAS CANDIDATURAS');
  }, { timeout: 30000, polling: 300 }).catch(() => { virou = false; });
  check('A2 SEM GESTO: o reload da página velha cai na HOME NOVA (rewrite, mesmo endereço)', virou);
  check('A3 a URL continua /desafios/ (sem salto de redirect) e a resposta do reload foi 200',
    page.url() === `${base}/desafios/` && respostasDoc.some((r) => r.startsWith(`${base}/desafios/`) && r.endsWith('-> 200')),
    `${page.url()} | ${respostasDoc.join(' ; ')}`);
  const versaoFinal = await page.evaluate(() => window.VERSAO_CANDIDATO).catch(() => null);
  check('A4 a página que ficou aberta é a versão nova (1.26)', versaoFinal === '1.26', String(versaoFinal));
  await ctx.close();
}

/* ================= CENÁRIO B — PÁGINA NOVA × CACHE-ETERNO ================= */
{
  modoB = true;
  pedidosModoB.length = 0;
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: 390, height: 900 });
  await page.goto(`${base}/`, { waitUntil: 'load', timeout: 60000 });
  let escapou = true;
  await page.waitForFunction(() => window.VERSAO_CANDIDATO === '1.27', { timeout: 30000, polling: 300 })
    .catch(() => { escapou = false; });
  check('B1 cache-eterno na URL pura: a página nova ESCAPA pela URL ?atualizacao=1.27 e vira 1.27', escapou);
  check('B2 o servidor RECEBEU a navegação de resgate pela URL com ?atualizacao=1.27 (nunca cacheada)',
    pedidosModoB.some((u) => u.includes('atualizacao=1.27')), pedidosModoB.slice(0, 12).join(' ; '));
  await esperar(400);
  const limpa = await page.evaluate(() => window.location.search);
  check('B3 o parâmetro ?atualizacao= é LIMPO da barra (replaceState) depois de atualizar', !limpa.includes('atualizacao'), limpa);
  modoB = false;
  await ctx.close();
}

/* ================= CENÁRIO C — SERVICE WORKER ================= */
{
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.goto(`${base}/__sem-sw.html`, { waitUntil: 'load', timeout: 60000 });
  await page.evaluate(async () => {
    const c1 = await caches.open('lixo-pre-111');
    await c1.put('/qualquer', new Response('copia velha'));
    const c2 = await caches.open('candidato-html-v0');
    await c2.put('/', new Response('copia velha da raiz'));
  });
  const antes = await page.evaluate(async () => caches.keys());
  check('C1 caches lixo pré-semeados existem antes do worker', antes.includes('lixo-pre-111') && antes.includes('candidato-html-v0'), antes.join(','));
  await page.goto(`${base}/`, { waitUntil: 'load', timeout: 60000 });
  let ativou = true;
  await page.waitForFunction(async () => {
    const reg = await navigator.serviceWorker.getRegistration('/');
    return Boolean(reg && reg.active);
  }, { timeout: 30000, polling: 300 }).catch(() => { ativou = false; });
  check('C2 o /sw.js da raiz registra e ATIVA a partir da página do candidato', ativou);
  await esperar(600);
  const depois = await page.evaluate(async () => caches.keys());
  check('C3 o activate APAGOU todos os caches pré-existentes (o lixo sumiu)',
    !depois.includes('lixo-pre-111') && !depois.includes('candidato-html-v0'), depois.join(','));
  // rede-primeiro online: visita a ajuda (o worker guarda a cópia fresca)
  await page.goto(`${base}/ajuda.html`, { waitUntil: 'load', timeout: 60000 });
  await esperar(500);
  await page.goto(`${base}/`, { waitUntil: 'load', timeout: 60000 });
  await esperar(500);
  await page.setOfflineMode(true);
  let ajudaOffline = '';
  await page.goto(`${base}/ajuda.html`, { waitUntil: 'load', timeout: 60000 })
    .then(async () => { ajudaOffline = await page.evaluate(() => document.body.innerText); })
    .catch(() => { ajudaOffline = ''; });
  check('C4 OFFLINE: a navegação do candidato sai da última cópia guardada (ajuda abre)',
    ajudaOffline.includes('Preciso de ajuda') || ajudaOffline.includes('Maga'), ajudaOffline.slice(0, 100));
  let painelFalhou = false;
  await page.goto(`${base}/painel/`, { waitUntil: 'load', timeout: 30000 }).catch(() => { painelFalhou = true; });
  check('C5 OFFLINE: o PAINEL não é interceptado pelo worker (a navegação falha sem rede)', painelFalhou);
  await page.setOfflineMode(false);
  await ctx.close();
}

await browser.close();
server.close();
console.log(`\n== teste-pagina-antiga-111: ${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
