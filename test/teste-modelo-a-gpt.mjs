// Teste-guarda do MODELO A (estudo GPT, 22 dez 2026) — Etapas 29 e
// 29-CORREÇÃO:
//   - Etapa 29: camada VISUAL sobre as páginas reais — paleta do estudo
//     (#123D80/#087E53/#F4A72A/#C62828/#EDF3F9), cantos arredondados,
//     sombras discretas e, no painel, o menu principal em barra lateral
//     (desktop) / recolhível (celular).
//   - Etapa 29-CORREÇÃO (ordem do Augusto, 22 dez 15:51): a implantação
//     tinha que ser o LAYOUT REORGANIZADO das prévias aprovadas, não só
//     a cor. A correção MOVE e REAPRESENTA blocos (faixa de envio na
//     frente; Passos 1–4 num cartão único; pesquisa única no painel).
//     Por isso a trava de "aditividade bit a bit" da Etapa 29 mudou:
//     a linha de base agora são os bytes da Etapa 29 prontos
//     (*-ANTES-CORRECAO.html) e o que se trava é a PRESERVAÇÃO
//     ESTRUTURAL — todo id, handler on*= e função da linha de base
//     continua presente; ids novos são só os da reorganização. A
//     reversão da correção é republicar os *-ANTES-CORRECAO.
// Este teste trava:
//   1. PRESERVAÇÃO: ids/handlers/funções da linha de base intactos;
//      ids novos apenas os permitidos por página.
//   2. PALETA e camadas: blocos modelo-a-gpt-* e modelo-a-estrutura-*
//      presentes; os 5 tons do estudo na camada das 3 páginas.
//   3. FORA DE ESCOPO respeitado: SEM a caixinha "Confirmo que o
//      celular…" (regra dele: conferência automática) e SEM criar
//      pasta nova no painel (contagem de 'reprovados' idêntica).
//   4. PAINEL: a lateral da Etapa 29 mira SÓ o menu principal
//      (#tela-painel > .abas); os grupos de filtros não são citados
//      NAQUELA camada; o script do ☰ cria o botão e alterna a classe.
//   5. TEXTOS TRAVADOS das buscas e do envio seguem nas páginas.
// A estrutura nova em si (ordem dos blocos, Pesquisar único funcionando)
// é travada pelo teste-modelo-a-estrutura.mjs.
// Rode: node test/teste-modelo-a-gpt.mjs
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const pacote = path.join(aqui, '..');
const dirSubida = path.join(pacote, '..', 'subida-modelo-a-gpt-22dez');

const PAGINAS = [
  // Etapa 42 (24 dez 2026, ordem do Augusto): a seção "Oportunidades
  // de Hoje" no topo da página do Desafio soma os ids
  // oportunidades-destaque-css (camada de estilo) e oportunidadesHoje
  // (a seção) na página profissoes — mudança estritamente aditiva.
  // Etapa 49 (25 dez 2026, prévia aprovada pelo Augusto às 20:19):
  // a NOVA TELA INICIAL soma a camada nova-tela-inicial-css, o script
  // nova-tela-inicial-js, o botão/painel da Maga (niBtnMaga/
  // niPainelMaga) e os 8 detalhes expansíveis das oportunidades
  // (od-det-*) — só apresentação, nenhum id da base removido,
  // nenhum handler on*= novo.
  // Etapa 50 (25 dez 2026, prévia V2 aprovada pelo Augusto às 20:56):
  // o PAINEL DE 8 CARTÕES EM ACORDEÃO soma a camada
  // tela-inicial-v2-css, o painel v2Painel, a área v2Expansao e os 8
  // conteúdos v2-c-*; o cartão-link da Simulação da Etapa 49
  // (niCartaoSim) SAI — virou cartão do acordeão — e o botão/painel
  // da Maga (niBtnMaga/niPainelMaga) seguem, agora dentro do
  // acordeão. As seções #oportunidadesHoje e a vitrine só mudaram
  // de lugar (conteúdo do Radar e de Profissões e salários).
  // Etapa 51 — CORREÇÃO V3 (25 dez 2026, 21:37, ordem do Augusto:
  // "Siga isso aqui e vamos fazer"): o painel SUBSTITUI a estrutura
  // antiga de navegação. SAEM com aval dele: passoAlerta (o atalho 4
  // da faixa de atalhos repetida), btnStickyStart (o botão flutuante
  // "Começar o desafio — toque aqui") e a casca do colchete do
  // simulador (btnFoldSim/foldSim — o miolo, com o #btnSimOpen, mora
  // agora DENTRO do cartão Simular entrevista, de acesso direto).
  // Somam os ids da V3 (busca do Radar/Vagas, busca da vitrine,
  // duração dinâmica, FAQ da Maga e as camadas css/js da V3).
  { nome: 'profissoes', antes: 'profissoes-ANTES-CORRECAO.html', depois: path.join(pacote, 'desafios', 'profissoes.html'), script: false, idsRemovidos: ['passoAlerta', 'btnStickyStart', 'btnFoldSim', 'foldSim'], idsNovos: ['btnFoldIndepende', 'foldIndepende', 'oportunidades-destaque-css', 'oportunidadesHoje', 'nova-tela-inicial-css', 'nova-tela-inicial-js', 'niBtnMaga', 'niPainelMaga', 'od-det-cate', 'od-det-guarda', 'od-det-suzano', 'od-det-coren', 'od-det-osasco', 'od-det-polpenal', 'od-det-defam', 'od-det-defpb', 'tela-inicial-v2-css', 'v2Painel', 'v2Expansao', 'v2-c-candidaturas', 'v2-c-vagas', 'v2-c-desafio', 'v2-c-simular', 'v2-c-profissoes', 'v2-c-radar', 'v2-c-maga', 'v2-c-como-funciona', 'tela-inicial-v3-css', 'tela-inicial-v3-js', 'v3BtnFaqMaga', 'v3BuscaProf', 'v3BuscaProfMsg', 'v3BuscaVagas', 'v3Duracao', 'v3FaqMaga', 'v3RadarFiltro', 'v3RadarLimpar', 'v3RadarMais', 'v3RadarMsg', 'v3VagaCargo', 'v3VagaCidade', 'v3VagaModalidade', 'tela-inicial-v4-css', 'tela-inicial-v4-js', 'v4Gerais', 'v4BtnAjuda', 'v4Ajuda', 'banner-plataformas-css', 'botao-voltar-css', 'btnQuizSair', 'btnSimSair', 'v4BtnVoltarAjuda',
  // Etapa 57 (26 dez 2026, Radar diário): a troca diária do Radar
  // soma os 3 detalhes expansíveis das oportunidades do dia
  // (od-det-jandira, od-det-taboao, od-det-guarulhos) — só conteúdo
  // da seção #oportunidadesHoje, nenhum id da base removido.
  'od-det-jandira', 'od-det-taboao', 'od-det-guarulhos',
  // Etapa 58 (26 dez 2026, ícone instalável): a etapa soma o CSS e o
  // JS do botão de instalar, o botão visível abaixo do envio e o
  // bloquinho de instalação dentro da Ajuda — só acréscimos, nenhum
  // id da base removido.
  'icone-app-css', 'icone-app-js', 'btnInstalarApp', 'cardInstalarApp',
  // CORREÇÃO DO CAMINHO DO ENVIO (29 dez 2026, ordem do Augusto):
  // a AUTOATUALIZAÇÃO das páginas do candidato (espelho da Etapa
  // 75 do painel) soma o script autoupdate-candidato-js no fim do
  // corpo — estritamente aditivo, nenhum id removido.
  'autoupdate-candidato-js'] },
  // Etapa 66 (26 dez 2026, tutorial dentro da ferramenta) — REMOVIDA
  // em 28 dez 2026 por ordem do Augusto ("tirar o tutorial em vídeo
  // do ar agora": o fluxo de validação vai mudar, projeto Acesso
  // Fácil, e o tutorial ensinava o caminho antigo): os 7 ids da etapa
  // (tutorial-dentro-css, tutorial-dentro-js, btnAssistaTutorial,
  // tutorialTopo, videoTutorialTopo, btnFecharTutorialTopo,
  // tutorialSlotCartao) SAÍRAM da página e desta lista. O arquivo do
  // vídeo segue guardado em tutorial/ — só saiu do ar.
  // Etapa 40 (23 dez 2026, ordem do Augusto): a tela do pendente no
  // envio (tela-pendente e família pendente-*/btn-pend-*) e a pastinha
  // vermelha da Área (bloco-pendente/pendente-area-msg) somam os ids
  // abaixo na página do participante.
  // CENTRAL DIGITAL — FASE 1 (25 dez 2026, desenho combinado aprovado
  // pelo Augusto às 19:19 e implantação autorizada às 19:21): a tela
  // final combinada (enviado-vinculo, enviado-whats-wrap,
  // btn-whats-enviado, btn-copiar-codigo, copiar-codigo-msg,
  // enviado-rodape-whats), o chip do link exclusivo
  // (env-vaga-link-info) e o cartão âmbar do alerta de excesso
  // (bloco-alerta-excesso, btn-excesso-trocar, btn-excesso-deixar,
  // alerta-excesso-msg) somam os ids da Central Digital abaixo —
  // mudança estritamente aditiva, nenhum id da base removido.
  // idsNovos do participante: os da reorganização + os da Etapa 53
  // ("9 a mais", 25 dez 2026): a caixa de prevenção do Passo 4
  // (env-nove-box, env-nove-certo, env-nove-usar, env-nove-btn-num)
  // e o botão de correção em um toque do Passo 1 da Área
  // (btn-usar-sugerido, criado pela mensagem de erro do SMS).
  // Etapa 80 — ACESSO FÁCIL, FASE 1 (28 dez 2026, prévia aprovada
  // pelo Augusto): a caixa antiga da tela final (enviado-validacao,
  // id da linha de base) SAI com aval — substituída pelo bloco novo
  // enviado-confirmar (3 botões: WhatsApp "em breve — Fase 2", SMS
  // real e "confirmar mais tarde") e pelo bloco de reconfirmação da
  // exclusão (bloco-reconfirmar e família reconf-*). Os 20 ids novos
  // entram na lista do participante; os 7 do cartão de validação do
  // painel (inicio-validacao-box, validacao-pilula, val-*) entram
  // na lista do painel, mais abaixo.
  // ETAPA 104 — VALIDAÇÃO DE CELULAR (31 dez 2026, ordem do
  // Augusto): os botões "Conferir e continuar" (btn-conferir-antes),
  // "Confirmar" do Passo 2 (btn-confirmar) e a linha que os cercava
  // (linha-conferir) SAEM com aval — o toque único no botão verde
  // "RECEBER CÓDIGO POR SMS" faz a varredura + o envio, e a
  // confirmação do código virou AUTOMÁTICA; os botões de confirmar
  // do pós-envio e da reconfirmação (btn-conf-confirmar e
  // btn-reconf-confirmar, da Etapa 80) saem pelo mesmo motivo. O
  // reenvio do Passo 2 soma passo2-reenvio-box, btn-passo2-reenviar
  // e passo2-reenvio-msg.
  { nome: 'participante', antes: 'participante-ANTES-CORRECAO.html', depois: path.join(pacote, 'participante', 'index.html'), script: false, idsRemovidos: ['enviado-validacao', 'env-passo1', 'abre-dicas-curriculo', 'bloco-dicas-curriculo', 'env-passo2', 'env-origem', 'env-area-vaga-busca', 'env-area-vaga', 'env-area-vaga-livre', 'env-area-vaga-livre-ok', 'env-banco-box', 'env-passo3', 'env-convite-com', 'env-anexar', 'abre-partic-convite', 'bloco-partic-convite', 'env-convite-sem', 'abre-convite-beneficios', 'bloco-convite-beneficios', 'env-convite-prazo', 'env-passo4', 'env-confere-celular', 'btn-conferir-antes', 'btn-confirmar', 'linha-conferir', 'btn-comecar'], funcoesRemovidas: ['atualizarConvite'], idsNovos: ['env-express', 'env-sugestoes', 'env-erro-nome', 'env-erro-area', 'env-pos-desafio', 'env-pos-desafio-ok', 'env-ajuda-maga', 'envio-express-css', 'tela-limpa-css', 'env-link-acompanhar', 'env-cel-opcoes', 'env-div-nome', 'env-div-nome-usar', 'env-div-tel', 'enviado-confirmar', 'conf-botoes', 'btn-conf-whats', 'conf-whats-aviso', 'btn-conf-sms', 'btn-conf-depois', 'conf-sms-box', 'conf-codigo', 'btn-conf-reenviar', 'conf-reenvio-msg', 'conf-erro', 'conf-ok', 'conf-depois-msg', 'bloco-reconfirmar', 'reconf-codigo', 'btn-reconf-enviar', 'reconf-envio-msg', 'erro-reconfirmar', 'env-cartao-unico', 'bloco-pendente', 'btn-pend-concordar', 'btn-pend-corrigir', 'btn-pend-desistir', 'btn-pend-desistir-area', 'pendente-area-msg', 'pendente-codigo', 'pendente-motivos', 'pendente-msg', 'pendente-prazo', 'tela-pendente', 'alerta-excesso-msg', 'bloco-alerta-excesso', 'btn-copiar-codigo', 'btn-excesso-deixar', 'btn-excesso-trocar', 'btn-whats-enviado', 'copiar-codigo-msg', 'env-vaga-link-info', 'enviado-rodape-whats', 'enviado-vinculo', 'enviado-whats-wrap', 'env-nove-box', 'env-nove-certo', 'env-nove-usar', 'env-nove-btn-num', 'btn-usar-sugerido', 'botao-voltar-css', 'botao-voltar-js', 'btn-voltar-passo2', 'btn-voltar-passo3', 'consulta-btn-voltar', 'resultado-btn-voltar', 'lista-recados', 'passo2-reenvio-box', 'btn-passo2-reenviar', 'passo2-reenvio-msg',
  // CORREÇÃO DO CAMINHO DO ENVIO (29 dez 2026, ordem do Augusto):
  // somam o script da AUTOATUALIZAÇÃO do candidato
  // (autoupdate-candidato-js, espelho da Etapa 75) e a GUARDA DE
  // ENTRADA independente (guarda-envio-js: ?ir=enviar sempre cai
  // no formulário Express, mesmo se o script principal falhar).
  'autoupdate-candidato-js', 'guarda-envio-js',
  // Etapa 84 — BLOQUEIO DE MENOR DE 18 (29 dez 2026, ordem do
  // Augusto): a tela gentil do menor (tela-menor) e o botão de
  // voltar dela (btn-menor-voltar) somam os 2 ids abaixo —
  // mudança estritamente aditiva, nenhum id da base removido.
  'tela-menor', 'btn-menor-voltar',
  // Etapa 107 — AJUSTE FINAL DA JORNADA (31 dez 2026): o botão
  // ACOMPANHAR da tela de recebido ganha id próprio
  // (btn-acompanhar-enviado, pro pulso temporário) e a folha de
  // estilos da etapa (jornada-107-css); o btn-comecar SAIU com
  // aval (idsRemovidos) — o Passo 1 abre a tela de consulta.
  'btn-acompanhar-enviado', 'jornada-107-css'] },
  // idsNovos do painel: os da reorganização (btn-pesquisar-tudo) + os
  // da Etapa 30 / item 24 (botão "📣 Anunciar Vaga", autorizado pelo
  // Augusto em 23 dez 2026): abas anunciar/meuspedidos/central, a
  // família an-* das telas novas e o gradiente da cena da recepção.
  // idsRemovidos/funcoesRemovidas do painel: a aba "📄 Contratos para
  // Assinar" (ids aba-contratos/modelos-lista + a função carregarModelos)
  // foi REMOVIDA por ordem expressa do Augusto em 23 dez 2026 — a
  // plataforma chancenavaga.com.br já tem contratos com assinatura
  // digital. Os documentos DENTRO do cartão do participante ficam.
  // Etapa 37 / item 25 (23 dez 2026, ordem do Augusto): a pasta
  // "🔴 Candidatos em Alerta" soma os ids aba-alertas(-btn),
  // alertas-lista, alertas-lista-importada, contador-alertas e o trio
  // ga-imp-* do cartão do importado, e os 7 handlers onclick novos
  // enumerados em handlersNovos (abrir cartão da aba, tirar do alerta
  // da aba e mandar/tirar do alerta no cartão do importado).
  { nome: 'painel', antes: 'painel-ANTES-CORRECAO.html', depois: path.join(pacote, 'painel', 'index.html'), script: true, idsRemovidos: ['aba-contratos', 'modelos-lista', 'grafico-barras'], funcoesRemovidas: ['carregarModelos'], handlersNovos: [' onclick="abrirCartaoAlerta(\'${esc(a.codigo)}\')"', ' onclick="abrirCartaoAlerta(\'${esc(e.codigo)}\')"', ' onclick="abrirCartaoImpAlerta(\'${esc(String(a.impId || \'\'))}\',\'${esc(a.codigo)}\')"', ' onclick="abrirCartaoImpAlerta(\'${esc(String(e.impId))}\',\'${esc(e.codigoImp || \'\')}\')"', ' onclick="registrarAlertaImp(\'${esc(String(m.codigo || \'\'))}\',\'${esc(String(m.id || \'\'))}\')"', ' onclick="removerAlertaImp(\'${esc(String(m.codigo || \'\'))}\',\'${esc(String(m.id || \'\'))}\')"', ' onclick="removerAlertaLista(\'${esc(a.codigo)}\')"', ' onclick="document.querySelector(\'#cv-filtros button[data-filtro=banco]\').click()"', ' onclick="alternarBlocoCartao(this)"', ' onclick="document.getElementById(\'conf-completa\').classList.toggle(\'escondido\')"', ' onclick="editarRecado(\'${esc(r.id)}\')"', ' onclick="apagarRecado(\'${esc(r.id)}\')"', ' onclick="cancelarEdicaoRecado()"', ' onclick="salvarRecado()"', ' onclick="alternarDetalheCv(this)"', ' onclick="alternarScoreExplica(this)"', ' onclick="registrarDesfechoEntrevista()"', ' onclick="desfazerDesfechoEntrevista(\'${esc(String(d.ts))}\')"'], idsNovos: ['aba-admin-btn', 'btn-pesquisar-tudo',
    'aba-alertas', 'aba-alertas-btn', 'alertas-lista', 'alertas-lista-importada', 'contador-alertas', 'ga-imp-erro', 'ga-imp-motivo', 'ga-imp-texto',
    'aba-anunciar', 'aba-anunciar-btn', 'aba-central', 'aba-central-btn', 'aba-meuspedidos', 'aba-meuspedidos-btn',
    'an-alerta-box', 'an-atalho', 'an-btn-buscar', 'an-busca', 'an-conf-cc', 'an-conf-outra', 'an-conf-pedidos',
    'an-confirmacao', 'an-custo-box', 'an-custo-cc', 'an-enviar', 'an-f-ajuste', 'an-f-beneficios', 'an-f-descricao',
    'an-f-endereco', 'an-f-fone', 'an-f-horario', 'an-f-qtd', 'an-f-salario', 'an-fmt-feed', 'an-fmt-vertical',
    'an-form-bloco', 'an-fundo-atual', 'an-fundo-btn', 'an-fundo-dd', 'an-fundo-lista', 'an-fundocor-atual',
    'an-fundocor-btn', 'an-fundocor-dd', 'an-fundocor-lista', 'an-galeria', 'an-hist', 'an-identidade', 'an-modelos',
    'an-modelos-bloco', 'an-modelos-wrap', 'an-regime-atual', 'an-regime-btn', 'an-regime-dd', 'an-regime-lista',
    'an-rep-continuar', 'an-rep-outro', 'an-resumo', 'an-titulo-vaga', 'an-unidade',
    'anunciar-vaga-css', 'anunciar-vaga-js', 'central-lista', 'contador-central', 'gradPetroleo', 'meus-pedidos-lista',
    // Etapa 40 (23 dez 2026): a pasta "⏳ Aguardando o candidato"
    // soma aba-pendentes(-btn), contador-pend e pend-lista.
    'aba-pendentes', 'aba-pendentes-btn', 'contador-pend', 'pend-lista',
    // CENTRAL DIGITAL — FASE 2 (25 dez 2026, desenho combinado
    // aprovado pelo Augusto às 19:19 e implantação autorizada às
    // 19:21): a aba "🏢 Empresas e Vagas" soma aba-empresas(-btn) e
    // a família ev-* (seletor, contadores, filtros, lista e botões
    // do lote) — mudança estritamente aditiva.
    'aba-empresas', 'aba-empresas-btn', 'ev-vagas', 'ev-contadores', 'ev-f-codigo', 'ev-f-de', 'ev-f-ate', 'ev-f-situacao', 'ev-btn-filtrar', 'ev-todos', 'ev-lista', 'ev-btn-abrir', 'ev-btn-baixar-sel', 'ev-btn-lote', 'ev-btn-exportar', 'ev-btn-entrega', 'ev-msg', 'ev-entregas',
    // CENTRAL DIGITAL — FASE 3 (25 dez 2026, mesmo desenho e
    // autorização): os indicadores da vaga (ev-indicadores) e o
    // bloco do admin com a configuração dos links exclusivos
    // (ev-admin-links + a família ev-l-*) — estritamente aditivo.
    'ev-indicadores', 'ev-admin-links', 'ev-l-id', 'ev-l-vaga', 'ev-l-empresa', 'ev-l-cnpj', 'ev-l-modalidade', 'ev-l-whats', 'ev-l-email', 'ev-l-recrutadores', 'ev-l-de', 'ev-l-ate', 'ev-l-ativo', 'ev-l-salvar', 'ev-l-novo', 'ev-l-msg', 'ev-l-lista',
    // ETAPA 53 (25 dez 2026, pedido do Augusto das 23:05): a busca
    // por CARGO OU PROFISSÃO soma o campo busca-cargo e o botão
    // legado btn-consultar-cargo no cartão "Pesquisar candidato" —
    // estritamente aditivo (o CEP/Buscar perto já existia e só mudou
    // de aba, sem id novo).
    'busca-cargo', 'btn-consultar-cargo',
    // ETAPA 59 (26 dez 2026, pedido do Augusto): o ícone instalável
    // do PAINEL soma a camada icone-painel-css, o script
    // icone-painel-js e o bloco instalar-painel-box com o botão
    // btnInstalarPainel e a instrução cardInstalarPainel — tudo
    // DENTRO de #tela-painel (só depois do login), estritamente
    // aditivo, nenhum id da base removido.
    'icone-painel-css', 'icone-painel-js', 'instalar-painel-box', 'btnInstalarPainel', 'cardInstalarPainel',
    // ETAPA 61 (26 dez 2026, pedido do Augusto): cartão que abre no
    // celular + botão de anotar + microfone (Fase 1 da voz) soma só
    // a camada voz-painel-css e o script voz-painel-js — os botões
    // novos do cartão (Fechar/Anotar/microfones) são por CLASSE, sem
    // id novo e sem handler on*= novo (delegação + addEventListener).
    'voz-painel-css', 'voz-painel-js',
    // ETAPA 62 (26 dez 2026, Fase 1 da reorganização aprovada pelo
    // Augusto): a TELA INICIAL do painel soma a aba/seção Início
    // (aba-inicio/-btn), a camada inicio-painel-css, o script
    // inicio-painel-js, a busca unificada (busca-inicio e família),
    // o botão da Maga, os 4 contadores, a fila de trabalho e a
    // grade de módulos — estritamente aditivo, nenhum id removido.
    'inicio-painel-css', 'inicio-painel-js', 'aba-inicio', 'aba-inicio-btn', 'inicio-busca-box', 'btn-maga-inicio', 'maga-inicio-aviso', 'busca-inicio', 'btn-busca-inicio', 'busca-inicio-status', 'busca-inicio-erro', 'inicio-cep-link', 'inicio-contadores', 'btn-cont-novos', 'cont-novos', 'btn-cont-analise', 'cont-analise', 'btn-cont-entrevistas', 'cont-entrevistas', 'btn-cont-pendencias', 'cont-pendencias', 'inicio-fila-box', 'fila-info', 'fila-ordem', 'fila-lista', 'inicio-modulos-box', 'inicio-grade', 'modulo-admin',
    // ETAPA 64 (26 dez 2026, ordem do Augusto): o CARTÃO LEVE em
    // blocos + o RECADO AO CANDIDATO (Fase 2C) somam a camada
    // cartao-leve-css, o detalhe da conferência (conf-completa) e a
    // família recado-* do bloco ✉️ — e os 7 handlers onclick novos
    // enumerados em handlersNovos (abrir/fechar bloco, ver detalhes
    // da conferência, salvar/cancelar/editar/apagar recado e o "Ver
    // detalhes" da lista de currículos). NENHUM id nem handler da
    // base foi removido: as peças do cartão só mudaram de lugar. Na
    // Área do Participante, a mesma etapa soma o id lista-recados
    // (bloco "✉️ Recados da equipe"), enumerado na entrada dela.
    'cartao-leve-css', 'conf-completa', 'recado-editando', 'recado-erro', 'recado-salvar', 'recado-texto',
    // ETAPA 68 (27 dez 2026, Missão 1 do Augusto): a BUSCA
    // COMBINADA (CEP + distância + cargo) soma a camada
    // perto-vaga-css, o script perto-vaga-js, o cartão
    // inicio-perto-box da aba Início com a família perto-* e o
    // campo cep-cargo (Passo 2) do cartão de proximidade da
    // Consulta — estritamente aditivo, nenhum id removido.
    'perto-vaga-css', 'perto-vaga-js', 'inicio-perto-box', 'perto-cargo', 'perto-cep', 'perto-raios', 'perto-raio', 'btn-perto-buscar', 'perto-erro', 'perto-resultado', 'cep-cargo',
    // ETAPA 69 (27 dez 2026, Missão 2 do Augusto): o SCORE DO
    // CANDIDATO soma só a camada score-candidato-css — a bolinha
    // das listas é por CLASSE (sem id novo) e a do cartão é o
    // botão com o handler onclick alternarScoreExplica(this),
    // enumerado em handlersNovos. Estritamente aditivo.
    'score-candidato-css',
    // ETAPA 70 (27 dez 2026, pedido do Augusto): o DESFECHO DA
    // ENTREVISTA soma os 3 ids do formulário no cartão (df-desfecho,
    // df-obs, df-erro) e os 2 handlers onclick enumerados em
    // handlersNovos. Estritamente aditivo.
    'df-desfecho', 'df-obs', 'df-erro',
    // ETAPA 71 (27 dez 2026, ordem do Augusto): o CONVITE EM LOTE
    // PELO WHATSAPP (pronto, mas com o disparo TRAVADO) soma a
    // camada convite-lote-css, o script convite-lote-js, o botão
    // da aba (aba-lote-btn) e a seção aba-lote inteira (família
    // lote-*), o destaque inicio-lote-box/inicio-lote-ir da aba
    // Início e o cartão da chave na Administração (família
    // admin-lote-*). NENHUM handler onclick novo (tudo por
    // addEventListener no script próprio). Estritamente aditivo.
    'convite-lote-css', 'convite-lote-js', 'aba-lote-btn', 'aba-lote',
    'inicio-lote-box', 'inicio-lote-ir',
    'lote-trava-aviso', 'lote-cargo', 'lote-cep', 'lote-raios', 'lote-raio',
    'lote-idade-min', 'lote-idade-max', 'btn-lote-buscar', 'lote-erro',
    'lote-resumo', 'lote-avisos', 'lote-qtd-box', 'lote-lista',
    'lote-vaga', 'lote-empresa', 'lote-mensagem', 'lote-previa',
    'lote-custo', 'lote-contagem', 'btn-lote-salvar', 'btn-lote-disparar',
    'lote-acao-msg', 'btn-lote-rascunhos-atualizar', 'lote-rascunhos-lista',
    'admin-lote-box', 'admin-lote-estado', 'btn-admin-lote-toggle',
    // ETAPA 72 (28 dez 2026, ordem do Augusto): o FORMATO VIVO do
    // Início soma o cartão do gráfico com vida (inicio-grafico-box
    // com grafico-semana/grafico-atualizado) e a navegação inferior
    // do celular (nav-movel + a folha nav-mais-folha com
    // nav-mais-lista/nav-mais-fechar) — TUDO dentro das camadas da
    // Etapa 62 (inicio-painel-css/js e o bloco da aba Início), sem
    // handler onclick novo (addEventListener no script de sempre) e
    // sem remover id nenhum: a grade de módulos virou colchetes por
    // CLASSE (data-colchete), destinos intactos. (O contêiner das
    // barras da época, grafico-barras, foi substituído pelo SVG de
    // linhas na Etapa 77 — ver idsRemovidos e a entrada da 77.)
    'inicio-grafico-box', 'grafico-semana', 'grafico-atualizado',
    'nav-movel', 'nav-mais-folha', 'nav-mais-lista', 'nav-mais-fechar',
    // ETAPA 73 (28 dez 2026): os COLCHETES DA ABA CONSULTAR somam
    // a camada consulta-colchetes-css — o registro neste guarda
    // faltava desde a etapa (a suíte das cópias de trabalho não
    // enxergava a falha porque o caminho da subida não resolvia);
    // registrado na Etapa 75, só no teste, sem mexer na página.
    'consulta-colchetes-css',
    // ETAPA 75 (28 dez 2026, ordem do Augusto): a ATUALIZAÇÃO
    // AUTOMÁTICA DO PAINEL soma só o script autoupdate-js no fim
    // do corpo (o aviso autoupdate-aviso é criado em tempo de
    // execução, não é id estático) e o arquivo painel/versao.json
    // fora da página. Estritamente aditivo, nenhum id removido.
    'autoupdate-js',
    // ETAPA 77 (28 dez 2026, ordem do Augusto): a CORREÇÃO
    // DEFINITIVA do Início soma a camada inicio-definitivo-css, a
    // saudação (inicio-ola/-nome/-empresa), o gráfico de LINHAS
    // (grafico-linhas/grafico-eixo no lugar de grafico-barras), a
    // pílula da fila (fila-pilula), os blocos Empresas e Maga
    // (inicio-empresas-box/inicio-maga-box), os 4 painéis de ajuda
    // (ajuda-grafico/busca/fila/modulos), o contêiner da conta na
    // folha do Mais (mais-conta/mais-instalar) e o botão Mais das
    // abas do desktop (aba-mais-btn). Nenhum handler onclick novo.
    'inicio-definitivo-css', 'inicio-ola', 'inicio-ola-nome', 'inicio-ola-empresa',
    'grafico-linhas', 'grafico-eixo', 'fila-pilula',
    'inicio-empresas-box', 'inicio-maga-box',
    'ajuda-grafico', 'ajuda-busca', 'ajuda-fila', 'ajuda-modulos',
    'mais-conta', 'mais-instalar', 'aba-mais-btn',
    // Etapa 80 (28 dez 2026, Acesso Fácil Fase 1): o cartão de
    // indicadores de validação de celular no Início, DEPOIS dos
    // blocos da abertura da Etapa 77 (a ordem não muda).
    'inicio-validacao-box', 'validacao-pilula', 'val-validados', 'val-pendentes', 'val-recebidos', 'val-barra', 'val-texto',
    // Etapa 81 (29 dez 2026, ordem do Augusto): o script da
    // paginação das listas e a caixa da lista do grupo da
    // validação (quadrados tocáveis). O botão fila-mais SAIU
    // (aposentado pela paginação, com aval dele).
    'paginacao81-js', 'inicio-validacao-lista-box', 'val-lista-titulo', 'val-lista-pilula', 'val-lista', 'val-lista-voltar',
    // Etapa 82 (29 dez 2026, desenho aprovado pelo Augusto —
    // Prévia A): o 5º quadrado IMPORTADOS na grade de indicadores
    // do Início (botão btn-cont-importados + número cont-importados)
    // e a camada de estilo etapa82-css (grade 3+2 e cores fortes).
    // Estritamente aditivo: o toque é ligado por addEventListener
    // no script da etapa (nenhum handler inline novo).
    'btn-cont-importados', 'cont-importados', 'etapa82-css',
    // ETAPA 91 (30 dez 2026, prévia aprovada pelo Augusto às 11:02):
    // a NOVA NAVEGAÇÃO soma a camada etapa91-css, o script
    // etapa91-js, o menu lateral nav91 com o botão nav91-mais e a
    // família av91-* da Pesquisa Avançada (etiquetas, Editar, aviso,
    // segundo Limpar). Tudo por addEventListener/delegação —
    // NENHUM handler on*= novo e NENHUM id da base removido: o menu
    // clica nos botões de aba de sempre e a avançada usa os campos
    // e a ação pesquisaAvancada da Etapa 88.
    'etapa91-css', 'etapa91-js', 'nav91', 'nav91-mais', 'av91-tagsbar', 'av91-tags', 'av91-editar', 'btn-avancada-limpar2', 'av91-limpar2wrap', 'av91-hint', 'av91-undernote',
    // ETAPA 104 (31 dez 2026, ordem do Augusto): o cartão do FUNIL
    // da validação de celular na aba Admin, SÓ para o admin —
    // admin-funil-box + admin-funil-conteudo. Estritamente aditivo.
    'admin-funil-box', 'admin-funil-conteudo'] },
];
const PALETA = ['#123D80', '#087E53', '#F4A72A', '#C62828', '#EDF3F9'];
const TEXTOS_TRAVADOS = {
  // Etapa 51 (25 dez 2026, ordem do Augusto): a faixa duplicada
  // "Envie seu currículo por aqui" SAIU com aval dele — o texto
  // travado do envio passa a ser o do botão verde do topo.
  profissoes: ['Começar o desafio', 'Acompanhar minha candidatura', 'ENVIE SEU CURRÍCULO'],
  participante: ['ENVIAR MEU CURRÍCULO', 'SEU CÓDIGO ÚNICO DO PARTICIPANTE'], // ENVIO EXPRESS (29 dez): os textos dos 4 passos saíram com o desenho novo
  painel: ['Pelo código', 'Pelo celular', 'Pelo nome completo', 'Ver cartão completo', 'Consultar'],
};

let pass = 0, fail = 0;
function ok(cond, label, extra = '') {
  if (cond) { pass++; console.log('PASS', label); }
  else { fail++; console.log('FAIL', label, extra); }
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function extrair(html, re) { const m = html.match(re); return m ? m[0] : null; }
const ids = (h) => new Set([...h.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
const handlers = (h) => [...h.matchAll(/ on\w+="[^"]*"/g)].map((m) => m[0]).sort();
const funcoes = (h) => new Set([...h.matchAll(/function\s+([A-Za-z_$][\w$]*)\s*\(/g)].map((m) => m[1]));
const contar = (h, termo) => h.split(termo).length - 1;

for (const p of PAGINAS) {
  const antes = fs.readFileSync(path.join(dirSubida, p.antes), 'utf8');
  const depois = fs.readFileSync(p.depois, 'utf8');

  ok(depois.includes('<style id="modelo-a-gpt-css">'), `${p.nome}: camada visual (Etapa 29) presente`);
  ok(depois.includes('<style id="modelo-a-estrutura-css">'), `${p.nome}: camada de estrutura (29-CORREÇÃO) presente`);
  if (p.script) {
    ok(depois.includes('<script id="modelo-a-gpt-menu">'), 'painel: script do menu presente');
    ok(depois.includes('<script id="modelo-a-estrutura-js">'), 'painel: script do Pesquisar único presente');
  }

  const idsA = ids(antes), idsD = ids(depois);
  const idsRemovidos = new Set(p.idsRemovidos || []);
  ok([...idsA].filter((i) => !idsRemovidos.has(i)).every((i) => idsD.has(i)), `${p.nome}: todos os ids da linha de base presentes (fora os removidos com aval)`);
  const novos = [...idsD].filter((i) => !idsA.has(i));
  const permitidos = [...p.idsNovos, 'modelo-a-estrutura-css', ...(p.script ? ['modelo-a-estrutura-js'] : [])];
  ok(JSON.stringify(novos.sort()) === JSON.stringify(permitidos.sort()), `${p.nome}: ids novos são só os da reorganização`, novos.join(','));
  ok(JSON.stringify(handlers(depois)) === JSON.stringify([...handlers(antes), ...(p.handlersNovos || [])].sort()), `${p.nome}: handlers on*= idênticos (fora os novos enumerados com aval)`, '');
  const fA = funcoes(antes), fD = funcoes(depois);
  const funcoesRemovidas = new Set(p.funcoesRemovidas || []);
  ok([...fA].filter((f) => !funcoesRemovidas.has(f)).every((f) => fD.has(f)), `${p.nome}: todas as funções da linha de base presentes (fora as removidas com aval)`);

  const blocoCss = extrair(depois, /<style id="modelo-a-gpt-css">[\s\S]*?<\/style>/) || '';
  for (const cor of PALETA) ok(blocoCss.includes(cor), `${p.nome}: paleta contém ${cor}`);
  ok(!depois.includes('Confirmo que o celular'), `${p.nome}: SEM a caixinha de confirmação de celular`);
  ok(contar(depois, 'reprovados') === contar(antes, 'reprovados'), `${p.nome}: nenhuma pasta/status novo criado`);
  for (const t of TEXTOS_TRAVADOS[p.nome]) ok(depois.includes(t), `${p.nome}: texto travado presente — "${t}"`);
}

const painelDepois = fs.readFileSync(PAGINAS[2].depois, 'utf8');
const cssPainel = extrair(painelDepois, /<style id="modelo-a-gpt-css">[\s\S]*?<\/style>/) || '';
ok(cssPainel.includes('#tela-painel > .abas') && cssPainel.includes('position:fixed') && cssPainel.includes('min-width:1024px'), 'painel: barra lateral fixa no desktop mira o menu principal');
ok(cssPainel.includes('body:has(#tela-painel:not(.escondido))'), 'painel: deslocamento do conteúdo só com o painel visível');
ok(!cssPainel.includes('#cv-filtros') && !cssPainel.includes('#cep-raios') && !cssPainel.includes('#imp-filtros'), 'painel: grupos de filtros fora da camada lateral');
ok(cssPainel.includes('.menu-aberto') && cssPainel.includes('tem-menu-lateral'), 'painel: regras do menu recolhível no celular presentes');

// ---- Comportamento no navegador (fetch stubado, como nos demais testes) ----
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
async function novaPagina(file) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => { if (!String(e).includes('Failed to fetch')) errors.push(String(e)); });
  await page.evaluateOnNewDocument(() => {
    window.fetch = async () => ({ ok: true, status: 200, json: async () => ({ ok: true }), text: async () => '{}' });
  });
  await page.goto('file://' + file, { waitUntil: 'load' });
  await esperar(600);
  return { page, errors };
}

{ // painel em largura de computador: botão do ☰ criado, classe no body, lateral fixa
  const { page, errors } = await novaPagina(PAGINAS[2].depois);
  await page.setViewport({ width: 1280, height: 900 });
  const r = await page.evaluate(() => {
    const btn = document.getElementById('btn-menu-lateral');
    const abas = document.querySelector('#tela-painel > .abas');
    const cs = getComputedStyle(abas);
    return {
      btn: !!btn, classeBody: document.body.classList.contains('tem-menu-lateral'),
      posicao: cs.position, largura: cs.width,
      azul: getComputedStyle(document.documentElement).getPropertyValue('--azul').trim(),
    };
  });
  ok(r.btn, 'painel(navegador): script criou o botão ☰ Menu do painel');
  ok(r.classeBody, 'painel(navegador): body marcado com tem-menu-lateral');
  ok(r.posicao === 'fixed' && r.largura === '248px', 'painel(navegador): menu principal é barra lateral fixa de 248px no desktop', JSON.stringify(r));
  ok(r.azul === '#123D80', 'painel(navegador): --azul virou o azul do estudo');
  const r2 = await page.evaluate(() => {
    const btn = document.getElementById('btn-menu-lateral');
    const abas = document.querySelector('#tela-painel > .abas');
    btn.click();
    const abriu = abas.classList.contains('menu-aberto');
    abas.querySelector('button').click();
    return { abriu, fechou: !abas.classList.contains('menu-aberto') };
  });
  ok(r2.abriu && r2.fechou, 'painel(navegador): ☰ abre o menu e tocar numa aba fecha');
  ok(errors.length === 0, 'painel(navegador): sem erros de página', errors.join(' | '));
  await page.close();
}

for (const [idx, rotulo, varNome] of [[0, 'profissoes', '--blue'], [1, 'participante', '--azul']]) {
  const { page, errors } = await novaPagina(PAGINAS[idx].depois);
  const v = await page.evaluate((vn) => getComputedStyle(document.documentElement).getPropertyValue(vn).trim(), varNome);
  ok(v === '#123D80', `${rotulo}(navegador): variável principal virou #123D80`, v);
  ok(errors.length === 0, `${rotulo}(navegador): sem erros de página`, errors.join(' | '));
  await page.close();
}

await browser.close();
console.log(`\n== teste-modelo-a-gpt: ${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
