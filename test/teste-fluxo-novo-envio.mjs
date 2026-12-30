// Teste de ponta a ponta LOCAL do FLUXO NOVO DE ENVIO (22 dez 2026):
// currículo ESTAGIADO primeiro -> confirmação do celular -> destinos
// (vaga / Banco / os dois) -> convite do Desafio (resultado por token
// de uso único) -> conclusão que CRIA a participação e o código único.
// Mesmo padrão dos demais testes: painel + área no mesmo servidor, KV
// em memória compartilhado, provedor de confirmação falso.
// TUDO fictício. Rode: node test/teste-fluxo-novo-envio.mjs
import http from 'node:http';
import { createRequire } from 'node:module';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = process.env.PANEL_API_KEY || 'test-key';

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');

// ---------- fixture: PDF mínimo (mesma técnica de teste-curriculo) ----------
function pdfFake(linhas, numPaginas = 1) {
  const esc = (s) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const content = linhas.map((l, i) => `BT /F1 12 Tf 50 ${720 - i * 18} Td (${esc(l)}) Tj ET`).join('\n');
  const objs = [];
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  const kids = [];
  for (let i = 0; i < numPaginas; i++) kids.push(`${4 + i * 2} 0 R`);
  objs[2] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${numPaginas} >>`;
  objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  for (let i = 0; i < numPaginas; i++) {
    const pageObj = 4 + i * 2;
    const contObj = 5 + i * 2;
    objs[pageObj] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${contObj} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`;
    const c = i === 0 ? content : '';
    objs[contObj] = `<< /Length ${Buffer.byteLength(c, 'latin1')} >>\nstream\n${c}\nendstream`;
  }
  let out = '%PDF-1.4\n';
  const total = 3 + numPaginas * 2;
  for (let n = 1; n <= total; n++) out += `${n} 0 obj\n${objs[n]}\nendobj\n`;
  out += 'trailer << /Root 1 0 R >>\n%%EOF';
  return Buffer.from(out, 'latin1');
}
const TEXTO_JULIANA = [
  'Juliana Amostra Teste',
  'E-mail: juliana.teste@exemplo.com',
  'WhatsApp: (11) 90000-1111',
  'Nascimento: 10/05/1995',
  'CEP: 01311-200',
  'São Paulo - SP',
  'Experiência com vendas e atendimento.',
];
// Desde a correção das 08:36, a conferência roda TAMBÉM no envio:
// os currículos destes cenários trazem o número do próprio remetente
// (quem envia com número diferente do CV é barrado com 409 — a prova
// desse bloqueio está no teste-correcao-envio-0836).
const textoCvNumero = (digitos) => [
  'Juliana Amostra Teste',
  'E-mail: juliana.teste@exemplo.com',
  'WhatsApp: (' + digitos.slice(0, 2) + ') ' + digitos.slice(2, 7) + '-' + digitos.slice(7),
  'Nascimento: 10/05/1995',
  'CEP: 01311-200',
  'São Paulo - SP',
  'Experiência com vendas e atendimento.',
];
const TEXTO_SEM_NOME = [
  'Currículo profissional',
  'E-mail: contato@exemplo.com',
  'Atendimento ao público e vendas.',
];

// ---------- servidor ----------
const enviados = new Map();
const server = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    try { req.body = raw ? JSON.parse(raw) : {}; } catch { req.body = {}; }
    if (req.url.startsWith('/fake-send')) {
      enviados.set(String(req.body.celular), String(req.body.codigo));
      res.statusCode = 200; res.setHeader('Content-Type', 'application/json');
      return res.end('{"ok":true}');
    }
    if (req.url.startsWith('/api/participante')) return participante(req, res);
    return panel(req, res);
  });
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
process.env.CONFIRM_WEBHOOK_URL = `${base}/fake-send`;

async function call(rota, action, extra = {}, key = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (key) headers['x-panel-key'] = key;
  const resp = await fetch(`${base}${rota}`, { method: 'POST', headers, body: JSON.stringify({ action, ...extra }) });
  return { status: resp.status, data: await resp.json().catch(() => ({})) };
}
const painel = (action, extra, key) => call('/api/panel', action, extra, key);
const area = (action, extra) => call('/api/participante', action, extra);
async function confirmar(celular) {
  const r1 = await area('solicitarConfirmacao', { celular });
  if (r1.status !== 200) throw new Error(`solicitarConfirmacao ${celular}: ${r1.status} ${JSON.stringify(r1.data)}`);
  const r2 = await area('confirmarCodigo', { celular, codigo: enviados.get(celular) });
  if (r2.status !== 200) throw new Error(`confirmarCodigo ${celular}: ${r2.status}`);
  return r2.data.token;
}
const b64 = (buf) => buf.toString('base64');

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}

// ---------- preparação: um recrutador para conferir o painel ----------
const USERS = [{ id: 'danilo', label: 'Danilo', role: 'recruiter', senha: 'Teste!Danilo#2026' }];
await painel('seedUsers', { users: USERS.map((u) => ({ id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha) })) }, process.env.PANEL_API_KEY);
let r = await painel('login', { username: 'danilo', password: USERS[0].senha });
const tokDanilo = r.data.token;
function cnpjTeste(base12) {
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const rr = s % 11; return rr < 2 ? 0 : 11 - rr; };
  return base12 + String(dig(base12)) + String(dig(base12 + dig(base12)));
}
await painel('saveIdentification', { token: tokDanilo, nome: 'Danilo Teste', cargo: 'Recrutador', nomeFantasia: 'Empresa Teste', cnpj: cnpjTeste('112223330001'), centroCusto: 'Matriz', emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });

const CEL1 = '11911112222';
// (25 dez 2026, Etapa "9 a mais": CEL2 era 21933334444 — formato que
// a PREVENÇÃO nova barra de propósito (fixo com 9 a mais). Trocado
// por 21963334444, celular inequívoco; os cenários não mudam.)
const CEL2 = '21963334444';
const CEL3 = '31955556666';
const CEL4 = '41977778888';

// ---------- 1) estágio: validações ----------
r = await area('estagiarCurriculo', { nomeArquivo: 'cv.txt', arquivoBase64: b64(Buffer.from('texto puro, nao e curriculo')) });
check('estagiar: formato fora da lista → 400', r.status === 400, `status=${r.status}`);
r = await area('estagiarCurriculo', { nomeArquivo: 'cv6.pdf', arquivoBase64: b64(pdfFake(TEXTO_JULIANA, 6)) });
check('estagiar: PDF de 6 páginas → 400 (limite de 4)', r.status === 400 && /4 páginas/.test(r.data.error || ''), `status=${r.status} ${JSON.stringify(r.data)}`);
{
  const grande = Buffer.alloc(5 * 1024 * 1024 + 10, 0x20);
  grande.write('%PDF-1.4', 0, 'latin1');
  r = await area('estagiarCurriculo', { nomeArquivo: 'grande.pdf', arquivoBase64: b64(grande) });
  check('estagiar: arquivo > 5 MB → 400', r.status === 400, `status=${r.status}`);
}
const CAMPOS_VARREDURA = ['status', 'rotulo', 'faltantes', 'sensiveis', 'nomeExtraido', 'celularExtraido', 'paginas'];
r = await area('estagiarCurriculo', { nomeArquivo: 'cv.pdf', arquivoBase64: b64(pdfFake(textoCvNumero('11911112222'))) });
check('estagiar: PDF completo → token + resumo sem NENHUM campo da varredura (ENVIO EXPRESS: sugestões à parte, só nome/celular/profissao)',
  r.status === 200 && /^[0-9a-f]{64}$/.test(r.data.stagedToken || '') && r.data.curriculo && r.data.curriculo.nomeArquivo === 'cv.pdf'
  && CAMPOS_VARREDURA.every((k) => !(k in r.data.curriculo))
  && (!r.data.curriculo.sugestoes || Object.keys(r.data.curriculo.sugestoes).every((k) => ['nome', 'celular', 'celulares', 'profissao', 'lido'].includes(k))),
  JSON.stringify(r.data));
check('estagiar: ENVIO EXPRESS — a sugestão confiante do celular do CV vem no resumo (pré-preenchimento)',
  !!(r.data.curriculo.sugestoes && r.data.curriculo.sugestoes.celular === '11911112222' && r.data.curriculo.sugestoes.nome === 'Juliana Amostra Teste'),
  JSON.stringify(r.data.curriculo));
const staged1 = r.data.stagedToken;
r = await area('estagiadoResumo', { stagedToken: staged1 });
check('estagiadoResumo com o token → resumo NEUTRO do anexo (sem varredura)',
  r.status === 200 && r.data.curriculo.nomeArquivo === 'cv.pdf' && CAMPOS_VARREDURA.every((k) => !(k in r.data.curriculo)),
  JSON.stringify(r.data));
r = await area('estagiadoResumo', { stagedToken: 'a'.repeat(64) });
check('estagiadoResumo com token inexistente → 404', r.status === 404, `status=${r.status}`);
check('constantes: TTL do estágio = 24h e do resultado = 2h',
  participante.STAGE_TTL_S === 24 * 3600 && participante.RESULT_TTL_S === 2 * 3600,
  `${participante.STAGE_TTL_S}/${participante.RESULT_TTL_S}`);

// ---------- 2) resultado: depósito anônimo por token ----------
r = await area('registrarResultado', { resultado: { desafio: 'Desafio das Profissões', area: 'Desafio das Profissões', pontuacao: -5, acertos: 9, total_questoes: 7 } });
check('registrarResultado inválido (acertos > total) → 400', r.status === 400, `status=${r.status}`);
r = await area('registrarResultado', { resultado: { desafio: 'Desafio das Profissões', area: 'Desafio das Profissões', pontuacao: 800, acertos: 6, questoes_respondidas: 7, total_questoes: 7, nivel: 'Bem preparado', detalhe: '1) acertou', origem: 'direto' } });
check('registrarResultado válido → token de uso único', r.status === 200 && /^[0-9a-f]{64}$/.test(r.data.resultadoToken || ''), JSON.stringify(r.data));
const resTok1 = r.data.resultadoToken;

// ---------- 3) conclusão SEM sessão e SEM celular → 400 ----------
// INVERSÃO DA ROTA (22 dez 2026): o primeiro envio não pede mais
// SMS — sem sessão, quem manda é o celular DIGITADO no corpo. Sem
// celular (ou curto demais), o envio não conclui: 400, nunca 401
// (ninguém fica trancado pra fora por falta de código).
r = await area('concluirEnvio', { stagedToken: staged1, destinos: { vaga: { texto: 'Vendedora' } } });
check('concluir sem sessão e sem celular → 400', r.status === 400, `status=${r.status}`);
r = await area('concluirEnvio', { stagedToken: staged1, celular: '123', destinos: { vaga: { texto: 'Vendedora' } } });
check('concluir sem sessão e com celular curto demais → 400', r.status === 400, `status=${r.status}`);

// ---------- 4) conclusão completa: vaga + resultado ----------
const tokSess1 = await confirmar(CEL1);
r = await area('concluirEnvio', { token: tokSess1, stagedToken: staged1, destinos: {}, resultadoTokens: [resTok1] });
check('concluir sem destino nenhum → 400', r.status === 400, `status=${r.status}`);
r = await area('concluirEnvio', { token: tokSess1, stagedToken: staged1, destinos: { vaga: { texto: '  ' } } });
check('concluir vaga sem nome da vaga → 400', r.status === 400, `status=${r.status}`);
r = await area('concluirEnvio', { token: tokSess1, stagedToken: staged1, destinos: { vaga: { texto: 'Vendedora', origem: 'Planeta Marte' } } });
check('concluir com origem fora da lista → 400', r.status === 400, `status=${r.status}`);
r = await area('concluirEnvio', {
  token: tokSess1, stagedToken: staged1, nome: '',
  destinos: { vaga: { texto: 'Vendedora', origem: 'LinkedIn', area: 'Vendas' } },
  resultadoTokens: [resTok1], resultadoToken: resTok1,
});
check('concluir vaga + resultado → 200, código nasce, resultado anexado',
  r.status === 200 && /^\d+$/.test(String(r.data.codigo || '')) && r.data.resultadoAnexado === true && r.data.curriculo.caminho === 'vaga' && r.data.curriculo.origemVaga === 'LinkedIn',
  JSON.stringify(r.data));
const codigo1 = String(r.data.codigo);
check('nome veio da pré-varredura do currículo (Juliana)', r.data.primeiroNome === 'Juliana', JSON.stringify(r.data));
r = await area('estagiadoResumo', { stagedToken: staged1 });
check('após concluir, o estágio foi consumido (404)', r.status === 404, `status=${r.status}`);

// acompanhar acha quem enviou pelo fluxo novo
r = await area('consultar', { token: tokSess1, codigo: codigo1 });
check('acompanhar: consultar acha quem enviou (currículo + participação)',
  r.status === 200 && r.data.curriculo && r.data.participacoes.length === 1 && String(r.data.participacoes[0].pontuacao) === '800',
  JSON.stringify(r.data.participacoes || r.data));
// painel vê o registro com os selos
r = await painel('lookupParticipant', { token: tokDanilo, codigo: codigo1 });
check('painel: consulta traz a participação com o currículo E a triagem INTERNA gravada (verde)',
  r.status === 200 && r.data.participant && r.data.participant.celular === CEL1 && r.data.curriculo && r.data.curriculo.origemVaga === 'LinkedIn'
  && r.data.curriculo.status === 'verde' && Array.isArray(r.data.curriculo.faltantes),
  JSON.stringify((r.data.curriculo || r.data.participant) || r.data));
r = await painel('listParticipants', { token: tokDanilo });
{
  const todos = [...(r.data.completos || []), ...(r.data.outros || [])];
  const c = todos.find((p) => p.codigo === codigo1);
  check('painel: NÃO está em "só participaram" (tem currículo)', Boolean(c) && c.soParticipou === false, JSON.stringify(c || {}));
  check('painel: aba "só participaram" vazia no fluxo novo', (r.data.soParticiparam || []).length === 0, JSON.stringify(r.data.soParticiparam || []));
}

// token de resultado é de uso único
r = await area('estagiarCurriculo', { nomeArquivo: 'cv.pdf', arquivoBase64: b64(pdfFake(textoCvNumero('11911112222'))) });
const staged1b = r.data.stagedToken;
r = await area('concluirEnvio', { token: tokSess1, stagedToken: staged1b, destinos: { vaga: { texto: 'Vendedora', area: 'Vendas' } }, resultadoTokens: [resTok1], resultadoToken: resTok1 });
check('token de resultado reutilizado NÃO anexa de novo (e o envio passa)',
  r.status === 200 && r.data.resultadoAnexado === false && String(r.data.codigo) === codigo1, JSON.stringify(r.data));

// ---------- 5) mesmo celular = mesmo código; banco sem área = 400; os DOIS destinos ----------
const tokSess2 = await confirmar(CEL2);
r = await area('estagiarCurriculo', { nomeArquivo: 'cv.pdf', arquivoBase64: b64(pdfFake(textoCvNumero('21963334444'))) });
const staged2 = r.data.stagedToken;
r = await area('concluirEnvio', { token: tokSess2, stagedToken: staged2, nome: 'Juliana Amostra Teste', destinos: { banco: {} } });
check('banco SEM área → 400 (envio não completa)', r.status === 400, `status=${r.status}`);
r = await area('concluirEnvio', { token: tokSess2, stagedToken: staged2, nome: 'Juliana Amostra Teste', destinos: { vaga: { texto: 'Atendente', origem: 'Indicação', area: 'Atendimento e Call Center' }, banco: { area: 'Vendas' } } });
check('os DOIS destinos → caminhos [vaga, banco] gravados',
  r.status === 200 && Array.isArray(r.data.curriculo.caminhos) && r.data.curriculo.caminhos.join() === 'vaga,banco' && r.data.curriculo.areaInteresse === 'Vendas',
  JSON.stringify(r.data.curriculo || r.data));
const codigo2 = String(r.data.codigo);
check('envio SEM teste é aceito (resultadoAnexado=false)', r.data.resultadoAnexado === false, JSON.stringify(r.data));
r = await area('consultar', { token: tokSess2, codigo: codigo2 });
check('sem teste: acompanhar acha o registro e NENHUM resultado/pontuação foi anexado',
  r.status === 200 && Boolean(r.data.curriculo) && r.data.participacoes.every((p) => !p.pontuacao),
  JSON.stringify(r.data.participacoes || r.data));
// segundo envio do mesmo celular -> mesmo código
r = await area('estagiarCurriculo', { nomeArquivo: 'cv.pdf', arquivoBase64: b64(pdfFake(textoCvNumero('21963334444'))) });
const staged2b = r.data.stagedToken;
r = await area('concluirEnvio', { token: tokSess2, stagedToken: staged2b, nome: 'Juliana Amostra Teste', destinos: { banco: { area: 'Vendas' } } });
check('mesmo celular = mesmo código único', r.status === 200 && String(r.data.codigo) === codigo2, JSON.stringify(r.data));

// ---------- 6) REGRA NOVA das participações (Augusto + Fábio, 22 dez 10:37/10:40):
// o direito nasce NO ENVIO — até 2 por nível (Fácil, Médio, Desafiador)
// = até 6 neste envio; vale a MELHOR pontuação; concluiu, acabou;
// novo envio de currículo = direito novo (SEM trava por dia).
async function depositar(pontuacao, dificuldade) {
  const rr = await area('registrarResultado', { resultado: { desafio: 'Desafio das Profissões', area: 'Desafio das Profissões', pontuacao, acertos: 5, questoes_respondidas: 7, total_questoes: 7, dificuldade } });
  return rr.data.resultadoToken;
}
const tokSess3 = await confirmar(CEL3);
const tA = await depositar(500, 'facil'); const tB = await depositar(700, 'facil'); const tC = await depositar(900, 'facil');
r = await area('estagiarCurriculo', { nomeArquivo: 'cv.pdf', arquivoBase64: b64(pdfFake(textoCvNumero('31955556666'))) });
r = await area('concluirEnvio', { token: tokSess3, stagedToken: r.data.stagedToken, nome: 'Juliana Amostra Teste', destinos: { vaga: { texto: 'Vendedora', area: 'Vendas' } }, resultadoTokens: [tA, tB, tC], resultadoToken: tB });
check('3 resultados do MESMO nível (Fácil) num envio → trava do nível: nenhum anexa, mas o ENVIO passa',
  r.status === 200 && r.data.resultadoAnexado === false && r.data.avisoTentativas === 'limite-tentativas', JSON.stringify(r.data));
const codigo3 = String(r.data.codigo);
// o direito era DESTE envio e morreu com ele: um NOVO envio do mesmo
// celular, no MESMO dia, com 1 resultado → ANEXA (nada de trava por dia)
const tD = await depositar(600, 'medio');
r = await area('estagiarCurriculo', { nomeArquivo: 'cv.pdf', arquivoBase64: b64(pdfFake(textoCvNumero('31955556666'))) });
r = await area('concluirEnvio', { token: tokSess3, stagedToken: r.data.stagedToken, nome: 'Juliana Amostra Teste', destinos: { vaga: { texto: 'Vendedora', area: 'Vendas' } }, resultadoTokens: [tD], resultadoToken: tD });
check('novo envio = direito novo: 1 resultado no mesmo dia ANEXA (sem trava por dia)',
  r.status === 200 && r.data.resultadoAnexado === true && r.data.tentativasUso && r.data.tentativasUso.medio === 1 && r.data.tentativasUso.total === 1, JSON.stringify(r.data));

// celular novo: 2 resultados de níveis diferentes, vale a MELHOR
// pontuação (não a escolhida) — e o uso por nível fica gravado
const tokSess4 = await confirmar(CEL4);
const tE = await depositar(400, 'facil'); const tF = await depositar(950, 'medio');
r = await area('estagiarCurriculo', { nomeArquivo: 'cv.pdf', arquivoBase64: b64(pdfFake(textoCvNumero('41977778888'))) });
r = await area('concluirEnvio', { token: tokSess4, stagedToken: r.data.stagedToken, nome: 'Juliana Amostra Teste', destinos: { banco: { area: 'Vendas' } }, resultadoTokens: [tE, tF], resultadoToken: tE });
check('2 resultados (Fácil 400 + Médio 950) → anexa a MELHOR (950), mesmo escolhendo a outra',
  r.status === 200 && r.data.resultadoAnexado === true && r.data.tentativasUso && r.data.tentativasUso.facil === 1 && r.data.tentativasUso.medio === 1 && r.data.tentativasUso.desafiador === 0 && r.data.tentativasUso.total === 2, JSON.stringify(r.data));
const codigo4 = String(r.data.codigo);
r = await area('consultar', { token: tokSess4, codigo: codigo4 });
check('participação registrada com a MELHOR pontuação (950)',
  r.status === 200 && r.data.participacoes.length === 1 && String(r.data.participacoes[0].pontuacao) === '950', JSON.stringify(r.data.participacoes || r.data));
r = await painel('lookupParticipant', { token: tokDanilo, codigo: codigo4 });
check('painel: o registro guarda o uso por nível (Fácil 1, Médio 1, Desafiador 0, total 2 de 6)',
  r.status === 200 && r.data.participant && r.data.participant.tentativasUso && r.data.participant.tentativasUso.total === 2 && r.data.participant.tentativasUso.facil === 1 && r.data.participant.tentativasUso.medio === 1 && r.data.participant.tentativasUso.desafiador === 0,
  JSON.stringify((r.data.participant || {}).tentativasUso || r.data));
// 6 de uma vez (2 por nível): anexa a melhor de todas e o uso fecha em 6
const t6a = await depositar(100, 'facil'); const t6b = await depositar(200, 'facil');
const t6c = await depositar(300, 'medio'); const t6d = await depositar(400, 'medio');
const t6e = await depositar(500, 'dificil'); const t6f = await depositar(800, 'dificil');
r = await area('estagiarCurriculo', { nomeArquivo: 'cv.pdf', arquivoBase64: b64(pdfFake(textoCvNumero('41977778888'))) });
r = await area('concluirEnvio', { token: tokSess4, stagedToken: r.data.stagedToken, nome: 'Juliana Amostra Teste', destinos: { banco: { area: 'Vendas' } }, resultadoTokens: [t6a, t6b, t6c, t6d, t6e, t6f], resultadoToken: t6a });
check('6 participações (2 por nível) → anexa a melhor (800) e o uso fecha em 6 de 6',
  r.status === 200 && r.data.resultadoAnexado === true && r.data.tentativasUso && r.data.tentativasUso.total === 6 && r.data.tentativasUso.desafiador === 2, JSON.stringify(r.data));
r = await area('consultar', { token: tokSess4, codigo: codigo4 });
check('a melhor das 6 (800) é a pontuação que ficou', r.status === 200 && String(r.data.participacoes[r.data.participacoes.length - 1].pontuacao) === '800', JSON.stringify(r.data.participacoes || r.data));

// ---------- 7) nome: sem nome no currículo e sem nome digitado → 400 ----------
const tokSess5 = await confirmar('51966667777');
r = await area('estagiarCurriculo', { nomeArquivo: 'cv.pdf', arquivoBase64: b64(pdfFake(TEXTO_SEM_NOME)) });
const staged5 = r.data.stagedToken;
check('resumo público do estágio segue NEUTRO mesmo sem nome no currículo',
  r.status === 200 && r.data.curriculo && !('nomeExtraido' in r.data.curriculo) && !('status' in r.data.curriculo) && !('faltantes' in r.data.curriculo),
  JSON.stringify(r.data.curriculo || r.data));
r = await area('concluirEnvio', { token: tokSess5, stagedToken: staged5, destinos: { vaga: { texto: 'Atendente', area: 'Atendimento e Call Center' } } });
check('sem nome (nem do currículo, nem digitado) → 400', r.status === 400, `status=${r.status}`);
r = await area('concluirEnvio', { token: tokSess5, stagedToken: staged5, nome: 'Pessoa', destinos: { vaga: { texto: 'Atendente', area: 'Atendimento e Call Center' } } });
check('nome de UMA palavra só → 400 (nome completo obrigatório)', r.status === 400 && /nome completo/i.test(r.data.error || ''), `status=${r.status} ${JSON.stringify(r.data)}`);
r = await area('concluirEnvio', { token: tokSess5, stagedToken: staged5, nome: 'Pessoa Sem Nome No Cv', destinos: { vaga: { texto: 'Atendente', area: 'Atendimento e Call Center' } } });
check('com o nome digitado no Passo 3 → conclui', r.status === 200 && r.data.primeiroNome === 'Pessoa', JSON.stringify(r.data));

// ---------- 7b) TRAVAS DO ALERTA (Augusto + Fábio, 22 dez 10:37): área nos DOIS destinos + área LIVRE ----------
const tokSess7 = await confirmar('71966665555');
r = await area('estagiarCurriculo', { nomeArquivo: 'cv.pdf', arquivoBase64: b64(pdfFake(textoCvNumero('71966665555'))) });
const staged7 = r.data.stagedToken;
r = await area('concluirEnvio', { token: tokSess7, stagedToken: staged7, nome: 'Juliana Amostra Teste', destinos: { vaga: { texto: 'Atendente' } } });
check('vaga SEM área → 400 "Falta escolher a sua área" (o currículo NÃO sai)', r.status === 400 && /Falta escolher a sua área/.test(r.data.error || ''), `status=${r.status} ${JSON.stringify(r.data)}`);
r = await area('concluirEnvio', { token: tokSess7, stagedToken: staged7, nome: 'Juliana Amostra Teste', destinos: { vaga: { texto: 'Atendente', area: 'Piloto de Drone Agrícola' } } });
check('vaga com área LIVRE (fora da lista) → conclui e a área fica no registro', r.status === 200 && r.data.curriculo && r.data.curriculo.areaVaga === 'Piloto de Drone Agrícola', JSON.stringify(r.data.curriculo || r.data));
const codigo7 = String(r.data.codigo);
r = await painel('lookupParticipant', { token: tokDanilo, codigo: codigo7 });
check('painel: a área LIVRE da vaga aparece no cartão (p.area)', r.status === 200 && r.data.participant && r.data.participant.area === 'Piloto de Drone Agrícola', JSON.stringify((r.data.participant || {}).area || r.data));
r = await area('estagiarCurriculo', { nomeArquivo: 'cv.pdf', arquivoBase64: b64(pdfFake(textoCvNumero('71966665555'))) });
r = await area('concluirEnvio', { token: tokSess7, stagedToken: r.data.stagedToken, nome: 'Juliana Amostra Teste', destinos: { banco: { area: 'Técnico de Palco e Iluminação' } } });
check('Banco com área LIVRE (fora da lista) → conclui e grava a área digitada', r.status === 200 && r.data.curriculo && r.data.curriculo.areaInteresse === 'Técnico de Palco e Iluminação', JSON.stringify(r.data.curriculo || r.data));

// ---------- 8) descarte + expiração do estágio ----------
// Expiração real (TTL 24h) não dá para esperar no teste: o que se prova
// aqui é o comportamento equivalente — token descartado/expirado se
// comporta igual (404 no resumo e 400 na conclusão), e o TTL gravado é
// o documentado (checagem das constantes acima).
r = await area('estagiarCurriculo', { nomeArquivo: 'cv.pdf', arquivoBase64: b64(pdfFake(textoCvNumero('11911112222'))) });
const stagedX = r.data.stagedToken;
r = await area('descartarEstagiado', { stagedToken: stagedX });
check('descartarEstagiado → ok', r.status === 200 && r.data.descartado === true, JSON.stringify(r.data));
r = await area('estagiadoResumo', { stagedToken: stagedX });
check('após descarte (equivale ao vencido): resumo → 404', r.status === 404, `status=${r.status}`);
r = await area('concluirEnvio', { token: tokSess1, stagedToken: stagedX, destinos: { vaga: { texto: 'Vendedora' } } });
check('concluir com estágio vencido/descartado → 400', r.status === 400, `status=${r.status}`);

// ---------- 9) exclusão definitiva apaga TUDO (inclusive estagiado) ----------
// CEL1 confirma de novo, estagia um anexo novo e exclui pela Área.
const tokSess1b = await confirmar(CEL1);
r = await area('estagiarCurriculo', { token: tokSess1b, nomeArquivo: 'cv.pdf', arquivoBase64: b64(pdfFake(textoCvNumero('11911112222'))) });
const stagedDel = r.data.stagedToken;
check('estágio amarrado à sessão nasce ok', r.status === 200, JSON.stringify(r.data));
r = await area('excluirMeusDados', { token: tokSess1b, codigo: codigo1, confirmar: true, stagedToken: stagedDel });
check('exclusão definitiva ok e apaga o estagiado junto', r.status === 200 && r.data.excluido === true && (r.data.resumo.estagiadosApagados || 0) >= 1, JSON.stringify(r.data.resumo || r.data));
r = await area('estagiadoResumo', { stagedToken: stagedDel });
check('estagiado do excluído sumiu (404)', r.status === 404, `status=${r.status}`);
r = await painel('lookupParticipant', { token: tokDanilo, codigo: codigo1 });
check('painel não acha mais o excluído', r.status === 404, `status=${r.status}`);
// e o celular excluído NÃO ressuscita pelo fluxo novo
const tokSess1c = await confirmar(CEL1);
r = await area('estagiarCurriculo', { nomeArquivo: 'cv.pdf', arquivoBase64: b64(pdfFake(textoCvNumero('11911112222'))) });
r = await area('concluirEnvio', { token: tokSess1c, stagedToken: r.data.stagedToken, nome: 'Juliana Amostra Teste', destinos: { vaga: { texto: 'Vendedora' } } });
check('celular com exclusão definitiva NÃO ressuscita pelo envio → 403', r.status === 403, `status=${r.status} ${JSON.stringify(r.data)}`);

// ---------- 10) origem "chancenavaga.com.br" (pedido do Augusto, 22 dez 01:41) ----------
// A opção entra no TOPO da lista "Onde você viu essa vaga?": a página
// mostra e o servidor ACEITA e GRAVA como qualquer outra origem.
{
  const { readFileSync } = await import('node:fs');
  const html = readFileSync(new URL('../participante/index.html', import.meta.url), 'utf8');
  // ENVIO EXPRESS (29 dez 2026): o select "Onde você viu essa
  // vaga?" SAIU da página — a origem chega pelo PARÂMETRO do link
  // (?origem=) e o origemDoEnvio() resolve: nome conhecido da lista
  // (chancenavaga.com.br no topo), slug limpo ou "direto".
  const corpoOrigem = html.slice(html.indexOf('function origemDoEnvio()'), html.indexOf('function origemDoEnvio()') + 900);
  const iNova = corpoOrigem.indexOf('chancenavaga.com.br');
  const iLinkedIn = corpoOrigem.indexOf('LinkedIn');
  check('página: ENVIO EXPRESS — origem pelo parâmetro: chancenavaga.com.br ANTES do LinkedIn na lista do origemDoEnvio (e sem o select antigo)',
    html.includes('function origemDoEnvio()') && iNova > 0 && iLinkedIn > iNova && !html.includes('id="env-origem"'), `nova=${iNova} linkedin=${iLinkedIn}`);
}
const tokSess6 = await confirmar('61988887777');
r = await area('estagiarCurriculo', { nomeArquivo: 'cv.pdf', arquivoBase64: b64(pdfFake(textoCvNumero('61988887777'))) });
const staged6 = r.data.stagedToken;
r = await area('concluirEnvio', { token: tokSess6, stagedToken: staged6, nome: 'Juliana Amostra Teste', destinos: { vaga: { texto: 'Atendente', origem: 'chancenavaga.com.br', area: 'Atendimento e Call Center' } } });
check('origem chancenavaga.com.br → conclui 200 e fica GRAVADA no currículo',
  r.status === 200 && r.data.curriculo && r.data.curriculo.origemVaga === 'chancenavaga.com.br',
  JSON.stringify(r.data.curriculo || r.data));

console.log(`\n== teste-fluxo-novo-envio: ${pass} PASS, ${fail} FAIL ==`);
server.close();
process.exit(fail ? 1 : 0);
