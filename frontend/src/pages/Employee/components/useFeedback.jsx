import { useCallback, useState } from "react";
import { Alert, Snackbar } from "@mui/material";

/**
 * Small success/error toast for a view.
 *   const [notify, feedback] = useFeedback();
 *   notify("Saved");  notify("Something failed", "error");
 *   ...render {feedback} once inside the view.
 */
export function useFeedback() {
  const [toast, setToast] = useState({ open: false, message: "", severity: "success" });

  const notify = useCallback(
    (message, severity = "success") => setToast({ open: true, message, severity }),
    [],
  );
  const close = (_, reason) => {
    if (reason === "clickaway") return;
    setToast((t) => ({ ...t, open: false }));
  };

  const feedback = (
    <Snackbar
      open={toast.open}
      autoHideDuration={4000}
      onClose={close}
      anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
    >
      <Alert onClose={close} severity={toast.severity} variant="filled" sx={{ borderRadius: "10px" }}>
        {toast.message}
      </Alert>
    </Snackbar>
  );

  return [notify, feedback];
}
