import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Chip,
  Grid,
  IconButton,
  MenuItem,
  TablePagination,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import AddRounded from "@mui/icons-material/AddRounded";
import EditRounded from "@mui/icons-material/EditRounded";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import TrendingUpRounded from "@mui/icons-material/TrendingUpRounded";
import TrendingDownRounded from "@mui/icons-material/TrendingDownRounded";
import AccountBalanceRounded from "@mui/icons-material/AccountBalanceRounded";
import RestartAltRounded from "@mui/icons-material/RestartAltRounded";
import {
  Btn,
  Caption,
  ConfirmDialog,
  DataTable,
  EmptyState,
  FormDialog,
  Panel,
  SearchField,
  StatCard,
  StatusChip,
} from "../components/SharedUI.jsx";
import { useCategories } from "../../../api/categories.api.js";
import { useGetMyWallets } from "../../../api/users.api.js";
import {
  useCreateIncomeExpense,
  useDeleteIncomeExpense,
  useIncomeExpenses,
  useUpdateIncomeExpense,
} from "../../../api/incomeExpense.api.js";
import { apiErrorMessage, formatTaka } from "../../../utils/money.js";
import {
  PAYMENT_METHODS,
  formatDateKey,
  paymentMethodLabel,
  todayKey,
} from "../../../utils/finance.js";

const PAGE_SIZE = 25;

const defaultFilters = () => ({
  from: `${todayKey().slice(0, 7)}-01`,
  to: todayKey(),
  type: "",
  categoryId: "",
  paymentMethod: "",
  q: "",
});

const emptyForm = () => ({
  type: "expense",
  amount: "",
  date: todayKey(),
  categoryId: "",
  paymentMethod: "cash",
  walletId: "",
  description: "",
});

const TYPE_LABEL = { income: "Income", expense: "Expense", transfer: "Transfer" };

export function IncomeExpenseView() {
  const [filters, setFilters] = useState(defaultFilters);
  const [page, setPage] = useState(0);
  const [dialog, setDialog] = useState(null); // null | { mode: "create" | "edit", entry? }
  const [form, setFormState] = useState(emptyForm);
  const [formError, setFormError] = useState("");
  const [approval, setApproval] = useState(null); // 409 "needs approval" details
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteError, setDeleteError] = useState("");
  const [searchInput, setSearchInput] = useState("");

  // Wait until typing pauses before searching.
  useEffect(() => {
    const t = setTimeout(() => {
      setFilters((f) => (f.q === searchInput.trim() ? f : { ...f, q: searchInput.trim() }));
      setPage(0);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const query = { ...filters, limit: PAGE_SIZE, offset: page * PAGE_SIZE };
  const { data, isLoading, isError, error } = useIncomeExpenses(query);
  const { data: categories = [] } = useCategories();
  const { data: wallets = [] } = useGetMyWallets();
  const createEntry = useCreateIncomeExpense();
  const updateEntry = useUpdateIncomeExpense();
  const deleteEntry = useDeleteIncomeExpense();

  const items = data?.items || [];
  const totals = data?.totals || { income: 0, expenses: 0, net: 0 };
  const editing = dialog?.mode === "edit" ? dialog.entry : null;
  const lockedMoney = Boolean(editing?.walletLinked);

  const setFilter = (key, value) => {
    setFilters((f) => ({ ...f, [key]: value }));
    setPage(0);
  };

  // Keep dependent fields consistent while the user edits the form.
  const setForm = (updater) =>
    setFormState((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      if (next.type !== prev.type) next.categoryId = "";
      if (next.paymentMethod !== "wallet") next.walletId = "";
      else if (!editing) next.date = todayKey();
      return next;
    });

  const categoriesFor = (type) => categories.filter((c) => c.type === type);
  const activeWallets = wallets.filter((w) => w.status === "active");

  const openCreate = () => {
    setFormState(emptyForm());
    setFormError("");
    setApproval(null);
    setDialog({ mode: "create" });
  };

  const openEdit = (entry) => {
    setFormState({
      type: entry.type,
      amount: entry.amount,
      date: entry.date,
      categoryId: entry.category?.id || "",
      paymentMethod: entry.paymentMethod,
      walletId: entry.wallet?.id || "",
      description: entry.description || "",
    });
    setFormError("");
    setApproval(null);
    setDialog({ mode: "edit", entry });
  };

  const closeDialog = () => {
    setDialog(null);
    setApproval(null);
  };

  const validate = () => {
    if (!/^\d+(\.\d{1,2})?$/.test(String(form.amount).trim()) || Number(form.amount) <= 0)
      return "Enter a positive amount with at most 2 decimal places.";
    if (!form.date) return "Choose a date.";
    if (form.date > todayKey()) return "The date cannot be in the future.";
    if (!form.categoryId) return "Choose a category.";
    if (form.paymentMethod === "wallet" && !form.walletId)
      return "Choose the wallet used for this entry.";
    return "";
  };

  const handleSave = async () => {
    const problem = validate();
    if (problem) return setFormError(problem);
    setFormError("");

    const payload = {
      type: form.type,
      amount: String(form.amount).trim(),
      date: form.date,
      categoryId: form.categoryId,
      paymentMethod: form.paymentMethod,
      description: form.description,
      ...(form.paymentMethod === "wallet" ? { walletId: form.walletId } : {}),
    };

    try {
      if (editing) {
        // Wallet entries can only change their labels.
        const body = lockedMoney
          ? { categoryId: payload.categoryId, description: payload.description }
          : payload;
        await updateEntry.mutateAsync({ id: editing.id, ...body });
      } else {
        await createEntry.mutateAsync({
          ...payload,
          ...(approval ? { requestApproval: true } : {}),
        });
      }
      closeDialog();
    } catch (err) {
      const body = err?.response?.data;
      if (err?.response?.status === 409 && body?.requiresApproval) {
        setApproval(body);
        return;
      }
      setFormError(apiErrorMessage(err, "Could not save this entry."));
    }
  };

  const handleDelete = async () => {
    try {
      await deleteEntry.mutateAsync(deleteTarget.id);
      setDeleteTarget(null);
      setDeleteError("");
    } catch (err) {
      setDeleteError(apiErrorMessage(err, "Could not delete this entry."));
    }
  };

  const filterCategories = useMemo(
    () => (filters.type ? categoriesFor(filters.type) : categories),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [categories, filters.type],
  );

  const columns = [
    { label: "Date", render: (r) => formatDateKey(r.date) },
    {
      label: "Description",
      render: (r) => (
        <Box>
          <Typography variant="body2" fontWeight={600}>
            {r.description || "—"}
          </Typography>
          <Caption>
            {r.reference}
            {r.wallet ? ` · ${r.wallet.name}` : ""}
          </Caption>
        </Box>
      ),
    },
    {
      label: "Category",
      render: (r) =>
        r.category ? (
          <Chip
            size="small"
            label={r.category.name}
            variant="outlined"
            sx={{
              borderRadius: "8px",
              fontWeight: 600,
              borderColor: r.category.color || "divider",
            }}
          />
        ) : (
          <Caption>Uncategorized</Caption>
        ),
    },
    { label: "Method", render: (r) => paymentMethodLabel(r.paymentMethod) },
    { label: "Type", render: (r) => TYPE_LABEL[r.type] || r.type },
    { label: "Status", render: (r) => <StatusChip status={r.status} /> },
    {
      label: "Amount",
      align: "right",
      render: (r) => (
        <Typography
          variant="body2"
          fontWeight={700}
          color={r.type === "income" ? "success.main" : r.type === "expense" ? "error.main" : "text.primary"}
          sx={{ fontVariantNumeric: "tabular-nums" }}
        >
          {r.type === "income" ? "+" : r.type === "expense" ? "−" : ""}
          {formatTaka(r.amount)}
        </Typography>
      ),
    },
    {
      label: "Actions",
      align: "right",
      render: (r) =>
        r.editable ? (
          <Box sx={{ display: "flex", justifyContent: "flex-end", gap: 0.5 }}>
            <IconButton size="small" aria-label="Edit entry" onClick={() => openEdit(r)}>
              <EditRounded fontSize="small" />
            </IconButton>
            <IconButton
              size="small"
              color="error"
              aria-label="Delete entry"
              onClick={() => {
                setDeleteError("");
                setDeleteTarget(r);
              }}
            >
              <DeleteOutlineRounded fontSize="small" />
            </IconButton>
          </Box>
        ) : (
          <Tooltip title="Wallet transactions are managed from the Transactions page">
            <Caption>Wallet flow</Caption>
          </Tooltip>
        ),
    },
  ];

  return (
    <Box sx={{ display: "grid", gap: 3 }}>
      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 2 }}>
        <Box>
          <Typography variant="h5" fontWeight={700}>Income &amp; Expenses</Typography>
          <Caption>Record cash, bKash, bank, card and wallet entries, then filter and review them</Caption>
        </Box>
        <Btn variant="contained" startIcon={<AddRounded />} onClick={openCreate}>
          Add Entry
        </Btn>
      </Box>

      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, sm: 4 }}>
          <StatCard
            label="Income (filtered)"
            value={Number(totals.income)}
            format={formatTaka}
            note="Posted income in the current filter"
            tone="success"
            icon={<TrendingUpRounded fontSize="small" />}
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <StatCard
            label="Expenses (filtered)"
            value={Number(totals.expenses)}
            format={formatTaka}
            note="Posted spending in the current filter"
            tone="error"
            icon={<TrendingDownRounded fontSize="small" />}
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <StatCard
            label="Net"
            value={Number(totals.net)}
            format={formatTaka}
            note="Income minus expenses"
            tone={Number(totals.net) < 0 ? "error" : "primary"}
            icon={<AccountBalanceRounded fontSize="small" />}
          />
        </Grid>
      </Grid>

      <Panel
        title="Entries"
        subtitle={data ? `${data.total} matching entries` : "Loading…"}
        action={
          <Btn size="small" variant="outlined" startIcon={<RestartAltRounded />} onClick={() => { setFilters(defaultFilters()); setSearchInput(""); setPage(0); }}>
            Reset filters
          </Btn>
        }
      >
        <Box sx={{ display: "grid", gap: 1.5, gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)", lg: "repeat(6, 1fr)" }, mb: 2 }}>
          <TextField size="small" type="date" label="From" value={filters.from} onChange={(e) => setFilter("from", e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
          <TextField size="small" type="date" label="To" value={filters.to} onChange={(e) => setFilter("to", e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
          <TextField size="small" select label="Type" value={filters.type} onChange={(e) => { setFilter("type", e.target.value); setFilter("categoryId", ""); }}>
            <MenuItem value="">All types</MenuItem>
            <MenuItem value="income">Income</MenuItem>
            <MenuItem value="expense">Expense</MenuItem>
            <MenuItem value="transfer">Transfer</MenuItem>
          </TextField>
          <TextField size="small" select label="Category" value={filters.categoryId} onChange={(e) => setFilter("categoryId", e.target.value)}>
            <MenuItem value="">All categories</MenuItem>
            <MenuItem value="uncategorized">Uncategorized</MenuItem>
            {filterCategories.map((c) => (
              <MenuItem key={c.id} value={c.id}>{c.name} ({c.type})</MenuItem>
            ))}
          </TextField>
          <TextField size="small" select label="Payment method" value={filters.paymentMethod} onChange={(e) => setFilter("paymentMethod", e.target.value)}>
            <MenuItem value="">All methods</MenuItem>
            {PAYMENT_METHODS.map((m) => (
              <MenuItem key={m.value} value={m.value}>{m.label}</MenuItem>
            ))}
          </TextField>
          <SearchField value={searchInput} onChange={setSearchInput} placeholder="Search description…" sx={{ minWidth: 0 }} />
        </Box>

        {isError ? (
          <Alert severity="error" sx={{ borderRadius: "10px" }}>
            {apiErrorMessage(error, "Could not load entries.")}
          </Alert>
        ) : !isLoading && items.length === 0 ? (
          <EmptyState title="No entries match" description="Change the filters or add a new income or expense entry." />
        ) : (
          <>
            <DataTable columns={columns} rows={items} minWidth={900} />
            <TablePagination
              component="div"
              count={data?.total || 0}
              page={page}
              onPageChange={(_, p) => setPage(p)}
              rowsPerPage={PAGE_SIZE}
              rowsPerPageOptions={[PAGE_SIZE]}
            />
          </>
        )}
      </Panel>

      <FormDialog
        open={Boolean(dialog)}
        onClose={closeDialog}
        title={editing ? "Edit Entry" : "Add Income or Expense"}
        form={form}
        setForm={setForm}
        onSubmit={handleSave}
        submitLabel={approval ? "Request Approval" : editing ? "Save Changes" : "Save Entry"}
        intro={
          lockedMoney ? (
            <Alert severity="info" sx={{ borderRadius: "10px" }}>
              This entry moved wallet money, so only its category and description can change.
              Delete it to reverse the wallet and record it again.
            </Alert>
          ) : null
        }
        fields={[
          {
            key: "type",
            label: "Type",
            options: [
              { value: "expense", label: "Expense" },
              { value: "income", label: "Income" },
            ],
            disabled: lockedMoney,
          },
          { key: "amount", label: "Amount (৳)", type: "number", placeholder: "1500", disabled: lockedMoney, slotProps: { htmlInput: { min: 0, step: "0.01" } } },
          {
            key: "date",
            label: "Date",
            type: "date",
            disabled: lockedMoney || form.paymentMethod === "wallet",
            helperText: form.paymentMethod === "wallet" && !editing ? "Wallet entries are recorded for today" : undefined,
            slotProps: { inputLabel: { shrink: true }, htmlInput: { max: todayKey() } },
          },
          {
            key: "categoryId",
            label: "Category",
            options: categoriesFor(form.type).map((c) => ({ value: c.id, label: c.name })),
          },
          {
            key: "paymentMethod",
            label: "Payment method",
            options: editing && !lockedMoney ? PAYMENT_METHODS.filter((m) => m.value !== "wallet") : PAYMENT_METHODS,
            disabled: lockedMoney,
          },
          {
            key: "walletId",
            label: "Wallet",
            show: form.paymentMethod === "wallet",
            disabled: lockedMoney,
            options: activeWallets.map((w) => ({
              value: w.id,
              label: `${w.name} · ${formatTaka(w.balance)}`,
            })),
          },
          { key: "description", label: "Description", placeholder: "e.g. Lunch with client", multiline: true, minRows: 2 },
        ]}
      >
        {approval && (
          <Alert severity="warning" sx={{ borderRadius: "10px" }}>
            {approval.message}
            {approval.violations?.length ? `: ${approval.violations.join("; ")}.` : "."}
            {approval.approver ? ` It will be sent to ${approval.approver.name}.` : ""}
          </Alert>
        )}
        {formError && (
          <Alert severity="error" sx={{ borderRadius: "10px" }}>
            {formError}
          </Alert>
        )}
      </FormDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Entry"
        description={
          deleteTarget
            ? `Delete ${TYPE_LABEL[deleteTarget.type]?.toLowerCase()} of ${formatTaka(deleteTarget.amount)} on ${formatDateKey(deleteTarget.date)}?`
            : ""
        }
        warningText={
          deleteTarget?.walletLinked
            ? "This entry is linked to a wallet. Deleting it will reverse the wallet balance change."
            : undefined
        }
        confirmLabel="Delete"
        confirmColor="error"
      >
        {deleteError && (
          <Alert severity="error" sx={{ borderRadius: "10px" }}>
            {deleteError}
          </Alert>
        )}
      </ConfirmDialog>
    </Box>
  );
}
