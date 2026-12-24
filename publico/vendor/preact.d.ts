/** Só o que este projeto usa do Preact e do htm. */

export interface No {
  type: unknown;
  props: Record<string, unknown>;
}
export type Filho = No | string | number | boolean | null | undefined | Filho[];

export function html(textos: TemplateStringsArray, ...valores: unknown[]): No;
export function render(no: Filho, raiz: Element): void;

export interface Ref<T> {
  current: T;
}
export function useRef<T>(inicial: T): Ref<T>;
export function useRef<T>(inicial: null): Ref<T | null>;

type Mudar<T> = (novo: T | ((antes: T) => T)) => void;
export function useState<T>(inicial: T | (() => T)): [T, Mudar<T>];

type Efeito = () => void | (() => void);
export function useEffect(efeito: Efeito, dependencias?: readonly unknown[]): void;
export function useLayoutEffect(efeito: Efeito, dependencias?: readonly unknown[]): void;
export function useMemo<T>(calcular: () => T, dependencias: readonly unknown[]): T;
