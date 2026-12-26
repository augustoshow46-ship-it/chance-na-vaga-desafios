// Teste LOCAL da ação limparHistoricoParticipante (ordem do Augusto em
// 26 dez 2026): zerar SÓ o histórico de um participante — visualizações
// (cross.consultations), notas privadas dos recrutadores, linhas de
// atividade que mencionam o código e observações do grupo — SEM tocar
// no cadastro (ficha, pontuação, currículo), sem lápide e sem sumir das
// buscas. Poder do nível diretoria desbloqueado, como a exclusão.
// Sobe a função serverless com KV em memória (PANEL_LOCAL_KV=1) e
// usuários/participante TODOS fictícios. O relógio de teste roda DEPOIS
// da virada da manutenção (29/12) para todos os fictícios entrarem.
// Rode: PANEL_TESTE_AGORA_ISO=2026-12-29T12:00:00-03:00 node test/teste-zerar-historico.mjs
import http from 'node:http';
import { createRequire } from 'node:module';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = 'chave-teste-zerar-historico';

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');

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

async function painel(action, extra = {}, key = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (key) headers['x-panel-key'] = key;
  const resp = await fetch(`${base}/api/panel`, { method: 'POST', headers, body: JSON.stringify({ action, ...extra }) });
  return { status: resp.status, data: await resp.json().catch(() => ({})) };
}

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}

const USERS = [
  { id: 'augusto', label: 'Augusto (admin)', role: 'admin', senha: 'Teste!Augusto#2026', senha2: '24681357' },
  { id: 'aline', label: 'Aline', role: 'recruiter', senha: 'Teste!Aline#2026', senha2: '13572468' },
  { id: 'danilo', label: 'Danilo', role: 'recruiter', senha: 'Teste!Danilo#2026' },
];
function cnpjTeste(base12) {
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return base12 + String(dig(base12)) + String(dig(base12 + dig(base12)));
}
const CNPJ_GRUPO = cnpjTeste('112223330001');
const records = [
  { codigo: '7001', nome: 'TESTE ZERAR HISTORICO', celular: '11977776666', desafio: 'Desafio das Profissões', area: 'Cobrança', origem: 'whatsapp', data_hora: '26/12/2026 09:00:00', questoes_respondidas: '7', total_questoes: '7', acertos: '6', pontuacao: '900', vaga: 'Agente de Cobrança', nivel: '', detalhe: 'detalhe' },
];

await painel('seedUsers', {
  users: USERS.map((u) => ({
    id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha),
    ...(u.senha2 ? { dirHash: panel.hashPassword(u.senha2) } : {}),
  })),
}, process.env.PANEL_API_KEY);
await painel('syncParticipants', { records }, process.env.PANEL_API_KEY);

async function login(id) {
  const u = USERS.find((x) => x.id === id);
  const r = await painel('login', { username: id, password: u.senha });
  if (r.status !== 200) throw new Error(`login ${id}: ${r.status} ${JSON.stringify(r.data)}`);
  return r.data.token;
}
const identDe = (nome, cargo, cnpj) => ({ nome, cargo, nomeFantasia: 'Empresa Teste', cnpj, centroCusto: 'Matriz', emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });

// ---------- monta o histórico fictício ----------
// Danilo (RH comum, mesmo grupo da Aline): abre o cartão e anota.
const tokDanilo = await login('danilo');
{
  let r = await painel('saveIdentification', { token: tokDanilo, ...identDe('Danilo Teste', 'Recrutador', CNPJ_GRUPO) });
  check('Danilo salva a identificação', r.status === 200, `status=${r.status}`);
  r = await painel('lookupParticipant', { token: tokDanilo, codigo: '7001' });
  check('Danilo abre o cartão (visualização 1)', r.status === 200 && (r.data.cross.consultations || []).length === 1, `status=${r.status}`);
  r = await painel('saveNote', { token: tokDanilo, codigo: '7001', texto: 'nota privada do Danilo sobre o teste' });
  check('Danilo salva a nota privada', r.status === 200, `status=${r.status}`);
}
// Aline (diretoria do mesmo grupo): abre o cartão e observa pelo grupo.
const tokAline = await login('aline');
{
  let r = await painel('saveIdentification', { token: tokAline, ...identDe('Aline Teste', 'Diretora de RH', CNPJ_GRUPO), senha2: '13572468' });
  check('Aline salva a identificação de diretoria desbloqueada', r.status === 200 && r.data.diretoriaDesbloqueada === true, `status=${r.status}`);
  r = await painel('lookupParticipant', { token: tokAline, codigo: '7001' });
  check('Aline abre o cartão (visualização 2)', r.status === 200 && (r.data.cross.consultations || []).length === 2, `status=${r.status}`);
  check('Aline vê a observação do grupo ainda vazia', Array.isArray(r.data.groupObservations) && r.data.groupObservations.length === 0);
  r = await painel('addGroupObservation', { token: tokAline, codigo: '7001', texto: 'observação do grupo sobre o teste', tipo: 'geral' });
  check('Aline registra a observação do grupo', r.status === 200 && r.data.ok === true, `status=${r.status} ${JSON.stringify(r.data)}`);
}
// Augusto: abre o cartão (visualização 3) e confere o histórico montado.
let tokAugusto = await login('augusto');
{
  let r = await painel('saveIdentification', { token: tokAugusto, ...identDe('Augusto Teste', 'CEO', cnpjTeste('778889990001')), senha2: '24681357' });
  check('Augusto salva a identificação', r.status === 200, `status=${r.status}`);
  r = await painel('lookupParticipant', { token: tokAugusto, codigo: '7001' });
  check('Augusto abre o cartão (visualização 3)', r.status === 200 && (r.data.cross.consultations || []).length === 3, `status=${r.status} n=${r.data.cross && (r.data.cross.consultations || []).length}`);
}

// ---------- as travas da ação nova ----------
// (esta sessão do Augusto nasceu do saveIdentification desbloqueado;
// uma sessão NOVA nasce travada — é ela que prova o 403 sem desbloqueio)
tokAugusto = await login('augusto');
{
  let r = await painel('limparHistoricoParticipante', { token: tokDanilo, codigo: '7001' });
  check('Danilo (sem diretoria): zerar histórico → 403', r.status === 403, `status=${r.status}`);
  r = await painel('limparHistoricoParticipante', { token: tokAugusto, codigo: '7001' });
  check('Augusto SEM desbloquear a diretoria: zerar histórico → 403', r.status === 403, `status=${r.status}`);
  r = await painel('limparHistoricoParticipante', { token: tokAugusto, codigo: 'abc' });
  check('código não numérico → 400 (portão de código)', r.status === 400, `status=${r.status}`);
  r = await painel('unlockDiretoria', { token: tokAugusto, senha2: '24681357' });
  check('Augusto desbloqueia a diretoria', r.status === 200, `status=${r.status}`);
  r = await painel('limparHistoricoParticipante', { token: tokAugusto, codigo: '9999' });
  check('participante inexistente → 404', r.status === 404, `status=${r.status}`);
}

// ---------- o zeramento ----------
{
  const r = await painel('limparHistoricoParticipante', { token: tokAugusto, codigo: '7001' });
  check('zerar histórico → 200', r.status === 200 && r.data.ok === true, `status=${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);
  const ap = r.data.apagado || {};
  check('apagou as 3 visualizações', (ap.visualizacoes || []).length === 3, `n=${(ap.visualizacoes || []).length}`);
  check('apagou a nota do Danilo (devolvida no backup da resposta)', (ap.notas || []).length === 1 && ap.notas[0].texto.includes('nota privada do Danilo'), JSON.stringify(ap.notas));
  check('apagou a observação do grupo (devolvida no backup da resposta)', (ap.observacoesGrupo || []).length === 1 && (ap.observacoesGrupo[0].observacoes || []).length === 1, JSON.stringify(ap.observacoesGrupo).slice(0, 200));
  check('apagou linhas de atividade que mencionavam o código', (ap.atividades || 0) >= 3, `n=${ap.atividades}`);
}

// ---------- conferência: histórico vazio, cadastro intacto ----------
{
  let r = await painel('lookupParticipant', { token: tokDanilo, codigo: '7001' });
  check('depois de zerar: Danilo abre e o "quem viu" tem SÓ esta abertura', r.status === 200 && (r.data.cross.consultations || []).length === 1 && r.data.cross.consultations[0].meu === true, `status=${r.status} n=${r.data.cross && (r.data.cross.consultations || []).length}`);
  check('depois de zerar: a nota do Danilo sumiu', r.data.myNote === '', JSON.stringify(r.data.myNote));
  check('depois de zerar: observações do grupo vazias', Array.isArray(r.data.groupObservations) && r.data.groupObservations.length === 0);
  check('cadastro intacto: nome e celular do participante', r.data.participant.nome === 'TESTE ZERAR HISTORICO' && r.data.participant.celular === '11977776666', JSON.stringify({ n: r.data.participant.nome, c: r.data.participant.celular }));
  check('cadastro intacto: pontuação preservada', String(r.data.participant.pontuacao ?? (r.data.participant.resultado || {}).pontuacao ?? '') === '900', JSON.stringify(r.data.participant).slice(0, 200));
  r = await painel('listParticipants', { token: tokDanilo });
  const todos = [...(r.data.completos || []), ...(r.data.outros || []), ...(r.data.soParticiparam || [])];
  check('o participante continua aparecendo nas buscas/listas', todos.some((p) => String(p.codigo) === '7001'));
}

// ---------- idempotência: zera de novo e confere o rastro da conferência ----------
{
  let r = await painel('limparHistoricoParticipante', { token: tokAugusto, codigo: '7001' });
  check('segunda zeragem: apaga SÓ a abertura da conferência (1)', r.status === 200 && (r.data.apagado.visualizacoes || []).length === 1, `n=${r.data.apagado && (r.data.apagado.visualizacoes || []).length}`);
  check('segunda zeragem: notas e observações seguem zeradas', (r.data.apagado.notas || []).length === 0 && (r.data.apagado.observacoesGrupo || []).length === 0);
  r = await painel('limparHistoricoParticipante', { token: tokAugusto, codigo: '7001' });
  check('terceira zeragem: nada mais a apagar (0/0/0)', r.status === 200 && (r.data.apagado.visualizacoes || []).length === 0 && (r.data.apagado.notas || []).length === 0 && (r.data.apagado.observacoesGrupo || []).length === 0, JSON.stringify(r.data.apagado));
  r = await painel('syncParticipants', { records }, process.env.PANEL_API_KEY);
  check('sincronização posterior NÃO é afetada (sem lápide)', r.status === 200 && (r.data.skippedExcluidos || 0) === 0, JSON.stringify(r.data));
  r = await painel('lookupParticipant', { token: tokDanilo, codigo: '7001' });
  check('depois da sincronização, o participante continua abrindo normalmente', r.status === 200, `status=${r.status}`);
}

console.log(`\n== teste-zerar-historico: ${pass} PASS · ${fail} FAIL ==`);
server.close();
process.exit(fail ? 1 : 0);
