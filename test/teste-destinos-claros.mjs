// Teste dos DESTINOS CLAROS do Envio Express (30 dez 2026, ordem do
// Augusto 12:19): os rótulos curtos ("Uma vaga" / "Banco de
// Oportunidades") viraram frases completas que o candidato lê e se
// corrige sozinho — VAGA ATIVA × BANCO DE OPORTUNIDADES — e quem
// chega pelo link da vaga cai direto nela, com a tela dizendo que
// NÃO é o Banco. Contrato com o servidor NÃO muda: destinos
// {vaga:{texto,origem,area}, banco:{area}} e caminhos gravados
// iguais. Mesmo padrão dos demais testes: API real + página real,
// KV em memória, tudo fictício.
// Rode: node test/teste-destinos-claros.mjs
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = 'chave-teste-destinos-claros';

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
const CV_JULIANA = [
  'Juliana Amostra Teste',
  'E-mail: juliana.teste@exemplo.com',
  'WhatsApp: (11) 90000-1111',
  'Nascimento: 10/05/1995',
  'CEP: 01311-200',
  'São Paulo - SP',
  'Experiência com vendas e atendimento.',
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
  return r.data.stagedToken;
}

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- preparação: admin + link de vaga fictício ---------- */
await painel('seedUsers', { users: [{ id: 'augusto', label: 'Augusto', role: 'admin', pwHash: panel.hashPassword('Teste!Augusto#2026') }] }, process.env.PANEL_API_KEY);
const tokAugusto = (await painel('login', { username: 'augusto', password: 'Teste!Augusto#2026' })).data.token;
await painel('saveIdentification', { token: tokAugusto, nome: 'Augusto Teste', cargo: 'Admin', nomeFantasia: 'Empresa Teste', cnpj: '11222333000181', centroCusto: 'Matriz', emailRecuperacao: 'rec@teste.com', celularRecuperacao: '11987650000' });
const linkId = (await painel('vagaLinkSalvar', { token: tokAugusto, vagaTexto: 'Auxiliar de Estoque', empresaNome: 'Empresa Fictícia Teste', modalidade: 'A' })).data.link.id;
check('preparação: link de vaga criado', Boolean(linkId), String(linkId));

/* ---------- FONTE: os textos velhos sumiram, os novos estão lá ---------- */
{
  check('F1 fonte sem o rótulo curto antigo "💼 Uma vaga"', !htmlPagina.includes('💼 Uma vaga'));
  check('F2 fonte sem o resumo antigo "guardar no Banco"', !htmlPagina.includes('guardar no Banco de Oportunidades.'));
  check('F3 fonte sem o texto antigo do link "Você veio pelo anúncio desta vaga"', !htmlPagina.includes('Você veio pelo anúncio desta vaga'));
  check('F4 fonte com "VAGA ATIVA" e a frase "Vi uma vaga e quero me candidatar a ELA"',
    htmlPagina.includes('💼 VAGA ATIVA') && htmlPagina.includes('Vi uma vaga e quero me candidatar a ELA'));
  check('F5 fonte com a explicação da vaga (rede social/site de empregos/indicação)',
    htmlPagina.includes('Você viu o anúncio numa rede social ou site de empregos — ou foi indicado para uma vaga.'));
  check('F6 fonte com "BANCO DE OPORTUNIDADES" e a frase "Não estou me candidatando a nenhuma vaga agora"',
    htmlPagina.includes('🏦 BANCO DE OPORTUNIDADES') && htmlPagina.includes('Não estou me candidatando a nenhuma vaga agora'));
  check('F7 fonte com a explicação do Banco (oportunidades futuras na área de interesse + visível e indicado para empresas parceiras)',
    htmlPagina.includes('Quero só deixar meu currículo para oportunidades futuras na minha área de interesse — ele fica visível e pode ser indicado para empresas parceiras.'));
  check('F8 cabeçalho novo "Para onde vai o seu currículo?"', htmlPagina.includes('Para onde vai o seu currículo?'));
  check('F9 campo novo "Qual vaga você viu?"', htmlPagina.includes('Qual vaga você viu?'));
  check('F10 termo proibido "prioridade" segue fora da página do candidato', !/prioridade/i.test(htmlPagina));
}

/* ---------- API: o contrato dos destinos NÃO mudou ---------- */
{
  const staged = await estagiar('cv-j.pdf', pdfFake(CV_JULIANA));
  const r = await area('concluirEnvio', { stagedToken: staged, celular: '11900001111', nome: 'Juliana Amostra Teste', destinos: {} });
  check('D1 concluir SEM destino → erro (destino continua obrigatório)', r.status !== 200, `status=${r.status}`);
}
{
  const staged = await estagiar('cv-j.pdf', pdfFake(CV_JULIANA));
  const r = await area('concluirEnvio', { stagedToken: staged, celular: '11900001111', nome: 'Juliana Amostra Teste', destinos: { banco: { area: 'Vendas' } } });
  const cod = String(r.data.codigo || '');
  check('D2 só BANCO conclui (200 + código)', r.status === 200 && /^\d+$/.test(cod), `status=${r.status}`);
  const rp = await painel('lookupParticipant', { token: tokAugusto, codigo: cod });
  const caminhos = (rp.data.curriculo && rp.data.curriculo.caminhos) || [];
  check('D3 painel lê caminhos = [banco]', JSON.stringify(caminhos) === '["banco"]', JSON.stringify(caminhos));
}
{
  const staged = await estagiar('cv-j.pdf', pdfFake(CV_JULIANA));
  const r = await area('concluirEnvio', { stagedToken: staged, celular: '11900001111', nome: 'Juliana Amostra Teste', destinos: { vaga: { texto: 'Atendente de Loja', origem: 'instagram', area: 'Vendas' } } });
  const cod = String(r.data.codigo || '');
  check('D4 só VAGA conclui (200 + código)', r.status === 200 && /^\d+$/.test(cod), `status=${r.status}`);
  const rp = await painel('lookupParticipant', { token: tokAugusto, codigo: cod });
  const caminhos = (rp.data.curriculo && rp.data.curriculo.caminhos) || [];
  check('D5 painel lê caminhos = [vaga] e a vaga escrita', JSON.stringify(caminhos) === '["vaga"]' && rp.data.curriculo.vagaTexto === 'Atendente de Loja',
    `${JSON.stringify(caminhos)} ${rp.data.curriculo && rp.data.curriculo.vagaTexto}`);
}
{
  const staged = await estagiar('cv-j.pdf', pdfFake(CV_JULIANA));
  const r = await area('concluirEnvio', { stagedToken: staged, celular: '11900001111', nome: 'Juliana Amostra Teste', destinos: { vaga: { texto: 'Atendente de Loja', origem: 'indicacao', area: 'Vendas' }, banco: { area: 'Vendas' } } });
  const cod = String(r.data.codigo || '');
  const rp = await painel('lookupParticipant', { token: tokAugusto, codigo: cod });
  const caminhos = (rp.data.curriculo && rp.data.curriculo.caminhos) || [];
  check('D6 os DOIS destinos concluem e o painel lê os dois', r.status === 200 && caminhos.includes('vaga') && caminhos.includes('banco'), JSON.stringify(caminhos));
}
{
  const staged = await estagiar('cv-j.pdf', pdfFake(CV_JULIANA));
  const r = await area('concluirEnvio', { stagedToken: staged, celular: '11900001111', nome: 'Juliana Amostra Teste', destinos: { vaga: { texto: 'Auxiliar de Estoque', origem: 'direto', area: 'Logística e Estoque' } }, vagaLinkId: linkId });
  const cod = String(r.data.codigo || '');
  check('D7 envio pelo LINK da vaga conclui (200 + código)', r.status === 200 && /^\d+$/.test(cod), `status=${r.status} ${JSON.stringify(r.data).slice(0, 160)}`);
  const rp = await painel('lookupParticipant', { token: tokAugusto, codigo: cod });
  check('D8 o vínculo com o link da vaga nasceu no registro', JSON.stringify(rp.data).includes(linkId), JSON.stringify(rp.data).slice(0, 200));
}

/* ---------- PÁGINA: leitura dos destinos e fluxos ---------- */
const dirTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'destinos-claros-'));
const arqCv = path.join(dirTmp, 'cv.pdf');
fs.writeFileSync(arqCv, pdfFake(CV_JULIANA));
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'], protocolTimeout: 240000 });
async function novaPaginaEnvio(extra = '') {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => { if (!String(e).includes('Failed to fetch')) errors.push(String(e)); });
  await page.goto(`${base}/participante/?ir=enviar${extra}`, { waitUntil: 'load', timeout: 60000 });
  await esperar(600);
  return { page, errors };
}
const textoDe = (page, sel) => page.evaluate((s) => (document.querySelector(s) || { textContent: '' }).textContent.replace(/\s+/g, ' ').trim(), sel);

{
  const { page, errors } = await novaPaginaEnvio();
  const bloco = await page.evaluate(() => {
    const b = document.querySelector('#env-dest-vaga').closest('.express-bloco');
    return b.textContent.replace(/\s+/g, ' ');
  });
  check('P1 o bloco mostra as DUAS frases completas + explicações',
    bloco.includes('VAGA ATIVA') && bloco.includes('Vi uma vaga e quero me candidatar a ELA')
    && bloco.includes('rede social ou site de empregos') && bloco.includes('BANCO DE OPORTUNIDADES')
    && bloco.includes('Não estou me candidatando a nenhuma vaga agora') && bloco.includes('oportunidades futuras'), bloco.slice(0, 220));
  await page.click('label[for="env-dest-banco"]');
  await esperar(250);
  const resBanco = await textoDe(page, '#env-escolha-resumo');
  check('P2 marcar o BANCO → resumo novo ("não é para uma vaga de agora")', resBanco.includes('não é para uma vaga de agora'), resBanco);
  await page.click('label[for="env-dest-vaga"]');
  await esperar(250);
  const resAmbos = await textoDe(page, '#env-escolha-resumo');
  check('P3 os DOIS marcados → resumo "Suas escolhas ... os dois juntos"', resAmbos.includes('Suas escolhas') && resAmbos.includes('os dois juntos'), resAmbos);
  const labelVaga = await textoDe(page, '#env-vaga-box label');
  check('P4 com a vaga marcada, o campo pergunta "Qual vaga você viu?"', labelVaga.includes('Qual vaga você viu?'), labelVaga);
  await page.click('label[for="env-dest-banco"]');
  await esperar(250);
  const resVaga = await textoDe(page, '#env-escolha-resumo');
  check('P5 só a VAGA → resumo novo ("é para ELA que o currículo vai")', resVaga.includes('é para ELA que o currículo vai'), resVaga);
  check('P6 zero erros de JS na leitura dos destinos', errors.length === 0, errors.join(' | '));
  await page.close();
}

{
  // Sem destino: o erro novo aparece; com vaga sem nome: o erro novo.
  const { page, errors } = await novaPaginaEnvio();
  const input = await page.$('#env-arquivo');
  await input.uploadFile(arqCv);
  await page.waitForFunction(() => (document.getElementById('env-cv-resumo') || {}).textContent.includes('Currículo anexado'), { timeout: 20000, polling: 200 });
  await page.evaluate(() => { const s = document.getElementById('env-area'); s.value = 'Vendas'; });
  await page.click('#env-btn-concluir');
  await esperar(600);
  const erroDest = await textoDe(page, '#env-erro-dest');
  check('P7 concluir SEM destino → erro novo cristalino', erroDest.includes('Escolha para onde vai o seu currículo'), erroDest);
  await page.click('label[for="env-dest-vaga"]');
  await esperar(200);
  await page.click('#env-btn-concluir');
  await esperar(600);
  const erroVaga = await textoDe(page, '#env-erro-dest');
  check('P8 VAGA sem o nome dela → erro novo aponta o campo certo', erroVaga.includes('Para a VAGA ATIVA') && erroVaga.includes('Qual vaga você viu?'), erroVaga);
  await page.type('#env-vaga', 'Atendente de Loja');
  await page.click('#env-btn-concluir');
  await page.waitForFunction(() => {
    const t = document.getElementById('tela-enviado');
    return t && !t.classList.contains('escondido');
  }, { timeout: 20000, polling: 200 });
  const detalhes = await textoDe(page, '#enviado-detalhes');
  check('P9 concluiu e a tela final nomeia "a vaga ativa que você escolheu"', detalhes.includes('para a vaga ativa que você escolheu'), detalhes);
  check('P10 zero erros de JS no fluxo completo', errors.length === 0, errors.join(' | '));
  await page.close();
}

{
  // Link da vaga: cai direto nela, dizendo que NÃO é o Banco.
  const { page, errors } = await novaPaginaEnvio(`&vaga=${encodeURIComponent(linkId)}`);
  await page.waitForFunction(() => {
    const el = document.getElementById('env-vaga-link-info');
    return el && !el.classList.contains('escondido') && el.textContent.includes('ESTA vaga');
  }, { timeout: 20000, polling: 250 });
  const caixa = await textoDe(page, '#env-vaga-link-info');
  check('P11 caixa do link: "Você está se candidatando a ESTA vaga" + nome da vaga — ETAPA 98: SEM o nome da empresa',
    caixa.includes('Você está se candidatando a ESTA vaga') && caixa.includes('Auxiliar de Estoque') && !caixa.includes('Empresa Fictícia Teste'), caixa);
  check('P12 caixa do link: diz com todas as letras que NÃO é o Banco', caixa.includes('não é o Banco de Oportunidades'), caixa);
  const estado = await page.evaluate(() => ({
    vaga: document.getElementById('env-dest-vaga').checked,
    banco: document.getElementById('env-dest-banco').checked,
    texto: document.getElementById('env-vaga').value,
  }));
  check('P13 destino VAGA nasce marcado, BANCO desmarcado, vaga preenchida',
    estado.vaga === true && estado.banco === false && estado.texto === 'Auxiliar de Estoque', JSON.stringify(estado));
  check('P14 zero erros de JS no fluxo do link', errors.length === 0, errors.join(' | '));
  await page.close();
}

await browser.close();
server.close();
console.log(`\nRESULTADO: ${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
