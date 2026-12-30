// Teste do ÍCONE INSTALÁVEL DO PAINEL DO RECRUTADOR — ETAPA 59
// (26 dez 2026). Pedido do Augusto: criar o acesso/ícone do PAINEL
// no celular sem digitar nada — e o botão fica DEPOIS do login
// ("só eu né"): quem não entra no painel nem vê o botão.
// O teste trava:
//   1. O manifesto do painel existe, é JSON válido, com name/
//      short_name/start_url/scope/display/cores da casa e os 3
//      ícones declarados (pasta própria painel/icones/).
//   2. Os arquivos de ícone existem nos tamanhos certos; o da Apple
//      é 180x180 ACHATADO (RGB, sem alfa).
//   3. O <head> do painel ganhou manifesto, theme-color,
//      apple-touch-icon e as metas de aplicativo — uma vez cada.
//   4. O botão existe UMA vez, com o texto certo, DENTRO de
//      #tela-painel (área logada) e FORA da tela de login; a
//      instrução curta mora no mesmo bloco, sem promessa de
//      notificação.
//   5. DIFF ESTRUTURAL: removidos os 3 acréscimos, o arquivo volta
//      BYTE A BYTE ao painel-ANTES.html (backup da etapa) — nada de
//      login/senha/sessão mudou.
//   6. O script trata beforeinstallprompt, appinstalled e o modo
//      standalone (o bloco some quando já instalado).
//   7. No navegador (390px): na tela de login o botão NÃO aparece;
//      com a área logada aberta ele aparece; o toque sem prompt
//      nativo mostra a instrução; com display-mode standalone
//      simulado, o bloco some.
// Rode: node test/teste-icone-painel.mjs
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(aqui, '..');
const ARQ = path.join(RAIZ, 'painel', 'index.html');
const ANTES = path.join(RAIZ, '..', 'subida-icone-painel-26dez', 'painel-ANTES.html');
const html = fs.readFileSync(ARQ, 'utf8');
let pass = 0, fail = 0;
const ok = (c, nome, extra = '') => { if (c) { pass++; console.log('PASS', nome); } else { fail++; console.log('FAIL', nome, extra); } };
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const conta = (s, t) => s.split(t).length - 1;

// ---------- 1) manifesto ----------
const manPath = path.join(RAIZ, 'painel', 'manifest.webmanifest');
ok(fs.existsSync(manPath), 'P1: painel/manifest.webmanifest existe');
let man = null;
try { man = JSON.parse(fs.readFileSync(manPath, 'utf8')); } catch (e) { /* falha abaixo */ }
ok(!!man, 'P2: manifesto é JSON válido');
if (man) {
  ok(man.name === 'Painel do Recrutador — Chance na Vaga', 'P3: name do manifesto');
  ok(man.short_name === 'Painel CNV', 'P4: short_name do manifesto');
  ok(man.start_url === '/painel/', 'P5: start_url é o painel');
  ok(man.scope === '/painel/', 'P6: scope é /painel/');
  ok(man.display === 'standalone', 'P7: display standalone');
  ok(man.background_color === '#102D50' && man.theme_color === '#102D50', 'P8: cores do manifesto no azul da casa #102D50');
  ok(Array.isArray(man.icons) && man.icons.length === 3, 'P9: 3 ícones declarados');
}

// ---------- 2) arquivos de ícone ----------
function pngInfo(p) {
  const b = fs.readFileSync(p);
  if (b.length < 33 || b.toString('ascii', 1, 4) !== 'PNG') return null;
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), colorType: b[25] };
}
const ic = (n) => path.join(RAIZ, 'painel', 'icones', n);
const i192 = pngInfo(ic('icone-192.png'));
const i512 = pngInfo(ic('icone-512.png'));
const iMask = pngInfo(ic('icone-maskable-512.png'));
const iApple = pngInfo(ic('apple-touch-icon-180.png'));
ok(i192 && i192.w === 192 && i192.h === 192, 'P10: icone-192.png é PNG 192x192');
ok(i512 && i512.w === 512 && i512.h === 512, 'P11: icone-512.png é PNG 512x512');
ok(iMask && iMask.w === 512 && iMask.h === 512, 'P12: icone-maskable-512.png é PNG 512x512');
ok(iApple && iApple.w === 180 && iApple.h === 180, 'P13: apple-touch-icon-180.png é PNG 180x180');
ok(iApple && iApple.colorType === 2, 'P14: ícone da Apple achatado (RGB, sem alfa)', iApple ? 'colorType=' + iApple.colorType : 'sem arquivo');
if (man) {
  for (const decl of man.icons) {
    ok(fs.existsSync(path.join(RAIZ, decl.src.replace(/^\//, ''))), 'P15: arquivo do ícone declarado existe: ' + decl.src);
  }
  const mask = man.icons.find((x) => x.purpose === 'maskable');
  ok(!!mask && mask.src.endsWith('icone-maskable-512.png'), 'P16: ícone maskable declarado com purpose maskable');
  ok(man.icons.every((x) => x.src.startsWith('/painel/icones/')), 'P17: ícones do painel na pasta própria (não os da Maga)');
}

// ---------- 3) head ----------
ok(conta(html, '<link rel="manifest" href="/painel/manifest.webmanifest" />') === 1, 'P18: link do manifesto uma vez no head');
ok(conta(html, '<meta name="theme-color" content="#102D50" />') === 1, 'P19: theme-color #102D50 uma vez');
ok(conta(html, '<link rel="apple-touch-icon" sizes="180x180" href="/painel/icones/apple-touch-icon-180.png" />') === 1, 'P20: apple-touch-icon do painel (180) uma vez');
ok(conta(html, '<meta name="mobile-web-app-capable" content="yes" />') === 1, 'P21: meta mobile-web-app-capable');
ok(conta(html, '<meta name="apple-mobile-web-app-capable" content="yes" />') === 1, 'P22: meta apple-mobile-web-app-capable');
ok(conta(html, '<meta name="apple-mobile-web-app-title" content="Painel CNV" />') === 1, 'P23: meta apple-mobile-web-app-title');
const iHead = html.indexOf('<link rel="manifest"');
ok(iHead > -1 && iHead < html.indexOf('</head>'), 'P24: acréscimos dentro do <head>');

// ---------- 4) botão SÓ na área logada ----------
ok(conta(html, 'id="btnInstalarPainel"') === 1, 'P25: botão de instalar do painel existe uma vez');
ok(html.includes('📲 Instalar o Painel na tela do celular'), 'P26: texto do botão');
const iLogin = html.indexOf('<section id="tela-login"');
const iLoginFim = html.indexOf('</section>', iLogin);
const iPainel = html.indexOf('<section id="tela-painel"');
const iBtn = html.indexOf('id="btnInstalarPainel"');
const iDiretoria = html.indexOf('id="diretoria-box"');
const secaoLogin = html.slice(iLogin, iLoginFim);
ok(!secaoLogin.includes('btnInstalarPainel') && !secaoLogin.includes('instalar-painel-box') && !secaoLogin.includes('cardInstalarPainel'), 'P27: NADA do instalar dentro da tela de login');
ok(iPainel > -1 && iPainel < iBtn && iBtn < iDiretoria, 'P28: botão DENTRO de #tela-painel, no topo da área logada (antes da diretoria)');
ok(html.includes('<style id="icone-painel-css">') && html.includes('.btn-instalar-painel'), 'P29: CSS do botão presente');
const iBloco = html.indexOf('id="cardInstalarPainel"');
const bloco = html.slice(iBloco, html.indexOf('</div>', iBloco));
ok(bloco.includes('Compartilhar') && bloco.includes('Adicionar à Tela de Início'), 'P30: instrução do iPhone no bloco');
ok(bloco.includes('Instalar aplicativo') && bloco.includes('Adicionar à tela inicial'), 'P31: instrução do Android no bloco');
ok(!/notifica/i.test(bloco), 'P32: bloco NÃO promete notificação no ícone');
ok(bloco.includes('Computador (Chrome ou Edge)') && bloco.includes('barra de endereços'), 'P32b: instrução do computador no bloco (checagem geral 29 dez 2026)');

// ---------- 5) diff estrutural: nada de login/sessão mudou ----------
ok(fs.existsSync(ANTES), 'P33: backup painel-ANTES.html da etapa existe');
if (fs.existsSync(ANTES)) {
  const antes = fs.readFileSync(ANTES, 'utf8');
  const inicios = [
    '<link rel="manifest" href="/painel/manifest.webmanifest" />',
    '\n    <!-- ETAPA 59 — ÍCONE INSTALÁVEL DO PAINEL',
    '\n  <script id="icone-painel-js">',
  ];
  const fins = ['</style>\n', '\n    </div>\n', '  </script>\n'];
  let resto = html;
  let localizou = true;
  // ETAPA 85 (29 dez 2026): a telinha (modal) do Instalar do Painel
  // entrou DEPOIS de todas — camada de CSS própria removível; o
  // script icone-painel-js reescrito some inteiro no corte da
  // Etapa 59, como sempre. A prova desfaz a 85 ANTES de todas.
  if (localizou) {
    const desfazer85 = [
      [/<style id="instalar-painel-modal-css">[\s\S]*?<\/style>\n/, ''],
    ];
    for (const [de, para] of desfazer85) {
      if (typeof de === 'string' ? !resto.includes(de) : !de.test(resto)) localizou = false;
      resto = resto.replace(de, para);
    }
  }
  // ETAPA 77 (28 dez 2026): a CORREÇÃO DEFINITIVA DO INÍCIO moveu
  // identificação/instalar/diretoria para DENTRO da folha do Mais
  // (que mora na região da Etapa 62), enxutou o cabeçalho e ligou
  // a saudação no abrirPainel. A prova desfaz a Etapa 77 ANTES de
  // todas — inclusive antes do corte dos acréscimos da Etapa 59
  // logo abaixo, porque o bloco de instalar precisa estar de
  // volta ao lugar e à forma de sempre para o corte localizar:
  // tira a camada de CSS nova, restaura cabeçalho (HTML+CSS),
  // remove o botão Mais das abas, devolve a folha ao formato
  // pós-76, reinsere os blocos originais (identificação, instalar
  // com a casca74, diretoria com a casca74) no topo da área logada
  // e remove as linhas da saudação do abrirPainel. O resto da
  // etapa (aba Início inteira, CSS/JS do Início, script do ícone)
  // some nas remoções de sempre das Etapas 62/59.
  if (localizou) {
    const desfazer77 = [
      [/<style id="inicio-definitivo-css">[\s\S]*?<\/style>\n/, ''],
      ['  <h1>Painel do Recrutador</h1>\n</header>',
       '  <h1>Painel do Recrutador</h1>\n  <p>“O braço direito do recrutador e do RH.”</p>\n  <div class="selo">Chance na Vaga — uma parceria com a LA Brasil · Apoio: Augusto na Mídia</div>\n</header>'],
      ['  /* ETAPA 77 — cabeçalho azul COMPACTO: sem slogan nem textos\n     institucionais na abertura (ordem do Augusto em 28 dez 2026). */\n  header{background:linear-gradient(135deg,var(--azul),var(--azul2));color:#fff;padding:10px 16px;text-align:center}\n  header h1{margin:0;font-size:21px}',
       '  header{background:linear-gradient(135deg,var(--azul),var(--azul2));color:#fff;padding:22px 16px;text-align:center}\n  header h1{margin:0 0 4px;font-size:26px}\n  header p{margin:0;font-size:16px;color:#ffe9a8}\n  .selo{margin-top:8px;font-size:13px;color:#dbe9ff}'],
      ['@media (max-width:560px){ header h1{font-size:19px} }', '@media (max-width:560px){ header h1{font-size:22px} }'],
      ['\n      <button id="aba-mais-btn" type="button">☰ Mais</button>', ''],
      [/    <div id="nav-mais-folha" role="dialog" aria-label="Menu Mais do painel">[\s\S]*?\n    <\/div>\n(    <!-- \/ETAPA 62 — INÍCIO -->)/,
       '    <div id="nav-mais-folha" role="dialog" aria-label="Demais áreas do painel">\n      <div class="nav-mais-caixa">\n        <div class="nav-mais-topo"><strong>☰ Demais áreas</strong><button type="button" id="nav-mais-fechar">✖ Fechar</button></div>\n        <div id="nav-mais-lista"></div>\n      </div>\n    </div>\n$1'],
      ['    <!-- ETAPA 77 — identificação do usuário, instalação do app e\n         nível diretoria SAÍRAM do topo do painel: moram agora na\n         folha do menu MAIS (ver #mais-conta, dentro de\n         #nav-mais-folha), respeitando as permissões de sempre —\n         a diretoria só aparece para quem tem a segunda senha e o\n         instalar some quando o app já está instalado. -->',
       `    <div class="cartao topo-user">
      <div><strong id="quem"></strong><div class="muted" id="quem-empresa"></div></div>
      <div class="linha" style="flex:0 0 auto">
        <button id="btn-editar-ident" class="cinza fixo">Editar minha identificação</button>
        <button id="btn-sair" class="cinza fixo">Sair</button>
      </div>
    </div>

    <!-- ETAPA 59 — ÍCONE INSTALÁVEL DO PAINEL (pedido do Augusto em
         26 dez 2026): este bloco mora DENTRO de #tela-painel, que
         nasce escondido — só aparece DEPOIS do login. Quem não tem
         acesso ao painel nem vê o botão. -->
    <!-- colchete74:instalar -->
<div class="x-colchete" data-colchete74="instalar">
<button class="x-colchete-btn" type="button" aria-expanded="false">📲 Instalar o Painel no celular <span class="col-seta">▾</span></button>
<div class="x-colchete-corpo">
<div class="cartao" id="instalar-painel-box" style="padding:12px 18px">
      <button type="button" class="btn-instalar-painel" id="btnInstalarPainel">📲 Instalar o Painel na tela do celular</button>
      <div id="cardInstalarPainel" class="escondido">
        <p style="margin:0 0 6px"><strong>Deixe o Painel a um toque, sem digitar o endereço:</strong></p>
        <p class="muted" style="margin:0 0 6px">📱 <strong>Android (pelo Chrome):</strong> toque no menu <strong>⋮</strong> do navegador e depois em <strong>“Instalar aplicativo”</strong> ou <strong>“Adicionar à tela inicial”</strong>. Confirme: o ícone do Painel aparece na sua tela.</p>
        <p class="muted" style="margin:0">🍎 <strong>iPhone (pelo Safari):</strong> toque em <strong>Compartilhar</strong> (o quadradinho com a setinha para cima) e depois em <strong>“Adicionar à Tela de Início”</strong> → <strong>Adicionar</strong>. O ícone do Painel aparece na sua tela.</p>
      </div>
    </div>
</div>
</div>
<!-- /colchete74:instalar -->

    <!-- NÍVEL DIRETORIA: aparece só para quem tem segunda senha cadastrada.
         Travado: pede a segunda senha. Desbloqueado: avisa que importar e
         excluir estão liberados nesta sessão. -->
    <div class="cartao escondido" id="diretoria-box">
      <!-- colchete74:dir -->
<div class="x-colchete" data-colchete74="dir">
<button class="x-colchete-btn" type="button" aria-expanded="false"><span class="x-dir-manchete">🔒 Nível diretoria</span> <span class="col-seta">▾</span></button>
<div class="x-colchete-corpo">
<div id="dir-travado">
        <strong>🔒 Nível diretoria</strong>
        <p class="muted">Você tem uma <strong>segunda senha de diretoria</strong> cadastrada. Desbloqueie para <strong>importar</strong> e <strong>excluir</strong> nesta sessão.</p>
        <div class="linha">
          <input id="dir-senha2" type="password" inputmode="numeric" autocomplete="off" maxlength="8" placeholder="Segunda senha (8 dígitos)" />
          <button id="btn-diretoria" class="dourado fixo">Desbloquear</button>
        </div>
        <div id="dir-erro"></div>
      </div>
      <div id="dir-livre" class="escondido">
        <strong>🔓 Nível diretoria desbloqueado nesta sessão</strong>
        <p class="muted">Importar e excluir estão liberados para você. Ao sair e entrar de novo, o desbloqueio precisa ser refeito.</p>
      </div>
</div>
</div>
<!-- /colchete74:dir -->
    </div>`],
      ['  // ETAPA 77: a saudação enxuta da abertura ("Olá, <nome>!" +\n  // empresa) lê os mesmos dados da identificação.\n  const olaNome77 = $(\'inicio-ola-nome\');\n  if (olaNome77) { const pn77 = String(me.ident.nome || \'\').trim().split(/\\s+/)[0]; olaNome77.textContent = pn77 ? `Olá, ${pn77}!` : \'Olá!\'; }\n  const olaEmp77 = $(\'inicio-ola-empresa\');\n  if (olaEmp77) olaEmp77.textContent = me.ident.nomeFantasia || \'\';\n', ''],
    ];
    for (const [de, para] of desfazer77) {
      if (typeof de === 'string' ? !resto.includes(de) : !de.test(resto)) localizou = false;
      resto = resto.replace(de, para);
    }
  }
  for (let i = 0; i < inicios.length; i++) {
    const a = resto.indexOf(inicios[i]);
    const b = a < 0 ? -1 : resto.indexOf(fins[i], a);
    if (a < 0 || b < 0) { localizou = false; break; }
    resto = resto.slice(0, a) + resto.slice(b + fins[i].length);
  }
  ok(localizou, 'P34: os 3 acréscimos localizados para a prova de aditividade');
  // ETAPA 76 (28 dez 2026): o INÍCIO CURTO (nova ordem da aba
  // Início, Perto/Lote como colchetes inteiros, textos do herói/
  // fila/módulos em colchetes74 novos) NÃO precisa de desfazer
  // próprio nesta prova: TODAS as mudanças moram DENTRO da região
  // da Etapa 62 (removida inteira pelo desfazer62) ou dentro do
  // script autoupdate-js (removido inteiro pelo desfazer75 — a
  // troca de VERSAO_PAINEL 74.1 -> 76.1 vai junto). Os colchetes74
  // novos seguem o formato exato que o desfazer74 desembrulha por
  // regex genérica antes de a região sumir.
  // ETAPA 75 (28 dez 2026): a ATUALIZAÇÃO AUTOMÁTICA DO PAINEL
  // entrou DEPOIS da Etapa 74 — é um script próprio no fim do
  // corpo (autoupdate-js) e mais nada na página. A prova desfaz
  // TAMBÉM a Etapa 75 — ANTES de todas (roda primeiro que o
  // desfazer74): remove o script inteiro e o arquivo
  // painel/versao.json não mora na página, não entra nesta prova.
  if (localizou) {
    const desfazer75 = [
      [/\n<script id="autoupdate-js">[\s\S]*?<\/script>/, ''],
    ];
    for (const [de, para] of desfazer75) {
      if (typeof de === 'string' ? !resto.includes(de) : !de.test(resto)) localizou = false;
      resto = resto.replace(de, para);
    }
  }
  // ETAPA 74 (28 dez 2026): os COLCHETES NO PAINEL INTEIRO entraram
  // DEPOIS da Etapa 73. A prova desfaz TAMBÉM a Etapa 74 — ANTES de
  // todas (roda primeiro que o desfazer73): tira a camada de CSS
  // nova e o script próprio no fim do corpo, e remove por regex
  // GENÉRICA a casca de cada colchete74 (marcador de abertura →
  // manchete/botão → corpo abre … corpo fecha → marcador de
  // fechamento), RESTAURANDO o conteúdo original que ficou INTOCADO
  // dentro do corpo. Para Instalar e Diretoria, onde a casca envolve
  // elementos com id que já existiam (#instalar-painel-box,
  // #dir-travado/#dir-livre), vale o mesmo princípio: só a casca
  // sai. (As 3 linhas novas do script da Etapa 59 — a casca74 que
  // esconde o colchete inteiro em standalone/appinstalled — somem
  // junto com o script inteiro na remoção dos acréscimos acima.)
  if (localizou) {
    const desfazer74 = [
      [/<style>\n\/\* ETAPA 74 — CSS DOS COLCHETES GERAIS[\s\S]*?<\/style>\n/, ''],
      [/\n<script>\n\/\* ETAPA 74 — COLCHETES NO PAINEL INTEIRO[\s\S]*?\n<\/script>/, ''],
      // Adição do Augusto à Etapa 74 ("e o botão voltar em tudo"):
      // a pílula de voltar no topo de cada aba é uma linha única e
      // removível — o CSS e a fiação dela moram nas camadas da
      // Etapa 74 removidas acima (CSS genérico e script próprio).
      [/[ \t]*<button type="button" class="btn-voltar-aba" data-voltar74>⬆ Voltar ao painel principal<\/button>\n/g, ''],
      [/<!-- colchete74:[a-z0-9-]+ -->\s*<div class="x-colchete[^"]*" data-colchete74="[^"]*">\s*<button class="x-colchete-btn"[^>]*>[\s\S]*?<\/button>\s*<div class="x-colchete-corpo">\n?/g, ''],
      [/\n?<\/div>\n<\/div>\n<!-- \/colchete74:[a-z0-9-]+ -->/g, ''],
    ];
    for (const [de, para] of desfazer74) {
      if (typeof de === 'string' ? !resto.includes(de) : !de.test(resto)) localizou = false;
      resto = resto.replace(de, para);
    }
  }
  // ETAPA 73 (28 dez 2026): os COLCHETES DA ABA CONSULTAR entraram
  // DEPOIS da Etapa 71 (e da 72, que mora dentro da camada da
  // Etapa 62 e some com ela). A prova desfaz TAMBÉM a Etapa 73 —
  // PRIMEIRO de todas: tira a camada de CSS nova, desfaz as duas
  // molduras de colchete da Consultar (a manchete volta a ser o
  // h2 de sempre, os fechamentos voltam ao lugar) e remove o
  // script próprio no fim do corpo. As 3 linhas que a busca do
  // Início ganhou (abrir o colchete certo) somem junto com o
  // script inicio-painel-js no desfazer62.
  if (localizou) {
    const desfazer73 = [
      [/<style id="consulta-colchetes-css">[\s\S]*?<\/style>\n/, ''],
      ['        <div class="cons-colchete" data-colchete-consulta="candidato">\n          <button class="cons-colchete-btn" type="button" aria-expanded="false">🔎 Pesquisar candidato <span class="col-seta">▾</span></button>\n          <div class="cons-colchete-corpo">', '        <h2>🔍 Pesquisar candidato</h2>'],
      ['\n          </div>\n        </div>\n        <div id="consulta-erro"></div>', '\n        <div id="consulta-erro"></div>'],
      ['        <div class="cons-colchete col-verde" data-colchete-consulta="proximidade">\n          <button class="cons-colchete-btn" type="button" aria-expanded="false">📍 Pesquisar por proximidade <span class="col-seta">▾</span></button>\n          <div class="cons-colchete-corpo">', '        <h2>📍 Pesquisar por proximidade</h2>'],
      ['\n          </div>\n        </div>\n        <div id="cep-erro"></div>', '\n        <div id="cep-erro"></div>'],
      [/\n<script>\n\/\* ETAPA 73 — COLCHETES DA ABA CONSULTAR[\s\S]*?\n<\/script>/, ''],
    ];
    for (const [de, para] of desfazer73) {
      if (typeof de === 'string' ? !resto.includes(de) : !de.test(resto)) localizou = false;
      resto = resto.replace(de, para);
    }
  }
  // ETAPA 71 (27 dez 2026): o CONVITE EM LOTE PELO WHATSAPP
  // (seleção + mensagem + rascunhos, com o disparo travado) entrou
  // DEPOIS da Etapa 70. A prova desfaz TAMBÉM a Etapa 71 — PRIMEIRO
  // de todas: tira a camada de CSS, o botão da aba nova, a seção
  // aba-lote inteira, o cartão da chave na Administração e o script
  // próprio. (O destaque do Início some junto com a seção da Etapa
  // 62, dentro da qual ele foi inserido; o servidor não entra nesta
  // prova — é da Etapa 59, só da tela.)
  if (localizou) {
    const desfazer71 = [
      [/<style id="convite-lote-css">[\s\S]*?<\/style>\n/, ''],
      ['\n      <button data-aba="lote" id="aba-lote-btn">📣 Convite em lote</button>', ''],
      [/\n    <!-- ETAPA 71 — ABA CONVITE EM LOTE -->[\s\S]*?<!-- \/ETAPA 71 — ABA CONVITE EM LOTE -->\n/, ''],
      [/\n      <!-- ETAPA 71 — ADMIN LOTE -->[\s\S]*?<!-- \/ETAPA 71 — ADMIN LOTE -->/, ''],
      [/\n  <script id="convite-lote-js">[\s\S]*?<\/script>/, ''],
    ];
    for (const [de, para] of desfazer71) {
      if (typeof de === 'string' ? !resto.includes(de) : !de.test(resto)) localizou = false;
      resto = resto.replace(de, para);
    }
  }
  // ETAPA 70 (27 dez 2026): o DESFECHO DA ENTREVISTA (compareceu /
  // não compareceu / remarcou no histórico cruzado) entrou DEPOIS
  // da Etapa 69. A prova desfaz TAMBÉM a Etapa 70 — PRIMEIRO de
  // todas: tira as tags do desfecho e o bloco dfHtml de consultar(),
  // restaura a linha do ctx do cartão e remove as 2 funções novas.
  // (O servidor não entra nesta prova — é da Etapa 59, só da tela.)
  if (localizou) {
    const desfazer70 = [
      [/    for \(const d of cross\.entrevistaDesfechos \|\| \[\]\) \{[\s\S]*?\n    \}\n(?=    if \(cross\.reservation\))/, ''],
      [/    \/\/ --- Desfecho da entrevista \(27 dez 2026\):[\s\S]*?(?=    \/\/ --- Currículo enviado pela ferramenta)/, ''],
      ['      grupoObsHtml, ncHtml: ncHtml + dfHtml, cvHtml, docsHtml, wppNumero, wppTexto,', '      grupoObsHtml, ncHtml, cvHtml, docsHtml, wppNumero, wppTexto,'],
      [/async function registrarDesfechoEntrevista\(\) \{[\s\S]*?(?=\/\/ ---------- Nível diretoria)/, ''],
    ];
    for (const [de, para] of desfazer70) {
      if (typeof de === 'string' ? !resto.includes(de) : !de.test(resto)) localizou = false;
      resto = resto.replace(de, para);
    }
  }
  // ETAPA 69 (27 dez 2026): o SCORE DO CANDIDATO (bolinha 0–100,
  // Missão 2 do Augusto) entrou DEPOIS da Etapa 68. A prova desfaz
  // TAMBÉM a Etapa 69 — PRIMEIRO de todas, antes das demais: tira a
  // camada de CSS nova e as mini-bolinhas costuradas nas listas do
  // script principal (cartão-resumo, resultados das buscas, CEP,
  // importados e Empresas e Vagas). O resto da etapa some sozinho
  // nas listas seguintes: os helpers e as bolinhas do cartão leve
  // moram DENTRO do bloco da Etapa 64 (removido inteiro), a linha
  // do score em consultar() é restaurada pela troca de região da
  // 64 e a bolinha da fila some com o script da Etapa 62.
  if (localizou) {
    const desfazer69 = [
      [/<style id="score-candidato-css">[\s\S]*?<\/style>\n/, ''],
      ['${esc(p.area || \'—\')}${bolinhaScoreListaHtml(p.scoreCandidato)}', '${esc(p.area || \'—\')}'],
      ['${esc(p.nome || \'Participante\')}${bolinhaScoreListaHtml(p.scoreCandidato)}', '${esc(p.nome || \'Participante\')}'],
      ['${esc((m.dados && m.dados.nome) || \'Currículo importado\')}${bolinhaScoreListaHtml(m.scoreCandidato)}', '${esc((m.dados && m.dados.nome) || \'Currículo importado\')}'],
      ['${esc(m.nome || m.nomeArquivo || \'Candidato\')}${bolinhaScoreListaHtml(m.scoreCandidato)}', '${esc(m.nome || m.nomeArquivo || \'Candidato\')}'],
      ['${esc(d.nome || m.nomeArquivo || \'Currículo importado\')}${bolinhaScoreListaHtml(m.scoreCandidato)}', '${esc(d.nome || m.nomeArquivo || \'Currículo importado\')}'],
      ['${esc(c.nome || \'(nome não identificado)\')}</strong>${bolinhaScoreListaHtml(c.scoreCandidato)}', '${esc(c.nome || \'(nome não identificado)\')}</strong>'],
    ];
    for (const [de, para] of desfazer69) {
      if (typeof de === 'string' ? !resto.includes(de) : !de.test(resto)) localizou = false;
      resto = resto.replace(de, para);
    }
  }
  // ETAPA 68 (27 dez 2026): a BUSCA COMBINADA "Perto da vaga"
  // (CEP + distância + cargo, Missão 1 do Augusto) entrou DEPOIS
  // da Etapa 64. A prova desfaz TAMBÉM a Etapa 68 — PRIMEIRO,
  // antes das demais: tira a camada de CSS e o script novo e
  // restaura o Passo 2 da Consulta, o despacho de buscarPorCep,
  // o círculo do mapa e os microfones de ligarFixos com os bytes
  // exatos de antes da etapa. (O cartão do Início some junto com
  // a seção da Etapa 62, dentro da qual ele foi inserido.)
  if (localizou) {
    const desfazer68 = [
      [/<style id="perto-vaga-css">[\s\S]*?<\/style>\n/, ''],
      [/\n  <script id="perto-vaga-js">[\s\S]*?<\/script>/, ''],
      [`        <p style="margin:16px 0 6px"><strong>Passo 2 (opcional) — Cargo ou profissão</strong></p>
        <p class="muted" style="margin-top:0">Preenchendo o cargo, a busca vira a <strong>combinada</strong>: CEP + distância + cargo juntos (a mesma do cartão <strong>“Perto da vaga”</strong> da tela inicial). Vazio, segue a busca por proximidade de sempre.</p>
        <div class="linha">
          <input id="cep-cargo" autocomplete="off" placeholder="Ex.: recepcionista, agente de cobrança…" />
        </div>
        <p style="margin:16px 0 6px"><strong>Passo 3 — Escolha o raio de moradia do candidato</strong></p>`, '        <p style="margin:16px 0 6px"><strong>Passo 2 — Escolha o raio de moradia do candidato</strong></p>'],
      [`async function buscarPorCep() {
  erro($('cep-erro'), '');
  // ETAPA 68: com o cargo do Passo 2 preenchido, esta busca é a
  // COMBINADA (ação buscarCepCargo: CEP + distância + cargo); sem
  // cargo, é a busca por CEP de sempre, sem mudar nada.
  const cargoCep = $('cep-cargo') ? $('cep-cargo').value.trim() : '';
  if (cargoCep && cargoCep.length < 3) {
    $('cep-resultado').innerHTML = '';
    erro($('cep-erro'), 'Digite o cargo ou a profissão com pelo menos 3 letras — ou apague o campo para buscar só pelo CEP.');
    return;
  }
  $('cep-resultado').innerHTML = '<p class="muted">Buscando candidatos…</p>';
  try {
    if (cargoCep) {
      const r = await api('buscarCepCargo', { cep: $('cep-vaga').value, raioKm: $('cep-raio').value, cargo: cargoCep });
      renderBuscaCepCargo(r, 'cep-resultado', true);
      return;
    }
    const r = await api('buscarPorCep', { cep: $('cep-vaga').value, raioKm: Number($('cep-raio').value) });
    renderBuscaCep(r);`, `async function buscarPorCep() {
  erro($('cep-erro'), '');
  $('cep-resultado').innerHTML = '<p class="muted">Buscando candidatos…</p>';
  try {
    const r = await api('buscarPorCep', { cep: $('cep-vaga').value, raioKm: Number($('cep-raio').value) });
    renderBuscaCep(r);`],
      [`    // ETAPA 68: na busca combinada SEM LIMITE de distância o raio
    // vem null — sem círculo (não há raio para desenhar).
    if (r.raioKm) L.circle(centro, { radius: r.raioKm * 1000, color: '#0b3d91', weight: 1, fillOpacity: 0.05 }).addTo(cepMapa);`, `    L.circle(centro, { radius: r.raioKm * 1000, color: '#0b3d91', weight: 1, fillOpacity: 0.05 }).addTo(cepMapa);`],
      [`      criarMic(document.getElementById('busca-cargo'), 'texto');
      // ETAPA 68: os campos da busca combinada ganham o mesmo
      // microfone (cargo e cargo-da-proximidade por texto; o CEP
      // do cartão do Início por dígitos).
      criarMic(document.getElementById('perto-cargo'), 'texto');
      criarMic(document.getElementById('perto-cep'), 'digitos');
      criarMic(document.getElementById('cep-cargo'), 'texto');`, `      criarMic(document.getElementById('busca-cargo'), 'texto');`],
    ];
    for (const [de, para] of desfazer68) {
      if (typeof de === 'string' ? !resto.includes(de) : !de.test(resto)) localizou = false;
      resto = resto.replace(de, para);
    }
  }
  // ETAPA 64 (26 dez 2026): o CARTÃO LEVE em blocos + o RECADO AO
  // CANDIDATO entraram DEPOIS das Etapas 59/61/62/63. A prova desfaz
  // TAMBÉM a Etapa 64 — PRIMEIRO, antes das demais: tira a camada de
  // CSS e o bloco de funções novas, reinsere a linha da conferência
  // no cvHtml e restaura as TRÊS regiões trocadas (a montagem do
  // cartão em consultar(), cvItemHtml e cartaoImportadoCompleto)
  // com os bytes do backup da etapa (subida-cartao-leve-26dez) — o
  // estado pré-64, já com os acréscimos da 61 dentro, para as listas
  // seguintes desfazerem como sempre.
  if (localizou) {
    const ANTES64 = path.join(RAIZ, '..', 'subida-cartao-leve-26dez', 'painel-ANTES.html');
    if (!fs.existsSync(ANTES64)) localizou = false;
    else {
      const antes64 = fs.readFileSync(ANTES64, 'utf8');
      const desfazer64 = [
        [/<style id="cartao-leve-css">[\s\S]*?<\/style>\n/, ''],
        [/\n\/\/ ================= ETAPA 64[\s\S]*?\(fim\) =================\n/, ''],
        [' — orientar o candidato a tirar.</div>` : \'\'}\n        <p style="margin:8px 0 0"><a class="baixar" target="_blank" rel="noopener" href="/api/panel?action=downloadCurriculo', ' — orientar o candidato a tirar.</div>` : \'\'}\n        ${conferenciaHtml(r.conferenciaCelular)}\n        <p style="margin:8px 0 0"><a class="baixar" target="_blank" rel="noopener" href="/api/panel?action=downloadCurriculo'],
      ];
      for (const [de, para] of desfazer64) {
        if (typeof de === 'string' ? !resto.includes(de) : !de.test(resto)) localizou = false;
        resto = resto.replace(de, para);
      }
      const regiao = (fonte, iniA, fimA) => { const a = fonte.indexOf(iniA); const b = a < 0 ? -1 : fonte.indexOf(fimA, a); return (a < 0 || b < 0) ? null : fonte.slice(a, b); };
      const swaps64 = [
        ["    $('resultado').innerHTML = montarCartaoLeve({", "    $('resultado').innerHTML = `", " + (impConsulta ? `<h3 style=\"margin-top:16px\">"],
        ['function cvItemHtml(m) { return cvItemLeveHtml(m); }', 'function cvItemHtml(m) {', '\nfunction renderCvLista()'],
        ['function cartaoImportadoCompleto(m) { return montarCartaoImportadoLeve(m); }', 'function cartaoImportadoCompleto(m) {', '\nasync function verCartaoImportado'],
      ];
      for (const [novoIni, iniA, fimA] of swaps64) {
        const trechoAntes = regiao(antes64, iniA, fimA);
        const aN = resto.indexOf(novoIni);
        const bN = aN < 0 ? -1 : resto.indexOf(fimA, aN);
        if (!trechoAntes || aN < 0 || bN < 0) { localizou = false; break; }
        resto = resto.slice(0, aN) + trechoAntes + resto.slice(bN);
      }
    }
  }
  // ETAPA 61 (26 dez 2026): o painel ganhou DEPOIS a camada
  // voz-painel (cartão que abre + anotar + microfone). A prova de
  // aditividade da Etapa 59 passa a desfazer TAMBÉM os ajustes da
  // Etapa 61 antes de comparar — a reversibilidade da Etapa 61 em si
  // é provada no teste dela (teste-painel-voz-cartao) e no probe.
  if (localizou) {
    const desfazer61 = [
      [/<style id="voz-painel-css">[\s\S]*?<\/style>\n/, ''],
      [/\n  <script id="voz-painel-js">[\s\S]*?<\/script>\n/, '\n'],
      [/\n\n\/\/ ETAPA 61 — O CARTÃO TEM QUE APARECER[\s\S]*?const BARRA_FECHAR_CARTAO = '[^']*';/, ''],
      ['async function consultarCodigo(codigo) {\n  garantirAbaConsulta();', 'async function consultarCodigo(codigo) {'],
      ['async function consultar() {\n  garantirAbaConsulta();', 'async function consultar() {'],
      ['async function verCartaoImportado(id, codigo) {\n  garantirAbaConsulta();', 'async function verCartaoImportado(id, codigo) {'],
      ['        ${BARRA_FECHAR_CARTAO}\n', ''],
      ['<p style="margin:10px 0"><button type="button" class="btn-anotar-grande">✏️ Anotar sobre o candidato</button></p>\n        ', ''],
      ['\n        <p style="margin:14px 0 0"><button type="button" class="btn-fechar-cartao grande">✖ Fechar cartão</button></p>', ''],
      ["BARRA_FECHAR_CARTAO + '<h3>📥 Currículo importado encontrado</h3>'", "'<h3>📥 Currículo importado encontrado</h3>'"],
      ["BARRA_FECHAR_CARTAO + '<h3>📥 Cartão completo do currículo importado</h3>'", "'<h3>📥 Cartão completo do currículo importado</h3>'"],
    ];
    for (const [de, para] of desfazer61) {
      if (typeof de === 'string' ? !resto.includes(de) : !de.test(resto)) localizou = false;
      resto = resto.replace(de, para);
    }
  }
  // ETAPA 63 (26 dez 2026): a auditoria A–Z corrigiu o id duplicado
  // do Admin (o botão virou aba-admin-btn), ganhou o filtro Banco em
  // Currículos (+ o contador tocável) e o verdinho oficial de 28px.
  // A prova desfaz TAMBÉM a Etapa 63 — ANTES da 62, porque a troca
  // da referência dentro do inicio-painel-js precisa acontecer com
  // o script ainda presente (a 62 o remove inteiro).
  if (localizou) {
    const desfazer63 = [
      ['<button data-aba="admin" id="aba-admin-btn" class="escondido">🛡️ Admin</button>', '<button data-aba="admin" id="aba-admin" class="escondido">🛡️ Admin</button>'],
      ["$('aba-admin-btn').classList.toggle('escondido', me.role !== 'admin');", "$('aba-admin').classList.toggle('escondido', me.role !== 'admin');"],
      ["var abaAdmin = el('aba-admin-btn');", "var abaAdmin = el('aba-admin');"],
      ['\n          <button data-filtro="banco">🗂️ Banco de Oportunidades</button>', ''],
      ["\n    if (cvFiltroAtual === 'banco') return (m.caminhos || []).includes('banco');", ''],
      [/<span class="contador" style="cursor:pointer"[^>]*>Banco de Oportunidades: \$\{c\.banco\} 👆<\/span>/, '<span class="contador">Banco de Oportunidades: ${c.banco}</span>'],
      [/M17\.472 14\.382[\s\S]*?8\.413Z/, 'M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z'],
      ['.wa-icone svg{width:28px;height:28px;fill:#25D366}', '.wa-icone svg{width:20px;height:20px;fill:#25D366}'],
      ['.wa-icone{display:inline-flex;vertical-align:-8px;margin-left:6px;line-height:0}', '.wa-icone{display:inline-flex;vertical-align:-4px;margin-left:5px;line-height:0}'],
      ['// ÍCONE VERDINHO DO WHATSAPP — glifo OFICIAL do WhatsApp (balão\n// com telefone) e MAIOR (28px), correção da Etapa 63 (26 dez\n// 2026, pedido dele às 13:43): o desenho anterior era um fone\n// genérico de 20px — "uma coisinha verdinha, pequenininha, bem\n// sumida", nas palavras dele; ele não reconhecia o WhatsApp.\n', ''],
    ];
    for (const [de, para] of desfazer63) {
      if (typeof de === 'string' ? !resto.includes(de) : !de.test(resto)) localizou = false;
      resto = resto.replace(de, para);
    }
  }
  // ETAPA 62 (26 dez 2026): a TELA INICIAL do painel (aba Início,
  // contadores, fila, grade e o script inicio-painel-js) entrou
  // DEPOIS das Etapas 59/61. A prova de aditividade desfaz TAMBÉM a
  // Etapa 62 — inclusive as 2 trocas de classe do default (a aba
  // Início nasce ativa e a consulta nasce escondida) — antes de
  // comparar com o backup de antes da Etapa 59.
  if (localizou) {
    const desfazer62 = [
      [/<style id="inicio-painel-css">[\s\S]*?<\/style>\n/, ''],
      [/    <!-- ETAPA 62 — INÍCIO:[\s\S]*?<!-- \/ETAPA 62 — INÍCIO -->\n\n/, ''],
      ['\n      <button data-aba="inicio" id="aba-inicio-btn" class="ativa">🏠 Início</button>', ''],
      ['<button data-aba="consulta">🔎 Consultar</button>', '<button data-aba="consulta" class="ativa">🔎 Consultar</button>'],
      ['<div id="aba-consulta" class="escondido">', '<div id="aba-consulta">'],
      [/\n  <script id="inicio-painel-js">[\s\S]*?<\/script>\n/, '\n'],
    ];
    for (const [de, para] of desfazer62) {
      if (typeof de === 'string' ? !resto.includes(de) : !de.test(resto)) localizou = false;
      resto = resto.replace(de, para);
    }
  }
  ok(localizou && resto === antes, 'P35: removidos os acréscimos (Etapas 59+61+62+63+64+68+69+70+71+73+74+75+76+77+85), o painel volta BYTE A BYTE ao de antes (login/sessão intactos)');
}

// ---------- 6) script ----------
ok(html.includes('<script id="icone-painel-js">'), 'P36: script do botão presente');
const js = html.slice(html.indexOf('<script id="icone-painel-js">'), html.indexOf('</script>', html.indexOf('<script id="icone-painel-js">')));
ok(js.includes('beforeinstallprompt'), 'P37: script escuta beforeinstallprompt');
ok(js.includes('appinstalled'), 'P38: script trata appinstalled');
ok(js.includes('display-mode: standalone'), 'P39: script some com o bloco em modo standalone');
ok(js.includes("getElementById('cardInstalarPainel')") && js.includes("classList.remove('escondido')"), 'P40: último recurso preservado (mostra a instrução na página se até o modal falhar)');
ok(js.includes("modalInstalarPainel") && js.includes('iam') === false && js.includes('ipm-ios'), 'P40b-E85: sem prompt, o toque abre a TELINHA (modal) do Instalar — caminho principal da Etapa 85');

// ---------- 7) navegador: login não vê; logado vê; standalone some ----------
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
async function novaPagina(extraDoc) {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844 });
  await page.evaluateOnNewDocument(() => {
    window.fetch = async () => ({ ok: true, status: 200, json: async () => ({ ok: true }), text: async () => '{}' });
  });
  if (extraDoc) await page.evaluateOnNewDocument(extraDoc);
  await page.goto('file://' + ARQ, { waitUntil: 'load' });
  await esperar(600);
  return page;
}
try {
  { // tela de login: botão invisível
    const page = await novaPagina();
    const r = await page.evaluate(() => {
      const b = document.getElementById('btnInstalarPainel');
      const rect = b.getBoundingClientRect();
      return { loginVisivel: !document.getElementById('tela-login').classList.contains('escondido'),
               btnVisivel: rect.width > 0 && rect.height > 0 };
    });
    ok(r.loginVisivel && !r.btnVisivel, 'P41: na tela de login o botão NÃO aparece');
    // área logada aberta (simulação do pós-login): botão aparece
    await page.evaluate(() => {
      document.getElementById('tela-login').classList.add('escondido');
      document.getElementById('tela-painel').classList.remove('escondido');
      document.getElementById('quem').textContent = 'Augusto (teste)';
    });
    await esperar(300);
    // ETAPA 74 (28 dez 2026): o bloco de instalar virou um colchete
    // recolhido com a manchete "📲 Instalar o Painel no celular" —
    // mudança só de APRESENTAÇÃO (a função do botão é idêntica).
    // ETAPA 77 (28 dez 2026): o bloco MUDOU DE CASA — mora na folha
    // do menu MAIS (#mais-instalar), sem a casca de colchete. O
    // teste abre a folha pelo botão "☰ Mais" das abas antes de
    // conferir a visibilidade do botão (P42) e de tocar nele (P43).
    await page.evaluate(() => { document.getElementById('aba-mais-btn').click(); });
    await esperar(300);
    const r2 = await page.evaluate(() => {
      const b = document.getElementById('btnInstalarPainel');
      const rect = b.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
    ok(r2, 'P42-E77: com a área logada aberta e a folha do Mais aberta, o botão de instalar aparece');
    // ETAPA 77: folha já aberta no passo acima — o toque no botão
    // de instalar é o de sempre, sem prompt nativo.
    await page.click('#btnInstalarPainel');
    await esperar(400);
    const r3 = await page.evaluate(() => {
      const m = document.getElementById('modalInstalarPainel');
      return !!m && !m.hidden && m.getBoundingClientRect().height > 0
        && (m.textContent.includes('Adicionar à Tela de Início') || m.textContent.includes('Instalar aplicativo'));
    });
    ok(r3, 'P43-E85: toque sem prompt nativo abre a TELINHA do Instalar (modal visível, com o passo a passo)');
    await page.close();
  }
  { // standalone simulado: o bloco some
    const page = await novaPagina(() => {
      const orig = window.matchMedia.bind(window);
      window.matchMedia = (q) => (String(q).includes('display-mode: standalone)'))
        ? { matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }
        : orig(q);
    });
    const r = await page.evaluate(() => {
      const box = document.getElementById('instalar-painel-box');
      return box.hidden === true;
    });
    ok(r, 'P44: em modo standalone (já instalado) o bloco some');
    await page.close();
  }
} finally {
  await browser.close();
}

console.log(`== teste-icone-painel: ${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
