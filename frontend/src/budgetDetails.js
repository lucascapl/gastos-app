export function selectBudgetTransactions(items, budget) {
  if (!budget) return [];
  const categoryId = budget.category.id;
  const period = `${String(budget.year).padStart(4, "0")}-${String(budget.month).padStart(2, "0")}`;

  // Eligibility is computed by the backend using the same SQL predicates as summary.
  return items
    .filter((item) => item.is_budget_eligible === true
      && item.category_id === categoryId
      && item.day?.slice(0, 7) === period)
    .sort((a, b) => b.day.localeCompare(a.day) || b.id - a.id);
}

export function summarizeBudgetTransactions(items) {
  let expenseCents = 0;
  let incomeCents = 0;
  for (const item of items) {
    const cents = Math.round(Number(item.value) * 100);
    if (cents < 0) expenseCents -= cents;
    else incomeCents += cents;
  }
  return {
    count: items.length,
    expenses: expenseCents / 100,
    reimbursements: incomeCents / 100,
    actual: (expenseCents - incomeCents) / 100,
  };
}
