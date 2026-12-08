export const norm = (value) => String(value || "").trim().toLowerCase();

export function buildDebitReceivables(items, owner) {
  const balances = new Map();
  const normalizedOwner = norm(owner);

  for (const item of items) {
    if (item.is_projected || item.is_deleted) continue;
    if (norm(item.payment) !== "debito" || item.tx_type === "reembolso_credito") continue;
    if (!norm(item.person) || norm(item.person) === normalizedOwner) continue;

    const value = Number(item.value || 0);
    if (!Number.isFinite(value)) continue;
    const cents = Math.round(value * 100);
    balances.set(item.person, (balances.get(item.person) || 0) + cents);
  }

  const pending = [...balances.entries()]
    .filter(([, cents]) => cents < 0)
    .map(([person, cents]) => [person, -cents])
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR"));

  return {
    rows: pending.map(([person, cents]) => [person, cents / 100]),
    total: pending.reduce((sum, [, cents]) => sum + cents, 0) / 100,
  };
}
