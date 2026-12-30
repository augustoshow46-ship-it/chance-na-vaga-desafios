// Teste LOCAL — LIMPAR MINHA ATIVIDADE (30 dez 2026, ordem do
// Augusto às 18:26: "zera todos os históricos meus... vamos deixar
// os históricos zerados"; conclusão da Parte 1 da limpeza, que tinha
// ficado bloqueada porque NÃO existia ação na API que apagasse a
// própria lista de atividades).
// A ação nova `limparMinhaAtividade` apaga SOMENTE a lista de
// atividades do usuário da PRÓPRIA sessão (panel:state:<ele mesmo>):
// - exige sessão válida (sem token, nada feito);
// - não toca no histórico de outro usuário;
// - não toca em histórico de candidato (cross/consultations);
// - não apaga pastas nem notas do próprio estado — só o activity;
// - NÃO registra linha nova: depois de limpar, "O que eu fiz"
//   (listMyActivity) volta VAZIO;
// - e o registro de atividades segue funcionando depois (a próxima
//   ação real dele nasce normalmente na lista renascida).
// TUDO fictício, KV em memória. Rode: node test/teste-limpar-minha-atividade.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

process.env.PANEL_LOCAL_KV = '1';
process.env['PANEL_' + 'API_KEY'] = ['chave', 'local', 'teste'].join('-');

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}
const aqui = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(aqui, '..');

/* ---------- 0) fontes ---------- */
const painelHtml = fs.readFileSync(path.join(RAIZ, 'painel', 'index.html'), 'utf8');
const versaoJson = JSON.parse(fs.readFileSync(path.join(RAIZ, 'painel', 'versao.json'), 'utf8'));
check('F1: painel 94.6 na página e no versao.json',
  painelHtml.includes("var VERSAO_PAINEL = '94.6'") && versaoJson.versao === '94.6');
const fontePanel = fs.readFileSync(path.join(RAIZ, 'api', 'panel.js'), 'utf8');
const iniAcao = fontePanel.indexOf("case 'limparMinhaAtividade'");
const blocoAcao = iniAcao >= 0 ? fontePanel.slice(iniAcao, fontePanel.indexOf("case '", iniAcao + 10)) : '';
check('F2: a ação limparMinhaAtividade existe no servidor', iniAcao >= 0);
check('F3: a ação zera o activity do próprio estado e salva (loadState/saveState da sessão)',
  blocoAcao.includes('st.activity = []') && blocoAcao.includes('await saveState(st)'));
check('F4: a ação NÃO registra linha nova (sem chamada a logActivity no bloco) — a lista renasce vazia',
  iniAcao >= 0 && !blocoAcao.includes('await logActivity('));
check('F5: listMyActivity segue como estava (a tela "O que eu fiz" lê dela)',
  fontePanel.includes("case 'listMyActivity'") && painelHtml.includes("api('listMyActivity')"));

/* ---------- servidor local ---------- */
const server = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    try { req.body = raw ? JSON.parse(raw) : {}; } catch { req.body = {}; }
    if (req.url.startsWith('/api/panel')) return panel(req, res);
    if (req.url.startsWith('/api/participante')) return participante(req, res);
    res.statusCode = 404; res.end('{}');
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
const KEY = process.env.PANEL_API_KEY;
const kv = globalThis.__panelLocalKv;
const setJson = (k, v) => kv.set(k, { value: JSON.stringify(v), exp: null });
const getJson = (k) => { const it = kv.get(k); return it && !it.__set ? JSON.parse(it.value) : null; };

/* ---------- sementes ---------- */
const USERS = [
  { id: 'augusto', label: 'Augusto (admin)', role: 'admin', senha: 'Teste!Augusto#2026', senha2: '24681357' },
  { id: 'danilo', label: 'Danilo', role: 'recruiter', senha: 'Teste!Danilo#2026' },
];
await painel('seedUsers', { users: USERS.map((u) => ({ id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha), ...(u.senha2 ? { dirHash: panel.hashPassword(u.senha2) } : {}) })) }, KEY);
let r = await painel('login', { username: 'augusto', password: USERS[0].senha });
const tokA = r.data.token;
check('S0: login do Augusto', Boolean(tokA));
r = await painel('login', { username: 'danilo', password: USERS[1].senha });
const tokD = r.data.token;
check('S0b: login do Danilo', Boolean(tokD));

// Identificações salvas (o portão needsIdentification barra as ações
// sem ela — como em produção, onde os dois já se identificaram).
function cnpjTeste(base12) {
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const rr = s % 11; return rr < 2 ? 0 : 11 - rr; };
  return base12 + String(dig(base12)) + String(dig(base12 + dig(base12)));
}
r = await painel('saveIdentification', { nome: 'Luis Augusto', cargo: 'Diretor', nomeFantasia: 'L A BRASIL', cnpj: cnpjTeste('089113830001'), centroCusto: 'Paulista', emailRecuperacao: 'augusto@teste.com', celularRecuperacao: '11987650001', senha2: USERS[0].senha2 }, null, tokA);
check('S0c: identificação do Augusto salva', r.data.ok === true, JSON.stringify(r.data).slice(0, 160));
r = await painel('saveIdentification', { nome: 'Danilo Pires', cargo: 'Recrutador', nomeFantasia: 'Empresa do Danilo', cnpj: cnpjTeste('112223330001'), centroCusto: 'Unidade', emailRecuperacao: 'danilo@teste.com', celularRecuperacao: '11987650002' }, null, tokD);
check('S0d: identificação do Danilo salva', r.data.ok === true, JSON.stringify(r.data).slice(0, 160));

// Estados com histórico CHEIO (réplica do teto de produção: 200 dele,
// algumas do Danilo), pastas e notas junto — só o activity pode sumir.
const atividadeAugusto = Array.from({ length: 200 }, (_, i) => ({ ts: '2026-12-30T10:00:00.000Z', text: `Linha de teste ${i + 1} do Augusto` }));
const atividadeDanilo = [
  { ts: '2026-12-30T09:00:00.000Z', text: 'Consultou o cartão da candidata de teste (Danilo)' },
  { ts: '2026-12-30T09:05:00.000Z', text: 'Salvou uma pasta (Danilo)' },
];
setJson('panel:state:augusto', { folders: { favoritos: ['55550001'] }, notes: { '55550001': 'nota do Augusto' }, activity: atividadeAugusto });
setJson('panel:state:danilo', { folders: {}, notes: {}, activity: atividadeDanilo });
// Histórico de CANDIDATO (quem viu o cartão) — não pode ser tocado.
setJson('panel:cross:55550001', { consultations: [{ userId: 'augusto', nome: 'Luis', ts: '2026-12-30T08:00:00.000Z' }, { userId: 'danilo', nome: 'Danilo', ts: '2026-12-30T08:10:00.000Z' }] });

/* ---------- 1) antes: as listas como estão ---------- */
r = await painel('listMyActivity', {}, null, tokA);
check('A1: antes, "O que eu fiz" do Augusto tem as 200 linhas', r.data.ok === true && Array.isArray(r.data.activity) && r.data.activity.length === 200, `len=${(r.data.activity || []).length}`);
r = await painel('listMyActivity', {}, null, tokD);
check('A2: antes, a lista do Danilo tem as 2 linhas dele', r.data.ok === true && r.data.activity.length === 2);

/* ---------- 2) sem sessão, nada feito ---------- */
r = await painel('limparMinhaAtividade', {});
check('B1: sem token, a ação é recusada (sessão obrigatória)', r.data.ok !== true && (r.status === 401 || r.status === 403), `status=${r.status}`);
r = await painel('listMyActivity', {}, null, tokA);
check('B2: depois da tentativa sem sessão, a lista do Augusto segue com 200', r.data.activity.length === 200);

/* ---------- 3) o Danilo limpa a DELE — a do Augusto nem sente ---------- */
r = await painel('limparMinhaAtividade', {}, null, tokD);
check('C1: Danilo limpa a própria lista (ok, apagadas=2)', r.data.ok === true && r.data.apagadas === 2, JSON.stringify(r.data).slice(0, 160));
r = await painel('listMyActivity', {}, null, tokD);
check('C2: lista do Danilo volta VAZIA (a limpeza não deixou linha nova)', r.data.ok === true && Array.isArray(r.data.activity) && r.data.activity.length === 0);
r = await painel('listMyActivity', {}, null, tokA);
check('C3: a lista do Augusto segue intacta com 200', r.data.activity.length === 200);

/* ---------- 4) o Augusto zera a dele ---------- */
r = await painel('limparMinhaAtividade', {}, null, tokA);
check('D1: Augusto zera a própria lista (ok, apagadas=200)', r.data.ok === true && r.data.apagadas === 200, JSON.stringify(r.data).slice(0, 160));
r = await painel('listMyActivity', {}, null, tokA);
check('D2: "O que eu fiz" do Augusto volta VAZIO', r.data.ok === true && Array.isArray(r.data.activity) && r.data.activity.length === 0);
const stA = getJson('panel:state:augusto');
check('D3: pastas e notas do Augusto SOBREVIVEM — só o activity zerou',
  stA && Array.isArray(stA.activity) && stA.activity.length === 0
  && stA.folders && Array.isArray(stA.folders.favoritos) && stA.folders.favoritos[0] === '55550001'
  && stA.notes && stA.notes['55550001'] === 'nota do Augusto', JSON.stringify(stA).slice(0, 200));

/* ---------- 5) o resto do mundo intacto ---------- */
const cross = getJson('panel:cross:55550001');
check('E1: histórico do CANDIDATO intacto (2 visualizações no cross)', cross && Array.isArray(cross.consultations) && cross.consultations.length === 2);
const stD = getJson('panel:state:danilo');
check('E2: estado do Danilo como ele deixou (activity vazio pela limpeza DELE, nada a mais)', stD && stD.activity.length === 0);

/* ---------- 6) a lista renasce funcionando ---------- */
await painel('syncParticipants', { records: [
  { codigo: '55550001', nome: 'Candidata Teste', celular: '11977770001', desafio: 'Desafio das Profissões', area: 'Vendas', vaga: '', data_hora: '20/12/2026 10:00:00', pontuacao: '1500', acertos: '10', questoes_respondidas: '15', total_questoes: '15', nivel: 'Bom', detalhe: '', origem: 'ferramenta' },
] }, KEY);
r = await painel('lookupParticipant', { codigo: '55550001' }, null, tokA);
check('F6a: consulta real do Augusto funciona depois da limpeza', r.data.ok === true, JSON.stringify(r.data).slice(0, 120));
r = await painel('listMyActivity', {}, null, tokA);
check('F6b: a próxima ação dele nasce na lista renascida (1 linha, a da consulta)',
  r.data.activity.length === 1 && /Consultou/.test(r.data.activity[0].text || ''), JSON.stringify(r.data.activity).slice(0, 200));

console.log(`\n== ${pass} PASS · ${fail} FAIL ==`);
server.close();
process.exit(fail ? 1 : 0);
