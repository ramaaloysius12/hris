export type AdminRole = "super_admin" | "hr_admin";

export type EmploymentType =
  | "full_time"
  | "part_time"
  | "contract"
  | "internship";

export type ApplicationStatus =
  | "pending"
  | "screening"
  | "interview"
  | "offered"
  | "hired"
  | "rejected";

export interface AdminProfile {
  id: string;
  email: string;
  full_name: string;
  role: AdminRole;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface JobOpening {
  id: string;
  title: string;
  slug: string;
  department: string;
  location: string;
  employment_type: EmploymentType;
  summary: string;
  requirements: string[];
  is_active: boolean;
  deadline: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Application {
  id: string;
  job_id: string;
  full_name: string;
  email: string;
  phone: string;
  domicile: string;
  last_education: string;
  experience_years: number;
  portfolio_url: string | null;
  expected_salary: number | null;
  cover_letter: string | null;
  cv_storage_path: string;
  cv_file_name: string;
  cv_file_size: number;
  status: ApplicationStatus;
  hr_notes: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ApplicationWithJob extends Application {
  job_openings: Pick<JobOpening, "id" | "title" | "department" | "location"> | null;
}

export interface ActionResult<T = undefined> {
  success: boolean;
  message: string;
  data?: T;
  fieldErrors?: Record<string, string[]>;
}

// Support existing standard and legacy records without a database migration.
export type ApplicantStatus =
  | ApplicationStatus
  | "baru"
  | "diproses"
  | "diterima"
  | "ditolak"
  | "unknown";

export type ApplicantSource = "existing" | "whatsapp" | "manual";

export interface ApplicantRecord {
  id: string;
  job_id: string | null;
  job_title: string;
  full_name: string;
  email: string;
  whatsapp_number: string;
  status: ApplicantStatus;
  status_model?: "standard" | "legacy";
  source?: ApplicantSource;
  major?: string;
  received_whatsapp?: boolean;
  created_at: string;
}
