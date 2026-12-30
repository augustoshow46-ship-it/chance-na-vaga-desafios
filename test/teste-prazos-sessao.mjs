// Teste LOCAL dos PRAZOS DA VALIDAÇÃO (ordem do Augusto, 30 dez 2026):
// (1) o Código de Validação de Acesso (SMS) vale 10 MINUTOS para
// digitar — passou disso, só pedindo outro; (2) depois de validar, a
// sessão/acesso vale 24 HORAS — NÃO 30 dias (a troca substitui a
// Etapa 80/Acesso Fácil em servidor, página do candidato e textos).
// Prova os dois prazos nas constantes, no TTL real gravado no KV e no
// comportamento: código vencido é recusado e sessão vencida devolve
// 401. KV em memória, provedor FALSO — nenhum SMS de verdade.
// TUDO fictício. Rode: node test/teste-prazos-sessao.mjs
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = 'chave-local-teste';

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

// ---------- 0) constantes do servidor ----------
check('servidor: CONFIRM_TTL_S = 10 minutos (600s)', participante.CONFIRM_TTL_S === 10 * 60, String(participante.CONFIRM_TTL_S));
check('servidor: SESSAO_TTL_S = 24 horas (86400s)', participante.SESSAO_TTL_S === 24 * 3600, String(participante.SESSAO_TTL_S));

// ---------- 1) textos e fontes (a forma nova SUBSTITUI a velha) ----------
const fonteApi = readFileSync(new URL('../api/participante.js', import.meta.url), 'utf8');
check('fonte: SESSAO_TTL_S definido como 24 * 3600', fonteApi.includes('const SESSAO_TTL_S = 24 * 3600;'));
check('fonte: nenhum TTL de sessão de 30 dias', !fonteApi.includes('SESSAO_TTL_S = 30 * 24 * 3600'));
const pagina = readFileSync(new URL('../participante/index.html', import.meta.url), 'utf8');
check('página: sessão no aparelho = 24 horas', pagina.includes('const SESSAO_APARELHO_MS = 24 * 3600 * 1000'));
check('página: NENHUM "30 dias" restou', !pagina.includes('30 dias'));
check('página: textos de 24 horas presentes', pagina.includes('vale por <strong>24 horas</strong>'));
check('página: código vale 10 minutos (texto)', pagina.includes('até 10 minutos para digitar esse código; passou disso, é só pedir outro'));
const atualizacoes = readFileSync(new URL('../atualizacoes/index.html', import.meta.url), 'utf8');
check('atualizações: NENHUM "30 dias" restou', !atualizacoes.includes('30 dias'));
check('atualizações: aviso das 24 horas publicado', atualizacoes.includes('Sua entrada agora vale 24 horas'));
const ponte = readFileSync(new URL('../api/enviar-codigo.js', import.meta.url), 'utf8');
check('SMS: texto diz "Vale por 10 minutos"', ponte.includes('Vale por 10 minutos.'));

// ---------- servidor + provedor falso ----------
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

// ---------- 2) o código nasce com TTL de ~10 minutos no KV ----------
const CEL_A = '11977770001';
let r = await area('solicitarConfirmacao', { celular: CEL_A });
check('solicitarConfirmacao: validadeMin = 10', r.status === 200 && r.data.validadeMin === 10, `${r.status} ${JSON.stringify(r.data)}`);
{
  const item = globalThis.__panelLocalKv.get(`part:confirm:${sha256(CEL_A)}`);
  const min = item ? (item.exp - Date.now()) / 60000 : -1;
  check('código no KV com TTL de ~10 minutos', min > 9 && min < 10.5, String(min));
}

// ---------- 3) código VENCIDO (10 min passaram) é recusado ----------
{
  const item = globalThis.__panelLocalKv.get(`part:confirm:${sha256(CEL_A)}`);
  item.exp = Date.now() - 1000; // relógio anda 10 minutos: o registro vence
}
r = await area('confirmarCodigo', { celular: CEL_A, codigo: enviados.get(CEL_A) });
check('código vencido: confirmarCodigo recusa (400, peça um novo)', r.status === 400 && /código novo/i.test(r.data.error || ''), `${r.status} ${JSON.stringify(r.data)}`);

// ---------- 4) código novo abre sessão de ~24 horas ----------
const CEL_B = '11977770002', COD_B = '8201';
await painelApi('syncParticipants', {
  records: [{
    codigo: COD_B, nome: 'Prazo Teste', celular: CEL_B, desafio: 'Desafio das Profissões', area: 'Vendas', origem: 'ferramenta',
    data_hora: '30/12/2026 08:00:00', salvou_pontuacao: 'sim', questoes_respondidas: '5',
    total_questoes: '5', acertos: '4', pontuacao: '700', vaga: '', nivel: '', detalhe: '',
  }],
}, process.env.PANEL_API_KEY);
r = await area('solicitarConfirmacao', { celular: CEL_B });
check('novo pedido: validadeMin = 10 de novo', r.status === 200 && r.data.validadeMin === 10, `${r.status}`);
r = await area('confirmarCodigo', { celular: CEL_B, codigo: enviados.get(CEL_B) });
check('confirmarCodigo: validadeMin = 1440 (24 horas)', r.status === 200 && r.data.validadeMin === 24 * 60, `${r.status} ${JSON.stringify(r.data)}`);
const tokenB = r.data.token;
{
  const item = globalThis.__panelLocalKv.get(`part:session:${tokenB}`);
  const horas = item ? (item.exp - Date.now()) / 3600000 : -1;
  check('sessão no KV com TTL de ~24 horas', horas > 23 && horas < 25, String(horas));
}
r = await area('consultar', { token: tokenB, codigo: COD_B });
check('sessão viva: consultar funciona (200)', r.status === 200, `${r.status} ${JSON.stringify(r.data).slice(0, 140)}`);

// ---------- 5) sessão VENCIDA (24h passaram) devolve 401 ----------
{
  const item = globalThis.__panelLocalKv.get(`part:session:${tokenB}`);
  item.exp = Date.now() - 1000; // relógio anda 24 horas: a sessão vence
}
r = await area('consultar', { token: tokenB, codigo: COD_B });
check('sessão vencida: consultar devolve 401 (precisa confirmar de novo)', r.status === 401 && r.data.precisaConfirmar === true, `${r.status} ${JSON.stringify(r.data).slice(0, 140)}`);

console.log(`\nTOTAL: ${pass} PASS · ${fail} FAIL`);
server.close();
process.exit(fail ? 1 : 0);
