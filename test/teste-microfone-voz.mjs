// Teste do MICROFONE / ENTRADA POR VOZ (pedidos do Augusto, 22 dez 2026,
// 03:03–03:08 — ele testa às 09:00):
//   1) DITADO por campo: botão 🎤 ao lado dos campos-chave do candidato
//      (nome, celular, código de validação, código único, nome da vaga)
//      usando a Web Speech API do navegador; telefone/códigos viram só
//      DÍGITOS a partir da fala ("um um nove..." → 11999...).
//   2) MODO CONVERSA "Conversar com a Maga 🎤": a guia é A MAGA; a página
//      FALA as perguntas (speechSynthesis pt-BR), escuta, preenche,
//      CONFIRMA lendo de volta, aceita correção por voz ou digitação;
//      no máximo 2 erros de reconhecimento por campo → cai pro teclado
//      naquele campo, sem travar o fluxo. Desligou = tudo normal.
//   3) PESQUISA POR VOZ: comandos "pesquisa...", "quero saber de..." e o
//      botão 🔎 executam as buscas que JÁ EXISTEM (seletor de áreas do
//      envio; explorador de profissões) e a Maga LÊ o resumo achado.
//   4) Sem suporte no navegador: NENHUM botão/cartão aparece e a página
//      fica exatamente como era (aditivo total).
// A API de voz é SIMULADA (fila de falas roteirizadas) via
// evaluateOnNewDocument — nenhum microfone real é usado.
// Rode: node test/teste-microfone-voz.mjs [profissoes.html]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const arqParticipante = path.join(aqui, '..', 'participante', 'index.html');
const candProfissoes = [
  process.argv[2],
  path.join(aqui, '..', 'desafios', 'profissoes.html'),
  path.join(aqui, '..', '..', 'subida-fluxo-novo-22dez', 'work', 'profissoes.html'),
].filter(Boolean).filter((p) => fs.existsSync(p));
const arqProfissoes = candProfissoes[0];

let pass = 0, fail = 0;
function ok(cond, label, extra = '') {
  if (cond) { pass++; console.log('PASS', label); }
  else { fail++; console.log('FAIL', label, extra); }
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- fakes de voz + (opcional) API do participante ---------- */
function scriptFakes(opcoes) {
  return (op) => {
    window.__filaVoz = (op.fila || []).map((x) => (typeof x === 'string' ? { texto: x } : x));
    window.__falas = [];
    if (!op.suporte) {
      try { Object.defineProperty(window, 'SpeechRecognition', { value: undefined, configurable: true, writable: true }); } catch (e) {}
      try { Object.defineProperty(window, 'webkitSpeechRecognition', { value: undefined, configurable: true, writable: true }); } catch (e) {}
    } else {
      class FakeSR {
        start() {
          // O item da fila só é consumido na ENTREGA do resultado: uma
          // escuta abortada (botão do painel venceu a corrida) não come
          // a fala de ninguém — como no navegador de verdade.
          this._t = setTimeout(() => {
            const item = (window.__filaVoz || []).shift();
            if (!item || item.erro) {
              if (this.onerror) this.onerror({ error: (item && item.erro) || 'no-speech' });
              if (this.onend) this.onend();
              return;
            }
            const alt = [{ transcript: item.texto, confidence: 1 }];
            alt.isFinal = true;
            const results = [alt];
            results.resultIndex = 0;
            if (this.onresult) this.onresult({ resultIndex: 0, results });
            if (this.onend) this.onend();
          }, 25);
        }
        abort() { if (this._t) clearTimeout(this._t); }
        stop() {}
      }
      window.SpeechRecognition = FakeSR;
      window.webkitSpeechRecognition = FakeSR;
      // speechSynthesis é getter no protótipo da janela: atribuição simples
      // falha em silêncio — defineProperty cria a propriedade própria.
      const FalaFalsa = class { constructor(t) { this.text = t; } };
      const SinteseFalsa = {
        speak(u) { window.__falas.push(u.text); setTimeout(() => { if (u.onend) u.onend(); }, 5); },
        cancel() {},
        getVoices() { return [{ lang: 'pt-BR', name: 'Fake BR', default: true }]; },
        addEventListener() {}, removeEventListener() {},
      };
      try { Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: FalaFalsa, configurable: true, writable: true }); } catch (e) { window.SpeechSynthesisUtterance = FalaFalsa; }
      try { Object.defineProperty(window, 'speechSynthesis', { value: SinteseFalsa, configurable: true, writable: true }); } catch (e) {}
    }
    if (op.stubApi) {
      const jsonResp = (obj, status = 200) => ({
        ok: status >= 200 && status < 300, status,
        json: async () => obj, text: async () => JSON.stringify(obj),
      });
      window.fetch = async (url, opts = {}) => {
        let body = {};
        try { body = JSON.parse(opts.body || '{}'); } catch (e) {}
        switch (body.action) {
          case 'ping': return jsonResp({});
          case 'estagiadoResumo': return jsonResp({ ok: true, curriculo: { nomeArquivo: 'cv-juliana.pdf', tipo: 'pdf', tamanhoKB: 120, paginas: 2 } });
          case 'solicitarConfirmacao': return jsonResp({});
          case 'confirmarCodigo': return jsonResp({ token: 'tok-teste' });
          case 'consultar': return jsonResp({
            ok: true, primeiroNome: 'Juliana',
            status: { rotulo: 'Em análise' },
            mensagem: { recebida: false },
            visualizacoes: [],
            participacoes: [{ desafio: 'Desafio das Profissões', area: 'Vendas', data_hora: '22/12/2026, 08:00', pontuacao: '1.229', acertos: '7 de 7', vaga: '' }],
            avisosCelular: false,
            curriculo: { nomeArquivo: 'cv-juliana.pdf', enviadoEm: '2026-12-22T08:00:00.000Z', caminho: 'banco', areaInteresse: 'Vendas' },
          });
          case 'concluirEnvio': return jsonResp({ ok: true, codigo: '87654321', primeiroNome: 'Juliana', destinos: { banco: true } });
          default: return jsonResp({ ok: true });
        }
      };
    }
    if (op.estagiar) {
      try { sessionStorage.setItem('anm_staged_token', 'tok-stage-teste'); } catch (e) {}
    }
  };
}

const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });

async function novaPagina(opcoes, url) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => { if (!String(e).includes('Failed to fetch')) errors.push(String(e)); });
  // Cada seção começa com o aparelho LIMPO: desde a sessão de 24h
  // (correção das 08:36), o token mora no localStorage e vazaria de
  // uma seção pra outra (a página nova "lembraria" da validação da
  // seção anterior e pularia direto pro Passo 3).
  await page.evaluateOnNewDocument(() => { try { localStorage.clear(); sessionStorage.clear(); } catch (e) {} });
  await page.evaluateOnNewDocument(scriptFakes(opcoes), opcoes);
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await esperar(500);
  return { page, errors };
}
const urlPart = 'file://' + arqParticipante;
const DIGITOS_FALA = 'um um nove nove nove nove nove zero zero zero zero';

/* ================= A) funções puras + presença (com suporte) ============ */
{
  const { page, errors } = await novaPagina({ suporte: true, fila: [], stubApi: true }, urlPart);
  const V = await page.evaluate(() => window.__ANM_VOZ);
  ok(V && V.temEscuta === true && V.temFala === true, 'A1 __ANM_VOZ exposto com suporte detectado');
  const f = await page.evaluate(() => {
    const f = window.__ANM_VOZ.falaParaDigitos;
    return [f('um um nove nove nove nove nove zero zero zero zero'), f('11 99999-0000'),
      f('cinco zero cinco meia'), f('quarenta e dois'), f('zero meia'), f('cem')];
  });
  ok(f[0] === '11999990000', 'A2 "um um nove..." vira 11999990000', f[0]);
  ok(f[1] === '11999990000', 'A3 número já digitado na fala passa igual', f[1]);
  ok(f[2] === '5056', 'A4 "cinco zero cinco meia" vira 5056 (meia = 6)', f[2]);
  ok(f[3] === '42', 'A5 "quarenta e dois" vira 42', f[3]);
  ok(f[4] === '06' && f[5] === '100', 'A6 "zero meia"=06 e "cem"=100', f[4] + '/' + f[5]);
  const sn = await page.evaluate(() => {
    const g = window.__ANM_VOZ.interpretarSimNao;
    return [g('sim'), g('não'), g('está certo'), g('banana')];
  });
  ok(sn[0] === 'sim' && sn[1] === 'nao' && sn[2] === 'sim' && sn[3] === '', 'A7 interpretarSimNao (sim/não/certo/neutro)', JSON.stringify(sn));
  const cp = await page.evaluate(() => {
    const g = window.__ANM_VOZ.comandoPesquisa;
    return [g('Maga, pesquisa motorista'), g('quero saber de vendas'), g('juliana silva')];
  });
  ok(cp[0] === 'motorista' && cp[1] === 'vendas' && cp[2] === null, 'A8 gatilhos de pesquisa extraem o termo', JSON.stringify(cp));
  const pres = await page.evaluate(() => ({
    mics: document.querySelectorAll('.btn-mic').length,
    porCampo: ['env-nome', 'env-vaga', 'cv-vaga', 'env-celular', 'celular', 'codigo-entrada', 'codigo-confirmacao', 'codigo']
      .map((id) => { const el = document.getElementById(id); return Boolean(el && el.closest('.voz-linha') && el.closest('.voz-linha').querySelector('.btn-mic')); }),
    cartoes: document.querySelectorAll('.maga-card').length,
    chave: (document.querySelector('.maga-chave') || {}).textContent || '',
    aviso: Array.from(document.querySelectorAll('.maga-sub')).some((e) => e.textContent.includes('Sem poder digitar? Toque no 🎤 e fale.')),
  }));
  ok(pres.mics === 8 && pres.porCampo.every(Boolean), 'A9 microfone ao lado dos 8 campos-chave (entrou o código único do Passo 1 — varredura na volta)', JSON.stringify(pres.porCampo));
  ok(pres.cartoes === 2 && pres.chave.includes('Conversar com a Maga'), 'A10 cartão "Conversar com a Maga 🎤" nas duas telas', pres.chave);
  ok(pres.aviso, 'A11 aviso "Sem poder digitar? Toque no 🎤 e fale." presente');
  ok(errors.length === 0, 'A12 sem erros de página', errors.join(' | '));
  await page.close();
}

/* ================= B) ditado por campo ================================== */
{
  const { page, errors } = await novaPagina({ suporte: true, stubApi: true, fila: [DIGITOS_FALA, 'um dois três quatro cinco seis', { erro: 'no-speech' }] }, urlPart);
  await page.evaluate(() => { document.getElementById('celular').closest('.voz-linha').querySelector('.btn-mic').click(); });
  await esperar(400);
  ok(await page.$eval('#celular', (e) => e.value) === '11999990000', 'B1 ditado no celular preenche só dígitos');
  await page.evaluate(() => { document.getElementById('codigo-confirmacao').closest('.voz-linha').querySelector('.btn-mic').click(); });
  await esperar(400);
  ok(await page.$eval('#codigo-confirmacao', (e) => e.value) === '123456', 'B2 ditado no código de validação preenche 123456');
  await page.evaluate(() => { document.getElementById('codigo').closest('.voz-linha').querySelector('.btn-mic').click(); });
  await esperar(400);
  const st = await page.evaluate(() => {
    const l = document.getElementById('codigo').closest('.voz-linha');
    const s = l.parentElement.querySelector('.voz-status');
    return s ? s.textContent : '';
  });
  ok(st.includes('Não entendi'), 'B3 erro de reconhecimento mostra aviso gentil no campo', st);
  ok(errors.length === 0, 'B4 sem erros de página', errors.join(' | '));
  await page.close();
}
{
  const { page } = await novaPagina({ suporte: true, stubApi: true, estagiar: true, fila: ['juliana amostra teste'] }, urlPart + '?ir=enviar');
  await page.evaluate(() => { document.getElementById('env-nome').closest('.voz-linha').querySelector('.btn-mic').click(); });
  await esperar(400);
  ok(await page.$eval('#env-nome', (e) => e.value) === 'Juliana Amostra Teste', 'B5 ditado no nome capitaliza como falado');
  await page.close();
}

/* ================= C) conversa — acompanhar ============================= */
{
  // Ordem da conversa NOVA (varredura na volta, 22 dez): celular +
  // confirmação, código único (já no Passo 1, pra conferência) +
  // confirmação, e só então o código de validação por SMS.
  const fila = [DIGITOS_FALA, 'sim', 'cinco zero cinco meia', 'sim', 'um dois três quatro cinco seis'];
  const { page, errors } = await novaPagina({ suporte: true, stubApi: true, fila }, urlPart);
  await page.evaluate(() => { document.querySelector('#tela-consulta .maga-chave').click(); });
  let resultado = false;
  try {
    await page.waitForFunction(() => {
      const t = document.getElementById('tela-resultado');
      return t && !t.classList.contains('escondido');
    }, { timeout: 30000, polling: 200 });
    resultado = true;
  } catch (e) {}
  ok(resultado, 'C1 conversa do acompanhar chega à tela de resultado');
  try { await page.waitForFunction(() => (window.__falas || []).some((f) => f.includes('Boa sorte e sucesso')), { timeout: 15000, polling: 200 }); } catch (e) {}
  const fim = await page.evaluate(() => ({
    codigo: document.getElementById('codigo').value,
    celular: document.getElementById('celular').value,
    falas: window.__falas,
    chave: document.querySelector('#tela-consulta .maga-chave').getAttribute('aria-checked'),
  }));
  ok(fim.celular === '11999990000', 'C2 celular preenchido pela conversa', fim.celular);
  ok(fim.codigo === '5056', 'C3 código único "cinco zero cinco meia" vira 5056', fim.codigo);
  ok(fim.falas.length > 0 && fim.falas[0].includes('guio por voz'), 'C4 a Maga se apresenta e guia', fim.falas[0] || '');
  ok(fim.falas.some((f) => f.includes('Você disse: 1 1; 9 9 9 9 9; 0 0 0 0')), 'C5 confirmação lê o celular de volta, número por número');
  ok((fim.falas[fim.falas.length - 1] || '').includes('Boa sorte e sucesso'), 'C6 fecha com "Boa sorte e sucesso!"', fim.falas[fim.falas.length - 1] || '(sem falas)');
  ok(fim.chave === 'false', 'C7 ao concluir, a chavinha desliga sozinha');
  ok(errors.length === 0, 'C8 sem erros de página', errors.join(' | '));
  await page.close();
}

/* ================= D) conversa — envio completo ========================= */
{
  // Inversão da rota: a conversa do envio NÃO fala código nenhum —
  // depois do celular + conferência, é direto o "enviar".
  const fila = ['juliana amostra teste', 'sim', 'banco', 'vendas', 'sim', DIGITOS_FALA, 'sim', 'sim', 'enviar'];
  const { page, errors } = await novaPagina({ suporte: true, stubApi: true, estagiar: true, fila }, urlPart + '?ir=enviar');
  await esperar(400); // a página retoma o currículo estagiado (resumo via API simulada)
  await page.evaluate(() => { document.querySelector('#tela-envio .maga-chave').click(); });
  let enviado = false;
  try {
    await page.waitForFunction(() => {
      const t = document.getElementById('tela-enviado');
      return t && !t.classList.contains('escondido');
    }, { timeout: 30000, polling: 200 });
    enviado = true;
  } catch (e) {}
  ok(enviado, 'D1 conversa do envio conclui e mostra a tela de enviado');
  try { await page.waitForFunction(() => (window.__falas || []).some((f) => f.includes('Boa sorte e sucesso')), { timeout: 15000, polling: 200 }); } catch (e) {}
  const fim = await page.evaluate(() => ({
    nome: document.getElementById('env-nome').value,
    banco: document.getElementById('env-dest-banco').checked,
    area: document.getElementById('env-area').value,
    celular: document.getElementById('env-celular').value,
    codigo: (document.getElementById('enviado-codigo') || {}).textContent || '',
    falas: window.__falas,
  }));
  ok(fim.nome === 'Juliana Amostra Teste', 'D2 nome preenchido e capitalizado', fim.nome);
  ok(fim.banco === true, 'D3 destino "banco" marcado pela voz');
  ok(fim.area === 'Vendas', 'D4 área "vendas" casada no seletor que já existe', fim.area);
  ok(fim.celular === '11999990000', 'D5 celular preenchido pela conversa (envio sem código por SMS)', fim.celular);
  ok(fim.codigo.includes('87654321'), 'D6 código único do envio exibido', fim.codigo);
  ok(fim.falas.some((f) => f.includes('resultado vai junto do currículo')), 'D7 passo do convite (Desafio) é falado');
  ok((fim.falas[fim.falas.length - 1] || '').includes('Boa sorte e sucesso'), 'D8 fecha com "Boa sorte e sucesso!"');
  ok(errors.length === 0, 'D9 sem erros de página', errors.join(' | '));
  await page.close();
}

/* ================= E) 2 erros → cai pro teclado, sem travar ============= */
{
  const { page, errors } = await novaPagina({ suporte: true, stubApi: true, fila: [{ erro: 'no-speech' }, { erro: 'no-speech' }] }, urlPart);
  await page.evaluate(() => { document.querySelector('#tela-consulta .maga-chave').click(); });
  let caiu = false;
  try {
    await page.waitForFunction(() => {
      const f = document.querySelector('#tela-consulta .maga-fala');
      const c = document.querySelector('#tela-consulta [data-acao="continuar"]');
      return f && f.textContent.includes('Passo 1') && c && !c.classList.contains('escondido');
    }, { timeout: 20000, polling: 200 });
    caiu = true;
  } catch (e) {}
  ok(caiu, 'E1 após 2 erros de voz, a Maga manda digitar o campo e mostra Continuar');
  await page.evaluate(() => { document.querySelector('#tela-consulta .maga-chave').click(); });
  await esperar(400);
  const depois = await page.evaluate(() => {
    const p = document.querySelector('#tela-consulta .maga-painel');
    const cel = document.getElementById('celular');
    cel.value = '11988887777';
    cel.dispatchEvent(new Event('input', { bubbles: true }));
    return { painelEscondido: p.classList.contains('escondido'), valor: cel.value };
  });
  ok(depois.painelEscondido && depois.valor === '11988887777', 'E2 desligou a chavinha: painel some e a digitação segue normal');
  ok(errors.length === 0, 'E3 sem erros de página', errors.join(' | '));
  await page.close();
}

/* ================= F) sem suporte: nada aparece, nada muda ============== */
{
  const { page, errors } = await novaPagina({ suporte: false, stubApi: true, fila: [] }, urlPart);
  const r = await page.evaluate(() => ({
    mics: document.querySelectorAll('.btn-mic').length,
    cartoes: document.querySelectorAll('.maga-card').length,
    passo1: Boolean(document.getElementById('passo-1')),
    celularEditavel: !document.getElementById('celular').disabled,
  }));
  ok(r.mics === 0 && r.cartoes === 0, 'F1 sem suporte: nenhum microfone nem cartão da Maga', JSON.stringify(r));
  ok(r.passo1 && r.celularEditavel, 'F2 sem suporte: a página continua exatamente como era');
  ok(errors.length === 0, 'F3 sem erros de página', errors.join(' | '));
  await page.close();
}

/* ================= G) pesquisa por voz no seletor de áreas ============= */
{
  const { page, errors } = await novaPagina({ suporte: true, stubApi: true, estagiar: true, fila: ['motorista de', 'motorista de caminhão'] }, urlPart + '?ir=enviar');
  await esperar(400);
  // Liga a conversa e JÁ toca em Pesquisar: a ação fica pendente e a
  // primeira escuta (a do nome) a recebe — determinístico, sem corrida
  // com o consumo da fila de falas.
  await page.evaluate(() => {
    document.querySelector('#tela-envio .maga-chave').click();
    document.querySelector('#tela-envio [data-acao="pesquisar"]').click();
  });
  let achou = false;
  try {
    await page.waitForFunction(() => document.getElementById('env-area').value === 'Motorista de Caminhão', { timeout: 20000, polling: 200 });
    achou = true;
  } catch (e) {}
  ok(achou, 'G1 "motorista de" → várias → "motorista de caminhão" seleciona a área');
  const g = await page.evaluate(() => ({
    busca: document.getElementById('env-area-busca').value,
    falas: window.__falas,
  }));
  ok(g.busca === 'Motorista de Caminhão', 'G2 a busca da área fica preenchida com a área achada', g.busca);
  ok(g.falas.some((f) => f.includes('Achei mais de uma')), 'G3 a Maga lê as opções quando há mais de uma área');
  await page.evaluate(() => { document.querySelector('#tela-envio .maga-chave').click(); });
  ok(errors.length === 0, 'G4 sem erros de página', errors.join(' | '));
  await page.close();
}

/* ================= H) pesquisa por voz no Desafio (explorador) ========= */
const urlProf = 'file://' + arqProfissoes;
{
  const { page, errors } = await novaPagina({ suporte: true, fila: ['motorista de caminhão', 'não'] }, urlProf);
  await esperar(500);
  await page.evaluate(() => { document.querySelector('.maga-chave').click(); });
  let fim = false;
  try {
    await page.waitForFunction(() => (window.__falas || []).some((f) => f.includes('Boa sorte e sucesso')), { timeout: 25000, polling: 200 });
    fim = true;
  } catch (e) {}
  const r = await page.evaluate(() => ({
    falas: window.__falas,
    painel: (document.getElementById('expPanel') || {}).textContent || '',
  }));
  ok(fim && r.falas.some((f) => f.includes('Transporta cargas')), 'H1 profissão falada → explorador abre e a Maga LÊ o resumo (o que faz)', (r.falas || []).join(' ~ ').slice(0, 200));
  ok(r.falas.some((f) => f.includes('CNH')), 'H2 o resumo lido inclui o que a profissão precisa (CNH)');
  ok(r.painel.includes('Motorista de Caminhão'), 'H3 o painel da profissão fica aberto na tela');
  ok((r.falas[r.falas.length - 1] || '').includes('Boa sorte e sucesso'), 'H4 fecha com "Boa sorte e sucesso!"');
  ok(errors.length === 0, 'H5 sem erros de página', errors.join(' | '));
  await page.close();
}
{
  const { page, errors } = await novaPagina({ suporte: true, fila: ['saúde', 'enfermagem', 'não'] }, urlProf);
  await esperar(500);
  await page.evaluate(() => { document.querySelector('.maga-chave').click(); });
  let fim = false;
  try {
    await page.waitForFunction(() => (window.__falas || []).some((f) => f.includes('Boa sorte e sucesso')), { timeout: 25000, polling: 200 });
    fim = true;
  } catch (e) {}
  const r = await page.evaluate(() => ({
    falas: window.__falas,
    painel: (document.getElementById('expPanel') || {}).textContent || '',
  }));
  ok(fim && r.falas.some((f) => f.includes('Na área de Saúde e Cuidado')), 'H6 área falada → a Maga lista as profissões da área', (r.falas || []).join(' ~ ').slice(0, 200));
  ok(r.painel.includes('Enfermagem'), 'H7 profissão escolhida dentro da área abre na tela');
  ok(errors.length === 0, 'H8 sem erros de página', errors.join(' | '));
  await page.close();
}
{
  const { page } = await novaPagina({ suporte: true, fila: ['tecnologia'] }, urlProf);
  await esperar(500);
  await page.evaluate(() => { document.getElementById('areaBusca').closest('.voz-linha').querySelector('.btn-mic').click(); });
  await esperar(500);
  ok(await page.$eval('#areaBusca', (e) => e.value) === 'tecnologia', 'H9 ditado preenche a busca de área que já existe');
  await page.close();
}
{
  const { page, errors } = await novaPagina({ suporte: false, fila: [] }, urlProf);
  await esperar(500);
  const r = await page.evaluate(() => ({
    mics: document.querySelectorAll('.btn-mic').length,
    cartoes: document.querySelectorAll('.maga-card').length,
    vitrine: Boolean(document.getElementById('btnVitrine')),
  }));
  ok(r.mics === 0 && r.cartoes === 0 && r.vitrine, 'H10 Desafio sem suporte: nada de voz aparece e a página segue igual', JSON.stringify(r));
  ok(errors.length === 0, 'H11 sem erros de página', errors.join(' | '));
  await page.close();
}

await browser.close();
console.log(`\n== teste-microfone-voz: ${pass} PASS, ${fail} FAIL ==`);
process.exit(fail ? 1 : 0);
