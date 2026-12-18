import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  ButtonBase,
  Chip,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  FormControlLabel,
  Menu,
  MenuItem,
  Paper,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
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
const FREQUENCIES = ["DAILY", "WEEKLY", "MONTHLY", "YEARLY"];
const DAY = 24 * 60 * 60 * 1000;
const INITIAL_FORM = {
  name: "",
  recipient: "",
  recipientUserId: "",
  amount: "",
  paymentMethod: "CARD",
  frequency: "MONTHLY",
  startDate: "",
  endDate: "",
  duration: "INDEFINITE",
  autoPay: true,
  reminderDaysBefore: 7,
  kind: "SALARY",
  departmentId: "",
  categoryId: "",
};

const dateLabel = (value) =>
  new Date(value).toLocaleDateString(undefined, { timeZone: "UTC" });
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
const daysFromToday = (value) => {
  const date = new Date(value);
  const dueDay = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  const todayDay = scheduleDay(new Date());
  return Math.round((dueDay - todayDay) / DAY);
};

const todayInput = () => new Date(scheduleDay(new Date())).toISOString().slice(0, 10);

const remainingLabel = (days) => {
  if (days === 0) return "Due today";
  if (days > 0) return `Due in ${days} day${days === 1 ? "" : "s"}`;
  return `Overdue by ${Math.abs(days)} day${days === -1 ? "" : "s"}`;
};
const durationRemainingLabel = (endDate) => {
  if (!endDate) return "Ongoing";
  const days = daysFromToday(endDate);
  if (days < 0) return `Ended ${Math.abs(days)} day${days === -1 ? "" : "s"} ago`;
  if (days === 0) return "Ends today";
  return `${days} day${days === 1 ? "" : "s"} left`;
};

//Bhor 6 ta
const pluralDays = (n) => `${n} day${n === 1 ? "" : "s"}`;

// Where a schedule is in its life, used by the table and the sorting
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
    notStarted: item.status === "ACTIVE" && startIn > 0,
    // A payment is only "next" if it falls on or before the service end date
    hasNextPayment: live && (endIn === null || dueIn <= endIn),
  };
};

const addMonthsToDateInput = (value, months) => {
  if (!value) return "";
  const date = new Date(`${value}T00:00:00.000Z`);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, lastDay) - 1);
  return date.toISOString().slice(0, 10);
};
const statusColor = {
  ACTIVE: "success",
  PAUSED: "warning",
  CANCELLED: "error",
  COMPLETED: "default",
};
const currency = (amount) =>
  new Intl.NumberFormat("en-BD", {
    style: "currency",
    currency: "BDT",
    maximumFractionDigits: 2,
  }).format(Number(amount) || 0);

export default function RecurringPage() {
  const { data: user } = useMe();
  const { data: recurring = [], isLoading, isError: recurringError, error: recurringQueryError } = useRecurring();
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
  const [scheduleSort, setScheduleSort] = useState("STATUS");
  const [expandedSummary, setExpandedSummary] = useState(null);
  const [showAllDueSchedules, setShowAllDueSchedules] = useState(false);
  const [focusScheduleId, setFocusScheduleId] = useState(null);

  const isOrgAdmin = ["org_admin", "organization_admin"].includes(user?.role);
  const isDepartmentMode = Boolean(user && user.role !== "employee");
  const { data: recipientData } = useRecurringRecipients(isDepartmentMode);
  // const { data: expenseCategories = [] } = useCategories(
  //   isDepartmentMode ? "expense" : undefined,
  // );
  const { data: expenseCategories = [] } = useCategories("expense");
  const departments = useMemo(
    () => recipientData?.departments || [],
    [recipientData?.departments],
  );
  const globalExpenseCategories = expenseCategories.filter((category) => !category.userId);
  const departmentId = isOrgAdmin
    ? form.departmentId || departments[0]?.id || ""
    : departments[0]?.id || "";
  const preferredCategoryName = form.kind === "SALARY" ? "Payroll" : "Other";
  const defaultCategory = globalExpenseCategories.find(
    (category) => category.name.toLowerCase() === preferredCategoryName.toLowerCase(),
  );
  const categoryId = form.categoryId || defaultCategory?.id || "";
  const employees = (recipientData?.employees || []).filter(
    (employee) => employee.departmentId === departmentId,
  );
  const activeSchedules = useMemo(
    () => recurring.filter((item) => item.status === "ACTIVE"),
    [recurring],
  );
  const activeSchedulesByDue = useMemo(
    () =>
      activeSchedules
        .slice()
        .sort((a, b) => new Date(a.nextDueDate) - new Date(b.nextDueDate)),
    [activeSchedules],
  );
  const dueSchedulesToShow = showAllDueSchedules
    ? activeSchedulesByDue
    : activeSchedulesByDue.slice(0, 3);
  const nextSchedule = activeSchedulesByDue[0];
  const visibleSchedules = useMemo(() => {
    const filtered = recurring.filter(
      (item) => scheduleFilter === "ALL" || item.status === scheduleFilter,
    );
    // return filtered.sort((a, b) => {
    //   if (scheduleSort === "START_DATE") {
    //     return new Date(a.startDate) - new Date(b.startDate);
    //   }
    //   const statusPriority = { ACTIVE: 0, PAUSED: 1, COMPLETED: 2, CANCELLED: 3 };
    //   if (scheduleSort === "DUE_DATE") {
    //     return (
    //       statusPriority[a.status] - statusPriority[b.status] ||
    //       new Date(a.nextDueDate) - new Date(b.nextDueDate)
    //     );
    //   }
    //   return (
    //     statusPriority[a.status] - statusPriority[b.status] ||
    //     new Date(a.nextDueDate) - new Date(b.nextDueDate)
    //   );
    // });
    const rank = { ACTIVE: 0, PAUSED: 1, COMPLETED: 2, CANCELLED: 3 };
    const nextTime = (item) =>
      lifecycle(item).hasNextPayment
        ? new Date(item.nextDueDate).getTime()
        : Number.MAX_SAFE_INTEGER;
    return filtered.sort((a, b) => {
      if (scheduleSort === "START_DATE") return new Date(a.startDate) - new Date(b.startDate);
      if (scheduleSort === "DUE_DATE") return nextTime(a) - nextTime(b);
      return rank[a.status] - rank[b.status] || nextTime(a) - nextTime(b);
    });
  }, [recurring, scheduleFilter, scheduleSort]);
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
    "Frequency",
    "Starts",
    "Next payment",
    "Time left",
    "Service ends",
    "Reminder",
    "Status",
    "Actions",
  ];

  const set = (key) => (event) => {
    const value = event.target.type === "checkbox"
      ? event.target.checked
      : event.target.value;
    setForm((current) => ({ ...current, [key]: value }));
  };

  const focusSchedule = (id) => {
    setScheduleFilter("ACTIVE");
    setScheduleSort("DUE_DATE");
    setFocusScheduleId(id);
  };

  const toggleSummary = (summary) => {
    setExpandedSummary((current) => current === summary ? null : summary);
  };

  const recurringHeading = isDepartmentMode
    ? "Department recurring payments"
    : "Your services";

  const endDateForSubmission = () => {
    if (form.duration === "INDEFINITE") return null;
    if (form.duration === "CUSTOM") return form.endDate || null;
    return addMonthsToDateInput(form.startDate, Number(form.duration));
  };

  const submit = () => {
    const payload = {
      amount: form.amount,
      paymentMethod: form.paymentMethod,
      frequency: form.frequency,
      startDate: form.startDate,
      endDate: endDateForSubmission(),
      autoPay: form.autoPay,
      reminderDaysBefore: form.reminderDaysBefore,
    };

    if (isDepartmentMode) {
      const selectedEmployee = employees.find(
        (employee) => employee.id === form.recipientUserId,
      );
      Object.assign(payload, {
        kind: form.kind,
        departmentId,
        categoryId,
        ...(form.kind === "SALARY"
          ? {
              recipientUserId: form.recipientUserId,
              recipient: selectedEmployee?.name || "",
            }
          : { recipient: form.recipient }),
        ...(isOrgAdmin ? { name: form.name } : {}),
      });
    } else {
      // Object.assign(payload, {
      //   kind: "PERSONAL",
      //   name: form.name,
      //   recipient: form.name,
      // });
      Object.assign(payload, {
        kind: "PERSONAL",
        name: form.name,
        recipient: form.name,
        ...(form.categoryId ? { categoryId: form.categoryId } : {}),
      });
    }

    create.mutate(payload, {
      onSuccess: () => {
        setForm({ ...INITIAL_FORM, kind: isDepartmentMode ? "SALARY" : "PERSONAL" });
        generate.mutate();
      },
    });
  };

  const changeKind = (event) => {
    const kind = event.target.value;
    const preferredName = kind === "SALARY" ? "Payroll" : "Other";
    const category = globalExpenseCategories.find(
      (item) => item.name.toLowerCase() === preferredName.toLowerCase(),
    );
    setForm((current) => ({
      ...current,
      kind,
      recipient: "",
      recipientUserId: "",
      categoryId: category?.id || current.categoryId,
    }));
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

  const mutationError = create.error || setStatus.error || continueRecurring.error || generate.error || payRecurring.error

  const canSubmit = !create.isPending &&
    Boolean(form.amount && form.startDate) &&
    (isDepartmentMode
      ? Boolean(
          departmentId &&
            categoryId &&
            (form.kind === "SALARY" ? form.recipientUserId : form.recipient) &&
            (!isOrgAdmin || form.name),
        )
      : Boolean(form.name.trim()));

  return (
    <Box sx={{ display: "grid", gap: 2.5 }}>
      <Box>
        <Typography variant="h4" fontWeight={700} letterSpacing="-0.03em">
          {recurringHeading}
        </Typography>
        <Typography color="text.secondary" sx={{ mt: 0.5 }}>
          {isDepartmentMode
            ? "Schedule salary payments and recurring department expenses."
            : "You get an alert before each payment, based on the reminder days you set."}
        </Typography>
      </Box>

      <DueAlertsCard showEmpty />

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
            <Chip
              icon={<AutorenewRounded />}
              label={activeSchedules.length}
              color="primary"
              sx={{ mr: 1.5 }}
            />
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Typography variant="body2" color="text.secondary">Active schedules</Typography>
              <Typography fontWeight={700}>
                {activeSchedules.length
                  ? "View each service and its next due date"
                  : "No active services"}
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
              {activeSchedulesByDue.length ? (
                <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                  {activeSchedulesByDue.map((item) => (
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
                        <Typography variant="body2" fontWeight={700} noWrap>
                          {item.name}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {remainingLabel(daysFromToday(item.nextDueDate))}
                        </Typography>
                      </Paper>
                    </ButtonBase>
                  ))}
                </Stack>
              ) : (
                <Typography variant="body2" color="text.secondary">
                  Active services will appear here.
                </Typography>
              )}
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
              label={
                nextSchedule
                  ? remainingLabel(daysFromToday(nextSchedule.nextDueDate))
                  : "—"
              }
              color="info"
              sx={{ mr: 1.5 }}
            />
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Typography variant="body2" color="text.secondary">Next payment</Typography>
              <Typography fontWeight={700} noWrap>
                {nextSchedule
                  ? `${nextSchedule.name} · ${dateLabel(nextSchedule.nextDueDate)}`
                  : "No active payments"}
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
                Other active payments, ordered by closest due date
              </Typography>
              {activeSchedulesByDue.length ? (
                <Stack spacing={0.75}>
                  {dueSchedulesToShow.map((item, index) => (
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
                        <Stack
                          direction={{ xs: "column", sm: "row" }}
                          alignItems={{ xs: "stretch", sm: "center" }}
                          justifyContent="space-between"
                          spacing={1}
                        >
                          <Box sx={{ minWidth: 0 }}>
                            <Stack direction="row" alignItems="center" spacing={0.75} useFlexGap flexWrap="wrap">
                              <Typography variant="body2" fontWeight={700} sx={{ overflowWrap: "anywhere" }}>
                                {item.name}
                              </Typography>
                              {index === 0 && (
                                <Chip size="small" color="info" label="Next" />
                              )}
                            </Stack>
                            <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                              <Typography variant="caption" color="text.secondary">
                                Due {dateLabel(item.nextDueDate)}
                              </Typography>
                              <Typography variant="caption" color="text.secondary">
                                {remainingLabel(daysFromToday(item.nextDueDate))}
                              </Typography>
                              <Typography variant="caption" color="text.secondary">
                                {item.endDate
                                  ? `Ends ${dateLabel(item.endDate)}`
                                  : "Ongoing"}
                              </Typography>
                            </Stack>
                          </Box>
                          <Typography
                            variant="body2"
                            fontWeight={700}
                            whiteSpace="nowrap"
                            textAlign="right"
                            sx={{ flexShrink: 0, minWidth: { sm: 105 } }}
                          >
                            {currency(item.amount)}
                          </Typography>
                        </Stack>
                      </Paper>
                    </ButtonBase>
                  ))}
                  {activeSchedulesByDue.length > 3 && (
                    <Button
                      size="small"
                      onClick={() => setShowAllDueSchedules((shown) => !shown)}
                      sx={{ alignSelf: "flex-start", textTransform: "none", fontWeight: 700 }}
                    >
                      {showAllDueSchedules
                        ? "Show fewer"
                        : `Show ${activeSchedulesByDue.length - 3} more`}
                    </Button>
                  )}
                </Stack>
              ) : (
                <Typography variant="body2" color="text.secondary">
                  No active payment deadlines right now.
                </Typography>
              )}
            </Box>
          </Collapse>
        </Paper>
      </Box>

      <Paper sx={{ p: { xs: 1.5, md: 2 }, borderRadius: 3 }}>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          justifyContent="space-between"
          alignItems={{ xs: "stretch", sm: "flex-start" }}
          spacing={1}
          sx={{ mb: 1.5 }}
        >
          <Box>
            <Typography variant="h6" fontWeight={700}>
              {isDepartmentMode ? "Create a department schedule" : "Schedule a payment"}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {isDepartmentMode
                ? "Department payments use the selected department wallet and expense category."
                  : "Manage your service, payment dates, and renewal reminders."}
            </Typography>
          </Box>
          {isDepartmentMode && (
            <Chip
              icon={<PaymentsRounded />}
              label="Department-funded"
              color="primary"
              variant="outlined"
            />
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
          {isDepartmentMode ? (
            <>
              {isOrgAdmin && (
                <TextField
                  size="small"
                  select
                  label="Department"
                  value={departmentId}
                  onChange={(event) => setForm((current) => ({
                    ...current,
                    departmentId: event.target.value,
                    recipientUserId: "",
                  }))}
                  disabled={!departments.length}
                >
                  {departments.map((department) => (
                    <MenuItem key={department.id} value={department.id}>
                      {department.name} · {department.wallet?.name || "No wallet"}
                    </MenuItem>
                  ))}
                </TextField>
              )}
              <TextField
                size="small"
                select
                label="Payment type"
                value={form.kind}
                onChange={changeKind}
              >
                <MenuItem value="SALARY">Employee salary</MenuItem>
                <MenuItem value="DEPARTMENTAL">Department expense</MenuItem>
              </TextField>
              {form.kind === "SALARY" ? (
                <TextField
                  size="small"
                  select
                  label="Employee"
                  value={form.recipientUserId}
                  onChange={set("recipientUserId")}
                  disabled={!employees.length}
                  helperText={employees.length ? "Salary is credited to the employee’s account." : "No employees found in this department."}
                >
                  {employees.map((employee) => (
                    <MenuItem key={employee.id} value={employee.id}>
                      {employee.name} · {employee.departmentName}
                    </MenuItem>
                  ))}
                </TextField>
              ) : (
                <TextField
                  size="small"
                  label="Vendor or recipient"
                  placeholder="e.g. Office supplies"
                  value={form.recipient}
                  onChange={set("recipient")}
                />
              )}
              {isOrgAdmin && (
                <TextField
                  size="small"
                  label="Schedule name"
                  placeholder="e.g. Engineering monthly payroll"
                  value={form.name}
                  onChange={set("name")}
                />
              )}
              <TextField
                size="small"
                select
                label="Budget category"
                value={categoryId}
                onChange={set("categoryId")}
                disabled={!globalExpenseCategories.length}
              >
                {globalExpenseCategories.map((category) => (
                  <MenuItem key={category.id} value={category.id}>{category.name}</MenuItem>
                ))}
              </TextField>
            </>
          ) : (
            // <TextField
            //   size="small"
            //   label="Service"
            //   placeholder="e.g. Amazon Prime or Netflix"
            //   value={form.name}
            //   onChange={set("name")}
            //   helperText="Name the service you use; its payment record uses this name."
            // />
            <>
            <TextField
              size="small"
              label="Service"
              placeholder="e.g. Amazon Prime or Netflix"
              value={form.name}
              onChange={set("name")}
              helperText="Name the service you use; its payment record uses this name."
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
              {globalExpenseCategories.map((category) => (
                <MenuItem key={category.id} value={category.id}>{category.name}</MenuItem>
              ))}
            </TextField>
          </>
          )}

          <TextField size="small" label="Amount (BDT)" type="number" value={form.amount} onChange={set("amount")} inputProps={{ min: 0.01, step: 0.01 }} />
          <TextField size="small" select label="Payment method" value={form.paymentMethod} onChange={set("paymentMethod")}>
            {METHODS.map((method) => <MenuItem key={method} value={method}>{method}</MenuItem>)}
          </TextField>
          <TextField size="small" select label="Frequency" value={form.frequency} onChange={set("frequency")}>
            {FREQUENCIES.map((frequency) => <MenuItem key={frequency} value={frequency}>{frequency}</MenuItem>)}
          </TextField>
          <TextField
            size="small"
            label="Service start (first charge)"
            type="date"
            slotProps={{ inputLabel: { shrink: true } }}
            inputProps={{ min: todayInput() }}
            value={form.startDate}
            onChange={set("startDate")}
          />
          <TextField
            size="small"
            select
            label="Service duration"
            value={form.duration}
            onChange={set("duration")}
            helperText={
              form.duration === "INDEFINITE"
                ? "No expiry date; billing follows the frequency above."
                : form.duration === "CUSTOM"
                  ? "Set the service expiry; frequency controls billing."
                  : `Expires after ${form.duration} month${form.duration === "1" ? "" : "s"}; frequency controls billing.`
            }
          >
            <MenuItem value="1">1 month</MenuItem>
            <MenuItem value="12">12 months</MenuItem>
            <MenuItem value="INDEFINITE">Continue indefinitely</MenuItem>
            <MenuItem value="CUSTOM">Choose end date</MenuItem>
          </TextField>
          {form.duration === "CUSTOM" && (
            <TextField
              size="small"
              label="Service end date"
              type="date"
              slotProps={{ inputLabel: { shrink: true } }}
              value={form.endDate}
              onChange={set("endDate")}
              inputProps={{ min: form.startDate }}
              helperText="Ending alerts are sent within your reminder lead time."
            />
          )}
          {/* <TextField
            size="small"
            label="Renewal reminder (days before)"
            type="number"
            value={form.reminderDaysBefore}
            onChange={set("reminderDaysBefore")}
            inputProps={{ min: 0, max: 30, step: 1 }}
            helperText="Next-payment alerts: 7 days. Renewal alerts: your selected lead time."
          /> */}
          <TextField
            size="small"
            label="Remind me (days before)"
            type="number"
            value={form.reminderDaysBefore}
            onChange={set("reminderDaysBefore")}
            inputProps={{ min: 0, max: 30, step: 1 }}
            helperText="You get an alert this many days before each payment is due and before the service ends."
          />
          <FormControlLabel
            control={<Switch size="small" checked={form.autoPay} onChange={set("autoPay")} />}
            label={isDepartmentMode ? "Automatically pay from department wallet" : "Auto-pay"}
            sx={{ alignSelf: "center" }}
          />
          <Button
            variant="contained"
            size="medium"
            onClick={submit}
            disabled={!canSubmit || create.isPending}
            sx={{ minHeight: 42, borderRadius: 2 }}
          >
            {create.isPending ? "Scheduling…" : "Schedule payment"}
          </Button>
        </Box>
        {isDepartmentMode && !isOrgAdmin && user?.name && (
          <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1.5 }}>
            Your schedule label will show {user.name} as the payer.
          </Typography>
        )}
        {create.isError && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {create.error?.response?.data?.message || create.error?.message}
          </Alert>
        )}
        {(setStatus.isError || continueRecurring.isError || generate.isError || payRecurring.isError) && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {mutationError?.response?.data?.message || mutationError?.message}
          </Alert>
        )}
        {recurringError && (
          <Alert severity="error" sx={{ mt: 2 }}>
            Could not load recurring schedules: {recurringQueryError?.response?.data?.message || recurringQueryError?.message}
          </Alert>
        )}
      </Paper>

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
              Sort by start date or closest payment deadline. Remaining duration and end date are shown separately.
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
              <MenuItem value="ALL">All services</MenuItem>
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
              sx={{ minWidth: 170 }}
            >
              <MenuItem value="STATUS">Active first</MenuItem>
              <MenuItem value="START_DATE">Start date</MenuItem>
              <MenuItem value="DUE_DATE">Closest payment</MenuItem>
            </TextField>
          </Stack>
        </Box>
        <TableContainer sx={{ overflowX: "auto" }}>
          <Table size="medium" sx={{ minWidth: isDepartmentMode ? 1250 : 1120 }}>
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
                  <TableCell colSpan={tableHeadings.length}>Loading services…</TableCell>
                </TableRow>
              )}
              {!isLoading && !recurring.length && (
                <TableRow>
                  <TableCell colSpan={tableHeadings.length}>
                    <Box sx={{ py: 3, textAlign: "center" }}>
                      <Typography fontWeight={600}>No services yet</Typography>
                      <Typography variant="body2" color="text.secondary">
                        Add a service above to see its due dates and renewal settings here.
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
                        No {scheduleFilter.toLowerCase()} services
                      </Typography>
                    </Box>
                  </TableCell>
                </TableRow>
              )}
              {visibleSchedules.map((item) => 
                 { const life = lifecycle(item);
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
                      <Typography variant="caption" color="text.secondary">
                        {item.department?.name} · {item.category?.name}
                      </Typography>
                    )}
                  </TableCell>
                  {isDepartmentMode && (
                    <TableCell>
                      <Typography variant="body2">{item.recipientUser?.name || item.recipient}</Typography>
                      {item.kind === "SALARY" && (
                        <Typography variant="caption" color="text.secondary">Salary recipient</Typography>
                      )}
                      {isOrgAdmin && item.user && (
                        <Typography variant="caption" color="text.secondary" display="block">
                          Scheduled by {item.user.name}
                        </Typography>
                      )}
                    </TableCell>
                  )}
                  <TableCell sx={{ fontWeight: 700, whiteSpace: "nowrap" }}>{currency(item.amount)}</TableCell>
                  {/* <TableCell><Chip size="small" variant="outlined" label={item.frequency} /></TableCell> */}
                  <TableCell>
                    <Chip size="small" variant="outlined" label={item.frequency} />
                    {!item.autoPay && (
                      <Chip size="small" color="warning" variant="outlined" label="Manual pay" sx={{ ml: 0.5 }} />
                    )}
                  </TableCell>
                  {/* <TableCell>{dateLabel(item.startDate)}</TableCell>
                  <TableCell>
                    <Typography variant="body2" fontWeight={600}>{dateLabel(item.nextDueDate)}</Typography>
                    <Typography variant="caption" color={daysFromToday(item.nextDueDate) < 0 ? "error.main" : "text.secondary"}>
                      {remainingLabel(daysFromToday(item.nextDueDate))}
                    </Typography>
                  </TableCell>
                  <TableCell>{durationRemainingLabel(item.endDate)}</TableCell>
                  <TableCell>{item.endDate ? dateLabel(item.endDate) : "No end date"}</TableCell>
                  
                  <TableCell>{item.reminderDaysBefore} days before</TableCell>
                  <TableCell>
                    <Chip
                      size="small"
                      color={statusColor[item.status] || "default"}
                      label={item.status}
                    />
                  </TableCell> */}
                  <TableCell>
                    {dateLabel(item.startDate)}
                    {life.notStarted && (
                      <Typography variant="caption" color="info.main" fontWeight={700} display="block">
                        Starts in {pluralDays(life.startIn)}
                      </Typography>
                    )}
                  </TableCell>
                  <TableCell>
                    {life.hasNextPayment ? (
                      <Chip
                        size="small"
                        label={`${dateLabel(item.nextDueDate)} · ${remainingLabel(life.dueIn)}`}
                        color={
                          life.dueIn < 0
                            ? "error"
                            : life.dueIn <= item.reminderDaysBefore
                              ? "warning"
                              : "info"
                        }
                        variant={life.dueIn <= item.reminderDaysBefore ? "filled" : "outlined"}
                        sx={{ fontWeight: 700 }}
                      />
                    ) : life.live ? (
                      <>
                        <Typography variant="body2" color="text.secondary">No further payments</Typography>
                        <Typography variant="caption" color="text.secondary">
                          Service ends {dateLabel(item.endDate)}
                        </Typography>
                      </>
                    ) : (
                      "—"
                    )}
                  </TableCell>
                  <TableCell>
                    {!life.live ? (
                      "—"
                    ) : life.notStarted ? (
                      <Typography variant="body2" color="info.main" fontWeight={700}>
                        Starts in {pluralDays(life.startIn)}
                      </Typography>
                    ) : item.endDate ? (
                      <Chip
                        size="small"
                        color={life.endIn <= item.reminderDaysBefore ? "warning" : "default"}
                        variant={life.endIn <= item.reminderDaysBefore ? "filled" : "outlined"}
                        label={
                          life.endIn < 0
                            ? `Ended ${pluralDays(Math.abs(life.endIn))} ago`
                            : life.endIn === 0
                              ? "Ends today"
                              : `${pluralDays(life.endIn)} left`
                        }
                      />
                    ) : (
                      "Ongoing"
                    )}
                  </TableCell>
                  <TableCell>{item.endDate ? dateLabel(item.endDate) : "No end date"}</TableCell>
                  <TableCell>
                    {item.reminderDaysBefore} {item.reminderDaysBefore === 1 ? "day" : "days"} before
                  </TableCell>
                  <TableCell>
                    <Chip
                      size="small"
                      color={life.notStarted ? "info" : statusColor[item.status] || "default"}
                      label={life.notStarted ? "SCHEDULED" : item.status}
                    />
                  </TableCell>
                  <TableCell sx={{ minWidth: 320 }}>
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

                      {item.status === "ACTIVE" && !item.autoPay && daysFromToday(item.nextDueDate) <= 0 && (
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
              );})}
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
        <MenuItem onClick={() => continueWith("INDEFINITE")}>Continue indefinitely</MenuItem>
      </Menu>

      <Dialog open={Boolean(cancelTarget)} onClose={() => setCancelTarget(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Cancel this recurring payment?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            Future payments for {cancelTarget?.name} will stop. This won’t reverse payments already recorded.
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
