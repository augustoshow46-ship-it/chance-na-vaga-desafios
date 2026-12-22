// Teste LOCAL do item 16 de api/panel.js — BUSCA POR CEP COM RAIO +
// VER CURRÍCULO COMPLETO (pedido do Augusto em 21 dez 2026, 22:45, com
// os refinos das 22:48, 22:50, 22:51 e 22:54).
// O que prova:
// - unidade: normalizarCep e distanciaKm (Paulista × Pinheiros ~3,3 km;
//   Paulista × Salvador > 1.000 km);
// - buscarPorCep cobre as DUAS coleções (recepcionados + importados),
//   ordena por distância e devolve centro/rua/bairro da vaga;
// - recepcionado ANTIGO sem dados na meta: a busca lê o arquivo,
//   extrai o CEP e GRAVA de volta na meta (write-back conferido);
// - cruzamento cidade×estado: sem CEP da mesma cidade → mesmaCidade;
//   sem CEP do mesmo estado → mesmoEstado; sem CEP de outro estado →
//   semLocalizacao; CEP não localizado → semLocalizacao com o motivo;
//   CEP MEDIDO fora do raio NÃO cai nos grupos de fallback;
// - raio livre: 2.000 km alcança Salvador (>1.000 km); 7 km (fora dos
//   chips) funciona; 0, 2.001 e texto → 400; CEP malformado e CEP da
//   vaga não localizado → 400; sem sessão → 401;
// - textoCurriculo/textoCurriculoImportado devolvem o texto completo;
// - GET verCurriculo/verCurriculoImportado servem INLINE com a sessão;
//   download segue attachment; sem token → 401.
// DETERMINISMO: as coordenadas vêm do CACHE do KV local, semeado aqui
// com as coordenadas reais conhecidas (AwesomeAPI) — nenhuma chamada
// externa acontece neste teste.
// TUDO fictício. Rode: node test/teste-busca-cep.mjs
import http from 'node:http';
import { createRequire } from 'node:module';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = 'chave-teste-local';

// KV local compartilhado, semeado ANTES de carregar os módulos: o
// cache de coordenadas (panel:cepgeo3:*) já nasce povoado.
globalThis.__panelLocalKv = new Map();
const GEO = {
  '01311200': { ok: true, lat: -23.5632188, lng: -46.6542596, fonte: 'teste', cidade: 'São Paulo', uf: 'SP', rua: 'Avenida Paulista', bairro: 'Bela Vista' },
  '05422010': { ok: true, lat: -23.5671282, lng: -46.6864135, fonte: 'teste', cidade: 'São Paulo', uf: 'SP', rua: 'Rua dos Pinheiros', bairro: 'Pinheiros' },
  '05847000': { ok: true, lat: -23.6548155, lng: -46.7501168, fonte: 'teste', cidade: 'São Paulo', uf: 'SP', rua: 'Avenida Carlos Lacerda', bairro: 'Capão Redondo' },
  '40020000': { ok: true, lat: -12.9755815, lng: -38.513305, fonte: 'teste', cidade: 'Salvador', uf: 'BA', rua: 'Rua Chile', bairro: 'Centro' },
  '99999000': { ok: false },
};
for (const [cep, v] of Object.entries(GEO)) {
  globalThis.__panelLocalKv.set(`panel:cepgeo3:${cep}`, { value: JSON.stringify(v), exp: null });
}

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');
const curriculo = require('../api/_curriculo.js');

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
const TEXTO_PINHEIROS = [
  'Maria Clara Souza',
  'E-mail: maria.clara@teste.com',
  'WhatsApp: (11) 98765-4321',
  'Nascimento: 15/03/1990',
  'CEP: 05422-010',
  'São Paulo - SP',
  'Experiência com vendas e atendimento ao público.',
];
const TEXTO_CEP_FALSO = [
  'Roberto Alves Prado',
  'E-mail: roberto.prado@teste.com',
  'WhatsApp: (81) 98888-1111',
  'Nascimento: 02/11/1988',
  'CEP: 99999-000',
  'Recife - PE',
  'Experiência com logística e estoque.',
];
const TEXTO_SEM_CEP_SP = [
  'Juliana Castro Melo',
  'E-mail: juliana.melo@teste.com',
  'WhatsApp: (11) 97777-3333',
  'Nascimento: 20/06/1995',
  'São Paulo - SP',
  'Experiência com recepção e rotinas administrativas.',
];

// ---------- usuários e participantes fictícios ----------
const USERS = [
  { id: 'augusto', label: 'Augusto (admin)', role: 'admin', senha: 'Teste!Augusto#2026' },
  { id: 'aline', label: 'Aline', role: 'recruiter', master: true, senha: 'Teste!Aline#2026', senha2: '13572468' },
  { id: 'danilo', label: 'Danilo', role: 'recruiter', senha: 'Teste!Danilo#2026' },
];
const records = [
  { codigo: '7001', nome: 'Maria Clara Souza', celular: '11987654321', desafio: 'Desafio das Profissões', area: 'Vendas', origem: 'whatsapp', data_hora: '21/12/2026 18:00:00', questoes_respondidas: '7', total_questoes: '7', acertos: '6', pontuacao: '900', vaga: 'Vendedora', nivel: '', detalhe: 'detalhe' },
  { codigo: '7002', nome: 'Paulo Salvador Teste', celular: '71988887777', desafio: 'Desafio das Profissões', area: 'Vendas', origem: 'whatsapp', data_hora: '21/12/2026 18:02:00', questoes_respondidas: '7', total_questoes: '7', acertos: '5', pontuacao: '700', vaga: 'Vendedor', nivel: '', detalhe: 'detalhe' },
  { codigo: '7003', nome: 'Juliana Castro Melo', celular: '11977773333', desafio: 'Desafio das Profissões', area: 'Administrativo', origem: 'whatsapp', data_hora: '21/12/2026 18:04:00', questoes_respondidas: '7', total_questoes: '7', acertos: '5', pontuacao: '720', vaga: 'Recepcionista', nivel: '', detalhe: 'detalhe' },
  { codigo: '7004', nome: 'Campinas Sem Cep', celular: '19977774444', desafio: 'Desafio das Profissões', area: 'Administrativo', origem: 'whatsapp', data_hora: '21/12/2026 18:06:00', questoes_respondidas: '7', total_questoes: '7', acertos: '4', pontuacao: '650', vaga: 'Auxiliar', nivel: '', detalhe: 'detalhe' },
  { codigo: '7005', nome: 'Bahia Sem Cep', celular: '71977775555', desafio: 'Desafio das Profissões', area: 'Vendas', origem: 'whatsapp', data_hora: '21/12/2026 18:08:00', questoes_respondidas: '7', total_questoes: '7', acertos: '4', pontuacao: '640', vaga: 'Vendedor', nivel: '', detalhe: 'detalhe' },
  { codigo: '7006', nome: 'Capao Redondo Longe', celular: '11977776666', desafio: 'Desafio das Profissões', area: 'Vendas', origem: 'whatsapp', data_hora: '21/12/2026 18:10:00', questoes_respondidas: '7', total_questoes: '7', acertos: '6', pontuacao: '810', vaga: 'Vendedor', nivel: '', detalhe: 'detalhe' },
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

// ---------- unidade ----------
{
  const PAULISTA = { lat: GEO['01311200'].lat, lng: GEO['01311200'].lng };
  const PINHEIROS = { lat: GEO['05422010'].lat, lng: GEO['05422010'].lng };
  const SALVADOR = { lat: GEO['40020000'].lat, lng: GEO['40020000'].lng };
  const dPP = panel.distanciaKm(PAULISTA, PINHEIROS);
  check('unidade: Paulista × Pinheiros entre 2 e 6 km', dPP > 2 && dPP < 6, `d=${dPP}`);
  const dPS = panel.distanciaKm(PAULISTA, SALVADOR);
  check('unidade: Paulista × Salvador > 1.000 km', dPS > 1000, `d=${dPS}`);
  check('unidade: normalizarCep aceita com e sem traço', panel.normalizarCep('01311-200') === '01311200' && panel.normalizarCep('01311200') === '01311200');
  check('unidade: normalizarCep recusa curto/longo/lixo', panel.normalizarCep('123') === null && panel.normalizarCep('013112000') === null && panel.normalizarCep('abcdefgh') === null);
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
  return r.data.token;
}
const tokAline = await login('aline');
const tokDanilo = await login('danilo');
{
  const rA = await painel('saveIdentification', { token: tokAline, nome: 'Aline Teste', cargo: 'Diretora de RH', nomeFantasia: 'Empresa Aline', cnpj: cnpjTeste('112223330001'), centroCusto: 'Matriz', senha2: '13572468', emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });
  if (rA.status !== 200) throw new Error(`ident aline: ${rA.status} ${JSON.stringify(rA.data)}`);
  const rD = await painel('saveIdentification', { token: tokDanilo, nome: 'Danilo Teste', cargo: 'Recrutador', nomeFantasia: 'Empresa Danilo', cnpj: cnpjTeste('445556660001'), centroCusto: 'Matriz', emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });
  if (rD.status !== 200) throw new Error(`ident danilo: ${rD.status} ${JSON.stringify(rD.data)}`);
}

// ---------- recepcionados guardados direto na coleção ----------
// 7001: meta ANTIGA, sem dados — a busca tem que extrair do arquivo.
const TRIAGEM = { status: 'verde', rotulo: '🟢 Em ordem', faltantes: [], sensiveis: [], campos: null };
await curriculo.salvarCurriculo('7001', pdfFake(TEXTO_PINHEIROS), {
  nomeArquivo: 'cv-maria-clara.pdf', tipo: 'pdf', tamanhoBytes: 100, paginas: 1,
  enviadoEm: '2026-12-21T18:00:00.000Z', enviadoPor: 'participante', caminho: 'vaga', vagaTexto: 'Vendedora', areaInteresse: '', triagem: TRIAGEM,
});
// 7002..7006: metas COM dados (como os envios novos já nascem).
const dadosBase = { nome: '', celular: '', email: '' };
await curriculo.salvarCurriculo('7002', pdfFake(['Paulo Salvador Teste', 'Currículo de teste com dados já extraídos na meta.']), {
  nomeArquivo: 'cv-paulo.pdf', tipo: 'pdf', tamanhoBytes: 100, paginas: 1,
  enviadoEm: '2026-12-21T18:02:00.000Z', enviadoPor: 'participante', caminho: 'vaga', vagaTexto: 'Vendedor', areaInteresse: '', triagem: TRIAGEM,
  dados: { ...dadosBase, cep: '40020-000', cidade: 'Salvador', uf: 'BA' },
});
await curriculo.salvarCurriculo('7003', pdfFake(TEXTO_SEM_CEP_SP), {
  nomeArquivo: 'cv-juliana.pdf', tipo: 'pdf', tamanhoBytes: 100, paginas: 1,
  enviadoEm: '2026-12-21T18:04:00.000Z', enviadoPor: 'participante', caminho: 'vaga', vagaTexto: 'Recepcionista', areaInteresse: '', triagem: TRIAGEM,
  dados: { ...dadosBase, cep: '', cidade: 'São Paulo', uf: 'SP' },
});
await curriculo.salvarCurriculo('7004', pdfFake(['Campinas Sem Cep', 'Currículo de teste com dados já extraídos na meta.']), {
  nomeArquivo: 'cv-campinas.pdf', tipo: 'pdf', tamanhoBytes: 100, paginas: 1,
  enviadoEm: '2026-12-21T18:06:00.000Z', enviadoPor: 'participante', caminho: 'banco', vagaTexto: '', areaInteresse: 'Administrativo', triagem: TRIAGEM,
  dados: { ...dadosBase, cep: '', cidade: 'Campinas', uf: 'SP' },
});
await curriculo.salvarCurriculo('7005', pdfFake(['Bahia Sem Cep', 'Currículo de teste com dados já extraídos na meta.']), {
  nomeArquivo: 'cv-bahia.pdf', tipo: 'pdf', tamanhoBytes: 100, paginas: 1,
  enviadoEm: '2026-12-21T18:08:00.000Z', enviadoPor: 'participante', caminho: 'vaga', vagaTexto: 'Vendedor', areaInteresse: '', triagem: TRIAGEM,
  dados: { ...dadosBase, cep: '', cidade: 'Salvador', uf: 'BA' },
});
await curriculo.salvarCurriculo('7006', pdfFake(['Capao Redondo Longe', 'Currículo de teste com dados já extraídos na meta.']), {
  nomeArquivo: 'cv-capao.pdf', tipo: 'pdf', tamanhoBytes: 100, paginas: 1,
  enviadoEm: '2026-12-21T18:10:00.000Z', enviadoPor: 'participante', caminho: 'vaga', vagaTexto: 'Vendedor', areaInteresse: '', triagem: TRIAGEM,
  dados: { ...dadosBase, cep: '05847-000', cidade: 'São Paulo', uf: 'SP' },
});

// ---------- importados pela Aline (diretoria): IMP-0001..0003 ----------
let r = await painel('importCurriculos', {
  token: tokAline,
  arquivos: [
    { nomeArquivo: 'cv-maria-clara-imp.pdf', arquivoBase64: b64(pdfFake(TEXTO_PINHEIROS)) },
    { nomeArquivo: 'cv-roberto.pdf', arquivoBase64: b64(pdfFake(TEXTO_CEP_FALSO)) },
    { nomeArquivo: 'cv-juliana-imp.pdf', arquivoBase64: b64(pdfFake(TEXTO_SEM_CEP_SP)) },
  ],
});
check('importação dos 3 → IMP-0001..0003', r.status === 200
  && (r.data.resultados || []).map((x) => x.codigo).join(',') === 'IMP-0001,IMP-0002,IMP-0003',
  `status=${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);
const idImp1 = (r.data.resultados || [])[0]?.id;

// ---------- a busca principal: vaga na Paulista, raio 10 ----------
r = await painel('buscarPorCep', { token: tokDanilo, cep: '01311-200', raioKm: 10 });
check('busca responde 200', r.status === 200, `status=${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);
const d = r.data;
const codigosDe = (arr) => (arr || []).map((i) => i.codigo);
check('vaga resolvida: cidade/UF/rua/bairro da Paulista', d.vagaCidade === 'São Paulo' && d.vagaUf === 'SP' && d.vagaRua === 'Avenida Paulista' && d.vagaBairro === 'Bela Vista', JSON.stringify({ c: d.vagaCidade, uf: d.vagaUf, rua: d.vagaRua, b: d.vagaBairro }));
check('centro presente (mapa)', d.centro && Math.abs(d.centro.lat - GEO['01311200'].lat) < 1e-9 && Math.abs(d.centro.lng - GEO['01311200'].lng) < 1e-9);
check('dentro: 7001 (recepcionado, extraído do arquivo) e IMP-0001 (importado)',
  codigosDe(d.dentro).includes('7001') && codigosDe(d.dentro).includes('IMP-0001'), JSON.stringify(codigosDe(d.dentro)));
const item7001 = (d.dentro || []).find((i) => i.codigo === '7001');
check('7001 com distância entre 2 e 6 km e coordenadas de Pinheiros',
  item7001 && item7001.distanciaKm > 2 && item7001.distanciaKm < 6
  && Math.abs(item7001.lat - GEO['05422010'].lat) < 1e-9, JSON.stringify(item7001 || {}));
check('dentro ordenado por distância (mais perto primeiro)',
  (d.dentro || []).every((v, i, a) => i === 0 || a[i - 1].distanciaKm <= v.distanciaKm), JSON.stringify((d.dentro || []).map((i) => i.distanciaKm)));
check('dentro NÃO tem 7002 (Salvador) nem 7006 (Capão Redondo, ~14 km)',
  !codigosDe(d.dentro).includes('7002') && !codigosDe(d.dentro).includes('7006'), JSON.stringify(codigosDe(d.dentro)));
check('mesmaCidade: 7003 (sem CEP, São Paulo) e IMP-0003 (importado sem CEP, São Paulo)',
  codigosDe(d.mesmaCidade).includes('7003') && codigosDe(d.mesmaCidade).includes('IMP-0003'), JSON.stringify(codigosDe(d.mesmaCidade)));
check('mesmaCidade NÃO tem 7006 (CEP medido fora do raio não cai no fallback)',
  !codigosDe(d.mesmaCidade).includes('7006'), JSON.stringify(codigosDe(d.mesmaCidade)));
check('mesmoEstado: 7004 (sem CEP, Campinas/SP) — e não o 7003 (já na cidade)',
  codigosDe(d.mesmoEstado).includes('7004') && !codigosDe(d.mesmoEstado).includes('7003'), JSON.stringify(codigosDe(d.mesmoEstado)));
const semLoc = d.semLocalizacao || [];
check('semLocalizacao: 7005 (sem CEP, Salvador/BA) com motivo "sem CEP"',
  semLoc.some((i) => i.codigo === '7005' && i.motivo === 'sem CEP no currículo'), JSON.stringify(semLoc.map((i) => [i.codigo, i.motivo])));
check('semLocalizacao: IMP-0002 (CEP 99999-000) com motivo "CEP não localizado"',
  semLoc.some((i) => i.codigo === 'IMP-0002' && i.motivo === 'CEP não localizado'), JSON.stringify(semLoc.map((i) => [i.codigo, i.motivo])));
check('foraDoRaio = 2 (7002 e 7006) e total fecha em 9',
  d.foraDoRaio === 2 && d.totalCandidatos === 9, `fora=${d.foraDoRaio} total=${d.totalCandidatos}`);
check('item recepcionado traz myFolders (botões de pasta do resultado)',
  item7001 && Array.isArray(item7001.myFolders), JSON.stringify(item7001 || {}));

// write-back: a meta do 7001 ganhou os dados extraídos
{
  const meta = await curriculo.lerMetaCurriculo('7001');
  check('write-back: meta do 7001 agora tem dados.cep = 05422-010',
    meta && meta.dados && meta.dados.cep === '05422-010', JSON.stringify(meta && meta.dados));
}

// ---------- raio livre: 2.000 km alcança Salvador; 7 km funciona ----------
r = await painel('buscarPorCep', { token: tokDanilo, cep: '01311200', raioKm: 2000 });
const item7002 = (r.data.dentro || []).find((i) => i.codigo === '7002');
check('raio 2.000 km: 7002 (Salvador) entra com distância > 1.000 km',
  r.status === 200 && item7002 && item7002.distanciaKm > 1000, `status=${r.status} ${JSON.stringify(item7002 || {})}`);
r = await painel('buscarPorCep', { token: tokDanilo, cep: '01311-200', raioKm: 7 });
check('raio livre de 7 km (fora dos chips) funciona', r.status === 200 && codigosDe(r.data.dentro).includes('7001'), `status=${r.status}`);

// ---------- erros claros ----------
r = await painel('buscarPorCep', { token: tokDanilo, cep: '123', raioKm: 10 });
check('CEP da vaga malformado → 400', r.status === 400, `status=${r.status}`);
r = await painel('buscarPorCep', { token: tokDanilo, cep: '99999-000', raioKm: 10 });
check('CEP da vaga não localizado → 400', r.status === 400, `status=${r.status}`);
for (const raioRuim of [0, 2001, 'abc']) {
  r = await painel('buscarPorCep', { token: tokDanilo, cep: '01311-200', raioKm: raioRuim });
  check(`raio ${JSON.stringify(raioRuim)} → 400`, r.status === 400, `status=${r.status}`);
}
r = await painel('buscarPorCep', { cep: '01311-200', raioKm: 10 });
check('sem sessão → 401', r.status === 401, `status=${r.status}`);

// ---------- texto completo ----------
r = await painel('textoCurriculo', { token: tokDanilo, codigo: '7001' });
check('textoCurriculo do 7001 traz o texto do arquivo (com o CEP)',
  r.status === 200 && typeof r.data.texto === 'string' && r.data.texto.includes('05422-010'), `status=${r.status}`);
r = await painel('textoCurriculoImportado', { token: tokDanilo, id: idImp1 });
check('textoCurriculoImportado do IMP-0001 traz o texto do arquivo',
  r.status === 200 && typeof r.data.texto === 'string' && r.data.texto.includes('05422-010'), `status=${r.status}`);
r = await painel('textoCurriculo', { token: tokDanilo, codigo: '9999' });
check('textoCurriculo de quem não enviou → 404', r.status === 404, `status=${r.status}`);

// ---------- GET: ver (inline) × baixar (attachment) ----------
async function getPainel(query) {
  const resp = await fetch(`${base}/api/panel?${query}`);
  return { status: resp.status, headers: resp.headers, body: Buffer.from(await resp.arrayBuffer()) };
}
let g = await getPainel(`action=verCurriculoImportado&token=${encodeURIComponent(tokDanilo)}&id=${encodeURIComponent(idImp1)}`);
check('GET verCurriculoImportado → 200 inline + PDF',
  g.status === 200 && (g.headers.get('content-disposition') || '').startsWith('inline')
  && (g.headers.get('content-type') || '').includes('pdf') && g.body.length > 100,
  `status=${g.status} disp=${g.headers.get('content-disposition')} type=${g.headers.get('content-type')}`);
g = await getPainel(`action=downloadCurriculoImportado&token=${encodeURIComponent(tokDanilo)}&id=${encodeURIComponent(idImp1)}`);
check('GET downloadCurriculoImportado segue attachment',
  g.status === 200 && (g.headers.get('content-disposition') || '').startsWith('attachment'), `status=${g.status} disp=${g.headers.get('content-disposition')}`);
g = await getPainel(`action=verCurriculo&token=${encodeURIComponent(tokDanilo)}&codigo=7001`);
check('GET verCurriculo (recepcionado) → 200 inline',
  g.status === 200 && (g.headers.get('content-disposition') || '').startsWith('inline'), `status=${g.status} disp=${g.headers.get('content-disposition')}`);
g = await getPainel(`action=verCurriculoImportado&id=${encodeURIComponent(idImp1)}`);
check('GET ver sem token → 401', g.status === 401, `status=${g.status}`);

console.log(`\n${pass} PASS · ${fail} FAIL`);
server.close();
process.exit(fail ? 1 : 0);
