import { useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TablePagination,
  TableRow,
  Typography,
} from "@mui/material";
import { useTeamLedger } from "../../api/ledger.api.js";
import { Caption, EmptyState, Panel, StatCard } from "./components/SharedUI.jsx";
import { money } from "./mockData.js";

const dateLabel = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
};

const amountLabel = (value) => {
  const amount = Number(value);
  return Number.isFinite(amount) ? money(amount) : "—";
};

export default function TeamLedgerPage() {
  const [page, setPage] = useState(0);
  const { data, isLoading, isFetching, error, refetch } = useTeamLedger(page + 1);
  const items = Array.isArray(data?.items) ? data.items : [];
  const scopeLabel =
    data?.scope === "organization"
      ? "Organization-wide entries"
      : data?.departmentName
        ? `${data.departmentName} department entries`
        : "Entries visible to your role";

  return (
    <Box sx={{ display: "grid", gap: 3 }}>
      <Box>
        <Typography variant="h5">Team Ledger</Typography>
        <Caption block>
          {scopeLabel}
          {isFetching && " · refreshing…"}
        </Caption>
      </Box>

      {error && (
        <Alert
          severity="error"
          action={<Button onClick={() => refetch()}>Retry</Button>}
          sx={{ borderRadius: "12px" }}
        >
          {error.response?.data?.message || "Could not load team ledger entries."}
        </Alert>
      )}

      {isLoading ? (
        <Box sx={{ py: 8, display: "grid", placeItems: "center" }}>
          <CircularProgress />
        </Box>
      ) : (
        <>
          {data?.totals && (
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                gap: 2,
              }}
            >
              <StatCard
                label="Total in"
                value={Number(data.totals.in) || 0}
                format={money}
                tone="success"
              />
              <StatCard
                label="Total out"
                value={Number(data.totals.out) || 0}
                format={money}
                tone="error"
              />
              <StatCard
                label="Net"
                value={Number(data.totals.net) || 0}
                format={money}
                tone="primary"
              />
            </Box>
          )}

          <Panel title="Entries" subtitle="Most recent team transactions first">
            {items.length === 0 ? (
              <EmptyState
                title="No team ledger entries"
                description="Completed ledger transactions for your team will appear here."
              />
            ) : (
              <Box sx={{ overflowX: "auto" }}>
                <Table size="small" sx={{ minWidth: 900 }}>
                  <TableHead>
                    <TableRow>
                      <TableCell>Date</TableCell>
                      <TableCell>Team member</TableCell>
                      <TableCell>Reference</TableCell>
                      <TableCell>Description</TableCell>
                      <TableCell>Direction</TableCell>
                      <TableCell align="right">Amount</TableCell>
                      <TableCell>Method</TableCell>
                      <TableCell>Status</TableCell>
                      <TableCell>Source</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {items.map((entry) => (
                      <TableRow key={entry.id} hover>
                        <TableCell>{dateLabel(entry.occurredAt)}</TableCell>
                        <TableCell>
                          {entry.user?.name || "—"}
                          {entry.user?.department?.name && (
                            <Caption block>{entry.user.department.name}</Caption>
                          )}
                        </TableCell>
                        <TableCell>{entry.reference || "—"}</TableCell>
                        <TableCell>{entry.description || "—"}</TableCell>
                        <TableCell>
                          <Chip
                            size="small"
                            label={entry.direction || "—"}
                            color={entry.direction === "IN" ? "success" : "default"}
                            variant="outlined"
                          />
                        </TableCell>
                        <TableCell align="right">
                          {amountLabel(entry.amount)}
                        </TableCell>
                        <TableCell>{entry.paymentMethod || "—"}</TableCell>
                        <TableCell>{entry.status || "—"}</TableCell>
                        <TableCell>{entry.source || "—"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {data?.total > 0 && (
                  <TablePagination
                    component="div"
                    count={data.total}
                    page={page}
                    rowsPerPage={data.limit || 20}
                    rowsPerPageOptions={[data.limit || 20]}
                    onPageChange={(_, nextPage) => setPage(nextPage)}
                  />
                )}
              </Box>
            )}
          </Panel>
        </>
      )}

export default function TeamLedgerPage() {
  const [page, setPage] = useState(0);
  const { data, isLoading, error } = useTeamLedger(page + 1);
  const title =
    data?.scope === "organization"
      ? "Organization Ledger"
      : data?.departmentName
        ? `${data.departmentName} Department Ledger`
        : "Department Ledger";

  return (
    <Box p={3}>
      <Typography variant="h5" gutterBottom>
        {title}
      </Typography>
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {String(error.response?.data?.message || error.message)}
        </Alert>
      )}

      {data && (
        <Stack direction="row" spacing={4} mb={2}>
          <Typography>In: {data.totals.in.toFixed(2)}</Typography>
          <Typography>Out: {data.totals.out.toFixed(2)}</Typography>
          <Typography>Net: {data.totals.net.toFixed(2)}</Typography>
        </Stack>
      )}

      <Paper sx={{ overflowX: "auto" }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              {[
                "Employee",
                "Department",
                "Date",
                "Reference",
                "Description",
                "Direction",
                "Amount",
                "Method",
                "Status",
              ].map((heading) => (
                <TableCell key={heading}>{heading}</TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={9}>Loading...</TableCell>
              </TableRow>
            )}
            {data?.items.map((entry) => (
              <TableRow key={entry.id}>
                <TableCell>{entry.user.name}</TableCell>
                <TableCell>{entry.user.department?.name || "—"}</TableCell>
                <TableCell>
                  {new Date(entry.occurredAt).toLocaleDateString()}
                </TableCell>
                <TableCell>{entry.reference}</TableCell>
                <TableCell>{entry.description || "—"}</TableCell>
                <TableCell>{entry.direction}</TableCell>
                <TableCell>{Number(entry.amount).toFixed(2)}</TableCell>
                <TableCell>{entry.paymentMethod}</TableCell>
                <TableCell>{entry.status}</TableCell>
              </TableRow>
            ))}
            {!isLoading && !error && data?.items.length === 0 && (
              <TableRow>
                <TableCell colSpan={9}>No ledger entries found.</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
        <TablePagination
          component="div"
          count={data?.total || 0}
          page={page}
          rowsPerPage={data?.limit || 20}
          rowsPerPageOptions={[20]}
          onPageChange={(_, nextPage) => setPage(nextPage)}
        />
      </Paper>
    </Box>
  );
}
