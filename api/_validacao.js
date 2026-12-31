// Funil da VALIDAÇÃO DE CELULAR por SMS — ETAPA 104 (Augusto,
// 31 dez 2026, 04:04): intervenção cirúrgica para elevar a taxa de
// validação (hoje ~1 em 20). Este módulo guarda os INDICADORES do
// funil e a comprovação de ENTREGA dos SMS — usado por
// api/participante.js (conta os eventos), api/panel.js (ação
// admin-only `funilValidacao`, que lê e reconcilia) e
// api/dlr-infobip.js (relatórios de entrega da Infobip).
//
// Chaves no KV (mesmo cofre do painel):
//   panel:validfunil:total:<metrica>        contador acumulado
//   panel:validfunil:dia:<AAAA-MM-DD>:<metrica>  contador do dia (SP)
//   panel:smsmsg:<messageId>                registro de cada SMS
//                                           disparado {celHash, em,
//                                           estado} — TTL de 7 dias
//   panel:smsmsg:pendentes                 SET de messageIds ainda
//                                           sem estado final
// Métricas: informados · solicitados · entregues · falhas · validados.
//
// HONESTIDADE DOS NÚMEROS (regra do pedido): disparo/débito NÃO é
// entrega. `entregues`/`falhas` só andam quando um RELATÓRIO DE
// ENTREGA diz o estado final da mensagem — pelo webhook de DLR
// (api/dlr-infobip.js, quando a URL for cadastrada na Infobip) ou
// pela consulta aos logs da Infobip (GET /sms/3/logs) feita na
// abertura dos indicadores pelo admin. O status que a Infobip
// devolve NA RESPOSTA DO ENVIO também vale quando já é final
// (REJECTED/UNDELIVERABLE/DELIVERED); PENDING fica pendente.
// Grupos de status da Infobip: 1 PENDING · 2 UNDELIVERABLE ·
// 3 DELIVERED · 4 EXPIRED · 5 REJECTED. Finais: 3 = entregue;
// 2, 4 e 5 = falha. Cada mensagem conta UMA vez (a transição sai
// do estado 'pendente'; repetição de relatório não duplica).

const METRICAS = ['informados', 'solicitados', 'entregues', 'falhas', 'validados'];
// ETAPA 105 (31 dez 2026): o funil ganhou a dimensão CANAL —
// 'sms' e 'whatsapp'. As métricas por canal vivem em chaves
// próprias (panel:validfunil:<escopo>:<canal>:<metrica>) e os
// contadores agregados de sempre CONTINUAM andando junto (nada
// do que a Etapa 104 mostrava muda). 'lidos' só existe no
// WhatsApp (relatório de leitura — MESSAGE_SEEN da Infobip).
const CANAIS = ['sms', 'whatsapp'];
// 'pedidos' é métrica SÓ de canal (não tem agregado): conta em
// qual canal a pessoa PEDIU o código — diferente de
// 'solicitados', que conta o canal em que o código REALMENTE
// saiu. Com os dois, o funil mostra a queda pro SMS sem mentir:
// pediu WhatsApp, saiu SMS = pedidos[whatsapp]+1 e
// solicitados[sms]+1 (refino do Augusto, 31 dez 11:52).
const METRICAS_CANAL = ['pedidos', 'solicitados', 'entregues', 'falhas', 'lidos', 'validados'];
const TODAS_METRICAS = [...METRICAS, 'lidos'];
const SMSMSG_TTL_S = 7 * 24 * 3600;

function canalValido(canal) {
  return CANAIS.includes(canal) ? canal : null;
}

// ---------------------------------------------------------------- KV adapter
// (mesmo padrão de api/participante.js e api/_curriculo.js; em teste
// local o mapa é compartilhado via globalThis)
const localKv = globalThis.__panelLocalKv || (globalThis.__panelLocalKv = new Map());
async function kvCmd(args) {
  const url = process.env.KV_REST_API_URL;
  const token = process.env.KV_REST_API_TOKEN;
  if (url && token) {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
    if (!resp.ok) throw new Error(`KV HTTP ${resp.status}`);
    const data = await resp.json();
    if (data.error) throw new Error(`KV: ${data.error}`);
    return data.result;
  }
  if (process.env.PANEL_LOCAL_KV === '1') {
    const [cmd, key] = args;
    const item0 = localKv.get(key);
    if (item0 && item0.exp && Date.now() > item0.exp) localKv.delete(key);
    if (cmd === 'GET') {
      const it = localKv.get(key);
      if (!it || it.__set) return null;
      return it.value;
    }
    if (cmd === 'SET') {
      const value = args[2];
      const nx = args.includes('NX');
      const exIdx = args.indexOf('EX');
      const exp = exIdx >= 0 ? Date.now() + Number(args[exIdx + 1]) * 1000 : null;
      const atual = localKv.get(key);
      if (nx && atual && !atual.__set) return null;
      localKv.set(key, { value, exp });
      return 'OK';
    }
    if (cmd === 'DEL') { return localKv.delete(key) ? 1 : 0; }
    if (cmd === 'INCR') {
      const it = localKv.get(key);
      const n = (it && !it.__set ? Number(it.value) || 0 : 0) + 1;
      localKv.set(key, { value: String(n), exp: it ? it.exp : null });
      return n;
    }
    if (cmd === 'EXPIRE') {
      const it = localKv.get(key);
      if (!it) return 0;
      it.exp = Date.now() + Number(args[2]) * 1000;
      return 1;
    }
    if (cmd === 'SADD') {
      let it = localKv.get(key);
      if (!it || !it.__set) { it = { __set: true, members: new Set(), exp: null }; localKv.set(key, it); }
      const antes = it.members.size;
      for (const m of args.slice(2)) it.members.add(String(m));
      return it.members.size - antes;
    }
    if (cmd === 'SMEMBERS') {
      const it = localKv.get(key);
      if (!it || !it.__set) return [];
      return [...it.members];
    }
    if (cmd === 'SREM') {
      const it = localKv.get(key);
      if (!it || !it.__set) return 0;
      let n = 0;
      for (const m of args.slice(2)) if (it.members.delete(String(m))) n++;
      return n;
    }
    throw new Error(`KV local: comando não suportado ${cmd}`);
  }
  throw new Error('KV não configurado: conecte um KV Store ao projeto na Vercel (KV_REST_API_URL/KV_REST_API_TOKEN).');
}
async function kvGetJson(key, fallback) {
  const raw = await kvCmd(['GET', key]);
  if (raw == null) return fallback;
  try { return JSON.parse(raw); } catch { return fallback; }
}
async function kvSetJson(key, value, ttlS) {
  const args = ['SET', key, JSON.stringify(value)];
  if (ttlS) args.push('EX', String(ttlS));
  return kvCmd(args);
}

// Dia de hoje em America/Sao_Paulo ('AAAA-MM-DD') — mesma régua do
// restante do sistema.
function diaSP(d) {
  const m = {};
  for (const p of new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric',
  }).formatToParts(d || new Date())) m[p.type] = p.value;
  return `${m.year}-${m.month}-${m.day}`;
}

// ------------------------------------------------------------- contadores
// Conta um evento do funil (total + dia). Nunca lança: indicador
// não pode derrubar o fluxo do candidato — quem chama usa
// .catch(() => {}) por cima, e aqui dentro também é best-effort.
async function registrarEventoFunil(metrica, canal) {
  let contou = false;
  if (TODAS_METRICAS.includes(metrica)) {
    await kvCmd(['INCR', `panel:validfunil:total:${metrica}`]);
    await kvCmd(['INCR', `panel:validfunil:dia:${diaSP()}:${metrica}`]);
    contou = true;
  }
  // ETAPA 105: o mesmo evento conta TAMBÉM no recorte do canal
  // (quando o evento tem canal — 'informados' nasce antes da
  // escolha e fica só no agregado; 'pedidos' é o inverso: só
  // existe no recorte do canal).
  const c = canalValido(canal);
  if (c && METRICAS_CANAL.includes(metrica)) {
    await kvCmd(['INCR', `panel:validfunil:total:${c}:${metrica}`]);
    await kvCmd(['INCR', `panel:validfunil:dia:${diaSP()}:${c}:${metrica}`]);
    contou = true;
  }
  return contou;
}

async function lerContadores(prefixo, metricas) {
  const out = {};
  for (const m of (metricas || TODAS_METRICAS)) {
    const v = await kvCmd(['GET', `${prefixo}:${m}`]);
    out[m] = v == null ? 0 : Number(v) || 0;
  }
  return out;
}

function taxaCanalDe(c) {
  // Taxa DENTRO do canal: de quem pediu o código por ali,
  // quantos validaram por ali.
  if (!c || !c.solicitados) return 0;
  return Math.round((c.validados / c.solicitados) * 1000) / 10;
}

async function lerFunilCanal(canal) {
  const total = await lerContadores(`panel:validfunil:total:${canal}`, METRICAS_CANAL);
  const hoje = await lerContadores(`panel:validfunil:dia:${diaSP()}:${canal}`, METRICAS_CANAL);
  return {
    total: { ...total, taxaValidacao: taxaCanalDe(total) },
    hoje: { ...hoje, taxaValidacao: taxaCanalDe(hoje) },
  };
}

function taxaDe(c) {
  // A taxa de validação do funil: de quem informou o celular
  // (iniciou a validação), quantos validaram de verdade.
  if (!c || !c.informados) return 0;
  return Math.round((c.validados / c.informados) * 1000) / 10;
}

async function lerFunil() {
  const total = await lerContadores('panel:validfunil:total');
  const hoje = await lerContadores(`panel:validfunil:dia:${diaSP()}`);
  const pendentes = await kvCmd(['SMEMBERS', 'panel:smsmsg:pendentes']);
  // ETAPA 105: recorte por canal (os dois canais separados, hoje
  // e acumulado) — o cartão do funil no painel mostra os dois.
  const porCanal = {};
  for (const c of CANAIS) porCanal[c] = await lerFunilCanal(c);
  return {
    total: { ...total, taxaValidacao: taxaDe(total) },
    hoje: { ...hoje, taxaValidacao: taxaDe(hoje) },
    porCanal,
    smsPendentesDeEntrega: Array.isArray(pendentes) ? pendentes.length : 0,
  };
}

// ------------------------------------------------- registro de cada SMS
// Estado final a partir do grupo de status da Infobip:
// 'entregue' | 'falha' | null (ainda pendente).
function estadoFinalDoGrupo(grupoId) {
  const g = Number(grupoId);
  if (g === 3) return 'entregue';
  if (g === 2 || g === 4 || g === 5) return 'falha';
  return null;
}

// Chamado quando o provedor ACEITA o disparo. Se a resposta do
// envio já trouxer um estado final, ele conta na hora; senão a
// mensagem fica pendente de relatório de entrega.
async function registrarMensagemSms({ messageId, celHash, grupoEnvio, canal, canalPedido }) {
  const id = String(messageId || '').trim();
  if (!id) return null;
  const final = estadoFinalDoGrupo(grupoEnvio);
  const reg = {
    celHash: String(celHash || ''),
    // ETAPA 105: o canal da mensagem ('sms' padrão histórico;
    // registros antigos sem o campo contam como SMS) — é o
    // canal EFETIVAMENTE usado; canalPedido guarda o que a
    // pessoa tocou (diferem quando houve a queda pro SMS).
    canal: canalValido(canal) || 'sms',
    canalPedido: canalValido(canalPedido) || canalValido(canal) || 'sms',
    em: new Date().toISOString(),
    estado: final || 'pendente',
  };
  await kvSetJson(`panel:smsmsg:${id}`, reg, SMSMSG_TTL_S);
  if (final === 'entregue') await registrarEventoFunil('entregues', reg.canal);
  else if (final === 'falha') await registrarEventoFunil('falhas', reg.canal);
  else await kvCmd(['SADD', 'panel:smsmsg:pendentes', id]);
  return reg;
}

// Aplica o estado de um relatório de entrega (DLR ou logs) a uma
// mensagem. Idempotente: mensagem já finalizada (ou
// desconhecida/vencida) não conta de novo. Devolve o que foi
// aplicado ('entregue'/'falha'/'lido') ou null.
// ETAPA 105: o WhatsApp tem um relatório a mais — o de LEITURA
// (status MESSAGE_SEEN da Infobip). 'Lido' implica entregue:
// se a mensagem ainda estava pendente, a entrega conta junto;
// se já estava entregue, só a leitura conta (uma vez).
async function aplicarStatusMensagem(messageId, grupoId, nomeStatus) {
  const id = String(messageId || '').trim();
  if (!id) return null;
  const visto = /SEEN/i.test(String(nomeStatus || ''));
  const final = estadoFinalDoGrupo(grupoId);
  if (!final && !visto) return null;
  const reg = await kvGetJson(`panel:smsmsg:${id}`, null);
  if (!reg) return null;
  const canal = canalValido(reg.canal) || 'sms';
  let aplicado = null;
  if (reg.estado === 'pendente' && (final || visto)) {
    reg.estado = final || 'entregue';
    reg.estadoEm = new Date().toISOString();
    await kvCmd(['SREM', 'panel:smsmsg:pendentes', id]);
    await registrarEventoFunil(reg.estado === 'entregue' ? 'entregues' : 'falhas', canal);
    aplicado = reg.estado;
  }
  if (visto && reg.estado === 'entregue' && !reg.lido) {
    reg.lido = true;
    reg.lidoEm = new Date().toISOString();
    await registrarEventoFunil('lidos', canal);
    aplicado = aplicado || 'lido';
  }
  if (aplicado) await kvSetJson(`panel:smsmsg:${id}`, reg, SMSMSG_TTL_S);
  return aplicado;
}

// ------------------------------------------------- reconciliação (logs)
// Consulta os RELATÓRIOS DE ENTREGA da Infobip (GET /sms/3/logs)
// das mensagens pendentes mais recentes e aplica os estados
// finais. (ETAPA 105: os logs consultados são os de SMS —
// mensagem de WhatsApp pendente só anda pelo webhook de DLR,
// que é o canal onde a Infobip publica entregue/lido dela.)
// É a comprovação de entrega sem depender do webhook:
// quem chama é a ação admin `funilValidacao` (ao abrir os
// indicadores). Sem as credenciais da Infobip no ambiente, devolve
// disponivel:false e nada é inventado.
function baseInfobip() {
  return String(process.env.INFOBIP_BASE_URL || '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '');
}

async function reconciliarPendentes(limite = 30) {
  const apiKey = process.env.INFOBIP_API_KEY || '';
  const base = baseInfobip();
  if (!apiKey || !base) return { disponivel: false, consultados: 0, atualizados: 0 };
  let ids = [];
  try { ids = await kvCmd(['SMEMBERS', 'panel:smsmsg:pendentes']); } catch { ids = []; }
  if (!Array.isArray(ids) || !ids.length) return { disponivel: true, consultados: 0, atualizados: 0 };
  let consultados = 0;
  let atualizados = 0;
  for (const id of ids.slice(0, Math.max(1, limite))) {
    try {
      const resp = await fetch(`https://${base}/sms/3/logs?messageId=${encodeURIComponent(id)}&limit=1`, {
        headers: { Authorization: `App ${apiKey}`, Accept: 'application/json' },
      });
      if (!resp.ok) continue;
      consultados++;
      const data = await resp.json().catch(() => null);
      const st = data && data.results && data.results[0] && data.results[0].status;
      if (st && estadoFinalDoGrupo(st.groupId)) {
        if (await aplicarStatusMensagem(id, st.groupId)) atualizados++;
      }
    } catch { /* mensagem a mensagem: uma falha não trava as outras */ }
  }
  return { disponivel: true, consultados, atualizados };
}

module.exports = {
  METRICAS,
  CANAIS,
  registrarEventoFunil,
  lerFunil,
  registrarMensagemSms,
  aplicarStatusMensagem,
  reconciliarPendentes,
  estadoFinalDoGrupo,
  diaSP,
  kvCmd,
};
