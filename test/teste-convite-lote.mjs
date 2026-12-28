// Teste LOCAL da ETAPA 71 — CONVITE EM LOTE PELO WHATSAPP, pronto
// mas com o DISPARO TRAVADO (ordem do Augusto em 27 dez 2026,
// ~11:56: "pode deixar pronto... só eu posso autorizar").
// O que prova:
// - a seleção buscarParaLote junta os 3 critérios (cargo da
//   buscarCepCargo + distância da Etapa 68 + FAIXA ETÁRIA nova):
//   idade vem da data/ano de nascimento ou da idade declarada no
//   currículo (extrairValorNascimento); quem não tem idade NÃO
//   entra com a faixa ligada e é contado em semIdade (nunca chuta);
//   com CEP, quem não tem distância medida fica fora e é contado;
// - a SEPARAÇÃO POR EMPRESA vale na seleção E no salvar;
// - salvarRascunhoLote registra quem montou/quando/critérios/
//   quantos/mensagem, com o teto de 200 e o custo estimado de
//   R$ 0,035 por mensagem; rascunho é do dono (admin vê todos);
// - a TRAVA é do SERVIDOR: obterDisparoConfig nasce desligada;
//   definirDisparoConfig é SÓ do admin (recrutador → 403);
//   dispararLote com a trava desligada → 403 NAO_HABILITADO e a
//   tentativa fica registrada; com a chave ligada mas SEM a API
//   configurada → 503 API_NAO_CONFIGURADA. NENHUM envio existe.
// - buscar/selecionar NÃO registra consulta (só abrir a ficha);
// - tela: aba própria + destaque no Início + cartão da chave na
//   Administração; no navegador (390px) a aba abre, a busca
//   desenha os itens com caixinhas, o custo aparece e o disparar
//   mostra o aviso da trava.
// Relógio de teste pós-trava (PANEL_TESTE_AGORA_ISO=2026-12-29):
// ano de São Paulo = 2026 → as idades esperadas são as deste ano.
// TUDO fictício. Rode: node test/teste-convite-lote.mjs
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

// ---------- recepcionados com currículo (textoBusca com/sem nascimento) ----------
const TRIAGEM = { status: 'verde', rotulo: '🟢 Em ordem', faltantes: [], sensiveis: [], campos: null };
const dadosBase = { nome: '', celular: '', email: '' };
async function guardaCv(codigo, linhas, dados, vagaTexto, textoBusca) {
  await curriculo.salvarCurriculo(codigo, pdfFake(linhas), {
    nomeArquivo: `cv-${codigo}.pdf`, tipo: 'pdf', tamanhoBytes: 100, paginas: 1,
    enviadoEm: '2026-12-21T18:00:00.000Z', enviadoPor: 'participante', caminho: 'vaga',
    vagaTexto, areaInteresse: '', triagem: TRIAGEM, dados: { ...dadosBase, ...dados }, textoBusca,
  });
}
// 7001: nascimento 15/03/1990 → 36 anos em 2026 · 7003: "idade: 28 anos" → 28
// 7004: SEM nascimento → idade null · 7005: 20/06/1992 → 34 (link exclusivo)
await guardaCv('7001', ['Maria Clara Souza'], { cep: '05422-010', cidade: 'São Paulo', uf: 'SP' }, 'Recepcionista',
  'maria clara souza experiencia como recepcionista de clinica por quatro anos. nascimento: 15/03/1990');
await guardaCv('7002', ['Paulo Vendedor Teste'], { cep: '05422-010', cidade: 'São Paulo', uf: 'SP' }, 'Vendedor',
  'paulo vendedor teste experiencia com vendas e atendimento ao publico.');
await guardaCv('7003', ['Carla Capao Redondo'], { cep: '05847-000', cidade: 'São Paulo', uf: 'SP' }, 'Recepcionista',
  'carla capao redondo experiencia como recepcionista em escritorio. idade: 28 anos');
await guardaCv('7004', ['Juliana Sem Cep'], { cep: '', cidade: 'São Paulo', uf: 'SP' }, 'Recepcionista',
  'juliana sem cep experiencia com recepcao e rotinas administrativas.');
await guardaCv('7005', ['Roberto Secreto'], { cep: '05422-010', cidade: 'São Paulo', uf: 'SP' }, 'Recepcionista',
  'roberto secreto experiencia como recepcionista de hotel. nascimento: 20/06/1992');
await guardaCv('7006', ['Andre Cobranca Teste'], { cep: '05422-010', cidade: 'São Paulo', uf: 'SP' }, 'Agente de cobrança',
  'andre cobranca teste experiencia em cobranca e negociacao de dividas. nascimento: 05/01/1985');

// ---------- importados pela Aline ----------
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
const item = (arr, cod) => (arr || []).find((i) => i.codigo === cod);

// ---------- portões e erros claros da seleção ----------
r = await painel('buscarParaLote', { cargo: 'recepcionista' });
check('seleção sem sessão → 401', r.status === 401, `status=${r.status}`);
r = await painel('buscarParaLote', { token: tokDanilo, cargo: 'ab' });
check('cargo curto demais → 400', r.status === 400 && /3 letras/.test(r.data.error || ''), `status=${r.status}`);
r = await painel('buscarParaLote', { token: tokDanilo, cargo: 'recepcionista', idadeMin: 40, idadeMax: 30 });
check('faixa invertida (mín > máx) → 400', r.status === 400 && /maior que a máxima/.test(r.data.error || ''), `status=${r.status} ${JSON.stringify(r.data)}`);
r = await painel('buscarParaLote', { token: tokDanilo, cargo: 'recepcionista', idadeMin: 5 });
check('idade mínima de 5 anos → 400', r.status === 400, `status=${r.status}`);
r = await painel('buscarParaLote', { token: tokDanilo, cargo: 'recepcionista', idadeMax: 'abc' });
check('idade máxima não numérica → 400', r.status === 400, `status=${r.status}`);
r = await painel('buscarParaLote', { token: tokDanilo, cargo: 'recepcionista', cep: '123' });
check('CEP malformado → 400', r.status === 400, `status=${r.status}`);
r = await painel('buscarParaLote', { token: tokDanilo, cargo: 'recepcionista', cep: '99999-000', raioKm: 20 });
check('CEP não localizado → 400', r.status === 400, `status=${r.status}`);
r = await painel('buscarParaLote', { token: tokDanilo, cargo: 'recepcionista', cep: '01311-200', raioKm: 0 });
check('raio 0 → 400', r.status === 400, `status=${r.status}`);

// ---------- seleção só pelo cargo: idades vindas do currículo ----------
r = await painel('buscarParaLote', { token: tokDanilo, cargo: 'recepcionista' });
check('só cargo: 5 selecionáveis (7001, 7003, 7004, IMP-0001, IMP-0003) — 7005 invisível, 7002/7006/IMP-0002 fora do cargo',
  r.status === 200 && cods(r.data.itens).sort().join(',') === '7001,7003,7004,IMP-0001,IMP-0003'
  && r.data.contagens.totalCargo === 5 && r.data.contagens.selecionaveis === 5,
  `status=${r.status} itens=${JSON.stringify(cods(r.data.itens))} cont=${JSON.stringify(r.data.contagens)}`);
check('idades: 7001 = 36 (ano 1990), 7003 = 28 (idade declarada), IMP-0001 = 33, IMP-0003 = 31, 7004 = null',
  item(r.data.itens, '7001')?.idade === 36 && item(r.data.itens, '7001')?.idadeBase === 'ano'
  && item(r.data.itens, '7003')?.idade === 28 && item(r.data.itens, '7003')?.idadeBase === 'idade'
  && item(r.data.itens, 'IMP-0001')?.idade === 33
  && item(r.data.itens, 'IMP-0003')?.idade === 31
  && item(r.data.itens, '7004')?.idade === null,
  JSON.stringify((r.data.itens || []).map((i) => [i.codigo, i.idade, i.idadeBase])));
check('custo unitário da seleção = R$ 0,035 e teto do lote = 200',
  r.data.custoUnitario === 0.035 && r.data.loteMax === 200, JSON.stringify({ c: r.data.custoUnitario, m: r.data.loteMax }));

// ---------- faixa etária 30–40 (sem CEP) ----------
r = await painel('buscarParaLote', { token: tokDanilo, cargo: 'recepcionista', idadeMin: 30, idadeMax: 40 });
check('faixa 30–40: entram 7001 (36), IMP-0001 (33) e IMP-0003 (31)',
  r.status === 200 && cods(r.data.itens).sort().join(',') === '7001,IMP-0001,IMP-0003',
  `itens=${JSON.stringify(cods(r.data.itens))}`);
check('faixa 30–40: foraDaFaixaEtaria = 1 (7003, 28) e semIdade = 1 (7004, contado à parte)',
  r.data.contagens.foraDaFaixaEtaria === 1 && r.data.contagens.semIdade === 1 && r.data.contagens.selecionaveis === 3,
  JSON.stringify(r.data.contagens));

// ---------- distância: Paulista + 20 km (sem faixa) ----------
r = await painel('buscarParaLote', { token: tokDanilo, cargo: 'recepcionista', cep: '01311-200', raioKm: 20 });
check('CEP+20km: entram os 3 com distância medida (7001, 7003, IMP-0001)',
  r.status === 200 && cods(r.data.itens).sort().join(',') === '7001,7003,IMP-0001',
  `itens=${JSON.stringify(cods(r.data.itens))}`);
check('CEP+20km: semDistanciaMedida = 2 (7004 e IMP-0003, sem CEP) e foraDoRaio = 0',
  r.data.contagens.semDistanciaMedida === 2 && r.data.contagens.foraDoRaio === 0,
  JSON.stringify(r.data.contagens));
check('CEP+20km: itens ordenados pela distância (IMP-0001, na Paulista, primeiro)',
  cods(r.data.itens)[0] === 'IMP-0001' && (r.data.itens || []).every((v, i, a) => i === 0 || a[i - 1].distanciaKm <= v.distanciaKm),
  JSON.stringify((r.data.itens || []).map((i) => [i.codigo, i.distanciaKm])));

// ---------- distância menor: raio 10 corta a Carla (Capão, ~14 km) ----------
r = await painel('buscarParaLote', { token: tokDanilo, cargo: 'recepcionista', cep: '01311-200', raioKm: 10 });
check('CEP+10km: entram 7001 e IMP-0001; foraDoRaio = 1 (7003)',
  r.status === 200 && cods(r.data.itens).sort().join(',') === '7001,IMP-0001' && r.data.contagens.foraDoRaio === 1,
  `itens=${JSON.stringify(cods(r.data.itens))} cont=${JSON.stringify(r.data.contagens)}`);

// ---------- os 3 critérios JUNTOS: CEP + 20 km + faixa 30–40 ----------
r = await painel('buscarParaLote', { token: tokDanilo, cargo: 'recepcionista', cep: '01311-200', raioKm: 20, idadeMin: 30, idadeMax: 40 });
check('3 critérios juntos: entram 7001 (36, ~3 km) e IMP-0001 (33, na Paulista)',
  r.status === 200 && cods(r.data.itens).sort().join(',') === '7001,IMP-0001',
  `itens=${JSON.stringify(cods(r.data.itens))}`);
check('3 critérios juntos: foraDaFaixa = 1 (7003), semDistancia = 2, semIdade = 0 (os sem-idade já saíram na distância)',
  r.data.contagens.foraDaFaixaEtaria === 1 && r.data.contagens.semDistanciaMedida === 2 && r.data.contagens.semIdade === 0,
  JSON.stringify(r.data.contagens));

// ---------- separação por empresa: a Aline vê o 7005 ----------
r = await painel('buscarParaLote', { token: tokAline, cargo: 'recepcionista' });
check('a Aline (autorizada no link) acha o 7005 na seleção — 6 itens, idade 34',
  r.status === 200 && cods(r.data.itens).includes('7005') && r.data.itens.length === 6
  && item(r.data.itens, '7005')?.idade === 34,
  `itens=${JSON.stringify(cods(r.data.itens))}`);

// ---------- a chave do disparo: nasce desligada, só o admin mexe ----------
r = await painel('obterDisparoConfig', { token: tokDanilo });
check('config do disparo (Danilo): desligada, API não configurada, souAdmin=false',
  r.status === 200 && r.data.habilitado === false && r.data.apiConfigurada === false && r.data.souAdmin === false && r.data.custoUnitario === 0.035,
  `status=${r.status} ${JSON.stringify(r.data)}`);
r = await painel('obterDisparoConfig', { token: tokAugusto });
check('config do disparo (Augusto): souAdmin=true', r.status === 200 && r.data.souAdmin === true, `status=${r.status}`);
r = await painel('definirDisparoConfig', { token: tokDanilo, habilitado: true });
check('recrutador tentando LIGAR a chave → 403 (só o Augusto)', r.status === 403, `status=${r.status}`);
r = await painel('obterDisparoConfig', { token: tokDanilo });
check('a chave segue DESLIGADA depois da tentativa do recrutador', r.data.habilitado === false, JSON.stringify(r.data));

// ---------- salvar o rascunho ----------
const MSG_TESTE = 'Olá, {primeironome}! Aqui é da equipe de recrutamento da {empresa}. Vimos o seu currículo para a área de {vaga} e queremos te convidar para uma entrevista. Podemos conversar por aqui para combinar o melhor dia e o melhor horário? Obrigado!';
r = await painel('salvarRascunhoLote', { token: tokDanilo, criterios: { cargo: 'recepcionista', cepVaga: '', raioKm: null, idadeMin: 30, idadeMax: 40 }, candidatos: [], mensagem: MSG_TESTE });
check('salvar sem nenhum candidato → 400', r.status === 400, `status=${r.status}`);
r = await painel('salvarRascunhoLote', { token: tokDanilo, criterios: { cargo: 'recepcionista' }, candidatos: [{ origem: 'recepcionado', codigo: '7001' }], mensagem: '   ' });
check('salvar com a mensagem vazia → 400', r.status === 400, `status=${r.status}`);
r = await painel('salvarRascunhoLote', { token: tokDanilo, criterios: { cargo: 'recepcionista' }, candidatos: Array.from({ length: 201 }, (_, i) => ({ origem: 'importado', codigo: `IMP-9${i}` })), mensagem: MSG_TESTE });
check('salvar com 201 candidatos → 400 (teto de 200 por lote)', r.status === 400 && /200/.test(r.data.error || ''), `status=${r.status} ${JSON.stringify(r.data)}`);
r = await painel('salvarRascunhoLote', {
  token: tokDanilo,
  criterios: { cargo: 'recepcionista', cepVaga: '', raioKm: null, idadeMin: 30, idadeMax: 40 },
  candidatos: [
    { origem: 'recepcionado', codigo: '7001' },
    { origem: 'importado', codigo: 'IMP-0001' },
    { origem: 'importado', codigo: 'IMP-0003' },
  ],
  mensagem: MSG_TESTE, vagaTexto: 'recepcionista', empresaNome: 'Empresa Danilo',
});
check('rascunho do Danilo salvo: 3 candidatos, registro de quem montou', r.status === 200 && r.data.lote.total === 3
  && r.data.lote.criadoPor.userId === 'danilo' && r.data.ignorados === 0,
  `status=${r.status} ${JSON.stringify(r.data).slice(0, 240)}`);
check('custo estimado do rascunho: 3 × R$ 0,035 ≈ R$ 0,11', r.status === 200 && r.data.lote.custoUnitario === 0.035
  && r.data.lote.custoEstimado > 0.1 && r.data.lote.custoEstimado < 0.12,
  JSON.stringify(r.data.lote || {}));
const loteDanilo = r.data.lote.id;
r = await painel('salvarRascunhoLote', {
  token: tokDanilo, criterios: { cargo: 'recepcionista' },
  candidatos: [{ origem: 'recepcionado', codigo: '7005' }, { origem: 'recepcionado', codigo: '7001' }],
  mensagem: MSG_TESTE,
});
check('salvar com candidato INVISÍVEL (7005) no meio: ele é ignorado e contado, o lote fica com 1',
  r.status === 200 && r.data.lote.total === 1 && r.data.ignorados === 1,
  `status=${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);
r = await painel('salvarRascunhoLote', {
  token: tokDanilo, criterios: { cargo: 'recepcionista' },
  candidatos: [{ origem: 'recepcionado', codigo: '7005' }],
  mensagem: MSG_TESTE,
});
check('salvar SÓ com candidato invisível → 400 (nada entra escondido)', r.status === 400, `status=${r.status}`);

// ---------- listar / carregar: dono e admin ----------
r = await painel('listarRascunhosLote', { token: tokDanilo });
check('o Danilo lista os 2 rascunhos dele', r.status === 200 && (r.data.lotes || []).length === 2
  && (r.data.lotes || []).every((l) => l.criadoPor.userId === 'danilo'), `lotes=${JSON.stringify((r.data.lotes || []).map((l) => l.id))}`);
r = await painel('listarRascunhosLote', { token: tokAline });
check('a Aline NÃO vê os rascunhos do Danilo', r.status === 200 && !(r.data.lotes || []).some((l) => l.id === loteDanilo), `lotes=${JSON.stringify((r.data.lotes || []).map((l) => l.id))}`);
r = await painel('listarRascunhosLote', { token: tokAugusto });
check('o Augusto (admin) vê TODOS os rascunhos', r.status === 200 && (r.data.lotes || []).some((l) => l.id === loteDanilo), `lotes=${JSON.stringify((r.data.lotes || []).map((l) => l.id))}`);
r = await painel('carregarRascunhoLote', { token: tokAline, id: loteDanilo });
check('a Aline tentando carregar o rascunho do Danilo → 404 (não vaza)', r.status === 404, `status=${r.status}`);
r = await painel('carregarRascunhoLote', { token: tokDanilo, id: loteDanilo });
check('o Danilo carrega o próprio rascunho: candidatos + mensagem + critérios',
  r.status === 200 && (r.data.lote.candidatos || []).length === 3 && r.data.lote.mensagem === MSG_TESTE
  && r.data.lote.criterios.idadeMin === 30 && r.data.lote.criterios.idadeMax === 40,
  `status=${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);

// ---------- disparar: o stub travado ----------
r = await painel('dispararLote', { token: tokDanilo, id: loteDanilo });
check('disparar com a chave DESLIGADA → 403 NAO_HABILITADO, com o aviso do cadeado',
  r.status === 403 && r.data.codigo === 'NAO_HABILITADO' && /só o Augusto/.test(r.data.error || ''),
  `status=${r.status} ${JSON.stringify(r.data)}`);
r = await painel('carregarRascunhoLote', { token: tokDanilo, id: loteDanilo });
check('a tentativa bloqueada ficou REGISTRADA no rascunho (auditoria) e o status segue "rascunho"',
  r.status === 200 && (r.data.lote.tentativas || []).length === 1
  && r.data.lote.tentativas[0].motivo === 'disparo-nao-habilitado' && r.data.lote.status === 'rascunho',
  JSON.stringify(r.data.lote?.tentativas || []));
r = await painel('definirDisparoConfig', { token: tokAugusto, habilitado: true });
check('o Augusto LIGA a chave → 200', r.status === 200 && r.data.habilitado === true, `status=${r.status}`);
r = await painel('dispararLote', { token: tokDanilo, id: loteDanilo });
check('com a chave ligada mas SEM a API configurada → 503 API_NAO_CONFIGURADA (nada sai)',
  r.status === 503 && r.data.codigo === 'API_NAO_CONFIGURADA' && /nenhum convite foi enviado/i.test(r.data.error || ''),
  `status=${r.status} ${JSON.stringify(r.data)}`);
r = await painel('carregarRascunhoLote', { token: tokDanilo, id: loteDanilo });
check('a 2ª tentativa também registrada; o lote continua rascunho, sem nenhum envio',
  r.status === 200 && (r.data.lote.tentativas || []).length === 2 && r.data.lote.status === 'rascunho',
  JSON.stringify(r.data.lote?.tentativas || []));
r = await painel('definirDisparoConfig', { token: tokAugusto, habilitado: false });
check('o Augusto DESLIGA a chave de volta → 200', r.status === 200 && r.data.habilitado === false, `status=${r.status}`);
r = await painel('dispararLote', { token: tokAline, id: loteDanilo });
check('disparar o rascunho de OUTRO usuário → 404 (não vaza)', r.status === 404, `status=${r.status}`);

// ---------- excluir: dono ou admin ----------
r = await painel('excluirRascunhoLote', { token: tokAline, id: loteDanilo });
check('a Aline tentando excluir o rascunho do Danilo → 404', r.status === 404, `status=${r.status}`);
r = await painel('excluirRascunhoLote', { token: tokDanilo, id: loteDanilo });
check('o Danilo exclui o próprio rascunho → 200', r.status === 200, `status=${r.status}`);
r = await painel('carregarRascunhoLote', { token: tokDanilo, id: loteDanilo });
check('depois de excluir, o rascunho some (404)', r.status === 404, `status=${r.status}`);

// ---------- buscar/selecionar NÃO registra; abrir a ficha registra ----------
r = await painel('lookupParticipant', { token: tokDanilo, codigo: '7001' });
check('depois de todas as seleções + UMA abertura, o "quem viu" do 7001 tem 1 abertura do Danilo',
  r.status === 200 && (r.data.cross?.consultations || []).filter((c) => c.meu).length === 1,
  `status=${r.status} consultations=${JSON.stringify(r.data.cross?.consultations)}`);

// ---------- sanidade: as buscas de sempre seguem vivas ----------
r = await painel('buscarCepCargo', { token: tokDanilo, cep: '01311-200', raioKm: 20, cargo: 'recepcionista' });
check('buscarCepCargo de sempre: dentro tem 7001, 7003 e IMP-0001', r.status === 200
  && cods(r.data.dentro).sort().join(',') === '7001,7003,IMP-0001', `dentro=${JSON.stringify(cods(r.data.dentro))}`);
r = await painel('buscarPorCargo', { token: tokDanilo, cargo: 'recepcionista' });
check('buscarPorCargo de sempre segue respondendo', r.status === 200 && (r.data.importados || []).length === 2, `status=${r.status}`);

// ---------- tela: estrutura (texto) ----------
{
  const html = readFileSync(new URL('../painel/index.html', import.meta.url), 'utf8');
  const apiJs = readFileSync(new URL('../api/panel.js', import.meta.url), 'utf8');
  check('servidor: as 7 ações novas existem (e nenhuma função de envio de WhatsApp)',
    ['buscarParaLote', 'salvarRascunhoLote', 'listarRascunhosLote', 'carregarRascunhoLote', 'excluirRascunhoLote', 'obterDisparoConfig', 'definirDisparoConfig', 'dispararLote']
      .every((a) => apiJs.includes(`case '${a}'`))
    && apiJs.includes("panel:config:disparo"),
    '');
  check('servidor: a chave nasce DESLIGADA (padrão habilitado=false) e o stub não chama API nenhuma de envio',
    apiJs.includes('habilitado: Boolean(cfg && cfg.habilitado)')
    && !/api\.infobip|graph\.facebook|api\.whatsapp/i.test(apiJs),
    '');
  const idsNovos = ['convite-lote-css', 'convite-lote-js', 'aba-lote-btn', 'aba-lote', 'inicio-lote-box', 'inicio-lote-ir',
    'lote-trava-aviso', 'lote-cargo', 'lote-cep', 'lote-raios', 'lote-raio', 'lote-idade-min', 'lote-idade-max',
    'btn-lote-buscar', 'lote-erro', 'lote-resumo', 'lote-avisos', 'lote-qtd-box', 'lote-lista', 'lote-vaga',
    'lote-empresa', 'lote-mensagem', 'lote-previa', 'lote-custo', 'lote-contagem', 'btn-lote-salvar',
    'btn-lote-disparar', 'lote-acao-msg', 'btn-lote-rascunhos-atualizar', 'lote-rascunhos-lista',
    'admin-lote-box', 'admin-lote-estado', 'btn-admin-lote-toggle'];
  check('tela: todos os ids novos existem, uma vez cada',
    idsNovos.every((id) => (html.match(new RegExp(`id="${id}"`, 'g')) || []).length === 1),
    idsNovos.filter((id) => (html.match(new RegExp(`id="${id}"`, 'g')) || []).length !== 1).join(','));
  check('tela: selo NOVIDADE DE JANEIRO no destaque do Início e na aba',
    (html.match(/NOVIDADE DE JANEIRO/g) || []).length >= 2, '');
  check('tela: o texto exato da trava aparece ("Disparo liberado somente com autorização do Augusto")',
    html.includes('🔒 Disparo liberado somente com autorização do Augusto — novidade de janeiro'), '');
  check('tela: o custo estimado de R$ 0,035 está escrito na aba, com o aviso da operadora',
    html.includes('R$ 0,035 por mensagem') && html.includes('valor final conforme a operadora'), '');
  check('tela: tamanhos de lote citados pelo Augusto (10/20/30/50/100/200) nos botões rápidos',
    ['10', '20', '30', '50', '100', '200'].every((v) => html.includes(`data-qtd="${v}"`)), '');
  const iAdmin = html.indexOf('id="aba-admin"');
  const iAdminLote = html.indexOf('id="admin-lote-box"');
  const iAnunciar = html.indexOf('id="aba-anunciar"');
  check('tela: o cartão da chave mora DENTRO da aba Administração', iAdmin > -1 && iAdminLote > iAdmin && iAdminLote < iAnunciar,
    `admin=${iAdmin} lote=${iAdminLote} anunciar=${iAnunciar}`);
  const iPerto = html.indexOf('id="inicio-perto-box"');
  const iLoteBox = html.indexOf('id="inicio-lote-box"');
  const iFila = html.indexOf('id="inicio-fila-box"');
  const iModulos = html.indexOf('id="inicio-modulos-box"');
  check('tela: o destaque do lote mora no Início, na ordem nova da Etapa 76 (depois da fila e do Perto da vaga, antes dos Módulos; lote e perto recolhidos em colchetes)',
    iPerto > -1 && iFila > -1 && iFila < iPerto && iLoteBox > iPerto && iLoteBox < iModulos, `fila=${iFila} perto=${iPerto} lote=${iLoteBox} mod=${iModulos}`);
  check('tela: a aba chama as ações certas (buscarParaLote, salvar, disparar, config)',
    html.includes("api('buscarParaLote'") && html.includes("api('salvarRascunhoLote'")
    && html.includes("api('dispararLote'") && html.includes("api('obterDisparoConfig'")
    && html.includes("api('definirDisparoConfig'"), '');
  check('tela: o modelo da mensagem NÃO promete emprego (convite para entrevista, sem "garantid", sem "aprovad")',
    html.includes('queremos te convidar para uma entrevista') && !/garantid|aprovad[oa] (para|na) (a )?vaga/i.test(html.slice(html.indexOf('id="lote-mensagem"'), html.indexOf('id="lote-mensagem"') + 600)), '');
}

// ---------- tela: comportamento (navegador, 390px) ----------
{
  const respBusca = {
    ok: true, paraLote: true,
    criterios: { cargo: 'recepcionista', cepVaga: '', raioKm: null, semLimite: true, semCep: true, idadeMin: 30, idadeMax: 40 },
    itens: [
      { origem: 'recepcionado', codigo: '7001', nome: 'Maria Clara Souza', celular: '11987654321', cidade: 'São Paulo', uf: 'SP', cargoRef: 'Recepcionista', distanciaKm: null, idade: 36, idadeBase: 'ano', scoreCandidato: null },
      { origem: 'importado', codigo: 'IMP-0001', nome: 'Ana Importada Teste', celular: '11976540001', cidade: 'São Paulo', uf: 'SP', cargoRef: '', distanciaKm: null, idade: 33, idadeBase: 'ano', scoreCandidato: null },
    ],
    contagens: { totalCargo: 3, selecionaveis: 2, foraDoRaio: 0, semDistanciaMedida: 0, semIdade: 1, foraDaFaixaEtaria: 0, cortados: 0 },
    custoUnitario: 0.035, loteMax: 200,
  };
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844 });
  await page.evaluateOnNewDocument((respBusca) => {
    window.fetch = async (url, opts) => {
      let body = {};
      try { body = JSON.parse((opts && opts.body) || '{}'); } catch (e) {}
      const a = body.action || '';
      const R = (obj, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => obj, text: async () => JSON.stringify(obj) });
      if (a === 'obterDisparoConfig') return R({ ok: true, habilitado: false, apiConfigurada: false, custoUnitario: 0.035, loteMax: 200, souAdmin: false });
      if (a === 'listarRascunhosLote') return R({ ok: true, lotes: [] });
      if (a === 'buscarParaLote') return R(respBusca);
      if (a === 'salvarRascunhoLote') return R({ ok: true, lote: { id: 'lote-teste-1', total: (body.candidatos || []).length, custoEstimado: 0.07, criadoPor: { userId: 'danilo', label: 'Danilo' }, criadoEm: new Date().toISOString(), criterios: body.criterios || {}, status: 'rascunho', tentativasBloqueadas: 0 }, ignorados: 0 });
      if (a === 'dispararLote') return R({ error: '🔒 Disparo não habilitado: quem libera o disparo em lote é só o Augusto. O lote ficou salvo como rascunho — nenhum convite foi enviado.', codigo: 'NAO_HABILITADO' }, 403);
      return R({ ok: true });
    };
  }, respBusca);
  await page.goto('file://' + new URL('../painel/index.html', import.meta.url).pathname, { waitUntil: 'load' });
  await new Promise((r) => setTimeout(r, 700));
  await page.evaluate(() => {
    document.getElementById('tela-login').classList.add('escondido');
    document.getElementById('tela-painel').classList.remove('escondido');
  });
  await page.click('#btn-menu-lateral');
  await page.click('#aba-lote-btn');
  await new Promise((r) => setTimeout(r, 500));
  let vis = await page.evaluate(() => {
    const sec = document.getElementById('aba-lote');
    const rect = sec.getBoundingClientRect();
    return { escondida: sec.classList.contains('escondido'), altura: rect.height, trava: document.getElementById('lote-trava-aviso').textContent };
  });
  check('navegador 390px: a aba do lote ABRE pelo botão e mostra o aviso da trava',
    vis.escondida === false && vis.altura > 400 && /somente com autorização do Augusto/.test(vis.trava),
    JSON.stringify(vis));
  await page.type('#lote-cargo', 'recepcionista');
  await page.click('#btn-lote-buscar');
  await new Promise((r) => setTimeout(r, 600));
  vis = await page.evaluate(() => ({
    itens: document.querySelectorAll('.lote-item').length,
    marcados: document.querySelectorAll('.lote-chk:checked').length,
    resumo: document.getElementById('lote-resumo').textContent,
    avisos: document.getElementById('lote-avisos').textContent,
    contagem: document.getElementById('lote-contagem').textContent,
    custo: document.getElementById('lote-custo').textContent,
    previa: document.getElementById('lote-previa').textContent,
  }));
  check('navegador: a busca desenha os 2 itens com as caixinhas marcadas',
    vis.itens === 2 && vis.marcados === 2, JSON.stringify(vis));
  check('navegador: o aviso honesto dos sem-idade aparece ("ficaram fora... idade nunca é chutada")',
    /ficaram fora/.test(vis.avisos) && /nunca é chutada/.test(vis.avisos), vis.avisos);
  check('navegador: contagem e CUSTO ESTIMADO ao vivo (2 × R$ 0,035 = R$ 0,07)',
    /2 candidato\(s\) no lote/.test(vis.contagem) && /R\$ 0,07/.test(vis.custo), JSON.stringify({ c: vis.contagem, custo: vis.custo }));
  check('navegador: a PRÉVIA troca {primeironome} pelo nome da Maria',
    /Olá, Maria!/.test(vis.previa), vis.previa.slice(0, 80));
  await page.click('#btn-lote-disparar');
  await new Promise((r) => setTimeout(r, 300));
  vis = await page.evaluate(() => ({ msg: document.getElementById('lote-acao-msg').textContent }));
  check('navegador: disparar SEM rascunho salvo avisa para salvar primeiro', /Salvar o lote como rascunho|salve/i.test(vis.msg), vis.msg);
  await page.click('#btn-lote-salvar');
  await new Promise((r) => setTimeout(r, 500));
  await page.click('#btn-lote-disparar');
  await new Promise((r) => setTimeout(r, 500));
  vis = await page.evaluate(() => ({ msg: document.getElementById('lote-acao-msg').textContent }));
  check('navegador: depois de salvar, o disparar mostra o aviso da TRAVA do servidor',
    /Disparo não habilitado/.test(vis.msg) && /só o Augusto/.test(vis.msg), vis.msg);
  await page.click('#btn-menu-lateral');
  await page.click('button[data-aba="consulta"]');
  await new Promise((r) => setTimeout(r, 400));
  vis = await page.evaluate(() => ({ loteEscondida: document.getElementById('aba-lote').classList.contains('escondido') }));
  check('navegador: trocar de aba ESCONDE a aba do lote (nada fica por cima)', vis.loteEscondida === true, JSON.stringify(vis));
  await browser.close();
}

console.log(`== teste-convite-lote: ${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
