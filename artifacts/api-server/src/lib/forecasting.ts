export interface ModelParams {
  // Linear Regression
  useSeasonalFeatures?: boolean;
  // Holt-Winters
  alpha?: number;
  beta?: number;
  gamma?: number;
  period?: number;
  // ARIMA
  p?: number;
  d?: number;
  useSeasonal?: boolean;
  // Ensemble
  includeLinear?: boolean;
  includeExpSmoothing?: boolean;
  includeArima?: boolean;
}

export interface DataPoint {
  year: number;
  month: number;
  value: number;
  lsmIndex?: number | null;
  electricityProduction?: number | null;
  interestRate?: number | null;
  exchangeRate?: number | null;
  mineralExportValue?: number | null;
  mineralImportValue?: number | null;
}

export interface ForecastPoint {
  year: number;
  month: number;
  value: number;
  confidenceLow: number;
  confidenceHigh: number;
}

export interface ModelMetrics {
  mae: number | null;
  rmse: number | null;
  mape: number | null;
  r2: number | null;
  trainingPeriod: string;
}

// ─── helpers ────────────────────────────────────────────────────────────────

function monthIndex(year: number, month: number): number {
  return year * 12 + month;
}

function safeNum(v: number, fallback = 0): number {
  return isNaN(v) || !isFinite(v) ? fallback : v;
}

function stdDev(values: number[]): number {
  const clean = values.filter((v) => isFinite(v) && !isNaN(v));
  if (clean.length < 2) return 0;
  const mean = clean.reduce((a, b) => a + b, 0) / clean.length;
  const variance = clean.reduce((a, b) => a + (b - mean) ** 2, 0) / (clean.length - 1);
  return safeNum(Math.sqrt(variance));
}

/**
 * Average duplicate (year, month) pairs so each period appears once.
 */
function deduplicateData(data: DataPoint[]): DataPoint[] {
  const map = new Map<string, DataPoint[]>();
  for (const d of data) {
    const key = `${d.year}-${d.month}`;
    const arr = map.get(key) ?? [];
    arr.push(d);
    map.set(key, arr);
  }
  return Array.from(map.values()).map((arr) => {
    const avgValue = arr.reduce((s, d) => s + d.value, 0) / arr.length;
    return { ...arr[0], value: avgValue };
  });
}

function computeMetrics(
  actuals: number[],
  predicted: number[]
): { mae: number; rmse: number; mape: number; r2: number } {
  const n = actuals.length;
  if (n === 0) return { mae: 0, rmse: 0, mape: 0, r2: 0 };

  const errors = actuals.map((a, i) => a - safeNum(predicted[i]));
  const mae = safeNum(errors.reduce((s, e) => s + Math.abs(e), 0) / n);
  const rmse = safeNum(Math.sqrt(errors.reduce((s, e) => s + e ** 2, 0) / n));

  const nonZero = actuals.map((a, i) => i).filter((i) => actuals[i] !== 0);
  const mape = safeNum(
    nonZero.length > 0
      ? (nonZero.reduce((s, i) => s + Math.abs(errors[i] / actuals[i]), 0) / nonZero.length) * 100
      : 0
  );

  const meanActual = actuals.reduce((a, b) => a + b, 0) / n;
  const ssTot = actuals.reduce((s, a) => s + (a - meanActual) ** 2, 0);
  const ssRes = errors.reduce((s, e) => s + e ** 2, 0);
  const r2 = safeNum(ssTot === 0 ? 1 : 1 - ssRes / ssTot);

  return { mae, rmse, mape, r2 };
}

// ─── matrix helpers ─────────────────────────────────────────────────────────

function transpose(matrix: number[][]): number[][] {
  const rows = matrix.length;
  const cols = matrix[0].length;
  return Array.from({ length: cols }, (_, j) => Array.from({ length: rows }, (_, i) => matrix[i][j]));
}

function matMul(A: number[][], B: number[][]): number[][] {
  return A.map((rowA) =>
    B[0].map((_, j) => rowA.reduce((sum, aij, k) => sum + aij * B[k][j], 0))
  );
}

function matVecMul(A: number[][], v: number[]): number[] {
  return A.map((row) => row.reduce((sum, a, j) => sum + a * v[j], 0));
}

function solveLinear(A: number[][], b: number[]): number[] {
  const n = A.length;
  const aug = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let maxRow = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(aug[row][col]) > Math.abs(aug[maxRow][col])) maxRow = row;
    }
    [aug[col], aug[maxRow]] = [aug[maxRow], aug[col]];
    if (Math.abs(aug[col][col]) < 1e-10) throw new Error("Singular matrix");

    for (let row = col + 1; row < n; row++) {
      const factor = aug[row][col] / aug[col][col];
      for (let k = col; k <= n; k++) aug[row][k] -= factor * aug[col][k];
    }
  }

  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    x[i] = aug[i][n];
    for (let j = i + 1; j < n; j++) x[i] -= aug[i][j] * x[j];
    x[i] /= aug[i][i];
  }
  return x;
}

// ─── linear regression with seasonal fourier features ───────────────────────

// All known economic indicator keys in the DataPoint interface
export const ALL_INDICATOR_KEYS = [
  "lsmIndex",
  "electricityProduction",
  "interestRate",
  "exchangeRate",
  "mineralExportValue",
  "mineralImportValue",
] as const;
export type IndicatorKey = (typeof ALL_INDICATOR_KEYS)[number];

export function linearRegression(
  trainingData: DataPoint[],
  targets: Array<{ year: number; month: number }>,
  useEconomicIndicators: boolean,
  params: ModelParams = {},
  selectedIndicators?: string[]
): { predictions: ForecastPoint[]; metrics: ModelMetrics } {
  const useSeasonal = params.useSeasonalFeatures !== false; // default true

  // Which indicator columns to include
  const indicatorKeys: IndicatorKey[] =
    useEconomicIndicators
      ? (selectedIndicators && selectedIndicators.length > 0
          ? selectedIndicators.filter((k): k is IndicatorKey =>
              ALL_INDICATOR_KEYS.includes(k as IndicatorKey)
            )
          : [...ALL_INDICATOR_KEYS])
      : [];

  const data = deduplicateData(trainingData);
  if (data.length < 3) throw new Error("Not enough training data (need at least 3 data points)");

  const sorted = [...data].sort((a, b) => monthIndex(a.year, a.month) - monthIndex(b.year, b.month));
  const n = sorted.length;
  const baseIdx = monthIndex(sorted[0].year, sorted[0].month);
  const xs = sorted.map((d) => monthIndex(d.year, d.month) - baseIdx);
  const ys = sorted.map((d) => d.value);

  // Seasonal fourier features: sin/cos for 12-month and 6-month cycles
  function seasonalFeatures(month: number): number[] {
    if (!useSeasonal) return [];
    const theta12 = (2 * Math.PI * month) / 12;
    const theta6 = (2 * Math.PI * month) / 6;
    return [Math.sin(theta12), Math.cos(theta12), Math.sin(theta6), Math.cos(theta6)];
  }

  let features: number[][];
  if (indicatorKeys.length > 0) {
    const ecoVecs = sorted.map((d) => indicatorKeys.map((k) => (d[k] as number | null | undefined) ?? 0));
    const hasAnyEco = ecoVecs.some((eco) => eco.some((v) => v !== 0));
    features = sorted.map((d, i) => [
      xs[i],
      ...seasonalFeatures(d.month),
      ...(hasAnyEco ? ecoVecs[i] : []),
    ]);
  } else {
    features = sorted.map((d, i) => [xs[i], ...seasonalFeatures(d.month)]);
  }

  const X: number[][] = features.map((row) => [1, ...row]);
  const Xt = transpose(X);
  const XtX = matMul(Xt, X);
  const XtY = matVecMul(Xt, ys);

  let coeffs: number[];
  try {
    coeffs = solveLinear(XtX, XtY);
  } catch {
    // fallback: simple trend only
    const slope = (ys[n - 1] - ys[0]) / (xs[n - 1] - xs[0] || 1);
    const intercept = ys[0] - slope * xs[0];
    coeffs = [intercept, slope];
  }

  const trainPredicted = X.map((row) =>
    safeNum(row.slice(0, coeffs.length).reduce((sum, x, j) => sum + x * coeffs[j], 0))
  );
  const residualStd = stdDev(ys.map((y, i) => y - trainPredicted[i]));
  const metrics = computeMetrics(ys, trainPredicted);
  const firstPeriod = `${sorted[0].year}-${String(sorted[0].month).padStart(2, "0")}`;
  const lastPeriod = `${sorted[n - 1].year}-${String(sorted[n - 1].month).padStart(2, "0")}`;

  const predictions: ForecastPoint[] = targets.map((t) => {
    const tIdx = monthIndex(t.year, t.month) - baseIdx;
    const row = [1, tIdx, ...seasonalFeatures(t.month)];
    const predicted = safeNum(row.slice(0, coeffs.length).reduce((sum, x, j) => sum + x * coeffs[j], 0));
    const margin = 1.96 * residualStd;
    return {
      year: t.year,
      month: t.month,
      value: Math.max(0, predicted),
      confidenceLow: Math.max(0, safeNum(predicted - margin)),
      confidenceHigh: Math.max(0, safeNum(predicted + margin)),
    };
  });

  return { predictions, metrics: { ...metrics, trainingPeriod: `${firstPeriod} to ${lastPeriod}` } };
}

// ─── Holt-Winters triple exponential smoothing (additive seasonality) ────────

export function exponentialSmoothing(
  trainingData: DataPoint[],
  targets: Array<{ year: number; month: number }>,
  params: ModelParams = {}
): { predictions: ForecastPoint[]; metrics: ModelMetrics } {
  const alpha = Math.min(0.99, Math.max(0.01, params.alpha ?? 0.2));
  const beta  = Math.min(0.99, Math.max(0.01, params.beta  ?? 0.05));
  const gamma = Math.min(0.99, Math.max(0.01, params.gamma ?? 0.15));
  const PERIOD = Math.max(2, Math.round(params.period ?? 12));

  const data = deduplicateData(trainingData);
  if (data.length < 3) throw new Error("Not enough training data (need at least 3 data points)");

  const sorted = [...data].sort((a, b) => monthIndex(a.year, a.month) - monthIndex(b.year, b.month));
  const ys = sorted.map((d) => d.value);
  const n = ys.length;

  const firstPeriod = `${sorted[0].year}-${String(sorted[0].month).padStart(2, "0")}`;
  const lastPeriod = `${sorted[n - 1].year}-${String(sorted[n - 1].month).padStart(2, "0")}`;

  // Not enough data for full seasonal — fall back to Holt's double exponential smoothing
  if (n < PERIOD * 2) {
    let level = ys[0];
    let trend = n > 1 ? ys[1] - ys[0] : 0;
    const smoothed: number[] = [level];
    for (let i = 1; i < n; i++) {
      const prevLevel = level;
      level = alpha * ys[i] + (1 - alpha) * (level + trend);
      trend = beta * (level - prevLevel) + (1 - beta) * trend;
      smoothed.push(level);
    }
    const residualStd = stdDev(ys.map((y, i) => y - smoothed[i]));
    const metrics = computeMetrics(ys, smoothed);
    const predictions: ForecastPoint[] = targets.map((t, i) => {
      const h = i + 1;
      const predicted = safeNum(level + h * trend);
      const margin = 1.96 * residualStd * Math.sqrt(h);
      return {
        year: t.year, month: t.month,
        value: Math.max(0, predicted),
        confidenceLow: Math.max(0, safeNum(predicted - margin)),
        confidenceHigh: Math.max(0, safeNum(predicted + margin)),
      };
    });
    return { predictions, metrics: { ...metrics, trainingPeriod: `${firstPeriod} to ${lastPeriod}` } };
  }

  // Holt-Winters additive seasonal initialisation
  // Initial level & trend from first two complete seasons

  // Season 0 averages
  const s0avg = ys.slice(0, PERIOD).reduce((a, b) => a + b, 0) / PERIOD;
  const s1avg = ys.slice(PERIOD, PERIOD * 2).reduce((a, b) => a + b, 0) / PERIOD;

  let levelVal = s0avg;
  let trendVal = (s1avg - s0avg) / PERIOD;
  // Initial seasonal indices: deviation from first-season mean
  const seasonal: number[] = ys.slice(0, PERIOD).map((y) => y - s0avg);

  const smoothed: number[] = [];
  for (let i = 0; i < n; i++) {
    const sIdx = ((i % PERIOD) + PERIOD) % PERIOD;
    const prevLevel = levelVal;
    levelVal = alpha * (ys[i] - seasonal[sIdx]) + (1 - alpha) * (levelVal + trendVal);
    trendVal = beta * (levelVal - prevLevel) + (1 - beta) * trendVal;
    seasonal[sIdx] = gamma * (ys[i] - levelVal) + (1 - gamma) * seasonal[sIdx];
    smoothed.push(levelVal + seasonal[sIdx]);
  }

  const residualStd = stdDev(ys.map((y, i) => y - smoothed[i]));
  const metrics = computeMetrics(ys, smoothed);

  const predictions: ForecastPoint[] = targets.map((t, i) => {
    const h = i + 1;
    const sIdx = ((sorted[n - 1].month - 1 + h) % PERIOD + PERIOD) % PERIOD;
    const predicted = safeNum(levelVal + h * trendVal + seasonal[sIdx]);
    const margin = 1.96 * residualStd * Math.sqrt(1 + (h - 1) * 0.1);
    return {
      year: t.year, month: t.month,
      value: Math.max(0, predicted),
      confidenceLow: Math.max(0, safeNum(predicted - margin)),
      confidenceHigh: Math.max(0, safeNum(predicted + margin)),
    };
  });

  return { predictions, metrics: { ...metrics, trainingPeriod: `${firstPeriod} to ${lastPeriod}` } };
}

// ─── ARIMA(1,1,0) with seasonal pre-differencing ────────────────────────────

export function arima(
  trainingData: DataPoint[],
  targets: Array<{ year: number; month: number }>,
  params: ModelParams = {}
): { predictions: ForecastPoint[]; metrics: ModelMetrics } {
  const arP = Math.min(5, Math.max(0, Math.round(params.p ?? 1)));
  const arD = Math.min(2, Math.max(0, Math.round(params.d ?? 1)));
  const useSeasonalDiff = params.useSeasonal !== false; // default true

  const data = deduplicateData(trainingData);
  if (data.length < 6) throw new Error("ARIMA needs at least 6 data points");

  const sorted = [...data].sort((a, b) => monthIndex(a.year, a.month) - monthIndex(b.year, b.month));
  const ys = sorted.map((d) => d.value);
  const n = ys.length;
  const PERIOD = 12;

  const firstPeriod = `${sorted[0].year}-${String(sorted[0].month).padStart(2, "0")}`;
  const lastPeriod = `${sorted[n - 1].year}-${String(sorted[n - 1].month).padStart(2, "0")}`;

  // Apply seasonal differencing (lag-PERIOD) if enabled and enough data
  let workSeries = ys;
  let seasonallyDifferenced = false;
  if (useSeasonalDiff && n >= PERIOD + 4) {
    workSeries = ys.slice(PERIOD).map((y, i) => y - ys[i]);
    seasonallyDifferenced = true;
  }

  // Apply regular differencing (arD times)
  let diffedSeries = workSeries;
  const undoStack: number[][] = [];
  for (let step = 0; step < arD; step++) {
    const prev: number[] = [];
    const diffed: number[] = [];
    for (let i = 1; i < diffedSeries.length; i++) {
      prev.push(diffedSeries[i - 1]);
      diffed.push(diffedSeries[i] - diffedSeries[i - 1]);
    }
    undoStack.push([diffedSeries[0], ...prev]);
    diffedSeries = diffed;
  }
  const diffs = diffedSeries;

  const diffMean = diffs.length > 0 ? diffs.reduce((a, b) => a + b, 0) / diffs.length : 0;
  const phi = arD > 0 ? computeAR1(diffs) : computeAR1(workSeries);

  const residualStd = stdDev(
    diffs.length > 1
      ? diffs.map((d, i) => (i > 0 ? d - phi * diffs[i - 1] - (1 - phi) * diffMean : 0)).slice(1)
      : [0]
  );

  // Step forward from the end of the differenced series
  let forecastWorkY: number[] = [];

  if (arD === 0) {
    // No differencing — AR on levels of workSeries
    const seriesMean = workSeries.reduce((a, b) => a + b, 0) / (workSeries.length || 1);
    let prevLevel = workSeries[workSeries.length - 1];
    for (let i = 0; i < targets.length; i++) {
      const f = safeNum(phi * (prevLevel - seriesMean) + seriesMean);
      prevLevel = f;
      forecastWorkY.push(f);
    }
  } else {
    // AR on diffs, then integrate arD times
    let prevDiff = diffs[diffs.length - 1] ?? 0;
    let prevWorkY = workSeries[workSeries.length - 1];
    const rawDiffs: number[] = [];
    for (let i = 0; i < targets.length; i++) {
      const forecastDiff = safeNum(phi * prevDiff + (1 - phi) * diffMean);
      rawDiffs.push(forecastDiff);
      prevDiff = forecastDiff;
    }
    // Integrate (undo arD=1: add to prevWorkY; arD=2: integrate raw diffs again)
    if (arD === 1) {
      let cum = workSeries[workSeries.length - 1];
      for (const d of rawDiffs) {
        cum = safeNum(cum + d);
        forecastWorkY.push(cum);
      }
    } else {
      // arD=2: integrate raw diffs into first-order diffs, then again
      const firstDiffs = workSeries.length > 1 ? workSeries[workSeries.length - 1] - workSeries[workSeries.length - 2] : 0;
      let cum1 = firstDiffs;
      const firstOrderForecast: number[] = [];
      for (const d of rawDiffs) {
        cum1 = safeNum(cum1 + d);
        firstOrderForecast.push(cum1);
      }
      let cum2 = workSeries[workSeries.length - 1];
      for (const f of firstOrderForecast) {
        cum2 = safeNum(cum2 + f);
        forecastWorkY.push(cum2);
      }
    }
  }

  // Undo seasonal differencing: predicted[t] = forecastWork[t] + original[t - PERIOD]
  const predictions: ForecastPoint[] = targets.map((t, i) => {
    let predicted: number;
    if (seasonallyDifferenced) {
      const targetIdx = monthIndex(t.year, t.month);
      const lagIdx = targetIdx - PERIOD;
      const lagRow = sorted.find((s) => monthIndex(s.year, s.month) === lagIdx);
      const lagValue = lagRow?.value ?? ys[ys.length - PERIOD] ?? ys[ys.length - 1];
      predicted = safeNum(forecastWorkY[i] + lagValue);
    } else {
      predicted = safeNum(forecastWorkY[i]);
    }
    const margin = 1.96 * residualStd * Math.sqrt(i + 1);
    return {
      year: t.year, month: t.month,
      value: Math.max(0, predicted),
      confidenceLow: Math.max(0, safeNum(predicted - margin)),
      confidenceHigh: Math.max(0, safeNum(predicted + margin)),
    };
  });

  // In-sample fit using naive one-step ahead
  const trainPredicted = ys.map((_, i) =>
    i === 0 ? ys[0] : safeNum(ys[i - 1] + phi * ((i > 1 ? ys[i - 1] - ys[i - 2] : 0) - diffMean) + diffMean)
  );
  const metrics = computeMetrics(ys, trainPredicted);

  return { predictions, metrics: { ...metrics, trainingPeriod: `${firstPeriod} to ${lastPeriod}` } };
}

function computeAR1(values: number[]): number {
  const n = values.length;
  if (n < 2) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / n;
  let cov = 0;
  let variance = 0;
  for (let i = 1; i < n; i++) {
    cov += (values[i] - mean) * (values[i - 1] - mean);
    variance += (values[i - 1] - mean) ** 2;
  }
  return variance === 0 ? 0 : Math.min(0.95, Math.max(-0.95, cov / variance));
}

// ─── ensemble ────────────────────────────────────────────────────────────────

export function ensembleForecast(
  trainingData: DataPoint[],
  targets: Array<{ year: number; month: number }>,
  useEconomicIndicators: boolean,
  params: ModelParams = {},
  selectedIndicators?: string[]
): { predictions: ForecastPoint[]; metrics: ModelMetrics } {
  const includeLinear = params.includeLinear !== false;
  const includeExpSmoothing = params.includeExpSmoothing !== false;
  const includeArima = params.includeArima !== false;

  type ModelResult = { predictions: ForecastPoint[]; metrics: ModelMetrics; weight: number };
  const models: ModelResult[] = [];

  const tryAdd = (
    fn: () => { predictions: ForecastPoint[]; metrics: ModelMetrics }
  ) => {
    try {
      const result = fn();
      const r2 = result.metrics.r2 ?? 0;
      const weight = Math.max(0.1, r2);
      models.push({ ...result, weight });
    } catch {}
  };

  if (includeLinear) tryAdd(() => linearRegression(trainingData, targets, useEconomicIndicators, params, selectedIndicators));
  if (includeExpSmoothing) tryAdd(() => exponentialSmoothing(trainingData, targets));
  if (includeArima) tryAdd(() => arima(trainingData, targets));

  if (models.length === 0) throw new Error("No models could be run");

  const totalWeight = models.reduce((s, m) => s + m.weight, 0);

  const predictions: ForecastPoint[] = targets.map((t, i) => {
    const weightedValue = models.reduce((s, m) => s + m.predictions[i].value * m.weight, 0) / totalWeight;
    // Confidence: weighted average of lows/highs
    const wLow = models.reduce((s, m) => s + m.predictions[i].confidenceLow * m.weight, 0) / totalWeight;
    const wHigh = models.reduce((s, m) => s + m.predictions[i].confidenceHigh * m.weight, 0) / totalWeight;
    return {
      year: t.year,
      month: t.month,
      value: safeNum(Math.max(0, weightedValue)),
      confidenceLow: safeNum(Math.max(0, wLow)),
      confidenceHigh: safeNum(Math.max(0, wHigh)),
    };
  });

  const maes = models.map((m) => m.metrics.mae).filter((v) => v != null) as number[];
  const rmses = models.map((m) => m.metrics.rmse).filter((v) => v != null) as number[];
  const mapes = models.map((m) => m.metrics.mape).filter((v) => v != null) as number[];
  const r2s = models.map((m) => m.metrics.r2).filter((v) => v != null) as number[];
  const wavg = (arr: number[]) =>
    arr.length > 0
      ? models
          .filter((_, i) => i < arr.length)
          .reduce((s, m, i) => s + arr[i] * m.weight, 0) / totalWeight
      : null;

  return {
    predictions,
    metrics: {
      mae: wavg(maes),
      rmse: wavg(rmses),
      mape: wavg(mapes),
      r2: wavg(r2s),
      trainingPeriod: models[0].metrics.trainingPeriod,
    },
  };
}
