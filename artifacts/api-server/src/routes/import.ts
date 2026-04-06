import { Router, type IRouter } from "express";
import multer from "multer";
import * as XLSX from "xlsx";
import { z } from "zod";
import { db, productionTable, mineralsTable } from "@workspace/db";

const router: IRouter = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

const ColumnMappingSchema = z.object({
  mineral: z.string().optional(),
  period: z.string().optional(),
  year: z.string().optional(),
  month: z.string().optional(),
  value: z.string(),
  dataType: z.string().optional(),
  unit: z.string().optional(),
  notes: z.string().optional(),
}).refine(
  (d) => d.period || (d.year && d.month),
  { message: "Either 'period' or both 'year' and 'month' must be provided" }
);

const JsonImportBody = z.object({
  columns: z.array(z.string()),
  rows: z.array(z.array(z.unknown())),
  mapping: ColumnMappingSchema,
  defaultMineralId: z.coerce.number().optional(),
  defaultDataType: z.enum(["actual", "forecast"]).default("actual"),
  defaultUnit: z.string().default("Metric Tonnes"),
});

function parseWorkbook(buffer: Buffer, mimetype: string, originalname: string): { columns: string[]; rows: unknown[][] } {
  let wb: XLSX.WorkBook;
  if (originalname.endsWith(".csv") || mimetype === "text/csv" || mimetype === "text/plain") {
    wb = XLSX.read(buffer, { type: "buffer", raw: false });
  } else {
    wb = XLSX.read(buffer, { type: "buffer" });
  }
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const data: unknown[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" }) as unknown[][];
  if (data.length === 0) return { columns: [], rows: [] };
  const headerRow = (data[0] as unknown[]).map((h) => String(h ?? "").trim());
  return { columns: headerRow, rows: data.slice(1) };
}

const MONTH_NAMES = ["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"];
const MONTH_FULL  = ["january","february","march","april","may","june","july","august","september","october","november","december"];

function coerceMonth(val: unknown): number | null {
  if (val == null || val === "") return null;
  const s = String(val).trim().toLowerCase();
  const short = MONTH_NAMES.indexOf(s.substring(0, 3));
  if (short !== -1) return short + 1;
  const full = MONTH_FULL.indexOf(s);
  if (full !== -1) return full + 1;
  const n = Number(s);
  if (!isNaN(n) && n >= 1 && n <= 12) return Math.round(n);
  return null;
}

function coerceYear(val: unknown): number | null {
  const n = Number(String(val ?? "").trim());
  if (!isNaN(n) && n >= 1900 && n <= 2100) return Math.round(n);
  return null;
}

function coerceValue(val: unknown): number | null {
  const s = String(val ?? "").replace(/,/g, "").trim();
  const n = Number(s);
  if (!isNaN(n)) return n;
  return null;
}

/**
 * Parse a combined period cell that may look like:
 *  "Jan 2025"  "January 2025"  "2025-01"  "2025/01"  "01/2025"
 *  "1/1/2005"  "2005-01-15"    "2025-01-01"  "01-2025"
 *  Excel serial date number
 */
function parsePeriod(val: unknown): { year: number; month: number } | null {
  if (val == null || val === "") return null;

  // Excel serial number (number stored as date)
  if (typeof val === "number") {
    const d = XLSX.SSF.parse_date_code(val);
    if (d && d.y >= 1900 && d.y <= 2100 && d.m >= 1 && d.m <= 12) {
      return { year: d.y, month: d.m };
    }
  }

  const s = String(val).trim();

  // "Jan 2025" or "January 2025" or "2025 Jan"
  const monthWordMatch = s.match(/([a-zA-Z]+)\s+(\d{4})/);
  if (monthWordMatch) {
    const m = MONTH_NAMES.indexOf(monthWordMatch[1].toLowerCase().substring(0, 3));
    const y = parseInt(monthWordMatch[2], 10);
    if (m !== -1 && y >= 1900 && y <= 2100) return { year: y, month: m + 1 };
  }
  const yearMonthWordMatch = s.match(/(\d{4})\s+([a-zA-Z]+)/);
  if (yearMonthWordMatch) {
    const y = parseInt(yearMonthWordMatch[1], 10);
    const m = MONTH_NAMES.indexOf(yearMonthWordMatch[2].toLowerCase().substring(0, 3));
    if (m !== -1 && y >= 1900 && y <= 2100) return { year: y, month: m + 1 };
  }

  // "2025-01" or "2025/01" (YYYY-MM)
  const isoMatch = s.match(/^(\d{4})[-\/](\d{1,2})(?:[-\/]\d{1,2})?/);
  if (isoMatch) {
    const y = parseInt(isoMatch[1], 10);
    const m = parseInt(isoMatch[2], 10);
    if (y >= 1900 && y <= 2100 && m >= 1 && m <= 12) return { year: y, month: m };
  }

  // "01/2025" or "01-2025" (MM/YYYY or MM-YYYY)
  const mmyyyyMatch = s.match(/^(\d{1,2})[-\/](\d{4})$/);
  if (mmyyyyMatch) {
    const m = parseInt(mmyyyyMatch[1], 10);
    const y = parseInt(mmyyyyMatch[2], 10);
    if (y >= 1900 && y <= 2100 && m >= 1 && m <= 12) return { year: y, month: m };
  }

  // "1/1/2005" or "01/01/2005" — M/D/YYYY → ignore day
  const mdyyyyMatch = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (mdyyyyMatch) {
    const y = parseInt(mdyyyyMatch[3], 10);
    const m = parseInt(mdyyyyMatch[1], 10);
    if (y >= 1900 && y <= 2100 && m >= 1 && m <= 12) return { year: y, month: m };
  }

  // "2005/01/01" already caught by isoMatch above
  // Fallback: just a 4-digit year? Can't determine month.
  return null;
}

type Mineral = { id: number; name: string };

function resolveYearMonth(
  r: unknown[],
  columns: string[],
  mapping: z.infer<typeof ColumnMappingSchema>
): { year: number | null; month: number | null } {
  const colIndex = (col: string) => columns.indexOf(col);

  if (mapping.period) {
    const raw = r[colIndex(mapping.period)];
    const p = parsePeriod(raw);
    return p ? { year: p.year, month: p.month } : { year: null, month: null };
  }

  const year = mapping.year ? coerceYear(r[colIndex(mapping.year)]) : null;
  const month = mapping.month ? coerceMonth(r[colIndex(mapping.month)]) : null;
  return { year, month };
}

function buildPreviewRows(
  columns: string[],
  rows: unknown[][],
  mapping: z.infer<typeof ColumnMappingSchema>,
  minerals: Mineral[],
  defaultMineralId: number | undefined,
  defaultDataType: "actual" | "forecast",
  limit = 20
) {
  const mineralMap: Record<string, number> = {};
  for (const m of minerals) mineralMap[m.name.toLowerCase()] = m.id;

  const colIndex = (col: string) => columns.indexOf(col);
  const preview: { mineral: string; year: number; month: number; value: number; dataType: string; error?: string }[] = [];
  let errorCount = 0;

  for (const row of rows.slice(0, limit)) {
    const r = row as unknown[];
    const { year, month } = resolveYearMonth(r, columns, mapping);
    const value = coerceValue(r[colIndex(mapping.value)]);

    let mineralId = defaultMineralId;
    let mineralName = "";
    if (mapping.mineral) {
      const nameRaw = String(r[colIndex(mapping.mineral)] ?? "").trim().toLowerCase();
      mineralId = mineralMap[nameRaw] ?? defaultMineralId;
      mineralName = String(r[colIndex(mapping.mineral)] ?? "").trim();
    } else {
      const found = minerals.find((m) => m.id === mineralId);
      mineralName = found?.name ?? String(mineralId ?? "");
    }

    const dataType = mapping.dataType
      ? String(r[colIndex(mapping.dataType)] ?? defaultDataType).toLowerCase() === "forecast" ? "forecast" : "actual"
      : defaultDataType;

    const hasError = year == null || month == null || value == null || !mineralId;
    if (hasError) errorCount++;

    preview.push({ mineral: mineralName, year: year ?? 0, month: month ?? 0, value: value ?? 0, dataType, error: hasError ? "Missing or invalid required field" : undefined });
  }

  return { preview, errorCount };
}

function buildInsertRows(
  columns: string[],
  rows: unknown[][],
  mapping: z.infer<typeof ColumnMappingSchema>,
  minerals: Mineral[],
  defaultMineralId: number | undefined,
  defaultDataType: "actual" | "forecast",
  defaultUnit: string
) {
  const mineralMap: Record<string, number> = {};
  for (const m of minerals) mineralMap[m.name.toLowerCase()] = m.id;

  const colIndex = (col: string) => columns.indexOf(col);
  const toInsert: typeof productionTable.$inferInsert[] = [];
  let skipped = 0;

  for (const row of rows) {
    const r = row as unknown[];
    const { year, month } = resolveYearMonth(r, columns, mapping);
    const value = coerceValue(r[colIndex(mapping.value)]);

    let mineralId = defaultMineralId;
    if (mapping.mineral) {
      const nameRaw = String(r[colIndex(mapping.mineral)] ?? "").trim().toLowerCase();
      mineralId = mineralMap[nameRaw] ?? defaultMineralId;
    }

    const dataType = mapping.dataType
      ? String(r[colIndex(mapping.dataType)] ?? defaultDataType).toLowerCase() === "forecast" ? "forecast" : "actual"
      : defaultDataType;

    const unit = mapping.unit
      ? String(r[colIndex(mapping.unit)] ?? defaultUnit).trim() || defaultUnit
      : defaultUnit;

    const notes = mapping.notes
      ? String(r[colIndex(mapping.notes)] ?? "").trim() || null
      : null;

    if (!year || !month || value == null || !mineralId) { skipped++; continue; }
    toInsert.push({ mineralId, year, month, value, dataType, unit, notes });
  }

  return { toInsert, skipped };
}

async function runBatchInsert(toInsert: typeof productionTable.$inferInsert[]) {
  const BATCH = 200;
  let inserted = 0;
  for (let i = 0; i < toInsert.length; i += BATCH) {
    await db.insert(productionTable).values(toInsert.slice(i, i + BATCH));
    inserted += toInsert.slice(i, i + BATCH).length;
  }
  return inserted;
}

router.post("/import/parse", upload.single("file"), async (req, res): Promise<void> => {
  try {
    if (!req.file) { res.status(400).json({ error: "No file uploaded" }); return; }
    const { columns, rows } = parseWorkbook(req.file.buffer, req.file.mimetype, req.file.originalname);
    res.json({ columns, sample: rows.slice(0, 5), totalRows: rows.length });
  } catch (err: unknown) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Failed to parse file" });
  }
});

router.post("/import/preview", upload.single("file"), async (req, res): Promise<void> => {
  try {
    if (!req.file) { res.status(400).json({ error: "No file uploaded" }); return; }
    const mappingRaw = req.body.mapping ? JSON.parse(req.body.mapping) : {};
    const mapping = ColumnMappingSchema.safeParse(mappingRaw);
    if (!mapping.success) { res.status(400).json({ error: "Invalid column mapping", details: mapping.error.message }); return; }

    const { columns, rows } = parseWorkbook(req.file.buffer, req.file.mimetype, req.file.originalname);
    const minerals = await db.select().from(mineralsTable);
    const defaultMineralId = req.body.defaultMineralId ? Number(req.body.defaultMineralId) : undefined;
    const defaultDataType = (req.body.defaultDataType as "actual" | "forecast") || "actual";

    const { preview, errorCount } = buildPreviewRows(columns, rows, mapping.data, minerals, defaultMineralId, defaultDataType);
    res.json({ preview, totalRows: rows.length, errorCount, columns });
  } catch (err: unknown) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Failed to preview" });
  }
});

router.post("/import/confirm", upload.single("file"), async (req, res): Promise<void> => {
  try {
    if (!req.file) { res.status(400).json({ error: "No file uploaded" }); return; }
    const mappingRaw = req.body.mapping ? JSON.parse(req.body.mapping) : {};
    const mapping = ColumnMappingSchema.safeParse(mappingRaw);
    if (!mapping.success) { res.status(400).json({ error: "Invalid column mapping" }); return; }

    const { columns, rows } = parseWorkbook(req.file.buffer, req.file.mimetype, req.file.originalname);
    const minerals = await db.select().from(mineralsTable);
    const defaultMineralId = req.body.defaultMineralId ? Number(req.body.defaultMineralId) : undefined;
    const defaultDataType = (req.body.defaultDataType as "actual" | "forecast") || "actual";
    const defaultUnit = req.body.defaultUnit || "Metric Tonnes";

    const { toInsert, skipped } = buildInsertRows(columns, rows, mapping.data, minerals, defaultMineralId, defaultDataType, defaultUnit);
    if (toInsert.length === 0) { res.status(400).json({ error: "No valid rows to import", skipped }); return; }
    const inserted = await runBatchInsert(toInsert);
    res.json({ inserted, skipped, total: inserted + skipped });
  } catch (err: unknown) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Import failed" });
  }
});

router.post("/import/preview-json", async (req, res): Promise<void> => {
  try {
    const parsed = JsonImportBody.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: "Invalid request body", details: parsed.error.message }); return; }

    const { columns, rows, mapping, defaultMineralId, defaultDataType } = parsed.data;
    const minerals = await db.select().from(mineralsTable);
    const { preview, errorCount } = buildPreviewRows(columns, rows, mapping, minerals, defaultMineralId, defaultDataType);
    res.json({ preview, totalRows: rows.length, errorCount, columns });
  } catch (err: unknown) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Failed to preview" });
  }
});

router.post("/import/confirm-json", async (req, res): Promise<void> => {
  try {
    const parsed = JsonImportBody.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: "Invalid request body" }); return; }

    const { columns, rows, mapping, defaultMineralId, defaultDataType, defaultUnit } = parsed.data;
    const minerals = await db.select().from(mineralsTable);
    const { toInsert, skipped } = buildInsertRows(columns, rows, mapping, minerals, defaultMineralId, defaultDataType, defaultUnit);
    if (toInsert.length === 0) { res.status(400).json({ error: "No valid rows to import", skipped }); return; }
    const inserted = await runBatchInsert(toInsert);
    res.json({ inserted, skipped, total: inserted + skipped });
  } catch (err: unknown) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Import failed" });
  }
});

export default router;
