const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export function digestWindow(now = new Date()) {
  // Convert current instant to the IST calendar date.
  const istNow = new Date(now.getTime() + IST_OFFSET_MS);

  // Yesterday's date in IST.
  const yesterday = new Date(istNow.getTime() - 24 * 60 * 60 * 1000);

  const ymd = yesterday.toISOString().slice(0, 10);

  // Parse the calendar date explicitly.
  const [year, month, day] = ymd.split('-').map(Number);

  // IST midnight converted to UTC.
  const startMs = Date.UTC(year, month - 1, day) - IST_OFFSET_MS;

  // Exclusive end: midnight at the beginning of the next IST day.
  const endMs = startMs + 24 * 60 * 60 * 1000;

  return {
    ymd,
    start: new Date(startMs),
    end: new Date(endMs),
  };
}