// TESTE — BLOQUEIO DE MENOR DE 18 NA INSCRIÇÃO (Etapa 84, ordem do
// Augusto em 29 dez 2026, 20:37): "na hora que vai se inscrever
// para a vaga também. Se é menor, não é para aceitar. A vaga não
// tem disponibilidade para menores."
// Prova, de ponta a ponta (KV local, painel + área no mesmo
// servidor, como nos demais testes):
//   - menor COMPROVADO pela data completa, pelo ano sozinho ou
//     pela idade declarada → concluirEnvio responde 403 com
//     menorDeIdade=true, SEM código, SEM registro no painel e com
//     o anexo temporário apagado;
//   - FRONTEIRA (só o ano de quem faz 18 neste ano civil, sem
//     mês/dia) → o envio CONCLUI e o registro nasce com
//     alertaIdade=true (âmbar) no painel, com o motivo;
//   - adulto com data completa e candidato sem data nenhuma →
//     fluxo normal, sem alerta (o "recebe tudo" segue intacto);
//   - a avaliação unitária (avaliarIdadeDoTexto) com "hoje" fixo:
//     idade exata no dia (véspera do aniversário de 18 = menor;
//     aniversário já passado = maior), formato Catho, data por
//     extenso e as guardas de contexto ("anos de experiência" NÃO
//     é idade; data de evento NÃO é nascimento).
// TUDO fictício. Rode: node test/teste-bloqueio-menor.mjs
import http from 'node:http';
import { createRequire } from 'node:module';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = process.env.PANEL_API_KEY || 'chave-teste-local-bloqueio-menor';

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');
const curriculo = require('../api/_curriculo.js');

// ---------- fixture: PDF mínimo (mesma técnica dos demais testes) ----------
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
const cvCom = (linhaNascimento, celular) => [
  'Fulano Amostra Teste',
  'E-mail: fulano.teste@exemplo.com',
  `WhatsApp: (${celular.slice(0, 2)}) ${celular.slice(2, 7)}-${celular.slice(7)}`,
  ...(linhaNascimento ? [linhaNascimento] : []),
  'CEP: 01311-200',
  'São Paulo - SP',
  'Experiência com vendas e atendimento ao público.',
];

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
const area = (action, extra) => call('/api/participante', action, extra);
const b64 = (buf) => buf.toString('base64');

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}

// ---------- unidade: a avaliação com "hoje" FIXO (29/12/2026) ----------
const HOJE = { ano: 2026, mes: 12, dia: 29 };
const av = (texto) => curriculo.avaliarIdadeDoTexto(texto, texto.toLowerCase(), HOJE);
check('unidade: data completa 10/05/2010 → menor (16 anos)', av('nascimento: 10/05/2010').decisao === 'menor');
check('unidade: Catho "Data de nascimento 02/02/2012" → menor (14 anos)', av('dados pessoais\ndata de nascimento 02/02/2012').decisao === 'menor');
check('unidade: "nascido em 15 de março de 2011" → menor (15 anos)', av('nascido em 15 de marco de 2011').decisao === 'menor');
check('unidade: só o ano 2010 → menor certo', av('nascimento: 2010').decisao === 'menor');
check('unidade: só o ano 2008 → FRONTEIRA com o motivo do ano', (() => { const r = av('nascimento: 2008'); return r.decisao === 'fronteira' && /2008/.test(r.motivo || ''); })());
check('unidade: data completa 10/05/2008 (já fez 18) → maior', av('nascimento: 10/05/2008').decisao === 'maior');
check('unidade: data completa 30/12/2008 (faz 18 amanhã) → menor', av('nascimento: 30/12/2008').decisao === 'menor');
check('unidade: só o ano 1990 → maior', av('nascimento: 1990').decisao === 'maior');
check('unidade: "Idade: 17 anos" → menor', av('idade: 17 anos').decisao === 'menor');
check('unidade: "tenho 17 anos" → menor', av('tenho 17 anos e procuro meu primeiro emprego').decisao === 'menor');
check('unidade: "Idade: 30 anos" → maior', av('idade: 30 anos').decisao === 'maior');
check('unidade: "20 anos de experiência" NÃO é idade → sem-data', av('profissional com 20 anos de experiencia em vendas').decisao === 'sem-data');
check('unidade: data de evento "Atualizado em 14/07/2021" NÃO é nascimento → sem-data', av('curriculo atualizado em 14/07/2021').decisao === 'sem-data');
check('unidade: texto sem nascimento nenhum → sem-data', av('maria silva, experiencia com vendas e atendimento').decisao === 'sem-data');

// ---------- preparação: recrutador para conferir o painel ----------
const USERS = [{ id: 'danilo', label: 'Danilo', role: 'recruiter', senha: 'Teste!Danilo#2026' }];
await painel('seedUsers', { users: USERS.map((u) => ({ id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha) })) }, process.env.PANEL_API_KEY);
let r = await painel('login', { username: 'danilo', password: USERS[0].senha });
const tokDanilo = r.data.token;
function cnpjTeste(base12) {
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const rr = s % 11; return rr < 2 ? 0 : 11 - rr; };
  return base12 + String(dig(base12)) + String(dig(base12 + dig(base12)));
}
await painel('saveIdentification', { token: tokDanilo, nome: 'Danilo Teste', cargo: 'Recrutador', nomeFantasia: 'Empresa Teste', cnpj: cnpjTeste('112223330001'), centroCusto: 'Matriz', emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });

const ANO = new Date().getFullYear();
async function enviar(linhaNascimento, celular) {
  const est = await area('estagiarCurriculo', { nomeArquivo: 'cv.pdf', arquivoBase64: b64(pdfFake(cvCom(linhaNascimento, celular))) });
  if (est.status !== 200) throw new Error(`estagiar falhou: ${est.status} ${JSON.stringify(est.data)}`);
  const stagedToken = est.data.stagedToken;
  const conc = await area('concluirEnvio', {
    stagedToken, celular, nome: 'Fulano Amostra Teste',
    destinos: { banco: { area: 'Vendas' } },
  });
  return { stagedToken, conc };
}
async function totalNoPainel() {
  const l = await painel('listParticipants', { token: tokDanilo });
  return [...(l.data.completos || []), ...(l.data.outros || []), ...(l.data.soParticiparam || [])];
}

// ---------- 1) menor pela DATA COMPLETA → 403 e nada nasce ----------
const CEL_MENOR = '11911110001';
{
  const { stagedToken, conc } = await enviar(`Nascimento: 10/05/${ANO - 16}`, CEL_MENOR);
  check('menor (data completa): concluir → 403 com menorDeIdade e a mensagem dos 18 anos',
    conc.status === 403 && conc.data.menorDeIdade === true && /18 anos/.test(conc.data.error || '') && !conc.data.codigo,
    `status=${conc.status} ${JSON.stringify(conc.data)}`);
  const depois = await area('estagiadoResumo', { stagedToken });
  check('menor (data completa): o anexo temporário foi apagado (resumo → 404)', depois.status === 404, `status=${depois.status}`);
  const todos = await totalNoPainel();
  check('menor (data completa): NENHUM registro nasceu no painel', todos.length === 0, JSON.stringify(todos.map((p) => p.celular)));
}

// ---------- 2) menor pelo ANO sozinho e pela IDADE declarada ----------
{
  const a = await enviar(`Nascimento: ${ANO - 15}`, '11911110002');
  check('menor (só o ano, 15): concluir → 403 menorDeIdade', a.conc.status === 403 && a.conc.data.menorDeIdade === true, `status=${a.conc.status}`);
  const b = await enviar('Idade: 17 anos', '11911110003');
  check('menor (idade declarada 17): concluir → 403 menorDeIdade', b.conc.status === 403 && b.conc.data.menorDeIdade === true, `status=${b.conc.status}`);
  const todos = await totalNoPainel();
  check('menor (ano/idade): painel continua vazio', todos.length === 0, JSON.stringify(todos.map((p) => p.celular)));
}

// ---------- 3) o MESMO celular do menor, agora com CV adulto → nasce ----------
{
  const { conc } = await enviar(`Nascimento: 10/05/${ANO - 30}`, CEL_MENOR);
  check('adulto no celular antes bloqueado: concluir → 200 e o código nasce (nada tinha sido gravado)',
    conc.status === 200 && /^\d+$/.test(String(conc.data.codigo || '')), `status=${conc.status} ${JSON.stringify(conc.data)}`);
  const look = await painel('lookupParticipant', { token: tokDanilo, codigo: String(conc.data.codigo) });
  check('adulto: registro SEM alerta de idade', look.status === 200 && look.data.participant && !look.data.participant.alertaIdade,
    JSON.stringify(look.data.participant || {}));
}

// ---------- 4) FRONTEIRA: só o ano de quem faz 18 neste ano → entra com alerta ----------
{
  const { conc } = await enviar(`Nascimento: ${ANO - 18}`, '11911110004');
  check('fronteira (só o ano): concluir → 200 e o código nasce', conc.status === 200 && /^\d+$/.test(String(conc.data.codigo || '')),
    `status=${conc.status} ${JSON.stringify(conc.data)}`);
  const look = await painel('lookupParticipant', { token: tokDanilo, codigo: String(conc.data.codigo) });
  check('fronteira: registro nasce com alertaIdade=true e o motivo cita o ano',
    look.status === 200 && look.data.participant && look.data.participant.alertaIdade === true
    && String(look.data.participant.alertaIdadeMotivo || '').includes(String(ANO - 18)),
    JSON.stringify(look.data.participant || {}));
  const todos = await totalNoPainel();
  const card = todos.find((p) => p.codigo === String(conc.data.codigo));
  check('fronteira: o cartão da LISTA também carrega o alerta (cardResumo)', Boolean(card) && card.alertaIdade === true, JSON.stringify(card || {}));
}

// ---------- 5) sem data nenhuma → fluxo normal, sem alerta ----------
{
  const { conc } = await enviar(null, '11911110005');
  check('sem data no currículo: concluir → 200 (recebe tudo segue intacto)', conc.status === 200 && /^\d+$/.test(String(conc.data.codigo || '')),
    `status=${conc.status} ${JSON.stringify(conc.data)}`);
  const look = await painel('lookupParticipant', { token: tokDanilo, codigo: String(conc.data.codigo) });
  check('sem data: registro SEM alerta de idade', look.status === 200 && look.data.participant && !look.data.participant.alertaIdade,
    JSON.stringify(look.data.participant || {}));
}

console.log(`\nTOTAL: ${pass} PASS · ${fail} FAIL`);
server.close();
process.exit(fail ? 1 : 0);
