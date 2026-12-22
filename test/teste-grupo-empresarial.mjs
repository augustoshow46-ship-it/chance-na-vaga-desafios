// Teste LOCAL do ALERTA DO GRUPO EMPRESARIAL + OBSERVAÇÕES DO GRUPO
// (pedido das empresas parceiras via Augusto, 21 dez 2026 — especificação
// em ALERTA-GRUPO-EMPRESARIAL.md). Sobe panel.js e participante.js no
// mesmo servidor/KV em memória, com provedor de envio FALSO para o fluxo
// de exclusão da Área. Tudo fictício.
// Cenário: empresa com MATRIZ e FILIAL (CNPJs diferentes, MESMA raiz =
// mesmo grupo) e uma empresa de OUTRO grupo. O alerta registrado numa
// unidade aparece na outra; para a empresa de fora, não aparece nada.
// Rode: node test/teste-grupo-empresarial.mjs
import http from 'node:http';
import { createRequire } from 'node:module';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = 'chave-de-teste-local';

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
];
const CEL_UM = '11999990001';

function cnpjTeste(base12) {
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
  const d1 = dig(base12); const d2 = dig(base12 + d1);
  return base12 + String(d1) + String(d2);
}
const CNPJ_MATRIZ = cnpjTeste('112223330001'); // raiz 11222333
const CNPJ_FILIAL = cnpjTeste('112223330002'); // MESMA raiz, outra unidade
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

// ---------- preparação ----------
check('raiz do CNPJ: matriz e filial têm o mesmo grupo', panel.grupoIdDeCnpj(CNPJ_MATRIZ) === panel.grupoIdDeCnpj(CNPJ_FILIAL));
check('raiz do CNPJ: outra empresa tem grupo diferente', panel.grupoIdDeCnpj(CNPJ_OUTRA) !== panel.grupoIdDeCnpj(CNPJ_MATRIZ));
check('raiz do CNPJ: CNPJ curto não forma grupo', panel.grupoIdDeCnpj('123') === null);

await painel('seedUsers', { users: USERS.map((u) => ({ id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha) })) }, process.env.PANEL_API_KEY);
await painel('syncParticipants', { records }, process.env.PANEL_API_KEY);

async function entrarEIdentificar(u, ident) {
  const r = await painel('login', { username: u.id, password: u.senha });
  if (r.status !== 200) throw new Error(`login ${u.id}: ${r.status}`);
  const token = r.data.token;
  const ri = await painel('saveIdentification', { token, ...ident, emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });
  if (ri.status !== 200) throw new Error(`ident ${u.id}: ${ri.status} ${JSON.stringify(ri.data)}`);
  return token;
}
const tokMarina = await entrarEIdentificar(USERS[0], { nome: 'Marina Souza', cargo: 'RH', nomeFantasia: 'Nova Brasil', cnpj: CNPJ_MATRIZ, centroCusto: 'Matriz SP' });
const tokCarlos = await entrarEIdentificar(USERS[1], { nome: 'Carlos Lima', cargo: 'RH', nomeFantasia: 'Nova Brasil', cnpj: CNPJ_FILIAL, centroCusto: 'Filial RJ' });
const tokPaula = await entrarEIdentificar(USERS[2], { nome: 'Paula Reis', cargo: 'RH', nomeFantasia: 'Outra Loja', cnpj: CNPJ_OUTRA, centroCusto: 'Loja Recife' });
const tokAdmin = await entrarEIdentificar(USERS[3], { nome: 'Augusto Admin', cargo: 'Admin', nomeFantasia: 'Chance na Vaga', cnpj: CNPJ_ADMIN, centroCusto: 'Central' });

// ---------- cadastro do grupo ----------
let r = await painel('lookupParticipant', { token: tokCarlos, codigo: '7001' });
check('filial enxerga o cadastro do grupo com as 2 unidades', r.status === 200 && r.data.myGroup && r.data.myGroup.unidades.length === 2, JSON.stringify(r.data.myGroup));
check('grupo guarda os 2 CNPJs (matriz e filial)', r.data.myGroup && r.data.myGroup.groupId === panel.grupoIdDeCnpj(CNPJ_MATRIZ));

// ---------- alerta: registro e visibilidade ----------
r = await painel('setGroupAlert', { token: tokMarina, codigo: '7001', on: true, motivo: '', texto: 'x' });
check('alerta sem motivo da lista é recusado (400)', r.status === 400, `status=${r.status}`);
r = await painel('setGroupAlert', { token: tokMarina, codigo: '7001', on: true, motivo: 'furto-ou-dano', texto: 'Furtou mercadoria na unidade SP em 2025.' });
check('matriz registra o alerta do grupo', r.status === 200 && r.data.groupAlert && r.data.groupAlert.motivoLabel === 'Furto ou dano à empresa', JSON.stringify(r.data));
r = await painel('lookupParticipant', { token: tokCarlos, codigo: '7001' });
check('FILIAL vê o alerta registrado pela matriz (grupo se conversa)', r.status === 200 && r.data.groupAlert && r.data.groupAlert.texto.includes('Furtou mercadoria'), JSON.stringify(r.data.groupAlert));
check('alerta mostra quem registrou (nome + empresa + centro de custo)', r.data.groupAlert.registradoPor.nome === 'Marina' && r.data.groupAlert.registradoPor.centroCusto === 'Matriz SP');
r = await painel('lookupParticipant', { token: tokPaula, codigo: '7001' });
check('empresa de FORA do grupo NÃO vê o alerta', r.status === 200 && r.data.groupAlert === null, JSON.stringify(r.data.groupAlert));
check('empresa de fora também não vê observações do grupo', Array.isArray(r.data.groupObservations) && r.data.groupObservations.length === 0);
r = await painel('listParticipants', { token: tokMarina });
const card7001 = (r.data.completos || []).find((c) => c.codigo === '7001');
check('cartão-resumo da matriz traz o selo do alerta do grupo', Boolean(card7001 && card7001.alertaGrupo === true));
r = await painel('listParticipants', { token: tokPaula });
const card7001Paula = (r.data.completos || []).find((c) => c.codigo === '7001');
check('cartão-resumo de fora NÃO traz o selo', Boolean(card7001Paula && !card7001Paula.alertaGrupo));

// ---------- alerta: travas ----------
r = await painel('setGroupAlert', { token: tokCarlos, codigo: '7001', on: true, motivo: 'conduta-grave', texto: 'tentativa de sobrescrever' });
check('outro do grupo NÃO sobrescreve o alerta alheio (409)', r.status === 409, `status=${r.status}`);
r = await painel('setGroupAlert', { token: tokCarlos, codigo: '7001', on: false });
check('outro do grupo NÃO remove o alerta alheio (403)', r.status === 403, `status=${r.status}`);
r = await painel('setGroupAlert', { token: tokPaula, codigo: '7001', on: true, motivo: 'conduta-grave', texto: 'alerta do grupo da Paula' });
check('empresa de fora registra alerta no grupo DELA, separado', r.status === 200 && r.data.groupAlert && r.data.groupAlert.texto.includes('grupo da Paula'));
r = await painel('lookupParticipant', { token: tokMarina, codigo: '7001' });
check('matriz continua vendo o alerta do grupo DELA (não o da Paula)', r.data.groupAlert && r.data.groupAlert.texto.includes('Furtou mercadoria'));
r = await painel('setGroupAlert', { token: tokAdmin, codigo: '7001', on: false, groupId: panel.grupoIdDeCnpj(CNPJ_MATRIZ) });
check('admin remove o alerta endereçando o grupo (válvula a pedido da empresa)', r.status === 200, `status=${r.status} ${JSON.stringify(r.data)}`);
r = await painel('lookupParticipant', { token: tokCarlos, codigo: '7001' });
check('depois da remoção, a filial não vê mais o alerta', r.data.groupAlert === null);
r = await painel('setGroupAlert', { token: tokMarina, codigo: '7001', on: true, motivo: 'processou-empresa', texto: 'Processou a empresa em 2024.' });
check('registrar de novo após a remoção funciona', r.status === 200 && r.data.groupAlert.motivo === 'processou-empresa');
r = await painel('setGroupAlert', { token: tokMarina, codigo: '999999', on: true, motivo: 'conduta-grave', texto: 'x' });
check('alerta em código inexistente é 404', r.status === 404, `status=${r.status}`);
r = await painel('setGroupAlert', { token: tokMarina, codigo: 'abc', on: true, motivo: 'conduta-grave', texto: 'x' });
check('alerta com código não numérico é 400', r.status === 400, `status=${r.status}`);

// ---------- observações do grupo x observação privada ----------
r = await painel('addGroupObservation', { token: tokCarlos, codigo: '7001', texto: 'Reprovou na experiência com 10 dias.', tipo: 'experiencia', diasExperiencia: 10 });
check('filial salva observação do grupo (experiência, 10 dias)', r.status === 200 && r.data.observacao.diasExperiencia === 10, JSON.stringify(r.data));
r = await painel('lookupParticipant', { token: tokMarina, codigo: '7001' });
check('matriz vê a observação do grupo feita pela filial', r.data.groupObservations.length === 1 && r.data.groupObservations[0].texto.includes('experiência'));
await painel('saveNote', { token: tokMarina, codigo: '7001', texto: 'nota só da Marina' });
r = await painel('lookupParticipant', { token: tokCarlos, codigo: '7001' });
check('observação PRIVADA continua só de quem escreveu', r.data.myNote === '', JSON.stringify(r.data.myNote));
r = await painel('addGroupObservation', { token: tokMarina, codigo: '7001', texto: '   ' });
check('observação do grupo vazia é recusada (400)', r.status === 400, `status=${r.status}`);

// ---------- contratação enriquecida ----------
r = await painel('registerHiring', { token: tokCarlos, codigo: '7002', regime: 'PJ', unidade: 'Filial RJ', equipe: 'Vendas', setor: 'Vendedor' });
check('contratação grava CNPJ e centro de custo da unidade que contratou',
  r.status === 200 && r.data.hiring.cnpj === CNPJ_FILIAL && r.data.hiring.centroCusto === 'Filial RJ', JSON.stringify(r.data.hiring || r.data));

// ---------- Área do Participante NUNCA vê o alerta ----------
const r1 = await area('solicitarConfirmacao', { celular: CEL_UM });
check('área: pedido de confirmação ok', r1.status === 200, JSON.stringify(r1.data));
const codigoSms = enviados.get(CEL_UM);
const r2 = await area('confirmarCodigo', { celular: CEL_UM, codigo: codigoSms });
check('área: confirmação de posse ok', r2.status === 200 && Boolean(r2.data.token), JSON.stringify(r2.data));
const tokArea = r2.data.token;
r = await area('consultar', { token: tokArea, codigo: '7001' });
const areaJson = JSON.stringify(r.data);
check('área NÃO expõe o alerta do grupo (nem texto, nem motivo)',
  r.status === 200 && !areaJson.includes('Processou a empresa') && !areaJson.includes('processou-empresa'), areaJson.slice(0, 200));

// ---------- exclusão definitiva apaga alerta e observações ----------
r = await area('excluirMeusDados', { token: tokArea, codigo: '7001', confirmar: true });
check('exclusão definitiva limpa os dados do grupo (gruposLimpos >= 1)',
  r.status === 200 && r.data.resumo && r.data.resumo.gruposLimpos >= 1, JSON.stringify(r.data));
r = await painel('lookupParticipant', { token: tokMarina, codigo: '7001' });
check('após a exclusão, o código some também para o grupo (404)', r.status === 404, `status=${r.status}`);

console.log(`\n== teste-grupo-empresarial: ${pass} PASS, ${fail} FAIL ==`);
server.close();
process.exit(fail ? 1 : 0);
