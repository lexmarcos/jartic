import { useEffect, useState } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';

import { enableGameAudio } from '../shared/audio/gameSounds';
import { createQueryClient } from './app.model';
import { AppView } from './app.view';

export function AppViewModel() {
  const [queryClient] = useState(createQueryClient);

  useEffect(() => enableGameAudio(), []);

  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AppView />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
