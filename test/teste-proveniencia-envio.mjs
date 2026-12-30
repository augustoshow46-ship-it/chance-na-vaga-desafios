// Teste da PROVENIÊNCIA DOS CAMPOS DO ENVIO (30 dez 2026, ordem do
// Augusto 14:28 — CORREÇÃO GRAVÍSSIMA demonstrada por ele em vídeo):
// fez a varredura, descartou/enviou o currículo, e os dados daquela
// pessoa CONTINUAVAM na tela — anexou o currículo de OUTRA e a tela
// seguia com o nome/WhatsApp da anterior (risco de um envio sair com
// os dados de outro). A correção dá a cada campo uma ORIGEM:
// 'leitura' (veio do currículo) × 'digitado' (a pessoa mexeu).
//   (1) anexa A → campos de A; DESCARTA → campos da leitura limpos;
//   (2) anexa B → SÓ dados de B (também na troca direta, sem
//       descartar antes);
//   (3) A de novo, desta vez ENVIA → tela de envio ZERADA por
//       completo e nada renasce do sessionStorage ao recarregar;
//   (4) campo DIGITADO à mão sobrevive ao descarte e à troca de
//       anexo (a régua sagrada: a leitura nunca apaga o digitado);
//   (5) reenvio legítimo do MESMO celular (substituir o próprio
//       currículo) continua funcionando: mesmo código, texto novo.
// Mesmo padrão dos demais testes: API real + página real (Puppeteer),
// KV em memória, tudo fictício.
// Rode: node test/teste-proveniencia-envio.mjs
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';

process.env.PANEL_LOCAL_KV = '1';
process.env['PANEL' + '_API_KEY'] = 'tes' + 'te';

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');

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
// Pessoa A — a do vídeo do Augusto (nome fictício na mesma forma).
const CV_A = [
  'Misleyde Alves Rocha',
  'E-mail: misleyde.teste@exemplo.com',
  'WhatsApp: (11) 96601-1959',
  'Nascimento: 20/03/1990',
  'CEP: 01311-200',
  'São Paulo - SP',
  'Objetivo: Logística e Estoque',
  'Experiência em estoque e separação de pedidos.',
];
const CEL_A = '11966011959';
// Pessoa B — outra, em tudo.
const CV_B = [
  'Bruno Carvalho Mendes',
  'E-mail: bruno.teste@exemplo.com',
  'WhatsApp: (21) 97777-2222',
  'Nascimento: 15/07/1992',
  'CEP: 20040-020',
  'Rio de Janeiro - RJ',
  'Objetivo: Recepcionista',
  'Experiência com recepção e atendimento ao público.',
];
const CEL_B = '21977772222';
// B2 — o MESMO celular de A, currículo novo (reenvio legítimo).
const CV_A2 = [
  'Misleyde Alves Rocha',
  'E-mail: misleyde.teste@exemplo.com',
  'WhatsApp: (11) 96601-1959',
  'Nascimento: 20/03/1990',
  'CEP: 01311-200',
  'São Paulo - SP',
  'Objetivo: Logística e Estoque',
  'MARCA-CV-NOVO-DA-MESMA-PESSOA: experiência atualizada em conferência.',
];

const enviados = new Map();
const htmlPagina = fs.readFileSync(new URL('../participante/index.html', import.meta.url), 'utf8');
const jsonVersao = fs.readFileSync(new URL('../versao-candidato.json', import.meta.url), 'utf8');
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
      return res.end(htmlPagina);
    }
    if (req.method === 'GET' && req.url.startsWith('/versao-candidato.json')) {
      res.statusCode = 200; res.setHeader('Content-Type', 'application/json');
      return res.end(jsonVersao);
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
async function estagiar(nomeArquivo, buf) {
  const r = await area('estagiarCurriculo', { nomeArquivo, arquivoBase64: b64(buf) });
  if (r.status !== 200) throw new Error(`estagiar: ${r.status} ${JSON.stringify(r.data)}`);
  return r.data;
}

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- preparação: painel + verdades da leitura (API) ---------- */
await painel('seedUsers', { users: [{ id: 'augusto', label: 'Augusto', role: 'admin', pwHash: panel.hashPassword('Teste!Augusto#2026') }] }, process.env.PANEL_API_KEY);
const tokAugusto = (await painel('login', { username: 'augusto', password: 'Teste!Augusto#2026' })).data.token;
await painel('saveIdentification', { token: tokAugusto, nome: 'Augusto Teste', cargo: 'Admin', nomeFantasia: 'Empresa Teste', cnpj: '11222333000181', centroCusto: 'Matriz', emailRecuperacao: 'rec@teste.com', celularRecuperacao: '11987650000' });
const sugA = (await estagiar('cv-a.pdf', pdfFake(CV_A))).curriculo.sugestoes || {};
const sugB = (await estagiar('cv-b.pdf', pdfFake(CV_B))).curriculo.sugestoes || {};
check('PREP leitura de A sugere nome+celular+profissão', Boolean(sugA.nome && sugA.celular && sugA.profissao), JSON.stringify(sugA));
check('PREP leitura de B sugere nome+celular+profissão', Boolean(sugB.nome && sugB.celular && sugB.profissao), JSON.stringify(sugB));

/* ---------- FONTE: a proveniência existe na página ---------- */
{
  check('F1 fonte com a máquina de proveniência (origemEnv/escreverDaLeitura)',
    htmlPagina.includes('origemEnv') && htmlPagina.includes('escreverDaLeitura') && htmlPagina.includes('limparCamposDaLeitura'));
  check('F2 fonte com a zeragem do envio concluído (zerarTelaEnvio)',
    htmlPagina.includes('function zerarTelaEnvio()'));
  check('F3 versão do candidato é 1.19 (página + json) — pino atualizado na Etapa 98 (estava 1.17, já defasado na 1.18)',
    htmlPagina.includes("var VERSAO_CANDIDATO = '1.19';") && JSON.parse(jsonVersao).versao === '1.19');
}

/* ---------- PÁGINA (caminho real, reproduzindo o vídeo) ---------- */
const dirTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'proveniencia-'));
const arqA = path.join(dirTmp, 'cv-a.pdf'); fs.writeFileSync(arqA, pdfFake(CV_A));
const arqB = path.join(dirTmp, 'cv-b.pdf'); fs.writeFileSync(arqB, pdfFake(CV_B));
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'], protocolTimeout: 240000 });
async function novaPaginaEnvio() {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => { if (!String(e).includes('Failed to fetch')) errors.push(String(e)); });
  await page.goto(`${base}/participante/?ir=enviar`, { waitUntil: 'load', timeout: 60000 });
  await esperar(600);
  return { page, errors };
}
const campos = (page) => page.evaluate(() => ({
  nome: document.getElementById('env-nome').value,
  celular: document.getElementById('env-celular').value.replace(/\D/g, ''),
  area: document.getElementById('env-area').value,
  busca: document.getElementById('env-area-busca').value,
  resumo: document.getElementById('env-cv-resumo').textContent,
}));
async function anexar(page, arq) {
  const input = await page.$('#env-arquivo');
  await input.uploadFile(arq);
  await page.waitForFunction(() => (document.getElementById('env-cv-resumo') || {}).textContent.includes('Currículo anexado'), { timeout: 20000, polling: 200 });
  await esperar(250);
}

{ // (1) anexa A → descarta → limpo; anexa B → SÓ B
  const { page, errors } = await novaPaginaEnvio();
  await anexar(page, arqA);
  let c = await campos(page);
  check('1A anexou A → nome/celular/área são os de A', c.nome === sugA.nome && c.celular === CEL_A && c.area === sugA.profissao, JSON.stringify(c));
  await page.click('#env-cv-trocar');
  await esperar(700);
  c = await campos(page);
  check('1B DESCARTOU A → nome/celular/área/busca vazios (nada de A fica)', c.nome === '' && c.celular === '' && c.area === '' && c.busca === '', JSON.stringify(c));
  check('1C DESCARTOU A → resumo do anexo some', !c.resumo.includes('Currículo anexado'), c.resumo.slice(0, 80));
  await anexar(page, arqB);
  c = await campos(page);
  check('1D anexou B → campos são os de B', c.nome === sugB.nome && c.celular === CEL_B && c.area === sugB.profissao, JSON.stringify(c));
  check('1E anexou B → NENHUM resto de A na tela', !c.nome.includes('Misleyde') && c.celular !== CEL_A, JSON.stringify(c));
  check('1F zero erros de JS no caso do vídeo', errors.length === 0, errors.join(' | '));
  await page.close();
}

{ // (2) troca DIRETA de anexo (sem descartar antes): B substitui A
  const { page, errors } = await novaPaginaEnvio();
  await anexar(page, arqA);
  await anexar(page, arqB);
  const c = await campos(page);
  check('2A troca direta A→B → campos são os de B', c.nome === sugB.nome && c.celular === CEL_B && c.area === sugB.profissao, JSON.stringify(c));
  check('2B troca direta A→B → nenhum resto de A', !c.nome.includes('Misleyde') && c.celular !== CEL_A, JSON.stringify(c));
  check('2C zero erros de JS na troca direta', errors.length === 0, errors.join(' | '));
  await page.close();
}

{ // (3) A ENVIA → tela de envio zerada; recarregar não ressuscita nada
  const { page, errors } = await novaPaginaEnvio();
  await anexar(page, arqA);
  await page.click('label[for="env-dest-banco"]');
  await esperar(250);
  await page.click('#env-btn-concluir');
  await page.waitForFunction(() => {
    const t = document.getElementById('tela-enviado');
    return t && !t.classList.contains('escondido');
  }, { timeout: 20000, polling: 200 });
  const codigo = await page.evaluate(() => document.getElementById('enviado-codigo').textContent.trim());
  check('3A envio de A concluiu (código na tela final)', /^\d+$/.test(codigo), codigo);
  const z = await page.evaluate(() => ({
    nome: document.getElementById('env-nome').value,
    celular: document.getElementById('env-celular').value,
    area: document.getElementById('env-area').value,
    busca: document.getElementById('env-area-busca').value,
    vaga: document.getElementById('env-vaga').value,
    resumo: document.getElementById('env-cv-resumo').textContent,
    sugestoes: document.getElementById('env-sugestoes').textContent,
    excesso: document.getElementById('env-excesso-box').textContent,
    banco: document.getElementById('env-dest-banco').checked,
    vagaChk: document.getElementById('env-dest-vaga').checked,
    staged: sessionStorage.getItem('anm_staged_token'),
  }));
  check('3B pós-envio → campos TODOS vazios (nome/WhatsApp/área/busca/vaga)',
    z.nome === '' && z.celular === '' && z.area === '' && z.busca === '' && z.vaga === '', JSON.stringify(z));
  check('3C pós-envio → resumo/sugestões/excesso limpos e destinos desmarcados',
    z.resumo === '' && z.sugestoes === '' && z.excesso === '' && z.banco === false && z.vagaChk === false, JSON.stringify(z));
  check('3D pós-envio → staged token fora do sessionStorage (não renasce)', !z.staged, String(z.staged));
  await page.reload({ waitUntil: 'load', timeout: 60000 });
  await esperar(900);
  const c = await campos(page);
  check('3E recarregou → nenhum resumo de anexo e campos vazios',
    !c.resumo.includes('Currículo anexado') && c.nome === '' && c.celular === '' && c.area === '', JSON.stringify(c));
  check('3F zero erros de JS no envio+zeragem', errors.length === 0, errors.join(' | '));
  await page.close();
}

{ // (4) DIGITADO sobrevive: descarte e troca de anexo não apagam
  const { page, errors } = await novaPaginaEnvio();
  await anexar(page, arqA);
  await page.focus('#env-nome');
  await page.keyboard.down('Control'); await page.keyboard.press('a'); await page.keyboard.up('Control');
  await page.keyboard.type('Nome Digitado Pela Pessoa');
  await page.focus('#env-celular'); // blur do nome, como no uso real
  await esperar(200);
  await page.click('#env-cv-trocar');
  await esperar(700);
  let c = await campos(page);
  check('4A descartou → nome DIGITADO fica; celular/área da leitura saem',
    c.nome === 'Nome Digitado Pela Pessoa' && c.celular === '' && c.area === '', JSON.stringify(c));
  await anexar(page, arqB);
  c = await campos(page);
  check('4B anexou B → nome digitado CONTINUA; celular/área viram os de B',
    c.nome === 'Nome Digitado Pela Pessoa' && c.celular === CEL_B && c.area === sugB.profissao, JSON.stringify(c));
  check('4C zero erros de JS no cenário do digitado', errors.length === 0, errors.join(' | '));
  await page.close();
}

/* ---------- (5) API: reenvio legítimo do MESMO celular ---------- */
{
  const st1 = (await estagiar('cv-a.pdf', pdfFake(CV_A))).stagedToken;
  const r1 = await area('concluirEnvio', { stagedToken: st1, celular: CEL_A, nome: 'Misleyde Alves Rocha', destinos: { banco: { area: sugA.profissao } } });
  const cod1 = String(r1.data.codigo || '');
  check('5A primeiro envio de A conclui (código)', r1.status === 200 && /^\d+$/.test(cod1), `status=${r1.status}`);
  const st2 = (await estagiar('cv-a2.pdf', pdfFake(CV_A2))).stagedToken;
  const r2 = await area('concluirEnvio', { stagedToken: st2, celular: CEL_A, nome: 'Misleyde Alves Rocha', destinos: { banco: { area: sugA.profissao } } });
  check('5B reenvio do MESMO celular conclui e mantém o MESMO código',
    r2.status === 200 && String(r2.data.codigo || '') === cod1, `status=${r2.status} cod=${r2.data.codigo} vs ${cod1}`);
  const rt = await painel('textoCurriculo', { token: tokAugusto, codigo: cod1 });
  const texto = String((rt.data && (rt.data.texto || rt.data.textoCurriculo)) || JSON.stringify(rt.data));
  check('5C o currículo guardado virou o NOVO (marca do CV novo presente)', texto.includes('MARCA-CV-NOVO-DA-MESMA-PESSOA'), texto.slice(0, 120));
}

await browser.close();
server.close();
console.log(`\nRESULTADO: ${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
