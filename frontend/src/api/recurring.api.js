import api from './api'
import {useQuery, useMutation, useQueryClient} from "@tanstack/react-query"

export const useRecurring = () =>
  useQuery({ queryKey: ['recurring'], queryFn: () => api.get('/recurring-payments').then((r) => r.data) });

export const useCreateRecurring = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body) => api.post('/recurring-payments', body).then((r) => r.data),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['recurring'] }),
        qc.invalidateQueries({ queryKey: ['ledger'] }),
        qc.invalidateQueries({ queryKey: ['transactions', 'me'] }),
        qc.invalidateQueries({ queryKey: ['wallets'] }),
        qc.invalidateQueries({ queryKey: ['budgets'] }),
      ]);
    },
    onError: () => qc.invalidateQueries({ queryKey: ['recurring'] }),
  });
};

export const useSetRecurringStatus = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }) => api.patch(`/recurring-payments/${id}/status`, { status }).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['recurring'] });
      qc.invalidateQueries({ queryKey: ['payment-notifications'] });
      qc.invalidateQueries({ queryKey: ['ledger'] });
      qc.invalidateQueries({ queryKey: ['transactions', 'me'] });
      qc.invalidateQueries({ queryKey: ['wallets'] });
      qc.invalidateQueries({ queryKey: ['budgets'] });
    },
  });
};

export const useContinueRecurring = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, duration }) =>
      api.patch(`/recurring-payments/${id}/continue`, { duration }).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['recurring'] });
      qc.invalidateQueries({ queryKey: ['payment-notifications'] });
    },
  });
};


export const usePayRecurring = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => api.post(`/recurring-payments/${id}/pay`).then((r) => r.data),
    onSuccess: () => {
      ['recurring', 'payment-notifications', 'ledger', 'transactions', 'wallets', 'budgets'].forEach(
        (key) => qc.invalidateQueries({ queryKey: [key] }),
      );
    },
  });
};