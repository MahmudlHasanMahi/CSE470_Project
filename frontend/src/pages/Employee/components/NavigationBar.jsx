import AccountBalanceWalletRounded from "@mui/icons-material/AccountBalanceWalletRounded";
import AccountBalanceRounded from "@mui/icons-material/AccountBalanceRounded";
import PaymentsRounded from "@mui/icons-material/PaymentsRounded";
import GroupsRounded from "@mui/icons-material/GroupsRounded";
import {
  alpha,
  Avatar,
  Badge,
  List,
  Box,
  Chip,
  IconButton,
  ListItemIcon,
  Typography,
  ListItemButton,
  ListItemText,
  Tooltip,
} from "@mui/material";
import InsightsRounded from "@mui/icons-material/InsightsRounded";
import PieChartRounded from "@mui/icons-material/PieChartRounded";
import NotificationsRounded from "@mui/icons-material/NotificationsRounded";
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded";
import ChevronLeftRounded from "@mui/icons-material/ChevronLeftRounded";
import FactCheckRounded from "@mui/icons-material/FactCheckRounded";
import SwapHorizRounded from "@mui/icons-material/SwapHorizRounded";
import GridViewRounded from "@mui/icons-material/GridViewRounded";
import ReceiptLongRounded from "@mui/icons-material/ReceiptLongRounded";
import AutorenewRounded from "@mui/icons-material/AutorenewRounded";
import SettingsRounded from "@mui/icons-material/SettingsRounded";
import MonitorHeartRounded from "@mui/icons-material/MonitorHeartRounded";
import ScienceRounded from "@mui/icons-material/ScienceRounded";
import PersonRounded from "@mui/icons-material/PersonRounded";
import LogoutRounded from "@mui/icons-material/LogoutRounded";
import CorporateFareRounded from "@mui/icons-material/CorporateFareRounded";
import AdminPanelSettingsRounded from "@mui/icons-material/AdminPanelSettingsRounded";
import HistoryRounded from "@mui/icons-material/HistoryRounded";
import SavingsRounded from "@mui/icons-material/SavingsRounded";
import AssessmentRounded from "@mui/icons-material/AssessmentRounded";
import DonutSmallRounded from "@mui/icons-material/DonutSmallRounded";
import { Caption, lineColor } from "./SharedUI.jsx";
import { motion } from "framer-motion";
import { useNavigate, useLocation } from "react-router-dom";
import { useLogout } from "../../../api/auth.api.js";

// ZR
import { useUnreadPaymentCount } from "../../../api/payment-notifications.api.js";
import SupportAgentRounded from "@mui/icons-material/SupportAgentRounded";
import { useSupportUnread } from "../../../api/support.api.js";

const userAvatar = {
  width: 36,
  height: 36,
  bgcolor: "primary.main",
  fontSize: 13.5,
  fontWeight: 700,
};
const EMPLOYEE_NAV_GROUPS = [
  {
    group: "Overview",
    items: [{ id: "dashboard", label: "Dashboard", Icon: GridViewRounded }],
  },
  {
    group: "Financial Management",
    items: [
      { id: "wallets", label: "Wallets", Icon: AccountBalanceWalletRounded },
      { id: "transactions", label: "Transactions", Icon: SwapHorizRounded },
      {
        id: "income-expense",
        label: "Income & Expenses",
        Icon: PaymentsRounded,
      },
      { id: "analytics", label: "Spending Analysis", Icon: InsightsRounded },
      { id: "budgets", label: "Monthly Budgets", Icon: PieChartRounded },
      { id: "savings", label: "Savings Goals", Icon: SavingsRounded },
      { id: "ledger", label: "Ledger", Icon: ReceiptLongRounded },
      { id: "recurring", label: "Recurring Payments", Icon: AutorenewRounded },
      { id: "loans", label: "Loans & Debt", Icon: AccountBalanceRounded },
      {
        id: "debt-management",
        label: "Debt Management",
        Icon: PaymentsRounded,
      },
      {
        id: "shared-expenses",
        label: "Shared Expenses",
        Icon: GroupsRounded,
      },
    ],
  },
  {
    group: "Insights",
    items: [
      {
        id: "financial-health",
        label: "Financial Health",
        Icon: MonitorHeartRounded,
      },
      {
        id: "financial-scenarios",
        label: "Scenario Planning",
        Icon: ScienceRounded,
      },
      { id: "reports", label: "Reports & Forecast", Icon: AssessmentRounded },
    ],
  },
  {
    group: "Security & Monitoring",
    items: [
      {
        id: "notifications",
        label: "Notifications",
        Icon: NotificationsRounded,
        badgeKey: "notifications",
      },
      {
        id: "due-alerts",
        label: "Payment Alerts",
        Icon: AutorenewRounded,
        badgeKey: "paymentAlerts",
      },
      { id: "support", label: "Support", Icon: SupportAgentRounded, badgeKey: "support" },
    ],
  },
  {
    group: "Account",
    items: [
      { id: "profile", label: "My Profile", Icon: PersonRounded },
      { id: "settings", label: "Settings", Icon: SettingsRounded },
      { id: "logout", label: "Logout", Icon: LogoutRounded },
    ],
  },
];

const MANAGER_NAV_GROUPS = [
  {
    group: "Overview",
    items: [{ id: "dashboard", label: "Dashboard", Icon: GridViewRounded }],
  },
  {
    group: "Financial Management",
    items: [
      { id: "wallets", label: "Wallets", Icon: AccountBalanceWalletRounded },
      { id: "transactions", label: "Transactions", Icon: SwapHorizRounded },
      {
        id: "income-expense",
        label: "Income & Expenses",
        Icon: PaymentsRounded,
      },
      { id: "analytics", label: "Spending Analysis", Icon: InsightsRounded },
      {
        id: "monthly-budgets",
        label: "My Monthly Budgets",
        Icon: DonutSmallRounded,
      },
      {
        id: "approvals",
        label: "Approvals",
        Icon: FactCheckRounded,
        badgeKey: "approvals",
      },
      { id: "ledger", label: "Ledger", Icon: ReceiptLongRounded },
      { id: "team-ledger", label: "Team Ledger", Icon: GroupsRounded },
      { id: "budgets", label: "Budgets", Icon: PieChartRounded },
      { id: "recurring", label: "Recurring Payments", Icon: AutorenewRounded },
      { id: "savings", label: "Savings Goals", Icon: SavingsRounded },
    ],
  },
  {
    group: "Organization",
    items: [
      { id: "departments", label: "Departments", Icon: CorporateFareRounded },
      { id: "members", label: "Members & Employees", Icon: GroupsRounded },
      {
        id: "roles",
        label: "Roles & Permissions",
        Icon: AdminPanelSettingsRounded,
      },
    ],
  },
  {
    group: "Insights",
    items: [
      {
        id: "financial-health",
        label: "Financial Health",
        Icon: MonitorHeartRounded,
      },
      {
        id: "financial-scenarios",
        label: "Scenario Planning",
        Icon: ScienceRounded,
      },
      { id: "reports", label: "Reports & Forecast", Icon: AssessmentRounded },
    ],
  },
  {
    group: "Security & Monitoring",
    items: [
      { id: "audit", label: "Audit Logs", Icon: HistoryRounded },
      {
        id: "notifications",
        label: "Notifications",
        Icon: NotificationsRounded,
        badgeKey: "notifications",
      },
      {
        id: "due-alerts",
        label: "Payment Alerts",
        Icon: AutorenewRounded,
        badgeKey: "paymentAlerts",
      },
      { id: "support", label: "Support", Icon: SupportAgentRounded, badgeKey: "support" },
    ],
  },
  {
    group: "Account",
    items: [
      { id: "profile", label: "My Profile", Icon: PersonRounded },
      { id: "settings", label: "Settings", Icon: SettingsRounded },
      { id: "logout", label: "Logout", Icon: LogoutRounded },
    ],
  },
];
const iconBox = {
  border: 1,
  borderColor: lineColor,
  bgcolor: "background.paper",
  borderRadius: "10px",
};

const NavigationBar = ({
  collapsed,
  onToggleCollapse,
  role,
  badges,
  isMobile,
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const logout = useLogout();
  const { data: paymentAlertCount = 0 } = useUnreadPaymentCount();

  const { data: supportData } = useSupportUnread();
  const supportUnread = supportData?.count ?? 0;

  const currentTab = location.pathname.split("/")[2] || "dashboard";
  const basePath = location.pathname.split("/")[1] || "employee";
  const navGroups =
    basePath === "manager" ? MANAGER_NAV_GROUPS : EMPLOYEE_NAV_GROUPS;

  const handleNav = (id) => {
    if (id === "logout") {
      logout.mutate();
      return;
    }
    navigate(`/${basePath}/${id.toLowerCase()}`);
  };

  const mini = collapsed;
  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        width: mini ? 82 : 264,
        minWidth: mini ? 82 : 264,
        boxSizing: "border-box",
        p: mini ? 1.5 : 2,
        bgcolor: "background.default",
        overflow: "hidden",
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: mini ? "center" : "space-between",
          px: mini ? 0 : 1,
          mb: 2,
          minHeight: 44,
          flexShrink: 0,
        }}
      >
        {!mini && (
          <Box sx={{ display: "flex", alignItems: "baseline", gap: 1 }}>
            <Typography
              sx={{
                fontFamily: '"Grand Hotel", cursive',
                fontSize: 33,
                lineHeight: 1,
                color: "primary.main",
              }}
            >
              EkPocket
            </Typography>
            <Chip
              size="small"
              label="Enterprise"
              sx={{
                height: 20,
                fontSize: 10.5,
                fontWeight: 600,
                bgcolor: (t) => alpha(t.palette.primary.main, 0.1),
                color: "primary.main",
              }}
            />
          </Box>
        )}
        {!isMobile && (
          <IconButton size="small" onClick={onToggleCollapse} sx={iconBox}>
            {collapsed ? (
              <ChevronRightRounded fontSize="small" />
            ) : (
              <ChevronLeftRounded fontSize="small" />
            )}
          </IconButton>
        )}
      </Box>

      {/* Sections */}
      <Box sx={{ flex: 1, overflowY: "auto", pr: 0.25 }}>
        {navGroups.map(({ group, items }) => {
          return (
            <Box key={group} sx={{ mb: 2 }}>
              {!mini && (
                <Typography
                  variant="overline"
                  sx={{
                    px: 1.5,
                    mb: 0.5,
                    display: "block",
                    fontSize: 10.5,
                    fontWeight: 700,
                    letterSpacing: "0.08em",
                    color: "text.secondary",
                  }}
                >
                  {group}
                </Typography>
              )}
              <List disablePadding sx={{ display: "grid", gap: 0.4 }}>
                {items.map(({ id, label, Icon, badgeKey }) => {
                  const active = currentTab === id;
                  const count =
                  badgeKey === "paymentAlerts"
                    ? paymentAlertCount
                    : badgeKey === "support"
                      ? supportUnread
                      : badges[badgeKey] || 0;
                  const icon = <Icon fontSize="small" />;
                  const button = (
                    <ListItemButton
                      key={id}
                      onClick={() => handleNav(id)}
                      sx={{
                        borderRadius: "12px",
                        py: 0.9,
                        px: mini ? 1.25 : 1.5,
                        justifyContent: mini ? "center" : "flex-start",
                        position: "relative",
                        color: active
                          ? "primary.contrastText"
                          : id === "logout"
                            ? "error.main"
                            : "text.primary",
                        "&:hover": {
                          bgcolor: active
                            ? "transparent"
                            : (t) => alpha(t.palette.primary.main, 0.08),
                        },
                      }}
                    >
                      {active && (
                        <Box
                          component={motion.div}
                          layoutId="ekpocket-nav-pill"
                          transition={{
                            type: "spring",
                            stiffness: 420,
                            damping: 34,
                          }}
                          sx={{
                            position: "absolute",
                            inset: 0,
                            bgcolor: "primary.main",
                            borderRadius: "12px",
                            boxShadow: (t) =>
                              `0 6px 16px ${alpha(t.palette.primary.main, 0.32)}`,
                          }}
                        />
                      )}
                      <ListItemIcon
                        sx={{
                          minWidth: mini ? "auto" : 34,
                          position: "relative",
                          color: active
                            ? "primary.contrastText"
                            : id === "logout"
                              ? "error.main"
                              : "text.secondary",
                        }}
                      >
                        {count > 0 ? (
                          <Badge
                            badgeContent={count}
                            color={active ? "default" : "primary"}
                          >
                            {icon}
                          </Badge>
                        ) : (
                          icon
                        )}
                      </ListItemIcon>
                      {!mini && (
                        <ListItemText
                          primary={label}
                          primaryTypographyProps={{
                            fontSize: 13.75,
                            fontWeight: active ? 600 : 500,
                            noWrap: true,
                          }}
                          sx={{ position: "relative" }}
                        />
                      )}
                    </ListItemButton>
                  );
                  return mini ? (
                    <Tooltip key={id} title={label} placement="right">
                      {button}
                    </Tooltip>
                  ) : (
                    button
                  );
                })}
              </List>
            </Box>
          );
        })}
      </Box>

      {/* User card */}
      <Box
        onClick={() => handleNav("profile")}
        sx={{
          mt: 1,
          p: mini ? 1 : 1.5,
          borderRadius: "12px",
          bgcolor: "background.paper",
          border: 1,
          borderColor: lineColor,
          display: "flex",
          alignItems: "center",
          justifyContent: mini ? "center" : "flex-start",
          gap: 1.25,
          cursor: "pointer",
          "&:hover": { borderColor: "primary.main" },
        }}
      >
        <Avatar sx={userAvatar}>{role.user.avatar}</Avatar>
        {!mini && (
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography variant="body2" fontWeight={600} noWrap>
              {role.user.name}
            </Typography>
            <Caption block noWrap>
              {role.user.department} · {role.badge}
            </Caption>
          </Box>
        )}
      </Box>
    </Box>
  );
};

export default NavigationBar;
