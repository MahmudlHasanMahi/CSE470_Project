import { useQuery } from "@tanstack/react-query";
import api from "./api";

const getExpenseCategories = async () => {
  const { data } = await api.get("/financial-health/category-breakdown");
  const categories = data.categoryTrend?.categories || [];

  return categories
    .filter(
      ({ key }) =>
        key && key !== "uncategorized" && key !== "__other",
    )
    .map(({ key, name }) => ({ id: key, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
};

export function useExpenseCategories() {
  return useQuery({
    queryKey: ["categories", "expense-options"],
    queryFn: getExpenseCategories,
    staleTime: 5 * 60 * 1000,
  });
}
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import api from "./api";

// ---------- requests ----------

const getCategories = async (type) =>
  (await api.get("/categories", { params: type ? { type } : undefined })).data;

const createCategory = async (payload) =>
  (await api.post("/categories", payload)).data;

const updateCategory = async ({ id, ...payload }) =>
  (await api.patch(`/categories/${id}`, payload)).data;

const deleteCategory = async (id) =>
  (await api.delete(`/categories/${id}`)).data;

// ---------- hooks ----------

// Category names and colours appear in analytics and budgets too, so all
// three are refreshed after any category change.
function useInvalidateCategoryData() {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: ["categories"] });
    queryClient.invalidateQueries({ queryKey: ["transactions", "analytics"] });
    queryClient.invalidateQueries({ queryKey: ["budgets"] });
  };
}

export function useCategories(type) {
  return useQuery({
    queryKey: ["categories", type || "all"],
    queryFn: () => getCategories(type),
  });
}

export function useCreateCategory() {
  const onSuccess = useInvalidateCategoryData();
  return useMutation({ mutationFn: createCategory, onSuccess });
}

// PATCH /api/categories/:id: { name?, color? } (own categories only)
export function useUpdateCategory() {
  const onSuccess = useInvalidateCategoryData();
  return useMutation({ mutationFn: updateCategory, onSuccess });
}

export function useDeleteCategory() {
  const onSuccess = useInvalidateCategoryData();
  return useMutation({ mutationFn: deleteCategory, onSuccess });
}
