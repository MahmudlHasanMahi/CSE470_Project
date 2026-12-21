import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Avatar,
  Box,
  Checkbox,
  Chip,
  Collapse,
  Divider,
  Drawer,
  FormControlLabel,
  IconButton,
  InputAdornment,
  Menu,
  MenuItem,
  Slider,
  Switch,
  Tab,
  Tabs,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import AcUnitRounded from "@mui/icons-material/AcUnitRounded";
import AddRounded from "@mui/icons-material/AddRounded";
import BlockRounded from "@mui/icons-material/BlockRounded";
import CheckCircleRounded from "@mui/icons-material/CheckCircleRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import DevicesRounded from "@mui/icons-material/DevicesRounded";
import DownloadRounded from "@mui/icons-material/DownloadRounded";
import FingerprintRounded from "@mui/icons-material/FingerprintRounded";
import GroupsRounded from "@mui/icons-material/GroupsRounded";
import KeyRounded from "@mui/icons-material/KeyRounded";
import LockOpenRounded from "@mui/icons-material/LockOpenRounded";
import RemoveCircleOutlineRounded from "@mui/icons-material/RemoveCircleOutlineRounded";
import SortRounded from "@mui/icons-material/SortRounded";
import TableRowsRounded from "@mui/icons-material/TableRowsRounded";
import TuneRounded from "@mui/icons-material/TuneRounded";
import ViewModuleRounded from "@mui/icons-material/ViewModuleRounded";
import { Stagger } from "../motion.jsx";
import {
  Btn,
  Caption,
  ConfirmDialog,
  DataTable,
  EmptyState,
  FormDialog,
  Heading,
  KV,
  Meter,
  Panel,
  SearchField,
  StatusChip,
  Tile,
  TwoLine,
  lineColor,
  matches,
  meterColor,
  percent,
  softPrimary,
} from "../components/SharedUI.jsx";
import { getScope, makeId } from "../helpers.js";
import { PERMISSION_MATRIX, money } from "../mockData.js";
import {
  useGetDepartmentMembers,
  useGetMyWallets,
  useMe,
} from "../../../api/users.api.js";
import {
  useAddWalletMember,
  useAdjustWalletMemberLimits,
  useBulkFreezeWallets,
  useFreezeWalletMembers,
  useUpdateWalletMember,
  useWalletMembers,
  useWalletTransactions,
} from "../../../api/wallets.api.js";
import { formatDate } from "../../../utils/format.js";

/* ───────── Shared UI Tokens & Helpers ───────── */

/** Overrides theme.js MuiButton root padding (12px 20px) so small buttons stay compact. */
const compactBtnSx = {
  px: 1.5,
  py: 0.55,
  minHeight: 32,
};

const SmallBtn = ({ sx, ...props }) => (
  <Btn size="small" sx={{ ...compactBtnSx, ...sx }} {...props} />
);

const chipSx = {
  borderRadius: "8px",
  fontWeight: 600,
  fontSize: 12,
};

/** Cream surface for TextFields rendered inside sand (#F7EFE5) Panels. */
const panelInputSx = {
  "& .MuiOutlinedInput-root": {
    borderRadius: "10px",
    bgcolor: "background.default",
    "& .MuiOutlinedInput-notchedOutline": { borderColor: lineColor },
    "&:hover .MuiOutlinedInput-notchedOutline": {
      borderColor: "secondary.main",
    },
    "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
      borderColor: "primary.main",
      borderWidth: 2,
    },
  },
};

const tabsSx = {
  minHeight: 38,
  "& .MuiTab-root": {
    minHeight: 38,
    textTransform: "none",
    fontWeight: 600,
    fontSize: 13,
  },
};

const toggleGroupSx = {
  bgcolor: "background.default",
  borderRadius: "10px",
  border: 1,
  borderColor: lineColor,
  height: 40,
  p: 0.35,
  gap: 0.35,
  "& .MuiToggleButtonGroup-grouped": {
    border: 0,
    borderRadius: "8px !important",
    px: 1.25,
    color: "text.secondary",
    textTransform: "none",
    fontWeight: 600,
    "&.Mui-selected": {
      bgcolor: softPrimary,
      color: "primary.main",
      "&:hover": { bgcolor: softPrimary },
    },
  },
};

const initials = (name = "") =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");

const MemberStatus = ({ status }) =>
  status === "Suspended" ? (
    <Chip
      size="small"
      label="Suspended"
      color="error"
      variant="outlined"
      sx={chipSx}
    />
  ) : (
    <StatusChip status={status} />
  );

/** "used / limit" caption row above a progress bar, as used in several tables. */
const UsageMeter = ({
  used,
  limit,
  pct = percent(used, limit),
  color,
  height = 6,
}) => (
  <Meter
    value={pct}
    height={height}
    color={color}
    left={
      <Caption color="text.primary">
        {money(used)} / {money(limit)}
      </Caption>
    }
    right={
      <Caption fontWeight={700} color="text.primary">
        {pct}%
      </Caption>
    }
  />
);

/* ───────── Departments ───────── */
const BLANK_DEPARTMENT = {
  name: "",
  code: "",
  manager: "Nadia Karim",
  monthlyBudget: "350000",
  walletBalance: "200000",
};

export function DepartmentsView({ departments, onCreateDepartment }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(BLANK_DEPARTMENT);

  const create = () => {
    if (!form.name.trim()) return;
    onCreateDepartment({
      id: `DEPT-${form.code || "NEW"}`,
      name: form.name.trim(),
      code: form.code || "NEW",
      manager: form.manager,
      managerId: "USR-02",
      membersCount: 1,
      walletBalance: Number(form.walletBalance) || 0,
      monthlyBudget: Number(form.monthlyBudget) || 0,
      spent: 0,
      status: "Active",
    });
    setForm(BLANK_DEPARTMENT);
    setOpen(false);
  };

  const columns = [
    {
      label: "Department",
      render: (d) => (
        <TwoLine title={d.name} sub={`Code: ${d.code}`} weight={700} />
      ),
    },
    { label: "Department Manager", key: "manager" },
    { label: "Members", render: (d) => `${d.membersCount} members` },
    {
      label: "Wallet Balance",
      sx: { fontWeight: 700, fontVariantNumeric: "tabular-nums" },
      render: (d) => money(d.walletBalance),
    },
    {
      label: "Budget Utilization",
      sx: { minWidth: 200 },
      render: (d) => {
        const pct = percent(d.spent, d.monthlyBudget);
        return (
          <UsageMeter
            used={d.spent}
            limit={d.monthlyBudget}
            pct={pct}
            color={meterColor(pct, 85, 101)}
          />
        );
      },
    },
    { label: "Status", render: (d) => <StatusChip status={d.status} /> },
  ];

  return (
    <Stagger>
      <Panel
        title="Organization Departments & Cost Centers"
        subtitle="Manage departmental managers, treasury wallet liquidity, and monthly budget ceilings"
        action={
          <Btn
            variant="contained"
            startIcon={<AddRounded />}
            onClick={() => setOpen(true)}
          >
            Create Department
          </Btn>
        }
      >
        <DataTable columns={columns} rows={departments} minWidth={760} />
      </Panel>

      <FormDialog
        open={open}
        onClose={() => setOpen(false)}
        title="Create Department"
        submitLabel="Create Department"
        onSubmit={create}
        form={form}
        setForm={setForm}
        fields={[
          {
            key: "name",
            label: "Department Name",
            placeholder: "e.g., Product Design",
          },
          {
            key: "code",
            label: "Cost Center Code",
            placeholder: "e.g., DSN",
            transform: (v) => v.toUpperCase(),
          },
          { key: "manager", label: "Assigned Department Manager" },
          {
            key: "monthlyBudget",
            label: "Monthly Budget Ceiling (BDT)",
            type: "number",
          },
        ]}
      />
    </Stagger>
  );
}

/* ═════════════════════════════════════════════════════════════════════
   Team Control Center (Members)
   For a department manager: one shared wallet, many spenders.
   ═════════════════════════════════════════════════════════════════════ */

const CATEGORIES = [
  "Travel",
  "Meals",
  "Software",
  "Advertising",
  "Office Supplies",
  "Cash Withdrawal",
  "Entertainment",
];
const MERCHANTS = {
  Travel: ["Pathao", "US-Bangla Airlines", "Uber"],
  Meals: ["Foodpanda", "Pizza Hut"],
  Software: ["Figma", "GitHub", "Notion"],
  Advertising: ["Meta Ads", "Google Ads"],
  "Office Supplies": ["Daraz", "Aarong Stationery"],
  "Cash Withdrawal": ["ATM · City Bank"],
  Entertainment: ["Netflix", "Star Cineplex"],
};
const NEAR_LIMIT = 80;

/** One-click policy bundles a manager can apply to a member or a whole selection. */
const POLICY_PRESETS = {
  strict: {
    label: "Strict",
    hint: "Blocks cash, entertainment, ads and travel. No weekends.",
    patch: {
      blockedCategories: [
        "Cash Withdrawal",
        "Entertainment",
        "Advertising",
        "Travel",
      ],
      weekendBlock: true,
    },
  },
  standard: {
    label: "Standard",
    hint: "Blocks cash and entertainment.",
    patch: {
      blockedCategories: ["Cash Withdrawal", "Entertainment"],
      weekendBlock: false,
    },
  },
  open: {
    label: "Open",
    hint: "No category blocks.",
    patch: {
      blockedCategories: [],
      weekendBlock: false,
      hours: [0, 24],
    },
  },
};

/** Fields the UI adds on top of your existing member shape. Safe to leave undefined in your data. */
const MEMBER_DEFAULTS = {
  blockedCategories: [],
  hours: [0, 24],
  weekendBlock: false,
  suspendReason: "",
};

const BLANK_ADD_MEMBER = {
  walletId: "",
  employeeId: "",
  monthlyLimit: "80000",
  perTxnLimit: "25000",
};

const SELECTED_WALLET_STORAGE_KEY = "manager.members.selectedWalletId";

const BLANK_NEW_EMPLOYEE = {
  name: "",
  email: "",
  role: "employee",
};

const effectiveLimit = (m) => m.monthlyLimit;
const usagePct = (m) => percent(m.monthlyUsed, effectiveLimit(m));
const isFrozen = (m) =>
  m.canSpend === false ||
  m.status === "Frozen" ||
  m.status === "Suspended" ||
  m.status === "Inactive";
const hasTimeWindow = (m) => m.hours[0] !== 0 || m.hours[1] !== 24;
const isRestricted = (m) =>
  m.blockedCategories.length > 0 || m.weekendBlock || hasTimeWindow(m);
const fmtHour = (h) => `${String(h).padStart(2, "0")}:00`;

const FILTERS = [
  { key: "all", label: "All", test: () => true },
  {
    key: "near",
    label: "Near limit",
    test: (m) => !isFrozen(m) && usagePct(m) >= NEAR_LIMIT,
  },
  { key: "frozen", label: "Frozen", test: isFrozen },
  { key: "restricted", label: "Restricted", test: isRestricted },
];

const SORTS = [
  {
    key: "usage",
    label: "Highest usage",
    cmp: (a, b) => usagePct(b) - usagePct(a),
  },
  {
    key: "spent",
    label: "Most spent",
    cmp: (a, b) => b.monthlyUsed - a.monthlyUsed,
  },
  {
    key: "remaining",
    label: "Least remaining",
    cmp: (a, b) =>
      effectiveLimit(a) - a.monthlyUsed - (effectiveLimit(b) - b.monthlyUsed),
  },
  {
    key: "name",
    label: "Name (A–Z)",
    cmp: (a, b) => a.name.localeCompare(b.name),
  },
];

const hash = (s) =>
  [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/**
 * Spending breakdown for one member.
 * Pass a `transactions` prop ({ id, memberId, merchant, category, amount, time, status }) to use real data.
 * Without it, a stable placeholder breakdown is derived from the member's monthlyUsed so the UI is demo-able.
 */
function deriveSpend(member, transactions) {
  const real = transactions?.filter(
    (t) => t.memberId === member.id || t.memberId === member.userId,
  );
  if (real?.length) {
    const totals = {};
    real.forEach((t) => {
      totals[t.category] = (totals[t.category] || 0) + t.amount;
    });
    return {
      byCategory: Object.entries(totals)
        .map(([category, amount]) => ({ category, amount }))
        .sort((a, b) => b.amount - a.amount),
      recent: real.slice(0, 6),
    };
  }
  const h = hash(member.id);
  const weights = CATEGORIES.map((_, i) => ((h >>> (i * 3)) % 9) + 1);
  const sum = weights.reduce((a, b) => a + b, 0);
  const byCategory = CATEGORIES.map((category, i) => ({
    category,
    amount: Math.round((member.monthlyUsed * weights[i]) / sum),
  })).sort((a, b) => b.amount - a.amount);
  const when = [
    "Today, 10:42",
    "Today, 08:15",
    "Yesterday",
    "2 days ago",
    "3 days ago",
    "5 days ago",
  ];
  const recent = when.map((time, i) => {
    const category = CATEGORIES[(h + i * 3) % CATEGORIES.length];
    const options = MERCHANTS[category];
    return {
      id: `${member.id}-T${i}`,
      merchant: options[(h + i) % options.length],
      category,
      amount:
        Math.round(
          (member.perTxnLimit * (0.15 + ((h >>> i) % 5) * 0.15)) / 50,
        ) * 50,
      time,
      status: member.blockedCategories.includes(category)
        ? "Declined"
        : "Approved",
    };
  });
  return { byCategory, recent };
}

const editable = (m) => ({
  monthlyLimit: m.monthlyLimit,
  perTxnLimit: m.perTxnLimit,
  dailyLimit: m.dailyLimit,
  blockedCategories: m.blockedCategories,
  hours: m.hours,
  weekendBlock: m.weekendBlock,
});

/* ── Small building blocks ── */

function LimitSlider({ label, value, max, step, onChange, hint }) {
  return (
    <Box>
      <Box
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "baseline",
        }}
      >
        <Typography variant="body2" fontWeight={600}>
          {label}
        </Typography>
        <Typography
          variant="body2"
          fontWeight={700}
          color="primary"
          sx={{ fontVariantNumeric: "tabular-nums" }}
        >
          {money(value)}
        </Typography>
      </Box>
      <Slider
        size="small"
        value={Math.min(value, max)}
        min={0}
        max={max}
        step={step}
        onChange={(_, v) => onChange(v)}
      />
      {hint && <Caption block>{hint}</Caption>}
    </Box>
  );
}

function RestrictionChips({ m, max = 3 }) {
  const chips = [];
  if (m.blockedCategories.length) {
    chips.push({
      key: "cat",
      label: `${m.blockedCategories.length} blocked`,
      tip: m.blockedCategories.join(", "),
      icon: <BlockRounded />,
    });
  }
  if (hasTimeWindow(m)) {
    chips.push({
      key: "hours",
      label: `${fmtHour(m.hours[0])}–${fmtHour(m.hours[1])}`,
    });
  }
  if (m.weekendBlock) chips.push({ key: "wknd", label: "No weekends" });
  if (!chips.length) {
    return (
      <Box sx={{ minHeight: 28, display: "flex", alignItems: "center" }}>
        <Caption>No active restrictions</Caption>
      </Box>
    );
  }
  return (
    <Box
      sx={{
        minHeight: 28,
        display: "flex",
        gap: 1,
        flexWrap: "wrap",
        alignItems: "center",
      }}
    >
      {chips.slice(0, max).map(({ key, label, tip, icon, color }) => (
        <Tooltip key={key} title={tip || ""} disableHoverListener={!tip}>
          <Chip
            size="small"
            variant="outlined"
            icon={icon}
            label={label}
            color={color || "default"}
            sx={chipSx}
          />
        </Tooltip>
      ))}
    </Box>
  );
}

/* ── Member card ── */

function MemberCard({
  m,
  selected,
  onSelect,
  onManage,
  onToggleSpend,
}) {
  const pct = usagePct(m);
  const isOwner = m.role === "Owner";
  const spendingEnabled = isOwner || !isFrozen(m);
  const remaining = Math.max(effectiveLimit(m) - m.monthlyUsed, 0);

  return (
    <Tile
      radius={12}
      p={{ xs: 2.25, md: 3 }}
      sx={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        opacity: spendingEnabled ? 1 : 0.55,
        filter: spendingEnabled ? "none" : "grayscale(1)",
        borderColor: selected
          ? "primary.main"
          : pct >= 100 && spendingEnabled
            ? "error.main"
            : lineColor,
        ...(selected && {
          boxShadow: (t) => `0 0 0 1px ${t.palette.primary.main}`,
        }),
        transition:
          "border-color .2s, opacity .2s, filter .2s, box-shadow .2s",
        "&:hover": {
          borderColor: "primary.main",
          boxShadow: (t) =>
            `0 12px 28px ${alpha(t.palette.primary.main, 0.12)}`,
        },
      }}
    >
      <Box>
        {/* Header */}
        <Box
          sx={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: 1.5,
          }}
        >
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 1.25,
              minWidth: 0,
              flex: 1,
            }}
          >
            <Checkbox
              size="small"
              checked={selected}
              onChange={() => onSelect(m.id)}
              sx={{ p: 0.5, ml: -0.75 }}
            />
            <Avatar
              sx={{
                width: 40,
                height: 40,
                bgcolor: softPrimary,
                color: "primary.main",
                fontWeight: 700,
                flexShrink: 0,
              }}
            >
              {initials(m.name)}
            </Avatar>
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Typography
                variant="subtitle1"
                fontWeight={700}
                sx={{ lineHeight: 1.25 }}
                noWrap
              >
                {m.name}
              </Typography>
              <Caption block noWrap>
                {m.roleLabel} · {m.department}
              </Caption>
            </Box>
          </Box>
          <Box sx={{ flexShrink: 0 }}>
            <MemberStatus status={m.status} />
          </Box>
        </Box>

        {/* Hero metric — mirrors WalletCard spacing & typography */}
        <Box sx={{ my: 2.5 }}>
          <Caption block>Remaining This Month</Caption>
          <Typography
            variant="h4"
            fontWeight={700}
            sx={{ fontVariantNumeric: "tabular-nums", mt: 0.25 }}
          >
            {money(remaining)}
          </Typography>
        </Box>

        {/* Monthly meter */}
        <UsageMeter
          used={m.monthlyUsed}
          limit={effectiveLimit(m)}
          pct={pct}
          color={meterColor(pct, NEAR_LIMIT, 100)}
          height={7}
        />

        {/* Limits summary row (clean inline row, no nested box) */}
        <Box
          sx={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            mt: 1.5,
          }}
        >
          <Caption>Per-Transaction Limit</Caption>
          <Caption
            fontWeight={700}
            color="text.primary"
            sx={{ fontVariantNumeric: "tabular-nums" }}
          >
            {money(m.perTxnLimit)}
          </Caption>
        </Box>

        {/* Policy chips */}
        <Box sx={{ mt: 2 }}>
          <RestrictionChips m={m} />
        </Box>
      </Box>

      {/* Footer */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 1.5,
          mt: 2.5,
          pt: 1.75,
          borderTop: 1,
          borderColor: lineColor,
        }}
      >
        <FormControlLabel
          sx={{ m: 0 }}
          control={
            <Switch
              size="small"
              checked={spendingEnabled}
              disabled={isOwner}
              onChange={() => onToggleSpend(m)}
            />
          }
          label={
            <Typography
              variant="body2"
              fontWeight={600}
              color={spendingEnabled ? "text.primary" : "error.main"}
            >
              {isOwner
                ? "Owner"
                : spendingEnabled
                  ? "Can spend"
                  : "Cannot spend"}
            </Typography>
          }
        />
        <SmallBtn
          variant="outlined"
          startIcon={<TuneRounded fontSize="small" />}
          onClick={() => onManage(m.id)}
        >
          Manage
        </SmallBtn>
      </Box>
    </Tile>
  );
}

/* ── Member drawer (spending, limits, restrictions, access) ── */

function DrawerBody({
  member: m,
  spend,
  onClose,
  onSave,
  onFreeze,
  onUnfreeze,
}) {
  const [tab, setTab] = useState(0);
  const [draft, setDraft] = useState(() => editable(m));
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const dirty = JSON.stringify(draft) !== JSON.stringify(editable(m));
  const pct = usagePct(m);
  const frozen = isFrozen(m);

  const activePreset =
    Object.entries(POLICY_PRESETS).find(([, p]) =>
      Object.entries(p.patch).every(
        ([k, v]) => JSON.stringify(draft[k]) === JSON.stringify(v),
      ),
    )?.[0] ?? null;

  const toggleCategory = (c) =>
    set({
      blockedCategories: draft.blockedCategories.includes(c)
        ? draft.blockedCategories.filter((x) => x !== c)
        : [...draft.blockedCategories, c],
    });

  return (
    <Box
      sx={{
        width: "100%",
        height: "100%",
        minHeight: 0,
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      <Box
        sx={{
          p: 2.5,
          display: "flex",
          alignItems: "center",
          gap: 1.5,
          bgcolor: "background.paper",
          borderBottom: 1,
          borderColor: lineColor,
        }}
      >
        <Avatar
          sx={{
            width: 44,
            height: 44,
            bgcolor: "primary.main",
            fontWeight: 700,
          }}
        >
          {initials(m.name)}
        </Avatar>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="h6" fontWeight={700} fontSize={17} noWrap>
            {m.name}
          </Typography>
          <Caption block noWrap>
            {m.email} · {m.roleLabel}
          </Caption>
        </Box>
        <MemberStatus status={m.status} />
        <IconButton onClick={onClose} size="small" aria-label="Close">
          <CloseRounded />
        </IconButton>
      </Box>

      <Tabs
        value={tab}
        onChange={(_, v) => setTab(v)}
        variant="fullWidth"
        sx={{
          borderBottom: 1,
          borderColor: lineColor,
          bgcolor: "background.paper",
          ...tabsSx,
        }}
      >
        <Tab label="Spending" />
        <Tab label="Limits" />
        <Tab label="Restrictions" />
        <Tab label="Access" />
      </Tabs>

      <Box
        sx={{
          flex: 1,
          minHeight: 0,
          overflowY: "auto",
          overflowX: "hidden",
          scrollbarGutter: "stable",
          p: { xs: 2.5, sm: 3 },
        }}
      >
        {tab === 0 && (
          <Box sx={{ display: "grid", gap: 3 }}>
            <Tile paper radius={12} p={2}>
              <UsageMeter
                used={m.monthlyUsed}
                limit={effectiveLimit(m)}
                pct={pct}
                color={meterColor(pct, NEAR_LIMIT, 100)}
                height={8}
              />
              <Caption block sx={{ mt: 1 }}>
                {money(Math.max(effectiveLimit(m) - m.monthlyUsed, 0))}{" "}
                remaining this month
              </Caption>
            </Tile>

            <Box>
              <Heading>Spending by Category</Heading>
              <Tile paper radius={12} p={2} sx={{ display: "grid", gap: 1.25 }}>
                {spend.byCategory
                  .filter((c) => c.amount > 0)
                  .map(({ category, amount }) => (
                    <Meter
                      key={category}
                      value={percent(amount, m.monthlyUsed)}
                      height={6}
                      left={
                        <Caption color="text.primary">
                          {category}
                          {draft.blockedCategories.includes(category) && (
                            <Chip
                              size="small"
                              color="error"
                              label="blocked"
                              sx={{ ml: 1, height: 18, borderRadius: "6px" }}
                            />
                          )}
                        </Caption>
                      }
                      right={
                        <Caption fontWeight={700} color="text.primary">
                          {money(amount)}
                        </Caption>
                      }
                    />
                  ))}
              </Tile>
            </Box>

            <Box>
              <Heading>Recent Transactions</Heading>
              <Box sx={{ display: "grid", gap: 1 }}>
                {spend.recent.map((t) => (
                  <Tile paper row key={t.id} radius={10} p={1.5}>
                    <TwoLine
                      title={t.merchant}
                      sub={`${t.category} · ${t.time}`}
                    />
                    <Box sx={{ textAlign: "right" }}>
                      <Typography
                        variant="body2"
                        fontWeight={700}
                        sx={{ fontVariantNumeric: "tabular-nums" }}
                      >
                        {money(t.amount)}
                      </Typography>
                      <Chip
                        size="small"
                        variant="outlined"
                        color={t.status === "Declined" ? "error" : "success"}
                        label={t.status}
                        sx={{ ...chipSx, height: 22 }}
                      />
                    </Box>
                  </Tile>
                ))}
              </Box>
            </Box>
          </Box>
        )}

        {tab === 1 && (
          <Box sx={{ display: "grid", gap: 2.5 }}>
            <Tile paper radius={12} p={2} sx={{ display: "grid", gap: 2.25 }}>
              <LimitSlider
                label="Monthly limit"
                value={draft.monthlyLimit}
                max={500000}
                step={5000}
                onChange={(v) => set({ monthlyLimit: v })}
                hint="Total this member can spend from the department wallet each month."
              />
              <LimitSlider
                label="Daily limit"
                value={draft.dailyLimit}
                max={Math.max(draft.monthlyLimit, 1000)}
                step={1000}
                onChange={(v) => set({ dailyLimit: v })}
              />
              <LimitSlider
                label="Per-transaction cap"
                value={draft.perTxnLimit}
                max={200000}
                step={1000}
                onChange={(v) => set({ perTxnLimit: v })}
              />
            </Tile>

            {draft.monthlyLimit < m.monthlyUsed && (
              <Alert severity="warning" sx={{ borderRadius: "10px" }}>
                This is below what {m.name.split(" ")[0]} has already spent (
                {money(m.monthlyUsed)}). Spending will stop immediately.
              </Alert>
            )}
            {draft.perTxnLimit > draft.dailyLimit && (
              <Alert severity="info" sx={{ borderRadius: "10px" }}>
                The per-transaction cap is higher than the daily limit, so the
                daily limit will apply first.
              </Alert>
            )}
          </Box>
        )}

        {tab === 2 && (
          <Box sx={{ display: "grid", gap: 2.5 }}>
            <Tile paper radius={12} p={2}>
              <Heading>Policy Presets</Heading>
              <ToggleButtonGroup
                size="small"
                exclusive
                fullWidth
                value={activePreset}
                onChange={(_, v) => v && set(POLICY_PRESETS[v].patch)}
                sx={{ ...toggleGroupSx, height: 38 }}
              >
                {Object.entries(POLICY_PRESETS).map(([key, p]) => (
                  <Tooltip key={key} title={p.hint}>
                    <ToggleButton value={key}>{p.label}</ToggleButton>
                  </Tooltip>
                ))}
              </ToggleButtonGroup>
              {activePreset && (
                <Caption block sx={{ mt: 1 }}>
                  {POLICY_PRESETS[activePreset].hint}
                </Caption>
              )}
            </Tile>

            <Tile paper radius={12} p={2}>
              <Heading>Blocked Categories</Heading>
              <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
                {CATEGORIES.map((c) => {
                  const on = draft.blockedCategories.includes(c);
                  return (
                    <Chip
                      key={c}
                      clickable
                      label={c}
                      icon={on ? <BlockRounded /> : undefined}
                      color={on ? "error" : "default"}
                      variant={on ? "filled" : "outlined"}
                      onClick={() => toggleCategory(c)}
                      sx={chipSx}
                    />
                  );
                })}
              </Box>
              <Caption block sx={{ mt: 1.25 }}>
                Payments to blocked categories are declined at checkout.
              </Caption>
            </Tile>

            <Tile paper radius={12} p={2}>
              <Box sx={{ display: "flex", justifyContent: "space-between" }}>
                <Typography variant="body2" fontWeight={600}>
                  Allowed Hours
                </Typography>
                <Typography variant="body2" fontWeight={700} color="primary">
                  {draft.hours[0] === 0 && draft.hours[1] === 24
                    ? "Anytime"
                    : `${fmtHour(draft.hours[0])} – ${fmtHour(draft.hours[1])}`}
                </Typography>
              </Box>
              <Slider
                size="small"
                value={draft.hours}
                min={0}
                max={24}
                step={1}
                marks={[
                  { value: 0 },
                  { value: 6 },
                  { value: 12 },
                  { value: 18 },
                  { value: 24 },
                ]}
                onChange={(_, v) => set({ hours: v })}
              />
              <FormControlLabel
                sx={{ mt: 0.5 }}
                control={
                  <Switch
                    size="small"
                    checked={draft.weekendBlock}
                    onChange={(e) => set({ weekendBlock: e.target.checked })}
                  />
                }
                label={
                  <Typography variant="body2">
                    Block spending on weekends
                  </Typography>
                }
              />
            </Tile>
          </Box>
        )}

        {tab === 3 && (
          <Box sx={{ display: "grid", gap: 2 }}>
            <Tile paper row radius={12} p={2}>
              <TwoLine
                title={frozen ? "Spending is frozen" : "Spending is enabled"}
                sub={
                  frozen
                    ? "This member cannot spend from the wallet until unfrozen"
                    : "Within the limits and restrictions you set"
                }
                weight={700}
              />
              {frozen ? (
                <SmallBtn
                  variant="contained"
                  startIcon={<LockOpenRounded fontSize="small" />}
                  onClick={() => onUnfreeze(m)}
                >
                  Unfreeze
                </SmallBtn>
              ) : (
                <SmallBtn
                  variant="outlined"
                  color="error"
                  startIcon={<BlockRounded fontSize="small" />}
                  onClick={() => onFreeze(m)}
                >
                  Freeze
                </SmallBtn>
              )}
            </Tile>

            <Tile paper row radius={12} p={2}>
              <TwoLine
                title="Passkey"
                sub={
                  m.webAuthnEnabled
                    ? "Can sign off high-value payments"
                    : "Not enrolled yet. High-value payments require a passkey."
                }
                weight={700}
              />
              <Chip
                size="small"
                icon={<FingerprintRounded />}
                variant="outlined"
                color={m.webAuthnEnabled ? "success" : "default"}
                label={m.webAuthnEnabled ? "Enrolled" : "Pending"}
                sx={chipSx}
              />
            </Tile>

            <Tile paper radius={12} p={2} sx={{ display: "grid", gap: 1.25 }}>
              <Heading sx={{ mb: 0 }}>Account Metadata</Heading>
              <KV label="Member ID">{m.id}</KV>
              <KV label="Department">{m.department}</KV>
              <KV label="Accessible Wallets">
                {`${m.walletsCount} wallet${m.walletsCount === 1 ? "" : "s"}`}
              </KV>
            </Tile>
          </Box>
        )}
      </Box>

      <Collapse in={dirty}>
        <Box
          sx={{
            p: 2,
            display: "flex",
            gap: 1.5,
            justifyContent: "flex-end",
            bgcolor: "background.paper",
            borderTop: 1,
            borderColor: lineColor,
          }}
        >
          <SmallBtn variant="outlined" onClick={() => setDraft(editable(m))}>
            Discard
          </SmallBtn>
          <SmallBtn variant="contained" onClick={() => onSave(draft)}>
            Save Changes
          </SmallBtn>
        </Box>
      </Collapse>
    </Box>
  );
}

/* ───────── Members ───────── */
export function MembersView({ onNotifyToast }) {
  const notify = onNotifyToast || (() => {});
  const queryClient = useQueryClient();

  const { data: me } = useMe();
  const {
    data: wallets = [],
    isLoading: walletsLoading,
    error: walletsError,
  } = useGetMyWallets();
  const { data: departmentEmployees = [] } = useGetDepartmentMembers();

  const departmentName = me?.department ?? "";
  const isOrgAdmin = me?.role === "org_admin";
  const manageableDepartmentWallets = wallets
    .filter(
      (w) =>
        w.type === "Department" &&
        (isOrgAdmin ||
          w.userId === me?.id ||
          (departmentName && w.department === departmentName)),
    )
    .sort(
      (a, b) =>
        Number(b.userId === me?.id) - Number(a.userId === me?.id),
    );

  const [selectedWalletId, setSelectedWalletId] = useState(() => {
    try {
      return window.localStorage.getItem(SELECTED_WALLET_STORAGE_KEY) || null;
    } catch {
      return null;
    }
  });
  const selectWallet = (id) => {
    setSelectedWalletId(id || null);
    try {
      if (id) window.localStorage.setItem(SELECTED_WALLET_STORAGE_KEY, id);
      else window.localStorage.removeItem(SELECTED_WALLET_STORAGE_KEY);
    } catch {
      // localStorage may be unavailable in some browser modes.
    }
  };
  const managedWallet =
    manageableDepartmentWallets.find((w) => w.id === selectedWalletId) ??
    manageableDepartmentWallets[0] ??
    null;
  const walletId = managedWallet?.id;

  const {
    data: walletMembers = [],
    isLoading: membersLoading,
    error: membersError,
  } = useWalletMembers(walletId);
  const { data: walletTxns = [] } = useWalletTransactions(walletId);
  const addMemberMutation = useAddWalletMember();
  const updateMemberMutation = useUpdateWalletMember();
  const freezeMembersMutation = useFreezeWalletMembers();
  const adjustLimitsMutation = useAdjustWalletMemberLimits();
  const freezeWalletsMutation = useBulkFreezeWallets();

  const [overrides, setOverrides] = useState({});
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState("usage");
  const [layout, setLayout] = useState("cards");
  const [selected, setSelected] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [freezeConfirm, setFreezeConfirm] = useState(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [addForm, setAddForm] = useState(BLANK_ADD_MEMBER);
  const addMemberWallet =
    manageableDepartmentWallets.find((w) => w.id === addForm.walletId) ??
    managedWallet;
  const [newEmployeeOpen, setNewEmployeeOpen] = useState(false);
  const [newEmployee, setNewEmployee] = useState(BLANK_NEW_EMPLOYEE);
  const [freezeOpen, setFreezeOpen] = useState(false);
  const [policyAnchor, setPolicyAnchor] = useState(null);

  // Only wallet members belong here — the owner/manager is not listed.
  const membersSource = (walletMembers ?? []).filter(
    (m) => m.role !== "Owner",
  );
  const deptFrozen =
    membersSource.length > 0 &&
    membersSource.every((m) => m.status === "active" && m.canSpend === false);
  const all = membersSource.map((m) => {
    const isOwner = m.role === "Owner";
    const canSpend = isOwner ? true : m.canSpend !== false;
    const active = m.status === "active" || m.status === "Active";
    const status = !active ? "Suspended" : canSpend ? "Active" : "Frozen";
    return {
      ...MEMBER_DEFAULTS,
      id: m.id,
      userId: m.userId,
      name: m.name,
      email: m.email,
      role: m.role,
      roleLabel: isOwner ? "Wallet Owner" : "Wallet Member",
      department: m.department ?? departmentName,
      walletsCount: 1,
      monthlyUsed: Number(m.monthlyUsed ?? 0),
      monthlyLimit: Number(m.monthlyLimit ?? 0),
      dailyLimit: Number(m.dailyLimit ?? 0),
      perTxnLimit: Number(m.perTransactionLimit ?? 0),
      status,
      canSpend,
      webAuthnEnabled: true,
      ...overrides[m.id],
    };
  });
  const byId = Object.fromEntries(all.map((m) => [m.id, m]));

  // Every active employee in the manager's department is selectable.
  const availableEmployees = (departmentEmployees ?? []).filter(
    (u) => u.id !== me?.id,
  );

  const spendTransactions = (walletTxns ?? []).map((t) => ({
    id: t.id,
    memberId: t.createdBy?.id,
    merchant: t.description || t.counterparty?.name || "Transaction",
    category: t.categoryId || "General",
    amount: Number(t.amount),
    time: formatDate(t.occurredAt),
    status: t.status === "posted" ? "Approved" : t.status,
  }));

  const filterDef = FILTERS.find((f) => f.key === filter);
  const rows = all
    .filter(
      (m) =>
        filterDef.test(m) && matches(search, m.name, m.email, m.department),
    )
    .sort(SORTS.find((s) => s.key === sort).cmp);
  const picked = selected.filter((id) => byId[id]);
  const allVisibleSelected =
    rows.length > 0 && rows.every((m) => picked.includes(m.id));
  const activeMember = activeId ? byId[activeId] : null;

  /* actions */
  const LIMIT_KEYS = [
    "monthlyLimit",
    "dailyLimit",
    "perTxnLimit",
    "canSpend",
    "status",
    "suspendReason",
  ];

  const clearOverrides = (ids, keys) =>
    setOverrides((o) => {
      let changed = false;
      const next = { ...o };
      ids.forEach((id) => {
        if (!(id in next)) return;
        changed = true;
        if (!keys) {
          delete next[id];
          return;
        }
        const entry = { ...next[id] };
        keys.forEach((k) => delete entry[k]);
        if (Object.keys(entry).length === 0) delete next[id];
        else next[id] = entry;
      });
      return changed ? next : o;
    });

  const mergeOverrides = (entries) =>
    setOverrides((o) => {
      const next = { ...o };
      entries.forEach(([id, patch]) => {
        next[id] = { ...next[id], ...patch };
      });
      return next;
    });

  const applyLocal = (ids, patch, toast) => {
    const patches = ids.map((id) => [
      id,
      typeof patch === "function" ? patch(byId[id]) : patch,
    ]);
    mergeOverrides(patches);
    if (toast) notify(toast);
    return patches;
  };

  const reportError = (err, fallback) => {
    const raw = err?.response?.data?.message;
    notify(
      Array.isArray(raw) ? raw.join(", ") : raw || fallback,
      "error",
    );
  };

  const updateLimits = (ids, patch, toast) => {
    const patches = applyLocal(ids, patch, toast);
    patches.forEach(([id, p]) => {
      const member = byId[id];
      if (!member || member.role === "Owner") return;
      const data = {};
      if (p.monthlyLimit != null) data.monthlyLimit = Number(p.monthlyLimit);
      if (p.dailyLimit != null) data.dailyLimit = Number(p.dailyLimit);
      if (p.perTxnLimit != null) data.perTxnLimit = Number(p.perTxnLimit);
      if (Object.keys(data).length === 0) return;
      updateMemberMutation.mutate(
        { walletId, memberId: id, ...data },
        {
          onError: (err) => {
            clearOverrides([id], LIMIT_KEYS);
            reportError(err, "Could not update limits.");
          },
        },
      );
    });
  };

  const adjustLimits = (ids, percent) => {
    const updates = ids.filter((id) => byId[id]?.role !== "Owner");
    if (!walletId || updates.length === 0) {
      notify("No wallet members selected.", "error");
      return;
    }
    adjustLimitsMutation.mutate(
      { walletId, memberIds: updates, percent },
      {
        onSuccess: (result) => {
          const changed = result?.updates ?? [];
          const skipped = result?.skipped ?? [];
          if (changed.length > 0) {
            mergeOverrides(
              changed.map((u) => [u.id, { monthlyLimit: u.monthlyLimit }]),
            );
          }
          const verb = percent < 0 ? "Lowered" : "Raised";
          const pct = Math.abs(percent);
          let message =
            changed.length > 0
              ? `${verb} monthly limits by ${pct}% for ${changed.length} member${changed.length === 1 ? "" : "s"}.`
              : "No monthly limits were changed.";
          if (skipped.length > 0) {
            message += ` Skipped ${skipped.map((s) => s.name).join(", ")} (no monthly limit set).`;
          }
          notify(message, changed.length > 0 ? "success" : "info");
        },
        onError: (err) =>
          reportError(err, "Could not adjust member limits."),
      },
    );
  };

  const applyPolicy = (ids, patch, toast) => {
    applyLocal(ids, patch, toast);
  };

  const label = (ids) =>
    ids.length === 1 ? byId[ids[0]].name : `${ids.length} members`;

  const setSpending = (ids, enabled, toast) => {
    const updates = ids.filter((id) => byId[id]?.role !== "Owner");
    if (!walletId || updates.length === 0) return;
    applyLocal(updates, {
      canSpend: enabled,
      status: enabled ? "Active" : "Frozen",
      suspendReason: "",
    });
    freezeMembersMutation.mutate(
      { walletId, memberIds: updates, frozen: !enabled },
      {
        onSuccess: () => {
          if (toast) notify(toast);
        },
        onError: (err) => {
          clearOverrides(updates, LIMIT_KEYS);
          reportError(
            err,
            enabled
              ? "Could not unfreeze member spending."
              : "Could not freeze member spending.",
          );
        },
      },
    );
  };

  const requestFreeze = (ids, freeze) => {
    const updates = ids.filter((id) => byId[id]?.role !== "Owner");
    if (updates.length === 0) {
      notify("No wallet members selected.", "error");
      return;
    }
    setFreezeConfirm({
      ids: updates,
      names: updates.map((id) => byId[id].name),
      freeze,
    });
  };

  const toggleCanSpend = (m) => {
    if (m.role === "Owner") return;
    requestFreeze([m.id], !isFrozen(m));
  };

  const toggleSelect = (id) =>
    setSelected((s) =>
      s.includes(id) ? s.filter((x) => x !== id) : [...s, id],
    );
  const toggleAll = () =>
    setSelected(allVisibleSelected ? [] : rows.map((m) => m.id));

  const freezeAll = (on) => {
    if (!walletId) {
      setFreezeOpen(false);
      notify("No managed wallet found.", "error");
      return;
    }
    freezeWalletsMutation.mutate(
      { walletIds: [walletId], frozen: on },
      {
        onSuccess: () => {
          setFreezeOpen(false);
          notify(
            on
              ? "All member spending for this wallet is frozen."
              : "Member spending resumed.",
          );
        },
        onError: (err) => {
          setFreezeOpen(false);
          reportError(err, "Could not update wallet status.");
        },
      },
    );
  };

  const submitAddMember = () => {
    const targetWallet = manageableDepartmentWallets.find(
      (w) => w.id === addForm.walletId,
    );
    if (!targetWallet) {
      notify("Select a departmental wallet.", "error");
      return;
    }
    if (addForm.employeeId === "__new__") {
      setInviteOpen(false);
      setNewEmployeeOpen(true);
      return;
    }
    if (!addForm.employeeId) {
      notify("Select an employee.", "error");
      return;
    }
    const monthlyLimit = Number(addForm.monthlyLimit);
    const perTxnLimit = Number(addForm.perTxnLimit);
    if (
      !Number.isFinite(monthlyLimit) ||
      monthlyLimit < 0 ||
      !Number.isFinite(perTxnLimit) ||
      perTxnLimit < 0
    ) {
      notify("Enter valid limits.", "error");
      return;
    }
    addMemberMutation.mutate(
      {
        walletId: targetWallet.id,
        userId: addForm.employeeId,
        monthlyLimit,
        perTxnLimit,
      },
      {
        onSuccess: (created) => {
          notify(`Added ${created.name} to ${targetWallet.name}.`);
          queryClient.setQueryData(
            ["wallet", targetWallet.id, "members"],
            (old) => {
              if (!Array.isArray(old)) return [created];
              const existing = old.find(
                (m) => m.userId === created.userId || m.id === created.id,
              );
              if (existing) {
                return old.map((m) =>
                  m.userId === created.userId || m.id === created.id
                    ? { ...m, ...created }
                    : m,
                );
              }
              return [...old, created];
            },
          );
          selectWallet(targetWallet.id);
          setFilter("all");
          setSearch("");
          setAddForm(BLANK_ADD_MEMBER);
          setInviteOpen(false);
        },
        onError: (err) => reportError(err, "Could not add member."),
      },
    );
  };

  const submitNewEmployee = () => {
    if (!newEmployee.name.trim() || !newEmployee.email.trim()) {
      notify("Enter the employee's name and work email.", "error");
      return;
    }
    notify("Creating new employees is not available yet.", "info");
    setNewEmployee(BLANK_NEW_EMPLOYEE);
    setNewEmployeeOpen(false);
  };

  const columns = [
    {
      label: (
        <Checkbox
          size="small"
          checked={allVisibleSelected}
          indeterminate={picked.length > 0 && !allVisibleSelected}
          onChange={toggleAll}
        />
      ),
      render: (m) => (
        <Checkbox
          size="small"
          checked={picked.includes(m.id)}
          onChange={() => toggleSelect(m.id)}
        />
      ),
    },
    {
      label: "Member",
      render: (m) => (
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
          <Avatar
            sx={{
              width: 32,
              height: 32,
              bgcolor: softPrimary,
              color: "primary.main",
              fontSize: 12.5,
              fontWeight: 700,
            }}
          >
            {initials(m.name)}
          </Avatar>
          <TwoLine title={m.name} sub={m.email} />
        </Box>
      ),
    },
    {
      label: "Monthly usage",
      sx: { minWidth: 200 },
      render: (m) => (
        <UsageMeter
          used={m.monthlyUsed}
          limit={effectiveLimit(m)}
          pct={usagePct(m)}
          color={meterColor(usagePct(m), NEAR_LIMIT, 100)}
        />
      ),
    },
    {
      label: "Per-txn cap",
      sx: { fontWeight: 600, fontVariantNumeric: "tabular-nums" },
      render: (m) => money(m.perTxnLimit),
    },
    {
      label: "Restrictions",
      render: (m) => <RestrictionChips m={m} max={2} />,
    },
    { label: "Status", render: (m) => <MemberStatus status={m.status} /> },
    {
      label: "Control",
      align: "right",
      render: (m) => (
        <Box sx={{ display: "flex", gap: 0.75, justifyContent: "flex-end" }}>
          <SmallBtn variant="outlined" onClick={() => setActiveId(m.id)}>
            Manage
          </SmallBtn>
          <SmallBtn
            color={isFrozen(m) ? "primary" : "error"}
            disabled={freezeMembersMutation.isPending}
            onClick={() => toggleCanSpend(m)}
          >
            {isFrozen(m) ? "Unfreeze" : "Freeze"}
          </SmallBtn>
        </Box>
      ),
    },
  ];

  return (
    <Stagger>
      {(walletsError || membersError) && (
        <Alert severity="error" sx={{ mb: 2.5, borderRadius: "12px" }}>
          Could not load wallet members. Please refresh and try again.
        </Alert>
      )}
      {(walletsLoading || membersLoading) && (
        <Caption block sx={{ mb: 1.5 }}>
          Loading wallet members...
        </Caption>
      )}

      <Collapse in={deptFrozen}>
        <Alert
          severity="error"
          sx={{ borderRadius: "12px", mb: 2.5 }}
          action={
            <SmallBtn
              color="inherit"
              disabled={freezeWalletsMutation.isPending}
              onClick={() => freezeAll(false)}
            >
              Resume Spending
            </SmallBtn>
          }
        >
          All members of this wallet are frozen. No member can spend from the
          wallet until you resume.
        </Alert>
      </Collapse>

      <Panel>
        {/* Header */}
        <Box
          sx={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: { xs: "flex-start", sm: "center" },
            flexWrap: "wrap",
            gap: 2,
            mb: 2.5,
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.75 }}>
            <Avatar
              variant="rounded"
              sx={{
                width: 44,
                height: 44,
                borderRadius: "12px",
                bgcolor: softPrimary,
                color: "primary.main",
                flexShrink: 0,
              }}
            >
              <GroupsRounded />
            </Avatar>
            <Box>
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 1,
                  flexWrap: "wrap",
                }}
              >
                <Typography
                  variant="h6"
                  fontWeight={700}
                  sx={{ letterSpacing: "-0.015em" }}
                >
                  Team Spending Control
                </Typography>
                <Chip
                  size="small"
                  label={`${all.length} members`}
                  sx={{
                    ...chipSx,
                    bgcolor: "background.default",
                    border: 1,
                    borderColor: lineColor,
                  }}
                />
              </Box>
              <Caption block sx={{ mt: 0.25 }}>
                Monitor spending against{" "}
                {managedWallet?.name ?? "the shared department wallet"} and
                configure per-member policies and access
              </Caption>
            </Box>
          </Box>

          <Box
            sx={{
              display: "flex",
              gap: 1.25,
              flexWrap: "wrap",
              alignItems: "center",
            }}
          >
            <TextField
              select
              size="small"
              value={walletId ?? ""}
              onChange={(e) => selectWallet(e.target.value)}
              inputProps={{ "aria-label": "Select departmental wallet" }}
              sx={{
                minWidth: { xs: "100%", sm: 220 },
                ...panelInputSx,
                "& .MuiSelect-select": { fontWeight: 600, fontSize: 13.5 },
              }}
            >
              {manageableDepartmentWallets.map((w) => (
                <MenuItem key={w.id} value={w.id}>
                  {w.name}
                  {w.userId === me?.id ? " · Owned" : ""}
                </MenuItem>
              ))}
            </TextField>
            <Btn
              variant="outlined"
              color="error"
              startIcon={<AcUnitRounded fontSize="small" />}
              disabled={deptFrozen || freezeWalletsMutation.isPending}
              onClick={() => setFreezeOpen(true)}
              sx={{ py: 0.9, px: 2 }}
            >
              Freeze All
            </Btn>
            <Btn
              variant="contained"
              startIcon={<AddRounded fontSize="small" />}
              disabled={!walletId || addMemberMutation.isPending}
              onClick={() => {
                setAddForm({
                  ...BLANK_ADD_MEMBER,
                  walletId: managedWallet?.id ?? "",
                });
                setInviteOpen(true);
              }}
              sx={{ py: 0.9, px: 2 }}
            >
              Add Member
            </Btn>
          </Box>
        </Box>

        <Divider sx={{ borderColor: lineColor, mb: 2.25 }} />

        {/* Search, Sort & Layout Switch */}
        <Box
          sx={{
            display: "flex",
            gap: 1.5,
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            mb: 1.5,
          }}
        >
          <Box
            sx={{
              display: "flex",
              gap: 1.5,
              flexWrap: "wrap",
              alignItems: "center",
              flex: "1 1 320px",
            }}
          >
            <SearchField
              value={search}
              onChange={setSearch}
              placeholder="Search name, email..."
              sx={{ flex: "1 1 240px", maxWidth: { sm: 400 } }}
            />
            <TextField
              select
              size="small"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              inputProps={{ "aria-label": "Sort members by" }}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start" sx={{ gap: 0.6, mr: 0.5 }}>
                    <SortRounded
                      fontSize="small"
                      sx={{ color: "text.secondary" }}
                    />
                    <Typography
                      variant="body2"
                      color="text.secondary"
                      fontWeight={500}
                    >
                      Sort:
                    </Typography>
                  </InputAdornment>
                ),
              }}
              sx={{
                minWidth: { xs: "100%", sm: 215 },
                ...panelInputSx,
                "& .MuiSelect-select": { fontWeight: 600, fontSize: 13.5 },
              }}
            >
              {SORTS.map((s) => (
                <MenuItem key={s.key} value={s.key}>
                  {s.label}
                </MenuItem>
              ))}
            </TextField>
          </Box>

          <ToggleButtonGroup
            size="small"
            exclusive
            value={layout}
            onChange={(_, v) => v && setLayout(v)}
            aria-label="Layout"
            sx={toggleGroupSx}
          >
            <ToggleButton value="cards" aria-label="Cards" sx={{ gap: 0.75 }}>
              <ViewModuleRounded fontSize="small" />
              Cards
            </ToggleButton>
            <ToggleButton value="table" aria-label="Table" sx={{ gap: 0.75 }}>
              <TableRowsRounded fontSize="small" />
              Table
            </ToggleButton>
          </ToggleButtonGroup>
        </Box>

        {/* Filter Tabs & Selection Meta */}
        <Box
          sx={{
            display: "flex",
            gap: 1.5,
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            mb: 2.5,
            borderBottom: 1,
            borderColor: lineColor,
          }}
        >
          <Tabs
            value={filter}
            onChange={(_, v) => setFilter(v)}
            variant="scrollable"
            scrollButtons="auto"
            sx={{
              ...tabsSx,
              "& .MuiTab-root": {
                ...tabsSx["& .MuiTab-root"],
                minWidth: "auto",
                px: 1.5,
              },
            }}
          >
            {FILTERS.map((f) => (
              <Tab
                key={f.key}
                value={f.key}
                label={`${f.label} (${all.filter(f.test).length})`}
              />
            ))}
          </Tabs>

          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 1.5,
              pb: 0.75,
              ml: "auto",
            }}
          >
            <Caption>
              Showing {rows.length} of {all.length}
            </Caption>
            {layout === "cards" && rows.length > 0 && (
              <SmallBtn variant="outlined" onClick={toggleAll}>
                {allVisibleSelected
                  ? "Deselect all"
                  : `Select all (${rows.length})`}
              </SmallBtn>
            )}
          </Box>
        </Box>

        {/* Bulk Action Bar */}
        <Collapse in={picked.length > 0}>
          <Tile
            row
            radius={12}
            p={1.5}
            sx={{
              mb: 2.25,
              bgcolor: (t) => alpha(t.palette.primary.main, 0.06),
              borderColor: (t) => alpha(t.palette.primary.main, 0.35),
              flexWrap: "wrap",
              gap: 1.25,
            }}
          >
            <Typography variant="body2" fontWeight={700} color="primary.main">
              {picked.length} selected
            </Typography>
            <Box sx={{ display: "flex", gap: 0.75, flexWrap: "wrap" }}>
              <SmallBtn
                variant="outlined"
                color="error"
                startIcon={<BlockRounded fontSize="small" />}
                disabled={freezeMembersMutation.isPending}
                onClick={() => requestFreeze(picked, true)}
              >
                Freeze
              </SmallBtn>
              <SmallBtn
                variant="outlined"
                startIcon={<LockOpenRounded fontSize="small" />}
                disabled={freezeMembersMutation.isPending}
                onClick={() => requestFreeze(picked, false)}
              >
                Unfreeze
              </SmallBtn>
              <SmallBtn
                variant="outlined"
                disabled={adjustLimitsMutation.isPending}
                onClick={() => adjustLimits(picked, -10)}
              >
                Limit −10%
              </SmallBtn>
              <SmallBtn
                variant="outlined"
                disabled={adjustLimitsMutation.isPending}
                onClick={() => adjustLimits(picked, 10)}
              >
                Limit +10%
              </SmallBtn>
              <SmallBtn
                variant="contained"
                startIcon={<TuneRounded fontSize="small" />}
                onClick={(e) => setPolicyAnchor(e.currentTarget)}
              >
                Apply Policy
              </SmallBtn>
              <SmallBtn onClick={() => setSelected([])}>Clear</SmallBtn>
            </Box>
          </Tile>
        </Collapse>
        <Menu
          anchorEl={policyAnchor}
          open={Boolean(policyAnchor)}
          onClose={() => setPolicyAnchor(null)}
          slotProps={{ paper: { sx: { borderRadius: "12px", mt: 0.5 } } }}
        >
          {Object.entries(POLICY_PRESETS).map(([key, p]) => (
            <MenuItem
              key={key}
              onClick={() => {
                applyPolicy(
                  picked,
                  p.patch,
                  `${p.label} policy applied to ${label(picked)}.`,
                );
                setPolicyAnchor(null);
              }}
            >
              <TwoLine title={p.label} sub={p.hint} />
            </MenuItem>
          ))}
        </Menu>

        {rows.length === 0 ? (
          <Box sx={{ display: "grid", gap: 1.5 }}>
            <EmptyState
              title="No members match"
              description="Try a different filter or clear the search."
            />
            <Box sx={{ textAlign: "center" }}>
              <SmallBtn
                variant="outlined"
                onClick={() => {
                  setFilter("all");
                  setSearch("");
                }}
              >
                Show Everyone
              </SmallBtn>
            </Box>
          </Box>
        ) : layout === "cards" ? (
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
            {rows.map((m) => (
              <MemberCard
                key={m.id}
                m={m}
                selected={picked.includes(m.id)}
                onSelect={toggleSelect}
                onManage={setActiveId}
                onToggleSpend={toggleCanSpend}
              />
            ))}
          </Box>
        ) : (
          <DataTable columns={columns} rows={rows} minWidth={900} />
        )}
      </Panel>

      <Drawer
        anchor="right"
        open={Boolean(activeMember)}
        onClose={() => setActiveId(null)}
        slotProps={{
          paper: {
            sx: {
              width: 720,
              maxWidth: "100vw",
              height: "100vh",
              maxHeight: "100vh",
              flex: "0 0 auto",
              overflow: "hidden",
              display: "flex",
              flexDirection: "column",
              bgcolor: "background.default",
              borderLeft: 1,
              borderColor: lineColor,
            },
          },
        }}
      >
        {activeMember && (
          <DrawerBody
            key={activeMember.id}
            member={activeMember}
            spend={deriveSpend(activeMember, spendTransactions)}
            onClose={() => setActiveId(null)}
            onSave={(draft) =>
              updateLimits(
                [activeMember.id],
                draft,
                `Rules updated for ${activeMember.name}.`,
              )
            }
            onFreeze={(m) => requestFreeze([m.id], true)}
            onUnfreeze={(m) => requestFreeze([m.id], false)}
          />
        )}
      </Drawer>

      <ConfirmDialog
        open={Boolean(freezeConfirm)}
        onClose={() => setFreezeConfirm(null)}
        onConfirm={() => {
          if (!freezeConfirm) return;
          const { ids, names, freeze } = freezeConfirm;
          const who = ids.length === 1 ? names[0] : `${ids.length} members`;
          setSpending(
            ids,
            !freeze,
            freeze
              ? `${who} frozen from spending.`
              : `${who} can spend again.`,
          );
          setFreezeConfirm(null);
        }}
        title={
          freezeConfirm
            ? freezeConfirm.ids.length === 1
              ? `${freezeConfirm.freeze ? "Freeze" : "Unfreeze"} ${freezeConfirm.names[0]}?`
              : `${freezeConfirm.freeze ? "Freeze" : "Unfreeze"} ${freezeConfirm.ids.length} members?`
            : ""
        }
        description={
          freezeConfirm
            ? freezeConfirm.freeze
              ? "This immediately freezes their membership spending access from the wallet. They will not be able to make payments until you unfreeze them."
              : "This unfreezes their membership spending, and they will be able to spend from the wallet again within their limits."
            : ""
        }
        confirmLabel={
          freezeConfirm?.freeze ? "Freeze Spending" : "Unfreeze Spending"
        }
        confirmColor={freezeConfirm?.freeze ? "error" : "primary"}
      />

      <ConfirmDialog
        open={freezeOpen}
        onClose={() => setFreezeOpen(false)}
        onConfirm={() => freezeAll(true)}
        title="Freeze all member spending?"
        description="This stops every member of the wallet from spending until you resume. The wallet stays active and its settings are unchanged."
        confirmLabel="Freeze Spending"
        confirmColor="error"
      />

      <FormDialog
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Add Wallet Member"
        submitLabel="Add Member"
        onSubmit={submitAddMember}
        form={addForm}
        setForm={setAddForm}
        intro={
          addMemberWallet ? (
            <Typography variant="body2" color="text.secondary">
              Add an employee to <strong>{addMemberWallet.name}</strong>.
            </Typography>
          ) : null
        }
        fields={[
          {
            key: "walletId",
            label: "Departmental Wallet",
            options: manageableDepartmentWallets.map((w) => ({
              value: w.id,
              label: `${w.name}${w.department ? ` · ${w.department}` : ""}${w.userId === me?.id ? " · Owned" : ""}`,
            })),
          },
          {
            key: "employeeId",
            label: "Employee",
            options: [
              ...availableEmployees.map((u) => ({
                value: u.id,
                label: `${u.name} · ${u.email}${u.role ? ` (${u.role})` : ""}`,
              })),
              { value: "__new__", label: "+ Add new employee" },
            ],
            transform: (v) => {
              if (v === "__new__") {
                setInviteOpen(false);
                setNewEmployeeOpen(true);
                return "";
              }
              return v;
            },
          },
          {
            key: "monthlyLimit",
            label: "Monthly Limit (BDT)",
            type: "number",
          },
          {
            key: "perTxnLimit",
            label: "Per-Transaction Limit (BDT)",
            type: "number",
          },
        ]}
      />

      <FormDialog
        open={newEmployeeOpen}
        onClose={() => setNewEmployeeOpen(false)}
        title="Add New Employee"
        submitLabel="Create Employee"
        onSubmit={submitNewEmployee}
        form={newEmployee}
        setForm={setNewEmployee}
        fields={[
          { key: "name", label: "Full Name" },
          { key: "email", label: "Work Email" },
          {
            key: "role",
            label: "Role",
            options: [
              { value: "employee", label: "Employee" },
              { value: "dept_admin", label: "Department Manager" },
              { value: "org_admin", label: "Organization Admin" },
            ],
          },
        ]}
      />
    </Stagger>
  );
}

/* ───────── Roles & permissions ───────── */
export function RolesView() {
  const roleColumns = [
    ["org_admin", "Organization Admin"],
    ["dept_admin", "Department Manager"],
    ["employee", "Employee"],
  ].map(([key, label]) => ({
    label: `${label} (${key})`,
    align: "center",
    render: (row) =>
      row[key] ? (
        <CheckCircleRounded color="success" fontSize="small" />
      ) : (
        <RemoveCircleOutlineRounded color="disabled" fontSize="small" />
      ),
  }));

  return (
    <Stagger>
      <Panel
        title="Role-Based Access Control (RBAC) Matrix"
        subtitle="System permission boundaries enforced across Organization Admins, Department Managers, and Employees"
      >
        <DataTable
          rowKey="capability"
          minWidth={640}
          rows={PERMISSION_MATRIX}
          columns={[
            {
              label: "Capability / Financial Control",
              key: "capability",
              sx: { fontWeight: 600 },
            },
            ...roleColumns,
          ]}
        />
      </Panel>
    </Stagger>
  );
}

/* ───────── Audit trail ───────── */
const changedKeys = (before, after) =>
  new Set(
    Object.keys({ ...before, ...after }).filter(
      (k) => JSON.stringify(before?.[k]) !== JSON.stringify(after?.[k]),
    ),
  );

const Snapshot = ({ label, color, data, changed }) => (
  <Box>
    <Caption block fontWeight={700} color={color} sx={{ mb: 0.5 }}>
      {label}
    </Caption>
    {data && typeof data === "object"
      ? Object.entries(data).map(([k, v]) => (
          <Typography
            key={k}
            variant="caption"
            component="div"
            sx={{
              fontWeight: changed.has(k) ? 700 : 400,
              color: changed.has(k) ? color : "text.secondary",
            }}
          >
            {k}: {JSON.stringify(v)}
          </Typography>
        ))
      : "—"}
  </Box>
);

const csvCell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
const exportCsv = (rows) => {
  const cols = [
    "id",
    "timestamp",
    "action",
    "entity",
    "actor",
    "actorRole",
    "department",
    "ip",
  ];
  const csv = [
    cols.join(","),
    ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(",")),
  ].join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = "audit-trail.csv";
  a.click();
  URL.revokeObjectURL(a.href);
};

export function AuditLogsView({ roleKey, auditLogs }) {
  const { byDept } = getScope(roleKey);
  const [search, setSearch] = useState("");
  const [action, setAction] = useState("All");
  const [expanded, setExpanded] = useState({});

  const scoped = byDept(auditLogs);
  const actionTypes = ["All", ...new Set(scoped.map((l) => l.action))];
  const rows = scoped.filter(
    (l) =>
      (action === "All" || l.action === action) &&
      matches(search, l.actor, l.entity, l.action),
  );
  const withDiff = rows.filter((l) => l.before || l.after);
  const allOpen = withDiff.length > 0 && withDiff.every((l) => expanded[l.id]);

  return (
    <Stagger>
      <Panel
        title="Financial & Administrative Audit Trail"
        subtitle="Immutable record of wallet policy changes, treasury transfers, and declined actions"
        action={
          <Box sx={{ display: "flex", gap: 1.5, flexWrap: "wrap" }}>
            <SearchField
              value={search}
              onChange={setSearch}
              placeholder="Filter actor, entity, event..."
            />
            <Btn
              variant="outlined"
              startIcon={<DownloadRounded />}
              disabled={!rows.length}
              onClick={() => exportCsv(rows)}
            >
              Export CSV
            </Btn>
          </Box>
        }
      >
        <Box
          sx={{
            display: "flex",
            gap: 1,
            flexWrap: "wrap",
            alignItems: "center",
            mb: 2.25,
          }}
        >
          {actionTypes.map((a) => (
            <Chip
              key={a}
              size="small"
              clickable
              color={action === a ? "primary" : "default"}
              variant={action === a ? "filled" : "outlined"}
              label={`${a} · ${a === "All" ? scoped.length : scoped.filter((l) => l.action === a).length}`}
              onClick={() => setAction(a)}
              sx={chipSx}
            />
          ))}
          {withDiff.length > 0 && (
            <SmallBtn
              sx={{ ml: "auto" }}
              onClick={() =>
                setExpanded(
                  allOpen
                    ? {}
                    : Object.fromEntries(withDiff.map((l) => [l.id, true])),
                )
              }
            >
              {allOpen ? "Collapse all" : "Expand all changes"}
            </SmallBtn>
          )}
        </Box>

        <Box sx={{ display: "grid", gap: 1.5 }}>
          {rows.length === 0 && (
            <EmptyState
              title="No matching audit events"
              description="Clear the search or select a different action type."
            />
          )}
          {rows.map((log) => {
            const changed = changedKeys(log.before, log.after);
            const summary = [...changed]
              .slice(0, 2)
              .map(
                (k) =>
                  `${k}: ${JSON.stringify(log.before?.[k] ?? "—")} → ${JSON.stringify(log.after?.[k] ?? "—")}`,
              )
              .join("  ·  ");
            return (
              <Tile key={log.id} radius={12} p={2}>
                <Box
                  sx={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: 1,
                  }}
                >
                  <Box
                    sx={{
                      display: "flex",
                      alignItems: "center",
                      gap: 1,
                      flexWrap: "wrap",
                    }}
                  >
                    <Chip
                      size="small"
                      label={log.action}
                      color="primary"
                      variant="outlined"
                      sx={chipSx}
                    />
                    <Typography variant="body2" fontWeight={700}>
                      {log.entity}
                    </Typography>
                  </Box>
                  <Caption>
                    {log.id} · {log.timestamp}
                  </Caption>
                </Box>
                <Caption block sx={{ mt: 0.75 }}>
                  Performed by <strong>{log.actor}</strong> ({log.actorRole}) ·{" "}
                  {log.department} · {log.ip}
                </Caption>

                {(log.before || log.after) && (
                  <>
                    <Box
                      sx={{
                        display: "flex",
                        alignItems: "center",
                        gap: 1,
                        mt: 1.25,
                        flexWrap: "wrap",
                      }}
                    >
                      <SmallBtn
                        variant="outlined"
                        onClick={() =>
                          setExpanded((e) => ({ ...e, [log.id]: !e[log.id] }))
                        }
                      >
                        {expanded[log.id]
                          ? "Hide changes"
                          : `Show changes (${changed.size})`}
                      </SmallBtn>
                      {!expanded[log.id] && summary && (
                        <Caption>{summary}</Caption>
                      )}
                    </Box>
                    <Collapse in={Boolean(expanded[log.id])}>
                      <Tile
                        paper
                        radius={10}
                        p={1.75}
                        sx={{
                          mt: 1.5,
                          display: "grid",
                          gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
                          gap: 2,
                        }}
                      >
                        <Snapshot
                          label="BEFORE"
                          color="text.secondary"
                          data={log.before}
                          changed={changed}
                        />
                        <Snapshot
                          label="AFTER"
                          color="primary.main"
                          data={log.after}
                          changed={changed}
                        />
                      </Tile>
                    </Collapse>
                  </>
                )}
              </Tile>
            );
          })}
        </Box>
      </Panel>
    </Stagger>
  );
}

/* ───────── Notifications ───────── */
export function NotificationsView({
  notifications,
  onMarkAllRead,
  onMarkRead,
  onNavigate,
}) {
  const [tab, setTab] = useState("all");
  const [category, setCategory] = useState("All");

  const unread = notifications.filter((n) => n.unread).length;
  const categories = ["All", ...new Set(notifications.map((n) => n.category))];
  const rows = notifications.filter(
    (n) =>
      (tab === "all" || n.unread) &&
      (category === "All" || n.category === category),
  );

  return (
    <Stagger>
      <Panel
        title="Notification & Alert Center"
        subtitle="Failed payment alerts and budget threshold warnings"
        action={
          <SmallBtn
            variant="outlined"
            disabled={!unread}
            onClick={onMarkAllRead}
          >
            Mark all read
          </SmallBtn>
        }
      >
        <Tabs
          value={tab}
          onChange={(_, v) => setTab(v)}
          sx={{
            mb: 2,
            borderBottom: 1,
            borderColor: lineColor,
            ...tabsSx,
          }}
        >
          <Tab value="all" label={`All · ${notifications.length}`} />
          <Tab value="unread" label={`Unread · ${unread}`} />
        </Tabs>

        <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", mb: 2.25 }}>
          {categories.map((c) => (
            <Chip
              key={c}
              size="small"
              clickable
              label={c}
              color={category === c ? "primary" : "default"}
              variant={category === c ? "filled" : "outlined"}
              onClick={() => setCategory(c)}
              sx={chipSx}
            />
          ))}
        </Box>

        <Box sx={{ display: "grid", gap: 1.5 }}>
          {rows.length === 0 && (
            <EmptyState
              title={
                tab === "unread" ? "You're all caught up" : "Nothing here yet"
              }
              description="New alerts will show up here as they happen."
            />
          )}
          {rows.map((n) => (
            <Tile
              row
              key={n.id}
              radius={12}
              p={2}
              sx={{
                gap: 2,
                cursor: "pointer",
                ...(n.unread && {
                  borderColor: "primary.main",
                  bgcolor: (t) => alpha(t.palette.primary.main, 0.03),
                }),
              }}
              onClick={() => {
                onMarkRead(n.id);
                if (n.targetTab) onNavigate(n.targetTab);
              }}
            >
              <Box>
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    gap: 1,
                    flexWrap: "wrap",
                  }}
                >
                  {n.unread && (
                    <Box
                      sx={{
                        width: 8,
                        height: 8,
                        borderRadius: "50%",
                        bgcolor: "primary.main",
                        flexShrink: 0,
                      }}
                    />
                  )}
                  <Chip size="small" label={n.category} sx={chipSx} />
                  <Typography variant="body2" fontWeight={700}>
                    {n.title}
                  </Typography>
                </Box>
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ mt: 0.6 }}
                >
                  {n.body}
                </Typography>
              </Box>
              <Caption sx={{ flexShrink: 0 }}>{n.time}</Caption>
            </Tile>
          ))}
        </Box>
      </Panel>
    </Stagger>
  );
}

/* ───────── Profile, passkeys & settings ───────── */
const PREFERENCES = [
  ["paymentAlerts", "Instant payment alerts"],
  ["overBudgetPush", "Budget threshold warnings"],
  ["failedTxSms", "Failed payment SMS alerts"],
  ["weeklyDigest", "Weekly treasury digest"],
];

export function ProfileSettingsView({
  roleKey,
  biometricDevices,
  onRegisterBiometric,
  onRevokeBiometric,
  onNotifyToast,
}) {
  const { user, role } = getScope(roleKey);
  const [profile, setProfile] = useState({
    name: user.name,
    phone: user.phone,
  });
  const [prefs, setPrefs] = useState({
    paymentAlerts: true,
    overBudgetPush: true,
    failedTxSms: true,
    weeklyDigest: false,
  });
  const [registerOpen, setRegisterOpen] = useState(false);
  const [device, setDevice] = useState({ name: "" });

  const register = () => {
    onRegisterBiometric({
      id: makeId("BIO", 10, 89),
      name: device.name.trim() || "Platform Biometric Key",
      authenticatorType: "FIDO2 / WebAuthn Passkey",
      registeredAt: "Nov 13, 2026",
      lastUsed: "Just now",
      status: "Active",
    });
    setDevice({ name: "" });
    setRegisterOpen(false);
  };

  return (
    <Stagger>
      <Box
        sx={{
          display: "grid",
          gap: 2.5,
          gridTemplateColumns: { xs: "1fr", lg: "5fr 7fr" },
          alignItems: "start",
        }}
      >
        <Panel
          title="Personal Information"
          subtitle="Account identity and organizational placement"
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 2, mb: 2.5 }}>
            <Avatar
              sx={{
                width: 60,
                height: 60,
                bgcolor: "primary.main",
                fontWeight: 700,
              }}
            >
              {user.avatar}
            </Avatar>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="h6" fontWeight={700} noWrap>
                {user.name}
              </Typography>
              <Typography variant="body2" color="text.secondary" noWrap>
                {user.title}
              </Typography>
              <Chip
                size="small"
                label={`${user.department} · ${role.badge}`}
                color="primary"
                variant="outlined"
                sx={{ mt: 0.75, ...chipSx }}
              />
            </Box>
          </Box>

          <Box sx={{ display: "grid", gap: 2 }}>
            <TextField
              label="Full Name"
              size="small"
              fullWidth
              value={profile.name}
              onChange={(e) => setProfile({ ...profile, name: e.target.value })}
              sx={panelInputSx}
            />
            <TextField
              label="Email Address"
              size="small"
              fullWidth
              value={user.email}
              disabled
              sx={panelInputSx}
            />
            <TextField
              label="Phone Number"
              size="small"
              fullWidth
              value={profile.phone}
              onChange={(e) =>
                setProfile({ ...profile, phone: e.target.value })
              }
              sx={panelInputSx}
            />
            <Btn
              variant="contained"
              sx={{ mt: 0.5 }}
              onClick={() => onNotifyToast("Profile details updated.")}
            >
              Save Profile Changes
            </Btn>
          </Box>
        </Panel>

        <Panel
          title="WebAuthn Biometric & Passkey Devices"
          subtitle="Hardware and platform authenticators used to sign off high-value payments (> ৳50,000)"
          action={
            <SmallBtn
              variant="contained"
              startIcon={<FingerprintRounded fontSize="small" />}
              onClick={() => setRegisterOpen(true)}
            >
              Register Biometric Device
            </SmallBtn>
          }
        >
          <Box sx={{ display: "grid", gap: 1.5 }}>
            {biometricDevices.map((d) => (
              <Tile row key={d.id} radius={12}>
                <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
                  <Avatar
                    variant="rounded"
                    sx={{
                      bgcolor: softPrimary,
                      color: "primary.main",
                      borderRadius: "10px",
                    }}
                  >
                    <FingerprintRounded />
                  </Avatar>
                  <Box>
                    <Typography variant="body2" fontWeight={700}>
                      {d.name}
                    </Typography>
                    <Caption block>{d.authenticatorType}</Caption>
                    <Caption>
                      Registered {d.registeredAt} · Last verified {d.lastUsed}
                    </Caption>
                  </Box>
                </Box>
                <SmallBtn
                  color="error"
                  variant="outlined"
                  startIcon={<DeleteOutlineRounded fontSize="small" />}
                  onClick={() => onRevokeBiometric(d.id)}
                >
                  Revoke
                </SmallBtn>
              </Tile>
            ))}
          </Box>

          <Divider sx={{ my: 2.5, borderColor: lineColor }} />

          <Heading>Active Sessions & Security Notifications</Heading>
          <Tile row radius={12} sx={{ mb: 1.75 }}>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
              <DevicesRounded color="primary" fontSize="small" />
              <TwoLine
                title="Current Session · Dhaka, Bangladesh"
                sub="Chrome on macOS · Authenticated via WebAuthn Passkey"
              />
            </Box>
            <Chip
              size="small"
              label="Active Now"
              color="success"
              variant="outlined"
              sx={chipSx}
            />
          </Tile>

          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
              gap: 0.75,
            }}
          >
            {PREFERENCES.map(([key, label]) => (
              <FormControlLabel
                key={key}
                label={<Typography variant="body2">{label}</Typography>}
                control={
                  <Switch
                    size="small"
                    checked={prefs[key]}
                    onChange={(e) =>
                      setPrefs({ ...prefs, [key]: e.target.checked })
                    }
                  />
                }
              />
            ))}
          </Box>

          <SmallBtn
            variant="outlined"
            startIcon={<KeyRounded fontSize="small" />}
            sx={{ mt: 2 }}
            onClick={() =>
              onNotifyToast(
                "Password reset link dispatched to your corporate email.",
              )
            }
          >
            Change Account Password
          </SmallBtn>
        </Panel>
      </Box>

      <FormDialog
        open={registerOpen}
        onClose={() => setRegisterOpen(false)}
        title="Register WebAuthn Biometric Device"
        submitLabel="Complete Biometric Scan"
        submitIcon={<FingerprintRounded />}
        onSubmit={register}
        form={device}
        setForm={setDevice}
        intro={
          <Alert severity="info" sx={{ borderRadius: "10px" }}>
            Touch your fingerprint sensor or security key when prompted by your
            browser to bind a cryptographic credential to your account.
          </Alert>
        }
        fields={[
          {
            key: "name",
            label: "Device Label",
            placeholder: "e.g., YubiKey 5C NFC — Backup",
          },
        ]}
      />
    </Stagger>
  );
}
