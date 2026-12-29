// Teste LOCAL da ETAPA 81 — CHECAGEM GERAL DO PAINEL (ampliação do
// pedido do Augusto, 29 dez 2026: "checa tudo" no painel também):
// toda aba visível abre a sua seção, todo colchete alterna ao tocar
// e nenhum erro de página acontece na sessão de cliques. Navegador
// com API simulada; tudo fictício.
// Rode: node test/teste-checagem-geral-painel.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const ARQ = path.join(aqui, '..', 'painel', 'index.html');
let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}

function scriptMock() {
  window.__apiLog = [];
  const mk = (n, prefixo, base) => Array.from({ length: n }, (_, i) => ({ codigo: String(base + i + 1), nome: `${prefixo} ${i + 1}`, celular: '11987654321', area: 'Recepção', vaga: 'Recepcionista', pontuacao: 500, data_hora: '28/12/2026 10:00', completo: true, soParticipou: false, celularValidado: true }));
  const filaMock = Array.from({ length: 12 }, (_, i) => ({ codigo: String(92000000 + i + 1), nome: `Fila Teste ${i + 1}`, area: 'Recepção', vaga: 'Recepcionista', recebidoRotulo: '28/12 · 08:00', ts: 1766000000000 + i * 60000 }));
  const validados = mk(5, 'Validado Teste', 93000000).map((p) => ({ ...p, celularValidado: true }));
  const pendentes = mk(7, 'Pendente Teste', 94000000).map((p) => ({ ...p, celularValidado: false }));
  const semInfo = mk(2, 'Seminfo Teste', 95000000).map((p) => ({ ...p, celularValidado: null }));
  const cvItens = Array.from({ length: 15 }, (_, i) => ({ codigo: String(96000000 + i + 1), nome: `Curriculo Teste ${i + 1}`, celular: '11987654321', status: 'verde', rotulo: 'Em ordem', nomeArquivo: `cv-${i + 1}.pdf`, tipo: 'pdf', enviadoEm: '2026-12-28T13:00:00.000Z', caminhos: [] }));
  const impItens = Array.from({ length: 13 }, (_, i) => ({ id: `imp-${i + 1}`, codigo: `IMP-${String(i + 1).padStart(4, '0')}`, status: 'verde', rotulo: 'Em ordem', nomeArquivo: `imp-${i + 1}.pdf`, tipo: 'pdf', importadoEm: '2026-12-28T13:00:00.000Z', dados: { nome: `Importado Teste ${i + 1}`, celular: '11987654321' } }));
  const loteItens = Array.from({ length: 15 }, (_, i) => ({ origem: 'participante', codigo: String(97000000 + i + 1), nome: `Lote Teste ${i + 1}`, celular: i < 12 ? '11987654321' : '', cidade: 'São Paulo', uf: 'SP', cargoRef: 'Recepcionista', distanciaKm: 3, idade: 30, idadeBase: 'idade', scoreCandidato: null }));
  const evItens = Array.from({ length: 12 }, (_, i) => ({ codigo: String(98000000 + i + 1), nome: `Vaga Teste ${i + 1}`, vaga: 'Recepcionista', area: 'Recepção', recebidoEm: '28/12/2026', situacaoRotulo: 'Novo', temCurriculo: true, scoreCandidato: null }));
  window.fetch = async (url, opts) => {
    let body = {};
    try { body = JSON.parse((opts && opts.body) || '{}'); } catch (e) {}
    const a = body.action || '';
    window.__apiLog.push(a);
    const R = (obj) => ({ ok: true, status: 200, json: async () => obj, text: async () => JSON.stringify(obj) });
    if (a === 'login') return R({ ok: true, token: 'tok-teste', ident: { nome: 'Recrutador Teste', nomeFantasia: 'Empresa Teste', cnpj: '' }, label: 'Recrutador' });
    if (a === 'me') return R({ ok: true, ident: { nome: 'Recrutador Teste', nomeFantasia: 'Empresa Teste', cnpj: '' }, label: 'Recrutador', role: 'recruiter', temSenhaDiretoria: false, diretoriaDesbloqueada: false, canImportCurriculos: false });
    if (a === 'resumoInicio') return R({ ok: true, contadores: { novos: 12, emAnalise: 1, entrevistas: 2, pendencias: 1 }, validacao: { recebidos: 14, validados: 5, pendentes: 7, semInfo: 2, percentual: 42 }, serieSemana: { dias: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'], recebidos: [4, 6, 3, 5, 2, 1, 0], avancaram: [1, 2, 0, 3, 1, 0, 0], semana: '22/12 a 28/12' }, filaTotal: 12, fila: filaMock });
    if (a === 'listarPorValidacao') {
      const itens = body.grupo === 'validados' ? validados : body.grupo === 'pendentes' ? pendentes : [...validados, ...pendentes, ...semInfo];
      return R({ ok: true, grupo: body.grupo, total: itens.length, itens });
    }
    if (a === 'listParticipants') return R({ ok: true, completos: mk(27, 'Lista Teste', 91000000), outros: [], soParticiparam: [], soParticiparamTotal: 0 });
    if (a === 'listCurriculos') return R({ ok: true, contadores: { recebidos: 15, varridos: 15, verdes: 15, amarelos: 0, orientar: 0, fotos: 0, banco: 0 }, itens: cvItens });
    if (a === 'listCurriculosImportados') return R({ ok: true, contadores: { importados: 13, varridos: 13, verdes: 13, amarelos: 0, orientar: 0, fotos: 0, naoLidos: 0 }, itens: impItens });
    if (a === 'buscarParaLote') return R({ ok: true, criterios: { cargo: 'Recepcionista' }, contagens: { selecionaveis: 15, totalCargo: 15 }, loteMax: 200, itens: loteItens });
    if (a === 'empresasVagasResumo') return R({ ok: true, vagas: [{ vagaLinkId: 'v1', vagaTexto: 'Recepcionista — Empresa Teste', empresaNome: 'Empresa Teste', recebidos: 12 }], semLink: null });
    if (a === 'vagaParticipantes') return R({ ok: true, vaga: {}, participantes: evItens });
    if (a === 'indicadoresVaga') return R({ ok: true, candidatosUnicos: 12, cliquesWhats: 0, curriculosBaixados: 0, entregasSolicitadas: 0, entregasEntregues: 0 });
    if (a === 'listarEntregas') return R({ ok: true, entregas: [] });
    if (a === 'adminListUsers') return R({ ok: true, users: [{ id: 'danilo', label: 'Danilo', role: 'recruiter' }] });
    if (a === 'vagaLinkListar') return R({ ok: true, links: [] });
    if (a === 'anuncioContexto') return R({ ok: true, eu: { nome: 'Recrutador Teste', empresa: 'Empresa Teste', cargo: 'Recrutador', centroCusto: 'Matriz' }, unidades: [], regimes: ['CLT', 'PJ'], modelos: [] });
    if (a === 'listPendentes') return R({ ok: true, total: 0, itens: [] });
    if (a === 'listGroupAlerts') return R({ ok: true, totalAlertas: 0, alertas: [], listaImportada: [] });
    if (a === 'listarQuarentena') return R({ ok: true, total: 0, itens: [] });
    if (a === 'listMyFolders') return R({ ok: true, labels: { consultados: 'Consultados', aprovados: 'Aprovados', reprovados: 'Reprovados', entrevista: 'Chamar para entrevista', entrevistados: 'Entrevistados', banco: 'Banco de Oportunidades' }, folders: { consultados: [], aprovados: [], reprovados: [], entrevista: [], entrevistados: [], banco: [] } });
    if (a === 'listMyActivity') return R({ ok: true, activity: [] });
    if (a === 'lookupParticipant') return R({ ok: true, participant: { nome: 'Lista Teste 1', codigo: '91000001', celular: '11987654321', area: 'Recepção', vaga: 'Recepcionista', pontuacao: 900, data_hora: '28/12/2026 09:00', completo: true, soParticipou: false, celularValidado: true }, cross: { consultedByOthers: [], invites: [], invitedByMe: false, reservation: null, hiring: null, naoContratacao: null, consultations: [] }, myFolders: [], myNote: '', groupAlert: null, groupObservations: [], groupImportAlert: null, curriculo: null, conferenciaCelular: null, curriculoImportado: null, avisosCelular: false });
    return R({ ok: true });
  };
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], protocolTimeout: 300000 });
const errosPagina = [];
async function novaPagina() {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844 });
  page.on('pageerror', (e) => errosPagina.push(String(e && e.message || e)));
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  await page.evaluateOnNewDocument(scriptMock);
  await page.goto('file://' + ARQ, { waitUntil: 'load' });
  await esperar(400);
  await page.type('#usuario', 'danilo');
  await page.type('#senha', '000000');
  await page.click('#btn-entrar');
  await esperar(1200);
  return page;
}
const clicarAba = (page, aba) => page.evaluate((a) => {
  const btns = [...document.querySelectorAll(`button[data-aba="${a}"]`)];
  const vis = btns.find((b) => !b.classList.contains('escondido') && b.offsetParent !== null) || btns[0];
  if (vis) vis.click();
}, aba);
const qtd = (page, sel) => page.evaluate((s) => document.querySelectorAll(s).length, sel);
const texto = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); return e ? e.textContent.trim() : ''; }, sel);

/* ---- CHECAGEM GERAL: abas e colchetes respondem, sem erro de página ---- */
{
  const page = await novaPagina();
  // Todas as abas clicadas numa ÚNICA ida ao navegador (a máquina de
  // testes é compartilhada; ida e volta por aba estourava o tempo).
  const abasRes = await page.evaluate(async () => {
    const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
    const abas = [...document.querySelectorAll('button[data-aba]')].map((b) => b.dataset.aba).filter((v, i, a) => a.indexOf(v) === i);
    const res = {};
    for (const a of abas) {
      const btns = [...document.querySelectorAll(`button[data-aba="${a}"]`)];
      const btn = btns.find((b) => !b.classList.contains('escondido') && b.offsetParent !== null) || btns[0];
      if (!btn || btn.classList.contains('escondido')) { res[a] = 'oculta'; continue; }
      btn.click();
      await dormir(120);
      const sec = document.getElementById('aba-' + a);
      res[a] = sec ? !sec.classList.contains('escondido') : 'sem-secao';
    }
    return res;
  });
  const ruins = Object.entries(abasRes).filter(([, v]) => v !== true && v !== 'oculta');
  const okCount = Object.values(abasRes).filter((v) => v === true).length;
  check(`G1: toda aba visível abre a sua seção (${okCount} ok)`, ruins.length === 0, ruins.map(([k, v]) => `${k}:${v}`).join(','));
  const colchetes = await page.evaluate(() => {
    let n = 0, ok = 0;
    document.querySelectorAll('.x-colchete-btn, .cons-colchete-btn, .inicio-colchete-btn').forEach((b) => {
      const col = b.closest('.x-colchete, .cons-colchete, .inicio-colchete');
      if (!col) return;
      n++;
      const antes = col.classList.contains('aberto');
      b.click();
      if (col.classList.contains('aberto') !== antes) ok++;
      b.click();
    });
    return { n, ok };
  });
  check(`G2: colchetes alternam ao tocar (${colchetes.ok}/${colchetes.n})`, colchetes.n > 0 && colchetes.ok === colchetes.n, JSON.stringify(colchetes));
  check('G3: nenhum erro de página na sessão inteira', errosPagina.length === 0, errosPagina.slice(0, 3).join(' | '));
  await page.close();
}

await browser.close();
console.log(`\n== teste-checagem-geral-painel: ${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
