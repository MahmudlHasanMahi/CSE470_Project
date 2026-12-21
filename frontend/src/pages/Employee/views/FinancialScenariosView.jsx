import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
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
  IconButton,
  MenuItem,
  Slider,
  Snackbar,
  TextField,
  Typography,
} from "@mui/material";
import AddRounded from "@mui/icons-material/AddRounded";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Stagger } from "../motion.jsx";
import {
  Btn,
  Caption,
  ConfirmDialog,
  EmptyState,
  Panel,
} from "../components/SharedUI.jsx";
import { useExpenseCategories } from "../../../api/categories.api.js";
import {
  useDeleteScenario,
  useSaveScenario,
  useSavedScenarios,
  useScenarioCalculation,
} from "../../../api/financial-scenarios.api.js";
import { FINANCIAL_SCENARIOS_KEY } from "../../../api/financial-health.api.js";
import { formatDate } from "../../../utils/format.js";
import {
  apiErrorMessage,
  formatPercent,
  formatTaka,
  monthLabel,
} from "../../../utils/money.js";

const CHANGE_TYPES = [
  { value: "INCOME_CHANGE_PERCENT", label: "Income changes by %" },
  { value: "NEW_MONTHLY_EXPENSE", label: "New monthly expense" },
  { value: "ONE_TIME_PURCHASE", label: "One-time purchase" },
  { value: "CATEGORY_CUT_PERCENT", label: "Cut a category by %" },
];
const LEGACY_TYPES = {
  ADD_EXPENSE: "Legacy: Add expense",
  REDUCE_EXPENSE: "Legacy: Reduce expense",
  ADD_INCOME: "Legacy: Add income",
};
const AMOUNT_PATTERN = /^\d{1,12}(\.\d{1,2})?$/;
const PERCENT_PATTERN = /^-?\d{1,4}(\.\d{1,2})?$/;
const COLORS = {
  baseline: "#9E8AB8",
  scenario: "#7743DB",
  zero: "#D96C75",
};

const makeRow = (id, changeType = "NEW_MONTHLY_EXPENSE") => ({
  id,
  changeType,
  amount: "",
  percent: "",
  startMonth: 1,
  categoryId: "",
  category: "",
  description: "",
});

const isLegacy = (changeType) => Object.hasOwn(LEGACY_TYPES, changeType);
const isAmountType = (changeType) =>
  [
    "NEW_MONTHLY_EXPENSE",
    "ONE_TIME_PURCHASE",
    ...Object.keys(LEGACY_TYPES),
  ].includes(changeType);
const isPercentType = (changeType) =>
  ["INCOME_CHANGE_PERCENT", "CATEGORY_CUT_PERCENT"].includes(changeType);
const isBlank = (row) =>
  !String(row.amount).trim() &&
  !String(row.percent).trim() &&
  !row.categoryId &&
  !row.category;
const validAmount = (value) =>
  AMOUNT_PATTERN.test(String(value).trim()) && Number(value) >= 0;
const validPercent = (value, min, max) => {
  const text = String(value).trim();
  const number = Number(text);
  return (
    PERCENT_PATTERN.test(text) &&
    Number.isFinite(number) &&
    number >= min &&
    number <= max
  );
};
const validStartMonth = (value, horizonMonths) =>
  Number.isInteger(Number(value)) &&
  Number(value) >= 1 &&
  Number(value) <= horizonMonths;

function isValidRow(row, horizonMonths) {
  switch (row.changeType) {
    case "INCOME_CHANGE_PERCENT":
      return validPercent(row.percent, -100, 500);
    case "NEW_MONTHLY_EXPENSE":
    case "ONE_TIME_PURCHASE":
      return (
        validAmount(row.amount) &&
        validStartMonth(row.startMonth, horizonMonths)
      );
    case "CATEGORY_CUT_PERCENT":
      return (
        Boolean(row.categoryId) &&
        validPercent(row.percent, 0, 100)
      );
    case "ADD_EXPENSE":
    case "REDUCE_EXPENSE":
    case "ADD_INCOME":
      return validAmount(row.amount);
    default:
      return false;
  }
}

function describeChange(item, categories) {
  switch (item.changeType) {
    case "INCOME_CHANGE_PERCENT":
      return `Income ${Number(item.percent) > 0 ? "increases" : "changes"} by ${formatPercent(item.percent, 2)}`;
    case "NEW_MONTHLY_EXPENSE":
      return `New monthly expense ${formatTaka(item.amount)} from month ${item.startMonth || 1}`;
    case "ONE_TIME_PURCHASE":
      return `One-time purchase ${formatTaka(item.amount)} in month ${item.startMonth || 1}`;
    case "CATEGORY_CUT_PERCENT": {
      const categoryName =
        categories.find((category) => category.id === item.categoryId)?.name ||
        item.category ||
        "category";
      return `Cut ${categoryName} by ${formatPercent(item.percent, 2)}`;
    }
    default:
      return `${LEGACY_TYPES[item.changeType] || item.changeType}: ${formatTaka(item.amount)}`;
  }
}

function useDebounced(value, delay = 400) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

function ComparisonCard({ title, before, after, format = formatTaka }) {
  return (
    <Panel title={title}>
      <Box sx={{ display: "grid", gap: 1.5 }}>
        <Box>
          <Caption block>Baseline</Caption>
          <Typography variant="h6" fontWeight={700}>
            {format(before)}
          </Typography>
        </Box>
        <Box>
          <Caption block>With changes</Caption>
          <Typography variant="h6" fontWeight={700} color="primary.main">
            {format(after)}
          </Typography>
        </Box>
      </Box>
    </Panel>
  );
}

function HealthCard({ title, health }) {
  const beforeScore = health?.before?.score;
  const afterScore = health?.after?.score;
  const scoreTone = (value) =>
    value >= 80
      ? "success"
      : value >= 60
        ? "primary"
        : value >= 40
          ? "warning"
          : "error";
  const beforeValue =
    Number.isFinite(Number(beforeScore)) && beforeScore !== null
      ? Number(beforeScore)
      : null;
  const afterValue =
    Number.isFinite(Number(afterScore)) && afterScore !== null
      ? Number(afterScore)
      : null;

  return (
    <Panel title={title}>
      <Box sx={{ display: "grid", gap: 1.5 }}>
        <Box>
          <Caption block>Baseline</Caption>
          <Typography variant="h6" fontWeight={700}>
            {beforeValue === null ? "—" : `${beforeValue}/100`}
          </Typography>
          {health?.before?.rating && (
            <Chip
              size="small"
              label={health.before.rating}
              color={scoreTone(beforeValue)}
            />
          )}
        </Box>
        <Box>
          <Caption block>With changes</Caption>
          <Typography variant="h6" fontWeight={700} color="primary.main">
            {afterValue === null ? "—" : `${afterValue}/100`}
          </Typography>
          {health?.after?.rating && (
            <Chip
              size="small"
              label={health.after.rating}
              color={scoreTone(afterValue)}
            />
          )}
        </Box>
      </Box>
    </Panel>
  );
}

function firstNegativeLabel(value, horizonMonths) {
  if (!value) return `Never within ${horizonMonths} months`;
  return `Month ${value.index} (${monthLabel(value.month)})`;
}

export default function FinancialScenariosView() {
  const queryClient = useQueryClient();
  const nextRowId = useRef(1);
  const [rows, setRows] = useState(() => [makeRow(1)]);
  const [horizonMonths, setHorizonMonths] = useState(12);
  const [saveOpen, setSaveOpen] = useState(false);
  const [scenarioName, setScenarioName] = useState("");
  const [description, setDescription] = useState("");
  const [toDelete, setToDelete] = useState(null);
  const [toast, setToast] = useState(null);

  const categoriesQuery = useExpenseCategories();
  const savedQuery = useSavedScenarios();
  const save = useSaveScenario();
  const remove = useDeleteScenario();
  const categories = Array.isArray(categoriesQuery.data)
    ? categoriesQuery.data
    : [];
  const rowsValid = rows.every(
    (row) => isBlank(row) || isValidRow(row, horizonMonths),
  );

  const items = useMemo(() => {
    if (!rowsValid) return [];
    return rows
      .filter((row) => !isBlank(row))
      .map((row) => {
        const item = { changeType: row.changeType };
        if (isAmountType(row.changeType)) {
          item.amount = String(row.amount).trim();
        }
        if (isPercentType(row.changeType)) {
          item.percent = Number(row.percent);
        }
        if (
          row.changeType === "NEW_MONTHLY_EXPENSE" ||
          row.changeType === "ONE_TIME_PURCHASE"
        ) {
          item.startMonth = Number(row.startMonth);
        }
        if (row.changeType === "CATEGORY_CUT_PERCENT") {
          item.categoryId = row.categoryId;
        }
        if (row.category.trim()) item.category = row.category.trim();
        if (row.description.trim()) {
          item.description = row.description.trim();
        }
        return item;
      });
  }, [rows, rowsValid]);

  const input = useMemo(
    () => JSON.stringify({ horizonMonths, items }),
    [horizonMonths, items],
  );
  const debouncedInput = useDebounced(input);
  const calculationInput = useMemo(
    () => JSON.parse(debouncedInput),
    [debouncedInput],
  );
  const calculationIsCurrent = input === debouncedInput && rowsValid;
  const calculationQuery = useScenarioCalculation(
    calculationInput.horizonMonths,
    calculationInput.items,
    { enabled: calculationIsCurrent },
  );
  const result = calculationIsCurrent ? calculationQuery.data : undefined;

  const updateRow = (id, updates) =>
    setRows((current) =>
      current.map((row) => (row.id === id ? { ...row, ...updates } : row)),
    );

  const changeType = (id, value) =>
    updateRow(id, {
      changeType: value,
      amount: "",
      percent: "",
      startMonth: 1,
      categoryId: "",
      category: "",
    });

  const addRow = () => {
    nextRowId.current += 1;
    setRows((current) => [...current, makeRow(nextRowId.current)]);
  };

  const openScenario = (scenario) => {
    setHorizonMonths(scenario.horizonMonths || 12);
    setScenarioName(scenario.name);
    setDescription(scenario.description || "");
    const loadedRows = (scenario.items || []).map((item) => {
      nextRowId.current += 1;
      return {
        ...makeRow(nextRowId.current, item.changeType),
        amount: item.amount === null ? "" : String(item.amount),
        percent: item.percent === null ? "" : String(item.percent),
        startMonth: item.startMonth || 1,
        categoryId: item.categoryId || "",
        category: item.category || "",
        description: item.description || "",
      };
    });
    setRows(loadedRows.length ? loadedRows : [makeRow(++nextRowId.current)]);
    queryClient.invalidateQueries({
      queryKey: [FINANCIAL_SCENARIOS_KEY, "calculate"],
    });
    setToast({
      severity: "info",
      message: "Scenario loaded and recalculated using your current financial data.",
    });
  };

  const saveScenario = () => {
    save.mutate(
      {
        name: scenarioName.trim(),
        description: description.trim() || undefined,
        horizonMonths,
        items,
      },
      {
        onSuccess: () => {
          setSaveOpen(false);
          setToast({
            severity: "success",
            message: "Scenario saved. It did not change your real financial data.",
          });
        },
        onError: (error) =>
          setToast({
            severity: "error",
            message: apiErrorMessage(error, "Could not save this scenario."),
          }),
      },
    );
  };

  const confirmDelete = () => {
    if (!toDelete) return;
    remove.mutate(toDelete.id, {
      onSuccess: () => {
        setToDelete(null);
        setToast({ severity: "success", message: "Scenario deleted." });
      },
      onError: (error) => {
        setToDelete(null);
        setToast({
          severity: "error",
          message: apiErrorMessage(error, "Could not delete the scenario."),
        });
      },
    });
  };

  const savedScenarios = Array.isArray(savedQuery.data)
    ? savedQuery.data
    : [];
  const hasValidAdjustments = items.length > 0 && rowsValid;
  const canSave =
    scenarioName.trim().length > 0 &&
    scenarioName.trim().length <= 100 &&
    description.length <= 500 &&
    hasValidAdjustments;
  const notEnoughHistory =
    calculationQuery.error &&
    /not enough history/i.test(apiErrorMessage(calculationQuery.error, ""));

  const baselineMonths = result?.baseline?.projection?.months || [];
  const scenarioMonths = result?.scenario?.projection?.months || [];
  const chartData = baselineMonths.map((month, index) => {
    const scenarioMonth = scenarioMonths[index] || {};
    return {
      label: monthLabel(month.month, true),
      baselineBalance: Number(month.balance) || 0,
      scenarioBalance: Number(scenarioMonth.balance) || 0,
      baselineSurplus: Number(month.surplus) || 0,
      scenarioSurplus: Number(scenarioMonth.surplus) || 0,
    };
  });

  return (
    <Stagger>
      <Box sx={{ mb: 3 }}>
        <Typography variant="h5">Financial Scenario Planning</Typography>
        <Caption block sx={{ mt: 0.5 }}>
          Explore how possible changes affect your future finances. Scenarios
          never modify your wallet, transactions, or loans.
        </Caption>
      </Box>

      <Box sx={{ display: "grid", gap: 3 }}>
        <Panel
          title="Projection horizon"
          subtitle="Choose how many months to project"
          action={
            <Chip
              color="primary"
              variant="outlined"
              label={`${horizonMonths} months`}
            />
          }
        >
          <Slider
            aria-label="Projection horizon in months"
            min={3}
            max={36}
            step={1}
            value={horizonMonths}
            valueLabelDisplay="auto"
            valueLabelFormat={(value) => `${value} months`}
            onChange={(_, value) => setHorizonMonths(value)}
          />
          <Box sx={{ display: "flex", justifyContent: "space-between" }}>
            <Caption>3 months</Caption>
            <Caption>36 months</Caption>
          </Box>
        </Panel>

        <Panel
          title="Build your adjustments"
          subtitle="Blank rows are ignored; choose from the four supported changes."
        >
          {categoriesQuery.error && (
            <Alert
              severity="error"
              action={
                <Button onClick={() => categoriesQuery.refetch()}>
                  Retry
                </Button>
              }
              sx={{ mb: 2, borderRadius: "10px" }}
            >
              {apiErrorMessage(
                categoriesQuery.error,
                "Could not load expense categories.",
              )}
            </Alert>
          )}
          {rows.map((row) => {
            const legacy = isLegacy(row.changeType);
            return (
              <Box
                key={row.id}
                sx={{
                  mb: 1.5,
                  p: 1.5,
                  border: 1,
                  borderColor: "divider",
                  borderRadius: "10px",
                  display: "grid",
                  gap: 1.25,
                  gridTemplateColumns: {
                    xs: "1fr",
                    sm: "repeat(2, minmax(0, 1fr))",
                    lg: "repeat(4, minmax(0, 1fr)) auto",
                  },
                  alignItems: "start",
                }}
              >
                <TextField
                  select
                  size="small"
                  label="Adjustment type"
                  value={row.changeType}
                  onChange={(event) => changeType(row.id, event.target.value)}
                >
                  {CHANGE_TYPES.map((type) => (
                    <MenuItem key={type.value} value={type.value}>
                      {type.label}
                    </MenuItem>
                  ))}
                  {legacy && (
                    <MenuItem value={row.changeType} disabled>
                      {LEGACY_TYPES[row.changeType]} (saved scenario)
                    </MenuItem>
                  )}
                </TextField>

                {row.changeType === "INCOME_CHANGE_PERCENT" && (
                  <TextField
                    size="small"
                    type="number"
                    label="Income change (%)"
                    value={row.percent}
                    onChange={(event) =>
                      updateRow(row.id, { percent: event.target.value })
                    }
                    error={
                      Boolean(row.percent) &&
                      !validPercent(row.percent, -100, 500)
                    }
                    helperText="−100% to 500%; starts in month 1"
                    slotProps={{
                      htmlInput: { min: -100, max: 500, step: 0.01 },
                    }}
                  />
                )}

                {(row.changeType === "NEW_MONTHLY_EXPENSE" ||
                  row.changeType === "ONE_TIME_PURCHASE" ||
                  legacy) && (
                  <TextField
                    size="small"
                    label="Amount (৳)"
                    value={row.amount}
                    onChange={(event) =>
                      updateRow(row.id, { amount: event.target.value })
                    }
                    error={
                      Boolean(row.amount) && !validAmount(row.amount)
                    }
                    helperText="Up to 2 decimal places"
                    slotProps={{
                      htmlInput: { inputMode: "decimal" },
                    }}
                  />
                )}

                {(row.changeType === "NEW_MONTHLY_EXPENSE" ||
                  row.changeType === "ONE_TIME_PURCHASE") && (
                  <TextField
                    select
                    size="small"
                    label={
                      row.changeType === "ONE_TIME_PURCHASE"
                        ? "Purchase month"
                        : "Starts in month"
                    }
                    value={row.startMonth}
                    onChange={(event) =>
                      updateRow(row.id, {
                        startMonth: Number(event.target.value),
                      })
                    }
                  >
                    {Array.from({ length: horizonMonths }, (_, index) => (
                      <MenuItem key={index + 1} value={index + 1}>
                        Month {index + 1}
                      </MenuItem>
                    ))}
                  </TextField>
                )}

                {row.changeType === "CATEGORY_CUT_PERCENT" && (
                  <>
                    <TextField
                      select
                      size="small"
                      label="Expense category"
                      value={row.categoryId}
                      onChange={(event) =>
                        updateRow(row.id, { categoryId: event.target.value })
                      }
                      error={!row.categoryId && Boolean(row.percent)}
                      helperText={
                        categories.length
                          ? "Choose a category to cut"
                          : "No categorized expenses found in recent history"
                      }
                    >
                      <MenuItem value="" disabled>
                        Select a category
                      </MenuItem>
                      {categories.map((category) => (
                        <MenuItem key={category.id} value={category.id}>
                          {category.name}
                        </MenuItem>
                      ))}
                    </TextField>
                    <TextField
                      size="small"
                      type="number"
                      label="Cut (%)"
                      value={row.percent}
                      onChange={(event) =>
                        updateRow(row.id, { percent: event.target.value })
                      }
                      error={
                        Boolean(row.percent) &&
                        !validPercent(row.percent, 0, 100)
                      }
                      helperText="0% to 100%; starts in month 1"
                      slotProps={{ htmlInput: { min: 0, max: 100, step: 0.01 } }}
                    />
                  </>
                )}

                {legacy && row.category && (
                  <TextField
                    size="small"
                    label="Saved category label"
                    value={row.category}
                    onChange={(event) =>
                      updateRow(row.id, { category: event.target.value })
                    }
                  />
                )}

                <TextField
                  size="small"
                  label="Note (optional)"
                  value={row.description}
                  onChange={(event) =>
                    updateRow(row.id, { description: event.target.value })
                  }
                  slotProps={{ htmlInput: { maxLength: 255 } }}
                />
                <IconButton
                  aria-label="Remove adjustment"
                  onClick={() =>
                    setRows((current) =>
                      current.filter((entry) => entry.id !== row.id),
                    )
                  }
                  sx={{ justifySelf: "center" }}
                >
                  <DeleteOutlineRounded />
                </IconButton>
              </Box>
            );
          })}
          {!rowsValid && (
            <Alert severity="warning" sx={{ mb: 1.5, borderRadius: "10px" }}>
              Complete or remove invalid adjustments to update the projection.
            </Alert>
          )}
          {categoriesQuery.data && categories.length === 0 && (
            <Alert severity="info" sx={{ mb: 1.5, borderRadius: "10px" }}>
              Category cuts are unavailable until categorized expenses appear
              in your recent financial history.
            </Alert>
          )}
          <Btn startIcon={<AddRounded />} variant="outlined" onClick={addRow}>
            Add adjustment
          </Btn>
        </Panel>

        <Panel
          title="Projected impact"
          subtitle="The baseline and scenario are recalculated using your latest available data."
          action={
            calculationQuery.isFetching ? (
              <CircularProgress size={20} aria-label="Updating projection" />
            ) : null
          }
        >
          {!rowsValid && (
            <EmptyState
              title="Finish your adjustments"
              description="Complete each started row or remove it to see the updated projection."
            />
          )}
          {rowsValid && notEnoughHistory && (
            <EmptyState
              title="Not enough financial history yet"
              description="Add a few posted income or expense records, then return to build a reliable scenario."
            />
          )}
          {rowsValid && calculationQuery.error && !notEnoughHistory && (
            <Alert
              severity="error"
              action={
                <Button onClick={() => calculationQuery.refetch()}>
                  Retry
                </Button>
              }
              sx={{ borderRadius: "10px" }}
            >
              {apiErrorMessage(
                calculationQuery.error,
                "Could not calculate the scenario.",
              )}
            </Alert>
          )}
          {rowsValid &&
            !calculationQuery.error &&
            calculationQuery.isLoading && (
              <Box sx={{ py: 6, display: "grid", placeItems: "center" }}>
                <CircularProgress />
              </Box>
            )}
          {rowsValid && result && (
            <Box sx={{ display: "grid", gap: 3 }}>
              <Caption block>
                Baseline uses {result.baseline.monthsConsidered} recent full
                {result.baseline.monthsConsidered === 1 ? " month" : " months"}
                ; confidence: {result.baseline.confidence}.
              </Caption>
              <Box
                sx={{
                  display: "grid",
                  gap: 2,
                  gridTemplateColumns: {
                    xs: "1fr",
                    sm: "repeat(2, minmax(0, 1fr))",
                    xl: "repeat(4, minmax(0, 1fr))",
                  },
                }}
              >
                <ComparisonCard
                  title="Average monthly surplus"
                  before={result.baseline.projection.averageMonthlySurplus}
                  after={result.scenario.projection.averageMonthlySurplus}
                />
                <HealthCard title="Health score" health={result.health} />
                <ComparisonCard
                  title="Ending balance"
                  before={result.baseline.projection.endingBalance}
                  after={result.scenario.projection.endingBalance}
                />
                <Panel title="First negative balance month">
                  <Box sx={{ display: "grid", gap: 1.5 }}>
                    <Box>
                      <Caption block>Baseline</Caption>
                      <Typography variant="body1" fontWeight={700}>
                        {firstNegativeLabel(
                          result.baseline.projection.firstNegativeMonth,
                          horizonMonths,
                        )}
                      </Typography>
                    </Box>
                    <Box>
                      <Caption block>With changes</Caption>
                      <Typography variant="body1" fontWeight={700}>
                        {firstNegativeLabel(
                          result.scenario.projection.firstNegativeMonth,
                          horizonMonths,
                        )}
                      </Typography>
                    </Box>
                  </Box>
                </Panel>
              </Box>

              {result.health?.note && (
                <Alert severity="info" sx={{ borderRadius: "10px" }}>
                  {result.health.note}
                </Alert>
              )}

              {Array.isArray(result.feedback) && result.feedback.length > 0 && (
                <Box sx={{ display: "grid", gap: 1 }}>
                  {result.feedback.map((sentence, index) => (
                    <Alert
                      key={`${index}-${sentence}`}
                      severity="info"
                      variant="outlined"
                      sx={{ borderRadius: "10px" }}
                    >
                      {sentence}
                    </Alert>
                  ))}
                </Box>
              )}

              <Box
                sx={{
                  display: "grid",
                  gap: 3,
                  gridTemplateColumns: { xs: "1fr", lg: "1fr 1fr" },
                }}
              >
                <Panel
                  title="Balance over time"
                  subtitle="Projected month-end wallet balance"
                >
                  <ResponsiveContainer width="100%" height={280}>
                    <LineChart data={chartData}>
                      <CartesianGrid
                        strokeDasharray="3 3"
                        vertical={false}
                      />
                      <XAxis dataKey="label" />
                      <YAxis tickFormatter={formatTaka} />
                      <ChartTooltip
                        formatter={(value, name) => [
                          formatTaka(value),
                          name,
                        ]}
                      />
                      <Legend />
                      <ReferenceLine
                        y={0}
                        stroke={COLORS.zero}
                        strokeDasharray="4 4"
                      />
                      <Line
                        type="monotone"
                        dataKey="baselineBalance"
                        name="Baseline"
                        stroke={COLORS.baseline}
                        strokeWidth={2}
                        dot={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="scenarioBalance"
                        name="With changes"
                        stroke={COLORS.scenario}
                        strokeWidth={2.5}
                        dot={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </Panel>
                <Panel
                  title="Monthly surplus"
                  subtitle="Income minus projected expenses each month"
                >
                  <ResponsiveContainer width="100%" height={280}>
                    <LineChart data={chartData}>
                      <CartesianGrid
                        strokeDasharray="3 3"
                        vertical={false}
                      />
                      <XAxis dataKey="label" />
                      <YAxis tickFormatter={formatTaka} />
                      <ChartTooltip
                        formatter={(value, name) => [
                          formatTaka(value),
                          name,
                        ]}
                      />
                      <Legend />
                      <ReferenceLine
                        y={0}
                        stroke={COLORS.zero}
                        strokeDasharray="4 4"
                      />
                      <Line
                        type="monotone"
                        dataKey="baselineSurplus"
                        name="Baseline"
                        stroke={COLORS.baseline}
                        strokeWidth={2}
                        dot={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="scenarioSurplus"
                        name="With changes"
                        stroke={COLORS.scenario}
                        strokeWidth={2.5}
                        dot={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </Panel>
              </Box>
            </Box>
          )}
        </Panel>

        <Panel
          title="Saved scenarios"
          subtitle="Opening a scenario loads its adjustments and recalculates against current data."
        >
          {savedQuery.isLoading ? (
            <Box sx={{ py: 3, display: "grid", placeItems: "center" }}>
              <CircularProgress size={24} />
            </Box>
          ) : savedQuery.error ? (
            <Alert
              severity="error"
              action={<Button onClick={() => savedQuery.refetch()}>Retry</Button>}
              sx={{ borderRadius: "10px" }}
            >
              {apiErrorMessage(
                savedQuery.error,
                "Could not load saved scenarios.",
              )}
            </Alert>
          ) : savedScenarios.length === 0 ? (
            <EmptyState
              title="No saved scenarios"
              description="Build a what-if above and save it to return to it later."
            />
          ) : (
            <Box sx={{ display: "grid", gap: 1.5 }}>
              {savedScenarios.map((scenario) => (
                <Box
                  key={scenario.id}
                  sx={{
                    p: 2,
                    border: 1,
                    borderColor: "divider",
                    borderRadius: "10px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 2,
                    flexWrap: "wrap",
                  }}
                >
                  <Box sx={{ minWidth: 0 }}>
                    <Typography fontWeight={700}>{scenario.name}</Typography>
                    <Caption block>
                      {scenario.horizonMonths || 12} months · Saved{" "}
                      {formatDate(scenario.createdAt)}
                      {scenario.description ? ` · ${scenario.description}` : ""}
                    </Caption>
                    <Box
                      sx={{
                        mt: 1,
                        display: "flex",
                        flexWrap: "wrap",
                        gap: 0.75,
                      }}
                    >
                      {(scenario.items || []).map((item) => (
                        <Chip
                          key={item.id}
                          size="small"
                          variant="outlined"
                          label={describeChange(item, categories)}
                        />
                      ))}
                    </Box>
                  </Box>
                  <Box sx={{ display: "flex", gap: 1 }}>
                    <Btn
                      size="small"
                      variant="outlined"
                      onClick={() => openScenario(scenario)}
                    >
                      Open
                    </Btn>
                    <Btn
                      size="small"
                      color="error"
                      onClick={() => setToDelete(scenario)}
                    >
                      Delete
                    </Btn>
                  </Box>
                </Box>
              ))}
            </Box>
          )}
        </Panel>

        <Panel
          title="Save this scenario"
          subtitle="Save assumptions only; real financial data remains unchanged."
          action={
            <Btn
              variant="contained"
              disabled={!hasValidAdjustments || save.isPending}
              onClick={() => setSaveOpen(true)}
            >
              Save scenario
            </Btn>
          }
        >
          <Caption block>
            Add at least one valid adjustment to enable saving. Saving writes
            only a scenario and its assumptions.
          </Caption>
        </Panel>
      </Box>

      <Dialog
        open={saveOpen}
        onClose={() => !save.isPending && setSaveOpen(false)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>Save scenario</DialogTitle>
        <DialogContent sx={{ display: "grid", gap: 2, pt: "8px !important" }}>
          <TextField
            autoFocus
            required
            fullWidth
            label="Scenario name"
            value={scenarioName}
            onChange={(event) => setScenarioName(event.target.value)}
            slotProps={{ htmlInput: { maxLength: 100 } }}
          />
          <TextField
            fullWidth
            multiline
            minRows={2}
            label="Description (optional)"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            slotProps={{ htmlInput: { maxLength: 500 } }}
          />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Btn
            variant="outlined"
            disabled={save.isPending}
            onClick={() => setSaveOpen(false)}
          >
            Cancel
          </Btn>
          <Btn
            variant="contained"
            disabled={!canSave || save.isPending}
            onClick={saveScenario}
          >
            {save.isPending ? "Saving…" : "Save"}
          </Btn>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={Boolean(toDelete)}
        onClose={() => !remove.isPending && setToDelete(null)}
        onConfirm={confirmDelete}
        title="Delete this scenario?"
        description={`"${toDelete?.name}" will be removed. Your wallet and transaction data are unaffected.`}
        confirmLabel={remove.isPending ? "Deleting…" : "Delete"}
        confirmColor="error"
      />
      <Snackbar
        open={Boolean(toast)}
        autoHideDuration={3500}
        onClose={() => setToast(null)}
      >
        {toast ? (
          <Alert
            severity={toast.severity}
            variant="filled"
            onClose={() => setToast(null)}
          >
            {toast.message}
          </Alert>
        ) : undefined}
      </Snackbar>
    </Stagger>
  );
}
