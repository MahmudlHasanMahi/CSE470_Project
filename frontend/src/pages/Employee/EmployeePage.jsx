import { TransactionsView } from "./views/TransactionsView.jsx";
import { Routes, Route, Navigate, useNavigate } from "react-router-dom";
import { ApprovalsView } from "./views/ApprovalsView.jsx";
import { WalletsView } from "./views/WalletsView.jsx";
import { ExpenseAnalyticsView } from "./views/ExpenseAnalyticsView.jsx";
import { MonthlyBudgetsView } from "./views/MonthlyBudgetsView.jsx";
import { IncomeExpenseView } from "./views/IncomeExpenseView.jsx";
import { SavingsGoalsView } from "./views/SavingsGoalsView.jsx";
import { ReportsForecastView } from "./views/ReportsForecastView.jsx";
import { Alert, Snackbar } from "@mui/material";
import { useState } from "react";
import Dashboard from "./views/Dashboard";
import {
  BudgetsView,
  RecurringView,
  SavingsView,
} from "./views/BudgetsRecurringSavings.jsx";
import {
  AuditLogsView,
  DepartmentsView,
  MembersView,
  NotificationsView,
  ProfileSettingsView,
  RolesView,
} from "./views/OrgSecurityViews.jsx";
import {
  INITIAL_APPROVALS,
  INITIAL_AUDIT_LOGS,
  INITIAL_BIOMETRIC_DEVICES,
  INITIAL_BUDGETS,
  INITIAL_DEPARTMENTS,
  INITIAL_MEMBERS,
  INITIAL_NOTIFICATIONS,
  INITIAL_RECURRING,
  INITIAL_SAVINGS,
  INITIAL_TRANSACTIONS,
  INITIAL_WALLETS,
  money,
} from "./mockData.js";

import { NOW, getScope, makeId, useList } from "./helpers.js";
import EmployeePageLayout from "./views/EmployeePageLayout.jsx";
import FinancialHealthView from "./views/FinancialHealthView.jsx";
import FinancialScenariosView from "./views/FinancialScenariosView.jsx";
import LoansView from "./views/LoansView.jsx";
import LoanDetailsView from "./views/LoanDetailsView.jsx";
import DebtManagementView from "./views/DebtManagementView.jsx";
import SharedExpensesView from "./views/SharedExpensesView.jsx";
import { ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";


//ZR
import LedgerPage from "./views/LedgerPage.jsx";
import RecurringPage from "./views/RecurringPage.jsx";

import DueAlertsPage from "./views/DueAlertsPage.jsx";
import SupportPage from "./views/SupportPage.jsx";


const toggle = (key, a, b) => (item) => ({ [key]: item[key] === a ? b : a });

/** A freshly posted transaction; callers only supply what differs. */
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

export default function EmployeePage({ basePath = "/employee" }) {
  const navigate = useNavigate();
  const [roleKey] = useState("dept_admin");
  const [toast, setToast] = useState({
    open: false,
    message: "",
    severity: "success",
  });

  const [wallets, walletList] = useList(INITIAL_WALLETS);
  const [budgets, budgetList] = useList(INITIAL_BUDGETS);
  const [approvals, approvalList] = useList(INITIAL_APPROVALS);
  const [transactions, txList] = useList(INITIAL_TRANSACTIONS);
  const [recurring, recurringList] = useList(INITIAL_RECURRING);
  const [savings, savingsList] = useList(INITIAL_SAVINGS);
  const [departments, departmentList] = useList(INITIAL_DEPARTMENTS);
  const [members, memberList] = useList(INITIAL_MEMBERS);
  const [auditLogs, auditList] = useList(INITIAL_AUDIT_LOGS);
  const [notifications, notificationList] = useList(INITIAL_NOTIFICATIONS);
  const [biometricDevices, deviceList] = useList(INITIAL_BIOMETRIC_DEVICES);

  const scope = getScope(roleKey);
  const { user } = scope;
  const navigateToTab = (tab) => navigate(`${basePath}/${tab}`);

  const notify = (message, severity = "success") =>
    setToast({ open: true, message, severity });
  const closeToast = () => setToast((t) => ({ ...t, open: false }));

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

  /* ───── Approvals ───── */
  const decideApproval = (id, decision, note = "") => {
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
      { status: decision, reviewer: user.name, note: note || undefined },
    );
    notify(
      `${target.id} ${approved ? "approved & disbursed" : "rejected"}.`,
      approved ? "success" : "warning",
    );
  };

  /* ───── Wallets ───── */
  const createWallet = (wallet) => {
    walletList.add(wallet);
    audit("WALLET_CREATED", `${wallet.id} (${wallet.name})`, null, {
      balance: wallet.balance,
      monthlyLimit: wallet.monthlyLimit,
    });
    notify(`Created wallet "${wallet.name}" with ${money(wallet.balance)}.`);
  };

  const updateWallet = (id, patch) => {
    const old = wallets.find((w) => w.id === id);
    walletList.patch(id, patch);
    audit(
      "WALLET_UPDATED",
      `${id} (${old?.name})`,
      old?.rules,
      patch.rules || patch,
    );
    notify("Wallet configuration updated.");
  };

  const topUpWallet = (id, amount) => {
    const old = wallets.find((w) => w.id === id);
    if (!old || amount <= 0) return;
    walletList.patch(id, (w) => ({ balance: w.balance + amount }));
    txList.add(
      postedTx({
        desc: `Treasury allocation top-up — ${old.name}`,
        merchant: "Corporate Central Treasury",
        wallet: old.name,
        department: old.department,
        actor: user.name,
        type: "Top-Up",
        amount,
        receipt: "TR-ALLOC.pdf",
        gateway: "Internal Ledger Rail",
      }),
    );
    audit(
      "TREASURY_TOPUP",
      `${old.id} (${old.name})`,
      { balance: old.balance },
      { balance: old.balance + amount },
    );
    notify(`Allocated ${money(amount)} to ${old.name}.`);
  };

  /* ───── Transactions ───── */
  const retryFailed = (id) => {
    txList.patch(id, (t) => ({
      status: "Posted",
      failureReason: undefined,
      attempts: [
        ...(t.attempts || []),
        {
          attempt: (t.attempts?.length || 0) + 1,
          timestamp: NOW.time,
          gateway: "Manager Policy Override",
          status: "Succeeded",
          code: "200 OK",
        },
      ],
    }));
    audit(
      "TX_OVERRIDE_RETRIED",
      id,
      { status: "Failed" },
      { status: "Posted" },
    );
    notify(`Transaction ${id} overridden and settled.`);
  };

  const submitExpense = (form) => {
    const level2 = form.amount > 50000;
    const request = {
      id: makeId("APR", 905, 90),
      requesterId: user.id,
      who: user.name,
      role: user.title,
      department: user.department,
      wallet: form.wallet,
      category: form.category,
      what: form.desc,
      merchant: form.merchant || "Submitted Vendor",
      amount: form.amount,
      submittedAt: "Nov 13, Just now",
      slaDeadline: "24h remaining",
      level: level2
        ? "Level 2 (Controller + Dept Manager)"
        : "Level 1 (Dept Manager)",
      currentStep: 1,
      steps: [
        { label: `Submitted by ${user.name}`, status: "done", time: NOW.time },
        { label: "Dept Manager Review", status: "active", time: "Pending" },
      ],
      overBudget: false,
      budgetImpactText: `Allocates ${money(form.amount)} against ${form.category}.`,
      escalated: false,
      receiptAttached: true,
      receiptRef: "UPLOADED-RECEIPT.pdf",
      notes: form.notes || "Submitted via EkPocket Web Portal.",
      status: "pending",
    };
    approvalList.add(request);
    notify(`Request ${request.id} submitted to approval queue.`);
  };

  /* ───── Budgets, recurring, savings ───── */
  const saveBudget = (budget) => {
    budgetList.upsert(budget);
    audit(
      "BUDGET_CONFIGURED",
      `${budget.department} · ${budget.category}`,
      null,
      {
        allocated: budget.allocated,
        hardStop: budget.hardStop,
      },
    );
    notify(`Budget policy saved for ${budget.category}.`);
  };

  const createRecurring = (rec) => {
    recurringList.add(rec);
    notify(`Scheduled recurring payment "${rec.title}".`);
  };

  const toggleRecurring = (id) => {
    recurringList.patch(id, toggle("status", "Active", "Paused"));
    notify("Recurring schedule status updated.");
  };

  const allocateSavings = (id, amount) => {
    savingsList.patch(id, (g) => ({ allocated: g.allocated + amount }));
    notify(`Allocated ${money(amount)} to savings goal.`);
  };

  /* ───── Organization & security ───── */
  const createDepartment = (dept) => {
    departmentList.add(dept);
    notify(`Department "${dept.name}" created.`);
  };

  const inviteMember = (member) => {
    memberList.add(member);
    notify(`Invitation sent to ${member.name}.`);
  };

  const toggleMember = (id) => {
    memberList.patch(id, toggle("status", "Active", "Suspended"));
    notify("Member account status updated.");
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

  /* ───── Views ───── */
  const views = {
    overview: (
      <Dashboard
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
        onNavigate={navigateToTab}
        onOpenNewTransfer={() => navigateToTab("transactions")}
        onOpenLedger={() => navigateToTab("ledger")}
        onExportReport={() =>
          notify("Exported November financial statement (CSV & PDF).")
        }
      />
    ),
    wallets: (
      <WalletsView
        {...{ roleKey, wallets, transactions }}
        onCreateWallet={createWallet}
        onUpdateWallet={updateWallet}
        onTopUpWallet={topUpWallet}
      />
    ),
    transactions: (
      <TransactionsView
        {...{ roleKey, transactions, wallets }}
        onRetryFailedTransaction={retryFailed}
        onSubmitExpense={submitExpense}
      />
    ),
    approvals: (
      <ApprovalsView
        {...{ roleKey, approvals }}
        onDecideApproval={decideApproval}
      />
    ),
    budgets: (
      <BudgetsView {...{ roleKey, budgets }} onSaveBudget={saveBudget} />
    ),
    recurring: (
      <RecurringView
        {...{ roleKey, recurring, wallets }}
        onCreateRecurring={createRecurring}
        onToggleRecurring={toggleRecurring}
      />
    ),
    savings: (
      <SavingsView
        {...{ roleKey, savings }}
        onAllocateSavings={allocateSavings}
      />
    ),
    departments: (
      <DepartmentsView
        {...{ departments }}
        onCreateDepartment={createDepartment}
      />
    ),
    members: (
      <MembersView
        {...{ roleKey, members }}
        onInviteMember={inviteMember}
        onToggleMemberStatus={toggleMember}
      />
    ),
    roles: <RolesView />,
    audit: <AuditLogsView {...{ roleKey, auditLogs }} />,
    notifications: (
      <NotificationsView
        {...{ notifications }}
        onMarkAllRead={markAllRead}
        onMarkRead={markRead}
        onNavigate={navigateToTab}
      />
    ),
    profile: (
      <ProfileSettingsView
        {...{ roleKey, biometricDevices }}
        onRegisterBiometric={registerBiometric}
        onRevokeBiometric={revokeBiometric}
        onNotifyToast={notify}
      />
    ),
  };
  views.settings = views.profile;

  return (
    <>
      <Routes>
        <Route path={basePath} element={<EmployeePageLayout />}>
          <Route
            index
            element={<Navigate to={`${basePath}/dashboard`} replace />}
          />
          <Route path="wallets" element={views["wallets"]} />
          <Route path="transactions" element={views["transactions"]} />
          <Route path="income-expense" element={<IncomeExpenseView />} />
          <Route path="analytics" element={<ExpenseAnalyticsView />} />
          <Route path="budgets" element={<MonthlyBudgetsView />} />
          <Route path="savings" element={<SavingsGoalsView />} />
          <Route path="reports" element={<ReportsForecastView />} />
          <Route path="approvals" element={views["approvals"]} />
          <Route path="financial-health" element={<FinancialHealthView />} />
          <Route
            path="financial-scenarios"
            element={<FinancialScenariosView />}
          />
          <Route path="loans" element={<LoansView />} />
          <Route path="loans/:id" element={<LoanDetailsView />} />
          <Route
            path="debt-management"
            element={<DebtManagementView />}
          />
          <Route
            path="shared-expenses"
            element={<SharedExpensesView />}
          />
          <Route path="notifications" element={views["notifications"]} />
          <Route path="profile" element={views["profile"]} />
          <Route path="settings" element={views["settings"]} />
          
          {/* ZR*/}

          <Route path="ledger" element={<LedgerPage />} />
          <Route path="recurring" element={<RecurringPage />} />

          <Route path="due-alerts" element={<DueAlertsPage />} />
          <Route path="dashboard" element={views["overview"]} />
          <Route path="support" element={<SupportPage />} />

        </Route>
      </Routes>
      <ToastContainer position="bottom-right" autoClose={3500} />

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
