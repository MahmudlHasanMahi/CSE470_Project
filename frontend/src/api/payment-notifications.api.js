import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "./api";

export const usePaymentNotifications = () =>
  useQuery({
    queryKey: ["payment-notifications"],
    queryFn: () => api.get("/payment-notifications").then((r) => r.data),
    refetchInterval: 60_000,
  });

export const useUnreadPaymentCount = () =>
  useQuery({
    queryKey: ["payment-notifications", "unread"],
    queryFn: () => api.get("/payment-notifications/unread-count").then((r) => r.data.count),
    refetchInterval: 60_000,
  });

const useInvalidate = () => {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ["payment-notifications"] });
};

export const useMarkPaymentNotificationRead = () => {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id) => api.patch(`/payment-notifications/${id}/read`).then((r) => r.data),
    onSuccess: invalidate,
  });
};

export const useMarkAllPaymentNotificationsRead = () => {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: () => api.patch("/payment-notifications/read-all").then((r) => r.data),
    onSuccess: invalidate,
  });
};

export const useGeneratePaymentNotifications = () => {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: () => api.post("/payment-notifications/generate").then((r) => r.data),
    onSuccess: invalidate,
  });
};