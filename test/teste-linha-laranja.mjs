// Teste LOCAL da ETAPA 83 — LINHA LARANJA DOS IMPORTADOS no gráfico
// "Movimento de Candidatos" (pedido do Augusto em 29 dez 2026, prévia
// aprovada previa-grafico-com-a-linha-laranja-importados):
// (1) servidor: serieSemana ganha o campo NOVO `importados` (contadores
//     por dia panel:impserie:dia:*); o backfill único conta os dias a
//     partir do importadoEm REAL das metas e ativa a série; importação
//     nova depois da ativação soma +1 no dia (INCR do fluxo oficial);
//     backfill rodado de novo NÃO reconta;
// (2) cliente: terceira linha LARANJA (#E85D04) com régua PRÓPRIA,
//     legenda tocável liga/desliga as três linhas, toque num dia mostra
//     os TRÊS números, e a curva laranja não mergulha abaixo da base.
// TUDO fictício, KV em memória. Rode: node test/teste-linha-laranja.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = 'chave-teste-linha-laranja';

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}

const aqui = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(aqui, '..');
const html = fs.readFileSync(path.join(RAIZ, 'painel', 'index.html'), 'utf8');
const panelJs = fs.readFileSync(path.join(RAIZ, 'api', 'panel.js'), 'utf8');
const versaoJson = JSON.parse(fs.readFileSync(path.join(RAIZ, 'painel', 'versao.json'), 'utf8'));

/* ================= ESTÁTICO ================= */
check('E1: versão 92.0 na página e no versao.json',
  html.includes("var VERSAO_PAINEL = '92.0'") && versaoJson.versao === '92.0');
check('E2: linha laranja no SVG (stroke #E85D04, classe graf-linha-imp)',
  html.includes('graf-linha-imp" fill="none" stroke="#E85D04" stroke-width="2.5"'));
check('E3: legenda com os TRÊS botões tocáveis (rec/av/imp, aria-pressed)',
  html.includes('id="graf-leg-rec"') && html.includes('id="graf-leg-av"') && html.includes('id="graf-leg-imp"'));
check('E4: régua própria da laranja (maxImp) + caminho travado na base',
  html.includes('var maxImp = 1;') && html.includes('function grafCaminhoTravado(pts)') && html.includes('grafPontos(s.imp, maxImp)'));
check('E5: detalhe do dia (grafico-detalhe + áreas de toque graf-hit)',
  html.includes('id="grafico-detalhe"') && html.includes('graf-hit') && html.includes('function grafMostrarDia(i)'));
check('E6: servidor — campo importados na serieSemana + contadores por dia',
  panelJs.includes('importados: serieImportados') && panelJs.includes("const IMP_SERIE_PREFIXO = 'panel:impserie:dia:'"));
check('E7: servidor — backfill + INCR nos dois fluxos que gravam importado',
  panelJs.includes("case 'backfillSerieImportados'") && (panelJs.match(/await registrarImportadoNaSerie\(\);/g) || []).length === 2);

/* ================= SERVIDOR (KV local) ================= */
const server = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    try { req.body = raw ? JSON.parse(raw) : {}; } catch { req.body = {}; }
    return panel(req, res);
  });
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
async function painel(action, extra = {}, key = null, token = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (key) headers['x-panel-key'] = key;
  const resp = await fetch(`${base}/api/panel`, { method: 'POST', headers, body: JSON.stringify({ action, ...(token ? { token } : {}), ...extra }) });
  return { status: resp.status, data: await resp.json().catch(() => ({})) };
}
function cnpjTeste(base12) {
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return base12 + String(dig(base12)) + String(dig(base12 + dig(base12)));
}
const USERS = [{ id: 'augusto', label: 'Augusto (admin)', role: 'admin', senha: 'Teste!Augusto#2026', senha2: '24681357' }];
await painel('seedUsers', { users: USERS.map((u) => ({ id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha), dirHash: panel.hashPassword(u.senha2) })) }, process.env.PANEL_API_KEY);
let r = await painel('login', { username: 'augusto', password: USERS[0].senha });
const tok = r.data.token;
check('S0: login do admin', Boolean(tok));
r = await painel('saveIdentification', { nome: 'Augusto Teste', cargo: 'Admin', nomeFantasia: 'Empresa Teste', cnpj: cnpjTeste('112223330001'), centroCusto: 'Matriz', senha2: USERS[0].senha2, emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' }, null, tok);
check('S0b: identificação salva', r.data.ok === true, JSON.stringify(r.data).slice(0, 200));
r = await painel('unlockDiretoria', { senha2: USERS[0].senha2 }, null, tok);
check('S0c: unlockDiretoria com a segunda senha', r.data.ok === true, JSON.stringify(r.data).slice(0, 200));

// Metas importadas FICTÍCIAS já no KV: 3 na segunda da semana passada
// (fora da janela), 5 num dia desta semana e 2 em outro dia desta
// semana — pelos carimbos REAIS importadoEm.
const kv = globalThis.__panelLocalKv;
const semear = (chave, valor) => kv.set(chave, { value: typeof valor === 'string' ? valor : JSON.stringify(valor), exp: null });
const lerKv = (chave) => { const it = kv.get(chave); return it ? it.value : null; };
function diaChaveSP(ts) {
  const partes = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(ts));
  const g = {}; for (const p of partes) g[p.type] = p.value;
  return `${g.year}-${g.month}-${g.day}`;
}
function chavesSemanaSP() {
  const hoje = diaChaveSP(Date.now());
  const m = hoje.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const baseT = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const dow = new Date(baseT).getUTCDay();
  const segunda = baseT - ((dow + 6) % 7) * 86400000;
  const out = [];
  for (let i = 0; i < 7; i++) { const d = new Date(segunda + i * 86400000); out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`); }
  return out;
}
const semana = chavesSemanaSP();
const isoDoDia = (chave, horaUtc) => `${chave}T${horaUtc}:00:00.000Z`;
const ids = [];
function semearImportado(id, importadoEm) {
  ids.push(id);
  semear(`panel:cvimpmeta:${id}`, { id, codigo: 'IMP-90' + id.slice(-2), importadoEm, guardadoEm: importadoEm, dados: { nome: 'Teste ' + id, celular: '11999990000' } });
}
// dia índice 1 desta semana: 5 importados; dia índice 3: 2 importados;
// semana passada (segunda -7d): 3 importados (fora da janela de 7 dias)
for (let i = 0; i < 5; i++) semearImportado('imp-t83-a' + i, isoDoDia(semana[1], 15));
for (let i = 0; i < 2; i++) semearImportado('imp-t83-b' + i, isoDoDia(semana[3], 15));
const semanaPassada = (() => { const d = new Date(semana[0] + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - 7); return diaChaveSP(d.getTime()); })();
for (let i = 0; i < 3; i++) semearImportado('imp-t83-c' + i, isoDoDia(semanaPassada, 15));
kv.set('panel:cvimp:index', { __set: true, members: new Set(ids), exp: null });

// Antes do backfill: a série vem zerada (campo presente, sem inventar).
r = await painel('resumoInicio', {}, null, tok);
check('S1: resumoInicio traz serieSemana.importados (7 dias) zerada antes do backfill',
  r.data.ok && Array.isArray(r.data.serieSemana.importados) && r.data.serieSemana.importados.length === 7 && r.data.serieSemana.importados.every((v) => v === 0),
  JSON.stringify(r.data.serieSemana || {}));

// Backfill: iniciar → varrer → fechar → pronto
r = await painel('backfillSerieImportados', {}, null, tok);
check('S2: backfill inicia a varredura com o total do índice', r.data.ok && r.data.fase === 'varrendo' && r.data.total === 10, JSON.stringify(r.data));
let guarda = 0;
while (r.data.fase === 'varrendo' && guarda++ < 10) r = await painel('backfillSerieImportados', {}, null, tok);
if (r.data.fase === 'fechar') r = await painel('backfillSerieImportados', {}, null, tok);
check('S3: backfill fecha e ativa a série', r.data.ok && r.data.fase === 'pronto', JSON.stringify(r.data).slice(0, 200));
check('S4: contadores por dia gravados (dia1=5, dia3=2, semana passada=3)',
  lerKv('panel:impserie:dia:' + semana[1]) === '5' && lerKv('panel:impserie:dia:' + semana[3]) === '2' && lerKv('panel:impserie:dia:' + semanaPassada) === '3',
  `d1=${lerKv('panel:impserie:dia:' + semana[1])} d3=${lerKv('panel:impserie:dia:' + semana[3])} passada=${lerKv('panel:impserie:dia:' + semanaPassada)}`);
check('S5: série ativa marcada', Boolean(lerKv('panel:impserie:ativa')));
r = await painel('resumoInicio', {}, null, tok);
const esperado = [0, 5, 0, 2, 0, 0, 0];
check('S6: serieSemana.importados = [0,5,0,2,0,0,0] (só esta semana)',
  JSON.stringify(r.data.serieSemana.importados) === JSON.stringify(esperado), JSON.stringify(r.data.serieSemana.importados));

// Backfill de novo: NÃO reconta.
r = await painel('backfillSerieImportados', {}, null, tok);
check('S7: backfill repetido responde pronto sem tocar nos contadores',
  r.data.ok && r.data.fase === 'pronto' && lerKv('panel:impserie:dia:' + semana[1]) === '5');

// Importação NOVA pelo fluxo oficial: +1 no dia de hoje (SP).
const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6]);
r = await painel('importCurriculos', { arquivos: [{ nomeArquivo: 'Novo Teste.jpg', arquivoBase64: jpg.toString('base64') }] }, null, tok);
check('S8: importação pelo fluxo oficial funciona', r.data.ok && r.data.importados === 1, JSON.stringify(r.data).slice(0, 200));
const hojeChave = diaChaveSP(Date.now());
const hojeIdx = semana.indexOf(hojeChave);
r = await painel('resumoInicio', {}, null, tok);
check('S9: o dia de hoje somou +1 na série (INCR do fluxo)',
  hojeIdx >= 0 && r.data.serieSemana.importados[hojeIdx] === esperado[hojeIdx] + 1,
  `hoje=${hojeChave} idx=${hojeIdx} serie=${JSON.stringify(r.data.serieSemana.importados)}`);

// ETAPA 83.1 — RECONTAGEM: um registro que entrou DIRETO no índice
// (sem passar pelo fluxo, como os da janela do fechamento) é
// recuperado pela recontagem, que re-grava os contadores das metas.
{
  const antes = Number(lerKv('panel:impserie:dia:' + hojeChave)) || 0;
  semearImportado('imp-t83-perdido', isoDoDia(hojeChave, 16));
  kv.get('panel:cvimp:index').members.add('imp-t83-perdido');
  r = await painel('backfillSerieImportados', { recontar: true }, null, tok);
  check('S10: recontagem reinicia a varredura', r.data.ok && r.data.fase === 'varrendo' && r.data.recontagem === true, JSON.stringify(r.data));
  let guarda2 = 0;
  while (r.data.fase === 'varrendo' && guarda2++ < 10) r = await painel('backfillSerieImportados', {}, null, tok);
  if (r.data.fase === 'fechar') r = await painel('backfillSerieImportados', {}, null, tok);
  const depois = Number(lerKv('panel:impserie:dia:' + hojeChave)) || 0;
  check('S11: recontagem recupera o registro da janela (+1 no dia de hoje)',
    r.data.ok && r.data.fase === 'pronto' && depois === antes + 1, `antes=${antes} depois=${depois}`);
}

server.close();

/* ================= CLIENTE (navegador, série fictícia) ================= */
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
    if (a === 'resumoInicio') return R({ ok: true, contadores: { novos: 0, emAnalise: 0, entrevistas: 0, pendencias: 0, importados: 9989 }, serieSemana: { dias: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'], recebidos: [12, 18, 15, 21, 17, 24, 19], avancaram: [4, 7, 5, 9, 6, 10, 8], importados: [378, 0, 0, 0, 0, 0, 9989], semana: '28/12 a 03/01' }, filaTotal: 0, fila: [] });
    return R({ ok: true });
  };
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844 });
  await page.evaluateOnNewDocument(scriptMock);
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.goto('file://' + path.join(RAIZ, 'painel', 'index.html'), { waitUntil: 'load' });
  await esperar(400);
  await page.type('#usuario', 'augusto');
  await page.type('#senha', '000000');
  await page.click('#btn-entrar');
  await esperar(1600);
  const g = await page.evaluate(() => {
    const box = document.getElementById('grafico-linhas');
    const imp = document.querySelector('.graf-linha-imp');
    const pts = [...document.querySelectorAll('#grafico-linhas .graf-ponto')];
    const impPts = pts.slice(14);
    return {
      dataImp: box.getAttribute('data-imp'),
      corImp: imp && imp.getAttribute('stroke'),
      nPontos: pts.length,
      impY: impPts.map((c) => parseFloat(c.getAttribute('cy'))),
      dImp: imp && imp.getAttribute('d'),
    };
  });
  check('N1: data-imp com a série real fictícia (378,0,0,0,0,0,9989)', g.dataImp === '378,0,0,0,0,0,9989', g.dataImp);
  check('N2: linha laranja #E85D04 presente e 21 pontos (7 por linha)', g.corImp === '#E85D04' && g.nPontos === 21, `cor=${g.corImp} pontos=${g.nPontos}`);
  // Régua própria: os dias 0 (378) e 6 (9989) NÃO ficam os dois no topo;
  // o dia 6 (máximo da própria série) fica no topo e os dias zerados na base.
  check('N3: régua própria — dia do pico (9989) no topo e dias zerados rente à base (196)',
    g.impY[6] < 40 && g.impY[1] === 196 && g.impY[4] === 196, JSON.stringify(g.impY));
  const numsImp = (g.dImp.match(/-?\d+\.\d+/g) || []).map(Number);
  const ysImp = numsImp.filter((_, i) => i % 2 === 1);
  check('N4: a curva laranja nunca passa da base nem do topo (20 ≤ y ≤ 196)',
    ysImp.length >= 14 && ysImp.every((y) => y <= 196.1 && y >= 19.9),
    JSON.stringify(ysImp));
  // Toque no dia: clicar na coluna do dia 6 (hoje no mock = índice do dia atual;
  // usamos o dia 1, com os três números conhecidos)
  await page.evaluate(() => { document.querySelector('.graf-hit[data-dia="1"]').dispatchEvent(new MouseEvent('click', { bubbles: true })); });
  await esperar(150);
  const det = await page.evaluate(() => document.getElementById('grafico-detalhe').textContent);
  check('N5: toque no dia mostra os TRÊS números (Recebidos 18 · Avançaram 7 · Arquivo de Currículos 0)',
    det.includes('Recebidos 18') && det.includes('Avançaram 7') && det.includes('Arquivo de Currículos 0'), det);
  // Legenda: desligar a laranja some com a linha; religar traz de volta.
  await page.click('#graf-leg-imp');
  await esperar(120);
  const desligada = await page.evaluate(() => ({
    disp: document.querySelector('.graf-linha-imp').style.display,
    pressed: document.getElementById('graf-leg-imp').getAttribute('aria-pressed'),
  }));
  check('N6: legenda desliga a laranja (display none + aria-pressed false)',
    desligada.disp === 'none' && desligada.pressed === 'false', JSON.stringify(desligada));
  await page.click('#graf-leg-imp');
  await esperar(120);
  const religada = await page.evaluate(() => document.querySelector('.graf-linha-imp').style.display);
  check('N7: legenda religa a laranja', religada === '');
  await page.close();
} finally {
  await browser.close();
}

console.log(`\nTOTAL: ${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
