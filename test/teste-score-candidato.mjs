// Teste da MISSÃO 2 — SCORE DO CANDIDATO (bolinha 0–100), aprovada
// pelo Augusto em 27 dez 2026 com o acréscimo: a bolinha aparece no
// CARTÃO (ao lado da área, com a explicação de 1 frase) E NAS LISTAS
// antes de abrir (fila do Início, buscas, currículos/pastas).
// Prova:
//  A) MOTOR (api/_score.js direto): direta recente pontua alto;
//     relacionada sem data pontua baixo mas positivo; sem experiência
//     fica no chão (formação conta, sem zero automático); foto/sem
//     texto = score null ("sem leitura"); lixo de PDF = null.
//  B) PAINEL (participantes da ferramenta): lookupParticipant calcula
//     na 1ª abertura e CACHEIA (panel:score:<codigo>); trocar o CV
//     RECALCULA (a marca do arquivo muda); quem só participou não tem
//     bolinha; as LISTAS trazem scoreCandidato (listParticipants,
//     resumoInicio/fila, listMyFolders, listCurriculos, buscas);
//     SEPARAÇÃO POR EMPRESA: o candidato do link restrito não vaza
//     score (nem existência) pra quem não é do link.
//  C) IMPORTADOS: abrir o cartão calcula e GRAVA NA META; a lista de
//     importados já traz a bolinha da meta; foto = score null.
//  D) LOTE administrativo recalcularScores (chave de API): calcula
//     quem falta; rodar de novo = jaTinham (não recalcula à toa).
//  E) REGRESSÃO — ÁREA DO PARTICIPANTE NUNCA VÊ SCORE: o consultar
//     real (fluxo de envio completo) não carrega scoreCandidato em
//     NENHUM nível da resposta, e o fonte de api/participante.js não
//     menciona scoreCandidato.
//  F) PÁGINA do painel (estático): CSS da bolinha, helpers e a fiação
//     no cartão leve, no cartão do importado e nas listas.
// TUDO fictício. Rode: PANEL_TESTE_AGORA_ISO=2026-12-29T12:00:00-03:00 node test/teste-score-candidato.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = process.env.PANEL_API_KEY || 'chave-teste-painel-2026';

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');
const curriculo = require('../api/_curriculo.js');
const motor = require('../api/_score.js');

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}

/* ================= A) MOTOR ================= */
check('A1: versão do motor registrada', motor.VERSAO_MOTOR === 'score-v3', motor.VERSAO_MOTOR);
const ENCHE = 'Atendimento cordial aos pacientes, organizacao da agenda da clinica, confirmacao de consultas por telefone e WhatsApp, cadastro de pacientes no sistema, emissao de guias, arquivo de prontuarios e apoio a equipe medica nas rotinas diarias da recepcao da clinica.';
const TXT_DIRETA = [
  'Score Direta Teste', 'Objetivo: Recepcionista', 'Experiência profissional',
  'Recepcionista de clinica - Clinica Vida - 01/2024 a 12/2026', ENCHE, ENCHE,
  'Formação: Ensino médio completo. Cursos: Atendimento ao cliente, Informática básica, Pacote Office.',
].join('\n');
const rDir = motor.calcularScore(TXT_DIRETA, 'Recepcionista', 'Recepcionista');
check('A2: direta recente (3 anos) pontua alto (>= 45)', rDir.score !== null && rDir.score >= 45, JSON.stringify(rDir));
check('A3: a explicação vem em 1 frase com o número', typeof rDir.explicacao === 'string' && rDir.explicacao.startsWith(`Score ${rDir.score}:`), rDir.explicacao);
const TXT_REL = [
  'Score Relacionada Teste', 'Objetivo: Agente de Cobrança',
  'Experiência em cobrança ativa por telefone, negociação de dívidas e acordos com clientes inadimplentes.',
  'Atendimento ao público e telemarketing ativo com vendas por telefone e metas mensais.',
  'Registro das ligações em sistema, retorno aos clientes, envio de boletos e acompanhamento dos acordos até a quitação completa da dívida negociada.',
  'Atendimento receptivo de clientes com dúvidas sobre faturas, segunda via de boletos, prazos de pagamento e condições de parcelamento das dívidas em aberto.',
  'Trabalho com metas mensais de recuperação, carteira própria de clientes, discador automático e planilhas de controle de acordos firmados e parcelas pagas.',
  'Formação: Ensino médio completo.',
].join('\n');
const rRel = motor.calcularScore(TXT_REL, 'Agente de Cobrança', 'Agente de Cobrança');
check('A4: cobrança sem data (menção) pontua baixo mas positivo (1–39)', rRel.score !== null && rRel.score >= 1 && rRel.score <= 39, JSON.stringify(rRel));
const TXT_SEMEXP = [
  'Score Sem Experiencia Teste', 'Objetivo: Recepcionista',
  'Resumo: procuro minha primeira oportunidade de trabalho na área de recepção e atendimento ao público. Sou organizado, pontual e aprendo rápido. Tenho facilidade com atendimento presencial e por telefone.',
  'Formação: Ensino médio completo concluído em 2023. Curso de informática básica com pacote Office, digitação e internet. Curso de atendimento ao cliente concluído em 2024 com certificado. Disponibilidade imediata para início e para todos os horários.',
].join('\n');
const rSem = motor.calcularScore(TXT_SEMEXP, 'Recepcionista', '');
check('A5: sem experiência fica no chão (<= 20, sem zero automático)', rSem.score !== null && rSem.score >= 1 && rSem.score <= 20, JSON.stringify(rSem));
check('A6: texto vazio (foto) = sem leitura (score null)', motor.calcularScore('', 'Recepcionista', '').score === null);
check('A7: lixo de metadado de PDF = sem leitura (score null)', motor.calcularScore('xmpmeta rdf:RDF Binário '.repeat(4), 'Recepcionista', '').score === null);

/* ================= setup do servidor ================= */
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

const USERS = [
  { id: 'augusto', label: 'Augusto (admin)', role: 'admin', senha: 'Teste!Augusto#2026', senha2: '24681357' },
  { id: 'aline', label: 'Aline', role: 'recruiter', senha: 'Teste!Aline#2026', senha2: '13572468' },
  { id: 'danilo', label: 'Danilo', role: 'recruiter', senha: 'Teste!Danilo#2026' },
  { id: 'sueli', label: 'Sueli', role: 'recruiter', senha: 'Teste!Sueli#2026' },
];
function cnpjTeste(base12) {
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return base12 + String(dig(base12)) + String(dig(base12 + dig(base12)));
}
await painel('seedUsers', {
  users: USERS.map((u) => ({
    id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha),
    ...(u.senha2 ? { dirHash: panel.hashPassword(u.senha2) } : {}),
  })),
}, process.env.PANEL_API_KEY);
await painel('syncParticipants', {
  records: [
    { codigo: '7001', nome: 'SCORE DIRETA TESTE', celular: '11977770001', desafio: 'Desafio das Profissões', area: 'Recepcionista', origem: 'whatsapp', data_hora: '26/12/2026 09:00:00', questoes_respondidas: '7', total_questoes: '7', acertos: '6', pontuacao: '900', vaga: 'Recepcionista', nivel: '', detalhe: '' },
    { codigo: '7002', nome: 'SCORE RELACIONADA TESTE', celular: '11977770002', desafio: 'Desafio das Profissões', area: 'Agente de Cobrança', origem: 'whatsapp', data_hora: '26/12/2026 09:05:00', questoes_respondidas: '7', total_questoes: '7', acertos: '5', pontuacao: '700', vaga: 'Agente de Cobrança', nivel: '', detalhe: '' },
    { codigo: '7003', nome: 'SCORE SEM EXP TESTE', celular: '11977770003', desafio: 'Desafio das Profissões', area: 'Recepcionista', origem: 'whatsapp', data_hora: '26/12/2026 09:10:00', questoes_respondidas: '7', total_questoes: '7', acertos: '4', pontuacao: '500', vaga: 'Recepcionista', nivel: '', detalhe: '' },
    { codigo: '7004', nome: 'SCORE FOTO TESTE', celular: '11977770004', desafio: 'Desafio das Profissões', area: 'Recepcionista', origem: 'whatsapp', data_hora: '26/12/2026 09:15:00', questoes_respondidas: '7', total_questoes: '7', acertos: '4', pontuacao: '500', vaga: 'Recepcionista', nivel: '', detalhe: '' },
    { codigo: '7005', nome: 'SCORE SO PARTICIPOU TESTE', celular: '11977770005', desafio: 'Desafio das Profissões', area: 'Recepcionista', origem: 'whatsapp', data_hora: '26/12/2026 09:20:00', questoes_respondidas: '7', total_questoes: '7', acertos: '4', pontuacao: '500', vaga: 'Ainda não sei a vaga — quero só participar do Desafio das Profissões', nivel: '', detalhe: '' },
  ],
}, process.env.PANEL_API_KEY);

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
const b64 = (buf) => buf.toString('base64');
const TRIAGEM = { status: 'verde', rotulo: '🟢 Em ordem', faltantes: [], sensiveis: [], campos: null };
async function guardaCv(codigo, linhas, vagaTexto) {
  await curriculo.salvarCurriculo(codigo, pdfFake(linhas), {
    nomeArquivo: `cv-${codigo}.pdf`, tipo: 'pdf', tamanhoBytes: 100, paginas: 1,
    enviadoEm: '2026-12-26T12:00:00.000Z', enviadoPor: 'participante', caminho: 'vaga',
    vagaTexto, areaInteresse: '', triagem: TRIAGEM, dados: { nome: '', celular: '', email: '', cep: '01311-200', cidade: 'São Paulo', uf: 'SP' },
  });
}
await guardaCv('7001', TXT_DIRETA.split('\n'), 'Recepcionista');
await guardaCv('7002', TXT_REL.split('\n'), 'Agente de Cobrança');
await guardaCv('7003', TXT_SEMEXP.split('\n'), 'Recepcionista');
// 7004 = FOTO (png 1x1): sem texto extraível.
const PNG_1PX = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
await curriculo.salvarCurriculo('7004', PNG_1PX, {
  nomeArquivo: 'cv-7004.png', tipo: 'png', tamanhoBytes: PNG_1PX.length, paginas: 1,
  enviadoEm: '2026-12-26T12:05:00.000Z', enviadoPor: 'participante', caminho: 'vaga',
  vagaTexto: 'Recepcionista', areaInteresse: '', triagem: { status: 'foto', rotulo: '📷 Foto do currículo', faltantes: [], sensiveis: [], campos: null },
  dados: { nome: '', celular: '', email: '', cep: '', cidade: '', uf: '' },
});
// 7006 = participante de LINK RESTRITO (só a Sueli), plantado no KV.
const KV = globalThis.__panelLocalKv;
KV.set('panel:vagalink:linkscore', { value: JSON.stringify({ id: 'linkscore', vagaTexto: 'Recepcionista', empresaNome: 'Empresa Score', modalidade: 'A', ativo: true, recrutadores: ['sueli'] }), exp: null });
KV.set('panel:vagalink:index', { __set: true, members: new Set(['linkscore']), exp: null });
KV.set('panel:participant:7006', { value: JSON.stringify({ codigo: '7006', nome: 'SCORE RESTRITO TESTE', celular: '11977770006', area: 'Recepcionista', vaga: 'Recepcionista', data_hora: '26/12/2026 09:30:00', pontuacao: '800', origem: 'teste', vagaLinkId: 'linkscore' }), exp: null });
KV.get('panel:participants:index').members.add('7006');
await guardaCv('7006', TXT_DIRETA.split('\n'), 'Recepcionista');

async function login(id) {
  const u = USERS.find((x) => x.id === id);
  const r = await painel('login', { username: id, password: u.senha });
  if (r.status !== 200) throw new Error(`login ${id}: ${r.status} ${JSON.stringify(r.data)}`);
  return r.data.token;
}
const identDe = (nome, cargo, cnpj, senha2) => ({
  nome, cargo, nomeFantasia: 'Empresa Teste', cnpj, centroCusto: 'Matriz',
  emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000',
  ...(senha2 ? { senha2 } : {}),
});
const tokDanilo = await login('danilo');
await painel('saveIdentification', { token: tokDanilo, ...identDe('Danilo Teste', 'Recrutador', cnpjTeste('112223330001')) });
const tokSueli = await login('sueli');
await painel('saveIdentification', { token: tokSueli, ...identDe('Sueli Teste', 'Recrutadora', cnpjTeste('445556660001')) });
const tokAline = await login('aline');
await painel('saveIdentification', { token: tokAline, ...identDe('Aline Teste', 'Diretora de RH', cnpjTeste('667778880001'), '13572468') });
const tokAugusto = await login('augusto');
await painel('saveIdentification', { token: tokAugusto, ...identDe('Augusto Teste', 'CEO', cnpjTeste('778889990001'), '24681357') });

/* ================= B) PAINEL — participantes ================= */
let r = await painel('lookupParticipant', { token: tokDanilo, codigo: '7001' });
check('B1: abrir o cartão da direta calcula o score (>= 45) com explicação e área', r.status === 200 && r.data.scoreCandidato && r.data.scoreCandidato.score >= 45 && /Score \d+:/.test(r.data.scoreCandidato.explicacao) && r.data.scoreCandidato.areaRef.length > 0, `status=${r.status} ${JSON.stringify(r.data.scoreCandidato)}`);
const score7001 = r.data.scoreCandidato.score;
check('B2: o cache panel:score:7001 nasceu com a versão do motor', Boolean(KV.get('panel:score:7001')) && JSON.parse(KV.get('panel:score:7001').value).v === 'score-v3');
r = await painel('lookupParticipant', { token: tokDanilo, codigo: '7001' });
check('B3: 2ª abertura devolve o MESMO score (cache)', r.status === 200 && r.data.scoreCandidato.score === score7001, JSON.stringify(r.data.scoreCandidato));
r = await painel('lookupParticipant', { token: tokDanilo, codigo: '7002' });
check('B4: relacionada sem data = score baixo positivo no cartão', r.status === 200 && r.data.scoreCandidato && r.data.scoreCandidato.score >= 1 && r.data.scoreCandidato.score <= 39, JSON.stringify(r.data.scoreCandidato));
r = await painel('lookupParticipant', { token: tokDanilo, codigo: '7004' });
check('B5: CV foto = scoreCandidato presente com score null (bolinha cinza)', r.status === 200 && r.data.scoreCandidato && r.data.scoreCandidato.score === null, JSON.stringify(r.data.scoreCandidato));
// troca o CV da 7001 por um de MOTORISTA: a marca muda -> recalcula
await guardaCv('7001', [
  'Score Direta Teste', 'Objetivo: Motorista',
  'Motorista entregador - Transportadora Rapida - 01/2024 a 12/2026',
  'Entregas urbanas e regionais com veiculo da empresa, conferencia de mercadorias, roteirizacao das entregas do dia, coleta de assinaturas dos clientes e devolucao de canhotos no fim do expediente diario de trabalho.',
  'Formação: Ensino médio completo. Carteira de habilitação categoria B.',
], 'Recepcionista');
r = await painel('lookupParticipant', { token: tokDanilo, codigo: '7001' });
check('B6: CV trocado RECALCULA (score novo, diferente do anterior)', r.status === 200 && r.data.scoreCandidato && r.data.scoreCandidato.score !== score7001, `antes=${score7001} agora=${JSON.stringify(r.data.scoreCandidato)}`);
// volta o CV original pra as provas de lista abaixo
await guardaCv('7001', TXT_DIRETA.split('\n'), 'Recepcionista');
r = await painel('listParticipants', { token: tokDanilo });
const todosLista = [...(r.data.completos || []), ...(r.data.outros || [])];
const item7001 = todosLista.find((x) => x.codigo === '7001');
check('B7: listParticipants traz a bolinha da 7001 na lista', Boolean(item7001 && item7001.scoreCandidato && item7001.scoreCandidato.score >= 45), JSON.stringify(item7001 && item7001.scoreCandidato));
const item7005 = (r.data.soParticiparam || []).find((x) => x.codigo === '7005');
check('B8: quem só participou (sem CV) NÃO tem bolinha', Boolean(item7005) && !item7005.scoreCandidato, JSON.stringify(item7005));
check('B9: o restrito 7006 NÃO aparece na lista do Danilo', !todosLista.some((x) => x.codigo === '7006') && !(r.data.soParticiparam || []).some((x) => x.codigo === '7006'));
r = await painel('buscarPorCargo', { token: tokDanilo, cargo: 'recepcionista' });
check('B10: busca por cargo do Danilo não vaza o restrito', r.status === 200 && !(r.data.participantes || []).some((x) => x.codigo === '7006'), `status=${r.status}`);
check('B11: busca por cargo traz bolinha nos participantes', (r.data.participantes || []).every((x) => x.scoreCandidato === null || typeof x.scoreCandidato === 'object') && (r.data.participantes || []).some((x) => x.codigo === '7001' && x.scoreCandidato && x.scoreCandidato.score >= 45), JSON.stringify((r.data.participantes || []).map((x) => [x.codigo, x.scoreCandidato && x.scoreCandidato.score])));
r = await painel('lookupParticipant', { token: tokDanilo, codigo: '7006' });
check('B12: Danilo abrir o restrito = 404 (nem o score vaza)', r.status === 404, `status=${r.status}`);
r = await painel('lookupParticipant', { token: tokSueli, codigo: '7006' });
check('B13: Sueli (do link) abre o restrito COM score', r.status === 200 && r.data.scoreCandidato && r.data.scoreCandidato.score >= 45, `status=${r.status} ${JSON.stringify(r.data.scoreCandidato)}`);
r = await painel('resumoInicio', { token: tokDanilo });
check('B14: a FILA do Início traz scoreCandidato nos itens', Array.isArray(r.data.fila) && r.data.fila.every((f) => 'scoreCandidato' in f), JSON.stringify(r.data.fila && r.data.fila[0]));
r = await painel('listCurriculos', { token: tokDanilo });
const cvItem7001 = (r.data.itens || []).find((x) => x.codigo === '7001');
check('B15: listCurriculos traz a bolinha nos recepcionados', Boolean(cvItem7001 && cvItem7001.scoreCandidato && cvItem7001.scoreCandidato.score >= 45), JSON.stringify(cvItem7001 && cvItem7001.scoreCandidato));
await painel('toggleFolder', { token: tokDanilo, codigo: '7002', folder: 'entrevista' });
r = await painel('listMyFolders', { token: tokDanilo });
const pastaItem = (r.data.folders.entrevista || []).find((x) => x.codigo === '7002');
check('B16: a lista de PASTAS traz a bolinha', Boolean(pastaItem && pastaItem.scoreCandidato && pastaItem.scoreCandidato.score >= 1), JSON.stringify(pastaItem && pastaItem.scoreCandidato));

/* ================= C) IMPORTADOS ================= */
r = await painel('importCurriculos', {
  token: tokAline,
  arquivos: [
    { nomeArquivo: 'cv-imp-direta.pdf', arquivoBase64: b64(pdfFake(TXT_DIRETA.split('\n'))) },
    { nomeArquivo: 'cv-imp-foto.png', arquivoBase64: b64(PNG_1PX) },
  ],
});
check('C1: importação dos 2 (pdf + foto) → 200', r.status === 200 && (r.data.resultados || []).filter((x) => x.ok).length === 2, `status=${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);
const impDireta = (r.data.resultados || []).find((x) => x.nomeArquivo === 'cv-imp-direta.pdf');
const impFoto = (r.data.resultados || []).find((x) => x.nomeArquivo === 'cv-imp-foto.png');
r = await painel('listCurriculosImportados', { token: tokDanilo, busca: '', uf: '' });
const listaImpDireta = (r.data.itens || []).find((x) => x.codigo === impDireta.codigo);
check('C2: antes de abrir, a lista do importado ainda pode vir sem bolinha (scoreCandidato null)', Boolean(listaImpDireta) && (listaImpDireta.scoreCandidato === null || listaImpDireta.scoreCandidato === undefined), JSON.stringify(listaImpDireta && listaImpDireta.scoreCandidato));
r = await painel('registrarConsultaImportado', { token: tokDanilo, id: impDireta.id });
check('C3: abrir o cartão do importado calcula o score (>= 45) com área de referência', r.status === 200 && r.data.curriculoImportado && r.data.curriculoImportado.scoreCandidato && r.data.curriculoImportado.scoreCandidato.score >= 45 && r.data.curriculoImportado.scoreCandidato.areaRef.length > 0, `status=${r.status} ${JSON.stringify(r.data.curriculoImportado && r.data.curriculoImportado.scoreCandidato)}`);
const metaImp = await curriculo.lerMetaCurriculoImportado(impDireta.id);
check('C4: o score ficou GRAVADO NA META do importado', Boolean(metaImp && metaImp.score && metaImp.score.v === 'score-v3' && metaImp.score.score >= 45), JSON.stringify(metaImp && metaImp.score));
r = await painel('listCurriculosImportados', { token: tokDanilo, busca: '', uf: '' });
const listaImpDireta2 = (r.data.itens || []).find((x) => x.codigo === impDireta.codigo);
check('C5: depois do cálculo, a LISTA do importado já traz a bolinha da meta', Boolean(listaImpDireta2 && listaImpDireta2.scoreCandidato && listaImpDireta2.scoreCandidato.score >= 45), JSON.stringify(listaImpDireta2 && listaImpDireta2.scoreCandidato));
r = await painel('registrarConsultaImportado', { token: tokDanilo, id: impFoto.id });
check('C6: importado FOTO = score null (sem leitura)', r.status === 200 && r.data.curriculoImportado && r.data.curriculoImportado.scoreCandidato && r.data.curriculoImportado.scoreCandidato.score === null, JSON.stringify(r.data.curriculoImportado && r.data.curriculoImportado.scoreCandidato));

/* ================= D) LOTE administrativo ================= */
KV.delete('panel:score:7003');
await curriculo.atualizarScoreImportado(impDireta.id, null);
check('D0: preparo — cache da 7003 apagado e meta do importado sem score', !KV.get('panel:score:7003'));
r = await painel('recalcularScores', { limit: 500, offset: 0 }, process.env.PANEL_API_KEY);
check('D1: recalcularScores calcula quem faltava (>= 2) com a chave de API', r.status === 200 && r.data.ok === true && r.data.total >= 7 && r.data.calculados >= 2, `status=${r.status} ${JSON.stringify(r.data)}`);
r = await painel('recalcularScores', { limit: 500, offset: 0 }, process.env.PANEL_API_KEY);
check('D2: rodar de novo NÃO recalcula à toa (calculados = 0, jaTinham = total)', r.status === 200 && r.data.calculados === 0 && r.data.jaTinham === r.data.total, JSON.stringify(r.data));
r = await painel('recalcularScores', { limit: 500, offset: 0 });
check('D3: sem a chave de API = 401', r.status === 401, `status=${r.status}`);

/* ================= E) ÁREA nunca vê score ================= */
function pdfFakeArea(linhas) { return pdfFake(linhas); }
const CEL_AREA = '11976540001';
r = await area('estagiarCurriculo', { nomeArquivo: 'cv.pdf', arquivoBase64: b64(pdfFakeArea(TXT_DIRETA.split('\n'))) });
check('E1: estagiar o currículo da candidata fictícia → 200', r.status === 200 && Boolean(r.data.stagedToken), `status=${r.status}`);
const staged = r.data.stagedToken;
r = await area('solicitarConfirmacao', { celular: CEL_AREA });
check('E2: solicitar a confirmação → 200', r.status === 200, `status=${r.status}`);
r = await area('confirmarCodigo', { celular: CEL_AREA, codigo: enviados.get(CEL_AREA) });
check('E3: confirmar o código → sessão', r.status === 200 && Boolean(r.data.token), `status=${r.status}`);
const tokArea = r.data.token;
r = await area('concluirEnvio', { token: tokArea, stagedToken: staged, destinos: { vaga: { texto: 'Recepcionista', origem: 'LinkedIn', area: 'Recepcionista' } } });
check('E4: concluir o envio → Código Único', r.status === 200 && /^\d{6,8}$/.test(String(r.data.codigo || '')), `status=${r.status} ${JSON.stringify(r.data)}`);
const codigoArea = String(r.data.codigo);
r = await area('consultar', { token: tokArea, codigo: codigoArea });
const jsonArea = JSON.stringify(r.data);
check('E5: o consultar da Área NÃO carrega scoreCandidato em nenhum nível', r.status === 200 && !jsonArea.includes('scoreCandidato'), `status=${r.status}`);
check('E6: o consultar da Área não carrega NENHUM campo de score do motor', !/"score"\s*:/.test(jsonArea) && !jsonArea.includes('panel:score'), jsonArea.slice(0, 200));
const fonteParticipante = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'api', 'participante.js'), 'utf8');
check('E7: o fonte de api/participante.js não menciona scoreCandidato', !fonteParticipante.includes('scoreCandidato'));

/* ================= F) PÁGINA do painel (estático) ================= */
const htmlPainel = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'painel', 'index.html'), 'utf8');
check('F1: a página tem o CSS da bolinha com as 4 faixas aprovadas', htmlPainel.includes('id="score-candidato-css"') && htmlPainel.includes('.bs-fraca{background:#F2B8B5;color:#7B1E1E}') && htmlPainel.includes('.bs-media{background:#F5CE6B;color:#102D50}') && htmlPainel.includes('.bs-forte{background:#16803D;color:#fff}') && htmlPainel.includes('.bs-sem{background:#E1E6EB;color:#5A6B7B}'));
check('F2: helpers da bolinha existem (cartão = botão, lista = mini)', htmlPainel.includes('function bolinhaScoreHtml') && htmlPainel.includes('function bolinhaScoreListaHtml') && htmlPainel.includes('function scoreExplicaHtml') && htmlPainel.includes('function alternarScoreExplica'));
check('F3: o cartão leve mostra a bolinha ao lado da área + a salvaguarda', htmlPainel.includes("bolinhaScoreHtml(ctx.score, { botao: true })") && htmlPainel.includes('o score é só um apoio e não é corte'));
check('F4: o cartão do importado mostra 🎯 + bolinha', htmlPainel.includes('bolinhaScoreHtml(m.scoreCandidato, { botao: true })'));
check('F5: as listas usam a COLUNA SCORE da Etapa 78 (participante, importado, CEP, currículos, fila) com resumo e legenda', (htmlPainel.match(/scoreColunaHtml\(/g) || []).length >= 6 && (htmlPainel.match(/scoreResumoHtml\(/g) || []).length >= 6 && (htmlPainel.match(/scoreLegendaHtml\(/g) || []).length >= 5, `coluna=${(htmlPainel.match(/scoreColunaHtml\(/g) || []).length} resumo=${(htmlPainel.match(/scoreResumoHtml\(/g) || []).length} legenda=${(htmlPainel.match(/scoreLegendaHtml\(/g) || []).length}`);
check('F6: consultar() passa o score pro cartão (score: r.scoreCandidato)', htmlPainel.includes('score: r.scoreCandidato || null'));

console.log(`\n== SCORE DO CANDIDATO: ${pass} PASS · ${fail} FAIL ==`);
server.close();
process.exit(fail ? 1 : 0);
