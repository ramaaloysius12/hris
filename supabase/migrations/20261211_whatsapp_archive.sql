-- Run once in Supabase SQL Editor before deploying the updated application.
-- Additive migration: does not change or delete existing applications or accounts.
BEGIN;

CREATE TABLE IF NOT EXISTS public.whatsapp_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid REFERENCES public.job_openings(id) ON DELETE SET NULL,
  job_title text NOT NULL DEFAULT '' CHECK (char_length(job_title) <= 140),
  full_name text NOT NULL CHECK (char_length(btrim(full_name)) BETWEEN 2 AND 100),
  email text NOT NULL DEFAULT '' CHECK (char_length(email) <= 254),
  whatsapp_number text NOT NULL DEFAULT '' CHECK (whatsapp_number = '' OR whatsapp_number ~ '^628[1-9][0-9]{7,11}$'),
  major text NOT NULL DEFAULT '' CHECK (char_length(major) <= 100),
  source text NOT NULL CHECK (source IN ('whatsapp', 'manual')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','screening','interview','offered','hired','rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (source <> 'whatsapp' OR (email <> '' AND whatsapp_number <> '' AND major <> '' AND job_title <> ''))
);

CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_applications_unique_contact_job
  ON public.whatsapp_applications (job_id, email, whatsapp_number)
  WHERE source = 'whatsapp';
CREATE INDEX IF NOT EXISTS whatsapp_applications_created_at_idx
  ON public.whatsapp_applications (created_at DESC, id DESC);

ALTER TABLE public.whatsapp_applications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.whatsapp_applications FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.whatsapp_applications TO authenticated;
GRANT UPDATE (status, updated_at) ON public.whatsapp_applications TO authenticated;

DROP POLICY IF EXISTS whatsapp_archive_admin_select ON public.whatsapp_applications;
CREATE POLICY whatsapp_archive_admin_select ON public.whatsapp_applications
  FOR SELECT TO authenticated USING (EXISTS (
    SELECT 1 FROM public.admin_profiles p WHERE p.id = (SELECT auth.uid())
      AND p.is_active AND p.role::text IN ('hr_admin','super_admin')
  ));
DROP POLICY IF EXISTS whatsapp_archive_admin_insert ON public.whatsapp_applications;
CREATE POLICY whatsapp_archive_admin_insert ON public.whatsapp_applications
  FOR INSERT TO authenticated WITH CHECK (source = 'manual' AND EXISTS (
    SELECT 1 FROM public.admin_profiles p WHERE p.id = (SELECT auth.uid())
      AND p.is_active AND p.role::text IN ('hr_admin','super_admin')
  ));
DROP POLICY IF EXISTS whatsapp_archive_admin_update ON public.whatsapp_applications;
CREATE POLICY whatsapp_archive_admin_update ON public.whatsapp_applications
  FOR UPDATE TO authenticated USING (EXISTS (
    SELECT 1 FROM public.admin_profiles p WHERE p.id = (SELECT auth.uid())
      AND p.is_active AND p.role::text IN ('hr_admin','super_admin')
  )) WITH CHECK (EXISTS (
    SELECT 1 FROM public.admin_profiles p WHERE p.id = (SELECT auth.uid())
      AND p.is_active AND p.role::text IN ('hr_admin','super_admin')
  ));
DROP POLICY IF EXISTS whatsapp_archive_admin_delete ON public.whatsapp_applications;
CREATE POLICY whatsapp_archive_admin_delete ON public.whatsapp_applications
  FOR DELETE TO authenticated USING (EXISTS (
    SELECT 1 FROM public.admin_profiles p WHERE p.id = (SELECT auth.uid())
      AND p.is_active AND p.role::text IN ('hr_admin','super_admin')
  ));

-- Public can only call this narrowly scoped write function. It never returns PII.
-- Repeated submissions from the same email + phone + job do not reset status.
CREATE OR REPLACE FUNCTION public.record_whatsapp_application(
  p_job_id uuid, p_job_title text, p_full_name text, p_email text,
  p_whatsapp_number text, p_major text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_title text;
  v_name text := btrim(regexp_replace(coalesce(p_full_name, ''), '\s+', ' ', 'g'));
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_phone text := coalesce(p_whatsapp_number, '');
  v_major text := btrim(regexp_replace(coalesce(p_major, ''), '\s+', ' ', 'g'));
BEGIN
  IF char_length(v_name) NOT BETWEEN 2 AND 100
     OR char_length(v_major) NOT BETWEEN 2 AND 100
     OR char_length(v_email) > 254 OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
     OR v_phone !~ '^628[1-9][0-9]{7,11}$' THEN
    RAISE EXCEPTION 'Data lamaran tidak valid' USING ERRCODE = '22023';
  END IF;

  SELECT btrim(regexp_replace(j.title, '\s+', ' ', 'g')) INTO v_title
  FROM public.job_openings j
  WHERE j.id = p_job_id AND j.is_active = true
    AND (j.deadline IS NULL OR j.deadline >= (now() AT TIME ZONE 'Asia/Jakarta')::date)
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lowongan tidak tersedia' USING ERRCODE = '22023';
  END IF;
  v_title := CASE lower(v_title)
    WHEN 'staff administrasi & operasional' THEN 'Staff Operasional'
    WHEN 'staff administrasi dan operasional' THEN 'Staff Operasional'
    WHEN 'staff administrasi and operasional' THEN 'Staff Operasional'
    WHEN 'digital marketing & social media specialist' THEN 'Digital Marketing'
    WHEN 'digital marketing dan social media specialist' THEN 'Digital Marketing'
    WHEN 'digital marketing and social media specialist' THEN 'Digital Marketing'
    ELSE v_title END;
  IF v_title IS DISTINCT FROM p_job_title OR char_length(v_title) NOT BETWEEN 2 AND 140
    OR v_title ~* '(&|[,;]|[[:space:]][+/][[:space:]]|\m(dan|and|atau|or)\M)' THEN
    RAISE EXCEPTION 'Posisi tidak valid atau telah berubah' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.whatsapp_applications
    (job_id, job_title, full_name, email, whatsapp_number, major, source, status)
  VALUES (p_job_id, v_title, v_name, v_email, v_phone, v_major, 'whatsapp', 'pending')
  ON CONFLICT (job_id, email, whatsapp_number) WHERE source = 'whatsapp' DO NOTHING;
END;
$$;
REVOKE ALL ON FUNCTION public.record_whatsapp_application(uuid,text,text,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_whatsapp_application(uuid,text,text,text,text,text) TO anon, authenticated;
COMMIT;
