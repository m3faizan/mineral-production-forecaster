import { useGetDashboardSummary, useGetMineralOverview } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { ArrowUpRight, ArrowDownRight, ArrowRight, Pickaxe, Calendar, Database, CheckCircle2 } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "wouter";

export default function Dashboard() {
  const { data: summary, isLoading: isLoadingSummary } = useGetDashboardSummary();
  const { data: overviews, isLoading: isLoadingOverviews } = useGetMineralOverview();

  return (
    <div className="p-8 space-y-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
        <p className="text-muted-foreground mt-2">Overview of mineral production, forecasts, and accuracy.</p>
      </div>

      {isLoadingSummary ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {[...Array(4)].map((_, i) => (
            <Card key={i}>
              <CardHeader className="pb-2">
                <Skeleton className="h-4 w-1/2" />
              </CardHeader>
              <CardContent>
                <Skeleton className="h-8 w-1/3 mb-1" />
                <Skeleton className="h-3 w-2/3" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : summary ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
              <CardTitle className="text-sm font-medium">Tracked Minerals</CardTitle>
              <Pickaxe className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{summary.totalMinerals}</div>
              <p className="text-xs text-muted-foreground mt-1">
                {summary.mineralsWithForecasts} with active forecasts
              </p>
            </CardContent>
          </Card>
          
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
              <CardTitle className="text-sm font-medium">Forecast Period</CardTitle>
              <Calendar className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{summary.forecastPeriod || "N/A"}</div>
              <p className="text-xs text-muted-foreground mt-1">
                Latest actual data: {summary.latestActualPeriod || "None"}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
              <CardTitle className="text-sm font-medium">Data Records</CardTitle>
              <Database className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{summary.totalActualRecords}</div>
              <p className="text-xs text-muted-foreground mt-1">
                Actuals recorded (vs {summary.totalForecastRecords} forecasted)
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
              <CardTitle className="text-sm font-medium">Forecast Accuracy</CardTitle>
              <CheckCircle2 className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{summary.replacedForecastsCount}</div>
              <p className="text-xs text-muted-foreground mt-1">
                Forecasts replaced with actual data
              </p>
            </CardContent>
          </Card>
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Mineral Overview</CardTitle>
          <CardDescription>Latest production values and upcoming forecasts by mineral</CardDescription>
        </CardHeader>
        <CardContent>
          {isLoadingOverviews ? (
            <div className="space-y-4">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : overviews && overviews.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Mineral</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead className="text-right">Latest Actual</TableHead>
                  <TableHead className="text-right">Next Forecast</TableHead>
                  <TableHead className="text-right">Trend</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {overviews.map((mineral) => (
                  <TableRow key={mineral.mineralId}>
                    <TableCell className="font-medium">
                      <Link href={`/minerals/${mineral.mineralId}`} className="text-primary hover:underline">
                        {mineral.mineralName}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{mineral.category}</Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      {mineral.latestActualValue !== null && mineral.latestActualValue !== undefined ? (
                        <div>
                          <span>{mineral.latestActualValue.toLocaleString()} {mineral.unit}</span>
                          <span className="block text-xs text-muted-foreground">{mineral.latestActualPeriod}</span>
                        </div>
                      ) : (
                        <span className="text-muted-foreground">N/A</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {mineral.nextForecastValue !== null && mineral.nextForecastValue !== undefined ? (
                        <div>
                          <span>{mineral.nextForecastValue.toLocaleString()} {mineral.unit}</span>
                          <span className="block text-xs text-muted-foreground">{mineral.nextForecastPeriod}</span>
                        </div>
                      ) : (
                        <span className="text-muted-foreground">N/A</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {mineral.trend === "up" && (
                        <Badge variant="outline" className="bg-chart-3/10 text-chart-3 border-chart-3/20">
                          <ArrowUpRight className="h-3 w-3 mr-1" />
                          {mineral.trendPercent?.toFixed(1)}%
                        </Badge>
                      )}
                      {mineral.trend === "down" && (
                        <Badge variant="outline" className="bg-destructive/10 text-destructive border-destructive/20">
                          <ArrowDownRight className="h-3 w-3 mr-1" />
                          {mineral.trendPercent?.toFixed(1)}%
                        </Badge>
                      )}
                      {mineral.trend === "stable" && (
                        <Badge variant="outline" className="bg-muted text-muted-foreground">
                          <ArrowRight className="h-3 w-3 mr-1" />
                          Stable
                        </Badge>
                      )}
                      {mineral.trend === "unknown" && (
                        <span className="text-muted-foreground text-sm">--</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="py-8 text-center text-muted-foreground">
              No mineral data available. Add minerals and production records to see them here.
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
