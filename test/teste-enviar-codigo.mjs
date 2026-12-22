// Teste LOCAL da ponte de envio do código de confirmação (api/enviar-codigo.js):
// a Área do Participante chama um webhook {celular, codigo} com Bearer; a ponte
// confere o token, valida os campos e traduz a chamada para a API de SMS da
// Infobip (POST /sms/3/messages, Authorization: App <chave>). Aqui o fetch é
// MOCKADO — nenhuma mensagem real é enviada e nenhuma chave de verdade é usada.
// Falha fechada: sem token ou sem a Infobip configurados → 503, nada sai.
// Rode: node test/teste-enviar-codigo.mjs
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ponte = require('../api/enviar-codigo.js');

const TOKEN = 'token-de-teste-local-123456';
const CEL = '11987654321';            // sem DDI, como a Área manda
const CEL_INTL = '5511987654321';     // destino esperado na Infobip
const CODIGO = '442517';

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}

// ---- ambiente e fetch mockados ----
const fetchReal = globalThis.fetch;
let chamadasInfobip = [];
let respostaInfobip = { ok: true, status: 200, corpo: { messages: [{ messageId: 'fake-1', status: { groupId: 1, groupName: 'PENDING', name: 'PENDING_ACCEPTED' } }] } };
let infobipLancaErro = false;
globalThis.fetch = async (url, opts) => {
  chamadasInfobip.push({ url, opts });
  if (infobipLancaErro) throw new Error('rede indisponível (mock)');
  return {
    ok: respostaInfobip.ok,
    status: respostaInfobip.status,
    json: async () => respostaInfobip.corpo,
  };
};
function limparEnv() {
  delete process.env.CONFIRM_WEBHOOK_TOKEN;
  delete process.env.INFOBIP_API_KEY;
  delete process.env.INFOBIP_BASE_URL;
  delete process.env.INFOBIP_SENDER;
}
function envCompleto() {
  process.env.CONFIRM_WEBHOOK_TOKEN = TOKEN;
  process.env.INFOBIP_API_KEY = 'chave-falsa-de-teste';
  process.env.INFOBIP_BASE_URL = 'xxxxx.api.infobip.com';
  delete process.env.INFOBIP_SENDER;
}
function resetMock() {
  chamadasInfobip = [];
  infobipLancaErro = false;
  respostaInfobip = { ok: true, status: 200, corpo: { messages: [{ messageId: 'fake-1', status: { groupId: 1, groupName: 'PENDING', name: 'PENDING_ACCEPTED' } }] } };
}

// ---- chamada direta ao handler, no formato req/res das outras funções ----
async function chamar({ method = 'POST', token, corpo } = {}) {
  const headers = {};
  if (token !== undefined && token !== null) headers.authorization = `Bearer ${token}`;
  const req = { method, headers, body: corpo };
  const res = {
    statusCode: 0, headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    end(s) { this.raw = s; },
  };
  await ponte(req, res);
  let data = {};
  try { data = JSON.parse(res.raw); } catch { /* segue */ }
  return { status: res.statusCode, data };
}

// ---------- 1) método ----------
envCompleto(); resetMock();
let r = await chamar({ method: 'GET', token: TOKEN, corpo: { celular: CEL, codigo: CODIGO } });
check('GET é recusado com 405 e nada é enviado', r.status === 405 && chamadasInfobip.length === 0, `status=${r.status}`);

// ---------- 2) token ----------
r = await chamar({ token: 'token-errado', corpo: { celular: CEL, codigo: CODIGO } });
check('token errado → 401 e nada é enviado', r.status === 401 && chamadasInfobip.length === 0, `status=${r.status}`);
r = await chamar({ token: null, corpo: { celular: CEL, codigo: CODIGO } });
check('sem header Authorization → 401 e nada é enviado', r.status === 401 && chamadasInfobip.length === 0, `status=${r.status}`);
limparEnv();
process.env.INFOBIP_API_KEY = 'chave-falsa-de-teste';
process.env.INFOBIP_BASE_URL = 'xxxxx.api.infobip.com';
r = await chamar({ token: TOKEN, corpo: { celular: CEL, codigo: CODIGO } });
check('sem CONFIRM_WEBHOOK_TOKEN configurado → 503 explicado (falha fechada)',
  r.status === 503 && r.data.confirmacaoIndisponivel === true && chamadasInfobip.length === 0, `status=${r.status} ${JSON.stringify(r.data)}`);

// ---------- 3) Infobip não configurada ----------
limparEnv();
process.env.CONFIRM_WEBHOOK_TOKEN = TOKEN;
r = await chamar({ token: TOKEN, corpo: { celular: CEL, codigo: CODIGO } });
check('sem INFOBIP_API_KEY/BASE_URL → 503 (falha fechada) e nada é enviado',
  r.status === 503 && r.data.confirmacaoIndisponivel === true && chamadasInfobip.length === 0, `status=${r.status}`);

// ---------- 4) validações ----------
envCompleto(); resetMock();
r = await chamar({ token: TOKEN, corpo: { celular: '123', codigo: CODIGO } });
check('celular curto demais → 400 e nada é enviado', r.status === 400 && chamadasInfobip.length === 0, `status=${r.status}`);
r = await chamar({ token: TOKEN, corpo: { celular: 'abc11987654321', codigo: CODIGO } });
check('celular com letras misturadas é limpo e aceito (só dígitos contam)', r.status === 200, `status=${r.status}`);
resetMock();
r = await chamar({ token: TOKEN, corpo: { celular: CEL, codigo: '12345' } });
check('código de 5 dígitos → 400 e nada é enviado', r.status === 400 && chamadasInfobip.length === 0, `status=${r.status}`);
r = await chamar({ token: TOKEN, corpo: { celular: CEL, codigo: 'ABC123' } });
check('código com letras → 400 e nada é enviado', r.status === 400 && chamadasInfobip.length === 0, `status=${r.status}`);

// ---------- 5) sucesso: a chamada à Infobip sai no formato certo ----------
resetMock();
r = await chamar({ token: TOKEN, corpo: { celular: CEL, codigo: CODIGO, finalidade: 'confirmacao-area-participante' } });
check('sucesso mockado → 200 {ok:true}', r.status === 200 && r.data.ok === true, `status=${r.status} ${JSON.stringify(r.data)}`);
check('foi feita exatamente UMA chamada à Infobip', chamadasInfobip.length === 1, `chamadas=${chamadasInfobip.length}`);
{
  const c = chamadasInfobip[0] || { url: '', opts: {} };
  const corpo = JSON.parse(c.opts.body || '{}');
  const msg = (corpo.messages || [])[0] || {};
  check('URL é https://<base>/sms/3/messages', c.url === 'https://xxxxx.api.infobip.com/sms/3/messages', c.url);
  check('header de autorização é "App <chave>"', c.opts.headers && c.opts.headers.Authorization === 'App chave-falsa-de-teste', JSON.stringify(c.opts.headers));
  check('remetente padrão é InfoSMS', msg.sender === 'InfoSMS', msg.sender);
  check('destino normalizado com o 55 na frente', msg.destinations && msg.destinations[0] && msg.destinations[0].to === CEL_INTL, JSON.stringify(msg.destinations));
  check('texto traz o código e a marca Chance na Vaga',
    msg.content && msg.content.text.includes(CODIGO) && msg.content.text.includes('Chance na Vaga'), msg.content && msg.content.text);
}

// ---------- 6) celular que já vem com 55 não ganha outro 55 ----------
resetMock();
r = await chamar({ token: TOKEN, corpo: { celular: CEL_INTL, codigo: CODIGO } });
{
  const msg = JSON.parse(chamadasInfobip[0].opts.body).messages[0];
  check('celular já com DDI 55 é mantido como está', r.status === 200 && msg.destinations[0].to === CEL_INTL, JSON.stringify(msg.destinations));
}

// ---------- 7) remetente configurável ----------
process.env.INFOBIP_SENDER = 'ChanceNaVaga';
resetMock();
r = await chamar({ token: TOKEN, corpo: { celular: CEL, codigo: CODIGO } });
{
  const msg = JSON.parse(chamadasInfobip[0].opts.body).messages[0];
  check('INFOBIP_SENDER configurado é usado como remetente', r.status === 200 && msg.sender === 'ChanceNaVaga', msg.sender);
}
delete process.env.INFOBIP_SENDER;

// ---------- 8) erro da Infobip vira 502 ----------
resetMock();
respostaInfobip = { ok: false, status: 400, corpo: { requestError: { serviceException: { messageId: 'BAD_REQUEST', text: 'mock' } } } };
r = await chamar({ token: TOKEN, corpo: { celular: CEL, codigo: CODIGO } });
check('Infobip respondendo erro (HTTP 400) → ponte responde 502', r.status === 502, `status=${r.status}`);
resetMock();
infobipLancaErro = true;
r = await chamar({ token: TOKEN, corpo: { celular: CEL, codigo: CODIGO } });
check('falha de rede ao chamar a Infobip → ponte responde 502', r.status === 502, `status=${r.status}`);

globalThis.fetch = fetchReal;
limparEnv();
console.log(`\nRESULTADO: ${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
