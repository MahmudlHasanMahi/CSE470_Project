import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Alert,
  Avatar,
  Box,
  Chip,
  CircularProgress,
  Stack,
  Typography,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import AccountBalanceWalletRounded from "@mui/icons-material/AccountBalanceWalletRounded";
import AddRounded from "@mui/icons-material/AddRounded";
import TuneRounded from "@mui/icons-material/TuneRounded";
import { Stagger } from "../motion.jsx";
import {
  Amount,
  Btn,
  Caption,
  DetailDrawer,
  EmptyState,
  FormDialog,
  Heading,
  Meter,
  Panel,
  SearchField,
  StatusChip,
  Tile,
  lineColor,
  matches,
  meterColor,
  percent,
  softPrimary,
} from "../components/SharedUI.jsx";
import { money } from "../mockData.js";
import { useGetMyWallets } from "../../../api/users.api.js";
import {
  useCreateWallet,
  useTopUpWallet,
  useWalletMembers,
  useWalletTransactions,
} from "../../../api/wallets.api.js";
import { formatDate } from "../../../utils/format.js";

const WALLET_TYPES = ["Personal", "Department"];
const BLANK_WALLET = {
  name: "",
  type: "Personal",
  initialBalance: "50000",
};

const initials = (name = "") =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");

const limitLabel = (value) => (value != null ? money(value) : "No limit");

/**
 * Limits shown on a card.
 * The wallet's direct user (owner) has no spending limits — limits only apply
 * to wallet members, so they come from the membership row.
 */
const cardLimits = (w) => {
  const isOwner = w.canViewWalletLimits ?? !w.membership;
  if (isOwner) {
    return {
      monthlyLimit: null,
      spentThisMonth: Number(w.spentThisMonth ?? 0),
      perTxnLimit: null,
    };
  }
  return {
    monthlyLimit: w.membership?.monthlyLimit ?? null,
    spentThisMonth: Number(w.memberSpentThisMonth ?? 0),
    perTxnLimit: w.membership?.perTransactionLimit ?? null,
  };
};

export function WalletsView({ onNotifyToast }) {
  const navigate = useNavigate();
  const notify = onNotifyToast || (() => {});

  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState(null);
  const [topUp, setTopUp] = useState(null); // { wallet, amount }
  const [createOpen, setCreateOpen] = useState(false);
  const [newWallet, setNewWallet] = useState(BLANK_WALLET);

  const { data: wallets, isLoading, error } = useGetMyWallets();
  const topUpMutation = useTopUpWallet();
  const createWalletMutation = useCreateWallet();

  const allWallets = wallets ?? [];
  const visible = allWallets.filter((w) =>
    matches(search, w.name ?? "", w.department ?? "", w.type ?? ""),
  );
  const active = allWallets.find((w) => w.id === selectedId) ?? null;

  const {
    data: activeTxns = [],
    isLoading: txnsLoading,
    error: txnsError,
  } = useWalletTransactions(active?.id);

  const {
    data: walletMembers = [],
    isLoading: membersLoading,
    error: membersError,
  } = useWalletMembers(active?.id);

  const submitTopUp = () => {
    if (!topUp) return;
    const amount = Number(topUp.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      notify("Enter a top-up amount greater than 0.", "error");
      return;
    }
    topUpMutation.mutate(
      { walletId: topUp.wallet.id, amount },
      {
        onSuccess: (updated) => {
          notify(
            `Topped up ${money(amount)} to ${topUp.wallet.name}. New balance: ${money(updated.balance)}.`,
          );
          setTopUp(null);
        },
        onError: (err) => {
          const raw = err?.response?.data?.message;
          notify(
            Array.isArray(raw) ? raw.join(", ") : raw || "Top-up failed.",
            "error",
          );
        },
      },
    );
  };

  const activePerTxnLimit = active
    ? cardLimits(active).perTxnLimit
    : null;

  const submitCreateWallet = () => {
    if (!newWallet.name.trim()) {
      notify("Enter a wallet name.", "error");
      return;
    }
    const initialBalance = Number(newWallet.initialBalance);
    if (!Number.isFinite(initialBalance) || initialBalance < 0) {
      notify("Enter a valid initial balance.", "error");
      return;
    }
    createWalletMutation.mutate(
      {
        name: newWallet.name.trim(),
        type: newWallet.type,
        initialBalance,
      },
      {
        onSuccess: (created) => {
          notify(`Created wallet "${created.name}".`);
          setNewWallet(BLANK_WALLET);
          setCreateOpen(false);
        },
        onError: (err) => {
          const raw = err?.response?.data?.message;
          notify(
            Array.isArray(raw) ? raw.join(", ") : raw || "Could not create wallet.",
            "error",
          );
        },
      },
    );
  };

  return (
    <Stagger>
      <Box
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 2,
          mb: 3,
        }}
      >
        <SearchField
          value={search}
          onChange={setSearch}
          placeholder="Search wallets by name, type, or department..."
        />
        <Btn
          variant="contained"
          startIcon={<AddRounded />}
          onClick={() => setCreateOpen(true)}
        >
          Create Wallet
        </Btn>
      </Box>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          Could not load your wallets. Please refresh and try again.
        </Alert>
      )}

      {isLoading ? (
        <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
          <CircularProgress />
        </Box>
      ) : visible.length === 0 ? (
        <EmptyState
          title={search ? "No matching wallets" : "No wallets yet"}
          description={
            search
              ? "Try a different name, type, or department."
              : "Wallets assigned to you will appear here."
          }
        />
      ) : (
        <Box
          sx={{
            display: "grid",
            gap: 2.5,
            gridTemplateColumns: {
              xs: "1fr",
              md: "repeat(2, 1fr)",
              xl: "repeat(3, 1fr)",
            },
          }}
        >
          {visible.map((w, idx) => {
            const inactive = w.status !== "active";
            const { monthlyLimit, spentThisMonth, perTxnLimit } = cardLimits(w);
            const pct = monthlyLimit ? percent(spentThisMonth, monthlyLimit) : 0;
            const meta = [w.department, w.type].filter(Boolean).join(" · ");

            return (
              <Panel
                key={w.id}
                sx={{
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  transition:
                    "opacity 0.2s ease, filter 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease",
                  ...(inactive
                    ? {
                        opacity: 0.55,
                        filter: "grayscale(1)",
                        pointerEvents: "none",
                        userSelect: "none",
                        cursor: "not-allowed",
                      }
                    : {
                        cursor: "pointer",
                        "&:hover": {
                          borderColor: "primary.main",
                          boxShadow: (t) =>
                            `0 12px 28px ${alpha(t.palette.primary.main, 0.12)}`,
                        },
                      }),
                }}
              >
                <Box
                  onClick={
                    inactive ? undefined : () => setSelectedId(w.id)
                  }
                >
                  <Box
                    sx={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      gap: 1,
                    }}
                  >
                    <Box
                      sx={{
                        display: "flex",
                        alignItems: "center",
                        gap: 1.25,
                      }}
                    >
                      <Avatar
                        variant="rounded"
                        sx={{
                          bgcolor: (t) =>
                            alpha(t.palette.primary.main, 0.12),
                          color: "primary.main",
                          borderRadius: "10px",
                        }}
                      >
                        <AccountBalanceWalletRounded fontSize="small" />
                      </Avatar>
                      <Box>
                        <Typography
                          variant="subtitle1"
                          fontWeight={700}
                          sx={{ lineHeight: 1.25 }}
                        >
                          {w.name}
                        </Typography>
                        <Caption>{meta}</Caption>
                      </Box>
                    </Box>
                    <StatusChip status={w.status} />
                  </Box>

                  <Box sx={{ my: 2.5 }}>
                    <Caption>Available Balance</Caption>
                    <Typography
                      variant="h4"
                      fontWeight={700}
                      sx={{ fontVariantNumeric: "tabular-nums" }}
                    >
                      {money(w.balance)}
                    </Typography>
                  </Box>

                  {monthlyLimit != null && (
                    <Meter
                      sx={{ mb: 2 }}
                      value={pct}
                      height={7}
                      delay={0.2 + idx * 0.08}
                      color={meterColor(pct)}
                      left={<Caption>Monthly Spend Allowance</Caption>}
                      right={
                        <Caption fontWeight={600} color="text.primary">
                          {money(spentThisMonth)} / {money(monthlyLimit)}
                        </Caption>
                      }
                    />
                  )}

                  <Tile row p={1.25}>
                    <Caption>Per-Transaction Limit</Caption>
                    <Caption fontWeight={700} color="text.primary">
                      {limitLabel(perTxnLimit)}
                    </Caption>
                  </Tile>
                </Box>

                <Box
                  sx={{
                    display: "flex",
                    gap: 1,
                    mt: 2,
                    pt: 1.5,
                    borderTop: 1,
                    borderColor: lineColor,
                  }}
                >
                  <Btn
                    size="small"
                    fullWidth
                    variant="outlined"
                    startIcon={<TuneRounded />}
                    disabled={inactive}
                    onClick={() => setSelectedId(w.id)}
                  >
                    Rules & Members
                  </Btn>
                  <Btn
                    size="small"
                    variant="contained"
                    sx={{ flexShrink: 0 }}
                    disabled={inactive}
                    onClick={() => setTopUp({ wallet: w, amount: "50000" })}
                  >
                    Top Up
                  </Btn>
                </Box>
              </Panel>
            );
          })}
        </Box>
      )}

      {/* Wallet details, members & activity */}
      <DetailDrawer
        open={Boolean(active)}
        onClose={() => setSelectedId(null)}
        title={active?.name || ""}
        subtitle={
          active
            ? [active.id, active.type, active.department]
                .filter(Boolean)
                .join(" · ")
            : ""
        }
        width={520}
      >
        {active && (
          <Box sx={{ display: "grid", gap: 3 }}>
            <Tile
              paper
              radius={12}
              p={2}
              sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 2 }}
            >
              <Box>
                <Caption>Available Balance</Caption>
                <Typography variant="h5" fontWeight={700}>
                  {money(active.balance)}
                </Typography>
                <Caption block sx={{ mt: 0.5 }}>
                  {active.currency ?? "BDT"}
                </Caption>
              </Box>
              <Box>
                <Caption>Per-Transaction Limit</Caption>
                <Typography variant="h5" fontWeight={700}>
                  {limitLabel(activePerTxnLimit)}
                </Typography>
                <Stack direction="row" alignItems="center" spacing={1} sx={{ mt: 0.5 }}>
                  <StatusChip status={active.status} />
                </Stack>
              </Box>
            </Tile>

            <Box>
              <Heading>Wallet Member</Heading>
              {membersLoading ? (
                <Stack direction="row" alignItems="center" spacing={1} sx={{ py: 1 }}>
                  <CircularProgress size={18} />
                  <Caption>Loading members...</Caption>
                </Stack>
              ) : membersError ? (
                <Alert severity="error">Could not load wallet members.</Alert>
              ) : walletMembers.length === 0 ? (
                <Caption>No members are associated with this wallet.</Caption>
              ) : (
                <Box sx={{ display: "grid", gap: 1.25 }}>
                  {walletMembers.map((m) => (
                    <Tile
                      paper
                      row
                      key={m.id}
                      p={1.5}
                      onClick={() => {
                        setSelectedId(null);
                        navigate("/manager/members");
                      }}
                      sx={{
                        cursor: "pointer",
                        transition:
                          "border-color 0.2s ease, background-color 0.2s ease",
                        "&:hover": {
                          borderColor: "primary.main",
                          bgcolor: (t) =>
                            alpha(t.palette.primary.main, 0.04),
                        },
                      }}
                    >
                      <Box
                        sx={{
                          display: "flex",
                          alignItems: "center",
                          gap: 1.25,
                          minWidth: 0,
                        }}
                      >
                        <Avatar
                          sx={{
                            width: 36,
                            height: 36,
                            bgcolor: softPrimary,
                            color: "primary.main",
                            fontSize: 12.5,
                            fontWeight: 700,
                            flexShrink: 0,
                          }}
                        >
                          {initials(m.name)}
                        </Avatar>
                        <Box sx={{ minWidth: 0 }}>
                          <Typography
                            variant="body2"
                            fontWeight={600}
                            noWrap
                          >
                            {m.name}
                          </Typography>
                          <Caption block noWrap>
                            {m.email}
                          </Caption>
                          <Caption block noWrap>
                            {m.role}
                            {m.monthlyLimit != null
                              ? ` · Monthly cap ${money(m.monthlyLimit)}`
                              : ""}
                          </Caption>
                        </Box>
                      </Box>
                      <Chip
                        size="small"
                        variant="outlined"
                        color={m.canSpend ? "success" : "default"}
                        label={m.canSpend ? "Can spend" : "View only"}
                        sx={{
                          height: 22,
                          fontSize: 11.5,
                          fontWeight: 600,
                          flexShrink: 0,
                        }}
                      />
                    </Tile>
                  ))}
                </Box>
              )}
            </Box>

            <Box>
              <Heading>Recent Wallet Activity</Heading>
              <Caption block sx={{ mb: 1 }}>
                Latest 5 transactions
              </Caption>
              {txnsLoading ? (
                <Stack direction="row" alignItems="center" spacing={1} sx={{ py: 1 }}>
                  <CircularProgress size={18} />
                  <Caption>Loading activity...</Caption>
                </Stack>
              ) : txnsError ? (
                <Alert severity="error">Could not load wallet activity.</Alert>
              ) : activeTxns.length === 0 ? (
                <Caption>
                  No recent transactions posted on this wallet.
                </Caption>
              ) : (
                <Box sx={{ display: "grid", gap: 1 }}>
                  {activeTxns.map((t) => {
                    const outgoing = t.direction === "out";
                    return (
                      <Tile paper row key={t.id} p={1.25}>
                        <Box sx={{ minWidth: 0 }}>
                          <Typography variant="body2" fontWeight={600} noWrap>
                            {t.description || t.reference || "Transaction"}
                          </Typography>
                          <Caption noWrap>
                            {outgoing ? "Sent to" : "Received from"}{" "}
                            {t.counterparty?.name ?? "External account"} ·{" "}
                            {formatDate(t.occurredAt)}
                          </Caption>
                        </Box>
                        <Stack
                          sx={{ alignItems: "flex-end", flexShrink: 0 }}
                          spacing={0.5}
                        >
                          <Amount
                            value={
                              outgoing ? -Number(t.amount) : Number(t.amount)
                            }
                          />
                          <StatusChip status={t.status} />
                        </Stack>
                      </Tile>
                    );
                  })}
                </Box>
              )}
            </Box>
          </Box>
        )}
      </DetailDrawer>

      <FormDialog
        open={Boolean(topUp)}
        onClose={() => setTopUp(null)}
        title={`Top Up ${topUp?.wallet.name ?? ""}`}
        submitLabel="Confirm Allocation"
        form={{ amount: topUp?.amount ?? "" }}
        setForm={(updater) =>
          setTopUp((t) =>
            t
              ? {
                  ...t,
                  ...(typeof updater === "function" ? updater(t) : updater),
                }
              : t,
          )
        }
        onSubmit={submitTopUp}
        intro={
          topUp && (
            <Typography variant="body2" color="text.secondary">
              Current balance: <strong>{money(topUp.wallet.balance)}</strong>.
              Funds transfer instantly from the central treasury ledger.
            </Typography>
          )
        }
        fields={[
          { key: "amount", label: "Top-Up Amount (BDT)", type: "number" },
        ]}
      />

      <FormDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Wallet"
        submitLabel="Create Wallet"
        onSubmit={submitCreateWallet}
        form={newWallet}
        setForm={setNewWallet}
        fields={[
          {
            key: "name",
            label: "Wallet Name",
            placeholder: "e.g., Q4 Roadshow Operations",
          },
          {
            key: "type",
            label: "Wallet Type",
            options: WALLET_TYPES,
          },
          {
            key: "initialBalance",
            label: "Initial Balance (BDT)",
            type: "number",
          },
        ]}
      />
    </Stagger>
  );
}
