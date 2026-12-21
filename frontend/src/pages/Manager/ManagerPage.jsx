import { useState } from "react";
import { Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { Alert, Snackbar } from "@mui/material";
import EmployeePageLayout from "../Employee/views/EmployeePageLayout.jsx";
import Dashboard from "../Employee/views/Dashboard.jsx";
import { WalletsView } from "./views/WalletsView.jsx";
import { TransactionsView } from "./views/TransactionsView.jsx";
import { ApprovalsView } from "./views/ApprovalsView.jsx";
import {
  SavingsView,
} from "./views/BudgetsRecurringSavings.jsx";

// ZR
import LedgerPage from "../Employee/views/LedgerPage.jsx";
import { MonthlyBudgetsView } from "../Employee/views/MonthlyBudgetsView.jsx";
import RecurringPage from "../Employee/views/RecurringPage.jsx";
import DueAlertsPage from "../Employee/views/DueAlertsPage.jsx";
import TeamLedgerPage from "./TeamLedgerPage.jsx";

import SupportPage from "../Employee/views/SupportPage.jsx";

import useRoleRedirect from "../Employee/components/useRoleRedirect.js";

import { TransactionsView } from "../Employee/views/TransactionsView.jsx";
import { ExpenseAnalyticsView } from "../Employee/views/ExpenseAnalyticsView.jsx";
import { IncomeExpenseView } from "../Employee/views/IncomeExpenseView.jsx";
import { SavingsGoalsView } from "../Employee/views/SavingsGoalsView.jsx";
import { ReportsForecastView } from "../Employee/views/ReportsForecastView.jsx";
import { MonthlyBudgetsView } from "../Employee/views/MonthlyBudgetsView.jsx";
import {
  AuditLogsView,
  DepartmentsView,
  MembersView,
  NotificationsView,
  ProfileSettingsView,
  RolesView,
} from "./views/OrgSecurityViews.jsx";
import FinancialHealthView from "../Employee/views/FinancialHealthView.jsx";
import FinancialScenariosView from "../Employee/views/FinancialScenariosView.jsx";
import LedgerPage from "../Employee/views/LedgerPage.jsx";
import RecurringPage from "../Employee/views/RecurringPage.jsx";
import { TransactionApprovalsView } from "../../components/TransactionApprovalsView.jsx";
import { BudgetsView } from "./views/BudgetsRecurringSavings.jsx";
import TeamLedgerPage from "./TeamLedgerPage.jsx";
import {
  INITIAL_APPROVALS,
  INITIAL_AUDIT_LOGS,
  INITIAL_BIOMETRIC_DEVICES,
  INITIAL_BUDGETS,
  INITIAL_DEPARTMENTS,
  INITIAL_NOTIFICATIONS,
  INITIAL_RECURRING,
  INITIAL_TRANSACTIONS,
  INITIAL_WALLETS,
} from "./mockData.js";
import { NOW, getScope, makeId, useList } from "./helpers.js";

const postedTx = ({ gateway, ...tx }) => ({
  id: makeId("TX", 4822, 150),
  ...NOW,
  status: "Posted",
  attempts: [
    {
      attempt: 1,
      timestamp: NOW.time,
      gateway,
      status: "Succeeded",
      code: "200 OK",
    },
  ],
  ...tx,
});

export default function ManagerPage() {
  const navigate = useNavigate();
  useRoleRedirect("manager");
  const [roleKey, setRoleKey] = useState("dept_admin");
  const routeTab = location.pathname.split("/")[2] || "dashboard";
  const activeTab = routeTab === "dashboard" ? "overview" : routeTab;
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [toast, setToast] = useState({
    open: false,
    message: "",
    severity: "success",
  });

  const [wallets, walletList] = useList(INITIAL_WALLETS);
  const [budgets] = useList(INITIAL_BUDGETS);
  const [approvals, approvalList] = useList(INITIAL_APPROVALS);
  const [transactions, txList] = useList(INITIAL_TRANSACTIONS);
  const [recurring] = useList(INITIAL_RECURRING);
  const [departments, departmentList] = useList(INITIAL_DEPARTMENTS);
  const [auditLogs, auditList] = useList(INITIAL_AUDIT_LOGS);
  const [notifications, notificationList] = useList(INITIAL_NOTIFICATIONS);
  const [biometricDevices, deviceList] = useList(INITIAL_BIOMETRIC_DEVICES);

  const scope = getScope(roleKey);
  const { user } = scope;

  const notify = (message, severity = "success") =>
    setToast({ open: true, message, severity });
  const closeToast = () => setToast((t) => ({ ...t, open: false }));
  const navigateToTab = (tab) => navigate(`/manager/${tab}`);

  const audit = (action, entity, before, after) =>
    auditList.add({
      id: makeId("AUD", 7713, 200),
      timestamp: "Nov 13, 2026 · Just now",
      actor: user.name,
      actorRole: roleKey,
      department: user.department,
      action,
      entity,
      ip: "103.145.88.14 · EkPocket Web",
      before,
      after,
    });

  const decideApproval = (id, decision) => {
    const target = approvals.find((a) => a.id === id);
    if (!target) return;
    const approved = decision === "approved";

    approvalList.patch(id, (a) => ({
      status: decision,
      currentStep: a.steps.length,
      steps: a.steps.map((s) => ({
        ...s,
        status: "done",
        time:
          s.status === "done"
            ? s.time
            : `${approved ? "Approved" : "Rejected"} · ${NOW.time}`,
      })),
    }));

    if (approved) {
      walletList.patchAll(
        (w) => ({
          balance: Math.max(w.balance - target.amount, 0),
          spentThisMonth: w.spentThisMonth + target.amount,
        }),
        (w) => w.name === target.wallet,
      );
      txList.add(
        postedTx({
          desc: target.what,
          merchant: target.merchant,
          wallet: target.wallet,
          department: target.department,
          actor: target.who,
          type: "Expense",
          amount: -target.amount,
          receipt: target.receiptRef,
          gateway: "EkPocket Approved Disbursement",
        }),
      );
    }

    audit(
      approved ? "APPROVAL_GRANTED" : "APPROVAL_REJECTED",
      `${target.id} (${target.what})`,
      { status: "pending", amount: target.amount },
      { status: decision, reviewer: user.name },
    );
    notify(
      `${target.id} ${approved ? "approved & disbursed" : "rejected"}.`,
      approved ? "success" : "warning",
    );
  };

  const saveBudget = (budget) => {
    budgetList.upsert(budget);
    audit("BUDGET_CONFIGURED", `${budget.department} · ${budget.category}`, null, {
      allocated: budget.allocated,
      hardStop: budget.hardStop,
    });
    notify(`Budget policy saved for ${budget.category}.`);
  };

  const createDepartment = (dept) => {
    departmentList.add(dept);
    notify(`Department "${dept.name}" created.`);
  };

  const registerBiometric = (device) => {
    deviceList.add(device);
    audit("WEBAUTHN_DEVICE_REGISTERED", device.name, null, {
      type: device.authenticatorType,
    });
    notify(`Registered biometric device "${device.name}".`);
  };

  const revokeBiometric = (id) => {
    deviceList.remove(id);
    notify("Biometric device revoked.", "warning");
  };

  const markAllRead = () => notificationList.patchAll({ unread: false });
  const markRead = (id) => notificationList.patch(id, { unread: false });

  const badges = {
    approvals: scope.byDept(approvals.filter((a) => a.status === "pending"))
      .length,
    notifications: notifications.filter((n) => n.unread).length,
  };

  /* ───── Views ───── */
  const views = {
    overview: (
      <OverviewView
        {...{
          roleKey,
          wallets,
          budgets,
          approvals,
          transactions,
          recurring,
          departments,
        }}
        onDecideApproval={decideApproval}
        onNavigate={selectTab}
        onOpenNewTransfer={() => selectTab("transactions")}
        onOpenLedger={() => selectTab("ledger")}
        onExportReport={() =>
          notify("Exported November financial statement (CSV & PDF).")
        }
      />
    ),


  
    budgets: <MonthlyBudgetsView />,
    ledger: <LedgerPage />,
    "team-ledger": <TeamLedgerPage />,
    recurring: <RecurringPage />,
    "due-alerts": <DueAlertsPage />,
    support: <SupportPage />,

  };
  views.settings = views.profile;
  const profileView = (
    <ProfileSettingsView
      roleKey={roleKey}
      biometricDevices={biometricDevices}
      onRegisterBiometric={registerBiometric}
      onRevokeBiometric={revokeBiometric}
      onNotifyToast={notify}
    />
  );

  return (
    <>
      <Routes>
        <Route path="/manager" element={<EmployeePageLayout />}>
          <Route
            index
            element={<Navigate to="/manager/dashboard" replace />}
          />
          <Route
            path="dashboard"
            element={
              <Dashboard
                roleKey={roleKey}
                wallets={wallets}
                budgets={budgets}
                approvals={approvals}
                transactions={transactions}
                recurring={recurring}
                departments={departments}
                onDecideApproval={decideApproval}
                onNavigate={navigateToTab}
                onOpenNewTransfer={() => navigateToTab("transactions")}
                onOpenLedger={() => navigateToTab("ledger")}
                onExportReport={() =>
                  notify("Exported November financial statement (CSV & PDF).")
                }
              />
            }
          />
          <Route
            path="wallets"
            element={<WalletsView onNotifyToast={notify} />}
          />
          <Route path="transactions" element={<TransactionsView />} />
          <Route path="income-expense" element={<IncomeExpenseView />} />
          <Route path="analytics" element={<ExpenseAnalyticsView />} />
          <Route path="monthly-budgets" element={<MonthlyBudgetsView />} />
          <Route path="approvals" element={<TransactionApprovalsView />} />
          <Route
            path="budgets"
            element={
              <BudgetsView
                roleKey={roleKey}
                budgets={budgets}
                onSaveBudget={saveBudget}
              />
            }
          />
          <Route path="ledger" element={<LedgerPage />} />
          <Route path="team-ledger" element={<TeamLedgerPage />} />
          <Route path="recurring" element={<RecurringPage />} />
          <Route
            path="departments"
            element={
              <DepartmentsView
                departments={departments}
                onCreateDepartment={createDepartment}
              />
            }
          />
          <Route
            path="members"
            element={<MembersView onNotifyToast={notify} />}
          />
          <Route path="roles" element={<RolesView />} />
          <Route
            path="audit"
            element={<AuditLogsView roleKey={roleKey} auditLogs={auditLogs} />}
          />
          <Route path="savings" element={<SavingsGoalsView />} />
          <Route path="reports" element={<ReportsForecastView />} />
          <Route
            path="financial-health"
            element={<FinancialHealthView />}
          />
          <Route
            path="financial-scenarios"
            element={<FinancialScenariosView />}
          />
          <Route
            path="notifications"
            element={
              <NotificationsView
                notifications={notifications}
                onMarkAllRead={markAllRead}
                onMarkRead={markRead}
                onNavigate={navigateToTab}
              />
            }
          />
          <Route path="profile" element={profileView} />
          <Route path="settings" element={profileView} />
        </Route>
      </Routes>

      <Snackbar
        open={toast.open}
        autoHideDuration={3600}
        onClose={closeToast}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
      >
        <Alert
          onClose={closeToast}
          severity={toast.severity}
          variant="filled"
          sx={{ borderRadius: "10px" }}
        >
          {toast.message}
        </Alert>
      </Snackbar>
    </>
  );
}
