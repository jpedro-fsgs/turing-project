# turing reverso

Um jogo de conversa em que todo mundo é gente, menos um. A sala procura a IA
escondida e, ao mesmo tempo, cada pessoa tenta se passar por ela: acertar quem é
a IA vale pontos, e ser confundido com ela também.

![A segunda fala de uma rodada. As mensagens de todos saem aos poucos, e no campo de escrita uma linha vermelha marca até onde o stream já publicou.](docs/partida.png)

## Jogar

Com o Node 22.9 ou mais novo:

```bash
npm install
npm start
```

Abra <http://localhost:3000>. **Treinar sozinho** começa na hora, com quatro
jogadores simulados e a IA, no ritmo mais calmo. **Criar sala** dá um código e um
link de convite, para até 10 pessoas. O mínimo é 3, e jogadores simulados podem
completar a mesa.

Sem credencial da Anthropic, a IA joga com frases prontas, o que basta para
conhecer o jogo. Para ela conversar de verdade:

```bash
ant auth login   # ou defina ANTHROPIC_API_KEY; ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
```

Num servidor, ponha a chave no `.env`. O `.env.example` traz todas as opções.

## Como é uma rodada

1. **Fala.** Aparece uma pergunta, e cada pessoa escreve a sua resposta. Depois de
   26 segundos, o texto de todos começa a ser publicado, token a token. Quem
   ainda escreve tem até o stream alcançar a palavra em andamento. Se for
   alcançado, a mensagem sai cortada.
2. **Segunda fala.** O mesmo, agora respondendo aos outros. `@` menciona alguém.
3. **Voto.** Secreto: quem é a IA?
4. **Resultado.** Quem era a IA e quantos votos cada um levou.

Nomes e desenhos são sorteados de novo a cada rodada, e cada pessoa vê os seus: a
Raposa de uma tela é outra pessoa na tela ao lado. Combinar voto por nome não
funciona, e quem é quem só aparece no fim da partida. A menção com `@` chega
traduzida para o nome que cada um vê. Um nome escrito sem `@`, não.

| O que aconteceu na rodada | Pontos |
|---|---|
| Você votou na IA | 3 |
| Alguém votou em você | 1 por voto, até 3 |
| Para a IA: uma pessoa não votou nela | 2 |

Enquanto você escreve, o jogo sugere palavras que os modelos adoram. São poucas
por partida: uma por rodada e mais uma. Dá para gastar cedo e criar fama, ou
guardar para o fim.

Quem comanda a sala escolhe as regras:

| Regra | Opções |
|---|---|
| Modo | Clássico, ou eliminação: o mais votado sai, a sala vence se tirar as IAs, e empate não tira ninguém |
| IAs na mesa | Uma, duas ou surpresa, de nenhuma a duas por rodada. Na surpresa, cada IA ocupa o lugar de uma pessoa, que só vota, e dá para votar em "nenhuma IA" |
| Rodadas e falas | 3, 5 ou 7 rodadas, com 1 a 3 falas cada |
| Ritmo | 18, 26 ou 40 segundos antes do stream |
| Assunto | Pergunta sorteada ou conversa livre |
| Texto | Como cada um escreve, ou igual para todos: minúsculas e sem acento |

A partida padrão tem 5 rodadas e dura uns dez minutos.

## Pôr no ar

```bash
cp .env.example .env
docker compose up -d --build
```

O compose guarda as partidas gravadas num volume. Sem Docker, `npm ci --omit=dev`
e `npm start` fazem o mesmo.

Na frente do jogo, use um proxy com HTTPS que repasse WebSocket. Fora do
`localhost`, os navegadores só copiam o convite com um clique em página HTTPS;
sem ela, o link aparece para ser copiado à mão. Com o Caddy, num domínio próprio:

```
jogo.exemplo.com {
	reverse_proxy 127.0.0.1:3000
}
```

Ou numa pasta de um site que já existe:

```
exemplo.com {
	redir /turing /turing/
	handle_path /turing/* {
		reverse_proxy 127.0.0.1:3000
	}
}
```

Antes de abrir para a internet, saiba que:

- Quem tem o endereço pode criar salas, e cada partida gasta a sua chave. Defina
  um limite de gasto no Console da Anthropic. `MAX_SALAS` limita quantas ficam
  abertas ao mesmo tempo.
- As salas vivem na memória de um processo só. Reiniciar o servidor encerra as
  partidas em andamento.
- `/saude` mostra as salas abertas e quantas chamadas e tokens a IA gastou desde
  que o servidor subiu.

| Variável | Padrão | Para quê |
|---|---|---|
| `ANTHROPIC_API_KEY` | | Chave da API. Sem credencial, valem as frases prontas |
| `MODELO_IA` | `claude-opus-5-6` | Modelo que joga. `nenhum` usa sempre frases prontas |
| `ESFORCO_IA` | `low` | Quanto o modelo pensa: `low`, `medium` ou `high` |
| `PORT` | `3000` | Porta |
| `ENDERECO` | todos | Endereço em que escutar |
| `MAX_SALAS` | `50` | Salas abertas ao mesmo tempo |
| `PASTA_DADOS` | `dados` | Onde gravar as partidas. `nenhuma` desliga a gravação |

## Só o treino, sem servidor

`npm run demo` junta em `demo/pronta/` uma página que roda inteira no navegador,
só com o treino. Qualquer hospedagem de arquivos serve. Publicada como artifact no
claude.ai, a IA é o Claude de quem abriu a página, pelo plano da pessoa e com a
permissão dela. Em outro lugar, usa frases prontas. O vocabulário do tokenizador,
de 2 MB, vem do jsDelivr ou do unpkg.

## A IA

A IA recebe o que uma pessoa receberia: a pergunta, as mensagens com os nomes do
mapa dela, as menções traduzidas e quantos votos levou nas rodadas anteriores.
Não recebe quem é gente nem o voto de ninguém. O objetivo dela está no prompt,
em [`publico/jogo/prompt.js`](publico/jogo/prompt.js): pontuar por quem *não* vota
nela, no meio de gente que se finge de robô.

- **Estilo.** O servidor mede o jeito da sala (tamanho, maiúsculas, pontuação,
  gírias) e passa à IA, que imita. Erros de digitação só entram se os outros também
  erram.
- **Tempo.** O texto do modelo não aparece pronto. Ele é digitado letra a letra,
  na velocidade de uma pessoa, e o stream persegue a IA como persegue todo mundo.
- **Blefe.** A IA pode escolher deixar uma mensagem cortada, como quem não terminou
  a tempo. Você também pode: basta parar de escrever no meio.
- **Voto.** A IA vota, e o voto dela conta como o dos outros.
- **Falha.** Se o modelo demora ou dá erro, uma frase pronta entra no lugar e a
  partida segue. Se ele recusa uma mensagem por engano, a API passa o pedido a
  outro modelo na mesma chamada.

Uma partida padrão faz 15 chamadas por IA: duas mensagens e um voto por rodada,
com cerca de mil tokens de entrada em cada. O `claude-opus-5-6` exige que a
organização permita retenção de dados por 30 dias. Com retenção zero, use
`MODELO_IA=claude-opus-5-5`.

## Decisões

A ideia original deixava pontos em aberto. Ficaram assim:

- **O placar da IA é separado.** Com +2 por pessoa enganada, ela pode fazer 20
  pontos numa rodada de dez pessoas, e uma pessoa faz no máximo 6. Num ranking só,
  a IA ganharia quase sempre. O fim da partida diz se ela enganou a sala, e o pódio
  é das pessoas.
- **O tokenizador é o `o200k_base`, para todos.** O do Claude não é público. Como as
  mensagens da IA passam pelo mesmo caminho, o stream não denuncia ninguém.
  [Por que português gasta mais tokens](docs/bpe.md) mostra como ele funciona e
  o que isso muda na partida.
- **As identidades têm nome e desenho, sem cor própria.** No design system, cor
  quer dizer estado. Colorir jogadores confundiria os dois.
- **Mensagem cortada não é marcada para os outros.** Só quem escreveu sabe se foi
  alcançado. O resto da sala vê uma frase que para no meio, e pode ser blefe.

## Dados

Cada partida que termina vira linhas em dois arquivos JSON Lines, para estudar
como gente imita IA. A sala avisa antes, e quem comanda pode desligar.

- `mensagens.jsonl`: uma linha por mensagem, com a pergunta, o texto, quem escreveu
  (`humano`, `simulado` ou `ia`), a origem (o modelo ou as frases prontas), os
  tokens, se saiu cortada, se foi blefe, as palavras de IA usadas e quantos votos
  levou, de quantos possíveis.
- `partidas.jsonl`: uma linha por partida, com as regras, os votos e os pontos de
  cada rodada.

Os apelidos não são gravados. Cada pessoa vira `j1`, `j2` e assim por diante, com
numeração nova a cada partida. O texto das mensagens é gravado como foi escrito,
então pode trazer o que alguém contou sobre si.

## Código

```
publico/        a raiz do site
  jogo/         regras, partida e sala; roda no servidor e no navegador
  app/          telas e componentes, em Preact, sem etapa de build
  estilo/       Alvorada Apps e o estilo do jogo
servidor/       HTTP, WebSocket, Claude e gravação
demo/           a página do treino sem servidor
testes/         unidade, integração e partidas inteiras
docs/           o estudo do BPE
```

O servidor decide tudo, e cada pessoa recebe só o que pode saber. Uma partida
inteira roda em `publico/jogo/` sem rede nem disco, com relógio e sorteio
trocáveis, e é assim que os testes jogam dezenas delas em segundos.

```bash
npm test          # PARTIDAS=500 npm test joga uma bateria maior
npm run checar    # tipos, pelo JSDoc
npm run dev       # reinicia quando um arquivo muda
```

## Créditos

A interface segue o design system Alvorada Apps, com as fontes Funnel Display,
Geologica e Geist Mono, do Google Fonts. O jogo usa
[Preact](https://preactjs.com) e [htm](https://github.com/developit/htm), copiados
em `publico/vendor/`, além de [js-tiktoken](https://github.com/dqbd/tiktoken),
[ws](https://github.com/websockets/ws) e o SDK da Anthropic. A referência mais
próxima é *Human or Not*, da AI21 (2023), que era um contra um e sem gente
imitando IA.
