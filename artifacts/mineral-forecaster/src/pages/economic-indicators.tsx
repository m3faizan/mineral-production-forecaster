import { useState } from "react";
import { 
  useListEconomicIndicators, 
  useCreateEconomicIndicator, 
  useUpdateEconomicIndicator, 
  useDeleteEconomicIndicator,
  getListEconomicIndicatorsQueryKey
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Plus, Trash2, Edit } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export default function EconomicIndicators() {
  const { data: indicators, isLoading } = useListEconomicIndicators();
  const [isAddOpen, setIsAddOpen] = useState(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [newIndicator, setNewIndicator] = useState({
    year: new Date().getFullYear(),
    month: new Date().getMonth() + 1,
    lsmIndex: "",
    electricityProduction: "",
    interestRate: "",
    exchangeRate: "",
    mineralExportValue: "",
    mineralImportValue: ""
  });

  const createMutation = useCreateEconomicIndicator({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListEconomicIndicatorsQueryKey() });
        setIsAddOpen(false);
        setNewIndicator({
          year: new Date().getFullYear(),
          month: new Date().getMonth() + 1,
          lsmIndex: "",
          electricityProduction: "",
          interestRate: "",
          exchangeRate: "",
          mineralExportValue: "",
          mineralImportValue: ""
        });
        toast({ title: "Economic indicator added successfully" });
      },
      onError: () => {
        toast({ title: "Failed to add indicator", variant: "destructive" });
      }
    }
  });

  const deleteMutation = useDeleteEconomicIndicator({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListEconomicIndicatorsQueryKey() });
        toast({ title: "Indicator deleted" });
      }
    }
  });

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    createMutation.mutate({
      data: {
        year: newIndicator.year,
        month: newIndicator.month,
        lsmIndex: newIndicator.lsmIndex ? parseFloat(newIndicator.lsmIndex) : null,
        electricityProduction: newIndicator.electricityProduction ? parseFloat(newIndicator.electricityProduction) : null,
        interestRate: newIndicator.interestRate ? parseFloat(newIndicator.interestRate) : null,
        exchangeRate: newIndicator.exchangeRate ? parseFloat(newIndicator.exchangeRate) : null,
        mineralExportValue: newIndicator.mineralExportValue ? parseFloat(newIndicator.mineralExportValue) : null,
        mineralImportValue: newIndicator.mineralImportValue ? parseFloat(newIndicator.mineralImportValue) : null,
      }
    });
  };

  return (
    <div className="p-8 space-y-8">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Economic Indicators</h1>
          <p className="text-muted-foreground mt-2">Manage macroeconomic data used for mineral production forecasting.</p>
        </div>
        <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="mr-2 h-4 w-4" />
              Add Data
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>Add Economic Indicator Data</DialogTitle>
            </DialogHeader>
            <form onSubmit={handleAdd} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="year">Year</Label>
                  <Input id="year" type="number" value={newIndicator.year} onChange={e => setNewIndicator({...newIndicator, year: parseInt(e.target.value) || 0})} required />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="month">Month (1-12)</Label>
                  <Input id="month" type="number" min="1" max="12" value={newIndicator.month} onChange={e => setNewIndicator({...newIndicator, month: parseInt(e.target.value) || 1})} required />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="lsmIndex">LSM Index</Label>
                  <Input id="lsmIndex" type="number" step="any" value={newIndicator.lsmIndex} onChange={e => setNewIndicator({...newIndicator, lsmIndex: e.target.value})} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="electricityProduction">Electricity Prod (GWh)</Label>
                  <Input id="electricityProduction" type="number" step="any" value={newIndicator.electricityProduction} onChange={e => setNewIndicator({...newIndicator, electricityProduction: e.target.value})} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="interestRate">Interest Rate (%)</Label>
                  <Input id="interestRate" type="number" step="any" value={newIndicator.interestRate} onChange={e => setNewIndicator({...newIndicator, interestRate: e.target.value})} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="exchangeRate">Exchange Rate (PKR/USD)</Label>
                  <Input id="exchangeRate" type="number" step="any" value={newIndicator.exchangeRate} onChange={e => setNewIndicator({...newIndicator, exchangeRate: e.target.value})} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="mineralExportValue">Mineral Exports ($M)</Label>
                  <Input id="mineralExportValue" type="number" step="any" value={newIndicator.mineralExportValue} onChange={e => setNewIndicator({...newIndicator, mineralExportValue: e.target.value})} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="mineralImportValue">Mineral Imports ($M)</Label>
                  <Input id="mineralImportValue" type="number" step="any" value={newIndicator.mineralImportValue} onChange={e => setNewIndicator({...newIndicator, mineralImportValue: e.target.value})} />
                </div>
              </div>
              <DialogFooter>
                <Button type="submit" disabled={createMutation.isPending}>
                  {createMutation.isPending ? "Adding..." : "Add Data"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="space-y-4 p-4">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : indicators && indicators.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Period</TableHead>
                  <TableHead className="text-right">LSM Index</TableHead>
                  <TableHead className="text-right">Electricity (GWh)</TableHead>
                  <TableHead className="text-right">Interest Rate</TableHead>
                  <TableHead className="text-right">PKR/USD</TableHead>
                  <TableHead className="text-right">Exports ($M)</TableHead>
                  <TableHead className="text-right">Imports ($M)</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {indicators.sort((a, b) => (b.year * 100 + b.month) - (a.year * 100 + a.month)).map((indicator) => (
                  <TableRow key={indicator.id}>
                    <TableCell className="font-medium whitespace-nowrap">{MONTHS[indicator.month - 1]} {indicator.year}</TableCell>
                    <TableCell className="text-right">{indicator.lsmIndex?.toLocaleString() || "-"}</TableCell>
                    <TableCell className="text-right">{indicator.electricityProduction?.toLocaleString() || "-"}</TableCell>
                    <TableCell className="text-right">{indicator.interestRate ? `${indicator.interestRate}%` : "-"}</TableCell>
                    <TableCell className="text-right">{indicator.exchangeRate?.toLocaleString() || "-"}</TableCell>
                    <TableCell className="text-right">{indicator.mineralExportValue?.toLocaleString() || "-"}</TableCell>
                    <TableCell className="text-right">{indicator.mineralImportValue?.toLocaleString() || "-"}</TableCell>
                    <TableCell className="text-right">
                      <Button 
                        variant="ghost" 
                        size="icon"
                        onClick={() => {
                          if (confirm(`Are you sure you want to delete data for ${MONTHS[indicator.month - 1]} ${indicator.year}?`)) {
                            deleteMutation.mutate({ id: indicator.id });
                          }
                        }}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="p-8 text-center text-muted-foreground">
              No economic indicators found. Add data to improve forecast accuracy.
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
