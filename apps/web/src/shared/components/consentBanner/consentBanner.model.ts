/**
 * Escolha de consentimento do jogador (LGPD).
 *
 * O Jartic só mede audiência com o Google Analytics, então a escolha é
 * simples: aceitar ou recusar a medição. A decisão fica em `localStorage`
 * (`jartic:consent`), na mesma chave que o script do `index.html` lê de forma
 * síncrona para restaurar o estado antes do primeiro page_view.
 *
 * Anúncios nunca são veiculados, então `ad_storage`, `ad_user_data` e
 * `ad_personalization` ficam sempre negados; `functionality_storage` segue
 * concedido porque o jogo funciona sem rastreio.
 */
import { trackEvent } from '../../analytics/track';

export type ConsentChoice = 'accepted' | 'rejected';

export const CONSENT_KEY = 'jartic:consent';

const BASE_CONSENT = {
  ad_storage: 'denied',
  ad_user_data: 'denied',
  ad_personalization: 'denied',
  functionality_storage: 'granted',
} as const;

export function loadConsent(): ConsentChoice | null {
  try {
    const raw = window.localStorage.getItem(CONSENT_KEY);
    return raw === 'accepted' || raw === 'rejected' ? raw : null;
  } catch {
    return null;
  }
}

function setConsent(choice: ConsentChoice): void {
  try {
    window.localStorage.setItem(CONSENT_KEY, choice);
  } catch {
    // Armazenamento indisponível (modo privado, por exemplo): seguimos sem ele.
  }

  const analytics = choice === 'accepted' ? 'granted' : 'denied';
  window.gtag?.('consent', 'update', { ...BASE_CONSENT, analytics_storage: analytics });

  if (choice === 'accepted') {
    // O page_view inicial foi suprimido pela negação padrão: dispara de novo.
    window.gtag?.('event', 'page_view');
    // Precisa vir depois do `consent, update` acima: antes, o gtag descartaria.
    trackEvent('consent_accepted', {});
  }
}

export function acceptAnalytics(): void {
  setConsent('accepted');
}

export function rejectAnalytics(): void {
  setConsent('rejected');
}
