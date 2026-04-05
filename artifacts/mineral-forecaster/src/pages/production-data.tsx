import { useState } from "react";
import { 
  useListProductionData, 
  useListMinerals,
  useUpdateProductionRecord,
  getListProductionDataQueryKey
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Download, Filter } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Link } from "wouter";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export default function ProductionData() {
  const [filterMineral, setFilterMineral] = useState<string>("all");
  const [filterType, setFilterType] = useState<string>("all");
  
  const mineralIdParam = filterMineral !== "all" ? parseInt(filterMineral, 10) : undefined;
  // @ts-ignore - typing issue with orval generated union
  const dataTypeParam = filterType !== "all" ? filterType : "all";

  const { data: minerals } = useListMinerals();
  const { data: records, isLoading } = useListProductionData({
    mineralId: mineralIdParam,
    dataType: dataTypeParam as any
  }, {
    query: { queryKey: getListProductionDataQueryKey({ mineralId: mineralIdParam, dataType: dataTypeParam as any }) }
  });

  const queryClient = useQueryClient();
  const { toast } = useToast();

  const updateMutation = useUpdateProductionRecord({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListProductionDataQueryKey() });
        setEditingId(null);
        toast({ title: "Record updated" });
      }
    }
  });

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editValue, setEditValue] = useState<string>("");

  const handleEditSave = (id: number) => {
    const val = parseFloat(editValue);
    if (!isNaN(val)) {
      updateMutation.mutate({
        id,
        data: { value: val }
      });
    }
  };

  return (
    <div className="p-8 space-y-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Production Data</h1>
        <p className="text-muted-foreground mt-2">Manage and review all historical actuals and generated forecasts.</p>
      </div>

      <Card className="bg-muted/50 border-dashed">
        <CardContent className="p-6 flex flex-col md:flex-row gap-6 items-center justify-between">
          <div>
            <h3 className="font-semibold flex items-center"><Download className="h-4 w-4 mr-2" /> Bulk Import Hint</h3>
            <p className="text-sm text-muted-foreground mt-1">To import large datasets from PBS (Pakistan Bureau of Statistics) CSVs, contact your system administrator to use the backend ingestion pipeline.</p>
          </div>
          <Button variant="outline" disabled>Download Template</Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <CardTitle>Records Database</CardTitle>
              <CardDescription>Filter across all minerals and data types</CardDescription>
            </div>
            <div className="flex items-center gap-3 pr-6">
              <Filter className="h-4 w-4 text-muted-foreground" />
              <Select value={filterMineral} onValueChange={setFilterMineral}>
                <SelectTrigger className="w-[180px]">
                  <SelectValue placeholder="All Minerals" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Minerals</SelectItem>
                  {minerals?.map(m => (
                    <SelectItem key={m.id} value={m.id.toString()}>{m.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={filterType} onValueChange={setFilterType}>
                <SelectTrigger className="w-[140px]">
                  <SelectValue placeholder="All Types" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Types</SelectItem>
                  <SelectItem value="actual">Actual Data</SelectItem>
                  <SelectItem value="forecast">Forecasts</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="space-y-4 p-4">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : records && records.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Mineral</TableHead>
                  <TableHead>Period</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead className="text-right">Value</TableHead>
                  <TableHead>Model / Notes</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {records.sort((a, b) => {
                  if (a.year !== b.year) return b.year - a.year;
                  if (a.month !== b.month) return b.month - a.month;
                  return a.mineralId - b.mineralId;
                }).map((r) => {
                  const min = minerals?.find(m => m.id === r.mineralId);
                  return (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium">
                      <Link href={`/minerals/${r.mineralId}`} className="hover:underline">
                        {min?.name || `ID: ${r.mineralId}`}
                      </Link>
                    </TableCell>
                    <TableCell>{MONTHS[r.month - 1]} {r.year}</TableCell>
                    <TableCell>
                      {r.dataType === "actual" ? (
                        <Badge variant="default" className="bg-chart-2">Actual</Badge>
                      ) : (
                        <Badge variant="outline" className="text-chart-1 border-chart-1">Forecast</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right font-mono">
                      {editingId === r.id ? (
                        <div className="flex items-center justify-end gap-2">
                          <Input 
                            type="number" 
                            className="w-24 h-8 text-right font-mono" 
                            value={editValue}
                            onChange={e => setEditValue(e.target.value)}
                            autoFocus
                          />
                          <Button size="sm" className="h-8 px-2" onClick={() => handleEditSave(r.id)}>Save</Button>
                          <Button size="sm" variant="ghost" className="h-8 px-2" onClick={() => setEditingId(null)}>Cancel</Button>
                        </div>
                      ) : (
                        <div 
                          className="cursor-pointer hover:bg-muted/50 p-1 rounded -mr-1 inline-block"
                          onClick={() => {
                            setEditingId(r.id);
                            setEditValue(r.value.toString());
                          }}
                        >
                          {r.value.toLocaleString()}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-sm truncate max-w-[200px]" title={r.modelUsed || r.notes || ""}>
                      {r.modelUsed && <span className="font-mono text-xs bg-muted px-1 py-0.5 rounded mr-2">{r.modelUsed}</span>}
                      {r.notes}
                    </TableCell>
                  </TableRow>
                )})}
              </TableBody>
            </Table>
          ) : (
            <div className="p-8 text-center text-muted-foreground">
              No production records match your filters.
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
