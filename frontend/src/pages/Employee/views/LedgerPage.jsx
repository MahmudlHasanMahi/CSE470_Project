import { useState } from "react";
import {
  Alert, Box, Button, Chip, MenuItem, Paper, Stack, Table,
  TableBody, TableCell, TableContainer, TableHead, TablePagination,
  TableRow, TextField, Typography,
} from "@mui/material";
import { useLedger, useCreateLedgerEntry, useImportLedger } from "../../../api/ledger.api.js";
import AccountBalanceRounded from "@mui/icons-material/AccountBalanceRounded";
import TrendingDownRounded from "@mui/icons-material/TrendingDownRounded";
import TrendingUpRounded from "@mui/icons-material/TrendingUpRounded";
import { StatCard } from "../components/SharedUI.jsx";
import { useGetMyWallets, useMe } from "../../../api/users.api.js";

import LedgerPaymentForm from "../components/LedgerPaymentForm.jsx";

const METHODS = ['CASH', 'CARD', 'BANK TRANSFER', 'MOBILE BANKING', 'WALLET'];
const empty = { amount: '', direction: 'OUT', paymentMethod: 'CARD', occurredAt: '', description: '' };
const formatCurrency = (value) =>
  new Intl.NumberFormat("en-BD", {
    style: "currency",
    currency: "BDT",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(value) || 0);
const STATUS_COLORS = {
  COMPLETED: "success",
  PENDING: "warning",
  FAILED: "error",
  REVERSED: "default",
};
const TYPE_COLORS = {
  Salary: "primary",
  Recurring: "info",
  Imported: "warning",
  Wallet: "secondary",
  Manual: "default",
};
const transactionType = (entry) => {
  const description = String(entry.description || "").toLowerCase();
  if (description.startsWith("salary ")) return "Salary";
  if (entry.source === "RECURRING") return "Recurring";
  if (entry.source === "IMPORT") return "Imported";
  if (entry.source === "TRANSACTION") return "Wallet";
  return "Manual";
};

export default function LedgerPage() {
  const [page, setPage] = useState(0);
  const { data: user } = useMe();
  const { data: wallets = [] } = useGetMyWallets();
  const { data, isLoading } = useLedger(page + 1);
  const create = useCreateLedgerEntry();
  const importCsv = useImportLedger();
  const [form, setForm] = useState(empty);
  const [result, setResult] = useState(null);
  const canRecord = [
    "manager",
    "dept_admin",
    "department_admin",
    "department_manager",
    "departmental_admin",
    "departmental_manager",
    "admin",
    "org_admin",
    "organization_admin",
  ].includes(user?.role);
  const personalWallet = wallets.find((wallet) => wallet.userId === user?.id);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = () =>
    create.mutate(form, { onSuccess: () => setForm(empty) });

  const onFile = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => importCsv.mutate({ csv: reader.result, fileName: file.name }, { onSuccess: setResult });
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <Box p={{ xs: 1.5, sm: 3 }}>
      <Typography variant="h5" gutterBottom>Transaction Ledger</Typography>

      {data && (
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: {
              xs: "1fr",
              sm: "repeat(2, minmax(0, 1fr))",
              xl: personalWallet
                ? "repeat(4, minmax(0, 1fr))"
                : "repeat(3, minmax(0, 1fr))",
            },
            gap: 1.5,
            mb: 3,
          }}
        >
          <StatCard
            label="Money in"
            value={data.totals.in}
            format={formatCurrency}
            note="Completed ledger entries"
            icon={<TrendingUpRounded fontSize="small" />}
            tone="success"
          />
          <StatCard
            label="Money out"
            value={data.totals.out}
            format={formatCurrency}
            note="Completed ledger entries"
            icon={<TrendingDownRounded fontSize="small" />}
            tone="error"
          />
          <StatCard
            label="Net ledger movement"
            value={data.totals.net}
            format={formatCurrency}
            note="Money in minus money out"
            icon={<AccountBalanceRounded fontSize="small" />}
            tone={data.totals.net >= 0 ? "primary" : "warning"}
          />
          {personalWallet && (
            <StatCard
              label="Personal wallet"
              value={personalWallet.balance}
              format={formatCurrency}
              note="Current available balance"
              icon={<AccountBalanceRounded fontSize="small" />}
              tone="primary"
            />
          )}
        </Box>
      )}

      {canRecord ? (
      <>
      <LedgerPaymentForm/>
      <Paper sx={{ p: 2, mb: 3 }}>
        <Typography variant="subtitle1" gutterBottom>Record a ledger entry (bookkeeping only, no money moves)</Typography>
        <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
          <TextField label="Amount" type="number" value={form.amount} onChange={set('amount')} />
          <TextField select label="Direction" value={form.direction} onChange={set('direction')} sx={{ minWidth: 110 }}>
            <MenuItem value="IN">IN</MenuItem><MenuItem value="OUT">OUT</MenuItem>
          </TextField>
          <TextField select label="Method" value={form.paymentMethod} onChange={set('paymentMethod')} sx={{ minWidth: 170 }}>
            {METHODS.map((m) => <MenuItem key={m} value={m}>{m}</MenuItem>)}
          </TextField>
          <TextField label="Transaction date" type="date" slotProps={{ inputLabel: { shrink: true } }} value={form.occurredAt} onChange={set('occurredAt')} sx={{ minWidth: 180 }} />
          <TextField label="Description" value={form.description} onChange={set('description')} />
          <Button variant="contained" onClick={submit} disabled={create.isPending}>Add</Button>
        </Stack>
        {create.isError && <Alert severity="error" sx={{ mt: 1 }}>{String(create.error.response?.data?.message || create.error.message)}</Alert>}
      </Paper>

      <Paper sx={{ p: 2, mb: 3 }}>
        <Typography variant="subtitle1" gutterBottom>Import from CSV</Typography>
        <Typography variant="body2" mb={1}>Columns: reference, date, description, direction, amount, paymentMethod, status</Typography>
        <Button variant="outlined" component="label">Choose CSV<input hidden type="file" accept=".csv" onChange={onFile} /></Button>
        {importCsv.isError && <Alert severity="error" sx={{ mt: 1 }}>{String(importCsv.error.response?.data?.message || importCsv.error.message)}</Alert>}
        {result && (
          <Alert severity={result.failed ? 'warning' : 'success'} sx={{ mt: 1 }}>
            Imported {result.imported}, failed {result.failed}.
            {result.errors.map((er, i) => <div key={i}>Line {er.line}: {er.error}</div>)}
          </Alert>
        )}
      </Paper>
      </>
      ) : (
        <Alert severity="info" sx={{ mb: 3 }}>
          Your ledger fills automatically from your wallet transactions, recurring payments and salary. Manual recording and CSV import are for managers and admins.
        </Alert>
      )}

      <Paper sx={{ p: { xs: 1.75, sm: 2.25 }, mb: 1.5, borderRadius: 3 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <Box>
            <Typography variant="h6" fontWeight={700}>Recent activity</Typography>
            <Typography variant="body2" color="text.secondary">
              A clear view of money in and money out
            </Typography>
          </Box>
          <Chip
            size="small"
            variant="outlined"
            label={`${data?.total || 0} entries`}
          />
        </Stack>
      </Paper>
      {isLoading ? (
        <Paper sx={{ p: 4, textAlign: "center", borderRadius: 3 }}>
          <Typography color="text.secondary">Loading ledger entries…</Typography>
        </Paper>
      ) : data?.items.length ? (
        <Paper sx={{ borderRadius: 3, overflow: "hidden" }}>
          <TableContainer sx={{ maxHeight: "70vh" }}>
            <Table stickyHeader size="medium" sx={{ minWidth: 970 }}>
              <TableHead>
                <TableRow>
                  {[
                    "Date",
                    "Transaction details",
                    "Type",
                    "Method",
                    "Status",
                    "Money in (BDT)",
                    "Money out (BDT)",
                  ].map((heading) => (
                    <TableCell
                      key={heading}
                      align={heading.startsWith("Money") ? "right" : "left"}
                      sx={{
                        bgcolor: "background.default",
                        color: "text.secondary",
                        fontWeight: 700,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {heading}
                    </TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {data.items.map((entry) => {
                  const isIncome = entry.direction === "IN";
                  const type = transactionType(entry);
                  return (
                    <TableRow
                      key={entry.id}
                      hover
                      sx={{
                        "&:last-child td": { borderBottom: 0 },
                        "&:hover": { bgcolor: "action.hover" },
                      }}
                    >
                      <TableCell sx={{ whiteSpace: "nowrap" }}>
                        {new Date(entry.occurredAt).toLocaleDateString(undefined, {
                          timeZone: "UTC",
                        })}
                      </TableCell>
                      <TableCell sx={{ minWidth: 260, maxWidth: 380 }}>
                        <Typography variant="body2" fontWeight={700} noWrap title={entry.description || entry.reference}>
                          {entry.description || "Transaction"}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" noWrap title={entry.reference}>
                          Ref {entry.reference}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          variant="outlined"
                          color={TYPE_COLORS[type]}
                          label={type}
                        />
                      </TableCell>
                      <TableCell sx={{ whiteSpace: "nowrap" }}>
                        {String(entry.paymentMethod || "").replace(/_/g, " ")}
                      </TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          color={STATUS_COLORS[entry.status] || "default"}
                          label={entry.status}
                        />
                      </TableCell>
                      <TableCell
                        align="right"
                        sx={{
                          color: isIncome ? "success.dark" : "text.disabled",
                          fontWeight: isIncome ? 700 : 400,
                          whiteSpace: "nowrap",
                        }}
                      >
                        {isIncome ? Number(entry.amount).toFixed(2) : "—"}
                      </TableCell>
                      <TableCell
                        align="right"
                        sx={{
                          color: isIncome ? "text.disabled" : "error.dark",
                          fontWeight: isIncome ? 400 : 700,
                          whiteSpace: "nowrap",
                        }}
                      >
                        {isIncome ? "—" : Number(entry.amount).toFixed(2)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
        </Paper>
      ) : (
        <Paper sx={{ p: { xs: 3, sm: 5 }, textAlign: "center", borderRadius: 3 }}>
          <Typography variant="h6" fontWeight={700}>No ledger entries yet</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            Recurring-service payments will appear here as they are recorded.
          </Typography>
        </Paper>
      )}
      {data && (
        <Paper sx={{ mt: 1.5, borderRadius: 2.5 }}>
        <TablePagination
          component="div"
          count={data?.total || 0}
          page={page}
          rowsPerPage={data?.limit || 20}
          rowsPerPageOptions={[20]}
          onPageChange={(_, nextPage) => setPage(nextPage)}
        />
        </Paper>
      )}
    </Box>
  );
}