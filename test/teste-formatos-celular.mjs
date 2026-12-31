// Teste dos FORMATOS DO CELULAR (Augusto, 23 dez 2026, 12:39):
// "a ferramenta tem que entender e aceitar o celular em TODOS os
// formatos que as pessoas digitam" — 11, 011, 5511, 01511, 02111,
// 0055, com máscara, com +55… TODOS resolvem pro MESMO número.
// Antes desta correção, o soDigitos (api/participante.js e
// api/panel.js) só tirava o 55: 0+DDD, 0+operadora+DDD, 55+0+DDD e
// 00 internacional eram REJEITADOS (400) na conferência da Área e na
// busca do painel — provado ao vivo em 23 dez antes da correção.
// Cobertura:
//   F1 conferirAntesDoCodigo com a bateria inteira → 'bate' sempre;
//   F2 sem DDD → 400 com a orientação calma (DDD obrigatório);
//   F3 SMS: pedir o código num formato e confirmar em OUTRO → a
//      sessão abre (e o SMS sai pro número canônico);
//   F4 busca do painel por celular com a bateria inteira → acha;
//   F5 envio (concluirEnvio) com o celular digitado em formato
//      exótico → conclui e grava o número canônico;
//   F6 as PÁGINAS (participante e painel) têm a mesma normalização
//      na entrada — nenhum formato da bateria é barrado no campo.
// API real (KV em memória, provedor falso) + páginas reais no
// puppeteer. TUDO fictício.
// Rode: node test/teste-formatos-celular.mjs
import http from 'node:http';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = 'chave-teste-formatos';

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');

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
  `${nome} Amostra Teste`, 'E-mail: formato.teste@exemplo.com',
  `WhatsApp: ${numeroFmt}`, 'Nascimento: 10/05/1995',
  'CEP: 01311-200', 'São Paulo - SP', 'Experiência com atendimento.',
];

// A BATERIA: o mesmo número, em todos os jeitos que o povo digita.
function bateria(base) {
  const ddd = base.slice(0, 2), num = base.slice(2);
  const masc = `(${ddd}) ${num.slice(0, 5)}-${num.slice(5)}`;
  return [
    base, `0${base}`, `55${base}`, `+55${base}`, `550${base}`,
    `015${base}`, `021${base}`, masc, `${ddd} ${num.slice(0, 5)}-${num.slice(5)}`,
    `+55 ${masc}`, `0055${base}`,
    base.slice(0, 2) + base.slice(3), // sem o 9 (antigo de 10 dígitos)
  ];
}

// ---------- servidor: API real + as páginas reais ----------
const enviados = new Map();
const htmlParticipante = fs.readFileSync(new URL('../participante/index.html', import.meta.url), 'utf8');
const htmlPainel = fs.readFileSync(new URL('../painel/index.html', import.meta.url), 'utf8');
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
    if (req.url.startsWith('/api/panel')) return panel(req, res);
    if (req.method === 'GET' && req.url.startsWith('/participante')) {
      res.statusCode = 200; res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.end(htmlParticipante);
    }
    if (req.method === 'GET' && req.url.startsWith('/painel')) {
      res.statusCode = 200; res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.end(htmlPainel);
    }
    res.statusCode = 404; return res.end('nf');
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
const area = (action, extra) => call('/api/participante', action, extra);
const painel = (action, extra, key) => call('/api/panel', action, extra, key);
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

/* ================= F1 — conferência: a bateria inteira BATE ============ */
const CEL_A = '11988516957';
const codA = await criarParticipante('cv-formato-a.pdf', pdfFake(cvComNumero('Fabi', '(11) 98851-6957')), CEL_A, 'Fabi Amostra Teste');
for (const f of bateria(CEL_A)) {
  const r = await area('conferirAntesDoCodigo', { codigo: codA, celular: f });
  check(`F1 conferir "${f}" → bate`, r.status === 200 && r.data.veredito === 'bate', `status=${r.status} ${JSON.stringify(r.data)}`);
}

/* ================= F2 — sem DDD: orientação calma, sem casar =========== */
{
  const r = await area('conferirAntesDoCodigo', { codigo: codA, celular: '988516957' });
  check('F2a conferir sem DDD → 400 pedindo o DDD (orientação, não erro seco)',
    r.status === 400 && /celular com DDD/.test(r.data.error || ''), `status=${r.status} ${JSON.stringify(r.data)}`);
  const r2 = await area('conferirAntesDoCodigo', { codigo: codA, celular: '11988516958' });
  check('F2b número DIFERENTE em formato exótico (021…) → nao-encontrado (não casa por engano)',
    await area('conferirAntesDoCodigo', { codigo: codA, celular: '02111988516958' }).then((x) => x.status === 200 && x.data.veredito === 'nao-encontrado'),
    JSON.stringify(r2.data));
}

/* ===== F3 — SMS cruzado: pede num formato, confirma em outro =========== */
const CEL_B = '11976543210';
const codB = await criarParticipante('cv-formato-b.pdf', pdfFake(cvComNumero('Beto', '(11) 97654-3210')), CEL_B, 'Beto Amostra Teste');
{
  const r1 = await area('solicitarConfirmacao', { celular: '02111976543210' });
  check('F3a pedir código digitando 02111… → 200', r1.status === 200, `status=${r1.status} ${JSON.stringify(r1.data)}`);
  check('F3b o SMS saiu pro número CANÔNICO (11976543210)', enviados.has(CEL_B), [...enviados.keys()].join(','));
  const r2 = await area('confirmarCodigo', { celular: '+55 (11) 97654-3210', codigo: enviados.get(CEL_B) });
  check('F3c confirmar digitando +55 (11)… → sessão abre (as chaves casam entre formatos)',
    r2.status === 200 && Boolean(r2.data.token), `status=${r2.status} ${JSON.stringify(r2.data)}`);
  check('F3d participante B existe (setup)', Boolean(codB));
}

/* ===== F4 — busca do painel por celular: a bateria inteira ACHA ======== */
{
  const USERS = [{ id: 'rafa', label: 'Rafa Teste', role: 'recruiter', senha: 'Teste!Rafa#2026' }];
  await painel('seedUsers', { users: USERS.map((u) => ({ id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha) })) }, process.env.PANEL_API_KEY);
  const login = await painel('login', { username: 'rafa', password: USERS[0].senha });
  if (login.status !== 200) throw new Error(`login painel: ${login.status}`);
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const rr = s % 11; return rr < 2 ? 0 : 11 - rr; };
  const base12 = '112223330001';
  const cnpj = base12 + String(dig(base12)) + String(dig(base12 + dig(base12)));
  const idr = await painel('saveIdentification', { token: login.data.token, nome: 'Rafa Teste', cargo: 'Recrutador', nomeFantasia: 'Empresa Formatos Teste', cnpj, centroCusto: 'Matriz', emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });
  if (idr.status !== 200) throw new Error(`saveIdentification: ${idr.status} ${JSON.stringify(idr.data)}`);
  for (const f of bateria(CEL_A)) {
    const r = await painel('buscarPorCelular', { token: login.data.token, celular: f });
    const achou = r.status === 200 && (r.data.participantes || []).some((p) => String(p.codigo) === codA);
    check(`F4 painel busca "${f}" → acha o participante`, achou, `status=${r.status} ${JSON.stringify(r.data).slice(0, 120)}`);
  }
  const rSem = await painel('buscarPorCelular', { token: login.data.token, celular: '988516957' });
  check('F4-semDDD painel sem DDD → 400 pedindo o DDD', rSem.status === 400 && /com DDD/.test(rSem.data.error || ''), `status=${rSem.status}`);
}

/* ===== F5 — envio com o celular em formato exótico: conclui canônico === */
{
  const CEL_C = '21965432109';
  const codC = await criarParticipante('cv-formato-c.pdf', pdfFake(cvComNumero('Caio', '(21) 96543-2109')), '005521965432109', 'Caio Amostra Teste');
  const r = await area('conferirAntesDoCodigo', { codigo: codC, celular: CEL_C });
  check('F5a envio digitando 0055… conclui e o cadastro fica canônico (conferir com 21965432109 → bate)',
    r.status === 200 && r.data.veredito === 'bate', `status=${r.status} ${JSON.stringify(r.data)}`);
  const CEL_D = '31954321098';
  const codD = await criarParticipante('cv-formato-d.pdf', pdfFake(cvComNumero('Davi', '(31) 95432-1098')), '01531954321098', 'Davi Amostra Teste');
  const r2 = await area('conferirAntesDoCodigo', { codigo: codD, celular: '01131954321098' });
  check('F5b envio digitando 01531… conclui; conferir com 01131… → bate',
    r2.status === 200 && r2.data.veredito === 'bate', `status=${r2.status} ${JSON.stringify(r2.data)}`);
}

/* ===== F6 — as PÁGINAS normalizam na entrada (a função real delas) ===== */
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'], protocolTimeout: 240000 });
{
  const page = await browser.newPage();
  await page.goto(`${base}/participante/`, { waitUntil: 'load', timeout: 60000 });
  const resultados = await page.evaluate((formatos) => formatos.map((f) => normalizarCelularDigitado(f)), bateria(CEL_A));
  check('F6a página do participante: a bateria inteira normaliza pro mesmo número',
    resultados.every((x) => x === CEL_A), JSON.stringify(resultados));
  const semDdd = await page.evaluate(() => normalizarCelularDigitado('988516957'));
  check('F6b página do participante: sem DDD continua com 9 dígitos (o aviso pede o DDD)', semDdd === '988516957', semDdd);
  await page.close();
}
{
  const page = await browser.newPage();
  await page.goto(`${base}/painel/`, { waitUntil: 'load', timeout: 60000 });
  const resultados = await page.evaluate((formatos) => formatos.map((f) => normalizarCelularDigitado(f)), bateria(CEL_A));
  check('F6c página do painel: a bateria inteira normaliza pro mesmo número',
    resultados.every((x) => x === CEL_A), JSON.stringify(resultados));
  await page.close();
}
/* F6d — fluxo real na tela: Passo 1 do acompanhar com 01511… → "bateu" */
{
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => { if (!String(e).includes('Failed to fetch')) errors.push(String(e)); });
  await page.evaluateOnNewDocument(() => { try { localStorage.clear(); sessionStorage.clear(); } catch (e) {} });
  await page.goto(`${base}/participante/`, { waitUntil: 'load', timeout: 60000 });
  await page.type('#celular', '01511988516957');
  await page.type('#codigo-entrada', codA);
  // ETAPA 104: o toque é no botão verde RECEBER CÓDIGO POR SMS — a
  // varredura roda dentro dele e o veredito segue na tela.
  await page.click('#btn-enviar-codigo');
  const viu = await page.waitForFunction(() => {
    const v = document.getElementById('scan-veredito');
    return v && v.textContent.includes('Número bateu');
  }, { timeout: 15000, polling: 150 }).then(() => true).catch(() => false);
  check('F6d na TELA: digitar 01511… no Passo 1 → "Número bateu!"', viu);
  check('F6e zero erros de JS na página', errors.length === 0, errors.join(' | '));
  await page.close();
}

await browser.close();
server.close();
console.log(`\n===== teste-formatos-celular: ${pass} PASS · ${fail} FAIL =====`);
process.exit(fail ? 1 : 0);
