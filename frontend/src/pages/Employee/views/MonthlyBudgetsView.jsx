import { useState } from "react";
import { Alert, Box, Grid, IconButton, Skeleton, Tooltip, Typography } from "@mui/material";
import { motion } from "framer-motion";
import AddRounded from "@mui/icons-material/AddRounded";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import EditRounded from "@mui/icons-material/EditRounded";
import AccountBalanceWalletRounded from "@mui/icons-material/AccountBalanceWalletRounded";
import WarningAmberRounded from "@mui/icons-material/WarningAmberRounded";
import SavingsRounded from "@mui/icons-material/SavingsRounded";
import PaymentsRounded from "@mui/icons-material/PaymentsRounded";
import RefreshRounded from "@mui/icons-material/RefreshRounded";
import NotificationsActiveRounded from "@mui/icons-material/NotificationsActiveRounded";
import {
  Btn,
  Caption,
  ConfirmDialog,
  EmptyState,
  FormDialog,
  KV,
  Meter,
  Panel,
  StatCard,
  StatusChip,
  Tile,
  cardSx,
  meterColor,
} from "../components/SharedUI.jsx";
import { Stagger, fadeUp } from "../motion.jsx";
import MonthPicker from "../components/MonthPicker.jsx";
import { useFeedback } from "../components/useFeedback.jsx";
import { useCategories } from "../../../api/categories.api.js";
import {
  useDeleteBudgetItem,
  useMonthlyBudget,
  useUpsertBudgetItem,
} from "../../../api/budgets.api.js";
import { apiErrorMessage, currentMonthKey, formatTaka, monthLabel } from "../../../utils/money.js";
import { monthDays } from "../../../utils/finance.js";

const STATUS_LABEL = {
  on_track: "On Track",
  warning: "Warning",
  over_budget: "Over Budget",
};

const num = { fontVariantNumeric: "tabular-nums" };
const emptyForm = { categoryId: "", limitAmount: "", warningThreshold: "80" };

const Dot = ({ color }) => (
  <Box component="span" sx={{ width: 10, height: 10, borderRadius: "50%", bgcolor: color, flexShrink: 0, display: "inline-block" }} />
);

function validate(form) {
  const errors = {};
  if (!form.categoryId) errors.categoryId = "Choose a category";
  const limit = String(form.limitAmount).trim();
  if (!limit) errors.limitAmount = "Enter a monthly limit";
  else if (!/^\d+(\.\d{1,2})?$/.test(limit) || Number(limit) <= 0)
    errors.limitAmount = "Must be greater than 0, with at most 2 decimals";
  const threshold = String(form.warningThreshold).trim();
  if (!/^\d+$/.test(threshold) || Number(threshold) < 1 || Number(threshold) > 100)
    errors.warningThreshold = "Whole number from 1 to 100";
  return errors;
}

function CardSkeleton({ height = 150 }) {
  return (
    <Box sx={{ ...cardSx, p: { xs: 2.25, md: 3 }, height }}>
      <Skeleton width="40%" height={24} />
      <Skeleton width="60%" height={16} sx={{ mb: 2 }} />
      <Skeleton variant="rounded" height={8} />
      <Skeleton width="50%" height={16} sx={{ mt: 1.5 }} />
    </Box>
  );
}

export function MonthlyBudgetsView() {
  const thisMonth = currentMonthKey(); // Asia/Dhaka
  const [month, setMonth] = useState(thisMonth);
  const [dialog, setDialog] = useState(null); // null | { item? }
  const [form, setForm] = useState(emptyForm);
  const [touched, setTouched] = useState(false);
  const [formError, setFormError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [notify, feedback] = useFeedback();

  const { data: budget, isPending, isError, error, refetch, isFetching, isPlaceholderData } =
    useMonthlyBudget(month);
  const { data: categories = [], isPending: categoriesPending } = useCategories("expense");
  const upsertBudget = useUpsertBudgetItem();
  const deleteBudget = useDeleteBudgetItem();

  const summary = budget?.summary;
  const items = budget?.items || [];
  const unbudgeted = budget?.unbudgeted || [];
  const itemByCategory = new Map(items.map((i) => [i.categoryId, i]));
  const editing = dialog?.item || null;

  const { daysInMonth, daysLeft, phase } = monthDays(month);
  const usedPct =
    summary && summary.totalBudget > 0 ? Math.round((summary.totalSpent / summary.totalBudget) * 100) : 0;
  const dailyAllowance =
    phase !== "past" && summary && summary.totalRemaining > 0 && daysLeft > 0
      ? summary.totalRemaining / daysLeft
      : null;

  const errors = validate(form);
  const showErrors = touched;
  const existing = !editing && form.categoryId ? itemByCategory.get(form.categoryId) : null;

  /* ───── dialog ───── */
  const openDialog = ({ item, categoryId } = {}) => {
    setForm(
      item
        ? {
            categoryId: item.categoryId,
            limitAmount: String(item.limitAmount),
            warningThreshold: String(item.warningThreshold),
          }
        : { ...emptyForm, categoryId: categoryId || "" },
    );
    setTouched(false);
    setFormError("");
    setDialog({ item });
  };

  const handleSave = async () => {
    setTouched(true);
    if (Object.keys(errors).length) return;
    const category = categories.find((c) => c.id === form.categoryId);
    try {
      await upsertBudget.mutateAsync({
        month,
        categoryId: form.categoryId,
        limitAmount: String(form.limitAmount).trim(),
        warningThreshold: Number(form.warningThreshold),
      });
      notify(
        `${editing || existing ? "Updated" : "Set"} ${category?.name || "category"} budget to ${formatTaka(form.limitAmount)} for ${monthLabel(month)}.`,
      );
      setDialog(null);
    } catch (err) {
      setFormError(apiErrorMessage(err, "Could not save the budget."));
    }
  };

  const handleDelete = async () => {
    try {
      await deleteBudget.mutateAsync(deleteTarget.id);
      notify(`Removed the ${deleteTarget.category.name} limit for ${monthLabel(month)}.`);
      setDeleteTarget(null);
    } catch (err) {
      notify(apiErrorMessage(err, "Could not remove the budget."), "error");
      setDeleteTarget(null);
    }
  };

  const categoryOptions = categories.map((c) => {
    const item = itemByCategory.get(c.id);
    return {
      value: c.id,
      label: item && !editing ? `${c.name} · budgeted ${formatTaka(item.limitAmount)}` : c.name,
    };
  });

  return (
    <Stagger sx={{ display: "grid", gap: 3 }}>
      {/* Header */}
      <Box
        component={motion.div}
        variants={fadeUp}
        sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 2 }}
      >
        <Box>
          <Typography variant="h4">Monthly Budgets</Typography>
          <Typography color="text.secondary" sx={{ mt: 0.4, fontSize: 14.5 }}>
            Category spending limits for {monthLabel(month)}
            {isFetching && !isPending ? " · updating…" : ""}
          </Typography>
        </Box>
        <Box sx={{ display: "flex", gap: 1.5, alignItems: "center", flexWrap: "wrap" }}>
          <MonthPicker value={month} onChange={setMonth} />
          <Btn
            variant="contained"
            startIcon={<AddRounded />}
            onClick={() => openDialog()}
            disabled={categoriesPending}
          >
            Set Category Budget
          </Btn>
        </Box>
      </Box>

      {isError && (
        <Alert
          severity="error"
          sx={{ borderRadius: "10px" }}
          action={
            <Btn size="small" color="inherit" startIcon={<RefreshRounded />} onClick={() => refetch()}>
              Retry
            </Btn>
          }
        >
          {apiErrorMessage(error, "Could not load this month's budget.")}
        </Alert>
      )}

      {/* Overview */}
      <Grid container spacing={2.5} sx={{ opacity: isPlaceholderData ? 0.6 : 1, transition: "opacity 0.2s" }}>
        <Grid size={{ xs: 12, lg: 5 }}>
          {isPending || !summary ? (
            <CardSkeleton height={212} />
          ) : (
            <Panel
              title="Overall Utilization"
              subtitle={
                phase === "past"
                  ? `${monthLabel(month)} is closed`
                  : phase === "future"
                    ? `Starts in the future · ${daysInMonth} days`
                    : `${daysLeft} of ${daysInMonth} days left (Asia/Dhaka)`
              }
              sx={{ height: "100%" }}
            >
              {summary.totalBudget === 0 ? (
                <Caption>Set at least one category limit to track overall utilization.</Caption>
              ) : (
                <Box sx={{ display: "grid", gap: 1.5 }}>
                  <Meter
                    value={Math.min(usedPct, 100)}
                    height={10}
                    color={meterColor(usedPct, 80, 100)}
                    left={
                      <Typography variant="body2" fontWeight={700} sx={num}>
                        {formatTaka(summary.totalSpent)} of {formatTaka(summary.totalBudget)}
                      </Typography>
                    }
                    right={
                      <Typography variant="body2" fontWeight={700} sx={num} color={usedPct > 100 ? "error.main" : "text.secondary"}>
                        {usedPct}% used
                      </Typography>
                    }
                  />
                  <KV label={summary.totalRemaining < 0 ? "Over budget by" : "Remaining"}>
                    <Typography variant="body2" fontWeight={700} sx={num} color={summary.totalRemaining < 0 ? "error.main" : "success.main"}>
                      {formatTaka(Math.abs(summary.totalRemaining))}
                    </Typography>
                  </KV>
                  <KV label="Safe to spend per day">
                    <Typography variant="body2" fontWeight={700} sx={num}>
                      {dailyAllowance === null ? "—" : formatTaka(dailyAllowance)}
                    </Typography>
                  </KV>
                </Box>
              )}
            </Panel>
          )}
        </Grid>
        <Grid size={{ xs: 12, lg: 7 }}>
          <Grid container spacing={2.5}>
            {isPending || !summary ? (
              [0, 1, 2, 3].map((i) => (
                <Grid key={i} size={{ xs: 12, sm: 6 }}><CardSkeleton height={96} /></Grid>
              ))
            ) : (
              <>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <StatCard
                    label="Total Monthly Budget"
                    value={summary.totalBudget}
                    format={formatTaka}
                    note={`Across ${items.length} ${items.length === 1 ? "category" : "categories"}`}
                    icon={<AccountBalanceWalletRounded fontSize="small" />}
                  />
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <StatCard
                    label="Spent in Budgeted Categories"
                    value={summary.totalSpent}
                    format={formatTaka}
                    note="Posted expenses this month"
                    tone="secondary"
                    icon={<PaymentsRounded fontSize="small" />}
                  />
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <StatCard
                    label={summary.totalRemaining < 0 ? "Over Budget" : "Remaining"}
                    value={Math.abs(summary.totalRemaining)}
                    format={formatTaka}
                    note={summary.totalRemaining < 0 ? "Spending exceeds your limits" : "Left across all limits"}
                    tone={summary.totalRemaining < 0 ? "error" : "success"}
                    icon={<SavingsRounded fontSize="small" />}
                  />
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <StatCard
                    label="Budget Alerts"
                    value={summary.alertCount}
                    format={(n) => `${Math.round(n)}`}
                    note="Categories at warning or over limit"
                    tone={summary.alertCount > 0 ? "warning" : "success"}
                    icon={<WarningAmberRounded fontSize="small" />}
                  />
                </Grid>
              </>
            )}
          </Grid>
        </Grid>
      </Grid>

      {/* Category limits */}
      {isPending ? (
        <Grid container spacing={2.5}>
          {[0, 1].map((i) => <Grid key={i} size={{ xs: 12, md: 6 }}><CardSkeleton /></Grid>)}
        </Grid>
      ) : budget && items.length === 0 ? (
        <EmptyState
          title={`No category budgets for ${monthLabel(month)}`}
          description="Click “Set Category Budget” to add a spending limit, e.g. ৳5,000 for Food."
        />
      ) : (
        <Grid container spacing={2.5}>
          {items.map((item) => (
            <Grid key={item.id} size={{ xs: 12, md: 6, xl: 4 }}>
              <Panel
                title={
                  <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: 1 }}>
                    <Dot color={item.category.color} />
                    {item.category.name}
                  </Box>
                }
                subtitle={`Limit ${formatTaka(item.limitAmount)} · alert at ${item.warningThreshold}%`}
                action={
                  <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                    <StatusChip status={STATUS_LABEL[item.status]} />
                    <Tooltip title="Edit limit">
                      <IconButton size="small" aria-label={`Edit ${item.category.name} budget`} onClick={() => openDialog({ item })}>
                        <EditRounded fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Remove limit">
                      <IconButton size="small" color="error" aria-label={`Remove ${item.category.name} budget`} onClick={() => setDeleteTarget(item)}>
                        <DeleteOutlineRounded fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </Box>
                }
              >
                <Meter
                  value={Math.min(item.percentUsed, 100)}
                  color={meterColor(item.percentUsed, item.warningThreshold, 100)}
                  left={
                    <Typography variant="body2" fontWeight={600} sx={num}>
                      {formatTaka(item.spentAmount)} of {formatTaka(item.limitAmount)}
                    </Typography>
                  }
                  right={
                    <Typography
                      variant="body2"
                      fontWeight={700}
                      sx={num}
                      color={item.remainingAmount < 0 ? "error.main" : "text.secondary"}
                    >
                      {item.remainingAmount < 0
                        ? `Over by ${formatTaka(Math.abs(item.remainingAmount))}`
                        : `${formatTaka(item.remainingAmount)} left`}
                    </Typography>
                  }
                />
                <Box sx={{ display: "flex", justifyContent: "space-between", mt: 1.25 }}>
                  <Caption sx={num}>{item.percentUsed}% used</Caption>
                  <Caption sx={{ display: "inline-flex", alignItems: "center", gap: 0.5 }}>
                    <NotificationsActiveRounded sx={{ fontSize: 14 }} />
                    Alerts at {formatTaka((item.limitAmount * item.warningThreshold) / 100)}
                  </Caption>
                </Box>
              </Panel>
            </Grid>
          ))}
        </Grid>
      )}

      {/* Unbudgeted spending */}
      {unbudgeted.length > 0 && (
        <Panel
          title="Unbudgeted Spending"
          subtitle={`Expense categories with spending in ${monthLabel(month)} but no limit`}
        >
          <Box sx={{ display: "grid", gap: 1.25 }}>
            {unbudgeted.map((u) => (
              <Tile key={u.category.id} row>
                <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
                  <Dot color={u.category.color} />
                  <Box>
                    <Typography variant="body2" fontWeight={600}>{u.category.name}</Typography>
                    <Caption sx={num}>Spent {formatTaka(u.spentAmount)} with no limit set</Caption>
                  </Box>
                </Box>
                <Btn size="small" variant="outlined" onClick={() => openDialog({ categoryId: u.category.id })}>
                  Set Limit
                </Btn>
              </Tile>
            ))}
          </Box>
        </Panel>
      )}

      <FormDialog
        open={Boolean(dialog)}
        onClose={() => setDialog(null)}
        title={editing ? `Edit ${editing.category.name} budget` : "Set Category Budget"}
        intro={<Caption block>Applies to {monthLabel(month)} only.</Caption>}
        form={form}
        setForm={(updater) => {
          setFormError("");
          setForm(updater);
        }}
        onSubmit={handleSave}
        submitLabel={upsertBudget.isPending ? "Saving…" : editing || existing ? "Update Limit" : "Save Budget"}
        submitDisabled={upsertBudget.isPending}
        fields={[
          {
            key: "categoryId",
            label: "Category",
            options: categoryOptions,
            disabled: Boolean(editing),
            error: showErrors && Boolean(errors.categoryId),
            helperText:
              (showErrors && errors.categoryId) ||
              (existing
                ? `Already budgeted at ${formatTaka(existing.limitAmount)}; saving updates that limit.`
                : " "),
          },
          {
            key: "limitAmount",
            label: "Monthly limit (৳)",
            type: "number",
            placeholder: "5000",
            error: showErrors && Boolean(errors.limitAmount),
            helperText: (showErrors && errors.limitAmount) || " ",
            slotProps: { htmlInput: { min: 0, step: "0.01" } },
          },
          {
            key: "warningThreshold",
            label: "Alert threshold (%)",
            type: "number",
            placeholder: "80",
            error: showErrors && Boolean(errors.warningThreshold),
            helperText:
              (showErrors && errors.warningThreshold) ||
              "Status turns to Warning once spending reaches this share of the limit",
            slotProps: { htmlInput: { min: 1, max: 100, step: 1 } },
          },
        ]}
      >
        {formError && <Alert severity="error" sx={{ borderRadius: "10px" }}>{formError}</Alert>}
      </FormDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Remove Budget Limit"
        description={
          deleteTarget
            ? `Remove the ${monthLabel(month)} limit of ${formatTaka(deleteTarget.limitAmount)} for ${deleteTarget.category.name}? Transactions are not affected.`
            : ""
        }
        confirmLabel={deleteBudget.isPending ? "Removing…" : "Remove"}
        confirmColor="error"
        confirmDisabled={deleteBudget.isPending}
      />

      {feedback}
    </Stagger>
  );
}
