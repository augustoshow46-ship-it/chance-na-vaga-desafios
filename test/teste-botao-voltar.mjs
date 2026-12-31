// Teste do BOTÃO DE VOLTAR EM TODAS AS TELAS — ETAPA 55 (25 dez 2026).
// Ordem do Augusto às 23:53: algumas telas tinham o botão de voltar,
// outras não; a pessoa com pressa ficava perdida (ex.: está na janela
// 6 e quer voltar ao painel pra escolher a 2; está no meio do envio e
// desiste — "não quero enviar agora"). Ele pediu o botão DESTACADO,
// "uma coisinha ali piscando, indicando: voltar ao painel, a página
// anterior ou principal", em TODOS os cantinhos. O teste trava:
//   1. profissoes: as 8 janelas com voltar no TOPO e no FIM (16
//      botões data-v2-recolher), rótulo único "⬆ Voltar ao painel
//      principal", estilo destacado (azul da casa cheio) com pulsação
//      suave temporária (5 ciclos) desligada em reduced-motion.
//   2. profissoes: fim da Ajuda e segurança com "⬆ Voltar ao painel
//      principal" que fecha a Ajuda; telas do Desafio e da Simulação
//      EM ANDAMENTO com saída pro painel (timers desligados, como o
//      botão irmão "Mudar as regras").
//   3. participante: envio com voltar no topo e no fim; Área com
//      "⬅ Voltar" no Passo 2 e no Passo 3 (volta ao Passo 1 SEM
//      apagar o que foi digitado) e "⬆ Voltar ao painel principal"
//      no fim da consulta e na tela de resultado.
//   4. Comportamento em navegador: voltar fecha a janela e mostra o
//      painel; trocar de janela e voltar NÃO apaga as escolhas do
//      Desafio; sair do quiz/simulador no meio volta à tela inicial
//      com as escolhas intactas; Ajuda abre e fecha pelo botão novo.
// Rode: node test/teste-botao-voltar.mjs
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const ARQ_P = path.join(aqui, '..', 'desafios', 'profissoes.html');
const ARQ_A = path.join(aqui, '..', 'participante', 'index.html');
const prof = fs.readFileSync(ARQ_P, 'utf8');
const part = fs.readFileSync(ARQ_A, 'utf8');
let pass = 0, fail = 0;
const ok = (c, nome, extra = '') => { if (c) { pass++; console.log('PASS', nome); } else { fail++; console.log('FAIL', nome, extra); } };
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const contar = (h, t) => h.split(t).length - 1;
const entre = (h, a, b) => { const i = h.indexOf(a); const j = h.indexOf(b, i + 1); return i > -1 && j > i ? h.slice(i, j) : ''; };

/* ---------- profissoes: estático ---------- */
ok(prof.includes('<style id="botao-voltar-css">'), 'P1 camada de estilo do botão de voltar presente');
const cssP = entre(prof, '<style id="botao-voltar-css">', '</style>');
ok(cssP.includes('.v2-btn-recolher{ background:#174B83'), 'P2 recolher destacado na cor da casa cheia (#174B83)');
ok(cssP.includes('@keyframes voltarPulso') && cssP.includes('animation:voltarPulso 1.6s ease-in-out 5'), 'P3 pulsação suave temporária (5 ciclos)');
ok(/prefers-reduced-motion: reduce\)\{\s*\.v2-btn-recolher, \.bv-voltar\{ animation:none; \}/.test(cssP), 'P4 pulsação desligada com reduced-motion');
ok(contar(prof, 'data-v2-recolher>') === 16, 'P5 dezesseis botões de voltar nas janelas (topo + fim)', String(contar(prof, 'data-v2-recolher>')));
ok(contar(prof, 'data-v2-recolher>⬆ Voltar ao painel principal</button>') === 16, 'P6 rótulo único nos 16: "⬆ Voltar ao painel principal"');
ok(!prof.includes('>↑ Recolher e voltar ao painel</button>'), 'P7 nenhum botão visível com o rótulo antigo (só resta a menção em comentário de código)');
for (const c of ['candidaturas', 'vagas', 'desafio', 'simular', 'profissoes', 'radar', 'maga', 'como-funciona']) {
  const seg = entre(prof, `id="v2-c-${c}"`, c === 'como-funciona' ? 'id="v4Gerais"' : `id="v2-c-`);
  // o segmento vai até a próxima janela (ou o fim da expansão)
  ok(contar(seg, 'data-v2-recolher>') >= 1, `P8 janela ${c} tem botão de voltar`, String(contar(seg, 'data-v2-recolher>')));
}
const janelas = prof.slice(prof.indexOf('id="v2Expansao"'), prof.indexOf('id="v4Gerais"'));
ok(contar(janelas, 'v2-btn-recolher-topo') === 8, 'P9 as 8 janelas têm o botão também no TOPO', String(contar(janelas, 'v2-btn-recolher-topo')));
const iAjuda = prof.indexOf('id="v4Ajuda"');
const iPlay = prof.indexOf('id="screen-play"');
ok(prof.indexOf('id="v4BtnVoltarAjuda"') > iAjuda && prof.indexOf('id="v4BtnVoltarAjuda"') < iPlay, 'P10 fim da Ajuda com o botão de voltar dela');
ok(entre(prof, 'id="screen-play"', 'id="screen-result"').includes('id="btnQuizSair"'), 'P11 Desafio em andamento (screen-play) tem a saída pro painel');
ok(entre(prof, 'id="screen-sim-play"', 'id="screen-sim-result"').includes('id="btnSimSair"'), 'P12 Simulação em andamento (screen-sim-play) tem a saída pro painel');
ok(prof.includes('$("btnQuizSair")') && prof.includes('$("btnSimSair")'), 'P13 fiação das duas saídas presente');
ok(prof.includes('clearInterval(clockTimer); clearInterval(qTimer); show("screen-setup")'), 'P14 a saída do quiz desliga os timers (padrão do botão irmão)');
ok(prof.includes("getElementById('v4BtnVoltarAjuda')"), 'P15 fiação do voltar da Ajuda presente');

/* ---------- participante: estático ---------- */
ok(part.includes('<style id="botao-voltar-css">') && part.includes('<script id="botao-voltar-js">'), 'A1 camadas de estilo e de fiação presentes');
const cssA = entre(part, '<style id="botao-voltar-css">', '</style>');
ok(cssA.includes('.btn-voltar{') && cssA.includes('background:var(--azul)') && cssA.includes('animation:voltarPulsoP 1.6s ease-in-out 5'), 'A2 pílula destacada na cor da casa, com pulsação temporária');
ok(/prefers-reduced-motion: reduce\)\{\s*\.btn-voltar\{ animation:none; \}/.test(cssA), 'A3 pulsação desligada com reduced-motion');
ok(!part.includes('id="env-btn-voltar-topo"'), 'A4 envio: tela LIMPA sem voltar no topo (reconstrução visual 29 dez — desenho aprovado não tem botão voltar na tela de envio)');
ok(!part.includes('id="env-btn-voltar-fim"'), 'A5 envio: tela LIMPA sem voltar no fim (reconstrução visual 29 dez — no lugar, o link discreto de acompanhar)');
ok(entre(part, 'id="passo-2"', 'id="passo-3"').includes('id="btn-voltar-passo2"'), 'A6 Área: Passo 2 tem o "⬅ Voltar"');
ok(entre(part, 'id="passo-3"', 'id="tela-resultado"').includes('id="btn-voltar-passo3"'), 'A7 Área: Passo 3 tem o "⬅ Voltar"');
// ETAPA 104 (31 dez 2026, ordem do Augusto): o voltar do Passo 2
// virou "⬅ Corrigir o número" (é a opção de corrigir o celular sem
// perder o restante); o do Passo 3 segue "⬅ Voltar". Os DOIS
// botões de voltar continuam existindo, um por passo.
ok(contar(part, '>⬅ Voltar</button>') === 1 && contar(part, '>⬅ Corrigir o número</button>') === 1, 'A8 rótulos dos voltar: "⬅ Corrigir o número" (Passo 2, Etapa 104) e "⬅ Voltar" (Passo 3)');
ok(contar(part, 'class="btn-voltar"') === 4, 'A9 quatro controles .btn-voltar (consulta + resultado + 2 botões de passo — os 2 do envio saíram na tela limpa de 29 dez)', String(contar(part, 'class="btn-voltar"')));
ok(contar(part, 'href="/desafios/profissoes.html">⬆ Voltar ao painel principal</a>') === 2, 'A10 dois links "⬆ Voltar ao painel principal" (consulta + resultado — os do envio saíram na tela limpa de 29 dez)');

/* ---------- navegador: profissoes ---------- */
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const erros = [];
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => { if (!String(e).includes('Failed to fetch')) erros.push('profissoes: ' + e.message); });
  await page.setViewport({ width: 390, height: 844 });
  await page.goto('file://' + ARQ_P, { waitUntil: 'load' });
  await esperar(400);

  // B1: janela 6 (Radar) — o exemplo dele — voltar pelo botão do TOPO
  await page.click('[data-v2-cartao="radar"]');
  await esperar(250);
  let st = await page.evaluate(() => ({
    aberta: !document.getElementById('v2Expansao').hidden,
    topoVisivel: document.querySelector('#v2-c-radar .v2-btn-recolher-topo').getBoundingClientRect().height > 0,
  }));
  ok(st.aberta && st.topoVisivel, 'B1 janela do Radar aberta com o voltar do topo visível', JSON.stringify(st));
  await page.click('#v2-c-radar .v2-btn-recolher-topo');
  await esperar(350);
  st = await page.evaluate(() => ({
    fechada: document.getElementById('v2Expansao').hidden,
    painelVisivel: document.getElementById('v2Painel').getBoundingClientRect().height > 0,
  }));
  ok(st.fechada && st.painelVisivel, 'B2 voltar do topo fecha a janela e mostra o painel', JSON.stringify(st));

  // B3: escolhas do Desafio sobrevivem à troca de janela e à volta
  await page.click('[data-v2-cartao="desafio"]');
  await esperar(250);
  await page.evaluate(() => {
    document.querySelector('#segDiff [data-v="medio"]').click();
    document.querySelector('#segCount [data-v="15"]').click();
  });
  await page.click('[data-v2-cartao="profissoes"]');
  await esperar(250);
  await page.click('[data-v2-cartao="desafio"]');
  await esperar(250);
  st = await page.evaluate(() => ({
    diff: document.querySelector('#segDiff [data-v="medio"]').classList.contains('sel'),
    count: document.querySelector('#segCount [data-v="15"]').classList.contains('sel'),
  }));
  ok(st.diff && st.count, 'B3 escolhas do Desafio intactas após trocar de janela e voltar', JSON.stringify(st));

  // B4: Ajuda abre e fecha pelo botão novo do fim
  await page.click('#v2-c-desafio [data-v2-recolher]');
  await esperar(300);
  await page.evaluate(() => document.getElementById('v4BtnAjuda').scrollIntoView({ block: 'center' }));
  await page.click('#v4BtnAjuda');
  await esperar(250);
  st = await page.evaluate(() => ({ ajudaAberta: !document.getElementById('v4Ajuda').hidden }));
  ok(st.ajudaAberta, 'B4a Ajuda aberta pelo acesso discreto');
  await page.evaluate(() => document.getElementById('v4BtnVoltarAjuda').scrollIntoView({ block: 'center' }));
  await page.click('#v4BtnVoltarAjuda');
  await esperar(350);
  st = await page.evaluate(() => ({ ajudaFechada: document.getElementById('v4Ajuda').hidden }));
  ok(st.ajudaFechada, 'B4b o voltar do fim da Ajuda fecha a Ajuda', JSON.stringify(st));

  // B5: sair do Desafio NO MEIO da partida volta à tela inicial, escolhas intactas
  await page.click('[data-v2-cartao="desafio"]');
  await esperar(250);
  await page.evaluate(() => document.getElementById('btnStart').scrollIntoView({ block: 'center' }));
  await page.click('#btnStart');
  await esperar(600);
  st = await page.evaluate(() => ({
    jogando: !document.getElementById('screen-play').classList.contains('hidden'),
    sairVisivel: document.getElementById('btnQuizSair').getBoundingClientRect().height > 0,
  }));
  ok(st.jogando && st.sairVisivel, 'B5a partida em andamento com a saída visível', JSON.stringify(st));
  await page.click('#btnQuizSair');
  await esperar(400);
  st = await page.evaluate(() => ({
    inicial: !document.getElementById('screen-setup').classList.contains('hidden'),
    playFora: document.getElementById('screen-play').classList.contains('hidden'),
    diff: document.querySelector('#segDiff [data-v="medio"]').classList.contains('sel'),
  }));
  ok(st.inicial && st.playFora && st.diff, 'B5b sair no meio volta à tela inicial SEM perder as escolhas', JSON.stringify(st));

  // B6: sair da Simulação NO MEIO volta à tela inicial
  await page.click('[data-v2-cartao="simular"]');
  await esperar(250);
  await page.click('#btnSimOpen');
  await esperar(300);
  await page.evaluate(() => {
    const b = document.querySelector('#simAreas button');
    if (b) b.click();
  });
  await esperar(200);
  await page.click('#btnSimStart');
  await esperar(600);
  st = await page.evaluate(() => ({
    simulando: !document.getElementById('screen-sim-play').classList.contains('hidden'),
    sairVisivel: document.getElementById('btnSimSair').getBoundingClientRect().height > 0,
  }));
  ok(st.simulando && st.sairVisivel, 'B6a simulação em andamento com a saída visível', JSON.stringify(st));
  await page.click('#btnSimSair');
  await esperar(400);
  st = await page.evaluate(() => ({
    inicial: !document.getElementById('screen-setup').classList.contains('hidden'),
    simFora: document.getElementById('screen-sim-play').classList.contains('hidden'),
  }));
  ok(st.inicial && st.simFora, 'B6b sair da simulação no meio volta à tela inicial', JSON.stringify(st));

  // B7: sem rolagem lateral a 390px, com janela aberta
  await page.click('[data-v2-cartao="desafio"]');
  await esperar(250);
  st = await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth }));
  ok(st.overflow <= 0, 'B7 sem rolagem lateral a 390px', JSON.stringify(st));
  await page.close();

  /* ---------- navegador: participante ---------- */
  const page2 = await browser.newPage();
  await page2.setViewport({ width: 390, height: 844 });
  await page2.goto('file://' + ARQ_A, { waitUntil: 'load' });
  await esperar(400);
  st = await page2.evaluate(() => {
    const a = document.getElementById('consulta-btn-voltar');
    return { existe: !!a, href: a ? a.getAttribute('href') : '', rotulo: a ? a.textContent.trim() : '' };
  });
  ok(st.existe && st.href === '/desafios/profissoes.html' && st.rotulo.includes('Voltar ao painel principal'), 'B8 Área: fim da consulta com o voltar ao painel pro endereço certo', JSON.stringify(st));

  // B9: "⬅ Voltar" do Passo 2 volta ao Passo 1 sem apagar o digitado
  st = await page2.evaluate(() => {
    document.getElementById('celular').value = '11999998888';
    document.getElementById('codigo-entrada').value = '12345678';
    document.getElementById('passo-1').classList.add('escondido');
    document.getElementById('passo-2').classList.remove('escondido');
    document.getElementById('btn-voltar-passo2').click();
    return {
      p1: !document.getElementById('passo-1').classList.contains('escondido'),
      p2: document.getElementById('passo-2').classList.contains('escondido'),
      cel: document.getElementById('celular').value,
      cod: document.getElementById('codigo-entrada').value,
    };
  });
  ok(st.p1 && st.p2 && st.cel === '11999998888' && st.cod === '12345678', 'B9 ⬅ Voltar do Passo 2 volta ao Passo 1 SEM apagar o digitado', JSON.stringify(st));

  // B10: "⬅ Voltar" do Passo 3 idem
  st = await page2.evaluate(() => {
    document.getElementById('passo-1').classList.add('escondido');
    document.getElementById('passo-3').classList.remove('escondido');
    document.getElementById('btn-voltar-passo3').click();
    return {
      p1: !document.getElementById('passo-1').classList.contains('escondido'),
      p3: document.getElementById('passo-3').classList.contains('escondido'),
      cel: document.getElementById('celular').value,
    };
  });
  ok(st.p1 && st.p3 && st.cel === '11999998888', 'B10 ⬅ Voltar do Passo 3 volta ao Passo 1 SEM apagar o digitado', JSON.stringify(st));

  // B11: tela de envio LIMPA (29 dez): sem os voltar, com a faixa da Maga e o link de acompanhar
  await page2.goto('file://' + ARQ_A + '?ir=enviar', { waitUntil: 'load' });
  await esperar(500);
  st = await page2.evaluate(() => {
    return {
      envioVisivel: !document.getElementById('tela-envio').classList.contains('escondido'),
      topo: !!document.getElementById('env-btn-voltar-topo'),
      fim: !!document.getElementById('env-btn-voltar-fim'),
      faixaMaga: !!document.getElementById('env-ajuda-maga'),
      linkAcompanhar: !!document.getElementById('env-link-acompanhar'),
      modoLimpo: document.body.classList.contains('modo-envio-limpo'),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
  ok(st.envioVisivel && !st.topo && !st.fim && st.faixaMaga && st.linkAcompanhar && st.modoLimpo && st.overflow <= 0, 'B11 envio aberto em tela limpa: sem voltar, com faixa da Maga + link acompanhar, sem rolagem lateral', JSON.stringify(st));
  await page2.close();
} finally {
  await browser.close();
}
ok(erros.length === 0, 'B12 zero erros de JS na página do Desafio', erros.join(' | '));

console.log(`== teste-botao-voltar: ${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
