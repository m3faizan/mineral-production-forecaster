import { useState } from "react";
import { useParams } from "wouter";
import { 
  useGetMineral, 
  useListProductionData, 
  useUpdateProductionRecord,
  getGetMineralQueryKey,
  getListProductionDataQueryKey
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, Area, ComposedChart } from "recharts";
import { format } from "date-fns";
import { useToast } from "@/hooks/use-toast";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function formatMonth(year: number, month: number) {
  return `${MONTHS[month - 1]} ${year}`;
}

export default function MineralDetail() {
  const { id } = useParams();
  const mineralId = parseInt(id || "0", 10);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: mineral, isLoading: isLoadingMineral } = useGetMineral(mineralId, {
    query: { enabled: !!mineralId, queryKey: getGetMineralQueryKey(mineralId) }
  });

  const { data: records, isLoading: isLoadingRecords } = useListProductionData({ mineralId }, {
    query: { enabled: !!mineralId, queryKey: getListProductionDataQueryKey({ mineralId }) }
  });

  const updateMutation = useUpdateProductionRecord({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListProductionDataQueryKey({ mineralId }) });
        setReplaceModal({ isOpen: false, recordId: 0, forecastValue: 0, actualValue: "" });
        toast({ title: "Record updated to actual data" });
      },
      onError: () => {
        toast({ title: "Failed to update record", variant: "destructive" });
      }
    }
  });

  const [replaceModal, setReplaceModal] = useState({
    isOpen: false,
    recordId: 0,
    forecastValue: 0,
    actualValue: ""
  });

  const handleReplaceSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseFloat(replaceModal.actualValue);
    if (isNaN(val)) {
      toast({ title: "Please enter a valid number", variant: "destructive" });
      return;
    }
    updateMutation.mutate({
      id: replaceModal.recordId,
      data: {
        dataType: "actual",
        value: val
      }
    });
  };

  // Prepare chart data
  const chartData = records?.map(r => {
    const isForecast = r.dataType === "forecast";
    return {
      period: formatMonth(r.year, r.month),
      sortKey: r.year * 100 + r.month,
      actual: isForecast ? undefined : r.value,
      forecast: isForecast ? r.value : undefined,
      confidenceLow: isForecast ? r.confidenceLow : undefined,
      confidenceHigh: isForecast ? r.confidenceHigh : undefined,
    };
  }).sort((a, b) => a.sortKey - b.sortKey) || [];

  return (
    <div className="p-8 space-y-8">
      {isLoadingMineral ? (
        <div className="space-y-2">
          <Skeleton className="h-10 w-1/3" />
          <Skeleton className="h-4 w-1/4" />
        </div>
      ) : mineral ? (
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-3xl font-bold tracking-tight">{mineral.name}</h1>
            <Badge>{mineral.category}</Badge>
          </div>
          <p className="text-muted-foreground mt-2">
            Unit: {mineral.unit} {mineral.description && `• ${mineral.description}`}
          </p>
        </div>
      ) : (
        <div className="text-destructive">Mineral not found.</div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Production History & Forecast</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="h-[400px] w-full">
            {isLoadingRecords ? (
              <Skeleton className="h-full w-full" />
            ) : chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} vertical={false} />
                  <XAxis dataKey="period" tick={{ fontSize: 12 }} tickMargin={10} minTickGap={30} />
                  <YAxis tick={{ fontSize: 12 }} tickFormatter={(val) => val.toLocaleString()} />
                  <Tooltip 
                    formatter={(value: number, name: string) => [value.toLocaleString(), name === 'actual' ? 'Actual' : name === 'forecast' ? 'Forecast' : name]}
                    labelStyle={{ color: 'black' }}
                  />
                  <Legend />
                  <Area type="monotone" dataKey="confidenceHigh" stroke="none" fill="hsl(var(--chart-1))" fillOpacity={0.1} />
                  <Area type="monotone" dataKey="confidenceLow" stroke="none" fill="hsl(var(--background))" fillOpacity={1} />
                  <Line type="monotone" dataKey="actual" stroke="hsl(var(--chart-2))" strokeWidth={2} dot={{ r: 4 }} activeDot={{ r: 6 }} />
                  <Line type="monotone" dataKey="forecast" stroke="hsl(var(--chart-1))" strokeWidth={2} strokeDasharray="5 5" dot={{ r: 4 }} />
                </ComposedChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-muted-foreground">
                No data available for this mineral.
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Data Records</CardTitle>
          <CardDescription>Monthly actuals and forecasts</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {isLoadingRecords ? (
            <div className="space-y-4 p-4">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : records && records.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Period</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead className="text-right">Value</TableHead>
                  <TableHead className="text-right">Confidence Interval</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {records.sort((a, b) => (b.year * 100 + b.month) - (a.year * 100 + a.month)).map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium">{formatMonth(r.year, r.month)}</TableCell>
                    <TableCell>
                      {r.dataType === "actual" ? (
                        <Badge variant="default" className="bg-chart-2 hover:bg-chart-2">Actual</Badge>
                      ) : (
                        <Badge variant="outline" className="text-chart-1 border-chart-1">Forecast</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right font-mono">
                      {r.value.toLocaleString()}
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground text-sm">
                      {r.dataType === "forecast" && r.confidenceLow && r.confidenceHigh ? 
                        `[${r.confidenceLow.toLocaleString()} - ${r.confidenceHigh.toLocaleString()}]` : 
                        "-"}
                    </TableCell>
                    <TableCell className="text-right">
                      {r.dataType === "forecast" && (
                        <Button 
                          variant="outline" 
                          size="sm"
                          onClick={() => setReplaceModal({
                            isOpen: true,
                            recordId: r.id,
                            forecastValue: r.value,
                            actualValue: ""
                          })}
                        >
                          Replace with Actual
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="p-8 text-center text-muted-foreground">
              No records found.
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={replaceModal.isOpen} onOpenChange={(o) => setReplaceModal(prev => ({...prev, isOpen: o}))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Replace Forecast with Actual Data</DialogTitle>
            <DialogDescription>
              This will convert the forecasted record to actual government-reported data.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleReplaceSubmit} className="space-y-4 pt-4">
            <div className="grid grid-cols-2 gap-4 text-sm mb-4">
              <div className="p-3 bg-muted rounded-md">
                <div className="text-muted-foreground mb-1">Previous Forecast</div>
                <div className="font-mono text-lg">{replaceModal.forecastValue.toLocaleString()}</div>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="actualValue">Actual Value ({mineral?.unit})</Label>
              <Input 
                id="actualValue" 
                type="number" 
                step="any" 
                value={replaceModal.actualValue} 
                onChange={(e) => setReplaceModal(prev => ({...prev, actualValue: e.target.value}))} 
                required 
                autoFocus
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setReplaceModal(prev => ({...prev, isOpen: false}))}>Cancel</Button>
              <Button type="submit" disabled={updateMutation.isPending}>
                {updateMutation.isPending ? "Updating..." : "Save Actual"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

    </div>
  );
}
