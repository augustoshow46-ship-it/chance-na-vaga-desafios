// Teste LOCAL da ETAPA 87 — PARTICIPAÇÃO NAS ATIVIDADES + BLOCO DE
// ÁREA no cartão do candidato (ordem do Augusto, 30 dez 2026 +
// refino das 10:07): o painel mostra, com selo de cor e discriminado
// por atividade, se o candidato participou ou não do (1) Desafio das
// Profissões e da (2) Simulação de Entrevista. Os selos são
// BINÁRIOS e simples (participou × sem participação registrada,
// verde × cinza) — NADA de pontos/vezes/data no selo, pra não ter
// cara de score. A fonte é o histórico REAL do código
// (panel:participations:<codigo>); quem só brincou sem se
// identificar não grava nada — ausência de registro NÃO é prova de
// que nunca participou. E o BLOCO DE ÁREA (areaInfo): pretendida ×
// experiência real (Áreas Indicadas) × últimas empresas COM período
// quando o currículo traz × anotação de DESENCONTRO em âmbar.
// E o vínculo daqui pra frente: participante IDENTIFICADO/VALIDADO
// (sessão da Área viva) que conclui Desafio ou Simulação fica marcado
// no histórico dele (ação registrarParticipacaoIdentificada); sem
// sessão, nada é gravado. TUDO fictício, KV em memória.
// Rode: node test/teste-atividades-cartao.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

process.env.PANEL_LOCAL_KV = '1';
process.env['PANEL_' + 'API_KEY'] = ['chave', 'local', 'teste'].join('-');

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}

const aqui = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(aqui, '..');

/* ---------- 0) fontes: versões, selos e o gancho do candidato ---------- */
const painelHtml = fs.readFileSync(path.join(RAIZ, 'painel', 'index.html'), 'utf8');
const versaoJson = JSON.parse(fs.readFileSync(path.join(RAIZ, 'painel', 'versao.json'), 'utf8'));
check('F1: painel 94.5 na página e no versao.json',
  painelHtml.includes("var VERSAO_PAINEL = '94.5'") && versaoJson.versao === '94.5');
check('F2: selos de atividade no front (CSS verde forte + cinza, bloco no cartão)',
  painelHtml.includes('.selo-ativ.verde{background:#00913f') && painelHtml.includes('.selo-ativ.cinza')
  && painelHtml.includes('function atividadesHtml(') && painelHtml.includes('${atividadesHtml(p.atividades)}')
  && painelHtml.includes('sem participação registrada'));
const srcAtiv = painelHtml.slice(painelHtml.indexOf('function atividadesHtml('), painelHtml.indexOf('function areaBoxHtml('));
check('F2b: selo BINÁRIO — a função do selo não conhece pontuação nem vezes (sem cara de score)',
  !srcAtiv.includes('pontuacao') && !srcAtiv.includes('vezes') && !srcAtiv.includes('ultimaEm'));
check('F2c: bloco de área no front (função, CSS âmbar do desencontro, nos DOIS cartões)',
  painelHtml.includes('function areaBoxHtml(') && painelHtml.includes('.area-desencontro')
  && painelHtml.includes('${areaBoxHtml(ctx.areaInfo, { vaga: vagaEnvio99 })}') && painelHtml.includes('${areaBoxHtml(m.areaInfo)}')
  && painelHtml.includes('scoreExplicaHtml(ctx.score, ctx.areaInfo)'));
const fontePanel87 = fs.readFileSync(path.join(RAIZ, 'api', 'panel.js'), 'utf8');
check('F2d: servidor monta o areaInfo (pretendida × indicadas × empresas com período × desencontro)',
  fontePanel87.includes('function montarAreaInfo(') && fontePanel87.includes('function anotacaoDesencontro(')
  && fontePanel87.includes('areaInfo: montarAreaInfo(') && fontePanel87.includes('extrairEmpresasRecentes('));
// Render de verdade das duas funções do cartão (extraídas da página):
const trechoFn = (ini, fim) => painelHtml.slice(painelHtml.indexOf(ini), painelHtml.indexOf(fim, painelHtml.indexOf(ini)));
const { atividadesHtml: ativFn, areaBoxHtml: areaFn } = new Function('esc',
  `${trechoFn('function atividadesHtml(', 'function areaBoxHtml(')}\n${trechoFn('function areaBoxHtml(', 'function montarCartaoLeve(')}\nreturn { atividadesHtml, areaBoxHtml };`)(
  (s) => String(s == null ? '' : s));
const seloHtml = ativFn({ desafio: { participou: true, vezes: 2, pontuacao: '2184', ultimaEm: '28/12/2026' }, simulacao: null });
check('F2e: selo renderizado é binário — participou verde × cinza, SEM ponto/data/vezes',
  seloHtml.includes('Desafio das Profissões: <strong>participou</strong>') && seloHtml.includes('Simulação de entrevista: sem participação registrada')
  && !seloHtml.includes('2184') && !seloHtml.includes('pts') && !seloHtml.includes('participações'), seloHtml);
const boxHtml = areaFn({ pretendida: 'Auxiliar Administrativo', areasIndicadas: [{ area: 'Vendas', relacionadas: [] }], empresasRecentes: [{ nome: 'Loja Exemplo', entrada: '03/2024', saida: '11/2026' }, { nome: 'Sem Data SA', entrada: null, saida: null }], ultimasEmpresas: [], desencontro: 'Desencontro: busca Auxiliar Administrativo, mas a experiência recente do currículo é em Vendas.' });
check('F2f: bloco de área renderiza pretendida × experiência × empresa COM datas × desencontro; empresa sem data vai sem período',
  boxHtml.includes('Área de interesse (do currículo): <strong>Auxiliar Administrativo</strong>') && boxHtml.includes('Área profissional (do currículo): <strong>Vendas</strong>')
  && boxHtml.includes('Loja Exemplo (03/2024 – 11/2026)') && boxHtml.includes('Sem Data SA') && !boxHtml.includes('Sem Data SA (')
  && boxHtml.includes('area-desencontro') && boxHtml.includes('Desencontro:'), boxHtml);
check('F2g: bloco de área some quando não há nada pra mostrar', areaFn(null) === '' && areaFn({ pretendida: '', areasIndicadas: [], empresasRecentes: [], ultimasEmpresas: [], desencontro: null }) === '');
const versaoCand = JSON.parse(fs.readFileSync(path.join(RAIZ, 'versao-candidato.json'), 'utf8'));
check('F3: candidato 1.19 no versao-candidato.json (pino atualizado na Etapa 98)', versaoCand.versao === '1.19', JSON.stringify(versaoCand));
const profHtml = fs.readFileSync(path.join(RAIZ, 'desafios', 'profissoes.html'), 'utf8');
check('F4: página do Desafio com o gancho do identificado (part_token + ação nova, silencioso)',
  profHtml.includes('registrarParticipacaoIdentificada') && profHtml.includes("localStorage.getItem('part_token')")
  && profHtml.includes("var VERSAO_CANDIDATO = '1.19';"));
const fontePanel = fs.readFileSync(path.join(RAIZ, 'api', 'panel.js'), 'utf8');
check('F5: servidor do painel resume as atividades do histórico real',
  fontePanel.includes('function resumirAtividades(') && fontePanel.includes('atividades: resumirAtividades('));
const fontePart = fs.readFileSync(path.join(RAIZ, 'api', 'participante.js'), 'utf8');
check('F6: ação nova no servidor do participante (sessão → bycel → histórico)',
  fontePart.includes("action === 'registrarParticipacaoIdentificada'") && fontePart.includes("via: 'sessao'"));

/* ---------- servidor local ---------- */
const server = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    try { req.body = raw ? JSON.parse(raw) : {}; } catch { req.body = {}; }
    if (req.url.startsWith('/api/panel')) return panel(req, res);
    if (req.url.startsWith('/api/participante')) return participante(req, res);
    res.statusCode = 404; res.end('{}');
  });
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
async function api(rota, action, extra = {}, key = null, token = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (key) headers['x-panel-key'] = key;
  const resp = await fetch(`${base}${rota}`, { method: 'POST', headers, body: JSON.stringify({ action, ...(token ? { token } : {}), ...extra }) });
  return { status: resp.status, data: await resp.json().catch(() => ({})) };
}
const painel = (a, e = {}, k = null, t = null) => api('/api/panel', a, e, k, t);
const part = (a, e = {}) => api('/api/participante', a, e);

/* ---------- sementes ---------- */
const USERS = [{ id: 'augusto', label: 'Augusto (admin)', role: 'admin', senha: 'Teste!Augusto#2026' }];
await painel('seedUsers', { users: USERS.map((u) => ({ id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha) })) }, process.env.PANEL_API_KEY);
let r = await painel('login', { username: 'augusto', password: USERS[0].senha });
const tok = r.data.token;
check('S0: login do admin', Boolean(tok));
function cnpjTeste(base12) {
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const rr = s % 11; return rr < 2 ? 0 : 11 - rr; };
  return base12 + String(dig(base12)) + String(dig(base12 + dig(base12)));
}
r = await painel('saveIdentification', { nome: 'Augusto Teste', cargo: 'Admin', nomeFantasia: 'Empresa Teste', cnpj: cnpjTeste('112223330001'), centroCusto: 'Matriz', emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' }, null, tok);
check('S0b: identificação salva (portão das ações)', r.data.ok === true, JSON.stringify(r.data).slice(0, 160));

const kv = globalThis.__panelLocalKv;
const setJson = (k, v) => kv.set(k, { value: JSON.stringify(v), exp: null });
const getJson = (k) => { const it = kv.get(k); return it && !it.__set ? JSON.parse(it.value) : null; };

// Participante A: 2× Desafio + 1× Simulação no histórico (via sync,
// o caminho da base central) + 1 participante B sem histórico nenhum.
await painel('syncParticipants', { records: [
  { codigo: '55550001', nome: 'Ativa Teste', celular: '11977770001', desafio: 'Desafio das Profissões', area: 'Vendas', vaga: '', data_hora: '20/12/2026 10:00:00', pontuacao: '1500', acertos: '10', questoes_respondidas: '15', total_questoes: '15', nivel: 'Bom', detalhe: '', origem: 'ferramenta' },
  { codigo: '55550001', nome: 'Ativa Teste', celular: '11977770001', desafio: 'Desafio das Profissões', area: 'Vendas', vaga: '', data_hora: '28/12/2026 11:00:00', pontuacao: '2184', acertos: '13', questoes_respondidas: '15', total_questoes: '15', nivel: 'Ótimo', detalhe: '', origem: 'ferramenta' },
  { codigo: '55550001', nome: 'Ativa Teste', celular: '11977770001', desafio: 'Simulador de Entrevista', area: 'Vendas', vaga: '', data_hora: '29/12/2026 09:30:00', pontuacao: '800', acertos: '8', questoes_respondidas: '10', total_questoes: '10', nivel: '', detalhe: '', origem: 'ferramenta' },
  // Registro legado/parcial da base central: campos vazios, mas a
  // pessoa ESTÁ na base de participantes do Desafio (veio do formulário).
  { codigo: '55550004', nome: 'Legado Teste', celular: '11977770004', desafio: '', area: '', vaga: '', data_hora: '', pontuacao: '', acertos: '', questoes_respondidas: '', total_questoes: '', nivel: '', detalhe: '', origem: 'ferramenta' },
] }, process.env.PANEL_API_KEY);
// Participante B: nasceu de um envio da ferramenta SEM resultado
// anexado — registro existe, histórico de participações NÃO existe.
setJson('panel:participant:55550002', { codigo: '55550002', nome: 'Quieta Teste', celular: '11977770002', origem: 'ferramenta' });
kv.set('panel:participants:index', { __set: true, members: new Set([...(kv.get('panel:participants:index')?.members || []), '55550002']), exp: null });

/* ---------- 1) o cartão discrimina as duas atividades ---------- */
r = await painel('lookupParticipant', { codigo: '55550001' }, null, tok);
const at = (r.data.participant || {}).atividades || {};
check('A1: Desafio — participou, 2 vezes, última pontuação 2184 e data da última',
  at.desafio && at.desafio.participou === true && at.desafio.vezes === 2
  && at.desafio.pontuacao === '2184' && at.desafio.ultimaEm === '28/12/2026 11:00:00',
  JSON.stringify(at.desafio));
check('A2: Simulação — participou, 1 vez, pontuação 800 (discriminada do Desafio)',
  at.simulacao && at.simulacao.participou === true && at.simulacao.vezes === 1 && at.simulacao.pontuacao === '800',
  JSON.stringify(at.simulacao));
r = await painel('lookupParticipant', { codigo: '55550002' }, null, tok);
const atB = (r.data.participant || {}).atividades || {};
check('A3: sem histórico — as duas atividades vêm null (sentido: sem participação registrada)',
  atB.desafio === null && atB.simulacao === null, JSON.stringify(atB));
r = await painel('lookupParticipant', { codigo: '55550004' }, null, tok);
const atE = (r.data.participant || {}).atividades || {};
check('A4: registro legado de campos vazios conta como participação no Desafio (veio da base do Desafio), sem pontuação inventada',
  atE.desafio && atE.desafio.participou === true && atE.desafio.vezes === 1 && atE.desafio.pontuacao === '' && atE.simulacao === null,
  JSON.stringify(atE));

/* ---------- 2) o vínculo daqui pra frente (identificado) ---------- */
// Participante C existe, tem bycel e uma sessão viva da Área.
setJson('panel:participant:55550003', { codigo: '55550003', nome: 'Identificada Teste', celular: '11977770003', origem: 'ferramenta' });
kv.set('panel:participants:index', { __set: true, members: new Set([...(kv.get('panel:participants:index')?.members || []), '55550003']), exp: null });
kv.set('panel:bycel:11977770003', { value: '55550003', exp: null });
setJson('part:session:tok-sessao-teste-87', { celular: '11977770003', criadoEm: new Date().toISOString() });

r = await part('registrarParticipacaoIdentificada', { token: 'tok-sessao-teste-87', resultado: { desafio: 'Simulador de Entrevista', area: 'Vendas', pontuacao: 950, acertos: 9, questoes_respondidas: 9, total_questoes: 10, nivel: '', detalhe: '' } });
check('B1: identificado conclui a Simulação → registrada=true', r.data.ok === true && r.data.registrada === true, JSON.stringify(r.data));
const histC = getJson('panel:participations:55550003') || [];
check('B2: histórico ganhou a entrada da Simulação, marcada via sessão',
  histC.length === 1 && histC[0].desafio === 'Simulador de Entrevista' && histC[0].pontuacao === '950' && histC[0].via === 'sessao',
  JSON.stringify(histC));
r = await painel('lookupParticipant', { codigo: '55550003' }, null, tok);
const atC = (r.data.participant || {}).atividades || {};
check('B3: o cartão passa a mostrar a Simulação como participou (e o Desafio segue sem registro)',
  atC.simulacao && atC.simulacao.participou === true && atC.simulacao.pontuacao === '950' && atC.desafio === null,
  JSON.stringify(atC));
r = await part('registrarParticipacaoIdentificada', { token: 'tok-sessao-teste-87', resultado: { desafio: 'Desafio das Profissões', area: 'Vendas', pontuacao: 1200, acertos: 12, questoes_respondidas: 12, total_questoes: 15, nivel: 'Bom', detalhe: '' } });
check('B4: identificado conclui o Desafio → registrada=true e o histórico separa as atividades',
  r.data.registrada === true && (getJson('panel:participations:55550003') || []).length === 2);

/* ---------- 3) sem sessão / sessão inválida: NADA é gravado ---------- */
const antes = (getJson('panel:participations:55550003') || []).length;
r = await part('registrarParticipacaoIdentificada', { resultado: { desafio: 'Simulador de Entrevista', pontuacao: 500, acertos: 5, total_questoes: 10 } });
check('C1: sem token (brincar livre) → 200 silencioso, registrada=false', r.status === 200 && r.data.registrada === false, JSON.stringify(r.data));
r = await part('registrarParticipacaoIdentificada', { token: 'tok-que-nao-existe-87', resultado: { desafio: 'Simulador de Entrevista', pontuacao: 500, acertos: 5, total_questoes: 10 } });
check('C2: token inválido → registrada=false', r.data.registrada === false);
check('C3: histórico intacto depois das tentativas sem sessão', (getJson('panel:participations:55550003') || []).length === antes);
r = await part('registrarParticipacaoIdentificada', { token: 'tok-sessao-teste-87', resultado: { desafio: 'Simulador de Entrevista', pontuacao: -5, acertos: 99, total_questoes: 10 } });
check('C4: resultado inválido → registrada=false, nada gravado',
  r.data.registrada === false && (getJson('panel:participations:55550003') || []).length === antes);

/* ---------- 4) a Área do Participante NÃO recebe o campo novo ---------- */
r = await part('consultar', { token: 'tok-sessao-teste-87', codigo: '55550003' });
check('D1: consultar da Área segue sem atividades nem areaInfo do painel (são internos)',
  r.data.ok === true && !('atividades' in r.data) && !('areaInfo' in r.data), JSON.stringify(Object.keys(r.data || {})));

/* ---------- 5) BLOCO DE ÁREA: pretendida × experiência × datas × desencontro ---------- */
const curriculoMod = require('../api/_curriculo.js');
function pdfFake87(linhas) {
  const escPdf = (s) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const content = linhas.map((l, i) => `BT /F1 12 Tf 50 ${720 - i * 18} Td (${escPdf(l)}) Tj ET`).join('\n');
  const objs = [];
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objs[2] = '<< /Type /Pages /Kids [4 0 R] /Count 1 >>';
  objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  objs[4] = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 5 0 R /Resources << /Font << /F1 3 0 R >> >> >>';
  objs[5] = `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`;
  let out = '%PDF-1.4\n';
  for (let n = 1; n <= 5; n++) out += `${n} 0 obj\n${objs[n]}\nendobj\n`;
  out += 'trailer << /Root 1 0 R >>\n%%EOF';
  return Buffer.from(out, 'latin1');
}
const CV_VENDAS = [
  'Area Teste',
  'Objetivo: trabalhar na area administrativa, com atendimento ao publico e organizacao de documentos',
  'Resumo: profissional com experiencia em vendas e atendimento ao cliente, comunicativo, pontual e acostumado a trabalhar com metas mensais e atendimento ao publico em loja de varejo.',
  'Experiência Profissional',
  'Empresa: Loja Exemplo Comercio LTDA',
  'Cargo: Vendedor',
  'Período: 03/2024 a 11/2026',
  'Atividades: vendas no balcao, atendimento ao cliente, organizacao do estoque, fechamento do caixa, conferencia de mercadorias, reposicao de produtos nas prateleiras e apoio nas entregas aos clientes todos os dias.',
  'Empresa: Padaria Pao Bom',
  'Cargo: Atendente',
  'Atividades: atendimento aos clientes no balcao, organizacao das vitrines e apoio na producao durante os fins de semana.',
  'Formação: Ensino médio completo.',
  'Qualificações: curso de atendimento ao cliente, curso de vendas no varejo e conhecimentos de informatica basica, pacote office e internet.',
];
async function guardaCv87(codigo, linhas) {
  await curriculoMod.salvarCurriculo(codigo, pdfFake87(linhas), {
    nomeArquivo: `cv-${codigo}.pdf`, tipo: 'pdf', tamanhoBytes: 100, paginas: 1,
    enviadoEm: '2026-12-30T10:00:00.000Z', enviadoPor: 'participante', caminho: 'banco',
    vagaTexto: '', areaInteresse: '', triagem: { status: 'verde', rotulo: '🟢 Em ordem', faltantes: [], sensiveis: [], campos: null },
    dados: { nome: '', celular: '', email: '', cep: '01311-200', cidade: 'São Paulo', uf: 'SP' },
  });
}
await painel('syncParticipants', { records: [
  { codigo: '55550005', nome: 'Desencontro Teste', celular: '11977770005', desafio: 'Desafio das Profissões', area: 'Auxiliar Administrativo', vaga: '', data_hora: '30/12/2026 09:00:00', pontuacao: '900', acertos: '9', questoes_respondidas: '15', total_questoes: '15', nivel: '', detalhe: '', origem: 'ferramenta' },
  { codigo: '55550006', nome: 'Combinando Teste', celular: '11977770006', desafio: 'Desafio das Profissões', area: 'Vendas', vaga: '', data_hora: '30/12/2026 09:05:00', pontuacao: '900', acertos: '9', questoes_respondidas: '15', total_questoes: '15', nivel: '', detalhe: '', origem: 'ferramenta' },
] }, process.env.PANEL_API_KEY);
await guardaCv87('55550005', CV_VENDAS);
await guardaCv87('55550006', CV_VENDAS);

r = await painel('lookupParticipant', { codigo: '55550005' }, null, tok);
const ai5 = r.data.areaInfo || {};
check('E1: areaInfo traz a pretendida declarada e a experiência real indicada pelo motor',
  ai5.pretendida === 'Auxiliar Administrativo' && Array.isArray(ai5.areasIndicadas) && ai5.areasIndicadas.length >= 1,
  JSON.stringify(ai5).slice(0, 300));
check('E2: empresa recente COM entrada e saída extraídas do currículo (nada inventado)',
  Array.isArray(ai5.empresasRecentes) && ai5.empresasRecentes.length >= 1
  && ai5.empresasRecentes[0].nome.includes('Loja Exemplo')
  && ai5.empresasRecentes[0].entrada === '03/2024' && ai5.empresasRecentes[0].saida === '11/2026',
  JSON.stringify(ai5.empresasRecentes));
const empSemData = (ai5.empresasRecentes || []).find((e) => e.nome.includes('Padaria'));
check('E2b: empresa SEM período no currículo vem com entrada/saída null (data nunca inventada)',
  !!empSemData && empSemData.entrada === null && empSemData.saida === null,
  JSON.stringify(ai5.empresasRecentes));
check('E3: DESENCONTRO anotado — pretendida administrativa × experiência em vendas',
  typeof ai5.desencontro === 'string' && ai5.desencontro.includes('Auxiliar Administrativo'),
  JSON.stringify(ai5.desencontro));
r = await painel('lookupParticipant', { codigo: '55550006' }, null, tok);
const ai6 = r.data.areaInfo || {};
check('E4: pretendida que BATE com a experiência NÃO gera desencontro',
  ai6.pretendida === 'Vendas' && ai6.desencontro === null, JSON.stringify(ai6).slice(0, 300));
r = await painel('lookupParticipant', { codigo: '55550002' }, null, tok);
const aiB = r.data.areaInfo || {};
check('E5: sem currículo — areaInfo vazio e desencontro null (nada inventado)',
  aiB.pretendida === '' && aiB.desencontro === null && Array.isArray(aiB.empresasRecentes) && aiB.empresasRecentes.length === 0,
  JSON.stringify(aiB));
// Cache ANTIGO (sem o campo empresasRecentes) se completa sozinho:
const cacheKey = 'panel:score:55550005';
const cacheAtual = getJson(cacheKey);
if (cacheAtual) {
  const velho = { ...cacheAtual }; delete velho.empresasRecentes;
  setJson(cacheKey, velho);
  r = await painel('lookupParticipant', { codigo: '55550005' }, null, tok);
  const ai5b = r.data.areaInfo || {};
  check('E6: cache anterior à Etapa 87 se completa (empresas com datas voltam sem recalcular o score)',
    Array.isArray(ai5b.empresasRecentes) && ai5b.empresasRecentes.length >= 1 && ai5b.empresasRecentes[0].entrada === '03/2024',
    JSON.stringify(ai5b.empresasRecentes));
} else {
  check('E6: cache do score existe após a 1ª abertura (pré-condição do teste)', false, 'sem cache');
}

server.close();
console.log(`\n${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
