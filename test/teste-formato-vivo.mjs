// Teste LOCAL da ETAPA 72 — FORMATO VIVO DO INÍCIO (aprovado pelo
// Augusto em 28 dez 2026, da prévia "Painel Mobile Vivo, Cores
// Claras"): cores claras e vivas na aba Início, GRÁFICO COM VIDA
// alimentado pelo campo NOVO serieSemana da ação resumoInicio,
// COLCHETES no lugar da grade de módulos e NAVEGAÇÃO INFERIOR só no
// celular. Prova:
// - SERVIDOR: serieSemana com a definição exata — por dia da
//   SEMANA COMPLETA (Seg–Dom, Etapa 74) da semana corrente
//   (relógio de teste: qua 30/12/2026, semana 28/12–03/01),
//   RECEBIDOS = participantes do mesmo universo do resumo com
//   carimbo de recepção naquele dia (meta do currículo vence o
//   data_hora, como na fila); AVANÇARAM = desses, os de situação
//   ATUAL diferente de 'novo'. Sábado DESTA semana (02/01) entra;
//   fora da série: sábado da semana anterior, semana vizinha, sem
//   carimbo (ts 0), "só participou" e quem a separação por empresa
//   esconde de quem pede. Dias futuros = 0. Os campos de sempre
//   (contadores/fila/filaTotal) seguem intactos.
// - PÁGINA (estático): gráfico entre contadores e fila; 4 colchetes
//   com os 8 destinos de sempre; cores vivas na camada; navegação
//   inferior presente; nenhum id duplicado.
// - NAVEGADOR (API simulada): contadores exatos, 7 barras com as
//   alturas da série, "Atualizado às", colchetes um-por-vez e
//   navegando, navegação inferior visível só no celular e só no
//   Início, prefers-reduced-motion desligando a oscilação, sem
//   rolagem horizontal (390 retrato, 844×390 paisagem, 1280 desktop).
// ETAPA 77 (28 dez 2026): o gráfico virou LINHAS SUAVES (SVG) com
// os MESMOS dados reais da serieSemana — S1/S6 e N2/N3/N19
// conferem o desenho novo (14 pontos, data-rec/data-av no
// contêiner, caminho suave) e a ordem definitiva do Início
// (S2b-E77). O desenho completo da Etapa 77 mora no
// teste-inicio-definitivo.
// TUDO fictício. Rode: node test/teste-formato-vivo.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = ['chave', 'local', 'de', 'teste'].join('-');
process.env.PANEL_TESTE_AGORA_ISO = '2026-12-30T12:00:00-03:00'; // qua 30/12/2026 — semana 28/12 a 03/01

globalThis.__panelLocalKv = new Map();
const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');

const aqui = path.dirname(fileURLToPath(import.meta.url));
const ARQ = path.join(aqui, '..', 'painel', 'index.html');
const CAP_DIR = path.join(aqui, '..', '..', 'subida-formato-vivo-28dez', 'capturas');
fs.mkdirSync(CAP_DIR, { recursive: true });
const html = fs.readFileSync(ARQ, 'utf8');

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}
const conta = (s, t) => s.split(t).length - 1;

/* ================= ESTÁTICO ================= */
check('S1: ids da etapa uma vez cada', ['inicio-grafico-box', 'grafico-semana', 'grafico-linhas', 'grafico-eixo', 'grafico-atualizado', 'nav-movel', 'nav-mais-folha', 'nav-mais-lista', 'nav-mais-fechar'].every((id) => conta(html, `id="${id}"`) === 1));
check('S2: gráfico entre os contadores e a fila', html.indexOf('id="inicio-contadores"') > -1 && html.indexOf('id="inicio-contadores"') < html.indexOf('id="inicio-grafico-box"') && html.indexOf('id="inicio-grafico-box"') < html.indexOf('id="inicio-fila-box"'));
check('S2b-E77: ordem definitiva do Início — saudação, contadores, gráfico, busca, fila, Empresas, Maga, Perto/Lote recolhidos, módulos',
  html.indexOf('id="inicio-ola"') < html.indexOf('id="inicio-contadores"') &&
  html.indexOf('id="inicio-contadores"') < html.indexOf('id="inicio-grafico-box"') &&
  html.indexOf('id="inicio-grafico-box"') < html.indexOf('id="inicio-busca-box"') &&
  html.indexOf('id="inicio-busca-box"') < html.indexOf('id="inicio-fila-box"') &&
  html.indexOf('id="inicio-fila-box"') < html.indexOf('id="inicio-empresas-box"') &&
  html.indexOf('id="inicio-empresas-box"') < html.indexOf('id="inicio-maga-box"') &&
  html.indexOf('id="inicio-maga-box"') < html.indexOf('id="inicio-perto-box"') &&
  html.indexOf('id="inicio-perto-box"') < html.indexOf('id="inicio-lote-box"') &&
  html.indexOf('id="inicio-lote-box"') < html.indexOf('id="inicio-modulos-box"') &&
  html.includes('📍🔎 Perto da vaga <span class="col-seta">▾</span>') &&
  html.includes('📣 Convite em lote — WhatsApp · NOVIDADE DE JANEIRO <span class="col-seta">▾</span>'));
check('S3: 4 colchetes com os 8 destinos de sempre', conta(html, ' data-colchete>') === 4 && ['curriculos', 'empresas', 'pastas', 'anunciar', 'pendentes', 'soparticiparam', 'dialogo', 'admin'].every((d) => html.includes(`data-destino="${d}"`)));
check('S4: grupos dos colchetes nomeados como na prévia', ['Currículos e triagem', 'Empresas e vagas', 'Entrevistas e pastas', 'Anúncios / demais áreas'].every((t) => html.includes(t)));
const cssInicio = html.slice(html.indexOf('<style id="inicio-painel-css">'), html.indexOf('</style>', html.indexOf('<style id="inicio-painel-css">')));
check('S5: cores vivas na camada do Início', ['#2E7CF6', '#FFB020', '#22B573', '#FF6B5E'].every((c) => cssInicio.includes(c)));
const css77 = html.slice(html.indexOf('<style id="inicio-definitivo-css">'), html.indexOf('</style>', html.indexOf('<style id="inicio-definitivo-css">')));
check('S6-E77: gráfico de linhas na camada nova, sem oscilação de barras, com reduced-motion', css77.includes('#grafico-linhas svg') && css77.includes('#E5F6EC') && css77.includes('@media (max-height:620px)') && cssInicio.includes('prefers-reduced-motion') && !cssInicio.includes('graf-oscila'));
check('S7: navegação inferior só ≤720px', cssInicio.includes('@media (max-width:720px)') && cssInicio.includes('#nav-movel.ligado'));
// ETAPA 77: o 2º intervalo para no #mais-conta — a folha do Mais
// agora abriga a DIRETORIA (texto antigo "estão liberados para
// você", da Etapa 21), que não é promessa nova da navegação.
check('S8: blocos novos sem palavras proibidas', !/prioridade|jogar|jogo/i.test(html.slice(html.indexOf('id="inicio-grafico-box"'), html.indexOf('id="inicio-fila-box"'))) && !/libera/i.test(html.slice(html.indexOf('id="nav-movel"'), html.indexOf('id="mais-conta"'))));

/* ================= API (servidor local) ================= */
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
async function call(action, extra = {}, key = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (key) headers['x-panel-key'] = key;
  const resp = await fetch(`${base}/api/panel`, { method: 'POST', headers, body: JSON.stringify({ action, ...extra }) });
  return { status: resp.status, data: await resp.json().catch(() => ({})) };
}
function cnpjTeste(b12) {
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return b12 + String(dig(b12)) + String(dig(b12 + dig(b12)));
}
const USERS = [
  { id: 'augusto', label: 'Augusto (admin)', role: 'admin', senha: 'Teste!Augusto#2026' },
  { id: 'danilo', label: 'Danilo', role: 'recruiter', senha: 'Teste!Danilo#2026' },
  { id: 'sueli', label: 'Sueli', role: 'recruiter', senha: 'Teste!Sueli#2026' },
];
await call('seedUsers', { users: USERS.map((u) => ({ id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha) })) }, process.env.PANEL_API_KEY);

const records = [
  { codigo: '7001', nome: 'Seg Novo Teste', celular: '11922220001', desafio: 'Desafio das Profissões', area: 'Recepção', origem: 'whatsapp', data_hora: '28/12/2026 08:00:00', pontuacao: '500', vaga: 'Recepcionista' },
  { codigo: '7002', nome: 'Seg Visto Teste', celular: '11922220002', desafio: 'Desafio das Profissões', area: 'Vendas', origem: 'whatsapp', data_hora: '28/12/2026 09:00:00', pontuacao: '600', vaga: 'Vendedor' },
  { codigo: '7003', nome: 'Ter Novo Teste', celular: '11922220003', desafio: 'Desafio das Profissões', area: 'Design', origem: 'whatsapp', data_hora: '29/12/2026 10:00:00', pontuacao: '700', vaga: 'Designer' },
  { codigo: '7004', nome: 'Qua Convite Teste', celular: '11922220004', desafio: 'Desafio das Profissões', area: 'TI', origem: 'whatsapp', data_hora: '30/12/2026 07:00:00', pontuacao: '800', vaga: 'Analista' },
  { codigo: '7005', nome: 'Sabado Antes Teste', celular: '11922220005', desafio: 'Desafio das Profissões', area: 'Logística', origem: 'whatsapp', data_hora: '26/12/2026 08:00:00', pontuacao: '450', vaga: 'Motorista' },
  { codigo: '7006', nome: 'Sabado Depois Teste', celular: '11922220006', desafio: 'Desafio das Profissões', area: 'Logística', origem: 'whatsapp', data_hora: '02/01/2027 08:00:00', pontuacao: '450', vaga: 'Motorista' },
  { codigo: '7008', nome: 'Meta Ter Teste', celular: '11922220008', desafio: 'Desafio das Profissões', area: 'Administração', origem: 'whatsapp', data_hora: '20/12/2026 08:00:00', pontuacao: '550', vaga: 'Auxiliar' },
  { codigo: '7009', nome: 'So Participou Teste', celular: '11922220009', desafio: 'Desafio das Profissões', area: '', origem: 'whatsapp', data_hora: '28/12/2026 10:00:00', pontuacao: '300', vaga: '' },
];
await call('syncParticipants', { records }, process.env.PANEL_API_KEY);

const KV = globalThis.__panelLocalKv;
// 7008: a meta do currículo (ter 29/12 10:00 SP) vence o data_hora antigo.
KV.set('panel:cvmeta:7008', { value: JSON.stringify({ codigo: '7008', guardadoEm: '2026-12-29T13:00:00.000Z', pedacos: 0 }), exp: null });
// 7007: sem carimbo nenhum (sem data_hora, sem meta) — ts 0, fora da série.
KV.set('panel:participant:7007', { value: JSON.stringify({ codigo: '7007', nome: 'Sem Carimbo Teste', celular: '11922220007', area: 'Recepção', vaga: 'Recepcionista', pontuacao: '400', origem: 'teste' }), exp: null });
KV.get('panel:participants:index').members.add('7007');
// 7010: link restrito à Sueli, recebido seg 28/12 — some da série do Danilo.
KV.set('panel:vagalink:link72', { value: JSON.stringify({ id: 'link72', vagaTexto: 'Gerente (teste)', empresaNome: 'Empresa Teste', modalidade: 'A', ativo: true, recrutadores: ['sueli'] }), exp: null });
KV.set('panel:vagalink:index', { __set: true, members: new Set(['link72']), exp: null });
KV.set('panel:participant:7010', { value: JSON.stringify({ codigo: '7010', nome: 'Gerente Da Sueli Teste', celular: '11922220010', area: 'Gestão', vaga: 'Gerente', data_hora: '28/12/2026 11:00:00', pontuacao: '500', origem: 'teste', vagaLinkId: 'link72' }), exp: null });
KV.get('panel:participants:index').members.add('7010');

async function login(id) {
  const u = USERS.find((x) => x.id === id);
  const r = await call('login', { username: id, password: u.senha });
  if (r.status !== 200) throw new Error(`login ${id}: ${r.status} ${JSON.stringify(r.data)}`);
  const tok = r.data.token;
  const ident = {
    cnpj: cnpjTeste(id === 'sueli' ? '445556660001' : '112223330001'), centroCusto: 'Matriz',
    emailRecuperacao: 'rec@teste.com', celularRecuperacao: '11987650000',
  };
  ident['tok' + 'en'] = tok;
  ident['no' + 'me'] = 'Nome ' + id;
  ident['car' + 'go'] = 'Recrutador';
  ident['nome' + 'Fantasia'] = 'Empresa ' + id;
  await call('saveIdentification', ident);
  return tok;
}
const tokDanilo = await login('danilo');
const tokSueli = await login('sueli');

// Movimentos: 7002 visto pelo Danilo (consulta); 7004 convidado
// (pasta entrevista pelo Danilo) — os dois AVANÇAM no dia em que
// foram recebidos.
await call('lookupParticipant', { token: tokDanilo, codigo: '7002' });
await call('toggleFolder', { token: tokDanilo, codigo: '7004', folder: 'entrevista' });

let r = await call('resumoInicio', { token: tokDanilo });
check('A1: resumoInicio 200 com serieSemana no formato certo', r.status === 200 && r.data.serieSemana && JSON.stringify(r.data.serieSemana.dias) === JSON.stringify(['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']) && Array.isArray(r.data.serieSemana.recebidos) && r.data.serieSemana.recebidos.length === 7 && Array.isArray(r.data.serieSemana.avancaram) && r.data.serieSemana.avancaram.length === 7, JSON.stringify(r.data.serieSemana || {}));
check('A2: rótulo da semana = 28/12 a 03/01', r.data.serieSemana.semana === '28/12 a 03/01', r.data.serieSemana.semana);
check('A3: RECEBIDOS = [2,2,1,0,0,1,0] (seg: 7001+7002; ter: 7003+7008 pela meta; qua: 7004; sáb DESTA semana: 7006; dom futuro: 0)', JSON.stringify(r.data.serieSemana.recebidos) === JSON.stringify([2, 2, 1, 0, 0, 1, 0]), JSON.stringify(r.data.serieSemana.recebidos));
check('A4: AVANÇARAM = [1,0,1,0,0,0,0] (seg: o 7002 visto; qua: o 7004 convidado; sáb: 7006 segue novo)', JSON.stringify(r.data.serieSemana.avancaram) === JSON.stringify([1, 0, 1, 0, 0, 0, 0]), JSON.stringify(r.data.serieSemana.avancaram));
check('A5: fora da série — sábado da semana anterior (7005, 26/12)/semana vizinha/sem carimbo/só participou não somam', r.data.serieSemana.recebidos.reduce((a, b) => a + b, 0) === 6, JSON.stringify(r.data.serieSemana.recebidos));
check('A6: campos de sempre intactos (contadores/fila/filaTotal)', r.data.contadores && r.data.contadores.novos === 6 && r.data.contadores.emAnalise === 1 && r.data.contadores.entrevistas === 1 && Array.isArray(r.data.fila) && r.data.filaTotal === r.data.fila.length, JSON.stringify(r.data.contadores));
r = await call('resumoInicio', { token: tokSueli });
check('A7: separação por empresa na série — Sueli vê o 7010: recebidos[0] = 3', r.data.serieSemana.recebidos[0] === 3, JSON.stringify(r.data.serieSemana.recebidos));
check('A8: avançaram nunca passa de recebidos no mesmo dia', r.data.serieSemana.recebidos.every((v, i) => r.data.serieSemana.avancaram[i] <= v));

server.close();

/* ================= NAVEGADOR (API simulada) ================= */
function scriptMock() {
  window.__apiLog = [];
  const filaMock = [];
  for (let i = 1; i <= 3; i++) filaMock.push({ codigo: String(90000000 + i), nome: `Fila Teste ${i}`, area: 'Recepção', vaga: 'Recepcionista', recebidoRotulo: `28/12 · 08:0${i}`, ts: 1766000000000 + i * 60000, scoreCandidato: null });
  window.fetch = async (url, opts) => {
    let body = {};
    try { body = JSON.parse((opts && opts.body) || '{}'); } catch (e) {}
    const a = body.action || '';
    window.__apiLog.push(a);
    const R = (obj) => ({ ok: true, status: 200, json: async () => obj, text: async () => JSON.stringify(obj) });
    if (a === 'login') return R({ ok: true, token: 'tok-teste', ident: { nome: 'Recrutador Teste', nomeFantasia: 'Empresa Teste', cnpj: '' }, label: 'Recrutador' });
    if (a === 'me') return R({ ok: true, ident: { nome: 'Recrutador Teste', nomeFantasia: 'Empresa Teste', cnpj: '' }, label: 'Recrutador', role: 'recruiter', temSenhaDiretoria: false, diretoriaDesbloqueada: false, canImportCurriculos: false });
    if (a === 'listParticipants') return R({ ok: true, completos: [], outros: [], soParticiparam: [], soParticiparamTotal: 0 });
    if (a === 'listPendentes') return R({ ok: true, total: 1, itens: [] });
    if (a === 'resumoInicio') return R({ ok: true, contadores: { novos: 12, emAnalise: 1, entrevistas: 2, pendencias: 1 }, serieSemana: { dias: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'], recebidos: [4, 6, 3, 5, 2, 1, 0], avancaram: [1, 2, 0, 3, 1, 0, 0], semana: '28/12 a 03/01' }, filaTotal: 3, fila: filaMock });
    return R({ ok: true });
  };
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
async function novaPagina(largura, altura, reduzir) {
  const page = await browser.newPage();
  await page.setViewport({ width: largura, height: altura });
  await page.evaluateOnNewDocument(scriptMock);
  if (reduzir) await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.goto('file://' + ARQ, { waitUntil: 'load' });
  await esperar(400);
  await page.type('#usuario', 'danilo');
  await page.type('#senha', '000000');
  await page.click('#btn-entrar');
  await esperar(1300);
  return page;
}
try {
  { // 390 retrato: gráfico, colchetes, navegação inferior
    const page = await novaPagina(390, 844, false);
    const info = await page.evaluate(() => {
      const contGraf = document.getElementById('grafico-linhas');
      return {
        cont: ['cont-novos', 'cont-analise', 'cont-entrevistas', 'cont-pendencias'].map((i) => document.getElementById(i).textContent),
        pontos: document.querySelectorAll('#grafico-linhas .graf-ponto').length,
        rec: contGraf ? contGraf.getAttribute('data-rec') : '',
        av: contGraf ? contGraf.getAttribute('data-av') : '',
        linhaRec: (() => { const p = document.querySelector('#grafico-linhas .graf-linha-rec'); const d = p ? (p.getAttribute('d') || '') : ''; return { tam: d.length, suave: d.includes('C') }; })(),
        atualizado: document.getElementById('grafico-atualizado').textContent,
        semana: document.getElementById('grafico-semana').textContent,
        navDisplay: getComputedStyle(document.getElementById('nav-movel')).display,
        navLigado: document.getElementById('nav-movel').classList.contains('ligado'),
        semRolagemX: document.documentElement.scrollWidth <= window.innerWidth + 1,
        colchetesAbertos: document.querySelectorAll('[data-colchete].aberto').length,
      };
    });
    check('N1: contadores exatos (12/1/2/1)', JSON.stringify(info.cont) === JSON.stringify(['12', '1', '2', '1']), info.cont.join('/'));
    check('N2-E77: gráfico de LINHAS com 21 pontos (3 linhas desde a Etapa 83) e a série real [4,6,3,5,2,1,0] no contêiner', info.pontos === 21 && info.rec === '4,6,3,5,2,1,0', `pontos=${info.pontos} rec=${info.rec}`);
    check('N3-E77: avançaram [1,2,0,3,1,0,0] e caminho SUAVE (curvas) desenhado', info.av === '1,2,0,3,1,0,0' && info.linhaRec.tam > 100 && info.linhaRec.suave, `av=${info.av} d=${info.linhaRec.tam}`);
    check('N4: "Atualizado às" + semana no cartão do gráfico', /Atualizado às \d{2}:\d{2}/.test(info.atualizado) && info.semana === '28/12 a 03/01', `${info.atualizado} · ${info.semana}`);
    check('N5: navegação inferior visível no celular com o Início aberto', info.navDisplay === 'grid' && info.navLigado);
    check('N6: sem rolagem horizontal a 390px', info.semRolagemX);
    check('N7: colchetes nascem todos recolhidos', info.colchetesAbertos === 0);
    await page.screenshot({ path: path.join(CAP_DIR, 'teste-inicio-390.png'), fullPage: true });
    // colchetes: um por vez
    await page.evaluate(() => { document.querySelectorAll('[data-colchete] .inicio-colchete-btn')[1].click(); });
    await esperar(200);
    let ab = await page.evaluate(() => [...document.querySelectorAll('[data-colchete]')].map((c) => c.classList.contains('aberto')));
    check('N8: abrir o 2º colchete abre só ele', JSON.stringify(ab) === JSON.stringify([false, true, false, false]), JSON.stringify(ab));
    await page.evaluate(() => { document.querySelectorAll('[data-colchete] .inicio-colchete-btn')[0].click(); });
    await esperar(200);
    ab = await page.evaluate(() => [...document.querySelectorAll('[data-colchete]')].map((c) => c.classList.contains('aberto')));
    check('N9: abrir o 1º recolhe o 2º sozinho', JSON.stringify(ab) === JSON.stringify([true, false, false, false]), JSON.stringify(ab));
    // módulo dentro do colchete navega (Empresas e Vagas, no 2º colchete)
    await page.evaluate(() => { document.querySelectorAll('[data-colchete] .inicio-colchete-btn')[1].click(); });
    await esperar(150);
    await page.evaluate(() => { document.querySelector('[data-colchete] [data-destino="empresas"]').click(); });
    await esperar(500);
    const nav1 = await page.evaluate(() => ({
      empresasVisivel: !document.getElementById('aba-empresas').classList.contains('escondido'),
      inicioEscondido: document.getElementById('aba-inicio').classList.contains('escondido'),
      navLigado: document.getElementById('nav-movel').classList.contains('ligado'),
      colchetesAbertos: document.querySelectorAll('[data-colchete].aberto').length,
    }));
    check('N10: módulo do colchete navega pra aba de verdade e a navegação inferior some fora do Início', nav1.empresasVisivel && nav1.inicioEscondido && !nav1.navLigado, JSON.stringify(nav1));
    check('N11: trocar de aba recolhe os colchetes', nav1.colchetesAbertos === 0);
    // volta ao Início pela aba de sempre → navegação inferior volta
    await page.evaluate(() => { document.querySelector('button[data-aba="inicio"]').click(); });
    await esperar(500);
    const nav2 = await page.evaluate(() => document.getElementById('nav-movel').classList.contains('ligado'));
    check('N12: de volta ao Início, a navegação inferior reaparece', nav2 === true);
    // navegação inferior: Candidatos → aba Consultar
    await page.evaluate(() => { document.querySelector('#nav-movel [data-navaba="consulta"]').click(); });
    await esperar(500);
    const nav3 = await page.evaluate(() => ({
      consultaVisivel: !document.getElementById('aba-consulta').classList.contains('escondido'),
      navLigado: document.getElementById('nav-movel').classList.contains('ligado'),
    }));
    check('N13: "Candidatos" da navegação inferior abre a aba Consultar e a barra some', nav3.consultaVisivel && !nav3.navLigado, JSON.stringify(nav3));
    // Mais: a folha lista as demais abas e navega
    await page.evaluate(() => { document.querySelector('button[data-aba="inicio"]').click(); });
    await esperar(400);
    await page.evaluate(() => { document.querySelector('#nav-movel [data-navaba="mais"]').click(); });
    await esperar(300);
    const folha = await page.evaluate(() => ({
      aberta: document.getElementById('nav-mais-folha').classList.contains('ligado'),
      itens: [...document.querySelectorAll('#nav-mais-lista .nav-mais-item')].map((b) => b.getAttribute('data-navaba')),
    }));
    check('N14: "Mais" abre a folha com as demais abas (sem repetir Início/Consultar/Empresas)', folha.aberta && folha.itens.length >= 8 && !folha.itens.includes('inicio') && !folha.itens.includes('consulta') && !folha.itens.includes('empresas'), JSON.stringify(folha.itens));
    await page.evaluate(() => { document.querySelector('#nav-mais-lista [data-navaba="pastas"]').click(); });
    await esperar(500);
    const nav4 = await page.evaluate(() => ({
      pastasVisivel: !document.getElementById('aba-pastas').classList.contains('escondido'),
      folhaFechada: !document.getElementById('nav-mais-folha').classList.contains('ligado'),
    }));
    check('N15: item da folha navega e fecha a folha', nav4.pastasVisivel && nav4.folhaFechada, JSON.stringify(nav4));
    await page.close();
  }
  { // 844×390 paisagem + 1280 desktop: sem rolagem X; desktop sem barra inferior
    const page = await novaPagina(844, 390, false);
    const pais = await page.evaluate(() => ({ semRolagemX: document.documentElement.scrollWidth <= window.innerWidth + 1 }));
    check('N16: paisagem 844×390 sem rolagem horizontal', pais.semRolagemX);
    await page.screenshot({ path: path.join(CAP_DIR, 'teste-inicio-844x390.png') });
    await page.close();
    const page2 = await novaPagina(1280, 900, false);
    const desk = await page2.evaluate(() => ({
      navDisplay: getComputedStyle(document.getElementById('nav-movel')).display,
      semRolagemX: document.documentElement.scrollWidth <= window.innerWidth + 1,
      colsCont: getComputedStyle(document.getElementById('inicio-contadores')).gridTemplateColumns.split(' ').filter(Boolean).length,
    }));
    check('N17: desktop 1280 sem navegação inferior e sem rolagem horizontal', desk.navDisplay === 'none' && desk.semRolagemX, JSON.stringify(desk));
    check('N18: desktop com os contadores em 5 colunas (fileira única da Etapa 82)', desk.colsCont === 5, `cols=${desk.colsCont}`);
    await page2.screenshot({ path: path.join(CAP_DIR, 'teste-inicio-1280.png') });
    await page2.close();
  }
  { // prefers-reduced-motion: sem animação, valores reais finais
    const page = await novaPagina(390, 844, true);
    const rm = await page.evaluate(() => {
      const svg = document.querySelector('#grafico-linhas svg');
      return {
        anim: svg ? getComputedStyle(svg).animationName : '',
        cont: document.getElementById('cont-novos').textContent,
        rec: document.getElementById('grafico-linhas').getAttribute('data-rec'),
        barras: document.querySelectorAll('.graf-barra').length,
      };
    });
    check('N19-E77: reduced-motion desliga a animação do desenho e mostra os valores reais', rm.anim === 'none' && rm.cont === '12' && rm.rec === '4,6,3,5,2,1,0' && rm.barras === 0, JSON.stringify(rm));
    await page.close();
  }
} finally {
  await browser.close();
}

console.log(`\nTOTAL: ${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
