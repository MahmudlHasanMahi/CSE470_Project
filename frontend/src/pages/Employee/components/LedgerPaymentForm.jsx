import { useState } from "react";
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogContentText,
  DialogTitle, MenuItem, Paper, TextField, Typography,
} from "@mui/material";
import { useGetMyWallets, useMe, useRecurringRecipients } from "../../../api/users.api.js";
import { useCategories } from "../../../api/categories.api.js";
import { useSendLedgerPayment } from "../../../api/ledger.api.js";

const METHODS = ["WALLET", "BANK TRANSFER", "MOBILE BANKING", "CARD", "CASH"];
const EMPTY = {
  kind: "SALARY",
  departmentId: "",
  recipientUserId: "",
  recipient: "",
  categoryId: "",
  amount: "",
  paymentMethod: "WALLET",
  note: "",
};
const currency = (value) =>
  new Intl.NumberFormat("en-BD", { style: "currency", currency: "BDT" }).format(Number(value) || 0);

export default function LedgerPaymentForm() {
  const { data: user } = useMe();
  const isOrgAdmin = ["admin", "org_admin", "organization_admin"].includes(user?.role);
  const { data: recipientData } = useRecurringRecipients(Boolean(user));
  const { data: expenseCategories = [] } = useCategories("expense");
  const { data: myWallets = [] } = useGetMyWallets();
  const send = useSendLedgerPayment();
  const [form, setForm] = useState(EMPTY);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const departments = recipientData?.departments || [];
  const departmentId = isOrgAdmin
    ? form.departmentId || departments[0]?.id || ""
    : departments[0]?.id || "";
  const department = departments.find((item) => item.id === departmentId);
  const walletBalance =
    department?.wallet?.balance ?? myWallets.find((wallet) => wallet.departmentId === departmentId)?.balance;

  const categories = expenseCategories.filter((category) => !category.userId);
  const preferredName = form.kind === "SALARY" ? "Payroll" : "Other";
  const defaultCategory = categories.find(
    (category) => category.name.toLowerCase() === preferredName.toLowerCase(),
  );
  const categoryId = form.categoryId || defaultCategory?.id || "";

  const employees = (recipientData?.employees || []).filter(
    (employee) => employee.departmentId === departmentId,
  );
  const selectedEmployee = employees.find((employee) => employee.id === form.recipientUserId);
  const payee = form.kind === "SALARY" ? selectedEmployee?.name : form.recipient.trim();

  const canSend =
    Number(form.amount) > 0 &&
    Boolean(departmentId && categoryId && payee) &&
    !send.isPending;

  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));
  const changeKind = (event) =>
    setForm((current) => ({
      ...current,
      kind: event.target.value,
      recipientUserId: "",
      recipient: "",
      categoryId: "",
    }));

  const submit = () => {
    setConfirmOpen(false);
    send.mutate(
      {
        kind: form.kind,
        departmentId,
        categoryId,
        amount: form.amount,
        paymentMethod: form.paymentMethod,
        note: form.note,
        ...(form.kind === "SALARY"
          ? { recipientUserId: form.recipientUserId }
          : { recipient: form.recipient }),
      },
      { onSuccess: () => setForm(EMPTY) },
    );
  };

  return (
    <Paper sx={{ p: 2, mb: 3, borderRadius: 3 }}>
      <Typography variant="subtitle1" fontWeight={700}>Send money</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        {department?.wallet?.name
          ? `Paying from ${department.wallet.name}${walletBalance != null ? ` · balance ${currency(walletBalance)}` : ""}`
          : "Pay an employee's salary or a department expense from the department wallet."}
      </Typography>

      <Box
        sx={{
          display: "grid",
          gap: 1,
          gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)", lg: "repeat(3, 1fr)" },
        }}
      >
        {isOrgAdmin && (
          <TextField
            select
            size="small"
            label="Department"
            value={departmentId}
            onChange={(event) =>
              setForm((current) => ({ ...current, departmentId: event.target.value, recipientUserId: "" }))
            }
          >
            {departments.map((item) => (
              <MenuItem key={item.id} value={item.id}>{item.name}</MenuItem>
            ))}
          </TextField>
        )}

        <TextField select size="small" label="Purpose" value={form.kind} onChange={changeKind}>
          <MenuItem value="SALARY">Pay an employee (salary)</MenuItem>
          <MenuItem value="DEPARTMENTAL">Department purchase or vendor payment</MenuItem>
        </TextField>

        {form.kind === "SALARY" ? (
          <TextField
            select
            size="small"
            label="To (employee)"
            value={form.recipientUserId}
            onChange={set("recipientUserId")}
            disabled={!employees.length}
            helperText={employees.length ? "Money goes to the employee's wallet." : "No employees in this department."}
          >
            {employees.map((employee) => (
              <MenuItem key={employee.id} value={employee.id}>{employee.name}</MenuItem>
            ))}
          </TextField>
        ) : (
          <TextField
            size="small"
            label="To (vendor or purpose)"
            placeholder="e.g. Office supplies, courier shipment"
            value={form.recipient}
            onChange={set("recipient")}
          />
        )}

        <TextField select size="small" label="Category" value={categoryId} onChange={set("categoryId")}>
          {categories.map((category) => (
            <MenuItem key={category.id} value={category.id}>{category.name}</MenuItem>
          ))}
        </TextField>
        <TextField
          size="small"
          label="Amount (BDT)"
          type="number"
          value={form.amount}
          onChange={set("amount")}
          inputProps={{ min: 0.01, step: 0.01 }}
        />
        <TextField select size="small" label="Method" value={form.paymentMethod} onChange={set("paymentMethod")}>
          {METHODS.map((method) => (
            <MenuItem key={method} value={method}>{method}</MenuItem>
          ))}
        </TextField>
        <TextField
          size="small"
          label="Note (optional)"
          value={form.note}
          onChange={set("note")}
          inputProps={{ maxLength: 200 }}
          sx={{ gridColumn: { lg: "span 2" } }}
        />
        <Button
          variant="contained"
          onClick={() => setConfirmOpen(true)}
          disabled={!canSend}
          sx={{ minHeight: 40, borderRadius: 2 }}
        >
          Send money
        </Button>
      </Box>

      {send.isError && (
        <Alert severity="error" sx={{ mt: 2 }}>
          {send.error?.response?.data?.message || send.error?.message}
        </Alert>
      )}
      {send.isSuccess && (
        <Alert severity="success" sx={{ mt: 2 }} onClose={() => send.reset()}>
          Sent {currency(send.data.amount)} to {send.data.recipient}. Reference {send.data.reference}.
        </Alert>
      )}

      <Dialog open={confirmOpen} onClose={() => setConfirmOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Send this payment?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {currency(form.amount)} will leave the department wallet and go to {payee}. This cannot be undone.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={submit}>Confirm</Button>
        </DialogActions>
      </Dialog>
    </Paper>
  );
}