// Teste LOCAL do item 14 de api/panel.js — BUSCA DO IMPORTADO SÓ PELOS
// NÚMEROS (pedido do Augusto em 21 dez 2026, 22:40): o recrutador NÃO
// digita o prefixo "IMP-" para achar um currículo importado.
// O que prova:
// - unidade: codigoImpDeEntrada normaliza "49"/"049"/"0049"/"IMP-0049"
//   para o mesmo IMP-0049, e sequências maiores ("12345", "IMP-123456")
//   para IMP-12345/IMP-123456; lixo e sequência zero → null;
// - consulta (lookupParticipant): "2", "02", "0002", "IMP-0002" e
//   "imp-0002" acham o MESMO importado IMP-0002 (200, participant=null);
// - código de participante continua resolvendo participante ('7001'),
//   sem importado junto (curriculoImportado=null);
// - COLISÃO (participante '1' + importado IMP-0001): a consulta por '1'
//   devolve OS DOIS — participante E curriculoImportado;
// - nada achado ('9999', 'IMP-9999') segue 404;
// - pesquisa da pasta de importados: busca "2"/"0002"/"IMP-0002" acha o
//   IMP-0002; busca "1" acha o IMP-0001.
// TUDO fictício. Rode: node test/teste-busca-imp-digitos.mjs
import http from 'node:http';
import { createRequire } from 'node:module';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = 'chave-teste-local';

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');

// ---------- fixture: PDF mínimo (mesmo padrão dos demais testes) ----------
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
const TEXTO_VERDE = [
  'Carlos Eduardo Mendes',
  'E-mail: carlos.mendes@teste.com',
  'WhatsApp: (31) 98888-7777',
  'Nascimento: 22/07/1985',
  'CEP: 30130-010',
  'Belo Horizonte - MG',
  'Experiência como vendedor e representante comercial.',
];
const TEXTO_OUTRO = [
  'Fernanda Lima Souza',
  'E-mail: fernanda.lima@teste.com',
  'WhatsApp: (41) 97777-2222',
  'Nascimento: 10/05/1993',
  'CEP: 80010-000',
  'Curitiba - PR',
  'Experiência com atendimento ao cliente.',
];

// ---------- usuários fictícios ----------
const USERS = [
  { id: 'augusto', label: 'Augusto (admin)', role: 'admin', senha: 'Teste!Augusto#2026', senha2: '24681357' },
  { id: 'aline', label: 'Aline', role: 'recruiter', master: true, senha: 'Teste!Aline#2026', senha2: '13572468' },
  { id: 'danilo', label: 'Danilo', role: 'recruiter', senha: 'Teste!Danilo#2026' },
];
// Participante '7001' (sem importado de mesmo número) e participante '1'
// (COLIDE com o IMP-0001 que a importação abaixo vai gerar).
const records = [
  { codigo: '7001', nome: 'Maria Clara Souza', celular: '11987654321', desafio: 'Desafio das Profissões', area: 'Vendas', origem: 'whatsapp', data_hora: '21/12/2026 18:00:00', questoes_respondidas: '7', total_questoes: '7', acertos: '6', pontuacao: '900', vaga: 'Vendedora', nivel: '', detalhe: 'detalhe' },
  { codigo: '1', nome: 'Participante Um Ficticio', celular: '11911112222', desafio: 'Desafio das Profissões', area: 'Vendas', origem: 'whatsapp', data_hora: '21/12/2026 18:05:00', questoes_respondidas: '7', total_questoes: '7', acertos: '5', pontuacao: '700', vaga: 'Vendedor', nivel: '', detalhe: 'detalhe' },
];
function cnpjTeste(base12) {
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return base12 + String(dig(base12)) + String(dig(base12 + dig(base12)));
}

// ---------- servidor ----------
const server = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    try { req.body = raw ? JSON.parse(raw) : {}; } catch { req.body = {}; }
    if (req.url.startsWith('/api/participante')) return participante(req, res);
    return panel(req, res);
  });
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;

async function call(rota, action, extra = {}, key = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (key) headers['x-panel-key'] = key;
  const resp = await fetch(`${base}${rota}`, { method: 'POST', headers, body: JSON.stringify({ action, ...extra }) });
  return { status: resp.status, data: await resp.json().catch(() => ({})) };
}
const painel = (action, extra, key) => call('/api/panel', action, extra, key);
const b64 = (buf) => buf.toString('base64');

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}

// ---------- unidade: o resolvedor de código IMP ----------
{
  const f = panel.codigoImpDeEntrada;
  check('unidade: "49" → IMP-0049', f('49') === 'IMP-0049', String(f('49')));
  check('unidade: "049" → IMP-0049', f('049') === 'IMP-0049', String(f('049')));
  check('unidade: "0049" → IMP-0049', f('0049') === 'IMP-0049', String(f('0049')));
  check('unidade: "IMP-0049" → IMP-0049', f('IMP-0049') === 'IMP-0049', String(f('IMP-0049')));
  check('unidade: "imp-49" (caixa baixa) → IMP-0049', f('imp-49') === 'IMP-0049', String(f('imp-49')));
  check('unidade: "12345" → IMP-12345 (sequência de 5 dígitos)', f('12345') === 'IMP-12345', String(f('12345')));
  check('unidade: "IMP-123456" → IMP-123456 (sequência de 6 dígitos)', f('IMP-123456') === 'IMP-123456', String(f('IMP-123456')));
  check('unidade: lixo → null', f('abc') === null && f('IMP-') === null && f('') === null && f('12a') === null);
  check('unidade: sequência zero → null', f('0') === null && f('0000') === null && f('IMP-0000') === null);
}

// ---------- seed, logins e identificações ----------
const seedPayload = USERS.map((u) => ({
  id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha),
  master: Boolean(u.master),
  ...(u.senha2 ? { dirHash: panel.hashPassword(u.senha2) } : {}),
}));
await painel('seedUsers', { users: seedPayload }, process.env.PANEL_API_KEY);
await painel('syncParticipants', { records }, process.env.PANEL_API_KEY);

async function login(id) {
  const u = USERS.find((x) => x.id === id);
  const r = await painel('login', { username: id, password: u.senha });
  if (r.status !== 200) throw new Error(`login ${id}: ${r.status}`);
  return r.data;
}
const lgAline = await login('aline');
const lgDanilo = await login('danilo');
const idents = {
  aline: ['Aline Teste', 'Diretora de RH', 'Empresa Aline', '112223330001', 'Matriz'],
  danilo: ['Danilo Teste', 'Recrutador', 'Empresa Danilo', '445556660001', 'Matriz'],
};
for (const [id, tok] of [['aline', lgAline.token], ['danilo', lgDanilo.token]]) {
  const [nome, cargo, fantasia, base12, centro] = idents[id];
  const senha2 = (USERS.find((x) => x.id === id) || {}).senha2 || '';
  const r = await painel('saveIdentification', { token: tok, nome, cargo, nomeFantasia: fantasia, cnpj: cnpjTeste(base12), centroCusto: centro, senha2, emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });
  if (r.status !== 200) throw new Error(`ident ${id}: ${r.status} ${JSON.stringify(r.data)}`);
}
const tokAline = lgAline.token, tokDanilo = lgDanilo.token;

// ---------- Aline (diretoria) importa 2 currículos: IMP-0001 e IMP-0002 ----------
let r = await painel('importCurriculos', { token: tokAline, arquivos: [{ nomeArquivo: 'cv-carlos.pdf', arquivoBase64: b64(pdfFake(TEXTO_VERDE)) }] });
check('importação 1 → IMP-0001', r.status === 200 && (r.data.resultados || [])[0]?.codigo === 'IMP-0001', JSON.stringify(r.data));
r = await painel('importCurriculos', { token: tokAline, arquivos: [{ nomeArquivo: 'cv-fernanda.pdf', arquivoBase64: b64(pdfFake(TEXTO_OUTRO)) }] });
check('importação 2 → IMP-0002', r.status === 200 && (r.data.resultados || [])[0]?.codigo === 'IMP-0002', JSON.stringify(r.data));

// ---------- consulta: só os números acham o importado (quem consulta é o Danilo, recrutador comum) ----------
for (const entrada of ['2', '02', '0002', 'IMP-0002', 'imp-0002']) {
  r = await painel('lookupParticipant', { token: tokDanilo, codigo: entrada });
  check(`consulta "${entrada}" → acha o IMP-0002 (participant=null)`,
    r.status === 200 && r.data.participant === null && r.data.curriculoImportado && r.data.curriculoImportado.codigo === 'IMP-0002',
    `status=${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);
}

// ---------- consulta: código de participante continua resolvendo participante ----------
r = await painel('lookupParticipant', { token: tokDanilo, codigo: '7001' });
check('consulta "7001" → participante, sem importado junto',
  r.status === 200 && r.data.participant && r.data.participant.codigo === '7001' && r.data.curriculoImportado === null,
  `status=${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);

// ---------- COLISÃO: participante '1' + importado IMP-0001 → os dois ----------
r = await painel('lookupParticipant', { token: tokDanilo, codigo: '1' });
check('consulta "1" (colisão) → participante E importado IMP-0001 juntos',
  r.status === 200 && r.data.participant && r.data.participant.codigo === '1'
  && r.data.curriculoImportado && r.data.curriculoImportado.codigo === 'IMP-0001',
  `status=${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);
r = await painel('lookupParticipant', { token: tokDanilo, codigo: 'IMP-0001' });
check('consulta "IMP-0001" (colisão, forma completa) → participante E importado juntos',
  r.status === 200 && r.data.participant && r.data.participant.codigo === '1'
  && r.data.curriculoImportado && r.data.curriculoImportado.codigo === 'IMP-0001',
  `status=${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);

// ---------- nada achado segue 404 ----------
r = await painel('lookupParticipant', { token: tokDanilo, codigo: '9999' });
check('consulta "9999" (nada existe) → 404', r.status === 404, `status=${r.status}`);
r = await painel('lookupParticipant', { token: tokDanilo, codigo: 'IMP-9999' });
check('consulta "IMP-9999" (nada existe) → 404', r.status === 404, `status=${r.status}`);

// ---------- pesquisa da pasta de importados ----------
for (const busca of ['2', '0002', 'IMP-0002']) {
  r = await painel('listCurriculosImportados', { token: tokDanilo, busca });
  const codigos = (r.data.itens || []).map((i) => i.codigo);
  check(`pesquisa de importados "${busca}" → contém o IMP-0002`,
    r.status === 200 && codigos.includes('IMP-0002'), `status=${r.status} codigos=${JSON.stringify(codigos)}`);
}
r = await painel('listCurriculosImportados', { token: tokDanilo, busca: '1' });
check('pesquisa de importados "1" → contém o IMP-0001',
  r.status === 200 && (r.data.itens || []).some((i) => i.codigo === 'IMP-0001'),
  `status=${r.status} ${JSON.stringify((r.data.itens || []).map((i) => i.codigo))}`);

console.log(`\n${pass} PASS · ${fail} FAIL`);
server.close();
process.exit(fail ? 1 : 0);
