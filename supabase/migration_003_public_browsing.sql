-- Run this once in the Supabase SQL Editor (Project -> SQL Editor -> New query).
-- Opens ticker/model *browsing* to anonymous visitors. File downloads stay
-- gated: this does not touch the storage.objects policies, so an anon
-- session still can't get a signed URL for the "models" bucket.

create policy "tickers are publicly readable by anyone"
  on tickers for select
  to anon
  using (true);

create policy "models are publicly readable by anyone"
  on models for select
  to anon
  using (true);

-- profiles already has "profiles are publicly readable" scoped to
-- `authenticated` only. Anonymous ticker/model pages show the uploader's
-- username (joined via models -> profiles), so that needs opening too.
create policy "profiles are publicly readable by anyone"
  on profiles for select
  to anon
  using (true);
