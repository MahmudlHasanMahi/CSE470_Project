import { useState, useEffect, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import ReceiptLongRounded from "@mui/icons-material/ReceiptLongRounded";
import CheckCircleRounded from "@mui/icons-material/CheckCircleRounded";
import AddRounded from "@mui/icons-material/AddRounded";
import AccountBalanceWalletRounded from "@mui/icons-material/AccountBalanceWalletRounded";
import PaymentsRounded from "@mui/icons-material/PaymentsRounded";
import AttachFileRounded from "@mui/icons-material/AttachFileRounded";
import CloudUploadRounded from "@mui/icons-material/CloudUploadRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";

import ArrowForwardRounded from "@mui/icons-material/ArrowForwardRounded";

import { Btn, Caption, KV, Tile, matches } from "../components/SharedUI.jsx";
import { money } from "../mockData.js";
import {
  useGetMyTransactions,
  useGetMyWallets,
} from "../../../api/users.api.js";
import {
  useTransferTargets,
  useExternalAccount,
  useCreateExternalAccount,
} from "../../../api/wallets.api.js";

import {
  useCreateCashTransaction,
  useCreateTransaction,
} from "../../../api/transaction.api.js";
import { TransactionTable } from "../../../components/TransactionTable.jsx";
import {
  useCategories,
} from "../../../api/categories.api.js";

const transactionTypeLabels = {
  loan_disbursement: "Loan disbursement",
  loan_repayment: "Loan repayment",
  settlement: "Settlement",
};

const CATEGORIES = [
  "Travel & Summits",
  "Software & SaaS",
  "Events & Sponsorships",
  "Office & Creative Supplies",
  "Cloud Infrastructure",
  "Client Entertainment & Travel",
];

const PROCESS_STEPS = [
  "Validating wallet limits…",
  "Reserving funds…",
  "Posting to the ledger…",
];

const BLANK_EXPENSE = {
  type: "Expense",
  desc: "",
  merchant: "",
  sourceAccount: "",
  destinationAccount: "",
  category: CATEGORIES[0],
  amount: "12500",
  notes: "",
};

// =========================================================
// MAIN VIEW COMPONENT
// =========================================================

export function TransactionsView() {
  const { data: transactions = [] } = useGetMyTransactions();
  const { data: walletsb = [] } = useGetMyWallets();
  const { data: transferTargets = [] } = useTransferTargets();

  const [bankAccounts, setBankAccounts] = useState([]);

  // Dialog and form states
  const [submitOpen, setSubmitOpen] = useState(false);
  const [createAccountOpen, setCreateAccountOpen] = useState(false);
  const [form, setForm] = useState(BLANK_EXPENSE);

  // -------------------------------------------------------
  // WALLET OPTIONS
  // -------------------------------------------------------

  const walletOptions = walletsb.map((w) => ({
    value: `wallet:${w.id ?? w.name}`,
    label: `${w.name}${w.balance != null ? ` (${money(w.balance)})` : ""}`,
  }));

  const myWalletIds = new Set(walletsb.map((w) => w.id));

  const internalTransferOptions = transferTargets
    .filter((w) => !myWalletIds.has(w.id))
    .map((w) => ({
      value: `wallet:${w.id}`,
      label: `${w.name}${
        w.department ? ` · ${w.department}` : ""
      } (internal transfer)`,
    }));

  const destinationOptions = [
    ...walletOptions,
    ...internalTransferOptions,

    ...bankAccounts.map((a) => {
      const bankName = a.bankName || a.providerName || "";
      const accName = a.name || a.accountHolder || "";
      const accNum = a.number || a.accountNumber || "";

      return {
        value: `bank:${a.id}`,
        label: `${bankName ? `${bankName} - ` : ""}${accName}${
          accNum ? ` (${accNum})` : ""
        }`,
      };
    }),
  ];

  // Filters & Sorting logic
  const setFilter = (key) => (value) =>
    setFilters((f) => ({ ...f, [key]: value }));
  const handleSort = (by) =>
    setSort((s) => ({
      by,
      order: s.by === by && s.order === "asc" ? "desc" : "asc",
    }));

  const filtered = useMemo(() => {
    const direction = sort.order === "asc" ? 1 : -1;
    const sortValue = (t) =>
      sort.by === "amount" ? Math.abs(t.amount) : t[sort.by];

    return transactions
      .filter(
        (t) =>
          matches(search, t.id, t.desc, t.merchant, t.actor) &&
          (filters.status === "All" || t.status === filters.status) &&
          (filters.type === "All" || t.type === filters.type) &&
          (filters.wallet === "All" || t.wallet === filters.wallet),
      )
      .sort((a, b) =>
        sortValue(a) < sortValue(b)
          ? -direction
          : sortValue(a) > sortValue(b)
            ? direction
            : 0,
      );
  }, [transactions, search, filters, sort]);

  const pageRows = useMemo(
    () => filtered.slice(page * rowsPerPage, (page + 1) * rowsPerPage),
    [filtered, page, rowsPerPage],
  );
  const selected = useMemo(
    () => transactions.find((t) => t.id === selectedId),
    [transactions, selectedId],
  );

  const columns = [
    {
      label: "Reference",
      sortKey: "id",
      sx: { fontWeight: 600, color: "primary.main" },
      key: "id",
    },
    { label: "Description", render: (t) => <TwoLine title={t.description} /> },
    {
      label: "Type",
      render: (t) => (
        <Chip
          size="small"
          label={transactionTypeLabels[t.type] ?? t.type ?? "Transaction"}
          variant="outlined"
          sx={{ borderRadius: "8px" }}
        />
      ),
    },
    { label: "Source", render: (t) => t.source?.name ?? "—" },
    { label: "Destination", render: (t) => t.destination?.name ?? "—" },
    { label: "Initiated By", key: "actor" },
    { label: "Date", key: "date", render: (t) => formatDate(t.occurredAt) },
    { label: "Status", render: (t) => <StatusChip status={t.status} /> },
    {
      label: "Amount",
      sortKey: "amount",
      align: "right",
      render: (t) => <Amount value={t.amount} />,
    },
  ];
  // -------------------------------------------------------
  // RENDER
  // -------------------------------------------------------

  return (
    <>
      <TransactionTable
        transactions={transactions}
        wallets={walletsb}
        action={
          <Btn
            variant="contained"
            startIcon={<AddRounded />}
            onClick={() => setSubmitOpen(true)}
          >
            Create Transaction
          </Btn>
        }
      />

      {/* CREATE TRANSACTION */}
      <InitiateTransactionDialog
        open={submitOpen}
        onClose={() => setSubmitOpen(false)}
        form={form}
        setForm={setForm}
        walletOptions={walletOptions}
        destinationOptions={destinationOptions}
        onAddDestination={() => setCreateAccountOpen(true)}
      />

      {/* ADD DESTINATION ACCOUNT */}
      <AddDestinationAccountDialog
        open={createAccountOpen}
        onClose={() => setCreateAccountOpen(false)}
        onAccountAdded={(acc, typePrefix) => {
          if (typePrefix === "bank") {
            setBankAccounts((prev) =>
              prev.some((a) => a.id === acc.id) ? prev : [...prev, acc],
            );
          }

          setForm((prev) => ({
            ...prev,
            destinationAccount: `${typePrefix}:${acc.id}`,
          }));

          setCreateAccountOpen(false);
        }}
      />
    </>
  );
}

// =========================================================
// SUB-COMPONENTS
// =========================================================

const fieldSx = {
  "& .MuiOutlinedInput-root": { borderRadius: "12px" },
};

// One-tap amounts shown under the big number.
const QUICK_AMOUNTS = [500, 1000, 5000, 10000, 25000];

// Small heading that groups related fields.
function Section({ title, children }) {
  return (
    <Box>
      <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1.25 }}>
        {title}
      </Typography>
      {children}
    </Box>
  );
}

function InitiateTransactionDialog({
  open,
  onClose,
  form,
  setForm,
  walletOptions,
  destinationOptions,
  onAddDestination,
}) {
  const create = useCreateTransaction();
  const createCash = useCreateCashTransaction();
  const { data: categories = [], isLoading } = useCategories();
  const [approvalPrompt, setApprovalPrompt] = useState(null);
  const [phase, setPhase] = useState("form");
  const [result, setResult] = useState(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [method, setMethod] = useState("wallet");
  const [receipt, setReceipt] = useState(null);
  const [receiptError, setReceiptError] = useState(null);
  const [dragging, setDragging] = useState(false); // highlights the drop zone
  const closeTimer = useRef(null);

  // Reset form and any in-flight state whenever the dialog opens.
  useEffect(() => {
    if (open) {
      setForm({ ...BLANK_EXPENSE, category: "" });
      create.reset();
      createCash.reset();
      setApprovalPrompt(null);
      setPhase("form");
      setResult(null);
      setStepIndex(0);
      setMethod("wallet");
      setReceipt(null);
      setReceiptError(null);
      setDragging(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Clear the auto-close timer if the dialog goes away.
  useEffect(() => () => clearTimeout(closeTimer.current), []);

  // Cycle through the processing steps while the request is in flight.
  useEffect(() => {
    if (phase !== "processing") return;
    const id = setInterval(
      () => setStepIndex((i) => (i + 1) % PROCESS_STEPS.length),
      700,
    );
    return () => clearInterval(id);
  }, [phase]);

  const finishClose = () => {
    clearTimeout(closeTimer.current);
    setPhase("form");
    setResult(null);
    setApprovalPrompt(null);
    setMethod("wallet");
    setReceipt(null);
    setReceiptError(null);
    onClose();
  };

  const handleReceiptFile = (file) => {
    if (!file) return;

    const validType =
      file.type.startsWith("image/") || file.type === "application/pdf";

    if (!validType) {
      setReceiptError("Please choose an image or PDF file.");
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setReceiptError("Receipt must be 10MB or smaller.");
      return;
    }

    setReceiptError(null);
    setReceipt(file);
  };

  const isCash = method === "cash";

  // Automatically select the first category after loading
  useEffect(() => {
    if (!open || !categories.length) return;

    setForm((prev) => {
      const exists = categories.some(
        (c) => String(c.id) === String(prev.category),
      );
      if (exists) return prev;
      return { ...prev, category: String(categories[0].id) };
    });
  }, [open, categories, setForm]);

  const handleClose = () => {
    if (phase === "processing") return;
    finishClose();
  };

  // Any edit invalidates the previous "needs approval" response.
  const editForm = (updater) => {
    setApprovalPrompt(null);
    create.reset();
    createCash.reset();
    setForm(updater);
  };

  // Small helper so each input only needs: onChange={set("fieldName")}
  const set = (key) => (e) =>
    editForm((prev) => ({ ...prev, [key]: e.target.value }));

  const changeMethod = (value) => {
    if (!value) return;
    editForm((prev) => ({
      ...prev,
      sourceAccount: value === "cash" ? "" : prev.sourceAccount,
      destinationAccount: value === "cash" ? "" : prev.destinationAccount,
    }));
    // the receipt only exists for cash, so drop it when leaving cash
    if (value !== "cash") {
      setReceipt(null);
      setReceiptError(null);
    }
    setMethod(value);
  };

  const submit = (requestApproval = false) => {
    if (isCash && !receipt) {
      setReceiptError("A receipt is required for cash transactions.");
      return;
    }

    const paymentMethod = isCash
      ? "CASH"
      : form.destinationAccount.startsWith("bank:")
        ? "BANK_TRANSFER"
        : "WALLET";

    const payload = {
      amount: Number(form.amount),
      category: form.category,
      merchant: form.merchant,
      notes: form.notes,
      sourceAccount: isCash ? "" : form.sourceAccount,
      destinationAccount: isCash ? "" : form.destinationAccount,
      paymentMethod,
      description: form.desc,
      accountLast4: "1234",
      requestApproval,
    };

    setApprovalPrompt(null);
    setReceiptError(null);
    setStepIndex(0);
    setPhase("processing");
    create.reset();
    createCash.reset();
    const mutation = isCash ? createCash : create;
    mutation.mutate(isCash ? { ...payload, receipt } : payload, {
      onSuccess: async (txn) => {
        await new Promise((resolve) => setTimeout(resolve, 550));
        setResult(txn);
        setPhase("success");
        closeTimer.current = setTimeout(finishClose, 2200);
      },
      onError: (err) => {
        setPhase("form");
        const data = err?.response?.data;
        if (data?.requiresApproval) {
          setApprovalPrompt(data);
        }
      },
    });
  };

  const activeError = isCash ? createCash.error : create.error;
  const errorMessage = approvalPrompt
    ? null
    : (() => {
        const m = activeError?.response?.data?.message;
        return Array.isArray(m)
          ? m[0]
          : (m ?? (activeError ? "Could not create transaction" : null));
      })();

  const isInvalid =
    !form.desc?.trim() ||
    (!isCash &&
      (!form.sourceAccount ||
        !form.destinationAccount ||
        form.sourceAccount === form.destinationAccount)) ||
    (isCash && !receipt) ||
    !(Number(form.amount) > 0) ||
    !form.category;

  const isPendingApproval = result?.status === "pending_approval";

  const title =
    phase === "processing"
      ? "Processing transaction"
      : phase === "success"
        ? isPendingApproval
          ? "Request submitted"
          : "Transaction complete"
        : "New transaction";

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      fullWidth
      maxWidth="sm"
      disableEscapeKeyDown={phase === "processing"}
      PaperProps={{ sx: { borderRadius: "20px" } }}
    >
      <DialogTitle sx={{ pb: 0.5 }}>
        <Typography variant="h6" fontWeight={700} component="span">
          {title}
        </Typography>
        {phase === "form" && (
          <Typography variant="body2" color="text.secondary">
            Move money between wallets, to a bank account, or record a cash
            expense.
          </Typography>
        )}
      </DialogTitle>

      <DialogContent>
        <AnimatePresence mode="wait" initial={false}>
          {/* ================= FORM ================= */}
          {phase === "form" && (
            <motion.div
              key="form"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
            >
              <Stack spacing={3} sx={{ pt: 2 }}>
                {/* Amount: big centered number + quick-pick chips */}
                <Box
                  sx={{
                    py: 3,
                    px: 2,
                    textAlign: "center",
                    borderRadius: "20px",
                    border: "1.5px solid",
                    borderColor: "divider",
                    bgcolor: "background.paper",
                    transition: "border-color 0.15s, box-shadow 0.15s",
                    // the whole card lights up when you type in it
                    "&:focus-within": {
                      borderColor: "primary.main",
                      boxShadow: (t) =>
                        `0 0 0 4px ${alpha(t.palette.primary.main, 0.12)}`,
                    },
                  }}
                >
                  <Caption>Amount (BDT)</Caption>

                  <Box
                    sx={{
                      display: "flex",
                      alignItems: "baseline",
                      justifyContent: "center",
                      gap: 0.75,
                      my: 1,
                    }}
                  >
                    <Typography
                      sx={{
                        fontSize: 30,
                        fontWeight: 600,
                        color: "text.secondary",
                      }}
                    >
                      ৳
                    </Typography>

                    <TextField
                      variant="standard"
                      type="number"
                      placeholder="0"
                      value={form.amount}
                      onChange={set("amount")}
                      InputProps={{ disableUnderline: true }}
                      inputProps={{
                        min: 0,
                        "aria-label": "Amount in BDT",
                        // the box grows with the number so it stays centered
                        style: {
                          textAlign: "center",
                          width: `${Math.max(String(form.amount).length, 1) + 1}ch`,
                          minWidth: "3ch",
                        },
                      }}
                      sx={{
                        "& .MuiInputBase-input": {
                          fontSize: 52,
                          fontWeight: 700,
                          lineHeight: 1.1,
                          p: 0,
                        },
                        // hide the tiny number spinner arrows
                        "& input[type=number]": { MozAppearance: "textfield" },
                        "& input::-webkit-outer-spin-button, & input::-webkit-inner-spin-button":
                          { WebkitAppearance: "none", margin: 0 },
                      }}
                    />
                  </Box>

                  <Stack
                    direction="row"
                    justifyContent="center"
                    flexWrap="wrap"
                    gap={1}
                    sx={{ mt: 1.5 }}
                  >
                    {QUICK_AMOUNTS.map((v) => {
                      const active = Number(form.amount) === v;

                      return (
                        <Chip
                          key={v}
                          label={`৳${v.toLocaleString("en-US")}`}
                          clickable
                          color={active ? "primary" : "default"}
                          variant={active ? "filled" : "outlined"}
                          onClick={() =>
                            editForm((prev) => ({ ...prev, amount: String(v) }))
                          }
                          sx={{ fontWeight: 600, ml: 0.5 }}
                        />
                      );
                    })}
                  </Stack>
                </Box>

                {/* Description */}
                <TextField
                  fullWidth
                  label="Purpose / description"
                  value={form.desc}
                  onChange={set("desc")}
                  sx={fieldSx}
                />

                {/* Payment method: one control instead of toggle + checkbox */}
                <Section title="Payment method">
                  <ToggleButtonGroup
                    exclusive
                    fullWidth
                    size="small"
                    value={method}
                    onChange={(_, value) => changeMethod(value)}
                    sx={{
                      "& .MuiToggleButton-root": {
                        py: 1.1,
                        textTransform: "none",
                        fontWeight: 600,
                        gap: 1,
                        "&.Mui-selected": {
                          color: "primary.main",
                          bgcolor: (t) => alpha(t.palette.primary.main, 0.1),
                        },
                      },
                    }}
                  >
                    <ToggleButton value="wallet">
                      <AccountBalanceWalletRounded fontSize="small" />
                      Wallet / account
                    </ToggleButton>
                    <ToggleButton value="cash">
                      <PaymentsRounded fontSize="small" />
                      Cash
                    </ToggleButton>
                  </ToggleButtonGroup>
                </Section>

                {/* From -> To */}
                {!isCash && (
                  <Section title="Accounts">
                    <Box
                      sx={{
                        display: "grid",
                        gap: 1.5,
                        alignItems: "start",
                        gridTemplateColumns: {
                          xs: "minmax(0, 1fr)",
                          sm: "minmax(0, 1fr) auto minmax(0, 1fr)",
                        },
                      }}
                    >
                      <TextField
                        select
                        fullWidth
                        label="From wallet"
                        value={form.sourceAccount}
                        onChange={(e) =>
                          editForm((prev) => ({
                            ...prev,
                            sourceAccount: e.target.value,
                            destinationAccount:
                              prev.destinationAccount === e.target.value
                                ? ""
                                : prev.destinationAccount,
                          }))
                        }
                        sx={{
                          ...fieldSx,
                          minWidth: 0,
                          "& .MuiSelect-select": {
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          },
                        }}
                      >
                        {walletOptions.map((o) => (
                          <MenuItem
                            key={o.value}
                            value={o.value}
                            sx={{
                              whiteSpace: "normal",
                              wordBreak: "break-word",
                            }}
                          >
                            {o.label}
                          </MenuItem>
                        ))}
                      </TextField>

                      <ArrowForwardRounded
                        color="disabled"
                        sx={{
                          mt: 2,
                          display: { xs: "none", sm: "block" },
                        }}
                      />

                      <Box sx={{ minWidth: 0 }}>
                        <TextField
                          select
                          fullWidth
                          label="To wallet / account"
                          value={form.destinationAccount}
                          onChange={set("destinationAccount")}
                          sx={{
                            ...fieldSx,
                            minWidth: 0,
                            "& .MuiSelect-select": {
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            },
                          }}
                        >
                          {destinationOptions
                            .filter((o) => o.value !== form.sourceAccount)
                            .map((o) => (
                              <MenuItem
                                key={o.value}
                                value={o.value}
                                sx={{
                                  whiteSpace: "normal",
                                  wordBreak: "break-word",
                                }}
                              >
                                {o.label}
                              </MenuItem>
                            ))}
                        </TextField>

                        <Button
                          size="small"
                          startIcon={<AddRounded />}
                          onClick={onAddDestination}
                          sx={{ mt: 0.5, fontWeight: 600 }}
                        >
                          Add wallet or account
                        </Button>
                      </Box>
                    </Box>
                  </Section>
                )}

                {/* Details */}
                <Section title="Details">
                  <Box
                    sx={{
                      display: "grid",
                      gap: 1.5,
                      gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
                    }}
                  >
                    <TextField
                      fullWidth
                      label="Merchant / recipient"
                      value={form.merchant}
                      onChange={set("merchant")}
                      sx={fieldSx}
                    />

                    <TextField
                      select
                      fullWidth
                      label="Budget category"
                      value={String(form.category ?? "")}
                      onChange={set("category")}
                      disabled={isLoading || !categories.length}
                      sx={fieldSx}
                    >
                      {categories.map((c) => (
                        <MenuItem key={c.id} value={String(c.id)}>
                          {c.name}
                        </MenuItem>
                      ))}
                    </TextField>

                    <TextField
                      fullWidth
                      multiline
                      minRows={2}
                      label="Notes (optional)"
                      value={form.notes}
                      onChange={set("notes")}
                      sx={{ ...fieldSx, gridColumn: { sm: "1 / -1" } }}
                    />
                  </Box>
                </Section>

                {/* Receipt: cash payments only */}
                {isCash && (
                  <Section title="Receipt / proof of payment (required)">
                    {!receipt ? (
                      <Box
                        component="label"
                        onDragOver={(e) => {
                          e.preventDefault();
                          setDragging(true);
                        }}
                        onDragLeave={() => setDragging(false)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setDragging(false);
                          handleReceiptFile(e.dataTransfer.files?.[0]);
                        }}
                        sx={{
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "center",
                          gap: 0.5,
                          p: 2.5,
                          textAlign: "center",
                          cursor: "pointer",
                          borderRadius: "14px",
                          border: "1.5px dashed",
                          borderColor: (t) =>
                            alpha(t.palette.primary.main, dragging ? 0.9 : 0.4),
                          bgcolor: (t) =>
                            alpha(
                              t.palette.primary.main,
                              dragging ? 0.1 : 0.02,
                            ),
                          transition: "all 0.15s",
                          "&:hover": {
                            bgcolor: (t) => alpha(t.palette.primary.main, 0.06),
                          },
                        }}
                      >
                        <CloudUploadRounded sx={{ color: "primary.main" }} />
                        <Typography variant="body2" fontWeight={600}>
                          Drop a file here or click to browse
                        </Typography>
                        <Caption>Required · Image or PDF, up to 10MB</Caption>
                        <input
                          type="file"
                          hidden
                          accept="image/*,application/pdf"
                          onChange={(e) => {
                            handleReceiptFile(e.target.files?.[0]);
                            e.target.value = "";
                          }}
                        />
                      </Box>
                    ) : (
                      <Stack
                        direction="row"
                        alignItems="center"
                        spacing={1.5}
                        sx={{
                          px: 1.5,
                          py: 1,
                          borderRadius: "12px",
                          border: 1,
                          borderColor: "divider",
                        }}
                      >
                        <AttachFileRounded sx={{ color: "primary.main" }} />
                        <Box sx={{ minWidth: 0, flex: 1 }}>
                          <Typography variant="body2" fontWeight={600} noWrap>
                            {receipt.name}
                          </Typography>
                          <Caption>
                            {(receipt.size / (1024 * 1024)).toFixed(2)} MB
                          </Caption>
                        </Box>
                        <IconButton
                          size="small"
                          aria-label="Remove receipt"
                          onClick={() => {
                            setReceipt(null);
                            setReceiptError(null);
                          }}
                        >
                          <CloseRounded fontSize="small" />
                        </IconButton>
                      </Stack>
                    )}

                    {receiptError && (
                      <Alert
                        severity="error"
                        sx={{ mt: 1, borderRadius: "10px" }}
                      >
                        {receiptError}
                      </Alert>
                    )}
                  </Section>
                )}

                {/* Messages live in the content area, not the button row */}
                {approvalPrompt && (
                  <Alert severity="warning" sx={{ borderRadius: "10px" }}>
                    <Typography variant="body2" fontWeight={600}>
                      This transaction exceeds a spending limit and needs
                      approval from the wallet manager
                      {approvalPrompt.approver?.name
                        ? ` (${approvalPrompt.approver.name})`
                        : ""}
                      .
                    </Typography>
                    {approvalPrompt.violations?.length > 0 && (
                      <Box component="ul" sx={{ m: 0, pl: 2, mt: 0.5 }}>
                        {approvalPrompt.violations.map((v, i) => (
                          <li key={i}>
                            <Typography variant="body2">{v}</Typography>
                          </li>
                        ))}
                      </Box>
                    )}
                  </Alert>
                )}

                {errorMessage && (
                  <Alert severity="error" sx={{ borderRadius: "10px" }}>
                    {errorMessage}
                  </Alert>
                )}
              </Stack>
            </motion.div>
          )}

          {/* ================= PROCESSING ================= */}
          {phase === "processing" && (
            <motion.div
              key="processing"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
            >
              <Box
                sx={{
                  py: 6,
                  display: "grid",
                  placeItems: "center",
                  gap: 2,
                  textAlign: "center",
                }}
              >
                <Box sx={{ position: "relative", display: "inline-flex" }}>
                  <CircularProgress size={86} thickness={2.5} />
                  <Box
                    sx={{
                      position: "absolute",
                      inset: 0,
                      display: "grid",
                      placeItems: "center",
                    }}
                  >
                    <ReceiptLongRounded
                      sx={{ fontSize: 30, color: "text.secondary" }}
                    />
                  </Box>
                </Box>
                <Typography variant="h6" fontWeight={700}>
                  Processing transaction…
                </Typography>
                <Box sx={{ minHeight: 24 }}>
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={PROCESS_STEPS[stepIndex]}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.2 }}
                    >
                      <Caption>{PROCESS_STEPS[stepIndex]}</Caption>
                    </motion.div>
                  </AnimatePresence>
                </Box>
                <Caption>
                  Please keep this window open while we secure the funds.
                </Caption>
              </Box>
            </motion.div>
          )}

          {/* ================= SUCCESS ================= */}
          {phase === "success" && (
            <motion.div
              key="success"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
            >
              <Box
                sx={{
                  py: 4.5,
                  display: "grid",
                  justifyItems: "center",
                  gap: 1,
                  textAlign: "center",
                }}
              >
                <Box
                  component={motion.div}
                  initial={{ scale: 0, rotate: -30 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{ type: "spring", stiffness: 240, damping: 14 }}
                  sx={{
                    width: 82,
                    height: 82,
                    borderRadius: "50%",
                    display: "grid",
                    placeItems: "center",
                    bgcolor: isPendingApproval
                      ? "warning.main"
                      : "success.main",
                    color: "common.white",
                    boxShadow: 6,
                  }}
                >
                  <CheckCircleRounded sx={{ fontSize: 48 }} />
                </Box>
                <Typography variant="h6" fontWeight={700} sx={{ mt: 1 }}>
                  {isPendingApproval
                    ? "Sent for manager approval"
                    : "Transaction posted"}
                </Typography>
                <Caption>
                  {result?.reference
                    ? `Reference ${result.reference}`
                    : "Reference created"}
                  {result?.amount != null ? ` · ${money(result.amount)}` : ""}
                </Caption>
                <Caption block sx={{ maxWidth: 360 }}>
                  {isPendingApproval
                    ? "Your wallet manager will review the request before funds move."
                    : result?.paymentMethod === "CASH"
                      ? "The cash transaction has been recorded in your ledger."
                      : "The wallet balance has been updated and the entry is on the ledger."}
                </Caption>
              </Box>
            </motion.div>
          )}
        </AnimatePresence>
      </DialogContent>

      {/* ================= ACTIONS ================= */}
      {phase === "success" ? (
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button variant="contained" onClick={finishClose}>
            Done
          </Button>
        </DialogActions>
      ) : phase === "form" ? (
        <>
          <Divider />
          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button onClick={handleClose}>Cancel</Button>

            {approvalPrompt ? (
              <Button
                variant="contained"
                color="warning"
                onClick={() => submit(true)}
              >
                Submit for manager approval
              </Button>
            ) : (
              <Button
                variant="contained"
                onClick={() => submit(false)}
                disabled={isInvalid}
              >
                Create transaction
              </Button>
            )}
          </DialogActions>
        </>
      ) : null}
    </Dialog>
  );
}

function AddDestinationAccountDialog({ open, onClose, onAccountAdded }) {
  const [type, setType] = useState("WALLET");
  const [query, setQuery] = useState("");
  const [searchId, setSearchId] = useState(null);

  const [newAccount, setNewAccount] = useState({
    providerName: "",
    accountHolder: "",
  });

  const {
    data: transferTargets = [],
    isLoading: targetsLoading,
    error: targetsError,
  } = useTransferTargets();

  const {
    data: bankData,
    isLoading: bankLoading,
    error: bankError,
  } = useExternalAccount(type === "BANK_ACCOUNT" ? searchId : null);

  const { mutate: createExternalAccount, isPending: isCreating } =
    useCreateExternalAccount();

  const isSearching = type === "BANK_ACCOUNT" && bankLoading;

  const filteredTargets = transferTargets.filter((w) =>
    matches(query, w.name ?? "", w.department ?? "", w.id ?? ""),
  );

  // Reset state when dialog opens
  useEffect(() => {
    if (open) {
      setType("WALLET");
      setQuery("");
      setSearchId(null);

      setNewAccount({
        providerName: "",
        accountHolder: "",
      });
    }
  }, [open]);

  // Search for a bank account. Internal wallets are filtered as you type.
  const handleSearch = () => {
    if (type !== "BANK_ACCOUNT") return;

    const value = query.trim();

    if (!value) return;

    setSearchId(value);
  };

  // Change destination type
  const handleTypeChange = (newType) => {
    setType(newType);
    setQuery("");
    setSearchId(null);

    setNewAccount({
      providerName: "",
      accountHolder: "",
    });
  };

  // Create a new external bank account
  const handleCreateBank = () => {
    if (
      !newAccount.providerName.trim() ||
      !newAccount.accountHolder.trim() ||
      !query.trim()
    ) {
      return;
    }

    createExternalAccount(
      {
        providerName: newAccount.providerName.trim(),
        accountHolder: newAccount.accountHolder.trim(),
        accountNumber: query.trim(),
        method: "bank",
        accountLast4: "1234",
        label: `${newAccount.providerName.trim()} Account`,
      },
      {
        onSuccess: (acc) => {
          onAccountAdded(acc, "bank");
        },
      },
    );
  };

  const handleQueryChange = (value) => {
    setQuery(value);
    setSearchId(null);
  };

  const handleUseAccount = (account, accountType) => {
    onAccountAdded(account, accountType);
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>
        Add Destination {type === "WALLET" ? "Wallet" : "Account"}
      </DialogTitle>

      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {/* Destination Type */}
          <FormControl fullWidth>
            <InputLabel>Destination Type</InputLabel>

            <Select
              label="Destination Type"
              value={type}
              onChange={(e) => handleTypeChange(e.target.value)}
            >
              <MenuItem value="WALLET">Internal Wallet</MenuItem>

              <MenuItem value="BANK_ACCOUNT">External Bank Account</MenuItem>
            </Select>
          </FormControl>

          {/* Description */}
          <Typography variant="body2" color="text.secondary">
            {type === "WALLET"
              ? "Choose a wallet from another department to receive an internal transfer."
              : "Enter a bank account number to check whether it already exists."}
          </Typography>

          {/* Search Input */}
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
            <TextField
              fullWidth
              label={
                type === "WALLET"
                  ? "Search Internal Wallets"
                  : "Bank Account Number"
              }
              value={query}
              onChange={(e) => handleQueryChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleSearch();
                }
              }}
            />

            {type === "BANK_ACCOUNT" && (
              <Button
                variant="contained"
                onClick={handleSearch}
                disabled={!query.trim() || isSearching}
                sx={{ minWidth: 130 }}
              >
                {isSearching ? (
                  <>
                    <CircularProgress
                      size={18}
                      color="inherit"
                      sx={{ mr: 1 }}
                    />
                    Searching...
                  </>
                ) : (
                  "Search"
                )}
              </Button>
            )}
          </Stack>

          {/* WALLET RESULTS */}

          {type === "WALLET" && targetsLoading && (
            <Stack direction="row" alignItems="center" spacing={1}>
              <CircularProgress size={18} />
              <Caption>Loading internal wallets...</Caption>
            </Stack>
          )}

          {type === "WALLET" && targetsError && (
            <Alert severity="error">
              <Typography fontWeight={600}>Unable to load wallets</Typography>
              Could not load internal wallets. Please try again later.
            </Alert>
          )}

          {type === "WALLET" &&
            !targetsLoading &&
            !targetsError &&
            filteredTargets.length === 0 && (
              <Alert severity="info">
                No other department wallets are available for an internal
                transfer.
              </Alert>
            )}

          {type === "WALLET" &&
            filteredTargets.map((wallet) => (
              <Tile
                key={wallet.id}
                paper
                radius={12}
                p={2}
                sx={{ display: "grid", gap: 1 }}
              >
                <Stack direction="row" alignItems="center" spacing={1}>
                  <CheckCircleRounded color="success" />

                  <Typography fontWeight={700}>{wallet.name}</Typography>
                </Stack>

                <KV label="Department">{wallet.department ?? "—"}</KV>

                <KV label="Wallet ID">{wallet.id}</KV>

                <Button
                  variant="contained"
                  onClick={() => handleUseAccount(wallet, "wallet")}
                >
                  Use This Wallet
                </Button>
              </Tile>
            ))}

          {/* BANK ACCOUNT RESULTS */}

          {/* Bank Account Found */}
          {type === "BANK_ACCOUNT" && searchId === query.trim() && bankData && (
            <Tile
              paper
              radius={12}
              p={2}
              sx={{
                display: "grid",
                gap: 1.5,
                border: 2,
                borderColor: "success.main",
              }}
            >
              <Stack direction="row" alignItems="center" spacing={1}>
                <CheckCircleRounded color="success" />

                <Typography fontWeight={700}>
                  Existing Bank Account Found
                </Typography>
              </Stack>

              <KV label="Account Holder">
                {bankData.name ?? bankData.accountHolder}
              </KV>

              <KV label="Account Number">
                {bankData.accountNumber ?? bankData.number}
              </KV>

              <Button
                variant="contained"
                onClick={() => handleUseAccount(bankData, "bank")}
              >
                Use This Account
              </Button>
            </Tile>
          )}

          {/* Bank Account Not Found - Show Creation Form */}
          {type === "BANK_ACCOUNT" &&
            searchId === query.trim() &&
            bankError?.response?.status === 404 && (
              <Box sx={{ display: "grid", gap: 2 }}>
                <Alert severity="info">
                  <Typography fontWeight={600}>
                    Bank Account Not Found
                  </Typography>
                  No existing account matches this account number. You can add
                  it using the details below.
                </Alert>

                <TextField
                  label="Bank Name"
                  value={newAccount.providerName}
                  onChange={(e) =>
                    setNewAccount((prev) => ({
                      ...prev,
                      providerName: e.target.value,
                    }))
                  }
                  fullWidth
                />

                <TextField
                  fullWidth
                  label="Account Holder Name"
                  value={newAccount.accountHolder}
                  onChange={(e) =>
                    setNewAccount((prev) => ({
                      ...prev,
                      accountHolder: e.target.value,
                    }))
                  }
                />

                <TextField
                  fullWidth
                  label="Account Number"
                  value={query}
                  disabled
                />

                <Button
                  variant="contained"
                  onClick={handleCreateBank}
                  disabled={
                    isCreating ||
                    !newAccount.accountHolder.trim() ||
                    !newAccount.providerName.trim()
                  }
                >
                  {isCreating ? (
                    <>
                      <CircularProgress
                        size={18}
                        color="inherit"
                        sx={{ mr: 1 }}
                      />
                      Creating...
                    </>
                  ) : (
                    "Add Bank Account"
                  )}
                </Button>
              </Box>
            )}

          {/* Other Bank Lookup Errors */}
          {type === "BANK_ACCOUNT" &&
            searchId === query.trim() &&
            bankError &&
            bankError.response?.status !== 404 && (
              <Alert severity="error">
                <Typography fontWeight={600}>
                  Unable to verify bank account
                </Typography>
                Something went wrong while checking this account. Please try
                again later.
              </Alert>
            )}
        </Stack>
      </DialogContent>

      {/* Dialog Actions */}
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
      </DialogActions>
    </Dialog>
  );
}
