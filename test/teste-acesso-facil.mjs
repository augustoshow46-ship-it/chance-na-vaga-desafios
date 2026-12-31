// Teste LOCAL do ACESSO FÁCIL — FASE 1 (pedido do Augusto, aprovado
// em 28 dez 2026): (1) nova tela pós-envio com os 3 botões de
// confirmação (WhatsApp = Fase 2, só explica; SMS = fluxo real;
// mais tarde = não cancela nada); (2) código temporário com campo
// de colar e textos honestos de prazo (sem "chega em até 1
// minuto"); (3) sessão de 24 horas (ordem do Augusto, 30 dez 2026 —
// SUBSTITUI os 30 dias do Acesso Fácil) com RECONFIRMAÇÃO
// obrigatória para excluir; (4) indicadores de validação no
// resumoInicio do painel, só com números reais do campo
// celularValidado ("falhas de entrega" fora — a Infobip não guarda
// DLR em lugar nenhum). Painel + Área no mesmo servidor, KV em
// memória, provedor de confirmação FALSO — nenhum SMS de verdade.
// TUDO fictício. Rode: node test/teste-acesso-facil.mjs
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = 'chave-teste-acesso-facil';

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');

const USERS = [
  { id: 'augusto', label: 'Augusto (admin)', role: 'admin', senha: 'Teste!Augusto#2026' },
];

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}

// ---------- 0) constantes do servidor ----------
check('servidor: SESSAO_TTL_S = 24 horas', participante.SESSAO_TTL_S === 24 * 3600, String(participante.SESSAO_TTL_S));
check('servidor: janela de reconfirmação = 10 min', participante.RECONFIRM_TTL_MS === 10 * 60 * 1000, String(participante.RECONFIRM_TTL_MS));

// ---------- 1) a PÁGINA do candidato ----------
const pagina = readFileSync(new URL('../participante/index.html', import.meta.url), 'utf8');
check('página: bloco novo da tela final (enviado-confirmar)', pagina.includes('id="enviado-confirmar"'));
check('página: título do bloco "Não perca uma entrevista!"', pagina.includes('🔔 Não perca uma entrevista!'));
check('página: botão WhatsApp do pós-envio (ETAPA 105: envio REAL, sem o selo "em breve")', (() => { const t = pagina.slice(pagina.indexOf('id="btn-conf-whats"'), pagina.indexOf('id="btn-conf-whats"') + 500); return t.includes('RECEBER CÓDIGO PELO WHATSAPP') && !t.includes('em breve'); })());
check('página: aviso honesto do fallback pro SMS no pós-envio (ETAPA 105: conf-canal-aviso)', pagina.includes('id="conf-canal-aviso"'));
check('página: botão SMS (fluxo real)', pagina.includes('id="btn-conf-sms"') && pagina.includes('RECEBER CÓDIGO POR SMS')); // ETAPA 104 (31 dez): rótulo novo do Augusto — era 'Validar meu celular'
check('página: botão "Confirmar mais tarde"', pagina.includes('id="btn-conf-depois"') && pagina.includes('Confirmar mais tarde'));
check('página: rodapé "Confirmar mais tarde não cancela seu currículo."', pagina.includes('Confirmar mais tarde não cancela seu currículo.'));
check('página: campo do código temporário aceita colar (one-time-code)', /id="conf-codigo"[^>]*autocomplete="one-time-code"/.test(pagina));
check('página: código temporário explicado como diferente do Único', pagina.includes('diferente do seu Código Único'));
check('página: tela final SEM promessa de "em até 1 minuto"', !pagina.includes('chega em até 1 minuto'));
check('página: passo 2 do Acompanhar SEM promessa de "em até 1 minuto"', !pagina.includes('Ele chega em até 1 minuto'));
check('página: prazo honesto "pode levar alguns minutos" presente', pagina.includes('pode levar alguns minutos'));
check('página: sessão no aparelho = 24 horas', pagina.includes('const SESSAO_APARELHO_MS = 24 * 3600 * 1000'));
check('página: nenhum texto de sessão de 30 dias restou', !pagina.includes('30 dias'));
check('página: textos visíveis de 24 horas presentes', pagina.includes('vale por <strong>24 horas</strong>'));
check('página: bloco de reconfirmação da exclusão existe (ETAPA 104: confirmação AUTOMÁTICA — o botão de confirmar saiu)', pagina.includes('id="bloco-reconfirmar"') && pagina.includes('confirmarReconfirmacao') && !pagina.includes('id="btn-reconf-confirmar"'));
check('página: campo da reconfirmação aceita colar (one-time-code)', /id="reconf-codigo"[^>]*autocomplete="one-time-code"/.test(pagina));
check('página: api() carrega precisaReconfirmar', pagina.includes('e.precisaReconfirmar = Boolean(data.precisaReconfirmar)'));

// ---------- 2) o PAINEL: indicadores + versão ----------
const painelHtml = readFileSync(new URL('../painel/index.html', import.meta.url), 'utf8');
check('painel: cartão de validação no Início', painelHtml.includes('id="inicio-validacao-box"'));
check('painel: três contadores (validados/pendentes/recebidos)', painelHtml.includes('id="val-validados"') && painelHtml.includes('id="val-pendentes"') && painelHtml.includes('id="val-recebidos"'));
check('painel: barra de percentual', painelHtml.includes('id="val-barra"') && painelHtml.includes('desenharValidacao'));
check('painel: VERSAO_PAINEL = 94.8', painelHtml.includes("var VERSAO_PAINEL = '94.8'"));
const versaoJson = JSON.parse(readFileSync(new URL('../painel/versao.json', import.meta.url), 'utf8'));
check('painel: versao.json = 94.8', versaoJson.versao === '94.8', JSON.stringify(versaoJson));

// ---------- servidor + provedor falso ----------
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
const painelApi = (action, extra, key) => call('/api/panel', action, extra, key);
const area = (action, extra) => call('/api/participante', action, extra);

function cnpjTeste(base12) {
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return base12 + String(dig(base12)) + String(dig(base12 + dig(base12)));
}
const reg = (codigo, nome, celular) => ({
  codigo, nome, celular, desafio: 'Desafio das Profissões', area: 'Vendas', origem: 'ferramenta',
  data_hora: '28/12/2026 10:00:00', salvou_pontuacao: 'sim', questoes_respondidas: '5',
  total_questoes: '5', acertos: '4', pontuacao: '700', vaga: '', nivel: '', detalhe: '',
});
async function validar(celular) {
  const r1 = await area('solicitarConfirmacao', { celular });
  if (r1.status !== 200) throw new Error(`solicitarConfirmacao ${celular}: ${r1.status} ${JSON.stringify(r1.data)}`);
  const r2 = await area('confirmarCodigo', { celular, codigo: enviados.get(celular) });
  if (r2.status !== 200 || !r2.data.token) throw new Error(`confirmarCodigo ${celular}: ${r2.status}`);
  return r2.data;
}

// ---------- 3) preparação ----------
await painelApi('seedUsers', { users: USERS.map((u) => ({ id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha) })) }, process.env.PANEL_API_KEY);
let r = await painelApi('login', { username: 'augusto', password: USERS[0].senha });
const tokAdmin = r.data.token;
check('setup: login do admin', Boolean(tokAdmin));
await painelApi('saveIdentification', { token: tokAdmin, nome: 'Augusto Teste', cargo: 'Admin', nomeFantasia: 'Empresa Teste', cnpj: cnpjTeste('112223330001'), centroCusto: 'Matriz', emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });

const COD_V = '8101', CEL_V = '11988880001'; // vai validar de verdade
const COD_P = '8102', CEL_P = '11988880002'; // nasce "não validado" (estado do concluirEnvio sem sessão)
const COD_C1 = '8103', CEL_C1 = '11988880003'; // sem o campo (base antiga)
const COD_C2 = '8104', CEL_C2 = '11988880004'; // sem o campo (base antiga)
await painelApi('syncParticipants', { records: [reg(COD_V, 'Valida Teste', CEL_V), reg(COD_P, 'Pendente Teste', CEL_P), reg(COD_C1, 'Antigo Um Teste', CEL_C1), reg(COD_C2, 'Antigo Dois Teste', CEL_C2)] }, process.env.PANEL_API_KEY);

// o estado que o concluirEnvio sem sessão produz (celularValidado=false),
// gravado direto no KV local — o fluxo completo de envio é coberto
// pela bateria do fluxo novo; aqui o foco é o indicador.
{
  const item = globalThis.__panelLocalKv.get(`panel:participant:${COD_P}`);
  const recP = JSON.parse(item.value);
  recP.celularValidado = false;
  item.value = JSON.stringify(recP);
}

// ---------- 4) validação de verdade: sessão de 24 horas ----------
const conf = await validar(CEL_V);
check('confirmarCodigo: validadeMin = 1440 (24 horas)', conf.validadeMin === 24 * 60, String(conf.validadeMin));
{
  const item = globalThis.__panelLocalKv.get(`part:session:${conf.token}`);
  const horas = (item.exp - Date.now()) / (3600 * 1000);
  check('sessão no KV com TTL de ~24 horas', horas > 23 && horas < 25, String(horas));
}
r = await area('consultar', { token: conf.token, codigo: COD_V });
check('consultar com a sessão vira o selo (celularValidado)', r.status === 200, JSON.stringify(r.data).slice(0, 160));

// ---------- 5) indicadores do painel (números reais) ----------
r = await painelApi('resumoInicio', { token: tokAdmin });
const v = r.data.validacao || {};
check('resumoInicio: bloco validacao presente', Boolean(r.data.validacao), JSON.stringify(r.data).slice(0, 200));
check('validacao.recebidos = 4', v.recebidos === 4, JSON.stringify(v));
check('validacao.validados = 1', v.validados === 1, JSON.stringify(v));
check('validacao.pendentes = 1', v.pendentes === 1, JSON.stringify(v));
check('validacao.semInfo = 2', v.semInfo === 2, JSON.stringify(v));
check('validacao.percentual = 50', v.percentual === 50, JSON.stringify(v));
check('validacao: "falhas de entrega" NÃO foi inventado', !('falhasEntrega' in v) && !('falhas' in v), JSON.stringify(v));

// ---------- 6) reenvio controlado ----------
{
  const celNovo = '11988880009';
  const r1 = await area('solicitarConfirmacao', { celular: celNovo });
  const r2 = await area('solicitarConfirmacao', { celular: celNovo });
  check('reenvio em sequência é barrado (429)', r1.status === 200 && r2.status === 429, `${r1.status}/${r2.status}`);
}

// ---------- 7) reconfirmação: sessão antiga NÃO exclui; reconfirmada, exclui ----------
const COD_R = '8105', CEL_R = '11988880005';
await painelApi('syncParticipants', { records: [reg(COD_R, 'Reconfirma Teste', CEL_R)] }, process.env.PANEL_API_KEY);
const confR = await validar(CEL_R);
// envelhece a sessão: criada há 12 horas (o TTL do KV segue no futuro)
{
  const item = globalThis.__panelLocalKv.get(`part:session:${confR.token}`);
  const recS = JSON.parse(item.value);
  recS.criadoEm = new Date(Date.now() - 12 * 3600 * 1000).toISOString();
  delete recS.reconfirmadoEm;
  item.value = JSON.stringify(recS);
}
r = await area('excluirMeusDados', { token: confR.token, codigo: COD_R, confirmar: true });
check('sessão antiga: excluir é barrado com precisaReconfirmar', r.status === 401 && r.data.precisaReconfirmar === true, `${r.status} ${JSON.stringify(r.data).slice(0, 160)}`);
r = await painelApi('lookupParticipant', { token: tokAdmin, codigo: COD_R });
check('sessão antiga: o cadastro CONTINUA lá depois da barrada', r.status === 200 && r.data.participant && r.data.participant.codigo === COD_R, JSON.stringify(r.data).slice(0, 160));
// pedir o código SEM informar o celular: o servidor usa o da sessão
r = await area('solicitarConfirmacao', { token: confR.token });
check('reconfirmação: solicitarConfirmacao só com o token (número vem da sessão)', r.status === 200 && enviados.get(CEL_R) != null, `${r.status} ${JSON.stringify(r.data).slice(0, 160)}`);
r = await area('confirmarCodigo', { token: confR.token, codigo: enviados.get(CEL_R), finalidade: 'reconfirmar' });
check('reconfirmação: confirmarCodigo carimba a MESMA sessão', r.status === 200 && r.data.reconfirmado === true && r.data.token === confR.token, `${r.status} ${JSON.stringify(r.data).slice(0, 160)}`);
r = await area('excluirMeusDados', { token: confR.token, codigo: COD_R, confirmar: true });
check('reconfirmado: excluir funciona (200)', r.status === 200 && r.data.excluido === true, `${r.status} ${JSON.stringify(r.data).slice(0, 160)}`);
r = await area('consultar', { token: confR.token, codigo: COD_R });
check('excluído: a sessão morreu junto (401)', r.status === 401, String(r.status));
r = await painelApi('lookupParticipant', { token: tokAdmin, codigo: COD_R });
check('excluído: o painel não acha mais (404/erro)', r.status !== 200 || !r.data.participant, `${r.status}`);

// ---------- 8) sessão recém-criada continua excluindo sem reconfirmar ----------
const confV2 = await validar(CEL_C1);
r = await area('excluirMeusDados', { token: confV2.token, codigo: COD_C1, confirmar: true });
check('sessão fresca: excluir direto, sem reconfirmação', r.status === 200 && r.data.excluido === true, `${r.status} ${JSON.stringify(r.data).slice(0, 160)}`);

console.log(`\nTOTAL: ${pass} PASS · ${fail} FAIL`);
server.close();
process.exit(fail ? 1 : 0);
