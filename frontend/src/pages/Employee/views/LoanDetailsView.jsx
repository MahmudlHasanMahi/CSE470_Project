import { useRef } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Divider,
  LinearProgress,
  Stack,
  Typography,
} from "@mui/material";
import ArrowBackRounded from "@mui/icons-material/ArrowBackRounded";
import OpenInNewRounded from "@mui/icons-material/OpenInNewRounded";
import UploadFileRounded from "@mui/icons-material/UploadFileRounded";
import { toast } from "react-toastify";
import {
  fetchLoanDocument,
  getLoanDocumentError,
  useLoan,
  usePayInstallment,
  useUploadLoanDocument,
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
  TwoLine,
} from "../components/SharedUI.jsx";
import { Stagger } from "../motion.jsx";

const DOCUMENT_ACCEPT = ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png";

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

function InstallmentStatus({ status }) {
  const color =
    status === "paid" ? "success" : status === "overdue" ? "error" : "warning";
  const label = status
    ? status.charAt(0).toUpperCase() + status.slice(1)
    : "Pending";
  return <Chip size="small" color={color} label={label} variant="outlined" />;
}

export default function LoanDetailsView() {
  const { id } = useParams();
  const navigate = useNavigate();
  const fileInput = useRef(null);
  const loanQuery = useLoan(id);
  const payInstallment = usePayInstallment();
  const uploadDocument = useUploadLoanDocument();

  if (loanQuery.isLoading) {
    return (
      <Box sx={{ py: 10, display: "grid", placeItems: "center" }}>
        <CircularProgress />
      </Box>
    );
  }
  if (loanQuery.error) {
    return (
      <Alert
        severity="error"
        action={<Button onClick={() => loanQuery.refetch()}>Retry</Button>}
        sx={{ borderRadius: "12px" }}
      >
        {apiErrorMessage(loanQuery.error, "Could not load this loan.")}
      </Alert>
    );
  }

  const loan = loanQuery.data;
  const principal = Number(loan.principal) || 0;
  const remaining = Number(loan.remainingPrincipal) || 0;
  const repaid = Math.max(0, principal - remaining);
  const progress = principal > 0 ? Math.min(100, (repaid / principal) * 100) : 0;
  const installments = Array.isArray(loan.installments)
    ? loan.installments
    : [];
  const documents = Array.isArray(loan.documents) ? loan.documents : [];
  const nextDue = loan.status === "active" ? loan.nextDue : null;

  const payNext = () => {
    if (!nextDue) return;
    payInstallment.mutate(
      { loanId: loan.id, installmentId: nextDue.id },
      {
        onSuccess: () => toast.success("Installment paid."),
        onError: (error) =>
          toast.error(
            apiErrorMessage(error, "Could not pay this installment."),
          ),
      },
    );
  };

  const uploadSelectedDocument = (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const error = getLoanDocumentError(file);
    if (error) {
      toast.error(error);
      return;
    }
    uploadDocument.mutate(
      { loanId: loan.id, file },
      {
        onSuccess: () => toast.success("Document uploaded."),
        onError: (uploadError) =>
          toast.error(
            apiErrorMessage(uploadError, "Could not upload the document."),
          ),
      },
    );
  };

  const openDocument = async (document) => {
    const newWindow = window.open("about:blank", "_blank");
    if (!newWindow) {
      toast.error("Allow pop-ups to open this document.");
      return;
    }
    try {
      const blob = await fetchLoanDocument(loan.id, document.id);
      const url = URL.createObjectURL(blob);
      newWindow.location.href = url;
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      newWindow.close();
      toast.error(apiErrorMessage(error, "Could not open the document."));
    }
  };

  const columns = [
    { label: "No.", key: "number" },
    {
      label: "Due date",
      render: (item) => formatDhakaDate(item.dueDate),
    },
    {
      label: "Principal",
      render: (item) => formatTaka(Number(item.principalDue) || 0),
    },
    {
      label: "Interest",
      render: (item) => formatTaka(Number(item.interestDue) || 0),
    },
    {
      label: "Amount",
      render: (item) => formatTaka(Number(item.amountDue) || 0),
    },
    {
      label: "Status",
      render: (item) => <InstallmentStatus status={item.status} />,
    },
  ];

  return (
    <Stagger>
      <Stack
        direction={{ xs: "column", sm: "row" }}
        justifyContent="space-between"
        alignItems={{ xs: "stretch", sm: "center" }}
        spacing={2}
        sx={{ mb: 3 }}
      >
        <Box>
          <Button
            startIcon={<ArrowBackRounded />}
            onClick={() => navigate("/employee/loans")}
            sx={{ mb: 0.5, px: 0 }}
          >
            All loans
          </Button>
          <Typography variant="h5">{loan.lenderName}</Typography>
          <Caption block>
            {formatType(loan.lenderType)} · {formatType(loan.loanType)}
          </Caption>
        </Box>
        <Chip
          color={loan.status === "active" ? "primary" : "success"}
          label={loan.status === "active" ? "Active" : "Paid off"}
          variant="outlined"
        />
      </Stack>

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: 2,
          mb: 3,
        }}
      >
        <Panel title="Principal remaining">
          <Typography variant="h5" fontWeight={700}>
            {formatTaka(remaining)}
          </Typography>
          <Caption>of {formatTaka(principal)} principal</Caption>
        </Panel>
        <Panel title="Monthly payment">
          <Typography variant="h5" fontWeight={700}>
            {formatTaka(Number(loan.monthlyPayment) || 0)}
          </Typography>
          <Caption>
            {Number(loan.annualInterestRate) || 0}% annual interest ·{" "}
            {loan.termMonths} months
          </Caption>
        </Panel>
        <Panel title="Principal repaid">
          <Typography variant="h5" fontWeight={700} sx={{ mb: 1 }}>
            {formatTaka(repaid)}
          </Typography>
          <LinearProgress
            variant="determinate"
            value={Number.isFinite(progress) ? progress : 0}
            sx={{ height: 8, borderRadius: 4 }}
          />
          <Caption block sx={{ mt: 0.75 }}>
            {Math.round(progress)}% complete
          </Caption>
        </Panel>
      </Box>

      {Array.isArray(loan.warnings) &&
        loan.warnings.map((warning, index) => (
          <Alert
            key={`${warning.type}-${warning.installmentId || index}`}
            severity={warning.type === "overdue" ? "error" : "warning"}
            sx={{ mb: 1.5, borderRadius: "10px" }}
          >
            {warning.message}
          </Alert>
        ))}

      {nextDue && (
        <Panel
          title="Next due"
          subtitle={`Installment ${nextDue.number} · due ${formatDhakaDate(nextDue.dueDate)}`}
          sx={{ mb: 3, borderColor: "primary.main" }}
          action={
            <Btn
              variant="contained"
              onClick={payNext}
              disabled={payInstallment.isPending}
            >
              {payInstallment.isPending ? "Paying…" : "Pay installment"}
            </Btn>
          }
        >
          <Stack
            direction={{ xs: "column", sm: "row" }}
            spacing={2}
            divider={<Divider orientation="vertical" flexItem />}
          >
            <TwoLine
              title={formatTaka(Number(nextDue.amountDue) || 0)}
              sub="Total payment"
            />
            <TwoLine
              title={formatTaka(Number(nextDue.principalDue) || 0)}
              sub="Principal"
            />
            <TwoLine
              title={formatTaka(Number(nextDue.interestDue) || 0)}
              sub="Interest"
            />
          </Stack>
        </Panel>
      )}

      <Panel title="Repayment schedule" sx={{ mb: 3 }}>
        {installments.length === 0 ? (
          <EmptyState
            title="No installments"
            description="This loan has no scheduled installments."
          />
        ) : (
          <DataTable columns={columns} rows={installments} minWidth={760} />
        )}
      </Panel>

      <Panel
        title="Documents"
        subtitle="Proof and supporting loan documents."
        sx={{ mb: 3 }}
        action={
          <>
            <input
              ref={fileInput}
              hidden
              type="file"
              accept={DOCUMENT_ACCEPT}
              onChange={uploadSelectedDocument}
            />
            <Btn
              variant="outlined"
              startIcon={<UploadFileRounded />}
              onClick={() => fileInput.current?.click()}
              disabled={uploadDocument.isPending}
            >
              {uploadDocument.isPending ? "Uploading…" : "Upload document"}
            </Btn>
          </>
        }
      >
        {documents.length === 0 ? (
          <EmptyState
            title="No documents"
            description="Upload proof or supporting documents for this loan."
          />
        ) : (
          <Stack divider={<Divider flexItem />} spacing={0}>
            {documents.map((document) => (
              <Stack
                key={document.id}
                direction={{ xs: "column", sm: "row" }}
                justifyContent="space-between"
                alignItems={{ xs: "stretch", sm: "center" }}
                spacing={1}
                sx={{ py: 1.25 }}
              >
                <Box>
                  <Typography variant="body2" fontWeight={600}>
                    {document.originalName}
                  </Typography>
                  <Caption>
                    {document.mime} ·{" "}
                    {(Number(document.size) / 1024).toFixed(1)} KB ·{" "}
                    {formatDhakaDate(document.createdAt)}
                  </Caption>
                </Box>
                <Button
                  size="small"
                  startIcon={<OpenInNewRounded />}
                  onClick={() => openDocument(document)}
                >
                  Open
                </Button>
              </Stack>
            ))}
          </Stack>
        )}
      </Panel>
    </Stagger>
  );
}
