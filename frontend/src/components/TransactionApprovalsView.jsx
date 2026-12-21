import { useState } from "react";
import { Alert, Box, Chip, Tab, Tabs, Typography } from "@mui/material";
import CheckRounded from "@mui/icons-material/CheckRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import { Stagger } from "../pages/Manager/motion.jsx";
import {
  Btn,
  Caption,
  ConfirmDialog,
  EmptyState,
  Panel,
  StatusChip,
  Tile,
} from "../pages/Manager/components/SharedUI.jsx";
import { money } from "../pages/Manager/mockData.js";
import { formatDate } from "../utils/format";
import {
  useMyApprovals,
  useApproveTransaction,
  useRejectTransaction,
} from "../api/transaction.api.js";

const TAB_FOR_STATUS = {
  pending_approval: "pending",
  posted: "approved",
  rejected: "rejected",
};

export function TransactionApprovalsView() {
  const { data: approvals = [], isLoading, error } = useMyApprovals();
  const approve = useApproveTransaction();
  const reject = useRejectTransaction();
  const [tab, setTab] = useState("pending");
  const [confirm, setConfirm] = useState(null);
  const [actionError, setActionError] = useState(null);

  const pendingCount = approvals.filter(
    (a) => a.status === "pending_approval",
  ).length;

  const rows = approvals.filter(
    (a) => tab === "all" || TAB_FOR_STATUS[a.status] === tab,
  );

  const closeConfirm = () => {
    setConfirm(null);
    setActionError(null);
  };

  const confirmDecision = () => {
    if (!confirm) return;
    const mutation = confirm.decision === "approved" ? approve : reject;
    setActionError(null);
    mutation.mutate(confirm.item.id, {
      onSuccess: () => setConfirm(null),
      onError: (err) => {
        const m = err?.response?.data?.message;
        setActionError(Array.isArray(m) ? m[0] : (m ?? "Action failed"));
      },
    });
  };

  const deciding = confirm?.decision === "approved" ? approve : reject;

  return (
    <Stagger>
      <Panel
        title="Transaction Approval Queue"
        subtitle="Limit-breaching transactions submitted by wallet members await your decision"
        action={
          <Tabs
            value={tab}
            onChange={(_, v) => setTab(v)}
            sx={{
              minHeight: 36,
              "& .MuiTab-root": {
                minHeight: 36,
                textTransform: "none",
                fontWeight: 600,
                fontSize: 13,
              },
            }}
          >
            <Tab value="pending" label={`Pending (${pendingCount})`} />
            <Tab value="approved" label="Approved" />
            <Tab value="rejected" label="Rejected" />
            <Tab value="all" label="All" />
          </Tabs>
        }
      >
        {isLoading ? (
          <Caption>Loading approval requests…</Caption>
        ) : error ? (
          <Alert severity="error" sx={{ borderRadius: "10px" }}>
            Could not load approval requests.
          </Alert>
        ) : rows.length === 0 ? (
          <EmptyState
            title="No approval requests in this queue"
            description="Limit-breaching transactions submitted to you will appear here."
          />
        ) : (
          <Box sx={{ display: "grid", gap: 2 }}>
            {rows.map((item) => (
              <Tile key={item.id} radius={12} p={2.25}>
                <Box
                  sx={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    flexWrap: "wrap",
                    gap: 2,
                  }}
                >
                  <Box sx={{ flex: 1, minWidth: 240 }}>
                    <Box
                      sx={{
                        display: "flex",
                        alignItems: "center",
                        gap: 1,
                        flexWrap: "wrap",
                      }}
                    >
                      <Typography variant="subtitle1" fontWeight={700}>
                        {item.description || item.type}
                      </Typography>
                      <Chip
                        size="small"
                        label={item.reference}
                        variant="outlined"
                        sx={{ height: 22 }}
                      />
                      <StatusChip status={item.status} />
                    </Box>
                    <Caption block sx={{ mt: 0.25 }}>
                      Requested by{" "}
                      <strong>{item.creator?.name ?? "—"}</strong>
                      {item.creator?.email ? ` (${item.creator.email})` : ""}{" "}
                      · {item.source?.name ?? "—"} →{" "}
                      {item.destination?.name ?? "—"} ·{" "}
                      {formatDate(item.createdAt)}
                    </Caption>
                    {item.approvalReason && (
                      <Box sx={{ mt: 1 }}>
                        <Chip
                          size="small"
                          color="warning"
                          label={item.approvalReason}
                          sx={{
                            height: "auto",
                            py: 0.5,
                            whiteSpace: "normal",
                            maxWidth: "100%",
                          }}
                        />
                      </Box>
                    )}
                  </Box>
                  <Box sx={{ textAlign: { xs: "left", sm: "right" } }}>
                    <Typography
                      variant="h5"
                      fontWeight={700}
                      sx={{ fontVariantNumeric: "tabular-nums" }}
                    >
                      {money(item.amount)}
                    </Typography>
                    <Caption>{item.category?.name ?? "Uncategorized"}</Caption>
                  </Box>
                </Box>

                {item.status === "pending_approval" && (
                  <Tile paper row sx={{ mt: 1.75, p: 1.25, flexWrap: "wrap" }}>
                    <Caption>
                      Approving will move the funds immediately.
                    </Caption>
                    <Box
                      sx={{ display: "flex", gap: 1, alignItems: "center" }}
                    >
                      <Btn
                        size="small"
                        variant="outlined"
                        color="error"
                        startIcon={<CloseRounded />}
                        onClick={() =>
                          setConfirm({ item, decision: "rejected" })
                        }
                      >
                        Reject
                      </Btn>
                      <Btn
                        size="small"
                        variant="contained"
                        startIcon={<CheckRounded />}
                        onClick={() =>
                          setConfirm({ item, decision: "approved" })
                        }
                      >
                        Approve
                      </Btn>
                    </Box>
                  </Tile>
                )}
              </Tile>
            ))}
          </Box>
        )}
      </Panel>

      <ConfirmDialog
        open={Boolean(confirm)}
        onClose={closeConfirm}
        onConfirm={confirmDecision}
        title={
          confirm?.decision === "approved"
            ? `Approve Transaction — ${money(confirm?.item?.amount ?? 0)}`
            : `Reject Transaction ${confirm?.item?.reference ?? ""}`
        }
        description={
          confirm
            ? `You are about to ${
                confirm.decision === "approved" ? "approve" : "reject"
              } "${confirm.item.description ?? confirm.item.type}" requested by ${
                confirm.item.creator?.name ?? "a wallet member"
              } from ${confirm.item.source?.name ?? "a wallet"}.`
            : ""
        }
        warningText={
          confirm?.decision === "approved"
            ? confirm.item.approvalReason
            : null
        }
        confirmLabel={
          deciding.isPending
            ? "Working..."
            : confirm?.decision === "approved"
              ? "Confirm & Authorize"
              : "Confirm Rejection"
        }
        confirmColor={confirm?.decision === "approved" ? "primary" : "error"}
      >
        {actionError && (
          <Alert severity="error" sx={{ borderRadius: "10px" }}>
            {actionError}
          </Alert>
        )}
      </ConfirmDialog>
    </Stagger>
  );
}
