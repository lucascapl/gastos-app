import test from "node:test";
import assert from "node:assert/strict";
import {
  parseTransactionAmount,
  buildTransactionPayload,
  transactionSubmissionError,
} from "../src/transactionForm.js";

const form = {
  value: "-79,99", event: "Compra fictícia", day: "2026-12-07",
  person: "", payment: "Credito", is_projected: false,
  automation_mode: "single", repeat_count: "", repeat_until: "", splitEnabled: false,
  split_person_1: "", split_person_2: "Outra pessoa", split_percent_1: "50", split_percent_2: "50",
};

test("parses signed amounts with either decimal separator without rounding or partial parsing", () => {
  for (const [input, expected] of [
    ["-79,99", -79.99], ["-79.99", -79.99], ["150,50", 150.5], ["150.50", 150.5],
    ["100", 100], ["-100", -100], ["+100,01", 100.01], ["  -0,01  ", -0.01],
    ["0", 0], ["0,00", 0], ["0001.20", 1.2],
  ]) assert.equal(parseTransactionAmount(input), expected, input);

  for (const input of ["", " ", null, "abc", "79,9.9", "-", "+", "1.000,00", "1,000.00",
    "1 00", "1e2", "Infinity", "NaN", "0x10", "12 reais", "1,", "1.234", "--10",
    "9007199254740991000", "1\n2"]) {
    assert.equal(parseTransactionAmount(input), null, String(input));
  }
});

test("both realized and projected payloads use the normalized amount and preserve automation/splits", () => {
  for (const is_projected of [false, true]) {
    for (const automation_mode of ["single", "installments", "recurring"]) {
      const input = { ...form, is_projected, automation_mode, repeat_count: "3", splitEnabled: true };
      const snapshot = structuredClone(input);
      const payload = buildTransactionPayload(input, "Dono");
      assert.equal(payload.value, -79.99);
      assert.equal(payload.repeat_count, 3);
      assert.equal(payload.automation_mode, automation_mode);
      assert.equal(payload.is_projected, is_projected);
      assert.equal(payload.person, "");
      assert.deepEqual(payload.splits, [{ person: "Dono", percent: 50 }, { person: "Outra pessoa", percent: 50 }]);
      assert.deepEqual(input, snapshot);
    }
  }
  assert.equal(buildTransactionPayload({ ...form, value: "0" }, "Dono").value, 0);
});

test("invalid amounts, required fields and malformed splits fail before submission", () => {
  for (const patch of [
    { value: "" }, { value: "79,9.9" }, { event: "   " }, { day: "" },
    { splitEnabled: true, split_person_2: "" },
    { splitEnabled: true, split_percent_1: "abc" },
    { splitEnabled: true, split_percent_1: "70" },
  ]) {
    assert.throws(() => buildTransactionPayload({ ...form, ...patch }, "Dono"), { name: "TransactionFormValidationError" });
  }
});

test("submission errors show validation/API messages and friendly communication fallbacks", () => {
  let validationError;
  try { buildTransactionPayload({ ...form, value: "-" }, "Dono"); } catch (error) { validationError = error; }
  assert.equal(transactionSubmissionError(validationError).title, "Valor inválido");
  assert.equal(transactionSubmissionError({ response: { data: { message: "Data inválida." } } }).text, "Data inválida.");
  for (const message of [null, "", {}, ["Internal error"]]) {
    assert.match(transactionSubmissionError({ response: { data: { message } } }).text, /tente novamente/i);
  }
  assert.match(transactionSubmissionError(new Error("Network Error")).text, /conexão/);
});
