// Teste da ETAPA 101 — QUEM VIU SEM EMPRESA NA EXIBIÇÃO (30 dez 2026,
// ordem do Augusto ao ver a foto da própria tela às 18:51: a linha do
// "Quem viu" do painel saía "👁 Luis · L A BRASIL · 30/12/2026, 18:49"
// e ele foi taxativo: "não é para aparecer L A BRASIL").
// REGRA: na EXIBIÇÃO da linha de consulta (o bloco "👁️ Quem viu este
// cartão" do painel — participante e importado usam a mesma função —
// e a etiqueta "Já consultado por"), aparece SÓ a PESSOA (primeiro
// nome) e a data/hora. O REGISTRO interno segue gravado COM a empresa
// (controle/extrato intactos — reforço dele das 18:12). E a
// re-auditoria do candidato (Etapa 98) se repete inteira: payload e
// tela da Área sem nenhum nome de empresa, inclusive com registros
// cujos snapshots internos carregam a empresa.
// O que este teste prova:
// (fonte) quemViuHtml e a etiqueta de consulta não citam nomeFantasia;
// (painel/API) o cross interno continua com a empresa de quem viu;
// (painel/tela) abrindo o cartão pela página, o bloco "Quem viu"
//     mostra "👁️ Nome · data" e NENHUM nome de empresa; a etiqueta
//     "Já consultado por" idem; a grafia de quem viu sai "Luis";
// (candidato/API+tela) consultar sem empresa em campo nem em valor,
//     e a Área renderiza o quem-viu sem empresa;
// (limpeza) o participante de teste é excluído no fim (404).
// TUDO fictício. Rode: node test/teste-quem-viu-sem-empresa-exibicao.mjs
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = 'chave-local-de-teste-etapa101';

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');

const aqui = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(aqui, '..');
const CAPTURAS = path.join(RAIZ, '..', 'etapa101-quem-viu-sem-empresa', 'capturas');
fs.mkdirSync(CAPTURAS, { recursive: true });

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
const cvDe = (nome, cel) => [
  nome,
  'E-mail: amostra@exemplo.com',
  'WhatsApp: (' + cel.slice(0, 2) + ') ' + cel.slice(2, 7) + '-' + cel.slice(7),
  'Nascimento: 10/05/1995',
  'CEP: 01311-200',
  'São Paulo - SP',
  'Experiência com logística e estoque.',
];
function cnpjTeste(base12) {
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return base12 + String(dig(base12)) + String(dig(base12 + dig(base12)));
}

// ---------- servidor: APIs + páginas do pacote (o caminho real) ----------
const enviados = new Map();
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    if (req.url.startsWith('/fake-send')) {
      try { const b = JSON.parse(raw || '{}'); enviados.set(String(b.celular), String(b.codigo)); } catch {}
      res.statusCode = 200; res.setHeader('Content-Type', 'application/json');
      return res.end('{"ok":true}');
    }
    if (req.url.startsWith('/api/participante') || req.url.startsWith('/api/panel')) {
      try { req.body = raw ? JSON.parse(raw) : {}; } catch { req.body = {}; }
      return req.url.startsWith('/api/participante') ? participante(req, res) : panel(req, res);
    }
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const arq = path.join(RAIZ, p);
    if (!arq.startsWith(RAIZ) || !fs.existsSync(arq) || fs.statSync(arq).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(arq)] || 'application/octet-stream' });
    fs.createReadStream(arq).pipe(res);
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
const b64 = (buf) => buf.toString('base64');
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}

// ---------- fonte: a exibição nova está lá e a velha sumiu ----------
{
  const html = fs.readFileSync(path.join(RAIZ, 'painel', 'index.html'), 'utf8');
  const fn = html.slice(html.indexOf('function quemViuHtml'), html.indexOf('function quemViuHtml') + 1600);
  check('FONTE1 quemViuHtml NÃO cita nomeFantasia (linha sem empresa)', !fn.includes('nomeFantasia'), fn.slice(0, 200));
  // ETAPA 102: a linha ganhou o VISUALIZADO (e o selo ANP) — o
  // formato conferido aqui é o novo; a REGRA da 101 (sem empresa)
  // segue intacta nas demais asserções desta bateria.
  check('FONTE2 quemViuHtml mostra 👁️ VISUALIZADO + nome forte + data (formato 101+102)', fn.includes('👁️ VISUALIZADO · <strong>') && fn.includes('toLocaleString'), fn.slice(0, 200));
  check('FONTE3 etiqueta "Já consultado por" sem nomeFantasia', !/Já consultado por[^;]*nomeFantasia/.test(html));
  check('FONTE4 versão do painel = 94.6', JSON.parse(fs.readFileSync(path.join(RAIZ, 'painel', 'versao.json'), 'utf8')).versao === '94.6');
  const apiP = fs.readFileSync(path.join(RAIZ, 'api', 'panel.js'), 'utf8');
  check('FONTE5 API do painel SEGUE gravando nomeFantasia nas consultas (interno intacto)', /nomeFantasia: user\.ident\.nomeFantasia/.test(apiP));
  const apiC = fs.readFileSync(path.join(RAIZ, 'api', 'participante.js'), 'utf8');
  check('FONTE6 API do candidato não monta nomeFantasia em visualizações/recados', !/nomeFantasia: c\./.test(apiC) && !/nomeFantasia: r\.registradoPor/.test(apiC));
}

// ---------- preparação: usuários (a empresa do Augusto é a do caso real) ----------
const USERS = [
  { id: 'augusto', label: 'Augusto (admin)', role: 'admin', senha: 'Teste!Augusto#2026' },
  { id: 'danilo', label: 'Danilo', role: 'recruiter', senha: 'Teste!Danilo#2026' },
];
await painel('seedUsers', { users: USERS.map((u) => ({ id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha) })) }, process.env.PANEL_API_KEY);
async function loginTok(id) {
  const u = USERS.find((x) => x.id === id);
  const r = await painel('login', { username: id, password: u.senha });
  if (r.status !== 200) throw new Error(`login ${id}: ${r.status}`);
  return r.data.token;
}
const tokAugusto = await loginTok('augusto');
await painel('saveIdentification', { token: tokAugusto, nome: 'Luis Augusto', cargo: 'Admin', nomeFantasia: 'L A BRASIL', cnpj: cnpjTeste('684951840001'), centroCusto: 'Matriz', emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });
const tokDanilo = await loginTok('danilo');
await painel('saveIdentification', { token: tokDanilo, nome: 'Danilo Teste', cargo: 'Recrutador', nomeFantasia: 'Empresa Secreta Teste', cnpj: cnpjTeste('112223330001'), centroCusto: 'Matriz', emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });

// ---------- envio real (Tela Limpa, Banco) ----------
async function enviar(nomeArquivo, buf, celular, nome, destinos, extra = {}) {
  const st = await area('estagiarCurriculo', { nomeArquivo, arquivoBase64: b64(buf) });
  if (st.status !== 200) throw new Error(`estagiar ${nome}: ${st.status} ${JSON.stringify(st.data)}`);
  return area('concluirEnvio', { stagedToken: st.data.stagedToken, celular, nome, destinos, ...extra });
}
const CEL = '11970003333';
let r = await enviar('cv-teste.pdf', pdfFake(cvDe('Amostra Exibicao Teste', CEL)), CEL, 'Amostra Exibicao Teste', { banco: { area: 'Logística e Estoque' } });
const cod = String(r.data.codigo || '');
check('PREP envio conclui e nasce o código', r.status === 200 && /^\d{8}$/.test(cod), JSON.stringify(r.data).slice(0, 200));

// ---------- as vistas pelo caminho do painel (Danilo, depois o Augusto) ----------
r = await painel('lookupParticipant', { token: tokDanilo, codigo: cod });
check('PREP Danilo abriu o cartão (vista registrada)', r.status === 200, `status=${r.status}`);
await esperar(30);
r = await painel('lookupParticipant', { token: tokAugusto, codigo: cod });
check('PREP Augusto abriu o cartão (vista registrada)', r.status === 200, `status=${r.status}`);
check('(interno1) PAINEL/API: cross.consultations SEGUE com a empresa de quem viu (registro intacto)',
  Boolean(r.data.cross) && (r.data.cross.consultations || []).some((c) => c.nomeFantasia === 'Empresa Secreta Teste') && (r.data.cross.consultations || []).some((c) => c.nomeFantasia === 'L A BRASIL'),
  JSON.stringify((r.data.cross || {}).consultations));
check('(interno2) a consulta do Augusto nasce e sai com a grafia "Luis"',
  (r.data.cross.consultations || []).filter((c) => c.meu).every((c) => c.nome === 'Luis') && (r.data.cross.consultations || []).some((c) => c.meu),
  JSON.stringify((r.data.cross || {}).consultations));
r = await painel('addCandidateNote', { token: tokDanilo, codigo: cod, texto: 'Seu currículo está em análise pela equipe.' });
check('PREP Danilo escreveu um recado ao candidato', r.status === 200, `status=${r.status}`);

// ---------- candidato: re-auditoria do payload (Etapa 98, de novo) ----------
async function sessao(celular) {
  const r1 = await area('solicitarConfirmacao', { celular });
  if (r1.status !== 200) throw new Error(`solicitarConfirmacao ${celular}: ${r1.status}`);
  const r2 = await area('confirmarCodigo', { celular, codigo: enviados.get(celular) });
  if (r2.status !== 200 || !r2.data.token) throw new Error(`confirmarCodigo ${celular}: ${r2.status}`);
  return r2.data.token;
}
const tokCand = await sessao(CEL);
r = await area('consultar', { token: tokCand, codigo: cod });
check('PREP consultar do candidato responde 200', r.status === 200, `status=${r.status}`);
const payload = JSON.stringify(r.data);
check('(cand1) payload do consultar: NENHUM nome de empresa (nem L A BRASIL, nem a do Danilo)', !payload.includes('L A BRASIL') && !payload.includes('Empresa Secreta Teste'), payload.slice(0, 300));
check('(cand2) payload do consultar: NENHUM campo nomeFantasia/empresaNome', !payload.includes('nomeFantasia') && !payload.includes('empresaNome'));
const vis = r.data.visualizacoes || [];
check('(cand3) visualizações expõem SÓ nome + quando + entrouEmAnalise', vis.length === 2 && vis.every((v) => Object.keys(v).sort().join(',') === 'entrouEmAnalise,nome,quando'), JSON.stringify(vis));
check('(cand4) 1º nomes de quem viu: Danilo e Luis (grafia certa)', vis.some((v) => v.nome === 'Danilo') && vis.some((v) => v.nome === 'Luis'), JSON.stringify(vis));

// ---------- painel pela PÁGINA (caminho real): o bloco Quem viu ----------
const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 900 });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(`${base}/painel/`, { waitUntil: 'load', timeout: 60000 });
await page.waitForSelector('#usuario', { timeout: 30000 });
await page.type('#usuario', 'danilo');
await page.type('#senha', 'Teste!Danilo#2026');
await page.click('#btn-entrar');
try {
  await page.waitForFunction(() => { const el = document.getElementById('tela-painel'); return el && !el.classList.contains('escondido'); }, { timeout: 30000, polling: 250 });
} catch (e) {
  const estado = await page.evaluate(() => ({
    telaPainel: document.getElementById('tela-painel') ? document.getElementById('tela-painel').className : 'sem-el',
    telaLogin: document.getElementById('tela-login') ? document.getElementById('tela-login').className : 'sem-el',
    erro: (document.getElementById('login-erro') || {}).textContent || '',
    msg: (document.getElementById('login-msg') || {}).textContent || '',
  })).catch(() => ({}));
  console.log('DEBUG login pagina:', JSON.stringify(estado), 'errosJS:', errors.join(' | ').slice(0, 300));
  throw e;
}
await page.evaluate((c) => { window.consultarCodigo(c); }, cod);
await page.waitForFunction(() => { const r = document.getElementById('resultado'); return r && r.querySelector('.participante'); }, { timeout: 30000, polling: 250 });
await esperar(600);
const blocoQuemViu = await page.$$eval('#resultado .grupo-obs', (els) => {
  const alvo = els.find((e) => e.textContent.includes('Quem viu este cartão'));
  return alvo ? alvo.textContent.replace(/\s+/g, ' ').trim() : '';
});
check('(painel1) bloco "Quem viu" renderizado na página', blocoQuemViu.length > 0, blocoQuemViu.slice(0, 160));
check('(painel2) linha do quem-viu: "👁️ VISUALIZADO · Luis · data" — pessoa e data, formato 101+102', /👁️ VISUALIZADO · Luis · \d{2}\/\d{2}\/\d{4}/.test(blocoQuemViu), blocoQuemViu.slice(0, 240));
check('(painel3) linha do quem-viu: "👁️ VISUALIZADO · Danilo · data" idem', /👁️ VISUALIZADO · Danilo · \d{2}\/\d{2}\/\d{4}/.test(blocoQuemViu), blocoQuemViu.slice(0, 240));
check('(painel4) bloco "Quem viu": NENHUM nome de empresa (nem L A BRASIL, nem a do Danilo)', !blocoQuemViu.includes('L A BRASIL') && !blocoQuemViu.includes('Empresa Secreta Teste'), blocoQuemViu.slice(0, 240));
const textoCartao = await page.$eval('#resultado', (e) => e.textContent.replace(/\s+/g, ' '));
check('(painel5) etiqueta "Já consultado por Luis" SEM empresa ao lado', textoCartao.includes('Já consultado por Luis') && !/Já consultado por Luis\s*·\s*L A BRASIL/.test(textoCartao), textoCartao.slice(0, 300));
await page.$$eval('#resultado .grupo-obs', (els) => { const alvo = els.find((e) => e.textContent.includes('Quem viu este cartão')); if (alvo) alvo.scrollIntoView({ block: 'center' }); });
await esperar(400);
await page.screenshot({ path: path.join(CAPTURAS, 'local-painel-quem-viu-sem-empresa.png') });
check('(painel6) página do painel sem erros de JS', errors.length === 0, errors.join(' | '));
await browser.close();

// ---------- candidato pela PÁGINA (caminho real, 390px): a Área ----------
{
  const browser2 = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] });
  const page2 = await browser2.newPage();
  await page2.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  const errors2 = [];
  page2.on('pageerror', (e) => errors2.push(String(e)));
  await page2.goto(`${base}/participante/`, { waitUntil: 'load', timeout: 60000 });
  await page2.type('#celular', CEL);
  await page2.type('#codigo-entrada', cod);
  await page2.click('#btn-conferir-antes');
  await page2.waitForFunction(() => { const l = document.getElementById('linha-enviar-codigo'); return l && !l.classList.contains('escondido'); }, { timeout: 20000, polling: 150 });
  await page2.click('#btn-enviar-codigo');
  await page2.waitForFunction(() => !document.getElementById('passo-2').classList.contains('escondido'), { timeout: 20000, polling: 150 });
  let codigoSms = '';
  for (let i = 0; i < 40 && !codigoSms; i++) { codigoSms = enviados.get(CEL) || ''; if (!codigoSms) await esperar(250); }
  await page2.type('#codigo-confirmacao', codigoSms);
  await page2.click('#btn-confirmar');
  await page2.waitForFunction(() => !document.getElementById('passo-3').classList.contains('escondido'), { timeout: 20000, polling: 150 });
  await page2.click('#btn-consultar');
  await page2.waitForFunction(() => !document.getElementById('tela-resultado').classList.contains('escondido'), { timeout: 20000, polling: 150 });
  // >= 2: além das 2 vistas por API, a abertura do cartão pela
  // PÁGINA do painel (seção anterior) registrou mais uma do Danilo.
  await page2.waitForFunction(() => document.querySelectorAll('#lista-visualizacoes .qv-cartao').length >= 2, { timeout: 20000, polling: 150 });
  const textoVistas = await page2.$eval('#lista-visualizacoes', (e) => e.textContent);
  check('(cand5) Área na tela: quem-viu com Danilo e Luis, NENHUM nome de empresa', textoVistas.includes('DANILO') && textoVistas.includes('LUIS') && !textoVistas.includes('L A BRASIL') && !textoVistas.includes('Empresa Secreta Teste'), textoVistas.slice(0, 240));
  const textoRecados = await page2.$eval('#lista-recados', (e) => e.textContent);
  check('(cand6) Área na tela: recado assinado só com 1º nome + CNV, SEM empresa', textoRecados.includes('Danilo') && !textoRecados.includes('Empresa Secreta Teste'), textoRecados.slice(0, 200));
  check('(cand7) Área sem erros de JS no caminho real inteiro', errors2.length === 0, errors2.join(' | '));
  await page2.$eval('#lista-visualizacoes', (e) => e.scrollIntoView({ block: 'center' }));
  await esperar(400);
  await page2.screenshot({ path: path.join(CAPTURAS, 'local-candidato-quem-viu-390.png') });
  await browser2.close();
}

// ---------- limpeza: o participante de teste é excluído ----------
r = await area('excluirMeusDados', { token: tokCand, codigo: cod, confirmar: true });
check('LIMPEZA1 candidato de teste se excluiu pela Área', r.status === 200 && r.data.excluido === true, `status=${r.status}`);
r = await painel('lookupParticipant', { token: tokDanilo, codigo: cod });
check('LIMPEZA2 painel reconsulta → 404 (excluído de verdade)', r.status === 404, `status=${r.status}`);

server.close();
console.log(`\n===== teste-quem-viu-sem-empresa-exibicao: ${pass} PASS · ${fail} FAIL =====`);
process.exit(fail ? 1 : 0);
