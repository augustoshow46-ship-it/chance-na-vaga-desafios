// Guarda da LISTA DE ÁREAS/FUNÇÕES do seletor de envio (AREAS_ENVIO,
// participante/index.html) — enriquecida por ordem do Augusto em
// 22 dez 2026 (02:40): de 60 para 398 itens cobrindo todos os setores;
// e de novo em 22 dez 2026 (10:37, alerta do Augusto + Fábio): 398 →
// 685, cobrindo ainda mais setores e funções do mercado brasileiro.
// Regras permanentes:
//  - os 60 valores ORIGINAIS continuam presentes, EXATOS (cadastros já
//    gravados com esses valores precisam continuar reconhecíveis);
//  - 600–750 itens, sem duplicatas (comparando sem acento/caixa);
//  - ordem alfabética (pt-BR), com 'Geral / Outra área' fixo no fim;
//  - cada item com até 80 caracteres (o servidor corta a área em 80);
//  - nenhuma palavra banida (família de "jogo", "prioridade").
// Rode: node test/teste-lista-areas.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(aqui, '..', 'participante', 'index.html'), 'utf8');

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}

const m = html.match(/const AREAS_ENVIO = \[([^\]]*)\];/);
check('AREAS_ENVIO localizado na página', Boolean(m));
const AREAS = m ? eval('[' + m[1] + ']') : [];

const LEGADO = ['Vendas','Cobrança e Negociação','Atendimento e Call Center','Administração','Recepção','Aviação e Aeroportos','Primeiro Emprego','Babá','Cuidador de Idosos','Suporte Técnico / TI','Desenvolvedor / Programador','Dados e Big Data','Segurança da Informação','Inteligência Artificial','Financeiro','Digitador(a) / Digitação','Pesquisador','Jornalismo','Motorista de Diretoria','Segurança','Porteiro','Auxiliar de Limpeza','Logística e Estoque','Motorista e Entregas','Cozinha e Alimentação','Construção Civil','Beleza e Estética','Saúde','Representante Comercial','CEO / Direção Executiva','Recursos Humanos','Departamento Pessoal','Tesouraria','Internet','Home Office','Turismo','Produção / Indústria','Operador de Caixa','Frentista','Manutenção e Reparos','Atendente de Loja / Repositor','Supermercado e Atacado','Farmácia e Drogaria','Restaurante e Bar','Educação e Ensino','Trabalho Doméstico','Agro e Campo','Mecânica e Oficina','Costura e Confecção','Pet e Veterinária','Condomínio e Zeladoria','Imobiliário','Contabilidade','Hotelaria e Hospedagem','Eventos e Fotografia','Energia e Climatização','Compras e Suprimentos','Transporte Coletivo','Jardinagem e Paisagismo','Geral / Outra área'];

check(`total entre 600 e 750 (atual: ${AREAS.length})`, AREAS.length >= 600 && AREAS.length <= 750);
const faltando = LEGADO.filter((x) => !AREAS.includes(x));
check('os 60 valores originais estão todos presentes e exatos', faltando.length === 0, faltando.join(' | '));

const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const vistos = new Set(); const dups = [];
for (const a of AREAS) { const k = norm(a); if (vistos.has(k)) dups.push(a); vistos.add(k); }
check('sem duplicatas (sem acento/caixa)', dups.length === 0, dups.join(' | '));

const coll = new Intl.Collator('pt-BR', { sensitivity: 'base' });
const corpo = AREAS.slice(0, -1);
let foraDeOrdem = '';
for (let i = 1; i < corpo.length; i++) if (coll.compare(corpo[i - 1], corpo[i]) > 0) { foraDeOrdem = `${corpo[i - 1]} > ${corpo[i]}`; break; }
check('ordem alfabética (pt-BR)', foraDeOrdem === '', foraDeOrdem);
check("'Geral / Outra área' é o último item", AREAS[AREAS.length - 1] === 'Geral / Outra área');
check('todos os itens com 1–80 caracteres', AREAS.every((a) => a.length >= 1 && a.length <= 80));
check('nenhuma palavra banida', AREAS.every((a) => !/jog(?:o|a|ue|uinho)/i.test(a) && !/prioridade/i.test(a)));

console.log(`\n== teste-lista-areas: ${pass} PASS, ${fail} FAIL ==`);
process.exit(fail ? 1 : 0);
