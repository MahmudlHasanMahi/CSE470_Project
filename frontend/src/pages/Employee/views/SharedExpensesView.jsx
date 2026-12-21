import { useEffect, useMemo, useState } from "react";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  FormControlLabel,
  InputAdornment,
  MenuItem,
  Radio,
  RadioGroup,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import AddRounded from "@mui/icons-material/AddRounded";
import ExpandMoreRounded from "@mui/icons-material/ExpandMoreRounded";
import GroupsRounded from "@mui/icons-material/GroupsRounded";
import HistoryRounded from "@mui/icons-material/HistoryRounded";
import PaymentsRounded from "@mui/icons-material/PaymentsRounded";
import { toast } from "react-toastify";
import {
  useBalances,
  useBalanceDetails,
  useCancelIou,
  useCreateIou,
  useCreateSharedExpense,
  useSettleBalance,
  useSharedExpensePeople,
  useSharedExpenses,
} from "../../../api/shared-expenses.api.js";
import { useMe, useGetMyWallets } from "../../../api/users.api.js";
import { apiErrorMessage, formatTaka } from "../../../utils/money.js";
import {
  Caption,
  EmptyState,
  Panel,
  StatCard,
  Tile,
} from "../components/SharedUI.jsx";

const moneyPattern = /^(\d{1,12})(?:\.(\d{1,2}))?$/;
const EMPTY_LIST = [];

function parseCents(value) {
  const match = moneyPattern.exec(String(value ?? "").trim());
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] || "").padEnd(2, "0"));
}

const fromCents = (cents) => cents / 100;
const amountText = (value) => Number(value || 0).toFixed(2);
const dhakaDate = () =>
  new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });

function formatDate(value) {
  if (!value) return "Date not set";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date not set";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(date);
}

function useDebouncedValue(value, delay = 300) {
  const [debouncedValue, setDebouncedValue] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(
      () => setDebouncedValue(value),
      delay,
    );
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debouncedValue;
}

function PersonPicker({ label, value, onChange, multiple = false }) {
  const [inputValue, setInputValue] = useState("");
  const search = useDebouncedValue(inputValue.trim());
  const peopleQuery = useSharedExpensePeople(search);
  const options = Array.isArray(peopleQuery.data) ? peopleQuery.data : [];
  const selectedOptions = multiple
    ? Array.isArray(value)
      ? value
      : []
    : value
      ? [value]
      : [];
  const allOptions = [
    ...new Map(
      [...selectedOptions, ...options].map((person) => [person.id, person]),
    ).values(),
  ];

  return (
    <Box>
      <Autocomplete
        multiple={multiple}
        options={allOptions}
        value={value}
        inputValue={inputValue}
        loading={peopleQuery.isLoading}
        filterOptions={(available) => available}
        getOptionLabel={(person) => person?.name || ""}
        isOptionEqualToValue={(option, selected) =>
          option.id === selected.id
        }
        onInputChange={(_event, nextValue) => setInputValue(nextValue)}
        onChange={(_event, nextValue) => onChange(nextValue)}
        noOptionsText={
          peopleQuery.error ? "Could not load people" : "No active people found"
        }
        renderOption={(props, person) => (
          <li {...props} key={person.id}>
            <Box>
              <Typography variant="body2">{person.name}</Typography>
              {person.department && (
                <Caption>{person.department}</Caption>
              )}
            </Box>
          </li>
        )}
        renderInput={(params) => (
          <TextField
            {...params}
            label={label}
            placeholder={multiple ? "Search and select people" : "Search people"}
            slotProps={{
              ...params.slotProps,
              input: {
                ...params.slotProps.input,
                endAdornment: (
                  <>
                    {peopleQuery.isLoading ? (
                      <CircularProgress color="inherit" size={18} />
                    ) : null}
                    {params.slotProps.input.endAdornment}
                  </>
                ),
              },
            }}
          />
        )}
      />
      {peopleQuery.error && (
        <Alert severity="error" sx={{ mt: 1 }}>
          {apiErrorMessage(peopleQuery.error, "Could not load active people.")}
        </Alert>
      )}
    </Box>
  );
}

function BalanceSentence({ balance }) {
  const amount = Math.abs(Number(balance.netBalance) || 0);
  if (amount === 0 || balance.direction === "settled") return "Settled";
  if (balance.direction === "you_owe_them") {
    return `You owe ${balance.name} ${formatTaka(amount)}`;
  }
  return `${balance.name} owes you ${formatTaka(amount)}`;
}

function BalanceStatus({ balance }) {
  if (balance.direction === "settled" || Number(balance.netBalance) === 0) {
    return <Chip size="small" label="Settled" color="success" variant="outlined" />;
  }
  const youOwe = balance.direction === "you_owe_them";
  return (
    <Chip
      size="small"
      label={youOwe ? "You owe" : "Owed to you"}
      color={youOwe ? "warning" : "primary"}
      variant="outlined"
    />
  );
}

function PersonHistory({ balance, currentUserId, onCancelIou }) {
  const [expanded, setExpanded] = useState(false);
  const detailsQuery = useBalanceDetails(balance.userId, expanded);
  const details = detailsQuery.data;
  const entries = Array.isArray(details?.entries) ? details.entries : EMPTY_LIST;
  const settlements = Array.isArray(details?.settlements)
    ? details.settlements
    : EMPTY_LIST;

  const events = [
    ...entries.map((entry) => ({ ...entry, recordType: "entry" })),
    ...settlements.map((settlement) => ({
      ...settlement,
      recordType: "settlement",
    })),
  ].sort(
    (left, right) =>
      new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime(),
  );

  return (
    <Accordion
      expanded={expanded}
      onChange={(_event, isExpanded) => setExpanded(isExpanded)}
      disableGutters
      sx={{
        border: 1,
        borderColor: "divider",
        borderRadius: "10px !important",
        "&::before": { display: "none" },
      }}
    >
      <AccordionSummary expandIcon={<ExpandMoreRounded />}>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={0.75}
          sx={{ width: "100%", justifyContent: "space-between", pr: 1 }}
        >
          <Typography fontWeight={600}>{balance.name}</Typography>
          <Typography variant="body2" color="text.secondary">
            <BalanceSentence balance={balance} />
          </Typography>
        </Stack>
      </AccordionSummary>
      <AccordionDetails>
        {detailsQuery.isLoading ? (
          <Box sx={{ py: 2, display: "grid", placeItems: "center" }}>
            <CircularProgress size={22} />
          </Box>
        ) : detailsQuery.error ? (
          <Alert
            severity="error"
            action={
              <Button onClick={() => detailsQuery.refetch()}>Retry</Button>
            }
          >
            {apiErrorMessage(detailsQuery.error, "Could not load this history.")}
          </Alert>
        ) : events.length === 0 ? (
          <EmptyState
            title="No history for this person"
            description="Shared expenses, IOUs, and settlements will appear here."
          />
        ) : (
          <Stack spacing={1.25}>
            {events.map((event) => {
              if (event.recordType === "settlement") {
                const fromName =
                  event.fromUserId === currentUserId ? "You" : balance.name;
                const toName =
                  event.toUserId === currentUserId ? "you" : balance.name;
                return (
                  <Tile key={`settlement-${event.id}`} row>
                    <Box>
                      <Typography variant="body2" fontWeight={600}>
                        {fromName} settled {formatTaka(event.amount)} with{" "}
                        {toName}
                      </Typography>
                      <Caption>
                        {formatDate(event.createdAt)}
                        {event.note ? ` · ${event.note}` : ""}
                      </Caption>
                    </Box>
                    <Chip
                      size="small"
                      variant="outlined"
                      label={event.method === "manual" ? "Manual" : "Wallet"}
                    />
                  </Tile>
                );
              }

              const isCreditor = event.creditorId === currentUserId;
              const sentence = isCreditor
                ? `${balance.name} owes you ${formatTaka(event.amount)}`
                : `You owe ${balance.name} ${formatTaka(event.amount)}`;
              const canCancel =
                event.kind === "iou" &&
                event.status === "open" &&
                event.createdBy === currentUserId;
              return (
                <Tile
                  key={`entry-${event.id}`}
                  row
                  sx={{ alignItems: "flex-start" }}
                >
                  <Box sx={{ minWidth: 0 }}>
                    <Stack
                      direction="row"
                      spacing={0.75}
                      sx={{ flexWrap: "wrap", alignItems: "center" }}
                    >
                      <Typography variant="body2" fontWeight={600}>
                        {sentence}
                      </Typography>
                      <Chip
                        size="small"
                        variant="outlined"
                        label={
                          event.kind === "shared_expense"
                            ? "Shared expense"
                            : "IOU"
                        }
                      />
                      {event.status === "cancelled" && (
                        <Chip size="small" label="Cancelled" />
                      )}
                    </Stack>
                    <Caption block sx={{ mt: 0.35 }}>
                      {event.description || "No description"} ·{" "}
                      {formatDate(event.createdAt)}
                    </Caption>
                  </Box>
                  {canCancel && (
                    <Button
                      size="small"
                      color="error"
                      onClick={() => onCancelIou(event.id)}
                    >
                      Cancel
                    </Button>
                  )}
                </Tile>
              );
            })}
          </Stack>
        )}
      </AccordionDetails>
    </Accordion>
  );
}

function expenseFormDefaults() {
  return {
    title: "",
    totalAmount: "",
    expenseDate: dhakaDate(),
    note: "",
    splitMethod: "equal",
  };
}

function iouFormDefaults() {
  return {
    amount: "",
    direction: "they_owe_me",
    description: "",
  };
}

export default function SharedExpensesView() {
  const balancesQuery = useBalances();
  const expensesQuery = useSharedExpenses();
  const userQuery = useMe();
  const walletsQuery = useGetMyWallets();
  const createSharedExpense = useCreateSharedExpense();
  const createIou = useCreateIou();
  const settleBalance = useSettleBalance();
  const cancelIou = useCancelIou();

  const [activeTab, setActiveTab] = useState(0);
  const [settleBalanceRow, setSettleBalanceRow] = useState(null);
  const [settleAmount, setSettleAmount] = useState("");
  const [settleMethod, setSettleMethod] = useState("wallet");
  const [selectedWalletId, setSelectedWalletId] = useState("");
  const [expenseWalletId, setExpenseWalletId] = useState("");
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [expenseForm, setExpenseForm] = useState(expenseFormDefaults);
  const [expensePeople, setExpensePeople] = useState(EMPTY_LIST);
  const [customAmounts, setCustomAmounts] = useState({});
  const [iouOpen, setIouOpen] = useState(false);
  const [iouForm, setIouForm] = useState(iouFormDefaults);
  const [iouPerson, setIouPerson] = useState(null);

  const user = userQuery.data;
  const balances = Array.isArray(balancesQuery.data?.balances)
    ? balancesQuery.data.balances
    : EMPTY_LIST;
  const expenses = Array.isArray(expensesQuery.data)
    ? expensesQuery.data
    : EMPTY_LIST;
  const activeWallets = useMemo(
    () =>
      (Array.isArray(walletsQuery.data) ? walletsQuery.data : []).filter(
        (wallet) =>
          wallet.userId &&
          !wallet.departmentId &&
          String(wallet.status).toLowerCase() === "active",
      ),
    [walletsQuery.data],
  );
  const totalCents = parseCents(expenseForm.totalAmount);
  const selectedIds = useMemo(
    () => expensePeople.map((person) => person.id),
    [expensePeople],
  );
  const splitUserIds = user?.id ? [user.id, ...selectedIds] : selectedIds;

  const equalShareMap = useMemo(() => {
    const userIds = user?.id ? [user.id, ...selectedIds] : selectedIds;
    if (
      totalCents === null ||
      totalCents <= 0 ||
      userIds.length === 0
    ) {
      return null;
    }
    const orderedIds = [...userIds].sort();
    const share = Math.floor(totalCents / orderedIds.length);
    const remainder = totalCents % orderedIds.length;
    return Object.fromEntries(
      orderedIds.map((id, index) => [
        id,
        share + (index < remainder ? 1 : 0),
      ]),
    );
  }, [totalCents, user, selectedIds]);

  const customParsed = splitUserIds.map((id) => parseCents(customAmounts[id]));
  const customAllValid = customParsed.length > 0 && customParsed.every((v) => v !== null);
  const customTotalCents = customParsed.reduce(
    (sum, value) => sum + (value ?? 0),
    0,
  );
  const customRemaining =
    totalCents === null ? null : totalCents - customTotalCents;
  const customIsExact =
    customAllValid && customRemaining === 0 && totalCents > 0;

  const balanceAmountCents =
    settleBalanceRow === null
      ? null
      : Math.round(Math.abs(Number(settleBalanceRow.netBalance) || 0) * 100);
  const settleAmountCents = parseCents(settleAmount);
  const settleIsValid =
    settleAmountCents !== null &&
    settleAmountCents > 0 &&
    balanceAmountCents !== null &&
    settleAmountCents <= balanceAmountCents;
  const wallet = activeWallets.find((item) => item.id === selectedWalletId) ||
    activeWallets[0];
  const expenseWallet =
    activeWallets.find((item) => item.id === expenseWalletId) ||
    (expenseWalletId ? null : activeWallets[0]);

  const openSettleDialog = (balance) => {
    setSettleBalanceRow(balance);
    setSettleAmount(amountText(Math.abs(Number(balance.netBalance))));
    setSettleMethod(
      balance.direction === "you_owe_them" ? "wallet" : "manual",
    );
    setSelectedWalletId(activeWallets[0]?.id || "");
  };

  const submitSettlement = (event) => {
    event.preventDefault();
    if (!settleBalanceRow || !settleIsValid) {
      toast.error("Enter an amount no greater than the outstanding balance.");
      return;
    }
    if (!wallet) {
      toast.error("An active personal wallet is required to record a settlement.");
      return;
    }
    settleBalance.mutate(
      {
        counterpartyId: settleBalanceRow.userId,
        amount: settleAmount,
        method: settleMethod,
        walletId: wallet.id,
      },
      {
        onSuccess: () => {
          setSettleBalanceRow(null);
          toast.success(
            settleMethod === "wallet"
              ? "Wallet settlement recorded."
              : "Manual payment recorded; both wallet balances were updated.",
          );
        },
        onError: (error) =>
          toast.error(
            apiErrorMessage(error, "Could not record this settlement."),
          ),
      },
    );
  };

  const submitExpense = (event) => {
    event.preventDefault();
    if (
      !expenseForm.title.trim() ||
      totalCents === null ||
      totalCents <= 0 ||
      !expenseForm.expenseDate ||
      expensePeople.length === 0 ||
      !user?.id
    ) {
      toast.error("Complete the title, amount, date, and people fields.");
      return;
    }
    if (expenseForm.splitMethod === "custom" && !customIsExact) {
      toast.error("Custom shares must add up exactly to the total.");
      return;
    }
    if (!expenseWallet) {
      toast.error("Choose an active personal wallet for this expense.");
      return;
    }

    const customAmountsForApi =
      expenseForm.splitMethod === "custom"
        ? Object.fromEntries(
            splitUserIds.map((id) => [id, customAmounts[id].trim()]),
          )
        : undefined;
    createSharedExpense.mutate(
      {
        title: expenseForm.title.trim(),
        totalAmount: expenseForm.totalAmount.trim(),
        walletId: expenseWallet.id,
        participantIds: selectedIds,
        splitMethod: expenseForm.splitMethod,
        ...(customAmountsForApi ? { customAmounts: customAmountsForApi } : {}),
        expenseDate: expenseForm.expenseDate,
        ...(expenseForm.note.trim() ? { note: expenseForm.note.trim() } : {}),
      },
      {
        onSuccess: () => {
          setExpenseOpen(false);
          setExpenseForm(expenseFormDefaults());
          setExpensePeople(EMPTY_LIST);
          setCustomAmounts({});
          toast.success("Shared expense recorded; wallet debited.");
        },
        onError: (error) =>
          toast.error(
            apiErrorMessage(error, "Could not create the shared expense."),
          ),
      },
    );
  };

  const submitIou = (event) => {
    event.preventDefault();
    const amountCents = parseCents(iouForm.amount);
    if (!iouPerson || amountCents === null || amountCents <= 0) {
      toast.error("Choose a person and enter a valid amount.");
      return;
    }
    createIou.mutate(
      {
        counterpartyId: iouPerson.id,
        amount: iouForm.amount.trim(),
        direction: iouForm.direction,
        ...(iouForm.description.trim()
          ? { description: iouForm.description.trim() }
          : {}),
      },
      {
        onSuccess: () => {
          setIouOpen(false);
          setIouPerson(null);
          setIouForm(iouFormDefaults());
          toast.success("IOU recorded.");
        },
        onError: (error) =>
          toast.error(apiErrorMessage(error, "Could not create the IOU.")),
      },
    );
  };

  const cancelEntry = (entryId) => {
    cancelIou.mutate(entryId, {
      onSuccess: () => toast.success("IOU cancelled."),
      onError: (error) =>
        toast.error(apiErrorMessage(error, "Could not cancel this IOU.")),
    });
  };

  if (balancesQuery.isLoading || userQuery.isLoading) {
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
        <Caption>Loading shared expenses and balances…</Caption>
      </Box>
    );
  }

  if (balancesQuery.error || userQuery.error) {
    const error = balancesQuery.error || userQuery.error;
    return (
      <Alert
        severity="error"
        action={
          <Button
            onClick={() => {
              balancesQuery.refetch();
              userQuery.refetch();
            }}
          >
            Retry
          </Button>
        }
        sx={{ borderRadius: "12px" }}
      >
        {apiErrorMessage(error, "Could not load shared expenses.")}
      </Alert>
    );
  }

  return (
    <Stack spacing={2.25}>
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))" },
          gap: 1.75,
        }}
      >
        <StatCard
          label="You owe"
          value={Number(balancesQuery.data?.youOwe) || 0}
          format={formatTaka}
          icon={<PaymentsRounded fontSize="small" />}
          tone="warning"
          note="Your net amount owed to other people"
        />
        <StatCard
          label="You are owed"
          value={Number(balancesQuery.data?.owedToYou) || 0}
          format={formatTaka}
          icon={<GroupsRounded fontSize="small" />}
          tone="success"
          note="Net amounts other people owe you"
        />
      </Box>

      <Panel
        title="Shared expenses & IOUs"
        subtitle="Track casual shared costs and settle them directly with people."
        action={
          <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap" }}>
            <Button
              variant="outlined"
              startIcon={<AddRounded />}
              onClick={() => {
                setIouForm(iouFormDefaults());
                setIouPerson(null);
                setIouOpen(true);
              }}
            >
              New IOU
            </Button>
            <Button
              variant="contained"
              startIcon={<AddRounded />}
              onClick={() => {
                setExpenseForm(expenseFormDefaults());
                setExpensePeople(EMPTY_LIST);
                setCustomAmounts({});
                setExpenseWalletId(activeWallets[0]?.id || "");
                setExpenseOpen(true);
              }}
            >
              New shared expense
            </Button>
          </Stack>
        }
      >
        <Tabs
          value={activeTab}
          onChange={(_event, value) => setActiveTab(value)}
          sx={{ mb: 2 }}
        >
          <Tab label="Balances" />
          <Tab icon={<HistoryRounded fontSize="small" />} iconPosition="start" label="History" />
        </Tabs>

        {activeTab === 0 ? (
          balances.length === 0 ? (
            <EmptyState
              title="No shared balances yet"
              description="Create a shared expense or IOU and your balances will appear here."
            />
          ) : (
            <Stack spacing={1}>
              {balances.map((balance) => (
                <Tile
                  key={balance.userId}
                  row
                  sx={{
                    flexWrap: { xs: "wrap", sm: "nowrap" },
                    alignItems: "center",
                  }}
                >
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Typography variant="body2" fontWeight={650}>
                      {balance.name}
                    </Typography>
                    <Typography
                      variant="body2"
                      color={
                        balance.direction === "you_owe_them"
                          ? "warning.main"
                          : balance.direction === "they_owe_you"
                            ? "success.main"
                            : "text.secondary"
                      }
                      sx={{ mt: 0.25 }}
                    >
                      <BalanceSentence balance={balance} />
                    </Typography>
                  </Box>
                  <BalanceStatus balance={balance} />
                  {balance.direction !== "settled" &&
                    Number(balance.netBalance) !== 0 && (
                      <Button
                        size="small"
                        variant="outlined"
                        onClick={() => openSettleDialog(balance)}
                      >
                        Settle
                      </Button>
                    )}
                </Tile>
              ))}
            </Stack>
          )
        ) : (
          <Stack spacing={2}>
            <Panel
              title="Shared expenses"
              subtitle="Each expense shows the payer and every person's share."
            >
              {expensesQuery.isLoading ? (
                <Box sx={{ py: 2, display: "grid", placeItems: "center" }}>
                  <CircularProgress size={24} />
                </Box>
              ) : expensesQuery.error ? (
                <Alert
                  severity="error"
                  action={
                    <Button onClick={() => expensesQuery.refetch()}>
                      Retry
                    </Button>
                  }
                >
                  {apiErrorMessage(
                    expensesQuery.error,
                    "Could not load shared-expense history.",
                  )}
                </Alert>
              ) : expenses.length === 0 ? (
                <EmptyState
                  title="No shared expenses yet"
                  description="Expenses you paid or were included in will appear here."
                />
              ) : (
                <Stack spacing={1}>
                  {expenses.map((expense) => (
                    <Tile key={expense.id}>
                      <Stack
                        direction={{ xs: "column", sm: "row" }}
                        justifyContent="space-between"
                        spacing={1}
                      >
                        <Box>
                          <Typography variant="body2" fontWeight={700}>
                            {expense.title}
                          </Typography>
                          <Caption>
                            Paid by {expense.paidBy?.name || "Unknown"} ·{" "}
                            {formatDate(expense.expenseDate)}
                          </Caption>
                        </Box>
                        <Typography variant="body2" fontWeight={700}>
                          {formatTaka(expense.totalAmount)}
                        </Typography>
                      </Stack>
                      <Divider sx={{ my: 1.2 }} />
                      <Stack
                        direction="row"
                        spacing={0.75}
                        useFlexGap
                        sx={{ flexWrap: "wrap" }}
                      >
                        {(Array.isArray(expense.shares)
                          ? expense.shares
                          : EMPTY_LIST
                        ).map((share) => (
                          <Chip
                            key={share.userId}
                            size="small"
                            variant="outlined"
                            label={`${share.name || "Participant"} · ${formatTaka(
                              share.amount,
                            )}`}
                          />
                        ))}
                      </Stack>
                    </Tile>
                  ))}
                </Stack>
              )}
            </Panel>

            <Panel
              title="IOUs and settlements by person"
              subtitle="Open a person's history to view entries, payments, and eligible IOUs to cancel."
            >
              {balances.length === 0 ? (
                <EmptyState
                  title="No IOU or settlement history"
                  description="Records between you and other people will appear here."
                />
              ) : (
                <Stack spacing={1}>
                  {balances.map((balance) => (
                    <PersonHistory
                      key={balance.userId}
                      balance={balance}
                      currentUserId={user?.id}
                      onCancelIou={cancelEntry}
                    />
                  ))}
                </Stack>
              )}
            </Panel>
          </Stack>
        )}
      </Panel>

      <Dialog
        open={Boolean(settleBalanceRow)}
        onClose={() => {
          if (!settleBalance.isPending) setSettleBalanceRow(null);
        }}
        fullWidth
        maxWidth="xs"
      >
        <Box component="form" onSubmit={submitSettlement}>
          <DialogTitle>
            {settleBalanceRow?.direction === "you_owe_them"
              ? `Pay ${settleBalanceRow.name}`
              : `Record payment from ${settleBalanceRow?.name || ""}`}
          </DialogTitle>
          <DialogContent>
            <Stack spacing={2} sx={{ pt: 1 }}>
              <Alert severity="info">
                {settleBalanceRow?.direction === "you_owe_them"
                  ? `You owe ${formatTaka(
                      Math.abs(Number(settleBalanceRow?.netBalance) || 0),
                    )}.`
                  : `${settleBalanceRow?.name || "This person"} owes you ${formatTaka(
                      Math.abs(Number(settleBalanceRow?.netBalance) || 0),
                    )}.`}
              </Alert>
              {settleBalanceRow?.direction === "you_owe_them" && (
                <FormControl>
                  <RadioGroup
                    row
                    value={settleMethod}
                    onChange={(event) => setSettleMethod(event.target.value)}
                  >
                    <FormControlLabel
                     value="wallet"
                     control={<Radio />}
                     label="Pay by wallet"
                    />
                    <FormControlLabel
                     value="manual"
                     control={<Radio />}
                     label="I paid manually"
                    />
                  </RadioGroup>
                </FormControl>
              )}
              {settleBalanceRow?.direction === "you_owe_them" ? (
                <>
                  {walletsQuery.error ? (
                    <Alert severity="error">
                      {apiErrorMessage(
                        walletsQuery.error,
                        "Could not load your wallet.",
                      )}
                    </Alert>
                  ) : wallet ? (
                    <Tile>
                      <Typography variant="body2" fontWeight={600}>
                        {settleMethod === "wallet"
                          ? "Pay from my wallet"
                          : "Record manual payment"}
                      </Typography>
                      <Caption block sx={{ mt: 0.35 }}>
                        {wallet.name} · available balance{" "}
                        {formatTaka(wallet.balance)}. Both wallets will update;
                        {settleMethod === "wallet"
                          ? " the payment uses the wallet transfer method."
                          : " the payment is recorded as cash."}
                      </Caption>
                    </Tile>
                  ) : (
                    <Alert severity="warning">
                      No active personal wallet is available for payment.
                    </Alert>
                  )}
                  {walletsQuery.isLoading && (
                    <Caption>Loading wallet balance…</Caption>
                  )}
                </>
              ) : (
                walletsQuery.isLoading ? (
                  <Caption>Loading wallet balance…</Caption>
                ) : walletsQuery.error ? (
                  <Alert severity="error">
                    {apiErrorMessage(
                      walletsQuery.error,
                      "Could not load your wallet.",
                    )}
                  </Alert>
                ) : !wallet ? (
                  <Alert severity="warning">
                    Both users need an active personal wallet to record this
                    payment.
                  </Alert>
                ) : null
              )}
              <TextField
                autoFocus
                label="Settlement amount"
                value={settleAmount}
                onChange={(event) => setSettleAmount(event.target.value)}
                type="number"
                slotProps={{
                  htmlInput: {
                    min: "0.01",
                    max:
                      balanceAmountCents === null
                        ? undefined
                        : fromCents(balanceAmountCents),
                    step: "0.01",
                  },
                  input: {
                    startAdornment: (
                      <InputAdornment position="start">৳</InputAdornment>
                    ),
                  },
                }}
                helperText={`Maximum ${formatTaka(
                  balanceAmountCents === null
                    ? 0
                    : fromCents(balanceAmountCents),
                )}`}
                required
              />
            </Stack>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2 }}>
            <Button
              onClick={() => setSettleBalanceRow(null)}
              disabled={settleBalance.isPending}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="contained"
              disabled={
                !settleIsValid ||
                settleBalance.isPending ||
                !wallet ||
                walletsQuery.isLoading ||
                Boolean(walletsQuery.error)
              }
            >
              {settleBalance.isPending
                ? "Saving…"
                : settleMethod === "wallet"
                  ? "Pay from my wallet"
                  : settleBalanceRow?.direction === "you_owe_them"
                    ? "I paid manually"
                    : "I received it manually"}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>

      <Dialog
        open={expenseOpen}
        onClose={() => {
          if (!createSharedExpense.isPending) setExpenseOpen(false);
        }}
        fullWidth
        maxWidth="sm"
      >
        <Box component="form" onSubmit={submitExpense}>
          <DialogTitle>New shared expense</DialogTitle>
          <DialogContent>
            <Stack spacing={2} sx={{ pt: 1 }}>
              <TextField
                label="Title"
                value={expenseForm.title}
                onChange={(event) =>
                  setExpenseForm((form) => ({
                    ...form,
                    title: event.target.value,
                  }))
                }
                required
                fullWidth
              />
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
                <TextField
                  label="Total amount"
                  type="number"
                  value={expenseForm.totalAmount}
                  onChange={(event) =>
                    setExpenseForm((form) => ({
                      ...form,
                      totalAmount: event.target.value,
                    }))
                  }
                  slotProps={{
                    htmlInput: { min: "0.01", step: "0.01" },
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">৳</InputAdornment>
                      ),
                    },
                  }}
                  required
                  fullWidth
                />
                <TextField
                  label="Expense date"
                  type="date"
                  value={expenseForm.expenseDate}
                  onChange={(event) =>
                    setExpenseForm((form) => ({
                      ...form,
                      expenseDate: event.target.value,
                    }))
                  }
                  slotProps={{ inputLabel: { shrink: true } }}
                  required
                  fullWidth
                />
              </Stack>
              {walletsQuery.isLoading ? (
                <Caption>Loading active personal wallets…</Caption>
              ) : walletsQuery.error ? (
                <Alert severity="error">
                  {apiErrorMessage(
                    walletsQuery.error,
                    "Could not load your wallets.",
                  )}
                </Alert>
              ) : activeWallets.length > 0 ? (
                <TextField
                  select
                  label="Paid from wallet"
                  value={expenseWallet?.id || ""}
                  onChange={(event) => setExpenseWalletId(event.target.value)}
                  required
                  fullWidth
                >
                  {activeWallets.map((item) => (
                    <MenuItem key={item.id} value={item.id}>
                      {item.name} · {formatTaka(item.balance)}
                    </MenuItem>
                  ))}
                </TextField>
              ) : (
                <Alert severity="warning">
                  Create an active personal wallet before recording a shared
                  expense.
                </Alert>
              )}
              <PersonPicker
                multiple
                label="People sharing this expense"
                value={expensePeople}
                onChange={setExpensePeople}
              />
              <FormControl>
                <RadioGroup
                  row
                  value={expenseForm.splitMethod}
                  onChange={(event) =>
                    setExpenseForm((form) => ({
                      ...form,
                      splitMethod: event.target.value,
                    }))
                  }
                >
                  <FormControlLabel
                    value="equal"
                    control={<Radio />}
                    label="Split equally"
                  />
                  <FormControlLabel
                    value="custom"
                    control={<Radio />}
                    label="Custom split"
                  />
                </RadioGroup>
              </FormControl>

              {expenseForm.splitMethod === "custom" && (
                <Alert
                  severity={
                    customRemaining === 0 && customAllValid
                      ? "success"
                      : customRemaining !== null && customRemaining < 0
                        ? "error"
                        : "info"
                  }
                >
                  Remaining to assign:{" "}
                  {customRemaining === null
                    ? "Enter the total amount"
                    : formatTaka(fromCents(customRemaining))}
                </Alert>
              )}

              <Tile>
                <Typography variant="body2" fontWeight={700} sx={{ mb: 1 }}>
                  Per-person shares
                </Typography>
                {expensePeople.length === 0 ? (
                  <Caption>Select at least one person to preview the split.</Caption>
                ) : !user?.id ? (
                  <Caption>Loading your account for the share preview…</Caption>
                ) : (
                  <Stack spacing={1}>
                    {splitUserIds.map((id) => {
                      const personName =
                        id === user.id
                          ? `${user.name} (you)`
                          : expensePeople.find((person) => person.id === id)
                              ?.name || "Participant";
                      const customCents = parseCents(customAmounts[id]);
                      const shareCents =
                        expenseForm.splitMethod === "equal"
                          ? equalShareMap?.[id]
                          : customCents;
                      return (
                        <Stack
                          key={id}
                          direction="row"
                          spacing={1}
                          sx={{ alignItems: "center" }}
                        >
                          <Typography variant="body2" sx={{ flex: 1 }}>
                            {personName}
                          </Typography>
                          {expenseForm.splitMethod === "custom" ? (
                            <TextField
                              label="Share"
                              type="number"
                              size="small"
                              value={customAmounts[id] ?? ""}
                              onChange={(event) =>
                                setCustomAmounts((current) => ({
                                  ...current,
                                  [id]: event.target.value,
                                }))
                              }
                              slotProps={{
                                htmlInput: { min: "0", step: "0.01" },
                                input: {
                                  startAdornment: (
                                    <InputAdornment position="start">
                                      ৳
                                    </InputAdornment>
                                  ),
                                },
                              }}
                              sx={{ width: 150 }}
                            />
                          ) : (
                            <Typography
                              variant="body2"
                              fontWeight={700}
                              sx={{ fontVariantNumeric: "tabular-nums" }}
                            >
                              {shareCents === undefined ||
                              shareCents === null ||
                              totalCents === null
                                ? "—"
                                : formatTaka(fromCents(shareCents))}
                            </Typography>
                          )}
                        </Stack>
                      );
                    })}
                  </Stack>
                )}
              </Tile>
              <TextField
                label="Note (optional)"
                value={expenseForm.note}
                onChange={(event) =>
                  setExpenseForm((form) => ({
                    ...form,
                    note: event.target.value,
                  }))
                }
                multiline
                minRows={2}
              />
            </Stack>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2 }}>
            <Button
              onClick={() => setExpenseOpen(false)}
              disabled={createSharedExpense.isPending}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="contained"
              disabled={
                createSharedExpense.isPending ||
                !expenseForm.title.trim() ||
                totalCents === null ||
                totalCents <= 0 ||
                !expenseForm.expenseDate ||
                expensePeople.length === 0 ||
                !expenseWallet ||
                walletsQuery.isLoading ||
                Boolean(walletsQuery.error) ||
                (expenseForm.splitMethod === "custom" && !customIsExact)
              }
            >
              {createSharedExpense.isPending ? "Saving…" : "Save expense"}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>

      <Dialog
        open={iouOpen}
        onClose={() => {
          if (!createIou.isPending) setIouOpen(false);
        }}
        fullWidth
        maxWidth="xs"
      >
        <Box component="form" onSubmit={submitIou}>
          <DialogTitle>New IOU</DialogTitle>
          <DialogContent>
            <Stack spacing={2} sx={{ pt: 1 }}>
              <PersonPicker
                label="Person"
                value={iouPerson}
                onChange={setIouPerson}
              />
              <TextField
                select
                label="Direction"
                value={iouForm.direction}
                onChange={(event) =>
                  setIouForm((form) => ({
                    ...form,
                    direction: event.target.value,
                  }))
                }
              >
                <MenuItem value="they_owe_me">They owe me</MenuItem>
                <MenuItem value="i_owe_them">I owe them</MenuItem>
              </TextField>
              <TextField
                label="Amount"
                type="number"
                value={iouForm.amount}
                onChange={(event) =>
                  setIouForm((form) => ({
                    ...form,
                    amount: event.target.value,
                  }))
                }
                slotProps={{
                  htmlInput: { min: "0.01", step: "0.01" },
                  input: {
                    startAdornment: (
                      <InputAdornment position="start">৳</InputAdornment>
                    ),
                  },
                }}
                required
              />
              <TextField
                label="Description"
                value={iouForm.description}
                onChange={(event) =>
                  setIouForm((form) => ({
                    ...form,
                    description: event.target.value,
                  }))
                }
                multiline
                minRows={2}
              />
            </Stack>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2 }}>
            <Button
              onClick={() => setIouOpen(false)}
              disabled={createIou.isPending}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="contained"
              disabled={
                createIou.isPending ||
                !iouPerson ||
                parseCents(iouForm.amount) === null ||
                parseCents(iouForm.amount) <= 0
              }
            >
              {createIou.isPending ? "Saving…" : "Save IOU"}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
    </Stack>
  );
}
