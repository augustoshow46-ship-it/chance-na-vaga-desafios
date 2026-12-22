// Teste LOCAL da IMPORTAÇÃO EM ESCALA (item 21 de painel/index.html) —
// pedido do Augusto em 22 dez 2026, 02:53: a Aline tem lotes de 1.000 a
// 5.000 currículos e importar de 50 em 50 não serve. A aba de
// Importados passou a aceitar até 5.000 arquivos por operação, em FILA
// (um arquivo por requisição, como sempre foi), com barra de progresso,
// contadores ao vivo (guardados × repetidos × recusados), PAUSAR/
// RETOMAR e relatório do lote (na tela + download).
// O que este teste prova, dirigindo a PÁGINA REAL (jsdom) com a API
// dublada no fetch:
// 1) LOTE GRANDE: 300 arquivos fictícios em sequência — 240 únicos,
//    40 repetidos pelo CONTEÚDO (nomes diferentes) e 20 inválidos —
//    termina com os contadores exatos (240/40/20), barra em 300/300,
//    linha de fim do lote no relatório e a série IMP do dublê sem
//    buracos (repetido/recusado NÃO consome número);
// 2) PAUSAR/RETOMAR: no meio de um lote de 60, o botão Pausar para a
//    fila (nenhuma requisição a mais) e o Retomar continua do ponto
//    exato até concluir os 60;
// 3) SESSÃO CAÍDA NO MEIO: quando a API passa a responder o erro de
//    diretoria (403), a fila PAUSA SOZINHA naquele arquivo — ele NÃO é
//    contado como recusado — e, com a sessão de volta, o Retomar
//    refaz o arquivo e conclui o lote sem perder nem duplicar nada;
// 4) GUARDAS DE FONTE: teto de 5.000 por operação, texto da tela
//    explicando a fila/pausa/retomada e os botões presentes.
// TUDO fictício. Precisa do jsdom (~/workspace/tools/harness).
// Rode: node test/teste-importacao-escala.mjs
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let JSDOM;
try {
  ({ JSDOM } = require('jsdom'));
} catch {
  ({ JSDOM } = require('/home/hatch/workspace/tools/harness/node_modules/jsdom'));
}

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
async function esperarAte(fn, limiteMs, rotulo) {
  const t0 = Date.now();
  while (Date.now() - t0 < limiteMs) {
    if (fn()) return true;
    await esperar(100);
  }
  throw new Error(`tempo esgotado esperando: ${rotulo}`);
}

// Dublê da API: guarda por CONTEÚDO (como a trava real), série IMP
// sequencial só pros guardados, recusa "formato" pros nomes com
// 'invalido' e — quando ligado — erro de diretoria a partir da
// chamada N (pra provar a pausa automática da sessão caída).
function novoDuble(opcoes = {}) {
  const vistos = new Map();
  let seq = 0;
  const d = {
    chamadas: 0,
    codigos: [],
    async fetch(url, opts) {
      const body = JSON.parse((opts && opts.body) || '{}');
      let data = { ok: true };
      if (body.action === 'importCurriculos') {
        d.chamadas++;
        if (opcoes.atrasoMs) await esperar(opcoes.atrasoMs);
        if (opcoes.falharDiretoriaAPartirDe && d.chamadas >= opcoes.falharDiretoriaAPartirDe && !opcoes.sessaoVoltou) {
          return { ok: false, status: 403, json: async () => ({ error: 'Ação do nível diretoria: identifique-se com cargo de diretoria e desbloqueie com a sua segunda senha (8 dígitos) nesta sessão para liberar.' }) };
        }
        const a = (body.arquivos || [])[0] || {};
        const nome = String(a.nomeArquivo || '');
        const conteudo = Buffer.from(String(a.arquivoBase64 || ''), 'base64').toString('utf-8');
        if (nome.includes('invalido')) {
          data = { ok: true, resultados: [{ nomeArquivo: nome, ok: false, erro: 'formato', mensagem: 'Formato não aceito aqui. Importe PDF, Word (DOC ou DOCX) ou foto do currículo (JPG ou PNG).' }] };
        } else if (vistos.has(conteudo)) {
          const cod = vistos.get(conteudo);
          data = { ok: true, resultados: [{ nomeArquivo: nome, ok: false, erro: 'repetido', codigo: cod, mensagem: `Repetido — este arquivo já foi importado como ${cod}. Não foi guardado de novo.` }] };
        } else {
          seq++;
          const cod = `IMP-${String(seq).padStart(4, '0')}`;
          vistos.set(conteudo, cod);
          d.codigos.push(cod);
          data = { ok: true, resultados: [{ nomeArquivo: nome, ok: true, codigo: cod, rotulo: '🟢 Em ordem' }] };
        }
      }
      if (body.action === 'listCurriculosImportados') {
        data = { ok: true, itens: [], contadores: { importados: 0, varridos: 0, verdes: 0, amarelos: 0, orientar: 0, fotos: 0, naoLidos: 0 } };
      }
      return { ok: true, status: 200, json: async () => data };
    },
  };
  return d;
}

function montarPainel(duble) {
  const html = readFileSync(new URL('../painel/index.html', import.meta.url), 'utf-8');
  return new JSDOM(html, {
    url: 'https://desafios.chancenavaga.com.br/painel/',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    beforeParse(window) {
      window.Element.prototype.scrollIntoView = function () {};
      window.fetch = duble.fetch;
    },
  });
}
function porArquivos(window, files) {
  const input = window.document.getElementById('imp-arquivos');
  Object.defineProperty(input, 'files', { value: files, configurable: true });
}
const arquivo = (window, nome, conteudo) => new window.File([conteudo], nome, { type: 'application/pdf' });
const contadores = (window) => window.document.getElementById('imp-contadores-lote').textContent;

// ---------- 4) guardas de fonte ----------
{
  const html = readFileSync(new URL('../painel/index.html', import.meta.url), 'utf-8');
  check('fonte: teto da operação é 5.000 arquivos', /const IMP_LOTE_MAX = 5000;/.test(html));
  check('fonte: a tela explica "até 5.000 por operação"', html.includes('até 5.000 por operação'));
  check('fonte: a tela explica pausar/retomar e a retomada sem duplicar', html.includes('pausar e retomar') && html.includes('não entra duas vezes'));
  check('fonte: botões Pausar, Retomar e Baixar relatório existem', ['btn-imp-pausar', 'btn-imp-retomar', 'btn-imp-relatorio'].every((id) => html.includes(`id="${id}"`)));
  check('fonte: barra de progresso e contadores do lote existem', html.includes('id="imp-contadores-lote"') && html.includes('impProcessarFila'));
}

// ---------- 1) lote grande: 300 arquivos (240 únicos + 40 repetidos + 20 inválidos) ----------
{
  const duble = novoDuble();
  const dom = montarPainel(duble);
  const { window } = dom;
  const { document } = window;
  const files = [];
  for (let i = 1; i <= 240; i++) files.push(arquivo(window, `curriculo-${String(i).padStart(3, '0')}.pdf`, `CV UNICO NUMERO ${i}`));
  for (let i = 1; i <= 40; i++) files.push(arquivo(window, `copia-${String(i).padStart(3, '0')}.pdf`, `CV UNICO NUMERO ${i}`)); // mesmo conteúdo, outro nome
  for (let i = 1; i <= 20; i++) files.push(arquivo(window, `invalido-${String(i).padStart(2, '0')}.pdf`, `LIXO ${i}`));
  porArquivos(window, files);
  document.getElementById('btn-importar').click();
  await esperarAte(() => document.getElementById('imp-resultado').textContent.includes('Fim do lote'), 90000, 'fim do lote de 300');
  const cont = contadores(window);
  check('lote 300: guardados = 240', cont.includes('Guardados: 240'), cont);
  check('lote 300: repetidos = 40 (contados à parte dos recusados)', cont.includes('Repetidos: 40'), cont);
  check('lote 300: recusados = 20 (só os inválidos)', cont.includes('Recusados: 20'), cont);
  const barra = document.querySelector('#imp-progresso progress');
  check('lote 300: barra de progresso em 300/300', barra && barra.value === 300 && barra.max === 300, barra ? `${barra.value}/${barra.max}` : 'sem barra');
  check('lote 300: uma requisição por arquivo (300 chamadas)', duble.chamadas === 300, `chamadas=${duble.chamadas}`);
  check('lote 300: série IMP sem buracos (IMP-0001..IMP-0240)', duble.codigos.length === 240 && duble.codigos[0] === 'IMP-0001' && duble.codigos[239] === 'IMP-0240');
  const rel = document.getElementById('imp-resultado').textContent;
  check('lote 300: relatório tem linha de repetido com o IMP original', rel.includes('🔁') && rel.includes('já foi importado como IMP-'));
  check('lote 300: relatório tem linha de recusado com o motivo', rel.includes('❌') && rel.includes('Formato não aceito'));
  check('lote 300: relatório fecha com o resumo do lote', rel.includes('Fim do lote: 240 guardado(s), 40 repetido(s), 20 recusado(s)'));
  check('lote 300: botão de baixar o relatório ficou visível', !document.getElementById('btn-imp-relatorio').classList.contains('escondido'));
  dom.window.close();
}

// ---------- 2) pausar e retomar no meio do lote ----------
{
  const duble = novoDuble({ atrasoMs: 20 });
  const dom = montarPainel(duble);
  const { window } = dom;
  const { document } = window;
  const files = [];
  for (let i = 1; i <= 60; i++) files.push(arquivo(window, `lote2-${String(i).padStart(2, '0')}.pdf`, `CV LOTE DOIS ${i}`));
  porArquivos(window, files);
  document.getElementById('btn-importar').click();
  await esperarAte(() => duble.chamadas >= 8, 15000, 'fila andando');
  document.getElementById('btn-imp-pausar').click();
  await esperar(250); // o arquivo em voo termina; a fila para no próximo
  const chamadasPausado = duble.chamadas;
  await esperar(400);
  check('pausar: a fila parou (nenhuma requisição a mais)', duble.chamadas === chamadasPausado, `${chamadasPausado} -> ${duble.chamadas}`);
  check('pausar: o botão Retomar apareceu', !document.getElementById('btn-imp-retomar').classList.contains('escondido'));
  check('pausar: o progresso avisa que está pausado', document.getElementById('imp-progresso').textContent.includes('pausada'));
  document.getElementById('btn-imp-retomar').click();
  await esperarAte(() => document.getElementById('imp-resultado').textContent.includes('Fim do lote'), 30000, 'fim do lote de 60');
  check('retomar: concluiu os 60 sem repetir requisição', duble.chamadas === 60, `chamadas=${duble.chamadas}`);
  check('retomar: guardados = 60', contadores(window).includes('Guardados: 60'), contadores(window));
  dom.window.close();
}

// ---------- 3) sessão cai no meio: pausa automática e retomada limpa ----------
{
  const opcoes = { falharDiretoriaAPartirDe: 5, sessaoVoltou: false };
  const duble = novoDuble(opcoes);
  const dom = montarPainel(duble);
  const { window } = dom;
  const { document } = window;
  const files = [];
  for (let i = 1; i <= 30; i++) files.push(arquivo(window, `lote3-${String(i).padStart(2, '0')}.pdf`, `CV LOTE TRES ${i}`));
  porArquivos(window, files);
  document.getElementById('btn-importar').click();
  await esperarAte(() => document.getElementById('imp-progresso').textContent.includes('pausou sozinha'), 30000, 'pausa automática');
  const cont = contadores(window);
  check('sessão caiu: 4 guardados antes da queda', cont.includes('Guardados: 4'), cont);
  check('sessão caiu: o arquivo da queda NÃO virou recusado', cont.includes('Recusados: 0'), cont);
  check('sessão caiu: o botão Retomar apareceu', !document.getElementById('btn-imp-retomar').classList.contains('escondido'));
  opcoes.sessaoVoltou = true;
  document.getElementById('btn-imp-retomar').click();
  await esperarAte(() => document.getElementById('imp-resultado').textContent.includes('Fim do lote'), 30000, 'fim do lote de 30');
  const cont2 = contadores(window);
  check('sessão voltou: lote concluiu com os 30 guardados', cont2.includes('Guardados: 30'), cont2);
  check('sessão voltou: nenhum recusado nem repetido no fim', cont2.includes('Recusados: 0') && cont2.includes('Repetidos: 0'), cont2);
  check('sessão voltou: o arquivo da queda foi refeito (31 chamadas)', duble.chamadas === 31, `chamadas=${duble.chamadas}`);
  dom.window.close();
}

console.log(`\n== teste-importacao-escala: ${pass} PASS, ${fail} FAIL ==`);
process.exit(fail ? 1 : 0);
