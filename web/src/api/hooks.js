import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSnackbar } from 'notistack';
import api, { cleanParams, errorMessage } from './client';

export function useApiQuery(key, url, params = {}, options = {}) {
  return useQuery({
    queryKey: [key, url, params],
    queryFn: () => api.get(url, { params: cleanParams(params) }).then((res) => res.data),
    ...options,
  });
}

/**
 * Wraps a request function with snackbar feedback and query invalidation.
 * `request` receives the mutation variables and must return an axios promise.
 */
export function useApiMutation(request, { invalidate = [], success, onSuccess } = {}) {
  const queryClient = useQueryClient();
  const { enqueueSnackbar } = useSnackbar();
  return useMutation({
    mutationFn: (vars) => request(vars).then((res) => res.data),
    onSuccess: (data, vars) => {
      invalidate.forEach((key) => queryClient.invalidateQueries({ queryKey: [key] }));
      if (success) enqueueSnackbar(typeof success === 'function' ? success(data) : success, { variant: 'success' });
      onSuccess?.(data, vars);
    },
    onError: (error) => enqueueSnackbar(errorMessage(error), { variant: 'error' }),
  });
}

export const useBranches = () => useApiQuery('branches', '/branches');
