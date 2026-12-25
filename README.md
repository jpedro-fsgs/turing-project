<img src="publico/img/app-192.png" alt="A logo: meio rosto é de uma pessoa fantasiada de robô, e o outro meio, de um robô fantasiado de pessoa." width="96">

# turing & turning

Um jogo de conversa em que todo mundo é gente, menos um. Há dois jeitos de se dar
bem, e os dois valem o mesmo: achar a IA escondida na sala, ou escrever de um jeito
que faça os outros acharem que a IA é você.

![A segunda fala de uma rodada. As mensagens de todos saem aos poucos, e no campo de escrita uma linha vermelha marca até onde o stream já publicou.](docs/partida.png)

## Jogar

Com o Node 22.18 ou mais novo:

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

## No celular

O jogo vai para a tela inicial e abre como aplicativo, sem a barra do navegador:

- **No Android**, toque em **Instalar**, no começo do jogo.
- **No iPhone e no iPad**, toque em **Compartilhar** e em **Adicionar à Tela de Início**.

Instalado, o treino funciona sem internet, com frases prontas. As salas precisam do
servidor. Durante a partida a tela não apaga, e quem fecha o aplicativo sem querer
volta para a mesma sala, se não demorar mais de meia hora.

O jogo abre do Chrome e do Edge 108, do Firefox 121 e do Safari 16 em diante. A
primeira visita baixa menos de 120 KB, e as seguintes, quase nada. Quem instala baixa
mais meio megabyte, uma vez só, para o treino.

## Como é uma rodada

1. **Fala.** Aparece uma pergunta, e cada pessoa escreve a sua resposta. Depois de
   26 segundos, o texto de todos começa a ser publicado, token a token. Quem
   ainda escreve tem até o stream alcançar a palavra em andamento. Se for
   alcançado, a mensagem sai cortada.
2. **Segunda fala.** O mesmo, agora respondendo aos outros. `@` menciona alguém.
3. **Voto.** Secreto: quem é a IA?
4. **Resultado.** Quem era a IA e quantos votos cada um levou.

As rodadas que passaram ficam à mão até o fim da partida, com o que cada um escreveu
e quem era a IA. Os nomes mudam de uma para a outra, e o jeito de escrever não:
serve para achar a IA, e também para passar por ela. A IA e os jogadores simulados
têm a mesma memória. Com o Claude na mesa, um combinado como “na próxima todo mundo
começa com abacaxi” não separa gente de IA: ela também ouviu.

Nomes e desenhos são sorteados de novo a cada rodada, e cada pessoa vê os seus: a
Raposa de uma tela é outra pessoa na tela ao lado. Combinar voto por nome não
funciona, e quem é quem só aparece no fim da partida. A menção com `@` chega
traduzida para o nome que cada um vê. Um nome escrito sem `@`, não.

| O que aconteceu na rodada | Pontos |
|---|---|
| Você votou na IA | 3 com até 5 suspeitos, 4 com até 8 e 5 com mais |
| Alguém votou em você | 1 por voto, até o que vale achar a IA |
| Para a IA: uma pessoa não votou nela | 2 |

No fim, cada pessoa vê como foi nos dois objetivos. **Passou pela IA** quem levou dos
outros mais votos do que a própria IA. No modo clássico, a sala vence se a maioria
dos votos foi na IA. Se não foi, alguém enganou a sala, e o título diz se foi a IA ou
uma pessoa.

Enquanto você escreve, o jogo sugere palavras que os modelos adoram. São poucas
por partida: uma por rodada e mais uma. Dá para gastar cedo e criar fama, ou
guardar para o fim.

Quem comanda a sala escolhe as regras:

| Regra | Opções |
|---|---|
| Modo | Clássico, ou eliminação: o mais votado sai, e empate não tira ninguém. Para vencer, a sala precisa achar IA duas vezes: as duas, ou a mesma, que tem uma vida extra |
| IAs na mesa | Uma, duas ou surpresa, de nenhuma a duas por rodada. Na surpresa, cada IA ocupa o lugar de uma pessoa, que só vota, e dá para votar em "nenhuma IA" |
| Rodadas e falas | 3, 5 ou 7 rodadas, com 1 a 3 falas cada |
| Ritmo | 18, 26 ou 40 segundos antes do stream. Sem pressa, são dois minutos, e a conversa anda antes se todos terminarem |
| Assunto | Pergunta sorteada ou conversa livre |
| Texto | Como cada um escreve, ou igual para todos: minúsculas e sem acento |

A partida padrão tem 5 rodadas e dura uns dez minutos. São 80 perguntas, e a sala
não repete nenhuma antes de passar por todas.

A qualquer momento, quem comanda pode trancar a sala, apagar uma mensagem da rodada,
tirar alguém ou encerrar a partida. Faz isso pelos nomes que vê, sem saber quem é quem.
Quem chega com a partida andando assiste da plateia e joga a próxima. Cada navegador
ocupa um lugar só, a menos que a sala desligue a regra.

## Pôr no ar

```bash
cp .env.example .env
docker compose up -d --build
```

O compose guarda as partidas gravadas num volume. Sem Docker, `npm ci` e `npm start`
fazem o mesmo. Onde só ficam as dependências de produção, monte antes com
`npm run build` e suba com `node dist/servidor.js`.

Para atualizar, rode o mesmo comando. O servidor para de abrir salas e espera até dez
minutos pelas partidas em andamento, então a troca pode demorar.

Na frente do jogo, use um proxy com HTTPS que repasse WebSocket. Fora do
`localhost`, os navegadores só deixam instalar o jogo, manter a tela acesa e copiar o
convite com um clique em página HTTPS; sem ela, o link aparece para ser copiado à
mão. Com o Caddy, num domínio próprio:

```
jogo.exemplo.com {
	reverse_proxy 127.0.0.1:3000
}
```

Ou numa pasta de um site que já existe, com `ENDERECO_PUBLICO=https://exemplo.com/turing`
no `.env`:

```
exemplo.com {
	redir /turing /turing/
	handle_path /turing/* {
		reverse_proxy 127.0.0.1:3000
	}
}
```

O convite mandado por um app de mensagem mostra o nome do jogo, o código da sala e
uma imagem.

Antes de abrir para a internet, saiba que:

- **Cada partida gasta a sua chave.** `MAX_CHAMADAS_DIA` põe um teto: passou dele, a
  IA joga com frases prontas até o dia virar. Defina também um limite de gasto no
  Console da Anthropic.
- **Quem tem o endereço pode criar salas.** `SENHA_SALAS` deixa isso só para quem
  você quiser, e quem recebe convite entra sem senha. Cada endereço de internet abre
  até 10 salas, e quem erra 20 códigos ou senhas em dez minutos precisa esperar.
- **Os limites dependem de saber quem chega.** Com uma CDN na frente do proxy, use
  `PROXIES=2`. Sem proxy nenhum, o Docker pode esconder o endereço de quem joga, e aí
  os limites por endereço não valem.
- **As salas vivem na memória de um processo só.** Um defeito numa sala fecha só
  aquela e vai para o log. Se o processo cai, as partidas se perdem.
- **`/saude` diz se o servidor está de pé.** Salas, chamadas e tokens só saem com a
  `SENHA_ADMIN`:

```bash
curl -H "Authorization: Bearer SUA_SENHA" https://jogo.exemplo.com/saude
```

Tudo se ajusta no `.env`:

| Variável | Padrão | Para quê |
|---|---|---|
| `ANTHROPIC_API_KEY` | | Chave da API. Sem credencial, valem as frases prontas |
| `MODELO_IA` | `claude-opus-5-6` | Modelo que joga. `nenhum` usa sempre frases prontas |
| `ESFORCO_IA` | `low` | Quanto o modelo pensa: `low`, `medium` ou `high` |
| `MAX_CHAMADAS_DIA` | `1000` | Chamadas à API por dia, em todas as salas. `0` não limita |
| `PORT` | `3000` | Porta |
| `ENDERECO` | todos | Endereço em que escutar |
| `ENDERECO_PUBLICO` | o que o proxy diz | Por onde as pessoas chegam, com `https://` |
| `PROXIES` | `1` | Quantos proxies seus há na frente |
| `SENHA_SALAS` | | Pede senha a quem abre sala |
| `MAX_SALAS` | `50` | Salas abertas ao mesmo tempo |
| `MAX_SALAS_POR_ENDERECO` | `10` | O mesmo, por endereço de internet. `0` não limita |
| `SENHA_ADMIN` | | Libera os números de `/saude` |
| `MINUTOS_PARA_DESLIGAR` | `10` | Quanto esperar pelas partidas antes de desligar |
| `PASTA_DADOS` | `dados` | Onde gravar as partidas. `nenhuma` desliga a gravação |
| `DIAS_DADOS` | `180` | Por quantos dias guardar. `0` guarda para sempre |

## Só o treino, sem servidor

`npm run demo` junta em `dist/demo/` uma página que roda inteira no navegador,
só com o treino. Qualquer hospedagem de arquivos serve. Publicada como artifact no
claude.ai, a IA é o Claude de quem abriu a página, pelo plano da pessoa e com a
permissão dela. Em outro lugar, usa frases prontas. O vocabulário do tokenizador vai na
mesma pasta, em JSON: 1,5 MB, ou 0,6 MB onde a hospedagem comprime.

## A IA

A IA recebe o que uma pessoa receberia: a pergunta, as mensagens com os nomes do
mapa dela, as menções traduzidas e as rodadas passadas como ela as viu. Não recebe
quem é gente nem quem votou em quem. O objetivo dela está no prompt, em
[`jogo/prompt.ts`](jogo/prompt.ts): pontuar por quem *não* vota
nela, no meio de gente que se finge de robô.

- **Memória.** Ela lembra o que todos disseram nas rodadas que acabaram, inclusive o
  que combinaram. E sabe que, depois da revelação, uns procuram o jeito dela e outros
  o imitam.
- **Personagem.** Antes da primeira mensagem de cada rodada, ela decide quem vai ser,
  e segue esse plano até a votação. Na rodada seguinte, é outra pessoa.
- **Estilo.** O servidor mede o jeito da sala (tamanho, maiúsculas, pontuação,
  gírias, erros de digitação e silêncios) e passa à IA, que imita.
- **Tempo.** O texto do modelo não aparece pronto. Ele é digitado letra a letra,
  na velocidade de uma pessoa, e o stream persegue a IA como persegue todo mundo.
- **Blefe.** A IA pode deixar uma mensagem cortada de propósito, como quem não
  terminou a tempo, ou ficar em silêncio. Você também pode: basta parar de escrever.
- **Voto.** A IA vota, e o voto dela conta como o dos outros.
- **Falha.** Se o modelo demora ou dá erro, uma frase pronta entra no lugar e a
  partida segue. Se a API cai, o servidor tenta de novo a cada cinco minutos. Se o
  modelo recusa uma mensagem por engano, a API passa o pedido a outro na mesma
  chamada.

Os jogadores simulados também usam o modelo, numa chamada só por fala, que escreve
por todos eles. Cada um tem temperamento, jeito de escrever e um critério próprio
para votar, e às vezes também finge ser IA. Eles não sabem quem é a IA.

Uma partida padrão faz 15 chamadas por IA, duas mensagens e um voto por rodada, e
mais 10 se houver simulados. Cada uma leva de mil a três mil tokens de entrada,
porque as rodadas passadas vão junto; a parte que se repete é marcada para a memória
de prompt da API, que cobra menos pela releitura. O `claude-opus-5-6` exige que a
organização permita retenção de dados por 30 dias. Com retenção zero, use
`MODELO_IA=claude-opus-5-5`.

## Decisões

A ideia original deixava pontos em aberto. Ficaram assim:

- **Achar e se disfarçar valem o mesmo.** Os votos que alguém recebe rendem no máximo
  o que vale achar a IA. Com mais suspeitos, achar é mais difícil e vale mais, e o teto
  do disfarce sobe junto.
- **O placar da IA é separado.** Com +2 por pessoa enganada, ela pode fazer 20
  pontos numa rodada de dez pessoas, e uma pessoa faz no máximo 10. Num ranking só,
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
- **Combinar por fora do jogo funciona.** Os nomes mudam em cada tela, mas o texto é o
  mesmo: “a minha é a do jabuti”, num app de mensagem, basta para trocar votos. Não há
  como impedir. Valendo prêmio, joguem na mesma sala, com um aparelho por pessoa.

## Dados

Cada partida que termina vira um arquivo em `dados/partidas/`, para estudar como
gente imita IA. A sala avisa antes, e quem comanda pode desligar. Depois de 180 dias,
o arquivo some sozinho.

Os apelidos não são gravados. Cada pessoa vira `j1`, `j2` e assim por diante, com
numeração nova a cada partida. O texto das mensagens é gravado como foi escrito,
então pode trazer o que alguém contou sobre si. Por isso o fim da partida mostra o
número dela, e com ele se apaga:

```bash
docker compose exec jogo node dist/dados.js apagar K7QF-3MXD
```

Para estudar, junte tudo em dois arquivos JSON Lines:

```bash
docker compose exec jogo node dist/dados.js juntar /tmp/estudo
```

```bash
docker compose cp jogo:/tmp/estudo .
```

- `mensagens.jsonl`: uma linha por mensagem, com a pergunta, o texto, quem escreveu
  (`humano`, `simulado` ou `ia`), a origem (o modelo ou as frases prontas), os
  tokens, se saiu cortada, se foi blefe, as palavras de IA usadas e quantos votos
  levou, de quantos possíveis.
- `partidas.jsonl`: uma linha por partida, com as regras, os votos e os pontos de
  cada rodada.

Sem Docker, os comandos são `npm run dados -- apagar` e `npm run dados -- juntar`.
Quem guarda conversas de outras pessoas responde por elas: veja o que a LGPD pede
antes de convidar desconhecidos.

## Código

```
jogo/           regras, partida e sala; roda no servidor e no navegador
app/            telas e componentes, em Preact, o estilo e o que fica guardado no aparelho
servidor/       HTTP, WebSocket, Claude e gravação
publico/        o que o site serve sem mexer, como as imagens
demo/           a página do treino sem servidor
testes/         unidade, integração, partidas inteiras, navegador e desempenho
ferramentas/    o que monta o site e desenha as imagens
docs/           o estudo do BPE
dist/           o que vai ao ar, montado por npm run build
```

O servidor decide tudo, e cada pessoa recebe só o que pode saber. Uma partida
inteira roda em `jogo/` sem rede nem disco, com relógio e sorteio trocáveis, e é
assim que os testes jogam dezenas delas em segundos.

É tudo TypeScript. O Node roda os arquivos `.ts` como estão, e o esbuild junta o
site e o servidor em `dist/`.

```bash
npm run dev        # refaz o site e reinicia o servidor quando um arquivo muda
npm run tipos      # confere os tipos
npm run lint       # confere o código e a formatação
npm run formatar   # arruma a formatação
npm run imagens    # desenha de novo os ícones, a imagem do convite e a deste texto
```

A logo e os bichos são feitos de pontos, em `app/desenhos.ts`. Quem mudar a logo roda
`npm run imagens`, e os ícones mudam junto.

## Testes

```bash
npm test                      # regras, servidor e partidas inteiras; PARTIDAS=500 npm test joga mais
npm run navegador             # as telas, em Chromium, Firefox e WebKit
npm run navegador:antigos     # uma partida no Chrome 108, no Firefox 121 e no Safari 16
npm run cobertura             # o mesmo que npm test, e quanto do código ele exercita
npm run cobertura:navegador   # o mesmo para as telas, só no Chromium
npm run desempenho            # servidor cheio, rede e celular fraco
```

Os de tela usam os navegadores do Playwright: antes da primeira vez, `npx playwright
install`. Os antigos vêm em imagens Docker, na primeira vez que se pede. A cobertura tem
mínimo, de 99% das linhas do jogo e do servidor e de 95% do código das telas. O
desempenho tem limite, e o que passa dele reprova:

| O que se mede | Limite |
|---|---|
| Primeira visita e as seguintes | 120 KB e 2 KB |
| Tela pronta num celular fraco, com 4G ruim | 2,5 s, ou 1 s se o jogo já está guardado |
| Da tecla à letra, no mesmo celular | 0,2 s |
| Um quadro, com onze mensagens saindo ao mesmo tempo | 0,1 s |
| Servidor com 50 salas cheias | 40% de um processador e 250 MB |
| Rede, por pessoa e rodada | 30 KB |

A cada push, o GitHub Actions confere lint e tipos, roda os testes no Node 22 e no da
imagem Docker, joga nos navegadores de hoje e nos antigos, mede o desempenho e sobe a
imagem com os comandos de [Pôr no ar](#pôr-no-ar). O Dependabot abre pedidos de
atualização das dependências.

## Design system

`app/estilo/alvorada.css` é cópia fiel do `components/bundle.css` do Alvorada Apps,
e `tokens.css` sai do `tokens.json`. Os dois vieram da versão 5, de 10/12/2026. Quando
o design system mudar, compare e copie de novo; o que é do jogo fica em `jogo.css`.

## Créditos

A interface segue o design system Alvorada Apps, com as fontes Funnel Display,
Geologica e Geist Mono, que vão junto com o jogo sob a licença SIL Open Font. O jogo usa
[Preact](https://preactjs.com), [ws](https://github.com/websockets/ws), o SDK da
Anthropic e o vocabulário do [tiktoken](https://github.com/openai/tiktoken), da OpenAI,
tirado do pacote [js-tiktoken](https://github.com/dqbd/tiktoken). A referência mais
próxima é *Human or Not*, da AI21 (2023), que era um contra um e sem gente
imitando IA.
