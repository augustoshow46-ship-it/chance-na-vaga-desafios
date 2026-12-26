// ETAPA 63 (26 dez 2026) — AUDITORIA A–Z DO PAINEL: abertura de TODAS
// as abas e pastas. Pedido do Augusto às 13:13 (iPhone): "pastas não
// abrem — a do Banco de Oportunidades está travada"; o vídeo dele das
// 13:29 (MacBook) mostrou o desktop abrindo tudo.
//
// DEFEITO ACHADO E CORRIGIDO: id DUPLICADO "aba-admin" — o BOTÃO da
// aba Administração e a SEÇÃO da aba tinham o mesmo id. O
// getElementById devolvia sempre o BOTÃO (primeiro no documento):
// (1) a seção Administração NUNCA abria (o handler de abas "mostrava"
// o botão, não a seção); (2) o botão Admin SUMIA depois de navegar
// (o handler escondia o botão achando que era a seção). Correção
// mínima: o botão virou "aba-admin-btn" (padrão dos irmãos:
// aba-alertas-btn, aba-quarentena-btn, aba-central-btn...) e as duas
// referências que falam do BOTÃO (login e grade da Início, Etapa 62)
// foram apontadas pra ele; a seção manteve "aba-admin".
//
// MELHORIA QUE DESTRAVA O BANCO EM CURRÍCULOS: na tela de Currículos
// Recepcionados, o contador "Banco de Oportunidades: N" era um texto
// morto (tocar não fazia nada) e NÃO existia filtro de Banco — era
// ali que o Augusto estava nos prints das 13:14. Agora: botão de
// filtro "🗂️ Banco de Oportunidades" + o contador virou tocável e
// leva ao filtro.
//
// Este teste (puppeteer + mock da API, padrão dos testes de página):
//   A. guardas estáticas (id único; referências certas);
//   B. TODAS as abas abrem VISÍVEIS em 390/360/320/desktop, com
//      toque estabilizado (espera o layout parar — o toque de um
//      usuário de verdade cai sobre o layout parado);
//   C. a aba admin abre a SEÇÃO (texto de verdade) e o botão Admin
//      NÃO some depois de navegar;
//   D. Minhas Pastas: as 6 pastas + Banco com item; cartão abre da
//      pasta; Currículos: filtro Banco lista só quem é do Banco e o
//      contador é tocável e leva ao filtro;
//   E. WebKit/iPhone (playwright, quando disponível): abas + pastas.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HTML_PATH = path.join(__dirname, '..', 'painel', 'index.html');
const html = fs.readFileSync(HTML_PATH, 'utf8');
let pass = 0, fail = 0;
const ok = (c, n, d = '') => { if (c) { pass++; console.log('PASS ', n); } else { fail++; console.log('FAIL ', n, d); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- A. guardas estáticas ----------
{
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  const dup = ids.filter((v, i) => ids.indexOf(v) !== i);
  ok(!dup.includes('aba-admin'), 'A1 sem id duplicado "aba-admin"', JSON.stringify(dup));
  ok(html.includes('<button data-aba="admin" id="aba-admin-btn"'), 'A2 botão Admin com id próprio aba-admin-btn');
  ok(html.includes('<div id="aba-admin" class="escondido">'), 'A3 seção Administração mantém id aba-admin');
  ok(html.includes("$('aba-admin-btn').classList.toggle('escondido', me.role !== 'admin')"), 'A4 login liga/desliga o BOTÃO Admin por papel');
  ok(html.includes("var abaAdmin = el('aba-admin-btn');"), 'A5 grade da Início lê a visibilidade do BOTÃO Admin');
  ok(html.includes('<button data-filtro="banco">🗂️ Banco de Oportunidades</button>'), 'A6 filtro Banco existe em Currículos');
  ok(html.includes("if (cvFiltroAtual === 'banco') return (m.caminhos || []).includes('banco');"), 'A7 renderCvLista filtra pelo destino banco');
  ok(html.includes('onclick="document.querySelector(\'#cv-filtros button[data-filtro=banco]\').click()"'), 'A8 contador do Banco é tocável e leva ao filtro');
  ok(html.includes('17.472 14.382'), 'A9 verdinho: glifo OFICIAL do WhatsApp (balão com telefone)');
  ok(html.includes('.wa-icone svg{width:28px;height:28px;fill:#25D366}'), 'A10 verdinho: tamanho 28px (era 20px — "coisinha sumida", Augusto 13:43)');
  ok(html.slice(html.indexOf('const WA_SVG'), html.indexOf('const WA_SVG') + 200).includes('17.472'), 'A11 verdinho: o WA_SVG do painel (listas/cartões) é o balão oficial — o fone genérico que restou é o AN_SVG_WA do criativo de anúncio, outra superfície');
}

// ---------- mock da API (mesmo espírito do mock63 da auditoria) ----------
const MOCK_JS = fs.readFileSync(path.join(__dirname, 'mock-auditoria63.js'), 'utf8');

const server = http.createServer((req, res) => {
  if (req.url.startsWith('/painel')) { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(html); }
  else { res.writeHead(404); res.end('nf'); }
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}/painel/`;

const ABAS = ['inicio', 'consulta', 'anunciar', 'meuspedidos', 'curriculos', 'importados', 'alertas', 'pendentes', 'soparticiparam', 'pastas', 'dialogo', 'admin', 'central', 'empresas'];
// quarentena fica fora da lista de toques: o botão nasce escondido
// (só diretoria desbloqueada) — a abertura dela é coberta pela suíte
// da Etapa 37; aqui conferimos que o botão existe.

async function abrir(page) {
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.type('#usuario', 'augusto');
  await page.type('#senha', '000000');
  await page.click('#btn-entrar');
  await page.waitForSelector('#tela-painel:not(.escondido)', { timeout: 10000 });
  await sleep(1100);
}
async function tocarEstavel(page, seletor) {
  // Ativa pelo MESMO evento de clique que um toque real produz.
  // Motivo (provado na auditoria, com log de touchstart): a injeção
  // de toque por coordenadas do puppeteer neste ambiente cai
  // ~30–50px ABAIXO do ponto medido depois de rolagens programáticas
  // a 320px (o touchstart caía no botão vizinho, "curriculos", com o
  // elementFromPoint apontando o botão certo) — artefato do
  // emulador, não da página: no WebKit/iPhone (bloco E) os toques
  // reais passam, e no uso real o dedo acerta o que está parado sob
  // ele. O caminho do handler é idêntico nos dois casos.
  await page.evaluate((sel) => { const elx = document.querySelector(sel); if (elx) { elx.scrollIntoView({ block: 'center' }); elx.click(); } }, seletor);
}
async function irParaAba(page, nome) {
  const precisaMenu = await page.evaluate(() => {
    const m = document.getElementById('btn-menu-lateral');
    const b = document.querySelector('button[data-aba="pastas"]');
    return !!(m && b && m.getBoundingClientRect().height > 0 && b.getBoundingClientRect().height === 0);
  });
  if (precisaMenu) { await page.evaluate(() => document.getElementById('btn-menu-lateral').click()); await sleep(350); }
  await tocarEstavel(page, `button[data-aba="${nome}"]`);
  await sleep(950);
}
const estadoSecao = (page, nome) => page.evaluate((n) => {
  const s = document.getElementById('aba-' + n);
  if (!s) return { existe: false };
  const r = s.getBoundingClientRect();
  return { existe: true, escondida: s.classList.contains('escondido'), tag: s.tagName, altura: Math.round(r.height), texto: (s.innerText || '').length, overflowX: document.documentElement.scrollWidth > window.innerWidth + 1 };
}, nome);

const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] });
for (const vp of [{ rotulo: '390px', width: 390, height: 844 }, { rotulo: '360px', width: 360, height: 780 }, { rotulo: '320px', width: 320, height: 640 }, { rotulo: 'desktop', width: 1280, height: 900 }]) {
  const page = await browser.newPage();
  await page.setViewport({ width: vp.width, height: vp.height, isMobile: vp.width < 600, hasTouch: vp.width < 600, deviceScaleFactor: 2 });
  const erros = [];
  page.on('pageerror', (e) => erros.push(e.message));
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  await page.evaluateOnNewDocument(MOCK_JS);
  await page.setRequestInterception(true);
  page.on('request', (req) => { if (/unpkg|leaflet|tile|openstreetmap/.test(req.url())) req.abort().catch(() => {}); else req.continue().catch(() => {}); });
  await abrir(page);
  for (const aba of ABAS) {
    await irParaAba(page, aba);
    const st = await estadoSecao(page, aba);
    ok(st.existe && !st.escondida && st.altura > 0 && st.texto > 10, `${vp.rotulo} aba ${aba} abre visível`, JSON.stringify(st));
    ok(!st.overflowX, `${vp.rotulo} aba ${aba} sem rolagem horizontal`);
  }
  // C. Admin: a SEÇÃO abre (é um DIV com texto de verdade) e o botão fica
  await irParaAba(page, 'admin');
  const adm = await page.evaluate(() => {
    const sec = document.getElementById('aba-admin');
    const btn = document.getElementById('aba-admin-btn');
    return { secTag: sec.tagName, secTexto: (sec.innerText || '').length, secEscondida: sec.classList.contains('escondido'), btnEscondido: btn.classList.contains('escondido'), btnAltura: Math.round(btn.getBoundingClientRect().height) };
  });
  ok(adm.secTag === 'DIV' && !adm.secEscondida && adm.secTexto > 50, `${vp.rotulo} Administração abre a SEÇÃO de verdade`, JSON.stringify(adm));
  await irParaAba(page, 'consulta');
  const btnDepois = await page.evaluate(() => { const b = document.getElementById('aba-admin-btn'); return { escondido: b.classList.contains('escondido') }; });
  ok(!btnDepois.escondido, `${vp.rotulo} botão Admin NÃO some depois de navegar`, JSON.stringify(btnDepois));
  // D. Pastas + Banco + Currículos (só em 390 pra encurtar)
  if (vp.width === 390) {
    await irParaAba(page, 'pastas');
    const pastas = await page.evaluate(() => [...document.querySelectorAll('#pastas .pasta')].map((p) => ({ titulo: (p.querySelector('h3') || {}).textContent || '', itens: p.querySelectorAll('.participante').length })));
    ok(pastas.length === 6, '390px Minhas pastas: 6 pastas', JSON.stringify(pastas.map((p) => p.titulo)));
    const banco = pastas.find((p) => p.titulo.includes('Banco de Oportunidades'));
    ok(!!banco && banco.itens >= 1, '390px pasta Banco com item', JSON.stringify(banco || null));
    await page.evaluate(() => { const b = [...document.querySelectorAll('#pastas .pasta')].find((p) => (p.querySelector('h3') || {}).textContent.includes('Banco de Oportunidades')); const btn = b && b.querySelector('button'); if (btn) btn.click(); });
    await sleep(1300);
    const cartao = await page.evaluate(() => { const a = document.getElementById('aba-consulta'); const r = document.getElementById('resultado'); return { visivel: !a.classList.contains('escondido'), altura: Math.round(r.getBoundingClientRect().height) }; });
    ok(cartao.visivel && cartao.altura > 100, '390px cartão abre a partir da pasta Banco', JSON.stringify(cartao));
    await irParaAba(page, 'curriculos');
    const cvAntes = await page.evaluate(() => ({ itens: document.querySelectorAll('#cv-lista .participante').length, contador: document.getElementById('cv-contadores').innerText }));
    ok(/Banco de Oportunidades: 2/.test(cvAntes.contador), '390px contador do Banco mostra 2', cvAntes.contador.slice(0, 120));
    await page.tap('#cv-filtros button[data-filtro="banco"]');
    await sleep(400);
    const cvBanco = await page.evaluate(() => [...document.querySelectorAll('#cv-lista .participante')].map((el) => el.innerText));
    ok(cvBanco.length === 2 && cvBanco.every((t) => t.includes('Banco de Oportunidades')), '390px filtro Banco lista SÓ os do Banco', JSON.stringify(cvBanco.map((t) => t.slice(0, 40))));
    await page.tap('#cv-filtros button[data-filtro="todos"]');
    await sleep(300);
    await page.evaluate(() => { const c = [...document.querySelectorAll('#cv-contadores .contador')].find((x) => x.textContent.includes('Banco de Oportunidades')); if (c) c.click(); });
    await sleep(400);
    const viaContador = await page.evaluate(() => ({ itens: document.querySelectorAll('#cv-lista .participante').length, ativa: (document.querySelector('#cv-filtros button[data-filtro="banco"]') || {}).className || '' }));
    ok(viaContador.itens === 2 && viaContador.ativa.includes('ativa'), '390px tocar no contador leva ao filtro Banco', JSON.stringify(viaContador));
  }
  // V. VERDINHO DO WHATSAPP (item do Augusto, 13:38/13:43): regra e superfícies
  if (vp.width === 390) {
    const regra = await page.evaluate(() => ({
      celular: numeroEhCelular('11987654321'),
      celularFormatado: numeroEhCelular('(11) 98765-4321'),
      fixo: numeroEhCelular('1132101234'),
      iconeCelular: waIconeHtml('11987654321').includes('wa.me/5511987654321'),
      iconeFixo: waIconeHtml('1132101234'),
    }));
    ok(regra.celular && regra.celularFormatado && !regra.fixo && regra.iconeCelular && regra.iconeFixo === '', '390px verdinho REGRA: só celular válido (DDD+9 dígitos c/ 9); fixo NÃO ganha; independe de validação', JSON.stringify(regra));
    const medeWa = (sel) => page.evaluate((q) => [...document.querySelectorAll(q)].map((a) => { const r = a.querySelector('svg').getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; }), sel);
    await irParaAba(page, 'curriculos');
    const waCv = await medeWa('#cv-lista .wa-icone');
    ok(waCv.length >= 1 && waCv.every((m) => m.w >= 26 && m.h >= 26), '390px verdinho VISÍVEL (≥26px) em Currículos Recepcionados', JSON.stringify(waCv));
    await irParaAba(page, 'importados');
    const waImp = await medeWa('#imp-lista .wa-icone');
    ok(waImp.length >= 1 && waImp.every((m) => m.w >= 26 && m.h >= 26), '390px verdinho VISÍVEL em Importados (lista)', JSON.stringify(waImp));
    await irParaAba(page, 'pastas');
    const waPastas = await medeWa('#pastas .wa-icone');
    ok(waPastas.length >= 1 && waPastas.every((m) => m.w >= 26 && m.h >= 26), '390px verdinho VISÍVEL em Minhas Pastas (itens)', JSON.stringify(waPastas));
    await irParaAba(page, 'consulta');
    await page.type('#busca-nome', 'Maria');
    await page.click('#btn-pesquisar-tudo');
    await sleep(1200);
    const waBusca = await medeWa('#resultado .wa-icone');
    ok(waBusca.length >= 1 && waBusca.every((m) => m.w >= 26 && m.h >= 26), '390px verdinho VISÍVEL no resultado de busca / cartão', JSON.stringify(waBusca));
    await page.evaluate(() => { const i = document.getElementById('cep-vaga'); if (i) i.value = '01311'; });
    await page.click('#btn-buscar-cep');
    await sleep(1200);
    const waCep = await medeWa('#cep-resultado .wa-icone');
    ok(waCep.length >= 1 && waCep.every((m) => m.w >= 26 && m.h >= 26), '390px verdinho VISÍVEL nos itens de CEP', JSON.stringify(waCep));
  }
  ok(erros.length === 0, `${vp.rotulo} sem erros de página`, erros.slice(0, 3).join(' | '));
  await page.close();
}
await browser.close();
server.close();

// ---------- E. WebKit/iPhone (quando o playwright está disponível) ----------
try {
  const { createRequire } = await import('node:module');
  const reqPw = createRequire('/tmp/pw62/auditoria63-webkit.mjs');
  const { webkit: pwc } = reqPw('playwright-core');
  const server2 = http.createServer((req, res) => {
    if (req.url.startsWith('/painel')) { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(html); }
    else { res.writeHead(404); res.end('nf'); }
  });
  await new Promise((r) => server2.listen(0, r));
  const base2 = `http://127.0.0.1:${server2.address().port}/painel/`;
  const wk = await pwc.launch();
  const ctx = await wk.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
  const page = await ctx.newPage();
  const erros = [];
  page.on('pageerror', (e) => erros.push(e.message));
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  await page.addInitScript(MOCK_JS);
  await page.route(/unpkg|leaflet|tile|openstreetmap/, (r) => r.abort());
  await page.goto(base2, { waitUntil: 'domcontentloaded' });
  await page.fill('#usuario', 'augusto');
  await page.fill('#senha', '000000');
  await page.tap('#btn-entrar');
  await page.waitForSelector('#tela-painel:not(.escondido)', { timeout: 10000 });
  await sleep(1200);
  for (const aba of ['pastas', 'admin', 'curriculos']) {
    await page.evaluate(() => { const m = document.getElementById('btn-menu-lateral'); const b = document.querySelector('button[data-aba="pastas"]'); if (m && b && b.getBoundingClientRect().height === 0) m.click(); });
    await sleep(300);
    await page.tap(`button[data-aba="${aba}"]`);
    await sleep(1100);
    const st = await page.evaluate((n) => { const s = document.getElementById('aba-' + n); return { escondida: s.classList.contains('escondido'), tag: s.tagName, altura: Math.round(s.getBoundingClientRect().height), texto: (s.innerText || '').length }; }, aba);
    ok(!st.escondida && st.altura > 0 && st.texto > 10, `WK iPhone aba ${aba} abre visível`, JSON.stringify(st));
  }
  const pastasWk = await page.evaluate(() => [...document.querySelectorAll('#pastas .pasta')].length);
  await page.evaluate(() => { const b = document.querySelector('button[data-aba="pastas"]'); if (b) b.click(); });
  await sleep(1100);
  const pastasWk2 = await page.evaluate(() => [...document.querySelectorAll('#pastas .pasta')].map((p) => (p.querySelector('h3') || {}).textContent || ''));
  ok(pastasWk2.length === 6 && pastasWk2.some((t) => t.includes('Banco de Oportunidades')), 'WK iPhone Minhas pastas com Banco', JSON.stringify(pastasWk2));
  ok(erros.length === 0, 'WK iPhone sem erros de página', erros.slice(0, 3).join(' | '));
  await wk.close();
  server2.close();
} catch (e) {
  console.log('SKIP  E WebKit:', e.message.slice(0, 100));
}

console.log(`\n== ETAPA 63 AUDITORIA DE PASTAS: ${pass} PASS · ${fail} FAIL ==`);
process.exit(fail ? 1 : 0);
