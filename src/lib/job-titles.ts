// Keep the old database records and IDs while displaying one position per job.
const LEGACY_JOB_TITLES = new Map([
  ["staff administrasi & operasional", "Staff Operasional"],
  ["staff administrasi dan operasional", "Staff Operasional"],
  ["staff administrasi and operasional", "Staff Operasional"],
  ["digital marketing & social media specialist", "Digital Marketing"],
  ["digital marketing dan social media specialist", "Digital Marketing"],
  ["digital marketing and social media specialist", "Digital Marketing"],
]);

export const SINGLE_POSITION_ERROR =
  "Isi satu posisi saja, misalnya Staff Operasional atau Digital Marketing. Buat lowongan terpisah untuk posisi lain.";

export function normalizeJobTitle(title: string): string {
  const cleaned = title.replace(/\s+/g, " ").trim();
  return LEGACY_JOB_TITLES.get(cleaned.toLocaleLowerCase("id-ID")) ?? cleaned;
}

export function isSingleJobTitle(title: string): boolean {
  const cleaned = title.replace(/\s+/g, " ").trim();
  return cleaned.length >= 2
    && cleaned.length <= 140
    && !/&|[,;]|\s[+/]\s|\b(?:dan|and|atau|or)\b/i.test(cleaned);
}
