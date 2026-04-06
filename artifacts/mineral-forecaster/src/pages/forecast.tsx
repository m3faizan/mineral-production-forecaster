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

// ─── param interfaces ────────────────────────────────────────────────────────

interface LRParams { useSeasonalFeatures: boolean }
interface HWParams { alpha: number; beta: number; gamma: number; period: number }
interface ArimaParams { p: number; d: number; useSeasonal: boolean }
interface SarimaParams { p: number; d: number; q: number; useSeasonal: boolean }
interface ThetaParams { thetaValue: number }
interface ProphetParams { nChangepoints: number; changepointScale: number; fourierOrder: number }
interface EnsembleParams {
  includeLinear: boolean;
  includeExpSmoothing: boolean;
  includeArima: boolean;
  includeSarima: boolean;
  includeTheta: boolean;
  includeProphet: boolean;
}

const DEFAULT_LR: LRParams = { useSeasonalFeatures: true };
const DEFAULT_HW: HWParams = { alpha: 0.2, beta: 0.05, gamma: 0.15, period: 12 };
const DEFAULT_ARIMA: ArimaParams = { p: 1, d: 1, useSeasonal: true };
const DEFAULT_SARIMA: SarimaParams = { p: 1, d: 1, q: 1, useSeasonal: true };
const DEFAULT_THETA: ThetaParams = { thetaValue: 2 };
const DEFAULT_PROPHET: ProphetParams = { nChangepoints: 5, changepointScale: 0.5, fourierOrder: 3 };
const DEFAULT_ENSEMBLE: EnsembleParams = {
  includeLinear: true,
  includeExpSmoothing: true,
  includeArima: true,
  includeSarima: false,
  includeTheta: false,
  includeProphet: false,
};

// ─── shared slider component ─────────────────────────────────────────────────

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
      <Slider value={[value]} min={min} max={max} step={step}
        onValueChange={([v]) => onChange(v)} className="w-full" />
      <div className="flex justify-between text-xs text-muted-foreground">
        <span>{format ? format(min) : min}</span>
        <span>{format ? format(max) : max}</span>
      </div>
    </div>
  );
}

// ─── param panels ─────────────────────────────────────────────────────────────

function LRParamsPanel({ params, onChange }: { params: LRParams; onChange: (p: LRParams) => void }) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <span className="text-sm font-medium">Seasonal Features</span>
          <p className="text-xs text-muted-foreground">Add sin/cos Fourier terms for 12- and 6-month cycles</p>
        </div>
        <Switch checked={params.useSeasonalFeatures}
          onCheckedChange={(v) => onChange({ ...params, useSeasonalFeatures: v })} />
      </div>
    </div>
  );
}

function HWParamsPanel({ params, onChange }: { params: HWParams; onChange: (p: HWParams) => void }) {
  const fmt = (v: number) => v.toFixed(2);
  return (
    <div className="space-y-5">
      <SliderRow label="Alpha (α) — Level" description="Controls how quickly the level adapts to new observations"
        value={params.alpha} min={0.01} max={0.99} step={0.01}
        onChange={(v) => onChange({ ...params, alpha: v })} format={fmt} />
      <SliderRow label="Beta (β) — Trend" description="Controls how quickly the trend component adapts"
        value={params.beta} min={0.01} max={0.99} step={0.01}
        onChange={(v) => onChange({ ...params, beta: v })} format={fmt} />
      <SliderRow label="Gamma (γ) — Seasonal" description="Controls how quickly seasonal indices are updated"
        value={params.gamma} min={0.01} max={0.99} step={0.01}
        onChange={(v) => onChange({ ...params, gamma: v })} format={fmt} />
      <SliderRow label="Period" description="Periods per seasonal cycle (12 = monthly/annual)"
        value={params.period} min={2} max={24} step={1}
        onChange={(v) => onChange({ ...params, period: v })} />
    </div>
  );
}

function ArimaParamsPanel({ params, onChange }: { params: ArimaParams; onChange: (p: ArimaParams) => void }) {
  return (
    <div className="space-y-5">
      <SliderRow label="p — AR Order" description="Number of autoregressive lag terms"
        value={params.p} min={0} max={5} step={1}
        onChange={(v) => onChange({ ...params, p: v })} />
      <SliderRow label="d — Differencing" description="Times the series is differenced for stationarity"
        value={params.d} min={0} max={2} step={1}
        onChange={(v) => onChange({ ...params, d: v })} />
      <div className="flex items-center justify-between">
        <div>
          <span className="text-sm font-medium">Seasonal Differencing</span>
          <p className="text-xs text-muted-foreground">Lag-12 pre-differencing to remove annual seasonality</p>
        </div>
        <Switch checked={params.useSeasonal}
          onCheckedChange={(v) => onChange({ ...params, useSeasonal: v })} />
      </div>
    </div>
  );
}

function SarimaParamsPanel({ params, onChange }: { params: SarimaParams; onChange: (p: SarimaParams) => void }) {
  return (
    <div className="space-y-5">
      <SliderRow label="p — AR Order" description="Number of autoregressive lag terms"
        value={params.p} min={0} max={4} step={1}
        onChange={(v) => onChange({ ...params, p: v })} />
      <SliderRow label="d — Differencing" description="Times the series is differenced for stationarity"
        value={params.d} min={0} max={2} step={1}
        onChange={(v) => onChange({ ...params, d: v })} />
      <SliderRow label="q — MA Order" description="Number of moving average terms (residual correction)"
        value={params.q} min={0} max={3} step={1}
        onChange={(v) => onChange({ ...params, q: v })} />
      <div className="flex items-center justify-between">
        <div>
          <span className="text-sm font-medium">Seasonal Differencing</span>
          <p className="text-xs text-muted-foreground">Lag-12 pre-differencing to remove annual seasonality</p>
        </div>
        <Switch checked={params.useSeasonal}
          onCheckedChange={(v) => onChange({ ...params, useSeasonal: v })} />
      </div>
    </div>
  );
}

function ThetaParamsPanel({ params, onChange }: { params: ThetaParams; onChange: (p: ThetaParams) => void }) {
  return (
    <div className="space-y-5">
      <p className="text-xs text-muted-foreground">
        The Theta method decomposes the series into two "theta lines" capturing level and trend,
        then combines their forecasts. θ=2 is the M3 competition winner setting.
      </p>
      <SliderRow label="Theta (θ)" description="Controls how much the trend component is amplified (2 = standard)"
        value={params.thetaValue} min={1.1} max={5} step={0.1}
        onChange={(v) => onChange({ ...params, thetaValue: v })}
        format={(v) => v.toFixed(1)} />
    </div>
  );
}

function ProphetParamsPanel({ params, onChange }: { params: ProphetParams; onChange: (p: ProphetParams) => void }) {
  return (
    <div className="space-y-5">
      <p className="text-xs text-muted-foreground">
        Prophet-Lite fits a piecewise linear trend with automatic regime changepoints
        plus Fourier seasonality — ideal for oil/gas/mineral production with structural shifts.
      </p>
      <SliderRow label="Changepoints" description="Number of potential trend inflection points"
        value={params.nChangepoints} min={0} max={10} step={1}
        onChange={(v) => onChange({ ...params, nChangepoints: v })} />
      <SliderRow label="Changepoint Flexibility"
        description="Higher = trend bends more freely at changepoints (0.01 = rigid, 5 = very flexible)"
        value={params.changepointScale} min={0.01} max={5} step={0.01}
        onChange={(v) => onChange({ ...params, changepointScale: v })}
        format={(v) => v.toFixed(2)} />
      <SliderRow label="Fourier Order" description="Complexity of the seasonal pattern (higher = more wiggly)"
        value={params.fourierOrder} min={1} max={6} step={1}
        onChange={(v) => onChange({ ...params, fourierOrder: v })} />
    </div>
  );
}

function EnsembleParamsPanel({ params, onChange }: { params: EnsembleParams; onChange: (p: EnsembleParams) => void }) {
  const keys: (keyof EnsembleParams)[] = [
    "includeLinear", "includeExpSmoothing", "includeArima",
    "includeSarima", "includeTheta", "includeProphet",
  ];
  const enabledCount = keys.filter((k) => params[k]).length;

  const toggle = (key: keyof EnsembleParams, val: boolean) => {
    const next = { ...params, [key]: val };
    const anyOn = keys.some((k) => next[k]);
    if (!anyOn) return;
    onChange(next);
  };

  const models: Array<[keyof EnsembleParams, string, string]> = [
    ["includeLinear",       "Linear Regression", "Trend + Fourier seasonality + economic indicators"],
    ["includeExpSmoothing", "Holt-Winters",       "Triple exponential smoothing (additive)"],
    ["includeArima",        "ARIMA",              "Autoregressive integrated moving average"],
    ["includeSarima",       "SARIMA",             "ARIMA + Moving Average terms (smoother forecasts)"],
    ["includeTheta",        "Theta Method",       "M3-competition winner — SES + linear drift"],
    ["includeProphet",      "Prophet-Lite",       "Piecewise linear trend with changepoints"],
  ];

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">
        R²-weighted combination of selected sub-models. The best-fitting model gets the most influence.
        {enabledCount < 2 && <span className="text-amber-500"> Enable at least one model.</span>}
      </p>
      {models.map(([key, label, desc]) => (
        <div key={key} className="flex items-center justify-between">
          <div>
            <span className="text-sm font-medium">{label}</span>
            <p className="text-xs text-muted-foreground">{desc}</p>
          </div>
          <Switch checked={params[key] as boolean}
            onCheckedChange={(v) => toggle(key, v)} />
        </div>
      ))}
    </div>
  );
}

// ─── main page ───────────────────────────────────────────────────────────────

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
        ? prev.length > 1 ? prev.filter(k => k !== key) : prev
        : [...prev, key]
    );
  };

  const modelUsesIndicators = model === "linear_regression" || model === "ensemble";

  const [lrParams,       setLrParams]       = useState<LRParams>(DEFAULT_LR);
  const [hwParams,       setHwParams]       = useState<HWParams>(DEFAULT_HW);
  const [arimaParams,    setArimaParams]    = useState<ArimaParams>(DEFAULT_ARIMA);
  const [sarimaParams,   setSarimaParams]   = useState<SarimaParams>(DEFAULT_SARIMA);
  const [thetaParams,    setThetaParams]    = useState<ThetaParams>(DEFAULT_THETA);
  const [prophetParams,  setProphetParams]  = useState<ProphetParams>(DEFAULT_PROPHET);
  const [ensembleParams, setEnsembleParams] = useState<EnsembleParams>(DEFAULT_ENSEMBLE);

  const runForecastMutation = useRunForecast();

  const getModelParams = () => {
    if (model === "linear_regression")    return { useSeasonalFeatures: lrParams.useSeasonalFeatures };
    if (model === "exponential_smoothing") return { alpha: hwParams.alpha, beta: hwParams.beta, gamma: hwParams.gamma, period: hwParams.period };
    if (model === "arima")   return { p: arimaParams.p, d: arimaParams.d, useSeasonal: arimaParams.useSeasonal };
    if (model === "sarima")  return { p: sarimaParams.p, d: sarimaParams.d, q: sarimaParams.q, useSeasonal: sarimaParams.useSeasonal };
    if (model === "theta")   return { thetaValue: thetaParams.thetaValue };
    if (model === "prophet") return { nChangepoints: prophetParams.nChangepoints, changepointScale: prophetParams.changepointScale, fourierOrder: prophetParams.fourierOrder };
    if (model === "ensemble") return {
      includeLinear: ensembleParams.includeLinear,
      includeExpSmoothing: ensembleParams.includeExpSmoothing,
      includeArima: ensembleParams.includeArima,
      includeSarima: ensembleParams.includeSarima,
      includeTheta: ensembleParams.includeTheta,
      includeProphet: ensembleParams.includeProphet,
    };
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
        model: model as "linear_regression" | "exponential_smoothing" | "arima" | "sarima" | "theta" | "prophet" | "ensemble",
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

  const createRecordMutation = useCreateProductionRecord({ mutation: { onSuccess: () => {} } });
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
    ensemble:              "Ensemble",
    linear_regression:     "Linear Regression",
    exponential_smoothing: "Holt-Winters",
    arima:                 "ARIMA",
    sarima:                "SARIMA",
    theta:                 "Theta Method",
    prophet:               "Prophet-Lite",
  };

  const handleResetDefaults = () => {
    if (model === "linear_regression")    setLrParams(DEFAULT_LR);
    if (model === "exponential_smoothing") setHwParams(DEFAULT_HW);
    if (model === "arima")    setArimaParams(DEFAULT_ARIMA);
    if (model === "sarima")   setSarimaParams(DEFAULT_SARIMA);
    if (model === "theta")    setThetaParams(DEFAULT_THETA);
    if (model === "prophet")  setProphetParams(DEFAULT_PROPHET);
    if (model === "ensemble") setEnsembleParams(DEFAULT_ENSEMBLE);
  };

  return (
    <div className="p-8 space-y-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Run Forecasts</h1>
        <p className="text-muted-foreground mt-2">Configure and run ML models to forecast mineral, oil, and gas production.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-1 space-y-4">
          <Card className="h-fit">
            <CardHeader>
              <CardTitle>Model Configuration</CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-2">
                <Label htmlFor="mineral">Mineral / Resource</Label>
                <Select value={mineralId} onValueChange={setMineralId}>
                  <SelectTrigger id="mineral">
                    <SelectValue placeholder="Select a resource" />
                  </SelectTrigger>
                  <SelectContent>
                    {minerals?.map(m => (
                      <SelectItem key={m.id} value={m.id.toString()}>{m.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="model">Forecasting Model</Label>
                <Select value={model} onValueChange={(v) => setModel(v)}>
                  <SelectTrigger id="model">
                    <SelectValue placeholder="Select a model" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ensemble">Ensemble — R²-Weighted Combination</SelectItem>
                    <SelectItem value="linear_regression">Linear Regression + Seasonality</SelectItem>
                    <SelectItem value="exponential_smoothing">Holt-Winters (Triple ETS)</SelectItem>
                    <SelectItem value="arima">ARIMA — Autoregressive</SelectItem>
                    <SelectItem value="sarima">SARIMA — AR + Moving Average</SelectItem>
                    <SelectItem value="theta">Theta Method — M3 Winner</SelectItem>
                    <SelectItem value="prophet">Prophet-Lite — Changepoint Trend</SelectItem>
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
                        {[2023,2024,2025,2026,2027,2028,2030].map(y => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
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
                        {[2023,2024,2025,2026,2027,2028,2030].map(y => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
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
                  <><Play className="mr-2 h-4 w-4" />Run Forecast</>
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
                      Choose which indicators to include as model features.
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
                  {model === "linear_regression"    && <LRParamsPanel     params={lrParams}       onChange={setLrParams}       />}
                  {model === "exponential_smoothing" && <HWParamsPanel     params={hwParams}       onChange={setHwParams}       />}
                  {model === "arima"                 && <ArimaParamsPanel  params={arimaParams}    onChange={setArimaParams}    />}
                  {model === "sarima"                && <SarimaParamsPanel params={sarimaParams}   onChange={setSarimaParams}   />}
                  {model === "theta"                 && <ThetaParamsPanel  params={thetaParams}    onChange={setThetaParams}    />}
                  {model === "prophet"               && <ProphetParamsPanel params={prophetParams} onChange={setProphetParams}  />}
                  {model === "ensemble"              && <EnsembleParamsPanel params={ensembleParams} onChange={setEnsembleParams} />}
                  <Button variant="ghost" size="sm" className="mt-4 text-xs text-muted-foreground"
                    onClick={handleResetDefaults}>
                    Reset to defaults
                  </Button>
                </CardContent>
              </CollapsibleContent>
            </Collapsible>
          </Card>
        </div>

        <div className="lg:col-span-2 space-y-8">
          {runForecastMutation.isError && (
            <Card className="border-destructive/40 bg-destructive/5">
              <CardContent className="pt-6">
                <p className="text-destructive text-sm font-medium">
                  {(runForecastMutation.error as Error)?.message ?? "Forecast failed — check parameters and try again."}
                </p>
              </CardContent>
            </Card>
          )}

          {result ? (
            <>
              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <div>
                    <CardTitle>Forecast Results: {result.mineralName}</CardTitle>
                    <CardDescription>
                      {MODEL_LABELS[result.model] ?? result.model} · {result.predictions.length} months
                    </CardDescription>
                  </div>
                  <Button variant="outline" onClick={handleSave}
                    disabled={isSaving || savedCount === result.predictions.length}>
                    {isSaving
                      ? "Saving..."
                      : savedCount > 0
                        ? <><CheckCircle2 className="mr-2 h-4 w-4 text-primary" /> Saved</>
                        : <><Save className="mr-2 h-4 w-4" /> Save Forecast</>}
                  </Button>
                </CardHeader>
                <CardContent>
                  <div className="h-[400px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={chartData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.15} vertical={false} />
                        <XAxis dataKey="period" tick={{ fontSize: 11 }} tickMargin={10} minTickGap={30} />
                        <YAxis tick={{ fontSize: 11 }} tickFormatter={(val) => val.toLocaleString()} />
                        <Tooltip
                          contentStyle={{
                            background: "hsl(220 42% 9%)",
                            border: "1px solid hsl(215 35% 22%)",
                            borderRadius: "4px",
                            color: "hsl(210 40% 92%)",
                          }}
                          formatter={(value: number, name: string) => [
                            value.toLocaleString(),
                            name === "forecast" ? "Forecast" : name === "confidenceHigh" ? "Upper CI" : "Lower CI",
                          ]}
                        />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Area type="monotone" dataKey="confidenceHigh" stroke="none"
                          fill="hsl(191 100% 42%)" fillOpacity={0.12} legendType="none" />
                        <Area type="monotone" dataKey="confidenceLow" stroke="none"
                          fill="hsl(222 47% 6%)" fillOpacity={1} legendType="none" />
                        <Line type="monotone" dataKey="forecast"
                          stroke="hsl(191 100% 42%)" strokeWidth={2.5}
                          strokeDasharray="6 3" dot={{ r: 4, fill: "hsl(191 100% 42%)" }}
                          activeDot={{ r: 6 }} name="Forecast" />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Model Performance</CardTitle>
                  <CardDescription>How accurately the model fits historical data ({result.metrics.trainingPeriod})</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    {[
                      {
                        label: "MAE",
                        fullName: "Mean Absolute Error",
                        value: result.metrics.mae?.toLocaleString(undefined, { maximumFractionDigits: 0 }) ?? "N/A",
                        what: "Average amount the forecast misses by.",
                        howGood: result.metrics.mae != null && result.metrics.mae > 0
                          ? `On average, predictions are off by ±${result.metrics.mae.toLocaleString(undefined, { maximumFractionDigits: 0 })} units per month.`
                          : null,
                        goodSign: "lower",
                      },
                      {
                        label: "RMSE",
                        fullName: "Root Mean Square Error",
                        value: result.metrics.rmse?.toLocaleString(undefined, { maximumFractionDigits: 0 }) ?? "N/A",
                        what: "Like MAE, but large errors are penalised more heavily.",
                        howGood: result.metrics.rmse != null && result.metrics.mae != null
                          ? result.metrics.rmse > result.metrics.mae * 1.5
                            ? "Much higher than MAE — the model has occasional large spikes/misses."
                            : "Close to MAE — errors are fairly consistent, no big outliers."
                          : null,
                        goodSign: "lower",
                      },
                      {
                        label: "MAPE",
                        fullName: "Mean Absolute Percentage Error",
                        value: result.metrics.mape != null ? `${result.metrics.mape.toFixed(2)}%` : "N/A",
                        what: "Average % error — easy to compare across minerals or time periods.",
                        howGood: result.metrics.mape != null
                          ? result.metrics.mape < 5
                            ? "Excellent — forecasts are within 5% of actual production."
                            : result.metrics.mape < 10
                              ? "Good — forecasts are within 10% of actual production."
                              : result.metrics.mape < 20
                                ? "Moderate — consider more training data or a different model."
                                : "High — predictions may not be reliable for planning."
                          : null,
                        goodSign: "lower",
                      },
                      {
                        label: "R²",
                        fullName: "R-Squared (Coefficient of Determination)",
                        value: result.metrics.r2?.toFixed(4) ?? "N/A",
                        what: "How much of the production variation the model explains.",
                        howGood: result.metrics.r2 != null
                          ? result.metrics.r2 > 0.9
                            ? "Excellent — model explains >90% of production variation."
                            : result.metrics.r2 > 0.75
                              ? "Good — model explains most production trends."
                              : result.metrics.r2 > 0.5
                                ? "Fair — model captures the broad direction but misses details."
                                : "Weak — model is not fitting the data well. Try a different model."
                          : null,
                        goodSign: "higher",
                      },
                    ].map(({ label, fullName, value, what, howGood, goodSign }) => (
                      <div key={label} className="rounded border border-border bg-card/50 p-4 space-y-2">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <span className="text-xs text-muted-foreground font-mono uppercase tracking-widest">{label}</span>
                            <p className="text-xs text-muted-foreground/70 mt-0.5">{fullName}</p>
                          </div>
                          <span className="text-2xl font-bold font-mono tracking-tight text-foreground shrink-0">{value}</span>
                        </div>
                        <p className="text-xs text-muted-foreground">{what}</p>
                        {howGood && (
                          <p className="text-xs font-medium" style={{
                            color: label === "R²"
                              ? (result.metrics.r2 ?? 0) > 0.75 ? "hsl(152 52% 52%)" : (result.metrics.r2 ?? 0) > 0.5 ? "hsl(38 95% 52%)" : "hsl(0 68% 54%)"
                              : label === "MAPE"
                                ? (result.metrics.mape ?? 100) < 5 ? "hsl(152 52% 52%)" : (result.metrics.mape ?? 100) < 10 ? "hsl(38 95% 52%)" : "hsl(0 68% 54%)"
                                : "hsl(210 18% 60%)"
                          }}>
                            {howGood}
                          </p>
                        )}
                        <p className="text-xs text-muted-foreground/50">
                          {goodSign === "lower" ? "↓ Lower is better" : "↑ Higher is better (max 1.0)"}
                        </p>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </>
          ) : (
            <div className="h-full min-h-[400px] border border-dashed rounded-lg flex items-center justify-center">
              <div className="text-center">
                <Play className="h-10 w-10 text-muted-foreground/30 mx-auto mb-4" />
                <p className="text-muted-foreground text-sm">Configure and run a model to see results</p>
                <p className="text-muted-foreground/50 text-xs mt-1">
                  Supports minerals, oil, gas, and LPG production data
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
