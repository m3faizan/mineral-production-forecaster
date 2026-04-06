import { useState, useRef, useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Upload, FileSpreadsheet, ClipboardPaste, ChevronRight, ChevronLeft,
  Check, AlertCircle, X, Loader2, Sparkles, Table2
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { useListMinerals } from "@workspace/api-client-react";

const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
function monthLabel(m: number) { return MONTHS[(m - 1) % 12] || String(m); }

type ParsedData = { columns: string[]; sample: unknown[][]; rows: unknown[][]; totalRows: number };
type ColumnMapping = { period: string; mineral: string; year: string; month: string; value: string; dataType: string; unit: string; notes: string };
type PreviewRow = { mineral: string; year: number; month: number; value: number; dataType: string; error?: string };
type ImportMode = "file" | "text";

const PERIOD_PATTERNS = [
  /^\d{4}[-\/]\d{1,2}$/,                     // 2025-01 or 2025/01
  /^\d{1,2}[-\/]\d{4}$/,                     // 01-2025 or 01/2025
  /^\d{1,2}[-\/]\d{1,2}[-\/]\d{4}$/,        // 1/1/2005
  /^\d{4}[-\/]\d{1,2}[-\/]\d{1,2}$/,        // 2005-01-01
  /^[A-Za-z]{3,9}\s+\d{4}$/,               // Jan 2025 or January 2025
  /^\d{4}\s+[A-Za-z]{3,9}$/,               // 2025 Jan
];

function looksLikePeriodValue(val: unknown): boolean {
  if (val == null || val === "") return false;
  if (typeof val === "number" && val > 30000 && val < 60000) return true; // Excel serial date range
  const s = String(val).trim();
  return PERIOD_PATTERNS.some((p) => p.test(s));
}

const NONE = "__none__";
const STEP_LABELS = ["Upload Data", "Map Columns", "Preview & Import"];

function detectDelimiter(text: string): string {
  const firstLine = text.split("\n")[0] ?? "";
  const tabs = (firstLine.match(/\t/g) ?? []).length;
  const commas = (firstLine.match(/,/g) ?? []).length;
  const semis = (firstLine.match(/;/g) ?? []).length;
  if (tabs >= commas && tabs >= semis) return "\t";
  if (semis > commas) return ";";
  return ",";
}

function parseText(text: string): { columns: string[]; rows: unknown[][] } {
  const lines = text.trim().split(/\r?\n/).filter((l) => l.trim() !== "");
  if (lines.length === 0) return { columns: [], rows: [] };
  const delim = detectDelimiter(text);

  const splitLine = (line: string): string[] => {
    if (delim === ",") {
      const result: string[] = [];
      let cur = "";
      let inQ = false;
      for (const ch of line) {
        if (ch === '"') { inQ = !inQ; continue; }
        if (ch === "," && !inQ) { result.push(cur.trim()); cur = ""; continue; }
        cur += ch;
      }
      result.push(cur.trim());
      return result;
    }
    return line.split(delim).map((c) => c.trim().replace(/^"|"$/g, ""));
  };

  const columns = splitLine(lines[0]);
  const rows = lines.slice(1).map(splitLine);
  return { columns, rows };
}

function guessMapping(columns: string[], sampleRows: unknown[][]): Partial<ColumnMapping> {
  const guess: Partial<ColumnMapping> = {};
  const lower = columns.map((c) => c.toLowerCase());

  const find = (...terms: string[]) => {
    for (const t of terms) {
      const idx = lower.findIndex((c) => c.includes(t));
      if (idx !== -1) return columns[idx];
    }
    return undefined;
  };

  // Detect period column from sample values first (most reliable)
  const periodByValues = columns.find((_, ci) => {
    const vals = sampleRows.map((r) => (r as unknown[])[ci]).filter((v) => v != null && v !== "");
    return vals.length > 0 && vals.filter(looksLikePeriodValue).length >= Math.ceil(vals.length * 0.5);
  });

  // Period column by name (date / period / month_year etc)
  const periodByName = find("date", "period", "month_year", "monthyear", "month-year", "time");

  // Only assign period if the column name doesn't say "month" alone (avoid stealing separate month cols)
  const period = periodByValues ?? (periodByName && !lower[columns.indexOf(periodByName)]?.match(/^month$/) ? periodByName : undefined);

  const mineral = find("mineral", "resource", "commodity");
  // Only look for year/month if no combined period column detected
  const year = !period ? find("year", "yr") : undefined;
  const month = !period ? find("month", "mo") : undefined;
  const value = find("value", "production", "quantity", "amount", "vol", "output");
  const dataType = find("type", "data_type", "datatype", "kind");
  const unit = find("unit");
  const notes = find("note", "remark", "comment");

  if (period) guess.period = period;
  if (mineral) guess.mineral = mineral;
  if (year) guess.year = year;
  if (month) guess.month = month;
  if (value) guess.value = value;
  if (dataType) guess.dataType = dataType;
  if (unit) guess.unit = unit;
  if (notes) guess.notes = notes;
  return guess;
}

export default function ImportPage() {
  const [step, setStep] = useState(0);
  const [inputMode, setInputMode] = useState<ImportMode>("file");
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [pasteDetected, setPasteDetected] = useState<{ delimiter: string; lines: number } | null>(null);
  const [parsed, setParsed] = useState<ParsedData | null>(null);
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);

  const [mapping, setMapping] = useState<ColumnMapping>({ period: NONE, mineral: NONE, year: NONE, month: NONE, value: NONE, dataType: NONE, unit: NONE, notes: NONE });
  const [defaultMineralId, setDefaultMineralId] = useState<string>("");
  const [defaultDataType, setDefaultDataType] = useState<"actual" | "forecast">("actual");
  const [defaultUnit, setDefaultUnit] = useState("Metric Tonnes");

  const [preview, setPreview] = useState<PreviewRow[]>([]);
  const [previewTotal, setPreviewTotal] = useState(0);
  const [previewErrors, setPreviewErrors] = useState(0);
  const [previewing, setPreviewing] = useState(false);

  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{ inserted: number; skipped: number; total: number } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data: minerals } = useListMinerals();

  const apiBase = () => {
    const base = import.meta.env.BASE_URL?.replace(/\/$/, "") || "";
    return `${base}/api`;
  };

  const acceptFile = (f: File) => {
    const ext = f.name.split(".").pop()?.toLowerCase();
    if (!["csv", "xlsx", "xls"].includes(ext ?? "")) { setParseError("Only CSV, XLS, or XLSX files are supported."); return; }
    setFile(f); setParseError(null); setParsed(null);
  };

  const handleFileDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault(); setDragging(false);
    const dropped = e.dataTransfer.files[0];
    if (dropped) acceptFile(dropped);
  }, []);

  const handlePasteChange = (text: string) => {
    setPasteText(text);
    setPasteDetected(null);
    if (text.trim().length === 0) return;
    const lines = text.trim().split(/\r?\n/).filter((l) => l.trim());
    if (lines.length >= 2) {
      const delim = detectDelimiter(text);
      setPasteDetected({ delimiter: delim === "\t" ? "Tab" : delim === "," ? "Comma" : "Semicolon", lines: lines.length - 1 });
    }
  };

  const applyParsedData = (columns: string[], rows: unknown[][]) => {
    const sample = rows.slice(0, 5);
    const data: ParsedData = { columns, sample, rows, totalRows: rows.length };
    setParsed(data);
    const guessed = guessMapping(columns, sample);
    setMapping({
      period: guessed.period ?? NONE,
      mineral: guessed.mineral ?? NONE,
      year: guessed.year ?? NONE,
      month: guessed.month ?? NONE,
      value: guessed.value ?? NONE,
      dataType: guessed.dataType ?? NONE,
      unit: guessed.unit ?? NONE,
      notes: guessed.notes ?? NONE,
    });
    setStep(1);
  };

  const handleParseFile = async () => {
    if (!file) return;
    setParsing(true); setParseError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(`${apiBase()}/import/parse`, { method: "POST", body: form });
      if (!res.ok) { const e = await res.json(); throw new Error(e.error || "Parse failed"); }
      const data: ParsedData = await res.json();
      if (data.columns.length === 0) throw new Error("No columns detected in file");
      data.rows = data.sample;
      applyParsedData(data.columns, data.sample);
    } catch (e: unknown) {
      setParseError(e instanceof Error ? e.message : "Unknown error");
    } finally { setParsing(false); }
  };

  const handleParseText = () => {
    if (!pasteText.trim()) { setParseError("Please paste some data first."); return; }
    setParsing(true); setParseError(null);
    try {
      const { columns, rows } = parseText(pasteText);
      if (columns.length === 0) throw new Error("Could not detect any columns. Make sure your data has a header row.");
      if (rows.length === 0) throw new Error("No data rows detected — only a header row was found.");
      applyParsedData(columns, rows);
    } catch (e: unknown) {
      setParseError(e instanceof Error ? e.message : "Unknown error");
    } finally { setParsing(false); }
  };

  const hasPeriod = mapping.period !== NONE;
  const hasYearMonth = mapping.year !== NONE && mapping.month !== NONE;

  const canProceedToPreview = () => {
    if (!parsed) return false;
    if (mapping.value === NONE) return false;
    if (!hasPeriod && !hasYearMonth) return false;
    if (mapping.mineral === NONE && !defaultMineralId) return false;
    return true;
  };

  const buildCleanMapping = () =>
    Object.fromEntries(Object.entries(mapping).filter(([, v]) => v !== NONE));

  const handlePreview = async () => {
    if (!parsed) return;
    setPreviewing(true);
    try {
      let res: Response;
      const cleanMapping = buildCleanMapping();

      if (inputMode === "file" && file) {
        const form = new FormData();
        form.append("file", file);
        form.append("mapping", JSON.stringify(cleanMapping));
        if (defaultMineralId) form.append("defaultMineralId", defaultMineralId);
        form.append("defaultDataType", defaultDataType);
        form.append("defaultUnit", defaultUnit);
        res = await fetch(`${apiBase()}/import/preview`, { method: "POST", body: form });
      } else {
        res = await fetch(`${apiBase()}/import/preview-json`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            columns: parsed.columns,
            rows: parsed.rows,
            mapping: cleanMapping,
            defaultMineralId: defaultMineralId ? Number(defaultMineralId) : undefined,
            defaultDataType,
            defaultUnit,
          }),
        });
      }

      if (!res.ok) { const e = await res.json(); throw new Error(e.error || "Preview failed"); }
      const data = await res.json();
      setPreview(data.preview ?? []);
      setPreviewTotal(data.totalRows ?? 0);
      setPreviewErrors(data.errorCount ?? 0);
      setStep(2);
    } catch (e: unknown) {
      toast({ title: "Preview failed", description: e instanceof Error ? e.message : "Unknown", variant: "destructive" });
    } finally { setPreviewing(false); }
  };

  const handleImport = async () => {
    if (!parsed) return;
    setImporting(true);
    try {
      let res: Response;
      const cleanMapping = buildCleanMapping();

      if (inputMode === "file" && file) {
        const form = new FormData();
        form.append("file", file);
        form.append("mapping", JSON.stringify(cleanMapping));
        if (defaultMineralId) form.append("defaultMineralId", defaultMineralId);
        form.append("defaultDataType", defaultDataType);
        form.append("defaultUnit", defaultUnit);
        res = await fetch(`${apiBase()}/import/confirm`, { method: "POST", body: form });
      } else {
        res = await fetch(`${apiBase()}/import/confirm-json`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            columns: parsed.columns,
            rows: parsed.rows,
            mapping: cleanMapping,
            defaultMineralId: defaultMineralId ? Number(defaultMineralId) : undefined,
            defaultDataType,
            defaultUnit,
          }),
        });
      }

      if (!res.ok) { const e = await res.json(); throw new Error(e.error || "Import failed"); }
      const data = await res.json();
      setImportResult(data);
      await queryClient.invalidateQueries();
      toast({
        title: `Import complete — ${data.inserted} records added`,
        description: data.skipped > 0 ? `${data.skipped} rows skipped` : undefined,
      });
    } catch (e: unknown) {
      toast({ title: "Import failed", description: e instanceof Error ? e.message : "Unknown", variant: "destructive" });
    } finally { setImporting(false); }
  };

  const reset = () => {
    setStep(0); setFile(null); setParsed(null); setParseError(null);
    setPasteText(""); setPasteDetected(null);
    setMapping({ period: NONE, mineral: NONE, year: NONE, month: NONE, value: NONE, dataType: NONE, unit: NONE, notes: NONE });
    setDefaultMineralId(""); setDefaultDataType("actual"); setDefaultUnit("Metric Tonnes");
    setPreview([]); setPreviewErrors(0); setPreviewTotal(0); setImportResult(null);
  };

  const colOptions = parsed?.columns ?? [];

  const ColSelect = ({ field, required }: { field: keyof ColumnMapping; required?: boolean }) => (
    <div className="space-y-1.5">
      <Label className="flex items-center gap-1.5">
        {field === "dataType" ? "Data Type" : field.charAt(0).toUpperCase() + field.slice(1)}
        {required && <Badge variant="destructive" className="text-[10px] px-1 py-0">required</Badge>}
        {!required && <span className="text-muted-foreground text-xs">(optional)</span>}
      </Label>
      <Select value={mapping[field]} onValueChange={(v) => setMapping((m) => ({ ...m, [field]: v }))}>
        <SelectTrigger className={mapping[field] !== NONE && required ? "border-green-500" : ""}>
          <SelectValue placeholder="Select column" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>— not mapped —</SelectItem>
          {colOptions.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <div className="mb-6">
        <h1 className="text-3xl font-bold text-foreground">Bulk Import</h1>
        <p className="text-muted-foreground mt-1">Upload a file or paste data directly to import production records.</p>
      </div>

      <div className="flex items-center gap-2 mb-8">
        {STEP_LABELS.map((label, i) => (
          <div key={i} className="flex items-center gap-2">
            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-semibold transition-colors ${
              i < step ? "bg-green-600 text-white" : i === step ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
            }`}>
              {i < step ? <Check className="w-4 h-4" /> : i + 1}
            </div>
            <span className={`text-sm font-medium ${i === step ? "text-foreground" : "text-muted-foreground"}`}>{label}</span>
            {i < STEP_LABELS.length - 1 && <ChevronRight className="w-4 h-4 text-muted-foreground" />}
          </div>
        ))}
      </div>

      {step === 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Load Data</CardTitle>
            <CardDescription>Upload a file or paste data copied from Excel, Google Sheets, or any table</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Tabs value={inputMode} onValueChange={(v) => { setInputMode(v as ImportMode); setParseError(null); }}>
              <TabsList className="w-full grid grid-cols-2">
                <TabsTrigger value="file" className="flex items-center gap-2">
                  <Upload className="w-4 h-4" /> Upload File
                </TabsTrigger>
                <TabsTrigger value="text" className="flex items-center gap-2">
                  <ClipboardPaste className="w-4 h-4" /> Paste Text
                </TabsTrigger>
              </TabsList>

              <TabsContent value="file" className="space-y-4 pt-2">
                <div
                  className={`border-2 border-dashed rounded-lg p-10 text-center transition-colors cursor-pointer ${
                    dragging ? "border-primary bg-primary/5" : "border-border hover:border-primary/50"
                  }`}
                  onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={handleFileDrop}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <input ref={fileInputRef} type="file" accept=".csv,.xlsx,.xls" className="hidden"
                    onChange={(e) => { const f = e.target.files?.[0]; if (f) acceptFile(f); }} />
                  {file ? (
                    <div className="flex flex-col items-center gap-3">
                      <FileSpreadsheet className="w-10 h-10 text-primary" />
                      <div>
                        <p className="font-semibold text-foreground">{file.name}</p>
                        <p className="text-sm text-muted-foreground">{(file.size / 1024).toFixed(1)} KB</p>
                      </div>
                      <Button variant="ghost" size="sm" onClick={(e) => { e.stopPropagation(); setFile(null); setParsed(null); }}>
                        <X className="w-4 h-4 mr-1" /> Remove
                      </Button>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center gap-3">
                      <Upload className="w-10 h-10 text-muted-foreground" />
                      <div>
                        <p className="font-semibold text-foreground">Drop your file here or click to browse</p>
                        <p className="text-sm text-muted-foreground">CSV, XLS, XLSX — up to 10 MB</p>
                      </div>
                    </div>
                  )}
                </div>
              </TabsContent>

              <TabsContent value="text" className="space-y-3 pt-2">
                <div className="relative">
                  <Textarea
                    placeholder={`Paste your data here — copied from Excel, Google Sheets, or any CSV.\n\nExample:\nMineral\tYear\tMonth\tValue\nCoal\t2025\t6\t2800000\nChromite\t2025\t7\t80000`}
                    className="font-mono text-xs min-h-[200px] resize-y"
                    value={pasteText}
                    onChange={(e) => handlePasteChange(e.target.value)}
                    onPaste={(e) => {
                      const text = e.clipboardData.getData("text");
                      handlePasteChange(text);
                    }}
                  />
                  {pasteText && (
                    <Button
                      variant="ghost" size="sm"
                      className="absolute top-2 right-2 h-6 px-2 text-xs"
                      onClick={() => { setPasteText(""); setPasteDetected(null); }}
                    >
                      <X className="w-3 h-3 mr-1" /> Clear
                    </Button>
                  )}
                </div>

                {pasteDetected && (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground bg-muted/40 rounded-md px-3 py-2">
                    <Sparkles className="w-4 h-4 text-primary" />
                    <span>Detected <strong>{pasteDetected.delimiter}</strong>-separated data with <strong>{pasteDetected.lines}</strong> data row{pasteDetected.lines !== 1 ? "s" : ""}</span>
                  </div>
                )}

                <div className="bg-muted/40 rounded-md p-3 text-xs text-muted-foreground space-y-1">
                  <p className="font-medium text-foreground">Tips for pasting:</p>
                  <ul className="list-disc list-inside space-y-0.5">
                    <li>Copy a range from Excel or Google Sheets — the header row must be included</li>
                    <li>Accepts tab-separated, comma-separated, or semicolon-separated formats</li>
                    <li>Mineral names should match: Coal, Chromite, Rock Salt, Sulphur, Limestone, Marble</li>
                    <li>Month can be a number (1–12) or a name (Jan, Feb…)</li>
                  </ul>
                </div>
              </TabsContent>
            </Tabs>

            {parseError && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{parseError}</AlertDescription>
              </Alert>
            )}

            <div className="flex justify-end">
              {inputMode === "file" ? (
                <Button onClick={handleParseFile} disabled={!file || parsing}>
                  {parsing ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Parsing…</> : <>Detect Columns <ChevronRight className="w-4 h-4 ml-1" /></>}
                </Button>
              ) : (
                <Button onClick={handleParseText} disabled={!pasteText.trim() || parsing}>
                  {parsing ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Detecting…</> : <><Sparkles className="w-4 h-4 mr-2" /> Detect Columns</>}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {step === 1 && parsed && (
        <Card>
          <CardHeader>
            <CardTitle>Map Columns</CardTitle>
            <CardDescription>
              {inputMode === "text" && <span className="inline-flex items-center gap-1 mr-2"><ClipboardPaste className="w-3.5 h-3.5" /> Pasted text — </span>}
              {inputMode === "file" && <span className="inline-flex items-center gap-1 mr-2"><FileSpreadsheet className="w-3.5 h-3.5" /> {file?.name} — </span>}
              <strong>{parsed.columns.length}</strong> columns · <strong>{parsed.totalRows}</strong> rows
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {Object.values(mapping).some((v) => v !== NONE) && (
              <div className="flex items-center gap-2 text-sm bg-primary/5 border border-primary/20 rounded-md px-3 py-2 text-primary">
                <Sparkles className="w-4 h-4" />
                Columns were auto-detected — review the mapping below and adjust if needed.
              </div>
            )}

            <div className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-3 rounded-lg border border-primary/20 bg-primary/5">
                <div className="md:col-span-2">
                  <p className="text-xs font-semibold text-primary uppercase tracking-wide mb-2">Date / Period</p>
                </div>
                <div className="space-y-1.5 md:col-span-2">
                  <Label className="flex items-center gap-1.5">
                    Period Column
                    <Badge className="text-[10px] px-1 py-0 bg-blue-600 hover:bg-blue-600">combined date</Badge>
                    <span className="text-muted-foreground text-xs">e.g. "Jan 2025", "2025-01", "1/1/2005"</span>
                  </Label>
                  <Select value={mapping.period} onValueChange={(v) => setMapping((m) => ({
                    ...m, period: v,
                    year: v !== NONE ? NONE : m.year,
                    month: v !== NONE ? NONE : m.month,
                  }))}>
                    <SelectTrigger className={mapping.period !== NONE ? "border-green-500" : ""}>
                      <SelectValue placeholder="Select column (if year+month are combined)" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>— not used —</SelectItem>
                      {colOptions.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                {!hasPeriod && (
                  <>
                    <ColSelect field="year" required />
                    <ColSelect field="month" required />
                  </>
                )}
                {hasPeriod && (
                  <p className="md:col-span-2 text-xs text-muted-foreground italic">
                    Year and Month will be extracted from the Period column automatically.
                  </p>
                )}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <ColSelect field="value" required />
                <ColSelect field="mineral" />
                <ColSelect field="dataType" />
                <ColSelect field="notes" />
              </div>
            </div>

            <div className="border-t pt-4">
              <p className="text-sm font-medium text-foreground mb-3">Defaults <span className="text-muted-foreground font-normal">(used when columns are not mapped)</span></p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <Label>Default Mineral {mapping.mineral === NONE && <Badge variant="destructive" className="text-[10px] px-1 py-0 ml-1">required</Badge>}</Label>
                  <Select value={defaultMineralId} onValueChange={setDefaultMineralId}>
                    <SelectTrigger className={!defaultMineralId && mapping.mineral === NONE ? "border-destructive" : defaultMineralId ? "border-green-500" : ""}>
                      <SelectValue placeholder="Select mineral" />
                    </SelectTrigger>
                    <SelectContent>
                      {minerals?.map((m) => <SelectItem key={m.id} value={String(m.id)}>{m.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Default Data Type</Label>
                  <Select value={defaultDataType} onValueChange={(v) => setDefaultDataType(v as "actual" | "forecast")}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="actual">Actual</SelectItem>
                      <SelectItem value="forecast">Forecast</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Default Unit</Label>
                  <Select value={defaultUnit} onValueChange={setDefaultUnit}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Metric Tonnes">Metric Tonnes</SelectItem>
                      <SelectItem value="Short Tonnes">Short Tonnes</SelectItem>
                      <SelectItem value="Kg">Kg</SelectItem>
                      <SelectItem value="Units">Units</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>

            <div className="border rounded-md overflow-hidden">
              <div className="bg-muted/40 px-3 py-2 text-xs font-medium text-muted-foreground flex items-center gap-2">
                <Table2 className="w-3.5 h-3.5" /> Data Preview (first {parsed.sample.length} rows)
              </div>
              <div className="overflow-x-auto">
                <table className="text-xs w-full">
                  <thead>
                    <tr className="border-b">
                      {parsed.columns.map((c) => (
                        <th key={c} className={`px-3 py-2 text-left font-medium whitespace-nowrap ${
                          Object.values(mapping).includes(c) ? "text-primary" : "text-foreground"
                        }`}>{c}
                          {Object.values(mapping).includes(c) && (
                            <span className="ml-1 text-[9px] text-primary/60">
                              → {Object.entries(mapping).find(([, v]) => v === c)?.[0]}
                            </span>
                          )}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {parsed.sample.map((row, i) => (
                      <tr key={i} className="border-b last:border-0 hover:bg-muted/20">
                        {(row as unknown[]).map((cell, j) => (
                          <td key={j} className="px-3 py-1.5 text-muted-foreground whitespace-nowrap">{String(cell ?? "")}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex justify-between">
              <Button variant="outline" onClick={() => setStep(0)}><ChevronLeft className="w-4 h-4 mr-1" /> Back</Button>
              <Button onClick={handlePreview} disabled={!canProceedToPreview() || previewing}>
                {previewing ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Building preview…</> : <>Preview Import <ChevronRight className="w-4 h-4 ml-1" /></>}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {step === 2 && (
        <div className="space-y-4">
          {importResult ? (
            <Card>
              <CardContent className="pt-10 pb-10 flex flex-col items-center gap-4">
                <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center">
                  <Check className="w-8 h-8 text-green-600" />
                </div>
                <div className="text-center">
                  <h2 className="text-2xl font-bold text-foreground">{importResult.inserted} Records Imported</h2>
                  {importResult.skipped > 0 && <p className="text-muted-foreground mt-1">{importResult.skipped} rows were skipped due to missing or invalid data.</p>}
                </div>
                <div className="flex gap-3 mt-2">
                  <Button variant="outline" onClick={reset}>Import More Data</Button>
                  <Button onClick={() => { window.location.href = (import.meta.env.BASE_URL + "production").replace("//", "/"); }}>View Production Data</Button>
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>Preview & Confirm</CardTitle>
                <CardDescription>
                  Showing first {preview.length} of <strong>{previewTotal}</strong> rows.
                  {previewErrors > 0 && <span className="text-destructive ml-2">{previewErrors} rows will be skipped.</span>}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-3 gap-4">
                  <div className="bg-muted/40 rounded-md p-3 text-center">
                    <p className="text-2xl font-bold text-foreground">{previewTotal}</p>
                    <p className="text-xs text-muted-foreground">Total rows</p>
                  </div>
                  <div className="bg-green-50 rounded-md p-3 text-center">
                    <p className="text-2xl font-bold text-green-700">{previewTotal - previewErrors}</p>
                    <p className="text-xs text-muted-foreground">Will be imported</p>
                  </div>
                  <div className="bg-red-50 rounded-md p-3 text-center">
                    <p className="text-2xl font-bold text-red-700">{previewErrors}</p>
                    <p className="text-xs text-muted-foreground">Will be skipped</p>
                  </div>
                </div>

                <div className="border rounded-md overflow-hidden">
                  <table className="text-sm w-full">
                    <thead>
                      <tr className="border-b bg-muted/40">
                        <th className="px-3 py-2 text-left text-xs font-medium text-muted-foreground">Mineral</th>
                        <th className="px-3 py-2 text-left text-xs font-medium text-muted-foreground">Period</th>
                        <th className="px-3 py-2 text-right text-xs font-medium text-muted-foreground">Value</th>
                        <th className="px-3 py-2 text-left text-xs font-medium text-muted-foreground">Type</th>
                        <th className="px-3 py-2 text-left text-xs font-medium text-muted-foreground">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.map((row, i) => (
                        <tr key={i} className={`border-b last:border-0 ${row.error ? "bg-red-50/50" : "hover:bg-muted/20"}`}>
                          <td className="px-3 py-2 font-medium text-foreground">{row.mineral || "—"}</td>
                          <td className="px-3 py-2 text-muted-foreground">{row.year ? `${monthLabel(row.month)} ${row.year}` : "—"}</td>
                          <td className="px-3 py-2 text-right text-foreground">{row.value != null ? row.value.toLocaleString() : "—"}</td>
                          <td className="px-3 py-2">
                            <Badge variant={row.dataType === "forecast" ? "secondary" : "default"} className="text-xs">{row.dataType}</Badge>
                          </td>
                          <td className="px-3 py-2">
                            {row.error
                              ? <span className="flex items-center gap-1 text-destructive text-xs"><AlertCircle className="w-3 h-3" /> {row.error}</span>
                              : <span className="flex items-center gap-1 text-green-600 text-xs"><Check className="w-3 h-3" /> OK</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {previewErrors === previewTotal && previewTotal > 0 && (
                  <Alert variant="destructive">
                    <AlertCircle className="h-4 w-4" />
                    <AlertDescription>All rows have errors. Go back and verify your column mapping.</AlertDescription>
                  </Alert>
                )}

                <div className="flex justify-between">
                  <Button variant="outline" onClick={() => setStep(1)}><ChevronLeft className="w-4 h-4 mr-1" /> Back</Button>
                  <Button
                    onClick={handleImport}
                    disabled={importing || previewErrors === previewTotal}
                    className="bg-green-700 hover:bg-green-800 text-white"
                  >
                    {importing
                      ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Importing…</>
                      : <><Check className="w-4 h-4 mr-2" /> Import {previewTotal - previewErrors} Records</>}
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
