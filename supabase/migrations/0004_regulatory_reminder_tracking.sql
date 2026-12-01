-- Tracks which reminder emails have gone out so the daily job doesn't repeat them.
-- reminder_notified_for: the next_due date whose "coming due" email was sent
-- overdue_notified_on:   last date an overdue email was sent (repeats weekly)
alter table regulatory_filings
  add column if not exists reminder_notified_for date,
  add column if not exists overdue_notified_on   date;
