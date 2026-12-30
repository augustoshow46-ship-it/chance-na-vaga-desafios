// Teste da ETAPA 64 — CARTÃO LEVE EM BLOCOS + RECADO AO CANDIDATO
// (ordem do Augusto, 26 dez 2026, 14:23: "quando abre o cartão, abre
// um quilômetro de texto — tem que ser uma coisa leve, informações
// primordiais na frente, organizado") + a Fase 2C do desenho da Maga
// no painel (seção 8): o RECADO que a equipe escreve no cartão e o
// candidato LÊ na Área dele ("✉️ Recados da equipe").
// Prova:
//  A) API do painel: addCandidateNote/editCandidateNote/
//     removeCandidateNote — escrever, editar (só o autor ou admin),
//     apagar (autor, admin ou diretoria desbloqueada), texto vazio
//     400, código inexistente 404, SEPARAÇÃO POR EMPRESA (link
//     restrito: quem não vê o candidato não escreve — 404) e a
//     exclusão definitiva apagando os recados junto.
//  B) ÁREA do participante (fluxo real de envio): o recado aparece
//     no consultar DEPOIS da validação do celular, some ao apagar e
//     some de vez na AUTOEXCLUSÃO (chave KV apagada, provado direto).
//  C) NAVEGADOR (API simulada): o cartão abre LEVE — topo com o
//     essencial e 7 blocos FECHADOS; abrir um bloco fecha o outro;
//     a conferência vira resumo de 1 linha com "Ver detalhes"; o
//     bloco ✉️ escreve de verdade (a ação certa sai pela API
//     simulada) e o aviso anti-promessa segura o envio até confirmar;
//     o botão Anotar abre o bloco da observação; a LISTA de
//     currículos (cvItemHtml) mostra o destino VISÍVEL com os
//     detalhes escondidos; o cartão do IMPORTADO segue o mesmo
//     padrão, sem perder "Para ficar completo, falta:".
// TUDO fictício. Rode: PANEL_TESTE_AGORA_ISO=2026-12-29T12:00:00-03:00 node test/teste-cartao-leve-recado.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = process.env.PANEL_API_KEY || 'chave-teste-local';

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}

/* ================= A) API do painel ================= */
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

const USERS = [
  { id: 'augusto', label: 'Augusto (admin)', role: 'admin', senha: 'Teste!Augusto#2026', senha2: '24681357' },
  { id: 'aline', label: 'Aline', role: 'recruiter', senha: 'Teste!Aline#2026', senha2: '13572468' },
  { id: 'danilo', label: 'Danilo', role: 'recruiter', senha: 'Teste!Danilo#2026' },
  { id: 'sueli', label: 'Sueli', role: 'recruiter', senha: 'Teste!Sueli#2026' },
];
function cnpjTeste(base12) {
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return base12 + String(dig(base12)) + String(dig(base12 + dig(base12)));
}
const CNPJ_GRUPO = cnpjTeste('112223330001');
await painel('seedUsers', {
  users: USERS.map((u) => ({
    id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha),
    ...(u.senha2 ? { dirHash: panel.hashPassword(u.senha2) } : {}),
  })),
}, process.env.PANEL_API_KEY);
await painel('syncParticipants', {
  records: [
    { codigo: '7001', nome: 'RECADO TESTE UM', celular: '11977776666', desafio: 'Desafio das Profissões', area: 'Cobrança', origem: 'whatsapp', data_hora: '26/12/2026 09:00:00', questoes_respondidas: '7', total_questoes: '7', acertos: '6', pontuacao: '900', vaga: 'Agente de Cobrança', nivel: '', detalhe: 'detalhe' },
  ],
}, process.env.PANEL_API_KEY);
// Participante de LINK RESTRITO (só a Sueli enxerga) — planta direta
// no KV local, mesmo padrão do teste da Etapa 62.
const KV = globalThis.__panelLocalKv;
KV.set('panel:vagalink:link64', { value: JSON.stringify({ id: 'link64', vagaTexto: 'Gerente (teste)', empresaNome: 'Empresa Teste', modalidade: 'A', ativo: true, recrutadores: ['sueli'] }), exp: null });
KV.set('panel:vagalink:index', { __set: true, members: new Set(['link64']), exp: null });
KV.set('panel:participant:7002', { value: JSON.stringify({ codigo: '7002', nome: 'RECADO TESTE RESTRITO', celular: '11977776667', area: 'Gestão', vaga: 'Gerente', data_hora: '26/12/2026 09:00:00', pontuacao: '500', origem: 'teste', vagaLinkId: 'link64' }), exp: null });
KV.get('panel:participants:index').members.add('7002');

async function login(id) {
  const u = USERS.find((x) => x.id === id);
  const r = await painel('login', { username: id, password: u.senha });
  if (r.status !== 200) throw new Error(`login ${id}: ${r.status} ${JSON.stringify(r.data)}`);
  return r.data.token;
}
const identDe = (nome, cargo, cnpj, senha2) => ({
  nome, cargo, nomeFantasia: 'Empresa Teste', cnpj, centroCusto: 'Matriz',
  emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000',
  ...(senha2 ? { senha2 } : {}),
});
const tokDanilo = await login('danilo');
await painel('saveIdentification', { token: tokDanilo, ...identDe('Danilo Teste', 'Recrutador', CNPJ_GRUPO) });
const tokAline = await login('aline');
// A Aline se identifica com cargo comum (quem tem a 2ª senha E declara
// cargo de diretoria é obrigado a digitá-la já na identificação —
// regra do item 13): esta sessão nasce identificada e TRAVADA, que é
// o estado que a prova A11 precisa.
await painel('saveIdentification', { token: tokAline, ...identDe('Aline Teste', 'Gerente de RH', CNPJ_GRUPO) });
const tokSueli = await login('sueli');
await painel('saveIdentification', { token: tokSueli, ...identDe('Sueli Teste', 'Recrutadora', cnpjTeste('445556660001')) });
const tokAugusto = await login('augusto');
await painel('saveIdentification', { token: tokAugusto, ...identDe('Augusto Teste', 'CEO', cnpjTeste('778889990001'), '24681357') });

// ---------- escrever ----------
let r = await painel('addCandidateNote', { token: tokDanilo, codigo: '7001', texto: 'Recebemos seu currículo; ele está em análise pela equipe.' });
check('A1: Danilo escreve um recado → 200 com o recado montado', r.status === 200 && r.data.ok === true && r.data.recado && typeof r.data.recado.id === 'string' && r.data.recado.meu === true, `status=${r.status} ${JSON.stringify(r.data)}`);
const recado1 = r.data.recado.id;
check('A2: o recado nasce com autor (1º nome + empresa) e data', r.data.recado.registradoPor.nome === 'Danilo' && r.data.recado.registradoPor.nomeFantasia === 'Empresa Teste' && Boolean(r.data.recado.ts));
r = await painel('addCandidateNote', { token: tokDanilo, codigo: '7001', texto: '   ' });
check('A3: recado vazio → 400', r.status === 400, `status=${r.status}`);
r = await painel('addCandidateNote', { token: tokDanilo, codigo: '99999999', texto: 'ninguém' });
check('A4: código inexistente → 404', r.status === 404, `status=${r.status}`);
r = await painel('lookupParticipant', { token: tokAline, codigo: '7001' });
check('A5: o cartão da Aline traz candidateNotes com o recado (meu=false, podeApagar=false)', r.status === 200 && Array.isArray(r.data.candidateNotes) && r.data.candidateNotes.length === 1 && r.data.candidateNotes[0].meu === false && r.data.candidateNotes[0].podeApagar === false, JSON.stringify(r.data.candidateNotes));

// ---------- editar: só o autor (ou admin) ----------
r = await painel('editCandidateNote', { token: tokAline, codigo: '7001', recadoId: recado1, texto: 'edição da Aline no recado do Danilo' });
check('A6: Aline (não autora, sem ser admin) editar o recado do Danilo → 403', r.status === 403, `status=${r.status}`);
r = await painel('editCandidateNote', { token: tokDanilo, codigo: '7001', recadoId: recado1, texto: 'Recebemos seu currículo; ele está em análise. Qualquer novidade aparece por aqui.' });
check('A7: o AUTOR edita o próprio recado → 200 com editadoEm', r.status === 200 && r.data.recado.texto.includes('Qualquer novidade') && Boolean(r.data.recado.editadoEm), `status=${r.status} ${JSON.stringify(r.data)}`);
r = await painel('editCandidateNote', { token: tokDanilo, codigo: '7001', recadoId: 'rec-inexistente', texto: 'x' });
check('A8: editar recado inexistente → 404', r.status === 404, `status=${r.status}`);

// ---------- apagar: autor, admin ou diretoria ----------
r = await painel('addCandidateNote', { token: tokAline, codigo: '7001', texto: 'Recado da Aline para o teste.' });
const recado2 = r.data.recado.id;
check('A9: Aline escreve o recado dela → 200', r.status === 200 && Boolean(recado2), `status=${r.status}`);
r = await painel('removeCandidateNote', { token: tokDanilo, codigo: '7001', recadoId: recado2 });
check('A10: Danilo (não autor, sem diretoria) apagar o recado da Aline → 403', r.status === 403, `status=${r.status}`);
// A Aline desta sessão NÃO desbloqueou a diretoria (saveIdentification
// sem senha2): apagar o recado do Danilo tem que falhar; depois de
// desbloquear, tem que passar.
r = await painel('removeCandidateNote', { token: tokAline, codigo: '7001', recadoId: recado1 });
check('A11: Aline sem diretoria desbloqueada apagar o recado do Danilo → 403', r.status === 403, `status=${r.status}`);
const tokAlineDir = await login('aline');
await painel('saveIdentification', { token: tokAlineDir, ...identDe('Aline Teste', 'Diretora de RH', CNPJ_GRUPO, '13572468') });
r = await painel('removeCandidateNote', { token: tokAlineDir, codigo: '7001', recadoId: recado1 });
check('A12: Aline com a DIRETORIA desbloqueada apaga o recado do Danilo → 200', r.status === 200 && r.data.ok === true, `status=${r.status}`);
r = await painel('lookupParticipant', { token: tokDanilo, codigo: '7001' });
check('A13: sobrou só o recado da Aline no cartão', r.status === 200 && r.data.candidateNotes.length === 1 && r.data.candidateNotes[0].id === recado2);
r = await painel('removeCandidateNote', { token: tokAugusto, codigo: '7001', recadoId: recado2 });
check('A14: o ADMIN apaga o recado de qualquer um → 200', r.status === 200, `status=${r.status}`);

// ---------- separação por empresa ----------
r = await painel('lookupParticipant', { token: tokDanilo, codigo: '7002' });
check('A15: o participante do link restrito é invisível pro Danilo (404)', r.status === 404, `status=${r.status}`);
r = await painel('addCandidateNote', { token: tokDanilo, codigo: '7002', texto: 'não devia escrever' });
check('A16: Danilo escrever no candidato restrito → 404 (nem sabe que existe)', r.status === 404, `status=${r.status}`);
r = await painel('addCandidateNote', { token: tokSueli, codigo: '7002', texto: 'Recado da Sueli, a recrutadora do link.' });
check('A17: a Sueli (recrutadora do link) escreve → 200', r.status === 200 && Boolean(r.data.recado && r.data.recado.id), `status=${r.status}`);

// ---------- exclusão definitiva apaga os recados ----------
await painel('addCandidateNote', { token: tokDanilo, codigo: '7001', texto: 'Último recado antes da exclusão.' });
check('A18: a chave panel:recados:7001 existe antes da exclusão', Boolean(KV.get('panel:recados:7001')));
r = await painel('excluirParticipante', { token: tokAugusto, codigo: '7001' });
check('A19: exclusão definitiva pelo admin desbloqueado → 200 com recadosApagados ≥ 1', r.status === 200 && r.data.resumo && r.data.resumo.recadosApagados >= 1, `status=${r.status} ${JSON.stringify(r.data.resumo || {})}`);
check('A20: a chave panel:recados:7001 SUMIU na exclusão', !KV.get('panel:recados:7001'));

/* ================= B) Área do participante ================= */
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
const b64 = (buf) => buf.toString('base64');
const textoCv = (digitos) => [
  'Recado Area Teste',
  'E-mail: recado.teste@exemplo.com',
  'WhatsApp: (' + digitos.slice(0, 2) + ') ' + digitos.slice(2, 7) + '-' + digitos.slice(7),
  'Nascimento: 10/05/1995',
  'CEP: 01311-200',
  'São Paulo - SP',
  'Experiência com atendimento ao público.',
];
async function confirmar(celular) {
  const r1 = await area('solicitarConfirmacao', { celular });
  if (r1.status !== 200) throw new Error(`solicitarConfirmacao ${celular}: ${r1.status} ${JSON.stringify(r1.data)}`);
  const r2 = await area('confirmarCodigo', { celular, codigo: enviados.get(celular) });
  if (r2.status !== 200) throw new Error(`confirmarCodigo ${celular}: ${r2.status} ${JSON.stringify(r2.data)}`);
  return r2.data.token;
}
const CEL_AREA = '11976543210';
r = await area('estagiarCurriculo', { nomeArquivo: 'cv.pdf', arquivoBase64: b64(pdfFake(textoCv(CEL_AREA))) });
check('B1: estagiar o currículo da candidata fictícia → 200', r.status === 200 && Boolean(r.data.stagedToken), `status=${r.status}`);
const stagedArea = r.data.stagedToken;
const tokSessArea = await confirmar(CEL_AREA);
r = await area('concluirEnvio', { token: tokSessArea, stagedToken: stagedArea, destinos: { vaga: { texto: 'Atendente', origem: 'LinkedIn', area: 'Atendimento e Call Center' } } });
check('B2: concluir o envio → 200 com o Código Único', r.status === 200 && /^\d{6,8}$/.test(String(r.data.codigo || '')), `status=${r.status} ${JSON.stringify(r.data)}`);
const codigoArea = String(r.data.codigo);
// Sem validação/sessão, o consultar NÃO entrega nada (o recado só é
// lido por quem validou o celular — a porta é a mesma de sempre).
r = await area('consultar', { codigo: codigoArea });
check('B3: consultar SEM sessão validada não entrega recados (nem a ficha)', r.status !== 200 && !JSON.stringify(r.data).includes('Recados'), `status=${r.status}`);
r = await painel('addCandidateNote', { token: tokDanilo, codigo: codigoArea, texto: 'Seu currículo foi recebido e está em análise pela equipe.' });
check('B4: Danilo escreve o recado pra candidata do fluxo real → 200', r.status === 200, `status=${r.status}`);
const recadoArea = r.data.recado.id;
r = await area('consultar', { token: tokSessArea, codigo: codigoArea });
check('B5: a candidata VALIDADA lê o recado no consultar (texto + 1º nome de quem mandou — ETAPA 98: SEM nome da empresa)', r.status === 200 && Array.isArray(r.data.recados) && r.data.recados.length === 1 && r.data.recados[0].texto.includes('está em análise') && r.data.recados[0].nome === 'Danilo' && !('nomeFantasia' in r.data.recados[0]) && !JSON.stringify(r.data.recados).includes('Empresa Teste'), `status=${r.status} ${JSON.stringify(r.data.recados || null)}`);
r = await painel('editCandidateNote', { token: tokDanilo, codigo: codigoArea, recadoId: recadoArea, texto: 'Seu currículo foi recebido, passou pela triagem e está em análise.' });
check('B6: Danilo edita o recado → 200', r.status === 200, `status=${r.status}`);
r = await area('consultar', { token: tokSessArea, codigo: codigoArea });
check('B7: a Área mostra o texto EDITADO', r.status === 200 && r.data.recados.length === 1 && r.data.recados[0].texto.includes('passou pela triagem'), JSON.stringify(r.data.recados || null));
r = await painel('removeCandidateNote', { token: tokDanilo, codigo: codigoArea, recadoId: recadoArea });
check('B8: Danilo apaga o recado → 200', r.status === 200, `status=${r.status}`);
r = await area('consultar', { token: tokSessArea, codigo: codigoArea });
check('B9: apagado no painel, o recado SOME da Área', r.status === 200 && Array.isArray(r.data.recados) && r.data.recados.length === 0, JSON.stringify(r.data.recados || null));
await painel('addCandidateNote', { token: tokDanilo, codigo: codigoArea, texto: 'Recado que vai sumir na autoexclusão.' });
check('B10: a chave de recados da candidata existe antes da autoexclusão', Boolean(KV.get(`panel:recados:${codigoArea}`)));
r = await area('excluirMeusDados', { token: tokSessArea, codigo: codigoArea, confirmar: true });
check('B11: autoexclusão da candidata → 200', r.status === 200, `status=${r.status} ${JSON.stringify(r.data)}`);
check('B12: a AUTOEXCLUSÃO apagou a chave de recados junto', !KV.get(`panel:recados:${codigoArea}`));
r = await painel('lookupParticipant', { token: tokDanilo, codigo: codigoArea });
check('B13: depois da autoexclusão, o painel não acha mais a candidata (404)', r.status === 404, `status=${r.status}`);

/* ================= C) Navegador — o cartão leve ================= */
const aqui = path.dirname(fileURLToPath(import.meta.url));
const ARQ = path.join(aqui, '..', 'painel', 'index.html');
const htmlPainel = fs.readFileSync(ARQ, 'utf8');
check('C1: a página tem a camada cartao-leve-css e as funções novas', htmlPainel.includes('<style id="cartao-leve-css">') && htmlPainel.includes('function montarCartaoLeve') && htmlPainel.includes('function recadosHtml') && htmlPainel.includes('function cvItemLeveHtml') && htmlPainel.includes('function montarCartaoImportadoLeve'));
check('C2: consultar() monta o cartão por montarCartaoLeve e o miolo de sempre segue no arquivo', htmlPainel.includes("$('resultado').innerHTML = montarCartaoLeve({") && htmlPainel.includes("await api('saveNote', { codigo: window._codigoAtual, texto: $('nota').value })"));
const htmlArea = fs.readFileSync(path.join(aqui, '..', 'participante', 'index.html'), 'utf8');
check('C3: a Área tem o bloco "✉️ Recados da equipe" com o aviso do WhatsApp oficial', htmlArea.includes('✉️ Recados da equipe') && htmlArea.includes('id="lista-recados"') && htmlArea.includes('WhatsApp oficial'));

function scriptMock() {
  window.__recados = [{ id: 'rec-teste-1', texto: 'Seu currículo está em análise pela equipe.', registradoPor: { nome: 'Danilo', nomeFantasia: 'Empresa Teste' }, ts: '2026-12-26T12:00:00.000Z', editadoEm: null, meu: true, podeApagar: true }];
  window.__apiLog = [];
  const participante = { nome: 'Maria Exemplo da Silva', codigo: '12345678', celular: '11987654321', area: 'Recepcionista', vaga: 'Recepcionista', pontuacao: 900, data_hora: '26/12/2026 09:00', completo: true, soParticipou: false, celularValidado: true, questoes_respondidas: 10, total_questoes: 10, acertos: 8, origem: 'teste', detalhe: null, tentativasUso: null };
  const curriculo = { status: 'verde', rotulo: 'Em ordem', nomeArquivo: 'cv-maria.pdf', tipo: 'pdf', paginas: 2, enviadoEm: '2026-12-26T12:00:00.000Z', faltantes: [], sensiveis: [], caminho: 'banco', caminhos: ['banco'] };
  const conferencia = { estado: 'divergente', certeza: true, noCurriculo: '11912345678', todos: ['11912345678'], validado: '11987654321' };
  window.fetch = async (url, opts) => {
    let body = {};
    try { body = JSON.parse((opts && opts.body) || '{}'); } catch (e) {}
    const a = body.action || '';
    window.__apiLog.push(a);
    const R = (obj) => ({ ok: true, status: 200, json: async () => obj, text: async () => JSON.stringify(obj) });
    if (a === 'login') return R({ ok: true, token: 'tok-teste', ident: { nome: 'Augusto Teste', nomeFantasia: 'Empresa Teste', cnpj: '' }, label: 'Admin' });
    if (a === 'me') return R({ ok: true, ident: { nome: 'Augusto Teste', nomeFantasia: 'Empresa Teste', cnpj: '' }, label: 'Admin', role: 'admin', temSenhaDiretoria: false, diretoriaDesbloqueada: false, canImportCurriculos: false });
    if (a === 'lookupParticipant') return R({ ok: true, participant: participante, cross: { consultedByOthers: [], invites: [], invitedByMe: false, reservation: null, hiring: null, naoContratacao: null, consultations: [{ nome: 'Danilo', nomeFantasia: 'Empresa Teste', ts: '2026-12-26T12:30:00.000Z' }] }, myFolders: ['banco'], myNote: '', groupAlert: null, groupObservations: [], groupImportAlert: null, curriculo, conferenciaCelular: conferencia, curriculoImportado: null, avisosCelular: false, candidateNotes: window.__recados });
    if (a === 'addCandidateNote') { const novo = { id: 'rec-' + Math.random().toString(36).slice(2, 8), texto: body.texto, registradoPor: { nome: 'Augusto', nomeFantasia: 'Empresa Teste' }, ts: new Date().toISOString(), editadoEm: null, meu: true, podeApagar: true }; window.__recados = [novo, ...window.__recados]; return R({ ok: true, recado: novo }); }
    if (a === 'saveNote') return R({ ok: true });
    return R({ ok: true });
  };
}
const esperar = (ms) => new Promise((r2) => setTimeout(r2, ms));
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 780 });
  let dialogoAcao = 'aceitar';
  page.on('dialog', async (d) => { if (dialogoAcao === 'aceitar') await d.accept(); else await d.dismiss(); });
  await page.evaluateOnNewDocument(scriptMock);
  await page.goto('file://' + ARQ, { waitUntil: 'load' });
  await esperar(500);
  await page.type('#usuario', 'augusto');
  await page.type('#senha', '000000');
  await page.click('#btn-entrar');
  await esperar(700);
  await page.evaluate(() => { consultarCodigo('12345678'); });
  await esperar(700);
  const topo = await page.evaluate(() => {
    const cartao = document.querySelector('#resultado .participante');
    if (!cartao) return null;
    const blocos = [...cartao.querySelectorAll('.bloco-cartao')];
    return {
      texto: cartao.innerText,
      nBlocos: blocos.length,
      titulos: blocos.map((b) => b.querySelector('.bloco-cab').innerText),
      todosFechados: blocos.every((b) => b.querySelector('.bloco-corpo').classList.contains('escondido')),
      alturaFechado: cartao.getBoundingClientRect().height,
      temAnotar: Boolean(cartao.querySelector('.btn-anotar-grande')),
      temFecharFim: Boolean(cartao.querySelector('.btn-fechar-cartao.grande')),
    };
  });
  check('C4: o cartão abre com o essencial no topo (nome, código, celular, área/vaga, destino Banco)', Boolean(topo) && topo.texto.includes('Maria Exemplo da Silva') && topo.texto.includes('12345678') && topo.texto.includes('Recepcionista') && topo.texto.includes('Banco de Oportunidades'), topo ? topo.texto.slice(0, 200) : 'sem cartão');
  check('C5: são 7 blocos, na ordem combinada', topo && topo.nBlocos === 7 && topo.titulos[0].includes('Currículo') && topo.titulos[1].includes('conferência') && topo.titulos[2].includes('Histórico') && topo.titulos[3].includes('observação') && topo.titulos[4].includes('grupo') && topo.titulos[5].includes('Recado') && topo.titulos[6].includes('Ações'), JSON.stringify(topo && topo.titulos));
  check('C6: todos os blocos nascem FECHADOS e o cartão fechado é curto (< 1500px a 390px)', topo && topo.todosFechados && topo.alturaFechado < 1500, `altura=${topo && topo.alturaFechado}`);
  check('C7: Anotar grande e Fechar no fim seguem no cartão', topo && topo.temAnotar && topo.temFecharFim);
  // Abre o bloco do currículo: só ele abre.
  const abre1 = await page.evaluate(() => {
    const cabs = [...document.querySelectorAll('#resultado .bloco-cab')];
    cabs[0].click();
    const corpos = [...document.querySelectorAll('#resultado .bloco-corpo')];
    return { abertos: corpos.map((c) => !c.classList.contains('escondido')), textoBloco: corpos[0].innerText };
  });
  check('C8: tocar em "📄 Currículo e arquivos" abre SÓ ele, com o currículo dentro', abre1.abertos[0] === true && abre1.abertos.slice(1).every((x) => x === false) && abre1.textoBloco.includes('Currículo na ferramenta'), JSON.stringify(abre1.abertos));
  // Conferência: resumo de 1 linha + detalhes escondidos.
  const conf = await page.evaluate(() => {
    const cabs = [...document.querySelectorAll('#resultado .bloco-cab')];
    cabs[1].click();
    const corpos = [...document.querySelectorAll('#resultado .bloco-corpo')];
    const det = document.getElementById('conf-completa');
    return { abertos: corpos.map((c) => !c.classList.contains('escondido')), resumo: corpos[1].innerText, detEscondido: det ? det.classList.contains('escondido') : null };
  });
  check('C9: abrir a conferência FECHA o bloco anterior (um por vez) e mostra o RESUMO de 1 linha', conf.abertos[1] === true && conf.abertos[0] === false && conf.resumo.includes('diferente') && conf.detEscondido === true, JSON.stringify(conf.abertos) + ' | ' + conf.resumo.slice(0, 120));
  const confDet = await page.evaluate(() => {
    const btn = [...document.querySelectorAll('#resultado button')].find((b) => b.textContent.includes('Ver detalhes da conferência'));
    btn.click();
    const det = document.getElementById('conf-completa');
    return { visivel: det && !det.classList.contains('escondido'), texto: det ? det.innerText : '' };
  });
  check('C10: "Ver detalhes da conferência" expande a nota completa', confDet.visivel && confDet.texto.length > 20, confDet.texto.slice(0, 120));
  // Recado: escrever de verdade (a ação sai pela API simulada).
  await page.evaluate(() => { [...document.querySelectorAll('#resultado .bloco-cab')][5].click(); });
  await esperar(200);
  const blocoRecado = await page.evaluate(() => {
    const corpo = [...document.querySelectorAll('#resultado .bloco-corpo')][5];
    return { temCampo: Boolean(corpo.querySelector('#recado-texto')), temGuia: corpo.innerText.includes('linguagem suave'), temExistente: corpo.innerText.includes('Seu currículo está em análise pela equipe.') };
  });
  check('C11: o bloco ✉️ tem o campo, o guia de linguagem suave e o recado já enviado', blocoRecado.temCampo && blocoRecado.temGuia && blocoRecado.temExistente, JSON.stringify(blocoRecado));
  await page.type('#recado-texto', 'Sua entrevista foi confirmada e a vaga é sua, pode contar que começa dia 5.');
  dialogoAcao = 'recusar';
  await page.evaluate(() => { document.querySelector('#recado-salvar').click(); });
  await esperar(300);
  let log = await page.evaluate(() => window.__apiLog);
  check('C12: texto com cara de PROMESSA é segurado pelo aviso (nada sai sem confirmar)', !log.includes('addCandidateNote'), JSON.stringify(log));
  dialogoAcao = 'aceitar';
  await page.evaluate(() => { document.querySelector('#recado-salvar').click(); });
  await esperar(700);
  log = await page.evaluate(() => window.__apiLog);
  check('C13: confirmando no aviso, o recado SAI pela ação addCandidateNote', log.includes('addCandidateNote'), JSON.stringify(log));
  // Anotar abre o bloco da observação e o campo fica na tela.
  await page.evaluate(() => { document.querySelector('#resultado .btn-anotar-grande').click(); });
  await esperar(800);
  const notaVis = await page.evaluate(() => {
    const nota = document.getElementById('nota');
    const corpo = nota.closest('.bloco-corpo');
    const rect = nota.getBoundingClientRect();
    return { blocoAberto: !corpo.classList.contains('escondido'), focado: document.activeElement === nota, naTela: rect.top >= 0 && rect.bottom <= window.innerHeight + 4 };
  });
  check('C14: o botão Anotar ABRE o bloco 📝, foca o campo e ele fica na tela', notaVis.blocoAberto && notaVis.focado && notaVis.naTela, JSON.stringify(notaVis));
  // Lista de currículos (Parte 3): destino visível, detalhes escondidos.
  const item = await page.evaluate(() => {
    const m = { nome: 'Lista Teste', codigo: '22223333', celular: '11987650002', status: 'orientar', rotulo: 'Orientar o candidato', celularValidado: false, nomeArquivo: 'cv-lista.pdf', tipo: 'pdf', paginas: 2, enviadoEm: '2026-12-26T10:00:00.000Z', caminho: 'banco', caminhos: ['banco'], faltantes: ['e-mail'], sensiveis: [], conferenciaCelular: { estado: 'incerto', certeza: false, noCurriculo: '', todos: [], validado: '11987650002' } };
    const caixa = document.createElement('div');
    caixa.innerHTML = cvItemHtml(m);
    document.body.appendChild(caixa);
    const det = caixa.querySelector('.cv-detalhes');
    const visivel = caixa.innerText;
    return { destinoVisivel: visivel.includes('Banco de Oportunidades'), detEscondido: det.classList.contains('escondido'), temResumoConf: visivel.includes('leitura incerta') };
  });
  check('C15: na LISTA, o destino (Banco) fica VISÍVEL no resumo e os detalhes nascem escondidos', item.destinoVisivel && item.detEscondido && item.temResumoConf, JSON.stringify(item));
  const itemDet = await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].filter((b) => b.textContent === 'Ver detalhes').pop();
    btn.click();
    const det = btn.closest('.participante').querySelector('.cv-detalhes');
    return { visivel: !det.classList.contains('escondido'), rotuloBotao: btn.textContent };
  });
  check('C16: "Ver detalhes" da lista expande a conferência completa', itemDet.visivel && itemDet.rotuloBotao === 'Ocultar detalhes', JSON.stringify(itemDet));
  // Cartão do importado no mesmo padrão.
  const imp = await page.evaluate(() => {
    const m = { id: 'imp9', codigo: 'IMP-0009', status: 'orientar', rotulo: 'Orientar o candidato', nomeArquivo: 'cv-imp.pdf', tipo: 'pdf', paginas: 3, importadoEm: 1766745600000, importadoPor: { nome: 'Augusto', nomeFantasia: 'Empresa' }, faltantes: ['e-mail'], sensiveis: [], dados: { nome: 'João Importado Teste', celular: '11912345678', email: 'j@ex.com', cidade: 'São Paulo', uf: 'SP', cep: '01311-200' }, myFoldersImp: [], visualizacoes: [], grupoAlerta: null };
    document.querySelector('#resultado').innerHTML = cartaoImportadoCompleto(m);
    const cartao = document.querySelector('#resultado .participante');
    const blocos = [...cartao.querySelectorAll('.bloco-cartao')];
    return { nBlocos: blocos.length, texto: cartao.innerText, todosFechados: blocos.every((b) => b.querySelector('.bloco-corpo').classList.contains('escondido')) };
  });
  check('C17: o cartão do IMPORTADO também é leve: topo + 4 blocos fechados, sem perder o "Para ficar completo, falta:"', imp.nBlocos === 4 && imp.todosFechados && imp.texto.includes('João Importado Teste') && imp.texto.includes('Para ficar completo, falta:'), `blocos=${imp.nBlocos}`);
} finally {
  await browser.close();
}

console.log(`\n== teste-cartao-leve-recado (ETAPA 64): ${pass} PASS · ${fail} FAIL`);
server.close();
process.exit(fail ? 1 : 0);
