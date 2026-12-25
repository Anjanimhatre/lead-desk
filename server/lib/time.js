const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

// UTC instant at which the current day began in India.
export function startOfISTDay(now) {
  const ymd = new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
  return new Date(`${ymd}T00:00:00+05:30`);
}