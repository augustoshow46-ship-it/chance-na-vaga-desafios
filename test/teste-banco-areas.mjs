// Teste do BANCO DE PERGUNTAS POR ÁREA (correção do Augusto, 22 dez 2026):
// ele escolheu VENDAS e não caiu NENHUMA pergunta ligada à área (relações
// com pessoas, falar com o público, comunicação). A mira NÃO é a rodada
// toda da área — entrevistas reais são diversificadas. A mira é:
//   rodada diversificada (vários temas) E com representação garantida da
//   área escolhida ou de temas vizinhos (vendas ⇒ atendimento, cobrança,
//   comércio), NUNCA zero — no mínimo max(2, 30% da rodada).
// Este teste roda a página REAL (Puppeteer) e usa o pickQuestions() dela:
//   A) estrutura do banco ampliado (568 questões, marcas por grupo,
//      sem duplicatas, sem palavras banidas nas novas);
//   B) distribuição: 30 rodadas de Vendas (memória limpa) — todas com
//      >= 2 relacionadas, nenhuma repetida na rodada, >= 4 temas;
//   C) Vendas com memória ACUMULADA (quem participa de novo) — a
//      garantia continua valendo rodada após rodada;
//   D) tamanhos 10 e 15 e dificuldade Desafiador mantêm a garantia;
//   E) outro grupo (Saúde) também recebe a garantia; sem grupo, a
//      rodada roda como sempre rodou.
// Rode: node test/teste-banco-areas.mjs [arquivo.html]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const candidatos = [
  process.argv[2],
  path.join(aqui, '..', 'desafios', 'profissoes.html'),
  path.join(aqui, '..', '..', 'subida-banco-perguntas-22dez', 'profissoes-NOVO.html'),
  path.join(aqui, '..', '..', 'subida-fluxo-novo-22dez', 'work', 'profissoes.html'),
].filter(Boolean).filter((p) => fs.existsSync(p));

let pass = 0, fail = 0;
function ok(cond, label, extra = '') {
  if (cond) { pass++; console.log('PASS', label); }
  else { fail++; console.log('FAIL', label, extra); }
}
ok(candidatos.length > 0, 'profissoes.html localizado para o teste');
if (!candidatos.length) { console.log(`\n== teste-banco-areas: ${pass} PASS, ${fail} FAIL ==`); process.exit(1); }
const file = candidatos[0];
console.log('arquivo sob teste:', file);

const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => { if (!String(e).includes('Failed to fetch')) errors.push(String(e)); });
await page.goto('file://' + file, { waitUntil: 'load', timeout: 60000 });

/* ---------- A) estrutura ---------- */
const est = await page.evaluate(() => {
  const porGrupo = {};
  Object.values(ANM_GRUPOS_Q).forEach((g) => { (Array.isArray(g) ? g : [g]).forEach((x) => { porGrupo[x] = (porGrupo[x] || 0) + 1; }); });
  const textos = BANK.map((q) => q.q.trim().toLowerCase());
  const dup = textos.length - new Set(textos).size;
  const BAN = /jog(?:o|a|ue|uinho)/i;
  const novasBanidas = BANK.slice(310).filter((q) => BAN.test(q.q + ' ' + q.o.join(' ') + ' ' + q.e)).length;
  const porSim = {};
  SIM_BANK.forEach((q) => { porSim[q.a] = (porSim[q.a] || 0) + 1; });
  return { total: BANK.length, marcas: Object.keys(ANM_GRUPOS_Q).length, porGrupo, dup, novasBanidas, simTotal: SIM_BANK.length, porSim };
});
ok(est.total >= 560, 'BANK ampliado tem 560+ questões', 'total=' + est.total);
ok(est.porGrupo.vendas >= 20, 'vendas tem 20+ questões marcadas', 'vendas=' + est.porGrupo.vendas);
const grupos17 = ['vendas', 'cobranca', 'atendimento', 'comercio', 'administracao', 'logistica', 'tecnologia', 'saude', 'financas', 'industria', 'transporte', 'educacao', 'seguranca', 'alimentacao', 'beleza', 'aviacao', 'cuidado'];
ok(grupos17.every((g) => (est.porGrupo[g] || 0) >= 10), 'todos os 17 grupos têm 10+ questões marcadas', JSON.stringify(est.porGrupo));
ok(est.dup === 0, 'nenhum texto de pergunta repetido no banco inteiro', 'dup=' + est.dup);
ok(est.novasBanidas === 0, 'questões novas sem palavras banidas', 'banidas=' + est.novasBanidas);
ok(est.simTotal >= 59 && est.porSim.vendas >= 7, 'SIM_BANK ampliado (59+) e vendas do simulador 7+', 'sim=' + est.simTotal + ' vendas=' + est.porSim.vendas);

/* ---------- motor de rodadas (usa o pickQuestions da própria página) ---------- */
async function rodadas(grupo, count, diff, n, limparEntre) {
  return page.evaluate(({ grupo, count, diff, n, limparEntre }) => {
    const out = [];
    for (let r = 0; r < n; r++) {
      if (limparEntre) window.localStorage.clear();
      if (grupo) window.__ANM_GRUPO_AREA = grupo; else delete window.__ANM_GRUPO_AREA;
      setup.count = count; setup.diff = diff;
      const qs = pickQuestions();
      const idx = qs.map((q) => BANK.findIndex((b) => b.q === q.q));
      const rel = grupo ? idx.filter((i) => anmQuestaoRelacionada(i, grupo)).length : 0;
      const doGrupo = grupo ? idx.filter((i) => anmQuestaoDoGrupo(i, grupo)).length : 0;
      out.push({
        n: qs.length, rel, doGrupo,
        cats: new Set(qs.map((q) => q.cat)).size,
        dup: idx.length - new Set(idx).size,
        idxOk: idx.every((i) => i >= 0),
      });
    }
    return out;
  }, { grupo, count, diff, n, limparEntre });
}
const min = (arr, k) => Math.min(...arr.map((x) => x[k]));

/* ---------- B) Vendas, memória limpa, 30 rodadas de 7 ---------- */
const b = await rodadas('vendas', 7, 'facil', 30, true);
ok(b.every((r) => r.n === 7 && r.idxOk), 'B: toda rodada de Vendas tem 7 questões válidas');
ok(b.every((r) => r.rel >= 2), 'B: TODA rodada de Vendas tem >= 2 relacionadas (vendas/atendimento/cobrança/comércio)', 'mín=' + min(b, 'rel'));
ok(b.every((r) => r.dup === 0), 'B: nenhuma pergunta repetida dentro da rodada');
ok(b.every((r) => r.cats >= 4), 'B: rodada continua DIVERSIFICADA (>= 4 temas por rodada)', 'mín temas=' + min(b, 'cats'));
ok(b.every((r) => r.rel <= 4), 'B: rodada NÃO é dominada pela área (<= 4 relacionadas em 7)', 'máx=' + Math.max(...b.map((r) => r.rel)));
console.log('   B: relacionadas por rodada — mín', min(b, 'rel'), '| máx', Math.max(...b.map((r) => r.rel)), '| do próprio grupo (vendas) — mín', min(b, 'doGrupo'), '| máx', Math.max(...b.map((r) => r.doGrupo)));

/* ---------- C) Vendas, memória acumulada (repete participação) ---------- */
await page.evaluate(() => window.localStorage.clear());
const c = await rodadas('vendas', 7, 'facil', 6, false);
ok(c.every((r) => r.rel >= 2), 'C: com memória acumulada, TODA rodada de Vendas mantém >= 2 relacionadas', 'rels=' + c.map((r) => r.rel).join(','));
ok(c.every((r) => r.dup === 0), 'C: sem repetição dentro de cada rodada');

/* ---------- D) tamanhos e dificuldade ---------- */
const d10 = await rodadas('vendas', 10, 'medio', 10, true);
ok(d10.every((r) => r.rel >= 3), 'D: rodada de 10 (Vendas) tem >= 3 relacionadas', 'mín=' + min(d10, 'rel'));
const d15 = await rodadas('vendas', 15, 'facil', 10, true);
ok(d15.every((r) => r.rel >= 4), 'D: rodada de 15 (Vendas) tem >= 4 relacionadas', 'mín=' + min(d15, 'rel'));
const dd = await rodadas('vendas', 7, 'dificil', 10, true);
ok(dd.every((r) => r.rel >= 2), 'D: no Desafiador, a garantia de Vendas continua', 'mín=' + min(dd, 'rel'));

/* ---------- E) outro grupo + sem grupo ---------- */
const e1 = await rodadas('saude', 7, 'facil', 20, true);
ok(e1.every((r) => r.rel >= 2), 'E: TODA rodada de Saúde tem >= 2 relacionadas (saúde/cuidado/atendimento)', 'mín=' + min(e1, 'rel'));
const e2 = await rodadas(null, 7, 'facil', 5, true);
ok(e2.every((r) => r.n === 7 && r.dup === 0), 'E: sem área escolhida, a rodada roda normal (7 questões, sem repetição)');

ok(errors.length === 0, 'página sem erros de script', errors.join(' | '));
await browser.close();
console.log(`\n== teste-banco-areas: ${pass} PASS, ${fail} FAIL ==`);
process.exit(fail ? 1 : 0);
