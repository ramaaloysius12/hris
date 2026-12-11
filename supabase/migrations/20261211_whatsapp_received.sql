BEGIN;

ALTER TABLE public.whatsapp_applications
ADD COLUMN IF NOT EXISTS whatsapp_message_id text;

DO $migration$
DECLARE
  c record;
  required_found boolean := false;
  phone_found boolean := false;
BEGIN
  FOR c IN
    SELECT conname,
      regexp_replace(
        replace(pg_get_constraintdef(oid), '::text', ''),
        '[()[:space:]]',
        '',
        'g'
      ) AS def
    FROM pg_constraint
    WHERE conrelid = 'public.whatsapp_applications'::regclass
      AND contype = 'c'
  LOOP

    IF c.def IN (
      $old$CHECKsource<>'whatsapp'ORemail<>''ANDwhatsapp_number<>''ANDmajor<>''ANDjob_title<>''$old$,
      $old$CHECKsource<>'whatsapp'ORemail<>''ANDmajor<>''ANDjob_title<>''$old$
    ) THEN

      EXECUTE format(
        'ALTER TABLE public.whatsapp_applications DROP CONSTRAINT %I',
        c.conname
      );

      required_found := true;

    ELSIF c.def =
      $old$CHECKwhatsapp_number=''ORwhatsapp_number~'^628[1-9][0-9]{7,11}$'$old$
    THEN

      EXECUTE format(
        'ALTER TABLE public.whatsapp_applications DROP CONSTRAINT %I',
        c.conname
      );

      phone_found := true;
    END IF;
  END LOOP;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.whatsapp_applications'::regclass
      AND conname='whatsapp_received_required_v3'
  ) THEN

    IF NOT required_found THEN
      RAISE EXCEPTION 'Constraint arsip berbeda';
    END IF;

    ALTER TABLE public.whatsapp_applications
    ADD CONSTRAINT whatsapp_received_required_v3
    CHECK (
      source <> 'whatsapp'
      OR (
        major <> ''
        AND job_title <> ''
        AND (
          whatsapp_message_id IS NOT NULL
          OR email <> ''
        )
      )
    );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.whatsapp_applications'::regclass
      AND conname='whatsapp_received_phone_v3'
  ) THEN

    IF NOT phone_found THEN
      RAISE EXCEPTION 'Constraint nomor berbeda';
    END IF;

    ALTER TABLE public.whatsapp_applications
    ADD CONSTRAINT whatsapp_received_phone_v3
    CHECK (
      whatsapp_number = ''
      OR whatsapp_number ~ '^[1-9][0-9]{7,14}$'
    );
  END IF;
END $migration$;

CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_received_message_unique
ON public.whatsapp_applications (whatsapp_message_id);

CREATE OR REPLACE FUNCTION
public.record_received_whatsapp_applications(p_rows jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  r record;
  v_job_id uuid;
BEGIN

  FOR r IN
    SELECT *
    FROM jsonb_to_recordset(p_rows) AS x(
      message_id text,
      full_name text,
      major text,
      job_title text,
      whatsapp_number text
    )
  LOOP

    IF r.message_id IS NULL
       OR char_length(r.message_id) NOT BETWEEN 1 AND 255
       OR r.full_name IS NULL
       OR char_length(r.full_name) NOT BETWEEN 2 AND 100
       OR r.major IS NULL
       OR char_length(r.major) NOT BETWEEN 2 AND 100
       OR r.job_title IS NULL
       OR char_length(r.job_title) NOT BETWEEN 2 AND 140
       OR r.whatsapp_number IS NULL
       OR (
         r.whatsapp_number <> ''
         AND r.whatsapp_number !~ '^[1-9][0-9]{7,14}$'
       )
    THEN
      RAISE EXCEPTION 'Invalid application';
    END IF;

    SELECT CASE
      WHEN count(*) = 1 THEN min(j.id::text)::uuid
      ELSE NULL
    END
    INTO v_job_id
    FROM public.job_openings j
    WHERE lower(
      btrim(regexp_replace(j.title, '\s+', ' ', 'g'))
    ) = lower(r.job_title);

    IF r.whatsapp_number = '' THEN
      v_job_id := NULL;
    END IF;

    INSERT INTO public.whatsapp_applications (
      job_id,
      job_title,
      full_name,
      major,
      whatsapp_number,
      email,
      source,
      status,
      whatsapp_message_id
    )
    VALUES (
      v_job_id,
      r.job_title,
      r.full_name,
      r.major,
      r.whatsapp_number,
      '',
      'whatsapp',
      'pending',
      r.message_id
    )
    ON CONFLICT DO NOTHING;

  END LOOP;
END $function$;

REVOKE ALL ON FUNCTION
public.record_received_whatsapp_applications(jsonb)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.record_received_whatsapp_applications(jsonb)
TO service_role;

GRANT SELECT ON public.job_openings TO service_role;

GRANT INSERT, SELECT ON public.whatsapp_applications
TO service_role;

DO $publication$
DECLARE
  t text;
BEGIN

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication
    WHERE pubname='supabase_realtime'
  ) THEN

    RAISE EXCEPTION 'Publication supabase_realtime belum tersedia';

  END IF;

  FOREACH t IN ARRAY ARRAY[
    'whatsapp_applications',
    'applications'
  ]
  LOOP

    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname='supabase_realtime'
        AND schemaname='public'
        AND tablename=t
    ) THEN

      EXECUTE format(
        'ALTER PUBLICATION supabase_realtime ADD TABLE public.%I',
        t
      );

    END IF;
  END LOOP;

END $publication$;

COMMIT;
