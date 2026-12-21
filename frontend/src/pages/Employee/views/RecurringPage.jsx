import { useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  FormControlLabel,
  MenuItem,
  Paper,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import {
  useRecurring,
  useCreateRecurring,
  useSetRecurringStatus,
} from "../../../api/recurring.api.js";

const METHODS = ["CASH", "CARD", "BANK TRANSFER", "MOBILE BANKING", "WALLET"];
const FREQS = ["DAILY", "WEEKLY", "MONTHLY", "YEARLY"];
const HEADERS = [
  "Name",
  "Recipient",
  "Amount",
  "Method",
  "Frequency",
  "Next due",
  "Ends",
  "Status",
  "",
];
const empty = {
  name: "",
  recipient: "",
  amount: "",
  paymentMethod: "CARD",
  frequency: "MONTHLY",
  startDate: "",
  endDate: "",
  autoPay: true,
};

// Form has its own state, so typing re-renders only the form, not the table.
function RecurringForm() {
  const create = useCreateRecurring();
  const [form, setForm] = useState(empty);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = () =>
    create.mutate(
      { ...form, endDate: form.endDate || null },
      { onSuccess: () => setForm(empty) },
    );

  return (
    <Paper sx={{ p: 2, mb: 3 }}>
      <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
        <TextField label="Name" value={form.name} onChange={set("name")} />
        <TextField
          label="Recipient"
          value={form.recipient}
          onChange={set("recipient")}
        />
        <TextField
          label="Amount"
          type="number"
          value={form.amount}
          onChange={set("amount")}
        />

        <TextField
          select
          label="Method"
          value={form.paymentMethod}
          onChange={set("paymentMethod")}
          sx={{ minWidth: 170 }}
        >
          {METHODS.map((m) => (
            <MenuItem key={m} value={m}>
              {m}
            </MenuItem>
          ))}
        </TextField>

        <TextField
          select
          label="Frequency"
          value={form.frequency}
          onChange={set("frequency")}
          sx={{ minWidth: 130 }}
        >
          {FREQS.map((f) => (
            <MenuItem key={f} value={f}>
              {f}
            </MenuItem>
          ))}
        </TextField>

        <TextField
          label="Start date"
          type="date"
          slotProps={{ inputLabel: { shrink: true } }}
          value={form.startDate}
          onChange={set("startDate")}
          sx={{ minWidth: 180 }}
        />
        <TextField
          label="End date (optional)"
          type="date"
          slotProps={{ inputLabel: { shrink: true } }}
          value={form.endDate}
          onChange={set("endDate")}
          sx={{ minWidth: 180 }}
        />
        <FormControlLabel
          control={
            <Switch
              checked={form.autoPay}
              onChange={(e) =>
                setForm((f) => ({ ...f, autoPay: e.target.checked }))
              }
            />
          }
          label="Auto-pay"
        />

        <Button
          variant="contained"
          onClick={submit}
          disabled={create.isPending}
        >
          Schedule
        </Button>
      </Stack>
      {create.isError && (
        <Alert severity="error" sx={{ mt: 1 }}>
          {String(create.error.response?.data?.message || create.error.message)}
        </Alert>
      )}
    </Paper>
  );
}

export default function RecurringPage() {
  const { data, isLoading } = useRecurring();
  const setStatus = useSetRecurringStatus();

  // Format rows once per data change, not on every render.
  const rows = useMemo(
    () =>
      (data ?? []).map((r) => ({
        ...r,
        amountText: Number(r.amount).toFixed(2),
        nextDueText: new Date(r.nextDueDate).toLocaleDateString(),
        endText: r.endDate ? new Date(r.endDate).toLocaleDateString() : "-",
      })),
    [data],
  );

  const changeStatus = (id, status) => setStatus.mutate({ id, status });

  return (
    <Box p={3}>
      <Typography variant="h5" gutterBottom>
        Recurring Payments
      </Typography>

      <RecurringForm />

      {setStatus.isError && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {String(
            setStatus.error.response?.data?.message || setStatus.error.message,
          )}
        </Alert>
      )}

      <Table size="small">
        <TableHead>
          <TableRow>
            {HEADERS.map((h) => (
              <TableCell key={h}>{h}</TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {isLoading && (
            <TableRow>
              <TableCell colSpan={9}>Loading...</TableCell>
            </TableRow>
          )}
          {rows.map((r) => (
            <TableRow key={r.id}>
              <TableCell>{r.name}</TableCell>
              <TableCell>{r.recipient}</TableCell>
              <TableCell>{r.amountText}</TableCell>
              <TableCell>{r.paymentMethod}</TableCell>
              <TableCell>{r.frequency}</TableCell>
              <TableCell>{r.nextDueText}</TableCell>
              <TableCell>{r.endText}</TableCell>
              <TableCell>{r.status}</TableCell>
              <TableCell>
                {r.status === "ACTIVE" && (
                  <Button
                    size="small"
                    onClick={() => changeStatus(r.id, "PAUSED")}
                  >
                    Pause
                  </Button>
                )}
                {r.status === "PAUSED" && (
                  <Button
                    size="small"
                    onClick={() => changeStatus(r.id, "ACTIVE")}
                  >
                    Resume
                  </Button>
                )}
                {["ACTIVE", "PAUSED"].includes(r.status) && (
                  <Button
                    size="small"
                    color="error"
                    onClick={() => changeStatus(r.id, "CANCELLED")}
                  >
                    Cancel
                  </Button>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Box>
  );
}
