import test from "node:test";
import assert from "node:assert/strict";
import { selectBudgetTransactions, summarizeBudgetTransactions } from "../src/budgetDetails.js";

const budget = { category: { id: 7, name: "Alimentação" }, year: 2026, month: 12 };
const row = { id: 1, category_id: 7, category: "Alimentação", day: "2026-12-01", value: -100, is_budget_eligible: true };

test("details select category ID and period from the full list, preserving compensating entries", () => {
  const items = [
    row,
    { ...row, id: 2, day: "2026-12-05", value: 30 },
    { ...row, id: 3, day: "2026-12-05", value: -0.2 },
    { ...row, id: 4, category_id: 8 }, // Identical label, different category.
    { ...row, id: 5, day: "2026-11-30" },
    { ...row, id: 6, day: "2025-12-01" },
    { ...row, id: 7, is_budget_eligible: false }, // Backend excludes third-party/projected/special/foreign-person rows.
    { ...row, id: 8, is_budget_eligible: undefined }, // Do not guess eligibility from a name.
  ];
  const snapshot = structuredClone(items);
  const selected = selectBudgetTransactions(items, budget);
  assert.deepEqual(selected.map((item) => item.id), [3, 2, 1]);
  assert.deepEqual(summarizeBudgetTransactions(selected), { count: 3, expenses: 100.2, reimbursements: 30, actual: 70.2 });
  assert.deepEqual(items, snapshot);
});

test("consumption remains exact in cents, can be negative, and empty budgets are zero", () => {
  assert.deepEqual(summarizeBudgetTransactions([{ value: -0.1 }, { value: -0.2 }]), {
    count: 2, expenses: 0.3, reimbursements: 0, actual: 0.3,
  });
  assert.equal(summarizeBudgetTransactions([{ value: -50 }, { value: 200 }]).actual, -150);
  assert.deepEqual(summarizeBudgetTransactions(selectBudgetTransactions([], budget)), {
    count: 0, expenses: 0, reimbursements: 0, actual: 0,
  });
  assert.deepEqual(selectBudgetTransactions([row], null), []);
});

test("details use refreshed records after create/edit/delete/realize without retaining a stale selection", () => {
  let items = [row];
  assert.equal(summarizeBudgetTransactions(selectBudgetTransactions(items, budget)).actual, 100);
  items = [...items, { ...row, id: 2, value: 20 }];
  assert.equal(summarizeBudgetTransactions(selectBudgetTransactions(items, budget)).actual, 80);
  items = items.map((item) => item.id === 1 ? { ...item, value: -50 } : item);
  assert.equal(summarizeBudgetTransactions(selectBudgetTransactions(items, budget)).actual, 30);
  items = items.filter((item) => item.id !== 1);
  assert.equal(summarizeBudgetTransactions(selectBudgetTransactions(items, budget)).actual, -20);
  items = [...items, { ...row, id: 3, value: -5, is_budget_eligible: false }];
  assert.equal(summarizeBudgetTransactions(selectBudgetTransactions(items, budget)).actual, -20);
  items = items.map((item) => item.id === 3 ? { ...item, is_budget_eligible: true } : item);
  assert.equal(summarizeBudgetTransactions(selectBudgetTransactions(items, budget)).actual, -15);
});
