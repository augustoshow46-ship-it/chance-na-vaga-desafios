// MOTOR DE SCORE DO CANDIDATO (0–100) — Missão 2 do Augusto,
// aprovada em 27 dez 2026. Determinístico e explicável: regras +
// dicionário de famílias de cargos + aritmética auditável. SEM IA
// generativa e SEM nenhum dado pessoal além de experiência/formação
// lidas do texto do currículo contra a área de referência.
// O score é INTERNO do painel (api/panel.js): NUNCA aparece na Área
// do Participante nem em qualquer resposta ao candidato.
// Desenho e calibração: hidden_files/score-prototipo-27dez/RELATORIO.md
// (protótipo rodado nos dados reais em 27 dez 2026).
//
// Entrada: texto completo do currículo + área declarada (+ vaga).
// Saída: { score (0-100 ou null), blocos {A,B,C,D,E}, explicacao,
//          alvo, metricas }. score = null => "sem leitura" (bolinha
// cinza no painel): sem texto extraível, foto ou texto ilegível.
// Regra do Augusto: olhar os últimos ~3 anos; experiência direta
// conta mais; experiência RELACIONADA (vendas, call center,
// atendimento ao público, negociação) conta positivamente.
'use strict';

const VERSAO_MOTOR = 'score-v1';

// Mês absoluto (ano*12 + mês-1) de "agora" em São Paulo. O painel
// pode fixar outro via opts.mesAtualIdx (testes); sem ele, vale o
// relógio real — a janela "últimos 3 anos" anda com o calendário.
function mesAtualPadrao() {
  const partes = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' }).formatToParts(new Date());
  const p = {};
  for (const parte of partes) p[parte.type] = parte.value;
  return Number(p.year) * 12 + (Number(p.month) - 1);
}

function norm(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}
const semEspacos = (s) => String(s || '').replace(/\s+/g, '');

// ------------------------------------------------------------ famílias
const FAMILIAS = {
  cobranca: { rotulo: 'cobrança/negociação', kw: ['cobranca', 'agente de cobranca', 'analista de cobranca', 'assistente de cobranca', 'operador de cobranca', 'negociacao de divida', 'negociacao de dividas', 'recuperacao de credito', 'cobrador', 'negociador de dividas', 'agente de negociacoes', 'atendente de negociacoes'] },
  vendas: { rotulo: 'vendas', kw: ['vendedor', 'vendedora', 'vendas', 'representante comercial', 'consultor de vendas', 'consultora de vendas', 'consutor de vendas', 'consorcio', 'promotor de vendas', 'promotora de vendas', 'televendas', 'gerente de vendas', 'supervisor de vendas', 'executivo de vendas', 'assistente comercial', 'auxiliar comercial'] },
  atendimento: { rotulo: 'atendimento/call center', kw: ['call center', 'telemarketing', 'teleatendimento', 'operador de telemarketing', 'atendente de telemarketing', 'atendimento ao cliente', 'atendimento ao publico', 'atendimento telefonico', 'central de atendimento', 'operador de atendimento', 'assistente de atendimento', 'representante de atendimento', 'atendente', 'atendimento'] },
  recepcao: { rotulo: 'recepção', kw: ['recepcionista', 'recepcao', 'hostess', 'concierge'] },
  administrativo: { rotulo: 'administrativo', kw: ['assistente administrativo', 'auxiliar administrativo', 'assistente administrativa', 'auxiliar administrativa', 'administrativo', 'administrativa', 'auxiliar de escritorio', 'assistente de escritorio', 'secretaria', 'secretario', 'back office', 'backoffice', 'digitador', 'digitadora'] },
  financeiro: { rotulo: 'financeiro/caixa', kw: ['operador de caixa', 'operadora de caixa', 'contas a pagar', 'contas a receber', 'assistente financeiro', 'auxiliar financeiro', 'assistente financeira', 'auxiliar financeira', 'tesouraria', 'faturamento', 'analista financeiro', 'mesa de credito', 'caixa'] },
  rh: { rotulo: 'RH/departamento pessoal', kw: ['recursos humanos', 'departamento pessoal', 'assistente de rh', 'analista de rh', 'auxiliar de rh', 'recrutamento e selecao', 'auxiliar de departamento pessoal', 'assistente de departamento pessoal'] },
  logistica: { rotulo: 'logística/estoque', kw: ['estoquista', 'almoxarife', 'almoxarifado', 'logistica', 'separador', 'separadora', 'conferente', 'expedicao', 'auxiliar de logistica', 'assistente de logistica', 'operador logistico'] },
  motorista: { rotulo: 'motorista/entregas', kw: ['motorista', 'entregador', 'entregadora', 'motoboy', 'motogirl', 'ajudante de motorista', 'motorista entregador'] },
  loja: { rotulo: 'loja/varejo', kw: ['atendente de loja', 'balconista', 'repositor', 'repositora', 'operador de loja', 'operadora de loja', 'assistente de loja', 'auxiliar de loja', 'fiscal de loja'] },
  limpeza: { rotulo: 'limpeza/serviços gerais', kw: ['auxiliar de limpeza', 'limpeza', 'zelador', 'zeladora', 'copeira', 'copeiro', 'servicos gerais', 'faxineira', 'faxineiro', 'camareira', 'camareiro', 'auxiliar de servicos gerais'] },
  cozinha: { rotulo: 'cozinha/alimentação', kw: ['cozinheiro', 'cozinheira', 'auxiliar de cozinha', 'ajudante de cozinha', 'confeiteiro', 'confeiteira', 'padeiro', 'acougueiro', 'garcom', 'garconete', 'chapeiro', 'pizzaiolo', 'merendeira'] },
  saude: { rotulo: 'saúde/cuidado', kw: ['enfermagem', 'tecnico de enfermagem', 'tecnica de enfermagem', 'auxiliar de enfermagem', 'cuidador', 'cuidadora', 'agente comunitario de saude', 'atendente de farmacia', 'balconista de farmacia', 'auxiliar de farmacia', 'auxiliar de saude bucal', 'recepcionista de clinica', 'recepcionista hospitalar'] },
  producao: { rotulo: 'produção/indústria', kw: ['auxiliar de producao', 'operador de producao', 'operadora de producao', 'ajudante geral', 'operador de maquina', 'operadora de maquina', 'ajudante de producao', 'alimentador de linha de producao'] },
  seguranca: { rotulo: 'segurança/portaria', kw: ['vigilante', 'porteiro', 'porteira', 'controlador de acesso', 'agente de portaria', 'seguranca patrimonial', 'vigia'] },
  ti: { rotulo: 'TI/suporte', kw: ['suporte tecnico', 'tecnico de informatica', 'tecnica de informatica', 'desenvolvedor', 'desenvolvedora', 'programador', 'programadora', 'analista de sistemas', 'help desk', 'analista de suporte', 'tecnico de suporte'] },
  beleza: { rotulo: 'beleza/estética', kw: ['cabeleireira', 'cabeleireiro', 'manicure', 'esteticista', 'barbeiro', 'depiladora', 'maquiadora'] },
  manutencao: { rotulo: 'manutenção/obras', kw: ['eletricista', 'encanador', 'pedreiro', 'ajudante de obras', 'servente de obras', 'pintor', 'soldador', 'mecanico', 'tecnico de manutencao', 'auxiliar de manutencao', 'marceneiro'] },
  educacao: { rotulo: 'educação', kw: ['professor', 'professora', 'instrutor', 'instrutora', 'monitor escolar', 'monitora', 'auxiliar de classe', 'educador', 'educadora', 'coordenador pedagogico'] },
};

// ------------------------------------------------- relacionadas (pesos)
const RELACIONADAS = {
  cobranca: { vendas: 0.75, atendimento: 0.75, financeiro: 0.40, loja: 0.40, recepcao: 0.35, administrativo: 0.25 },
  vendas: { atendimento: 0.60, cobranca: 0.60, loja: 0.60, recepcao: 0.40, administrativo: 0.20 },
  atendimento: { recepcao: 0.60, vendas: 0.50, cobranca: 0.50, loja: 0.40, administrativo: 0.30 },
  recepcao: { atendimento: 0.70, administrativo: 0.40, vendas: 0.40, saude: 0.30, loja: 0.30 },
  administrativo: { financeiro: 0.50, rh: 0.50, recepcao: 0.40, atendimento: 0.30, logistica: 0.30 },
  financeiro: { administrativo: 0.50, cobranca: 0.40, atendimento: 0.30, loja: 0.30 },
  rh: { administrativo: 0.60, atendimento: 0.30, recepcao: 0.30 },
  logistica: { producao: 0.40, motorista: 0.30, administrativo: 0.30 },
  motorista: { logistica: 0.40, producao: 0.20, atendimento: 0.20 },
  loja: { vendas: 0.60, atendimento: 0.50, recepcao: 0.30, financeiro: 0.30 },
  limpeza: { cozinha: 0.30, producao: 0.20 },
  cozinha: { limpeza: 0.30, atendimento: 0.30, loja: 0.30 },
  saude: { recepcao: 0.30, atendimento: 0.30 },
  producao: { logistica: 0.40, manutencao: 0.30, limpeza: 0.20 },
  seguranca: { recepcao: 0.40, atendimento: 0.30, limpeza: 0.20 },
  ti: { atendimento: 0.30, administrativo: 0.20 },
  beleza: { atendimento: 0.40, vendas: 0.40, recepcao: 0.30 },
  manutencao: { producao: 0.30, logistica: 0.20 },
  educacao: { atendimento: 0.30, administrativo: 0.20 },
};

// ------------------------------------------- resolução da área-alvo
function resolverAlvo(area, vaga) {
  const a = norm(area);
  const v = norm(vaga);
  const t = `${a} ${v}`;
  const tem = (...palavras) => palavras.some((p) => t.includes(p));
  if (tem('recepcionista', 'recepcao', 'concierge')) return { familia: 'recepcao', fonte: 'área declarada' };
  if (tem('agente de negociacoes', 'negociacoes', 'negociacao', 'cobranca', 'cobrador', 'agente de cobranca'))
    return { familia: 'cobranca', tambemDiretas: { vendas: 0.9 }, fonte: 'área declarada' };
  if (tem('agente comercial', 'comercial', 'vendas', 'vendedor')) return { familia: 'vendas', fonte: 'área declarada' };
  if (tem('call center', 'telemarketing', 'atendimento', 'teleatendimento', 'sac')) return { familia: 'atendimento', fonte: 'área declarada' };
  if (tem('assistente administrativo', 'auxiliar administrativo', 'administrativ', 'escritorio', 'secretari')) return { familia: 'administrativo', fonte: 'área declarada' };
  if (tem('financeiro', 'tesouraria', 'faturamento', 'contas a pagar', 'contas a receber')) return { familia: 'financeiro', fonte: 'área declarada' };
  if (tem('recursos humanos', 'departamento pessoal') || /\brh\b/.test(t)) return { familia: 'rh', fonte: 'área declarada' };
  if (tem('logistica', 'estoque', 'almoxarif')) return { familia: 'logistica', fonte: 'área declarada' };
  if (tem('motorista', 'entregador', 'entregas', 'motoboy')) return { familia: 'motorista', fonte: 'área declarada' };
  if (tem('atendente de loja', 'balconista', 'repositor', 'loja', 'varejo')) return { familia: 'loja', fonte: 'área declarada' };
  if (tem('limpeza', 'servicos gerais', 'zelador', 'copeir')) return { familia: 'limpeza', fonte: 'área declarada' };
  if (tem('cozinha', 'cozinheir', 'confeit', 'padaria', 'acougue', 'garcom', 'restaurante')) return { familia: 'cozinha', fonte: 'área declarada' };
  if (tem('enfermagem', 'cuidador', 'saude', 'farmacia', 'hospital')) return { familia: 'saude', fonte: 'área declarada' };
  if (tem('producao', 'industria', 'fabrica', 'ajudante geral')) return { familia: 'producao', fonte: 'área declarada' };
  if (tem('vigilante', 'porteiro', 'portaria', 'seguranca', 'controlador de acesso')) return { familia: 'seguranca', fonte: 'área declarada' };
  if (tem('suporte tecnico', 'informatica', 'desenvolvedor', 'programador', 'tecnologia da informacao')) return { familia: 'ti', fonte: 'área declarada' };
  if (tem('cabeleireir', 'manicure', 'estetic', 'beleza', 'barbe')) return { familia: 'beleza', fonte: 'área declarada' };
  if (tem('eletricista', 'encanador', 'pedreiro', 'manutencao', 'mecanico', 'soldador', 'obras')) return { familia: 'manutencao', fonte: 'área declarada' };
  if (tem('professor', 'instrutor', 'educacao', 'monitor')) return { familia: 'educacao', fonte: 'área declarada' };
  if (tem('operador de caixa', 'caixa')) return { familia: 'financeiro', fonte: 'área declarada' };
  const tokens = a.split(' ').filter((w) => w.length >= 4 && !['para', 'como', 'area', 'geral', 'outra'].includes(w));
  if (tokens.length) return { familia: null, tokensLivres: tokens, fonte: 'área livre (texto da área)' };
  return null;
}

// Alvo a partir do OBJETIVO do currículo (importados): a família cujo
// termo aparece PRIMEIRO no trecho do objetivo vence.
function alvoDoTextoObjetivo(textoOriginal) {
  const t = norm(textoOriginal).slice(0, 4000);
  const mObj = t.match(/objetivo[:\s]*([^]{0,200})/) || t.match(/cargo desejado[:\s]*([^]{0,200})/);
  const trecho = mObj ? mObj[1] : norm(textoOriginal).slice(0, 300);
  let melhor = null;
  for (const [fam, def] of Object.entries(FAMILIAS)) {
    for (const k of def.kw) {
      const i = trecho.indexOf(k);
      if (i >= 0 && (!melhor || i < melhor.i)) melhor = { familia: fam, i, trecho: trecho.slice(0, 90) };
    }
  }
  return melhor ? { familia: melhor.familia, fonte: 'objetivo do currículo', trechoObjetivo: melhor.trecho } : null;
}

// ------------------------------------------------------- datas/períodos
const MESES_NOME = { jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12 };
const idx = (ano, mes) => ano * 12 + ((mes || 1) - 1);

function periodoValido(ini, fim, MES_ATUAL) {
  if (fim < ini) [ini, fim] = [fim, ini];
  if (fim - ini > 360) return null; // período absurdo (>30 anos): lixo
  if (ini < 1950 * 12 || ini > MES_ATUAL) return null;
  if (fim > MES_ATUAL) fim = MES_ATUAL;
  return { ini, fim };
}
function extrairPeriodos(sBruto, MES_ATUAL) {
  // Limpeza de datas quebradas pela extração do PDF: "0 2-2026" (mês
  // partido) e "02 2020" (espaço no lugar do separador).
  const s = String(sBruto || '')
    .replace(/(\d)\s(\d)(?=\s*[-/.\s]\s*\d{4})/g, '$1$2')
    .replace(/(\d{1,2})\s(\d{4})(?=\s*(?:a|ate|-|–|—)\s*(?:\d{1,2}[\/.\-\s])?\s*\d{4})/g, '$1-$2');
  const out = [];
  const spans = [];
  const marca = (ini, fim, a, b) => { const p = periodoValido(ini, fim, MES_ATUAL); if (p) { out.push(p); spans.push([a, b]); } };
  const livre = (a, b) => !spans.some(([x, y]) => a >= x && a < y);
  let m;
  const reNome = /(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*[\/.\s-]*(\d{4})\s*(?:a|ate|-|–|—)\s*(?:(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*[\/.\s-]*(\d{4})|(atual|presente|hoje|momento))/g;
  while ((m = reNome.exec(s))) {
    const fim = m[5] ? MES_ATUAL : idx(+m[4], MESES_NOME[m[3]]);
    marca(idx(+m[2], MESES_NOME[m[1]]), fim, m.index, m.index + m[0].length);
  }
  const re1 = /(\d{1,2})[\/.\-\s](\d{4})\s*(?:a|ate|-|–|—)\s*(?:(\d{1,2})[\/.\-\s]\s*)?(\d{4})/g;
  while ((m = re1.exec(s))) { if (livre(m.index, 0)) marca(idx(+m[2], +m[1]), idx(+m[4], m[3] ? +m[3] : 12), m.index, m.index + m[0].length); }
  const re2 = /(\d{4})\s*(?:a|ate|-|–|—)\s*(\d{4})/g;
  while ((m = re2.exec(s))) { if (livre(m.index, 0)) marca(idx(+m[1], 1), idx(+m[2], 12), m.index, m.index + m[0].length); }
  const re3 = /(?:(\d{1,2})[\/.\-]\s*)?(\d{4})\s*(?:a|ate|-|–|—)?\s*(atual|presente|hoje|momento|atualidade)/g;
  while ((m = re3.exec(s))) { if (livre(m.index, 0)) marca(idx(+m[2], m[1] ? +m[1] : 1), MES_ATUAL, m.index, m.index + m[0].length); }
  const re4 = /desde\s+(?:de\s+)?(\d{4})/g;
  while ((m = re4.exec(s))) { if (livre(m.index, 0)) marca(idx(+m[1], 1), MES_ATUAL, m.index, m.index + m[0].length); }
  return out;
}

// União de intervalos: meses contados UMA vez por categoria.
function unirIntervalos(lista) {
  const ord = [...lista].sort((a, b) => a.ini - b.ini);
  const unidos = [];
  for (const p of ord) {
    const u = unidos[unidos.length - 1];
    if (u && p.ini <= u.fim + 1) u.fim = Math.max(u.fim, p.fim);
    else unidos.push({ ...p });
  }
  return unidos;
}
function mesesNaJanela(intervalos, iniJ, fimJ) {
  return intervalos.reduce((s, p) => {
    const a = Math.max(p.ini, iniJ); const b = Math.min(p.fim, fimJ);
    return s + (b >= a ? b - a + 1 : 0);
  }, 0);
}
function mesesTotais(intervalos) { return intervalos.reduce((s, p) => s + (p.fim - p.ini + 1), 0); }

function familiasNoTrecho(trechoNorm, trechoSemEsp) {
  const achadas = new Set();
  for (const [fam, def] of Object.entries(FAMILIAS)) {
    if (def.kw.some((k) => trechoNorm.includes(k) || trechoSemEsp.includes(semEspacos(k)))) achadas.add(fam);
  }
  return achadas;
}

function fmtDuracao(meses) {
  if (meses <= 0) return '';
  if (meses < 12) return `${meses} ${meses === 1 ? 'mês' : 'meses'}`;
  const anos = Math.floor(meses / 12);
  const resto = meses % 12;
  const base = `${anos} ${anos === 1 ? 'ano' : 'anos'}`;
  return resto >= 3 ? `${base} e ${resto} meses` : base;
}

// Texto legível de verdade? O extrator devolve, para PDF de imagem, o
// lixo dos metadados embutidos (C2PA/EXIF): milhares de "tokens" que
// não são palavras. Medimos a fração de tokens com cara de palavra
// (só letras/dígitos e pontuação simples, com pelo menos uma letra).
// Calibrado nos CVs reais de 27 dez: legíveis 69–89%; lixo 5–18%;
// misto (lixo + texto com letra espaçada) ~45%.
function textoLegivel(textoOriginal) {
  const t = String(textoOriginal || '');
  const toks = t.split(/\s+/).filter(Boolean);
  if (!toks.length) return false;
  const bons = toks.filter((w) => /^[a-zà-ÿ0-9][a-zà-ÿ0-9.,\-\/]*$/i.test(w) && /[a-zà-ÿ]/i.test(w)).length;
  return bons >= 60 && bons / toks.length >= 0.35;
}

// Família dominante do currículo (fallback do importado sem objetivo):
// a família com mais meses em janelas com período; sem períodos, a com
// mais menções fora do objetivo.
function familiaDominante(textoOriginal, mesAtualIdx) {
  const MES_ATUAL = mesAtualIdx || mesAtualPadrao();
  const linhasNorm = String(textoOriginal || '').split(/\n/).map((l) => norm(l));
  const meses = {}; const mencoes = {};
  linhasNorm.forEach((linha, i) => {
    for (const p of extrairPeriodos(linha, MES_ATUAL)) {
      const ctx = linhasNorm.slice(Math.max(0, i - 3), i + 1).join(' ');
      for (const fam of familiasNoTrecho(ctx, semEspacos(ctx))) {
        meses[fam] = (meses[fam] || 0) + (p.fim - p.ini + 1);
      }
    }
  });
  const texto = linhasNorm.join(' ');
  for (const [fam, def] of Object.entries(FAMILIAS)) {
    if (def.kw.some((k) => texto.includes(k))) mencoes[fam] = (mencoes[fam] || 0) + 1;
  }
  const porMeses = Object.entries(meses).sort((a, b) => b[1] - a[1]);
  if (porMeses.length) return porMeses[0][0];
  const porMencoes = Object.entries(mencoes).sort((a, b) => b[1] - a[1]);
  return porMencoes.length ? porMencoes[0][0] : null;
}

// ---------------------------------------------------------------- motor
function calcularScore(textoOriginal, area, vaga, opts = {}) {
  if (opts.triagemStatus === 'foto' || opts.triagemStatus === 'nao-lido' || !textoLegivel(textoOriginal)) {
    return { score: null, motivo: 'sem leitura', explicacao: 'Sem leitura: o currículo não tem texto extraível (foto ou arquivo ilegível) — conferir à mão.' };
  }
  const alvo = opts.alvoOverride || resolverAlvo(area, vaga);
  if (!alvo) return { score: null, motivo: 'sem área', explicacao: 'Sem área de referência para comparar o currículo.' };

  const MES_ATUAL = opts.mesAtualIdx || mesAtualPadrao();
  const INICIO_RECENTE = MES_ATUAL - 35; // janela "últimos 3 anos" (36 meses)
  const linhasNorm = String(textoOriginal || '').split(/\n/).map((l) => norm(l));
  const texto = linhasNorm.join(' ');

  // períodos por linha; contexto = 3 linhas acima + a própria linha
  const janelas = []; // {ini, fim, familias:Set}
  linhasNorm.forEach((linha, i) => {
    for (const p of extrairPeriodos(linha, MES_ATUAL)) {
      const ctx = linhasNorm.slice(Math.max(0, i - 3), i + 1).join(' ');
      janelas.push({ ...p, familias: familiasNoTrecho(ctx, semEspacos(ctx)) });
    }
  });

  const pesoDe = (fam) => {
    if (!alvo.familia) return 0;
    if (fam === alvo.familia) return 1;
    if (alvo.tambemDiretas && alvo.tambemDiretas[fam]) return alvo.tambemDiretas[fam];
    return (RELACIONADAS[alvo.familia] && RELACIONADAS[alvo.familia][fam]) || 0;
  };

  // Intervalos por CLASSE de peso não dá para unir direto (pesos
  // diferentes): unimos por FAMÍLIA e depois ponderamos os meses.
  const intervalosPorFamilia = {};
  const intervalosTodos = [];
  for (const j of janelas) {
    intervalosTodos.push(j);
    // Regra anti-dupla-contagem: se a janela (o emprego) já é da área
    // (direta ou quase-direta), os meses contam SÓ como diretos —
    // a mesma experiência não rende também como "relacionada".
    const fams = [...j.familias];
    const temDireta = fams.some((f) => pesoDe(f) >= 0.9);
    for (const fam of fams) {
      if (temDireta && pesoDe(fam) < 0.9) continue;
      (intervalosPorFamilia[fam] = intervalosPorFamilia[fam] || []).push(j);
    }
  }
  const mesesFam = {}; // fam -> {rec, ant}
  for (const [fam, lista] of Object.entries(intervalosPorFamilia)) {
    const unidos = unirIntervalos(lista);
    mesesFam[fam] = {
      rec: mesesNaJanela(unidos, INICIO_RECENTE, MES_ATUAL),
      ant: mesesNaJanela(unidos, 0, INICIO_RECENTE - 1),
      atual: unidos.some((p) => p.fim >= MES_ATUAL - 1 && mesesNaJanela([p], INICIO_RECENTE, MES_ATUAL) > 0),
    };
  }
  const totUnidos = unirIntervalos(intervalosTodos);
  const totMeses = mesesTotais(totUnidos);

  let dirRec = 0, dirAnt = 0, empregoAtualDireto = false;
  const relRec = {}, relAnt = {};
  const dirRecPorFam = {};
  for (const [fam, mm] of Object.entries(mesesFam)) {
    const peso = pesoDe(fam);
    if (peso >= 0.99) { dirRec += mm.rec; dirAnt += mm.ant; dirRecPorFam[fam] = mm.rec; if (mm.atual) empregoAtualDireto = true; }
    else if (peso > 0 && alvo.tambemDiretas && alvo.tambemDiretas[fam]) { dirRec += mm.rec * peso; dirAnt += mm.ant * peso; dirRecPorFam[fam] = mm.rec * peso; if (mm.atual) empregoAtualDireto = true; }
    else if (peso > 0) { relRec[fam] = mm.rec * peso; relAnt[fam] = mm.ant * peso; }
  }
  const famDiretaTop = Object.entries(dirRecPorFam).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  // meses diretos não podem passar da união total (contextos sobrepostos)
  dirRec = Math.min(dirRec, mesesNaJanela(totUnidos, INICIO_RECENTE, MES_ATUAL));
  dirAnt = Math.min(dirAnt, mesesNaJanela(totUnidos, 0, INICIO_RECENTE - 1));

  // menções diretas (ou quase-diretas) SEM data, fora do objetivo
  let semDataFam = null;
  const semObjetivo = texto.replace(/objetivo[^.]{0,160}/g, ' ').replace(/cargo desejado[^.]{0,160}/g, ' ');
  const candidatasSemData = alvo.familia ? [alvo.familia, ...Object.keys(alvo.tambemDiretas || {})] : [];
  for (const fam of candidatasSemData) {
    const def = FAMILIAS[fam];
    if (def.kw.some((k) => semObjetivo.includes(k) || semEspacos(semObjetivo).includes(semEspacos(k)))) {
      if (!mesesFam[fam] || (mesesFam[fam].rec + mesesFam[fam].ant) === 0) { semDataFam = fam; break; }
    }
  }
  if (!alvo.familia && alvo.tokensLivres && alvo.tokensLivres.some((tk) => texto.includes(tk))) semDataFam = 'livre';

  // Menção RELACIONADA sem data (ex.: CV narrativo sem períodos):
  // vale um piso pequeno no bloco C — não zera um veterano sem datas.
  let semDataRelFam = null;
  if (alvo.familia && RELACIONADAS[alvo.familia]) {
    for (const fam of Object.keys(RELACIONADAS[alvo.familia])) {
      if (alvo.tambemDiretas && alvo.tambemDiretas[fam]) continue; // quase-direta já conta no semDataFam
      const def = FAMILIAS[fam];
      const temMeses = mesesFam[fam] && (mesesFam[fam].rec + mesesFam[fam].ant) > 0;
      if (!temMeses && def.kw.some((k) => semObjetivo.includes(k) || semEspacos(semObjetivo).includes(semEspacos(k)))) { semDataRelFam = fam; break; }
    }
  }

  // "X anos de experiência" declarado (também no texto sem espaços,
  // para o PDF de letra espaçada)
  let mesesDeclarados = 0;
  const mAnos = texto.match(/(\d{1,2})\s*anos?\s+de\s+experiencia/)
    || semEspacos(texto).match(/(\d{1,2})anos(?:deexperiencia|naarea|detrabalho|nasareas)/);
  if (mAnos) mesesDeclarados = Math.min(360, (+mAnos[1]) * 12);

  // formação na área (bloco E)
  let E = 0; let formRotulo = '';
  const kwsAlvo = alvo.familia ? FAMILIAS[alvo.familia].kw : (alvo.tokensLivres || []);
  const janelaForm = () => kwsAlvo.some((k) => {
    let i = texto.indexOf(k);
    while (i >= 0) {
      const trecho = texto.slice(Math.max(0, i - 130), i + k.length + 130);
      if (/(curso|tecnico|tecnica|graduac|superior|formac|capacitac|treinamento|certificad)/.test(trecho)) return true;
      i = texto.indexOf(k, i + 1);
    }
    return false;
  });
  const temForm = janelaForm();
  if (/(graduacao|curso superior|ensino superior|bacharel|tecnologo|licenciatura)/.test(texto) && temForm) { E = 10; formRotulo = 'formação superior na área'; }
  else if (/(curso tecnico|tecnico em|tecnica em)/.test(texto) && temForm) { E = 8; formRotulo = 'curso técnico na área'; }
  else if (temForm && /(curso de|curso livre|capacitacao|treinamento|certificado)/.test(texto)) { E = 5; formRotulo = 'curso na área'; }
  else if (/ensino medio completo|ensino medio concluido|2o grau completo|segundo grau completo/.test(texto)) { E = 2; formRotulo = 'ensino médio completo'; }
  else if (/ensino medio/.test(texto)) { E = 1; }

  // blocos
  const A = Math.min(45, (dirRec / 36) * 45 + (empregoAtualDireto && dirRec > 0 ? 3 : 0));
  const B = Math.min(10, (dirAnt / 36) * 7 + (semDataFam ? 3 : 0));
  const relRecOrd = Object.entries(relRec).sort((a, b) => b[1] - a[1]);
  const equivRec = relRecOrd.length ? relRecOrd[0][1] + 0.3 * (relRecOrd[1] ? relRecOrd[1][1] : 0) : 0;
  const pisoSemDataRel = semDataRelFam && equivRec === 0 ? Math.min(12, 5 + Math.floor(mesesDeclarados / 24)) : 0;
  const C = Math.min(25, Math.max((equivRec / 36) * 25, pisoSemDataRel));
  const equivAnt = Object.values(relAnt).reduce((s, x) => s + x, 0);
  const bagagem = Math.max(totMeses, mesesDeclarados);
  const D = Math.min(10, (equivAnt / 36) * 5 + Math.min(5, (bagagem / 60) * 5));
  const total = Math.max(0, Math.min(100, Math.round(A + B + C + D + E)));

  // explicação em 1 frase
  const rotuloAlvo = alvo.familia ? FAMILIAS[alvo.familia].rotulo : `área "${area || vaga}"`;
  const rotuloDireto = famDiretaTop && famDiretaTop !== alvo.familia ? FAMILIAS[famDiretaTop].rotulo : rotuloAlvo;
  const partes = [];
  if (dirRec >= 3) partes.push(`${fmtDuracao(Math.round(dirRec))} de ${rotuloDireto} nos últimos 3 anos`);
  else if (dirAnt >= 3) partes.push(`experiência em ${rotuloAlvo} fora dos últimos 3 anos (${fmtDuracao(Math.round(dirAnt))})`);
  else if (semDataFam) partes.push(`menção a ${semDataFam === 'livre' ? rotuloAlvo : FAMILIAS[semDataFam].rotulo} no currículo, sem data`);
  if (relRecOrd.length && equivRec >= 3) {
    const [famTop, mesesEq] = relRecOrd[0];
    const pesoTop = (RELACIONADAS[alvo.familia] || {})[famTop] || 1;
    partes.push(`${fmtDuracao(Math.round(mesesEq / pesoTop))} de ${FAMILIAS[famTop].rotulo} (experiência relacionada)`);
  } else if (semDataRelFam && equivRec === 0) {
    partes.push(`experiência relacionada (${FAMILIAS[semDataRelFam].rotulo}) sem data no currículo`);
  }
  if (E >= 5 && formRotulo) partes.push(formRotulo);
  if (!partes.length) {
    if (bagagem > 0) partes.push(`experiência de trabalho em outras áreas (${fmtDuracao(Math.min(bagagem, 360))}), sem histórico em ${rotuloAlvo}`);
    else if (E > 0) partes.push(`sem experiência registrada; ${formRotulo || 'formação básica'}`);
    else partes.push(`sem experiência registrada em ${rotuloAlvo} no currículo`);
  }

  return {
    score: total,
    blocos: { A: +A.toFixed(1), B: +B.toFixed(1), C: +C.toFixed(1), D: +D.toFixed(1), E },
    alvo: { familia: alvo.familia, rotulo: rotuloAlvo, fonte: alvo.fonte },
    metricas: {
      mesesDiretosRecentes: Math.round(dirRec), mesesDiretosAntigos: Math.round(dirAnt),
      mesesTotais: totMeses, empregoAtualDireto, semDataFam,
      melhorRelacionada: relRecOrd.length ? { familia: relRecOrd[0][0], mesesEquiv: Math.round(relRecOrd[0][1]) } : null,
    },
    explicacao: `Score ${total}: ${partes.join(' + ')}.`,
  };
}

module.exports = {
  VERSAO_MOTOR,
  norm,
  FAMILIAS,
  RELACIONADAS,
  resolverAlvo,
  alvoDoTextoObjetivo,
  familiaDominante,
  textoLegivel,
  calcularScore,
  mesAtualPadrao,
};
