import { useEffect, useState } from "react";
import {
  Alert, Badge, Box, Button, Collapse, InputAdornment, Menu, MenuItem, Paper, Stack, TextField, Typography,
} from "@mui/material";
import SearchRounded from "@mui/icons-material/SearchRounded";
import TuneRounded from "@mui/icons-material/TuneRounded";
import FileDownloadRounded from "@mui/icons-material/FileDownloadRounded";
import { useCategories } from "../../../api/categories.api.js";
import { fetchLedgerExport } from "../../../api/ledger.api.js";
import { downloadCsv, printStatement, describeFilters } from "../../../utils/ledgerExport.js";
import {
  EMPTY_FILTERS, METHOD_OPTIONS, SORT_OPTIONS, SOURCE_OPTIONS, STATUS_OPTIONS, countActiveFilters,
} from "./ledgerMeta.js";

// Lets a select show the text of its "any" option instead of looking empty.
const SHOW_EMPTY = { select: { displayEmpty: true }, inputLabel: { shrink: true } };

// Search box, advanced filters, sorting and export for the Ledger and the Team Ledger.
// onChange receives only what changed, e.g. onChange({ status: "FAILED" }).
export default function LedgerFilters({ filters, onChange, team = false, ownerLabel = "", total = 0 }) {
  const { data: categories = [] } = useCategories();
  const [text, setText] = useState(filters.q);
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const active = countActiveFilters(filters);
  const set = (key) => (event) => onChange({ [key]: event.target.value });

  // Wait until the user stops typing before searching
  useEffect(() => {
    const timer = setTimeout(() => {
      if (text !== filters.q) onChange({ q: text });
    }, 400);
    return () => clearTimeout(timer);
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps
  // Keep the box in step when filters are cleared from outside
  useEffect(() => setText(filters.q), [filters.q]);

  const runExport = async (kind) => {
    setAnchor(null);
    setNotice(null);
    setBusy(true);
    try {
      const data = await fetchLedgerExport(team, filters);
      if (!data.items.length) {
        setNotice({ severity: "info", text: "There is nothing to export with these filters." });
        return;
      }
      if (kind === "csv") downloadCsv(data, { team });
      else printStatement(data, { team, ownerLabel, filterLines: describeFilters(filters, categories) });
      if (data.truncated) {
        setNotice({
          severity: "warning",
          text: `Only the first ${data.items.length} of ${data.total} entries were exported. Narrow the filters to export the rest.`,
        });
      }
    } catch (error) {
      setNotice({ severity: "error", text: error.response?.data?.message || error.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Paper sx={{ p: { xs: 1.5, sm: 2 }, mb: 1.5, borderRadius: 3 }}>
      <Stack direction={{ xs: "column", md: "row" }} spacing={1} alignItems={{ md: "center" }}>
        <TextField
          size="small"
          fullWidth
          placeholder={team ? "Search details, reference, category or member" : "Search details, reference or category"}
          value={text}
          onChange={(event) => setText(event.target.value)}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start"><SearchRounded fontSize="small" /></InputAdornment>
              ),
            },
          }}
        />
        <Stack direction="row" spacing={1} flexShrink={0}>
          <Badge badgeContent={active} color="primary">
            <Button variant="outlined" startIcon={<TuneRounded />} onClick={() => setOpen((value) => !value)}>
              Filters
            </Button>
          </Badge>
          {active > 0 && (
            <Button onClick={() => onChange(EMPTY_FILTERS)}>Clear</Button>
          )}
          <Button
            variant="contained"
            startIcon={<FileDownloadRounded />}
            onClick={(event) => setAnchor(event.currentTarget)}
            disabled={busy}
          >
            {busy ? "Preparing…" : "Export"}
          </Button>
          <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
            <MenuItem onClick={() => runExport("csv")}>Download CSV (for Excel)</MenuItem>
            <MenuItem onClick={() => runExport("print")}>Print or save as PDF (billing copy)</MenuItem>
          </Menu>
        </Stack>
      </Stack>

      <Collapse in={open} unmountOnExit>
        <Box
          sx={{
            display: "grid",
            gap: 1,
            mt: 1.5,
            gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)", lg: "repeat(4, 1fr)" },
          }}
        >
          <TextField size="small" type="date" label="From" slotProps={{ inputLabel: { shrink: true } }} value={filters.from} onChange={set("from")} />
          <TextField size="small" type="date" label="To" slotProps={{ inputLabel: { shrink: true } }} value={filters.to} onChange={set("to")} />
          <TextField size="small" type="number" label="Min amount" value={filters.minAmount} onChange={set("minAmount")} inputProps={{ min: 0 }} />
          <TextField size="small" type="number" label="Max amount" value={filters.maxAmount} onChange={set("maxAmount")} inputProps={{ min: 0 }} />

          <TextField size="small" select label="Money" value={filters.direction} onChange={set("direction")} slotProps={SHOW_EMPTY}>
            <MenuItem value="">In and out</MenuItem>
            <MenuItem value="IN">Money in</MenuItem>
            <MenuItem value="OUT">Money out</MenuItem>
          </TextField>
          <TextField size="small" select label="Status" value={filters.status} onChange={set("status")} slotProps={SHOW_EMPTY}>
            <MenuItem value="">Any status</MenuItem>
            {STATUS_OPTIONS.map((status) => (
              <MenuItem key={status} value={status}>{status}</MenuItem>
            ))}
          </TextField>
          <TextField size="small" select label="Payment method" value={filters.method} onChange={set("method")} slotProps={SHOW_EMPTY}>
            <MenuItem value="">Any method</MenuItem>
            {METHOD_OPTIONS.map((option) => (
              <MenuItem key={option} value={option}>{option}</MenuItem>
            ))}
          </TextField>
          <TextField size="small" select label="Category" value={filters.categoryId} onChange={set("categoryId")} slotProps={SHOW_EMPTY}>
            <MenuItem value="">Any category</MenuItem>
            <MenuItem value="none">Uncategorized</MenuItem>
            {categories.map((category) => (
              <MenuItem key={category.id} value={category.id}>{category.name}</MenuItem>
            ))}
          </TextField>

          <TextField size="small" select label="Type" value={filters.source} onChange={set("source")} slotProps={SHOW_EMPTY}>
            <MenuItem value="">Any type</MenuItem>
            {SOURCE_OPTIONS.map((option) => (
              <MenuItem key={option.value} value={option.value}>{option.label}</MenuItem>
            ))}
          </TextField>
          <TextField size="small" select label="Sort by" value={filters.sortBy} onChange={set("sortBy")}>
            {SORT_OPTIONS.map((option) => (
              <MenuItem key={option.value} value={option.value}>{option.label}</MenuItem>
            ))}
          </TextField>
          <TextField size="small" select label="Order" value={filters.sortDir} onChange={set("sortDir")}>
            <MenuItem value="desc">Newest or largest first</MenuItem>
            <MenuItem value="asc">Oldest or smallest first</MenuItem>
          </TextField>
        </Box>
      </Collapse>

      <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>
        {total} entr{total === 1 ? "y" : "ies"} match{total === 1 ? "es" : ""}
        {active > 0 ? " your filters" : ""}. Cards above show completed entries only.
      </Typography>
      {notice && (
        <Alert severity={notice.severity} sx={{ mt: 1 }} onClose={() => setNotice(null)}>
          {notice.text}
        </Alert>
      )}
    </Paper>
  );
}