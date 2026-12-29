import { useEffect, useState } from 'react';

/** Paged list with a status filter that reloads when `version` changes. */
export function usePaged<T>(load: (page: number, status: string | undefined) => Promise<{ rows: T[]; total: number }>, version: number) {
  const [rows, setRows] = useState<T[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    setLoading(true);
    void load(page, status)
      .then((result) => {
        if (active) {
          setRows(result.rows);
          setTotal(result.total);
        }
      })
      .catch(() => undefined)
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, status, version]);
  return { rows, total, page, setPage, status, setStatus, loading };
}
