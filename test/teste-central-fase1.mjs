// Teste da CENTRAL DIGITAL — FASE 1 (25 dez 2026; desenho combinado
// aprovado pelo Augusto às 19:19 e implantação autorizada às 19:21):
//   (a) RECEBE TUDO, ALERTA DEPOIS — o envio NÃO barra mais por dado
//       pessoal em excesso (revê a Etapa 40): o currículo é
//       recepcionado, o Código Único nasce, o resultado do Desafio
//       nasce NA RECEPÇÃO, a pasta "⏳ Aguardando o candidato" NÃO
//       recebe ninguém novo e o contador de barrados NÃO anda. O
//       excesso vira o ALERTA AMIGÁVEL do segundo acesso (consultar):
//       cartão âmbar, Trocar apaga/recalcula, Deixar dispensa — e um
//       arquivo novo com excesso REARMA o alerta.
//   (b) TELA FINAL COMBINADA — a resposta do concluirEnvio traz nome,
//       vaga/empresa e o botão de WhatsApp com a mensagem JÁ
//       PREENCHIDA (primeiro nome + Código Único + vaga; Banco:
//       destino + área). Modalidade A: SEM botão. Sem link: número
//       oficial. A mensagem NUNCA leva pontuação nem documento.
//   (c) LINK EXCLUSIVO por vaga/empresa — ações vagaLink* do painel
//       (só admin), resolverVagaLink público (sem vazar o número),
//       o texto da vaga do link manda sobre o digitado e o vínculo
//       (vagaLinkId/empresaNome/modalidade) nasce no registro.
// API real (KV em memória, provedor falso). TUDO fictício.
// Rode: node test/teste-central-fase1.mjs
import http from 'node:http';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = 'chave-teste-central-fase1';

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');
const curriculoMod = require('../api/_curriculo.js');

// ---------- fixtures: PDF mínimo ----------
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
const limpo = (nome, cel) => [
  nome, 'E-mail: teste@exemplo.com', `WhatsApp: ${cel}`,
  'Nascimento: 10/05/1995', 'CEP: 01311-200', 'São Paulo - SP',
  'Experiência com vendas e atendimento ao público.',
];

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
const area = (action, extra) => call('/api/participante', action, extra);
const painel = (action, extra, key) => call('/api/panel', action, extra, key);
const KEY = process.env.PANEL_API_KEY;
const DIA_HOJE = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const statsHoje = () => painel('estatisticasPendentes', { dia: DIA_HOJE }, KEY);
const b64 = (buf) => buf.toString('base64');
async function estagiar(nomeArquivo, buf) {
  const r = await area('estagiarCurriculo', { nomeArquivo, arquivoBase64: b64(buf) });
  if (r.status !== 200) throw new Error(`estagiar ${nomeArquivo}: ${r.status} ${JSON.stringify(r.data)}`);
  return r.data.stagedToken;
}
async function enviar(nomeArquivo, buf, celular, nome, destinos = { banco: { area: 'Vendas' } }, extra = {}) {
  const stagedToken = await estagiar(nomeArquivo, buf);
  return area('concluirEnvio', { stagedToken, celular, nome, destinos, ...extra });
}
async function confirmar(celular) {
  const r1 = await area('solicitarConfirmacao', { celular });
  if (r1.status !== 200) throw new Error(`solicitarConfirmacao ${celular}: ${r1.status}`);
  const r2 = await area('confirmarCodigo', { celular, codigo: enviados.get(celular) });
  if (r2.status !== 200) throw new Error(`confirmarCodigo ${celular}: ${r2.status}`);
  return r2.data.token;
}
function cnpjTeste(base12) {
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const rr = s % 11; return rr < 2 ? 0 : 11 - rr; };
  return base12 + String(dig(base12)) + String(dig(base12 + dig(base12)));
}

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}

// ---------- preparação: usuários do painel ----------
const USERS = [
  { id: 'augusto', label: 'Augusto', role: 'admin', senha: 'Teste!Augusto#2026' },
  { id: 'danilo', label: 'Danilo', role: 'recruiter', senha: 'Teste!Danilo#2026' },
];
await painel('seedUsers', { users: USERS.map((u) => ({ id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha) })) }, KEY);
const tokAugusto = (await painel('login', { username: 'augusto', password: USERS[0].senha })).data.token;
const tokDanilo = (await painel('login', { username: 'danilo', password: USERS[1].senha })).data.token;
for (const [tok, quem] of [[tokAugusto, 'Augusto'], [tokDanilo, 'Danilo']]) {
  await painel('saveIdentification', { token: tok, nome: `${quem} Teste`, cargo: 'Recrutador', nomeFantasia: 'Empresa Teste', cnpj: cnpjTeste('112223330001'), centroCusto: 'Matriz', emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });
}
check('preparação: logins do painel funcionando', Boolean(tokAugusto) && Boolean(tokDanilo));

/* ============ A) RECEBE TUDO: envio com CPF é RECEPCIONADO ============ */
const CEL_A = '11982000001';
let codA = '';
{
  const antes = await statsHoje();
  const r = await enviar('cv-cpf.pdf', pdfFake([...limpo('Recebe Tudo Teste', '(11) 98200-0001'), 'CPF: 529.982.247-25']), CEL_A, 'Recebe Tudo Teste');
  codA = String(r.data.codigo || '');
  check('A1 envio com CPF → 200 RECEPCIONADO (sem pendente)', r.status === 200 && Boolean(codA) && !r.data.pendente, `status=${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);
  check('A2 a resposta traz o currículo recepcionado', Boolean(r.data.curriculo), JSON.stringify(r.data).slice(0, 200));
  const depois = await statsHoje();
  check('A3 contador do dia: recebidos +1 e barrados NÃO anda', (depois.data.recebidos || 0) === (antes.data.recebidos || 0) + 1 && (depois.data.barrados || 0) === (antes.data.barrados || 0), JSON.stringify(depois.data));
  const rp = await painel('lookupParticipant', { token: tokDanilo, codigo: codA });
  check('A4 o painel ENXERGA o participante na hora', rp.status === 200 && rp.data.participant && rp.data.participant.nome === 'Recebe Tudo Teste', `status=${rp.status}`);
  const rl = await painel('listCurriculos', { token: tokDanilo });
  check('A5 o currículo aparece na lista de recepcionados', (rl.data.itens || []).some((i) => String(i.codigo) === codA));
  const rpend = await painel('listPendentes', { token: tokDanilo });
  check('A6 a pasta "Aguardando o candidato" NÃO recebeu ninguém', !(rpend.data.itens || []).some((i) => String(i.codigo) === codA) && (rpend.data.total || 0) === 0, JSON.stringify(rpend.data).slice(0, 160));
}

/* ============ B) O ALERTA AMIGÁVEL DO SEGUNDO ACESSO ============ */
{
  const tok = await confirmar(CEL_A);
  let r = await area('consultar', { token: tok, codigo: codA });
  check('B1 consultar traz o alertaExcesso com o motivo certo', r.status === 200 && r.data.alertaExcesso && JSON.stringify(r.data.alertaExcesso.motivos) === JSON.stringify(['número de documento pessoal']), `status=${r.status} ${JSON.stringify(r.data.alertaExcesso || null)}`);
  check('B2 o currículo segue presente e valendo (nada travado)', Boolean(r.data.curriculo) && r.data.pendente === null, JSON.stringify(r.data).slice(0, 160));
  r = await area('dispensarAlertaExcesso', { token: tok, codigo: codA });
  check('B3 "Deixar como está" → 200 e o alerta some da resposta', r.status === 200 && r.data.alertaExcesso === null, JSON.stringify(r.data));
  r = await area('consultar', { token: tok, codigo: codA });
  check('B4 consultar depois da dispensa → sem alerta', r.data.alertaExcesso === null, JSON.stringify(r.data.alertaExcesso));
  // Troca por arquivo LIMPO: segue sem alerta (e o arquivo substitui).
  r = await area('enviarCurriculo', { token: tok, codigo: codA, caminho: 'banco', areaInteresse: 'Vendas', nomeArquivo: 'cv-limpo.pdf', arquivoBase64: b64(pdfFake(limpo('Recebe Tudo Teste', '(11) 98200-0001'))) });
  check('B5 troca por arquivo limpo → resposta sem alerta', r.status === 200 && r.data.alertaExcesso === null, `status=${r.status} ${JSON.stringify(r.data).slice(0, 160)}`);
  // Troca por arquivo COM excesso (endereço): o alerta REARMA, com o
  // motivo novo — mesmo depois de dispensado uma vez.
  r = await area('enviarCurriculo', { token: tok, codigo: codA, caminho: 'banco', areaInteresse: 'Vendas', nomeArquivo: 'cv-end.pdf', arquivoBase64: b64(pdfFake([...limpo('Recebe Tudo Teste', '(11) 98200-0001'), 'Endereço: Rua das Flores, 123 - Centro'])) });
  check('B6 troca com excesso novo → o alerta REARMA com o motivo novo', r.status === 200 && r.data.alertaExcesso && JSON.stringify(r.data.alertaExcesso.motivos) === JSON.stringify(['endereço completo da sua casa']), `status=${r.status} ${JSON.stringify(r.data.alertaExcesso || null)}`);
  r = await area('consultar', { token: tok, codigo: codA });
  check('B7 consultar confirma o alerta rearmado', r.data.alertaExcesso && r.data.alertaExcesso.motivos.length === 1, JSON.stringify(r.data.alertaExcesso));
  // E trocar por limpo de novo APAGA o registro de vez.
  r = await area('enviarCurriculo', { token: tok, codigo: codA, caminho: 'banco', areaInteresse: 'Vendas', nomeArquivo: 'cv-limpo2.pdf', arquivoBase64: b64(pdfFake(limpo('Recebe Tudo Teste', '(11) 98200-0001'))) });
  check('B8 troca limpa depois do rearmar → alerta apagado', r.status === 200 && r.data.alertaExcesso === null, JSON.stringify(r.data.alertaExcesso));
}

/* ============ C) O RESULTADO DO DESAFIO NASCE NA RECEPÇÃO ============ */
const CEL_C = '11982000002';
{
  const rr = await area('registrarResultado', { resultado: { desafio: 'Desafio das Profissões', area: 'Vendas', pontuacao: 800, acertos: 6, questoes_respondidas: 7, total_questoes: 7, nivel: 'Bem preparado', detalhe: '1) acertou', dificuldade: 'facil' } });
  const resTok = rr.data.resultadoToken;
  const r = await enviar('cv-pai.pdf', pdfFake([...limpo('Resultado Teste', '(11) 98200-0002'), 'Filiação: José da Silva']), CEL_C, 'Resultado Teste', { banco: { area: 'Vendas' } }, { resultadoTokens: [resTok], resultadoToken: resTok, anexarResultado: true });
  const codC = String(r.data.codigo || '');
  check('C1 envio com excesso + resultado → RECEPCIONADO com o resultado junto', r.status === 200 && Boolean(codC) && !r.data.pendente && r.data.resultadoAnexado === true, `status=${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);
  const rp = await painel('lookupParticipant', { token: tokDanilo, codigo: codC });
  check('C2 a pontuação 800 já está no cartão do painel', rp.status === 200 && Number(rp.data.participant.pontuacao) === 800, JSON.stringify(rp.data.participant || {}).slice(0, 200));
}

/* ============ D) LINK EXCLUSIVO: CRUD NO PAINEL (só admin) ============ */
let linkB = ''; let linkA = ''; let linkC = '';
{
  let r = await painel('vagaLinkSalvar', { token: tokDanilo, vagaTexto: 'Auxiliar de Estoque', empresaNome: 'Logística fictícia B', modalidade: 'B', whatsapp: '(11) 97777-0002' });
  check('D1 recrutador comum NÃO cria link (403)', r.status === 403, `status=${r.status}`);
  r = await painel('vagaLinkSalvar', { token: tokAugusto, vagaTexto: 'Auxiliar de Estoque', empresaNome: 'Logística Fictícia B', modalidade: 'B', whatsapp: '(11) 97777-0002', emailEntrega: 'rh@empresa-b.teste' });
  linkB = r.data.link ? r.data.link.id : '';
  check('D2 admin cria o link da Modalidade B', r.status === 200 && Boolean(linkB) && r.data.link.modalidade === 'B', `status=${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);
  check('D3 a URL do link sai pronta com ?vaga=<id>', r.data.url === `https://desafios.chancenavaga.com.br/desafios/profissoes.html?vaga=${linkB}`, r.data.url);
  r = await painel('vagaLinkSalvar', { token: tokAugusto, vagaTexto: 'Atendente de Loja', empresaNome: 'Varejo Fictício A', modalidade: 'A' });
  linkA = r.data.link ? r.data.link.id : '';
  check('D4 admin cria o link da Modalidade A', r.status === 200 && Boolean(linkA) && linkA !== linkB, JSON.stringify(r.data).slice(0, 160));
  r = await painel('vagaLinkSalvar', { token: tokAugusto, vagaTexto: 'Motorista de Entrega', empresaNome: 'Transportes Fictícios C', modalidade: 'C' });
  linkC = r.data.link ? r.data.link.id : '';
  check('D5 admin cria o link da Modalidade C', r.status === 200 && Boolean(linkC), JSON.stringify(r.data).slice(0, 160));
  r = await painel('vagaLinkListar', { token: tokAugusto });
  check('D6 a lista traz os 3 links', r.status === 200 && (r.data.links || []).length === 3, JSON.stringify(r.data).slice(0, 160));
  r = await painel('vagaLinkListar', { token: tokDanilo });
  check('D7 recrutador comum NÃO lista os links (403)', r.status === 403, `status=${r.status}`);
  r = await painel('vagaLinkSalvar', { token: tokAugusto, vagaTexto: 'X', empresaNome: 'Y', modalidade: 'Z' });
  check('D8 modalidade inválida → 400', r.status === 400, `status=${r.status}`);
}

/* ============ E) resolverVagaLink (público, sem vazar número) ============ */
{
  let r = await area('resolverVagaLink', { vagaLinkId: linkB });
  check('E1 link B resolve: vaga, modalidade e temWhats — ETAPA 98: SEM o nome da empresa na resposta', r.status === 200 && r.data.vagaTexto === 'Auxiliar de Estoque' && !('empresaNome' in r.data) && !JSON.stringify(r.data).includes('Logística Fictícia B') && r.data.modalidade === 'B' && r.data.temWhats === true, `status=${r.status} ${JSON.stringify(r.data)}`);
  check('E2 a resolução NÃO vaza o WhatsApp da empresa', !JSON.stringify(r.data).includes('97777') && !('whatsapp' in r.data), JSON.stringify(r.data));
  r = await area('resolverVagaLink', { vagaLinkId: linkA });
  check('E3 link A resolve com temWhats=false', r.status === 200 && r.data.modalidade === 'A' && r.data.temWhats === false, JSON.stringify(r.data));
  r = await area('resolverVagaLink', { vagaLinkId: 'link-que-nao-existe' });
  check('E4 link inexistente → 404', r.status === 404, `status=${r.status}`);
  r = await area('resolverVagaLink', { vagaLinkId: '../etc' });
  check('E5 id malformado → 404 (sem erro 500)', r.status === 404, `status=${r.status}`);
}

/* ============ F) ENVIO PELO LINK B: vínculo + botão da empresa ============ */
const CEL_F = '11982000003';
let codF = '';
{
  // O candidato digita um texto de vaga DIFERENTE: o do link manda.
  const r = await enviar('cv-link.pdf', pdfFake(limpo('Link Bee Teste', '(11) 98200-0003')), CEL_F, 'Link Bee Teste', { vaga: { texto: 'texto digitado qualquer', origem: 'LinkedIn', area: 'Logística' } }, { vagaLinkId: linkB });
  codF = String(r.data.codigo || '');
  check('F1 envio pelo link B → recepcionado', r.status === 200 && Boolean(codF) && !r.data.pendente, `status=${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);
  check('F2 a vaga da resposta é a DO LINK (não a digitada)', r.data.vagaTexto === 'Auxiliar de Estoque', JSON.stringify(r.data.vagaTexto));
  check('F3 a resposta traz nome completo — ETAPA 98: SEM o nome da empresa (ela fica só no registro interno)', r.data.nomeCompleto === 'Link Bee Teste' && !('empresaNome' in r.data) && !JSON.stringify(r.data).includes('Logística Fictícia B'), JSON.stringify(r.data).slice(0, 200));
  const w = r.data.whats || {};
  check('F4 o botão de WhatsApp existe e aponta pro número DA EMPRESA', typeof w.url === 'string' && w.url.startsWith('https://wa.me/5511977770002?text='), w.url);
  const msg = decodeURIComponent((w.url || '').split('?text=')[1] || '');
  check('F5 a mensagem leva primeiro nome + código + vaga', msg.includes('Nome: Link') && msg.includes(`Código Único: ${codF}`) && msg.includes('Vaga: Auxiliar de Estoque'), msg);
  check('F6 a mensagem NÃO leva pontuação, CPF nem código de validação', !/pontos|pontua|CPF|Validação/i.test(msg), msg);
  const rp = await painel('lookupParticipant', { token: tokDanilo, codigo: codF });
  check('F7 o vínculo nasceu no registro (vagaLinkId/empresa/modalidade)', rp.status === 200 && rp.data.participant.vagaLinkId === linkB && rp.data.participant.empresaNome === 'Logística Fictícia B' && rp.data.participant.modalidade === 'B', JSON.stringify(rp.data.participant || {}).slice(0, 240));
  check('F8 a vaga gravada é a do link', rp.data.participant.vaga === 'Auxiliar de Estoque', JSON.stringify(rp.data.participant && rp.data.participant.vaga));
}

/* ============ G) MODALIDADE A: sem botão; C e sem link: destino padrão (campanha 25 dez 2026: 2450-7370) ============ */
{
  let r = await enviar('cv-linka.pdf', pdfFake(limpo('Link Aaa Teste', '(11) 98200-0004')), '11982000004', 'Link Aaa Teste', { vaga: { texto: 'Atendente de Loja', origem: 'LinkedIn', area: 'Vendas' } }, { vagaLinkId: linkA });
  check('G1 Modalidade A → whats NULO (telefone da empresa não aparece)', r.status === 200 && r.data.whats === null, `status=${r.status} ${JSON.stringify(r.data.whats)}`);
  r = await enviar('cv-linkc.pdf', pdfFake(limpo('Link Cee Teste', '(11) 98200-0005')), '11982000005', 'Link Cee Teste', { vaga: { texto: 'Motorista de Entrega', origem: 'LinkedIn', area: 'Logística' } }, { vagaLinkId: linkC });
  // ETAPA 106 (31 dez 2026): a troca temporária da campanha foi REVERTIDA — o destino PADRÃO voltou ao oficial (11) 2450-7806; asserções G2/G3/I5 de volta pra 551124507806.
  check('G2 Modalidade C → botão no destino PADRÃO (oficial: 2450-7806)', r.status === 200 && r.data.whats && r.data.whats.url.startsWith('https://wa.me/551124507806?text='), JSON.stringify(r.data.whats || {}).slice(0, 160));
  r = await enviar('cv-semlink.pdf', pdfFake(limpo('Sem Link Teste', '(11) 98200-0006')), '11982000006', 'Sem Link Teste', { vaga: { texto: 'Vendedor Externo', origem: 'Indeed', area: 'Vendas' } });
  check('G3 sem link (vaga) → botão no destino PADRÃO (oficial: 2450-7806) com a vaga digitada', r.status === 200 && r.data.whats && r.data.whats.url.startsWith('https://wa.me/551124507806?text=') && decodeURIComponent(r.data.whats.url.split('?text=')[1]).includes('Vaga: Vendedor Externo'), JSON.stringify(r.data.whats || {}).slice(0, 200));
  r = await enviar('cv-banco.pdf', pdfFake(limpo('Banco Teste', '(11) 98200-0007')), '11982000007', 'Banco Teste', { banco: { area: 'Administração' } });
  const msgBanco = r.data.whats ? decodeURIComponent(r.data.whats.url.split('?text=')[1]) : '';
  check('G4 sem link (Banco) → mensagem com destino + área, sem linha de vaga', r.status === 200 && msgBanco.includes('Destino: Banco de Oportunidades') && msgBanco.includes('Área de interesse: Administração') && !msgBanco.includes('Vaga:'), msgBanco);
  r = await enviar('cv-dois.pdf', pdfFake(limpo('Dois Destinos Teste', '(11) 98200-0008')), '11982000008', 'Dois Destinos Teste', { vaga: { texto: 'Repositor', origem: 'Gupy', area: 'Logística' }, banco: { area: 'Logística' } });
  const msgDois = r.data.whats ? decodeURIComponent(r.data.whats.url.split('?text=')[1]) : '';
  check('G5 vaga + Banco juntos → a mensagem leva os DOIS destinos', r.status === 200 && msgDois.includes('Vaga: Repositor') && msgDois.includes('Destino: Banco de Oportunidades'), msgDois);
}

/* ============ H) LINK DESATIVADO não amarra mais ============ */
{
  let r = await painel('vagaLinkSalvar', { token: tokAugusto, id: linkC, vagaTexto: 'Motorista de Entrega', empresaNome: 'Transportes Fictícios C', modalidade: 'C', ativo: false });
  check('H1 admin desativa o link C', r.status === 200 && r.data.link.ativo === false, JSON.stringify(r.data).slice(0, 160));
  r = await area('resolverVagaLink', { vagaLinkId: linkC });
  check('H2 link desativado → resolver devolve 404', r.status === 404, `status=${r.status}`);
  r = await enviar('cv-linkoff.pdf', pdfFake(limpo('Link Off Teste', '(11) 98200-0009')), '11982000009', 'Link Off Teste', { vaga: { texto: 'Motorista de Entrega', origem: 'LinkedIn', area: 'Logística' } }, { vagaLinkId: linkC });
  check('H3 envio com link desativado segue NORMAL (sem vínculo)', r.status === 200 && Boolean(r.data.codigo), `status=${r.status}`);
  const rp = await painel('lookupParticipant', { token: tokDanilo, codigo: String(r.data.codigo) });
  check('H4 o registro NÃO ganhou vínculo do link desativado', rp.status === 200 && !rp.data.participant.vagaLinkId, JSON.stringify(rp.data.participant || {}).slice(0, 200));
  r = await painel('vagaLinkExcluir', { token: tokAugusto, id: linkC });
  check('H5 admin exclui o link', r.status === 200 && r.data.ok === true, JSON.stringify(r.data));
  r = await painel('vagaLinkListar', { token: tokAugusto });
  check('H6 a lista volta a ter 2 links', r.status === 200 && (r.data.links || []).length === 2, JSON.stringify(r.data).slice(0, 120));
}

/* ============ I) montarWhatsFinal (unidade) ============ */
{
  const M = participante.montarWhatsFinal;
  check('I1 função exportada pros testes', typeof M === 'function');
  const a = M({ link: { modalidade: 'A', whatsapp: '(11) 90000-0000' }, codigo: '12345678', nome: 'Maria Silva', destVaga: true, vagaTexto: 'Atendente', destBanco: false, areaBanco: '' });
  check('I2 Modalidade A → null mesmo com número no link', a === null, JSON.stringify(a));
  const b = M({ link: { modalidade: 'B', whatsapp: '11 98888-7777' }, codigo: '12345678', nome: 'Maria Silva Souza', destVaga: true, vagaTexto: 'Atendente', destBanco: false, areaBanco: '' });
  check('I3 Modalidade B → número da empresa com 55', b && b.numero === '5511988887777' && b.url.startsWith('https://wa.me/5511988887777?text='), JSON.stringify(b));
  check('I4 a mensagem usa o PRIMEIRO nome', b && b.texto.includes('Nome: Maria') && !b.texto.includes('Souza'), b && b.texto);
  const sem = M({ link: null, codigo: '87654321', nome: 'João Prado', destVaga: false, vagaTexto: '', destBanco: true, areaBanco: 'Vendas' });
  check('I5 sem link + Banco → destino padrão (oficial: 2450-7806), destino e área', sem && sem.numero === '551124507806' && sem.texto.includes('Destino: Banco de Oportunidades') && sem.texto.includes('Área de interesse: Vendas'), JSON.stringify(sem));
}

/* ============ J) TEXTOS DAS TELAS (páginas reais) ============ */
{
  const htmlPart = fs.readFileSync(new URL('../participante/index.html', import.meta.url), 'utf8');
  const htmlProf = fs.readFileSync(new URL('../desafios/profissoes.html', import.meta.url), 'utf8');
  check('J1 a tela final tem o botão de WhatsApp e o de copiar código', htmlPart.includes('id="btn-whats-enviado"') && htmlPart.includes('id="btn-copiar-codigo"') && htmlPart.includes('id="enviado-vinculo"'));
  check('J2 o Passo 4 diz a verdade nova (recepciona do jeito que estiver)', htmlPart.includes('vai ser recepcionado do jeito que estiver') && !htmlPart.includes('NÃO vai ser recepcionado'));
  check('J3 o cartão âmbar do alerta existe na Área', htmlPart.includes('id="bloco-alerta-excesso"') && htmlPart.includes('Um lembrete sobre o seu currículo') && htmlPart.includes('dispensarAlertaExcesso'));
  check('J4 o chip do link exclusivo existe no Passo 2', htmlPart.includes('id="env-vaga-link-info"') && htmlPart.includes('resolverVagaLink') && htmlPart.includes('anm_vaga_link'));
  check('J5 a página do Desafio repassa o ?vaga= pros caminhos do participante', htmlProf.includes('anm_vaga_link') && htmlProf.includes("a[href^=\"/participante/\"]"));
  const trechoFinal = htmlPart.slice(htmlPart.indexOf('id="tela-enviado"'), htmlPart.indexOf('id="tela-enviado"') + 9000);
  check('J6 textos novos SEM "prioridade" e SEM "jogo/jogar"', !/prioridade/i.test(trechoFinal) && !/jog(o|ar|uinho)/i.test(trechoFinal), trechoFinal.slice(0, 120));
}

console.log(`\n== teste-central-fase1: ${pass} PASS, ${fail} FAIL ==`);
server.close();
process.exit(fail ? 1 : 0);
