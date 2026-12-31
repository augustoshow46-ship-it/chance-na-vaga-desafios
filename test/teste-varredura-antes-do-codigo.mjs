// Teste da VARREDURA VISÍVEL NA VOLTA, ANTES DO CÓDIGO (Augusto,
// 22 dez 2026, 09:04) + a correção da extração que a motivou:
//   1) No ACOMPANHAR, a pessoa digita Código Único + celular e, ANTES
//      de liberar o botão de receber o Código de Validação de Acesso,
//      o sistema confere o número contra o(s) número(s) de dentro do
//      currículo — SEM gastar SMS. Vereditos: 'bate' (✅ libera),
//      'divergente' (leitura CERTA: ⚠️ + correção, SMS NÃO sai),
//      'divergente-simples' (só DDD: aviso calmo, libera), 'incerto'
//      (foto/sem leitura: libera em silêncio — trava de certeza) e
//      'nao-encontrado' (par código+celular não casa: resposta neutra,
//      SMS NÃO sai). A conferência pós-validação segue como 2ª camada.
//   2) A página mostra a esperinha do bonequinho ("Consultando seu
//      currículo…", ~3,5s) e o veredito ANTES de qualquer SMS.
//   3) O extrator aprendeu o formato internacional: número escrito
//      "+5511952471612" no currículo AGORA é lido (era o caso real do
//      Augusto: a varredura rodou, mas não enxergou o número dele —
//      a triagem marcou "WhatsApp/celular" faltante e a conferência
//      da volta caiu em "incerto" sem comparar nada).
// API real (KV em memória, provedor falso) + página real no
// puppeteer contra o MESMO servidor. TUDO fictício.
// Rode: node test/teste-varredura-antes-do-codigo.mjs
//
// ETAPA 104 (31 dez 2026): o DESENHO mudou por ordem do Augusto —
// não existem mais dois botões. O toque único no botão verde
// "📲 RECEBER CÓDIGO POR SMS" roda a MESMA varredura por dentro e,
// nos vereditos que liberam ('bate', 'divergente-simples',
// 'incerto'), o SMS sai NO MESMO TOQUE; 'divergente' e
// 'nao-encontrado' seguem segurando o SMS exatamente como antes.
// A confirmação do código virou AUTOMÁTICA (sem botão Confirmar).
// As checagens de página abaixo foram reescritas para esse desenho;
// as de API/vereditos seguem idênticas.
import http from 'node:http';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = 'chave-teste-varredura';

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');
const curriculoMod = require('../api/_curriculo.js');

// ---------- fixture: PDF mínimo (mesma técnica dos demais testes) ----------
function pdfFake(linhas, numPaginas = 1) {
  const esc = (s) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const content = linhas.map((l, i) => `BT /F1 12 Tf 50 ${720 - i * 18} Td (${esc(l)}) Tj ET`).join('\n');
  const objs = [];
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  const kids = [];
  for (let i = 0; i < numPaginas; i++) kids.push(`${4 + i * 2} 0 R`);
  objs[2] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${numPaginas} >>`;
  objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  for (let i = 0; i < numPaginas; i++) {
    const pageObj = 4 + i * 2;
    const contObj = 5 + i * 2;
    objs[pageObj] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${contObj} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`;
    const c = i === 0 ? content : '';
    objs[contObj] = `<< /Length ${Buffer.byteLength(c, 'latin1')} >>\nstream\n${c}\nendstream`;
  }
  let out = '%PDF-1.4\n';
  const total = 3 + numPaginas * 2;
  for (let n = 1; n <= total; n++) out += `${n} 0 obj\n${objs[n]}\nendobj\n`;
  out += 'trailer << /Root 1 0 R >>\n%%EOF';
  return Buffer.from(out, 'latin1');
}

const CV_BATE = [ // número de dentro: (11) 97777-2222
  'Bete Amostra Teste', 'E-mail: bete.teste@exemplo.com',
  'WhatsApp: (11) 97777-2222', 'Nascimento: 10/05/1995',
  'CEP: 01311-200', 'São Paulo - SP', 'Experiência com atendimento.',
];
const CV_DIVERGENTE = [ // número de dentro: (11) 90000-1111
  'Duda Amostra Teste', 'E-mail: duda.teste@exemplo.com',
  'WhatsApp: (11) 90000-1111', 'Nascimento: 10/05/1995',
  'CEP: 01311-200', 'São Paulo - SP', 'Experiência com vendas.',
];
const CV_SEM_DDD = [ // número de dentro sem DDD: 98888-0003
  'Maria Amostra Teste', 'E-mail: maria.teste@exemplo.com',
  'Celular: 98888-0003', 'Nascimento: 10/05/1995',
  'CEP: 01311-200', 'São Paulo - SP', 'Experiência com atendimento.',
];
const CV_INTL = [ // número de dentro em formato internacional: +5511966664444
  'Igor Amostra Teste', 'E-mail: igor.teste@exemplo.com',
  'WhatsApp: +5511966664444', 'Nascimento: 10/05/1995',
  'CEP: 01311-200', 'São Paulo - SP', 'Experiência com logística.',
];
const CV_TRONCO = [ // número de dentro em formato de tronco: 011 9 6666-5555
  'Téo Amostra Teste', 'E-mail: teo.teste@exemplo.com',
  'Celular: 011 9 6666-5555', 'Nascimento: 10/05/1995',
  'CEP: 01311-200', 'São Paulo - SP', 'Experiência com transporte.',
];
const CV_PAGINA = [ // número de dentro: (21) 97000-3333
  'Paulo Amostra Teste', 'E-mail: paulo.teste@exemplo.com',
  'WhatsApp: (21) 97000-3333', 'Nascimento: 10/05/1995',
  'CEP: 20040-020', 'Rio de Janeiro - RJ', 'Experiência com logística.',
];
const FOTO_FAKE = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8]);

// ---------- servidor: API real + a página real ----------
const enviados = new Map();
const smsVezes = new Map(); // quantos SMS saíram por celular (prova de "nenhum SMS novo")
const htmlPagina = fs.readFileSync(new URL('../participante/index.html', import.meta.url), 'utf8');
const server = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    try { req.body = raw ? JSON.parse(raw) : {}; } catch { req.body = {}; }
    if (req.url.startsWith('/fake-send')) {
      enviados.set(String(req.body.celular), String(req.body.codigo));
      smsVezes.set(String(req.body.celular), (smsVezes.get(String(req.body.celular)) || 0) + 1);
      res.statusCode = 200; res.setHeader('Content-Type', 'application/json');
      return res.end('{"ok":true}');
    }
    if (req.url.startsWith('/api/participante')) return participante(req, res);
    if (req.url.startsWith('/api/panel')) return panel(req, res);
    if (req.method === 'GET' && req.url.startsWith('/participante')) {
      res.statusCode = 200; res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.end(htmlPagina);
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
async function criarParticipante(nomeArquivo, buf, celular, nome) {
  const st = await area('estagiarCurriculo', { nomeArquivo, arquivoBase64: b64(buf) });
  if (st.status !== 200) throw new Error(`estagiar ${nomeArquivo}: ${st.status} ${JSON.stringify(st.data)}`);
  const r = await area('concluirEnvio', { stagedToken: st.data.stagedToken, celular, nome, destinos: { vaga: { texto: 'Atendente', area: 'Atendimento e Call Center' } } });
  if (r.status !== 200 || !r.data.codigo) throw new Error(`concluir ${nome}: ${r.status} ${JSON.stringify(r.data)}`);
  return String(r.data.codigo);
}

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const semSms = (cel) => !enviados.has(cel);

/* ================= V0 — o extrator e o formato internacional ========== */
{
  const l1 = curriculoMod.celularesValidosDeTexto('WhatsApp: +5511952471612');
  check('V0a extrator lê "+5511952471612" (o caso real do Augusto)', JSON.stringify(l1) === JSON.stringify(['11952471612']), JSON.stringify(l1));
  const d = curriculoMod.extrairDados('Nome Teste\nWhatsApp: +5511952471612\nE-mail: a@b.com', 'cv.pdf');
  check('V0b extrairDados preenche celulares com o número internacional', JSON.stringify(d.celulares) === JSON.stringify(['11952471612']), JSON.stringify(d.celulares));
  const l2 = curriculoMod.celularesValidosDeTexto('(55) 99988-7766');
  check('V0c DDD 55 nacional segue valendo (não confunde com o país)', JSON.stringify(l2) === JSON.stringify(['55999887766']), JSON.stringify(l2));
  const l3 = curriculoMod.celularesValidosDeTexto('Fone: (11) 3456-7890');
  check('V0d fixo não vira celular', l3.length === 0, JSON.stringify(l3));
  // ZERO DE TRONCO (22 dez 2026, alerta do Fábio): 0+DDD direto,
  // 0+operadora+DDD, o 9 separado, colado ou formatado — TODOS têm
  // que normalizar pro mesmo DDD+número dos formatos já cobertos.
  const tronco = [
    ['011 95247-1612', '11952471612'], ['011 9 5247-1612', '11952471612'],
    ['0 11 95247-1612', '11952471612'], ['(011) 95247-1612', '11952471612'],
    ['011952471612', '11952471612'], ['021 9 8765-4321', '21987654321'],
    ['021 11 95247-1612', '11952471612'], ['02111952471612', '11952471612'],
    ['0 15 11 9 5247-1612', '11952471612'], ['0 21 11 9 5247-1612', '11952471612'],
    ['0 31 21 9 8765-4321', '21987654321'], ['0 41 31 9 9988-7766', '31999887766'],
    ['055 11 95247-1612', '11952471612'], ['055 9 1234-5678', '55912345678'],
    ['043 9 8765-4321', '43987654321'], ['0 43 11 91234-5678', '11912345678'],
  ];
  tronco.forEach(([txt, esp], i) => {
    const got = curriculoMod.celularesValidosDeTexto(`Contato: ${txt}`);
    check(`V0t${i + 1} tronco "${txt}" → ${esp}`, JSON.stringify(got) === JSON.stringify([esp]), JSON.stringify(got));
  });
  for (const [rotulo, txt] of [['0800', '0800 777 1234'], ['fixo com 0', '0 11 3456-7890'], ['CEP', 'CEP 01311-200']]) {
    const got = curriculoMod.celularesValidosDeTexto(txt);
    check(`V0x ${rotulo} NÃO vira celular`, got.length === 0, JSON.stringify(got));
  }
}

/* ================= V1/V2 — BATE: veredito ANTES de qualquer SMS ======== */
const CEL_BATE = '11977772222';
const codBate = await criarParticipante('cv-bate.pdf', pdfFake(CV_BATE), CEL_BATE, 'Bete Amostra Teste');
{
  const r = await area('conferirAntesDoCodigo', { codigo: codBate, celular: CEL_BATE });
  check('V1a conferir (número igual ao do CV) → veredito "bate"', r.status === 200 && r.data.veredito === 'bate', `status=${r.status} ${JSON.stringify(r.data)}`);
  check('V1b NENHUM SMS saiu na conferência', semSms(CEL_BATE));
  const r2 = await area('solicitarConfirmacao', { celular: CEL_BATE });
  check('V2a só DEPOIS do veredito o SMS é pedido — e aí sai', r2.status === 200 && enviados.has(CEL_BATE), `status=${r2.status}`);
  enviados.delete(CEL_BATE);
}

/* ================= V3 — DIVERGENTE certo: ⚠️ e SMS NÃO sai ============= */
// A divergência na VOLTA nasce do jeito real: a pessoa enviou com o
// número certo e DEPOIS trocou o currículo guardado por outro com um
// número diferente (o envio com número divergente é barrado na hora
// pela conferência do envio — Etapa 23).
const CEL_DIV = '11988883333';
const CV_DIV_ENTRADA = [ // número de dentro: (11) 98888-3333 — casa com o cadastro
  'Duda Amostra Teste', 'E-mail: duda.teste@exemplo.com',
  'WhatsApp: (11) 98888-3333', 'Nascimento: 10/05/1995',
  'CEP: 01311-200', 'São Paulo - SP', 'Experiência com vendas.',
];
const codDiv = await criarParticipante('cv-entrada.pdf', pdfFake(CV_DIV_ENTRADA), CEL_DIV, 'Duda Amostra Teste');
{
  const r1 = await area('solicitarConfirmacao', { celular: CEL_DIV });
  if (r1.status !== 200) throw new Error(`setup divergente: solicitar ${r1.status}`);
  const r2 = await area('confirmarCodigo', { celular: CEL_DIV, codigo: enviados.get(CEL_DIV) });
  if (r2.status !== 200) throw new Error(`setup divergente: confirmar ${r2.status}`);
  const r3 = await area('enviarCurriculo', { token: r2.data.token, codigo: codDiv, caminho: 'vaga', nomeArquivo: 'cv-divergente.pdf', arquivoBase64: b64(pdfFake(CV_DIVERGENTE)) });
  if (r3.status !== 200) throw new Error(`setup divergente: trocar CV ${r3.status} ${JSON.stringify(r3.data)}`);
  enviados.delete(CEL_DIV); // o SMS do setup não conta pros checks daqui
}
{
  const r = await area('conferirAntesDoCodigo', { codigo: codDiv, celular: CEL_DIV });
  check('V3a conferir (número diferente, leitura certa) → "divergente"', r.status === 200 && r.data.veredito === 'divergente', `status=${r.status} ${JSON.stringify(r.data)}`);
  check('V3b NENHUM SMS saiu na divergência', semSms(CEL_DIV));
  check('V3c a resposta NÃO vaza o número do currículo (nem os últimos dígitos)', !JSON.stringify(r.data).includes('1111'), JSON.stringify(r.data));
}

/* ================= V4 — divergência SIMPLES (só o DDD) ================ */
const CEL_SIMPLES = '11988880003';
const codSimples = await criarParticipante('cv-sem-ddd.pdf', pdfFake(CV_SEM_DDD), CEL_SIMPLES, 'Maria Amostra Teste');
{
  const r = await area('conferirAntesDoCodigo', { codigo: codSimples, celular: CEL_SIMPLES });
  check('V4 conferir (só falta o DDD no CV) → "divergente-simples"', r.status === 200 && r.data.veredito === 'divergente-simples', `status=${r.status} ${JSON.stringify(r.data)}`);
  check('V4b NENHUM SMS saiu', semSms(CEL_SIMPLES));
}

/* ================= V5 — INCERTO (foto): libera, sem SMS na conferência = */
const CEL_FOTO = '31977776666';
const codFoto = await criarParticipante('foto.jpg', FOTO_FAKE, CEL_FOTO, 'Foto Amostra Teste');
{
  const r = await area('conferirAntesDoCodigo', { codigo: codFoto, celular: CEL_FOTO });
  check('V5a conferir (CV é foto) → "incerto" (não bloqueia)', r.status === 200 && r.data.veredito === 'incerto', `status=${r.status} ${JSON.stringify(r.data)}`);
  check('V5b NENHUM SMS saiu na conferência', semSms(CEL_FOTO));
}

/* ================= V6 — sem currículo na ferramenta: incerto =========== */
{
  const r0 = await painel('syncParticipants', { records: [{ codigo: '777001', nome: 'Sem Curriculo Teste', celular: '11977770001', desafio: 'Desafio das Profissões', area: 'Vendas', data_hora: '22/12/2026 09:00' }] }, process.env.PANEL_API_KEY);
  check('V6a preparação: participante sem CV criado pela sincronização', r0.status === 200, `status=${r0.status}`);
  const r = await area('conferirAntesDoCodigo', { codigo: '777001', celular: '11977770001' });
  check('V6b conferir (sem CV guardado) → "incerto"/sem-curriculo', r.status === 200 && r.data.veredito === 'incerto' && r.data.motivo === 'sem-curriculo', `status=${r.status} ${JSON.stringify(r.data)}`);
}

/* ================= V7 — par que não casa: neutro, sem SMS ============== */
{
  const r = await area('conferirAntesDoCodigo', { codigo: codBate, celular: '11911110000' });
  check('V7a celular de outro cadastro → "nao-encontrado"', r.status === 200 && r.data.veredito === 'nao-encontrado', `status=${r.status} ${JSON.stringify(r.data)}`);
  const r2 = await area('conferirAntesDoCodigo', { codigo: '999002', celular: CEL_BATE });
  check('V7b código inexistente → "nao-encontrado" (a mesma resposta)', r2.status === 200 && r2.data.veredito === 'nao-encontrado', `status=${r2.status} ${JSON.stringify(r2.data)}`);
  check('V7c NENHUM SMS saiu', semSms(CEL_BATE) && semSms('11911110000'));
}

/* ================= V8 — formato inválido: 400 ========================== */
{
  const r = await area('conferirAntesDoCodigo', { codigo: 'ABC', celular: CEL_BATE });
  check('V8a código com letra → 400', r.status === 400, `status=${r.status}`);
  const r2 = await area('conferirAntesDoCodigo', { codigo: codBate, celular: '123' });
  check('V8b celular curto → 400', r2.status === 400, `status=${r2.status}`);
}

/* ================= V9 — número internacional DENTRO do CV: bate ======= */
const CEL_INTL = '11966664444';
const codIntl = await criarParticipante('cv-intl.pdf', pdfFake(CV_INTL), CEL_INTL, 'Igor Amostra Teste');
{
  const r = await area('conferirAntesDoCodigo', { codigo: codIntl, celular: CEL_INTL });
  check('V9 CV com "+5511966664444" e cadastro 11966664444 → "bate"', r.status === 200 && r.data.veredito === 'bate', `status=${r.status} ${JSON.stringify(r.data)}`);
  check('V9b NENHUM SMS saiu', semSms(CEL_INTL));
}

/* ============ V10 — número de TRONCO (011 9…) DENTRO do CV: bate ====== */
// O envio em si já prova metade: a conferência do envio (Etapa 23)
// compara o celular digitado com o extraído — se o extrator não
// enxergasse o formato de tronco, o concluirEnvio barrava com 409.
const CEL_TRONCO = '11966665555';
const codTronco = await criarParticipante('cv-tronco.pdf', pdfFake(CV_TRONCO), CEL_TRONCO, 'Téo Amostra Teste');
{
  const r = await area('conferirAntesDoCodigo', { codigo: codTronco, celular: CEL_TRONCO });
  check('V10 CV com "011 9 6666-5555" e cadastro 11966665555 → "bate"', r.status === 200 && r.data.veredito === 'bate', `status=${r.status} ${JSON.stringify(r.data)}`);
  check('V10b NENHUM SMS saiu', semSms(CEL_TRONCO));
}

/* ================= PÁGINA — a ordem inteira na tela ==================== */
const CEL_PAG = '21970003333';
const codPag = await criarParticipante('cv-pagina.pdf', pdfFake(CV_PAGINA), CEL_PAG, 'Paulo Amostra Teste');
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'], protocolTimeout: 240000 });
async function novaPagina() {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => { if (!String(e).includes('Failed to fetch')) errors.push(String(e)); });
  await page.evaluateOnNewDocument(() => { try { localStorage.clear(); sessionStorage.clear(); } catch (e) {} });
  await page.goto(`${base}/participante/`, { waitUntil: 'load', timeout: 60000 });
  await esperar(500);
  return { page, errors };
}
const visivel = (page, sel) => page.evaluate((s) => {
  let el = document.querySelector(s);
  if (!el) return false;
  let n = el;
  while (n && n !== document.body) { if (n.classList && n.classList.contains('escondido')) return false; n = n.parentElement; }
  const cs = getComputedStyle(el);
  return cs.display !== 'none' && cs.visibility !== 'hidden';
}, sel);

{
  const { page, errors } = await novaPagina();
  // ETAPA 104 (31 dez 2026): o Passo 1 tem UM botão só — o verde
  // "📲 RECEBER CÓDIGO POR SMS", sempre visível, que começa
  // DESABILITADO e habilita com número válido. A varredura segue
  // existindo, mas roda DENTRO desse toque.
  check('P1a Passo 1 aberto com o botão verde "RECEBER CÓDIGO POR SMS" visível', await visivel(page, '#btn-enviar-codigo'));
  check('P1b o botão começa DESABILITADO (sem número válido digitado)', await page.evaluate(() => document.getElementById('btn-enviar-codigo').disabled === true));
  await page.type('#celular', CEL_PAG);
  await page.type('#codigo-entrada', codPag);
  const t0 = Date.now();
  await page.click('#btn-enviar-codigo');
  const viuScan = await page.waitForFunction(() => {
    const b = document.getElementById('scan-box');
    return b && !b.classList.contains('escondido');
  }, { timeout: 8000, polling: 100 }).then(() => true).catch(() => false);
  check('P2a o bonequinho "Consultando seu currículo…" APARECE', viuScan);
  const viuVeredito = await page.waitForFunction(() => {
    const v = document.getElementById('scan-veredito');
    return v && v.textContent.includes('Número bateu');
  }, { timeout: 15000, polling: 150 }).then(() => true).catch(() => false);
  const dt = Date.now() - t0;
  check('P2b o veredito ✅ "Número bateu!" aparece', viuVeredito);
  check(`P2c a esperinha é visível de verdade (≥2,8s; foi ${dt}ms)`, dt >= 2800, `dt=${dt}`);
  await page.waitForFunction(() => !document.getElementById('passo-2').classList.contains('escondido'), { timeout: 20000, polling: 200 });
  check('P3 o SMS saiu NO MESMO TOQUE e o Passo 2 abriu (sem segundo botão)', enviados.has(CEL_PAG));
  check('P5 zero erros de JS na página (fluxo bate)', errors.length === 0, errors.join(' | '));
  await page.close();
}

{
  const { page, errors } = await novaPagina();
  await page.type('#celular', CEL_DIV);
  await page.type('#codigo-entrada', codDiv);
  await page.click('#btn-enviar-codigo');
  const viuAviso = await page.waitForFunction(() => {
    const v = document.getElementById('scan-veredito');
    return v && v.textContent.includes('não bate com o que está no currículo');
  }, { timeout: 15000, polling: 150 }).then(() => true).catch(() => false);
  check('P6a divergência CERTA → o ⚠️ aparece na tela', viuAviso);
  check('P6b o Passo 2 NÃO abriu (o SMS segue segurado na divergência)', await page.evaluate(() => document.getElementById('passo-2').classList.contains('escondido')));
  check('P6c a saída "Receber o código mesmo assim" existe (ninguém trancado)', await visivel(page, '#btn-mesmo-assim'));
  check('P6d NENHUM SMS saiu com a divergência', semSms(CEL_DIV));
  await page.click('#btn-mesmo-assim');
  await page.waitForFunction(() => !document.getElementById('passo-2').classList.contains('escondido'), { timeout: 20000, polling: 200 });
  check('P6e "mesmo assim" → Passo 2 abriu e o SMS saiu (a correção mora lá dentro)', enviados.has(CEL_DIV));
  check('P7 zero erros de JS na página (fluxo divergente)', errors.length === 0, errors.join(' | '));
  await page.close();
}

{
  const { page, errors } = await novaPagina();
  await page.type('#celular', CEL_FOTO);
  await page.type('#codigo-entrada', codFoto);
  await page.click('#btn-enviar-codigo');
  const liberou = await page.waitForFunction(() => !document.getElementById('passo-2').classList.contains('escondido'), { timeout: 15000, polling: 150 }).then(() => true).catch(() => false);
  const txtVeredito = await page.$eval('#scan-veredito', (e) => e.textContent || '');
  check('P8a foto (incerto) → o Passo 2 abre em silêncio (sem aviso de divergência nem de "bateu")', liberou && !txtVeredito.includes('não bate') && !txtVeredito.includes('bateu'), txtVeredito.slice(0, 120));
  check('P8b o SMS saiu (no mesmo toque, depois da conferência — ETAPA 104)', enviados.has(CEL_FOTO));
  check('P8c zero erros de JS na página (fluxo incerto)', errors.length === 0, errors.join(' | '));
  await page.close();
}

{
  const { page, errors } = await novaPagina();
  await page.type('#celular', CEL_BATE);
  await page.type('#codigo-entrada', '999003');
  await page.click('#btn-enviar-codigo');
  const viuErro = await page.waitForFunction(() => {
    const e = document.getElementById('erro-passo1');
    return e && e.textContent.includes('Não encontrei esse código com esse celular');
  }, { timeout: 15000, polling: 150 }).then(() => true).catch(() => false);
  check('P9a par que não casa → aviso neutro "Não encontrei…"', viuErro);
  check('P9b o Passo 2 NÃO abriu', await page.evaluate(() => document.getElementById('passo-2').classList.contains('escondido')));
  check('P9c NENHUM SMS saiu', semSms(CEL_BATE));
  check('P9d zero erros de JS na página (fluxo não-encontrado)', errors.length === 0, errors.join(' | '));
  await page.close();
}

/* ============ ADENDO 1 (09:16) — PERSISTÊNCIA DUPLA (cookie) ========= */
// Página CRUA: sem o evaluateOnNewDocument do novaPagina (que limpa o
// localStorage a cada navegação) — aqui vale o comportamento real do
// aparelho.
async function paginaCrua(ua) {
  const page = await browser.newPage();
  if (ua) await page.setUserAgent(ua);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${base}/participante/`, { waitUntil: 'load', timeout: 60000 });
  return { page, errors };
}
// Fluxo completo pela tela (ETAPA 104): UM toque no botão verde
// (varredura + SMS) → digitar o código (confirmação AUTOMÁTICA) →
// consultar → tela do resultado.
async function validarEConsultar(page, celular, codigo) {
  await page.type('#celular', celular);
  await page.type('#codigo-entrada', codigo);
  await page.click('#btn-enviar-codigo');
  await page.waitForFunction(() => !document.getElementById('passo-2').classList.contains('escondido'), { timeout: 20000, polling: 150 });
  let codigoSms = '';
  for (let i = 0; i < 40 && !codigoSms; i++) { codigoSms = enviados.get(celular) || ''; if (!codigoSms) await esperar(250); }
  if (!codigoSms) throw new Error(`SMS não chegou no provedor falso p/ ${celular}`);
  await page.type('#codigo-confirmacao', codigoSms);
  await page.waitForFunction(() => !document.getElementById('passo-3').classList.contains('escondido'), { timeout: 20000, polling: 150 });
  await page.click('#btn-consultar'); // #codigo já vem pré-preenchido da conferência
  await page.waitForFunction(() => !document.getElementById('tela-resultado').classList.contains('escondido'), { timeout: 20000, polling: 150 });
}

const CEL_R = '11955550101';
const CV_R = [
  'Rui Amostra Teste', 'E-mail: rui.teste@exemplo.com',
  'WhatsApp: (11) 95555-0101', 'Nascimento: 10/05/1995',
  'CEP: 01311-200', 'São Paulo - SP', 'Experiência com atendimento.',
];
const codR = await criarParticipante('cv-rui.pdf', pdfFake(CV_R), CEL_R, 'Rui Amostra Teste');
{
  const { page, errors } = await paginaCrua();
  await validarEConsultar(page, CEL_R, codR);
  check('R1a fluxo completo (conferir → SMS → confirmar → consultar) chegou no resultado', true);
  const cookie = await page.evaluate(() => document.cookie);
  check('R1b cookie first-party part_token gravado JUNTO do localStorage', /(?:^|;\s*)part_token=/.test(cookie), cookie.slice(0, 90));
  const expiraCookie = await page.evaluate(() => {
    const m = document.cookie.match(/part_token=([^;]+)/);
    if (!m) return 0;
    const bruto = decodeURIComponent(m[1]);
    return Number(bruto.slice(bruto.lastIndexOf('.') + 1) || 0);
  });
  check('R1c validade gravada no cookie ~24 horas (ordem do Augusto, 30 dez 2026 — substitui os 30 dias do Acesso Fácil)', expiraCookie > Date.now() + 23 * 3600 * 1000 && expiraCookie < Date.now() + 25 * 3600 * 1000, String(expiraCookie));
  const smsAntes = smsVezes.get(CEL_R) || 0;
  check('R1d até aqui saiu exatamente 1 SMS (o da validação)', smsAntes === 1, String(smsAntes));
  // SIMULA a gaveta que o navegador de aplicativo descarta: apaga
  // localStorage + sessionStorage e fica SÓ o cookie.
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.reload({ waitUntil: 'load' });
  const voltou = await page.waitForFunction(() => !document.getElementById('passo-3').classList.contains('escondido'), { timeout: 20000, polling: 200 }).then(() => true).catch(() => false);
  const estado = await page.evaluate(() => ({
    passo1: document.getElementById('passo-1').classList.contains('escondido'),
    lsToken: localStorage.getItem('part_token') || '',
  }));
  check('R2a sem localStorage, o COOKIE segurou a sessão: recarregou DIRETO no Passo 3', voltou && estado.passo1, JSON.stringify(estado));
  check('R2b a volta pelo cookie regravou o token no localStorage', estado.lsToken.length >= 32);
  check('R2c NENHUM SMS novo na volta pelo cookie', (smsVezes.get(CEL_R) || 0) === smsAntes, String(smsVezes.get(CEL_R)));
  // Sair apaga as DUAS gavetas:
  await page.type('#codigo', codR);
  await page.click('#btn-consultar');
  await page.waitForFunction(() => !document.getElementById('tela-resultado').classList.contains('escondido'), { timeout: 20000, polling: 150 });
  await page.click('#btn-sair');
  await esperar(500);
  const depois = await page.evaluate(() => ({ cookie: document.cookie, ls: localStorage.getItem('part_token') || '' }));
  check('R3a Sair apaga o cookie E o localStorage', !/part_token=/.test(depois.cookie) && !depois.ls, JSON.stringify(depois).slice(0, 120));
  check('R3b zero erros de JS (fluxo do cookie)', errors.length === 0, errors.join(' | '));
  await page.close();
}

/* ============ ADENDO 1 — DETECÇÃO DE NAVEGADOR DE APLICATIVO ========= */
{
  const UA_IG = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 312.0.0.0.0 (iPhone15,2; iOS 17_0; pt_BR; pt; scale=3.00; 1179x2556; 546623231)';
  const { page } = await paginaCrua(UA_IG);
  const txt = await page.$eval('#aviso-app', (e) => e.textContent);
  check('D1a UA do Instagram → aviso VISÍVEL no topo da Área', await visivel(page, '#aviso-app'));
  check('D1b o aviso nomeia o Instagram e fala das 24 horas', txt.includes('do Instagram') && txt.includes('24 horas'), txt.slice(0, 140));
  check('D1c o aviso traz "Copiar o link" e a orientação dos três pontinhos', txt.includes('Copiar o link') && txt.includes('três pontinhos'), txt.slice(0, 140));
  check('D1d o endereço exibido é SEM www', txt.includes('desafios.chancenavaga.com.br/participante/') && !txt.includes('www.desafios'), txt.slice(0, 200));
  await page.close();
}
{
  const UA_WA = 'Mozilla/5.0 (Linux; Android 13; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0 Mobile Safari/537.36 WhatsApp/2.24.0.0';
  const { page } = await paginaCrua(UA_WA);
  const txt = await page.$eval('#aviso-app', (e) => e.textContent);
  check('D2 UA do WhatsApp → aviso visível nomeando o WhatsApp', (await visivel(page, '#aviso-app')) && txt.includes('do WhatsApp'), txt.slice(0, 120));
  await page.close();
}
{
  const { page } = await paginaCrua();
  check('D3 navegador comum → aviso escondido', !(await visivel(page, '#aviso-app')));
  const bloco = await page.$eval('#bloco-como-funciona', (e) => e.textContent);
  check('D4a colchete "[ Como funciona a sua entrada ]": a validação dura 24 horas', bloco.includes('24 horas'), bloco.slice(0, 120));
  check('D4b ...sair e voltar NÃO pede código novo, até tocar em Sair', bloco.includes('sem código novo') && bloco.includes('Sair'), bloco.slice(0, 200));
  check('D4c ...o navegador de dentro dos aplicativos pode fechar a página sozinho', bloco.includes('aplicativos') && bloco.includes('fechar a página sozinho'), bloco.slice(0, 200));
  check('D4d ...o caminho bom é o link direto no navegador do celular ou no computador', bloco.includes('navegador do celular') && bloco.includes('computador'), bloco.slice(0, 200));
  await page.close();
}

/* ============ ADENDO 2 (09:20) — ATUALIZAÇÃO AUTOMÁTICA + F5 ========= */
// (25 dez 2026, Etapa "9 a mais": CEL_U era 11944440302 — formato
// que a PREVENÇÃO nova barra de propósito (fixo com 9 a mais).
// Trocado por 11964440302, celular inequívoco; o cenário não muda.)
const CEL_U = '11964440302';
const CV_U = [
  'Uli Amostra Teste', 'E-mail: uli.teste@exemplo.com',
  'WhatsApp: (11) 96444-0302', 'Nascimento: 10/05/1995',
  'CEP: 01311-200', 'São Paulo - SP', 'Experiência com estoque.',
];
const codU = await criarParticipante('cv-uli.pdf', pdfFake(CV_U), CEL_U, 'Uli Amostra Teste');
{
  const { page, errors } = await paginaCrua();
  await validarEConsultar(page, CEL_U, codU);
  check('U1a sessão ativa na tela do resultado', true);
  const ms = await page.evaluate(() => window.__atualizacaoMs);
  check('U1b o relógio da atualização automática está armado em ~10 minutos', ms === 600000, String(ms));
  const antes = await page.$eval('#lista-visualizacoes', (e) => e.textContent);
  check('U1c antes da empresa olhar: lista diz que ninguém viu ainda', antes.includes('nenhuma empresa'), antes.slice(0, 100));
  // Uma empresa parceira abre a ficha no Painel (a vista é registrada
  // na hora — Etapa 16):
  const USERS_U = [{ id: 'renata', label: 'Renata Teste', role: 'recruiter', senha: 'Teste!Renata#2026' }];
  await painel('seedUsers', { users: USERS_U.map((u) => ({ id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha) })) }, process.env.PANEL_API_KEY);
  const login = await painel('login', { username: 'renata', password: USERS_U[0].senha });
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const rr = s % 11; return rr < 2 ? 0 : 11 - rr; };
  const base12 = '112223330001';
  const cnpjU = base12 + String(dig(base12)) + String(dig(base12 + dig(base12)));
  await painel('saveIdentification', { token: login.data.token, nome: 'Renata Teste', cargo: 'Recrutadora', nomeFantasia: 'Empresa Vista Teste', cnpj: cnpjU, centroCusto: 'Matriz', emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });
  const vista = await painel('lookupParticipant', { token: login.data.token, codigo: codU });
  check('U2a preparação: a recrutadora abriu a ficha (vista registrada)', vista.status === 200, `status=${vista.status}`);
  const smsAntes = smsVezes.get(CEL_U) || 0;
  // O botão "Atualizar agora" chama a MESMA função do relógio de 10 min:
  await page.click('#btn-atualizar');
  const trouxe = await page.waitForFunction(() => document.getElementById('lista-visualizacoes').textContent.includes('RENATA'), { timeout: 20000, polling: 200 }).then(() => true).catch(() => false);
  check('U2b atualizar trouxe o DADO NOVO (quem viu) sem recarregar a página', trouxe);
  const semEmpresa = await page.$eval('#lista-visualizacoes', (e) => e.textContent);
  check('U2b2 ETAPA 98: o cartão de quem viu NÃO mostra o nome da empresa', !semEmpresa.includes('Empresa Vista Teste') && semEmpresa.includes('CNV · Chance na Vaga'), semEmpresa.slice(0, 160));
  check('U2c a atualização NÃO gastou SMS nenhum', (smsVezes.get(CEL_U) || 0) === smsAntes, String(smsVezes.get(CEL_U)));
  check('U2d o carimbo "Atualizado às" apareceu', (await page.$eval('#atualizado-as', (e) => e.textContent)).includes('Atualizado às'));
  // F5 NÃO derruba o acesso:
  await page.reload({ waitUntil: 'load' });
  const voltou = await page.waitForFunction(() => !document.getElementById('passo-3').classList.contains('escondido'), { timeout: 20000, polling: 200 }).then(() => true).catch(() => false);
  const estado = await page.evaluate(() => ({
    passo1: document.getElementById('passo-1').classList.contains('escondido'),
    lsToken: localStorage.getItem('part_token') || '',
  }));
  check('U3a F5/recarregar: a sessão foi restaurada do aparelho (direto no Passo 3)', voltou && estado.passo1 && estado.lsToken.length >= 32, JSON.stringify(estado));
  check('U3b o F5 também NÃO gastou SMS', (smsVezes.get(CEL_U) || 0) === smsAntes, String(smsVezes.get(CEL_U)));
  check('U3c zero erros de JS (atualização + F5)', errors.length === 0, errors.join(' | '));
  await page.close();
}

await browser.close();
server.close();
console.log(`\n===== teste-varredura-antes-do-codigo: ${pass} PASS · ${fail} FAIL =====`);
process.exit(fail ? 1 : 0);
