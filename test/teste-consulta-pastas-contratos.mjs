// Teste LOCAL da leva de 22 dez 2026 (item 18 de api/panel.js):
// CONSULTA AUTOMÁTICA + PASTAS EM TODO LUGAR + ABA "📄 CONTRATOS PARA
// ASSINAR". O que prova:
// - PARTICIPANTE: TODA abertura do cartão (lookupParticipant) registra
//   quem abriu + quando em cross.consultations — abriu de novo,
//   registra de novo; a resposta traz cross.consultations (mais
//   recente primeiro) e consultedByOthers segue um por recrutador;
//   sem sessão → 401 e NADA é registrado; a Área do Participante lê o
//   mesmo mecanismo (visualizacoes ganha as aberturas do painel);
// - RECEPCIONADO: com o currículo na ferramenta, a abertura do cartão
//   pelo código segue registrando (é o mesmo lookup);
// - IMPORTADO: registrarConsultaImportado grava a vista na meta do
//   importado (visualizacoes) e devolve "👁️ Quem viu"; a consulta
//   pelos dígitos do IMP também registra; sem sessão → 401 sem
//   registrar; id malformado → 400; inexistente → 404;
// - CEP: buscarPorCep devolve myFoldersImp nos itens importados (e
//   myFolders nos recepcionados, como sempre);
// - PASTAS: toggleFolderImportado guarda o código IMP nas MESMAS
//   pastas pessoais (listMyFolders resolve participante e importado
//   lado a lado, sem quebrar as pastas atuais); pasta inválida → 400;
//   excluir o importado limpa a menção dele das pastas;
// - DOCUMENTOS DA CONTRATAÇÃO: anexar sem contratação → 400; categoria
//   fora da lista fechada → 400; formato inválido → 400; documento de
//   31 páginas → 400 (teto de documento é 30, não o de currículo);
//   anexar/listar com sessão → 200 com quem anexou e quando; ver/baixar
//   por GET só com sessão (401 sem); "Modelo de contrato" aparece na
//   biblioteca de modelos para OUTRA empresa logada; excluir sem
//   diretoria → 403 e com diretoria desbloqueada → 200; a EXCLUSÃO
//   DEFINITIVA do participante apaga os documentos dele (GET → 404 e a
//   biblioteca perde o modelo).
// DETERMINISMO: coordenadas de CEP vêm do cache do KV local semeado
// aqui (mesmo padrão do teste de CEP) — nenhuma chamada externa.
// TUDO fictício. Rode: node test/teste-consulta-pastas-contratos.mjs
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = 'chave-teste-leva-painel';

globalThis.__panelLocalKv = new Map();
const GEO = {
  '01311200': { ok: true, lat: -23.5632188, lng: -46.6542596, fonte: 'teste', cidade: 'São Paulo', uf: 'SP', rua: 'Avenida Paulista', bairro: 'Bela Vista' },
  '05422010': { ok: true, lat: -23.5671282, lng: -46.6864135, fonte: 'teste', cidade: 'São Paulo', uf: 'SP', rua: 'Rua dos Pinheiros', bairro: 'Pinheiros' },
};
for (const [cep, v] of Object.entries(GEO)) {
  globalThis.__panelLocalKv.set(`panel:cepgeo3:${cep}`, { value: JSON.stringify(v), exp: null });
}

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');

// ---------- fixture: PDF mínimo legível (mesmo padrão dos outros testes) ----------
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
const TEXTO_CV_7001 = [
  'Maria Clara Souza',
  'E-mail: maria.clara@teste.com',
  'WhatsApp: (11) 98765-4321',
  'Nascimento: 15/03/1990',
  'CEP: 01311-200',
  'São Paulo - SP',
  'Experiência com vendas.',
];
const TEXTO_IMP = [
  'Carlos Eduardo Mendes',
  'E-mail: carlos.mendes@teste.com',
  'WhatsApp: (11) 98765-0043',
  'Nascimento: 22/07/1985',
  'CEP: 05422-010',
  'São Paulo - SP',
  'Experiência como vendedor e representante comercial.',
];
const TEXTO_IMP_MESMO_NUMERO = [
  'Maria Clara Souza',
  'E-mail: maria.clara@teste.com',
  'WhatsApp: (11) 98765-4321',
  'Nascimento: 15/03/1990',
  'CEP: 01311-200',
  'São Paulo - SP',
  'Currículo antigo da mesma pessoa, vindo de base externa.',
];

// ---------- usuários fictícios ----------
const USERS = [
  { id: 'augusto', label: 'Augusto (admin)', role: 'admin', senha: 'Teste!Augusto#2026', senha2: '24681357' },
  { id: 'aline', label: 'Aline', role: 'recruiter', master: true, senha: 'Teste!Aline#2026', senha2: '13572468' },
  { id: 'danilo', label: 'Danilo', role: 'recruiter', senha: 'Teste!Danilo#2026' },
  { id: 'sueli', label: 'Sueli', role: 'recruiter', senha: 'Teste!Sueli#2026' },
];
const records = [
  { codigo: '7001', nome: 'Maria Clara Souza', celular: '11987654321', desafio: 'Desafio das Profissões', area: 'Vendas', origem: 'whatsapp', data_hora: '21/12/2026 18:00:00', questoes_respondidas: '7', total_questoes: '7', acertos: '6', pontuacao: '900', vaga: 'Vendedora', nivel: '', detalhe: 'detalhe' },
  { codigo: '7002', nome: 'João Pedro Santos', celular: '21987650002', desafio: 'Desafio das Profissões', area: 'Cobrança', origem: 'instagram', data_hora: '21/12/2026 18:05:00', questoes_respondidas: '7', total_questoes: '7', acertos: '5', pontuacao: '700', vaga: 'Agente de Cobrança', nivel: '', detalhe: 'detalhe' },
];
function cnpjTeste(base12) {
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return base12 + String(dig(base12)) + String(dig(base12 + dig(base12)));
}
const CNPJ_A = cnpjTeste('112223330001');
const CNPJ_B = cnpjTeste('445556660001');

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

// ---------- front-end: as peças novas existem na tela ----------
{
  const html = readFileSync(new URL('../painel/index.html', import.meta.url), 'utf-8');
  check('front: aba "📄 Contratos para Assinar" REMOVIDA (ordem do Augusto, 23 dez)', !html.includes('data-aba="contratos"') && !html.includes('id="aba-contratos"') && !html.includes('id="modelos-lista"'));
  check('front: seção "👁️ Quem viu este cartão" no cartão', html.includes('quemViuHtml') && html.includes('Quem viu este cartão'));
  check('front: abrir o cartão do importado registra a vista', html.includes("api('registrarConsultaImportado'"));
  check('front: pastas do importado ligadas', html.includes("api('toggleFolderImportado'") && html.includes('pastasImpHtml'));
  check('front: documentos ligados (anexar/listar)', html.includes("api('anexarDocumentoContratacao'") && html.includes("api('listarDocumentosContratacao'"));
  check('front: categorias fechadas no seletor do anexo', html.includes('<option>Contrato de trabalho</option>') && html.includes('<option>Modelo de contrato</option>') && html.includes('<option>Termo de desligamento</option>'));
  check('front: seção de documentos DENTRO do cartão segue (recurso distinto da aba removida)', html.includes('documentos desta contratação') && html.includes('id="docs-lista"'));
}

// ---------- seed + logins + identificações ----------
await painel('seedUsers', {
  users: USERS.map((u) => ({
    id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha),
    ...(u.master ? { master: true } : {}),
    ...(u.senha2 ? { dirHash: panel.hashPassword(u.senha2) } : {}),
  })),
}, process.env.PANEL_API_KEY);
await painel('syncParticipants', { records }, process.env.PANEL_API_KEY);

async function login(id) {
  const u = USERS.find((x) => x.id === id);
  const r = await painel('login', { username: id, password: u.senha });
  if (r.status !== 200) throw new Error(`login ${id}: ${r.status}`);
  return r.data.token;
}
const tokDanilo = await login('danilo');
const tokSueli = await login('sueli');
const tokAline = await login('aline');
{
  let r = await painel('saveIdentification', { token: tokDanilo, nome: 'Danilo Teste', cargo: 'Recrutador', nomeFantasia: 'Empresa Teste', cnpj: CNPJ_A, centroCusto: 'Matriz', emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });
  check('setup: Danilo identificado', r.status === 200, `status=${r.status}`);
  r = await painel('saveIdentification', { token: tokSueli, nome: 'Sueli Teste', cargo: 'Recrutadora', nomeFantasia: 'Outra Empresa', cnpj: CNPJ_B, centroCusto: 'Filial', emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });
  check('setup: Sueli identificada (outra empresa)', r.status === 200, `status=${r.status}`);
  r = await painel('saveIdentification', { token: tokAline, nome: 'Aline Teste', cargo: 'Diretora de RH', nomeFantasia: 'Empresa Teste', cnpj: CNPJ_A, centroCusto: 'Matriz', senha2: '13572468', emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });
  check('setup: Aline identificada com diretoria desbloqueada', r.status === 200 && r.data.diretoriaDesbloqueada === true, `status=${r.status}`);
}

// ---------- 1) CONSULTA AUTOMÁTICA — participante ----------
{
  let r = await painel('lookupParticipant', { codigo: '7001' });
  check('sem sessão: lookup → 401 (e nada registra)', r.status === 401, `status=${r.status}`);
  r = await painel('lookupParticipant', { token: tokDanilo, codigo: '7001' });
  check('Danilo abre o cartão: consultations tem 1 abertura, dele', r.status === 200 && (r.data.cross.consultations || []).length === 1 && r.data.cross.consultations[0].nome === 'Danilo' && r.data.cross.consultations[0].meu === true, JSON.stringify(r.data.cross && r.data.cross.consultations));
  r = await painel('lookupParticipant', { token: tokDanilo, codigo: '7001' });
  check('Danilo abre DE NOVO: registra de novo (2 aberturas)', (r.data.cross.consultations || []).length === 2, JSON.stringify(r.data.cross.consultations));
  r = await painel('lookupParticipant', { token: tokSueli, codigo: '7001' });
  check('Sueli abre: 3 aberturas, a mais recente é a dela', (r.data.cross.consultations || []).length === 3 && r.data.cross.consultations[0].nome === 'Sueli', JSON.stringify(r.data.cross.consultations));
  check('consultedByOthers segue UM por recrutador (selo de sempre)', (r.data.cross.consultedByOthers || []).length === 1 && r.data.cross.consultedByOthers[0].nome === 'Danilo', JSON.stringify(r.data.cross.consultedByOthers));
  // A Área do Participante lê o MESMO mecanismo: as aberturas do painel
  // aparecem nas visualizacoes dela.
  const r1 = await area('solicitarConfirmacao', { celular: '11987654321' });
  check('Área: solicitar confirmação da 7001', r1.status === 200, `status=${r1.status}`);
  const cod = enviados.get('11987654321');
  const r2 = await area('confirmarCodigo', { celular: '11987654321', codigo: cod });
  check('Área: confirmar código gera a sessão dela', r2.status === 200 && Boolean(r2.data.token), `status=${r2.status}`);
  const r3 = await area('consultar', { token: r2.data.token, codigo: '7001' });
  const nomesVistos = (r3.data.visualizacoes || []).map((v) => v.nome);
  check('Área: visualizacoes mostram Danilo e Sueli (aberturas do painel)', r3.status === 200 && nomesVistos.includes('Danilo') && nomesVistos.includes('Sueli'), JSON.stringify(r3.data.visualizacoes));
  check('Área: as 3 aberturas aparecem (abriu de novo, conta de novo)', (r3.data.visualizacoes || []).length === 3, JSON.stringify(r3.data.visualizacoes));
}

// ---------- 2) RECEPCIONADO: currículo na ferramenta + abertura registra ----------
{
  const r1 = await area('solicitarConfirmacao', { celular: '11987654321' });
  const cod = enviados.get('11987654321');
  const r2 = await area('confirmarCodigo', { celular: '11987654321', codigo: cod });
  const r3 = await area('enviarCurriculo', { token: r2.data.token, codigo: '7001', nomeArquivo: 'cv-maria.pdf', arquivoBase64: b64(pdfFake(TEXTO_CV_7001)) });
  check('setup: 7001 enviou o currículo pela ferramenta', r3.status === 200, `status=${r3.status} ${JSON.stringify(r3.data)}`);
  const lista = await painel('listCurriculos', { token: tokDanilo });
  check('recepcionados: o currículo da 7001 está na pasta', (lista.data.itens || []).some((i) => String(i.codigo) === '7001'), JSON.stringify(lista.data.contadores));
  const antes = await painel('lookupParticipant', { token: tokSueli, codigo: '7001' });
  const nAntes = (antes.data.cross.consultations || []).length;
  const depois = await painel('lookupParticipant', { token: tokDanilo, codigo: '7001' });
  check('recepcionado: abrir o cartão dele registra a abertura (como o da lista de currículos faz)', (depois.data.cross.consultations || []).length === nAntes + 1 && Boolean(depois.data.curriculo), JSON.stringify(depois.data.cross.consultations && depois.data.cross.consultations.length));
}

// ---------- 3) IMPORTADO: vista registrada + quem viu ----------
let idImp = null;
let codigoImp = null;
{
  let r = await painel('importCurriculos', { token: tokAline, arquivos: [{ nomeArquivo: 'cv-carlos.pdf', arquivoBase64: b64(pdfFake(TEXTO_IMP)) }] });
  check('setup: Aline (diretoria) importa um currículo', r.status === 200 && r.data.importados === 1, `status=${r.status} ${JSON.stringify(r.data)}`);
  idImp = ((r.data.resultados || [])[0] || {}).id;
  codigoImp = ((r.data.resultados || [])[0] || {}).codigo;
  check('setup: importado ganhou código IMP', codigoImp === 'IMP-0001', String(codigoImp));

  r = await painel('registrarConsultaImportado', { id: idImp });
  check('sem sessão: registrarConsultaImportado → 401', r.status === 401, `status=${r.status}`);
  r = await painel('registrarConsultaImportado', { token: tokDanilo, id: 'lixo' });
  check('id malformado → 400', r.status === 400, `status=${r.status}`);
  r = await painel('registrarConsultaImportado', { token: tokDanilo, id: 'imp-zzzz-zzzzzzzz' });
  check('importado inexistente → 404', r.status === 404, `status=${r.status}`);
  r = await painel('registrarConsultaImportado', { token: tokDanilo, id: idImp });
  check('Danilo abre o cartão do importado: 1 vista, a dele (a tentativa sem sessão NÃO contou)', r.status === 200 && (r.data.curriculoImportado.visualizacoes || []).length === 1 && r.data.curriculoImportado.visualizacoes[0].nome === 'Danilo', JSON.stringify(r.data.curriculoImportado && r.data.curriculoImportado.visualizacoes));
  r = await painel('registrarConsultaImportado', { token: tokDanilo, id: idImp });
  check('Danilo abre de novo: 2 vistas', (r.data.curriculoImportado.visualizacoes || []).length === 2, JSON.stringify(r.data.curriculoImportado.visualizacoes));
  // Consulta pelos dígitos do IMP: também abre (e registra) o cartão.
  r = await painel('lookupParticipant', { token: tokSueli, codigo: '1' });
  check('consulta "1": só o importado volta, com a vista da Sueli registrada (3 no total)', r.status === 200 && r.data.participant === null && (r.data.curriculoImportado.visualizacoes || []).length === 3 && r.data.curriculoImportado.visualizacoes[0].nome === 'Sueli', JSON.stringify(r.data.curriculoImportado && r.data.curriculoImportado.visualizacoes));
  check('consulta "1": o importado volta com myFoldersImp', Array.isArray(r.data.curriculoImportado.myFoldersImp), JSON.stringify(r.data.curriculoImportado.myFoldersImp));
}

// ---------- 4) PASTAS EM TODO LUGAR ----------
{
  let r = await painel('toggleFolderImportado', { token: tokDanilo, id: idImp, folder: 'banco' });
  check('Danilo manda o importado pra pasta Banco', r.status === 200 && r.data.saved === true && r.data.myFoldersImp.includes('banco'), `status=${r.status} ${JSON.stringify(r.data)}`);
  r = await painel('toggleFolderImportado', { token: tokDanilo, id: idImp, folder: 'pasta-que-nao-existe' });
  check('pasta inválida no importado → 400', r.status === 400, `status=${r.status}`);
  r = await painel('toggleFolderImportado', { token: tokDanilo, id: 'imp-zzzz-zzzzzzzz', folder: 'banco' });
  check('importado inexistente na pasta → 404', r.status === 404, `status=${r.status}`);
  r = await painel('toggleFolder', { token: tokDanilo, codigo: '7002', folder: 'banco' });
  check('pasta de participante segue funcionando (7002 no Banco)', r.status === 200 && r.data.saved === true, `status=${r.status}`);
  r = await painel('listMyFolders', { token: tokDanilo });
  const banco = (r.data.folders || {}).banco || [];
  check('listMyFolders: Banco tem o PARTICIPANTE 7002 e o IMPORTADO IMP-0001 lado a lado', banco.some((p) => String(p.codigo) === '7002' && p.origem !== 'importado') && banco.some((p) => p.codigo === 'IMP-0001' && p.origem === 'importado'), JSON.stringify(banco.map((p) => p.codigo)));
  const impNaPasta = banco.find((p) => p.codigo === 'IMP-0001');
  check('cartão do importado na pasta traz os dados dele (nome/celular extraídos)', Boolean(impNaPasta && impNaPasta.dados && impNaPasta.dados.celular === '11987650043'), JSON.stringify(impNaPasta));
}

// ---------- 5) CEP: pastas e vista nos resultados ----------
{
  let r = await painel('buscarPorCep', { cep: '01311-200', raioKm: 10 });
  check('sem sessão: buscarPorCep → 401', r.status === 401, `status=${r.status}`);
  r = await painel('buscarPorCep', { token: tokDanilo, cep: '01311-200', raioKm: 10 });
  const todos = [...(r.data.dentro || []), ...(r.data.mesmaCidade || []), ...(r.data.mesmoEstado || []), ...(r.data.semLocalizacao || [])];
  const impCep = todos.find((i) => i.origem === 'importado' && i.codigo === 'IMP-0001');
  check('CEP: o importado aparece no resultado COM myFoldersImp (já está no Banco dele)', Boolean(impCep) && Array.isArray(impCep.myFoldersImp) && impCep.myFoldersImp.includes('banco'), JSON.stringify(impCep));
  const recCep = todos.find((i) => i.origem === 'recepcionado' && String(i.codigo) === '7001');
  check('CEP: o recepcionado segue com myFolders (de sempre)', Boolean(recCep) && Array.isArray(recCep.myFolders), JSON.stringify(recCep));
  r = await painel('toggleFolderImportado', { token: tokDanilo, codigoImp: 'IMP-0001', folder: 'aprovados' });
  check('pasta pelo resultado do CEP (via código IMP): aprovados salva', r.status === 200 && r.data.saved === true, `status=${r.status} ${JSON.stringify(r.data)}`);
  const r2 = await painel('buscarPorCep', { token: tokDanilo, cep: '01311-200', raioKm: 10 });
  const todos2 = [...(r2.data.dentro || []), ...(r2.data.mesmaCidade || []), ...(r2.data.mesmoEstado || []), ...(r2.data.semLocalizacao || [])];
  const impCep2 = todos2.find((i) => i.origem === 'importado' && i.codigo === 'IMP-0001');
  check('CEP de novo: myFoldersImp reflete banco + aprovados', Boolean(impCep2) && impCep2.myFoldersImp.includes('banco') && impCep2.myFoldersImp.includes('aprovados'), JSON.stringify(impCep2 && impCep2.myFoldersImp));
}

// ---------- 6) DOCUMENTOS DA CONTRATAÇÃO ----------
let docContrato = null;
let docModelo = null;
{
  let r = await painel('anexarDocumentoContratacao', { token: tokDanilo, codigo: '7002', categoria: 'Contrato de trabalho', nomeArquivo: 'contrato.pdf', arquivoBase64: b64(pdfFake(['Contrato de trabalho fictício.'])) });
  check('anexar SEM contratação registrada → 400', r.status === 400, `status=${r.status} ${JSON.stringify(r.data)}`);
  r = await painel('registerHiring', { token: tokDanilo, codigo: '7001', regime: 'CLT', unidade: 'Matriz', equipe: 'Vendas', setor: 'Comercial' });
  check('setup: Danilo registra a contratação da 7001 (CLT)', r.status === 200, `status=${r.status} ${JSON.stringify(r.data)}`);
  r = await painel('anexarDocumentoContratacao', { token: tokDanilo, codigo: '7001', categoria: 'Categoria inventada', nomeArquivo: 'contrato.pdf', arquivoBase64: b64(pdfFake(['Contrato.'])) });
  check('categoria fora da lista fechada → 400', r.status === 400, `status=${r.status}`);
  r = await painel('anexarDocumentoContratacao', { token: tokDanilo, codigo: '7001', categoria: 'Contrato de trabalho', nomeArquivo: 'contrato.txt', arquivoBase64: b64(Buffer.from('isto não é um documento de verdade, é texto puro.')) });
  check('formato inválido → 400', r.status === 400, `status=${r.status}`);
  r = await painel('anexarDocumentoContratacao', { token: tokDanilo, codigo: '7001', categoria: 'Contrato de trabalho', nomeArquivo: 'contrato-longo.pdf', arquivoBase64: b64(pdfFake(['Contrato.'], 31)) });
  check('documento de 31 páginas → 400 (teto de documento é 30, não o de currículo)', r.status === 400, `status=${r.status} ${JSON.stringify(r.data)}`);
  r = await painel('anexarDocumentoContratacao', { codigo: '7001', categoria: 'Contrato de trabalho', nomeArquivo: 'contrato.pdf', arquivoBase64: b64(pdfFake(['Contrato.'])) });
  check('sem sessão: anexar → 401', r.status === 401, `status=${r.status}`);
  r = await painel('anexarDocumentoContratacao', { token: tokDanilo, codigo: '7001', categoria: 'Contrato de trabalho', nomeArquivo: 'contrato-maria.pdf', arquivoBase64: b64(pdfFake(['Contrato de trabalho fictício da Maria Clara.'])) });
  check('anexar o contrato → 200 com docId', r.status === 200 && /^doc-[a-z0-9]+-[a-z0-9]+$/i.test(r.data.documento.docId || ''), `status=${r.status} ${JSON.stringify(r.data)}`);
  docContrato = r.data.documento;
  r = await painel('anexarDocumentoContratacao', { token: tokDanilo, codigo: '7001', categoria: 'Modelo de contrato', nomeArquivo: 'modelo-clt.pdf', arquivoBase64: b64(pdfFake(['Modelo de contrato CLT fictício.'])) });
  check('anexar um MODELO de contrato → 200', r.status === 200, `status=${r.status}`);
  docModelo = r.data.documento;
  r = await painel('listarDocumentosContratacao', { token: tokSueli, codigo: '7001' });
  check('listar (outra empresa logada): 2 documentos, com categoria e quem anexou', r.status === 200 && (r.data.documentos || []).length === 2 && r.data.documentos.every((d) => d.anexadoPor && d.anexadoPor.nome === 'Danilo') && r.data.temContratacao === true, JSON.stringify(r.data.documentos));
  const semTok = await fetch(`${base}/api/panel?action=verDocumento&codigo=7001&docId=${encodeURIComponent(docContrato.docId)}`);
  check('GET verDocumento SEM sessão → 401', semTok.status === 401, `status=${semTok.status}`);
  const comTok = await fetch(`${base}/api/panel?action=verDocumento&token=${encodeURIComponent(tokSueli)}&codigo=7001&docId=${encodeURIComponent(docContrato.docId)}`);
  check('GET verDocumento COM sessão → 200 inline', comTok.status === 200 && String(comTok.headers.get('content-disposition') || '').startsWith('inline'), `status=${comTok.status}`);
  const dlTok = await fetch(`${base}/api/panel?action=downloadDocumento&token=${encodeURIComponent(tokSueli)}&codigo=7001&docId=${encodeURIComponent(docContrato.docId)}`);
  check('GET downloadDocumento COM sessão → 200 attachment', dlTok.status === 200 && String(dlTok.headers.get('content-disposition') || '').startsWith('attachment'), `status=${dlTok.status}`);
  r = await painel('listarModelosContrato', { token: tokSueli });
  check('biblioteca de modelos: a Sueli (outra empresa) VÊ o modelo anexado na contratação da Empresa Teste', r.status === 200 && (r.data.modelos || []).some((d) => d.docId === docModelo.docId), JSON.stringify(r.data.modelos));
  r = await painel('excluirDocumentoContratacao', { token: tokDanilo, codigo: '7001', docId: docContrato.docId });
  check('excluir documento SEM diretoria → 403', r.status === 403, `status=${r.status}`);
  r = await painel('excluirDocumentoContratacao', { token: tokAline, codigo: '7001', docId: docContrato.docId });
  check('excluir documento COM diretoria desbloqueada → 200', r.status === 200, `status=${r.status} ${JSON.stringify(r.data)}`);
  r = await painel('listarDocumentosContratacao', { token: tokDanilo, codigo: '7001' });
  check('depois da exclusão resta só o modelo', (r.data.documentos || []).length === 1 && r.data.documentos[0].docId === docModelo.docId, JSON.stringify(r.data.documentos));
}

// ---------- 7) EXCLUSÃO DEFINITIVA apaga os documentos ----------
{
  let r = await painel('excluirParticipante', { token: tokAline, codigo: '7001' });
  check('exclusão definitiva da 7001 (diretoria) → 200 e contou os documentos apagados', r.status === 200 && (r.data.resumo.documentosApagados || 0) >= 1, `status=${r.status} ${JSON.stringify(r.data.resumo)}`);
  const get = await fetch(`${base}/api/panel?action=verDocumento&token=${encodeURIComponent(tokAline)}&codigo=7001&docId=${encodeURIComponent(docModelo.docId)}`);
  check('GET do documento após a exclusão definitiva → 404', get.status === 404, `status=${get.status}`);
  r = await painel('listarModelosContrato', { token: tokSueli });
  check('biblioteca de modelos perdeu o modelo da excluída', !(r.data.modelos || []).some((d) => d.docId === docModelo.docId), JSON.stringify(r.data.modelos));
}

// ---------- 8) EXCLUIR O IMPORTADO limpa as pastas ----------
{
  let r = await painel('excluirCurriculoImportado', { token: tokAline, id: idImp });
  check('Aline (diretoria) exclui o importado', r.status === 200, `status=${r.status}`);
  r = await painel('listMyFolders', { token: tokDanilo });
  const todas = Object.values(r.data.folders || {}).flat();
  check('pastas do Danilo: NENHUMA menção ao IMP-0001 excluído', !todas.some((p) => p.codigo === 'IMP-0001'), JSON.stringify(todas.map((p) => p.codigo)));
  check('pastas do Danilo: o participante 7002 continua lá (nada quebrou)', todas.some((p) => String(p.codigo) === '7002'), JSON.stringify(todas.map((p) => p.codigo)));
}

console.log(`\nRESULTADO: ${pass} PASS · ${fail} FAIL`);
server.close();
process.exit(fail ? 1 : 0);
