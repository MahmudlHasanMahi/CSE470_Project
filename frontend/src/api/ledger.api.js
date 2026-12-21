import api from "./api"
import {useQuery, useMutation, useQueryClient} from "@tanstack/react-query"


const toParams = (filters = {}) =>
  Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== "" && value != null));

export const useLedger = (page = 1, limit = 20, filters = {}) =>
  useQuery({
    queryKey: ['ledger', page, limit, filters],
    queryFn: () =>
      api.get('/ledger', { params: { page, limit, ...toParams(filters) } }).then((r) => r.data),
    refetchInterval: 60_000,
    placeholderData: (previous) => previous, // keeps the old rows on screen while new ones load
  });

export const useTeamLedger = (page = 1, limit = 20, filters = {}) =>
  useQuery({
    queryKey: ['team-ledger', page, limit, filters],
    queryFn: () =>
      api.get('/ledger/team', { params: { page, limit, ...toParams(filters) } }).then((r) => r.data),
    refetchInterval: 60_000,
    placeholderData: (previous) => previous,
  });

// Every row matching the filters (used by CSV and the printable statement)
export const fetchLedgerExport = (team, filters = {}) =>
  api
    .get(team ? '/ledger/team/export' : '/ledger/export', { params: toParams(filters) })
    .then((r) => r.data);

export const useCreateLedgerEntry = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body) => api.post('/ledger', body).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ledger'] });
      qc.invalidateQueries({ queryKey: ['team-ledger'] });
    },
  });
};

export const useImportLedger = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body) => api.post('/ledger/import', body).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ledger'] });
      qc.invalidateQueries({ queryKey: ['team-ledger'] });
    },
  });
};

export const useSendLedgerPayment = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body) => api.post('/ledger/payments', body).then((r) => r.data),
    onSuccess: () => {
      ['ledger', 'team-ledger', 'wallets', 'transactions', 'budgets', 'recurring-recipients'].forEach(
        (key) => qc.invalidateQueries({ queryKey: [key] }),
      );
    },
  });
};