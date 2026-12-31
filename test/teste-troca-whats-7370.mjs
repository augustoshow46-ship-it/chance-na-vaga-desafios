// Teste da REVERSÃO da troca temporária do WhatsApp padrão —
// ETAPA 106 (31 dez 2026, ordem do Augusto às 13:28, autorizada às
// 13:31). A campanha de 25 dez 2026 apontava o destino padrão pro
// WhatsApp direto dele — (11) 2450-7370; ele testou ao vivo, viu o
// botão cair no 7370 e mandou TROCAR AGORA pro oficial 7806.
// Estado que esta bateria afirma (e SÓ isso):
//  - o destino PADRÃO do botão 🟢 da tela final (sem link e
//    Modalidade C; e a reserva da Modalidade B sem número próprio)
//    voltou a 551124507806 (OFICIAL);
//  - o bloco de WhatsApp da Área do Participante (botão "Falar no
//    WhatsApp") aponta pro 7806, com a exibição (11) 2450-7806;
//  - a constante da campanha (WHATS_CAMPANHA_DIGITOS) foi APOSENTADA
//    e os marcadores [CAMPANHA-7370] sumiram do código.
// O que NÃO muda: Modalidade A segue sem botão; Modalidade B com
// número da empresa segue no número DA EMPRESA; a mensagem
// pré-preenchida é a mesma; painel, SMS e saudação intocados.
// Rode: node test/teste-troca-whats-7370.mjs
import fs from 'node:fs';
import { createRequire } from 'node:module';

process.env.PANEL_LOCAL_KV = '1';

const require = createRequire(import.meta.url);
const participante = require('../api/participante.js');

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`  PASS ${nome}`); }
  else { fail++; console.log(`  FAIL ${nome} ${extra}`); }
}

const CAMPANHA = '551124507370';
const OFICIAL = '551124507806';
const M = participante.montarWhatsFinal;
check('T0 montarWhatsFinal exportada', typeof M === 'function');

/* ---------- destino padrão: sem link / Modalidade C / Banco ---------- */
{
  const sem = M({ link: null, codigo: '12345678', nome: 'Maria Silva', destVaga: true, vagaTexto: 'Atendente', destBanco: false, areaBanco: '' });
  check('T1 sem link → destino padrão voltou ao OFICIAL (7806) — Etapa 106', sem && sem.numero === OFICIAL && sem.url.startsWith(`https://wa.me/${OFICIAL}?text=`), JSON.stringify(sem));
  check('T2 a mensagem pré-preenchida NÃO mudou (1º nome + código + vaga)', sem && sem.texto.includes('Nome: Maria') && sem.texto.includes('Código Único: 12345678') && sem.texto.includes('Vaga: Atendente'), sem && sem.texto);
  const c = M({ link: { modalidade: 'C', whatsapp: '(11) 97777-0001' }, codigo: '12345678', nome: 'João Prado', destVaga: true, vagaTexto: 'Motorista', destBanco: false, areaBanco: '' });
  check('T3 Modalidade C → destino padrão OFICIAL (número do link é ignorado)', c && c.numero === OFICIAL, JSON.stringify(c));
  const banco = M({ link: null, codigo: '87654321', nome: 'Ana Reis', destVaga: false, vagaTexto: '', destBanco: true, areaBanco: 'Vendas' });
  check('T4 sem link + Banco → OFICIAL, com destino e área', banco && banco.numero === OFICIAL && banco.texto.includes('Destino: Banco de Oportunidades') && banco.texto.includes('Área de interesse: Vendas'), JSON.stringify(banco));
}

/* ---------- o que NÃO pode mudar ---------- */
{
  const b = M({ link: { modalidade: 'B', whatsapp: '11 98888-7777' }, codigo: '12345678', nome: 'Maria Silva', destVaga: true, vagaTexto: 'Atendente', destBanco: false, areaBanco: '' });
  check('T5 Modalidade B com número → segue no número DA EMPRESA', b && b.numero === '5511988887777', JSON.stringify(b));
  const bSem = M({ link: { modalidade: 'B', whatsapp: '' }, codigo: '12345678', nome: 'Maria Silva', destVaga: true, vagaTexto: 'Atendente', destBanco: false, areaBanco: '' });
  check('T6 Modalidade B sem número → reserva cai no padrão OFICIAL', bSem && bSem.numero === OFICIAL, JSON.stringify(bSem));
  const a = M({ link: { modalidade: 'A', whatsapp: '(11) 90000-0000' }, codigo: '12345678', nome: 'Maria Silva', destVaga: true, vagaTexto: 'Atendente', destBanco: false, areaBanco: '' });
  check('T7 Modalidade A → continua SEM botão (null)', a === null, JSON.stringify(a));
}

/* ---------- código-fonte: reversão concluída (Etapa 106) ---------- */
{
  const src = fs.readFileSync(new URL('../api/participante.js', import.meta.url), 'utf8');
  check('T8 a constante OFICIAL (7806) continua definida', src.includes(`const WHATS_OFICIAL_DIGITOS = '${OFICIAL}'`));
  check('T9 a constante da CAMPANHA foi APOSENTADA (sem definição, sem uso e sem o 7370 como destino no código)', !src.includes('const WHATS_CAMPANHA_DIGITOS') && !src.includes('= WHATS_CAMPANHA_DIGITOS') && !src.includes(`'${CAMPANHA}'`));
  check('T10 montarWhatsFinal usa o OFICIAL e os marcadores [CAMPANHA-7370] sumiram', src.includes('let numero = WHATS_OFICIAL_DIGITOS') && !src.includes('[CAMPANHA-7370]'));
}

/* ---------- páginas ---------- */
{
  const htmlPart = fs.readFileSync(new URL('../participante/index.html', import.meta.url), 'utf8');
  check('T11 Área: o botão aponta pro wa.me do OFICIAL', htmlPart.includes(`https://wa.me/${OFICIAL}?text=`));
  check('T12 Área: a exibição é (11) 2450-7806', htmlPart.includes('Falar no WhatsApp (11) 2450-7806'));
  check('T13 Área: NENHUM link wa.me pro número da campanha (7370) restou na página', !htmlPart.includes(`wa.me/${CAMPANHA}`));
  const htmlProf = fs.readFileSync(new URL('../desafios/profissoes.html', import.meta.url), 'utf8');
  check('T14 a página do Desafio não tem número fixo (o botão vem da API)', !htmlProf.includes(`wa.me/${CAMPANHA}`) && !htmlProf.includes(`wa.me/${OFICIAL}`));
}

console.log(`\n${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
