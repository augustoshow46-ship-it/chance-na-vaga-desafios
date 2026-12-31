// Relatórios de entrega (DLR) da Infobip — ETAPA 104 (Augusto,
// 31 dez 2026). Endpoint que RECEBE os callbacks de entrega dos
// SMS de validação e alimenta o funil (entregues × falhas) em
// api/_validacao.js. Documentação da Infobip:
// https://www.infobip.com/docs/reporting/message-logs
// ETAPA 105 (31 dez 2026): o MESMO endpoint recebe os relatórios
// do WhatsApp (entregue e LIDO — status MESSAGE_SEEN); o canal de
// cada mensagem é o gravado no registro dela, então SMS e
// WhatsApp convivem aqui sem se misturar.
//
// COMO LIGAR (passo externo, na conta da Infobip): cadastrar esta
// URL como destino dos delivery reports —
//   https://desafios.chancenavaga.com.br/api/dlr-infobip
// Enquanto não for cadastrada, NENHUM relatório chega por aqui e
// os indicadores de entrega andam pela consulta aos logs
// (reconciliarPendentes, na abertura do funil pelo admin) e pelo
// status final quando ele já vem na resposta do envio.
//
// SEGURANÇA: messageId é um identificador não adivinhável gerado
// pela Infobip e só conta quem está registrado como pendente no
// nosso KV — relatório de mensagem desconhecida é ignorado. Se a
// variável DLR_WEBHOOK_TOKEN estiver cadastrada na Vercel, o
// callback precisa trazê-la no cabeçalho `x-dlr-token` (ou na
// query `?k=`), conferida em tempo constante; sem a variável, o
// endpoint aceita no modelo acima (só ids conhecidos contam).
// Nenhum dado de candidato passa por aqui: só messageId e status.

const crypto = require('crypto');
const validacao = require('./_validacao.js');

function tokenConfere(esperado, recebido) {
  const a = crypto.createHash('sha256').update(String(esperado)).digest();
  const b = crypto.createHash('sha256').update(String(recebido || '')).digest();
  return crypto.timingSafeEqual(a, b);
}

module.exports = async (req, res) => {
  const send = (status, obj) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(obj));
  };
  try {
    if (req.method !== 'POST') return send(405, { error: 'Use POST.' });

    const tokenEsperado = process.env.DLR_WEBHOOK_TOKEN || '';
    if (tokenEsperado) {
      const daQuery = (() => {
        try { return new URL(req.url, 'https://x').searchParams.get('k') || ''; } catch { return ''; }
      })();
      const recebido = String((req.headers && req.headers['x-dlr-token']) || '') || daQuery;
      if (!tokenConfere(tokenEsperado, recebido)) return send(401, { error: 'Não autorizado.' });
    }

    let body = req.body;
    if (typeof body === 'string') body = JSON.parse(body || '{}');
    if (!body || typeof body !== 'object') body = {};
    const resultados = Array.isArray(body.results) ? body.results : [];
    let aplicados = 0;
    for (const r of resultados) {
      const st = r && r.status;
      if (!r || !st) continue;
      // ETAPA 105: o nome do status vai junto — é ele que traz o
      // MESSAGE_SEEN (LEITURA) das mensagens de WhatsApp; no SMS
      // o comportamento é o de sempre (só o grupo decide).
      const aplicado = await validacao.aplicarStatusMensagem(r.messageId, st.groupId, st.name);
      if (aplicado) aplicados++;
    }
    return send(200, { ok: true, recebidos: resultados.length, aplicados });
  } catch (err) {
    return send(500, { error: String(err && err.message ? err.message : err).slice(0, 300) });
  }
};
