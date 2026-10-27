import { fail, type ServiceResult } from "@/modules/shared/result";

const UF_CODES: Record<string, string> = {
  "11": "RO", "12": "AC", "13": "AM", "14": "RR", "15": "PA", "16": "AP", "17": "TO",
  "21": "MA", "22": "PI", "23": "CE", "24": "RN", "25": "PB", "26": "PE", "27": "AL", "28": "SE", "29": "BA",
  "31": "MG", "32": "ES", "33": "RJ", "35": "SP", "41": "PR", "42": "SC", "43": "RS",
  "50": "MS", "51": "MT", "52": "GO", "53": "DF",
};

export interface NfeKey {
  key: string;
  uf: string;
  cnpj: string;
  model: string;
  number: number;
  /** YYYY-MM */
  issueMonth: string;
}

const NFE_KEY_ERROR = "Chave inválida. Confira os 44 números.";

function checkDigit(first43: string): number {
  let sum = 0;
  let weight = 2;
  for (let i = first43.length - 1; i >= 0; i--) {
    sum += Number(first43[i]) * weight;
    weight = weight === 9 ? 2 : weight + 1;
  }
  const rest = sum % 11;
  return rest < 2 ? 0 : 11 - rest;
}

/** Valida e decompõe a chave de acesso (44 dígitos ou URL de QR da NFC-e). Não consulta a SEFAZ. */
export function parseNfeKey(input: string): ServiceResult<NfeKey> {
  const text = input.trim();
  const fromQr = /[?&]p=(\d{44})(?!\d)/i.exec(text);
  const digits = fromQr ? fromQr[1] : /^[\d\s.]+$/.test(text) ? text.replace(/\D/g, "") : "";
  if (digits.length !== 44) return fail(NFE_KEY_ERROR);

  const uf = UF_CODES[digits.slice(0, 2)];
  const month = Number(digits.slice(4, 6));
  if (!uf || month < 1 || month > 12) return fail(NFE_KEY_ERROR);
  if (checkDigit(digits.slice(0, 43)) !== Number(digits[43])) return fail(NFE_KEY_ERROR);

  return {
    ok: true,
    data: {
      key: digits,
      uf,
      cnpj: digits.slice(6, 20),
      model: digits.slice(20, 22),
      number: Number(digits.slice(25, 34)),
      issueMonth: `20${digits.slice(2, 4)}-${digits.slice(4, 6)}`,
    },
  };
}

/** Mantém o dia já escolhido se ele estiver no mês da nota; senão usa o dia 1 do mês da nota. */
export function dateForNfeMonth(current: string, issueMonth: string): string {
  return current.startsWith(`${issueMonth}-`) ? current : `${issueMonth}-01`;
}

/** Troca a chave "NF-e <44 dígitos>" que já está nas observações pela nova; o resto do texto fica. */
export function notesWithNfeKey(current: string, key: string): string {
  const kept = current.split(" · ").map((part) => part.trim()).filter((part) => part && !/^NF-e \d{44}$/.test(part));
  return [...kept, `NF-e ${key}`].join(" · ");
}
