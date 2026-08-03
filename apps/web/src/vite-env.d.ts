/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/*
 * API global do Google Analytics (gtag.js), injetada pelo script do
 * index.html. `dataLayer` e `gtag` existem antes do bundle carregar.
 */
interface Window {
  dataLayer: unknown[];
  gtag?: (...args: unknown[]) => void;
}
