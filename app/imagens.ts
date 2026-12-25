import assinaturaClara from './imagens/assinatura-claro.svg';
import assinaturaEscura from './imagens/assinatura-escuro.svg';
import marcaClara from './imagens/marca-claro.svg';
import marcaEscura from './imagens/marca-escuro.svg';

/** O build diz onde cada imagem está a partir do script, e a página não fica na pasta dele. */
const daqui = (caminho: string) => new URL(caminho, import.meta.url).href;

/** As imagens do Alvorada que têm uma versão para cada tema. */
export const MARCA = Object.freeze({ escura: daqui(marcaEscura), clara: daqui(marcaClara) });
export const ASSINATURA = Object.freeze({
  escura: daqui(assinaturaEscura),
  clara: daqui(assinaturaClara),
});
