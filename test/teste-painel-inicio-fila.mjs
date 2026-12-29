// Teste LOCAL da ETAPA 62 — TELA INICIAL DO PAINEL (Fase 1 da
// reorganização aprovada pelo Augusto em 26 dez 2026):
// - AÇÃO resumoInicio (api/panel.js): os 4 contadores e a FILA DE
//   TRABALHO derivados dos dados reais, com as definições da etapa:
//   🟦 Novos = situação 'novo' (sem consulta/convite/reserva/
//   contratação no cross) E fora de TODAS as pastas de TODOS os
//   usuários (=== fila); 🟨 Em análise = situação 'em-analise';
//   🟩 Entrevistas = 1+ convite no cross; 🟧 Pendências = itens
//   vivos da pasta "⏳ Aguardando o candidato". Ordem da fila =
//   CHEGADA (meta do currículo guardadoEm vence; senão o data_hora
//   do registro), mais antigo primeiro. "Só participou" fora de
//   tudo; separação por empresa valendo (link restrito some do
//   resumo de quem não é autorizado).
// - CRITÉRIO DE REGISTRO (item 6 do brief): buscar (nome/celular/
//   cargo/lista/resumo) NÃO registra consulta; abrir a ficha
//   (lookupParticipant) registra — provado lendo o cross direto no
//   KV local E pelo efeito no resumo (sai da fila, entra em análise).
// - PÁGINA: aba Início é o default (consulta nasce escondida), ids
//   uma vez, grade/contadores/fila presentes; no navegador (API
//   simulada): contadores e fila renderizam, "Ver mais" pagina, a
//   ordem inverte, "Abrir ficha" abre o cartão pela porta de sempre,
//   a grade navega, a Maga sem voz mostra o aviso honesto da Fase 2
//   e com voz simulada só PREENCHE o campo (nunca pesquisa).
// - RESPONSIVO (reforço do Augusto, 26 dez 12:27): 320/360/390px e
//   desktop 1280/1440px — sem rolagem horizontal, alvos de toque
//   >= 44px, contadores em grade 3+2 no celular e 5 colunas no desktop (Etapa 82).
//   Capturas salvas na pasta da etapa.
// - ETAPA 72 (28 dez 2026): a grade de módulos virou 4 COLCHETES
//   (os 8 destinos intactos dentro deles) e o mock do resumo ganhou
//   a serieSemana do gráfico com vida — as checagens de grade foram
//   ajustadas para o desenho novo aprovado; o restante do contrato
//   da Etapa 62 segue idêntico.
// TUDO fictício. Rode: node test/teste-painel-inicio-fila.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = ['chave', 'teste', 'etapa62'].join('-');
process.env.PANEL_TESTE_AGORA_ISO = '2026-12-29T12:00:00-03:00'; // depois da trava de manutenção

globalThis.__panelLocalKv = new Map();
const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');

const aqui = path.dirname(fileURLToPath(import.meta.url));
const ARQ = path.join(aqui, '..', 'painel', 'index.html');
const CAP_DIR = path.join(aqui, '..', '..', 'subida-painel-fila-26dez', 'capturas');
fs.mkdirSync(CAP_DIR, { recursive: true });
const html = fs.readFileSync(ARQ, 'utf8');

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}
const conta = (s, t) => s.split(t).length - 1;

/* ================= ESTÁTICO ================= */
check('E1: camada inicio-painel-css uma vez', conta(html, '<style id="inicio-painel-css">') === 1);
check('E2: script inicio-painel-js uma vez', conta(html, '<script id="inicio-painel-js">') === 1);
check('E3: aba Início é a PRIMEIRA e nasce ativa', html.indexOf('data-aba="inicio"') > -1 && html.indexOf('data-aba="inicio"') < html.indexOf('data-aba="consulta"') && html.includes('<button data-aba="inicio" id="aba-inicio-btn" class="ativa">'));
check('E4: consulta nasce escondida e Início nasce visível', html.includes('<div id="aba-consulta" class="escondido">') && html.includes('<div id="aba-inicio">'));
check('E5: botão da Maga + aviso da Fase 2 no script', html.includes('id="btn-maga-inicio"') && html.includes('A conversa com a Maga chega na Fase 2'));
check('E6: busca unificada despacha pras buscas de sempre', html.includes('consultarCodigo(digitos)') && html.includes('consultarCelular()') && html.includes('consultarNome()') && html.includes('consultarCargo()'));
check('E7: CEP reutiliza a busca existente (foco no #cep-vaga)', html.includes("el('cep-vaga')") && html.includes("irParaAba('consulta')"));
check('E8: grade navega pelas abas (data-destino)', ['curriculos', 'empresas', 'pastas', 'anunciar', 'pendentes', 'soparticiparam', 'dialogo', 'admin'].every((d) => html.includes(`data-destino="${d}"`)));
check('E9: fila abre a ficha pela porta de sempre (consultarCodigo)', html.includes("consultarCodigo(t.getAttribute('data-codigo'))"));
const jsInicio = html.slice(html.indexOf('<script id="inicio-painel-js">'), html.indexOf('</script>', html.indexOf('<script id="inicio-painel-js">')));
const trechoResultadoVoz = jsInicio.slice(jsInicio.indexOf('rec.onresult'), jsInicio.indexOf('rec.onerror'));
check('E10: a voz do Início só PREENCHE o campo (não chama busca nenhuma no resultado da fala)', trechoResultadoVoz.length > 0 && !trechoResultadoVoz.includes('buscarInicio') && !trechoResultadoVoz.includes('consultar'), trechoResultadoVoz.slice(0, 120));
check('E10b: script do Início usa a ação resumoInicio', jsInicio.includes("api('resumoInicio', {})"));
check('E11: CSS responsivo — 2 colunas no celular, 4 em >=720px, sem largura fixa estourando', jsInicio.length > 0 && html.includes('grid-template-columns:repeat(2, minmax(0,1fr))') && html.includes('@media (min-width:720px)') && html.includes('grid-template-columns:repeat(4, minmax(0,1fr))'));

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

function cnpjTeste(base12) {
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return base12 + String(dig(base12)) + String(dig(base12 + dig(base12)));
}
const USERS = [
  { id: 'augusto', label: 'Augusto (admin)', role: 'admin', senha: 'Teste!Augusto#2026' },
  { id: 'danilo', label: 'Danilo', role: 'recruiter', senha: 'Teste!Danilo#2026' },
  { id: 'sueli', label: 'Sueli', role: 'recruiter', senha: 'Teste!Sueli#2026' },
];
await call('seedUsers', {
  users: USERS.map((u) => ({ id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha) })),
}, process.env.PANEL_API_KEY);

const records = [
  { codigo: '8001', nome: 'Antigo Teste', celular: '11911110001', desafio: 'Desafio das Profissões', area: 'Recepção', origem: 'whatsapp', data_hora: '20/12/2026 08:00:00', pontuacao: '500', vaga: 'Recepcionista' },
  { codigo: '8002', nome: 'Recente Teste', celular: '11911110002', desafio: 'Desafio das Profissões', area: 'Vendas', origem: 'whatsapp', data_hora: '26/12/2026 09:30:00', pontuacao: '600', vaga: 'Vendedor' },
  { codigo: '8003', nome: 'Com Curriculo Teste', celular: '11911110003', desafio: 'Desafio das Profissões', area: 'Design', origem: 'whatsapp', data_hora: '25/12/2026 10:00:00', pontuacao: '700', vaga: 'Designer' },
  { codigo: '8004', nome: 'Ja Visto Teste', celular: '11911110004', desafio: 'Desafio das Profissões', area: 'Administração', origem: 'whatsapp', data_hora: '22/12/2026 08:00:00', pontuacao: '550', vaga: 'Auxiliar' },
  { codigo: '8005', nome: 'Pasta Teste', celular: '11911110005', desafio: 'Desafio das Profissões', area: 'Logística', origem: 'whatsapp', data_hora: '21/12/2026 08:00:00', pontuacao: '450', vaga: 'Motorista' },
  { codigo: '8006', nome: 'Entrevista Teste', celular: '11911110006', desafio: 'Desafio das Profissões', area: 'TI', origem: 'whatsapp', data_hora: '23/12/2026 08:00:00', pontuacao: '800', vaga: 'Analista' },
  { codigo: '8007', nome: 'So Participou Teste', celular: '11911110007', desafio: 'Desafio das Profissões', area: '', origem: 'whatsapp', data_hora: '24/12/2026 08:00:00', pontuacao: '300', vaga: '' },
];
await call('syncParticipants', { records }, process.env.PANEL_API_KEY);

// Planta direta no KV local: meta do currículo do 8003 (guardadoEm
// ANTIGO vence o data_hora recente), o link restrito à Sueli, o
// participante 8008 desse link e o pendente 9001.
const KV = globalThis.__panelLocalKv;
KV.set('panel:cvmeta:8003', { value: JSON.stringify({ codigo: '8003', guardadoEm: '2026-12-19T12:00:00.000Z', pedacos: 0 }), exp: null });
KV.set('panel:vagalink:link62', { value: JSON.stringify({ id: 'link62', vagaTexto: 'Gerente (teste)', empresaNome: 'Empresa Teste', modalidade: 'A', ativo: true, recrutadores: ['sueli'] }), exp: null });
KV.set('panel:vagalink:index', { __set: true, members: new Set(['link62']), exp: null });
KV.set('panel:participant:8008', { value: JSON.stringify({ codigo: '8008', nome: 'Gerente Da Sueli Teste', celular: '11911110008', area: 'Gestão', vaga: 'Gerente', data_hora: '25/12/2026 08:00:00', pontuacao: '500', origem: 'teste', vagaLinkId: 'link62' }), exp: null });
KV.get('panel:participants:index').members.add('8008');
KV.set('panel:pendente:9001', { value: JSON.stringify({ codigo: '9001', nome: 'Pendente Teste', celular: '11988887777', motivos: ['documento em excesso'], criadoEm: '2026-12-26T10:00:00.000Z', expiraEm: '2027-01-05T00:00:00.000Z' }), exp: null });
KV.set('panel:pend:index', { __set: true, members: new Set(['9001']), exp: null });

async function login(id) {
  const u = USERS.find((x) => x.id === id);
  const r = await call('login', { username: id, password: u.senha });
  if (r.status !== 200) throw new Error(`login ${id}: ${r.status} ${JSON.stringify(r.data)}`);
  const tok = r.data.token;
  await call('saveIdentification', {
    token: tok, nome: `${id} Teste`, cargo: 'Recrutador', nomeFantasia: 'Empresa Teste',
    cnpj: cnpjTeste(id === 'sueli' ? '445556660001' : '112223330001'), centroCusto: 'Matriz',
    emailRecuperacao: 'rec@teste.com', celularRecuperacao: '11987650000',
  });
  return tok;
}
const tokDanilo = await login('danilo');
const tokSueli = await login('sueli');
const tokAugusto = await login('augusto');

// Movimentos: 8004 visto pelo Danilo (consulta); 8005 na pasta da
// Sueli SEM abrir; 8006 marcado pra entrevista pelo Danilo (convite).
await call('lookupParticipant', { token: tokDanilo, codigo: '8004' });
await call('toggleFolder', { token: tokSueli, codigo: '8005', folder: 'banco' });
await call('toggleFolder', { token: tokDanilo, codigo: '8006', folder: 'entrevista' });

const crossDe = (cod) => { const it = KV.get(`panel:cross:${cod}`); return it ? JSON.parse(it.value) : { consultations: [] }; };

/* ---- o resumo do Danilo ---- */
let r = await call('resumoInicio', { token: tokDanilo });
check('A1: resumoInicio responde 200', r.status === 200, JSON.stringify(r.data).slice(0, 200));
check('A2: 🟦 Novos = 3 (8001, 8002, 8003 — 8008 é do link da Sueli)', r.data.contadores.novos === 3, JSON.stringify(r.data.contadores));
check('A3: filaTotal === Novos', r.data.filaTotal === 3 && r.data.fila.length === 3);
check('A4: fila em ordem de CHEGADA com a meta vencendo: 8003 (19/12), 8001 (20/12), 8002 (26/12)',
  JSON.stringify(r.data.fila.map((f) => f.codigo)) === JSON.stringify(['8003', '8001', '8002']), JSON.stringify(r.data.fila.map((f) => f.codigo)));
check('A5: rótulo do 8003 vem da meta (19/12 · 09:00 SP)', r.data.fila[0].recebidoRotulo === '19/12 · 09:00', r.data.fila[0].recebidoRotulo);
check('A6: 🟨 Em análise = 1 (o 8004 visto)', r.data.contadores.emAnalise === 1, JSON.stringify(r.data.contadores));
check('A7: 🟩 Entrevistas = 1 (o 8006 com convite)', r.data.contadores.entrevistas === 1, JSON.stringify(r.data.contadores));
check('A8: 🟧 Pendências = 1 (o pendente 9001 vivo)', r.data.contadores.pendencias === 1, JSON.stringify(r.data.contadores));
check('A9: quem está em pasta (8005) NÃO entra na fila nem em análise', !r.data.fila.some((f) => f.codigo === '8005') && r.data.contadores.emAnalise === 1);
check('A10: "só participou" (8007) fora de tudo', !r.data.fila.some((f) => f.codigo === '8007') && r.data.contadores.novos === 3);

/* ---- separação por empresa ---- */
r = await call('resumoInicio', { token: tokSueli });
check('A11: Sueli vê o 8008 do link dela: Novos = 4, fila [8003, 8001, 8008, 8002]',
  r.data.contadores.novos === 4 && JSON.stringify(r.data.fila.map((f) => f.codigo)) === JSON.stringify(['8003', '8001', '8008', '8002']), JSON.stringify(r.data.fila.map((f) => f.codigo)));
r = await call('resumoInicio', { token: tokAugusto });
check('A12: admin vê tudo: Novos = 4', r.data.contadores.novos === 4, JSON.stringify(r.data.contadores));
r = await call('resumoInicio', {});
check('A13: sem sessão → recusado', r.status === 401 || r.status === 403, `status=${r.status}`);

/* ---- critério de registro: buscar NÃO registra; abrir registra ---- */
const antes8001 = (crossDe('8001').consultations || []).length;
await call('buscarPorNome', { token: tokDanilo, nome: 'Antigo Teste' });
await call('buscarPorCelular', { token: tokDanilo, celular: '11911110001' });
await call('buscarPorCargo', { token: tokDanilo, cargo: 'Recepcionista' });
await call('listParticipants', { token: tokDanilo });
await call('resumoInicio', { token: tokDanilo });
const depoisBuscas = (crossDe('8001').consultations || []).length;
check('A14: buscas + lista + o próprio resumo NÃO registram consulta', antes8001 === 0 && depoisBuscas === 0, `antes=${antes8001} depois=${depoisBuscas}`);
await call('lookupParticipant', { token: tokDanilo, codigo: '8001' });
const depoisAbrir = (crossDe('8001').consultations || []).length;
check('A15: abrir a ficha (lookup) registra a consulta', depoisAbrir === 1, `depois=${depoisAbrir}`);
r = await call('resumoInicio', { token: tokDanilo });
check('A16: efeito no resumo: 8001 sai da fila e Em análise vai a 2', r.data.contadores.novos === 2 && r.data.contadores.emAnalise === 2 && !r.data.fila.some((f) => f.codigo === '8001'), JSON.stringify(r.data.contadores));

server.close();

/* ================= NAVEGADOR (API simulada) ================= */
function scriptMock() {
  window.__apiLog = [];
  const filaMock = [];
  for (let i = 1; i <= 12; i++) filaMock.push({ codigo: String(90000000 + i), nome: `Fila Teste ${i}`, area: 'Recepção', vaga: 'Recepcionista', recebidoRotulo: `2${i % 10}/12 · 08:0${i % 10}`, ts: 1766000000000 + i * 60000 });
  const participante = { nome: 'Fila Teste 1', codigo: '90000001', celular: '11987654321', area: 'Recepção', vaga: 'Recepcionista', pontuacao: 900, data_hora: '26/12/2026 09:00', completo: true, soParticipou: false, celularValidado: true, questoes_respondidas: 10, total_questoes: 10, acertos: 8, origem: 'teste', detalhe: null, tentativasUso: null };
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
    if (a === 'resumoInicio') return R({ ok: true, contadores: { novos: 12, emAnalise: 1, entrevistas: 2, pendencias: 1 }, serieSemana: { dias: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'], recebidos: [4, 6, 3, 5, 2, 1, 0], avancaram: [1, 2, 0, 3, 1, 0, 0], semana: '22/12 a 28/12' }, filaTotal: 12, fila: filaMock });
    if (a === 'lookupParticipant') return R({ ok: true, participant: participante, cross: { consultedByOthers: [], invites: [], invitedByMe: false, reservation: null, hiring: null, naoContratacao: null, consultations: [] }, myFolders: [], myNote: '', groupAlert: null, groupObservations: [], groupImportAlert: null, curriculo: null, conferenciaCelular: null, curriculoImportado: null, avisosCelular: false });
    return R({ ok: true });
  };
}
function scriptFakeVoz() {
  window.__filaVoz = [];
  class FakeSR {
    start() {
      this._t = setTimeout(() => {
        const texto = window.__filaVoz.shift() || '';
        if (this.onresult) this.onresult({ results: [[{ transcript: texto }]] });
        if (this.onend) this.onend();
      }, 30);
    }
    stop() { if (this.onend) this.onend(); }
  }
  try { Object.defineProperty(window, 'webkitSpeechRecognition', { value: FakeSR, configurable: true, writable: true }); } catch (e) {}
  try { Object.defineProperty(window, 'SpeechRecognition', { value: FakeSR, configurable: true, writable: true }); } catch (e) {}
}
function scriptSemVoz() {
  try { Object.defineProperty(window, 'SpeechRecognition', { value: undefined, configurable: true }); } catch (e) {}
  try { Object.defineProperty(window, 'webkitSpeechRecognition', { value: undefined, configurable: true }); } catch (e) {}
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
async function novaPagina(largura, altura, comVoz) {
  const page = await browser.newPage();
  await page.setViewport({ width: largura, height: altura });
  await page.evaluateOnNewDocument(scriptMock);
  await page.evaluateOnNewDocument(comVoz ? scriptFakeVoz : scriptSemVoz);
  await page.goto('file://' + ARQ, { waitUntil: 'load' });
  await esperar(400);
  await page.type('#usuario', 'danilo');
  await page.type('#senha', '000000');
  await page.click('#btn-entrar');
  await esperar(1100);
  return page;
}
const LARGURAS = [
  // ETAPA 82: grade de indicadores 3+2 no celular (grade de 6
  // trilhas: 3 quadrados por fileira em cima, 2 embaixo) e os 5
  // quadrados numa fileira só no desktop (5 colunas).
  { w: 320, h: 740, colunas: 6 },
  { w: 360, h: 740, colunas: 6 },
  { w: 390, h: 844, colunas: 6 },
  { w: 1280, h: 900, colunas: 5 },
  { w: 1440, h: 900, colunas: 5 },
];
for (const L of LARGURAS) {
  const page = await novaPagina(L.w, L.h, false);
  // ETAPA 72: os módulos moram dentro dos COLCHETES — abre o 1º para
  // medir o botão de módulo (fechado, ele fica recolhido por desenho).
  await page.evaluate(() => { const b = document.querySelector('[data-colchete] .inicio-colchete-btn'); if (b) b.click(); });
  await esperar(200);
  const info = await page.evaluate(() => {
    const alt = (id) => { const e = document.getElementById(id); return e ? Math.round(e.getBoundingClientRect().height) : 0; };
    const cols = (id) => { const e = document.getElementById(id); return e ? getComputedStyle(e).gridTemplateColumns.split(' ').filter(Boolean).length : 0; };
    const abrir = document.querySelector('#fila-lista .fila-abrir');
    return {
      inicioVisivel: !document.getElementById('aba-inicio').classList.contains('escondido'),
      consultaEscondida: document.getElementById('aba-consulta').classList.contains('escondido'),
      semRolagemX: document.documentElement.scrollWidth <= window.innerWidth + 1,
      cont: ['cont-novos', 'cont-analise', 'cont-entrevistas', 'cont-pendencias'].map((i) => document.getElementById(i).textContent),
      linhas: document.querySelectorAll('#fila-lista .fila-item').length,
      colsCont: cols('inicio-contadores'),
      nColchetes: document.querySelectorAll('[data-colchete]').length,
      nModulos: document.querySelectorAll('#inicio-grade [data-destino]').length,
      altMaga: alt('btn-maga-inicio'), altBusca: alt('btn-busca-inicio'),
      altAbrir: abrir ? Math.round(abrir.getBoundingClientRect().height) : 0,
      altModulo: document.querySelector('#inicio-grade .inicio-modulo') ? Math.round(document.querySelector('#inicio-grade .inicio-modulo').getBoundingClientRect().height) : 0,
      adminOculto: document.getElementById('modulo-admin').classList.contains('escondido'),
    };
  });
  check(`N${L.w}: Início é a tela inicial (consulta escondida)`, info.inicioVisivel && info.consultaEscondida, JSON.stringify(info));
  check(`N${L.w}: sem rolagem horizontal`, info.semRolagemX, JSON.stringify(info));
  check(`N${L.w}: contadores reais do resumo (12/1/2/1)`, JSON.stringify(info.cont) === JSON.stringify(['12', '1', '2', '1']), info.cont.join('/'));
  check(`N${L.w}: fila mostra a 1ª página (10 linhas)`, info.linhas === 10, `linhas=${info.linhas}`);
  check(`N${L.w}: contadores em ${L.colunas} colunas e módulos nos 4 colchetes (8 destinos)`, info.colsCont === L.colunas && info.nColchetes === 4 && info.nModulos === 8, `cont=${info.colsCont} colchetes=${info.nColchetes} modulos=${info.nModulos}`);
  check(`N${L.w}: alvos de toque confortáveis (>=44px)`, info.altMaga >= 44 && info.altBusca >= 44 && info.altAbrir >= 44 && info.altModulo >= 44, JSON.stringify(info));
  check(`N${L.w}: módulo Administração oculto para recrutador comum`, info.adminOculto);
  await page.screenshot({ path: path.join(CAP_DIR, `inicio-${L.w}.png`), fullPage: L.w <= 390 });
  await page.close();
}

/* interações a 390px */
{
  const page = await novaPagina(390, 844, false);
  // ETAPA 81 (29 dez 2026): o "Ver mais" da fila foi aposentado —
  // quem pagina é o controle da etapa (Próxima → página 2 com o
  // restante, 2 linhas; a página 1 tinha as 10 do padrão).
  await page.click('#fila-lista .pag81-prox');
  await esperar(300);
  let n = await page.evaluate(() => document.querySelectorAll('#fila-lista .fila-item').length);
  check('N13: paginação da fila: página 2 mostra o restante (2)', n === 2, `linhas=${n}`);
  await page.click('#fila-lista .pag81-ant');
  await esperar(300);
  const primeiroAntes = await page.evaluate(() => document.querySelector('#fila-lista .fila-nome').textContent);
  await page.click('#fila-ordem');
  await esperar(300);
  const primeiroDepois = await page.evaluate(() => document.querySelector('#fila-lista .fila-nome').textContent);
  check('N14: alternância inverte a ordem (recentes primeiro)', primeiroAntes.includes('Fila Teste 1') && primeiroDepois.includes('Fila Teste 12'), `${primeiroAntes} -> ${primeiroDepois}`);
  await page.click('#fila-ordem');
  await esperar(200);
  await page.click('#fila-lista .fila-abrir');
  await esperar(1200);
  const cartao = await page.evaluate(() => ({
    consultaVisivel: !document.getElementById('aba-consulta').classList.contains('escondido'),
    inicioEscondido: document.getElementById('aba-inicio').classList.contains('escondido'),
    temCartao: document.getElementById('resultado').innerHTML.includes('Fila Teste 1'),
  }));
  check('N15: "Abrir ficha" abre o cartão pela consulta (e o Início some)', cartao.consultaVisivel && cartao.inicioEscondido && cartao.temCartao, JSON.stringify(cartao));
  // (clique via evaluate: a barra fixa do cartão da Etapa 61 cobre o
  // ponto de clique das abas enquanto o cartão está na tela)
  await page.evaluate(() => { document.querySelector('button[data-aba="inicio"]').click(); });
  await esperar(400);
  await page.evaluate(() => { document.querySelector('#inicio-grade [data-destino="curriculos"]').click(); });
  await esperar(500);
  const nav = await page.evaluate(() => ({
    cvVisivel: !document.getElementById('aba-curriculos').classList.contains('escondido'),
    inicioEscondido: document.getElementById('aba-inicio').classList.contains('escondido'),
  }));
  check('N16: grade de módulos navega pra aba de verdade (Currículos)', nav.cvVisivel && nav.inicioEscondido, JSON.stringify(nav));
  await page.close();
}
/* Maga: sem voz → aviso honesto; com voz → só preenche */
{
  const page = await novaPagina(390, 844, false);
  const semMic = await page.evaluate(() => !document.getElementById('busca-inicio-mic'));
  check('N17: sem suporte de voz, nenhum microfone aparece no Início', semMic);
  await page.click('#btn-maga-inicio');
  await esperar(300);
  const aviso = await page.evaluate(() => {
    const a = document.getElementById('maga-inicio-aviso');
    return { visivel: !a.classList.contains('escondido'), texto: a.textContent };
  });
  check('N18: Maga sem voz mostra o aviso honesto da Fase 2', aviso.visivel && aviso.texto.includes('Fase 2'), aviso.texto);
  await page.close();
}
{
  const page = await novaPagina(390, 844, true);
  await page.evaluate(() => { window.__filaVoz = ['um dois três quatro cinco seis sete oito']; });
  await page.click('#btn-maga-inicio');
  await esperar(600);
  const r = await page.evaluate(() => ({
    campo: document.getElementById('busca-inicio').value,
    buscas: window.__apiLog.filter((a) => ['buscarPorNome', 'buscarPorCelular', 'buscarPorCargo', 'lookupParticipant'].includes(a)),
  }));
  check('N19: ditar pelo botão da Maga preenche o código falado (12345678) SEM pesquisar', r.campo === '12345678' && r.buscas.length === 0, JSON.stringify(r));
  await page.close();
}
await browser.close();

console.log(`\n== teste-painel-inicio-fila: ${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
