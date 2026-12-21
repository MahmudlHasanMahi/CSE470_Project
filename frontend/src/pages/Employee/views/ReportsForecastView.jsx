import { useState } from "react";
import {
  Alert,
  Box,
  GlobalStyles,
  Grid,
  IconButton,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip as MuiTooltip,
  Typography,
} from "@mui/material";
import { useTheme } from "@mui/material/styles";
import AddRounded from "@mui/icons-material/AddRounded";
import EditRounded from "@mui/icons-material/EditRounded";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import FileDownloadRounded from "@mui/icons-material/FileDownloadRounded";
import PrintRounded from "@mui/icons-material/PrintRounded";
import TrendingUpRounded from "@mui/icons-material/TrendingUpRounded";
import TrendingDownRounded from "@mui/icons-material/TrendingDownRounded";
import SavingsRounded from "@mui/icons-material/SavingsRounded";
import PercentRounded from "@mui/icons-material/PercentRounded";
import AccountBalanceRounded from "@mui/icons-material/AccountBalanceRounded";
import EventRepeatRounded from "@mui/icons-material/EventRepeatRounded";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Btn,
  Caption,
  ConfirmDialog,
  DataTable,
  EmptyState,
  FormDialog,
  Meter,
  Panel,
  StatCard,
  StatusChip,
  Tile,
} from "../components/SharedUI.jsx";
import {
  useCashflowForecast,
  useCreateRecurringPayment,
  useDeleteRecurringPayment,
  useReportSummary,
  useSetRecurringActive,
  useUpdateRecurringPayment,
} from "../../../api/reports.api.js";
import { useRecurring } from "../../../api/recurring.api.js";
import { useCategories } from "../../../api/categories.api.js";
import { useCreateIncomeExpense } from "../../../api/incomeExpense.api.js";
import {
  apiErrorMessage,
  currentMonthKey,
  formatPercent,
  formatTaka,
} from "../../../utils/money.js";
import {
  PAYMENT_METHODS,
  downloadCsv,
  formatDateKey,
  todayKey,
} from "../../../utils/finance.js";

const PRINT_AREA_ID = "ekpocket-report-print-area";

// Backend stores recurring methods in the auto-pay format; map them back.
const RECURRING_METHOD_TO_UI = {
  CASH: "cash",
  CARD: "card",
  "BANK TRANSFER": "bank",
  "MOBILE BANKING": "bkash",
  WALLET: "wallet",
};

const emptyRecurring = () => ({
  name: "",
  type: "expense",
  amount: "",
  frequency: "monthly",
  nextDueDate: todayKey(),
  categoryId: "",
  paymentMethod: "cash",
  description: "",
  autoPay: false,
});

const isMoney = (v) => /^\d+(\.\d{1,2})?$/.test(String(v).trim()) && Number(v) > 0;
const compactTaka = (v) =>
  Math.abs(v) >= 1000 ? `৳${(v / 1000).toFixed(Math.abs(v) >= 10000 ? 0 : 1)}k` : `৳${Math.round(v)}`;

export function ReportsForecastView() {
  const theme = useTheme();

  /* ───── summary state ───── */
  const [period, setPeriod] = useState("monthly");
  const [date, setDate] = useState(todayKey);
  const { data: summary, isError: summaryError, error: summaryErr } = useReportSummary(period, date);

  /* ───── forecast state ───── */
  const [horizon, setHorizon] = useState("month"); // "month" | "30d"
  const [forecastMonth, setForecastMonth] = useState(currentMonthKey);
  const {
    data: forecast,
    isError: forecastError,
    error: forecastErr,
  } = useCashflowForecast(horizon === "30d" ? { days: 30 } : { month: forecastMonth });

  /* ───── recurring state ───── */
  const { data: recurring = [] } = useRecurring();
  const { data: categories = [] } = useCategories();
  const createRecurring = useCreateRecurringPayment();
  const updateRecurring = useUpdateRecurringPayment();
  const setActive = useSetRecurringActive();
  const deleteRecurring = useDeleteRecurringPayment();
  const createEntry = useCreateIncomeExpense();

  const [recDialog, setRecDialog] = useState(null); // null | { item? }
  const [recForm, setRecFormState] = useState(emptyRecurring);
  const [recError, setRecError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [rowError, setRowError] = useState("");

  const [recordTarget, setRecordTarget] = useState(null); // overdue/today occurrence
  const [recordForm, setRecordForm] = useState({ paymentMethod: "cash", categoryId: "" });
  const [recordError, setRecordError] = useState("");

  const editingRec = recDialog?.item || null;
  const categoriesFor = (type) => categories.filter((c) => c.type === type);

  const setRecForm = (updater) =>
    setRecFormState((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      if (next.type !== prev.type) next.categoryId = "";
      return next;
    });

  /* ───── export / print ───── */
  const exportCsv = () => {
    if (!summary) return;
    const rows = [
      ["EkPocket report", summary.label],
      ["Period", summary.period, summary.startDate, summary.endDate],
      [],
      ["Income (BDT)", summary.income],
      ["Expenses (BDT)", summary.expenses],
      ["Net savings (BDT)", summary.netSavings],
      ["Savings rate (%)", summary.savingsRate ?? ""],
      ["Transactions", summary.transactionCount],
      [],
      ["Category breakdown"],
      ["Type", "Category", "Amount (BDT)", "Share (%)", "Count"],
      ...[...summary.categoryBreakdown.expense, ...summary.categoryBreakdown.income].map((c) => [
        c.type,
        c.name,
        c.amount,
        c.sharePct,
        c.count,
      ]),
      [],
      ["Transactions"],
      ["Date", "Reference", "Type", "Category", "Payment method", "Description", "Amount (BDT)"],
      ...summary.transactions.map((t) => [
        t.date,
        t.reference,
        t.type,
        t.category,
        t.paymentMethod,
        t.description,
        t.amount,
      ]),
    ];
    downloadCsv(`ekpocket-${summary.period}-report-${summary.startDate}.csv`, rows);
  };

  /* ───── recurring CRUD ───── */
  const openRecurring = (item) => {
    setRecFormState(
      item
        ? {
            name: item.name,
            type: item.type || "expense",
            amount: String(item.amount),
            frequency: String(item.frequency).toLowerCase(),
            nextDueDate: String(item.nextDueDate).slice(0, 10),
            categoryId: item.categoryId || "",
            paymentMethod: RECURRING_METHOD_TO_UI[item.paymentMethod] || "cash",
            description: item.description || "",
            autoPay: Boolean(item.autoPay),
          }
        : emptyRecurring(),
    );
    setRecError("");
    setRecDialog({ item });
  };

  const saveRecurring = async () => {
    if (!recForm.name.trim()) return setRecError("Give it a name.");
    if (!isMoney(recForm.amount)) return setRecError("Enter a positive amount with at most 2 decimal places.");
    if (!recForm.nextDueDate) return setRecError("Choose the next due date.");
    const payload = {
      name: recForm.name.trim(),
      type: recForm.type,
      amount: String(recForm.amount).trim(),
      frequency: recForm.frequency,
      categoryId: recForm.categoryId || null,
      paymentMethod: recForm.paymentMethod,
      description: recForm.description,
      autoPay: recForm.autoPay,
    };
    try {
      if (editingRec) {
        await updateRecurring.mutateAsync({ id: editingRec.id, ...payload, nextDueDate: recForm.nextDueDate });
      } else {
        await createRecurring.mutateAsync({ ...payload, startDate: recForm.nextDueDate });
      }
      setRecDialog(null);
    } catch (err) {
      setRecError(apiErrorMessage(err, "Could not save the recurring payment."));
    }
  };

  const toggleActive = async (item) => {
    setRowError("");
    try {
      await setActive.mutateAsync({ id: item.id, isActive: !item.isActive });
    } catch (err) {
      setRowError(apiErrorMessage(err, "Could not change the status."));
    }
  };

  const confirmDelete = async () => {
    try {
      await deleteRecurring.mutateAsync(deleteTarget.id);
      setDeleteTarget(null);
    } catch (err) {
      setRowError(apiErrorMessage(err, "Could not delete it."));
      setDeleteTarget(null);
    }
  };

  /* ───── record an occurrence as a transaction ───── */
  const openRecord = (occurrence) => {
    setRecordTarget(occurrence);
    setRecordForm({ paymentMethod: "cash", categoryId: occurrence.category?.id || "" });
    setRecordError("");
  };

  const saveRecord = async () => {
    if (!recordForm.categoryId) return setRecordError("Choose a category.");
    try {
      await createEntry.mutateAsync({
        type: recordTarget.type,
        amount: recordTarget.amount,
        date: recordTarget.date <= todayKey() ? recordTarget.date : todayKey(),
        categoryId: recordForm.categoryId,
        paymentMethod: recordForm.paymentMethod,
        description: `Recurring: ${recordTarget.name}`,
        recurringPaymentId: recordTarget.recurringPaymentId,
      });
      setRecordTarget(null);
    } catch (err) {
      setRecordError(apiErrorMessage(err, "Could not record it."));
    }
  };

  /* ───── tables ───── */
  const recurringColumns = [
    {
      label: "Name",
      render: (r) => (
        <Box>
          <Typography variant="body2" fontWeight={600}>{r.name}</Typography>
          <Caption>{r.category?.name || "No category"}{r.description ? ` · ${r.description}` : ""}</Caption>
        </Box>
      ),
    },
    { label: "Type", render: (r) => (r.type === "income" ? "Income" : "Expense") },
    {
      label: "Amount",
      align: "right",
      render: (r) => (
        <Typography variant="body2" fontWeight={700} color={r.type === "income" ? "success.main" : "error.main"}>
          {formatTaka(r.amount)}
        </Typography>
      ),
    },
    { label: "Frequency", render: (r) => String(r.frequency).charAt(0) + String(r.frequency).slice(1).toLowerCase() },
    { label: "Next due", render: (r) => formatDateKey(String(r.nextDueDate).slice(0, 10)) },
    { label: "Status", render: (r) => <StatusChip status={r.isActive ? "Active" : r.status.toLowerCase()} /> },
    {
      label: "Actions",
      align: "right",
      render: (r) => {
        const closed = r.status === "CANCELLED" || r.status === "COMPLETED";
        return (
          <Box sx={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 0.5 }}>
            <MuiTooltip title={closed ? `Already ${r.status.toLowerCase()}` : r.isActive ? "Deactivate" : "Activate"}>
              <span>
                <Switch
                  size="small"
                  checked={Boolean(r.isActive)}
                  disabled={closed}
                  onChange={() => toggleActive(r)}
                  slotProps={{ input: { "aria-label": r.isActive ? "Deactivate" : "Activate" } }}
                />
              </span>
            </MuiTooltip>
            <IconButton size="small" aria-label="Edit recurring payment" onClick={() => openRecurring(r)}>
              <EditRounded fontSize="small" />
            </IconButton>
            <IconButton size="small" color="error" aria-label="Delete recurring payment" onClick={() => setDeleteTarget(r)}>
              <DeleteOutlineRounded fontSize="small" />
            </IconButton>
          </Box>
        );
      },
    },
  ];

  const occurrenceRow = (o, canRecord) => (
    <Tile key={`${o.recurringPaymentId}-${o.date}`} row>
      <Box>
        <Typography variant="body2" fontWeight={600}>{o.name}</Typography>
        <Caption>{formatDateKey(o.date)} · {o.frequency}</Caption>
      </Box>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <Typography variant="body2" fontWeight={700} color={o.type === "income" ? "success.main" : "error.main"}>
          {o.type === "income" ? "+" : "−"}{formatTaka(o.amount)}
        </Typography>
        {canRecord && (
          <Btn size="small" variant="outlined" className="no-print" onClick={() => openRecord(o)}>
            Record
          </Btn>
        )}
      </Box>
    </Tile>
  );

  const today = todayKey();
  const expenseRows = summary?.categoryBreakdown?.expense || [];
  const incomeRows = summary?.categoryBreakdown?.income || [];
  const frequencyOptions = [
    { value: "weekly", label: "Weekly" },
    { value: "monthly", label: "Monthly" },
    // Schedules made on the Recurring Payments page may use other frequencies.
    ...(["weekly", "monthly"].includes(recForm.frequency)
      ? []
      : [{ value: recForm.frequency, label: recForm.frequency.charAt(0).toUpperCase() + recForm.frequency.slice(1) }]),
  ];

  return (
    <Box sx={{ display: "grid", gap: 3 }}>
      {/* Print only the report area, without the app navigation. */}
      <GlobalStyles
        styles={{
          "@media print": {
            "body *": { visibility: "hidden" },
            [`#${PRINT_AREA_ID}, #${PRINT_AREA_ID} *`]: { visibility: "visible" },
            [`#${PRINT_AREA_ID}`]: { position: "absolute", left: 0, top: 0, width: "100%", padding: 24 },
            ".no-print": { display: "none !important" },
          },
        }}
      />

      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 2 }}>
        <Box>
          <Typography variant="h5" fontWeight={700}>Reports &amp; Cash-Flow Forecast</Typography>
          <Caption>Weekly or monthly summaries, recurring income and bills, and your projected balance in BDT</Caption>
        </Box>
        <Box sx={{ display: "flex", gap: 1.5, alignItems: "center", flexWrap: "wrap" }}>
          <ToggleButtonGroup exclusive size="small" value={period} onChange={(_, v) => v && setPeriod(v)}>
            <ToggleButton value="weekly">Weekly</ToggleButton>
            <ToggleButton value="monthly">Monthly</ToggleButton>
          </ToggleButtonGroup>
          <TextField
            size="small"
            type="date"
            label={period === "weekly" ? "Week containing" : "Month containing"}
            value={date}
            onChange={(e) => e.target.value && setDate(e.target.value)}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <Btn variant="outlined" startIcon={<FileDownloadRounded />} onClick={exportCsv} disabled={!summary}>
            Export CSV
          </Btn>
          <Btn variant="outlined" startIcon={<PrintRounded />} onClick={() => window.print()} disabled={!summary}>
            Print
          </Btn>
        </Box>
      </Box>

      {/* ───── Printable summary ───── */}
      <Box id={PRINT_AREA_ID} sx={{ display: "grid", gap: 3 }}>
        <Box>
          <Typography variant="h6" fontWeight={600}>
            {period === "weekly" ? "Weekly" : "Monthly"} summary · {summary?.label || "…"}
          </Typography>
          <Caption>
            {summary ? `${formatDateKey(summary.startDate)} – ${formatDateKey(summary.endDate)} · ${summary.transactionCount} posted transactions` : "Loading…"}
          </Caption>
        </Box>

        {summaryError && (
          <Alert severity="error" sx={{ borderRadius: "10px" }}>
            {apiErrorMessage(summaryErr, "Could not load the summary.")}
          </Alert>
        )}

        <Grid container spacing={2.5}>
          <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
            <StatCard label="Income" value={Number(summary?.income || 0)} format={formatTaka} tone="success" icon={<TrendingUpRounded fontSize="small" />} />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
            <StatCard label="Expenses" value={Number(summary?.expenses || 0)} format={formatTaka} tone="error" icon={<TrendingDownRounded fontSize="small" />} />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
            <StatCard
              label="Net Savings"
              value={Number(summary?.netSavings || 0)}
              format={formatTaka}
              tone={Number(summary?.netSavings) < 0 ? "error" : "primary"}
              icon={<SavingsRounded fontSize="small" />}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
            <StatCard
              label="Savings Rate"
              value={summary?.savingsRate ?? 0}
              format={() => formatPercent(summary?.savingsRate, 1)}
              note={summary?.savingsRate === null ? "No income in this period" : "Net savings ÷ income"}
              tone="secondary"
              icon={<PercentRounded fontSize="small" />}
            />
          </Grid>
        </Grid>

        <Grid container spacing={2.5}>
          <Grid size={{ xs: 12, md: 7 }}>
            <Panel title="Spending by Category" subtitle="Top categories first">
              {expenseRows.length === 0 ? (
                <EmptyState title="No spending in this period" description="Recorded expenses will appear here." />
              ) : (
                <Box sx={{ display: "grid", gap: 1.75 }}>
                  {expenseRows.map((c) => (
                    <Box key={`${c.categoryId}-${c.name}`}>
                      <Meter
                        value={c.sharePct}
                        height={7}
                        left={
                          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                            <Box sx={{ width: 10, height: 10, borderRadius: "50%", bgcolor: c.color }} />
                            <Typography variant="body2" fontWeight={600}>{c.name}</Typography>
                            <Caption>{c.count} txn</Caption>
                          </Box>
                        }
                        right={
                          <Typography variant="body2" fontWeight={600}>
                            {formatTaka(c.amount)} · {c.sharePct}%
                          </Typography>
                        }
                      />
                    </Box>
                  ))}
                </Box>
              )}
            </Panel>
          </Grid>
          <Grid size={{ xs: 12, md: 5 }}>
            <Panel title="Income by Category">
              {incomeRows.length === 0 ? (
                <EmptyState title="No income in this period" description="Record income to see it here." />
              ) : (
                <Box sx={{ display: "grid", gap: 1.25 }}>
                  {incomeRows.map((c) => (
                    <Tile key={`${c.categoryId}-${c.name}`} row>
                      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                        <Box sx={{ width: 10, height: 10, borderRadius: "50%", bgcolor: c.color }} />
                        <Typography variant="body2" fontWeight={600}>{c.name}</Typography>
                      </Box>
                      <Typography variant="body2" fontWeight={700} color="success.main">
                        {formatTaka(c.amount)} · {c.sharePct}%
                      </Typography>
                    </Tile>
                  ))}
                </Box>
              )}
            </Panel>
          </Grid>
        </Grid>
        {summary?.truncated && (
          <Caption>Only the latest 1,000 transactions are included in the export.</Caption>
        )}
      </Box>

      {/* ───── Forecast ───── */}
      <Panel
        title="Cash-Flow Forecast"
        subtitle="Recorded balance plus expected recurring income, minus expected recurring expenses"
        action={
          <Box sx={{ display: "flex", gap: 1.5, alignItems: "center", flexWrap: "wrap" }}>
            <ToggleButtonGroup exclusive size="small" value={horizon} onChange={(_, v) => v && setHorizon(v)}>
              <ToggleButton value="month">Through month end</ToggleButton>
              <ToggleButton value="30d">Next 30 days</ToggleButton>
            </ToggleButtonGroup>
            {horizon === "month" && (
              <TextField
                size="small"
                type="month"
                value={forecastMonth}
                onChange={(e) => e.target.value && setForecastMonth(e.target.value)}
                slotProps={{ htmlInput: { min: currentMonthKey() } }}
              />
            )}
          </Box>
        }
      >
        {forecastError ? (
          <Alert severity="error" sx={{ borderRadius: "10px" }}>
            {apiErrorMessage(forecastErr, "Could not load the forecast.")}
          </Alert>
        ) : (
          <Box sx={{ display: "grid", gap: 2.5 }}>
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
                <StatCard label="Recorded Balance" value={Number(forecast?.recordedBalance || 0)} format={formatTaka} note="Posted income − expenses to date" icon={<AccountBalanceRounded fontSize="small" />} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
                <StatCard label="Expected Income" value={Number(forecast?.expectedIncome || 0)} format={formatTaka} tone="success" icon={<TrendingUpRounded fontSize="small" />} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
                <StatCard label="Expected Expenses" value={Number(forecast?.expectedExpenses || 0)} format={formatTaka} tone="error" icon={<TrendingDownRounded fontSize="small" />} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
                <StatCard
                  label="Projected Balance"
                  value={Number(forecast?.projectedBalance || 0)}
                  format={formatTaka}
                  note={forecast ? `On ${formatDateKey(forecast.endDate)}` : undefined}
                  tone={Number(forecast?.projectedBalance) < 0 ? "error" : "primary"}
                  icon={<EventRepeatRounded fontSize="small" />}
                />
              </Grid>
            </Grid>

            {forecast?.goesNegative && (
              <Alert severity="warning" sx={{ borderRadius: "10px" }}>
                Your projected balance drops to {formatTaka(forecast.lowestBalance.balance)} on{" "}
                {formatDateKey(forecast.lowestBalance.date)}.
              </Alert>
            )}

            <Box sx={{ height: 300 }}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={forecast?.series || []} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
                  <defs>
                    <linearGradient id="forecastFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={theme.palette.primary.main} stopOpacity={0.35} />
                      <stop offset="100%" stopColor={theme.palette.primary.main} stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" minTickGap={24} />
                  <YAxis tickFormatter={compactTaka} width={64} />
                  <Tooltip
                    formatter={(value, name) => [formatTaka(value), name]}
                    labelFormatter={(_, payload) => {
                      const p = payload?.[0]?.payload;
                      if (!p) return "";
                      const moves = [
                        p.income ? `+${formatTaka(p.income)} in` : null,
                        p.expense ? `−${formatTaka(p.expense)} out` : null,
                      ].filter(Boolean);
                      return `${formatDateKey(p.date)}${moves.length ? ` · ${moves.join(", ")}` : ""}`;
                    }}
                  />
                  {forecast?.goesNegative && (
                    <ReferenceLine y={0} stroke={theme.palette.error.main} strokeDasharray="4 4" />
                  )}
                  <Area
                    type="stepAfter"
                    dataKey="balance"
                    name="Projected balance (BDT)"
                    stroke={theme.palette.primary.main}
                    strokeWidth={2}
                    fill="url(#forecastFill)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </Box>

            <Grid container spacing={2.5}>
              <Grid size={{ xs: 12, md: 7 }}>
                <Typography variant="subtitle2" fontWeight={600} sx={{ mb: 1 }}>Upcoming recurring items</Typography>
                {forecast?.occurrences?.length ? (
                  <Box sx={{ display: "grid", gap: 1 }}>
                    {forecast.occurrences.map((o) => occurrenceRow(o, o.date === today))}
                  </Box>
                ) : (
                  <EmptyState title="Nothing scheduled" description="Add recurring income or bills below to project your balance." />
                )}
              </Grid>
              <Grid size={{ xs: 12, md: 5 }}>
                <Typography variant="subtitle2" fontWeight={600} sx={{ mb: 1 }}>
                  Overdue (not in projection){forecast?.overdueCount ? ` · ${forecast.overdueCount}` : ""}
                </Typography>
                {forecast?.overdue?.length ? (
                  <Box sx={{ display: "grid", gap: 1 }}>
                    {forecast.overdue.map((o) => occurrenceRow(o, true))}
                  </Box>
                ) : (
                  <Caption>No overdue recurring items.</Caption>
                )}
              </Grid>
            </Grid>
          </Box>
        )}
      </Panel>

      {/* ───── Recurring management ───── */}
      <Panel
        title="Recurring Income & Expenses"
        subtitle="Schedules used by the forecast. Deactivated items are left out of the projection."
        action={
          <Btn variant="contained" startIcon={<AddRounded />} onClick={() => openRecurring(null)}>
            Add Recurring
          </Btn>
        }
      >
        {rowError && <Alert severity="error" sx={{ borderRadius: "10px", mb: 2 }}>{rowError}</Alert>}
        {recurring.length === 0 ? (
          <EmptyState title="No recurring items" description="Add your salary, rent, or subscriptions to forecast your balance." />
        ) : (
          <DataTable columns={recurringColumns} rows={recurring} minWidth={860} />
        )}
      </Panel>

      <FormDialog
        open={Boolean(recDialog)}
        onClose={() => setRecDialog(null)}
        title={editingRec ? "Edit Recurring Item" : "Add Recurring Item"}
        form={recForm}
        setForm={setRecForm}
        onSubmit={saveRecurring}
        submitLabel={editingRec ? "Save Changes" : "Add"}
        fields={[
          { key: "name", label: "Name", placeholder: "e.g. Salary, House rent" },
          {
            key: "type",
            label: "Type",
            options: [
              { value: "expense", label: "Expense" },
              { value: "income", label: "Income" },
            ],
          },
          { key: "amount", label: "Amount (৳)", type: "number", slotProps: { htmlInput: { min: 0, step: "0.01" } } },
          { key: "frequency", label: "Frequency", options: frequencyOptions },
          { key: "nextDueDate", label: "Next due date", type: "date", slotProps: { inputLabel: { shrink: true } } },
          {
            key: "categoryId",
            label: "Category (optional)",
            options: [{ value: "", label: "No category" }, ...categoriesFor(recForm.type).map((c) => ({ value: c.id, label: c.name }))],
          },
          { key: "paymentMethod", label: "Payment method", options: PAYMENT_METHODS },
          { key: "description", label: "Description (optional)" },
          { key: "autoPay", label: "Auto-post to the ledger when due", type: "switch" },
        ]}
      >
        {recError && <Alert severity="error" sx={{ borderRadius: "10px" }}>{recError}</Alert>}
      </FormDialog>

      <FormDialog
        open={Boolean(recordTarget)}
        onClose={() => setRecordTarget(null)}
        title={recordTarget ? `Record ${recordTarget.name}` : ""}
        form={recordForm}
        setForm={setRecordForm}
        onSubmit={saveRecord}
        submitLabel="Record Transaction"
        intro={
          recordTarget ? (
            <Caption block>
              Records {recordTarget.type === "income" ? "income" : "an expense"} of {formatTaka(recordTarget.amount)} dated{" "}
              {formatDateKey(recordTarget.date <= today ? recordTarget.date : today)}, linked to this recurring item.
            </Caption>
          ) : null
        }
        fields={[
          { key: "paymentMethod", label: "Payment method", options: PAYMENT_METHODS.filter((m) => m.value !== "wallet") },
          {
            key: "categoryId",
            label: "Category",
            options: categoriesFor(recordTarget?.type || "expense").map((c) => ({ value: c.id, label: c.name })),
          },
        ]}
      >
        {recordError && <Alert severity="error" sx={{ borderRadius: "10px" }}>{recordError}</Alert>}
      </FormDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        title="Delete Recurring Item"
        description={deleteTarget ? `Delete "${deleteTarget.name}"? Recorded transactions are kept.` : ""}
        confirmLabel="Delete"
        confirmColor="error"
      />
    </Box>
  );
}
