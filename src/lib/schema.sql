-- Buku Klasik Gratis — schema (PostgreSQL)
-- Works on PostgreSQL 14+ and on PGlite (WASM Postgres) for local development.

-- ---------------------------------------------------------------------------
-- Catalogue
-- ---------------------------------------------------------------------------

create table if not exists authors (
  id serial primary key,
  raw text not null unique,               -- raw creator string incl. dates/role
  name text not null,                     -- "Austen, Jane"
  display_name text not null,             -- "Jane Austen"
  sort_name text not null,                -- "Austen"
  role text not null default 'author',    -- author | translator | editor | illustrator | other
  birth_year int,                         -- negative = BCE
  death_year int,                         -- negative = BCE
  death_known boolean not null default false,
  is_corporate boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists works (
  id serial primary key,
  slug text not null unique,
  title text not null,
  title_norm text not null,
  author_text text not null default '',
  primary_author_id int references authors(id),
  language text not null default 'en',
  issued_year int,                        -- Project Gutenberg release year (internal, never shown as the book's year)
  original_year int,                      -- year the book was first published; negative = BCE, null = unknown
  original_year_label text,               -- shown instead of the number when one year would mislead
  subjects text[] not null default '{}',
  bookshelves text[] not null default '{}',
  locc text[] not null default '{}',
  description text,
  genres text[] not null default '{}',
  primary_genre text,
  -- unavailable_rights | needs_review | available | claimed | in_progress | qa | published
  status text not null default 'unavailable_rights',
  -- eligible | ineligible | needs_review
  rights_status text not null default 'needs_review',
  rights_reason text,
  rights_checked_at timestamptz,
  word_count int,
  token_estimate int,
  chunk_count int,
  popularity_rank int,                    -- 1..100 from PG 30-day list, null = unknown
  downloads_30d int,
  curated boolean not null default false,
  curated_order int,
  source_fetched_at timestamptz,
  source_sha256 text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Columns added after the first release; safe to run again on a live database.
alter table works add column if not exists original_year int;
alter table works add column if not exists original_year_label text;
create index if not exists works_status_idx on works(status);
create index if not exists works_rights_idx on works(rights_status);
create index if not exists works_genre_idx on works(primary_genre);
create index if not exists works_curated_idx on works(curated, curated_order);

create table if not exists editions (
  id serial primary key,
  work_id int not null references works(id) on delete cascade,
  gutenberg_id int not null unique,
  title text not null,
  language text not null default 'en',
  issued date,
  format_type text not null default 'Text',
  is_primary boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists editions_work_idx on editions(work_id);

create table if not exists work_authors (
  work_id int not null references works(id) on delete cascade,
  author_id int not null references authors(id),
  role text not null default 'author',
  position int not null default 0,
  primary key (work_id, author_id, role)
);

create table if not exists genres (
  slug text primary key,
  name text not null,
  description text,
  sort int not null default 0
);

create table if not exists rights_checks (
  id serial primary key,
  work_id int not null references works(id) on delete cascade,
  rule text not null,
  publication_year int not null,
  status text not null,
  max_death_year int,
  reason text,
  creators jsonb not null default '[]',
  flags text[] not null default '{}',
  checked_at timestamptz not null default now()
);
create index if not exists rights_checks_work_idx on rights_checks(work_id);

create table if not exists official_titles (
  id serial primary key,
  work_id int not null references works(id) on delete cascade,
  title text not null,
  source text not null,
  source_url text,
  notes text,
  checked_at timestamptz not null default now()
);
create index if not exists official_titles_work_idx on official_titles(work_id);

-- ---------------------------------------------------------------------------
-- Source texts, chunks, glossary
-- ---------------------------------------------------------------------------

create table if not exists chunks (
  id serial primary key,
  work_id int not null references works(id) on delete cascade,
  chunk_index int not null,
  paragraph_start int not null,
  paragraph_end int not null,
  paragraphs jsonb not null,              -- [{id:"p0001", text:"..."}]
  heading text,
  source_chars int not null,
  token_estimate int not null,
  created_at timestamptz not null default now(),
  unique (work_id, chunk_index)
);

create table if not exists glossaries (
  id serial primary key,
  work_id int not null references works(id) on delete cascade,
  term text not null,
  rendering text not null,
  kind text not null default 'term',      -- term | character | place
  notes text,
  unique (work_id, term)
);

-- ---------------------------------------------------------------------------
-- Accounts, sessions, claims
-- ---------------------------------------------------------------------------

create table if not exists users (
  id serial primary key,
  email text unique,                      -- null for anonymous contributors (name only)
  display_name text not null,
  is_admin boolean not null default false,
  banned_at timestamptz,
  created_at timestamptz not null default now()
);

-- Anonymous contributors (no accounts): one row per supporter display name.
create unique index if not exists users_anon_name_idx on users (lower(display_name)) where email is null;

create table if not exists login_tokens (
  token_hash text primary key,
  email text not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists sessions (
  token_hash text primary key,
  user_id int not null references users(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists claims (
  id serial primary key,
  user_id int not null references users(id),
  mode text not null check (mode in ('single', 'multi', 'pack100')),
  code_hash text not null unique,
  code_last4 text,
  status text not null default 'active' check (status in ('active', 'completed', 'expired', 'revoked')),
  licence_version text not null,
  client_route text not null default 'mcp' check (client_route in ('mcp', 'github')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists claims_user_idx on claims(user_id);

create table if not exists claim_books (
  id serial primary key,
  claim_id int not null references claims(id) on delete cascade,
  work_id int not null references works(id),
  position int not null default 0,
  status text not null default 'active' check (status in ('active', 'completed', 'expired', 'revoked')),
  first_chunk_deadline timestamptz not null,
  lease_expires_at timestamptz not null,
  hard_cap_at timestamptz not null,
  first_chunk_at timestamptz,
  last_chunk_at timestamptz,
  completed_at timestamptz,
  accepted_count int not null default 0,
  total_count int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- One active claim per book, enforced by the database.
create unique index if not exists claim_books_one_active_per_work
  on claim_books(work_id) where status = 'active';
create index if not exists claim_books_claim_idx on claim_books(claim_id);
create index if not exists claim_books_work_idx on claim_books(work_id);

create table if not exists licence_acceptances (
  id serial primary key,
  user_id int not null references users(id),
  claim_id int not null references claims(id) on delete cascade unique,
  version text not null,
  accepted_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Submissions, QA, audit, publications
-- ---------------------------------------------------------------------------

create table if not exists chunk_submissions (
  id serial primary key,
  chunk_id int not null references chunks(id) on delete cascade,
  work_id int not null references works(id) on delete cascade,
  claim_id int not null references claims(id),
  claim_book_id int not null references claim_books(id),
  user_id int not null references users(id),
  content_hash text not null,
  paragraphs jsonb not null,
  status text not null check (status in ('accepted', 'rejected')),
  validation jsonb not null default '{}',
  model text,
  provider text,
  client_info jsonb not null default '{}',
  prompt_version text not null,
  submitted_at timestamptz not null default now(),
  accepted_at timestamptz
);
-- A chunk can have at most one accepted translation; it is immutable afterwards.
create unique index if not exists chunk_submissions_one_accepted
  on chunk_submissions(chunk_id) where status = 'accepted';
create index if not exists chunk_submissions_work_idx on chunk_submissions(work_id);
create index if not exists chunk_submissions_claim_idx on chunk_submissions(claim_id);

create table if not exists qa_runs (
  id serial primary key,
  work_id int not null references works(id) on delete cascade,
  model text not null,
  prompt_version text,
  status text not null check (status in ('passed', 'failed', 'flagged')),
  report jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists qa_runs_work_idx on qa_runs(work_id);

create table if not exists audit_samples (
  id serial primary key,
  work_id int not null references works(id) on delete cascade,
  chunk_id int references chunks(id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'passed', 'flagged', 'skipped')),
  model text,
  divergence numeric,
  notes text,
  created_at timestamptz not null default now()
);
create index if not exists audit_samples_work_idx on audit_samples(work_id);

create table if not exists publications (
  id serial primary key,
  work_id int not null unique references works(id),
  version int not null default 1,
  build_hash text not null,
  epub bytea,                             -- null when the file is in R2
  pdf bytea,
  epub_key text,                          -- R2 object key
  pdf_key text,
  epub_bytes int,
  pdf_bytes int,
  epub_filename text not null,
  pdf_filename text not null,
  credit_snapshot jsonb not null,
  prompt_versions text[] not null default '{}',
  licence text not null,
  published_at timestamptz not null default now(),
  published_by text not null default 'admin',
  notes text
);

alter table publications alter column epub drop not null;
alter table publications alter column pdf drop not null;
alter table publications add column if not exists epub_key text;
alter table publications add column if not exists pdf_key text;
alter table publications add column if not exists epub_bytes int;
alter table publications add column if not exists pdf_bytes int;

-- Small key/value table for ingestion bookkeeping.
create table if not exists meta (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists work_events (
  id serial primary key,
  work_id int references works(id) on delete cascade,
  claim_id int,
  type text not null,
  data jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists work_events_work_idx on work_events(work_id);

-- Shared counters for admin logins and new claims. Keys are hashed.
create table if not exists rate_limits (
  key text primary key,
  hits int not null,
  reset_at timestamptz not null
);

-- Heavy work waiting for scripts/jobs.ts (only used with HEAVY_WORK=github).
create table if not exists jobs (
  id bigserial primary key,
  kind text not null check (kind in ('prepare', 'qa', 'build', 'rebuild')),
  work_id int not null references works(id) on delete cascade,
  status text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  attempts int not null default 0,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists jobs_one_open_per_work on jobs(kind, work_id) where status in ('queued', 'running');
create index if not exists jobs_work_idx on jobs(work_id, id);

-- EPUB/PDF built ahead of time, waiting for an admin to publish them.
create table if not exists book_drafts (
  work_id int primary key references works(id) on delete cascade,
  qa_run_id int not null references qa_runs(id) on delete cascade,
  build_hash text not null,
  epub_key text not null,
  pdf_key text not null,
  epub_bytes int not null,
  pdf_bytes int not null,
  epub_filename text not null,
  pdf_filename text not null,
  credit_snapshot jsonb not null,
  prompt_versions text[] not null default '{}',
  created_at timestamptz not null default now()
);

-- Supabase publishes the public schema through its Data API. Row level security
-- without policies blocks that door. The app connects as the table owner, which
-- is not affected.
do $$
declare t record;
begin
  for t in select c.relname from pg_class c
            where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and not c.relrowsecurity
              and pg_get_userbyid(c.relowner) = current_user
  loop
    execute format('alter table public.%I enable row level security', t.relname);
  end loop;
end $$;
