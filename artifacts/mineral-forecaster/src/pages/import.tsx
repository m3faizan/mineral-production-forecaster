import { useState, useRef, useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Upload, FileSpreadsheet, ChevronRight, ChevronLeft, Check, AlertCircle, X, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useToast } from "@/hooks/use-toast";
import { useListMinerals } from "@workspace/api-client-react";

const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

function monthLabel(m: number) {
  return MONTHS[(m - 1) % 12] || String(m);
}

type ParsedFile = {
  columns: string[];
  sample: unknown[][];
  totalRows: number;
};

type ColumnMapping = {
  mineral: string;
  year: string;
  month: string;
  value: string;
  dataType: string;
  unit: string;
  notes: string;
};

type PreviewRow = {
  mineral: string;
  year: number;
  month: number;
  value: number;
  dataType: string;
  error?: string;
};

const STEP_LABELS = ["Upload File", "Map Columns", "Preview & Import"];
const NONE = "__none__";

export default function ImportPage() {
  const [step, setStep] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [parsed, setParsed] = useState<ParsedFile | null>(null);
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);

  const [mapping, setMapping] = useState<ColumnMapping>({
    mineral: NONE,
    year: NONE,
    month: NONE,
    value: NONE,
    dataType: NONE,
    unit: NONE,
    notes: NONE,
  });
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

  const getApiBase = () => {
    const base = import.meta.env.BASE_URL?.replace(/\/$/, "") || "";
    return `${base}/api`;
  };

  const handleFileDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const dropped = e.dataTransfer.files[0];
    if (dropped) acceptFile(dropped);
  }, []);

  const acceptFile = (f: File) => {
    const ext = f.name.split(".").pop()?.toLowerCase();
    if (!["csv", "xlsx", "xls"].includes(ext ?? "")) {
      setParseError("Only CSV, XLS, or XLSX files are supported.");
      return;
    }
    setFile(f);
    setParseError(null);
    setParsed(null);
  };

  const handleParse = async () => {
    if (!file) return;
    setParsing(true);
    setParseError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(`${getApiBase()}/import/parse`, { method: "POST", body: form });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Parse failed");
      }
      const data: ParsedFile = await res.json();
      if (data.columns.length === 0) throw new Error("No columns detected in file");
      setParsed(data);
      setStep(1);
    } catch (e: unknown) {
      setParseError(e instanceof Error ? e.message : "Unknown error");
    } finally {
      setParsing(false);
    }
  };

  const canProceedToPreview = () => {
    if (!parsed) return false;
    if (mapping.year === NONE || mapping.month === NONE || mapping.value === NONE) return false;
    if (mapping.mineral === NONE && !defaultMineralId) return false;
    return true;
  };

  const handlePreview = async () => {
    if (!file || !parsed) return;
    setPreviewing(true);
    try {
      const cleanMapping = Object.fromEntries(
        Object.entries(mapping).filter(([, v]) => v !== NONE)
      );
      const form = new FormData();
      form.append("file", file);
      form.append("mapping", JSON.stringify(cleanMapping));
      if (defaultMineralId) form.append("defaultMineralId", defaultMineralId);
      form.append("defaultDataType", defaultDataType);
      form.append("defaultUnit", defaultUnit);

      const res = await fetch(`${getApiBase()}/import/preview`, { method: "POST", body: form });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Preview failed");
      }
      const data = await res.json();
      setPreview(data.preview || []);
      setPreviewTotal(data.totalRows || 0);
      setPreviewErrors(data.errorCount || 0);
      setStep(2);
    } catch (e: unknown) {
      toast({ title: "Preview failed", description: e instanceof Error ? e.message : "Unknown error", variant: "destructive" });
    } finally {
      setPreviewing(false);
    }
  };

  const handleImport = async () => {
    if (!file) return;
    setImporting(true);
    try {
      const cleanMapping = Object.fromEntries(
        Object.entries(mapping).filter(([, v]) => v !== NONE)
      );
      const form = new FormData();
      form.append("file", file);
      form.append("mapping", JSON.stringify(cleanMapping));
      if (defaultMineralId) form.append("defaultMineralId", defaultMineralId);
      form.append("defaultDataType", defaultDataType);
      form.append("defaultUnit", defaultUnit);

      const res = await fetch(`${getApiBase()}/import/confirm`, { method: "POST", body: form });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Import failed");
      }
      const data = await res.json();
      setImportResult(data);
      await queryClient.invalidateQueries();
      toast({ title: `Import complete — ${data.inserted} records added`, description: data.skipped > 0 ? `${data.skipped} rows skipped due to invalid data` : undefined });
    } catch (e: unknown) {
      toast({ title: "Import failed", description: e instanceof Error ? e.message : "Unknown error", variant: "destructive" });
    } finally {
      setImporting(false);
    }
  };

  const reset = () => {
    setStep(0);
    setFile(null);
    setParsed(null);
    setParseError(null);
    setMapping({ mineral: NONE, year: NONE, month: NONE, value: NONE, dataType: NONE, unit: NONE, notes: NONE });
    setDefaultMineralId("");
    setDefaultDataType("actual");
    setDefaultUnit("Metric Tonnes");
    setPreview([]);
    setPreviewErrors(0);
    setPreviewTotal(0);
    setImportResult(null);
  };

  const colOptions = parsed?.columns ?? [];

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <div className="mb-6">
        <h1 className="text-3xl font-bold text-foreground">Bulk Import</h1>
        <p className="text-muted-foreground mt-1">Upload a CSV or Excel file to import production data records.</p>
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
            <CardTitle>Upload File</CardTitle>
            <CardDescription>Supported formats: CSV, XLS, XLSX — up to 10 MB</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div
              className={`border-2 border-dashed rounded-lg p-12 text-center transition-colors cursor-pointer ${
                dragging ? "border-primary bg-primary/5" : "border-border hover:border-primary/50"
              }`}
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleFileDrop}
              onClick={() => fileInputRef.current?.click()}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.xlsx,.xls"
                className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) acceptFile(f); }}
              />
              {file ? (
                <div className="flex flex-col items-center gap-3">
                  <FileSpreadsheet className="w-12 h-12 text-primary" />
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
                  <Upload className="w-12 h-12 text-muted-foreground" />
                  <div>
                    <p className="font-semibold text-foreground">Drop your file here or click to browse</p>
                    <p className="text-sm text-muted-foreground">CSV, XLS, XLSX</p>
                  </div>
                </div>
              )}
            </div>

            {parseError && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{parseError}</AlertDescription>
              </Alert>
            )}

            <div className="bg-muted/40 rounded-md p-4 text-sm space-y-1">
              <p className="font-medium text-foreground">Expected column types in your file:</p>
              <ul className="text-muted-foreground list-disc list-inside space-y-0.5">
                <li><strong>Mineral</strong> — name (e.g. "Coal") or leave out and select below</li>
                <li><strong>Year</strong> — numeric (e.g. 2024)</li>
                <li><strong>Month</strong> — numeric 1–12 or abbreviated name (Jan, Feb…)</li>
                <li><strong>Value</strong> — production quantity (numeric)</li>
                <li><strong>Data Type</strong> — "actual" or "forecast" (optional)</li>
              </ul>
            </div>

            <div className="flex justify-end">
              <Button onClick={handleParse} disabled={!file || parsing}>
                {parsing ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Parsing…</> : <>Next <ChevronRight className="w-4 h-4 ml-1" /></>}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {step === 1 && parsed && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Map Columns</CardTitle>
              <CardDescription>
                Your file has <strong>{parsed.columns.length}</strong> columns and <strong>{parsed.totalRows}</strong> data rows.
                Match each field to the correct column.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(["year","month","value"] as const).map((field) => (
                  <div key={field} className="space-y-1.5">
                    <Label className="flex items-center gap-1">
                      {field.charAt(0).toUpperCase() + field.slice(1)}
                      <Badge variant="destructive" className="text-[10px] px-1 py-0">required</Badge>
                    </Label>
                    <Select value={mapping[field]} onValueChange={(v) => setMapping(m => ({ ...m, [field]: v }))}>
                      <SelectTrigger><SelectValue placeholder="Select column" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NONE}>— not mapped —</SelectItem>
                        {colOptions.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                ))}
                <div className="space-y-1.5">
                  <Label>Mineral Column <span className="text-muted-foreground text-xs">(or select default below)</span></Label>
                  <Select value={mapping.mineral} onValueChange={(v) => setMapping(m => ({ ...m, mineral: v }))}>
                    <SelectTrigger><SelectValue placeholder="Select column" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>— use default mineral —</SelectItem>
                      {colOptions.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Data Type Column <span className="text-muted-foreground text-xs">(or select default below)</span></Label>
                  <Select value={mapping.dataType} onValueChange={(v) => setMapping(m => ({ ...m, dataType: v }))}>
                    <SelectTrigger><SelectValue placeholder="Select column" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>— use default data type —</SelectItem>
                      {colOptions.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Notes Column <span className="text-muted-foreground text-xs">(optional)</span></Label>
                  <Select value={mapping.notes} onValueChange={(v) => setMapping(m => ({ ...m, notes: v }))}>
                    <SelectTrigger><SelectValue placeholder="Select column" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>— not mapped —</SelectItem>
                      {colOptions.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="border-t pt-4">
                <p className="text-sm font-medium text-foreground mb-3">Defaults (used when columns are not mapped)</p>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <Label>Default Mineral</Label>
                    <Select value={defaultMineralId} onValueChange={setDefaultMineralId}>
                      <SelectTrigger><SelectValue placeholder="Select mineral" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="">— none —</SelectItem>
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
                <div className="bg-muted/40 px-3 py-2 text-xs font-medium text-muted-foreground">File Preview (first 5 rows)</div>
                <div className="overflow-x-auto">
                  <table className="text-xs w-full">
                    <thead>
                      <tr className="border-b">
                        {parsed.columns.map((c) => (
                          <th key={c} className="px-3 py-2 text-left font-medium text-foreground whitespace-nowrap">{c}</th>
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
                <Button variant="outline" onClick={() => setStep(0)}>
                  <ChevronLeft className="w-4 h-4 mr-1" /> Back
                </Button>
                <Button onClick={handlePreview} disabled={!canProceedToPreview() || previewing}>
                  {previewing ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Building preview…</> : <>Preview Import <ChevronRight className="w-4 h-4 ml-1" /></>}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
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
                  <p className="text-muted-foreground mt-1">
                    {importResult.skipped > 0 && `${importResult.skipped} rows were skipped due to missing or invalid data.`}
                  </p>
                </div>
                <div className="flex gap-3 mt-2">
                  <Button variant="outline" onClick={reset}>Import Another File</Button>
                  <Button onClick={() => window.location.href = import.meta.env.BASE_URL + "production"}>View Production Data</Button>
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>Preview & Confirm</CardTitle>
                <CardDescription>
                  Showing first {preview.length} of <strong>{previewTotal}</strong> rows.
                  {previewErrors > 0 && <span className="text-destructive ml-2">{previewErrors} rows have issues and will be skipped.</span>}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-3 gap-4 pb-2">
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
                            <Badge variant={row.dataType === "forecast" ? "secondary" : "default"} className="text-xs">
                              {row.dataType}
                            </Badge>
                          </td>
                          <td className="px-3 py-2">
                            {row.error
                              ? <span className="flex items-center gap-1 text-destructive text-xs"><AlertCircle className="w-3 h-3" /> {row.error}</span>
                              : <span className="flex items-center gap-1 text-green-600 text-xs"><Check className="w-3 h-3" /> OK</span>
                            }
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {previewErrors === previewTotal && previewTotal > 0 && (
                  <Alert variant="destructive">
                    <AlertCircle className="h-4 w-4" />
                    <AlertDescription>All rows have errors. Please go back and check your column mapping.</AlertDescription>
                  </Alert>
                )}

                <div className="flex justify-between">
                  <Button variant="outline" onClick={() => setStep(1)}>
                    <ChevronLeft className="w-4 h-4 mr-1" /> Back
                  </Button>
                  <Button
                    onClick={handleImport}
                    disabled={importing || previewErrors === previewTotal}
                    className="bg-green-700 hover:bg-green-800 text-white"
                  >
                    {importing
                      ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Importing…</>
                      : <><Check className="w-4 h-4 mr-2" /> Import {previewTotal - previewErrors} Records</>
                    }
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
