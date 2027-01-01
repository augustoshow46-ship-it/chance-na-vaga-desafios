// Teste da ETAPA 107 — AJUSTE FINAL DA JORNADA DO CANDIDATO
// (Augusto, 31 dez 2026, 20:29). O que esta bateria prova:
//   HOME (desafios/index.html): os dois botões principais COLADOS
//   num bloco só — 🟢 ENVIAR MEU CURRÍCULO (#087D49, selo "100%
//   gratuito") e logo abaixo 🔵 ACOMPANHAR MINHAS CANDIDATURAS
//   (#12376B, selo "Acesso pelo WhatsApp ou SMS") — sem nada
//   entre eles; a explicação do envio independente virou
//   COLCHETE recolhível; os 8 cartões seguem abaixo.
//   PROFISSÕES: o mesmo par colado no bloco .ni-envio, a
//   .ni-nota virou fold recolhível e o INSTALAR fica ABAIXO do
//   par; os 8 cartões do painel v2 intactos.
//   PARTICIPANTE — PÓS-ENVIO: cabeçalho "✅ PARABÉNS! SEU
//   CURRÍCULO FOI RECEBIDO." + a frase oficial + botão
//   ACOMPANHAR MINHA CANDIDATURA (#12376B) com pulso TEMPORÁRIO
//   (5 voltas); o bloco do Código Único + Copiar + Avisar pelo
//   WhatsApp CONTINUA (Etapa 80).
//   PARTICIPANTE — ACOMPANHAR: a validação aparece DIRETO
//   (Passo 1 no topo, sem botão "Começar"); o celular do último
//   envio neste aparelho vem PRÉ-PREENCHIDO; botão WhatsApp no
//   verde #168549; validando com o Código Único já digitado, a
//   consulta abre SOZINHA (sem o toque em "Ver meu andamento");
//   sem o código, o Passo 3 manual continua como sempre.
//   JORNADA REAL COMPLETA no navegador: enviar → PARABÉNS →
//   Acompanhar → número já preenchido → código → consulta
//   direta → e o reenvio do mesmo celular NÃO duplica (mesmo
//   Código Único). API real + KV em memória + provedor falso.
//   TUDO fictício. Rode: node test/teste-jornada-candidato-107.mjs
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = process.env.PANEL_API_KEY || 'chave-teste-107';

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');

const RAIZ = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const conta = (s, t) => s.split(t).length - 1;

/* ================= FONTE — HOME ================= */
const home = fs.readFileSync(path.join(RAIZ, 'desafios/index.html'), 'utf8');
{
  const iEnvio = home.indexOf('class="btn-envio"');
  const iAcomp = home.indexOf('class="btn-acompanhar"');
  const iCartao = home.indexOf('data-cartao="candidaturas"');
  check('H1 home: par colado na ordem envio → acompanhar → cartões',
    iEnvio > 0 && iAcomp > iEnvio && iCartao > iAcomp, `${iEnvio}/${iAcomp}/${iCartao}`);
  check('H2 home: acompanhar aponta pra Área (?ir=acompanhar)',
    home.includes('class="btn-acompanhar" href="/participante/?ir=acompanhar"'));
  check('H3 home: selos oficiais (100% GRATUITO no verde; WhatsApp ou SMS no azul)',
    home.includes('ENVIE SEU CURRÍCULO — 100% GRATUITO') && home.includes('ACOMPANHAR MINHAS CANDIDATURAS') && home.includes('Acesso pelo WhatsApp ou SMS'));
  check('H4 home: cores da especificação (envio #087D49, acompanhar #12376B)',
    /\.btn-envio \{[^}]*background: #087D49/.test(home) && /\.btn-acompanhar \{[^}]*background: #12376B/.test(home));
  check('H5 home: a linha solta de explicação SAIU (linha-independe fora)',
    !home.includes('linha-independe'));
  check('H6 home: a explicação virou colchete recolhível (abre-independe + bloco-independe)',
    home.includes('id="abre-independe"') && home.includes('id="bloco-independe"') && home.includes('não depende'));
  check('H7 home: versão do candidato = 1.24', home.includes("var VERSAO_CANDIDATO = '1.24';"));
}

/* ================= FONTE — PROFISSÕES ================= */
const prof = fs.readFileSync(path.join(RAIZ, 'desafios/profissoes.html'), 'utf8');
{
  const iEnvio = prof.indexOf('class="ni-btn-envio"');
  const iAcomp = prof.indexOf('class="ni-btn-acompanhar"');
  const iInst = prof.indexOf('id="btnInstalarApp"');
  check('P1 profissões: ordem envio → acompanhar → INSTALAR abaixo',
    iEnvio > 0 && iAcomp > iEnvio && iInst > iAcomp, `${iEnvio}/${iAcomp}/${iInst}`);
  check('P2 profissões: acompanhar aponta pra Área (?ir=acompanhar)',
    prof.includes('class="ni-btn-acompanhar" href="/participante/?ir=acompanhar"'));
  check('P3 profissões: cores da especificação (#087D49 / #12376B)',
    prof.includes('.ni-btn-envio{ flex-direction:column; gap:3px; background:#087D49') && prof.includes('.ni-btn-acompanhar{') && prof.includes('background:#12376B'));
  check('P4 profissões: a nota solta SAIU (.ni-nota fora do HTML e do CSS)',
    !prof.includes('class="ni-nota"') && !prof.includes('.ni-nota{'));
  check('P5 profissões: a nota virou fold recolhível ligado (btnFoldIndepende)',
    prof.includes('id="btnFoldIndepende"') && prof.includes('id="foldIndepende"') && prof.includes('wireFold("btnFoldIndepende", "foldIndepende"'));
  check('P6 profissões: painel v2 segue com 8 cartões', conta(prof, '<button type="button" class="v2-cartao') === 8);
  check('P7 profissões: versão do candidato = 1.24', prof.includes("var VERSAO_CANDIDATO = '1.24';"));
}

/* ================= FONTE — PARTICIPANTE ================= */
const part = fs.readFileSync(path.join(RAIZ, 'participante/index.html'), 'utf8');
{
  check('A1 pós-envio: cabeçalho PARABÉNS no HTML e no JS da conclusão',
    part.includes('<h2 id="enviado-titulo">✅ PARABÉNS! SEU CURRÍCULO FOI RECEBIDO.</h2>') &&
    part.includes("$('enviado-titulo').textContent = '✅ PARABÉNS! SEU CURRÍCULO FOI RECEBIDO.';"));
  check('A2 pós-envio: a frase oficial do Augusto',
    part.includes('Agora você pode acompanhar suas candidaturas, consultar visualizações e verificar convites para entrevistas.'));
  check('A3 pós-envio: botão ACOMPANHAR MINHA CANDIDATURA em #12376B',
    part.includes('id="btn-acompanhar-enviado"') && part.includes('style="background:#12376B"') && part.includes('🔵 ACOMPANHAR MINHA CANDIDATURA'));
  check('A4 pós-envio: pulso TEMPORÁRIO (animação com 5 voltas, não infinita)',
    part.includes('#btn-acompanhar-enviado{animation:acompanharPulso107 1.2s ease-in-out 5}') && !part.includes('acompanharPulso107 1.2s ease-in-out infinite'));
  check('A5 pós-envio: bloco do Código Único + Copiar + Avisar CONTINUA (Etapa 80)',
    part.includes('id="enviado-codigo"') && part.includes('id="btn-copiar-codigo"') && part.includes('id="btn-whats-enviado"'));
  check('A6 validação: botão WhatsApp no verde #168549 (Passo 1 e pós-envio)',
    part.includes('#btn-enviar-codigo{background:#168549}') && part.includes('#btn-conf-whats{background:#168549!important}'));
  check('A7 acompanhar: o botão "Começar" SAIU (HTML e fiação)',
    !part.includes('id="btn-comecar"') && !part.includes("$('btn-comecar').addEventListener"));
  check('A8 acompanhar: Passo 1 ANTES da caixa dos dois códigos na fonte',
    part.indexOf('id="passo-1"') > 0 && part.indexOf('id="passo-1"') < part.indexOf('id="dois-codigos"'));
  check('A9 acompanhar: consulta automática pós-validação ligada (consultarAgora)',
    part.includes('async function consultarAgora()') && part.includes('await consultarAgora();') && part.includes("$('btn-consultar').addEventListener('click', consultarAgora);"));
  check('A10 acompanhar: pré-preenchimento do celular do último envio (anm_ultimo_celular)',
    part.includes('function guardarCelularRecente()') && part.includes('function preencherCelularRecente()') && part.includes("ssSet('anm_ultimo_celular', dig)") && part.includes("ssGet('anm_ultimo_celular')"));
  check('A11 fonte: "Confirmar mais tarde" continua no pós-envio (Etapa 104/105)',
    part.includes('id="btn-conf-depois"') && part.includes('Confirmar mais tarde'));
  check('A12 fonte: versão do candidato = 1.24 (página + json)',
    part.includes("var VERSAO_CANDIDATO = '1.24';") && JSON.parse(fs.readFileSync(path.join(RAIZ, 'versao-candidato.json'), 'utf8')).versao === '1.24');
  const painelHtml = fs.readFileSync(path.join(RAIZ, 'painel/index.html'), 'utf8');
  check('A13 painel INTOCADO: VERSAO_PAINEL = 94.9', painelHtml.includes("var VERSAO_PAINEL = '94.9'"));
}

/* ================= SERVIDOR (API real + estático) ================= */
const enviados = new Map(); // celular -> codigo de validação
const server = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    try { req.body = raw ? JSON.parse(raw) : {}; } catch { req.body = {}; }
    if (req.url.startsWith('/fake-send')) {
      enviados.set(String(req.body.celular), String(req.body.codigo));
      res.statusCode = 200; res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify({ ok: true, messageId: 'fake-107', statusGrupoId: 1, statusGrupoNome: 'PENDING', statusNome: 'PENDING_ACCEPTED' }));
    }
    if (req.url.startsWith('/api/participante')) return participante(req, res);
    if (req.url.startsWith('/api/panel')) return panel(req, res);
    if (req.method === 'GET') {
      let rel = decodeURIComponent(req.url.split('?')[0]);
      if (rel === '/' || rel === '/desafios/' || rel === '/desafios') rel = '/desafios/index.html';
      if (rel === '/participante' || rel === '/participante/') rel = '/participante/index.html';
      const arq = path.join(RAIZ, rel);
      if (arq.startsWith(RAIZ) && fs.existsSync(arq) && fs.statSync(arq).isFile()) {
        const ext = path.extname(arq);
        res.statusCode = 200;
        res.setHeader('Content-Type', ext === '.json' ? 'application/json' : 'text/html; charset=utf-8');
        return res.end(fs.readFileSync(arq));
      }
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

/* ---------- fixture de currículo (PDF mínimo) ---------- */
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
const CEL = '11987654321';
const CV = [
  'Juliana Amostra Teste',
  'E-mail: juliana.teste@exemplo.com',
  'WhatsApp: (11) 98765-4321',
  'Nascimento: 10/05/1995',
  'CEP: 01311-200',
  'São Paulo - SP',
  'Experiência com vendas e atendimento ao cliente.',
  'Profissão: Vendedora',
];
const dirTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jornada107-'));
const arqCv = path.join(dirTmp, 'cv.pdf'); fs.writeFileSync(arqCv, pdfFake(CV));

/* ================= NAVEGADOR ================= */
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'], protocolTimeout: 240000 });
async function novaPagina(url, largura = 390) {
  const page = await browser.newPage();
  await page.setViewport({ width: largura, height: 900 });
  const errors = [];
  page.on('pageerror', (e) => { if (!String(e).includes('Failed to fetch')) errors.push(String(e)); });
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await esperar(700);
  return { page, errors };
}
const semRolagem = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

/* ---------- HOME no navegador ---------- */
{
  const { page, errors } = await novaPagina(`${base}/`);
  const g = await page.evaluate(() => {
    const r = (sel) => { const el = document.querySelector(sel); if (!el) return null; const b = el.getBoundingClientRect(); return { top: b.top + window.scrollY, bottom: b.bottom + window.scrollY }; };
    const envio = r('.btn-envio'), acomp = r('.btn-acompanhar');
    return {
      envio, acomp,
      gap: envio && acomp ? Math.round(acomp.top - envio.bottom) : -1,
      corEnvio: getComputedStyle(document.querySelector('.btn-envio')).backgroundColor,
      corAcomp: getComputedStyle(document.querySelector('.btn-acompanhar')).backgroundColor,
      blocoFechado: document.getElementById('bloco-independe').hidden,
    };
  });
  check('N1 home: acompanhar COLADO no envio (gap pequeno, mesma coluna)',
    g.gap >= 0 && g.gap <= 24, `gap=${g.gap}`);
  check('N2 home: cores computadas #087D49 e #12376B',
    g.corEnvio === 'rgb(8, 125, 73)' && g.corAcomp === 'rgb(18, 55, 107)', `${g.corEnvio} / ${g.corAcomp}`);
  check('N3 home: colchete nasce FECHADO e abre/fecha no toque', g.blocoFechado === true);
  await page.click('#abre-independe');
  const abriu = await page.evaluate(() => !document.getElementById('bloco-independe').hidden);
  await page.click('#abre-independe');
  const fechou = await page.evaluate(() => document.getElementById('bloco-independe').hidden);
  check('N4 home: colchete abriu e fechou', abriu && fechou);
  check('N5 home: sem rolagem horizontal em 390px', await semRolagem(page));
  check('N6 home: zero erros de JS', errors.length === 0, errors.join(' | '));
  await page.close();
}

/* ---------- PROFISSÕES no navegador ---------- */
{
  const { page, errors } = await novaPagina(`${base}/desafios/profissoes.html`);
  const g = await page.evaluate(() => {
    const r = (sel) => { const el = document.querySelector(sel); if (!el) return null; const b = el.getBoundingClientRect(); return { top: b.top + window.scrollY, bottom: b.bottom + window.scrollY }; };
    const envio = r('.ni-btn-envio'), acomp = r('.ni-btn-acompanhar'), inst = r('#btnInstalarApp');
    return {
      gap: envio && acomp ? Math.round(acomp.top - envio.bottom) : -1,
      instalarDepois: !!(acomp && inst && inst.top > acomp.bottom),
      foldFechado: document.getElementById('foldIndepende').classList.contains('hidden'),
      corAcomp: getComputedStyle(document.querySelector('.ni-btn-acompanhar')).backgroundColor,
    };
  });
  check('N7 profissões: acompanhar colado no envio e INSTALAR abaixo do par',
    g.gap >= 0 && g.gap <= 24 && g.instalarDepois, JSON.stringify(g));
  check('N8 profissões: acompanhar em #12376B e fold nasce fechado',
    g.corAcomp === 'rgb(18, 55, 107)' && g.foldFechado, JSON.stringify(g));
  await page.click('#btnFoldIndepende');
  const abriu = await page.evaluate(() => !document.getElementById('foldIndepende').classList.contains('hidden'));
  check('N9 profissões: fold da independência abre no toque', abriu);
  check('N10 profissões: sem rolagem horizontal em 390px', await semRolagem(page));
  check('N11 profissões: zero erros de JS', errors.length === 0, errors.join(' | '));
  await page.close();
}

/* ---------- ACOMPANHAR direto + pré-preenchimento ---------- */
{
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 900 });
  const errors = [];
  page.on('pageerror', (e) => { if (!String(e).includes('Failed to fetch')) errors.push(String(e)); });
  await page.evaluateOnNewDocument(() => { try { localStorage.setItem('anm_ultimo_celular', '11987654321'); } catch (e) {} });
  await page.goto(`${base}/participante/`, { waitUntil: 'load', timeout: 60000 });
  await esperar(700);
  const g = await page.evaluate(() => {
    const vis = (id) => { const el = document.getElementById(id); return !!el && !el.classList.contains('escondido') && el.offsetParent !== null; };
    const y = (id) => document.getElementById(id).getBoundingClientRect().top + window.scrollY;
    return {
      passo1Visivel: vis('passo-1'),
      passo1Acima: y('passo-1') < y('dois-codigos'),
      semComecar: !document.getElementById('btn-comecar'),
      celular: document.getElementById('celular').value.replace(/\D/g, ''),
      whatsHabilitado: !document.getElementById('btn-enviar-codigo').disabled,
      corWhats: getComputedStyle(document.getElementById('btn-enviar-codigo')).backgroundColor,
    };
  });
  check('N12 acompanhar: Passo 1 visível DIRETO, no topo (acima dos dois códigos)',
    g.passo1Visivel && g.passo1Acima, JSON.stringify(g));
  check('N13 acompanhar: sem botão "Começar" na tela', g.semComecar);
  check('N14 acompanhar: celular PRÉ-PREENCHIDO do último envio + WhatsApp habilitado',
    g.celular === CEL && g.whatsHabilitado, JSON.stringify(g));
  check('N15 acompanhar: botão WhatsApp computado em #168549', g.corWhats === 'rgb(22, 133, 73)', g.corWhats);
  check('N16 acompanhar: sem rolagem horizontal em 390px', await semRolagem(page));
  check('N17 acompanhar: zero erros de JS', errors.length === 0, errors.join(' | '));
  await page.close();
}

/* ---------- JORNADA REAL COMPLETA ---------- */
let codigoUnico = '';
{
  const { page, errors } = await novaPagina(`${base}/participante/?ir=enviar`);
  const input = await page.$('#env-arquivo');
  await input.uploadFile(arqCv);
  await page.waitForFunction(() => (document.getElementById('env-cv-resumo') || {}).textContent.includes('Currículo anexado'), { timeout: 20000, polling: 200 });
  await esperar(300);
  // Área é sagrada: se a leitura não sugeriu, a pessoa escolhe na
  // busca (digitar já pré-seleciona a primeira da lista).
  const semArea = await page.evaluate(() => !document.getElementById('env-area').value);
  if (semArea) { await page.type('#env-area-busca', 'Vendas'); await esperar(400); }
  await page.click('label[for="env-dest-banco"]');
  await esperar(250);
  await page.click('#env-btn-concluir');
  await page.waitForFunction(() => {
    const t = document.getElementById('tela-enviado');
    return t && !t.classList.contains('escondido');
  }, { timeout: 20000, polling: 200 });
  const fim = await page.evaluate(() => ({
    titulo: document.getElementById('enviado-titulo').textContent,
    frase: document.getElementById('enviado-texto').textContent,
    codigo: document.getElementById('enviado-codigo').textContent.trim(),
    copiarExiste: !!document.getElementById('btn-copiar-codigo'),
    animNome: getComputedStyle(document.getElementById('btn-acompanhar-enviado')).animationName,
    animVezes: getComputedStyle(document.getElementById('btn-acompanhar-enviado')).animationIterationCount,
    corAcomp: getComputedStyle(document.getElementById('btn-acompanhar-enviado')).backgroundColor,
    guardado: (() => { try { return localStorage.getItem('anm_ultimo_celular'); } catch (e) { return null; } })(),
  }));
  codigoUnico = fim.codigo;
  check('J1 envio concluiu: cabeçalho PARABÉNS + frase oficial na tela',
    fim.titulo.includes('PARABÉNS! SEU CURRÍCULO FOI RECEBIDO.') && fim.frase.includes('consultar visualizações e verificar convites'), JSON.stringify(fim));
  check('J2 pós-envio: Código Único gigante presente + Copiar presente (Etapa 80)',
    /^\d{8}$/.test(fim.codigo) && fim.copiarExiste, fim.codigo);
  check('J3 pós-envio: acompanhar com pulso temporário (nome da animação, 5 voltas, #12376B)',
    fim.animNome === 'acompanharPulso107' && fim.animVezes === '5' && fim.corAcomp === 'rgb(18, 55, 107)', JSON.stringify(fim));
  check('J4 pós-envio: celular do envio guardado no aparelho pra pré-preencher',
    fim.guardado === CEL, String(fim.guardado));

  // Toca em ACOMPANHAR MINHA CANDIDATURA (caminho real)
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'load', timeout: 30000 }).catch(() => {}),
    page.click('#btn-acompanhar-enviado'),
  ]);
  await esperar(800);
  const pre = await page.evaluate(() => ({
    celular: document.getElementById('celular').value.replace(/\D/g, ''),
    whatsHabilitado: !document.getElementById('btn-enviar-codigo').disabled,
  }));
  check('J5 acompanhar pós-envio: número já preenchido, sem redigitar',
    pre.celular === CEL && pre.whatsHabilitado, JSON.stringify(pre));

  // Digita o Código Único no Passo 1 e pede o código pelo WhatsApp
  await page.type('#codigo-entrada', codigoUnico);
  await page.click('#btn-enviar-codigo');
  await page.waitForFunction(() => {
    const p2 = document.getElementById('passo-2');
    return p2 && !p2.classList.contains('escondido');
  }, { timeout: 20000, polling: 200 });
  const codValidacao = enviados.get(CEL);
  check('J6 código de validação saiu pelo provedor (fake) pro número certo',
    /^\d{6}$/.test(codValidacao || ''), String(codValidacao));
  // Digita os 6 dígitos → confirmação automática → consulta DIRETA
  await page.type('#codigo-confirmacao', codValidacao);
  await page.waitForFunction(() => {
    const t = document.getElementById('tela-resultado');
    return t && !t.classList.contains('escondido');
  }, { timeout: 20000, polling: 200 });
  check('J7 validou → consulta abriu SOZINHA (sem tocar em "Ver meu andamento")', true);
  const saud = await page.evaluate(() => document.getElementById('saudacao').textContent);
  check('J8 resultado é da própria pessoa (saudação com o nome do CV)', saud.includes('Juliana'), saud);
  check('J9 jornada real: zero erros de JS', errors.length === 0, errors.join(' | '));
  await page.close();
}

/* ---------- SEM código no Passo 1: o Passo 3 manual continua ---------- */
{
  // segundo participante, criado pela API
  const st = (await area('estagiarCurriculo', { nomeArquivo: 'cv2.pdf', arquivoBase64: pdfFake([
    'Maria Amostra Teste', 'E-mail: maria.teste@exemplo.com', 'WhatsApp: (21) 97654-3210',
    'Nascimento: 22/03/1990', 'CEP: 20040-020', 'Rio de Janeiro - RJ', 'Experiência em recepção e atendimento.',
  ]).toString('base64') })).data;
  const areaMaria = (st.curriculo && st.curriculo.sugestoes && st.curriculo.sugestoes.profissao) || 'Recepção';
  const conc = await area('concluirEnvio', { stagedToken: st.stagedToken, celular: '21976543210', nome: 'Maria Amostra Teste', destinos: { banco: { area: areaMaria } } });
  const codMaria = String(conc.data.codigo || '');
  check('M0 prep: segundo participante criado pela API', conc.status === 200 && /^\d{8}$/.test(codMaria), `status=${conc.status} ${JSON.stringify(conc.data).slice(0, 120)}`);

  // Contexto ISOLADO: sem a sessão de 24h da jornada anterior
  // (com sessão viva a página abre direto no Passo 3 — é outro
  // caminho, já coberto pelas baterias de sessão).
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: 390, height: 900 });
  const errors = [];
  page.on('pageerror', (e) => { if (!String(e).includes('Failed to fetch')) errors.push(String(e)); });
  await page.goto(`${base}/participante/`, { waitUntil: 'load', timeout: 60000 });
  await esperar(700);
  await page.type('#celular', '(21) 97654-3210');
  await esperar(300);
  await page.click('#btn-enviar-codigo');
  await page.waitForFunction(() => {
    const p2 = document.getElementById('passo-2');
    return p2 && !p2.classList.contains('escondido');
  }, { timeout: 20000, polling: 200 });
  const codVal2 = enviados.get('21976543210');
  await page.type('#codigo-confirmacao', codVal2);
  await page.waitForFunction(() => {
    const p3 = document.getElementById('passo-3');
    return p3 && !p3.classList.contains('escondido');
  }, { timeout: 20000, polling: 200 });
  check('M1 sem código no Passo 1: validação cai no Passo 3 manual, como sempre', true);
  await page.type('#codigo', codMaria);
  await page.click('#btn-consultar');
  await page.waitForFunction(() => {
    const t = document.getElementById('tela-resultado');
    return t && !t.classList.contains('escondido');
  }, { timeout: 20000, polling: 200 });
  check('M2 Passo 3 manual: "Ver meu andamento" segue funcionando', true);
  check('M3 caminho manual: zero erros de JS', errors.length === 0, errors.join(' | '));
  await page.close();
  await ctx.close();
}

/* ---------- SEM DUPLICAR pelo novo caminho ---------- */
{
  const st = (await area('estagiarCurriculo', { nomeArquivo: 'cv3.pdf', arquivoBase64: pdfFake(CV).toString('base64') })).data;
  const areaJuliana = (st.curriculo && st.curriculo.sugestoes && st.curriculo.sugestoes.profissao) || 'Vendas';
  const re = await area('concluirEnvio', { stagedToken: st.stagedToken, celular: CEL, nome: 'Juliana Amostra Teste', destinos: { banco: { area: areaJuliana } } });
  check('D1 reenvio do MESMO celular mantém o MESMO Código Único (sem duplicar)',
    re.status === 200 && String(re.data.codigo || '') === codigoUnico, `status=${re.status} cod=${re.data.codigo} vs ${codigoUnico}`);
}

await browser.close();
server.close();
console.log(`\n== teste-jornada-candidato-107: ${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
