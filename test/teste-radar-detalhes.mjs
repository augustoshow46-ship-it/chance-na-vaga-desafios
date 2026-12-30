// TESTE — BLITZ DO RADAR (30 dez 2026): os "Ver detalhes" das
// oportunidades abrem UM por vez sem o ping-pong que fechava os dois
// (reclamação do Augusto: "abre uma, não abre a outra, tudo travado"),
// e o cartão mostra as Oportunidades do Dia COM A DATA ESCRITA.
// Roda no pacote local com Chromium de verdade (desktop 1280 e
// celular 390): clica nos detalhes em sequência, no "veja as outras",
// no filtro, na busca do cartão Vagas e nos cartões vizinhos.
// Uso: node test/teste-radar-detalhes.mjs
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';

const ARQ = process.env.ARQ || 'file:///home/hatch/workspace/goals/desafio-das-profiss-es-launch/hidden_files/painel-dominio-pacote/desafios/profissoes.html';
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(cond, nome) { if (cond) { pass++; console.log('PASS', nome); } else { fail++; console.log('FAIL', nome); } }

const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });

async function cenario(largura, altura, rotulo) {
  const page = await browser.newPage();
  const erros = [];
  page.on('pageerror', (e) => erros.push(e.message));
  await page.setViewport({ width: largura, height: altura });
  await page.goto(ARQ, { waitUntil: 'load' });
  await esperar(600);
  const vis = (id) => page.evaluate((i) => !document.getElementById(i).hidden, id);
  const aria = (id) => page.evaluate((i) => document.querySelector(`[data-od-alvo="${i}"]`).getAttribute('aria-expanded'), id);

  await page.click('[data-v2-cartao="radar"]');
  await esperar(400);
  ok(await page.evaluate(() => !document.getElementById('v2-c-radar').hidden), `${rotulo}: cartão Radar abre`);

  // conteúdo do dia, com data escrita
  const conteudo = await page.evaluate(() => {
    const s = document.getElementById('oportunidadesHoje');
    return {
      texto: s.textContent,
      vagas: s.querySelectorAll('article.od-vaga:not(.od-vaga-chance)').length,
      hrefs: Array.from(s.querySelectorAll('a.od-btn')).map((a) => a.getAttribute('href')),
    };
  });
  ok(conteudo.texto.includes('30 de dezembro de 2026'), `${rotulo}: data escrita no cartão`);
  ok(conteudo.vagas === 3, `${rotulo}: exatamente 3 oportunidades do dia`);
  ok(conteudo.texto.includes('1.200') && conteudo.texto.includes('562') && conteudo.texto.includes('2.000'), `${rotulo}: Cate 1.200 + Ypê 562 + PM-SP 2.000`);
  ok(!conteudo.texto.includes('Jandira') && !conteudo.texto.includes('Seleção presencial: 28 e 29/12'), `${rotulo}: acúmulo velho e item vencido fora`);
  ok(conteudo.hrefs.includes('https://www.cate.prefeitura.sp.gov.br') && conteudo.hrefs.includes('https://www.carreirasype.gupy.io') && conteudo.hrefs.includes('https://www.vunesp.com.br'), `${rotulo}: links oficiais do dia`);

  // O TESTE DO BUG: abre um detalhe, depois o outro
  await page.click('[data-od-alvo="od-det-cate"]');
  await esperar(300);
  ok(await vis('od-det-cate'), `${rotulo}: detalhe do Cate abre`);
  await page.click('[data-od-alvo="od-det-pmsp"]');
  await esperar(300);
  ok(await vis('od-det-pmsp'), `${rotulo}: detalhe da PM-SP ABRE com o do Cate aberto (o bug)`);
  ok(!(await vis('od-det-cate')) && (await aria('od-det-cate')) === 'false', `${rotulo}: Cate fecha sozinho (um por vez)`);
  await page.click('[data-od-alvo="od-det-pmsp"]');
  await esperar(300);
  ok(!(await vis('od-det-pmsp')), `${rotulo}: tocar de novo fecha o detalhe`);

  // "veja as outras" + detalhe lá dentro, e a troca cruzada
  await page.evaluate(() => document.querySelector('#v3RadarMais summary').scrollIntoView({ block: 'center' }));
  await page.click('#v3RadarMais summary');
  await esperar(350);
  ok(await page.evaluate(() => document.getElementById('v3RadarMais').open), `${rotulo}: "veja as outras" abre`);
  await page.click('[data-od-alvo="od-det-ype"]');
  await esperar(300);
  ok(await vis('od-det-ype'), `${rotulo}: detalhe da Ypê abre`);
  await page.evaluate(() => document.querySelector('[data-od-alvo="od-det-cate"]').scrollIntoView({ block: 'center' }));
  await page.click('[data-od-alvo="od-det-cate"]');
  await esperar(300);
  ok((await vis('od-det-cate')) && !(await vis('od-det-ype')), `${rotulo}: troca cruzada mais↔destaque sem travar`);

  // filtro
  await page.evaluate(() => document.getElementById('v3RadarFiltro').scrollIntoView({ block: 'center' }));
  await page.type('#v3RadarFiltro', 'soldado');
  await esperar(350);
  const filtrados = await page.evaluate(() => Array.from(document.querySelectorAll('#oportunidadesHoje article.od-vaga:not(.od-vaga-chance)')).filter((a) => a.style.display !== 'none').length);
  ok(filtrados === 1, `${rotulo}: filtro "soldado" deixa só a PM-SP`);
  await page.click('#v3RadarLimpar');
  await esperar(300);
  const todos = await page.evaluate(() => Array.from(document.querySelectorAll('#oportunidadesHoje article.od-vaga:not(.od-vaga-chance)')).filter((a) => a.style.display !== 'none').length);
  ok(todos === 3, `${rotulo}: limpar o filtro mostra as 3 de novo`);

  // vizinhos do acordeão continuam abrindo um por vez
  await page.evaluate(() => window.scrollTo(0, 0));
  for (const chave of ['candidaturas', 'vagas', 'desafio', 'simular', 'profissoes', 'maga', 'como-funciona', 'radar']) {
    await page.click(`[data-v2-cartao="${chave}"]`);
    await esperar(300);
    ok(await page.evaluate((c) => !document.getElementById('v2-c-' + c).hidden, chave), `${rotulo}: cartão vizinho "${chave}" abre`);
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(overflow <= 0, `${rotulo}: sem sobra horizontal`);
  ok(erros.length === 0, `${rotulo}: sem erro de JS (${erros.join(' | ') || 'nenhum'})`);
  await page.close();
}

await cenario(1280, 900, 'desktop');
await cenario(390, 844, 'celular');
await browser.close();
console.log(`\nRESULTADO: ${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
