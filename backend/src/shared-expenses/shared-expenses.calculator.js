export function parsePaisa(value) {
  const text =
    typeof value === 'string'
      ? value.trim()
      : typeof value === 'number' && Number.isFinite(value)
        ? String(value)
        : '';
  const match = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(text);
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0'));
}

export const toPaisa = (value) => {
  if (value === null || value === undefined) return 0;
  const parsed = parsePaisa(value.toString());
  if (parsed === null) throw new TypeError('Invalid decimal money value');
  return parsed;
};

export const fromPaisa = (paisa) => Math.round(paisa) / 100;

export function equalShares(totalPaisa, userIds) {
  if (
    !Number.isSafeInteger(totalPaisa) ||
    totalPaisa < 0 ||
    userIds.length === 0 ||
    new Set(userIds).size !== userIds.length
  ) {
    throw new RangeError(
      'A non-negative total and distinct users are required',
    );
  }

  const orderedIds = [...userIds].sort();
  const baseShare = Math.floor(totalPaisa / orderedIds.length);
  let remainder = totalPaisa % orderedIds.length;

  return Object.fromEntries(
    orderedIds.map((id) => {
      const share = baseShare + (remainder > 0 ? 1 : 0);
      remainder -= remainder > 0 ? 1 : 0;
      return [id, share];
    }),
  );
}

export function netBalanceForPair({ entries, settlements, aId, bId }) {
  let net = 0;
  for (const entry of entries) {
    if (entry.status === 'cancelled') continue;
    const amount = toPaisa(entry.amount);
    if (entry.creditorId === aId && entry.debtorId === bId) net += amount;
    if (entry.creditorId === bId && entry.debtorId === aId) net -= amount;
  }

  for (const settlement of settlements) {
    const amount = toPaisa(settlement.amount);
    if (settlement.fromUserId === bId && settlement.toUserId === aId)
      net -= amount;
    if (settlement.fromUserId === aId && settlement.toUserId === bId)
      net += amount;
  }
  return net;
}
