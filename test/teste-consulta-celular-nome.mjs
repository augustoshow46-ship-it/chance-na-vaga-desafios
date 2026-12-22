// Teste LOCAL do item 20 de api/panel.js — CONSULTA DO PAINEL PELO
// CELULAR E PELO NOME COMPLETO (pedido do Augusto em 22 dez 2026,
// 02:51): a consulta era só pelo código; entram as buscas por número
// (com DDD) e por nome, nas DUAS coleções (participantes e importados).
// O que prova:
// - unidade: nomeCombina casa contém/ordem trocada/sem acento, e não
//   casa nome diferente nem vazio;
// - buscarPorCelular: número puro, com máscara e com +55 acham o
//   mesmo participante; número de importado acha o importado; número
//   presente nas DUAS coleções devolve os dois; curto demais = 400;
//   inexistente = 404;
// - buscarPorNome: homônimas voltam as DUAS (lista pra escolher);
//   sobrenome acha participante E importado; caixa/acento não
//   importam; ordem trocada acha; curto demais = 400; inexistente
//   = 404;
// - as buscas NÃO registram consulta: resolver duas vezes e abrir o
//   cartão uma vez deixa UMA abertura no "quem viu" (a da abertura);
// - portões de sempre: sem sessão = 401; logado sem identificação
//   salva = 403;
// - tela: os três jeitos (código, celular, nome) estão no cartão de
//   consulta, com as funções e os botões ligados.
// TUDO fictício. Rode: node test/teste-consulta-celular-nome.mjs
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = 'chave-local-de-teste';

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
// Carlos (importado IMP-0001) tem o MESMO celular do participante 7003:
// a busca por esse número tem que devolver os DOIS.
const TEXTO_CARLOS = [
  'Carlos Eduardo Mendes',
  'E-mail: carlos.mendes@teste.com',
  'WhatsApp: (31) 98888-7777',
  'Nascimento: 22/07/1985',
  'CEP: 30130-010',
  'Belo Horizonte - MG',
  'Experiência como vendedor e representante comercial.',
];
const TEXTO_FERNANDA = [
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
// 7001 e 7002 são HOMÔNIMAS (a busca por nome tem que listar as duas);
// 7003 divide o número com o importado IMP-0001.
const records = [
  { codigo: '7001', nome: 'Maria Clara Souza', celular: '11987654321', desafio: 'Desafio das Profissões', area: 'Vendas', origem: 'whatsapp', data_hora: '21/12/2026 18:00:00', questoes_respondidas: '7', total_questoes: '7', acertos: '6', pontuacao: '900', vaga: 'Vendedora', nivel: '', detalhe: 'detalhe' },
  { codigo: '7002', nome: 'Maria Clara Souza', celular: '21999998888', desafio: 'Desafio das Profissões', area: 'Atendimento', origem: 'whatsapp', data_hora: '21/12/2026 18:05:00', questoes_respondidas: '7', total_questoes: '7', acertos: '5', pontuacao: '700', vaga: 'Atendente', nivel: '', detalhe: 'detalhe' },
  { codigo: '7003', nome: 'José Álmeida Prado', celular: '31988887777', desafio: 'Desafio das Profissões', area: 'Administrativo', origem: 'whatsapp', data_hora: '21/12/2026 18:10:00', questoes_respondidas: '7', total_questoes: '7', acertos: '7', pontuacao: '1000', vaga: 'Auxiliar administrativo', nivel: '', detalhe: 'detalhe' },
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

// ---------- unidade: o casamento de nomes ----------
{
  const f = panel.nomeCombina;
  check('unidade: nome exato (normalizado) casa', f('Maria Clara Souza', 'maria clara souza') === true);
  check('unidade: sem acento e caixa alta casa', f('José Álmeida Prado', 'jose almeida') === true);
  check('unidade: sobrenome sozinho casa', f('Fernanda Lima Souza', 'souza') === true);
  check('unidade: ordem trocada casa (todas as palavras)', f('Maria Clara Souza', 'souza maria') === true);
  check('unidade: nome diferente NÃO casa', f('Maria Clara Souza', 'fernanda') === false);
  check('unidade: vazio NÃO casa', f('', 'maria') === false && f('Maria Clara Souza', '') === false);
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
const lgAugusto = await login('augusto'); // Augusto NÃO salva identificação neste teste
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
const tokAugusto = lgAugusto.token, tokAline = lgAline.token, tokDanilo = lgDanilo.token;

// ---------- Aline (diretoria) importa 2 currículos: IMP-0001 e IMP-0002 ----------
let r = await painel('importCurriculos', { token: tokAline, arquivos: [{ nomeArquivo: 'cv-carlos.pdf', arquivoBase64: b64(pdfFake(TEXTO_CARLOS)) }] });
check('importação 1 → IMP-0001', r.status === 200 && (r.data.resultados || [])[0]?.codigo === 'IMP-0001', JSON.stringify(r.data).slice(0, 200));
r = await painel('importCurriculos', { token: tokAline, arquivos: [{ nomeArquivo: 'cv-fernanda.pdf', arquivoBase64: b64(pdfFake(TEXTO_FERNANDA)) }] });
check('importação 2 → IMP-0002', r.status === 200 && (r.data.resultados || [])[0]?.codigo === 'IMP-0002', JSON.stringify(r.data).slice(0, 200));

// ---------- portões de sempre ----------
r = await painel('buscarPorCelular', { token: 'token-inexistente', celular: '11987654321' });
check('buscarPorCelular sem sessão → 401', r.status === 401, `status=${r.status}`);
r = await painel('buscarPorNome', { token: tokAugusto, nome: 'Maria Clara Souza' });
check('buscarPorNome logado SEM identificação → 403', r.status === 403, `status=${r.status}`);

// ---------- buscarPorCelular (quem busca é o Danilo, recrutador comum) ----------
r = await painel('buscarPorCelular', { token: tokDanilo, celular: '11987654321' });
check('celular do participante 7001 → acha o 7001, sem importado',
  r.status === 200 && (r.data.participantes || []).map((p) => p.codigo).join() === '7001' && (r.data.importados || []).length === 0,
  `status=${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);
r = await painel('buscarPorCelular', { token: tokDanilo, celular: '(11) 98765-4321' });
check('celular com máscara → acha o mesmo 7001',
  r.status === 200 && (r.data.participantes || [])[0]?.codigo === '7001', `status=${r.status}`);
r = await painel('buscarPorCelular', { token: tokDanilo, celular: '+55 11 98765-4321' });
check('celular com +55 → acha o mesmo 7001',
  r.status === 200 && (r.data.participantes || [])[0]?.codigo === '7001', `status=${r.status}`);
r = await painel('buscarPorCelular', { token: tokDanilo, celular: '31988887777' });
check('celular nas DUAS coleções → participante 7003 E importado IMP-0001',
  r.status === 200 && (r.data.participantes || [])[0]?.codigo === '7003'
  && (r.data.importados || [])[0]?.codigo === 'IMP-0001',
  `status=${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);
r = await painel('buscarPorCelular', { token: tokDanilo, celular: '(41) 97777-2222' });
check('celular só de importado → IMP-0002, sem participante',
  r.status === 200 && (r.data.participantes || []).length === 0 && (r.data.importados || [])[0]?.codigo === 'IMP-0002',
  `status=${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);
r = await painel('buscarPorCelular', { token: tokDanilo, celular: '123' });
check('celular curto demais → 400', r.status === 400, `status=${r.status}`);
r = await painel('buscarPorCelular', { token: tokDanilo, celular: '11900000000' });
check('celular inexistente → 404', r.status === 404, `status=${r.status}`);

// ---------- resolver NÃO registra; abrir o cartão registra ----------
await painel('buscarPorCelular', { token: tokDanilo, celular: '21999998888' });
await painel('buscarPorNome', { token: tokDanilo, nome: 'Maria Clara Souza' });
r = await painel('lookupParticipant', { token: tokDanilo, codigo: '7002' });
check('duas resoluções + UMA abertura → o "quem viu" tem 1 abertura do Danilo',
  r.status === 200 && (r.data.cross?.consultations || []).filter((c) => c.meu).length === 1,
  `status=${r.status} consultations=${JSON.stringify(r.data.cross?.consultations)}`);
const imp2 = (await painel('buscarPorCelular', { token: tokDanilo, celular: '41977772222' })).data.importados[0];
r = await painel('registrarConsultaImportado', { token: tokDanilo, id: imp2.id });
check('abrir o importado achado pelo celular registra a vista (caminho da tela)',
  r.status === 200 && (r.data.curriculoImportado?.visualizacoes || []).length === 1,
  `status=${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);

// ---------- buscarPorNome ----------
r = await painel('buscarPorNome', { token: tokDanilo, nome: 'Maria Clara Souza' });
check('nome com homônimas → lista as DUAS (7001 e 7002)',
  r.status === 200 && (r.data.participantes || []).map((p) => p.codigo).sort().join() === '7001,7002' && (r.data.importados || []).length === 0,
  `status=${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);
r = await painel('buscarPorNome', { token: tokDanilo, nome: 'souza' });
check('busca "souza" → 2 participantes + importado IMP-0002',
  r.status === 200 && (r.data.participantes || []).length === 2 && (r.data.importados || [])[0]?.codigo === 'IMP-0002',
  `status=${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);
r = await painel('buscarPorNome', { token: tokDanilo, nome: 'JOSE ALMEIDA' });
check('nome sem acento e em caixa alta → acha o 7003',
  r.status === 200 && (r.data.participantes || [])[0]?.codigo === '7003', `status=${r.status}`);
r = await painel('buscarPorNome', { token: tokDanilo, nome: 'almeida jose' });
check('nome em ordem trocada → acha o 7003',
  r.status === 200 && (r.data.participantes || [])[0]?.codigo === '7003', `status=${r.status}`);
r = await painel('buscarPorNome', { token: tokDanilo, nome: 'carlos eduardo mendes' });
check('nome só de importado → IMP-0001, sem participante',
  r.status === 200 && (r.data.participantes || []).length === 0 && (r.data.importados || [])[0]?.codigo === 'IMP-0001',
  `status=${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);
r = await painel('buscarPorNome', { token: tokDanilo, nome: 'ab' });
check('nome curto demais → 400', r.status === 400, `status=${r.status}`);
r = await painel('buscarPorNome', { token: tokDanilo, nome: 'Zuleica Inexistente' });
check('nome inexistente → 404', r.status === 404, `status=${r.status}`);

// ---------- tela: os três jeitos de consultar ----------
{
  const html = readFileSync(new URL('../painel/index.html', import.meta.url), 'utf8');
  const apiJs = readFileSync(new URL('../api/panel.js', import.meta.url), 'utf8');
  check('tela: cartão mostra os três jeitos (código, celular, nome)',
    html.includes('Pelo código') && html.includes('Pelo celular') && html.includes('Pelo nome completo'));
  check('tela: campos e botões das buscas novas existem e estão ligados',
    html.includes('id="busca-celular"') && html.includes('id="busca-nome"')
    && html.includes('id="btn-consultar-celular"') && html.includes('id="btn-consultar-nome"')
    && html.includes("api('buscarPorCelular'") && html.includes("api('buscarPorNome'"));
  check('servidor: as duas ações novas existem',
    apiJs.includes("case 'buscarPorCelular'") && apiJs.includes("case 'buscarPorNome'"));
}

console.log(`\n${pass} PASS · ${fail} FAIL`);
server.close();
process.exit(fail ? 1 : 0);
