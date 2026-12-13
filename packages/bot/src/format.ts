export function short(address: string, head = 4, tail = 4): string {
  if (!address) return "";
  if (address.length <= head + tail) return address;
  return `${address.slice(0, head)}…${address.slice(-tail)}`;
}

const SUBSCRIPT_DIGITS = ["₀", "₁", "₂", "₃", "₄", "₅", "₆", "₇", "₈", "₉"];

function toSubscript(value: number): string {
  return String(value)
    .split("")
    .map((d) => SUBSCRIPT_DIGITS[Number(d)] ?? d)
    .join("");
}

/** Tiny numbers with zero-run compression: 0.00002518 -> "0.0₄2518". */
function formatTiny(value: number): string {
  const sign = value < 0 ? "-" : "";
  const zeros = -Math.floor(Math.log10(Math.abs(value))) - 1;
  const scaled = Math.round(Math.abs(value) * 10 ** (zeros + 4));
  let sig = String(scaled).slice(0, 4).replace(/0+$/, "");
  if (!sig) sig = "0";
  return `${sign}0.0${toSubscript(zeros)}${sig}`;
}

/** Compact number: 12934932.8 -> "12.93M", 13294.9328 -> "13.29K", 13.2949 -> "13.29". */
export function fmtCompact(n: number): string {
  if (!Number.isFinite(n)) return "—";
  const abs = Math.abs(n);
  const scaled = (divisor: number, suffix: string) =>
    `${(n / divisor).toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: 0 })}${suffix}`;
  if (abs >= 1e9) return scaled(1e9, "B");
  if (abs >= 1e6) return scaled(1e6, "M");
  if (abs >= 1e3) return scaled(1e3, "K");
  if (abs === 0) return "0";
  if (abs < 0.0001) return formatTiny(n);
  if (abs >= 1) return n.toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: 0 });
  return Number(n.toPrecision(4)).toString();
}

export function fmtUsd(n: number): string {
  if (!Number.isFinite(n)) return "—";
  return `$${fmtCompact(n)}`;
}

/** Kept for backward compatibility; now renders compact. */
export function fmtNum(n: number, _maxDecimals = 4): string {
  return fmtCompact(n);
}

export function fmtPct(n: number, signed = true): string {
  if (!Number.isFinite(n)) return "—";
  return `${signed && n > 0 ? "+" : ""}${n.toFixed(2)}%`;
}

export function fmtAmount(human: number, symbol: string, _maxDecimals = 4): string {
  return `${fmtCompact(human)} ${symbol}`;
}

export function fmtSignatures(signatures: string[], dryRun: boolean): string {
  if (dryRun) return signatures.join("\n");
  return signatures.map((s) => short(s, 6, 6)).join("\n");
}
