// Teste LOCAL da ETAPA 78.2 — GRÁFICO COM AS DUAS "COBRINHAS"
// (observação do jornalista Fábio, repassada pelo Augusto em
// 28 dez 2026): com recebidos == avançaram, as duas linhas ficavam
// exatamente sobrepostas e só a verde aparecia. Ajuste MÍNIMO no
// desenho/animação: (1) cada linha respira com frequência, fase e
// passo PRÓPRIOS (dessincronizadas); (2) a azul é desenhada
// PRIMEIRO e mais grossa (3.5px), a verde por cima (2.5px) — na
// coincidência, a borda azul aparece em volta da verde; (3) os
// pontos da azul são maiores (5.5) que os da verde (4.5), com
// pulsos em fases distintas. Os valores exibidos e os
// pontos-âncora seguem EXATAMENTE os reais da serieSemana.
// TUDO fictício. Rode: node test/teste-grafico-duas-cores.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(aqui, '..');
const ARQ = path.join(RAIZ, 'painel', 'index.html');
const html = fs.readFileSync(ARQ, 'utf8');
const versaoJson = fs.readFileSync(path.join(RAIZ, 'painel', 'versao.json'), 'utf8');

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}

/* ================= ESTÁTICO ================= */
check('E1: versão 84.0 na página e no versao.json',
  html.includes("var VERSAO_PAINEL = '84.0'") && JSON.parse(versaoJson).versao === '84.0');
const iRec = html.indexOf('graf-linha-rec');
const iAv = html.indexOf('graf-linha-av');
check('E2: azul (3.5px) desenhada ANTES da verde (2.5px) no SVG',
  iRec > -1 && iAv > iRec &&
  html.includes('graf-linha-rec" fill="none" stroke="#2E7CF6" stroke-width="3.5"') &&
  html.includes('graf-linha-av" fill="none" stroke="#22B573" stroke-width="2.5"'));
check('E3: respirações DESSINCRONIZADAS — parâmetros distintos por linha',
  html.includes('onda(GRAF77.rec, 1.15, 0, 3.6, 0.85)') &&
  html.includes('onda(GRAF77.av, 0.82, 2.4, 3.2, 0.6)') &&
  html.includes('function onda(pts, freq, fase, amp, passo)'));
check('E4: pontos — azul maior (5.5) atrás, verde (4.5) na frente',
  html.includes("grafPontosHtml(deRec, s.rec, s.dias, '#2E7CF6', 'recebidos', 5.5)") &&
  html.includes("grafPontosHtml(deAv, s.av, s.dias, '#22B573', 'avançaram', 4.5)"));
check('E5: sem regressões de desenho — nada de barras nem graf-oscila',
  !html.includes('graf-oscila') && !html.includes('graf-barra') && html.includes('function grafRespirar'));

/* ================= NAVEGADOR (série IGUAL: o caso do problema) ================= */
function scriptMock() {
  window.fetch = async (url, opts) => {
    let body = {};
    try { body = JSON.parse((opts && opts.body) || '{}'); } catch (e) {}
    const a = body.action || '';
    const R = (obj) => ({ ok: true, status: 200, json: async () => obj, text: async () => JSON.stringify(obj) });
    if (a === 'login') return R({ ok: true, token: 'tok-teste', ident: { nome: 'Augusto Teste', nomeFantasia: 'L A Brasil', cnpj: '' }, label: 'Augusto (admin)' });
    if (a === 'me') return R({ ok: true, ident: { nome: 'Augusto Teste', nomeFantasia: 'L A Brasil', cnpj: '' }, label: 'Augusto (admin)', role: 'admin', temSenhaDiretoria: false, diretoriaDesbloqueada: false, canImportCurriculos: false });
    if (a === 'listParticipants') return R({ ok: true, completos: [], outros: [], soParticiparam: [], soParticiparamTotal: 0 });
    if (a === 'listPendentes') return R({ ok: true, total: 0, itens: [] });
    // recebidos == avançaram em TODOS os dias (hoje, Seg: 4 e 4)
    if (a === 'resumoInicio') return R({ ok: true, contadores: { novos: 0, emAnalise: 19, entrevistas: 0, pendencias: 0 }, serieSemana: { dias: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'], recebidos: [4, 0, 0, 0, 0, 0, 0], avancaram: [4, 0, 0, 0, 0, 0, 0], semana: '28/12 a 03/01' }, filaTotal: 0, fila: [] });
    return R({ ok: true });
  };
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
async function novaPagina(reduzir) {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844 });
  await page.evaluateOnNewDocument(scriptMock);
  if (reduzir) await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.goto('file://' + ARQ, { waitUntil: 'load' });
  await esperar(400);
  await page.type('#usuario', 'augusto');
  await page.type('#senha', '000000');
  await page.click('#btn-entrar');
  await esperar(1600);
  return page;
}
const lerGraf = () => ({
  dRec: document.querySelector('.graf-linha-rec').getAttribute('d'),
  dAv: document.querySelector('.graf-linha-av').getAttribute('d'),
  rec: document.getElementById('grafico-linhas').getAttribute('data-rec'),
  av: document.getElementById('grafico-linhas').getAttribute('data-av'),
  wRec: document.querySelector('.graf-linha-rec').getAttribute('stroke-width'),
  wAv: document.querySelector('.graf-linha-av').getAttribute('stroke-width'),
  raios: [...document.querySelectorAll('#grafico-linhas .graf-ponto')].map((c) => parseFloat(c.getAttribute('r'))),
});
try {
  const page = await novaPagina(false);
  const amostras = [];
  for (let i = 0; i < 5; i++) { amostras.push(await page.evaluate(lerGraf)); await esperar(450); }
  const g0 = amostras[0];
  check('N1: valores exibidos são os REAIS e iguais (data-rec = data-av = 4,0,0,0,0,0,0)',
    g0.rec === '4,0,0,0,0,0,0' && g0.av === '4,0,0,0,0,0,0', `rec=${g0.rec} av=${g0.av}`);
  check('N2: espessuras no DOM — azul 3.5, verde 2.5', g0.wRec === '3.5' && g0.wAv === '2.5', `rec=${g0.wRec} av=${g0.wAv}`);
  check('N3: pontos da azul maiores que os da verde (médias dos raios)',
    g0.raios.length === 21 &&
    (g0.raios.slice(0, 7).reduce((a, b) => a + b, 0) / 7) > (g0.raios.slice(7, 14).reduce((a, b) => a + b, 0) / 7),
    JSON.stringify(g0.raios));
  const separadas = amostras.filter((g) => g.dRec !== g.dAv).length;
  check('N4: com valores IGUAIS, as linhas estão SEPARADAS na maior parte do ciclo (≥4 de 5 amostras)',
    separadas >= 4, `separadas=${separadas}/5`);
  const moveu = new Set(amostras.map((g) => g.dRec)).size > 1 && new Set(amostras.map((g) => g.dAv)).size > 1;
  check('N5: as DUAS linhas se movem com o tempo (d muda nas amostras)', moveu);
  await page.close();

  const pageRM = await novaPagina(true);
  const r1 = await pageRM.evaluate(lerGraf);
  await esperar(800);
  const r2 = await pageRM.evaluate(lerGraf);
  check('N6: reduced-motion — gráfico parado E linhas coincidentes nos valores reais (dRec = dAv, estático)',
    r1.dRec === r2.dRec && r1.dAv === r2.dAv && r1.dRec === r1.dAv && r1.rec === '4,0,0,0,0,0,0',
    `estatico=${r1.dRec === r2.dRec} coincide=${r1.dRec === r1.dAv}`);
  await pageRM.close();
} finally {
  await browser.close();
}

console.log(`\nTOTAL: ${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
