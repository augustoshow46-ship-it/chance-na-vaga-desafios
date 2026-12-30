// Teste do ÍCONE INSTALÁVEL (tipo aplicativo) — ETAPA 58 (26 dez 2026).
// Ideia do jornalista Fábio, autorizada pelo Augusto em 26 dez 2026
// ("Implanta com o ícone da Maga", 08:40; ajuste 08:41: botão VISÍVEL
// abaixo do envio, não só a dica escondida na Ajuda). O teste trava:
//   1. O manifesto existe, é JSON válido, com name/short_name/
//      start_url/display/cores da casa e os 3 ícones declarados.
//   2. Os arquivos de ícone existem nos tamanhos certos; o da Apple é
//      180x180 ACHATADO (sem canal alfa em uso: fundo sólido).
//   3. O <head> ganhou manifesto, theme-color, apple-touch-icon novo e
//      as metas de aplicativo — uma vez cada.
//   4. O botão visível existe UMA vez, com o texto exato do Augusto,
//      logo abaixo do bloco verde de envio e ANTES do painel de
//      cartões (fora do cofre).
//   5. O bloquinho de instalação mora dentro de #v4Ajuda, com o passo
//      a passo de Android e iPhone, SEM promessa de notificação.
//   6. O script do botão trata beforeinstallprompt, appinstalled e o
//      modo standalone (botão some quando já instalado).
//   7. No navegador (390px): o botão aparece na tela inicial; sem
//      prompt nativo, o toque abre a TELINHA (modal) do Instalar
//      (Etapa 85 — antes abria a Ajuda; a Ajuda virou último recurso).
// Rode: node test/teste-icone-app.mjs
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(aqui, '..');
const ARQ = path.join(RAIZ, 'desafios', 'profissoes.html');
const html = fs.readFileSync(ARQ, 'utf8');
let pass = 0, fail = 0;
const ok = (c, nome, extra = '') => { if (c) { pass++; console.log('PASS', nome); } else { fail++; console.log('FAIL', nome, extra); } };
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const conta = (s, t) => s.split(t).length - 1;

// ---------- 1) manifesto ----------
const manPath = path.join(RAIZ, 'desafios', 'manifest.webmanifest');
ok(fs.existsSync(manPath), 'I1: manifest.webmanifest existe');
let man = null;
try { man = JSON.parse(fs.readFileSync(manPath, 'utf8')); } catch (e) { /* falha abaixo */ }
ok(!!man, 'I2: manifesto é JSON válido');
if (man) {
  ok(man.name === 'Chance na Vaga — Desafio das Profissões', 'I3: name do manifesto');
  ok(man.short_name === 'Chance na Vaga', 'I4: short_name do manifesto');
  ok(man.start_url === '/desafios/profissoes.html', 'I5: start_url é a página da ferramenta');
  ok(man.display === 'standalone', 'I6: display standalone');
  ok(man.background_color === '#102D50' && man.theme_color === '#102D50', 'I7: cores do manifesto no azul da casa #102D50');
  ok(Array.isArray(man.icons) && man.icons.length === 3, 'I8: 3 ícones declarados');
}

// ---------- 2) arquivos de ícone ----------
function pngInfo(p) {
  const b = fs.readFileSync(p);
  if (b.length < 33 || b.toString('ascii', 1, 4) !== 'PNG') return null;
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), colorType: b[25] };
}
const ic = (n) => path.join(RAIZ, 'desafios', 'icones', n);
const i192 = pngInfo(ic('icone-192.png'));
const i512 = pngInfo(ic('icone-512.png'));
const iMask = pngInfo(ic('icone-maskable-512.png'));
const iApple = pngInfo(ic('apple-touch-icon-180.png'));
ok(i192 && i192.w === 192 && i192.h === 192, 'I9: icone-192.png é PNG 192x192');
ok(i512 && i512.w === 512 && i512.h === 512, 'I10: icone-512.png é PNG 512x512');
ok(iMask && iMask.w === 512 && iMask.h === 512, 'I11: icone-maskable-512.png é PNG 512x512');
ok(iApple && iApple.w === 180 && iApple.h === 180, 'I12: apple-touch-icon-180.png é PNG 180x180');
ok(iApple && iApple.colorType === 2, 'I13: ícone da Apple achatado (RGB, sem alfa)', iApple ? 'colorType=' + iApple.colorType : 'sem arquivo');
if (man) {
  for (const decl of man.icons) {
    ok(fs.existsSync(path.join(RAIZ, decl.src.replace(/^\//, ''))), 'I14: arquivo do ícone declarado existe: ' + decl.src);
  }
  const mask = man.icons.find((x) => x.purpose === 'maskable');
  ok(!!mask && mask.src.endsWith('icone-maskable-512.png'), 'I15: ícone maskable declarado com purpose maskable');
}

// ---------- 3) head ----------
ok(conta(html, '<link rel="manifest" href="/desafios/manifest.webmanifest" />') === 1, 'I16: link do manifesto uma vez no head');
ok(conta(html, '<meta name="theme-color" content="#102D50" />') === 1, 'I17: theme-color #102D50 uma vez');
ok(conta(html, '<link rel="apple-touch-icon" sizes="180x180" href="/desafios/icones/apple-touch-icon-180.png" />') === 1, 'I18: apple-touch-icon novo (180) uma vez');
ok(html.includes('<link rel="apple-touch-icon" href="/apple-touch-icon.png" />'), 'I19: apple-touch-icon antigo PRESERVADO (etapa aditiva)');
ok(conta(html, '<meta name="mobile-web-app-capable" content="yes" />') === 1, 'I20: meta mobile-web-app-capable');
ok(conta(html, '<meta name="apple-mobile-web-app-capable" content="yes" />') === 1, 'I21: meta apple-mobile-web-app-capable');
ok(conta(html, '<meta name="apple-mobile-web-app-title" content="Chance na Vaga" />') === 1, 'I22: meta apple-mobile-web-app-title');
const iHead = html.indexOf('<link rel="manifest"');
ok(iHead > -1 && iHead < html.indexOf('</head>'), 'I23: acréscimos dentro do <head>');

// ---------- 4) botão visível ----------
ok(conta(html, 'id="btnInstalarApp"') === 1, 'I24: botão de instalar existe uma vez');
ok(html.includes('📲 Instale o Chance na Vaga na tela do seu celular — toque aqui'), 'I25: texto do botão (o do Augusto, 08:51)');
const iEnvio = html.indexOf('class="ni-envio"');
const iBtn = html.indexOf('id="btnInstalarApp"');
const iPainel = html.indexOf('id="v2Painel"');
ok(iEnvio > -1 && iEnvio < iBtn && iBtn < iPainel, 'I26: botão abaixo do envio e antes do painel (visível, fora do cofre)');
ok(html.includes('<style id="icone-app-css">') && html.includes('.btn-instalar-app'), 'I27: CSS do botão presente');
ok(html.includes('class="ia-bolinha"'), 'I27b: bolinha de atenção dentro do botão');
ok(html.includes('@keyframes ia-pulso') && html.includes('@keyframes ia-pisca'), 'I27c: pulso suave + bolinha piscando (só no botão)');
ok(/@media \(prefers-reduced-motion: reduce\)\{\s*\.btn-instalar-app\{ animation:none; \}/.test(html), 'I27d: prefers-reduced-motion desliga o pulso');

// ---------- 5) bloquinho na Ajuda ----------
const iAjuda = html.indexOf('id="v4Ajuda"');
const iBloco = html.indexOf('id="cardInstalarApp"');
const iVoltarAjuda = html.indexOf('id="v4BtnVoltarAjuda"');
ok(iAjuda > -1 && iAjuda < iBloco && iBloco < iVoltarAjuda, 'I28: bloquinho DENTRO da janelinha Ajuda e segurança');
const bloco = html.slice(iBloco, html.indexOf('</div>', iBloco));
ok(bloco.includes('Deixe o Chance na Vaga na tela do seu celular'), 'I29: título do bloquinho');
ok(bloco.includes('Instalar aplicativo') && bloco.includes('Adicionar à tela inicial'), 'I30: passo a passo do Android no bloquinho');
ok(bloco.includes('Compartilhar') && bloco.includes('Adicionar à Tela de Início'), 'I31: passo a passo do iPhone no bloquinho');
ok(!/notifica/i.test(bloco), 'I32: bloquinho NÃO promete notificação no ícone');
ok(bloco.includes('No computador (Chrome ou Edge)') && bloco.includes('barra de endereços'), 'I32b: instrução do computador no bloquinho (checagem geral 29 dez 2026)');

// ---------- 6) script ----------
ok(html.includes('<script id="icone-app-js">'), 'I33: script do botão presente');
const js = html.slice(html.indexOf('<script id="icone-app-js">'), html.indexOf('</script>', html.indexOf('<script id="icone-app-js">')));
ok(js.includes('beforeinstallprompt'), 'I34: script escuta beforeinstallprompt');
ok(js.includes('appinstalled'), 'I35: script trata appinstalled');
ok(js.includes('display-mode: standalone'), 'I36: script some com o botão em modo standalone');
ok(js.includes("getElementById('v4BtnAjuda')") && js.includes("getElementById('cardInstalarApp')"), 'I37: último recurso preservado (se até o modal falhar, abre a Ajuda no bloquinho)');
ok(js.includes("modalInstalarApp") && js.includes('iam-ios') && js.includes('Adicionar à Tela de Início'), 'I37b-E85: sem prompt, o toque abre a TELINHA (modal) do Instalar — caminho principal da Etapa 85');
ok(html.includes('<style id="instalar-modal-css">') && html.includes('.iam-fundo'), 'I37c-E85: CSS próprio da telinha do Instalar');

// ---------- 7) navegador: botão visível e fallback ----------
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844 });
  await page.goto('file://' + ARQ, { waitUntil: 'load' });
  await esperar(600);
  const visivel = await page.evaluate(() => {
    const b = document.getElementById('btnInstalarApp');
    if (!b || b.hidden) return false;
    const r = b.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });
  ok(visivel, 'I38: botão visível na tela inicial (390px)');
  await page.evaluate(() => document.getElementById('btnInstalarApp').scrollIntoView({ block: 'center' }));
  await esperar(300);
  await page.click('#btnInstalarApp');
  await esperar(600);
  const fallback = await page.evaluate(() => {
    const m = document.getElementById('modalInstalarApp');
    return { modalAberto: !!m && !m.hidden && m.getBoundingClientRect().height > 0,
             temPassos: !!m && (m.textContent.includes('Adicionar à Tela de Início') || m.textContent.includes('Instalar aplicativo')) };
  });
  ok(fallback.modalAberto && fallback.temPassos, 'I39-E85: toque sem prompt nativo abre a TELINHA do Instalar (modal visível, com o passo a passo)');
  await page.evaluate(() => {
    const m = document.getElementById('modalInstalarApp');
    const b = m && m.querySelector('.iam-entendi');
    if (b) b.click();
  });
  await esperar(300);
  const semRolagem = await page.evaluate(() => document.documentElement.scrollWidth <= 390 + 1);
  ok(semRolagem, 'I40: página sem rolagem lateral em 390px');

  // ---------- 8) CHECAGEM GERAL 29 dez 2026: janela de cartão aberta ----------
  // Com um cartão aberto (o print do Augusto, com o Acompanhar aberto),
  // o #v4Gerais fica escondido e o toque no Instalar não mostrava NADA.
  // Agora o toque fecha a janela pelo próprio cartão e abre a Ajuda
  // com o bloquinho VISÍVEL.
  await page.evaluate(() => {
    const ajuda = document.getElementById('v4Ajuda');
    if (ajuda && !ajuda.hidden) document.getElementById('v4BtnAjuda').click();
    window.scrollTo(0, 0);
  });
  await esperar(300);
  await page.evaluate(() => {
    const c = document.querySelector('[data-v2-cartao="candidaturas"]') || document.querySelector('[data-v2-cartao]');
    if (c) c.click();
  });
  await esperar(500);
  const expansaoAberta = await page.evaluate(() => {
    const e = document.getElementById('v2Expansao');
    return !!e && !e.hidden;
  });
  ok(expansaoAberta, 'I41: janela de cartão aberta para o cenário do defeito');
  await page.evaluate(() => document.getElementById('btnInstalarApp').scrollIntoView({ block: 'center' }));
  await esperar(300);
  await page.click('#btnInstalarApp');
  await esperar(1200);
  const visivelComJanela = await page.evaluate(() => {
    const m = document.getElementById('modalInstalarApp');
    if (!m || m.hidden) return false;
    const cs = getComputedStyle(m);
    return cs.display !== 'none' && m.getBoundingClientRect().height > 0;
  });
  ok(visivelComJanela, 'I42-E85: com a janela aberta, o toque no Instalar abre a TELINHA por cima de tudo (defeito de 29 dez corrigido de vez)');
} finally {
  await browser.close();
}

console.log(`== teste-icone-app: ${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
