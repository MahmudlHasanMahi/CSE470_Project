import { useQuery } from "@tanstack/react-query";
import api from "./api";

// ---------- requests ---------- :)
const getMe = async () => (await api.get("/users/me")).data;
const getMyWallets = async () => (await api.get("/users/me/wallets")).data;
const getMyTransactions = async () =>
  (await api.get("/users/me/transactions")).data;
const getRecurringRecipients = async () =>
  (await api.get("/users/recurring-recipients")).data;
const getDepartmentMembers = async () =>
  (await api.get("/users/me/department-members")).data;

// ---------- hooks ---------- :)
export function useMe() {
  return useQuery({ queryKey: ["me"], queryFn: getMe });
}

export function useRecurringRecipients(enabled = true) {
  return useQuery({
    queryKey: ["recurring-recipients"],
    queryFn: getRecurringRecipients,
    enabled,
  });
}

export function useGetMyWallets() {
  return useQuery({
    queryKey: ["wallets", "me"],
    queryFn: getMyWallets,
    refetchInterval: 60_000,
  });
}

export function useGetMyTransactions() {
  return useQuery({
    queryKey: ["transactions", "me"],
    queryFn: getMyTransactions,
  });
}

export function useGetDepartmentMembers() {
  return useQuery({
    queryKey: ["users", "me", "department-members"],
    queryFn: getDepartmentMembers,
  });
}