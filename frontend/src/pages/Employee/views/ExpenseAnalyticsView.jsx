import { useMemo, useState } from "react";
import {
  Alert,
  Box,
  Chip,
  Grid,
  IconButton,
  Skeleton,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip as MuiTooltip,
  Typography,
  useTheme,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import { motion } from "framer-motion";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import AddRounded from "@mui/icons-material/AddRounded";
import CategoryRounded from "@mui/icons-material/CategoryRounded";
import TrendingDownRounded from "@mui/icons-material/TrendingDownRounded";
import TrendingUpRounded from "@mui/icons-material/TrendingUpRounded";
import InsightsRounded from "@mui/icons-material/InsightsRounded";
import CalendarMonthRounded from "@mui/icons-material/CalendarMonthRounded";
import EditRounded from "@mui/icons-material/EditRounded";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import LockRounded from "@mui/icons-material/LockRounded";
import CheckRounded from "@mui/icons-material/CheckRounded";
import RefreshRounded from "@mui/icons-material/RefreshRounded";
import {
  Btn,
  Caption,
  ConfirmDialog,
  DataTable,
  DetailDrawer,
  EmptyState,
  FormDialog,
  Meter,
  Panel,
  SearchField,
  StatCard,
  Tile,
  cardSx,
  lineColor,
} from "../components/SharedUI.jsx";
import { Stagger, fadeUp } from "../motion.jsx";
import MonthPicker from "../components/MonthPicker.jsx";
import { useFeedback } from "../components/useFeedback.jsx";
import { useChartStyle } from "../components/useChartStyle.js";
import { useExpenseAnalytics } from "../../../api/transaction.api.js";
import {
  useCategories,
  useCreateCategory,
  useDeleteCategory,
  useUpdateCategory,
} from "../../../api/categories.api.js";
import {
  apiErrorMessage,
  currentMonthKey,
  formatSigned,
  formatTaka,
  monthLabel,
} from "../../../utils/money.js";
import { monthDays } from "../../../utils/finance.js";

const HEX = /^#[0-9a-fA-F]{6}$/;
const MAX_NAME = 50;
const num = { fontVariantNumeric: "tabular-nums" };

const compactTaka = (v) =>
  Math.abs(v) >= 1000
    ? `৳${(v / 1000).toFixed(Math.abs(v) >= 10000 ? 0 : 1)}k`
    : `৳${Math.round(v)}`;

/* ───────── Small pieces ───────── */

const Dot = ({ color, size = 10 }) => (
  <Box sx={{ width: size, height: size, borderRadius: "50%", bgcolor: color, flexShrink: 0 }} />
);

function KpiSkeleton() {
  return (
    <Box sx={{ ...cardSx, p: 2.25 }}>
      <Skeleton width="55%" height={18} />
      <Skeleton width="70%" height={34} sx={{ mt: 1 }} />
      <Skeleton width="45%" height={16} />
    </Box>
  );
}

function ChangeChip({ pct }) {
  const up = pct > 0;
  const flat = pct === 0;
  return (
    <Chip
      size="small"
      variant="outlined"
      color={flat ? "default" : up ? "error" : "success"}
      icon={flat ? undefined : up ? <TrendingUpRounded /> : <TrendingDownRounded />}
      label={`${up ? "+" : ""}${pct}%`}
      sx={{ fontWeight: 600, borderRadius: "8px", ...num }}
    />
  );
}

/* ───────── Category manager ───────── */

// Swatches come from the theme so custom categories match the app palette.
function useSwatches() {
  const { palette } = useTheme();
  return useMemo(() => {
    const list = [
      palette.primary.main,
      palette.primary.light,
      palette.primary.dark,
      palette.secondary.main,
      palette.info.main,
      palette.success.main,
      palette.warning.main,
      palette.error.main,
      palette.error.light,
      palette.text.secondary,
    ].map((c) => c.toUpperCase());
    return [...new Set(list)];
  }, [palette]);
}

function SwatchPicker({ value, onChange }) {
  const swatches = useSwatches();
  return (
    <Box>
      <Caption block sx={{ mb: 1 }}>Color</Caption>
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
        {swatches.map((c) => {
          const selected = value?.toUpperCase() === c;
          return (
            <MuiTooltip key={c} title={c}>
              <Box
                component="button"
                type="button"
                aria-label={`Color ${c}`}
                aria-pressed={selected}
                onClick={() => onChange(c)}
                sx={{
                  width: 30,
                  height: 30,
                  borderRadius: "50%",
                  bgcolor: c,
                  border: 2,
                  borderColor: selected ? "text.primary" : "transparent",
                  outline: "none",
                  cursor: "pointer",
                  display: "grid",
                  placeItems: "center",
                  color: "primary.contrastText",
                  boxShadow: (t) => (selected ? `0 0 0 3px ${alpha(t.palette.primary.main, 0.25)}` : "none"),
                  "&:focus-visible": { boxShadow: (t) => `0 0 0 3px ${alpha(t.palette.primary.main, 0.45)}` },
                }}
              >
                {selected && <CheckRounded sx={{ fontSize: 16 }} />}
              </Box>
            </MuiTooltip>
          );
        })}
      </Box>
    </Box>
  );
}

function CategoryManager({ open, onClose, notify }) {
  const swatches = useSwatches();
  const [type, setType] = useState("expense");
  const { data: categories = [], isPending, isError, refetch } = useCategories(type);
  const createCategory = useCreateCategory();
  const updateCategory = useUpdateCategory();
  const deleteCategory = useDeleteCategory();

  const [dialog, setDialog] = useState(null); // null | { category? }
  const [form, setForm] = useState({ name: "", color: swatches[0] });
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState({ name: "", other: "" });
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteError, setDeleteError] = useState("");

  const custom = categories.filter((c) => c.userId);
  const defaults = categories.filter((c) => !c.userId);
  const editing = dialog?.category || null;
  const saving = createCategory.isPending || updateCategory.isPending;

  const nameError =
    serverError.name ||
    (touched && !form.name.trim() ? "Name is required" : "") ||
    (form.name.trim().length > MAX_NAME ? `Use ${MAX_NAME} characters or fewer` : "");
  const colorError = form.color && !HEX.test(form.color) ? "Use a hex value like #7743DB" : "";

  const openDialog = (category) => {
    setForm(category ? { name: category.name, color: category.color || swatches[0] } : { name: "", color: swatches[0] });
    setTouched(false);
    setServerError({ name: "", other: "" });
    setDialog({ category });
  };

  const setFormValue = (updater) => {
    setServerError({ name: "", other: "" });
    setForm(updater);
  };

  const save = async () => {
    setTouched(true);
    if (!form.name.trim() || form.name.trim().length > MAX_NAME || !HEX.test(form.color)) return;
    const payload = { name: form.name.trim(), color: form.color.toUpperCase() };
    try {
      if (editing) {
        await updateCategory.mutateAsync({ id: editing.id, ...payload });
        notify(`Updated "${payload.name}".`);
      } else {
        await createCategory.mutateAsync({ ...payload, type });
        notify(`Created ${type} category "${payload.name}".`);
      }
      setDialog(null);
    } catch (err) {
      const message = apiErrorMessage(err, "Could not save the category.");
      if (err?.response?.status === 409) setServerError({ name: message, other: "" });
      else setServerError({ name: "", other: message });
    }
  };

  const confirmDelete = async () => {
    try {
      await deleteCategory.mutateAsync(deleteTarget.id);
      notify(`Deleted "${deleteTarget.name}".`);
      setDeleteTarget(null);
    } catch (err) {
      // e.g. 400 "Remove this category from your monthly budgets before deleting it"
      setDeleteError(apiErrorMessage(err, "Could not delete the category."));
    }
  };

  const row = (c, locked) => (
    <Tile key={c.id} row p={1.25}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1.25, minWidth: 0 }}>
        <Dot color={c.color} size={12} />
        <Typography variant="body2" fontWeight={600} noWrap>{c.name}</Typography>
      </Box>
      {locked ? (
        <Chip size="small" icon={<LockRounded />} label="Default" variant="outlined" sx={{ borderRadius: "8px", fontWeight: 600 }} />
      ) : (
        <Box sx={{ display: "flex", gap: 0.25 }}>
          <IconButton size="small" aria-label={`Edit ${c.name}`} onClick={() => openDialog(c)}>
            <EditRounded fontSize="small" />
          </IconButton>
          <IconButton
            size="small"
            color="error"
            aria-label={`Delete ${c.name}`}
            onClick={() => {
              setDeleteError("");
              setDeleteTarget(c);
            }}
          >
            <DeleteOutlineRounded fontSize="small" />
          </IconButton>
        </Box>
      )}
    </Tile>
  );

  return (
    <>
      <DetailDrawer
        open={open}
        onClose={onClose}
        title="Manage Categories"
        subtitle="Default categories are shared and read-only. Your own categories can be edited or deleted."
        width={480}
        footer={
          <Btn fullWidth variant="contained" startIcon={<AddRounded />} onClick={() => openDialog(null)}>
            Add {type} category
          </Btn>
        }
      >
        <Box sx={{ display: "grid", gap: 2.5 }}>
          <ToggleButtonGroup exclusive fullWidth size="small" value={type} onChange={(_, v) => v && setType(v)}>
            <ToggleButton value="expense">Expense</ToggleButton>
            <ToggleButton value="income">Income</ToggleButton>
          </ToggleButtonGroup>

          {isError ? (
            <Alert
              severity="error"
              sx={{ borderRadius: "10px" }}
              action={<Btn size="small" color="inherit" onClick={() => refetch()}>Retry</Btn>}
            >
              Could not load categories.
            </Alert>
          ) : isPending ? (
            <Box sx={{ display: "grid", gap: 1 }}>
              {[0, 1, 2, 3].map((i) => <Skeleton key={i} variant="rounded" height={46} />)}
            </Box>
          ) : (
            <>
              <Box>
                <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1 }}>
                  Your categories · {custom.length}
                </Typography>
                {custom.length ? (
                  <Box sx={{ display: "grid", gap: 1 }}>{custom.map((c) => row(c, false))}</Box>
                ) : (
                  <Caption>You have no custom {type} categories yet.</Caption>
                )}
              </Box>
              <Box>
                <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1 }}>
                  Default categories · {defaults.length}
                </Typography>
                <Box sx={{ display: "grid", gap: 1 }}>{defaults.map((c) => row(c, true))}</Box>
              </Box>
            </>
          )}
        </Box>
      </DetailDrawer>

      <FormDialog
        open={Boolean(dialog)}
        onClose={() => setDialog(null)}
        title={editing ? `Edit "${editing.name}"` : `New ${type} category`}
        form={form}
        setForm={setFormValue}
        onSubmit={save}
        submitLabel={saving ? "Saving…" : editing ? "Save changes" : "Create category"}
        submitDisabled={saving}
        fields={[
          {
            key: "name",
            label: "Category name",
            placeholder: "e.g. Subscriptions",
            autoFocus: true,
            error: Boolean(nameError),
            helperText: nameError || " ",
          },
        ]}
      >
        <SwatchPicker value={form.color} onChange={(color) => setFormValue((f) => ({ ...f, color }))} />
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
          <TextField
            size="small"
            label="Hex (optional)"
            value={form.color}
            onChange={(e) => setFormValue((f) => ({ ...f, color: e.target.value.trim() }))}
            error={Boolean(colorError)}
            helperText={colorError || " "}
            sx={{ flex: 1 }}
          />
          <Tile row p={1} sx={{ mb: 2.75 }}>
            <Dot color={HEX.test(form.color) ? form.color : "transparent"} size={14} />
            <Typography variant="body2" fontWeight={600} noWrap sx={{ maxWidth: 130 }}>
              {form.name.trim() || "Preview"}
            </Typography>
          </Tile>
        </Box>
        {serverError.other && <Alert severity="error" sx={{ borderRadius: "10px" }}>{serverError.other}</Alert>}
      </FormDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        title="Delete category"
        description={
          deleteTarget
            ? `Delete "${deleteTarget.name}"? Transactions that use it will show as Uncategorized.`
            : ""
        }
        confirmLabel={deleteCategory.isPending ? "Deleting…" : "Delete"}
        confirmColor="error"
        confirmDisabled={deleteCategory.isPending}
      >
        {deleteError && <Alert severity="error" sx={{ borderRadius: "10px" }}>{deleteError}</Alert>}
      </ConfirmDialog>
    </>
  );
}

/* ───────── View ───────── */

export function ExpenseAnalyticsView() {
  const chart = useChartStyle();
  const { palette } = chart;
  const thisMonth = currentMonthKey(); // Asia/Dhaka
  const [month, setMonth] = useState(thisMonth);
  const [manageOpen, setManageOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState({ by: "amount", order: "desc" });
  const [notify, feedback] = useFeedback();

  const { data, isPending, isError, error, refetch, isFetching, isPlaceholderData } =
    useExpenseAnalytics(month);

  // Two categories can share a name (e.g. a default and a custom "Food"),
  // so rows are keyed by category id, not by name.
  const rows = useMemo(
    () => (data?.categories || []).map((r) => ({ ...r, rowId: r.categoryId ?? "uncategorized" })),
    [data],
  );
  const trend = data?.monthlyTrend || [];
  const spentRows = rows.filter((r) => r.amount > 0);
  const top = spentRows[0];
  const txnCount = spentRows.reduce((s, r) => s + r.count, 0);
  const { daysInMonth, daysLeft, phase } = monthDays(month);
  const daysElapsed = phase === "current" ? daysInMonth - daysLeft + 1 : daysInMonth;
  const noSpending = data && data.totalSpent === 0;

  const tableRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q ? rows.filter((r) => r.name.toLowerCase().includes(q)) : rows;
    const dir = sort.order === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const x = a[sort.by];
      const y = b[sort.by];
      return (typeof x === "string" ? x.localeCompare(y) : x - y) * dir;
    });
  }, [rows, query, sort]);

  const onSort = (by) =>
    setSort((s) => ({ by, order: s.by === by && s.order === "desc" ? "asc" : "desc" }));

  const columns = [
    {
      label: "Category",
      sortKey: "name",
      render: (r) => (
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <Dot color={r.color} />
          <Typography variant="body2" fontWeight={600}>{r.name}</Typography>
        </Box>
      ),
    },
    {
      label: "This month",
      sortKey: "amount",
      align: "right",
      render: (r) => <Typography variant="body2" fontWeight={700} sx={num}>{formatTaka(r.amount)}</Typography>,
    },
    {
      label: "Last month",
      sortKey: "previousAmount",
      align: "right",
      render: (r) => <Typography variant="body2" color="text.secondary" sx={num}>{formatTaka(r.previousAmount)}</Typography>,
    },
    { label: "Change", sortKey: "momChangePct", align: "right", render: (r) => <ChangeChip pct={r.momChangePct} /> },
    {
      label: "Share",
      sortKey: "sharePct",
      sx: { minWidth: 150 },
      render: (r) => (
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <Meter value={r.sharePct} height={6} sx={{ flex: 1 }} />
          <Typography variant="caption" fontWeight={600} sx={{ ...num, minWidth: 34, textAlign: "right" }}>
            {r.sharePct}%
          </Typography>
        </Box>
      ),
    },
    { label: "Txns", sortKey: "count", align: "right", render: (r) => <Typography variant="body2" sx={num}>{r.count}</Typography> },
  ];

  return (
    <Stagger sx={{ display: "grid", gap: 3 }}>
      {/* Header */}
      <Box
        component={motion.div}
        variants={fadeUp}
        sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 2 }}
      >
        <Box>
          <Typography variant="h4">Spending Analysis</Typography>
          <Typography color="text.secondary" sx={{ mt: 0.4, fontSize: 14.5 }}>
            Where your money went in {monthLabel(month)}, by category
            {isFetching && !isPending ? " · updating…" : ""}
          </Typography>
        </Box>
        <Box sx={{ display: "flex", gap: 1.5, alignItems: "center", flexWrap: "wrap" }}>
          <MonthPicker value={month} onChange={setMonth} max={thisMonth} />
          <Btn variant="outlined" startIcon={<CategoryRounded />} onClick={() => setManageOpen(true)}>
            Manage Categories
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
          {apiErrorMessage(error, "Could not load spending analysis.")}
        </Alert>
      )}

      {/* KPIs */}
      <Grid container spacing={2.5} sx={{ opacity: isPlaceholderData ? 0.6 : 1, transition: "opacity 0.2s" }}>
        {isPending || (!data && !isError) ? (
          [0, 1, 2, 3].map((i) => (
            <Grid key={i} size={{ xs: 12, sm: 6, lg: 3 }}><KpiSkeleton /></Grid>
          ))
        ) : data ? (
          <>
            <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
              <StatCard
                label="Total Spent"
                value={data.totalSpent}
                format={formatTaka}
                note={`${spentRows.length} ${spentRows.length === 1 ? "category" : "categories"} · ${txnCount} ${txnCount === 1 ? "transaction" : "transactions"}`}
                icon={<InsightsRounded fontSize="small" />}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
              <StatCard
                label={`vs ${monthLabel(data.previousMonth)}`}
                value={data.momDelta}
                format={formatSigned}
                note={`${data.momDeltaPct > 0 ? "+" : ""}${data.momDeltaPct}% · last month ${formatTaka(data.previousTotalSpent)}`}
                tone={data.momDelta > 0 ? "error" : "success"}
                icon={data.momDelta > 0 ? <TrendingUpRounded fontSize="small" /> : <TrendingDownRounded fontSize="small" />}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
              <StatCard
                label="Top Category"
                value={top?.amount || 0}
                format={formatTaka}
                note={top ? `${top.name} · ${top.sharePct}% of spending` : "No spending yet"}
                tone="secondary"
                icon={<CategoryRounded fontSize="small" />}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
              <StatCard
                label="Average per Day"
                value={daysElapsed ? data.totalSpent / daysElapsed : 0}
                format={formatTaka}
                note={phase === "current" ? `Over ${daysElapsed} days so far` : `Across ${daysInMonth} days`}
                tone="info"
                icon={<CalendarMonthRounded fontSize="small" />}
              />
            </Grid>
          </>
        ) : null}
      </Grid>

      {/* Charts */}
      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, lg: 6 }}>
          <Panel title="Category Breakdown" subtitle={`Share of ${monthLabel(month)} spending`} sx={{ height: "100%" }}>
            {isPending ? (
              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2, alignItems: "center" }}>
                <Skeleton variant="circular" width={200} height={200} sx={{ mx: "auto" }} />
                <Box sx={{ display: "grid", gap: 1 }}>{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} height={26} />)}</Box>
              </Box>
            ) : noSpending ? (
              <EmptyState
                title={`No posted expenses in ${monthLabel(month)}`}
                description="Record an expense or pick another month to see the breakdown."
              />
            ) : (
              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "minmax(0, 1fr) minmax(0, 1fr)" }, gap: 2, alignItems: "center" }}>
                <Box sx={{ position: "relative", height: 230 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={spentRows}
                        dataKey="amount"
                        nameKey="name"
                        innerRadius="64%"
                        outerRadius="92%"
                        paddingAngle={spentRows.length > 1 ? 2 : 0}
                        stroke={palette.background.paper}
                        strokeWidth={spentRows.length > 1 ? 2 : 0}
                      >
                        {spentRows.map((r) => <Cell key={r.rowId} fill={r.color} />)}
                      </Pie>
                      <Tooltip
                        {...chart.tooltip}
                        formatter={(v, name, item) => [`${formatTaka(v)} · ${item?.payload?.sharePct}%`, name]}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  {/* Center total */}
                  <Box sx={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", pointerEvents: "none" }}>
                    <Box sx={{ textAlign: "center" }}>
                      <Caption block>Total</Caption>
                      <Typography variant="h6" fontWeight={700} sx={{ ...num, letterSpacing: "-0.02em" }}>
                        {formatTaka(data.totalSpent)}
                      </Typography>
                    </Box>
                  </Box>
                </Box>
                {/* Legend */}
                <Box sx={{ display: "grid", gap: 0.75, maxHeight: 230, overflowY: "auto", pr: 0.5 }}>
                  {spentRows.map((r) => (
                    <Box key={r.rowId} sx={{ display: "grid", gridTemplateColumns: "auto 1fr auto", alignItems: "center", gap: 1, py: 0.5, borderBottom: 1, borderColor: lineColor }}>
                      <Dot color={r.color} />
                      <Typography variant="body2" fontWeight={600} noWrap>{r.name}</Typography>
                      <Box sx={{ textAlign: "right" }}>
                        <Typography variant="body2" fontWeight={700} sx={num}>{formatTaka(r.amount)}</Typography>
                        <Caption sx={num}>{r.sharePct}%</Caption>
                      </Box>
                    </Box>
                  ))}
                </Box>
              </Box>
            )}
          </Panel>
        </Grid>

        <Grid size={{ xs: 12, lg: 6 }}>
          <Panel title="6-Month Spending Trend" subtitle="Click a bar to open that month" sx={{ height: "100%" }}>
            {isPending ? (
              <Skeleton variant="rounded" height={240} />
            ) : (
              <Box sx={{ height: 240 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={trend} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
                    <CartesianGrid {...chart.grid} />
                    <XAxis dataKey="label" {...chart.axis} />
                    <YAxis tickFormatter={compactTaka} width={56} {...chart.axis} />
                    <Tooltip
                      {...chart.tooltip}
                      formatter={(v) => [formatTaka(v), "Spent"]}
                      labelFormatter={(_, payload) => monthLabel(payload?.[0]?.payload?.month)}
                    />
                    <Bar
                      dataKey="totalSpent"
                      name="Spent"
                      radius={[8, 8, 0, 0]}
                      cursor="pointer"
                      onClick={(entry) => entry?.month && setMonth(entry.month)}
                    >
                      {trend.map((t) => (
                        <Cell
                          key={t.month}
                          fill={t.month === month ? palette.primary.main : alpha(palette.secondary.main, 0.75)}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </Box>
            )}
          </Panel>
        </Grid>
      </Grid>

      {/* Comparison table */}
      <Panel
        title="Category Comparison"
        subtitle={`${monthLabel(month)} vs ${monthLabel(data?.previousMonth || month)}`}
        action={<SearchField value={query} onChange={setQuery} placeholder="Search categories…" />}
      >
        {isPending ? (
          <Box sx={{ display: "grid", gap: 1 }}>{[0, 1, 2, 3].map((i) => <Skeleton key={i} height={36} />)}</Box>
        ) : rows.length === 0 ? (
          <EmptyState
            title="Nothing to compare yet"
            description={`No expenses were posted in ${monthLabel(month)} or the month before.`}
          />
        ) : tableRows.length === 0 ? (
          <EmptyState title="No matching categories" description="Try a different search." />
        ) : (
          <DataTable columns={columns} rows={tableRows} rowKey="rowId" sort={sort} onSort={onSort} minWidth={760} />
        )}
      </Panel>

      <CategoryManager open={manageOpen} onClose={() => setManageOpen(false)} notify={notify} />
      {feedback}
    </Stagger>
  );
}
