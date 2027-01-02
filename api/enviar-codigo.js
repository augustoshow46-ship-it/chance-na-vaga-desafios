// Ponte de envio do código de confirmação — função serverless (Vercel),
// arquivo único, sem dependências.
// LIGAÇÃO COM A INFOBIP (19 dez 2026): a Área do Participante
// (api/participante.js) dispara o código de confirmação de posse chamando um
// webhook genérico — POST {celular, codigo, finalidade} com
// Authorization: Bearer <CONFIRM_WEBHOOK_TOKEN> — e considera enviado
// qualquer resposta 2xx. A API de SMS da Infobip NÃO fala esse formato: ela
// pede POST /sms/3/messages com Authorization: App <chave> e corpo próprio.
// Esta função é a tradutora entre os dois lados: recebe o formato do painel,
// confere o token, valida celular e código e chama a Infobip.
// Configuração (variáveis de ambiente na Vercel — ver
// INSTRUCOES-VERCEL-INFOBIP.md):
//   CONFIRM_WEBHOOK_URL   = https://desafios.chancenavaga.com.br/api/enviar-codigo
//     (é o endereço DESTA função, cadastrado na Área — não aqui)
//   CONFIRM_WEBHOOK_TOKEN = o mesmo segredo conferido aqui no Bearer
//   INFOBIP_API_KEY       = chave de API da conta Infobip (Portal)
//   INFOBIP_BASE_URL      = domínio da conta no Portal (ex.: xxxxx.api.infobip.com)
//   INFOBIP_SENDER        = remetente (padrão: InfoSMS)
// ETAPA 105 (31 dez 2026): a ponte ganhou o canal WHATSAPP. O
// pedido pode trazer "canal": "whatsapp" — aí o código vai pelo
// template de AUTENTICAÇÃO do WhatsApp Business (POST
// /whatsapp/1/message/template), com o código no corpo e no botão
// de copiar (copy-code). Configuração extra:
//   WA_SENDER             = número remetente (o oficial desde
//                           02 jan 2027: 551124507370, o (11) 2450-7370
//                           da L A Brasil — decisão do Augusto na sessão
//                           guiada de 02 jan, trocando o 7806)
//   WA_TEMPLATE_NOME      = nome do template (codigo_validacao)
// ETAPA 112 (02 jan 2027): remetente 7370 cadastrado e ATIVADO na
// Infobip e template codigo_validacao ATIVO (pt-BR) na mesma sessão,
// então os padrões abaixo já são os valores oficiais e o canal
// WhatsApp funciona mesmo sem as variáveis; as variáveis, quando
// existirem na Vercel, continuam valendo por cima dos padrões.
// Se a Infobip RECUSAR o template (remetente ou template com
// problema), a resposta é 502 com canalIndisponivel:true — e a Área
// cai pro SMS sozinha, sem travar o candidato. O canal SMS não muda.
// FALHA FECHADA, igual ao padrão do projeto: sem token ou sem chave da
// Infobip configurados, responde 503 e NADA é enviado — a Área mostra a
// explicação ao participante. Nenhum segredo vive neste código, e nem a chave
// nem o código de confirmação são escritos em log.

const crypto = require('crypto');

// Comparação em tempo constante (hash dos dois lados antes, para o tamanho
// diferente não vazar nada pelo tempo de resposta).
function tokenConfere(esperado, recebido) {
  const a = crypto.createHash('sha256').update(String(esperado)).digest();
  const b = crypto.createHash('sha256').update(String(recebido || '')).digest();
  return crypto.timingSafeEqual(a, b);
}

// Celular brasileiro: devolve SEMPRE com o 55 do Brasil (12 ou 13
// dígitos). Qualquer forma impossível → null.
// BLITZ DE FORMATOS DO DDD (Etapa 60, 26 dez 2026): esta ponte tinha
// uma normalização PRÓPRIA e fraca (só aceitava o número já limpo,
// com ou sem 55) — se a Área um dia mandasse o número como a pessoa
// digitou (011…, 01511…, +55…), o SMS morria aqui com "Celular
// inválido para envio". Agora é a MESMA normalização única da Área
// (api/participante.js, soDigitos): tira o 00 internacional, o 55
// quando sobra na frente, o 0 de tronco (com ou sem operadora),
// aplica a regra do número antigo de 10 dígitos e confere o DDD
// contra a lista real de DDDs do Brasil. A Área já manda o número
// canônico (10–11 dígitos) — isto é defesa em profundidade, com o
// mesmo comportamento.
const DDDS_VALIDOS = new Set(('11 12 13 14 15 16 17 18 19 21 22 24 27 28 31 32 33 34 35 37 38 41 42 43 44 45 46 47 48 49 51 53 54 55 61 62 63 64 65 66 67 68 69 71 73 74 75 77 79 81 82 83 84 85 86 87 88 89 91 92 93 94 95 96 97 98 99').split(' '));
function normalizarCelular(celular) {
  let n = String(celular == null ? '' : celular).replace(/\D/g, '');
  if (n.startsWith('00')) n = n.slice(2);
  if (n.length > 11 && n.startsWith('55')) n = n.slice(2);
  if (n.startsWith('0')) {
    if (n.length === 13 || n.length === 14) n = n.slice(3);
    else if (n.length === 11 || n.length === 12) n = n.slice(1);
  }
  if (n.length === 10 && '6789'.includes(n[2])) n = `${n.slice(0, 2)}9${n.slice(2)}`;
  if (n.length < 10 || n.length > 11) return null;
  if (!DDDS_VALIDOS.has(n.slice(0, 2))) return null;
  return `55${n}`;
}

function baseInfobip() {
  return String(process.env.INFOBIP_BASE_URL || '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '');
}

module.exports = async (req, res) => {
  const send = (status, obj) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(obj));
  };
  try {
    if (req.method !== 'POST') return send(405, { error: 'Use POST.' });

    // 1) Sem token configurado, a ponte nem abre (falha fechada).
    const tokenEsperado = process.env.CONFIRM_WEBHOOK_TOKEN || '';
    if (!tokenEsperado) {
      return send(503, { error: 'Ponte de envio não configurada: falta CONFIRM_WEBHOOK_TOKEN.', confirmacaoIndisponivel: true });
    }

    // 2) Só quem tem o token chama a ponte (a Área do Participante).
    const auth = String((req.headers && req.headers.authorization) || '');
    const recebido = auth.startsWith('Bearer ') ? auth.slice('Bearer '.length) : '';
    if (!tokenConfere(tokenEsperado, recebido)) {
      return send(401, { error: 'Não autorizado.' });
    }

    // 3) Sem a Infobip configurada, nada sai (falha fechada).
    const apiKey = process.env.INFOBIP_API_KEY || '';
    const base = baseInfobip();
    if (!apiKey || !base) {
      return send(503, { error: 'Ponte de envio não configurada: falta a chave ou o endereço da Infobip.', confirmacaoIndisponivel: true });
    }

    let body = req.body;
    if (typeof body === 'string') body = JSON.parse(body || '{}');
    if (!body || typeof body !== 'object') body = {};

    // 4) Validação do pedido (campos extras, como "finalidade", são ignorados).
    const celular = normalizarCelular(body.celular);
    if (!celular) return send(400, { error: 'Celular inválido para envio.' });
    const codigo = String(body.codigo == null ? '' : body.codigo).trim();
    if (!/^\d{6}$/.test(codigo)) return send(400, { error: 'Código de confirmação inválido.' });

    // 4B) ETAPA 105 — canal WHATSAPP: template de autenticação.
    // O código é o mesmo de sempre (gerado e conferido pela Área);
    // aqui muda só o transporte. Canal indisponível (sem as envs
    // ou com recusa da Infobip) volta com canalIndisponivel:true
    // para a Área cair pro SMS automaticamente.
    if (String(body.canal || '').toLowerCase() === 'whatsapp') {
      const waSender = String(process.env.WA_SENDER || '').trim() || '551124507370';
      const waTemplate = String(process.env.WA_TEMPLATE_NOME || '').trim() || 'codigo_validacao';
      if (!waSender || !waTemplate) {
        return send(503, { error: 'Canal WhatsApp ainda não configurado neste ambiente.', canalIndisponivel: true, canal: 'whatsapp' });
      }
      let respWa;
      try {
        respWa = await fetch(`https://${base}/whatsapp/1/message/template`, {
          method: 'POST',
          headers: {
            Authorization: `App ${apiKey}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            messages: [{
              from: waSender,
              to: celular,
              content: {
                templateName: waTemplate,
                templateData: {
                  body: { placeholders: [codigo] },
                  buttons: [{ type: 'COPY_CODE', parameter: codigo }],
                },
                language: 'pt_BR',
              },
            }],
          }),
        });
      } catch (err) {
        console.error(`enviar-codigo: falha de rede ao chamar o WhatsApp da Infobip (${err && err.name ? err.name : 'erro'})`);
        return send(502, { error: 'O WhatsApp não respondeu.', canalIndisponivel: true, canal: 'whatsapp' });
      }
      if (!respWa.ok) {
        let detalhe = '';
        try {
          const data = await respWa.json();
          const ex = data && data.requestError && data.requestError.serviceException;
          if (ex && (ex.messageId || ex.text)) detalhe = ` — ${`${ex.messageId || ''} ${ex.text || ''}`.trim()}`;
        } catch { /* corpo ilegível: segue só com o HTTP */ }
        console.error(`enviar-codigo: WhatsApp da Infobip respondeu HTTP ${respWa.status}${detalhe}`);
        return send(502, { error: 'O WhatsApp recusou a mensagem.', canalIndisponivel: true, canal: 'whatsapp' });
      }
      // Mesmo retorno do SMS: messageId + status da resposta —
      // o funil registra e comprova a entrega (e a LEITURA)
      // pelos relatórios depois. PENDING não é entrega.
      let messageIdWa = '';
      let statusGrupoIdWa = null;
      let statusGrupoNomeWa = '';
      let statusNomeWa = '';
      try {
        const data = await respWa.json();
        const msg = data && data.messages && data.messages[0];
        if (msg) {
          messageIdWa = String(msg.messageId || '');
          const st = msg.status || {};
          if (st.groupId != null && Number.isFinite(Number(st.groupId))) statusGrupoIdWa = Number(st.groupId);
          statusGrupoNomeWa = String(st.groupName || '');
          statusNomeWa = String(st.name || '');
        }
      } catch { /* corpo ilegível: segue sem os campos */ }
      return send(200, { ok: true, canal: 'whatsapp', messageId: messageIdWa, statusGrupoId: statusGrupoIdWa, statusGrupoNome: statusGrupoNomeWa, statusNome: statusNomeWa });
    }

    // 5) Tradução para o formato da Infobip e envio (SMS).
    const sender = process.env.INFOBIP_SENDER || 'InfoSMS';
    // Sem acentos de propósito: com acentos o SMS vira 2 partes e cobra o
    // dobro (visto no teste de 20 dez 2026); assim cabe numa parte só.
    const texto = `Chance na Vaga: seu codigo de confirmacao e ${codigo}. Vale por 10 minutos. Nao compartilhe.`;
    let resp;
    try {
      resp = await fetch(`https://${base}/sms/3/messages`, {
        method: 'POST',
        headers: {
          Authorization: `App ${apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          messages: [{
            sender,
            destinations: [{ to: celular }],
            content: { text: texto },
          }],
        }),
      });
    } catch (err) {
      console.error(`enviar-codigo: falha de rede ao chamar a Infobip (${err && err.name ? err.name : 'erro'})`);
      return send(502, { error: 'O serviço de envio não respondeu. Tente de novo em instantes.' });
    }
    if (!resp.ok) {
      // Resumo do erro no log — NUNCA a chave, NUNCA o código.
      let detalhe = '';
      try {
        const data = await resp.json();
        const st = data && data.messages && data.messages[0] && data.messages[0].status;
        if (st && (st.name || st.description)) detalhe = ` — ${`${st.name || ''} ${st.description || ''}`.trim()}`;
        else if (data && data.requestError && data.requestError.serviceException) {
          detalhe = ` — ${data.requestError.serviceException.messageId || ''}`;
        }
      } catch { /* corpo ilegível: segue só com o HTTP */ }
      console.error(`enviar-codigo: Infobip respondeu HTTP ${resp.status}${detalhe}`);
      return send(502, { error: 'O serviço de envio recusou a mensagem. Tente de novo em instantes.' });
    }
    // ETAPA 104 (31 dez 2026): devolve à Área o messageId e o status
    // que a Infobip deu NA RESPOSTA DO ENVIO — é com eles que o funil
    // de validação (api/_validacao.js) registra a mensagem e, depois,
    // comprova a ENTREGA pelos relatórios (DLR/logs). O status do
    // envio sozinho NÃO é tratado como entrega: PENDING segue
    // pendente; só grupo final (DELIVERED/UNDELIVERABLE/EXPIRED/
    // REJECTED) conta na hora. Corpo ilegível = comportamento de
    // sempre ({ok:true} sem os campos).
    let messageId = '';
    let statusGrupoId = null;
    let statusGrupoNome = '';
    let statusNome = '';
    try {
      const data = await resp.json();
      const msg = data && data.messages && data.messages[0];
      if (msg) {
        messageId = String(msg.messageId || '');
        const st = msg.status || {};
        if (st.groupId != null && Number.isFinite(Number(st.groupId))) statusGrupoId = Number(st.groupId);
        statusGrupoNome = String(st.groupName || '');
        statusNome = String(st.name || '');
      }
    } catch { /* corpo ilegível: segue sem os campos */ }
    return send(200, { ok: true, canal: 'sms', messageId, statusGrupoId, statusGrupoNome, statusNome });
  } catch (err) {
    return send(500, { error: String(err && err.message ? err.message : err).slice(0, 300) });
  }
};

module.exports.normalizarCelular = normalizarCelular;

