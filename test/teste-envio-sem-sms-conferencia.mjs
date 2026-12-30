// Teste de ponta a ponta LOCAL da INVERSÃO DA ROTA (22 dez 2026,
// desenho do Augusto nas notas das 07:59 e 08:04):
//   1) PRIMEIRO ENVIO SEM SMS: anexa, preenche nome/celular/destino
//      e ENVIA — nenhum código é pedido nem enviado; o Código Único
//      nasce na resposta; o cadastro nasce "celular não validado"
//      (selo visível no painel).
//   2) A VALIDAÇÃO VIRA ATO DO ACOMPANHAR: código único + celular +
//      Código de Validação por SMS → validou = selo cai (celular
//      oficialmente validado no painel).
//   3) SÓ AÍ roda a CONFERÊNCIA do número de dentro do currículo:
//      divergência CERTA (leitura completa de PDF) → alerta calmo ao
//      candidato (alertaCelular, só os 4 últimos dígitos) + nota
//      interna no painel; o reenvio corrigido SUBSTITUI o currículo
//      e o alerta some. DDD faltando = divergência SIMPLES.
//   4) Foto (leitura incerta) = NENHUM alerta ao candidato — só a
//      nota interna "incerto" no painel.
//   5) Botão de notificações: o token de uso único da conclusão
//      (notifToken) liga/desliga os avisos sem sessão; o painel VÊ
//      quem ativou (avisosCelular no lookup).
// Mesmo padrão dos demais testes: KV em memória, provedor falso.
// TUDO fictício. Rode: node test/teste-envio-sem-sms-conferencia.mjs
import http from 'node:http';
import { createRequire } from 'node:module';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = process.env.PANEL_API_KEY || 'test-key';

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');

// ---------- fixture: PDF mínimo (mesma técnica de teste-curriculo) ----------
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
// Currículo com número DIFERENTE do celular que a pessoa cadastra.
const TEXTO_CV_NUMERO_ANTIGO = [
  'Juliana Amostra Teste',
  'E-mail: juliana.teste@exemplo.com',
  'WhatsApp: (11) 90000-1111',
  'Nascimento: 10/05/1995',
  'CEP: 01311-200',
  'São Paulo - SP',
  'Experiência com vendas e atendimento.',
];
// Currículo corrigido: o número de dentro bate com o cadastrado.
const TEXTO_CV_CORRIGIDO = [
  'Juliana Amostra Teste',
  'E-mail: juliana.teste@exemplo.com',
  'WhatsApp: (11) 91111-2222',
  'Nascimento: 10/05/1995',
  'CEP: 01311-200',
  'São Paulo - SP',
  'Experiência com vendas e atendimento.',
];
// Currículo SEM DDD no número (só o 9 + número) — correção simples.
const TEXTO_CV_SEM_DDD = [
  'Maria Amostra Teste',
  'E-mail: maria.teste@exemplo.com',
  'Celular: 98888-0003',
  'Nascimento: 10/05/1995',
  'CEP: 01311-200',
  'São Paulo - SP',
  'Experiência com atendimento.',
];
const FOTO_FAKE = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8]);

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
async function confirmar(celular) {
  const r1 = await area('solicitarConfirmacao', { celular });
  if (r1.status !== 200) throw new Error(`solicitarConfirmacao ${celular}: ${r1.status} ${JSON.stringify(r1.data)}`);
  const r2 = await area('confirmarCodigo', { celular, codigo: enviados.get(celular) });
  if (r2.status !== 200) throw new Error(`confirmarCodigo ${celular}: ${r2.status}`);
  return r2.data.token;
}
const b64 = (buf) => buf.toString('base64');

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}

// ---------- preparação: recrutador com contatos de recuperação ----------
const USERS = [{ id: 'danilo', label: 'Danilo', role: 'recruiter', senha: 'Teste!Danilo#2026' }];
await painel('seedUsers', { users: USERS.map((u) => ({ id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha) })) }, process.env.PANEL_API_KEY);
let r = await painel('login', { username: 'danilo', password: USERS[0].senha });
const tokDanilo = r.data.token;
function cnpjTeste(base12) {
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const rr = s % 11; return rr < 2 ? 0 : 11 - rr; };
  return base12 + String(dig(base12)) + String(dig(base12 + dig(base12)));
}
await painel('saveIdentification', { token: tokDanilo, nome: 'Danilo Teste', cargo: 'Recrutador', nomeFantasia: 'Empresa Teste', cnpj: cnpjTeste('112223330001'), centroCusto: 'Matriz', emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });

const CEL_A = '11911112222'; // cadastra este; o CV tem OUTRO número dentro
const CEL_B = '11988880003'; // o CV dele só tem o número sem DDD
const CEL_C = '31977776666'; // o CV dele é FOTO

async function estagiar(nomeArquivo, buf) {
  const rr = await area('estagiarCurriculo', { nomeArquivo, arquivoBase64: b64(buf) });
  if (rr.status !== 200) throw new Error(`estagiar ${nomeArquivo}: ${rr.status} ${JSON.stringify(rr.data)}`);
  return rr.data.stagedToken;
}

// ---------- 1) PRIMEIRO ENVIO SEM SMS nenhum ----------
// ETAPA 40 (23 dez 2026, ordem do Augusto): a conferência de celular
// NÃO mora mais no envio — número diferente do que está no CV NÃO
// barra (nem 409, nem pendente: telefone NÃO é dado pessoal em
// excesso). O envio conclui normalmente e a divergência é tratada
// na VOLTA (o bloco 3 cobre o caminho pela Área).
const staged409 = await estagiar('cv.pdf', pdfFake(TEXTO_CV_NUMERO_ANTIGO));
r = await area('concluirEnvio', { stagedToken: staged409, celular: CEL_A, nome: 'Juliana Amostra Teste', destinos: { vaga: { texto: 'Vendedora', origem: 'LinkedIn', area: 'Vendas' } } });
check('ETAPA 40: número diferente do CV no envio → conclui 200 (sem 409, sem pendente)',
  r.status === 200 && /^\d+$/.test(String(r.data.codigo || '')) && !r.data.divergenciaCelular && !r.data.pendente, JSON.stringify(r.data));
const stagedA = await estagiar('cv.pdf', pdfFake(TEXTO_CV_CORRIGIDO));
r = await area('concluirEnvio', { stagedToken: stagedA, celular: CEL_A, nome: 'Juliana Amostra Teste', destinos: { vaga: { texto: 'Vendedora', origem: 'LinkedIn', area: 'Vendas' } } });
check('envio SEM sessão conclui (200) só com o celular digitado',
  r.status === 200 && /^\d+$/.test(String(r.data.codigo || '')), JSON.stringify(r.data));
const codigoA = String(r.data.codigo);
check('NENHUM SMS foi enviado para o celular do envio', !enviados.has(CEL_A), JSON.stringify([...enviados.keys()]));
check('resposta marca celularValidado=false e entrega o notifToken do botão de avisos',
  r.data.celularValidado === false && /^[0-9a-f]{64}$/.test(r.data.notifToken || ''), JSON.stringify(r.data));
const notifTokenA = r.data.notifToken;

// painel: selo de não-validado
r = await painel('lookupParticipant', { token: tokDanilo, codigo: codigoA });
check('painel: cadastro nasceu com celularValidado=false (selo 📵)',
  r.status === 200 && r.data.participant && r.data.participant.celularValidado === false, JSON.stringify(r.data.participant || r.data));
r = await painel('listCurriculos', { token: tokDanilo });
{
  const item = (r.data.itens || r.data.items || []).find((i) => String(i.codigo) === codigoA);
  check('painel: lista de recepcionados traz celularValidado=false', Boolean(item) && item.celularValidado === false, JSON.stringify(item || r.data));
}

// ---------- 2) botão de notificações com o notifToken (sem sessão) ----------
r = await area('salvarAvisos', { codigo: codigoA, notifToken: 'f'.repeat(64), avisos: true });
check('salvarAvisos com notifToken errado → 401', r.status === 401, `status=${r.status}`);
r = await area('salvarAvisos', { codigo: codigoA, notifToken: notifTokenA, avisos: true });
check('salvarAvisos com o notifToken da conclusão → 200 e avisos ligados',
  r.status === 200 && r.data.avisosCelular === true, JSON.stringify(r.data));
r = await painel('lookupParticipant', { token: tokDanilo, codigo: codigoA });
check('painel VÊ o opt-in no cartão (avisosCelular=true)', r.status === 200 && r.data.avisosCelular === true, JSON.stringify(r.data.avisosCelular));

// ---------- 3) ACOMPANHAR valida → selo cai → conferência roda ----------
const tokA = await confirmar(CEL_A);
check('no acompanhar, o SMS foi usado (a validação mora aqui)', enviados.has(CEL_A));
r = await area('consultar', { token: tokA, codigo: codigoA });
check('consultar entra NORMAL (ninguém trancado pra fora)', r.status === 200, JSON.stringify(r.data));
check('com o currículo certo, a conferência da volta NÃO alerta (bate com o validado)',
  r.status === 200 && r.data.alertaCelular === null, JSON.stringify(r.data.alertaCelular));
r = await painel('lookupParticipant', { token: tokDanilo, codigo: codigoA });
check('painel: selo caiu (celularValidado=true) após o acompanhar',
  r.status === 200 && r.data.participant.celularValidado === true, JSON.stringify(r.data.participant || {}));
// A divergência descoberta NA VOLTA: a pessoa manda pela Área um
// currículo antigo (com o número velho dentro) — a conferência roda
// no consultar e vira o alerta calmo. (Desde a Etapa 40, o envio
// novo também não barra por telefone: a divergência mora na volta,
// neste caminho e no conferirAntesDoCodigo.)
r = await area('enviarCurriculo', { token: tokA, codigo: codigoA, caminho: 'vaga', vagaTexto: 'Vendedora', nomeArquivo: 'cv-antigo.pdf', arquivoBase64: b64(pdfFake(TEXTO_CV_NUMERO_ANTIGO)) });
check('reenvio do currículo ANTIGO pela Área → 200 com o alerta recalculado (divergente)',
  r.status === 200 && Boolean(r.data.alertaCelular) && r.data.alertaCelular.divergente === true, JSON.stringify(r.data));
r = await area('consultar', { token: tokA, codigo: codigoA });
check('divergência CERTA vira alerta calmo: divergente + final 1111 + não é "simples"',
  Boolean(r.data.alertaCelular) && r.data.alertaCelular.divergente === true && r.data.alertaCelular.finalNumero === '1111' && r.data.alertaCelular.simples === false && Boolean(r.data.alertaCelular.enviadoEm),
  JSON.stringify(r.data.alertaCelular));
r = await painel('lookupParticipant', { token: tokDanilo, codigo: codigoA });
check('painel: nota interna da conferência = divergente (com os dois números)',
  Boolean(r.data.conferenciaCelular) && r.data.conferenciaCelular.estado === 'divergente' && r.data.conferenciaCelular.noCurriculo === '11900001111' && r.data.conferenciaCelular.validado === CEL_A,
  JSON.stringify(r.data.conferenciaCelular));

// ---------- 4) reenvio corrigido SUBSTITUI e o alerta some ----------
r = await area('enviarCurriculo', { token: tokA, codigo: codigoA, caminho: 'vaga', vagaTexto: 'Vendedora', nomeArquivo: 'cv-corrigido.pdf', arquivoBase64: b64(pdfFake(TEXTO_CV_CORRIGIDO)) });
check('reenvio corrigido → 200 e o alerta recalculado SOME (alertaCelular nulo)',
  r.status === 200 && r.data.alertaCelular === null, JSON.stringify(r.data));
r = await area('consultar', { token: tokA, codigo: codigoA });
check('próximo acesso: sem alerta (confere contra o currículo corrigido)',
  r.status === 200 && r.data.alertaCelular === null, JSON.stringify(r.data.alertaCelular));
r = await painel('lookupParticipant', { token: tokDanilo, codigo: codigoA });
check('painel: nota interna vira "bate" depois da correção',
  Boolean(r.data.conferenciaCelular) && r.data.conferenciaCelular.estado === 'bate', JSON.stringify(r.data.conferenciaCelular));

// ---------- 5) DDD faltando no currículo = divergência SIMPLES ----------
const stagedB = await estagiar('cv.pdf', pdfFake(TEXTO_CV_SEM_DDD));
r = await area('concluirEnvio', { stagedToken: stagedB, celular: CEL_B, nome: 'Maria Amostra Teste', destinos: { banco: { area: 'Atendimento e Call Center' } } });
const codigoB = String(r.data.codigo || '');
check('envio sem SMS (caso B) conclui e nasce o código', r.status === 200 && codigoB.length > 0, JSON.stringify(r.data));
const tokB = await confirmar(CEL_B);
r = await area('consultar', { token: tokB, codigo: codigoB });
check('sem DDD no CV → alerta SIMPLES (simples=true), sem tratar como erro grave',
  Boolean(r.data.alertaCelular) && r.data.alertaCelular.divergente === true && r.data.alertaCelular.simples === true,
  JSON.stringify(r.data.alertaCelular));
r = await painel('lookupParticipant', { token: tokDanilo, codigo: codigoB });
check('painel: nota interna = divergente-simples',
  Boolean(r.data.conferenciaCelular) && r.data.conferenciaCelular.estado === 'divergente-simples', JSON.stringify(r.data.conferenciaCelular));

// ---------- 6) FOTO = leitura incerta = silêncio para o candidato ----------
const stagedC = await estagiar('foto.jpg', FOTO_FAKE);
r = await area('concluirEnvio', { stagedToken: stagedC, celular: CEL_C, nome: 'Foto Amostra Teste', destinos: { vaga: { texto: 'Atendente', area: 'Atendimento e Call Center' } } });
const codigoC = String(r.data.codigo || '');
check('envio sem SMS com FOTO conclui normalmente', r.status === 200 && codigoC.length > 0, JSON.stringify(r.data));
const tokC = await confirmar(CEL_C);
r = await area('consultar', { token: tokC, codigo: codigoC });
check('foto: consultar entra 200 e NENHUM alerta aparece (alertaCelular nulo)',
  r.status === 200 && r.data.alertaCelular === null, JSON.stringify(r.data.alertaCelular));
r = await painel('lookupParticipant', { token: tokDanilo, codigo: codigoC });
check('painel: nota interna = incerto (só o painel sabe)',
  Boolean(r.data.conferenciaCelular) && r.data.conferenciaCelular.estado === 'incerto', JSON.stringify(r.data.conferenciaCelular));

// ---------- 7) sem sessão e sem/com celular inválido → 400 ----------
const stagedD = await estagiar('cv.pdf', pdfFake(TEXTO_CV_NUMERO_ANTIGO));
r = await area('concluirEnvio', { stagedToken: stagedD, nome: 'Sem Celular Teste', destinos: { vaga: { texto: 'Vendedora' } } });
check('sem sessão e SEM celular → 400', r.status === 400, `status=${r.status}`);
r = await area('concluirEnvio', { stagedToken: stagedD, celular: '999', nome: 'Sem Celular Teste', destinos: { vaga: { texto: 'Vendedora' } } });
check('sem sessão e com celular inválido → 400', r.status === 400, `status=${r.status}`);

console.log(`\n== teste-envio-sem-sms-conferencia: ${pass} PASS, ${fail} FAIL ==`);
server.close();
process.exit(fail ? 1 : 0);
