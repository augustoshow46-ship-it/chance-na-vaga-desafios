// Teste LOCAL da ETAPA 91 — NOVA NAVEGAÇÃO do Painel do Recrutador
// (prévia aprovada pelo Augusto em 30 dez 2026, 11:02; reforço de
// acabamento das 11:03: bonito, leve, gostoso de ver, tudo funcional
// e auditoria completa dos dois lados).
// Prova:
// ESTÁTICO (HTML servido):
// - o menu lateral #nav91 existe, azul-marinho #102C67, com os 15
//   itens do mapeamento aprovado, pininhos e cores da prévia;
// - "Só participaram" FORA do menu: sem item na lateral e sem a
//   nota explicativa no fim do menu (ETAPA 95: o rótulo e a seção
//   saíram DE VEZ da interface — botão de aba e seção removidos;
//   os dados continuam por baixo e a busca por código acha todos);
// - as abas continuam no DOM (15 botões data-aba): o menu
//   novo navega clicando nelas — nenhuma lógica mudou;
// - Pesquisa Avançada: 9 chips (os 6 da proposta nas cores exatas +
//   cidade/UF, situação e validação da Etapa 88, que não se perdem),
//   campos com os ids de sempre, uma vez cada;
// - versão da página == versao.json == 93.0.
// NAVEGADOR (API simulada, padrão da Etapa 88):
// - computador 1280px: lateral fixa de 292px, grupos todos abertos,
//   conteúdo empurrado 292px, sem rolagem horizontal; menu antigo,
//   hambúrguer antigo e barra inferior fora de cena;
// - clicar num item da lateral abre a seção certa e marca .ativa;
// - sincronia de permissões: itens de gestão/alertas/quarentena
//   seguem o escondido dos botões de aba (admin × recrutador) e os
//   contadores migram para os selos da lateral;
// - celular (320/360/390/440px): ETAPA 95 — a lateral NÃO empilha
//   mais: nasce fora da tela como GAVETA (position fixed, corpo sem
//   .nav91-aberta) e o conteúdo abre direto no Início; a sanfona
//   segue com UM grupo aberto por vez dentro da gaveta aberta
//   (fechar todos reabre ACOMPANHAMENTO), sem rolagem horizontal.
   //   A prova completa da gaveta (abrir/fechar/navegar + matriz de
//   aparelhos) mora no teste-menu-celular da Etapa 95;
// - ☰ Mais da lateral abre a folha de sempre (conta/instalar/
//   diretoria/sair);
// - Pesquisa Avançada: chip liga/desliga campo; valor de critério
//   desligado NÃO vai na busca (e volta ao religar); pesquisar sem
//   critério mostra o aviso e NÃO chama a API; pesquisar recolhe o
//   colchete e mostra as etiquetas; tirar uma etiqueta repesquisa
//   sem ela; tirar a última limpa tudo e reabre o colchete; Editar
//   filtros reabre mantendo os valores.
// Rode: node test/teste-nova-navegacao.mjs
import fs from 'node:fs';
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}
const html = fs.readFileSync(new URL('../painel/index.html', import.meta.url), 'utf8');
const vJson = JSON.parse(fs.readFileSync(new URL('../painel/versao.json', import.meta.url), 'utf8')).versao;

// ---------------- estático ----------------
{
  const iNav = html.indexOf('id="nav91"');
  const nav = iNav > -1 ? html.slice(iNav, html.indexOf('</aside>', iNav)) : '';
  check('estático: menu lateral #nav91 existe com a marca do painel', iNav > -1 && nav.includes('Painel do Recrutador') && nav.includes('Chance na Vaga'));
  const itens = [...nav.matchAll(/data-nav91="([a-z]+)"/g)].map((m) => m[1]);
  const esperados = ['inicio', 'consulta', 'curriculos', 'pastas', 'alertas', 'pendentes', 'importados', 'dialogo', 'empresas', 'anunciar', 'meuspedidos', 'admin', 'central', 'lote', 'quarentena'];
  check('estático: os 15 itens do mapeamento estão na lateral, na ordem aprovada', JSON.stringify(itens) === JSON.stringify(esperados), itens.join(','));
  check('estático: "Só participaram" NÃO tem item na lateral nem nota no fim do menu (Etapa 95)', !nav.includes('soparticiparam') && !/Só participaram/.test(nav) && !nav.includes('nav91-maisnote'));
  check('estático: os grupos são ACOMPANHAMENTO, ORGANIZAÇÃO, EMPRESAS E ANÚNCIOS e GESTÃO', ['ACOMPANHAMENTO', 'ORGANIZAÇÃO', 'EMPRESAS E ANÚNCIOS', 'GESTÃO'].every((g) => nav.includes(g)));
  check('estático: ACD discreto na lateral (muted + selo "em manutenção", sem contador)', nav.includes('nav91-muted') && nav.includes('ACD — Arquivo de Currículos') && nav.includes('em manutenção'));
  check('estático: Convites em lote com cadeado na lateral', /data-nav91="lote"[\s\S]{0,300}🔒/.test(nav));
  check('estático: Quarentena mora em GESTÃO (depois do item lote)', nav.indexOf('data-nav91="quarentena"') > nav.indexOf('data-nav91="lote"'));
  check('estático: cores dos pininhos da prévia na lateral', ['#3B82F6', '#29B6E8', '#22C55E', '#F2B705', '#EF4444', '#F97316', '#9AA3AF', '#8E9BB5', '#C7D3EA'].every((c) => nav.includes('--c:' + c)));
  check('estático: CSS da lateral azul-marinho #102C67 e conteúdo empurrado 292px', html.includes('#nav91{ background:#102C67') && html.includes('margin-left:292px') && html.includes('width:292px'));
  check('estático: menu antigo, hambúrguer e barra inferior aposentados por CSS', html.includes('#tela-painel > .abas{ display:none !important; }') && html.includes('#btn-menu-lateral{ display:none !important; }') && html.includes('#nav-movel{ display:none !important; }'));
  check('estático: as 15 abas continuam no DOM (a navegação clica nelas)', (html.match(/<button data-aba=/g) || []).length === 15);
  check('estático: botão e seção "Só participaram" REMOVIDOS de vez (Etapa 95)', !html.includes('data-aba="soparticiparam"') && !html.includes('id="aba-soparticiparam"') && !html.includes('data-destino="soparticiparam"'));
  check('estático: gaveta do celular existe (botão ☰ Menu, véu e ✕ — Etapa 95)', html.includes('id="btn-menu91"') && html.includes('id="nav91-fundo"') && html.includes('id="nav91-fechar"') && html.includes('id="etapa95-css"') && html.includes('id="etapa95-js"'));
  check('estático: nenhum score na lateral nem na nova cara da avançada', !/score/i.test(nav) && !/score/i.test(html.slice(html.indexOf('<div class="cons-colchete col-ambar" data-colchete-consulta="avancada">'), html.indexOf('<!-- /ETAPA 88 -->'))));
  const chips = [...html.matchAll(/data-crit91="([a-z]+)"/g)].map((m) => m[1]);
  check('estático: 9 chips de critérios (6 da proposta + cidade/UF, situação e validação)', JSON.stringify(chips) === JSON.stringify(['nome', 'telefone', 'codigo', 'profissao', 'cep', 'periodo', 'cidadeuf', 'situacao', 'validacao']), chips.join(','));
  check('estático: cores exatas dos 6 chips da proposta', ['#286BC3', '#087C43', '#007E88', '#A56B06', '#D56B24', '#536A88'].every((c) => html.includes('--c:' + c)));
  const ids = ['av-cargo', 'av-area', 'av-nome', 'av-celular', 'av-codigo', 'av-cidade', 'av-uf', 'av-status', 'av-validacao', 'av-de', 'av-ate', 'av-cep', 'av-raio', 'btn-avancada', 'btn-avancada-limpar', 'avancada-erro', 'avancada-resultado'];
  check('estático: campos da avançada com os ids de sempre, uma vez cada', ids.every((id) => (html.match(new RegExp(`id="${id}"`, 'g')) || []).length === 1));
  check('estático: etiquetas, Editar filtros e o segundo Limpar existem', html.includes('id="av91-tags"') && html.includes('id="av91-editar"') && html.includes('id="btn-avancada-limpar2"'));
  check('estático: título do colchete é 🔎 PESQUISA AVANÇADA', html.includes('🔎 PESQUISA AVANÇADA'));
  check('versão: página e versao.json em 93.0', vJson === '93.0' && html.includes("var VERSAO_PAINEL = '93.0';"), `versao.json=${vJson}`);
}

// ---------------- navegador (API simulada) ----------------
const respAv = {
  ok: true, avancada: true,
  filtros: { cargo: 'recepcionista', area: '', nome: '', celular: '', codigo: '', uf: '', cidade: '', status: '', validacao: '', de: '', ate: '' },
  cepVaga: '01311-200', raioKm: 10, semLimite: false, semCep: false, vagaCidade: 'São Paulo', vagaUf: 'SP',
  itens: [
    { origem: 'recepcionado', codigo: '7001', nome: 'Maria Clara Souza', celular: '11987654321', cep: '05422-010', cidade: 'São Paulo', uf: 'SP', status: 'verde', rotulo: '🟢 Em ordem', faltantes: [], sensiveis: [], caminho: 'vaga', vagaTexto: 'Recepcionista', areaInteresse: 'Administrativo', area: 'Administrativo', vaga: 'Recepcionista', nomeArquivo: 'cv.pdf', tipo: 'pdf', enviadoEm: '2026-12-21T21:00:00.000Z', dataRef: '2026-12-21', distanciaKm: 3.3, myFolders: [] },
  ],
  totalFiltrado: 1, temMais: false, pagina: 1, totalPaginas: 1,
  contadores: { examinadosImp: 0, foraDoRaio: 0, foraLocalizacao: 0, semData: 0, foraPeriodo: 0, limiteAtingido: false },
};
async function novaPagina(browser, perfil) {
  const page = await browser.newPage();
  await page.evaluateOnNewDocument((resp, perf) => {
    window.fetch = async (url, opts) => {
      let body = {};
      try { body = JSON.parse((opts && opts.body) || '{}'); } catch (e) {}
      const a = body.action || '';
      const R = (obj) => ({ ok: true, status: 200, json: async () => obj, text: async () => JSON.stringify(obj) });
      if (a === 'login') return R({ ok: true, token: 'tok-teste', ident: { nome: 'Fulano Teste', nomeFantasia: 'Empresa Teste', cnpj: perf.cnpj }, label: perf.label, role: perf.role });
      if (a === 'me') return R({ ok: true, ident: { nome: 'Fulano Teste', nomeFantasia: 'Empresa Teste', cnpj: perf.cnpj }, label: perf.label, role: perf.role, temSenhaDiretoria: perf.diretoria, diretoriaDesbloqueada: perf.diretoria, canImportCurriculos: false, arquivoLiberado: false });
      if (a === 'resumoInicio') return R({ ok: true, contadores: { novos: 0, emAnalise: 0, entrevistas: 0, pendencias: 0, importados: 0 }, fila: [], filaTotal: 0, serieSemana: [], validacao: { validados: 0, pendentes: 0, recebidos: 0 } });
      if (a === 'listParticipants') return R({ ok: true, completos: [], outros: [], soParticiparam: [], soParticiparamTotal: 0 });
      if (a === 'pesquisaAvancada') { window.__ultimaAvancada = body; return R(resp); }
      return R({ ok: true });
    };
  }, respAv, perfil);
  await page.goto('file://' + new URL('../painel/index.html', import.meta.url).pathname, { waitUntil: 'load' });
  await new Promise((res) => setTimeout(res, 400));
  await page.type('#usuario', 'fulano');
  await page.type('#senha', '000000');
  await page.click('#btn-entrar');
  await new Promise((res) => setTimeout(res, 900));
  return page;
}
const espera = (ms) => new Promise((res) => setTimeout(res, ms));

{
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  // ----- computador, admin -----
  const page = await novaPagina(browser, { role: 'admin', label: 'Admin', cnpj: '', diretoria: false });
  await page.setViewport({ width: 1280, height: 900 });
  await espera(300);
  const desk = await page.evaluate(() => {
    const nav = document.getElementById('nav91');
    const r = nav.getBoundingClientRect();
    const grupos = [...document.querySelectorAll('#nav91 .nav91-group')].map((g) => g.classList.contains('fechado'));
    const main = document.querySelector('main');
    return {
      largura: Math.round(r.width), fixa: getComputedStyle(nav).position,
      gruposFechados: grupos,
      margemMain: Math.round(parseFloat(getComputedStyle(main).marginLeft)),
      abasAntigas: getComputedStyle(document.querySelector('#tela-painel > .abas')).display,
      hamburguer: getComputedStyle(document.getElementById('btn-menu-lateral') || document.body).display,
      semRolagem: document.documentElement.scrollWidth <= 1280,
      adminVisivel: !document.querySelector('[data-nav91="admin"]').classList.contains('escondido'),
      centralVisivel: !document.querySelector('[data-nav91="central"]').classList.contains('escondido'),
      alertasVisivel: !document.querySelector('[data-nav91="alertas"]').classList.contains('escondido'),
      quarentenaOculta: document.querySelector('[data-nav91="quarentena"]').classList.contains('escondido'),
    };
  });
  check('computador: lateral fixa de 292px, grupos todos abertos, conteúdo empurrado 292px, sem rolagem horizontal',
    desk.largura === 292 && desk.fixa === 'fixed' && desk.gruposFechados.every((f) => f === false) && desk.margemMain === 292 && desk.semRolagem, JSON.stringify(desk));
  check('computador: menu antigo fora de cena', desk.abasAntigas === 'none', desk.abasAntigas);
  check('computador (admin): Admin, Pedidos gestão e Alerta visíveis; Quarentena oculta (diretoria travada)',
    desk.adminVisivel && desk.centralVisivel && desk.alertasVisivel && desk.quarentenaOculta, JSON.stringify(desk));
  // contador migra pro selo
  await page.evaluate(() => { document.getElementById('contador-alertas').textContent = '(2)'; });
  await espera(250);
  const selo = await page.evaluate(() => document.querySelector('[data-nav91="alertas"] [data-badge91]').textContent);
  check('sincronia: contador do botão de aba aparece no selo da lateral', selo === '(2)', selo);
  // clique na lateral navega de verdade
  await page.click('[data-nav91="curriculos"]');
  await espera(300);
  const nav1 = await page.evaluate(() => ({
    secao: !document.getElementById('aba-curriculos').classList.contains('escondido'),
    inicioFora: document.getElementById('aba-inicio').classList.contains('escondido'),
    ativa: document.querySelector('[data-nav91="curriculos"]').classList.contains('ativa'),
  }));
  check('lateral: clicar em Currículos abre a seção e marca o item ativo', nav1.secao && nav1.inicioFora && nav1.ativa, JSON.stringify(nav1));
  // ☰ Mais abre a folha de sempre
  await page.click('#nav91-mais');
  await espera(300);
  const folha = await page.evaluate(() => ({
    aberta: document.getElementById('nav-mais-folha').classList.contains('ligado'),
    temInstalar: Boolean(document.getElementById('btnInstalarPainel')),
    temSair: Boolean(document.getElementById('btn-sair')),
    semSoParticiparam: ![...document.querySelectorAll('#nav-mais-lista .nav-mais-item')].some((b) => b.textContent.includes('Só participaram')),
  }));
  check('☰ Mais da lateral abre a folha de sempre (instalar/sair) e a folha NÃO lista Só participaram', folha.aberta && folha.temInstalar && folha.temSair && folha.semSoParticiparam, JSON.stringify(folha));
  await page.click('#nav-mais-fechar');
  await espera(200);

  // ----- celular: GAVETA (Etapa 95) e sanfona dentro dela -----
  for (const largura of [320, 360, 390, 440]) {
    await page.setViewport({ width: largura, height: 780 });
    await espera(250);
    const m = await page.evaluate(() => {
      const grupos = [...document.querySelectorAll('#nav91 .nav91-group')];
      const nav = document.getElementById('nav91');
      const r = nav.getBoundingClientRect();
      return {
        abertos: grupos.filter((g) => !g.classList.contains('fechado')).length,
        primeiroAberto: !grupos[0].classList.contains('fechado'),
        gavetaFixa: getComputedStyle(nav).position === 'fixed',
        foraDaTela: r.right <= 1,
        corpoSemClasse: !document.body.classList.contains('nav91-aberta'),
        btnMenuVisivel: getComputedStyle(document.getElementById('btn-menu91')).display !== 'none',
        semRolagem: document.documentElement.scrollWidth <= window.innerWidth,
      };
    });
    check(`celular ${largura}px: menu é GAVETA fechada fora da tela (não empilha), UM grupo aberto (ACOMPANHAMENTO), botão ☰ Menu visível, sem rolagem horizontal`,
      m.abertos === 1 && m.primeiroAberto && m.gavetaFixa && m.foraDaTela && m.corpoSemClasse && m.btnMenuVisivel && m.semRolagem, JSON.stringify(m));
  }
  // abre a gaveta pelo botão de verdade e confere a sanfona dentro dela
  // (espera a gaveta ASSENTAR na tela: sob carga, a transição CSS de
  // 260ms pode demorar a andar no navegador headless)
  await page.click('#btn-menu91');
  await page.waitForFunction(() => {
    const r = document.getElementById('nav91').getBoundingClientRect();
    return document.body.classList.contains('nav91-aberta') && r.left >= -1;
  }, { timeout: 4000 }).catch(() => {});
  const aberta = await page.evaluate(() => {
    const r = document.getElementById('nav91').getBoundingClientRect();
    return { aberta: document.body.classList.contains('nav91-aberta'), naTela: r.left >= -1 && r.right > 100 };
  });
  check('gaveta: o botão ☰ Menu abre o menu sobre o conteúdo', aberta.aberta && aberta.naTela, JSON.stringify(aberta));
  await page.click('[data-grupo91="organizacao"] .nav91-ghead');
  await espera(200);
  const sanf = await page.evaluate(() => [...document.querySelectorAll('#nav91 .nav91-group')].map((g) => g.classList.contains('fechado')));
  check('sanfona: abrir ORGANIZAÇÃO fecha ACOMPANHAMENTO (um grupo por vez)', JSON.stringify(sanf) === JSON.stringify([true, false, true, true]), JSON.stringify(sanf));
  await page.click('[data-grupo91="organizacao"] .nav91-ghead');
  await espera(200);
  const sanf2 = await page.evaluate(() => [...document.querySelectorAll('#nav91 .nav91-group')].map((g) => g.classList.contains('fechado')));
  check('sanfona: fechar o grupo aberto reabre ACOMPANHAMENTO (nunca fica tudo fechado)', JSON.stringify(sanf2) === JSON.stringify([false, true, true, true]), JSON.stringify(sanf2));
  await page.click('#nav91-fechar');
  await page.waitForFunction(() => !document.body.classList.contains('nav91-aberta'), { timeout: 4000 }).catch(() => {});
  const fechou = await page.evaluate(() => !document.body.classList.contains('nav91-aberta'));
  check('gaveta: o ✕ fecha o menu', fechou);

  // ----- Pesquisa Avançada: chips, etiquetas, recolhimento -----
  await page.evaluate(() => { document.querySelector('button[data-aba="consulta"]').click(); });
  await espera(300);
  await page.click('[data-colchete-consulta="avancada"] .cons-colchete-btn');
  await espera(300);
  const antes = await page.evaluate(() => ({
    campoSome: document.querySelector('[data-field91="nome"]').classList.contains('on') === false,
    chipOff: document.querySelector('[data-crit91="nome"]').getAttribute('aria-pressed'),
  }));
  check('avançada: campos nascem escondidos e chips desligados', antes.campoSome && antes.chipOff === 'false', JSON.stringify(antes));
  await page.click('#btn-avancada');
  await espera(200);
  const semCrit = await page.evaluate(() => ({
    aviso: document.getElementById('av91-hint').classList.contains('on'),
    chamou: Boolean(window.__ultimaAvancada),
  }));
  check('avançada: pesquisar sem critério mostra o aviso e NÃO chama a API', semCrit.aviso && !semCrit.chamou, JSON.stringify(semCrit));
  // liga profissão + cep, digita, desliga telefone com valor guardado
  await page.click('[data-crit91="profissao"]');
  await page.type('#av-cargo', 'recepcionista');
  await page.click('[data-crit91="cep"]');
  await page.type('#av-cep', '01311-200');
  await page.type('#av-raio', '10');
  await page.click('[data-crit91="telefone"]');
  await page.type('#av-celular', '(11) 98765-4321');
  await page.click('[data-crit91="telefone"]'); // desliga COM valor: não pode vazar pra busca
  await espera(100);
  const vazou = await page.evaluate(() => document.getElementById('av-celular').value);
  check('avançada: desligar o chip esvazia o campo na tela (valor guardado, não vaza)', vazou === '', vazou);
  await page.click('#btn-avancada');
  await espera(500);
  const busca1 = await page.evaluate(() => ({
    corpo: window.__ultimaAvancada || null,
    recolhido: document.querySelector('[data-colchete-consulta="avancada"]').classList.contains('av91-sumiu'),
    tags: [...document.querySelectorAll('#av91-tags .av91-ftag')].map((t) => t.textContent.replace('×', '').trim()),
    tagsVisiveis: !document.getElementById('av91-tagsbar').classList.contains('escondido'),
    resultado: document.getElementById('avancada-resultado').innerHTML,
  }));
  check('avançada: a busca manda cargo+CEP+raio e NÃO manda o telefone desligado',
    busca1.corpo && busca1.corpo.cargo === 'recepcionista' && busca1.corpo.cep === '01311-200' && String(busca1.corpo.raioKm) === '10' && busca1.corpo.celular === '', JSON.stringify(busca1.corpo));
  check('avançada: pesquisar recolhe o colchete e mostra as etiquetas dos filtros ativos',
    busca1.recolhido && busca1.tagsVisiveis && busca1.tags.length === 2 && busca1.tags[0].includes('Profissão/cargo/área: recepcionista') && busca1.tags[1].includes('CEP e distância: 01311-200 · 10 km'), JSON.stringify(busca1.tags));
  check('avançada: o resultado desenha o cartão de sempre', busca1.resultado.includes('Maria Clara Souza'), busca1.resultado.slice(0, 200));
  // religar o telefone devolve o valor guardado
  await page.click('#av91-editar');
  await espera(250);
  await page.click('[data-crit91="telefone"]');
  await espera(100);
  const voltou = await page.evaluate(() => document.getElementById('av-celular').value);
  check('avançada: religar o chip devolve o valor que estava guardado', voltou === '(11) 98765-4321', voltou);
  await page.click('[data-crit91="telefone"]'); // desliga de novo pra sequência das etiquetas
  await espera(100);
  await page.click('#btn-avancada');
  await espera(500);
  // tira a etiqueta da profissão: repesquisa só com CEP
  await page.click('#av91-tags [data-tira91="profissao"]');
  await espera(500);
  const busca2 = await page.evaluate(() => ({
    corpo: window.__ultimaAvancada || null,
    tags: [...document.querySelectorAll('#av91-tags .av91-ftag')].map((t) => t.textContent.replace('×', '').trim()),
  }));
  check('avançada: tirar uma etiqueta repesquisa sem ela (só CEP fica)',
    busca2.corpo && busca2.corpo.cargo === '' && busca2.corpo.cep === '01311-200' && busca2.tags.length === 1 && busca2.tags[0].includes('CEP e distância'), JSON.stringify(busca2));
  // tira a última etiqueta: limpa tudo e reabre o colchete
  await page.click('#av91-tags [data-tira91="cep"]');
  await espera(400);
  const limpo = await page.evaluate(() => ({
    colcheteVisivel: !document.querySelector('[data-colchete-consulta="avancada"]').classList.contains('av91-sumiu'),
    tagsSome: document.getElementById('av91-tagsbar').classList.contains('escondido'),
    cep: document.getElementById('av-cep').value, cargo: document.getElementById('av-cargo').value,
    resultado: document.getElementById('avancada-resultado').innerHTML,
    chipsOff: [...document.querySelectorAll('.av91-chip')].every((c) => c.getAttribute('aria-pressed') === 'false'),
  }));
  check('avançada: tirar a última etiqueta limpa tudo e reabre o colchete', limpo.colcheteVisivel && limpo.tagsSome && limpo.cep === '' && limpo.cargo === '' && limpo.resultado === '' && limpo.chipsOff, JSON.stringify(limpo));
  // Editar filtros mantém os valores
  await page.click('[data-crit91="nome"]');
  await page.type('#av-nome', 'maria');
  await page.click('#btn-avancada');
  await espera(500);
  await page.click('#av91-editar');
  await espera(250);
  const edit = await page.evaluate(() => ({
    colcheteVisivel: !document.querySelector('[data-colchete-consulta="avancada"]').classList.contains('av91-sumiu'),
    nome: document.getElementById('av-nome').value,
    campoNomeOn: document.querySelector('[data-field91="nome"]').classList.contains('on'),
  }));
  check('avançada: Editar filtros reabre o colchete mantendo seleções e valores', edit.colcheteVisivel && edit.nome === 'maria' && edit.campoNomeOn, JSON.stringify(edit));

  // ----- recrutador comum: gestão some da lateral -----
  const page2 = await novaPagina(browser, { role: 'recruiter', label: 'Recrutador', cnpj: '', diretoria: false });
  await page2.setViewport({ width: 1280, height: 900 });
  await espera(300);
  const rec = await page2.evaluate(() => ({
    adminOculto: document.querySelector('[data-nav91="admin"]').classList.contains('escondido'),
    centralOculto: document.querySelector('[data-nav91="central"]').classList.contains('escondido'),
    alertasOculto: document.querySelector('[data-nav91="alertas"]').classList.contains('escondido'),
    loteVisivel: !document.querySelector('[data-nav91="lote"]').classList.contains('escondido'),
    acdVisivel: !document.querySelector('[data-nav91="importados"]').classList.contains('escondido'),
  }));
  check('recrutador comum: Admin, Pedidos gestão e Alerta somem da lateral; Lote e ACD continuam', rec.adminOculto && rec.centralOculto && rec.alertasOculto && rec.loteVisivel && rec.acdVisivel, JSON.stringify(rec));
  await browser.close();
}

console.log(`\n== ETAPA 91: ${pass} PASS · ${fail} FAIL ==`);
process.exit(fail ? 1 : 0);
