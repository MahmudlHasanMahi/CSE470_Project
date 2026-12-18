import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  FormControlLabel,
  Radio,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import ArrowForwardRounded from "@mui/icons-material/ArrowForwardRounded";
import PaymentsRounded from "@mui/icons-material/PaymentsRounded";
import SavingsRounded from "@mui/icons-material/SavingsRounded";
import TrendingDownRounded from "@mui/icons-material/TrendingDownRounded";
import TrendingUpRounded from "@mui/icons-material/TrendingUpRounded";
import { alpha, useTheme } from "@mui/material/styles";
import { useDebtPlan } from "../../../api/debt-planning.api.js";
import { apiErrorMessage, formatSigned, formatTaka, monthLabel } from "../../../utils/money.js";
import {
  Caption,
  EmptyState,
  Panel,
  lineColor,
} from "../components/SharedUI.jsx";

const PLAN_COLORS = {
  current: "#64748b",
  moderate: "#5e35b1",
  aggressive: "#00897b",
};

const PLAN_NAMES = {
  current: "Current",
  moderate: "Moderate",
  aggressive: "Aggressive",
};

const EMPTY_PLANS = [];

const formatAmount = (value) => {
  const amount = Number(value);
  return value === null || value === undefined || !Number.isFinite(amount)
    ? "—"
    : formatTaka(amount);
};

const formatMonths = (value) =>
  value === null || value === undefined || !Number.isFinite(Number(value))
    ? "Not within 600 months"
    : `${value} months`;

const formatDebtFreeMonth = (value) =>
  value ? monthLabel(value) : "Not within 600 months";

function mergePlanTimelines(plans) {
  const pointsByMonth = new Map();
  for (const plan of plans) {
    for (const point of Array.isArray(plan.timeline) ? plan.timeline : []) {
      const pointForMonth = pointsByMonth.get(point.month) || {
        month: point.month,
      };
      pointForMonth[plan.key] = Number(point.remaining) || 0;
      pointsByMonth.set(point.month, pointForMonth);
    }
  }
  return [...pointsByMonth.values()].sort((left, right) =>
    left.month.localeCompare(right.month),
  );
}

function SummaryCard({ label, value, icon, negative = false }) {
  return (
    <Panel sx={{ height: "100%" }}>
      <Stack
        direction="row"
        spacing={1}
        sx={{ justifyContent: "space-between" }}
      >
        <Box>
          <Typography variant="body2" color="text.secondary">
            {label}
          </Typography>
          <Typography
            variant="h5"
            fontWeight={700}
            sx={{
              mt: 1.25,
              fontVariantNumeric: "tabular-nums",
              color: negative ? "error.main" : "text.primary",
            }}
          >
            {formatAmount(value)}
          </Typography>
        </Box>
        <Box
          sx={{
            width: 38,
            height: 38,
            borderRadius: "11px",
            display: "grid",
            placeItems: "center",
            color: negative ? "error.main" : "primary.main",
            bgcolor: (theme) =>
              alpha(
                negative
                  ? theme.palette.error.main
                  : theme.palette.primary.main,
                0.1,
              ),
          }}
        >
          {icon}
        </Box>
      </Stack>
    </Panel>
  );
}

function StrategyCard({ name, result, cheaper }) {
  const payoffOrder = Array.isArray(result?.payoffOrder)
    ? result.payoffOrder
    : [];

  return (
    <Panel
      title={name}
      action={
        cheaper && (
          <Chip
            size="small"
            color="success"
            variant="outlined"
            label={cheaper === "same" ? "Same cost" : "Lower interest"}
          />
        )
      }
    >
      <Stack spacing={1.5}>
        <Box>
          <Caption block>Debt-free month</Caption>
          <Typography fontWeight={700}>
            {formatDebtFreeMonth(result?.debtFreeMonth)}
          </Typography>
        </Box>
        <Box>
          <Caption block>Total interest</Caption>
          <Typography fontWeight={700}>
            {formatAmount(result?.totalInterest)}
          </Typography>
        </Box>
        <Box>
          <Caption block>Payoff order</Caption>
          {payoffOrder.length > 0 ? (
            <Stack spacing={0.75} sx={{ mt: 0.5 }}>
              {payoffOrder.map((loan) => (
                <Typography
                  key={`${loan.loanId}-${loan.monthCleared}`}
                  variant="body2"
                >
                  {loan.lender} · month {loan.monthCleared}
                </Typography>
              ))}
            </Stack>
          ) : (
            <Typography variant="body2" color="text.secondary">
              No payoff order available.
            </Typography>
          )}
        </Box>
      </Stack>
    </Panel>
  );
}

export default function DebtManagementView() {
  const navigate = useNavigate();
  const theme = useTheme();
  const [strategy, setStrategy] = useState("avalanche");
  const [includeSurplus, setIncludeSurplus] = useState(false);
  const [selectedPlanKey, setSelectedPlanKey] = useState("moderate");
  const planQuery = useDebtPlan(strategy, includeSurplus);

  const planData = planQuery.data;
  const plans = Array.isArray(planData?.plans) ? planData.plans : EMPTY_PLANS;
  const selectedPlan =
    plans.find((plan) => plan.key === selectedPlanKey) ||
    plans.find((plan) => plan.key === "moderate") ||
    plans[0];
  const summary = planData?.summary || {};
  const comparison = planData?.strategyComparison || {};
  const categoryCuts = Array.isArray(selectedPlan?.categoryCuts)
    ? selectedPlan.categoryCuts
    : [];
  const chartData = mergePlanTimelines(plans);

  if (planQuery.isLoading) {
    return (
      <Box
        sx={{
          minHeight: 280,
          display: "grid",
          placeItems: "center",
          alignContent: "center",
          gap: 1.5,
        }}
      >
        <CircularProgress />
        <Caption>Loading your debt repayment plan…</Caption>
      </Box>
    );
  }

  if (planQuery.error) {
    return (
      <Alert
        severity="error"
        action={<Button onClick={() => planQuery.refetch()}>Retry</Button>}
        sx={{ borderRadius: "12px" }}
      >
        {apiErrorMessage(planQuery.error, "Could not load your debt plan.")}
      </Alert>
    );
  }

  if (planData?.hasDebt === false) {
    return (
      <Stack spacing={2.5}>
        <Panel title="Debt Management">
          <EmptyState
            title="No active debt yet"
            description={
              planData.message ||
              "Register a loan to see repayment options and payoff estimates."
            }
          />
          <Box sx={{ display: "flex", justifyContent: "center", mt: 2 }}>
            <Button
              variant="contained"
              endIcon={<ArrowForwardRounded />}
              onClick={() => navigate("/employee/loans")}
            >
              View loans
            </Button>
          </Box>
        </Panel>
      </Stack>
    );
  }

  const warnings = Array.isArray(summary.warnings) ? summary.warnings : [];

  return (
    <Stack spacing={2.5}>
      <Box>
        <Typography variant="h5" fontWeight={700}>
          Debt Management
        </Typography>
        <Caption block sx={{ mt: 0.5 }}>
          Compare repayment approaches using your current loans and recent
          spending. This is advice only; you choose what to follow.
        </Caption>
      </Box>

      {warnings.map((warning) => (
        <Alert key={warning} severity="warning" sx={{ borderRadius: "12px" }}>
          {warning}
        </Alert>
      ))}

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
          gap: 2,
        }}
      >
        <SummaryCard
          label="Average income"
          value={summary.avgIncome}
          icon={<TrendingUpRounded fontSize="small" />}
        />
        <SummaryCard
          label="Average expenses"
          value={summary.avgExpenses}
          icon={<TrendingDownRounded fontSize="small" />}
        />
        <SummaryCard
          label="Minimum debt payments"
          value={summary.minimumDebtPayments}
          icon={<PaymentsRounded fontSize="small" />}
        />
        <SummaryCard
          label="Monthly surplus"
          value={summary.surplus}
          negative={Number(summary.surplus) < 0}
          icon={
            Number(summary.surplus) < 0 ? (
              <TrendingDownRounded fontSize="small" />
            ) : (
              <SavingsRounded fontSize="small" />
            )
          }
        />
      </Box>

      <Panel
        title="Repayment plan comparison"
        subtitle="Select a plan to view its category recommendations."
        action={
          <Chip
            size="small"
            variant="outlined"
            color="info"
            label="Advice only — you choose what to follow"
          />
        }
      >
        <TableContainer sx={{ overflowX: "auto" }}>
          <Table size="small" sx={{ minWidth: 850 }}>
            <TableHead>
              <TableRow>
                <TableCell>Plan</TableCell>
                <TableCell align="right">Extra per month</TableCell>
                <TableCell align="right">Months to debt-free</TableCell>
                <TableCell>Debt-free month</TableCell>
                <TableCell align="right">Total interest</TableCell>
                <TableCell align="right">Interest saved</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {plans.map((plan) => (
                <TableRow
                  key={plan.key}
                  hover
                  selected={plan.key === selectedPlanKey}
                  sx={{
                    ...(plan.key === "moderate" && {
                      bgcolor: (theme) =>
                        alpha(theme.palette.primary.main, 0.07),
                    }),
                    "&.Mui-selected": {
                      bgcolor: (theme) =>
                        alpha(theme.palette.primary.main, 0.1),
                    },
                  }}
                >
                  <TableCell>
                    <Stack
                      direction="row"
                      spacing={0.5}
                      sx={{ alignItems: "center" }}
                    >
                      <FormControlLabel
                        sx={{ m: 0 }}
                        control={
                          <Radio
                            size="small"
                            checked={plan.key === selectedPlanKey}
                            onChange={() => setSelectedPlanKey(plan.key)}
                          />
                        }
                        label={
                          <Typography variant="body2" fontWeight={600}>
                            {plan.name}
                          </Typography>
                        }
                      />
                      {plan.key === "moderate" && (
                        <Chip
                          size="small"
                          color="primary"
                          label="Suggested"
                          sx={{ ml: 0.5 }}
                        />
                      )}
                    </Stack>
                  </TableCell>
                  <TableCell align="right">
                    {formatAmount(plan.extraPerMonth)}
                  </TableCell>
                  <TableCell align="right">
                    {formatMonths(plan.monthsToDebtFree)}
                  </TableCell>
                  <TableCell>{formatDebtFreeMonth(plan.debtFreeMonth)}</TableCell>
                  <TableCell align="right">
                    {formatAmount(plan.totalInterest)}
                  </TableCell>
                  <TableCell align="right">
                    {formatSigned(Number(plan.interestSavedVsCurrent) || 0)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      </Panel>

      <Panel
        title="Debt balance over time"
        subtitle="Projected remaining debt by plan"
      >
        {chartData.length > 0 ? (
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={chartData} margin={{ top: 8, right: 12, bottom: 4 }}>
              <CartesianGrid
                strokeDasharray="3 3"
                stroke={lineColor(theme)}
              />
              <XAxis
                dataKey="month"
                tickFormatter={(month) => monthLabel(month, true)}
                minTickGap={24}
              />
              <YAxis
                tickFormatter={(amount) => formatTaka(Number(amount))}
                width={88}
              />
              <Tooltip
                labelFormatter={(month) => monthLabel(month)}
                formatter={(amount, key) => [
                  formatAmount(amount),
                  PLAN_NAMES[key] || key,
                ]}
                contentStyle={{ borderRadius: 10 }}
              />
              <Legend
                formatter={(key) => PLAN_NAMES[key] || key}
              />
              {plans.map((plan) => (
                <Line
                  key={plan.key}
                  type="monotone"
                  dataKey={plan.key}
                  name={PLAN_NAMES[plan.key] || plan.name}
                  stroke={PLAN_COLORS[plan.key] || "#546e7a"}
                  strokeWidth={plan.key === "moderate" ? 3 : 2}
                  dot={false}
                  connectNulls={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <EmptyState
            title="No projection timeline"
            description="There is no remaining loan balance to chart."
          />
        )}
      </Panel>

      <Panel
        title="Where to cut"
        subtitle={
          selectedPlan
            ? `${selectedPlan.name} plan · ${selectedPlan.cutPercent}% spending reduction`
            : "Select a repayment plan to see recommendations."
        }
      >
        {planData?.cuts?.categorized === false ? (
          <Stack spacing={2}>
            <Alert severity="info" sx={{ borderRadius: "12px" }}>
              Spending is not categorized yet, so category-specific advice is
              unavailable. These are the overall extra payment amounts only.
            </Alert>
            {plans.map((plan) => (
              <Box
                key={plan.key}
                sx={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 2,
                  px: 1,
                }}
              >
                <Typography variant="body2">
                  {plan.name} · {plan.cutPercent}% cut
                </Typography>
                <Typography fontWeight={700}>
                  {formatAmount(plan.extraPerMonth)} extra/month
                </Typography>
              </Box>
            ))}
          </Stack>
        ) : categoryCuts.length > 0 ? (
          <TableContainer sx={{ overflowX: "auto" }}>
            <Table size="small" sx={{ minWidth: 480 }}>
              <TableHead>
                <TableRow>
                  <TableCell>Category</TableCell>
                  <TableCell align="right">Average monthly spend</TableCell>
                  <TableCell align="right">
                    Suggested monthly cut / contribution
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {categoryCuts.map((category, index) => (
                  <TableRow key={`${category.name}-${index}`}>
                    <TableCell>
                      {category.source === "surplus"
                        ? "Monthly surplus contribution"
                        : category.name}
                    </TableCell>
                    <TableCell align="right">
                      {category.source === "surplus"
                        ? "—"
                        : formatAmount(category.averageMonthlySpend)}
                    </TableCell>
                    <TableCell align="right">
                      {formatAmount(category.suggestedCut)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        ) : (
          <EmptyState
            title="No additional category cuts"
            description="The selected plan has no extra spending reduction."
          />
        )}
      </Panel>

      <Panel
        title="Repayment strategy"
        subtitle="Both strategies use the Moderate plan’s monthly extra."
        action={
          <ToggleButtonGroup
            size="small"
            exclusive
            value={strategy}
            onChange={(_event, value) => value && setStrategy(value)}
            aria-label="Select debt repayment strategy"
          >
            <ToggleButton value="snowball">Snowball</ToggleButton>
            <ToggleButton value="avalanche">Avalanche</ToggleButton>
          </ToggleButtonGroup>
        }
      >
        <Stack spacing={2}>
          <Stack
            direction={{ xs: "column", sm: "row" }}
            spacing={1}
            sx={{
              justifyContent: "space-between",
              alignItems: { xs: "stretch", sm: "center" },
            }}
          >
            <Typography variant="body2" color="text.secondary">
              The strategy toggle updates the plan projections above. This
              comparison shows both approaches side by side.
            </Typography>
            <FormControlLabel
              control={
                <Switch
                  checked={includeSurplus}
                  onChange={(event) =>
                    setIncludeSurplus(event.target.checked)
                  }
                />
              }
              label={
                <Box>
                  <Typography variant="body2">
                    Also use my monthly surplus
                  </Typography>
                  <Caption block>
                    Adds positive surplus to every plan’s extra payment.
                  </Caption>
                </Box>
              }
              sx={{ mr: 0, flexShrink: 0 }}
            />
          </Stack>
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
              gap: 2,
            }}
          >
            <StrategyCard
              name="Snowball"
              result={comparison.snowball}
              cheaper={comparison.cheaper === "snowball" ? "snowball" : comparison.cheaper === "same" ? "same" : null}
            />
            <StrategyCard
              name="Avalanche"
              result={comparison.avalanche}
              cheaper={comparison.cheaper === "avalanche" ? "avalanche" : comparison.cheaper === "same" ? "same" : null}
            />
          </Box>
        </Stack>
      </Panel>
    </Stack>
  );
}
