import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import api from "./api.js";
import { useRefreshFinancialData } from "./financial-health.api.js";

export const LOANS_KEY = "loans";
const allowedDocuments = new Map([
  ["application/pdf", [".pdf"]],
  ["image/jpeg", [".jpg", ".jpeg"]],
  ["image/png", [".png"]],
]);

export function getLoanDocumentError(file) {
  if (!file) return "Choose a proof document.";
  if (file.size > 10 * 1024 * 1024) return "The document must be 10 MB or smaller.";
  const extension = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
  if (!allowedDocuments.get(file.type)?.includes(extension)) {
    return "Choose a PDF, JPG, or PNG document.";
  }
  return null;
}

const getLoans = async () => (await api.get("/loans")).data;
const getLoanSummary = async () => (await api.get("/loans/summary")).data;
const getLoan = async (id) => (await api.get(`/loans/${id}`)).data;

export function useLoans() {
  return useQuery({
    queryKey: [LOANS_KEY, "list"],
    queryFn: getLoans,
  });
}

export function useLoanSummary() {
  return useQuery({
    queryKey: [LOANS_KEY, "summary"],
    queryFn: getLoanSummary,
  });
}

export function useLoan(id) {
  return useQuery({
    queryKey: [LOANS_KEY, id],
    queryFn: () => getLoan(id),
    enabled: Boolean(id),
  });
}

export function useCreateLoan() {
  const queryClient = useQueryClient();
  const refreshFinancialData = useRefreshFinancialData();

  return useMutation({
    mutationFn: async (formData) =>
      (await api.post("/loans", formData)).data,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [LOANS_KEY] }),
        refreshFinancialData(),
      ]);
    },
  });
}

export function usePayInstallment() {
  const queryClient = useQueryClient();
  const refreshFinancialData = useRefreshFinancialData();

  return useMutation({
    mutationFn: async ({ loanId, installmentId, walletId }) =>
      (
        await api.post(
          `/loans/${loanId}/installments/${installmentId}/pay`,
          walletId ? { walletId } : {},
        )
      ).data,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [LOANS_KEY] }),
        refreshFinancialData(),
      ]);
    },
  });
}

export function useUploadLoanDocument() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ loanId, file }) => {
      const formData = new FormData();
      formData.append("document", file);
      return (
        await api.post(`/loans/${loanId}/documents`, formData)
      ).data;
    },
    onSuccess: async (_document, { loanId }) => {
      await queryClient.invalidateQueries({
        queryKey: [LOANS_KEY, loanId],
      });
    },
  });
}

export async function fetchLoanDocument(loanId, documentId) {
  return (
    await api.get(`/loans/${loanId}/documents/${documentId}`, {
      responseType: "blob",
    })
  ).data;
}
