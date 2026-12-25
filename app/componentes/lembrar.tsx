import { Component } from 'preact';
import type { FunctionComponent } from 'preact';

/**
 * O mesmo componente, que só redesenha quando recebe algo diferente. Durante o stream a
 * tela muda dezenas de vezes por segundo, e quase tudo nela continua igual.
 */
export function lembrar<P extends object>(Desenho: FunctionComponent<P>) {
  return class extends Component<P> {
    override shouldComponentUpdate(novas: Readonly<P>) {
      return mudou(this.props, novas);
    }

    override render() {
      return <Desenho {...this.props} />;
    }
  };
}

function mudou<P extends object>(antes: P, agora: P) {
  const chaves = Object.keys(agora) as (keyof P)[];
  return (
    chaves.length !== Object.keys(antes).length ||
    chaves.some((c) => !Object.is(antes[c], agora[c]))
  );
}
