import '@testing-library/jest-dom/vitest';

/*
 * O jsdom não implementa canvas, e o lottie-web pede um contexto 2D assim que
 * é carregado. Este contexto de mentira engole qualquer chamada — nenhum teste
 * verifica pixels, só que os componentes montam.
 */
const fakeContext = new Proxy(
  {},
  {
    get: () => () => undefined,
    set: () => true,
  },
);

HTMLCanvasElement.prototype.getContext = (() =>
  fakeContext) as unknown as typeof HTMLCanvasElement.prototype.getContext;
