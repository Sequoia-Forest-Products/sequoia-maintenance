-- Regulatory Checklist: recurring permits, filings, certifications and payments with due dates.
-- Replaces the "Compliance Reporting Checklist" Google Sheet as the source of truth.
-- "Mark Filed" in the app logs the filing and rolls next_due / reminder_date forward by cadence,
-- keeping the same reminder lead time.

create table if not exists regulatory_filings (
  id                 text primary key,
  item               text not null,
  agency             text default '',
  cadence            text default 'Annual',
  next_due           date,
  reminder_date      date,
  permit_cert        text default '',
  website            text default '',
  notes              text default '',
  last_completed     date,
  last_completed_by  text default '',
  history            jsonb default '[]'::jsonb,
  created_at         timestamptz default now(),
  updated_at         timestamptz default now()
);

alter table regulatory_filings enable row level security;
drop policy if exists regulatory_filings_app_access on regulatory_filings;
create policy regulatory_filings_app_access on regulatory_filings
  for all to anon, authenticated using (true) with check (true);

-- Live updates across open browsers, like tasks / pm_register
do $$ begin
  alter publication supabase_realtime add table regulatory_filings;
exception when duplicate_object then null; when undefined_object then null; end $$;

-- Seed from the Compliance Reporting Checklist sheet (1HJOxBkJMZtPgdbPEps4-BmtvHPyxBWnUayezGcqaMew)
insert into regulatory_filings (id, item, agency, cadence, next_due, reminder_date, permit_cert, website, notes, last_completed) values
  ('RF1', 'Dip Tank Permit', 'Safety by George — pesticide applicators permit', 'Annual', '2026-06-05', '2026-05-06', '', '', 'Website: Safety by George', null),
  ('RF2', 'Stormwater Industrial General Permit', 'California Water Board', 'Annual', '2026-07-15', '2026-06-15', '', 'https://smarts.waterboards.ca.gov/', '', null),
  ('RF3', 'Lease Payment', 'Martin Family', 'Annual', '2026-12-15', '2026-11-15', '', '', '', null),
  ('RF4', 'Scales Certification', 'California Weights and Measures', 'Annual', '2026-12-31', '2026-12-01', '', '', '', null),
  ('RF5', 'Hazardous Material Business Plan', 'CUPA/CERS — Cal Environmental Reporting', 'Annual', '2027-03-01', '2027-01-30', '', 'https://cers.calepa.ca.gov/', '', null),
  ('RF6', 'Toxic Substances — Annual Electronic Verification Questionnaire (eVQ)', 'DTSC — Cal Department of Toxic Substances Control', 'Annual', '2027-03-31', '2027-03-01', '', 'https://www.dtsc.ca.gov', '', null),
  ('RF7', 'Annual FSC Audit', 'FSC', 'Annual', '2027-05-31', '2027-05-01', '', '', '', null),
  ('RF8', 'Backflow Testing', 'City of Arcata', 'Annual', '2027-06-15', '2027-05-16', 'In Drive', '', '', '2026-06-15'),
  ('RF9', 'Building Benchmarking', 'Building Energy Benchmarking Program, California Energy Commission', 'Annual', '2027-06-15', '2027-05-16', 'In Drive', '', '', '2026-06-15')
on conflict (id) do nothing;
