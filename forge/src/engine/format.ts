const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatCivil(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split("-").map(Number);
  if (!year || !month || !day) return iso;
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

export function formatWeekday(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split("-").map(Number);
  if (!year || !month || !day) return formatCivil(iso);
  const weekday = new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
  return `${weekday} ${day} ${MONTHS[month - 1]}`;
}

export function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const formatted = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hourCycle: "h12",
  }).format(date);
  return `${formatted} IST`;
}

export function listKeys(keys: string[]): string {
  const unique = [...new Set(keys)];
  if (unique.length === 0) return "the work in this version";
  if (unique.length <= 3) return unique.join(", ");
  return `${unique.slice(0, 3).join(", ")}, and ${unique.length - 3} more`;
}

export function listNames(names: string[]): string {
  const unique = [...new Set(names)];
  if (unique.length <= 1) return unique[0] ?? "";
  return `${unique.slice(0, -1).join(", ")} and ${unique[unique.length - 1]}`;
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function verdictLabel(verdict: "nogo" | "hold" | "clear"): string {
  if (verdict === "nogo") return "No-go";
  if (verdict === "hold") return "Hold";
  return "Clear";
}

export function effectLabel(effect: "nogo" | "hold" | "watch" | "support"): string {
  if (effect === "nogo") return "No-go";
  if (effect === "hold") return "Hold";
  if (effect === "watch") return "Watch";
  return "In your favor";
}
