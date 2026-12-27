// Teste LOCAL do DESFECHO DA ENTREVISTA no cruzamento do candidato
// (pedido do Augusto, 27 dez 2026, ~11:15): o convite (cross.invites)
// só dizia QUEM convidou e QUANDO — faltava registrar o que
// ACONTECEU: COMPARECEU, NÃO COMPARECEU ou REMARCOU, com
// motivo/observação curto opcional (ex.: "não viu a mensagem").
// O desfecho é registro permanente em cross.entrevistaDesfechos:
//   - aparece no histórico cruzado de quem abre o cartão (inclusive
//     de outro recrutador e de outra empresa, como os convites e as
//     consultas de sempre — o cross é global; a separação por
//     empresa é a do podeVerParticipante: link restrito = 404);
//   - NÃO some quando o convite é retirado da pasta;
//   - quem registra: quem convidou, quem já registrou desfecho no
//     candidato (continuidade) ou o admin; desfazer: quem registrou
//     ou o admin;
//   - NUNCA aparece na Área do Participante (api/participante.js
//     não conhece o campo — guarda estática neste teste).
// TUDO fictício. Rode: node test/teste-desfecho-entrevista.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

process.env.PANEL_LOCAL_KV = '1';
const CHAVE_TESTE_69 = 'chave-teste-desfecho-69';
process.env.PANEL_API_KEY = CHAVE_TESTE_69;

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}

const server = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    try { req.body = raw ? JSON.parse(raw) : {}; } catch { req.body = {}; }
    if (req.url.startsWith('/api/participante')) return participante(req, res);
    return panel(req, res);
  });
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;

async function call(rota, action, extra = {}, key = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (key) headers['x-panel-key'] = key;
  const resp = await fetch(`${base}${rota}`, { method: 'POST', headers, body: JSON.stringify({ action, ...extra }) });
  return { status: resp.status, data: await resp.json().catch(() => ({})) };
}
const painel = (action, extra, key) => call('/api/panel', action, extra, key);

const USERS = [
  { id: 'marina', label: 'Marina (matriz)', role: 'recruiter', senha: 'Teste!Marina#2026' },
  { id: 'carlos', label: 'Carlos (filial)', role: 'recruiter', senha: 'Teste!Carlos#2026' },
  { id: 'paula', label: 'Paula (outra empresa)', role: 'recruiter', senha: 'Teste!Paula#2026' },
  { id: 'danilo', label: 'Danilo', role: 'recruiter', senha: 'Teste!Danilo#2026' },
  { id: 'sueli', label: 'Sueli', role: 'recruiter', senha: 'Teste!Sueli#2026' },
  { id: 'augusto', label: 'Augusto (admin)', role: 'admin', senha: 'Teste!Augusto#2026' },
];
function cnpjTeste(base12) {
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return base12 + String(dig(base12)) + String(dig(base12 + dig(base12)));
}
const CNPJ_MATRIZ = cnpjTeste('112223330001');
const CNPJ_FILIAL = cnpjTeste('112223330002');
const CNPJ_OUTRA = cnpjTeste('445556660001');
const CNPJ_ADMIN = cnpjTeste('998887770001');

await painel('seedUsers', { users: USERS.map((u) => ({ id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha) })) }, process.env.PANEL_API_KEY);
await painel('syncParticipants', {
  records: [
    { codigo: '7001', nome: 'DESFECHO TESTE UM', celular: '11977776666', desafio: 'Desafio das Profissões', area: 'Cobrança', origem: 'whatsapp', data_hora: '27/12/2026 09:00:00', questoes_respondidas: '7', total_questoes: '7', acertos: '6', pontuacao: '900', vaga: 'Agente de Cobrança', nivel: '', detalhe: 'detalhe' },
  ],
}, process.env.PANEL_API_KEY);
// Participante de LINK RESTRITO (só a Sueli enxerga) — planta direta
// no KV local, mesmo padrão dos testes das Etapas 62/64.
const KV = globalThis.__panelLocalKv;
KV.set('panel:vagalink:link69', { value: JSON.stringify({ id: 'link69', vagaTexto: 'Gerente (teste)', empresaNome: 'Empresa Teste', modalidade: 'A', ativo: true, recrutadores: ['sueli'] }), exp: null });
KV.set('panel:vagalink:index', { __set: true, members: new Set(['link69']), exp: null });
KV.set('panel:participant:7002', { value: JSON.stringify({ codigo: '7002', nome: 'DESFECHO TESTE RESTRITO', celular: '11977776667', area: 'Gestão', vaga: 'Gerente', data_hora: '27/12/2026 09:00:00', pontuacao: '500', origem: 'teste', vagaLinkId: 'link69' }), exp: null });
KV.get('panel:participants:index').members.add('7002');

async function entrar(u, ident) {
  const r = await painel('login', { username: u.id, password: u.senha });
  if (r.status !== 200) throw new Error(`login ${u.id}: ${r.status} ${JSON.stringify(r.data)}`);
  const token = r.data.token;
  const ri = await painel('saveIdentification', { token, ...ident, emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });
  if (ri.status !== 200) throw new Error(`ident ${u.id}: ${ri.status} ${JSON.stringify(ri.data)}`);
  return token;
}
const tokMarina = await entrar(USERS[0], { nome: 'Marina Souza', cargo: 'RH', nomeFantasia: 'Nova Brasil', cnpj: CNPJ_MATRIZ, centroCusto: 'Matriz SP' });
const tokCarlos = await entrar(USERS[1], { nome: 'Carlos Lima', cargo: 'RH', nomeFantasia: 'Nova Brasil', cnpj: CNPJ_FILIAL, centroCusto: 'Filial RJ' });
const tokPaula = await entrar(USERS[2], { nome: 'Paula Reis', cargo: 'RH', nomeFantasia: 'Outra Loja', cnpj: CNPJ_OUTRA, centroCusto: 'Loja Recife' });
const tokDanilo = await entrar(USERS[3], { nome: 'Danilo Melo', cargo: 'RH', nomeFantasia: 'Nova Brasil', cnpj: CNPJ_MATRIZ, centroCusto: 'Matriz SP' });
const tokSueli = await entrar(USERS[4], { nome: 'Sueli Prado', cargo: 'RH', nomeFantasia: 'Nova Brasil', cnpj: CNPJ_MATRIZ, centroCusto: 'Matriz SP' });
const tokAugusto = await entrar(USERS[5], { nome: 'Augusto Arias', cargo: 'Diretor', nomeFantasia: 'LA Brasil', cnpj: CNPJ_ADMIN, centroCusto: 'Central' });

// ---------- portões básicos ----------
let r = await painel('registrarDesfechoEntrevista', { codigo: '7001', desfecho: 'compareceu' });
check('D01: sem sessão → 401', r.status === 401, `status=${r.status}`);
r = await painel('registrarDesfechoEntrevista', { token: tokMarina, codigo: '7001', desfecho: 'faltou' });
check('D02: desfecho fora da lista (compareceu/não compareceu/remarcou) → 400', r.status === 400, `status=${r.status}`);
r = await painel('registrarDesfechoEntrevista', { token: tokMarina, codigo: '7999', desfecho: 'compareceu' });
check('D03: código inexistente → 404', r.status === 404, `status=${r.status}`);

// ---------- sem convite, sem desfecho ----------
r = await painel('registrarDesfechoEntrevista', { token: tokMarina, codigo: '7001', desfecho: 'compareceu' });
check('D04: candidato nunca convidado → 400 (não há entrevista para dar desfecho)', r.status === 400, `status=${r.status} ${JSON.stringify(r.data)}`);

// ---------- Marina convida ----------
r = await painel('toggleFolder', { token: tokMarina, codigo: '7001', folder: 'entrevista' });
check('D05: Marina move p/ pasta de entrevista (o convite nasce)', r.status === 200 && r.data.saved === true, JSON.stringify(r.data));
r = await painel('lookupParticipant', { token: tokMarina, codigo: '7001' });
check('D06: lookup da Marina: invitedByMe=true e entrevistaDesfechos=[] (campo novo presente)', r.status === 200 && r.data.cross.invitedByMe === true && Array.isArray(r.data.cross.entrevistaDesfechos) && r.data.cross.entrevistaDesfechos.length === 0, JSON.stringify(r.data.cross && r.data.cross.entrevistaDesfechos));

// ---------- quem não convidou não registra ----------
r = await painel('registrarDesfechoEntrevista', { token: tokCarlos, codigo: '7001', desfecho: 'compareceu' });
check('D07: Carlos (não convidou, sem desfecho, não é admin) → 403', r.status === 403, `status=${r.status}`);

// ---------- Marina registra o NÃO comparecimento ----------
r = await painel('registrarDesfechoEntrevista', { token: tokMarina, codigo: '7001', desfecho: 'nao-compareceu', obs: 'não viu a mensagem' });
check('D08: Marina registra NÃO compareceu com observação → 200', r.status === 200 && r.data.desfecho && r.data.desfecho.desfecho === 'nao-compareceu' && r.data.desfecho.obs === 'não viu a mensagem' && r.data.desfecho.nome === 'Marina' && r.data.desfecho.nomeFantasia === 'Nova Brasil' && Boolean(r.data.desfecho.ts), JSON.stringify(r.data));
const tsNaoCompareceu = r.data.desfecho.ts;

// ---------- o histórico cruzado aparece para os outros ----------
r = await painel('lookupParticipant', { token: tokCarlos, codigo: '7001' });
check('D09: Carlos (mesmo grupo) abre o cartão e VÊ o desfecho no cross', r.status === 200 && (r.data.cross.entrevistaDesfechos || []).length === 1 && r.data.cross.entrevistaDesfechos[0].desfecho === 'nao-compareceu' && r.data.cross.entrevistaDesfechos[0].obs === 'não viu a mensagem', JSON.stringify(r.data.cross && r.data.cross.entrevistaDesfechos));
r = await painel('lookupParticipant', { token: tokPaula, codigo: '7001' });
check('D10: Paula (outra empresa) também vê — o cross é o mesmo dos convites/consultas', r.status === 200 && (r.data.cross.entrevistaDesfechos || []).length === 1, JSON.stringify(r.data.cross && r.data.cross.entrevistaDesfechos));

// ---------- segundo desfecho: remarcou (ordem = mais recente primeiro) ----------
r = await painel('registrarDesfechoEntrevista', { token: tokMarina, codigo: '7001', desfecho: 'remarcou', obs: 'remarcou para sexta' });
check('D11: Marina registra o segundo desfecho (remarcou) → 200', r.status === 200, JSON.stringify(r.data));
const tsRemarcou = r.data.desfecho.ts;
r = await painel('lookupParticipant', { token: tokMarina, codigo: '7001' });
check('D12: lookup mostra 2 desfechos, o mais recente primeiro', r.status === 200 && r.data.cross.entrevistaDesfechos.length === 2 && r.data.cross.entrevistaDesfechos[0].desfecho === 'remarcou' && r.data.cross.entrevistaDesfechos[1].desfecho === 'nao-compareceu', JSON.stringify(r.data.cross.entrevistaDesfechos.map((d) => d.desfecho)));

// ---------- tirar da pasta NÃO apaga o histórico ----------
r = await painel('toggleFolder', { token: tokMarina, codigo: '7001', folder: 'entrevista' });
check('D13: Marina tira da pasta de entrevista (convite sai)', r.status === 200 && r.data.saved === false, JSON.stringify(r.data));
r = await painel('lookupParticipant', { token: tokMarina, codigo: '7001' });
check('D14: sem convite ativo, os 2 desfechos CONTINUAM no histórico cruzado', r.status === 200 && r.data.cross.invitedByMe === false && (r.data.cross.invites || []).length === 0 && r.data.cross.entrevistaDesfechos.length === 2, JSON.stringify(r.data.cross));

// ---------- continuidade: quem já registrou pode registrar de novo ----------
r = await painel('registrarDesfechoEntrevista', { token: tokMarina, codigo: '7001', desfecho: 'compareceu', obs: 'veio na data nova' });
check('D15: Marina (sem convite ativo, mas com desfechos dela) registra o comparecimento → 200', r.status === 200, JSON.stringify(r.data));
r = await painel('registrarDesfechoEntrevista', { token: tokPaula, codigo: '7001', desfecho: 'compareceu' });
check('D16: Paula (nunca convidou, sem desfecho, não é admin) → 403 mesmo com histórico existente', r.status === 403, `status=${r.status}`);

// ---------- admin registra ----------
r = await painel('registrarDesfechoEntrevista', { token: tokAugusto, codigo: '7001', desfecho: 'remarcou' });
check('D17: Augusto (admin) registra desfecho sem convite próprio → 200', r.status === 200, JSON.stringify(r.data));
const tsAdmin = r.data.desfecho.ts;

// ---------- desfazer: dono ou admin ----------
r = await painel('removerDesfechoEntrevista', { token: tokCarlos, codigo: '7001', ts: tsNaoCompareceu });
check('D18: Carlos tenta desfazer o desfecho da Marina → 403', r.status === 403, `status=${r.status}`);
r = await painel('removerDesfechoEntrevista', { token: tokMarina, codigo: '7001', ts: '2000-01-01T00:00:00.000Z' });
check('D19: desfazer com ts inexistente → 404', r.status === 404, `status=${r.status}`);
r = await painel('removerDesfechoEntrevista', { token: tokMarina, codigo: '7001', ts: tsRemarcou });
check('D20: Marina desfaz o próprio registro (remarcou) → 200', r.status === 200, JSON.stringify(r.data));
r = await painel('removerDesfechoEntrevista', { token: tokAugusto, codigo: '7001', ts: tsNaoCompareceu });
check('D21: Augusto (admin) desfaz o registro da Marina → 200', r.status === 200, JSON.stringify(r.data));
r = await painel('lookupParticipant', { token: tokCarlos, codigo: '7001' });
check('D22: restam 2 desfechos (compareceu da Marina + remarcou do Augusto)', r.status === 200 && r.data.cross.entrevistaDesfechos.length === 2 && r.data.cross.entrevistaDesfechos.some((d) => d.ts === tsAdmin), JSON.stringify(r.data.cross.entrevistaDesfechos.map((d) => d.desfecho)));

// ---------- separação por empresa (link restrito) ----------
r = await painel('registrarDesfechoEntrevista', { token: tokDanilo, codigo: '7002', desfecho: 'compareceu' });
check('D23: Danilo registra no candidato de link restrito que ele não vê → 404', r.status === 404, `status=${r.status}`);
r = await painel('lookupParticipant', { token: tokDanilo, codigo: '7002' });
check('D24: Danilo nem abre o cartão do restrito → 404', r.status === 404, `status=${r.status}`);
r = await painel('toggleFolder', { token: tokSueli, codigo: '7002', folder: 'entrevista' });
check('D25: Sueli (autorizada no link) convida o restrito', r.status === 200 && r.data.saved === true, JSON.stringify(r.data));
r = await painel('registrarDesfechoEntrevista', { token: tokSueli, codigo: '7002', desfecho: 'compareceu' });
check('D26: Sueli registra o desfecho do restrito → 200', r.status === 200, JSON.stringify(r.data));
r = await painel('lookupParticipant', { token: tokSueli, codigo: '7002' });
check('D27: Sueli vê o desfecho no cross do restrito', r.status === 200 && (r.data.cross.entrevistaDesfechos || []).length === 1 && r.data.cross.entrevistaDesfechos[0].desfecho === 'compareceu', JSON.stringify(r.data.cross && r.data.cross.entrevistaDesfechos));

// ---------- a Área do Participante nunca vê o desfecho ----------
const aqui = path.dirname(fileURLToPath(import.meta.url));
const fonteArea = fs.readFileSync(path.join(aqui, '..', 'api', 'participante.js'), 'utf8');
check('D28: api/participante.js NÃO conhece entrevistaDesfechos (nada vaza para a Área)', !fonteArea.includes('entrevistaDesfechos') && !fonteArea.includes('registrarDesfechoEntrevista'), '');
const fontePainel = fs.readFileSync(path.join(aqui, '..', 'api', 'panel.js'), 'utf8');
check('D29: a trava de manutenção segue intacta no panel.js (constante de liberação 28/12 10:00)', fontePainel.includes("MANUTENCAO_LIBERA_SP = '2026-12-28 10:00'"), '');

// ---------- a tela ----------
const fonteTela = fs.readFileSync(path.join(aqui, '..', 'painel', 'index.html'), 'utf8');
check('D30: a tela tem o bloco 🎤 Desfecho da entrevista e os campos df-*', fonteTela.includes('🎤 Desfecho da entrevista') && fonteTela.includes('id="df-desfecho"') && fonteTela.includes('id="df-obs"') && fonteTela.includes('id="df-erro"'), '');
check('D31: a tela tem as funções registrar/desfazer e as tags dos 3 desfechos', fonteTela.includes('async function registrarDesfechoEntrevista()') && fonteTela.includes('async function desfazerDesfechoEntrevista(ts)') && fonteTela.includes('✅ Compareceu à entrevista') && fonteTela.includes('❌ Não compareceu à entrevista') && fonteTela.includes('🔁 Entrevista remarcada'), '');

console.log(`\n== teste-desfecho-entrevista: ${pass} PASS, ${fail} FAIL ==`);
server.close();
process.exit(fail ? 1 : 0);
