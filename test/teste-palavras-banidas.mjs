// Guarda permanente (regra do Augusto): as páginas PÚBLICAS nunca
// podem conter palavras da família de "jogo" (jogo, jogar, joguinho,
// jogue, jogada...) — para o público é sempre desafio, brincadeira e
// participar. Este teste varre os arquivos das páginas públicas e
// FALHA se qualquer ocorrência voltar. (Em 22 dez 2026 o Augusto viu
// "jogar" ao vivo na página do Desafio e mandou tirar tudo.)
// Rode: node test/teste-palavras-banidas.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
// jogo(s), joga(r/ndo/da/dor...), jogue, joguinho — qualquer caso.
const BANIDA = /jog(?:o|a|ue|uinho)/i;

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}
function varrer(rotulo, arquivo) {
  const linhas = fs.readFileSync(arquivo, 'utf8').split('\n');
  const achados = [];
  linhas.forEach((l, i) => { if (BANIDA.test(l)) achados.push(`linha ${i + 1}: ${l.trim().slice(0, 120)}`); });
  check(`${rotulo}: nenhuma palavra da família de "jogo"`, achados.length === 0, achados.join(' || '));
}

// Página da Área do Participante (a cópia do pacote é a servida).
varrer('participante/index.html', path.join(aqui, '..', 'participante', 'index.html'));

// Página do Desafio das Profissões: no layout do repositório fica em
// desafios/; na árvore de trabalho, na cópia canônica da última
// subida. Varre TODAS as cópias encontradas — e FALHA se não achar
// nenhuma (a guarda não pode ficar vazia sem querer).
const candidatos = [
  path.join(aqui, '..', 'desafios', 'profissoes.html'),
  path.join(aqui, '..', '..', 'subida-fluxo-novo-22dez', 'work', 'profissoes.html'),
].filter((p) => fs.existsSync(p));
check('profissoes.html localizado para a varredura', candidatos.length > 0, 'nenhum candidato existe');
for (const c of candidatos) varrer('desafios/profissoes.html', c);

console.log(`\n== teste-palavras-banidas: ${pass} PASS, ${fail} FAIL ==`);
process.exit(fail ? 1 : 0);
