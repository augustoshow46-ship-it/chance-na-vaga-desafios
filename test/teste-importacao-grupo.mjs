// Teste LOCAL da IMPORTAÇÃO EM MASSA DA LISTA DO GRUPO (item 10 do
// painel — pedido da Aline, RH de grupo com 14 empresas, via Augusto em
// 21 dez 2026; especificação na seção 9 de ALERTA-GRUPO-EMPRESARIAL.md).
// Sobe panel.js e participante.js no mesmo servidor/KV em memória.
// Cenário: a empresa importa ~a lista de ex-funcionários (nome+celular,
// sem CPF); as entradas ficam DORMENTES até um participante com aquele
// celular ser consultado por recrutador DO GRUPO. Número antigo pode ser
// reciclado: o banner traz o NOME DA LISTA e o recrutador pode descartar.
// Rode: node test/teste-importacao-grupo.mjs
import http from 'node:http';
import { createRequire } from 'node:module';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = process.env.PANEL_API_KEY || 'test-only';

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');

const USERS = [
  { id: 'marina', label: 'Marina (matriz)', role: 'recruiter', senha: 'Teste!Marina#2026' },
  { id: 'carlos', label: 'Carlos (filial)', role: 'recruiter', senha: 'Teste!Carlos#2026' },
  { id: 'paula', label: 'Paula (outra empresa)', role: 'recruiter', senha: 'Teste!Paula#2026' },
  { id: 'augusto', label: 'Augusto (admin)', role: 'admin', senha: 'Teste!Augusto#2026', senha2: '24681357' },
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
const CEL_DOIS = '84988887777';

function cnpjTeste(base12) {
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
  const d1 = dig(base12); const d2 = dig(base12 + d1);
  return base12 + String(d1) + String(d2);
}
const CNPJ_MATRIZ = cnpjTeste('112223330001'); // raiz 11222333
const CNPJ_FILIAL = cnpjTeste('112223330002'); // MESMA raiz
const CNPJ_OUTRA = cnpjTeste('445556660001');  // outro grupo
const CNPJ_ADMIN = cnpjTeste('998887770001');
const RAIZ_GRUPO = panel.grupoIdDeCnpj(CNPJ_MATRIZ);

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

// ---------- normalização de números antigos (função pura) ----------
let n = panel.normalizarCelularBR('(11) 99999-0001');
check('normaliza número com máscara', n.ok && n.celular === '11999990001', JSON.stringify(n));
n = panel.normalizarCelularBR('+55 11 99999-0001');
check('normaliza número com 55 do Brasil', n.ok && n.celular === '11999990001', JSON.stringify(n));
n = panel.normalizarCelularBR('(84) 8888-7777');
check('número antigo sem o 9 ganha o nono dígito', n.ok && n.celular === '84988887777', JSON.stringify(n));
n = panel.normalizarCelularBR('(11) 3456-7890');
check('telefone fixo é recusado', !n.ok && /fixo/.test(n.motivo), JSON.stringify(n));
n = panel.normalizarCelularBR('12345');
check('número curto é recusado', !n.ok, JSON.stringify(n));
n = panel.normalizarCelularBR('(20) 99999-0000');
check('DDD inexistente é recusado', !n.ok && /DDD/.test(n.motivo), JSON.stringify(n));
const proc = panel.processarLinhasImportacao([
  { nome: 'Um', celular: '(11) 99999-0001' },
  { nome: 'Um Repetido', celular: '11999990001' },
  { nome: 'Fixo', celular: '(11) 3456-7890' },
]);
check('processamento deduplica pelo celular normalizado', proc.validos.length === 1 && proc.duplicados === 1, JSON.stringify(proc));
check('processamento devolve inválidos com motivo', proc.invalidos.length === 1 && /fixo/.test(proc.invalidos[0].motivo), JSON.stringify(proc.invalidos));

// ---------- preparação ----------
await painel('seedUsers', { users: USERS.map((u) => ({ id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha), ...(u.senha2 ? { dirHash: panel.hashPassword(u.senha2) } : {}) })) }, process.env.PANEL_API_KEY);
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
// Nível diretoria (item 13): importar lista virou poder de diretoria
// desbloqueada — o admin desbloqueia a sessão com a segunda senha.
{
  const ru = await painel('unlockDiretoria', { token: tokAdmin, senha2: USERS[3].senha2 });
  if (ru.status !== 200) throw new Error(`unlock admin: ${ru.status} ${JSON.stringify(ru.data)}`);
}

// ---------- importação: quem pode e o relatório ----------
const LINHAS = [
  { nome: 'Fulano da Lista', celular: '(11) 99999-0001' },   // casa com o 7001
  { nome: 'Beltrana Antiga', celular: '84 8888-7777' },      // antigo sem o 9: casa com o 7002
  { nome: 'Fulano da Lista', celular: '11999990001' },        // duplicado do 1º
  { nome: 'Fixo da Silva', celular: '(11) 3456-7890' },       // inválido: fixo
  { nome: '', celular: '11988880000' },                       // inválido: sem nome
];
let r = await painel('importGroupList', { token: tokMarina, groupId: RAIZ_GRUPO, arquivoNome: 'lista-rh.pdf', linhas: LINHAS });
check('recrutador NÃO importa lista (403 — nível diretoria)', r.status === 403, `status=${r.status}`);
r = await painel('importGroupList', { token: tokAdmin, groupId: RAIZ_GRUPO, arquivoNome: 'lista-rh.pdf', linhas: LINHAS });
check('admin com diretoria desbloqueada importa a lista do grupo', r.status === 200 && r.data.ok, JSON.stringify(r.data).slice(0, 200));
check('relatório: 5 linhas, 2 importados, 1 duplicado, 2 inválidos',
  r.data.totais && r.data.totais.linhas === 5 && r.data.totais.importados === 2 && r.data.totais.duplicados === 1 && r.data.totais.invalidos === 2,
  JSON.stringify(r.data.totais));
check('relatório devolve SÓ as linhas inválidas, com motivo',
  Array.isArray(r.data.invalidos) && r.data.invalidos.length === 2 && r.data.invalidos.every((i) => i.motivo), JSON.stringify(r.data.invalidos));
const lote1 = r.data.batchId;

// ---------- casamento na consulta (dormente até consultar) ----------
r = await painel('lookupParticipant', { token: tokCarlos, codigo: '7001' });
check('FILIAL vê o aviso importado na consulta (grupo se conversa)',
  r.status === 200 && r.data.groupImportAlert && r.data.groupImportAlert.nomeLista === 'Fulano da Lista', JSON.stringify(r.data.groupImportAlert));
check('aviso importado traz a marca de número reciclado (conferir o nome)',
  Boolean(r.data.groupImportAlert && r.data.groupImportAlert.avisoReciclado === true));
r = await painel('lookupParticipant', { token: tokMarina, codigo: '7002' });
check('número antigo sem o 9 casa com o participante (normalização)',
  r.data.groupImportAlert && r.data.groupImportAlert.nomeLista === 'Beltrana Antiga', JSON.stringify(r.data.groupImportAlert));
r = await painel('lookupParticipant', { token: tokPaula, codigo: '7001' });
check('empresa de FORA do grupo NÃO vê o aviso importado', r.status === 200 && r.data.groupImportAlert === null, JSON.stringify(r.data.groupImportAlert));
r = await painel('listParticipants', { token: tokMarina });
const cardImp = (r.data.completos || []).find((c) => c.codigo === '7001');
check('cartão-resumo do grupo traz o selo da lista importada', Boolean(cardImp && cardImp.alertaImportado === true));
r = await painel('listParticipants', { token: tokPaula });
const cardImpPaula = (r.data.completos || []).find((c) => c.codigo === '7001');
check('cartão-resumo de fora NÃO traz o selo importado', Boolean(cardImpPaula && !cardImpPaula.alertaImportado));

// ---------- reimportar soma sem duplicar ----------
r = await painel('importGroupList', { token: tokAdmin, groupId: RAIZ_GRUPO, arquivoNome: 'lista-rh-v2.pdf', linhas: LINHAS.slice(0, 2) });
check('reimportar no modo adicionar conta como "já existiam"',
  r.status === 200 && r.data.totais.importados === 0 && r.data.totais.jaExistiam === 2, JSON.stringify(r.data.totais));

// ---------- descarte: número reciclado, não é esta pessoa ----------
r = await painel('dismissImportAlert', { token: tokCarlos, codigo: 'abc' });
check('descarte com código não numérico é 400', r.status === 400, `status=${r.status}`);
r = await painel('dismissImportAlert', { token: tokCarlos, codigo: '7001' });
check('recrutador do grupo descarta o aviso (número reciclado)', r.status === 200, `status=${r.status}`);
r = await painel('lookupParticipant', { token: tokCarlos, codigo: '7001' });
check('após o descarte, o aviso some para aquele código', r.data.groupImportAlert === null, JSON.stringify(r.data.groupImportAlert));
r = await painel('lookupParticipant', { token: tokMarina, codigo: '7001' });
check('o descarte vale para o grupo naquele código (filial descartou, matriz não vê)', r.data.groupImportAlert === null);
r = await painel('lookupParticipant', { token: tokMarina, codigo: '7002' });
check('o aviso dos OUTROS códigos continua valendo', r.data.groupImportAlert && r.data.groupImportAlert.nomeLista === 'Beltrana Antiga');

// ---------- lotes: metadados sem ecoar a lista ----------
r = await painel('listGroupImportBatches', { token: tokMarina });
check('grupo vê os metadados dos próprios lotes', r.status === 200 && r.data.lotes.length >= 2, JSON.stringify(r.data).slice(0, 200));
check('metadados NÃO ecoam nomes nem números da lista',
  !JSON.stringify(r.data).includes('Fulano') && !JSON.stringify(r.data).includes('999990001'), JSON.stringify(r.data).slice(0, 200));
r = await painel('listGroupImportBatches', { token: tokMarina, groupId: panel.grupoIdDeCnpj(CNPJ_OUTRA) });
check('grupo NÃO vê lotes de outro grupo (403)', r.status === 403, `status=${r.status}`);

// ---------- substituir troca a lista inteira ----------
r = await painel('importGroupList', { token: tokAdmin, groupId: RAIZ_GRUPO, arquivoNome: 'lista-nova.pdf', modo: 'substituir', linhas: [{ nome: 'So Este', celular: '(21) 98765-4321' }] });
check('importação no modo substituir funciona', r.status === 200 && r.data.totais.importados === 1, JSON.stringify(r.data.totais));
r = await painel('lookupParticipant', { token: tokMarina, codigo: '7002' });
check('após substituir, os números da lista antiga somem', r.data.groupImportAlert === null, JSON.stringify(r.data.groupImportAlert));

// ---------- retirar um lote apaga as entradas dele ----------
r = await painel('importGroupList', { token: tokAdmin, groupId: RAIZ_GRUPO, arquivoNome: 'lista-rh-v3.pdf', linhas: [{ nome: 'Beltrana Antiga', celular: '(84) 98888-7777' }] });
const loteRemover = r.data.batchId;
check('lote novo importado para o teste de retirada', r.status === 200 && r.data.totais.importados === 1, JSON.stringify(r.data.totais));
r = await painel('lookupParticipant', { token: tokMarina, codigo: '7002' });
check('aviso volta com o lote novo', r.data.groupImportAlert && r.data.groupImportAlert.nomeLista === 'Beltrana Antiga');
r = await painel('removeGroupImportBatch', { token: tokMarina, groupId: RAIZ_GRUPO, batchId: loteRemover });
check('recrutador NÃO retira lote (403 — só o admin)', r.status === 403, `status=${r.status}`);
r = await painel('removeGroupImportBatch', { token: tokAdmin, groupId: RAIZ_GRUPO, batchId: loteRemover });
check('admin retira o lote a pedido da empresa', r.status === 200 && r.data.removidos === 1, JSON.stringify(r.data));
r = await painel('lookupParticipant', { token: tokMarina, codigo: '7002' });
check('após a retirada do lote, o aviso some', r.data.groupImportAlert === null);

// ---------- Área do Participante NUNCA vê + exclusão limpa o cruzamento ----------
await painel('importGroupList', { token: tokAdmin, groupId: RAIZ_GRUPO, arquivoNome: 'lista-final.pdf', linhas: [{ nome: 'Beltrana Antiga', celular: '(84) 98888-7777' }] });
const r1 = await area('solicitarConfirmacao', { celular: CEL_DOIS });
check('área: pedido de confirmação ok', r1.status === 200, JSON.stringify(r1.data));
const codigoSms = enviados.get(CEL_DOIS);
const r2 = await area('confirmarCodigo', { celular: CEL_DOIS, codigo: codigoSms });
check('área: confirmação de posse ok', r2.status === 200 && Boolean(r2.data.token), JSON.stringify(r2.data));
const tokArea = r2.data.token;
r = await area('consultar', { token: tokArea, codigo: '7002' });
const areaJson = JSON.stringify(r.data);
check('área NÃO expõe a lista importada (nem nome, nem origem)',
  r.status === 200 && !areaJson.includes('Beltrana') && !areaJson.includes('lista importada'), areaJson.slice(0, 200));
r = await area('excluirMeusDados', { token: tokArea, codigo: '7002', confirmar: true });
check('exclusão definitiva limpa a entrada importada (importsLimpos >= 1)',
  r.status === 200 && r.data.resumo && r.data.resumo.importsLimpos >= 1, JSON.stringify(r.data.resumo || r.data));
r = await painel('importGroupList', { token: tokAdmin, groupId: RAIZ_GRUPO, arquivoNome: 'lista-pos-exclusao.pdf', linhas: [{ nome: 'Beltrana Antiga', celular: '(84) 98888-7777' }] });
check('após a exclusão, o número importa como NOVO (a entrada tinha sido apagada)',
  r.status === 200 && r.data.totais.importados === 1 && r.data.totais.jaExistiam === 0, JSON.stringify(r.data.totais));

console.log(`\n== teste-importacao-grupo: ${pass} PASS, ${fail} FAIL ==`);
server.close();
process.exit(fail ? 1 : 0);
