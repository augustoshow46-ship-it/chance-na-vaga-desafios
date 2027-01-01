// Teste LOCAL da ETAPA 82 — 5º QUADRADO: IMPORTADOS (desenho
// aprovado pelo Augusto em 29 dez 2026, Prévia A): na Início do
// painel, os 4 indicadores ficam um pouco MAIS FINOS e com as
// cores dos números MAIS FORTES (as da prévia), e entra o 5º
// quadrado IMPORTADOS (laranja forte, cara de botão, ≥44px):
// grade 3+2 no celular, 5 numa fileira no desktop. O número é o
// TOTAL AO VIVO de importados (campo importados do resumoInicio,
// mesmo universo da aba Importados) e o toque abre a aba
// Importados de sempre (lista com a paginação da Etapa 81).
// API: resumoInicio ganha contadores.importados pela cardinalidade
// do índice panel:cvimp:index (índice e metas nascem/morrem
// juntos) — ESTRITAMENTE ADITIVO.
// TUDO fictício. Rode: node test/teste-quinto-quadrado.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const ARQ = path.join(aqui, '..', 'painel', 'index.html');
const CAP_DIR = path.join(aqui, '..', '..', 'quinto-quadrado-29dez', 'capturas');
fs.mkdirSync(CAP_DIR, { recursive: true });
const html = fs.readFileSync(ARQ, 'utf8');
const apiJs = fs.readFileSync(path.join(aqui, '..', 'api', 'panel.js'), 'utf8');
const versaoJson = fs.readFileSync(path.join(aqui, '..', 'painel', 'versao.json'), 'utf8');

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}
const conta = (s, t) => s.split(t).length - 1;

/* ================= ESTÁTICO ================= */
check('S1: 5º quadrado existe uma única vez, com os ids da etapa',
  conta(html, 'id="btn-cont-importados"') === 1 && conta(html, 'id="cont-importados"') === 1 &&
  html.includes('class="inicio-contador importados"') && html.includes('<span class="rot">Importados</span>'));
check('S2: camada de CSS da etapa presente, com a grade 3+2 e as cores fortes da prévia',
  conta(html, 'id="etapa82-css"') === 1 &&
  html.includes('grid-template-columns:repeat(6, minmax(0,1fr))') &&
  ['#0057C8', '#BF7D00', '#00913F', '#D92D20', '#E85D04'].every((c) => html.includes(c)) &&
  html.includes('grid-template-columns:repeat(5, minmax(0,1fr))'));
check('S3: Início preenche o 5º número do resumoInicio e o toque abre a aba Importados',
  html.includes("mostrarTotalArquivo(el('cont-importados'), c.importados);") &&
  html.includes("el('btn-cont-importados').addEventListener('click', function () { irParaAba('importados'); });"));
check('S4: API — resumoInicio devolve contadores.importados pela cardinalidade do índice cvimp (aditivo)',
  apiJs.includes("const importadosIni = Number(await kvCmd(['SCARD', 'panel:cvimp:index'])) || 0;") &&
  apiJs.includes('pendencias: pendenciasIni, importados: importadosIni }'));
check('S5: versão 94.4 na página e no versao.json',
  html.includes("var VERSAO_PAINEL = '94.4'") && JSON.parse(versaoJson).versao === '94.4');
check('S6: os 4 quadrados de sempre seguem na grade, na ordem de sempre',
  html.indexOf('id="btn-cont-novos"') < html.indexOf('id="btn-cont-analise"') &&
  html.indexOf('id="btn-cont-analise"') < html.indexOf('id="btn-cont-entrevistas"') &&
  html.indexOf('id="btn-cont-entrevistas"') < html.indexOf('id="btn-cont-pendencias"') &&
  html.indexOf('id="btn-cont-pendencias"') < html.indexOf('id="btn-cont-importados"'));

/* ================= NAVEGADOR (API simulada) ================= */
function scriptMock() {
  window.__apiLog = [];
  const impItem = {
    id: 'imp-teste-1', codigo: 'IMP-9001', origem: 'importado', nomeArquivo: 'maria-teste.docx', tipo: 'docx',
    tamanhoBytes: 1500, paginas: 1, importadoEm: '2026-12-29T12:00:00.000Z',
    importadoPor: { userId: 'augusto', nome: 'luis', nomeFantasia: 'L A BRASIL', centroCusto: 'Paulista' },
    lote: 'lote-teste', status: 'amarelo', rotulo: '🟡 Corrigir', faltantes: [], sensiveis: [],
    dados: { nome: 'Maria Teste', celular: '11900000000', email: '', cep: '', cidade: 'São Paulo', uf: 'SP' },
    scoreCandidato: null,
  };
  window.fetch = async (url, opts) => {
    let body = {};
    try { body = JSON.parse((opts && opts.body) || '{}'); } catch (e) {}
    const a = body.action || '';
    window.__apiLog.push(a);
    const R = (obj) => ({ ok: true, status: 200, json: async () => obj, text: async () => JSON.stringify(obj) });
    if (a === 'login') return R({ ok: true, token: 'tok-teste', ident: { nome: 'Augusto Teste', nomeFantasia: 'L A Brasil', cnpj: '' }, label: 'Augusto (admin)' });
    if (a === 'me') return R({ ok: true, ident: { nome: 'Augusto Teste', nomeFantasia: 'L A Brasil', cnpj: '' }, label: 'Augusto (admin)', role: 'admin', temSenhaDiretoria: false, diretoriaDesbloqueada: false, canImportCurriculos: false });
    if (a === 'listParticipants') return R({ ok: true, completos: [], outros: [], soParticiparam: [], soParticiparamTotal: 0 });
    if (a === 'listPendentes') return R({ ok: true, total: 0, itens: [] });
    if (a === 'resumoInicio') return R({ ok: true, contadores: { novos: 1, emAnalise: 19, entrevistas: 0, pendencias: 0, importados: 4378 }, validacao: { recebidos: 20, validados: 1, pendentes: 19, semInfo: 0, percentual: 5 }, serieSemana: { dias: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'], recebidos: [3, 5, 2, 6, 4, 1, 0], avancaram: [1, 2, 0, 3, 2, 0, 0], semana: '28/12 a 03/01' }, filaTotal: 0, fila: [] });
    if (a === 'listCurriculosImportados') return R({ ok: true, contadores: { importados: 4378, varridos: 4378, verdes: 23, amarelos: 3534, orientar: 821, fotos: 0, naoLidos: 0 }, itens: [impItem], totalFiltrado: 1, canImportCurriculos: false });
    return R({ ok: true });
  };
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844 });
  await page.evaluateOnNewDocument(scriptMock);
  await page.goto('file://' + ARQ, { waitUntil: 'load' });
  await esperar(400);
  await page.type('#usuario', 'augusto');
  await page.type('#senha', '000000');
  await page.click('#btn-entrar');
  await esperar(1600);
  const info = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('#inicio-contadores .inicio-contador')];
    const r = cards.map((c) => { const b = c.getBoundingClientRect(); return { id: c.id, x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; });
    const numCor = (id) => getComputedStyle(document.querySelector('#' + id + ' .num')).color;
    return {
      n: cards.length, r,
      imp: document.getElementById('cont-importados').textContent,
      cores: [numCor('btn-cont-novos'), numCor('btn-cont-analise'), numCor('btn-cont-entrevistas'), numCor('btn-cont-pendencias'), numCor('btn-cont-importados')],
      semRolagemX: document.documentElement.scrollWidth <= window.innerWidth + 1,
    };
  });
  check('N1: 5 quadrados na grade, sem rolagem horizontal a 390px', info.n === 5 && info.semRolagemX, JSON.stringify(info.r));
  check('N2: grade 3+2 — 3 na primeira fileira (mesmo y) e 2 na segunda',
    info.r[0].y === info.r[1].y && info.r[1].y === info.r[2].y && info.r[3].y > info.r[0].y && info.r[3].y === info.r[4].y, JSON.stringify(info.r));
  check('N3: todos os quadrados tocáveis (≥44px de altura)', info.r.every((c) => c.h >= 44), JSON.stringify(info.r.map((c) => c.h)));
  check('N4: número do Importados vem do resumoInicio (4378, formatado 4.378 desde a Etapa 108)', info.imp === '4.378', `imp=${info.imp}`);
  check('N5: cores fortes da prévia aplicadas aos números',
    info.cores.join('|') === 'rgb(0, 87, 200)|rgb(191, 125, 0)|rgb(0, 145, 63)|rgb(217, 45, 32)|rgb(232, 93, 4)', info.cores.join('|'));
  await page.screenshot({ path: path.join(CAP_DIR, 'teste-inicio-5-quadrados-390.png') });
  await page.click('#btn-cont-importados');
  await esperar(1600);
  const aberto = await page.evaluate(() => ({
    abaImpVisivel: !document.getElementById('aba-importados').classList.contains('escondido'),
    inicioEscondido: document.getElementById('aba-inicio').classList.contains('escondido'),
    lista: document.getElementById('imp-lista').innerText.slice(0, 300),
    chamouLista: window.__apiLog.includes('listCurriculosImportados'),
  }));
  check('N6: toque no quadrado abre a aba Importados com a lista (e a origem de quem importou)',
    aberto.abaImpVisivel && aberto.inicioEscondido && aberto.chamouLista && aberto.lista.includes('Maria Teste') && aberto.lista.includes('L A BRASIL'),
    JSON.stringify(aberto).slice(0, 300));
  await page.screenshot({ path: path.join(CAP_DIR, 'teste-importados-aberta-390.png') });
  await page.close();

  const page2 = await browser.newPage();
  await page2.setViewport({ width: 1280, height: 900 });
  await page2.evaluateOnNewDocument(scriptMock);
  await page2.goto('file://' + ARQ, { waitUntil: 'load' });
  await esperar(400);
  await page2.type('#usuario', 'augusto');
  await page2.type('#senha', '000000');
  await page2.click('#btn-entrar');
  await esperar(1600);
  const desk = await page2.evaluate(() => {
    const cards = [...document.querySelectorAll('#inicio-contadores .inicio-contador')];
    const ys = cards.map((c) => Math.round(c.getBoundingClientRect().y));
    return { cols: getComputedStyle(document.getElementById('inicio-contadores')).gridTemplateColumns.split(' ').filter(Boolean).length, mesmaFileira: ys.every((y) => y === ys[0]) };
  });
  check('N7: desktop — 5 quadrados numa fileira só (5 colunas)', desk.cols === 5 && desk.mesmaFileira, JSON.stringify(desk));
  await page2.close();
} finally {
  await browser.close();
}
console.log(`\nTOTAL: ${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
