// Teste da ETAPA 61 — PAINEL NO CELULAR (pedido do Augusto, 26 dez
// 2026, ~10:50): (1) o cartão completo TEM que abrir com um toque em
// qualquer aba e largura (defeito diagnosticado: o cartão montava
// dentro de #aba-consulta ESCONDIDA quando o clique vinha de outra
// aba — reprodução em reproduzir-defeito.mjs na pasta da etapa);
// (2) botão GRANDE "✏️ Anotar sobre o candidato" no cartão, que leva
// ao campo de observação de sempre (#nota / saveNote) — e a anotação
// salva APARECE de volta no cartão; (3) microfone 🎤 (Web Speech API
// do aparelho) nos campos de consulta e de anotação: fala preenche,
// NUNCA executa ação; sem suporte, nenhum botão aparece.
// A API do painel é SIMULADA (fetch roteirizado); a voz é SIMULADA
// com uma FakeSR de falas roteirizadas. Nenhum dado real.
// Rode: node test/teste-painel-voz-cartao.mjs
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const ARQ = path.join(aqui, '..', 'painel', 'index.html');
const html = fs.readFileSync(ARQ, 'utf8');
let pass = 0, fail = 0;
const ok = (c, nome, extra = '') => { if (c) { pass++; console.log('PASS', nome); } else { fail++; console.log('FAIL', nome, extra); } };
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const conta = (s, t) => s.split(t).length - 1;

/* ---------- parte estática ---------- */
ok(conta(html, '<style id="voz-painel-css">') === 1, 'S1: camada voz-painel-css uma vez');
ok(conta(html, '<script id="voz-painel-js">') === 1, 'S2: script voz-painel-js uma vez');
ok(html.includes('function garantirAbaConsulta()'), 'S3: garantirAbaConsulta existe');
for (const fn of ['consultarCodigo(codigo)', 'consultar()', 'verCartaoImportado(id, codigo)']) {
  const i = html.indexOf('async function ' + fn);
  const trecho = i > -1 ? html.slice(i, i + 400) : '';
  ok(trecho.includes('garantirAbaConsulta();'), `S4: ${fn} chama garantirAbaConsulta no início`);
}
ok(conta(html, 'BARRA_FECHAR_CARTAO') >= 4, 'S5: barra de fechar definida e usada nos 3 montadores do cartão', 'count=' + conta(html, 'BARRA_FECHAR_CARTAO'));
ok(html.includes('btn-anotar-grande') && html.includes('✏️ Anotar sobre o candidato'), 'S6: botão grande "✏️ Anotar sobre o candidato" no template do cartão');
ok(html.includes('btn-fechar-cartao grande'), 'S7: botão de fechar também no fim do cartão');
ok(html.includes("await api('saveNote', { codigo: window._codigoAtual, texto: $('nota').value })"), 'S8: salvarNota de sempre intacto (saveNote no #nota — nenhum campo novo)');
const jsVoz = html.slice(html.indexOf('<script id="voz-painel-js">'), html.indexOf('</script>', html.indexOf('<script id="voz-painel-js">')));
ok(jsVoz.includes('SpeechRecognition') && jsVoz.includes('webkitSpeechRecognition'), 'S9: script usa a Web Speech API do aparelho');
ok(jsVoz.includes("rec.lang = 'pt-BR'"), 'S10: reconhecimento em pt-BR');
ok(!/consultar\(|salvarNota\(|salvarObsGrupo\(|alternarPasta\(/.test(jsVoz), 'S11: a voz NÃO executa ação nenhuma (só preenche campos)');
ok(jsVoz.includes('falaParaDigitos') && jsVoz.includes('meia'), 'S12: conversão de números falados (inclui o "meia" = 6)');
ok(!jsVoz.includes('Maga'), 'S13: nenhum assistente conversacional nesta fase');

/* ---------- simulação da API ---------- */
function scriptMock() {
  window.__notaSalva = '';
  window.__apiLog = [];
  window.__saveNoteCorpos = [];
  const participante = { nome: 'Maria Exemplo da Silva', codigo: '12345678', celular: '11987654321', area: 'Recepcionista', vaga: 'Recepcionista', pontuacao: 900, data_hora: '26/12/2026 09:00', completo: true, soParticipou: true, celularValidado: true, questoes_respondidas: 10, total_questoes: 10, acertos: 8, origem: 'teste', detalhe: null, tentativasUso: null };
  const imp = { id: 'imp1', codigo: 'IMP-0001', status: 'verde', rotulo: 'Em ordem', nomeArquivo: 'cv-joao.pdf', tipo: 'pdf', paginas: 2, importadoEm: 1766745600000, importadoPor: { nome: 'Augusto', nomeFantasia: 'Empresa' }, faltantes: [], sensiveis: [], dados: { nome: 'João Importado', celular: '11912345678', email: 'j@ex.com', cidade: 'São Paulo', uf: 'SP', cep: '01311-200' }, myFoldersImp: [], visualizacoes: [] };
  window.fetch = async (url, opts) => {
    let body = {};
    try { body = JSON.parse((opts && opts.body) || '{}'); } catch (e) {}
    const a = body.action || '';
    window.__apiLog.push(a);
    const R = (obj) => ({ ok: true, status: 200, json: async () => obj, text: async () => JSON.stringify(obj) });
    if (a === 'login') return R({ ok: true, token: 'tok-teste', ident: { nome: 'Augusto Teste', nomeFantasia: 'Empresa Teste', cnpj: '' }, label: 'Admin' });
    if (a === 'me') return R({ ok: true, ident: { nome: 'Augusto Teste', nomeFantasia: 'Empresa Teste', cnpj: '' }, label: 'Admin', role: 'admin', temSenhaDiretoria: false, diretoriaDesbloqueada: false, canImportCurriculos: false });
    if (a === 'listParticipants') return R({ ok: true, completos: [], outros: [], soParticiparam: [participante] });
    if (a === 'lookupParticipant') return R({ ok: true, participant: participante, cross: { consultedByOthers: [], invites: [], invitedByMe: false, reservation: null, hiring: null, naoContratacao: null, consultations: [] }, myFolders: [], myNote: window.__notaSalva, groupAlert: null, groupObservations: [], groupImportAlert: null, curriculo: null, conferenciaCelular: null, curriculoImportado: null, avisosCelular: false });
    if (a === 'saveNote') { window.__notaSalva = body.texto || ''; window.__saveNoteCorpos.push(body); return R({ ok: true }); }
    if (a === 'listPendentes') return R({ ok: true, total: 0, itens: [] });
    if (a === 'listGroupAlerts') return R({ ok: true, totalAlertas: 0, alertas: [], listaImportada: [] });
    if (a === 'listCurriculosImportados') return R({ ok: true, contadores: { importados: 1, varridos: 1, verdes: 1, amarelos: 0, orientar: 0, fotos: 0, naoLidos: 0 }, itens: [imp] });
    if (a === 'registrarConsultaImportado') return R({ ok: true, curriculoImportado: imp });
    return R({ ok: true });
  };
}
function scriptFakeVoz() {
  window.__filaVoz = [];
  class FakeSR {
    start() {
      this._t = setTimeout(() => {
        const texto = window.__filaVoz.shift() || '';
        if (this.onresult) this.onresult({ results: [[{ transcript: texto }]] });
        if (this.onend) this.onend();
      }, 30);
    }
    stop() { if (this.onend) this.onend(); }
  }
  // O Chrome já expõe webkitSpeechRecognition nativo (só leitura):
  // a atribuição simples NÃO substitui — tem que ser defineProperty.
  try { Object.defineProperty(window, 'webkitSpeechRecognition', { value: FakeSR, configurable: true, writable: true }); } catch (e) {}
  try { Object.defineProperty(window, 'SpeechRecognition', { value: FakeSR, configurable: true, writable: true }); } catch (e) {}
}
function scriptSemVoz() {
  try { Object.defineProperty(window, 'SpeechRecognition', { value: undefined, configurable: true }); } catch (e) {}
  try { Object.defineProperty(window, 'webkitSpeechRecognition', { value: undefined, configurable: true }); } catch (e) {}
}

const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
async function novaPagina(largura, comVoz) {
  const page = await browser.newPage();
  await page.setViewport({ width: largura, height: 740 });
  await page.evaluateOnNewDocument(scriptMock);
  await page.evaluateOnNewDocument(comVoz ? scriptFakeVoz : scriptSemVoz);
  await page.goto('file://' + ARQ, { waitUntil: 'load' });
  await esperar(500);
  await page.type('#usuario', 'augusto');
  await page.type('#senha', '000000');
  await page.click('#btn-entrar');
  await esperar(900);
  // ETAPA 62 (26 dez 2026): o painel agora abre na aba INÍCIO; os
  // blocos deste teste foram escritos com a CONSULTA aberta — abre a
  // consulta aqui para manter o mesmo ponto de partida de antes.
  await page.evaluate(() => { document.querySelector('button[data-aba="consulta"]').click(); });
  await esperar(400);
  return page;
}
async function tocarAba(page, aba) {
  const temMenu = await page.evaluate(() => {
    const b = document.getElementById('btn-menu-lateral');
    return !!b && b.getBoundingClientRect().height > 0;
  });
  if (temMenu) { await page.click('#btn-menu-lateral'); await esperar(250); }
  await page.click(`button[data-aba="${aba}"]`);
  await esperar(300);
}
const cartaoVisivel = (page) => page.evaluate(() => {
  const r = document.getElementById('resultado');
  const rect = r.getBoundingClientRect();
  return {
    temCartao: r.innerHTML.includes('Maria Exemplo') || r.innerHTML.includes('João Importado'),
    visivel: rect.height > 0 && rect.bottom > 0 && rect.top < innerHeight,
    abaConsultaEscondida: document.getElementById('aba-consulta').classList.contains('escondido'),
  };
});

try {
  /* ----- B1: 320px, vindo da aba Só participaram ----- */
  {
    const page = await novaPagina(320, false);
    await tocarAba(page, 'soparticiparam');
    await page.click('#so-lista .participante button');
    await esperar(1300);
    const r = await cartaoVisivel(page);
    ok(r.temCartao && r.visivel && !r.abaConsultaEscondida, 'B1 (320px): cartão abre VISÍVEL vindo de "Só participaram"', JSON.stringify(r));
    await page.close();
  }
  /* ----- B2: 360px, vindo de Importados + fechar pela barra ----- */
  {
    const page = await novaPagina(360, false);
    await tocarAba(page, 'importados');
    await esperar(400);
    await page.click('#imp-lista .participante button');
    await esperar(1300);
    const r = await cartaoVisivel(page);
    ok(r.temCartao && r.visivel && !r.abaConsultaEscondida, 'B2 (360px): cartão do importado abre VISÍVEL vindo de "Importados"', JSON.stringify(r));
    const barra = await page.evaluate(() => {
      const b = document.querySelector('#resultado .cartao-topo-fixo');
      return !!b && b.getBoundingClientRect().height > 0;
    });
    ok(barra, 'B2b: barra fixa com Fechar presente no cartão aberto');
    await page.evaluate(() => { document.querySelector('#resultado .btn-fechar-cartao').click(); });
    await esperar(500);
    const vazio = await page.evaluate(() => document.getElementById('resultado').innerHTML === '');
    ok(vazio, 'B2c: tocar em "✖ Fechar cartão" fecha o cartão');
    await page.close();
  }
  /* ----- B3+B4: 390px, Anotar leva ao campo e a nota salva aparece ----- */
  {
    const page = await novaPagina(390, false);
    await page.type('#codigo', '12345678');
    await page.click('#btn-pesquisar-tudo');
    await esperar(1300);
    const r = await cartaoVisivel(page);
    ok(r.temCartao && r.visivel, 'B3 (390px): consulta por código abre o cartão', JSON.stringify(r));
    const btn = await page.evaluate(() => {
      const b = document.querySelector('#resultado .btn-anotar-grande');
      if (!b) return null;
      const rect = b.getBoundingClientRect();
      return { h: Math.round(rect.height), texto: b.textContent.trim() };
    });
    ok(!!btn && btn.h >= 48 && btn.texto.includes('Anotar sobre o candidato'), 'B3b: botão Anotar grande (≥48px) no cartão', JSON.stringify(btn));
    await page.evaluate(() => { document.querySelector('#resultado .btn-anotar-grande').click(); });
    await esperar(900);
    const foco = await page.evaluate(() => {
      const n = document.getElementById('nota');
      const rect = n.getBoundingClientRect();
      return { focado: document.activeElement === n, naTela: rect.bottom > 0 && rect.top < innerHeight };
    });
    ok(foco.focado && foco.naTela, 'B3c: tocar em Anotar rola e FOCA o campo de observação', JSON.stringify(foco));
    await page.type('#nota', 'Falou com a Ana da empresa; ela volta a falar com ele na sexta.');
    await page.evaluate(() => { [...document.querySelectorAll('#resultado button')].find((b) => b.textContent.includes('Salvar observação')).click(); });
    await esperar(1300);
    const salvo = await page.evaluate(() => ({
      corpos: window.__saveNoteCorpos.length,
      texto: window.__saveNoteCorpos.length ? window.__saveNoteCorpos[window.__saveNoteCorpos.length - 1].texto : '',
      noCartao: (document.getElementById('nota') || {}).value || '',
    }));
    ok(salvo.corpos === 1 && salvo.texto.includes('volta a falar com ele na sexta'), 'B4: salvar chama saveNote com o texto digitado', JSON.stringify(salvo));
    ok(salvo.noCartao.includes('volta a falar com ele na sexta'), 'B4b: a anotação salva APARECE de volta no cartão reaberto');
    await page.close();
  }
  /* ----- B5: sem suporte de voz, nenhum microfone ----- */
  {
    const page = await novaPagina(360, false);
    await page.type('#codigo', '12345678');
    await page.click('#btn-pesquisar-tudo');
    await esperar(1300);
    const mics = await page.evaluate(() => document.querySelectorAll('.btn-mic').length);
    ok(mics === 0, 'B5: sem Web Speech API, NENHUM botão de microfone aparece (página como era)', 'mics=' + mics);
    await page.close();
  }
  /* ----- B6: com voz simulada ----- */
  {
    const page = await novaPagina(360, true);
    await esperar(300);
    const conv = await page.evaluate(() => ({
      digitos1: window.__vozPainel.falaParaDigitos('onze nove oito sete seis cinco quatro três dois um'),
      digitos2: window.__vozPainel.falaParaDigitos('meia meia'),
      digitos3: window.__vozPainel.falaParaDigitos('(11) 98765-4321'),
      digitos4: window.__vozPainel.falaParaDigitos('zero onze nove oito'),
    }));
    ok(conv.digitos1 === '11987654321', 'B6: "onze nove oito..." vira 11987654321', conv.digitos1);
    ok(conv.digitos2 === '66', 'B6b: "meia meia" vira 66', conv.digitos2);
    ok(conv.digitos3 === '11987654321', 'B6c: dígitos já falados passam limpos', conv.digitos3);
    ok(conv.digitos4 === '01198', 'B6d: "zero onze nove oito" vira 01198', conv.digitos4);
    const micsConsulta = await page.evaluate(() => {
      const ids = ['codigo', 'busca-celular', 'busca-nome', 'busca-cargo'];
      return ids.map((id) => {
        const campo = document.getElementById(id);
        const wrap = campo.closest('.voz-linha');
        return !!wrap && !!wrap.querySelector('.btn-mic');
      });
    });
    ok(micsConsulta.every(Boolean), 'B6e: microfone ao lado de código, celular, nome e cargo', JSON.stringify(micsConsulta));
    // ditar o código: preenche, NÃO pesquisa
    const antes = await page.evaluate(() => window.__apiLog.filter((a) => a === 'lookupParticipant').length);
    await page.evaluate(() => { window.__filaVoz.push('um dois três quatro cinco seis sete oito'); });
    await page.evaluate(() => { document.getElementById('codigo').closest('.voz-linha').querySelector('.btn-mic').click(); });
    await esperar(500);
    const ditado = await page.evaluate(() => ({
      valor: document.getElementById('codigo').value,
      lookups: window.__apiLog.filter((a) => a === 'lookupParticipant').length,
    }));
    ok(ditado.valor === '12345678', 'B6f: ditar o código preenche o campo com dígitos', ditado.valor);
    ok(ditado.lookups === antes, 'B6g: a voz NÃO executou a pesquisa (só preencheu)');
    // abrir o cartão e ditar a anotação
    await page.click('#btn-pesquisar-tudo');
    await esperar(1300);
    const micNota = await page.evaluate(() => {
      const n = document.getElementById('nota');
      const wrap = n && n.closest('.voz-linha');
      return !!wrap && !!wrap.querySelector('.btn-mic');
    });
    ok(micNota, 'B6h: microfone aparece ao lado do campo de anotação no cartão');
    await page.evaluate(() => { window.__filaVoz.push('retornar a ligação na sexta de manhã'); });
    await page.evaluate(() => { document.getElementById('nota').closest('.voz-linha').querySelector('.btn-mic').click(); });
    await esperar(500);
    const notaTxt = await page.evaluate(() => document.getElementById('nota').value);
    ok(notaTxt.includes('retornar a ligação na sexta'), 'B6i: ditar a anotação preenche o campo (sem salvar sozinho)', notaTxt);
    const salvouSozinho = await page.evaluate(() => window.__saveNoteCorpos.length);
    ok(salvouSozinho === 0, 'B6j: a voz NÃO salvou a anotação sozinha');
    await page.close();
  }
  /* ----- B7: 360px, barra de fechar continua alcançável rolando ----- */
  {
    const page = await novaPagina(360, false);
    await page.type('#codigo', '12345678');
    await page.click('#btn-pesquisar-tudo');
    await esperar(1300);
    const grude = await page.evaluate(() => {
      const r = document.getElementById('resultado');
      window.scrollTo(0, r.offsetTop + 700);
      const b = document.querySelector('#resultado .cartao-topo-fixo');
      const rect = b.getBoundingClientRect();
      return { top: Math.round(rect.top), h: Math.round(rect.height) };
    });
    await esperar(300);
    const grude2 = await page.evaluate(() => {
      const b = document.querySelector('#resultado .cartao-topo-fixo');
      const rect = b.getBoundingClientRect();
      return { top: Math.round(rect.top), h: Math.round(rect.height) };
    });
    ok(grude2.h > 0 && grude2.top >= -2 && grude2.top <= 40, 'B7: rolando o cartão, a barra de fechar fica grudada no topo (sticky)', JSON.stringify(grude2));
    await page.close();
  }
} finally {
  await browser.close();
}

console.log(`== teste-painel-voz-cartao: ${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
