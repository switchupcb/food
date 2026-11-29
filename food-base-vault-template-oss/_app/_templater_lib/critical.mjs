export async function deterministicBase36Id(prefix, seed) {
  const data = new TextEncoder().encode(String(seed || "").trim().toLowerCase());
  const hashBuf = await globalThis.crypto.subtle.digest("SHA-256", data);
  const bytes = new Uint8Array(hashBuf);
  let num = 0n;
  for (let i = 0; i < 6; i++) {
    num = (num << 8n) | BigInt(bytes.at(i));
  }
  return `${prefix}_${num.toString(36).padStart(8, "0").slice(0, 8)}`;
}

export const sanitizeFilename = (name) =>
  String(name || "").replace(/[<>:"/\\|?*]+/g, "").replace(/\s+/g, " ").trim();


export const extractLinkStem = (val) => {
  const s = String(val || "").trim();
  const m = s.match(/^\[\[([^\]|]+)(?:\|[^\]]+)?\]\]$/);
  return m ? m.at(1).trim() : s.replace(/^["']|["']$/g, "").trim();
};

export function csvEscape(val) {
  const s = String(val ?? "");
  if (s.includes(",") || s.includes('"') || s.includes("\n") || s.includes("\r")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  const clean = String(text || "").replace(/^\uFEFF/, "");

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(field);
        field = "";
      } else if (ch === "\r" && next === "\n") {
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
        i++;
      } else if (ch === "\n" || ch === "\r") {
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
      } else {
        field += ch;
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  if (rows.length < 2) return { headers: [], records: [] };
  const headers = rows.at(0).map((h) => h.trim());
  const records = [];
  for (let r = 1; r < rows.length; r++) {
    if (rows.at(r).every((c) => c.trim() === "")) continue;
    const obj = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers.at(c)] = (rows.at(r).at(c) ?? "").trim();
    }
    records.push(obj);
  }
  return { headers, records };
}
