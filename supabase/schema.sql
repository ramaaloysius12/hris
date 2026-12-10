-- =============================================================================
-- RECRUITMENT HR KUNIKITA - SUPABASE SCHEMA, RLS POLICIES & PRIVATE STORAGE
-- Target: PostgreSQL 15+ (Supabase)
-- Idempotent: Aman dijalankan ulang di Supabase SQL Editor
-- =============================================================================

-- 1. EXTENSIONS
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 2. CUSTOM ENUMS
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'admin_role') THEN
    CREATE TYPE public.admin_role AS ENUM ('super_admin', 'hr_admin');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'employment_type') THEN
    CREATE TYPE public.employment_type AS ENUM ('full_time', 'part_time', 'contract', 'internship');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'application_status') THEN
    CREATE TYPE public.application_status AS ENUM (
      'pending',
      'screening',
      'interview',
      'offered',
      'hired',
      'rejected'
    );
  END IF;
END
$$;

-- 3. HELPER TRIGGER FUNCTION FOR updated_at
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- 4. TABLES

-- 4.1 Admin HR Profiles (terhubung ke auth.users)
CREATE TABLE IF NOT EXISTS public.admin_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role public.admin_role NOT NULL DEFAULT 'hr_admin',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4.2 Lowongan Kerja (Job Openings)
CREATE TABLE IF NOT EXISTS public.job_openings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  department TEXT NOT NULL,
  location TEXT NOT NULL DEFAULT 'On-site',
  employment_type public.employment_type NOT NULL DEFAULT 'full_time',
  summary TEXT NOT NULL,
  requirements TEXT[] NOT NULL DEFAULT '{}',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  deadline DATE,
  created_by UUID REFERENCES public.admin_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4.3 Data Lamaran (Applications)
CREATE TABLE IF NOT EXISTS public.applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL REFERENCES public.job_openings(id) ON DELETE RESTRICT,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  domicile TEXT NOT NULL,
  last_education TEXT NOT NULL,
  experience_years INTEGER NOT NULL DEFAULT 0 CHECK (experience_years >= 0 AND experience_years <= 50),
  portfolio_url TEXT,
  expected_salary BIGINT CHECK (expected_salary IS NULL OR expected_salary >= 0),
  cover_letter TEXT,
  cv_storage_path TEXT NOT NULL,
  cv_file_name TEXT NOT NULL,
  cv_file_size INTEGER NOT NULL CHECK (cv_file_size > 0 AND cv_file_size <= 5242880),
  status public.application_status NOT NULL DEFAULT 'pending',
  hr_notes TEXT,
  reviewed_by UUID REFERENCES public.admin_profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. INDEXES
CREATE INDEX IF NOT EXISTS idx_job_openings_active_deadline
  ON public.job_openings (is_active, deadline);

CREATE INDEX IF NOT EXISTS idx_applications_job_id
  ON public.applications (job_id);

CREATE INDEX IF NOT EXISTS idx_applications_status
  ON public.applications (status);

CREATE INDEX IF NOT EXISTS idx_applications_created_at_desc
  ON public.applications (created_at DESC);

-- Cegah duplikasi lamaran dengan email yang sama untuk lowongan yang sama
CREATE UNIQUE INDEX IF NOT EXISTS idx_applications_unique_job_email
  ON public.applications (job_id, LOWER(email));

-- 6. TRIGGERS
DROP TRIGGER IF EXISTS trg_admin_profiles_updated_at ON public.admin_profiles;
CREATE TRIGGER trg_admin_profiles_updated_at
  BEFORE UPDATE ON public.admin_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_job_openings_updated_at ON public.job_openings;
CREATE TRIGGER trg_job_openings_updated_at
  BEFORE UPDATE ON public.job_openings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_applications_updated_at ON public.applications;
CREATE TRIGGER trg_applications_updated_at
  BEFORE UPDATE ON public.applications
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 7. SECURITY DEFINER HELPERS (Mencegah rekursi RLS)
CREATE OR REPLACE FUNCTION public.is_hr_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_profiles
    WHERE id = auth.uid()
      AND is_active = TRUE
  );
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_profiles
    WHERE id = auth.uid()
      AND role = 'super_admin'
      AND is_active = TRUE
  );
$$;

REVOKE ALL ON FUNCTION public.is_hr_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_hr_admin() TO anon, authenticated;

REVOKE ALL ON FUNCTION public.is_super_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO authenticated;

-- 8. ROW LEVEL SECURITY (RLS)
ALTER TABLE public.admin_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.job_openings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.applications ENABLE ROW LEVEL SECURITY;

-- 8.1 Policies: admin_profiles
DROP POLICY IF EXISTS "Admins can view own or all admin profiles" ON public.admin_profiles;
CREATE POLICY "Admins can view own or all admin profiles"
  ON public.admin_profiles
  FOR SELECT
  TO authenticated
  USING (auth.uid() = id OR public.is_hr_admin());

DROP POLICY IF EXISTS "Super admins can manage admin profiles" ON public.admin_profiles;
CREATE POLICY "Super admins can manage admin profiles"
  ON public.admin_profiles
  FOR ALL
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- 8.2 Policies: job_openings
DROP POLICY IF EXISTS "Public can view active job openings" ON public.job_openings;
CREATE POLICY "Public can view active job openings"
  ON public.job_openings
  FOR SELECT
  TO anon, authenticated
  USING (
    (is_active = TRUE AND (deadline IS NULL OR deadline >= CURRENT_DATE))
    OR public.is_hr_admin()
  );

DROP POLICY IF EXISTS "HR admins can insert job openings" ON public.job_openings;
CREATE POLICY "HR admins can insert job openings"
  ON public.job_openings
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_hr_admin());

DROP POLICY IF EXISTS "HR admins can update job openings" ON public.job_openings;
CREATE POLICY "HR admins can update job openings"
  ON public.job_openings
  FOR UPDATE
  TO authenticated
  USING (public.is_hr_admin())
  WITH CHECK (public.is_hr_admin());

DROP POLICY IF EXISTS "HR admins can delete job openings" ON public.job_openings;
CREATE POLICY "HR admins can delete job openings"
  ON public.job_openings
  FOR DELETE
  TO authenticated
  USING (public.is_hr_admin());

-- 8.3 Policies: applications
-- Pelamar (anon/authenticated) HANYA boleh INSERT dengan status awal 'pending'
-- dan tidak bisa membaca data pelamar lain.
DROP POLICY IF EXISTS "Public can submit application to active job" ON public.applications;
CREATE POLICY "Public can submit application to active job"
  ON public.applications
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    status = 'pending'
    AND hr_notes IS NULL
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
    AND EXISTS (
      SELECT 1
      FROM public.job_openings j
      WHERE j.id = job_id
        AND j.is_active = TRUE
        AND (j.deadline IS NULL OR j.deadline >= CURRENT_DATE)
    )
  );

DROP POLICY IF EXISTS "HR admins can view all applications" ON public.applications;
CREATE POLICY "HR admins can view all applications"
  ON public.applications
  FOR SELECT
  TO authenticated
  USING (public.is_hr_admin());

DROP POLICY IF EXISTS "HR admins can update applications" ON public.applications;
CREATE POLICY "HR admins can update applications"
  ON public.applications
  FOR UPDATE
  TO authenticated
  USING (public.is_hr_admin())
  WITH CHECK (public.is_hr_admin());

DROP POLICY IF EXISTS "HR admins can delete applications" ON public.applications;
CREATE POLICY "HR admins can delete applications"
  ON public.applications
  FOR DELETE
  TO authenticated
  USING (public.is_hr_admin());

-- 9. PRIVATE STORAGE BUCKET FOR CV (PDF ONLY, MAX 5MB)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'applicant-cvs',
  'applicant-cvs',
  FALSE,
  5242880,
  ARRAY['application/pdf']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 9.1 Storage Policies (storage.objects sudah RLS-enabled secara default di Supabase)
-- Pelamar dapat upload PDF baru ke folder submissions/ tanpa bisa melihat/overwrite file lain
DROP POLICY IF EXISTS "Public can upload CV PDF to submissions" ON storage.objects;
CREATE POLICY "Public can upload CV PDF to submissions"
  ON storage.objects
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    bucket_id = 'applicant-cvs'
    AND (storage.foldername(name))[1] = 'submissions'
    AND LOWER(storage.extension(name)) = 'pdf'
  );

-- Hanya HR Admin aktif yang bisa membaca/generate signed URL untuk CV
DROP POLICY IF EXISTS "HR admins can read applicant CVs" ON storage.objects;
CREATE POLICY "HR admins can read applicant CVs"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'applicant-cvs'
    AND public.is_hr_admin()
  );

-- Hanya HR Admin aktif yang bisa menghapus CV saat data lamaran dihapus
DROP POLICY IF EXISTS "HR admins can delete applicant CVs" ON storage.objects;
CREATE POLICY "HR admins can delete applicant CVs"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'applicant-cvs'
    AND public.is_hr_admin()
  );

-- 10. SEED INITIAL JOB OPENINGS
INSERT INTO public.job_openings (title, slug, department, location, employment_type, summary, requirements, is_active)
VALUES
  (
    'Staff Administrasi & Operasional',
    'staff-administrasi-operasional',
    'Operasional',
    'On-site',
    'full_time',
    'Mengelola dokumen administrasi harian, pencatatan arsip, dan koordinasi operasional lintas divisi.',
    ARRAY[
      'Minimal pendidikan D3/S1 semua jurusan',
      'Mahir mengoperasikan Microsoft Excel / Google Sheets',
      'Teliti, komunikatif, dan terbiasa bekerja dengan target waktu'
    ],
    TRUE
  ),
  (
    'Digital Marketing & Social Media Specialist',
    'digital-marketing-specialist',
    'Marketing',
    'Hybrid',
    'full_time',
    'Merancang kampanye digital, mengelola media sosial perusahaan, dan menganalisis performa iklan.',
    ARRAY[
      'Pengalaman minimal 1 tahun di bidang Digital Marketing / Social Media',
      'Memahami Meta Ads, TikTok Ads, dan dasar analitik konten',
      'Melampirkan portofolio kampanye atau konten yang pernah dikelola'
    ],
    TRUE
  )
ON CONFLICT (slug) DO NOTHING;

-- =============================================================================
-- CARA AKTIVASI ADMIN HR PERTAMA (Jalankan setelah buat user di Supabase Auth):
-- =============================================================================
-- INSERT INTO public.admin_profiles (id, email, full_name, role, is_active)
-- VALUES (
--   'UUID-USER-DARI-SUPABASE-AUTH',
--   'hr@kunikita.co.id',
--   'Admin HR Kunikita',
--   'super_admin',
--   TRUE
-- )
-- ON CONFLICT (id) DO UPDATE SET role = 'super_admin', is_active = TRUE;
