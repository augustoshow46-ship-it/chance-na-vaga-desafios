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

// Celular brasileiro: aceita com ou sem o DDI 55 e devolve SEMPRE com 55
// (12 ou 13 dígitos). Qualquer outra forma → null.
// (A Área já manda o número normalizado sem DDI, com 10–11 dígitos.)
function normalizarCelular(celular) {
  const n = String(celular == null ? '' : celular).replace(/\D/g, '');
  if (/^55\d{10,11}$/.test(n)) return n;
  if (/^\d{10,11}$/.test(n)) return `55${n}`;
  return null;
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

    // 5) Tradução para o formato da Infobip e envio.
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
    return send(200, { ok: true });
  } catch (err) {
    return send(500, { error: String(err && err.message ? err.message : err).slice(0, 300) });
  }
};

module.exports.normalizarCelular = normalizarCelular;
