import { Box } from "@mui/material";
import AutorenewRounded from "@mui/icons-material/AutorenewRounded";
import { useLocation, useNavigate } from "react-router-dom";
import { usePaymentNotifications } from "../../../api/payment-notifications.api.js";
import { StatCard } from "./SharedUI.jsx";

const PRIORITY = { OVERDUE: 0, UPCOMING: 1, ENDING: 2 };
const SHORT = { OVERDUE: "Action needed", UPCOMING: "Reminder", ENDING: "Reminder" };

// One dashboard card: unread payment alerts. Click opens the full Payment Alerts page.
export default function DueAlertsSummary() {
  const navigate = useNavigate();
  const location = useLocation();
  const { data = [] } = usePaymentNotifications();
  const openAlerts = () =>
    navigate(`/${location.pathname.split("/")[1]}/due-alerts`);

  const unread = data
    .filter((n) => !n.isRead)
    .sort(
      (a, b) =>
        PRIORITY[a.type] - PRIORITY[b.type] || new Date(a.dueDate) - new Date(b.dueDate),
    );
  const top = unread[0];
  const tone = unread.some((n) => n.type === "OVERDUE") ? "error" : unread.length ? "warning" : "success";

  return (
    <Box
      role="button"
      tabIndex={0}
      onClick={openAlerts}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          openAlerts();
        }
      }}
      sx={{
        gridColumn: { xs: "span 2", md: "auto" },
        cursor: "pointer",
        transition: "transform 150ms ease",
        "&:hover": { transform: "translateY(-2px)" },
      }}
    >
      <StatCard
        label="Payment alerts"
        value={unread.length}
        format={(n) => `${Math.round(Number(n) || 0)} unread`}
        note={top ? `${SHORT[top.type]}: ${top.recurringPayment?.name ?? "payment"}` : "You are all caught up"}
        icon={<AutorenewRounded fontSize="small" />}
        tone={tone}
      />
    </Box>
  );
}