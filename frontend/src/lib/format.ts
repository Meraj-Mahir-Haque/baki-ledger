const bdtNumber = new Intl.NumberFormat("en-BD", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export function formatBDT(amount: number): string {
  return `৳${bdtNumber.format(amount)}`;
}

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("en-BD", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(iso));
}