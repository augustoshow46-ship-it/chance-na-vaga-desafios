// Teste LOCAL da ETAPA 79 — ÁREAS INDICADAS no score interno
// (desenho do Augusto em 28 dez 2026): o motor score-v3 olha os
// últimos ~3 anos de experiência e aponta as áreas em que o
// candidato MAIS ATUOU no período recente ("já foi garçom, já foi
// caminhoneiro, mas os últimos 2 anos ele foi vendedor: indicado
// para vendas, com negociação, cobrança"). Vale sobretudo pros
// IMPORTADOS (sem área declarada), mas sai pra todos.
// Regras: classificação pelas FAMILIAS do motor; nomes de exibição
// = catálogo AREAS_ENVIO (685, participante/index.html) — nada de
// lista paralela; relacionadas só da tabela RELACIONADAS (peso
// >= 0.5, até 2); sem evidência recente = lista vazia e NADA
// aparece. O SCORE NÃO MUDA (prova na base real:
// subida-areas-indicadas-28dez/calibracao/comparar-motores.mjs,
// 397/397 idênticos v2×v3). O candidato NUNCA vê.
// TUDO fictício. Rode: node test/teste-areas-indicadas.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';

const require = createRequire(import.meta.url);
const aqui = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(aqui, '..');
const ARQ = path.join(RAIZ, 'painel', 'index.html');
const html = fs.readFileSync(ARQ, 'utf8');
const versaoJson = fs.readFileSync(path.join(RAIZ, 'painel', 'versao.json'), 'utf8');
const motor = require(path.join(RAIZ, 'api', '_score.js'));
const MES = motor.mesAtualPadrao(); // dez/2026 na época do desenho

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}

// Catálogo oficial de áreas (a taxonomia do projeto).
const htmlPart = fs.readFileSync(path.join(RAIZ, 'participante', 'index.html'), 'utf8');
const mAreas = htmlPart.match(/const AREAS_ENVIO = \[([^\]]*)\];/);
const AREAS_ENVIO = mAreas ? eval('[' + mAreas[1] + ']') : [];

/* ================= MOTOR (api/_score.js) ================= */
check('M1: versão do motor é score-v3 (cache do v2 é invalidado)', motor.VERSAO_MOTOR === 'score-v3', motor.VERSAO_MOTOR);

const ENCHE = 'Atendimento ao público, recebimento de clientes, negociação de valores, fechamento de vendas, contato com clientes por telefone e organização da rotina de trabalho durante todo o expediente, com responsabilidade e pontualidade comprovadas nas empresas por onde passei.';

// O EXEMPLO DO AUGUSTO: garçom (antigo) → caminhoneiro (meio) →
// vendedor (últimos ~3 anos). Indicada = Vendas (+ relacionadas);
// as antigas NÃO viram área indicada.
const cvAugusto = [
  'FULANO TESTE', 'Experiência profissional',
  'Empresa: Restaurante Sabor', 'Cargo: Garçom', 'Período: 02/2015 a 10/2018', ENCHE,
  'Empresa: Transportes Rota', 'Cargo: Motorista de caminhão', 'Período: 01/2019 a 08/2022', ENCHE,
  'Empresa: Loja Vende Mais', 'Cargo: Vendedor', 'Período: 03/2024 a 12/2026', ENCHE,
].join('\n');
const rAug = motor.calcularScore(cvAugusto, '', '', { alvoOverride: { familia: 'motorista', fonte: 'teste' }, mesAtualIdx: MES });
check('M2: exemplo do Augusto — área indicada nº 1 é Vendas, com Cobrança e Negociação nas relacionadas',
  rAug && rAug.areasIndicadas.length >= 1 && rAug.areasIndicadas[0].area === 'Vendas' &&
  rAug.areasIndicadas[0].relacionadas.includes('Cobrança e Negociação'),
  JSON.stringify(rAug && rAug.areasIndicadas));
check('M3: as áreas ANTIGAS (garçom/caminhoneiro) NÃO viram área indicada — só o período recente conta',
  rAug && !rAug.areasIndicadas.some((a) => a.area === 'Motorista e Entregas' || a.area === 'Cozinha e Alimentação'),
  JSON.stringify(rAug && rAug.areasIndicadas));

// Experiência forte, mas TODA fora dos últimos 3 anos: nada.
const cvAntigo = [
  'X TESTE', 'Experiência profissional',
  'Empresa: Clínica Vida', 'Cargo: Técnico de enfermagem', 'Período: 01/2016 a 12/2020', ENCHE, ENCHE,
  'Formação: Curso técnico de enfermagem',
].join('\n');
const rAnt = motor.calcularScore(cvAntigo, '', '', { alvoOverride: { familia: 'saude', fonte: 'teste' }, mesAtualIdx: MES });
check('M4: experiência antiga (fora dos últimos 3 anos) NÃO indica área — lista vazia',
  rAnt && rAnt.score != null && Array.isArray(rAnt.areasIndicadas) && rAnt.areasIndicadas.length === 0,
  JSON.stringify(rAnt && { s: rAnt.score, a: rAnt.areasIndicadas }));

// SEM datas em lugar nenhum: vale a ORDEM da seção de experiência
// (o mais recente costuma vir primeiro no currículo brasileiro).
const cvSemData = [
  'Y TESTE', 'Experiência profissional',
  'Recepcionista na Clínica Boa Vista: atendimento ao público, agendamento de consultas, recepção de pacientes, atendimento telefônico e organização de prontuários durante todo o expediente de trabalho da clínica.',
  'Auxiliar de limpeza em escritório comercial: limpeza e organização de salas, copa e banheiros, recolhimento de lixo e apoio à conservação de todo o ambiente de trabalho do escritório.',
  'Formação: Ensino médio completo',
].join('\n');
const rSD = motor.calcularScore(cvSemData, 'Recepção', '', { mesAtualIdx: MES });
check('M5: sem data nenhuma — a PRIMEIRA experiência da lista vence (Recepção), até 2 áreas',
  rSD && rSD.areasIndicadas.length >= 1 && rSD.areasIndicadas.length <= 2 && rSD.areasIndicadas[0].area === 'Recepção',
  JSON.stringify(rSD && rSD.areasIndicadas));

// Sem evidência nenhuma de área (texto legível, sem cargo/função):
const cvSemEvidencia = [
  'Z TESTE', 'Objetivo: primeiro emprego.',
  'Sou uma pessoa dedicada, pontual, organizada e com muita vontade de aprender coisas novas todos os dias. Tenho facilidade para trabalhar em equipe, gosto de desafios, cumpro prazos, respeito horários e procuro sempre fazer o melhor em qualquer tarefa que recebo, com atenção, capricho e responsabilidade em cada detalhe do meu trabalho diário.',
].join('\n');
const rSE = motor.calcularScore(cvSemEvidencia, 'Recepção', '', { mesAtualIdx: MES });
check('M6: SEM EVIDÊNCIA = lista vazia (nunca chuta área)',
  rSE && Array.isArray(rSE.areasIndicadas) && rSE.areasIndicadas.length === 0,
  JSON.stringify(rSE && rSE.areasIndicadas));

const rLixo = motor.calcularScore('### 12345 ### 98765 ### 13579', 'Recepção', '', { mesAtualIdx: MES });
check('M7: sem leitura = score null e áreas vazias',
  rLixo && rLixo.score === null && Array.isArray(rLixo.areasIndicadas) && rLixo.areasIndicadas.length === 0,
  JSON.stringify(rLixo && { s: rLixo.score }));

/* ================= TAXONOMIA (nada de lista paralela) ================= */
check('T1: catálogo AREAS_ENVIO localizado (685 itens)', AREAS_ENVIO.length >= 600, String(AREAS_ENVIO.length));
const fams = Object.keys(motor.FAMILIAS);
check('T2: TODA família do motor tem nome de exibição no AREA_EXIBICAO',
  fams.every((f) => typeof motor.AREA_EXIBICAO[f] === 'string' && motor.AREA_EXIBICAO[f].length > 0),
  fams.filter((f) => !motor.AREA_EXIBICAO[f]).join(','));
check('T3: TODO nome de exibição existe VERBATIM no catálogo AREAS_ENVIO',
  Object.values(motor.AREA_EXIBICAO).every((nome) => AREAS_ENVIO.includes(nome)),
  Object.values(motor.AREA_EXIBICAO).filter((nome) => !AREAS_ENVIO.includes(nome)).join(' | '));
check('T4: relacionadas só saem da tabela RELACIONADAS do motor (peso >= 0.5) e usam nomes do catálogo',
  fams.every((f) => Object.entries(motor.RELACIONADAS[f] || {}).every(([outra, peso]) =>
    typeof motor.AREA_EXIBICAO[outra] === 'string' && (peso < 0.5 || AREAS_ENVIO.includes(motor.AREA_EXIBICAO[outra])))));
check('T5: tetos — até 2 áreas, até 2 relacionadas por área, relacionada nunca repete área principal',
  [rAug, rSD].every((r) => r && r.areasIndicadas.length <= 2 && r.areasIndicadas.every((a) =>
    a.relacionadas.length <= 2 && !r.areasIndicadas.some((b) => b.area === a.relacionadas[0]))));

/* ================= PÁGINA (estático) ================= */
check('P1: cartão — áreas indicadas vivem no BLOCO DE ÁREA (areaBoxHtml, Etapa 87), lendo ai.areasIndicadas; o bloco de score saiu (Etapa 89)',
  html.includes('function areaBoxHtml') && html.includes('ai.areasIndicadas') && html.includes('Área profissional (do currículo)') &&
  html.includes("function scoreExplicaHtml(sc, ai) { return ''; }"));
check('P2: a LISTA não mudou — scoreColunaHtml/scoreResumoHtml NÃO conhecem areasIndicadas',
  !html.slice(html.indexOf('function scoreColunaHtml'), html.indexOf('function scoreExplicaHtml')).includes('areasIndicadas'));
check('P3: versão 94.8 na página e no versao.json',
  html.includes("var VERSAO_PAINEL = '94.8'") && JSON.parse(versaoJson).versao === '94.8');

/* ============ O CANDIDATO NUNCA VÊ (arquivos dele, estático) ============ */
for (const arq of ['participante/index.html', 'desafios/profissoes.html']) {
  const txt = fs.readFileSync(path.join(RAIZ, arq), 'utf8');
  check(`C1: ${arq} não conhece areasIndicadas/Áreas indicadas`,
    !txt.includes('areasIndicadas') && !txt.includes('Áreas indicadas'));
}

/* ================= NAVEGADOR (helper do cartão) ================= */
function scriptMock() {
  window.fetch = async (url, opts) => {
    let body = {};
    try { body = JSON.parse((opts && opts.body) || '{}'); } catch (e) {}
    const a = body.action || '';
    const R = (obj) => ({ ok: true, status: 200, json: async () => obj, text: async () => JSON.stringify(obj) });
    if (a === 'login') return R({ ok: true, token: 'tok-teste', ident: { nome: 'Augusto Teste', nomeFantasia: 'L A Brasil', cnpj: '' }, label: 'Augusto (admin)' });
    if (a === 'me') return R({ ok: true, ident: { nome: 'Augusto Teste', nomeFantasia: 'L A Brasil', cnpj: '' }, label: 'Augusto (admin)', role: 'admin', temSenhaDiretoria: false, diretoriaDesbloqueada: false, canImportCurriculos: false });
    if (a === 'listParticipants') return R({ ok: true, completos: [], outros: [], soParticiparam: [], soParticiparamTotal: 0 });
    if (a === 'listPendentes') return R({ ok: true, total: 0, itens: [] });
    if (a === 'resumoInicio') return R({ ok: true, contadores: { novos: 0, emAnalise: 0, entrevistas: 0, pendencias: 0 }, serieSemana: { dias: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'], recebidos: [0, 0, 0, 0, 0, 0, 0], avancaram: [0, 0, 0, 0, 0, 0, 0], semana: '28/12 a 03/01' }, filaTotal: 0, fila: [] });
    return R({ ok: true });
  };
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844 });
  await page.evaluateOnNewDocument(scriptMock);
  await page.goto('file://' + ARQ, { waitUntil: 'load' });
  await esperar(400);
  await page.type('#usuario', 'augusto');
  await page.type('#senha', '000000');
  await page.click('#btn-entrar');
  await esperar(1600);
  const res = await page.evaluate(() => {
    // Etapa 87/89: quem mostra as áreas é o BLOCO DE ÁREA
    // (areaBoxHtml, a partir de areaInfo); scoreExplicaHtml é stub.
    const com = areaBoxHtml({ pretendida: 'Recepcionista', areasIndicadas: [{ area: 'Vendas', relacionadas: ['Atendimento e Call Center', 'Cobrança e Negociação'] }], empresasRecentes: [], ultimasEmpresas: [], desencontro: '' });
    const sem = areaBoxHtml({ pretendida: '', areasIndicadas: [], empresasRecentes: [], ultimasEmpresas: [], desencontro: '' });
    return { com, sem, semRolagemX: document.documentElement.scrollWidth <= window.innerWidth + 1 };
  });
  check('N1: cartão COM áreas — o bloco de área mostra a área profissional do currículo (Vendas)',
    res.com.includes('🧰 Área profissional (do currículo)') && res.com.includes('Vendas'),
    res.com.slice(0, 220));
  check('N2: cartão SEM áreas e sem nada — o bloco de área some (sem evidência, nada se mostra)',
    res.sem === '', res.sem.slice(0, 220));
  check('N3: sem rolagem horizontal a 390px', res.semRolagemX);
  await page.close();
} finally {
  await browser.close();
}

console.log(`\nTOTAL: ${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
