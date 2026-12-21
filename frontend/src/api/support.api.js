import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "./api";

const multipart = { headers: { "Content-Type": "multipart/form-data" } };

export const useSupportTickets = (view = "mine", status = "", enabled = true) =>
  useQuery({
    queryKey: ["support", "tickets", view, status],
    queryFn: () =>
      api
        .get("/support/tickets", { params: { view, ...(status ? { status } : {}) } })
        .then((r) => r.data),
    enabled,
    refetchInterval: 15_000,
  });

export const useSupportTicket = (id) =>
  useQuery({
    queryKey: ["support", "ticket", id],
    queryFn: () => api.get(`/support/tickets/${id}`).then((r) => r.data),
    enabled: Boolean(id),
    refetchInterval: 8_000, // new replies show up without a refresh
  });

export const useSupportUnread = () =>
  useQuery({
    queryKey: ["support", "unread"],
    queryFn: () => api.get("/support/unread-count").then((r) => r.data),
    refetchInterval: 30_000,
  });

export const useSupportTransactions = (enabled) =>
  useQuery({
    queryKey: ["support", "transactions"],
    queryFn: () => api.get("/support/my-transactions").then((r) => r.data),
    enabled,
  });

const useRefreshSupport = () => {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ["support"] });
};

export const useCreateTicket = () => {
  const refresh = useRefreshSupport();
  return useMutation({
    mutationFn: (formData) => api.post("/support/tickets", formData, multipart).then((r) => r.data),
    onSuccess: refresh,
  });
};

export const useSendTicketMessage = () => {
  const refresh = useRefreshSupport();
  return useMutation({
    mutationFn: ({ id, body }) =>
      api.post(`/support/tickets/${id}/messages`, body, multipart).then((r) => r.data),
    onSuccess: refresh,
  });
};

export const useSetTicketStatus = () => {
  const refresh = useRefreshSupport();
  return useMutation({
    mutationFn: ({ id, status, note }) =>
      api.patch(`/support/tickets/${id}/status`, { status, note }).then((r) => r.data),
    onSuccess: refresh,
  });
};