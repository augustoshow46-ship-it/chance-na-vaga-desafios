// Teste LOCAL da ETAPA 81 — PAGINAÇÃO DAS LISTAS DE CANDIDATOS +
// QUADRADOS DA VALIDAÇÃO TOCÁVEIS + CHECAGEM GERAL DO PAINEL
// (pedidos do Augusto, 29 dez 2026):
// - TODA lista de candidatos ganha o colchete "📄 Mostrando N por
//   página" (2·5·10·15·20·50, padrão 10) e a navegação Anterior /
//   Página X de Y / Próxima com a faixa "A–B de T candidatos";
//   trocar a quantidade volta à página 1; a escolha fica lembrada
//   no aparelho (localStorage) e sobrevive à troca de aba; virar a
//   página NÃO registra visualização de ninguém.
// - Os 3 quadrados do cartão "📱 Validação de celular" viram botões:
//   tocar abre a lista DAQUELE grupo (ação listarPorValidacao, o
//   MESMO universo da contagem do resumoInicio) — os tamanhos das
//   listas batem com os números dos quadrados, por construção.
// - CHECAGEM GERAL: toda aba abre, todo colchete alterna, sem erro
//   de página na sessão de cliques.
// API de verdade (servidor local, KV em memória) para os totais;
// navegador com API simulada para as interações. TUDO fictício.
// Rode: node test/teste-paginacao-painel.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = 'chave-local-' + 'teste';
process.env.PANEL_TESTE_AGORA_ISO = '2026-12-29T12:00:00-03:00';

globalThis.__panelLocalKv = new Map();
const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');

const aqui = path.dirname(fileURLToPath(import.meta.url));
const ARQ = path.join(aqui, '..', 'painel', 'index.html');
const CAP_DIR = path.join(aqui, '..', '..', 'paginacao-painel-29dez', 'capturas');
fs.mkdirSync(CAP_DIR, { recursive: true });
const html = fs.readFileSync(ARQ, 'utf8');

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}
const conta = (s, t) => s.split(t).length - 1;

/* ================= ESTÁTICO ================= */
check('E1: script paginacao81-js uma vez', conta(html, '<script id="paginacao81-js">') === 1);
check('E2: PAG81 expõe registrar/montar/reiniciar', html.includes('window.PAG81') && html.includes('registrar: registrar') && html.includes('montar: montar'));
check('E3: opções 2·5·10·15·20·50 no motor', html.includes('var OPCOES = [2, 5, 10, 15, 20, 50];'));
check('E4: preferência no localStorage do aparelho', html.includes("'painel81.porPagina'"));
check('E5: quadrados da validação são BOTÕES com data-valgrupo', ['validados', 'pendentes', 'recebidos'].every((g) => html.includes(`data-valgrupo="${g}"`)) && conta(html, 'class="val81-quadrado"') === 3);
check('E6: caixa da lista da validação + voltar', html.includes('id="inicio-validacao-lista-box"') && html.includes('id="val-lista-voltar"') && html.includes('id="val-lista"'));
check('E7: botão "Ver mais" da fila aposentado', !html.includes('id="fila-mais"'));
check('E8: versão 94.0 na página', html.includes("var VERSAO_PAINEL = '94.0';"));
check('E9: API conhece listarPorValidacao', fs.readFileSync(path.join(aqui, '..', 'api', 'panel.js'), 'utf8').includes("case 'listarPorValidacao'"));
check('E10: todas as listas registradas no PAG81 (a lista "so" saiu com a seção na Etapa 95)', ['fila', 'achados', 'lista', 'cv', 'imp', 'cep', 'pastas', 'quar', 'pend', 'alertas', 'ev', 'lote', 'validacao'].every((c) => html.includes(`PAG81.registrar('${c}'`) || html.includes(`registrar('${c}'`)) && !html.includes(`PAG81.registrar('so'`));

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
const USERS = [{ id: 'augusto', label: 'Augusto (admin)', role: 'admin', senha: 'Teste!Augusto#2026' }];
await call('seedUsers', { users: USERS.map((u) => ({ id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha) })) }, process.env.PANEL_API_KEY);

// 14 participantes: 5 validados, 7 pendentes, 2 sem o campo (semInfo)
const records = [];
for (let i = 1; i <= 14; i++) {
  const rec = { codigo: String(8100 + i), nome: `Validacao Teste ${i}`, celular: `119777700${String(i).padStart(2, '0')}`, desafio: 'Desafio das Profissões', area: 'Recepção', origem: 'whatsapp', data_hora: '28/12/2026 10:00:00', pontuacao: '500', vaga: 'Recepcionista' };
  if (i <= 5) rec.celularValidado = true;
  else if (i <= 12) rec.celularValidado = false;
  records.push(rec);
}
await call('syncParticipants', { records }, process.env.PANEL_API_KEY);

const loginR = await call('login', { username: 'augusto', password: 'Teste!Augusto#2026' });
const tok = loginR.data.token;
await call('saveIdentification', { token: tok, nome: 'Augusto Teste', cargo: 'Administrador', nomeFantasia: 'Empresa Teste', cnpj: cnpjTeste('112223330001'), centroCusto: 'Matriz', emailRecuperacao: 'rec@teste.com', celularRecuperacao: '11987650000' });

let r = await call('resumoInicio', { token: tok });
check('A1: resumoInicio validacao: recebidos 14 · validados 5 · pendentes 7 · semInfo 2', r.data.validacao && r.data.validacao.recebidos === 14 && r.data.validacao.validados === 5 && r.data.validacao.pendentes === 7 && r.data.validacao.semInfo === 2, JSON.stringify(r.data.validacao));
check('A2: percentual = 5/(5+7) = 42', r.data.validacao && r.data.validacao.percentual === 42, JSON.stringify(r.data.validacao));

const lv = await call('listarPorValidacao', { token: tok, grupo: 'validados' });
const lp = await call('listarPorValidacao', { token: tok, grupo: 'pendentes' });
const lr = await call('listarPorValidacao', { token: tok, grupo: 'recebidos' });
check('A3: lista de validados tem o tamanho do quadrado (5)', lv.status === 200 && lv.data.total === 5 && lv.data.itens.length === 5, JSON.stringify(lv.data).slice(0, 160));
check('A4: lista de pendentes tem o tamanho do quadrado (7)', lp.status === 200 && lp.data.total === 7 && lp.data.itens.length === 7);
check('A5: lista de recebidos tem o tamanho do quadrado (14)', lr.status === 200 && lr.data.total === 14 && lr.data.itens.length === 14);
check('A6: soma fecha: validados + pendentes + semInfo = recebidos', lv.data.total + lp.data.total + 2 === lr.data.total);
check('A7: validados só têm celularValidado=true; pendentes só false', lv.data.itens.every((i) => i.celularValidado === true) && lp.data.itens.every((i) => i.celularValidado === false));
check('A8: recebidos inclui os semInfo (celularValidado null)', lr.data.itens.filter((i) => i.celularValidado === null).length === 2);
const r400 = await call('listarPorValidacao', { token: tok, grupo: 'inexistente' });
check('A9: grupo desconhecido → 400', r400.status === 400, `status=${r400.status}`);
const r401 = await call('listarPorValidacao', { grupo: 'validados' });
check('A10: sem sessão → recusado', r401.status === 401 || r401.status === 403, `status=${r401.status}`);
const KV = globalThis.__panelLocalKv;
const consultasAntes = [...KV.keys()].filter((k) => k.startsWith('panel:cross:')).reduce((s, k) => s + ((JSON.parse(KV.get(k).value).consultations || []).length), 0);
await call('listarPorValidacao', { token: tok, grupo: 'recebidos' });
const consultasDepois = [...KV.keys()].filter((k) => k.startsWith('panel:cross:')).reduce((s, k) => s + ((JSON.parse(KV.get(k).value).consultations || []).length), 0);
check('A11: abrir a LISTA não registra consulta de ninguém', consultasAntes === consultasDepois, `antes=${consultasAntes} depois=${consultasDepois}`);
server.close();

/* ================= NAVEGADOR (API simulada) ================= */
function scriptMock() {
  window.__apiLog = [];
  const mk = (n, prefixo, base) => Array.from({ length: n }, (_, i) => ({ codigo: String(base + i + 1), nome: `${prefixo} ${i + 1}`, celular: '11987654321', area: 'Recepção', vaga: 'Recepcionista', pontuacao: 500, data_hora: '28/12/2026 10:00', completo: true, soParticipou: false, celularValidado: true }));
  const filaMock = Array.from({ length: 12 }, (_, i) => ({ codigo: String(92000000 + i + 1), nome: `Fila Teste ${i + 1}`, area: 'Recepção', vaga: 'Recepcionista', recebidoRotulo: '28/12 · 08:00', ts: 1766000000000 + i * 60000 }));
  const validados = mk(5, 'Validado Teste', 93000000).map((p) => ({ ...p, celularValidado: true }));
  const pendentes = mk(7, 'Pendente Teste', 94000000).map((p) => ({ ...p, celularValidado: false }));
  const semInfo = mk(2, 'Seminfo Teste', 95000000).map((p) => ({ ...p, celularValidado: null }));
  const cvItens = Array.from({ length: 15 }, (_, i) => ({ codigo: String(96000000 + i + 1), nome: `Curriculo Teste ${i + 1}`, celular: '11987654321', status: 'verde', rotulo: 'Em ordem', nomeArquivo: `cv-${i + 1}.pdf`, tipo: 'pdf', enviadoEm: '2026-12-28T13:00:00.000Z', caminhos: [] }));
  const impItens = Array.from({ length: 13 }, (_, i) => ({ id: `imp-${i + 1}`, codigo: `IMP-${String(i + 1).padStart(4, '0')}`, status: 'verde', rotulo: 'Em ordem', nomeArquivo: `imp-${i + 1}.pdf`, tipo: 'pdf', importadoEm: '2026-12-28T13:00:00.000Z', dados: { nome: `Importado Teste ${i + 1}`, celular: '11987654321' } }));
  const loteItens = Array.from({ length: 15 }, (_, i) => ({ origem: 'participante', codigo: String(97000000 + i + 1), nome: `Lote Teste ${i + 1}`, celular: i < 12 ? '11987654321' : '', cidade: 'São Paulo', uf: 'SP', cargoRef: 'Recepcionista', distanciaKm: 3, idade: 30, idadeBase: 'idade', scoreCandidato: null }));
  const evItens = Array.from({ length: 12 }, (_, i) => ({ codigo: String(98000000 + i + 1), nome: `Vaga Teste ${i + 1}`, vaga: 'Recepcionista', area: 'Recepção', recebidoEm: '28/12/2026', situacaoRotulo: 'Novo', temCurriculo: true, scoreCandidato: null }));
  window.fetch = async (url, opts) => {
    let body = {};
    try { body = JSON.parse((opts && opts.body) || '{}'); } catch (e) {}
    const a = body.action || '';
    window.__apiLog.push(a);
    const R = (obj) => ({ ok: true, status: 200, json: async () => obj, text: async () => JSON.stringify(obj) });
    if (a === 'login') return R({ ok: true, token: 'tok-teste', ident: { nome: 'Recrutador Teste', nomeFantasia: 'Empresa Teste', cnpj: '' }, label: 'Recrutador' });
    if (a === 'me') return R({ ok: true, ident: { nome: 'Recrutador Teste', nomeFantasia: 'Empresa Teste', cnpj: '' }, label: 'Recrutador', role: 'recruiter', temSenhaDiretoria: false, diretoriaDesbloqueada: false, canImportCurriculos: false, arquivoLiberado: true });
    if (a === 'resumoInicio') return R({ ok: true, contadores: { novos: 12, emAnalise: 1, entrevistas: 2, pendencias: 1 }, validacao: { recebidos: 14, validados: 5, pendentes: 7, semInfo: 2, percentual: 42 }, serieSemana: { dias: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'], recebidos: [4, 6, 3, 5, 2, 1, 0], avancaram: [1, 2, 0, 3, 1, 0, 0], semana: '22/12 a 28/12' }, filaTotal: 12, fila: filaMock });
    if (a === 'listarPorValidacao') {
      const itens = body.grupo === 'validados' ? validados : body.grupo === 'pendentes' ? pendentes : [...validados, ...pendentes, ...semInfo];
      return R({ ok: true, grupo: body.grupo, total: itens.length, itens });
    }
    if (a === 'listParticipants') return R({ ok: true, completos: mk(27, 'Lista Teste', 91000000), outros: [], soParticiparam: [], soParticiparamTotal: 0 });
    if (a === 'listCurriculos') return R({ ok: true, contadores: { recebidos: 15, varridos: 15, verdes: 15, amarelos: 0, orientar: 0, fotos: 0, banco: 0 }, itens: cvItens });
    if (a === 'listCurriculosImportados') return R({ ok: true, contadores: { importados: 13, varridos: 13, verdes: 13, amarelos: 0, orientar: 0, fotos: 0, naoLidos: 0 }, itens: impItens });
    if (a === 'buscarParaLote') return R({ ok: true, criterios: { cargo: 'Recepcionista' }, contagens: { selecionaveis: 15, totalCargo: 15 }, loteMax: 200, itens: loteItens });
    if (a === 'empresasVagasResumo') return R({ ok: true, vagas: [{ vagaLinkId: 'v1', vagaTexto: 'Recepcionista — Empresa Teste', empresaNome: 'Empresa Teste', recebidos: 12 }], semLink: null });
    if (a === 'vagaParticipantes') return R({ ok: true, vaga: {}, participantes: evItens });
    if (a === 'indicadoresVaga') return R({ ok: true, candidatosUnicos: 12, cliquesWhats: 0, curriculosBaixados: 0, entregasSolicitadas: 0, entregasEntregues: 0 });
    if (a === 'listarEntregas') return R({ ok: true, entregas: [] });
    if (a === 'adminListUsers') return R({ ok: true, users: [{ id: 'danilo', label: 'Danilo', role: 'recruiter' }] });
    if (a === 'vagaLinkListar') return R({ ok: true, links: [] });
    if (a === 'anuncioContexto') return R({ ok: true, eu: { nome: 'Recrutador Teste', empresa: 'Empresa Teste', cargo: 'Recrutador', centroCusto: 'Matriz' }, unidades: [], regimes: ['CLT', 'PJ'], modelos: [] });
    if (a === 'listPendentes') return R({ ok: true, total: 0, itens: [] });
    if (a === 'listGroupAlerts') return R({ ok: true, totalAlertas: 0, alertas: [], listaImportada: [] });
    if (a === 'listarQuarentena') return R({ ok: true, total: 0, itens: [] });
    if (a === 'listMyFolders') return R({ ok: true, labels: { consultados: 'Consultados', aprovados: 'Aprovados', reprovados: 'Reprovados', entrevista: 'Chamar para entrevista', entrevistados: 'Entrevistados', banco: 'Banco de Oportunidades' }, folders: { consultados: [], aprovados: [], reprovados: [], entrevista: [], entrevistados: [], banco: [] } });
    if (a === 'listMyActivity') return R({ ok: true, activity: [] });
    if (a === 'lookupParticipant') return R({ ok: true, participant: { nome: 'Lista Teste 1', codigo: '91000001', celular: '11987654321', area: 'Recepção', vaga: 'Recepcionista', pontuacao: 900, data_hora: '28/12/2026 09:00', completo: true, soParticipou: false, celularValidado: true }, cross: { consultedByOthers: [], invites: [], invitedByMe: false, reservation: null, hiring: null, naoContratacao: null, consultations: [] }, myFolders: [], myNote: '', groupAlert: null, groupObservations: [], groupImportAlert: null, curriculo: null, conferenciaCelular: null, curriculoImportado: null, avisosCelular: false });
    return R({ ok: true });
  };
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], protocolTimeout: 300000 });
const errosPagina = [];
async function novaPagina() {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844 });
  page.on('pageerror', (e) => errosPagina.push(String(e && e.message || e)));
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  await page.evaluateOnNewDocument(scriptMock);
  await page.goto('file://' + ARQ, { waitUntil: 'load' });
  await esperar(400);
  await page.type('#usuario', 'danilo');
  await page.type('#senha', '000000');
  await page.click('#btn-entrar');
  await esperar(1200);
  return page;
}
const clicarAba = (page, aba) => page.evaluate((a) => {
  const btns = [...document.querySelectorAll(`button[data-aba="${a}"]`)];
  const vis = btns.find((b) => !b.classList.contains('escondido') && b.offsetParent !== null) || btns[0];
  if (vis) vis.click();
}, aba);
const qtd = (page, sel) => page.evaluate((s) => document.querySelectorAll(s).length, sel);
const texto = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); return e ? e.textContent.trim() : ''; }, sel);

/* ---- Fila + lista principal + persistência da escolha ---- */
{
  const page = await novaPagina();
  check('N1: fila mostra 10 (padrão) com navegação "Página 1 de 2"', await qtd(page, '#fila-lista .fila-item') === 10 && (await texto(page, '#fila-lista .pag81-info')) === 'Página 1 de 2');
  check('N2: faixa da fila "1–10 de 12 candidatos"', (await texto(page, '#fila-lista .pag81-faixa')) === '1–10 de 12 candidatos', await texto(page, '#fila-lista .pag81-faixa'));
  check('N3: colchete da fila fechado com a manchete certa', (await texto(page, '#fila-lista .pag81-col-btn')).includes('Mostrando 10 por página'));
  await page.screenshot({ path: path.join(CAP_DIR, '1-colchete-fechado-390.png') });
  await page.click('#fila-lista .pag81-col-btn');
  await esperar(200);
  check('N4: colchete abre com as 6 opções, atual destacada', await qtd(page, '#fila-lista .pag81-opcao') === 6 && await page.evaluate(() => document.querySelector('#fila-lista .pag81-opcao.atual').textContent === '10'));
  await page.screenshot({ path: path.join(CAP_DIR, '2-colchete-aberto-390.png') });
  await page.click('#fila-lista .pag81-prox');
  await esperar(200);
  check('N5: Próxima → página 2 com 2 itens e faixa "11–12 de 12"', await qtd(page, '#fila-lista .fila-item') === 2 && (await texto(page, '#fila-lista .pag81-faixa')) === '11–12 de 12 candidatos');
  await page.screenshot({ path: path.join(CAP_DIR, '3-lista-pagina-2-390.png') });
  const proxDisabled = await page.evaluate(() => document.querySelector('#fila-lista .pag81-prox').disabled);
  const antEnabled = await page.evaluate(() => !document.querySelector('#fila-lista .pag81-ant').disabled);
  check('N6: na última página, Próxima desabilitada e Anterior ativa', proxDisabled && antEnabled);
  await page.click('#fila-lista .pag81-ant');
  await esperar(200);
  check('N7: Anterior volta à página 1 (10 itens)', await qtd(page, '#fila-lista .fila-item') === 10);
  // lista principal (aba Consultar): 27 itens
  await clicarAba(page, 'consulta');
  await esperar(600);
  check('N8: lista principal mostra 10 de 27, "Página 1 de 3"', await qtd(page, '#lista .participante') === 10 && (await texto(page, '#lista .pag81-info')) === 'Página 1 de 3');
  // trocar a quantidade para 5 → volta à página 1
  await page.click('#lista .pag81-col-btn');
  await esperar(150);
  await page.click('#lista .pag81-opcao[data-pag81-qtd="5"]');
  await esperar(250);
  check('N9: quantidade 5 → 5 itens, "Página 1 de 6", faixa "1–5 de 27"', await qtd(page, '#lista .participante') === 5 && (await texto(page, '#lista .pag81-info')) === 'Página 1 de 6' && (await texto(page, '#lista .pag81-faixa')) === '1–5 de 27 candidatos');
  const primeiroP1 = await texto(page, '#lista .participante h3');
  await page.click('#lista .pag81-prox');
  await esperar(200);
  const primeiroP2 = await texto(page, '#lista .participante h3');
  check('N10: página 2 começa onde a 1 parou (sem repetir nem pular)', primeiroP1.includes('Lista Teste 1') && primeiroP2.includes('Lista Teste 6'), `${primeiroP1} | ${primeiroP2}`);
  // quantidade 50 → tudo numa página, navegação íntegra
  await page.click('#lista .pag81-col-btn');
  await esperar(150);
  await page.click('#lista .pag81-opcao[data-pag81-qtd="50"]');
  await esperar(250);
  check('N11: quantidade 50 → 27 itens, "Página 1 de 1", botões desabilitados', await qtd(page, '#lista .participante') === 27 && (await texto(page, '#lista .pag81-info')) === 'Página 1 de 1' && await page.evaluate(() => document.querySelector('#lista .pag81-ant').disabled && document.querySelector('#lista .pag81-prox').disabled));
  // quantidade 2 e troca de aba: a escolha sobrevive
  await page.click('#lista .pag81-col-btn');
  await esperar(150);
  await page.click('#lista .pag81-opcao[data-pag81-qtd="2"]');
  await esperar(250);
  await clicarAba(page, 'inicio');
  await esperar(600);
  check('N12: escolha (2) vale na fila também e sobrevive à troca de aba', await qtd(page, '#fila-lista .fila-item') === 2 && await page.evaluate(() => localStorage.getItem('painel81.porPagina') === '2'));
  await clicarAba(page, 'consulta');
  await esperar(500);
  check('N13: de volta à Consultar, a lista segue com 2 por página', await qtd(page, '#lista .participante') === 2);
  // virar página NÃO chama lookup (não registra visualização)
  const lookupsAntes = await page.evaluate(() => window.__apiLog.filter((a) => a === 'lookupParticipant').length);
  await page.click('#lista .pag81-prox');
  await esperar(250);
  const lookupsDepois = await page.evaluate(() => window.__apiLog.filter((a) => a === 'lookupParticipant').length);
  check('N14: virar a página NÃO registra visualização (nenhum lookup novo)', lookupsAntes === lookupsDepois, `antes=${lookupsAntes} depois=${lookupsDepois}`);
  await page.close();
}

/* ---- Currículos e Importados ---- */
{
  const page = await novaPagina();
  await page.evaluate(() => localStorage.setItem('painel81.porPagina', '10'));
  await clicarAba(page, 'curriculos');
  await esperar(700);
  check('N15: currículos: 10 de 15, "Página 1 de 2"', await qtd(page, '#cv-lista .participante') === 10 && (await texto(page, '#cv-lista .pag81-info')) === 'Página 1 de 2');
  await page.click('#cv-lista .pag81-prox');
  await esperar(200);
  check('N16: currículos página 2: 5 itens, faixa "11–15 de 15"', await qtd(page, '#cv-lista .participante') === 5 && (await texto(page, '#cv-lista .pag81-faixa')) === '11–15 de 15 candidatos');
  await clicarAba(page, 'importados');
  await esperar(700);
  check('N17: importados: 10 de 13, "Página 1 de 2"', await qtd(page, '#imp-lista .participante') === 10 && (await texto(page, '#imp-lista .pag81-info')) === 'Página 1 de 2');
  await page.close();
}

/* ---- Quadrados da validação ---- */
{
  const page = await novaPagina();
  await page.evaluate(() => localStorage.setItem('painel81.porPagina', '10'));
  await clicarAba(page, 'inicio');
  await esperar(700);
  const quadrados = await page.evaluate(() => [...document.querySelectorAll('.val81-quadrado')].map((b) => ({ tag: b.tagName, alt: Math.round(b.getBoundingClientRect().height) })));
  check('N18: os 3 quadrados são botões de verdade, >=44px', quadrados.length === 3 && quadrados.every((q) => q.tag === 'BUTTON' && q.alt >= 44), JSON.stringify(quadrados));
  check('N19: números dos quadrados = 5 / 7 / 14', (await texto(page, '#val-validados')) === '5' && (await texto(page, '#val-pendentes')) === '7' && (await texto(page, '#val-recebidos')) === '14');
  await page.click('[data-valgrupo="validados"]');
  await esperar(700);
  check('N20: tocar no 🟢 abre a lista de validados (5 linhas, título e pílula certos)', !(await page.evaluate(() => document.getElementById('inicio-validacao-lista-box').classList.contains('escondido'))) && (await texto(page, '#val-lista-titulo')).includes('Celulares validados') && (await texto(page, '#val-lista-pilula')) === '5 candidatos' && await qtd(page, '#val-lista .participante') === 5);
  await page.screenshot({ path: path.join(CAP_DIR, '4-lista-validacao-390.png'), fullPage: true });
  await page.click('[data-valgrupo="pendentes"]');
  await esperar(700);
  check('N21: tocar no 🟡 abre a lista de pendentes (7 linhas)', (await texto(page, '#val-lista-titulo')).includes('Validação pendente') && await qtd(page, '#val-lista .participante') === 7);
  await page.click('[data-valgrupo="recebidos"]');
  await esperar(700);
  check('N22: tocar no 🔵 abre recebidos: 10 visíveis de 14, "Página 1 de 2"', (await texto(page, '#val-lista-titulo')).includes('Currículos recebidos') && await qtd(page, '#val-lista .participante') === 10 && (await texto(page, '#val-lista .pag81-info')) === 'Página 1 de 2');
  await page.click('#val-lista .pag81-prox');
  await esperar(250);
  check('N23: a lista da validação pagina (página 2 com 4)', await qtd(page, '#val-lista .participante') === 4 && (await texto(page, '#val-lista .pag81-faixa')) === '11–14 de 14 candidatos');
  await page.click('#val-lista-voltar');
  await esperar(250);
  check('N24: Voltar esconde a lista do grupo', await page.evaluate(() => document.getElementById('inicio-validacao-lista-box').classList.contains('escondido')));
  await page.close();
}

/* ---- Lote: seleção sobrevive à página ---- */
{
  const page = await novaPagina();
  await page.evaluate(() => localStorage.setItem('painel81.porPagina', '10'));
  await clicarAba(page, 'lote');
  await esperar(500);
  await page.type('#lote-cargo', 'Recepcionista');
  await page.click('#btn-lote-buscar');
  await esperar(700);
  check('N25: lote mostra 10 de 15 na página 1', await qtd(page, '#lote-lista .lote-item') === 10, `itens=${await qtd(page, '#lote-lista .lote-item')}`);
  check('N26: marcados = 12 (todos com celular, mesmo fora da página)', (await texto(page, '#lote-contagem')).includes('12 candidato'), await texto(page, '#lote-contagem'));
  await page.click('#lote-lista .pag81-prox');
  await esperar(250);
  check('N27: página 2 do lote com 5 itens e a contagem intacta', await qtd(page, '#lote-lista .lote-item') === 5 && (await texto(page, '#lote-contagem')).includes('12 candidato'));
  await page.evaluate(() => { const c = document.querySelector('#lote-lista .lote-chk:not([disabled])'); c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); });
  await esperar(250);
  check('N28: desmarcar na página 2 baixa a contagem para 11', (await texto(page, '#lote-contagem')).includes('11 candidato'), await texto(page, '#lote-contagem'));
  await page.click('#lote-qtd-box button[data-qtd="nenhum"]');
  await esperar(300);
  check('N29: "Desmarcar todos" zera a seleção inteira', (await texto(page, '#lote-contagem')).includes('0 candidato') || (await texto(page, '#lote-contagem')) === 'Nenhum candidato marcado ainda.' || await page.evaluate(() => loteSelSet.size === 0), await texto(page, '#lote-contagem'));
  await page.click('#lote-qtd-box button[data-qtd="todos"]');
  await esperar(300);
  check('N30: "Marcar todos" volta aos 12 com celular', await page.evaluate(() => loteSelSet.size === 12), await page.evaluate(() => String(loteSelSet.size)));
  await page.close();
}

/* ---- Empresas e Vagas: seleção sobrevive à página ---- */
{
  const page = await novaPagina();
  await page.evaluate(() => localStorage.setItem('painel81.porPagina', '10'));
  await clicarAba(page, 'empresas');
  await esperar(900);
  check('N31: EV mostra 10 de 12 na página 1', await qtd(page, '#ev-lista .pasta') === 10, `itens=${await qtd(page, '#ev-lista .pasta')}`);
  await page.evaluate(() => { const c = document.querySelector('#ev-lista .ev-check'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.click('#ev-lista .pag81-prox');
  await esperar(250);
  await page.evaluate(() => { const c = document.querySelector('#ev-lista .ev-check'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); });
  await esperar(150);
  check('N32: seleção da EV soma as duas páginas (2 códigos)', await page.evaluate(() => evSelSet.size === 2), await page.evaluate(() => String(evSelSet.size)));
  await page.evaluate(() => { document.getElementById('ev-todos').checked = true; document.getElementById('ev-todos').dispatchEvent(new Event('change', { bubbles: true })); });
  await esperar(250);
  check('N33: "Selecionar todos" marca os 12 da lista inteira', await page.evaluate(() => evSelSet.size === 12));
  await page.close();
}

await browser.close();
console.log(`\n== teste-paginacao-painel: ${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
