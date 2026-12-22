// Teste LOCAL do REGISTRO DE CONTRATAÇÃO COMPLETO (item 17 do
// cabeçalho do panel.js; pedido do Augusto, 21 dez 2026, 23:37):
//  1) REGIMES: a lista fechada REGIMES_CONTRATACAO (CLT, PJ +
//     Temporário, Intermitente, Estágio, Aprendiz, Autônomo, Diarista
//     — cada um com base legal oficial) grava no registro de
//     contratação; regime fora da lista é recusado.
//  2) NÃO CONTRATOU: registerNaoContratacao grava os motivos com a
//     trava de dono (409/403); do mesmo fluxo, o setGroupAlert nasce
//     junto e aparece para TODO o grupo — e para ninguém de fora,
//     nem na Área do Participante.
//  3) PERMISSÃO: registrar alerta e motivos NÃO exige diretoria —
//     recrutador comum (sem segunda senha) registra; importar e
//     excluir seguem 403 para ele.
// Melhoria ESTRITAMENTE ADITIVA: nenhum usuário deste teste tem
// dirHash e nenhum fluxo de login/seed/sessão é alterado.
// Rode: node test/teste-contratacao-regimes.mjs
import http from 'node:http';
import { createRequire } from 'node:module';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = ['chave', 'teste', 'regimes', '2026'].join('-');

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');

const USERS = [
  { id: 'marina', label: 'Marina (matriz)', role: 'recruiter', senha: 'Teste!Marina#2026' },
  { id: 'carlos', label: 'Carlos (filial)', role: 'recruiter', senha: 'Teste!Carlos#2026' },
  { id: 'paula', label: 'Paula (outra empresa)', role: 'recruiter', senha: 'Teste!Paula#2026' },
  { id: 'augusto', label: 'Augusto (admin)', role: 'admin', senha: 'Teste!Augusto#2026' },
];

const records = [
  { codigo: '7001', nome: 'Participante Teste Um', celular: '11999990001', desafio: 'Desafio das Profissões',
    area: 'Vendas', origem: 'whatsapp', data_hora: '18/12/2026 15:53:00', salvou_pontuacao: 'sim',
    questoes_respondidas: '5', total_questoes: '5', acertos: '5', pontuacao: '830',
    vaga: 'Vendedor externo', nivel: '', detalhe: 'detalhe de teste' },
  { codigo: '7002', nome: 'Participante Teste Dois', celular: '84988887777', desafio: 'Desafio das Profissões',
    area: '', origem: 'whatsapp', data_hora: '17/12/2026 16:41:38', salvou_pontuacao: 'sim',
    questoes_respondidas: '4', total_questoes: '5', acertos: '4', pontuacao: '529',
    vaga: 'Assistente de atendimento', nivel: '', detalhe: '' },
  { codigo: '7003', nome: 'Participante Teste Tres', celular: '21977776666', desafio: 'Desafio das Profissões',
    area: 'Limpeza', origem: 'whatsapp', data_hora: '17/12/2026 10:00:00', salvou_pontuacao: 'sim',
    questoes_respondidas: '5', total_questoes: '5', acertos: '3', pontuacao: '410',
    vaga: 'Diarista', nivel: '', detalhe: '' },
];
const CEL_UM = '11999990001';

function cnpjTeste(base12) {
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
  const d1 = dig(base12); const d2 = dig(base12 + d1);
  return base12 + String(d1) + String(d2);
}
const CNPJ_MATRIZ = cnpjTeste('112223330001'); // raiz 11222333
const CNPJ_FILIAL = cnpjTeste('112223330002'); // MESMA raiz
const CNPJ_OUTRA = cnpjTeste('445556660001');  // outro grupo
const CNPJ_ADMIN = cnpjTeste('998887770001');

const enviados = new Map();
const server = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    req.body = raw ? JSON.parse(raw) : {};
    if (req.url.startsWith('/fake-send')) {
      enviados.set(String(req.body.celular), String(req.body.codigo));
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      return res.end('{"ok":true}');
    }
    if (req.url.startsWith('/api/participante')) return participante(req, res);
    return panel(req, res);
  });
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
process.env.CONFIRM_WEBHOOK_URL = `${base}/fake-send`;

async function call(rota, action, extra = {}, key = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (key) headers['x-panel-key'] = key;
  const resp = await fetch(`${base}${rota}`, { method: 'POST', headers, body: JSON.stringify({ action, ...extra }) });
  return { status: resp.status, data: await resp.json().catch(() => ({})) };
}
const painel = (action, extra, key) => call('/api/panel', action, extra, key);
const area = (action, extra) => call('/api/participante', action, extra);

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}

// ---------- preparação (seed SEM dirHash: ninguém tem diretoria) ----------
await painel('seedUsers', { users: USERS.map((u) => ({ id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha) })) }, process.env.PANEL_API_KEY);
await painel('syncParticipants', { records }, process.env.PANEL_API_KEY);

async function entrarEIdentificar(u, ident) {
  const r = await painel('login', { username: u.id, password: u.senha });
  if (r.status !== 200) throw new Error(`login ${u.id}: ${r.status}`);
  check(`login de ${u.id} segue normal e SEM segunda senha (temSenhaDiretoria=false)`, r.data.temSenhaDiretoria === false, JSON.stringify(r.data.temSenhaDiretoria));
  const token = r.data.token;
  const ri = await painel('saveIdentification', { token, ...ident, emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });
  if (ri.status !== 200) throw new Error(`ident ${u.id}: ${ri.status} ${JSON.stringify(ri.data)}`);
  return token;
}
const tokMarina = await entrarEIdentificar(USERS[0], { nome: 'Marina Souza', cargo: 'RH', nomeFantasia: 'Nova Brasil', cnpj: CNPJ_MATRIZ, centroCusto: 'Matriz SP' });
const tokCarlos = await entrarEIdentificar(USERS[1], { nome: 'Carlos Lima', cargo: 'RH', nomeFantasia: 'Nova Brasil', cnpj: CNPJ_FILIAL, centroCusto: 'Filial RJ' });
const tokPaula = await entrarEIdentificar(USERS[2], { nome: 'Paula Reis', cargo: 'RH', nomeFantasia: 'Outra Loja', cnpj: CNPJ_OUTRA, centroCusto: 'Loja Recife' });
const tokAdmin = await entrarEIdentificar(USERS[3], { nome: 'Augusto Admin', cargo: 'Admin', nomeFantasia: 'Chance na Vaga', cnpj: CNPJ_ADMIN, centroCusto: 'Central' });

// ---------- 1) regimes de contratação ----------
check('lista de regimes é a fechada com base legal (CLT, PJ + 6 modelos)',
  JSON.stringify(panel.REGIMES_CONTRATACAO) === JSON.stringify(['CLT', 'PJ', 'Temporário', 'Intermitente', 'Estágio', 'Aprendiz', 'Autônomo', 'Diarista']),
  JSON.stringify(panel.REGIMES_CONTRATACAO));

const NOVOS_REGIMES = ['Temporário', 'Intermitente', 'Estágio', 'Aprendiz', 'Autônomo', 'Diarista'];
for (const regime of NOVOS_REGIMES) {
  // A própria Marina pode re-registrar a contratação dela (altera o
  // regime a cada rodada) — a trava só barra registro de OUTRO.
  const r = await painel('registerHiring', { token: tokMarina, codigo: '7002', regime, unidade: 'Matriz SP', equipe: 'Vendas', setor: 'Vendedor' });
  check(`contratação com regime "${regime}" grava (200)`, r.status === 200 && r.data.hiring && r.data.hiring.regime === regime, `status=${r.status} ${JSON.stringify(r.data)}`);
}
let r = await painel('lookupParticipant', { token: tokCarlos, codigo: '7002' });
check('consulta mostra o último regime gravado (Diarista) no cross.hiring',
  r.status === 200 && r.data.cross.hiring && r.data.cross.hiring.regime === 'Diarista', JSON.stringify(r.data.cross && r.data.cross.hiring));
check('snapshot da contratação mantém CNPJ e centro de custo de quem registrou',
  r.data.cross.hiring.cnpj === CNPJ_MATRIZ && r.data.cross.hiring.centroCusto === 'Matriz SP', JSON.stringify(r.data.cross.hiring));
r = await painel('registerHiring', { token: tokMarina, codigo: '7002', regime: 'Mensalista', unidade: 'Matriz SP', equipe: 'Vendas', setor: 'Vendedor' });
check('regime FORA da lista é recusado (400)', r.status === 400, `status=${r.status}`);
r = await painel('registerHiring', { token: tokMarina, codigo: '7002', regime: 'CLT', unidade: 'Matriz SP', equipe: 'Vendas', setor: 'Vendedor' });
check('CLT (o de sempre) continua gravando', r.status === 200 && r.data.hiring.regime === 'CLT', `status=${r.status}`);
r = await painel('registerHiring', { token: tokMarina, codigo: '7003', regime: 'Diarista', unidade: 'Matriz SP', equipe: 'Limpeza', setor: 'Diarista' });
check('Diarista grava também em outro candidato', r.status === 200 && r.data.hiring.regime === 'Diarista', `status=${r.status}`);

// ---------- 2) não contratou: motivos + trava de dono ----------
r = await painel('registerNaoContratacao', { token: tokMarina, codigo: '7001', motivos: '   ' });
check('não contratação SEM motivos é recusada (400)', r.status === 400, `status=${r.status}`);
const MOTIVOS = 'Faltou em duas entrevistas e não respondeu às mensagens.';
r = await painel('registerNaoContratacao', { token: tokMarina, codigo: '7001', motivos: MOTIVOS });
check('recrutadora comum (sem diretoria) registra a NÃO contratação com motivos',
  r.status === 200 && r.data.naoContratacao && r.data.naoContratacao.motivos === MOTIVOS, `status=${r.status} ${JSON.stringify(r.data)}`);
r = await painel('lookupParticipant', { token: tokCarlos, codigo: '7001' });
check('filial do mesmo grupo vê a não contratação e os motivos no cross',
  r.status === 200 && r.data.cross.naoContratacao && r.data.cross.naoContratacao.motivos === MOTIVOS, JSON.stringify(r.data.cross && r.data.cross.naoContratacao));
r = await painel('registerNaoContratacao', { token: tokCarlos, codigo: '7001', motivos: 'tentativa de sobrescrever' });
check('outro recrutador NÃO sobrescreve a não contratação alheia (409)', r.status === 409, `status=${r.status}`);
r = await painel('removeNaoContratacao', { token: tokCarlos, codigo: '7001' });
check('outro recrutador NÃO desfaz a não contratação alheia (403)', r.status === 403, `status=${r.status}`);

// ---------- 2b) do mesmo fluxo nasce o ALERTA DO GRUPO ----------
r = await painel('setGroupAlert', { token: tokMarina, codigo: '7001', on: true, motivo: 'nao-contratar-outro', texto: MOTIVOS });
check('do fluxo da não contratação, a recrutadora comum registra o ALERTA DO GRUPO (sem diretoria)',
  r.status === 200 && r.data.groupAlert && r.data.groupAlert.motivo === 'nao-contratar-outro', `status=${r.status} ${JSON.stringify(r.data)}`);
r = await painel('lookupParticipant', { token: tokCarlos, codigo: '7001' });
check('FILIAL vê o alerta nascido do fluxo (vale para o grupo todo)',
  r.status === 200 && r.data.groupAlert && r.data.groupAlert.texto.includes('Faltou em duas entrevistas'), JSON.stringify(r.data.groupAlert));
r = await painel('lookupParticipant', { token: tokPaula, codigo: '7001' });
check('empresa de FORA do grupo NÃO vê o alerta do fluxo', r.status === 200 && r.data.groupAlert === null, JSON.stringify(r.data.groupAlert));
r = await painel('setGroupAlert', { token: tokCarlos, codigo: '7001', on: false });
check('outro do grupo NÃO remove o alerta alheio (403 — regra de sempre)', r.status === 403, `status=${r.status}`);
r = await painel('setGroupAlert', { token: tokMarina, codigo: '7001', on: false });
check('quem registrou remove o próprio alerta (200)', r.status === 200, `status=${r.status}`);
r = await painel('removeNaoContratacao', { token: tokMarina, codigo: '7001' });
check('quem registrou desfaz a própria não contratação (200)', r.status === 200, `status=${r.status}`);
r = await painel('lookupParticipant', { token: tokMarina, codigo: '7001' });
check('após desfazer, o cross volta sem não contratação', r.data.cross.naoContratacao === null, JSON.stringify(r.data.cross));

// ---------- 2c) Área do Participante NUNCA vê motivos nem alerta ----------
r = await painel('registerNaoContratacao', { token: tokMarina, codigo: '7001', motivos: MOTIVOS });
await painel('setGroupAlert', { token: tokMarina, codigo: '7001', on: true, motivo: 'conduta-grave', texto: MOTIVOS });
const r1 = await area('solicitarConfirmacao', { celular: CEL_UM });
check('área: pedido de confirmação ok', r1.status === 200, JSON.stringify(r1.data));
const codigoSms = enviados.get(CEL_UM);
const r2 = await area('confirmarCodigo', { celular: CEL_UM, codigo: codigoSms });
check('área: confirmação de posse ok', r2.status === 200 && Boolean(r2.data.token), JSON.stringify(r2.data));
r = await area('consultar', { token: r2.data.token, codigo: '7001' });
const areaJson = JSON.stringify(r.data);
check('área NÃO expõe motivos da não contratação nem o alerta do grupo',
  r.status === 200 && !areaJson.includes('Faltou em duas entrevistas') && !areaJson.includes('conduta-grave') && !areaJson.includes('naoContratacao'),
  areaJson.slice(0, 200));

// ---------- 3) permissão: sem diretoria, importar/excluir seguem 403 ----------
r = await painel('importCurriculos', { token: tokMarina, arquivos: [] });
check('recrutadora comum NÃO importa currículos (403 diretoria)', r.status === 403, `status=${r.status} ${JSON.stringify(r.data)}`);
r = await painel('importGroupList', { token: tokMarina, groupId: '11222333', linhas: [{ nome: 'X', celular: '11999990009' }] });
check('recrutadora comum NÃO importa lista do grupo (403 diretoria)', r.status === 403, `status=${r.status}`);
r = await painel('excluirParticipante', { token: tokMarina, codigo: '7002' });
check('recrutadora comum NÃO exclui participante (403 diretoria)', r.status === 403, `status=${r.status}`);
r = await painel('excluirCurriculo', { token: tokMarina, codigo: '7002' });
check('recrutadora comum NÃO exclui currículo (403 diretoria)', r.status === 403, `status=${r.status}`);
r = await painel('excluirParticipante', { token: tokAdmin, codigo: '7002' });
check('nem o ADMIN exclui sem desbloquear a diretoria na sessão (403 — trava intacta)', r.status === 403, `status=${r.status}`);

console.log(`\n== teste-contratacao-regimes: ${pass} PASS, ${fail} FAIL ==`);
server.close();
process.exit(fail ? 1 : 0);
