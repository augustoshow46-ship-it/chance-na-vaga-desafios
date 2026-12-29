// Teste LOCAL do CÓDIGO ÚNICO SEMPRE COM 8 DÍGITOS (pedido do Augusto,
// aprovado em 29 dez 2026): a auditoria achou sorteios nascendo com 7
// dígitos (6744859 em vez de 06744859) porque o zero à esquerda se
// perdia. Correção cirúrgica, SÓ no servidor:
// (1) api/codigo.js acolchoa o sorteio com padStart(8,'0') — sorteio,
// faixa e regras de unicidade/lápide INTACTOS, e as travas olham as
// DUAS formas (com e sem o zero) para nunca reemitir código antigo;
// (2) as buscas (getParticipant de api/participante.js e api/panel.js,
// isTombstoned dos dois e lerPendente) tentam a forma digitada, a
// forma com 8 dígitos e a forma sem os zeros — código antigo gravado
// sem o zero continua achável, ninguém fica órfão do próprio código.
// TUDO fictício, KV em memória. Rode: node test/teste-codigo-8-digitos.mjs
import http from 'node:http';
import { createRequire } from 'node:module';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = ['chave', 'teste', 'local'].join('-');

const require = createRequire(import.meta.url);
const crypto = require('node:crypto');
const codigoApi = require('../api/codigo.js');
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}

const kv = globalThis.__panelLocalKv;
const semear = (chave, valor) => kv.set(chave, { value: typeof valor === 'string' ? valor : JSON.stringify(valor), exp: null });
const lerKv = (chave) => { const it = kv.get(chave); return it ? it.value : null; };

// ---------- 1) unidade: o acolchoamento da emissão ----------
const randomIntOriginal = crypto.randomInt;
let filaSorteios = [];
crypto.randomInt = () => filaSorteios.shift();

filaSorteios = [6744859];
const emitido1 = await codigoApi.emitirCodigo();
check('emissão: sorteio 6744859 nasce "06744859" (8 dígitos)', emitido1 === '06744859', String(emitido1));
check('emissão: registro gravado na forma com zero (panel:code:06744859)', Boolean(lerKv('panel:code:06744859')));
check('emissão: NENHUM registro na forma sem zero (panel:code:6744859)', !lerKv('panel:code:6744859'));

// Lápide na forma ANTIGA (sem zero) barra a forma nova do mesmo número.
semear('panel:tomb:7654321', { celular: '11988880099', ts: '2026-12-29T00:00:00.000Z', motivo: 'teste' });
filaSorteios = [7654321, 87654321];
const emitido2 = await codigoApi.emitirCodigo();
check('emissão: lápide sem zero (7654321) barra o "07654321" e sorteia outro', emitido2 === '87654321', String(emitido2));
check('emissão: código com lápide NÃO foi registrado (panel:code:07654321)', !lerKv('panel:code:07654321'));

// Participante existente na forma ANTIGA barra a entrega do mesmo número.
semear('panel:participant:6543210', { codigo: '6543210', nome: 'Antigo Teste', celular: '11988880098' });
filaSorteios = [6543210, 55544433];
const emitido3 = await codigoApi.emitirCodigo();
check('emissão: participante sem zero (6543210) barra o "06543210" e sorteia outro', emitido3 === '55544433', String(emitido3));

// Registro de código na forma ANTIGA também barra.
semear('panel:code:4321098', { issuedAt: '2026-12-20T00:00:00.000Z', origem: 'teste' });
filaSorteios = [4321098, 99988877];
const emitido4 = await codigoApi.emitirCodigo();
check('emissão: panel:code antigo sem zero (4321098) barra o "04321098"', emitido4 === '99988877', String(emitido4));

// Sorteio já de 8 dígitos sai inalterado.
filaSorteios = [19658554];
const emitido5 = await codigoApi.emitirCodigo();
check('emissão: sorteio de 8 dígitos (19658554) sai inalterado', emitido5 === '19658554', String(emitido5));

crypto.randomInt = randomIntOriginal;

// ---------- 2) servidor local + provedor falso (padrão da suíte) ----------
const enviados = new Map();
const server = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    try { req.body = raw ? JSON.parse(raw) : {}; } catch { req.body = {}; }
    if (req.url.startsWith('/fake-send')) {
      enviados.set(String(req.body.celular), String(req.body.codigo));
      res.statusCode = 200; res.setHeader('Content-Type', 'application/json');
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
const painelApi = (action, extra, key) => call('/api/panel', action, extra, key);
const area = (action, extra) => call('/api/participante', action, extra);

const USERS = [{ id: 'augusto', label: 'Augusto (admin)', role: 'admin', senha: 'Teste!Augusto#2026' }];
await painelApi('seedUsers', { users: USERS.map((u) => ({ id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha) })) }, process.env.PANEL_API_KEY);
let r = await painelApi('login', { username: 'augusto', password: USERS[0].senha });
const tokAdmin = r.data.token;
check('setup: login do admin', Boolean(tokAdmin));
function cnpjTeste(base12) {
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return base12 + String(dig(base12)) + String(dig(base12 + dig(base12)));
}
await painelApi('saveIdentification', { token: tokAdmin, nome: 'Augusto Teste', cargo: 'Admin', nomeFantasia: 'Empresa Teste', cnpj: cnpjTeste('112223330001'), centroCusto: 'Matriz', emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });

const reg = (codigo, nome, celular) => ({
  codigo, nome, celular, desafio: 'Desafio das Profissões', area: 'Vendas', origem: 'ferramenta',
  data_hora: '29/12/2026 10:00:00', salvou_pontuacao: 'sim', questoes_respondidas: '5',
  total_questoes: '5', acertos: '4', pontuacao: '700', vaga: '', nivel: '', detalhe: '',
});
// Legado: gravado SEM o zero (7 dígitos). Novo: gravado COM o zero.
const COD_LEG = '6123456', CEL_LEG = '11988880011';
const COD_NOVO = '06123457', CEL_NOVO = '11988880012';
r = await painelApi('syncParticipants', { records: [reg(COD_LEG, 'Legado Sete Teste', CEL_LEG), reg(COD_NOVO, 'Novo Oito Teste', CEL_NOVO)] }, process.env.PANEL_API_KEY);
check('setup: sync dos dois registros (legado e novo)', r.status === 200, JSON.stringify(r.data).slice(0, 200));

// ---------- 3) painel: consulta acha nas duas formas ----------
r = await painelApi('lookupParticipant', { token: tokAdmin, codigo: COD_LEG });
check('painel: acha o legado pela forma gravada (6123456)', r.status === 200 && r.data && r.data.participant && r.data.participant.nome === 'Legado Sete Teste', `${r.status} ${JSON.stringify(r.data).slice(0, 160)}`);
r = await painelApi('lookupParticipant', { token: tokAdmin, codigo: '06123456' });
check('painel: acha o legado pela forma COM zero (06123456)', r.status === 200 && r.data && r.data.participant && r.data.participant.nome === 'Legado Sete Teste', `${r.status} ${JSON.stringify(r.data).slice(0, 160)}`);
r = await painelApi('lookupParticipant', { token: tokAdmin, codigo: COD_NOVO });
check('painel: acha o novo pela forma gravada (06123457)', r.status === 200 && r.data && r.data.participant && r.data.participant.nome === 'Novo Oito Teste', `${r.status} ${JSON.stringify(r.data).slice(0, 160)}`);
r = await painelApi('lookupParticipant', { token: tokAdmin, codigo: '6123457' });
check('painel: acha o novo pela forma SEM zero (6123457)', r.status === 200 && r.data && r.data.participant && r.data.participant.nome === 'Novo Oito Teste', `${r.status} ${JSON.stringify(r.data).slice(0, 160)}`);

// ---------- 4) Área/Acompanhar: consultar nas duas formas ----------
async function validar(celular) {
  const r1 = await area('solicitarConfirmacao', { celular });
  if (r1.status !== 200) throw new Error(`solicitarConfirmacao ${celular}: ${r1.status} ${JSON.stringify(r1.data)}`);
  const r2 = await area('confirmarCodigo', { celular, codigo: enviados.get(celular) });
  if (r2.status !== 200 || !r2.data.token) throw new Error(`confirmarCodigo ${celular}: ${r2.status}`);
  return r2.data;
}
const confLeg = await validar(CEL_LEG);
r = await area('consultar', { token: confLeg.token, codigo: '06123456' });
check('área: dono do legado entra digitando COM zero (06123456)', r.status === 200 && r.data && r.data.ok === true, `${r.status} ${JSON.stringify(r.data).slice(0, 160)}`);
r = await area('consultar', { token: confLeg.token, codigo: COD_LEG });
check('área: dono do legado entra digitando SEM zero (6123456)', r.status === 200 && r.data && r.data.ok === true, `${r.status} ${JSON.stringify(r.data).slice(0, 160)}`);
const confNovo = await validar(CEL_NOVO);
r = await area('consultar', { token: confNovo.token, codigo: '6123457' });
check('área: dono do código novo entra digitando SEM zero (6123457)', r.status === 200 && r.data && r.data.ok === true, `${r.status} ${JSON.stringify(r.data).slice(0, 160)}`);

// ---------- 5) exclusão pela forma alternativa some de vez ----------
r = await area('excluirMeusDados', { token: confLeg.token, codigo: '06123456', confirmar: true });
check('área: autoexclusão pedida COM zero sobre registro sem zero', r.status === 200 && r.data && r.data.ok === true, `${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);
r = await painelApi('lookupParticipant', { token: tokAdmin, codigo: COD_LEG });
check('painel: excluído some na forma sem zero', !(r.data && r.data.participant), `${r.status} ${JSON.stringify(r.data).slice(0, 160)}`);
r = await painelApi('lookupParticipant', { token: tokAdmin, codigo: '06123456' });
check('painel: excluído some também na forma com zero', !(r.data && r.data.participant), `${r.status} ${JSON.stringify(r.data).slice(0, 160)}`);

// ---------- 6) consulta do painel com código de zero à frente ----------
// Regressão achada na suíte (teste-fluxo-novo-envio, sorteio 02680109):
// a consulta do painel CORTA os zeros à esquerda do código digitado
// (item 14) e lia o currículo/cross com o código cortado — achava a
// ficha, mas o currículo sumia. A canonização do preâmbulo (a ação
// usa a forma GRAVADA no registro) corrige: ficha E currículo nas
// duas formas digitadas.
const COD_ZF = '02680109', CEL_ZF = '11988880013';
r = await painelApi('syncParticipants', { records: [reg(COD_ZF, 'Zero Frente Teste', CEL_ZF)] }, process.env.PANEL_API_KEY);
check('setup: sync do participante de código com zero à frente', r.status === 200, JSON.stringify(r.data).slice(0, 160));
semear('panel:cvmeta:02680109', { codigo: COD_ZF, nomeArquivo: 'cv.pdf', tipo: 'pdf', caminho: 'vaga', caminhos: ['vaga'], origemVaga: 'LinkedIn', triagem: { status: 'verde', faltantes: [] } });
r = await painelApi('lookupParticipant', { token: tokAdmin, codigo: COD_ZF });
check('painel: consulta COM zero traz ficha E currículo (verde)', r.status === 200 && r.data.participant && r.data.participant.nome === 'Zero Frente Teste' && r.data.curriculo && r.data.curriculo.status === 'verde' && r.data.curriculo.origemVaga === 'LinkedIn', `${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);
r = await painelApi('lookupParticipant', { token: tokAdmin, codigo: '2680109' });
check('painel: consulta SEM zero traz ficha E currículo (verde)', r.status === 200 && r.data.participant && r.data.participant.nome === 'Zero Frente Teste' && r.data.curriculo && r.data.curriculo.status === 'verde', `${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);

server.close();
console.log(`\nTOTAL: ${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
