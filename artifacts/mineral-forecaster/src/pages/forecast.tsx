import { useState } from "react";
import { 
  useListMinerals, 
  useRunForecast,
  useCreateProductionRecord,
  getListProductionDataQueryKey
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { Checkbox } from "@/components/ui/checkbox";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, Area, ComposedChart } from "recharts";
import { Play, Save, CheckCircle2, ChevronDown, ChevronUp, SlidersHorizontal, BarChart3 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const ECONOMIC_INDICATORS = [
  { key: "lsmIndex",               label: "LSM Index",              description: "Large Scale Manufacturing Index" },
  { key: "electricityProduction",  label: "Electricity Production", description: "Monthly electricity output" },
  { key: "interestRate",           label: "Interest Rate",          description: "Policy interest rate %" },
  { key: "exchangeRate",           label: "Exchange Rate",          description: "PKR / USD exchange rate" },
  { key: "mineralExportValue",     label: "Mineral Exports",        description: "Mineral export value (USD)" },
  { key: "mineralImportValue",     label: "Mineral Imports",        description: "Mineral import value (USD)" },
] as const;

const ALL_INDICATOR_KEYS = ECONOMIC_INDICATORS.map((i) => i.key);

function formatMonth(year: number, month: number) {
  return `${MONTHS[month - 1]} ${year}`;
}

interface LRParams {
  useSeasonalFeatures: boolean;
}

interface HWParams {
  alpha: number;
  beta: number;
  gamma: number;
  period: number;
}

interface ArimaParams {
  p: number;
  d: number;
  useSeasonal: boolean;
}

interface EnsembleParams {
  includeLinear: boolean;
  includeExpSmoothing: boolean;
  includeArima: boolean;
}

const DEFAULT_LR: LRParams = { useSeasonalFeatures: true };
const DEFAULT_HW: HWParams = { alpha: 0.2, beta: 0.05, gamma: 0.15, period: 12 };
const DEFAULT_ARIMA: ArimaParams = { p: 1, d: 1, useSeasonal: true };
const DEFAULT_ENSEMBLE: EnsembleParams = { includeLinear: true, includeExpSmoothing: true, includeArima: true };

function SliderRow({ label, description, value, min, max, step, onChange, format }: {
  label: string;
  description?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <div>
          <span className="text-sm font-medium">{label}</span>
          {description && <p className="text-xs text-muted-foreground">{description}</p>}
        </div>
        <Badge variant="secondary" className="font-mono text-xs min-w-[3.5rem] justify-center">
          {format ? format(value) : value}
        </Badge>
      </div>
      <Slider
        value={[value]}
        min={min}
        max={max}
        step={step}
        onValueChange={([v]) => onChange(v)}
        className="w-full"
      />
      <div className="flex justify-between text-xs text-muted-foreground">
        <span>{format ? format(min) : min}</span>
        <span>{format ? format(max) : max}</span>
      </div>
    </div>
  );
}

function LRParamsPanel({ params, onChange }: { params: LRParams; onChange: (p: LRParams) => void }) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <span className="text-sm font-medium">Seasonal Features</span>
          <p className="text-xs text-muted-foreground">Add sin/cos Fourier terms for 12- and 6-month cycles</p>
        </div>
        <Switch
          checked={params.useSeasonalFeatures}
          onCheckedChange={(v) => onChange({ ...params, useSeasonalFeatures: v })}
        />
      </div>
    </div>
  );
}

function HWParamsPanel({ params, onChange }: { params: HWParams; onChange: (p: HWParams) => void }) {
  const fmt = (v: number) => v.toFixed(2);
  return (
    <div className="space-y-5">
      <SliderRow
        label="Alpha (α) — Level"
        description="Controls how quickly the level adapts to new observations"
        value={params.alpha}
        min={0.01} max={0.99} step={0.01}
        onChange={(v) => onChange({ ...params, alpha: v })}
        format={fmt}
      />
      <SliderRow
        label="Beta (β) — Trend"
        description="Controls how quickly the trend component adapts"
        value={params.beta}
        min={0.01} max={0.99} step={0.01}
        onChange={(v) => onChange({ ...params, beta: v })}
        format={fmt}
      />
      <SliderRow
        label="Gamma (γ) — Seasonal"
        description="Controls how quickly seasonal indices are updated"
        value={params.gamma}
        min={0.01} max={0.99} step={0.01}
        onChange={(v) => onChange({ ...params, gamma: v })}
        format={fmt}
      />
      <SliderRow
        label="Period"
        description="Number of periods in one seasonal cycle (12 = monthly/annual)"
        value={params.period}
        min={2} max={24} step={1}
        onChange={(v) => onChange({ ...params, period: v })}
      />
    </div>
  );
}

function ArimaParamsPanel({ params, onChange }: { params: ArimaParams; onChange: (p: ArimaParams) => void }) {
  return (
    <div className="space-y-5">
      <SliderRow
        label="p — AR Order"
        description="Number of autoregressive (lag) terms"
        value={params.p}
        min={0} max={5} step={1}
        onChange={(v) => onChange({ ...params, p: v })}
      />
      <SliderRow
        label="d — Differencing"
        description="Number of times the series is differenced to make it stationary"
        value={params.d}
        min={0} max={2} step={1}
        onChange={(v) => onChange({ ...params, d: v })}
      />
      <div className="flex items-center justify-between">
        <div>
          <span className="text-sm font-medium">Seasonal Differencing</span>
          <p className="text-xs text-muted-foreground">Apply lag-12 pre-differencing to remove annual seasonality</p>
        </div>
        <Switch
          checked={params.useSeasonal}
          onCheckedChange={(v) => onChange({ ...params, useSeasonal: v })}
        />
      </div>
    </div>
  );
}

function EnsembleParamsPanel({ params, onChange }: { params: EnsembleParams; onChange: (p: EnsembleParams) => void }) {
  const enabledCount = [params.includeLinear, params.includeExpSmoothing, params.includeArima].filter(Boolean).length;

  const toggle = (key: keyof EnsembleParams, val: boolean) => {
    const next = { ...params, [key]: val };
    const anyOn = next.includeLinear || next.includeExpSmoothing || next.includeArima;
    if (!anyOn) return; // prevent disabling all
    onChange(next);
  };

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">
        Select which sub-models to include. The ensemble combines them using R²-weighted averaging.
        {enabledCount < 2 && <span className="text-amber-500"> At least one model must be enabled.</span>}
      </p>
      {([
        ["includeLinear", "Linear Regression", "Trend + Fourier seasonal features"],
        ["includeExpSmoothing", "Holt-Winters", "Triple exponential smoothing"],
        ["includeArima", "ARIMA", "Autoregressive integrated moving average"],
      ] as const).map(([key, label, desc]) => (
        <div key={key} className="flex items-center justify-between">
          <div>
            <span className="text-sm font-medium">{label}</span>
            <p className="text-xs text-muted-foreground">{desc}</p>
          </div>
          <Switch
            checked={params[key]}
            onCheckedChange={(v) => toggle(key, v)}
          />
        </div>
      ))}
    </div>
  );
}

export default function Forecast() {
  const { data: minerals } = useListMinerals();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [mineralId, setMineralId] = useState<string>("");
  const [model, setModel] = useState<string>("ensemble");
  const [useEconomicIndicators, setUseEconomicIndicators] = useState(true);
  const [fromYear, setFromYear] = useState(2025);
  const [fromMonth, setFromMonth] = useState(6);
  const [toYear, setToYear] = useState(2026);
  const [toMonth, setToMonth] = useState(4);
  const [paramsOpen, setParamsOpen] = useState(true);
  const [indicatorsOpen, setIndicatorsOpen] = useState(true);
  const [selectedIndicators, setSelectedIndicators] = useState<string[]>([...ALL_INDICATOR_KEYS]);

  const toggleIndicator = (key: string) => {
    setSelectedIndicators(prev =>
      prev.includes(key)
        ? prev.length > 1 ? prev.filter(k => k !== key) : prev // keep at least one
        : [...prev, key]
    );
  };

  const modelUsesIndicators = model === "linear_regression" || model === "ensemble";

  const [lrParams, setLrParams] = useState<LRParams>(DEFAULT_LR);
  const [hwParams, setHwParams] = useState<HWParams>(DEFAULT_HW);
  const [arimaParams, setArimaParams] = useState<ArimaParams>(DEFAULT_ARIMA);
  const [ensembleParams, setEnsembleParams] = useState<EnsembleParams>(DEFAULT_ENSEMBLE);

  const runForecastMutation = useRunForecast();
  
  const getModelParams = () => {
    if (model === "linear_regression") return { useSeasonalFeatures: lrParams.useSeasonalFeatures };
    if (model === "exponential_smoothing") return { alpha: hwParams.alpha, beta: hwParams.beta, gamma: hwParams.gamma, period: hwParams.period };
    if (model === "arima") return { p: arimaParams.p, d: arimaParams.d, useSeasonal: arimaParams.useSeasonal };
    if (model === "ensemble") return { includeLinear: ensembleParams.includeLinear, includeExpSmoothing: ensembleParams.includeExpSmoothing, includeArima: ensembleParams.includeArima };
    return {};
  };

  const handleRun = () => {
    if (!mineralId) {
      toast({ title: "Please select a mineral", variant: "destructive" });
      return;
    }
    
    runForecastMutation.mutate({
      data: {
        mineralId: parseInt(mineralId, 10),
        model: model as "linear_regression" | "exponential_smoothing" | "arima" | "ensemble",
        fromYear,
        fromMonth,
        toYear,
        toMonth,
        useEconomicIndicators,
        saveResults: false,
        modelParams: getModelParams(),
        selectedIndicators: modelUsesIndicators && useEconomicIndicators ? selectedIndicators : undefined,
      }
    });
  };

  const createRecordMutation = useCreateProductionRecord({
    mutation: {
      onSuccess: () => {}
    }
  });

  const [isSaving, setIsSaving] = useState(false);
  const [savedCount, setSavedCount] = useState(0);

  const handleSave = async () => {
    if (!runForecastMutation.data) return;
    
    setIsSaving(true);
    setSavedCount(0);
    
    try {
      for (const pred of runForecastMutation.data.predictions) {
        await createRecordMutation.mutateAsync({
          data: {
            mineralId: parseInt(mineralId, 10),
            year: pred.year,
            month: pred.month,
            value: pred.value,
            dataType: "forecast",
            confidenceLow: pred.confidenceLow,
            confidenceHigh: pred.confidenceHigh,
            modelUsed: model,
          }
        });
        setSavedCount(prev => prev + 1);
      }
      queryClient.invalidateQueries({ queryKey: getListProductionDataQueryKey() });
      toast({ title: "Forecast saved successfully" });
    } catch {
      toast({ title: "Error saving forecast", variant: "destructive" });
    } finally {
      setIsSaving(false);
    }
  };

  const result = runForecastMutation.data;
  
  const chartData = result?.predictions.map(p => ({
    period: formatMonth(p.year, p.month),
    forecast: p.value,
    confidenceLow: p.confidenceLow,
    confidenceHigh: p.confidenceHigh,
  })) || [];

  const MODEL_LABELS: Record<string, string> = {
    ensemble: "Ensemble",
    linear_regression: "Linear Regression",
    exponential_smoothing: "Holt-Winters",
    arima: "ARIMA",
  };

  return (
    <div className="p-8 space-y-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Run Forecasts</h1>
        <p className="text-muted-foreground mt-2">Configure and run machine learning models to forecast future mineral production.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-1 space-y-4">
          <Card className="h-fit">
            <CardHeader>
              <CardTitle>Model Configuration</CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-2">
                <Label htmlFor="mineral">Mineral</Label>
                <Select value={mineralId} onValueChange={setMineralId}>
                  <SelectTrigger id="mineral">
                    <SelectValue placeholder="Select a mineral" />
                  </SelectTrigger>
                  <SelectContent>
                    {minerals?.map(m => (
                      <SelectItem key={m.id} value={m.id.toString()}>{m.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="model">ML Model</Label>
                <Select value={model} onValueChange={(v) => setModel(v)}>
                  <SelectTrigger id="model">
                    <SelectValue placeholder="Select a model" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ensemble">Ensemble (Best Performance)</SelectItem>
                    <SelectItem value="linear_regression">Linear Regression</SelectItem>
                    <SelectItem value="exponential_smoothing">Exponential Smoothing</SelectItem>
                    <SelectItem value="arima">ARIMA</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center space-x-2">
                <Switch id="use-econ" checked={useEconomicIndicators} onCheckedChange={setUseEconomicIndicators} />
                <Label htmlFor="use-econ" className="cursor-pointer">Use Economic Indicators</Label>
              </div>
              
              <div className="space-y-2">
                <Label>Forecast Period</Label>
                <div className="space-y-2">
                  <div className="grid items-center gap-2" style={{ gridTemplateColumns: "3rem 1fr 1fr" }}>
                    <span className="text-xs text-muted-foreground font-medium">From</span>
                    <Select value={String(fromYear)} onValueChange={v => setFromYear(parseInt(v))}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {[2023,2024,2025,2026,2027].map(y => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <Select value={String(fromMonth)} onValueChange={v => setFromMonth(parseInt(v))}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {MONTHS.map((name, i) => <SelectItem key={i+1} value={String(i+1)}>{name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid items-center gap-2" style={{ gridTemplateColumns: "3rem 1fr 1fr" }}>
                    <span className="text-xs text-muted-foreground font-medium">To</span>
                    <Select value={String(toYear)} onValueChange={v => setToYear(parseInt(v))}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {[2023,2024,2025,2026,2027].map(y => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <Select value={String(toMonth)} onValueChange={v => setToMonth(parseInt(v))}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {MONTHS.map((name, i) => <SelectItem key={i+1} value={String(i+1)}>{name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>

              <Button className="w-full" onClick={handleRun} disabled={runForecastMutation.isPending}>
                {runForecastMutation.isPending ? "Running Model..." : (
                  <>
                    <Play className="mr-2 h-4 w-4" />
                    Run Forecast
                  </>
                )}
              </Button>
            </CardContent>
          </Card>

          {modelUsesIndicators && useEconomicIndicators && (
            <Card>
              <Collapsible open={indicatorsOpen} onOpenChange={setIndicatorsOpen}>
                <CardHeader className="pb-3">
                  <CollapsibleTrigger className="w-full">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <BarChart3 className="h-4 w-4 text-muted-foreground" />
                        <CardTitle className="text-base">Economic Indicators</CardTitle>
                        <Badge variant="secondary" className="text-xs font-mono">
                          {selectedIndicators.length}/{ECONOMIC_INDICATORS.length}
                        </Badge>
                      </div>
                      {indicatorsOpen ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
                    </div>
                  </CollapsibleTrigger>
                </CardHeader>
                <CollapsibleContent>
                  <CardContent className="pt-0 space-y-3">
                    <p className="text-xs text-muted-foreground">
                      Choose which indicators to include as features in the model.
                    </p>
                    {ECONOMIC_INDICATORS.map(({ key, label, description }) => (
                      <div key={key} className="flex items-start gap-3">
                        <Checkbox
                          id={`ind-${key}`}
                          checked={selectedIndicators.includes(key)}
                          onCheckedChange={() => toggleIndicator(key)}
                          className="mt-0.5"
                        />
                        <label htmlFor={`ind-${key}`} className="cursor-pointer leading-none">
                          <span className="text-sm font-medium">{label}</span>
                          <p className="text-xs text-muted-foreground mt-0.5">{description}</p>
                        </label>
                      </div>
                    ))}
                    <div className="flex gap-2 pt-1">
                      <Button variant="ghost" size="sm" className="text-xs h-7 px-2"
                        onClick={() => setSelectedIndicators([...ALL_INDICATOR_KEYS])}>
                        Select all
                      </Button>
                      <Button variant="ghost" size="sm" className="text-xs h-7 px-2"
                        onClick={() => setSelectedIndicators([ALL_INDICATOR_KEYS[0]])}>
                        Clear
                      </Button>
                    </div>
                  </CardContent>
                </CollapsibleContent>
              </Collapsible>
            </Card>
          )}

          <Card>
            <Collapsible open={paramsOpen} onOpenChange={setParamsOpen}>
              <CardHeader className="pb-3">
                <CollapsibleTrigger className="w-full">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <SlidersHorizontal className="h-4 w-4 text-muted-foreground" />
                      <CardTitle className="text-base">
                        {MODEL_LABELS[model] ?? "Model"} Parameters
                      </CardTitle>
                    </div>
                    {paramsOpen ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
                  </div>
                </CollapsibleTrigger>
              </CardHeader>
              <CollapsibleContent>
                <CardContent className="pt-0">
                  {model === "linear_regression" && (
                    <LRParamsPanel params={lrParams} onChange={setLrParams} />
                  )}
                  {model === "exponential_smoothing" && (
                    <HWParamsPanel params={hwParams} onChange={setHwParams} />
                  )}
                  {model === "arima" && (
                    <ArimaParamsPanel params={arimaParams} onChange={setArimaParams} />
                  )}
                  {model === "ensemble" && (
                    <EnsembleParamsPanel params={ensembleParams} onChange={setEnsembleParams} />
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    className="mt-4 text-xs text-muted-foreground"
                    onClick={() => {
                      if (model === "linear_regression") setLrParams(DEFAULT_LR);
                      if (model === "exponential_smoothing") setHwParams(DEFAULT_HW);
                      if (model === "arima") setArimaParams(DEFAULT_ARIMA);
                      if (model === "ensemble") setEnsembleParams(DEFAULT_ENSEMBLE);
                    }}
                  >
                    Reset to defaults
                  </Button>
                </CardContent>
              </CollapsibleContent>
            </Collapsible>
          </Card>
        </div>

        <div className="lg:col-span-2 space-y-8">
          {result ? (
            <>
              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <div>
                    <CardTitle>Forecast Results: {result.mineralName}</CardTitle>
                    <CardDescription>Model: {result.model}</CardDescription>
                  </div>
                  <Button variant="outline" onClick={handleSave} disabled={isSaving || savedCount === result.predictions.length}>
                    {isSaving ? "Saving..." : savedCount > 0 ? <><CheckCircle2 className="mr-2 h-4 w-4 text-green-500" /> Saved</> : <><Save className="mr-2 h-4 w-4" /> Save Forecast</>}
                  </Button>
                </CardHeader>
                <CardContent>
                  <div className="h-[400px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={chartData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.2} vertical={false} />
                        <XAxis dataKey="period" tick={{ fontSize: 12 }} tickMargin={10} minTickGap={30} />
                        <YAxis tick={{ fontSize: 12 }} tickFormatter={(val) => val.toLocaleString()} />
                        <Tooltip 
                          formatter={(value: number, name: string) => [value.toLocaleString(), name === 'forecast' ? 'Forecast' : name]}
                          labelStyle={{ color: 'black' }}
                        />
                        <Legend />
                        <Area type="monotone" dataKey="confidenceHigh" stroke="none" fill="hsl(var(--chart-1))" fillOpacity={0.1} />
                        <Area type="monotone" dataKey="confidenceLow" stroke="none" fill="hsl(var(--background))" fillOpacity={1} />
                        <Line type="monotone" dataKey="forecast" stroke="hsl(var(--chart-1))" strokeWidth={2} strokeDasharray="5 5" dot={{ r: 4 }} activeDot={{ r: 6 }} />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                </CardContent>
              </Card>
              
              <Card>
                <CardHeader>
                  <CardTitle>Model Metrics</CardTitle>
                  <CardDescription>Performance on training holdout ({result.metrics.trainingPeriod})</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-muted-foreground">MAE</p>
                      <p className="text-2xl font-bold font-mono">{result.metrics.mae?.toLocaleString() || "N/A"}</p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-muted-foreground">RMSE</p>
                      <p className="text-2xl font-bold font-mono">{result.metrics.rmse?.toLocaleString() || "N/A"}</p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-muted-foreground">MAPE</p>
                      <p className="text-2xl font-bold font-mono">{result.metrics.mape !== undefined && result.metrics.mape !== null ? `${result.metrics.mape.toFixed(2)}%` : "N/A"}</p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-muted-foreground">R² Score</p>
                      <p className="text-2xl font-bold font-mono">{result.metrics.r2?.toFixed(4) || "N/A"}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </>
          ) : (
            <div className="h-full min-h-[400px] border border-dashed rounded-lg flex items-center justify-center bg-muted/20">
              <div className="text-center">
                <Play className="h-10 w-10 text-muted-foreground opacity-20 mx-auto mb-4" />
                <p className="text-muted-foreground">Configure and run a model to see results</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
