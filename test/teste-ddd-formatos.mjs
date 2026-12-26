// Teste da BLITZ DE FORMATOS DO DDD (Etapa 60 — Augusto, 26 dez
// 2026, 10:20–10:23, URGÊNCIA): candidatos travados ouvindo que "o
// DDD tá errado" com o número certo na mão. Ordem dele: "qualquer
// jeito que eu digitar vai entrar" — com tracinho separando os
// blocos ("11 9 8765-4321", "1198765-4321"), com o 55 antes (colado
// ou separado, de qualquer estado), tudo junto, com espaços, com
// parênteses, com 0 (011, 01511).
// A base (soDigitos, Etapa de 23 dez) já normalizava quase tudo; a
// blitz adiciona e TRAVA em teste:
//   U  a bateria ESTENDIDA (traços em várias posições + 55 colado e
//      separado) resolve pro MESMO número canônico na normalização
//      única do servidor, na da página e na ponte do SMS;
//   D1 conferirAntesDoCodigo com a bateria estendida → 'bate';
//   D2 SMS cruzado com traço: pede num formato, confirma em outro →
//      a sessão abre e o SMS sai pro número canônico;
//   D3 o "9 a mais" (Etapa 53-A) nas variantes com 011/55/+55 cai
//      na MESMA correção (noveAMais + número sugerido), no pedido
//      do SMS e no envio — nunca numa rejeição seca;
//   D4 DDD INEXISTENTE (10, 20, 30) barra com a mensagem que ensina
//      ("não existe no Brasil" + exemplos) no SMS, no envio, na
//      conferência e na confirmação — e NENHUM SMS sai;
//   D5 comprimento impossível (sem DDD, dígito a mais/a menos) →
//      400 com a mensagem nova que explica a conta e os formatos;
//   D6 recuperarCodigo com a sessão aberta por formato exótico →
//      devolve o código (o caminho de volta inteiro é tolerante);
//   D7 fixo de 10 dígitos nas variantes (0, 55, traço) casa na
//      comparação tolerante e na ponte do SMS.
// API real (KV em memória, provedor falso) + página real no
// puppeteer. TUDO fictício.
// Rode: node test/teste-ddd-formatos.mjs
import http from 'node:http';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = process.env.PANEL_API_KEY || '';

const require = createRequire(import.meta.url);
const participante = require('../api/participante.js');
const ponte = require('../api/enviar-codigo.js');
const { soDigitos, dddExiste, correcaoNoveAMais, celularBateTolerante, ERRO_FORMATO_CELULAR } = participante;

// ---------- fixture: PDF mínimo (mesma técnica dos demais testes) ----------
function pdfFake(linhas) {
  const esc = (s) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const content = linhas.map((l, i) => `BT /F1 12 Tf 50 ${720 - i * 18} Td (${esc(l)}) Tj ET`).join('\n');
  const objs = [];
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objs[2] = '<< /Type /Pages /Kids [4 0 R] /Count 1 >>';
  objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  objs[4] = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 5 0 R /Resources << /Font << /F1 3 0 R >> >> >>';
  objs[5] = `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`;
  let out = '%PDF-1.4\n';
  for (let n = 1; n <= 5; n++) out += `${n} 0 obj\n${objs[n]}\nendobj\n`;
  out += 'trailer << /Root 1 0 R >>\n%%EOF';
  return Buffer.from(out, 'latin1');
}
const cvComNumero = (nome, numeroFmt) => [
  `${nome} Amostra Teste`, 'E-mail: ddd.teste@exemplo.com',
  `WhatsApp: ${numeroFmt}`, 'Nascimento: 10/05/1995',
  'CEP: 01311-200', 'São Paulo - SP', 'Experiência com atendimento.',
];

// ---------- servidor: API real + a página real ----------
const enviados = new Map();
const htmlParticipante = fs.readFileSync(new URL('../participante/index.html', import.meta.url), 'utf8');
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
    if (req.method === 'GET' && req.url.startsWith('/participante')) {
      res.statusCode = 200; res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.end(htmlParticipante);
    }
    res.statusCode = 404; return res.end('nf');
  });
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
process.env.CONFIRM_WEBHOOK_URL = `${base}/fake-send`;

async function call(rota, action, extra = {}) {
  const resp = await fetch(`${base}${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...extra }) });
  return { status: resp.status, data: await resp.json().catch(() => ({})) };
}
const area = (action, extra) => call('/api/participante', action, extra);
const b64 = (buf) => buf.toString('base64');
async function criarParticipante(nomeArquivo, buf, celularDigitado, nome) {
  const st = await area('estagiarCurriculo', { nomeArquivo, arquivoBase64: b64(buf) });
  if (st.status !== 200) throw new Error(`estagiar ${nomeArquivo}: ${st.status} ${JSON.stringify(st.data)}`);
  const r = await area('concluirEnvio', { stagedToken: st.data.stagedToken, celular: celularDigitado, nome, destinos: { vaga: { texto: 'Atendente', area: 'Atendimento e Call Center' } } });
  if (r.status !== 200 || !r.data.codigo) throw new Error(`concluir ${nome} (${celularDigitado}): ${r.status} ${JSON.stringify(r.data)}`);
  return String(r.data.codigo);
}

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}

/* ================= U — a bateria estendida na normalização única ====== */
const CEL_A = '11987654321';
const BATERIA = [
  '11987654321', '11 98765-4321', '(11) 98765-4321', '011987654321',
  '011 9 8765-4321', '5511987654321', '+55 11 98765-4321',
  '55 11 98765-4321', '55 (11) 98765-4321', '1198765-4321',
  '11-98765-4321', '11-9-8765-4321', '(11)9-8765-4321',
  '55-11-98765-4321', '5511 98765-4321', '01511987654321',
  '005511987654321', '11 9 8765 4321', '+55 (11) 9-8765-4321',
  '0 21 11 98765-4321',
];
for (const f of BATERIA) {
  check(`U servidor "${f}" → ${CEL_A}`, soDigitos(f) === CEL_A, soDigitos(f));
  check(`U ponte SMS "${f}" → 55${CEL_A}`, ponte.normalizarCelular(f) === `55${CEL_A}`, String(ponte.normalizarCelular(f)));
}
check('U dddExiste(11) = sim', dddExiste('11987654321') === true);
check('U dddExiste(10/20/30) = não', ['10987654321', '20987654321', '30987654321'].every((n) => !dddExiste(n)));
check('U dddExiste(55 — DDD de verdade, RS) = sim', dddExiste('55987654321') === true);

/* ================= D1 — conferir com a bateria estendida → bate ======= */
const codA = await criarParticipante('cv-ddd-a.pdf', pdfFake(cvComNumero('Duda', '(11) 98765-4321')), CEL_A, 'Duda Amostra Teste');
for (const f of BATERIA) {
  const r = await area('conferirAntesDoCodigo', { codigo: codA, celular: f });
  check(`D1 conferir "${f}" → bate`, r.status === 200 && r.data.veredito === 'bate', `status=${r.status} ${JSON.stringify(r.data)}`);
}

/* ===== D2 — SMS cruzado COM TRAÇO: pede num jeito, confirma noutro ==== */
const CEL_B = '21976543210';
const codB = await criarParticipante('cv-ddd-b.pdf', pdfFake(cvComNumero('Bia', '(21) 97654-3210')), CEL_B, 'Bia Amostra Teste');
let tokenB = '';
{
  const r1 = await area('solicitarConfirmacao', { celular: '21 9 7654-3210' });
  check('D2a pedir código digitando "21 9 7654-3210" → 200', r1.status === 200, `status=${r1.status} ${JSON.stringify(r1.data)}`);
  check('D2b o SMS saiu pro número CANÔNICO (21976543210)', enviados.has(CEL_B), [...enviados.keys()].join(','));
  const r2 = await area('confirmarCodigo', { celular: '55-21-97654-3210', codigo: enviados.get(CEL_B) });
  check('D2c confirmar digitando "55-21-97654-3210" → sessão abre', r2.status === 200 && Boolean(r2.data.token), `status=${r2.status} ${JSON.stringify(r2.data)}`);
  tokenB = r2.data.token || '';
}

/* ===== D3 — o "9 a mais" embrulhado em 011/55/+55: a MESMA correção === */
const FIXO_9MAIS = ['011924507370', '5511924507370', '+55 11 9 2450-7370', '011 9 2450-7370', '55 11 92450-7370'];
for (const f of FIXO_9MAIS) {
  check(`D3 unit correcao "${f}" → 1124507370`, correcaoNoveAMais(f) === '1124507370', correcaoNoveAMais(f));
  const r = await area('solicitarConfirmacao', { celular: f });
  check(`D3 SMS "${f}" → 400 noveAMais com o número corrigido`,
    r.status === 400 && r.data.noveAMais === true && r.data.celularSugerido === '1124507370',
    `status=${r.status} ${JSON.stringify(r.data)}`);
}
{
  const st = await area('estagiarCurriculo', { nomeArquivo: 'cv-ddd-c.pdf', arquivoBase64: b64(pdfFake(cvComNumero('Cris', '(11) 2450-7370'))) });
  const r = await area('concluirEnvio', { stagedToken: st.data.stagedToken, celular: '011 9 2450-7370', nome: 'Cris Amostra Teste', destinos: { vaga: { texto: 'Atendente', area: 'Atendimento e Call Center' } } });
  check('D3 envio com "011 9 2450-7370" → 400 noveAMais com o corrigido (não nasce cadastro errado)',
    r.status === 400 && r.data.noveAMais === true && r.data.celularSugerido === '1124507370',
    `status=${r.status} ${JSON.stringify(r.data)}`);
}

/* ===== D4 — DDD INEXISTENTE: barra ensinando, e nenhum SMS sai ======= */
for (const ddd of ['10', '20', '30']) {
  const cel = `${ddd}987654321`;
  const antes = enviados.size;
  const r = await area('solicitarConfirmacao', { celular: cel });
  check(`D4 SMS com DDD ${ddd} → 400 dddInexistente com a explicação`,
    r.status === 400 && r.data.dddInexistente === true && /não existe no Brasil/.test(r.data.error || '') && r.data.error.includes(`DDD ${ddd}`),
    `status=${r.status} ${JSON.stringify(r.data)}`);
  check(`D4 nenhum SMS saiu pro DDD ${ddd}`, enviados.size === antes && !enviados.has(cel));
}
{
  const st = await area('estagiarCurriculo', { nomeArquivo: 'cv-ddd-d.pdf', arquivoBase64: b64(pdfFake(cvComNumero('Dani', '(11) 98765-4321'))) });
  const r = await area('concluirEnvio', { stagedToken: st.data.stagedToken, celular: '10987654321', nome: 'Dani Amostra Teste', destinos: { vaga: { texto: 'Atendente', area: 'Atendimento e Call Center' } } });
  check('D4 envio com DDD 10 → 400 dddInexistente (cadastro não nasce com DDD impossível)',
    r.status === 400 && r.data.dddInexistente === true, `status=${r.status} ${JSON.stringify(r.data)}`);
  const rc = await area('conferirAntesDoCodigo', { codigo: codA, celular: '20987654321' });
  check('D4 conferir com DDD 20 → 400 dddInexistente', rc.status === 400 && rc.data.dddInexistente === true, `status=${rc.status} ${JSON.stringify(rc.data)}`);
  const rk = await area('confirmarCodigo', { celular: '30987654321', codigo: '123456' });
  check('D4 confirmar com DDD 30 → 400 dddInexistente', rk.status === 400 && rk.data.dddInexistente === true, `status=${rk.status} ${JSON.stringify(rk.data)}`);
}

/* ===== D5 — comprimento impossível: a mensagem que ENSINA ============ */
for (const [rotulo, f] of [['sem DDD', '98765-4321'], ['dígito a mais', '119876543210'], ['curto demais', '11987654']]) {
  const r = await area('solicitarConfirmacao', { celular: f });
  check(`D5 SMS ${rotulo} ("${f}") → 400 com a mensagem nova`,
    r.status === 400 && r.data.error === ERRO_FORMATO_CELULAR && /Pode digitar do seu jeito/.test(r.data.error),
    `status=${r.status} ${JSON.stringify(r.data)}`);
}
{
  const r = await area('conferirAntesDoCodigo', { codigo: codA, celular: '987654321' });
  check('D5 conferir sem DDD → 400 com a mensagem nova (mantém "celular com DDD")',
    r.status === 400 && r.data.error === ERRO_FORMATO_CELULAR && /celular com DDD/.test(r.data.error),
    `status=${r.status} ${JSON.stringify(r.data)}`);
}

/* ===== D6 — recuperar o código com a sessão do formato exótico ======= */
{
  const r = await area('recuperarCodigo', { token: tokenB });
  check('D6 recuperarCodigo com a sessão (aberta confirmando com traço/55) → devolve o código',
    r.status === 200 && String(r.data.codigo) === codB, `status=${r.status} ${JSON.stringify(r.data)}`);
}

/* ===== D7 — FIXO de 10 dígitos nas variantes ========================= */
const FIXO = '1134567890';
for (const f of ['1134567890', '01134567890', '551134567890', '55 (11) 3456-7890', '11 3456-7890', '11-3456-7890', '011 3456-7890']) {
  check(`D7 fixo "${f}" casa com o cadastro ${FIXO}`, celularBateTolerante(FIXO, f) === true, f);
  check(`D7 ponte SMS "${f}" → 55${FIXO}`, ponte.normalizarCelular(f) === `55${FIXO}`, String(ponte.normalizarCelular(f)));
}

/* ===== D8 — a PÁGINA: normalização + o validador que ensina ========== */
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'], protocolTimeout: 240000 });
{
  const page = await browser.newPage();
  await page.goto(`${base}/participante/`, { waitUntil: 'load', timeout: 60000 });
  const norm = await page.evaluate((formatos) => formatos.map((f) => normalizarCelularDigitado(f)), BATERIA);
  check('D8a página: a bateria estendida inteira normaliza pro mesmo número', norm.every((x) => x === CEL_A), JSON.stringify(norm));
  const probs = await page.evaluate((formatos) => formatos.map((f) => problemaDoCelularDigitado(f)), BATERIA);
  check('D8b página: nenhum formato válido tem problema', probs.every((x) => x === ''), JSON.stringify(probs));
  const pDdd = await page.evaluate(() => problemaDoCelularDigitado('10987654321'));
  check('D8c página: DDD 10 → a mensagem que ensina', /não existe no Brasil/.test(pDdd) && pDdd.includes('DDD 10'), pDdd);
  const pFmt = await page.evaluate(() => problemaDoCelularDigitado('98765-4321'));
  check('D8d página: sem DDD → a mensagem de formato', /Não consegui reconhecer/.test(pFmt) && /celular com DDD/.test(pFmt), pFmt);
  const pFixo = await page.evaluate(() => problemaDoCelularDigitado('011 3456-7890'));
  check('D8e página: fixo com 0 na frente → sem problema', pFixo === '', pFixo);
  await page.close();
}
await browser.close();
server.close();
console.log(`\n===== teste-ddd-formatos: ${pass} PASS · ${fail} FAIL =====`);
process.exit(fail ? 1 : 0);
