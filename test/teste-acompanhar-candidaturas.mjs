// Teste da ETAPA 67 — RENOMEAÇÃO DO CARTÃO "Acompanhar minhas
// candidaturas" (26 dez 2026, ordem do Augusto às 18:37–18:38).
// Os vídeos dizem "acompanhar" e o candidato procurava essa palavra
// na tela; o cartão chamava só "Minhas candidaturas". O Augusto
// aprovou renomear o CARTÃO (em vez de mexer nos vídeos): a palavra
// "Acompanhar" entra em DESTAQUE (pílula dourada da casa) no botão
// do painel e no título interno. SÓ o rótulo muda — comportamento,
// conteúdo interno, links e botões intactos.
// O teste trava:
//   1. O rótulo novo nas 2 posições (botão + h3), com o destaque.
//   2. A classe CSS do destaque (dourado #F5CE6B, texto #102D50,
//      peso 900) uma única vez.
//   3. NENHUMA ocorrência do título antigo restou.
//   4. Estrutura do cartão e dos vizinhos intacta (8 cartões, os
//      outros 7 rótulos, o botão interno "Acompanhar minha
//      candidatura" e o link pra Área).
//   5. No navegador: o cartão abre/fecha igual, o texto visível do
//      botão é "Acompanhar minhas candidaturas", o destaque está
//      dourado de verdade, sem rolagem horizontal em 320/390/1280
//      e zero erros de JS.
// Rode: node test/teste-acompanhar-candidaturas.mjs
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(aqui, '..');
const ARQ = path.join(RAIZ, 'desafios', 'profissoes.html');
const html = fs.readFileSync(ARQ, 'utf8');
let pass = 0, fail = 0;
const ok = (c, nome, extra = '') => { if (c) { pass++; console.log('PASS', nome); } else { fail++; console.log('FAIL', nome, extra); } };
const conta = (s, t) => s.split(t).length - 1;

// ---------- 1) o rótulo novo nas 2 posições ----------
const ROTULO_NOVO = '<span class="v2-rotulo"><strong class="v2-destaque-acompanhar">Acompanhar</strong> minhas candidaturas</span>';
const H3_NOVO = '<h3>🔵 <strong class="v2-destaque-acompanhar">Acompanhar</strong> minhas candidaturas</h3>';
ok(conta(html, ROTULO_NOVO) === 1, 'A1 rótulo novo no botão do cartão, 1 vez');
ok(conta(html, H3_NOVO) === 1, 'A2 título interno (h3) novo, 1 vez');
ok(conta(html, 'class="v2-destaque-acompanhar"') === 2, 'A3 destaque usado exatamente nas 2 posições');

// ---------- 2) a classe CSS do destaque ----------
const cssDestaque = (/\.v2-destaque-acompanhar\{[^}]*\}/.exec(html) || [''])[0];
ok(conta(html, '.v2-destaque-acompanhar{') === 1, 'A4 classe CSS do destaque definida 1 vez');
ok(/background:#F5CE6B/.test(cssDestaque) && /color:#102D50/.test(cssDestaque) && /font-weight:900/.test(cssDestaque),
  'A5 destaque = pílula dourada da casa com texto azul-marinho em 900', cssDestaque);

// ---------- 3) o título antigo sumiu ----------
ok(conta(html, '>Minhas candidaturas<') === 0, 'A6 nenhuma ocorrência solta de ">Minhas candidaturas<" restou');
ok(!html.includes('<span class="v2-rotulo">Minhas candidaturas</span>'), 'A7 rótulo antigo do botão fora da página');
ok(!html.includes('<h3>🔵 Minhas candidaturas</h3>'), 'A8 h3 antigo fora da página');

// ---------- 4) estrutura e vizinhos intactos ----------
ok(conta(html, '<button type="button" class="v2-cartao') === 8, 'A9 painel segue com 8 cartões');
ok(html.includes('data-v2-cartao="candidaturas" aria-expanded="false" aria-controls="v2Expansao"'),
  'A10 botão do cartão conserva data/aria da estrutura');
for (const r of ['Vagas de emprego', 'Desafio das Profissões', 'Simular entrevista', 'Profissões e salários', 'Radar de Oportunidades', 'Pergunte para a Maga', 'Como funciona']) {
  ok(html.includes(`<span class="v2-rotulo">${r}</span>`), `A11 rótulo vizinho intacto: ${r}`);
}
ok(conta(html, '<a class="v2-btn-acao" href="/participante/?ir=acompanhar">Acompanhar minha candidatura</a>') === 1,
  'A12 botão interno "Acompanhar minha candidatura" (link pra Área) intacto');
ok(html.includes('<div class="v2-conteudo" id="v2-c-candidaturas" hidden>'), 'A13 conteúdo do cartão presente e fechado');

// ---------- 5) navegador: abre/fecha igual, destaque visível ----------
// Servidor local = o pacote (padrão do teste-tutorial-dentro): por
// file:// os fetch da página falham na rede e viram pageerror —
// artefato do harness, provado idêntico no arquivo ANTES da etapa.
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.mp4': 'video/mp4' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const arq = path.join(RAIZ, p);
  if (!arq.startsWith(RAIZ) || !fs.existsSync(arq) || fs.statSync(arq).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(arq)] || 'application/octet-stream' });
  fs.createReadStream(arq).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  // O Chromium da VM não sai pra internet (proxy): os hits do
  // contador Abacus falhariam na rede e virariam pageerror —
  // artefato ambiental, idêntico no arquivo ANTES. Respondemos o
  // contador localmente (padrão do harness da Etapa 66); o resto
  // segue normal pro servidor local.
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    if (req.url().includes('abacus.jasoncameron.dev')) {
      req.respond({ status: 200, contentType: 'application/json', body: '{"value":0}' });
    } else { req.continue(); }
  });
  await page.setViewport({ width: 390, height: 844 });
  await page.goto(base + '/desafios/profissoes.html', { waitUntil: 'load' });
  await new Promise((r) => setTimeout(r, 600));

  const antes = await page.evaluate(() => {
    const b = document.querySelector('[data-v2-cartao="candidaturas"]');
    const strong = b.querySelector('.v2-destaque-acompanhar');
    const cs = getComputedStyle(strong);
    return {
      textoBotao: b.textContent.replace(/\s+/g, ' ').trim(),
      textoDestaque: strong.textContent,
      bg: cs.backgroundColor, cor: cs.color, peso: cs.fontWeight,
      expandido: b.getAttribute('aria-expanded'),
      conteudoEscondido: document.querySelector('#v2-c-candidaturas').hidden,
    };
  });
  ok(antes.textoBotao.includes('Acompanhar minhas candidaturas'), 'N1 texto visível do botão = "Acompanhar minhas candidaturas"', antes.textoBotao);
  ok(antes.textoDestaque === 'Acompanhar', 'N2 o destaque é a palavra "Acompanhar"');
  ok(antes.bg === 'rgb(245, 206, 107)' && antes.cor === 'rgb(16, 45, 80)' && Number(antes.peso) >= 800,
    'N3 destaque dourado de verdade (fundo #F5CE6B, texto #102D50, negrito)', JSON.stringify(antes));
  ok(antes.expandido === 'false' && antes.conteudoEscondido, 'N4 cartão nasce fechado, como sempre');

  await page.click('[data-v2-cartao="candidaturas"]');
  await new Promise((r) => setTimeout(r, 350));
  const aberto = await page.evaluate(() => {
    const c = document.querySelector('#v2-c-candidaturas');
    const h3 = c.querySelector('h3');
    return {
      escondido: c.hidden,
      expansaoEscondida: document.querySelector('#v2Expansao').hidden,
      textoH3: h3.textContent.replace(/\s+/g, ' ').trim(),
      destaqueH3: h3.querySelector('.v2-destaque-acompanhar')?.textContent || '',
      bgH3: getComputedStyle(h3.querySelector('.v2-destaque-acompanhar')).backgroundColor,
    };
  });
  ok(!aberto.escondido && !aberto.expansaoEscondida, 'N5 clicar no cartão ABRE a expansão, como sempre');
  ok(aberto.textoH3.includes('Acompanhar minhas candidaturas') && aberto.destaqueH3 === 'Acompanhar' && aberto.bgH3 === 'rgb(245, 206, 107)',
    'N6 título aberto = "Acompanhar minhas candidaturas" com o mesmo destaque', JSON.stringify(aberto));

  await page.evaluate(() => document.querySelector('#v2-c-candidaturas [data-v2-recolher]').click());
  await new Promise((r) => setTimeout(r, 350));
  const fechado = await page.evaluate(() => ({
    escondido: document.querySelector('#v2-c-candidaturas').hidden,
    expansaoEscondida: document.querySelector('#v2Expansao').hidden,
    expandido: document.querySelector('[data-v2-cartao="candidaturas"]').getAttribute('aria-expanded'),
  }));
  ok(fechado.escondido && fechado.expansaoEscondida && fechado.expandido === 'false', 'N7 recolher FECHA o cartão, como sempre', JSON.stringify(fechado));

  for (const w of [320, 390, 1280]) {
    await page.setViewport({ width: w, height: 900 });
    await new Promise((r) => setTimeout(r, 200));
    const semRolagem = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    ok(semRolagem, `N8 sem rolagem horizontal em ${w}px`);
  }
  ok(errors.length === 0, 'N9 zero erros de JS', errors.join(' | '));
} finally {
  await browser.close();
  server.close();
}

console.log(`\nTOTAL: ${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
