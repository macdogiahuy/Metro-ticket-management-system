import { useCallback, useEffect, useState } from 'react';

export type ResourceStateKind = 'loading' | 'empty' | 'error' | 'success';

export function useMetroResource<T>(loader: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const load = useCallback(loader, deps);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const value = await load();
      setData(value);
      return value;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Không thể tải dữ liệu.');
      return null;
    } finally {
      setLoading(false);
    }
  }, [load]);

  useEffect(() => { void reload(); }, [reload]);

  const isEmpty = data == null || (Array.isArray(data) && data.length === 0)
    || (typeof data === 'object' && data !== null && 'items' in data && Array.isArray((data as { items: unknown[] }).items) && (data as { items: unknown[] }).items.length === 0);
  const status: ResourceStateKind = loading ? 'loading' : error ? 'error' : isEmpty ? 'empty' : 'success';
  return { data, loading, error, status, reload };
}
