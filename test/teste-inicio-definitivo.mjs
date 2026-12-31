// Teste LOCAL da ETAPA 77 — ABERTURA DEFINITIVA DO PAINEL
// (ordem do Augusto em 28 dez 2026, com a referência visual dele):
// a abertura da aba Início é, nesta ordem: (1) cabeçalho azul
// compacto sem slogans, (2) 4 indicadores pequenos, (3) gráfico de
// LINHAS suaves (azul Recebidos com preenchimento claro, verde
// Avançaram) alimentado pelos dados REAIS da serieSemana — inteiro
// na primeira dobra, sem rolagem horizontal (WCAG Reflow),
// (4) pesquisa rápida arredondada, (5) fila com a pílula de novos
// e o SCORE em destaque, (6) entrada de Empresas e centros,
// (7) Falar com a Maga, (8) menu inferior sem cobrir o conteúdo.
// Identificação/instalar/diretoria moram na folha MAIS (diretoria
// só para quem tem a 2ª senha; instalar some se já instalado) e os
// "❓ Como funciona" viraram ícones de ajuda (?). Perto da Vaga,
// Convite em Lote e Módulos seguem depois, recolhidos (Etapa 76).
// Testado em 320/375/390/393/430px + desktop 1280.
// TUDO fictício. Rode: node test/teste-inicio-definitivo.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const ARQ = path.join(aqui, '..', 'painel', 'index.html');
const CAP_DIR = path.join(aqui, '..', '..', 'subida-inicio-definitivo-28dez', 'capturas');
fs.mkdirSync(CAP_DIR, { recursive: true });
const html = fs.readFileSync(ARQ, 'utf8');
const versaoJson = fs.readFileSync(path.join(aqui, '..', 'painel', 'versao.json'), 'utf8');

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}
const conta = (s, t) => s.split(t).length - 1;
const idx = (t) => html.indexOf(t);

/* ================= ESTÁTICO ================= */
check('S1: ordem da abertura no DOM — saudação, contadores, gráfico, busca, fila, empresas, maga, perto, lote, módulos',
  idx('id="inicio-ola"') > -1 &&
  idx('id="inicio-ola"') < idx('id="inicio-contadores"') &&
  idx('id="inicio-contadores"') < idx('id="inicio-grafico-box"') &&
  idx('id="inicio-grafico-box"') < idx('id="inicio-busca-box"') &&
  idx('id="inicio-busca-box"') < idx('id="inicio-fila-box"') &&
  idx('id="inicio-fila-box"') < idx('id="inicio-empresas-box"') &&
  idx('id="inicio-empresas-box"') < idx('id="inicio-maga-box"') &&
  idx('id="inicio-maga-box"') < idx('id="inicio-perto-box"') &&
  idx('id="inicio-perto-box"') < idx('id="inicio-lote-box"') &&
  idx('id="inicio-lote-box"') < idx('id="inicio-modulos-box"'));
check('S2: cabeçalho sem slogans nem textos institucionais',
  !html.includes('braço direito do recrutador') && !html.includes('parceria com a LA Brasil · Apoio') &&
  html.includes('<h1>Painel do Recrutador</h1>'));
check('S3: conta (quem/instalar/diretoria) DENTRO da folha Mais, fora do topo do painel',
  idx('id="nav-mais-folha"') > -1 &&
  idx('id="mais-conta"') > idx('id="nav-mais-folha"') &&
  idx('id="quem"') > idx('id="mais-conta"') &&
  idx('id="mais-instalar"') > idx('id="mais-conta"') &&
  idx('id="diretoria-box"') > idx('id="mais-conta"') &&
  idx('id="diretoria-box"') < idx('id="nav-mais-lista"') &&
  idx('id="quem"') > idx('id="aba-inicio"')); // a folha mora depois da aba Início no corpo
check('S4: gráfico de linhas — sem barras, sem oscilação, sem dados simulados no código',
  conta(html, 'id="grafico-linhas"') === 1 && conta(html, 'id="grafico-barras"') === 0 &&
  !html.includes('graf-oscila') && !html.includes('graf-barra') &&
  html.includes('grafSerieLimpa') && html.includes("box.setAttribute('data-rec'"));
check('S5: ajuda (?) substitui os "Como funciona" do Início — 4 botões, 4 painéis, textos preservados',
  conta(html, 'class="ajuda77-btn"') === 4 &&
  ['ajuda-grafico', 'ajuda-busca', 'ajuda-fila', 'ajuda-modulos'].every((id) => conta(html, `id="${id}"`) === 1) &&
  html.includes('A busca só localiza') && html.includes('Quem chegou primeiro é atendido primeiro') &&
  html.includes('Atualiza sozinho a cada minuto'));
check('S6: ids novos da etapa uma vez cada; versão 94.8 na página e no versao.json',
  ['inicio-ola', 'inicio-ola-nome', 'inicio-ola-empresa', 'grafico-linhas', 'grafico-eixo', 'fila-pilula', 'inicio-empresas-box', 'inicio-maga-box', 'mais-conta', 'mais-instalar', 'aba-mais-btn', 'inicio-definitivo-css'].every((id) => conta(html, `id="${id}"`) === 1) &&
  html.includes("var VERSAO_PAINEL = '94.8'") && JSON.parse(versaoJson).versao === '94.8');
check('S7: instalar some pelo #mais-instalar (standalone/appinstalled) e a diretoria segue com a manchete viva',
  html.includes("getElementById('mais-instalar')") && conta(html, 'casca77.hidden = true') === 2 &&
  html.includes('new MutationObserver(atualizarMancheteDir)'));
check('S8: menu inferior com respiro — padding do painel cobre a barra + safe-area',
  html.includes('padding-bottom:calc(88px + env(safe-area-inset-bottom,0px))'));
check('S9: folha Mais também no computador (caixa centrada ≥721px) e botão ☰ Mais na barra de abas',
  html.includes('@media (min-width:721px)') && html.includes('id="aba-mais-btn"') && html.includes("addEventListener('click', abrirFolhaMais)"));

/* ================= NAVEGADOR (API simulada) ================= */
function scriptMock(temDiretoria) {
  window.__apiLog = [];
  const filaMock = [
    { codigo: '90000001', nome: 'Fila Teste 1', area: 'Recepção', vaga: 'Recepcionista', recebidoRotulo: '28/12 · 08:01', ts: 1766000000000, scoreCandidato: { score: 74, explicacao: 'Currículo completo.' } },
    { codigo: '90000002', nome: 'Fila Teste 2', area: 'Vendas', vaga: 'Vendedor', recebidoRotulo: '28/12 · 08:02', ts: 1766000060000, scoreCandidato: { score: 38, explicacao: 'Faltam dados.' } },
    { codigo: '90000003', nome: 'Fila Teste 3', area: 'TI', vaga: 'Analista', recebidoRotulo: '28/12 · 08:03', ts: 1766000120000, scoreCandidato: null },
  ];
  window.fetch = async (url, opts) => {
    let body = {};
    try { body = JSON.parse((opts && opts.body) || '{}'); } catch (e) {}
    const a = body.action || '';
    window.__apiLog.push(a);
    const R = (obj) => ({ ok: true, status: 200, json: async () => obj, text: async () => JSON.stringify(obj) });
    if (a === 'login') return R({ ok: true, token: 'tok-teste', ident: { nome: 'Augusto Teste', nomeFantasia: 'L A Brasil', cnpj: '' }, label: 'Augusto (admin)' });
    if (a === 'me') return R({ ok: true, ident: { nome: 'Augusto Teste', nomeFantasia: 'L A Brasil', cnpj: '' }, label: 'Augusto (admin)', role: 'admin', temSenhaDiretoria: !!temDiretoria, diretoriaDesbloqueada: false, canImportCurriculos: false });
    if (a === 'listParticipants') return R({ ok: true, completos: [], outros: [], soParticiparam: [], soParticiparamTotal: 0 });
    if (a === 'listPendentes') return R({ ok: true, total: 0, itens: [] });
    if (a === 'resumoInicio') return R({ ok: true, contadores: { novos: 4, emAnalise: 14, entrevistas: 0, pendencias: 0 }, serieSemana: { dias: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'], recebidos: [3, 5, 2, 6, 4, 1, 0], avancaram: [1, 2, 0, 3, 2, 0, 0], semana: '28/12 a 03/01' }, filaTotal: 3, fila: filaMock });
    return R({ ok: true });
  };
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
async function novaPagina(largura, altura, temDiretoria, reduzir) {
  const page = await browser.newPage();
  await page.setViewport({ width: largura, height: altura });
  await page.evaluateOnNewDocument(scriptMock, temDiretoria);
  if (reduzir) await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.goto('file://' + ARQ, { waitUntil: 'load' });
  await esperar(400);
  await page.type('#usuario', 'augusto');
  await page.type('#senha', '000000');
  await page.click('#btn-entrar');
  await esperar(1500);
  return page;
}
const LARGURAS = [
  { w: 320, h: 568 }, { w: 375, h: 667 }, { w: 390, h: 844 }, { w: 393, h: 852 }, { w: 430, h: 932 },
];
try {
  for (const L of LARGURAS) {
    const page = await novaPagina(L.w, L.h, false, false);
    const info = await page.evaluate(() => {
      const topo = (id) => { const e = document.getElementById(id); return e ? Math.round(e.getBoundingClientRect().top + window.scrollY) : -1; };
      const graf = document.getElementById('inicio-grafico-box').getBoundingClientRect();
      return {
        semRolagemX: document.documentElement.scrollWidth <= window.innerWidth + 1,
        ordem: ['inicio-ola', 'inicio-contadores', 'inicio-grafico-box', 'inicio-busca-box', 'inicio-fila-box', 'inicio-empresas-box', 'inicio-maga-box'].map(topo),
        grafTopo: Math.round(graf.top), grafBase: Math.round(graf.bottom), alturaTela: window.innerHeight,
        cont: ['cont-novos', 'cont-analise', 'cont-entrevistas', 'cont-pendencias'].map((i) => document.getElementById(i).textContent),
        ola: document.getElementById('inicio-ola-nome').textContent,
        olaEmp: document.getElementById('inicio-ola-empresa').textContent,
        cabAltura: Math.round(document.querySelector('header').getBoundingClientRect().height),
      };
    });
    const ordemOk = info.ordem.every((v, i) => v > -1 && (i === 0 || v > info.ordem[i - 1]));
    check(`N${L.w}: sem rolagem horizontal`, info.semRolagemX, JSON.stringify(info));
    check(`N${L.w}: ordem visual da abertura (saudação < contadores < gráfico < busca < fila < empresas < maga)`, ordemOk, info.ordem.join(','));
    // ETAPA 91 (prévia aprovada em 30 dez): no celular o menu lateral
    // novo vai EMPILHADO acima do conteúdo — o gráfico não cabe mais
    // na 1ª dobra junto com o menu. A checagem nova prova o que a
    // prévia promete: o gráfico está INTEIRO (altura completa, sem
    // corte) logo depois do menu + saudação + quadrados, e a ordem
    // visual da abertura segue a de sempre. No computador (≥1024px)
    // a dobra de sempre continua valendo (menu ao lado, não acima).
    if (L.w >= 1024) {
      check(`N${L.w}: gráfico INTEIRO na abertura (base do cartão dentro da 1ª dobra)`, info.grafBase <= info.alturaTela + 1 && info.grafTopo >= 0, `topo=${info.grafTopo} base=${info.grafBase} tela=${info.alturaTela}`);
    } else {
      check(`N${L.w}: gráfico INTEIRO logo após o menu empilhado (sem corte, altura completa)`, info.grafTopo > 0 && (info.grafBase - info.grafTopo) >= 250 && (info.grafBase - info.grafTopo) <= 340, `topo=${info.grafTopo} base=${info.grafBase} altura=${info.grafBase - info.grafTopo}`);
    }
    check(`N${L.w}: contadores reais (4/14/0/0), saudação com nome e empresa, cabeçalho compacto`, JSON.stringify(info.cont) === JSON.stringify(['4', '14', '0', '0']) && info.ola === 'Olá, Augusto!' && info.olaEmp === 'L A Brasil' && info.cabAltura <= 48, JSON.stringify(info));
    if (L.w === 390) await page.screenshot({ path: path.join(CAP_DIR, 'teste-inicio-390.png') });
    if (L.w === 320) await page.screenshot({ path: path.join(CAP_DIR, 'teste-inicio-320.png') });
    await page.close();
  }
  { // 390: gráfico de linhas com os dados reais + fila com score + ajudas
    const page = await novaPagina(390, 844, false, false);
    const g = await page.evaluate(() => {
      const box = document.getElementById('grafico-linhas');
      const eixo = [...document.querySelectorAll('#grafico-eixo span')].map((s) => s.textContent);
      return {
        rec: box.getAttribute('data-rec'), av: box.getAttribute('data-av'),
        pontos: document.querySelectorAll('#grafico-linhas .graf-ponto').length,
        temSvg: !!box.querySelector('svg'),
        linhaRec: (box.querySelector('.graf-linha-rec') || {}).getAttribute ? box.querySelector('.graf-linha-rec').getAttribute('d') : '',
        temArea: !!box.querySelector('.graf-area'),
        eixo, atualizado: document.getElementById('grafico-atualizado').textContent,
        pilula: document.getElementById('fila-pilula').textContent,
        pilulaVisivel: !document.getElementById('fila-pilula').classList.contains('escondido'),
        score74: (() => { const b = document.querySelector('.fila-item .bolinha-score'); return b ? { texto: b.textContent, mini: b.classList.contains('mini'), largura: Math.round(b.getBoundingClientRect().width) } : null; })(),
        semScore: document.querySelectorAll('.fila-item').length === 3 && document.querySelectorAll('.fila-item .bolinha-score').length === 0,
      };
    });
    check('N390a: gráfico de linhas com os dados REAIS da série (rec 3,5,2,6,4,1,0 · av 1,2,0,3,2,0,0), 21 pontos e preenchimento', g.rec === '3,5,2,6,4,1,0' && g.av === '1,2,0,3,2,0,0' && g.pontos === 21 && g.temSvg && g.temArea && (g.linhaRec || '').length > 100, JSON.stringify(g));
    check('N390b: eixo com os 7 dias e o dia de hoje marcado como "Hoje"; "Atualizado às" presente', g.eixo.length === 7 && g.eixo.includes('Hoje') && /Atualizado às \d{2}:\d{2}/.test(g.atualizado), JSON.stringify(g.eixo));
    check('N390c: fila — pílula "3 novos" visível e NENHUMA bolinha de score (Etapa 89: score fora do painel, mesmo vindo da API)', g.pilula === '3 novos' && g.pilulaVisivel && g.score74 === null && g.semScore, JSON.stringify(g));
    // ajudas: nascem fechadas; o toque abre e fecha
    const aj0 = await page.evaluate(() => document.getElementById('ajuda-grafico').classList.contains('escondido'));
    await page.evaluate(() => { document.querySelector('[data-ajuda="ajuda-grafico"]').click(); });
    await esperar(150);
    const aj1 = await page.evaluate(() => !document.getElementById('ajuda-grafico').classList.contains('escondido'));
    await page.evaluate(() => { document.querySelector('[data-ajuda="ajuda-grafico"]').click(); });
    await esperar(150);
    const aj2 = await page.evaluate(() => document.getElementById('ajuda-grafico').classList.contains('escondido'));
    check('N390d: ícone de ajuda (?) do gráfico nasce fechado, abre no toque e fecha no outro toque', aj0 && aj1 && aj2);
    // Empresas e centros navega
    await page.evaluate(() => { document.getElementById('inicio-empresas-box').click(); });
    await esperar(500);
    const emp = await page.evaluate(() => !document.getElementById('aba-empresas').classList.contains('escondido'));
    check('N390e: "Empresas e centros" abre a aba Empresas e Vagas', emp);
    await page.close();
  }
  { // 390: folha Mais SEM diretoria (recrutador comum) e COM diretoria
    const page = await novaPagina(390, 844, false, false);
    await page.evaluate(() => { document.querySelector('#nav-movel [data-navaba="mais"]').click(); });
    await esperar(300);
    const m1 = await page.evaluate(() => ({
      aberta: document.getElementById('nav-mais-folha').classList.contains('ligado'),
      quem: document.getElementById('quem').textContent,
      temInstalar: !!document.getElementById('btnInstalarPainel'),
      instalarNaFolha: document.getElementById('nav-mais-folha').contains(document.getElementById('instalar-painel-box')),
      diretoriaEscondida: document.getElementById('diretoria-box').classList.contains('escondido'),
      itens: document.querySelectorAll('#nav-mais-lista .nav-mais-item').length,
    }));
    check('N390f: Mais (celular) abre com identificação e instalar; diretoria ESCONDIDA para quem não tem 2ª senha', m1.aberta && m1.quem.includes('Augusto Teste') && m1.temInstalar && m1.instalarNaFolha && m1.diretoriaEscondida && m1.itens >= 8, JSON.stringify(m1));
    await page.close();
    const page2 = await novaPagina(390, 844, true, false);
    await page2.evaluate(() => { document.querySelector('#nav-movel [data-navaba="mais"]').click(); });
    await esperar(300);
    const m2 = await page2.evaluate(() => ({
      diretoriaVisivel: !document.getElementById('diretoria-box').classList.contains('escondido'),
      senhaNaFolha: document.getElementById('nav-mais-folha').contains(document.getElementById('dir-senha2')),
    }));
    check('N390g: Mais com 2ª senha cadastrada — diretoria APARECE na folha, com o campo da senha', m2.diretoriaVisivel && m2.senhaNaFolha, JSON.stringify(m2));
    await page2.screenshot({ path: path.join(CAP_DIR, 'teste-mais-390.png') });
    await page2.close();
  }
  { // desktop 1280: Mais pela barra de abas + contadores em 4 colunas
    const page = await novaPagina(1280, 900, true, false);
    const antes = await page.evaluate(() => ({
      semRolagemX: document.documentElement.scrollWidth <= window.innerWidth + 1,
      colsCont: getComputedStyle(document.getElementById('inicio-contadores')).gridTemplateColumns.split(' ').filter(Boolean).length,
      navDisplay: getComputedStyle(document.getElementById('nav-movel')).display,
    }));
    await page.evaluate(() => { document.getElementById('aba-mais-btn').click(); });
    await esperar(300);
    const depois = await page.evaluate(() => {
      const caixa = document.querySelector('#nav-mais-folha .nav-mais-caixa');
      const r = caixa.getBoundingClientRect();
      return {
        aberta: document.getElementById('nav-mais-folha').classList.contains('ligado'),
        caixaVisivel: r.width > 200 && r.height > 200,
        quem: document.getElementById('quem').textContent,
        diretoriaVisivel: !document.getElementById('diretoria-box').classList.contains('escondido'),
      };
    });
    check('N1280: desktop sem rolagem X, contadores em 5 colunas (fileira única da Etapa 82) e sem navegação inferior', antes.semRolagemX && antes.colsCont === 5 && antes.navDisplay === 'none', JSON.stringify(antes));
    check('N1280b: botão ☰ Mais da barra abre a folha no desktop, com a conta e a diretoria', depois.aberta && depois.caixaVisivel && depois.quem.includes('Augusto Teste') && depois.diretoriaVisivel, JSON.stringify(depois));
    await page.screenshot({ path: path.join(CAP_DIR, 'teste-inicio-1280.png') });
    await page.close();
  }
  { // reduced-motion: desenho direto, valores finais
    const page = await novaPagina(390, 844, false, true);
    const rm = await page.evaluate(() => ({
      cont: document.getElementById('cont-novos').textContent,
      rec: document.getElementById('grafico-linhas').getAttribute('data-rec'),
      linha: (document.querySelector('.graf-linha-rec') || { getAttribute: () => '' }).getAttribute('d') || '',
    }));
    check('N390h: reduced-motion — gráfico desenhado direto com os valores reais, sem animação', rm.cont === '4' && rm.rec === '3,5,2,6,4,1,0' && rm.linha.length > 100, JSON.stringify(rm));
    await page.close();
  }
} finally {
  await browser.close();
}

console.log(`\nTOTAL: ${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
