// Teste da ETAPA 105 — VALIDAÇÃO PELO WHATSAPP (Augusto, 31 dez
// 2026, 11:45 — "já faz agora urgente"): o candidato escolhe o
// canal do código de validação na MESMA tela da Etapa 104 —
// botão PRINCIPAL verde "📲 RECEBER CÓDIGO PELO WHATSAPP" e
// secundário "Receber por SMS". O código é o MESMO sistema de
// sempre (6 dígitos, 10 min, sessão 24h); muda só o transporte.
// O que esta bateria prova:
//   SERVIDOR (API real + ponte real api/enviar-codigo.js +
//   Infobip FALSA local, controlável):
//     - WA sem env (WA_SENDER/WA_TEMPLATE_NOME ausentes) → a
//       API cai pro SMS SOZINHA (caiuParaSms) e o candidato
//       recebe o código — nunca fica travado;
//     - WA configurado + Infobip aceita → o template de
//       autenticação sai com remetente/template das envs,
//       código no corpo e no botão copy-code, idioma pt_BR;
//     - WA configurado + Infobip RECUSA → fallback pro SMS;
//     - canal 'sms' explícito vai direto pro SMS (zero chamada
//       WhatsApp); sem canal no pedido, o padrão é WhatsApp;
//     - TETO de 5 envios/número/hora SOMA os dois canais;
//     - FUNIL POR CANAL: solicitados/entregues/validados por
//       canal; DLR do WhatsApp com status MESSAGE_SEEN conta
//       LIDOS (sem duplicar entregues; repetir não duplica).
//   PÁGINA (fonte + puppeteer 390px/360px): os dois botões nos
//   dois pontos de validação (Passo 1 do Acompanhar e convite
//   pós-envio, sem o selo "em breve"); toque no WhatsApp com o
//   canal indisponível → Passo 2 abre com o aviso do SMS.
// TUDO fictício. Rode: node test/teste-validacao-whatsapp-105.mjs
import http from 'node:http';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = 'chave-teste-etapa105';
process.env.CONFIRM_WEBHOOK_TOKEN = 'token-ponte-teste-105';
process.env.INFOBIP_API_KEY = 'chave-infobip-falsa-105';

// A ponte chama a Infobip SEMPRE por https:// (a base real é um
// domínio https). A Infobip falsa desta bateria é um servidor
// HTTP local: este embrulho rebaixa só o endereço local pra
// http — todo o resto do fetch é o de verdade.
const fetchOriginal = globalThis.fetch;
globalThis.fetch = (url, opts) => {
  const u = String(url && url.url ? url.url : url);
  if (u.startsWith('https://127.0.0.1:')) return fetchOriginal(u.replace('https://', 'http://'), opts);
  return fetchOriginal(url, opts);
};

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');
const ponte = require('../api/enviar-codigo.js');
const dlr = require('../api/dlr-infobip.js');

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

// ---------- Infobip FALSA (HTTP local, controlável) ----------
const infobipChamadas = []; // {rota, corpo}
let infobipModoWa = 'aceita'; // 'aceita' | 'recusa'
let seqWa = 0, seqSms = 0;
const serverInfobip = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    let corpo = {};
    try { corpo = raw ? JSON.parse(raw) : {}; } catch { /* segue */ }
    infobipChamadas.push({ rota: req.url, corpo });
    res.setHeader('Content-Type', 'application/json');
    if (req.url.startsWith('/whatsapp/1/message/template')) {
      if (infobipModoWa === 'recusa') {
        res.statusCode = 400;
        return res.end(JSON.stringify({ requestError: { serviceException: { messageId: 'BAD_REQUEST', text: 'template recusado (falso)' } } }));
      }
      seqWa += 1;
      res.statusCode = 200;
      return res.end(JSON.stringify({ messages: [{ messageId: `wa-msg-${seqWa}`, status: { groupId: 1, groupName: 'PENDING', name: 'PENDING_ACCEPTED' } }] }));
    }
    if (req.url.startsWith('/sms/3/messages')) {
      seqSms += 1;
      res.statusCode = 200;
      return res.end(JSON.stringify({ messages: [{ messageId: `sms-msg-${seqSms}`, status: { groupId: 1, groupName: 'PENDING', name: 'PENDING_ACCEPTED' } }] }));
    }
    res.statusCode = 404; return res.end('{}');
  });
});
await new Promise((r) => serverInfobip.listen(0, r));
process.env.INFOBIP_BASE_URL = `127.0.0.1:${serverInfobip.address().port}`;

// ---------- servidor principal (página + APIs + ponte) ----------
const pagina = fs.readFileSync(new URL('../participante/index.html', import.meta.url), 'utf8');
const server = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    try { req.body = raw ? JSON.parse(raw) : {}; } catch { req.body = {}; }
    if (req.url.startsWith('/api/enviar-codigo')) return ponte(req, res);
    if (req.url.startsWith('/api/dlr-infobip')) return dlr(req, res);
    if (req.url.startsWith('/api/participante')) return participante(req, res);
    if (req.url.startsWith('/api/panel')) return panel(req, res);
    if (req.method === 'GET' && req.url.startsWith('/participante')) {
      res.statusCode = 200; res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.end(pagina);
    }
    res.statusCode = 404; return res.end('nf');
  });
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
process.env.CONFIRM_WEBHOOK_URL = `${base}/api/enviar-codigo`;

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
const chamadasWa = () => infobipChamadas.filter((c) => c.rota.startsWith('/whatsapp/'));
const chamadasSms = () => infobipChamadas.filter((c) => c.rota.startsWith('/sms/'));
const codigoDoUltimoWa = () => {
  const m = chamadasWa().slice(-1)[0];
  return m && m.corpo.messages[0].content.templateData.body.placeholders[0];
};

// ---------- preparação: admin + funil ----------
const USERS = [{ id: 'augusto', label: 'Augusto (admin)', role: 'admin', senha: 'Teste!Augusto#2026' }];
function cnpjTeste(base12) {
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return base12 + String(dig(base12)) + String(dig(base12 + dig(base12)));
}
await painelApi('seedUsers', { users: USERS.map((u) => ({ id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha) })) }, process.env.PANEL_API_KEY);
let r = await painelApi('login', { username: 'augusto', password: USERS[0].senha });
const tokAdmin = r.data.token;
check('setup: login do admin', Boolean(tokAdmin));
await painelApi('saveIdentification', { token: tokAdmin, nome: 'Augusto Teste', cargo: 'Admin', nomeFantasia: 'Empresa Teste', cnpj: cnpjTeste('112223330001'), centroCusto: 'Matriz', emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });
async function funil() {
  const f = await painelApi('funilValidacao', { token: tokAdmin });
  return f.data.funil;
}

// ---------- 1) WA SEM ENV → cai pro SMS sozinho ----------
delete process.env.WA_SENDER;
delete process.env.WA_TEMPLATE_NOME;
const CEL_1 = '11987650201';
r = await area('solicitarConfirmacao', { celular: CEL_1, canal: 'whatsapp' });
check('WA sem env: pedido por WhatsApp → 200 (candidato NÃO trava)', r.status === 200 && r.data.enviado === true, JSON.stringify(r.data));
check('WA sem env: resposta marca caiuParaSms e canal=sms', r.data.caiuParaSms === true && r.data.canal === 'sms', JSON.stringify(r.data));
check('WA sem env: NENHUMA chamada WhatsApp à Infobip; 1 SMS saiu', chamadasWa().length === 0 && chamadasSms().length === 1, `wa=${chamadasWa().length} sms=${chamadasSms().length}`);
let f = await funil();
check('funil por canal: sms.solicitados=1 e whatsapp.solicitados=0', f.porCanal && f.porCanal.sms.total.solicitados === 1 && f.porCanal.whatsapp.total.solicitados === 0, JSON.stringify(f.porCanal));
check('funil: canal SOLICITADO registrado — whatsapp.pedidos=1 (o toque), sms.pedidos=0', f.porCanal.whatsapp.total.pedidos === 1 && f.porCanal.sms.total.pedidos === 0, JSON.stringify(f.porCanal));
const regSms1 = kvLocal().get('panel:smsmsg:sms-msg-1');
check('registro da mensagem da queda guarda canalPedido=whatsapp e canal=sms', Boolean(regSms1) && JSON.parse(regSms1.value).canalPedido === 'whatsapp' && JSON.parse(regSms1.value).canal === 'sms', regSms1 && regSms1.value);

// ---------- 2) WA configurado + Infobip aceita ----------
process.env.WA_SENDER = '551124507806';
process.env.WA_TEMPLATE_NOME = 'codigo_validacao';
infobipModoWa = 'aceita';
const CEL_2 = '21987650202';
r = await area('solicitarConfirmacao', { celular: CEL_2, canal: 'whatsapp' });
check('WA ok: 200 com canal=whatsapp e SEM fallback', r.status === 200 && r.data.canal === 'whatsapp' && !r.data.caiuParaSms, JSON.stringify(r.data));
const ultWa = chamadasWa().slice(-1)[0];
const msgWa = ultWa && ultWa.corpo.messages[0];
check('WA ok: template saiu com remetente da env (551124507806)', Boolean(msgWa) && msgWa.from === '551124507806', JSON.stringify(ultWa && ultWa.corpo));
check('WA ok: template da env + idioma pt_BR', Boolean(msgWa) && msgWa.content.templateName === 'codigo_validacao' && msgWa.content.language === 'pt_BR', JSON.stringify(msgWa && msgWa.content));
const codWa = codigoDoUltimoWa();
check('WA ok: código (6 dígitos) no corpo E no botão copy-code', /^\d{6}$/.test(codWa || '') && msgWa.content.templateData.buttons[0].type === 'COPY_CODE' && msgWa.content.templateData.buttons[0].parameter === codWa, JSON.stringify(msgWa && msgWa.content.templateData));
check('WA ok: destino é o celular com 55', Boolean(msgWa) && msgWa.to === `55${CEL_2}`, JSON.stringify(msgWa));
f = await funil();
check('funil por canal: whatsapp.solicitados=1', f.porCanal.whatsapp.total.solicitados === 1, JSON.stringify(f.porCanal.whatsapp.total));
check('funil: whatsapp.pedidos=2 (o toque da queda + o toque aceito)', f.porCanal.whatsapp.total.pedidos === 2, JSON.stringify(f.porCanal.whatsapp.total));
// o código do WhatsApp CONFIRMA igual ao do SMS (mesmo sistema)
r = await area('confirmarCodigo', { celular: CEL_2, codigo: codWa });
check('WA ok: confirmarCodigo com o código do WhatsApp → 200 + sessão', r.status === 200 && Boolean(r.data.token), JSON.stringify(r.data));
f = await funil();
check('funil por canal: whatsapp.validados=1 (validação contou no canal certo)', f.porCanal.whatsapp.total.validados === 1, JSON.stringify(f.porCanal.whatsapp.total));

// ---------- 3) WA configurado + Infobip RECUSA → fallback SMS ----------
infobipModoWa = 'recusa';
const CEL_3 = '31987650203';
const smsAntes = chamadasSms().length;
r = await area('solicitarConfirmacao', { celular: CEL_3, canal: 'whatsapp' });
check('WA recusado: 200 com caiuParaSms (candidato NÃO trava)', r.status === 200 && r.data.caiuParaSms === true && r.data.canal === 'sms', JSON.stringify(r.data));
check('WA recusado: o SMS de reserva SAIU de verdade', chamadasSms().length === smsAntes + 1, `sms=${chamadasSms().length}`);
infobipModoWa = 'aceita';

// ---------- 4) canal sms explícito + canal ausente (padrão WA) ----------
const CEL_4 = '41987650204';
const waAntes = chamadasWa().length;
r = await area('solicitarConfirmacao', { celular: CEL_4, canal: 'sms' });
check('canal sms explícito: 200 canal=sms e ZERO chamada WhatsApp nova', r.status === 200 && r.data.canal === 'sms' && chamadasWa().length === waAntes, JSON.stringify(r.data));
const CEL_5 = '51987650205';
r = await area('solicitarConfirmacao', { celular: CEL_5 });
check('sem canal no pedido: padrão é WhatsApp', r.status === 200 && r.data.canal === 'whatsapp', JSON.stringify(r.data));

// ---------- 5) DLR do WhatsApp: entregue e LIDO ----------
async function postDlr(payload) {
  const resp = await fetch(`${base}/api/dlr-infobip`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  return { status: resp.status, data: await resp.json().catch(() => ({})) };
}
// a última mensagem WA pendente é a do CEL_5 (messageId wa-msg-2)
const regWa = kvLocal().get('panel:smsmsg:wa-msg-2');
check('registro da mensagem WA guarda o canal', Boolean(regWa) && JSON.parse(regWa.value).canal === 'whatsapp' && JSON.parse(regWa.value).estado === 'pendente', regWa && regWa.value);
let d = await postDlr({ results: [{ messageId: 'wa-msg-2', status: { groupId: 3, groupName: 'DELIVERED', name: 'DELIVERED' } }] });
f = await funil();
check('DLR WA entregue → whatsapp.entregues=1', d.data.aplicados === 1 && f.porCanal.whatsapp.total.entregues === 1, JSON.stringify({ dlr: d.data, wa: f.porCanal.whatsapp.total }));
d = await postDlr({ results: [{ messageId: 'wa-msg-2', status: { groupId: 3, groupName: 'DELIVERED', name: 'MESSAGE_SEEN' } }] });
f = await funil();
check('DLR WA lido (MESSAGE_SEEN) → whatsapp.lidos=1 e entregues NÃO duplica', f.porCanal.whatsapp.total.lidos === 1 && f.porCanal.whatsapp.total.entregues === 1, JSON.stringify(f.porCanal.whatsapp.total));
d = await postDlr({ results: [{ messageId: 'wa-msg-2', status: { groupId: 3, groupName: 'DELIVERED', name: 'MESSAGE_SEEN' } }] });
f = await funil();
check('DLR de lido repetido NÃO duplica', f.porCanal.whatsapp.total.lidos === 1, JSON.stringify(f.porCanal.whatsapp.total));

// ---------- 6) TETO somado: 5 envios/número/hora nos DOIS canais ----------
const CEL_6 = '61987650206';
const canais = ['whatsapp', 'sms', 'whatsapp', 'sms', 'whatsapp'];
let statuses = [];
for (const c of canais) {
  const rr = await area('solicitarConfirmacao', { celular: CEL_6, canal: c });
  statuses.push(rr.status);
  limparRl(CEL_6); // simula os 30s entre pedidos
}
check('teto somado: 5 envios misturando os canais passam', statuses.every((s) => s === 200), statuses.join(','));
r = await area('solicitarConfirmacao', { celular: CEL_6, canal: 'whatsapp' });
check('teto somado: o 6º (WhatsApp) → 429 limiteEnvios', r.status === 429 && r.data.limiteEnvios === true, JSON.stringify(r.data));
r = await area('solicitarConfirmacao', { celular: CEL_6, canal: 'sms' });
check('teto somado: o 6º (SMS) também → 429 limiteEnvios', r.status === 429 && r.data.limiteEnvios === true, JSON.stringify(r.data));

// ---------- 7) PÁGINA (fonte) ----------
check('página: botão PRINCIPAL do Passo 1 é o WhatsApp', pagina.includes('id="btn-enviar-codigo"') && pagina.includes('📲 RECEBER CÓDIGO PELO WHATSAPP'));
check('página: botão secundário "Receber por SMS" no Passo 1', pagina.includes('id="btn-enviar-codigo-sms"') && pagina.includes('Receber por SMS'));
const trechoConfWhats = pagina.slice(pagina.indexOf('id="btn-conf-whats"'), pagina.indexOf('id="btn-conf-whats"') + 500);
check('página: convite pós-envio — WhatsApp virou envio de verdade (sem "em breve" no botão)', pagina.includes('id="btn-conf-whats"') && !trechoConfWhats.includes('em breve') && trechoConfWhats.includes('RECEBER CÓDIGO PELO WHATSAPP'));
check('página: convite pós-envio mantém o SMS secundário', pagina.includes('id="btn-conf-sms"') && pagina.includes('RECEBER CÓDIGO POR SMS'));
check('página: aviso de fallback existe (passo2-aviso-canal e conf-canal-aviso)', pagina.includes('id="passo2-aviso-canal"') && pagina.includes('id="conf-canal-aviso"'));
check('página: aviso do fallback é o DISCRETO e honesto do Augusto ("Desta vez seu código foi por SMS")', pagina.includes('Desta vez seu código foi por SMS'));
check('página: versão do candidato = 1.24', pagina.includes("var VERSAO_CANDIDATO = '1.24';"));
const painelHtml = fs.readFileSync(new URL('../painel/index.html', import.meta.url), 'utf8');
check('painel: VERSAO_PAINEL = 94.9', painelHtml.includes("var VERSAO_PAINEL = '94.9'"));
check('painel: cartão do funil mostra os canais separados', painelHtml.includes('porCanal') && painelHtml.includes('WhatsApp'));

// ---------- 8) PÁGINA REAL (puppeteer): WhatsApp em destaque + fallback visível ----------
// Canal WA desligado de propósito nesta parte: o toque no botão
// do WhatsApp tem que cair pro SMS e AVISAR — nunca travar.
delete process.env.WA_SENDER;
delete process.env.WA_TEMPLATE_NOME;
const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] });
{
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${base}/participante/`, { waitUntil: 'load', timeout: 60000 });
  await esperar(500);
  const CEL_P = '11987650209';
  await page.type('#celular', CEL_P);
  const st = await page.evaluate(() => {
    const bw = document.getElementById('btn-enviar-codigo');
    const bs = document.getElementById('btn-enviar-codigo-sms');
    const rw = bw.getBoundingClientRect();
    return {
      rotuloWa: bw.textContent.replace(/\s+/g, ' ').trim(),
      waHabilitado: !bw.disabled, waLargura: Math.round(rw.width),
      smsExiste: Boolean(bs), smsHabilitado: !bs.disabled,
      smsMenor: bs.getBoundingClientRect().height < rw.height,
    };
  });
  check('tela 390px: WhatsApp é o botão principal (rótulo, habilitado, largo)', st.rotuloWa.includes('RECEBER CÓDIGO PELO WHATSAPP') && st.waHabilitado && st.waLargura >= 300, JSON.stringify(st));
  check('tela 390px: SMS secundário existe, habilitado e MENOR que o principal', st.smsExiste && st.smsHabilitado && st.smsMenor, JSON.stringify(st));
  const smsAntesP = chamadasSms().length;
  await page.click('#btn-enviar-codigo');
  await page.waitForFunction(() => !document.getElementById('passo-2').classList.contains('escondido'), { timeout: 20000, polling: 150 });
  check('tela 390px: toque no WhatsApp (indisponível) → caiu pro SMS e o Passo 2 abriu', chamadasSms().length === smsAntesP + 1);
  const aviso = await page.evaluate(() => document.getElementById('passo2-aviso-canal').textContent);
  check('tela 390px: aviso DISCRETO do fallback visível no Passo 2 ("Desta vez seu código foi por SMS")', aviso.includes('Desta vez seu código foi por SMS'), aviso);
  check('tela 390px: zero erros de JS', errors.length === 0, errors.join(' | '));
  await page.close();
}
{
  const ctxAndroid = await browser.createBrowserContext();
  const page = await ctxAndroid.newPage();
  await page.setViewport({ width: 360, height: 740, isMobile: true, hasTouch: true });
  await page.setUserAgent('Mozilla/5.0 (Linux; Android 13; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36');
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${base}/participante/`, { waitUntil: 'load', timeout: 60000 });
  await esperar(500);
  await page.type('#celular', '11987650207');
  const st = await page.evaluate(() => {
    const bw = document.getElementById('btn-enviar-codigo');
    const bs = document.getElementById('btn-enviar-codigo-sms');
    return { wa: !bw.disabled && Math.round(bw.getBoundingClientRect().width) >= 280, sms: Boolean(bs) && !bs.disabled };
  });
  check('tela Android 360px: os dois botões habilitam com número válido', st.wa && st.sms, JSON.stringify(st));
  check('tela Android 360px: zero erros de JS', errors.length === 0, errors.join(' | '));
  await page.close();
}
await browser.close();
server.close();
serverInfobip.close();
console.log(`\n===== teste-validacao-whatsapp-105: ${pass} PASS · ${fail} FAIL =====`);
process.exit(fail ? 1 : 0);
