import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import api from "./api";

// ---------- requests ---------- :)

const createTransaction = async (payload) =>
  (await api.post("/users/me/transactions", payload)).data;

const createCashTransaction = async ({ receipt, ...payload }) => {
  const formData = new FormData();
  Object.entries(payload).forEach(([key, value]) => {
    if (value !== undefined && value !== null) {
      formData.append(key, value);
    }
  });
  formData.append("receipt", receipt);
  return (await api.post("/users/me/transactions/cash", formData)).data;
};

export const getTransactionReceipt = async (id) =>
  (
    await api.get(`/users/me/transactions/${id}/receipt`, {
      responseType: "blob",
    })
  ).data;

export const uploadTransactionReceipt = async (id, file) => {
  const formData = new FormData();
  formData.append("receipt", file);
  return (await api.post(`/users/me/transactions/${id}/receipt`, formData))
    .data;
};

const getExpenseAnalytics = async (month) =>
  (await api.get("/users/me/transactions/analytics", { params: { month } }))
    .data;

const getMyApprovals = async () =>
  (await api.get("/users/me/approvals")).data;

const approveTransaction = async (id) =>
  (await api.post(`/users/me/approvals/${id}/approve`)).data;

const rejectTransaction = async (id) =>
  (await api.post(`/users/me/approvals/${id}/reject`)).data;

// ---------- hooks ---------- :)

function useInvalidateAfterTransaction() {
  const queryClient = useQueryClient();

  return () => {
    // ["transactions"] also covers ["transactions", "analytics"] (prefix match).
    queryClient.invalidateQueries({ queryKey: ["transactions"] });
    queryClient.invalidateQueries({ queryKey: ["wallets"] });
    queryClient.invalidateQueries({ queryKey: ["wallet"] });
    queryClient.invalidateQueries({ queryKey: ["budgets"] });
    queryClient.invalidateQueries({ queryKey: ["categories", "expense-options"] });
  };
}

export function useCreateTransaction() {
  const onSuccess = useInvalidateAfterTransaction();

  return useMutation({ mutationFn: createTransaction, onSuccess });
}

export function useCreateCashTransaction() {
  const onSuccess = useInvalidateAfterTransaction();

  return useMutation({ mutationFn: createCashTransaction, onSuccess });
}

export function useExpenseAnalytics(month) {
  return useQuery({
    queryKey: ["transactions", "analytics", month],
    queryFn: () => getExpenseAnalytics(month),
    placeholderData: keepPreviousData,
  });
}

export function useMyApprovals() {
  return useQuery({
    queryKey: ["approvals", "me"],
    queryFn: getMyApprovals,
    refetchInterval: 15000,
    refetchOnWindowFocus: true,
  });
}

export function useApproveTransaction() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: approveTransaction,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["approvals", "me"] });
      queryClient.invalidateQueries({ queryKey: ["transactions"] });
      queryClient.invalidateQueries({ queryKey: ["wallets"] });
      queryClient.invalidateQueries({ queryKey: ["wallet"] });
      queryClient.invalidateQueries({ queryKey: ["budgets"] });
    },
  });
}

export function useRejectTransaction() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: rejectTransaction,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["approvals", "me"] });
      queryClient.invalidateQueries({ queryKey: ["transactions"] });
    },
  });
}