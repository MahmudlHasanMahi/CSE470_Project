import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import api from "./api.js";
import { useRefreshFinancialData } from "./financial-health.api.js";

export const SHARED_EXPENSES_KEY = "shared-expenses";
export const SHARED_BALANCES_KEY = "shared-expense-balances";
export const IOU_NOTIFICATIONS_KEY = "iou-settlement-notifications";

const getBalances = async () => (await api.get("/balances")).data;
const getSharedExpenses = async () =>
  (await api.get("/shared-expenses")).data;
const getPeople = async (search) =>
  (
    await api.get("/shared-expenses/people", {
      params: search ? { search } : {},
    })
  ).data;
const getBalanceDetails = async (counterpartyId) =>
  (await api.get(`/balances/${counterpartyId}`)).data;

const invalidateBalances = (queryClient) =>
  queryClient.invalidateQueries({ queryKey: [SHARED_BALANCES_KEY] });
const invalidateExpenses = (queryClient) =>
  queryClient.invalidateQueries({ queryKey: [SHARED_EXPENSES_KEY] });
const invalidateIouNotifications = (queryClient) =>
  queryClient.invalidateQueries({ queryKey: [IOU_NOTIFICATIONS_KEY] });

export function useIouSettlementNotifications() {
  return useQuery({
    queryKey: [IOU_NOTIFICATIONS_KEY, "list"],
    queryFn: async () => (await api.get("/ious/notifications")).data,
    refetchInterval: 60_000,
  });
}

export function useUnreadIouSettlementNotificationCount() {
  return useQuery({
    queryKey: [IOU_NOTIFICATIONS_KEY, "unread-count"],
    queryFn: async () =>
      (await api.get("/ious/notifications/unread-count")).data.count,
    refetchInterval: 60_000,
  });
}

export function useMarkIouSettlementNotificationRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id) =>
      (await api.patch(`/ious/notifications/${id}/read`)).data,
    onSuccess: () => invalidateIouNotifications(queryClient),
  });
}

export function useMarkAllIouSettlementNotificationsRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () =>
      (await api.patch("/ious/notifications/read-all")).data,
    onSuccess: () => invalidateIouNotifications(queryClient),
  });
}

export function useBalances() {
  return useQuery({
    queryKey: [SHARED_BALANCES_KEY, "list"],
    queryFn: getBalances,
  });
}

export function useSharedExpenses() {
  return useQuery({
    queryKey: [SHARED_EXPENSES_KEY, "list"],
    queryFn: getSharedExpenses,
  });
}

export function useSharedExpensePeople(search = "") {
  const normalizedSearch = String(search || "").trim();
  return useQuery({
    queryKey: [SHARED_EXPENSES_KEY, "people", normalizedSearch],
    queryFn: () => getPeople(normalizedSearch),
    staleTime: 30_000,
  });
}

export function useBalanceDetails(counterpartyId, enabled = true) {
  return useQuery({
    queryKey: [SHARED_BALANCES_KEY, "person", counterpartyId],
    queryFn: () => getBalanceDetails(counterpartyId),
    enabled: Boolean(counterpartyId) && enabled,
  });
}

export function useCreateSharedExpense() {
  const queryClient = useQueryClient();
  const refreshFinancialData = useRefreshFinancialData();
  return useMutation({
    mutationFn: async (body) =>
      (await api.post("/shared-expenses", body)).data,
    onSuccess: async () => {
      await Promise.all([
        invalidateBalances(queryClient),
        invalidateExpenses(queryClient),
        refreshFinancialData(),
        queryClient.invalidateQueries({ queryKey: ["reports"] }),
        queryClient.invalidateQueries({ queryKey: ["budgets"] }),
      ]);
    },
  });
}

export function useCreateIou() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body) => (await api.post("/ious", body)).data,
    onSuccess: () => invalidateBalances(queryClient),
  });
}

export function useSettleBalance() {
  const queryClient = useQueryClient();
  const refreshFinancialData = useRefreshFinancialData();
  return useMutation({
    mutationFn: async ({ counterpartyId, ...body }) =>
      (
        await api.post(`/balances/${counterpartyId}/settle`, body)
      ).data,
    onSuccess: async () => {
      await Promise.all([
        invalidateBalances(queryClient),
        invalidateExpenses(queryClient),
        invalidateIouNotifications(queryClient),
        refreshFinancialData(),
        queryClient.invalidateQueries({ queryKey: ["reports"] }),
      ]);
    },
  });
}

export function useCancelIou() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (entryId) =>
      (await api.delete(`/ious/${entryId}`)).data,
    onSuccess: async () => {
      await Promise.all([
        invalidateBalances(queryClient),
        invalidateExpenses(queryClient),
      ]);
    },
  });
}
