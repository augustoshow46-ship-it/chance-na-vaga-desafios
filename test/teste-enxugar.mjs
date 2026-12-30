// Teste-guarda da LEVA ENXUGAR (22 dez 2026, Etapa 22): as páginas do
// candidato ficaram compactas, quadro por quadro, pelo método do Augusto —
// destaque curto em cima + explicação longa dentro de COLCHETE fechado;
// nada repetido, nada pedindo a mesma coisa duas vezes; AÇÃO sempre
// visível. Este teste trava o arranjo novo:
//   PROFISSÕES: botão gigante de Acompanhar fora (a ação vive no atalho 2);
//   botão "Já participei" fora do cartão do desafio; faixa do currículo
//   curta e SEM o texto antigo do SMS; lista de benefícios do resultado
//   dentro de colchete que ABRE no clique físico; dicas de envio curtas.
//   PARTICIPANTE: benefícios do convite dentro de colchete que abre no
//   clique; caixa-dica e caixa dos 2 testes VISÍVEIS (destaques dele);
//   colchete antigo de avisos FORA (a preferência vive só no botão 🔔);
//   bloco repetido de "enviar currículo" fora do Passo 3 da consulta.
// TELA ÚNICA / MODO PREGUIÇOSO (22 dez, depois do teste dele como usuário
// às 12:24 e da visão confirmada às 12:28): a página vira UMA tela só —
// na cara, só o caminho (faixa sem custo, atalhos, cartão do desafio com
// o destaque de 1 linha, faixa de envio); explicação, benefício, alerta,
// vitrine e institucional moram em COLCHETES FECHADOS com setinha visível
// e animada (setaDesce), posicionados DEPOIS da faixa de envio ou no fim
// da página. Na participante, a mesma régua onde coube: a nota do Passo 1
// e o parágrafo do convite-com viraram colchetes fechados de verdade.
// ENVIO EXPRESS (29 dez 2026, ordem do Augusto): a tela de envio virou
// formulário ÚNICO — o convite do Desafio SAIU do caminho (virou cartão
// PÓS-envio, com a frase das 6 participações) e os textões de dicas
// viraram a linha curta do "recepciona do jeito que estiver". As
// checagens A3–A7/A15–A17 guardam ESSE arranjo novo.
// Rode: node test/teste-enxugar.mjs
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const arqProfissoes = path.join(aqui, '..', 'desafios', 'profissoes.html');
const arqParticipante = path.join(aqui, '..', 'participante', 'index.html');

let pass = 0, fail = 0;
function ok(cond, label, extra = '') {
  if (cond) { pass++; console.log('PASS', label); }
  else { fail++; console.log('FAIL', label, extra); }
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
async function novaPagina(url) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => { if (!String(e).includes('Failed to fetch')) errors.push(String(e)); });
  await page.evaluateOnNewDocument(() => {
    window.fetch = async () => ({ ok: true, status: 200, json: async () => ({ ok: true }), text: async () => '{}' });
  });
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await esperar(400);
  return { page, errors };
}

/* ================= PROFISSÕES ================= */
{
  const { page, errors } = await novaPagina('file://' + arqProfissoes);
  const info = await page.evaluate(() => {
    const txt = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
    return {
      semBotaoTopo: !document.querySelector('.btn-topo-andamento'),
      semBotaoAndamentoCartao: !document.querySelector('#cardInicio a.btn.andamento'),
      semJornada: !document.querySelector('nav.jornada'),
      semFaixa: !document.querySelector('.faixa-curriculo'),
      semFlutuante: !document.getElementById('btnStickyStart'),
      hintMain: txt(document.querySelector('#escolhaEnvioMain .hint:last-of-type')),
      hintSim: txt(document.querySelector('#escolhaEnvioSim .hint:last-of-type')),
      beneficiosFechado: (() => { const f = document.getElementById('foldBeneficios'); return !!f && f.classList.contains('hidden'); })(),
      beneficiosItens: document.querySelectorAll('#foldBeneficios .beneficios li').length,
      avisoCurto: txt(document.querySelector('.aviso-registro')).length,
      destaqueTopo: txt(document.querySelector('.hero')),
      simDestaque: txt(document.querySelector('#cardInicio .sim-destaque')),
      rotuloAcompanhar: txt(document.querySelector('#v2-c-candidaturas a.v2-btn-acao')),
      ordemV3: (() => { const exp = document.getElementById('v2Expansao'); const depois = (a, b) => !!(a && b && (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)); return depois(exp, document.getElementById('alertaBox')) && document.getElementById('v2-c-como-funciona').contains(document.getElementById('foldComoFunciona')) && document.getElementById('v2-c-profissoes').contains(document.getElementById('foldFuturo')); })(),
      foldHeroFechado: (() => { const f = document.getElementById('foldComoFunciona'); return !!f && f.classList.contains('hidden'); })(),
      foldHeroTxt: txt(document.getElementById('foldComoFunciona')),
      heroLimpo: (() => { const h = txt(document.querySelector('.hero')); return !h.includes('Empresas parceiras') && !h.includes('Só quer treinar') && !h.includes('gestora de indicação'); })(),
      ordemPosFaixa: (() => { const fx = document.querySelector('.faixa-curriculo'); const depois = (el) => !!(fx && el && (fx.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)); return depois(document.getElementById('foldComoFunciona')) && depois(document.getElementById('foldFuturo')) && depois(document.getElementById('alertaBox')); })(), // (legado — a régua vigente é a ordemV3, da Etapa 51)
      particFechado: (() => { const f = document.getElementById('foldPartic'); return !!f && f.classList.contains('hidden') && txt(f).includes('ganha 6 participações'); })(),
      dicaForaDoCartao: !document.querySelector('#cardInicio > p.hint'),
      outrosFechado: (() => { const f = document.getElementById('foldOutros'); return !!f && f.classList.contains('hidden') && txt(f).includes('SERVIÇO PAGO'); })(),
      sobreFechado: (() => { const f = document.getElementById('foldSobre'); return !!f && f.classList.contains('hidden') && txt(f).includes('Passatempo'); })(),
      setaAnimada: (() => { const a = document.querySelector('.fold-arrow'); return !!a && getComputedStyle(a).animationName === 'setaDesce'; })(),
    };
  });
  ok(info.semBotaoTopo, 'P1 botão gigante "Acompanhe seu andamento" saiu (ação vive no atalho 2)');
  ok(info.semBotaoAndamentoCartao, 'P2 botão "Já participei — acompanhar" saiu do cartão do desafio');
  ok(info.semJornada && info.semFlutuante, 'P3 ETAPA 51 (25 dez, ordem do Augusto): a faixa de atalhos repetida e o botão flutuante SAÍRAM — as ações vivem nos 8 cartões do painel');
  ok(info.semFaixa,
    'P4 ETAPA 51: a faixa de envio duplicada saiu — o envio vive no botão verde do topo (e o Código Único nasce na hora do envio, na tela de envio)');
  ok(!info.hintMain.includes('confirma seu celular com o código') && info.hintMain.includes('nasce na hora do envio'),
    'P5 dica do envio (resultado) curta e corrigida', info.hintMain);
  ok(!info.hintSim.includes('confirma seu celular com o código') && info.hintSim.includes('nasce na hora do envio'),
    'P6 dica do envio (simulador) curta e corrigida', info.hintSim);
  ok(info.beneficiosFechado && info.beneficiosItens === 5,
    'P7 benefícios do resultado nascem FECHADOS no colchete (5 itens dentro)', JSON.stringify(info));
  ok(info.avisoCurto > 40 && info.avisoCurto < 240, 'P8 aviso do topo enxuto (1 bloco curto)', String(info.avisoCurto));

  // Clique físico no colchete dos benefícios (a tela de resultado é ligada
  // pelo fluxo da página; aqui provamos o mecanismo do colchete em si).
  const clique = await page.evaluate(() => {
    const b = document.getElementById('btnFoldBeneficios');
    const f = document.getElementById('foldBeneficios');
    if (!b || !f) return { ok: false };
    b.click();
    const abriu = !f.classList.contains('hidden') && b.getAttribute('aria-expanded') === 'true';
    b.click();
    const fechou = f.classList.contains('hidden') && b.getAttribute('aria-expanded') === 'false';
    return { ok: abriu && fechou, abriu, fechou };
  });
  ok(clique.ok, 'P9 colchete dos benefícios ABRE e FECHA no clique', JSON.stringify(clique));
  const cliqueHero = await page.evaluate(() => {
    const b = document.getElementById('btnFoldComoFunciona');
    const f = document.getElementById('foldComoFunciona');
    if (!b || !f) return { ok: false };
    b.click();
    const abriu = !f.classList.contains('hidden') && b.getAttribute('aria-expanded') === 'true';
    b.click();
    const fechou = f.classList.contains('hidden') && b.getAttribute('aria-expanded') === 'false';
    return { ok: abriu && fechou, abriu, fechou };
  });
  ok(cliqueHero.ok, 'P19 TELA ÚNICA: colchete "Como funciona" ABRE e FECHA no clique', JSON.stringify(cliqueHero));
  ok(errors.length === 0, 'P10 zero erros de JS na página do Desafio', errors.join(' | '));
  ok(info.destaqueTopo.includes('acompanhe o andamento') && info.destaqueTopo.includes('sem custo') && info.destaqueTopo.includes('Banco de Oportunidades'),
    'P11 AJUSTE FINAL 22 dez: destaque do topo = enviar o currículo + acompanhar o andamento no celular, sem custo, Banco e mercado', info.destaqueTopo.slice(0, 160));
  ok(info.foldHeroFechado && info.foldHeroTxt.includes('Empresas parceiras de todo o país poderão ver o seu perfil e entrar em contato') && info.foldHeroTxt.includes('gestora de indicação e recomendação profissional') && info.heroLimpo,
    'P12 TELA ÚNICA 22 dez: motivação + institucional FECHADOS no colchete "Como funciona" (fora da cara do topo)');
  ok(info.ordemV3, 'P15 ETAPA 51: colchetes redistribuídos pros cartões certos (Como funciona e Profissões) e o ALERTA logo depois da expansão do painel');
  ok(info.particFechado && info.dicaForaDoCartao, 'P16 TELA ÚNICA: dica das 6 participações FECHADA no colchete do cartão (nada aberto competindo com o Começar)');
  ok(info.outrosFechado && info.sobreFechado, 'P17 TELA ÚNICA: "Outros caminhos" e o rodapé institucional nascem FECHADOS nos colchetes');
  ok(info.setaAnimada, 'P18 TELA ÚNICA: setinha dos colchetes visível e animada (setaDesce)');
  ok(info.rotuloAcompanhar === 'Acompanhar minha candidatura',
    'P13 AJUSTE FINAL 22 dez + ETAPA 51: o atalho "Acompanhar minha candidatura" vive no cartão Minhas candidaturas do painel', info.rotuloAcompanhar);
  ok(info.simDestaque.includes('Simulação de entrevista') && info.simDestaque.includes('gera pontuação'),
    'P14 AJUSTE FINAL 22 dez: cartão do desafio abre com o destaque "Simulação de entrevista — treino de conhecimento que gera pontuação"', info.simDestaque);
  await page.close();
}

/* ================= PARTICIPANTE ================= */
{
  const { page, errors } = await novaPagina('file://' + arqParticipante + '?ir=enviar');
  const info = await page.evaluate(() => {
    const txt = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
    const sem = document.getElementById('env-convite-sem');
    return {
      semColcheteAvisos: !document.getElementById('abre-avisos') && !document.getElementById('bloco-avisos') && !document.getElementById('avisos'),
      botoesNotif: !!document.getElementById('btn-notif-enviado') && !!document.getElementById('btn-notif-area'),
      semConvitePreEnvio: !document.getElementById('env-convite-com') && !document.getElementById('env-convite-sem'),
      posDesafio: (() => { const c = document.getElementById('env-pos-desafio'); const t = txt(c); return !!c && t.includes('6 participações neste envio') && t.includes('2 no Fácil, 2 no Médio e 2 no Desafiador'); })(),
      posDesafioBotao: (() => { const c = document.getElementById('env-pos-desafio'); return !!c && !!c.querySelector('a[href="/desafios/profissoes.html"]'); })(),
      semTextoesDoEnvio: !document.getElementById('bloco-dicas-curriculo') && !document.getElementById('bloco-partic-convite') && !document.getElementById('bloco-convite-beneficios'),
      linhaRecepciona: txt(document.getElementById('env-express')).includes('vai ser recepcionado do jeito que estiver'),
      semBlocoRepetidoPasso3: !txt(document.getElementById('passo-3')).includes('Quer enviar o seu currículo por aqui'),
      cartaoCurriculoExiste: !!document.getElementById('cartao-curriculo'),
    };
  });
  ok(info.semColcheteAvisos, 'A1 colchete antigo de avisos saiu (a preferência vive só no botão 🔔)');
  ok(info.botoesNotif, 'A2 botões 🔔 seguem nas duas telas (enviado e área)');
  ok(info.semConvitePreEnvio,
    'A3 ENVIO EXPRESS (29 dez): o convite do Desafio SAIU do caminho do envio (nada de convite antes de enviar)', JSON.stringify(info));
  ok(info.posDesafio, 'A4 ENVIO EXPRESS: a frase das 6 participações (2 por nível) vive no cartão do Desafio PÓS-envio');
  ok(info.posDesafioBotao, 'A5 ENVIO EXPRESS: o cartão pós-envio tem a ação "Fazer o Desafio"');
  ok(info.semBlocoRepetidoPasso3 && info.cartaoCurriculoExiste,
    'A6 bloco repetido de enviar saiu do Passo 3; o cartão de currículo da área segue lá');
  ok(info.semTextoesDoEnvio && info.linhaRecepciona,
    'A7 ENVIO EXPRESS: textões de dicas/convite fora do formulário — no anexo, só a linha curta do "recepciona do jeito que estiver"');
  ok(info.semTextoesDoEnvio, 'A15 ENVIO EXPRESS: sem colchete de textão de dicas no formulário (a dieta tirou a bíblia do caminho)');
  ok(info.posDesafio, 'A16 ENVIO EXPRESS: participações comunicadas no PÓS-envio, não no meio do caminho');
  const selUnico = await page.evaluate(() => !!document.getElementById('env-area') && !!document.getElementById('env-area-busca') && !document.getElementById('env-area-vaga'));
  ok(selUnico, 'A17 ENVIO EXPRESS: seletor de área ÚNICO no formulário (o seletor da vaga saiu)');
  ok(errors.length === 0, 'A8 zero erros de JS na página do participante', errors.join(' | '));
  await page.close();
}

/* ============ PARTICIPANTE — CONSULTA (AJUSTE FINAL 22 dez, vídeo 10:18) ============ */
{
  const { page, errors } = await novaPagina('file://' + arqParticipante);
  const info = await page.evaluate(() => {
    const txt = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
    const alerta = document.getElementById('bloco-alerta-celular');
    const mensagem = document.getElementById('bloco-mensagem');
    return {
      tituloPagina: txt(document.getElementById('titulo-pagina')),
      tituloConsulta: txt(document.getElementById('titulo-consulta')),
      caixaCodigosTam: txt(document.getElementById('dois-codigos')).length,
      caixaCodigos: txt(document.getElementById('dois-codigos')),
      whatsFechado: (() => { const f = document.getElementById('bloco-porque-whats'); return !!f && f.classList.contains('escondido'); })(),
      alertaAntesDaMensagem: !!(alerta && mensagem && (alerta.compareDocumentPosition(mensagem) & Node.DOCUMENT_POSITION_FOLLOWING)),
    };
  });
  ok(info.tituloPagina === 'Acompanhe sua candidatura' && info.tituloConsulta.includes('Acompanhe sua candidatura'),
    'A9 AJUSTE FINAL: títulos da Área com o nome novo "Acompanhar minha candidatura"', info.tituloPagina + ' | ' + info.tituloConsulta);
  ok(info.caixaCodigosTam < 500 && info.caixaCodigos.includes('Código de Validação de Acesso') && info.caixaCodigos.includes('Código Único do Participante'),
    'A10 AJUSTE FINAL: caixa dos dois códigos enxuta, com os dois nomes oficiais', String(info.caixaCodigosTam));
  ok(info.whatsFechado, 'A11 AJUSTE FINAL: o porquê do WhatsApp nasce FECHADO no colchete (entrada do acompanhar sem textão)');
  const clique = await page.evaluate(() => {
    const b = document.getElementById('abre-porque-whats');
    const f = document.getElementById('bloco-porque-whats');
    if (!b || !f) return { ok: false };
    b.click();
    const abriu = !f.classList.contains('escondido') && b.getAttribute('aria-expanded') === 'true';
    b.click();
    const fechou = f.classList.contains('escondido') && b.getAttribute('aria-expanded') === 'false';
    return { ok: abriu && fechou, abriu, fechou };
  });
  ok(clique.ok, 'A12 AJUSTE FINAL: colchete do porquê/WhatsApp ABRE e FECHA no clique', JSON.stringify(clique));
  ok(info.alertaAntesDaMensagem, 'A13 AJUSTE FINAL: o alerta vermelho do andamento fica logo abaixo do status, no topo do andamento');
  ok(errors.length === 0, 'A14 zero erros de JS na entrada da consulta', errors.join(' | '));
  await page.close();
}

/* ================= FONTES (guardas rápidas) ================= */
{
  const prof = fs.readFileSync(arqProfissoes, 'utf8');
  const part = fs.readFileSync(arqParticipante, 'utf8');
  ok(!prof.includes('btn-topo-andamento'), 'F1 fonte do Desafio sem nenhum resto do botão gigante');
  ok(!part.includes('abre-avisos') && !part.includes("getElementById('avisos')") && !part.includes("$('avisos').addEventListener"),
    'F2 fonte do participante sem fiação pendurada do colchete de avisos');
  ok(part.includes('pintarNotificacoes') && part.includes('btn-notif-area'), 'F3 botão 🔔 e sua pintura intactos na fonte');
  ok(part.includes("ligaColchete('abre-porque-whats', 'bloco-porque-whats')"), 'F4 AJUSTE FINAL: fiação do colchete do porquê/WhatsApp ligada na fonte');
  ok(prof.includes('wireFold("btnFoldComoFunciona", "foldComoFunciona"') && prof.includes('wireFold("btnFoldPartic", "foldPartic"') && prof.includes('wireFold("btnFoldOutros", "foldOutros"') && prof.includes('wireFold("btnFoldSobre", "foldSobre"'),
    'F5 TELA ÚNICA: fiação dos 4 colchetes novos ligada na fonte do Desafio');
  ok(part.includes("ligaColchete('abre-dicas-curriculo', 'bloco-dicas-curriculo')") && part.includes("ligaColchete('abre-partic-convite', 'bloco-partic-convite')"),
    'F6 TELA ÚNICA: fiação dos colchetes novos ligada na fonte do participante');
  ok(prof.includes('@keyframes setaDesce') && part.includes('button.colchete-btn::after'),
    'F7 TELA ÚNICA: setinha animada presente nas duas páginas');
}

await browser.close();
console.log(`\n== teste-enxugar: ${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
