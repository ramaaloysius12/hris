import { isSingleJobTitle, normalizeJobTitle } from "@/lib/job-titles";

type IncomingRow = {
  message_id: string;
  full_name: string;
  major: string;
  job_title: string;
  whatsapp_number: string;
};

const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v)
    ? v as Record<string, unknown>
    : {};

const list = (v: unknown): unknown[] =>
  Array.isArray(v) ? v : [];

const text = (v: unknown) =>
  typeof v === "string" ? v : "";

export function extractApplications(
  payload: unknown,
  phoneId: string
): IncomingRow[] {
  const root = obj(payload);
  const rows: IncomingRow[] = [];

  if (
    root.object !== "whatsapp_business_account" ||
    !phoneId
  ) return rows;

  for (const entry of list(root.entry)) {
    for (const change of list(obj(entry).changes)) {
      const c = obj(change);
      const value = obj(c.value);

      if (
        c.field !== "messages" ||
        obj(value.metadata).phone_number_id !== phoneId
      ) continue;

      for (const message of list(value.messages)) {
        const m = obj(message);

        if (m.type !== "text") continue;

        const body = text(obj(m.text).body);

        const field = (label: string) => {
          const matches = body.split(/\r?\n/).filter(
            line => line.toLowerCase().startsWith(
              label.toLowerCase() + ":"
            )
          );

          return matches.length === 1
            ? matches[0].slice(label.length + 1)
                .replace(/\s+/g, " ").trim()
            : "";
        };

        const name = field("Nama lengkap");
        const major = field("Jurusan");

        const title = normalizeJobTitle(
          field("Posisi yang dilamar")
        );

        const id = text(m.id);

        if (
          !id ||
          id.length > 255 ||
          name.length < 2 ||
          name.length > 100 ||
          major.length < 2 ||
          major.length > 100 ||
          !isSingleJobTitle(title)
        ) continue;

        const sender = text(m.from);

        rows.push({
          message_id: id,
          full_name: name,
          major,
          job_title: title,
          whatsapp_number: /^[1-9]\d{7,14}$/.test(sender)
            ? sender
            : ""
        });
      }
    }
  }

  return rows;
}
