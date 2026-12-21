import { SOURCE_OPTIONS, transactionType } from "../pages/Employee/components/ledgerMeta.js";

const ZONE = "Asia/Dhaka";
const isoDay = (value) => new Date(value).toLocaleDateString("en-CA", { timeZone: ZONE }); // 2026-12-31
const longDay = (value) =>
  new Date(value).toLocaleDateString("en-GB", { timeZone: ZONE, day: "numeric", month: "short", year: "numeric" });
const stamp = () => new Date().toLocaleString("en-GB", { timeZone: ZONE, dateStyle: "medium", timeStyle: "short" });
const money = (value) =>
  Number(value || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const method = (value) => String(value || "").replace(/_/g, " ");
const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// One readable line per active filter, printed on the statement
export function describeFilters(filters, categories = []) {
  const lines = [];
  if (filters.q) lines.push(`Search: "${filters.q}"`);
  if (filters.from || filters.to) lines.push(`Dates: ${filters.from || "the beginning"} to ${filters.to || "today"}`);
  if (filters.minAmount || filters.maxAmount) lines.push(`Amount: ${filters.minAmount || 0} to ${filters.maxAmount || "any"}`);
  if (filters.direction) lines.push(filters.direction === "IN" ? "Money in only" : "Money out only");
  if (filters.status) lines.push(`Status: ${filters.status}`);
  if (filters.method) lines.push(`Method: ${filters.method}`);
  if (filters.categoryId) {
    const name =
      filters.categoryId === "none"
        ? "Uncategorized"
        : categories.find((category) => category.id === filters.categoryId)?.name || "selected category";
    lines.push(`Category: ${name}`);
  }
  if (filters.source) {
    lines.push(`Type: ${SOURCE_OPTIONS.find((option) => option.value === filters.source)?.label || filters.source}`);
  }
  return lines;
}

/* ───────── CSV ───────── */

// Quotes a cell. A leading = + - @ would run as a spreadsheet formula, so it gets a ' in front.
const csvCell = (value) => {
  const text = String(value ?? "");
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function downloadCsv(data, { team = false } = {}) {
  const head = [
    "Date",
    "Reference",
    "Details",
    ...(team ? ["Member", "Department"] : []),
    "Category",
    "Type",
    "Method",
    "Status",
    "Direction",
    "Amount (BDT)",
  ];
  const rows = data.items.map((entry) => [
    isoDay(entry.occurredAt),
    entry.reference,
    entry.description || "",
    ...(team ? [entry.user?.name || "", entry.user?.department?.name || ""] : []),
    entry.category?.name || "",
    transactionType(entry),
    method(entry.paymentMethod),
    entry.status,
    entry.direction,
    Number(entry.amount).toFixed(2),
  ]);
  const text = [head, ...rows].map((cells) => cells.map(csvCell).join(",")).join("\r\n");
  const blob = new Blob(["\ufeff" + text], { type: "text/csv;charset=utf-8" }); // BOM so Excel reads UTF-8
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `ledger-${team ? "team-" : ""}${isoDay(new Date())}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/* ───────── Printable billing copy ───────── */

const statementHtml = (data, { team, ownerLabel, filterLines }) => {
  const rows = data.items
    .map(
      (entry) => `
      <tr>
        <td>${esc(longDay(entry.occurredAt))}</td>
        <td>${esc(entry.description || "Transaction")}<div class="ref">Ref ${esc(entry.reference)}</div></td>
        ${team ? `<td>${esc(entry.user?.name || "")}<div class="ref">${esc(entry.user?.department?.name || "")}</div></td>` : ""}
        <td>${esc(entry.category?.name || "—")}</td>
        <td>${esc(method(entry.paymentMethod))}</td>
        <td>${esc(entry.status)}</td>
        <td class="num">${entry.direction === "IN" ? money(entry.amount) : ""}</td>
        <td class="num">${entry.direction === "OUT" ? money(entry.amount) : ""}</td>
      </tr>`,
    )
    .join("");
  const filters = filterLines.length
    ? filterLines.map((line) => `<span class="tag">${esc(line)}</span>`).join("")
    : '<span class="tag">All entries</span>';

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${team ? "Team statement" : "Account statement"}</title>
<style>
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  body { font-family: "Segoe UI", Arial, sans-serif; color: #2b2140; font-size: 12px; margin: 0; }
  .top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #7743db; padding-bottom: 10px; }
  .brand { font-size: 26px; font-weight: 700; color: #7743db; }
  .badge { display: inline-block; border: 1px solid #7743db; color: #7743db; border-radius: 4px; padding: 2px 8px; font-size: 11px; font-weight: 700; letter-spacing: .05em; }
  h1 { font-size: 18px; margin: 14px 0 2px; }
  .muted { color: #6b6080; }
  .tags { margin: 8px 0 12px; }
  .tag { display: inline-block; background: #f1ecfa; border-radius: 10px; padding: 2px 9px; margin: 0 6px 4px 0; font-size: 11px; }
  table { width: 100%; border-collapse: collapse; }
  thead { display: table-header-group; }
  th { text-align: left; background: #f1ecfa; padding: 7px 6px; font-size: 11px; }
  td { padding: 6px; border-bottom: 1px solid #e6def3; vertical-align: top; }
  tr { page-break-inside: avoid; }
  .num { text-align: right; white-space: nowrap; }
  .ref { color: #6b6080; font-size: 10px; }
  .totals { margin: 14px 0 0 auto; width: 280px; }
  .totals div { display: flex; justify-content: space-between; padding: 4px 0; }
  .totals .net { border-top: 2px solid #2b2140; font-weight: 700; font-size: 14px; margin-top: 4px; padding-top: 8px; }
  .foot { margin-top: 18px; font-size: 10px; color: #6b6080; }
</style>
</head>
<body>
  <div class="top">
    <div><div class="brand">EkPocket</div><div class="muted">${team ? "Team statement" : "Account statement"}</div></div>
    <div style="text-align:right"><span class="badge">BILLING COPY (DEMO)</span><div class="muted" style="margin-top:6px">Generated ${esc(stamp())}</div></div>
  </div>
  <h1>${esc(ownerLabel || "Statement")}</h1>
  <div class="tags">${filters}</div>
  <table>
    <thead>
      <tr>
        <th>Date</th><th>Details</th>${team ? "<th>Member</th>" : ""}<th>Category</th><th>Method</th><th>Status</th>
        <th class="num">Money in (BDT)</th><th class="num">Money out (BDT)</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="totals">
    <div><span>Total money in</span><span>${money(data.totals.in)}</span></div>
    <div><span>Total money out</span><span>${money(data.totals.out)}</span></div>
    <div class="net"><span>Net</span><span>${money(data.totals.net)}</span></div>
  </div>
  <div class="foot">
    ${data.items.length} entr${data.items.length === 1 ? "y" : "ies"} shown${data.truncated ? ` of ${data.total} (the list was cut at ${data.items.length})` : ""}.
    Totals count completed entries only. This is a computer-generated demonstration copy, not an official statement.
  </div>
</body>
</html>`;
};

// Prints through a hidden frame, so there is no pop-up for the browser to block
export function printStatement(data, options) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
  document.body.appendChild(frame);

  const doc = frame.contentWindow.document;
  doc.open();
  doc.write(statementHtml(data, options));
  doc.close();

  const cleanup = () => frame.remove();
  frame.contentWindow.onafterprint = cleanup;
  setTimeout(() => {
    frame.contentWindow.focus();
    frame.contentWindow.print();
    setTimeout(cleanup, 60_000);
  }, 300);
}