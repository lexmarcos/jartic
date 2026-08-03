import { useState } from 'react';

import { acceptAnalytics, loadConsent, rejectAnalytics } from './consentBanner.model';
import { ConsentBannerView } from './consentBanner.view';

export function ConsentBannerViewModel() {
  const [visible, setVisible] = useState(() => loadConsent() === null);

  if (!visible) return null;

  return (
    <ConsentBannerView
      onAccept={() => {
        acceptAnalytics();
        setVisible(false);
      }}
      onReject={() => {
        rejectAnalytics();
        setVisible(false);
      }}
    />
  );
}
