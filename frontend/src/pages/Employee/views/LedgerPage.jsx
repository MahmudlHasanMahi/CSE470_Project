import { useState } from "react";
import {
  Alert, Box, Button, Collapse, MenuItem, Paper, Stack, TablePagination, TextField, Typography,
} from "@mui/material";
import AccountBalanceRounded from "@mui/icons-material/AccountBalanceRounded";
import TrendingDownRounded from "@mui/icons-material/TrendingDownRounded";
import TrendingUpRounded from "@mui/icons-material/TrendingUpRounded";
import BuildRounded from "@mui/icons-material/BuildRounded";
import { useLedger, useCreateLedgerEntry, useImportLedger } from "../../../api/ledger.api.js";
import { useGetMyWallets, useMe } from "../../../api/users.api.js";
import { useCategories } from "../../../api/categories.api.js";
import { StatCard } from "../components/SharedUI.jsx";
import LedgerFilters from "../components/LedgerFilters.jsx";
import LedgerTable from "../components/LedgerTable.jsx";
import LedgerPaymentForm from "../components/LedgerPaymentForm.jsx";
import { EMPTY_FILTERS, METHOD_OPTIONS, formatCurrency, nextSort } from "../components/ledgerMeta.js";

const EMPTY_ENTRY = { amount: "", direction: "OUT", paymentMethod: "CARD", occurredAt: "", categoryId: "", description: "" };
const RECORDER_ROLES = [
  "manager", "dept_admin", "department_admin", "department_manager",
  "departmental_admin", "departmental_manager", "admin", "org_admin", "organization_admin",
];

export default function LedgerPage() {
  const [page, setPage] = useState(0);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [entry, setEntry] = useState(EMPTY_ENTRY);
  const [importResult, setImportResult] = useState(null);

  const { data: user } = useMe();
  const { data: wallets = [] } = useGetMyWallets();
  const { data: categories = [] } = useCategories();
  const { data, isLoading, isError, error } = useLedger(page + 1, 20, filters);
  const create = useCreateLedgerEntry();
  const importCsv = useImportLedger();

  const canRecord = RECORDER_ROLES.includes(user?.role);
  const personalWallet = wallets.find((wallet) => wallet.userId === user?.id);

  // Any filter change goes back to the first page
  const update = (patch) => {
    setFilters((current) => ({ ...current, ...patch }));
    setPage(0);
  };

  const setField = (key) => (event) => setEntry((current) => ({ ...current, [key]: event.target.value }));
  const submitEntry = () =>
    create.mutate(
      { ...entry, categoryId: entry.categoryId || undefined },
      { onSuccess: () => setEntry(EMPTY_ENTRY) },
    );
  const onFile = (event) => {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () =>
      importCsv.mutate({ csv: reader.result, fileName: file.name }, { onSuccess: setImportResult });
    reader.readAsText(file);
    event.target.value = "";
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
              xl: personalWallet ? "repeat(4, minmax(0, 1fr))" : "repeat(3, minmax(0, 1fr))",
            },
            gap: 1.5,
            mb: 2,
          }}
        >
          <StatCard
            label="Money in"
            value={data.totals.in}
            format={formatCurrency}
            note="Completed entries in this view"
            icon={<TrendingUpRounded fontSize="small" />}
            tone="success"
          />
          <StatCard
            label="Money out"
            value={data.totals.out}
            format={formatCurrency}
            note="Completed entries in this view"
            icon={<TrendingDownRounded fontSize="small" />}
            tone="error"
          />
          <StatCard
            label="Net movement"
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
        <Paper sx={{ p: 1.5, mb: 1.5, borderRadius: 3 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Box>
              <Typography variant="subtitle1" fontWeight={700}>Manager tools</Typography>
              <Typography variant="body2" color="text.secondary">
                Send money, record an entry, or import a CSV file.
              </Typography>
            </Box>
            <Button variant="outlined" startIcon={<BuildRounded />} onClick={() => setToolsOpen((open) => !open)}>
              {toolsOpen ? "Hide tools" : "Show tools"}
            </Button>
          </Stack>
          <Collapse in={toolsOpen} unmountOnExit>
            <Box sx={{ mt: 2 }}>
              <LedgerPaymentForm />

              <Paper variant="outlined" sx={{ p: 2, mb: 2, borderRadius: 3 }}>
                <Typography variant="subtitle1" fontWeight={700} gutterBottom>
                  Record a ledger entry (bookkeeping only, no money moves)
                </Typography>
                <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
                  <TextField size="small" label="Amount" type="number" value={entry.amount} onChange={setField("amount")} />
                  <TextField size="small" select label="Direction" value={entry.direction} onChange={setField("direction")} sx={{ minWidth: 110 }}>
                    <MenuItem value="IN">IN</MenuItem>
                    <MenuItem value="OUT">OUT</MenuItem>
                  </TextField>
                  <TextField size="small" select label="Method" value={entry.paymentMethod} onChange={setField("paymentMethod")} sx={{ minWidth: 170 }}>
                    {METHOD_OPTIONS.map((method) => (
                      <MenuItem key={method} value={method}>{method}</MenuItem>
                    ))}
                  </TextField>
                  <TextField size="small" select label="Category (optional)" value={entry.categoryId} onChange={setField("categoryId")} sx={{ minWidth: 190 }}>
                    <MenuItem value="">None</MenuItem>
                    {categories.map((category) => (
                      <MenuItem key={category.id} value={category.id}>{category.name}</MenuItem>
                    ))}
                  </TextField>
                  <TextField
                    size="small"
                    label="Transaction date"
                    type="date"
                    slotProps={{ inputLabel: { shrink: true } }}
                    value={entry.occurredAt}
                    onChange={setField("occurredAt")}
                    sx={{ minWidth: 180 }}
                  />
                  <TextField size="small" label="Description" value={entry.description} onChange={setField("description")} />
                  <Button variant="contained" onClick={submitEntry} disabled={create.isPending}>Add</Button>
                </Stack>
                {create.isError && (
                  <Alert severity="error" sx={{ mt: 1 }}>
                    {String(create.error.response?.data?.message || create.error.message)}
                  </Alert>
                )}
              </Paper>

              <Paper variant="outlined" sx={{ p: 2, borderRadius: 3 }}>
                <Typography variant="subtitle1" fontWeight={700} gutterBottom>Import from CSV</Typography>
                <Typography variant="body2" mb={1}>
                  Columns: reference, date, description, direction, amount, paymentMethod, status, category.
                  The last two are optional.
                </Typography>
                <Button variant="outlined" component="label">
                  Choose CSV<input hidden type="file" accept=".csv" onChange={onFile} />
                </Button>
                {importCsv.isError && (
                  <Alert severity="error" sx={{ mt: 1 }}>
                    {String(importCsv.error.response?.data?.message || importCsv.error.message)}
                  </Alert>
                )}
                {importResult && (
                  <Alert severity={importResult.failed ? "warning" : "success"} sx={{ mt: 1 }}>
                    Imported {importResult.imported}, failed {importResult.failed}.
                    {importResult.errors.map((item, index) => (
                      <div key={index}>Line {item.line}: {item.error}</div>
                    ))}
                  </Alert>
                )}
              </Paper>
            </Box>
          </Collapse>
        </Paper>
      ) : (
        <Alert severity="info" sx={{ mb: 1.5 }}>
          Your ledger fills automatically from your wallet transactions, recurring payments and salary. Manual
          recording and CSV import are for managers and admins.
        </Alert>
      )}

      <LedgerFilters
        filters={filters}
        onChange={update}
        ownerLabel={user ? `${user.name}${user.department ? ` · ${user.department}` : ""}` : ""}
        total={data?.total || 0}
      />

      {isError && (
        <Alert severity="error" sx={{ mb: 1.5 }}>
          {error?.response?.data?.message || error?.message}
        </Alert>
      )}

      <LedgerTable
        items={data?.items}
        loading={isLoading}
        sortBy={filters.sortBy}
        sortDir={filters.sortDir}
        onSort={(field) => update(nextSort(filters, field))}
        emptyText="Try different filters, or clear them to see everything."
      />

      {data && (
        <Paper sx={{ mt: 1.5, borderRadius: 2.5 }}>
          <TablePagination
            component="div"
            count={data.total || 0}
            page={page}
            rowsPerPage={data.limit || 20}
            rowsPerPageOptions={[20]}
            onPageChange={(_, next) => setPage(next)}
          />
        </Paper>
      )}
    </Box>
  );
}