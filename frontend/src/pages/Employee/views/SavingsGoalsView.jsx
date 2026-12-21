import { useState } from "react";
import {
  Alert,
  Box,
  Grid,
  IconButton,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import AddRounded from "@mui/icons-material/AddRounded";
import EditRounded from "@mui/icons-material/EditRounded";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import HistoryRounded from "@mui/icons-material/HistoryRounded";
import SavingsRounded from "@mui/icons-material/SavingsRounded";
import AccountBalanceRounded from "@mui/icons-material/AccountBalanceRounded";
import LockRounded from "@mui/icons-material/LockRounded";
import EventRounded from "@mui/icons-material/EventRounded";
import {
  Btn,
  Caption,
  ConfirmDialog,
  DataTable,
  DetailDrawer,
  EmptyState,
  FormDialog,
  Meter,
  Panel,
  StatCard,
  StatusChip,
} from "../components/SharedUI.jsx";
import {
  useAllocateFunds,
  useCreateSavingsGoal,
  useDeallocateFunds,
  useDeleteSavingsGoal,
  useSavingsGoal,
  useSavingsGoals,
  useUpdateSavingsGoal,
} from "../../../api/savingsGoals.api.js";
import { apiErrorMessage, formatTaka } from "../../../utils/money.js";
import { formatDateKey, todayKey } from "../../../utils/finance.js";
import { formatDate, formatTime } from "../../../utils/format.js";

const emptyGoal = () => ({
  name: "",
  targetAmount: "",
  targetDate: "",
  description: "",
  status: "active",
});

const STATUS_OPTIONS = [
  { value: "active", label: "Active" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
];

const isMoney = (v) => /^\d+(\.\d{1,2})?$/.test(String(v).trim()) && Number(v) > 0;

export function SavingsGoalsView() {
  const { data, isLoading, isError, error } = useSavingsGoals();
  const createGoal = useCreateSavingsGoal();
  const updateGoal = useUpdateSavingsGoal();
  const deleteGoal = useDeleteSavingsGoal();
  const allocate = useAllocateFunds();
  const deallocate = useDeallocateFunds();

  const [goalDialog, setGoalDialog] = useState(null); // null | { goal? }
  const [goalForm, setGoalForm] = useState(emptyGoal);
  const [goalError, setGoalError] = useState("");

  const [moveTarget, setMoveTarget] = useState(null); // goal being (de)allocated
  const [moveForm, setMoveForm] = useState({ mode: "allocate", amount: "", note: "" });
  const [moveError, setMoveError] = useState("");

  const [historyId, setHistoryId] = useState(null);
  const { data: history, isLoading: historyLoading } = useSavingsGoal(historyId);

  const [deleteTarget, setDeleteTarget] = useState(null);

  const summary = data?.summary;
  const goals = data?.goals || [];
  const unallocated = Number(summary?.unallocated || 0);
  const editingGoal = goalDialog?.goal || null;

  /* ───── goal create / edit ───── */
  const openGoal = (goal) => {
    setGoalForm(
      goal
        ? {
            name: goal.name,
            targetAmount: goal.targetAmount,
            targetDate: goal.targetDate || "",
            description: goal.description || "",
            status: goal.status,
          }
        : emptyGoal(),
    );
    setGoalError("");
    setGoalDialog({ goal });
  };

  const saveGoal = async () => {
    if (!goalForm.name.trim()) return setGoalError("Give the goal a name.");
    if (!isMoney(goalForm.targetAmount))
      return setGoalError("Enter a positive target amount with at most 2 decimal places.");
    const payload = {
      name: goalForm.name.trim(),
      targetAmount: String(goalForm.targetAmount).trim(),
      targetDate: goalForm.targetDate || null,
      description: goalForm.description,
    };
    try {
      if (editingGoal) {
        await updateGoal.mutateAsync({ id: editingGoal.id, ...payload, status: goalForm.status });
      } else {
        await createGoal.mutateAsync(payload);
      }
      setGoalDialog(null);
    } catch (err) {
      setGoalError(apiErrorMessage(err, "Could not save the goal."));
    }
  };

  /* ───── allocate / deallocate ───── */
  const openMove = (goal, mode) => {
    setMoveTarget(goal);
    setMoveForm({ mode, amount: "", note: "" });
    setMoveError("");
  };

  const maxForMove = (goal, mode) =>
    mode === "allocate"
      ? Math.max(0, Math.min(unallocated, Number(goal.remaining)))
      : Number(goal.allocated);

  const saveMove = async () => {
    const { mode, amount, note } = moveForm;
    if (!isMoney(amount))
      return setMoveError("Enter a positive amount with at most 2 decimal places.");
    if (Number(amount) > maxForMove(moveTarget, mode) + 1e-9)
      return setMoveError(
        mode === "allocate"
          ? `You can allocate at most ${formatTaka(maxForMove(moveTarget, mode))} right now.`
          : `You can deallocate at most ${formatTaka(moveTarget.allocated)}.`,
      );
    try {
      const fn = mode === "allocate" ? allocate : deallocate;
      await fn.mutateAsync({ id: moveTarget.id, amount: String(amount).trim(), note });
      setMoveTarget(null);
    } catch (err) {
      setMoveError(apiErrorMessage(err, "Could not update the allocation."));
    }
  };

  const confirmDelete = async () => {
    await deleteGoal.mutateAsync(deleteTarget.id);
    if (historyId === deleteTarget.id) setHistoryId(null);
    setDeleteTarget(null);
  };

  const historyColumns = [
    {
      label: "When",
      render: (a) => (
        <Box>
          <Typography variant="body2">{formatDate(a.createdAt)}</Typography>
          <Caption>{formatTime(a.createdAt)}</Caption>
        </Box>
      ),
    },
    {
      label: "Change",
      render: (a) => (
        <Typography
          variant="body2"
          fontWeight={700}
          color={a.kind === "allocate" ? "success.main" : "warning.main"}
        >
          {a.kind === "allocate" ? "+" : "−"}
          {formatTaka(a.amount)}
        </Typography>
      ),
    },
    { label: "Note", render: (a) => a.note || <Caption>—</Caption> },
  ];

  return (
    <Box sx={{ display: "grid", gap: 3 }}>
      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 2 }}>
        <Box>
          <Typography variant="h5" fontWeight={700}>Savings Goals</Typography>
          <Caption>Earmark part of your recorded funds for goals. Wallet balances are never moved.</Caption>
        </Box>
        <Btn variant="contained" startIcon={<AddRounded />} onClick={() => openGoal(null)}>
          New Goal
        </Btn>
      </Box>

      {isError && (
        <Alert severity="error" sx={{ borderRadius: "10px" }}>
          {apiErrorMessage(error, "Could not load savings goals.")}
        </Alert>
      )}

      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, sm: 4 }}>
          <StatCard
            label="Recorded Net Funds"
            value={Number(summary?.recordedNetFunds || 0)}
            format={formatTaka}
            note={`${formatTaka(summary?.recordedIncome || 0)} in · ${formatTaka(summary?.recordedExpenses || 0)} out`}
            icon={<AccountBalanceRounded fontSize="small" />}
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <StatCard
            label="Allocated to Goals"
            value={Number(summary?.totalAllocated || 0)}
            format={formatTaka}
            note="Earmarked on active and completed goals"
            tone="secondary"
            icon={<LockRounded fontSize="small" />}
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <StatCard
            label="Unallocated Available"
            value={unallocated}
            format={formatTaka}
            note={summary?.overAllocated ? "Spending exceeded your allocations" : "Free to allocate"}
            tone={summary?.overAllocated ? "error" : "success"}
            icon={<SavingsRounded fontSize="small" />}
          />
        </Grid>
      </Grid>

      {summary?.overAllocated && (
        <Alert severity="warning" sx={{ borderRadius: "10px" }}>
          Your recorded expenses have grown since you allocated, so allocations are{" "}
          {formatTaka(Math.abs(unallocated))} more than your net funds. Deallocate from a goal or record more income.
        </Alert>
      )}

      {!isLoading && goals.length === 0 ? (
        <EmptyState
          title="No savings goals yet"
          description="Create a goal (e.g. ৳50,000 emergency fund) and allocate unallocated funds to it."
        />
      ) : (
        <Grid container spacing={2.5}>
          {goals.map((goal) => {
            const active = goal.status === "active";
            return (
              <Grid key={goal.id} size={{ xs: 12, md: 6, xl: 4 }}>
                <Panel
                  title={goal.name}
                  subtitle={goal.description || undefined}
                  action={
                    <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                      <StatusChip status={goal.reached && active ? "On Track" : goal.status} />
                      <Tooltip title="Allocation history">
                        <IconButton size="small" aria-label="Allocation history" onClick={() => setHistoryId(goal.id)}>
                          <HistoryRounded fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <IconButton size="small" aria-label="Edit goal" onClick={() => openGoal(goal)}>
                        <EditRounded fontSize="small" />
                      </IconButton>
                      <IconButton size="small" color="error" aria-label="Delete goal" onClick={() => setDeleteTarget(goal)}>
                        <DeleteOutlineRounded fontSize="small" />
                      </IconButton>
                    </Box>
                  }
                >
                  <Meter
                    value={goal.progressPct}
                    color={goal.reached ? "success" : "primary"}
                    left={
                      <Typography variant="body2" fontWeight={600}>
                        {formatTaka(goal.allocated)} of {formatTaka(goal.targetAmount)}
                      </Typography>
                    }
                    right={
                      <Typography variant="body2" fontWeight={600} color="text.secondary">
                        {goal.progressPct}%
                      </Typography>
                    }
                  />
                  <Box sx={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 1, mt: 1.25 }}>
                    <Caption>
                      {goal.reached ? "Target reached" : `${formatTaka(goal.remaining)} to go`}
                      {goal.monthlyNeeded ? ` · ${formatTaka(goal.monthlyNeeded)}/month to finish on time` : ""}
                    </Caption>
                    {goal.targetDate && (
                      <Caption sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                        <EventRounded sx={{ fontSize: 14 }} />
                        {formatDateKey(goal.targetDate)}
                      </Caption>
                    )}
                  </Box>
                  <Box sx={{ display: "flex", gap: 1, mt: 2 }}>
                    <Btn
                      size="small"
                      variant="contained"
                      disabled={!active || goal.reached || unallocated <= 0}
                      onClick={() => openMove(goal, "allocate")}
                    >
                      Allocate
                    </Btn>
                    <Btn
                      size="small"
                      variant="outlined"
                      disabled={goal.status === "cancelled" || Number(goal.allocated) <= 0}
                      onClick={() => openMove(goal, "deallocate")}
                    >
                      Deallocate
                    </Btn>
                  </Box>
                </Panel>
              </Grid>
            );
          })}
        </Grid>
      )}

      {/* Create / edit goal */}
      <FormDialog
        open={Boolean(goalDialog)}
        onClose={() => setGoalDialog(null)}
        title={editingGoal ? "Edit Savings Goal" : "New Savings Goal"}
        form={goalForm}
        setForm={setGoalForm}
        onSubmit={saveGoal}
        submitLabel={editingGoal ? "Save Changes" : "Create Goal"}
        fields={[
          { key: "name", label: "Goal name", placeholder: "Emergency fund" },
          { key: "targetAmount", label: "Target amount (৳)", type: "number", placeholder: "50000", slotProps: { htmlInput: { min: 0, step: "0.01" } } },
          {
            key: "targetDate",
            label: "Target date (optional)",
            type: "date",
            slotProps: { inputLabel: { shrink: true }, htmlInput: { min: todayKey() } },
          },
          { key: "description", label: "Description (optional)", multiline: true, minRows: 2 },
          { key: "status", label: "Status", options: STATUS_OPTIONS, show: Boolean(editingGoal) },
        ]}
      >
        {editingGoal && goalForm.status === "cancelled" && editingGoal.status !== "cancelled" && (
          <Alert severity="info" sx={{ borderRadius: "10px" }}>
            Cancelling releases this goal's {formatTaka(editingGoal.allocated)} back to unallocated funds.
          </Alert>
        )}
        {goalError && <Alert severity="error" sx={{ borderRadius: "10px" }}>{goalError}</Alert>}
      </FormDialog>

      {/* Allocate / deallocate */}
      <FormDialog
        open={Boolean(moveTarget)}
        onClose={() => setMoveTarget(null)}
        title={moveTarget ? `Move funds · ${moveTarget.name}` : ""}
        form={moveForm}
        setForm={setMoveForm}
        onSubmit={saveMove}
        submitLabel={moveForm.mode === "allocate" ? "Allocate" : "Deallocate"}
        intro={
          moveTarget ? (
            <Box sx={{ display: "grid", gap: 1.5 }}>
              <ToggleButtonGroup
                exclusive
                size="small"
                value={moveForm.mode}
                onChange={(_, mode) => mode && setMoveForm((f) => ({ ...f, mode }))}
                fullWidth
              >
                <ToggleButton value="allocate" disabled={moveTarget.status !== "active"}>Allocate</ToggleButton>
                <ToggleButton value="deallocate" disabled={Number(moveTarget.allocated) <= 0}>Deallocate</ToggleButton>
              </ToggleButtonGroup>
              <Caption block>
                {moveForm.mode === "allocate"
                  ? `Unallocated: ${formatTaka(Math.max(unallocated, 0))} · goal needs ${formatTaka(moveTarget.remaining)}`
                  : `Currently allocated to this goal: ${formatTaka(moveTarget.allocated)}`}
              </Caption>
            </Box>
          ) : null
        }
        fields={[
          {
            key: "amount",
            label: "Amount (৳)",
            type: "number",
            slotProps: { htmlInput: { min: 0, step: "0.01" } },
          },
          { key: "note", label: "Note (optional)", placeholder: "e.g. December bonus" },
        ]}
      >
        {moveTarget && (
          <Btn
            size="small"
            variant="text"
            sx={{ justifySelf: "start" }}
            onClick={() => setMoveForm((f) => ({ ...f, amount: maxForMove(moveTarget, f.mode).toFixed(2) }))}
          >
            Use maximum ({formatTaka(maxForMove(moveTarget, moveForm.mode))})
          </Btn>
        )}
        {moveError && <Alert severity="error" sx={{ borderRadius: "10px" }}>{moveError}</Alert>}
      </FormDialog>

      {/* History */}
      <DetailDrawer
        open={Boolean(historyId)}
        onClose={() => setHistoryId(null)}
        title={history?.name || "Allocation history"}
        subtitle={history ? `${formatTaka(history.allocated)} allocated of ${formatTaka(history.targetAmount)}` : undefined}
        width={520}
      >
        {historyLoading ? (
          <Caption>Loading…</Caption>
        ) : history?.allocations?.length ? (
          <DataTable columns={historyColumns} rows={history.allocations} minWidth={380} />
        ) : (
          <EmptyState title="No allocations yet" description="Allocate funds to start tracking this goal." />
        )}
      </DetailDrawer>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        title="Delete Savings Goal"
        description={deleteTarget ? `Delete "${deleteTarget.name}" and its allocation history?` : ""}
        warningText={
          Number(deleteTarget?.allocated) > 0
            ? `${formatTaka(deleteTarget.allocated)} will return to unallocated funds. No wallet balance changes.`
            : undefined
        }
        confirmLabel="Delete"
        confirmColor="error"
      />
    </Box>
  );
}

