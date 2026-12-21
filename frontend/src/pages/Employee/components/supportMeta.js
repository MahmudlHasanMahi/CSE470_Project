export const CATEGORIES = [
    { value: "TRANSACTION_DISPUTE", label: "Transaction dispute" },
    { value: "SALARY", label: "Salary & payroll" },
    { value: "LEDGER", label: "Ledger issue" },
    { value: "RECURRING_PAYMENT", label: "Recurring payments" },
    { value: "WALLET", label: "Wallet & limits" },
    { value: "LOAN", label: "Advance or loan request" },
    { value: "OTHER", label: "Something else" },
  ];
  
  // Categories where the user can link one of their transactions
  export const TXN_CATEGORIES = ["TRANSACTION_DISPUTE", "SALARY", "LEDGER", "RECURRING_PAYMENT", "WALLET"];
  
  export const STATUS_META = {
    OPEN: { label: "Open", color: "info" },
    IN_REVIEW: { label: "In review", color: "warning" },
    RESOLVED: { label: "Resolved", color: "success" },
    REJECTED: { label: "Rejected", color: "error" },
  };
  
  export const categoryLabel = (value) =>
    CATEGORIES.find((category) => category.value === value)?.label ?? value;
  
  export const formatDateTime = (value) =>
    new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });