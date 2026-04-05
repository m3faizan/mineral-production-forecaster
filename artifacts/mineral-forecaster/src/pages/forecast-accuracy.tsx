import { useGetForecastAccuracy } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";

export default function ForecastAccuracy() {
  const { data: records, isLoading } = useGetForecastAccuracy();

  return (
    <div className="p-8 space-y-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Forecast Accuracy</h1>
        <p className="text-muted-foreground mt-2">Track the performance of your forecasts against actual reported production.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Historical Accuracy</CardTitle>
          <CardDescription>Records where forecasted values were replaced with actual data.</CardDescription>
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
                  <TableHead className="text-right">Forecast</TableHead>
                  <TableHead className="text-right">Actual</TableHead>
                  <TableHead className="text-right">Abs. Error</TableHead>
                  <TableHead className="text-right">% Error</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {records.map((record, i) => (
                  <TableRow key={i}>
                    <TableCell className="font-medium">{record.mineralName}</TableCell>
                    <TableCell>{record.period}</TableCell>
                    <TableCell className="text-right text-muted-foreground">{record.forecastedValue.toLocaleString()}</TableCell>
                    <TableCell className="text-right font-medium">{record.actualValue.toLocaleString()}</TableCell>
                    <TableCell className="text-right font-mono">{record.absoluteError.toLocaleString()}</TableCell>
                    <TableCell className="text-right">
                      <Badge 
                        variant="outline" 
                        className={
                          record.percentageError < 5 ? "bg-green-500/10 text-green-500 border-green-500/20" : 
                          record.percentageError < 15 ? "bg-yellow-500/10 text-yellow-600 border-yellow-500/20" : 
                          "bg-destructive/10 text-destructive border-destructive/20"
                        }
                      >
                        {record.percentageError.toFixed(2)}%
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="p-8 text-center text-muted-foreground">
              No accuracy records found. Replace a forecast with actual data to track accuracy.
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
