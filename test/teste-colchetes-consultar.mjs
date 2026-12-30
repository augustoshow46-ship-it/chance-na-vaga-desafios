// Teste LOCAL da ETAPA 73 — COLCHETES NA ABA CONSULTAR (pedido do
// Augusto em 28 dez 2026, depois de ver os próprios prints da aba:
// "guarda tudo dentro e tem só a manchete do que está lá dentro,
// para limpar essa poluição"). Os dois blocos de busca da Consultar
// (Pesquisar candidato / Pesquisar por proximidade) viram colchetes
// no padrão da Etapa 72. Prova:
// - ESTÁTICO: os 2 colchetes com as manchetes certas e as cores do
//   padrão (azul vivo / verde vivo); TODOS os campos, botões e
//   textos de sempre DENTRO dos corpos; os RESULTADOS (#resultado,
//   #cep-resultado, mapa) FORA dos corpos, logo abaixo; nenhum
//   colchete nasce aberto no HTML; CSS com reduced-motion; os
//   fluxos do Início (busca unificada e link do CEP) abrindo o
//   colchete certo.
// - NAVEGADOR (API simulada + voz simulada): entrar na Consultar
//   mostra só as manchetes (os dois recolhidos); abrir um recolhe
//   o outro; microfones da Etapa 61 presentes dentro dos corpos;
//   a busca por nome executa igual e o resultado aparece FORA do
//   colchete, com o colchete aberto; trocar de aba e voltar
//   recolhe os dois; sem rolagem horizontal a 390px e a 1280px.
// TUDO fictício. Rode: node test/teste-colchetes-consultar.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const ARQ = path.join(aqui, '..', 'painel', 'index.html');
const CAP_DIR = path.join(aqui, '..', '..', 'subida-colchetes-consultar-28dez', 'capturas');
fs.mkdirSync(CAP_DIR, { recursive: true });
const html = fs.readFileSync(ARQ, 'utf8');

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}
const conta = (s, t) => s.split(t).length - 1;
const idx = (t) => html.indexOf(t);

/* ================= ESTÁTICO ================= */
check('S1: os 2 colchetes da Consultar existem, um de cada tipo', conta(html, 'data-colchete-consulta="candidato"') === 1 && conta(html, 'data-colchete-consulta="proximidade"') === 1);
check('S2: manchetes exatas do pedido', html.includes('🔎 Pesquisar candidato <span class="col-seta">▾</span>') && html.includes('📍 Pesquisar por proximidade <span class="col-seta">▾</span>'));
check('S3: segundo colchete com o topo verde vivo do padrão', html.includes('class="cons-colchete col-verde" data-colchete-consulta="proximidade"'));
check('S4: nenhum colchete da Consultar nasce aberto no HTML (Etapa 88: agora são TRÊS — entrou o da Pesquisa avançada)', html.includes('<div class="cons-colchete" data-colchete-consulta="candidato">') && html.includes('<div class="cons-colchete col-verde" data-colchete-consulta="proximidade">') && html.includes('<div class="cons-colchete col-ambar" data-colchete-consulta="avancada">') && conta(html, 'class="cons-colchete-btn" type="button" aria-expanded="false"') === 3);
check('S5: CSS dos colchetes com as cores do padrão e reduced-motion', idx('<style id="consulta-colchetes-css">') > -1 && html.includes('.cons-colchete{') && html.includes('border-top:6px solid #2E7CF6') && html.includes('.cons-colchete.col-verde{ border-top-color:#22B573') && html.slice(idx('<style id="consulta-colchetes-css">'), idx('<style id="consulta-colchetes-css">') + 2000).includes('prefers-reduced-motion'));

// Campos e botões do bloco 1 DENTRO do corpo do colchete 1:
// todos entre a abertura do colchete e o #consulta-erro (que fica fora).
{
  const ini = idx('data-colchete-consulta="candidato"');
  const fim = idx('id="consulta-erro"');
  const dentro = ['id="busca-nome"', 'id="busca-celular"', 'id="codigo"', 'id="busca-cargo"', 'id="btn-pesquisar-tudo"', 'id="btn-consultar"', 'id="btn-consultar-celular"', 'id="btn-consultar-nome"', 'id="btn-consultar-cargo"'];
  check('S6: campos e botões da busca por candidato dentro do colchete 1', dentro.every((t) => idx(t) > ini && idx(t) < fim), dentro.filter((t) => !(idx(t) > ini && idx(t) < fim)).join(','));
  check('S7: #consulta-erro e #resultado fora do corpo (depois do colchete)', fim > ini && idx('id="resultado"') > fim);
}
// Campos e botões do bloco 2 DENTRO do corpo do colchete 2.
{
  const ini = idx('data-colchete-consulta="proximidade"');
  const fim = idx('id="cep-erro"');
  const dentro = ['id="cep-vaga"', 'id="cep-cargo"', 'id="cep-raios"', 'id="cep-raio"', 'id="btn-buscar-cep"'];
  check('S8: campos e botões da busca por proximidade dentro do colchete 2', dentro.every((t) => idx(t) > ini && idx(t) < fim), dentro.filter((t) => !(idx(t) > ini && idx(t) < fim)).join(','));
  check('S9: #cep-erro, mapa e #cep-resultado fora do corpo', fim > ini && idx('id="cep-mapa-wrap"') > fim && idx('id="cep-resultado"') > fim);
}
check('S10: textos explicativos de sempre preservados dentro dos colchetes', ['Um cartão só para achar a pessoa', 'Pesquisa interna da empresa — o candidato não vê esta busca', 'Passo 1 — CEP da vaga', 'Passo 2 (opcional) — Cargo ou profissão', 'Passo 3 — Escolha o raio de moradia do candidato'].every((t) => html.includes(t)));
check('S11: JS dos colchetes: um por vez, recolhe na troca de aba, abertura programática', html.includes('window.abrirColcheteConsulta') && html.includes('window.recolherColchetesConsulta') && html.includes("querySelectorAll('button[data-aba]')"));
check('S12: fluxos do Início abrem o colchete certo ao chegar na Consultar', conta(html, "abrirColcheteConsulta('candidato')") === 2 && conta(html, "abrirColcheteConsulta('proximidade')") === 1);
check('S13: cartão Participantes e a lista ficam fora dos colchetes, como hoje', idx('<h2>Participantes</h2>') > idx('id="cep-resultado"') && idx('id="lista"') > idx('<h2>Participantes</h2>'));

/* ================= NAVEGADOR (API + voz simuladas) ================= */
function scriptMock() {
  window.__apiLog = [];
  // Voz simulada: sem ela, os botões de microfone nem nascem
  // (Etapa 61) — aqui eles precisam existir dentro dos colchetes.
  class FakeSR { start() {} stop() {} }
  try { Object.defineProperty(window, 'webkitSpeechRecognition', { value: FakeSR, configurable: true, writable: true }); } catch (e) {}
  try { Object.defineProperty(window, 'SpeechRecognition', { value: FakeSR, configurable: true, writable: true }); } catch (e) {}
  window.fetch = async (url, opts) => {
    let body = {};
    try { body = JSON.parse((opts && opts.body) || '{}'); } catch (e) {}
    const a = body.action || '';
    window.__apiLog.push(a);
    const R = (obj) => ({ ok: true, status: 200, json: async () => obj, text: async () => JSON.stringify(obj) });
    if (a === 'login') return R({ ok: true, token: 'tok-teste', ident: { nome: 'Recrutador Teste', nomeFantasia: 'Empresa Teste', cnpj: '' }, label: 'Recrutador' });
    if (a === 'me') return R({ ok: true, ident: { nome: 'Recrutador Teste', nomeFantasia: 'Empresa Teste', cnpj: '' }, label: 'Recrutador', role: 'recruiter', temSenhaDiretoria: false, diretoriaDesbloqueada: false, canImportCurriculos: false });
    if (a === 'listParticipants') return R({ ok: true, completos: [], outros: [], soParticiparam: [], soParticiparamTotal: 0 });
    if (a === 'resumoInicio') return R({ ok: true, contadores: { novos: 0, emAnalise: 0, entrevistas: 0, pendencias: 0 }, serieSemana: { dias: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex'], recebidos: [0, 0, 0, 0, 0], avancaram: [0, 0, 0, 0, 0], semana: '28/12 a 01/01' }, filaTotal: 0, fila: [] });
    if (a === 'buscarPorNome') return R({ ok: true, participantes: [
      { codigo: '90000001', nome: 'Maria Colchete Teste', celular: '11987650001', scoreCandidato: null },
      { codigo: '90000002', nome: 'Maria Segunda Teste', celular: '11987650002', scoreCandidato: null },
    ], importados: [] });
    return R({ ok: true });
  };
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
async function novaPagina(largura, altura) {
  const page = await browser.newPage();
  await page.setViewport({ width: largura, height: altura });
  await page.evaluateOnNewDocument(scriptMock);
  await page.goto('file://' + ARQ, { waitUntil: 'load' });
  await esperar(400);
  await page.type('#usuario', 'danilo');
  await page.type('#senha', '000000');
  await page.click('#btn-entrar');
  await esperar(1300);
  return page;
}
const estadoColchetes = () => [...document.querySelectorAll('[data-colchete-consulta]')].map((c) => ({
  aberto: c.classList.contains('aberto'),
  corpoVisivel: c.querySelector('.cons-colchete-corpo').offsetParent !== null,
  aria: c.querySelector('.cons-colchete-btn').getAttribute('aria-expanded'),
}));
try {
  { // 390 retrato: o comportamento completo
    const page = await novaPagina(390, 844);
    await page.evaluate(() => { document.querySelector('button[data-aba="consulta"]').click(); });
    await esperar(400);
    let est = await page.evaluate(estadoColchetes);
    check('N1: ao entrar na Consultar, os TRÊS colchetes estão recolhidos (só as manchetes)', est.length === 3 && est.every((e) => !e.aberto && !e.corpoVisivel && e.aria === 'false'), JSON.stringify(est));
    const manchetes = await page.evaluate(() => [...document.querySelectorAll('.cons-colchete-btn')].map((b) => ({ texto: b.textContent.trim(), visivel: b.offsetParent !== null })));
    check('N2: as três manchetes visíveis', manchetes.length === 3 && manchetes.every((m) => m.visivel) && manchetes[0].texto.includes('Pesquisar candidato') && manchetes[1].texto.includes('Pesquisar por proximidade') && manchetes[2].texto.includes('Pesquisa avançada'), JSON.stringify(manchetes));
    await page.screenshot({ path: path.join(CAP_DIR, 'teste-consultar-recolhida-390.png'), fullPage: true });
    // abre o 1º
    await page.evaluate(() => { document.querySelectorAll('.cons-colchete-btn')[0].click(); });
    await esperar(250);
    est = await page.evaluate(estadoColchetes);
    check('N3: abrir o 1º colchete mostra os campos e mantém o 2º recolhido', est[0].aberto && est[0].corpoVisivel && !est[1].aberto, JSON.stringify(est));
    const campos1 = await page.evaluate(() => {
      const corpo = document.querySelector('[data-colchete-consulta="candidato"] .cons-colchete-corpo');
      const ids = ['busca-nome', 'busca-celular', 'codigo', 'busca-cargo', 'btn-pesquisar-tudo'];
      return {
        todosDentro: ids.every((id) => corpo.contains(document.getElementById(id))),
        algumVisivel: document.getElementById('busca-nome').offsetParent !== null,
        mics: corpo.querySelectorAll('.btn-mic').length,
      };
    });
    check('N4: campos e botão Pesquisar dentro do corpo do colchete 1, visíveis', campos1.todosDentro && campos1.algumVisivel, JSON.stringify(campos1));
    check('N5: microfones da Etapa 61 presentes dentro do colchete 1', campos1.mics >= 4, `mics=${campos1.mics}`);
    // busca por nome executa igual, resultado FORA do colchete
    await page.type('#busca-nome', 'Maria');
    await page.click('#btn-pesquisar-tudo');
    await esperar(700);
    const busca = await page.evaluate(() => {
      const r = document.getElementById('resultado');
      return {
        chamouApi: window.__apiLog.includes('buscarPorNome'),
        texto: r.textContent,
        foraDoCorpo: r.closest('.cons-colchete-corpo') === null,
        resultadoVisivel: r.offsetParent !== null && r.textContent.includes('Maria Colchete Teste'),
        colcheteSegueAberto: document.querySelector('[data-colchete-consulta="candidato"]').classList.contains('aberto'),
      };
    });
    check('N6: busca por nome chamou a API de sempre e listou os achados', busca.chamouApi && busca.texto.includes('Maria Segunda Teste'), busca.texto.slice(0, 80));
    check('N7: resultado aparece FORA do corpo do colchete, visível, e o colchete segue aberto', busca.foraDoCorpo && busca.resultadoVisivel && busca.colcheteSegueAberto, JSON.stringify({ fora: busca.foraDoCorpo, vis: busca.resultadoVisivel, aberto: busca.colcheteSegueAberto }));
    // abre o 2º → o 1º recolhe sozinho
    await page.evaluate(() => { document.querySelectorAll('.cons-colchete-btn')[1].click(); });
    await esperar(250);
    est = await page.evaluate(estadoColchetes);
    const campos2 = await page.evaluate(() => {
      const corpo = document.querySelector('[data-colchete-consulta="proximidade"] .cons-colchete-corpo');
      const ids = ['cep-vaga', 'cep-cargo', 'cep-raio', 'btn-buscar-cep'];
      return { todosDentro: ids.every((id) => corpo.contains(document.getElementById(id))), mics: corpo.querySelectorAll('.btn-mic').length, raios: corpo.querySelectorAll('#cep-raios button').length };
    });
    check('N8: abrir o 2º colchete recolhe o 1º sozinho (um por vez)', !est[0].aberto && est[1].aberto && est[1].corpoVisivel, JSON.stringify(est));
    check('N9: campos do Passo 1–3 dentro do corpo do colchete 2, com microfone e raios', campos2.todosDentro && campos2.mics >= 1 && campos2.raios === 9, JSON.stringify(campos2));
    await page.screenshot({ path: path.join(CAP_DIR, 'teste-consultar-proximidade-aberta-390.png'), fullPage: true });
    // trocar de aba e voltar recolhe os dois
    await page.evaluate(() => { document.querySelector('button[data-aba="curriculos"]').click(); });
    await esperar(300);
    await page.evaluate(() => { document.querySelector('button[data-aba="consulta"]').click(); });
    await esperar(400);
    est = await page.evaluate(estadoColchetes);
    check('N10: trocar de aba e voltar recolhe os colchetes', est.every((e) => !e.aberto && !e.corpoVisivel), JSON.stringify(est));
    const semX = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    check('N11: sem rolagem horizontal a 390px', semX);
    await page.close();
  }
  { // 1280 desktop: mesmo comportamento
    const page = await novaPagina(1280, 900);
    await page.evaluate(() => { document.querySelector('button[data-aba="consulta"]').click(); });
    await esperar(400);
    let est = await page.evaluate(estadoColchetes);
    check('N12: no desktop, a Consultar também abre com todos recolhidos', est.every((e) => !e.aberto), JSON.stringify(est));
    await page.evaluate(() => { document.querySelectorAll('.cons-colchete-btn')[0].click(); });
    await esperar(250);
    est = await page.evaluate(estadoColchetes);
    const semX = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    check('N13: no desktop, abrir o colchete funciona e não há rolagem horizontal', est[0].aberto && est[0].corpoVisivel && semX, JSON.stringify(est));
    await page.close();
  }
} finally {
  await browser.close();
}
console.log(`\n${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
