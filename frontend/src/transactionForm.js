export class TransactionFormValidationError extends Error {
  constructor(title, message) {
    super(message);
    this.name = "TransactionFormValidationError";
    this.title = title;
  }
}

export function parseTransactionAmount(input) {
  const raw = String(input ?? "").trim();
  if (!/^[+-]?\d+(?:[.,]\d{1,2})?$/.test(raw)) return null;

  const normalized = raw.replace(",", ".");
  const [whole, fraction = ""] = normalized.replace(/^[+-]/, "").split(".");
  const cents = Number(`${whole}${fraction.padEnd(2, "0")}`);
  const value = Number(normalized);
  if (!Number.isSafeInteger(cents) || !Number.isFinite(value)) return null;

  return value;
}

export function buildTransactionPayload(form, owner) {
  const value = parseTransactionAmount(form.value);
  if (value === null) {
    throw new TransactionFormValidationError(
      "Valor inválido",
      "Informe um valor numérico válido, utilizando ponto ou vírgula como separador decimal.",
    );
  }
  if (!form.event.trim() || !form.day) {
    throw new TransactionFormValidationError(
      "Campos obrigatórios",
      "Preencha o evento e a data da transação.",
    );
  }

  const payload = {
    ...form,
    value,
    repeat_count: form.repeat_count ? Number(form.repeat_count) : undefined,
  };

  if (form.splitEnabled) {
    const percent1 = Number(form.split_percent_1);
    const percent2 = Number(form.split_percent_2);
    if (!form.split_person_2.trim() || !Number.isFinite(percent1) || !Number.isFinite(percent2)
      || percent1 <= 0 || percent2 <= 0
      || Math.round((percent1 + percent2) * 100) / 100 !== 100) {
      throw new TransactionFormValidationError(
        "Divisão inválida",
        "Informe a segunda pessoa e percentuais que somem 100%.",
      );
    }
    payload.splits = [
      { person: form.split_person_1 || owner, percent: percent1 },
      { person: form.split_person_2, percent: percent2 },
    ];
    payload.person = "";
  }

  return payload;
}

export function transactionSubmissionError(error) {
  if (error instanceof TransactionFormValidationError) {
    return { title: error.title, text: error.message };
  }
  const message = error?.response?.data?.message;
  return {
    title: "Não foi possível cadastrar a transação",
    text: typeof message === "string" && message.trim()
      ? message
      : error?.response
        ? "O servidor não conseguiu cadastrar a transação. Tente novamente."
        : "Não foi possível comunicar com o servidor. Verifique sua conexão e tente novamente.",
  };
}
