import { Alert, Box, Button, Chip, Paper, Stack, Typography } from "@mui/material";
import { alpha } from "@mui/material/styles";
import ArrowForwardRounded from "@mui/icons-material/ArrowForwardRounded";
import NotificationsActiveRounded from "@mui/icons-material/NotificationsActiveRounded";
import { useLocation, useNavigate } from "react-router-dom";
import { usePaymentNotifications } from "../../../api/payment-notifications.api.js";
import { useRecurring } from "../../../api/recurring.api.js";
import PaymentAlertActions from "./PaymentAlertActions.jsx";

const COLORS = { UPCOMING: "info", OVERDUE: "error", ENDING: "warning" };
const LABELS = {
  UPCOMING: "NEXT PAYMENT",
  OVERDUE: "OVERDUE",
  ENDING: "RENEWAL",
};

export default function DueAlertsCard({ max = 3, showEmpty = false }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { data, error, isError, isLoading } = usePaymentNotifications();
  const { data: recurring = [] } = useRecurring();

  const priority = { OVERDUE: 0, UPCOMING: 1, ENDING: 2 };
  const unread = (data ?? [])
    .filter((n) => !n.isRead)
    .slice()
    .sort(
      (a, b) =>
        new Date(a.dueDate) - new Date(b.dueDate) ||
        priority[a.type] - priority[b.type],
    );
  const recurringById = new Map(recurring.map((item) => [item.id, item]));

  if (isError) {
    return (
      <Alert severity="error" sx={{ mb: 2 }}>
        Could not load payment alerts: {error?.response?.data?.message || error?.message}
      </Alert>
    );
  }

  if (unread.length === 0) {
    return showEmpty ? (
      <Alert severity="info" sx={{ mb: 2 }}>
        {isLoading
          ? "Checking your recurring payment reminders…"
          : "No payment alerts right now. You’ll see a reminder when a payment is approaching."}
      </Alert>
    ) : null;
  }

  return (
    <Paper
      sx={{
        p: { xs: 1.75, sm: 2.25 },
        mb: 2,
        borderRadius: 3,
        border: 1,
        borderColor: "divider",
        background: (theme) =>
          `linear-gradient(125deg, ${theme.palette.background.paper} 50%, ${alpha(theme.palette.info.main, 0.08)} 100%)`,
      }}
    >
      <Stack
        direction={{ xs: "column", sm: "row" }}
        justifyContent="space-between"
        alignItems={{ xs: "stretch", sm: "center" }}
        spacing={1}
        mb={1.5}
      >
        <Stack direction="row" spacing={1.25} alignItems="center">
          <Box
            sx={(theme) => ({
              display: "grid",
              placeItems: "center",
              width: 38,
              height: 38,
              flexShrink: 0,
              borderRadius: 2,
              color: theme.palette.info.dark,
              bgcolor: alpha(theme.palette.info.main, 0.12),
            })}
          >
            <NotificationsActiveRounded fontSize="small" />
          </Box>
          <Box>
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
              <Typography variant="subtitle1" fontWeight={700}>
                Payment alerts
              </Typography>
              <Chip
                size="small"
                label={`${unread.length} unread`}
                color="primary"
                variant="outlined"
              />
            </Stack>
            <Typography variant="caption" color="text.secondary">
                Alerts follow each schedule’s reminder setting.
            </Typography>
          </Box>
        </Stack>
        <Button
          size="small"
          variant="text"
          endIcon={<ArrowForwardRounded />}
          onClick={() => navigate(`/${location.pathname.split("/")[1]}/due-alerts`)}
          sx={{ alignSelf: { xs: "flex-start", sm: "center" }, flexShrink: 0 }}
        >
          View all
        </Button>
      </Stack>

      <Stack spacing={1}>
        {unread.slice(0, max).map((n) => (
          <Paper
            key={n.id}
            variant="outlined"
            sx={{
              p: 1.25,
              borderRadius: 2.25,
              borderLeft: 4,
              borderLeftColor: `${COLORS[n.type]}.main`,
              bgcolor: (theme) =>
                alpha(
                  theme.palette[COLORS[n.type]]?.main ?? theme.palette.info.main,
                  theme.palette.mode === "dark" ? 0.14 : 0.055,
                ),
              transition: "box-shadow 150ms ease, transform 150ms ease",
              "&:hover": { boxShadow: 2, transform: "translateY(-1px)" },
            }}
          >
            <Stack
              direction={{ xs: "column", sm: "row" }}
              spacing={1.25}
              alignItems={{ xs: "stretch", sm: "center" }}
              justifyContent="space-between"
            >
              <Stack direction="row" spacing={1.25} alignItems="flex-start" sx={{ flex: 1, minWidth: 0 }}>
                <Chip
                  label={LABELS[n.type] || n.type}
                  color={COLORS[n.type]}
                  size="small"
                  sx={{ mt: 0.125, flexShrink: 0, fontWeight: 700 }}
                />
                <Typography variant="body2" sx={{ minWidth: 0, overflowWrap: "anywhere" }}>
                  {n.message}
                </Typography>
              </Stack>
              <Box sx={{ display: "flex", justifyContent: { xs: "flex-start", sm: "flex-end" }, flexShrink: 0 }}>
                {recurringById.get(n.recurringPaymentId) || n.recurringPayment ? (
                  <PaymentAlertActions
                    notification={n}
                    recurringPayment={
                      recurringById.get(n.recurringPaymentId) || n.recurringPayment
                    }
                  />
                ) : (
                  <Button
                    size="small"
                    variant="outlined"
                    onClick={() =>
                      navigate(`/${location.pathname.split("/")[1]}/recurring`)
                    }
                  >
                    Schedule another
                  </Button>
                )}
              </Box>
            </Stack>
          </Paper>
        ))}
      </Stack>
    </Paper>
  );
}