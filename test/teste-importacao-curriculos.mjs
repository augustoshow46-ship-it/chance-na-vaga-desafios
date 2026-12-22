// Teste de ponta a ponta LOCAL do lote "importação de currículos de
// outras bases" (item 12 de api/panel.js + coleção cvimp* de
// api/_curriculo.js). Sobe painel + área no mesmo servidor/KV em
// memória — mesmo padrão de teste-curriculo.mjs.
// O que prova:
// - nível MASTER: admin importa; recrutador com a marca master (Aline)
//   importa; recrutador comum recebe 403 mesmo com sessão válida;
// - re-seed antigo (sem o campo master) NÃO derruba o nível de ninguém;
// - cada arquivo importado passa pela MESMA triagem (verde/orientar/
//   foto) e as travas da spec recusam POR ARQUIVO, sem derrubar o lote;
// - a pasta de importados é separada da de recepcionados (não se
//   misturam nos dois sentidos) e visível para recrutador comum;
// - cada item mostra quem importou e quando; os dados extraídos
//   (nome/celular/e-mail/CEP/cidade/UF) alimentam a busca por texto e
//   por UF; o celular fica indexado (panel:cvimp:bycel:*);
// - o importado ganha código da SÉRIE IMP (IMP-0001, IMP-0002, ...),
//   distinto dos códigos numéricos de participação: entra no relatório
//   da importação, no cartão da pasta, na busca e no índice
//   panel:cvimp:bycode:*;
// - download do importado só com sessão (401 sem; 400 id inválido;
//   404 id inexistente).
// TUDO fictício. Rode: node test/teste-importacao-curriculos.mjs
import http from 'node:http';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = process.env.PANEL_API_KEY || 'test-key';

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');
const cv = require('../api/_curriculo.js');

// ---------- fixtures: PDF/DOCX mínimos (mesmos de teste-curriculo) ----------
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

const TEXTO_VERDE = [
  'Carlos Eduardo Mendes',
  'E-mail: carlos.mendes@teste.com',
  'WhatsApp: (31) 98888-7777',
  'Nascimento: 22/07/1985',
  'CEP: 30130-010',
  'Belo Horizonte - MG',
  'Experiência como vendedor e representante comercial.',
];
const TEXTO_SENSIVEL = [
  'Paula Regina Freitas',
  'paula.freitas@teste.com',
  'Celular (19) 97777-1111',
  'Nascimento: 03/11/1992',
  'CEP: 13083-000',
  'Campinas - SP',
  'CPF: 529.982.247-25',
  'Atendimento ao cliente e recepção.',
];
const TEXTO_CANDIDATO = [
  'Maria Clara Souza',
  'E-mail: maria.clara@teste.com',
  'WhatsApp: (11) 98765-4321',
  'Nascimento: 15/03/1990',
  'CEP: 01311-200',
  'São Paulo - SP',
  'Experiência com vendas.',
];

// ---------- usuários fictícios ----------
const USERS = [
  { id: 'augusto', label: 'Augusto (admin)', role: 'admin', senha: 'Teste!Augusto#2026', senha2: '24681357' },
  { id: 'aline', label: 'Aline', role: 'recruiter', master: true, senha: 'Teste!Aline#2026', senha2: '13572468' },
  { id: 'danilo', label: 'Danilo', role: 'recruiter', senha: 'Teste!Danilo#2026' },
  { id: 'fernanda', label: 'Fernanda', role: 'recruiter', senha: 'Teste!Fernanda#2026' },
];
const records = [
  { codigo: '7001', nome: 'Maria Clara Souza', celular: '11987654321', desafio: 'Desafio das Profissões', area: 'Vendas', origem: 'whatsapp', data_hora: '21/12/2026 18:00:00', questoes_respondidas: '7', total_questoes: '7', acertos: '6', pontuacao: '900', vaga: 'Vendedora', nivel: '', detalhe: 'detalhe' },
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
const b64 = (buf) => buf.toString('base64');

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}

// ---------- unidade: triagem completa extrai os dados ----------
{
  const t = cv.triarCurriculoCompleto(pdfFake(TEXTO_VERDE), { nomeArquivo: 'cv-carlos.pdf' });
  check('unidade: triagem completa → verde + dados extraídos',
    t.ok && t.triagem.status === 'verde' && t.dados.nome === 'Carlos Eduardo Mendes'
    && t.dados.celular === '31988887777' && t.dados.email === 'carlos.mendes@teste.com'
    && t.dados.cep === '30130-010' && t.dados.cidade === 'Belo Horizonte' && t.dados.uf === 'MG',
    JSON.stringify(t.dados || t));
  const f = cv.triarCurriculoCompleto(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]), { nomeArquivo: 'Fernanda Lima Souza.jpg' });
  check('unidade: foto → nome vem do nome do arquivo', f.ok && f.triagem.status === 'foto' && f.dados.nome === 'Fernanda Lima Souza', JSON.stringify(f.dados || f));
}

// ---------- seed com master + logins ----------
const seedPayload = (comMaster) => USERS.map((u) => ({
  id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha),
  ...(comMaster ? { master: Boolean(u.master) } : {}),
  // Segunda senha de diretoria (item 13): hash no seed, como em produção.
  ...(u.senha2 ? { dirHash: panel.hashPassword(u.senha2) } : {}),
}));
await painel('seedUsers', { users: seedPayload(true) }, process.env.PANEL_API_KEY);
await painel('syncParticipants', { records }, process.env.PANEL_API_KEY);

async function login(id) {
  const u = USERS.find((x) => x.id === id);
  const r = await painel('login', { username: id, password: u.senha });
  if (r.status !== 200) throw new Error(`login ${id}: ${r.status}`);
  return r.data;
}
const lgAline = await login('aline');
const lgDanilo = await login('danilo');
const lgAugusto = await login('augusto');
const lgFernanda = await login('fernanda');
check('login: Aline é master e TEM segunda senha de diretoria', lgAline.master === true && lgAline.temSenhaDiretoria === true, JSON.stringify(lgAline));
check('login: sessão nova nasce SEM diretoria (canImportCurriculos=false mesmo p/ master)', lgAline.canImportCurriculos === false && lgAline.diretoriaDesbloqueada === false, JSON.stringify(lgAline));
check('login: Danilo (comum) NÃO é master e NÃO tem segunda senha', lgDanilo.master === false && lgDanilo.canImportCurriculos === false && lgDanilo.temSenhaDiretoria === false, JSON.stringify(lgDanilo));
check('login: Augusto (admin) é master pelo papel e tem segunda senha', lgAugusto.master === true && lgAugusto.temSenhaDiretoria === true && lgAugusto.canImportCurriculos === false, JSON.stringify(lgAugusto));

// Re-seed no formato ANTIGO (sem o campo master) não derruba o nível.
await painel('seedUsers', { users: seedPayload(false) }, process.env.PANEL_API_KEY);
const lgAline2 = await login('aline');
check('re-seed sem o campo master preserva o nível da Aline', lgAline2.master === true, JSON.stringify(lgAline2));

// Identificações (portão das ações do painel)
const idents = {
  aline: ['Aline Teste', 'Diretora de RH', 'Empresa Aline', '112223330001', 'Matriz'],
  danilo: ['Danilo Teste', 'Recrutador', 'Empresa Danilo', '445556660001', 'Matriz'],
  augusto: ['Augusto Teste', 'Diretor', 'LA Brasil', '778889990001', 'Matriz'],
  fernanda: ['Fernanda Teste', 'Recrutadora', 'Empresa Fernanda', '101112130001', 'Matriz'],
};
for (const [id, tok] of [['aline', lgAline.token], ['danilo', lgDanilo.token], ['augusto', lgAugusto.token], ['fernanda', lgFernanda.token]]) {
  const [nome, cargo, fantasia, base12, centro] = idents[id];
  // Aline ("Diretora de RH") e Augusto ("Diretor") têm cargo de
  // diretoria + segunda senha cadastrada: a identificação deles exige a
  // senha2 certa (item 13) — e já sai com a sessão desbloqueada.
  const senha2 = (USERS.find((x) => x.id === id) || {}).senha2 || '';
  const r = await painel('saveIdentification', { token: tok, nome, cargo, nomeFantasia: fantasia, cnpj: cnpjTeste(base12), centroCusto: centro, senha2, emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });
  if (r.status !== 200) throw new Error(`ident ${id}: ${r.status} ${JSON.stringify(r.data)}`);
}
const tokAline = lgAline.token, tokDanilo = lgDanilo.token, tokAugusto = lgAugusto.token, tokFernanda = lgFernanda.token;

// ---------- portão master na API ----------
let r = await painel('importCurriculos', { token: tokDanilo, arquivos: [{ nomeArquivo: 'cv.pdf', arquivoBase64: b64(pdfFake(TEXTO_VERDE)) }] });
check('recrutador comum (Danilo) importando → 403', r.status === 403, `status=${r.status} ${JSON.stringify(r.data)}`);
r = await painel('importCurriculos', { token: tokFernanda, arquivos: [{ nomeArquivo: 'cv.pdf', arquivoBase64: b64(pdfFake(TEXTO_VERDE)) }] });
check('recrutadora comum (Fernanda) importando → 403', r.status === 403, `status=${r.status}`);
r = await painel('importCurriculos', { arquivos: [{ nomeArquivo: 'cv.pdf', arquivoBase64: b64(pdfFake(TEXTO_VERDE)) }] });
check('importar SEM sessão → 401', r.status === 401, `status=${r.status}`);
r = await painel('listCurriculosImportados', {});
check('listar importados SEM sessão → 401', r.status === 401, `status=${r.status}`);

// ---------- Aline (master) importa: verde com dados ----------
r = await painel('importCurriculos', { token: tokAline, arquivos: [{ nomeArquivo: 'cv-carlos.pdf', arquivoBase64: b64(pdfFake(TEXTO_VERDE)) }] });
const resCarlos = (r.data.resultados || [])[0] || {};
check('Aline importa PDF completo → guardado verde',
  r.status === 200 && r.data.importados === 1 && resCarlos.ok === true && resCarlos.status === 'verde',
  `status=${r.status} ${JSON.stringify(r.data)}`);
check('série IMP: o primeiro importado recebe o código IMP-0001',
  resCarlos.codigo === 'IMP-0001', JSON.stringify(resCarlos));
check('dados extraídos do importado (nome/celular/e-mail/CEP/cidade/UF)',
  resCarlos.dados && resCarlos.dados.nome === 'Carlos Eduardo Mendes' && resCarlos.dados.celular === '31988887777'
  && resCarlos.dados.email === 'carlos.mendes@teste.com' && resCarlos.dados.cep === '30130-010'
  && resCarlos.dados.cidade === 'Belo Horizonte' && resCarlos.dados.uf === 'MG',
  JSON.stringify(resCarlos.dados || {}));
const idCarlos = resCarlos.id;

// ---------- lote misto: travas por arquivo, sem derrubar o lote ----------
r = await painel('importCurriculos', {
  token: tokAline,
  arquivos: [
    { nomeArquivo: 'cv-paula.pdf', arquivoBase64: b64(pdfFake(TEXTO_SENSIVEL)) },
    { nomeArquivo: 'Fernanda Lima Souza.jpg', arquivoBase64: b64(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4])) },
    { nomeArquivo: 'cv.txt', arquivoBase64: b64(Buffer.from('texto puro, nao e curriculo')) },
    { nomeArquivo: 'cv-longo.pdf', arquivoBase64: b64(pdfFake(TEXTO_VERDE, 6)) },
  ],
});
{
  const rs = r.data.resultados || [];
  check('lote misto: 2 guardados, 2 recusados nas travas (formato/páginas)',
    r.status === 200 && r.data.importados === 2 && r.data.recusados === 2
    && rs[0].ok === true && rs[0].status === 'orientar'
    && rs[1].ok === true && rs[1].status === 'foto'
    && rs[2].ok === false && rs[2].erro === 'formato'
    && rs[3].ok === false && rs[3].erro === 'paginas',
    JSON.stringify(r.data));
  check('série IMP: guardados seguem a sequência (IMP-0002, IMP-0003); recusado NÃO consome número',
    rs[0].codigo === 'IMP-0002' && rs[1].codigo === 'IMP-0003' && !rs[2].codigo && !rs[3].codigo,
    JSON.stringify(rs.map((x) => x.codigo)));
}
{
  const grande = Buffer.alloc(5 * 1024 * 1024 + 10, 0x20);
  grande.write('%PDF-1.4', 0, 'latin1');
  r = await painel('importCurriculos', { token: tokAline, arquivos: [{ nomeArquivo: 'grande.pdf', arquivoBase64: b64(grande) }] });
  const rs = (r.data.resultados || [])[0] || {};
  check('arquivo > 5 MB → recusado por arquivo (erro tamanho)', r.status === 200 && rs.ok === false && rs.erro === 'tamanho', JSON.stringify(rs));
}
r = await painel('importCurriculos', {
  token: tokAline,
  arquivos: Array.from({ length: panel.CV_IMPORT_POR_ENVIO_MAX + 1 }, (_, i) => ({ nomeArquivo: `cv${i}.pdf`, arquivoBase64: b64(pdfFake(TEXTO_VERDE)) })),
});
check('envio acima do teto por requisição → 400', r.status === 400, `status=${r.status}`);

// ---------- Augusto (admin) importa DOCX ----------
r = await painel('importCurriculos', { token: tokAugusto, arquivos: [{ nomeArquivo: 'cv-docx.docx', arquivoBase64: b64(docxFake(TEXTO_VERDE, 2)) }] });
check('admin importa DOCX → guardado', r.status === 200 && r.data.importados === 1 && (r.data.resultados || [])[0].status === 'verde', JSON.stringify(r.data));
check('série IMP: a sequência continua entre importadores (IMP-0004)',
  (r.data.resultados || [])[0].codigo === 'IMP-0004', JSON.stringify((r.data.resultados || [])[0]));

// ---------- pasta visível para recrutador comum, com autoria ----------
r = await painel('listCurriculosImportados', { token: tokDanilo });
{
  const c = r.data.contadores || {};
  const itens = r.data.itens || [];
  const doCarlos = itens.find((i) => i.id === idCarlos);
  const daFoto = itens.find((i) => i.status === 'foto');
  check('Danilo (comum) VÊ a pasta: contadores 4 importados (2 verdes, 1 orientar, 1 foto)',
    r.status === 200 && c.importados === 4 && c.verdes === 2 && c.orientar === 1 && c.fotos === 1,
    JSON.stringify(c));
  check('item mostra origem + quem importou + quando',
    Boolean(doCarlos && doCarlos.origem === 'importado' && doCarlos.importadoPor && doCarlos.importadoPor.nome === 'Aline' && doCarlos.importadoEm),
    JSON.stringify(doCarlos || {}));
  check('cartão do importado traz o código da série IMP',
    Boolean(doCarlos && doCarlos.codigo === 'IMP-0001'), JSON.stringify(doCarlos || {}));
  check('foto importada: nome extraído do nome do arquivo', Boolean(daFoto && daFoto.dados.nome === 'Fernanda Lima Souza'), JSON.stringify(daFoto || {}));
  check('canImportCurriculos=false para o Danilo na resposta da pasta', r.data.canImportCurriculos === false, JSON.stringify(r.data.canImportCurriculos));
}

// ---------- busca: texto (cargo/nome) e UF ----------
r = await painel('listCurriculosImportados', { token: tokDanilo, busca: 'vendedor' });
check('busca por cargo no texto ("vendedor") acha os de vendas', r.status === 200 && r.data.itens.length === 2 && r.data.itens.every((i) => i.dados.nome === 'Carlos Eduardo Mendes'), JSON.stringify((r.data.itens || []).map((i) => i.id)));
r = await painel('listCurriculosImportados', { token: tokDanilo, uf: 'SP' });
check('filtro UF=SP → só a Paula (Campinas)', r.status === 200 && r.data.itens.length === 1 && r.data.itens[0].dados.nome === 'Paula Regina Freitas', JSON.stringify(r.data.itens || []));
r = await painel('listCurriculosImportados', { token: tokDanilo, uf: 'MG' });
check('filtro UF=MG → os dois do Carlos (PDF + DOCX)', r.status === 200 && r.data.itens.length === 2, JSON.stringify((r.data.itens || []).length));
r = await painel('listCurriculosImportados', { token: tokDanilo, busca: 'termo-que-nao-existe-xyz' });
check('busca sem casamento → lista vazia', r.status === 200 && r.data.itens.length === 0, JSON.stringify(r.data.itens || []));
r = await painel('listCurriculosImportados', { token: tokDanilo, busca: 'IMP-0002' });
check('busca pelo código IMP-0002 → só a Paula', r.status === 200 && r.data.itens.length === 1 && r.data.itens[0].codigo === 'IMP-0002' && r.data.itens[0].dados.nome === 'Paula Regina Freitas', JSON.stringify(r.data.itens || []));
r = await painel('listCurriculosImportados', { token: tokDanilo, busca: 'imp-00' });
check('busca pelo prefixo da série (imp-00) → todos os importados', r.status === 200 && r.data.itens.length === 4, JSON.stringify((r.data.itens || []).length));

// ---------- índice por celular (cruzamento futuro) ----------
{
  const ids = await cv.listarIdsImportadosPorCelular('31988887777');
  check('celular do importado fica indexado (cvimp:bycel)', ids.includes(idCarlos), JSON.stringify(ids));
}

// ---------- índice pelo código da série IMP ----------
{
  const meta = await cv.buscarImportadoPorCodigo('IMP-0001');
  check('código IMP-0001 resolve para o registro do Carlos', Boolean(meta && meta.id === idCarlos && meta.codigo === 'IMP-0001'), JSON.stringify(meta && meta.id));
  const foto = await cv.buscarImportadoPorCodigo('imp-0003');
  check('busca pelo código aceita minúsculas (imp-0003 → foto)', Boolean(foto && foto.triagem && foto.triagem.status === 'foto'), JSON.stringify(foto && foto.id));
  const nada = await cv.buscarImportadoPorCodigo('IMP-9999');
  check('código IMP inexistente → null (sem inventar registro)', nada === null, JSON.stringify(nada));
  const naoImp = await cv.buscarImportadoPorCodigo('7001');
  check('código de participante NÃO resolve como importado', naoImp === null, JSON.stringify(naoImp));
}

// ---------- separação: recepcionados x importados ----------
{
  const r1 = await area('solicitarConfirmacao', { celular: '11987654321' });
  const r2 = await area('confirmarCodigo', { celular: '11987654321', codigo: enviados.get('11987654321') });
  if (r1.status !== 200 || r2.status !== 200) throw new Error('confirmação do candidato falhou');
  r = await area('enviarCurriculo', { token: r2.data.token, codigo: '7001', caminho: 'vaga', vagaTexto: 'Vendedora', nomeArquivo: 'cv.pdf', arquivoBase64: b64(pdfFake(TEXTO_CANDIDATO)) });
  check('candidato envia o dele pela ferramenta (recepcionado)', r.status === 200 && r.data.curriculo.status === 'verde', JSON.stringify(r.data));
}
r = await painel('listCurriculos', { token: tokDanilo });
check('recepcionados: só o do candidato (1) — importado NÃO mistura',
  r.status === 200 && r.data.contadores.recebidos === 1 && (r.data.itens || []).every((i) => i.codigo === '7001'),
  JSON.stringify(r.data.contadores || r.data));
r = await painel('listCurriculosImportados', { token: tokDanilo });
check('importados: continuam 4 — recepcionado NÃO mistura',
  r.status === 200 && r.data.contadores.importados === 4 && (r.data.itens || []).every((i) => String(i.id).startsWith('imp-')),
  JSON.stringify(r.data.contadores || r.data));

// ---------- download do importado ----------
{
  const url = `${base}/api/panel?action=downloadCurriculoImportado&token=${encodeURIComponent(tokDanilo)}&id=${encodeURIComponent(idCarlos)}`;
  const resp = await fetch(url);
  const buf = Buffer.from(await resp.arrayBuffer());
  check('download do importado com sessão devolve o arquivo exato', resp.status === 200 && buf.equals(pdfFake(TEXTO_VERDE)), `status=${resp.status} bytes=${buf.length}`);
  const sem = await fetch(`${base}/api/panel?action=downloadCurriculoImportado&id=${encodeURIComponent(idCarlos)}`);
  check('download do importado SEM sessão → 401', sem.status === 401, `status=${sem.status}`);
  const ruim = await fetch(`${base}/api/panel?action=downloadCurriculoImportado&token=${encodeURIComponent(tokDanilo)}&id=abc`);
  check('download com id inválido → 400', ruim.status === 400, `status=${ruim.status}`);
  const falta = await fetch(`${base}/api/panel?action=downloadCurriculoImportado&token=${encodeURIComponent(tokDanilo)}&id=imp-zzzz-zzzzzzzzzz`);
  check('download de id inexistente → 404', falta.status === 404, `status=${falta.status}`);
}

// ---------- RE-GATE nível diretoria (item 13): master sozinho não basta ----------
// Sessão NOVA da Aline (master, com segunda senha): nasce travada —
// importar é recusado até o desbloqueio com a senha2 nesta sessão.
{
  const lg = await login('aline');
  let rr = await painel('importCurriculos', { token: lg.token, arquivos: [{ nomeArquivo: 'cv.pdf', arquivoBase64: b64(pdfFake(TEXTO_VERDE)) }] });
  check('RE-GATE: Aline master em sessão nova (sem desbloqueio) importando → 403', rr.status === 403, `status=${rr.status} ${JSON.stringify(rr.data)}`);
  rr = await painel('unlockDiretoria', { token: lg.token, senha2: '99999999' });
  check('RE-GATE: desbloqueio com segunda senha ERRADA → 401', rr.status === 401, `status=${rr.status}`);
  rr = await painel('unlockDiretoria', { token: lg.token, senha2: '13572468' });
  check('RE-GATE: desbloqueio com a segunda senha certa → 200', rr.status === 200 && rr.data.diretoriaDesbloqueada === true, `status=${rr.status} ${JSON.stringify(rr.data)}`);
  // Arquivo DIFERENTE do IMP-0001 (mesma pessoa, conteúdo novo): a
  // trava de repetidos (item 15) é por bytes exatos — reimportar os
  // bytes do IMP-0001 aqui seria recusado como repetido (ver
  // teste-duplicados-importacao.mjs).
  rr = await painel('importCurriculos', { token: lg.token, arquivos: [{ nomeArquivo: 'cv.pdf', arquivoBase64: b64(pdfFake([...TEXTO_VERDE, 'Currículo atualizado em dezembro de 2026.'])) }] });
  check('RE-GATE: depois do desbloqueio, a mesma sessão importa', rr.status === 200 && rr.data.importados === 1, `status=${rr.status} ${JSON.stringify(rr.data)}`);
}

console.log(`\n== teste-importacao-curriculos: ${pass} PASS, ${fail} FAIL ==`);
server.close();
process.exit(fail ? 1 : 0);
