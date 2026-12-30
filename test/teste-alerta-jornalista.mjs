// Guarda da LEVA DO ALERTA DO JORNALISTA (Augusto + Fábio, 22 dez
// 2026, 10:37 + refino das 10:40):
//  1) o envio NÃO sai sem nome completo e sem ÁREA — nos dois
//     destinos (a prova de servidor mora no teste-fluxo-novo-envio,
//     seções 6/7/7b; aqui ficam as travas de PÁGINA);
//  2) área em TEXTO LIVRE: o seletor tem o botão "usar o que
//     eu digitei" — fora da lista também vale;
//  3) a lista de áreas é RICA (685) e cobre o que eles nomearam
//     (aeronáutica, telemarketing, engenharia, garçom/gastronomia…);
//  4) REGRA NOVA das participações: 2 por nível (Fácil, Médio,
//     Desafiador) = 6 por envio, vale a melhor pontuação — o texto do
//     direito está nas DUAS páginas e a página do Desafio deposita a
//     dificuldade escolhida;
//  5) o PAINEL mostra o uso ("usou X de 6 — Fácil a · Médio b ·
//     Desafiador c") e a área da vaga (inclusive a livre).
// Rode: node test/teste-alerta-jornalista.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const ler = (rel) => fs.readFileSync(path.join(aqui, '..', rel), 'utf8');
const participante = ler('participante/index.html');
const profissoes = ler('desafios/profissoes.html');
const painel = ler('painel/index.html');
const apiPart = ler('api/participante.js');

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}

// 1+2) seletores e área livre
check('página do envio: seletor de área ÚNICO (ENVIO EXPRESS, 29 dez — o da vaga foi fundido no único)',
  participante.includes('id="env-area-busca"') && participante.includes('id="env-area"') && !participante.includes('id="env-area-vaga"'));
check('página do envio: botão de ÁREA LIVRE no seletor único',
  participante.includes('id="env-area-livre"') && !participante.includes('id="env-area-vaga-livre"'));
check('página do envio: montarSeletorArea liga o seletor único com área livre',
  participante.includes("montarSeletorArea('env-area-busca', 'env-area', 'env-area-livre'") &&
  !participante.includes("montarSeletorArea('env-area-vaga-busca'"));
check('página do envio: concluir viaja com a área da vaga (destinos.vaga.area)',
  participante.includes('destinos.vaga = { texto, origem:') && participante.includes('area: areaUnica')); // ENVIO EXPRESS: a área única viaja nos dois destinos
check('página do envio: mensagens das travas ("Falta escolher a sua área" / "nome completo, igual ao do currículo")',
  participante.includes('Falta escolher a sua área') && participante.includes('Precisamos do seu nome completo, igual ao do currículo'));
check('servidor: mensagens das travas idem (área da vaga + nome completo)',
  apiPart.includes('Falta escolher a sua área — a área da vaga é obrigatória') &&
  apiPart.includes('Precisamos do seu nome completo, igual ao do currículo'));

// 3) lista rica — cobertura do que foi nomeado no alerta
const m = participante.match(/const AREAS_ENVIO = \[([^\]]*)\];/);
const AREAS = m ? eval('[' + m[1] + ']') : [];
check(`lista de áreas com 685 itens (atual: ${AREAS.length})`, AREAS.length === 685);
for (const nomeada of ['Piloto de Avião', 'Controlador de Tráfego Aéreo', 'Mecânico de Aeronaves',
  'Operador de Telemarketing', 'Engenheiro Civil', 'Engenheiro Mecânico', 'Técnico em Segurança do Trabalho',
  'Garçom', 'Chapeiro', 'Auxiliar Administrativo', 'Vendas', 'Atendimento e Call Center', 'Administração']) {
  check(`lista cobre: ${nomeada}`, AREAS.includes(nomeada));
}

// 4) regra nova das participações
const FRASE_DIREITO = 'Você tem direito a 6 participações neste envio: 2 no Fácil, 2 no Médio e 2 no Desafiador — vale a sua melhor pontuação';
check('convite (sem resultado): a frase do direito às 6 participações, nas palavras combinadas', participante.includes(FRASE_DIREITO));
check('convite (com resultado): a frase do direito às 6 participações também', (participante.match(/6 participações neste envio/g) || []).length >= 2);
check('página do Desafio: o cartão inicial comunica as 6 participações (2 por nível)',
  profissoes.includes('ganha 6 participações') && profissoes.includes('2 no Fácil, 2 no Médio e 2 no Desafiador'));
check('página do Desafio: o depósito do resultado manda a dificuldade escolhida',
  profissoes.includes('dificuldade: alvo === "main"'));
check('servidor: a trava por DIA morreu (sem ja-enviou-com-teste-hoje e sem chave diateste na conclusão)',
  !apiPart.includes('ja-enviou-com-teste-hoje') && !apiPart.includes('chaveTrava'));
check('servidor: o uso por nível é gravado no registro (tentativasUso)',
  apiPart.includes('usoTentativas') && apiPart.includes('p.tentativasUso = usoTentativas'));
check('página do envio: a lista de resultados do aparelho guarda até 6 tokens (2 por nível)',
  participante.includes('lista.slice(-6)'));
check('nenhuma página promete a regra antiga (sem "até 2 testes" / "Não tem terceira")',
  !participante.includes('até 2 testes') && !profissoes.includes('até 2 testes') && !participante.includes('Não tem terceira'));

// 5) painel: uso das participações + área da vaga/livre
check('painel: o cartão mostra "usou X de 6 — Fácil · Médio · Desafiador"',
  painel.includes('usou ${esc(p.tentativasUso.total)} de 6') && painel.includes('Fácil ${esc(p.tentativasUso.facil)}') && painel.includes('Desafiador ${esc(p.tentativasUso.desafiador)}'));
check('painel: o destino da vaga mostra a ÁREA da vaga (cv.areaVaga)',
  painel.includes('cv.areaVaga'));

console.log(`\n== teste-alerta-jornalista: ${pass} PASS, ${fail} FAIL ==`);
process.exit(fail ? 1 : 0);
