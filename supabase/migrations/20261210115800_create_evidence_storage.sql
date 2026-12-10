-- Phase 4: public screenshots, with uploads confined to the signed-in user's folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'evidence', 'evidence', true, 5242880,
  array['image/png', 'image/jpeg', 'image/webp', 'image/gif']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'Court defendants upload their own evidence'
  ) then
    create policy "Court defendants upload their own evidence"
      on storage.objects for insert to authenticated
      with check (
        bucket_id = 'evidence'
        and (storage.foldername(name))[1] = (select auth.uid())::text
      );
  end if;
end $$;

-- Public bucket downloads need no SELECT policy; listing and overwrites remain denied.
