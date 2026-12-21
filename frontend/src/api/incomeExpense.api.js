import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import api from "./api";

// ---------- requests ----------

// Drop empty filter values so the URL only carries what is set.
const cleanParams = (filters = {}) =>
  Object.fromEntries(
    Object.entries(filters).filter(
      ([, v]) => v !== "" && v !== null && v !== undefined,
    ),
  );

const listEntries = async (filters) =>
  (await api.get("/transactions", { params: cleanParams(filters) })).data;

const createEntry = async (payload) =>
  (await api.post("/transactions", payload)).data;

const updateEntry = async ({ id, ...payload }) =>
  (await api.patch(`/transactions/${id}`, payload)).data;

const deleteEntry = async (id) =>
  (await api.delete(`/transactions/${id}`)).data;

// ---------- hooks ----------

// Every income/expense change affects transaction lists, analytics (under the
// "transactions" key), budgets, savings availability and reports. Wallet
// balances only change when the entry is linked to a wallet.
export function useInvalidateAfterEntry() {
  const queryClient = useQueryClient();
  return (walletLinked) => {
    queryClient.invalidateQueries({ queryKey: ["transactions"] });
    queryClient.invalidateQueries({ queryKey: ["budgets"] });
    queryClient.invalidateQueries({ queryKey: ["savings-goals"] });
    queryClient.invalidateQueries({ queryKey: ["reports"] });
    queryClient.invalidateQueries({ queryKey: ["categories", "expense-options"] });
    if (walletLinked) {
      queryClient.invalidateQueries({ queryKey: ["wallets"] });
      queryClient.invalidateQueries({ queryKey: ["wallet"] });
    }
  };
}

export function useIncomeExpenses(filters) {
  return useQuery({
    queryKey: ["transactions", "income-expense", filters],
    queryFn: () => listEntries(filters),
    placeholderData: keepPreviousData,
  });
}

export function useCreateIncomeExpense() {
  const invalidate = useInvalidateAfterEntry();
  return useMutation({
    mutationFn: createEntry,
    onSuccess: (entry) => invalidate(entry?.walletLinked),
  });
}

export function useUpdateIncomeExpense() {
  const invalidate = useInvalidateAfterEntry();
  return useMutation({
    mutationFn: updateEntry,
    onSuccess: (entry) => invalidate(entry?.walletLinked),
  });
}

export function useDeleteIncomeExpense() {
  const invalidate = useInvalidateAfterEntry();
  return useMutation({
    mutationFn: deleteEntry,
    onSuccess: (result) => invalidate(Boolean(result?.walletId)),
  });
}
