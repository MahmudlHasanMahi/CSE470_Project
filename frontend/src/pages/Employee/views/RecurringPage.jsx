import { useEffect, useMemo, useState } from "react";
import {
  Alert, Box, Button, ButtonBase, Chip, Collapse, Dialog, DialogActions, DialogContent,
  DialogContentText, DialogTitle, FormControlLabel, Menu, MenuItem, Paper, Stack, Switch,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography,
} from "@mui/material";
import AutorenewRounded from "@mui/icons-material/AutorenewRounded";
import CancelRounded from "@mui/icons-material/CancelRounded";
import ExpandMoreRounded from "@mui/icons-material/ExpandMoreRounded";
import PauseRounded from "@mui/icons-material/PauseRounded";
import PaymentsRounded from "@mui/icons-material/PaymentsRounded";
import PlayArrowRounded from "@mui/icons-material/PlayArrowRounded";
import ScheduleRounded from "@mui/icons-material/ScheduleRounded";
import {
  useRecurring,
  useCreateRecurring,
  useSetRecurringStatus,
  useContinueRecurring,
  usePayRecurring,
} from "../../../api/recurring.api.js";
import { useMe, useRecurringRecipients } from "../../../api/users.api.js";
import { useCategories } from "../../../api/categories.api.js";
import { useGeneratePaymentNotifications } from "../../../api/payment-notifications.api.js";
import DueAlertsCard from "../components/DueAlertsCard.jsx";

const METHODS = ["CASH", "CARD", "BANK TRANSFER", "MOBILE BANKING", "WALLET"];
const UNITS = [
  { value: "DAILY", one: "day", many: "days" },
  { value: "WEEKLY", one: "week", many: "weeks" },
  { value: "MONTHLY", one: "month", many: "months" },
  { value: "YEARLY", one: "year", many: "years" },
];
const DAY = 24 * 60 * 60 * 1000;
const INITIAL_FORM = {
  kind: "", // empty = default for the role (employees: personal, managers: salary)
  name: "",
  recipient: "",
  recipientUserId: "",
  departmentId: "",
  categoryId: "",
  amount: "",
  paymentMethod: "CARD",
  frequency: "MONTHLY",
  intervalCount: 1,
  startDate: "",
  stopMode: "NEVER",
  endDate: "",
  autoPay: true,
  reminderDaysBefore: 3,
};
const STATUS_COLOR = {
  ACTIVE: "success",
  PAUSED: "warning",
  CANCELLED: "error",
  COMPLETED: "default",
};

/* ───────── date helpers (all calendar days are Dhaka days) ───────── */
const dateLabel = (value) =>
  new Date(value).toLocaleDateString(undefined, {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
const scheduleDay = (date) => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(date);
  const part = (type) => Number(parts.find((item) => item.type === type).value);
  return Date.UTC(part("year"), part("month") - 1, part("day"));
};
const todayInput = () => new Date(scheduleDay(new Date())).toISOString().slice(0, 10);
const daysFromToday = (value) => {
  const date = new Date(value);
  const day = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  return Math.round((day - scheduleDay(new Date())) / DAY);
};
const pluralDays = (n) => `${n} day${n === 1 ? "" : "s"}`;
const remainingLabel = (days) => {
  if (days === 0) return "Due today";
  if (days > 0) return `Due in ${pluralDays(days)}`;
  return `Overdue by ${pluralDays(Math.abs(days))}`;
};
const everyLabel = (frequency, count) => {
  const unit = UNITS.find((item) => item.value === frequency) ?? UNITS[2];
  return count === 1 ? `Every ${unit.one}` : `Every ${count} ${unit.many}`;
};
const currency = (amount) =>
  new Intl.NumberFormat("en-BD", { style: "currency", currency: "BDT", maximumFractionDigits: 2 }).format(
    Number(amount) || 0,
  );

// Same stepping rule as the backend, used only for the preview line in the form
const addStep = (date, frequency, count, anchorDay) => {
  const d = new Date(date);
  if (frequency === "DAILY") d.setUTCDate(d.getUTCDate() + count);
  else if (frequency === "WEEKLY") d.setUTCDate(d.getUTCDate() + 7 * count);
  else if (frequency === "YEARLY") d.setUTCFullYear(d.getUTCFullYear() + count);
  else {
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + count);
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(anchorDay, last));
  }
  return d;
};
// How many payments happen from the first payment up to the stop date
const countPayments = (start, stop, frequency, count) => {
  if (!start || !stop) return null;
  const first = new Date(`${start}T00:00:00.000Z`);
  const last = new Date(`${stop}T00:00:00.000Z`);
  if (last < first) return 0;
  const anchor = first.getUTCDate();
  let n = 0;
  for (let d = first; d <= last && n < 1000; d = addStep(d, frequency, count, anchor)) n += 1;
  return n;
};

// Where a schedule is in its life; the table and the sorting both use this
const lifecycle = (item) => {
  const live = item.status === "ACTIVE" || item.status === "PAUSED";
  const startIn = daysFromToday(item.startDate);
  const dueIn = daysFromToday(item.nextDueDate);
  const endIn = item.endDate ? daysFromToday(item.endDate) : null;
  return {
    live,
    startIn,
    dueIn,
    endIn,
    scheduled: item.status === "ACTIVE" && startIn > 0,
    // a payment is only "next" if it falls on or before the stop date
    hasNextPayment: live && (endIn === null || dueIn <= endIn),
  };
};
// Sort group: schedules that will charge soon first, finished ones last
const nextRank = (item) => {
  if (item.status === "ACTIVE" && lifecycle(item).hasNextPayment) return 0;
  if (item.status === "PAUSED") return 1;
  if (item.status === "ACTIVE") return 2; // after the final payment
  if (item.status === "COMPLETED") return 3;
  return 4; // cancelled
};
const byName = (a, b) => a.name.localeCompare(b.name);
const SORTERS = {
  NEXT: (a, b) =>
    nextRank(a) - nextRank(b) ||
    new Date(a.nextDueDate) - new Date(b.nextDueDate) ||
    byName(a, b),
  START: (a, b) => new Date(a.startDate) - new Date(b.startDate) || byName(a, b),
  AMOUNT: (a, b) => Number(b.amount) - Number(a.amount) || byName(a, b),
  NAME: byName,
};

export default function RecurringPage() {
  const { data: user } = useMe();
  const {
    data: recurring = [],
    isLoading,
    isError: recurringError,
    error: recurringQueryError,
  } = useRecurring();
  const create = useCreateRecurring();
  const setStatus = useSetRecurringStatus();
  const continueRecurring = useContinueRecurring();
  const payRecurring = usePayRecurring();
  const generate = useGeneratePaymentNotifications();

  const [form, setForm] = useState(INITIAL_FORM);
  const [continueAnchor, setContinueAnchor] = useState(null);
  const [continueTarget, setContinueTarget] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [scheduleFilter, setScheduleFilter] = useState("ALL");
  const [scheduleSort, setScheduleSort] = useState("NEXT");
  const [expandedSummary, setExpandedSummary] = useState(null);
  const [showAllUpcoming, setShowAllUpcoming] = useState(false);
  const [focusScheduleId, setFocusScheduleId] = useState(null);

  const isOrgAdmin = ["org_admin", "organization_admin"].includes(user?.role);
  const isDepartmentMode = Boolean(user && user.role !== "employee");
  const { data: recipientData } = useRecurringRecipients(isDepartmentMode);
  const { data: expenseCategories = [] } = useCategories("expense");
  const departments = useMemo(() => recipientData?.departments || [], [recipientData?.departments]);
  const categories = expenseCategories.filter((category) => !category.userId);

  const kind = form.kind || (isDepartmentMode ? "SALARY" : "PERSONAL");
  const isPersonal = kind === "PERSONAL";
  const departmentId = isOrgAdmin
    ? form.departmentId || departments[0]?.id || ""
    : departments[0]?.id || "";
  const preferredCategory = kind === "SALARY" ? "Payroll" : "Other";
  const defaultCategory = categories.find(
    (category) => category.name.toLowerCase() === preferredCategory.toLowerCase(),
  );
  const categoryId = form.categoryId || (isPersonal ? "" : defaultCategory?.id || "");
  const employees = (recipientData?.employees || []).filter(
    (employee) => employee.departmentId === departmentId,
  );

  const intervalCount = Math.max(1, Math.floor(Number(form.intervalCount) || 1));
  const stopDate = form.stopMode === "DATE" ? form.endDate : "";
  const paymentCount = countPayments(form.startDate, stopDate, form.frequency, intervalCount);

  const previewText = (() => {
    if (!form.startDate) return "";
    const every = everyLabel(form.frequency, intervalCount).toLowerCase();
    const first = `First payment on ${dateLabel(form.startDate)}, then ${every}.`;
    if (form.stopMode !== "DATE") return `${first} It keeps going until you pause or cancel it.`;
    if (!form.endDate) return `${first} Choose the stop date.`;
    if (paymentCount === 0) return "The stop date is before the first payment.";
    const total =
      Number(form.amount) > 0 ? ` (${currency(Number(form.amount) * paymentCount)} in total)` : "";
    const only = paymentCount === 1 ? " Only one payment will happen before the stop date." : "";
    return `${first} Payments stop after ${dateLabel(form.endDate)}: ${paymentCount} payment${
      paymentCount === 1 ? "" : "s"
    }${total}.${only}`;
  })();
  const previewWarning = form.stopMode === "DATE" && Boolean(form.endDate) && paymentCount <= 1;

  const activeSchedules = useMemo(
    () => recurring.filter((item) => item.status === "ACTIVE").sort(SORTERS.NEXT),
    [recurring],
  );
  const upcoming = useMemo(
    () =>
      activeSchedules
        .filter((item) => lifecycle(item).hasNextPayment)
        .sort((a, b) => new Date(a.nextDueDate) - new Date(b.nextDueDate)),
    [activeSchedules],
  );
  const upcomingToShow = showAllUpcoming ? upcoming : upcoming.slice(0, 3);
  const nextSchedule = upcoming[0];

  const visibleSchedules = useMemo(
    () =>
      recurring
        .filter((item) => scheduleFilter === "ALL" || item.status === scheduleFilter)
        .sort(SORTERS[scheduleSort] || SORTERS.NEXT),
    [recurring, scheduleFilter, scheduleSort],
  );

  useEffect(() => {
    if (!focusScheduleId) return;
    document
      .getElementById(`recurring-schedule-${focusScheduleId}`)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [focusScheduleId, visibleSchedules]);

  const tableHeadings = [
    isDepartmentMode ? "Schedule" : "Service",
    ...(isDepartmentMode ? ["Recipient"] : []),
    "Amount",
    "Repeats",
    "Starts",
    "Next payment",
    "Ends",
    "Status",
    "Actions",
  ];

  const set = (key) => (event) => {
    const value = event.target.type === "checkbox" ? event.target.checked : event.target.value;
    setForm((current) => ({ ...current, [key]: value }));
  };
  const changeKind = (event) =>
    setForm((current) => ({
      ...current,
      kind: event.target.value,
      name: "",
      recipient: "",
      recipientUserId: "",
      categoryId: "",
    }));

  const focusSchedule = (id) => {
    setScheduleFilter("ACTIVE");
    setScheduleSort("NEXT");
    setFocusScheduleId(id);
  };
  const toggleSummary = (summary) =>
    setExpandedSummary((current) => (current === summary ? null : summary));

  const submit = () => {
    const payload = {
      kind,
      amount: form.amount,
      paymentMethod: form.paymentMethod,
      frequency: form.frequency,
      intervalCount,
      startDate: form.startDate,
      endDate: stopDate || null,
      autoPay: form.autoPay,
      reminderDaysBefore: form.reminderDaysBefore,
    };
    if (isPersonal) {
      Object.assign(payload, {
        name: form.name,
        recipient: form.name,
        ...(form.categoryId ? { categoryId: form.categoryId } : {}),
      });
    } else {
      const selectedEmployee = employees.find((employee) => employee.id === form.recipientUserId);
      Object.assign(payload, {
        departmentId,
        categoryId,
        ...(kind === "SALARY"
          ? { recipientUserId: form.recipientUserId, recipient: selectedEmployee?.name || "" }
          : { recipient: form.recipient }),
        ...(isOrgAdmin ? { name: form.name } : {}),
      });
    }
    create.mutate(payload, {
      onSuccess: () => {
        setForm(INITIAL_FORM);
        generate.mutate();
      },
    });
  };

  const continueWith = (duration) => {
    if (!continueTarget) return;
    continueRecurring.mutate(
      { id: continueTarget.id, duration },
      {
        onSuccess: () => {
          setContinueAnchor(null);
          setContinueTarget(null);
        },
      },
    );
  };
  const cancelSchedule = () => {
    if (!cancelTarget) return;
    setStatus.mutate(
      { id: cancelTarget.id, status: "CANCELLED" },
      { onSuccess: () => setCancelTarget(null) },
    );
  };

  const mutationError =
    setStatus.error || continueRecurring.error || generate.error || payRecurring.error;
  const stopOk = form.stopMode !== "DATE" || (form.endDate && form.endDate >= form.startDate);
  const whoOk = isPersonal
    ? form.name.trim()
    : departmentId &&
      categoryId &&
      (kind === "SALARY" ? form.recipientUserId : form.recipient.trim()) &&
      (!isOrgAdmin || form.name.trim());
  const canSubmit =
    !create.isPending && Number(form.amount) > 0 && Boolean(form.startDate) && Boolean(stopOk) && Boolean(whoOk);

  return (
    <Box sx={{ display: "grid", gap: 2.5 }}>
      <Box>
        <Typography variant="h4" fontWeight={700} letterSpacing="-0.03em">
          {isDepartmentMode ? "Recurring payments" : "Your services"}
        </Typography>
        <Typography color="text.secondary" sx={{ mt: 0.5 }}>
          Pick the first payment date and how often it repeats. We take the payment on time and remind
          you before each one.
        </Typography>
      </Box>

      <DueAlertsCard showEmpty />

      {/* Summary cards */}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))" },
          alignItems: "start",
          gap: 1.5,
        }}
      >
        <Paper
          sx={{
            borderRadius: 3,
            overflow: "hidden",
            border: 1,
            borderColor: expandedSummary === "active" ? "primary.main" : "divider",
          }}
        >
          <ButtonBase
            aria-expanded={expandedSummary === "active"}
            onClick={() => toggleSummary("active")}
            sx={{ width: "100%", p: 2, textAlign: "left", justifyContent: "flex-start" }}
          >
            <Chip icon={<AutorenewRounded />} label={activeSchedules.length} color="primary" sx={{ mr: 1.5 }} />
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Typography variant="body2" color="text.secondary">Active services</Typography>
              <Typography fontWeight={700}>
                {activeSchedules.length ? "See each service at a glance" : "No active services"}
              </Typography>
            </Box>
            <ExpandMoreRounded
              sx={{
                ml: 1,
                transform: expandedSummary === "active" ? "rotate(180deg)" : "none",
                transition: "transform 180ms ease",
              }}
            />
          </ButtonBase>
          <Collapse in={expandedSummary === "active"} unmountOnExit>
            <Box sx={{ px: 2, pb: 2 }}>
              <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                {activeSchedules.map((item) => {
                  const life = lifecycle(item);
                  return (
                    <ButtonBase
                      key={item.id}
                      onClick={() => focusSchedule(item.id)}
                      sx={{ borderRadius: 2, textAlign: "left" }}
                    >
                      <Paper
                        variant="outlined"
                        sx={{
                          px: 1.25,
                          py: 0.8,
                          borderRadius: 2,
                          "&:hover": { borderColor: "primary.main", bgcolor: "action.hover" },
                        }}
                      >
                        <Typography variant="body2" fontWeight={700} noWrap>{item.name}</Typography>
                        <Typography variant="caption" color="text.secondary">
                          {life.hasNextPayment ? remainingLabel(life.dueIn) : "No more payments"}
                        </Typography>
                      </Paper>
                    </ButtonBase>
                  );
                })}
              </Stack>
            </Box>
          </Collapse>
        </Paper>

        <Paper
          sx={{
            borderRadius: 3,
            overflow: "hidden",
            border: 1,
            borderColor: expandedSummary === "due" ? "info.main" : "divider",
          }}
        >
          <ButtonBase
            aria-expanded={expandedSummary === "due"}
            onClick={() => toggleSummary("due")}
            sx={{ width: "100%", p: 2, textAlign: "left", justifyContent: "flex-start" }}
          >
            <Chip
              icon={<ScheduleRounded />}
              label={nextSchedule ? remainingLabel(daysFromToday(nextSchedule.nextDueDate)) : "—"}
              color="info"
              sx={{ mr: 1.5 }}
            />
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Typography variant="body2" color="text.secondary">Next payment</Typography>
              <Typography fontWeight={700} noWrap>
                {nextSchedule
                  ? `${nextSchedule.name} · ${dateLabel(nextSchedule.nextDueDate)}`
                  : "No payments coming up"}
              </Typography>
            </Box>
            <ExpandMoreRounded
              sx={{
                ml: 1,
                transform: expandedSummary === "due" ? "rotate(180deg)" : "none",
                transition: "transform 180ms ease",
              }}
            />
          </ButtonBase>
          <Collapse in={expandedSummary === "due"} unmountOnExit>
            <Box sx={{ px: 2, pb: 2 }}>
              <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 1 }}>
                Coming up, soonest first
              </Typography>
              <Stack spacing={0.75}>
                {upcomingToShow.map((item) => (
                  <ButtonBase
                    key={item.id}
                    onClick={() => focusSchedule(item.id)}
                    sx={{ width: "100%", borderRadius: 2, textAlign: "left" }}
                  >
                    <Paper
                      variant="outlined"
                      sx={{
                        width: "100%",
                        px: 1.25,
                        py: 1,
                        borderRadius: 2,
                        "&:hover": { borderColor: "info.main", bgcolor: "action.hover" },
                      }}
                    >
                      <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                        <Box sx={{ minWidth: 0 }}>
                          <Typography variant="body2" fontWeight={700} sx={{ overflowWrap: "anywhere" }}>
                            {item.name}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            {dateLabel(item.nextDueDate)} · {remainingLabel(daysFromToday(item.nextDueDate))}
                          </Typography>
                        </Box>
                        <Typography variant="body2" fontWeight={700} whiteSpace="nowrap">
                          {currency(item.amount)}
                        </Typography>
                      </Stack>
                    </Paper>
                  </ButtonBase>
                ))}
                {upcoming.length > 3 && (
                  <Button
                    size="small"
                    onClick={() => setShowAllUpcoming((shown) => !shown)}
                    sx={{ alignSelf: "flex-start", textTransform: "none", fontWeight: 700 }}
                  >
                    {showAllUpcoming ? "Show fewer" : `Show ${upcoming.length - 3} more`}
                  </Button>
                )}
                {!upcoming.length && (
                  <Typography variant="body2" color="text.secondary">
                    Nothing is scheduled to be paid.
                  </Typography>
                )}
              </Stack>
            </Box>
          </Collapse>
        </Paper>
      </Box>

      {/* Create form */}
      <Paper sx={{ p: { xs: 1.5, md: 2 }, borderRadius: 3 }}>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          justifyContent="space-between"
          alignItems={{ xs: "stretch", sm: "flex-start" }}
          spacing={1}
          sx={{ mb: 1.5 }}
        >
          <Box>
            <Typography variant="h6" fontWeight={700}>Schedule a payment</Typography>
            <Typography variant="body2" color="text.secondary">
              {isPersonal
                ? "Charged to your own wallet."
                : "Charged to the department wallet and your budget category."}
            </Typography>
          </Box>
          {isDepartmentMode && !isPersonal && (
            <Chip icon={<PaymentsRounded />} label="Department-funded" color="primary" variant="outlined" />
          )}
        </Stack>

        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: {
              xs: "1fr",
              sm: "repeat(2, minmax(0, 1fr))",
              lg: "repeat(3, minmax(0, 1fr))",
              xl: "repeat(4, minmax(0, 1fr))",
            },
            gap: 1,
          }}
        >
          {isDepartmentMode && (
            <TextField size="small" select label="Payment type" value={kind} onChange={changeKind}>
              <MenuItem value="SALARY">Employee salary</MenuItem>
              <MenuItem value="DEPARTMENTAL">Department expense</MenuItem>
              <MenuItem value="PERSONAL">My own subscription</MenuItem>
            </TextField>
          )}

          {isOrgAdmin && !isPersonal && (
            <TextField
              size="small"
              select
              label="Department"
              value={departmentId}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  departmentId: event.target.value,
                  recipientUserId: "",
                }))
              }
              disabled={!departments.length}
            >
              {departments.map((department) => (
                <MenuItem key={department.id} value={department.id}>
                  {department.name} · {department.wallet?.name || "No wallet"}
                </MenuItem>
              ))}
            </TextField>
          )}

          {isPersonal && (
            <>
              <TextField
                size="small"
                label="Service"
                placeholder="e.g. Netflix or Amazon Prime"
                value={form.name}
                onChange={set("name")}
              />
              <TextField
                size="small"
                select
                label="Category (optional)"
                value={form.categoryId}
                onChange={set("categoryId")}
                helperText="Used by your budgets and spending analysis."
              >
                <MenuItem value="">None</MenuItem>
                {categories.map((category) => (
                  <MenuItem key={category.id} value={category.id}>{category.name}</MenuItem>
                ))}
              </TextField>
            </>
          )}

          {!isPersonal && kind === "SALARY" && (
            <TextField
              size="small"
              select
              label="Employee"
              value={form.recipientUserId}
              onChange={set("recipientUserId")}
              disabled={!employees.length}
              helperText={
                employees.length ? "Salary goes to the employee's wallet." : "No employees in this department."
              }
            >
              {employees.map((employee) => (
                <MenuItem key={employee.id} value={employee.id}>{employee.name}</MenuItem>
              ))}
            </TextField>
          )}
          {!isPersonal && kind === "DEPARTMENTAL" && (
            <TextField
              size="small"
              label="Vendor or recipient"
              placeholder="e.g. Office supplies"
              value={form.recipient}
              onChange={set("recipient")}
            />
          )}
          {!isPersonal && isOrgAdmin && (
            <TextField
              size="small"
              label="Schedule name"
              placeholder="e.g. Engineering monthly payroll"
              value={form.name}
              onChange={set("name")}
            />
          )}
          {!isPersonal && (
            <TextField
              size="small"
              select
              label="Budget category"
              value={categoryId}
              onChange={set("categoryId")}
              disabled={!categories.length}
            >
              {categories.map((category) => (
                <MenuItem key={category.id} value={category.id}>{category.name}</MenuItem>
              ))}
            </TextField>
          )}

          <TextField
            size="small"
            label="Amount (BDT)"
            type="number"
            value={form.amount}
            onChange={set("amount")}
            inputProps={{ min: 0.01, step: 0.01 }}
          />
          <TextField
            size="small"
            select
            label="Payment method"
            value={form.paymentMethod}
            onChange={set("paymentMethod")}
          >
            {METHODS.map((method) => (
              <MenuItem key={method} value={method}>{method}</MenuItem>
            ))}
          </TextField>

          <TextField
            size="small"
            label="First payment date"
            type="date"
            slotProps={{ inputLabel: { shrink: true } }}
            inputProps={{ min: todayInput() }}
            value={form.startDate}
            onChange={set("startDate")}
            helperText="The service starts and the first payment is taken on this day."
          />
          <Stack direction="row" spacing={1}>
            <TextField
              size="small"
              label="Repeat every"
              type="number"
              value={form.intervalCount}
              onChange={set("intervalCount")}
              inputProps={{ min: 1, max: 365, step: 1 }}
              sx={{ width: 120 }}
            />
            <TextField
              size="small"
              select
              label="Unit"
              value={form.frequency}
              onChange={set("frequency")}
              sx={{ flex: 1 }}
            >
              {UNITS.map((unit) => (
                <MenuItem key={unit.value} value={unit.value}>
                  {intervalCount === 1 ? unit.one : unit.many}
                </MenuItem>
              ))}
            </TextField>
          </Stack>

          <TextField size="small" select label="Stop" value={form.stopMode} onChange={set("stopMode")}>
            <MenuItem value="NEVER">Never (until I stop it)</MenuItem>
            <MenuItem value="DATE">On a date</MenuItem>
          </TextField>
          {form.stopMode === "DATE" && (
            <TextField
              size="small"
              label="Stop date"
              type="date"
              slotProps={{ inputLabel: { shrink: true } }}
              inputProps={{ min: form.startDate || todayInput() }}
              value={form.endDate}
              onChange={set("endDate")}
              helperText="The last day a payment can be taken."
            />
          )}

          <TextField
            size="small"
            label="Remind me (days before)"
            type="number"
            value={form.reminderDaysBefore}
            onChange={set("reminderDaysBefore")}
            inputProps={{ min: 0, max: 30, step: 1 }}
            helperText="One reminder before each payment and before the stop date."
          />
          <FormControlLabel
            control={<Switch size="small" checked={form.autoPay} onChange={set("autoPay")} />}
            label={isPersonal ? "Charge my wallet automatically" : "Pay automatically from department wallet"}
            sx={{ alignSelf: "center" }}
          />
          <Button
            variant="contained"
            onClick={submit}
            disabled={!canSubmit}
            sx={{ minHeight: 42, borderRadius: 2 }}
          >
            {create.isPending ? "Scheduling…" : "Schedule payment"}
          </Button>
        </Box>

        {previewText && (
          <Alert severity={previewWarning ? "warning" : "info"} sx={{ mt: 1.5 }}>
            {previewText}
          </Alert>
        )}
        {create.isError && (
          <Alert severity="error" sx={{ mt: 1.5 }}>
            {create.error?.response?.data?.message || create.error?.message}
          </Alert>
        )}
        {mutationError && (
          <Alert severity="error" sx={{ mt: 1.5 }}>
            {mutationError?.response?.data?.message || mutationError?.message}
          </Alert>
        )}
        {recurringError && (
          <Alert severity="error" sx={{ mt: 1.5 }}>
            Could not load schedules:{" "}
            {recurringQueryError?.response?.data?.message || recurringQueryError?.message}
          </Alert>
        )}
      </Paper>

      {/* Table */}
      <Paper sx={{ borderRadius: 3, overflow: "hidden" }}>
        <Box
          sx={{
            p: 2.5,
            borderBottom: 1,
            borderColor: "divider",
            display: "flex",
            justifyContent: "space-between",
            alignItems: { xs: "stretch", md: "center" },
            flexDirection: { xs: "column", md: "row" },
            gap: 1.5,
          }}
        >
          <Box>
            <Typography variant="h6" fontWeight={700}>
              {isDepartmentMode ? "Scheduled payments" : "Your services"}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Next payment shows when money leaves next. Ends shows the stop date.
            </Typography>
          </Box>
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            <TextField
              select
              size="small"
              label="Show"
              value={scheduleFilter}
              onChange={(event) => setScheduleFilter(event.target.value)}
              sx={{ minWidth: 140 }}
            >
              <MenuItem value="ALL">All</MenuItem>
              <MenuItem value="ACTIVE">Active</MenuItem>
              <MenuItem value="PAUSED">Paused</MenuItem>
              <MenuItem value="COMPLETED">Completed</MenuItem>
              <MenuItem value="CANCELLED">Cancelled</MenuItem>
            </TextField>
            <TextField
              select
              size="small"
              label="Sort by"
              value={scheduleSort}
              onChange={(event) => setScheduleSort(event.target.value)}
              sx={{ minWidth: 220 }}
            >
              <MenuItem value="NEXT">Next payment (soonest first)</MenuItem>
              <MenuItem value="START">Start date (earliest first)</MenuItem>
              <MenuItem value="AMOUNT">Amount (highest first)</MenuItem>
              <MenuItem value="NAME">Name (A to Z)</MenuItem>
            </TextField>
          </Stack>
        </Box>

        <TableContainer sx={{ overflowX: "auto" }}>
          <Table size="medium" sx={{ minWidth: isDepartmentMode ? 1150 : 1000 }}>
            <TableHead>
              <TableRow sx={{ bgcolor: "action.hover" }}>
                {tableHeadings.map((heading) => (
                  <TableCell key={heading} sx={{ fontWeight: 700, whiteSpace: "nowrap" }}>
                    {heading}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {isLoading && (
                <TableRow>
                  <TableCell colSpan={tableHeadings.length}>Loading…</TableCell>
                </TableRow>
              )}
              {!isLoading && !recurring.length && (
                <TableRow>
                  <TableCell colSpan={tableHeadings.length}>
                    <Box sx={{ py: 3, textAlign: "center" }}>
                      <Typography fontWeight={600}>Nothing scheduled yet</Typography>
                      <Typography variant="body2" color="text.secondary">
                        Add a payment above and it will show up here.
                      </Typography>
                    </Box>
                  </TableCell>
                </TableRow>
              )}
              {!isLoading && recurring.length > 0 && !visibleSchedules.length && (
                <TableRow>
                  <TableCell colSpan={tableHeadings.length}>
                    <Box sx={{ py: 3, textAlign: "center" }}>
                      <Typography fontWeight={600}>
                        No {scheduleFilter.toLowerCase()} payments
                      </Typography>
                    </Box>
                  </TableCell>
                </TableRow>
              )}

              {visibleSchedules.map((item) => {
                const life = lifecycle(item);
                const reminder = item.reminderDaysBefore;
                return (
                  <TableRow
                    key={item.id}
                    id={`recurring-schedule-${item.id}`}
                    hover
                    selected={focusScheduleId === item.id}
                  >
                    <TableCell>
                      <Typography variant="body2" fontWeight={700}>{item.name}</Typography>
                      {isDepartmentMode && item.kind !== "PERSONAL" && (
                        <Typography variant="caption" color="text.secondary" display="block">
                          {item.department?.name} · {item.category?.name}
                        </Typography>
                      )}
                      <Typography variant="caption" color="text.secondary" display="block">
                        Reminder {reminder} {reminder === 1 ? "day" : "days"} before
                      </Typography>
                    </TableCell>

                    {isDepartmentMode && (
                      <TableCell>
                        <Typography variant="body2">{item.recipientUser?.name || item.recipient}</Typography>
                        {item.kind === "SALARY" && (
                          <Typography variant="caption" color="text.secondary">Salary</Typography>
                        )}
                        {isOrgAdmin && item.user && (
                          <Typography variant="caption" color="text.secondary" display="block">
                            Scheduled by {item.user.name}
                          </Typography>
                        )}
                      </TableCell>
                    )}

                    <TableCell sx={{ fontWeight: 700, whiteSpace: "nowrap" }}>{currency(item.amount)}</TableCell>

                    <TableCell>
                      <Typography variant="body2">
                        {everyLabel(item.frequency, item.intervalCount || 1)}
                      </Typography>
                      {!item.autoPay && (
                        <Chip size="small" color="warning" variant="outlined" label="Manual pay" sx={{ mt: 0.5 }} />
                      )}
                    </TableCell>

                    <TableCell>
                      <Typography variant="body2">{dateLabel(item.startDate)}</Typography>
                      {life.scheduled && (
                        <Typography variant="caption" color="info.main" fontWeight={700}>
                          Starts in {pluralDays(life.startIn)}
                        </Typography>
                      )}
                    </TableCell>

                    <TableCell>
                      {item.status === "PAUSED" ? (
                        <Typography variant="body2" color="text.secondary">Paused</Typography>
                      ) : item.status === "ACTIVE" && life.hasNextPayment ? (
                        <Chip
                          size="small"
                          label={`${dateLabel(item.nextDueDate)} · ${remainingLabel(life.dueIn)}`}
                          color={life.dueIn < 0 ? "error" : life.dueIn <= reminder ? "warning" : "info"}
                          variant={life.dueIn <= reminder ? "filled" : "outlined"}
                          sx={{ fontWeight: 700 }}
                        />
                      ) : item.status === "ACTIVE" ? (
                        <Typography variant="body2" color="text.secondary">No more payments</Typography>
                      ) : (
                        "—"
                      )}
                    </TableCell>

                    <TableCell>
                      {item.endDate ? (
                        <>
                          <Typography variant="body2">{dateLabel(item.endDate)}</Typography>
                          {life.live && (
                            <Typography
                              variant="caption"
                              color={life.endIn >= 0 && life.endIn <= reminder ? "warning.main" : "text.secondary"}
                            >
                              {life.endIn < 0
                                ? "Ended"
                                : life.endIn === 0
                                  ? "Ends today"
                                  : `${pluralDays(life.endIn)} left`}
                            </Typography>
                          )}
                        </>
                      ) : (
                        "Never"
                      )}
                    </TableCell>

                    <TableCell>
                      <Chip
                        size="small"
                        color={life.scheduled ? "info" : STATUS_COLOR[item.status] || "default"}
                        label={life.scheduled ? "SCHEDULED" : item.status}
                      />
                    </TableCell>

                    <TableCell sx={{ minWidth: 300 }}>
                      <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap alignItems="center">
                        {(item.status === "COMPLETED" ||
                          (item.endDate && ["ACTIVE", "PAUSED"].includes(item.status))) && (
                          <Button
                            size="small"
                            variant="outlined"
                            startIcon={<AutorenewRounded fontSize="small" />}
                            onClick={(event) => {
                              setContinueTarget(item);
                              setContinueAnchor(event.currentTarget);
                            }}
                            sx={{ borderRadius: 999, textTransform: "none", fontWeight: 600 }}
                          >
                            {item.status === "COMPLETED" ? "Continue" : "Extend"}
                          </Button>
                        )}
                        {item.status === "ACTIVE" && !item.autoPay && life.hasNextPayment && life.dueIn <= 0 && (
                          <Button
                            size="small"
                            variant="contained"
                            onClick={() => payRecurring.mutate(item.id)}
                            disabled={payRecurring.isPending}
                            sx={{ borderRadius: 999, textTransform: "none", fontWeight: 600 }}
                          >
                            Mark paid
                          </Button>
                        )}
                        {item.status === "ACTIVE" && (
                          <Button
                            size="small"
                            variant="outlined"
                            color="warning"
                            startIcon={<PauseRounded fontSize="small" />}
                            onClick={() => setStatus.mutate({ id: item.id, status: "PAUSED" })}
                            sx={{ borderRadius: 999, textTransform: "none", fontWeight: 600 }}
                          >
                            Pause
                          </Button>
                        )}
                        {item.status === "PAUSED" && (
                          <Button
                            size="small"
                            variant="outlined"
                            color="success"
                            startIcon={<PlayArrowRounded fontSize="small" />}
                            onClick={() => setStatus.mutate({ id: item.id, status: "ACTIVE" })}
                            sx={{ borderRadius: 999, textTransform: "none", fontWeight: 600 }}
                          >
                            Resume
                          </Button>
                        )}
                        {["ACTIVE", "PAUSED", "COMPLETED"].includes(item.status) && (
                          <Button
                            size="small"
                            variant="outlined"
                            color="error"
                            startIcon={<CancelRounded fontSize="small" />}
                            onClick={() => setCancelTarget(item)}
                            sx={{ borderRadius: 999, textTransform: "none", fontWeight: 600 }}
                          >
                            Cancel
                          </Button>
                        )}
                      </Stack>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      <Menu
        anchorEl={continueAnchor}
        open={Boolean(continueAnchor)}
        onClose={() => {
          setContinueAnchor(null);
          setContinueTarget(null);
        }}
      >
        <MenuItem onClick={() => continueWith(1)}>Continue for 1 month</MenuItem>
        <MenuItem onClick={() => continueWith(12)}>Continue for 12 months</MenuItem>
        <MenuItem onClick={() => continueWith("INDEFINITE")}>Continue with no stop date</MenuItem>
      </Menu>

      <Dialog open={Boolean(cancelTarget)} onClose={() => setCancelTarget(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Cancel this payment schedule?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            Future payments for {cancelTarget?.name} will stop. This won’t reverse payments already made.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCancelTarget(null)}>Keep schedule</Button>
          <Button color="error" variant="contained" onClick={cancelSchedule} disabled={setStatus.isPending}>
            Cancel schedule
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}