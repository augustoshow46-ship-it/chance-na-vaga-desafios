// Teste do TUTORIAL DENTRO DA FERRAMENTA — ETAPA 66 (26 dez 2026).
// Prévia aprovada pelo Augusto às 16:55 ("Aprovada — implanta o
// tutorial dentro da ferramenta", Space previa-tutorial-dentro-da-
// ferramenta). DUAS portas pro MESMO tutorial da Etapa 65 (o arquivo
// /tutorial/tutorial.mp4 é REUSADO — nada de duplicar o vídeo):
//   1. Botão "📺 ASSISTA: COMO ENVIAR SEU CURRÍCULO (2 MINUTINHOS)"
//      logo ACIMA do bloco verde de envio: abre um player 9:16
//      recolhível NO LUGAR (preload="none" — só baixa ao tocar) com
//      "✖ Fechar o vídeo".
//   2. O mesmo vídeo no TOPO do cartão "Como funciona", montado de
//      forma preguiçosa (só quando o cartão abre pela 1ª vez).
// O teste trava:
//   1. Os 7 ids novos, uma vez cada; o botão ANTES do bloco verde; o
//      slot DENTRO do cartão Como funciona, antes do colchete antigo.
//   2. O player do topo: controls/playsinline/preload="none"/poster/
//      source certos; o JS monta o do cartão preguiçoso e PAUSA os
//      dois ao fechar.
//   3. NENHUMA cópia do vídeo: um único tutorial.mp4 no pacote.
//   4. Linguagem dos textos novos: sem proibidos, sem promessa.
//   5. Sinais das etapas vizinhas intactos (banner 54, voltar 55,
//      Radar 57, instalar 58).
//   6. No navegador (servidor local = pacote): o vídeo NÃO baixa
//      antes do toque; campos preenchidos e área escolhida SOBREVIVEM
//      a abrir/fechar os DOIS players (sem recarregar); os dois
//      vídeos TOCAM (o tempo avança); fechar o cartão pausa o vídeo
//      dele; a regra da Etapa 52 segue valendo; o botão de instalar
//      segue abrindo a Ajuda; sem rolagem horizontal em
//      320/360/390/1280/1440.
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

// ---------- 1) ids e posições ----------
for (const idn of ['tutorial-dentro-css', 'tutorial-dentro-js', 'btnAssistaTutorial', 'tutorialTopo', 'videoTutorialTopo', 'btnFecharTutorialTopo', 'tutorialSlotCartao']) {
  ok(conta(html, `id="${idn}"`) === 1, `U1-${idn}: id novo uma única vez`);
}
ok(idx('id="btnAssistaTutorial"') > -1 && idx('id="btnAssistaTutorial"') < idx('<div class="ni-envio">'), 'U2: botão ASSISTA logo ACIMA do bloco verde de envio');
ok(idx('id="tutorialTopo"') < idx('<div class="ni-envio">'), 'U3: player do topo também acima do bloco verde');
ok(idx('<div class="ni-envio">') < idx('id="btnInstalarApp"') && idx('id="btnInstalarApp"') < idx('id="v2Painel"'), 'U4: instalar (58) segue abaixo do envio e antes do painel');
ok(idx('id="v2-c-como-funciona"') < idx('id="tutorialSlotCartao"') && idx('id="tutorialSlotCartao"') < idx('id="btnFoldComoFunciona"'), 'U5: slot do vídeo no TOPO do cartão Como funciona (antes do colchete antigo)');

// ---------- 2) o player do topo e o JS ----------
const tagVideo = (/<video[^>]*id="videoTutorialTopo"[^>]*>/.exec(html) || [''])[0];
ok(/controls/.test(tagVideo) && /playsinline/.test(tagVideo), 'U6: player do topo com controls e playsinline', tagVideo);
ok(/preload="none"/.test(tagVideo), 'U7: player do topo com preload="none" (não pesa a página)');
ok(/poster="\/tutorial\/poster\.jpg"/.test(tagVideo), 'U8: player do topo com o poster da Etapa 65');
ok(html.includes('<source src="/tutorial/tutorial.mp4" type="video/mp4"'), 'U9: source do topo aponta pro vídeo da Etapa 65');
const jsIni = html.indexOf('<script id="tutorial-dentro-js">');
const js = html.slice(jsIni, html.indexOf('</script>', jsIni));
ok(js.includes("document.createElement('video')") && js.includes("videoTutorialCartao"), 'U10: o vídeo do cartão é montado em tempo de execução (preguiçoso)');
ok(js.includes('MutationObserver') && js.includes("attributeFilter: ['hidden']"), 'U11: a montagem observa a abertura do cartão');
ok((js.match(/\.pause\(\)/g) || []).length >= 2, 'U12: fechar pausa (topo no ✖ e cartão ao recolher)');
ok(js.includes("v.preload = 'none'") && js.includes("'/tutorial/tutorial.mp4'") && js.includes("'/tutorial/poster.jpg'"), 'U13: o vídeo do cartão usa o MESMO arquivo e poster, com preload none');

// ---------- 3) nada de duplicar o vídeo ----------
ok(conta(html, '/tutorial/tutorial.mp4') === 2, 'U14: exatamente 2 referências ao vídeo (topo + JS do cartão)');
ok(conta(html, '/tutorial/poster.jpg') === 2, 'U15: exatamente 2 referências ao poster');
ok(!fs.existsSync(path.join(RAIZ, 'desafios', 'tutorial.mp4')), 'U16: nenhuma cópia do vídeo dentro de desafios/');
ok(fs.existsSync(path.join(RAIZ, 'tutorial', 'tutorial.mp4')), 'U17: o vídeo original segue em tutorial/ (Etapa 65)');

// ---------- 4) linguagem dos textos novos ----------
const novos = ['ASSISTA: COMO ENVIAR SEU CURRÍCULO (2 MINUTINHOS)', 'O vídeo ensina a enviar o currículo e a acompanhar a sua candidatura — sem sair desta página.', '✖ Fechar o vídeo', 'Assista ao tutorial (2 minutinhos): ele ensina a enviar o currículo e a acompanhar a sua candidatura.'];
for (const t of novos) ok(html.includes(t), `U18: texto novo presente: "${t.slice(0, 42)}…"`);
ok(!/jogos?|jogar|prioridade|fila/i.test(novos.join(' ')), 'U19: textos novos sem proibidos');
ok(!/garantimos|garantia de emprego|emprego garantido/i.test(novos.join(' ')), 'U20: textos novos sem promessa de emprego');

// ---------- 5) vizinhas intactas ----------
ok(html.includes('id="btnInstalarApp"') && html.includes('id="icone-app-js"'), 'U21: Etapa 58 (instalar) intacta');
ok(html.includes('bp-nome bp-casa') && html.includes('id="banner-plataformas-css"') || html.includes('bp-msg'), 'U22: Etapa 54 (banner das plataformas) intacta');
ok(html.includes('id="oportunidadesHoje"'), 'U23: Etapa 57 (Radar) intacta');
ok(conta(html, 'data-v2-recolher') >= 16, 'U24: Etapa 55 (botões de voltar do painel) intacta', String(conta(html, 'data-v2-recolher')));

// ---------- 6) navegador (servidor local = o pacote) ----------
const MIME = { '.html': 'text/html', '.mp4': 'video/mp4', '.jpg': 'image/jpeg', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.js': 'text/javascript', '.css': 'text/css' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const arq = path.join(RAIZ, p);
  if (!arq.startsWith(RAIZ) || !fs.existsSync(arq) || fs.statSync(arq).isDirectory()) { res.writeHead(404); res.end(); return; }
  const total = fs.statSync(arq).size;
  const range = req.headers.range;
  if (range && MIME[path.extname(arq)] === 'video/mp4') {
    const m = /bytes=(\d+)-(\d*)/.exec(range);
    const ini = parseInt(m[1], 10);
    const fim = m[2] ? parseInt(m[2], 10) : total - 1;
    res.writeHead(206, { 'Content-Type': 'video/mp4', 'Content-Range': `bytes ${ini}-${fim}/${total}`, 'Accept-Ranges': 'bytes', 'Content-Length': fim - ini + 1 });
    fs.createReadStream(arq, { start: ini, end: fim }).pipe(res);
    return;
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(arq)] || 'application/octet-stream', 'Content-Length': total, 'Accept-Ranges': 'bytes' });
  fs.createReadStream(arq).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });

async function novaPagina(largura) {
  const page = await browser.newPage();
  const erros = [];
  page.on('pageerror', (e) => { if (!/Failed to fetch|NetworkError/i.test(String(e))) erros.push(String(e)); });
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|fonts\.g|Failed to load resource|ERR_/i.test(m.text())) erros.push(m.text()); });
  const pedidosVideo = { n: 0 };
  page.on('request', (r) => { if (r.url().includes('tutorial.mp4')) pedidosVideo.n++; });
  await page.setViewport({ width: largura, height: 844 });
  await page.goto(base + '/desafios/profissoes.html', { waitUntil: 'load', timeout: 60000 });
  await esperar(900);
  return { page, erros, pedidosVideo };
}

{
  const { page, erros, pedidosVideo } = await novaPagina(390);
  const ini = await page.evaluate(() => {
    const b = document.getElementById('btnAssistaTutorial');
    const w = document.getElementById('tutorialTopo');
    const r = b.getBoundingClientRect();
    return { visivel: r.width > 0 && r.height >= 48, wrapFechado: w.hidden, semVideoNoCartao: !document.getElementById('videoTutorialCartao') };
  });
  ok(ini.visivel, 'U25-390: botão ASSISTA visível, alvo >= 48px');
  ok(ini.wrapFechado, 'U26-390: player do topo começa recolhido');
  ok(ini.semVideoNoCartao, 'U27-390: vídeo do cartão NÃO montado antes de abrir o cartão (preguiçoso)');
  ok(pedidosVideo.n === 0, 'U28-390: o vídeo NÃO baixa antes de qualquer toque (preload none)', String(pedidosVideo.n));

  // preenche campos e escolhe uma área (como um candidato de verdade)
  await page.click('[data-v2-cartao="vagas"]');
  await esperar(250);
  await page.type('#v3VagaCargo', 'entregador');
  await page.type('#v3VagaCidade', 'São Paulo');
  await page.click('[data-v2-cartao="desafio"]');
  await esperar(250);
  await page.click('#btnFoldArea');
  await esperar(250);
  await page.type('#areaBusca', 'vendas');
  await esperar(400);
  await page.evaluate(() => { const c = document.querySelector('#areaGrid .acard'); if (c) c.click(); });
  await esperar(300);
  await page.evaluate(() => { const b = document.querySelector('#segCount button[data-v="10"]'); if (b) b.click(); });
  const preenchido = await page.evaluate(() => ({
    cargo: document.getElementById('v3VagaCargo').value,
    cidade: document.getElementById('v3VagaCidade').value,
    busca: document.getElementById('areaBusca').value,
    areaAberta: !!document.querySelector('#areaGrid .acard.open'),
    areaInfo: document.getElementById('areaInfo').innerText.includes('Dicas para se dar bem'),
    partida: !!document.querySelector('#segCount button[data-v="10"].sel'),
  }));
  ok(preenchido.cargo === 'entregador' && preenchido.cidade === 'São Paulo' && preenchido.busca === 'vendas', 'U29: campos preenchidos antes da prova dos players', JSON.stringify(preenchido));
  ok(preenchido.areaAberta && preenchido.areaInfo && preenchido.partida, 'U30: área escolhida e partida de 10 marcada antes da prova');
  await page.evaluate(() => { window.__tut66 = 'vivo'; });
  const urlAntes = page.url();

  // player do topo: abre e TOCA
  await page.evaluate(() => document.getElementById('btnAssistaTutorial').scrollIntoView({ block: 'center' }));
  await page.click('#btnAssistaTutorial');
  await esperar(600);
  const tocando = await page.evaluate(async () => {
    const v = document.getElementById('videoTutorialTopo');
    const t0 = v.currentTime;
    await new Promise((r) => setTimeout(r, 2600));
    return { aberto: !document.getElementById('tutorialTopo').hidden, t0, t1: v.currentTime, paused: v.paused, largura: v.videoWidth };
  });
  ok(tocando.aberto, 'U31: tocar no ASSISTA abre o player no lugar');
  ok(tocando.t1 > tocando.t0 + 1.2 && !tocando.paused, 'U32: o vídeo do topo TOCA (o tempo avança)', JSON.stringify(tocando));
  ok(pedidosVideo.n >= 1, 'U33: o vídeo só baixou DEPOIS do toque', String(pedidosVideo.n));
  await page.screenshot({ path: path.join(aqui, '..', '..', 'subida-tutorial-dentro-26dez', 'capturas', 'local-player-topo-390.png') });

  // fecha pelo ✖: recolhe e pausa
  await page.click('#btnFecharTutorialTopo');
  await esperar(300);
  const fechado = await page.evaluate(() => ({ wrap: document.getElementById('tutorialTopo').hidden, paused: document.getElementById('videoTutorialTopo').paused, aria: document.getElementById('btnAssistaTutorial').getAttribute('aria-expanded') }));
  ok(fechado.wrap && fechado.paused && fechado.aria === 'false', 'U34: ✖ Fechar recolhe o player e pausa o vídeo');

  // cartão Como funciona: abre, monta o vídeo, TOCA; regra da Etapa 52
  await page.evaluate(() => document.getElementById('v2Painel').scrollIntoView({ block: 'start' }));
  await page.click('[data-v2-cartao="como-funciona"]');
  await esperar(600);
  const cartao = await page.evaluate(async () => {
    const v = document.getElementById('videoTutorialCartao');
    const slot = document.getElementById('tutorialSlotCartao');
    const fold = document.getElementById('btnFoldComoFunciona');
    const gerais = document.getElementById('v4Gerais');
    let avanco = null;
    if (v) {
      await v.play();
      const t0 = v.currentTime;
      await new Promise((r) => setTimeout(r, 2600));
      avanco = { t0, t1: v.currentTime, paused: v.paused };
    }
    return {
      montou: !!v,
      slotAntesDoFold: !!slot && !!fold && slot.getBoundingClientRect().top < fold.getBoundingClientRect().top,
      geraisEscondidos: !!gerais && gerais.hidden,
      avanco,
    };
  });
  ok(cartao.montou, 'U35: abrir o Como funciona MONTA o vídeo no topo do cartão');
  ok(cartao.slotAntesDoFold, 'U36: no cartão, o vídeo fica no topo (antes do colchete antigo)');
  ok(cartao.avanco && cartao.avanco.t1 > cartao.avanco.t0 + 1.2 && !cartao.avanco.paused, 'U37: o vídeo do cartão também TOCA', JSON.stringify(cartao.avanco));
  ok(cartao.geraisEscondidos, 'U38: Etapa 52 valendo — com o cartão aberto, os informes gerais escondem');
  await page.screenshot({ path: path.join(aqui, '..', '..', 'subida-tutorial-dentro-26dez', 'capturas', 'local-cartao-como-funciona-390.png') });

  // fecha o cartão: pausa o vídeo dele e devolve os gerais
  await page.click('[data-v2-cartao="como-funciona"]');
  await esperar(400);
  const recolhido = await page.evaluate(() => ({
    conteudoFechado: document.getElementById('v2-c-como-funciona').hidden,
    videoPausado: document.getElementById('videoTutorialCartao').paused,
    geraisDeVolta: !document.getElementById('v4Gerais').hidden,
  }));
  ok(recolhido.conteudoFechado && recolhido.videoPausado, 'U39: recolher o cartão PAUSA o vídeo dele (nada de som vazando)');
  ok(recolhido.geraisDeVolta, 'U40: fechou tudo, os informes gerais voltam');

  // NADA se apagou
  const depois = await page.evaluate(() => ({
    cargo: document.getElementById('v3VagaCargo').value,
    cidade: document.getElementById('v3VagaCidade').value,
    busca: document.getElementById('areaBusca').value,
    areaAberta: !!document.querySelector('#areaGrid .acard.open'),
    partida: !!document.querySelector('#segCount button[data-v="10"].sel'),
    marcador: window.__tut66,
  }));
  ok(depois.cargo === 'entregador' && depois.cidade === 'São Paulo' && depois.busca === 'vendas', 'U41: campos preenchidos SOBREVIVEM a abrir/fechar os dois players', JSON.stringify(depois));
  ok(depois.areaAberta && depois.partida, 'U42: a área escolhida e a partida SOBREVIVEM');
  ok(depois.marcador === 'vivo' && page.url() === urlAntes, 'U43: a página NÃO recarregou em nenhum momento');
  ok(erros.length === 0, 'U44-390: sem erros de página/console na jornada', erros.slice(0, 2).join(' | '));
  await page.close();
}

{
  // botão de instalar segue funcionando. Dois olhares honestos:
  // (a) neste harness HTTP (localhost = contexto seguro, página
  // instalável) o navegador oferece o convite nativo e o clique segue
  // o caminho do prompt da Etapa 58, sem erro — comportamento IDÊNTICO
  // nos bytes de ANTES da etapa (provado no debug da etapa);
  // (b) no harness file:// (o mesmo do teste-icone-app I39, onde o
  // prompt nativo não existe), o clique abre a Ajuda com o bloquinho.
  const { page, erros } = await novaPagina(390);
  await page.evaluate(() => document.getElementById('btnInstalarApp').scrollIntoView({ block: 'center' }));
  await page.click('#btnInstalarApp');
  await esperar(500);
  ok(erros.length === 0, 'U45a: clique no instalar (58) sem erro de página/console', erros.slice(0, 2).join(' | '));
  await page.close();
  const paginaArquivo = await browser.newPage();
  await paginaArquivo.setViewport({ width: 390, height: 844 });
  await paginaArquivo.goto('file://' + ARQ, { waitUntil: 'load' });
  await esperar(700);
  await paginaArquivo.evaluate(() => document.getElementById('btnInstalarApp').scrollIntoView({ block: 'center' }));
  await paginaArquivo.click('#btnInstalarApp');
  await esperar(700);
  const ajuda = await paginaArquivo.evaluate(() => ({ aberta: !document.getElementById('v4Ajuda').hidden, bloco: !!document.getElementById('cardInstalarApp') }));
  ok(ajuda.aberta && ajuda.bloco, 'U45b: sem prompt nativo, o instalar (58) segue abrindo a Ajuda com o bloquinho');
  await paginaArquivo.close();
}

for (const largura of [320, 360, 1280, 1440]) {
  const { page, erros } = await novaPagina(largura);
  const m = await page.evaluate(() => {
    const b = document.getElementById('btnAssistaTutorial');
    const r = b.getBoundingClientRect();
    return { rolX: document.documentElement.scrollWidth - document.documentElement.clientWidth, h: r.height };
  });
  ok(m.rolX <= 0, `U46-${largura}: sem rolagem horizontal`, `excesso=${m.rolX}`);
  ok(m.h >= 48, `U47-${largura}: botão ASSISTA com alvo >= 48px`, String(m.h));
  ok(erros.length === 0, `U48-${largura}: sem erros de página/console`, erros.slice(0, 2).join(' | '));
  await page.close();
}

await browser.close();
server.close();

console.log(`\nTOTAL: ${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
