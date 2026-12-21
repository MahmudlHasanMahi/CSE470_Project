// Small shared helpers for income/expense, savings and reports views.

export const PAYMENT_METHODS = [
  { value: "cash", label: "Cash" },
  { value: "bkash", label: "bKash" },
  { value: "bank", label: "Bank" },
  { value: "card", label: "Card" },
  { value: "wallet", label: "Wallet" },
];

export const paymentMethodLabel = (value) =>
  PAYMENT_METHODS.find((m) => m.value === value)?.label || value || "—";

// Today's date as seen in Bangladesh ("YYYY-MM-DD"), the same rule the backend uses.
export const todayKey = () =>
  new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });

// "2026-12-19" -> "Dec 19, 2026" without shifting the day through local time zones.
export const formatDateKey = (key, opts = {}) => {
  if (!key) return "";
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(opts.short ? {} : { year: "numeric" }),
    timeZone: "UTC",
  });
};

// Builds a CSV file from rows of plain values and downloads it.
export function downloadCsv(filename, rows) {
  const escape = (v) => {
    const text = v === null || v === undefined ? "" : String(v);
    // Quote cells that contain separators, and neutralise spreadsheet formulas.
    const safe = /^[=+\-@]/.test(text) && !/^-?\d/.test(text) ? `'${text}` : text;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const csv = rows.map((r) => r.map(escape).join(",")).join("\r\n");
  const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// "2026-12" + 1 -> "2027-01" (pure calendar maths, no time zones involved).
export const shiftMonthKey = (key, delta) => {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};

// Where a month sits relative to today in Asia/Dhaka, and how many days are
// left in it (today included).
export const monthDays = (key) => {
  const [y, m] = key.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const today = todayKey();
  const current = today.slice(0, 7);
  if (key < current) return { daysInMonth, daysLeft: 0, phase: "past" };
  if (key > current) return { daysInMonth, daysLeft: daysInMonth, phase: "future" };
  const day = Number(today.slice(8, 10));
  return { daysInMonth, daysLeft: daysInMonth - day + 1, phase: "current" };
};
