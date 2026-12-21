import { useState } from "react";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Divider,
  Menu,
  MenuItem,
  Stack,
} from "@mui/material";
import {
  useContinueRecurring,
  useSetRecurringStatus,
  usePayRecurring,
} from "../../../api/recurring.api.js";
import { useMarkPaymentNotificationRead } from "../../../api/payment-notifications.api.js";

export default function PaymentAlertActions({ notification, recurringPayment }) {
  const [actionAnchor, setActionAnchor] = useState(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const continueRecurring = useContinueRecurring();
  const setStatus = useSetRecurringStatus();
  const payRecurring = usePayRecurring();
  const markRead = useMarkPaymentNotificationRead();

  const status = recurringPayment?.status;
  const showContinue =
    (status === "COMPLETED" || Boolean(recurringPayment?.endDate)) &&
    status !== "CANCELLED";
  const canMarkPaid =
    status === "ACTIVE" &&
    recurringPayment?.autoPay === false &&
    notification.type !== "ENDING" &&
    new Date(notification.dueDate) <= new Date();
  const busy =
    continueRecurring.isPending || setStatus.isPending || payRecurring.isPending;

  // Closes the menu, runs one action, and shows any server error under the button
  const run = async (action) => {
    setErrorMessage("");
    setActionAnchor(null);
    try {
      await action();
    } catch (error) {
      setErrorMessage(error.response?.data?.message || error.message);
    }
  };

  if (notification.isRead) return null;

  return (
    <>
      <Stack
        direction="row"
        alignItems="center"
        justifyContent="flex-end"
        flexWrap="wrap"
        spacing={0.75}
        sx={{ flexShrink: 0 }}
      >
        <Button
          size="small"
          variant="outlined"
          onClick={(event) => setActionAnchor(event.currentTarget)}
          disabled={busy}
        >
          Manage
        </Button>
      </Stack>

      <Menu
        anchorEl={actionAnchor}
        open={Boolean(actionAnchor)}
        onClose={() => setActionAnchor(null)}
      >
        {canMarkPaid && (
          <MenuItem onClick={() => run(() => payRecurring.mutateAsync(recurringPayment.id))}>
            Mark as paid
          </MenuItem>
        )}
        {showContinue && (
          <MenuItem
            onClick={() =>
              run(() => continueRecurring.mutateAsync({ id: recurringPayment.id, duration: 1 }))
            }
          >
            Continue for 1 month
          </MenuItem>
        )}
        {showContinue && (
          <MenuItem
            onClick={() =>
              run(() => continueRecurring.mutateAsync({ id: recurringPayment.id, duration: 12 }))
            }
          >
            Continue for 12 months
          </MenuItem>
        )}
        {showContinue && (
          <MenuItem
            onClick={() =>
              run(() =>
                continueRecurring.mutateAsync({ id: recurringPayment.id, duration: "INDEFINITE" }),
              )
            }
          >
            Continue indefinitely
          </MenuItem>
        )}
        {status === "ACTIVE" && (
          <MenuItem
            onClick={() =>
              run(() => setStatus.mutateAsync({ id: recurringPayment.id, status: "PAUSED" }))
            }
          >
            Pause service
          </MenuItem>
        )}
        {status === "PAUSED" && (
          <MenuItem
            onClick={() =>
              run(() => setStatus.mutateAsync({ id: recurringPayment.id, status: "ACTIVE" }))
            }
          >
            Resume service
          </MenuItem>
        )}
        {["ACTIVE", "PAUSED", "COMPLETED"].includes(status) && (
          <MenuItem
            onClick={() => {
              setActionAnchor(null);
              setConfirmCancel(true);
            }}
            sx={{ color: "error.main" }}
          >
            Cancel service
          </MenuItem>
        )}
        <Divider />
        <MenuItem onClick={() => run(() => markRead.mutateAsync(notification.id))}>
          Dismiss alert
        </MenuItem>
      </Menu>

      {errorMessage && (
        <Alert severity="error" sx={{ mt: 1 }}>
          {errorMessage}
        </Alert>
      )}

      <Dialog open={confirmCancel} onClose={() => setConfirmCancel(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Cancel this recurring payment?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            Future payments for {recurringPayment?.name} will stop. This won’t reverse payments
            already recorded.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmCancel(false)}>Keep service</Button>
          <Button
            color="error"
            variant="contained"
            onClick={() => {
              setConfirmCancel(false);
              run(() => setStatus.mutateAsync({ id: recurringPayment.id, status: "CANCELLED" }));
            }}
          >
            Cancel schedule
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}