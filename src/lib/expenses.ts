import type { ExpenseStatus } from "@prisma/client";

/** Catégories proposées dans le formulaire. La liste est volontairement courte. */
export const CATEGORIES = ["Transport", "Repas", "Hébergement", "Fournitures", "Client et réception", "Abonnement ou logiciel", "Autre"] as const;

export const CURRENCIES = [
  { code: "MUR", label: "Rs · roupies" },
  { code: "EUR", label: "€ · euros" },
  { code: "USD", label: "$ · dollars" },
] as const;

/** La Finance (CFO) et les administrateurs voient toutes les notes de frais et marquent les remboursements. */
export const isFinance = (user: { role: string; finance: boolean }) => user.finance || user.role === "ADMIN";

export function formatAmount(amount: unknown, currency: string) {
  const n = Number(amount).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  // Espaces insécables : le montant ne se coupe jamais en deux lignes.
  if (currency === "MUR") return `Rs\u00a0${n}`;
  if (currency === "EUR") return `${n}\u00a0€`;
  if (currency === "USD") return `${n}\u00a0$`;
  return `${n}\u00a0${currency}`;
}

/** Total d'une liste, devise par devise : « Rs 1 200,00 + 45,00 € ». */
export function formatTotal(rows: { amount: unknown; currency: string }[]) {
  const sums = new Map<string, number>();
  for (const r of rows) sums.set(r.currency, (sums.get(r.currency) ?? 0) + Number(r.amount));
  return sums.size ? [...sums].map(([currency, sum]) => formatAmount(sum, currency)).join(" + ") : formatAmount(0, "MUR");
}

export const EXPENSE_STATUS: Record<ExpenseStatus, { label: string; badge: string }> = {
  EN_ATTENTE: { label: "En attente", badge: "badge-amber" },
  VALIDEE: { label: "Validée · à rembourser", badge: "badge-blue" },
  REMBOURSEE: { label: "Remboursée", badge: "badge-green" },
  REFUSEE: { label: "Refusée", badge: "badge-red" },
  ANNULEE: { label: "Annulée", badge: "badge-gray" },
};
