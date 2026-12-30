// Teste LOCAL da ETAPA 78 — SCORE DE CARA + GRÁFICO VIVO
// (ordem do Augusto em 28 dez 2026, sobre a prévia aprovada):
// (A) as listas do painel ganham a COLUNA SCORE — rótulo SCORE +
// bolinha GRANDE (40px) + faixa por extenso (faixa verde/dourada/
// rosa/sem leitura) + "indicativo de contratação" — e o RESUMO
// CURTO (5–10 palavras) embaixo do nome; a legenda de cores vai no
// topo das listas; o cartão ganha "Maiores detalhes do perfil" e a
// linha "🏢 Últimas empresas" SÓ quando o extrator tem certeza.
// O motor (api/_score.js, score-v3) emite resumoCurto e
// ultimasEmpresas das MESMAS métricas — o SCORE NÃO MUDA (prova de
// invariância na amostra real: calibracao/comparar-motores.mjs,
// 390/390 idênticos). O candidato NUNCA vê nada disso.
// (B) o gráfico de linhas da abertura RESPIRA: ondulação contínua
// por requestAnimationFrame em volta dos pontos REAIS (valores
// exibidos intactos), pontos pulsando e o selo Ao vivo com brilho;
// prefers-reduced-motion = desenho parado.
// TUDO fictício. Rode: node test/teste-score-de-cara.mjs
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
const MES = motor.mesAtualPadrao();

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}
const conta = (s, t) => s.split(t).length - 1;

/* ================= MOTOR (api/_score.js) ================= */
check('M1: versão do motor é score-v3 (cache antigo é invalidado)', motor.VERSAO_MOTOR === 'score-v3', motor.VERSAO_MOTOR);

// Texto de apoio: o motor só lê currículo "legível" (60+ palavras
// boas) — os currículos sintéticos ganham descrições de verdade.
const ENCHE = 'Atendimento ao público na recepção, agendamento de consultas, organização de prontuários, atendimento telefônico, confirmação de horários, recepção de pacientes e apoio administrativo à equipe da clínica durante todo o expediente de trabalho.';
const cvForte = [
  'MARIA TESTE', 'Objetivo: Recepcionista', '', 'Experiência profissional',
  'Empresa: Clínica Boa Vista', 'Cargo: Recepcionista', 'Período: 03/2023 a 12/2026', ENCHE,
  'Empresa: Hospital Central', 'Cargo: Recepcionista', 'Período: 01/2021 a 02/2023', ENCHE,
  'Formação: Curso de Recepção Hospitalar',
].join('\n');
const rForte = motor.calcularScore(cvForte, 'Recepção', '', { mesAtualIdx: MES });
check('M2: currículo forte ganha score, resumoCurto de 5–10 palavras e empresas ordenadas pela mais recente',
  rForte && rForte.score >= 60 && typeof rForte.resumoCurto === 'string' &&
  rForte.resumoCurto.split(/\s+/).length >= 5 && rForte.resumoCurto.split(/\s+/).length <= 10 &&
  JSON.stringify(rForte.ultimasEmpresas) === JSON.stringify(['Clínica Boa Vista', 'Hospital Central']),
  JSON.stringify(rForte && { s: rForte.score, r: rForte.resumoCurto, e: rForte.ultimasEmpresas }));

const cvPlataforma = [
  'JOÃO TESTE', 'Experiência profissional',
  '02/2017 - Atual charmosa cosméticos', 'Cargo: Auxiliar administrativo', ENCHE,
  '05/2014 - 06/2016', 'Cargo: Auxiliar administrativo', 'Empresa: Papelaria Central Ltda', ENCHE,
].join('\n');
const rPlat = motor.calcularScore(cvPlataforma, 'Administrativo', '', { mesAtualIdx: MES });
check('M3: exportação de plataforma — "período + nome" na linha e "Empresa:" solto, caixa de título aplicada',
  rPlat && rPlat.ultimasEmpresas[0] === 'Charmosa Cosméticos' && rPlat.ultimasEmpresas.includes('Papelaria Central Ltda'),
  JSON.stringify(rPlat && rPlat.ultimasEmpresas));

const cvSemEstrutura = [
  'ANA TESTE', 'Objetivo: trabalhar com atendimento ao público.',
  'Sou uma pessoa dedicada, pontual e com muita vontade de aprender.',
  'Já trabalhei bastante na vida e tenho experiência com pessoas.',
].join('\n');
const rSem = motor.calcularScore(cvSemEstrutura, 'Recepção', '', { mesAtualIdx: MES });
check('M4: SEM CERTEZA = OMITE — texto sem estrutura de empresas devolve lista vazia (nunca inventa)',
  rSem && Array.isArray(rSem.ultimasEmpresas) && rSem.ultimasEmpresas.length === 0,
  JSON.stringify(rSem && rSem.ultimasEmpresas));

const cvPrimeiroEmprego = [
  'LUCAS TESTE', 'Experiência profissional',
  '01/2020 - 02/2020 Primeiro emprego', 'Cargo: Em busca do Primeiro emprego',
].join('\n');
const rPrim = motor.calcularScore(cvPrimeiroEmprego, 'Recepção', '', { mesAtualIdx: MES });
check('M5: "primeiro emprego" NÃO é empresa — a linha some da lista',
  rPrim && !rPrim.ultimasEmpresas.some((e) => /primeiro emprego/i.test(e)),
  JSON.stringify(rPrim && rPrim.ultimasEmpresas));

const rLixo = motor.calcularScore('### 12345 ### 98765 ### 13579', 'Recepção', '', { mesAtualIdx: MES });
check('M6: sem leitura = score null, resumoCurto vazio e empresas vazias (nada inventado)',
  rLixo && rLixo.score === null && rLixo.resumoCurto === '' && Array.isArray(rLixo.ultimasEmpresas) && rLixo.ultimasEmpresas.length === 0,
  JSON.stringify(rLixo && { s: rLixo.score, r: rLixo.resumoCurto }));

const NOMES_M7 = ['Papelaria Alfa', 'Papelaria Beta', 'Papelaria Gama', 'Papelaria Delta', 'Papelaria Ômega'];
const cvMuitas = ['X TESTE', 'Experiência profissional'];
for (let i = 0; i < 5; i++) cvMuitas.push(`Empresa: ${NOMES_M7[i]}`, 'Cargo: Vendedor', `Período: 01/202${i} a 12/202${i}`, ENCHE);
const rMuitas = motor.calcularScore(cvMuitas.join('\n'), 'Vendas', '', { mesAtualIdx: MES });
check('M7: no máximo 3 últimas empresas, da mais recente pra mais antiga',
  rMuitas && rMuitas.ultimasEmpresas.length === 3 && rMuitas.ultimasEmpresas[0] === 'Papelaria Ômega',
  JSON.stringify(rMuitas && rMuitas.ultimasEmpresas));

/* ================= PÁGINA (estático) =================
   ETAPA 89 (30 dez 2026): o Augusto mandou tirar TODA a exibição
   do score ("não quero mais nota nenhuma de score"). Os checks de
   exibição da Etapa 78 viraram checks de AUSÊNCIA: os helpers
   existem como stubs vazios, nenhum texto/classe de score consta
   da página, e as últimas empresas vivem no BLOCO DE ÁREA
   (areaBoxHtml), que não é score e continua no cartão. */
check('P1: helpers de exibição do score existem como stubs vazios (Etapa 89)',
  html.includes("function scoreColunaHtml(sc, classeExtra) { return ''; }") &&
  html.includes("function scoreResumoHtml(sc) { return ''; }") &&
  html.includes("function scoreLegendaHtml() { return ''; }") &&
  html.includes("function bolinhaScoreHtml(sc, opts) { return ''; }"));
check('P2: NENHUM vestígio visual do score — sem bolinha, sem rótulo SCORE, sem faixas, sem indicativo',
  !html.includes('.bolinha-score') && !html.includes('>SCORE</span>') &&
  !html.includes('faixa verde') && !html.includes('faixa dourada') && !html.includes('faixa rosa') &&
  !html.includes('indicativo de contratação') && !html.includes('score-col-ind'));
check('P3: legenda de cores do score FORA da página',
  !html.includes('70–100 forte') && !html.includes('40–69 médio') && !html.includes('0–39 fraco') && !html.includes('score-legenda'));
check('P4: bloco de explicação do score FORA; últimas empresas seguem no BLOCO DE ÁREA (areaBoxHtml)',
  !html.includes('Maiores detalhes do perfil') && html.includes('function areaBoxHtml') && html.includes('🏢 Últimas empresas:'));
check('P5: scoreExplicaHtml é stub vazio (nada de explicação de score no cartão)',
  html.includes("function scoreExplicaHtml(sc, ai) { return ''; }"));
check('P6: gráfico VIVO — respiração por rAF + brilho do selo; sem a oscilação antiga',
  html.includes('function grafRespirar') && html.includes('function grafIniciarRespiracao') &&
  html.includes('@keyframes graf78brilho') && !html.includes('graf-oscila'));
check('P7: versão 93.0 na página e no versao.json',
  html.includes("var VERSAO_PAINEL = '93.0'") && JSON.parse(versaoJson).versao === '93.0');

/* ============ O CANDIDATO NUNCA VÊ (arquivos dele, estático) ============ */
for (const arq of ['participante/index.html', 'desafios/profissoes.html']) {
  const txt = fs.readFileSync(path.join(RAIZ, arq), 'utf8');
  check(`C1: ${arq} não conhece resumoCurto/ultimasEmpresas/scoreColunaHtml`,
    !txt.includes('resumoCurto') && !txt.includes('ultimasEmpresas') && !txt.includes('scoreColunaHtml'));
}

/* ================= NAVEGADOR (API simulada) ================= */
function scriptMock() {
  window.__apiLog = [];
  const filaMock = [
    { codigo: '90000001', nome: 'Fila Teste 1', area: 'Administrativo', vaga: 'Analista administrativo', recebidoRotulo: '28/12 · 08:01', ts: 1766000000000, scoreCandidato: { score: 74, explicacao: 'Score 74: experiência direta recente.', resumoCurto: '3 anos de administrativo recentes · formação superior na área', ultimasEmpresas: ['Câmara Municipal de Salvador', 'Soluções Terceirizadas'] } },
    { codigo: '90000002', nome: 'Fila Teste 2', area: 'Vendas', vaga: 'Vendedor', recebidoRotulo: '28/12 · 08:02', ts: 1766000060000, scoreCandidato: { score: 38, explicacao: 'Score 38.', resumoCurto: 'menção a vendas sem data', ultimasEmpresas: [] } },
    { codigo: '90000003', nome: 'Fila Teste 3', area: 'TI', vaga: 'Analista', recebidoRotulo: '28/12 · 08:03', ts: 1766000120000, scoreCandidato: { score: null, explicacao: '', resumoCurto: '', ultimasEmpresas: [] } },
  ];
  window.fetch = async (url, opts) => {
    let body = {};
    try { body = JSON.parse((opts && opts.body) || '{}'); } catch (e) {}
    const a = body.action || '';
    window.__apiLog.push(a);
    const R = (obj) => ({ ok: true, status: 200, json: async () => obj, text: async () => JSON.stringify(obj) });
    if (a === 'login') return R({ ok: true, token: 'tok-teste', ident: { nome: 'Augusto Teste', nomeFantasia: 'L A Brasil', cnpj: '' }, label: 'Augusto (admin)' });
    if (a === 'me') return R({ ok: true, ident: { nome: 'Augusto Teste', nomeFantasia: 'L A Brasil', cnpj: '' }, label: 'Augusto (admin)', role: 'admin', temSenhaDiretoria: false, diretoriaDesbloqueada: false, canImportCurriculos: false });
    if (a === 'listParticipants') return R({ ok: true, completos: [], outros: [], soParticiparam: [], soParticiparamTotal: 0 });
    if (a === 'listPendentes') return R({ ok: true, total: 0, itens: [] });
    if (a === 'resumoInicio') return R({ ok: true, contadores: { novos: 3, emAnalise: 14, entrevistas: 0, pendencias: 0 }, serieSemana: { dias: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'], recebidos: [3, 5, 2, 6, 4, 1, 0], avancaram: [1, 2, 0, 3, 2, 0, 0], semana: '28/12 a 03/01' }, filaTotal: 3, fila: filaMock });
    return R({ ok: true });
  };
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
async function novaPagina(reduzir) {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844 });
  await page.evaluateOnNewDocument(scriptMock);
  if (reduzir) await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.goto('file://' + ARQ, { waitUntil: 'load' });
  await esperar(400);
  await page.type('#usuario', 'augusto');
  await page.type('#senha', '000000');
  await page.click('#btn-entrar');
  await esperar(1600);
  return page;
}
try {
  const page = await novaPagina(false);
  const fila = await page.evaluate(() => {
    const itens = [...document.querySelectorAll('.fila-item')];
    const ler = (it) => {
      if (!it) return null;
      const b = it.querySelector('.bolinha-score');
      const r = b ? b.getBoundingClientRect() : null;
      return {
        bolinha: b ? b.textContent : null, largura: r ? Math.round(r.width) : 0,
        rotulo: (it.querySelector('.score-col-rot') || {}).textContent || '',
        faixa: (it.querySelector('.score-col-faixa') || {}).textContent || '',
        indicativo: !!it.querySelector('.score-col-ind'),
        resumo: (it.querySelector('.score-resumo') || {}).textContent || '',
      };
    };
    return {
      legenda: !!document.querySelector('#fila-lista .score-legenda'),
      forte: ler(itens[0]), fraca: ler(itens[1]), sem: ler(itens[2]),
      semRolagemX: document.documentElement.scrollWidth <= window.innerWidth + 1,
    };
  });
  check('N1: fila (Etapa 89) — SEM legenda de cores e sem rolagem horizontal', !fila.legenda && fila.semRolagemX, JSON.stringify(fila));
  check('N2: Etapa 89 — mesmo com score 74 vindo da API, a linha NÃO mostra bolinha, rótulo, faixa, indicativo nem resumo',
    fila.forte && fila.forte.bolinha === null && fila.forte.rotulo === '' && fila.forte.faixa === '' &&
    !fila.forte.indicativo && fila.forte.resumo === '',
    JSON.stringify(fila.forte));
  check('N3: Etapa 89 — score 38 na API também NÃO aparece na linha',
    fila.fraca && fila.fraca.bolinha === null && fila.fraca.faixa === '' && !fila.fraca.indicativo && fila.fraca.resumo === '',
    JSON.stringify(fila.fraca));
  check('N4: Etapa 89 — sem leitura: nada de bolinha "—" nem texto de faixa',
    fila.sem && fila.sem.bolinha === null && fila.sem.faixa === '' && !fila.sem.indicativo && fila.sem.resumo === '',
    JSON.stringify(fila.sem));
  const detalhe = await page.evaluate(() => {
    const com = scoreExplicaHtml({ score: 74, explicacao: 'Score 74: experiência direta.', ultimasEmpresas: ['Empresa A', 'Empresa B'] });
    const sem = scoreExplicaHtml({ score: 50, explicacao: 'Score 50.', ultimasEmpresas: [] });
    return { com, sem, temAreaBox: typeof areaBoxHtml === 'function', temAtividades: typeof atividadesHtml === 'function' };
  });
  check('N5: Etapa 89 — scoreExplicaHtml devolve vazio (sem bloco de score no cartão)',
    detalhe.com === '' && detalhe.sem === '', JSON.stringify(detalhe).slice(0, 160));
  check('N6: Etapa 89 — BLOCO DE ÁREA e PARTICIPAÇÃO seguem vivos no cartão (não são score)',
    detalhe.temAreaBox && detalhe.temAtividades, JSON.stringify(detalhe));
  // Gráfico vivo: o caminho da linha MUDA com o tempo (respiração),
  // mas os valores exibidos seguem exatamente os reais.
  const g1 = await page.evaluate(() => ({
    d: document.querySelector('.graf-linha-rec').getAttribute('d'),
    rec: document.getElementById('grafico-linhas').getAttribute('data-rec'),
    av: document.getElementById('grafico-linhas').getAttribute('data-av'),
    pontos: document.querySelectorAll('#grafico-linhas .graf-ponto').length,
  }));
  await esperar(800);
  const g2 = await page.evaluate(() => document.querySelector('.graf-linha-rec').getAttribute('d'));
  check('N7: GRÁFICO VIVO — a linha se move sozinha (d muda) com os valores reais intactos (rec/av/pontos)',
    g1.d !== g2 && g1.rec === '3,5,2,6,4,1,0' && g1.av === '1,2,0,3,2,0,0' && g1.pontos === 21,
    `mudou=${g1.d !== g2} rec=${g1.rec} av=${g1.av} pontos=${g1.pontos}`);
  await page.close();

  const pageRM = await novaPagina(true);
  const r1 = await pageRM.evaluate(() => document.querySelector('.graf-linha-rec').getAttribute('d'));
  await esperar(800);
  const r2 = await pageRM.evaluate(() => ({
    d: document.querySelector('.graf-linha-rec').getAttribute('d'),
    rec: document.getElementById('grafico-linhas').getAttribute('data-rec'),
  }));
  check('N8: reduced-motion — gráfico PARADO (d igual) e valores reais desenhados',
    r1 === r2.d && r2.rec === '3,5,2,6,4,1,0' && (r1 || '').length > 100,
    `igual=${r1 === r2.d} rec=${r2.rec}`);
  await pageRM.close();
} finally {
  await browser.close();
}

console.log(`\nTOTAL: ${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
