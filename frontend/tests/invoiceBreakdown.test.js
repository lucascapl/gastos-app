import test from "node:test";
import assert from "node:assert/strict";
import { buildDebitReceivables } from "../src/invoiceBreakdown.js";

const debit = { person: "Ana", payment: "Debito", value: -100, tx_type: "normal", is_projected: false };

test("debit receivables exclude the owner using the existing trimmed case-insensitive comparison", () => {
  const result = buildDebitReceivables([
    { ...debit, person: " Dono " },
    { ...debit, person: "DONO" },
    { ...debit, person: null },
    { ...debit, person: "" },
    { ...debit, person: "Ana", payment: " DEBITO " },
  ], " dono ");
  assert.deepEqual(result, { rows: [["Ana", 100]], total: 100 });
});

test("expenses and normal incoming debit entries accumulate per person until fully repaid", () => {
  const items = [debit];
  assert.deepEqual(buildDebitReceivables(items, "Dono"), { rows: [["Ana", 100]], total: 100 });
  items.push({ ...debit, value: -50 });
  assert.equal(buildDebitReceivables(items, "Dono").total, 150);
  items.push({ ...debit, value: 40 });
  assert.equal(buildDebitReceivables(items, "Dono").total, 110);
  items.push({ ...debit, value: 110 });
  assert.deepEqual(buildDebitReceivables(items, "Dono"), { rows: [], total: 0 });
});

test("each person has an independent balance and overpayments never offset someone else's debt", () => {
  assert.deepEqual(buildDebitReceivables([
    debit,
    { ...debit, value: 150 },
    { ...debit, person: "Bruno", value: -80 },
    { ...debit, person: "Carla", value: -200 },
    { ...debit, person: "Carla", value: 30 },
  ], "Dono"), { rows: [["Carla", 170], ["Bruno", 80]], total: 250 });
});

test("credit, other payments, projected and deleted entries are excluded", () => {
  assert.deepEqual(buildDebitReceivables([
    debit,
    { ...debit, payment: "Credito", value: -900 },
    { ...debit, payment: "Pix", value: -800 },
    { ...debit, payment: "", value: -700 },
    { ...debit, is_projected: true, value: -600 },
    { ...debit, is_deleted: true, value: -500 },
    { ...debit, is_deleted: true, value: 100 },
  ], "Dono"), { rows: [["Ana", 100]], total: 100 });
});

test("credit reimbursements never reduce debit debt, including when marked with debit payment", () => {
  assert.deepEqual(buildDebitReceivables([
    debit,
    { ...debit, value: 1000, tx_type: "reembolso_credito" },
    { ...debit, value: 1000, tx_type: "reembolso_debito", payment: "Pix" },
    { ...debit, value: 1000, tx_type: "reembolso_debito", payment: "Credito" },
    { ...debit, value: 40, tx_type: "reembolso_debito" },
  ], "Dono"), { rows: [["Ana", 60]], total: 60 });
});

test("historical debt is compensated across months and banks, without reading credit filter metadata", () => {
  const items = [
    { ...debit, day: "2025-01-10", bank: "Old bank", category: "Old category" },
    { ...debit, value: 40, day: "2026-12-07", bank: "New bank", category: "New category" },
  ];
  const snapshot = structuredClone(items);
  assert.deepEqual(buildDebitReceivables(items, "Dono"), { rows: [["Ana", 60]], total: 60 });
  assert.deepEqual(items, snapshot);
});

test("edits, deletions and realization are reflected when updated records arrive", () => {
  let items = [debit, { ...debit, id: 2, value: 40 }, { ...debit, id: 3, person: "Bruno", is_projected: true }];
  assert.equal(buildDebitReceivables(items, "Dono").total, 60);
  items = items.map((item) => item.id === 2 ? { ...item, value: 60 } : item);
  assert.equal(buildDebitReceivables(items, "Dono").total, 40);
  items = items.filter((item) => item.id !== 2);
  assert.equal(buildDebitReceivables(items, "Dono").total, 100);
  items = items.map((item) => item.id === 3 ? { ...item, is_projected: false } : item);
  assert.deepEqual(buildDebitReceivables(items, "Dono"), { rows: [["Ana", 100], ["Bruno", 100]], total: 200 });
});

test("cent arithmetic removes fully repaid debt and empty or positive balances", () => {
  assert.deepEqual(buildDebitReceivables([
    { ...debit, value: -0.1 }, { ...debit, value: -0.2 }, { ...debit, value: 0.3 },
    { ...debit, person: "Bruno", value: 20 }, { ...debit, person: "Carla", value: 0 },
  ], "Dono"), { rows: [], total: 0 });
  assert.deepEqual(buildDebitReceivables([], "Dono"), { rows: [], total: 0 });
});
