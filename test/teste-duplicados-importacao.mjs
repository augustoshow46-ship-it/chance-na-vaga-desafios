// Teste de ponta a ponta LOCAL da TRAVA DE REPETIDOS na importação de
// currículos (item 15 de api/panel.js + índice panel:cvimp:byhash:* de
// api/_curriculo.js). Pedido do Augusto em 21 dez 2026, 22:46: arquivo
// EXATAMENTE igual (mesmos bytes) a um já importado NÃO pode ser
// guardado de novo — volta no relatório do lote como recusado
// "repetido — já importado como IMP-XXXX", sem consumir número da
// série. O que prova:
// - importar o mesmo arquivo 2 vezes: a 2ª é recusada como repetida,
//   apontando o IMP original; a pasta não cresce;
// - duplicado DENTRO do mesmo envio: o 2º igual é repetido do 1º;
// - arquivo DIFERENTE da mesma pessoa entra normal (a trava é do
//   arquivo, não da pessoa);
// - BACKFILL: registro "legado" (meta sem hashConteudo e sem entrada
//   no índice, como os IMP-0001..0049 reais) é indexado pela ação de
//   administração backfillHashImportados — e o reenvio dele passa a
//   ser recusado; o backfill é idempotente;
// - o backfill PREGUIÇOSO dentro da importação pega o legado seguinte
//   (o cenário real: a próxima leva do Augusto contra a primeira);
// - excluir o importado libera o hash DO ÍNDICE DA BASE (a trava de
//   repetidos é da base atual) — MAS, desde a TRAVA DE RETORNO DE
//   EXCLUÍDOS (item 23, ordem do Augusto em 22 dez 2026, 10:50),
//   reimportar o mesmo arquivo NÃO entra direto: cai na QUARENTENA
//   da diretoria (a cobertura completa da quarentena é do
//   teste-quarentena-excluidos.mjs; aqui só o reflexo nesta trava).
// TUDO fictício. Rode: node test/teste-duplicados-importacao.mjs
import http from 'node:http';
import { createRequire } from 'node:module';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = process.env.PANEL_API_KEY || 'test-key';

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const cv = require('../api/_curriculo.js');

// ---------- fixture: PDF mínimo (mesmo padrão dos outros testes) ----------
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

const TEXTO_A = [
  'Carlos Eduardo Mendes',
  'E-mail: carlos.mendes@teste.com',
  'WhatsApp: (31) 98888-7777',
  'Nascimento: 22/07/1985',
  'CEP: 30130-010',
  'Belo Horizonte - MG',
  'Experiência como vendedor e representante comercial.',
];
const TEXTO_B = [
  'Paula Regina Freitas',
  'paula.freitas@teste.com',
  'Celular (19) 97777-1111',
  'Nascimento: 03/11/1992',
  'CEP: 13083-000',
  'Campinas - SP',
  'Atendimento ao cliente e recepção.',
];
const TEXTO_C = [
  'Leonardo Xavier Prado',
  'E-mail: leonardo.xavier@teste.com',
  'WhatsApp: (11) 96666-5555',
  'Nascimento: 10/05/1988',
  'CEP: 05422-000',
  'São Paulo - SP',
  'Auxiliar administrativo e rotinas de escritório.',
];
const TEXTO_D = [
  'Fernanda Lima Souza',
  'E-mail: fernanda.lima@teste.com',
  'WhatsApp: (21) 95555-4444',
  'Nascimento: 27/09/1995',
  'CEP: 20040-020',
  'Rio de Janeiro - RJ',
  'Recepcionista bilíngue.',
];

// ---------- usuários fictícios ----------
const USERS = [
  { id: 'augusto', label: 'Augusto (admin)', role: 'admin', senha: 'Teste!Augusto#2026', senha2: '24681357' },
  { id: 'aline', label: 'Aline', role: 'recruiter', master: true, senha: 'Teste!Aline#2026', senha2: '13572468' },
  { id: 'danilo', label: 'Danilo', role: 'recruiter', senha: 'Teste!Danilo#2026' },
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
    return panel(req, res);
  });
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;

async function call(action, extra = {}, key = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (key) headers['x-panel-key'] = key;
  const resp = await fetch(`${base}/api/panel`, { method: 'POST', headers, body: JSON.stringify({ action, ...extra }) });
  return { status: resp.status, data: await resp.json().catch(() => ({})) };
}
const painel = (action, extra, key) => call(action, extra, key);
const b64 = (buf) => buf.toString('base64');

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}

// ---------- seed + login + identificação (Aline sai desbloqueada) ----------
await painel('seedUsers', {
  users: USERS.map((u) => ({
    id: u.id, label: u.label, role: u.role, master: Boolean(u.master),
    pwHash: panel.hashPassword(u.senha),
    ...(u.senha2 ? { dirHash: panel.hashPassword(u.senha2) } : {}),
  })),
}, process.env.PANEL_API_KEY);

async function login(id) {
  const u = USERS.find((x) => x.id === id);
  const r = await painel('login', { username: id, password: u.senha });
  if (r.status !== 200) throw new Error(`login ${id}: ${r.status}`);
  return r.data;
}
const lgAline = await login('aline');
{
  const r = await painel('saveIdentification', {
    token: lgAline.token, nome: 'Aline Teste', cargo: 'Diretora de RH',
    nomeFantasia: 'Empresa Aline', cnpj: cnpjTeste('112223330001'), centroCusto: 'Matriz', senha2: '13572468',
    emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000',
  });
  if (r.status !== 200) throw new Error(`ident aline: ${r.status} ${JSON.stringify(r.data)}`);
}
const tokAline = lgAline.token;
const importar = (arquivos) => painel('importCurriculos', { token: tokAline, arquivos });

// ---------- unidade: hash do conteúdo ----------
{
  const h1 = cv.hashDoConteudo(pdfFake(TEXTO_A));
  const h2 = cv.hashDoConteudo(pdfFake(TEXTO_A));
  const h3 = cv.hashDoConteudo(pdfFake(TEXTO_B));
  check('unidade: SHA-256 determinístico e distinto por conteúdo',
    /^[0-9a-f]{64}$/.test(h1) && h1 === h2 && h1 !== h3, `${h1} ${h3}`);
  const nada = await cv.buscarImportadoPorHash(h1);
  check('unidade: hash ainda não importado → null', nada === null, JSON.stringify(nada));
}

// ---------- 1) importa A; 2) importa A de novo → repetido ----------
let r = await importar([{ nomeArquivo: 'cv-carlos.pdf', arquivoBase64: b64(pdfFake(TEXTO_A)) }]);
check('importa o arquivo A → guardado como IMP-0001',
  r.status === 200 && r.data.importados === 1 && (r.data.resultados || [])[0].codigo === 'IMP-0001',
  `status=${r.status} ${JSON.stringify(r.data)}`);

r = await importar([{ nomeArquivo: 'cv-carlos-COPIA.pdf', arquivoBase64: b64(pdfFake(TEXTO_A)) }]);
{
  const res = (r.data.resultados || [])[0] || {};
  check('MESMOS bytes com outro nome de arquivo → recusado como repetido do IMP-0001',
    r.status === 200 && r.data.importados === 0 && r.data.repetidos === 1 && r.data.recusados === 1
    && res.ok === false && res.erro === 'repetido' && res.codigo === 'IMP-0001'
    && /IMP-0001/.test(res.mensagem || ''),
    `status=${r.status} ${JSON.stringify(r.data)}`);
}
r = await painel('listCurriculosImportados', { token: tokAline });
check('a pasta NÃO cresceu com o repetido (continua 1 importado)',
  r.status === 200 && r.data.contadores.importados === 1, JSON.stringify(r.data.contadores || {}));

// ---------- duplicado DENTRO do mesmo envio ----------
r = await importar([
  { nomeArquivo: 'cv-paula.pdf', arquivoBase64: b64(pdfFake(TEXTO_B)) },
  { nomeArquivo: 'cv-paula-2.pdf', arquivoBase64: b64(pdfFake(TEXTO_B)) },
]);
{
  const rs = r.data.resultados || [];
  check('mesmo envio com [B, B]: o 1º guarda (IMP-0002) e o 2º é repetido dele',
    r.status === 200 && r.data.importados === 1 && r.data.repetidos === 1
    && rs[0].ok === true && rs[0].codigo === 'IMP-0002'
    && rs[1].ok === false && rs[1].erro === 'repetido' && rs[1].codigo === 'IMP-0002',
    JSON.stringify(r.data));
}

// ---------- arquivo diferente da MESMA pessoa entra normal ----------
r = await importar([{ nomeArquivo: 'cv-carlos-atualizado.pdf', arquivoBase64: b64(pdfFake([...TEXTO_A, 'Curso de vendas concluído em 2026.'])) }]);
check('arquivo DIFERENTE da mesma pessoa → entra normal (IMP-0003, sem consumir nº no repetido)',
  r.status === 200 && r.data.importados === 1 && (r.data.resultados || [])[0].codigo === 'IMP-0003',
  JSON.stringify(r.data));

// ---------- BACKFILL via ação de administração ----------
r = await importar([{ nomeArquivo: 'cv-leonardo.pdf', arquivoBase64: b64(pdfFake(TEXTO_C)) }]);
const idLeonardo = ((r.data.resultados || [])[0] || {}).id;
check('importa o arquivo C → IMP-0004', r.status === 200 && (r.data.resultados || [])[0].codigo === 'IMP-0004', JSON.stringify(r.data));

// Simula o estado PRÉ-TRAVA do Leonardo: meta sem hashConteudo, sem
// entrada no índice de hashes e sem a flag da passada — como estavam
// os IMP-0001..0049 reais antes desta entrega.
const kvMap = globalThis.__panelLocalKv;
const metaLeo = JSON.parse(kvMap.get(`panel:cvimpmeta:${idLeonardo}`).value);
const hashLeo = metaLeo.hashConteudo;
delete metaLeo.hashConteudo;
kvMap.set(`panel:cvimpmeta:${idLeonardo}`, { value: JSON.stringify(metaLeo), exp: null });
kvMap.delete(`panel:cvimp:byhash:${hashLeo}`);
kvMap.delete('panel:cvimp:hashidx:v1');
{
  const sem = await cv.buscarImportadoPorHash(hashLeo);
  check('simulação legada: sem índice, o hash do Leonardo não resolve (a trava não pegaria)',
    sem === null, JSON.stringify(sem));
}
r = await painel('backfillHashImportados', {}, process.env.PANEL_API_KEY);
check('backfillHashImportados (chave do painel) indexa o legado: total 4, indexados ≥ 1',
  r.status === 200 && r.data.total === 4 && r.data.indexados >= 1 && r.data.semArquivo === 0,
  `status=${r.status} ${JSON.stringify(r.data)}`);
r = await painel('backfillHashImportados', {}, process.env.PANEL_API_KEY);
check('backfill é idempotente: 2ª rodada indexa 0 e confere os 4',
  r.status === 200 && r.data.indexados === 0 && r.data.jaOk === 4, JSON.stringify(r.data));
r = await painel('backfillHashImportados', {});
check('backfillHashImportados SEM a chave do painel → 401', r.status === 401, `status=${r.status}`);

r = await importar([{ nomeArquivo: 'cv-leonardo-reenvio.pdf', arquivoBase64: b64(pdfFake(TEXTO_C)) }]);
{
  const res = (r.data.resultados || [])[0] || {};
  check('depois do backfill, reenviar o arquivo do Leonardo → repetido do IMP-0004',
    r.status === 200 && r.data.importados === 0 && res.ok === false && res.erro === 'repetido' && res.codigo === 'IMP-0004',
    JSON.stringify(r.data));
}

// ---------- BACKFILL PREGUIÇOSO dentro da importação (cenário real) ----------
r = await importar([{ nomeArquivo: 'cv-fernanda.pdf', arquivoBase64: b64(pdfFake(TEXTO_D)) }]);
const idFernanda = ((r.data.resultados || [])[0] || {}).id;
check('importa o arquivo D → IMP-0005', r.status === 200 && (r.data.resultados || [])[0].codigo === 'IMP-0005', JSON.stringify(r.data));
const metaFer = JSON.parse(kvMap.get(`panel:cvimpmeta:${idFernanda}`).value);
const hashFer = metaFer.hashConteudo;
delete metaFer.hashConteudo;
kvMap.set(`panel:cvimpmeta:${idFernanda}`, { value: JSON.stringify(metaFer), exp: null });
kvMap.delete(`panel:cvimp:byhash:${hashFer}`);
kvMap.delete('panel:cvimp:hashidx:v1');
r = await importar([{ nomeArquivo: 'cv-fernanda-reenvio.pdf', arquivoBase64: b64(pdfFake(TEXTO_D)) }]);
{
  const res = (r.data.resultados || [])[0] || {};
  check('legado sem flag: a PRÓPRIA importação faz o backfill e recusa o repetido (IMP-0005)',
    r.status === 200 && r.data.importados === 0 && res.ok === false && res.erro === 'repetido' && res.codigo === 'IMP-0005',
    JSON.stringify(r.data));
}

// ---------- exclusão libera o hash DA BASE (mas o retorno é quarentena) ----------
{
  const metas = await cv.listarMetasImportados();
  const doCarlosAtualizado = metas.find((m) => m.codigo === 'IMP-0003');
  r = await painel('excluirCurriculoImportado', { token: tokAline, id: doCarlosAtualizado.id });
  check('Aline (diretoria) exclui o IMP-0003', r.status === 200, `status=${r.status} ${JSON.stringify(r.data)}`);
  const sem = await cv.buscarImportadoPorHash(cv.hashDoConteudo(pdfFake([...TEXTO_A, 'Curso de vendas concluído em 2026.'])));
  check('hash do excluído sai do índice DA BASE', sem === null, JSON.stringify(sem));
  r = await importar([{ nomeArquivo: 'cv-carlos-atualizado.pdf', arquivoBase64: b64(pdfFake([...TEXTO_A, 'Curso de vendas concluído em 2026.'])) }]);
  const resExc = (r.data.resultados || [])[0] || {};
  check('reimportar o arquivo do excluído → QUARENTENA da diretoria (item 23; NÃO entra direto)',
    r.status === 200 && r.data.importados === 0 && r.data.emQuarentena === 1 && resExc.erro === 'quarentena',
    JSON.stringify(r.data));
}

// ---------- GÊMEOS PRÉ-TRAVA: mesmo arquivo importado 2x ANTES da trava ----------
// A primeira leva real (IMP-0001..0049) já tinha arquivos repetidos
// entre si — importados antes de a trava existir, viraram DOIS
// registros com o mesmo conteúdo. O índice aponta para um deles e o
// backfill tem que considerar os dois conferidos (sem ficar virando o
// ponteiro de um para o outro a cada rodada).
const TEXTO_E = [
  'Ricardo Almeida Prado',
  'E-mail: ricardo.prado@teste.com',
  'WhatsApp: (41) 94444-3333',
  'Nascimento: 15/01/1991',
  'CEP: 80010-000',
  'Curitiba - PR',
  'Motorista entregador com CNH D.',
];
r = await importar([{ nomeArquivo: 'cv-ricardo.pdf', arquivoBase64: b64(pdfFake(TEXTO_E)) }]);
const idRicardo = ((r.data.resultados || [])[0] || {}).id;
const codigoRicardo = ((r.data.resultados || [])[0] || {}).codigo;
check('importa o arquivo E (base do gêmeo)', r.status === 200 && r.data.importados === 1, JSON.stringify(r.data));
{
  // Clona o registro do Ricardo como um "gêmeo pré-trava": outro id,
  // outro código IMP, MESMOS bytes e o mesmo hashConteudo na meta.
  const metaE = JSON.parse(kvMap.get(`panel:cvimpmeta:${idRicardo}`).value);
  const idGemeo = 'imp-gemeo-pre-trava';
  const metaGemeo = { ...metaE, id: idGemeo, codigo: 'IMP-9007' };
  kvMap.set(`panel:cvimpmeta:${idGemeo}`, { value: JSON.stringify(metaGemeo), exp: null });
  for (let n = 0; n < (metaE.pedacos || 0); n++) {
    const parte = kvMap.get(`panel:cvimpfile:${idRicardo}:${n}`);
    kvMap.set(`panel:cvimpfile:${idGemeo}:${n}`, { value: parte.value, exp: null });
  }
  kvMap.get('panel:cvimp:index').members.add(idGemeo);
  const bf = await cv.garantirIndiceHashImportados({ forcar: true });
  check('backfill com gêmeo pré-trava: NADA reindexa (os dois contam como conferidos)',
    bf.indexados === 0 && bf.jaOk === bf.total && bf.total === 6 && bf.semArquivo === 0,
    JSON.stringify(bf));
  const dono = await cv.buscarImportadoPorHash(cv.hashDoConteudo(pdfFake(TEXTO_E)));
  check('o índice segue apontando para o registro original (sem virar o ponteiro)',
    Boolean(dono && dono.id === idRicardo && dono.codigo === codigoRicardo), JSON.stringify(dono && dono.id));
  r = await importar([{ nomeArquivo: 'cv-ricardo-3a-vez.pdf', arquivoBase64: b64(pdfFake(TEXTO_E)) }]);
  const res = (r.data.resultados || [])[0] || {};
  check('reenviar o arquivo do gêmeo → repetido apontando o IMP original',
    r.status === 200 && r.data.importados === 0 && res.erro === 'repetido' && res.codigo === codigoRicardo,
    JSON.stringify(r.data));
}

console.log(`\n== teste-duplicados-importacao: ${pass} PASS, ${fail} FAIL ==`);
server.close();
process.exit(fail ? 1 : 0);
