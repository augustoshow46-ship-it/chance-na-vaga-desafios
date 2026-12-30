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

// score-v2 (Etapa 78, 28 dez 2026): MESMA conta de sempre (blocos
// A–E e total idênticos ao v1 — provado na amostra real) + dois
// campos novos derivados das mesmas métricas: `resumoCurto`
// (5–10 palavras, pra linha do candidato nas listas) e
// `ultimasEmpresas` (até 3, extraídas da seção de experiência com
// regra conservadora: sem certeza, omite — nunca inventa).
// score-v3 (Etapa 79, 28 dez 2026): a conta NÃO muda de novo
// (blocos, total, resumoCurto e ultimasEmpresas idênticos ao v2 —
// provado em TODOS os itens reais) + o campo `areasIndicadas`:
// as áreas em que o candidato mais atuou nos últimos ~3 anos,
// classificadas pelas MESMAS janelas de experiência do score.
const VERSAO_MOTOR = 'score-v3';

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

// ------------------------------------------------- áreas indicadas
// ÁREAS INDICADAS (Etapa 79, desenho do Augusto em 28 dez 2026):
// "ele já foi garçom, já foi caminhoneiro, mas os últimos 2 anos
// ele foi vendedor; então ele tem experiência com o público, muito
// indicado para vendas, com negociação, cobrança". Ou seja: as
// áreas em que o candidato MAIS ATUOU no período RECENTE —
// independente da área-alvo do score. Vale sobretudo pros
// IMPORTADOS (que não declaram área no envio), mas sai pra todos.
//
// TAXONOMIA: a classificação usa as FAMILIAS do próprio motor e os
// nomes de exibição são os do catálogo AREAS_ENVIO (a lista de
// 685 áreas/funções de participante/index.html, a mesma que o
// candidato escolhe) — NADA de lista paralela. O teste
// teste-areas-indicadas confere cada nome, verbatim, contra o
// catálogo. As "relacionadas" de cada área saem da tabela
// RELACIONADAS que o score já usa (só vínculos fortes, peso
// >= 0.5, até 2) — vínculo que não está na tabela não aparece.
//
// REGRAS CONSERVADORAS (sem evidência = lista vazia, nada aparece):
//  - COM períodos legíveis: contam os meses de cada família
//    DENTRO da janela recente (últimos 36 meses), com os intervalos
//    unidos por família do mesmo jeito que o score conta. Só
//    entra área com >= 3 meses recentes; experiência antiga (fora
//    da janela) NÃO indica área — é o desenho "últimos 2–3 anos".
//  - SEM nenhum período legível no currículo inteiro: vale a
//    ORDEM da seção de experiência (heurística documentada: no
//    Brasil o currículo costuma listar do emprego mais recente
//    pro mais antigo) — vence quem aparece primeiro, desempate
//    por mais menções. Linhas de objetivo/cargo desejado NÃO
//    contam: objetivo não é experiência.
//  - Empate nos meses recentes: mais meses no total, depois a
//    experiência que começa antes.
const AREA_EXIBICAO = {
  cobranca: 'Cobrança e Negociação',
  vendas: 'Vendas',
  atendimento: 'Atendimento e Call Center',
  recepcao: 'Recepção',
  administrativo: 'Administração',
  financeiro: 'Financeiro',
  rh: 'Recursos Humanos',
  logistica: 'Logística e Estoque',
  motorista: 'Motorista e Entregas',
  loja: 'Atendente de Loja / Repositor',
  limpeza: 'Auxiliar de Limpeza',
  cozinha: 'Cozinha e Alimentação',
  saude: 'Saúde',
  producao: 'Produção / Indústria',
  seguranca: 'Segurança',
  ti: 'Suporte Técnico / TI',
  beleza: 'Beleza e Estética',
  manutencao: 'Manutenção e Reparos',
  educacao: 'Educação e Ensino',
};

function extrairAreasIndicadas(janelas, linhasNorm, MES_ATUAL) {
  const INICIO_RECENTE = MES_ATUAL - 35; // últimos 36 meses, como o score
  const montar = (fams) => {
    const principais = new Set(fams);
    return fams.map((fam) => ({
      area: AREA_EXIBICAO[fam],
      relacionadas: Object.entries(RELACIONADAS[fam] || {})
        .filter(([outra, peso]) => peso >= 0.5 && !principais.has(outra))
        .sort((a, b) => b[1] - a[1])
        .slice(0, 2)
        .map(([outra]) => AREA_EXIBICAO[outra]),
    }));
  };
  if (Array.isArray(janelas) && janelas.length) {
    const porFam = {};
    for (const j of janelas) {
      for (const fam of j.familias) (porFam[fam] = porFam[fam] || []).push(j);
    }
    const cand = [];
    for (const [fam, lista] of Object.entries(porFam)) {
      const unidos = unirIntervalos(lista);
      const rec = mesesNaJanela(unidos, INICIO_RECENTE, MES_ATUAL);
      if (rec >= 3) cand.push({ fam, rec, total: mesesTotais(unidos), primeira: Math.min(...lista.map((j) => j.ini)) });
    }
    cand.sort((a, b) => (b.rec - a.rec) || (b.total - a.total) || (a.primeira - b.primeira));
    return montar(cand.slice(0, 2).map((c) => c.fam));
  }
  // Sem período legível em lugar nenhum: ordem na seção de
  // experiência (mesma delimitação de seção do extrator de
  // empresas); sem o título da seção, o texto inteiro.
  let ini = -1;
  for (let i = 0; i < linhasNorm.length; i++) {
    const n = linhasNorm[i];
    if (/experiencia|historico profissional|atuacao profissional/.test(n) && n.length < 45) { ini = i; break; }
  }
  let linhas = linhasNorm;
  if (ini >= 0) {
    let fim = linhasNorm.length;
    for (let i = ini + 1; i < linhasNorm.length; i++) {
      if (EMPRESA_SECAO_FIM.test(linhasNorm[i]) && linhasNorm[i].length < 60) { fim = i; break; }
    }
    linhas = linhasNorm.slice(ini + 1, fim);
  }
  const primeira = {}; const mencoes = {};
  linhas.forEach((linha, i) => {
    if (/objetivo|cargo desejado|area de interesse|pretens/.test(linha)) return;
    const sem = semEspacos(linha);
    for (const [fam, def] of Object.entries(FAMILIAS)) {
      let pos = -1;
      for (const k of def.kw) {
        const j = linha.indexOf(k);
        if (j >= 0 && (pos < 0 || j < pos)) pos = j;
        else if (pos < 0 && sem.includes(semEspacos(k))) pos = linha.length;
      }
      if (pos < 0) continue;
      if (primeira[fam] === undefined) primeira[fam] = [i, pos];
      mencoes[fam] = (mencoes[fam] || 0) + 1;
    }
  });
  const cand = Object.keys(primeira).sort((a, b) =>
    (primeira[a][0] - primeira[b][0]) || (primeira[a][1] - primeira[b][1]) || ((mencoes[b] || 0) - (mencoes[a] || 0)));
  return montar(cand.slice(0, 2));
}

// ------------------------------------------------- últimas empresas
// Extração CONSERVADORA das últimas empresas (até 3) da seção de
// experiência do currículo — Etapa 78 (pedido dos recrutadores via
// Augusto: "as últimas empresas que a pessoa trabalhou" no cartão).
// Só entra nome com evidência forte:
//   P-A: rótulo "Empresa: X" (o período vem nas linhas do bloco);
//   P-B: período no começo da linha e o nome depois dele
//        ("02/2017 - Atual Charmosa Cosméticos");
//   P-C: linha "Nome — Cargo | período" (ou "Cargo — Nome");
//   P-D: linha curta "Nome (período)" / "Nome | período".
// Fora da seção de experiência, só P-A e P-B com "Cargo:" logo
// depois. Na dúvida, OMITE: empresa errada é pior que nenhuma.
// Ordem: fim de período mais recente primeiro (desempate = ordem
// do documento); sem período, preenchem o que faltar na ordem do
// documento. O nome sai como escrito; nome TODO em maiúsculas ou
// TODO em minúsculas é ajeitado para caixa de título.
const EMPRESA_BLOQUEIO = new Set(['experiencia profissional', 'historico profissional', 'objetivo', 'formacao', 'formacao academica', 'resumo', 'resumo profissional', 'atual', 'presente', 'momento', 'empresa', 'cargo', 'periodo', 'brasil', 'curriculo', 'curriculum', 'dados pessoais', 'informacoes pessoais', 'experiencia', 'historico', 'primeiro emprego', 'consultorio', 'clinica', 'escritorio', 'loja', 'restaurante', 'padaria', 'farmacia', 'hospital', 'escola', 'mercado', 'supermercado']);
const EMPRESA_SECAO_FIM = /^(formacao|educacao|cursos?|qualificac|habilidades|idiomas|objetivo|resumo|informacoes|dados pessoais|competencias|certificac|referencias|interesses|perfil)/;
const EMPRESA_MINUSCULAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'a']);

function empresaCaixaTitulo(s) {
  return s.split(' ').map((w, i) => {
    if (!w) return w;
    if (/\d/.test(w)) return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    if (/^[A-ZÀ-Þ.]{2,}$/.test(w) && w.includes('.')) return w; // sigla com pontos (S.A.)
    if (i > 0 && EMPRESA_MINUSCULAS.has(norm(w))) return w.toLowerCase();
    return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
  }).join(' ');
}

function limparNomeEmpresa(bruto) {
  let s = String(bruto || '').replace(/\s+/g, ' ').trim();
  s = s.replace(/^(nome da )?empresa\s*[:\-–]\s*/i, '');
  s = s.replace(/\s*\|\s*.*$/, '');
  s = s.replace(/\(\s*\)/g, ' ');
  s = s.replace(/\s*\(\s*(atual|presente).*$/i, '');
  s = s.replace(/[\s;·•]+$/g, '').replace(/[\s\-–—]+$/g, '').trim();
  if (s.length < 3 || s.length > 55) return null;
  if (/[@/\\]|www\.|http/i.test(s)) return null;
  if (/\d{4}/.test(s)) return null; // vazou ano/período
  if (/[:;]/.test(s)) return null; // vazou rótulo ("Cargo: ...")
  const n = norm(s);
  if (EMPRESA_BLOQUEIO.has(n)) return null;
  if (/^(cargo|area|periodo|funcao|atividades|empresa)\b/.test(n)) return null;
  const palavras = s.split(' ').filter(Boolean);
  if (!palavras.length || palavras.length > 7) return null;
  // nome que termina em mês solto é resto de período, não empresa
  if (/^(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)$/.test(norm(palavras[palavras.length - 1]))) return null;
  const temPropria = palavras.some((w) => /^[A-ZÀ-Þ]/.test(w));
  const tudoCaixa = s === s.toUpperCase() || s === s.toLowerCase();
  if (!temPropria && !tudoCaixa) return null; // frase comum, não nome
  if (tudoCaixa && s.length > 3) s = empresaCaixaTitulo(s);
  return s;
}

function varrerEmpresas(textoOriginal, mesAtualIdx) {
  const MES_ATUAL = mesAtualIdx || mesAtualPadrao();
  const linhasTodas = String(textoOriginal || '').split(/\n/);
  let ini = -1;
  for (let i = 0; i < linhasTodas.length; i++) {
    const n = norm(linhasTodas[i]);
    if ((/experiencia|historico profissional|atuacao profissional/.test(n) && n.length < 45)) { ini = i; break; }
  }
  let linhas = linhasTodas;
  let estrito = true;
  if (ini >= 0) {
    let fim = linhasTodas.length;
    for (let i = ini + 1; i < linhasTodas.length; i++) {
      const n = norm(linhasTodas[i]);
      if (EMPRESA_SECAO_FIM.test(n) && n.length < 60) { fim = i; break; }
    }
    linhas = linhasTodas.slice(ini + 1, fim);
    estrito = false;
  }
  const periodoDaLinha = (s) => {
    const ps = extrairPeriodos(s, MES_ATUAL);
    return ps.length ? ps[ps.length - 1] : null;
  };
  const ehCargo = (s) => {
    const n = norm(s);
    if (/^(cargo|area de atuacao|funcao)\b/.test(n)) return true;
    return Object.values(FAMILIAS).some((d) => d.kw.some((k) => n.includes(k)));
  };
  const achados = [];
  const registrar = (bruto, periodo, ordem) => {
    const nome = limparNomeEmpresa(bruto);
    if (nome) achados.push({ nome, ini: periodo ? periodo.ini : null, fim: periodo ? periodo.fim : null, ordem });
  };
  const RE_PERIODO_TRECHO = /\d{1,2}[\/.\-\s]\d{4}\s*(?:a|ate|-|–|—)\s*(?:\d{1,2}[\/.\-\s]?\d{4}|(?:atual|atualmente|presente|hoje|momento)(?![a-zà-ÿ]))|\d{4}\s*(?:a|ate|-|–|—)\s*(?:\d{4}|(?:atual|atualmente|presente|hoje|momento)(?![a-zà-ÿ]))|(?:jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*[\/.\s-]*\d{4}\s*(?:a|ate|-|–|—)\s*(?:(?:jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*[\/.\s-]*\d{4}|(?:atual|atualmente|presente|hoje|momento)(?![a-zà-ÿ]))|(?:jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*[\/.\s-]*\d{4}/gi;
  // Fim do período a partir dos grupos do padrão P-B (o
  // extrairPeriodos não casa "Atual" com maiúscula — comportamento
  // do motor de score, que NÃO muda; aqui é só a data da empresa).
  const fimDeGrupo = (g) => {
    const s = String(g || '').trim();
    if (/^(atual|atualmente|presente|hoje|momento)$/i.test(s)) return MES_ATUAL;
    let mm = s.match(/^(\d{1,2})[\/.\-](\d{4})$/);
    if (mm) return idx(+mm[2], +mm[1]);
    mm = s.match(/^(\d{4})$/);
    if (mm) return idx(+mm[1], 12);
    return null;
  };
  // Início do período a partir do grupo inicial do padrão P-B.
  const iniDeGrupo = (g) => {
    const s = String(g || '').trim();
    let mm = s.match(/^(\d{1,2})[\/.\-](\d{4})$/);
    if (mm) return idx(+mm[2], +mm[1]);
    mm = s.match(/^(\d{4})$/);
    if (mm) return idx(+mm[1], 1);
    return null;
  };

  for (let i = 0; i < linhas.length; i++) {
    const linha = linhas[i];
    // P-A: "Empresa: X" — período nas linhas seguintes do bloco.
    const mA = linha.match(/^\s*(?:nome da )?empresa\s*[:\-–]\s*(.+)$/i);
    if (mA) {
      let perA = periodoDaLinha(mA[1]);
      for (let j = i + 1; !perA && j < Math.min(i + 7, linhas.length); j++) {
        if (/^\s*(?:nome da )?empresa\s*[:\-–]/i.test(linhas[j])) break;
        const p = periodoDaLinha(linhas[j]);
        if (p) perA = p;
      }
      registrar(mA[1], perA, i);
      continue;
    }
    // P-B: período no começo da linha, nome depois.
    const mB = linha.match(/^\s*(\d{1,2}[\/.\-]\d{4}|\d{4})\s*(?:a|ate|-|–|—)\s*(\d{1,2}[\/.\-]\d{4}|\d{4}|atual|atualmente|presente|hoje|momento)\s+(.+)$/i);
    if (mB) {
      const fimB = fimDeGrupo(mB[2]);
      if (fimB != null) {
        if (estrito && !/cargo\s*:/i.test(linhas.slice(i + 1, i + 3).join(' '))) continue;
        registrar(mB[3], { ini: iniDeGrupo(mB[1]), fim: fimB }, i);
        continue;
      }
    }
    // P-C / P-D: linha com separador ou período.
    const pLinha = periodoDaLinha(linha);
    if (!estrito || pLinha) {
      const resto = linha.replace(RE_PERIODO_TRECHO, ' ');
      const segs = resto.split(/\s*[—–|]\s*|\s+-\s+/).map((s) => s.trim()).filter(Boolean);
      if (segs.length >= 2) {
        let emp = null;
        if (ehCargo(segs[0]) && !ehCargo(segs[1])) emp = segs.length >= 3 ? segs.slice(1).join(' – ') : segs[1];
        else if (!ehCargo(segs[0]) && ehCargo(segs[1])) emp = segs[0];
        else if (!ehCargo(segs[0]) && !ehCargo(segs[1]) && pLinha) emp = segs[0];
        if (emp) { registrar(emp, pLinha, i); continue; }
      } else if (segs.length === 1 && pLinha && linha.length < 80) {
        registrar(segs[0], pLinha, i);
        continue;
      }
    }
  }
  const vistos = new Map();
  for (const a of achados) {
    const k = norm(a.nome);
    const ex = vistos.get(k);
    if (!ex || (a.fim != null && (ex.fim == null || a.fim > ex.fim))) vistos.set(k, a);
  }
  const lista = [...vistos.values()];
  const comData = lista.filter((a) => a.fim != null).sort((x, y) => (y.fim - x.fim) || (x.ordem - y.ordem));
  const semData = lista.filter((a) => a.fim == null).sort((x, y) => x.ordem - y.ordem);
  return [...comData, ...semData].slice(0, 3);
}

function extrairUltimasEmpresas(textoOriginal, mesAtualIdx) {
  return varrerEmpresas(textoOriginal, mesAtualIdx).map((a) => a.nome);
}

// ETAPA 87: as MESMAS empresas da varredura acima, COM o período
// quando o currículo traz (entrada/saída em MM/AAAA; saída 'atual'
// quando o período chega ao mês corrente). Data que o currículo não
// traz = null — NUNCA inventa data.
function extrairEmpresasRecentes(textoOriginal, mesAtualIdx) {
  const MES_ATUAL = mesAtualIdx || mesAtualPadrao();
  const fmt = (i) => String((i % 12) + 1).padStart(2, '0') + '/' + Math.floor(i / 12);
  return varrerEmpresas(textoOriginal, mesAtualIdx).map((a) => ({
    nome: a.nome,
    entrada: a.ini != null ? fmt(a.ini) : null,
    saida: a.fim == null ? null : (a.fim >= MES_ATUAL ? 'atual' : fmt(a.fim)),
  }));
}

// ---------------------------------------------------------------- motor
function calcularScore(textoOriginal, area, vaga, opts = {}) {
  if (opts.triagemStatus === 'foto' || opts.triagemStatus === 'nao-lido' || !textoLegivel(textoOriginal)) {
    return { score: null, motivo: 'sem leitura', explicacao: 'Sem leitura: o currículo não tem texto extraível (foto ou arquivo ilegível) — conferir à mão.', resumoCurto: '', ultimasEmpresas: [], empresasRecentes: [], areasIndicadas: [] };
  }
  const alvo = opts.alvoOverride || resolverAlvo(area, vaga);
  if (!alvo) return { score: null, motivo: 'sem área', explicacao: 'Sem área de referência para comparar o currículo.', resumoCurto: '', ultimasEmpresas: [], empresasRecentes: [], areasIndicadas: [] };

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

  // ÁREAS INDICADAS (Etapa 79): das MESMAS janelas de experiência,
  // sem olhar o alvo — onde a pessoa mais atuou nos últimos ~3
  // anos. Não entra na conta do score.
  const areasIndicadas = extrairAreasIndicadas(janelas, linhasNorm, MES_ATUAL);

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

  // RESUMO CURTO (Etapa 78): 5–10 palavras derivadas das MESMAS
  // métricas da explicação — é a frase que aparece na linha do
  // candidato nas listas, pra ler o score "de cara" sem abrir o
  // cartão. Não entra na conta: o total acima não muda.
  const rcPartes = [];
  if (dirRec >= 3) rcPartes.push(`${fmtDuracao(Math.round(dirRec))} de ${rotuloDireto} recentes`);
  else if (dirAnt >= 3) rcPartes.push(`${fmtDuracao(Math.round(dirAnt))} de ${rotuloAlvo} (experiência antiga)`);
  else if (semDataFam) rcPartes.push(`menção a ${semDataFam === 'livre' ? rotuloAlvo : FAMILIAS[semDataFam].rotulo} sem data`);
  if (relRecOrd.length && equivRec >= 3) {
    const [famTop, mesesEq] = relRecOrd[0];
    const pesoTop = (RELACIONADAS[alvo.familia] || {})[famTop] || 1;
    rcPartes.push(`${fmtDuracao(Math.round(mesesEq / pesoTop))} de ${FAMILIAS[famTop].rotulo} (relacionada)`);
  }
  if (E >= 5 && formRotulo) rcPartes.push(formRotulo);
  else if (semDataRelFam && equivRec === 0) rcPartes.push(`${FAMILIAS[semDataRelFam].rotulo} sem data (relacionada)`);
  if (!rcPartes.length) {
    if (bagagem > 0) rcPartes.push(`experiência em outras áreas (${fmtDuracao(Math.min(bagagem, 360))})`);
    else if (E > 0) rcPartes.push(formRotulo || 'formação básica');
    else rcPartes.push(`sem experiência em ${rotuloAlvo}`);
  }
  let resumoCurto = rcPartes[0] || '';
  for (const extra of rcPartes.slice(1)) {
    const tentativa = `${resumoCurto} · ${extra}`;
    if (tentativa.split(/\s+/).length <= 10) resumoCurto = tentativa;
    else break;
  }
  if (resumoCurto.split(/\s+/).length > 10) {
    resumoCurto = resumoCurto.split(/\s+/).slice(0, 10).join(' ').replace(/[\s·]+$/g, '');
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
    resumoCurto,
    ultimasEmpresas: extrairUltimasEmpresas(textoOriginal, MES_ATUAL),
    empresasRecentes: extrairEmpresasRecentes(textoOriginal, MES_ATUAL),
    areasIndicadas,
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
  extrairUltimasEmpresas,
  extrairEmpresasRecentes,
  AREA_EXIBICAO,
  extrairAreasIndicadas,
  calcularScore,
  mesAtualPadrao,
};
