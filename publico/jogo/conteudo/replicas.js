// @ts-check
/**
 * Respostas prontas para a segunda fala em diante. "{alvo}" vira uma menção,
 * e quem é o alvo só se sabe na hora: por isso nenhuma frase concorda em gênero
 * com o nome nem põe artigo antes dele.
 */
export const REPLICAS = Object.freeze({
  /** Desconfiar de alguém. */
  acusar: [
    '{alvo} ninguém fala assim, te peguei',
    'essa resposta de {alvo} foi muito certinha pro meu gosto',
    'meu voto vai em {alvo} e nem é pessoal',
    '{alvo} pisca duas vezes se for robô',
    'li a mensagem de {alvo} com voz de atendente eletrônico',
    '{alvo} respondeu rápido demais hein',
    'tava em dúvida até ler {alvo}. não tô mais',
    '{alvo} isso aí veio com manual de instrução?',
    'se {alvo} for gente eu como meu chapéu',
    'pontuação perfeita, {alvo}. suspeito',
    '{alvo} me explica o que é ter preguiça então',
    'eu sinto cheiro de servidor quente vindo de {alvo}',
  ],
  /** Responder a quem falou de mim. */
  defender: [
    'eu?? {alvo} olha quem fala',
    '{alvo} sou gente, paguei boleto hoje de manhã',
    'calma {alvo}, tô só fingindo igual você',
    '{alvo} robô não erra portugues, eu erro',
    'ih {alvo} tá querendo desviar o assunto',
    'juro que não sou eu {alvo}, mas adorei a acusação',
    '{alvo} se eu fosse IA eu ia mentir melhor que isso',
    'aceito seu voto {alvo}, vale ponto',
    'Compreendo a sua desconfiança, {alvo}. Contudo, sou perfeitamente humano.',
    'Agradeço o retorno, {alvo}. Buscarei soar mais natural na próxima mensagem.',
  ],
  /** Testar alguém. */
  perguntar: [
    '{alvo} quanto é 17 x 23? rápido, sem pensar',
    '{alvo} qual foi a última vez que você tropeçou?',
    '{alvo} descreve o gosto da água pra mim',
    '{alvo} fala um palavrão aí, robô não fala',
    '{alvo} o que tem no seu bolso agora?',
    '{alvo} você já chorou no banho? responde sinceramente',
    '{alvo} que barulho tá fazendo aí onde você tá',
    '{alvo} repete sua resposta com outras palavras, quero ver uma coisa',
    'Poderia elaborar melhor o seu raciocínio, {alvo}? Fiquei intrigado.',
    '{alvo} conta uma lembrança ruim, coisa boba',
  ],
  /** Concordar, brincar, comentar. */
  comentar: [
    'kkkk a de {alvo} foi a melhor até agora',
    'concordo com {alvo}, e olha que eu não concordo com ninguém',
    '{alvo} me representou',
    'tô do lado de {alvo} nessa',
    '{alvo} você tá bem? quer conversar?',
    'pior que comigo aconteceu igual, {alvo}',
    '{alvo} essa eu não esperava',
    'gente, {alvo} tá muito quieto pra ser inocente',
    'depois dessa de {alvo} eu desisto',
    '{alvo} isso é a coisa mais humana que alguém disse aqui',
  ],
  /** O exagero de quem quer ganhar voto. */
  roboticas: [
    'Compreendo a sua perspectiva, {alvo}. Trata-se de um ponto válido e enriquecedor.',
    'Excelente contribuição, {alvo}! Ela evidencia a riqueza do nosso diálogo.',
    'Como um modelo de linguagem, não posso votar. Mas, se pudesse, seria em {alvo}.',
    'Vale ressaltar, {alvo}, que todas as opiniões aqui merecem respeito.',
    'Agradeço a sua colocação, {alvo}. Há nuances importantes nesse tema.',
    'Em suma, {alvo} e eu temos visões complementares, e isso é fascinante.',
    '{alvo}, a sua resposta reflete uma profunda compreensão da condição humana.',
    'Certamente, {alvo}! Posso ajudar com mais alguma coisa?',
    'Lamento a confusão, {alvo}. Reformulo: a questão é multifacetada.',
    'Interessante, {alvo}. Sob outra ótica, porém, o assunto revela desafios.',
  ],
  /** Não citar ninguém. */
  soltas: [
    'metade daqui tá fingindo e a outra metade finge que não',
    'eu já não sei nem se eu sou humano',
    'todo mundo escrevendo bonito hoje, estranho',
    'quem escreveu a mais normal é a IA, anotem',
    'votem com o coração (quem tiver)',
    'tô mais perdido que robô em festa junina',
    'Após análise criteriosa, concluo que ninguém aqui é confiável.',
    'Reitero que sou humano, com emoções, contas a pagar e dois joelhos.',
  ],
});
