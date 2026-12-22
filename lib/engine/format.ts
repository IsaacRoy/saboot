export const rupees = (n: number) => `${n < 0 ? "−" : ""}₹${Math.abs(Math.round(n)).toLocaleString("en-IN")}`;
export const percent = (n: number, digits = 0) => `${(n * 100).toFixed(digits)}%`;
export const oneIn = (p: number) => `1 in ${Math.max(1, Math.round(1 / p)).toLocaleString("en-IN")}`;
export const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
export const dateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" });
export const count = (n: number) => n.toLocaleString("en-IN");
