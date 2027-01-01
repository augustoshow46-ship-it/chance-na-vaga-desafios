// Teste da ETAPA 102 — VISUALIZADO + ANP TAMBÉM NA LINHA DO PAINEL
// (30 dez 2026, pergunta do Augusto às 19:08, logo depois da Etapa
// 101: "Só vai ver Luis, data e tal? Não vai aparecer a palavra
// VISUALIZADO, mais aquela sigla de letra, nada?").
// REGRA: a linha de consulta do bloco "👁️ Quem viu este cartão" do
// painel (participante e importado — a MESMA função quemViuHtml)
// ganha a linguagem do formato que ele desenhou pro candidato
// (Etapa 98): TODA linha traz "👁️ VISUALIZADO · <1º nome> · <data,
// hora>" e a linha da PRIMEIRA vista (menor ts da lista inteira —
// a que fez o perfil entrar em análise) ganha o selo dourado
// "ANP · ENTROU EM ANÁLISE". Empresa segue FORA da exibição
// (Etapa 101 intacta) e o REGISTRO interno segue gravado COM a
// empresa. A etiqueta "Já consultado por <Nome>" NÃO ganhou o
// VISUALIZADO: ela mora no topo do MESMO cartão do bloco — a
// palavra duplicaria na mesma tela (decisão da Etapa 102,
// verificada aqui).
// O que este teste prova:
// (fonte) quemViuHtml com VISUALIZADO + selo ANP e sem nomeFantasia;
//     a etiqueta sem VISUALIZADO; versão 94.9; a API segue gravando
//     nomeFantasia nas consultas (interno intacto);
// (painel/API) 3 consultas (Danilo 1º, Augusto 2×): o cross interno
//     segue com a empresa de cada um;
// (painel/tela) abrindo o cartão pela página: TODA linha do bloco
//     tem VISUALIZADO; o selo ANP aparece UMA vez só, na linha da
//     1ª vista (a do Danilo, a última da lista); NENHUM nome de
//     empresa no bloco; a etiqueta "Já consultado por Luis" segue
//     sem VISUALIZADO;
// (função) quemViuHtml chamada com a lista no formato do IMPORTADO
//     ({nome, ts}) rende igual; com 12 vistas, o ANP é calculado
//     sobre a lista INTEIRA (a 1ª vista fora das 10 mostradas não
//     marca nenhuma linha visível; dentro das 10, marca a certa);
// (limpeza) o participante de teste é excluído no fim (404).
// TUDO fictício. Rode: node test/teste-visualizado-anp-painel.mjs
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = 'chave-local-de-teste-etapa102';

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');

const aqui = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(aqui, '..');
const CAPTURAS = path.join(RAIZ, '..', 'etapa102-visualizado-anp-painel', 'capturas');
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
  const ini = html.indexOf('function quemViuHtml');
  const fn = html.slice(ini, ini + 2200);
  check('FONTE1 quemViuHtml traz a palavra VISUALIZADO na linha', fn.includes('👁️ VISUALIZADO ·'), fn.slice(0, 200));
  check('FONTE2 quemViuHtml traz o selo ANP · ENTROU EM ANÁLISE', fn.includes('ANP · ENTROU EM ANÁLISE'), fn.slice(0, 200));
  check('FONTE3 quemViuHtml NÃO cita nomeFantasia (101 intacta)', !fn.includes('nomeFantasia'), fn.slice(0, 200));
  const linhaEtiqueta = html.split('\n').find((l) => l.includes('Já consultado por ${esc(c.nome)}')) || '';
  check('FONTE4 etiqueta "Já consultado por" SEM VISUALIZADO (decisão: não duplicar na mesma tela)', linhaEtiqueta.length > 0 && !linhaEtiqueta.includes('VISUALIZADO'), linhaEtiqueta.slice(0, 160));
  check('FONTE5 versão do painel = 94.9 (página e versao.json)', html.includes("var VERSAO_PAINEL = '94.9'") && JSON.parse(fs.readFileSync(path.join(RAIZ, 'painel', 'versao.json'), 'utf8')).versao === '94.9');
  const apiP = fs.readFileSync(path.join(RAIZ, 'api', 'panel.js'), 'utf8');
  check('FONTE6 API do painel SEGUE gravando nomeFantasia nas consultas (interno intacto)', /nomeFantasia: user\.ident\.nomeFantasia/.test(apiP));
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
const CEL = '11970004444';
let r = await enviar('cv-teste.pdf', pdfFake(cvDe('Amostra Visualizado Teste', CEL)), CEL, 'Amostra Visualizado Teste', { banco: { area: 'Logística e Estoque' } });
const cod = String(r.data.codigo || '');
check('PREP envio conclui e nasce o código', r.status === 200 && /^\d{8}$/.test(cod), JSON.stringify(r.data).slice(0, 200));

// ---------- as vistas: Danilo 1º (entra em análise), Augusto 2× ----------
r = await painel('lookupParticipant', { token: tokDanilo, codigo: cod });
check('PREP Danilo abriu o cartão (1ª vista = entrada em análise)', r.status === 200, `status=${r.status}`);
await esperar(60);
r = await painel('lookupParticipant', { token: tokAugusto, codigo: cod });
check('PREP Augusto abriu o cartão (2ª vista)', r.status === 200, `status=${r.status}`);
await esperar(60);
r = await painel('lookupParticipant', { token: tokAugusto, codigo: cod });
check('PREP Augusto abriu de novo (3ª vista)', r.status === 200, `status=${r.status}`);
const consultas = (r.data.cross || {}).consultations || [];
check('(interno1) cross.consultations SEGUE com a empresa de quem viu (registro intacto)',
  consultas.length === 3 && consultas.some((c) => c.nomeFantasia === 'Empresa Secreta Teste') && consultas.some((c) => c.nomeFantasia === 'L A BRASIL'),
  JSON.stringify(consultas));
const tsOrdenados = consultas.map((c) => String(c.ts || '')).slice().sort();
check('(interno2) a consulta de MENOR ts é a do Danilo (a 1ª vista, dona do ANP)',
  consultas.find((c) => String(c.ts || '') === tsOrdenados[0]).nome === 'Danilo',
  JSON.stringify(consultas));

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
    erro: (document.getElementById('login-erro') || {}).textContent || '',
  })).catch(() => ({}));
  console.log('DEBUG login pagina:', JSON.stringify(estado), 'errosJS:', errors.join(' | ').slice(0, 300));
  throw e;
}
await page.evaluate((c) => { window.consultarCodigo(c); }, cod);
await page.waitForFunction(() => { const r = document.getElementById('resultado'); return r && r.querySelector('.participante'); }, { timeout: 30000, polling: 250 });
await esperar(600);
const linhas = await page.$$eval('#resultado .grupo-obs', (els) => {
  const alvo = els.find((e) => e.textContent.includes('Quem viu este cartão'));
  if (!alvo) return null;
  return [...alvo.querySelectorAll('.item')].map((i) => i.textContent.replace(/\s+/g, ' ').trim());
});
check('(painel1) bloco "Quem viu" renderizado com as linhas das vistas', Array.isArray(linhas) && linhas.length >= 4, JSON.stringify(linhas));
check('(painel2) TODA linha tem "👁️ VISUALIZADO · Nome · data"', linhas.every((l) => /👁️ VISUALIZADO · \S+ · \d{2}\/\d{2}\/\d{4}/.test(l)), JSON.stringify(linhas));
const linhasAnp = linhas.filter((l) => l.includes('ANP · ENTROU EM ANÁLISE'));
check('(painel3) selo ANP aparece UMA vez só no bloco', linhasAnp.length === 1, JSON.stringify(linhas));
check('(painel4) o ANP está na linha da 1ª vista (a do Danilo, a ÚLTIMA da lista)', linhasAnp.length === 1 && linhasAnp[0].includes('Danilo') && linhas[linhas.length - 1] === linhasAnp[0], JSON.stringify(linhas));
const blocoTexto = linhas.join(' | ');
check('(painel5) bloco "Quem viu": NENHUM nome de empresa (101 intacta)', !blocoTexto.includes('L A BRASIL') && !blocoTexto.includes('Empresa Secreta Teste'), blocoTexto.slice(0, 300));
const etiqueta = await page.$$eval('#resultado .tag', (els) => {
  const t = els.find((e) => e.textContent.includes('Já consultado por'));
  return t ? t.textContent.replace(/\s+/g, ' ').trim() : '';
});
check('(painel6) etiqueta "Já consultado por Luis" segue SEM VISUALIZADO (sem duplicar)', etiqueta.includes('Já consultado por Luis') && !etiqueta.includes('VISUALIZADO'), etiqueta);
// A MESMA função com a lista no formato do IMPORTADO ({nome, ts}):
// o cartão do importado usa quemViuHtml(m.visualizacoes) — prova de
// render direta da função de produção, nos dois formatos de lista.
const funcImp = await page.evaluate(() => {
  const base = Date.parse('2026-12-30T10:00:00.000Z');
  const iso = (min) => new Date(base + min * 60000).toISOString();
  const htmlImp = quemViuHtml([
    { nome: 'Luis', ts: iso(30) },
    { nome: 'Danilo', ts: iso(0) },
  ]);
  const div = document.createElement('div');
  div.innerHTML = htmlImp;
  const ls = [...div.querySelectorAll('.item')].map((i) => i.textContent.replace(/\s+/g, ' ').trim());
  // 12 vistas: a 1ª (menor ts) fica FORA das 10 mostradas → nenhuma
  // linha visível ganha o ANP (o cálculo é sobre a lista inteira).
  const doze = [];
  for (let i = 0; i < 12; i++) doze.push({ nome: 'Luis', ts: iso(120 - i * 10) });
  const div12 = document.createElement('div');
  div12.innerHTML = quemViuHtml(doze);
  const ls12 = [...div12.querySelectorAll('.item')].map((i) => i.textContent.replace(/\s+/g, ' ').trim());
  return { ls, ls12 };
});
check('(funcao1) formato IMPORTADO: VISUALIZADO nas 2 linhas e ANP só na 1ª vista (Danilo)',
  funcImp.ls.length === 2 && funcImp.ls.every((l) => l.includes('VISUALIZADO')) && funcImp.ls.filter((l) => l.includes('ANP · ENTROU EM ANÁLISE')).length === 1 && funcImp.ls[1].includes('ANP · ENTROU EM ANÁLISE') && funcImp.ls[1].includes('Danilo'),
  JSON.stringify(funcImp.ls));
check('(funcao2) 12 vistas: 10 linhas, TODAS com VISUALIZADO, ANP fora das visíveis (1ª vista é a 12ª)',
  funcImp.ls12.length === 10 && funcImp.ls12.every((l) => l.includes('VISUALIZADO')) && !funcImp.ls12.some((l) => l.includes('ANP')),
  JSON.stringify(funcImp.ls12));
await page.$$eval('#resultado .grupo-obs', (els) => { const alvo = els.find((e) => e.textContent.includes('Quem viu este cartão')); if (alvo) alvo.scrollIntoView({ block: 'center' }); });
await esperar(400);
await page.screenshot({ path: path.join(CAPTURAS, 'local-painel-visualizado-anp.png') });
check('(painel7) página do painel sem erros de JS', errors.length === 0, errors.join(' | '));
await browser.close();

// ---------- limpeza: o participante de teste é excluído ----------
async function sessao(celular) {
  const r1 = await area('solicitarConfirmacao', { celular });
  if (r1.status !== 200) throw new Error(`solicitarConfirmacao ${celular}: ${r1.status}`);
  const r2 = await area('confirmarCodigo', { celular, codigo: enviados.get(celular) });
  if (r2.status !== 200 || !r2.data.token) throw new Error(`confirmarCodigo ${celular}: ${r2.status}`);
  return r2.data.token;
}
const tokCand = await sessao(CEL);
r = await area('excluirMeusDados', { token: tokCand, codigo: cod, confirmar: true });
check('LIMPEZA1 candidato de teste se excluiu pela Área', r.status === 200 && r.data.excluido === true, `status=${r.status}`);
r = await painel('lookupParticipant', { token: tokDanilo, codigo: cod });
check('LIMPEZA2 painel reconsulta → 404 (excluído de verdade)', r.status === 404, `status=${r.status}`);

server.close();
console.log(`\n===== teste-visualizado-anp-painel: ${pass} PASS · ${fail} FAIL =====`);
process.exit(fail ? 1 : 0);
