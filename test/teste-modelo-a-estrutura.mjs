// Teste-guarda da ESTRUTURA DO MODELO A (Etapa 29-CORREÇÃO, 22 dez 2026).
// O Augusto aprovou nas prévias do estudo GPT o LAYOUT REORGANIZADO —
// e reprovou a Etapa 29, que só trocava cores. Este teste trava a
// ESTRUTURA aprovada, página por página:
//   PROFISSÕES: (ATUALIZADO na Etapa 51 — Correção V3, 25 dez 2026,
//     ordem do Augusto) o painel de 8 cartões SUBSTITUI a estrutura
//     antiga: faixa de envio duplicada e título "Tudo o mais,
//     organizado" fora; o cartão do desafio (com o Começar) mora
//     DENTRO do cartão Desafio do painel; os colchetes moram nos
//     cartões correspondentes; o ALERTA segue depois da expansão.
//   PARTICIPANTE (?ir=enviar): os Passos 1–4 moram num cartão ÚNICO
//     (#env-cartao-unico, verde), na ordem, com o cabeçalho da prévia;
//     o botão de concluir segue dentro dele, com o texto de sempre.
//   PAINEL (servidor local, dados fictícios): cartão ÚNICO de pesquisa
//     — nome/celular/código lado a lado e UM botão Pesquisar VISÍVEL
//     que despacha para a busca certa (prova real: acha pelo celular,
//     pelo código e pelo nome); os botões originais seguem na
//     página (ids e handlers) fora da vista; a lateral traz as abas de
//     sempre (Quarentena/Admin escondidos para quem não pode ver);
//     a aba de currículos abre com o cartão de currículos
//     recepcionados e os Filtros rotulados. (ETAPA 53, 25 dez 2026:
//     o cartão "Pesquisar por proximidade" — a busca por CEP com
//     raio e mapa, motor e ids intactos — MUDOU para a aba de
//     consulta, logo depois do "Pesquisar candidato", por pedido do
//     Augusto: o CEP mora na MESMA área das outras pesquisas.)
// Rode: node test/teste-modelo-a-estrutura.mjs
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = 'teste-estrutura-modelo-a';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const pacote = path.join(aqui, '..');
const arqProfissoes = path.join(pacote, 'desafios', 'profissoes.html');
const arqParticipante = path.join(pacote, 'participante', 'index.html');
const arqPainel = path.join(pacote, 'painel', 'index.html');

let pass = 0, fail = 0;
function ok(cond, label, extra = '') {
  if (cond) { pass++; console.log('PASS', label); }
  else { fail++; console.log('FAIL', label, extra); }
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const depoisDe = (a, b) => !!(a && b && (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING));

const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
async function paginaStub(file, query = '') {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => { if (!String(e).includes('Failed to fetch')) errors.push(String(e)); });
  await page.evaluateOnNewDocument(() => {
    window.fetch = async () => ({ ok: true, status: 200, json: async () => ({ ok: true }), text: async () => '{}' });
  });
  await page.goto('file://' + file + query, { waitUntil: 'load' });
  await esperar(500);
  return { page, errors };
}

/* ================= PROFISSÕES ================= */
{
  const { page, errors } = await paginaStub(arqProfissoes);
  const info = await page.evaluate(() => {
    const depoisDe = (a, b) => !!(a && b && (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING));
    // ETAPA 51 — CORREÇÃO V3 (25 dez 2026, ordem do Augusto): o
    // painel de 8 cartões SUBSTITUI a estrutura antiga — a faixa de
    // envio duplicada e o título "Tudo o mais, organizado" saíram; o
    // cartão do desafio (com o Começar) mora DENTRO do cartão Desafio
    // do painel, e os colchetes moram nos cartões correspondentes.
    const card = document.getElementById('cardInicio');
    const conteudoDesafio = document.getElementById('v2-c-desafio');
    const btn = document.getElementById('btnStart');
    let btnVisivel = false;
    if (btn && conteudoDesafio) {
      document.getElementById('v2Expansao').hidden = false;
      conteudoDesafio.hidden = false;
      const r = btn.getBoundingClientRect();
      btnVisivel = r.height > 0;
      conteudoDesafio.hidden = true;
      document.getElementById('v2Expansao').hidden = true;
    }
    return {
      semFaixaDuplicada: !document.querySelector('.faixa-curriculo'),
      semTituloAntigo: !document.querySelector('.secao-organizada'),
      cartaoDentroDoPainel: !!conteudoDesafio && conteudoDesafio.contains(card),
      foldsNosCartoes: document.getElementById('v2-c-como-funciona').contains(document.getElementById('foldComoFunciona'))
        && document.getElementById('v2-c-profissoes').contains(document.getElementById('foldFuturo'))
        && depoisDe(document.getElementById('v2Expansao'), document.getElementById('alertaBox')),
      btnVisivel,
    };
  });
  ok(info.semFaixaDuplicada, 'D1 PROFISSÕES (ETAPA 51): a faixa de envio duplicada saiu — o envio vive no botão verde do topo do painel');
  ok(info.semTituloAntigo && info.cartaoDentroDoPainel, 'D2 PROFISSÕES (ETAPA 51): sem o título antigo; o cartão do desafio mora DENTRO do cartão Desafio das Profissões');
  ok(info.foldsNosCartoes, 'D3 PROFISSÕES (ETAPA 51): colchetes redistribuídos pros cartões correspondentes; o ALERTA segue depois da expansão');
  ok(info.btnVisivel, 'D4 PROFISSÕES (ETAPA 51): botão "Começar o desafio" aparece ao abrir o cartão Desafio');
  ok(errors.length === 0, 'D5 PROFISSÕES: zero erros de JS', errors.join(' | '));
  await page.close();
}

/* ================= PARTICIPANTE — ENVIO ================= */
{
  const { page, errors } = await paginaStub(arqParticipante, '?ir=enviar');
  const info = await page.evaluate(() => {
    const depoisDe = (a, b) => !!(a && b && (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING));
    const unico = document.getElementById('env-cartao-unico');
    const passos = ['env-passo1', 'env-passo2', 'env-passo3', 'env-passo4'].map((i) => document.getElementById(i));
    const btn = document.getElementById('env-btn-concluir');
    return {
      unicoExiste: !!unico,
      titulo: (document.querySelector('#env-cartao-unico .env-titulo') || {}).textContent || '',
      sub: (document.querySelector('#env-cartao-unico .env-sub') || {}).textContent || '',
      todosDentro: !!unico && passos.every((el) => el && unico.contains(el)),
      ordem: !!unico && passos.every((el, i) => i === 0 || depoisDe(passos[i - 1], el)),
      btnDentro: !!unico && !!btn && unico.contains(btn),
      btnTexto: btn ? btn.textContent : '',
      telaVisivel: !document.getElementById('tela-envio').classList.contains('escondido'),
    };
  });
  ok(info.unicoExiste, 'A1 PARTICIPANTE: cartão único do envio existe');
  ok(info.titulo.includes('Envie seu currículo gratuitamente') && info.sub.includes('Sem custo em nenhuma etapa'), 'A2 PARTICIPANTE: cabeçalho do cartão é o da prévia aprovada', info.titulo);
  ok(info.todosDentro && info.ordem, 'A3 PARTICIPANTE: Passos 1–4 dentro do cartão único, na ordem');
  ok(info.btnDentro && info.btnTexto.includes('Enviar agora'), 'A4 PARTICIPANTE: botão de concluir dentro do cartão, com o texto de sempre');
  ok(info.telaVisivel, 'A5 PARTICIPANTE: tela de envio visível com ?ir=enviar');
  ok(errors.length === 0, 'A6 PARTICIPANTE: zero erros de JS', errors.join(' | '));
  await page.close();
}

/* ================= PAINEL — servidor local ================= */
const require = createRequire(import.meta.url);
const panelHandler = require(path.join(pacote, 'api', 'panel.js'));
const partHandler = require(path.join(pacote, 'api', 'participante.js'));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.css': 'text/css' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/panel' || url.pathname === '/api/participante') {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      try { req.body = raw ? JSON.parse(raw) : {}; } catch { req.body = {}; }
      req.query = Object.fromEntries(url.searchParams);
      (url.pathname === '/api/panel' ? panelHandler : partHandler)(req, res);
    });
    return;
  }
  let p = url.pathname === '/' ? '/painel/' : url.pathname;
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(pacote, p);
  if (!file.startsWith(pacote) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('nf'); return; }
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
async function call(action, extra = {}, key = null) {
  const headers = { 'content-type': 'application/json' };
  if (key) headers['x-panel-key'] = key;
  const resp = await fetch(base + '/api/panel', { method: 'POST', headers, body: JSON.stringify({ action, ...extra }) });
  return { status: resp.status, data: await resp.json().catch(() => ({})) };
}
const USERS = [
  { id: 'danilo', label: 'Danilo', role: 'recruiter', senha: 'Teste!Danilo#2026' },
  { id: 'augusto', label: 'Augusto (admin)', role: 'admin', senha: 'Teste!Augusto#2026' },
];
await call('seedUsers', { users: USERS.map((u) => ({ id: u.id, label: u.label, role: u.role, pwHash: panelHandler.hashPassword(u.senha) })) }, process.env.PANEL_API_KEY);
await call('syncParticipants', { records: [
  { codigo: '7001', nome: 'Participante Teste Um', celular: '11999990001', desafio: 'Desafio das Profissões', area: 'Vendas', origem: 'whatsapp', data_hora: '18/12/2026 15:53:00', salvou_pontuacao: 'sim', questoes_respondidas: '5', total_questoes: '5', acertos: '5', pontuacao: '830', vaga: 'Vendedor externo', nivel: '', detalhe: '' },
  { codigo: '7002', nome: 'Participante Teste Dois', celular: '84988887777', desafio: 'Desafio das Profissões', area: '', origem: 'whatsapp', data_hora: '17/12/2026 16:41:38', salvou_pontuacao: 'sim', questoes_respondidas: '4', total_questoes: '5', acertos: '4', pontuacao: '529', vaga: 'Assistente de atendimento', nivel: '', detalhe: '' },
] }, process.env.PANEL_API_KEY);

{
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => { if (!String(e).includes('Failed to fetch')) errors.push(String(e)); });
  await page.setViewport({ width: 1280, height: 900 });
  await page.goto(base + '/painel/', { waitUntil: 'load' });
  await page.type('#usuario', 'danilo');
  await page.type('#senha', 'Teste!Danilo#2026');
  await page.click('#btn-entrar');
  await esperar(900);
  await page.evaluate(async () => {
    const token = sessionStorage.getItem('painel_token') || '';
    if (!token) return;
    await fetch('/api/panel', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'saveIdentification', token, nome: 'Danilo Teste', cargo: 'Recrutador', nomeFantasia: 'Empresa Teste', cnpj: '11222333000181', centroCusto: 'Matriz', emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' }) });
  });
  await page.reload({ waitUntil: 'load' });
  await esperar(1500);
  // ETAPA 62 (26 dez 2026): a TELA INICIAL (aba Início) é o novo
  // default do painel — a estrutura da CONSULTA é conferida com a
  // aba dela aberta, como o recrutador faz ao tocar em Consultar.
  await page.click('button[data-aba="consulta"]');
  await esperar(500);

  const estrutura = await page.evaluate(() => {
    const btn = document.getElementById('btn-pesquisar-tudo');
    const linha = document.querySelector('.pesquisa-linha');
    const campos = linha ? [...linha.querySelectorAll('input')].map((i) => i.id) : [];
    const legados = ['btn-consultar', 'btn-consultar-celular', 'btn-consultar-nome', 'btn-consultar-cargo'].map((i) => document.getElementById(i));
    const abas = [...document.querySelectorAll('#tela-painel > .abas button[data-aba]')].map((b) => b.getAttribute('data-aba'));
    return {
      painelVisivel: !document.getElementById('tela-painel').classList.contains('escondido'),
      btnExiste: !!btn,
      btnVisivel: !!btn && btn.getBoundingClientRect().height > 0 && getComputedStyle(btn).display !== 'none',
      campos,
      legadosExistem: legados.every(Boolean),
      legadosOcultos: legados.every((b) => b.offsetParent === null),
      abas,
      quarentenaEscondida: document.getElementById('aba-quarentena-btn').classList.contains('escondido'),
      adminEscondido: document.getElementById('aba-admin-btn').classList.contains('escondido'),
      tituloPesquisa: (document.querySelector('#aba-consulta h2') || {}).textContent || '',
    };
  });
  ok(estrutura.painelVisivel, 'P1 PAINEL: painel aberto com o recrutador fictício');
  ok(estrutura.btnExiste && estrutura.btnVisivel, 'P2 PAINEL: botão único "Pesquisar" existe e está VISÍVEL');
  ok(JSON.stringify(estrutura.campos) === JSON.stringify(['busca-nome', 'busca-celular', 'codigo', 'busca-cargo']), 'P3 PAINEL: nome, celular, código e cargo ou profissão lado a lado no mesmo cartão (cargo ou profissão entrou na Etapa 53, pedido do Augusto)', estrutura.campos.join(','));
  ok(estrutura.tituloPesquisa.includes('Pesquisar candidato'), 'P4 PAINEL: título do cartão é "Pesquisar candidato"', estrutura.tituloPesquisa);
  ok(estrutura.legadosExistem && estrutura.legadosOcultos, 'P5 PAINEL: os quatro botões originais seguem na página (ids/handlers), fora da vista');
  // Ordem das abas: a de sempre + as 3 da Etapa 30 / item 24 (botão
  // "📣 Anunciar Vaga", autorizado pelo Augusto em 23 dez 2026):
  // anunciar e meuspedidos logo após a consulta; central após o admin.
  // CENTRAL DIGITAL — FASE 2 (25 dez 2026, desenho aprovado pelo
  // Augusto às 19:19 e implantação autorizada às 19:21): a aba
  // "🏢 Empresas e Vagas" entra no FIM da lateral, sem mexer na
  // ordem de nenhuma aba existente.
  // ETAPA 71 (27 dez 2026, ordem do Augusto): a aba "📣 Convite em
  // lote" entra no FIM da lateral, depois de Empresas e Vagas, sem
  // mexer na ordem de nenhuma aba existente.
  ok(JSON.stringify(estrutura.abas) === JSON.stringify(['inicio', 'consulta', 'anunciar', 'meuspedidos', 'curriculos', 'importados', 'alertas', 'quarentena', 'pendentes', 'pastas', 'dialogo', 'admin', 'central', 'empresas', 'lote']), 'P6 PAINEL: lateral com as abas de sempre + as do Anunciar Vaga (Etapa 30), SEM a aba Contratos (removida por ordem do Augusto, 23 dez) e COM a pasta 🔴 Candidatos em Alerta (Etapa 37, 23 dez) e a pasta ⏳ Aguardando o candidato (Etapa 40, 23 dez) e a aba 🏢 Empresas e Vagas (Central Digital — Fase 2, 25 dez) e a aba 📣 Convite em lote (Etapa 71, 27 dez) e SEM a antiga aba de quem participou sem currículo (removida por ordem do Augusto, Etapa 95, 30 dez), na ordem certa', estrutura.abas.join(','));
  ok(estrutura.quarentenaEscondida && estrutura.adminEscondido, 'P7 PAINEL: Quarentena e Admin escondidos para quem não é diretoria/admin');

  const limpar = () => page.evaluate(() => {
    document.getElementById('codigo').value = '';
    document.getElementById('busca-celular').value = '';
    document.getElementById('busca-nome').value = '';
    document.getElementById('resultado').innerHTML = '';
  });
  const resultadoTem = (trecho) => page.waitForFunction((t) => (document.getElementById('resultado') || {}).textContent.includes(t), { timeout: 10000 }, trecho).then(() => true).catch(() => false);

  await limpar();
  await page.type('#busca-celular', '84988887777');
  await page.click('#btn-pesquisar-tudo');
  ok(await resultadoTem('Participante Teste Dois'), 'P8 PAINEL: Pesquisar pelo CELULAR acha o participante (despacho certo)');

  await limpar();
  await page.type('#codigo', '7001');
  await page.click('#btn-pesquisar-tudo');
  ok(await resultadoTem('Participante Teste Um'), 'P9 PAINEL: Pesquisar pelo CÓDIGO abre o cartão (despacho certo)');

  await limpar();
  await page.type('#busca-nome', 'Participante Teste Dois');
  await page.click('#btn-pesquisar-tudo');
  ok(await resultadoTem('Participante Teste Dois'), 'P10 PAINEL: Pesquisar pelo NOME acha o participante (despacho certo)');

  await limpar();
  await page.type('#busca-celular', '11999990001');
  await page.evaluate(() => document.getElementById('btn-consultar-celular').click());
  ok(await resultadoTem('Participante Teste Um'), 'P11 PAINEL: botão original do celular segue funcionando (clique programático)');

  const lista = await page.evaluate(() => {
    const itens = [...document.querySelectorAll('#lista .participante')];
    const btn = itens.length ? [...itens[0].querySelectorAll('button')].find((b) => b.textContent.trim() === 'Ver cartão completo') : null;
    return { itens: itens.length, temBotao: !!btn };
  });
  ok(lista.itens >= 2 && lista.temBotao, 'P12 PAINEL: lista de participantes em cartões com "Ver cartão completo"', JSON.stringify(lista));
  await page.evaluate(() => {
    const itens = [...document.querySelectorAll('#lista .participante')];
    const btn = [...itens[0].querySelectorAll('button')].find((b) => b.textContent.trim() === 'Ver cartão completo');
    if (btn) btn.click();
  });
  ok(await resultadoTem('Participante Teste'), 'P13 PAINEL: abrir o cartão pela lista segue abrindo (e registrando)');

  await page.click('button[data-aba="curriculos"]');
  await esperar(600);
  const abaCv = await page.evaluate(() => ({
    visivel: !document.getElementById('aba-curriculos').classList.contains('escondido'),
    titulo: (document.querySelector('#aba-curriculos .cartao h2') || {}).textContent || '',
    btnCep: (document.getElementById('btn-buscar-cep') || {}).textContent || '',
    filtros: document.querySelectorAll('#cv-filtros button').length,
    rotuloFiltros: [...document.querySelectorAll('#aba-curriculos .filtros-titulo')].length,
  }));
  ok(abaCv.visivel && abaCv.titulo.includes('Currículos Recepcionados'), 'P14 PAINEL: aba de currículos abre com o cartão de currículos recepcionados (a proximidade mudou para a consulta na Etapa 53)', abaCv.titulo);
  const cepNaConsulta = await page.evaluate(() => ({
    titulo: (document.querySelector('#aba-consulta #cep-vaga') ? (function () { let el = document.getElementById('cep-vaga'); while (el && !el.classList.contains('cartao')) el = el.parentElement; const h2 = el ? el.querySelector('h2') : null; return h2 ? h2.textContent : ''; })() : ''),
    temCep: !!document.querySelector('#aba-consulta #cep-vaga'),
    temRaio: !!document.querySelector('#aba-consulta #cep-raio'),
    temBotao: !!document.querySelector('#aba-consulta #btn-buscar-cep'),
    temResultado: !!document.querySelector('#aba-consulta #cep-resultado'),
    cepForaDaConsulta: !!document.querySelector('#aba-curriculos #cep-vaga'),
  }));
  ok(cepNaConsulta.temCep && cepNaConsulta.temRaio && cepNaConsulta.temBotao && cepNaConsulta.temResultado && cepNaConsulta.titulo.includes('Pesquisar por proximidade') && !cepNaConsulta.cepForaDaConsulta, 'P14b PAINEL: busca por CEP (campo, raio, botão e resultado) mora na aba de CONSULTA, junto do Pesquisar candidato, e NÃO está mais na aba de currículos (Etapa 53)', JSON.stringify(cepNaConsulta));
  ok(abaCv.btnCep.trim() === 'Buscar perto', 'P15 PAINEL: botão da proximidade é "Buscar perto"', abaCv.btnCep);
  ok(abaCv.filtros === 6 && abaCv.rotuloFiltros >= 1, 'P16 PAINEL: Filtros rotulados, com os chips de sempre + o do Banco de Oportunidades (Etapa 63, 26 dez 2026)');
  ok(errors.length === 0, 'P17 PAINEL: zero erros de JS', errors.join(' | '));
  await page.close();
}

await browser.close();
server.close();
console.log(`\n== teste-modelo-a-estrutura: ${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
