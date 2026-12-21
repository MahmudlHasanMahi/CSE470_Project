import { Panel } from "../pages/Employee/components/SharedUI";
import { Box, Avatar, Chip, Typography } from "@mui/material";
import { alpha } from "@mui/material/styles";
import AccountBalanceWalletRounded from "@mui/icons-material/AccountBalanceWalletRounded";
import TuneRounded from "@mui/icons-material/TuneRounded";
import {
  Caption,
  StatusChip,
  meterColor,
  lineColor,
  Meter,
  percent,
  Tile,
  Btn,
} from "../pages/Employee/components/SharedUI";
import { money } from "../pages/Employee/mockData";
const WalletCard = ({ index = 0, w, setSelectedId }) => {
  // The wallet's direct user (owner) has no spending limits; limits only
  // apply to wallet members, via their membership row.
  const isOwner = w.canViewWalletLimits ?? !w.membership;
  const monthlyLimit = isOwner ? null : (w.membership?.monthlyLimit ?? null);
  const spentThisMonth = Number(
    (isOwner ? 0 : (w.memberSpentThisMonth ?? 0)) ?? 0,
  );
  const perTxnLimit = isOwner
    ? null
    : (w.membership?.perTransactionLimit ?? null);
  const pct = monthlyLimit ? percent(spentThisMonth, monthlyLimit) : 0;
  const meta = [w.department, w.type].filter(Boolean).join(" · ");
  // Membership spending can be stopped by a manager even while the wallet
  // itself is active. Reflect that on the card by greying it out.
  const spendingStopped =
    Boolean(w.membership) && w.membership.canSpend === false;

  return (
    <Panel
      key={w.id}
      sx={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        cursor: "pointer",
        transition:
          "opacity 0.2s ease, filter 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease",
        ...(spendingStopped
          ? {
              opacity: 0.55,
              filter: "grayscale(1)",
            }
          : {
              "&:hover": {
                borderColor: "primary.main",
                boxShadow: (t) =>
                  `0 12px 28px ${alpha(t.palette.primary.main, 0.12)}`,
              },
            }),
      }}
    >
      <Box onClick={() => setSelectedId(w.id)}>
        <Box
          sx={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: 1,
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
            <Avatar
              variant="rounded"
              sx={{
                bgcolor: (t) => alpha(t.palette.primary.main, 0.12),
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
          {spendingStopped ? (
            <Chip
              size="small"
              label="Spending Stopped"
              color="error"
              variant="outlined"
              sx={{ fontWeight: 600, fontSize: 12, borderRadius: "8px" }}
            />
          ) : (
            <StatusChip status={w.status} />
          )}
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
            delay={0.2 + index * 0.08}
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
            {perTxnLimit != null ? money(perTxnLimit) : "No limit"}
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
          onClick={() => setSelectedId(w.id)}
        >
          View Details
        </Btn>
        {/* {canEdit && (
          <Btn
            size="small"
            variant="contained"
            sx={{ flexShrink: 0 }}
            onClick={() => setTopUp({ wallet: w, amount: "50000" })}
          >
            Top Up
          </Btn>
        )} */}
      </Box>
    </Panel>
  );
};

export default WalletCard;
