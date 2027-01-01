// Teste da ETAPA 109 — REESTRUTURAÇÃO DA EXPERIÊNCIA DO
// CANDIDATO (Augusto, 01 jan 2027, 12:43) — FASE DE PRÉVIA.
// A home pública NÃO muda nesta fase: a nova experiência mora em
// /previa-nova-home/ (index + area + vagas + ajuda). Esta bateria
// prova:
//   HOME DA PRÉVIA: SOMENTE os 3 botões grandes (🟢 ENVIAR MEU
//   CURRÍCULO "100% gratuito" · 🔵 MINHAS CANDIDATURAS · 🟠 VAGAS
//   E OPORTUNIDADES) + "🎧 Preciso de ajuda" pequeno + rodapé
//   "🔒 Candidatura gratuita"; paleta nova (#087B43 / #153F82 /
//   #C56B08 / fundo #F5F7FA / texto #142F4C); FORA da home:
//   Desafio, Simulador, Profissões e Salários, Radar, Acompanhar
//   duplicado, Como funciona, faixa de plataformas, Instalar.
//   ÁREA DA PRÉVIA (cópia adaptada de /participante/): paleta
//   nova; destino com TRÊS opções (Vaga anunciada / Banco /
//   AMBAS — AMBAS marca os dois destinos de sempre); acompanhar
//   renomeado MINHAS CANDIDATURAS, sem os textos do Desafio;
//   resumo com dados REAIS do consultar (código visível,
//   validação, currículo, destino, visualizações, contatos,
//   recados); "Confirmar mais tarde" e o verde #168549 da
//   validação preservados; autoatualização FORA da cópia.
//   API: ação NOVA listarVagasPlataforma — vaga ativa e dentro
//   do prazo entra; desativada e com prazo encerrado ficam
//   fora; a resposta NUNCA traz empresa, WhatsApp nem a
//   modalidade interna A/B/C.
//   VAGAS: duas portas (🔵 plataforma × 🟠 mercado); externas
//   REAIS do Radar atual; a do Cate (prazo 30/12/2026) some
//   sozinha pela regra nova de expiração; filtros funcionam.
//   JORNADA REAL na prévia: home → enviar com AMBAS →
//   PARABÉNS + Código Único → validar (provedor falso) →
//   Minhas Candidaturas com o resumo real → reenvio do mesmo
//   celular mantém o MESMO código (sem duplicar).
//   INTOCADOS: home pública (Etapa 107) e painel (94.9).
//   TUDO fictício. Rode: node test/teste-reestruturacao-109.mjs
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = 'sk-teste';

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');

const RAIZ = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const PREV = path.join(RAIZ, 'previa-nova-home');
let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const conta = (s, t) => s.split(t).length - 1;

/* ================= FONTE — HOME DA PRÉVIA ================= */
const home = fs.readFileSync(path.join(PREV, 'index.html'), 'utf8');
{
  const iV = home.indexOf('ENVIAR MEU CURRÍCULO');
  const iA = home.indexOf('MINHAS CANDIDATURAS');
  const iO = home.indexOf('VAGAS E OPORTUNIDADES');
  check('H1 prévia: os 3 botões na ordem envio → candidaturas → vagas',
    iV > 0 && iA > iV && iO > iA, `${iV}/${iA}/${iO}`);
  check('H2 prévia: textos oficiais dos botões e dos selos',
    home.includes('100% gratuito') &&
    home.includes('Acompanhe o andamento e os convites para entrevistas') &&
    home.includes('Encontre vagas disponíveis') &&
    home.includes('Sua próxima oportunidade começa aqui!'));
  check('H3 prévia: paleta nova (verde #087B43, azul #153F82, laranja #C56B08, fundo #F5F7FA, texto #142F4C)',
    home.includes('--verde:#087B43') && home.includes('--azul:#153F82') && home.includes('--laranja:#C56B08') &&
    home.includes('--fundo:#F5F7FA') && home.includes('--texto:#142F4C'));
  check('H4 prévia: ajuda discreta + rodapé gratuito',
    home.includes('🎧 Preciso de ajuda') && home.includes('🔒 Candidatura gratuita') && home.includes('href="ajuda.html"'));
  check('H5 prévia: FORA da home — Desafio, Simulador, Profissões e Salários, Radar, Como funciona, Instalar, plataformas',
    !home.includes('Desafio das Profissões') && !home.includes('Simulador') && !home.includes('Profissões e Salários') &&
    !home.includes('Radar') && !home.includes('Como funciona') && !home.includes('Instalar') &&
    !home.includes('InfoJobs') && !home.includes('Acompanhar') && !home.includes('rosa') && !home.includes('lilás'));
  check('H6 prévia: destinos certos (enviar/candidaturas → area.html; vagas → vagas.html)',
    home.includes('href="area.html?ir=enviar"') && home.includes('href="area.html?ir=acompanhar"') && home.includes('href="vagas.html"'));
  check('H7 prévia: repasse de ?vaga= e ?origem= pro botão de envio (padrão da home atual)',
    home.includes('URLSearchParams') && home.includes("q.get('vaga')") && home.includes("q.get('origem')"));
}

/* ================= FONTE — ÁREA DA PRÉVIA ================= */
const area = fs.readFileSync(path.join(PREV, 'area.html'), 'utf8');
{
  check('A1 área: paleta nova nas variáveis (fundo/texto/verde/azul)',
    area.includes('--fundo:#F5F7FA') && area.includes('--texto:#142F4C') && area.includes('--verde:#087B43') && area.includes('--azul:#153F82'));
  check('A2 área: acompanhar virou MINHAS CANDIDATURAS (título da tela)',
    area.includes('<h2 id="titulo-consulta">🔵 Minhas Candidaturas</h2>') && !area.includes('Já participou? 👉'));
  check('A3 área: textos do Desafio FORA do acompanhamento (convite e pontuação removidos)',
    !area.includes('página do Desafio das Profissões') && !area.includes('a pontuação não aprova nem reprova') && !area.includes('participar outra vez'));
  check('A4 área: destino com TRÊS opções (Vaga anunciada / Banco / AMBAS ligadas)',
    area.includes('💼 VAGA ANUNCIADA') && area.includes('🏦 BANCO DE OPORTUNIDADES') && area.includes('🔀 AMBAS AS OPÇÕES') &&
    area.includes('id="env-dest-ambas"') && area.includes("ambCb109.addEventListener('change'"));
  check('A5 área: resumo de Minhas Candidaturas presente e ligado ao mostrar()',
    area.includes('id="mc-resumo"') && area.includes('function pintarResumoMC(r)') && area.includes('pintarResumoMC(r);'));
  check('A6 área: regras sagradas preservadas — "Confirmar mais tarde" + WhatsApp #168549 + código no envio',
    area.includes('Confirmar mais tarde') && area.includes('#btn-enviar-codigo{background:#168549}') &&
    area.includes('id="enviado-codigo"') && area.includes('id="btn-conf-depois"'));
  check('A7 área: prévia CONGELADA (autoatualização fora da cópia) e links internos na prévia',
    !area.includes('VERSAO_CANDIDATO') && area.includes('href="area.html?ir=acompanhar"') && area.includes('href="/previa-nova-home/"'));
  check('A8 área: botão pós-envio ACOMPANHAR no azul novo #153F82',
    area.includes('id="btn-acompanhar-enviado" href="area.html?ir=acompanhar" style="background:#153F82"'));
}

/* ================= FONTE — VAGAS E AJUDA ================= */
const vagasHtml = fs.readFileSync(path.join(PREV, 'vagas.html'), 'utf8');
const ajudaHtml = fs.readFileSync(path.join(PREV, 'ajuda.html'), 'utf8');
{
  check('V1 vagas: as duas portas (🔵 Vagas Chance na Vaga × 🟠 Oportunidades do mercado)',
    vagasHtml.includes('Vagas Chance na Vaga') && vagasHtml.includes('Oportunidades do mercado') &&
    vagasHtml.includes('id="porta-cnv"') && vagasHtml.includes('id="porta-ext"'));
  check('V2 vagas: porta da plataforma lê a ação nova da API',
    vagasHtml.includes("action: 'listarVagasPlataforma'") && vagasHtml.includes('/api/participante'));
  check('V3 vagas: regra de expiração presente (prazo vencido sai das ativas) + itens reais do Radar',
    vagasHtml.includes('prazoVencido') && vagasHtml.includes("prazoISO: '2026-12-30'") && vagasHtml.includes("prazoISO: '2027-01-07'") &&
    vagasHtml.includes('https://www.vunesp.com.br') && vagasHtml.includes('https://www.carreirasype.gupy.io'));
  check('V4 vagas: externas apontam pro canal oficial do anunciante; CNV candidata dentro da ferramenta',
    vagasHtml.includes('Ver no site oficial do anunciante') && vagasHtml.includes('area.html?ir=enviar&vaga='));
  check('J1 ajuda: os 5 temas + Maga, sem prometer conversa no 7806',
    ajudaHtml.includes('Não consigo enviar meu currículo') && ajudaHtml.includes('O código de validação não chegou') &&
    ajudaHtml.includes('Esqueci meu Código Único') && ajudaHtml.includes('Dúvidas sobre as minhas candidaturas') &&
    ajudaHtml.includes('Segurança e privacidade') && ajudaHtml.includes('Atendimento da Maga') &&
    ajudaHtml.includes('não é um canal de conversa'));
}

/* ================= INTOCADOS ================= */
{
  const homePublica = fs.readFileSync(path.join(RAIZ, 'desafios/index.html'), 'utf8');
  const painelHtml = fs.readFileSync(path.join(RAIZ, 'painel/index.html'), 'utf8');
  check('T1 home PÚBLICA intocada (par da Etapa 107 segue: #087D49/#12376B)',
    homePublica.includes('btn-envio') && homePublica.includes('#087D49') && homePublica.includes('#12376B'));
  check('T2 painel INTOCADO: VERSAO_PAINEL = 94.9', painelHtml.includes("var VERSAO_PAINEL = '94.9'"));
  const vercel = JSON.parse(fs.readFileSync(path.join(RAIZ, 'vercel.json'), 'utf8'));
  check('T3 vercel.json: prévia com no-store', vercel.headers.some((h) => h.source === '/previa-nova-home/(.*)'));
}

/* ================= SERVIDOR (API real + estático) ================= */
const enviados = new Map();
const server = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    try { req.body = raw ? JSON.parse(raw) : {}; } catch { req.body = {}; }
    if (req.url.startsWith('/fake-send')) {
      enviados.set(String(req.body.celular), String(req.body.codigo));
      res.statusCode = 200; res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify({ ok: true, messageId: 'fake-109', statusGrupoId: 1, statusGrupoNome: 'PENDING', statusNome: 'PENDING_ACCEPTED' }));
    }
    if (req.url.startsWith('/api/participante')) return participante(req, res);
    if (req.url.startsWith('/api/panel')) return panel(req, res);
    if (req.method === 'GET') {
      let rel = decodeURIComponent(req.url.split('?')[0]);
      if (rel.endsWith('/')) rel += 'index.html';
      if (rel === '/participante') rel = '/participante/index.html';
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

async function call(rota, action, extra = {}) {
  const resp = await fetch(`${base}${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...extra }) });
  return { status: resp.status, data: await resp.json().catch(() => ({})) };
}
const areaApi = (action, extra) => call('/api/participante', action, extra);

/* ---------- SEMENTE: links de vaga da plataforma ---------- */
const hoje = new Date();
const iso = (d) => d.toISOString().slice(0, 10);
const mais = (dias) => { const d = new Date(hoje); d.setDate(d.getDate() + dias); return iso(d); };
{
  const kv = globalThis.__panelLocalKv;
  const mk = (id, obj) => kv.set(`panel:vagalink:${id}`, { value: JSON.stringify(obj), exp: null });
  mk('teste109a', { id: 'teste109a', vagaTexto: 'Auxiliar de Estoque — Teste 109', empresaNome: 'EMPRESA SECRETA TESTE', cnpj: '00.000.000/0001-00', modalidade: 'B', whatsapp: '5511999999999', ativo: true, periodoDe: mais(-10), periodoAte: mais(30), criadoEm: mais(-10) });
  mk('teste109b', { id: 'teste109b', vagaTexto: 'Vaga Vencida — Teste 109', empresaNome: 'EMPRESA SECRETA TESTE', modalidade: 'A', whatsapp: '', ativo: true, periodoDe: mais(-40), periodoAte: mais(-1), criadoEm: mais(-40) });
  mk('teste109c', { id: 'teste109c', vagaTexto: 'Vaga Desativada — Teste 109', empresaNome: 'EMPRESA SECRETA TESTE', modalidade: 'A', whatsapp: '', ativo: false, periodoDe: mais(-5), periodoAte: mais(20), criadoEm: mais(-5) });
  kv.set('panel:vagalink:index', { __set: true, members: new Set(['teste109a', 'teste109b', 'teste109c']), exp: null });
}
{
  const r = await areaApi('listarVagasPlataforma', {});
  const textos = (r.data.vagas || []).map((v) => v.vagaTexto);
  check('K1 API listarVagasPlataforma: SÓ a ativa dentro do prazo entra',
    r.status === 200 && textos.length === 1 && textos[0].includes('Auxiliar de Estoque'), JSON.stringify(r.data).slice(0, 200));
  check('K2 API: resposta SEM empresa, WhatsApp e modalidade interna',
    !JSON.stringify(r.data).includes('EMPRESA SECRETA') && !JSON.stringify(r.data).includes('5511999999999') &&
    !('modalidade' in ((r.data.vagas || [])[0] || {})) && !('empresaNome' in ((r.data.vagas || [])[0] || {})));
  check('K3 API: a vaga traz id + prazo pra tela montar o botão de candidatura',
    ((r.data.vagas || [])[0] || {}).id === 'teste109a' && ((r.data.vagas || [])[0] || {}).periodoAte === mais(30));
}

/* ---------- fixture de currículo ---------- */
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
const dirTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'reestr109-'));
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

/* ---------- HOME DA PRÉVIA no navegador ---------- */
{
  const { page, errors } = await novaPagina(`${base}/previa-nova-home/`);
  const g = await page.evaluate(() => ({
    botoes: Array.from(document.querySelectorAll('a.botao')).map((a) => a.textContent.replace(/\s+/g, ' ').trim()),
    cores: Array.from(document.querySelectorAll('a.botao')).map((a) => getComputedStyle(a).backgroundColor),
    ajuda: !!document.querySelector('a.ajuda'),
    rodape: document.querySelector('footer').textContent,
  }));
  check('N1 home: exatamente 3 botões grandes, com os textos da especificação',
    g.botoes.length === 3 && g.botoes[0].includes('ENVIAR MEU CURRÍCULO') && g.botoes[0].includes('100% gratuito') &&
    g.botoes[1].includes('MINHAS CANDIDATURAS') && g.botoes[2].includes('VAGAS E OPORTUNIDADES'), JSON.stringify(g.botoes));
  check('N2 home: cores computadas da paleta nova (verde/azul/laranja)',
    g.cores[0] === 'rgb(8, 123, 67)' && g.cores[1] === 'rgb(21, 63, 130)' && g.cores[2] === 'rgb(197, 107, 8)', g.cores.join(' / '));
  check('N3 home: ajuda presente e rodapé "Candidatura gratuita"', g.ajuda && g.rodape.includes('Candidatura gratuita'));
  check('N4 home: sem rolagem horizontal (390px e 360px)', await semRolagem(page));
  await page.setViewport({ width: 360, height: 800 }); await esperar(300);
  check('N5 home: sem rolagem horizontal em 360px', await semRolagem(page));
  check('N6 home: zero erros de JS', errors.length === 0, errors.join(' | '));
  await page.close();
}

/* ---------- VAGAS no navegador ---------- */
{
  const { page, errors } = await novaPagina(`${base}/previa-nova-home/vagas.html`);
  await page.waitForFunction(() => document.querySelectorAll('#cnv-itens .vaga').length >= 1, { timeout: 20000, polling: 200 }).catch(() => {});
  const g1 = await page.evaluate(() => ({
    cnv: document.getElementById('cnv-itens').textContent,
    temSecreta: document.body.textContent.includes('EMPRESA SECRETA'),
  }));
  check('W1 vagas CNV: a vaga ativa da plataforma aparece, SEM nome de empresa',
    g1.cnv.includes('Auxiliar de Estoque') && !g1.temSecreta, g1.cnv.slice(0, 120));
  await page.click('#porta-ext');
  await esperar(300);
  const g2 = await page.evaluate(() => document.getElementById('ext-itens').textContent);
  check('W2 vagas mercado: PM-SP (até 07/01/2027) e Ypê aparecem; Cate VENCIDA some sozinha',
    g2.includes('Aluno-Soldado') && g2.includes('Ypê') && !g2.includes('CATE'), g2.slice(0, 160));
  await page.click('#filtro-modalidade .chip[data-mod="Home office"]');
  await esperar(300);
  const g3 = await page.evaluate(() => ({
    itens: document.querySelectorAll('#ext-itens .vaga').length,
    vazioVisivel: !document.getElementById('ext-vazio').classList.contains('escondido'),
  }));
  check('W3 vagas: filtro de modalidade funciona (Home office → vazio honesto)', g3.itens === 0 && g3.vazioVisivel, JSON.stringify(g3));
  await page.click('#filtro-modalidade .chip[data-mod=""]');
  await page.type('#filtro-texto', 'soldado');
  await esperar(300);
  const g4 = await page.evaluate(() => document.getElementById('ext-itens').textContent);
  check('W4 vagas: busca por texto filtra (soldado → só a PM-SP)', g4.includes('Aluno-Soldado') && !g4.includes('Ypê'));
  check('W5 vagas: sem rolagem horizontal e zero erros de JS', await semRolagem(page) && errors.length === 0, errors.join(' | '));
  await page.close();
}

/* ---------- AJUDA no navegador ---------- */
{
  const { page, errors } = await novaPagina(`${base}/previa-nova-home/ajuda.html`, 360);
  const g = await page.evaluate(() => ({
    secoes: document.querySelectorAll('details').length,
    titulos: Array.from(document.querySelectorAll('summary')).map((s) => s.textContent),
  }));
  check('U1 ajuda: 6 seções (5 temas + Maga)',
    g.secoes === 6 && g.titulos.some((t) => t.includes('Maga')) && g.titulos.some((t) => t.includes('validação')), JSON.stringify(g.titulos));
  check('U2 ajuda: sem rolagem horizontal em 360px e zero erros', await semRolagem(page) && errors.length === 0, errors.join(' | '));
  await page.close();
}

/* ---------- JORNADA REAL NA PRÉVIA ---------- */
let codigoUnico = '';
{
  const { page, errors } = await novaPagina(`${base}/previa-nova-home/`);
  await page.click('#btn-enviar');
  await page.waitForFunction(() => !!document.getElementById('env-arquivo'), { timeout: 20000, polling: 200 });
  await esperar(500);
  const input = await page.$('#env-arquivo');
  await input.uploadFile(arqCv);
  await page.waitForFunction(() => (document.getElementById('env-cv-resumo') || {}).textContent.includes('Currículo anexado'), { timeout: 20000, polling: 200 });
  await esperar(300);
  const semArea = await page.evaluate(() => !document.getElementById('env-area').value);
  if (semArea) { await page.type('#env-area-busca', 'Vendas'); await esperar(400); }
  // Destino AMBAS: um toque marca vaga + Banco juntos
  await page.click('label[for="env-dest-ambas"]');
  await esperar(250);
  const dest = await page.evaluate(() => ({
    vaga: document.getElementById('env-dest-vaga').checked,
    banco: document.getElementById('env-dest-banco').checked,
    ambas: document.getElementById('env-dest-ambas').checked,
    vagaBoxVisivel: !document.getElementById('env-vaga-box').classList.contains('escondido'),
  }));
  check('D1 destino AMBAS: um toque marca vaga + Banco juntos e abre o campo da vaga',
    dest.vaga && dest.banco && dest.ambas && dest.vagaBoxVisivel, JSON.stringify(dest));
  await page.type('#env-vaga', 'Auxiliar de Estoque');
  await page.click('#env-btn-concluir');
  await page.waitForFunction(() => {
    const t = document.getElementById('tela-enviado');
    return t && !t.classList.contains('escondido');
  }, { timeout: 20000, polling: 200 });
  const fim = await page.evaluate(() => ({
    titulo: document.getElementById('enviado-titulo').textContent,
    codigo: document.getElementById('enviado-codigo').textContent.trim(),
    corAcomp: getComputedStyle(document.getElementById('btn-acompanhar-enviado')).backgroundColor,
    confirmarDepois: !!document.getElementById('btn-conf-depois'),
  }));
  codigoUnico = fim.codigo;
  check('D2 envio com AMBAS concluiu: PARABÉNS + Código Único de 8 dígitos',
    fim.titulo.includes('PARABÉNS! SEU CURRÍCULO FOI RECEBIDO.') && /^\d{8}$/.test(fim.codigo), JSON.stringify(fim));
  check('D3 pós-envio: acompanhar no azul novo e "Confirmar mais tarde" presente (envio NÃO bloqueado)',
    fim.corAcomp === 'rgb(21, 63, 130)' && fim.confirmarDepois, JSON.stringify(fim));

  // ACOMPANHAR pelo caminho real da prévia
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'load', timeout: 30000 }).catch(() => {}),
    page.click('#btn-acompanhar-enviado'),
  ]);
  await esperar(800);
  const pre = await page.evaluate(() => ({
    titulo: document.getElementById('titulo-consulta').textContent,
    celular: document.getElementById('celular').value.replace(/\D/g, ''),
  }));
  check('D4 Minhas Candidaturas: título novo e celular pré-preenchido do envio',
    pre.titulo.includes('Minhas Candidaturas') && pre.celular === CEL, JSON.stringify(pre));
  await page.type('#codigo-entrada', codigoUnico);
  await page.click('#btn-enviar-codigo');
  await page.waitForFunction(() => {
    const p2 = document.getElementById('passo-2');
    return p2 && !p2.classList.contains('escondido');
  }, { timeout: 20000, polling: 200 });
  const codValidacao = enviados.get(CEL);
  check('D5 validação integrada: código saiu pelo provedor (fake) pro número do envio',
    /^\d{6}$/.test(codValidacao || ''), String(codValidacao));
  await page.type('#codigo-confirmacao', codValidacao);
  await page.waitForFunction(() => {
    const t = document.getElementById('tela-resultado');
    return t && !t.classList.contains('escondido');
  }, { timeout: 20000, polling: 200 });
  const res = await page.evaluate(() => ({
    saudacao: document.getElementById('saudacao').textContent,
    resumo: document.getElementById('mc-resumo').textContent.replace(/\s+/g, ' '),
  }));
  check('D6 Minhas Candidaturas abriu com a saudação da própria pessoa', res.saudacao.includes('Juliana'), res.saudacao);
  check('D7 resumo REAL: código visível, celular validado, currículo recebido, zero inventado',
    res.resumo.includes(codigoUnico) && res.resumo.includes('Validado') && res.resumo.includes('Recebido') &&
    res.resumo.includes('Visualizações do currículo') && res.resumo.includes(' 0'), res.resumo.slice(0, 260));
  check('D8 jornada na prévia: zero erros de JS', errors.length === 0, errors.join(' | '));
  await page.close();
}

/* ---------- CONSULTAR pela API: AMBAS gravou os dois destinos ---------- */
{
  const sol = await areaApi('solicitarConfirmacao', { celular: CEL });
  const codVal = enviados.get(CEL);
  const conf = await areaApi('confirmarCodigo', { celular: CEL, codigo: codVal });
  const token = conf.data && conf.data.token;
  const cons = token ? await areaApi('consultar', { token, codigo: codigoUnico }) : { data: {} };
  check('D9 API consultar: destino AMBAS aparece (vaga informada + área do Banco)',
    Boolean(cons.data.vagaTexto) && Boolean(cons.data.areaInteresse), JSON.stringify({ v: cons.data.vagaTexto, a: cons.data.areaInteresse }));
  check('D10 API consultar: currículo recebido e nenhuma visualização inventada',
    Boolean(cons.data.curriculo) && Array.isArray(cons.data.visualizacoes) && cons.data.visualizacoes.length === 0);
}

/* ---------- SEM DUPLICAR ---------- */
{
  const st = (await areaApi('estagiarCurriculo', { nomeArquivo: 'cv3.pdf', arquivoBase64: pdfFake(CV).toString('base64') })).data;
  const areaJuliana = (st.curriculo && st.curriculo.sugestoes && st.curriculo.sugestoes.profissao) || 'Vendas';
  const re = await areaApi('concluirEnvio', { stagedToken: st.stagedToken, celular: CEL, nome: 'Juliana Amostra Teste', destinos: { banco: { area: areaJuliana }, vaga: { texto: 'Auxiliar de Estoque', area: areaJuliana } } });
  check('D11 reenvio do MESMO celular mantém o MESMO Código Único (sem duplicar)',
    re.status === 200 && String(re.data.codigo || '') === codigoUnico, `status=${re.status} cod=${re.data.codigo} vs ${codigoUnico}`);
}

await browser.close();
server.close();
console.log(`\n== teste-reestruturacao-109: ${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
