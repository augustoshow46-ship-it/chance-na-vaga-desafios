// Teste do TUTORIAL DENTRO DA FERRAMENTA — FORA DO AR (28 dez 2026).
// A Etapa 66 (26 dez 2026) pôs o vídeo de tutorial DENTRO da página
// do candidato em duas portas: o botão "📺 ASSISTA" acima do bloco
// verde de envio (player recolhível no lugar) e o mesmo vídeo no
// topo do cartão "Como funciona". Em 28 dez 2026 o Augusto mandou
// TIRAR O TUTORIAL EM VÍDEO DO AR: o fluxo de validação vai mudar
// (projeto Acesso Fácil) e o tutorial atual ensina o caminho antigo.
// O teste trava o estado novo:
//   1. Os 7 ids da Etapa 66 sumiram da página; nenhuma classe tut66,
//      nenhuma referência ao vídeo nem ao poster na página.
//   2. O ARQUIVO do vídeo segue guardado em tutorial/ (nada apagado,
//      nenhuma cópia em desafios/) pra republicar no novo fluxo.
//   3. Os vizinhos fecharam o espaço sem perder nada: banner das
//      plataformas -> bloco verde de envio -> instalar -> painel de
//      cartões, nessa ordem; o cartão "Como funciona" segue com os
//      3 passos e o colchete antigo, sem o slot do vídeo.
//   4. Sinais das etapas vizinhas intactos (banner 54, voltar 55,
//      Radar 57, instalar 58).
//   5. No navegador (servidor local = pacote): a página carrega sem
//      erros, NENHUM pedido ao tutorial.mp4 (nem ao abrir o cartão
//      "Como funciona"), nenhum <video> no DOM, sem rolagem
//      horizontal em 320/360/390/1280/1440.
// Rode: node test/teste-tutorial-dentro.mjs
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
const idx = (t) => html.indexOf(t);
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- 1) a Etapa 66 saiu da página ----------
for (const idn of ['tutorial-dentro-css', 'tutorial-dentro-js', 'btnAssistaTutorial', 'tutorialTopo', 'videoTutorialTopo', 'btnFecharTutorialTopo', 'tutorialSlotCartao']) {
  ok(conta(html, `id="${idn}"`) === 0, `U1-${idn}: id da Etapa 66 fora da página`);
}
ok(!html.includes('tut66'), 'U2: nenhuma classe tut66 na página');
ok(!html.includes('/tutorial/tutorial.mp4'), 'U3: nenhuma referência ao arquivo do vídeo');
ok(!html.includes('/tutorial/poster.jpg'), 'U4: nenhuma referência ao poster');
ok(!html.includes('ASSISTA: COMO ENVIAR'), 'U5: botão ASSISTA fora da página');
ok(!/<video[\s>]/i.test(html), 'U6: nenhum <video> na página');

// ---------- 2) o arquivo segue guardado ----------
ok(fs.existsSync(path.join(RAIZ, 'tutorial', 'tutorial.mp4')), 'U7: o vídeo original segue GUARDADO em tutorial/');
ok(fs.existsSync(path.join(RAIZ, 'tutorial', 'poster.jpg')), 'U8: o poster segue GUARDADO em tutorial/');
ok(!fs.existsSync(path.join(RAIZ, 'desafios', 'tutorial.mp4')), 'U9: nenhuma cópia do vídeo dentro de desafios/');

// ---------- 3) vizinhos fecharam o espaço, nada se perdeu ----------
ok(idx('<p class="bp-msg">') > -1 && idx('<p class="bp-msg">') < idx('<div class="ni-envio">'), 'U10: banner das plataformas segue acima do bloco verde');
ok(idx('<div class="ni-envio">') < idx('id="btnInstalarApp"') && idx('id="btnInstalarApp"') < idx('id="v2Painel"'), 'U11: bloco verde -> instalar (58) -> painel, nessa ordem');
ok(html.includes('🟩 ENVIE SEU CURRÍCULO — 100% GRATUITO'), 'U12: botão verde de envio intacto');
ok(idx('id="v2-c-como-funciona"') > -1 && html.includes('É simples, em 3 passos:'), 'U13: cartão Como funciona segue com os 3 passos');
ok(idx('id="v2-c-como-funciona"') < idx('id="btnFoldComoFunciona"'), 'U14: colchete antigo do Como funciona no lugar');

// ---------- 4) vizinhas intactas ----------
ok(html.includes('id="btnInstalarApp"') && html.includes('id="icone-app-js"'), 'U15: Etapa 58 (instalar) intacta');
ok(html.includes('bp-nome bp-casa') && html.includes('id="banner-plataformas-css"') || html.includes('bp-msg'), 'U16: Etapa 54 (banner das plataformas) intacta');
ok(html.includes('id="oportunidadesHoje"'), 'U17: Etapa 57 (Radar) intacta');
ok(conta(html, 'data-v2-recolher') >= 16, 'U18: Etapa 55 (botões de voltar do painel) intacta', String(conta(html, 'data-v2-recolher')));

// ---------- 5) navegador (servidor local = o pacote) ----------
const MIME = { '.html': 'text/html', '.mp4': 'video/mp4', '.jpg': 'image/jpeg', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const arq = path.join(RAIZ, p);
  if (!arq.startsWith(RAIZ) || !fs.existsSync(arq) || fs.statSync(arq).isDirectory()) { res.writeHead(404); res.end(); return; }
  const total = fs.statSync(arq).size;
  res.writeHead(200, { 'Content-Type': MIME[path.extname(arq)] || 'application/octet-stream', 'Content-Length': total, 'Accept-Ranges': 'bytes' });
  fs.createReadStream(arq).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ args: ['--no-sandbox'] });

async function novaPagina(largura) {
  const page = await browser.newPage();
  const erros = [];
  page.on('pageerror', (e) => { if (!/Failed to fetch|NetworkError/i.test(String(e))) erros.push(String(e)); });
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|fonts\.g|Failed to load resource|ERR_/i.test(m.text())) erros.push(m.text()); });
  const pedidosVideo = { n: 0 };
  page.on('request', (r) => { if (r.url().includes('tutorial.mp4') || r.url().includes('/tutorial/')) pedidosVideo.n++; });
  await page.setViewport({ width: largura, height: 844 });
  await page.goto(base + '/desafios/profissoes.html', { waitUntil: 'load', timeout: 60000 });
  await esperar(900);
  return { page, erros, pedidosVideo };
}

for (const largura of [320, 360, 390, 1280, 1440]) {
  const { page, erros, pedidosVideo } = await novaPagina(largura);
  const m = await page.evaluate(() => ({
    rolX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    videos: document.querySelectorAll('video').length,
    temAssista: !!document.getElementById('btnAssistaTutorial'),
    temSlot: !!document.getElementById('tutorialSlotCartao'),
  }));
  ok(m.rolX <= 0, `U19-${largura}: sem rolagem horizontal`, `excesso=${m.rolX}`);
  ok(m.videos === 0 && !m.temAssista && !m.temSlot, `U20-${largura}: sem player, sem botão ASSISTA, sem slot no DOM`);
  ok(pedidosVideo.n === 0, `U21-${largura}: nenhum pedido ao tutorial`, String(pedidosVideo.n));
  ok(erros.length === 0, `U22-${largura}: sem erros de página/console`, erros.slice(0, 2).join(' | '));
  await page.close();
}
{
  // Abrir o cartão "Como funciona" NÃO monta vídeo nenhum.
  const { page, erros, pedidosVideo } = await novaPagina(390);
  await page.click('[data-v2-cartao="como-funciona"]');
  await esperar(700);
  const m = await page.evaluate(() => {
    const c = document.getElementById('v2-c-como-funciona');
    return { aberto: !!c && !c.hidden, videos: document.querySelectorAll('video').length, passos: !!c && c.innerText.includes('É simples, em 3 passos:') };
  });
  ok(m.aberto && m.passos, 'U23: cartão Como funciona abre com os 3 passos');
  ok(m.videos === 0, 'U24: abrir o Como funciona não monta vídeo');
  ok(pedidosVideo.n === 0, 'U25: nenhum pedido ao tutorial com o cartão aberto', String(pedidosVideo.n));
  ok(erros.length === 0, 'U26: sem erros ao abrir o cartão', erros.slice(0, 2).join(' | '));
  await page.close();
}

await browser.close();
server.close();

console.log(`\nTOTAL: ${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
