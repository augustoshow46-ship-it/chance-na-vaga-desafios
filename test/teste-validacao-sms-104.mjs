// Teste da ETAPA 104 — VALIDAÇÃO DE CELULAR (Augusto, 31 dez 2026,
// 04:04): elevar a validação de ~5% para 80% facilitando a vida do
// candidato, SEM tocar no envio de currículo (1º envio segue SEM
// SMS — a validação vive no Acompanhar/Área e no convite pós-envio).
// O que esta bateria prova:
//   VISUAL/FLUXO (página real, puppeteer, 390px iPhone + 360px
//   Android): botão verde GRANDE "📲 RECEBER CÓDIGO POR SMS" logo
//   abaixo do celular + a frase do Augusto; botão DESABILITADO sem
//   número válido e HABILITADO com número válido; UM toque dispara
//   o SMS e o campo do código abre NA MESMA TELA; digitar os 6
//   dígitos confirma SOZINHO (sem botão de confirmar — ele não
//   existe mais); banner verde "✅ CELULAR VALIDADO COM SUCESSO";
//   reenvio com espera de 30s; botão "Corrigir o número".
//   SERVIDOR: DDD inexistente barra ANTES (400, sem contar o
//   funil); reenvio imediato = 429 (espera de 30s); TETO de 5
//   envios por número por hora (429 com limiteEnvios); código
//   errado = 401; certo = 200 + sessão de 24h.
//   FUNIL (admin-only): informados/solicitados/validados contam;
//   funilValidacao sem token = 401, com recrutador = 403, com o
//   admin = 200 com a taxa; ENTREGA só anda com RELATÓRIO da
//   Infobip (DLR): groupId 3 → entregues+1 (repetir NÃO duplica),
//   groupId 5 → falhas+1. Disparo sozinho NÃO conta como entregue.
// API real (KV em memória via globalThis) + provedor falso no
// formato da Infobip (devolve messageId). TUDO fictício.
// Rode: node test/teste-validacao-sms-104.mjs
import http from 'node:http';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = 'chave-teste-acesso-facil';

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');
const dlr = require('../api/dlr-infobip.js');

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

// ---------- 0) constantes do servidor ----------
check('servidor: espera do reenvio = 30s (CONFIRM_RL_S)', participante.CONFIRM_RL_S === 30, String(participante.CONFIRM_RL_S));
check('servidor: teto de envios = 5 por número/janela', participante.CONFIRM_MAX_ENVIOS_JANELA === 5, String(participante.CONFIRM_MAX_ENVIOS_JANELA));
check('servidor: código segue valendo 10 min (CONFIRM_TTL_S)', participante.CONFIRM_TTL_S === 600, String(participante.CONFIRM_TTL_S));
check('servidor: sessão validada segue de 24h (SESSAO_TTL_S)', participante.SESSAO_TTL_S === 24 * 3600, String(participante.SESSAO_TTL_S));

// ---------- 1) a PÁGINA do candidato (fonte) ----------
const pagina = fs.readFileSync(new URL('../participante/index.html', import.meta.url), 'utf8');
const FRASE = 'Confirme seu celular para acompanhar suas candidaturas e receber convites para entrevistas.';
check('página: botão verde do Passo 1 (ETAPA 105: virou "📲 RECEBER CÓDIGO PELO WHATSAPP"; o SMS segue no convite pós-envio)', pagina.includes('id="btn-enviar-codigo"') && pagina.includes('📲 RECEBER CÓDIGO PELO WHATSAPP') && pagina.includes('📲 RECEBER CÓDIGO POR SMS'));
check('página: a frase do Augusto aparece (Passo 1 + convite pós-envio)', (pagina.split(FRASE).length - 1) >= 2, `vezes=${pagina.split(FRASE).length - 1}`);
check('página: botão do Passo 1 nasce DESABILITADO', /id="btn-enviar-codigo"[^>]*disabled/.test(pagina));
check('página: convite pós-envio com o mesmo rótulo novo', pagina.includes('id="btn-conf-sms"') && pagina.includes('RECEBER CÓDIGO POR SMS'));
check('página: SEM botão "Conferir e continuar" (saiu)', !pagina.includes('id="btn-conferir-antes"'));
check('página: SEM botão "Confirmar" do Passo 2 (confirmação automática)', !pagina.includes('id="btn-confirmar"') && pagina.includes('confirmarPasso2'));
check('página: SEM botões de confirmar do pós-envio e da reconfirmação', !pagina.includes('id="btn-conf-confirmar"') && !pagina.includes('id="btn-reconf-confirmar"') && pagina.includes('confirmarConfFinal') && pagina.includes('confirmarReconfirmacao'));
check('página: campo do código com one-time-code + numeric', /id="codigo-confirmacao"[^>]*autocomplete="one-time-code"[^>]*inputmode="numeric"/.test(pagina) || /id="codigo-confirmacao"[^>]*inputmode="numeric"[^>]*autocomplete="one-time-code"/.test(pagina));
check('página: banner "✅ CELULAR VALIDADO COM SUCESSO" (Passo 3 + tela final)', (pagina.split('CELULAR VALIDADO COM SUCESSO').length - 1) >= 2);
check('página: reenvio do Passo 2 existe (btn-passo2-reenviar)', pagina.includes('id="btn-passo2-reenviar"'));
check('página: corrigir o número no Passo 2 (btn-voltar-passo2)', pagina.includes('id="btn-voltar-passo2"') && pagina.includes('Corrigir o número'));
check('página: reenvio pós-envio com espera de 30s', pagina.includes('Date.now() + 30 * 1000'));
check('página: versão do candidato = 1.24', pagina.includes("var VERSAO_CANDIDATO = '1.24';"));

// ---------- 2) o PAINEL (fonte): funil só na aba Admin ----------
const painelHtml = fs.readFileSync(new URL('../painel/index.html', import.meta.url), 'utf8');
check('painel: cartão do funil na aba Admin (admin-funil-box)', painelHtml.includes('id="admin-funil-box"') && painelHtml.includes('Funil da validação de celular'));
check('painel: carregarFunilValidacao ligada no carregarAdmin', painelHtml.includes('carregarFunilValidacao'));
check('painel: VERSAO_PAINEL = 94.9', painelHtml.includes("var VERSAO_PAINEL = '94.9'"));

// ---------- servidor + provedor falso (formato Infobip) ----------
const enviados = new Map(); // celular -> {codigo, messageId}
let seqMsg = 0;
const htmlPagina = pagina;
const server = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    try { req.body = raw ? JSON.parse(raw) : {}; } catch { req.body = {}; }
    if (req.url.startsWith('/fake-send')) {
      seqMsg += 1;
      const messageId = `msg-104-${seqMsg}`;
      enviados.set(String(req.body.celular), { codigo: String(req.body.codigo), messageId });
      res.statusCode = 200; res.setHeader('Content-Type', 'application/json');
      // Formato da resposta de envio da Infobip: status PENDING
      // (grupo 1) — disparo NÃO é entrega.
      return res.end(JSON.stringify({ ok: true, messageId, statusGrupoId: 1, statusGrupoNome: 'PENDING', statusNome: 'PENDING_ACCEPTED' }));
    }
    if (req.url.startsWith('/api/dlr-infobip')) return dlr(req, res);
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
const painelApi = (action, extra, key) => call('/api/panel', action, extra, key);
const area = (action, extra) => call('/api/participante', action, extra);
const kvLocal = () => globalThis.__panelLocalKv;
const limparRl = (cel) => kvLocal().delete(`part:confirm:rl:${sha256(cel)}`);

// ---------- 3) preparação: usuários ----------
const USERS = [
  { id: 'augusto', label: 'Augusto (admin)', role: 'admin', senha: 'Teste!Augusto#2026' },
  { id: 'danilo', label: 'Danilo (recrutador)', role: 'recruiter', senha: 'Teste!Danilo#2026' },
];
function cnpjTeste(base12) {
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return base12 + String(dig(base12)) + String(dig(base12 + dig(base12)));
}
await painelApi('seedUsers', { users: USERS.map((u) => ({ id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha) })) }, process.env.PANEL_API_KEY);
let r = await painelApi('login', { username: 'augusto', password: USERS[0].senha });
const tokAdmin = r.data.token;
check('setup: login do admin', Boolean(tokAdmin));
// O painel exige a identificação salva antes das ações (portão
// padrão de todas as ações autenticadas — o funil herda o mesmo).
await painelApi('saveIdentification', { token: tokAdmin, nome: 'Augusto Teste', cargo: 'Admin', nomeFantasia: 'Empresa Teste', cnpj: cnpjTeste('112223330001'), centroCusto: 'Matriz', emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });
r = await painelApi('login', { username: 'danilo', password: USERS[1].senha });
const tokRecrutador = r.data.token;
check('setup: login do recrutador comum', Boolean(tokRecrutador));
await painelApi('saveIdentification', { token: tokRecrutador, nome: 'Danilo Teste', cargo: 'Recrutador', nomeFantasia: 'Empresa Teste', cnpj: cnpjTeste('112223330001'), centroCusto: 'Matriz', emailRecuperacao: 'danilo@teste.com', celularRecuperacao: '11987650001' });

async function funilAdmin() {
  const f = await painelApi('funilValidacao', { token: tokAdmin });
  return f;
}

// ---------- 4) DDD inexistente barra ANTES (e não conta o funil) ----------
r = await area('solicitarConfirmacao', { celular: '10987650101' });
check('DDD 10 (inexistente) → 400 com dddInexistente', r.status === 400 && r.data.dddInexistente === true, JSON.stringify(r.data));
let f = await funilAdmin();
check('funil: DDD inválido NÃO contou informados', f.status === 200 && f.data.funil && f.data.funil.total.informados === 0, JSON.stringify(f.data));

// ---------- 5) fluxo feliz + funil contando ----------
const CEL_A = '11987650101';
r = await area('solicitarConfirmacao', { celular: CEL_A });
check('número válido → 200 enviado', r.status === 200 && r.data.enviado === true, JSON.stringify(r.data));
const msgA = enviados.get(CEL_A);
check('provedor falso recebeu o código (6 dígitos) com messageId', Boolean(msgA) && /^\d{6}$/.test(msgA.codigo) && msgA.messageId === 'msg-104-1', JSON.stringify(msgA));
const regMsg = kvLocal().get(`panel:smsmsg:${msgA.messageId}`);
check('funil: mensagem registrada como PENDENTE (disparo ≠ entrega)', Boolean(regMsg) && JSON.parse(regMsg.value).estado === 'pendente', regMsg && regMsg.value);
f = await funilAdmin();
check('funil: informados=1 e solicitados=1 após o 1º pedido', f.data.funil.total.informados === 1 && f.data.funil.total.solicitados === 1, JSON.stringify(f.data.funil));
check('funil: entregues=0 e falhas=0 (só disparo, sem relatório)', f.data.funil.total.entregues === 0 && f.data.funil.total.falhas === 0, JSON.stringify(f.data.funil.total));
check('funil: validados=0 e taxa=0 antes de confirmar', f.data.funil.total.validados === 0 && f.data.funil.total.taxaValidacao === 0, JSON.stringify(f.data.funil.total));

// reenvio imediato → 429 (espera de 30s)
r = await area('solicitarConfirmacao', { celular: CEL_A });
check('reenvio imediato → 429 (espera de 30s)', r.status === 429 && /30 segundos/.test(r.data.error || ''), JSON.stringify(r.data));

// código errado → 401; certo → 200 + sessão
const codigoCerto = msgA.codigo;
const codigoErrado = String((Number(codigoCerto) + 1) % 1000000).padStart(6, '0');
r = await area('confirmarCodigo', { celular: CEL_A, codigo: codigoErrado });
check('código errado → 401', r.status === 401, JSON.stringify(r.data));
r = await area('confirmarCodigo', { celular: CEL_A, codigo: codigoCerto });
check('código certo → 200 com token de sessão', r.status === 200 && Boolean(r.data.token), JSON.stringify(r.data));
f = await funilAdmin();
check('funil: validados=1 após confirmar', f.data.funil.total.validados === 1, JSON.stringify(f.data.funil.total));
check('funil: taxa = validados/informados (1 de 2 inícios = 50)', f.data.funil.total.taxaValidacao === 50, JSON.stringify(f.data.funil.total));

// ---------- 6) funil é SÓ do admin ----------
r = await painelApi('funilValidacao', {});
check('funilValidacao sem token → 401', r.status === 401, JSON.stringify(r.data));
r = await painelApi('funilValidacao', { token: tokRecrutador });
check('funilValidacao com recrutador comum → 403', r.status === 403, JSON.stringify(r.data));

// ---------- 7) DLR da Infobip: entrega/falha de verdade ----------
async function postDlr(payload) {
  const resp = await fetch(`${base}/api/dlr-infobip`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  return { status: resp.status, data: await resp.json().catch(() => ({})) };
}
let d = await postDlr({ results: [{ messageId: msgA.messageId, status: { groupId: 3, groupName: 'DELIVERED', name: 'DELIVERED' } }] });
check('DLR entregue (groupId 3) → 200 com 1 aplicado', d.status === 200 && d.data.aplicados === 1, JSON.stringify(d.data));
f = await funilAdmin();
check('funil: entregues=1 depois do DLR', f.data.funil.total.entregues === 1, JSON.stringify(f.data.funil.total));
d = await postDlr({ results: [{ messageId: msgA.messageId, status: { groupId: 3, groupName: 'DELIVERED', name: 'DELIVERED' } }] });
f = await funilAdmin();
check('DLR repetido NÃO duplica (entregues segue 1)', d.data.aplicados === 0 && f.data.funil.total.entregues === 1, JSON.stringify({ dlr: d.data, total: f.data.funil.total }));

// segunda mensagem: falha de entrega (groupId 5 REJECTED)
const CEL_F = '31987650103';
r = await area('solicitarConfirmacao', { celular: CEL_F });
const msgF = enviados.get(CEL_F);
check('2ª mensagem saiu (outro número)', r.status === 200 && Boolean(msgF), JSON.stringify(r.data));
d = await postDlr({ results: [{ messageId: msgF.messageId, status: { groupId: 5, groupName: 'REJECTED', name: 'REJECTED' } }] });
f = await funilAdmin();
check('funil: falhas=1 depois do DLR de rejeição', d.data.aplicados === 1 && f.data.funil.total.falhas === 1, JSON.stringify(f.data.funil.total));
d = await postDlr({ results: [{ messageId: 'msg-que-nao-existe', status: { groupId: 3 } }] });
check('DLR de messageId desconhecido → 200 sem aplicar nada', d.status === 200 && d.data.aplicados === 0, JSON.stringify(d.data));

// ---------- 8) TETO de envios: 5 por número por hora ----------
const CEL_B = '21987650102';
let statuses = [];
for (let i = 0; i < 5; i++) {
  const rr = await area('solicitarConfirmacao', { celular: CEL_B });
  statuses.push(rr.status);
  limparRl(CEL_B); // simula os 30s passados entre um pedido e outro
}
check('teto: os 5 primeiros envios passam (200)', statuses.every((s) => s === 200), statuses.join(','));
r = await area('solicitarConfirmacao', { celular: CEL_B });
check('teto: o 6º envio na mesma hora → 429 com limiteEnvios', r.status === 429 && r.data.limiteEnvios === true, JSON.stringify(r.data));
f = await funilAdmin();
check('funil: solicitados acumulou 1 + 1 + 5 = 7', f.data.funil.total.solicitados === 7, JSON.stringify(f.data.funil.total));

// ---------- 9) PÁGINA REAL (puppeteer): o fluxo inteiro sem botão de confirmar ----------
const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] });
{
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${base}/participante/`, { waitUntil: 'load', timeout: 60000 });
  await esperar(500);
  const CEL_P = '11987650109';
  const estado0 = await page.evaluate(() => {
    const b = document.getElementById('btn-enviar-codigo');
    const frase = document.body.textContent.includes('Confirme seu celular para acompanhar suas candidaturas');
    return { existe: Boolean(b), desabilitado: b.disabled, rotulo: b.textContent.replace(/\s+/g, ' ').trim(), frase };
  });
  check('tela 390px: botão verde visível com o rótulo e a frase', estado0.existe && estado0.rotulo.includes('RECEBER CÓDIGO PELO WHATSAPP') && estado0.frase, JSON.stringify(estado0));
  check('tela 390px: botão DESABILITADO sem número', estado0.desabilitado === true);
  await page.type('#celular', '10987650109'); // DDD 10: inválido
  const disInvalido = await page.evaluate(() => document.getElementById('btn-enviar-codigo').disabled);
  check('tela 390px: DDD inexistente mantém o botão DESABILITADO', disInvalido === true);
  await page.evaluate(() => { const c = document.getElementById('celular'); c.value = ''; c.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.type('#celular', CEL_P);
  const disValido = await page.evaluate(() => document.getElementById('btn-enviar-codigo').disabled);
  check('tela 390px: número válido HABILITA o botão', disValido === false);
  await page.click('#btn-enviar-codigo');
  await page.waitForFunction(() => !document.getElementById('passo-2').classList.contains('escondido'), { timeout: 20000, polling: 150 });
  check('tela 390px: UM toque → SMS saiu e o Passo 2 abriu NA MESMA TELA', enviados.has(CEL_P));
  const passo2 = await page.evaluate(() => ({
    semBotaoConfirmar: !document.getElementById('btn-confirmar'),
    reenvioDesabilitado: document.getElementById('btn-passo2-reenviar').disabled,
    reenvioTexto: document.getElementById('passo2-reenvio-msg').textContent,
    corrigirVisivel: !document.getElementById('btn-voltar-passo2').classList.contains('escondido'),
    bannerPasso3: document.getElementById('passo-3').textContent.includes('CELULAR VALIDADO COM SUCESSO'),
  }));
  check('tela 390px: Passo 2 SEM botão de confirmar; reenvio em espera; corrigir visível; banner de sucesso no Passo 3', passo2.semBotaoConfirmar && passo2.reenvioDesabilitado && /Aguarde/.test(passo2.reenvioTexto) && passo2.corrigirVisivel && passo2.bannerPasso3, JSON.stringify(passo2));
  // digita o código — SEM clicar em nada, a página confirma sozinha
  await page.type('#codigo-confirmacao', enviados.get(CEL_P).codigo);
  await page.waitForFunction(() => !document.getElementById('passo-3').classList.contains('escondido'), { timeout: 20000, polling: 150 });
  check('tela 390px: completou os 6 dígitos → validou SOZINHO e abriu o Passo 3', true);
  check('tela 390px: zero erros de JS no fluxo inteiro', errors.length === 0, errors.join(' | '));
  await page.close();
}
{
  // viewport Android (360px, UA de Android): o essencial do Passo 1.
  // Contexto de navegador ISOLADO = aparelho "novo": sem a sessão
  // que o fluxo do iPhone gravou (localStorage + cookie — senão a
  // página restaura a sessão e o Passo 1 nem aparece).
  const ctxAndroid = await browser.createBrowserContext();
  const page = await ctxAndroid.newPage();
  await page.setViewport({ width: 360, height: 740, isMobile: true, hasTouch: true });
  await page.setUserAgent('Mozilla/5.0 (Linux; Android 13; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36');
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${base}/participante/`, { waitUntil: 'load', timeout: 60000 });
  await esperar(500);
  await page.type('#celular', '11987650107');
  const st = await page.evaluate(() => {
    const b = document.getElementById('btn-enviar-codigo');
    const r = b.getBoundingClientRect();
    return { desabilitado: b.disabled, largura: Math.round(r.width), frase: document.body.textContent.includes('Confirme seu celular para acompanhar') };
  });
  check('tela Android 360px: botão habilita, é LARGO (quase a tela toda) e a frase aparece', st.desabilitado === false && st.largura >= 280 && st.frase, JSON.stringify(st));
  check('tela Android 360px: zero erros de JS', errors.length === 0, errors.join(' | '));
  await page.close();
}
await browser.close();
server.close();
console.log(`\n===== teste-validacao-sms-104: ${pass} PASS · ${fail} FAIL =====`);
process.exit(fail ? 1 : 0);
