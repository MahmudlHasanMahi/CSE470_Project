import { useState } from "react";
import { Alert, Box, Chip, Paper, Stack, TablePagination, Typography } from "@mui/material";
import AccountBalanceRounded from "@mui/icons-material/AccountBalanceRounded";
import TrendingDownRounded from "@mui/icons-material/TrendingDownRounded";
import TrendingUpRounded from "@mui/icons-material/TrendingUpRounded";
import { useTeamLedger } from "../../api/ledger.api.js";
import { useMe } from "../../api/users.api.js";
import { StatCard } from "../Employee/components/SharedUI.jsx";
import LedgerFilters from "../Employee/components/LedgerFilters.jsx";
import LedgerTable from "../Employee/components/LedgerTable.jsx";
import { EMPTY_FILTERS, formatCurrency, nextSort } from "../Employee/components/ledgerMeta.js";

export default function TeamLedgerPage() {
  const [page, setPage] = useState(0);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const { data: user } = useMe();
  const { data, isLoading, isError, error } = useTeamLedger(page + 1, 20, filters);

  const update = (patch) => {
    setFilters((current) => ({ ...current, ...patch }));
    setPage(0);
  };

  const scopeLabel =
    data?.scope === "organization" ? "Organization-wide" : data?.departmentName ? `${data.departmentName} department` : "";
  const ownerLabel = `${scopeLabel || "Team"} Â· prepared by ${user?.name || ""}`;

  return (
    <Box p={{ xs: 1.5, sm: 3 }}>
      <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mb: 0.5 }}>
        <Typography variant="h5">Team Ledger</Typography>
        {scopeLabel && <Chip size="small" color="primary" variant="outlined" label={scopeLabel} />}
      </Stack>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Every member's money in and out, searchable and printable. This page is read-only.
      </Typography>

      {data && (
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", sm: "repeat(3, minmax(0, 1fr))" },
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
        </Box>
      )}

      <LedgerFilters filters={filters} onChange={update} team ownerLabel={ownerLabel} total={data?.total || 0} />

      {isError && (
        <Alert severity="error" sx={{ mb: 1.5 }}>
          {error?.response?.data?.message || error?.message}
        </Alert>
      )}

      <LedgerTable
        items={data?.items}
        loading={isLoading}
        showMember
        sortBy={filters.sortBy}
        sortDir={filters.sortDir}
        onSort={(field) => update(nextSort(filters, field))}
        emptyText="No team entries match. Try different filters, or clear them."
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