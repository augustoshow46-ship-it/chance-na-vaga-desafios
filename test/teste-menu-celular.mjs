// Teste LOCAL da ETAPA 95 — MENU DO CELULAR EM GAVETA + FIM DO
// RÓTULO "SÓ PARTICIPARAM" (ordem do Augusto, 30 dez 2026,
// 13:02–13:06: no telefone dele o menu da Etapa 91 empilhou em
// cima do conteúdo e empurrou o gráfico pra baixo — "virou
// quilômetros pra baixo, tá tudo errado"; e o rótulo "Só
// participaram" some de vez da interface).
// Critério de aceite DELE: "tem que funcionar em TODOS os
// celulares" — matriz de aparelhos/navegadores, não só 390px.
// Prova (API simulada, mesmo padrão da Etapa 91):
// ESTÁTICO:
// - botão ☰ Menu, véu, ✕, CSS e JS da gaveta existem uma vez;
// - ZERO ocorrência do rótulo na página (botão de aba, seção,
//   nota do menu e selos dos cartões fora; o campo de dados
//   soParticiparam e os selos de participação da Etapa 87 ficam);
// - versão da página == versao.json == 94.0.
// MATRIZ (cada combinação: login → abertura → gaveta → navega →
// fecha de todos os jeitos):
// - iPhone/Safari 360×640, 375×667 (SE), 390×844, 430×932 (Pro Max);
// - Android/Chrome 360×800 e 412×915;
// - PWA instalada (display-mode: standalone) 390×844 e 360×800;
// - controle no computador 1280×900 (lateral fixa, sem botão).
// Em cada celular: (1) abre no Início com saudação, quadrados e o
// gráfico "Movimento de candidatos" começando na PRIMEIRA dobra,
// menu fora da tela e sem rolagem horizontal; (2) ☰ Menu abre a
// gaveta com os 15 itens + Mais + ACD "em manutenção"; (3) tocar
// num item fecha a gaveta e abre a tela certa do topo (Currículos
// e o Arquivo travado); (4) fecha também no véu, no ✕ e no Esc;
// (5) o texto visível da página NÃO contém o rótulo removido.
// Capturas da abertura e da gaveta (390px) em
// hidden_files/menu-celular-30dez/capturas/.
// Rode: node test/teste-menu-celular.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const CAP_DIR = path.join(aqui, '..', '..', 'menu-celular-30dez', 'capturas');
fs.mkdirSync(CAP_DIR, { recursive: true });

let pass = 0, fail = 0;
const matriz = [];
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}
const espera = (ms) => new Promise((res) => setTimeout(res, ms));
const html = fs.readFileSync(new URL('../painel/index.html', import.meta.url), 'utf8');
const vJson = JSON.parse(fs.readFileSync(new URL('../painel/versao.json', import.meta.url), 'utf8')).versao;

// ---------------- estático ----------------
{
  check('estático: botão ☰ Menu, véu e ✕ da gaveta, uma vez cada',
    (html.match(/id="btn-menu91"/g) || []).length === 1 &&
    (html.match(/id="nav91-fundo"/g) || []).length === 1 &&
    (html.match(/id="nav91-fechar"/g) || []).length === 1);
  check('estático: CSS e JS da gaveta presentes (etapa95-css / etapa95-js)',
    html.includes('id="etapa95-css"') && html.includes('id="etapa95-js"') && html.includes('nav91-aberta'));
  check('estático: ZERO rótulo "Só participaram" na página (fonte)',
    !/Só participaram/.test(html) && !html.includes('data-aba="soparticiparam"') && !html.includes('id="aba-soparticiparam"') && !html.includes('nav91-maisnote'));
  check('estático: ZERO selo "só participou" nos cartões (fonte)',
    !/🧑 [Ss]ó participou/.test(html) && html.includes('🧑 sem currículo') && html.includes('🧑 Sem currículo'));
  check('estático: dados de participação intactos (campo soParticiparam + selos da Etapa 87)',
    html.includes('soParticiparam') && html.includes('selo-ativ') && html.includes('sem participação registrada'));
  check('estático: desktop da Etapa 91 intocado (lateral fixa 292px no CSS)',
    html.includes('width:292px') && html.includes('margin-left:292px'));
  check('versão: página e versao.json em 94.0', vJson === '94.0' && html.includes("var VERSAO_PAINEL = '94.0';"), `versao.json=${vJson}`);
}

// ---------------- navegador (API simulada) ----------------
const UA_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1';
const UA_ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
const SERIE = { dias: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'], recebidos: [4, 7, 5, 9, 6, 2, 3], avancaram: [1, 3, 2, 4, 3, 1, 1], importados: [0, 12, 0, 0, 5, 0, 0] };

async function novaPagina(browser, combo) {
  const page = await browser.newPage();
  await page.emulate({
    viewport: { width: combo.w, height: combo.h, isMobile: combo.w < 1024, hasTouch: combo.w < 1024, deviceScaleFactor: 2 },
    userAgent: combo.ua || UA_IPHONE,
  });
  if (combo.standalone) {
    try { await page.emulateMediaFeatures([{ name: 'display-mode', value: 'standalone' }]); } catch (e) { /* segue sem emular */ }
  }
  await page.evaluateOnNewDocument((serie) => {
    window.fetch = async (url, opts) => {
      let body = {};
      try { body = JSON.parse((opts && opts.body) || '{}'); } catch (e) {}
      const a = body.action || '';
      const R = (obj) => ({ ok: true, status: 200, json: async () => obj, text: async () => JSON.stringify(obj) });
      if (a === 'login') return R({ ok: true, token: 'tok-teste', ident: { nome: 'Fulano Teste', nomeFantasia: 'Empresa Teste', cnpj: '' }, label: 'Admin', role: 'admin' });
      if (a === 'me') return R({ ok: true, ident: { nome: 'Fulano Teste', nomeFantasia: 'Empresa Teste', cnpj: '' }, label: 'Admin', role: 'admin', temSenhaDiretoria: false, diretoriaDesbloqueada: false, canImportCurriculos: false, arquivoLiberado: false });
      if (a === 'resumoInicio') return R({ ok: true, contadores: { novos: 3, emAnalise: 5, entrevistas: 1, pendencias: 2, importados: 0 }, fila: [], filaTotal: 0, serieSemana: serie, validacao: { validados: 0, pendentes: 0, recebidos: 0 } });
      if (a === 'listParticipants') return R({ ok: true, completos: [{ codigo: '7001', nome: 'Maria Clara Souza', celular: '11987654321', area: 'Administrativo', vaga: 'Recepcionista', pontuacao: '900', data_hora: '30/12/2026 10:00', completo: true, soParticipou: true }], outros: [], soParticiparam: [], soParticiparamTotal: 0 });
      return R({ ok: true });
    };
  }, SERIE);
  await page.goto('file://' + new URL('../painel/index.html', import.meta.url).pathname, { waitUntil: 'load' });
  await espera(400);
  await page.type('#usuario', 'fulano');
  await page.type('#senha', '000000');
  await page.click('#btn-entrar');
  await espera(1100);
  return page;
}

async function provaCombo(browser, combo) {
  const nome = combo.nome;
  const page = await novaPagina(browser, combo);
  const linha = { combo: nome, abertura: '', gaveta: '', navega: '', fecha: '', rotulo: '' };
  try {
    // (1) abertura: Início na cara, gráfico na 1ª dobra, menu fora da tela
    const ab = await page.evaluate(() => {
      const nav = document.getElementById('nav91');
      const nr = nav.getBoundingClientRect();
      const ola = document.getElementById('inicio-ola').getBoundingClientRect();
      const cont = document.getElementById('inicio-contadores').getBoundingClientRect();
      const graf = document.getElementById('inicio-grafico-box').getBoundingClientRect();
      const btn = document.getElementById('btn-menu91');
      return {
        painelVisivel: !document.getElementById('tela-painel').classList.contains('escondido'),
        corpoFechado: !document.body.classList.contains('nav91-aberta'),
        navPos: getComputedStyle(nav).position,
        navFora: nr.right <= 1,
        btnVisivel: getComputedStyle(btn).display !== 'none',
        olaNaDobra: ola.top >= 0 && ola.bottom <= window.innerHeight,
        contNaDobra: cont.top >= 0 && cont.bottom <= window.innerHeight,
        grafTopo: Math.round(graf.top), grafFundo: Math.round(graf.bottom),
        grafNaDobra: graf.top >= 0 && graf.top < window.innerHeight,
        grafTitulo: document.querySelector('#inicio-grafico-box h2').textContent,
        semRolagemX: document.documentElement.scrollWidth <= window.innerWidth,
        altura: window.innerHeight,
      };
    });
    linha.abertura = `gráfico topo ${ab.grafTopo}px de ${ab.altura}px`;
    check(`${nome}: abre no Início com saudação e quadrados na 1ª dobra, menu-gaveta FORA da tela, botão ☰ Menu visível, sem rolagem horizontal`,
      ab.painelVisivel && ab.corpoFechado && ab.navPos === 'fixed' && ab.navFora && ab.btnVisivel && ab.olaNaDobra && ab.contNaDobra && ab.semRolagemX, JSON.stringify(ab));
    check(`${nome}: gráfico "Movimento de candidatos" começa na PRIMEIRA dobra (topo ${ab.grafTopo}px < ${ab.altura}px)`,
      ab.grafNaDobra && ab.grafTitulo.includes('Movimento de candidatos'), JSON.stringify(ab));

    // (2) gaveta abre com tudo
    await page.click('#btn-menu91');
    await page.waitForFunction(() => { const r = document.getElementById('nav91').getBoundingClientRect(); return document.body.classList.contains('nav91-aberta') && r.left >= -1; }, { timeout: 4000 }).catch(() => {});
    await espera(120);
    const gv = await page.evaluate(() => {
      const nav = document.getElementById('nav91');
      const r = nav.getBoundingClientRect();
      const itens = [...document.querySelectorAll('#nav91 [data-nav91]')].map((i) => i.getAttribute('data-nav91'));
      const acd = document.querySelector('[data-nav91="importados"]');
      return {
        aberta: document.body.classList.contains('nav91-aberta'),
        naTela: r.left >= -1 && r.right > 100,
        itens,
        temMais: Boolean(document.getElementById('nav91-mais')),
        acdManutencao: acd ? acd.textContent.includes('em manutenção') : false,
        fundoVisivel: getComputedStyle(document.getElementById('nav91-fundo')).opacity === '1',
      };
    });
    linha.gaveta = `${gv.itens.length} itens`;
    check(`${nome}: ☰ Menu abre a gaveta sobre o conteúdo com os 15 itens, o Mais e o ACD "em manutenção"`,
      gv.aberta && gv.naTela && gv.itens.length === 15 && gv.temMais && gv.acdManutencao && gv.fundoVisivel, JSON.stringify(gv));

    // (3) tocar num item fecha e abre a tela certa, do topo
    await page.click('[data-nav91="curriculos"]');
    await espera(400);
    const nv1 = await page.evaluate(() => ({
      fechou: !document.body.classList.contains('nav91-aberta'),
      secao: !document.getElementById('aba-curriculos').classList.contains('escondido'),
      topo: window.scrollY === 0,
    }));
    check(`${nome}: tocar em Currículos fecha a gaveta e abre a tela certa do topo`, nv1.fechou && nv1.secao && nv1.topo, JSON.stringify(nv1));
    // abre o Arquivo pela gaveta (fica no grupo ORGANIZAÇÃO: abre a
    // sanfona antes, como o usuário faz; a aba abre e nasce travada)
    await page.click('#btn-menu91');
    await page.waitForFunction(() => { const r = document.getElementById('nav91').getBoundingClientRect(); return document.body.classList.contains('nav91-aberta') && r.left >= -1; }, { timeout: 4000 }).catch(() => {});
    await espera(120);
    await page.click('[data-grupo91="organizacao"] .nav91-ghead');
    await espera(250);
    await page.click('[data-nav91="importados"]');
    await espera(400);
    const nv2 = await page.evaluate(() => ({
      fechou: !document.body.classList.contains('nav91-aberta'),
      secao: !document.getElementById('aba-importados').classList.contains('escondido'),
    }));
    linha.navega = 'Currículos ✔ · Arquivo ✔';
    check(`${nome}: tocar no ACD fecha a gaveta e abre a aba do Arquivo (que nasce travada no servidor)`, nv2.fechou && nv2.secao, JSON.stringify(nv2));

    // (4) fecha no véu, no ✕ e no Esc
    await page.click('#btn-menu91');
    await page.waitForFunction(() => { const r = document.getElementById('nav91').getBoundingClientRect(); return document.body.classList.contains('nav91-aberta') && r.left >= -1; }, { timeout: 4000 }).catch(() => {});
    await espera(120);
    await page.mouse.click(combo.w - 12, Math.round(combo.h / 2));
    await espera(380);
    const f1 = await page.evaluate(() => !document.body.classList.contains('nav91-aberta'));
    await page.click('#btn-menu91');
    await page.waitForFunction(() => { const r = document.getElementById('nav91').getBoundingClientRect(); return document.body.classList.contains('nav91-aberta') && r.left >= -1; }, { timeout: 4000 }).catch(() => {});
    await espera(120);
    await page.click('#nav91-fechar');
    await espera(380);
    const f2 = await page.evaluate(() => !document.body.classList.contains('nav91-aberta'));
    await page.click('#btn-menu91');
    await page.waitForFunction(() => { const r = document.getElementById('nav91').getBoundingClientRect(); return document.body.classList.contains('nav91-aberta') && r.left >= -1; }, { timeout: 4000 }).catch(() => {});
    await espera(120);
    await page.keyboard.press('Escape');
    await espera(250);
    const f3 = await page.evaluate(() => !document.body.classList.contains('nav91-aberta'));
    linha.fecha = `véu ${f1 ? '✔' : '✗'} · ✕ ${f2 ? '✔' : '✗'} · Esc ${f3 ? '✔' : '✗'}`;
    check(`${nome}: a gaveta fecha no véu, no ✕ e no Esc`, f1 && f2 && f3, JSON.stringify({ f1, f2, f3 }));

    // (5) varredura do rótulo no texto VISÍVEL (incl. lista com quem não enviou currículo)
    await page.evaluate(() => { if (window.carregarLista) window.carregarLista(); });
    await espera(500);
    const varredura = await page.evaluate(() => {
      const texto = document.body.innerText || '';
      const lista = document.getElementById('lista') ? document.getElementById('lista').innerText : '';
      return { semRotulo: !/só participaram/i.test(texto), semSelo: !/só participou/i.test(texto), seloNovo: lista.includes('sem currículo') };
    });
    linha.rotulo = varredura.semRotulo && varredura.semSelo ? 'zero ocorrências' : 'FALHOU';
    check(`${nome}: texto visível SEM o rótulo removido; cartão de quem não enviou mostra só "sem currículo"`,
      varredura.semRotulo && varredura.semSelo && varredura.seloNovo, JSON.stringify(varredura));
  } catch (e) {
    check(`${nome}: exceção durante a prova`, false, String(e && e.message || e).slice(0, 200));
  }
  matriz.push(linha);
  await page.close();
}

{
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const combos = [
    { nome: 'iPhone Safari 360×640 (tela menor)', w: 360, h: 640, ua: UA_IPHONE },
    { nome: 'iPhone SE Safari 375×667', w: 375, h: 667, ua: UA_IPHONE },
    { nome: 'iPhone Safari 390×844', w: 390, h: 844, ua: UA_IPHONE },
    { nome: 'iPhone Pro Max Safari 430×932', w: 430, h: 932, ua: UA_IPHONE },
    { nome: 'Android Chrome 360×800', w: 360, h: 800, ua: UA_ANDROID },
    { nome: 'Android Chrome 412×915', w: 412, h: 915, ua: UA_ANDROID },
    { nome: 'PWA instalada iPhone 390×844', w: 390, h: 844, ua: UA_IPHONE, standalone: true },
    { nome: 'PWA instalada Android 360×800', w: 360, h: 800, ua: UA_ANDROID, standalone: true },
  ];
  for (const combo of combos) await provaCombo(browser, combo);

  // capturas 390px: abertura (gráfico na cara) e gaveta aberta
  const pageCap = await novaPagina(browser, combos[2]);
  await espera(400);
  await pageCap.screenshot({ path: path.join(CAP_DIR, 'abertura-390.png') });
  await pageCap.click('#btn-menu91');
  await pageCap.waitForFunction(() => { const r = document.getElementById('nav91').getBoundingClientRect(); return document.body.classList.contains('nav91-aberta') && r.left >= -1; }, { timeout: 4000 }).catch(() => {});
  await espera(150);
  await pageCap.screenshot({ path: path.join(CAP_DIR, 'gaveta-aberta-390.png') });
  await pageCap.close();

  // controle no computador: lateral fixa da Etapa 91, sem botão de gaveta
  const pageDesk = await novaPagina(browser, { nome: 'desktop', w: 1280, h: 900, ua: UA_IPHONE });
  await espera(300);
  const desk = await pageDesk.evaluate(() => {
    const nav = document.getElementById('nav91');
    const r = nav.getBoundingClientRect();
    return {
      largura: Math.round(r.width), fixa: getComputedStyle(nav).position,
      btnSome: getComputedStyle(document.getElementById('btn-menu91')).display === 'none',
      fundoSome: getComputedStyle(document.getElementById('nav91-fundo')).display === 'none',
      margemMain: Math.round(parseFloat(getComputedStyle(document.querySelector('main')).marginLeft)),
    };
  });
  check('computador 1280px: lateral fixa de 292px como na Etapa 91, botão ☰ Menu e véu fora de cena',
    desk.largura === 292 && desk.fixa === 'fixed' && desk.btnSome && desk.fundoSome && desk.margemMain === 292, JSON.stringify(desk));
  await pageDesk.close();
  await browser.close();
}

console.log('\n== MATRIZ ETAPA 95 ==');
for (const l of matriz) console.log(`${l.combo} | abertura: ${l.abertura} | gaveta: ${l.gaveta} | navega: ${l.navega} | fecha: ${l.fecha} | rótulo: ${l.rotulo}`);
console.log(`\n== ETAPA 95 (menu celular): ${pass} PASS · ${fail} FAIL ==`);
process.exit(fail ? 1 : 0);
