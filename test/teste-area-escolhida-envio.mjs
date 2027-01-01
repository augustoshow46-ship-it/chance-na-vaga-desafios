// Teste LOCAL da ETAPA 99 — ÁREA/VAGA ESCOLHIDA NO ENVIO × ÁREA
// DO CURRÍCULO (pedido do Augusto, 30 dez 2026, 18:34): os
// recrutadores novos se confundiam no cartão porque apareciam duas
// informações parecidas sem dizer qual é qual — ex.: Celso de
// Faria ("Vendas" e a vaga "Negociador") e Priscilla Estrella
// ("Vendas" e "Agente de Negociações", inscrita às 08:30 de hoje).
// REGRA NOVA (só apresentação no PAINEL; candidato intocado):
// - o que o candidato ESCOLHEU no ato do envio ganha o marcador
//   chamativo "🎯 ÁREA ESCOLHIDA NO ENVIO:" e, quando o envio foi
//   pra uma vaga, "🎯 VAGA ESCOLHIDA NO ENVIO:" (destaque verde
//   .area-escolhida no bloco de área);
// - o que veio do CURRÍCULO ganha o rótulo discreto
//   "Área profissional (do currículo):";
// - o marcador interno vaga='Banco de Oportunidades' NÃO é vaga:
//   envio só pro Banco mostra SÓ a área escolhida, sem linha de
//   vaga (nada de marcador órfão);
// - os rótulos ambíguos "Área pretendida"/"Vaga pretendida" e o
//   "🧰 Experiência recente" SAEM do painel.
// Os casos de prova usam os dados REAIS de exibição dos dois
// cartões citados pelo Augusto (nome/código/área/vaga/areaInfo/
// destino, lidos da produção em 30 dez); o celular é fictício.
// Rode: node test/teste-area-escolhida-envio.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(aqui, '..');
const painelHtml = fs.readFileSync(path.join(RAIZ, 'painel', 'index.html'), 'utf8');
const versaoJson = JSON.parse(fs.readFileSync(path.join(RAIZ, 'painel', 'versao.json'), 'utf8'));
const partHtml = fs.readFileSync(path.join(RAIZ, 'participante', 'index.html'), 'utf8');

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- F) fonte: versão, CSS, rótulos e fronteiras ---------- */
check('F1: painel 94.9 na página e no versao.json',
  painelHtml.includes("var VERSAO_PAINEL = '94.9'") && versaoJson.versao === '94.9');
check('F2: destaque da escolha no CSS (.area-escolhida verde) e helpers presentes',
  painelHtml.includes('.area-escolhida{') && painelHtml.includes('function vagaEscolhidaEnvio(')
  && painelHtml.includes('function escolhaEnvioHtml(') && painelHtml.includes('function areaBoxHtml(ai, escolha)'));
check('F3: rótulos ambíguos FORA do painel (Área pretendida / Vaga pretendida / Experiência recente)',
  !painelHtml.includes('Área pretendida') && !painelHtml.includes('Vaga pretendida') && !painelHtml.includes('Experiência recente'));
check('F4: bloco de área do participante recebe a escolha; o do importado, não',
  painelHtml.includes('${areaBoxHtml(ctx.areaInfo, { vaga: vagaEnvio99 })}') && painelHtml.includes('${areaBoxHtml(m.areaInfo)}'));
check('F5: CANDIDATO intocado — a Área dele não conhece os rótulos novos do painel',
  !partHtml.includes('ESCOLHIDA NO ENVIO') && !partHtml.includes('Área profissional (do currículo)'));

/* ---------- R) render das funções extraídas da página ---------- */
const trechoFn = (ini, fim) => painelHtml.slice(painelHtml.indexOf(ini), painelHtml.indexOf(fim, painelHtml.indexOf(ini)));
const escStub = (s) => String(s == null ? '' : s);
const { vagaEscolhidaEnvio, escolhaEnvioHtml, areaBoxHtml } = new Function('esc',
  `${trechoFn('function vagaEscolhidaEnvio(', 'function montarCartaoLeve(')}\nreturn { vagaEscolhidaEnvio, escolhaEnvioHtml, areaBoxHtml };`)(escStub);
const { destinoCvHtml } = new Function('esc',
  `${trechoFn('function destinoCvHtml(', 'async function api(')}\nreturn { destinoCvHtml };`)(escStub);

// --- os dois exemplos REAIS (dados de exibição lidos da produção) ---
const CELSO = {
  p: { area: 'Vendas', vaga: 'Negociador' },
  cv: { caminhos: ['vaga', 'banco'], caminho: 'vaga', vagaTexto: 'Negociador', areaVaga: 'Vendas', areaInteresse: 'Vendas', origemVaga: 'direto' },
  ai: { pretendida: 'Vendas', areasIndicadas: [{ area: 'Vendas', relacionadas: ['Cobrança e Negociação'] }, { area: 'Atendimento e Call Center', relacionadas: ['Recepção'] }], empresasRecentes: [], ultimasEmpresas: [], resumo: 'menção a vendas sem data', desencontro: null },
};
const PRISCILLA = {
  p: { area: 'Vendas', vaga: 'Agente de negociações' },
  cv: { caminhos: ['vaga'], caminho: 'vaga', vagaTexto: 'Agente de negociações', areaVaga: 'Vendas', areaInteresse: 'Vendas', origemVaga: 'direto' },
  ai: { pretendida: 'Vendas', areasIndicadas: [], empresasRecentes: [], ultimasEmpresas: [], resumo: '', desencontro: null },
};

const escCelso = escolhaEnvioHtml(CELSO.p, CELSO.cv);
check('R1: CELSO — topo traz ÁREA e VAGA escolhidas no envio, com os valores dele',
  escCelso.includes('🎯 ÁREA ESCOLHIDA NO ENVIO: <strong>Vendas</strong>') && escCelso.includes('🎯 VAGA ESCOLHIDA NO ENVIO: <strong>Negociador</strong>'), escCelso);
const boxCelso = areaBoxHtml(CELSO.ai, { vaga: vagaEscolhidaEnvio(CELSO.p, CELSO.cv) });
check('R2: CELSO — bloco: área escolhida com destaque (.area-escolhida) + vaga escolhida',
  boxCelso.includes('<div class="area-escolhida">🎯 ÁREA ESCOLHIDA NO ENVIO: <strong>Vendas</strong></div>')
  && boxCelso.includes('<div class="area-escolhida">🎯 VAGA ESCOLHIDA NO ENVIO: <strong>Negociador</strong></div>'), boxCelso);
check('R3: CELSO — a experiência do currículo vem discreta, com o rótulo próprio',
  boxCelso.includes('🧰 Área profissional (do currículo): <strong>Vendas · Atendimento e Call Center</strong>'), boxCelso);

const escPriscilla = escolhaEnvioHtml(PRISCILLA.p, PRISCILLA.cv);
check('R4: PRISCILLA — topo: profissional de Vendas que ESCOLHEU a vaga Agente de Negociações',
  escPriscilla.includes('🎯 ÁREA ESCOLHIDA NO ENVIO: <strong>Vendas</strong>') && escPriscilla.includes('🎯 VAGA ESCOLHIDA NO ENVIO: <strong>Agente de negociações</strong>'), escPriscilla);
const boxPriscilla = areaBoxHtml(PRISCILLA.ai, { vaga: vagaEscolhidaEnvio(PRISCILLA.p, PRISCILLA.cv) });
check('R5: PRISCILLA — bloco com as duas escolhas e NENHUMA linha de currículo (sem área indicada, sem marcador órfão)',
  boxPriscilla.includes('🎯 ÁREA ESCOLHIDA NO ENVIO: <strong>Vendas</strong>') && boxPriscilla.includes('🎯 VAGA ESCOLHIDA NO ENVIO: <strong>Agente de negociações</strong>')
  && !boxPriscilla.includes('Área profissional (do currículo)') && !boxPriscilla.includes('Últimas empresas'), boxPriscilla);

// --- caso BANCO puro: o marcador interno não vira "vaga" ---
const BANCO = { p: { area: 'Logística e Estoque', vaga: 'Banco de Oportunidades' }, cv: { caminhos: ['banco'], caminho: 'banco', vagaTexto: '', areaInteresse: 'Logística e Estoque' } };
check('R6: BANCO — vagaEscolhidaEnvio devolve vazio pro marcador interno',
  vagaEscolhidaEnvio(BANCO.p, BANCO.cv) === '' && vagaEscolhidaEnvio(BANCO.p, null) === '');
const escBanco = escolhaEnvioHtml(BANCO.p, BANCO.cv);
check('R7: BANCO — só a ÁREA escolhida aparece; NENHUMA linha de vaga',
  escBanco.includes('🎯 ÁREA ESCOLHIDA NO ENVIO: <strong>Logística e Estoque</strong>') && !escBanco.includes('VAGA ESCOLHIDA'), escBanco);
const boxBanco = areaBoxHtml({ pretendida: 'Logística e Estoque', areasIndicadas: [], empresasRecentes: [], ultimasEmpresas: [], desencontro: null }, { vaga: vagaEscolhidaEnvio(BANCO.p, BANCO.cv) });
check('R8: BANCO — bloco sem linha de vaga órfã', boxBanco.includes('🎯 ÁREA ESCOLHIDA NO ENVIO') && !boxBanco.includes('VAGA ESCOLHIDA NO ENVIO'), boxBanco);

// --- sem dado de envio: nada de marcador órfão ---
check('R9: sem área e sem vaga, a linha da escolha some (string vazia)',
  escolhaEnvioHtml({}, null) === '' && escolhaEnvioHtml(null, null) === '');
check('R10: bloco de área some quando não há NADA (nem com escolha vazia)',
  areaBoxHtml({ pretendida: '', areasIndicadas: [], empresasRecentes: [], ultimasEmpresas: [], desencontro: null }, { vaga: '' }) === '' && areaBoxHtml(null, { vaga: 'X' }) === '');
check('R11: bloco SÓ com a vaga escolhida (sem pretendida) ainda mostra a vaga',
  areaBoxHtml({ pretendida: '', areasIndicadas: [], empresasRecentes: [], ultimasEmpresas: [], desencontro: null }, { vaga: 'Recepcionista' }).includes('🎯 VAGA ESCOLHIDA NO ENVIO: <strong>Recepcionista</strong>'));

// --- importado (sem parâmetro escolha): tudo é do currículo ---
const boxImp = areaBoxHtml({ pretendida: 'Administrativo', areasIndicadas: [{ area: 'Recepção', relacionadas: [] }], empresasRecentes: [], ultimasEmpresas: [], desencontro: null });
check('R12: IMPORTADO — pretendida vira "Área de interesse (do currículo)" e NADA de "escolhida no envio"',
  boxImp.includes('Área de interesse (do currículo): <strong>Administrativo</strong>') && boxImp.includes('🧰 Área profissional (do currículo): <strong>Recepção</strong>') && !boxImp.includes('ESCOLHIDA NO ENVIO'), boxImp);

// --- destino do currículo (linha do destino no cartão) ---
const destCelso = destinoCvHtml(CELSO.cv);
check('R13: destino do CELSO — "Vaga escolhida no envio: Negociador" + área escolhida + Banco',
  destCelso.includes('🎯 Vaga escolhida no envio: Negociador') && destCelso.includes('área escolhida no envio: Vendas') && destCelso.includes('Banco de Oportunidades'), destCelso);
const destBanco = destinoCvHtml(BANCO.cv);
check('R14: destino só-Banco — sem "Vaga escolhida", com a área escolhida',
  !destBanco.includes('Vaga escolhida') && destBanco.includes('área escolhida no envio: Logística e Estoque'), destBanco);

/* ---------- P) a página pelo caminho real (mock da API) ---------- */
const CROSS_VAZIO = { consultedByOthers: [], invites: [], invitedByMe: false, entrevistaDesfechos: [], reservation: null, hiring: null, naoContratacao: null, consultations: [] };
function payloadReal(ex, nome, codigo, dataHora) {
  return {
    ok: true,
    participant: {
      codigo, nome, celular: '11987650000', area: ex.p.area, vaga: ex.p.vaga,
      pontuacao: '0', questoes_respondidas: '0', total_questoes: '15', acertos: '0',
      data_hora: dataHora, origem: 'ferramenta', detalhe: '', atividades: null,
    },
    cross: CROSS_VAZIO, myFolders: [], myNote: '', candidateNotes: [],
    conferenciaCelular: null, scoreCandidato: null, areaInfo: ex.ai,
    curriculo: {
      status: 'verde', rotulo: 'Currículo completo', nomeArquivo: 'curriculo.pdf', tipo: 'pdf', paginas: 2,
      enviadoEm: '2026-12-30T11:30:00.000Z', faltantes: [], sensiveis: [],
      caminhos: ex.cv.caminhos, caminho: ex.cv.caminho, vagaTexto: ex.cv.vagaTexto,
      areaVaga: ex.cv.areaVaga, areaInteresse: ex.cv.areaInteresse, origemVaga: ex.cv.origemVaga,
    },
    groupAlert: null, groupImportedAlert: null, curriculoImportado: null,
  };
}
const PAYLOADS = {
  '20967002': payloadReal(CELSO, 'Celso de Faria', '20967002', '30/12/2026 08:44:12'),
  '38592305': payloadReal(PRISCILLA, 'Priscilla Estrella', '38592305', '30/12/2026 08:30:48'),
};
function scriptMock99(payloadsJson) {
  const PAYLOADS = JSON.parse(payloadsJson);
  window.fetch = async (url, opts) => {
    let body = {};
    try { body = JSON.parse((opts && opts.body) || '{}'); } catch (e) {}
    const a = body.action || '';
    const R = (obj) => ({ ok: true, status: 200, json: async () => obj, text: async () => JSON.stringify(obj) });
    if (a === 'login') return R({ ok: true, token: 'tok-teste', ident: { nome: 'Augusto Teste', nomeFantasia: 'L A Brasil', cnpj: '' }, label: 'Augusto (admin)' });
    if (a === 'me') return R({ ok: true, ident: { nome: 'Augusto Teste', nomeFantasia: 'L A Brasil', cnpj: '' }, label: 'Augusto (admin)', role: 'admin', userId: 'augusto', temSenhaDiretoria: false, diretoriaDesbloqueada: false, canImportCurriculos: false });
    if (a === 'listParticipants') return R({ ok: true, completos: [], outros: [], soParticiparam: [], soParticiparamTotal: 0 });
    if (a === 'listPendentes') return R({ ok: true, total: 0, itens: [] });
    if (a === 'resumoInicio') return R({ ok: true, contadores: { novos: 0, emAnalise: 0, entrevistas: 0, pendencias: 0 }, serieSemana: { dias: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'], recebidos: [0, 0, 0, 0, 0, 0, 0], avancaram: [0, 0, 0, 0, 0, 0, 0], semana: '28/12 a 03/01' }, filaTotal: 0, fila: [] });
    if (a === 'lookupParticipant') return R(PAYLOADS[String(body.codigo)] || { ok: false, error: 'não encontrado' });
    return R({ ok: true });
  };
}
const CAPTURAS = path.join(RAIZ, '..', 'etapa99-area-escolhida', 'capturas');
fs.mkdirSync(CAPTURAS, { recursive: true });
const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await page.evaluateOnNewDocument(scriptMock99, JSON.stringify(PAYLOADS));
  await page.goto('file://' + path.join(RAIZ, 'painel', 'index.html'), { waitUntil: 'load', timeout: 60000 });
  await esperar(500);
  await page.type('#usuario', 'augusto');
  await page.type('#senha', '000000');
  await page.click('#btn-entrar');
  await esperar(1800);

  async function abrirCartao(codigo) {
    await page.evaluate((cod) => { window.consultarCodigo(cod); }, codigo);
    await page.waitForFunction(() => {
      const r = document.getElementById('resultado');
      return r && r.querySelector('.area-box');
    }, { timeout: 20000, polling: 200 });
    await esperar(400);
    return page.$eval('#resultado', (e) => e.textContent.replace(/\s+/g, ' ').trim());
  }

  const txtCelso = await abrirCartao('20967002');
  check('P1: CELSO no cartão real — ÁREA ESCOLHIDA NO ENVIO: Vendas',
    txtCelso.includes('🎯 ÁREA ESCOLHIDA NO ENVIO: Vendas'), txtCelso.slice(0, 300));
  check('P2: CELSO no cartão real — VAGA ESCOLHIDA NO ENVIO: Negociador',
    txtCelso.includes('🎯 VAGA ESCOLHIDA NO ENVIO: Negociador'), txtCelso.slice(0, 300));
  check('P3: CELSO no cartão real — experiência do currículo rotulada e separada',
    txtCelso.includes('Área profissional (do currículo):') && txtCelso.includes('Atendimento e Call Center'), txtCelso.slice(0, 300));
  check('P4: CELSO no cartão real — NENHUM rótulo ambíguo sobrou',
    !txtCelso.includes('Área pretendida') && !txtCelso.includes('Vaga pretendida') && !txtCelso.includes('Experiência recente'), txtCelso.slice(0, 300));
  await page.$eval('#resultado', (e) => e.scrollIntoView({ block: 'start' }));
  await esperar(300);
  await page.screenshot({ path: path.join(CAPTURAS, 'bateria-celso-390.png') });

  const txtPriscilla = await abrirCartao('38592305');
  check('P5: PRISCILLA no cartão real — VAGA ESCOLHIDA NO ENVIO: Agente de Negociações',
    txtPriscilla.includes('🎯 VAGA ESCOLHIDA NO ENVIO: Agente de negociações'), txtPriscilla.slice(0, 300));
  check('P6: PRISCILLA no cartão real — ÁREA ESCOLHIDA NO ENVIO: Vendas e SEM linha de currículo inventada',
    txtPriscilla.includes('🎯 ÁREA ESCOLHIDA NO ENVIO: Vendas') && !txtPriscilla.includes('Área profissional (do currículo)'), txtPriscilla.slice(0, 300));
  await page.$eval('#resultado', (e) => e.scrollIntoView({ block: 'start' }));
  await esperar(300);
  await page.screenshot({ path: path.join(CAPTURAS, 'bateria-priscilla-390.png') });
  check('P7: página sem erros de JS no caminho inteiro', errors.length === 0, errors.join(' | '));
  await page.close();
} finally {
  await browser.close();
}

console.log(`\n== teste-area-escolhida-envio: ${pass} PASS · ${fail} FAIL ==`);
process.exit(fail ? 1 : 0);
