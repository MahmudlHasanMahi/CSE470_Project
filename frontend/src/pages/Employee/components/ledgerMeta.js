export const STATUS_COLORS = { COMPLETED: "success", PENDING: "warning", FAILED: "error", REVERSED: "default" };
export const TYPE_COLORS = { Salary: "primary", Recurring: "info", Imported: "warning", Wallet: "secondary", Manual: "default" };

export const METHOD_OPTIONS = ["CASH", "CARD", "BANK TRANSFER", "MOBILE BANKING", "WALLET"];
export const STATUS_OPTIONS = ["COMPLETED", "PENDING", "FAILED", "REVERSED"];
export const SOURCE_OPTIONS = [
  { value: "TRANSACTION", label: "Wallet transaction" },
  { value: "RECURRING", label: "Recurring payment" },
  { value: "IMPORT", label: "Imported (CSV)" },
  { value: "MANUAL", label: "Manual entry" },
];
export const SORT_OPTIONS = [
  { value: "date", label: "Date" },
  { value: "amount", label: "Amount" },
  { value: "status", label: "Status" },
  { value: "method", label: "Payment method" },
  { value: "details", label: "Details (A to Z)" },
];

export const EMPTY_FILTERS = {
  q: "",
  from: "",
  to: "",
  direction: "",
  status: "",
  method: "",
  categoryId: "",
  source: "",
  minAmount: "",
  maxAmount: "",
  sortBy: "date",
  sortDir: "desc",
};

// How many filters the user has switched on (sorting does not count)
export const countActiveFilters = (filters) =>
  ["q", "from", "to", "direction", "status", "method", "categoryId", "source", "minAmount", "maxAmount"].filter(
    (key) => filters[key] !== "" && filters[key] != null,
  ).length;

// Clicking a column header: same column flips the order, a new column starts at a sensible order
export const nextSort = (filters, field) =>
  filters.sortBy === field
    ? { sortDir: filters.sortDir === "asc" ? "desc" : "asc" }
    : { sortBy: field, sortDir: ["date", "amount"].includes(field) ? "desc" : "asc" };

// One label per ledger row, used by both the Ledger and the Team Ledger pages
export const transactionType = (entry) => {
  const description = String(entry.description || "").toLowerCase();
  if (description.startsWith("salary ")) return "Salary";
  if (entry.source === "RECURRING") return "Recurring";
  if (entry.source === "IMPORT") return "Imported";
  if (entry.source === "TRANSACTION") return "Wallet";
  return "Manual";
};

export const formatCurrency = (value) =>
  new Intl.NumberFormat("en-BD", {
    style: "currency",
    currency: "BDT",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(value) || 0);

// Calendar day in Dhaka time (the same day the filters use)
export const formatDay = (value) =>
  new Date(value).toLocaleDateString(undefined, {
    timeZone: "Asia/Dhaka",
    day: "numeric",
    month: "short",
    year: "numeric",
  });