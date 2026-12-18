import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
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
  Divider,
  FormControl,
  FormHelperText,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import AccountBalanceRounded from "@mui/icons-material/AccountBalanceRounded";
import AccountBalanceWalletRounded from "@mui/icons-material/AccountBalanceWalletRounded";
import AddRounded from "@mui/icons-material/AddRounded";
import EventRounded from "@mui/icons-material/EventRounded";
import { toast } from "react-toastify";
import { useGetMyWallets } from "../../../api/users.api.js";
import {
  getLoanDocumentError,
  useCreateLoan,
  useLoans,
  useLoanSummary,
} from "../../../api/loans.api.js";
import {
  apiErrorMessage,
  formatTaka,
} from "../../../utils/money.js";
import {
  Btn,
  Caption,
  DataTable,
  EmptyState,
  Panel,
  StatCard,
  TwoLine,
} from "../components/SharedUI.jsx";
import { Stagger } from "../motion.jsx";

const LENDER_TYPES = [
  ["bank", "Bank"],
  ["credit_card", "Credit card"],
  ["person", "Person"],
  ["other", "Other"],
];
const LOAN_TYPES = [
  ["personal", "Personal"],
  ["home", "Home"],
  ["auto", "Auto"],
  ["education", "Education"],
  ["credit_card", "Credit card"],
  ["other", "Other"],
];
const DOCUMENT_ACCEPT = ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png";

const currentDhakaDate = () =>
  new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });

const blankForm = () => ({
  lenderName: "",
  lenderType: "bank",
  loanType: "personal",
  principal: "",
  annualInterestRate: "0",
  termMonths: "12",
  startDate: currentDhakaDate(),
  dueDay: "1",
  walletId: "",
  document: null,
});

function paymentPreviewPaisa(form) {
  const principalText = String(form.principal).trim();
  const rateText = String(form.annualInterestRate).trim();
  const termText = String(form.termMonths).trim();
  if (
    !/^\d{1,12}(?:\.\d{1,2})?$/.test(principalText) ||
    !/^\d{1,3}(?:\.\d{1,3})?$/.test(rateText) ||
    !/^\d{1,3}$/.test(termText)
  ) {
    return null;
  }
  const principalPaisa = Math.round(Number(principalText) * 100);
  const annualRate = Number(rateText);
  const termMonths = Number(termText);
  if (
    principalPaisa <= 0 ||
    annualRate < 0 ||
    annualRate > 999.999 ||
    termMonths < 1 ||
    termMonths > 480
  ) {
    return null;
  }
  const monthlyRate = annualRate / 100 / 12;
  const paymentPaisa =
    monthlyRate === 0
      ? Math.round(principalPaisa / termMonths)
      : Math.round(
          (principalPaisa * monthlyRate) /
            (1 - (1 + monthlyRate) ** -termMonths),
        );
  return Math.max(1, paymentPaisa);
}

function formatDhakaDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(date);
}

const formatType = (value) =>
  String(value || "")
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");

function StatusBadge({ status }) {
  const paidOff = status === "paid_off";
  return (
    <Chip
      size="small"
      color={paidOff ? "success" : "primary"}
      label={paidOff ? "Paid off" : "Active"}
      variant="outlined"
    />
  );
}

export default function LoansView() {
  const navigate = useNavigate();
  const loansQuery = useLoans();
  const summaryQuery = useLoanSummary();
  const walletsQuery = useGetMyWallets();
  const createLoan = useCreateLoan();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState(blankForm);
  const loans = Array.isArray(loansQuery.data) ? loansQuery.data : [];
  const personalWallets = useMemo(
    () =>
      (Array.isArray(walletsQuery.data) ? walletsQuery.data : []).filter(
        (wallet) =>
          wallet.userId &&
          !wallet.departmentId &&
          String(wallet.status).toLowerCase() === "active",
      ),
    [walletsQuery.data],
  );

  const paymentPaisa = paymentPreviewPaisa(form);
  const summary = summaryQuery.data || {};

  const submitLoan = (event) => {
    event.preventDefault();
    const principal = String(form.principal).trim();
    const rate = String(form.annualInterestRate).trim();
    const term = Number(form.termMonths);
    const dueDay = Number(form.dueDay);
    if (!form.lenderName.trim()) {
      toast.error("Enter the lender name.");
      return;
    }
    if (paymentPaisa === null) {
      toast.error("Enter a valid principal, interest rate, and term.");
      return;
    }
    if (!Number.isInteger(term) || term < 1 || term > 480) {
      toast.error("Term must be between 1 and 480 months.");
      return;
    }
    if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) {
      toast.error("Due day must be between 1 and 31.");
      return;
    }
    if (!form.startDate) {
      toast.error("Choose the loan start date.");
      return;
    }
    const documentError = getLoanDocumentError(form.document);
    if (documentError) {
      toast.error(documentError);
      return;
    }

    const body = new FormData();
    body.append("lenderName", form.lenderName.trim());
    body.append("lenderType", form.lenderType);
    body.append("loanType", form.loanType);
    body.append("principal", principal);
    body.append("annualInterestRate", rate);
    body.append("termMonths", String(term));
    body.append("startDate", form.startDate);
    body.append("dueDay", String(dueDay));
    if (form.walletId) body.append("walletId", form.walletId);
    body.append("document", form.document);

    createLoan.mutate(body, {
      onSuccess: () => {
        setDialogOpen(false);
        setForm(blankForm());
        toast.success("Loan registered.");
      },
      onError: (error) =>
        toast.error(apiErrorMessage(error, "Could not register the loan.")),
    });
  };

  if (loansQuery.isLoading || summaryQuery.isLoading) {
    return (
      <Box sx={{ py: 10, display: "grid", placeItems: "center" }}>
        <CircularProgress />
      </Box>
    );
  }
  if (loansQuery.error || summaryQuery.error) {
    const error = loansQuery.error || summaryQuery.error;
    return (
      <Alert
        severity="error"
        action={
          <Button
            onClick={() => {
              loansQuery.refetch();
              summaryQuery.refetch();
            }}
          >
            Retry
          </Button>
        }
        sx={{ borderRadius: "12px" }}
      >
        {apiErrorMessage(error, "Could not load your loans.")}
      </Alert>
    );
  }

  const columns = [
    {
      label: "Lender",
      render: (loan) => (
        <TwoLine
          title={loan.lenderName}
          sub={`${formatType(loan.lenderType)} · ${formatType(loan.loanType)}`}
        />
      ),
    },
    {
      label: "Principal left",
      render: (loan) => formatTaka(Number(loan.remainingPrincipal) || 0),
    },
    {
      label: "Next due",
      render: (loan) =>
        loan.nextDue ? (
          <TwoLine
            title={formatDhakaDate(loan.nextDue.dueDate)}
            sub={formatTaka(Number(loan.nextDue.amountDue) || 0)}
          />
        ) : (
          "—"
        ),
    },
    {
      label: "Overdue",
      render: (loan) => {
        const count = Number(loan.overdueCount) || 0;
        return (
          <Chip
            size="small"
            color={count > 0 ? "error" : "default"}
            label={count > 0 ? `${count} overdue` : "None"}
            variant="outlined"
          />
        );
      },
    },
    {
      label: "Status",
      render: (loan) => <StatusBadge status={loan.status} />,
    },
  ];

  return (
    <Stagger>
      <Box
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 2,
          flexWrap: "wrap",
          mb: 3,
        }}
      >
        <Box>
          <Typography variant="h5">Loans &amp; Debt</Typography>
          <Caption block>
            Track repayment schedules, balances, and upcoming installments.
          </Caption>
        </Box>
        <Btn
          variant="contained"
          startIcon={<AddRounded />}
          onClick={() => setDialogOpen(true)}
        >
          Register loan
        </Btn>
      </Box>

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: 2,
          mb: 3,
        }}
      >
        <StatCard
          label="Total left to repay"
          value={Number(summary.totalRemainingWithInterest) || 0}
          format={formatTaka}
          note={`Principal remaining: ${formatTaka(Number(summary.totalRemaining) || 0)}`}
          icon={<AccountBalanceRounded fontSize="small" />}
        />
        <StatCard
          label="Active loans"
          value={Number(summary.activeCount) || 0}
          format={(count) => Math.round(count).toString()}
          note="Loans still being repaid"
          tone="success"
          icon={<AccountBalanceWalletRounded fontSize="small" />}
        />
        <StatCard
          label="Overdue installments"
          value={Number(summary.overdueCount) || 0}
          format={(count) => Math.round(count).toString()}
          note={
            Number(summary.overdueCount) > 0
              ? `${formatTaka(Number(summary.overdueAmount) || 0)} overdue`
              : "No overdue payments"
          }
          tone={Number(summary.overdueCount) > 0 ? "error" : "primary"}
          icon={<EventRounded fontSize="small" />}
        />
      </Box>

      <Panel title="Your loans" subtitle="Select a loan to view its schedule and documents.">
        {loans.length === 0 ? (
          <EmptyState
            title="No loans yet"
            description="Register a loan to track its balance and repayment schedule."
          />
        ) : (
          <DataTable
            columns={columns}
            rows={loans}
            minWidth={720}
            onRowClick={(loan) => navigate(loan.id)}
          />
        )}
      </Panel>

      <Dialog
        open={dialogOpen}
        onClose={() => !createLoan.isPending && setDialogOpen(false)}
        fullWidth
        maxWidth="sm"
        PaperProps={{ sx: { borderRadius: "14px" } }}
      >
        <Box component="form" onSubmit={submitLoan}>
          <DialogTitle sx={{ fontWeight: 700 }}>Register a loan</DialogTitle>
          <DialogContent sx={{ display: "grid", gap: 2, pt: "8px !important" }}>
            <TextField
              label="Lender name"
              value={form.lenderName}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  lenderName: event.target.value,
                }))
              }
              required
              fullWidth
            />
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField
                select
                label="Lender type"
                value={form.lenderType}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    lenderType: event.target.value,
                  }))
                }
                fullWidth
              >
                {LENDER_TYPES.map(([value, label]) => (
                  <MenuItem key={value} value={value}>
                    {label}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                select
                label="Loan type"
                value={form.loanType}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    loanType: event.target.value,
                  }))
                }
                fullWidth
              >
                {LOAN_TYPES.map(([value, label]) => (
                  <MenuItem key={value} value={value}>
                    {label}
                  </MenuItem>
                ))}
              </TextField>
            </Stack>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField
                label="Loan amount (BDT)"
                type="number"
                value={form.principal}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    principal: event.target.value,
                  }))
                }
                required
                inputProps={{ min: "0.01", step: "0.01" }}
                fullWidth
              />
              <TextField
                label="Annual interest rate (%)"
                type="number"
                value={form.annualInterestRate}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    annualInterestRate: event.target.value,
                  }))
                }
                required
                inputProps={{ min: "0", max: "999.999", step: "0.001" }}
                fullWidth
              />
            </Stack>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField
                label="Term (months)"
                type="number"
                value={form.termMonths}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    termMonths: event.target.value,
                  }))
                }
                required
                inputProps={{ min: "1", max: "480", step: "1" }}
                fullWidth
              />
              <TextField
                label="Monthly due day"
                type="number"
                value={form.dueDay}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    dueDay: event.target.value,
                  }))
                }
                required
                inputProps={{ min: "1", max: "31", step: "1" }}
                fullWidth
              />
            </Stack>
            <TextField
              label="Start date"
              type="date"
              value={form.startDate}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  startDate: event.target.value,
                }))
              }
              required
              slotProps={{ inputLabel: { shrink: true } }}
              fullWidth
            />
            <FormControl fullWidth>
              <InputLabel id="loan-wallet-label">Receiving wallet</InputLabel>
              <Select
                labelId="loan-wallet-label"
                value={form.walletId}
                label="Receiving wallet"
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    walletId: event.target.value,
                  }))
                }
              >
                <MenuItem value="">Already received</MenuItem>
                {personalWallets.map((wallet) => (
                  <MenuItem key={wallet.id} value={wallet.id}>
                    {wallet.name} · {formatTaka(Number(wallet.balance) || 0)}
                  </MenuItem>
                ))}
              </Select>
              <FormHelperText>
                Choose your personal wallet to record the disbursement, or leave
                it as already received.
              </FormHelperText>
            </FormControl>
            {walletsQuery.error && (
              <Alert severity="warning" sx={{ borderRadius: "10px" }}>
                {apiErrorMessage(
                  walletsQuery.error,
                  "Could not load your personal wallet.",
                )}
              </Alert>
            )}
            {walletsQuery.isLoading && (
              <Caption>Loading your personal wallet…</Caption>
            )}
            <Box
              sx={{
                p: 1.75,
                borderRadius: "10px",
                bgcolor: "action.hover",
                border: 1,
                borderColor: "divider",
              }}
            >
              <Typography variant="body2" fontWeight={700}>
                Monthly payment preview
              </Typography>
              <Typography variant="h6" sx={{ mt: 0.5 }}>
                {paymentPaisa === null
                  ? "Enter loan details to calculate"
                  : formatTaka(paymentPaisa / 100)}
              </Typography>
              <Caption>
                Fixed monthly payment estimate; the final installment adjusts
                for rounding.
              </Caption>
            </Box>
            <Divider />
            <Stack
              direction={{ xs: "column", sm: "row" }}
              spacing={1.5}
              alignItems={{ xs: "stretch", sm: "center" }}
            >
              <Button component="label" variant="outlined">
                Choose proof file
                <input
                  hidden
                  type="file"
                  accept={DOCUMENT_ACCEPT}
                  onChange={(event) => {
                    const file = event.target.files?.[0] || null;
                    const error = file && getLoanDocumentError(file);
                    if (error) {
                      toast.error(error);
                      event.target.value = "";
                      return;
                    }
                    setForm((current) => ({ ...current, document: file }));
                  }}
                />
              </Button>
              <Caption>
                {form.document
                  ? `${form.document.name} · ${(form.document.size / (1024 * 1024)).toFixed(2)} MB`
                  : "Proof required · PDF, JPG, or PNG · up to 10 MB"}
              </Caption>
            </Stack>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2.5 }}>
            <Button
              onClick={() => setDialogOpen(false)}
              disabled={createLoan.isPending}
              variant="outlined"
            >
              Cancel
            </Button>
            <Btn
              type="submit"
              variant="contained"
              disabled={createLoan.isPending || walletsQuery.isLoading}
            >
              {createLoan.isPending ? "Registering…" : "Register loan"}
            </Btn>
          </DialogActions>
        </Box>
      </Dialog>
    </Stagger>
  );
}
