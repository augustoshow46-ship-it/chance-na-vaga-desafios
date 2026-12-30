// Teste de ponta a ponta LOCAL do lote "currículo na ferramenta + triagem"
// (api/_curriculo.js + ações novas em api/participante.js e api/panel.js).
// Sobe painel + área no mesmo servidor/KV em memória, com provedor de
// confirmação falso — mesmo padrão de teste-participante-local.mjs.
// TUDO fictício: participantes, usuários, CPF de exemplo público de testes.
// Rode: node test/teste-curriculo.mjs
import http from 'node:http';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = process.env.PANEL_API_KEY || 'test-key';

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');
const cv = require('../api/_curriculo.js');

// ---------- fixtures: PDF mínimo (latin1, streams sem compressão) ----------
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
// ---------- fixtures: DOCX mínimo (ZIP com document.xml + app.xml) ----------
function zipFake(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const e of entries) {
    const comp = zlib.deflateRawSync(e.data);
    const nomeBuf = Buffer.from(e.nome, 'utf8');
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8);
    local.writeUInt32LE(comp.length, 18); local.writeUInt32LE(e.data.length, 22);
    local.writeUInt16LE(nomeBuf.length, 26);
    locals.push(local, nomeBuf, comp);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(comp.length, 20); central.writeUInt32LE(e.data.length, 24);
    central.writeUInt16LE(nomeBuf.length, 28); central.writeUInt32LE(offset, 42);
    centrals.push(central, nomeBuf);
    offset += 30 + nomeBuf.length + comp.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8); eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}
function docxFake(linhas, paginas = 2) {
  const ps = linhas.map((l) => `<w:p><w:r><w:t>${l.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</w:t></w:r></w:p>`).join('');
  const doc = `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${ps}</w:body></w:document>`;
  const app = `<?xml version="1.0"?><Properties><Pages>${paginas}</Pages></Properties>`;
  return zipFake([
    { nome: 'word/document.xml', data: Buffer.from(doc, 'utf8') },
    { nome: 'docProps/app.xml', data: Buffer.from(app, 'utf8') },
  ]);
}

const TEXTO_COMPLETO = [
  'Maria Clara Souza',
  'E-mail: maria.clara@teste.com',
  'WhatsApp: (11) 98765-4321',
  'Nascimento: 15/03/1990',
  'CEP: 01311-200',
  'São Paulo - SP',
  'Experiência com vendas e atendimento ao público.',
];
const TEXTO_SEM_CEP = TEXTO_COMPLETO.filter((l) => !l.startsWith('CEP'));
const TEXTO_SENSIVEL = [...TEXTO_COMPLETO, 'CPF: 529.982.247-25', 'Rua das Flores, 123'];
const TEXTO_7003 = [
  'Ana Beatriz Lima',
  'ana.lima@teste.com',
  'Celular (21) 99777-6655',
  'Nascimento: 1988',
  'Rio de Janeiro - RJ',
  'Atendimento e recepção.',
];

// ---------- usuários e participantes fictícios ----------
const USERS = [
  { id: 'danilo', label: 'Danilo', role: 'recruiter', senha: 'Teste!Danilo#2026' },
  { id: 'augusto', label: 'Augusto (admin)', role: 'admin', senha: 'Teste!Augusto#2026' },
];
const records = [
  { codigo: '7001', nome: 'Maria Clara Souza', celular: '11987654321', desafio: 'Desafio das Profissões', area: 'Vendas', origem: 'whatsapp', data_hora: '21/12/2026 18:00:00', questoes_respondidas: '7', total_questoes: '7', acertos: '6', pontuacao: '900', vaga: 'Vendedora', nivel: '', detalhe: 'detalhe' },
  { codigo: '7002', nome: 'João Pedro Santos', celular: '84988887777', desafio: 'Desafio das Profissões', area: 'Atendimento', origem: 'whatsapp', data_hora: '21/12/2026 18:05:00', questoes_respondidas: '7', total_questoes: '7', acertos: '5', pontuacao: '700', vaga: 'Atendente', nivel: '', detalhe: 'detalhe' },
  { codigo: '7003', nome: 'Ana Beatriz Lima', celular: '21997776655', desafio: 'Desafio das Profissões', area: 'Recepção', origem: 'whatsapp', data_hora: '21/12/2026 18:10:00', questoes_respondidas: '7', total_questoes: '7', acertos: '7', pontuacao: '990', vaga: 'Recepcionista', nivel: '', detalhe: 'detalhe' },
];
function cnpjTeste(base12) {
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return base12 + String(dig(base12)) + String(dig(base12 + dig(base12)));
}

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
  if (r1.status !== 200) throw new Error(`solicitarConfirmacao ${celular}: ${r1.status}`);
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

// ---------- unidades da triagem (módulo direto) ----------
{
  const t = cv.triarCurriculo(pdfFake(TEXTO_COMPLETO), { nomeEsperado: 'Maria Clara Souza' });
  check('unidade: PDF completo → verde', t.ok && t.triagem.status === 'verde', JSON.stringify(t.triagem || t));
  const t2 = cv.triarCurriculo(pdfFake(TEXTO_SEM_CEP), { nomeEsperado: 'Maria Clara Souza' });
  check('unidade: PDF sem CEP → amarelo, faltando CEP', t2.ok && t2.triagem.status === 'amarelo' && t2.triagem.faltantesChaves.join() === 'cep', JSON.stringify(t2.triagem));
  const t3 = cv.triarCurriculo(pdfFake(TEXTO_SENSIVEL), { nomeEsperado: 'Maria Clara Souza' });
  check('unidade: CPF + endereço → orientar com sensíveis', t3.ok && t3.triagem.status === 'orientar' && t3.triagem.sensiveis.includes('CPF') && t3.triagem.sensiveis.includes('endereço completo da casa — orientar a deixar só cidade/UF e CEP'), JSON.stringify(t3.triagem));
  const t4 = cv.triarCurriculo(pdfFake(['']), { nomeEsperado: 'Maria Clara Souza' });
  check('unidade: PDF sem texto → nao-lido (nunca "bagunçado")', t4.ok && t4.triagem.status === 'nao-lido', JSON.stringify(t4.triagem || t4));
  const t5 = cv.triarCurriculo(docxFake(TEXTO_COMPLETO, 2), { nomeEsperado: 'Maria Clara Souza' });
  check('unidade: DOCX completo (2 págs) → verde', t5.ok && t5.triagem.status === 'verde' && t5.paginas === 2, JSON.stringify(t5.triagem || t5));
  const t6 = cv.triarCurriculo(docxFake(TEXTO_COMPLETO, 6), { nomeEsperado: 'Maria Clara Souza' });
  check('unidade: DOCX de 6 páginas → trava de páginas', !t6.ok && t6.erro === 'paginas' && t6.paginas === 6, JSON.stringify(t6));
  const t7 = cv.triarCurriculo(pdfFake(TEXTO_COMPLETO, 6), { nomeEsperado: 'Maria Clara Souza' });
  check('unidade: PDF de 6 páginas → trava de páginas', !t7.ok && t7.erro === 'paginas', JSON.stringify(t7));
  const t8 = cv.triarCurriculo(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]), { nomeArquivo: 'foto.jpg' });
  check('unidade: JPG → foto (conferir à mão)', t8.ok && t8.triagem.status === 'foto', JSON.stringify(t8.triagem || t8));
  const a = cv.analisarTexto('Fulano de Tal\nTelefone (11) 98765-4321', 'Fulano de Tal');
  check('unidade: celular válido NÃO vira CPF sensível', !a.sensiveis.includes('CPF'), JSON.stringify(a.sensiveis));
}

// ---------- preparação ----------
await painel('seedUsers', { users: USERS.map((u) => ({ id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha) })) }, process.env.PANEL_API_KEY);
await painel('syncParticipants', { records }, process.env.PANEL_API_KEY);
let r = await painel('login', { username: 'danilo', password: USERS[0].senha });
const tokDanilo = r.data.token;
await painel('saveIdentification', { token: tokDanilo, nome: 'Danilo Teste', cargo: 'Recrutador', nomeFantasia: 'Empresa Teste', cnpj: cnpjTeste('112223330001'), centroCusto: 'Matriz', emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });

// ---------- envio pelo candidato ----------
r = await area('enviarCurriculo', { codigo: '7001', arquivoBase64: b64(pdfFake(TEXTO_COMPLETO)), nomeArquivo: 'cv.pdf' });
check('sem sessão confirmada: enviar currículo → 401', r.status === 401, `status=${r.status}`);

const tok7001 = await confirmar('11987654321');
const tok7002 = await confirmar('84988887777');
const tok7003 = await confirmar('21997776655');

r = await area('enviarCurriculo', { token: tok7001, codigo: '7001', caminho: 'banco', nomeArquivo: 'cv.docx', arquivoBase64: b64(docxFake(TEXTO_COMPLETO, 2)) });
check('banco SEM área → 400 (envio não completa)', r.status === 400, `status=${r.status} ${JSON.stringify(r.data)}`);
r = await area('enviarCurriculo', { token: tok7001, codigo: '7001', caminho: 'banco', areaInteresse: 'Vendas', nomeArquivo: 'cv.docx', arquivoBase64: b64(docxFake(TEXTO_COMPLETO, 2)) });
check('banco COM área + DOCX completo → verde', r.status === 200 && r.data.curriculo.status === 'verde' && r.data.curriculo.caminho === 'banco', JSON.stringify(r.data));
r = await area('enviarCurriculo', { token: tok7001, codigo: '7001', caminho: 'banco', areaInteresse: 'Vendas', nomeArquivo: 'cv.pdf', arquivoBase64: b64(pdfFake(TEXTO_COMPLETO)) });
check('PDF completo → verde (substitui o anterior)', r.status === 200 && r.data.curriculo.status === 'verde', JSON.stringify(r.data.curriculo || r.data));
r = await area('meuCurriculo', { token: tok7001, codigo: '7001' });
check('meuCurriculo mostra o guardado', r.status === 200 && r.data.curriculo && r.data.curriculo.status === 'verde', JSON.stringify(r.data));

r = await area('enviarCurriculo', { token: tok7002, codigo: '7002', caminho: 'vaga', vagaTexto: 'Atendente', nomeArquivo: 'cv.pdf', arquivoBase64: b64(pdfFake(TEXTO_SENSIVEL)) });
check('currículo com CPF → orientar (recebido, nunca recusado)', r.status === 200 && r.data.curriculo.status === 'orientar' && r.data.curriculo.sensiveis.includes('CPF'), JSON.stringify(r.data.curriculo || r.data));
r = await area('enviarCurriculo', { token: tok7002, codigo: '7002', caminho: 'vaga', nomeArquivo: 'scan.pdf', arquivoBase64: b64(pdfFake([''])) });
check('PDF sem texto → nao-lido', r.status === 200 && r.data.curriculo.status === 'nao-lido', JSON.stringify(r.data.curriculo || r.data));
r = await area('enviarCurriculo', { token: tok7002, codigo: '7002', caminho: 'vaga', nomeArquivo: 'foto.jpg', arquivoBase64: b64(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5])) });
check('foto JPG → status foto', r.status === 200 && r.data.curriculo.status === 'foto', JSON.stringify(r.data.curriculo || r.data));

r = await area('enviarCurriculo', { token: tok7003, codigo: '7003', caminho: 'vaga', vagaTexto: 'Recepcionista', nomeArquivo: 'cv.pdf', arquivoBase64: b64(pdfFake(TEXTO_7003)) });
check('sem CEP (ano de nascimento só) → amarelo faltando CEP', r.status === 200 && r.data.curriculo.status === 'amarelo' && r.data.curriculo.faltantes.join() === 'CEP', JSON.stringify(r.data.curriculo || r.data));

r = await area('enviarCurriculo', { token: tok7001, codigo: '7001', caminho: 'vaga', nomeArquivo: 'cv6.pdf', arquivoBase64: b64(pdfFake(TEXTO_COMPLETO, 6)) });
check('PDF de 6 páginas → 400 com explicação do limite', r.status === 400 && /4 páginas/.test(r.data.error || ''), `status=${r.status} ${JSON.stringify(r.data)}`);
r = await area('enviarCurriculo', { token: tok7001, codigo: '7001', caminho: 'vaga', nomeArquivo: 'cv.txt', arquivoBase64: b64(Buffer.from('isto nao e um curriculo valido, so texto puro')) });
check('formato fora da lista → 400', r.status === 400, `status=${r.status}`);
{
  const grande = Buffer.alloc(5 * 1024 * 1024 + 10, 0x20);
  grande.write('%PDF-1.4', 0, 'latin1');
  r = await area('enviarCurriculo', { token: tok7001, codigo: '7001', caminho: 'vaga', nomeArquivo: 'grande.pdf', arquivoBase64: b64(grande) });
  check('arquivo > 5 MB → 400', r.status === 400, `status=${r.status}`);
}
r = await area('meuCurriculo', { token: tok7001, codigo: '7001' });
check('após as recusas de trava, o currículo verde continua guardado', r.status === 200 && r.data.curriculo.status === 'verde', JSON.stringify(r.data.curriculo || r.data));

// ---------- painel: pasta, selo e download ----------
r = await painel('listCurriculos', { token: tokDanilo });
check('pasta Currículos: contadores batem (3 recebidos, 1 verde, 1 amarelo, 1 foto, 1 banco)',
  r.status === 200 && r.data.contadores.recebidos === 3 && r.data.contadores.verdes === 1 && r.data.contadores.amarelos === 1 && r.data.contadores.fotos === 1 && r.data.contadores.varridos === 2 && r.data.contadores.banco === 1,
  JSON.stringify(r.data.contadores || r.data));
r = await painel('lookupParticipant', { token: tokDanilo, codigo: '7001' });
check('consulta pelo código traz o selo da triagem', r.status === 200 && r.data.curriculo && r.data.curriculo.status === 'verde', JSON.stringify(r.data.curriculo || r.data));
r = await painel('listParticipants', { token: tokDanilo });
{
  const todos = [...(r.data.completos || []), ...(r.data.outros || [])];
  const c7001 = todos.find((p) => p.codigo === '7001');
  check('cartão-resumo traz o selo do currículo', Boolean(c7001 && c7001.curriculoStatus === 'verde'), JSON.stringify(c7001 || {}));
}
{
  const url = `${base}/api/panel?action=downloadCurriculo&token=${encodeURIComponent(tokDanilo)}&codigo=7001`;
  const resp = await fetch(url);
  const buf = Buffer.from(await resp.arrayBuffer());
  check('download com sessão devolve o arquivo exato', resp.status === 200 && buf.equals(pdfFake(TEXTO_COMPLETO)), `status=${resp.status} bytes=${buf.length}`);
  const sem = await fetch(`${base}/api/panel?action=downloadCurriculo&codigo=7001`);
  check('download SEM sessão → 401', sem.status === 401, `status=${sem.status}`);
  const ruim = await fetch(`${base}/api/panel?action=downloadCurriculo&token=${encodeURIComponent(tokDanilo)}&codigo=abc`);
  check('download com código não numérico → 400', ruim.status === 400, `status=${ruim.status}`);
}

// ---------- exclusão definitiva apaga arquivo + triagem ----------
r = await area('excluirMeusDados', { token: tok7003, codigo: '7003', confirmar: true });
check('exclusão definitiva do 7003 ok', r.status === 200 && r.data.excluido === true, JSON.stringify(r.data));
r = await painel('listCurriculos', { token: tokDanilo });
check('após exclusão: pasta sem o 7003 (2 recebidos)', r.status === 200 && r.data.contadores.recebidos === 2 && !r.data.itens.some((i) => i.codigo === '7003'), JSON.stringify(r.data.contadores || r.data));
{
  const resp = await fetch(`${base}/api/panel?action=downloadCurriculo&token=${encodeURIComponent(tokDanilo)}&codigo=7003`);
  check('download do excluído → 404 (arquivo apagado junto)', resp.status === 404, `status=${resp.status}`);
}

console.log(`\n== teste-curriculo: ${pass} PASS, ${fail} FAIL ==`);
server.close();
process.exit(fail ? 1 : 0);
