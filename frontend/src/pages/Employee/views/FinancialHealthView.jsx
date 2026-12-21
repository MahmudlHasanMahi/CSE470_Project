import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Collapse,
  LinearProgress,
  TextField,
  Typography,
} from "@mui/material";
import AccountBalanceWalletRounded from "@mui/icons-material/AccountBalanceWalletRounded";
import TrendingUpRounded from "@mui/icons-material/TrendingUpRounded";
import TrendingDownRounded from "@mui/icons-material/TrendingDownRounded";
import SavingsRounded from "@mui/icons-material/SavingsRounded";
import ScienceRounded from "@mui/icons-material/ScienceRounded";
import InfoOutlined from "@mui/icons-material/InfoOutlined";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Stagger } from "../motion.jsx";
import { Btn, Caption, EmptyState, Meter, Panel, StatCard } from "../components/SharedUI.jsx";
import {
  useFinancialDashboard,
  useScoreHistory,
} from "../../../api/financial-health.api.js";
import { useExpenseAnalytics } from "../../../api/transaction.api.js";
import {
  apiErrorMessage,
  currentMonthKey,
  formatPercent,
  formatPoints,
  formatTaka,
  monthLabel,
} from "../../../utils/money.js";

const CHART_COLORS = ["#7743DB", "#C3ACD0", "#2B2140", "#E0A458", "#4FA095", "#D96C75", "#8D7AA8"];
const SEVERITY = { positive: "success", warning: "warning", error: "error", info: "info" };
const SHOW_LOANS_BUTTON = true;
const grid = (min) => ({
  display: "grid",
  gridTemplateColumns: `repeat(auto-fit, minmax(${min}px, 1fr))`,
  gap: 2,
});

const moneyTick = (v) => (Math.abs(v) >= 1000 ? `${Math.round(v / 1000)}k` : v);
const UNCATEGORIZED_KEY = "uncategorized";
const UNCATEGORIZED_COLOR = "#9e9e9e";

const summarizeCategories = (categories) => {
  const expenses = categories.filter((category) => category.amount > 0);
  const totalExpenses = expenses.reduce((sum, category) => sum + category.amount, 0);
  const named = expenses
    .filter((category) => category.key !== UNCATEGORIZED_KEY)
    .sort((a, b) => b.amount - a.amount);
  const top = named.slice(0, 5);
  const remainder = named.slice(5);
  const uncategorized = expenses.find(
    (category) => category.key === UNCATEGORIZED_KEY,
  );
  const otherAmount = remainder.reduce(
    (sum, category) => sum + category.amount,
    0,
  );
  const otherPrevious = remainder.reduce(
    (sum, category) => sum + category.previousAmount,
    0,
  );
  const otherChange = otherAmount - otherPrevious;

  return [
    ...top,
    ...(otherAmount > 0
      ? [
          {
            key: "__other",
            categoryId: null,
            name: "Other",
            color: null,
            amount: otherAmount,
            previousAmount: otherPrevious,
            change: otherChange,
            changePercent:
              otherPrevious > 0 ? (otherChange / otherPrevious) * 100 : null,
            shareOfExpenses:
              totalExpenses > 0 ? (otherAmount / totalExpenses) * 100 : 0,
          },
        ]
      : []),
    ...(uncategorized
      ? [{ ...uncategorized, color: UNCATEGORIZED_COLOR }]
      : []),
  ];
};

export default function FinancialHealthView() {
  const navigate = useNavigate();
  const [month, setMonth] = useState(null); // null = current month
  const [showNotes, setShowNotes] = useState(false);
  const { data, isLoading, error, refetch, isFetching } = useFinancialDashboard(month);
  const scoreHistoryQuery = useScoreHistory(6);
  const expenseAnalyticsQuery = useExpenseAnalytics(month);

  if (isLoading) {
    return (
      <Box sx={{ py: 10, display: "grid", placeItems: "center" }}>
        <CircularProgress />
      </Box>
    );
  }
  if (error) {
    return (
      <Alert
        severity="error"
        action={<Button onClick={() => refetch()}>Retry</Button>}
        sx={{ borderRadius: "12px" }}
      >
        {apiErrorMessage(error, "Could not load your financial health dashboard.")}
      </Alert>
    );
  }

  const { summary, comparison, history, projection, wallets } = data;
  const personal = wallets.personal;
  const spendingCategories = (expenseAnalyticsQuery.data?.categories || []).map(
    (category) => ({
      key: category.categoryId || UNCATEGORIZED_KEY,
      categoryId: category.categoryId,
      name: category.name,
      color: category.color,
      amount: category.amount,
      previousAmount: category.previousAmount,
      change: category.amount - category.previousAmount,
      changePercent: category.momChangePct,
      shareOfExpenses: category.sharePct,
    }),
  );
  const categorySummary = summarizeCategories(spendingCategories);
  const hasExpenses = categorySummary.length > 0;
  const isCategoryLoading =
    expenseAnalyticsQuery.isPending || expenseAnalyticsQuery.isPlaceholderData;
  const spendingTotal = expenseAnalyticsQuery.data?.totalSpent || 0;
  const uncategorizedAmount =
    spendingCategories.find((category) => category.key === UNCATEGORIZED_KEY)
      ?.amount || 0;
  const showUncategorizedInsight =
    !isCategoryLoading &&
    !expenseAnalyticsQuery.error &&
    spendingTotal > 0 &&
    uncategorizedAmount * 100 > spendingTotal * 20;
  const financialInsights = data.insights
    .filter((insight) => insight.id !== "uncategorized")
    .concat(
      showUncategorizedInsight
        ? [
            {
              id: "uncategorized",
              severity: "info",
              message:
                "More than 20% of your expenses are Uncategorized; adding categories will make your spending insights clearer.",
              flag: false,
            },
          ]
        : [],
    );
  const health = data.health;
  const healthScore =
    health?.score !== null &&
    health?.score !== undefined &&
    Number.isFinite(Number(health.score))
    ? Math.max(0, Math.min(100, Number(health.score)))
    : null;
  const previousScore =
    health?.previousScore !== null && Number.isFinite(Number(health?.previousScore))
      ? Number(health.previousScore)
      : null;
  const scoreChange =
    healthScore !== null && previousScore !== null
      ? healthScore - previousScore
      : null;
  const healthComponents = Array.isArray(health?.components) ? health.components : [];
  const debt = data.debt || {};
  const debtBalance = Number(debt.totalRemainingWithInterest) || 0;
  const activeDebtCount = Number(debt.activeCount) || 0;
  const overdueCount = Number(debt.overdueCount) || 0;
  const overdueAmount = Number(debt.overdueAmount) || 0;

  const monthlyData = data.trends.monthly.map((m) => ({
    label: monthLabel(m.month, true),
    Income: m.income,
    Expenses: m.expense,
    "Savings rate": m.savingsRate,
  }));
  const trendRows = data.trends.categoryTrend.rows.map((r) => ({
    ...r,
    label: monthLabel(r.month, true),
  }));
  const categoryPieData = categorySummary.map((category) => ({
    name: category.name,
    value: category.amount,
    color: category.color,
  }));

  const changeText = (n) =>
    n === null ? "—" : `${n > 0 ? "+" : ""}${n.toFixed(1)}%`;
  const comparedTo =
    comparison.basis === "same_period"
      ? `Same days of ${monthLabel(comparison.previousMonth)}`
      : `vs ${monthLabel(comparison.previousMonth)}`;

  return (
    <Stagger>
      {/* Header: month picker + links to the related features */}
      <Box
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 2,
          mb: 3,
        }}
      >
        <Box>
          <Typography variant="h5">Financial Health</Typography>
          <Caption block>
            Personal-wallet activity and manual income/expense entries
            {isFetching && " · refreshing…"}
          </Caption>
        </Box>
        <Box sx={{ display: "flex", gap: 1.5, flexWrap: "wrap", alignItems: "center" }}>
          <TextField
            type="month"
            size="small"
            label="Month"
            value={month ?? data.month}
            onChange={(e) => setMonth(e.target.value || null)}
            slotProps={{
              htmlInput: { max: currentMonthKey() },
              inputLabel: { shrink: true },
            }}
          />
          <Btn
            variant="outlined"
            startIcon={<ScienceRounded />}
            onClick={() => navigate("/employee/financial-scenarios")}
          >
            What-if simulator
          </Btn>
        </Box>
      </Box>

      {!personal && (
        <Alert severity="info" sx={{ mb: 3, borderRadius: "12px" }}>
          No personal wallet was found. Eligible manual cash income and expenses
          are still included below.
        </Alert>
      )}

      <Box sx={{ display: "grid", gap: 3 }}>
          {/* Summary cards */}
          <Box sx={grid(220)}>
            {personal && (
              <StatCard
                label="Personal wallet balance"
                value={personal.balance}
                format={formatTaka}
                icon={<AccountBalanceWalletRounded fontSize="small" />}
                note={`${personal.name} · current balance, not savings`}
              />
            )}
            <StatCard
              label="Income"
              value={summary.income}
              format={formatTaka}
              tone="success"
              icon={<TrendingUpRounded fontSize="small" />}
              note={
                summary.income === 0
                  ? "No income recorded"
                  : Object.entries(summary.incomeBySource)
                      .map(([k, v]) => `${k.replace("_", " ")}: ${formatTaka(v)}`)
                      .join(" · ")
              }
            />
            <StatCard
              label="Expenses"
              value={summary.expenses}
              format={formatTaka}
              tone="error"
              icon={<TrendingDownRounded fontSize="small" />}
              note={`${summary.transactionCount} completed transactions`}
            />
            <StatCard
              label="Remaining after expenses"
              value={summary.remaining}
              format={formatTaka}
              tone={summary.remaining < 0 ? "error" : "primary"}
              icon={<AccountBalanceWalletRounded fontSize="small" />}
              note="Income minus expenses this month"
            />
            <StatCard
              label="Monthly savings"
              value={summary.savings}
              format={formatTaka}
              tone="success"
              icon={<SavingsRounded fontSize="small" />}
              note={
                summary.deficit > 0
                  ? `Overspent by ${formatTaka(summary.deficit)}`
                  : "Money kept from this month's income"
              }
            />
            <StatCard
              label="Savings rate"
              value={summary.savingsRate ?? 0}
              format={() => formatPercent(summary.savingsRate, 0)}
              tone={summary.savingsRate !== null && summary.savingsRate < 0 ? "error" : "success"}
              icon={<SavingsRounded fontSize="small" />}
              note={
                comparison.savingsRateChange !== null
                  ? `${formatPoints(comparison.savingsRateChange)} vs ${monthLabel(comparison.previousMonth, true)}`
                  : summary.savingsRate === null
                    ? "Needs income to calculate"
                    : "No earlier month to compare"
              }
            />
            <StatCard
              label="Expenses vs last month"
              value={comparison.expenseChangePercent ?? 0}
              format={() => changeText(comparison.expenseChangePercent)}
              tone={
                comparison.expenseChangePercent > 0
                  ? "warning"
                  : comparison.expenseChangePercent < 0
                    ? "success"
                    : "primary"
              }
              icon={<TrendingUpRounded fontSize="small" />}
              note={
                comparison.expenseChangePercent === null
                  ? "No earlier spending to compare"
                  : `${comparedTo}: ${formatTaka(comparison.previousExpenses)}`
              }
            />
            <StatCard
              label="Average monthly expenses"
              value={history.averageMonthlyExpenses ?? 0}
              format={() =>
                history.averageMonthlyExpenses === null
                  ? "—"
                  : formatTaka(history.averageMonthlyExpenses)
              }
              icon={<TrendingDownRounded fontSize="small" />}
              note={
                history.hasEnoughHistory
                  ? `Baseline from ${history.monthsConsidered} earlier month${history.monthsConsidered > 1 ? "s" : ""}`
                  : "Not enough history yet"
              }
            />
          </Box>

          <Panel
            title="Financial health score"
            subtitle="Your score is based on this month's financial activity"
          >
            {!health || healthScore === null ? (
              <EmptyState
                title="Health score unavailable"
                description="There isn't enough information to calculate a score yet."
              />
            ) : (
              <Box
                sx={{
                  display: "grid",
                  gridTemplateColumns: {
                    xs: "1fr",
                    md: "minmax(170px, 0.7fr) 2fr",
                  },
                  gap: 3,
                  alignItems: "center",
                }}
              >
                <Box sx={{ display: "grid", justifyItems: "center", gap: 1 }}>
                  <Box sx={{ position: "relative", display: "inline-flex" }}>
                    <CircularProgress
                      variant="determinate"
                      value={100}
                      size={142}
                      thickness={4}
                      sx={{ color: "action.hover" }}
                      aria-hidden="true"
                    />
                    <CircularProgress
                      variant="determinate"
                      value={healthScore}
                      size={142}
                      thickness={4}
                      color={
                        healthScore >= 80
                          ? "success"
                          : healthScore >= 60
                            ? "primary"
                            : healthScore >= 40
                              ? "warning"
                              : "error"
                      }
                      sx={{ position: "absolute", left: 0 }}
                      aria-label={`Health score ${healthScore} out of 100`}
                    />
                    <Box
                      sx={{
                        position: "absolute",
                        inset: 0,
                        display: "grid",
                        placeContent: "center",
                        textAlign: "center",
                      }}
                    >
                      <Typography variant="h4" fontWeight={700}>{healthScore}</Typography>
                      <Caption>out of 100</Caption>
                    </Box>
                  </Box>
                  <Chip
                    size="small"
                    color={
                      healthScore >= 80
                        ? "success"
                        : healthScore >= 60
                          ? "primary"
                          : healthScore >= 40
                            ? "warning"
                            : "error"
                    }
                    label={health.rating || "Needs attention"}
                  />
                  <Caption>
                    {scoreChange === null
                      ? "No previous month score"
                      : `${scoreChange > 0 ? "+" : ""}${scoreChange} points vs last month`}
                  </Caption>
                </Box>

                <Box sx={{ display: "grid", gap: 2 }}>
                  {healthComponents.length === 0 ? (
                    <Caption>No score components are available yet.</Caption>
                  ) : (
                    healthComponents.map((component) => {
                      const max = Number(component.max);
                      const points = Number(component.points);
                      const validValues =
                        Number.isFinite(max) &&
                        max > 0 &&
                        Number.isFinite(points);
                      const progress = validValues
                        ? Math.max(0, Math.min(100, (points / max) * 100))
                        : 0;
                      return (
                        <Box
                          key={component.key}
                          sx={{ opacity: component.skipped ? 0.58 : 1 }}
                        >
                          <Box
                            sx={{
                              display: "flex",
                              justifyContent: "space-between",
                              gap: 1,
                              mb: 0.5,
                            }}
                          >
                            <Typography variant="body2" fontWeight={600}>
                              {component.label}
                            </Typography>
                            {component.skipped ? (
                              <Typography
                                variant="caption"
                                color="text.secondary"
                              >
                                Not enough data
                              </Typography>
                            ) : (
                              <Typography
                                variant="caption"
                                color="text.secondary"
                              >
                                {validValues ? `${points} / ${max} points` : "—"}
                              </Typography>
                            )}
                          </Box>
                          {component.skipped && (
                            <Caption block sx={{ mb: 0.5 }}>
                              {component.reason ||
                                "This part cannot be calculated yet."}
                            </Caption>
                          )}
                          <LinearProgress
                            variant="determinate"
                            value={component.skipped ? 0 : progress}
                            sx={{
                              height: 8,
                              borderRadius: 4,
                              ...(component.skipped && {
                                bgcolor: "action.disabledBackground",
                                "& .MuiLinearProgress-bar": {
                                  bgcolor: "text.disabled",
                                },
                              }),
                            }}
                          />
                        </Box>
                      );
                    })
                  )}
                  <Caption>Skipped parts are left out and the score is rescaled.</Caption>
                </Box>
              </Box>
            )}
          </Panel>

          <Panel
            title="Debt overview"
            subtitle="Outstanding balances and overdue installments"
            action={
              SHOW_LOANS_BUTTON ? (
                <Btn
                  variant="outlined"
                  onClick={() => navigate("/employee/loans")}
                >
                  View loans
                </Btn>
              ) : null
            }
          >
            <Box sx={grid(160)}>
              <Box>
                <Caption block>Total debt left to repay</Caption>
                <Typography variant="h6" fontWeight={700}>{formatTaka(debtBalance)}</Typography>
                <Caption>Including interest</Caption>
              </Box>
              <Box>
                <Caption block>Active debts</Caption>
                <Typography variant="h6" fontWeight={700}>{activeDebtCount}</Typography>
              </Box>
              <Box>
                <Caption block>Overdue installments</Caption>
                <Typography variant="h6" fontWeight={700} color={overdueCount > 0 ? "error.main" : "text.primary"}>
                  {overdueCount}
                </Typography>
                <Typography variant="body2" color={overdueAmount > 0 ? "error.main" : "text.secondary"}>
                  {formatTaka(overdueAmount)}
                </Typography>
              </Box>
            </Box>
            {activeDebtCount === 0 && overdueCount === 0 && (
              <Caption block sx={{ mt: 2 }}>No active debt or overdue installments are recorded.</Caption>
            )}
          </Panel>

          {/* Projection (only the in-progress month has one) + insights */}
          <Box sx={{ ...grid(360), alignItems: "start" }}>
            {projection && (
              <Panel
                title="Expected by month end"
                subtitle={`Day ${projection.dayOfMonth} of ${projection.daysInMonth}`}
                action={
                  <Chip
                    size="small"
                    color="warning"
                    variant="outlined"
                    label={`Estimate · ${projection.confidence} confidence`}
                  />
                }
              >
                <Meter
                  value={projection.expenses > 0 ? (summary.expenses / projection.expenses) * 100 : 0}
                  left={<Caption>Spent so far (actual) {formatTaka(summary.expenses)}</Caption>}
                  right={<Caption>Projected {formatTaka(projection.expenses)}</Caption>}
                />
                <Box sx={{ ...grid(130), mt: 2.5 }}>
                  <Box>
                    <Caption block>Projected expenses</Caption>
                    <Typography fontWeight={700}>{formatTaka(projection.expenses)}</Typography>
                  </Box>
                  <Box>
                    <Caption block>
                      {projection.incomeIsEstimated ? "Expected income (usual)" : "Income"}
                    </Caption>
                    <Typography fontWeight={700}>{formatTaka(projection.income)}</Typography>
                  </Box>
                  <Box>
                    <Caption block>Projected savings</Caption>
                    <Typography
                      fontWeight={700}
                      color={projection.savings < 0 ? "error.main" : "text.primary"}
                    >
                      {formatTaka(projection.savings)} ({formatPercent(projection.savingsRate)})
                    </Typography>
                  </Box>
                </Box>
                <Caption block sx={{ mt: 2 }}>
                  {projection.method === "blended"
                    ? "Built from your spending so far plus your usual daily spending."
                    : projection.method === "run_rate"
                      ? "Built only from your pace so far, because there is no earlier history."
                      : "The month is complete, so this is the actual total."}
                </Caption>
              </Panel>
            )}

            <Panel title="Financial feedback" subtitle="Generated from your actual records">
              {financialInsights.length === 0 ? (
                <Caption>No feedback yet for this month.</Caption>
              ) : (
                <Box sx={{ display: "grid", gap: 1 }}>
                  {financialInsights.map((i) => (
                    <Alert
                      key={i.id}
                      severity={SEVERITY[i.severity] || "info"}
                      variant="outlined"
                      sx={{ borderRadius: "10px" }}
                    >
                      <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
                        {i.message}
                        {i.flag && <Chip size="small" color="warning" variant="outlined" label="Attention" />}
                      </Box>
                    </Alert>
                  ))}
                </Box>
              )}
            </Panel>
          </Box>

          {/* Category breakdown */}
          <Box sx={{ ...grid(360), alignItems: "start" }}>
            <Panel
              title="Where your money went"
              subtitle={`${monthLabel(data.month)} · Posted expenses by category`}
            >
              {isCategoryLoading ? (
                <Caption>Loading category spending…</Caption>
              ) : expenseAnalyticsQuery.error ? (
                <Alert
                  severity="error"
                  action={<Button onClick={() => expenseAnalyticsQuery.refetch()}>Retry</Button>}
                  sx={{ borderRadius: "12px" }}
                >
                  {apiErrorMessage(
                    expenseAnalyticsQuery.error,
                    "Could not load spending categories.",
                  )}
                </Alert>
              ) : !hasExpenses ? (
                <EmptyState
                  title="No expenses this month"
                  description="Wallet payments and manual cash expenses will appear here."
                />
              ) : (
                <ResponsiveContainer width="100%" height={260}>
                  <PieChart>
                    <Pie data={categoryPieData} dataKey="value" nameKey="name" innerRadius={60} outerRadius={100} paddingAngle={2}>
                      {categoryPieData.map((category, i) => (
                        <Cell
                          key={category.name}
                          fill={category.color || CHART_COLORS[i % CHART_COLORS.length]}
                        />
                      ))}
                    </Pie>
                    <ChartTooltip formatter={(v) => formatTaka(v)} />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </Panel>

            <Panel title="Category summary" subtitle="Share of expenses and change vs the comparison period">
              {isCategoryLoading ? (
                <Caption>Loading category spending…</Caption>
              ) : expenseAnalyticsQuery.error ? (
                <Alert
                  severity="error"
                  action={<Button onClick={() => expenseAnalyticsQuery.refetch()}>Retry</Button>}
                  sx={{ borderRadius: "12px" }}
                >
                  {apiErrorMessage(
                    expenseAnalyticsQuery.error,
                    "Could not load spending categories.",
                  )}
                </Alert>
              ) : !hasExpenses ? (
                <Caption>Nothing to show yet.</Caption>
              ) : (
                <Box sx={{ display: "grid", gap: 1.75 }}>
                  {categorySummary
                    .map((c) => (
                      <Meter
                        key={c.key}
                        value={c.shareOfExpenses}
                        left={
                          <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
                            <Box
                              aria-hidden="true"
                              sx={{
                                width: 9,
                                height: 9,
                                borderRadius: "50%",
                                bgcolor: c.color || CHART_COLORS[0],
                                flexShrink: 0,
                              }}
                            />
                            <Typography variant="body2" fontWeight={600}>{c.name}</Typography>
                          </Box>
                        }
                        right={
                          <Caption>
                            {formatTaka(c.amount)} · {formatPercent(c.shareOfExpenses)}
                            {c.changePercent !== null && ` · ${changeText(c.changePercent)}`}
                          </Caption>
                        }
                      />
                    ))}
                </Box>
              )}
              <Btn
                size="small"
                variant="text"
                onClick={() => navigate("/employee/analytics")}
              >
                View detailed Spending Analysis →
              </Btn>
            </Panel>
          </Box>
          <Caption block>
            Debt payments and outgoing settlements are included in total expenses; the category breakdown matches Spending Analysis.
          </Caption>

          {/* Historical charts */}
          <Box sx={{ ...grid(360), alignItems: "start" }}>
            <Panel title="Income vs expenses" subtitle="Last 7 months">
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={monthlyData}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" />
                  <YAxis tickFormatter={moneyTick} />
                  <ChartTooltip formatter={(v) => formatTaka(v)} />
                  <Legend />
                  <Bar dataKey="Income" fill="#4FA095" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Expenses" fill="#7743DB" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </Panel>

            <Panel title="Savings rate trend" subtitle="Gaps mean no income was recorded that month">
              <ResponsiveContainer width="100%" height={260}>
                <LineChart data={monthlyData}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" />
                  <YAxis tickFormatter={(v) => `${v}%`} />
                  <ChartTooltip formatter={(v) => formatPercent(v, 1)} />
                  <Line type="monotone" dataKey="Savings rate" stroke="#7743DB" strokeWidth={2.5} dot />
                </LineChart>
              </ResponsiveContainer>
            </Panel>

            <Panel title="Category spending trend" subtitle="Top categories by month">
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={trendRows}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" />
                  <YAxis tickFormatter={moneyTick} />
                  <ChartTooltip formatter={(v) => formatTaka(v)} />
                  <Legend />
                  {data.trends.categoryTrend.categories.map((c, i) => (
                    <Bar
                      key={c.key}
                      dataKey={c.key}
                      name={c.name}
                      stackId="spend"
                      fill={c.color || CHART_COLORS[i % CHART_COLORS.length]}
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </Panel>

            <Panel title="Health score trend" subtitle="Score history · last 6 months">
              {scoreHistoryQuery.isLoading ? (
                <Box sx={{ py: 4, display: "grid", placeItems: "center" }}>
                  <CircularProgress size={28} />
                </Box>
              ) : scoreHistoryQuery.error ? (
                <Alert
                  severity="error"
                  action={<Button onClick={() => scoreHistoryQuery.refetch()}>Retry</Button>}
                  sx={{ borderRadius: "10px" }}
                >
                  {apiErrorMessage(scoreHistoryQuery.error, "Could not load score history.")}
                </Alert>
              ) : !Array.isArray(scoreHistoryQuery.data) || scoreHistoryQuery.data.length === 0 ? (
                <EmptyState
                  title="No score history yet"
                  description="Your monthly scores will appear here as dashboard snapshots are saved."
                />
              ) : (
                <ResponsiveContainer width="100%" height={260}>
                  <LineChart data={scoreHistoryQuery.data.map((entry) => ({
                    ...entry,
                    label: monthLabel(entry.month, true),
                    score: entry.score !== null && entry.score !== undefined && Number.isFinite(Number(entry.score))
                      ? Number(entry.score)
                      : null,
                  }))}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="label" />
                    <YAxis domain={[0, 100]} />
                    <ChartTooltip formatter={(value) => [Number.isFinite(Number(value)) ? `${value}/100` : "—", "Score"]} />
                    <Line type="monotone" dataKey="score" stroke="#7743DB" strokeWidth={2.5} dot connectNulls={false} />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </Panel>
          </Box>

          {/* Organisation wallets: shown for reference, never part of personal figures */}
          {wallets.departmental.length > 0 && (
            <Panel
              title="Department & shared wallets"
              subtitle="Balances are shown separately; transfers into your personal wallet count as salary income."
            >
              <Box sx={grid(240)}>
                {wallets.departmental.map((w) => (
                  <Box key={w.id} sx={{ p: 2, borderRadius: "10px", bgcolor: "background.default", border: 1, borderColor: "divider" }}>
                    <Typography variant="body2" fontWeight={600}>{w.name}</Typography>
                    <Typography variant="h6">{formatTaka(w.balance)}</Typography>
                    <Chip size="small" label={w.isDepartment ? "Department" : w.type} />
                  </Box>
                ))}
              </Box>
            </Panel>
          )}

          {/* How it is calculated */}
          <Box>
            <Button size="small" startIcon={<InfoOutlined />} onClick={() => setShowNotes((s) => !s)}>
              How these numbers are calculated
            </Button>
            <Collapse in={showNotes}>
              <Box component="ul" sx={{ color: "text.secondary", typography: "caption", mt: 1 }}>
                {data.dataNotes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </Box>
            </Collapse>
          </Box>
        </Box>

    </Stagger>
  );
}
