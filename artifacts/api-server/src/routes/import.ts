import { Router, type IRouter } from "express";
import multer from "multer";
import * as XLSX from "xlsx";
import { z } from "zod";
import { db, productionTable, mineralsTable } from "@workspace/db";

const router: IRouter = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

const ColumnMappingSchema = z.object({
  mineral: z.string().optional(),
  year: z.string(),
  month: z.string(),
  value: z.string(),
  dataType: z.string().optional(),
  unit: z.string().optional(),
  notes: z.string().optional(),
});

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

function coerceMonth(val: unknown): number | null {
  if (val == null || val === "") return null;
  const s = String(val).trim().toLowerCase();
  const monthNames = ["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"];
  const idx = monthNames.indexOf(s.substring(0, 3));
  if (idx !== -1) return idx + 1;
  const n = Number(s);
  if (!isNaN(n) && n >= 1 && n <= 12) return Math.round(n);
  return null;
}

function coerceYear(val: unknown): number | null {
  const n = Number(String(val ?? "").trim());
  if (!isNaN(n) && n >= 1990 && n <= 2100) return Math.round(n);
  return null;
}

function coerceValue(val: unknown): number | null {
  const s = String(val ?? "").replace(/,/g, "").trim();
  const n = Number(s);
  if (!isNaN(n)) return n;
  return null;
}

type Mineral = { id: number; name: string };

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
    const year = coerceYear(r[colIndex(mapping.year)]);
    const month = coerceMonth(r[colIndex(mapping.month)]);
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
    const year = coerceYear(r[colIndex(mapping.year)]);
    const month = coerceMonth(r[colIndex(mapping.month)]);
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
    if (!mapping.success) { res.status(400).json({ error: "Invalid column mapping" }); return; }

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
