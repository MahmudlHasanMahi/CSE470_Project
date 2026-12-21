import { useState } from "react";
import { Alert, Box, Button, MenuItem, Paper, Stack, TextField, Typography } from "@mui/material";
import AttachFileRounded from "@mui/icons-material/AttachFileRounded";
import { useCreateTicket, useSupportTransactions } from "../../../api/support.api.js";
import { CATEGORIES, TXN_CATEGORIES } from "./supportMeta.js";

const EMPTY = { subject: "", category: "TRANSACTION_DISPUTE", txnReference: "", message: "" };
const MAX_FILE = 5 * 1024 * 1024;

export default function NewTicketForm({ onCreated, onCancel }) {
  const [form, setForm] = useState(EMPTY);
  const [file, setFile] = useState(null);
  const [validationError, setValidationError] = useState("");
  const create = useCreateTicket();

  const showTxn = TXN_CATEGORIES.includes(form.category);
  const { data: transactions = [] } = useSupportTransactions(showTxn);
  const isDispute = form.category === "TRANSACTION_DISPUTE";
  const fileTooBig = Boolean(file && file.size > MAX_FILE);
  const messageLength = form.message.trim().length;

  const set = (key) => (event) => {
    setForm((current) => ({ ...current, [key]: event.target.value }));
    setValidationError("");
  };

  const submit = () => {
    if (form.subject.trim().length < 3) {
      setValidationError("Topic must be at least 3 characters.");
      return;
    }
    if (messageLength < 10) {
      setValidationError("Describe the issue using at least 10 non-space characters.");
      return;
    }
    if (isDispute && !form.txnReference) {
      setValidationError("Choose the transaction you are disputing.");
      return;
    }
    if (fileTooBig) return;
    setValidationError("");

    const body = new FormData();
    body.append("subject", form.subject);
    body.append("category", form.category);
    body.append("message", form.message);
    if (showTxn && form.txnReference) body.append("txnReference", form.txnReference);
    if (file) body.append("file", file);
    create.mutate(body, {
      onSuccess: (ticket) => {
        setForm(EMPTY);
        setFile(null);
        setValidationError("");
        onCreated(ticket.id);
      },
    });
  };

  return (
    <Paper sx={{ p: { xs: 2, sm: 3 }, borderRadius: 3 }}>
      <Typography variant="h6" fontWeight={700}>New support ticket</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Tell us what went wrong. Your manager or an admin will reply here, and you can follow the status.
      </Typography>

      <Stack spacing={2}>
        <TextField
          select
          size="small"
          label="What is this about?"
          value={form.category}
          onChange={set("category")}
        >
          {CATEGORIES.map((category) => (
            <MenuItem key={category.value} value={category.value}>{category.label}</MenuItem>
          ))}
        </TextField>

        {showTxn && (
          <TextField
            select
            size="small"
            label={isDispute ? "Transaction you are disputing" : "Related transaction (optional)"}
            value={form.txnReference}
            onChange={set("txnReference")}
            helperText={transactions.length ? "" : "No transactions found on your account yet."}
          >
            {!isDispute && <MenuItem value="">None</MenuItem>}
            {transactions.map((txn) => (
              <MenuItem key={txn.reference} value={txn.reference}>
                {txn.reference} · {txn.description || txn.type} · ৳{Number(txn.amount).toFixed(2)} ·{" "}
                {new Date(txn.occurredAt).toLocaleDateString()}
              </MenuItem>
            ))}
          </TextField>
        )}

        <TextField
          size="small"
          label="Topic"
          placeholder="e.g. Charged twice for Netflix"
          value={form.subject}
          onChange={set("subject")}
          inputProps={{ maxLength: 120 }}
        />
        <TextField
          label="Describe the issue"
          multiline
          minRows={4}
          value={form.message}
          onChange={set("message")}
          inputProps={{ maxLength: 2000 }}
          helperText={`${messageLength}/2000${
            messageLength < 10 ? " · enter at least 10 non-space characters" : ""
          }`}
        />

        <Box>
          <Button component="label" size="small" startIcon={<AttachFileRounded />} variant="outlined">
            {file ? file.name : "Attach evidence (optional)"}
            <input
              hidden
              type="file"
              accept="image/png,image/jpeg,application/pdf"
              onChange={(event) => {
                setFile(event.target.files[0] || null);
                setValidationError("");
              }}
            />
          </Button>
          <Typography variant="caption" color="text.secondary" sx={{ ml: 1 }}>
            PNG, JPG or PDF, up to 5 MB
          </Typography>
          {fileTooBig && <Alert severity="error" sx={{ mt: 1 }}>That file is larger than 5 MB.</Alert>}
        </Box>

        {validationError && <Alert severity="warning">{validationError}</Alert>}
        {create.isError && (
          <Alert severity="error">
            {create.error?.response?.data?.message || create.error?.message}
          </Alert>
        )}

        <Stack direction="row" spacing={1} justifyContent="flex-end">
          <Button onClick={onCancel}>Cancel</Button>
          <Button variant="contained" onClick={submit} disabled={create.isPending}>
            {create.isPending ? "Submitting…" : "Submit ticket"}
          </Button>
        </Stack>
      </Stack>
    </Paper>
  );
}