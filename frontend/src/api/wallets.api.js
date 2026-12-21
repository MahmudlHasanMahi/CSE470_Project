import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

import api from "./api";

// ---------- requests ----------

const getWalletTransactions = async (walletId) =>
  (await api.get(`/wallets/${walletId}/transactions`)).data;

const getWalletMembers = async (walletId) =>
  (await api.get(`/wallets/${walletId}/members`)).data;

const addWalletMember = async ({ walletId, ...payload }) =>
  (await api.post(`/wallets/${walletId}/members`, payload)).data;

const updateWalletMember = async ({ walletId, memberId, ...payload }) =>
  (await api.patch(`/wallets/${walletId}/members/${memberId}`, payload)).data;

const bulkFreezeWallets = async (payload) =>
  (await api.patch("/wallets/freeze", payload)).data;

const freezeWalletMembers = async ({ walletId, ...payload }) =>
  (await api.patch(`/wallets/${walletId}/members/freeze`, payload)).data;

const adjustWalletMemberLimits = async ({ walletId, ...payload }) =>
  (await api.patch(`/wallets/${walletId}/members/limits`, payload)).data;

const topUpWallet = async ({ walletId, amount }) =>
  (await api.post(`/wallets/${walletId}/topup`, { amount })).data;

const createWallet = async (payload) =>
  (await api.post("/wallets", payload)).data;

const getWalletById = async (walletId) =>
  (await api.get(`/wallets/${walletId}`)).data;

const getExternalAccountById = async (accountId) =>
  (await api.get(`/wallets/external-accounts/${accountId}`)).data;

const getTransferTargets = async (search = "") =>
  (
    await api.get("/wallets/transfer-targets", {
      params: search ? { q: search } : undefined,
    })
  ).data;

export const createExternalAccount = async (data) => {
  const response = await api.post("/wallets/external-accounts", data);
  return response.data;
};

// ---------- hooks ----------

export function useWalletTransactions(walletId) {
  return useQuery({
    queryKey: ["transactions", "wallet", walletId],
    queryFn: () => getWalletTransactions(walletId),
    enabled: !!walletId,
  });
}

export function useWalletMembers(walletId) {
  return useQuery({
    queryKey: ["wallet", walletId, "members"],
    queryFn: () => getWalletMembers(walletId),
    enabled: !!walletId,
  });
}

export function useAddWalletMember() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: addWalletMember,
    onSuccess: (_data, { walletId }) => {
      queryClient.invalidateQueries({
        queryKey: ["wallet", walletId, "members"],
      });
      queryClient.invalidateQueries({ queryKey: ["wallets"] });
    },
  });
}

export function useUpdateWalletMember() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: updateWalletMember,
    onSuccess: (_data, { walletId }) => {
      queryClient.invalidateQueries({
        queryKey: ["wallet", walletId, "members"],
      });
    },
  });
}

export function useBulkFreezeWallets() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: bulkFreezeWallets,
    onSuccess: (_data, { walletIds = [] }) => {
      queryClient.invalidateQueries({ queryKey: ["wallets"] });
      walletIds.forEach((walletId) =>
        queryClient.invalidateQueries({ queryKey: ["wallet", walletId] }),
      );
      queryClient.invalidateQueries({ queryKey: ["transactions"] });
    },
  });
}

export function useFreezeWalletMembers() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: freezeWalletMembers,
    onSuccess: (_data, { walletId }) => {
      queryClient.invalidateQueries({
        queryKey: ["wallet", walletId, "members"],
      });
      queryClient.invalidateQueries({ queryKey: ["wallets"] });
    },
  });
}

export function useAdjustWalletMemberLimits() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: adjustWalletMemberLimits,
    onSuccess: (_data, { walletId }) => {
      queryClient.invalidateQueries({
        queryKey: ["wallet", walletId, "members"],
      });
    },
  });
}

export function useTopUpWallet() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: topUpWallet,

    onSuccess: (_data, { walletId }) => {
      queryClient.invalidateQueries({ queryKey: ["wallets"] });
      queryClient.invalidateQueries({ queryKey: ["wallet", walletId] });
      queryClient.invalidateQueries({
        queryKey: ["transactions", "wallet", walletId],
      });
      queryClient.invalidateQueries({ queryKey: ["transactions", "me"] });
    },
  });
}

export function useCreateWallet() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createWallet,

    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["wallets"] });
    },
  });
}

export function useTransferTargets(search = "") {
  const query = search.trim();

  return useQuery({
    queryKey: ["wallets", "transfer-targets", query],
    queryFn: () => getTransferTargets(query),
    placeholderData: (previous) => previous,
  });
}

export function useWallet(walletId) {
  return useQuery({
    queryKey: ["wallet", walletId],
    queryFn: () => getWalletById(walletId),
    enabled: !!walletId,
    retry: false,
  });
}

export function useExternalAccount(accountId) {
  return useQuery({
    queryKey: ["externalAccount", accountId],
    queryFn: () => getExternalAccountById(accountId),
    enabled: !!accountId,
    retry: false,
  });
}

export function useCreateExternalAccount() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createExternalAccount,

    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["externalAccount"],
      });
    },
  });
}
