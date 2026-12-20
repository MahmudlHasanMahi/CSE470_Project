import { useState } from "react";
import {
  Alert,
  Box,
  CircularProgress,
  Stack,
  Typography,
} from "@mui/material";
import WalletCard from "../../../components/WalletCard.jsx";
import { Stagger } from "../motion.jsx";
import {
  Amount,
  Caption,
  DetailDrawer,
  EmptyState,
  Heading,
  KV,
  Meter,
  SearchField,
  StatusChip,
  Tile,
  matches,
  meterColor,
  percent,
} from "../components/SharedUI.jsx";
import { money } from "../mockData.js";
import { useGetMyWallets } from "../../../api/users.api.js";
import { useWalletTransactions } from "../../../api/wallets.api.js";
import { formatDate } from "../../../utils/format";

const limitLabel = (value) => (value != null ? money(value) : "No limit");

export function WalletsView() {
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState(null);
  const { data: wallets, isLoading, error } = useGetMyWallets();

  const allWallets = wallets ?? [];
  const visible = allWallets.filter((wallet) =>
    matches(
      search,
      wallet?.name ?? "",
      wallet?.department ?? "",
      wallet?.type ?? "",
    ),
  );
  const active = allWallets.find((w) => w.id === selectedId) ?? null;

  const {
    data: activeTxns = [],
    isLoading: txnsLoading,
    error: txnsError,
  } = useWalletTransactions(active?.id);

  const walletPct =
    active?.monthlyLimit != null
      ? percent(Number(active.spentThisMonth ?? 0), Number(active.monthlyLimit))
      : 0;
  const memberMonthlyLimit = active?.membership?.monthlyLimit;
  const memberPct =
    memberMonthlyLimit != null
      ? percent(
          Number(active.memberSpentThisMonth ?? 0),
          Number(memberMonthlyLimit),
        )
      : 0;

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
          {visible.map((w, idx) => (
            <WalletCard
              key={w.id}
              index={idx}
              setSelectedId={setSelectedId}
              w={w}
            />
          ))}
        </Box>
      )}

      <DetailDrawer
        open={Boolean(active)}
        onClose={() => setSelectedId(null)}
        title={active?.name || ""}
        subtitle={
          active
            ? [active.type, active.department].filter(Boolean).join(" · ")
            : ""
        }
        width={520}
      >
        {active && (
          <Box sx={{ display: "grid", gap: 2.5 }}>
            {active.membership?.canSpend === false && (
              <Alert severity="warning" sx={{ borderRadius: "12px" }}>
                Your spending access to this wallet has been stopped by your
                manager. You can still view the wallet, but you cannot spend
                from it until it is turned back on.
              </Alert>
            )}
            <Tile paper radius={12} p={2}>
              <Box
                sx={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: 2,
                }}
              >
                <Box>
                  <Caption>Available Balance</Caption>
                  <Typography
                    variant="h4"
                    fontWeight={700}
                    sx={{ fontVariantNumeric: "tabular-nums" }}
                  >
                    {money(active.balance)}
                  </Typography>
                  <Caption block sx={{ mt: 0.5 }}>
                    {active.currency ?? "BDT"}
                  </Caption>
                </Box>
                <StatusChip status={active.status} size="medium" />
              </Box>
            </Tile>

            <Box>
              <Heading>Wallet Details</Heading>
              <Tile paper radius={12} p={2} sx={{ display: "grid", gap: 1.25 }}>
                <KV label="Wallet ID">{active.id}</KV>
                <KV label="Type">{active.type}</KV>
                <KV label="Department">{active.department ?? "Personal"}</KV>
                <KV label="Created">
                  {active.createdAt ? formatDate(active.createdAt) : "—"}
                </KV>
              </Tile>
            </Box>

            {(active.monthlyLimit != null || memberMonthlyLimit != null) && (
              <Box>
                <Heading>Monthly Spending</Heading>
                <Tile paper radius={12} p={2} sx={{ display: "grid", gap: 2 }}>
                  {active.monthlyLimit != null && (
                    <Meter
                      value={walletPct}
                      height={8}
                      color={meterColor(walletPct)}
                      left={<Caption>Wallet spend</Caption>}
                      right={
                        <Caption fontWeight={600} color="text.primary">
                          {money(active.spentThisMonth)} /{" "}
                          {money(active.monthlyLimit)}
                        </Caption>
                      }
                    />
                  )}
                  {active.membership && memberMonthlyLimit != null && (
                    <Meter
                      value={memberPct}
                      height={8}
                      color={meterColor(memberPct)}
                      left={<Caption>Your spend</Caption>}
                      right={
                        <Caption fontWeight={600} color="text.primary">
                          {money(active.memberSpentThisMonth)} /{" "}
                          {money(memberMonthlyLimit)}
                        </Caption>
                      }
                    />
                  )}
                </Tile>
              </Box>
            )}

            <Box>
              <Heading>Limits</Heading>
              {active.canViewWalletLimits && (
                <Tile
                  paper
                  radius={12}
                  p={2}
                  sx={{ display: "grid", gap: 1.25 }}
                >
                  <Caption>
                    As the wallet owner, no spending limits apply to you.
                  </Caption>
                </Tile>
              )}

              {active.membership && (
                <Tile
                  paper
                  radius={12}
                  p={2}
                  sx={{ display: "grid", gap: 1.25, mt: 1.25 }}
                >
                  <Stack
                    direction="row"
                    alignItems="center"
                    justifyContent="space-between"
                    spacing={1}
                  >
                    <Caption>Your membership</Caption>
                    <StatusChip status={active.membership.status} />
                  </Stack>
                  <KV label="Can spend">
                    {active.membership.canSpend ? "Yes" : "No"}
                  </KV>
                  <KV label="Your per-transaction">
                    {limitLabel(active.membership.perTransactionLimit)}
                  </KV>
                  <KV label="Your daily">
                    {limitLabel(active.membership.dailyLimit)}
                  </KV>
                  <KV label="Your monthly">
                    {limitLabel(active.membership.monthlyLimit)}
                  </KV>
                </Tile>
              )}
            </Box>

            <Box>
              <Heading>Recent Activity</Heading>
              <Caption block sx={{ mb: 1 }}>
                Latest 5 transactions
              </Caption>
              {txnsLoading ? (
                <Stack
                  direction="row"
                  alignItems="center"
                  spacing={1}
                  sx={{ py: 2 }}
                >
                  <CircularProgress size={18} />
                  <Caption>Loading activity...</Caption>
                </Stack>
              ) : txnsError ? (
                <Alert severity="error">Could not load wallet activity.</Alert>
              ) : activeTxns.length === 0 ? (
                <EmptyState
                  title="No activity yet"
                  description="Transactions involving this wallet will appear here."
                />
              ) : (
                <Box sx={{ display: "grid", gap: 1 }}>
                  {activeTxns.map((t) => {
                    const outgoing = t.direction === "out";

                    return (
                      <Tile paper row key={t.id} p={1.5}>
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
    </Stagger>
  );
}
