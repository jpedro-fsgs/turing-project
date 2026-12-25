import assinaturaClara from './imagens/assinatura-claro.svg';
import assinaturaEscura from './imagens/assinatura-escuro.svg';

/** O build diz onde cada imagem está a partir do script, e a página não fica na pasta dele. */
const daqui = (caminho: string) => new URL(caminho, import.meta.url).href;

/** A assinatura do Alvorada, que tem uma versão para cada tema. */
export const ASSINATURA = Object.freeze({
  escura: daqui(assinaturaEscura),
  clara: daqui(assinaturaClara),
});
