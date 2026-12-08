import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import api, { errorMessage } from './client';

/** Fetches `url` on screen focus; exposes refresh state for pull-to-refresh. */
export default function useFetch(url, params) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const paramsKey = JSON.stringify(params || {});
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback(
    async (isRefresh = false) => {
      if (!url) return;
      isRefresh ? setRefreshing(true) : setLoading(true);
      try {
        const response = await api.get(url, { params: JSON.parse(paramsKey) });
        if (mounted.current) {
          setData(response.data);
          setError(null);
        }
      } catch (err) {
        if (mounted.current) setError(errorMessage(err));
      } finally {
        if (mounted.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [url, paramsKey],
  );

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return { data, error, loading, refreshing, refresh: () => load(true), reload: load };
}
