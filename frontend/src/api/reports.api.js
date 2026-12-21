import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import api from "./api";

// ---------- requests ----------

const getSummary = async ({ period, date }) =>
  (await api.get("/reports/summary", { params: { period, date } })).data;

// Either { month: "YYYY-MM" } (through month end) or { days: 30 }.
const getForecast = async ({ month, days }) =>
  (
    await api.get("/reports/forecast", {
      params: days ? { days } : { month },
    })
  ).data;

// Recurring payments share the "recurring" query key with the existing
// Recurring Payments page (recurring.api.js), so both stay in sync.
const createRecurring = async (payload) =>
  (await api.post("/recurring-payments", payload)).data;

const updateRecurring = async ({ id, ...payload }) =>
  (await api.patch(`/recurring-payments/${id}`, payload)).data;

const setRecurringActive = async ({ id, isActive }) =>
  (await api.patch(`/recurring-payments/${id}/active`, { isActive })).data;

const deleteRecurring = async (id) =>
  (await api.delete(`/recurring-payments/${id}`)).data;

// ---------- hooks ----------

export function useReportSummary(period, date) {
  return useQuery({
    queryKey: ["reports", "summary", period, date],
    queryFn: () => getSummary({ period, date }),
    placeholderData: keepPreviousData,
  });
}

export function useCashflowForecast({ month, days }) {
  return useQuery({
    queryKey: ["reports", "forecast", days ? `days-${days}` : month],
    queryFn: () => getForecast({ month, days }),
    placeholderData: keepPreviousData,
  });
}

function useInvalidateRecurring() {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: ["recurring"] });
    queryClient.invalidateQueries({ queryKey: ["reports"] });
  };
}

export function useCreateRecurringPayment() {
  const onSuccess = useInvalidateRecurring();
  return useMutation({ mutationFn: createRecurring, onSuccess });
}

export function useUpdateRecurringPayment() {
  const onSuccess = useInvalidateRecurring();
  return useMutation({ mutationFn: updateRecurring, onSuccess });
}

export function useSetRecurringActive() {
  const onSuccess = useInvalidateRecurring();
  return useMutation({ mutationFn: setRecurringActive, onSuccess });
}

export function useDeleteRecurringPayment() {
  const onSuccess = useInvalidateRecurring();
  return useMutation({ mutationFn: deleteRecurring, onSuccess });
}
