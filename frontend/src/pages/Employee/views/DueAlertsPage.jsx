import { useMemo } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  Paper,
  Stack,
  Typography,
} from "@mui/material";
import AutorenewRounded from "@mui/icons-material/AutorenewRounded";
import { useLocation, useNavigate } from "react-router-dom";
import {
  usePaymentNotifications,
} from "../../../api/payment-notifications.api.js";
import { useRecurring } from "../../../api/recurring.api.js";
import PaymentAlertActions from "../components/PaymentAlertActions.jsx";

const COLORS = { UPCOMING: "info", OVERDUE: "error", ENDING: "warning" };
const LABELS = {
  UPCOMING: "NEXT PAYMENT",
  OVERDUE: "OVERDUE",
  ENDING: "RENEWAL",
};
const formatDate = (value) =>
  new Date(value).toLocaleDateString(undefined, { timeZone: "UTC" });

export default function DueAlertsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const basePath = location.pathname.split("/")[1];
  const { data: notifications = [], isLoading, isError, error } = usePaymentNotifications();
  const { data: recurring = [] } = useRecurring();
  const recurringById = new Map(recurring.map((item) => [item.id, item]));
  const priorityNotifications = useMemo(
    () =>
      notifications
        .filter((notification) => !notification.isRead)
        .slice()
        .sort((a, b) => {
          const priority = { OVERDUE: 0, UPCOMING: 1, ENDING: 2 };
          return (
            new Date(a.dueDate) - new Date(b.dueDate) ||
            priority[a.type] - priority[b.type]
          );
        }),
    [notifications],
  );
  const unreadCount = priorityNotifications.length;

  return (
    <Box sx={{ display: "grid", gap: 2.5 }}>
      <Paper
        sx={{
          p: { xs: 2, sm: 3 },
          borderRadius: 3,
          background: (theme) =>
            `linear-gradient(120deg, ${theme.palette.background.paper} 30%, ${theme.palette.info.light}22 100%)`,
        }}
      >
        <Stack
          direction={{ xs: "column", sm: "row" }}
          justifyContent="space-between"
          alignItems={{ xs: "stretch", sm: "center" }}
          spacing={2}
        >
          <Box>
            <Typography variant="h4" fontWeight={700} letterSpacing="-0.03em">
              Payment alerts
            </Typography>
            <Typography color="text.secondary" sx={{ mt: 0.5 }}>
                Alerts appear based on each schedule’s reminder setting (days before the due date and before the service ends).
            </Typography>
          </Box>
        </Stack>
      </Paper>

      {isError && (
        <Alert severity="error">
          Could not load payment alerts: {error?.response?.data?.message || error?.message}
        </Alert>
      )}

      <Stack direction="row" alignItems="center" spacing={1}>
        <AutorenewRounded color="primary" />
        <Typography variant="h6" fontWeight={700}>
          Priority reminders
        </Typography>
        <Chip size="small" label={`${unreadCount} unread`} color={unreadCount ? "primary" : "default"} />
      </Stack>

      {isLoading ? (
        <Typography color="text.secondary">Loading reminders…</Typography>
      ) : priorityNotifications.length === 0 ? (
        <Paper sx={{ p: { xs: 3, sm: 5 }, textAlign: "center", borderRadius: 3 }}>
          <Typography variant="h6" fontWeight={700}>
            You’re all caught up
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 0.75, mb: 2 }}>
            Reminders appear here as payment deadlines approach. Use each reminder’s Check now menu to continue, pause, or cancel the service.
          </Typography>
          <Button variant="contained" onClick={() => navigate(`/${basePath}/recurring`)}>
            Manage recurring payments
          </Button>
        </Paper>
      ) : (
        <Stack spacing={1.5}>
          {priorityNotifications.map((notification) => {
            const payment =
              recurringById.get(notification.recurringPaymentId) ||
              notification.recurringPayment;
            return (
              <Paper
                key={notification.id}
                sx={{
                  p: { xs: 1.75, sm: 2.25 },
                  borderRadius: 2.5,
                  opacity: notification.isRead ? 0.65 : 1,
                  borderLeft: 4,
                  borderColor: `${COLORS[notification.type]}.main`,
                }}
              >
                <Stack
                  direction={{ xs: "column", md: "row" }}
                  alignItems={{ xs: "stretch", md: "center" }}
                  justifyContent="space-between"
                  spacing={1.5}
                >
                  <Stack direction="row" alignItems="flex-start" spacing={1.5} sx={{ minWidth: 0, flex: 1 }}>
                    <Chip
                      label={LABELS[notification.type] || notification.type}
                      color={COLORS[notification.type]}
                      size="small"
                    />
                    <Box sx={{ minWidth: 0 }}>
                      <Typography variant="body1" fontWeight={600} sx={{ overflowWrap: "anywhere" }}>
                        {notification.message}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        Date: {formatDate(notification.dueDate)} · Alert created {new Date(notification.createdAt).toLocaleString()}
                      </Typography>
                    </Box>
                  </Stack>
                  {payment ? (
                    <PaymentAlertActions
                      notification={notification}
                      recurringPayment={payment}
                    />
                  ) : (
                    <Button
                      size="small"
                      variant="outlined"
                      onClick={() => navigate(`/${basePath}/recurring`)}
                    >
                      Schedule another
                    </Button>
                  )}
                </Stack>
              </Paper>
            );
          })}
        </Stack>
      )}
    </Box>
  );
}
