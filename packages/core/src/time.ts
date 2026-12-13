const WIB_TIMEZONE = "Asia/Jakarta";

export function nowIso(): string {
  return new Date().toISOString();
}

/** Display timestamp in WIB (Asia/Jakarta), e.g. `2026-12-13 14:30:05 WIB`. */
export function wib(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: WIB_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}:${get("second")} WIB`;
}
