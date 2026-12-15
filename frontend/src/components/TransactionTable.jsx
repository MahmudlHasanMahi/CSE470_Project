import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  MenuItem,
  Stack,
  TablePagination,
  TextField,
  Typography,
} from "@mui/material";
import ReceiptLongRounded from "@mui/icons-material/ReceiptLongRounded";
import { Stagger } from "../pages/Employee/motion.jsx";
import {
  Amount,
  Caption,
  DataTable,
  DetailDrawer,
  EmptyState,
  Heading,
  KV,
  Panel,
  SearchField,
  StatusChip,
  Tile,
  TwoLine,
  signed,
} from "../pages/Employee/components/SharedUI.jsx";
import { getTransactionReceipt } from "../api/transaction.api.js";
import { formatDate, formatTime } from "../utils/format";

const STATUS_LABELS = {
  posted: "Posted",
  pending_approval: "Pending approval",
  rejected: "Rejected",
  failed: "Failed",
};

const TYPE_LABELS = {
  transfer: "Transfer",
  expense: "Expense",
  payout: "Payout",
  payin: "Pay-in",
  deposit: "Deposit",
};

const PAYMENT_METHOD_LABELS = {
  CASH: "Cash",
  WALLET: "Wallet",
  BANK_TRANSFER: "Bank transfer",
  CARD: "Card",
  MOBILE_BANKING: "Mobile banking",
};

const STATUS_ORDER = ["posted", "pending_approval", "rejected", "failed"];

const prettify = (value) =>
  String(value ?? "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());

function Filter({ label, value, onChange, options, width }) {
  return (
    <TextField
      select
      size="small"
      label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      sx={{ minWidth: width }}
    >
      {options.map((o) => {
        const optionValue = o.value ?? o;
        const optionLabel = o.label ?? o;

        return (
          <MenuItem key={optionValue} value={optionValue}>
            {optionLabel}
          </MenuItem>
        );
      })}
    </TextField>
  );
}

function ReceiptPreview({ txn }) {
  const [url, setUrl] = useState(null);
  const [isImage, setIsImage] = useState(false);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!txn?.receiptPath) return;
    let active = true;
    let objectUrl = null;

    setLoading(true);
    setError(null);
    setUrl(null);

    getTransactionReceipt(txn.id)
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
        setIsImage(
          String(blob.type || "").startsWith("image/") ||
            /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(
              txn.receiptOriginalName || txn.receiptPath || "",
            ),
        );
      })
      .catch(() => {
        if (active) setError("Could not load the receipt.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [txn?.id, txn?.receiptPath, txn?.receiptOriginalName]);

  if (loading) {
    return (
      <Stack direction="row" alignItems="center" spacing={1} sx={{ py: 1 }}>
        <CircularProgress size={18} />
        <Caption>Loading receipt…</Caption>
      </Stack>
    );
  }

  if (error) {
    return (
      <Alert severity="error" sx={{ borderRadius: "10px" }}>
        {error}
      </Alert>
    );
  }

  if (!url) return null;

  return isImage ? (
    <Box>
      <Box
        component="a"
        href={url}
        target="_blank"
        rel="noreferrer"
        sx={{
          display: "block",
          borderRadius: "10px",
          overflow: "hidden",
          border: 1,
          borderColor: "divider",
        }}
      >
        <Box
          component="img"
          src={url}
          alt="Transaction receipt"
          sx={{
            display: "block",
            width: "100%",
            maxHeight: 360,
            objectFit: "contain",
            bgcolor: "background.default",
          }}
        />
      </Box>
      <Button
        size="small"
        href={url}
        target="_blank"
        rel="noreferrer"
        sx={{ mt: 1 }}
      >
        Open in new tab
      </Button>
    </Box>
  ) : (
    <Button
      variant="outlined"
      size="small"
      href={url}
      target="_blank"
      rel="noreferrer"
      startIcon={<ReceiptLongRounded />}
    >
      Open receipt (PDF)
    </Button>
  );
}

function TransactionDetailsDrawer({ selected, onClose }) {
  if (!selected) return <DetailDrawer open={false} onClose={onClose} />;

  const typeLabel = selected.type
    ? (TYPE_LABELS[String(selected.type).toLowerCase()] ??
      prettify(selected.type))
    : "Transaction";
  const occurredAt =
    selected.occurredAt || selected.date || selected.createdAt || null;
  const subtitle = occurredAt
    ? `${formatDate(occurredAt)}${Number.isNaN(new Date(occurredAt).getTime()) ? "" : ` at ${formatTime(occurredAt)}`}`
    : "—";
  const initiatedBy = selected.createdBy?.name ?? selected.actor ?? "—";

  return (
    <DetailDrawer
      open={true}
      onClose={onClose}
      title={`${selected.reference || selected.id} · ${typeLabel}`}
      subtitle={subtitle}
    >
      <Box sx={{ display: "grid", gap: 2.5 }}>
        <Tile paper row radius={12} p={2.25}>
          <Box>
            <Caption>Transaction Amount</Caption>
            <Typography variant="h4" fontWeight={700}>
              {signed(selected.amount)}
            </Typography>
          </Box>
          <StatusChip status={selected.status} size="medium" />
        </Tile>

        {selected.status === "Failed" && selected.failureReason && (
          <Alert severity="error" sx={{ borderRadius: "10px" }}>
            <strong>Failure Investigation:</strong> {selected.failureReason}
          </Alert>
        )}

        <Tile paper radius={12} p={2} sx={{ display: "grid", gap: 1.25 }}>
          <Heading sx={{ mb: 0 }}>Execution Metadata</Heading>
          <KV label="From Account">
            {selected.source?.name ??
              selected.sourceAccount?.name ??
              (selected.paymentMethod === "CASH" ? "Cash" : "—")}
          </KV>
          <KV label="To Account">
            {selected.destination?.name ??
              selected.destinationAccount?.name ??
              selected.merchant ??
              "—"}
          </KV>
          <KV label="Payment Method">
            {PAYMENT_METHOD_LABELS[selected.paymentMethod] ??
              selected.paymentMethod ??
              "—"}
          </KV>
          <KV label="Initiated By">{initiatedBy}</KV>
          <KV label="Supporting Receipt">
            <Chip
              size="small"
              icon={<ReceiptLongRounded />}
              label={
                selected.receiptOriginalName ||
                (selected.receiptPath ? "Attached" : "Not attached")
              }
              variant="outlined"
            />
          </KV>
        </Tile>

        {selected.receiptPath && (
          <Box>
            <Heading sx={{ mb: 1 }}>Receipt</Heading>
            <Tile paper radius={12} p={2}>
              <ReceiptPreview txn={selected} />
            </Tile>
          </Box>
        )}

        {selected.attempts?.length > 0 && (
          <Box>
            <Heading sx={{ mb: 1 }}>
              Payment Attempts Log ({selected.attempts.length})
            </Heading>
            <Box sx={{ display: "grid", gap: 1 }}>
              {selected.attempts.map((a) => (
                <Tile paper key={a.attempt} p={1.5}>
                  <Box
                    sx={{ display: "flex", justifyContent: "space-between" }}
                  >
                    <Typography variant="body2" fontWeight={600}>
                      Attempt #{a.attempt} · {a.gateway}
                    </Typography>
                    <StatusChip status={a.status} />
                  </Box>
                  <Caption>
                    {a.timestamp} · Code: {a.code}
                  </Caption>
                </Tile>
              ))}
            </Box>
          </Box>
        )}
      </Box>
    </DetailDrawer>
  );
}

export function TransactionTable({
  transactions = [],
  wallets = [],
  action,
  title = "Transactions",
  subtitle = "Inspect your transactions",
}) {
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState({
    status: "All",
    type: "All",
    wallet: "All",
    range: "30d",
  });
  const [sort, setSort] = useState({ by: "id", order: "desc" });
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(6);
  const [selectedId, setSelectedId] = useState(null);

  const statusOptions = useMemo(() => {
    const present = [
      ...new Set(
        transactions
          .map((t) => String(t.status ?? "").toLowerCase())
          .filter(Boolean),
      ),
    ].sort((a, b) => {
      const ai = STATUS_ORDER.indexOf(a);
      const bi = STATUS_ORDER.indexOf(b);
      return (
        (ai === -1 ? STATUS_ORDER.length : ai) -
        (bi === -1 ? STATUS_ORDER.length : bi)
      );
    });

    return [
      { value: "All", label: "All Statuses" },
      ...present.map((status) => ({
        value: status,
        label: STATUS_LABELS[status] ?? prettify(status),
      })),
    ];
  }, [transactions]);

  const typeOptions = useMemo(() => {
    const typeOrder = Object.keys(TYPE_LABELS);
    const present = [
      ...new Set(
        transactions
          .map((t) => String(t.type ?? "").toLowerCase())
          .filter(Boolean),
      ),
    ].sort((a, b) => {
      const ai = typeOrder.indexOf(a);
      const bi = typeOrder.indexOf(b);
      return (
        (ai === -1 ? typeOrder.length : ai) -
        (bi === -1 ? typeOrder.length : bi)
      );
    });

    return [
      { value: "All", label: "All Types" },
      ...present.map((type) => ({
        value: type,
        label: TYPE_LABELS[type] ?? prettify(type),
      })),
    ];
  }, [transactions]);

  const setFilter = (key) => (value) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setPage(0);
  };

  const handleSearchChange = (value) => {
    setSearch(value);
    setPage(0);
  };

  const handleSort = (by) => {
    setSort((prev) => ({
      by,
      order: prev.by === by && prev.order === "asc" ? "desc" : "asc",
    }));
    setPage(0);
  };

  const getTransactionDate = (t) =>
    t.occurredAt || t.date || t.createdAt || t.created_at || null;

  const getAccountInfo = (account) => {
    if (!account) return [];
    if (typeof account === "object") {
      return [account.id, account.name, account.walletId, account.accountId]
        .filter((v) => v != null)
        .map(String);
    }
    return [String(account)];
  };

  const transactionHasWallet = (transaction, walletId) => {
    if (walletId === "All") return true;

    const wallet = wallets.find((w) => String(w.id) === String(walletId));

    const possibleValues = [
      ...getAccountInfo(transaction.source),
      ...getAccountInfo(transaction.destination),
      ...getAccountInfo(transaction.sourceAccount),
      ...getAccountInfo(transaction.destinationAccount),
      transaction.sourceWalletId,
      transaction.destinationWalletId,
      transaction.walletId,
      transaction.wallet,
    ]
      .filter((v) => v != null)
      .map(String);

    return (
      possibleValues.includes(String(walletId)) ||
      possibleValues.includes(`wallet:${walletId}`) ||
      (wallet && possibleValues.includes(String(wallet.name)))
    );
  };

  const filtered = useMemo(() => {
    const now = new Date();
    let startDate = null;

    if (filters.range === "7d") {
      startDate = new Date(now);
      startDate.setDate(now.getDate() - 7);
    } else if (filters.range === "30d") {
      startDate = new Date(now);
      startDate.setDate(now.getDate() - 30);
    } else if (filters.range === "90d") {
      startDate = new Date(now);
      startDate.setDate(now.getDate() - 90);
    }

    const searchTerm = search.trim().toLowerCase();

    const result = transactions.filter((t) => {
      const searchableFields = [
        t.id,
        t.reference,
        t.description,
        t.desc,
        t.merchant,
        t.actor,
        t.source?.name,
        t.destination?.name,
        t.sourceAccount?.name,
        t.destinationAccount?.name,
      ];

      const matchesSearch =
        !searchTerm ||
        searchableFields.some((value) =>
          String(value ?? "")
            .toLowerCase()
            .includes(searchTerm),
        );

      const matchesStatus =
        filters.status === "All" ||
        String(t.status ?? "").toLowerCase() === filters.status.toLowerCase();

      const matchesType =
        filters.type === "All" ||
        String(t.type ?? "").toLowerCase() === filters.type.toLowerCase();

      const matchesWallet = transactionHasWallet(t, filters.wallet);

      let matchesDate = true;
      if (startDate) {
        const transactionDate = getTransactionDate(t);
        const parsedDate = transactionDate ? new Date(transactionDate) : null;
        matchesDate =
          parsedDate &&
          !Number.isNaN(parsedDate.getTime()) &&
          parsedDate >= startDate &&
          parsedDate <= now;
      }

      return (
        matchesSearch &&
        matchesStatus &&
        matchesType &&
        matchesWallet &&
        matchesDate
      );
    });

    const direction = sort.order === "asc" ? 1 : -1;

    const getSortValue = (t) => {
      if (sort.by === "amount") return Math.abs(Number(t.amount) || 0);
      if (sort.by === "date") {
        const date = getTransactionDate(t);
        return date ? new Date(date).getTime() : 0;
      }
      return t[sort.by] ?? "";
    };

    result.sort((a, b) => {
      const valueA = getSortValue(a);
      const valueB = getSortValue(b);

      if (typeof valueA === "number" && typeof valueB === "number") {
        return (valueA - valueB) * direction;
      }

      return (
        String(valueA).localeCompare(String(valueB), undefined, {
          numeric: true,
          sensitivity: "base",
        }) * direction
      );
    });

    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transactions, search, filters, sort, wallets]);

  const pageCount = Math.ceil(filtered.length / rowsPerPage);

  useEffect(() => {
    if (pageCount > 0 && page >= pageCount) {
      setPage(pageCount - 1);
    } else if (pageCount === 0 && page !== 0) {
      setPage(0);
    }
  }, [page, pageCount]);

  const pageRows = useMemo(
    () => filtered.slice(page * rowsPerPage, (page + 1) * rowsPerPage),
    [filtered, page, rowsPerPage],
  );

  const selected = useMemo(
    () => transactions.find((t) => t.id === selectedId),
    [transactions, selectedId],
  );

  const columns = [
    {
      label: "Reference",
      sortKey: "id",
      sx: { fontWeight: 600, color: "primary.main" },
      key: "id",
    },
    {
      label: "Description",
      render: (t) => <TwoLine title={t.description ?? t.desc ?? "—"} />,
    },
    {
      label: "Type",
      render: (t) => (
        <Chip
          size="small"
          label={
            t.type
              ? (TYPE_LABELS[String(t.type).toLowerCase()] ?? prettify(t.type))
              : "—"
          }
          variant="outlined"
          sx={{ borderRadius: "8px" }}
        />
      ),
    },
    {
      label: "Method",
      render: (t) => (
        <Chip
          size="small"
          label={
            PAYMENT_METHOD_LABELS[t.paymentMethod] ?? t.paymentMethod ?? "—"
          }
          color={t.paymentMethod === "CASH" ? "warning" : "default"}
          variant={t.paymentMethod === "CASH" ? "filled" : "outlined"}
          sx={{ borderRadius: "8px" }}
        />
      ),
    },
    {
      label: "Source",
      render: (t) => t.source?.name ?? t.sourceAccount?.name ?? "—",
    },
    {
      label: "Destination",
      render: (t) => t.destination?.name ?? t.destinationAccount?.name ?? "—",
    },
    {
      label: "Date",
      sortKey: "date",
      render: (t) => {
        const date = getTransactionDate(t);
        return date ? formatDate(date) : "—";
      },
    },
    {
      label: "Status",
      render: (t) => <StatusChip status={t.status} />,
    },
    {
      label: "Amount",
      sortKey: "amount",
      align: "right",
      render: (t) => <Amount value={t.amount} />,
    },
  ];

  return (
    <Stagger>
      <Panel title={title} subtitle={subtitle} action={action}>
        <Box
          sx={{
            display: "flex",
            flexWrap: "wrap",
            gap: 1.5,
            mb: 2.5,
            alignItems: "center",
          }}
        >
          <SearchField
            value={search}
            onChange={handleSearchChange}
            placeholder="Search reference, description, merchant..."
          />

          <Filter
            label="Status"
            width={130}
            value={filters.status}
            onChange={setFilter("status")}
            options={statusOptions}
          />

          <Filter
            label="Type"
            width={135}
            value={filters.type}
            onChange={setFilter("type")}
            options={typeOptions}
          />

          <Filter
            label="Wallet"
            width={185}
            value={filters.wallet}
            onChange={setFilter("wallet")}
            options={[
              { value: "All", label: "All Wallets" },
              ...wallets.map((w) => ({
                value: String(w.id),
                label: w.name,
              })),
            ]}
          />

          <Filter
            label="Date Range"
            width={145}
            value={filters.range}
            onChange={setFilter("range")}
            options={[
              { value: "7d", label: "Last 7 days" },
              { value: "30d", label: "Last 30 days" },
              { value: "90d", label: "Last 90 days" },
              { value: "all", label: "All Time" },
            ]}
          />

          <Button
            size="small"
            variant="outlined"
            onClick={() => {
              setSearch("");
              setFilters({
                status: "All",
                type: "All",
                wallet: "All",
                range: "30d",
              });
              setSort({ by: "id", order: "desc" });
              setPage(0);
            }}
          >
            Clear Filters
          </Button>
        </Box>

        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          Showing {filtered.length} of {transactions.length} transactions
        </Typography>

        {filtered.length === 0 ? (
          <EmptyState />
        ) : (
          <>
            <DataTable
              columns={columns}
              rows={pageRows}
              minWidth={780}
              onRowClick={(t) => setSelectedId(t.id)}
              sort={sort}
              onSort={handleSort}
            />

            <TablePagination
              component="div"
              count={filtered.length}
              page={page}
              onPageChange={(_, p) => setPage(p)}
              rowsPerPage={rowsPerPage}
              onRowsPerPageChange={(e) => {
                setRowsPerPage(parseInt(e.target.value, 10));
                setPage(0);
              }}
              rowsPerPageOptions={[6, 12, 25]}
            />
          </>
        )}
      </Panel>

      <TransactionDetailsDrawer
        selected={selected}
        onClose={() => setSelectedId(null)}
      />
    </Stagger>
  );
}

export default TransactionTable;
