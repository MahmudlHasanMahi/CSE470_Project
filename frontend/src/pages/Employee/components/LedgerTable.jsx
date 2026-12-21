import {
    Chip, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TableSortLabel, Typography, Box
  } from "@mui/material";
  import { STATUS_COLORS, TYPE_COLORS, formatDay, transactionType } from "./ledgerMeta.js";
  
  // The statement table. Clicking a sortable header calls onSort(field).
  export default function LedgerTable({ items = [], showMember = false, sortBy, sortDir, onSort, loading, emptyText }) {
    if (loading) {
      return (
        <Paper sx={{ p: 4, textAlign: "center", borderRadius: 3 }}>
          <Typography color="text.secondary">Loading ledger entries…</Typography>
        </Paper>
      );
    }
    if (!items.length) {
      return (
        <Paper sx={{ p: { xs: 3, sm: 5 }, textAlign: "center", borderRadius: 3 }}>
          <Typography variant="h6" fontWeight={700}>No entries found</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {emptyText}
          </Typography>
        </Paper>
      );
    }
  
    const head = (label, field, align = "left") => (
      <TableCell
        key={label}
        align={align}
        sortDirection={field && sortBy === field ? sortDir : false}
        sx={{ bgcolor: "background.default", color: "text.secondary", fontWeight: 700, whiteSpace: "nowrap" }}
      >
        {field ? (
          <TableSortLabel
            active={sortBy === field}
            direction={sortBy === field ? sortDir : "asc"}
            onClick={() => onSort(field)}
          >
            {label}
          </TableSortLabel>
        ) : (
          label
        )}
      </TableCell>
    );
  
    return (
      <Paper sx={{ borderRadius: 3, overflow: "hidden" }}>
        <TableContainer sx={{ maxHeight: "70vh" }}>
          <Table stickyHeader sx={{ minWidth: showMember ? 1250 : 1000 }}>
            <TableHead>
              <TableRow>
                {head("Date", "date")}
                {head("Details", "details")}
                {showMember && head("Member")}
                {head("Category")}
                {head("Type")}
                {head("Method", "method")}
                {head("Status", "status")}
                {head("Money in (BDT)", "amount", "right")}
                {head("Money out (BDT)", "amount", "right")}
              </TableRow>
            </TableHead>
            <TableBody>
              {items.map((entry) => {
                const income = entry.direction === "IN";
                const type = transactionType(entry);
                return (
                  <TableRow key={entry.id} hover sx={{ "&:last-child td": { borderBottom: 0 } }}>
                    <TableCell sx={{ whiteSpace: "nowrap" }}>{formatDay(entry.occurredAt)}</TableCell>
                    <TableCell sx={{ minWidth: 240 }}>
                      <Box sx={{ maxWidth: 300 }}>
                        <Typography variant="body2" fontWeight={700} noWrap title={entry.description || entry.reference}>
                          {entry.description || "Transaction"}
                        </Typography>
                        <Typography
                          variant="caption"
                          color="text.secondary"
                          noWrap
                          display="block"
                          title={entry.reference}
                        >
                          Ref {entry.reference}
                        </Typography>
                      </Box>
                    </TableCell>
                    {showMember && (
                      <TableCell sx={{ minWidth: 150 }}>
                        <Typography variant="body2" noWrap>{entry.user?.name || "—"}</Typography>
                        <Typography variant="caption" color="text.secondary" noWrap display="block">
                          {entry.user?.department?.name || ""}
                        </Typography>
                      </TableCell>
                    )}
                    <TableCell>
                      {entry.category ? <Chip size="small" variant="outlined" label={entry.category.name} /> : "—"}
                    </TableCell>
                    <TableCell>
                      <Chip size="small" variant="outlined" color={TYPE_COLORS[type]} label={type} />
                    </TableCell>
                    <TableCell sx={{ whiteSpace: "nowrap" }}>
                      {String(entry.paymentMethod || "").replace(/_/g, " ")}
                    </TableCell>
                    <TableCell>
                      <Chip size="small" color={STATUS_COLORS[entry.status] || "default"} label={entry.status} />
                    </TableCell>
                    <TableCell
                      align="right"
                      sx={{ color: income ? "success.dark" : "text.disabled", fontWeight: income ? 700 : 400, whiteSpace: "nowrap" }}
                    >
                      {income ? Number(entry.amount).toFixed(2) : "—"}
                    </TableCell>
                    <TableCell
                      align="right"
                      sx={{ color: income ? "text.disabled" : "error.dark", fontWeight: income ? 400 : 700, whiteSpace: "nowrap" }}
                    >
                      {income ? "—" : Number(entry.amount).toFixed(2)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>
    );
  }