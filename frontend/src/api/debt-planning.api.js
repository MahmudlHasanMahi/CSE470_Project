import { useQuery } from "@tanstack/react-query";
import api from "./api.js";

export const DEBT_PLANNING_KEY = "debt-planning";

const getDebtPlan = async (strategy, includeSurplus) =>
  (
    await api.get("/debt-planning/plan", {
      params: { strategy, includeSurplus },
    })
  ).data;

export function useDebtPlan(strategy = "avalanche", includeSurplus = false) {
  return useQuery({
    queryKey: [DEBT_PLANNING_KEY, "plan", strategy, includeSurplus],
    queryFn: () => getDebtPlan(strategy, includeSurplus),
  });
}
