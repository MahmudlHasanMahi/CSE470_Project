import { useState } from "react";
import {
  Alert,
  Box,
  Button,
  Skeleton,
  Tab,
  Tabs,
  Typography,
} from "@mui/material";
import { motion } from "framer-motion";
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
import AccountBalanceWalletRounded from "@mui/icons-material/AccountBalanceWalletRounded";
import TrendingUpRounded from "@mui/icons-material/TrendingUpRounded";
import PieChartRounded from "@mui/icons-material/PieChartRounded";
import SavingsRounded from "@mui/icons-material/SavingsRounded";
import WarningAmberRounded from "@mui/icons-material/WarningAmberRounded";
import HourglassTopRounded from "@mui/icons-material/HourglassTopRounded";
import InsightsRounded from "@mui/icons-material/InsightsRounded";
import AutorenewRounded from "@mui/icons-material/AutorenewRounded";
import ReceiptLongRounded from "@mui/icons-material/ReceiptLongRounded";
import SendRounded from "@mui/icons-material/SendRounded";
import { Stagger, fadeUp } from "../motion.jsx";
import { useMe, useGetMyWallets } from "../../../api/users.api.js";
import { useExpenseAnalytics } from "../../../api/transaction.api.js";
import { useMonthlyBudget } from "../../../api/budgets.api.js";
import { useIncomeExpenses } from "../../../api/incomeExpense.api.js";
import { useCashflowForecast } from "../../../api/reports.api.js";
import {
  Btn,
  Caption,
  EmptyState,
  Panel,
  StatCard,
  StatusChip,
  Tile,
  TwoLine,
  meterColor,
} from "../components/SharedUI.jsx";
import { useChartStyle } from "../components/useChartStyle.js";
import {
  currentMonthKey,
  formatSigned,
  formatTaka,
  monthLabel,
} from "../../../utils/money.js";
import { formatDateKey } from "../../../utils/finance.js";
import TreasuryHero from "../../../components/TreasuryHero.jsx";
import ProgressList from "../../../components/ProgressList.jsx";

import DueAlertsSummary from "../components/DueAlertsSummary.jsx";

// Fixed personal allowance figures shown to the employee role
const EMPLOYEE = { spent: 112000, cap: 150000, remaining: 38000 };
// Every number on this page comes from the API (wallets, my spending analytics,
// my monthly budget, my income/expense entries and the cash-flow forecast).

const UPCOMING_DAYS = 14;
const STATUS_LABEL = {
  on_track: "On Track",
  warning: "Warning",
  over_budget: "Over Budget",
};

const kFormat = (v) =>
  v >= 1_000_000
    ? `${+(v / 1_000_000).toFixed(1)}M`
    : v >= 1000
      ? `${+(v / 1000).toFixed(1)}k`
      : `${v}`;
const twoColumns = (left, right) => ({ xs: "1fr", lg: `${left}fr ${right}fr` });

/* ───────── Sections ───────── */
function Header({ walletCount, onOpenNewTransfer, onOpenLedger }) {
  const { data: user } = useMe();
  const hour = Number(
    new Date().toLocaleString("en-US", {
      hour: "numeric",
      hour12: false,
      timeZone: "Asia/Dhaka",
    }),
  );
  const greeting =
    hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const department = user?.department ? `${user.department} · ` : "";

  return (
    <Box
      sx={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "flex-start",
        flexWrap: "wrap",
        gap: 2,
        mb: 3,
      }}
    >
      <Box component={motion.div} variants={fadeUp}>
        <Typography
          variant="h4"
          sx={{ fontWeight: 700, letterSpacing: "-0.02em" }}
        >
          {greeting}
          {user?.name ? `, ${user.name}` : ""}
        </Typography>
        <Typography color="text.secondary" sx={{ mt: 0.4, fontSize: 14.5 }}>
          {department}
          {walletCount} accessible wallet{walletCount === 1 ? "" : "s"} ·{" "}
          {monthLabel(currentMonthKey())}
        </Typography>
      </Box>
      <Box
        component={motion.div}
        variants={fadeUp}
        sx={{ display: "flex", gap: 1.5 }}
      >
        <Btn
          variant="outlined"
          startIcon={<ReceiptLongRounded />}
          onClick={onOpenLedger}
        >
          Ledger
        </Btn>
        <Btn
          variant="contained"
          startIcon={<SendRounded />}
          onClick={onOpenNewTransfer}
        >
          Submit Expense
        </Btn>
      </Box>
    </Box>
  );
}

function KpiGrid({ d, onNavigate }) {
  const overBudget = d.budget.totalRemaining < 0;
  const cards = [
    {
      label: "Total Wallet Balance",
      value: d.totalBalance,
      format: formatTaka,
      note: `${d.walletCount} active wallet${d.walletCount === 1 ? "" : "s"}`,
      icon: <AccountBalanceWalletRounded fontSize="small" />,
      onClick: () => onNavigate("wallets"),
    },
    {
      label: "My Month Spend",
      value: d.analytics.totalSpent,
      format: formatTaka,
      note:
        d.analytics.momDeltaPct === null || d.analytics.momDeltaPct === undefined
          ? "No spending last month"
          : `${d.analytics.momDeltaPct > 0 ? "+" : ""}${d.analytics.momDeltaPct}% vs last month`,
      icon: <TrendingUpRounded fontSize="small" />,
      onClick: () => onNavigate("analytics"),
    },
    {
      label: "Monthly Budget",
      value: d.budget.totalBudget,
      format: formatTaka,
      note: `${d.budgetItems.length} budgeted categor${d.budgetItems.length === 1 ? "y" : "ies"}`,
      icon: <PieChartRounded fontSize="small" />,
      onClick: () => onNavigate("budgets"),
    },
    {
      label: overBudget ? "Over Budget" : "Remaining Budget",
      value: Math.abs(d.budget.totalRemaining),
      format: formatTaka,
      note: `${formatTaka(d.budget.totalSpent)} spent in budgeted categories`,
      icon: <SavingsRounded fontSize="small" />,
      tone: overBudget ? "error" : "success",
      onClick: () => onNavigate("budgets"),
    },
    {
      label: "Budget Alerts",
      value: d.budget.alertCount,
      note: "Categories at Warning or Over",
      icon: <WarningAmberRounded fontSize="small" />,
      tone: d.budget.alertCount ? "warning" : "success",
      onClick: () => onNavigate("budgets"),
    },
    {
      label: "Pending Approval",
      value: d.pendingCount,
      note: "My requests awaiting a manager",
      icon: <HourglassTopRounded fontSize="small" />,
      tone: "warning",
      onClick: () => onNavigate("income-expense"),
    },
    {
      label: "Top Category",
      value: d.topCategory?.amount || 0,
      format: formatTaka,
      note: d.topCategory
        ? `${d.topCategory.name} · ${d.topCategory.sharePct}% of spending`
        : "No spending yet this month",
      icon: <InsightsRounded fontSize="small" />,
      onClick: () => onNavigate("analytics"),
    },
    {
      label: "Upcoming Recurring",
      value: d.upcomingTotal,
      format: formatTaka,
      note: `Expenses due in the next ${UPCOMING_DAYS} days`,
      icon: <AutorenewRounded fontSize="small" />,
      onClick: () => onNavigate("reports"),
    },
  ];

  return (
    <Box
      sx={{
        display: "grid",
        gap: 2,
        gridTemplateColumns: {
          xs: "repeat(2, minmax(0, 1fr))",
          md: "repeat(3, minmax(0, 1fr))",
        },
      }}
    >
      {cards.map((c) => (
        <StatCard key={c.label} {...c} />
      ))}
      <DueAlertsSummary />
    </Box>
  );
}

function SpendingChart({ trend, monthlyBudget, onNavigate }) {
  const { palette, axis, grid, tooltip } = useChartStyle();
  const hasData = trend.some((m) => m.totalSpent > 0);

  return (
    <Panel
      title="Spending Trend vs. Monthly Budget"
      subtitle="Your spending for the last 6 months against this month's total budget"
      action={
        <Btn size="small" onClick={() => onNavigate("analytics")}>
          Spending Analysis →
        </Btn>
      }
    >
      {hasData ? (
        <Box sx={{ height: 265 }}>
          <ResponsiveContainer>
            <AreaChart
              data={trend}
              margin={{ top: 10, right: 12, left: -8, bottom: 0 }}
            >
              <defs>
                <linearGradient id="ekpSpendGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor={palette.primary.main}
                    stopOpacity={0.32}
                  />
                  <stop
                    offset="100%"
                    stopColor={palette.primary.main}
                    stopOpacity={0}
                  />
                </linearGradient>
              </defs>
              <CartesianGrid {...grid} />
              <XAxis dataKey="label" {...axis} />
              <YAxis {...axis} tickFormatter={kFormat} />
              <Tooltip
                {...tooltip}
                formatter={(v) => [formatTaka(v), "Spent"]}
                labelFormatter={(_, p) => monthLabel(p?.[0]?.payload?.month)}
              />
              {monthlyBudget > 0 && (
                <ReferenceLine
                  y={monthlyBudget}
                  stroke={palette.text.secondary}
                  strokeDasharray="5 5"
                  ifOverflow="extendDomain"
                  label={{
                    value: `Budget ${formatTaka(monthlyBudget)}`,
                    position: "insideTopRight",
                    fill: palette.text.secondary,
                    fontSize: 11.5,
                  }}
                />
              )}
              <Area
                type="monotone"
                dataKey="totalSpent"
                stroke={palette.primary.main}
                strokeWidth={2.75}
                fill="url(#ekpSpendGrad)"
                dot={{ r: 3.5, fill: palette.background.paper, strokeWidth: 2 }}
                activeDot={{ r: 6 }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </Box>
      ) : (
        <EmptyState
          title="No spending yet"
          description="Expenses you record will appear here month by month."
        />
      )}
    </Panel>
  );
}

function BudgetUtilization({ items, onNavigate }) {
  if (!items.length) {
    return (
      <Panel
        title="Budget Utilization by Category"
        subtitle="Spent vs. limit for this month"
      >
        <EmptyState
          title="No budgets this month"
          description="Set a category limit on the Monthly Budgets page."
        />
        <Box sx={{ textAlign: "right", mt: 1.5 }}>
          <Btn size="small" onClick={() => onNavigate("budgets")}>
            Set a budget →
          </Btn>
        </Box>
      </Panel>
    );
  }
  // Most-used first, so the categories that need attention are on top.
  const sorted = [...items].sort((a, b) => b.percentUsed - a.percentUsed);
  return (
    <ProgressList
      title="Budget Utilization by Category"
      subtitle="Spent vs. limit for this month, most used first"
      items={sorted}
      limit={5}
      getValue={(b) => b.percentUsed}
      getLabel={(b) => `${b.category.name} · ${STATUS_LABEL[b.status]}`}
      getColor={(b, pct) => meterColor(pct, b.warningThreshold, 100)}
      getDetails={(b) =>
        `${formatTaka(b.spentAmount)} / ${formatTaka(b.limitAmount)} · ${
          b.remainingAmount < 0
            ? `Over by ${formatTaka(-b.remainingAmount)}`
            : `Remaining: ${formatTaka(b.remainingAmount)}`
        }`
      }
    />
  );
}

function EntryRow({ entry }) {
  const value = entry.type === "income" ? Number(entry.amount) : -Number(entry.amount);
  return (
    <Tile row p={1.75} sx={{ flexWrap: "wrap" }}>
      <TwoLine
        title={entry.description || entry.category?.name || "Entry"}
        sub={`${entry.reference} · ${entry.category?.name || "Uncategorized"} · ${formatDateKey(entry.date)}`}
      />
      <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
        <StatusChip status={entry.status} />
        <Typography
          variant="body2"
          fontWeight={700}
          color={value > 0 ? "success.main" : "text.primary"}
          sx={{ minWidth: 92, textAlign: "right", fontVariantNumeric: "tabular-nums" }}
        >
          {formatSigned(value)}
        </Typography>
      </Box>
    </Tile>
  );
}

function ActivityFeed({ d, onNavigate }) {
  const [tab, setTab] = useState(0);
  const alerts = d.budgetItems.filter((i) => i.status !== "on_track");

  return (
    <Panel
      title="Activity & Alerts"
      subtitle="Your pending requests, latest entries, budget alerts and upcoming recurring payments"
      action={
        <Tabs
          value={tab}
          onChange={(_, v) => setTab(v)}
          sx={{
            minHeight: 36,
            "& .MuiTab-root": {
              minHeight: 36,
              textTransform: "none",
              fontSize: 13,
              fontWeight: 600,
            },
          }}
        >
          <Tab label={`Pending Approval (${d.pendingCount})`} />
          <Tab label="Recent Entries" />
          <Tab label="Alerts & Recurring" />
        </Tabs>
      }
    >
      {tab === 0 &&
        (d.pending.length ? (
          <Box sx={{ display: "grid", gap: 1.25 }}>
            {d.pending.map((e) => (
              <EntryRow key={e.id} entry={e} />
            ))}
          </Box>
        ) : (
          <EmptyState
            title="Nothing waiting for approval"
            description="Wallet payments above your limits will appear here until a manager decides."
          />
        ))}

      {tab === 1 &&
        (d.recent.length ? (
          <Box sx={{ display: "grid", gap: 1.25 }}>
            {d.recent.map((e) => (
              <EntryRow key={e.id} entry={e} />
            ))}
            <Box sx={{ textAlign: "right" }}>
              <Btn size="small" onClick={() => onNavigate("income-expense")}>
                Open Income & Expenses →
              </Btn>
            </Box>
          </Box>
        ) : (
          <EmptyState
            title="No entries yet"
            description="Record income or an expense to see it here."
          />
        ))}

      {tab === 2 && (
        <Box
          sx={{
            display: "grid",
            gap: 1.5,
            gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" },
          }}
        >
          <Box sx={{ display: "grid", gap: 1.25, alignContent: "start" }}>
            <Caption fontWeight={700}>BUDGET ALERTS</Caption>
            {alerts.length ? (
              alerts.map((i) => (
                <Alert
                  key={i.id}
                  severity={i.status === "over_budget" ? "error" : "warning"}
                  sx={{ borderRadius: "10px" }}
                >
                  <strong>
                    {i.category.name} · {STATUS_LABEL[i.status]} ({i.percentUsed}%):
                  </strong>{" "}
                  {formatTaka(i.spentAmount)} of {formatTaka(i.limitAmount)}
                  {i.remainingAmount < 0
                    ? `, over by ${formatTaka(-i.remainingAmount)}.`
                    : `, ${formatTaka(i.remainingAmount)} left.`}
                </Alert>
              ))
            ) : (
              <Alert severity="success" sx={{ borderRadius: "10px" }}>
                All budgeted categories are on track.
              </Alert>
            )}
          </Box>

          <Box sx={{ display: "grid", gap: 1.25, alignContent: "start" }}>
            <Caption fontWeight={700}>
              UPCOMING RECURRING (NEXT {UPCOMING_DAYS} DAYS)
            </Caption>
            {d.upcoming.length ? (
              d.upcoming.map((r) => (
                <Tile row key={`${r.recurringPaymentId}-${r.date}`} p={1.5}>
                  <TwoLine
                    title={r.name}
                    sub={`Due ${formatDateKey(r.date)} · ${r.frequency} · ${r.type}`}
                  />
                  <Typography
                    variant="body2"
                    fontWeight={700}
                    color={r.type === "income" ? "success.main" : "text.primary"}
                  >
                    {formatTaka(r.amount)}
                  </Typography>
                </Tile>
              ))
            ) : (
              <Caption>No recurring payments due soon.</Caption>
            )}
            <Box sx={{ textAlign: "right" }}>
              <Btn size="small" onClick={() => onNavigate("reports")}>
                Reports & Forecast →
              </Btn>
            </Box>
          </Box>
        </Box>
      )}
    </Panel>
  );
}

function DashboardSkeleton() {
  return (
    <Box sx={{ display: "grid", gap: 2.5 }}>
      <Skeleton variant="rounded" height={64} />
      <Box sx={{ display: "grid", gap: 2.5, gridTemplateColumns: twoColumns(5, 7) }}>
        <Skeleton variant="rounded" height={260} />
        <Skeleton variant="rounded" height={260} />
      </Box>
      <Skeleton variant="rounded" height={320} />
    </Box>
  );
}

/* ───────── View ───────── */
const Dashboard = ({ onNavigate, onOpenNewTransfer, onOpenLedger }) => {
  const month = currentMonthKey();
  const wallets = useGetMyWallets();
  const analytics = useExpenseAnalytics(month);
  const budget = useMonthlyBudget(month);
  const recent = useIncomeExpenses({ limit: 5 });
  const pending = useIncomeExpenses({ status: "pending_approval", limit: 5 });
  const forecast = useCashflowForecast({ days: UPCOMING_DAYS });

  const core = [wallets, analytics, budget];
  if (core.some((q) => q.isPending)) return <DashboardSkeleton />;
  const failed = [...core, recent, pending, forecast].filter((q) => q.isError);

  const walletList = wallets.data || [];
  const budgetData = budget.data || {};
  const budgetItems = budgetData.items || [];
  const summary = budgetData.summary || {
    totalBudget: 0,
    totalSpent: 0,
    totalRemaining: 0,
    alertCount: 0,
  };
  const analyticsData = analytics.data || { totalSpent: 0, categories: [], monthlyTrend: [] };
  const upcoming = forecast.data?.occurrences || [];

  const d = {
    walletCount: walletList.length,
    totalBalance: walletList.reduce((s, w) => s + Number(w.balance || 0), 0),
    analytics: analyticsData,
    topCategory: analyticsData.categories[0],
    budget: summary,
    budgetItems,
    pending: pending.data?.items || [],
    pendingCount: pending.data?.total || 0,
    recent: recent.data?.items || [],
    upcoming,
    upcomingTotal: upcoming
      .filter((o) => o.type === "expense")
      .reduce((s, o) => s + Number(o.amount), 0),
  };

  // TreasuryHero draws one slice/segment per budgeted category.
  const heroBudgets = budgetItems.map((i) => ({
    id: i.id,
    category: i.category.name,
    spent: i.spentAmount,
  }));

  return (
    <Stagger>
      <Header
        walletCount={d.walletCount}
        onOpenNewTransfer={onOpenNewTransfer}
        onOpenLedger={onOpenLedger}
      />

      {failed.length > 0 && (
        <Alert
          severity="error"
          sx={{ mb: 2.5, borderRadius: "10px" }}
          action={
            <Button color="inherit" size="small" onClick={() => failed.forEach((q) => q.refetch())}>
              Retry
            </Button>
          }
        >
          Some dashboard data could not be loaded.
        </Alert>
      )}

      <Box
        sx={{
          display: "grid",
          gap: 2.5,
          gridTemplateColumns: twoColumns(5, 7),
          mb: 2.5,
        }}
      >
        <TreasuryHero
          wallets={walletList}
          budgets={heroBudgets}
          totalBalance={d.totalBalance}
          totalBudget={summary.totalBudget}
          range={[summary.totalSpent, summary.totalBudget]}
        />
        <KpiGrid d={d} onNavigate={onNavigate} />
      </Box>

      <Box
        sx={{
          display: "grid",
          gap: 2.5,
          gridTemplateColumns: twoColumns(7, 5),
          mb: 2.5,
        }}
      >
        <SpendingChart
          trend={analyticsData.monthlyTrend}
          monthlyBudget={summary.totalBudget}
          onNavigate={onNavigate}
        />
        <BudgetUtilization items={budgetItems} onNavigate={onNavigate} />
      </Box>

      <ActivityFeed d={d} onNavigate={onNavigate} />
    </Stagger>
  );
};
export default Dashboard;
