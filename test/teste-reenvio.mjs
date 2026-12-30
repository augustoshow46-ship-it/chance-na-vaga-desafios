// Teste LOCAL da ETAPA 85 — SELO DE REENVIO (pedido do Augusto em
// 29 dez 2026): quem JÁ tinha currículo e envia de novo é
// recepcionado normalmente (mesmo código, arquivo substituído), e o
// painel mostra o alerta "já tinha currículo — enviou de novo".
// (1) _curriculo.salvarCurriculo grava totalEnvios/historicoEnvios
//     na meta quando já existia currículo do código;
// (2) listParticipants e lookupParticipant expõem `reenvio`;
// (3) a tela desenha o selo no cartão.
// TUDO fictício, KV em memória. Rode: node test/teste-reenvio.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = 'chave-teste-reenvio';

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const curriculo = require('../api/_curriculo.js');

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}

const aqui = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(aqui, '..');
const html = fs.readFileSync(path.join(RAIZ, 'painel', 'index.html'), 'utf8');
const versaoJson = JSON.parse(fs.readFileSync(path.join(RAIZ, 'painel', 'versao.json'), 'utf8'));
check('E1: versão 89.0 na página e no versao.json',
  html.includes("var VERSAO_PAINEL = '89.0'") && versaoJson.versao === '89.0');
check('E2: selo de reenvio na tela (tag reenvio + texto do alerta)',
  html.includes('tag reenvio') && html.includes('já tinha currículo — enviou de novo') && html.includes('Já tinha currículo com a gente'));

/* ---------- 1) o rastro na meta ---------- */
const buf = Buffer.from('curriculo ficticio de teste');
const meta1 = await curriculo.salvarCurriculo('12345678', buf, { nomeArquivo: 'cv1.pdf', tipo: 'pdf', enviadoEm: '2026-12-20T12:00:00.000Z', enviadoPor: 'participante', triagem: { status: 'verde', rotulo: 'Currículo ok', faltantes: [], sensiveis: [] }, dados: {} });
check('U1: primeiro envio NÃO marca reenvio (sem totalEnvios)', !meta1.totalEnvios, JSON.stringify(meta1.totalEnvios));
const meta2 = await curriculo.salvarCurriculo('12345678', buf, { nomeArquivo: 'cv2.pdf', tipo: 'pdf', enviadoEm: '2026-12-29T12:00:00.000Z', enviadoPor: 'participante', triagem: { status: 'verde', rotulo: 'Currículo ok', faltantes: [], sensiveis: [] }, dados: {} });
check('U2: segundo envio marca totalEnvios=2', meta2.totalEnvios === 2, JSON.stringify(meta2.totalEnvios));
check('U3: historicoEnvios guarda o envio anterior (data + arquivo)',
  Array.isArray(meta2.historicoEnvios) && meta2.historicoEnvios.length === 1 && meta2.historicoEnvios[0].em === '2026-12-20T12:00:00.000Z' && meta2.historicoEnvios[0].nomeArquivo === 'cv1.pdf',
  JSON.stringify(meta2.historicoEnvios));
const meta3 = await curriculo.salvarCurriculo('12345678', buf, { nomeArquivo: 'cv3.pdf', tipo: 'pdf', enviadoEm: '2026-12-29T13:00:00.000Z', enviadoPor: 'participante', triagem: { status: 'verde', rotulo: 'Currículo ok', faltantes: [], sensiveis: [] }, dados: {} });
check('U4: terceiro envio marca totalEnvios=3 e histórico com 2 entradas',
  meta3.totalEnvios === 3 && meta3.historicoEnvios.length === 2, JSON.stringify({ t: meta3.totalEnvios, h: meta3.historicoEnvios }));

/* ---------- 2) exposição no painel ---------- */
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
const USERS = [{ id: 'augusto', label: 'Augusto (admin)', role: 'admin', senha: 'Teste!Augusto#2026' }];
await painel('seedUsers', { users: USERS.map((u) => ({ id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha) })) }, process.env.PANEL_API_KEY);
await painel('syncParticipants', { records: [{ codigo: '12345678', nome: 'Reenvio Teste', celular: '11988887777', desafio: 'Desafio das Profissões', area: 'Vendas', vaga: '', data_hora: '29/12/2026 13:00:00', pontuacao: '900', acertos: '10', questoes_respondidas: '12', total_questoes: '15', nivel: 'Bom', detalhe: 'teste', origem: 'ferramenta' }] }, process.env.PANEL_API_KEY);
let r = await painel('login', { username: 'augusto', password: USERS[0].senha });
const tok = r.data.token;
check('S0: login do admin', Boolean(tok));
function cnpjTeste(base12) {
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const rr = s % 11; return rr < 2 ? 0 : 11 - rr; };
  return base12 + String(dig(base12)) + String(dig(base12 + dig(base12)));
}
r = await painel('saveIdentification', { nome: 'Augusto Teste', cargo: 'Admin', nomeFantasia: 'Empresa Teste', cnpj: cnpjTeste('112223330001'), centroCusto: 'Matriz', emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' }, null, tok);
check('S0b: identificação salva (portão das ações)', r.data.ok === true, JSON.stringify(r.data).slice(0, 160));
r = await painel('listParticipants', {}, null, tok);
const todos = [...(r.data.completos || []), ...(r.data.outros || [])];
const card = todos.find((c) => c.codigo === '12345678');
check('S1: listParticipants expõe reenvio {total:3, anteriorEm}',
  Boolean(card && card.reenvio && card.reenvio.total === 3 && card.reenvio.anteriorEm === '2026-12-29T12:00:00.000Z'),
  JSON.stringify(card && card.reenvio));
r = await painel('lookupParticipant', { codigo: '12345678' }, null, tok);
check('S2: lookupParticipant expõe reenvio no cartão',
  Boolean(r.data.participant && r.data.participant.reenvio && r.data.participant.reenvio.total === 3),
  JSON.stringify(r.data.participant && r.data.participant.reenvio));
// participante SEM reenvio: reenvio vem null (nada de selo falso)
await curriculo.salvarCurriculo('87654321', buf, { nomeArquivo: 'cv.pdf', tipo: 'pdf', enviadoEm: '2026-12-29T12:00:00.000Z', enviadoPor: 'participante', triagem: { status: 'verde', rotulo: 'Currículo ok', faltantes: [], sensiveis: [] }, dados: {} });
await painel('syncParticipants', { records: [{ codigo: '87654321', nome: 'Sem Reenvio', celular: '11988886666', desafio: 'Desafio das Profissões', area: 'Vendas', vaga: '', data_hora: '29/12/2026 12:00:00', pontuacao: '800', acertos: '9', questoes_respondidas: '12', total_questoes: '15', nivel: 'Bom', detalhe: 'teste', origem: 'ferramenta' }] }, process.env.PANEL_API_KEY);
r = await painel('lookupParticipant', { codigo: '87654321' }, null, tok);
check('S3: quem enviou uma vez só NÃO ganha selo (reenvio null)',
  r.data.participant && (r.data.participant.reenvio === null || r.data.participant.reenvio === undefined),
  JSON.stringify(r.data.participant && r.data.participant.reenvio));
server.close();

/* ---------- 3) o selo na tela ---------- */
function scriptMock() {
  window.fetch = async (url, opts) => {
    let body = {};
    try { body = JSON.parse((opts && opts.body) || '{}'); } catch (e) {}
    const a = body.action || '';
    const R = (obj) => ({ ok: true, status: 200, json: async () => obj, text: async () => JSON.stringify(obj) });
    if (a === 'login') return R({ ok: true, token: 'tok-teste', ident: { nome: 'Augusto Teste', nomeFantasia: 'L A Brasil', cnpj: '' }, label: 'Augusto (admin)' });
    if (a === 'me') return R({ ok: true, ident: { nome: 'Augusto Teste', nomeFantasia: 'L A Brasil', cnpj: '' }, label: 'Augusto (admin)', role: 'admin', temSenhaDiretoria: false, diretoriaDesbloqueada: false, canImportCurriculos: false });
    if (a === 'listParticipants') return R({ ok: true, completos: [{ codigo: '12345678', nome: 'Reenvio Teste', celular: '11988887777', area: 'Vendas', vaga: '', pontuacao: '900', data_hora: '29/12/2026 13:00:00', origem: 'ferramenta', completo: true, celularValidado: true, nomeDivergente: false, reenvio: { total: 3, anteriorEm: '2026-12-29T12:00:00.000Z' }, curriculoStatus: 'verde', curriculoRotulo: 'Currículo ok' }], outros: [], soParticiparam: [], soParticiparamTotal: 0 });
    if (a === 'listPendentes') return R({ ok: true, total: 0, itens: [] });
    if (a === 'resumoInicio') return R({ ok: true, contadores: { novos: 1, emAnalise: 0, entrevistas: 0, pendencias: 0, importados: 0 }, serieSemana: { dias: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'], recebidos: [0, 1, 0, 0, 0, 0, 0], avancaram: [0, 0, 0, 0, 0, 0, 0], importados: [0, 0, 0, 0, 0, 0, 0], semana: '28/12 a 03/01' }, filaTotal: 0, fila: [] });
    return R({ ok: true });
  };
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844 });
  await page.evaluateOnNewDocument(scriptMock);
  await page.goto('file://' + path.join(RAIZ, 'painel', 'index.html'), { waitUntil: 'load' });
  await esperar(400);
  await page.type('#usuario', 'augusto');
  await page.type('#senha', '000000');
  await page.click('#btn-entrar');
  await esperar(1500);
  // abre a aba de participantes onde o cartão aparece
  const achou = await page.evaluate(() => {
    const btns = [...document.querySelectorAll('button[data-aba]')];
    const b = btns.find((x) => /participantes/i.test(x.textContent)) || btns[1];
    if (b) b.click();
    return Boolean(b);
  });
  await esperar(1200);
  const texto = await page.evaluate(() => document.body.innerText);
  check('N1: o selo "já tinha currículo — enviou de novo (3 envios)" aparece no cartão da lista',
    achou && texto.includes('já tinha currículo — enviou de novo (3 envios)'), texto.slice(0, 300));
  await page.close();
} finally {
  await browser.close();
}

console.log(`\nTOTAL: ${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
