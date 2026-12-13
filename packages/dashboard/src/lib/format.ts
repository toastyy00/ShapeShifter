export function short(address: string, head = 4, tail = 4): string {
  if (!address) return "-";
  if (address.length <= head + tail) return address;
  return `${address.slice(0, head)}...${address.slice(-tail)}`;
}

/** Strip emoji and decorative glyphs from free-form activity text. */
export function stripEmoji(input: string): string {
  return input
    .replace(
      /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{2190}-\u{21FF}\u{25A0}-\u{25FF}\u{2022}\u{2026}\u{2713}\u{2714}\u{2716}\u{FE00}-\u{FE0F}]/gu,
      "",
    )
    .replace(/\s+/g, " ")
    .trim();
}

/** Remove truncated token/position addresses (e.g. "BVRF…EXRd" / "BVRF...EXRd"). */
export function cleanActivityMessage(input: string): string {
  const withoutAddresses = input
    .replace(/[1-9A-HJ-NP-Za-km-z]{4}(?:…|\.{3})[1-9A-HJ-NP-Za-km-z]{4}/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  return stripEmoji(withoutAddresses);
}

/** HH:MM:SS from a WIB timestamp string, falling back to the ISO value. */
export function timeHMS(tsWib: string, tsIso?: string): string {
  const match = tsWib?.match(/(\d{2}:\d{2}:\d{2})/);
  if (match) return match[1];
  if (tsIso) {
    const d = new Date(tsIso);
    if (!Number.isNaN(d.getTime())) return d.toTimeString().slice(0, 8);
  }
  return "";
}

/** Compact number: 12934932.8 -> "12.93M", 13294.9328 -> "13.29K", 13.2949 -> "13.29". */
export function compact(n: number): string {
  if (!Number.isFinite(n)) return "-";
  const abs = Math.abs(n);
  const scaled = (divisor: number, suffix: string) =>
    `${(n / divisor).toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: 0 })}${suffix}`;
  if (abs >= 1e9) return scaled(1e9, "B");
  if (abs >= 1e6) return scaled(1e6, "M");
  if (abs >= 1e3) return scaled(1e3, "K");
  if (abs === 0) return "0";
  if (abs < 0.0001) return tiny(n);
  if (abs >= 1) return n.toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: 0 });
  return Number(n.toPrecision(4)).toString();
}

const SUBSCRIPT_DIGITS = ["₀", "₁", "₂", "₃", "₄", "₅", "₆", "₇", "₈", "₉"];

function tiny(value: number): string {
  const sign = value < 0 ? "-" : "";
  const zeros = -Math.floor(Math.log10(Math.abs(value))) - 1;
  const scaled = Math.round(Math.abs(value) * 10 ** (zeros + 4));
  let sig = String(scaled).slice(0, 4).replace(/0+$/, "");
  if (!sig) sig = "0";
  const sub = String(zeros)
    .split("")
    .map((d) => SUBSCRIPT_DIGITS[Number(d)] ?? d)
    .join("");
  return `${sign}0.0${sub}${sig}`;
}

export function usd(n: number): string {
  if (!Number.isFinite(n)) return "-";
  return `$${compact(n)}`;
}

export function num(n: number, _maxDecimals = 4): string {
  return compact(n);
}

export function pct(n: number, signed = true): string {
  if (!Number.isFinite(n)) return "-";
  return `${signed && n > 0 ? "+" : ""}${n.toFixed(2)}%`;
}

/** SOL amount with up to 4 decimals: -0.007909 -> "-0.0079", 1.9266 -> "1.9266". */
export function solAmount(n: number): string {
  if (!Number.isFinite(n)) return "-";
  if (Math.abs(n) >= 1000) return compact(n);
  return n.toLocaleString("en-US", { maximumFractionDigits: 4, minimumFractionDigits: 0 });
}

export function amount(n: number, symbol: string): string {
  return `${compact(n)} ${symbol}`;
}
