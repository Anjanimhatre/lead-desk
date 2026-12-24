
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const SALES_HEAD = 'sales-head@leaddesk.example';

// Calculate the previous calendar day in IST.
export function digestWindow(now = new Date()) {
  const istNow = new Date(now.getTime() + IST_OFFSET_MS);
  const yesterday = new Date(istNow.getTime() - 24 * 60 * 60 * 1000);
  const ymd = yesterday.toISOString().slice(0, 10);

  const [year, month, day] = ymd.split('-').map(Number);

  const startMs =
    Date.UTC(year, month - 1, day) - IST_OFFSET_MS;

  const endMs = startMs + 24 * 60 * 60 * 1000;

  return {
    ymd,
    start: new Date(startMs),
    end: new Date(endMs),
  };
}

export async function runDigest(db, mailer, now = new Date()) {
  const { ymd, start, end } = digestWindow(now);

  const leads = db
    .prepare(`
      SELECT id, name, email, team, created_at
      FROM leads
      WHERE created_at >= ? AND created_at < ?
      ORDER BY created_at
    `)
    .all(start.toISOString(), end.toISOString());

  const lines = leads.map(
    (lead) => `- ${lead.name} (${lead.email}), ${lead.team}`,
  );

  const body = leads.length
    ? `${leads.length} new leads on ${ymd}:\n${lines.join('\n')}`
    : `No new leads on ${ymd}.`;

  // Atomic claim: only one request can insert a digest for this date.
  const claim = db.prepare(`
    INSERT INTO digest_runs (digest_date, status)
    VALUES (?, 'processing')
    ON CONFLICT(digest_date) DO NOTHING
  `).run(ymd);

  if (Number(claim.changes) === 0) {
    return {
      date: ymd,
      count: leads.length,
      leads,
      duplicate: true,
    };
  }

  try {
    await mailer.send({
      to: SALES_HEAD,
      subject: `Lead summary for ${ymd}`,
      body,
    });

    db.prepare(`
      UPDATE digest_runs
      SET status = 'sent'
      WHERE digest_date = ?
    `).run(ymd);

    return {
      date: ymd,
      count: leads.length,
      leads,
      duplicate: false,
    };
  } catch (error) {
    // Mark the failed attempt for investigation.
    db.prepare(`
      UPDATE digest_runs
      SET status = 'failed'
      WHERE digest_date = ?
    `).run(ymd);

    throw error;
  }
}
