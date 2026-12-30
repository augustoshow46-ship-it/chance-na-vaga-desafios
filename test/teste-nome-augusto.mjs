// Teste LOCAL — NOME DO AUGUSTO EM MAIÚSCULA (30 dez 2026, pedido
// dele às 18:10: "o meu nome tá aparecendo minúsculo... coloca só
// Luis com L maiúsculo em tudo, Luis com S — tá aparecendo nas
// pesquisas que eu olho").
// DIAGNÓSTICO (produção, 30 dez 2026): a identificação dele estava
// salva como "luis augusto" (minúsculas) e cada registro histórico
// (consulta/quem viu, visualização do importado, importadoPor, recado)
// gravou o primeiro nome da época — "luis".
// CORREÇÃO: (1) FONTE — a identificação passa a "Luis Augusto" e todo
// registro novo nasce certo; (2) EXIBIÇÃO — as respostas do painel
// normalizam o nome DELE: objeto {userId:'augusto', nome:<mesmo nome,
// outra caixa>} sai com o primeiro nome ATUAL, e os mapas que
// descartam o userId (consultations do cartão, registradoPor do
// recado) resolvem por nomeExibicaoAutor. A troca SÓ acontece quando
// o nome gravado é o mesmo nome com caixa diferente, e SÓ na conta
// dele — nome de outra pessoa passa byte a byte. O registro gravado
// NÃO é reescrito (prova: o KV segue com "luis" no histórico).
// TUDO fictício, KV em memória. Rode: node test/teste-nome-augusto.mjs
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
check('F1: painel 94.2 na página e no versao.json',
  painelHtml.includes("var VERSAO_PAINEL = '94.2'") && versaoJson.versao === '94.2');
const fontePanel = fs.readFileSync(path.join(RAIZ, 'api', 'panel.js'), 'utf8');
check('F2: normalização presente no servidor (cache do dono + varredura da resposta + mapas)',
  fontePanel.includes('function normalizarNomeDonoNaResposta(')
  && fontePanel.includes('function nomeExibicaoAutor(')
  && fontePanel.includes('function registrarNomeDono(')
  && fontePanel.includes('nome: nomeExibicaoAutor(c.userId, c.nome)')
  && fontePanel.includes('nomeExibicaoAutor(rec.registradoPor.userId, rec.registradoPor.nome)'));
const fonteCv = fs.readFileSync(path.join(RAIZ, 'api', '_curriculo.js'), 'utf8');
check('F3: visualizações do importado carregam o userId (a tela ignora; a API normaliza)',
  fonteCv.includes('userId: v.userId || '));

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
async function part(action, extra = {}) {
  const resp = await fetch(`${base}/api/participante`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...extra }) });
  return { status: resp.status, data: await resp.json().catch(() => ({})) };
}
const KEY = process.env.PANEL_API_KEY;
const kv = globalThis.__panelLocalKv;
const setJson = (k, v) => kv.set(k, { value: JSON.stringify(v), exp: null });
const getJson = (k) => { const it = kv.get(k); return it && !it.__set ? JSON.parse(it.value) : null; };
function cnpjTeste(base12) {
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const rr = s % 11; return rr < 2 ? 0 : 11 - rr; };
  return base12 + String(dig(base12)) + String(dig(base12 + dig(base12)));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

// Identificações COMO ESTÃO EM PRODUÇÃO hoje: a dele em minúsculas.
r = await painel('saveIdentification', { nome: 'luis augusto', cargo: 'Recrutador', nomeFantasia: 'L A BRASIL', cnpj: cnpjTeste('089113830001'), centroCusto: 'Paulista', emailRecuperacao: 'augusto@teste.com', celularRecuperacao: '11987650001' }, null, tokA);
check('S1: identificação do Augusto salva em minúsculas (réplica de produção)', r.data.ok === true, JSON.stringify(r.data).slice(0, 200));
r = await painel('saveIdentification', { nome: 'danilo Pires de Almeida', cargo: 'Recrutador', nomeFantasia: 'Empresa do Danilo', cnpj: cnpjTeste('112223330001'), centroCusto: 'Unidade', emailRecuperacao: 'danilo@teste.com', celularRecuperacao: '11987650002' }, null, tokD);
check('S2: identificação do Danilo salva (primeiro nome minúsculo, como em produção)', r.data.ok === true, JSON.stringify(r.data).slice(0, 200));

// Participante + importado com histórico DELE em minúsculas.
await painel('syncParticipants', { records: [
  { codigo: '55550001', nome: 'Candidata Teste', celular: '11977770001', desafio: 'Desafio das Profissões', area: 'Vendas', vaga: '', data_hora: '20/12/2026 10:00:00', pontuacao: '1500', acertos: '10', questoes_respondidas: '15', total_questoes: '15', nivel: 'Bom', detalhe: '', origem: 'ferramenta' },
] }, KEY);
kv.set('panel:acd:travado', { value: '0', exp: null }); // Arquivo liberado neste teste (a trava tem bateria própria)
setJson('panel:cvimpmeta:imp-teste-nome1', {
  id: 'imp-teste-nome1', codigo: 'IMP-9001', nomeArquivo: 'cv-teste.pdf', tipo: 'pdf', tamanhoBytes: 1234, paginas: 1,
  importadoEm: '2026-12-29T10:00:00.000Z',
  importadoPor: { userId: 'augusto', nome: 'luis', ts: '2026-12-29T10:00:00.000Z' },
  visualizacoes: [{ userId: 'augusto', nome: 'luis', nomeFantasia: 'L A BRASIL', ts: '2026-12-29T11:00:00.000Z' }],
  dados: { nome: 'Importado Teste', celular: '11977770009', email: '', cep: '', cidade: '', uf: '', bairro: '' },
  triagem: { status: 'ok', rotulo: '', faltantes: [], sensiveis: [] },
});
kv.set('panel:cvimp:index', { __set: true, members: new Set(['imp-teste-nome1']), exp: null });

/* ---------- 1) ANTES da correção: aparece "luis" (o defeito) ---------- */
r = await painel('lookupParticipant', { codigo: '55550001' }, null, tokA);
const consAntes = (r.data.cross || {}).consultations || [];
check('A1: antes da correção, a consulta dele sai "luis" no cartão (o defeito relatado)',
  consAntes.length >= 1 && consAntes[0].nome === 'luis', JSON.stringify(consAntes));
// Recado escrito AINDA com a identificação minúscula (snapshot "luis").
r = await painel('addCandidateNote', { codigo: '55550001', texto: 'Recado antigo de teste.' }, null, tokA);
check('A2: recado antigo gravado (com snapshot "luis")', r.data.ok === true, JSON.stringify(r.data).slice(0, 160));
// E o CANDIDATO, na Área dele, também vê "luis" — no "quem viu" e no
// recado (complemento dele: "para não aparecer para o candidato").
setJson('part:session:tok-cand-nome', { celular: '11977770001', criadoEm: new Date().toISOString() });
r = await part('consultar', { token: 'tok-cand-nome', codigo: '55550001' });
const viuAntes = r.data.visualizacoes || [];
const recAntes = r.data.recados || [];
check('A3: ANTES — o candidato vê "luis" no "quem viu" da Área dele',
  viuAntes.length >= 1 && viuAntes.every((v) => v.nome === 'luis'), JSON.stringify(viuAntes));
check('A4: ANTES — o candidato vê "luis" no recado da equipe',
  recAntes.length >= 1 && recAntes[0].nome === 'luis', JSON.stringify(recAntes));

/* ---------- 2) CORREÇÃO DA FONTE ---------- */
r = await painel('saveIdentification', { nome: 'Luis Augusto', cargo: 'Recrutador', nomeFantasia: 'L A BRASIL', cnpj: cnpjTeste('089113830001'), centroCusto: 'Paulista' }, null, tokA);
check('B1: identificação corrigida salva (sem mexer em mais nada)', r.data.ok === true, JSON.stringify(r.data).slice(0, 200));
r = await painel('me', {}, null, tokA);
check('B2: "me" devolve a identificação com a grafia certa: "Luis Augusto"',
  r.data.ident && r.data.ident.nome === 'Luis Augusto', JSON.stringify(r.data.ident));
check('B3: username/label intactos (login segue "augusto", label segue o mesmo)',
  r.data.userId === 'augusto' && r.data.label === 'Augusto (admin)', JSON.stringify({ u: r.data.userId, l: r.data.label }));

/* ---------- 3) DEPOIS: histórico antigo exibe "Luis" ---------- */
r = await painel('lookupParticipant', { codigo: '55550001' }, null, tokA);
const consDepois = (r.data.cross || {}).consultations || [];
check('C1: no cartão, TODAS as consultas dele (a antiga e a nova) exibem "Luis"',
  consDepois.length >= 2 && consDepois.every((c) => c.nome === 'Luis'), JSON.stringify(consDepois.map((c) => c.nome)));
const crossKv = getJson('panel:cross:55550001') || {};
check('C2: o registro GRAVADO segue com o snapshot antigo "luis" (correção é de exibição, sem reescrever histórico)',
  (crossKv.consultations || []).some((c) => c.userId === 'augusto' && c.nome === 'luis'),
  JSON.stringify((crossKv.consultations || []).map((c) => c.nome)));

/* ---------- 3B) REPARO DOS REGISTROS QUE O CANDIDATO LÊ ---------- */
// A Área do candidato lê os snapshots GRAVADOS — a exibição do painel
// não alcança lá. A ação corrigirGrafiaNomeDono regrava os snapshots
// dele (consultas + recados) com a grafia atual.
r = await painel('unlockDiretoria', { senha2: USERS[0].senha2 }, null, tokA);
check('R0: diretoria desbloqueada na sessão dele', r.data.ok === true && r.data.diretoriaDesbloqueada === true, JSON.stringify(r.data).slice(0, 160));
r = await painel('corrigirGrafiaNomeDono', {}, null, tokA);
check('R1: reparo corrige a consulta antiga e o recado antigo dele',
  r.data.ok === true && r.data.consultasCorrigidas >= 1 && r.data.recadosCorrigidos >= 1, JSON.stringify(r.data));
const crossKv2 = getJson('panel:cross:55550001') || {};
const recsKv = getJson('panel:recados:55550001') || [];
check('R2: no KV, não resta "luis" dele nas consultas nem nos recados',
  (crossKv2.consultations || []).every((c) => c.userId !== 'augusto' || c.nome === 'Luis')
  && recsKv.every((rec) => !rec.registradoPor || rec.registradoPor.userId !== 'augusto' || rec.registradoPor.nome === 'Luis'),
  JSON.stringify({ cons: (crossKv2.consultations || []).map((c) => c.nome), recs: recsKv.map((rec) => rec.registradoPor && rec.registradoPor.nome) }));
r = await painel('corrigirGrafiaNomeDono', {}, null, tokA);
check('R3: reparo é idempotente (segunda rodada não acha mais nada)',
  r.data.ok === true && r.data.consultasCorrigidas === 0 && r.data.recadosCorrigidos === 0, JSON.stringify(r.data));
r = await painel('corrigirGrafiaNomeDono', {}, null, tokD);
check('R4: outro recrutador NÃO roda o reparo (só o Augusto admin)', r.status === 403, `status=${r.status}`);
r = await part('consultar', { token: 'tok-cand-nome', codigo: '55550001' });
const viuDepois = r.data.visualizacoes || [];
const recDepois = r.data.recados || [];
check('R5: DEPOIS — o candidato vê "Luis" no "quem viu" da Área dele',
  viuDepois.length >= 1 && viuDepois.every((v) => v.nome === 'Luis'), JSON.stringify(viuDepois));
check('R6: DEPOIS — o candidato vê "Luis" no recado da equipe',
  recDepois.length >= 1 && recDepois.every((rec) => rec.nome === 'Luis'), JSON.stringify(recDepois));

/* ---------- 4) na visão de OUTRO recrutador ---------- */
await painel('me', {}, null, tokD); // aquece o cache do nome do dono na sessão do Danilo
await sleep(60);
r = await painel('lookupParticipant', { codigo: '55550001' }, null, tokD);
const consDanilo = (r.data.cross || {}).consultations || [];
const othersDanilo = (r.data.cross || {}).consultedByOthers || [];
check('D1: o Danilo vê as consultas do Augusto como "Luis" (lista completa)',
  consDanilo.filter((c) => !c.meu).length >= 1 && consDanilo.filter((c) => !c.meu).every((c) => c.nome === 'Luis'),
  JSON.stringify(consDanilo));
check('D2: o Danilo vê o selo "já consultado por" do Augusto como "Luis"',
  othersDanilo.length >= 1 && othersDanilo.every((c) => c.nome === 'Luis'), JSON.stringify(othersDanilo));
check('D3: o nome do PRÓPRIO Danilo segue "danilo" — INTOCADO (a correção é só do Augusto)',
  consDanilo.filter((c) => c.meu).length >= 1 && consDanilo.filter((c) => c.meu).every((c) => c.nome === 'danilo'),
  JSON.stringify(consDanilo.filter((c) => c.meu)));

/* ---------- 5) importado: importadoPor + visualizações ---------- */
r = await painel('registrarConsultaImportado', { id: 'imp-teste-nome1' }, null, tokA);
const imp = r.data.curriculoImportado || {};
check('E1: importadoPor antigo exibe "Luis" (snapshot "luis" normalizado)',
  imp.importadoPor && imp.importadoPor.nome === 'Luis', JSON.stringify(imp.importadoPor));
check('E2: visualizações do importado — a antiga e a nova exibem "Luis"',
  Array.isArray(imp.visualizacoes) && imp.visualizacoes.length >= 2 && imp.visualizacoes.every((v) => v.nome === 'Luis'),
  JSON.stringify(imp.visualizacoes));
const metaKv = getJson('panel:cvimpmeta:imp-teste-nome1') || {};
check('E3: a meta GRAVADA segue com o snapshot antigo "luis" (exibição, não reescrita)',
  metaKv.importadoPor && metaKv.importadoPor.nome === 'luis'
  && (metaKv.visualizacoes || []).some((v) => v.userId === 'augusto' && v.nome === 'luis'),
  JSON.stringify(metaKv.importadoPor));

/* ---------- 6) recado ao candidato (registradoPor) ---------- */
r = await painel('addCandidateNote', { codigo: '55550001', texto: 'Recado de teste do nome.' }, null, tokA);
check('F1: recado gravado', r.data.ok === true, JSON.stringify(r.data).slice(0, 160));
r = await painel('lookupParticipant', { codigo: '55550001' }, null, tokA);
const notas = r.data.candidateNotes || [];
check('F2: recado novo já nasce com "Luis" (fonte corrigida)',
  notas.length >= 1 && notas[0].registradoPor.nome === 'Luis', JSON.stringify(notas[0] || {}));

/* ---------- 7) regressões rápidas ---------- */
r = await painel('resumoInicio', {}, null, tokA);
check('G1: resumoInicio segue respondendo', r.data.ok === true, JSON.stringify(r.data).slice(0, 120));
r = await painel('adminListUsers', {}, null, tokA);
const uA = (r.data.users || []).find((u) => u.id === 'augusto');
const uD = (r.data.users || []).find((u) => u.id === 'danilo');
check('G2: adminListUsers — Augusto com "Luis Augusto"; Danilo com o nome dele intacto',
  uA && uA.ident.nome === 'Luis Augusto' && uD && uD.ident.nome === 'danilo Pires de Almeida',
  JSON.stringify({ a: uA && uA.ident, d: uD && uD.ident }));

console.log(`\nRESULTADO: ${pass} PASS · ${fail} FAIL`);
server.close();
process.exit(fail ? 1 : 0);
