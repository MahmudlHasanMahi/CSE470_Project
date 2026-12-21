import { Outlet } from "react-router-dom";
import { useLocation } from "react-router-dom";
import { NavigationShell } from "../components/NavigationShell";
import { AnimatePresence, motion } from "framer-motion";
import { useMe } from "../../../api/users.api.js";
import { useMyApprovals } from "../../../api/transaction.api.js";

const EmployeePageLayout = () => {
  const roleKey = "dept_admin";
  const { pathname } = useLocation();
  const activeTab = pathname.split("/")[2] || "dashboard";
  const { data: me } = useMe();
  const { data: myApprovals = [] } = useMyApprovals();
  const pendingApprovals = myApprovals.filter(
    (a) => a.status === "pending_approval",
  ).length;
  const isApprover = me?.role === "manager" || me?.role === "org_admin";
  const badges = isApprover && pendingApprovals > 0
    ? { approvals: pendingApprovals }
    : {};
  return (
    <>
      <NavigationShell
        {...{ activeTab, roleKey, badges }}
        // onSelectTab={selectTab}
        // onChangeRole={changeRole}
        // onMarkAllRead={markAllRead}
        // onMarkRead={markRead}
        // searchData={{ wallets, transactions }}
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={`${roleKey}-${activeTab}`}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22 }}
          >
            <Outlet />
          </motion.div>
        </AnimatePresence>

        {/* <ConfirmDialog
          open={logoutOpen}
          onClose={() => setLogoutOpen(false)}
          onConfirm={() => {
            setLogoutOpen(false);
            notify(
              "Session locked. Redirecting to EkPocket sign-in...",
              "info",
            );
          }}
          title="Sign Out of EkPocket?"
          description="Your active WebAuthn session token will be terminated on this browser."
          confirmLabel="Sign Out"
          confirmColor="error"
        />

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
        </Snackbar> */}
      </NavigationShell>
    </>
  );
};

export default EmployeePageLayout;
