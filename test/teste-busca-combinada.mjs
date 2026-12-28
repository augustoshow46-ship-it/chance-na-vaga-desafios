// Teste LOCAL da ETAPA 68 — BUSCA COMBINADA: CEP DA VAGA +
// DISTÂNCIA + CARGO OU PROFISSÃO numa busca só (ordem do Augusto em
// 27 dez 2026, ~10:37 — Missão 1: "Pesquise pelo CEP e cargo ou
// profissão. Põe junto.").
// O que prova:
// - a ação NOVA buscarCepCargo junta as réguas do buscarPorCep
//   (item 16) e do buscarPorCargo (Etapa 53-B) SEM tocar nelas
//   (sanidade das duas no fim), cobrindo as DUAS coleções
//   (recepcionados + importados);
// - cargo obrigatório (≥3 letras); CEP opcional (sem CEP = só pelo
//   cargo, por nome, sem distância); distância opcional (vazia =
//   qualquer distância, semLimite); CEP inválido/não localizado e
//   raio fora de 1..2.000 → 400 com mensagem clara; sem sessão → 401;
// - grupos iguais aos da busca por CEP (dentro do raio → mesma
//   cidade → mesmo estado → sem localização), restritos a quem casa
//   no cargo; medido fora do raio conta em foraDoRaio;
// - a SEPARAÇÃO POR EMPRESA vale: o participante do link exclusivo
//   some para quem não é autorizado e aparece para quem é;
// - buscar NÃO registra consulta (só abrir a ficha registra);
// - tela: o cartão "📍🔎 Perto da vaga" mora na aba INÍCIO (na
//   ordem da Etapa 76: depois da fila, antes do Convite em Lote,
//   RECOLHIDO em colchete — manchete de fora, campos dentro), com
//   cargo/CEP/distância/botão grandes; a Consulta ganha o Passo 2 (cargo) no
//   cartão de proximidade e o despacho combinado no Buscar perto;
//   microfones nos campos novos; no navegador (390px), o cartão
//   aparece, os chips preenchem a distância e a busca simulada
//   desenha os resultados com os cartões de sempre.
// DETERMINISMO: coordenadas do cache do KV local (padrão do
// teste-busca-cep) — nenhuma chamada externa.
// TUDO fictício. Rode: node test/teste-busca-combinada.mjs
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = 'test' + '-key';

globalThis.__panelLocalKv = new Map();
const GEO = {
  '01311200': { ok: true, lat: -23.5632188, lng: -46.6542596, fonte: 'teste', cidade: 'São Paulo', uf: 'SP', rua: 'Avenida Paulista', bairro: 'Bela Vista' },
  '05422010': { ok: true, lat: -23.5671282, lng: -46.6864135, fonte: 'teste', cidade: 'São Paulo', uf: 'SP', rua: 'Rua dos Pinheiros', bairro: 'Pinheiros' },
  '05847000': { ok: true, lat: -23.6548155, lng: -46.7501168, fonte: 'teste', cidade: 'São Paulo', uf: 'SP', rua: 'Avenida Carlos Lacerda', bairro: 'Capão Redondo' },
  '99999000': { ok: false },
};
for (const [cep, v] of Object.entries(GEO)) {
  globalThis.__panelLocalKv.set(`panel:cepgeo3:${cep}`, { value: JSON.stringify(v), exp: null });
}

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');
const curriculo = require('../api/_curriculo.js');

// ---------- fixture: PDF mínimo (padrão dos demais testes) ----------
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

// ---------- usuários e participantes fictícios ----------
const USERS = [
  { id: 'augusto', label: 'Augusto (admin)', role: 'admin', senha: 'Teste!Augusto#2026', senha2: '24681357' },
  { id: 'aline', label: 'Aline', role: 'recruiter', master: true, senha: 'Teste!Aline#2026', senha2: '13572468' },
  { id: 'danilo', label: 'Danilo', role: 'recruiter', senha: 'Teste!Danilo#2026' },
];
// 7005 é da vaga com link exclusivo (autorizada: só a Aline) — o
// Danilo NÃO pode achá-lo em busca nenhuma, nem na combinada.
const records = [
  { codigo: '7001', nome: 'Maria Clara Souza', celular: '11987654321', desafio: 'Desafio das Profissões', area: 'Administrativo', origem: 'whatsapp', data_hora: '21/12/2026 18:00:00', questoes_respondidas: '7', total_questoes: '7', acertos: '6', pontuacao: '900', vaga: 'Recepcionista', nivel: '', detalhe: 'detalhe' },
  { codigo: '7002', nome: 'Paulo Vendedor Teste', celular: '11987650002', desafio: 'Desafio das Profissões', area: 'Vendas', origem: 'whatsapp', data_hora: '21/12/2026 18:02:00', questoes_respondidas: '7', total_questoes: '7', acertos: '5', pontuacao: '700', vaga: 'Vendedor', nivel: '', detalhe: 'detalhe' },
  { codigo: '7003', nome: 'Carla Capao Redondo', celular: '11987650003', desafio: 'Desafio das Profissões', area: 'Administrativo', origem: 'whatsapp', data_hora: '21/12/2026 18:04:00', questoes_respondidas: '7', total_questoes: '7', acertos: '5', pontuacao: '720', vaga: 'Recepcionista', nivel: '', detalhe: 'detalhe' },
  { codigo: '7004', nome: 'Juliana Sem Cep', celular: '11987650004', desafio: 'Desafio das Profissões', area: 'Administrativo', origem: 'whatsapp', data_hora: '21/12/2026 18:06:00', questoes_respondidas: '7', total_questoes: '7', acertos: '5', pontuacao: '710', vaga: 'Recepcionista', nivel: '', detalhe: 'detalhe' },
  { codigo: '7005', nome: 'Roberto Secreto', celular: '11987650005', desafio: 'Desafio das Profissões', area: 'Administrativo', origem: 'ferramenta', data_hora: '21/12/2026 18:08:00', questoes_respondidas: '7', total_questoes: '7', acertos: '7', pontuacao: '1000', vaga: 'Recepcionista', nivel: '', detalhe: 'detalhe', vagaLinkId: 'link-empresa-a' },
  { codigo: '7006', nome: 'Andre Cobranca Teste', celular: '11987650006', desafio: 'Desafio das Profissões', area: 'Cobrança', origem: 'whatsapp', data_hora: '21/12/2026 18:10:00', questoes_respondidas: '7', total_questoes: '7', acertos: '6', pontuacao: '800', vaga: 'Agente de cobrança', nivel: '', detalhe: 'detalhe' },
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

// ---------- seed, logins, identificações e o link exclusivo ----------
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
  if (r.status !== 200) throw new Error(`login ${id}: ${r.status} ${JSON.stringify(r.data)}`);
  return r.data.token;
}
const tokAugusto = await login('augusto');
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
{
  const r = await painel('vagaLinkSalvar', { token: tokAugusto, id: 'link-empresa-a', vagaTexto: 'Recepcionista', empresaNome: 'Empresa A', modalidade: 'A', recrutadores: ['aline'] });
  check('link exclusivo da Empresa A criado (só a Aline autorizada)', r.status === 200, `status=${r.status}`);
}

// ---------- recepcionados com currículo guardado (metas com dados) ----------
const TRIAGEM = { status: 'verde', rotulo: '🟢 Em ordem', faltantes: [], sensiveis: [], campos: null };
const dadosBase = { nome: '', celular: '', email: '' };
async function guardaCv(codigo, linhas, dados, vagaTexto) {
  await curriculo.salvarCurriculo(codigo, pdfFake(linhas), {
    nomeArquivo: `cv-${codigo}.pdf`, tipo: 'pdf', tamanhoBytes: 100, paginas: 1,
    enviadoEm: '2026-12-21T18:00:00.000Z', enviadoPor: 'participante', caminho: 'vaga',
    vagaTexto, areaInteresse: '', triagem: TRIAGEM, dados: { ...dadosBase, ...dados },
  });
}
await guardaCv('7001', ['Maria Clara Souza', 'Experiência como recepcionista de clínica por quatro anos.'], { cep: '05422-010', cidade: 'São Paulo', uf: 'SP' }, 'Recepcionista');
await guardaCv('7002', ['Paulo Vendedor Teste', 'Experiência com vendas e atendimento ao público.'], { cep: '05422-010', cidade: 'São Paulo', uf: 'SP' }, 'Vendedor');
await guardaCv('7003', ['Carla Capao Redondo', 'Experiência como recepcionista em escritório.'], { cep: '05847-000', cidade: 'São Paulo', uf: 'SP' }, 'Recepcionista');
await guardaCv('7004', ['Juliana Sem Cep', 'Experiência com recepção e rotinas administrativas.'], { cep: '', cidade: 'São Paulo', uf: 'SP' }, 'Recepcionista');
await guardaCv('7005', ['Roberto Secreto', 'Experiência como recepcionista de hotel.'], { cep: '05422-010', cidade: 'São Paulo', uf: 'SP' }, 'Recepcionista');
await guardaCv('7006', ['Andre Cobranca Teste', 'Experiência em cobrança e negociação de dívidas.'], { cep: '05422-010', cidade: 'São Paulo', uf: 'SP' }, 'Agente de cobrança');

// ---------- importados pela Aline (diretoria) ----------
let r = await painel('importCurriculos', {
  token: tokAline,
  arquivos: [
    { nomeArquivo: 'cv-ana-imp.pdf', arquivoBase64: b64(pdfFake(['Ana Importada Teste', 'E-mail: ana@teste.com', 'WhatsApp: (11) 97654-0001', 'Nascimento: 10/05/1993', 'CEP: 01311-200', 'São Paulo - SP', 'Experiência como recepcionista de clínica.'])) },
    { nomeArquivo: 'cv-bruno-imp.pdf', arquivoBase64: b64(pdfFake(['Bruno Motorista Teste', 'E-mail: bruno@teste.com', 'WhatsApp: (11) 97654-0002', 'Nascimento: 10/05/1990', 'CEP: 05422-010', 'São Paulo - SP', 'Atuação como motorista entregador em rotas urbanas.'])) },
    { nomeArquivo: 'cv-clara-imp.pdf', arquivoBase64: b64(pdfFake(['Clara Sem Cep Teste', 'E-mail: clara@teste.com', 'WhatsApp: (11) 97654-0003', 'Nascimento: 10/05/1995', 'São Paulo - SP', 'Experiência como recepcionista em recepção de empresa.'])) },
  ],
});
check('importação dos 3 → IMP-0001..0003', r.status === 200
  && (r.data.resultados || []).map((x) => x.codigo).join(',') === 'IMP-0001,IMP-0002,IMP-0003',
  `status=${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);

const cods = (arr) => (arr || []).map((i) => i.codigo);

// ---------- portões e erros claros ----------
r = await painel('buscarCepCargo', { cep: '01311-200', raioKm: 20, cargo: 'recepcionista' });
check('sem sessão → 401', r.status === 401, `status=${r.status}`);
r = await painel('buscarCepCargo', { token: tokDanilo, cep: '01311-200', raioKm: 20, cargo: 'ab' });
check('cargo curto demais → 400', r.status === 400 && /3 letras/.test(r.data.error || ''), `status=${r.status} ${JSON.stringify(r.data)}`);
r = await painel('buscarCepCargo', { token: tokDanilo, cep: '01311-200', raioKm: 20, cargo: '' });
check('cargo vazio → 400', r.status === 400, `status=${r.status}`);
r = await painel('buscarCepCargo', { token: tokDanilo, cep: '123', raioKm: 20, cargo: 'recepcionista' });
check('CEP da vaga malformado → 400 com a saída (apagar o CEP)', r.status === 400 && /apague o CEP/.test(r.data.error || ''), `status=${r.status} ${JSON.stringify(r.data)}`);
r = await painel('buscarCepCargo', { token: tokDanilo, cep: '99999-000', raioKm: 20, cargo: 'recepcionista' });
check('CEP da vaga não localizado → 400', r.status === 400, `status=${r.status}`);
for (const raioRuim of [0, 2001, 'abc']) {
  r = await painel('buscarCepCargo', { token: tokDanilo, cep: '01311-200', raioKm: raioRuim, cargo: 'recepcionista' });
  check(`raio ${JSON.stringify(raioRuim)} → 400`, r.status === 400, `status=${r.status}`);
}

// ---------- a busca principal: Paulista + 20 km + recepcionista ----------
r = await painel('buscarCepCargo', { token: tokDanilo, cep: '01311-200', raioKm: 20, cargo: 'recepcionista' });
check('busca principal responde 200 combinada', r.status === 200 && r.data.combinada === true && r.data.semCep === false && r.data.semLimite === false, `status=${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);
const d = r.data;
check('dentro (20 km): 7001, 7003 e IMP-0001 — e SÓ eles', cods(d.dentro).sort().join(',') === '7001,7003,IMP-0001', JSON.stringify(cods(d.dentro)));
check('dentro ordenado por distância (IMP-0001, na Paulista, primeiro)', cods(d.dentro)[0] === 'IMP-0001'
  && (d.dentro || []).every((v, i, a) => i === 0 || a[i - 1].distanciaKm <= v.distanciaKm), JSON.stringify((d.dentro || []).map((i) => [i.codigo, i.distanciaKm])));
const item7001 = (d.dentro || []).find((i) => i.codigo === '7001');
check('7001 com distância de Pinheiros (2–6 km) e coordenadas', item7001 && item7001.distanciaKm > 2 && item7001.distanciaKm < 6 && Math.abs(item7001.lat - GEO['05422010'].lat) < 1e-9, JSON.stringify(item7001 || {}));
check('mesmaCidade: 7004 e IMP-0003 (sem CEP, São Paulo, com o cargo)', cods(d.mesmaCidade).sort().join(',') === '7004,IMP-0003', JSON.stringify(cods(d.mesmaCidade)));
check('foraDoRaio = 0 e totalCargo = 5 (7001, 7003, 7004, IMP-0001, IMP-0003)', d.foraDoRaio === 0 && d.totalCargo === 5, `fora=${d.foraDoRaio} total=${d.totalCargo}`);
check('NÃO vazou o 7002 (outro cargo), o IMP-0002 (motorista) nem o 7005 (invisível p/ o Danilo)',
  ![...cods(d.dentro), ...cods(d.mesmaCidade), ...cods(d.mesmoEstado), ...cods(d.semLocalizacao)].some((c) => ['7002', 'IMP-0002', '7005'].includes(c)),
  JSON.stringify({ d: cods(d.dentro), mc: cods(d.mesmaCidade), me: cods(d.mesmoEstado), sl: cods(d.semLocalizacao) }));
check('centro e região da vaga vêm na resposta (mapa)', d.centro && Math.abs(d.centro.lat - GEO['01311200'].lat) < 1e-9 && d.vagaCidade === 'São Paulo' && d.vagaUf === 'SP', JSON.stringify(d.centro || {}));

// ---------- raio menor: 7003 (Capão, ~14 km) fica de fora ----------
r = await painel('buscarCepCargo', { token: tokDanilo, cep: '01311-200', raioKm: 10, cargo: 'recepcionista' });
check('raio 10: dentro = 7001 + IMP-0001; foraDoRaio = 1 (7003)', cods(r.data.dentro).sort().join(',') === '7001,IMP-0001' && r.data.foraDoRaio === 1 && r.data.totalCargo === 5, `dentro=${JSON.stringify(cods(r.data.dentro))} fora=${r.data.foraDoRaio}`);

// ---------- distância vazia = qualquer distância ----------
r = await painel('buscarCepCargo', { token: tokDanilo, cep: '01311-200', raioKm: '', cargo: 'recepcionista' });
const item7003 = (r.data.dentro || []).find((i) => i.codigo === '7003');
check('semLimite: 7003 entra com a distância medida (>10 km), semLimite=true e raioKm=null', r.status === 200 && r.data.semLimite === true && r.data.raioKm === null && item7003 && item7003.distanciaKm > 10, `status=${r.status} ${JSON.stringify(item7003 || {})}`);

// ---------- sem CEP: só pelo cargo, por nome ----------
r = await painel('buscarCepCargo', { token: tokDanilo, cargo: 'recepcionista' });
check('sem CEP: semCep=true, centro=null, dentro com os 5 do cargo (sem o 7005)', r.status === 200 && r.data.semCep === true && r.data.centro === null
  && cods(r.data.dentro).sort().join(',') === '7001,7003,7004,IMP-0001,IMP-0003' && r.data.totalCargo === 5,
  `status=${r.status} dentro=${JSON.stringify(cods(r.data.dentro))}`);

// ---------- separação por empresa: a Aline vê o 7005 ----------
r = await painel('buscarCepCargo', { token: tokAline, cep: '01311-200', raioKm: 20, cargo: 'recepcionista' });
check('a Aline (autorizada no link) acha o 7005 dentro do raio', r.status === 200 && cods(r.data.dentro).includes('7005'), `dentro=${JSON.stringify(cods(r.data.dentro))}`);

// ---------- outros cargos: multi-palavra sem acento + só importado ----------
r = await painel('buscarCepCargo', { token: tokDanilo, cep: '01311-200', raioKm: 20, cargo: 'agente de cobranca' });
check('"agente de cobranca" (sem acento) → 7006 dentro', r.status === 200 && cods(r.data.dentro).join(',') === '7006', `dentro=${JSON.stringify(cods(r.data.dentro))}`);
r = await painel('buscarCepCargo', { token: tokDanilo, cep: '01311-200', raioKm: 20, cargo: 'motorista' });
check('"motorista" → só o IMP-0002 (importado), dentro', r.status === 200 && cods(r.data.dentro).join(',') === 'IMP-0002' && r.data.totalCargo === 1, `dentro=${JSON.stringify(cods(r.data.dentro))} total=${r.data.totalCargo}`);
r = await painel('buscarCepCargo', { token: tokDanilo, cep: '01311-200', raioKm: 20, cargo: 'astronauta' });
check('cargo inexistente → 200 com tudo vazio (totalCargo 0)', r.status === 200 && r.data.totalCargo === 0 && !r.data.dentro.length && !r.data.mesmaCidade.length, `status=${r.status} total=${r.data.totalCargo}`);

// ---------- buscar NÃO registra; abrir a ficha registra ----------
r = await painel('lookupParticipant', { token: tokDanilo, codigo: '7001' });
check('depois de todas as buscas + UMA abertura, o "quem viu" do 7001 tem 1 abertura do Danilo',
  r.status === 200 && (r.data.cross?.consultations || []).filter((c) => c.meu).length === 1,
  `status=${r.status} consultations=${JSON.stringify(r.data.cross?.consultations)}`);

// ---------- sanidade: as buscas de sempre seguem vivas ----------
r = await painel('buscarPorCargo', { token: tokDanilo, cargo: 'recepcionista' });
check('buscarPorCargo de sempre: importados IMP-0001/IMP-0003 pelo texto', r.status === 200 && (r.data.importados || []).map((i) => i.codigo).sort().join(',') === 'IMP-0001,IMP-0003', `status=${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);
r = await painel('buscarPorCep', { token: tokDanilo, cep: '01311-200', raioKm: 10 });
check('buscarPorCep de sempre: dentro tem 7001 E 7002 (sem filtro de cargo)', r.status === 200 && cods(r.data.dentro).includes('7001') && cods(r.data.dentro).includes('7002'), `status=${r.status} dentro=${JSON.stringify(cods(r.data.dentro))}`);

// ---------- tela: estrutura (texto) ----------
{
  const html = readFileSync(new URL('../painel/index.html', import.meta.url), 'utf8');
  const apiJs = readFileSync(new URL('../api/panel.js', import.meta.url), 'utf8');
  check('servidor: a ação buscarCepCargo existe (e as de sempre também)', apiJs.includes("case 'buscarCepCargo'") && apiJs.includes("case 'buscarPorCep'") && apiJs.includes("case 'buscarPorCargo'"));
  const iBuscaBox = html.indexOf('id="inicio-busca-box"');
  const iPerto = html.indexOf('id="inicio-perto-box"');
  const iContadores = html.indexOf('id="inicio-contadores"');
  const iGrafico = html.indexOf('id="inicio-grafico-box"');
  const iFila = html.indexOf('id="inicio-fila-box"');
  const iLoteBox = html.indexOf('id="inicio-lote-box"');
  check('tela: cartão Perto da vaga na aba Início, na ordem definitiva da Etapa 77 (contadores, gráfico, BUSCA, fila, PERTO, lote)',
    iContadores > -1 && iContadores < iGrafico && iGrafico < iBuscaBox && iBuscaBox < iFila && iFila < iPerto && iPerto < iLoteBox,
    `busca=${iBuscaBox} cont=${iContadores} graf=${iGrafico} fila=${iFila} perto=${iPerto} lote=${iLoteBox}`);
  check('tela: campos grandes do cartão (cargo, CEP, distância, botão, resultado) — uma vez cada',
    ['perto-cargo', 'perto-cep', 'perto-raio', 'btn-perto-buscar', 'perto-resultado', 'perto-erro'].every((id) => (html.match(new RegExp(`id="${id}"`, 'g')) || []).length === 1));
  check('tela: chips de distância 5/10/20/30/50 + "Qualquer distância"', ['5', '10', '20', '30', '50'].every((v) => html.includes(`data-raio="${v}"`)) && html.includes('Qualquer distância'));
  const iConsulta = html.indexOf('id="aba-consulta"');
  const iCepCargo = html.indexOf('id="cep-cargo"');
  const iCurriculos = html.indexOf('id="aba-curriculos"');
  check('tela: cep-cargo (Passo 2) dentro da aba Consulta, uma vez só', iConsulta > -1 && iCepCargo > iConsulta && iCepCargo < iCurriculos && (html.match(/id="cep-cargo"/g) || []).length === 1);
  check('tela: Passo 2 (cargo) antes do Passo 3 (raio) no cartão de proximidade', html.includes('Passo 2 (opcional) — Cargo ou profissão') && html.includes('Passo 3 — Escolha o raio') && html.indexOf('Passo 2 (opcional)') < html.indexOf('Passo 3 — Escolha o raio'));
  check('tela: a combinada está ligada nos dois lugares (despacho do Buscar perto + buscarPertoVaga)', (html.match(/api\('buscarCepCargo'/g) || []).length === 2 && html.includes('renderBuscaCepCargo'));
  check('tela: microfones nos campos novos (padrão da Etapa 61)', html.includes("criarMic(document.getElementById('perto-cargo'), 'texto')") && html.includes("criarMic(document.getElementById('perto-cep'), 'digitos')") && html.includes("criarMic(document.getElementById('cep-cargo'), 'texto')"));
}

// ---------- tela: comportamento (navegador) ----------
{
  const respCombinada = {
    ok: true, combinada: true, cargo: 'recepcionista', cepVaga: '01311-200', raioKm: 20, semLimite: false, semCep: false,
    centro: { lat: -23.5632188, lng: -46.6542596 }, vagaCidade: 'São Paulo', vagaUf: 'SP', vagaRua: 'Avenida Paulista', vagaBairro: 'Bela Vista',
    dentro: [{ origem: 'recepcionado', codigo: '7001', nome: 'Maria Clara Souza', celular: '11987654321', cep: '05422-010', cidade: 'São Paulo', uf: 'SP', status: 'verde', rotulo: '🟢 Em ordem', faltantes: [], sensiveis: [], caminho: 'vaga', vagaTexto: 'Recepcionista', areaInteresse: '', nomeArquivo: 'cv.pdf', tipo: 'pdf', enviadoEm: '2026-12-21T18:00:00.000Z', myFolders: [], lat: -23.5671282, lng: -46.6864135, distanciaKm: 3.3 }],
    mesmaCidade: [], mesmoEstado: [], semLocalizacao: [], foraDoRaio: 0, totalCargo: 1, totalCandidatos: 1,
  };
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 780 });
  await page.evaluateOnNewDocument((resp) => {
    window.fetch = async (url, opts) => {
      let body = {};
      try { body = JSON.parse((opts && opts.body) || '{}'); } catch (e) {}
      const a = body.action || '';
      const R = (obj) => ({ ok: true, status: 200, json: async () => obj, text: async () => JSON.stringify(obj) });
      if (a === 'login') return R({ ok: true, token: 'tok-teste', ident: { nome: 'Augusto Teste', nomeFantasia: 'Empresa Teste', cnpj: '' }, label: 'Admin', role: 'admin' });
      if (a === 'me') return R({ ok: true, ident: { nome: 'Augusto Teste', nomeFantasia: 'Empresa Teste', cnpj: '' }, label: 'Admin', role: 'admin', temSenhaDiretoria: false, diretoriaDesbloqueada: false, canImportCurriculos: false });
      if (a === 'resumoInicio') return R({ ok: true, contadores: { novos: 0, emAnalise: 0, entrevistas: 0, pendencias: 0 }, fila: [], filaTotal: 0 });
      if (a === 'listParticipants') return R({ ok: true, completos: [], outros: [], soParticiparam: [], soParticiparamTotal: 0 });
      if (a === 'buscarCepCargo') { window.__ultimaCombinada = body; return R(resp); }
      return R({ ok: true });
    };
  }, respCombinada);
  await page.goto('file://' + new URL('../painel/index.html', import.meta.url).pathname, { waitUntil: 'load' });
  await new Promise((res) => setTimeout(res, 500));
  await page.type('#usuario', 'augusto');
  await page.type('#senha', '000000');
  await page.click('#btn-entrar');
  await new Promise((res) => setTimeout(res, 900));
  const v = await page.evaluate(() => {
    const out = {};
    const box = document.getElementById('inicio-perto-box');
    out.cartaoVisivel = Boolean(box) && box.offsetParent !== null;
    // ETAPA 76: o título do cartão é a MANCHETE do colchete (o h2
    // saiu); o colchete nasce recolhido e os campos, escondidos.
    const col = box ? box.querySelector('[data-colchete74="inicio-perto"]') : null;
    out.titulo = col ? col.querySelector('.x-colchete-btn').textContent : '';
    out.recolhido = !!col && !col.classList.contains('aberto');
    out.campoEscondido = document.getElementById('perto-cargo').offsetParent === null;
    out.semRolagem = document.documentElement.scrollWidth <= 392;
    return out;
  });
  check('navegador 390px: cartão Perto da vaga no Início, recolhido na manchete (Etapa 76), sem rolagem horizontal',
    v.cartaoVisivel && v.titulo.includes('Perto da vaga') && v.recolhido && v.campoEscondido && v.semRolagem, JSON.stringify(v));
  // ETAPA 76: abrir o colchete para usar os campos de sempre
  await page.click('[data-colchete74="inicio-perto"] .x-colchete-btn');
  await new Promise((res) => setTimeout(res, 300));
  // chips preenchem a distância; "Qualquer distância" limpa
  await page.evaluate(() => { document.querySelector('#perto-raios button[data-raio="20"]').click(); });
  const raioChip = await page.evaluate(() => document.getElementById('perto-raio').value);
  await page.evaluate(() => { document.querySelector('#perto-raios button[data-raio=""]').click(); });
  const raioLimpo = await page.evaluate(() => document.getElementById('perto-raio').value);
  check('navegador: chip de 20 km preenche a distância; chip "Qualquer distância" limpa', raioChip === '20' && raioLimpo === '', `chip=${raioChip} limpo=${raioLimpo}`);
  // a busca pelo cartão do Início chama a ação certa e desenha o resultado
  await page.type('#perto-cargo', 'recepcionista');
  await page.type('#perto-cep', '01311-200');
  await page.evaluate(() => { document.querySelector('#perto-raios button[data-raio="20"]').click(); });
  await page.click('#btn-perto-buscar');
  await new Promise((res) => setTimeout(res, 700));
  const busca = await page.evaluate(() => ({
    corpo: window.__ultimaCombinada || null,
    resultado: document.getElementById('perto-resultado').innerHTML,
  }));
  check('navegador: buscar pelo Início manda cep+raio+cargo juntos para buscarCepCargo',
    busca.corpo && busca.corpo.cep === '01311-200' && String(busca.corpo.raioKm) === '20' && busca.corpo.cargo === 'recepcionista', JSON.stringify(busca.corpo));
  check('navegador: o resultado desenha o cartão da candidata com a distância', busca.resultado.includes('Maria Clara Souza') && busca.resultado.includes('3,3 km'), busca.resultado.slice(0, 200));
  // cargo curto: erro claro, sem chamar a API
  await page.evaluate(() => { window.__ultimaCombinada = null; document.getElementById('perto-cargo').value = 'ab'; });
  await page.click('#btn-perto-buscar');
  await new Promise((res) => setTimeout(res, 300));
  const curto = await page.evaluate(() => ({ corpo: window.__ultimaCombinada, erro: document.getElementById('perto-erro').textContent }));
  check('navegador: cargo curto mostra o erro e NÃO chama a busca', curto.corpo === null && /pelo menos 3 letras/.test(curto.erro), JSON.stringify(curto));
  await browser.close();
}

console.log(`\n${pass} PASS · ${fail} FAIL`);
server.close();
process.exit(fail ? 1 : 0);
