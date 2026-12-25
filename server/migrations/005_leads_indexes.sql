CREATE INDEX idx_notes_lead_id ON notes (lead_id);

-- Keep existing duplicate leads, but clear their repeated id so the unique index can be built.
UPDATE leads SET submission_id = NULL
WHERE submission_id IS NOT NULL
  AND id NOT IN (SELECT MIN(id) FROM leads WHERE submission_id IS NOT NULL GROUP BY submission_id);

CREATE UNIQUE INDEX idx_leads_submission_id ON leads (submission_id);