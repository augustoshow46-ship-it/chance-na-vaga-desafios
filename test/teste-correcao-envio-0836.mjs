// Teste da CORREÇÃO das 08:36 (22 dez 2026) — o Augusto testou o
// fluxo novo (Etapa 21) e reportou 3 problemas reais:
//   1) O CÓDIGO ÚNICO não apareceu em destaque na tela final.
//      → a tela final mostra o código GIGANTE, com o texto dele
//        ("Anote esse número, guarde esse número — esse número é
//        seu") + a explicação curta de como voltar (código + celular
//        → Código de Validação de Acesso por SMS).
//   2) A CONFERÊNCIA tem que acontecer TAMBÉM NO ENVIO (vale junto
//      com a da volta): celular digitado ≠ número de dentro do
//      currículo (leitura CERTA de PDF/Word) → 409, o envio NÃO
//      conclui, e a tela mostra o alerta VERMELHO PISCANDO com o
//      nome do arquivo e o botão pra VER o currículo anexado.
//      Foto/leitura incerta → conclui sem alerta (trava de certeza).
//      Divergência simples (só DDD) → não bloqueia no envio.
//      E o botão de concluir NUNCA fica sem resposta visual.
//      ⚠️ ETAPA 40 (23 dez 2026, ordem do Augusto das 18:12–18:38,
//      implantação 20:07) MUDOU O ITEM 2: o TELEFONE não é mais
//      conferido no envio — divergência de celular NÃO barra mais o
//      concluirEnvio (quem barra é o dado pessoal em EXCESSO, que
//      vira PENDENTE; ver teste-pendente-validacao.mjs). A
//      divergência de celular é tratada na VOLTA
//      (conferirAntesDoCodigo + conferência pós-validação). Os
//      blocos S/P/M2 abaixo foram adaptados pra essa ordem nova; os
//      itens 1 (código gigante) e 3 (destino marcado) seguem iguais.
//   3) O DESTINO tem que ficar MARCADO NA HORA do toque (borda verde
//      + selo "✅ SUA ESCOLHA" + linha-resumo) — os dois juntos.
// API real (KV em memória, provedor falso) + página real no
// puppeteer contra o MESMO servidor. TUDO fictício.
// Rode: node test/teste-correcao-envio-0836.mjs
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = 'chave-teste-correcao-0836';

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');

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
const CV_DIVERGENTE = [ // número de dentro: (11) 90000-1111
  'Juliana Amostra Teste', 'E-mail: juliana.teste@exemplo.com',
  'WhatsApp: (11) 90000-1111', 'Nascimento: 10/05/1995',
  'CEP: 01311-200', 'São Paulo - SP', 'Experiência com vendas e atendimento.',
];
const CV_SEM_DDD = [ // número de dentro sem DDD: 98888-0003
  'Maria Amostra Teste', 'E-mail: maria.teste@exemplo.com',
  'Celular: 98888-0003', 'Nascimento: 10/05/1995',
  'CEP: 01311-200', 'São Paulo - SP', 'Experiência com atendimento.',
];
const CV_PAGINA = [ // número de dentro: (21) 97000-3333
  'Paulo Amostra Teste', 'E-mail: paulo.teste@exemplo.com',
  'WhatsApp: (21) 97000-3333', 'Nascimento: 10/05/1995',
  'CEP: 20040-020', 'Rio de Janeiro - RJ', 'Experiência com logística.',
];
const FOTO_FAKE = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8]);

// ---------- servidor: API real + a página real ----------
const enviados = new Map();
const htmlPagina = fs.readFileSync(new URL('../participante/index.html', import.meta.url), 'utf8');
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
async function confirmar(celular) {
  const r1 = await area('solicitarConfirmacao', { celular });
  if (r1.status !== 200) throw new Error(`solicitarConfirmacao ${celular}: ${r1.status} ${JSON.stringify(r1.data)}`);
  const r2 = await area('confirmarCodigo', { celular, codigo: enviados.get(celular) });
  if (r2.status !== 200) throw new Error(`confirmarCodigo ${celular}: ${r2.status} ${JSON.stringify(r2.data)}`);
  return r2.data.token;
}
const b64 = (buf) => buf.toString('base64');
async function estagiar(nomeArquivo, buf) {
  const r = await area('estagiarCurriculo', { nomeArquivo, arquivoBase64: b64(buf) });
  if (r.status !== 200) throw new Error(`estagiar ${nomeArquivo}: ${r.status} ${JSON.stringify(r.data)}`);
  return r.data.stagedToken;
}

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

/* ============ API — baixarEstagiado (a pessoa confere o arquivo) ==== */
{
  const staged = await estagiar('cv-divergente.pdf', pdfFake(CV_DIVERGENTE));
  let r = await area('estagiadoResumo', { stagedToken: staged });
  check('S3 o anexo estagiado tem resumo (nada se perdeu)', r.status === 200, `status=${r.status}`);
  r = await area('baixarEstagiado', { stagedToken: staged });
  check('S4 baixarEstagiado devolve o arquivo exato da pessoa (pra ela conferir o número)',
    r.status === 200 && r.data.mime === 'application/pdf' && Buffer.from(r.data.arquivoBase64 || '', 'base64').equals(pdfFake(CV_DIVERGENTE)), `status=${r.status}`);
  r = await area('baixarEstagiado', { stagedToken: 'a'.repeat(64) });
  check('S5 baixarEstagiado com token inexistente → 404', r.status === 404, `status=${r.status}`);
}

/* ===== API — divergência CERTA de celular NÃO barra mais (Etapa 40) = */
const CEL_ERRADO = '11911112222';   // digita este…
const CEL_DO_CV = '11900001111';    // …mas o CV tem este dentro
{
  const staged = await estagiar('cv-divergente.pdf', pdfFake(CV_DIVERGENTE));
  const rr = await area('registrarResultado', { resultado: { desafio: 'Desafio das Profissões', area: 'Vendas', pontuacao: 800, acertos: 6, questoes_respondidas: 7, total_questoes: 7, nivel: 'Bem preparado', detalhe: '1) acertou' } });
  const resTok = rr.data.resultadoToken;
  check('preparação: resultado registrado gera token', rr.status === 200 && /^[0-9a-f]{64}$/.test(resTok || ''));

  let r = await area('concluirEnvio', { stagedToken: staged, celular: CEL_ERRADO, nome: 'Juliana Amostra Teste', destinos: { banco: { area: 'Vendas' } }, resultadoTokens: [resTok], resultadoToken: resTok });
  check('S1 ETAPA 40: divergência CERTA de celular no envio → NÃO barra (conclui 200 com código)',
    r.status === 200 && /^\d+$/.test(String(r.data.codigo || '')) && !r.data.divergenciaCelular && !r.data.pendente, `status=${r.status} ${JSON.stringify(r.data)}`);
  const codigoJuliana = String(r.data.codigo || '');
  check('S2 o token de resultado foi consumido na conclusão (anexou agora)',
    r.data.resultadoAnexado === true, JSON.stringify(r.data));
  check('S7 o anexo foi consumido pela conclusão (resumo do estagiado some)',
    (await area('estagiadoResumo', { stagedToken: staged })).status === 404, '');

  // A divergência continua existindo — tratada na VOLTA, como o
  // Augusto mandou na Etapa 40: a varredura antes do código aponta.
  r = await area('conferirAntesDoCodigo', { codigo: codigoJuliana, celular: CEL_ERRADO });
  check('S6a na VOLTA, a varredura aponta a divergência (veredito divergente)',
    r.status === 200 && r.data.veredito === 'divergente', `status=${r.status} ${JSON.stringify(r.data)}`);
  r = await area('conferirAntesDoCodigo', { codigo: codigoJuliana, celular: CEL_DO_CV });
  check('S6b o número de dentro do CV NÃO é o cadastrado → posse não bate (nao-encontrado, neutro)',
    r.status === 200 && r.data.veredito === 'nao-encontrado', `status=${r.status} ${JSON.stringify(r.data)}`);
}

/* ================= API — divergência simples e foto NÃO bloqueiam ===== */
{
  const staged = await estagiar('cv-sem-ddd.pdf', pdfFake(CV_SEM_DDD));
  const r = await area('concluirEnvio', { stagedToken: staged, celular: '11988880003', nome: 'Maria Amostra Teste', destinos: { banco: { area: 'Atendimento e Call Center' } } });
  check('S8 divergência SIMPLES (só DDD) no envio → conclui 200, sem bloquear', r.status === 200 && Boolean(r.data.codigo), `status=${r.status} ${JSON.stringify(r.data)}`);
}
{
  const staged = await estagiar('foto.jpg', FOTO_FAKE);
  const r = await area('concluirEnvio', { stagedToken: staged, celular: '31977776666', nome: 'Foto Amostra Teste', destinos: { vaga: { texto: 'Atendente', area: 'Atendimento e Call Center' } } });
  check('S9 FOTO (leitura incerta) no envio → conclui 200, sem alerta e sem bloqueio',
    r.status === 200 && Boolean(r.data.codigo) && !r.data.divergenciaCelular, `status=${r.status} ${JSON.stringify(r.data)}`);
}

/* ================= PÁGINA — destinos marcados na hora ================= */
const dirTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'correcao0836-'));
const arqCvPagina = path.join(dirTmp, 'cv-pagina.pdf');
fs.writeFileSync(arqCvPagina, pdfFake(CV_PAGINA));
const arqFoto = path.join(dirTmp, 'foto.jpg');
fs.writeFileSync(arqFoto, FOTO_FAKE);

const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'], protocolTimeout: 240000 });
async function novaPaginaEnvio() {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => { if (!String(e).includes('Failed to fetch')) errors.push(String(e)); });
  await page.goto(`${base}/participante/?ir=enviar`, { waitUntil: 'load', timeout: 60000 });
  await esperar(500);
  return { page, errors };
}
const visivel = (page, sel) => page.evaluate((s) => {
  const el = document.querySelector(s);
  if (!el) return false;
  const cs = getComputedStyle(el);
  return !el.classList.contains('escondido') && cs.display !== 'none' && cs.visibility !== 'hidden';
}, sel);

{
  const { page, errors } = await novaPaginaEnvio();
  await page.click('label[for="env-dest-vaga"]');
  await esperar(250);
  let st = await page.evaluate(() => {
    const lab = document.querySelector('label[for="env-dest-vaga"]');
    const selo = lab.querySelector('.cv-escolhido');
    return {
      sel: lab.classList.contains('sel'),
      seloVisivel: selo && getComputedStyle(selo).display !== 'none',
      borda: getComputedStyle(lab).borderTopColor,
      resumo: (document.getElementById('env-escolha-resumo') || {}).textContent || '',
    };
  });
  check('P1 tocou na VAGA → marcada na hora (classe + selo visível + borda verde)',
    st.sel && st.seloVisivel && st.borda === 'rgb(8, 126, 83)', JSON.stringify(st)); // verde da paleta do Modelo A/estudo GPT (#087E53; era rgb(29,158,87)=#1d9e57 até 22 dez)
  check('P2 resumo confirma: "Sua escolha" da vaga', st.resumo.includes('Sua escolha'), st.resumo);
  await page.click('label[for="env-dest-banco"]');
  await esperar(250);
  st = await page.evaluate(() => ({
    vaga: document.querySelector('label[for="env-dest-vaga"]').classList.contains('sel'),
    banco: document.querySelector('label[for="env-dest-banco"]').classList.contains('sel'),
    resumo: (document.getElementById('env-escolha-resumo') || {}).textContent || '',
  }));
  check('P3 tocou no BANCO também → os DOIS marcados juntos', st.vaga && st.banco, JSON.stringify(st));
  check('P4 resumo confirma os dois juntos', st.resumo.includes('os dois juntos'), st.resumo);
  await page.click('label[for="env-dest-vaga"]');
  await esperar(250);
  st = await page.evaluate(() => ({
    vaga: document.querySelector('label[for="env-dest-vaga"]').classList.contains('sel'),
    banco: document.querySelector('label[for="env-dest-banco"]').classList.contains('sel'),
  }));
  check('P5 destocou a vaga → só o Banco segue marcado', !st.vaga && st.banco, JSON.stringify(st));
  check('P6 zero erros de JS na página', errors.length === 0, errors.join(' | '));
  await page.close();
}

/* ===== PÁGINA — divergência de celular NÃO barra mais (Etapa 40) ==== */
{
  const { page, errors } = await novaPaginaEnvio();
  const input = await page.$('#env-arquivo');
  await input.uploadFile(arqCvPagina);
  await page.waitForFunction(() => (document.getElementById('env-cv-resumo') || {}).textContent.includes('Currículo anexado'), { timeout: 20000, polling: 200 });
  // ENVIO EXPRESS (29 dez): o anexo PRÉ-PREENCHE nome/celular com a
  // leitura confiante do CV — o teste limpa os campos antes de
  // digitar os valores do cenário (page.type anexa ao que já está).
  await page.evaluate(() => { document.getElementById('env-nome').value = ''; document.getElementById('env-celular').value = ''; });
  await page.type('#env-nome', 'Paulo Amostra Teste');
  await page.click('label[for="env-dest-banco"]');
  await page.evaluate(() => { const s = document.getElementById('env-area'); s.value = s.options[0].value; });
  await page.type('#env-celular', '21988884444'); // número DIFERENTE do CV (21970003333) — Etapa 40: não barra no envio
  await page.click('#env-btn-concluir');
  await page.waitForFunction(() => {
    const t = document.getElementById('tela-enviado');
    return t && !t.classList.contains('escondido');
  }, { timeout: 20000, polling: 200 });
  const fim = await page.evaluate(() => {
    const cod = document.getElementById('enviado-codigo');
    return {
      codigo: cod.textContent.trim(),
      fontePx: parseFloat(getComputedStyle(cod).fontSize),
      corpo: document.getElementById('tela-enviado').textContent.replace(/\s+/g, ' '),
      alertaSumiu: document.getElementById('env-alerta-divergencia').classList.contains('escondido'),
    };
  });
  check('P7 ETAPA 40: celular diferente do CV → a página CONCLUI (a divergência é tratada na volta)', /^\d{4,}$/.test(fim.codigo), fim.codigo);
  check('P8 o alerta de divergência do envio NÃO aparece mais', fim.alertaSumiu === true);
  check('P13 o CÓDIGO aparece na tela final', /^\d{4,}$/.test(fim.codigo), fim.codigo);
  check('P14 o código está GIGANTE (fonte ≥ 46px)', fim.fontePx >= 46, String(fim.fontePx));
  check('P15 texto dele na tela final: "Anote esse número, guarde esse número"', fim.corpo.includes('Anote esse número, guarde esse número'), '');
  check('P16 explicação curta de como voltar (código + celular → Código de Validação de Acesso)',
    fim.corpo.includes('Código de Validação de Acesso') && fim.corpo.includes('seu celular'), '');
  check('P17 zero erros de JS no fluxo completo', errors.length === 0, errors.join(' | '));
  await page.close();
}

/* ============ PÁGINA — foto conclui sem alerta ======================== */
{
  const { page, errors } = await novaPaginaEnvio();
  const input = await page.$('#env-arquivo');
  await input.uploadFile(arqFoto);
  await page.waitForFunction(() => (document.getElementById('env-cv-resumo') || {}).textContent.includes('Currículo anexado'), { timeout: 20000, polling: 200 });
  await page.type('#env-nome', 'Foto Amostra Teste');
  await page.click('label[for="env-dest-vaga"]');
  await page.type('#env-vaga', 'Atendente');
  await page.evaluate(() => { const s = document.getElementById('env-area'); s.value = 'Atendimento e Call Center'; }); // ENVIO EXPRESS: seletor único
  await page.type('#env-celular', '41966665555');
  await page.click('#env-btn-concluir');
  await page.waitForFunction(() => {
    const t = document.getElementById('tela-enviado');
    return t && !t.classList.contains('escondido');
  }, { timeout: 20000, polling: 200 });
  const st = await page.evaluate(() => ({
    codigo: (document.getElementById('enviado-codigo') || {}).textContent.trim(),
    alerta: !document.getElementById('env-alerta-divergencia').classList.contains('escondido'),
  }));
  check('P18 FOTO pela página → conclui, código na tela e NENHUM alerta', /^\d{4,}$/.test(st.codigo) && st.alerta === false, JSON.stringify(st));
  check('P19 zero erros de JS no fluxo da foto', errors.length === 0, errors.join(' | '));
  await page.close();
}

/* ============ ADENDOS DAS 08:45 ===================================== */
/* M1/M2 — currículo com 2 números: vale QUALQUER um deles */
/* (25 dez 2026, Etapa "9 a mais": o 2º número do CV fictício era
   11922223333 — formato que a PREVENÇÃO nova barra de propósito
   (fixo com 9 a mais). Trocado por 11962223333, celular inequívoco;
   o cenário M1/M2 não muda.) */
const CV_DOIS_NUMEROS = [
  'Dois Numeros Teste', 'E-mail: dois.teste@exemplo.com',
  'WhatsApp: (11) 90000-1111', 'Celular: (11) 96222-3333',
  'Nascimento: 10/05/1995', 'CEP: 01311-200', 'São Paulo - SP', 'Experiência com vendas.',
];
let codigoDois = '';
{
  const staged = await estagiar('cv-dois.pdf', pdfFake(CV_DOIS_NUMEROS));
  let r = await area('concluirEnvio', { stagedToken: staged, celular: '11962223333', nome: 'Dois Numeros Teste', destinos: { banco: { area: 'Vendas' } } });
  codigoDois = String(r.data.codigo || '');
  check('M1 CV com 2 números: digitou o SEGUNDO → conclui (vale qualquer um deles)', r.status === 200 && Boolean(codigoDois), `status=${r.status} ${JSON.stringify(r.data)}`);
  const staged2 = await estagiar('cv-dois2.pdf', pdfFake(CV_DOIS_NUMEROS));
  r = await area('concluirEnvio', { stagedToken: staged2, celular: '11955554444', nome: 'Dois Numeros Teste', destinos: { banco: { area: 'Vendas' } } });
  check('M2 ETAPA 40: CV com 2 números + um TERCEIRO digitado → NÃO barra no envio (conclui 200, mesmo código do celular novo)',
    r.status === 200 && Boolean(r.data.codigo) && !r.data.divergenciaCelular, `status=${r.status} ${JSON.stringify(r.data)}`);
  const codigoTres = String(r.data.codigo || '');
  r = await area('conferirAntesDoCodigo', { codigo: codigoTres, celular: '11955554444' });
  check('M2b …e a divergência aparece na VOLTA (veredito divergente)', r.status === 200 && r.data.veredito === 'divergente', `status=${r.status} ${JSON.stringify(r.data)}`);
}

/* M3 — Área do Participante: CNPJ de empresa NUNCA aparece */
{
  const USERS = [{ id: 'danilo', label: 'Danilo', role: 'recruiter', senha: 'Teste!Danilo#2026' }];
  await painel('seedUsers', { users: USERS.map((u) => ({ id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha) })) }, process.env.PANEL_API_KEY);
  let r = await painel('login', { username: 'danilo', password: USERS[0].senha });
  const tokDanilo = r.data.token;
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const rr = s % 11; return rr < 2 ? 0 : 11 - rr; };
  const base12 = '112223330001';
  const cnpjRecrutador = base12 + String(dig(base12)) + String(dig(base12 + dig(base12)));
  await painel('saveIdentification', { token: tokDanilo, nome: 'Danilo Teste', cargo: 'Recrutador', nomeFantasia: 'Empresa Teste', cnpj: cnpjRecrutador, centroCusto: 'Matriz', emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });
  r = await painel('lookupParticipant', { token: tokDanilo, codigo: codigoDois });
  check('M3a preparação: recrutador (com CNPJ na identificação) abriu o cartão → vista registrada', r.status === 200, `status=${r.status}`);
  const tokSess = await confirmar('11962223333');
  r = await area('consultar', { token: tokSess, codigo: codigoDois });
  const json = JSON.stringify(r.data);
  check('M3b consultar: quem viu aparece com o 1º nome — ETAPA 98: SEM nome da empresa', r.status === 200 && (r.data.visualizacoes || []).length >= 1 && r.data.visualizacoes[0].nome === 'Danilo' && !JSON.stringify(r.data.visualizacoes).includes('Empresa Teste'), JSON.stringify(r.data.visualizacoes || []));
  check('M3c consultar: NENHUM CNPJ no retorno (nem o valor, nem a chave, nem o formato)',
    !json.includes(cnpjRecrutador) && !/cnpj/i.test(json) && !/\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/.test(json), json.slice(0, 300));
  check('M3d a vista expõe SÓ nome + quando + entrouEmAnalise (ETAPA 98: sem campo de empresa)', (r.data.visualizacoes || []).every((v) => Object.keys(v).sort().join(',') === 'entrouEmAnalise,nome,quando'), JSON.stringify(r.data.visualizacoes || []));
}

/* M4 — botão de WhatsApp na Área (página) */
{
  const page = await browser.newPage();
  await page.goto(`${base}/participante/`, { waitUntil: 'load', timeout: 60000 });
  await esperar(400);
  const wpp = await page.evaluate(() => {
    const a = Array.from(document.querySelectorAll('a')).find((x) => (x.href || '').startsWith('https://wa.me/551124507806')); // OFICIAL 7806 (a troca temporária da campanha foi revertida na Etapa 106)
    if (!a) return null;
    let bloco = a;
    for (let i = 0; i < 4 && bloco.parentElement; i++) bloco = bloco.parentElement;
    return { href: a.href, texto: (bloco.textContent || '').replace(/\s+/g, ' ') };
  });
  check('M4a botão de WhatsApp pro destino OFICIAL (wa.me/551124507806 — Etapa 106) na entrada da Área', Boolean(wpp), '');
  check('M4b o bloco diz que um caminho só basta (aqui OU WhatsApp vale igual)', Boolean(wpp) && wpp.texto.includes('um caminho só basta'), wpp ? wpp.texto.slice(0, 200) : '');
  check('M4c o link leva mensagem pronta', Boolean(wpp) && wpp.href.includes('text='), wpp ? wpp.href : '');
  await page.close();
}

/* M5 — sessão de 24 horas no aparelho (ordem do Augusto, 30 dez 2026; substitui os 30 dias do Acesso Fácil) + Sair encerra na hora */
const CV_SESSAO = [
  'Sessao Teste', 'E-mail: sessao.teste@exemplo.com',
  'WhatsApp: (11) 96666-1111', 'Nascimento: 10/05/1995',
  'CEP: 01311-200', 'São Paulo - SP', 'Experiência com atendimento.',
];
let codigoSessao = '';
{
  const staged = await estagiar('cv-sessao.pdf', pdfFake(CV_SESSAO));
  const r = await area('concluirEnvio', { stagedToken: staged, celular: '11966661111', nome: 'Sessao Teste', destinos: { banco: { area: 'Vendas' } } });
  codigoSessao = String(r.data.codigo || '');
  check('M5a preparação: participante da sessão criado', r.status === 200 && Boolean(codigoSessao), `status=${r.status}`);
}
{
  const page = await browser.newPage();
  await page.goto(`${base}/participante/`, { waitUntil: 'load', timeout: 60000 });
  await esperar(400);
  // ETAPA 107: o campo pode vir PRÉ-PREENCHIDO com o celular do
  // último envio neste aparelho (cenários anteriores desta
  // bateria) — a pessoa que quer OUTRO número apaga e digita;
  // aqui a bateria faz o mesmo antes de digitar.
  await page.evaluate(() => {
    const c = document.getElementById('celular');
    c.value = '';
    c.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.type('#celular', '11966661111');
  // VARREDURA NA VOLTA (22 dez, 09:04): o Passo 1 agora pede também o
  // Código Único e confere ANTES de liberar o botão do SMS — o CV da
  // Sessao Teste tem o MESMO número (11966661111) → veredito "bate".
  await page.type('#codigo-entrada', codigoSessao);
  // ETAPA 104: um toque só no botão verde — a varredura roda dentro
  // dele e o SMS sai no mesmo toque; a confirmação é AUTOMÁTICA ao
  // completar os 6 dígitos (não existe mais botão de confirmar).
  await page.click('#btn-enviar-codigo');
  await page.waitForFunction(() => !document.getElementById('passo-2').classList.contains('escondido'), { timeout: 20000, polling: 200 });
  const codigoSms = enviados.get('11966661111');
  check('M5b código de validação saiu pelo provedor (1 SMS)', /^\d{6}$/.test(codigoSms || ''), String(codigoSms));
  await page.type('#codigo-confirmacao', codigoSms);
  // ETAPA 107: com o Código Único digitado no Passo 1, a validação
  // conduz DIRETO à consulta (ela roda sozinha com o código que a
  // varredura pré-preencheu) — a tela do resultado abre sem o
  // toque em "Ver meu andamento".
  await page.waitForFunction(() => !document.getElementById('tela-resultado').classList.contains('escondido'), { timeout: 20000, polling: 200 });
  const gravada = await page.evaluate(() => ({
    token: localStorage.getItem('part_token') || '',
    expira: Number(localStorage.getItem('part_token_expira') || 0),
  }));
  check('M5c sessão gravada NO APARELHO (localStorage) valendo ~24 horas (ordem do Augusto, 30 dez 2026 — substitui os 30 dias do Acesso Fácil)',
    gravada.token.length >= 32 && gravada.expira > Date.now() + 23 * 3600 * 1000 && gravada.expira < Date.now() + 25 * 3600 * 1000, JSON.stringify(gravada));
  check('M5d consulta completa na primeira visita (automática pós-validação — Etapa 107)', true);

  // Nova aba (sessionStorage NÃO atravessa; localStorage sim):
  // entra DIRETO no Passo 3, sem pedir código novo.
  const page2 = await browser.newPage();
  await page2.goto(`${base}/participante/`, { waitUntil: 'load', timeout: 60000 });
  await esperar(600);
  const direto = await page2.evaluate(() => ({
    passo1: document.getElementById('passo-1').classList.contains('escondido'),
    passo3: !document.getElementById('passo-3').classList.contains('escondido'),
  }));
  check('M5e reabriu em OUTRA aba → entrou DIRETO no Passo 3 (sem novo SMS)', direto.passo1 && direto.passo3, JSON.stringify(direto));
  check('M5f nenhum código novo foi gerado pra segunda entrada', enviados.get('11966661111') === codigoSms);
  await page2.close();

  // Sair / Fechar acesso: morre na hora, aqui e no servidor.
  await page.bringToFront();
  await page.click('#btn-sair');
  await esperar(600);
  const r = await area('consultar', { token: gravada.token, codigo: codigoSessao });
  check('M5g depois do Sair, o token NÃO serve mais no servidor (401)', r.status === 401, `status=${r.status}`);
  const page3 = await browser.newPage();
  await page3.goto(`${base}/participante/`, { waitUntil: 'load', timeout: 60000 });
  await esperar(600);
  const limpo = await page3.evaluate(() => ({
    passo1: !document.getElementById('passo-1').classList.contains('escondido'),
    token: localStorage.getItem('part_token') || '',
  }));
  check('M5h depois do Sair, reabrir NÃO entra direto (volta ao Passo 1, sem token guardado)', limpo.passo1 && limpo.token === '', JSON.stringify(limpo));
  await page3.close();
  await page.close();
}

/* M6 — rascunho do envio sobrevive a fechar a aba */
{
  const pageA = await browser.newPage();
  await pageA.goto(`${base}/participante/?ir=enviar`, { waitUntil: 'load', timeout: 60000 });
  await esperar(500);
  const input = await pageA.$('#env-arquivo');
  await input.uploadFile(arqCvPagina);
  await pageA.waitForFunction(() => (document.getElementById('env-cv-resumo') || {}).textContent.includes('Currículo anexado'), { timeout: 20000, polling: 200 });
  check('M6a preparação: currículo anexado na aba A', true);
  const pageB = await browser.newPage();
  await pageB.goto(`${base}/participante/?ir=enviar`, { waitUntil: 'load', timeout: 60000 });
  let retomou = false;
  try {
    await pageB.waitForFunction(() => (document.getElementById('env-cv-resumo') || {}).textContent.includes('Currículo anexado'), { timeout: 15000, polling: 250 });
    retomou = true;
  } catch (e) {}
  check('M6b aba NOVA retoma o envio com o currículo anexado (rascunho no aparelho)', retomou);
  await pageB.close();
  await pageA.close();
}

await browser.close();
server.close();
console.log(`\n== teste-correcao-envio-0836: ${pass} PASS, ${fail} FAIL ==`);
process.exit(fail ? 1 : 0);
