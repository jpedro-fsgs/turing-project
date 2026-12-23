# Por que português gasta mais tokens

No jogo, a mensagem de cada pessoa é publicada token a token, com um tokenizador
de verdade. Este texto explica como ele corta as palavras, quanto o português
paga a mais que o inglês e o que isso muda na partida.

## Como o BPE corta uma palavra

BPE quer dizer *byte pair encoding*. O vocabulário é aprendido antes, num corpus
enorme: começa com os 256 bytes possíveis e, a cada passo, ganha a junção do par
de pedaços vizinhos mais frequente. A ordem em que cada junção entrou é a
prioridade dela. O `o200k_base`, que o jogo usa, tem cerca de 200 mil entradas.

Para cortar um texto novo, o caminho é o mesmo:

1. O texto é separado em palavras, cada uma com o espaço que vem antes dela.
2. Cada palavra vira bytes. Letra sem acento é um byte, `ã` e `ç` são dois.
3. Junta-se o par vizinho de maior prioridade, e de novo, até nenhum par vizinho
   existir no vocabulário. Cada pedaço que sobra é um token.

Com ` geladeira`, no `o200k_base` (`␣` é o espaço, e o número é a ordem da
junção, menor primeiro):

| Pedaços | Junção |
|---|---|
| `␣` `g` `e` `l` `a` `d` `e` `i` `r` `a` | |
| `␣` `g` `el` `a` `d` `e` `i` `r` `a` | 296 |
| `␣` `g` `el` `ad` `e` `i` `r` `a` | 324 |
| `␣g` `el` `ad` `e` `i` `r` `a` | 329 |
| `␣g` `el` `ad` `e` `ir` `a` | 380 |
| `␣g` `el` `ade` `ir` `a` | 973 |
| `␣g` `el` `ade` `ira` | 2.633 |
| `␣gel` `ade` `ira` | 8.063 |
| `␣gel` `adeira` | 83.302 |

Não há entrada para `␣geladeira` inteira, então são dois tokens. Já ` coração`
começa com dez bytes, por causa do cedilha e do til, e chega a um token só: a
palavra é comum o bastante para ter entrada própria.

## Quanto o português paga

A medida usa a Declaração Universal dos Direitos Humanos inteira, em português
do Brasil (1.767 palavras) e em inglês (1.747), com três vocabulários da OpenAI,
do mais antigo ao mais novo:

| Vocabulário | Português | Inglês | Diferença | Palavras que cabem num token |
|---|---|---|---|---|
| `gpt2` (2019) | 2,23 por palavra | 1,11 | 2,0 vezes | 37% em português, 99% em inglês |
| `cl100k_base` (2022) | 1,67 | 1,13 | 1,5 vez | 60% e 97% |
| `o200k_base` (2024) | 1,33 | 1,13 | 1,2 vez | 83% e 97% |

O que explica a diferença:

- **O corpus.** Uma palavra só ganha entrada própria se aparecer muito, e o
  corpus tem muito mais inglês. É a causa principal, e a tabela mostra isso: a
  diferença encolhe a cada vocabulário maior e mais multilíngue.
- **A flexão.** *Speak* tem cinco formas. *Falar* tem dezenas, e cada uma
  concorre sozinha por uma entrada. As raras saem em raiz e terminação.
- **O acento.** Pesa menos do que parece. Tirar todos os acentos baixa a conta de
  2,23 para 2,08 no `gpt2`, mas no `o200k_base` ela sobe, de 1,33 para 1,38: o
  vocabulário aprendeu `coração`, e `coracao` é que ficou rara.

O texto veio do pacote `udhr` 6.0.0, do npm, e os vocabulários vêm com o
`js-tiktoken`. É um documento formal; conversa de chat dá outros números.

## O que muda no jogo

O stream anda por token, não por letra. Palavra comum passa rápido, e palavra
rara segura o stream:

| Palavra, no meio da frase | Tokens | No ritmo normal |
|---|---|---|
| `casa`, `certamente` | 1 | 0,4 s |
| `saudade`, `ademais` | 2 | 0,7 s |
| `multifacetado`, `outrossim` | 3 | 1,1 s |
| `intrinsecamente`, `jabuticaba` | 4 | 1,4 s |
| `paralelepípedo` | 5 | 1,8 s |

Ou seja, falar difícil faz você parecer IA e ainda compra tempo para terminar de
escrever.

Emoji pode passar de um token, e aí nenhum pedaço é um caractere completo. O jogo
espera o último para mostrar, como fazem os chats de verdade.

O tokenizador do Claude não é público. Por isso o mesmo `o200k_base` corta as
mensagens de todos, as da IA também: o ritmo e o tamanho dos pedaços não dizem
quem é quem.
