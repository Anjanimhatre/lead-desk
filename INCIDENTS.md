# Incidents

I used AI tools to find and write these fixes. Tests are in `test/incidents.test.js` and run with `npm test`.

## 1. Late-night leads missing from the summary
- How I found it: Checked the date window in `server/lib/digest.js`. The end had `+05:30` but the start did not. Test 1 failed because a lead received just after midnight IST was not counted.
- Cause: Lambda's clock is UTC, even in Mumbai (the README says IST, which is wrong). The window started at 00:00 UTC, which is 05:30 IST, so leads from 00:00 to 05:30 IST were skipped.
- Fix: Added `+05:30` to the window start.
- Test: `1: digest includes a lead received just after midnight IST`

## 2. "Leads today" drops to zero
- How I found it: Checked `GET /api/stats` in `server/app.js`. The counter was a variable in memory. Test 2 failed because leads already in the database were not counted.
- Cause: Lambda runs several copies of the API. Each had its own counter, which was lost when the copy shut down. The day also changed at UTC midnight, not IST midnight.
- Fix: Count today's leads in the database, starting from IST midnight (`server/lib/time.js`).
- Test: `2: leads today is read from shared data, using the IST day`

## 3. Leads list takes several seconds
- How I found it: Checked `GET /api/leads` and saw database queries inside a loop. Test 3 failed because the number of queries grew with the number of leads.
- Cause: One extra query per lead for the note count, and one per assigned lead for the owner, each a network round trip of about 10 ms. A simulation with 400 leads took 669 queries and 6.9 s.
- Fix: One query with a join and a count subquery, plus an index on `notes.lead_id` (`005_leads_indexes.sql`).
- Test: `3: listing leads does not run extra queries per lead`

## 4. Sales manager sees Accounts leads
- How I found it: Checked `server/lib/access.js` and the routes that read a lead. Test 4 failed.
- Cause: Managers had the same access as admins. Opening a lead or adding a note by ID did not check access at all.
- Fix: Managers are limited to their team. The list, detail and note routes use the same rule, and other leads return 404.
- Test: `4: a manager only reaches leads of their own team`

## 5. Notes empty after the migration
- How I found it: Read `server/migrations/003_notes_content.sql`. Test 5 failed because an old note had no content after migrating.
- Cause: The update used `WHERE content IS NOT NULL`. The new column was empty, so no rows were copied. The text was still in `body`.
- Fix: New migration `004_backfill_notes_content.sql` copies `body` into empty `content`. I did not edit `003`, because it has already run in production and would not run again.
- Test: `5: notes written before the content column keep their text`

## 6. Duplicate thank-you emails and leads
- How I found it: Checked `POST /api/leads` and the database schema. The form sent a `submission_id`, but the server never checked it. Test 6 failed.
- Cause: Nothing stopped a repeated submission. The email was also sent before the lead was saved, and the Send button stayed clickable while sending.
- Fix: Migration `005` adds a unique index on `submission_id`. The server saves first and emails only for a new lead. A repeat returns the first lead's ID. The button is disabled while sending. Existing duplicate leads are kept, with the repeated ID cleared so the index can be created.
- Test: `6: a double tap creates one lead and one email` (covers the server, not the button)

## Other change
- `npm test` failed on newer Node versions, so I updated the test command in `package.json`.

## Known issues
- The digest endpoint needs no login and returns lead names and emails.
- `x-user-id` can be forged, so it is not real authentication.
- If the thank-you email fails, the lead is saved but the email is not retried.