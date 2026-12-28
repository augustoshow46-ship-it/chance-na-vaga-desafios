// Teste LOCAL da ETAPA 74 — COLCHETES NO PAINEL INTEIRO (pedido do
// Augusto em 28 dez 2026: "olhar cada tela, cada entrada e alinhar
// tudo" — texto explicativo longo fora de colchete é "poluição").
// Os textos explicativos de TODAS as telas (Login, Início, Currículos,
// Importados, Quarentena, Aguardando, Só participaram, Lote, Admin,
// Anunciar Vaga, Meus pedidos, Central, Empresas e Vagas) viram
// colchetes74 no padrão genérico .x-colchete das Etapas 72/73, com
// manchete "❓ Como funciona"; o bloco de Instalar (Etapa 59) vira
// colchete com a manchete própria e some INTEIRO quando já instalado;
// a Diretoria vira colchete cuja manchete acompanha o estado de
// #dir-livre ("— desbloqueado ✓"). Listas/resultados e campos de
// formulário ficam FORA dos colchetes, visíveis como sempre. Prova:
// - ESTÁTICO: os colchetes74 com marcadores e manchetes certas
//   (20 na Etapa 74; 23 com a Etapa 76);
//   nenhum nasce aberto; CSS do padrão com reduced-motion; o
//   conteúdo original DENTRO de cada corpo (textos-chave e, onde a
//   casca envolve blocos inteiros, os campos/botões de sempre);
//   nenhum id novo (a contagem de id=" é a mesma de antes da etapa).
// - NAVEGADOR (API simulada): login recolhido que abre; um aberto
//   por vez na mesma tela (Início); trocar de aba recolhe todos;
//   diretoria: manchete muda quando #dir-livre fica visível;
//   instalar: o colchete some em modo standalone simulado.
// ETAPA 76 (28 dez 2026): o Início encurtou e o gráfico subiu —
// Perto da Vaga e Convite em Lote viraram colchetes INTEIROS (a
// manchete é o nome do cartão; explicação + campos dentro,
// idênticos; erro/resultado do Perto FORA do colchete) e os textos
// do herói, da fila e dos módulos ganharam colchetes próprios
// (inicio-busca, inicio-fila, inicio-modulos): 23 colchetes74,
// 19 manchetes "❓ Como funciona". A ordem nova do Início é:
// herói → contadores → gráfico → fila → perto → lote → módulos.
// ETAPA 77 (28 dez 2026): a CORREÇÃO DEFINITIVA do Início moveu
// Instalar e Diretoria para a folha do menu MAIS (sem a casca de
// colchete — S6/S7/N11 na forma nova) e trocou os colchetes de
// texto do Início (inicio-busca/grafico/fila/modulos) por ícones
// de ajuda "?" (ajuda-grafico/busca/fila/modulos, no
// teste-inicio-definitivo): restam 17 colchetes74 e 15 manchetes
// "❓ Como funciona". Perto/Lote seguem colchetes no Início.
// TUDO fictício. Rode: node test/teste-alinhamento-painel.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const ARQ = path.join(aqui, '..', 'painel', 'index.html');
const CAP_DIR = path.join(aqui, '..', '..', 'subida-alinhamento-28dez', 'capturas');
fs.mkdirSync(CAP_DIR, { recursive: true });
const html = fs.readFileSync(ARQ, 'utf8');

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}
const conta = (s, t) => s.split(t).length - 1;
const idx = (t) => html.indexOf(t);

// [id do marcador, manchete esperada, texto-chave DENTRO do corpo]
const COLCHETES = [
  ['login-intro', '❓ Como funciona', 'senha forte'],
  ['inicio-perto', '📍🔎 Perto da vaga', 'A busca completa, logo de início'],
  ['inicio-lote', '📣 Convite em lote — WhatsApp · NOVIDADE DE JANEIRO', 'Monte um lote de candidatos'],
  ['curriculos-intro', '❓ Como funciona', 'triagem automática na chegada'],
  ['imp-intro', '❓ Como funciona', 'série IMP'],
  ['imp-master', '❓ Como funciona', 'até 5.000 por operação'],
  ['quar-intro', '❓ Como funciona', 'excluído definitivamente'],
  ['pend-intro', '❓ Como funciona', 'dado pessoal em excesso'],
  ['so-intro', '❓ Como funciona', 'base de contatos (leads)'],
  ['lote-intro', '❓ Como funciona', '3 critérios juntos'],
  ['admin-intro', '❓ Como funciona', 'A chave do disparo mora no'],
  ['an-exemplos', '❓ Como funciona', 'galeria completa'],
  ['an-galeria', '❓ Como funciona', 'criativos da galeria no padrão'],
  ['pedidos-intro', '❓ Como funciona', 'Cada pedido que você enviou'],
  ['central-intro', '❓ Como funciona', 'Fila da central'],
  ['ev-intro', '❓ Como funciona', 'pacote único organizado'],
  ['ev-links', '❓ Como funciona', 'link exclusivo'],
];

/* ================= ESTÁTICO ================= */
check('S1: os 17 colchetes74 existem (marcadores de abre/fecha, um de cada)', COLCHETES.every(([id]) =>
  conta(html, `<!-- colchete74:${id} -->`) === 1 && conta(html, `<!-- /colchete74:${id} -->`) === 1 &&
  conta(html, `class="x-colchete" data-colchete74="${id}"`) === 1),
  COLCHETES.filter(([id]) => conta(html, `data-colchete74="${id}"`) < 1).map(([id]) => id).join(','));
check('S2-E77: manchetes certas em todos (15x "❓ Como funciona" + perto + lote; instalar/diretoria sem manchete de colchete, no menu Mais)',
  conta(html, '❓ Como funciona <span class="col-seta">▾</span>') === 15 &&
  !html.includes('data-colchete74="instalar"') && !html.includes('data-colchete74="dir"') &&
  html.includes('📍🔎 Perto da vaga <span class="col-seta">▾</span>') &&
  html.includes('📣 Convite em lote — WhatsApp · NOVIDADE DE JANEIRO <span class="col-seta">▾</span>'));
check('S3: nenhum colchete74 nasce aberto e todos os botões nascem com aria-expanded="false"',
  !html.includes('x-colchete aberto') && conta(html, 'class="x-colchete-btn" type="button" aria-expanded="false"') === 17);
check('S17-E77: ordem definitiva do Início — saudação, contadores, GRÁFICO, busca, fila, Empresas, Maga, perto, lote, módulos',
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
check('S18-E76: no Início, Perto/Lote NÃO têm mais h2 solto — a manchete do colchete é o título',
  !html.slice(idx('id="aba-inicio"'), idx('id="aba-lote"')).includes('<h2>📍🔎 Perto da vaga</h2>') &&
  !html.slice(idx('id="aba-inicio"'), idx('id="aba-lote"')).includes('<h2>📣 Convite em lote'));
check('S4: CSS genérico no padrão (borda 2px #E1EAF3, topo 6px, manchete 56px, seta que gira, reduced-motion)',
  html.includes('.x-colchete{ border:2px solid #E1EAF3; border-top:6px solid #2E7CF6') &&
  html.includes('.x-colchete-btn{ width:100%; min-height:56px') &&
  html.includes('.x-colchete.aberto .x-colchete-btn .col-seta{ transform:rotate(180deg)') &&
  html.includes('.x-colchete[hidden]{ display:none; }') &&
  html.slice(idx('/* ETAPA 74 — CSS DOS COLCHETES GERAIS'), idx('/* ETAPA 74 — CSS DOS COLCHETES GERAIS') + 3000).includes('prefers-reduced-motion'));
for (const [id, , chave] of COLCHETES) {
  const ini = idx(`<!-- colchete74:${id} -->`);
  const fim = idx(`<!-- /colchete74:${id} -->`);
  check(`S5-${id}: conteúdo-chave preservado DENTRO do colchete`, ini > -1 && fim > ini && html.slice(ini, fim).includes(chave));
}
check('S6-E77-instalar: #btnInstalarPainel e #cardInstalarPainel idênticos dentro do #mais-instalar, na folha do Mais',
  idx('id="nav-mais-folha"') < idx('id="mais-instalar"') && idx('id="mais-instalar"') < idx('id="nav-mais-lista"') &&
  html.slice(idx('id="mais-instalar"'), idx('id="diretoria-box"')).includes('id="cardInstalarPainel"') &&
  conta(html, 'id="btnInstalarPainel"') === 1 && conta(html, 'id="instalar-painel-box"') === 1);
check('S7-E77-dir: #diretoria-box dentro da folha do Mais, com #dir-travado + #dir-livre + campo/botão da segunda senha e a manchete que acompanha o estado',
  idx('id="nav-mais-folha"') < idx('id="diretoria-box"') && idx('id="diretoria-box"') < idx('id="nav-mais-lista"') &&
  html.slice(idx('id="diretoria-box"'), idx('id="nav-mais-lista"')).includes('id="dir-livre"') &&
  html.slice(idx('id="diretoria-box"'), idx('id="nav-mais-lista"')).includes('id="dir-senha2"') &&
  html.slice(idx('id="diretoria-box"'), idx('id="nav-mais-lista"')).includes('id="btn-diretoria"') &&
  html.includes('<span class="x-dir-manchete">🔒 Nível diretoria</span>'));
check('S8: JS genérico — um por vez na mesma tela, recolhe na troca de aba, abertura programática',
  html.includes('window.recolherColchetes74') && html.includes('window.abrirColchete74') &&
  html.includes("querySelectorAll('button[data-aba]')") && html.includes('grupoDe'));
check('S9: diretoria — MutationObserver sobre #dir-livre/#diretoria-box atualiza a manchete',
  html.includes('new MutationObserver(atualizarMancheteDir)') && html.includes('🔒 Nível diretoria — desbloqueado ✓'));
check('S10-E77: instalar — o JS da Etapa 59 esconde o #mais-instalar inteiro em standalone/appinstalled',
  conta(html, 'casca77.hidden = true') === 2 && html.includes("getElementById('mais-instalar')"));
check('S11: listas/resultados e campos ficam FORA dos colchetes (fila, cv-lista, imp-arquivos, ev-vagas, lote-trava)',
  idx('id="fila-lista"') > idx('id="ajuda-grafico"') &&
  !html.slice(idx('<!-- colchete74:imp-master -->'), idx('<!-- /colchete74:imp-master -->')).includes('id="imp-arquivos"') &&
  !html.slice(idx('<!-- colchete74:ev-intro -->'), idx('<!-- /colchete74:ev-intro -->')).includes('id="ev-vagas"') &&
  idx('id="lote-trava-aviso"') > idx('<!-- /colchete74:lote-intro -->') &&
  idx('id="admin-lote-estado"') > idx('<!-- /colchete74:admin-intro -->'));
check('S12: abas sem mudança de colchete — Alertas (.alerta-fixo), Pastas e Diálogo sem nenhum colchete74',
  !html.slice(idx('id="aba-alertas"'), idx('id="aba-quarentena"')).includes('colchete74') &&
  !html.slice(idx('id="aba-pastas"'), idx('id="aba-admin"')).includes('colchete74'));

/* ---- Adição do Augusto: BOTÃO VOLTAR EM TODAS AS ABAS ---- */
const ABAS_VOLTAR = ['consulta', 'curriculos', 'importados', 'alertas', 'quarentena', 'pendentes', 'soparticiparam', 'pastas', 'dialogo', 'admin', 'anunciar', 'meuspedidos', 'central', 'empresas', 'lote'];
check('S13: 15 pílulas de voltar (uma por aba, rótulo único da Etapa 55, sem id novo)',
  conta(html, '<button type="button" class="btn-voltar-aba" data-voltar74>⬆ Voltar ao painel principal</button>') === 15);
check('S14: em cada aba, o voltar é o PRIMEIRO elemento (topo da aba)', ABAS_VOLTAR.every((a) =>
  html.includes(`<div id="aba-${a}" class="escondido">\n      <button type="button" class="btn-voltar-aba" data-voltar74>`)),
  ABAS_VOLTAR.filter((a) => !html.includes(`<div id="aba-${a}" class="escondido">\n      <button type="button" class="btn-voltar-aba" data-voltar74>`)).join(','));
check('S15: a aba Início (o destino) NÃO tem pílula de voltar — nada duplicado',
  !html.slice(idx('id="aba-inicio"'), idx('id="aba-lote"')).includes('btn-voltar-aba'));
check('S16: pílula no padrão da Etapa 55 (cheia #174B83, 999px, pulso 5 ciclos, reduced-motion) e fiação pelo mecanismo de aba existente',
  html.includes('.btn-voltar-aba{ display:inline-flex') && html.includes('background:#174B83') &&
  html.includes('border-radius:999px') && html.includes('animation:voltarPulso74 1.6s ease-in-out 5') &&
  html.includes("querySelectorAll('[data-voltar74]')") && html.includes("querySelector('button[data-aba=\"inicio\"]')"));

/* ================= NAVEGADOR (API simulada) ================= */
function scriptMock() {
  window.__apiLog = [];
  window.fetch = async (url, opts) => {
    let body = {};
    try { body = JSON.parse((opts && opts.body) || '{}'); } catch (e) {}
    const a = body.action || '';
    window.__apiLog.push(a);
    const R = (obj) => ({ ok: true, status: 200, json: async () => obj, text: async () => JSON.stringify(obj) });
    if (a === 'login') return R({ ok: true, token: 'tok-teste', ident: { nome: 'Diretora Teste', nomeFantasia: 'Empresa Teste', cnpj: '11222333000181' }, label: 'Diretoria' });
    if (a === 'me') return R({ ok: true, ident: { nome: 'Diretora Teste', nomeFantasia: 'Empresa Teste', cnpj: '11222333000181' }, label: 'Diretoria', role: 'admin', temSenhaDiretoria: true, diretoriaDesbloqueada: false, canImportCurriculos: false });
    if (a === 'listParticipants') return R({ ok: true, completos: [], outros: [], soParticiparam: [], soParticiparamTotal: 0 });
    if (a === 'resumoInicio') return R({ ok: true, contadores: { novos: 0, emAnalise: 0, entrevistas: 0, pendencias: 0 }, serieSemana: { dias: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex'], recebidos: [0, 0, 0, 0, 0], avancaram: [0, 0, 0, 0, 0], semana: '28/12 a 01/01' }, filaTotal: 0, fila: [] });
    return R({ ok: true });
  };
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
async function novaPagina(extraDoc) {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844 });
  if (extraDoc) await page.evaluateOnNewDocument(extraDoc);
  await page.evaluateOnNewDocument(scriptMock);
  await page.goto('file://' + ARQ, { waitUntil: 'load' });
  await esperar(400);
  return page;
}
const estado = (id) => {
  const c = document.querySelector(`[data-colchete74="${id}"]`);
  if (!c) return null;
  return { aberto: c.classList.contains('aberto'), corpoVisivel: c.querySelector('.x-colchete-corpo').offsetParent !== null, manchete: c.querySelector('.x-colchete-btn').textContent.trim() };
};
try {
  { // login + início + diretoria + troca de aba
    const page = await novaPagina();
    let e = await page.evaluate(estado, 'login-intro');
    check('N1: login — colchete74 nasce recolhido, só a manchete "❓ Como funciona"', e && !e.aberto && !e.corpoVisivel && e.manchete.includes('Como funciona'), JSON.stringify(e));
    await page.evaluate(() => { document.querySelector('[data-colchete74="login-intro"] .x-colchete-btn').click(); });
    await esperar(200);
    e = await page.evaluate(estado, 'login-intro');
    check('N2: login — abrir o colchete mostra o parágrafo explicativo de sempre', e.aberto && e.corpoVisivel, JSON.stringify(e));
    await page.type('#usuario', 'aline');
    await page.type('#senha', '000000');
    await page.click('#btn-entrar');
    await esperar(1300);
    const ini = await page.evaluate(() => ['inicio-perto', 'inicio-lote'].map((id) => {
      const c = document.querySelector(`[data-colchete74="${id}"]`);
      return c ? c.classList.contains('aberto') : null;
    }));
    check('N3-E77: no Início, os 2 colchetes74 restantes (Perto/Lote) nascem recolhidos', ini.every((x) => x === false), JSON.stringify(ini));
    await page.evaluate(() => { document.querySelector('[data-colchete74="inicio-perto"] .x-colchete-btn').click(); });
    await esperar(200);
    await page.evaluate(() => { document.querySelector('[data-colchete74="inicio-lote"] .x-colchete-btn').click(); });
    await esperar(200);
    const umPorVez = await page.evaluate(() => ({
      perto: document.querySelector('[data-colchete74="inicio-perto"]').classList.contains('aberto'),
      lote: document.querySelector('[data-colchete74="inicio-lote"]').classList.contains('aberto'),
      ajudaGraficoFechada: document.getElementById('ajuda-grafico').classList.contains('escondido'),
    }));
    check('N4-E77: um aberto por vez na mesma tela — abrir o do Lote recolhe o Perto da Vaga; a ajuda do gráfico é painel próprio e nasce fechada', umPorVez.perto === false && umPorVez.lote === true && umPorVez.ajudaGraficoFechada, JSON.stringify(umPorVez));
    const pertoDentro = await page.evaluate(() => {
      const c = document.querySelector('[data-colchete74="inicio-perto"]');
      return {
        cargoDentro: c.contains(document.getElementById('perto-cargo')),
        cepDentro: c.contains(document.getElementById('perto-cep')),
        botaoDentro: c.contains(document.getElementById('btn-perto-buscar')),
        resultadoFora: !c.contains(document.getElementById('perto-resultado')),
        erroFora: !c.contains(document.getElementById('perto-erro')),
      };
    });
    check('N5-E76: campos e botão do Perto da Vaga DENTRO do colchete; erro/resultado FORA (padrão da Etapa 73)',
      pertoDentro.cargoDentro && pertoDentro.cepDentro && pertoDentro.botaoDentro && pertoDentro.resultadoFora && pertoDentro.erroFora, JSON.stringify(pertoDentro));
    const loteDentro = await page.evaluate(() => {
      const c = document.querySelector('[data-colchete74="inicio-lote"]');
      return c.contains(document.getElementById('inicio-lote-ir'));
    });
    check('N5b-E76: o botão "Montar um lote" mora DENTRO do colchete do Convite em Lote', loteDentro === true);
    await page.screenshot({ path: path.join(CAP_DIR, 'teste-alinhamento-inicio-390.png'), fullPage: true });
    // diretoria: manchete acompanha #dir-livre
    const dirAntes = await page.evaluate(() => document.querySelector('.x-dir-manchete').textContent.trim());
    check('N6: diretoria travada — manchete "🔒 Nível diretoria"', dirAntes === '🔒 Nível diretoria', dirAntes);
    await page.evaluate(() => {
      document.getElementById('dir-travado').classList.add('escondido');
      document.getElementById('dir-livre').classList.remove('escondido');
    });
    await esperar(300);
    const dirDepois = await page.evaluate(() => document.querySelector('.x-dir-manchete').textContent.trim());
    check('N7: diretoria desbloqueada (#dir-livre visível) — manchete ganha "— desbloqueado ✓"', dirDepois === '🔒 Nível diretoria — desbloqueado ✓', dirDepois);
    // trocar de aba recolhe todos os colchetes74
    await page.evaluate(() => { document.querySelector('button[data-aba="curriculos"]').click(); });
    await esperar(400);
    const abertos = await page.evaluate(() => [...document.querySelectorAll('[data-colchete74].aberto')].length);
    check('N8: trocar de aba recolhe TODOS os colchetes74', abertos === 0, `abertos=${abertos}`);
    const cv = await page.evaluate(estado, 'curriculos-intro');
    check('N9: na aba Currículos, o colchete74 da intro está presente e recolhido', cv && !cv.aberto && cv.manchete.includes('Como funciona'), JSON.stringify(cv));
    const semX = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    check('N10: sem rolagem horizontal a 390px', semX);
    // BOTÃO VOLTAR: destino Início em cada aba + campo preservado
    for (const aba of ['consulta', 'curriculos', 'empresas', 'lote']) {
      await page.evaluate((a) => { document.querySelector(`button[data-aba="${a}"]`).click(); }, aba);
      await esperar(400);
      const antes = await page.evaluate((a) => {
        const sec = document.getElementById('aba-' + a);
        const b = sec.querySelector('[data-voltar74]');
        return { abaVisivel: !sec.classList.contains('escondido'), btnVisivel: !!b && b.offsetParent !== null, rotulo: b ? b.textContent.trim() : '' };
      }, aba);
      await page.evaluate((a) => { document.getElementById('aba-' + a).querySelector('[data-voltar74]').click(); }, aba);
      await esperar(400);
      const depois = await page.evaluate((a) => ({
        inicioVisivel: !document.getElementById('aba-inicio').classList.contains('escondido'),
        abaEscondida: document.getElementById('aba-' + a).classList.contains('escondido'),
      }), aba);
      check(`N11-${aba}: voltar visível no topo da aba e leva ao Início`, antes.abaVisivel && antes.btnVisivel && antes.rotulo.includes('Voltar ao painel principal') && depois.inicioVisivel && depois.abaEscondida, JSON.stringify({ antes, depois }));
    }
    // Campo preenchido NÃO se apaga ao voltar e retornar (sem reload)
    await page.evaluate(() => { document.querySelector('button[data-aba="consulta"]').click(); });
    await esperar(400);
    await page.evaluate(() => { window.abrirColcheteConsulta('candidato'); });
    await page.type('#busca-nome', 'Maria Preservada');
    await page.evaluate(() => { document.querySelector('#aba-consulta [data-voltar74]').click(); });
    await esperar(400);
    await page.evaluate(() => { document.querySelector('button[data-aba="consulta"]').click(); });
    await esperar(400);
    await page.evaluate(() => { window.abrirColcheteConsulta('candidato'); });
    await esperar(200);
    const campo = await page.evaluate(() => document.getElementById('busca-nome').value);
    check('N12: voltar e retornar NÃO apaga o campo preenchido na Consultar', campo === 'Maria Preservada', campo);
    await page.close();
  }
  { // desktop 1280: o botão voltar também está lá (exigência separada da navegação mobile)
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 900 });
    await page.evaluateOnNewDocument(scriptMock);
    await page.goto('file://' + ARQ, { waitUntil: 'load' });
    await esperar(400);
    await page.type('#usuario', 'aline');
    await page.type('#senha', '000000');
    await page.click('#btn-entrar');
    await esperar(1300);
    await page.evaluate(() => { document.querySelector('button[data-aba="empresas"]').click(); });
    await esperar(400);
    const r = await page.evaluate(() => {
      const b = document.querySelector('#aba-empresas [data-voltar74]');
      const rect = b.getBoundingClientRect();
      return { visivel: rect.width > 0 && rect.height > 0 };
    });
    await page.evaluate(() => { document.querySelector('#aba-empresas [data-voltar74]').click(); });
    await esperar(400);
    const ini = await page.evaluate(() => !document.getElementById('aba-inicio').classList.contains('escondido'));
    check('N13: no DESKTOP (1280px) o voltar aparece na aba e leva ao Início', r.visivel && ini, JSON.stringify(r));
    await page.close();
  }
  { // standalone simulado: o bloco de instalar some inteiro (menu Mais)
    const page = await novaPagina(() => {
      const orig = window.matchMedia.bind(window);
      window.matchMedia = (q) => (String(q).includes('display-mode: standalone)'))
        ? { matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }
        : orig(q);
    });
    const r = await page.evaluate(() => {
      const c = document.getElementById('mais-instalar');
      const box = document.getElementById('instalar-painel-box');
      return { cascaHidden: c.hidden === true, cascaInvisivel: c.getBoundingClientRect().height === 0, boxHidden: box.hidden === true };
    });
    check('N11-E77: em modo standalone (já instalado) o bloco de instalar some inteiro dentro do menu Mais', r.cascaHidden && r.cascaInvisivel && r.boxHidden, JSON.stringify(r));
    await page.close();
  }
} finally {
  await browser.close();
}
console.log(`\n${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
