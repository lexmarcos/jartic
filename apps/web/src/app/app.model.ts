import { QueryClient } from '@tanstack/react-query';

/** Cliente do TanStack Query compartilhado por toda a aplicação. */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: 1,
        staleTime: 2000,
        refetchOnWindowFocus: false,
      },
    },
  });
}
