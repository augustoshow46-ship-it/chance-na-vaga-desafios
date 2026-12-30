// Teste da TELA INICIAL V3 — CORREÇÃO V3 (Etapa 51, 25 dez 2026).
// Autorização do Augusto às 21:37 ("Siga isso aqui e vamos fazer" +
// "Olha tudo com muita atenção"), sobre a auditoria dele/GPT: o
// painel de 8 cartões da Etapa 50 ficou ACIMA da estrutura antiga,
// que continuou embaixo com conteúdo e botões DUPLICADOS. A correção
// trava neste teste:
//   1. O painel SUBSTITUI a estrutura antiga: faixa de atalhos
//      (nav.jornada), faixa de envio duplicada (.faixa-curriculo),
//      transição, título "Tudo o mais, organizado" e o BOTÃO
//      FLUTUANTE (#btnStickyStart) FORA da página.
//   2. Tudo redistribuído pros cartões certos: hero + área
//      (foldArea) + configuração inteira do Desafio (#cardInicio) +
//      temas (foldTemas) DENTRO do cartão Desafio; miolo do simulador
//      (#btnSimOpen) DENTRO do cartão Simular (acesso direto);
//      Profissões do futuro (foldFuturo) DENTRO de Profissões e
//      salários; explicação completa (foldComoFunciona) DENTRO de
//      Como funciona; vitrine e Radar seguem nos seus cartões.
//   3. Acordeão de sempre: um aberto por vez, recolher volta ao
//      painel, abrir/fechar NÃO apaga dados nem andamento.
//   4. Duração do Desafio conforme o nº de perguntas (7 ≈ 1 min e
//      meio · 10 ≈ 2 minutos · 15 ≈ 3 minutos — nunca 15 minutos).
//   5. Vagas: plataforma × externas separadas + busca (cargo,
//      cidade, modalidade) que filtra o Radar de verdade. Radar:
//      filtro próprio, 2 destaques + listagem recolhível, detalhes
//      UM por vez, 9 links oficiais intactos.
//   6. Profissões: busca de profissão filtrando a vitrine. Maga:
//      atalhos funcionais + perguntas frequentes (sem chat — fase
//      futura; sem "eu sou a Maga").
//   7. Responsivo: sem rolagem horizontal em 320/360/375/390/430/
//      768/1280/1920; toques ≥44px; desktop com 4 colunas.
//   8. ?vaga= repassado; zero erros de JS.
// CORREÇÃO V4 (Etapa 52, 25 dez 2026 — auditoria dele/GPT das 22:28):
// com qualquer janela aberta, os informes gerais continuavam
// aparecendo embaixo. Agora: a faixa do Alerta SAIU; #alertaBox,
// "Sobre este conteúdo" e #cardOutrosCaminhos moram dentro de
// #v4Ajuda, atrás do acesso discreto "Ajuda e segurança"; com
// qualquer uma das 8 janelas aberta, #v4Gerais some inteiro — a
// janela mostra SÓ o conteúdo dela (teste A9/A10, janela por janela).
// Rode: node test/teste-nova-tela-inicial.mjs
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const arq = path.join(aqui, '..', 'desafios', 'profissoes.html');
const html = fs.readFileSync(arq, 'utf8');

let pass = 0, fail = 0;
function ok(cond, label, extra = '') {
  if (cond) { pass++; console.log('PASS', label); }
  else { fail++; console.log('FAIL', label, extra); }
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const contar = (h, t) => h.split(t).length - 1;
const idx = (t) => html.indexOf(t);

/* ---------- Estático ---------- */
ok(html.includes('<style id="nova-tela-inicial-css">'), 'V1 camada de estilo da Etapa 49 presente');
ok(html.includes('<style id="tela-inicial-v2-css">'), 'V2 camada de estilo da V2 presente');
ok(html.includes('<style id="tela-inicial-v3-css">'), 'V3a camada de estilo da V3 presente');
ok(html.includes('<script id="nova-tela-inicial-js">'), 'V3b script da tela inicial presente');
ok(html.includes('<script id="tela-inicial-v3-js">'), 'V3c script da V3 presente');
ok(html.includes('CHANCE <span>NA VAGA</span>') && html.includes('Sua próxima oportunidade começa aqui!'), 'V4 topo com a identidade e a frase');
ok(html.includes('<a class="ni-btn-envio" href="/participante/?ir=enviar&v=1.0"><span class="v2-envio-l1">🟩 ENVIE SEU CURRÍCULO — 100% GRATUITO</span><span class="v2-envio-l2">👆 Clique aqui para enviar</span></a>'), 'V5 botão de envio com o texto da prévia V2 pro destino do Passo 1 (href com &v=1.0: quebra de cache da correção do caminho, 29 dez 2026)');
ok(html.includes('@keyframes v2Pulsar') && html.includes('animation:v2Pulsar 1.6s ease-in-out 5'), 'V6 pulsação suave temporária (5 ciclos) definida');
ok(/prefers-reduced-motion: reduce\)\{\s*\.ni-btn-envio\{ animation:none; \}/.test(html), 'V7 pulsação desligada com reduced-motion');
ok(html.includes('não depende do Desafio'), 'V8 nota de que o envio NÃO depende do Desafio');
ok(html.includes('#102D50') && html.includes('#174B83') && html.includes('#16803D') && html.includes('#F5F7FA') && html.includes('#CCD8E4'), 'V9 padrão visual da V3 (marinho, azul, verde, fundo, bordas)');

const CARTOES = ['candidaturas', 'vagas', 'desafio', 'simular', 'profissoes', 'radar', 'maga', 'como-funciona'];
ok(contar(html, '<button type="button" class="v2-cartao') === 8, 'V10 painel com 8 cartões', String(contar(html, '<button type="button" class="v2-cartao')));
for (const c of CARTOES) {
  ok(html.includes(`data-v2-cartao="${c}"`), `V11 cartão presente: ${c}`);
  ok(html.includes(`<div class="v2-conteudo" id="v2-c-${c}" hidden>`), `V12 conteúdo presente e fechado: ${c}`);
}
ok(contar(html, 'data-v2-recolher>') === 16, 'V13 dezesseis botões de voltar ao painel (topo + fim de cada janela — Etapa 55)');
for (const rotulo of ['<strong class="v2-destaque-acompanhar">Acompanhar</strong> minhas candidaturas', 'Vagas de emprego', 'Desafio das Profissões', 'Simular entrevista', 'Profissões e salários', 'Radar de Oportunidades', 'Pergunte para a Maga', 'Como funciona']) {
  ok(html.includes(`<span class="v2-rotulo">${rotulo}</span>`), `V14 rótulo do cartão: ${rotulo}`);
}
ok(html.includes('<button type="button" class="v2-cartao v2-petroleo" id="niBtnMaga" data-v2-cartao="maga"'), 'V15 o cartão da Maga conserva o id niBtnMaga');

/* --- a correção V3 em si --- */
ok(!html.includes('<nav class="jornada"'), 'C1 a faixa de atalhos repetida (nav.jornada) SAIU');
ok(!html.includes('<a class="faixa-curriculo"'), 'C2 a faixa de envio duplicada SAIU');
ok(!html.includes('id="btnStickyStart"'), 'C3 o botão flutuante "Começar o desafio" SUMIU de vez');
ok(!html.includes('id="passoAlerta"'), 'C4 o atalho passoAlerta saiu junto com a faixa');
ok(!html.includes('<h3 class="secao-organizada">'), 'C5 o título "Tudo o mais, organizado" saiu');
ok(!html.includes('class="od-transicao"'), 'C6 a transição duplicada saiu');
ok(!html.includes('id="btnFoldSim"') && !html.includes('id="foldSim"'), 'C7 a casca do colchete do simulador saiu (o miolo mora no cartão)');
ok(idx('id="v2Painel"') > -1 && idx('id="v2Painel"') < idx('id="v2Expansao"')
  && idx('id="v2Expansao"') < idx('id="v4Gerais"')
  && idx('id="v4Gerais"') < idx('id="v4Ajuda"')
  && idx('id="v4Ajuda"') < idx('id="alertaBox"'),
  'C8 ordem do topo: painel → expansão → Ajuda e segurança (com o Alerta dentro dela)');
ok(idx('id="v2-c-desafio"') < idx('class="hero"') && idx('class="hero"') < idx('id="v2-c-simular"'), 'C9 o hero mora DENTRO do cartão Desafio');
ok(idx('id="v2-c-desafio"') < idx('id="foldArea"') && idx('id="foldArea"') < idx('id="cardInicio"') && idx('id="cardInicio"') < idx('id="foldTemas"') && idx('id="foldTemas"') < idx('id="v2-c-simular"'),
  'C10 ordem dentro do Desafio: área → configuração (nível/quantidade/Começar) → temas');
ok(idx('id="v2-c-simular"') < idx('id="btnSimOpen"') && idx('id="btnSimOpen"') < idx('id="v2-c-profissoes"'), 'C11 o botão do simulador mora DENTRO do cartão Simular (acesso direto)');
ok(idx('id="v2-c-profissoes"') < idx('id="foldFuturo"') && idx('id="foldFuturo"') < idx('id="v2-c-radar"'), 'C12 Profissões do futuro mora DENTRO de Profissões e salários');
ok(idx('id="v2-c-como-funciona"') < idx('id="foldComoFunciona"'), 'C13 a explicação completa mora DENTRO de Como funciona');
ok(idx('id="v2-c-radar"') < idx('id="oportunidadesHoje"') && idx('id="oportunidadesHoje"') < idx('id="v2-c-maga"'), 'C14 a seção de oportunidades inteira mora dentro do Radar');
ok(idx('id="v2-c-profissoes"') < idx('id="btnVitrine"') && idx('id="btnVitrine"') < idx('id="v2-c-radar"'), 'C15 o botão da vitrine mora dentro de Profissões e salários');
ok(idx('id="v2-c-maga"') < idx('id="niPainelMaga"') && idx('id="niPainelMaga"') < idx('id="v2-c-como-funciona"'), 'C16 o painel da Maga mora dentro do conteúdo do cartão da Maga');
ok(html.includes('id="v3Duracao"') && html.includes('≈ 1 min e meio') && !html.includes('Leva menos de 1 minuto'), 'C17 duração do Desafio corrigida e dinâmica (nada de "menos de 1 minuto")');
ok(html.includes('id="v3BuscaVagas"') && html.includes('id="v3VagaCargo"') && html.includes('id="v3VagaCidade"') && html.includes('id="v3VagaModalidade"'), 'C18 busca de vagas (cargo/cidade/modalidade) presente no cartão Vagas');
ok(html.includes('Na plataforma — Chance na Vaga') && html.includes('Oportunidades externas — Radar de Oportunidades'), 'C19 Vagas separa "na plataforma" × "externas do Radar"');
ok(html.includes('id="v3RadarFiltro"') && html.includes('id="v3RadarLimpar"') && html.includes('id="v3RadarMais"'), 'C20 Radar com filtro próprio e listagem recolhível identificada');
ok(html.includes('id="v3BuscaProf"'), 'C21 vitrine com busca de profissão');
ok(html.includes('id="v3BtnFaqMaga"') && html.includes('id="v3FaqMaga"'), 'C22 Maga com perguntas frequentes');
ok(contar(html, 'data-v3-ir=') >= 3, 'C23 atalhos da Maga pros outros cartões', String(contar(html, 'data-v3-ir=')));

/* --- a correção V4 em si (Etapa 52) --- */
ok(html.includes('<style id="tela-inicial-v4-css">'), 'A1 camada de estilo da V4 presente');
ok(html.includes('<script id="tela-inicial-v4-js">'), 'A2 script da V4 presente');
ok(!html.includes('class="ni-btn-alerta"'), 'A3 a faixa vermelha do Alerta SAIU da exibição automática');
ok(html.includes('id="v4BtnAjuda"') && html.includes('Ajuda e segurança'), 'A4 acesso discreto "Ajuda e segurança" presente');
ok(idx('id="v4Ajuda"') < idx('id="alertaBox"') && idx('id="alertaBox"') < idx('id="btnFoldSobre"') && idx('id="btnFoldSobre"') < idx('id="cardOutrosCaminhos"'),
  'A5 Alerta, Sobre e Outros caminhos moram DENTRO da Ajuda (nessa ordem)');
ok(html.includes('id="v4Ajuda" hidden'), 'A6 a área da Ajuda nasce fechada');
ok(contar(html, 'id="alertaBox"') === 1 && contar(html, 'id="cardOutrosCaminhos"') === 1 && contar(html, 'id="foldSobre"') === 1,
  'A7 nenhum bloco geral foi duplicado nem perdido');

// Etapa 57 (26 dez 2026, Radar diário): o Radar passou de 8 para 11
// vagas (entraram Jandira, Taboão da Serra e Guarulhos; CATE e Guarda
// desceram dos destaques para a lista, sem sair). Contagens e links
// novos enumerados abaixo.
ok(contar(html, 'class="od-btn-detalhes"') === 11, 'R1 onze botões "Ver detalhes" (um por vaga)', String(contar(html, 'class="od-btn-detalhes"')));
for (const det of ['od-det-cate', 'od-det-guarda', 'od-det-suzano', 'od-det-coren', 'od-det-osasco', 'od-det-polpenal', 'od-det-defam', 'od-det-defpb', 'od-det-jandira', 'od-det-taboao', 'od-det-guarulhos']) {
  ok(html.includes(`<div class="od-detalhe" id="${det}" hidden>`), `R2 detalhe expansível presente e fechado: ${det}`);
}
ok(contar(html, 'class="od-chips"') === 11, 'R3 onze listas de chips (resumo de cada vaga)');
for (const [href, vezes] of [
  ['https://www.vunesp.com.br/PJAN2601', 1],
  ['https://www.avancasp.org.br', 1],
  ['https://www.ibamsp-concursos.org.br/informacoes/219/', 1],
  ['https://www.prefeitura.sp.gov.br/w/cate-oferece-mais-de-1.000-vagas-de-emprego-na-capital-durante-a-semana-do-natal', 1],
  ['https://www.vunesp.com.br/PCAM2602', 1],
  ['https://suzanomaisemprego.com.br', 1],
  ['https://quadrix.org.br/informacoes/3075/', 1],
  ['https://www.vunesp.com.br/PMOS2605', 1],
  ['https://www.cebraspe.org.br/concursos/SEAP_PE_26', 1],
  ['https://www.concursosfcc.com.br', 2],
]) {
  ok(contar(html, href) === vezes, `R4 link oficial intacto (${vezes}x): ${href}`, String(contar(html, href)));
}
ok(html.includes('od-vaga-chance') && html.includes('Pesquise vagas grátis no Chance na Vaga'), 'R5 cartão do Chance na Vaga segue na seção');
ok(html.includes('VEJA AS OUTRAS OPORTUNIDADES POR TODO O BRASIL'), 'R6 botão "veja as outras oportunidades" mantido');
ok(html.includes('Estas vagas NÃO são do Chance na Vaga'), 'R7 aviso de que as vagas não são do Chance na Vaga mantido');
for (const media of ['R$ 7.061/mês', 'R$ 2.342/mês', 'R$ 2.528 a R$ 4.461/mês']) {
  ok(html.includes(`<span class="v2-valor">${media}</span>`), `R8 média já publicada no resumo de Profissões: ${media}`);
}
const painelMaga = html.slice(idx('id="niPainelMaga"'), idx('id="niPainelMaga"') + 1200);
ok(painelMaga.includes('está <strong>chegando</strong>'), 'R9 painel da Maga é honesto: o atendimento está chegando (nada prometido)');
ok(!/eu sou a maga/i.test(painelMaga), 'R10 painel sem "eu sou a Maga" (regra da casa)');
ok(html.includes('@media (min-width:1024px)') && html.includes('repeat(4, minmax(0,1fr))'), 'R11 desktop: grade de 4 colunas em telas ≥1024px');

/* ---------- Navegador ---------- */
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
async function novaPagina(largura = 390, query = '') {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => { if (!String(e).includes('Failed to fetch')) errors.push(String(e)); });
  await page.evaluateOnNewDocument(() => {
    window.fetch = async () => ({ ok: true, status: 200, json: async () => ({ ok: true }), text: async () => '{}' });
  });
  await page.setViewport({ width: largura, height: 844 });
  await page.goto('file://' + arq + query, { waitUntil: 'load' });
  await esperar(600);
  return { page, errors };
}
const visiveis = (page) => page.evaluate(() =>
  [...document.querySelectorAll('.v2-conteudo')].filter((d) => !d.hidden).map((d) => d.id));

{ // 390px: acordeão + Desafio completo dentro do cartão
  const { page, errors } = await novaPagina(390);
  const base = await page.evaluate(() => ({
    semRolagem: document.documentElement.scrollWidth <= 390,
    expansaoFechada: document.getElementById('v2Expansao').hidden,
    conteudosFechados: [...document.querySelectorAll('.v2-conteudo')].every((d) => d.hidden),
    colunas: getComputedStyle(document.getElementById('v2Painel')).gridTemplateColumns.split(' ').length,
    semFlutuante: !document.getElementById('btnStickyStart'),
    semJornada: !document.querySelector('nav.jornada'),
    cartaoContemDesafio: document.getElementById('v2-c-desafio').contains(document.getElementById('cardInicio')),
    alturaCartao: document.querySelector('[data-v2-cartao="desafio"]').offsetHeight,
  }));
  ok(base.semRolagem, 'N1 390px: sem rolagem lateral');
  ok(base.semFlutuante && base.semJornada, 'N2 sem botão flutuante e sem faixa de atalhos no DOM');
  ok(base.expansaoFechada && base.conteudosFechados, 'N3 acordeão começa todo fechado (cofre fechado)');
  ok(base.colunas === 2, 'N4 390px: grade de 2 colunas', String(base.colunas));
  ok(base.cartaoContemDesafio, 'N5 a configuração do Desafio mora dentro do cartão Desafio');
  ok(base.alturaCartao >= 44, 'N6 toque confortável: cartão com ≥44px de altura', String(base.alturaCartao));
  const rotulosOk390 = await page.evaluate(() =>
    [...document.querySelectorAll('.v2-rotulo')].every((r) => r.scrollWidth <= r.clientWidth + 1));
  ok(rotulosOk390, 'N7 390px: nenhum rótulo de cartão estoura a largura');

  await page.click('[data-v2-cartao="candidaturas"]');
  await esperar(200);
  ok(JSON.stringify(await visiveis(page)) === '["v2-c-candidaturas"]', 'N8 abrir Minhas candidaturas mostra só ela');
  await page.click('[data-v2-cartao="radar"]');
  await esperar(200);
  ok(JSON.stringify(await visiveis(page)) === '["v2-c-radar"]', 'N9 trocar de cartão FECHA o anterior sozinho');

  // detalhe do Radar + preservação ao trocar de cartão
  await page.click('#v2-c-radar .od-vaga .od-btn-detalhes');
  await esperar(200);
  const det1 = await page.evaluate(() => {
    const btn = document.querySelector('#v2-c-radar .od-vaga .od-btn-detalhes');
    const det = document.getElementById(btn.getAttribute('data-od-alvo'));
    return { visivel: !det.hidden, temBotaoOficial: !!det.querySelector('a.od-btn') };
  });
  ok(det1.visivel && det1.temBotaoOficial, 'N10 "Ver detalhes" expande o anúncio completo com o botão oficial');
  // detalhes UM por vez: abrir o 2º fecha o 1º
  await page.evaluate(() => { document.querySelectorAll('#v2-c-radar .od-btn-detalhes')[1].click(); });
  await esperar(200);
  const exclus = await page.evaluate(() =>
    [...document.querySelectorAll('#v2-c-radar .od-detalhe')].filter((d) => !d.hidden).length);
  ok(exclus === 1, 'N11 detalhes das vagas abrem UM por vez (nunca todas as descrições)', String(exclus));
  await page.click('[data-v2-cartao="vagas"]');
  await esperar(200);
  await page.click('[data-v2-cartao="radar"]');
  await esperar(200);
  const det2 = await page.evaluate(() =>
    [...document.querySelectorAll('#v2-c-radar .od-detalhe')].filter((d) => !d.hidden).length);
  ok(det2 === 1, 'N12 trocar de cartão e voltar NÃO fecha o detalhe já expandido');

  // filtro do Radar
  await page.evaluate(() => {
    const inp = document.getElementById('v3RadarFiltro');
    inp.value = 'enfermagem';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await esperar(250);
  const filtro1 = await page.evaluate(() => {
    const arts = [...document.querySelectorAll('#oportunidadesHoje article.od-vaga')];
    const vis = arts.filter((a) => a.style.display !== 'none');
    return {
      visTexto: vis.map((a) => a.textContent.slice(0, 30)),
      msgEscondida: document.getElementById('v3RadarMsg').hidden,
      maisAberto: document.getElementById('v3RadarMais').open,
    };
  });
  ok(filtro1.visTexto.length >= 1 && filtro1.visTexto.some((t) => /COREN|ENFERMAGEM/i.test(t)) && filtro1.msgEscondida && filtro1.maisAberto,
    'N13 filtro do Radar acha a vaga de enfermagem (e abre a listagem recolhível)', JSON.stringify(filtro1));
  await page.evaluate(() => {
    const inp = document.getElementById('v3RadarFiltro');
    inp.value = 'zzzz-nada';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await esperar(250);
  const filtro2 = await page.evaluate(() => !document.getElementById('v3RadarMsg').hidden);
  ok(filtro2, 'N14 filtro sem resultado mostra o aviso calmo');
  await page.click('#v3RadarLimpar');
  await esperar(250);
  const filtro3 = await page.evaluate(() => ({
    todosVisiveis: [...document.querySelectorAll('#oportunidadesHoje article.od-vaga')].every((a) => a.style.display !== 'none'),
    maisFechado: !document.getElementById('v3RadarMais').open,
  }));
  ok(filtro3.todosVisiveis && filtro3.maisFechado, 'N15 "Limpar filtro" restaura o Radar (2 destaques + listagem recolhida)');

  await page.click('[data-v2-cartao="radar"]');
  await esperar(200);
  ok((await visiveis(page)).length === 0, 'N16 tocar no cartão aberto RECOLHE tudo');
  await page.click('[data-v2-cartao="candidaturas"]');
  await esperar(200);
  await page.evaluate(() => window.scrollTo(0, 1500));
  await page.click('#v2-c-candidaturas [data-v2-recolher]');
  await esperar(900);
  const recolheu = await page.evaluate(() => {
    const r = document.getElementById('v2Painel').getBoundingClientRect();
    return {
      fechado: document.getElementById('v2Expansao').hidden,
      topoPainel: Math.round(r.top),
      fundoPainel: Math.round(r.bottom),
      janela: window.innerHeight,
    };
  });
  // Na V4 a página recolhida ficou ainda mais curta (os informes
  // gerais saíram da exibição): ela quase cabe numa tela só, a
  // rolagem máxima é ~0 e o painel aparece INTEIRO na tela, no seu
  // lugar natural logo abaixo do topo/envio (topo ≈ 391). O que
  // importa: fechou tudo e o painel está todo visível, sem precisar
  // rolar mais nada.
  ok(recolheu.fechado && recolheu.topoPainel >= 0 && recolheu.fundoPainel <= recolheu.janela + 4,
    'N17 "Recolher e voltar ao painel" fecha tudo e o painel aparece INTEIRO na tela', JSON.stringify(recolheu));

  /* ----- Desafio DENTRO do cartão ----- */
  await page.click('[data-v2-cartao="desafio"]');
  await esperar(250);
  const desIni = await page.evaluate(() => ({
    heroVisivel: document.querySelector('#v2-c-desafio .hero').getBoundingClientRect().height > 0,
    configVisivel: document.getElementById('cardInicio').getBoundingClientRect().height > 0,
    duracao: document.getElementById('v3Duracao').textContent.replace(/\s+/g, ' ').trim(),
  }));
  ok(desIni.heroVisivel && desIni.configVisivel, 'N18 cartão Desafio aberto mostra o hero e a configuração inteira dentro dele');
  ok(desIni.duracao.includes('≈ 1 min e meio'), 'N19 duração inicial bate com 7 perguntas (≈ 1 min e meio)', desIni.duracao);
  await page.evaluate(() => {
    document.querySelector('#segDiff [data-v="medio"]').click();
    document.querySelector('#segCount [data-v="15"]').click();
    const bf = document.getElementById('btnFoldArea');
    if (bf.getAttribute('aria-expanded') !== 'true') bf.click();
    const inp = document.getElementById('areaBusca');
    inp.value = 'vendas';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    const bt = document.getElementById('btnFoldTemas');
    if (bt.getAttribute('aria-expanded') !== 'true') bt.click();
  });
  await esperar(300);
  const dur15 = await page.evaluate(() => document.getElementById('v3Duracao').textContent);
  ok(dur15.includes('≈ 3 minutos'), 'N20 duração acompanha a escolha: 15 perguntas ≈ 3 minutos', dur15);
  await page.click('[data-v2-cartao="desafio"]'); // recolhe
  await esperar(200);
  await page.click('[data-v2-cartao="desafio"]'); // reabre
  await esperar(250);
  const preservado = await page.evaluate(() => ({
    diff: document.querySelector('#segDiff [data-v="medio"]').classList.contains('sel'),
    count: document.querySelector('#segCount [data-v="15"]').classList.contains('sel'),
    busca: document.getElementById('areaBusca').value,
    duracao: document.getElementById('v3Duracao').textContent,
    temasAberto: !document.getElementById('foldTemas').classList.contains('hidden'),
  }));
  ok(preservado.diff && preservado.count && preservado.busca === 'vendas' && preservado.duracao.includes('≈ 3 minutos') && preservado.temasAberto,
    'N21 fechar/reabrir o cartão NÃO apaga nível, quantidade, área, duração nem os temas abertos', JSON.stringify(preservado));

  /* ----- Simular: acesso direto ----- */
  await page.click('[data-v2-cartao="simular"]');
  await esperar(250);
  const simVis = await page.evaluate(() => document.getElementById('btnSimOpen').getBoundingClientRect().height > 0);
  ok(simVis, 'N22 cartão Simular mostra o botão do simulador DIRETO (sem desvio pro fim da página)');
  await page.click('#btnSimOpen');
  await esperar(400);
  const simTela = await page.evaluate(() => ({
    setupFora: document.getElementById('screen-setup').classList.contains('hidden'),
    simDentro: !document.getElementById('screen-sim-setup').classList.contains('hidden'),
  }));
  ok(simTela.setupFora && simTela.simDentro, 'N23 "Abrir o Simulador" leva direto pra tela do simulador');
  await page.click('#btnSimBack');
  await esperar(400);
  const voltou = await page.evaluate(() => !document.getElementById('screen-setup').classList.contains('hidden'));
  ok(voltou, 'N24 voltar do simulador retorna à tela inicial');

  /* ----- Como funciona: colchete dentro do cartão ----- */
  await page.evaluate(() => document.getElementById('v2Painel').scrollIntoView());
  await page.click('[data-v2-cartao="como-funciona"]');
  await esperar(250);
  await page.click('#btnFoldComoFunciona');
  await esperar(250);
  const cf = await page.evaluate(() => !document.getElementById('foldComoFunciona').classList.contains('hidden'));
  ok(cf, 'N25 a explicação completa abre DENTRO do cartão Como funciona');

  /* ----- Maga: atalhos + FAQ ----- */
  await page.evaluate(() => document.getElementById('v2Painel').scrollIntoView());
  await page.click('#niBtnMaga');
  await esperar(250);
  await page.click('#v3BtnFaqMaga');
  await esperar(200);
  const faq = await page.evaluate(() => !document.getElementById('v3FaqMaga').hidden);
  ok(faq, 'N26 perguntas frequentes da Maga abrem no cartão');
  await page.click('#v2-c-maga [data-v3-ir="desafio"]');
  await esperar(400);
  ok(JSON.stringify(await visiveis(page)) === '["v2-c-desafio"]', 'N27 o atalho da Maga abre o cartão Desafio (troca sozinho)');

  /* ----- Profissões: vitrine + busca + futuro ----- */
  await page.click('[data-v2-cartao="profissoes"]');
  await esperar(250);
  await page.click('#btnVitrine');
  await esperar(300);
  const vit1 = await page.evaluate(() => !document.getElementById('vitrineBox').classList.contains('hidden'));
  ok(vit1, 'N28 a vitrine abre dentro do cartão Profissões e salários');
  await page.evaluate(() => {
    const inp = document.getElementById('v3BuscaProf');
    inp.value = 'enfermagem';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await esperar(300);
  const buscaProf = await page.evaluate(() => {
    const grupos = [...document.querySelectorAll('#expGroups .exp-group')];
    const visiveisG = grupos.filter((g) => g.style.display !== 'none');
    const chipsVis = [...document.querySelectorAll('#expGroups .chip')].filter((c) => c.style.display !== 'none');
    return {
      gruposVis: visiveisG.length, gruposTotal: grupos.length,
      algumChipEnfermagem: chipsVis.some((c) => /enfermagem/i.test(c.textContent)),
      msgEscondida: document.getElementById('v3BuscaProfMsg').hidden,
    };
  });
  ok(buscaProf.algumChipEnfermagem && buscaProf.gruposVis >= 1 && buscaProf.gruposVis < buscaProf.gruposTotal && buscaProf.msgEscondida,
    'N29 a busca de profissão filtra a vitrine (grupos sem o termo somem)', JSON.stringify(buscaProf));
  await page.evaluate(() => {
    const inp = document.getElementById('v3BuscaProf');
    inp.value = '';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    const bf = document.getElementById('btnFoldFuturo');
    if (bf.getAttribute('aria-expanded') !== 'true') bf.click();
  });
  await esperar(300);
  const fut = await page.evaluate(() => ({
    restaurou: [...document.querySelectorAll('#expGroups .exp-group')].every((g) => g.style.display !== 'none'),
    futuroAberto: !document.getElementById('foldFuturo').classList.contains('hidden'),
    futuroNoCartao: document.getElementById('v2-c-profissoes').contains(document.getElementById('foldFuturo')),
  }));
  ok(fut.restaurou && fut.futuroAberto && fut.futuroNoCartao, 'N30 limpar a busca restaura a vitrine; Profissões do futuro abre dentro do cartão');

  /* ----- Vagas: busca que filtra o Radar ----- */
  await page.click('[data-v2-cartao="vagas"]');
  await esperar(250);
  const toque = await page.evaluate(() => document.getElementById('v3VagaCargo').getBoundingClientRect().height);
  ok(toque >= 44, 'N31 campos da busca de vagas com toque ≥44px', String(toque));
  await page.type('#v3VagaCargo', 'enfermagem');
  await page.click('#v3BuscaVagas button[type="submit"]');
  await esperar(400);
  const buscaVagas = await page.evaluate(() => {
    const arts = [...document.querySelectorAll('#oportunidadesHoje article.od-vaga')];
    const vis = arts.filter((a) => a.style.display !== 'none');
    return {
      soRadar: [...document.querySelectorAll('.v2-conteudo')].filter((d) => !d.hidden).map((d) => d.id),
      visEnfermagem: vis.some((a) => /COREN|ENFERMAGEM/i.test(a.textContent)),
      escondeuOutras: vis.length < arts.length,
    };
  });
  ok(JSON.stringify(buscaVagas.soRadar) === '["v2-c-radar"]' && buscaVagas.visEnfermagem && buscaVagas.escondeuOutras,
    'N32 a busca do cartão Vagas abre o Radar já filtrado', JSON.stringify(buscaVagas));
  ok(errors.length === 0, 'N33 zero erros de JS a 390px', errors.join(' | '));
  await page.close();
}

{ // V4 — as 8 janelas UMA A UMA + Ajuda e segurança (390px)
  const { page, errors } = await novaPagina(390);
  const gerais = (p) => p.evaluate(() => {
    const g = document.getElementById('v4Gerais');
    const blocos = ['alertaBox', 'cardOutrosCaminhos'].map((id) => document.getElementById(id));
    blocos.push(document.getElementById('btnFoldSobre').closest('footer'));
    return {
      geraisVisivel: !g.hidden && g.getBoundingClientRect().height > 0,
      ajudaAberta: !document.getElementById('v4Ajuda').hidden,
      algumBlocoVisivel: blocos.some((el) => el && el.getBoundingClientRect().height > 0),
    };
  });
  const ini = await gerais(page);
  ok(ini.geraisVisivel && !ini.ajudaAberta && !ini.algumBlocoVisivel,
    'A8 recolhido: só o acesso discreto "Ajuda e segurança" aparece (fechado, sem informes)');
  for (const c of CARTOES) {
    await page.evaluate(() => document.getElementById('v2Painel').scrollIntoView());
    await page.click(`[data-v2-cartao="${c}"]`);
    await esperar(250);
    const aberto = await page.evaluate((id) =>
      [...document.querySelectorAll('.v2-conteudo')].filter((d) => !d.hidden).map((d) => d.id).join() === id,
      'v2-c-' + c);
    const g = await gerais(page);
    ok(aberto && !g.geraisVisivel && !g.algumBlocoVisivel,
      `A9 janela "${c}": mostra SÓ o conteúdo dela — nenhum informe geral embaixo`);
    await page.click(`#v2-c-${c} [data-v2-recolher]`);
    await esperar(350);
    const rec = await gerais(page);
    ok(rec.geraisVisivel && !rec.algumBlocoVisivel,
      `A10 janela "${c}": recolher devolve o painel limpo com o acesso discreto`);
  }
  // Ajuda e segurança sob demanda
  await page.click('#v4BtnAjuda');
  await esperar(200);
  const aj1 = await page.evaluate(() => ({
    aberta: !document.getElementById('v4Ajuda').hidden,
    alertaVisivel: document.getElementById('alertaBox').getBoundingClientRect().height > 0,
  }));
  ok(aj1.aberta && aj1.alertaVisivel, 'A11 "Ajuda e segurança" abre sob demanda e mostra o Alerta');
  await page.click('#btnFoldAlerta');
  await esperar(200);
  await page.click('#btnFoldSobre');
  await esperar(200);
  await page.click('#btnFoldOutros');
  await esperar(200);
  const aj2 = await page.evaluate(() => ({
    alerta: !document.getElementById('foldAlerta').classList.contains('hidden')
      && document.getElementById('foldAlerta').textContent.includes('ALERTA DE GOLPE'),
    sobre: !document.getElementById('foldSobre').classList.contains('hidden'),
    outros: !document.getElementById('foldOutros').classList.contains('hidden')
      && document.getElementById('foldOutros').textContent.includes('SERVIÇO PAGO'),
  }));
  ok(aj2.alerta && aj2.sobre && aj2.outros, 'A12 dentro da Ajuda, os três blocos abrem com o conteúdo de sempre (nada se perdeu)');
  // abrir uma janela com a Ajuda aberta: some tudo que é geral
  await page.evaluate(() => document.getElementById('v2Painel').scrollIntoView());
  await page.click('[data-v2-cartao="desafio"]');
  await esperar(250);
  const g2 = await gerais(page);
  ok(!g2.geraisVisivel && !g2.algumBlocoVisivel, 'A13 com a Ajuda aberta, abrir uma janela esconde TODOS os informes gerais');
  await page.click('[data-v2-cartao="desafio"]');
  await esperar(250);
  const g3 = await gerais(page);
  ok(g3.geraisVisivel && !g3.ajudaAberta, 'A14 ao recolher, o painel volta limpo e a Ajuda volta FECHADA');
  ok(errors.length === 0, 'A15 zero erros de JS no teste das 8 janelas', errors.join(' | '));
  await page.close();
}

{ // ?vaga= repassado
  const { page, errors } = await novaPagina(390, '?vaga=ETAPA51TESTE');
  const repasse = await page.evaluate(() => ({
    envio: document.querySelector('.ni-btn-envio').getAttribute('href'),
    acompanhar: document.querySelector('#v2-c-candidaturas a.v2-btn-acao').getAttribute('href'),
    magaEnviar: document.querySelector('#v2-c-maga a.v2-btn-acao').getAttribute('href'),
  }));
  ok(repasse.envio.includes('vaga=ETAPA51TESTE') && repasse.acompanhar.includes('vaga=ETAPA51TESTE') && repasse.magaEnviar.includes('vaga=ETAPA51TESTE'),
    'N34 link exclusivo ?vaga= repassado pro envio, pro Acompanhar e pro atalho da Maga', JSON.stringify(repasse));
  ok(errors.length === 0, 'N35 zero erros de JS com ?vaga=', errors.join(' | '));
  await page.close();
}

for (const largura of [320, 360, 375, 430, 768, 1280, 1920]) { // varredura de larguras
  const { page, errors } = await novaPagina(largura);
  const r = await page.evaluate((lw) => ({
    semRolagem: document.documentElement.scrollWidth <= lw,
    colunas: getComputedStyle(document.getElementById('v2Painel')).gridTemplateColumns.split(' ').length,
    larguraPainel: Math.round(document.getElementById('v2Painel').getBoundingClientRect().width),
    rotulosOk: [...document.querySelectorAll('.v2-rotulo')].every((x) => x.scrollWidth <= x.clientWidth + 1),
  }), largura);
  ok(r.semRolagem, `L${largura} sem rolagem horizontal`, JSON.stringify(r));
  if (largura >= 1024) {
    ok(r.colunas === 4, `L${largura} desktop: grade de 4 colunas`, JSON.stringify(r));
    ok(r.larguraPainel >= 900, `L${largura} desktop: painel alargado com elegância (≥900px)`, JSON.stringify(r));
  } else {
    ok(r.colunas === 2, `L${largura} grade de 2 colunas`, JSON.stringify(r));
    if (largura <= 430) ok(r.rotulosOk, `L${largura} nenhum rótulo estoura a largura`);
  }
  await page.click('[data-v2-cartao="desafio"]');
  await esperar(200);
  const abriu = await page.evaluate(() => !document.getElementById('v2-c-desafio').hidden
    && document.getElementById('cardInicio').getBoundingClientRect().height > 0);
  ok(abriu, `L${largura} acordeão abre com clique e a configuração do Desafio aparece dentro`);
  ok(errors.length === 0, `L${largura} zero erros de JS`, errors.join(' | '));
  await page.close();
}

await browser.close();
console.log(`\n== teste-nova-tela-inicial: ${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
