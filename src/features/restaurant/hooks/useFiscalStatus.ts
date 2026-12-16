import { useCallback, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { restaurantApi } from '@/api/services';
import { queryKeys } from '@/api/queryKeys';
import { FISCAL_OFF, type FiscalStatus } from '@/lib/fiscal';

/**
 * Whether this restaurant reports its bills to PRA, and how that is going.
 *
 * Polled only where it is switched on. A failed read — an older server, a
 * dropped connection — keeps what was last known rather than quietly selling
 * without the tax; the server refuses a bill that should have had it.
 */
export function useFiscalStatus() {
  const queryClient = useQueryClient();
  const [retrying, setRetrying] = useState(false);
  const query = useQuery({
    queryKey: queryKeys.fiscalStatus(),
    queryFn: () => restaurantApi.fiscalStatus(),
    retry: false,
    refetchInterval: (q) => ((q.state.data as FiscalStatus | undefined)?.enabled ? 60_000 : false),
  });

  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.fiscalStatus() });
  }, [queryClient]);

  const retry = useCallback(async () => {
    setRetrying(true);
    try {
      queryClient.setQueryData(queryKeys.fiscalStatus(), await restaurantApi.retryFiscal());
    } finally {
      setRetrying(false);
    }
  }, [queryClient]);

  return { status: query.data ?? FISCAL_OFF, refresh, retry, retrying };
}
