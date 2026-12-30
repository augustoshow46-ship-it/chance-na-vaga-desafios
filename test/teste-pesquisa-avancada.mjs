// Teste LOCAL da ETAPA 88 — PESQUISA AVANÇADA COMBINADA (ordem do
// Augusto em 30 dez 2026, ~10:07): colchete novo na aba Consultar
// com TODOS os filtros juntos (E/AND), sobre participantes E
// importados: distância (CEP da vaga + raio, a régua da "Perto da
// vaga"), área de interesse, profissão/cargo, período de envio
// (participante = envio; importado = importação), nome, celular,
// código, UF/cidade, status da triagem e validação do celular.
// Prova também:
// - pelo menos um filtro (senão 400); validações com mensagem clara;
// - quem não tem o dado NÃO some em silêncio: medido fora do raio,
//   sem localização, sem data e fora do período são CONTADOS;
// - validação ligada exclui importado (validação é só de
//   participante); separação por empresa vale igual; buscar NÃO
//   registra consulta;
// - SEM score em lugar nenhum: sem filtro, sem ordenação e sem
//   número de score nos itens (decisão do Augusto, 30 dez 2026,
//   10:19 — o score sai do painel);
// - paginação NO SERVIDOR (padrão da Etapa 86): sem CEP, a caminhada
//   para ao encher a página (+1 pro temMais) e o total exato só vem
//   quando a caminhada esgota; com CEP, total exato;
// - ESCALA: 60 mil importados semeados direto no KV local — tempos
//   medidos da busca seletiva (parada cedo) e da varredura completa
//   com CEP (ordenar por distância);
// - as buscas simples de sempre seguem vivas.
// RETESTES DO LADO DO CANDIDATO (adição do Augusto, nota de voz das
// 09:58 de 30 dez 2026 — toda atualização pode quebrar regra):
// (1) ÁREA OBRIGATÓRIA: concluirEnvio sem área (vaga E banco) e
//     enviarCurriculo pro Banco sem área → 400, e NENHUM registro
//     nasce; com área, conclui normal (controle positivo);
// (2) PREENCHIMENTO AUTOMÁTICO: na página real do candidato, a
//     leitura do currículo preenche os campos VAZIOS (WhatsApp e
//     área) e NÃO apaga o que ele já digitou (nome digitado antes
//     do anexo continua lá).
// DETERMINISMO: coordenadas do cache do KV local — nenhuma chamada
// externa. TUDO fictício. Rode: node test/teste-pesquisa-avancada.mjs
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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
  '20040020': { ok: true, lat: -22.9068000, lng: -43.1729000, fonte: 'teste', cidade: 'Rio de Janeiro', uf: 'RJ', rua: 'Avenida Rio Branco', bairro: 'Centro' },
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
  { codigo: '7001', nome: 'Maria Clara Souza', celular: '11987654321', desafio: 'Desafio das Profissões', area: 'Administrativo', origem: 'whatsapp', data_hora: '21/12/2026 18:00:00', questoes_respondidas: '7', total_questoes: '7', acertos: '6', pontuacao: '900', vaga: 'Recepcionista', nivel: '', detalhe: 'detalhe', celularValidado: true },
  { codigo: '7002', nome: 'Paulo Vendedor Teste', celular: '11987650002', desafio: 'Desafio das Profissões', area: 'Vendas', origem: 'whatsapp', data_hora: '21/12/2026 18:02:00', questoes_respondidas: '7', total_questoes: '7', acertos: '5', pontuacao: '700', vaga: 'Vendedor', nivel: '', detalhe: 'detalhe' },
  { codigo: '7003', nome: 'Carla Capao Redondo', celular: '11987650003', desafio: 'Desafio das Profissões', area: 'Administrativo', origem: 'whatsapp', data_hora: '20/12/2026 18:04:00', questoes_respondidas: '7', total_questoes: '7', acertos: '5', pontuacao: '720', vaga: 'Recepcionista', nivel: '', detalhe: 'detalhe' },
  { codigo: '7004', nome: 'Juliana Sem Cep', celular: '11987650004', desafio: 'Desafio das Profissões', area: 'Administrativo', origem: 'whatsapp', data_hora: '21/12/2026 18:06:00', questoes_respondidas: '7', total_questoes: '7', acertos: '5', pontuacao: '710', vaga: 'Recepcionista', nivel: '', detalhe: 'detalhe' },
  { codigo: '7005', nome: 'Roberto Secreto', celular: '11987650005', desafio: 'Desafio das Profissões', area: 'Administrativo', origem: 'ferramenta', data_hora: '21/12/2026 18:08:00', questoes_respondidas: '7', total_questoes: '7', acertos: '7', pontuacao: '1000', vaga: 'Recepcionista', nivel: '', detalhe: 'detalhe', vagaLinkId: 'link-empresa-a' },
  { codigo: '7007', nome: 'Renata Antiga Teste', celular: '11987650007', desafio: 'Desafio das Profissões', area: 'Administrativo', origem: 'whatsapp', data_hora: '10/11/2026 10:00:00', questoes_respondidas: '7', total_questoes: '7', acertos: '5', pontuacao: '600', vaga: 'Recepcionista', nivel: '', detalhe: 'detalhe' },
  { codigo: '7008', nome: 'Sonia Sem Data Teste', celular: '11987650008', desafio: 'Desafio das Profissões', area: 'Administrativo', origem: 'whatsapp', data_hora: '', questoes_respondidas: '7', total_questoes: '7', acertos: '5', pontuacao: '610', vaga: 'Recepcionista', nivel: '', detalhe: 'detalhe' },
];
function cnpjTeste(base12) {
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return base12 + String(dig(base12)) + String(dig(base12 + dig(base12)));
}

// ---------- servidor: APIs reais + as duas páginas reais ----------
const enviados = new Map();
const htmlPainel = fs.readFileSync(new URL('../painel/index.html', import.meta.url), 'utf8');
const htmlParticipante = fs.readFileSync(new URL('../participante/index.html', import.meta.url), 'utf8');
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
    if (req.url.startsWith('/api/panel')) return panel(req, res);
    if (req.method === 'GET' && req.url.startsWith('/painel')) {
      res.statusCode = 200; res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.end(htmlPainel);
    }
    if (req.method === 'GET' && req.url.startsWith('/participante')) {
      res.statusCode = 200; res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.end(htmlParticipante);
    }
    res.statusCode = 404; return res.end('nf');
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
const cods = (arr) => (arr || []).map((i) => i.codigo);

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
const tokAugustoTravado = await login('augusto'); // sessão nova: nasce TRAVADA (sem o desbloqueio da 2ª senha)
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
async function guardaCv(codigo, linhas, dados, vagaTexto, enviadoEm) {
  await curriculo.salvarCurriculo(codigo, pdfFake(linhas), {
    nomeArquivo: `cv-${codigo}.pdf`, tipo: 'pdf', tamanhoBytes: 100, paginas: 1,
    enviadoEm, enviadoPor: 'participante', caminho: 'vaga',
    vagaTexto, areaInteresse: '', triagem: TRIAGEM, dados: { ...dadosBase, ...dados },
  });
}
await guardaCv('7001', ['Maria Clara Souza', 'Experiência como recepcionista de clínica por quatro anos.'], { cep: '05422-010', cidade: 'São Paulo', uf: 'SP' }, 'Recepcionista', '2026-12-21T21:00:00.000Z');
await guardaCv('7002', ['Paulo Vendedor Teste', 'Experiência com vendas e atendimento ao público.'], { cep: '05422-010', cidade: 'São Paulo', uf: 'SP' }, 'Vendedor', '2026-12-21T21:02:00.000Z');
await guardaCv('7003', ['Carla Capao Redondo', 'Experiência como recepcionista em escritório.'], { cep: '05847-000', cidade: 'São Paulo', uf: 'SP' }, 'Recepcionista', '2026-12-20T21:04:00.000Z');
await guardaCv('7004', ['Juliana Sem Cep', 'Experiência com recepção e rotinas administrativas.'], { cep: '', cidade: 'São Paulo', uf: 'SP' }, 'Recepcionista', '2026-12-21T21:06:00.000Z');
await guardaCv('7005', ['Roberto Secreto', 'Experiência como recepcionista de hotel.'], { cep: '05422-010', cidade: 'São Paulo', uf: 'SP' }, 'Recepcionista', '2026-12-21T21:08:00.000Z');
await guardaCv('7007', ['Renata Antiga Teste', 'Experiência como recepcionista em consultório.'], { cep: '05422-010', cidade: 'São Paulo', uf: 'SP' }, 'Recepcionista', '2026-11-10T13:00:00.000Z');
// 7008 fica SEM meta de currículo e SEM data_hora: é o caso "sem data".

// ---------- importados pela Aline (diretoria) ----------
let r = await painel('importCurriculos', {
  token: tokAline,
  arquivos: [
    { nomeArquivo: 'cv-ana-imp.pdf', arquivoBase64: b64(pdfFake(['Ana Importada Teste', 'E-mail: ana@teste.com', 'WhatsApp: (11) 97654-0001', 'Nascimento: 10/05/1993', 'CEP: 01311-200', 'São Paulo - SP', 'Área pretendida: Administrativo', 'Experiência como recepcionista de clínica.'])) },
    { nomeArquivo: 'cv-bruno-imp.pdf', arquivoBase64: b64(pdfFake(['Bruno Motorista Teste', 'E-mail: bruno@teste.com', 'WhatsApp: (11) 97654-0002', 'Nascimento: 10/05/1990', 'CEP: 05422-010', 'São Paulo - SP', 'Atuação como motorista entregador em rotas urbanas.'])) },
    { nomeArquivo: 'cv-clara-imp.pdf', arquivoBase64: b64(pdfFake(['Clara Sem Cep Teste', 'E-mail: clara@teste.com', 'WhatsApp: (11) 97654-0003', 'Nascimento: 10/05/1995', 'São Paulo - SP', 'Área pretendida: Administrativo', 'Experiência como recepcionista em recepção de empresa.'])) },
    { nomeArquivo: 'cv-diego-imp.pdf', arquivoBase64: b64(pdfFake(['Diego Rio Teste', 'E-mail: diego@teste.com', 'WhatsApp: (21) 97654-0004', 'Nascimento: 10/05/1992', 'CEP: 20040-020', 'Rio de Janeiro - RJ', 'Área pretendida: Administrativo', 'Experiência como recepcionista de hotel.'])) },
  ],
});
check('importação dos 4 → IMP-0001..0004', r.status === 200
  && (r.data.resultados || []).map((x) => x.codigo).join(',') === 'IMP-0001,IMP-0002,IMP-0003,IMP-0004',
  `status=${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);

// ---------- portões e erros claros ----------
r = await painel('pesquisaAvancada', { cargo: 'recepcionista' });
check('sem sessão → 401', r.status === 401, `status=${r.status}`);
r = await painel('pesquisaAvancada', { token: tokDanilo });
check('nenhum filtro → 400 pedindo pelo menos um', r.status === 400 && /pelo menos um filtro/.test(r.data.error || ''), `status=${r.status} ${JSON.stringify(r.data)}`);
r = await painel('pesquisaAvancada', { token: tokDanilo, cargo: 'ab' });
check('cargo curto demais → 400', r.status === 400 && /3 letras/.test(r.data.error || ''), `status=${r.status}`);
r = await painel('pesquisaAvancada', { token: tokDanilo, celular: '123' });
check('celular curto demais → 400', r.status === 400, `status=${r.status}`);
r = await painel('pesquisaAvancada', { token: tokDanilo, codigo: 'XYZ' });
check('código fora do formato → 400', r.status === 400, `status=${r.status}`);
r = await painel('pesquisaAvancada', { token: tokDanilo, cep: '99999-000' });
check('CEP da vaga não localizado → 400', r.status === 400, `status=${r.status}`);
r = await painel('pesquisaAvancada', { token: tokDanilo, cep: '01311-200', raioKm: 0 });
check('raio 0 → 400', r.status === 400, `status=${r.status}`);
r = await painel('pesquisaAvancada', { token: tokDanilo, de: '2026-12-31', ate: '2026-12-01' });
check('período invertido (de > até) → 400', r.status === 400, `status=${r.status}`);

// ---------- combinação 1: cargo + área ----------
r = await painel('pesquisaAvancada', { token: tokAugusto, cargo: 'recepcionista', area: 'administrativo' });
check('cargo+área: 200, totalFiltrado 9 (os 5 participantes + 7005 do link, que o Augusto admin vê + IMP-0001, IMP-0003, IMP-0004)',
  r.status === 200 && r.data.totalFiltrado === 9
  && cods(r.data.itens).sort().join(',') === '7001,7003,7004,7005,7007,7008,IMP-0001,IMP-0003,IMP-0004',
  `status=${r.status} total=${r.data.totalFiltrado} itens=${JSON.stringify(cods(r.data.itens))}`);
check('cargo+área: NENHUM item carrega score (decisão de 30 dez, 10:19)',
  r.status === 200 && (r.data.itens || []).every((i) => !('scoreCandidato' in i)),
  JSON.stringify((r.data.itens || []).map((i) => Object.keys(i))));
check('cargo+área: na sessão do Augusto DESBLOQUEADA, arquivoBloqueado = false',
  r.status === 200 && r.data.arquivoBloqueado === false, `arquivoBloqueado=${r.data.arquivoBloqueado}`);
check('cargo+área: o 7002 (vendas) e o IMP-0002 (motorista) ficaram de fora',
  r.status === 200 && !cods(r.data.itens).some((c) => ['7002', 'IMP-0002'].includes(c)), JSON.stringify(cods(r.data.itens)));

// ---------- combinação 2: cargo + período ----------
r = await painel('pesquisaAvancada', { token: tokAugusto, cargo: 'recepcionista', de: '2026-12-01', ate: '2026-12-31' });
check('cargo+período dez: 7007 (novembro) fora com foraPeriodo ≥ 1; total 7',
  r.status === 200 && r.data.totalFiltrado === 7 && r.data.contadores.foraPeriodo >= 1
  && cods(r.data.itens).sort().join(',') === '7001,7003,7004,7005,IMP-0001,IMP-0003,IMP-0004',
  `status=${r.status} total=${r.data.totalFiltrado} fora=${r.data.contadores && r.data.contadores.foraPeriodo} itens=${JSON.stringify(cods(r.data.itens))}`);
check('cargo+período dez: 7008 (sem data) fora com semData ≥ 1',
  r.status === 200 && r.data.contadores.semData >= 1 && !cods(r.data.itens).includes('7008'),
  `semData=${r.data.contadores && r.data.contadores.semData}`);
r = await painel('pesquisaAvancada', { token: tokAugusto, cargo: 'recepcionista', de: '2026-11-01', ate: '2026-11-30' });
check('cargo+período nov: SÓ a 7007 (total 1) — importados de hoje fora do período',
  r.status === 200 && r.data.totalFiltrado === 1 && cods(r.data.itens).join(',') === '7007',
  `status=${r.status} total=${r.data.totalFiltrado} itens=${JSON.stringify(cods(r.data.itens))}`);
r = await painel('pesquisaAvancada', { token: tokAugusto, cargo: 'recepcionista' });
check('sem período: a 7008 (sem data) ENTRA (total 9) — sem data só fica de fora COM período',
  r.status === 200 && r.data.totalFiltrado === 9 && cods(r.data.itens).includes('7008'),
  `status=${r.status} total=${r.data.totalFiltrado}`);

// ---------- combinação 3: CEP + raio + cargo ----------
r = await painel('pesquisaAvancada', { token: tokAugusto, cep: '01311-200', raioKm: 10, cargo: 'recepcionista' });
check('CEP+raio+cargo: ordem = distância (IMP-0001, 7005, 7001, 7007) → cidade (IMP-0003, 7004); total 6',
  r.status === 200 && r.data.totalFiltrado === 6
  && cods(r.data.itens).join(',') === 'IMP-0001,7005,7001,7007,IMP-0003,7004',
  `status=${r.status} total=${r.data.totalFiltrado} itens=${JSON.stringify(cods(r.data.itens))}`);
check('CEP+raio+cargo: foraDoRaio = 2 (7003 Capão e IMP-0004 Rio) e foraLocalizacao = 1 (7008, sem localização nenhuma) — contados, não somem em silêncio',
  r.status === 200 && r.data.contadores.foraDoRaio === 2 && r.data.contadores.foraLocalizacao === 1,
  `fora=${r.data.contadores && r.data.contadores.foraDoRaio} foraLoc=${r.data.contadores && r.data.contadores.foraLocalizacao}`);
{
  const imp1 = (r.data.itens || []).find((i) => i.codigo === 'IMP-0001');
  const cid = (r.data.itens || []).find((i) => i.codigo === 'IMP-0003');
  check('CEP+raio+cargo: IMP-0001 com distanciaKm 0; IMP-0003 com viaFallback cidade',
    !!imp1 && imp1.distanciaKm === 0 && !!cid && cid.viaFallback === 'cidade',
    JSON.stringify({ imp1, cid }));
}
r = await painel('pesquisaAvancada', { token: tokAline, cep: '01311-200', raioKm: 10, cargo: 'recepcionista' });
check('separação por empresa + TRAVA DO ARQUIVO: a Aline acha o 7005 (autorizada no link), mas o Arquivo NÃO entra pra ela (não é o Augusto) — total 4, só participantes',
  r.status === 200 && r.data.totalFiltrado === 4 && cods(r.data.itens).includes('7005')
  && !cods(r.data.itens).some((c) => c.startsWith('IMP-')) && r.data.arquivoBloqueado === true,
  `status=${r.status} total=${r.data.totalFiltrado} itens=${JSON.stringify(cods(r.data.itens))} bloq=${r.data.arquivoBloqueado}`);
r = await painel('pesquisaAvancada', { token: tokAugusto, cep: '01311-200', cargo: 'recepcionista' });
check('CEP sem raio = qualquer distância: semLimite, 7003 e IMP-0004 entram medidos; total 8',
  r.status === 200 && r.data.semLimite === true && r.data.raioKm === null && r.data.totalFiltrado === 8
  && cods(r.data.itens).includes('7003') && cods(r.data.itens).includes('IMP-0004'),
  `status=${r.status} total=${r.data.totalFiltrado} itens=${JSON.stringify(cods(r.data.itens))}`);

// ---------- combinação 4: área + UF ----------
r = await painel('pesquisaAvancada', { token: tokAugusto, area: 'administrativo', uf: 'RJ' });
check('área+UF RJ: só o IMP-0004 (total 1)',
  r.status === 200 && r.data.totalFiltrado === 1 && cods(r.data.itens).join(',') === 'IMP-0004',
  `status=${r.status} total=${r.data.totalFiltrado} itens=${JSON.stringify(cods(r.data.itens))}`);
r = await painel('pesquisaAvancada', { token: tokAugusto, area: 'administrativo', cidade: 'rio de janeiro' });
check('área+cidade Rio: só o IMP-0004',
  r.status === 200 && r.data.totalFiltrado === 1 && cods(r.data.itens).join(',') === 'IMP-0004',
  `status=${r.status} itens=${JSON.stringify(cods(r.data.itens))}`);

// ---------- combinação 5: validação (só participante) ----------
r = await painel('pesquisaAvancada', { token: tokDanilo, cargo: 'recepcionista', validacao: 'validados' });
check('validados: SÓ a 7001 (celular validado) — nenhum importado entra',
  r.status === 200 && r.data.totalFiltrado === 1 && cods(r.data.itens).join(',') === '7001',
  `status=${r.status} total=${r.data.totalFiltrado} itens=${JSON.stringify(cods(r.data.itens))}`);
r = await painel('pesquisaAvancada', { token: tokDanilo, cargo: 'recepcionista', validacao: 'nao-validados' });
check('não-validados: 7003, 7004, 7007, 7008 — sem a 7001 e sem importados',
  r.status === 200 && r.data.totalFiltrado === 4
  && cods(r.data.itens).sort().join(',') === '7003,7004,7007,7008',
  `status=${r.status} total=${r.data.totalFiltrado} itens=${JSON.stringify(cods(r.data.itens))}`);

// ---------- nome, celular, código, status ----------
r = await painel('pesquisaAvancada', { token: tokAugusto, nome: 'clara' });
check('nome "clara": 7001 (Maria Clara) + IMP-0003 (Clara Sem Cep)',
  r.status === 200 && cods(r.data.itens).sort().join(',') === '7001,IMP-0003',
  `status=${r.status} itens=${JSON.stringify(cods(r.data.itens))}`);
r = await painel('pesquisaAvancada', { token: tokDanilo, celular: '(11) 98765-0002' });
check('celular exato (com máscara): só o 7002',
  r.status === 200 && cods(r.data.itens).join(',') === '7002',
  `status=${r.status} itens=${JSON.stringify(cods(r.data.itens))}`);
r = await painel('pesquisaAvancada', { token: tokDanilo, codigo: '7003' });
check('código do participante: só o 7003',
  r.status === 200 && cods(r.data.itens).join(',') === '7003',
  `status=${r.status} itens=${JSON.stringify(cods(r.data.itens))}`);
r = await painel('pesquisaAvancada', { token: tokAugusto, codigo: 'IMP-0002' });
check('código IMP-0002: só ele', r.status === 200 && cods(r.data.itens).join(',') === 'IMP-0002',
  `status=${r.status} itens=${JSON.stringify(cods(r.data.itens))}`);
r = await painel('pesquisaAvancada', { token: tokAugusto, codigo: '2' });
check('código "2" (número do importado): só o IMP-0002',
  r.status === 200 && cods(r.data.itens).join(',') === 'IMP-0002',
  `status=${r.status} itens=${JSON.stringify(cods(r.data.itens))}`);
{
  // A triagem real das fixtures pode deixar algum importado amarelo:
  // o que se prova é a CONSISTÊNCIA do filtro — a soma dos status
  // fecha no total sem filtro e cada busca só traz o seu status
  // ('foto' cobre foto+não-lido, como na Etapa 86).
  const totais = {};
  for (const st of ['verde', 'amarelo', 'orientar', 'foto']) {
    const rs = await painel('pesquisaAvancada', { token: tokAugusto, cargo: 'recepcionista', status: st });
    totais[st] = rs.data.totalFiltrado;
    check(`status ${st}: todos os itens devolvidos têm esse status (foto cobre nao-lido)`,
      rs.status === 200 && (rs.data.itens || []).every((i) => st === 'foto' ? (i.status === 'foto' || i.status === 'nao-lido') : i.status === st),
      `status=${rs.status} itens=${JSON.stringify((rs.data.itens || []).map((i) => i.status))}`);
  }
  check('status: a soma dos 4 status fecha no total sem filtro (9) menos a 7008, que NÃO tem currículo = sem status, fora de todos os baldes',
    totais.verde + totais.amarelo + totais.orientar + totais.foto === 8, JSON.stringify(totais));
}
r = await painel('pesquisaAvancada', { token: tokDanilo, cargo: 'astronauta' });
check('combinação sem casamento: 200 com total 0 (não é erro)',
  r.status === 200 && r.data.totalFiltrado === 0,
  `status=${r.status} total=${r.data.totalFiltrado}`);

// ---------- paginação no servidor (sem CEP) ----------
r = await painel('pesquisaAvancada', { token: tokAugusto, cargo: 'recepcionista', porPagina: 2, pagina: 1 });
check('paginação p1 (2/pág): 2 itens, temMais, totalFiltrado null (caminhada parou cedo)',
  r.status === 200 && (r.data.itens || []).length === 2 && r.data.temMais === true && r.data.totalFiltrado === null,
  `status=${r.status} n=${(r.data.itens || []).length} temMais=${r.data.temMais} total=${r.data.totalFiltrado}`);
const p1 = cods(r.data.itens).join(',');
r = await painel('pesquisaAvancada', { token: tokAugusto, cargo: 'recepcionista', porPagina: 2, pagina: 5 });
check('paginação p5 (2/pág): a última é a 7008 (sem data, tsOrd 0) e o total exato fecha em 9',
  r.status === 200 && cods(r.data.itens).join(',') === '7008' && r.data.totalFiltrado === 9 && r.data.temMais === false,
  `status=${r.status} itens=${JSON.stringify(cods(r.data.itens))} total=${r.data.totalFiltrado} temMais=${r.data.temMais}`);
check('paginação: a página 1 começa pelos importados de hoje (mais recentes)',
  p1.startsWith('IMP-'), `p1=${p1}`);

// ---------- buscar NÃO registra consulta ----------
r = await painel('lookupParticipant', { token: tokDanilo, codigo: '7001' });
check('depois de TODAS as pesquisas avançadas + UMA abertura, o "quem viu" do 7001 tem 1 abertura do Danilo',
  r.status === 200 && (r.data.cross?.consultations || []).filter((c) => c.meu).length === 1,
  `status=${r.status} consultations=${JSON.stringify(r.data.cross?.consultations)}`);

// ---------- TRAVA DO ARQUIVO DE CURRÍCULOS (30 dez 2026, 10:27) ----------
// Só o Augusto com a sessão DESBLOQUEADA cruza com o Arquivo.
// Qualquer outra sessão: a busca cobre só os recepcionados, a
// caminhada do Arquivo nem roda (examinadosImp = 0) e a resposta
// marca arquivoBloqueado pra tela avisar "em manutenção".
r = await painel('pesquisaAvancada', { token: tokDanilo, cargo: 'recepcionista' });
check('TRAVA: recrutador comum (Danilo) — só participantes (5), nenhum IMP, arquivoBloqueado, examinadosImp 0',
  r.status === 200 && r.data.totalFiltrado === 5 && r.data.arquivoBloqueado === true
  && r.data.contadores.examinadosImp === 0
  && cods(r.data.itens).sort().join(',') === '7001,7003,7004,7007,7008',
  `status=${r.status} total=${r.data.totalFiltrado} bloq=${r.data.arquivoBloqueado} exam=${r.data.contadores && r.data.contadores.examinadosImp} itens=${JSON.stringify(cods(r.data.itens))}`);
r = await painel('pesquisaAvancada', { token: tokAline, cargo: 'recepcionista' });
check('TRAVA: diretoria desbloqueada de OUTRA pessoa (Aline) também NÃO abre o Arquivo — é só o Augusto',
  r.status === 200 && r.data.arquivoBloqueado === true && !cods(r.data.itens).some((c) => c.startsWith('IMP-')),
  `status=${r.status} bloq=${r.data.arquivoBloqueado} itens=${JSON.stringify(cods(r.data.itens))}`);
r = await painel('pesquisaAvancada', { token: tokAugustoTravado, cargo: 'recepcionista' });
check('TRAVA: o Augusto SEM o desbloqueio da 2ª senha também fica de fora do Arquivo',
  r.status === 200 && r.data.arquivoBloqueado === true && !cods(r.data.itens).some((c) => c.startsWith('IMP-')),
  `status=${r.status} bloq=${r.data.arquivoBloqueado} itens=${JSON.stringify(cods(r.data.itens))}`);
r = await painel('pesquisaAvancada', { token: tokDanilo, cep: '01311-200', raioKm: 10, cargo: 'recepcionista' });
check('TRAVA com CEP: Danilo acha só participantes (7001, 7007 medidos + 7004 pela cidade; total 3) e foraDoRaio conta só participante (7003)',
  r.status === 200 && r.data.totalFiltrado === 3 && r.data.arquivoBloqueado === true
  && cods(r.data.itens).sort().join(',') === '7001,7004,7007' && r.data.contadores.foraDoRaio === 1,
  `status=${r.status} total=${r.data.totalFiltrado} fora=${r.data.contadores && r.data.contadores.foraDoRaio} itens=${JSON.stringify(cods(r.data.itens))}`);

// ---------- sanidade: as buscas simples de sempre ----------
r = await painel('buscarPorCargo', { token: tokDanilo, cargo: 'recepcionista' });
check('buscarPorCargo de sempre segue viva (acha a participante 7001)',
  r.status === 200 && (r.data.participantes || []).some((i) => i.codigo === '7001'),
  `status=${r.status} ${JSON.stringify(r.data).slice(0, 160)}`);
r = await painel('listCurriculosImportados', { token: tokAugusto, pagina: 1, porPagina: 10 });
check('listCurriculosImportados (Etapa 86) segue viva na sessão do Augusto: 4 no Arquivo',
  r.status === 200 && r.data.totalFiltrado === 4,
  `status=${r.status} total=${r.data.totalFiltrado}`);

// ---------- RETESTE DO CANDIDATO (1): ÁREA OBRIGATÓRIA ----------
async function confirmar(celular) {
  const r1 = await area('solicitarConfirmacao', { celular });
  if (r1.status !== 200) throw new Error(`solicitarConfirmacao ${celular}: ${r1.status} ${JSON.stringify(r1.data)}`);
  const r2 = await area('confirmarCodigo', { celular, codigo: enviados.get(celular) });
  if (r2.status !== 200) throw new Error(`confirmarCodigo ${celular}: ${r2.status}`);
  return r2.data.token;
}
async function estagiar(nomeArquivo, buf) {
  const rr = await area('estagiarCurriculo', { nomeArquivo, arquivoBase64: b64(buf) });
  if (rr.status !== 200) throw new Error(`estagiar ${nomeArquivo}: ${rr.status} ${JSON.stringify(rr.data)}`);
  return rr.data.stagedToken;
}
const CV_AREA = ['Area Obrigatoria Teste', 'E-mail: area@teste.com', 'WhatsApp: (11) 96666-0001', 'Nascimento: 10/05/1994', 'CEP: 01311-200', 'São Paulo - SP', 'Experiência com atendimento ao público.'];
{
  const staged = await estagiar('cv-area.pdf', pdfFake(CV_AREA));
  let rr = await area('concluirEnvio', { stagedToken: staged, celular: '11966660001', destinos: { vaga: { texto: 'Recepcionista' } } });
  check('RETESTE ÁREA (vaga): concluirEnvio SEM área → 400 falando da área',
    rr.status === 400 && /área/i.test(rr.data.error || ''), `status=${rr.status} ${JSON.stringify(rr.data)}`);
  rr = await area('concluirEnvio', { stagedToken: staged, celular: '11966660001', destinos: { banco: {} } });
  check('RETESTE ÁREA (banco): concluirEnvio SEM área → 400 falando da área',
    rr.status === 400 && /área/i.test(rr.data.error || ''), `status=${rr.status} ${JSON.stringify(rr.data)}`);
  rr = await painel('buscarPorCelular', { token: tokDanilo, celular: '11966660001' });
  check('RETESTE ÁREA: NENHUM registro nasceu das tentativas sem área (celular não achado)',
    rr.status === 404 || (rr.data.participants || []).length === 0,
    `status=${rr.status} ${JSON.stringify(rr.data).slice(0, 160)}`);
  rr = await area('concluirEnvio', { stagedToken: staged, celular: '11966660001', nome: 'Area Obrigatoria Teste', destinos: { vaga: { texto: 'Recepcionista', area: 'Administrativo' } } });
  check('RETESTE ÁREA (controle positivo): COM área o envio conclui e o código nasce',
    rr.status === 200 && /^\d+$/.test(String(rr.data.codigo || '')), `status=${rr.status} ${JSON.stringify(rr.data).slice(0, 160)}`);
  const codigoArea = String(rr.data.codigo || '');
  // enviarCurriculo (Área do Participante) pro Banco sem área → 400
  // (sessão do participante que o controle positivo acabou de criar)
  const tokSess = await confirmar('11966660001');
  rr = await area('enviarCurriculo', { token: tokSess, codigo: codigoArea, caminho: 'banco', nomeArquivo: 'cv-area2.pdf', arquivoBase64: b64(pdfFake(CV_AREA)) });
  check('RETESTE ÁREA (enviarCurriculo banco): sem área de interesse → 400',
    rr.status === 400 && /área/i.test(rr.data.error || ''), `status=${rr.status} ${JSON.stringify(rr.data)}`);
}

// ---------- tela: estrutura (texto) ----------
{
  const html = htmlPainel;
  const apiJs = readFileSync(new URL('../api/panel.js', import.meta.url), 'utf8');
  check('servidor: a ação pesquisaAvancada existe (e as de sempre também)',
    apiJs.includes("case 'pesquisaAvancada'") && apiJs.includes("case 'buscarCepCargo'") && apiJs.includes("case 'listCurriculosImportados'"));
  check('servidor: a ação NÃO devolve scoreCandidato em item nenhum',
    !/pesquisaAvancada[\s\S]{0,200}scoreCandidato: scoreP/.test(apiJs));
  const iConsulta = html.indexOf('id="aba-consulta"');
  const iProx = html.indexOf('data-colchete-consulta="proximidade"');
  const iAv = html.indexOf('<div class="cons-colchete col-ambar" data-colchete-consulta="avancada">'); // ETAPA 91: o seletor CSS da nova cara mora no <head> — a âncora é a div inteira
  const iPart = html.indexOf('<h2>Participantes</h2>');
  check('tela: colchete da Pesquisa avançada dentro da Consultar, depois do de proximidade e antes de Participantes',
    iConsulta > -1 && iProx > iConsulta && iAv > iProx && iPart > iAv,
    `consulta=${iConsulta} prox=${iProx} av=${iAv} part=${iPart}`);
  check('tela: colchete âmbar com o nome PESQUISA AVANÇADA e a classe do padrão (cons-colchete)',
    html.includes('cons-colchete col-ambar') && html.includes('🔎 PESQUISA AVANÇADA'));
  const ids = ['av-cargo', 'av-area', 'av-nome', 'av-celular', 'av-codigo', 'av-cidade', 'av-uf', 'av-status', 'av-validacao', 'av-de', 'av-ate', 'av-cep', 'av-raio', 'btn-avancada', 'btn-avancada-limpar', 'avancada-erro', 'avancada-resultado'];
  check('tela: todos os campos/botões/resultados da avançada existem UMA vez cada',
    ids.every((id) => (html.match(new RegExp(`id="${id}"`, 'g')) || []).length === 1),
    ids.map((id) => `${id}:${(html.match(new RegExp(`id="${id}"`, 'g')) || []).length}`).join(' '));
  const iCorpoAv = html.indexOf('cons-colchete-corpo', iAv);
  const iResultado = html.indexOf('id="avancada-resultado"');
  const iBtnLimpar = html.indexOf('id="btn-avancada-limpar"');
  check('tela: resultados FORA do corpo do colchete (padrão das Etapas 73/86)',
    iCorpoAv > -1 && iBtnLimpar > iCorpoAv && iResultado > iBtnLimpar,
    `corpo=${iCorpoAv} limpar=${iBtnLimpar} resultado=${iResultado}`);
  check('tela: microfones nos campos de texto/dígitos da avançada (padrão da Etapa 61)',
    ['av-cargo', 'av-area', 'av-nome', 'av-cidade'].every((id) => html.includes(`criarMic(document.getElementById('${id}'), 'texto')`))
    && ['av-celular', 'av-codigo', 'av-cep'].every((id) => html.includes(`criarMic(document.getElementById('${id}'), 'digitos')`)));
  check('tela: a busca chama a ação nova e pagina pelo PAG81.montarServidor',
    html.includes("api('pesquisaAvancada'") && html.includes("PAG81.montarServidor('avancada'") && html.includes("PAG81.registrar('avancada'"));
  const corpoAvItem = html.slice(html.indexOf('function avancadaItemHtml'), html.indexOf('let avancadaSeq'));
  check('tela: os cartões da avançada NÃO usam os helpers de score (sem número de score)',
    corpoAvItem.length > 100 && !corpoAvItem.includes('scoreColunaHtml') && !corpoAvItem.includes('scoreResumoHtml'),
    `trecho=${corpoAvItem.length}`);
  check('tela: nome novo da base nos textos da avançada — "Arquivo de Currículos", nunca "Importado" (renomeação de 30 dez, 10:25)',
    corpoAvItem.includes('📥 Arquivo de Currículos') && !corpoAvItem.includes('📥 Importado')
    && html.includes('no <strong>Arquivo de Currículos</strong> ao mesmo tempo')
    && html.includes('Entrou no Arquivo de Currículos em'),
    '');
  // A frente que remove o score bumpou o painel pra 89.0 DURANTE
  // esta etapa (coordenação de 30 dez, 10:19): o que se prova aqui é
  // página e versao.json BATENDO, em versão ≥ 88.0 (a desta etapa).
  const vJson = JSON.parse(readFileSync(new URL('../painel/versao.json', import.meta.url), 'utf8')).versao;
  check('versão do painel: página e versao.json batem, ≥ 88.0',
    html.includes(`var VERSAO_PAINEL = '${vJson}'`) && parseFloat(vJson) >= 88.0,
    `versao.json=${vJson}`);
}

// ---------- tela do painel: comportamento (navegador, API simulada) ----------
{
  const respAv = {
    ok: true, avancada: true,
    filtros: { cargo: 'recepcionista', area: '', nome: '', celular: '', codigo: '', uf: '', cidade: '', status: '', validacao: '', de: '', ate: '' },
    cepVaga: '01311-200', raioKm: 10, semLimite: false, semCep: false, vagaCidade: 'São Paulo', vagaUf: 'SP',
    itens: [
      { origem: 'recepcionado', codigo: '7001', nome: 'Maria Clara Souza', celular: '11987654321', cep: '05422-010', cidade: 'São Paulo', uf: 'SP', status: 'verde', rotulo: '🟢 Em ordem', faltantes: [], sensiveis: [], caminho: 'vaga', vagaTexto: 'Recepcionista', areaInteresse: 'Administrativo', area: 'Administrativo', vaga: 'Recepcionista', nomeArquivo: 'cv.pdf', tipo: 'pdf', enviadoEm: '2026-12-21T21:00:00.000Z', dataRef: '2026-12-21', distanciaKm: 3.3, myFolders: [] },
      { origem: 'importado', id: 'imp-x', codigo: 'IMP-0001', nome: 'Ana Importada Teste', celular: '11976540001', cep: '01311-200', cidade: 'São Paulo', uf: 'SP', status: 'verde', rotulo: '🟢 Em ordem', faltantes: [], sensiveis: [], nomeArquivo: 'cv-imp.pdf', tipo: 'pdf', importadoEm: '2026-12-30T12:00:00.000Z', dataRef: '2026-12-30', distanciaKm: 0, areasIndicadas: ['Administrativo'], myFoldersImp: [] },
    ],
    totalFiltrado: 2, temMais: false, pagina: 1, totalPaginas: 1,
    contadores: { examinadosImp: 4, foraDoRaio: 1, foraLocalizacao: 0, semData: 0, foraPeriodo: 0, limiteAtingido: false },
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
      if (a === 'resumoInicio') return R({ ok: true, contadores: { novos: 0, emAnalise: 0, entrevistas: 0, pendencias: 0, importados: 0 }, fila: [], filaTotal: 0 });
      if (a === 'listParticipants') return R({ ok: true, completos: [], outros: [], soParticiparam: [], soParticiparamTotal: 0 });
      if (a === 'pesquisaAvancada') { window.__ultimaAvancada = body; return R(resp); }
      return R({ ok: true });
    };
  }, respAv);
  await page.goto('file://' + new URL('../painel/index.html', import.meta.url).pathname, { waitUntil: 'load' });
  await new Promise((res) => setTimeout(res, 500));
  await page.type('#usuario', 'augusto');
  await page.type('#senha', '000000');
  await page.click('#btn-entrar');
  await new Promise((res) => setTimeout(res, 900));
  await page.evaluate(() => { document.querySelector('button[data-aba="consulta"]').click(); });
  await new Promise((res) => setTimeout(res, 300));
  const v = await page.evaluate(() => {
    const out = {};
    const col = document.querySelector('[data-colchete-consulta="avancada"]');
    out.existe = Boolean(col);
    out.recolhido = !!col && !col.classList.contains('aberto');
    out.campoEscondido = document.getElementById('av-cargo').offsetParent === null;
    out.titulo = col ? col.querySelector('.cons-colchete-btn').textContent : '';
    out.semRolagem = document.documentElement.scrollWidth <= 392;
    return out;
  });
  check('navegador 390px: colchete da Pesquisa avançada na Consultar, RECOLHIDO ao entrar, sem rolagem horizontal',
    v.existe && v.recolhido && v.campoEscondido && v.titulo.includes('PESQUISA AVANÇADA') && v.semRolagem, JSON.stringify(v));
  await page.click('[data-colchete-consulta="avancada"] .cons-colchete-btn');
  await new Promise((res) => setTimeout(res, 300));
  // ETAPA 91: os campos só aparecem com o critério ligado no chip
  await page.click('[data-crit91="profissao"]');
  await page.click('[data-crit91="cep"]');
  await new Promise((res) => setTimeout(res, 150));
  await page.type('#av-cargo', 'recepcionista');
  await page.type('#av-cep', '01311-200');
  await page.type('#av-raio', '10');
  await page.click('#btn-avancada');
  await new Promise((res) => setTimeout(res, 700));
  const busca = await page.evaluate(() => ({
    corpo: window.__ultimaAvancada || null,
    resultado: document.getElementById('avancada-resultado').innerHTML,
  }));
  check('navegador: Pesquisar manda cargo+CEP+raio juntos para pesquisaAvancada',
    busca.corpo && busca.corpo.cargo === 'recepcionista' && busca.corpo.cep === '01311-200' && String(busca.corpo.raioKm) === '10',
    JSON.stringify(busca.corpo));
  check('navegador: o resultado desenha os dois cartões (recepcionado + importado) com distância e o aviso de fora do raio',
    busca.resultado.includes('Maria Clara Souza') && busca.resultado.includes('Ana Importada Teste')
    && busca.resultado.includes('3,3 km') && busca.resultado.includes('fora da distância'),
    busca.resultado.slice(0, 300));
  check('navegador: o resultado NÃO mostra número de score em lugar nenhum',
    !/score-caixa|score-num|Nota do score/i.test(busca.resultado), busca.resultado.slice(0, 300));
  // ETAPA 91: depois de pesquisar, o colchete recolhe — o Limpar visível é o de baixo dos resultados
  await page.click('#btn-avancada-limpar2');
  await new Promise((res) => setTimeout(res, 200));
  const limpo = await page.evaluate(() => ({
    cargo: document.getElementById('av-cargo').value, cep: document.getElementById('av-cep').value,
    resultado: document.getElementById('avancada-resultado').innerHTML,
  }));
  check('navegador: Limpar filtros esvazia os campos e o resultado', limpo.cargo === '' && limpo.cep === '' && limpo.resultado === '', JSON.stringify(limpo));
  await browser.close();
}

// ---------- RETESTE DO CANDIDATO (2): PREENCHIMENTO AUTOMÁTICO ----------
{
  const dirTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'etapa88-'));
  const arqCv = path.join(dirTmp, 'cv-preenche.pdf');
  fs.writeFileSync(arqCv, pdfFake([
    'Juliana Amostra Teste', 'E-mail: juliana.teste@exemplo.com',
    'WhatsApp: (11) 91111-2222', 'Nascimento: 10/05/1995',
    'CEP: 01311-200', 'São Paulo - SP',
    'Objetivo: Recepcionista',
    'Experiência com recepção e atendimento ao público.',
  ]));
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 780 });
  await page.goto(`${base}/participante/?ir=enviar`, { waitUntil: 'load' });
  await page.waitForSelector('#env-nome', { timeout: 15000 });
  await new Promise((res) => setTimeout(res, 500));
  // o candidato digita o nome DELE primeiro (diferente do nome do CV)
  await page.type('#env-nome', 'Nome Digitado Pela Pessoa');
  const input = await page.$('#env-arquivo');
  await input.uploadFile(arqCv);
  // espera o anexo ser lido ("Currículo anexado") e a leitura
  // preencher os campos (caixa de sugestões visível)
  await page.waitForFunction(() => (document.getElementById('env-cv-resumo') || {}).textContent.includes('Currículo anexado'), { timeout: 20000, polling: 200 }).catch(() => {});
  await page.waitForFunction(() => {
    const b = document.getElementById('env-sugestoes');
    return b && !b.classList.contains('escondido') && b.textContent.includes('preenchi');
  }, { timeout: 20000 }).catch(() => {});
  const v = await page.evaluate(() => ({
    nome: document.getElementById('env-nome').value,
    celular: document.getElementById('env-celular').value,
    area: document.getElementById('env-area').value,
    sugestoes: (document.getElementById('env-sugestoes') || {}).textContent || '',
  }));
  check('RETESTE PREENCHIMENTO: o nome DIGITADO antes do anexo NÃO foi apagado nem trocado pelo do currículo',
    v.nome === 'Nome Digitado Pela Pessoa', JSON.stringify(v));
  check('RETESTE PREENCHIMENTO: o WhatsApp VAZIO foi preenchido com o número lido do currículo',
    v.celular.replace(/\D/g, '') === '11911112222', JSON.stringify(v));
  check('RETESTE PREENCHIMENTO: a área vazia foi preenchida pela profissão lida (Objetivo: Recepcionista → família "Recepção") e a caixa avisou',
    v.area === 'Recepção' && /preenchi/.test(v.sugestoes), JSON.stringify(v));
  await browser.close();
}

// ---------- ESCALA: 60 mil importados no KV local ----------
{
  // Clona o formato de uma meta real importada acima e semeia a
  // série IMP-0005..IMP-60004 direto no mapa do KV local.
  const kv = globalThis.__panelLocalKv;
  let modelo = null;
  for (const [k, it] of kv.entries()) {
    if (k.startsWith('curriculo:imp:') || k.startsWith('panel:cvimpmeta:')) { modelo = JSON.parse(it.value); break; }
  }
  check('escala: meta-modelo de importado encontrada para clonar', !!modelo, '');
  if (modelo) {
    const TOTAL = 60004;
    const idx = kv.get('panel:cvimp:index') || { __set: true, members: new Set(), exp: null };
    for (let seq = 5; seq <= TOTAL; seq++) {
      const cod = `IMP-${String(seq).padStart(4, '0')}`;
      const id = `bulk-${seq}`;
      const meta = {
        ...modelo, id, codigo: cod,
        nomeArquivo: `bulk-${seq}.pdf`,
        importadoEm: '2026-12-29T12:00:00.000Z', guardadoEm: '2026-12-29T12:00:00.000Z',
        textoBusca: 'experiencia em logistica e transporte de cargas',
        dados: { nome: `Bulk Teste ${seq}`, celular: `1190000${String(seq).padStart(4, '0')}`.slice(0, 11), email: '', cep: '01311-200', cidade: 'São Paulo', uf: 'SP' },
        score: null,
      };
      kv.set(`panel:cvimp:bycode:${cod}`, { value: id, exp: null });
      kv.set(`panel:cvimpmeta:${id}`, { value: JSON.stringify(meta), exp: null });
      idx.members.add(id);
    }
    kv.set('panel:cvimp:index', idx);
    kv.set('panel:cvimp:seq', { value: String(TOTAL), exp: null });

    let t0 = Date.now();
    r = await painel('pesquisaAvancada', { token: tokAugusto, cargo: 'recepcionista', porPagina: 10, pagina: 1 });
    const msSeletiva = Date.now() - t0;
    // Os 9 que casam (6 participantes + 3 importados) cabem na página
    // 1: a caminhada varre a série inteira atrás deles (60.004
    // examinados) e o total exato fecha — sem página 2.
    check(`escala 60 mil: busca seletiva sem CEP responde a página 1 inteira (10 que casam, total exato) — ${msSeletiva} ms`,
      r.status === 200 && (r.data.itens || []).length === 10 && r.data.totalFiltrado === 10 && r.data.temMais === false,
      `status=${r.status} n=${(r.data.itens || []).length} total=${r.data.totalFiltrado} temMais=${r.data.temMais} ms=${msSeletiva}`);
    console.log(`TEMPO escala/seletiva sem CEP: ${msSeletiva} ms (examinadosImp=${r.data.contadores && r.data.contadores.examinadosImp})`);

    t0 = Date.now();
    r = await painel('pesquisaAvancada', { token: tokAugusto, cargo: 'logistica', cep: '01311-200', raioKm: 10, porPagina: 10, pagina: 1 });
    const msCompleta = Date.now() - t0;
    check(`escala 60 mil: varredura completa com CEP (60 mil casando, ordena por distância) responde — ${msCompleta} ms`,
      r.status === 200 && r.data.totalFiltrado >= 60000 && (r.data.itens || []).length === 10,
      `status=${r.status} total=${r.data.totalFiltrado} ms=${msCompleta}`);
    console.log(`TEMPO escala/varredura completa com CEP: ${msCompleta} ms (examinadosImp=${r.data.contadores && r.data.contadores.examinadosImp})`);
    check('escala: os tempos ficam MUITO abaixo do travamento antigo (limite generoso de 60 s no ambiente local)',
      msSeletiva < 60000 && msCompleta < 60000, `seletiva=${msSeletiva} completa=${msCompleta}`);
  }
}

console.log(`\n${pass} PASS · ${fail} FAIL`);
server.close();
process.exit(fail ? 1 : 0);
