import { useEffect, useRef, useState } from 'preact/hooks';
import { deToque } from '../aparelho.ts';
import { Icone, Toast } from './basicos.tsx';

/** O convite da sala. No celular ele vai direto para o app de mensagem. */
export function Convite({ codigo }: { codigo: string }) {
  const [manda, setManda] = useState(() => 'share' in navigator && deToque());
  const endereco = new URL(`?sala=${codigo}`, document.baseURI).href;
  if (!manda) {
    return (
      <Copiar
        texto={endereco}
        botao="Copiar convite"
        feito="Convite copiado"
        aMao="Copie o endereço do convite"
      />
    );
  }
  const mandar = async () => {
    try {
      await navigator.share({ title: `Sala ${codigo} do Turing & Turning`, url: endereco });
    } catch (erro) {
      // Fechar a lista de apps também cai aqui, e não é defeito.
      if ((erro as Error).name !== 'AbortError') setManda(false);
    }
  };
  return (
    <button type="button" class="av-btn av-btn--secundaria" onClick={() => void mandar()}>
      <Icone nome="compartilhar" />
      Mandar convite
    </button>
  );
}

/** Um botão que copia um texto e avisa que copiou. */
export function Copiar({
  texto,
  botao,
  feito,
  aMao,
}: {
  texto: string;
  /** O que o botão diz. */
  botao: string;
  /** O aviso depois de copiar. */
  feito: string;
  /** O rótulo do campo, se for preciso copiar à mão. */
  aMao: string;
}) {
  const [copiado, setCopiado] = useState(0);
  const [falhou, setFalhou] = useState(false);
  const campo = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!copiado) return;
    const id = setTimeout(() => setCopiado(0), 5_000);
    return () => clearTimeout(id);
  }, [copiado]);
  // O botão sai e o campo entra no lugar dele, já selecionado: basta copiar.
  useEffect(() => campo.current?.focus(), [falhou]);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado((n) => n + 1);
    } catch {
      // Fora de HTTPS o navegador não deixa copiar: mostra o texto para copiar à mão.
      setFalhou(true);
    }
  };
  if (falhou) {
    return (
      <div class="av-campo convite">
        <label class="av-campo__rotulo" for="a-copiar">
          {aMao}
        </label>
        <input
          id="a-copiar"
          ref={campo}
          class="av-entrada av-entrada--mono"
          readonly
          value={texto}
          onFocus={(e) => e.currentTarget.select()}
        />
      </div>
    );
  }
  return (
    <>
      <button type="button" class="av-btn av-btn--secundaria" onClick={() => void copiar()}>
        <Icone nome="copiar" />
        {botao}
      </button>
      {copiado > 0 && <Toast key={copiado} texto={feito} />}
    </>
  );
}
