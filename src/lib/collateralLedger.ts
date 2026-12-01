import type { CollateralPropertyDraft } from "./investorCollateral";

type AmountRow = Pick<CollateralPropertyDraft, "currency" | "estimated_value" | "existing_liens_total" | "proposed_pledge_amount">;

export function collateralCents(raw: string | number | null | undefined): bigint | null {
  const text = String(raw ?? "").replace(/,/g, "").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(text) || Number(text) > 999999999999) return null;
  const [units, fraction = ""] = text.split(".");
  return BigInt(units) * 100n + BigInt(fraction.padEnd(2, "0"));
}

export function displayCollateralAmount(cents: bigint | null): string {
  if (cents == null) return "—";
  const units = (cents / 100n).toLocaleString("en-US");
  const fraction = cents % 100n;
  return fraction === 0n ? units : units + "." + String(fraction).padStart(2, "0");
}

export function collateralPercentage(amount: bigint | null, value: bigint | null): string | null {
  if (amount == null || value == null || value === 0n) return null;
  // Round the final ratio to hundredths of a percent.
  const hundredths = (amount * 10000n + value / 2n) / value;
  const fraction = String(hundredths % 100n).padStart(2, "0").replace(/0+$/, "");
  return String(hundredths / 100n) + (fraction ? "." + fraction : "") + "%";
}

export function collateralNetEquity(row: AmountRow): bigint | null {
  const value = collateralCents(row.estimated_value), liens = collateralCents(row.existing_liens_total);
  if (value == null || liens == null) return null;
  return value > liens ? value - liens : 0n;
}

function completeTotal(values: Array<bigint | null>): bigint | null {
  let sum = 0n;
  for (const value of values) {
    if (value == null) return null;
    sum += value;
  }
  return sum;
}

export function collateralCurrencyTotals(rows: AmountRow[]) {
  const groups = new Map<string, AmountRow[]>();
  for (const row of rows) {
    const currency = row.currency.trim().toUpperCase();
    const group = groups.get(currency);
    if (group) group.push(row);
    else groups.set(currency, [row]);
  }
  return Array.from(groups, ([currency, items]) => {
    if (!/^[A-Z]{3}$/.test(currency)) return { currency, count: items.length, value: null, liens: null, pledge: null, equity: null, advance: null };
    const value = completeTotal(items.map(row => collateralCents(row.estimated_value)));
    const liens = completeTotal(items.map(row => collateralCents(row.existing_liens_total)));
    const pledge = completeTotal(items.map(row => collateralCents(row.proposed_pledge_amount)));
    const equity = completeTotal(items.map(collateralNetEquity));
    return { currency, count: items.length, value, liens, pledge, equity, advance: collateralPercentage(pledge, value) };
  });
}
