// Área do Participante — função serverless (Vercel), arquivo único, sem dependências.
// Lê o MESMO Vercel KV do Painel do Recrutador (api/panel.js), no modelo de
// chaves por registro:
//   panel:participant:<codigo>  — registro atual do participante
//   panel:participants:index     — SET de códigos
//   panel:participations:<codigo>— histórico de participações
//   panel:cross:<codigo>         — consultas, convites, reserva e contratação
//   panel:user:<id>              — recrutadores (pastas em panel:state:<id>)
//   panel:pref:<codigo>          — preferência de avisos do participante
//   panel:tomb:<codigo>          — lápide de exclusão (por código)
//   panel:tombcel:<celular>      — lápide de exclusão (por celular)
//   panel:code:<codigo>          — registro de código emitido (nunca apagado)
//
// REVISÃO DE SEGURANÇA (19 dez 2026, pós-revisão do Jonathan):
// - NADA é mostrado nem apagado só com o número do celular. Antes de qualquer
//   consulta, recuperação de código ou exclusão, a pessoa CONFIRMA A POSSE do
//   número: pedimos um Código de Validação de Acesso de 6 dígitos enviado ao celular
//   (hash guardado no KV, validade de 10 min, no máximo 3 tentativas) e a
//   confirmação abre uma sessão de 24 horas (ordem do Augusto,
//   30 dez 2026, substituindo os 30 dias do Acesso Fácil) amarrada
//   àquele celular; ação sensível pede reconfirmação.
// - O ENVIO do código passa por um provedor configurável por variável de
//   ambiente (CONFIRM_WEBHOOK_URL, com CONFIRM_WEBHOOK_TOKEN opcional): um
//   webhook que recebe {celular, codigo} e dispara o SMS/WhatsApp. SEM
//   provedor configurado, o fluxo FALHA FECHADO: nada é mostrado, nada é
//   apagado, e a tela explica que a confirmação está sendo ativada. O caminho
//   antigo (digitar o celular e ver tudo) NÃO existe mais.
// - "Excluir meus dados" é DEFINITIVO: grava lápides (tombstones) por código e
//   por celular que a sincronização do painel respeita para sempre; apaga
//   participações, cruzamento, pastas, notas e qualquer menção no histórico
//   dos recrutadores. O registro do código (panel:code:<codigo>) é mantido
//   justamente para o código NUNCA ser reutilizado por outra pessoa.
// - O opt-in de avisos só GUARDA a preferência. O envio de avisos continua
//   DESLIGADO: nada é enviado a ninguém por esta função.
// - Código do participante é SÓ NÚMEROS (2ª revisão do Jonathan, 19 dez
//   2026): o código nasce no Google Forms, que é público, e texto livre como
//   código era vetor de injeção na sessão do recrutador. Aqui, código com
//   qualquer caractere que não seja dígito é rejeitado com 400 ANTES da
//   consulta — nunca é buscado, exibido nem usado para excluir.
// Nenhuma senha ou segredo vive neste código.

const crypto = require('crypto');
const curriculo = require('./_curriculo.js');
const score = require('./_score.js');
// ETAPA 104 (31 dez 2026): funil da validação de celular —
// contadores administrativos e comprovação de entrega dos SMS
// (api/_validacao.js). Só registra eventos; nunca trava o fluxo.
const validacaoFunil = require('./_validacao.js');
// Emissor oficial do código único (api/codigo.js): o FLUXO NOVO usa a
// MESMA emissão de sempre (sorteio amplo + SET NX + nunca reutiliza
// código de excluído) — o código nasce na CONCLUSÃO do envio.
const emitirCodigoUnico = require('./codigo.js').emitirCodigo;

const CONFIRM_TTL_S = 10 * 60;
const CONFIRM_MAX_TENTATIVAS = 3;
// REENVIO EM 30 SEGUNDOS (ETAPA 104 — Augusto, 31 dez 2026): a
// espera entre um pedido de código e outro caiu de 60s para 30s,
// para a pessoa não desistir esperando; e nasceu o TETO de envios
// por número (abaixo), que não existia: no máximo 5 códigos por
// número em cada janela de 1 hora — passou disso, 429 com a
// explicação, e o contador fica no KV (part:confirm:envios:<hash>).
const CONFIRM_RL_S = 30;
const CONFIRM_MAX_ENVIOS_JANELA = 5;
const CONFIRM_JANELA_ENVIOS_S = 3600;
// SESSÃO DE 24 HORAS (ordem do Augusto, 30 dez 2026 — SUBSTITUI os
// 30 dias do Acesso Fácil/Etapa 80, de 28 dez 2026; volta ao prazo
// do desenho original de 22 dez 2026): depois que a pessoa valida o
// celular com o Código de Validação de Acesso, a sessão dela vale
// por 24 HORAS enquanto ela não clicar em Sair — a página guarda a
// sessão no aparelho (localStorage + cookie) e ela entra direto ao
// reabrir, sem novo SMS. Sem limite de acessos dentro das 24 horas.
// Os limites de REENVIO de código (anti-abuso) continuam os mesmos.
// AÇÕES SENSÍVEIS (excluir os dados, a principal) exigem
// RECONFIRMAÇÃO: um Código de Validação novo, mesmo com a sessão
// viva — ver RECONFIRM_TTL_MS e a finalidade 'reconfirmar' do
// confirmarCodigo. Sessões abertas ANTES desta troca guardam o TTL
// com que nasceram e vencem sozinhas — ninguém é derrubado à mão;
// toda validação nova (e toda reconfirmação, que regrava a sessão)
// já nasce com as 24 horas.
const SESSAO_TTL_S = 24 * 3600;
// Janela de frescor da prova de posse para ação sensível: a sessão
// recém-criada (validação feita agora) ou reconfirmada há menos
// de 10 minutos libera a ação; sessão antiga precisa reconfirmar.
const RECONFIRM_TTL_MS = 10 * 60 * 1000;

// FLUXO NOVO DE ENVIO (22 dez 2026, desenho aprovado pelo Augusto):
// o currículo é anexado PRIMEIRO, como arquivo ESTAGIADO temporário
// (TTL de 24h, amarrado a um token aleatório de 256 bits que só o
// navegador da pessoa guarda); o resultado do Desafio viaja como um
// token de USO ÚNICO (TTL de 2h) emitido pela página do Desafio; e a
// participação (com o código único) só NASCE na conclusão do envio.
// Participar sem enviar não registra nada — nem nome, nem celular,
// nem resultado.
// INVERSÃO DA ROTA (22 dez 2026, 07:59 — SMS atrasando demais): a
// conclusão NÃO exige mais a confirmação de posse: sem sessão, o
// celular é o digitado e o cadastro nasce celularValidado=false
// (selo interno no painel). A validação por SMS acontece no
// ACOMPANHAR — e é lá que roda a conferência do número de dentro do
// currículo contra o validado (ver conferenciaCelular).
const STAGE_TTL_S = 24 * 60 * 60;
const RESULT_TTL_S = 2 * 60 * 60;
const STAGE_PEDACO = 300 * 1024; // bruto por pedaço (~400 KB em base64)
// Lista fechada do seletor "Onde você viu essa vaga?" (Passo 3).
const ORIGENS_VAGA = ['chancenavaga.com.br', 'LinkedIn', 'Indeed', 'InfoJobs', 'Catho', 'Vagas.com', 'Gupy', 'Trampos.co', 'Empregos.com.br', 'BNE', 'SINE', 'Google', 'Anúncio na internet', 'Rede social', 'Indicação', 'Não lembro'];

// ================================================================
// CENTRAL DIGITAL — FASE 1 (25 dez 2026, desenho combinado aprovado
// pelo Augusto às 19:19 e implantação autorizada às 19:21):
// (a) RECEBE TUDO, ALERTA DEPOIS — revê a Etapa 40: o envio NÃO
//     barra mais por dado pessoal em excesso. O currículo é
//     recepcionado, o Código Único nasce e os direitos do Desafio
//     nascem na recepção. O excesso vira o registro interno
//     p.excessoDados (a triagem já marcava o selo orientar no
//     painel) e o ALERTA AMIGÁVEL aparece só no SEGUNDO acesso
//     (consultar), com Trocar o arquivo ou Deixar como está.
//     A máquina de PENDENTES da Etapa 40 fica como LEGADO: nenhum
//     pendente novo nasce; quem já tinha um aberto segue o caminho
//     de sempre (correção/desistência/expiração intactos).
// (b) TELA FINAL COMBINADA — a resposta do concluirEnvio passa a
//     trazer nome, vaga/destino e o botão de WhatsApp com a
//     mensagem JÁ PREENCHIDA (primeiro nome + Código Único + vaga;
//     Banco: destino + área). Pontuação NUNCA entra na mensagem.
// (c) LINK EXCLUSIVO POR VAGA/EMPRESA — registro em
//     panel:vagalink:<id> (criado pelo painel, ações vagaLink* de
//     api/panel.js). Quem entra pelo link já cai com a vaga e a
//     empresa amarradas: o servidor usa o texto da vaga do link e
//     a mensagem da tela final sai com o nome da vaga — sem código
//     novo para o candidato (o Código Único continua sendo O
//     código dele; decisão registrada no desenho combinado).
const WHATS_OFICIAL_DIGITOS = '551124507806'; // (11) 2450-7806 — canal oficial Chance na Vaga/LA Brasil
// ETAPA 106 (31 dez 2026, ordem do Augusto às 13:28, autorizada às
// 13:31): a TROCA TEMPORÁRIA da campanha de 25 dez 2026 — que apontava
// o destino padrão pro (11) 2450-7370 — foi REVERTIDA. O destino
// padrão do botão 🟢 da tela final (e a reserva da Modalidade B sem
// número próprio) voltou ao OFICIAL (11) 2450-7806, e a constante
// WHATS_CAMPANHA_DIGITOS foi aposentada (não existe mais).
const chaveVagaLink = (id) => `panel:vagalink:${id}`;
function vagaLinkIdValido(id) {
  return /^[a-z0-9][a-z0-9-]{2,40}$/.test(String(id || '').toLowerCase());
}
async function lerVagaLink(id) {
  const limpo = String(id || '').toLowerCase();
  if (!vagaLinkIdValido(limpo)) return null;
  const l = await kvGetJson(chaveVagaLink(limpo), null);
  if (!l || l.ativo === false) return null;
  return { ...l, id: limpo };
}
function digitosInternacional(tel) {
  const d = soDigitos(tel);
  if (!d) return '';
  return d.startsWith('55') ? d : `55${d}`;
}
// Monta o botão 🟢 da tela final. Modalidade A (administrada pela
// LA Brasil) NÃO tem botão — o telefone da empresa não é divulgado.
// Modalidade B: número da EMPRESA (o do link; sem número no link,
// cai no destino padrão). Modalidade C e envios sem link: destino
// padrão. O destino padrão é o número oficial (11) 2450-7806 — a
// troca temporária pro 7370 foi revertida na Etapa 106 (31 dez 2026).
// A mensagem segue o modelo do desenho: saudação, PRIMEIRO nome,
// Código Único e a vaga — ou, no Banco, o destino e a área.
function montarWhatsFinal({ link, codigo, nome, destVaga, vagaTexto, destBanco, areaBanco }) {
  if (link && String(link.modalidade || 'A').toUpperCase() === 'A') return null;
  let numero = WHATS_OFICIAL_DIGITOS; // destino padrão = oficial 7806 (Etapa 106: reversão da campanha 7370)
  if (link && String(link.modalidade || '').toUpperCase() === 'B' && link.whatsapp) {
    numero = digitosInternacional(link.whatsapp) || WHATS_OFICIAL_DIGITOS; // idem na reserva da Modalidade B
  }
  const linhas = [
    'Olá! Enviei meu currículo pelo Desafio das Profissões.',
    `Nome: ${firstName(nome)}`,
    `Código Único: ${codigo}`,
  ];
  if (destVaga) linhas.push(`Vaga: ${vagaTexto}`);
  if (destBanco) {
    linhas.push('Destino: Banco de Oportunidades');
    if (areaBanco) linhas.push(`Área de interesse: ${areaBanco}`);
  }
  const texto = linhas.join('\n');
  return { numero, texto, url: `https://wa.me/${numero}?text=${encodeURIComponent(texto)}` };
}
// O alerta amigável do segundo acesso: só existe enquanto o
// currículo atual tiver excesso E a pessoa não tiver dispensado
// ESTE alerta (trocar o arquivo por outro com excesso rearma).
function alertaExcessoDe(p) {
  if (!p || !p.excessoDados || !Array.isArray(p.excessoDados.motivos) || !p.excessoDados.motivos.length) return null;
  if (p.excessoDados.dispensadoEm) return null;
  return { motivos: p.excessoDados.motivos };
}

// ---------------------------------------------------------------- KV adapter
// (mesmo padrão do panel.js; em teste local o mapa é compartilhado via globalThis)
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

// ---------------------------------------------------------------- utilidades
const now = () => new Date().toISOString();
const firstName = (nome) => String(nome || '').trim().split(/\s+/)[0] || '';
const FOLDERS = ['consultados', 'aprovados', 'reprovados', 'entrevista', 'entrevistados', 'banco'];
const ERRO_NEUTRO = 'Não encontrei esse código com esse celular. Confira os dois e tente de novo. Lembre: o código é o da tela final do Desafio — e ele vale junto do celular usado naquele Desafio.';
// Sem participação para o celular confirmado: a resposta "não encontrei" está
// CERTA, mas a mensagem precisa distinguir os casos sem culpar o número —
// (a) a pessoa ainda não fez o Desafio (o código só nasce no fim dele) ou
// (b) acabou de fazer e a base ainda não atualizou. O caso de exclusão
// definitiva (lápide) usa o MESMO texto, para não revelar que houve exclusão.
const ERRO_SEM_PARTICIPACAO = 'Não encontrei participação com este celular. Se você ainda não fez o Desafio, faça primeiro — o código nasce quando você termina. Se você acabou de fazer, aguarde alguns minutos e toque de novo: a base atualiza rapidinho.';
const ERRO_SESSAO = 'Confirme o seu celular com o Código de Validação de Acesso para continuar.';
const MSG_SEM_PROVEDOR = 'A validação de acesso por código no celular está sendo ativada. Por enquanto, fale com a gente no WhatsApp (11) 2450-7806.';

function soDigitos(v) {
  let n = String(v || '').replace(/\D/g, '');
  // FORMATOS QUE O POVO DIGITA (Augusto, 23 dez 2026): o MESMO número
  // chega como 11952471612, 011952471612 (zero de tronco),
  // 01511952471612 / 02111952471612 (0 + operadora + DDD),
  // 5511952471612, 55011952471612 (55 + o tronco atrás), com máscara
  // "+55 (11) 95247-1612" e até 005511952471612 (00 internacional).
  // TODOS têm que resolver pro MESMO DDD+número — senão a pessoa ouve
  // "não reconhece" com o número certo na mão. As regras, na ordem:
  //   1) o 00 internacional sai (0055… vira 55…);
  //   2) o 55 do Brasil sai quando sobra na frente (>11 dígitos) —
  //      e pode revelar um 0 de tronco atrás dele (55011…);
  //   3) o 0 de tronco sai: 0+DDD+número (11/12 dígitos) ou
  //      0+operadora+DDD+número (13/14 dígitos);
  //   4) número antigo de 10 dígitos (DDD + 8, assinante começando
  //      com 6-9) ganha o 9 — a MESMA regra do extrator de
  //      currículos (api/_curriculo.js) e da importação de listas.
  // Sem DDD (só o número, 9 dígitos) NÃO casa com nada: o DDD é
  // obrigatório e quem chama responde com a orientação calma.
  if (n.startsWith('00')) n = n.slice(2);
  if (n.length > 11 && n.startsWith('55')) n = n.slice(2);
  if (n.startsWith('0')) {
    if (n.length === 13 || n.length === 14) n = n.slice(3);
    else if (n.length === 11 || n.length === 12) n = n.slice(1);
  }
  if (n.length === 10 && '6789'.includes(n[2])) n = `${n.slice(0, 2)}9${n.slice(2)}`;
  return n;
}
// ===== BLITZ DE FORMATOS DO DDD (Etapa 60 — Augusto, 26 dez 2026,
// 10:20–10:23, URGÊNCIA: candidatos travados ouvindo que "o DDD tá
// errado") =====
// A normalização ÚNICA do sistema é o soDigitos acima (a página tem
// a gêmea dela, normalizarCelularDigitado): qualquer jeito de
// digitar entra — tudo junto, com espaços, com traço em qualquer
// bloco ("11 9 8765-4321", "1198765-4321"), com parênteses, com o 0
// de tronco (011…, 01511…), com o 55 do Brasil colado ou separado
// (5511…, +55 11…), com o 00 internacional. O que a blitz ADICIONA é
// a sanidade do DDD e mensagens que ENSINAM em vez de barrar seco:
//   - DDD INEXISTENTE (10, 20, 30… — a lista real é a mesma do
//     extrator de currículos e do painel): aí sim barra, mas com a
//     mensagem dizendo o que conferir. Número com DDD de verdade,
//     em QUALQUER formato, NÃO é mais rejeitado por formato.
//   - COMPRIMENTO IMPOSSÍVEL (sem DDD, dígito faltando/sobrando):
//     a mensagem nova explica a conta (DDD 2 + número 9 ou 8) e
//     lista os formatos aceitos — nada de "DDD errado" seco.
// A correção do "9 a mais" (Etapa 53-A) segue valendo e roda DEPOIS
// da normalização, sobre o número já canônico — inclusive quando o
// 9 a mais vem embrulhado em 011/55/+55 (a correcaoNoveAMais já
// normaliza por dentro).
const DDDS_VALIDOS = new Set(('11 12 13 14 15 16 17 18 19 21 22 24 27 28 31 32 33 34 35 37 38 41 42 43 44 45 46 47 48 49 51 53 54 55 61 62 63 64 65 66 67 68 69 71 73 74 75 77 79 81 82 83 84 85 86 87 88 89 91 92 93 94 95 96 97 98 99').split(' '));
function dddExiste(celNormalizado) {
  return DDDS_VALIDOS.has(String(celNormalizado || '').slice(0, 2));
}
const ERRO_FORMATO_CELULAR = 'Não consegui reconhecer esse número. Digite o celular com DDD assim: primeiro os 2 números do DDD da sua cidade, depois o número (9 dígitos no celular, 8 no telefone fixo). Pode digitar do seu jeito — tudo junto, com espaços, com traço, com parênteses, com 0 na frente ou com o 55 do Brasil — que a gente entende.';
function erroDddInexistente(celNormalizado) {
  const dd = String(celNormalizado || '').slice(0, 2);
  return `O DDD ${dd} não existe no Brasil. Confira o DDD da sua cidade: são os 2 primeiros números do seu telefone (por exemplo, 11 é São Paulo, 21 é Rio de Janeiro, 31 é Belo Horizonte e 85 é Fortaleza). Confira o DDD e tente de novo.`;
}
// Código do participante: SÓ dígitos (mesma regra do api/panel.js).
function codigoNumerico(codigo) {
  const c = String(codigo == null ? '' : codigo).trim();
  return /^\d+$/.test(c) ? c : null;
}
const ERRO_CODIGO = 'Código inválido: o código do participante é formado só por números.';
function celularBate(registro, celularDigitado) {
  const a = soDigitos(registro);
  const b = soDigitos(celularDigitado);
  return a.length >= 10 && b.length >= 10 && a === b;
}
// ===== O "9 A MAIS" (Augusto, 25 dez 2026, 23:02–23:03) =====
// Número de FIXO NÃO leva o 9 na frente. Quem digita 11 9 2450-7370
// cadastra um número que NÃO EXISTE: o código por SMS nunca chega e
// a pessoa fica de fora na volta (caso real dele: o teste 18687215
// nasceu com 11924507370 e a volta com o número certo, 1124507370,
// respondia "não encontrei"). Duas defesas:
//  1) PREVENÇÃO (ele endureceu: "se não é pra ter o 9, a pessoa NÃO
//     PODE digitar o 9"): no concluirEnvio sem sessão e no
//     solicitarConfirmacao, o formato inválido (11 dígitos, 9 depois
//     do DDD e o número começando com 2, 3 ou 4) NÃO passa — a
//     resposta é 400 com noveAMais + celularSugerido (o número SEM
//     o 9), pra página oferecer a correção em um toque.
//     POR QUE A PREVENÇÃO É 2–4 E NÃO 2–5: o 5 é faixa AMBÍGUA no
//     Brasil — fixo começa com 5, MAS celular 95xxx também existe e
//     é comum (o TIM do próprio Augusto é 11 95247-1612; bloquear o
//     5 travaria o telefone dele e o de candidatos de verdade). Já
//     92xxx/93xxx/94xxx NÃO são prefixos de celular em uso: é
//     sempre fixo com o 9 a mais. Celular legítimo (9 + 1, 5–9) e
//     fixo de 10 dígitos seguem sem fricção nenhuma.
//  2) VOLTA TOLERANTE: quem já nasceu com o 9 a mais (ou digita a
//     outra forma na volta) é encontrado pela VARIANTE do número —
//     aí a faixa é 2–5 nos dois sentidos, porque a tolerância nunca
//     bloqueia ninguém: ela só resgata (e a posse continua provada
//     pelo SMS, do mesmo jeito).
// Devolve o número CORRIGIDO (sem o 9) quando o padrão inválido da
// PREVENÇÃO aparece; '' quando está tudo certo.
function correcaoNoveAMais(cel) {
  const n = soDigitos(cel);
  if (n.length === 11 && n[2] === '9' && '234'.includes(n[3])) return n.slice(0, 2) + n.slice(3);
  return '';
}
// A OUTRA forma de escrever o mesmo número: com o 9 (se veio a de
// 10 dígitos da faixa de fixo, 2–5) ou sem o 9 (se veio a de 11
// dígitos com o 9 na frente de número de fixo, 2–5).
function varianteNoveAMais(cel) {
  const n = soDigitos(cel);
  if (n.length === 11 && n[2] === '9' && '2345'.includes(n[3])) return n.slice(0, 2) + n.slice(3);
  if (n.length === 10 && '2345'.includes(n[2])) return `${n.slice(0, 2)}9${n.slice(2)}`;
  return '';
}
function celularBateTolerante(registro, celularDigitado) {
  if (celularBate(registro, celularDigitado)) return true;
  const v = varianteNoveAMais(celularDigitado);
  return v ? celularBate(registro, v) : false;
}
// A forma do número que CASA com o cadastro (a digitada ou a
// variante): é ela que alimenta a conferência contra o currículo.
function formaQueCasa(registro, celularDigitado) {
  if (celularBate(registro, celularDigitado)) return soDigitos(celularDigitado);
  const v = varianteNoveAMais(celularDigitado);
  return v && celularBate(registro, v) ? v : '';
}
// Lápide de exclusão vale nas DUAS formas do número: excluído não
// ressuscita trocando a forma de escrever o telefone.
async function isTombstonedFormas(codigo, cel) {
  if (await isTombstoned(codigo, cel)) return true;
  const v = varianteNoveAMais(cel);
  return v ? isTombstoned('', v) : false;
}
const ERRO_NOVE_A_MAIS = '⚠️ Esse número está com um 9 a mais — e, com o 9, ele não existe: o código por SMS nunca chegaria pra você. Número que começa com 2, 3 ou 4 (como o 2450-7370) NÃO tem o 9 na frente. Corrija o número para continuar.';
function respostaNoveAMais(send, corrigido) {
  return send(400, { error: ERRO_NOVE_A_MAIS, noveAMais: true, celularSugerido: corrigido });
}
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
// FORMAS DO CÓDIGO ÚNICO (29 dez 2026, pedido do Augusto): o código
// passou a nascer sempre com 8 dígitos (zero à esquerda quando o
// sorteio é menor — api/codigo.js). Códigos antigos gravados sem o
// zero continuam valendo: toda busca tenta a forma digitada, a forma
// acolchoada com 8 dígitos e a forma sem os zeros da frente. O
// registro é o mesmo — nenhum participante fica órfão do próprio
// código por causa da grafia.
function formasDoCodigo(codigo) {
  const c = String(codigo == null ? '' : codigo).trim();
  if (!/^\d+$/.test(c)) return [c];
  const formas = [c];
  const acolchoado = c.padStart(8, '0');
  if (!formas.includes(acolchoado)) formas.push(acolchoado);
  const semZeros = c.replace(/^0+/, '') || '0';
  if (!formas.includes(semZeros)) formas.push(semZeros);
  return formas;
}
async function isTombstoned(codigo, celular) {
  if (codigo) {
    for (const f of formasDoCodigo(codigo)) {
      if (await kvCmd(['GET', `panel:tomb:${f}`])) return true;
    }
  }
  const cel = soDigitos(celular);
  if (cel && (await kvCmd(['GET', `panel:tombcel:${cel}`]))) return true;
  return false;
}
async function getParticipant(codigo) {
  // Lápide primeiro, em qualquer forma do código (regra de sempre:
  // registro excluído não ressuscita por grafia diferente).
  for (const f of formasDoCodigo(codigo)) {
    if (await isTombstoned(f)) return null;
  }
  for (const f of formasDoCodigo(codigo)) {
    const p = await kvGetJson(`panel:participant:${f}`, null);
    if (p) return p;
  }
  return null;
}

// ------------------------------------------------------- fluxo novo: utilidades
function ipDoReq(req) {
  const xff = String((req.headers && req.headers['x-forwarded-for']) || '').split(',')[0].trim();
  return xff || (req.socket && req.socket.remoteAddress) || 'local';
}
// Limite simples por IP (janela fixa no KV): protege os endpoints novos
// sem sessão de virar fábrica de anexos/resultados.
async function limitePorIp(req, chave, max, janelaS) {
  const k = `panel:rl:${chave}:${ipDoReq(req)}`;
  const n = await kvCmd(['INCR', k]);
  if (n === 1) { try { await kvCmd(['EXPIRE', k, String(janelaS)]); } catch { /* segue */ } }
  return n > max;
}
function partesData(fmt, d) {
  const m = {};
  for (const p of new Intl.DateTimeFormat(fmt === 'br' ? 'pt-BR' : 'en-CA', {
    timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).formatToParts(d || new Date())) m[p.type] = p.value;
  return m;
}
// data_hora no MESMO formato dos registros antigos: 'DD/MM/AAAA HH:MM:SS'.
function dataHoraBR(d) {
  const m = partesData('br', d);
  return `${m.day}/${m.month}/${m.year} ${m.hour}:${m.minute}:${m.second}`;
}
// ETAPA 87: inverso do dataHoraBR — 'DD/MM/AAAA HH:MM:SS' → epoch ms
// (0 se não casar). Usado para reconhecer a MESMA participação gravada
// duas vezes em seguida (pela sessão identificada e pelo envio).
function tsDeDataHoraBR(s) {
  const m = String(s || '').match(/^(\d{2})\/(\d{2})\/(\d{4})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return 0;
  return new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5], +(m[6] || 0)).getTime();
}
// ETAPA 87: a atividade de uma entrada do histórico — a Simulação de
// Entrevista se reconhece pelo nome gravado ('Simulador de Entrevista');
// todo o resto (inclusive o nome vazio dos registros antigos da base
// central, que são do Desafio) é Desafio das Profissões.
function ehSimulacao(desafio) {
  return /simul/i.test(String(desafio || ''));
}
// ETAPA 87: a entrada gravada pela sessão identificada (ação
// registrarParticipacaoIdentificada) e a do envio com o MESMO resultado
// minutos depois são a MESMA participação — o histórico guarda uma só.
function mesmaParticipacaoDaSessao(hist, entrada) {
  return (hist || []).some((e) => {
    if (!e || e.via !== 'sessao') return false;
    if (ehSimulacao(e.desafio) !== ehSimulacao(entrada.desafio)) return false;
    if (String(e.pontuacao) !== String(entrada.pontuacao)) return false;
    if (String(e.acertos) !== String(entrada.acertos)) return false;
    const ts = tsDeDataHoraBR(e.data_hora);
    return ts > 0 && (Date.now() - ts) >= 0 && (Date.now() - ts) < 30 * 60 * 1000;
  });
}
// Dia de hoje em America/Sao_Paulo ('AAAA-MM-DD').
function diaSP(d) {
  const m = partesData('iso', d);
  return `${m.year}-${m.month}-${m.day}`;
}

// Nível de uma tentativa JÁ DEPOSITADA (trava das participações por
// envio): o campo novo (nivelTentativa, gravado no depósito) manda;
// depósito antigo sem o campo cai em 'outro' — mesmo teto de 2.
function nivelTentativaDe(resultado) {
  const n = String((resultado && resultado.nivelTentativa) || '');
  return ['facil', 'medio', 'desafiador', 'outro'].includes(n) ? n : 'outro';
}

// ------------------------------------------- currículo ESTAGIADO (temporário)
// Chaves:
//   panel:cvstage:<token>        metadados + triagem do anexo temporário
//   panel:cvstagefile:<token>:<n> pedaço n do arquivo (base64)
//   panel:cvstage:bycel:<celular> SET de tokens estagiados daquele celular
// O token (32 bytes aleatórios em hex) é a ÚNICA chave do estágio: quem
// o tem é o navegador que anexou. Sem conclusão, o TTL de 24h apaga
// meta e pedaços sozinhos (o índice por celular pode guardar token
// vencido — a leitura confere a meta antes de usar qualquer um).
const tokenAleatorioOk = (t) => /^[0-9a-f]{64}$/.test(String(t || ''));
const chaveStage = (t) => `panel:cvstage:${t}`;
const chaveStageFile = (t, n) => `panel:cvstagefile:${t}:${n}`;
async function salvarEstagiado(token, buf, meta) {
  await apagarEstagiado(token);
  const pedacos = Math.max(1, Math.ceil(buf.length / STAGE_PEDACO));
  for (let i = 0; i < pedacos; i++) {
    const parte = buf.subarray(i * STAGE_PEDACO, (i + 1) * STAGE_PEDACO);
    await kvCmd(['SET', chaveStageFile(token, i), parte.toString('base64'), 'EX', String(STAGE_TTL_S)]);
  }
  const completo = { ...meta, pedacos, guardadoEm: now() };
  await kvSetJson(chaveStage(token), completo, STAGE_TTL_S);
  if (completo.celular) await kvCmd(['SADD', `panel:cvstage:bycel:${completo.celular}`, token]);
  return completo;
}
async function lerEstagiado(token) {
  if (!tokenAleatorioOk(token)) return null;
  const meta = await kvGetJson(chaveStage(token), null);
  if (!meta) return null;
  const partes = [];
  for (let i = 0; i < (meta.pedacos || 0); i++) {
    const b64 = await kvCmd(['GET', chaveStageFile(token, i)]);
    if (b64 == null) return null; // pedaço vencido/faltando: estágio morto
    partes.push(Buffer.from(b64, 'base64'));
  }
  return { meta, buffer: Buffer.concat(partes) };
}
async function apagarEstagiado(token) {
  if (!tokenAleatorioOk(token)) return false;
  const meta = await kvGetJson(chaveStage(token), null);
  if (meta && meta.pedacos) {
    for (let i = 0; i < meta.pedacos; i++) await kvCmd(['DEL', chaveStageFile(token, i)]);
  }
  if (meta && meta.celular) await kvCmd(['SREM', `panel:cvstage:bycel:${meta.celular}`, token]);
  await kvCmd(['DEL', chaveStage(token)]);
  return Boolean(meta);
}
async function apagarEstagiadosDoCelular(celular) {
  const cel = soDigitos(celular);
  if (!cel) return 0;
  const tokens = await kvCmd(['SMEMBERS', `panel:cvstage:bycel:${cel}`]);
  let n = 0;
  for (const t of tokens) if (await apagarEstagiado(t)) n++;
  await kvCmd(['DEL', `panel:cvstage:bycel:${cel}`]);
  return n;
}
// TRAVA DE RETORNO DE EXCLUÍDOS (item 23 de api/panel.js): o envio de
// um celular com lápide continua barrado — mas a TENTATIVA fica
// registrada na QUARENTENA da diretoria (origem 'envio'), com nome,
// celular, o currículo estagiado (quando há) e DE QUAL EXCLUSÃO VEIO.
// Tentativa repetida do mesmo celular NÃO duplica a espera: soma no
// contador da mesma entrada e guarda o arquivo mais recente. Quem
// decide o retorno é a diretoria, com a segunda senha, na tela da
// quarentena do painel (readmitirQuarentena levanta as lápides).
async function registrarTentativaRetornoExcluido(body, celSessao) {
  const tombCel = await kvGetJson(`panel:tombcel:${celSessao}`, null);
  const codigoExc = tombCel ? String(tombCel.codigo || '') : '';
  const tomb = codigoExc ? await kvGetJson(`panel:tomb:${codigoExc}`, null) : null;
  const staged = await lerEstagiado(String((body && body.stagedToken) || ''));
  const nome = String((body && body.nome) || (staged && staged.meta.dados && staged.meta.dados.nome) || '')
    .replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 120);
  const metas = await curriculo.listarMetasQuarentena();
  const aberta = metas.find((m) => m.origemQuarentena === 'envio' && m.celular === celSessao);
  if (aberta) {
    const anterior = await curriculo.lerArquivoQuarentena(aberta.id);
    const buf = (staged && staged.buffer) || (anterior && anterior.buffer) || Buffer.alloc(0);
    await curriculo.salvarQuarentena(aberta.id, buf, {
      ...aberta,
      nome: nome || aberta.nome || '',
      nomeArquivo: staged ? (staged.meta.nomeArquivo || aberta.nomeArquivo || '') : (aberta.nomeArquivo || ''),
      tentativas: (aberta.tentativas || 1) + 1, ultimaTentativaEm: now(),
      semArquivo: !buf.length,
    });
    return aberta.id;
  }
  const qid = `quar-${Date.now().toString(36)}-${crypto.randomBytes(5).toString('hex')}`;
  await curriculo.salvarQuarentena(qid, (staged && staged.buffer) || Buffer.alloc(0), {
    nomeArquivo: staged ? (staged.meta.nomeArquivo || '') : '',
    tipo: staged ? staged.meta.tipo : '', tamanhoBytes: staged ? staged.meta.tamanhoBytes : 0,
    paginas: staged ? staged.meta.paginas : 0,
    origemQuarentena: 'envio', motivo: 'tentativa-envio-excluido',
    nome, celular: celSessao,
    exclusao: {
      codigo: codigoExc, celular: celSessao,
      ts: (tomb && tomb.ts) || (tombCel && tombCel.ts) || '',
      motivo: (tomb && tomb.motivo) || '', nome: (tomb && tomb.nome) || '',
    },
    tentativas: 1, criadoEm: now(), ultimaTentativaEm: now(),
    semArquivo: !staged,
    triagem: staged ? staged.meta.triagem : null, dados: (staged && staged.meta.dados) || {},
  });
  return qid;
}
// Resumo do estágio para a tela (sem o arquivo): SÓ a confirmação
// neutra do anexo — nome do arquivo, tipo e tamanho. A pré-varredura
// (triagem completa + dados extraídos) fica INTERNA, gravada na meta
// do estágio no KV: é o painel quem a consome, depois da conclusão
// (salvarCurriculo guarda triagem e dados no registro oficial). O
// candidato NÃO vê selo, cor, faltantes nem dado extraído do próprio
// currículo no Passo 1 (regra do Augusto, 22 dez 2026, 01:01 —
// retorno do primeiro teste real dele: a triagem é nossa).
function resumoEstagiado(meta) {
  if (!meta) return null;
  // LEITURA HONESTA (mega checagem de 30 dez 2026): a página precisa
  // saber SE a leitura aproveitou alguma coisa — e, principalmente,
  // se o arquivo NÃO TEM TEXTO LEGÍVEL (foto ou PDF escaneado) — pra
  // avisar o candidato com franqueza e pedir que ele digite os dados
  // (sem travar nada: o envio segue e o registro já nasce marcado
  // "não consegui ler — conferir" pra equipe, pela triagem). Antes, a
  // página ficava muda: o campo nascia vazio e a pessoa achava que a
  // ferramenta "não lê nada", descartava e tentava de novo.
  const sug = meta.sugestoes || {};
  const statusTriagem = meta.triagem && meta.triagem.status;
  // ETAPA 94 (Augusto, 30 dez 2026, 12:30): os TIPOS de dado pessoal
  // em excesso achados na varredura (CPF/RG/endereço completo — só os
  // rótulos, nunca os valores) viajam no resumo pra página acender o
  // ALERTA VERMELHO do candidato logo depois da leitura. É a exceção
  // desenhada por ele à regra de 22 dez ("a triagem é nossa"): o
  // semáforo continua interno, mas o excesso vira CIÊNCIA do próprio
  // candidato na hora — sem travar nada (o envio conclui igual).
  const tiposExcesso = curriculo.tiposExcessoCandidato(meta.triagem);
  return {
    nomeArquivo: meta.nomeArquivo || '', tipo: meta.tipo || '',
    tamanhoBytes: meta.tamanhoBytes || 0,
    // ENVIO EXPRESS (29 dez 2026): as sugestões de pré-preenchimento
    // calculadas na hora do anexo viajam no resumo — a página
    // preenche nome/WhatsApp/área SÓ com leitura confiante.
    sugestoes: meta.sugestoes || null,
    leitura: {
      semTexto: statusTriagem === 'nao-lido' || statusTriagem === 'foto',
      aproveitou: Boolean(sug.nome || sug.celular || (Array.isArray(sug.celulares) && sug.celulares.length) || sug.profissao),
    },
    excesso: tiposExcesso.length ? { tipos: tiposExcesso } : null,
  };
}

// ENVIO EXPRESS (29 dez 2026): sugestões de pré-preenchimento a
// partir do que a extração JÁ leu do currículo estagiado. Régua
// conservadora — só entra o CONFIANTE:
//  - nome: o nome extraído, sem o rótulo "Currículo/CV" na frente,
//    com pelo menos nome+sobrenome de 2+ letras, sem dígito nem @;
//  - celular: SOMENTE quando há exatamente UM número válido
//    distinto (DDD existente e sem o problema do "9 a mais");
//  - profissão: SOMENTE quando o currículo traz o objetivo ESCRITO
//    ("Objetivo: ..." / "Cargo desejado: ...") e ele resolve para
//    uma família conhecida do motor de score (rótulo de exibição).
// Leitura fraca = sugestão ausente (a página deixa em branco —
// nunca chuta). Tudo é editável pelo candidato.
function sugestoesDoCurriculo(dados, textoBusca) {
  const d = dados || {};
  const out = {};
  let nome = String(d.nome || '').replace(/\s+/g, ' ').trim();
  nome = nome.replace(/^(curr[ií]culo|curriculum\s+vitae|cv)\b\s*(?:de|do|da)?[:\s-]*/i, '').trim();
  const partes = nome.split(/\s+/).filter((w) => (w.match(/\p{L}/gu) || []).length >= 2);
  if (nome && !/\d|@/.test(nome) && partes.length >= 2 && nome.length <= 120) {
    // Nome todo em minúsculas OU todo em MAIÚSCULAS (geradores e
    // modelos de Canva adoram gritar o nome) vira Title Case na
    // sugestão — a mega checagem de 30 dez 2026 mostrou que o nome
    // em caixa alta nem chegava aqui; agora que chega, apresenta
    // bonito. Nome em caixa mista fica como o candidato escreveu.
    const titulo = (s) => s.split(' ').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
    if (nome === nome.toLowerCase()) out.nome = titulo(nome);
    else if (nome === nome.toUpperCase() && /[A-ZÁÉÍÓÚÂÊÔÃÕÇ]/.test(nome)) out.nome = titulo(nome.toLowerCase());
    else out.nome = nome;
  }
  const cels = Array.isArray(d.celulares)
    ? [...new Set(d.celulares.map((c) => soDigitos(c)).filter(Boolean))]
    : [];
  const validos = cels.filter((c) => c.length >= 10 && c.length <= 11 && dddExiste(c) && !correcaoNoveAMais(c));
  if (validos.length === 1) {
    out.celular = validos[0];
  } else if (validos.length > 1) {
    // DOIS OU MAIS NÚMEROS (Augusto, 29 dez 2026, 11:58): nunca
    // deixar o campo em branco por haver dois — a página mostra
    // todos como opções tocáveis e o candidato escolhe o dele.
    out.celulares = validos.slice(0, 3);
  }
  const texto = String(textoBusca || '');
  const daFamilia = (alvo) => (alvo && alvo.familia && score.AREA_EXIBICAO[alvo.familia])
    ? score.AREA_EXIBICAO[alvo.familia] : '';
  if (texto) {
    try {
      // 1) Objetivo escrito ("Objetivo: ..." / "Cargo desejado: ...").
      if (/(^|\s)(objetivo|cargo desejado)\s*:/i.test(texto)) {
        out.profissao = daFamilia(score.alvoDoTextoObjetivo(texto)) || out.profissao;
      }
      // 2) EXPERIÊNCIA MAIS RECENTE (Augusto, 29 dez 2026, 11:58):
      // o cargo do emprego mais recente diz a profissão atual —
      // procura a família no trecho da seção de experiência.
      if (!out.profissao) {
        const mExp = texto.match(/(^|\n)\s*(experi[eê]ncia|hist[óo]rico profissional|atua[çc][ãa]o profissional)/i);
        if (mExp) {
          let trecho = texto.slice(mExp.index, mExp.index + 600);
          const corte = trecho.slice(24).search(/\n\s*(forma[çc][ãa]o|educa[çc][ãa]o|escolaridade|cursos|habilidades|compet[êe]ncias|idiomas|resumo|objetivo)\b/i);
          if (corte >= 0) trecho = trecho.slice(0, corte + 24);
          out.profissao = daFamilia(score.alvoDoTextoObjetivo(`Objetivo: ${trecho}`)) || out.profissao;
        }
      }
      // 3) TÍTULO/CARGO DO TOPO (Augusto, 29 dez 2026, 11:58): sem
      // objetivo nem experiência, a família é procurada nas
      // primeiras linhas (alvoDoTextoObjetivo cai para os
      // primeiros 300 caracteres quando não há "objetivo:").
      if (!out.profissao) {
        out.profissao = daFamilia(score.alvoDoTextoObjetivo(texto.slice(0, 1200))) || out.profissao;
      }
      if (!out.profissao) delete out.profissao;
    } catch { /* sem sugestão de profissão */ }
  }
  // LIDO DO CURRÍCULO (Augusto, 29 dez 2026, 12:03): os valores
  // crus da leitura viajam junto — a página compara com o que o
  // candidato DIGITOU e grita na hora se divergir materialmente.
  const lido = {};
  if (out.nome) lido.nome = out.nome;
  if (validos.length) lido.celulares = validos.slice(0, 3);
  if (Object.keys(lido).length) out.lido = lido;
  return Object.keys(out).length ? out : null;
}

// DIVERGÊNCIA NOME × CURRÍCULO (Augusto, 29 dez 2026, 12:03):
// comparação tolerante — sem acento nem caixa; primeiro e último
// sobrenome batendo = mesmo nome (abreviação/inclusão do nome do
// meio é ok). Só diferença MATERIAL conta como divergência.
function nomesBatem(a, b) {
  const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim();
  const ta = norm(a).split(' ').filter(Boolean);
  const tb = norm(b).split(' ').filter(Boolean);
  if (!ta.length || !tb.length) return true;
  if (ta.join(' ') === tb.join(' ')) return true;
  return ta[0] === tb[0] && ta[ta.length - 1] === tb[tb.length - 1];
}

// ------------------------------------------- conferência do celular (22 dez)
// INVERSÃO DA ROTA (Augusto, 22 dez 2026, 07:59): o SMS atrasava demais
// (códigos chegando todos de uma vez, gente esperando 1h30), então o
// PRIMEIRO envio NÃO pede código nenhum — a validação virou ato do
// SEGUNDO acesso (acompanhar). É SÓ AÍ, com o celular validado por SMS,
// que roda esta conferência: o número que está DENTRO do currículo
// recepcionado contra o celular validado.
// Estados:
//   'bate'               — mesmo número: silêncio total.
//   'divergente-simples' — só o DDD difere ou falta no currículo:
//                          correção simples (aviso calmo + corrigir).
//   'divergente'         — número diferente, com leitura CERTA: aviso
//                          calmo "ATENÇÃO" + caminho de corrigir.
//   'incerto'            — foto, leitura parcial/incerta ou nenhum
//                          número lido: NENHUM aviso ao candidato
//                          ("senão ele vai ficar nervoso") — só a nota
//                          interna no painel.
// A CERTEZA exige leitura completa e confiável do texto (PDF/Word com
// a varredura feita — status verde/amarelo/orientar). Divergência
// NUNCA bloqueia ninguém: a pessoa entra na área normalmente.
function conferenciaCelular(meta, celularValidado) {
  const validado = soDigitos(celularValidado);
  if (!meta) return { estado: 'sem-curriculo', certeza: false, noCurriculo: '', noCurriculoTodos: [], finais: [] };
  const tipoTexto = ['pdf', 'doc', 'docx'].includes(meta.tipo);
  const leituraFeita = Boolean(meta.triagem) && ['verde', 'amarelo', 'orientar'].includes(meta.triagem.status);
  const certeza = Boolean(tipoTexto && leituraFeita);
  const dados = (meta && meta.dados) || {};
  // VÁRIOS NÚMEROS NO CURRÍCULO (Augusto, 22 dez 2026, 08:45): tem
  // currículo com 2–3 celulares — a conferência compara contra
  // TODOS os extraídos; se o número da pessoa for QUALQUER um deles,
  // está certo (ela escolhe UM como número de acesso e não cadastra
  // os outros). Nunca trava por isso.
  const completos = (Array.isArray(dados.celulares) && dados.celulares.length
    ? dados.celulares : (dados.celular ? [dados.celular] : [])).map(soDigitos).filter(Boolean);
  const semDddLista = (Array.isArray(dados.celularesSemDdd) && dados.celularesSemDdd.length
    ? dados.celularesSemDdd : (dados.celularSemDdd ? [dados.celularSemDdd] : [])).map(soDigitos).filter(Boolean);
  const ultimos8 = (n) => n.slice(-8);
  let estado = 'incerto';
  if (completos.length || semDddLista.length) {
    if (!certeza) estado = 'incerto';
    else if (completos.includes(validado)) estado = 'bate';
    else if (completos.some((n) => ultimos8(n) === ultimos8(validado)) || semDddLista.some((n) => ultimos8(n) === ultimos8(validado))) estado = 'divergente-simples';
    else estado = 'divergente';
  }
  const noCurriculo = completos[0] || semDddLista[0] || '';
  const finais = [...new Set(completos.map((n) => n.slice(-4)))].slice(0, 3);
  return { estado, certeza, noCurriculo, noCurriculoTodos: completos, finais };
}
// Grava a nota interna na meta do currículo (só quando muda) e devolve
// o recorte PÚBLICO da conferência: o alerta do candidato, quando ele
// existe — só os 4 últimos dígitos do número lido, nunca o número todo.
async function registrarConferencia(codigo, meta, celularValidado) {
  const conf = conferenciaCelular(meta, celularValidado);
  if (meta) {
    const nota = {
      estado: conf.estado, certeza: conf.certeza, noCurriculo: conf.noCurriculo,
      todos: conf.noCurriculoTodos,
      validado: soDigitos(celularValidado), em: now(),
    };
    const atual = meta.conferenciaCelular;
    if (!atual || atual.estado !== nota.estado || atual.noCurriculo !== nota.noCurriculo
      || atual.validado !== nota.validado
      || JSON.stringify(atual.todos || []) !== JSON.stringify(nota.todos || [])) {
      await curriculo.registrarConferenciaCurriculo(codigo, nota);
    }
  }
  const alerta = (conf.estado === 'divergente' || conf.estado === 'divergente-simples')
    ? {
      divergente: true,
      simples: conf.estado === 'divergente-simples',
      enviadoEm: (meta && (meta.enviadoEm || meta.guardadoEm)) || '',
      finalNumero: conf.finais[0] || '',
      finais: conf.finais,
    }
    : null;
  return { conf, alerta };
}

// RE-EXTRAÇÃO DOS NÚMEROS (22 dez 2026, varredura na volta): currículo
// guardado ANTES da correção do extrator (que não lia o formato
// internacional "+55...") ficou com a meta sem nenhum celular — a
// conferência caía em "incerto" mesmo com o número escrito no
// currículo (foi o caso do teste real do Augusto: "WhatsApp:
// +5511952471612" dentro do arquivo e nenhum número extraído).
// Quando a meta de um currículo de TEXTO (PDF/Word) não tem nenhum
// número, esta função relê o texto completo guardado, extrai de novo
// com o extrator atual e, achando números, REGRAVA os dados na meta
// (atualizarDadosCurriculo — a mesma via da busca por CEP). Não
// achando, devolve a meta como está: a conferência segue "incerta"
// e ninguém é bloqueado por isso.
async function metaComExtracaoAtualizada(codigo, meta) {
  if (!meta) return meta;
  if (!['pdf', 'doc', 'docx'].includes(meta.tipo)) return meta;
  const d = meta.dados || {};
  const temNumero = (Array.isArray(d.celulares) && d.celulares.length)
    || (Array.isArray(d.celularesSemDdd) && d.celularesSemDdd.length)
    || d.celular || d.celularSemDdd;
  if (temNumero) return meta;
  try {
    const completo = await curriculo.textoCompletoCurriculo(codigo);
    if (!completo || !completo.texto) return meta;
    const novos = curriculo.extrairDados(completo.texto, meta.nomeArquivo || '');
    const achou = (Array.isArray(novos.celulares) && novos.celulares.length)
      || (Array.isArray(novos.celularesSemDdd) && novos.celularesSemDdd.length);
    if (!achou) return meta;
    const atualizada = await curriculo.atualizarDadosCurriculo(codigo, novos);
    return atualizada || { ...meta, dados: novos };
  } catch { return meta; }
}

// ============================================================ ETAPA 40
// VARREDURA QUE NÃO RECEPCIONA → PASTA DE PENDENTES (desenho do
// Augusto, 23 dez 2026, 18:12–18:38; implantação autorizada por ele
// às 20:07: "Implanta o teste desse jeito").
// No concluirEnvio, a varredura do currículo anexado procura SÓ dado
// pessoal em EXCESSO: (a) endereço completo da casa (logradouro +
// número); (b) número de documento pessoal (CPF, RG, nº da CNH, nº
// do PIS, nº de cartão/conta); (c) nome do pai ou da mãe preenchido.
// Achou excesso → o currículo NÃO é recepcionado: nasce um registro
// PENDENTE (panel:pendente:<codigo> + arquivo na coleção de
// pendentes de _curriculo.js), com os motivos em linguagem simples,
// o Código Único gerado e mostrado gigante, e o prazo de correção.
// O TELEFONE NÃO é motivo de barramento (ordem dele: o celular só se
// confere no SEGUNDO acesso — conferirAntesDoCodigo + conferência
// pós-validação, que seguem intactos). O participante pendente NÃO
// entra no índice de participantes: nas listas do painel ele só
// aparece na pasta "⏳ Aguardando o candidato".
// Prazo: 48h por padrão, constante configurável PENDENTE_PRAZO_HORAS
// (teto de 72h). Sem clique em nenhuma das duas opções da tela
// (concordar/desistir), vale o pendente até o prazo — escolha de
// implementação registrada na Etapa 40 do log.
// EXPIRAÇÃO: preguiçosa, nos acessos do candidato (conferir,
// concluir, consultar) e na listagem do painel — vencido o prazo,
// apaga arquivo + registro pelo caminho definitivo (lápide mínima,
// código nunca reemitido) e conta em `expirados`.
// CONTADORES DO DIA (fuso de São Paulo) em panel:pendstats:<dia>:
// recebidos · barrados · corrigidos · desistencias · expirados — o
// relatório das 22:35 lê pela ação estatisticasPendentes do painel.
const PENDENTE_PRAZO_H = Math.min(72, Number(process.env.PENDENTE_PRAZO_HORAS) > 0 ? Number(process.env.PENDENTE_PRAZO_HORAS) : 48);
const chavePendente = (codigo) => `panel:pendente:${codigo}`;
const chavePendenteCel = (cel) => `panel:pend:bycel:${cel}`;
const chavePendenteToken = (t) => `panel:pendtoken:${t}`;

async function lerPendente(codigo) {
  if (!codigo) return null;
  // Pendente antigo pode estar gravado na forma sem o zero (29 dez 2026).
  for (const f of formasDoCodigo(codigo)) {
    const pend = await kvGetJson(chavePendente(f), null);
    if (pend) return pend;
  }
  return null;
}
async function lerPendentePorCelular(cel) {
  const cod = await kvCmd(['GET', chavePendenteCel(soDigitos(cel))]);
  if (!cod) return null;
  const pend = await lerPendente(cod);
  if (!pend || !celularBate(pend.celular, cel)) return null;
  return pend;
}
async function gravarPendente(pend) {
  await kvSetJson(chavePendente(pend.codigo), pend);
  await kvCmd(['SADD', 'panel:pend:index', String(pend.codigo)]);
  if (pend.celular) await kvCmd(['SET', chavePendenteCel(soDigitos(pend.celular)), String(pend.codigo)]);
  return pend;
}
async function apagarPendenteCompleto(codigo) {
  const pend = await lerPendente(codigo);
  await curriculo.apagarCurriculoPendente(codigo);
  await kvCmd(['DEL', chavePendente(codigo)]);
  await kvCmd(['SREM', 'panel:pend:index', String(codigo)]);
  if (pend && pend.celular) {
    const dono = await kvCmd(['GET', chavePendenteCel(soDigitos(pend.celular))]);
    if (dono === String(codigo)) await kvCmd(['DEL', chavePendenteCel(soDigitos(pend.celular))]);
  }
  if (pend && pend.tokenDecisao) await kvCmd(['DEL', chavePendenteToken(pend.tokenDecisao)]);
  return pend;
}
function recortePendentePublico(pend) {
  if (!pend) return null;
  return {
    pendente: true, codigo: pend.codigo, motivos: pend.motivos || [],
    criadoEm: pend.criadoEm || '', expiraEm: pend.expiraEm || '',
    prazoHoras: PENDENTE_PRAZO_H, nomeArquivo: pend.nomeArquivo || '',
  };
}
async function contarPendenteStats(campo) {
  const chave = `panel:pendstats:${diaSP()}`;
  const atual = (await kvGetJson(chave, null)) || { recebidos: 0, barrados: 0, corrigidos: 0, desistencias: 0, expirados: 0 };
  atual[campo] = (atual[campo] || 0) + 1;
  await kvSetJson(chave, atual, 40 * 24 * 3600);
  return atual;
}
async function expirarPendente(pend) {
  // Quem JÁ é participante recepcionado perde só o pendente (o
  // cadastro e o currículo recepcionado ficam). Quem SÓ tem o
  // pendente sai pelo caminho definitivo: lápide mínima, código
  // nunca reemitido — o mesmo destino da desistência.
  const p = await getParticipant(pend.codigo);
  if (p) await apagarPendenteCompleto(pend.codigo);
  else await excluirDefinitivo({ codigo: pend.codigo, celular: pend.celular, nome: pend.nome });
  await contarPendenteStats('expirados');
}
async function varrerPendentesExpirados() {
  const codigos = await kvCmd(['SMEMBERS', 'panel:pend:index']);
  let expirados = 0;
  for (const codigo of codigos) {
    const pend = await lerPendente(codigo);
    if (!pend) { await kvCmd(['SREM', 'panel:pend:index', String(codigo)]); continue; }
    if (Date.parse(pend.expiraEm || '') <= Date.now()) { await expirarPendente(pend); expirados++; }
  }
  return expirados;
}

// RECEPCIONAR A CORREÇÃO (Etapa 40): o participante pendente voltou
// LOCAL DO CURRÍCULO NO REGISTRO (ETAPA 96 — sugestão do Fábio,
// assessor de imprensa, 30 dez 2026): CEP, bairro, cidade e UF lidos
// do texto do currículo viram campos do REGISTRO do participante (o
// "formulário" dele) — é o que alimenta o cartão do painel e serve
// de reserva pras buscas por CEP+raio/cidade/UF. Régua: SÓ preenche
// campo VAZIO — o que já está no registro (veio de um envio anterior
// ou de uma correção) MANDA e nunca é sobrescrito pela leitura nova;
// sem o dado no currículo, o campo fica vazio (nada é inventado).
// Logradouro + número NÃO entram: são excesso (Etapa 94), não local.
function preencherLocalDoRegistro(p, dados) {
  const d = dados || {};
  for (const campo of ['cep', 'bairro', 'cidade', 'uf']) {
    const atual = String((p && p[campo]) || '').trim();
    const lido = String(d[campo] || '').trim();
    if (!atual && lido) p[campo] = lido;
  }
  return p;
}

// pela Área com um currículo LIMPO — agora sim ele é recepcionado:
// nasce (ou se completa) o registro de participante, o arquivo
// corrigido vira o currículo oficial, o arquivo pendente é apagado
// e os direitos do Desafio nascem AQUI (os tokens guardados no
// pendente são consumidos neste momento, com a trava de sempre:
// até 2 por nível, vale a melhor pontuação). Devolve a meta do
// currículo recepcionado.
async function recepcionarCorrecaoPendente(pend, buf, r, caminhoInfo, celSessao) {
  const codigo = String(pend.codigo);
  const destinos = pend.destinos || {};
  const destVaga = destinos.vaga || null;
  const destBanco = destinos.banco || null;
  const vagaTexto = destVaga ? String(destVaga.texto || '') : '';
  const areaVaga = destVaga ? String(destVaga.area || '') : '';
  const origemVaga = destVaga ? String(destVaga.origem || '') : '';
  const areaBanco = destBanco ? String(destBanco.area || '') : '';

  // Tokens de resultado guardados no pendente: consumo único, agora.
  let resultadoAnexado = null;
  let usoTentativas = null;
  const tokens = Array.isArray(pend.resultadoTokens) ? pend.resultadoTokens : [];
  if (pend.anexarResultado !== false && tokens.length) {
    const validos = [];
    for (const t of tokens) {
      const reg = await kvGetJson(`panel:resultado:${t}`, null);
      if (reg) validos.push({ token: t, resultado: reg });
      await kvCmd(['DEL', `panel:resultado:${t}`]);
    }
    if (validos.length) {
      const porNivel = { facil: 0, medio: 0, desafiador: 0, outro: 0 };
      for (const x of validos) porNivel[nivelTentativaDe(x.resultado)]++;
      if (!Object.values(porNivel).some((n) => n > 2)) {
        const maior = Math.max(...validos.map((x) => Number(x.resultado.pontuacao) || 0));
        const escolhido = validos.find((x) => (Number(x.resultado.pontuacao) || 0) === maior);
        resultadoAnexado = escolhido.resultado;
        usoTentativas = {
          facil: porNivel.facil, medio: porNivel.medio, desafiador: porNivel.desafiador,
          outro: porNivel.outro,
          total: porNivel.facil + porNivel.medio + porNivel.desafiador,
        };
      }
    }
  }

  const existente = await getParticipant(codigo);
  const dataHora = dataHoraBR();
  const p = existente ? { ...existente } : {
    codigo, nome: '', celular: celSessao, desafio: 'Desafio das Profissões',
    area: '', vaga: '', data_hora: '', pontuacao: '', acertos: '',
    questoes_respondidas: '', total_questoes: '', nivel: '', detalhe: '',
    origem: 'ferramenta', salvou_pontuacao: '',
  };
  p.codigo = codigo;
  p.nome = pend.nome || p.nome;
  p.celular = celSessao;
  p.celularValidado = true;
  p.celularValidadoEm = now();
  p.data_hora = dataHora;
  if (!p.origem) p.origem = 'ferramenta';
  if (destVaga) p.vaga = vagaTexto;
  else if (destBanco && !String(p.vaga || '').trim()) p.vaga = 'Banco de Oportunidades';
  if (resultadoAnexado) {
    p.desafio = resultadoAnexado.desafio || p.desafio || 'Desafio das Profissões';
    if (!destBanco && resultadoAnexado.area) p.area = resultadoAnexado.area;
    p.pontuacao = resultadoAnexado.pontuacao;
    p.acertos = resultadoAnexado.acertos;
    p.questoes_respondidas = resultadoAnexado.questoes_respondidas;
    p.total_questoes = resultadoAnexado.total_questoes;
    p.nivel = resultadoAnexado.nivel || '';
    p.detalhe = resultadoAnexado.detalhe || '';
    p.salvou_pontuacao = 'sim';
    if (usoTentativas) p.tentativasUso = usoTentativas;
  }
  if (destBanco) p.area = areaBanco;
  else if (destVaga) p.area = areaVaga;
  // ETAPA 96: local lido do currículo corrigido entra no registro
  // (só campo vazio — o que já estava gravado manda).
  preencherLocalDoRegistro(p, r && r.dados);
  await kvSetJson(`panel:participant:${codigo}`, p);
  await kvCmd(['SADD', 'panel:participants:index', codigo]);
  await kvCmd(['SET', `panel:bycel:${celSessao}`, codigo]);
  await kvCmd(['SET', `panel:code:${codigo}`, JSON.stringify({ issuedAt: now(), origem: 'envio-ferramenta' }), 'NX']);
  if (resultadoAnexado) {
    const hist = await kvGetJson(`panel:participations:${codigo}`, []);
    const entrada = {
      desafio: resultadoAnexado.desafio || 'Desafio das Profissões',
      area: resultadoAnexado.area || '', vaga: destVaga ? vagaTexto : '',
      data_hora: dataHora, pontuacao: resultadoAnexado.pontuacao,
      acertos: resultadoAnexado.acertos,
      questoes_respondidas: resultadoAnexado.questoes_respondidas,
      total_questoes: resultadoAnexado.total_questoes,
      nivel: resultadoAnexado.nivel || '', detalhe: resultadoAnexado.detalhe || '',
      tentativasUso: usoTentativas || null,
    };
    const chaveEntrada = `${entrada.data_hora}|${entrada.desafio}|${entrada.pontuacao}`;
    if (!hist.some((e) => `${e.data_hora}|${e.desafio}|${e.pontuacao}` === chaveEntrada)
      && !mesmaParticipacaoDaSessao(hist, entrada)) {
      hist.push(entrada);
      await kvSetJson(`panel:participations:${codigo}`, hist);
    }
  }
  const caminhos = [];
  if (destVaga) caminhos.push('vaga');
  if (destBanco) caminhos.push('banco');
  const meta = await curriculo.salvarCurriculo(codigo, buf, {
    nomeArquivo: caminhoInfo.nomeArquivo, tipo: r.tipo,
    tamanhoBytes: r.tamanhoBytes, paginas: r.paginas,
    enviadoEm: now(), enviadoPor: 'participante',
    caminho: destVaga ? 'vaga' : 'banco', caminhos,
    vagaTexto, areaInteresse: destBanco ? areaBanco : areaVaga, areaVaga, origemVaga,
    triagem: r.triagem, dados: r.dados || {},
  });
  await apagarPendenteCompleto(codigo);
  await contarPendenteStats('corrigidos');
  return meta;
}

// ------------------------------------------- preferência de avisos (opt-in)
// Botão "🔔 Ativar notificações" (Augusto, 22 dez 2026, 08:14): a
// preferência fica gravada por participante em panel:pref:<codigo> —
// o painel VÊ quem ativou (cartão do participante). Tocar de novo
// desativa. Quando o aparelho suporta Web Push, a inscrição do
// navegador é registrada junto (campo push) — sem prometer na tela o
// que o aparelho não entrega. O ENVIO de avisos continua sob a regra
// de sempre: só em momentos grandes (convite/aprovação), pelos canais
// existentes — esta função NUNCA envia nada.
async function gravarPrefAvisos(codigo, body) {
  const anterior = (await kvGetJson(`panel:pref:${codigo}`, null)) || {};
  const pref = { ...anterior, avisos_celular: Boolean(body.avisos), atualizadoEm: now() };
  if (body.push !== undefined) {
    pref.push = body.push && typeof body.push === 'object' ? body.push : null;
    pref.pushEm = pref.push ? now() : null;
  }
  await kvSetJson(`panel:pref:${codigo}`, pref);
  return pref;
}

// ------------------------------------------------------- confirmação de posse
// Envia o código pelo provedor configurado. Retorna false se NÃO há
// provedor (fluxo falha fechado); devolve o CORPO da resposta
// (objeto) com o httpStatus anotado — desde a ETAPA 104 a ponte
// (api/enviar-codigo.js) devolve messageId + status da Infobip, e é
// com eles que o funil registra a mensagem para comprovar a entrega
// depois. Provedor que responde sem JSON devolve { ok: true }.
// ETAPA 105: o CANAL escolhido (whatsapp|sms) vai no corpo. Se a
// ponte responder que o canal está INDISPONÍVEL (canalIndisponivel
// — WhatsApp sem configuração ou recusado pela Infobip), o corpo
// volta mesmo com HTTP de erro: quem chama decide a queda pro SMS.
// Erro de REDE continua lançando (quem chama trata como falha).
async function enviarCodigoConfirmacao(celular, codigo, canal) {
  const url = process.env.CONFIRM_WEBHOOK_URL || '';
  if (!url) return false;
  const headers = { 'Content-Type': 'application/json' };
  if (process.env.CONFIRM_WEBHOOK_TOKEN) headers.Authorization = `Bearer ${process.env.CONFIRM_WEBHOOK_TOKEN}`;
  const resp = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({ celular, codigo, finalidade: 'confirmacao-area-participante', canal: canal === 'whatsapp' ? 'whatsapp' : 'sms' }),
  });
  const data = await resp.json().catch(() => null);
  const corpo = (data && typeof data === 'object') ? data : { ok: resp.ok };
  corpo.httpStatus = resp.status;
  return corpo;
}

// O envio deu certo de verdade? (2xx e sem a marca de canal
// indisponível — a ponte usa a marca justamente nas respostas de
// erro do canal WhatsApp.)
function envioAceito(respEnvio) {
  return Boolean(respEnvio) && !respEnvio.canalIndisponivel && !(respEnvio.httpStatus >= 400);
}

// ETAPA 98: o nome da vaga que o cartão "quem viu" mostra — SÓ
// quando o envio teve destino de vaga de verdade. No Banco puro, o
// registro guarda vaga='Banco de Oportunidades' como marcador de
// destino: isso não é nome de vaga, e o cartão mostra a área.
function vagaTextoDoCartao98(metaCv, p) {
  const caminhos = metaCv && Array.isArray(metaCv.caminhos) ? metaCv.caminhos : [];
  const bruta = String((metaCv && metaCv.vagaTexto) || (p && p.vaga) || '');
  const foiVaga = caminhos.includes('vaga')
    || (metaCv && metaCv.caminho === 'vaga')
    || (bruta !== '' && bruta !== 'Banco de Oportunidades');
  return foiVaga && bruta !== 'Banco de Oportunidades' ? bruta : '';
}

// Status suave a partir das pastas de TODOS os recrutadores + contratação.
// Prioridade: contratado > entrevista > banco > espera (entrevistados) > análise.
// A pasta negativa interna não entra nesta conta de propósito.
async function statusDoParticipante(codigo) {
  const cross = await kvGetJson(`panel:cross:${codigo}`, { consultations: [], reservation: null, hiring: null, invites: [] });
  if (cross.hiring) return { chave: 'contratado', rotulo: 'Contratado ✅' };
  const userIds = await kvCmd(['SMEMBERS', 'panel:users:index']);
  const pastas = new Set();
  for (const id of userIds) {
    const st = await kvGetJson(`panel:state:${id}`, { folders: {}, notes: {}, activity: [] });
    for (const f of FOLDERS) {
      if ((st.folders[f] || []).includes(codigo)) pastas.add(f);
    }
  }
  if (pastas.has('entrevista')) return { chave: 'entrevista', rotulo: 'Chamado para entrevista 🎉' };
  if (pastas.has('banco')) return { chave: 'banco', rotulo: 'No Banco de Oportunidades' };
  if (pastas.has('entrevistados')) return { chave: 'espera', rotulo: 'Em espera' };
  return { chave: 'analise', rotulo: 'Em análise' };
}

// Exclusão DEFINITIVA: apaga tudo do código e grava as lápides. Devolve o resumo.
async function excluirDefinitivo(p, stagedTokenExtra) {
  const codigo = String(p.codigo);
  const celular = soDigitos(p.celular);
  const resumo = { participacoes: 0, consultas: 0, convites: 0, pastas: 0, gruposLimpos: 0, importsLimpos: 0 };

  // 1) Lápides PRIMEIRO: a partir daqui, sincronização e leituras ignoram o
  //    código e o celular, mesmo se uma escrita antiga chegar atrasada.
  await kvSetJson(`panel:tomb:${codigo}`, { celular, ts: now(), motivo: 'exclusao-pedida-pelo-participante', nome: p.nome || '' });
  if (celular) await kvSetJson(`panel:tombcel:${celular}`, { codigo, ts: now() });
  await kvCmd(['SADD', 'panel:tombstones:index', codigo]);

  // 2) Registros do participante.
  const participations = await kvGetJson(`panel:participations:${codigo}`, []);
  resumo.participacoes = participations.length;
  await kvCmd(['DEL', `panel:participant:${codigo}`]);
  await kvCmd(['DEL', `panel:participations:${codigo}`]);
  await kvCmd(['DEL', `panel:pref:${codigo}`]);
  await kvCmd(['SREM', 'panel:participants:index', codigo]);

  // 2b) CURRÍCULO guardado na ferramenta (lote de 21 dez 2026): a exclusão
  // definitiva apaga também o ARQUIVO e o resultado da triagem — não fica
  // cópia órfã de dado pessoal fora da ficha apagada.
  if (await curriculo.apagarCurriculo(codigo)) resumo.curriculoApagado = true;

  // 2b2) DOCUMENTOS DA CONTRATAÇÃO (leva de 22 dez 2026): a exclusão
  // definitiva apaga também os documentos guardados na aba "📄
  // Contratos para Assinar" para este participante — mesmo desenho do
  // caminho do painel (excluirParticipanteDefinitivo).
  resumo.documentosApagados = await curriculo.apagarDocumentosDoParticipante(codigo);

  // 2b3) ETAPA 40: o PENDENTE de validação deste código (e o deste
  // celular, se estiver sob outro código) também morre na exclusão
  // definitiva — registro + arquivo pendente, sem cópia órfã.
  if (await apagarPendenteCompleto(codigo)) resumo.pendenteApagado = true;
  if (celular) {
    const pendCel = await lerPendentePorCelular(celular);
    if (pendCel && String(pendCel.codigo) !== codigo) {
      if (await apagarPendenteCompleto(pendCel.codigo)) resumo.pendenteApagado = true;
    }
  }

  // 2c) FLUXO NOVO (22 dez 2026): os currículos ESTAGIADOS daquele
  // celular (anexo temporário ainda não concluído) também morrem na
  // exclusão definitiva — cópia temporária não sobrevive à lápide. O
  // token que a própria Área manda junto do pedido é apagado também,
  // e sai o índice celular->código. (A trava de tentativas por dia
  // saiu de cena em 22 dez 2026, 10:37 — a regra nova é por envio e
  // não guarda estado nenhum; a DEL abaixo só limpa chave legada.)
  resumo.estagiadosApagados = await apagarEstagiadosDoCelular(celular);
  if (stagedTokenExtra && tokenAleatorioOk(stagedTokenExtra)) {
    if (await apagarEstagiado(stagedTokenExtra)) resumo.estagiadosApagados++;
  }
  if (celular) {
    await kvCmd(['DEL', `panel:bycel:${celular}`]);
    await kvCmd(['DEL', `panel:diateste:${celular}:${diaSP()}`]);
  }

  // 3) Cruzamento (consultas, convites, reserva, contratação).
  const cross = await kvGetJson(`panel:cross:${codigo}`, { consultations: [], invites: [] });
  resumo.consultas = (cross.consultations || []).length;
  resumo.convites = (cross.invites || []).length;
  await kvCmd(['DEL', `panel:cross:${codigo}`]);

  // 3a2) ETAPA 64 (Fase 2C): os RECADOS DA EQUIPE (panel:recados) são
  // dados da pessoa — a autoexclusão apaga a chave junto, sem deixar
  // recado órfão de cadastro excluído.
  const recadosAuto = await kvGetJson(`panel:recados:${codigo}`, []);
  resumo.recadosApagados = Array.isArray(recadosAuto) ? recadosAuto.length : 0;
  await kvCmd(['DEL', `panel:recados:${codigo}`]);

  // 3b) ALERTA e OBSERVAÇÕES dos grupos empresariais sobre este código
  // (recurso de 21 dez 2026, ver ALERTA-GRUPO-EMPRESARIAL.md): a exclusão
  // definitiva apaga também o que os grupos registraram sobre a pessoa,
  // em TODOS os grupos — não fica acusação órfã apontando para alguém que
  // não existe mais na base. O índice por código diz quais grupos têm
  // alguma coisa gravada neste código.
  const gruposDoCodigo = await kvCmd(['SMEMBERS', `panel:galert:bycode:${codigo}`]);
  for (const g of gruposDoCodigo) {
    await kvCmd(['DEL', `panel:galert:${g}:${codigo}`]);
    await kvCmd(['DEL', `panel:gobs:${g}:${codigo}`]);
    if (celular) await kvCmd(['DEL', `panel:galertcel:${g}:${celular}`]);
    resumo.gruposLimpos++;
  }
  await kvCmd(['DEL', `panel:galert:bycode:${codigo}`]);

  // 3c) LISTA IMPORTADA dos grupos (item 10 do painel): se o celular do
  // participante casava com entradas importadas de algum grupo, a
  // exclusão definitiva apaga também essas entradas — o cruzamento não
  // sobrevive à exclusão. O índice por celular diz quais grupos têm
  // entrada neste número; a entrada sai também do conjunto do lote dela.
  if (celular) {
    const gruposImport = await kvCmd(['SMEMBERS', `panel:gimport:bycel:${celular}`]);
    for (const g of gruposImport) {
      const entrada = await kvGetJson(`panel:gimport:${g}:${celular}`, null);
      if (entrada && entrada.batchId) {
        await kvCmd(['SREM', `panel:gimportbatchcel:${g}:${entrada.batchId}`, celular]);
      }
      await kvCmd(['DEL', `panel:gimport:${g}:${celular}`]);
      resumo.importsLimpos = (resumo.importsLimpos || 0) + 1;
    }
    await kvCmd(['DEL', `panel:gimport:bycel:${celular}`]);
  }

  // 4) Pastas, notas e histórico de CADA recrutador: sai o código e qualquer
  //    menção a ele no diálogo (o histórico novo já não guarda nome; isto
  //    limpa também registros antigos).
  const userIds = await kvCmd(['SMEMBERS', 'panel:users:index']);
  for (const id of userIds) {
    const st = await kvGetJson(`panel:state:${id}`, null);
    if (!st) continue;
    let mudou = false;
    for (const f of Object.keys(st.folders || {})) {
      const antes = st.folders[f].length;
      st.folders[f] = st.folders[f].filter((c) => c !== codigo);
      if (st.folders[f].length !== antes) { resumo.pastas += antes - st.folders[f].length; mudou = true; }
    }
    if (st.notes && st.notes[codigo]) { delete st.notes[codigo]; mudou = true; }
    if (Array.isArray(st.activity)) {
      const antes = st.activity.length;
      st.activity = st.activity.filter((a) => !String(a.text || '').includes(codigo));
      if (st.activity.length !== antes) mudou = true;
    }
    if (mudou) await kvSetJson(`panel:state:${id}`, st);
  }

  // 5) Sessões e confirmações pendentes daquele celular morrem junto.
  // (panel:code:<codigo> NÃO é apagado de propósito: é o que impede o código
  // de ser emitido de novo para outra pessoa.)
  return resumo;
}

// ---------------------------------------------------------------- handler
module.exports = async (req, res) => {
  const send = (status, obj) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(obj));
  };
  try {
    if (req.method !== 'POST') return send(405, { error: 'Use POST.' });
    let body = req.body;
    if (typeof body === 'string') body = JSON.parse(body || '{}');
    if (!body || typeof body !== 'object') body = {};
    const action = String(body.action || '');

    if (action === 'health') {
      let kvOk = false;
      try { await kvCmd(['GET', 'panel:health']); kvOk = true; } catch { kvOk = false; }
      return send(200, { ok: true, kv: kvOk, confirmacaoConfigurada: Boolean(process.env.CONFIRM_WEBHOOK_URL) });
    }

    // CENTRAL DIGITAL — FASE 1: resolve o LINK EXCLUSIVO da vaga
    // para a página montar o Passo 2 já amarrado à vaga.
    // Devolve só o que a tela pode mostrar: NUNCA o WhatsApp da
    // empresa (ele só aparece no botão da tela final, depois do
    // envio concluído) e nada de dado de candidato.
    // ETAPA 98 (30 dez 2026): o NOME DA EMPRESA do link NÃO sai mais
    // nesta resposta — pro candidato aparece só a vaga; a empresa é
    // dado interno do painel (o CNV é a central que o atende).
    if (action === 'resolverVagaLink') {
      const link = await lerVagaLink(String(body.vagaLinkId || body.linkId || ''));
      if (!link) return send(404, { error: 'Link de vaga não encontrado ou encerrado.' });
      return send(200, {
        ok: true, vagaLinkId: link.id,
        vagaTexto: link.vagaTexto || '',
        modalidade: String(link.modalidade || 'A').toUpperCase(),
        temWhats: String(link.modalidade || 'A').toUpperCase() !== 'A',
      });
    }

    // CENTRAL DIGITAL — FASE 3: o clique no botão 🟢 de WhatsApp da
    // tela final. Conta o CLIQUE (por vaga do link; sem link, na
    // chave 'semlink') — clique NÃO é mensagem entregue: quem mede
    // mensagem é a integração, e o indicador mostra isso com
    // honestidade. Fire-and-forget da página: nunca trava a tela.
    if (action === 'registrarCliqueWhats') {
      if (await limitePorIp(req, 'clique-whats', 60, 3600)) {
        return send(429, { error: 'Muitos cliques em pouco tempo.' });
      }
      const linkClique = await lerVagaLink(String(body.vagaLinkId || ''));
      const chaveClique = linkClique ? linkClique.id : 'semlink';
      await kvCmd(['INCR', `panel:cliques:${chaveClique}`]);
      return send(200, { ok: true });
    }

    // ETAPA 109 (PRÉVIA da reestruturação, 01 jan 2027): lista
    // pública das vagas anunciadas na plataforma, para a porta
    // "Vagas Chance na Vaga" da tela Vagas e Oportunidades. Ação
    // NOVA e aditiva — nenhum comportamento existente muda. Sai SÓ
    // o que a tela pode mostrar: texto da vaga e prazo. NUNCA o
    // nome da empresa (Etapa 98), NUNCA o WhatsApp do link e NUNCA
    // a modalidade A/B/C (é o canal interno de entrega, não a
    // modalidade de trabalho). Regra nova da especificação: vaga
    // com o período encerrado (periodoAte anterior a hoje, em
    // America/Sao_Paulo) NÃO entra na lista de ativas; link
    // desativado no painel (ativo === false) também fica fora.
    if (action === 'listarVagasPlataforma') {
      if (await limitePorIp(req, 'listar-vagas-plataforma', 60, 3600)) {
        return send(429, { error: 'Muitas consultas em pouco tempo.' });
      }
      const ids = (await kvCmd(['SMEMBERS', 'panel:vagalink:index'])) || [];
      const hoje = diaSP(new Date());
      const vagas = [];
      for (const idBruto of ids) {
        const link = await lerVagaLink(String(idBruto || ''));
        if (!link) continue;
        if (link.ativo === false) continue;
        const ate = String(link.periodoAte || '').slice(0, 10);
        if (ate && ate < hoje) continue; // prazo encerrado: fora das ativas
        vagas.push({
          id: link.id,
          vagaTexto: link.vagaTexto || '',
          periodoAte: ate,
        });
      }
      vagas.sort((a, b) => String(a.vagaTexto).localeCompare(String(b.vagaTexto), 'pt-BR'));
      return send(200, { ok: true, vagas });
    }

    // --- passo 1 da confirmação: gerar e ENVIAR o código ao celular
    if (action === 'solicitarConfirmacao') {
      // ACESSO FÁCIL (28 dez 2026): na RECONFIRMAÇÃO de ação
      // sensível, a página pode vir SEM o celular — quem manda é a
      // sessão viva (o número é o da sessão, lido no servidor; a
      // página nunca precisa expor nem redigitar o número).
      let cel = soDigitos(body.celular);
      if (!cel && body.token) {
        const sessRef = await kvGetJson(`part:session:${String(body.token)}`, null);
        if (sessRef && sessRef.celular) cel = soDigitos(sessRef.celular);
      }
      if (cel.length < 10 || cel.length > 11) {
        return send(400, { error: ERRO_FORMATO_CELULAR });
      }
      // BLITZ DDD (Etapa 60): DDD que não existe no Brasil barra
      // AQUI, com a explicação — antes, o SMS era "enviado" pra um
      // número impossível e o código nunca chegava (a pessoa ficava
      // travada achando que o problema era o formato).
      if (!dddExiste(cel)) {
        return send(400, { error: erroDddInexistente(cel), dddInexistente: true });
      }
      // O "9 A MAIS" (25 dez 2026): SMS pra número com o 9 indevido
      // é SMS jogado fora — o número não existe e o código nunca
      // chega. A prevenção responde ANTES de qualquer envio, com o
      // número corrigido pra página oferecer em um toque.
      const corrSms = correcaoNoveAMais(cel);
      if (corrSms) return respostaNoveAMais(send, corrSms);
      const chaveCel = sha256(cel);
      // FUNIL DA VALIDAÇÃO (ETAPA 104): o número passou nas
      // conferências (formato, DDD, "9 a mais") — a pessoa INICIOU
      // uma validação de verdade. Conta aqui, antes das travas de
      // ritmo: quem é barrado pelo ritmo também informou o celular.
      // Best-effort: indicador nunca derruba o fluxo.
      try { await validacaoFunil.registrarEventoFunil('informados'); } catch { /* segue */ }
      const rlKey = `part:confirm:rl:${chaveCel}`;
      if (await kvCmd(['GET', rlKey])) {
        return send(429, { error: 'Um código já foi pedido há pouco. Aguarde 30 segundos e tente de novo.' });
      }
      // TETO DE ENVIOS POR NÚMERO (ETAPA 104): no máximo
      // CONFIRM_MAX_ENVIOS_JANELA códigos por número em cada janela
      // de 1 hora — protege o saldo de SMS e o número da pessoa de
      // virar alvo de disparo. Passou do teto: 429 com explicação.
      const enviosKey = `part:confirm:envios:${chaveCel}`;
      const enviosJanela = await kvCmd(['INCR', enviosKey]);
      if (enviosJanela === 1) { try { await kvCmd(['EXPIRE', enviosKey, String(CONFIRM_JANELA_ENVIOS_S)]); } catch { /* segue */ } }
      if (enviosJanela > CONFIRM_MAX_ENVIOS_JANELA) {
        return send(429, { error: 'Você já pediu muitos códigos para este número em pouco tempo. Aguarde um pouco e tente de novo — e confira se o número está certinho.', limiteEnvios: true });
      }
      const codigo = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
      // ETAPA 105 — CANAL DO CÓDIGO: a página manda o canal que a
      // pessoa tocou ('whatsapp' no botão principal, 'sms' no
      // secundário); sem canal no pedido, o padrão é o WhatsApp
      // (é a primeira opção da tela). Se o WhatsApp estiver
      // INDISPONÍVEL (ponte sem configuração ou Infobip recusando
      // o template), o envio cai pro SMS SOZINHO, na mesma
      // resposta — o candidato NUNCA fica travado por causa do
      // canal, e a página avisa que o código foi por SMS.
      const canalPedido = body.canal === 'sms' ? 'sms' : 'whatsapp';
      let canalUsado = canalPedido;
      let caiuParaSms = false;
      let respEnvio = null;
      try {
        respEnvio = await enviarCodigoConfirmacao(cel, codigo, canalPedido);
      } catch {
        respEnvio = null;
      }
      if (!envioAceito(respEnvio) && canalPedido === 'whatsapp' && respEnvio && respEnvio.canalIndisponivel) {
        try {
          const respSms = await enviarCodigoConfirmacao(cel, codigo, 'sms');
          if (envioAceito(respSms)) {
            respEnvio = respSms;
            canalUsado = 'sms';
            caiuParaSms = true;
          }
        } catch { /* o SMS também falhou: segue pro 503 de sempre */ }
      }
      if (!envioAceito(respEnvio)) {
        // FALHA FECHADO: sem provedor de envio (ou os dois canais
        // fora), nada é gerado nem mostrado.
        return send(503, { error: MSG_SEM_PROVEDOR, confirmacaoIndisponivel: true });
      }
      // FUNIL (ETAPA 104 + 105): o provedor ACEITOU o disparo —
      // conta o solicitado NO CANAL USADO e registra a mensagem
      // (messageId + status da resposta + canal) para a entrega
      // ser comprovada depois pelos relatórios da Infobip.
      // Disparo NÃO é entrega: sem messageId (provedor que não
      // devolve), só o contador anda.
      try {
        // Canal SOLICITADO × canal EFETIVAMENTE USADO (refino
        // do Augusto, 31 dez 11:52): os dois ficam registrados —
        // 'pedidos' no canal do toque, 'solicitados' no canal
        // que de fato enviou (diferem na queda pro SMS).
        await validacaoFunil.registrarEventoFunil('pedidos', canalPedido);
        await validacaoFunil.registrarEventoFunil('solicitados', canalUsado);
        if (respEnvio.messageId) {
          await validacaoFunil.registrarMensagemSms({
            messageId: respEnvio.messageId, celHash: chaveCel, grupoEnvio: respEnvio.statusGrupoId, canal: canalUsado, canalPedido,
          });
        }
      } catch { /* segue */ }
      // Guarda SÓ o hash do código (nunca o código), com validade e tentativas.
      // ETAPA 105: o canal usado fica no registro — é ele que diz
      // em qual canal a validação conta quando o código confere.
      await kvSetJson(`part:confirm:${chaveCel}`, {
        codeHash: sha256(`${cel}:${codigo}`), celular: cel, attempts: 0, criadoEm: now(), canal: canalUsado, canalPedido,
      }, CONFIRM_TTL_S);
      await kvSetJson(rlKey, { ts: now() }, CONFIRM_RL_S);
      // Costura de TESTE LOCAL (só existe com PANEL_LOCAL_KV=1, nunca em produção):
      // os testes leem o código "enviado" daqui porque não há provedor real.
      if (process.env.PANEL_LOCAL_KV === '1') {
        globalThis.__partTestConfirm = { celular: cel, codigo };
      }
      return send(200, { ok: true, enviado: true, validadeMin: CONFIRM_TTL_S / 60, canal: canalUsado, caiuParaSms });
    }

    // --- passo 2 da confirmação: conferir o código e abrir a sessão curta
    if (action === 'confirmarCodigo') {
      // ACESSO FÁCIL (28 dez 2026): na RECONFIRMAÇÃO, a página pode
      // vir sem o celular — o número é o da sessão viva (mesma
      // resolução do solicitarConfirmacao).
      let cel = soDigitos(body.celular);
      if (!cel && body.token) {
        const sessRef = await kvGetJson(`part:session:${String(body.token)}`, null);
        if (sessRef && sessRef.celular) cel = soDigitos(sessRef.celular);
      }
      const digitado = String(body.codigo || '').replace(/\D/g, '');
      if (!/^\d{6}$/.test(digitado)) {
        return send(400, { error: 'Digite o código de 6 dígitos que chegou no seu celular.' });
      }
      // BLITZ DDD (Etapa 60): o número pode vir em qualquer formato
      // (a chave da confirmação é o número CANÔNICO, então pedir num
      // formato e confirmar em outro casa do mesmo jeito); o que
      // barra é comprimento impossível ou DDD inexistente — com a
      // explicação, nunca com erro seco.
      if (cel.length < 10 || cel.length > 11) {
        return send(400, { error: ERRO_FORMATO_CELULAR });
      }
      if (!dddExiste(cel)) {
        return send(400, { error: erroDddInexistente(cel), dddInexistente: true });
      }
      const chaveCel = sha256(cel);
      const reg = await kvGetJson(`part:confirm:${chaveCel}`, null);
      if (!reg) {
        return send(400, { error: 'Nenhum código válido para este celular. Peça um código novo.' });
      }
      if ((reg.attempts || 0) >= CONFIRM_MAX_TENTATIVAS) {
        await kvCmd(['DEL', `part:confirm:${chaveCel}`]);
        return send(429, { error: 'Tentativas esgotadas para este código. Peça um código novo.' });
      }
      const esperado = Buffer.from(reg.codeHash, 'hex');
      const calculado = Buffer.from(sha256(`${cel}:${digitado}`), 'hex');
      if (esperado.length !== calculado.length || !crypto.timingSafeEqual(esperado, calculado)) {
        reg.attempts = (reg.attempts || 0) + 1;
        if (reg.attempts >= CONFIRM_MAX_TENTATIVAS) {
          await kvCmd(['DEL', `part:confirm:${chaveCel}`]);
          return send(429, { error: 'Código não conferiu e as tentativas acabaram. Peça um código novo.' });
        }
        await kvSetJson(`part:confirm:${chaveCel}`, reg, CONFIRM_TTL_S);
        return send(401, { error: 'Código não conferiu. Confira os números e tente de novo.' });
      }
      await kvCmd(['DEL', `part:confirm:${chaveCel}`]);
      // Confirmação concluída: libera o celular para pedir um código novo no
      // futuro (o limite de 1/min só segura pedidos NÃO concluídos).
      await kvCmd(['DEL', `part:confirm:rl:${chaveCel}`]);
      // ACESSO FÁCIL (28 dez 2026) — RECONFIRMAÇÃO de ação sensível:
      // a página pede um código NOVO com a sessão viva (finalidade
      // 'reconfirmar' + o token da sessão). Conferido o código, a
      // sessão ganha o carimbo reconfirmadoEm (a prova de posse fica
      // "fresca" por RECONFIRM_TTL_MS) e o MESMO token continua —
      // nenhuma sessão nova nasce. Sem sessão válida DAQUELE
      // celular, cai no fluxo normal de abrir sessão nova.
      if (body.finalidade === 'reconfirmar' && body.token) {
        const sessRef = await kvGetJson(`part:session:${String(body.token)}`, null);
        if (sessRef && soDigitos(sessRef.celular) === cel) {
          sessRef.reconfirmadoEm = now();
          await kvSetJson(`part:session:${String(body.token)}`, sessRef, SESSAO_TTL_S);
          return send(200, { ok: true, token: String(body.token), reconfirmado: true, validadeMin: SESSAO_TTL_S / 60 });
        }
      }
      // FUNIL (ETAPA 104): uma validação NOVA se concluiu (a
      // reconfirmação de ação sensível retorna antes, acima, e não
      // conta — quem reconfirma já validou uma vez). Best-effort.
      // ETAPA 105: a validação conta TAMBÉM no canal em que o
      // código viajou (guardado no registro da confirmação).
      try { await validacaoFunil.registrarEventoFunil('validados', reg.canal); } catch { /* segue */ }
      const token = crypto.randomBytes(32).toString('hex');
      await kvSetJson(`part:session:${token}`, { celular: cel, criadoEm: now() }, SESSAO_TTL_S);
      return send(200, { ok: true, token, validadeMin: SESSAO_TTL_S / 60 });
    }

    // --- VARREDURA VISÍVEL NA VOLTA, ANTES DO CÓDIGO (Augusto, 22 dez
    // 2026, 09:04): a pessoa digitou código único + celular no Passo 1
    // do acompanhar e, ANTES de liberar o botão de receber o Código de
    // Validação de Acesso, o número digitado é conferido com o(s)
    // número(s) de dentro do currículo JÁ NAQUELE MOMENTO — sem gastar
    // SMS nenhum. Vereditos:
    //   'bate'               — mesmo número: ✅ e o botão é liberado.
    //   'divergente'         — leitura CERTA e número diferente: ⚠️ +
    //                          caminho de correção (a página decide;
    //                          entrar mesmo assim segue possível — a
    //                          conferência pós-validação é a segunda
    //                          camada e ninguém fica trancado fora).
    //   'divergente-simples' — só o DDD difere/falta: aviso calmo e o
    //                          botão é liberado (correção simples).
    //   'incerto'            — foto, leitura incerta ou sem currículo
    //                          na ferramenta: NÃO bloqueia — o botão é
    //                          liberado e segue pro código normalmente
    //                          (trava de certeza mantida).
    //   'nao-encontrado'     — código+celular não casam com nenhum
    //                          cadastro (resposta NEUTRA: não revela
    //                          qual dos dois falhou) e nenhum SMS sai.
    // SEGURANÇA: sem posse provada, a resposta NÃO traz número nenhum
    // do currículo (nem os últimos dígitos — esses só aparecem depois
    // da validação, no alerta que já existe). A nota interna do painel
    // NÃO é gravada aqui: quem grava é a conferência pós-validação,
    // com o número VALIDADO, como sempre.
    if (action === 'conferirAntesDoCodigo') {
      if (await limitePorIp(req, 'conferir-antes', 30, 3600)) {
        return send(429, { error: 'Muitas conferências em pouco tempo. Aguarde um pouco e tente de novo.' });
      }
      const codigoBruto = String(body.codigo || '').trim();
      const codigo = codigoNumerico(codigoBruto);
      if (codigoBruto && !codigo) return send(400, { error: ERRO_CODIGO });
      const cel = soDigitos(body.celular);
      if (!codigo) {
        return send(400, { error: 'Digite o seu Código Único e o celular com DDD para eu conferir.' });
      }
      // BLITZ DDD (Etapa 60): formato impossível ou DDD inexistente
      // respondem com a explicação do que conferir (a página trata o
      // 400 como "incerto" e libera o botão do SMS, onde o pedido
      // mostra a mesma explicação) — número válido em qualquer
      // formato segue pra conferência normalmente.
      if (cel.length < 10 || cel.length > 11) {
        return send(400, { error: ERRO_FORMATO_CELULAR });
      }
      if (!dddExiste(cel)) {
        return send(400, { error: erroDddInexistente(cel), dddInexistente: true });
      }
      if (await isTombstonedFormas(codigo, cel)) {
        return send(200, { ok: true, veredito: 'nao-encontrado' });
      }
      // ETAPA 40: pendente de validação — a conferência da volta roda
      // sobre o ARQUIVO PENDENTE (o currículo ainda não recepcionado),
      // com os mesmos vereditos e a mesma neutralidade (sem posse
      // provada, nenhum número do currículo aparece). A varredura de
      // expirados roda junto: pendente vencido some antes da resposta.
      await varrerPendentesExpirados();
      // VOLTA TOLERANTE do "9 a mais" (25 dez 2026): o pendente é
      // procurado pelo número digitado E pela variante dele.
      let pendConf = await lerPendentePorCelular(cel);
      if (!pendConf) {
        const vPend = varianteNoveAMais(cel);
        if (vPend) pendConf = await lerPendentePorCelular(vPend);
      }
      if (pendConf && String(pendConf.codigo) === codigo) {
        const metaPend = await curriculo.lerMetaCurriculoPendente(codigo);
        if (!metaPend) return send(200, { ok: true, veredito: 'incerto', motivo: 'sem-curriculo' });
        const confP = conferenciaCelular({ tipo: metaPend.tipo, triagem: metaPend.triagem, dados: metaPend.dados }, formaQueCasa(pendConf.celular, cel) || cel);
        if (confP.estado === 'bate') return send(200, { ok: true, veredito: 'bate' });
        if (confP.estado === 'divergente') return send(200, { ok: true, veredito: 'divergente' });
        if (confP.estado === 'divergente-simples') return send(200, { ok: true, veredito: 'divergente-simples' });
        return send(200, { ok: true, veredito: 'incerto', motivo: 'leitura-incerta' });
      }
      const p = await getParticipant(codigo);
      if (!p || !celularBateTolerante(p.celular, cel)) {
        return send(200, { ok: true, veredito: 'nao-encontrado' });
      }
      let meta = await curriculo.lerMetaCurriculo(codigo);
      meta = await metaComExtracaoAtualizada(codigo, meta);
      if (!meta) return send(200, { ok: true, veredito: 'incerto', motivo: 'sem-curriculo' });
      // Achou pela variante? A conferência contra o currículo roda
      // com a forma que CASA com o cadastro (a registrada) — o
      // veredito continua falando do número de verdade da pessoa.
      const conf = conferenciaCelular(meta, formaQueCasa(p.celular, cel) || cel);
      if (conf.estado === 'bate') return send(200, { ok: true, veredito: 'bate' });
      if (conf.estado === 'divergente') return send(200, { ok: true, veredito: 'divergente' });
      if (conf.estado === 'divergente-simples') return send(200, { ok: true, veredito: 'divergente-simples' });
      return send(200, { ok: true, veredito: 'incerto', motivo: 'leitura-incerta' });
    }

    // --- FLUXO NOVO DE ENVIO (22 dez 2026): ações SEM sessão. No
    // desenho aprovado, o anexo vem ANTES da confirmação do celular
    // (Passo 1) e o resultado do Desafio chega por token de uso único;
    // o que protege esses dados é o token aleatório de 256 bits que só
    // o navegador da pessoa guarda (+ TTL). NADA aqui cria participante,
    // código ou qualquer coisa visível para recrutador.
    if (action === 'registrarResultado') {
      // A página do Desafio deposita o resultado recém-feito e recebe
      // um token de uso único (TTL 2h). Sem nome, sem celular: participar
      // continua livre e invisível até a pessoa decidir enviar.
      if (await limitePorIp(req, 'resultado', 30, 3600)) {
        return send(429, { error: 'Muitos resultados em pouco tempo. Aguarde um pouco e tente de novo.' });
      }
      const r = (body.resultado && typeof body.resultado === 'object') ? body.resultado : {};
      const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
      const total = num(r.total_questoes != null ? r.total_questoes : r.total);
      const acertos = num(r.acertos);
      const pontuacao = num(r.pontuacao);
      if (total == null || total < 1 || total > 100 || acertos == null || acertos < 0 || acertos > total || pontuacao == null || pontuacao < 0) {
        return send(400, { error: 'Resultado inválido. Participe de novo e tente enviar outra vez.' });
      }
      const respondidas = num(r.questoes_respondidas != null ? r.questoes_respondidas : acertos);
      // NÍVEL DA TENTATIVA (Augusto + Fábio, 22 dez 2026, 10:37/10:40):
      // a página do Desafio manda a dificuldade ESCOLHIDA da partida
      // ('facil' | 'medio' | 'dificil') — é ela que alimenta a trava de
      // 2 participações por nível em cada envio e o contador que o
      // painel mostra ("usou X de 6"). Sem o campo (página antiga ou o
      // Simulador, que não tem nível), a tentativa cai no balde 'outro',
      // com o mesmo teto de 2 por envio.
      const difBruta = String(r.dificuldade || r.nivelTentativa || '').toLowerCase();
      const nivelTentativa = difBruta === 'facil' ? 'facil'
        : difBruta === 'medio' ? 'medio'
        : (difBruta === 'dificil' || difBruta === 'desafiador') ? 'desafiador'
        : 'outro';
      const resultado = {
        desafio: String(r.desafio || 'Desafio das Profissões').trim().slice(0, 80) || 'Desafio das Profissões',
        area: String(r.area || '').trim().slice(0, 80),
        vaga: String(r.vaga || '').trim().slice(0, 120),
        pontuacao: String(Math.round(pontuacao)),
        acertos: String(Math.round(acertos)),
        questoes_respondidas: String(Math.round(respondidas == null ? acertos : respondidas)),
        total_questoes: String(Math.round(total)),
        nivel: String(r.nivel || '').slice(0, 160),
        nivelTentativa,
        detalhe: String(r.detalhe || '').slice(0, 6000),
        origem: String(r.origem || 'direto').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 20) || 'direto',
        criadoEm: now(),
      };
      const token = crypto.randomBytes(32).toString('hex');
      await kvSetJson(`panel:resultado:${token}`, resultado, RESULT_TTL_S);
      return send(200, { ok: true, resultadoToken: token, validadeMin: RESULT_TTL_S / 60 });
    }

    if (action === 'registrarParticipacaoIdentificada') {
      // ETAPA 87 (ordem do Augusto, 30 dez 2026): quem JÁ é participante
      // identificado e validado (sessão da Área viva neste aparelho) e
      // CONCLUI o Desafio das Profissões ou a Simulação de Entrevista
      // fica com a participação marcada no histórico DELE
      // (panel:participations:<codigo>) — é o que alimenta os selos de
      // participação do cartão no painel. Quem NÃO tem sessão (brincar
      // livre, anônimo) segue invisível, como sempre: nada é registrado
      // e a resposta é o mesmo 200 silencioso. NADA é criado aqui: sem
      // participante existente, sem sessão válida ou com lápide, a ação
      // não grava nada. A credencial é o token da sessão (o mesmo que a
      // Área usa); a página chama em segundo plano e ignora a resposta.
      if (await limitePorIp(req, 'partident', 30, 3600)) {
        return send(200, { ok: true, registrada: false });
      }
      const tokSess = String(body.token || '');
      const sess = tokSess ? await kvGetJson(`part:session:${tokSess}`, null) : null;
      if (!sess || !sess.celular) return send(200, { ok: true, registrada: false });
      const celSessao = soDigitos(sess.celular);
      const codigo = celSessao ? await kvCmd(['GET', `panel:bycel:${celSessao}`]) : null;
      if (!codigo) return send(200, { ok: true, registrada: false });
      const p = await getParticipant(String(codigo));
      if (!p) return send(200, { ok: true, registrada: false });
      const r = (body.resultado && typeof body.resultado === 'object') ? body.resultado : {};
      const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
      const total = num(r.total_questoes != null ? r.total_questoes : r.total);
      const acertos = num(r.acertos);
      const pontuacao = num(r.pontuacao);
      if (total == null || total < 1 || total > 100 || acertos == null || acertos < 0 || acertos > total || pontuacao == null || pontuacao < 0) {
        return send(200, { ok: true, registrada: false });
      }
      const respondidas = num(r.questoes_respondidas != null ? r.questoes_respondidas : acertos);
      const entrada = {
        desafio: ehSimulacao(r.desafio) ? 'Simulador de Entrevista' : 'Desafio das Profissões',
        area: String(r.area || '').trim().slice(0, 80), vaga: '',
        data_hora: dataHoraBR(), pontuacao: String(Math.round(pontuacao)),
        acertos: String(Math.round(acertos)),
        questoes_respondidas: String(Math.round(respondidas == null ? acertos : respondidas)),
        total_questoes: String(Math.round(total)),
        nivel: String(r.nivel || '').slice(0, 160), detalhe: String(r.detalhe || '').slice(0, 6000),
        tentativasUso: null, origem: 'identificado', via: 'sessao',
      };
      const hist = await kvGetJson(`panel:participations:${codigo}`, []);
      const chaveEntrada = `${entrada.data_hora}|${entrada.desafio}|${entrada.pontuacao}`;
      if (!hist.some((e) => `${e.data_hora}|${e.desafio}|${e.pontuacao}` === chaveEntrada)) {
        hist.push(entrada);
        await kvSetJson(`panel:participations:${codigo}`, hist);
      }
      return send(200, { ok: true, registrada: true });
    }

    if (action === 'estagiarCurriculo') {
      // Passo 1 do fluxo novo: anexa e ESTAGIA o currículo (validação
      // de formato/páginas/tamanho + pré-varredura rodam NA HORA, com
      // as mesmas travas do envio antigo). Nada é registrado ainda.
      // LIMITE POR IP (CORREÇÃO DE CAPACIDADE, 28 dez 2026): era
      // 20/hora — operadora de celular no Brasil põe centenas de
      // pessoas atrás do MESMO IP (CGNAT), então num anúncio nacional
      // gente de verdade recebia "muitos anexos" sem ter feito nada.
      // Agora 300/hora por IP: continua anti-abuso (robô anexando em
      // massa bate no teto em minutos) sem punir a multidão legítima.
      // As proteções por celular/código (lápide, token de estágio de
      // 256 bits, código que nasce só na conclusão) seguem as mesmas.
      if (await limitePorIp(req, 'cvstage', 300, 3600)) {
        return send(429, { error: 'Muitos anexos em pouco tempo. Aguarde um pouco e tente de novo.' });
      }
      const nomeArquivo = String(body.nomeArquivo || 'curriculo').slice(0, 120);
      const b64 = String(body.arquivoBase64 || '').replace(/^data:[^,]*,/, '').replace(/\s/g, '');
      if (!b64) return send(400, { error: 'Nenhum arquivo chegou. Tente anexar de novo.' });
      let buf;
      try { buf = Buffer.from(b64, 'base64'); } catch { buf = Buffer.alloc(0); }
      if (!buf.length) return send(400, { error: 'O arquivo chegou vazio. Tente de novo.' });
      if (buf.length > curriculo.MAX_BYTES) {
        return send(400, { error: 'Arquivo maior que 5 MB. Envie um currículo menor — ou mande este pelo WhatsApp (11) 2450-7806, com seu nome e seu código.' });
      }
      const r = curriculo.triarCurriculoCompleto(buf, { nomeArquivo });
      if (!r.ok) {
        if (r.erro === 'paginas') {
          return send(400, { error: `Este arquivo tem ${r.paginas} páginas — o limite aqui é ${curriculo.MAX_PAGINAS} páginas. Envie um currículo mais enxuto, ou mande este pelo WhatsApp (11) 2450-7806, com seu nome e código.` });
        }
        return send(400, { error: 'Formato não aceito aqui. Envie PDF, Word (DOC ou DOCX) ou uma foto do currículo (JPG ou PNG) — ou mande pelo WhatsApp (11) 2450-7806, com seu nome e código.' });
      }
      // Se a pessoa JÁ confirmou o celular nesta visita, o estágio
      // nasce amarrado ao número — é o que deixa a exclusão definitiva
      // (e a do painel) encontrar e apagar o anexo temporário.
      let celStage = '';
      const tokSess = String(body.token || '');
      if (tokSess) {
        const s = await kvGetJson(`part:session:${tokSess}`, null);
        if (s) celStage = soDigitos(s.celular);
      }
      const token = crypto.randomBytes(32).toString('hex');
      const meta = await salvarEstagiado(token, buf, {
        nomeArquivo, tipo: r.tipo, tamanhoBytes: r.tamanhoBytes, paginas: r.paginas,
        triagem: r.triagem, dados: r.dados || {}, celular: celStage,
        // ENVIO EXPRESS: sugestões calculadas UMA vez, na hora do
        // anexo (o texto extraído não fica guardado na meta).
        sugestoes: sugestoesDoCurriculo(r.dados || {}, r.textoBusca),
      });
      return send(200, { ok: true, stagedToken: token, validadeHoras: STAGE_TTL_S / 3600, curriculo: resumoEstagiado(meta) });
    }

    if (action === 'estagiadoResumo') {
      // A tela reabre (ex.: voltou do Desafio) e confere o anexo que
      // ficou guardado: só o resumo, só com o token do estágio.
      const st = await lerEstagiado(String(body.stagedToken || ''));
      if (!st) return send(404, { error: 'O currículo anexado não está mais aqui (pode ter vencido). Anexe de novo.' });
      return send(200, { ok: true, curriculo: resumoEstagiado(st.meta) });
    }

    if (action === 'descartarEstagiado') {
      const token = String(body.stagedToken || '');
      if (!tokenAleatorioOk(token)) return send(400, { error: 'Token do anexo inválido.' });
      await apagarEstagiado(token);
      return send(200, { ok: true, descartado: true });
    }

    if (action === 'baixarEstagiado') {
      // A pessoa VÊ o próprio arquivo que anexou (Augusto, 22 dez
      // 2026, 08:36): no alerta de divergência do envio, ela precisa
      // abrir o currículo anexado pra conferir o número que está
      // dentro dele. A credencial é o próprio token do estágio (256
      // bits, só no navegador dela) — mesmo portão do estagiadoResumo.
      // Devolve SÓ o arquivo dela: nenhum dado extraído, nenhuma
      // triagem (a pré-varredura continua interna, como sempre).
      const st = await lerEstagiado(String(body.stagedToken || ''));
      if (!st) return send(404, { error: 'O currículo anexado não está mais aqui (pode ter vencido). Anexe de novo.' });
      const MIMES = {
        pdf: 'application/pdf', doc: 'application/msword',
        docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
      };
      return send(200, {
        ok: true, nomeArquivo: st.meta.nomeArquivo || 'curriculo',
        tipo: st.meta.tipo || '', mime: MIMES[st.meta.tipo] || 'application/octet-stream',
        arquivoBase64: st.buffer.toString('base64'),
      });
    }

    // --- daqui para baixo, TUDO exige a sessão da confirmação (posse
    // do número) — EXCETO o concluirEnvio (INVERSÃO DA ROTA, Augusto,
    // 22 dez 2026, 07:59): o SMS estava atrasando demais (códigos
    // chegando todos de uma vez, gente esperando 1h30), então o
    // PRIMEIRO envio não pede mais código nenhum. Sem sessão, o celular
    // dono do envio é o DIGITADO no Passo 4 e o cadastro nasce marcado
    // "celular não validado" (selo interno no painel); a validação por
    // SMS vira ato do SEGUNDO acesso (acompanhar), como sempre foi lá.
    const sessToken = String(body.token || '');
    const sessao = sessToken ? await kvGetJson(`part:session:${sessToken}`, null) : null;
    if (!sessao && action !== 'concluirEnvio') {
      // ETAPA 40: as decisões da tela do PENDENTE (concordar /
      // desistir / ver o status) usam o token de decisão emitido no
      // barramento (256 bits, só no navegador da pessoa, validade =
      // prazo do pendente) — mesmo desenho do notifToken da tela
      // final. Sem clique em nenhuma opção, o pendente vale até o
      // prazo (escolha de implementação registrada na Etapa 40).
      if ((action === 'concordarPendente' || action === 'desistirPendente' || action === 'statusPendente') && body.tokenDecisao) {
        const reg = await kvGetJson(chavePendenteToken(String(body.tokenDecisao)), null);
        const pend = reg ? await lerPendente(reg.codigo) : null;
        if (!reg || !pend || Number(reg.expira || 0) < Date.now()) {
          return send(401, { error: 'Este botão venceu. Entre em "Acompanhar minha candidatura" para ver o seu currículo pendente.' });
        }
        if (action === 'statusPendente') {
          return send(200, { ok: true, pendente: recortePendentePublico(pend) });
        }
        if (action === 'concordarPendente') {
          pend.concordouEm = now();
          await gravarPendente(pend);
          return send(200, { ok: true, pendente: recortePendentePublico(pend) });
        }
        // desistirPendente: apaga TUDO na hora. Quem já é
        // participante recepcionado perde só o pendente; quem só tem
        // o pendente sai pelo caminho definitivo (lápide mínima).
        const pExiste = await getParticipant(pend.codigo);
        if (pExiste) await apagarPendenteCompleto(pend.codigo);
        else await excluirDefinitivo({ codigo: pend.codigo, celular: pend.celular, nome: pend.nome });
        await contarPendenteStats('desistencias');
        return send(200, { ok: true, desistiu: true });
      }
      // ÚNICA exceção além do concluirEnvio: o botão de notificações
      // da tela final do envio, com o token de uso único emitido na
      // conclusão (vale 2h, só grava a preferência de avisos).
      if (action === 'salvarAvisos' && body.notifToken) {
        const nt = await kvGetJson(`panel:notiftoken:${String(body.notifToken)}`, null);
        const codigoNt = codigoNumerico(String(body.codigo || ''));
        if (!nt || !codigoNt || String(nt.codigo) !== codigoNt || Number(nt.expira || 0) < Date.now()) {
          return send(401, { error: 'Este botão venceu. Entre em Acompanhar o andamento para ligar os avisos por lá.' });
        }
        const pref = await gravarPrefAvisos(codigoNt, body);
        return send(200, { ok: true, avisosCelular: pref.avisos_celular, envioAtivo: false });
      }
      return send(401, { error: ERRO_SESSAO, precisaConfirmar: true });
    }
    const celSessao = sessao ? soDigitos(sessao.celular) : soDigitos(body.celular);

    // --- recuperação do código: só depois de confirmar a posse do celular
    if (action === 'recuperarCodigo') {
      if (await isTombstonedFormas('', celSessao)) {
        return send(404, { error: ERRO_SEM_PARTICIPACAO });
      }
      const codigos = await kvCmd(['SMEMBERS', 'panel:participants:index']);
      const achados = [];
      for (const codigo of codigos) {
        const p = await kvGetJson(`panel:participant:${codigo}`, null);
        if (p && celularBateTolerante(p.celular, celSessao)) achados.push(p);
      }
      if (!achados.length) {
        return send(404, { error: ERRO_SEM_PARTICIPACAO });
      }
      achados.sort((a, b) => Number(b.codigo) - Number(a.codigo));
      const p = achados[0];
      return send(200, { ok: true, codigo: p.codigo, primeiroNome: firstName(p.nome) });
    }

    // --- FLUXO NOVO: concluir o envio. É AQUI que a participação
    // NASCE: antes disso, participar não registrou nada e o currículo
    // era só um anexo temporário. Mesmo celular = mesmo código único,
    // como sempre. Com sessão, o celular dono é o VALIDADO por SMS;
    // sem sessão (a rota nova), é o digitado no Passo 4 — a credencial
    // deste caminho é o token do anexo estagiado (256 bits, só no
    // navegador da pessoa), com ritmo limitado por IP.
    if (action === 'concluirEnvio') {
      const envioValidado = Boolean(sessao);
      if (!envioValidado) {
        if (celSessao.length < 10 || celSessao.length > 11) {
          return send(400, { error: ERRO_FORMATO_CELULAR });
        }
        // BLITZ DDD (Etapa 60): DDD inexistente barra no envio com
        // a explicação — o cadastro NÃO nasce com um DDD impossível
        // (que travaria a pessoa na volta, sem SMS e sem acesso).
        if (!dddExiste(celSessao)) {
          return send(400, { error: erroDddInexistente(celSessao), dddInexistente: true });
        }
        // PREVENÇÃO DO "9 A MAIS" (Augusto, 25 dez 2026, 23:03):
        // sem sessão, o celular dono do envio é o DIGITADO — se ele
        // vier com o 9 indevido na frente de número de fixo, o
        // cadastro nasceria com um número que NÃO EXISTE (o SMS da
        // volta nunca chegaria). NÃO conclui: responde 400 com o
        // número corrigido (sem o 9) pra página oferecer a correção
        // em um toque. Com sessão, o número já provou posse por SMS
        // (o código chegou nele) — esse caminho não muda.
        const corrNove = correcaoNoveAMais(celSessao);
        if (corrNove) return respostaNoveAMais(send, corrNove);
        // LIMITE POR IP (CORREÇÃO DE CAPACIDADE, 28 dez 2026): era
        // 30/hora — pelo CGNAT das operadoras, centenas de candidatos
        // legítimos dividem o mesmo IP e eram barrados sem ter feito
        // nada errado. Agora 300/hora por IP (anti-abuso continua: o
        // teto é por hora e por IP, e concluir exige o token do anexo
        // estagiado, de 256 bits, que só o navegador de quem anexou
        // tem). Proteções por celular/código inalteradas.
        if (await limitePorIp(req, 'concluir-sem-validacao', 300, 3600)) {
          return send(429, { error: 'Muitos envios em pouco tempo. Aguarde um pouco e tente de novo.' });
        }
      }
      if (await isTombstonedFormas('', celSessao)) {
        // Celular que pediu exclusão definitiva: o envio NÃO
        // ressuscita registro nenhum por este caminho. TRAVA DE
        // RETORNO (item 23 do painel, ordem do Augusto em 22 dez
        // 2026, 10:50): a tentativa é REGISTRADA na quarentena da
        // diretoria — ela decide se a pessoa volta. A resposta ao
        // candidato NÃO muda (o mesmo 403 de sempre) e uma falha no
        // registro nunca muda a resposta.
        try { await registrarTentativaRetornoExcluido(body, celSessao); } catch { /* segue */ }
        return send(403, { error: 'Este celular pediu a exclusão dos dados. Para participar de novo, fale com a gente no WhatsApp (11) 2450-7806.' });
      }
      const stagedToken = String(body.stagedToken || '');
      const staged = await lerEstagiado(stagedToken);
      if (!staged) {
        return send(400, { error: 'Seu currículo anexado venceu ou não foi encontrado. Volte ao Passo 1 e anexe de novo para concluir.' });
      }
      // CENTRAL DIGITAL — FASE 1: o link exclusivo resolve a
      // vaga/empresa no servidor (o candidato não digita empresa).
      const vagaLink = await lerVagaLink(String(body.vagaLinkId || ''));
      const destinos = (body.destinos && typeof body.destinos === 'object') ? body.destinos : {};
      const destVaga = (destinos.vaga && typeof destinos.vaga === 'object') ? destinos.vaga : null;
      const destBanco = (destinos.banco && typeof destinos.banco === 'object') ? destinos.banco : null;
      if (!destVaga && !destBanco) {
        return send(400, { error: 'Escolha pelo menos um destino: uma vaga, o Banco de Oportunidades — ou os dois.' });
      }
      let vagaTexto = '';
      let origemVaga = '';
      let areaVaga = '';
      if (destVaga) {
        vagaTexto = String(destVaga.texto || '').trim().slice(0, 120);
        if (vagaLink && vagaLink.vagaTexto) vagaTexto = String(vagaLink.vagaTexto).trim().slice(0, 120);
        if (!vagaTexto) return send(400, { error: 'Para o destino "vaga", escreva o nome da vaga que você quer.' });
        origemVaga = String(destVaga.origem || '').trim().slice(0, 40);
        if (origemVaga && !ORIGENS_VAGA.includes(origemVaga)) {
          // ENVIO EXPRESS (29 dez 2026): a origem agora chega pelo
          // PARÂMETRO do link (?origem=) — um slug curto (ex.:
          // 'augustonamidia', 'whatsapp', 'direto'). Aceita o slug
          // limpo (a mesma régua do registrarResultado); o que não
          // for lista conhecida nem slug limpo continua barrado.
          const slug = origemVaga.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 20);
          if (slug.length >= 2) origemVaga = slug;
          else return send(400, { error: 'Origem da vaga inválida. Escolha uma opção da lista "Onde você viu essa vaga?".' });
        }
        // ÁREA DA VAGA OBRIGATÓRIA (Augusto + Fábio, 22 dez 2026,
        // 10:37): a vaga tem que estar IDENTIFICADA pela área — sem a
        // área, o currículo NÃO sai, igual à regra do Banco. A área é
        // texto livre: o que a pessoa escolher na lista OU digitar
        // vale — o servidor nunca confere contra lista fechada.
        areaVaga = String(destVaga.area || '').trim().slice(0, 80);
        if (!areaVaga) {
          return send(400, { error: 'Falta escolher a sua área — a área da vaga é obrigatória para concluir o envio.' });
        }
      }
      let areaBanco = '';
      if (destBanco) {
        areaBanco = String(destBanco.area || '').trim().slice(0, 80);
        if (!areaBanco) {
          // A regra de sempre do Banco: sem a área, o envio NÃO completa.
          return send(400, { error: 'Falta escolher a sua área — para o Banco de Oportunidades, sem ela o envio não completa.' });
        }
      }
      // ETAPA 40 (Augusto, 23 dez 2026, 18:12–18:38; implantação
      // autorizada às 20:07) — MUDANÇA DE COMPORTAMENTO, LOGADA:
      // a conferência de celular NÃO mora mais no envio. Até a
      // Etapa 39, divergência CERTA de celular barrava o
      // concluirEnvio com 409 (desenho da Etapa 23). Pela ordem nova
      // dele, o TELEFONE não é conferido no envio — só no SEGUNDO
      // acesso (conferirAntesDoCodigo + conferência pós-validação,
      // que seguem intactos). O dado pessoal em EXCESSO não barra
      // mais NADA (Central Digital — Fase 1, 25 dez 2026, revendo a
      // Etapa 40): ele é só COLETADO aqui (motivosExcesso) e vira o
      // registro interno p.excessoDados + o alerta amigável do
      // segundo acesso.
      const motivosExcesso = curriculo.motivosExcessoPessoais(staged.meta.triagem);
      // ETAPA 94: os tipos discriminados (CPF/RG/endereço completo)
      // da MESMA varredura — vão no registro (p.excessoDados.tipos,
      // pro selo do painel) e na resposta, pra tela de recebido
      // repetir o alerta vermelho da tela de envio.
      const tiposExcesso = curriculo.tiposExcessoCandidato(staged.meta.triagem);
      // Nome: o digitado no Passo 3; sem ele, o extraído do currículo
      // na pré-varredura; sem nenhum dos dois, o envio não completa.
      // NOME COMPLETO OBRIGATÓRIO (Augusto + Fábio, 22 dez 2026,
      // 10:37): nome E sobrenome, igual ao do currículo — nome de uma
      // palavra só NÃO conclui (é por esse nome que o recrutador
      // encontra a pessoa; sem ele, vira bagunça).
      let nome = String(body.nome || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 120);
      if (nome.replace(/\s/g, '').length < 3) nome = String((staged.meta.dados && staged.meta.dados.nome) || '').trim();
      const partesNome = nome.split(/\s+/).filter((w) => (w.match(/\p{L}/gu) || []).length >= 2);
      if (partesNome.length < 2) {
        return send(400, { error: 'Precisamos do seu nome completo, igual ao do currículo — com nome e sobrenome — para concluir o envio.' });
      }

      // BLOQUEIO DE MENOR DE 18 (ETAPA 84 — Augusto, 29 dez 2026,
      // 20:37): "na hora que vai se inscrever para a vaga também.
      // Se é menor, não é para aceitar. A vaga não tem
      // disponibilidade para menores." A data de nascimento lida
      // do currículo ESTAGIADO decide AQUI, antes de qualquer
      // gravação: menoridade COMPROVADA → o envio NÃO nasce (sem
      // registro, sem Código Único, sem SMS e sem consumir os
      // tokens do Desafio) e o anexo temporário é apagado. É a
      // ÚNICA recusa nova do fluxo — todo o resto segue o "recebe
      // tudo, alerta depois" da Central Digital. FRONTEIRA (só o
      // ano de quem faz 18 neste ano civil, sem mês/dia): NÃO
      // prova menoridade — o envio conclui e o registro nasce com
      // o alerta âmbar de idade (p.alertaIdade, montado logo
      // abaixo, junto da divergência de nome). Sem data nenhuma
      // no currículo: fluxo normal, sem alerta.
      const idadeCv = curriculo.avaliarIdadeDoArquivo(staged.buffer, staged.meta.tipo);
      if (idadeCv.decisao === 'menor') {
        try { await apagarEstagiado(stagedToken); } catch { /* a resposta não muda */ }
        return send(403, {
          error: 'Obrigado por querer participar! As vagas e o Banco de Oportunidades são para maiores de 18 anos. Pela data de nascimento do seu currículo, você ainda não tem 18 anos — por isso, este cadastro não pôde ser concluído. Quando você completar 18 anos, volte aqui: vai ser muito bem-vindo(a)!',
          menorDeIdade: true,
        });
      }
      const alertaIdadeFronteira = idadeCv.decisao === 'fronteira' ? idadeCv : null;

      // Participação existente DESTE celular: SÓ pelo índice por
      // celular (panel:bycel) — CORREÇÃO DE CAPACIDADE (28 dez 2026,
      // auditoria do anúncio): a VARREDURA do índice geral que morava
      // aqui (SMEMBERS + 1 leitura por participante, em sequência)
      // MORREU. Ela lia a base INTEIRA a cada envio de celular novo:
      // base 2.000 = ~4.000 leituras e ~25 s por envio; base 8.000 =
      // ~16.000 leituras e ~100 s — o envio quebrava no meio do pico.
      // O índice por celular hoje é alimentado por TODOS os caminhos
      // de nascimento de um participante: este concluirEnvio (SET
      // logo abaixo), a volta validada por SMS (SET na confirmação) e
      // o syncParticipants do painel (Forms/planilha-mestre, que
      // passou a gravar o bycel no upsert); a base antiga sem o
      // índice foi completada UMA vez pela ação administrativa
      // backfillBycel (api/panel.js). A conferência tolerante sobre o
      // registro achado (celularBateTolerante, logo abaixo) continua
      // sendo o guarda: apontamento velho/duplicado que não casa com
      // o número digitado é ignorado, igual era na varredura. Quem
      // NÃO está no índice é candidato novo de verdade — mesmo
      // celular continua = mesmo Código Único, porque todo cadastro
      // que nasce grava o seu bycel na hora (e a exclusão o apaga,
      // com a lápide conferida ANTES, no começo desta ação).
      // (A varredura que RESTA no recuperarCodigo é outro caminho:
      // raro, atrás de sessão validada por SMS — fora do fluxo do
      // anúncio; fica registrada aqui de propósito, não é esquecida.)
      let existente = null;
      // A variante do "9 a mais" também é o MESMO celular: quem
      // nasceu com o número errado e reenvia com a forma certa cai
      // no cadastro de sempre (mesmo código) — e o registro passa a
      // guardar a forma digitada agora (p.celular = celSessao, logo
      // abaixo): o cadastro se corrige sozinho no reenvio.
      const chavesBycel = [`panel:bycel:${celSessao}`];
      const varBycel = varianteNoveAMais(celSessao);
      if (varBycel) chavesBycel.push(`panel:bycel:${varBycel}`);
      for (const chaveIdx of chavesBycel) {
        if (existente) break;
        const codIdx = await kvCmd(['GET', chaveIdx]);
        if (codIdx) {
          const p0 = await kvGetJson(`panel:participant:${codIdx}`, null);
          if (p0 && celularBateTolerante(p0.celular, celSessao)) existente = p0;
        }
      }
      // (Sem varredura de reserva: ver a CORREÇÃO DE CAPACIDADE no
      // comentário acima — o índice por celular é a única fonte.)

      // TRAVA DE PARTICIPAÇÕES — REGRA NOVA (Augusto + Fábio, 22 dez
      // 2026, 10:37/10:40, SUBSTITUI a trava de 2 por envio/dia): o
      // direito nasce NESTE envio — até 2 participações em CADA nível
      // (Fácil, Médio, Desafiador) = até 6 neste envio; vale a MELHOR
      // pontuação das apresentadas. Concluiu o envio, acabou: a
      // tentativa não usada morre com ele (os tokens são de uso único
      // e têm TTL de 2h) — nada de voltar outro dia pra refazer o
      // teste DESTE envio. Um NOVO envio de currículo abre um direito
      // novo, julgado só pelos tokens DELE (sem chave por dia, sem
      // memória entre envios). A trava NUNCA recusa o envio: o
      // currículo vai de qualquer jeito, com ou sem resultado.
      const tokensApresentados = [];
      const brutos = [];
      if (Array.isArray(body.resultadoTokens)) brutos.push(...body.resultadoTokens);
      if (body.resultadoToken) brutos.push(body.resultadoToken);
      for (const t of brutos) {
        const s = String(t || '');
        if (tokenAleatorioOk(s) && !tokensApresentados.includes(s)) tokensApresentados.push(s);
      }

      // ===== CENTRAL DIGITAL — FASE 1: RECEBE TUDO (revê a Etapa 40) =====
      // Achou excesso? NÃO barra mais: o envio segue o caminho normal
      // daqui pra baixo — o currículo é recepcionado, o código nasce e
      // os direitos do Desafio nascem NESTA recepção (os tokens são
      // consumidos logo adiante, como num envio limpo). O excesso é
      // gravado no registro do participante (p.excessoDados, logo
      // abaixo) e vira o alerta amigável do SEGUNDO acesso. Nenhum
      // pendente novo nasce neste caminho — a pasta "⏳ Aguardando o
      // candidato" deixa de receber barrados (os pendentes antigos,
      // se existirem, seguem o fluxo legado deles).

      const querAnexar = body.anexarResultado !== false && tokensApresentados.length > 0;
      const resultadosValidos = [];
      for (const t of tokensApresentados) {
        const r = await kvGetJson(`panel:resultado:${t}`, null);
        if (r) resultadosValidos.push({ token: t, resultado: r });
        // Token de resultado é de USO ÚNICO: apresentado, some —
        // anexado ou não, ele não serve para um segundo envio.
        await kvCmd(['DEL', `panel:resultado:${t}`]);
      }
      let resultadoAnexado = null;
      let avisoTentativas = '';
      let usoTentativas = null;
      if (querAnexar && resultadosValidos.length) {
        const porNivel = { facil: 0, medio: 0, desafiador: 0, outro: 0 };
        for (const x of resultadosValidos) porNivel[nivelTentativaDe(x.resultado)]++;
        if (Object.values(porNivel).some((n) => n > 2)) {
          avisoTentativas = 'limite-tentativas';
        } else {
          // Vale a MELHOR pontuação; no empate, a escolhida pela
          // pessoa (resultadoToken) — e, sem escolha, a primeira.
          const maior = Math.max(...resultadosValidos.map((x) => Number(x.resultado.pontuacao) || 0));
          const escolhido = resultadosValidos.find((x) => x.token === String(body.resultadoToken || '') && (Number(x.resultado.pontuacao) || 0) === maior)
            || resultadosValidos.find((x) => (Number(x.resultado.pontuacao) || 0) === maior);
          resultadoAnexado = escolhido.resultado;
          // Uso gravado no registro: é o que o painel mostra pro
          // recrutador ("usou X de 6 — Fácil a, Médio b, Desafiador
          // c"): usar todas é sinal de empenho; usar só a primeira,
          // participou por participar (leitura do Augusto/Fábio).
          usoTentativas = {
            facil: porNivel.facil, medio: porNivel.medio, desafiador: porNivel.desafiador,
            outro: porNivel.outro,
            total: porNivel.facil + porNivel.medio + porNivel.desafiador,
          };
        }
      }

      // Código único: o de sempre deste celular, ou um novo do
      // emissor oficial (que nunca entrega código de excluído).
      let codigo = existente ? String(existente.codigo) : '';
      if (!codigo) {
        codigo = await emitirCodigoUnico();
        if (!codigo) return send(503, { error: 'Não consegui gerar seu código agora. Tente concluir de novo em instantes — seu currículo continua anexado.' });
      }

      const caminhos = [];
      if (destVaga) caminhos.push('vaga');
      if (destBanco) caminhos.push('banco');
      const caminhoPrincipal = destVaga ? 'vaga' : 'banco';
      const dataHora = dataHoraBR();
      const p = existente ? { ...existente } : {
        codigo, nome: '', celular: celSessao, desafio: 'Desafio das Profissões',
        area: '', vaga: '', data_hora: '', pontuacao: '', acertos: '',
        questoes_respondidas: '', total_questoes: '', nivel: '', detalhe: '',
        origem: 'ferramenta', salvou_pontuacao: '',
      };
      p.codigo = codigo;
      p.nome = nome;
      p.celular = celSessao;
      // Selo da validação (inversão da rota): envio COM sessão nasce
      // validado; envio SEM sessão nasce "celular não validado" — o
      // selo some quando a pessoa validar o celular no acompanhar.
      // Quem já validou um dia NUNCA volta a não-validado.
      if (envioValidado) {
        p.celularValidado = true;
        p.celularValidadoEm = now();
      } else if (p.celularValidado !== true) {
        p.celularValidado = false;
      }
      p.data_hora = dataHora;
      if (!p.origem) p.origem = 'ferramenta';
      if (destVaga) p.vaga = vagaTexto;
      else if (destBanco && !String(p.vaga || '').trim()) p.vaga = 'Banco de Oportunidades';
      if (resultadoAnexado) {
        p.desafio = resultadoAnexado.desafio || p.desafio || 'Desafio das Profissões';
        if (!destBanco && resultadoAnexado.area) p.area = resultadoAnexado.area;
        p.pontuacao = resultadoAnexado.pontuacao;
        p.acertos = resultadoAnexado.acertos;
        p.questoes_respondidas = resultadoAnexado.questoes_respondidas;
        p.total_questoes = resultadoAnexado.total_questoes;
        p.nivel = resultadoAnexado.nivel || '';
        p.detalhe = resultadoAnexado.detalhe || '';
        p.salvou_pontuacao = 'sim';
        // Uso das participações DESTE envio (por nível e no total) —
        // o painel mostra no cartão do candidato.
        if (usoTentativas) p.tentativasUso = usoTentativas;
      }
      // A área DECLARADA no envio manda no registro (Augusto, 22 dez
      // 2026, 10:37): Banco → a área de atuação; vaga → a área da
      // vaga. É ela que o recrutador vê no cartão — inclusive quando
      // foi digitada livre, fora da lista.
      if (destBanco) p.area = areaBanco;
      else if (destVaga) p.area = areaVaga;
      // CENTRAL DIGITAL — FASE 1: vínculo do link exclusivo gravado
      // no registro (é ele que a visão por empresa/vaga da Fase 2
      // usa) e o excesso de dados pessoais como registro interno —
      // some sozinho quando um envio novo vem limpo.
      if (vagaLink) {
        p.vagaLinkId = vagaLink.id;
        p.empresaNome = vagaLink.empresaNome || '';
        p.modalidade = String(vagaLink.modalidade || 'A').toUpperCase();
      }
      if (motivosExcesso.length) {
        p.excessoDados = { motivos: motivosExcesso, tipos: tiposExcesso, desde: now(), dispensadoEm: '' };
      } else if (p.excessoDados) {
        delete p.excessoDados;
      }
      // DIVERGÊNCIA NOME × CURRÍCULO (Augusto, 29 dez 2026, 12:03):
      // nome digitado materialmente diferente do lido do currículo
      // → o painel marca em âmbar no cartão. O envio NÃO trava.
      const nomeCvDiv = String((staged.meta.dados && staged.meta.dados.nome) || '').replace(/\s+/g, ' ').trim();
      if (nomeCvDiv && p.nome && !nomesBatem(p.nome, nomeCvDiv)) {
        p.nomeDivergente = true;
        p.nomeCurriculo = nomeCvDiv;
      } else if (p.nomeDivergente) { delete p.nomeDivergente; delete p.nomeCurriculo; }
      // ALERTA DE IDADE — FRONTEIRA (ETAPA 84): nascimento só com
      // o ano de quem faz 18 neste ano civil (sem mês/dia) não
      // prova menoridade nem maioridade: o envio concluiu e o
      // painel marca o cartão em âmbar ("verificar idade"). Um
      // envio novo com data completa limpa o alerta sozinho.
      if (alertaIdadeFronteira) {
        p.alertaIdade = true;
        p.alertaIdadeMotivo = alertaIdadeFronteira.motivo || 'verificar idade — nascimento só com o ano';
      } else if (p.alertaIdade) { delete p.alertaIdade; delete p.alertaIdadeMotivo; }
      // ETAPA 96: o LOCAL lido do currículo estagiado (CEP, bairro,
      // cidade, UF) entra no registro — só campo vazio: reenvio sem
      // local não apaga o que já estava, e o que já estava (o
      // "formulário" dele) nunca é sobrescrito pela leitura nova.
      preencherLocalDoRegistro(p, staged.meta.dados);
      await kvSetJson(`panel:participant:${codigo}`, p);
      await kvCmd(['SADD', 'panel:participants:index', codigo]);
      await kvCmd(['SET', `panel:bycel:${celSessao}`, codigo]);
      await kvCmd(['SET', `panel:code:${codigo}`, JSON.stringify({ issuedAt: now(), origem: 'envio-ferramenta' }), 'NX']);

      // Histórico de participações: só nasce quando um resultado foi
      // anexado de verdade (envio sem teste não é participação no
      // Desafio — é só um currículo enviado).
      if (resultadoAnexado) {
        const hist = await kvGetJson(`panel:participations:${codigo}`, []);
        const entrada = {
          desafio: resultadoAnexado.desafio || 'Desafio das Profissões',
          area: resultadoAnexado.area || '', vaga: destVaga ? vagaTexto : '',
          data_hora: dataHora, pontuacao: resultadoAnexado.pontuacao,
          acertos: resultadoAnexado.acertos,
          questoes_respondidas: resultadoAnexado.questoes_respondidas,
          total_questoes: resultadoAnexado.total_questoes,
          nivel: resultadoAnexado.nivel || '', detalhe: resultadoAnexado.detalhe || '',
          tentativasUso: usoTentativas || null,
        };
        const chaveEntrada = `${entrada.data_hora}|${entrada.desafio}|${entrada.pontuacao}`;
        if (!hist.some((e) => `${e.data_hora}|${e.desafio}|${e.pontuacao}` === chaveEntrada)
          && !mesmaParticipacaoDaSessao(hist, entrada)) {
          hist.push(entrada);
          await kvSetJson(`panel:participations:${codigo}`, hist);
        }
      }

      // O arquivo sai do estágio e vira o currículo oficial do código
      // (mesma coleção, mesma triagem de sempre). Os DOIS destinos
      // ficam gravados: caminhos[] completo + caminho principal para
      // a lógica atual do painel; a origem da vaga vai junto.
      const metaCv = await curriculo.salvarCurriculo(codigo, staged.buffer, {
        nomeArquivo: staged.meta.nomeArquivo, tipo: staged.meta.tipo,
        tamanhoBytes: staged.meta.tamanhoBytes, paginas: staged.meta.paginas,
        enviadoEm: now(), enviadoPor: 'participante',
        caminho: caminhoPrincipal, caminhos,
        vagaTexto, areaInteresse: destBanco ? areaBanco : areaVaga, areaVaga, origemVaga,
        vagaLinkId: vagaLink ? vagaLink.id : '', empresaNome: vagaLink ? (vagaLink.empresaNome || '') : '',
        triagem: staged.meta.triagem, dados: staged.meta.dados || {},
      });
      await apagarEstagiado(stagedToken);
      // Envio já validado nesta visita: a conferência do número dentro
      // do currículo roda agora e a nota interna fica no painel. No
      // envio sem validação, a conferência espera a volta (acompanhar).
      if (envioValidado) await registrarConferencia(codigo, metaCv, celSessao);
      // Token de uso único do botão de notificações da tela final:
      // quem acabou de enviar (sem sessão, no fluxo novo) pode ligar/
      // desligar os avisos DESTE código por até 2h com ele — e só isso.
      const notifToken = crypto.randomBytes(32).toString('hex');
      await kvSetJson(`panel:notiftoken:${notifToken}`, { codigo, expira: Date.now() + 2 * 3600 * 1000 }, 2 * 3600);
      // ETAPA 40: envio limpo de quem tinha um pendente aberto (a
      // pessoa corrigiu e enviou de novo pelo caminho do envio): o
      // pendente fecha como CORRIGIDO e sai da pasta. E o dia conta
      // o recebimento (contador do relatório das 22:35).
      if (await lerPendente(codigo)) {
        await apagarPendenteCompleto(codigo);
        await contarPendenteStats('corrigidos');
      }
      await contarPendenteStats('recebidos');
      return send(200, {
        ok: true, codigo, primeiroNome: firstName(nome),
        nomeCompleto: nome, vagaTexto: destVaga ? vagaTexto : '',
        // ETAPA 98: sem empresaNome na resposta — a tela de recebido
        // mostra só a vaga; a empresa segue gravada no registro
        // interno (p.empresaNome), visível só no painel.
        whats: montarWhatsFinal({ link: vagaLink, codigo, nome, destVaga: Boolean(destVaga), vagaTexto, destBanco: Boolean(destBanco), areaBanco }),
        curriculo: curriculo.resumoPublico(metaCv),
        resultadoAnexado: Boolean(resultadoAnexado),
        avisoTentativas,
        tentativasUso: resultadoAnexado ? usoTentativas : null,
        celularValidado: envioValidado,
        notifToken,
        destinos: { vaga: Boolean(destVaga), banco: Boolean(destBanco) },
        // ETAPA 94: tipos do excesso pra tela de recebido repetir o
        // alerta vermelho (a ciência é do momento do recebimento).
        excessoTipos: tiposExcesso,
      });
    }

    // SAIR / FECHAR ACESSO (22 dez 2026, 08:45): encerra a sessão NA
    // HORA, sem precisar resolver o participante — o próximo acesso
    // pede um Código de Validação de Acesso novo.
    if (action === 'encerrarSessao') {
      await kvCmd(['DEL', `part:session:${sessToken}`]);
      return send(200, { ok: true, encerrada: true });
    }

    // --- consulta/exclusão: código + celular da SESSÃO no mesmo registro
    // Código com qualquer caractere que não seja número é recusado com 400
    // (erro de formato, público e inofensivo) — distinto do erro neutro,
    // que continua igual para código numérico inexistente ou de outro
    // celular, sem revelar qual dos dois falhou.
    const codigoBruto = String(body.codigo || '').trim();
    const codigo = codigoNumerico(codigoBruto);
    if (codigoBruto && !codigo) return send(400, { error: ERRO_CODIGO });
    const p = codigo ? await getParticipant(codigo) : null;
    let pendAtual = null;
    // VOLTA TOLERANTE do "9 a mais" (25 dez 2026): a sessão prova a
    // posse do número DIGITADO; se o cadastro guarda a outra forma
    // de escrever o mesmo número, o par casa igual — a tolerância é
    // só na forma, a posse continua provada pelo SMS.
    if (!p || !celularBateTolerante(p.celular, celSessao)) {
      // ETAPA 40: o participante PENDENTE puro (currículo barrado,
      // ainda não recepcionado) NÃO está no índice de participantes —
      // mas a Área dele funciona com a sessão validada: ele vê a
      // pastinha vermelha, corrige o currículo e pode desistir. Só as
      // ações da Área do pendente passam por aqui; todo o resto segue
      // o 404 neutro de sempre. Pendente vencido expira antes.
      await varrerPendentesExpirados();
      pendAtual = codigo ? await lerPendente(codigo) : null;
      if (!pendAtual || !celularBateTolerante(pendAtual.celular, celSessao)
        || !['consultar', 'enviarCurriculo', 'desistirPendente'].includes(action)) {
        return send(404, { error: ERRO_NEUTRO });
      }
    }

    // ---- ÁREA DO PARTICIPANTE PENDENTE (Etapa 40) ----
    if (pendAtual) {
      if (action === 'consultar') {
        return send(200, {
          ok: true,
          primeiroNome: firstName(pendAtual.nome),
          codigo,
          status: { chave: 'pendente', rotulo: 'Currículo pendente de correção' },
          visualizacoes: [],
          mensagem: { recebida: false, quantidade: 0 },
          participacoes: [],
          avisosCelular: false,
          curriculo: null,
          alertaCelular: null,
          pendente: recortePendentePublico(pendAtual),
        });
      }
      if (action === 'desistirPendente') {
        await excluirDefinitivo({ codigo, celular: pendAtual.celular, nome: pendAtual.nome });
        await contarPendenteStats('desistencias');
        await kvCmd(['DEL', `part:session:${sessToken}`]);
        return send(200, { ok: true, desistiu: true });
      }
      // enviarCurriculo do pendente = a CORREÇÃO: o arquivo novo é
      // varrido de novo. Limpo → recepciona (recepcionarCorrecao-
      // Pendente). Ainda com excesso → continua pendente, com os
      // motivos atualizados, o arquivo novo guardado e o prazo
      // RENOVADO (48h a partir de agora).
      const caminhoPend = String(body.caminho || 'vaga');
      if (!['vaga', 'banco'].includes(caminhoPend)) {
        return send(400, { error: 'Escolha o caminho: uma vaga ou o Banco de Oportunidades.' });
      }
      const nomeArquivoPend = String(body.nomeArquivo || 'curriculo').slice(0, 120);
      const b64Pend = String(body.arquivoBase64 || '').replace(/^data:[^,]*,/, '').replace(/\s/g, '');
      if (!b64Pend) return send(400, { error: 'Nenhum arquivo chegou. Tente anexar de novo.' });
      let bufPend;
      try { bufPend = Buffer.from(b64Pend, 'base64'); } catch { bufPend = Buffer.alloc(0); }
      if (!bufPend.length) return send(400, { error: 'O arquivo chegou vazio. Tente de novo.' });
      if (bufPend.length > curriculo.MAX_BYTES) {
        return send(400, { error: 'Arquivo maior que 5 MB. Envie um currículo menor — ou mande este pelo WhatsApp (11) 2450-7806, com seu nome e código.' });
      }
      const rPend = curriculo.triarCurriculoCompleto(bufPend, { nomeArquivo: nomeArquivoPend, nomeEsperado: pendAtual.nome || '' });
      if (!rPend.ok) {
        if (rPend.erro === 'paginas') {
          return send(400, { error: `Este arquivo tem ${rPend.paginas} páginas — o limite aqui é ${curriculo.MAX_PAGINAS} páginas. Envie um currículo mais enxuto, ou mande este pelo WhatsApp (11) 2450-7806, com seu nome e código.` });
        }
        return send(400, { error: 'Formato não aceito aqui. Envie PDF, Word (DOC ou DOCX) ou uma foto do currículo (JPG ou PNG) — ou mande pelo WhatsApp (11) 2450-7806, com seu nome e código.' });
      }
      const motivosPend = curriculo.motivosExcessoPessoais(rPend.triagem);
      if (motivosPend.length) {
        const expiraNova = Date.now() + PENDENTE_PRAZO_H * 3600 * 1000;
        pendAtual.motivos = motivosPend;
        pendAtual.nomeArquivo = nomeArquivoPend;
        pendAtual.atualizadoEm = now();
        pendAtual.expiraEm = new Date(expiraNova).toISOString();
        pendAtual.tentativasCorrecao = (pendAtual.tentativasCorrecao || 0) + 1;
        await curriculo.salvarCurriculoPendente(codigo, bufPend, {
          nomeArquivo: nomeArquivoPend, tipo: rPend.tipo,
          tamanhoBytes: rPend.tamanhoBytes, paginas: rPend.paginas,
          enviadoEm: now(), enviadoPor: 'participante',
          triagem: rPend.triagem, dados: rPend.dados || {},
        });
        await gravarPendente(pendAtual);
        if (pendAtual.tokenDecisao) {
          await kvSetJson(chavePendenteToken(pendAtual.tokenDecisao), { codigo, celular: celSessao, expira: expiraNova }, Math.ceil(PENDENTE_PRAZO_H * 3600) + 3600);
        }
        return send(200, { ok: true, aindaPendente: true, pendente: recortePendentePublico(pendAtual) });
      }
      const metaRecep = await recepcionarCorrecaoPendente(pendAtual, bufPend, rPend, { nomeArquivo: nomeArquivoPend }, celSessao);
      const { alerta: alertaCelularRecep } = await registrarConferencia(codigo, metaRecep, celSessao);
      return send(200, {
        ok: true, corrigidoRecepcionado: true,
        curriculo: curriculo.resumoPublico(metaRecep), alertaCelular: alertaCelularRecep,
      });
    }
    // A VALIDAÇÃO ACONTECE AQUI (inversão da rota): quem chegou a este
    // ponto provou a posse do celular por SMS nesta visita. Se o
    // cadastro nasceu "celular não validado" (primeiro envio sem
    // código), o selo cai agora — o celular fica oficialmente validado.
    if (p.celularValidado !== true) {
      p.celularValidado = true;
      p.celularValidadoEm = now();
      await kvSetJson(`panel:participant:${codigo}`, p);
    }

    switch (action) {
      case 'consultar': {
        const participations = await kvGetJson(`panel:participations:${codigo}`, []);
        let historico = participations.map((e) => ({
          desafio: e.desafio || '', area: e.area || '', vaga: e.vaga || '',
          data_hora: e.data_hora || '', pontuacao: e.pontuacao || '',
          acertos: e.acertos || '', questoes_respondidas: e.questoes_respondidas || '',
          total_questoes: e.total_questoes || '', nivel: e.nivel || '',
        }));
        if (!historico.length) {
          historico = [{
            desafio: p.desafio || '', area: p.area || '', vaga: p.vaga || '',
            data_hora: p.data_hora || '', pontuacao: p.pontuacao || '',
            acertos: p.acertos || '', questoes_respondidas: p.questoes_respondidas || '',
            total_questoes: p.total_questoes || '', nivel: p.nivel || '',
          }];
        }
        const cross = await kvGetJson(`panel:cross:${codigo}`, { consultations: [], reservation: null, hiring: null, invites: [] });
        // ETAPA 98 — QUEM VIU SEM NOME DA EMPRESA (Augusto, 30 dez
        // 2026, prévia aprovada): a visualização sai daqui SEM o
        // nomeFantasia (a empresa de quem abriu o cartão é dado
        // interno do painel e NÃO aparece pro candidato em nenhuma
        // tela). Sai só o PRIMEIRO NOME de quem viu (firstName de
        // novo na saída, defesa para registros legados), o instante
        // e a marca de quem fez o perfil ENTRAR EM ANÁLISE: pela
        // definição do sistema (situacaoParticipante, no painel), é
        // a PRIMEIRA consulta que vira a situação de "novo" para
        // "em análise" — o cartão dela carrega o selo ANP.
        const consultas98 = Array.isArray(cross.consultations) ? cross.consultations : [];
        const primeiraConsultaTs = consultas98.length
          ? consultas98.map((c) => String(c.ts || '')).sort()[0]
          : '';
        const visualizacoes = consultas98
          .map((c) => ({
            nome: firstName(c.nome || ''),
            quando: c.ts || '',
            entrouEmAnalise: Boolean(primeiraConsultaTs) && String(c.ts || '') === primeiraConsultaTs,
          }))
          .sort((a, b) => String(b.quando).localeCompare(String(a.quando)));
        // ETAPA 64 (Fase 2C): os RECADOS DA EQUIPE escritos no painel
        // (panel:recados:<codigo>) — a Área só chega aqui DEPOIS da
        // validação do celular nesta visita, então só candidato
        // validado lê. Transparência no padrão da Etapa 98: texto +
        // 1º nome de quem escreveu + data/hora, SEM empresa, mais
        // recente primeiro. O candidato NÃO responde por aqui (o
        // bloco da página avisa que a conversa segue no WhatsApp
        // oficial).
        const recadosLista = await kvGetJson(`panel:recados:${codigo}`, []);
        const recados = (Array.isArray(recadosLista) ? recadosLista : [])
          .map((r) => ({
            texto: r.texto || '',
            nome: firstName(r.registradoPor ? (r.registradoPor.nome || '') : ''),
            quando: r.ts || '',
          }))
          .sort((a, b) => String(b.quando).localeCompare(String(a.quando)));
        const convites = cross.invites || [];
        const status = await statusDoParticipante(codigo);
        const pref = await kvGetJson(`panel:pref:${codigo}`, null);
        let metaCv = await curriculo.lerMetaCurriculo(codigo);
        // Meta antiga sem nenhum número extraído (extrator antigo não
        // lia o formato internacional "+55..."): relê e regrava antes
        // de conferir, pra conferência não cair em "incerto" à toa.
        metaCv = await metaComExtracaoAtualizada(codigo, metaCv);
        // CONFERÊNCIA NA VOLTA (inversão da rota): só agora, com o
        // celular validado por SMS, o número de dentro do currículo é
        // comparado ao validado. A pessoa ENTRA normalmente de todo
        // jeito — divergência CERTA vira o alerta calmo da tela
        // (alertaCelular); leitura incerta fica em silêncio para o
        // candidato e só a nota interna é gravada no painel.
        const { alerta: alertaCelular } = await registrarConferencia(codigo, metaCv, celSessao);
        return send(200, {
          ok: true,
          primeiroNome: firstName(p.nome),
          codigo,
          status,
          // ETAPA 98: a linha obrigatória do cartão "quem viu" — a
          // vaga do envio (quando o destino foi uma vaga) ou a área
          // de interesse que o próprio candidato escolheu (Banco).
          // No Banco puro o registro guarda vaga='Banco de
          // Oportunidades' — isso NÃO é nome de vaga: a linha certa
          // do cartão é a da área.
          vagaTexto: vagaTextoDoCartao98(metaCv, p),
          areaInteresse: (metaCv && metaCv.areaInteresse) || p.area || '',
          visualizacoes,
          recados,
          mensagem: { recebida: convites.length > 0, quantidade: convites.length },
          participacoes: historico,
          avisosCelular: Boolean(pref && pref.avisos_celular),
          curriculo: curriculo.resumoPublico(metaCv),
          alertaCelular,
          // ETAPA 40 (legado): pendente aberto deste participante —
          // a Área mostra a pastinha vermelha.
          pendente: recortePendentePublico(await lerPendente(codigo)),
          // CENTRAL DIGITAL — FASE 1: o alerta amigável do excesso
          // (recebe tudo, alerta depois) — cartão âmbar calmo, sem
          // travar nada; some ao trocar por um currículo limpo ou
          // ao dispensar.
          alertaExcesso: alertaExcessoDe(p),
        });
      }
      case 'salvarAvisos': {
        // Só guarda a preferência (e a inscrição de Web Push, quando o
        // aparelho suporta e a pessoa ativou). O ENVIO de avisos segue
        // a regra de sempre — só em momentos grandes, pelos canais
        // existentes: esta função não envia SMS, WhatsApp nem e-mail.
        const pref = await gravarPrefAvisos(codigo, body);
        return send(200, { ok: true, avisosCelular: pref.avisos_celular, envioAtivo: false });
      }
      case 'meuCurriculo': {
        const meta = await curriculo.lerMetaCurriculo(codigo);
        return send(200, { ok: true, curriculo: curriculo.resumoPublico(meta) });
      }
      case 'enviarCurriculo': {
        // Envio do currículo DENTRO da ferramenta (spec CURRICULO-UPLOAD-
        // TRIAGEM.md): só entra amarrado a esta sessão confirmada + código
        // de participação (a resolução acima já amarrou os dois). Nada é
        // recusado por conteúdo: a triagem só sinaliza. Os bloqueios são
        // as travas da spec — formato fora da lista, mais de 4 páginas ou
        // mais de 5 MB — explicados na resposta.
        const caminho = String(body.caminho || 'vaga');
        if (!['vaga', 'banco'].includes(caminho)) {
          return send(400, { error: 'Escolha o caminho: uma vaga ou o Banco de Oportunidades.' });
        }
        const vagaTexto = String(body.vagaTexto || '').trim().slice(0, 120);
        const areaInteresse = String(body.areaInteresse || '').trim().slice(0, 80);
        if (caminho === 'banco' && !areaInteresse) {
          // Regra do Augusto (21 dez 2026): sem a área, o envio pro Banco
          // de Oportunidades NÃO completa.
          return send(400, { error: 'Para o Banco de Oportunidades, escreva a sua área de interesse — sem ela o envio não completa.' });
        }
        const nomeArquivo = String(body.nomeArquivo || 'curriculo').slice(0, 120);
        const b64 = String(body.arquivoBase64 || '').replace(/^data:[^,]*,/, '').replace(/\s/g, '');
        if (!b64) return send(400, { error: 'Nenhum arquivo chegou. Tente anexar de novo.' });
        let buf;
        try { buf = Buffer.from(b64, 'base64'); } catch { buf = Buffer.alloc(0); }
        if (!buf.length) return send(400, { error: 'O arquivo chegou vazio. Tente de novo.' });
        if (buf.length > curriculo.MAX_BYTES) {
          return send(400, { error: 'Arquivo maior que 5 MB. Envie um currículo menor — ou mande este pelo WhatsApp (11) 2450-7806, com seu nome e código.' });
        }
        // Triagem COMPLETA: além do semáforo, extrai os dados do texto
        // (nome/celular/e-mail/CEP/cidade/UF) e guarda na meta — é o CEP
        // daqui que a busca por raio do painel usa (item 16 de panel.js).
        const r = curriculo.triarCurriculoCompleto(buf, { nomeArquivo, nomeEsperado: p.nome || '' });
        if (!r.ok) {
          if (r.erro === 'paginas') {
            return send(400, { error: `Este arquivo tem ${r.paginas} páginas — o limite aqui é ${curriculo.MAX_PAGINAS} páginas. Envie um currículo mais enxuto, ou mande este pelo WhatsApp (11) 2450-7806, com seu nome e código.` });
          }
          return send(400, { error: 'Formato não aceito aqui. Envie PDF, Word (DOC ou DOCX) ou uma foto do currículo (JPG ou PNG) — ou mande pelo WhatsApp (11) 2450-7806, com seu nome e código.' });
        }
        // ETAPA 40: quem tem um PENDENTE aberto e reenvia pela Área
        // está CORRIGINDO o pendente — o arquivo novo é varrido de
        // novo: ainda com excesso, ele vira o novo arquivo pendente
        // (o currículo recepcionado atual NÃO é trocado), os motivos
        // se atualizam e o prazo RENOVA; limpo, o envio segue o
        // caminho normal aqui embaixo e o pendente fecha corrigido.
        const pendExistente = await lerPendente(codigo);
        if (pendExistente) {
          const motivosReenvio = curriculo.motivosExcessoPessoais(r.triagem);
          if (motivosReenvio.length) {
            const expiraNova = Date.now() + PENDENTE_PRAZO_H * 3600 * 1000;
            pendExistente.motivos = motivosReenvio;
            pendExistente.nomeArquivo = nomeArquivo;
            pendExistente.atualizadoEm = now();
            pendExistente.expiraEm = new Date(expiraNova).toISOString();
            pendExistente.tentativasCorrecao = (pendExistente.tentativasCorrecao || 0) + 1;
            await curriculo.salvarCurriculoPendente(codigo, buf, {
              nomeArquivo, tipo: r.tipo, tamanhoBytes: r.tamanhoBytes, paginas: r.paginas,
              enviadoEm: now(), enviadoPor: 'participante',
              triagem: r.triagem, dados: r.dados || {},
            });
            await gravarPendente(pendExistente);
            if (pendExistente.tokenDecisao) {
              await kvSetJson(chavePendenteToken(pendExistente.tokenDecisao), { codigo, celular: celSessao, expira: expiraNova }, Math.ceil(PENDENTE_PRAZO_H * 3600) + 3600);
            }
            const metaAtual = await curriculo.lerMetaCurriculo(codigo);
            return send(200, {
              ok: true, aindaPendente: true, pendente: recortePendentePublico(pendExistente),
              curriculo: curriculo.resumoPublico(metaAtual),
            });
          }
        }
        const meta = await curriculo.salvarCurriculo(codigo, buf, {
          nomeArquivo, tipo: r.tipo, tamanhoBytes: r.tamanhoBytes, paginas: r.paginas,
          enviadoEm: now(), enviadoPor: 'participante',
          caminho, vagaTexto, areaInteresse, triagem: r.triagem,
          dados: r.dados || {},
        });
        // CENTRAL DIGITAL — FASE 1: a troca recalcula o excesso no
        // arquivo novo — limpo, o alerta apaga; com excesso, o
        // alerta se atualiza (e se rearma, mesmo se um alerta
        // anterior tinha sido dispensado).
        const motivosNovos = curriculo.motivosExcessoPessoais(r.triagem);
        if (motivosNovos.length) p.excessoDados = { motivos: motivosNovos, tipos: curriculo.tiposExcessoCandidato(r.triagem), desde: now(), dispensadoEm: '' };
        else if (p.excessoDados) delete p.excessoDados;
        // ETAPA 96: troca de currículo pela Área também completa o
        // local do registro (só campo vazio — o gravado manda).
        preencherLocalDoRegistro(p, r.dados);
        await kvSetJson(`panel:participant:${codigo}`, p);
        // Reenvio — inclusive o CORRIGIDO, pelo aviso da conferência:
        // o arquivo novo SUBSTITUI o guardado e a conferência roda de
        // novo sobre ele; corrigiu, o aviso some (a resposta já traz o
        // alerta recalculado e a nota interna é regravada).
        const { alerta: alertaCelular } = await registrarConferencia(codigo, meta, celSessao);
        // ETAPA 40: correção limpa de quem tinha pendente — o
        // pendente fecha como CORRIGIDO e sai da pasta do painel.
        if (pendExistente) {
          await apagarPendenteCompleto(codigo);
          await contarPendenteStats('corrigidos');
        }
        return send(200, { ok: true, curriculo: curriculo.resumoPublico(meta), alertaCelular, alertaExcesso: alertaExcessoDe(p), pendente: recortePendentePublico(await lerPendente(codigo)) });
      }
      case 'desistirPendente': {
        // ETAPA 40: participante JÁ recepcionado que desiste do
        // PENDENTE aberto (um envio novo foi barrado) — apaga só o
        // pendente; o cadastro e o currículo recepcionado ficam.
        const pendDes = await lerPendente(codigo);
        if (!pendDes) return send(404, { error: 'Nenhum currículo pendente neste código.' });
        await apagarPendenteCompleto(codigo);
        await contarPendenteStats('desistencias');
        return send(200, { ok: true, desistiu: true, soPendente: true });
      }
      case 'dispensarAlertaExcesso': {
        // CENTRAL DIGITAL — FASE 1: "Deixar como está" — dispensa o
        // alerta DESTE currículo. Um arquivo novo com excesso rearma
        // o alerta (a troca recalcula e zera a dispensa).
        if (p.excessoDados) {
          p.excessoDados = { ...p.excessoDados, dispensadoEm: now() };
          await kvSetJson(`panel:participant:${codigo}`, p);
        }
        return send(200, { ok: true, alertaExcesso: null });
      }
      case 'excluirMeusDados': {
        if (body.confirmar !== true) {
          return send(400, { error: 'Para excluir, é preciso confirmar a exclusão.' });
        }
        // ACESSO FÁCIL (28 dez 2026) — RECONFIRMAÇÃO obrigatória:
        // com a sessão valendo 24 horas, excluir exige prova de posse
        // FRESCA (sessão criada ou reconfirmada há menos de
        // RECONFIRM_TTL_MS). Sessão antiga volta com
        // precisaReconfirmar e a página pede um código novo — a
        // exclusão em si (excluirDefinitivo) não muda em nada.
        const posseFresca = Boolean(sessao) && (
          Date.parse(sessao.reconfirmadoEm || '') > Date.now() - RECONFIRM_TTL_MS
          || Date.parse(sessao.criadoEm || '') > Date.now() - RECONFIRM_TTL_MS
        );
        if (!posseFresca) {
          return send(401, { error: 'Para excluir, confirme que o celular é seu: peça um código novo e digite aqui — é rapidinho e protege os seus dados.', precisaReconfirmar: true });
        }
        const resumo = await excluirDefinitivo(p, body.stagedToken);
        // A sessão morre junto com os dados.
        await kvCmd(['DEL', `part:session:${sessToken}`]);
        return send(200, { ok: true, excluido: true, resumo });
      }
      default:
        return send(400, { error: `Ação desconhecida: ${action}` });
    }
  } catch (err) {
    return send(500, { error: String(err && err.message ? err.message : err).slice(0, 300) });
  }
};

module.exports.ERRO_NEUTRO = ERRO_NEUTRO;
module.exports.ERRO_SEM_PARTICIPACAO = ERRO_SEM_PARTICIPACAO;
module.exports.ERRO_SESSAO = ERRO_SESSAO;
module.exports.ERRO_CODIGO = ERRO_CODIGO;
module.exports.codigoNumerico = codigoNumerico;
module.exports.soDigitos = soDigitos;
module.exports.dddExiste = dddExiste;
module.exports.DDDS_VALIDOS = DDDS_VALIDOS;
module.exports.ERRO_FORMATO_CELULAR = ERRO_FORMATO_CELULAR;
module.exports.erroDddInexistente = erroDddInexistente;
module.exports.celularBateTolerante = celularBateTolerante;
module.exports.correcaoNoveAMais = correcaoNoveAMais;
module.exports.STAGE_TTL_S = STAGE_TTL_S;
module.exports.RESULT_TTL_S = RESULT_TTL_S;
// PRAZOS (30 dez 2026): constantes da sessão de 24 horas, do código
// de confirmação de 10 minutos e da reconfirmação, expostas para a
// bateria de testes.
module.exports.SESSAO_TTL_S = SESSAO_TTL_S;
module.exports.CONFIRM_TTL_S = CONFIRM_TTL_S;
module.exports.CONFIRM_RL_S = CONFIRM_RL_S;
module.exports.CONFIRM_MAX_ENVIOS_JANELA = CONFIRM_MAX_ENVIOS_JANELA;
module.exports.CONFIRM_JANELA_ENVIOS_S = CONFIRM_JANELA_ENVIOS_S;
module.exports.RECONFIRM_TTL_MS = RECONFIRM_TTL_MS;
module.exports.ORIGENS_VAGA = ORIGENS_VAGA;
module.exports.resumoEstagiado = resumoEstagiado;
module.exports.sugestoesDoCurriculo = sugestoesDoCurriculo;
// ETAPA 40 (só para a bateria de testes): acesso às peças do pendente.
module.exports.PENDENTE_PRAZO_H = PENDENTE_PRAZO_H;
module.exports.lerPendente = lerPendente;
module.exports.gravarPendente = gravarPendente;
module.exports.apagarPendenteCompleto = apagarPendenteCompleto;
module.exports.montarWhatsFinal = montarWhatsFinal;
module.exports.lerVagaLink = lerVagaLink;
module.exports.varrerPendentesExpirados = varrerPendentesExpirados;

