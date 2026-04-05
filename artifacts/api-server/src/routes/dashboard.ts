import { Router, type IRouter } from "express";
import { eq, sql, and } from "drizzle-orm";
import { db, mineralsTable, productionTable } from "@workspace/db";
import {
  GetDashboardSummaryResponse,
  GetMineralOverviewResponse,
  GetForecastAccuracyResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();

const MONTH_NAMES = ["", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function formatPeriod(year: number, month: number): string {
  return `${MONTH_NAMES[month]} ${year}`;
}

router.get("/dashboard/summary", async (_req, res): Promise<void> => {
  const minerals = await db.select().from(mineralsTable);
  const allProduction = await db.select().from(productionTable);

  const actualRecords = allProduction.filter((r) => r.dataType === "actual");
  const forecastRecords = allProduction.filter((r) => r.dataType === "forecast");

  const mineralIdsWithForecasts = new Set(forecastRecords.map((r) => r.mineralId));
  const mineralIdsWithActuals = new Set(actualRecords.map((r) => r.mineralId));

  const latestActual = actualRecords.sort((a, b) => {
    if (a.year !== b.year) return b.year - a.year;
    return b.month - a.month;
  })[0];

  const summary = {
    totalMinerals: minerals.length,
    mineralsWithForecasts: mineralIdsWithForecasts.size,
    mineralsWithActuals: mineralIdsWithActuals.size,
    forecastPeriod: "Jun 2025 - Apr 2026",
    latestActualPeriod: latestActual ? formatPeriod(latestActual.year, latestActual.month) : "N/A",
    totalForecastRecords: forecastRecords.length,
    totalActualRecords: actualRecords.length,
    replacedForecastsCount: 0,
  };

  res.json(GetDashboardSummaryResponse.parse(summary));
});

router.get("/dashboard/mineral-overview", async (_req, res): Promise<void> => {
  const minerals = await db.select().from(mineralsTable);
  const allProduction = await db.select().from(productionTable);

  const overview = minerals.map((mineral) => {
    const mineralRecords = allProduction.filter((r) => r.mineralId === mineral.id);
    const actuals = mineralRecords
      .filter((r) => r.dataType === "actual")
      .sort((a, b) => {
        if (a.year !== b.year) return b.year - a.year;
        return b.month - a.month;
      });
    const forecasts = mineralRecords
      .filter((r) => r.dataType === "forecast")
      .sort((a, b) => {
        if (a.year !== b.year) return a.year - b.year;
        return a.month - b.month;
      });

    const latestActual = actuals[0] ?? null;
    const prevActual = actuals[1] ?? null;
    const nextForecast = forecasts[0] ?? null;

    let trend: "up" | "down" | "stable" | "unknown" = "unknown";
    let trendPercent: number | null = null;

    if (latestActual && prevActual && prevActual.value !== 0) {
      const change = ((latestActual.value - prevActual.value) / prevActual.value) * 100;
      trendPercent = Math.round(change * 10) / 10;
      if (Math.abs(change) < 1) trend = "stable";
      else if (change > 0) trend = "up";
      else trend = "down";
    } else if (latestActual && nextForecast && latestActual.value !== 0) {
      const change = ((nextForecast.value - latestActual.value) / latestActual.value) * 100;
      trendPercent = Math.round(change * 10) / 10;
      if (Math.abs(change) < 1) trend = "stable";
      else if (change > 0) trend = "up";
      else trend = "down";
    }

    return {
      mineralId: mineral.id,
      mineralName: mineral.name,
      unit: mineral.unit,
      category: mineral.category,
      latestActualValue: latestActual?.value ?? null,
      latestActualPeriod: latestActual ? formatPeriod(latestActual.year, latestActual.month) : null,
      nextForecastValue: nextForecast?.value ?? null,
      nextForecastPeriod: nextForecast ? formatPeriod(nextForecast.year, nextForecast.month) : null,
      trend,
      trendPercent,
      hasForecasts: forecasts.length > 0,
    };
  });

  res.json(GetMineralOverviewResponse.parse(overview));
});

router.get("/dashboard/forecast-accuracy", async (_req, res): Promise<void> => {
  const minerals = await db.select().from(mineralsTable);
  const mineralMap = Object.fromEntries(minerals.map((m) => [m.id, m.name]));

  const allProduction = await db.select().from(productionTable);

  const actualMap = new Map<string, { value: number; id: number }>();
  const forecastMap = new Map<string, { value: number; id: number }>();

  for (const r of allProduction) {
    const key = `${r.mineralId}-${r.year}-${r.month}`;
    if (r.dataType === "actual") {
      actualMap.set(key, { value: r.value, id: r.id });
    } else {
      forecastMap.set(key, { value: r.value, id: r.id });
    }
  }

  const accuracy: Array<{
    mineralId: number;
    mineralName: string;
    period: string;
    forecastedValue: number;
    actualValue: number;
    absoluteError: number;
    percentageError: number;
  }> = [];

  for (const [key, forecast] of forecastMap) {
    const actual = actualMap.get(key);
    if (!actual) continue;

    const parts = key.split("-");
    const mineralId = parseInt(parts[0]);
    const year = parseInt(parts[1]);
    const month = parseInt(parts[2]);
    const absoluteError = Math.abs(actual.value - forecast.value);
    const percentageError = actual.value !== 0 ? (absoluteError / actual.value) * 100 : 0;

    accuracy.push({
      mineralId,
      mineralName: mineralMap[mineralId] ?? `Mineral #${mineralId}`,
      period: formatPeriod(year, month),
      forecastedValue: forecast.value,
      actualValue: actual.value,
      absoluteError,
      percentageError: Math.round(percentageError * 100) / 100,
    });
  }

  res.json(GetForecastAccuracyResponse.parse(accuracy));
});

export default router;
