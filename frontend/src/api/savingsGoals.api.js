import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import api from "./api";

// ---------- requests ----------

const getGoals = async () => (await api.get("/savings-goals")).data;

const getGoal = async (id) => (await api.get(`/savings-goals/${id}`)).data;

const createGoal = async (payload) =>
  (await api.post("/savings-goals", payload)).data;

const updateGoal = async ({ id, ...payload }) =>
  (await api.patch(`/savings-goals/${id}`, payload)).data;

const deleteGoal = async (id) =>
  (await api.delete(`/savings-goals/${id}`)).data;

const allocateFunds = async ({ id, amount, note }) =>
  (await api.post(`/savings-goals/${id}/allocate`, { amount, note })).data;

const deallocateFunds = async ({ id, amount, note }) =>
  (await api.post(`/savings-goals/${id}/deallocate`, { amount, note })).data;

// ---------- hooks ----------

// Allocations are virtual: they never touch wallet balances, so only the
// savings-goal queries need refreshing.
function useInvalidateGoals() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ["savings-goals"] });
}

export function useSavingsGoals() {
  return useQuery({ queryKey: ["savings-goals"], queryFn: getGoals });
}

// One goal plus its allocation history.
export function useSavingsGoal(id) {
  return useQuery({
    queryKey: ["savings-goals", id],
    queryFn: () => getGoal(id),
    enabled: Boolean(id),
  });
}

export function useCreateSavingsGoal() {
  const onSuccess = useInvalidateGoals();
  return useMutation({ mutationFn: createGoal, onSuccess });
}

export function useUpdateSavingsGoal() {
  const onSuccess = useInvalidateGoals();
  return useMutation({ mutationFn: updateGoal, onSuccess });
}

export function useDeleteSavingsGoal() {
  const onSuccess = useInvalidateGoals();
  return useMutation({ mutationFn: deleteGoal, onSuccess });
}

export function useAllocateFunds() {
  const onSuccess = useInvalidateGoals();
  return useMutation({ mutationFn: allocateFunds, onSuccess });
}

export function useDeallocateFunds() {
  const onSuccess = useInvalidateGoals();
  return useMutation({ mutationFn: deallocateFunds, onSuccess });
}
