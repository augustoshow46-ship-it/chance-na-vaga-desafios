// Teste da ETAPA 98 — QUEM VIU SEM NOME DA EMPRESA (30 dez 2026,
// ordem do Augusto às 18:03–18:07, prévia aprovada
// "previa-quem-viu-meu-curriculo-sem-nome-da-empresa").
// REGRA: NENHUM nome de empresa aparece para o CANDIDATO, em nenhuma
// tela dele. O Chance na Vaga é uma central de indicação e
// recomendação profissional; quem acompanha o currículo é a equipe
// da central. O cartão "Quem viu meu currículo" mostra, nesta ordem:
// selo VISUALIZADO (e ANP · ENTROU EM ANÁLISE na vista que fez o
// perfil entrar em análise) → PRIMEIRO NOME de quem viu →
// "CNV · Chance na Vaga — equipe da central" → a linha da vaga ou da
// área de interesse que o próprio candidato escolheu → o tempo.
// O que este teste prova:
// (a) o payload da API do candidato (consultar) NÃO contém nenhum
//     nome de empresa nem campo de empresa (nomeFantasia) nas
//     visualizações nem nos recados — e o payload inteiro do
//     consultar, o resolverVagaLink e a resposta do concluirEnvio
//     também não carregam empresaNome;
// (b) a página renderiza o cartão na ordem da prévia;
// (c) caso vaga mostra "Vaga: ..." e caso Banco mostra
//     "Área de interesse: ...";
// (d) VISUALIZADO em toda vista; ANP · ENTROU EM ANÁLISE só na
//     PRIMEIRA vista (a que fez o perfil entrar em análise);
// (e) regressão: envio Tela Limpa conclui (vaga e Banco), o
//     Acompanhar inteiro funciona pelo caminho real da página, o
//     PAINEL continua vendo a empresa por dentro (cross interno
//     intacto) e os participantes de teste são EXCLUÍDOS no fim
//     (painel responde 404 ao reconsultar).
// TUDO fictício. Rode: node test/teste-quem-viu-sem-empresa.mjs
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = ['chave','teste','etapa98'].join('-');

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');

const aqui = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(aqui, '..');
const CAPTURAS = path.join(RAIZ, '..', 'etapa98-quem-viu-sem-empresa', 'capturas');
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

// ---------- fonte: a página nova está lá e a velha sumiu ----------
{
  const html = fs.readFileSync(path.join(RAIZ, 'participante', 'index.html'), 'utf8');
  check('FONTE1 página tem o cartão novo (cartaoQuemViu + selos + CNV)', html.includes('function cartaoQuemViu') && html.includes('qv-selo-vis') && html.includes('ANP · ENTROU EM ANÁLISE') && html.includes('CNV · Chance na Vaga — equipe da central'));
  check('FONTE2 página NÃO cita empresaNome nem nomeFantasia em lugar nenhum', !html.includes('empresaNome') && !html.includes('nomeFantasia'));
  check('FONTE3 versão do candidato = 1.20 (página + versao-candidato.json)', html.includes("var VERSAO_CANDIDATO = '1.20'") && JSON.parse(fs.readFileSync(path.join(RAIZ, 'versao-candidato.json'), 'utf8')).versao === '1.20');
  const api = fs.readFileSync(path.join(RAIZ, 'api', 'participante.js'), 'utf8');
  check('FONTE4 API do candidato não monta nomeFantasia em visualizações/recados', !/nomeFantasia: c\./.test(api) && !/nomeFantasia: r\.registradoPor/.test(api));
}

// ---------- preparação: usuários e o link da vaga ----------
const USERS = [
  { id: 'augusto', label: 'Augusto (admin)', role: 'admin', senha: 'Teste!Augusto#2026' },
  { id: 'danilo', label: 'Danilo', role: 'recruiter', senha: 'Teste!Danilo#2026' },
  { id: 'sueli', label: 'Sueli', role: 'recruiter', senha: 'Teste!Sueli#2026' },
];
await painel('seedUsers', { users: USERS.map((u) => ({ id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha) })) }, process.env.PANEL_API_KEY);
async function loginTok(id) {
  const u = USERS.find((x) => x.id === id);
  const r = await painel('login', { username: id, password: u.senha });
  if (r.status !== 200) throw new Error(`login ${id}: ${r.status}`);
  return r.data.token;
}
const tokAugusto = await loginTok('augusto');
await painel('saveIdentification', { token: tokAugusto, nome: 'Augusto Teste', cargo: 'Admin', nomeFantasia: 'Empresa Central Teste', cnpj: cnpjTeste('778889990001'), centroCusto: 'Matriz', emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });
const tokDanilo = await loginTok('danilo');
await painel('saveIdentification', { token: tokDanilo, nome: 'Danilo Teste', cargo: 'Recrutador', nomeFantasia: 'Empresa Secreta Teste', cnpj: cnpjTeste('112223330001'), centroCusto: 'Matriz', emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });
const tokSueli = await loginTok('sueli');
await painel('saveIdentification', { token: tokSueli, nome: 'Sueli Teste', cargo: 'Recrutadora', nomeFantasia: 'Outra Empresa Secreta', cnpj: cnpjTeste('445556660001'), centroCusto: 'Matriz', emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });

let r = await painel('vagaLinkSalvar', { token: tokAugusto, vagaTexto: 'Atendente de Negociações', empresaNome: 'Empresa Secreta Teste', modalidade: 'A' });
const linkId = r.data && r.data.link && r.data.link.id;
check('PREP link de vaga criado (com empresa, por dentro)', Boolean(linkId), JSON.stringify(r.data).slice(0, 200));

// ---------- (a) resolverVagaLink: sem empresa ----------
r = await area('resolverVagaLink', { vagaLinkId: linkId });
check('(a1) resolverVagaLink: vaga vem, empresa NÃO (nem campo, nem valor)', r.status === 200 && r.data.vagaTexto === 'Atendente de Negociações' && !('empresaNome' in r.data) && !JSON.stringify(r.data).includes('Empresa Secreta Teste'), JSON.stringify(r.data));

// ---------- envios reais (Tela Limpa): Banco e Vaga ----------
async function enviar(nomeArquivo, buf, celular, nome, destinos, extra = {}) {
  const st = await area('estagiarCurriculo', { nomeArquivo, arquivoBase64: b64(buf) });
  if (st.status !== 200) throw new Error(`estagiar ${nome}: ${st.status} ${JSON.stringify(st.data)}`);
  return area('concluirEnvio', { stagedToken: st.data.stagedToken, celular, nome, destinos, ...extra });
}
const CEL_A = '11970001111', CEL_B = '21970002222';
r = await enviar('cv-banco.pdf', pdfFake(cvDe('Amostra Banco Teste', CEL_A)), CEL_A, 'Amostra Banco Teste', { banco: { area: 'Logística e Estoque' } });
const codA = String(r.data.codigo || '');
check('(e1) envio BANCO conclui e nasce o código', r.status === 200 && /^\d{8}$/.test(codA), JSON.stringify(r.data).slice(0, 200));
r = await enviar('cv-vaga.pdf', pdfFake(cvDe('Amostra Vaga Teste', CEL_B)), CEL_B, 'Amostra Vaga Teste', { vaga: { texto: 'digitado qualquer', origem: 'Instagram', area: 'Comercial' } }, { vagaLinkId: linkId });
const codB = String(r.data.codigo || '');
check('(e2) envio VAGA (pelo link) conclui e nasce o código', r.status === 200 && /^\d{8}$/.test(codB), JSON.stringify(r.data).slice(0, 200));
check('(a2) resposta do concluirEnvio: SEM empresaNome e sem o nome da empresa', !('empresaNome' in r.data) && !JSON.stringify(r.data).includes('Empresa Secreta Teste'), JSON.stringify(r.data).slice(0, 240));
check('(c1) resposta do envio pela vaga traz a vaga DO LINK', r.data.vagaTexto === 'Atendente de Negociações', JSON.stringify(r.data.vagaTexto));

// ---------- as vistas pelo caminho do painel ----------
r = await painel('lookupParticipant', { token: tokDanilo, codigo: codA });
check('PREP Danilo abriu o cartão no painel (vista registrada)', r.status === 200, `status=${r.status}`);
check('(e3) PAINEL intacto: o cross interno continua com a empresa de quem viu', Boolean(r.data.cross) && (r.data.cross.consultations || []).some((c) => c.nomeFantasia === 'Empresa Secreta Teste'), JSON.stringify(r.data.cross && r.data.cross.consultations));
await esperar(30);
r = await painel('lookupParticipant', { token: tokSueli, codigo: codA });
check('PREP Sueli abriu o cartão no painel (2ª vista)', r.status === 200, `status=${r.status}`);
r = await painel('addCandidateNote', { token: tokDanilo, codigo: codA, texto: 'Seu currículo está em análise pela equipe.' });
check('PREP Danilo escreveu um recado ao candidato', r.status === 200, `status=${r.status}`);

// ---------- sessão do candidato A + consultar ----------
async function sessao(celular) {
  const r1 = await area('solicitarConfirmacao', { celular });
  if (r1.status !== 200) throw new Error(`solicitarConfirmacao ${celular}: ${r1.status}`);
  const r2 = await area('confirmarCodigo', { celular, codigo: enviados.get(celular) });
  if (r2.status !== 200 || !r2.data.token) throw new Error(`confirmarCodigo ${celular}: ${r2.status}`);
  return r2.data.token;
}
const tokA = await sessao(CEL_A);
r = await area('consultar', { token: tokA, codigo: codA });
check('(e4) Acompanhar: consultar do candidato A responde 200', r.status === 200, `status=${r.status}`);
const payloadA = JSON.stringify(r.data);
check('(a3) payload do consultar: NENHUM nome de empresa (nem o da vista, nem o do recado)', !payloadA.includes('Empresa Secreta Teste') && !payloadA.includes('Outra Empresa Secreta') && !payloadA.includes('Empresa Central Teste'), payloadA.slice(0, 300));
check('(a4) payload do consultar: NENHUM campo nomeFantasia/empresaNome', !payloadA.includes('nomeFantasia') && !payloadA.includes('empresaNome'));
const vis = r.data.visualizacoes || [];
check('(a5) visualizações: 2 vistas, expondo SÓ nome + quando + entrouEmAnalise', vis.length === 2 && vis.every((v) => Object.keys(v).sort().join(',') === 'entrouEmAnalise,nome,quando'), JSON.stringify(vis));
const vDanilo = vis.find((v) => v.nome === 'Danilo');
const vSueli = vis.find((v) => v.nome === 'Sueli');
check('(d1) VISUALIZADO: as duas vistas têm 1º nome de quem viu (Danilo e Sueli)', Boolean(vDanilo) && Boolean(vSueli), JSON.stringify(vis));
check('(d2) ANP: só a PRIMEIRA vista (Danilo) marca entrouEmAnalise', Boolean(vDanilo) && vDanilo.entrouEmAnalise === true && Boolean(vSueli) && vSueli.entrouEmAnalise === false, JSON.stringify(vis));
const recs = r.data.recados || [];
check('(a6) recados: 1 recado, SÓ texto + 1º nome + quando (sem empresa)', recs.length === 1 && recs[0].nome === 'Danilo' && Object.keys(recs[0]).sort().join(',') === 'nome,quando,texto', JSON.stringify(recs));
check('(c2) caso BANCO: payload traz areaInteresse do candidato e vagaTexto vazio', r.data.areaInteresse === 'Logística e Estoque' && !r.data.vagaTexto, JSON.stringify({ vagaTexto: r.data.vagaTexto, areaInteresse: r.data.areaInteresse }));

const tokB = await sessao(CEL_B);
r = await area('consultar', { token: tokB, codigo: codB });
check('(c3) caso VAGA: payload traz vagaTexto da vaga do link', r.status === 200 && r.data.vagaTexto === 'Atendente de Negociações', JSON.stringify({ vagaTexto: r.data.vagaTexto }));

// ---------- REFORÇO (30/12 18:12): por dentro NADA muda ----------
r = await painel('lookupParticipant', { token: tokDanilo, codigo: codB });
check('(e6) INTERNO intacto: o registro do candidato da vaga segue com empresaNome gravado (só o painel vê)', r.status === 200 && r.data.participant && r.data.participant.empresaNome === 'Empresa Secreta Teste', JSON.stringify(r.data.participant && r.data.participant.empresaNome));
check('(e7) INTERNO intacto: a identificação do recrutador segue com empresa + CNPJ + centro de custo', r.status === 200 && Boolean(r.data.cross) && (r.data.cross.consultations || []).every((c) => typeof c.nomeFantasia === 'string'), JSON.stringify((r.data.cross || {}).consultations));

// ---------- (b) a página pelo caminho real, em 390px ----------
const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(`${base}/participante/`, { waitUntil: 'load', timeout: 60000 });
await page.type('#celular', CEL_A);
await page.type('#codigo-entrada', codA);
await page.click('#btn-conferir-antes');
await page.waitForFunction(() => { const l = document.getElementById('linha-enviar-codigo'); return l && !l.classList.contains('escondido'); }, { timeout: 20000, polling: 150 });
await page.click('#btn-enviar-codigo');
await page.waitForFunction(() => !document.getElementById('passo-2').classList.contains('escondido'), { timeout: 20000, polling: 150 });
let codigoSms = '';
for (let i = 0; i < 40 && !codigoSms; i++) { codigoSms = enviados.get(CEL_A) || ''; if (!codigoSms) await esperar(250); }
await page.type('#codigo-confirmacao', codigoSms);
await page.click('#btn-confirmar');
await page.waitForFunction(() => !document.getElementById('passo-3').classList.contains('escondido'), { timeout: 20000, polling: 150 });
await page.click('#btn-consultar');
await page.waitForFunction(() => !document.getElementById('tela-resultado').classList.contains('escondido'), { timeout: 20000, polling: 150 });
await page.waitForFunction(() => document.querySelectorAll('#lista-visualizacoes .qv-cartao').length === 2, { timeout: 20000, polling: 150 });

const cartoes = await page.$$eval('#lista-visualizacoes .qv-cartao', (els) => els.map((e) => e.textContent.replace(/\s+/g, ' ').trim()));
check('(b1) página: 2 cartões "quem viu" renderizados', cartoes.length === 2, JSON.stringify(cartoes));
const cartaoDanilo = cartoes.find((t) => t.includes('DANILO')) || '';
const ordem = ['VISUALIZADO', 'ANP · ENTROU EM ANÁLISE', 'DANILO', 'CNV · Chance na Vaga', 'Área de interesse', 'Logística e Estoque', 'hoje'];
const idx = ordem.map((s) => cartaoDanilo.indexOf(s));
check('(b2) cartão do Danilo na ORDEM da prévia (selo → ANP → nome → CNV → área → tempo)', idx.every((v) => v >= 0) && idx.every((v, i) => i === 0 || v > idx[i - 1]), JSON.stringify({ cartaoDanilo, idx }));
const cartaoSueli = cartoes.find((t) => t.includes('SUELI')) || '';
check('(d3) cartão da Sueli: VISUALIZADO, SEM o selo ANP (não foi a 1ª vista)', cartaoSueli.includes('VISUALIZADO') && !cartaoSueli.includes('ANP'), cartaoSueli);
const textoVistas = await page.$eval('#lista-visualizacoes', (e) => e.textContent);
check('(b3) seção "quem viu" na tela: NENHUM nome de empresa', !textoVistas.includes('Empresa Secreta Teste') && !textoVistas.includes('Outra Empresa Secreta'), textoVistas.slice(0, 200));
const textoRecados = await page.$eval('#lista-recados', (e) => e.textContent);
check('(b4) recados na tela: 1º nome + CNV · Chance na Vaga, SEM empresa', textoRecados.includes('Danilo') && textoRecados.includes('CNV · Chance na Vaga') && !textoRecados.includes('Empresa Secreta Teste'), textoRecados.slice(0, 200));
check('(e5) página sem erros de JS no caminho real inteiro', errors.length === 0, errors.join(' | '));
await page.$eval('#lista-visualizacoes', (e) => e.scrollIntoView({ block: 'center' }));
await esperar(400);
await page.screenshot({ path: path.join(CAPTURAS, 'cartao-quem-viu-390.png') });
const caixa = await (await page.$('#lista-visualizacoes')).boundingBox();
if (caixa) await page.screenshot({ path: path.join(CAPTURAS, 'cartao-quem-viu-detalhe-390.png'), clip: { x: 0, y: Math.max(0, caixa.y - 60), width: 390, height: Math.min(844, caixa.height + 140) } });
await browser.close();

// ---------- limpeza: os dois participantes de teste são excluídos ----------
r = await area('excluirMeusDados', { token: tokA, codigo: codA, confirmar: true });
check('LIMPEZA1 candidato A se excluiu pela Área', r.status === 200 && r.data.excluido === true, `status=${r.status} ${JSON.stringify(r.data).slice(0, 160)}`);
r = await area('excluirMeusDados', { token: tokB, codigo: codB, confirmar: true });
check('LIMPEZA2 candidato B se excluiu pela Área', r.status === 200 && r.data.excluido === true, `status=${r.status} ${JSON.stringify(r.data).slice(0, 160)}`);
r = await painel('lookupParticipant', { token: tokDanilo, codigo: codA });
check('LIMPEZA3 painel reconsulta A → 404 (excluído de verdade)', r.status === 404, `status=${r.status}`);
r = await painel('lookupParticipant', { token: tokDanilo, codigo: codB });
check('LIMPEZA4 painel reconsulta B → 404 (excluído de verdade)', r.status === 404, `status=${r.status}`);

server.close();
console.log(`\n===== teste-quem-viu-sem-empresa: ${pass} PASS · ${fail} FAIL =====`);
process.exit(fail ? 1 : 0);
