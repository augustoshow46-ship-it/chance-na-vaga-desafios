// Painel do Recrutador — função serverless (Vercel) em arquivo único, sem dependências.
// Estado persistente em Vercel KV / Upstash Redis via REST (variáveis de ambiente
// KV_REST_API_URL e KV_REST_API_TOKEN, criadas automaticamente ao conectar um
// KV Store ao projeto na Vercel). NENHUMA senha ou segredo vive neste código:
// - senhas dos usuários: só hashes PBKDF2 gravados no KV pelo endpoint de seed;
// - seed e sincronização da base exigem o cabeçalho x-panel-key com o valor da
//   variável de ambiente PANEL_API_KEY.
// Para teste local: PANEL_LOCAL_KV=1 usa um KV em memória (nunca em produção).
//
// REVISÃO DE SEGURANÇA (19 dez 2026, pós-revisão do Jonathan):
// 1) Login com USUÁRIO + SENHA FORTE e bloqueio temporário após tentativas
//    erradas (padrão: 5 falhas -> trava de 15 min, por usuário+IP).
// 2) Estado em chaves POR REGISTRO (nada de um blob único): escritas
//    simultâneas em registros diferentes não se apagam; mutações no mesmo
//    registro passam por uma trava curta por código.
// 3) Exclusão é DEFINITIVA: toda exclusão grava uma lápide (tombstone) por
//    código e por celular; a sincronização consulta as lápides e NUNCA
//    ressuscita um excluído, e as leituras também filtram lápides.
// 4) O histórico (diálogo) do recrutador registra só o CÓDIGO do participante,
//    nunca o nome.
// 5) Todo código emitido/sincronizado é registrado em panel:code:<codigo>
//    (SET NX) — código de excluído nunca é reutilizado.
// 6) Código do participante é SÓ NÚMEROS (2ª revisão do Jonathan, 19 dez
//    2026): o código nasce no Google Forms, que é público, e o servidor
//    aceitava qualquer texto como código — um código falso/malicioso ainda
//    conseguia rodar script no botão "Ver cartão completo" na sessão do
//    recrutador. Agora código não numérico é rejeitado na porta (400) em
//    TODA ação que recebe código, ignorado na sincronização e nunca
//    renderizado (o front-end também valida antes de enviar/exibir).
// 7) TRAVA DA CONTRATAÇÃO (2ª revisão do Jonathan): contratação registrada
//    por um recrutador NÃO pode ser sobrescrita nem desfeita por outro —
//    só quem registrou, ou o admin (Augusto), pode alterar (recusa 409
//    nomeando quem registrou, no mesmo padrão da trava da reserva).
// 8) A pasta de guarda (chave interna 'banco') se chama "Banco de
//    Oportunidades" em toda a interface — renomeada a pedido do Augusto
//    para não confundir com o "Banco de Talentos VIP", produto PAGO do
//    site principal, que é outra coisa e mantém o nome dele.
// 9) ALERTA DO GRUPO EMPRESARIAL + OBSERVAÇÕES DO GRUPO (pedido das
//    empresas parceiras via Augusto, 21 dez 2026 — especificação completa
//    em ALERTA-GRUPO-EMPRESARIAL.md, no mesmo pacote). Desenho:
//    - GRUPO = conjunto de unidades da mesma empresa: a chave do grupo é
//      a RAIZ do CNPJ (8 primeiros dígitos) da identificação do usuário —
//      matriz e filiais caem no mesmo grupo sozinhas; o registro do grupo
//      (panel:group:<raiz>) guarda os CNPJs e as unidades (nome fantasia +
//      centro de custo) que aparecem nas identificações salvas.
//    - ALERTA VERMELHO (panel:galert:<raiz>:<codigo>): UMA observação de
//      "não contratar" por (grupo, candidato), registrada por um usuário
//      identificado do grupo, com motivo de lista fechada + texto curto.
//      Só aparece para usuários do MESMO grupo — nunca para outras
//      empresas, nunca na Área do Participante. Remover/alterar: só quem
//      registrou, ou o admin (Augusto); a remoção é suave (fica a trilha).
//    - OBSERVAÇÕES DO GRUPO (panel:gobs:<raiz>:<codigo>): anotações de
//      desempenho/experiência visíveis para todo o grupo, SEPARADAS do
//      alerta vermelho e da observação privada de cada recrutador.
//    - A chave de cruzamento continua sendo o CÓDIGO (mesmo celular =
//      mesmo código, como já funciona); o alerta guarda também o celular
//      do registro, com índice por celular dentro do grupo.
//    - A contratação ganha cnpj + centroCusto (da identificação de quem
//      registrou, editáveis no envio) e o regime padrão da unidade quando
//      ele estiver cadastrado no registro do grupo.
//    - PREMISSA (explicada pelo Augusto às empresas): o sistema só mostra
//      o alerta se ALGUÉM do grupo registrar — nada é inventado sozinho.
//    - Exclusão definitiva do participante apaga alerta e observações de
//      todos os grupos (ver excluirDefinitivo em api/participante.js).
//    PREPARADO EM 21 dez 2026, AINDA NÃO PUBLICADO: o pacote no ar segue
//    sem este recurso até o Augusto aprovar a publicação.
// 10) IMPORTAÇÃO EM MASSA DA LISTA DO GRUPO (desdobramento do item 9 —
//     pedido da Aline, diretora de RH de um grupo com 14 empresas, via
//     Augusto em 21 dez 2026; especificação na seção 9 de
//     ALERTA-GRUPO-EMPRESARIAL.md). A empresa manda UM arquivo (PDF ou
//     planilha) com nome completo + celular de ex-funcionários que não
//     podem mais ser contratados pelo grupo (~10 mil, até 15 anos atrás).
//     CPF NÃO entra no arquivo (minimização de dados — o Augusto orientou
//     a empresa assim). Desenho:
//     - A lista importada NÃO cria participante nem alerta por código:
//       cada número vira uma entrada DORMENTE por (grupo, celular) em
//       panel:gimport:<raiz>:<celular>, com o nome da lista. Nada é
//       notificado a ninguém.
//     - O casamento é na CONSULTA: quando um recrutador DO GRUPO consulta
//       um código cujo celular está na lista importada do grupo dele, a
//       resposta traz groupImportAlert e a tela mostra o banner de
//       ATENÇÃO com o NOME DA LISTA ao lado — porque número antigo pode
//       ter sido RECICLADO para outra pessoa: o recrutador confere a
//       identidade pelo nome antes de decidir, e pode descartar o aviso
//       para aquele código ("não é esta pessoa"), o que fica registrado
//       na entrada sem apagar a entrada (o número pode voltar com outra
//       pessoa/código no futuro).
//     - Quem importa é o ADMIN (Augusto), endereçando o grupo pela raiz
//       do CNPJ: o arquivo chega a ele por canal seguro (nunca e-mail
//       comum) e o arquivo original é apagado depois da importação —
//       ficam só nome+celular na mesma base protegida do painel.
//       Modos: 'adicionar' (soma/atualiza) e 'substituir' (troca a lista
//       inteira do grupo). Cada importação é um LOTE (batch) com
//       relatório de contagens; a lista de números inválidos volta no
//       relatório para a empresa corrigir — a lista válida NÃO é ecoada.
//     - A empresa pode pedir a retirada de um lote ou da lista inteira
//       (removeGroupImportBatch / modo substituir): retenção sob controle
//       dela. Exclusão definitiva do participante também limpa a entrada
//       importada daquele celular (índice panel:gimport:bycel:<celular>,
//       ver excluirDefinitivo em api/participante.js).
//     - Empresa de fora do grupo NÃO vê nada (a chave é por grupo, como
//       no item 9); a Área do Participante nunca lê estas chaves.
//     PREPARADO EM 21 dez 2026, AINDA NÃO PUBLICADO, junto com o item 9.
// 11) VISÃO "SÓ PARTICIPARAM (SEM CURRÍCULO)" (decisão do Augusto em
//     21 dez 2026, noite): quem SÓ fez o desafio — sem currículo
//     recepcionado na ferramenta E sem caminho registrado (vaga ou Banco
//     de Oportunidades) — fica SEPARADO das pastas de trabalho dos
//     recrutadores, numa visão própria que é a base de leads (celular)
//     para uso futuro. A separação é DERIVADA dos dados, calculada a
//     cada leitura (funções caminhoDoParticipante/soParticipou): nada
//     de lista fixa — se a pessoa enviar o currículo depois (pela Área),
//     sai da visão sozinha e entra no fluxo normal, inclusive voltando a
//     aparecer nas pastas manuais onde um recrutador a tiver guardado.
//     A consulta direta pelo código continua achando todo mundo, com o
//     selo discreto "só participou — sem currículo".
// 12) IMPORTAÇÃO DE CURRÍCULOS DE OUTRAS BASES (pedido do Augusto em
//     21 dez 2026, noite): empresas (e o próprio Augusto, com a base
//     histórica da LA Brasil / Chance na Vaga) têm currículos guardados
//     FORA da ferramenta. Eles entram por uma pasta SEPARADA — "📥
//     Currículos Importados" — e passam pela MESMA triagem automática
//     dos recepcionados (módulo api/_curriculo.js, coleção cvimp*).
//     Desenho:
//     - Importar é função de nível MASTER: o admin (Augusto) ou usuário
//       com a marca `master` no registro (a Aline, diretora de RH, é a
//       primeira master — decisão dele: "a Aline vai ter uma senha
//       diferente da do Danilo, da de todo mundo"). Recrutador comum
//       NÃO vê o botão e a API recusa com 403, mesmo com sessão válida.
//     - A pasta é VISÍVEL para todos os recrutadores (pesquisa/consulta
//       e download com sessão, igual aos recepcionados); cada item
//       mostra QUEM importou e QUANDO — responsabilidade registrada.
//     - Cada importado guarda: origem "importado", quem importou,
//       data/hora, nome do arquivo, o selo da triagem e os dados
//       extraídos do texto (nome/celular/e-mail/CEP/cidade/UF) para a
//       busca. NÃO tem código de participação e NÃO aparece na Área do
//       Participante — mas TEM código próprio, de OUTRA série: a série
//       IMP ("IMP-0001", "IMP-0002", ...), de um contador atômico
//       (panel:cvimp:seq) que só anda para a frente: código de importado
//       nunca é reutilizado e a origem fica óbvia em qualquer consulta
//       ou relatório, sem colidir com os códigos numéricos dos
//       participantes (que são SÓ números, regra de segurança nº 6).
//       O id interno aleatório ("imp-...") continua sendo a chave de
//       armazenamento/download; o código IMP é o identificador humano,
//       indexado em panel:cvimp:bycode:<codigo>.
//       O celular fica indexado (panel:cvimp:bycel:*) —
//       se o mesmo celular participar do desafio um dia, o cruzamento
//       na consulta é etapa futura (nada é fundido automaticamente).
//     - Limites: por arquivo, os mesmos da spec do candidato (formato
//       da lista, até 4 páginas OU 5 MB — a trava é por arquivo e NÃO
//       derruba o lote: arquivo recusado volta no relatório do envio
//       com o motivo). Por operação na tela: até 50 arquivos; por
//       requisição à API: até 10 arquivos (a requisição de uma função
//       na Vercel corta em ~4,5 MB — a tela envia os arquivos um a um,
//       em sequência, com progresso). Busca nesta etapa: texto livre
//       (nome/cargo/profissão/cidade) + UF; a busca por RAIO DE CEP
//       fica para a etapa seguinte (o CEP já fica guardado).
// 13) NÍVEL DIRETORIA — SEGUNDA SENHA DE 8 DÍGITOS (desenho do Augusto em
//     21 dez 2026; ele antecipou a implantação de 22 dez 10h para a noite
//     de 21 dez). O login continua usuário + senha forte para todos. Quem
//     se identifica com CARGO DE DIRETORIA (diretor, diretor geral,
//     diretor de recursos humanos, gerente geral de recursos humanos,
//     gerente geral, presidente, CEO — comparação sem caixa e sem
//     acento, função cargoEhDiretoria) e TEM segunda senha cadastrada
//     precisa digitá-la: na própria identificação (campo senha2) ou
//     depois, na ação unlockDiretoria. Sem a segunda senha correta, os
//     poderes de diretoria NÃO abrem:
//     - IMPORTAR currículos (importCurriculos) — RE-GATE do item 12: a
//       marca master SOZINHA não basta mais; master continua existindo
//       no registro (histórico/exibição), mas quem autoriza é o
//       DESBLOQUEIO de diretoria da sessão;
//     - IMPORTAR bases/listas do grupo (importGroupList) e RETIRAR lote
//       importado (removeGroupImportBatch) — antes "só o admin", agora
//       nível diretoria desbloqueado;
//     - EXCLUIR de forma definitiva (excluirParticipante,
//       excluirCurriculo, excluirCurriculoImportado) — ações novas do
//       painel; a exclusão de participante espelha a da Área
//       (excluirDefinitivo de api/participante.js): lápides primeiro,
//       apaga ficha, participações, currículo, cruzamento, alertas e
//       observações de grupo, entradas importadas do celular e as
//       menções nas pastas/notas/históricos dos recrutadores.
//     A segunda senha vive SÓ como hash PBKDF2 no registro do usuário
//     (campo dirHash, gravado pelo seed a partir do arquivo oficial de
//     senhas — o valor em texto puro NUNCA entra em código, KV ou log).
//     Hoje têm segunda senha: Augusto, Aline e Sueli. Erro na segunda
//     senha conta na MESMA trava do login (5 erros -> 15 min, por
//     usuário+IP): as chaves de falha/bloqueio são as mesmas do login,
//     com o id do usuário no lugar do nome de login. O desbloqueio vale
//     SÓ para a sessão (session.diretoria) — login novo nasce travado.
//     O RH comum (sem desbloqueio) mantém tudo o que já tinha: consultar,
//     pastas, reservar, registrar contratação, anotações e observações.
//     E continua sem poder: excluir, importar, trocar o celular do
//     candidato (nenhuma ação do painel altera celular — a ficha é
//     somente leitura nesse campo) e alterar campos protegidos.
// 14) BUSCA DO IMPORTADO SÓ PELOS NÚMEROS (pedido do Augusto em 21 dez
//     2026, 22:40): o recrutador NÃO digita o prefixo "IMP-" para achar
//     um currículo importado. A função codigoImpDeEntrada normaliza a
//     entrada — código completo ("IMP-0049", qualquer caixa) ou SÓ OS
//     NÚMEROS da sequência ("49", "049", "0049", "12345"; zeros à
//     esquerda não importam) — para o código canônico da série. Vale na
//     CONSULTA pelo código (lookupParticipant resolve participante E
//     importado com a mesma sequência de dígitos: achando os dois,
//     devolve os dois no campo curriculoImportado — nunca esconde um
//     por causa do outro; achando só o importado, responde 200 com
//     participant=null em vez do 404 de participante) e na PESQUISA da
//     pasta de importados (listCurriculosImportados casa a sequência
//     EXATA, além da busca por texto de sempre). Código de participante
//     continua resolvendo participante, e "IMP-0049" completo continua
//     funcionando nos dois lugares.
// 15) TRAVA DE REPETIDOS NA IMPORTAÇÃO (pedido do Augusto em 21 dez
//     2026, 22:46): arquivo EXATAMENTE igual (mesmos bytes) a um
//     currículo já importado NÃO é guardado de novo. Cada importado tem
//     o SHA-256 do conteúdo no meta (hashConteudo) e o índice
//     panel:cvimp:byhash:<hash> -> id (módulo api/_curriculo.js). Na
//     importCurriculos, ANTES de guardar, o hash do arquivo é
//     consultado: existindo, o arquivo volta no relatório do lote como
//     recusado com erro "repetido" e a mensagem "Repetido — já
//     importado como IMP-XXXX" (a tela já mostra o motivo por arquivo,
//     sem derrubar o lote) — e NÃO consome número da série IMP. Vale
//     também para duplicado DENTRO do mesmo lote/envio (a conferência
//     e a gravação acontecem sob a trava por hash, em sequência).
//     Arquivo diferente, ainda que da mesma pessoa, NÃO é repetido: a
//     trava é do arquivo, não da pessoa. Os importados anteriores à
//     trava (a primeira leva, IMP-0001..) ganham o hash pelo BACKFILL
//     idempotente garantirIndiceHashImportados: a importação o dispara
//     uma única vez (flag panel:cvimp:hashidx:v1) e a ação de
//     administração backfillHashImportados (chave do painel) o força e
//     devolve as contagens. Excluir um importado apaga também a entrada
//     do hash DO ÍNDICE DA BASE — mas, desde o item 23 (22 dez 2026),
//     reimportar o mesmo arquivo NÃO entra direto: a impressão
//     durável da exclusão o manda para a QUARENTENA da diretoria.
// 16) BUSCA POR CEP COM RAIO + VER CURRÍCULO COMPLETO (pedido do
//     Augusto em 21 dez 2026, 22:45, com os refinos das 22:48 — ideia
//     convergente do Fábio, da Letícia e da Aline; caso concreto da
//     Aline: escritório em Pinheiros, candidatos a até 10 km):
//     - Ação buscarPorCep: o recrutador digita o CEP DA VAGA (passo 1:
//       onde o candidato vai TRABALHAR) e o RAIO DE MORADIA (passo 2:
//       onde o candidato MORA) — chips de 5 a 60 km na tela OU qualquer
//       valor de 1 a 2.000 km digitado (vale achar quem mora em Porto
//       Seguro, a mais de 1.000 km da vaga). A busca cobre as DUAS
//       coleções (recepcionados panel:cv* + importados panel:cvimp*),
//       cada resultado com o selo da coleção e a distância em km,
//       ordenado do mais perto para o mais longe.
//     - Candidato sem CEP no currículo, ou com CEP que a fonte não
//       localiza, NUNCA some: volta na seção separada semLocalizacao,
//       com o motivo. CEP da vaga inválido ou não localizado: erro
//       claro (400), sem travar a tela.
//     - Coordenadas do CEP: fontes gratuitas em cadeia — AwesomeAPI
//       (lat/lng em nível de rua), ArcGIS World (endpoint aberto da
//       Esri, nível de rua; entrou porque a AwesomeAPI não respondeu
//       utilizável a partir da rede da Vercel na verificação ao vivo)
//       e BrasilAPI CEP v2 como última reserva (as coordenadas dela
//       são o CENTRO DA CIDADE — aproximação, com TTL curto no
//       cache). Resultado (positivo
//       OU negativo definitivo) fica CACHEADO no KV em
//       panel:cepgeo3:<cep8>: consulta externa é uma vez por CEP, não
//       uma por busca. Falha de REDE não é cacheada (não envenena o
//       cache). Distância: haversine.
//     - O CEP do recepcionado: envios novos já guardam os dados
//       extraídos na meta (participante.js, triarCurriculoCompleto);
//       metas antigas sem dados são completadas NA BUSCA — o arquivo é
//       lido, os dados extraídos e gravados de volta na meta uma única
//       vez (atualizarDadosCurriculo). O importado já nascia com dados.
//     - VER CURRÍCULO COMPLETO: além do download que já existia, os
//       GETs verCurriculo/verCurriculoImportado servem o MESMO arquivo
//       com Content-Disposition: inline (PDF e imagem abrem em tela no
//       navegador, na mesma sessão do download) e as ações
//       textoCurriculo/textoCurriculoImportado devolvem o texto
//       COMPLETO extraído do arquivo (sem o truncamento do índice de
//       busca) — é a leitura de quem está em Word ou prefere o texto.
//       Foto não tem texto: a tela manda abrir o arquivo.
//     - MAPA (refino do Augusto, 22:50): a resposta da busca traz as
//       coordenadas (nível de CEP) de cada candidato localizado e o
//       centro da vaga; a tela desenha um mapa aberto (Leaflet +
//       OpenStreetMap, gratuito, sem chave) com a vaga no centro, o
//       círculo do raio e um pino por candidato — clicar no pino
//       destaca o candidato na lista. O mapa é só uma camada visual
//       sobre a MESMA busca: se ele falhar (sem rede de tiles, CDN
//       fora), a lista segue completa sozinha. Quem está em
//       semLocalizacao não tem ponto e não entra no mapa.
//     - CRUZAMENTO CIDADE × ESTADO (refino do Augusto, 22:51): numa
//       base grande, a maioria dos currículos NÃO tem CEP — e quem
//       não tem CEP não pode ficar invisível. Do CEP da vaga saem
//       também a CIDADE e a UF da vaga (a fonte devolve os dois), e a
//       resposta agrupa NESTA ORDEM: (1) dentro — com CEP, dentro do
//       raio, distância medida, no mapa; (2) mesmaCidade — NÃO medido
//       (sem CEP, ou CEP não localizado), mas da mesma cidade da vaga,
//       selo "achado pela cidade — sem CEP: distância não medida";
//       (3) mesmoEstado — idem, pelo estado, selo "achado pelo estado
//       — sem CEP". Quem teve a distância MEDIDA e ficou fora do raio
//       não cai nos grupos 2/3. Sem CEP e sem cidade/UF que cruze:
//       segue na seção semLocalizacao, visível como sempre. O fluxo
//       que o desenho viabiliza: o recrutador chama o candidato do
//       grupo 2/3 no WhatsApp e pergunta o CEP dele para confirmar
//       bairro/região — por isso o selo deixa óbvio que ali NÃO houve
//       medição.
//     - PRIVACIDADE DO MAPA (observação do Fábio, confirmada pelo
//       Augusto, 22:53): o marcador da vaga é rotulado pela RUA +
//       BAIRRO do CEP (a fonte devolve os dois e eles viajam na
//       resposta como vagaRua/vagaBairro) — nunca o número/prédio
//       exato da empresa; os pinos dos candidatos são o ponto do CEP
//       deles (rua/região), nunca a casa de ninguém. A tela traz a
//       nota "Pesquisa interna da empresa — o candidato não vê esta
//       busca." A busca inteira vive só no painel logado; a Área do
//       Participante não lê nada disto.
//     - PASTAS NO RESULTADO + TOTAL "ATÉ" (entendimento do Fábio,
//       confirmado pelo Augusto, 22:54): cada resultado recepcionado
//       traz os botões das pastas do recrutador (a MESMA ação
//       toggleFolder do cartão; o estado vem em myFolders) — mandar
//       pra pasta sem sair da busca. Importado NÃO tem código de
//       participante e as pastas são por código: o cartão dele mostra
//       a explicação curta em vez de botão morto (a fusão
//       importado×participante segue etapa futura, Etapa 7 da
//       ARQUITETURA). E o raio é sempre ATÉ X km (de zero até o
//       valor): a tela abre os resultados com o total "Tem N
//       candidatos até X km desta vaga".
// 17) REGISTRO DE CONTRATAÇÃO COMPLETO (pedido do Augusto em 21 dez
//     2026, 23:37; melhoria ESTRITAMENTE ADITIVA — constrição expressa
//     dele na mesma noite: "Não pode atrapalhar nada. Sistema,
//     acessos, nada." Nada de login, senhas, seed, sessões ou regras
//     de acesso foi tocado):
//     - REGIMES DE CONTRATAÇÃO: o seletor do registro de contratação
//       tinha só CLT e PJ; a lista fechada REGIMES_CONTRATACAO junta
//       os modelos reais do mercado brasileiro, cada um com base
//       legal conferida em fonte oficial (planalto.gov.br):
//       Temporário (Lei nº 6.019/1974), Intermitente (CLT, art. 443,
//       § 3º, e art. 452-A, da Lei nº 13.467/2017), Estágio (Lei nº
//       11.788/2008), Aprendiz (Lei nº 10.097/2000; CLT, art. 428),
//       Autônomo (CLT, art. 442-B, da Lei nº 13.467/2017) e Diarista
//       (trabalho eventual por diária; LC nº 150/2015, art. 1º —
//       acima de 2 dias por semana na mesma casa é empregado
//       doméstico). O regime gravado continua indo para o registro
//       (cross.hiring) e para o snapshot do grupo, como sempre.
//     - NÃO CONTRATOU → MOTIVOS + ALERTA NA HORA: no mesmo fluxo do
//       cartão, o desfecho "não contratou" ganhou registro próprio
//       (registerNaoContratacao/removeNaoContratacao, campo
//       cross.naoContratacao, com a MESMA trava de dono do registro
//       de contratação: outro recrutador não sobrescreve — 409
//       nomeando quem registrou; desfazer, só quem registrou ou o
//       admin). Os motivos ficam no registro; e, do mesmo bloco da
//       tela, o recrutador pode registrar JUNTO o ALERTA DO GRUPO
//       (a ação setGroupAlert de sempre, com a lista fechada de
//       motivos do alerta e o texto curto) — visível só dentro do
//       grupo, nunca na Área do Participante.
//     - PERMISSÃO (decisão do Augusto, conferida no código): registrar
//       alerta do grupo e motivos NÃO exige nível diretoria — a ação
//       setGroupAlert nunca teve essa trava: qualquer recrutador
//       logado e identificado registra. Diretoria segue exigida SÓ
//       para importar e excluir, como ele definiu. Editar/remover o
//       alerta segue a regra de sempre (quem registrou, ou o admin).
// 18) CONSULTA AUTOMÁTICA + PASTAS EM TODO LUGAR + ABA "📄 CONTRATOS
//     PARA ASSINAR" (pedidos do Augusto em 22 dez 2026, 00:44–00:55;
//     melhoria ESTRITAMENTE ADITIVA — a mesma constrição do item 17:
//     login, senhas, seed, sessões e regras de acesso INTOCADOS):
//     - CONSULTA AUTOMÁTICA ("abriu, contou" — reforço do Fábio): a
//       consulta de antes registrava a visualização UMA vez por
//       recrutador (dedupe por userId em cross.consultations). Agora
//       TODA abertura do cartão completo ACRESCENTA uma entrada
//       {userId, nome, nomeFantasia, ts} — abriu de novo, registra de
//       novo; guardadas as 50 mais recentes. É o MESMO mecanismo que a
//       Área do Participante já lê (consultar → visualizacoes), então
//       as aberturas do painel alimentam a visão do participante sem
//       mecanismo paralelo. A resposta da consulta ganha
//       cross.consultations (mais recente primeiro) para a seção
//       "👁️ Quem viu" do cartão; consultedByOthers segue UM por
//       recrutador (o selo de sempre). Ver o cartão NÃO reserva nem
//       trava nada: quem só viu, e nada fez, deixa o candidato livre
//       para os outros — a vista fica registrada, só isso.
//     - IMPORTADO: não tem cross (não é participante) — a abertura do
//       cartão completo dele grava a vista na própria meta
//       (visualizacoes, em api/_curriculo.js), pela consulta que o
//       devolve (lookupParticipant) e pela ação
//       registrarConsultaImportado, que a tela chama ao abrir o cartão
//       completo a partir da pasta ou da busca por CEP. O importado
//       NÃO é avisado de nada (não entrou pela ferramenta).
//     - PASTAS EM TODO LUGAR: a pasta pessoal guarda a CHAVE do
//       registro — código numérico do participante ou o código da
//       série IMP ("IMP-0049") do importado, na MESMA lista
//       st.folders[<pasta>] (ação nova toggleFolderImportado; a
//       toggleFolder de sempre não muda). listMyFolders resolve os
//       dois tipos; a busca por CEP devolve myFoldersImp nos itens
//       importados. Pasta de importado NÃO gera convite (convite é do
//       cross do participante) nem aparece na Área de ninguém.
//       Excluir o importado limpa as menções ao código IMP nas pastas.
//     - ABA "📄 CONTRATOS PARA ASSINAR" (nome do Augusto, 00:55 — o
//       destino dela é a assinatura; NESTA leva ela é a pasta segura
//       dos documentos da contratação): documentos POR CONTRATAÇÃO
//       (cross.hiring do participante), guardados na coleção própria
//       de api/_curriculo.js (panel:doc*), com CATEGORIA de lista
//       fechada (CATEGORIAS_DOCUMENTO). Anexar/listar: qualquer
//       recrutador logado e identificado, com contratação registrada
//       (anexar sem contratação = 400). Ver/baixar: só com sessão
//       (GET com token, 401 sem). Excluir documento: SÓ nível
//       diretoria desbloqueado (403 sem). Categoria "Modelo de
//       contrato" alimenta a biblioteca de modelos da aba, visível a
//       todos os recrutadores logados. A exclusão DEFINITIVA do
//       participante apaga também os documentos da contratação dele
//       (nos dois caminhos: painel e Área). ASSINATURA digital por
//       dentro do painel é FASE FUTURA (fim de jan/fev 2027 — ver
//       ARQUITETURA.md, Etapa 16): não construída nesta leva.
// 19) CONTATOS DE RECUPERAÇÃO DE SENHA (ordem do Augusto em 22 dez
//     2026, 01:51: "pode atualizar isso agora"; melhoria ESTRITAMENTE
//     ADITIVA — a mesma constrição dos itens 17/18: login, senhas
//     atuais — principal e diretoria —, seed existente, sessões e
//     regras de acesso INTOCADOS):
//     - TODO usuário do painel (não só diretoria) cadastra UM E-MAIL
//       e UM CELULAR de recuperação, guardados no registro dele
//       (user.recuperacao = {email, celular, atualizadoEm}, no KV).
//       Servem para recuperar a senha (a principal e, quem tem, a de
//       diretoria) — a RECUPERAÇÃO em si (envio do código para o
//       e-mail/celular cadastrado) é ETAPA FUTURA (ver ARQUITETURA.md,
//       Etapa 17): NENHUM envio de recuperação existe nesta leva, só
//       o cadastro e a exigência abaixo.
//     - EXIGÊNCIA NO PRÓXIMO ACESSO: quem ainda NÃO tem os dois
//       contatos é cobrado na etapa de identificação — os campos
//       emailRecuperacao/celularRecuperacao viram OBRIGATÓRIOS no
//       saveIdentification, com o aviso dele: "Para concluir seu
//       acesso, cadastre um e-mail e um celular seus — são eles que
//       recuperam sua senha se você esquecer." Sem os dois válidos
//       (e-mail válido; celular com DDD, 10–11 dígitos), a
//       identificação NÃO conclui: 400 e NADA é salvo. Quem já
//       cadastrou NÃO é cobrado de novo — e pode ATUALIZAR os dois
//       na mesma tela (atualizar exige preencher os DOIS de novo:
//       a tela nunca recebe os valores completos, então não existe
//       "trocar um e manter o outro" a partir do formulário).
//     - PRIVACIDADE: os valores completos NUNCA voltam em resposta
//       nenhuma. Login, "me" e o saveIdentification devolvem só a
//       visão MASCARADA (publicRecuperacao: e-mail com o miolo
//       oculto e celular só com os 4 últimos dígitos) + a marca
//       needsRecuperacao. O seed NÃO cria nem apaga contatos: usuário
//       novo nasce sem (recuperacao: null) e o re-seed preserva o
//       registro inteiro, como já preserva a identificação.
// 22) PORTÃO DE ENTRADA DOS CONTATOS DE RECUPERAÇÃO (correção exigida
//     pelo Augusto em 22 dez 2026, 02:51 — ele entrou com login +
//     segunda senha de diretoria e NÃO foi cobrado, porque a Etapa 17
//     cobrava os contatos só no SALVAR a identificação, e a dele já
//     estava salva): a cobrança agora é NA ENTRADA, antes de USAR o
//     painel. Enquanto o usuário logado estiver SEM os contatos
//     válidos (temRecuperacao = false), TODA ação do painel —
//     consultas, pastas, importações, exclusões, admin, downloads e
//     visualizações por GET, e até o unlockDiretoria — responde 403
//     com needsRecuperacao e o aviso dele. EXCEÇÕES (as únicas): o
//     saveIdentification (é por ele que a pessoa cadastra os
//     contatos), o "me" (é ele que diz à tela que falta completar) e
//     o logout. Quem já cadastrou NÃO é cobrado de novo — o portão
//     nem aparece. O portão fica DEPOIS do portão da identificação:
//     quem não tem nem identificação cai primeiro no 403
//     needsIdentification de sempre (a tela de identificação colhe
//     identificação + contatos juntos, no mesmo salvar). Senhas,
//     sessões, seed e as demais regras INTOCADOS — o portão é uma
//     conferência a mais sobre o registro que já existe.
// 23) TRAVA DE RETORNO DE EXCLUÍDOS — QUARENTENA DA DIRETORIA
//     (ordem do Augusto em 22 dez 2026, 10:50): excluído NÃO volta
//     sozinho. Toda exclusão definitiva deixa uma IMPRESSÃO DURÁVEL
//     que sincronização e limpeza NUNCA apagam:
//       - importado excluído: panel:excl:hash:<sha256> com nome,
//         celular, arquivo, código IMP e quem/quando excluiu (gravada
//         na excluirCurriculoImportado, ANTES de apagar; as exclusões
//         da LIMPEZA de 22 dez 2026 foram semeadas do backup pré-
//         limpeza pela ação de administração semearRegistroExcluidos);
//       - participante excluído: as LÁPIDES de sempre (panel:tomb +
//         panel:tombcel + índice) SÃO a impressão — celular + código.
//     CONFERÊNCIA NA IMPORTAÇÃO: cada arquivo da importCurriculos é
//     conferido contra as impressões ANTES de entrar — hash igual ao
//     de um importado excluído OU celular extraído igual ao de um
//     participante excluído → o arquivo NÃO entra na base e NÃO é
//     recusado em silêncio: vai para a QUARENTENA (coleção própria
//     em api/_curriculo.js, panel:quar*) com nome/celular/origem e
//     DE QUAL EXCLUSÃO VEIO, e o relatório do lote o marca com erro
//     "quarentena". A MESMA conferência vale para o NOVO ENVIO do
//     próprio candidato (api/participante.js, concluirEnvio): o
//     celular com lápide continua barrado com o 403 de sempre, mas a
//     tentativa é REGISTRADA na quarentena para a diretoria ver.
//     READMISSÃO: só na tela da quarentena e só com o nível diretoria
//     DESBLOQUEADO (a mesma segunda senha de 8 dígitos de importar/
//     excluir): "Autorizar retorno" (readmitirQuarentena) faz o item
//     entrar na base normalmente — importado volta como currículo
//     importado NOVO (número IMP novo) e, se a exclusão era de
//     participante, as lápides daquele celular são levantadas;
//     tentativa de envio readmitida levanta as lápides e a pessoa
//     envia de novo pelo fluxo normal. "Manter excluído"
//     (manterExcluidoQuarentena) tira o item da espera SEM apagar a
//     impressão: importado de novo, cai na quarentena de novo.
//     Recrutador comum NÃO vê a quarentena: listarQuarentena e as
//     decisões respondem 403 sem o desbloqueio, e a aba nem aparece
//     na tela dele. Login, senhas, seed e acessos INTOCADOS.
// 24) BOTÃO "📣 ANUNCIAR VAGA" — PEDIDOS DE ANÚNCIO PARA A CENTRAL
//     (ideia do diretor de RH parceiro, aprovada pelo Augusto em
//     23 dez 2026 de manhã e AUTORIZADA para inclusão no painel por
//     ele às 12:23 do mesmo dia; prévia aprovada em
//     hidden_files/previa-botao-anunciar-vaga-23dez/). Melhoria
//     ESTRITAMENTE ADITIVA: login, senhas (principal e diretoria),
//     seed, sessões, SMS e todas as ações existentes INTOCADOS.
//     Desenho:
//     - O recrutador monta o anúncio DENTRO do painel, a partir de
//       MODELOS prontos da galeria (ANUNCIO_MODELOS, constantes
//       abaixo — os 5 modelos-base no padrão visual dos criativos
//       aprovados: título gigante, salário em destaque, requisitos ×
//       benefícios, faixa de WhatsApp, selo com o código da vaga).
//       A identidade do pedido sai do LOGIN (nome, empresa, CNPJ e
//       centro de custo da identificação salva) — ele não digita
//       nada disso. A UNIDADE sai do cadastro do grupo (as unidades
//       das identificações do grupo, com código de 2 dígitos pela
//       ordem do cadastro); endereço/WhatsApp da unidade são
//       puxados do pedido mais recente daquela unidade (o cadastro
//       de unidades não guarda endereço — nada é inventado: sem
//       histórico, os campos abrem vazios para ele digitar).
//     - ENVIAR NÃO É PUBLICAR: o pedido vai para a CENTRAL do
//       Chance na Vaga com status "Recebido" e anda pelo fluxo
//       Recebido → Em pré-análise → Aprovado → Publicado. Quem
//       avança o status é SÓ o admin (a central), nas ações
//       adminListarPedidosAnuncio/adminAvancarStatusAnuncio —
//       recrutador NÃO tem ação de publicar, em hipótese nenhuma
//       (regra de rota do Augusto, 23 dez 2026, 08:45). A aba
//       "📣 Pedidos de anúncio" só aparece para o admin.
//     - O pedido mora em panel:anuncio:<id>, com índices
//       panel:anuncio:index (todos) e panel:anuncio:byuser:<userId>
//       (do dono). O CRIATIVO FINAL vai anexo como imagem PNG
//       renderizada no navegador do recrutador, em pedaços base64
//       (panel:anuncio:img:<id>:<n>, no mesmo espírito dos arquivos
//       de currículo) e sai pelo GET verCriativoAnuncio (sessão do
//       painel; só o dono do pedido ou o admin). Sem PNG (navegador
//       que não conseguiu renderizar), o pedido guarda os dados e a
//       central remonta o criativo deles na própria aba.
//     - HISTÓRICO E ALERTA DE REPETIÇÃO: o contexto da tela
//       (anuncioContexto) devolve os usos recentes dos modelos no
//       escopo do GRUPO do usuário (ou só os dele, sem grupo). A
//       tela mostra a última publicação de cada modelo e, se o
//       MESMO modelo for usado para a MESMA vaga na MESMA região
//       (cidade/UF extraída do endereço), mostra o alerta da
//       prévia — sem travar: ele pode usar outro modelo ou
//       continuar mesmo assim (a escolha fica gravada no pedido
//       para a pré-análise da central ver). Região diferente =
//       selo verde, sem alerta. O servidor RECONFERE a repetição
//       no envio e grava o retrato dela no pedido.
//     - CUSTO: o pedido registra o centro de custo da unidade e o
//       rótulo "Custo por publicação: a definir" — valor nenhum é
//       inventado (o Augusto definiu que custo é outra história).
//     - EXCLUIR PEDIDO (casa limpa da central): o dono exclui o
//       próprio pedido enquanto ele está "Recebido" (enviou errado,
//       desiste); o admin exclui qualquer um. A exclusão apaga o
//       pedido, a imagem e os índices — é o caminho usado também
//       para limpar pedidos de TESTE da verificação no ar.
//     Ações novas (todas POST, depois dos portões de identificação
//     e de recuperação, como as demais): anuncioContexto,
//     criarPedidoAnuncio, meusPedidosAnuncio, excluirPedidoAnuncio,
//     adminListarPedidosAnuncio, adminAvancarStatusAnuncio. GET
//     novo: verCriativoAnuncio.
// 20) CONSULTA PELO CELULAR E PELO NOME COMPLETO (pedido do Augusto
//     em 22 dez 2026, 02:51; melhoria ESTRITAMENTE ADITIVA — login,
//     senhas, seed, sessões e regras de acesso INTOCADOS): a consulta
//     do painel era só pelo código (participante ou IMP). Entram duas
//     ações NOVAS, buscarPorCelular e buscarPorNome, e a tela de
//     consulta deixa as TRÊS opções claras (código, celular, nome).
//     - As duas ações só RESOLVEM quem é a pessoa — NÃO registram
//       consulta nenhuma: quem registra no "quem viu" é a ABERTURA do
//       cartão, pelos caminhos de sempre (lookupParticipant para o
//       participante, registrarConsultaImportado para o importado),
//       igual à busca por CEP (item 16): achou, abriu, contou.
//     - CELULAR: o número é normalizado com soDigitos (máscara e o 55
//       inicial saem) e precisa ter 10 ou 11 dígitos (DDD + número),
//       senão 400. Participante: as DUAS fontes de sempre — o índice
//       panel:bycel (gravado quando o envio pela ferramenta conclui)
//       e a varredura do índice geral (quem só veio pela
//       sincronização do Forms/planilha não está no bycel). Importado:
//       o índice panel:cvimp:bycel via listarIdsImportadosPorCelular.
//       Lápide de exclusão sempre vence, nas duas coleções.
//     - NOME: busca sem acento e sem caixa (textoChave). Casa quando o
//       nome registrado CONTÉM o texto buscado ou quando TODAS as
//       palavras buscadas aparecem no nome (a ordem digitada nem
//       sempre é a do cadastro). Mínimo de 3 letras, senão 400. Cada
//       lista volta com no máximo 30 nomes (a tela avisa se truncou)
//       — havendo mais de um, a tela LISTA as coincidências para o
//       recrutador escolher; um só resultado abre o cartão direto.
//     - Nada achado (nenhuma das duas coleções) = 404 com a frase de
//       sempre. As ações ficam DEPOIS do portão de identificação,
//       como toda ação de consulta.
// 25) PASTA VERMELHA "🔴 CANDIDATOS EM ALERTA" (pedido do Augusto em
//     23 dez 2026, 15:32–15:35; ESTRITAMENTE ADITIVA — login, senhas,
//     seed, sessões e regras de acesso INTOCADOS): a aba nova do
//     painel é a CASA VISÍVEL do motor do item 9 (alerta do grupo):
//     lista, para o usuário do grupo, TODOS os alertas ativos do
//     grupo dele (mesma raiz de CNPJ) e as entradas dormentes da
//     lista importada do grupo (item 10), cada um com nome, celular,
//     motivo, quem colocou, quando e empresa/unidade de origem.
//     - TEXTO FIXO no topo da aba (redação do Augusto, 23 dez 2026):
//       explica que ali só fica candidato com problema SÉRIO e que
//       sem motivo escrito ninguém entra. Não é editável na tela.
//     - ENTRADA: pelo cartão do candidato — participante OU currículo
//       importado (a ação setGroupAlert de sempre passa a aceitar
//       também o código da série IMP); o motivo é o da lista fechada
//       do item 9 (sem motivo válido, 400 — "sem motivo, não entra").
//       Os alertas que nascem pelo bloco "Não contratou?" (que chama
//       a mesma ação) e as entradas da importação de lista aparecem
//       na aba automaticamente. Índice novo, só de leitura da aba:
//       panel:galert:index:<raiz> (SET de códigos com alerta no
//       grupo; a listagem também varre participantes e importados e
//       CURA o índice, para alertas anteriores a esta etapa).
//     - REMOÇÃO da pasta: só quem registrou, o admin (Augusto) ou o
//       nível DIRETORIA desbloqueado nesta sessão — a remoção segue
//       SUAVE, com removidoPor (quem/quando) e histórico gravados no
//       registro, como já era no item 9.
//     - VISIBILIDADE: a de sempre do item 9/10 — só o MESMO grupo
//       enxerga (a aba, a lista e o banner); outro grupo não recebe
//       nada (403 se endereçar grupo alheio); o candidato NUNCA vê
//       (a Área não conhece este recurso). A aba só aparece para
//       quem tem grupo (identificação com CNPJ válido) ou admin.
//     - Ação nova: listGroupAlerts. O lookupParticipant passa a
//       devolver também groupAlertImportado (o banner do cartão do
//       IMPORTADO) e o selo podeRemover no groupAlert; a pasta de
//       importados marca alertaGrupo nos itens do grupo de quem vê.

const crypto = require('crypto');
const curriculo = require('./_curriculo.js');
const scoreMotor = require('./_score.js');
// ETAPA 104 (31 dez 2026): funil da validação de celular — os
// contadores vivem em api/_validacao.js (quem escreve é a Área do
// Participante); aqui só se LÊ, na ação admin-only funilValidacao.
const validacaoFunil = require('./_validacao.js');

const PBKDF2_ITER = 210000;
const SESSION_TTL_S = 12 * 60 * 60;
const LOGIN_MAX_FAILS = Number(process.env.PANEL_LOGIN_MAX_FAILS || 5);
const LOGIN_LOCK_S = Number(process.env.PANEL_LOGIN_LOCK_S || 900);
const LOGIN_FAIL_WINDOW_S = 15 * 60;
// Motivos do ALERTA DO GRUPO (lista fechada — ver item 9 do cabeçalho).
// Lista fechada de propósito: o alerta é uma afirmação grave sobre uma
// pessoa; a categoria vem do menu e o texto livre é curto (máx. 500).
const ALERTA_MOTIVOS = ['processou-empresa', 'furto-ou-dano', 'conduta-grave', 'nao-contratar-outro'];
const ALERTA_MOTIVO_LABELS = {
  'processou-empresa': 'Processou a empresa',
  'furto-ou-dano': 'Furto ou dano à empresa',
  'conduta-grave': 'Conduta grave',
  'nao-contratar-outro': 'Não contratar (outro motivo registrado)',
};
// Regimes/modelos de contratação do registro de contratação (item 17
// do cabeçalho): lista fechada, só modelos reais do mercado brasileiro,
// cada um com base legal em fonte oficial (planalto.gov.br). CLT e PJ
// são os dois que já existiam; os demais foram pedidos pelo Augusto.
const REGIMES_CONTRATACAO = [
  'CLT',          // contrato de trabalho padrão (CLT)
  'PJ',           // prestação de serviços por pessoa jurídica
  'Temporário',   // Lei nº 6.019/1974
  'Intermitente', // CLT, art. 443, § 3º, e art. 452-A (Lei nº 13.467/2017)
  'Estágio',      // Lei nº 11.788/2008
  'Aprendiz',     // Lei nº 10.097/2000 (CLT, art. 428)
  'Autônomo',     // CLT, art. 442-B (Lei nº 13.467/2017)
  'Diarista',     // trabalho eventual por diária (LC nº 150/2015, art. 1º)
];
// ------------------------------------------------- anunciar vaga (item 24)
// Fluxo do pedido de anúncio: a central anda um passo de cada vez,
// nesta ordem — nada de pular etapa nem voltar (o histórico de cada
// passo fica gravado no pedido, com data/hora e quem avançou).
const ANUNCIO_STATUS_FLUXO = ['Recebido', 'Em pré-análise', 'Aprovado', 'Publicado'];
const ANUNCIO_CUSTO_ROTULO = 'Custo por publicação: a definir';
const ANUNCIO_FUNDOS = ['liso', 'escritorio', 'callcenter', 'recepcao'];
const ANUNCIO_FUNDO_CORES = ['modelo', 'ba', 'pb'];
// GALERIA DE MODELOS-BASE (item 24): os 5 modelos no padrão visual
// aprovado (prévia v2 + os 3 criativos-teste do diretor de RH, todos
// aprovados pelo Augusto em 23 dez 2026). O "exemplo" é o texto de
// partida de cada modelo: abrir o modelo carrega cargo, salário,
// horário, regime, descrição, requisitos e benefícios no editor —
// endereço e WhatsApp NUNCA vêm do exemplo (vêm da unidade escolhida
// ou da digitação do recrutador: número fictício de prévia não pode
// vazar para um anúncio de verdade).
const ANUNCIO_MODELOS = [
  {
    id: 'negociador', codigo: 'CDV0201', familia: 'azul', familiaRotulo: 'Azul/Amarelo',
    cargo: 'Negociador(a) de Alta Performance',
    areas: ['negociador', 'negociacao', 'vendas', 'vendedor', 'comercial', 'representante comercial', 'cobranca'],
    exemplo: {
      salario: 'R$ 3.800,00', salarioRotulo: 'Garantia fixa', salarioComp: '+ comissão sem teto',
      horario: 'Segunda a sexta, horário comercial', regime: 'PJ', quantidade: 5,
      descricao: 'Buscamos profissionais com perfil comercial, excelente comunicação, poder de negociação e foco em resultados para atuar com cobrança ativa e receptiva.',
      requisitos: ['Maior de 18 anos', 'Boa comunicação', 'Perfil comercial e foco em resultados', 'Disponibilidade presencial'],
      beneficios: 'Treinamento completo, premiações por metas, plano de carreira e vale-transporte',
      beneficiosLista: ['Treinamento completo', 'Premiações por metas', 'Plano de carreira', 'Vale-transporte'],
      boxes: [
        { ic: '💰', rot: 'Garantia fixa', val: 'R$ 3.800' },
        { ic: '📈', rot: 'Comissão de', val: '13% a 16%' },
        { ic: '🏆', rot: 'Média de ganhos', val: '+ R$ 8.000' },
      ],
    },
  },
  {
    id: 'agente-negociacoes', codigo: 'CDV0205', familia: 'azul', familiaRotulo: 'Azul/Amarelo',
    cargo: 'Agente de Negociações',
    areas: ['agente de negociacoes', 'negociacoes', 'atendente de negociacoes', 'teleatendimento', 'call center', 'operador de telemarketing', 'cobranca'],
    exemplo: {
      salario: 'R$ 3.800,00', salarioRotulo: 'Garantia fixa', salarioComp: 'contrato PJ',
      horario: 'Segunda a sexta, horário comercial', regime: 'PJ', quantidade: 5,
      descricao: 'Atendente de negociações: atendimento e negociação com clientes por telefone, com foco em acordos.',
      requisitos: ['Maior de 18 anos', 'Boa comunicação', 'Facilidade com telefone e WhatsApp', 'Foco em resultados'],
      beneficios: 'Treinamento completo, premiações por metas e vale-transporte',
      beneficiosLista: ['Treinamento completo', 'Premiações por metas', 'Vale-transporte'],
      boxes: [
        { ic: '💰', rot: 'Garantia fixa', val: 'R$ 3.800' },
        { ic: '🗓️', rot: 'Frequência', val: '5x por semana' },
        { ic: '🎧', rot: 'Atuação', val: 'Teleatendimento' },
      ],
    },
  },
  {
    id: 'recepcionista', codigo: 'VG0203', familia: 'petroleo', familiaRotulo: 'Verde-petróleo/Laranja',
    cargo: 'Recepcionista',
    areas: ['recepcionista', 'recepcao', 'atendimento ao publico'],
    exemplo: {
      salario: 'R$ 2.300,00', salarioRotulo: 'Salário', salarioComp: 'por mês · CLT',
      horario: 'Segunda a sexta, horário comercial', regime: 'CLT', quantidade: 2,
      descricao: 'Recepção e atendimento ao público, atendimento telefônico, agendamentos e apoio administrativo.',
      requisitos: ['Ensino médio completo', 'Boa comunicação', 'Organização e pontualidade', 'Experiência com atendimento é um diferencial'],
      beneficios: 'Vale-transporte, vale-refeição e convênio médico',
      beneficiosLista: ['Vale-transporte', 'Vale-refeição', 'Convênio médico'],
      boxes: [
        { ic: '📅', rot: 'Jornada', val: '5×2' },
        { ic: '🕘', rot: 'Horário', val: 'Comercial' },
        { ic: '🏢', rot: 'Modalidade', val: 'Presencial' },
      ],
    },
  },
  {
    id: 'auxiliar-administrativo', codigo: 'CDV0202', familia: 'limao', familiaRotulo: 'Preto/Verde-limão',
    cargo: 'Auxiliar Administrativo',
    areas: ['auxiliar administrativo', 'assistente administrativo', 'administrativo', 'escritorio', 'auxiliar de escritorio'],
    exemplo: {
      salario: 'R$ 2.200,00', salarioRotulo: 'Salário', salarioComp: 'por mês · CLT',
      horario: 'Segunda a sexta, das 9h às 18h', regime: 'CLT', quantidade: 3,
      descricao: 'Rotinas administrativas, atendimento ao público, organização de documentos e apoio à equipe do escritório.',
      requisitos: ['Ensino médio completo', 'Pacote Office', 'Organização e atenção', 'Boa comunicação'],
      beneficios: 'Vale-transporte, vale-refeição, convênio médico e plano de carreira',
      beneficiosLista: ['Vale-transporte', 'Vale-refeição', 'Convênio médico', 'Plano de carreira'],
      boxes: [
        { ic: '🕘', rot: 'Horário', val: 'Seg a sex' },
        { ic: '🧑‍🤝‍🧑', rot: 'Vagas abertas', val: '3 vagas' },
        { ic: '🏢', rot: 'Modalidade', val: 'Presencial' },
      ],
    },
  },
  {
    id: 'parceiro-home-office', codigo: 'CDV0204', familia: 'dourado', familiaRotulo: 'Azul/Dourado',
    cargo: 'Parceiro Comercial Autônomo · Home Office',
    areas: ['home office', 'parceiro comercial', 'autonomo', 'remoto', 'vendas online'],
    exemplo: {
      salario: '15%', salarioRotulo: 'Comissão de até', salarioComp: 'sobre vendas · bônus mensal de R$ 300 a R$ 500',
      horario: 'Horários livres (home office)', regime: 'Autônomo', quantidade: 10,
      descricao: 'Atuação independente na divulgação e comercialização dos produtos e serviços da plataforma — sem controle de jornada e sem exclusividade.',
      requisitos: ['Celular próprio com internet', 'Boa comunicação verbal e escrita', 'Facilidade com WhatsApp', 'Organização e responsabilidade'],
      beneficios: 'Comissão de até 15% sobre vendas, bônus mensal de R$ 300 a R$ 500, sem exclusividade e treinamento incluso',
      beneficiosLista: ['Comissão de até 15% sobre vendas', 'Bônus mensal de R$ 300 a R$ 500', 'Sem exclusividade', 'Treinamento sobre os produtos'],
      boxes: [
        { ic: '💰', rot: 'Bônus mensal', val: 'R$ 300–500' },
        { ic: '🎓', rot: 'Treinamento', val: 'Incluso' },
        { ic: '⚡', rot: 'Início', val: 'Imediato' },
      ],
    },
  },
];
function anuncioModelo(id) {
  return ANUNCIO_MODELOS.find((m) => m.id === id) || null;
}
// Região de um endereço para o alerta de repetição (item 24): a
// "Cidade/UF" do fim do texto ("... — Pinheiros, São Paulo/SP") vira
// a chave comparável; sem esse formato, vale o texto inteiro
// normalizado (a comparação continua honesta: só casa o que é igual).
function anuncioRegiao(endereco) {
  const bruto = String(endereco || '').trim();
  const m = bruto.match(/([A-Za-zÀ-ÿ' ]+?)\s*\/\s*([A-Za-z]{2})\s*$/);
  if (m) {
    const cidade = m[1].split(',').pop().trim();
    return { chave: textoChave(`${cidade}/${m[2]}`), rotulo: `${cidade}/${m[2].toUpperCase()}` };
  }
  return { chave: textoChave(bruto), rotulo: bruto };
}
// ------------------------------------------------- importação em massa (item 10)
// DDDs válidos no Brasil (para recusar número malformado na importação).
const DDDS_VALIDOS = new Set([
  '11', '12', '13', '14', '15', '16', '17', '18', '19',
  '21', '22', '24', '27', '28',
  '31', '32', '33', '34', '35', '37', '38',
  '41', '42', '43', '44', '45', '46', '47', '48', '49',
  '51', '53', '54', '55',
  '61', '62', '63', '64', '65', '66', '67', '68', '69',
  '71', '73', '74', '75', '77', '79',
  '81', '82', '83', '84', '85', '86', '87', '88', '89',
  '91', '92', '93', '94', '95', '96', '97', '98', '99',
]);
const IMPORT_MAX_LINHAS = 20000;
// ------------------------------------------------- importação de CVs (item 12)
// Lote = a operação na tela (o master escolhe vários arquivos de uma
// vez): até 50 arquivos. Requisição = cada chamada à API: até 10
// arquivos, porque a requisição de uma função na Vercel corta em
// ~4,5 MB e cada arquivo vai em base64 (infla ~33%) — a tela envia os
// arquivos um a um, em sequência, somando até o limite do lote.
const CV_IMPORT_LOTE_MAX = 50;
const CV_IMPORT_POR_ENVIO_MAX = 10;
// Nível MASTER: admin (Augusto) ou usuário com a marca master no
// registro (hoje: a Aline). Era o portão da importação de currículos
// (item 12); desde o NÍVEL DIRETORIA (item 13) a marca sozinha NÃO
// autoriza mais importar/excluir — ela fica no registro como histórico
// e para exibição. Quem autoriza é o desbloqueio de diretoria da sessão.
function isMaster(user) {
  return Boolean(user && (user.role === 'admin' || user.master === true));
}
// ------------------------------------------------- nível diretoria (item 13)
// Cargos de diretoria (texto normalizado: sem acento, minúsculo). A
// comparação é por IGUALDADE ou por PREFIXO com fronteira de palavra:
// "diretor" cobre "diretor geral", "diretor de recursos humanos" e
// "diretor comercial"; "gerente geral" cobre "gerente geral de recursos
// humanos"; "diretora"/"presidenta" são as formas femininas dos mesmos
// cargos. Cargo comum de RH ("analista de rh", "gerente de rh",
// "recrutador") NÃO casa — o campo da segunda senha nem aparece para
// ele, e nada muda na entrada normal.
const CARGOS_DIRETORIA_BASE = ['diretor', 'diretora', 'gerente geral', 'presidente', 'presidenta', 'ceo'];
function cargoEhDiretoria(cargo) {
  const t = textoChave(cargo);
  if (!t) return false;
  return CARGOS_DIRETORIA_BASE.some((b) => t === b || (t.startsWith(b) && !/[a-z]/.test(t.charAt(b.length))));
}
// O usuário tem segunda senha de diretoria cadastrada? (só o hash fica
// no registro — campo dirHash, gravado pelo seed).
function temSenhaDiretoria(user) {
  return Boolean(user && typeof user.dirHash === 'string' && user.dirHash);
}
// Poderes de diretoria abertos NESTA sessão: a sessão foi desbloqueada
// com a segunda senha correta E o usuário tem segunda senha cadastrada.
function diretoriaDesbloqueada(session, user) {
  return Boolean(session && session.diretoria === true && temSenhaDiretoria(user));
}
const ERRO_DIRETORIA = 'Ação do nível diretoria: identifique-se com cargo de diretoria e desbloqueie com a sua segunda senha (8 dígitos) nesta sessão para liberar.';
const ERRO_SENHA2_FORMATO = 'A segunda senha de diretoria tem 8 dígitos (só números).';
// ------------------------------------------------- TRAVA DO ARQUIVO DE CURRÍCULOS (ACD)
// Ordem do Augusto (30 dez 2026, 10:27 — "eu te autorizo agora a
// travar"): a coleção Arquivo de Currículos (os antigos importados)
// nasce TRAVADA. Enquanto a trava estiver LIGADA, a coleção inteira —
// a aba, os cartões/textos/arquivos dela e a presença dela nas
// buscas — só existe para a sessão do PRÓPRIO Augusto (user.id
// 'augusto') com o desbloqueio da segunda senha ativo nesta sessão.
// Nem a diretoria de outra pessoa destrava ("quem destrava sou eu").
// A trava é uma FLAG persistente no KV: chave 'panel:acd:travado' —
// ausente ou diferente de '0' = TRAVADO; gravada com '0' = LIBERADO
// (aí voltam as regras de sempre desta base). A flag só muda por
// ordem expressa do Augusto.
const CHAVE_TRAVA_ARQUIVO = 'panel:acd:travado';
const ERRO_ARQUIVO_MANUTENCAO = '🔧 O Arquivo de Currículos está em manutenção no momento.';
async function arquivoTravado() {
  try { return (await kvCmd(['GET', CHAVE_TRAVA_ARQUIVO])) !== '0'; } catch { return true; }
}
// true quando ESTA sessão não pode ver nem usar o Arquivo agora.
async function arquivoBloqueadoPara(session, user) {
  if (!(await arquivoTravado())) return false;
  return !(user && user.id === 'augusto' && diretoriaDesbloqueada(session, user));
}

// ------------------------------------------------- TRAVA DE MANUTENÇÃO DO PAINEL
// Ordem EXPRESSA do Augusto (23 dez 2026, 15:34; AJUSTE de horário na
// mesma tarde, 15:44): até o dia 28/12/2026, às 10:00 da manhã, SÓ o
// usuário "augusto" entra no painel. Todos os outros usuários
// (danilo, sueli, aline, fernanda, gustavo e qualquer outro) são
// recusados com a MENSAGEM DE MANUTENÇÃO — no LOGIN e em TODA ação
// autenticada (sessão já aberta também para de funcionar, porque a
// trava é conferida na validação da sessão, a cada requisição).
// NÃO é bloqueio de conta (user.blocked) nem troca de senha: é uma
// trava por DATA+HORA, comparada no relógio de São Paulo a cada
// requisição. No dia 28/12/2026, às 10:00 de São Paulo, a trava
// levanta SOZINHA e as senhas de sempre voltam a valer — sem nova
// publicação e sem ninguém precisar mexer em nada. O login do
// Augusto NÃO é afetado em nada (nem pelo portão de recuperação, que
// segue como está para ele). Fora da trava: o lado do candidato
// inteiro (páginas públicas, envio de currículo, Área do
// Participante, correções) e as ações por chave de API (seed/sync)
// — a trava é SÓ do painel.
const MANUTENCAO_LIBERA_SP = '2026-12-28 10:00'; // liberação: 28/12/2026 às 10:00 (São Paulo)
const MSG_MANUTENCAO = '🔧 Painel em manutenção até o dia 28, às 10h da manhã — estamos preparando novidades e melhorias.';
function instantePainel() {
  // Gancho SÓ do ambiente de teste local (PANEL_LOCAL_KV=1): a variável
  // PANEL_TESTE_AGORA_ISO fixa o relógio para a bateria provar a
  // virada da liberação sem mudar o relógio da máquina. Em produção a
  // variável nunca existe e o PANEL_LOCAL_KV nunca é '1' — vale o
  // relógio real do servidor.
  if (process.env.PANEL_LOCAL_KV === '1' && process.env.PANEL_TESTE_AGORA_ISO) {
    const d = new Date(process.env.PANEL_TESTE_AGORA_ISO);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return new Date();
}
function dataHoraSP() {
  const partes = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(instantePainel());
  const p = {};
  for (const parte of partes) p[parte.type] = parte.value;
  const hh = p.hour === '24' ? '00' : p.hour; // ICU pode dar 24 à meia-noite
  return `${p.year}-${p.month}-${p.day} ${hh}:${p.minute}`;
}
function travaManutencaoAtiva() {
  return dataHoraSP() < MANUTENCAO_LIBERA_SP;
}
// Quem está barrado pela trava: qualquer usuário do painel que NÃO
// seja o Augusto, enquanto a trava estiver ativa.
function barradoNaManutencao(user) {
  return Boolean(user && user.id !== 'augusto' && travaManutencaoAtiva());
}
// Normaliza um celular brasileiro de lista antiga (até 15 anos: formatos
// com máscara, com 55, e SEM o nono dígito) para DDD+9 dígitos (11 no
// total). Devolve { ok, celular } ou { ok:false, motivo } — o motivo vai
// para o relatório de importação, para a empresa corrigir a linha.
// Regras: tira tudo que não é dígito; tira o 55 do Brasil quando ele
// sobra na frente; número de 10 dígitos (DDD + 8) cujo assinante começa
// com 6-9 é celular antigo e ganha o 9; começando com 2-5 é telefone
// FIXO e não serve (a chave de cruzamento é o celular da pessoa).
function normalizarCelularBR(bruto) {
  let n = String(bruto == null ? '' : bruto).replace(/\D/g, '');
  if (n.startsWith('55') && (n.length === 12 || n.length === 13)) n = n.slice(2);
  if (n.length === 10) {
    const primeiro = n[2];
    if ('6789'.includes(primeiro)) n = `${n.slice(0, 2)}9${n.slice(2)}`;
    else if ('2345'.includes(primeiro)) return { ok: false, motivo: 'telefone fixo (a lista precisa do celular)' };
    else return { ok: false, motivo: 'número antigo em formato não reconhecido' };
  }
  if (n.length !== 11) return { ok: false, motivo: 'tamanho inválido (esperado DDD + celular)' };
  if (!DDDS_VALIDOS.has(n.slice(0, 2))) return { ok: false, motivo: 'DDD inválido' };
  if (n[2] !== '9') return { ok: false, motivo: 'celular sem o nono dígito em formato não reconhecido' };
  // REAUDITORIA DE DDD (30 dez 2026): o "9 A MAIS" da Etapa 53-A
  // também vale na importação. 11 dígitos com 9 depois do DDD e o
  // número começando com 2, 3 ou 4 NÃO é celular (92xxx/93xxx/94xxx
  // não são prefixos de celular em uso): é FIXO com um 9 digitado na
  // frente. Sem esta trava, a linha entrava com uma chave-fantasma
  // (11924507370) que nunca casa com o cadastro real da pessoa — o
  // portão do candidato grava o número SEM o 9 (1124507370). A faixa
  // é 2–4, igual à prevenção: o 5 fica fora porque celular 95xxx
  // existe e é comum (o TIM do Augusto é 11 95247-1612).
  if ('234'.includes(n[3])) return { ok: false, motivo: 'telefone fixo com o 9 a mais (a lista precisa do celular, sem o 9 depois do DDD)' };
  if (/^(\d)\1+$/.test(n.slice(2))) return { ok: false, motivo: 'número com dígitos repetidos (suspeito)' };
  return { ok: true, celular: n };
}
// Processa as linhas { nome, celular } de uma importação: valida,
// normaliza e deduplica PELO CELULAR NORMALIZADO (a primeira ocorrência
// vence; as demais contam como duplicadas). Não toca no KV — função pura,
// testável. Os inválidos voltam com linha/nome/celular bruto/motivo para
// o relatório que a empresa usa para corrigir o arquivo.
function processarLinhasImportacao(linhas) {
  const validos = [];
  const vistos = new Set();
  const invalidos = [];
  let duplicados = 0;
  (Array.isArray(linhas) ? linhas : []).forEach((l, idx) => {
    const nome = String((l && l.nome) || '').trim().slice(0, 200);
    const bruto = String((l && (l.celular || l.telefone)) || '');
    if (!nome) { invalidos.push({ linha: idx + 1, nome, celular: bruto, motivo: 'nome vazio' }); return; }
    const r = normalizarCelularBR(bruto);
    if (!r.ok) { invalidos.push({ linha: idx + 1, nome, celular: bruto, motivo: r.motivo }); return; }
    if (vistos.has(r.celular)) { duplicados++; return; }
    vistos.add(r.celular);
    validos.push({ celular: r.celular, nomeLista: nome });
  });
  return { validos, duplicados, invalidos };
}
// Categorias dos documentos da contratação (item 18 do cabeçalho):
// lista FECHADA da aba "📄 Contratos para Assinar" — quem anexa escolhe
// no menu; categoria fora da lista é recusada (400).
const CATEGORIAS_DOCUMENTO = [
  'Contrato de trabalho',
  'Contrato de prestação de serviço',
  'Termos de comissão',
  'Tabela de comissão',
  'Termo de desligamento',
  'Desempenho/performance',
  'Modelo de contrato',
  'Outro',
];
const FOLDERS = ['consultados', 'aprovados', 'reprovados', 'entrevista', 'entrevistados', 'banco'];
const FOLDER_LABELS = {
  consultados: 'Consultados',
  aprovados: 'Aprovados',
  reprovados: 'Reprovados',
  entrevista: 'Chamar para entrevista',
  entrevistados: 'Entrevistados',
  banco: 'Banco de Oportunidades',
};

// ---------------------------------------------------------------- KV adapter
// Em teste local, o mapa é compartilhado via globalThis para que api/panel.js,
// api/participante.js e api/codigo.js enxerguem o mesmo "KV" (em produção quem
// compartilha é o KV REST de verdade; este mapa só existe com PANEL_LOCAL_KV=1).
// Comandos usados: GET, SET (EX, NX), DEL, INCR, SADD, SMEMBERS, SREM.
const localKv = globalThis.__panelLocalKv || (globalThis.__panelLocalKv = new Map());
function localExpired(item) {
  if (item && item.exp && Date.now() > item.exp) { return true; }
  return false;
}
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
    const item = localKv.get(key);
    if (item && localExpired(item)) localKv.delete(key);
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
    // ETAPA 82: SCARD no KV local (só o substituto de desenvolvimento/
    // testes — em produção quem responde é o Upstash, que já tem o
    // comando). Usado pela contagem de importados do resumoInicio.
    if (cmd === 'SCARD') {
      const it = localKv.get(key);
      if (!it || !it.__set) return 0;
      return it.members.size;
    }
    // ETAPA 86: MGET no KV local (leitura em lote — em produção quem
    // responde é o Upstash, que já tem o comando).
    if (cmd === 'MGET') {
      return args.slice(1).map((k) => {
        const it = localKv.get(k);
        if (!it || it.__set) return null;
        if (localExpired(it)) { localKv.delete(k); return null; }
        return it.value;
      });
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
async function kvIncrComJanela(key, janelaS) {
  const n = await kvCmd(['INCR', key]);
  if (n === 1) { try { await kvCmd(['EXPIRE', key, String(janelaS)]); } catch { /* sem TTL no pior caso */ } }
  return n;
}
function parseJsonSeguro(raw, fallback) {
  if (raw == null) return fallback;
  if (typeof raw === 'object') return raw;
  try { return JSON.parse(raw); } catch { return fallback; }
}
// ETAPA 86 — LEITURA EM LOTE (MGET) no KV do painel: um valor por
// chave, na mesma ordem (null onde não existe), em fatias de 400.
// Usada onde a tela só precisa de POUCOS registros por vez (alertas
// do grupo dos itens da página) ou de conferir muitos de uma vez
// (listGroupAlerts) — nunca mais um GET sequencial por registro.
async function kvMGetPainel(chaves) {
  const saida = new Array(chaves.length).fill(null);
  const LOTE = 400;
  for (let i = 0; i < chaves.length; i += LOTE) {
    const fatia = chaves.slice(i, i + LOTE);
    if (!fatia.length) continue;
    const r = await kvCmd(['MGET', ...fatia]);
    if (Array.isArray(r)) for (let j = 0; j < fatia.length; j++) saida[i + j] = r[j] != null ? r[j] : null;
  }
  return saida;
}
// Trava curta por nome (SET NX com expiração): serializa mutações no MESMO
// registro sem bloquear registros diferentes.
async function withLock(nome, fn) {
  const key = `panel:lock:${nome}`;
  const token = crypto.randomBytes(8).toString('hex');
  for (let i = 0; i < 30; i++) {
    const ok = await kvCmd(['SET', key, token, 'NX', 'EX', '10']);
    if (ok === 'OK') {
      try { return await fn(); }
      finally {
        try {
          const cur = await kvCmd(['GET', key]);
          if (cur === token) await kvCmd(['DEL', key]);
        } catch { /* a trava expira sozinha */ }
      }
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  return fn(); // contenção extrema: segue sem trava em vez de travar o painel
}

// ---------------------------------------------------------------- senhas
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(String(password), salt, PBKDF2_ITER, 64, 'sha512').toString('hex');
  return `pbkdf2$${PBKDF2_ITER}$${salt}$${hash}`;
}
function verifyPassword(password, stored) {
  try {
    const [, iter, salt, hash] = String(stored).split('$');
    const calc = crypto.pbkdf2Sync(String(password), salt, Number(iter), 64, 'sha512');
    const expected = Buffer.from(hash, 'hex');
    return calc.length === expected.length && crypto.timingSafeEqual(calc, expected);
  } catch { return false; }
}

// ---------------------------------------------------------------- CNPJ
function cnpjValido(cnpj) {
  const n = String(cnpj || '').replace(/\D/g, '');
  if (n.length !== 14 || /^(\d)\1{13}$/.test(n)) return false;
  const digito = (base) => {
    let soma = 0, peso = 2;
    for (let i = base.length - 1; i >= 0; i--) {
      soma += Number(base[i]) * peso;
      peso = peso === 9 ? 2 : peso + 1;
    }
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  return digito(n.slice(0, 12)) === Number(n[12]) && digito(n.slice(0, 13)) === Number(n[13]);
}

// ------------------------------------------------- CEP + distância (item 16)
// CEP brasileiro: 8 dígitos (aceita "01311-200" ou "01311200").
function normalizarCep(cep) {
  const n = String(cep || '').replace(/\D/g, '');
  return n.length === 8 ? n : null;
}
function formatarCep(cep8) {
  return cep8 ? `${cep8.slice(0, 5)}-${cep8.slice(5)}` : '';
}
// Distância em linha reta entre duas coordenadas (haversine), em km.
function distanciaKm(a, b) {
  const R = 6371;
  const rad = (g) => (g * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}
// GET JSON com prazo curto: fonte de CEP fora do ar não pode pendurar
// a busca do painel. Devolve { respondeu, data } — respondeu=false é
// FALHA DE REDE (não é resposta definitiva: nunca vira cache negativo).
async function fetchJsonComPrazo(url, ms = 4000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const resp = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'ChanceNaVaga-Painel/1.0' } });
    const data = await resp.json().catch(() => null);
    return { respondeu: true, status: resp.status, data };
  } catch {
    return { respondeu: false, status: 0, data: null };
  } finally {
    clearTimeout(t);
  }
}
function coordsValidas(lat, lng) {
  // Faixa generosa do território brasileiro: recusa 0/0 e lixo.
  return Number.isFinite(lat) && Number.isFinite(lng)
    && lat >= -34 && lat <= 6 && lng >= -74 && lng <= -33;
}
// Nome do estado → UF (a fonte ArcGIS devolve o estado por extenso;
// a chave é o nome normalizado por textoChave, sem acento/caixa).
const UF_POR_ESTADO = {
  acre: 'AC', alagoas: 'AL', amapa: 'AP', amazonas: 'AM', bahia: 'BA', ceara: 'CE',
  'distrito federal': 'DF', 'espirito santo': 'ES', goias: 'GO', maranhao: 'MA',
  'mato grosso': 'MT', 'mato grosso do sul': 'MS', 'minas gerais': 'MG', para: 'PA',
  paraiba: 'PB', parana: 'PR', pernambuco: 'PE', piaui: 'PI', 'rio de janeiro': 'RJ',
  'rio grande do norte': 'RN', 'rio grande do sul': 'RS', rondonia: 'RO', roraima: 'RR',
  'santa catarina': 'SC', 'sao paulo': 'SP', sergipe: 'SE', tocantins: 'TO',
};
// Coordenadas de um CEP (8 dígitos), com cache no KV
// (panel:cepgeo3:<cep8>): a consulta externa acontece UMA vez por CEP.
// Fontes gratuitas, nesta ordem:
//  1) AwesomeAPI — lat/lng em nível de rua (precisão de bairro);
//  2) ArcGIS World (endpoint aberto da Esri) — nível de rua;
//  3) BrasilAPI CEP v2 — lat/lng do CENTRO DA CIDADE (aproximação).
// Devolve { lat, lng, fonte, cidade, uf, rua, bairro } ou null (CEP
// não localizado). Cidade/UF vêm da MESMA resposta da fonte — são
// eles que alimentam o cruzamento cidade×estado da busca (item 16).
// Rua/bairro também: são o RÓTULO do marcador da vaga no mapa —
// nível de rua/região, NUNCA o número/prédio exato da empresa
// (privacidade do mapa, refino das 22:53; CEP localiza a rua, não a
// casa de ninguém — vale para a vaga e para os candidatos). O null
// só é cacheado quando alguma fonte RESPONDEU (404/sem
// coordenadas): falha de rede das duas não grava nada e a próxima
// busca tenta de novo.
async function coordenadasDoCep(cep8) {
  // Prefixo v3: as gerações v1/v2 do cache nasceram na primeira
  // noite e guardaram coordenadas de CENTRO DE CIDADE (a fonte
  // precisa não respondia da rede da Vercel e só a reserva falava)
  // — ficam órfãs, sem uso; a v3 resolve com a cadeia de fontes
  // completa (ver o cabeçalho do item 16).
  const chave = `panel:cepgeo3:${cep8}`;
  const cache = await kvGetJson(chave, null);
  if (cache) return cache.ok ? { lat: cache.lat, lng: cache.lng, fonte: cache.fonte, cidade: cache.cidade || '', uf: cache.uf || '', rua: cache.rua || '', bairro: cache.bairro || '' } : null;
  let algumaRespondeu = false;
  let achou = null;
  // AwesomeAPI com DUAS tentativas: na rajada de uma busca fria, a
  // primeira pode tomar limite de ritmo (429) ou estourar o prazo —
  // a segunda, após uma pausa curta, costuma passar. Sem isto, a
  // busca inteira caía para o centro da cidade da reserva e TODAS as
  // distâncias de uma mesma cidade viravam 0 km (visto no ar na
  // primeira verificação, 21 dez 2026).
  for (let tent = 0; tent < 2 && !achou; tent++) {
    if (tent > 0) await new Promise((r) => setTimeout(r, 350));
    const r1 = await fetchJsonComPrazo(`https://cep.awesomeapi.com.br/json/${cep8}`, 3500);
    if (r1.respondeu) {
      algumaRespondeu = true;
      const lat = r1.data ? Number(r1.data.lat) : NaN;
      const lng = r1.data ? Number(r1.data.lng) : NaN;
      if (coordsValidas(lat, lng)) {
        achou = {
          lat, lng, fonte: 'awesomeapi',
          cidade: String(r1.data.city || ''), uf: String(r1.data.state || '').toUpperCase(),
          rua: String(r1.data.address || ''), bairro: String(r1.data.district || ''),
        };
      }
    }
  }
  if (!achou) {
    // ArcGIS World (endpoint aberto da Esri, sem chave): nível de
    // rua e alcança CEPs que a primeira fonte não cobre — incluído
    // porque, a partir da rede da Vercel, a AwesomeAPI não respondeu
    // utilizável na verificação ao vivo (tudo caía no centro da
    // cidade da reserva). A UF vem pelo nome do estado (mapa abaixo).
    const rA = await fetchJsonComPrazo(`https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates?postal=${cep8}&countryCode=BRA&f=json&outFields=City,Region,Neighborhood`, 3500);
    if (rA.respondeu) {
      algumaRespondeu = true;
      const cand = rA.data && Array.isArray(rA.data.candidates) ? rA.data.candidates[0] : null;
      const lat = cand && cand.location ? Number(cand.location.y) : NaN;
      const lng = cand && cand.location ? Number(cand.location.x) : NaN;
      if (coordsValidas(lat, lng)) {
        const at = cand.attributes || {};
        achou = {
          lat, lng, fonte: 'arcgis',
          cidade: String(at.City || ''), uf: UF_POR_ESTADO[textoChave(at.Region || '')] || '',
          rua: '', bairro: String(at.Neighborhood || ''),
        };
      }
    }
  }
  if (!achou) {
    const r2 = await fetchJsonComPrazo(`https://brasilapi.com.br/api/cep/v2/${cep8}`);
    if (r2.respondeu) {
      algumaRespondeu = true;
      const c = r2.data && r2.data.location && r2.data.location.coordinates;
      const lat = c ? Number(c.latitude) : NaN;
      const lng = c ? Number(c.longitude) : NaN;
      if (coordsValidas(lat, lng)) {
        achou = {
          lat, lng, fonte: 'brasilapi',
          cidade: String(r2.data.city || ''), uf: String(r2.data.state || '').toUpperCase(),
          rua: String(r2.data.street || ''), bairro: String(r2.data.neighborhood || ''),
        };
      }
    }
  }
  if (achou) {
    // Coordenada de CENTRO DE CIDADE (reserva) é aproximação: vale
    // 7 dias no cache — depois a busca tenta a fonte precisa de novo.
    // Nível de rua (fonte principal) é definitivo, sem validade.
    await kvSetJson(chave, { ok: true, ...achou }, achou.fonte === 'brasilapi' ? 7 * 24 * 3600 : undefined);
    return achou;
  }
  if (algumaRespondeu) await kvSetJson(chave, { ok: false }, 30 * 24 * 3600);
  return null;
}

// ---------------------------------------------------------------- utilidades
const now = () => new Date().toISOString();
const firstName = (nome) => String(nome || '').trim().split(/\s+/)[0] || '';
// ------------------------------------------------- NOME DO AUGUSTO NA EXIBIÇÃO
// (30 dez 2026, pedido dele: "o meu nome tá aparecendo minúsculo...
// coloca só Luis com L maiúsculo em tudo, Luis com S"). A identificação
// dele foi salva como "luis augusto" (minúsculas) e CADA registro
// histórico (consulta, visualização, importação, contratação, alerta)
// gravou o primeiro nome DA ÉPOCA — "luis". A grafia que vale é a da
// identificação ATUAL dele. Correção em duas camadas: (1) a FONTE — a
// identificação dele passa a "Luis Augusto" (saveIdentification), e
// todo registro NOVO já nasce certo; (2) a EXIBIÇÃO — as respostas do
// painel normalizam o nome DELE onde o registro histórico aparece:
// qualquer objeto {userId: 'augusto', nome: <mesmo nome, outra caixa>}
// sai com o primeiro nome ATUAL. A troca só acontece quando o nome
// gravado é o MESMO nome com caixa diferente (nunca troca um nome por
// outro) e SÓ para a conta dele — registros de outras pessoas passam
// intactos, byte a byte.
const ID_DONO = 'augusto';
let nomeDonoAtual = '';
let nomeDonoAquecidoEm = 0;
function registrarNomeDono(u) {
  if (u && u.id === ID_DONO && u.ident && u.ident.nome) {
    const n = firstName(u.ident.nome);
    if (n) { nomeDonoAtual = n; nomeDonoAquecidoEm = Date.now(); }
  }
}
function nomeExibicaoAutor(userId, snapshot) {
  const s = snapshot || '';
  if (userId === ID_DONO && nomeDonoAtual
    && String(s).trim().toLocaleLowerCase('pt-BR') === nomeDonoAtual.toLocaleLowerCase('pt-BR')) {
    return nomeDonoAtual;
  }
  return s;
}
function normalizarNomeDonoNaResposta(obj, prof) {
  if (!nomeDonoAtual || !obj || typeof obj !== 'object') return obj;
  const p = prof || 0;
  if (p > 12) return obj;
  if (Array.isArray(obj)) {
    for (const it of obj) normalizarNomeDonoNaResposta(it, p + 1);
    return obj;
  }
  if (obj.userId === ID_DONO && typeof obj.nome === 'string' && obj.nome) {
    obj.nome = nomeExibicaoAutor(ID_DONO, obj.nome);
  }
  for (const k of Object.keys(obj)) {
    const v = obj[k];
    if (v && typeof v === 'object') normalizarNomeDonoNaResposta(v, p + 1);
  }
  return obj;
}
function soDigitos(v) {
  let n = String(v || '').replace(/\D/g, '');
  // FORMATOS QUE O POVO DIGITA (Augusto, 23 dez 2026): o MESMO número
  // chega como 11952471612, 011952471612 (zero de tronco),
  // 01511952471612 / 02111952471612 (0 + operadora + DDD),
  // 5511952471612, 55011952471612 (55 + o tronco atrás), com máscara
  // "+55 (11) 95247-1612" e até 005511952471612 (00 internacional).
  // TODOS resolvem pro MESMO DDD+número (a MESMA função de
  // api/participante.js — as duas cópias andam juntas). Regras:
  //   1) o 00 internacional sai; 2) o 55 do Brasil sai quando sobra
  //   na frente (>11 dígitos); 3) o 0 de tronco sai (0+DDD+número
  //   com 11/12 dígitos, 0+operadora+DDD+número com 13/14);
  //   4) número antigo de 10 dígitos (assinante 6-9) ganha o 9.
  // Sem DDD (9 dígitos) NÃO casa: o DDD é obrigatório.
  if (n.startsWith('00')) n = n.slice(2);
  if (n.length > 11 && n.startsWith('55')) n = n.slice(2);
  if (n.startsWith('0')) {
    if (n.length === 13 || n.length === 14) n = n.slice(3);
    else if (n.length === 11 || n.length === 12) n = n.slice(1);
  }
  if (n.length === 10 && '6789'.includes(n[2])) n = `${n.slice(0, 2)}9${n.slice(2)}`;
  return n;
}
// A OUTRA forma de escrever o mesmo número, com e sem o "9 a mais"
// (REAUDITORIA DE DDD, 30 dez 2026): a gêmea da varianteNoveAMais de
// api/participante.js — as cópias andam juntas. Quem cadastrou o fixo
// SEM o 9 (1124507370, a forma que o portão do candidato grava) tem
// que ser achado também por quem busca COM o 9 (11924507370, a forma
// que está no currículo e na boca do povo) — e vice-versa. A faixa é
// 2–5 nos dois sentidos, igual à volta tolerante do candidato: na
// BUSCA a tolerância nunca bloqueia ninguém, ela só resgata.
function varianteNoveAMaisPainel(cel) {
  const n = soDigitos(cel);
  if (n.length === 11 && n[2] === '9' && '2345'.includes(n[3])) return n.slice(0, 2) + n.slice(3);
  if (n.length === 10 && '2345'.includes(n[2])) return `${n.slice(0, 2)}9${n.slice(2)}`;
  return '';
}
// Código do participante: SÓ dígitos, do primeiro ao último caractere.
// Devolve o código limpo, ou null se tiver qualquer outra coisa (letra,
// espaço, aspas, HTML...). Quem chama rejeita null com 400 — código falso
// nunca vira chave de KV, nunca entra em log renderizável, nunca é exibido.
function codigoNumerico(codigo) {
  const c = String(codigo == null ? '' : codigo).trim();
  return /^\d+$/.test(c) ? c : null;
}
// FORMAS DO CÓDIGO ÚNICO (29 dez 2026, pedido do Augusto): o código
// passou a nascer sempre com 8 dígitos (zero à esquerda quando o
// sorteio é menor — api/codigo.js). Códigos antigos gravados sem o
// zero continuam valendo: toda busca tenta a forma digitada, a forma
// acolchoada com 8 dígitos e a forma sem os zeros da frente. O
// registro é o mesmo — nenhum participante fica órfão do próprio
// código por causa da grafia. (Mesma função em api/participante.js.)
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
// Código da série IMP a partir do que foi digitado (item 14): aceita o
// código completo ("IMP-0049", qualquer caixa) ou SÓ OS NÚMEROS da
// sequência ("49", "049", "0049", "12345") — zeros à esquerda não
// importam, o recrutador não precisa digitar o prefixo. Devolve o
// código canônico "IMP-<sequência com no mínimo 4 dígitos>", ou null
// se a entrada não for nem uma coisa nem outra (ou for a sequência
// zero, que não existe — a série começa em 1).
function codigoImpDeEntrada(entrada) {
  const bruto = String(entrada == null ? '' : entrada).trim().toUpperCase();
  let digitos = null;
  if (/^IMP-\d+$/.test(bruto)) digitos = bruto.slice(4);
  else if (/^\d+$/.test(bruto)) digitos = bruto;
  else return null;
  const seq = Number(digitos);
  if (!Number.isSafeInteger(seq) || seq < 1) return null;
  return `IMP-${String(seq).padStart(4, '0')}`;
}
const ERRO_CODIGO = 'Código inválido: o código do participante é formado só por números.';
function publicIdent(user) {
  if (!user || !user.ident) return null;
  return { nome: user.ident.nome, nomeFantasia: user.ident.nomeFantasia };
}
// ------------------------------------------------- contatos de recuperação (item 19)
// E-mail de recuperação: forma simples e estrita (algo@algo.dominio),
// aparado e em minúsculas. Devolve o e-mail normalizado, ou null.
function emailRecuperacaoValido(email) {
  const e = String(email || '').trim().toLowerCase();
  if (!e || e.length > 120) return null;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) ? e : null;
}
// Celular de recuperação: DDD + número, 10 ou 11 dígitos (a normalização
// de sempre tira máscara e o 55 inicial). Devolve só os dígitos, ou null.
function celularRecuperacaoValido(celular) {
  const d = soDigitos(celular);
  return d.length === 10 || d.length === 11 ? d : null;
}
function temRecuperacao(user) {
  return Boolean(user && user.recuperacao && user.recuperacao.email && user.recuperacao.celular);
}
// Visão mascarada dos contatos: o e-mail mostra o comecinho e o domínio
// (o miolo fica oculto) e o celular mostra SÓ os 4 últimos dígitos. Os
// valores completos NUNCA saem do servidor depois de salvos.
function mascararEmail(email) {
  const e = String(email || '');
  const arroba = e.indexOf('@');
  if (arroba < 1) return '•••';
  const local = e.slice(0, arroba);
  const visivel = local.length <= 2 ? local.charAt(0) : local.slice(0, 2);
  return `${visivel}•••${e.slice(arroba)}`;
}
function mascararCelularRecuperacao(celular) {
  const d = String(celular || '').replace(/\D/g, '');
  if (d.length < 4) return '••••';
  return `(••) •••••-${d.slice(-4)}`;
}
function publicRecuperacao(user) {
  if (!temRecuperacao(user)) return null;
  return {
    emailMascarado: mascararEmail(user.recuperacao.email),
    celularMascarado: mascararCelularRecuperacao(user.recuperacao.celular),
  };
}
function completo(p) {
  return Boolean(p && p.nome && p.celular && (p.detalhe || p.pontuacao));
}
function cardResumo(p) {
  return {
    codigo: p.codigo, nome: p.nome || '', celular: p.celular || '', area: p.area || '',
    vaga: p.vaga || '', pontuacao: p.pontuacao || '', data_hora: p.data_hora || '',
    origem: p.origem || '', completo: completo(p),
    // Selo da inversão da rota (22 dez 2026): false = cadastro nasceu
    // no primeiro envio SEM validação por SMS (valida no acompanhar);
    // true = já validado; null = registro anterior a esta marcação.
    celularValidado: p.celularValidado === true ? true : (p.celularValidado === false ? false : null),
    // Divergência nome × currículo (29 dez 2026): o cartão mostra o
    // selo âmbar "nome digitado difere do currículo".
    nomeDivergente: p.nomeDivergente === true,
    nomeCurriculo: p.nomeCurriculo || '',
    // Alerta de idade — fronteira (Etapa 84): nascimento só com o
    // ano de quem faz 18 neste ano civil, sem mês/dia; o cartão
    // mostra o selo âmbar "verificar idade".
    alertaIdade: p.alertaIdade === true,
    alertaIdadeMotivo: p.alertaIdadeMotivo || '',
    // ETAPA 96: local do REGISTRO (CEP/bairro/cidade/UF lidos do
    // currículo); a lista completa do que falta pela meta, como o
    // selo do excesso — registro antigo não fica sem local.
    cep: p.cep || '', bairro: p.bairro || '', cidade: p.cidade || '', uf: p.uf || '',
  };
}
// ETAPA 85 — SELO DE REENVIO (pedido do Augusto em 29 dez 2026):
// a pessoa que JÁ tinha currículo e enviou de novo é recepcionada
// normalmente (mesmo código, arquivo substituído — o fluxo de
// sempre), e o cartão/lista mostram o alerta "já tinha currículo"
// a partir do rastro gravado na meta (totalEnvios/historicoEnvios,
// ver salvarCurriculo em api/_curriculo.js). Sem reenvio, null.
function reenvioDaMeta(cvMeta) {
  if (!cvMeta || !(Number(cvMeta.totalEnvios) > 1)) return null;
  const hist = Array.isArray(cvMeta.historicoEnvios) ? cvMeta.historicoEnvios : [];
  const ult = hist.length ? hist[hist.length - 1] : null;
  return { total: Number(cvMeta.totalEnvios), anteriorEm: ult ? (ult.em || '') : '' };
}
// ETAPA 87 — PARTICIPAÇÃO NAS ATIVIDADES (ordem do Augusto, 30 dez
// 2026): o cartão mostra, com selo de cor, se o candidato participou
// ou não de CADA atividade — Desafio das Profissões e Simulação de
// Entrevista — a partir do histórico REAL do código
// (panel:participations:<codigo>). A Simulação se reconhece pelo nome
// gravado ('Simulador de Entrevista'); todo o resto (inclusive o nome
// vazio dos registros antigos da base central, que são do Desafio) é
// Desafio das Profissões. Atividade sem nenhuma entrada = null — o
// sentido é "sem participação REGISTRADA": quem só brincou sem se
// identificar não grava nada (participar é livre), então ausência de
// registro NÃO é prova de que a pessoa nunca participou.
function resumirAtividades(hist) {
  const grupos = { desafio: [], simulacao: [] };
  for (const e of Array.isArray(hist) ? hist : []) {
    if (!e) continue;
    if (/simul/i.test(String(e.desafio || ''))) grupos.simulacao.push(e);
    else grupos.desafio.push(e);
  }
  const resumir = (lista) => {
    if (!lista.length) return null;
    const ult = lista[lista.length - 1];
    return {
      participou: true,
      vezes: lista.length,
      ultimaEm: ult.data_hora || '',
      pontuacao: ult.pontuacao || '',
      acertos: ult.acertos || '',
      totalQuestoes: ult.total_questoes || '',
      nivel: ult.nivel || '',
      area: ult.area || '',
    };
  };
  return { desafio: resumir(grupos.desafio), simulacao: resumir(grupos.simulacao) };
}
// ------------------------------------------------ ETAPA 87: BLOCO DE
// ÁREA DO CARTÃO — a área PRETENDIDA lado a lado com a experiência
// REAL dos últimos ~3 anos (Áreas Indicadas do motor v3), as últimas
// empresas COM período quando o currículo traz, e a ANOTAÇÃO DE
// DESENCONTRO quando a pretendida não bate com a experiência.
// Desencontro NÃO é anotado quando: não há pretendida, não há
// experiência indicada (ex.: primeiro emprego — nada pra comparar),
// a indicada é a própria família da pretendida, o nome bate/contém,
// ou a indicada é área RELACIONADA da pretendida (caminho próximo
// não é desencontro). Tudo vem do motor — nada é inventado aqui.
function anotacaoDesencontro(areaPretendida, areasIndicadas) {
  const pret = String(areaPretendida || '').trim();
  if (!pret || !Array.isArray(areasIndicadas) || !areasIndicadas.length) return null;
  const alvo = scoreMotor.resolverAlvo(pret, '');
  const exibPret = alvo && alvo.familia ? (scoreMotor.AREA_EXIBICAO[alvo.familia] || '') : '';
  const np = scoreMotor.norm(pret);
  const bate = (txt) => {
    const n = scoreMotor.norm(txt || '');
    if (!n) return false;
    if (n === np || n.includes(np) || np.includes(n)) return true;
    return !!exibPret && scoreMotor.norm(exibPret) === n;
  };
  for (const ai of areasIndicadas) {
    if (bate(ai && ai.area)) return null;
    for (const rel of (ai && ai.relacionadas) || []) if (bate(rel)) return null;
  }
  const reais = areasIndicadas.map((a) => a && a.area).filter(Boolean).join(' e ');
  return `Desencontro: busca ${pret}, mas a experiência recente do currículo é em ${reais}.`;
}
function montarAreaInfo(areaPretendida, scoreInfo) {
  const si = scoreInfo || {};
  const areasIndicadas = Array.isArray(si.areasIndicadas) ? si.areasIndicadas : [];
  return {
    pretendida: String(areaPretendida || ''),
    areasIndicadas,
    empresasRecentes: Array.isArray(si.empresasRecentes) ? si.empresasRecentes : [],
    ultimasEmpresas: Array.isArray(si.ultimasEmpresas) ? si.ultimasEmpresas : [],
    resumo: si.resumoCurto || '',
    desencontro: anotacaoDesencontro(areaPretendida, areasIndicadas),
  };
}
// ------------------------------------------------ SCORE DO CANDIDATO
// (Missão 2 do Augusto, aprovada em 27 dez 2026 — desenho e
// calibração em hidden_files/score-prototipo-27dez/RELATORIO.md).
// Bolinha 0–100 que mede o quanto o currículo combina com a ÁREA do
// candidato, pesando os últimos 3 anos (motor determinístico em
// api/_score.js — sem IA generativa). O score é INTERNO: só viaja nas
// respostas AUTENTICADAS deste painel. A Área do Participante
// (api/participante.js) NUNCA recebe campo de score — há teste de
// regressão dedicado (teste-score-candidato.mjs).
// Participante da ferramenta: cálculo sob demanda na 1ª abertura +
// CACHE em KV (panel:score:<codigo>) amarrado à MARCA do arquivo —
// currículo trocado (ou motor novo) recalcula sozinho.
// Importado: o score fica gravado NA META do currículo
// (curriculo.atualizarScoreImportado) e o resumoImportado já o expõe.
// Sem currículo guardado = sem bolinha (scoreCandidato ausente).
// Sem leitura (foto/ilegível) = { score: null } (bolinha cinza "—").
function mesAtualIdxPainel() {
  const ym = dataHoraSP().slice(0, 7).split('-');
  return Number(ym[0]) * 12 + (Number(ym[1]) - 1);
}
function marcaDoCurriculo(cvMeta) {
  if (!cvMeta) return '';
  return String(cvMeta.hashConteudo || `${cvMeta.guardadoEm || ''}|${cvMeta.tamanhoBytes || 0}`);
}
function scoreInfoDeCalculo(r) {
  if (!r) return { score: null, explicacao: '', areaRef: '', resumoCurto: '', ultimasEmpresas: [], areasIndicadas: [] };
  return {
    score: r.score != null ? r.score : null,
    explicacao: r.explicacao || '',
    areaRef: r.alvo ? (r.alvo.rotulo || '') : '',
    // ETAPA 78: campos novos do motor v2 — resumo de 5–10 palavras
    // pra linha das listas e últimas empresas pro cartão. Aditivos:
    // quem não conhece ignora; sem leitura = resumo '' e lista [].
    resumoCurto: r.resumoCurto || '',
    ultimasEmpresas: Array.isArray(r.ultimasEmpresas) ? r.ultimasEmpresas : [],
    // ETAPA 87: empresas COM período (entrada/saída) pro bloco de
    // área do cartão — mesma varredura das ultimasEmpresas.
    empresasRecentes: Array.isArray(r.empresasRecentes) ? r.empresasRecentes : [],
    // ETAPA 79: áreas indicadas do motor v3 — onde o candidato mais
    // atuou nos últimos ~3 anos ([{area, relacionadas}]). Aditivo;
    // sem evidência recente = lista vazia e nada aparece no cartão.
    areasIndicadas: Array.isArray(r.areasIndicadas) ? r.areasIndicadas : [],
  };
}
// Reembala um score guardado (cache KV do participante ou meta do
// importado) no formato das respostas — com os campos das Etapas
// 78 (resumo/empresas) e 79 (áreas indicadas).
function scoreInfoGuardado(g) {
  if (!g) return null;
  return {
    score: g.score != null ? g.score : null,
    explicacao: g.explicacao || '',
    areaRef: g.areaRef || '',
    resumoCurto: g.resumoCurto || '',
    ultimasEmpresas: Array.isArray(g.ultimasEmpresas) ? g.ultimasEmpresas : [],
    // ETAPA 87: null = registro gravado ANTES do campo existir
    // (cache/meta antigos) — obterScore* completa sob demanda a
    // partir do texto, sem recalcular o score.
    empresasRecentes: Array.isArray(g.empresasRecentes) ? g.empresasRecentes : null,
    areasIndicadas: Array.isArray(g.areasIndicadas) ? g.areasIndicadas : [],
  };
}
// Participante: devolve { score, explicacao, areaRef, resumoCurto,
// ultimasEmpresas, areasIndicadas } ou null (sem
// currículo). opts.calcular=false => só o cache (listas que varrem a
// base inteira não disparam cálculo em massa).
async function obterScoreParticipante(codigo, p, cvMeta, opts = {}) {
  if (!cvMeta) return null;
  const marca = marcaDoCurriculo(cvMeta);
  const chave = `panel:score:${codigo}`;
  const cache = await kvGetJson(chave, null);
  if (cache && cache.v === scoreMotor.VERSAO_MOTOR && cache.marca === marca) {
    const info = scoreInfoGuardado(cache);
    // ETAPA 87: cache anterior ao campo empresasRecentes (null) —
    // completa a partir do texto e regrava, sem recalcular o score.
    if (info && info.empresasRecentes === null) {
      try {
        const { texto } = await curriculo.textoCompletoCurriculo(codigo);
        info.empresasRecentes = scoreMotor.extrairEmpresasRecentes(texto || '', mesAtualIdxPainel());
        await kvSetJson(chave, { ...cache, empresasRecentes: info.empresasRecentes });
      } catch { info.empresasRecentes = []; }
    }
    return info;
  }
  if (!opts.calcular) return null;
  const { texto } = await curriculo.textoCompletoCurriculo(codigo);
  const r = scoreMotor.calcularScore(texto || '', (p && p.area) || '', (p && p.vaga) || '', {
    triagemStatus: cvMeta.triagem ? cvMeta.triagem.status : '',
    mesAtualIdx: mesAtualIdxPainel(),
  });
  const info = scoreInfoDeCalculo(r);
  try {
    await kvSetJson(chave, { v: scoreMotor.VERSAO_MOTOR, marca, ...info, calculadoEm: now() });
  } catch { /* cache é otimização: sem ele, recalcula na próxima */ }
  return info;
}
// Buscas: anexa scoreCandidato em cada item { codigo } de
// participante (calcula e cacheia — as listas de busca são curtas).
async function anexarScoresBusca(itens) {
  for (const it of itens || []) {
    const p = await getParticipant(it.codigo);
    if (!p) { it.scoreCandidato = null; continue; }
    const cvMeta = await curriculo.lerMetaCurriculo(it.codigo);
    it.scoreCandidato = await obterScoreParticipante(it.codigo, p, cvMeta, { calcular: true });
  }
  return itens;
}
// Importado: a meta é a fonte. opts.calcular=true calcula e GRAVA na
// meta (cartão e lote administrativo); sem calcular, devolve o que a
// meta já tem (ou null = bolinha ainda não calculada).
async function obterScoreImportado(meta, opts = {}) {
  if (!meta) return null;
  if (meta.score && typeof meta.score === 'object' && meta.score.v === scoreMotor.VERSAO_MOTOR && !opts.forcar) {
    const info = scoreInfoGuardado(meta.score);
    // ETAPA 87: meta anterior ao campo empresasRecentes (null) —
    // completa a partir do texto e regrava na meta, sem recalcular.
    if (info && info.empresasRecentes === null) {
      try {
        const { texto } = await curriculo.textoCompletoCurriculoImportado(meta.id);
        info.empresasRecentes = scoreMotor.extrairEmpresasRecentes(texto || '', mesAtualIdxPainel());
        await curriculo.atualizarScoreImportado(meta.id, { v: scoreMotor.VERSAO_MOTOR, ...info, calculadoEm: meta.score.calculadoEm || now() });
      } catch { info.empresasRecentes = []; }
    }
    return info;
  }
  if (!opts.calcular) return null;
  const { texto } = await curriculo.textoCompletoCurriculoImportado(meta.id);
  const alvoImp = scoreMotor.alvoDoTextoObjetivo(texto || '') || scoreMotor.familiaDominante(texto || '', mesAtualIdxPainel());
  const r = scoreMotor.calcularScore(texto || '', '', '', {
    triagemStatus: meta.triagem ? meta.triagem.status : '',
    alvoOverride: alvoImp || undefined,
    mesAtualIdx: mesAtualIdxPainel(),
  });
  const info = scoreInfoDeCalculo(r);
  try {
    await curriculo.atualizarScoreImportado(meta.id, { v: scoreMotor.VERSAO_MOTOR, ...info, calculadoEm: now() });
  } catch { /* gravar é o cache do importado: sem ele, recalcula */ }
  return info;
}
// ------------------------------------------------- "só participou" (item 11)
// Texto comparável: sem acento, minúsculo, aparado.
function textoChave(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}
// Caminho registrado do participante: 'vaga', 'banco' ou '' (nenhum).
// Fonte 1: o currículo guardado na ferramenta traz o caminho do envio.
// Fonte 2: o campo vaga do registro (Forms/planilha): "Banco de
// Oportunidades" é o caminho Banco; qualquer outra vaga preenchida é o
// caminho vaga; "Ainda não sei a vaga..." (a opção de só participar) ou
// campo vazio é NÃO ter caminho.
function caminhoDoParticipante(p, cvMeta) {
  if (cvMeta && cvMeta.caminho) return cvMeta.caminho;
  const vaga = textoChave(p && p.vaga);
  if (!vaga) return '';
  if (vaga.startsWith('ainda nao sei a vaga')) return '';
  if (vaga === 'banco de oportunidades') return 'banco';
  return 'vaga';
}
// "Só participou" = sem currículo recepcionado E sem caminho registrado.
function soParticipou(p, cvMeta) {
  if (cvMeta) return false;
  return caminhoDoParticipante(p, null) === '';
}
function ipDo(req) {
  const xff = String((req.headers && req.headers['x-forwarded-for']) || '').split(',')[0].trim();
  return xff || (req.socket && req.socket.remoteAddress) || 'local';
}

// ------------------------------------------------- modelo de dados (por registro)
// panel:user:<id>            usuário (hash PBKDF2, identificação, bloqueio,
//                             contatos de recuperação — item 19)
// panel:users:index          SET de ids de usuário
// panel:participant:<codigo> registro atual do participante
// panel:participants:index   SET de códigos
// panel:participations:<cod> histórico de participações do código
// panel:cross:<codigo>       consultas/reserva/contratação/convites do código
// panel:state:<userId>       pastas, notas e diálogo do recrutador
// panel:pref:<codigo>        preferência de avisos do participante
// panel:session:<token>      sessão do painel (12h)
// panel:tomb:<codigo>        lápide da exclusão (por código)
// panel:tombcel:<celular>    lápide da exclusão (por celular) -> código
// panel:code:<codigo>        registro de código emitido (nunca apagado)
// panel:group:<raizCnpj>     grupo empresarial (CNPJs + unidades do grupo)
// panel:groups:index         SET de raízes de CNPJ com grupo registrado
// panel:galert:<raiz>:<cod>  ALERTA VERMELHO do grupo sobre o candidato
// panel:gobs:<raiz>:<cod>    observações do grupo (desempenho/experiência)
// panel:galert:bycode:<cod>  SET de raízes com alerta/observação no código
// panel:galert:index:<raiz>  SET de códigos com alerta ativo no grupo (item 25)
// panel:galertcel:<raiz>:<celular> índice celular -> código (só com alerta)
// panel:gimport:<raiz>:<celular> entrada DORMENTE da lista importada do grupo
// panel:gimport:bycel:<celular>   SET de raízes com entrada importada neste celular
// panel:gimportbatch:<raiz>:<lote> metadados do lote de importação (contagens)
// panel:gimportbatchcel:<raiz>:<lote> SET de celulares daquele lote
// panel:gimport:index:<raiz>       SET de lotes do grupo
// panel:cvimpmeta:<id>       currículo IMPORTADO (metadados + triagem)
// panel:cvimpfile:<id>:<n>   pedaço n do arquivo importado (base64)
// panel:cvimp:index          SET de ids de currículos importados
// panel:cvimp:bycel:<cel>    SET de ids importados com aquele celular
// panel:cvimp:seq            contador da série IMP (código do importado)
// panel:cvimp:bycode:<IMP-N> id do importado dono daquele código IMP
// panel:cvimp:byhash:<sha256> id do importado dono daquele conteúdo (item 15)
// panel:docmeta:<cod>:<docId> documento da contratação (metadados, item 18)
// panel:docfile:<cod>:<docId>:<n> pedaço n do documento (base64, item 18)
// panel:doc:index:<codigo>   SET de docIds da contratação do participante
// panel:docmodelos           SET de "<codigo>:<docId>" dos modelos de contrato
// panel:excl:hash:<sha256>   IMPRESSÃO DURÁVEL de importado excluído (item 23)
// panel:excl:index           SET de hashes com impressão de excluído
// panel:quarmeta:<qid>       item da QUARENTENA (metadados, item 23)
// panel:quarfile:<qid>:<n>   pedaço n do arquivo em quarentena
// panel:quar:index           SET de ids aguardando decisão da diretoria
// panel:quar:byhash:<sha256> id da quarentena aberta daquele conteúdo
// (as pastas em panel:state:<userId> guardam código numérico do
// participante OU código "IMP-####" do importado — item 18)
async function getUser(id) { return kvGetJson(`panel:user:${id}`, null); }
async function saveUser(user) {
  await kvSetJson(`panel:user:${user.id}`, user);
  await kvCmd(['SADD', 'panel:users:index', user.id]);
}
async function listUserIds() { return kvCmd(['SMEMBERS', 'panel:users:index']); }
async function getParticipant(codigo) {
  // Formas do código (29 dez 2026): acha o registro gravado com ou
  // sem o zero à esquerda, qualquer que seja a forma consultada.
  for (const f of formasDoCodigo(codigo)) {
    const p = await kvGetJson(`panel:participant:${f}`, null);
    if (p) return p;
  }
  return null;
}
async function getCross(codigo) {
  return kvGetJson(`panel:cross:${codigo}`, { consultations: [], reservation: null, hiring: null, naoContratacao: null, invites: [], entrevistaDesfechos: [] });
}
async function saveCross(codigo, cross) { await kvSetJson(`panel:cross:${codigo}`, cross); }
// CONSULTA AUTOMÁTICA DO IMPORTADO (item 18): registra a abertura do
// cartão completo do importado na meta dele e devolve a meta atualizada
// (ou a original, se a gravação não achar o registro).
async function registrarVistaImportado(impMeta, user) {
  if (!impMeta || !impMeta.id || !user || !user.ident) return impMeta;
  const atualizada = await curriculo.registrarVisualizacaoImportado(impMeta.id, {
    userId: user.id, nome: firstName(user.ident.nome), nomeFantasia: user.ident.nomeFantasia, ts: now(),
  });
  return atualizada || impMeta;
}

// ------------------------------------------------- consulta por celular e por nome (item 20)
// PARTICIPANTES com um celular (já normalizado por soDigitos): as DUAS
// fontes de sempre — o índice panel:bycel (gravado quando o envio pela
// ferramenta conclui) entra como candidato extra, e a varredura do
// índice geral cobre quem só veio pela sincronização. A lápide sempre
// vence: excluído não aparece em busca nenhuma.
async function participantesPorCelular(cel) {
  const candidatos = new Set(await kvCmd(['SMEMBERS', 'panel:participants:index']));
  const codIdx = await kvCmd(['GET', `panel:bycel:${cel}`]);
  if (codIdx && codigoNumerico(codIdx)) candidatos.add(String(codIdx));
  const achados = [];
  for (const codigo of candidatos) {
    if (await isTombstoned(codigo, cel)) continue;
    const p = await getParticipant(String(codigo));
    if (p && soDigitos(p.celular) === cel) achados.push(p);
  }
  return achados;
}
// IMPORTADOS com um celular: o índice panel:cvimp:bycel (via
// _curriculo.js) devolve os ids; a meta de cada um vem em seguida.
async function importadosPorCelular(cel) {
  const ids = await curriculo.listarIdsImportadosPorCelular(cel);
  const metas = [];
  for (const id of ids || []) {
    const meta = await curriculo.lerMetaCurriculoImportado(id);
    if (meta) metas.push(meta);
  }
  return metas;
}
// O nome registrado combina com a busca (os dois já sem acento e em
// minúsculas via textoChave) quando o nome CONTÉM o texto buscado —
// ou, com 2+ palavras buscadas, quando TODAS elas aparecem no nome
// (quem digita "souza maria" acha "Maria Clara Souza").
function textoCombina(alvo, buscaChave) {
  if (!alvo || !buscaChave) return false;
  if (alvo.includes(buscaChave)) return true;
  const palavras = buscaChave.split(/\s+/).filter(Boolean);
  if (palavras.length < 2) return false;
  return palavras.every((w) => alvo.includes(w));
}
function nomeCombina(nomeRegistro, buscaChave) {
  return textoCombina(textoChave(nomeRegistro || ''), buscaChave);
}
// BUSCA POR CARGO OU PROFISSÃO (pedido do Augusto em 25 dez 2026,
// 23:05; termo dele das 23:06: "CARGO e PROFISSÃO"): no participante,
// o termo casa com a ÁREA (a profissão) e a VAGA (o cargo pretendido);
// no IMPORTADO, casa com o TEXTO do currículo (textoBusca — o índice
// guardado na importação justamente para esta busca, porque o
// importado não tem área/vaga estruturados).
function cargoCombina(p, buscaChave) {
  return textoCombina(textoChave([p && p.area, p && p.vaga].filter(Boolean).join(' ')), buscaChave);
}
function cargoCombinaTexto(texto, buscaChave) {
  return textoCombina(textoChave(texto || ''), buscaChave);
}

// ------------------------------------------------- grupo empresarial
// A chave do grupo é a RAIZ do CNPJ (8 primeiros dígitos): matriz e
// filiais da mesma empresa caem no mesmo grupo sem cadastro extra.
// Empresa de outro grupo (outra raiz) NÃO enxerga alerta nem observação.
function grupoIdDeCnpj(cnpj) {
  const n = String(cnpj || '').replace(/\D/g, '');
  return n.length === 14 ? n.slice(0, 8) : null;
}
function grupoDoUsuario(user) {
  return user && user.ident ? grupoIdDeCnpj(user.ident.cnpj) : null;
}
async function getGroup(groupId) {
  return kvGetJson(`panel:group:${groupId}`, { groupId, cnpjs: [], unidades: [] });
}
async function saveGroup(group) {
  await kvSetJson(`panel:group:${group.groupId}`, group);
  await kvCmd(['SADD', 'panel:groups:index', group.groupId]);
}
// A cada identificação salva, a unidade daquele usuário entra no cadastro
// do grupo (CNPJ + nome fantasia + centro de custo). O regimePadrao da
// unidade NÃO é sobrescrito aqui: ele nasce null e só muda por edição
// futura do cadastro (admin) — a identificação não sabe o regime da
// unidade, quem sabe é o cadastro.
async function upsertUnidadeDoGrupo(user) {
  const groupId = grupoDoUsuario(user);
  if (!groupId || !user.ident) return null;
  return withLock(`group:${groupId}`, async () => {
    const group = await getGroup(groupId);
    if (!group.cnpjs.includes(user.ident.cnpj)) group.cnpjs.push(user.ident.cnpj);
    const chaveUnidade = `${user.ident.cnpj}|${user.ident.centroCusto}`;
    const existente = (group.unidades || []).find((u) => `${u.cnpj}|${u.centroCusto}` === chaveUnidade);
    if (existente) {
      existente.nomeFantasia = user.ident.nomeFantasia;
    } else {
      group.unidades.push({
        cnpj: user.ident.cnpj, nomeFantasia: user.ident.nomeFantasia,
        centroCusto: user.ident.centroCusto, regimePadrao: null,
      });
    }
    group.updatedAt = now();
    await saveGroup(group);
    return group;
  });
}
async function getGroupAlert(groupId, codigo) {
  if (!groupId) return null;
  const a = await kvGetJson(`panel:galert:${groupId}:${codigo}`, null);
  return a && a.ativo ? a : null;
}
async function getGroupObs(groupId, codigo) {
  if (!groupId) return [];
  return kvGetJson(`panel:gobs:${groupId}:${codigo}`, []);
}
// ------------------------------------------------- recado ao candidato (ETAPA 64 — Fase 2C do desenho da Maga no painel)
// TERCEIRO tipo de anotação, separado da observação privada (saveNote)
// e da observação do grupo (addGroupObservation): o RECADO é escrito
// pela equipe PARA o candidato ler na Área do Participante, no bloco
// "✉️ Recados da equipe". Mora em panel:recados:<codigo> (lista, mais
// antigo primeiro). Quem escreve é qualquer usuário do painel COM
// ACESSO àquele candidato (a mesma régua de podeVerParticipante —
// separação por empresa vale: quem não vê o candidato, não escreve,
// não edita e não apaga recado dele). Editar: só quem escreveu (ou o
// admin). Apagar: quem escreveu, o admin ou o nível diretoria
// desbloqueado. Toda escrita/edição/remoção fica no histórico de
// atividade de quem fez (logActivity) e no historico do próprio
// registro enquanto ele existir. A exclusão definitiva (painel ou
// autoexclusão) apaga a chave junto — recado não sobrevive ao cadastro.
async function getCandidateNotes(codigo) {
  const lista = await kvGetJson(`panel:recados:${codigo}`, []);
  return Array.isArray(lista) ? lista : [];
}
function recadoPublico(rec, user) {
  if (!rec) return null;
  return {
    id: rec.id,
    texto: rec.texto || '',
    registradoPor: rec.registradoPor
      ? { nome: nomeExibicaoAutor(rec.registradoPor.userId, rec.registradoPor.nome), nomeFantasia: rec.registradoPor.nomeFantasia || '' }
      : { nome: '', nomeFantasia: '' },
    ts: rec.ts || '',
    editadoEm: rec.editadoEm || null,
    meu: Boolean(user && rec.registradoPor && rec.registradoPor.userId === user.id),
    podeApagar: Boolean(user && rec.registradoPor
      && (rec.registradoPor.userId === user.id || user.role === 'admin')),
  };
}
// Visão do alerta para a tela: só é montada para usuário do MESMO grupo
// (a chave já é por grupo — quem é de fora nem tem como endereçar).
function groupAlertPublico(a, user) {
  if (!a) return null;
  return {
    motivo: a.motivo,
    motivoLabel: ALERTA_MOTIVO_LABELS[a.motivo] || a.motivo,
    texto: a.texto || '',
    registradoPor: a.registradoPor || null,
    ts: a.ts || '',
    meu: Boolean(a.registradoPor && a.registradoPor.userId === user.id),
  };
}
// Quem pode TIRAR alguém da pasta 🔴 Candidatos em Alerta (item 25):
// quem registrou o alerta, o admin (Augusto) ou o nível DIRETORIA
// desbloqueado nesta sessão. A remoção em si segue a do item 9:
// suave, com removidoPor (quem/quando) e histórico no registro.
function alertaPodeRemover(a, user, session) {
  if (!a || !a.registradoPor) return false;
  return a.registradoPor.userId === user.id
    || user.role === 'admin'
    || diretoriaDesbloqueada(session, user);
}
// ------------------------------------------------- lista importada do grupo (item 10)
// A entrada importada é por (grupo, CELULAR) — não por código: na hora da
// importação a pessoa normalmente NÃO é participante ainda. Ela fica
// dormente até um participante com aquele celular ser consultado por um
// recrutador DO GRUPO. O casamento é uma leitura só, na chave do grupo de
// quem consulta: empresa de fora nem endereça a chave.
async function getGroupImportEntry(groupId, celular) {
  if (!groupId) return null;
  const cel = soDigitos(celular);
  if (!cel) return null;
  const e = await kvGetJson(`panel:gimport:${groupId}:${cel}`, null);
  return e && e.ativo ? e : null;
}
// Entrada importada aplicável a ESTE código: se um recrutador do grupo já
// descartou o aviso para este código ("não é esta pessoa" — número
// reciclado), o aviso não aparece mais para este participante; a entrada
// continua valendo para o número em si.
async function getGroupImportParaCodigo(groupId, celular, codigo) {
  const e = await getGroupImportEntry(groupId, celular);
  if (!e) return null;
  if ((e.descartes || []).some((d) => d.codigo === String(codigo))) return null;
  return e;
}
// Visão da entrada importada para a tela: NOME DA LISTA em destaque (é a
// conferência de identidade contra o número reciclado) + origem e data.
// O banner é de ATENÇÃO, não de certeza: quem decide é o recrutador,
// depois de conferir se o nome da lista é o nome do candidato.
function groupImportPublico(e) {
  if (!e) return null;
  return {
    nomeLista: e.nomeLista || '',
    origem: 'lista importada da empresa',
    importadoEm: e.ts || '',
    avisoReciclado: true,
  };
}
async function apagarEntradaImportada(groupId, celular) {
  const e = await kvGetJson(`panel:gimport:${groupId}:${celular}`, null);
  if (e && e.batchId) await kvCmd(['SREM', `panel:gimportbatchcel:${groupId}:${e.batchId}`, celular]);
  await kvCmd(['DEL', `panel:gimport:${groupId}:${celular}`]);
  await kvCmd(['SREM', 'panel:gimport:bycel:' + celular, groupId]);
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
async function registrarCodigo(codigo, origem) {
  // SET NX: se o código já foi emitido alguma vez (mesmo excluído), não reemite.
  return kvCmd(['SET', `panel:code:${codigo}`, JSON.stringify({ issuedAt: now(), origem }), 'NX']);
}
// ÍNDICE POR CELULAR (panel:bycel) — CORREÇÃO DE CAPACIDADE (28 dez
// 2026): com a morte da varredura do concluirEnvio (api/participante.js),
// o bycel virou a ÚNICA porta de "mesmo celular = mesmo código" — então
// TODO nascimento de participante alimenta o índice: o concluirEnvio e
// a volta validada (api/participante.js) já gravavam; o syncParticipants
// (Forms/planilha) NÃO gravava e passou a gravar via este ajudante; a
// base antiga foi completada uma vez pela ação backfillBycel.
// Regra de escrita (a mesma nos dois lugares): NUNCA rouba apontamento
// VÁLIDO de outro código — se a chave já aponta para um registro cujo
// celular normalizado É aquela chave, ela fica (duplicidade real de
// número na base: o primeiro indexado vence, como a varredura antiga
// já fazia por ordem arbitrária do conjunto). Apontamento VELHO (o
// registro alvo mudou de número ou sumiu) é corrigido para quem casa.
// Devolve: 'gravado' | 'ja-ok' | 'corrigido' | 'conflito' | 'sem-numero'.
async function apontarBycel(codigo, celularBruto) {
  const chave = soDigitos(celularBruto);
  if (!chave || chave.length < 10) return 'sem-numero';
  const atual = await kvCmd(['GET', `panel:bycel:${chave}`]);
  if (atual && String(atual) === String(codigo)) return 'ja-ok';
  if (atual) {
    const alvo = await getParticipant(String(atual));
    if (alvo && soDigitos(alvo.celular) === chave) return 'conflito';
    await kvCmd(['SET', `panel:bycel:${chave}`, String(codigo)]);
    return 'corrigido';
  }
  await kvCmd(['SET', `panel:bycel:${chave}`, String(codigo)]);
  return 'gravado';
}

// ------------------------------------------------- exclusão pelo painel (item 13)
// Exclusão DEFINITIVA de participante disparada do PAINEL (nível
// diretoria). Espelha excluirDefinitivo de api/participante.js — a
// diferença é só quem pede (lá, o próprio participante pela Área; aqui,
// um usuário com diretoria desbloqueada) e o motivo gravado na lápide.
// Mesma ordem de sempre: LÁPIDES primeiro, depois apaga tudo — ficha,
// participações, preferência, CURRÍCULO da ferramenta, cruzamento,
// alerta/observações de TODOS os grupos, entradas importadas daquele
// celular e as menções ao código nas pastas/notas/históricos de cada
// recrutador. panel:code:<codigo> NÃO é apagado (impede reemissão).
// ===== ETAPA 40 — PENDENTES DE VALIDAÇÃO (lado do painel) =====
// O motor do pendente mora em api/participante.js (é lá que o envio
// acontece); aqui ficam as peças que o painel precisa: ler/apagar o
// registro pendente, varrer os expirados ao listar e limpar o
// pendente dentro da exclusão definitiva do painel. As chaves são as
// mesmas (panel:pendente:<codigo>, panel:pend:bycel:<celular>,
// panel:pend:index, coleção de pendentes de _curriculo.js).
async function lerPendentePainel(codigo) {
  if (!codigo) return null;
  return kvGetJson(`panel:pendente:${codigo}`, null);
}
async function apagarPendentePainel(codigo) {
  const pend = await lerPendentePainel(codigo);
  await curriculo.apagarCurriculoPendente(codigo);
  await kvCmd(['DEL', `panel:pendente:${codigo}`]);
  await kvCmd(['SREM', 'panel:pend:index', String(codigo)]);
  if (pend && pend.celular) {
    const cel = soDigitos(pend.celular);
    const dono = await kvCmd(['GET', `panel:pend:bycel:${cel}`]);
    if (dono === String(codigo)) await kvCmd(['DEL', `panel:pend:bycel:${cel}`]);
  }
  if (pend && pend.tokenDecisao) await kvCmd(['DEL', `panel:pendtoken:${pend.tokenDecisao}`]);
  return pend;
}
async function contarPendenteStatsPainel(campo) {
  const chave = `panel:pendstats:${dataHoraSP().slice(0, 10)}`;
  const atual = (await kvGetJson(chave, null)) || { recebidos: 0, barrados: 0, corrigidos: 0, desistencias: 0, expirados: 0 };
  atual[campo] = (atual[campo] || 0) + 1;
  await kvSetJson(chave, atual, 40 * 24 * 3600);
  return atual;
}
async function varrerPendentesExpiradosPainel() {
  const codigos = await kvCmd(['SMEMBERS', 'panel:pend:index']);
  let expirados = 0;
  for (const codigo of codigos) {
    const pend = await lerPendentePainel(codigo);
    if (!pend) { await kvCmd(['SREM', 'panel:pend:index', String(codigo)]); continue; }
    if (Date.parse(pend.expiraEm || '') <= Date.now()) {
      const p = await kvGetJson(`panel:participant:${codigo}`, null);
      if (p) await apagarPendentePainel(codigo);
      else await excluirParticipanteDefinitivo({ codigo: pend.codigo, celular: pend.celular, nome: pend.nome }, 'pendente-expirado-sem-correcao');
      await contarPendenteStatsPainel('expirados');
      expirados++;
    }
  }
  return expirados;
}

async function excluirParticipanteDefinitivo(p, motivo) {
  const codigo = String(p.codigo);
  const celular = soDigitos(p.celular);
  const resumo = { participacoes: 0, consultas: 0, convites: 0, pastas: 0, gruposLimpos: 0, importsLimpos: 0, curriculoApagado: false };

  await kvSetJson(`panel:tomb:${codigo}`, { celular, ts: now(), motivo, nome: p.nome || '' });
  if (celular) await kvSetJson(`panel:tombcel:${celular}`, { codigo, ts: now() });
  await kvCmd(['SADD', 'panel:tombstones:index', codigo]);

  const participations = await kvGetJson(`panel:participations:${codigo}`, []);
  resumo.participacoes = participations.length;
  await kvCmd(['DEL', `panel:participant:${codigo}`]);
  await kvCmd(['DEL', `panel:participations:${codigo}`]);
  await kvCmd(['DEL', `panel:pref:${codigo}`]);
  await kvCmd(['SREM', 'panel:participants:index', codigo]);

  if (await curriculo.apagarCurriculo(codigo)) resumo.curriculoApagado = true;

  // ETAPA 40: o PENDENTE de validação deste código (e o deste
  // celular, se estiver sob outro código) também morre na exclusão
  // definitiva do painel — registro + arquivo pendente.
  if (await apagarPendentePainel(codigo)) resumo.pendenteApagado = true;
  if (celular) {
    const donoPend = await kvCmd(['GET', `panel:pend:bycel:${celular}`]);
    if (donoPend && String(donoPend) !== codigo) {
      if (await apagarPendentePainel(String(donoPend))) resumo.pendenteApagado = true;
    }
  }

  // DOCUMENTOS DA CONTRATAÇÃO (item 18): a exclusão definitiva apaga
  // também os documentos guardados na aba "📄 Contratos para Assinar"
  // para este participante (arquivos, metas e índices).
  resumo.documentosApagados = await curriculo.apagarDocumentosDoParticipante(codigo);

  // FLUXO NOVO (22 dez 2026): currículos ESTAGIADOS daquele celular
  // (anexo temporário da Área, chaves panel:cvstage* de
  // participante.js) também são apagados — a exclusão definitiva é de
  // TUDO, inclusive do temporário. Saem também o índice celular ->
  // código e a trava de tentativas do dia.
  if (celular) {
    const tokensStage = await kvCmd(['SMEMBERS', `panel:cvstage:bycel:${celular}`]);
    for (const t of tokensStage) {
      const metaStage = await kvGetJson(`panel:cvstage:${t}`, null);
      if (metaStage && metaStage.pedacos) {
        for (let i = 0; i < metaStage.pedacos; i++) await kvCmd(['DEL', `panel:cvstagefile:${t}:${i}`]);
      }
      await kvCmd(['DEL', `panel:cvstage:${t}`]);
      resumo.estagiadosApagados = (resumo.estagiadosApagados || 0) + 1;
    }
    await kvCmd(['DEL', `panel:cvstage:bycel:${celular}`]);
    await kvCmd(['DEL', `panel:bycel:${celular}`]);
  }

  const cross = await kvGetJson(`panel:cross:${codigo}`, { consultations: [], invites: [] });
  resumo.consultas = (cross.consultations || []).length;
  resumo.convites = (cross.invites || []).length;
  await kvCmd(['DEL', `panel:cross:${codigo}`]);

  // ETAPA 64 (Fase 2C): os RECADOS AO CANDIDATO também morrem na
  // exclusão definitiva — recado é dado da pessoa; apagado o cadastro,
  // some junto, como todo o resto.
  resumo.recadosApagados = (await getCandidateNotes(codigo)).length;
  await kvCmd(['DEL', `panel:recados:${codigo}`]);

  // SCORE DO CANDIDATO (Missão 2): o cache do score também morre na
  // exclusão definitiva — é leitura derivada do currículo da pessoa.
  await kvCmd(['DEL', `panel:score:${codigo}`]);

  const gruposDoCodigo = await kvCmd(['SMEMBERS', `panel:galert:bycode:${codigo}`]);
  for (const g of gruposDoCodigo) {
    await kvCmd(['DEL', `panel:galert:${g}:${codigo}`]);
    await kvCmd(['DEL', `panel:gobs:${g}:${codigo}`]);
    if (celular) await kvCmd(['DEL', `panel:galertcel:${g}:${celular}`]);
    resumo.gruposLimpos++;
  }
  await kvCmd(['DEL', `panel:galert:bycode:${codigo}`]);

  if (celular) {
    const gruposImport = await kvCmd(['SMEMBERS', `panel:gimport:bycel:${celular}`]);
    for (const g of gruposImport) {
      await apagarEntradaImportada(g, celular);
      resumo.importsLimpos++;
    }
    await kvCmd(['DEL', `panel:gimport:bycel:${celular}`]);
  }

  const userIds = await listUserIds();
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
  return resumo;
}

// --------------------------------- trava de retorno de excluídos (item 23)
// IMPRESSÃO DURÁVEL do importado excluído: a sincronização não conhece
// estas chaves e a limpeza de registros não as toca — só a readmissão
// pela diretoria (readmitirQuarentena) ou uma nova exclusão do mesmo
// conteúdo mexem nelas. A impressão do PARTICIPANTE excluído são as
// lápides (panel:tomb/panel:tombcel), que já nasceram duráveis.
async function registrarImpressaoExcluidoHash(hash, dados) {
  const h = String(hash || '').trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(h)) return false;
  await kvSetJson(`panel:excl:hash:${h}`, { ...dados, hash: h, excluidoEm: (dados && dados.excluidoEm) || now() });
  await kvCmd(['SADD', 'panel:excl:index', h]);
  return true;
}
async function impressaoExcluidoHash(hash) {
  const h = String(hash || '').trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(h)) return null;
  return kvGetJson(`panel:excl:hash:${h}`, null);
}
async function apagarImpressaoExcluidoHash(hash) {
  const h = String(hash || '').trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(h)) return;
  await kvCmd(['DEL', `panel:excl:hash:${h}`]);
  await kvCmd(['SREM', 'panel:excl:index', h]);
}
// Levanta as lápides de um participante (readmissão pela diretoria):
// apaga tomb + tombcel + sai do índice. panel:code:<codigo> FICA — o
// código antigo nunca é reemitido; se a pessoa voltar a participar,
// nasce um código novo, como manda a regra de sempre.
async function levantarLapidesExcluido(codigo, celular) {
  const cod = codigoNumerico(codigo);
  const cel = soDigitos(celular);
  if (cel) {
    const t = await kvGetJson(`panel:tombcel:${cel}`, null);
    if (t && t.codigo && !cod) return levantarLapidesExcluido(t.codigo, cel);
    await kvCmd(['DEL', `panel:tombcel:${cel}`]);
  }
  if (cod) {
    const t = await kvGetJson(`panel:tomb:${cod}`, null);
    const celDaLapide = t && t.celular ? soDigitos(t.celular) : '';
    if (celDaLapide && celDaLapide !== cel) await kvCmd(['DEL', `panel:tombcel:${celDaLapide}`]);
    await kvCmd(['DEL', `panel:tomb:${cod}`]);
    await kvCmd(['SREM', 'panel:tombstones:index', cod]);
  }
}
// Forma pública de um item da quarentena para a tela da diretoria:
// nome/celular/origem e DE QUAL EXCLUSÃO VEIO — sem o arquivo.
function resumoQuarentena(m) {
  const ex = m.exclusao || {};
  return {
    id: m.id, origemQuarentena: m.origemQuarentena || '', motivo: m.motivo || '',
    nome: m.nome || '', celular: m.celular || '', nomeArquivo: m.nomeArquivo || '',
    codigoImpExcluido: m.codigoImpExcluido || '',
    exclusao: {
      codigo: ex.codigo || '', codigoImp: ex.codigoImp || '', celular: ex.celular || '',
      ts: ex.ts || '', motivo: ex.motivo || '', nome: ex.nome || '',
    },
    tentativas: m.tentativas || 1, criadoEm: m.criadoEm || '', ultimaTentativaEm: m.ultimaTentativaEm || '',
    semArquivo: Boolean(m.semArquivo),
  };
}

// ------------------------------------------------- anunciar vaga (item 24): ajudantes
// Identificador do pedido: legível no tempo (base36) + aleatório curto.
function anuncioNovoId() {
  return `anu-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
}
async function getPedidoAnuncio(id) {
  if (!/^anu-[a-z0-9]+-[a-z0-9]+$/.test(String(id || ''))) return null;
  return kvGetJson(`panel:anuncio:${id}`, null);
}
async function savePedidoAnuncio(p) {
  await kvSetJson(`panel:anuncio:${p.id}`, p);
  await kvCmd(['SADD', 'panel:anuncio:index', p.id]);
  await kvCmd(['SADD', `panel:anuncio:byuser:${p.userId}`, p.id]);
}
// Todos os pedidos (mais novos primeiro), com teto de leitura para a
// tela nunca varrer a base inteira sem necessidade.
async function listarPedidosAnuncio(limite = 200) {
  const ids = await kvCmd(['SMEMBERS', 'panel:anuncio:index']);
  const pedidos = [];
  for (const id of ids || []) {
    const p = await getPedidoAnuncio(id);
    if (p) pedidos.push(p);
  }
  pedidos.sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm)));
  return pedidos.slice(0, limite);
}

// ----------------------------------------------------------------
// CENTRAL DIGITAL — FASE 1 (25 dez 2026): LINK EXCLUSIVO por
// vaga/empresa. O registro vive em panel:vagalink:<id> (+ índice
// panel:vagalink:index) e é lido pelo lado do candidato
// (api/participante.js, lerVagaLink) para amarrar o envio à vaga e
// à empresa e montar a tela final. Nesta fase só a CENTRAL (admin)
// cria/edita/exclui links, pelas ações vagaLink* abaixo; a tela de
// configuração das modalidades A/B/C é a Fase 3. O id é a parte da
// URL (?vaga=<id>) — curto, sem dado pessoal, sem segredo.
const VAGALINK_MODALIDADES = ['A', 'B', 'C'];
function vagaLinkIdOk(id) {
  return /^[a-z0-9][a-z0-9-]{2,40}$/.test(String(id || ''));
}
function vagaLinkSlug(texto) {
  return String(texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24);
}
async function getVagaLinkReg(id) {
  if (!vagaLinkIdOk(id)) return null;
  return kvGetJson(`panel:vagalink:${String(id).toLowerCase()}`, null);
}
async function listarVagaLinks() {
  const ids = (await kvCmd(['SMEMBERS', 'panel:vagalink:index'])) || [];
  const out = [];
  for (const id of ids) {
    const l = await getVagaLinkReg(id);
    if (l) out.push(l);
  }
  out.sort((a, b) => String(b.criadoEm || '').localeCompare(String(a.criadoEm || '')));
  return out;
}
function vagaLinkPublico(l) {
  if (!l) return null;
  return {
    id: l.id, vagaTexto: l.vagaTexto || '', empresaNome: l.empresaNome || '',
    modalidade: l.modalidade || 'A', whatsapp: l.whatsapp || '',
    emailEntrega: l.emailEntrega || '', ativo: l.ativo !== false,
    recrutadores: Array.isArray(l.recrutadores) ? l.recrutadores : [],
    cnpj: l.cnpj || '', periodoDe: l.periodoDe || '', periodoAte: l.periodoAte || '',
    criadoEm: l.criadoEm || '', criadoPor: l.criadoPor || '',
    atualizadoEm: l.atualizadoEm || '',
  };
}

// ----------------------------------------------------------------
// CENTRAL DIGITAL — FASE 2 (25 dez 2026): visão por EMPRESA/VAGA +
// separação por empresa validada NO SERVIDOR.
// Situação do participante, derivada do que já existe (sem campo
// novo): selecionado = convite pra entrevista (pasta entrevista),
// reserva ou contratação no cruzamento; em análise = o cartão já
// foi aberto por alguém (consultations); novo = ninguém abriu.
const SITUACOES_VAGA = {
  novo: 'Novo',
  'em-analise': 'Em análise',
  selecionado: 'Selecionado para entrevista',
};
function situacaoParticipante(cross) {
  const c = cross || {};
  if ((Array.isArray(c.invites) && c.invites.length) || c.reservation || c.hiring) return 'selecionado';
  if (Array.isArray(c.consultations) && c.consultations.length) return 'em-analise';
  return 'novo';
}
// ------------------------------------------------------ ETAPA 62
// TELA INICIAL DO PAINEL (Fase 1 da reorganização aprovada pelo
// Augusto em 26 dez 2026): o carimbo de RECEPÇÃO do participante,
// ordenável, para a fila de trabalho sair em ordem de chegada.
// Fonte 1: a meta do currículo guardado (guardadoEm, ISO) — é o
// instante em que o envio entrou na ferramenta. Fonte 2: o data_hora
// do registro ('DD/MM/AAAA HH:MM:SS', horário de São Paulo = UTC-3,
// sem horário de verão desde 2019). Sem nenhum dos dois: 0 (vai para
// o começo da fila dos antigos — é trabalho parado há mais tempo).
function recebidoTsDe(p, meta) {
  if (meta && meta.guardadoEm) {
    const t = Date.parse(meta.guardadoEm);
    if (!Number.isNaN(t)) return t;
  }
  const dh = String((p && p.data_hora) || '');
  const m = dh.match(/^(\d{2})\/(\d{2})\/(\d{4})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (m) return Date.UTC(+m[3], +m[2] - 1, +m[1], +m[4] + 3, +m[5], +(m[6] || 0));
  const t2 = Date.parse(dh);
  return Number.isNaN(t2) ? 0 : t2;
}
// ------------------------------------------------------ ETAPA 72
// FORMATO VIVO DO INÍCIO (aprovado pelo Augusto em 28 dez 2026): a
// SÉRIE DA SEMANA do gráfico "📊 Movimento de Candidatos". Dia civil
// em São Paulo ('AAAA-MM-DD') de um instante, e as 7 chaves Seg–Dom
// da semana corrente (a semana de hoje, em São Paulo).
function diaChaveSP(ts) {
  try {
    const partes = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(ts));
    const g = {};
    for (const parte of partes) g[parte.type] = parte.value;
    return `${g.year}-${g.month}-${g.day}`;
  } catch { return ''; }
}
function chavesSemanaSP() {
  const hoje = diaChaveSP(instantePainel().getTime());
  const m = hoje.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return [];
  const base = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const dow = new Date(base).getUTCDay(); // 0=dom..6=sáb, no calendário civil de SP
  const segunda = base - ((dow + 6) % 7) * 86400000;
  const chaves = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(segunda + i * 86400000);
    const dd = String(d.getUTCDate()).padStart(2, '0');
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    chaves.push(`${d.getUTCFullYear()}-${mm}-${dd}`);
  }
  return chaves;
}
// ------------------------------------------------------ ETAPA 83
// LINHA LARANJA DO GRÁFICO (pedido do Augusto em 29 dez 2026, prévia
// aprovada): a série diária de currículos IMPORTADOS, no MESMO
// formato da serieSemana (7 dias Seg–Dom). A contagem NÃO varre as
// metas a cada reconsulta da Início (seriam dezenas de milhares de
// leituras por minuto): vive em contadores por dia no KV —
//   panel:impserie:dia:<AAAA-MM-DD>  (dia civil de SP da importação)
// alimentados por (a) UM backfill único a partir do campo
// importadoEm/guardadoEm REAL de cada meta (ação
// backfillSerieImportados, nível diretoria, em lotes com checkpoint)
// e (b) daí em diante, um INCR a cada importação nova bem-sucedida
// (registrarImportadoNaSerie, chamado pelos fluxos que gravam
// importado: importCurriculos e a readmissão da quarentena). O INCR
// só vale depois que o backfill ativa a série (chave
// panel:impserie:ativa): antes disso quem conta é a varredura do
// backfill, e o fechamento dele soma o que entrou durante a varredura
// (diferença do índice) — nenhum registro é contado duas vezes nem
// fica de fora. Sem a série ativa, o resumoInicio devolve a série de
// importados ZERADA apenas como campo presente (a tela mostra a
// linha rente à base) — o backfill roda logo após a publicação.
const IMP_SERIE_PREFIXO = 'panel:impserie:dia:';
async function serieImportadosDaSemana(serieChaves) {
  const out = [];
  for (const chave of serieChaves || []) {
    const v = await kvCmd(['GET', IMP_SERIE_PREFIXO + chave]);
    out.push(Number(v) || 0);
  }
  return out;
}
async function registrarImportadoNaSerie() {
  // ETAPA 83.1: até 3 tentativas com pausa curta — na medição da
  // estreia, sob a rajada da importação em ondas, ~0,1% dos INCRs
  // falhava em silêncio (erro de rede engolido) e o dia ficava
  // subcontado; a tentativa repetida fecha essa fresta sem nunca
  // derrubar a importação (que é o que importa).
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    try {
      const ativa = await kvCmd(['GET', 'panel:impserie:ativa']);
      if (!ativa) return;
      await kvCmd(['INCR', IMP_SERIE_PREFIXO + diaChaveSP(Date.now())]);
      return;
    } catch {
      if (tentativa < 2) await new Promise((r) => setTimeout(r, 150));
    }
  }
}
// Rótulo curto do recebimento, em São Paulo: '26/12 · 08:10'.
function rotuloRecebido(ts) {
  if (!ts) return '';
  try {
    const partes = new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit',
      hour: '2-digit', minute: '2-digit', hour12: false,
    }).formatToParts(new Date(ts));
    const g = {};
    for (const parte of partes) g[parte.type] = parte.value;
    return `${g.day}/${g.month} · ${g.hour}:${g.minute}`;
  } catch { return ''; }
}

// A régua da separação: admin vê tudo; participante SEM link segue
// as regras de sempre; link SEM lista de recrutadores também. Com
// lista, só os autorizados (e o admin) enxergam o participante —
// em TODA superfície (busca, lista, abertura, download, lote,
// exportação). Saber o código NÃO abre o currículo de outra
// empresa: quem não pode ver recebe o mesmo 404 de quem não existe.
async function podeVerParticipante(user, p) {
  if (!user || user.role === 'admin') return true;
  if (!p || !p.vagaLinkId) return true;
  const link = await getVagaLinkReg(p.vagaLinkId);
  if (!link) return true;
  const autorizados = Array.isArray(link.recrutadores) ? link.recrutadores : [];
  if (!autorizados.length) return true;
  return autorizados.includes(user.id);
}
async function vagaVisivelPara(user, link) {
  if (!user || user.role === 'admin') return true;
  if (!link) return true;
  const autorizados = Array.isArray(link.recrutadores) ? link.recrutadores : [];
  return !autorizados.length || autorizados.includes(user.id);
}
// Participantes de uma vaga (vagaLinkId '' = envios sem link).
async function participantesDaVaga(vagaLinkId) {
  const codigos = await kvCmd(['SMEMBERS', 'panel:participants:index']);
  const out = [];
  for (const codigo of codigos || []) {
    if (await isTombstoned(codigo)) continue;
    const p = await getParticipant(codigo);
    if (!p) continue;
    if ((p.vagaLinkId || '') === (vagaLinkId || '')) out.push(p);
  }
  out.sort((a, b) => Number(b.codigo) - Number(a.codigo));
  return out;
}
function dataIsoDe(valor) {
  const s = String(valor || '');
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  return '';
}
async function cartaoVaga(user, p) {
  const cross = await getCross(p.codigo);
  const sit = situacaoParticipante(cross);
  const meta = await curriculo.lerMetaCurriculo(p.codigo);
  return {
    codigo: p.codigo, nome: p.nome || '', area: p.area || '', vaga: p.vaga || '',
    situacao: sit, situacaoRotulo: SITUACOES_VAGA[sit],
    recebidoEm: dataIsoDe(meta ? meta.guardadoEm : '') || dataIsoDe(p.data_hora),
    temCurriculo: Boolean(meta),
    // SCORE DO CANDIDATO (Missão 2, Etapa C): bolinha na lista de
    // candidatos da vaga também.
    scoreCandidato: await obterScoreParticipante(p.codigo, p, meta, { calcular: true }),
  };
}
async function contadoresDaVaga(user, vagaLinkId) {
  const ps = await participantesDaVaga(vagaLinkId);
  const cont = { recebidos: 0, novos: 0, emAnalise: 0, selecionados: 0 };
  for (const p of ps) {
    if (!(await podeVerParticipante(user, p))) continue;
    cont.recebidos++;
    const sit = situacaoParticipante(await getCross(p.codigo));
    if (sit === 'novo') cont.novos++;
    else if (sit === 'em-analise') cont.emAnalise++;
    else cont.selecionados++;
  }
  return cont;
}
// --- LOTE ORGANIZADO: ZIP mínimo (store/deflate) com os currículos
// + a lista-índice. Sem dependência nova: zlib do Node e CRC32
// próprio (tabela), o mesmo formato que o Windows/WhatsApp abrem.
const CRC_TABELA = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) c = CRC_TABELA[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function montarZip(entradas) {
  const zlib = require('node:zlib');
  const locais = [];
  const centrais = [];
  let offset = 0;
  for (const e of entradas) {
    const nomeBuf = Buffer.from(e.nome, 'utf8');
    const comp = zlib.deflateRawSync(e.buffer);
    const crc = crc32(e.buffer);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(comp.length, 18); local.writeUInt32LE(e.buffer.length, 22);
    local.writeUInt16LE(nomeBuf.length, 26);
    locais.push(local, nomeBuf, comp);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x0800, 8); central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16); central.writeUInt32LE(comp.length, 20); central.writeUInt32LE(e.buffer.length, 24);
    central.writeUInt16LE(nomeBuf.length, 28); central.writeUInt32LE(offset, 42);
    centrais.push(central, nomeBuf);
    offset += 30 + nomeBuf.length + comp.length;
  }
  const cd = Buffer.concat(centrais);
  const fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0);
  fim.writeUInt16LE(entradas.length, 8); fim.writeUInt16LE(entradas.length, 10);
  fim.writeUInt32LE(cd.length, 12); fim.writeUInt32LE(offset, 16);
  return Buffer.concat([...locais, cd, fim]);
}
function slugArquivo(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'curriculo';
}
function csvCampo(v) {
  const s = String(v == null ? '' : v);
  return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function linhaIndiceCsv(cartao) {
  return [cartao.nome, cartao.codigo, cartao.situacaoRotulo, cartao.vaga, cartao.area, cartao.recebidoEm].map(csvCampo).join(';');
}
const CABECALHO_INDICE = 'Nome;Código Único;Situação;Vaga;Área;Recebido em';
// --- CONVITE EM LOTE PELO WHATSAPP (Etapa 71, 27 dez 2026) ---
// Ordem do Augusto (~11:56): montar TUDO no painel — seleção pelos 3
// critérios juntos (cargo + CEP/distância + faixa etária), editor da
// mensagem com prévia, custo estimado na tela e rascunhos salvos — com
// o DISPARO TRAVADO: a API oficial do WhatsApp ainda NÃO foi
// contratada (é o projeto de janeiro, junto da simulação do Fábio) e
// quem libera o disparo é SÓ o Augusto. Por isso:
// - a configuração mora no servidor, em panel:config:disparo
//   ({ habilitado:false } é o padrão de nascimento) e SÓ o login do
//   Augusto (role admin) liga/desliga (ação definirDisparoConfig);
// - a API conta como "configurada" só quando a variável de ambiente
//   PANEL_WHATSAPP_API_KEY existir no servidor (hoje não existe);
// - a ação dispararLote é um STUB TRAVADO: registra a tentativa no
//   rascunho e responde o motivo do bloqueio — NÃO existe código de
//   envio nenhum nesta etapa, para ninguém, em hipótese alguma.
// Custo estimado: R$ 0,035 por mensagem (utilidade, API oficial — o
// valor da simulação de 23 dez 2026); a tela avisa que é estimativa e
// o valor final é o da operadora. O lote é de NO MÁXIMO 200
// candidatos (o maior tamanho que o Augusto citou: 10–200 por vez).
const LOTE_CUSTO_UNITARIO = 0.035;
const LOTE_MAX_CANDIDATOS = 200;
async function getDisparoConfig() {
  const cfg = await kvGetJson('panel:config:disparo', null);
  return {
    habilitado: Boolean(cfg && cfg.habilitado),
    atualizadoPor: (cfg && cfg.atualizadoPor) || '',
    atualizadoEm: (cfg && cfg.atualizadoEm) || '',
  };
}
function whatsApiConfigurada() {
  return Boolean(process.env.PANEL_WHATSAPP_API_KEY);
}
function loteNovoId() {
  return `lote-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
}
async function getLote(id) {
  if (!/^lote-[a-z0-9]+-[a-z0-9]+$/.test(String(id || ''))) return null;
  return kvGetJson(`panel:lote:${id}`, null);
}
function lotePublico(l) {
  if (!l) return null;
  return {
    id: l.id, status: l.status || 'rascunho',
    criadoPor: l.criadoPor || { userId: '', label: '' }, criadoEm: l.criadoEm || '',
    criterios: l.criterios || {}, total: (l.candidatos || []).length,
    custoUnitario: l.custoUnitario ?? LOTE_CUSTO_UNITARIO,
    custoEstimado: l.custoEstimado ?? 0,
    tentativasBloqueadas: (l.tentativas || []).length,
  };
}
function loteCompleto(l) {
  if (!l) return null;
  return { ...lotePublico(l), candidatos: l.candidatos || [], mensagem: l.mensagem || '', vagaTexto: l.vagaTexto || '', empresaNome: l.empresaNome || '', tentativas: l.tentativas || [] };
}
// Idade do candidato a partir do texto de busca do currículo (a mesma
// régua do nascimento da triagem, agora com VALOR — extrairValor-
// Nascimento em api/_curriculo.js): ano de nascimento vira idade pelo
// ano corrente de São Paulo; idade declarada vale como declarada.
// Sem nenhuma das formas → null (a idade NUNCA é chutada).
function idadeDoTextoBusca(textoBusca) {
  const t = String(textoBusca || '');
  if (!t) return null;
  const v = curriculo.extrairValorNascimento(t, t);
  if (!v || (!v.ano && !v.idade)) return null;
  if (v.ano) {
    const anoAtual = Number(dataHoraSP().slice(0, 4));
    const idade = anoAtual - v.ano;
    if (idade < 14 || idade > 99) return null;
    return { idade, base: 'ano' };
  }
  return { idade: v.idade, base: 'idade' };
}
// --- ENTREGA ORGANIZADA (solicitação; a execução é a Fase 3) ---
function entregaNovoId() {
  return `ent-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
}
async function getEntrega(id) {
  if (!/^ent-[a-z0-9]+-[a-z0-9]+$/.test(String(id || ''))) return null;
  return kvGetJson(`panel:entrega:${id}`, null);
}
async function listarEntregas(limite = 100) {
  const ids = (await kvCmd(['SMEMBERS', 'panel:entrega:index'])) || [];
  const out = [];
  for (const id of ids) {
    const e = await getEntrega(id);
    if (e) out.push(e);
  }
  out.sort((a, b) => String(b.criadoEm || '').localeCompare(String(a.criadoEm || '')));
  return out.slice(0, limite);
}
function entregaPublica(e) {
  if (!e) return null;
  let status = e.status || 'Solicitada';
  if (status === 'Pronta' && e.linkExpiraEm && Date.parse(e.linkExpiraEm) <= Date.now()) status = 'Expirada';
  return {
    id: e.id, criadoEm: e.criadoEm || '', solicitadoPor: e.solicitadoPor || '',
    vagaLinkId: e.vagaLinkId || '', vagaTexto: e.vagaTexto || '', empresaNome: e.empresaNome || '',
    total: Array.isArray(e.codigos) ? e.codigos.length : 0, status,
    linkExpiraEm: e.linkExpiraEm || '', entregueEm: e.entregueEm || '',
    downloads: e.downloads || 0, emailEntrega: e.emailEntrega || '',
  };
}
const ENTREGA_LINK_BASE = 'https://desafios.chancenavaga.com.br/api/panel';
function urlEntrega(e) {
  return e && e.linkToken ? `${ENTREGA_LINK_BASE}?action=baixarEntrega&token=${e.linkToken}` : '';
}
// Escopo de visibilidade do histórico: o GRUPO do usuário (mesma raiz
// de CNPJ); sem grupo válido, só os pedidos dele.
function anuncioNoEscopo(p, user, groupId) {
  if (!p) return false;
  return groupId ? p.grupoRaiz === groupId : p.userId === user.id;
}
// Forma pública do pedido para as telas: sem os metadados internos da
// imagem (a imagem em si sai pelo GET verCriativoAnuncio).
function anuncioPublico(p) {
  if (!p) return null;
  const { png, ...resto } = p;
  return { ...resto, temPng: Boolean(png && png.pecas > 0) };
}
// Unidades do grupo do usuário para a tela do anúncio: código de 2
// dígitos pela ordem estável do cadastro (centro de custo, depois
// nome). Endereço/WhatsApp e o último modelo usado vêm do pedido mais
// recente DAQUELA unidade (o cadastro de unidades não guarda
// endereço — sem histórico, os campos abrem vazios, nunca inventados).
async function anuncioUnidades(user) {
  const groupId = grupoDoUsuario(user);
  let brutas = [];
  if (groupId) {
    const group = await getGroup(groupId);
    brutas = (group.unidades || []).slice();
  }
  if (!brutas.length && user.ident) {
    brutas = [{ cnpj: user.ident.cnpj, nomeFantasia: user.ident.nomeFantasia, centroCusto: user.ident.centroCusto }];
  }
  brutas.sort((a, b) => textoChave(`${a.centroCusto}|${a.nomeFantasia}`).localeCompare(textoChave(`${b.centroCusto}|${b.nomeFantasia}`)));
  const unidades = brutas.map((u, i) => ({
    codigo: String(i + 1).padStart(2, '0'),
    chave: `${u.cnpj}|${u.centroCusto}`,
    cnpj: u.cnpj, nome: u.nomeFantasia, centroCusto: u.centroCusto,
    endereco: '', whatsapp: '', ultimoModeloId: null, ultimoModeloEm: null,
  }));
  if (unidades.length) {
    const recentes = await listarPedidosAnuncio(300);
    for (const p of recentes) {
      if (!anuncioNoEscopo(p, user, groupId)) continue;
      const un = unidades.find((u) => u.chave === p.unidadeChave);
      if (!un) continue;
      if (!un.ultimoModeloId) { un.ultimoModeloId = p.modeloId; un.ultimoModeloEm = p.criadoEm; }
      if (!un.endereco && p.endereco) un.endereco = p.endereco;
      if (!un.whatsapp && p.whatsapp) un.whatsapp = p.whatsapp;
    }
  }
  return unidades;
}
// Usos recentes dos modelos no escopo do usuário (a tela monta o
// histórico de cada modelo e o alerta de repetição a partir daqui; o
// servidor RECONFERE no envio — ver criarPedidoAnuncio).
async function anuncioUsosRecentes(user, groupId, limite = 40) {
  const recentes = await listarPedidosAnuncio(300);
  return recentes
    .filter((p) => anuncioNoEscopo(p, user, groupId))
    .slice(0, limite)
    .map((p) => ({
      id: p.id, modeloId: p.modeloId, modeloCodigo: p.modeloCodigo, vaga: p.vaga,
      nome: p.nome, userId: p.userId, unidadeNome: p.unidade ? p.unidade.nome : '',
      centroCusto: p.unidade ? p.unidade.centroCusto : '', regiaoChave: p.regiaoChave || '',
      regiaoRotulo: p.regiaoRotulo || '', status: p.status, criadoEm: p.criadoEm,
    }));
}
// PNG do criativo em pedaços base64 (a requisição da Vercel corta em
// ~4,5 MB; cada pedaço fica bem abaixo disso no KV).
const ANUNCIO_PNG_PEDACO = 350000;
async function anuncioSalvarPng(id, base64) {
  const limpo = String(base64 || '').replace(/\s/g, '');
  const buf = Buffer.from(limpo, 'base64');
  if (!buf.length || buf.length > 4 * 1024 * 1024) return null;
  if (!(buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47)) return null;
  const pecas = Math.ceil(limpo.length / ANUNCIO_PNG_PEDACO);
  for (let i = 0; i < pecas; i++) {
    await kvCmd(['SET', `panel:anuncio:img:${id}:${i}`, limpo.slice(i * ANUNCIO_PNG_PEDACO, (i + 1) * ANUNCIO_PNG_PEDACO)]);
  }
  return { pecas, bytes: buf.length };
}
async function anuncioLerPng(p) {
  if (!p || !p.png || !p.png.pecas) return null;
  let b64 = '';
  for (let i = 0; i < p.png.pecas; i++) {
    const pedaco = await kvCmd(['GET', `panel:anuncio:img:${p.id}:${i}`]);
    if (pedaco == null) return null;
    b64 += pedaco;
  }
  return Buffer.from(b64, 'base64');
}
async function anuncioApagarPng(p) {
  if (!p || !p.png || !p.png.pecas) return;
  for (let i = 0; i < p.png.pecas; i++) {
    await kvCmd(['DEL', `panel:anuncio:img:${p.id}:${i}`]);
  }
}

// ---------------------------------------------------------------- handler
module.exports = async (req, res) => {
  const send = (status, obj) => {
    // Nome do Augusto na exibição (30 dez 2026): registros históricos
    // dele saem com a grafia atual — ver normalizarNomeDonoNaResposta.
    if (obj && typeof obj === 'object') normalizarNomeDonoNaResposta(obj);
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(obj));
  };
  try {
    if (req.method === 'GET') {
      // DOWNLOADS E VISUALIZAÇÃO DE CURRÍCULO — os únicos GETs do
      // painel (lotes do currículo, 21 dez 2026). Exigem a sessão do
      // painel no parâmetro `token` (a mesma sessão de 12h do login):
      // arquivo de candidato só abre para recrutador LOGADO, nunca por
      // link solto.
      // - downloadCurriculo: pelo CÓDIGO do participante (só numérico).
      // - downloadCurriculoImportado: pelo ID do importado ("imp-...").
      // - verCurriculo / verCurriculoImportado (item 16): o MESMO
      //   arquivo, com Content-Disposition: inline — PDF e imagem
      //   abrem em tela no navegador em vez de baixar.
      const q = new URL(req.url || '', 'http://local').searchParams;
      const acaoGet = q.get('action') || '';
      if (acaoGet === 'baixarEntrega') {
        // CENTRAL DIGITAL — FASE 3: a ENTREGA ORGANIZADA sai por um
        // LINK SEGURO (token aleatório de 192 bits, validade de 7
        // dias) — sem login: o token é a credencial da empresa
        // autorizada. O download baixa o MESMO ZIP do lote
        // (currículos + índice) e REGISTRA a entrega: status vira
        // Entregue, com data e contador de downloads.
        const tokEnt = String(q.get('token') || '');
        const acesso = /^[a-f0-9]{48}$/.test(tokEnt) ? await kvGetJson(`panel:entregaacesso:${tokEnt}`, null) : null;
        if (!acesso) return send(404, { error: 'Link de entrega não encontrado.' });
        if (Date.parse(acesso.expiraEm || '') <= Date.now()) return send(410, { error: 'Este link de entrega venceu. Peça um link novo para a central do Chance na Vaga.' });
        const entrega = await getEntrega(acesso.entregaId);
        if (!entrega) return send(404, { error: 'Entrega não encontrada.' });
        const entradasEnt = [];
        const linhasEnt = [CABECALHO_INDICE];
        for (const cod of entrega.codigos || []) {
          if (await isTombstoned(cod)) continue;
          const pE = await getParticipant(cod);
          if (!pE) continue;
          const arqE = await curriculo.lerArquivoCurriculo(cod);
          if (!arqE) continue;
          const cartaoE = await cartaoVaga(null, pE);
          const extE = (String(arqE.meta.nomeArquivo || '').match(/\.(\w{3,4})$/) || [])[1] || arqE.meta.tipo || 'pdf';
          entradasEnt.push({ nome: `curriculos/${cod}-${slugArquivo(pE.nome)}.${extE}`, buffer: arqE.buffer });
          linhasEnt.push(linhaIndiceCsv(cartaoE));
        }
        if (!entradasEnt.length) return send(404, { error: 'Nenhum currículo disponível nesta entrega.' });
        const leiaMeEnt = [
          'ENTREGA ORGANIZADA — Chance na Vaga / Central Digital',
          entrega.vagaTexto ? `Vaga: ${entrega.vagaTexto}${entrega.empresaNome ? ` — ${entrega.empresaNome}` : ''}` : '',
          `Gerada pela central em ${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}.`,
          `Currículos neste pacote: ${entradasEnt.length}.`,
          'O arquivo indice.csv traz nome, Código Único e situação de cada candidato.',
          'Guarde este pacote com cuidado: ele tem currículos de candidatos (dado pessoal, LGPD).',
        ].filter(Boolean).join('\n');
        entradasEnt.unshift({ nome: 'LEIA-ME.txt', buffer: Buffer.from(leiaMeEnt, 'utf8') });
        entradasEnt.splice(1, 0, { nome: 'indice.csv', buffer: Buffer.from('\uFEFF' + linhasEnt.join('\r\n'), 'utf8') });
        const zipEnt = montarZip(entradasEnt);
        entrega.downloads = (entrega.downloads || 0) + 1;
        if (entrega.status !== 'Entregue') { entrega.status = 'Entregue'; entrega.entregueEm = now(); }
        await kvSetJson(`panel:entrega:${entrega.id}`, entrega);
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/zip');
        res.setHeader('Content-Disposition', `attachment; filename="entrega-curriculos-${entrega.id}.zip"`);
        res.setHeader('Content-Length', String(zipEnt.length));
        return res.end(zipEnt);
      }
      const ACOES_GET = ['downloadCurriculo', 'downloadCurriculoImportado', 'verCurriculo', 'verCurriculoImportado', 'downloadDocumento', 'verDocumento', 'verCriativoAnuncio', 'verCurriculoPendente', 'downloadCurriculoPendente', 'baixarLote'];
      if (!ACOES_GET.includes(acaoGet)) return send(405, { error: 'Use POST.' });
      const disposicao = acaoGet.startsWith('ver') ? 'inline' : 'attachment';
      const dlToken = q.get('token') || '';
      const dlSession = dlToken ? await kvGetJson(`panel:session:${dlToken}`, null) : null;
      if (!dlSession) return send(401, { error: 'Sessão ausente ou vencida. Entre no painel de novo.' });
      const dlUser = await getUser(dlSession.userId);
      if (!dlUser) return send(401, { error: 'Usuário não encontrado.' });
      if (dlUser.blocked) return send(403, { error: 'Acesso bloqueado.' });
      // TRAVA DE MANUTENÇÃO também nos downloads/visualizações (GET):
      // baixar/ver arquivo é ação autenticada do painel — usuário que
      // não o Augusto recebe a mensagem de manutenção enquanto a
      // trava estiver ativa (antes até do portão de recuperação).
      if (barradoNaManutencao(dlUser)) return send(403, { error: MSG_MANUTENCAO, manutencao: true });
      // PORTÃO DE ENTRADA DOS CONTATOS DE RECUPERAÇÃO (item 22):
      // baixar/ver arquivo também é USAR o painel — sem os contatos
      // cadastrados, o GET responde a mesma cobrança das ações POST.
      if (!temRecuperacao(dlUser)) return send(403, { error: 'Para concluir seu acesso, cadastre um e-mail e um celular seus — são eles que recuperam sua senha se você esquecer.', needsRecuperacao: true });
      if (acaoGet === 'downloadCurriculoImportado' || acaoGet === 'verCurriculoImportado') {
        // TRAVA DO ARQUIVO (30 dez 2026): ver/baixar arquivo do
        // Arquivo de Currículos segue a mesma trava das ações POST.
        if (await arquivoBloqueadoPara(dlSession, dlUser)) return send(403, { error: ERRO_ARQUIVO_MANUTENCAO, manutencao: true });
        // Importado não é participante: não tem lápide nem código — o id
        // é gerado pelo servidor na importação e validado no formato.
        const dlId = String(q.get('id') || '');
        if (!/^imp-[a-z0-9]+-[a-z0-9]+$/i.test(dlId)) return send(400, { error: 'Identificador de currículo do Arquivo de Currículos inválido.' });
        const arqImp = await curriculo.lerArquivoCurriculoImportado(dlId);
        if (!arqImp) return send(404, { error: 'Currículo do Arquivo de Currículos não encontrado.' });
        const nomeSeguroImp = String(arqImp.meta.nomeArquivo || `curriculo-importado-${dlId}`).replace(/[^\w.\- ]+/g, '_');
        res.statusCode = 200;
        res.setHeader('Content-Type', curriculo.MIME[arqImp.meta.tipo] || 'application/octet-stream');
        res.setHeader('Content-Disposition', `${disposicao}; filename="${nomeSeguroImp}"`);
        res.setHeader('Content-Length', String(arqImp.buffer.length));
        return res.end(arqImp.buffer);
      }
      if (acaoGet === 'downloadDocumento' || acaoGet === 'verDocumento') {
        // DOCUMENTO DA CONTRATAÇÃO (item 18): pelo CÓDIGO do
        // participante + o id do documento ("doc-..."), gerado pelo
        // servidor no anexo e validado no formato. Mesma sessão dos
        // currículos: sem sessão válida, 401 — documento de
        // contratação nunca abre por link solto.
        const docCodigo = codigoNumerico(q.get('codigo'));
        if (!docCodigo) return send(400, { error: ERRO_CODIGO });
        const docId = String(q.get('docId') || '');
        if (!/^doc-[a-z0-9]+-[a-z0-9]+$/i.test(docId)) return send(400, { error: 'Identificador de documento inválido.' });
        if (await isTombstoned(docCodigo)) return send(404, { error: 'Participante não encontrado.' });
        const arqDoc = await curriculo.lerArquivoDocumento(docCodigo, docId);
        if (!arqDoc) return send(404, { error: 'Documento não encontrado.' });
        const nomeSeguroDoc = String(arqDoc.meta.nomeArquivo || `documento-${docId}`).replace(/[^\w.\- ]+/g, '_');
        res.statusCode = 200;
        res.setHeader('Content-Type', curriculo.MIME[arqDoc.meta.tipo] || 'application/octet-stream');
        res.setHeader('Content-Disposition', `${disposicao}; filename="${nomeSeguroDoc}"`);
        res.setHeader('Content-Length', String(arqDoc.buffer.length));
        return res.end(arqDoc.buffer);
      }
      if (acaoGet === 'verCriativoAnuncio') {
        // CRIATIVO DO PEDIDO DE ANÚNCIO (item 24): a imagem PNG final
        // do anúncio, pelo id do pedido ("anu-..."). Mesma sessão dos
        // currículos — e SÓ o dono do pedido ou o admin (a central)
        // enxerga: criativo de outra empresa não abre por link solto.
        const pedidoImg = await getPedidoAnuncio(q.get('id'));
        if (!pedidoImg) return send(404, { error: 'Pedido não encontrado.' });
        if (dlUser.role !== 'admin' && pedidoImg.userId !== dlUser.id) {
          return send(403, { error: 'Este criativo pertence a outro pedido.' });
        }
        const bufImg = await anuncioLerPng(pedidoImg);
        if (!bufImg) return send(404, { error: 'Este pedido não tem imagem anexada.' });
        res.statusCode = 200;
        res.setHeader('Content-Type', 'image/png');
        res.setHeader('Content-Disposition', `inline; filename="criativo-${pedidoImg.id}.png"`);
        res.setHeader('Content-Length', String(bufImg.length));
        res.setHeader('Cache-Control', 'private, no-store');
        return res.end(bufImg);
      }
      if (acaoGet === 'verCurriculoPendente' || acaoGet === 'downloadCurriculoPendente') {
        // ETAPA 40: o arquivo PENDENTE (currículo barrado pela
        // varredura, ainda não recepcionado) — abre pelo código do
        // pendente, com a mesma sessão dos outros arquivos. Sem
        // pendente aberto naquele código, 404.
        const pendCodigo = codigoNumerico(q.get('codigo'));
        if (!pendCodigo) return send(400, { error: ERRO_CODIGO });
        const pendReg = await lerPendentePainel(pendCodigo);
        if (!pendReg) return send(404, { error: 'Nenhum currículo pendente neste código.' });
        const arqPend = await curriculo.lerArquivoCurriculoPendente(pendCodigo);
        if (!arqPend) return send(404, { error: 'Arquivo pendente não encontrado.' });
        const nomeSeguroPend = String(arqPend.meta.nomeArquivo || `curriculo-pendente-${pendCodigo}`).replace(/[^\w.\- ]+/g, '_');
        res.statusCode = 200;
        res.setHeader('Content-Type', curriculo.MIME[arqPend.meta.tipo] || 'application/octet-stream');
        res.setHeader('Content-Disposition', `${disposicao}; filename="${nomeSeguroPend}"`);
        res.setHeader('Content-Length', String(arqPend.buffer.length));
        return res.end(arqPend.buffer);
      }
      if (acaoGet === 'baixarLote') {
        // CENTRAL DIGITAL — FASE 2: o LOTE ORGANIZADO da visão por
        // empresa/vaga — UM arquivo ZIP com os currículos pedidos +
        // a lista-índice (nome + Código Único + situação). A
        // separação por empresa vale aqui igual: código de link
        // restrito a outro recrutador é PULADO em silêncio (e
        // contado no LEIA-ME), nunca incluído.
        const codigosLote = String(q.get('codigos') || '').split(',').map((c) => codigoNumerico(c)).filter(Boolean).slice(0, 200);
        if (!codigosLote.length) return send(400, { error: 'Nenhum código válido no pedido do lote.' });
        const entradas = [];
        const linhas = [CABECALHO_INDICE];
        let pulados = 0;
        for (const cod of codigosLote) {
          if (await isTombstoned(cod)) { pulados++; continue; }
          const pL = await getParticipant(cod);
          if (!pL || !(await podeVerParticipante(dlUser, pL))) { pulados++; continue; }
          const arqL = await curriculo.lerArquivoCurriculo(cod);
          if (!arqL) { pulados++; continue; }
          await kvCmd(['INCR', `panel:baixados:${pL.vagaLinkId || 'semlink'}`]);
          const cartaoL = await cartaoVaga(dlUser, pL);
          const extL = (String(arqL.meta.nomeArquivo || '').match(/\.(\w{3,4})$/) || [])[1] || arqL.meta.tipo || 'pdf';
          entradas.push({ nome: `curriculos/${cod}-${slugArquivo(pL.nome)}.${extL}`, buffer: arqL.buffer });
          linhas.push(linhaIndiceCsv(cartaoL));
        }
        if (!entradas.length) return send(404, { error: 'Nenhum currículo disponível neste lote.' });
        const leiaMe = [
          'LOTE ORGANIZADO — Chance na Vaga / Central Digital',
          `Gerado em ${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })} por ${dlUser.label || dlUser.id}.`,
          `Currículos neste pacote: ${entradas.length}.`,
          pulados ? `Códigos pedidos e NÃO incluídos (sem currículo, inexistentes ou de outra empresa): ${pulados}.` : '',
          'O arquivo indice.csv traz nome, Código Único e situação de cada candidato deste lote.',
        ].filter(Boolean).join('\n');
        entradas.unshift({ nome: 'LEIA-ME.txt', buffer: Buffer.from(leiaMe, 'utf8') });
        entradas.splice(1, 0, { nome: 'indice.csv', buffer: Buffer.from('\uFEFF' + linhas.join('\r\n'), 'utf8') });
        const zip = montarZip(entradas);
        // O GET não tem o loadState/logActivity do escopo POST:
        // grava a atividade direto no estado do usuário, no mesmo
        // formato ({ts, text}, teto de 200).
        const stLote = await kvGetJson(`panel:state:${dlUser.id}`, { folders: {}, notes: {}, activity: [] });
        stLote.activity = Array.isArray(stLote.activity) ? stLote.activity : [];
        stLote.activity.unshift({ ts: now(), text: `Baixou um lote organizado com ${entradas.length - 2} currículo(s) (${codigosLote.length} código(s) pedidos${pulados ? `, ${pulados} de fora` : ''}).` });
        stLote.activity = stLote.activity.slice(0, 200);
        await kvSetJson(`panel:state:${dlUser.id}`, stLote);
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/zip');
        res.setHeader('Content-Disposition', `attachment; filename="lote-curriculos-${new Date().toISOString().slice(0, 10)}.zip"`);
        res.setHeader('Content-Length', String(zip.length));
        return res.end(zip);
      }
      const dlCodigo = codigoNumerico(q.get('codigo'));
      if (!dlCodigo) return send(400, { error: ERRO_CODIGO });
      if (await isTombstoned(dlCodigo)) return send(404, { error: 'Participante não encontrado.' });
      // CENTRAL DIGITAL — FASE 2: separação por empresa também no
      // arquivo — participante de link restrito a outros
      // recrutadores responde o mesmo 404 de quem não existe.
      const pDl = await getParticipant(dlCodigo);
      if (pDl && !(await podeVerParticipante(dlUser, pDl))) return send(404, { error: 'Participante não encontrado.' });
      const arq = await curriculo.lerArquivoCurriculo(dlCodigo);
      if (!arq) return send(404, { error: 'Este participante ainda não enviou currículo pela ferramenta.' });
      const nomeSeguro = String(arq.meta.nomeArquivo || `curriculo-${dlCodigo}`).replace(/[^\w.\- ]+/g, '_');
      res.statusCode = 200;
      res.setHeader('Content-Type', curriculo.MIME[arq.meta.tipo] || 'application/octet-stream');
      res.setHeader('Content-Disposition', `${disposicao}; filename="${nomeSeguro}"`);
      res.setHeader('Content-Length', String(arq.buffer.length));
      return res.end(arq.buffer);
    }
    if (req.method !== 'POST') return send(405, { error: 'Use POST.' });
    let body = req.body;
    if (typeof body === 'string') body = JSON.parse(body || '{}');
    if (!body || typeof body !== 'object') body = {};
    const action = String(body.action || '');

    if (action === 'health') {
      let kvOk = false;
      try { await kvCmd(['GET', 'panel:health']); kvOk = true; } catch { kvOk = false; }
      return send(200, { ok: true, kv: kvOk, apiKeyConfigured: Boolean(process.env.PANEL_API_KEY) });
    }

    // --- rotas de administração do sistema (seed/sync), protegidas pela PANEL_API_KEY
    if (action === 'seedUsers' || action === 'syncParticipants' || action === 'listTombstones' || action === 'backfillHashImportados' || action === 'semearRegistroExcluidos' || action === 'reprocessarCurriculos' || action === 'estatisticasPendentes' || action === 'recalcularScores' || action === 'backfillBycel') {
      const key = req.headers['x-panel-key'] || '';
      const expected = process.env.PANEL_API_KEY || '';
      if (!expected) return send(503, { error: 'PANEL_API_KEY não configurada na Vercel.' });
      const a = Buffer.from(String(key));
      const b = Buffer.from(expected);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return send(401, { error: 'Chave inválida.' });

      if (action === 'estatisticasPendentes') {
        // ETAPA 40: os contadores do dia da varredura que não
        // recepciona — é daqui que o relatório das 22:35 lê (chave
        // de API, sem sessão de painel). body.dia ('AAAA-MM-DD') é
        // opcional; sem ele, vale hoje em São Paulo. A varredura de
        // expirados roda antes, pra conta fechar com a pasta.
        await varrerPendentesExpiradosPainel();
        const diaPed = /^\d{4}-\d{2}-\d{2}$/.test(String(body.dia || '')) ? String(body.dia) : dataHoraSP().slice(0, 10);
        const stats = (await kvGetJson(`panel:pendstats:${diaPed}`, null)) || { recebidos: 0, barrados: 0, corrigidos: 0, desistencias: 0, expirados: 0 };
        const pendentesAgora = (await kvCmd(['SMEMBERS', 'panel:pend:index'])).length;
        return send(200, { ok: true, dia: diaPed, ...stats, pendentesAgora });
      }

      if (action === 'backfillBycel') {
        // BACKFILL DO ÍNDICE POR CELULAR (CORREÇÃO DE CAPACIDADE,
        // 28 dez 2026) — manutenção ÚNICA (rodar uma vez após a
        // publicação; rodar de novo é inofensivo, tudo cai em 'ja-ok'):
        // a base antiga nasceu sem panel:bycel para quem veio do
        // sync (Forms/planilha). Esta ação varre o índice geral UMA
        // vez — na manutenção, não no envio — e aponta cada celular
        // normalizado para o seu código, pela regra do apontarBycel
        // (nunca rouba apontamento válido; corrige o velho; conta o
        // conflito real sem tocar). Lápide NÃO ganha índice: excluído
        // segue fora (a exclusão apaga o bycel; aqui ele não renasce).
        const codigos = (await kvCmd(['SMEMBERS', 'panel:participants:index'])) || [];
        const contagem = { gravados: 0, jaOk: 0, corrigidos: 0, conflitos: 0, semNumero: 0, lapides: 0 };
        for (const bruto of codigos) {
          const codigo = codigoNumerico(bruto);
          if (!codigo) continue;
          const p = await getParticipant(codigo);
          if (!p) continue;
          if (await isTombstoned(codigo, p.celular)) { contagem.lapides++; continue; }
          const r = await apontarBycel(codigo, p.celular);
          if (r === 'gravado') contagem.gravados++;
          else if (r === 'ja-ok') contagem.jaOk++;
          else if (r === 'corrigido') contagem.corrigidos++;
          else if (r === 'conflito') contagem.conflitos++;
          else contagem.semNumero++;
        }
        return send(200, { ok: true, total: codigos.length, ...contagem });
      }

      if (action === 'recalcularScores') {
        // SCORE DO CANDIDATO (Missão 2, 27 dez 2026) — LOTE
        // ADMINISTRATIVO no padrão do reprocessarCurriculos (mesma
        // chave de API): calcula/grava o score de quem ainda não tem
        // (ou de todos, com body.forcar=true), em FATIAS
        // (body.limit/offset sobre a lista ordenada de importados +
        // participantes com currículo). Participante: aquece o cache
        // panel:score:<codigo>. Importado: grava na meta. Devolve as
        // contagens da fatia e o total pra paginação.
        const forcar = body.forcar === true;
        const limit = Math.min(Math.max(Number(body.limit) || 100, 1), 500);
        const offset = Math.max(Number(body.offset) || 0, 0);
        const trabalho = [];
        for (const metaImp of await curriculo.listarMetasImportados()) trabalho.push({ tipo: 'imp', meta: metaImp });
        const codsPart = (await kvCmd(['SMEMBERS', 'panel:participants:index'])) || [];
        for (const codigo of codsPart) {
          if (await isTombstoned(codigo)) continue;
          const cvMeta = await curriculo.lerMetaCurriculo(codigo);
          if (cvMeta) trabalho.push({ tipo: 'part', codigo, cvMeta });
        }
        const fatia = trabalho.slice(offset, offset + limit);
        let calculados = 0, semLeitura = 0, jaTinham = 0;
        for (const item of fatia) {
          if (item.tipo === 'imp') {
            const tinha = item.meta.score && item.meta.score.v === scoreMotor.VERSAO_MOTOR;
            if (tinha && !forcar) { jaTinham++; continue; }
            const info = await obterScoreImportado(item.meta, { calcular: true, forcar });
            calculados++;
            if (info && info.score == null) semLeitura++;
          } else {
            const p = await getParticipant(item.codigo);
            if (!p) continue;
            const marca = marcaDoCurriculo(item.cvMeta);
            const cache = await kvGetJson(`panel:score:${item.codigo}`, null);
            const tinha = cache && cache.v === scoreMotor.VERSAO_MOTOR && cache.marca === marca;
            if (tinha && !forcar) { jaTinham++; continue; }
            if (forcar) await kvCmd(['DEL', `panel:score:${item.codigo}`]);
            const info = await obterScoreParticipante(item.codigo, p, item.cvMeta, { calcular: true });
            calculados++;
            if (info && info.score == null) semLeitura++;
          }
        }
        return send(200, { ok: true, total: trabalho.length, offset, processados: fatia.length, calculados, semLeitura, jaTinham, versaoMotor: scoreMotor.VERSAO_MOTOR });
      }

      if (action === 'backfillHashImportados') {
        // BACKFILL da trava de repetidos (item 15): popula o índice de
        // hashes dos importados que entraram antes da trava existir.
        // Idempotente — rodar de novo só confere. Devolve as contagens.
        const r = await curriculo.garantirIndiceHashImportados({ forcar: true });
        return send(200, { ok: true, ...r });
      }

      // REPROCESSAMENTO DA LEITURA (Etapa 35, 23 dez 2026): relê o
      // arquivo guardado de cada currículo com o extrator novo e
      // atualiza triagem/dados/textoBusca — o conserto da leitura dos
      // PDFs antigos (Catho/Pandapé/TMK) aplicado à base já guardada,
      // sem tocar em arquivo, código, dono ou histórico. Em fatias
      // (limit/offset) para caber no tempo da função; dryRun só mede.
      if (action === 'reprocessarCurriculos') {
        const colecao = body.colecao === 'recebidos' ? 'recebidos' : 'importados';
        const idsBody = Array.isArray(body.ids) && body.ids.length ? body.ids.map(String) : null;
        let ids;
        if (colecao === 'importados') {
          const metas = await curriculo.listarMetasImportados();
          ids = idsBody || metas.map((mm) => String(mm.id));
        } else {
          const metas = await curriculo.listarMetasCurriculos();
          ids = idsBody || metas.map((mm) => String(mm.codigo));
        }
        const limite = Math.min(Math.max(Number(body.limit) || 15, 1), 40);
        const offset = Math.max(Number(body.offset) || 0, 0);
        const fatia = ids.slice(offset, offset + limite);
        const itens = [];
        for (const id of fatia) {
          const arq = colecao === 'importados'
            ? await curriculo.lerArquivoCurriculoImportado(id)
            : await curriculo.lerArquivoCurriculo(id);
          if (!arq) { itens.push({ id, ok: false, erro: 'sem-arquivo' }); continue; }
          const antes = arq.meta || {};
          const r = curriculo.triarCurriculoCompleto(arq.buffer, { nomeArquivo: antes.nomeArquivo || '' });
          if (!r.ok) { itens.push({ id, codigo: antes.codigo || '', ok: false, erro: r.erro }); continue; }
          if (!body.dryRun) {
            if (colecao === 'importados') await curriculo.atualizarExtracaoImportado(id, r);
            else await curriculo.atualizarExtracaoRecebido(id, r);
          }
          itens.push({
            id, codigo: antes.codigo || '', ok: true,
            nomeAntes: (antes.dados && antes.dados.nome) || '', nomeDepois: r.dados.nome || '',
            celular: r.dados.celular || '', email: r.dados.email || '',
            cidade: r.dados.cidade || '', uf: r.dados.uf || '', cep: r.dados.cep || '',
            statusAntes: antes.triagem ? antes.triagem.status : '', statusDepois: r.triagem.status,
            faltantes: r.triagem.faltantes || [], sensiveis: r.triagem.sensiveis || [],
          });
        }
        return send(200, { ok: true, colecao, total: ids.length, offset, processados: fatia.length, restantes: Math.max(0, ids.length - offset - fatia.length), itens });
      }
      if (action === 'semearRegistroExcluidos') {
        // SEMEADURA DO REGISTRO DE EXCLUÍDOS (item 23): as exclusões
        // de importados feitas ANTES da trava existir (a LIMPEZA de
        // 22 dez 2026, que tirou os importados de teste guardando só
        // 5) não gravaram impressão — esta ação as grava a partir do
        // backup pré-limpeza, com SET NX: impressão que já existe NÃO
        // é sobrescrita. Idempotente — rodar de novo só confere.
        const registros = Array.isArray(body.registros) ? body.registros.slice(0, 500) : [];
        let gravados = 0;
        let jaExistiam = 0;
        let invalidos = 0;
        for (const r of registros) {
          const h = String((r && r.hash) || '').trim().toLowerCase();
          if (!/^[0-9a-f]{64}$/.test(h)) { invalidos++; continue; }
          const novo = await kvCmd(['SET', `panel:excl:hash:${h}`, JSON.stringify({
            hash: h, nome: String(r.nome || '').slice(0, 120), celular: soDigitos(r.celular),
            nomeArquivo: String(r.nomeArquivo || '').slice(0, 120), codigoImp: String(r.codigoImp || '').slice(0, 20),
            motivo: 'limpeza-22dez-2026', origemRegistro: 'backup-pre-limpeza', excluidoEm: now(),
          }), 'NX']);
          if (novo) { gravados++; await kvCmd(['SADD', 'panel:excl:index', h]); }
          else jaExistiam++;
        }
        const total = (await kvCmd(['SMEMBERS', 'panel:excl:index'])).length;
        return send(200, { ok: true, gravados, jaExistiam, invalidos, total });
      }

      if (action === 'listTombstones') {
        const lista = await kvCmd(['SMEMBERS', 'panel:tombstones:index']);
        const out = [];
        for (const codigo of lista) {
          const t = await kvGetJson(`panel:tomb:${codigo}`, null);
          if (t) out.push({ codigo, celular: t.celular || '', ts: t.ts || '' });
        }
        return send(200, { ok: true, tombstones: out });
      }

      if (action === 'seedUsers') {
        let created = 0;
        let updated = 0;
        for (const u of body.users || []) {
          if (!u.id || !u.pwHash) continue;
          const atual = await getUser(u.id);
          if (!atual) {
            await saveUser({
              id: u.id, label: u.label || u.id, role: u.role === 'admin' ? 'admin' : 'recruiter',
              master: Boolean(u.master),
              pwHash: u.pwHash,
              // Hash da SEGUNDA SENHA de diretoria (item 13): nasce com o
              // usuário quando o seed a informa; sem ela, null.
              dirHash: typeof u.dirHash === 'string' && u.dirHash ? u.dirHash : null,
              // Contatos de recuperação (item 19): o seed NUNCA os cria —
              // quem cadastra é o próprio usuário, na identificação.
              // Usuário novo nasce sem; o re-seed preserva o registro.
              recuperacao: null,
              blocked: false, ident: null,
            });
            created++;
          } else {
            // Re-seed (ex.: troca de senhas) atualiza rótulo/papel/hash e
            // PRESERVA identificação e estado de bloqueio. A marca MASTER
            // só muda quando o seed a informa explicitamente (booleano):
            // seed antigo, sem o campo, não derruba o nível de ninguém.
            // O mesmo vale para o dirHash: só troca quando o seed traz um
            // hash novo — seed antigo, sem o campo, PRESERVA a segunda
            // senha de diretoria já cadastrada.
            atual.label = u.label || atual.label;
            atual.role = u.role === 'admin' ? 'admin' : 'recruiter';
            if (typeof u.master === 'boolean') atual.master = u.master;
            atual.pwHash = u.pwHash;
            if (typeof u.dirHash === 'string' && u.dirHash) atual.dirHash = u.dirHash;
            await saveUser(atual);
            updated++;
          }
        }
        const total = (await listUserIds()).length;
        return send(200, { ok: true, created, updated, total });
      }

      // syncParticipants — respeita as lápides: excluído NUNCA volta.
      // Código não numérico vindo do Forms é IGNORADO (contado à parte):
      // a base é pública e texto livre ali é vetor de injeção no painel.
      let up = 0;
      let skipped = 0;
      let invalidos = 0;
      for (const r of body.records || []) {
        const bruto = String(r.codigo || '').trim();
        const codigo = codigoNumerico(bruto);
        if (!codigo) { if (bruto) invalidos++; continue; }
        if (await isTombstoned(codigo, r.celular)) { skipped++; continue; }
        await withLock(`sync:${codigo}`, async () => {
          if (await isTombstoned(codigo, r.celular)) { skipped++; return; }
          const atual = (await getParticipant(codigo)) || {};
          await kvSetJson(`panel:participant:${codigo}`, { ...atual, ...r, codigo });
          await kvCmd(['SADD', 'panel:participants:index', codigo]);
          // ÍNDICE POR CELULAR (CORREÇÃO DE CAPACIDADE, 28 dez 2026):
          // quem nasce/atualiza pelo sync (Forms/planilha-mestre)
          // entra no panel:bycel — é ele que o concluirEnvio consulta
          // desde que a varredura morreu. Sem isto, o participante do
          // sync reenviaria pela ferramenta e ganharia um código
          // NOVO (duplicado). Se o número MUDOU neste upsert, o
          // apontamento do número antigo sai (só se ainda for dele).
          const celMesclado = r.celular != null ? r.celular : atual.celular;
          await apontarBycel(codigo, celMesclado);
          const celAntigo = soDigitos(atual.celular);
          const celNovoChave = soDigitos(celMesclado);
          if (celAntigo && celAntigo !== celNovoChave) {
            const donoAntigo = await kvCmd(['GET', `panel:bycel:${celAntigo}`]);
            if (donoAntigo && String(donoAntigo) === String(codigo)) {
              await kvCmd(['DEL', `panel:bycel:${celAntigo}`]);
            }
          }
          await registrarCodigo(codigo, 'sync');
          // Histórico de participações do código (a Área do Participante mostra
          // todas as áreas/datas/pontuações, não só o registro mais recente).
          const entry = {
            desafio: r.desafio || '', area: r.area || '', vaga: r.vaga || '',
            data_hora: r.data_hora || '', pontuacao: r.pontuacao || '',
            acertos: r.acertos || '', questoes_respondidas: r.questoes_respondidas || '',
            total_questoes: r.total_questoes || '', nivel: r.nivel || '',
            detalhe: r.detalhe || '', origem: r.origem || '',
          };
          const lista = await kvGetJson(`panel:participations:${codigo}`, []);
          const chave = [entry.data_hora, entry.desafio, entry.area, entry.pontuacao].join('|');
          if (!lista.some((e) => [e.data_hora, e.desafio, e.area, e.pontuacao].join('|') === chave)) {
            lista.push(entry);
          }
          await kvSetJson(`panel:participations:${codigo}`, lista);
          up++;
        });
      }
      const total = (await kvCmd(['SMEMBERS', 'panel:participants:index'])).length;
      return send(200, { ok: true, upserted: up, skippedExcluidos: skipped, rejeitadosCodigoInvalido: invalidos, total });
    }

    // --- login: USUÁRIO + SENHA FORTE, com bloqueio após tentativas erradas
    if (action === 'login') {
      const username = String(body.username || '').trim().toLowerCase();
      const password = String(body.password || '');
      if (!username || !password) return send(400, { error: 'Digite seu usuário e sua senha.' });
      const ip = ipDo(req);
      const lockKey = `panel:loginlock:${username}:${ip}`;
      const failKey = `panel:loginfail:${username}:${ip}`;
      const travado = await kvCmd(['GET', lockKey]);
      if (travado) {
        return send(429, { error: 'Muitas tentativas erradas. Acesso travado por alguns minutos — tente de novo mais tarde.' });
      }
      const user = await getUser(username);
      const ok = user ? verifyPassword(password, user.pwHash) : false;
      if (!ok) {
        const fails = await kvIncrComJanela(failKey, LOGIN_FAIL_WINDOW_S);
        if (fails >= LOGIN_MAX_FAILS) {
          await kvSetJson(lockKey, { lockedAt: now(), username }, LOGIN_LOCK_S);
          await kvCmd(['DEL', failKey]);
        }
        // Erro genérico: não revela se foi o usuário ou a senha.
        return send(401, { error: 'Usuário ou senha não conferidos. Confira e tente de novo.' });
      }
      await kvCmd(['DEL', failKey]);
      if (user.blocked) return send(403, { error: 'Acesso bloqueado. Fale com o Augusto.' });
      // TRAVA DE MANUTENÇÃO: a senha está certa, mas o painel está
      // fechado para todos, menos o Augusto, até 28/12/2026 às 10:00
      // — a recusa é a mensagem de manutenção (não é erro de senha nem
      // bloqueio de conta) e NENHUMA sessão nasce para o usuário
      // barrado.
      if (barradoNaManutencao(user)) return send(403, { error: MSG_MANUTENCAO, manutencao: true });
      registrarNomeDono(user);
      const token = crypto.randomBytes(32).toString('hex');
      // Sessão nova nasce SEM o nível diretoria (item 13): o desbloqueio
      // com a segunda senha é por sessão e precisa ser refeito a cada
      // login — por isso canImportCurriculos é false aqui, mesmo para
      // admin/master: ele só vira true no "me" depois do desbloqueio.
      await kvSetJson(`panel:session:${token}`, { userId: user.id, createdAt: now(), diretoria: false }, SESSION_TTL_S);
      return send(200, {
        ok: true, token, userId: user.id, label: user.label, role: user.role,
        master: isMaster(user), canImportCurriculos: false,
        temSenhaDiretoria: temSenhaDiretoria(user),
        diretoriaCargo: user.ident ? cargoEhDiretoria(user.ident.cargo) : false,
        diretoriaDesbloqueada: false,
        needsIdentification: !user.ident, ident: publicIdent(user),
        // Contatos de recuperação (item 19): só a visão MASCARADA e a
        // cobrança pendente — os valores completos nunca voltam.
        needsRecuperacao: !temRecuperacao(user),
        recuperacao: publicRecuperacao(user),
      });
    }

    // --- daqui para baixo, exige sessão
    const token = String(body.token || '');
    if (!token) return send(401, { error: 'Sessão ausente. Entre de novo.' });
    const session = await kvGetJson(`panel:session:${token}`, null);
    if (!session) return send(401, { error: 'Sessão vencida. Entre de novo.' });
    const user = await getUser(session.userId);
    if (!user) return send(401, { error: 'Usuário não encontrado.' });
    if (user.blocked) return send(403, { error: 'Acesso bloqueado. Fale com o Augusto.' });
    // Nome do Augusto na exibição: aquece o cache com o usuário da
    // sessão e, a cada minuto, com o registro do próprio Augusto —
    // assim a normalização vale também quando OUTRO recrutador abre
    // um cartão com ato histórico dele.
    registrarNomeDono(user);
    if (user.id !== ID_DONO && Date.now() - nomeDonoAquecidoEm > 60000) {
      nomeDonoAquecidoEm = Date.now();
      getUser(ID_DONO).then((u) => registrarNomeDono(u)).catch(() => {});
    }
    // TRAVA DE MANUTENÇÃO na validação da sessão: sessão já aberta de
    // qualquer usuário que não o Augusto PARA de funcionar enquanto a
    // trava estiver ativa — toda ação autenticada responde a mensagem
    // de manutenção. Única exceção: o 'logout', para a pessoa poder
    // sair e a sessão ser apagada de verdade.
    if (action !== 'logout' && barradoNaManutencao(user)) {
      return send(403, { error: MSG_MANUTENCAO, manutencao: true });
    }

    // ------------------------------------------------- nível diretoria (item 13)
    // Conferência da SEGUNDA SENHA com a MESMA trava do login: as chaves
    // de falha/bloqueio são as do login, com o id do usuário no lugar do
    // nome de login — erro na segunda senha conta para o mesmo bloqueio
    // (5 erros -> trava de 15 min). O valor NUNCA é registrado em log.
    // Devolve { ok:true } ou { status, error } para responder direto.
    const conferirSenha2 = async (senha2) => {
      const ip = ipDo(req);
      const lockKey = `panel:loginlock:${user.id}:${ip}`;
      const failKey = `panel:loginfail:${user.id}:${ip}`;
      if (await kvCmd(['GET', lockKey])) {
        return { status: 429, error: 'Muitas tentativas erradas. Acesso travado por alguns minutos — tente de novo mais tarde.' };
      }
      if (!/^\d{8}$/.test(String(senha2 || ''))) return { status: 400, error: ERRO_SENHA2_FORMATO };
      if (!temSenhaDiretoria(user)) {
        return { status: 403, error: 'Você não tem segunda senha de diretoria cadastrada. Fale com o Augusto.' };
      }
      if (!verifyPassword(String(senha2), user.dirHash)) {
        const fails = await kvIncrComJanela(failKey, LOGIN_FAIL_WINDOW_S);
        if (fails >= LOGIN_MAX_FAILS) {
          await kvSetJson(lockKey, { lockedAt: now(), username: user.id }, LOGIN_LOCK_S);
          await kvCmd(['DEL', failKey]);
        }
        return { status: 401, error: 'Segunda senha de diretoria não confere. Confira e tente de novo.' };
      }
      await kvCmd(['DEL', failKey]);
      return { ok: true };
    };
    const desbloquearDiretoria = async () => {
      session.diretoria = true;
      await kvSetJson(`panel:session:${token}`, session, SESSION_TTL_S);
    };

    const loadState = async () => kvGetJson(`panel:state:${user.id}`, { folders: {}, notes: {}, activity: [] });
    const saveState = async (st) => kvSetJson(`panel:state:${user.id}`, st);
    const logActivity = async (st, text) => {
      st.activity.unshift({ ts: now(), text });
      st.activity = st.activity.slice(0, 200);
    };

    switch (action) {
      case 'logout': {
        await kvCmd(['DEL', `panel:session:${token}`]);
        return send(200, { ok: true });
      }
      case 'me': {
        return send(200, {
          ok: true, userId: user.id, label: user.label, role: user.role,
          master: isMaster(user),
          // Importar/excluir agora dependem do DESBLOQUEIO de diretoria
          // desta sessão (item 13) — não mais da marca master.
          canImportCurriculos: diretoriaDesbloqueada(session, user),
          temSenhaDiretoria: temSenhaDiretoria(user),
          diretoriaCargo: user.ident ? cargoEhDiretoria(user.ident.cargo) : false,
          diretoriaDesbloqueada: diretoriaDesbloqueada(session, user),
          // TRAVA DO ARQUIVO (30 dez 2026): a tela só monta a vitrine
          // da aba quando o servidor libera ESTA sessão — a trava de
          // verdade é o 403 das ações da coleção.
          arquivoLiberado: !(await arquivoBloqueadoPara(session, user)),
          needsIdentification: !user.ident,
          ident: user.ident ? { ...user.ident } : null,
          // Contatos de recuperação (item 19): só a visão MASCARADA —
          // os valores completos nunca voltam em resposta nenhuma.
          needsRecuperacao: !temRecuperacao(user),
          recuperacao: publicRecuperacao(user),
        });
      }
      case 'unlockDiretoria': {
        // PORTÃO DE ENTRADA DOS CONTATOS DE RECUPERAÇÃO (item 22):
        // desbloquear a diretoria também é USAR o painel — sem os
        // contatos cadastrados, a cobrança vem primeiro e a segunda
        // senha nem é conferida (não gasta tentativa). As exceções do
        // portão são só saveIdentification, "me" e logout.
        if (!temRecuperacao(user)) {
          return send(403, { error: 'Para concluir seu acesso, cadastre um e-mail e um celular seus — são eles que recuperam sua senha se você esquecer.', needsRecuperacao: true });
        }
        // Desbloqueio do NÍVEL DIRETORIA no meio da sessão (item 13):
        // para quem tem segunda senha cadastrada e não a digitou na
        // identificação (ou entrou por uma sessão nova). A conferência
        // usa a mesma trava de erros do login (conferirSenha2). O
        // desbloqueio NÃO exige identificação salva: ele só marca a
        // sessão — toda ação que usa o poder (importar/excluir) fica
        // DEPOIS do portão da identificação, então desbloquear antes de
        // se identificar não libera nada sozinho.
        const conf = await conferirSenha2(body.senha2);
        if (!conf.ok) return send(conf.status, { error: conf.error });
        await desbloquearDiretoria();
        const st = await loadState();
        await logActivity(st, 'Desbloqueou o nível diretoria nesta sessão.');
        await saveState(st);
        return send(200, {
          ok: true, diretoriaDesbloqueada: true,
          canImportCurriculos: true,
        });
      }
      case 'saveIdentification': {
        const ident = {
          nome: String(body.nome || '').trim(),
          cargo: String(body.cargo || '').trim(),
          nomeFantasia: String(body.nomeFantasia || '').trim(),
          cnpj: String(body.cnpj || '').replace(/\D/g, ''),
          centroCusto: String(body.centroCusto || '').trim(),
        };
        if (!ident.nome || !ident.cargo || !ident.nomeFantasia || !ident.centroCusto) {
          return send(400, { error: 'Preencha nome, cargo, nome fantasia e centro de custo.' });
        }
        if (!cnpjValido(ident.cnpj)) return send(400, { error: 'CNPJ inválido. Confira os números e tente de novo.' });
        // CONTATOS DE RECUPERAÇÃO (item 19): a conferência vem ANTES da
        // segunda senha de diretoria, para uma identificação barrada
        // pela falta dos contatos não gastar tentativa da senha2.
        // - Quem ainda NÃO cadastrou: os dois campos são OBRIGATÓRIOS
        //   — sem os dois válidos, a identificação NÃO conclui (400) e
        //   NADA é salvo.
        // - Quem já cadastrou: não é cobrado; se preencher, é para
        //   ATUALIZAR — e atualizar exige os dois de novo (a tela nunca
        //   recebe os valores completos para "manter um e trocar o
        //   outro"); os dois em branco = não mexe nos contatos.
        const jaTinhaRecuperacao = temRecuperacao(user);
        const recEmailBruto = String(body.emailRecuperacao || '').trim();
        const recCelBruto = String(body.celularRecuperacao || '').trim();
        let novaRecuperacao = null;
        if (!jaTinhaRecuperacao) {
          if (!recEmailBruto || !recCelBruto) {
            return send(400, { error: 'Para concluir seu acesso, cadastre um e-mail e um celular seus — são eles que recuperam sua senha se você esquecer.', needsRecuperacao: true });
          }
          const emailOk = emailRecuperacaoValido(recEmailBruto);
          if (!emailOk) return send(400, { error: 'E-mail de recuperação inválido. Confira e tente de novo.', needsRecuperacao: true });
          const celOk = celularRecuperacaoValido(recCelBruto);
          if (!celOk) return send(400, { error: 'Celular de recuperação inválido. Digite o DDD e o número (10 ou 11 dígitos).', needsRecuperacao: true });
          novaRecuperacao = { email: emailOk, celular: celOk, atualizadoEm: now() };
        } else if (recEmailBruto || recCelBruto) {
          if (!recEmailBruto || !recCelBruto) {
            return send(400, { error: 'Para atualizar seus contatos de recuperação, preencha o e-mail e o celular. Se não quer mudar, deixe os dois em branco.' });
          }
          const emailOk = emailRecuperacaoValido(recEmailBruto);
          if (!emailOk) return send(400, { error: 'E-mail de recuperação inválido. Confira e tente de novo.' });
          const celOk = celularRecuperacaoValido(recCelBruto);
          if (!celOk) return send(400, { error: 'Celular de recuperação inválido. Digite o DDD e o número (10 ou 11 dígitos).' });
          novaRecuperacao = { email: emailOk, celular: celOk, atualizadoEm: now() };
        }
        // NÍVEL DIRETORIA (item 13): cargo de diretoria + segunda senha
        // cadastrada = salvar a identificação EXIGE a segunda senha
        // (campo senha2 do formulário). Sem ela correta, NADA é salvo e
        // nenhum poder abre — é a trava anti-fraude do desenho: digitar
        // "diretor" no cargo, sozinho, não libera nada. Sessão já
        // desbloqueada não digita de novo. Quem declara cargo de
        // diretoria mas NÃO tem segunda senha cadastrada salva a
        // identificação normalmente — e continua sem poder nenhum,
        // porque sem dirHash não existe desbloqueio possível.
        let desbloqueouNaIdent = false;
        if (cargoEhDiretoria(ident.cargo) && temSenhaDiretoria(user) && !diretoriaDesbloqueada(session, user)) {
          const conf = await conferirSenha2(body.senha2);
          if (!conf.ok) return send(conf.status, { error: conf.error });
          desbloqueouNaIdent = true;
        }
        user.ident = ident;
        if (novaRecuperacao) user.recuperacao = novaRecuperacao;
        await saveUser(user);
        // A unidade desta identificação entra no cadastro do grupo
        // empresarial (raiz do CNPJ) — é a amarração que faz as unidades
        // do mesmo grupo "se conversarem" (alerta e observações do grupo).
        await upsertUnidadeDoGrupo(user);
        if (desbloqueouNaIdent) await desbloquearDiretoria();
        const st = await loadState();
        await logActivity(st, 'Salvou a identificação da empresa.');
        if (novaRecuperacao) {
          await logActivity(st, jaTinhaRecuperacao
            ? 'Atualizou os contatos de recuperação da senha.'
            : 'Cadastrou os contatos de recuperação da senha.');
        }
        await saveState(st);
        return send(200, {
          ok: true, ident: publicIdent(user),
          diretoriaCargo: cargoEhDiretoria(ident.cargo),
          diretoriaDesbloqueada: diretoriaDesbloqueada(session, user),
          // Contatos de recuperação (item 19): só a visão MASCARADA.
          needsRecuperacao: !temRecuperacao(user),
          recuperacao: publicRecuperacao(user),
        });
      }
      default:
        break;
    }

    // --- daqui para baixo, exige identificação salva
    if (!user.ident) return send(403, { error: 'Falta salvar sua identificação.', needsIdentification: true });

    // --- PORTÃO DE ENTRADA DOS CONTATOS DE RECUPERAÇÃO (item 22):
    // com a identificação salva mas SEM os contatos, TODA ação daqui
    // para baixo responde a cobrança (403 + needsRecuperacao) até a
    // pessoa completar o cadastro pelo saveIdentification — que fica
    // ANTES deste portão, junto com "me" e "logout", as únicas
    // exceções. É o caso exato do Augusto: identificação antiga já
    // salva, contatos vazios — ele era cobrado na ENTRADA, não só
    // quando fosse salvar a identificação de novo.
    if (!temRecuperacao(user)) {
      return send(403, { error: 'Para concluir seu acesso, cadastre um e-mail e um celular seus — são eles que recuperam sua senha se você esquecer.', needsRecuperacao: true });
    }

    // --- TODA ação que recebe código de participante exige código SÓ
    // NUMÉRICO: a recusa (400) acontece aqui, antes de qualquer leitura ou
    // escrita, para nenhuma ação precisar repetir a checagem.
    const ACOES_COM_CODIGO = ['lookupParticipant', 'toggleFolder', 'saveNote', 'setReservation', 'registerHiring', 'removeHiring', 'registerNaoContratacao', 'removeNaoContratacao', 'registrarDesfechoEntrevista', 'removerDesfechoEntrevista', 'setGroupAlert', 'addGroupObservation', 'addCandidateNote', 'editCandidateNote', 'removeCandidateNote', 'dismissImportAlert', 'excluirParticipante', 'limparHistoricoParticipante', 'excluirCurriculo', 'anexarDocumentoContratacao', 'listarDocumentosContratacao', 'excluirDocumentoContratacao'];
    let codigoAcao = null;
    // Item 25: o setGroupAlert também aceita o código da série IMP
    // ("IMP-0049") — é a entrada da pasta 🔴 Candidatos em Alerta a
    // partir do cartão do currículo IMPORTADO. As demais ações seguem
    // só-números, como sempre.
    let codigoImpAcao = null;
    if (ACOES_COM_CODIGO.includes(action)) {
      codigoAcao = codigoNumerico(body.codigo);
      // Consulta (só ela, item 14): quem digitar o código IMP completo
      // ("IMP-0049") não leva 400 — a entrada vira os dígitos da
      // sequência e o lookupParticipant resolve participante E
      // importado com eles. As demais ações seguem só-números.
      if (!codigoAcao && action === 'lookupParticipant') {
        const impForm = codigoImpDeEntrada(body.codigo);
        if (impForm) codigoAcao = impForm.slice(4);
      }
      // Consulta (só ela, item 14): zeros à esquerda não mudam a
      // sequência — "0001", "01" e "1" são a mesma consulta, valendo
      // para o participante e para a sequência IMP ao mesmo tempo.
      if (codigoAcao && action === 'lookupParticipant') {
        codigoAcao = codigoAcao.replace(/^0+(?=\d)/, '');
      }
      if (!codigoAcao && action === 'setGroupAlert') {
        codigoImpAcao = codigoImpDeEntrada(body.codigo);
      }
      if (!codigoAcao && !codigoImpAcao) return send(400, { error: ERRO_CODIGO });
      // CÓDIGO CANÔNICO (29 dez 2026, com o código nascendo de 8
      // dígitos): a forma DIGITADA pode diferir da forma GRAVADA
      // (com ou sem o zero à esquerda — e a consulta, pelo item 14,
      // ainda corta os zeros). Achando o participante, TODAS as
      // chaves da ação (currículo, cross, pastas, notas, alertas)
      // usam a forma gravada no registro; sem isso, a consulta
      // achava a ficha mas não o currículo dela. Sem participante
      // (código inexistente ou da série IMP), nada muda.
      if (codigoAcao) {
        const pCanon = await getParticipant(codigoAcao);
        if (pCanon && pCanon.codigo) codigoAcao = String(pCanon.codigo);
      }
    }

    switch (action) {
      case 'listCurriculos': {
        // Pasta "Currículos Recepcionados" (lote de 21 dez 2026): TODOS os
        // currículos enviados pela ferramenta, com contadores da triagem.
        // Só metadados e selos — o arquivo em si só sai pelo download
        // (GET com sessão). Ver api/_curriculo.js.
        const metas = await curriculo.listarMetasCurriculos();
        const itens = [];
        for (const meta of metas) {
          if (await isTombstoned(meta.codigo)) continue;
          const p = await getParticipant(meta.codigo);
          if (p && !(await podeVerParticipante(user, p))) continue;
          const r = curriculo.resumoPublico(meta);
          r.nome = p ? (p.nome || '') : '';
          r.celular = p ? (p.celular || '') : '';
          // Inversão da rota (22 dez 2026): selo de validação do
          // celular + nota INTERNA da conferência (o número de dentro
          // do currículo x o validado) — só o painel vê.
          r.celularValidado = p ? (p.celularValidado === true ? true : (p.celularValidado === false ? false : null)) : null;
          r.conferenciaCelular = meta.conferenciaCelular || null;
          // SCORE DO CANDIDATO (Missão 2, Etapa C): bolinha na lista
          // de Currículos Recepcionados (a área vem da meta).
          r.scoreCandidato = p ? await obterScoreParticipante(meta.codigo, p, meta, { calcular: true }) : null;
          itens.push(r);
        }
        return send(200, { ok: true, contadores: curriculo.contadoresDeMetas(metas), itens });
      }
      case 'backfillSerieImportados': {
        if (await arquivoBloqueadoPara(session, user)) return send(403, { error: ERRO_ARQUIVO_MANUTENCAO, manutencao: true });
        // ETAPA 83 — BACKFILL ÚNICO da série de importados por dia
        // (nível DIRETORIA, como importar): conta os importados de
        // cada dia a partir do importadoEm/guardadoEm REAL das metas
        // já gravadas e liga os contadores panel:impserie:dia:*.
        // Chamadas repetidas avançam o checkpoint (panel:impserie:bf):
        //   1ª chamada: fotografa o índice e começa a varredura;
        //   seguintes: varrem lotes de 1.500 metas;
        //   última (fase 'fechar'): soma o que entrou DURANTE a
        //   varredura (ids novos do índice), grava os contadores e
        //   ativa a série (panel:impserie:ativa) — a partir daí o
        //   INCR de registrarImportadoNaSerie mantém os dias novos.
        // Rodar de novo depois de pronto NÃO reconta (responde o
        // estado 'pronto' sem tocar em nada).
        if (!diretoriaDesbloqueada(session, user)) {
          return send(403, { error: ERRO_DIRETORIA });
        }
        const CHAVE_BF = 'panel:impserie:bf';
        let bf = await kvGetJson(CHAVE_BF, null);
        if (bf && bf.fase === 'pronto') {
          // ETAPA 83.1 — RECONTAGEM sob demanda ({recontar:true}): a
          // varredura fecha com uma janela de segundos em que uma
          // importação em andamento pode gravar registros depois da
          // foto do índice e antes da ativação (nem varredura nem
          // INCR os contam). A recontagem refaz a foto e RE-GRAVA os
          // contadores (SET no fechamento, como na primeira vez) —
          // com a base parada, o resultado é exato; a série segue
          // ativa o tempo todo e os INCRs novos continuam valendo
          // (a foto nova já inclui o que eles contaram, porque lê as
          // metas, não os contadores).
          if (body.recontar === true) {
            const idsRec = (await kvCmd(['SMEMBERS', 'panel:cvimp:index'])) || [];
            bf = { fase: 'varrendo', ids: idsRec, pos: 0, contagens: {}, recontagem: true };
            await kvSetJson(CHAVE_BF, bf);
            return send(200, { ok: true, fase: 'varrendo', pos: 0, total: idsRec.length, recontagem: true });
          }
          return send(200, { ok: true, fase: 'pronto', total: (bf.ids || []).length, contagens: bf.contagens || {} });
        }
        if (!bf) {
          const ids = (await kvCmd(['SMEMBERS', 'panel:cvimp:index'])) || [];
          bf = { fase: 'varrendo', ids, pos: 0, contagens: {} };
          await kvSetJson(CHAVE_BF, bf);
          return send(200, { ok: true, fase: 'varrendo', pos: 0, total: ids.length });
        }
        if (bf.fase === 'varrendo') {
          const loteIds = (bf.ids || []).slice(bf.pos || 0, (bf.pos || 0) + 1500);
          for (const idImp of loteIds) {
            const metaImp = await kvGetJson(`panel:cvimpmeta:${idImp}`, null);
            if (!metaImp) continue;
            const tsImp = Date.parse(metaImp.importadoEm || metaImp.guardadoEm || '');
            if (!(tsImp > 0)) continue;
            const diaImp = diaChaveSP(tsImp);
            if (diaImp) bf.contagens[diaImp] = (bf.contagens[diaImp] || 0) + 1;
          }
          bf.pos = (bf.pos || 0) + loteIds.length;
          if (bf.pos >= (bf.ids || []).length) bf.fase = 'fechar';
          await kvSetJson(CHAVE_BF, bf);
          return send(200, { ok: true, fase: bf.fase, pos: bf.pos, total: (bf.ids || []).length });
        }
        // fase 'fechar'
        const antigos = new Set(bf.ids || []);
        const atuais = (await kvCmd(['SMEMBERS', 'panel:cvimp:index'])) || [];
        let novosDurante = 0;
        for (const idImp of atuais) {
          if (antigos.has(idImp)) continue;
          const metaImp = await kvGetJson(`panel:cvimpmeta:${idImp}`, null);
          if (!metaImp) continue;
          const tsImp = Date.parse(metaImp.importadoEm || metaImp.guardadoEm || '');
          if (!(tsImp > 0)) continue;
          const diaImp = diaChaveSP(tsImp);
          if (diaImp) { bf.contagens[diaImp] = (bf.contagens[diaImp] || 0) + 1; novosDurante++; }
        }
        for (const [diaImp, nImp] of Object.entries(bf.contagens)) {
          await kvCmd(['SET', IMP_SERIE_PREFIXO + diaImp, String(nImp)]);
        }
        await kvCmd(['SET', 'panel:impserie:ativa', new Date().toISOString()]);
        bf.fase = 'pronto';
        await kvSetJson(CHAVE_BF, bf);
        return send(200, { ok: true, fase: 'pronto', total: atuais.length, novosDurante, contagens: bf.contagens });
      }
      case 'importCurriculos': {
        if (await arquivoBloqueadoPara(session, user)) return send(403, { error: ERRO_ARQUIVO_MANUTENCAO, manutencao: true });
        // IMPORTAÇÃO DE CURRÍCULOS DE OUTRAS BASES (item 12 do
        // cabeçalho), RE-GATE do item 13: importar agora é poder do
        // NÍVEL DIRETORIA DESBLOQUEADO nesta sessão. A marca master
        // sozinha NÃO basta mais (nem o papel de admin): sem o
        // desbloqueio com a segunda senha, a resposta é 403 MESMO com
        // sessão válida. Cada arquivo passa pela MESMA triagem dos
        // recepcionados; a trava da spec (formato/páginas/tamanho) é
        // POR ARQUIVO: o arquivo recusado volta no relatório do envio
        // com o motivo e NÃO derruba os demais do lote.
        if (!diretoriaDesbloqueada(session, user)) {
          return send(403, { error: ERRO_DIRETORIA });
        }
        const arquivos = Array.isArray(body.arquivos) ? body.arquivos : [];
        if (!arquivos.length) return send(400, { error: 'Nenhum arquivo chegou. Escolha os currículos e tente de novo.' });
        if (arquivos.length > CV_IMPORT_POR_ENVIO_MAX) {
          return send(400, { error: `Muitos arquivos de uma vez: no máximo ${CV_IMPORT_POR_ENVIO_MAX} por envio (a tela manda em sequência, até ${CV_IMPORT_LOTE_MAX} por importação).` });
        }
        // TRAVA DE REPETIDOS (item 15): antes do primeiro lote sob a
        // trava, o backfill popula o índice de hashes dos importados
        // antigos (uma única vez — a flag faz as próximas importações
        // pularem a varredura). Sem isso, os repetidos da primeira leva
        // passariam despercebidos justamente na leva seguinte.
        await curriculo.garantirIndiceHashImportados();
        const lote = `lote-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
        const importadoPor = {
          userId: user.id, nome: firstName(user.ident.nome),
          nomeFantasia: user.ident.nomeFantasia, centroCusto: user.ident.centroCusto,
        };
        const resultados = [];
        for (const a of arquivos) {
          const nomeArquivo = String((a && a.nomeArquivo) || 'curriculo').slice(0, 120);
          const b64 = String((a && a.arquivoBase64) || '').replace(/^data:[^,]*,/, '').replace(/\s/g, '');
          let buf = Buffer.alloc(0);
          if (b64) { try { buf = Buffer.from(b64, 'base64'); } catch { buf = Buffer.alloc(0); } }
          if (!buf.length) {
            resultados.push({ nomeArquivo, ok: false, erro: 'vazio', mensagem: 'O arquivo chegou vazio.' });
            continue;
          }
          const r = curriculo.triarCurriculoCompleto(buf, { nomeArquivo });
          if (!r.ok) {
            const mensagens = {
              formato: 'Formato não aceito aqui. Importe PDF, Word (DOC ou DOCX) ou foto do currículo (JPG ou PNG).',
              tamanho: `Arquivo maior que ${Math.floor(curriculo.MAX_BYTES / (1024 * 1024))} MB — o limite por arquivo é o mesmo do candidato.`,
              paginas: `Este arquivo tem ${r.paginas} páginas — o limite é ${curriculo.MAX_PAGINAS} páginas por currículo.`,
            };
            resultados.push({ nomeArquivo, ok: false, erro: r.erro, mensagem: mensagens[r.erro] || 'Arquivo não aceito.' });
            continue;
          }
          // Conferência + gravação sob a trava DESTE hash: dois envios
          // do mesmo arquivo (no mesmo lote ou em requisições vizinhas)
          // não furam a trava — o segundo sempre encontra o índice que
          // o primeiro acabou de gravar.
          const hash = curriculo.hashDoConteudo(buf);
          let resultado = null;
          await withLock(`cvimp:hash:${hash}`, async () => {
            const existente = await curriculo.buscarImportadoPorHash(hash);
            if (existente) {
              resultado = {
                nomeArquivo, ok: false, erro: 'repetido', codigo: existente.codigo,
                mensagem: `Repetido — este arquivo já foi importado como ${existente.codigo}. Não foi guardado de novo.`,
              };
              return;
            }
            // TRAVA DE RETORNO DE EXCLUÍDOS (item 23): conferência
            // contra as IMPRESSÕES DURÁVEIS antes de guardar. Bateu
            // com excluído (o hash de um importado excluído OU o
            // celular extraído de um participante excluído) → o
            // arquivo NÃO entra na base e NÃO some em silêncio: vai
            // para a QUARENTENA da diretoria, com a origem da
            // exclusão registrada, e o lote o conta à parte.
            const impExcluido = await impressaoExcluidoHash(hash);
            const celArquivo = soDigitos(r.dados && r.dados.celular);
            const tombCelArquivo = !impExcluido && celArquivo
              ? await kvGetJson(`panel:tombcel:${celArquivo}`, null) : null;
            if (impExcluido || tombCelArquivo) {
              const jaEspera = await curriculo.buscarQuarentenaPorHash(hash);
              if (jaEspera) {
                resultado = {
                  nomeArquivo, ok: false, erro: 'quarentena', quarentenaId: jaEspera.id,
                  mensagem: 'Este arquivo é de um registro excluído pela diretoria e JÁ está na quarentena, aguardando a decisão. Não foi guardado de novo.',
                };
                return;
              }
              const qid = `quar-${Date.now().toString(36)}-${crypto.randomBytes(5).toString('hex')}`;
              const exclusao = impExcluido
                ? { codigoImp: impExcluido.codigoImp || '', celular: impExcluido.celular || '', ts: impExcluido.excluidoEm || '', motivo: 'importado-excluido', nome: impExcluido.nome || '' }
                : { codigo: String(tombCelArquivo.codigo || ''), celular: celArquivo, ts: tombCelArquivo.ts || '', motivo: 'participante-excluido', nome: '' };
              await curriculo.salvarQuarentena(qid, buf, {
                nomeArquivo, tipo: r.tipo, tamanhoBytes: r.tamanhoBytes, paginas: r.paginas,
                origemQuarentena: 'importacao', motivo: impExcluido ? 'hash-excluido' : 'celular-excluido',
                nome: (r.dados && r.dados.nome) || impExcluido?.nome || '',
                celular: celArquivo || (impExcluido && impExcluido.celular) || '',
                codigoImpExcluido: impExcluido ? (impExcluido.codigoImp || '') : '',
                exclusao, tentadoPor: importadoPor, criadoEm: now(),
                triagem: r.triagem, dados: r.dados, textoBusca: r.textoBusca,
              });
              resultado = {
                nomeArquivo, ok: false, erro: 'quarentena', quarentenaId: qid,
                mensagem: 'Este arquivo é de um registro excluído pela diretoria. Ele NÃO entrou na base: foi para a quarentena e só volta com autorização da diretoria (segunda senha).',
              };
              return;
            }
            const id = `imp-${Date.now().toString(36)}-${crypto.randomBytes(5).toString('hex')}`;
            // Código do importado na SÉRIE IMP (item 12): contador
            // atômico — único, crescente, nunca reutilizado, e
            // impossível de confundir com código de participante (que
            // é só número). Só arquivo GUARDADO consome número da
            // série — repetido recusado NÃO consome.
            const seqImp = await kvCmd(['INCR', 'panel:cvimp:seq']);
            const codigoImp = `IMP-${String(seqImp).padStart(4, '0')}`;
            const meta = await curriculo.salvarCurriculoImportado(id, buf, {
              nomeArquivo, tipo: r.tipo, tamanhoBytes: r.tamanhoBytes, paginas: r.paginas,
              origem: 'importado', enviadoPor: 'importacao', codigo: codigoImp,
              importadoEm: now(), importadoPor, lote,
              triagem: r.triagem, dados: r.dados, textoBusca: r.textoBusca,
            });
            const resumo = curriculo.resumoImportado(meta);
            // ETAPA 83: importação nova conta na série laranja do dia.
            await registrarImportadoNaSerie();
            resultado = { nomeArquivo, ok: true, id, codigo: codigoImp, status: resumo.status, rotulo: resumo.rotulo, dados: resumo.dados };
          });
          resultados.push(resultado);
        }
        const importados = resultados.filter((x) => x.ok).length;
        const repetidos = resultados.filter((x) => !x.ok && x.erro === 'repetido').length;
        const emQuarentena = resultados.filter((x) => !x.ok && x.erro === 'quarentena').length;
        const recusados = resultados.length - importados;
        const st = await loadState();
        // Histórico registra a AÇÃO e as contagens — nunca nomes de
        // candidatos nem de arquivos (mesma regra LGPD das outras ações).
        await logActivity(st, `Importou currículos de base externa (${importados} guardados, ${recusados} recusados nas travas${repetidos ? `, ${repetidos} por repetição` : ''}${emQuarentena ? `, ${emQuarentena} para a quarentena de excluídos` : ''}).`);
        await saveState(st);
        return send(200, { ok: true, lote, resultados, importados, recusados, repetidos, emQuarentena });
      }
      case 'listCurriculosImportados': {
        if (await arquivoBloqueadoPara(session, user)) return send(403, { error: ERRO_ARQUIVO_MANUTENCAO, manutencao: true });
        // Pasta "📥 Currículos Importados": visível para TODOS os
        // recrutadores (importar é que é master). Busca: texto livre
        // (o código da série IMP, nome extraído, nome do arquivo,
        // cidade e o texto do currículo — cobre cargo/profissão) +
        // filtro por UF + filtro por status (os botões da tela). O
        // CEP guardado nos dados alimenta a busca por raio (ação
        // buscarPorCep, item 16), que cobre as duas coleções.
        // Contadores são da pasta inteira (não do filtro).
        //
        // ETAPA 86 — PAGINAÇÃO NO SERVIDOR: até a Etapa 85 esta ação
        // carregava TODAS as metas (um GET sequencial por registro)
        // e devolvia a lista inteira; com ~60 mil importados ela
        // NÃO respondia em produção (timeout de 240s na varredura
        // geral de 29/12). Agora quem pagina é o servidor
        // (curriculo.listarImportadosPagina): UMA página por vez
        // pela série IMP, contadores por contagem em cache — ver
        // api/_curriculo.js. A resposta mantém os campos de sempre
        // (contadores, itens, totalFiltrado, canImportCurriculos) e
        // ganha pagina/porPagina/totalPaginas/temMais; `itens` agora
        // traz SÓ a página pedida. Chamadas sem pagina/porPagina
        // recebem a página 1 no tamanho padrão da Etapa 81 (10).
        const busca = textoChave(body.busca || '');
        // Item 14: busca só com os números da série IMP ("49", "0049")
        // ou com o código completo casa EXATO com o importado daquela
        // sequência — além da busca por texto de sempre, que continua.
        const impBusca = codigoImpDeEntrada(body.busca);
        const uf = String(body.uf || '').trim().toUpperCase();
        const filtro = ['verde', 'amarelo', 'orientar', 'foto'].includes(String(body.filtro || ''))
          ? String(body.filtro) : 'todos';
        let porPagina = Math.floor(Number(body.porPagina) || 10);
        if (!Number.isFinite(porPagina) || porPagina < 1) porPagina = 10;
        if (porPagina > 50) porPagina = 50;
        let pagina = Math.floor(Number(body.pagina) || 1);
        if (!Number.isFinite(pagina) || pagina < 1) pagina = 1;
        const pag = await curriculo.listarImportadosPagina({
          buscaChave: busca, impBusca, uf, filtro, pagina, porPagina,
        });
        // Item 25: o selo 🔴 da pasta Candidatos em Alerta marca os
        // itens que estão em alerta no grupo de quem consulta (outro
        // grupo não recebe a marca — a chave do alerta é por grupo).
        // ETAPA 86: a conferência é SÓ dos itens DESTA página, numa
        // leitura em lote (antes: um GET por item da base inteira).
        const grupoListaImp = grupoDoUsuario(user);
        if (grupoListaImp && pag.itens.length) {
          const brutos = await kvMGetPainel(pag.itens.map((r) => `panel:galert:${grupoListaImp}:${r.codigo}`));
          pag.itens.forEach((r, i) => {
            const a = parseJsonSeguro(brutos[i], null);
            if (a && a.ativo) r.alertaGrupo = true;
          });
        }
        return send(200, {
          ok: true,
          contadores: pag.contadores,
          itens: pag.itens, totalFiltrado: pag.totalFiltrado,
          pagina: pag.pagina, porPagina, totalPaginas: pag.totalPaginas, temMais: pag.temMais,
          canImportCurriculos: diretoriaDesbloqueada(session, user),
        });
      }
      case 'buscarPorCep': {
        // BUSCA POR CEP COM RAIO (item 16). Passo 1: CEP da vaga (onde
        // o candidato vai TRABALHAR). Passo 2: raio de moradia (onde o
        // candidato MORA) — qualquer valor de 1 a 2.000 km. Cobre as
        // DUAS coleções; ninguém some: sem CEP ou CEP não localizado
        // volta na seção semLocalizacao, com o motivo.
        const cepVaga = normalizarCep(body.cep);
        if (!cepVaga) return send(400, { error: 'Digite o CEP da vaga com 8 números (ex.: 01311-200).' });
        const raioKm = Number(body.raioKm);
        if (!Number.isFinite(raioKm) || raioKm < 1 || raioKm > 2000) {
          return send(400, { error: 'Escolha o raio de moradia: qualquer valor de 1 a 2.000 km.' });
        }
        const centro = await coordenadasDoCep(cepVaga);
        if (!centro) return send(400, { error: 'Não consegui localizar esse CEP da vaga. Confira os números e tente de novo.' });
        // Coordenadas por CEP dentro DESTA busca (o cache do KV já
        // evita repetir a consulta externa entre buscas diferentes).
        // As resoluções novas acontecem em LEVAS DE 4, nunca a base
        // inteira de uma vez: a rajada paralela total fazia a fonte
        // gratuita recusar parte das consultas (limite de ritmo) e a
        // busca caía para o centro da cidade — distância 0 km para
        // todo mundo da mesma cidade (visto no ar em 21 dez 2026).
        const cacheBusca = new Map([[cepVaga, centro]]);
        const coordsDe = (cep8) => cacheBusca.get(cep8) || null;
        const resolverCepsDosItens = async (lista) => {
          const unicos = [...new Set(lista.map((i) => normalizarCep(i.cep)).filter(Boolean))];
          const faltam = unicos.filter((c) => !cacheBusca.has(c));
          for (let i = 0; i < faltam.length; i += 4) {
            const leva = faltam.slice(i, i + 4);
            await Promise.all(leva.map(async (c) => cacheBusca.set(c, await coordenadasDoCep(c))));
          }
        };
        const itens = [];
        // Pastas de quem busca (para os botões de pasta dos resultados
        // recepcionados já nascerem no estado certo — item 16, refino
        // das 22:54: mandar pra pasta direto do resultado, com a MESMA
        // ação toggleFolder do cartão do candidato).
        const stCep = await loadState();
        // --- recepcionados (panel:cv*) ---
        const metasRec = await curriculo.listarMetasCurriculos();
        for (const meta of metasRec) {
          if (await isTombstoned(meta.codigo)) continue;
          let dados = meta.dados || null;
          if (!dados) {
            // Meta antiga, sem os dados extraídos: lê o arquivo UMA
            // vez, extrai e grava de volta na meta — nas próximas
            // buscas o CEP já está na meta e o arquivo não é relido.
            const arq = await curriculo.lerArquivoCurriculo(meta.codigo);
            if (arq) {
              const completo = curriculo.triarCurriculoCompleto(arq.buffer, { nomeArquivo: meta.nomeArquivo || '' });
              dados = completo.dados || {};
              await curriculo.atualizarDadosCurriculo(meta.codigo, dados);
            } else dados = {};
          }
          const p = await getParticipant(meta.codigo);
          const r = curriculo.resumoPublico(meta);
          itens.push({
            origem: 'recepcionado', codigo: meta.codigo,
            nome: p ? (p.nome || '') : (dados.nome || ''), celular: p ? (p.celular || '') : '',
            // ETAPA 96: o local do REGISTRO manda (é o "formulário"
            // do participante); a leitura da meta completa o vazio.
            cep: (p && p.cep) || dados.cep || '', cidade: (p && p.cidade) || dados.cidade || '', uf: (p && p.uf) || dados.uf || '', bairro: (p && p.bairro) || dados.bairro || '',
            status: r.status, rotulo: r.rotulo, faltantes: r.faltantes, sensiveis: r.sensiveis,
            caminho: r.caminho, vagaTexto: r.vagaTexto, areaInteresse: r.areaInteresse,
            nomeArquivo: r.nomeArquivo, tipo: r.tipo, enviadoEm: r.enviadoEm,
            myFolders: FOLDERS.filter((f) => (stCep.folders[f] || []).includes(meta.codigo)),
            // SCORE DO CANDIDATO (Missão 2, Etapa C): esta busca
            // varre a base inteira — aqui a bolinha vem SÓ do cache
            // (quem nunca abriu o cartão aparece sem bolinha até a
            // primeira abertura ou o lote administrativo).
            scoreCandidato: p ? await obterScoreParticipante(meta.codigo, p, meta, { calcular: false }) : null,
          });
        }
        // --- importados (panel:cvimp*) ---
        const metasImp = (await arquivoBloqueadoPara(session, user)) ? [] : await curriculo.listarMetasImportados();
        for (const meta of metasImp) {
          const r = curriculo.resumoImportado(meta);
          itens.push({
            origem: 'importado', id: r.id, codigo: r.codigo,
            nome: r.dados.nome || '', celular: r.dados.celular || '',
            cep: r.dados.cep || '', cidade: r.dados.cidade || '', uf: r.dados.uf || '', bairro: r.dados.bairro || '',
            status: r.status, rotulo: r.rotulo, faltantes: r.faltantes, sensiveis: r.sensiveis,
            nomeArquivo: r.nomeArquivo, tipo: r.tipo, importadoEm: r.importadoEm, importadoPor: r.importadoPor,
            // SCORE DO CANDIDATO (Missão 2): o importado traz a
            // bolinha da meta (null até o 1º cálculo).
            scoreCandidato: r.scoreCandidato || null,
            // Pastas de quem busca para o IMPORTADO (item 18): os
            // botões de pasta do resultado funcionam também para ele,
            // pela ação toggleFolderImportado (a chave é o código IMP).
            myFoldersImp: FOLDERS.filter((f) => (stCep.folders[f] || []).includes(r.codigo)),
          });
        }
        // Agrupamento (item 16, com o cruzamento cidade×estado das
        // 22:51): (1) COM CEP dentro do raio — distância medida;
        // (2) NÃO medido, mas da MESMA CIDADE da vaga; (3) NÃO medido,
        // do MESMO ESTADO (UF) da vaga; o resto fica em semLocalizacao.
        // "Não medido" = sem CEP no currículo OU CEP que a fonte não
        // localizou (o cartão mostra a situação real do CEP — nada é
        // escondido). Quem tem CEP medido e ficou FORA do raio NÃO
        // entra nos grupos 2/3: a distância dele foi medida e reprovou.
        const dentro = [];
        const mesmaCidade = [];
        const mesmoEstado = [];
        const semLocalizacao = [];
        let foraDoRaio = 0;
        const cidadeVagaChave = textoChave(centro.cidade || '');
        const ufVaga = String(centro.uf || '').toUpperCase();
        await resolverCepsDosItens(itens);
        for (const item of itens) {
          const cep8 = normalizarCep(item.cep);
          let medido = false;
          if (cep8) {
            const c = coordsDe(cep8);
            if (c) {
              medido = true;
              const d = distanciaKm(centro, c);
              if (d <= raioKm) dentro.push({ ...item, lat: c.lat, lng: c.lng, distanciaKm: Math.round(d * 10) / 10 });
              else foraDoRaio++;
            }
          }
          if (medido) continue;
          const naoLocalizado = Boolean(cep8); // tinha CEP, a fonte não localizou
          if (cidadeVagaChave && textoChave(item.cidade || '') === cidadeVagaChave) {
            mesmaCidade.push({ ...item, viaFallback: 'cidade', cepNaoLocalizado: naoLocalizado });
          } else if (ufVaga && String(item.uf || '').toUpperCase() === ufVaga) {
            mesmoEstado.push({ ...item, viaFallback: 'estado', cepNaoLocalizado: naoLocalizado });
          } else {
            semLocalizacao.push({ ...item, motivo: naoLocalizado ? 'CEP não localizado' : 'sem CEP no currículo' });
          }
        }
        dentro.sort((a, b) => a.distanciaKm - b.distanciaKm);
        const porNome = (a, b) => String(a.nome || '').localeCompare(String(b.nome || ''));
        mesmaCidade.sort(porNome);
        mesmoEstado.sort(porNome);
        semLocalizacao.sort(porNome);
        return send(200, {
          ok: true, cepVaga: formatarCep(cepVaga), raioKm,
          centro: { lat: centro.lat, lng: centro.lng },
          vagaCidade: centro.cidade || '', vagaUf: centro.uf || '',
          vagaRua: centro.rua || '', vagaBairro: centro.bairro || '',
          dentro, mesmaCidade, mesmoEstado, semLocalizacao, foraDoRaio,
          totalCandidatos: dentro.length + mesmaCidade.length + mesmoEstado.length + semLocalizacao.length + foraDoRaio,
        });
      }
      case 'buscarCepCargo': {
        // ETAPA 68 — BUSCA COMBINADA: CEP DA VAGA + DISTÂNCIA + CARGO
        // OU PROFISSÃO, tudo junto numa busca só (ordem do Augusto em
        // 27 dez 2026, ~10:37 — Missão 1). Junta as réguas que já
        // existiam separadas: a busca por CEP com raio (item 16, ação
        // buscarPorCep) e a busca por cargo/profissão (Etapa 53-B,
        // ação buscarPorCargo) — NENHUMA das duas muda; esta ação é
        // nova e aditiva, e cobre as DUAS coleções (recepcionados e
        // importados) ao mesmo tempo.
        // RÉGUAS DESTA AÇÃO (decididas e documentadas aqui):
        // - o CARGO é o coração da busca: obrigatório, pelo menos 3
        //   letras (a mesma régua do buscarPorCargo), casado sem
        //   acento/caixa, parcial, todas as palavras — no participante
        //   pela ÁREA e pela VAGA (cargoCombina) e também pela área de
        //   interesse/vaga do envio e pelo TEXTO do currículo
        //   guardado; no IMPORTADO, pelo texto do currículo
        //   (textoBusca), como no buscarPorCargo;
        // - a SEPARAÇÃO POR EMPRESA (Central Digital, Fase 2) vale
        //   igual: participante de link exclusivo NÃO aparece para
        //   quem não é recrutador autorizado (podeVerParticipante);
        // - o CEP é OPCIONAL: sem CEP, a busca é só pelo cargo (todos
        //   os que casam, por nome, sem distância — centro null);
        // - a DISTÂNCIA é OPCIONAL: campo vazio = QUALQUER distância
        //   (semLimite) — quem tem CEP medido entra ordenado pela
        //   distância; preenchida, vale a régua de sempre (1 a
        //   2.000 km, sempre ATÉ o valor);
        // - ninguém some: com CEP da vaga, quem casa no cargo mas não
        //   tem distância medida cai nos grupos da CIDADE, do ESTADO
        //   ou semLocalizacao, com o motivo — o mesmo desenho do
        //   buscarPorCep, restrito a quem casa no cargo;
        // - a busca só RESOLVE: NÃO registra consulta de ninguém
        //   (critério da Etapa 62 — abrir a ficha é que registra).
        const termoCargo = textoChave(body.cargo || '');
        if (termoCargo.length < 3) {
          return send(400, { error: 'Digite o cargo ou a profissão (pelo menos 3 letras) para buscar.' });
        }
        const cepBruto = String(body.cep || '').trim();
        let cepVaga = null;
        let centro = null;
        if (cepBruto) {
          cepVaga = normalizarCep(cepBruto);
          if (!cepVaga) return send(400, { error: 'Digite o CEP da vaga com 8 números (ex.: 01311-200) — ou apague o CEP para buscar só pelo cargo.' });
          centro = await coordenadasDoCep(cepVaga);
          if (!centro) return send(400, { error: 'Não consegui localizar esse CEP da vaga. Confira os números e tente de novo.' });
        }
        let raioKm = null;
        const raioBruto = body.raioKm;
        if (raioBruto !== undefined && raioBruto !== null && String(raioBruto).trim() !== '') {
          raioKm = Number(raioBruto);
          if (!Number.isFinite(raioKm) || raioKm < 1 || raioKm > 2000) {
            return send(400, { error: 'Escolha a distância máxima: qualquer valor de 1 a 2.000 km — ou deixe o campo vazio para qualquer distância.' });
          }
        }
        const semLimite = raioKm === null;
        // Coordenadas por CEP dentro DESTA busca (o cache do KV já
        // evita repetir a consulta externa entre buscas diferentes);
        // resoluções novas em LEVAS DE 4, como no buscarPorCep.
        const cacheBusca = new Map();
        if (cepVaga && centro) cacheBusca.set(cepVaga, centro);
        const coordsDe = (cep8) => cacheBusca.get(cep8) || null;
        const resolverCepsDosItens = async (lista) => {
          const unicos = [...new Set(lista.map((i) => normalizarCep(i.cep)).filter(Boolean))];
          const faltam = unicos.filter((c) => !cacheBusca.has(c));
          for (let i = 0; i < faltam.length; i += 4) {
            const leva = faltam.slice(i, i + 4);
            await Promise.all(leva.map(async (c) => cacheBusca.set(c, await coordenadasDoCep(c))));
          }
        };
        const itens = [];
        const stComb = await loadState();
        // --- recepcionados (panel:cv*) que casam no cargo ---
        const metasRec = await curriculo.listarMetasCurriculos();
        for (const meta of metasRec) {
          if (await isTombstoned(meta.codigo)) continue;
          let dados = meta.dados || null;
          if (!dados) {
            // Meta antiga, sem os dados extraídos: lê o arquivo UMA
            // vez, extrai e grava de volta na meta (igual ao
            // buscarPorCep) — nas próximas buscas o CEP já está lá.
            const arq = await curriculo.lerArquivoCurriculo(meta.codigo);
            if (arq) {
              const completo = curriculo.triarCurriculoCompleto(arq.buffer, { nomeArquivo: meta.nomeArquivo || '' });
              dados = completo.dados || {};
              await curriculo.atualizarDadosCurriculo(meta.codigo, dados);
            } else dados = {};
          }
          const p = await getParticipant(meta.codigo);
          const r = curriculo.resumoPublico(meta);
          const textoExtra = [r.areaInteresse || '', r.vagaTexto || '', r.areaVaga || '', meta.textoBusca || ''].join(' ');
          const combina = (p && cargoCombina(p, termoCargo)) || cargoCombinaTexto(textoExtra, termoCargo);
          if (!combina) continue;
          // Separação por empresa: invisível para quem não pode ver.
          if (p && !(await podeVerParticipante(user, p))) continue;
          itens.push({
            origem: 'recepcionado', codigo: meta.codigo,
            nome: p ? (p.nome || '') : (dados.nome || ''), celular: p ? (p.celular || '') : '',
            // ETAPA 96: local do REGISTRO primeiro; meta completa.
            cep: (p && p.cep) || dados.cep || '', cidade: (p && p.cidade) || dados.cidade || '', uf: (p && p.uf) || dados.uf || '', bairro: (p && p.bairro) || dados.bairro || '',
            status: r.status, rotulo: r.rotulo, faltantes: r.faltantes, sensiveis: r.sensiveis,
            caminho: r.caminho, vagaTexto: r.vagaTexto, areaInteresse: r.areaInteresse,
            nomeArquivo: r.nomeArquivo, tipo: r.tipo, enviadoEm: r.enviadoEm,
            myFolders: FOLDERS.filter((f) => (stComb.folders[f] || []).includes(meta.codigo)),
            // SCORE DO CANDIDATO (Missão 2, Etapa C): busca que
            // varre a base — bolinha SÓ do cache, como no buscarPorCep.
            scoreCandidato: p ? await obterScoreParticipante(meta.codigo, p, meta, { calcular: false }) : null,
          });
        }
        // --- importados (panel:cvimp*) que casam no cargo ---
        const metasImp = (await arquivoBloqueadoPara(session, user)) ? [] : await curriculo.listarMetasImportados();
        for (const meta of metasImp) {
          if (!cargoCombinaTexto(meta.textoBusca, termoCargo)) continue;
          const r = curriculo.resumoImportado(meta);
          itens.push({
            origem: 'importado', id: r.id, codigo: r.codigo,
            nome: r.dados.nome || '', celular: r.dados.celular || '',
            cep: r.dados.cep || '', cidade: r.dados.cidade || '', uf: r.dados.uf || '', bairro: r.dados.bairro || '',
            status: r.status, rotulo: r.rotulo, faltantes: r.faltantes, sensiveis: r.sensiveis,
            nomeArquivo: r.nomeArquivo, tipo: r.tipo, importadoEm: r.importadoEm, importadoPor: r.importadoPor,
            scoreCandidato: r.scoreCandidato || null,
            myFoldersImp: FOLDERS.filter((f) => (stComb.folders[f] || []).includes(r.codigo)),
          });
        }
        // Agrupamento: com centro (CEP da vaga), a mesma régua do
        // buscarPorCep — dentro do raio (ou qualquer distância, no
        // semLimite) → mesma cidade → mesmo estado → sem localização.
        // Sem centro (busca só pelo cargo), todos os que casam vão
        // para `dentro`, por nome, sem distância medida.
        const dentro = [];
        const mesmaCidade = [];
        const mesmoEstado = [];
        const semLocalizacao = [];
        let foraDoRaio = 0;
        const porNome = (a, b) => String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR');
        if (!centro) {
          dentro.push(...itens);
          dentro.sort(porNome);
        } else {
          const cidadeVagaChave = textoChave(centro.cidade || '');
          const ufVaga = String(centro.uf || '').toUpperCase();
          await resolverCepsDosItens(itens);
          for (const item of itens) {
            const cep8 = normalizarCep(item.cep);
            let medido = false;
            if (cep8) {
              const c = coordsDe(cep8);
              if (c) {
                medido = true;
                const d = distanciaKm(centro, c);
                if (semLimite || d <= raioKm) dentro.push({ ...item, lat: c.lat, lng: c.lng, distanciaKm: Math.round(d * 10) / 10 });
                else foraDoRaio++;
              }
            }
            if (medido) continue;
            const naoLocalizado = Boolean(cep8); // tinha CEP, a fonte não localizou
            if (cidadeVagaChave && textoChave(item.cidade || '') === cidadeVagaChave) {
              mesmaCidade.push({ ...item, viaFallback: 'cidade', cepNaoLocalizado: naoLocalizado });
            } else if (ufVaga && String(item.uf || '').toUpperCase() === ufVaga) {
              mesmoEstado.push({ ...item, viaFallback: 'estado', cepNaoLocalizado: naoLocalizado });
            } else {
              semLocalizacao.push({ ...item, motivo: naoLocalizado ? 'CEP não localizado' : 'sem CEP no currículo' });
            }
          }
          dentro.sort((a, b) => a.distanciaKm - b.distanciaKm);
          mesmaCidade.sort(porNome);
          mesmoEstado.sort(porNome);
          semLocalizacao.sort(porNome);
        }
        const totalCargo = dentro.length + mesmaCidade.length + mesmoEstado.length + semLocalizacao.length + foraDoRaio;
        return send(200, {
          ok: true, combinada: true, cargo: String(body.cargo || '').trim(),
          cepVaga: cepVaga ? formatarCep(cepVaga) : '', raioKm, semLimite, semCep: !centro,
          centro: centro ? { lat: centro.lat, lng: centro.lng } : null,
          vagaCidade: centro ? (centro.cidade || '') : '', vagaUf: centro ? (centro.uf || '') : '',
          vagaRua: centro ? (centro.rua || '') : '', vagaBairro: centro ? (centro.bairro || '') : '',
          dentro, mesmaCidade, mesmoEstado, semLocalizacao, foraDoRaio,
          totalCargo, totalCandidatos: totalCargo,
        });
      }
      case 'pesquisaAvancada': {
        // ETAPA 88 — PESQUISA AVANÇADA COMBINADA (ordem do Augusto em
        // 30 dez 2026, ~10:07): TODOS os filtros juntos, com E (AND),
        // sobre participantes E importados, dentro do colchete
        // "🔬 Pesquisa avançada" da aba Consultar. As buscas simples
        // de sempre NÃO mudam — esta é uma camada a mais.
        // FILTROS (todos opcionais; pelo menos UM preenchido):
        // - cargo: a régua da buscarPorCargo/buscarCepCargo (área e
        //   vaga do participante + área de interesse/vaga do envio e
        //   texto do currículo; no importado, o texto do currículo);
        // - area (área de interesse): no participante, a área
        //   declarada + área da vaga/interesse do envio + áreas
        //   indicadas do score (só cache) + texto do currículo; no
        //   importado, as áreas indicadas do score (quando há) + o
        //   texto do currículo (é onde a área pretendida dele mora);
        // - cep+raioKm: a régua da "Perto da vaga" (buscarCepCargo)
        //   como FILTRO — medido dentro do raio entra; sem medida mas
        //   da mesma cidade/UF da vaga entra com o selo de sempre;
        //   medido fora do raio e sem localização que cruze ficam DE
        //   FORA, mas CONTADOS na resposta (foraDoRaio/
        //   foraLocalizacao) — ninguém some em silêncio. Raio vazio =
        //   qualquer distância (semLimite), ordenado pela distância;
        // - de/ate (período): participantes pela data do ENVIO do
        //   currículo (sem currículo, a data do registro); importados
        //   pela data da IMPORTAÇÃO. Dia civil de São Paulo, de/até
        //   inclusivos. Registro SEM data fica de fora e é contado
        //   (semData); fora do período é contado (foraPeriodo);
        // - nome, celular (exato), codigo (do participante ou da
        //   série IMP), uf, cidade: as réguas das buscas simples;
        // - status: o status da triagem (verde/amarelo/orientar/
        //   foto, com 'foto' cobrindo foto+não-lido, como na Etapa
        //   86) das DUAS coleções;
        // - validacao: 'validados' (celularValidado === true) ou
        //   'nao-validados' (!== true) — só existe participante com
        //   validação: com este filtro ligado, importado NÃO entra.
        // ORDEM: sem CEP, mais recentes primeiro (envio/importação),
        // participantes e importados misturados pela data; com CEP,
        // distância crescente → mesma cidade → mesmo estado (e, no
        // grupo, data desc). PAGINAÇÃO NO SERVIDOR (padrão da Etapa
        // 86): sem CEP, a caminhada dos importados (série IMP desc,
        // lotes MGET) PARA assim que a página enche (+1 pro temMais)
        // — o total exato só existe se a caminhada esgotar, senão
        // totalFiltrado=null + temMais; com CEP, ordenar por distância
        // pede a varredura completa (lotes MGET, como a buscarPorCep
        // já faz todo dia) e o total é exato. Teto de segurança de
        // examinados por chamada (limiteAtingido na resposta).
        // A SEPARAÇÃO POR EMPRESA vale igual (podeVerParticipante) e
        // buscar NÃO registra consulta de ninguém.
        const F = body || {};
        const termoCargo = textoChave(F.cargo || '');
        const termoArea = textoChave(F.area || '');
        const termoNome = textoChave(F.nome || '');
        const termoCidade = textoChave(F.cidade || '');
        if (F.cargo && termoCargo.length < 3) return send(400, { error: 'Digite o cargo ou a profissão com pelo menos 3 letras — ou apague o campo.' });
        if (F.area && termoArea.length < 3) return send(400, { error: 'Digite a área de interesse com pelo menos 3 letras — ou apague o campo.' });
        if (F.nome && termoNome.length < 3) return send(400, { error: 'Digite o nome com pelo menos 3 letras — ou apague o campo.' });
        if (F.cidade && termoCidade.length < 3) return send(400, { error: 'Digite a cidade com pelo menos 3 letras — ou apague o campo.' });
        const celFiltro = F.celular ? soDigitos(F.celular) : '';
        if (F.celular && celFiltro.length !== 10 && celFiltro.length !== 11) {
          return send(400, { error: 'Digite o celular com DDD (10 ou 11 números) — ou apague o campo.' });
        }
        const codBruto = String(F.codigo || '').trim();
        const codImpFiltro = codBruto ? codigoImpDeEntrada(codBruto) : null;
        const codNumFiltro = /^\d+$/.test(codBruto) ? codBruto : null;
        if (codBruto && !codImpFiltro && !codNumFiltro) {
          return send(400, { error: 'Digite o código do participante (só números) ou o código do Arquivo de Currículos (ex.: IMP-0049).' });
        }
        const ufFiltro = String(F.uf || '').trim().toUpperCase();
        if (ufFiltro && !/^[A-Z]{2}$/.test(ufFiltro)) return send(400, { error: 'Escolha o estado (UF) da lista — ou deixe em "Todos".' });
        const statusFiltro = ['verde', 'amarelo', 'orientar', 'foto'].includes(String(F.status || '')) ? String(F.status) : '';
        const validFiltro = ['validados', 'nao-validados'].includes(String(F.validacao || '')) ? String(F.validacao) : '';
        const dataOk = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T12:00:00Z`));
        const deFiltro = String(F.de || '').trim();
        const ateFiltro = String(F.ate || '').trim();
        if (deFiltro && !dataOk(deFiltro)) return send(400, { error: 'Data inicial do período inválida.' });
        if (ateFiltro && !dataOk(ateFiltro)) return send(400, { error: 'Data final do período inválida.' });
        if (deFiltro && ateFiltro && deFiltro > ateFiltro) return send(400, { error: 'A data inicial do período é maior que a final — confira as duas.' });
        const cepBruto = String(F.cep || '').trim();
        let cepVaga = null;
        let centro = null;
        if (cepBruto) {
          cepVaga = normalizarCep(cepBruto);
          if (!cepVaga) return send(400, { error: 'Digite o CEP da vaga com 8 números (ex.: 01311-200) — ou apague o CEP para buscar sem distância.' });
          centro = await coordenadasDoCep(cepVaga);
          if (!centro) return send(400, { error: 'Não consegui localizar esse CEP da vaga. Confira os números e tente de novo.' });
        }
        let raioKm = null;
        if (F.raioKm !== undefined && F.raioKm !== null && String(F.raioKm).trim() !== '') {
          raioKm = Number(F.raioKm);
          if (!Number.isFinite(raioKm) || raioKm < 1 || raioKm > 2000) {
            return send(400, { error: 'A distância máxima é qualquer valor de 1 a 2.000 km — ou deixe o campo vazio para qualquer distância.' });
          }
        }
        if (!cepVaga) raioKm = null;
        const semLimite = cepVaga !== null && raioKm === null;
        const algumFiltro = Boolean(termoCargo || termoArea || termoNome || celFiltro || codBruto || ufFiltro
          || termoCidade || statusFiltro || validFiltro || deFiltro || ateFiltro || cepVaga);
        if (!algumFiltro) return send(400, { error: 'Preencha pelo menos um filtro da Pesquisa avançada para buscar.' });
        // TRAVA DO ARQUIVO DE CURRÍCULOS (Augusto, 30 dez 2026,
        // 10:27): a base do Arquivo (os antigos importados) só entra
        // nesta busca na sessão DO AUGUSTO com o desbloqueio da
        // segunda senha ativo. Para qualquer outra sessão — mesmo
        // diretoria desbloqueada de outra pessoa — o Arquivo NÃO é
        // consultado (a caminhada nem roda) e a resposta marca
        // arquivoBloqueado, pra tela avisar "em manutenção" e cobrir
        // só os recepcionados/participantes.
        const podeArquivo = !(await arquivoBloqueadoPara(session, user));
        let porPagina = Math.floor(Number(F.porPagina) || 10);
        if (!Number.isFinite(porPagina) || porPagina < 1) porPagina = 10;
        if (porPagina > 50) porPagina = 50;
        let pagina = Math.floor(Number(F.pagina) || 1);
        if (!Number.isFinite(pagina) || pagina < 1) pagina = 1;
        const inicio = (pagina - 1) * porPagina;
        const fim = inicio + porPagina;
        // Dia civil de São Paulo de um ISO (o período é por dia civil
        // de quem usa a ferramenta) e da data_hora BR do registro.
        const diaSPDeIso = (iso) => {
          const t = Date.parse(iso || '');
          if (!Number.isFinite(t)) return '';
          try {
            return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
          } catch { return ''; }
        };
        const partesDataHoraBR = (s) => {
          const m = /^(\d{2})\/(\d{2})\/(\d{4})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(String(s || '').trim());
          if (!m) return null;
          return { dia: `${m[3]}-${m[2]}-${m[1]}`, ts: Date.parse(`${m[3]}-${m[2]}-${m[1]}T${m[4] || '00'}:${m[5] || '00'}:${m[6] || '00'}-03:00`) };
        };
        const cont = { examinadosImp: 0, foraDoRaio: 0, foraLocalizacao: 0, semData: 0, foraPeriodo: 0, limiteAtingido: false };
        const passaStatus = (st) => {
          if (!statusFiltro) return true;
          if (statusFiltro === 'foto') return st === 'foto' || st === 'nao-lido';
          return st === statusFiltro;
        };
        const passaPeriodo = (dia) => {
          if (!deFiltro && !ateFiltro) return true;
          if (!dia) { cont.semData++; return false; }
          if ((deFiltro && dia < deFiltro) || (ateFiltro && dia > ateFiltro)) { cont.foraPeriodo++; return false; }
          return true;
        };
        const stAv = await loadState();
        const pastasDe = (codigo) => FOLDERS.filter((f) => (stAv.folders[f] || []).includes(codigo));
        // ---------- participantes ----------
        const metasRecPorCodigo = new Map();
        for (const m of await curriculo.listarMetasCurriculos()) metasRecPorCodigo.set(String(m.codigo), m);
        const matchesP = [];
        const codigosP = await kvCmd(['SMEMBERS', 'panel:participants:index']);
        for (const codigo of codigosP || []) {
          if (await isTombstoned(codigo)) continue;
          const p = await getParticipant(codigo);
          if (!p) continue;
          if (!(await podeVerParticipante(user, p))) continue;
          if (validFiltro === 'validados' && p.celularValidado !== true) continue;
          if (validFiltro === 'nao-validados' && p.celularValidado === true) continue;
          if (codBruto && !(codNumFiltro && formasDoCodigo(codNumFiltro).includes(String(p.codigo)))) continue;
          if (celFiltro && soDigitos(p.celular) !== celFiltro) continue;
          if (termoNome && !nomeCombina(p.nome, termoNome)) continue;
          let meta = metasRecPorCodigo.get(String(p.codigo)) || null;
          let dados = meta ? (meta.dados || null) : null;
          if (meta && !dados) {
            const arq = await curriculo.lerArquivoCurriculo(meta.codigo);
            if (arq) {
              const completo = curriculo.triarCurriculoCompleto(arq.buffer, { nomeArquivo: meta.nomeArquivo || '' });
              dados = completo.dados || {};
              await curriculo.atualizarDadosCurriculo(meta.codigo, dados);
              meta = { ...meta, dados };
            } else dados = {};
          }
          const r = meta ? curriculo.resumoPublico(meta) : null;
          if (statusFiltro && !passaStatus(r ? r.status : '')) continue;
          // ETAPA 96: os filtros de local leem o REGISTRO primeiro
          // (o "formulário" do participante); a leitura da meta do
          // currículo completa o que o registro ainda não tem.
          const ufEf = String(p.uf || (dados && dados.uf) || '').toUpperCase();
          const cidadeEf = p.cidade || (dados && dados.cidade) || '';
          if (ufFiltro && ufEf !== ufFiltro) continue;
          if (termoCidade && !textoCombina(textoChave(cidadeEf), termoCidade)) continue;
          if (termoCargo) {
            const textoExtra = [r ? r.areaInteresse || '' : '', r ? r.vagaTexto || '' : '', r ? r.areaVaga || '' : '', meta ? meta.textoBusca || '' : ''].join(' ');
            if (!cargoCombina(p, termoCargo) && !cargoCombinaTexto(textoExtra, termoCargo)) continue;
          }
          const scoreP = await obterScoreParticipante(p.codigo, p, meta, { calcular: false });
          if (termoArea) {
            const alvoArea = [p.area || '', r ? r.areaVaga || '' : '', r ? r.areaInteresse || '' : '',
              scoreP ? (scoreP.areasIndicadas || []).join(' ') : '', scoreP ? scoreP.areaRef || '' : '',
              meta ? meta.textoBusca || '' : ''].join(' ');
            if (!cargoCombinaTexto(alvoArea, termoArea)) continue;
          }
          const isoEnvio = meta ? (meta.enviadoEm || meta.guardadoEm || '') : '';
          const dh = partesDataHoraBR(p.data_hora);
          const dia = isoEnvio ? diaSPDeIso(isoEnvio) : (dh ? dh.dia : '');
          if (!passaPeriodo(dia)) continue;
          matchesP.push({
            origem: 'recepcionado', codigo: p.codigo,
            nome: p.nome || '', celular: p.celular || '',
            // ETAPA 96: local efetivo = registro primeiro, meta depois.
            cep: p.cep || (dados && dados.cep) || '', cidade: cidadeEf, uf: ufEf, bairro: p.bairro || (dados && dados.bairro) || '',
            status: r ? r.status : '', rotulo: r ? r.rotulo : '', faltantes: r ? r.faltantes : [], sensiveis: r ? r.sensiveis : [],
            caminho: r ? r.caminho : '', vagaTexto: r ? r.vagaTexto : '', areaInteresse: r ? r.areaInteresse : '',
            area: p.area || '', vaga: p.vaga || '',
            nomeArquivo: r ? r.nomeArquivo : '', tipo: r ? r.tipo : '', enviadoEm: r ? r.enviadoEm : '',
            dataRef: dia, tsOrd: isoEnvio ? (Date.parse(isoEnvio) || 0) : (dh ? dh.ts || 0 : 0),
            myFolders: pastasDe(p.codigo),
            // SEM scoreCandidato de propósito (decisão do Augusto em
            // 30 dez 2026, 10:19: o score sai do painel — a Pesquisa
            // avançada não filtra, não ordena e NÃO exibe nota).
          });
        }
        matchesP.sort((a, b) => (b.tsOrd - a.tsOrd) || String(b.codigo).localeCompare(String(a.codigo)));
        // ---------- importados ----------
        const avaliarImportado = (meta) => {
          const r = curriculo.resumoImportado(meta);
          if (!r) return null;
          if (validFiltro) return null; // validação é só de participante
          if (codBruto) {
            const seqMeta = seqDoCodigoImpPainel(r.codigo);
            const bateImp = codImpFiltro && r.codigo === codImpFiltro;
            const bateNum = codNumFiltro && seqMeta !== null && seqMeta === Number(codNumFiltro);
            if (!bateImp && !bateNum) return null;
          }
          if (celFiltro && soDigitos(r.dados.celular) !== celFiltro) return null;
          if (termoNome && !nomeCombina(r.dados.nome, termoNome)) return null;
          if (statusFiltro && !passaStatus(r.status)) return null;
          if (ufFiltro && String(r.dados.uf || '').toUpperCase() !== ufFiltro) return null;
          if (termoCidade && !textoCombina(textoChave(r.dados.cidade || ''), termoCidade)) return null;
          if (termoCargo && !cargoCombinaTexto(meta.textoBusca, termoCargo)) return null;
          if (termoArea) {
            const sc = r.scoreCandidato;
            const alvoArea = [sc ? (sc.areasIndicadas || []).join(' ') : '', sc ? sc.areaRef || '' : '', meta.textoBusca || ''].join(' ');
            if (!cargoCombinaTexto(alvoArea, termoArea)) return null;
          }
          const dia = diaSPDeIso(r.importadoEm);
          if (!passaPeriodo(dia)) return null;
          return {
            origem: 'importado', id: r.id, codigo: r.codigo,
            nome: r.dados.nome || '', celular: r.dados.celular || '',
            cep: r.dados.cep || '', cidade: r.dados.cidade || '', uf: r.dados.uf || '', bairro: r.dados.bairro || '',
            status: r.status, rotulo: r.rotulo, faltantes: r.faltantes, sensiveis: r.sensiveis,
            nomeArquivo: r.nomeArquivo, tipo: r.tipo, importadoEm: r.importadoEm, importadoPor: r.importadoPor,
            dataRef: dia, tsOrd: Date.parse(r.importadoEm || '') || 0,
            areasIndicadas: r.scoreCandidato ? (r.scoreCandidato.areasIndicadas || []) : [],
            myFoldersImp: pastasDe(r.codigo),
          };
        };
        function seqDoCodigoImpPainel(codigo) {
          const m = /^IMP-(\d+)$/.exec(String(codigo || '').trim().toUpperCase());
          return m ? Number(m[1]) : null;
        }
        const LIMITE_EXAMINADOS = 150000;
        let itensPagina = [];
        let totalFiltrado = null;
        let temMais = false;
        if (!centro) {
          // SEM CEP: ordem por data desc, com parada cedo — a fila
          // mescla participantes (já ordenados) com a caminhada dos
          // importados (série desc) e para com página+1 na mão.
          const fila = [];
          let pIdx = 0;
          const varredura = podeArquivo ? await curriculo.varrerImportadosRecentes({
            maxExaminados: LIMITE_EXAMINADOS,
            visita: (meta) => {
              const item = avaliarImportado(meta);
              if (!item) return undefined;
              while (pIdx < matchesP.length && matchesP[pIdx].tsOrd >= item.tsOrd) { fila.push(matchesP[pIdx]); pIdx++; }
              fila.push(item);
              if (fila.length > fim) return 'parar';
              return undefined;
            },
          }) : { examinados: 0, esgotou: true, limiteAtingido: false };
          cont.examinadosImp = varredura.examinados;
          cont.limiteAtingido = varredura.limiteAtingido;
          if (varredura.esgotou) {
            while (pIdx < matchesP.length) { fila.push(matchesP[pIdx]); pIdx++; }
            totalFiltrado = fila.length;
          }
          temMais = fila.length > fim;
          itensPagina = fila.slice(inicio, fim);
        } else {
          // COM CEP: ordenar por distância pede todos os que casam.
          const todos = [...matchesP];
          const varredura = podeArquivo ? await curriculo.varrerImportadosRecentes({
            maxExaminados: LIMITE_EXAMINADOS,
            visita: (meta) => {
              const item = avaliarImportado(meta);
              if (item) todos.push(item);
              return undefined;
            },
          }) : { examinados: 0, esgotou: true, limiteAtingido: false };
          cont.examinadosImp = varredura.examinados;
          cont.limiteAtingido = varredura.limiteAtingido;
          // Legado fora da série IMP (hoje zero): entra pela lista
          // completa, como na Fase 2 da Etapa 86.
          if (podeArquivo && varredura.esgotou) {
            const contagem = await curriculo.contagemImportadosCache();
            if (contagem.semCodigo > 0) {
              for (const meta of await curriculo.listarMetasImportados()) {
                if (seqDoCodigoImpPainel(meta.codigo) !== null) continue;
                const item = avaliarImportado(meta);
                if (item) todos.push(item);
              }
            }
          }
          // Distância: resolve os CEPs só de quem casou nos demais
          // filtros, em levas de 4 (a mesma régua das outras buscas).
          const cacheBusca = new Map([[cepVaga, centro]]);
          const unicos = [...new Set(todos.map((i) => normalizarCep(i.cep)).filter(Boolean))];
          const faltam = unicos.filter((c) => !cacheBusca.has(c));
          for (let i = 0; i < faltam.length; i += 4) {
            const leva = faltam.slice(i, i + 4);
            await Promise.all(leva.map(async (c) => cacheBusca.set(c, await coordenadasDoCep(c))));
          }
          const cidadeVagaChave = textoChave(centro.cidade || '');
          const ufVaga = String(centro.uf || '').toUpperCase();
          const grupos = [[], [], []];
          for (const item of todos) {
            const cep8 = normalizarCep(item.cep);
            let medido = false;
            if (cep8) {
              const c = cacheBusca.get(cep8) || null;
              if (c) {
                medido = true;
                const d = distanciaKm(centro, c);
                if (semLimite || d <= raioKm) grupos[0].push({ ...item, lat: c.lat, lng: c.lng, distanciaKm: Math.round(d * 10) / 10 });
                else cont.foraDoRaio++;
              }
            }
            if (medido) continue;
            const naoLocalizado = Boolean(cep8);
            if (cidadeVagaChave && textoChave(item.cidade || '') === cidadeVagaChave) {
              grupos[1].push({ ...item, viaFallback: 'cidade', cepNaoLocalizado: naoLocalizado });
            } else if (ufVaga && String(item.uf || '').toUpperCase() === ufVaga) {
              grupos[2].push({ ...item, viaFallback: 'estado', cepNaoLocalizado: naoLocalizado });
            } else cont.foraLocalizacao++;
          }
          grupos[0].sort((a, b) => (a.distanciaKm - b.distanciaKm) || (b.tsOrd - a.tsOrd));
          grupos[1].sort((a, b) => b.tsOrd - a.tsOrd);
          grupos[2].sort((a, b) => b.tsOrd - a.tsOrd);
          const ordenados = [...grupos[0], ...grupos[1], ...grupos[2]];
          if (!cont.limiteAtingido) totalFiltrado = ordenados.length;
          temMais = ordenados.length > fim;
          itensPagina = ordenados.slice(inicio, fim);
        }
        const totalPaginas = totalFiltrado !== null ? Math.max(1, Math.ceil(totalFiltrado / porPagina)) : null;
        return send(200, {
          ok: true, avancada: true,
          filtros: {
            cargo: String(F.cargo || '').trim(), area: String(F.area || '').trim(),
            nome: String(F.nome || '').trim(), celular: celFiltro, codigo: codBruto,
            uf: ufFiltro, cidade: String(F.cidade || '').trim(), status: statusFiltro,
            validacao: validFiltro, de: deFiltro, ate: ateFiltro,
          },
          cepVaga: cepVaga ? formatarCep(cepVaga) : '', raioKm, semLimite, semCep: !centro,
          vagaCidade: centro ? (centro.cidade || '') : '', vagaUf: centro ? (centro.uf || '') : '',
          itens: itensPagina, totalFiltrado, temMais, pagina, totalPaginas,
          contadores: cont,
          arquivoBloqueado: !podeArquivo,
        });
      }
      case 'buscarParaLote': {
        // ETAPA 71 — SELEÇÃO DO CONVITE EM LOTE (ordem do Augusto em
        // 27 dez 2026, ~11:56): os 3 critérios JUNTOS — (a) cargo/
        // profissão (a mesma régua da buscarCepCargo), (b) distância
        // (CEP da vaga + raio, a mesma medição da Etapa 68) e (c)
        // FAIXA ETÁRIA (idade mínima/máxima, da data/ano de nascimento
        // ou da idade declarada no currículo — idadeDoTextoBusca).
        // Régras desta ação (documentadas aqui):
        // - cargo obrigatório (≥3 letras); CEP e raio opcionais como
        //   na combinada (sem CEP = sem filtro de distância; raio
        //   vazio com CEP = qualquer distância MEDIDA);
        // - COM CEP da vaga, só entra quem tem a distância MEDIDA
        //   dentro do raio: quem não tem CEP medível NÃO entra (não
        //   dá para afirmar que mora no raio) e é contado em
        //   semDistanciaMedida; medido fora do raio conta em
        //   foraDoRaio;
        // - faixa etária é opcional; COM faixa, quem NÃO tem idade
        //   registrada no currículo NÃO entra e é contado em
        //   semIdade (o aviso honesto da tela); quem tem e está fora
        //   da faixa conta em foraDaFaixaEtaria. Idade nunca é chutada;
        // - a SEPARAÇÃO POR EMPRESA vale igual (podeVerParticipante);
        // - a busca só RESOLVE: NÃO registra consulta de ninguém
        //   (abrir a ficha é que registra — critério da Etapa 62);
        // - a lista volta com no máximo 500 nomes (o lote em si é de
        //   até 200 — LOTE_MAX_CANDIDATOS, na hora de salvar).
        const termoCargoL = textoChave(body.cargo || '');
        if (termoCargoL.length < 3) {
          return send(400, { error: 'Digite o cargo ou a profissão (pelo menos 3 letras) para montar o lote.' });
        }
        let idadeMin = null;
        let idadeMax = null;
        for (const [campo, rotulo] of [['idadeMin', 'idade mínima'], ['idadeMax', 'idade máxima']]) {
          const bruto = body[campo];
          if (bruto !== undefined && bruto !== null && String(bruto).trim() !== '') {
            const n = Number(bruto);
            if (!Number.isInteger(n) || n < 14 || n > 99) {
              return send(400, { error: `A ${rotulo} precisa ser um número inteiro de 14 a 99 anos — ou deixe o campo vazio.` });
            }
            if (campo === 'idadeMin') idadeMin = n; else idadeMax = n;
          }
        }
        if (idadeMin !== null && idadeMax !== null && idadeMin > idadeMax) {
          return send(400, { error: 'A idade mínima está maior que a máxima. Confira os dois campos da faixa etária.' });
        }
        const comFaixa = idadeMin !== null || idadeMax !== null;
        const cepBrutoL = String(body.cep || '').trim();
        let cepVagaL = null;
        let centroL = null;
        if (cepBrutoL) {
          cepVagaL = normalizarCep(cepBrutoL);
          if (!cepVagaL) return send(400, { error: 'Digite o CEP da vaga com 8 números (ex.: 01311-200) — ou apague o CEP para selecionar sem distância.' });
          centroL = await coordenadasDoCep(cepVagaL);
          if (!centroL) return send(400, { error: 'Não consegui localizar esse CEP da vaga. Confira os números e tente de novo.' });
        }
        let raioKmL = null;
        const raioBrutoL = body.raioKm;
        if (raioBrutoL !== undefined && raioBrutoL !== null && String(raioBrutoL).trim() !== '') {
          raioKmL = Number(raioBrutoL);
          if (!Number.isFinite(raioKmL) || raioKmL < 1 || raioKmL > 2000) {
            return send(400, { error: 'Escolha a distância máxima: qualquer valor de 1 a 2.000 km — ou deixe o campo vazio para qualquer distância.' });
          }
        }
        const semLimiteL = raioKmL === null;
        const cacheBuscaL = new Map();
        if (cepVagaL && centroL) cacheBuscaL.set(cepVagaL, centroL);
        const coordsDeL = (cep8) => cacheBuscaL.get(cep8) || null;
        const resolverCepsL = async (lista) => {
          const unicos = [...new Set(lista.map((i) => normalizarCep(i.cep)).filter(Boolean))];
          const faltam = unicos.filter((c) => !cacheBuscaL.has(c));
          for (let i = 0; i < faltam.length; i += 4) {
            const leva = faltam.slice(i, i + 4);
            await Promise.all(leva.map(async (c) => cacheBuscaL.set(c, await coordenadasDoCep(c))));
          }
        };
        const brutos = [];
        const stLote = await loadState();
        // --- recepcionados que casam no cargo ---
        const metasRecL = await curriculo.listarMetasCurriculos();
        for (const meta of metasRecL) {
          if (await isTombstoned(meta.codigo)) continue;
          let dados = meta.dados || null;
          let textoBuscaMeta = meta.textoBusca || '';
          if (!dados) {
            const arq = await curriculo.lerArquivoCurriculo(meta.codigo);
            if (arq) {
              const completo = curriculo.triarCurriculoCompleto(arq.buffer, { nomeArquivo: meta.nomeArquivo || '' });
              dados = completo.dados || {};
              textoBuscaMeta = completo.textoBusca || '';
              await curriculo.atualizarDadosCurriculo(meta.codigo, dados);
            } else dados = {};
          }
          const p = await getParticipant(meta.codigo);
          const r = curriculo.resumoPublico(meta);
          const textoExtra = [r.areaInteresse || '', r.vagaTexto || '', r.areaVaga || '', meta.textoBusca || ''].join(' ');
          const combina = (p && cargoCombina(p, termoCargoL)) || cargoCombinaTexto(textoExtra, termoCargoL);
          if (!combina) continue;
          if (p && !(await podeVerParticipante(user, p))) continue;
          brutos.push({
            origem: 'recepcionado', codigo: meta.codigo,
            nome: p ? (p.nome || '') : (dados.nome || ''), celular: p ? (p.celular || '') : (dados.celular || ''),
            // ETAPA 96: local do REGISTRO primeiro; meta completa.
            cep: (p && p.cep) || dados.cep || '', cidade: (p && p.cidade) || dados.cidade || '', uf: (p && p.uf) || dados.uf || '', bairro: (p && p.bairro) || dados.bairro || '',
            cargoRef: r.areaInteresse || r.vagaTexto || (p ? (p.area || '') : ''),
            scoreCandidato: p ? await obterScoreParticipante(meta.codigo, p, meta, { calcular: false }) : null,
            idadeInfo: idadeDoTextoBusca(textoBuscaMeta),
          });
        }
        // --- importados que casam no cargo ---
        const metasImpL = (await arquivoBloqueadoPara(session, user)) ? [] : await curriculo.listarMetasImportados();
        for (const meta of metasImpL) {
          if (!cargoCombinaTexto(meta.textoBusca, termoCargoL)) continue;
          const r = curriculo.resumoImportado(meta);
          brutos.push({
            origem: 'importado', codigo: r.codigo,
            nome: r.dados.nome || '', celular: r.dados.celular || '',
            cep: r.dados.cep || '', cidade: r.dados.cidade || '', uf: r.dados.uf || '', bairro: r.dados.bairro || '',
            cargoRef: '',
            scoreCandidato: r.scoreCandidato || null,
            idadeInfo: idadeDoTextoBusca(meta.textoBusca),
          });
        }
        const totalCargo = brutos.length;
        // --- distância (só com CEP da vaga) ---
        let pool = brutos;
        let foraDoRaio = 0;
        let semDistanciaMedida = 0;
        if (centroL) {
          await resolverCepsL(brutos);
          pool = [];
          for (const item of brutos) {
            const cep8 = normalizarCep(item.cep);
            const c = cep8 ? coordsDeL(cep8) : null;
            if (!c) { semDistanciaMedida++; continue; }
            const d = distanciaKm(centroL, c);
            if (semLimiteL || d <= raioKmL) pool.push({ ...item, distanciaKm: Math.round(d * 10) / 10 });
            else foraDoRaio++;
          }
        }
        // --- faixa etária (só quando pedida) ---
        let semIdade = 0;
        let foraDaFaixaEtaria = 0;
        if (comFaixa) {
          const filtrados = [];
          for (const item of pool) {
            if (!item.idadeInfo) { semIdade++; continue; }
            const idd = item.idadeInfo.idade;
            if ((idadeMin !== null && idd < idadeMin) || (idadeMax !== null && idd > idadeMax)) { foraDaFaixaEtaria++; continue; }
            filtrados.push(item);
          }
          pool = filtrados;
        }
        const porNomeL = (a, b) => String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR');
        if (centroL) pool.sort((a, b) => (a.distanciaKm ?? 1e9) - (b.distanciaKm ?? 1e9) || porNomeL(a, b));
        else pool.sort(porNomeL);
        const cortados = Math.max(0, pool.length - 500);
        const itens = pool.slice(0, 500).map((i) => ({
          origem: i.origem, codigo: i.codigo, nome: i.nome, celular: i.celular,
          cidade: i.cidade, uf: i.uf, cargoRef: i.cargoRef || '',
          distanciaKm: i.distanciaKm ?? null,
          idade: i.idadeInfo ? i.idadeInfo.idade : null,
          idadeBase: i.idadeInfo ? i.idadeInfo.base : null,
          scoreCandidato: i.scoreCandidato || null,
        }));
        return send(200, {
          ok: true, paraLote: true,
          criterios: {
            cargo: String(body.cargo || '').trim(),
            cepVaga: cepVagaL ? formatarCep(cepVagaL) : '', raioKm: raioKmL, semLimite: semLimiteL, semCep: !centroL,
            idadeMin, idadeMax,
          },
          itens,
          contagens: { totalCargo, selecionaveis: pool.length, foraDoRaio, semDistanciaMedida, semIdade, foraDaFaixaEtaria, cortados },
          custoUnitario: LOTE_CUSTO_UNITARIO, loteMax: LOTE_MAX_CANDIDATOS,
        });
      }
      case 'salvarRascunhoLote': {
        // ETAPA 71 — SALVAR O LOTE COMO RASCUNHO: qualquer usuário do
        // painel monta e salva (fica registrado quem montou, quando,
        // os critérios, quantos e a mensagem). Salvar NÃO dispara
        // nada — o disparo é outra ação, travada (dispararLote).
        // Cada candidato é RECONFERIDO na hora de salvar: precisa
        // existir e ser visível para quem salva (a separação por
        // empresa vale também aqui); o que não passar é ignorado e
        // contado, nunca entra escondido.
        const criteriosIn = (body.criterios && typeof body.criterios === 'object') ? body.criterios : {};
        const mensagemL = String(body.mensagem || '').trim();
        if (!mensagemL) return send(400, { error: 'Escreva a mensagem do convite antes de salvar o lote.' });
        if (mensagemL.length > 1000) return send(400, { error: 'A mensagem ficou longa demais (máximo de 1.000 letras). Encurte um pouco.' });
        const pedidosL = Array.isArray(body.candidatos) ? body.candidatos : [];
        if (!pedidosL.length) return send(400, { error: 'Selecione pelo menos 1 candidato para salvar o lote.' });
        if (pedidosL.length > LOTE_MAX_CANDIDATOS) return send(400, { error: `O lote é de no máximo ${LOTE_MAX_CANDIDATOS} candidatos por vez. Diminua a seleção.` });
        const metasImpSalvar = (await arquivoBloqueadoPara(session, user)) ? [] : await curriculo.listarMetasImportados();
        const impPorCodigo = new Map();
        for (const m of metasImpSalvar) {
          const rr = curriculo.resumoImportado(m);
          impPorCodigo.set(rr.codigo, rr);
        }
        const vistosL = new Set();
        const candidatosL = [];
        let ignoradosL = 0;
        for (const ped of pedidosL) {
          const origem = ped && ped.origem === 'importado' ? 'importado' : 'recepcionado';
          const codigo = String((ped && ped.codigo) || '');
          const chaveL = `${origem}:${codigo}`;
          if (!codigo || vistosL.has(chaveL)) { ignoradosL++; continue; }
          vistosL.add(chaveL);
          if (origem === 'importado') {
            const rr = impPorCodigo.get(codigo);
            if (!rr) { ignoradosL++; continue; }
            candidatosL.push({ origem, codigo, nome: rr.dados.nome || '', celular: rr.dados.celular || '' });
          } else {
            if (await isTombstoned(codigo)) { ignoradosL++; continue; }
            const p = await getParticipant(codigo);
            if (!p || !(await podeVerParticipante(user, p))) { ignoradosL++; continue; }
            candidatosL.push({ origem, codigo, nome: p.nome || '', celular: p.celular || '' });
          }
        }
        if (!candidatosL.length) return send(400, { error: 'Nenhum dos candidatos selecionados pôde entrar no lote (não encontrados ou fora da sua visão). Refaça a seleção.' });
        const lote = {
          id: loteNovoId(), status: 'rascunho',
          criadoPor: { userId: user.id, label: user.label || user.id },
          criadoEm: now(),
          criterios: {
            cargo: String(criteriosIn.cargo || '').slice(0, 120),
            cepVaga: String(criteriosIn.cepVaga || '').slice(0, 20),
            raioKm: (criteriosIn.raioKm === null || criteriosIn.raioKm === undefined || criteriosIn.raioKm === '') ? null : Number(criteriosIn.raioKm),
            idadeMin: (criteriosIn.idadeMin === null || criteriosIn.idadeMin === undefined || criteriosIn.idadeMin === '') ? null : Number(criteriosIn.idadeMin),
            idadeMax: (criteriosIn.idadeMax === null || criteriosIn.idadeMax === undefined || criteriosIn.idadeMax === '') ? null : Number(criteriosIn.idadeMax),
          },
          candidatos: candidatosL,
          mensagem: mensagemL,
          vagaTexto: String(body.vagaTexto || '').slice(0, 120),
          empresaNome: String(body.empresaNome || '').slice(0, 120),
          custoUnitario: LOTE_CUSTO_UNITARIO,
          custoEstimado: Math.round(candidatosL.length * LOTE_CUSTO_UNITARIO * 100) / 100,
          tentativas: [],
        };
        await kvSetJson(`panel:lote:${lote.id}`, lote);
        await kvCmd(['SADD', 'panel:lotes:index', lote.id]);
        await kvCmd(['SADD', `panel:lotes:byuser:${user.id}`, lote.id]);
        const stSalvarL = await loadState();
        await logActivity(stSalvarL, `Montou um rascunho de lote de convites no WhatsApp: ${candidatosL.length} candidato(s)${lote.criterios.cargo ? `, cargo "${lote.criterios.cargo}"` : ''} — disparo travado (só o Augusto libera).`);
        await saveState(stSalvarL);
        return send(200, { ok: true, lote: loteCompleto(lote), ignorados: ignoradosL });
      }
      case 'listarRascunhosLote': {
        // ETAPA 71 — RASCUNHOS DE LOTE: o recrutador vê os DELE; o
        // Augusto (admin) vê TODOS. Resumo apenas (a lista completa
        // de candidatos vem no carregarRascunhoLote).
        const idsL = user.role === 'admin'
          ? ((await kvCmd(['SMEMBERS', 'panel:lotes:index'])) || [])
          : ((await kvCmd(['SMEMBERS', `panel:lotes:byuser:${user.id}`])) || []);
        const outL = [];
        for (const id of idsL) {
          const l = await getLote(id);
          if (l) outL.push(lotePublico(l));
        }
        outL.sort((a, b) => String(b.criadoEm || '').localeCompare(String(a.criadoEm || '')));
        return send(200, { ok: true, lotes: outL.slice(0, 100) });
      }
      case 'carregarRascunhoLote': {
        // ETAPA 71 — o rascunho completo (candidatos + mensagem) só
        // para quem montou ou para o admin; para os demais é 404,
        // como se não existisse (não vaza lote de outra empresa).
        const l = await getLote(String(body.id || ''));
        if (!l || (user.role !== 'admin' && l.criadoPor.userId !== user.id)) {
          return send(404, { error: 'Rascunho de lote não encontrado.' });
        }
        return send(200, { ok: true, lote: loteCompleto(l) });
      }
      case 'excluirRascunhoLote': {
        // ETAPA 71 — excluir o rascunho: quem montou ou o admin.
        const l = await getLote(String(body.id || ''));
        if (!l || (user.role !== 'admin' && l.criadoPor.userId !== user.id)) {
          return send(404, { error: 'Rascunho de lote não encontrado.' });
        }
        await kvCmd(['DEL', `panel:lote:${l.id}`]);
        await kvCmd(['SREM', 'panel:lotes:index', l.id]);
        await kvCmd(['SREM', `panel:lotes:byuser:${l.criadoPor.userId}`, l.id]);
        const stExcL = await loadState();
        await logActivity(stExcL, `Apagou o rascunho de lote de convites ${l.id} (${(l.candidatos || []).length} candidato(s)).`);
        await saveState(stExcL);
        return send(200, { ok: true });
      }
      case 'obterDisparoConfig': {
        // ETAPA 71 — o estado da trava do disparo, para a tela
        // desenhar o cadeado certo: qualquer usuário logado lê;
        // LIGAR/DESLIGAR é só na ação definirDisparoConfig (admin).
        const cfgL = await getDisparoConfig();
        return send(200, {
          ok: true, habilitado: cfgL.habilitado, apiConfigurada: whatsApiConfigurada(),
          custoUnitario: LOTE_CUSTO_UNITARIO, loteMax: LOTE_MAX_CANDIDATOS,
          souAdmin: user.role === 'admin',
          atualizadoPor: cfgL.atualizadoPor, atualizadoEm: cfgL.atualizadoEm,
        });
      }
      case 'definirDisparoConfig': {
        // ETAPA 71 — A CHAVE DO DISPARO: SÓ o Augusto (login admin)
        // liga/desliga. A configuração mora no SERVIDOR
        // (panel:config:disparo) — não é um botão da tela: sem o
        // login dele, ninguém muda, nem por chamada direta.
        if (user.role !== 'admin') {
          return send(403, { error: 'Quem libera ou trava o disparo em lote é só o Augusto.' });
        }
        const cfgNova = {
          habilitado: body.habilitado === true,
          atualizadoPor: user.id, atualizadoEm: now(),
        };
        await kvSetJson('panel:config:disparo', cfgNova);
        const stCfg = await loadState();
        await logActivity(stCfg, cfgNova.habilitado
          ? 'LIBEROU o disparo de convites em lote (a API oficial do WhatsApp ainda precisa estar configurada para sair mensagem).'
          : 'TRAVOU o disparo de convites em lote (ninguém dispara).');
        await saveState(stCfg);
        return send(200, { ok: true, habilitado: cfgNova.habilitado, apiConfigurada: whatsApiConfigurada() });
      }
      case 'dispararLote': {
        // ETAPA 71 — O DISPARO (STUB TRAVADO): nesta etapa NÃO existe
        // envio — a API oficial do WhatsApp ainda não foi contratada.
        // A ação confere a trava do servidor e a API, REGISTRA a
        // tentativa no rascunho (auditoria) e responde o motivo do
        // bloqueio. Nenhuma mensagem sai daqui, para ninguém.
        const l = await getLote(String(body.id || ''));
        if (!l || (user.role !== 'admin' && l.criadoPor.userId !== user.id)) {
          return send(404, { error: 'Rascunho de lote não encontrado.' });
        }
        const cfgDisp = await getDisparoConfig();
        const apiOk = whatsApiConfigurada();
        const registrarTentativa = async (motivo) => {
          l.tentativas = [...(l.tentativas || []), { por: user.id, label: user.label || user.id, em: now(), motivo }].slice(-50);
          await kvSetJson(`panel:lote:${l.id}`, l);
        };
        if (!cfgDisp.habilitado) {
          await registrarTentativa('disparo-nao-habilitado');
          return send(403, { error: '🔒 Disparo não habilitado: quem libera o disparo em lote é só o Augusto. O lote ficou salvo como rascunho — nenhum convite foi enviado.', codigo: 'NAO_HABILITADO' });
        }
        if (!apiOk) {
          await registrarTentativa('api-nao-configurada');
          return send(503, { error: 'A API oficial do WhatsApp ainda não foi configurada neste painel — nenhum convite foi enviado. A liberação completa é a novidade de janeiro.', codigo: 'API_NAO_CONFIGURADA' });
        }
        // Mesmo com a chave ligada E a API configurada, o envio em si
        // entra só na etapa de janeiro: aqui segue travado.
        await registrarTentativa('envio-em-breve');
        return send(503, { error: 'O envio em lote entra no ar em janeiro, com a API oficial do WhatsApp. Nenhum convite foi enviado.', codigo: 'EM_BREVE' });
      }
      case 'textoCurriculo': {
        // Texto COMPLETO do currículo recepcionado (item 16): a
        // leitura em texto do "Ver currículo completo" — sem o
        // truncamento do índice de busca.
        const codTexto = codigoNumerico(body.codigo);
        if (!codTexto) return send(400, { error: ERRO_CODIGO });
        if (await isTombstoned(codTexto)) return send(404, { error: 'Participante não encontrado.' });
        const rTexto = await curriculo.textoCompletoCurriculo(codTexto);
        if (!rTexto) return send(404, { error: 'Este participante ainda não enviou currículo pela ferramenta.' });
        return send(200, { ok: true, tipo: rTexto.meta.tipo || '', texto: rTexto.texto });
      }
      case 'textoCurriculoImportado': {
        if (await arquivoBloqueadoPara(session, user)) return send(403, { error: ERRO_ARQUIVO_MANUTENCAO, manutencao: true });
        // Texto COMPLETO do currículo importado (item 16).
        const idTexto = String(body.id || '');
        if (!/^imp-[a-z0-9]+-[a-z0-9]+$/i.test(idTexto)) return send(400, { error: 'Identificador de currículo do Arquivo de Currículos inválido.' });
        const rTextoImp = await curriculo.textoCompletoCurriculoImportado(idTexto);
        if (!rTextoImp) return send(404, { error: 'Currículo do Arquivo de Currículos não encontrado.' });
        return send(200, { ok: true, tipo: rTextoImp.meta.tipo || '', texto: rTextoImp.texto });
      }
      case 'listarPorValidacao': {
        // ETAPA 81 — LISTAS DOS QUADRADOS DA VALIDAÇÃO (Início):
        // tocar no quadrado abre a lista DAQUELE grupo. O universo é
        // EXATAMENTE o da contagem do bloco validacao do
        // resumoInicio (índice global de participantes, sem lápide
        // de exclusão, pelo campo celularValidado) — é o que faz o
        // tamanho da lista bater com o número do quadrado, por
        // construção: recebidos = todos do universo (validados +
        // pendentes + semInfo). As linhas são os cartões-resumo de
        // sempre (cardResumo + triagem + score), como no
        // listParticipants. NENHUMA escrita: abrir a LISTA não
        // registra consulta de ninguém — quem registra é abrir o
        // cartão (lookupParticipant), como em toda lista.
        const grupoVal = String((body && body.grupo) || '');
        if (!['validados', 'pendentes', 'recebidos'].includes(grupoVal)) {
          return send(400, { ok: false, erro: 'Grupo de validação desconhecido.' });
        }
        const codigosVal81 = await kvCmd(['SMEMBERS', 'panel:participants:index']);
        const itensVal = [];
        for (const codigoVal81 of codigosVal81 || []) {
          if (await isTombstoned(codigoVal81)) continue;
          const pVal81 = await getParticipant(codigoVal81);
          if (!pVal81) continue;
          const estadoVal = pVal81.celularValidado === true ? 'validados' : pVal81.celularValidado === false ? 'pendentes' : 'seminfo';
          if (grupoVal !== 'recebidos' && estadoVal !== grupoVal) continue;
          const cardVal = cardResumo(pVal81);
          const cvMetaVal = await curriculo.lerMetaCurriculo(codigoVal81);
          if (cvMetaVal && cvMetaVal.triagem) {
            cardVal.curriculoStatus = cvMetaVal.triagem.status || '';
            cardVal.curriculoRotulo = cvMetaVal.triagem.rotulo || '';
            // ETAPA 94: tipos do excesso (CPF/RG/endereço) pro selo.
            cardVal.excessoTipos = curriculo.tiposExcessoCandidato(cvMetaVal.triagem);
          }
          cardVal.reenvio = reenvioDaMeta(cvMetaVal);
          cardVal.caminho = caminhoDoParticipante(pVal81, cvMetaVal);
          cardVal.soParticipou = soParticipou(pVal81, cvMetaVal);
          cardVal.scoreCandidato = await obterScoreParticipante(codigoVal81, pVal81, cvMetaVal, { calcular: true });
          itensVal.push(cardVal);
        }
        itensVal.sort((a, b) => Number(b.codigo) - Number(a.codigo));
        return send(200, { ok: true, grupo: grupoVal, total: itensVal.length, itens: itensVal });
      }
      case 'listParticipants': {
        const codigos = await kvCmd(['SMEMBERS', 'panel:participants:index']);
        const all = [];
        for (const codigo of codigos) {
          if (await isTombstoned(codigo)) continue; // a exclusão sempre vence
          const p = await getParticipant(codigo);
          if (p && await podeVerParticipante(user, p)) {
            const card = cardResumo(p);
            const cvMetaLista = await curriculo.lerMetaCurriculo(codigo);
            if (cvMetaLista && cvMetaLista.triagem) {
              card.curriculoStatus = cvMetaLista.triagem.status || '';
              card.curriculoRotulo = cvMetaLista.triagem.rotulo || '';
              // ETAPA 94: tipos do excesso (CPF/RG/endereço) pro selo.
              card.excessoTipos = curriculo.tiposExcessoCandidato(cvMetaLista.triagem);
            }
            // ETAPA 96: local que o registro ainda não tem vem da
            // leitura guardada na meta (sem migração).
            if (cvMetaLista && cvMetaLista.dados) {
              for (const campo of ['cep', 'bairro', 'cidade', 'uf']) {
                if (!card[campo] && cvMetaLista.dados[campo]) card[campo] = cvMetaLista.dados[campo];
              }
            }
            card.reenvio = reenvioDaMeta(cvMetaLista);
            // Separação "só participou" (item 11): derivada dos dados a
            // cada leitura — sem currículo e sem caminho, o cartão vai
            // para a visão de leads, fora das pastas de trabalho.
            card.caminho = caminhoDoParticipante(p, cvMetaLista);
            card.soParticipou = soParticipou(p, cvMetaLista);
            // SCORE DO CANDIDATO (Missão 2, Etapa C): a bolinha
            // aparece nas listas ANTES de abrir o cartão. Aqui pode
            // calcular: a base de participantes é pequena e o cache
            // faz as rodadas seguintes serem só leitura.
            card.scoreCandidato = await obterScoreParticipante(codigo, p, cvMetaLista, { calcular: true });
            all.push(card);
          }
        }
        // Selo do alerta do grupo nos cartões-resumo: só a MARCA (boolean),
        // só para usuários do grupo dono do alerta; o conteúdo do alerta
        // só aparece na consulta do código.
        const grupoLista = grupoDoUsuario(user);
        if (grupoLista) {
          for (const card of all) {
            if (await getGroupAlert(grupoLista, card.codigo)) card.alertaGrupo = true;
            // Selo da lista importada: só a marca, só para o grupo dono
            // da lista (o conteúdo/nome só aparece na consulta do código).
            if (await getGroupImportParaCodigo(grupoLista, card.celular, card.codigo)) card.alertaImportado = true;
          }
        }
        all.sort((a, b) => Number(b.codigo) - Number(a.codigo));
        // As listas de trabalho (completos/outros) NÃO incluem quem só
        // participou: eles voltam separados, na visão de leads (item 11).
        const deTrabalho = all.filter((p) => !p.soParticipou);
        const soParticiparam = all.filter((p) => p.soParticipou);
        return send(200, {
          ok: true,
          completos: deTrabalho.filter((p) => p.completo),
          outros: deTrabalho.filter((p) => !p.completo),
          soParticiparam,
          soParticiparamTotal: soParticiparam.length,
        });
      }
      case 'resumoInicio': {
        // ETAPA 62 — RESUMO DA TELA INICIAL (Fase 1 da reorganização
        // aprovada pelo Augusto em 26 dez 2026): os 4 contadores e a
        // FILA DE TRABALHO da nova tela inicial do painel. TUDO
        // derivado dos dados reais de sempre, no escopo de quem pede
        // (podeVerParticipante — a separação por empresa vale aqui
        // igual a toda superfície). NENHUMA escrita em cross: montar
        // o resumo NÃO registra consulta de ninguém (buscar não
        // registra; só abrir a ficha registra — lookupParticipant).
        // DEFINIÇÕES (as mesmas réguas do painel):
        // - universo: participantes de TRABALHO (quem "só participou"
        //   fica na aba própria, fora da fila e dos contadores), sem
        //   lápide de exclusão, visíveis ao usuário logado;
        // - 🟦 Novos = situação 'novo' (situacaoParticipante: nenhuma
        //   consulta, convite, reserva ou contratação no cross) E o
        //   código fora de TODAS as pastas de TODOS os usuários —
        //   ninguém pegou ainda. É exatamente a fila abaixo:
        //   contadores.novos === filaTotal, por construção;
        // - 🟨 Em análise = situação 'em-analise' (já houve consulta,
        //   sem convite/reserva/contratação) — a régua de
        //   contadoresDaVaga, agora no painel inteiro;
        // - 🟩 Entrevistas = participantes com 1+ convite de
        //   entrevista registrado (cross.invites);
        // - 🟧 Pendências = itens vivos da pasta "⏳ Aguardando o
        //   candidato" (a mesma conta de listPendentes: índice
        //   panel:pend:index com registro legível, depois da
        //   varredura de expirados). A pasta é global por desenho
        //   (fila de trabalho de todos os recrutadores logados).
        // Os contadores são contagens independentes (um participante
        // em entrevista não está "em análise", mas quem está em
        // análise pode também estar numa pasta pessoal — pasta não
        // muda a situação, que é do cross).
        // FILA: os Novos em ordem de CHEGADA (recebidoTsDe: meta do
        // currículo, senão o data_hora do registro), do mais antigo
        // ao mais recente; teto de 300 linhas na resposta (a tela
        // pagina de 10 em 10 e inverte a ordem no cliente).
        await varrerPendentesExpiradosPainel();
        const emPastas = new Set();
        for (const uidIni of await listUserIds()) {
          const stIni = await kvGetJson(`panel:state:${uidIni}`, null);
          if (!stIni || !stIni.folders) continue;
          for (const fIni of FOLDERS) {
            for (const cIni of stIni.folders[fIni] || []) emPastas.add(String(cIni));
          }
        }
        const codigosIni = await kvCmd(['SMEMBERS', 'panel:participants:index']);
        let novosIni = 0, emAnaliseIni = 0, entrevistasIni = 0;
        const filaIni = [];
        // ETAPA 72 — SÉRIE DA SEMANA (campo NOVO serieSemana na
        // resposta, ESTRITAMENTE ADITIVO — nenhum campo existente
        // muda): por dia (Seg–Dom, SEMANA COMPLETA — Etapa 74) da
        // semana corrente, quantos participantes do MESMO universo
        // deste resumo foram RECEBIDOS naquele dia (o carimbo de
        // recepção recebidoTsDe, o mesmo da fila) e, DESSES, quantos
        // já AVANÇARAM — situação ATUAL diferente de 'novo'
        // (situacaoParticipante: alguém abriu o cartão, ou há
        // convite/reserva/contratação). Quem não tem carimbo de
        // recepção (ts 0) não entra na série; sábado e domingo
        // entram (a régua do gráfico é a semana inteira, Seg–Dom);
        // dias futuros da semana ficam em 0.
        const serieChaves = chavesSemanaSP();
        const serieIdx = new Map(serieChaves.map((k, i) => [k, i]));
        const serieRecebidos = [0, 0, 0, 0, 0, 0, 0];
        const serieAvancaram = [0, 0, 0, 0, 0, 0, 0];
        for (const codigoIni of codigosIni || []) {
          if (await isTombstoned(codigoIni)) continue;
          const pIni = await getParticipant(codigoIni);
          if (!pIni) continue;
          if (!(await podeVerParticipante(user, pIni))) continue;
          const metaIni = await curriculo.lerMetaCurriculo(codigoIni);
          if (soParticipou(pIni, metaIni)) continue;
          const crossIni = await getCross(codigoIni);
          const sitIni = situacaoParticipante(crossIni);
          const tsIni = recebidoTsDe(pIni, metaIni);
          if (tsIni > 0) {
            const idxSerie = serieIdx.get(diaChaveSP(tsIni));
            if (idxSerie !== undefined) {
              serieRecebidos[idxSerie]++;
              if (sitIni !== 'novo') serieAvancaram[idxSerie]++;
            }
          }
          if (sitIni === 'em-analise') emAnaliseIni++;
          if (Array.isArray(crossIni.invites) && crossIni.invites.length) entrevistasIni++;
          if (sitIni === 'novo' && !emPastas.has(String(codigoIni))) {
            novosIni++;
            filaIni.push({
              codigo: pIni.codigo, nome: pIni.nome || '', area: pIni.area || '', vaga: pIni.vaga || '',
              ts: tsIni,
              // SCORE DO CANDIDATO (Missão 2, Etapa C): a fila é a
              // lista principal — calcula e cacheia como as demais.
              scoreCandidato: await obterScoreParticipante(codigoIni, pIni, metaIni, { calcular: true }),
            });
          }
        }
        filaIni.sort((a, b) => (a.ts - b.ts) || (Number(a.codigo) - Number(b.codigo)));
        let pendenciasIni = 0;
        for (const cpIni of (await kvCmd(['SMEMBERS', 'panel:pend:index'])) || []) {
          if (await lerPendentePainel(cpIni)) pendenciasIni++;
        }
        // ACESSO FÁCIL — FASE 1 (28 dez 2026): bloco NOVO
        // `validacao` na resposta (ESTRITAMENTE ADITIVO — nenhum
        // campo existente muda). Contagem GLOBAL (como as
        // pendências, é métrica operacional da ferramenta, sem
        // dado pessoal): sobre TODOS os participantes do índice
        // sem lápide de exclusão, pelo campo celularValidado que
        // já existe em cada registro (é o mesmo que alimenta o
        // selo âmbar "celular não validado" dos cartões):
        // - recebidos = total de currículos recepcionados pela
        //   ferramenta (o índice de participantes);
        // - validados = celularValidado === true;
        // - pendentes = celularValidado === false (enviaram sem
        //   validar; o currículo vale igual — validação NUNCA foi
        //   condição de recepção);
        // - semInfo = registros sem o campo (base antiga/importada
        //   pela sincronização) — fora do percentual.
        // - percentual = validados ÷ (validados + pendentes).
        // "Falhas de entrega do código" NÃO entra: a integração
        // com a Infobip não guarda relatório de entrega (DLR) em
        // lugar nenhum do sistema — sem dado real, o indicador
        // fica de fora em vez de inventado (registrado na Etapa 80).
        let valRecebidos = 0, valValidados = 0, valPendentes = 0, valSemInfo = 0;
        for (const codigoVal of codigosIni || []) {
          if (await isTombstoned(codigoVal)) continue;
          const pVal = await getParticipant(codigoVal);
          if (!pVal) continue;
          valRecebidos++;
          if (pVal.celularValidado === true) valValidados++;
          else if (pVal.celularValidado === false) valPendentes++;
          else valSemInfo++;
        }
        const valBasePercentual = valValidados + valPendentes;
        const valPercentual = valBasePercentual ? Math.round((valValidados / valBasePercentual) * 100) : 0;
        // ETAPA 82 — 5º INDICADOR DA INÍCIO: total de currículos
        // IMPORTADOS (campo NOVO `importados` em contadores,
        // ESTRITAMENTE ADITIVO — nenhum campo existente muda). É o
        // MESMO universo da aba Importados: listCurriculosImportados
        // conta as metas da coleção panel:cvimp e contadoresDeMetas
        // devolve metas.length. Aqui a contagem é a cardinalidade do
        // índice da coleção porque índice e metas nascem e morrem
        // juntos (salvarNaColecao SADD / apagarDaColecao SREM) — o
        // número é o mesmo sem carregar milhares de metas a cada
        // reconsulta de 60s da Início. O quadrado Importados da
        // Início mostra este total e o toque abre a aba de sempre.
        const importadosIni = Number(await kvCmd(['SCARD', 'panel:cvimp:index'])) || 0;
        // ETAPA 83 — série de IMPORTADOS por dia da mesma semana
        // (campo NOVO `importados` na serieSemana, ESTRITAMENTE
        // ADITIVO): contadores por dia no KV (ver o bloco ETAPA 83
        // junto de diaChaveSP) — 7 leituras baratas, sem varrer metas.
        const serieImportados = await serieImportadosDaSemana(serieChaves);
        return send(200, {
          ok: true,
          contadores: { novos: novosIni, emAnalise: emAnaliseIni, entrevistas: entrevistasIni, pendencias: pendenciasIni, importados: importadosIni },
          validacao: { recebidos: valRecebidos, validados: valValidados, pendentes: valPendentes, semInfo: valSemInfo, percentual: valPercentual },
          serieSemana: {
            dias: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'],
            recebidos: serieRecebidos,
            avancaram: serieAvancaram,
            importados: serieImportados,
            semana: serieChaves.length === 7 ? `${serieChaves[0].slice(8, 10)}/${serieChaves[0].slice(5, 7)} a ${serieChaves[6].slice(8, 10)}/${serieChaves[6].slice(5, 7)}` : '',
          },
          filaTotal: filaIni.length,
          fila: filaIni.slice(0, 300).map((f) => ({
            codigo: f.codigo, nome: f.nome, area: f.area, vaga: f.vaga,
            recebidoRotulo: rotuloRecebido(f.ts), ts: f.ts,
            scoreCandidato: f.scoreCandidato || null,
          })),
        });
      }
      case 'lookupParticipant': {
        const codigo = codigoAcao;
        // Item 14: a MESMA sequência de dígitos também resolve o
        // currículo IMPORTADO da série IMP (49/0049 → IMP-0049), sem o
        // recrutador digitar o prefixo. Participante e importado
        // convivem: achando os dois, a resposta traz os dois (o
        // importado vai no campo curriculoImportado); achando só o
        // importado, responde 200 com participant=null — o 404 antigo
        // só volta quando NÃO existe nenhum dos dois.
        let impMetaConsulta = await curriculo.buscarImportadoPorCodigo(codigoImpDeEntrada(codigo));
        // TRAVA DO ARQUIVO (30 dez 2026): com a trava ligada, a
        // sessão sem o Arquivo liberado nem enxerga o importado
        // pela consulta de código — a resposta segue como se ele
        // não existisse (nem o banner do grupo dele aparece).
        if (impMetaConsulta && (await arquivoBloqueadoPara(session, user))) impMetaConsulta = null;
        // CONSULTA AUTOMÁTICA DO IMPORTADO (item 18): a consulta que
        // devolve o importado ABRE o cartão dele — a vista é registrada
        // na meta neste instante, sem depender de nenhuma ação, e a
        // resposta já traz a lista "👁️ Quem viu" atualizada + as
        // pastas de quem consulta (myFoldersImp).
        let importadoConsulta = null;
        if (impMetaConsulta) {
          impMetaConsulta = await registrarVistaImportado(impMetaConsulta, user);
          importadoConsulta = curriculo.resumoImportadoComVistas(impMetaConsulta);
          // SCORE DO CANDIDATO (Missão 2): abrir o cartão do importado
          // calcula (e grava na meta) na 1ª vez; depois vem da meta.
          const scImpConsulta = await obterScoreImportado(impMetaConsulta, { calcular: true });
          if (scImpConsulta) importadoConsulta.scoreCandidato = scImpConsulta;
          // ETAPA 87: bloco de área do cartão do importado.
          importadoConsulta.areaInfo = montarAreaInfo(importadoConsulta.areaInteresse || importadoConsulta.areaVaga || '', scImpConsulta);
          const stImp = await loadState();
          importadoConsulta.myFoldersImp = FOLDERS.filter((f) => (stImp.folders[f] || []).includes(importadoConsulta.codigo));
        }
        // Item 25: o alerta do grupo também cruza com o cartão do
        // IMPORTADO — a consulta confere o código IMP na pasta 🔴 do
        // grupo de quem consulta (outro grupo recebe null, como sempre).
        let groupAlertImportado = null;
        if (importadoConsulta) {
          const aImp = await getGroupAlert(grupoDoUsuario(user), importadoConsulta.codigo);
          groupAlertImportado = groupAlertPublico(aImp, user);
          if (groupAlertImportado) {
            groupAlertImportado.podeRemover = alertaPodeRemover(aImp, user, session);
            importadoConsulta.alertaGrupo = true;
          }
        }
        if (await isTombstoned(codigo)) {
          if (importadoConsulta) return send(200, { ok: true, participant: null, curriculoImportado: importadoConsulta, groupAlertImportado });
          return send(404, { error: 'Nenhum participante com esse código.' });
        }
        const p = await getParticipant(codigo);
        if (!p) {
          if (importadoConsulta) return send(200, { ok: true, participant: null, curriculoImportado: importadoConsulta, groupAlertImportado });
          return send(404, { error: 'Nenhum participante com esse código.' });
        }
        // CENTRAL DIGITAL — FASE 2: separação por empresa — o
        // participante de um link restrito a outros recrutadores é
        // invisível aqui também (mesmo 404, sem registrar vista).
        if (!(await podeVerParticipante(user, p))) {
          if (importadoConsulta) return send(200, { ok: true, participant: null, curriculoImportado: importadoConsulta, groupAlertImportado });
          return send(404, { error: 'Nenhum participante com esse código.' });
        }
        const resultado = await withLock(`cross:${codigo}`, async () => {
          const cross = await getCross(codigo);
          cross.consultations = cross.consultations || [];
          // CONSULTA AUTOMÁTICA (item 18): TODA abertura do cartão
          // completo acrescenta uma entrada — abriu de novo, registra
          // de novo (antes era uma vez por recrutador). Guardadas as
          // 50 mais recentes. É o mesmo cross.consultations que a Área
          // do Participante lê: a abertura aqui alimenta o "quem viu"
          // de lá, sem mecanismo paralelo.
          cross.consultations.push({
            userId: user.id, nome: firstName(user.ident.nome), nomeFantasia: user.ident.nomeFantasia, ts: now(),
          });
          cross.consultations = cross.consultations.slice(-50);
          await saveCross(codigo, cross);
          return cross;
        });
        const cross = resultado;
        const st = await loadState();
        // Histórico SEM o nome do participante: só o código (regra LGPD).
        await logActivity(st, `Consultou o código ${codigo}.`);
        await saveState(st);
        // consultedByOthers: UM registro por recrutador (o mais recente
        // dele) — é o selo "já consultado por" de sempre. A lista
        // completa de aberturas vai em cross.consultations, na resposta.
        const othersPorUsuario = new Map();
        for (const c of cross.consultations || []) {
          if (c.userId !== user.id) othersPorUsuario.set(c.userId, c);
        }
        const others = [...othersPorUsuario.values()];
        const dono = cross.reservation ? await getUser(cross.reservation) : null;
        // Grupo empresarial de quem consulta: alerta e observações são
        // lidos SOMENTE na chave do grupo dele — usuário de outra empresa
        // recebe null/[] porque a chave dele é outra, sem exceção.
        const meuGrupoId = grupoDoUsuario(user);
        const meuAlerta = await getGroupAlert(meuGrupoId, codigo);
        const minhasObsGrupo = await getGroupObs(meuGrupoId, codigo);
        // Lista importada do grupo (item 10): o casamento é pelo CELULAR
        // do participante, na chave do grupo de quem consulta. Empresa de
        // fora recebe null porque a chave dela é outra — igual ao alerta.
        const minhaEntradaImportada = await getGroupImportParaCodigo(meuGrupoId, p.celular, codigo);
        const meuGrupoReg = meuGrupoId ? await getGroup(meuGrupoId) : null;
        const cvMeta = await curriculo.lerMetaCurriculo(codigo);
        // SCORE DO CANDIDATO (Missão 2): abrir o cartão calcula na 1ª
        // vez e guarda em cache; CV trocado recalcula. Sem currículo
        // guardado, scoreCandidato fica null (sem bolinha).
        const scoreCandidato = await obterScoreParticipante(codigo, p, cvMeta, { calcular: true });
        const gaPub = groupAlertPublico(meuAlerta, user);
        if (gaPub) gaPub.podeRemover = alertaPodeRemover(meuAlerta, user, session);
        const prefAvisos = await kvGetJson(`panel:pref:${codigo}`, null);
        return send(200, {
          ok: true,
          // A consulta pelo código acha TODO mundo (item 11): quem só
          // participou vem com o selo discreto soParticipou=true.
          participant: {
            ...p, completo: completo(p),
            soParticipou: soParticipou(p, cvMeta),
            caminho: caminhoDoParticipante(p, cvMeta),
            // ETAPA 85: selo de reenvio no cartão (já tinha currículo).
            reenvio: reenvioDaMeta(cvMeta),
            // ETAPA 87: participação por atividade (Desafio das
            // Profissões × Simulação de Entrevista) resumida do
            // histórico real do código — os selos de cor do cartão.
            atividades: resumirAtividades(await kvGetJson(`panel:participations:${codigo}`, [])),
            // ETAPA 94 (30 dez 2026): dados em excesso no currículo
            // guardado (CPF/RG/endereço completo) — derivado da
            // triagem da meta, a MESMA varredura do alerta vermelho
            // do candidato; o cartão mostra o selo discriminado.
            // Registro antigo também ganha o selo (nada é migrado).
            excessoTipos: curriculo.tiposExcessoCandidato(cvMeta && cvMeta.triagem),
            // ETAPA 96: local EFETIVO do cartão — o do REGISTRO
            // manda; registro antigo (sem os campos) completa com a
            // leitura guardada na meta do currículo, sem migração.
            cep: p.cep || (cvMeta && cvMeta.dados && cvMeta.dados.cep) || '',
            bairro: p.bairro || (cvMeta && cvMeta.dados && cvMeta.dados.bairro) || '',
            cidade: p.cidade || (cvMeta && cvMeta.dados && cvMeta.dados.cidade) || '',
            uf: p.uf || (cvMeta && cvMeta.dados && cvMeta.dados.uf) || '',
          },
          // Opt-in de avisos do participante (botão 🔔 da Área/tela
          // final): o recrutador VÊ no cartão quem ativou.
          avisosCelular: Boolean(prefAvisos && prefAvisos.avisos_celular),
          avisosPush: Boolean(prefAvisos && prefAvisos.push),
          curriculo: curriculo.resumoPublico(cvMeta),
          // SCORE DO CANDIDATO (Missão 2): a bolinha do cartão lê
          // daqui. INTERNO do painel — nunca vai pra Área.
          scoreCandidato,
          // ETAPA 87: bloco de área do cartão (pretendida ×
          // experiência real × empresas com período × desencontro).
          // INTERNO do painel, como o score.
          areaInfo: montarAreaInfo(p.area, scoreCandidato),
          // Item 14: importado com a mesma sequência de dígitos da
          // consulta (ou null) — a tela mostra os dois cartões.
          curriculoImportado: importadoConsulta,
          // Nota INTERNA da conferência do celular (inversão da rota,
          // 22 dez 2026): número de dentro do currículo x validado —
          // gravada pela Área na volta do participante; só o painel vê.
          conferenciaCelular: cvMeta ? (cvMeta.conferenciaCelular || null) : null,
          groupAlert: gaPub,
          groupAlertImportado,
          groupImportAlert: groupImportPublico(minhaEntradaImportada),
          groupObservations: minhasObsGrupo,
          // ETAPA 64 (Fase 2C): os recados AO CANDIDATO deste código,
          // mais recente primeiro — o cartão mostra a lista no bloco
          // "✉️ Recado ao candidato" (escrever/editar/apagar pelas
          // ações addCandidateNote/editCandidateNote/removeCandidateNote).
          candidateNotes: (await getCandidateNotes(codigo)).slice().reverse().map((r) => recadoPublico(r, user)),
          myGroup: meuGrupoReg ? { groupId: meuGrupoReg.groupId, unidades: meuGrupoReg.unidades || [] } : null,
          cross: {
            consultedByMe: true,
            consultedByOthers: others,
            // Lista COMPLETA de aberturas (item 18), mais recente
            // primeiro: é a seção "👁️ Quem viu" do cartão — cada
            // abertura é uma linha, inclusive as repetidas da mesma
            // pessoa (abriu de novo, aparece de novo).
            consultations: (cross.consultations || []).slice().reverse().map((c) => ({
              nome: nomeExibicaoAutor(c.userId, c.nome), nomeFantasia: c.nomeFantasia || '', ts: c.ts || '', meu: c.userId === user.id,
            })),
            reservation: (() => {
              const donoId = cross.reservation;
              if (!donoId) return null;
              return {
                mine: donoId === user.id,
                byUserId: donoId,
                byNome: dono && dono.ident ? firstName(dono.ident.nome) : (dono ? dono.label : ''),
                byNomeFantasia: dono && dono.ident ? dono.ident.nomeFantasia : '',
                canRelease: donoId === user.id || user.role === 'admin',
              };
            })(),
            invites: (cross.invites || []).filter((i) => i.userId !== user.id),
            invitedByMe: (cross.invites || []).some((i) => i.userId === user.id),
            hiring: cross.hiring || null,
            naoContratacao: cross.naoContratacao || null,
            entrevistaDesfechos: (cross.entrevistaDesfechos || []).slice().reverse(),
          },
          myNote: st.notes[codigo] || '',
          myFolders: FOLDERS.filter((f) => (st.folders[f] || []).includes(codigo)),
        });
      }
      case 'buscarPorCelular': {
        // CONSULTA PELO CELULAR (item 20): o recrutador digita o
        // número com DDD (com ou sem máscara, com ou sem o 55) e acha
        // o participante e/ou o currículo importado daquele número.
        // Esta ação SÓ resolve — a consulta no "quem viu" é registrada
        // na ABERTURA do cartão (lookupParticipant /
        // registrarConsultaImportado), igual à busca por CEP.
        const cel = soDigitos(body.celular);
        if (cel.length !== 10 && cel.length !== 11) {
          return send(400, { error: 'Digite o celular com DDD (10 ou 11 números).' });
        }
        // REAUDITORIA DE DDD (30 dez 2026): a busca confere as DUAS
        // formas do número — a digitada e a variante do "9 a mais"
        // (varianteNoveAMaisPainel). Sem isso, buscar 11924507370
        // respondia 404 para uma pessoa cadastrada como 1124507370
        // (a forma que o portão grava) — "não encontrei" com a
        // pessoa na base. A trava do Arquivo vale para as duas
        // formas, do mesmo jeito.
        const formas = [cel];
        const variante = varianteNoveAMaisPainel(cel);
        if (variante && variante !== cel) formas.push(variante);
        const partsTodos = [];
        const codigosVistos = new Set();
        for (const forma of formas) {
          for (const p of await participantesPorCelular(forma)) {
            if (p && !codigosVistos.has(p.codigo)) { codigosVistos.add(p.codigo); partsTodos.push(p); }
          }
        }
        const parts = [];
        for (const p of partsTodos) if (await podeVerParticipante(user, p)) parts.push(p);
        let imps = [];
        if (!(await arquivoBloqueadoPara(session, user))) {
          const idsVistos = new Set();
          for (const forma of formas) {
            for (const m of await importadosPorCelular(forma)) {
              const chave = m && (m.id || m.codigo);
              if (m && chave && !idsVistos.has(chave)) { idsVistos.add(chave); imps.push(m); }
              else if (m && !chave) imps.push(m);
            }
          }
        }
        if (!parts.length && !imps.length) {
          return send(404, { error: 'Nenhum participante ou currículo do Arquivo de Currículos com esse celular.' });
        }
        return send(200, {
          ok: true, celular: cel,
          participantes: await anexarScoresBusca(parts.map((p) => ({ codigo: p.codigo, nome: p.nome || '', celular: p.celular || '' }))),
          importados: imps.map((m) => curriculo.resumoImportado(m)).filter(Boolean),
        });
      }
      case 'buscarPorNome': {
        // CONSULTA PELO NOME COMPLETO (item 20): busca o nome entre
        // participantes e importados, sem acento e sem caixa. Mais de
        // um resultado volta em lista para a tela deixar o recrutador
        // escolher; a abertura do cartão registra a consulta, como
        // sempre. Cada lista volta com no máximo 30 nomes.
        const buscaNome = textoChave(body.nome || '');
        if (buscaNome.length < 3) {
          return send(400, { error: 'Digite o nome (pelo menos 3 letras) para buscar.' });
        }
        const achadosP = [];
        const codigosNome = await kvCmd(['SMEMBERS', 'panel:participants:index']);
        for (const codigo of codigosNome) {
          if (await isTombstoned(codigo)) continue; // a exclusão sempre vence
          const p = await getParticipant(codigo);
          if (p && nomeCombina(p.nome, buscaNome) && await podeVerParticipante(user, p)) achadosP.push(p);
        }
        const achadosI = [];
        for (const meta of (await arquivoBloqueadoPara(session, user)) ? [] : await curriculo.listarMetasImportados()) {
          const r = curriculo.resumoImportado(meta);
          if (r && nomeCombina(r.dados.nome, buscaNome)) achadosI.push(r);
        }
        if (!achadosP.length && !achadosI.length) {
          return send(404, { error: 'Nenhum participante ou currículo do Arquivo de Currículos com esse nome.' });
        }
        const ordemNome = (a, b) => String(a || '').localeCompare(String(b || ''), 'pt-BR');
        achadosP.sort((a, b) => ordemNome(a.nome, b.nome));
        achadosI.sort((a, b) => ordemNome((a.dados || {}).nome, (b.dados || {}).nome));
        return send(200, {
          ok: true,
          participantes: await anexarScoresBusca(achadosP.slice(0, 30).map((p) => ({ codigo: p.codigo, nome: p.nome || '', celular: p.celular || '' }))),
          importados: achadosI.slice(0, 30),
          truncado: achadosP.length > 30 || achadosI.length > 30,
        });
      }
      case 'buscarPorCargo': {
        // CONSULTA POR CARGO OU PROFISSÃO (pedido do Augusto em
        // 25 dez 2026, 23:05): casa o termo (sem acento, sem caixa,
        // parcial — valem todas as palavras) com a ÁREA e a VAGA dos
        // participantes e com o TEXTO dos currículos importados.
        // A separação por empresa da Central Digital (Fase 2) vale
        // aqui igual às outras buscas: participante invisível para o
        // recrutador NÃO aparece (podeVerParticipante). A busca só
        // RESOLVE — abrir o cartão é que registra a consulta, como
        // sempre. Listas de no máximo 30, como a busca por nome.
        const buscaCargo = textoChave(body.cargo || '');
        if (buscaCargo.length < 3) {
          return send(400, { error: 'Digite o cargo ou a profissão (pelo menos 3 letras) para buscar.' });
        }
        const achadosPCargo = [];
        const codigosCargo = await kvCmd(['SMEMBERS', 'panel:participants:index']);
        for (const codigo of codigosCargo) {
          if (await isTombstoned(codigo)) continue; // a exclusão sempre vence
          const p = await getParticipant(codigo);
          if (p && cargoCombina(p, buscaCargo) && await podeVerParticipante(user, p)) achadosPCargo.push(p);
        }
        const achadosICargo = [];
        for (const meta of (await arquivoBloqueadoPara(session, user)) ? [] : await curriculo.listarMetasImportados()) {
          const r = curriculo.resumoImportado(meta);
          if (r && cargoCombinaTexto(meta.textoBusca, buscaCargo)) achadosICargo.push(r);
        }
        if (!achadosPCargo.length && !achadosICargo.length) {
          return send(404, { error: 'Nenhum participante ou currículo do Arquivo de Currículos com esse cargo ou profissão.' });
        }
        const ordemNomeCargo = (a, b) => String(a || '').localeCompare(String(b || ''), 'pt-BR');
        achadosPCargo.sort((a, b) => ordemNomeCargo(a.nome, b.nome));
        achadosICargo.sort((a, b) => ordemNomeCargo((a.dados || {}).nome, (b.dados || {}).nome));
        return send(200, {
          ok: true,
          participantes: await anexarScoresBusca(achadosPCargo.slice(0, 30).map((p) => ({ codigo: p.codigo, nome: p.nome || '', celular: p.celular || '', area: p.area || '', vaga: p.vaga || '' }))),
          importados: achadosICargo.slice(0, 30),
          truncado: achadosPCargo.length > 30 || achadosICargo.length > 30,
        });
      }
      case 'toggleFolder': {
        const codigo = codigoAcao;
        const folder = String(body.folder || '');
        if (!FOLDERS.includes(folder)) return send(400, { error: 'Pasta inválida.' });
        if (await isTombstoned(codigo)) return send(404, { error: 'Participante não encontrado.' });
        const p = await getParticipant(codigo);
        if (!p) return send(404, { error: 'Participante não encontrado.' });
        const st = await loadState();
        st.folders[folder] = st.folders[folder] || [];
        const idx = st.folders[folder].indexOf(codigo);
        let saved;
        if (idx >= 0) { st.folders[folder].splice(idx, 1); saved = false; }
        else { st.folders[folder].push(codigo); saved = true; }
        if (folder === 'entrevista') {
          await withLock(`cross:${codigo}`, async () => {
            const cross = await getCross(codigo);
            cross.invites = (cross.invites || []).filter((i) => i.userId !== user.id);
            if (saved) {
              cross.invites.push({
                userId: user.id, nome: firstName(user.ident.nome), nomeFantasia: user.ident.nomeFantasia, ts: now(),
              });
            }
            await saveCross(codigo, cross);
          });
        }
        await logActivity(st, `${saved ? 'Salvou' : 'Removeu'} o código ${codigo} ${saved ? 'em' : 'de'} "${FOLDER_LABELS[folder]}".`);
        await saveState(st);
        return send(200, { ok: true, saved });
      }
      case 'registrarConsultaImportado': {
        if (await arquivoBloqueadoPara(session, user)) return send(403, { error: ERRO_ARQUIVO_MANUTENCAO, manutencao: true });
        // CONSULTA AUTOMÁTICA DO IMPORTADO (item 18): a tela chama esta
        // ação ao ABRIR o cartão completo do importado a partir da
        // pasta de importados ou de um resultado da busca por CEP (a
        // consulta pelo código já registra sozinha, no
        // lookupParticipant). Sem sessão válida nem identificação, nem
        // chega aqui (401/403 dos portões de sempre) — abertura sem
        // sessão NÃO registra nada. O importado não é avisado.
        const idImp = String(body.id || '');
        if (!/^imp-[a-z0-9]+-[a-z0-9]+$/i.test(idImp)) return send(400, { error: 'Identificador de currículo do Arquivo de Currículos inválido.' });
        let metaImp = await curriculo.lerMetaCurriculoImportado(idImp);
        if (!metaImp) return send(404, { error: 'Currículo do Arquivo de Currículos não encontrado.' });
        metaImp = await registrarVistaImportado(metaImp, user);
        const resumoImp = curriculo.resumoImportadoComVistas(metaImp);
        // SCORE DO CANDIDATO (Missão 2): abrir o cartão do importado
        // calcula (e grava na meta) na 1ª vez; depois vem da meta.
        const scImpCartao = await obterScoreImportado(metaImp, { calcular: true });
        if (scImpCartao) resumoImp.scoreCandidato = scImpCartao;
        // ETAPA 87: bloco de área do cartão do importado.
        resumoImp.areaInfo = montarAreaInfo(resumoImp.areaInteresse || resumoImp.areaVaga || '', scImpCartao);
        const st = await loadState();
        resumoImp.myFoldersImp = FOLDERS.filter((f) => (st.folders[f] || []).includes(resumoImp.codigo));
        // Item 25: abrir o cartão do importado também cruza com a
        // pasta 🔴 do grupo de quem abre (banner no cartão).
        const aImp = await getGroupAlert(grupoDoUsuario(user), resumoImp.codigo);
        const groupAlertImportado = groupAlertPublico(aImp, user);
        if (groupAlertImportado) {
          groupAlertImportado.podeRemover = alertaPodeRemover(aImp, user, session);
          resumoImp.alertaGrupo = true;
        }
        await logActivity(st, `Abriu o cartão do currículo do Arquivo de Currículos ${resumoImp.codigo}.`);
        await saveState(st);
        return send(200, { ok: true, curriculoImportado: resumoImp, groupAlertImportado });
      }
      case 'toggleFolderImportado': {
        if (await arquivoBloqueadoPara(session, user)) return send(403, { error: ERRO_ARQUIVO_MANUTENCAO, manutencao: true });
        // PASTAS EM TODO LUGAR (item 18): a pasta pessoal do recrutador
        // guarda a CHAVE do registro — para o importado, o código da
        // série IMP ("IMP-0049"), na MESMA lista st.folders[<pasta>]
        // dos participantes (a toggleFolder de sempre não muda; os
        // códigos de participante são só números e nunca colidem com
        // "IMP-..."). Aceita o id interno ("imp-...") ou o código IMP.
        // Pasta de importado NÃO gera convite (convite mora no cross do
        // participante) e o importado não é avisado de nada.
        const folder = String(body.folder || '');
        if (!FOLDERS.includes(folder)) return send(400, { error: 'Pasta inválida.' });
        let metaImp = null;
        const idImp = String(body.id || '');
        if (/^imp-[a-z0-9]+-[a-z0-9]+$/i.test(idImp)) {
          metaImp = await curriculo.lerMetaCurriculoImportado(idImp);
        } else {
          const codImp = codigoImpDeEntrada(body.codigoImp || body.codigo);
          if (codImp) metaImp = await curriculo.buscarImportadoPorCodigo(codImp);
        }
        if (!metaImp || !metaImp.codigo) return send(404, { error: 'Currículo do Arquivo de Currículos não encontrado.' });
        const chaveImp = String(metaImp.codigo);
        const st = await loadState();
        st.folders[folder] = st.folders[folder] || [];
        const idx = st.folders[folder].indexOf(chaveImp);
        let saved;
        if (idx >= 0) { st.folders[folder].splice(idx, 1); saved = false; }
        else { st.folders[folder].push(chaveImp); saved = true; }
        await logActivity(st, `${saved ? 'Salvou' : 'Removeu'} o currículo ${chaveImp} do Arquivo de Currículos ${saved ? 'em' : 'de'} "${FOLDER_LABELS[folder]}".`);
        await saveState(st);
        return send(200, {
          ok: true, saved, codigo: chaveImp,
          myFoldersImp: FOLDERS.filter((f) => (st.folders[f] || []).includes(chaveImp)),
        });
      }
      case 'listMyFolders': {
        const st = await loadState();
        const out = {};
        const grupoPastas = grupoDoUsuario(user);
        for (const f of FOLDERS) {
          const lista = [];
          for (const c of st.folders[f] || []) {
            // Importado (item 18): a chave da pasta é o código da série
            // IMP — resolve na coleção de importados e o cartão volta
            // no formato do resumo do importado (a tela reconhece pelo
            // campo origem). Importado excluído some da pasta sozinho:
            // sem meta, sem cartão (a menção fica no estado, inerte).
            if (/^IMP-\d+$/.test(c)) {
              const metaImpPasta = await curriculo.buscarImportadoPorCodigo(c);
              if (metaImpPasta) {
                const rImp = curriculo.resumoImportado(metaImpPasta);
                rImp.myFoldersImp = FOLDERS.filter((x) => (st.folders[x] || []).includes(c));
                lista.push(rImp);
              }
              continue;
            }
            if (await isTombstoned(c)) continue;
            const p = await getParticipant(c);
            if (p) {
              const cvMetaPasta = await curriculo.lerMetaCurriculo(c);
              // Quem só participou (item 11) não aparece nas pastas de
              // trabalho — a guarda no estado do recrutador NÃO é apagada:
              // se a pessoa enviar o currículo depois, o cartão volta a
              // aparecer na pasta sozinho (a regra é derivada dos dados).
              if (soParticipou(p, cvMetaPasta)) continue;
              const card = cardResumo(p);
              if (grupoPastas && (await getGroupAlert(grupoPastas, c))) card.alertaGrupo = true;
              if (grupoPastas && (await getGroupImportParaCodigo(grupoPastas, p.celular, c))) card.alertaImportado = true;
              if (cvMetaPasta && cvMetaPasta.triagem) {
                card.curriculoStatus = cvMetaPasta.triagem.status || '';
                card.curriculoRotulo = cvMetaPasta.triagem.rotulo || '';
                // ETAPA 94: tipos do excesso (CPF/RG/endereço) pro selo.
                card.excessoTipos = curriculo.tiposExcessoCandidato(cvMetaPasta.triagem);
              }
              card.reenvio = reenvioDaMeta(cvMetaPasta);
              // SCORE DO CANDIDATO (Missão 2, Etapa C): bolinha na
              // lista de pastas também (importados já trazem o campo
              // pelo resumoImportado).
              card.scoreCandidato = await obterScoreParticipante(c, p, cvMetaPasta, { calcular: true });
              lista.push(card);
            }
          }
          out[f] = lista;
        }
        return send(200, { ok: true, folders: out, labels: FOLDER_LABELS });
      }
      case 'saveNote': {
        const codigo = codigoAcao;
        const st = await loadState();
        st.notes[codigo] = String(body.texto || '').slice(0, 1000);
        await logActivity(st, `Salvou observação privada no código ${codigo}.`);
        await saveState(st);
        return send(200, { ok: true });
      }
      case 'setGroupAlert': {
        // ALERTA VERMELHO DO GRUPO (item 9 do cabeçalho): um alerta ativo
        // por (grupo, candidato). Registrar exige motivo da lista fechada;
        // alterar/remover, só quem registrou ou o admin — mesmo padrão de
        // trava da reserva e da contratação (409/403 nomeando o dono).
        // Item 25: o candidato pode ser o PARTICIPANTE (código numérico)
        // ou o currículo IMPORTADO (código da série IMP, resolvido no
        // portão) — é a mesma pasta 🔴 Candidatos em Alerta nos dois
        // cartões. E a REMOÇÃO ganha o nível diretoria desbloqueado
        // (alertaPodeRemover), sem afrouxar a alteração (409 de sempre).
        const codigo = codigoImpAcao || codigoAcao;
        let groupId = grupoDoUsuario(user);
        // O admin (Augusto) pode endereçar o grupo de uma empresa passando
        // a raiz do CNPJ — é a válvula para remover um alerta a pedido da
        // própria empresa. Recrutador comum NÃO tem esse desvio: o grupo
        // dele sai sempre da identificação dele.
        if (user.role === 'admin' && body.groupId && /^\d{8}$/.test(String(body.groupId))) {
          groupId = String(body.groupId);
        }
        if (!groupId) return send(400, { error: 'Sua identificação não tem CNPJ válido para o grupo.' });
        let p = null;
        let impMeta = null;
        if (codigoImpAcao) {
          impMeta = await curriculo.buscarImportadoPorCodigo(codigoImpAcao);
          if (!impMeta) return send(404, { error: 'Currículo do Arquivo de Currículos não encontrado.' });
        } else {
          if (await isTombstoned(codigo)) return send(404, { error: 'Participante não encontrado.' });
          p = await getParticipant(codigo);
          if (!p) return send(404, { error: 'Participante não encontrado.' });
        }
        const celPessoa = soDigitos(p ? p.celular : (impMeta.dados || {}).celular);
        const nomePessoa = p ? String(p.nome || '') : String((impMeta.dados || {}).nome || '');
        const resultado = await withLock(`galert:${groupId}:${codigo}`, async () => {
          const chave = `panel:galert:${groupId}:${codigo}`;
          const atual = await kvGetJson(chave, null);
          if (body.on) {
            const motivo = String(body.motivo || '');
            const texto = String(body.texto || '').trim().slice(0, 500);
            if (!ALERTA_MOTIVOS.includes(motivo)) return { status: 400, error: 'Escolha o motivo do alerta na lista.' };
            if (atual && atual.ativo && atual.registradoPor && atual.registradoPor.userId !== user.id && user.role !== 'admin') {
              const donoRotulo = atual.registradoPor.nomeFantasia
                ? `${atual.registradoPor.nome} · ${atual.registradoPor.nomeFantasia}`
                : (atual.registradoPor.nome || '');
              return { status: 409, error: `Já existe um alerta do grupo registrado por ${donoRotulo}. Só quem registrou (ou o Augusto, admin) pode alterar.` };
            }
            const alerta = {
              codigo, celular: celPessoa, nome: nomePessoa, groupId, ativo: true,
              motivo, texto,
              registradoPor: {
                userId: user.id, nome: firstName(user.ident.nome),
                nomeFantasia: user.ident.nomeFantasia, centroCusto: user.ident.centroCusto,
                cnpj: user.ident.cnpj,
              },
              ts: now(),
              historico: [...((atual && atual.historico) || []), { acao: atual && atual.ativo ? 'alterou' : 'registrou', userId: user.id, ts: now() }].slice(-20),
            };
            await kvSetJson(chave, alerta);
            await kvCmd(['SADD', `panel:galert:bycode:${codigo}`, groupId]);
            await kvCmd(['SADD', `panel:galert:index:${groupId}`, codigo]);
            if (alerta.celular) await kvSetJson(`panel:galertcel:${groupId}:${alerta.celular}`, { codigo });
            return { status: 200, alerta };
          }
          // Remover (desativar): só quem registrou, o admin ou o nível
          // diretoria desbloqueado (item 25). A remoção é SUAVE: o
          // registro fica com a trilha de quem removeu e quando —
          // alerta de "não contratar" não some sem deixar rastro.
          if (!atual || !atual.ativo) return { status: 404, error: 'Não há alerta do grupo ativo para esse código.' };
          if (atual.registradoPor && !alertaPodeRemover(atual, user, session)) {
            return { status: 403, error: 'Só quem registrou o alerta, o Augusto (admin) ou a diretoria pode remover.' };
          }
          atual.ativo = false;
          atual.removidoPor = { userId: user.id, nome: firstName(user.ident.nome), ts: now() };
          atual.historico = [...(atual.historico || []), { acao: 'removeu', userId: user.id, ts: now() }].slice(-20);
          await kvSetJson(chave, atual);
          await kvCmd(['SREM', `panel:galert:index:${groupId}`, codigo]);
          if (atual.celular) await kvCmd(['DEL', `panel:galertcel:${groupId}:${atual.celular}`]);
          return { status: 200, alerta: null };
        });
        if (resultado.status !== 200) return send(resultado.status, { error: resultado.error });
        const st = await loadState();
        // O histórico do recrutador registra a AÇÃO, nunca o conteúdo do
        // alerta (mesma regra de não guardar dado sensível no diálogo).
        await logActivity(st, body.on
          ? `Registrou ALERTA DO GRUPO no código ${codigo}.`
          : `Removeu o ALERTA DO GRUPO do código ${codigo}.`);
        await saveState(st);
        const gaResp = groupAlertPublico(resultado.alerta, user);
        if (gaResp) gaResp.podeRemover = alertaPodeRemover(resultado.alerta, user, session);
        return send(200, { ok: true, groupAlert: gaResp });
      }
      case 'listGroupAlerts': {
        // PASTA 🔴 CANDIDATOS EM ALERTA (item 25): a listagem da aba é
        // a leitura de tudo o que o grupo tem em alerta — os alertas
        // ATIVOS do item 9 (participantes e importados) + as entradas
        // dormentes da lista importada do grupo (item 10). A chave é
        // SEMPRE a do grupo de quem pede: admin pode endereçar outro
        // grupo pela raiz (mesma válvula do item 9); recrutador que
        // endereçar grupo alheio recebe 403 — outro grupo não vê nada,
        // nem a existência da lista.
        let groupId = grupoDoUsuario(user);
        if (user.role === 'admin' && body.groupId && /^\d{8}$/.test(String(body.groupId))) {
          groupId = String(body.groupId);
        }
        if (!groupId) return send(400, { error: 'Sua identificação não tem CNPJ válido para o grupo.' });
        if (user.role !== 'admin' && body.groupId && String(body.groupId) !== groupId) {
          return send(403, { error: 'Você só vê os alertas do seu grupo.' });
        }
        // Universo de códigos a conferir: o índice da aba + TODOS os
        // participantes e importados da base. A varredura existe para
        // os alertas registrados ANTES desta etapa (sem índice): cada
        // alerta achado fora do índice entra nele (a lista se cura).
        const codigos = new Set(await kvCmd(['SMEMBERS', `panel:galert:index:${groupId}`]));
        const partIds = await kvCmd(['SMEMBERS', 'panel:participants:index']);
        for (const c of partIds) codigos.add(String(c));
        const metasImp = await curriculo.listarMetasImportados();
        const impPorCodigo = new Map();
        for (const m of metasImp) {
          if (m && m.codigo) { impPorCodigo.set(m.codigo, m); codigos.add(m.codigo); }
        }
        const alertas = [];
        // ETAPA 86: a conferência dos alertas era um GET sequencial
        // por código do universo (participantes + TODOS os
        // importados) — com 60 mil importados a aba não respondia
        // (falha nº 3 da varredura de 29/12). Agora é leitura em
        // LOTE (MGET), com a mesma semântica do getGroupAlert
        // (só vale alerta ativo) e a mesma autocura do índice.
        const codigosArr = [...codigos];
        const alertasBrutos = await kvMGetPainel(codigosArr.map((c) => `panel:galert:${groupId}:${c}`));
        const sadds = [];
        for (let i = 0; i < codigosArr.length; i++) {
          const codigo = codigosArr[i];
          const bruto = parseJsonSeguro(alertasBrutos[i], null);
          const a = bruto && bruto.ativo ? bruto : null;
          if (!a) continue;
          sadds.push(kvCmd(['SADD', `panel:galert:index:${groupId}`, codigo]));
          const impMeta = impPorCodigo.get(codigo) || null;
          const part = impMeta ? null : await getParticipant(codigo);
          const pub = groupAlertPublico(a, user);
          alertas.push({
            codigo,
            tipo: impMeta ? 'importado' : 'participante',
            nome: (part && part.nome) || (impMeta && impMeta.dados && impMeta.dados.nome) || a.nome || '',
            celular: (part && soDigitos(part.celular)) || a.celular || (impMeta && impMeta.dados ? soDigitos(impMeta.dados.celular) : ''),
            motivo: pub.motivo, motivoLabel: pub.motivoLabel, texto: pub.texto,
            registradoPor: pub.registradoPor, ts: pub.ts,
            existeNaBase: Boolean(part || impMeta),
            impId: impMeta ? impMeta.id : null,
            meu: pub.meu,
            podeRemover: alertaPodeRemover(a, user, session),
          });
        }
        if (sadds.length) await Promise.all(sadds);
        alertas.sort((x, y) => String(y.ts).localeCompare(String(x.ts)));
        // Entradas dormentes da lista importada do grupo (item 10):
        // nome + celular da lista, quem importou e quando — e, quando
        // a pessoa já está na base, o código para abrir o cartão.
        const listaImportada = [];
        const lotes = await kvCmd(['SMEMBERS', `panel:gimport:index:${groupId}`]);
        const celsVistos = new Set();
        for (const lote of lotes) {
          const cels = await kvCmd(['SMEMBERS', `panel:gimportbatchcel:${groupId}:${lote}`]);
          for (const cel of cels) {
            if (celsVistos.has(cel)) continue;
            celsVistos.add(cel);
            const e = await getGroupImportEntry(groupId, cel);
            if (!e) continue;
            let codigo = null;
            let codigoImp = null;
            let impId = null;
            const parts = await participantesPorCelular(cel);
            if (parts.length) codigo = String(parts[0].codigo);
            // TRAVA DO ARQUIVO (30 dez 2026): a lista do grupo é do
            // grupo e continua visível; o que some, com a trava
            // ligada, é só o VÍNCULO com o registro do Arquivo
            // (codigoImp/impId) para a sessão sem o Arquivo liberado.
            const imps = (await arquivoBloqueadoPara(session, user)) ? [] : await importadosPorCelular(cel);
            if (imps.length) { codigoImp = imps[0].codigo; impId = imps[0].id; }
            listaImportada.push({
              nomeLista: e.nomeLista || '', celular: cel,
              importadoPor: e.importadoPor || null, ts: e.ts || '',
              batchId: e.batchId || lote, codigo, codigoImp, impId,
            });
          }
        }
        listaImportada.sort((x, y) => String(x.nomeLista).localeCompare(String(y.nomeLista)));
        return send(200, { ok: true, groupId, alertas, listaImportada, totalAlertas: alertas.length });
      }
      case 'addGroupObservation': {
        // OBSERVAÇÃO DO GRUPO (desempenho/experiência): visível para todo
        // o grupo, separada do alerta vermelho e da observação privada.
        const codigo = codigoAcao;
        const groupId = grupoDoUsuario(user);
        if (!groupId) return send(400, { error: 'Sua identificação não tem CNPJ válido para o grupo.' });
        if (await isTombstoned(codigo)) return send(404, { error: 'Participante não encontrado.' });
        const p = await getParticipant(codigo);
        if (!p) return send(404, { error: 'Participante não encontrado.' });
        const texto = String(body.texto || '').trim().slice(0, 1000);
        if (!texto) return send(400, { error: 'Escreva a observação.' });
        const tipoBruto = String(body.tipo || 'geral');
        const tipo = ['desempenho', 'experiencia', 'geral'].includes(tipoBruto) ? tipoBruto : 'geral';
        const dias = Number(body.diasExperiencia);
        const obs = await withLock(`gobs:${groupId}:${codigo}`, async () => {
          const lista = await getGroupObs(groupId, codigo);
          const item = {
            texto, tipo,
            diasExperiencia: tipo === 'experiencia' && Number.isFinite(dias) && dias > 0 ? Math.floor(dias) : null,
            registradoPor: {
              userId: user.id, nome: firstName(user.ident.nome),
              nomeFantasia: user.ident.nomeFantasia, centroCusto: user.ident.centroCusto,
            },
            ts: now(),
          };
          lista.push(item);
          await kvSetJson(`panel:gobs:${groupId}:${codigo}`, lista.slice(-200));
          await kvCmd(['SADD', `panel:galert:bycode:${codigo}`, groupId]);
          return item;
        });
        const st = await loadState();
        await logActivity(st, `Salvou observação do grupo no código ${codigo}.`);
        await saveState(st);
        return send(200, { ok: true, observacao: obs });
      }
      case 'addCandidateNote': {
        // RECADO AO CANDIDATO (ETAPA 64 — Fase 2C): a equipe escreve e
        // o CANDIDATO lê na Área dele ("✉️ Recados da equipe"). Não é
        // observação interna: é comunicação com a pessoa — linguagem
        // suave é regra do desenho (o aviso anti-promessa mora na
        // tela; aqui o servidor guarda texto, autor e histórico).
        // Escrever NÃO exige celular validado (a validação é do
        // candidato, para ELE abrir a Área e ler).
        const codigo = codigoAcao;
        if (await isTombstoned(codigo)) return send(404, { error: 'Participante não encontrado.' });
        const p = await getParticipant(codigo);
        if (!p) return send(404, { error: 'Participante não encontrado.' });
        if (!(await podeVerParticipante(user, p))) return send(404, { error: 'Participante não encontrado.' });
        const texto = String(body.texto || '').trim().slice(0, 1000);
        if (!texto) return send(400, { error: 'Escreva o recado.' });
        const recado = await withLock(`recados:${codigo}`, async () => {
          const lista = await getCandidateNotes(codigo);
          const item = {
            id: `rec-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`,
            texto,
            registradoPor: {
              userId: user.id, nome: firstName(user.ident.nome),
              nomeFantasia: user.ident.nomeFantasia, centroCusto: user.ident.centroCusto,
            },
            ts: now(),
            editadoEm: null,
            historico: [{ acao: 'escreveu', userId: user.id, ts: now() }],
          };
          lista.push(item);
          await kvSetJson(`panel:recados:${codigo}`, lista.slice(-200));
          return item;
        });
        const st = await loadState();
        await logActivity(st, `Escreveu um recado ao candidato do código ${codigo} (ele lê na Área dele).`);
        await saveState(st);
        return send(200, { ok: true, recado: recadoPublico(recado, user) });
      }
      case 'editCandidateNote': {
        // Editar recado: só quem ESCREVEU (ou o admin). O texto novo
        // substitui o antigo, editadoEm é marcado e a edição entra no
        // historico do registro + na atividade de quem editou.
        const codigo = codigoAcao;
        if (await isTombstoned(codigo)) return send(404, { error: 'Participante não encontrado.' });
        const p = await getParticipant(codigo);
        if (!p) return send(404, { error: 'Participante não encontrado.' });
        if (!(await podeVerParticipante(user, p))) return send(404, { error: 'Participante não encontrado.' });
        const recadoId = String(body.recadoId || '');
        if (!recadoId) return send(400, { error: 'Recado não identificado.' });
        const texto = String(body.texto || '').trim().slice(0, 1000);
        if (!texto) return send(400, { error: 'Escreva o recado.' });
        const resultado = await withLock(`recados:${codigo}`, async () => {
          const lista = await getCandidateNotes(codigo);
          const item = lista.find((r) => r.id === recadoId);
          if (!item) return { status: 404, error: 'Recado não encontrado.' };
          if (!(item.registradoPor && item.registradoPor.userId === user.id) && user.role !== 'admin') {
            const donoRotulo = item.registradoPor
              ? (item.registradoPor.nomeFantasia ? `${item.registradoPor.nome} · ${item.registradoPor.nomeFantasia}` : (item.registradoPor.nome || ''))
              : '';
            return { status: 403, error: `Só quem escreveu o recado pode editar${donoRotulo ? ` — este é de ${donoRotulo}` : ''}.` };
          }
          item.texto = texto;
          item.editadoEm = now();
          item.historico = [...(item.historico || []), { acao: 'editou', userId: user.id, ts: now() }].slice(-20);
          await kvSetJson(`panel:recados:${codigo}`, lista);
          return { status: 200, item };
        });
        if (resultado.status !== 200) return send(resultado.status, { error: resultado.error });
        const st = await loadState();
        await logActivity(st, `Editou um recado ao candidato do código ${codigo}.`);
        await saveState(st);
        return send(200, { ok: true, recado: recadoPublico(resultado.item, user) });
      }
      case 'removeCandidateNote': {
        // Apagar recado: quem escreveu, o admin ou o nível DIRETORIA
        // desbloqueado. Apagado some da Área de verdade (sai da lista);
        // o rastro fica na atividade de quem apagou.
        const codigo = codigoAcao;
        if (await isTombstoned(codigo)) return send(404, { error: 'Participante não encontrado.' });
        const p = await getParticipant(codigo);
        if (!p) return send(404, { error: 'Participante não encontrado.' });
        if (!(await podeVerParticipante(user, p))) return send(404, { error: 'Participante não encontrado.' });
        const recadoId = String(body.recadoId || '');
        if (!recadoId) return send(400, { error: 'Recado não identificado.' });
        const resultado = await withLock(`recados:${codigo}`, async () => {
          const lista = await getCandidateNotes(codigo);
          const item = lista.find((r) => r.id === recadoId);
          if (!item) return { status: 404, error: 'Recado não encontrado.' };
          const souAutor = Boolean(item.registradoPor && item.registradoPor.userId === user.id);
          if (!souAutor && user.role !== 'admin' && !diretoriaDesbloqueada(session, user)) {
            const donoRotulo = item.registradoPor
              ? (item.registradoPor.nomeFantasia ? `${item.registradoPor.nome} · ${item.registradoPor.nomeFantasia}` : (item.registradoPor.nome || ''))
              : '';
            return { status: 403, error: `Só quem escreveu o recado (ou a diretoria) pode apagar${donoRotulo ? ` — este é de ${donoRotulo}` : ''}.` };
          }
          await kvSetJson(`panel:recados:${codigo}`, lista.filter((r) => r.id !== recadoId));
          return { status: 200 };
        });
        if (resultado.status !== 200) return send(resultado.status, { error: resultado.error });
        const st = await loadState();
        await logActivity(st, `Apagou um recado ao candidato do código ${codigo}.`);
        await saveState(st);
        return send(200, { ok: true });
      }
      case 'importGroupList': {
        // IMPORTAÇÃO EM MASSA DA LISTA DO GRUPO (item 10), RE-GATE do
        // item 13: importar base/lista agora é poder do NÍVEL DIRETORIA
        // DESBLOQUEADO nesta sessão (antes era "só o admin"; a marca de
        // admin sozinha não basta mais). O arquivo chega ao Augusto por
        // canal seguro, ele extrai nome+celular (a extração do
        // PDF/planilha é fora da API) e importa endereçando o grupo pela
        // raiz do CNPJ da empresa. CPF nunca entra. A resposta é o
        // RELATÓRIO da importação: contagens + as linhas inválidas (só
        // elas voltam, para a empresa corrigir); a lista válida NÃO é
        // ecoada.
        if (!diretoriaDesbloqueada(session, user)) return send(403, { error: ERRO_DIRETORIA });
        const groupId = String(body.groupId || '');
        if (!/^\d{8}$/.test(groupId)) return send(400, { error: 'Informe a raiz do CNPJ do grupo (8 dígitos).' });
        const modo = body.modo === 'substituir' ? 'substituir' : 'adicionar';
        const linhas = Array.isArray(body.linhas) ? body.linhas : [];
        if (!linhas.length) return send(400, { error: 'Nenhuma linha para importar.' });
        if (linhas.length > IMPORT_MAX_LINHAS) return send(400, { error: `Arquivo grande demais: máximo de ${IMPORT_MAX_LINHAS} linhas por importação.` });
        const { validos, duplicados, invalidos } = processarLinhasImportacao(linhas);
        const batchId = `imp-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
        const resultado = await withLock(`gimport:${groupId}`, async () => {
          if (modo === 'substituir') {
            // Troca a lista inteira: apaga as entradas dos lotes antigos
            // do grupo e marca os lotes como substituídos (a trilha de
            // contagens dos lotes antigos fica, os números saem).
            const lotesAntigos = await kvCmd(['SMEMBERS', `panel:gimport:index:${groupId}`]);
            for (const loteAntigo of lotesAntigos) {
              const cels = await kvCmd(['SMEMBERS', `panel:gimportbatchcel:${groupId}:${loteAntigo}`]);
              for (const cel of cels) await apagarEntradaImportada(groupId, cel);
              await kvCmd(['DEL', `panel:gimportbatchcel:${groupId}:${loteAntigo}`]);
              const regAntigo = await kvGetJson(`panel:gimportbatch:${groupId}:${loteAntigo}`, null);
              if (regAntigo) {
                regAntigo.ativo = false;
                regAntigo.substituidoPor = batchId;
                regAntigo.substituidoEm = now();
                await kvSetJson(`panel:gimportbatch:${groupId}:${loteAntigo}`, regAntigo);
              }
            }
          }
          let importados = 0;
          let jaExistiam = 0;
          for (const v of validos) {
            const chave = `panel:gimport:${groupId}:${v.celular}`;
            const existente = await kvGetJson(chave, null);
            if (existente && existente.ativo) {
              // Número já estava na lista: atualiza nome e lote (a
              // entrada passa a pertencer ao lote novo, para a retirada
              // por lote continuar exata).
              if (existente.batchId && existente.batchId !== batchId) {
                await kvCmd(['SREM', `panel:gimportbatchcel:${groupId}:${existente.batchId}`, v.celular]);
              }
              existente.nomeLista = v.nomeLista;
              existente.batchId = batchId;
              existente.atualizadoEm = now();
              await kvSetJson(chave, existente);
              jaExistiam++;
            } else {
              await kvSetJson(chave, {
                celular: v.celular, nomeLista: v.nomeLista, groupId, batchId,
                origem: 'importada',
                importadoPor: { userId: user.id, nome: firstName(user.ident.nome) },
                ts: now(), ativo: true, descartes: [],
              });
              importados++;
            }
            await kvCmd(['SADD', `panel:gimportbatchcel:${groupId}:${batchId}`, v.celular]);
            await kvCmd(['SADD', `panel:gimport:bycel:${v.celular}`, groupId]);
          }
          const totais = {
            linhas: linhas.length, importados, jaExistiam, duplicados,
            invalidos: invalidos.length,
          };
          await kvSetJson(`panel:gimportbatch:${groupId}:${batchId}`, {
            batchId, groupId,
            arquivoNome: String(body.arquivoNome || '').slice(0, 200),
            modo,
            importadoPor: { userId: user.id, nome: firstName(user.ident.nome) },
            ts: now(), totais, ativo: true,
          });
          await kvCmd(['SADD', `panel:gimport:index:${groupId}`, batchId]);
          return totais;
        });
        const st = await loadState();
        // Histórico registra a AÇÃO e as contagens — nunca nomes/números.
        await logActivity(st, `Importou lista do grupo ${groupId} (${resultado.importados} novos, ${resultado.jaExistiam} já existiam, ${resultado.invalidos} inválidos).`);
        await saveState(st);
        return send(200, { ok: true, batchId, totais: resultado, invalidos });
      }
      case 'removeGroupImportBatch': {
        // Retirada de um lote a pedido da empresa (retenção sob controle
        // dela): apaga as entradas daquele lote e marca o lote removido.
        // É uma EXCLUSÃO — pelo item 13, exige o nível diretoria
        // desbloqueado nesta sessão.
        if (!diretoriaDesbloqueada(session, user)) return send(403, { error: ERRO_DIRETORIA });
        const groupId = String(body.groupId || '');
        const batchId = String(body.batchId || '');
        if (!/^\d{8}$/.test(groupId) || !batchId) return send(400, { error: 'Informe o grupo (raiz do CNPJ) e o lote.' });
        const reg = await kvGetJson(`panel:gimportbatch:${groupId}:${batchId}`, null);
        if (!reg) return send(404, { error: 'Lote não encontrado.' });
        const removidos = await withLock(`gimport:${groupId}`, async () => {
          const cels = await kvCmd(['SMEMBERS', `panel:gimportbatchcel:${groupId}:${batchId}`]);
          let n = 0;
          for (const cel of cels) {
            const e = await kvGetJson(`panel:gimport:${groupId}:${cel}`, null);
            if (e && e.batchId === batchId) { await apagarEntradaImportada(groupId, cel); n++; }
          }
          await kvCmd(['DEL', `panel:gimportbatchcel:${groupId}:${batchId}`]);
          reg.ativo = false;
          reg.removidoPor = { userId: user.id, ts: now() };
          reg.removidos = n;
          await kvSetJson(`panel:gimportbatch:${groupId}:${batchId}`, reg);
          return n;
        });
        const st = await loadState();
        await logActivity(st, `Retirou o lote ${batchId} da lista do grupo ${groupId} (${removidos} números).`);
        await saveState(st);
        return send(200, { ok: true, removidos });
      }
      case 'listGroupImportBatches': {
        // Metadados dos lotes (contagens) — NUNCA nomes nem números.
        // Admin vê qualquer grupo; usuário do grupo vê só o grupo dele.
        let groupId = grupoDoUsuario(user);
        if (user.role === 'admin' && body.groupId && /^\d{8}$/.test(String(body.groupId))) groupId = String(body.groupId);
        if (!groupId) return send(400, { error: 'Sua identificação não tem CNPJ válido para o grupo.' });
        if (user.role !== 'admin' && body.groupId && String(body.groupId) !== groupId) {
          return send(403, { error: 'Você só vê os lotes do seu grupo.' });
        }
        const ids = await kvCmd(['SMEMBERS', `panel:gimport:index:${groupId}`]);
        const lotes = [];
        for (const id of ids) {
          const reg = await kvGetJson(`panel:gimportbatch:${groupId}:${id}`, null);
          if (reg) lotes.push({
            batchId: reg.batchId, arquivoNome: reg.arquivoNome || '', modo: reg.modo || 'adicionar',
            ts: reg.ts || '', totais: reg.totais || {}, ativo: Boolean(reg.ativo),
          });
        }
        lotes.sort((a, b) => String(b.ts).localeCompare(String(a.ts)));
        return send(200, { ok: true, groupId, lotes });
      }
      case 'dismissImportAlert': {
        // "NÃO É ESTA PESSOA" (número reciclado): o recrutador do grupo
        // confere o nome da lista x nome do candidato e descarta o aviso
        // para ESTE código. A entrada continua na lista (o número pode
        // aparecer de novo com a pessoa certa); o descarte fica
        // registrado na entrada, com quem descartou e quando.
        const codigo = codigoAcao;
        const groupId = grupoDoUsuario(user);
        if (!groupId) return send(400, { error: 'Sua identificação não tem CNPJ válido para o grupo.' });
        if (await isTombstoned(codigo)) return send(404, { error: 'Participante não encontrado.' });
        const p = await getParticipant(codigo);
        if (!p) return send(404, { error: 'Participante não encontrado.' });
        const cel = soDigitos(p.celular);
        const entrada = await getGroupImportEntry(groupId, cel);
        if (!entrada) return send(404, { error: 'Não há aviso de lista importada para este participante.' });
        await withLock(`gimport:${groupId}:${cel}`, async () => {
          const atual = await kvGetJson(`panel:gimport:${groupId}:${cel}`, null);
          if (!atual) return;
          atual.descartes = Array.isArray(atual.descartes) ? atual.descartes : [];
          if (!atual.descartes.some((d) => d.codigo === codigo)) {
            atual.descartes.push({ codigo, userId: user.id, ts: now() });
            atual.descartes = atual.descartes.slice(-50);
          }
          await kvSetJson(`panel:gimport:${groupId}:${cel}`, atual);
        });
        const st = await loadState();
        await logActivity(st, `Descartou aviso de lista importada no código ${codigo} (não é a mesma pessoa).`);
        await saveState(st);
        return send(200, { ok: true });
      }
      case 'setReservation': {
        const codigo = codigoAcao;
        if (await isTombstoned(codigo)) return send(404, { error: 'Participante não encontrado.' });
        const p = await getParticipant(codigo);
        if (!p) return send(404, { error: 'Participante não encontrado.' });
        // A checagem e a escrita acontecem dentro da trava do código: duas
        // reservas simultâneas no mesmo candidato não se atropelam.
        const resultado = await withLock(`cross:${codigo}`, async () => {
          const cross = await getCross(codigo);
          const donoId = cross.reservation || null;
          // Nome público de quem detém a reserva (1º nome + nome fantasia da
          // identificação salva), para nomear na recusa: "Danilo · Empresa X".
          const dono = donoId ? await getUser(donoId) : null;
          const donoNome = dono && dono.ident ? firstName(dono.ident.nome) : (dono ? dono.label : '');
          const donoFantasia = dono && dono.ident ? dono.ident.nomeFantasia : '';
          const donoRotulo = donoFantasia ? `${donoNome} · ${donoFantasia}` : donoNome;
          if (body.on) {
            // TRAVA DA RESERVA: candidato já reservado por OUTRO não pode ser
            // roubado em silêncio — recusa nomeando quem detém a reserva.
            if (donoId && donoId !== user.id) {
              return { status: 409, error: `Candidato já reservado para ${donoRotulo}. Só quem reservou (ou o Augusto, admin) pode liberar.` };
            }
            cross.reservation = user.id;
          } else {
            if (!donoId) return { status: 404, error: 'Esse candidato não está reservado.' };
            // Liberar: só quem reservou OU o admin (Augusto). A liberação apaga
            // a reserva e o candidato volta à base normal.
            if (donoId !== user.id && user.role !== 'admin') {
              return { status: 403, error: `Só quem reservou pode liberar esta reserva — ela é de ${donoRotulo}.` };
            }
            cross.reservation = null;
          }
          await saveCross(codigo, cross);
          return { status: 200, donoId, donoRotulo };
        });
        if (resultado.status !== 200) return send(resultado.status, { error: resultado.error });
        const st = await loadState();
        await logActivity(st, body.on
          ? `Reservou o código ${codigo} para o seu departamento.`
          : (resultado.donoId !== user.id
            ? `Liberou a reserva do código ${codigo} (era de ${resultado.donoRotulo}).`
            : `Liberou a reserva do código ${codigo}.`));
        await saveState(st);
        return send(200, { ok: true });
      }
      case 'registerHiring': {
        const codigo = codigoAcao;
        const hiring = {
          regime: String(body.regime || '').trim(),
          unidade: String(body.unidade || '').trim(),
          equipe: String(body.equipe || '').trim(),
          setor: String(body.setor || '').trim(),
          // Amarração com o cadastro do grupo (pedido das empresas, 21 dez
          // 2026): CNPJ da unidade que contratou e centro de custo. Sem
          // envio explícito, valem os da identificação de quem registra.
          cnpj: String(body.cnpj || user.ident.cnpj || '').replace(/\D/g, ''),
          centroCusto: String(body.centroCusto || user.ident.centroCusto || '').trim(),
        };
        if (!REGIMES_CONTRATACAO.includes(hiring.regime) || !hiring.unidade || !hiring.equipe || !hiring.setor) {
          return send(400, { error: 'Preencha o regime de contratação, unidade, equipe e setor/cargo.' });
        }
        // Se a unidade estiver no cadastro do grupo com regime padrão
        // (ex.: empresa que só contrata PJ), o padrão fica registrado
        // junto, como fotografia — o regime EFETIVO continua sendo o do
        // formulário (quem registra pode registrar diferente do padrão).
        const grupoContratacao = grupoDoUsuario(user);
        if (grupoContratacao) {
          const greg = await getGroup(grupoContratacao);
          const un = (greg.unidades || []).find((u) => u.cnpj === hiring.cnpj && u.centroCusto === hiring.centroCusto);
          if (un && un.regimePadrao) hiring.regimePadraoUnidade = un.regimePadrao;
        }
        // Checagem e escrita dentro da trava do código (mesmo padrão da
        // reserva): duas contratações simultâneas não se atropelam.
        const gravado = await withLock(`cross:${codigo}`, async () => {
          const cross = await getCross(codigo);
          const atual = cross.hiring || null;
          // TRAVA DA CONTRATAÇÃO: já registrada por OUTRO recrutador, não
          // pode ser sobrescrita — recusa 409 nomeando quem registrou.
          // Só o próprio registrador, ou o admin (Augusto), pode alterar.
          if (atual && atual.userId !== user.id && user.role !== 'admin') {
            const dono = await getUser(atual.userId);
            const donoNome = atual.nome || (dono && dono.ident ? firstName(dono.ident.nome) : (dono ? dono.label : ''));
            const donoFantasia = atual.nomeFantasia || (dono && dono.ident ? dono.ident.nomeFantasia : '');
            const donoRotulo = donoFantasia ? `${donoNome} · ${donoFantasia}` : donoNome;
            return { recusado: `Contratação já registrada por ${donoRotulo}. Só quem registrou (ou o Augusto, admin) pode alterar.` };
          }
          cross.hiring = {
            ...hiring, userId: user.id, nome: firstName(user.ident.nome),
            nomeFantasia: user.ident.nomeFantasia, ts: now(),
          };
          await saveCross(codigo, cross);
          return { hiring: cross.hiring };
        });
        if (gravado.recusado) return send(409, { error: gravado.recusado });
        const st = await loadState();
        await logActivity(st, `Registrou contratação do código ${codigo} (${hiring.regime}).`);
        await saveState(st);
        return send(200, { ok: true, hiring: gravado.hiring });
      }
      case 'removeHiring': {
        const codigo = codigoAcao;
        const resultado = await withLock(`cross:${codigo}`, async () => {
          const cross = await getCross(codigo);
          const h = cross.hiring;
          if (!h) return { status: 404, error: 'Não há contratação registrada para esse código.' };
          // Desfazer segue a mesma trava: só quem registrou, ou o admin.
          if (h.userId !== user.id && user.role !== 'admin') return { status: 403, error: 'Só quem registrou a contratação (ou o Augusto, admin) pode desfazer.' };
          cross.hiring = null;
          await saveCross(codigo, cross);
          return { status: 200 };
        });
        if (resultado.status !== 200) return send(resultado.status, { error: resultado.error });
        const st = await loadState();
        await logActivity(st, `Desfez o registro de contratação do código ${codigo}.`);
        await saveState(st);
        return send(200, { ok: true });
      }
      case 'registerNaoContratacao': {
        // NÃO CONTRATOU (item 17): o desfecho negativo do processo ganha
        // registro próprio, com os MOTIVOS, no mesmo fluxo do cartão. A
        // trava é a mesma do registro de contratação: já registrado por
        // OUTRO recrutador, não pode ser sobrescrito (409 nomeando quem
        // registrou); só o próprio registrador, ou o admin, altera.
        // Registrar NÃO exige nível diretoria — é ato comum do
        // recrutador, como consultar, reservar e registrar contratação.
        // O ALERTA DO GRUPO, quando o recrutador decide registrar junto,
        // é a ação setGroupAlert de sempre, chamada pela tela a partir
        // deste mesmo bloco — aqui não nasce nenhuma regra nova.
        const codigo = codigoAcao;
        const motivos = String(body.motivos || '').trim().slice(0, 1000);
        if (!motivos) return send(400, { error: 'Escreva os motivos da não contratação.' });
        if (await isTombstoned(codigo)) return send(404, { error: 'Participante não encontrado.' });
        const p = await getParticipant(codigo);
        if (!p) return send(404, { error: 'Participante não encontrado.' });
        const gravado = await withLock(`cross:${codigo}`, async () => {
          const cross = await getCross(codigo);
          const atual = cross.naoContratacao || null;
          if (atual && atual.userId !== user.id && user.role !== 'admin') {
            const dono = await getUser(atual.userId);
            const donoNome = atual.nome || (dono && dono.ident ? firstName(dono.ident.nome) : (dono ? dono.label : ''));
            const donoFantasia = atual.nomeFantasia || (dono && dono.ident ? dono.ident.nomeFantasia : '');
            const donoRotulo = donoFantasia ? `${donoNome} · ${donoFantasia}` : donoNome;
            return { recusado: `Não contratação já registrada por ${donoRotulo}. Só quem registrou (ou o Augusto, admin) pode alterar.` };
          }
          cross.naoContratacao = {
            motivos, userId: user.id, nome: firstName(user.ident.nome),
            nomeFantasia: user.ident.nomeFantasia, ts: now(),
          };
          await saveCross(codigo, cross);
          return { naoContratacao: cross.naoContratacao };
        });
        if (gravado.recusado) return send(409, { error: gravado.recusado });
        const st = await loadState();
        // O histórico registra a AÇÃO, nunca o conteúdo dos motivos
        // (mesma regra do alerta do grupo: sem dado sensível no log).
        await logActivity(st, `Registrou NÃO contratação do código ${codigo} (com motivos).`);
        await saveState(st);
        return send(200, { ok: true, naoContratacao: gravado.naoContratacao });
      }
      case 'removeNaoContratacao': {
        // Desfazer a não contratação segue a mesma trava do registro:
        // só quem registrou, ou o admin (Augusto).
        const codigo = codigoAcao;
        const resultado = await withLock(`cross:${codigo}`, async () => {
          const cross = await getCross(codigo);
          const nc = cross.naoContratacao || null;
          if (!nc) return { status: 404, error: 'Não há não contratação registrada para esse código.' };
          if (nc.userId !== user.id && user.role !== 'admin') return { status: 403, error: 'Só quem registrou a não contratação (ou o Augusto, admin) pode desfazer.' };
          cross.naoContratacao = null;
          await saveCross(codigo, cross);
          return { status: 200 };
        });
        if (resultado.status !== 200) return send(resultado.status, { error: resultado.error });
        const st = await loadState();
        await logActivity(st, `Desfez o registro de não contratação do código ${codigo}.`);
        await saveState(st);
        return send(200, { ok: true });
      }
      case 'registrarDesfechoEntrevista': {
        // DESFECHO DA ENTREVISTA (pedido do Augusto, 27 dez 2026): o
        // convite (cross.invites) só dizia QUEM convidou e QUANDO —
        // faltava o que ACONTECEU na entrevista: o candidato
        // COMPARECEU, NÃO COMPARECEU ou a entrevista foi REMARCADA.
        // O desfecho é um registro NOVO e permanente em
        // cross.entrevistaDesfechos (lista, teto 50) — NÃO mexe no
        // convite nem nas pastas: quem abre o cartão enxerga o
        // histórico cruzado completo, candidatura após candidatura,
        // inclusive quando o candidato se candidata de novo meses
        // depois (mesmo celular = mesmo código = mesmo cross).
        // Quem registra: quem CONVIDOU (tem convite próprio no cross),
        // quem já registrou desfecho neste candidato (a continuidade
        // do histórico: remarcou hoje, compareceu na data nova) ou o
        // admin (Augusto). Sem convite e sem desfecho nenhum, não há
        // entrevista para dar desfecho: 400. Motivo/observação curto e OPCIONAL
        // (ex.: "não viu a mensagem") — os dois motivos comuns do não
        // comparecimento, lembrados pelo Augusto, são o candidato não
        // ter visto a mensagem ou ela nem ter chegado. A separação por
        // empresa é a de sempre: candidato invisível para o usuário =
        // 404, sem vazar existência. Nada disto aparece na Área do
        // Participante (o desfecho é registro interno do cruzamento).
        const codigo = codigoAcao;
        const desfecho = String(body.desfecho || '');
        const DESFECHOS_ENTREVISTA = ['compareceu', 'nao-compareceu', 'remarcou'];
        if (!DESFECHOS_ENTREVISTA.includes(desfecho)) return send(400, { error: 'Escolha o desfecho da entrevista: compareceu, não compareceu ou remarcou.' });
        const obs = String(body.obs || '').trim().slice(0, 300);
        if (await isTombstoned(codigo)) return send(404, { error: 'Participante não encontrado.' });
        const p = await getParticipant(codigo);
        if (!p) return send(404, { error: 'Participante não encontrado.' });
        if (!(await podeVerParticipante(user, p))) return send(404, { error: 'Participante não encontrado.' });
        const gravado = await withLock(`cross:${codigo}`, async () => {
          const cross = await getCross(codigo);
          const convites = cross.invites || [];
          const anteriores = cross.entrevistaDesfechos || [];
          if (!convites.length && !anteriores.length) return { recusado: 400, error: 'Este candidato ainda não foi convidado para entrevista.' };
          const meuConvite = convites.some((i) => i.userId === user.id);
          const meuDesfecho = anteriores.some((d) => d.userId === user.id);
          if (!meuConvite && !meuDesfecho && user.role !== 'admin') {
            return { recusado: 403, error: 'O desfecho é registrado por quem convidou este candidato (ou pelo Augusto, admin).' };
          }
          cross.entrevistaDesfechos = cross.entrevistaDesfechos || [];
          const registro = {
            desfecho, obs, userId: user.id, nome: firstName(user.ident.nome),
            nomeFantasia: user.ident.nomeFantasia, ts: now(),
          };
          cross.entrevistaDesfechos.push(registro);
          cross.entrevistaDesfechos = cross.entrevistaDesfechos.slice(-50);
          await saveCross(codigo, cross);
          return { registro };
        });
        if (gravado.recusado) return send(gravado.recusado, { error: gravado.error });
        const st = await loadState();
        // O diário registra a AÇÃO e o tipo do desfecho — nunca o
        // conteúdo da observação (mesma regra da não contratação).
        const ROTULOS_DESFECHO = { compareceu: 'compareceu', 'nao-compareceu': 'NÃO compareceu', remarcou: 'remarcou' };
        await logActivity(st, `Registrou desfecho de entrevista do código ${codigo} (${ROTULOS_DESFECHO[desfecho]}).`);
        await saveState(st);
        return send(200, { ok: true, desfecho: gravado.registro });
      }
      case 'removerDesfechoEntrevista': {
        // Desfazer um desfecho de entrevista: só quem registrou, ou o
        // admin (Augusto) — a mesma trava dos registros de
        // contratação e de não contratação.
        const codigo = codigoAcao;
        const tsAlvo = String(body.ts || '');
        if (!tsAlvo) return send(400, { error: 'Desfecho não identificado.' });
        if (await isTombstoned(codigo)) return send(404, { error: 'Participante não encontrado.' });
        const p = await getParticipant(codigo);
        if (!p) return send(404, { error: 'Participante não encontrado.' });
        if (!(await podeVerParticipante(user, p))) return send(404, { error: 'Participante não encontrado.' });
        const resultado = await withLock(`cross:${codigo}`, async () => {
          const cross = await getCross(codigo);
          const lista = cross.entrevistaDesfechos || [];
          const alvo = lista.find((d) => String(d.ts) === tsAlvo);
          if (!alvo) return { status: 404, error: 'Desfecho não encontrado para esse código.' };
          if (alvo.userId !== user.id && user.role !== 'admin') return { status: 403, error: 'Só quem registrou o desfecho (ou o Augusto, admin) pode desfazer.' };
          cross.entrevistaDesfechos = lista.filter((d) => d !== alvo);
          await saveCross(codigo, cross);
          return { status: 200 };
        });
        if (resultado.status !== 200) return send(resultado.status, { error: resultado.error });
        const st = await loadState();
        await logActivity(st, `Desfez um registro de desfecho de entrevista do código ${codigo}.`);
        await saveState(st);
        return send(200, { ok: true });
      }
      case 'anexarDocumentoContratacao': {
        // DOCUMENTO DA CONTRATAÇÃO (item 18) — aba "📄 Contratos para
        // Assinar": anexa um arquivo à pasta da contratação DESTE
        // participante. Exige contratação registrada (a pasta é DA
        // contratação); categoria SÓ da lista fechada; o arquivo passa
        // pela MESMA validação dos currículos (formato pelos bytes +
        // tamanho), com teto de páginas próprio de documento (30).
        const codigo = codigoAcao;
        if (await isTombstoned(codigo)) return send(404, { error: 'Participante não encontrado.' });
        const p = await getParticipant(codigo);
        if (!p) return send(404, { error: 'Participante não encontrado.' });
        const categoria = String(body.categoria || '');
        if (!CATEGORIAS_DOCUMENTO.includes(categoria)) {
          return send(400, { error: 'Escolha a categoria do documento na lista (contrato, termos, tabela, modelo…).' });
        }
        const cross = await getCross(codigo);
        if (!cross.hiring) {
          return send(400, { error: 'Este participante ainda não tem contratação registrada: os documentos ficam na pasta da contratação. Registre a contratação primeiro.' });
        }
        const nomeArquivo = String(body.nomeArquivo || 'documento').slice(0, 120);
        const b64 = String(body.arquivoBase64 || '').replace(/^data:[^,]*,/, '').replace(/\s/g, '');
        let buf = Buffer.alloc(0);
        if (b64) { try { buf = Buffer.from(b64, 'base64'); } catch { buf = Buffer.alloc(0); } }
        if (!buf.length) return send(400, { error: 'Nenhum arquivo chegou. Escolha o documento e tente de novo.' });
        const v = curriculo.validarDocumento(buf, nomeArquivo);
        if (!v.ok) {
          const mensagens = {
            formato: 'Formato não aceito aqui. Anexe PDF, Word (DOC ou DOCX) ou foto do documento (JPG ou PNG).',
            tamanho: `Arquivo maior que ${Math.floor(curriculo.MAX_BYTES / (1024 * 1024))} MB — o limite por documento é o mesmo dos currículos.`,
            paginas: `Este documento tem ${v.paginas} páginas — o limite é ${curriculo.MAX_PAGINAS_DOCUMENTO} páginas por documento.`,
          };
          return send(400, { error: mensagens[v.erro] || 'Documento não aceito.' });
        }
        const docId = `doc-${Date.now().toString(36)}-${crypto.randomBytes(5).toString('hex')}`;
        const meta = await curriculo.salvarDocumentoContratacao(codigo, docId, buf, {
          nomeArquivo, categoria, tipo: v.tipo, tamanhoBytes: v.tamanhoBytes, paginas: v.paginas,
          anexadoPor: {
            userId: user.id, nome: firstName(user.ident.nome),
            nomeFantasia: user.ident.nomeFantasia, centroCusto: user.ident.centroCusto,
          },
        });
        const st = await loadState();
        // Histórico registra a AÇÃO e a categoria — nunca o nome do
        // candidato nem o do arquivo (mesma regra LGPD das outras ações).
        await logActivity(st, `Anexou documento (${categoria}) à contratação do código ${codigo}.`);
        await saveState(st);
        return send(200, { ok: true, documento: curriculo.resumoDocumento(meta) });
      }
      case 'listarDocumentosContratacao': {
        // Lista os documentos da contratação do participante (só
        // metadados — o arquivo sai pelo GET com sessão). Sem
        // contratação registrada, a lista volta vazia com a marca.
        const codigo = codigoAcao;
        if (await isTombstoned(codigo)) return send(404, { error: 'Participante não encontrado.' });
        const p = await getParticipant(codigo);
        if (!p) return send(404, { error: 'Participante não encontrado.' });
        const cross = await getCross(codigo);
        const metas = await curriculo.listarDocumentosDoParticipante(codigo);
        return send(200, {
          ok: true,
          temContratacao: Boolean(cross.hiring),
          documentos: metas.map((m) => curriculo.resumoDocumento(m)),
        });
      }
      case 'listarModelosContrato': {
        // BIBLIOTECA DE MODELOS da aba "📄 Contratos para Assinar":
        // todo documento anexado com a categoria "Modelo de contrato"
        // (em qualquer contratação) aparece aqui para TODOS os
        // recrutadores logados — é a biblioteca de modelos do Augusto.
        const metas = await curriculo.listarMetasModelos();
        const modelos = [];
        for (const m of metas) {
          if (await isTombstoned(m.codigo)) continue;
          modelos.push(curriculo.resumoDocumento(m));
        }
        return send(200, { ok: true, modelos });
      }
      case 'excluirDocumentoContratacao': {
        // EXCLUIR DOCUMENTO DA CONTRATAÇÃO (item 18): poder do NÍVEL
        // DIRETORIA desbloqueado, como toda exclusão do painel — sem o
        // desbloqueio, 403 mesmo com sessão válida.
        if (!diretoriaDesbloqueada(session, user)) return send(403, { error: ERRO_DIRETORIA });
        const codigo = codigoAcao;
        const docId = String(body.docId || '');
        if (!/^doc-[a-z0-9]+-[a-z0-9]+$/i.test(docId)) return send(400, { error: 'Identificador de documento inválido.' });
        const apagou = await curriculo.apagarDocumentoContratacao(codigo, docId);
        if (!apagou) return send(404, { error: 'Documento não encontrado.' });
        const st = await loadState();
        await logActivity(st, `Excluiu um documento da contratação do código ${codigo} (nível diretoria).`);
        await saveState(st);
        return send(200, { ok: true });
      }
      case 'excluirParticipante': {
        // EXCLUSÃO DEFINITIVA DE PARTICIPANTE PELO PAINEL (item 13):
        // poder do nível diretoria desbloqueado. Apaga TUDO do código
        // (ficha, participações, currículo, cruzamento, alertas e
        // observações de grupo, entradas importadas do celular, menções
        // nas pastas/notas/históricos) e grava as lápides — a
        // sincronização nunca ressuscita. Sem volta.
        if (!diretoriaDesbloqueada(session, user)) return send(403, { error: ERRO_DIRETORIA });
        const codigo = codigoAcao;
        if (await isTombstoned(codigo)) return send(404, { error: 'Participante não encontrado.' });
        const p = await getParticipant(codigo);
        if (!p) return send(404, { error: 'Participante não encontrado.' });
        const resumo = await excluirParticipanteDefinitivo(p, 'exclusao-pelo-painel-nivel-diretoria');
        const st = await loadState();
        await logActivity(st, `Excluiu definitivamente o participante do código ${codigo} (nível diretoria).`);
        await saveState(st);
        return send(200, { ok: true, resumo });
      }
      case 'corrigirGrafiaNomeDono': {
        // CORREÇÃO DA GRAFIA DO NOME DO AUGUSTO NOS REGISTROS QUE O
        // CANDIDATO LÊ (30 dez 2026, complemento dele: "para não
        // aparecer para o candidato 'luis' minúsculo"): a Área do
        // Participante monta o "quem viu" e os recados a partir dos
        // snapshots GRAVADOS (cross.consultations e panel:recados) —
        // a normalização de exibição do painel não alcança lá. Esta
        // ação (só o Augusto admin, com a diretoria desbloqueada)
        // varre os participantes e regrava SÓ os snapshots da conta
        // dele cujo nome é o MESMO nome com a caixa diferente, usando
        // a grafia da identificação atual. Idempotente: rodar de novo
        // não encontra mais nada. Nenhum outro autor é tocado, nenhum
        // outro campo muda.
        if (user.role !== 'admin' || user.id !== ID_DONO) return send(403, { error: 'Só o Augusto (admin).' });
        if (!diretoriaDesbloqueada(session, user)) return send(403, { error: ERRO_DIRETORIA });
        const donoReg = await getUser(ID_DONO);
        const alvoNome = donoReg && donoReg.ident ? firstName(donoReg.ident.nome) : '';
        if (!alvoNome) return send(400, { error: 'Identificação do Augusto não encontrada.' });
        const ehVariante = (n) => typeof n === 'string' && n.trim() !== ''
          && n !== alvoNome
          && n.trim().toLocaleLowerCase('pt-BR') === alvoNome.toLocaleLowerCase('pt-BR');
        let consultasCorrigidas = 0;
        let recadosCorrigidos = 0;
        let participantesVistos = 0;
        const codigosDono = (await kvCmd(['SMEMBERS', 'panel:participants:index'])) || [];
        for (const codigo of codigosDono) {
          participantesVistos++;
          const crossDono = await kvGetJson(`panel:cross:${codigo}`, null);
          if (crossDono && Array.isArray(crossDono.consultations)) {
            let mudou = false;
            for (const c of crossDono.consultations) {
              if (c && c.userId === ID_DONO && ehVariante(c.nome)) { c.nome = alvoNome; consultasCorrigidas++; mudou = true; }
            }
            if (mudou) await saveCross(codigo, crossDono);
          }
          const recsDono = await kvGetJson(`panel:recados:${codigo}`, null);
          if (Array.isArray(recsDono)) {
            let mudou = false;
            for (const rec of recsDono) {
              if (rec && rec.registradoPor && rec.registradoPor.userId === ID_DONO && ehVariante(rec.registradoPor.nome)) {
                rec.registradoPor.nome = alvoNome; recadosCorrigidos++; mudou = true;
              }
            }
            if (mudou) await kvSetJson(`panel:recados:${codigo}`, recsDono);
          }
        }
        return send(200, { ok: true, nomeAtual: alvoNome, participantesVistos, consultasCorrigidas, recadosCorrigidos });
      }
      case 'limparHistoricoParticipante': {
        // ZERAR O HISTÓRICO DE UM PARTICIPANTE (ordem do Augusto em
        // 26 dez 2026): apaga SÓ o histórico do código — as
        // visualizações (cross.consultations: quem abriu o cartão e
        // quando), as notas privadas dos recrutadores sobre o código
        // (panel:state:<userId>.notes), as linhas de atividade que
        // mencionam o código nos estados dos recrutadores (a mesma
        // varredura que a exclusão definitiva faz) e as observações
        // do grupo (panel:gobs:<raiz>:<codigo>). NÃO É EXCLUSÃO: o
        // cadastro (ficha, participações, pontuação, currículo), a
        // reserva, a contratação, os convites, as pastas dos
        // recrutadores e os alertas do grupo ficam INTOCADOS, nenhuma
        // lápide é gravada e o participante segue aparecendo nas
        // buscas — o histórico novo começa na próxima abertura do
        // cartão. Poder do nível diretoria desbloqueado, como a
        // exclusão. A resposta devolve o que foi apagado, para o
        // backup auditável da operação.
        if (!diretoriaDesbloqueada(session, user)) return send(403, { error: ERRO_DIRETORIA });
        const codigo = codigoAcao;
        if (await isTombstoned(codigo)) return send(404, { error: 'Participante não encontrado.' });
        const p = await getParticipant(codigo);
        if (!p) return send(404, { error: 'Participante não encontrado.' });
        const visualizacoes = await withLock(`cross:${codigo}`, async () => {
          const cross = await getCross(codigo);
          const lista = cross.consultations || [];
          cross.consultations = [];
          await saveCross(codigo, cross);
          return lista;
        });
        const notasApagadas = [];
        let atividadesApagadas = 0;
        for (const uid of await listUserIds()) {
          const stU = await kvGetJson(`panel:state:${uid}`, null);
          if (!stU) continue;
          let mudou = false;
          if (stU.notes && stU.notes[codigo]) {
            notasApagadas.push({ userId: uid, texto: stU.notes[codigo] });
            delete stU.notes[codigo];
            mudou = true;
          }
          if (Array.isArray(stU.activity)) {
            const antes = stU.activity.length;
            stU.activity = stU.activity.filter((a) => !String(a.text || '').includes(codigo));
            if (stU.activity.length !== antes) { atividadesApagadas += antes - stU.activity.length; mudou = true; }
          }
          if (mudou) await kvSetJson(`panel:state:${uid}`, stU);
        }
        const observacoesGrupoApagadas = [];
        const raizes = await kvCmd(['SMEMBERS', `panel:galert:bycode:${codigo}`]);
        for (const raiz of raizes || []) {
          const listaObs = await kvGetJson(`panel:gobs:${raiz}:${codigo}`, null);
          if (Array.isArray(listaObs) && listaObs.length) {
            observacoesGrupoApagadas.push({ groupId: raiz, observacoes: listaObs });
            await kvCmd(['DEL', `panel:gobs:${raiz}:${codigo}`]);
            const alerta = await kvGetJson(`panel:galert:${raiz}:${codigo}`, null);
            if (!alerta || !alerta.ativo) await kvCmd(['SREM', `panel:galert:bycode:${codigo}`, raiz]);
          }
        }
        const st = await loadState();
        await logActivity(st, `Zerou o histórico do código ${codigo} (visualizações, notas e observações) — cadastro mantido (nível diretoria).`);
        await saveState(st);
        return send(200, {
          ok: true, codigo,
          apagado: { visualizacoes, notas: notasApagadas, atividades: atividadesApagadas, observacoesGrupo: observacoesGrupoApagadas },
        });
      }
      case 'excluirCurriculo': {
        // EXCLUSÃO DEFINITIVA DO CURRÍCULO RECEBIDO (item 13): apaga o
        // arquivo e a triagem guardados na ferramenta para o código —
        // a ficha do participante fica, sem o currículo. Nível diretoria.
        if (!diretoriaDesbloqueada(session, user)) return send(403, { error: ERRO_DIRETORIA });
        const codigo = codigoAcao;
        if (await isTombstoned(codigo)) return send(404, { error: 'Participante não encontrado.' });
        const apagou = await curriculo.apagarCurriculo(codigo);
        if (!apagou) return send(404, { error: 'Este participante não tem currículo guardado na ferramenta.' });
        const st = await loadState();
        await logActivity(st, `Excluiu definitivamente o currículo do código ${codigo} (nível diretoria).`);
        await saveState(st);
        return send(200, { ok: true });
      }
      case 'excluirCurriculoImportado': {
        if (await arquivoBloqueadoPara(session, user)) return send(403, { error: ERRO_ARQUIVO_MANUTENCAO, manutencao: true });
        // EXCLUSÃO DEFINITIVA DE CURRÍCULO IMPORTADO (item 13): apaga o
        // arquivo, os metadados e os índices (celular e código IMP) do
        // importado. Nível diretoria desbloqueado.
        if (!diretoriaDesbloqueada(session, user)) return send(403, { error: ERRO_DIRETORIA });
        const idImp = String(body.id || '');
        if (!/^imp-[a-z0-9]+-[a-z0-9]+$/i.test(idImp)) return send(400, { error: 'Identificador de currículo do Arquivo de Currículos inválido.' });
        const metaImpExc = await curriculo.lerMetaCurriculoImportado(idImp);
        // IMPRESSÃO DURÁVEL DA EXCLUSÃO (item 23): ANTES de apagar,
        // o hash do conteúdo + nome/celular/arquivo/código IMP ficam
        // gravados no registro de excluídos — é ele que faz uma
        // importação futura deste mesmo arquivo cair na QUARENTENA
        // em vez de entrar. Sem hash na meta (importado antigo), o
        // hash é calculado do arquivo guardado.
        if (metaImpExc) {
          let hashExc = metaImpExc.hashConteudo || '';
          if (!hashExc) {
            const arqExc = await curriculo.lerArquivoCurriculoImportado(idImp);
            if (arqExc && arqExc.buffer && arqExc.buffer.length) hashExc = curriculo.hashDoConteudo(arqExc.buffer);
          }
          if (hashExc) {
            await registrarImpressaoExcluidoHash(hashExc, {
              nome: (metaImpExc.dados && metaImpExc.dados.nome) || '',
              celular: soDigitos(metaImpExc.dados && metaImpExc.dados.celular),
              nomeArquivo: metaImpExc.nomeArquivo || '', codigoImp: metaImpExc.codigo || '',
              motivo: 'exclusao-importado-painel',
              excluidoPor: { userId: user.id, nome: firstName(user.ident && user.ident.nome) },
            });
          }
        }
        const apagou = await curriculo.apagarCurriculoImportado(idImp);
        if (!apagou) return send(404, { error: 'Currículo do Arquivo de Currículos não encontrado.' });
        // Pastas (item 18): a exclusão do importado limpa também as
        // menções ao código IMP dele nas pastas de todos os
        // recrutadores — pasta nenhuma aponta para registro apagado.
        if (metaImpExc && metaImpExc.codigo) {
          const chaveImpExc = String(metaImpExc.codigo);
          for (const uid of await listUserIds()) {
            const stU = await kvGetJson(`panel:state:${uid}`, null);
            if (!stU) continue;
            let mudouU = false;
            for (const f of Object.keys(stU.folders || {})) {
              const antes = stU.folders[f].length;
              stU.folders[f] = stU.folders[f].filter((c) => c !== chaveImpExc);
              if (stU.folders[f].length !== antes) mudouU = true;
            }
            if (mudouU) await kvSetJson(`panel:state:${uid}`, stU);
          }
        }
        const st = await loadState();
        await logActivity(st, 'Excluiu definitivamente um currículo do Arquivo de Currículos (nível diretoria).');
        await saveState(st);
        return send(200, { ok: true });
      }
      case 'listarQuarentena': {
        // QUARENTENA DA DIRETORIA (item 23): a lista de retornos de
        // excluídos aguardando decisão. Poder do nível diretoria
        // DESBLOQUEADO — recrutador comum nem enxerga que existe
        // (403, como importar/excluir).
        if (!diretoriaDesbloqueada(session, user)) return send(403, { error: ERRO_DIRETORIA });
        const metas = await curriculo.listarMetasQuarentena();
        const itens = metas.map(resumoQuarentena);
        return send(200, { ok: true, itens, total: itens.length });
      }
      case 'listPendentes': {
        // ETAPA 40 — PASTA "⏳ Aguardando o candidato" (nome dado
        // pelo Augusto em 23 dez 2026, 20:39 — quem tem que agir é o
        // candidato): os currículos
        // que a varredura NÃO recepcionou (dado pessoal em excesso),
        // aguardando a correção do candidato. Visível a TODO
        // recrutador logado (não é poder de diretoria): é fila de
        // trabalho, não decisão. Cada item traz nome, celular,
        // código, os MOTIVOS do barramento e o prazo restante; o
        // arquivo pendente abre pelo cartão (ver/download GET). O
        // pendente NÃO aparece em nenhuma outra lista do painel.
        await varrerPendentesExpiradosPainel();
        const codigosPend = await kvCmd(['SMEMBERS', 'panel:pend:index']);
        const metasPend = await curriculo.listarMetasPendentes();
        const metaPorCodigo = {};
        for (const m of metasPend) metaPorCodigo[String(m.codigo)] = m;
        const itensPend = [];
        for (const codigoP of codigosPend) {
          const pend = await lerPendentePainel(codigoP);
          if (!pend) continue;
          const metaP = metaPorCodigo[String(codigoP)] || {};
          const destinosP = pend.destinos || {};
          itensPend.push({
            codigo: pend.codigo, nome: pend.nome || '', celular: pend.celular || '',
            motivos: pend.motivos || [],
            criadoEm: pend.criadoEm || '', atualizadoEm: pend.atualizadoEm || '',
            expiraEm: pend.expiraEm || '',
            restanteHoras: Math.max(0, Math.round(((Date.parse(pend.expiraEm || '') - Date.now()) / 3600000) * 10) / 10),
            nomeArquivo: pend.nomeArquivo || metaP.nomeArquivo || '',
            tipoArquivo: metaP.tipo || '',
            destinoVaga: destinosP.vaga ? String(destinosP.vaga.texto || '') : '',
            destinoBanco: Boolean(destinosP.banco),
            participanteExiste: Boolean(pend.participanteExiste),
            tentativasCorrecao: pend.tentativasCorrecao || 0,
          });
        }
        itensPend.sort((a, b) => String(a.expiraEm).localeCompare(String(b.expiraEm)));
        return send(200, { ok: true, itens: itensPend, total: itensPend.length });
      }
      case 'readmitirQuarentena': {
        // READMISSÃO (item 23): a diretoria autoriza o retorno de UM
        // item da quarentena e ele entra na base NORMALMENTE:
        // - vindo de importação: o arquivo guardado entra como
        //   currículo importado NOVO (número IMP novo, importadoPor =
        //   quem readmitiu), a impressão de excluído daquele conteúdo
        //   é apagada (ele voltou — se um dia for excluído de novo, a
        //   exclusão grava uma impressão nova) e, se a trava era a
        //   lápide de um participante, as lápides são levantadas;
        // - vindo de tentativa de envio do próprio candidato: as
        //   lápides do celular são levantadas e a pessoa volta a
        //   poder enviar pelo fluxo normal (o arquivo da tentativa é
        //   descartado com o item — o envio novo é dela).
        if (!diretoriaDesbloqueada(session, user)) return send(403, { error: ERRO_DIRETORIA });
        const qid = String(body.id || '');
        if (!/^quar-[a-z0-9]+-[a-z0-9]+$/i.test(qid)) return send(400, { error: 'Identificador de quarentena inválido.' });
        const arqQ = await curriculo.lerArquivoQuarentena(qid);
        if (!arqQ) return send(404, { error: 'Item da quarentena não encontrado.' });
        const metaQ = arqQ.meta;
        const st = await loadState();
        if (metaQ.origemQuarentena === 'envio') {
          await levantarLapidesExcluido(metaQ.exclusao && metaQ.exclusao.codigo, metaQ.celular);
          await curriculo.apagarQuarentena(qid);
          await logActivity(st, 'Autorizou o retorno de um participante que estava excluído (quarentena, nível diretoria).');
          await saveState(st);
          return send(200, { ok: true, readmitido: true, tipo: 'envio' });
        }
        if (!arqQ.buffer || !arqQ.buffer.length) return send(400, { error: 'Este item da quarentena não tem arquivo guardado para readmitir.' });
        const seqImpQ = await kvCmd(['INCR', 'panel:cvimp:seq']);
        const codigoImpQ = `IMP-${String(seqImpQ).padStart(4, '0')}`;
        const idNovoImp = `imp-${Date.now().toString(36)}-${crypto.randomBytes(5).toString('hex')}`;
        await curriculo.salvarCurriculoImportado(idNovoImp, arqQ.buffer, {
          nomeArquivo: metaQ.nomeArquivo || 'curriculo', tipo: metaQ.tipo, tamanhoBytes: metaQ.tamanhoBytes, paginas: metaQ.paginas,
          origem: 'importado', enviadoPor: 'importacao', codigo: codigoImpQ,
          importadoEm: now(),
          importadoPor: { userId: user.id, nome: firstName(user.ident && user.ident.nome), nomeFantasia: user.ident && user.ident.nomeFantasia, centroCusto: user.ident && user.ident.centroCusto },
          lote: metaQ.lote || '', readmitidoDaQuarentena: true,
          triagem: metaQ.triagem, dados: metaQ.dados, textoBusca: metaQ.textoBusca,
        });
        // ETAPA 83: a readmissão também é uma importação do dia.
        await registrarImportadoNaSerie();
        if (metaQ.hashConteudo) await apagarImpressaoExcluidoHash(metaQ.hashConteudo);
        if (metaQ.exclusao && metaQ.exclusao.codigo) {
          await levantarLapidesExcluido(metaQ.exclusao.codigo, metaQ.celular || metaQ.exclusao.celular);
        }
        await curriculo.apagarQuarentena(qid);
        await logActivity(st, `Readmitiu um currículo da quarentena de excluídos como ${codigoImpQ} (nível diretoria).`);
        await saveState(st);
        return send(200, { ok: true, readmitido: true, tipo: 'importacao', codigo: codigoImpQ });
      }
      case 'manterExcluidoQuarentena': {
        // MANTER EXCLUÍDO (item 23): a diretoria decide NÃO readmitir
        // — o item sai da espera, mas a IMPRESSÃO da exclusão FICA
        // (lápide ou registro de hash): se o arquivo/pessoa tentar
        // voltar de novo, cai na quarentena outra vez.
        if (!diretoriaDesbloqueada(session, user)) return send(403, { error: ERRO_DIRETORIA });
        const qid = String(body.id || '');
        if (!/^quar-[a-z0-9]+-[a-z0-9]+$/i.test(qid)) return send(400, { error: 'Identificador de quarentena inválido.' });
        const metaQ = await curriculo.lerMetaQuarentena(qid);
        if (!metaQ) return send(404, { error: 'Item da quarentena não encontrado.' });
        await curriculo.apagarQuarentena(qid);
        const st = await loadState();
        await logActivity(st, 'Manteve um retorno de excluído FORA da base (quarentena, nível diretoria).');
        await saveState(st);
        return send(200, { ok: true, mantidoExcluido: true });
      }
      case 'listMyActivity': {
        const st = await loadState();
        return send(200, { ok: true, activity: st.activity });
      }
      case 'limparMinhaAtividade': {
        // ZERAR O PRÓPRIO HISTÓRICO (ordem do Augusto, 30 dez 2026 —
        // conclusão da Parte 1 da limpeza): apaga SOMENTE a lista de
        // atividades do usuário da PRÓPRIA sessão (panel:state:<ele
        // mesmo>, via loadState/saveState, que já são escopados pelo
        // user.id da sessão). Nenhum outro usuário, nenhum histórico
        // de candidato. A ação NÃO registra linha nova (sem
        // logActivity): o efeito final é a lista VAZIA ao consultar.
        const st = await loadState();
        const apagadas = Array.isArray(st.activity) ? st.activity.length : 0;
        st.activity = [];
        await saveState(st);
        return send(200, { ok: true, apagadas, activity: [] });
      }
      case 'adminListUsers': {
        if (user.role !== 'admin') return send(403, { error: 'Só o Augusto (admin).' });
        const ids = await listUserIds();
        const list = [];
        for (const id of ids) {
          const u = await getUser(id);
          if (!u) continue;
          list.push({
            id: u.id, label: u.label, role: u.role, master: isMaster(u), blocked: Boolean(u.blocked),
            temSenhaDiretoria: temSenhaDiretoria(u),
            ident: u.ident ? { nome: u.ident.nome, nomeFantasia: u.ident.nomeFantasia } : null,
          });
        }
        return send(200, { ok: true, users: list });
      }
      case 'funilValidacao': {
        // ETAPA 104 (31 dez 2026): indicadores do funil da
        // validação de celular — SÓ o Augusto (admin), igual à
        // gestão de usuários: recrutador comum recebe 403 e a tela
        // dele não muda em nada. Antes de responder, reconcilia as
        // entregas pendentes com os RELATÓRIOS DA INFOBIP (logs):
        // `entregues`/`falhas` só andam com estado final comprovado
        // (DLR ou log) — disparo/débito nunca conta como entrega.
        // Sem as credenciais da Infobip no ambiente, a reconciliação
        // volta disponivel:false e os contadores de entrega ficam
        // como estão (nada é inventado).
        if (user.role !== 'admin') return send(403, { error: 'Só o Augusto (admin).' });
        let dlr = { disponivel: false, consultados: 0, atualizados: 0 };
        try { dlr = await validacaoFunil.reconciliarPendentes(30); } catch { /* indicadores seguem sem reconciliar */ }
        const funil = await validacaoFunil.lerFunil();
        return send(200, { ok: true, funil, dlr });
      }
      case 'adminSetBlocked': {
        if (user.role !== 'admin') return send(403, { error: 'Só o Augusto (admin).' });
        const target = await getUser(String(body.userId || ''));
        if (!target) return send(404, { error: 'Usuário não encontrado.' });
        if (target.role === 'admin') return send(400, { error: 'Não dá para bloquear o admin.' });
        target.blocked = Boolean(body.blocked);
        await saveUser(target);
        const st = await loadState();
        await logActivity(st, `${target.blocked ? 'Bloqueou' : 'Desbloqueou'} o usuário ${target.label}.`);
        await saveState(st);
        return send(200, { ok: true, userId: target.id, blocked: target.blocked });
      }
      case 'anuncioContexto': {
        // Item 24: tudo o que a tela "📣 Anunciar Vaga" precisa para
        // abrir pronta — identidade do login, unidades do grupo (com
        // endereço/WhatsApp/último modelo puxados do histórico),
        // galeria de modelos e usos recentes (histórico + alerta de
        // repetição são montados na tela a partir daqui).
        const groupIdAn = grupoDoUsuario(user);
        const unidadesAn = await anuncioUnidades(user);
        const usosAn = await anuncioUsosRecentes(user, groupIdAn);
        return send(200, {
          ok: true,
          eu: {
            nome: user.ident.nome, empresa: user.ident.nomeFantasia,
            cargo: user.ident.cargo, centroCusto: user.ident.centroCusto,
          },
          unidades: unidadesAn,
          modelos: ANUNCIO_MODELOS.map((m) => ({
            id: m.id, codigo: m.codigo, familia: m.familia, familiaRotulo: m.familiaRotulo,
            cargo: m.cargo, areas: m.areas, exemplo: m.exemplo,
          })),
          usosRecentes: usosAn,
          regimes: REGIMES_CONTRATACAO,
          fundos: ANUNCIO_FUNDOS,
          fundoCores: ANUNCIO_FUNDO_CORES,
          custoRotulo: ANUNCIO_CUSTO_ROTULO,
        });
      }
      case 'criarPedidoAnuncio': {
        // Item 24: grava o PEDIDO de anúncio para a central. Enviar
        // NÃO publica nada: o pedido nasce "Recebido" e só anda pela
        // mão do admin. A repetição (mesmo modelo + mesma vaga +
        // mesma região no escopo do grupo) é RECONFERIDA aqui e o
        // retrato dela fica gravado no pedido.
        const modeloLivre = String(body.modeloId || '') === 'livre';
        const modeloAn = modeloLivre ? null : anuncioModelo(String(body.modeloId || ''));
        if (!modeloLivre && !modeloAn) return send(400, { error: 'Escolha um modelo da galeria para montar o anúncio.' });
        const vagaAn = String(body.vaga || '').trim().slice(0, 120);
        if (vagaAn.length < 3) return send(400, { error: 'Diga qual é a vaga do anúncio (o cargo).' });
        const regimeAn = String(body.regime || '');
        if (!REGIMES_CONTRATACAO.includes(regimeAn)) return send(400, { error: 'Escolha o regime de contratação na lista.' });
        const fundoAn = ANUNCIO_FUNDOS.includes(String(body.fundo || '')) ? String(body.fundo) : 'liso';
        const fundoCorAn = ANUNCIO_FUNDO_CORES.includes(String(body.fundoCor || '')) ? String(body.fundoCor) : 'modelo';
        const unidadesAn2 = await anuncioUnidades(user);
        const unidadeAn = unidadesAn2.find((u) => u.codigo === String(body.unidadeCodigo || ''));
        if (!unidadeAn) return send(400, { error: 'Escolha a unidade desta contratação.' });
        let qtdAn = parseInt(body.quantidade, 10);
        if (!Number.isFinite(qtdAn) || qtdAn < 1) qtdAn = 1;
        if (qtdAn > 999) qtdAn = 999;
        const enderecoAn = String(body.endereco || '').trim().slice(0, 200);
        const regiaoAn = anuncioRegiao(enderecoAn);
        // Reconferência da repetição no escopo do grupo (ou do dono).
        const groupIdAn2 = grupoDoUsuario(user);
        const recentesAn = await listarPedidosAnuncio(300);
        const anteriorAn = recentesAn.find((p) => anuncioNoEscopo(p, user, groupIdAn2)
          && p.modeloId === (modeloLivre ? 'livre' : modeloAn.id)
          && textoChave(p.vaga || '') === textoChave(vagaAn));
        let alertaAn = null;
        if (anteriorAn) {
          const mesmaRegiao = (anteriorAn.regiaoChave || '') === regiaoAn.chave && regiaoAn.chave !== '';
          alertaAn = {
            disparou: mesmaRegiao,
            regiaoDiferente: !mesmaRegiao,
            referencia: {
              pedidoId: anteriorAn.id, nome: anteriorAn.nome, criadoEm: anteriorAn.criadoEm,
              unidadeNome: anteriorAn.unidade ? anteriorAn.unidade.nome : '',
              centroCusto: anteriorAn.unidade ? anteriorAn.unidade.centroCusto : '',
              regiaoRotulo: anteriorAn.regiaoRotulo || '',
            },
          };
        }
        const idAn = anuncioNovoId();
        let pngAn = null;
        if (body.criativoPngBase64) {
          pngAn = await anuncioSalvarPng(idAn, String(body.criativoPngBase64));
          if (!pngAn) return send(400, { error: 'A imagem do criativo não foi aceita (envie um PNG de até 4 MB) — ou envie o pedido sem a imagem.' });
        }
        const pedidoAn = {
          id: idAn, criadoEm: now(),
          userId: user.id, nome: user.ident.nome, empresa: user.ident.nomeFantasia,
          grupoRaiz: groupIdAn2,
          unidadeChave: unidadeAn.chave,
          unidade: { codigo: unidadeAn.codigo, nome: unidadeAn.nome, centroCusto: unidadeAn.centroCusto, cnpj: unidadeAn.cnpj },
          modeloId: modeloLivre ? 'livre' : modeloAn.id,
          modeloCodigo: modeloLivre ? '' : modeloAn.codigo,
          familia: modeloLivre
            ? (['azul', 'limao', 'petroleo', 'dourado'].includes(String(body.familia || '')) ? String(body.familia) : 'azul')
            : modeloAn.familia,
          vaga: vagaAn, regime: regimeAn,
          salario: String(body.salario || '').trim().slice(0, 60),
          beneficios: String(body.beneficios || '').trim().slice(0, 600),
          horario: String(body.horario || '').trim().slice(0, 120),
          descricao: String(body.descricao || '').trim().slice(0, 600),
          whatsapp: String(body.whatsapp || '').trim().slice(0, 30),
          endereco: enderecoAn, regiaoChave: regiaoAn.chave, regiaoRotulo: regiaoAn.rotulo,
          quantidade: qtdAn, fundo: fundoAn, fundoCor: fundoCorAn,
          sugestaoAjuste: String(body.sugestaoAjuste || '').trim().slice(0, 500),
          alertaRepeticao: alertaAn,
          continuouMesmoAssim: Boolean(body.continuouMesmoAssim) && Boolean(alertaAn && alertaAn.disparou),
          status: 'Recebido',
          statusHistorico: [{ status: 'Recebido', ts: now(), por: user.label }],
          custo: ANUNCIO_CUSTO_ROTULO,
          png: pngAn,
        };
        await savePedidoAnuncio(pedidoAn);
        const stAn = await loadState();
        await logActivity(stAn, `Pediu a publicação de um anúncio: ${vagaAn} (${pedidoAn.modeloCodigo || 'modelo livre'}) para a unidade ${unidadeAn.nome} — pedido ${idAn} recebido pela central.`);
        await saveState(stAn);
        return send(200, { ok: true, pedido: anuncioPublico(pedidoAn) });
      }
      case 'meusPedidosAnuncio': {
        // Item 24: os pedidos DO usuário logado, mais novos primeiro.
        const idsMeus = await kvCmd(['SMEMBERS', `panel:anuncio:byuser:${user.id}`]);
        const meus = [];
        for (const id of idsMeus || []) {
          const p = await getPedidoAnuncio(id);
          if (p) meus.push(p);
        }
        meus.sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm)));
        return send(200, { ok: true, pedidos: meus.slice(0, 100).map(anuncioPublico) });
      }
      case 'excluirPedidoAnuncio': {
        // Item 24: o dono exclui o próprio pedido enquanto ele está
        // "Recebido"; o admin (a central) exclui qualquer um. Apaga
        // pedido, imagem e índices — nada fica para trás.
        const alvoAn = await getPedidoAnuncio(String(body.id || ''));
        if (!alvoAn) return send(404, { error: 'Pedido não encontrado.' });
        const souAdminAn = user.role === 'admin';
        if (!souAdminAn && alvoAn.userId !== user.id) return send(403, { error: 'Este pedido é de outro recrutador.' });
        if (!souAdminAn && alvoAn.status !== 'Recebido') {
          return send(400, { error: 'A central já começou a analisar este pedido — ele não pode mais ser excluído por aqui.' });
        }
        await anuncioApagarPng(alvoAn);
        await kvCmd(['DEL', `panel:anuncio:${alvoAn.id}`]);
        await kvCmd(['SREM', 'panel:anuncio:index', alvoAn.id]);
        await kvCmd(['SREM', `panel:anuncio:byuser:${alvoAn.userId}`, alvoAn.id]);
        const stAn2 = await loadState();
        await logActivity(stAn2, `Excluiu o pedido de anúncio ${alvoAn.id} (${alvoAn.vaga})${souAdminAn && alvoAn.userId !== user.id ? `, de ${alvoAn.nome}` : ''}.`);
        await saveState(stAn2);
        return send(200, { ok: true, id: alvoAn.id });
      }
      case 'adminListarPedidosAnuncio': {
        // Item 24: a fila da CENTRAL — só o admin enxerga todos os
        // pedidos. Recrutador comum recebe 403 e a aba nem aparece
        // na tela dele.
        if (user.role !== 'admin') return send(403, { error: 'A fila de pedidos de anúncio é só da central (admin).' });
        const todosAn = await listarPedidosAnuncio(200);
        return send(200, { ok: true, pedidos: todosAn.map(anuncioPublico) });
      }
      case 'adminAvancarStatusAnuncio': {
        // Item 24: a central anda o pedido UM passo por vez, na
        // ordem do fluxo, gravando quando e por quem. Recrutador não
        // avança status de pedido nenhum — publicar é ato da central.
        if (user.role !== 'admin') return send(403, { error: 'Quem avança o status do anúncio é a central (admin).' });
        const alvoSt = await getPedidoAnuncio(String(body.id || ''));
        if (!alvoSt) return send(404, { error: 'Pedido não encontrado.' });
        const idxSt = ANUNCIO_STATUS_FLUXO.indexOf(alvoSt.status);
        const destinoSt = String(body.status || '');
        const idxDestino = ANUNCIO_STATUS_FLUXO.indexOf(destinoSt);
        if (idxDestino !== idxSt + 1) {
          return send(400, { error: idxSt >= ANUNCIO_STATUS_FLUXO.length - 1
            ? 'Este pedido já está Publicado — o fluxo terminou.'
            : `O próximo passo deste pedido é "${ANUNCIO_STATUS_FLUXO[idxSt + 1]}".` });
        }
        alvoSt.status = destinoSt;
        alvoSt.statusHistorico = Array.isArray(alvoSt.statusHistorico) ? alvoSt.statusHistorico : [];
        alvoSt.statusHistorico.push({ status: destinoSt, ts: now(), por: user.label });
        await savePedidoAnuncio(alvoSt);
        const stAn3 = await loadState();
        await logActivity(stAn3, `Central de publicação: o pedido ${alvoSt.id} (${alvoSt.vaga}, de ${alvoSt.nome}) avançou para "${destinoSt}".`);
        await saveState(stAn3);
        return send(200, { ok: true, pedido: anuncioPublico(alvoSt) });
      }
      case 'vagaLinkSalvar': {
        // CENTRAL DIGITAL — FASE 1: a central cria/edita o LINK
        // EXCLUSIVO de uma vaga/empresa. Só admin: o link amarra
        // envios reais a uma empresa, então não é ato de recrutador.
        if (user.role !== 'admin') return send(403, { error: 'Quem cria o link exclusivo da vaga é a central (admin).' });
        const vagaVl = String(body.vagaTexto || '').trim().slice(0, 120);
        if (vagaVl.length < 3) return send(400, { error: 'Diga qual é a vaga do link (o cargo).' });
        const empresaVl = String(body.empresaNome || '').trim().slice(0, 120);
        if (empresaVl.length < 2) return send(400, { error: 'Diga o nome da empresa do link.' });
        const modalidadeVl = String(body.modalidade || 'A').toUpperCase();
        if (!VAGALINK_MODALIDADES.includes(modalidadeVl)) return send(400, { error: 'Modalidade inválida: use A, B ou C.' });
        let idVl = String(body.id || '').toLowerCase().trim();
        if (idVl && !vagaLinkIdOk(idVl)) return send(400, { error: 'O código do link só pode ter letras minúsculas, números e hífen (3 a 41 caracteres).' });
        const existenteVl = idVl ? await getVagaLinkReg(idVl) : null;
        if (!idVl) {
          const baseVl = vagaLinkSlug(`${vagaVl}-${empresaVl}`) || 'vaga';
          idVl = baseVl;
          let tentVl = 0;
          while (await getVagaLinkReg(idVl)) {
            tentVl += 1;
            idVl = `${baseVl.slice(0, 34)}-${tentVl}`;
            if (tentVl > 50) return send(500, { error: 'Não consegui gerar um código único para o link.' });
          }
        }
        const regVl = {
          id: idVl, vagaTexto: vagaVl, empresaNome: empresaVl,
          modalidade: modalidadeVl,
          whatsapp: String(body.whatsapp || '').trim().slice(0, 30),
          emailEntrega: String(body.emailEntrega || '').trim().slice(0, 160),
          // CENTRAL DIGITAL — FASE 2: os recrutadores AUTORIZADOS
          // desta vaga (ids de usuário do painel). Lista vazia =
          // sem restrição (valem as regras de sempre); com lista,
          // a separação por empresa vale no servidor inteiro.
          recrutadores: Array.isArray(body.recrutadores)
            ? body.recrutadores.map((u) => String(u || '').trim()).filter(Boolean).slice(0, 50)
            : (existenteVl && Array.isArray(existenteVl.recrutadores) ? existenteVl.recrutadores : []),
          // CENTRAL DIGITAL — FASE 3: CNPJ da empresa e o PERÍODO
          // de acesso da configuração (o período é registro da
          // contratação; a separação ativa é a lista de
          // recrutadores). Editar sem mandar preserva o que havia.
          cnpj: body.cnpj !== undefined ? String(body.cnpj || '').trim().slice(0, 20) : (existenteVl ? (existenteVl.cnpj || '') : ''),
          periodoDe: body.periodoDe !== undefined ? String(body.periodoDe || '').slice(0, 10) : (existenteVl ? (existenteVl.periodoDe || '') : ''),
          periodoAte: body.periodoAte !== undefined ? String(body.periodoAte || '').slice(0, 10) : (existenteVl ? (existenteVl.periodoAte || '') : ''),
          ativo: body.ativo === undefined ? true : Boolean(body.ativo),
          criadoEm: existenteVl ? (existenteVl.criadoEm || now()) : now(),
          criadoPor: existenteVl ? (existenteVl.criadoPor || user.id) : user.id,
          atualizadoEm: now(),
        };
        await kvSetJson(`panel:vagalink:${idVl}`, regVl);
        await kvCmd(['SADD', 'panel:vagalink:index', idVl]);
        const stVl = await loadState();
        await logActivity(stVl, `${existenteVl ? 'Editou' : 'Criou'} o link exclusivo da vaga "${vagaVl}" (${empresaVl}, modalidade ${modalidadeVl}) — código ${idVl}.`);
        await saveState(stVl);
        return send(200, { ok: true, link: vagaLinkPublico(regVl), url: `https://desafios.chancenavaga.com.br/desafios/profissoes.html?vaga=${idVl}` });
      }
      case 'vagaLinkListar': {
        if (user.role !== 'admin') return send(403, { error: 'A lista de links exclusivos é só da central (admin).' });
        const linksVl = await listarVagaLinks();
        return send(200, { ok: true, links: linksVl.map(vagaLinkPublico) });
      }
      case 'vagaLinkExcluir': {
        if (user.role !== 'admin') return send(403, { error: 'Quem exclui o link exclusivo da vaga é a central (admin).' });
        const idVl2 = String(body.id || '').toLowerCase().trim();
        const alvoVl = await getVagaLinkReg(idVl2);
        if (!alvoVl) return send(404, { error: 'Link não encontrado.' });
        await kvCmd(['DEL', `panel:vagalink:${idVl2}`]);
        await kvCmd(['SREM', 'panel:vagalink:index', idVl2]);
        const stVl2 = await loadState();
        await logActivity(stVl2, `Excluiu o link exclusivo da vaga "${alvoVl.vagaTexto}" (${alvoVl.empresaNome}) — código ${idVl2}.`);
        await saveState(stVl2);
        return send(200, { ok: true, id: idVl2 });
      }
      case 'empresasVagasResumo': {
        // CENTRAL DIGITAL — FASE 2: a visão por EMPRESA/VAGA —
        // uma linha por link exclusivo (com os contadores da vaga)
        // + a linha dos envios sem link. Vaga restrita a outros
        // recrutadores nem aparece no resumo de quem não pode ver.
        const linksResumo = await listarVagaLinks();
        const vagas = [];
        for (const l of linksResumo) {
          if (!(await vagaVisivelPara(user, l))) continue;
          const cont = await contadoresDaVaga(user, l.id);
          vagas.push({
            vagaLinkId: l.id, vagaTexto: l.vagaTexto || '', empresaNome: l.empresaNome || '',
            modalidade: l.modalidade || 'A', ativo: l.ativo !== false, ...cont,
          });
        }
        const semLink = await contadoresDaVaga(user, '');
        return send(200, { ok: true, vagas, semLink: { vagaLinkId: '', vagaTexto: 'Envios sem link exclusivo', empresaNome: '', modalidade: '', ...semLink } });
      }
      case 'vagaParticipantes': {
        // CENTRAL DIGITAL — FASE 2: a lista COMPLETA de uma vaga,
        // com filtros (código, período, situação). Vaga restrita a
        // outros recrutadores responde o 404 neutro de sempre.
        const idVaga = String(body.vagaLinkId || '').toLowerCase();
        let linkVp = null;
        if (idVaga) {
          linkVp = await getVagaLinkReg(idVaga);
          if (!linkVp) return send(404, { error: 'Vaga não encontrada.' });
          if (!(await vagaVisivelPara(user, linkVp))) return send(404, { error: 'Vaga não encontrada.' });
        }
        const fCodigo = codigoNumerico(body.codigo || '');
        const fDe = dataIsoDe(body.de || '');
        const fAte = dataIsoDe(body.ate || '');
        const fSit = ['novo', 'em-analise', 'selecionado'].includes(String(body.situacao || '')) ? String(body.situacao) : '';
        const ps = await participantesDaVaga(idVaga);
        const cartoes = [];
        for (const p of ps) {
          if (!(await podeVerParticipante(user, p))) continue;
          const c = await cartaoVaga(user, p);
          if (fCodigo && !String(c.codigo).includes(fCodigo)) continue;
          if (fDe && (!c.recebidoEm || c.recebidoEm < fDe)) continue;
          if (fAte && (!c.recebidoEm || c.recebidoEm > fAte)) continue;
          if (fSit && c.situacao !== fSit) continue;
          cartoes.push(c);
        }
        return send(200, {
          ok: true,
          vaga: linkVp ? { vagaLinkId: linkVp.id, vagaTexto: linkVp.vagaTexto || '', empresaNome: linkVp.empresaNome || '', modalidade: linkVp.modalidade || 'A' } : { vagaLinkId: '', vagaTexto: 'Envios sem link exclusivo', empresaNome: '', modalidade: '' },
          total: cartoes.length, participantes: cartoes.slice(0, 500),
        });
      }
      case 'exportarListaVaga': {
        // CENTRAL DIGITAL — FASE 2: a lista da vaga (ou dos códigos
        // escolhidos) em CSV — nome, Código Único e situação. SEM
        // telefone, SEM documento: é lista de trabalho, não cadastro.
        const idExp = String(body.vagaLinkId || '').toLowerCase();
        let codigosExp = Array.isArray(body.codigos) ? body.codigos.map((c) => codigoNumerico(c)).filter(Boolean).slice(0, 500) : null;
        if (!codigosExp) {
          if (idExp) {
            const linkExp = await getVagaLinkReg(idExp);
            if (!linkExp || !(await vagaVisivelPara(user, linkExp))) return send(404, { error: 'Vaga não encontrada.' });
          }
          codigosExp = (await participantesDaVaga(idExp)).map((p) => p.codigo);
        }
        const linhas = [CABECALHO_INDICE];
        for (const cod of codigosExp) {
          if (await isTombstoned(cod)) continue;
          const pE = await getParticipant(cod);
          if (!pE || !(await podeVerParticipante(user, pE))) continue;
          linhas.push(linhaIndiceCsv(await cartaoVaga(user, pE)));
        }
        return send(200, { ok: true, csv: '\uFEFF' + linhas.join('\r\n'), total: linhas.length - 1 });
      }
      case 'solicitarEntrega': {
        // CENTRAL DIGITAL — FASE 2: o pedido da ENTREGA ORGANIZADA
        // (o pacote por link seguro/e-mail é executado na Fase 3).
        // Só entram códigos que quem pede pode ver E que têm
        // currículo guardado.
        const codigosEnt = Array.isArray(body.codigos) ? body.codigos.map((c) => codigoNumerico(c)).filter(Boolean).slice(0, 500) : [];
        if (!codigosEnt.length) return send(400, { error: 'Escolha pelo menos um candidato para a entrega.' });
        const validosEnt = [];
        for (const cod of codigosEnt) {
          if (await isTombstoned(cod)) continue;
          const pEnt = await getParticipant(cod);
          if (!pEnt || !(await podeVerParticipante(user, pEnt))) continue;
          const metaEnt = await curriculo.lerMetaCurriculo(cod);
          if (metaEnt) validosEnt.push(cod);
        }
        if (!validosEnt.length) return send(400, { error: 'Nenhum dos escolhidos tem currículo guardado para entregar.' });
        const idVagaEnt = String(body.vagaLinkId || '').toLowerCase();
        const linkEnt = idVagaEnt ? await getVagaLinkReg(idVagaEnt) : null;
        const entrega = {
          id: entregaNovoId(), criadoEm: now(), solicitadoPor: user.id,
          vagaLinkId: linkEnt ? linkEnt.id : '', vagaTexto: linkEnt ? (linkEnt.vagaTexto || '') : '',
          empresaNome: linkEnt ? (linkEnt.empresaNome || '') : '',
          codigos: validosEnt, status: 'Solicitada',
        };
        await kvSetJson(`panel:entrega:${entrega.id}`, entrega);
        await kvCmd(['SADD', 'panel:entrega:index', entrega.id]);
        const stEnt = await loadState();
        await logActivity(stEnt, `Solicitou a entrega organizada de ${validosEnt.length} currículo(s)${entrega.vagaTexto ? ` da vaga "${entrega.vagaTexto}"` : ''} — pedido ${entrega.id}.`);
        await saveState(stEnt);
        return send(200, { ok: true, entrega: entregaPublica(entrega) });
      }
      case 'listarEntregas': {
        // CENTRAL DIGITAL — FASE 2: admin vê todas as solicitações;
        // recrutador, só as dele.
        const todasEnt = await listarEntregas(100);
        const visiveisEnt = user.role === 'admin' ? todasEnt : todasEnt.filter((e) => e.solicitadoPor === user.id);
        return send(200, { ok: true, entregas: visiveisEnt.map(entregaPublica) });
      }
      case 'executarEntrega': {
        // CENTRAL DIGITAL — FASE 3: a central EXECUTA a entrega
        // solicitada: gera o LINK SEGURO (7 dias) e marca a entrega
        // como Pronta, com o e-mail autorizado da empresa (o do
        // cadastro da vaga) registrado no pedido. Só admin: entregar
        // currículo de candidato é ato da central.
        if (user.role !== 'admin') return send(403, { error: 'Quem executa a entrega organizada é a central (admin).' });
        const entrega = await getEntrega(String(body.id || ''));
        if (!entrega) return send(404, { error: 'Solicitação de entrega não encontrada.' });
        if (entrega.status === 'Entregue') return send(400, { error: 'Esta entrega já foi baixada pela empresa (status Entregue).' });
        const linkEnt2 = entrega.vagaLinkId ? await getVagaLinkReg(entrega.vagaLinkId) : null;
        const tokenEnt = crypto.randomBytes(24).toString('hex');
        const expiraEnt = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
        await kvSetJson(`panel:entregaacesso:${tokenEnt}`, { entregaId: entrega.id, criadoEm: now(), expiraEm: expiraEnt, criadoPor: user.id }, 7 * 24 * 3600 + 3600);
        entrega.status = 'Pronta';
        entrega.linkToken = tokenEnt;
        entrega.linkExpiraEm = expiraEnt;
        entrega.emailEntrega = linkEnt2 ? (linkEnt2.emailEntrega || '') : (entrega.emailEntrega || '');
        await kvSetJson(`panel:entrega:${entrega.id}`, entrega);
        const stExe = await loadState();
        await logActivity(stExe, `Executou a entrega organizada ${entrega.id} (${(entrega.codigos || []).length} currículo(s)${entrega.vagaTexto ? `, vaga "${entrega.vagaTexto}"` : ''}) — link seguro válido até ${expiraEnt.slice(0, 10)}.`);
        await saveState(stExe);
        return send(200, { ok: true, entrega: entregaPublica(entrega), url: urlEntrega(entrega) });
      }
      case 'indicadoresVaga': {
        // CENTRAL DIGITAL — FASE 3: os indicadores da vaga com a
        // régua honesta do desenho: recebidos × candidatos ÚNICOS
        // (celular repetido NÃO conta de novo), cliques no botão de
        // WhatsApp (clique NÃO é mensagem entregue), consultados,
        // selecionados, currículos baixados em lote e as entregas.
        // Mensagens confirmadas: null — só existiriam com a
        // integração de WhatsApp confirmando; sem ela, não se
        // inventa número.
        const idInd = String(body.vagaLinkId || '').toLowerCase();
        let linkInd = null;
        if (idInd) {
          linkInd = await getVagaLinkReg(idInd);
          if (!linkInd) return send(404, { error: 'Vaga não encontrada.' });
          if (!(await vagaVisivelPara(user, linkInd))) return send(404, { error: 'Vaga não encontrada.' });
        }
        const psInd = await participantesDaVaga(idInd);
        const celularesInd = new Set();
        let novosInd = 0, emAnaliseInd = 0, selecionadosInd = 0, visiveisInd = 0;
        for (const p of psInd) {
          if (!(await podeVerParticipante(user, p))) continue;
          visiveisInd++;
          if (p.celular) celularesInd.add(p.celular);
          const sitInd = situacaoParticipante(await getCross(p.codigo));
          if (sitInd === 'novo') novosInd++;
          else if (sitInd === 'em-analise') emAnaliseInd++;
          else selecionadosInd++;
        }
        const chaveInd = idInd || 'semlink';
        const cliquesInd = Number(await kvCmd(['GET', `panel:cliques:${chaveInd}`]) || 0);
        const baixadosInd = Number(await kvCmd(['GET', `panel:baixados:${chaveInd}`]) || 0);
        const entregasInd = (await listarEntregas(200)).filter((e) => (e.vagaLinkId || '') === idInd);
        return send(200, {
          ok: true, vagaLinkId: idInd,
          recebidos: visiveisInd, candidatosUnicos: celularesInd.size,
          novos: novosInd, emAnalise: emAnaliseInd, selecionados: selecionadosInd,
          consultados: emAnaliseInd + selecionadosInd,
          cliquesWhats: cliquesInd, curriculosBaixados: baixadosInd,
          entregasSolicitadas: entregasInd.length,
          entregasProntas: entregasInd.filter((e) => entregaPublica(e).status === 'Pronta').length,
          entregasEntregues: entregasInd.filter((e) => e.status === 'Entregue').length,
          mensagensConfirmadas: null,
        });
      }
      default:
        return send(400, { error: `Ação desconhecida: ${action}` });
    }
  } catch (err) {
    return send(500, { error: String(err && err.message ? err.message : err).slice(0, 300) });
  }
};

// Exposto só para os testes locais (não usado pela Vercel).
module.exports.hashPassword = hashPassword;
module.exports.cnpjValido = cnpjValido;
module.exports.codigoNumerico = codigoNumerico;
module.exports.codigoImpDeEntrada = codigoImpDeEntrada;
module.exports.ERRO_CODIGO = ERRO_CODIGO;
module.exports.grupoIdDeCnpj = grupoIdDeCnpj;
module.exports.normalizarCelularBR = normalizarCelularBR;
module.exports.varianteNoveAMaisPainel = varianteNoveAMaisPainel;
module.exports.processarLinhasImportacao = processarLinhasImportacao;
module.exports.ALERTA_MOTIVOS = ALERTA_MOTIVOS;
module.exports.ALERTA_MOTIVO_LABELS = ALERTA_MOTIVO_LABELS;
module.exports.REGIMES_CONTRATACAO = REGIMES_CONTRATACAO;
module.exports.ANUNCIO_MODELOS = ANUNCIO_MODELOS;
module.exports.ANUNCIO_STATUS_FLUXO = ANUNCIO_STATUS_FLUXO;
module.exports.anuncioRegiao = anuncioRegiao;
module.exports.CATEGORIAS_DOCUMENTO = CATEGORIAS_DOCUMENTO;
module.exports.nomeCombina = nomeCombina;
module.exports.cargoCombina = cargoCombina;
module.exports.cargoCombinaTexto = cargoCombinaTexto;
module.exports.emailRecuperacaoValido = emailRecuperacaoValido;
module.exports.celularRecuperacaoValido = celularRecuperacaoValido;
module.exports.temRecuperacao = temRecuperacao;
module.exports.publicRecuperacao = publicRecuperacao;
module.exports.isMaster = isMaster;
module.exports.cargoEhDiretoria = cargoEhDiretoria;
module.exports.CARGOS_DIRETORIA_BASE = CARGOS_DIRETORIA_BASE;
module.exports.temSenhaDiretoria = temSenhaDiretoria;
module.exports.diretoriaDesbloqueada = diretoriaDesbloqueada;
module.exports.ERRO_DIRETORIA = ERRO_DIRETORIA;
module.exports.CV_IMPORT_LOTE_MAX = CV_IMPORT_LOTE_MAX;
module.exports.CV_IMPORT_POR_ENVIO_MAX = CV_IMPORT_POR_ENVIO_MAX;
module.exports.normalizarCep = normalizarCep;
module.exports.distanciaKm = distanciaKm;
module.exports.coordenadasDoCep = coordenadasDoCep;

