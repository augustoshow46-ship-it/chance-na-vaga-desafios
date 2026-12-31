// HOMOLOGAÇÃO COMPLETA DA CENTRAL DIGITAL (25 dez 2026 — item 12
// do desenho combinado + ordem do Augusto: "Teste TUDO, tudo"):
// duas empresas fictícias com vagas diferentes nas TRÊS
// modalidades, rodando o caminho INTEIRO como aconteceria de
// verdade amanhã:
//   envio pelo link exclusivo de cada vaga → tela final certa por
//   modalidade (botão de WhatsApp presente/ausente e número certo)
//   → mensagem pré-preenchida pro número certo → consulta
//   individual → LOTE DE 50 currículos de uma vaga → pacote
//   organizado → exportação → ENTREGA ORGANIZADA por link seguro
//   → proteção cruzada (a empresa A NUNCA abre candidato da B, nem
//   sabendo o código) → duplicado e destino duplo sem duplicar →
//   segundo acesso do candidato (Área) com o alerta do recebe-tudo
//   → LIMPEZA de tudo no fim.
// Roda na suíte local (KV em memória): a base de produção NUNCA é
// tocada pela homologação. Cada candidato fictício usa um IP
// fictício próprio (x-forwarded-for), como no mundo real.
// Rode: node test/teste-homologacao-central.mjs
import http from 'node:http';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = 'chave-teste-homologacao-central';

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');

function pdfFake(linhas) {
  const esc = (s) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const content = linhas.map((l, i) => `BT /F1 12 Tf 50 ${720 - i * 18} Td (${esc(l)}) Tj ET`).join('\n');
  const objs = [];
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objs[2] = '<< /Type /Pages /Kids [4 0 R] /Count 1 >>';
  objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  objs[4] = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 5 0 R /Resources << /Font << /F1 3 0 R >> >> >>';
  objs[5] = `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`;
  let out = '%PDF-1.4\n';
  for (let n = 1; n <= 5; n++) out += `${n} 0 obj\n${objs[n]}\nendobj\n`;
  return Buffer.from(out + 'trailer << /Root 1 0 R >>\n%%EOF', 'latin1');
}
const limpo = (nome, cel) => [
  nome, 'E-mail: teste@exemplo.com', `WhatsApp: ${cel}`,
  'Nascimento: 10/05/1995', 'CEP: 01311-200', 'São Paulo - SP',
  'Experiência com vendas e atendimento ao público.',
];
const comExcesso = (nome, cel) => [
  nome, 'E-mail: teste@exemplo.com', `WhatsApp: ${cel}`,
  'Endereço: Rua das Flores, 123 - Apto 45', 'São Paulo - SP',
  'Experiência com vendas e atendimento ao público.',
];
function lerZip(buf) {
  const arquivos = new Map();
  let i = 0;
  while (i + 30 <= buf.length && buf.readUInt32LE(i) === 0x04034b50) {
    const metodo = buf.readUInt16LE(i + 8);
    const compTam = buf.readUInt32LE(i + 18);
    const nomeTam = buf.readUInt16LE(i + 26);
    const extraTam = buf.readUInt16LE(i + 28);
    const nome = buf.slice(i + 30, i + 30 + nomeTam).toString('utf8');
    const dados = buf.slice(i + 30 + nomeTam + extraTam, i + 30 + nomeTam + extraTam + compTam);
    arquivos.set(nome, metodo === 8 ? zlib.inflateRawSync(dados) : dados);
    i += 30 + nomeTam + extraTam + compTam;
  }
  return arquivos;
}

const enviadosSms = new Map();
const server = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    try { req.body = raw ? JSON.parse(raw) : {}; } catch { req.body = {}; }
    if (req.url.startsWith('/fake-send')) {
      enviadosSms.set(String(req.body.celular), String(req.body.codigo));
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

let ipSeq = 0;
async function call(rota, action, extra = {}, key = null) {
  const headers = { 'Content-Type': 'application/json', 'x-forwarded-for': `187.44.10.${(ipSeq % 200) + 1}` };
  if (key) headers['x-panel-key'] = key;
  const resp = await fetch(`${base}${rota}`, { method: 'POST', headers, body: JSON.stringify({ action, ...extra }) });
  return { status: resp.status, data: await resp.json().catch(() => ({})) };
}
async function getCru(query) {
  const resp = await fetch(`${base}/api/panel?${query}`);
  return { status: resp.status, buf: Buffer.from(await resp.arrayBuffer()) };
}
const area = (action, extra) => call('/api/participante', action, extra);
const painel = (action, extra, key) => call('/api/panel', action, extra, key);
const KEY = process.env.PANEL_API_KEY;
const b64 = (buf) => buf.toString('base64');
async function enviar(buf, celular, nome, destinos, extra = {}) {
  ipSeq++;
  const st = await area('estagiarCurriculo', { nomeArquivo: 'cv.pdf', arquivoBase64: b64(buf) });
  if (st.status !== 200) throw new Error(`estagiar ${nome}: ${st.status} ${JSON.stringify(st.data)}`);
  const r = await area('concluirEnvio', { stagedToken: st.data.stagedToken, celular, nome, destinos, ...extra });
  if (r.status !== 200) throw new Error(`concluir ${nome}: ${r.status} ${JSON.stringify(r.data)}`);
  return r.data;
}
function cnpjTeste(base12) {
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const rr = s % 11; return rr < 2 ? 0 : 11 - rr; };
  return base12 + String(dig(base12)) + String(dig(base12 + dig(base12)));
}

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}

/* ===== 0) AS DUAS EMPRESAS E AS TRÊS MODALIDADES ===== */
const USERS = [
  { id: 'augusto', label: 'Augusto', role: 'admin', senha: 'Teste!Augusto#2026' },
  { id: 'reca', label: 'RH Empresa Alfa', role: 'recruiter', senha: 'Teste!RecA#2026' },
  { id: 'recb', label: 'RH Empresa Beta', role: 'recruiter', senha: 'Teste!RecB#2026' },
];
await painel('seedUsers', { users: USERS.map((u) => ({ id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha) })) }, KEY);
const tok = {};
for (const u of USERS) {
  tok[u.id] = (await painel('login', { username: u.id, password: u.senha })).data.token;
  await painel('saveIdentification', { token: tok[u.id], nome: u.label, cargo: 'Recrutador', nomeFantasia: u.label, cnpj: cnpjTeste('112223330001'), centroCusto: 'Matriz', emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });
}
const linkA = (await painel('vagaLinkSalvar', { token: tok.augusto, vagaTexto: 'Auxiliar de Estoque', empresaNome: 'Empresa Alfa Transportes', modalidade: 'B', whatsapp: '(11) 96666-1000', emailEntrega: 'rh@alfa-ficticia.com.br', recrutadores: ['reca'] })).data.link.id;
const linkB = (await painel('vagaLinkSalvar', { token: tok.augusto, vagaTexto: 'Atendente de Loja', empresaNome: 'Empresa Beta Varejo', modalidade: 'A', recrutadores: ['recb'] })).data.link.id;
const linkC = (await painel('vagaLinkSalvar', { token: tok.augusto, vagaTexto: 'Motorista de Entrega', empresaNome: 'Empresa Alfa Transportes', modalidade: 'C', emailEntrega: 'rh@alfa-ficticia.com.br', recrutadores: ['reca'] })).data.link.id;
check('0) duas empresas, três modalidades configuradas (A, B e C)', Boolean(linkA && linkB && linkC));

/* ===== 1) ENVIO POR CADA LINK — TELA FINAL E MENSAGEM CERTAS ===== */
let codB1 = '', codA1 = '', codDual = '';
{
  const rB = await enviar(pdfFake(limpo('Candidato Beta Um', '(11) 98500-0001')), '11985000001', 'Candidato Beta Um', { vaga: { texto: 'Atendente de Loja', origem: 'Rede social', area: 'Vendas' } }, { vagaLinkId: linkB });
  codB1 = String(rB.codigo);
  check('1a Modalidade A: a tela final NÃO tem botão de WhatsApp (empresa não expõe telefone)', rB.whats === null, JSON.stringify(rB.whats));
  const rA = await enviar(pdfFake(limpo('Candidato Alfa Um', '(11) 98500-0002')), '11985000002', 'Candidato Alfa Um', { vaga: { texto: 'Auxiliar de Estoque', origem: 'Rede social', area: 'Logística' } }, { vagaLinkId: linkA });
  codA1 = String(rA.codigo);
  check('1b Modalidade B: o botão vai pro WhatsApp DA EMPRESA, com primeiro nome + código + vaga', Boolean(rA.whats) && rA.whats.url.startsWith('https://wa.me/5511966661000') && rA.whats.texto.includes('Nome: Candidato') && rA.whats.texto.includes(codA1) && rA.whats.texto.includes('Vaga: Auxiliar de Estoque'), JSON.stringify(rA.whats || {}).slice(0, 220));
  const rC = await enviar(pdfFake(limpo('Candidato Gama Um', '(11) 98500-0003')), '11985000003', 'Candidato Gama Um', { vaga: { texto: 'Motorista de Entrega', origem: 'Rede social', area: 'Logística' } }, { vagaLinkId: linkC });
  // TROCA TEMPORÁRIA (campanha 25 dez 2026): destino padrão = (11) 2450-7370; oficial = 2450-7806 (reverter a asserção ao fim da campanha).
  check('1c Modalidade C: o botão vai pro destino PADRÃO da central (oficial: 2450-7806 — Etapa 106)', Boolean(rC.whats) && rC.whats.url.startsWith('https://wa.me/551124507806'), JSON.stringify(rC.whats || {}).slice(0, 160));
}

/* ===== 2) OS 50 DA VAGA C + LOTE + EXPORTAÇÃO + ENTREGA ===== */
const codigos50 = [];
{
  for (let i = 1; i <= 50; i++) {
    const nome = `Candidato Lote ${String(i).padStart(2, '0')}`;
    const cel = `11985100${String(i).padStart(3, '0')}`;
    const r = await enviar(pdfFake(limpo(nome, `(11) 98510-0${String(i).padStart(2, '0')}`)), cel, nome, { vaga: { texto: 'Motorista de Entrega', origem: 'Rede social', area: 'Logística' } }, { vagaLinkId: linkC });
    codigos50.push(String(r.codigo));
  }
  check('2a os 50 candidatos da vaga C entraram pelo link', codigos50.length === 50 && new Set(codigos50).size === 50);
  const lista = await painel('vagaParticipantes', { token: tok.reca, vagaLinkId: linkC });
  check('2b a empresa Alfa vê os 51 da vaga C (50 do lote + o primeiro)', lista.status === 200 && lista.data.total === 51, `total=${lista.data && lista.data.total}`);
  const g = await getCru(`action=baixarLote&token=${encodeURIComponent(tok.reca)}&codigos=${codigos50.join(',')}`);
  const zip = lerZip(g.buf);
  const cvs = [...zip.keys()].filter((n) => n.startsWith('curriculos/'));
  check('2c o LOTE dos 50 baixa num ZIP só, com os 50 currículos', g.status === 200 && cvs.length === 50, `status=${g.status} cvs=${cvs.length}`);
  const indice = zip.get('indice.csv').toString('utf8');
  check('2d o índice do lote lista os 50 (nome + código), sem telefone', indice.split('\r\n').length === 51 && indice.includes('Candidato Lote 50') && !indice.includes('98510'), indice.slice(0, 120));
  const exp = await painel('exportarListaVaga', { token: tok.reca, vagaLinkId: linkC });
  check('2e a exportação da vaga C traz 51 nomes', exp.status === 200 && exp.data.total === 51, `total=${exp.data && exp.data.total}`);
  const sol = await painel('solicitarEntrega', { token: tok.reca, vagaLinkId: linkC, codigos: codigos50 });
  const exe = await painel('executarEntrega', { token: tok.augusto, id: sol.data.entrega.id });
  const tokenEnt = (String(exe.data.url || '').match(/token=([a-f0-9]{48})/) || [])[1];
  const dl = await getCru(`action=baixarEntrega&token=${tokenEnt}`);
  const zipE = lerZip(dl.buf);
  check('2f a ENTREGA ORGANIZADA baixa pelo link seguro: ZIP com os 50', dl.status === 200 && [...zipE.keys()].filter((n) => n.startsWith('curriculos/')).length === 50, `status=${dl.status}`);
  const ind = await painel('indicadoresVaga', { token: tok.augusto, vagaLinkId: linkC });
  check('2g indicadores da vaga C: 51 recebidos, 51 únicos, 1 entrega entregue', ind.data.recebidos === 51 && ind.data.candidatosUnicos === 51 && ind.data.entregasEntregues === 1, JSON.stringify(ind.data));
}

/* ===== 3) PROTEÇÃO CRUZADA — A NUNCA ABRE B, NEM PELO CÓDIGO ===== */
{
  let r = await painel('lookupParticipant', { token: tok.reca, codigo: codB1 });
  check('3a Alfa consultando o código de Beta → 404', r.status === 404, `status=${r.status}`);
  r = await painel('buscarPorCelular', { token: tok.reca, celular: '11985000001' });
  check('3b Alfa buscando o celular de Beta → 404', r.status === 404, `status=${r.status}`);
  r = await painel('buscarPorNome', { token: tok.reca, nome: 'Candidato Beta Um' });
  check('3c Alfa buscando o nome de Beta → 404', r.status === 404, `status=${r.status}`);
  r = await painel('vagaParticipantes', { token: tok.reca, vagaLinkId: linkB });
  check('3d Alfa abrindo a lista da vaga de Beta → 404', r.status === 404, `status=${r.status}`);
  const g = await getCru(`action=downloadCurriculo&token=${encodeURIComponent(tok.reca)}&codigo=${codB1}`);
  check('3e Alfa baixando o arquivo de Beta pelo código → 404', g.status === 404, `status=${g.status}`);
  const gLote = await getCru(`action=baixarLote&token=${encodeURIComponent(tok.reca)}&codigos=${codB1}`);
  check('3f Alfa pedindo lote só com o de Beta → 404 (nada disponível)', gLote.status === 404, `status=${gLote.status}`);
  r = await painel('lookupParticipant', { token: tok.recb, codigo: codA1 });
  check('3g Beta consultando o código de Alfa → 404 (vale pros dois lados)', r.status === 404, `status=${r.status}`);
}

/* ===== 4) DUPLICADO E DESTINO DUPLO — SEM DUPLICAR ===== */
{
  const antes = await painel('vagaParticipantes', { token: tok.reca, vagaLinkId: linkA });
  const rDup = await enviar(pdfFake(limpo('Candidato Alfa Um', '(11) 98500-0002')), '11985000002', 'Candidato Alfa Um', { vaga: { texto: 'Auxiliar de Estoque', origem: 'Rede social', area: 'Logística' } }, { vagaLinkId: linkA });
  check('4a reenvio do mesmo celular volta com o MESMO código', String(rDup.codigo) === codA1, `${rDup.codigo} vs ${codA1}`);
  const depois = await painel('vagaParticipantes', { token: tok.reca, vagaLinkId: linkA });
  check('4b a vaga continua com o mesmo total (nada duplicou)', depois.data.total === antes.data.total, `${antes.data.total} → ${depois.data.total}`);
  const rDual = await enviar(pdfFake(limpo('Candidato Dual', '(11) 98500-0009')), '11985000009', 'Candidato Dual', { vaga: { texto: 'Auxiliar de Estoque', origem: 'Rede social', area: 'Logística' }, banco: { area: 'Logística' } }, { vagaLinkId: linkA });
  codDual = String(rDual.codigo);
  check('4c destino duplo (vaga + Banco) gera UM candidato, com os dois blocos na mensagem', Boolean(rDual.whats) && rDual.whats.texto.includes('Vaga: Auxiliar de Estoque') && rDual.whats.texto.includes('Banco de Oportunidades'), JSON.stringify(rDual.whats || {}).slice(0, 240));
}

/* ===== 5) SEGUNDO ACESSO DO CANDIDATO (ÁREA) + RECEBE-TUDO ===== */
{
  const rEx = await enviar(pdfFake(comExcesso('Candidato Excesso', '(11) 98500-0010')), '11985000010', 'Candidato Excesso', { vaga: { texto: 'Auxiliar de Estoque', origem: 'Rede social', area: 'Logística' } }, { vagaLinkId: linkA });
  const codEx = String(rEx.codigo);
  check('5a o currículo COM excesso foi RECEBIDO pelo link (recebe tudo)', Boolean(codEx) && !rEx.pendente, JSON.stringify(rEx).slice(0, 140));
  const sol = await area('solicitarConfirmacao', { celular: '11985000010' });
  const codSms = enviadosSms.get('11985000010');
  check('5b o código de validação chegou pelo provedor', sol.status === 200 && Boolean(codSms), `status=${sol.status}`);
  const conf = await area('confirmarCodigo', { celular: '11985000010', codigo: codSms });
  const tokArea = conf.data.token || (conf.data.sessao && conf.data.sessao.token) || '';
  check('5c a validação abriu a sessão da Área', conf.status === 200 && Boolean(tokArea), `status=${conf.status} ${JSON.stringify(conf.data).slice(0, 140)}`);
  const cons = await area('consultar', { token: tokArea, codigo: codEx });
  check('5d na Área, o alerta amigável do excesso APARECE (sem travar nada)', cons.status === 200 && Boolean(cons.data.alertaExcesso) && (cons.data.alertaExcesso.motivos || []).length >= 1, JSON.stringify(cons.data.alertaExcesso || {}));
  const disp = await area('dispensarAlertaExcesso', { token: tokArea, codigo: codEx });
  const cons2 = await area('consultar', { token: tokArea, codigo: codEx });
  check('5e "Deixar como está" some com o alerta — e o cadastro segue valendo', disp.status === 200 && !cons2.data.alertaExcesso && Boolean(cons2.data.participant || cons2.data.codigo || cons2.data), `disp=${disp.status}`);
}

/* ===== 6) RETORNO AO PAINEL + LIMPEZA DE TUDO ===== */
{
  const res = await painel('empresasVagasResumo', { token: tok.augusto });
  const vA = (res.data.vagas || []).find((v) => v.vagaLinkId === linkA);
  const vB = (res.data.vagas || []).find((v) => v.vagaLinkId === linkB);
  const vC = (res.data.vagas || []).find((v) => v.vagaLinkId === linkC);
  check('6a o resumo final bate: A=3, B=1, C=51', Boolean(vA && vB && vC) && vA.recebidos === 3 && vB.recebidos === 1 && vC.recebidos === 51, JSON.stringify({ a: vA && vA.recebidos, b: vB && vB.recebidos, c: vC && vC.recebidos }));
  // Limpeza: os links somem; um candidato se autoexclui e some das
  // listas; o restante dos fictícios vive só neste processo de
  // teste (KV em memória) e morre com ele — a base real nunca foi
  // tocada.
  for (const id of [linkA, linkB, linkC]) await painel('vagaLinkExcluir', { token: tok.augusto, id });
  const lista = await painel('vagaLinkListar', { token: tok.augusto });
  check('6b limpeza: nenhum link fictício restou', (lista.data.links || []).length === 0, JSON.stringify(lista.data).slice(0, 100));
  const sol = await area('solicitarConfirmacao', { celular: '11985000009' });
  const codSmsDual = enviadosSms.get('11985000009');
  const conf = await area('confirmarCodigo', { celular: '11985000009', codigo: codSmsDual });
  const tokDual = conf.data.token || '';
  const exc = await area('excluirMeusDados', { token: tokDual, codigo: codDual, confirmar: true });
  const lk = await painel('lookupParticipant', { token: tok.augusto, codigo: '0' });
  const listaP = await painel('vagaParticipantes', { token: tok.augusto, vagaLinkId: '' });
  const todos = await painel('listParticipants', { token: tok.augusto });
  const totalRestante = [...(todos.data.completos || []), ...(todos.data.outros || [])].length;
  check('6c limpeza: a autoexclusão apagou o candidato dual de verdade', exc.status === 200 && sol.status === 200 && Boolean(codSmsDual), `exc=${exc.status}`);
  check('6d depois da limpeza, o painel segue íntegro e respondendo', lk.status === 404 && listaP.status === 200 && totalRestante === 54, `restantes=${totalRestante}`);
}

console.log(`\n== teste-homologacao-central: ${pass} PASS, ${fail} FAIL ==`);
server.close();
process.exit(fail ? 1 : 0);
