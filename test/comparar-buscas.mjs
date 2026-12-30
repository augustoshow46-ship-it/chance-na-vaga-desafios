// ETAPA 91 — COMPARATIVO DE BUSCAS antes × depois da nova navegação.
// Script de homologação (não é teste de regressão): semeia a MESMA
// base fictícia e roda a MESMA bateria de buscas (API real, servidor
// local), imprimindo uma linha RESULTADOS com o JSON dos resultados.
// Rodando no pacote 90.0 (backup) e no pacote novo, as linhas têm que
// ser IDÊNTICAS — a Etapa 91 só muda apresentação.
// Rode: node test/comparar-buscas.mjs
import http from 'node:http';
import { createRequire } from 'node:module';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = 'chave-local-comparar-91';

globalThis.__panelLocalKv = new Map();
const GEO = {
  '01311200': { ok: true, lat: -23.5632188, lng: -46.6542596, fonte: 'teste', cidade: 'São Paulo', uf: 'SP', rua: 'Avenida Paulista', bairro: 'Bela Vista' },
  '05422010': { ok: true, lat: -23.5671282, lng: -46.6864135, fonte: 'teste', cidade: 'São Paulo', uf: 'SP', rua: 'Rua dos Pinheiros', bairro: 'Pinheiros' },
  '05847000': { ok: true, lat: -23.6548155, lng: -46.7501168, fonte: 'teste', cidade: 'São Paulo', uf: 'SP', rua: 'Avenida Carlos Lacerda', bairro: 'Capão Redondo' },
  '20040020': { ok: true, lat: -22.9068000, lng: -43.1729000, fonte: 'teste', cidade: 'Rio de Janeiro', uf: 'RJ', rua: 'Avenida Rio Branco', bairro: 'Centro' },
  '99999000': { ok: false },
};
for (const [cep, v] of Object.entries(GEO)) {
  globalThis.__panelLocalKv.set(`panel:cepgeo3:${cep}`, { value: JSON.stringify(v), exp: null });
}

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const curriculo = require('../api/_curriculo.js');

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
    objs[pageObj] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${contObj} 0 R /Resources << /Font << /F1 3 0 R >> >>`;
    const c = i === 0 ? content : '';
    objs[contObj] = `<< /Length ${Buffer.byteLength(c, 'latin1')} >>\nstream\n${c}\nendstream`;
  }
  let out = '%PDF-1.4\n';
  const total = 3 + numPaginas * 2;
  for (let n = 1; n <= total; n++) out += `${n} 0 obj\n${objs[n]}\nendobj\n`;
  out += 'trailer << /Root 1 0 R >>\n%%EOF';
  return Buffer.from(out, 'latin1');
}

const USERS = [
  { id: 'augusto', label: 'Augusto (admin)', role: 'admin', senha: 'Teste!Augusto#2026', senha2: '24681357' },
  { id: 'aline', label: 'Aline', role: 'recruiter', master: true, senha: 'Teste!Aline#2026', senha2: '13572468' },
  { id: 'danilo', label: 'Danilo', role: 'recruiter', senha: 'Teste!Danilo#2026' },
];
const records = [
  { codigo: '7001', nome: 'Maria Clara Souza', celular: '11987654321', desafio: 'Desafio das Profissões', area: 'Administrativo', origem: 'whatsapp', data_hora: '21/12/2026 18:00:00', questoes_respondidas: '7', total_questoes: '7', acertos: '6', pontuacao: '900', vaga: 'Recepcionista', nivel: '', detalhe: 'detalhe', celularValidado: true },
  { codigo: '7002', nome: 'Paulo Vendedor Teste', celular: '11987650002', desafio: 'Desafio das Profissões', area: 'Vendas', origem: 'whatsapp', data_hora: '21/12/2026 18:02:00', questoes_respondidas: '7', total_questoes: '7', acertos: '5', pontuacao: '700', vaga: 'Vendedor', nivel: '', detalhe: 'detalhe' },
  { codigo: '7003', nome: 'Carla Capao Redondo', celular: '11987650003', desafio: 'Desafio das Profissões', area: 'Administrativo', origem: 'whatsapp', data_hora: '20/12/2026 18:04:00', questoes_respondidas: '7', total_questoes: '7', acertos: '5', pontuacao: '720', vaga: 'Recepcionista', nivel: '', detalhe: 'detalhe' },
  { codigo: '7004', nome: 'Juliana Sem Cep', celular: '11987650004', desafio: 'Desafio das Profissões', area: 'Administrativo', origem: 'whatsapp', data_hora: '21/12/2026 18:06:00', questoes_respondidas: '7', total_questoes: '7', acertos: '5', pontuacao: '710', vaga: 'Recepcionista', nivel: '', detalhe: 'detalhe' },
  { codigo: '7007', nome: 'Renata Antiga Teste', celular: '11987650007', desafio: 'Desafio das Profissões', area: 'Administrativo', origem: 'whatsapp', data_hora: '10/11/2026 10:00:00', questoes_respondidas: '7', total_questoes: '7', acertos: '5', pontuacao: '600', vaga: 'Recepcionista', nivel: '', detalhe: 'detalhe' },
  { codigo: '7008', nome: 'Sonia Sem Data Teste', celular: '11987650008', desafio: 'Desafio das Profissões', area: 'Administrativo', origem: 'whatsapp', data_hora: '', questoes_respondidas: '7', total_questoes: '7', acertos: '5', pontuacao: '610', vaga: 'Recepcionista', nivel: '', detalhe: 'detalhe' },
];
function cnpjTeste(base12) {
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return base12 + String(dig(base12)) + String(dig(base12 + dig(base12)));
}

const server = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    try { req.body = raw ? JSON.parse(raw) : {}; } catch { req.body = {}; }
    if (req.url.startsWith('/api/panel')) return panel(req, res);
    res.statusCode = 404; return res.end('nf');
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
const cods = (arr) => (arr || []).map((i) => i.codigo);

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
const tokAugusto = await login('augusto');
const tokAugustoTravado = await login('augusto');
const tokAline = await login('aline');
const tokDanilo = await login('danilo');
const idents = {
  augusto: ['Augusto Teste', 'Diretor', 'Empresa Central', '778889990001', '24681357'],
  aline: ['Aline Teste', 'Diretora de RH', 'Empresa Aline', '112223330001', '13572468'],
  danilo: ['Danilo Teste', 'Recrutador', 'Empresa Danilo', '445556660001', ''],
};
for (const [id, tok] of [['augusto', tokAugusto], ['aline', tokAline], ['danilo', tokDanilo]]) {
  const [nome, cargo, fantasia, base12, senha2] = idents[id];
  const r = await painel('saveIdentification', { token: tok, nome, cargo, nomeFantasia: fantasia, cnpj: cnpjTeste(base12), centroCusto: 'Matriz', senha2, emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });
  if (r.status !== 200) throw new Error(`ident ${id}: ${r.status} ${JSON.stringify(r.data)}`);
}
const TRIAGEM = { status: 'verde', rotulo: '🟢 Em ordem', faltantes: [], sensiveis: [], campos: null };
async function guardaCv(codigo, linhas, dados, vagaTexto, enviadoEm) {
  await curriculo.salvarCurriculo(codigo, pdfFake(linhas), {
    nomeArquivo: `cv-${codigo}.pdf`, tipo: 'pdf', tamanhoBytes: 100, paginas: 1,
    enviadoEm, enviadoPor: 'participante', caminho: 'vaga',
    vagaTexto, areaInteresse: '', triagem: TRIAGEM, dados: { nome: '', celular: '', email: '', ...dados },
  });
}
await guardaCv('7001', ['Maria Clara Souza', 'Experiência como recepcionista de clínica por quatro anos.'], { cep: '05422-010', cidade: 'São Paulo', uf: 'SP' }, 'Recepcionista', '2026-12-21T21:00:00.000Z');
await guardaCv('7002', ['Paulo Vendedor Teste', 'Experiência com vendas e atendimento ao público.'], { cep: '05422-010', cidade: 'São Paulo', uf: 'SP' }, 'Vendedor', '2026-12-21T21:02:00.000Z');
await guardaCv('7003', ['Carla Capao Redondo', 'Experiência como recepcionista em escritório.'], { cep: '05847-000', cidade: 'São Paulo', uf: 'SP' }, 'Recepcionista', '2026-12-20T21:04:00.000Z');
await guardaCv('7004', ['Juliana Sem Cep', 'Experiência com recepção e rotinas administrativas.'], { cep: '', cidade: 'São Paulo', uf: 'SP' }, 'Recepcionista', '2026-12-21T21:06:00.000Z');
await guardaCv('7007', ['Renata Antiga Teste', 'Experiência como recepcionista em consultório.'], { cep: '05422-010', cidade: 'São Paulo', uf: 'SP' }, 'Recepcionista', '2026-11-10T13:00:00.000Z');

// A trava do Arquivo (Etapa 90) nasce LIGADA: para semear a base,
// libera a flag no KV local; depois da importação, trava de novo —
// a bateria roda com o Arquivo em manutenção, como em produção.
globalThis.__panelLocalKv.set('panel:acd:travado', { value: '0', exp: null });
{ // Aline desbloqueia a diretoria e importa 2 currículos
  const u = await painel('unlockDiretoria', { token: tokAline, senha2: '13572468' });
  if (u.status !== 200) throw new Error(`unlock aline: ${u.status} ${JSON.stringify(u.data)}`);
  const r = await painel('importCurriculos', {
    token: tokAline,
    arquivos: [
      { nomeArquivo: 'cv-ana-imp.pdf', arquivoBase64: b64(pdfFake(['Ana Importada Teste', 'E-mail: ana@teste.com', 'WhatsApp: (11) 97654-0001', 'Nascimento: 10/05/1993', 'CEP: 01311-200', 'São Paulo - SP', 'Área pretendida: Administrativo', 'Experiência como recepcionista de clínica.'])) },
      { nomeArquivo: 'cv-bruno-imp.pdf', arquivoBase64: b64(pdfFake(['Bruno Motorista Teste', 'E-mail: bruno@teste.com', 'WhatsApp: (11) 97654-0002', 'Nascimento: 10/05/1990', 'CEP: 05422-010', 'São Paulo - SP', 'Atuação como motorista entregador em rotas urbanas.'])) },
    ],
  });
  if (r.status !== 200) throw new Error(`import: ${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);
}
globalThis.__panelLocalKv.set('panel:acd:travado', { value: '1', exp: null });
{ // Augusto desbloqueia a própria sessão principal
  const u = await painel('unlockDiretoria', { token: tokAugusto, senha2: '24681357' });
  if (u.status !== 200) throw new Error(`unlock augusto: ${u.status} ${JSON.stringify(u.data)}`);
}

// ---------- bateria de buscas ----------
const R = {};
async function av(nome, tok, filtros) {
  const r = await painel('pesquisaAvancada', { token: tok, pagina: 1, porPagina: 50, ...filtros });
  R[nome] = {
    status: r.status,
    codigos: cods(r.data.itens),
    total: r.data.totalFiltrado ?? null,
    arquivoBloqueado: r.data.arquivoBloqueado ?? null,
    erro: r.data.error || null,
  };
}
await av('av_danilo_cargo', tokDanilo, { cargo: 'recepcionista' });
await av('av_danilo_cargo_cep', tokDanilo, { cargo: 'recepcionista', cep: '01311-200', raioKm: 10 });
await av('av_danilo_area', tokDanilo, { area: 'vendas' });
await av('av_danilo_nome', tokDanilo, { nome: 'maria' });
await av('av_danilo_periodo', tokDanilo, { de: '2026-12-01', ate: '2026-12-31' });
await av('av_danilo_codigo', tokDanilo, { codigo: '7001' });
await av('av_danilo_vazia', tokDanilo, {});
await av('av_danilo_cep_ruim', tokDanilo, { cep: '99999-000' });
await av('av_danilo_uf_status', tokDanilo, { uf: 'SP', status: 'verde' });
await av('av_augusto_travado_cargo', tokAugustoTravado, { cargo: 'recepcionista' });
await av('av_augusto_liberado_cargo', tokAugusto, { cargo: 'recepcionista' });
await av('av_aline_cargo', tokAline, { cargo: 'recepcionista' });
{
  const r = await painel('buscarCepCargo', { token: tokDanilo, cep: '01311-200', raioKm: 10, cargo: 'recepcionista' });
  R.busca_cep_cargo = { status: r.status, codigos: cods(r.data.dentro), erro: r.data.error || null };
}
{
  const r = await painel('listParticipants', { token: tokDanilo });
  R.lista_participantes = { status: r.status, completos: cods(r.data.completos), outros: cods(r.data.outros), so: cods(r.data.soParticiparam) };
}
{
  const r = await painel('listCurriculosImportados', { token: tokAugusto, pagina: 1, porPagina: 50 });
  R.lista_importados_augusto = { status: r.status, codigos: cods(r.data.itens), erro: r.data.error || null };
}
{
  const r = await painel('listCurriculosImportados', { token: tokDanilo, pagina: 1, porPagina: 50 });
  R.lista_importados_danilo = { status: r.status, codigos: cods(r.data.itens), erro: r.data.error || null };
}
console.log('RESULTADOS ' + JSON.stringify(R));
server.close();
process.exit(0);
