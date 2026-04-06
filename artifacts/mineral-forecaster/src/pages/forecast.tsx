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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, Area, ComposedChart } from "recharts";
import { Play, Save, CheckCircle2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function formatMonth(year: number, month: number) {
  return `${MONTHS[month - 1]} ${year}`;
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

  const runForecastMutation = useRunForecast();
  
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
        saveResults: false
      }
    });
  };

  const createRecordMutation = useCreateProductionRecord({
    mutation: {
      onSuccess: () => {
        // Just invalidating on the last one or silently updating
      }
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
    } catch (e) {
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

  return (
    <div className="p-8 space-y-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Run Forecasts</h1>
        <p className="text-muted-foreground mt-2">Configure and run machine learning models to forecast future mineral production.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <Card className="lg:col-span-1 h-fit">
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
            
            <div className="space-y-4">
              <Label>Forecast Period</Label>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label className="text-xs text-muted-foreground">From</Label>
                  <div className="flex gap-2">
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
                </div>
                <div className="space-y-2">
                  <Label className="text-xs text-muted-foreground">To</Label>
                  <div className="flex gap-2">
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
