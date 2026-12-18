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
