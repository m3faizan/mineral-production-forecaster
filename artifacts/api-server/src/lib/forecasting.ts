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

function monthIndex(year: number, month: number): number {
  return year * 12 + month;
}

function stdDev(values: number[]): number {
  const clean = values.filter((v) => isFinite(v) && !isNaN(v));
  if (clean.length < 2) return 0;
  const mean = clean.reduce((a, b) => a + b, 0) / clean.length;
  const variance = clean.reduce((a, b) => a + (b - mean) ** 2, 0) / (clean.length - 1);
  const sd = Math.sqrt(variance);
  return isNaN(sd) ? 0 : sd;
}

function safeNum(v: number, fallback = 0): number {
  return isNaN(v) || !isFinite(v) ? fallback : v;
}

function computeMetrics(actuals: number[], predicted: number[]): { mae: number; rmse: number; mape: number; r2: number } {
  const n = actuals.length;
  if (n === 0) return { mae: 0, rmse: 0, mape: 0, r2: 0 };

  const errors = actuals.map((a, i) => a - safeNum(predicted[i]));
  const absErrors = errors.map((e) => Math.abs(e));
  const mae = safeNum(absErrors.reduce((a, b) => a + b, 0) / n);
  const rmse = safeNum(Math.sqrt(errors.map((e) => e ** 2).reduce((a, b) => a + b, 0) / n));

  const nonZeroIdx = actuals.map((a, i) => i).filter((i) => actuals[i] !== 0);
  const mape =
    nonZeroIdx.length > 0
      ? safeNum((nonZeroIdx.reduce((acc, i) => acc + Math.abs((actuals[i] - predicted[i]) / actuals[i]), 0) / nonZeroIdx.length) * 100)
      : 0;

  const meanActual = actuals.reduce((a, b) => a + b, 0) / n;
  const ssTot = actuals.reduce((acc, a) => acc + (a - meanActual) ** 2, 0);
  const ssRes = errors.reduce((acc, e) => acc + e ** 2, 0);
  const r2 = safeNum(ssTot === 0 ? 1 : 1 - ssRes / ssTot);

  return { mae, rmse, mape, r2 };
}

export function linearRegression(
  trainingData: DataPoint[],
  targets: Array<{ year: number; month: number }>,
  useEconomicIndicators: boolean
): { predictions: ForecastPoint[]; metrics: ModelMetrics } {
  if (trainingData.length < 3) {
    throw new Error("Not enough training data (need at least 3 data points)");
  }

  const sorted = [...trainingData].sort((a, b) => monthIndex(a.year, a.month) - monthIndex(b.year, b.month));
  const baseIdx = monthIndex(sorted[0].year, sorted[0].month);
  const xs = sorted.map((d) => monthIndex(d.year, d.month) - baseIdx);
  const ys = sorted.map((d) => d.value);

  let features: number[][];
  if (useEconomicIndicators) {
    const ecoVecs = sorted.map((d) => [
      d.lsmIndex ?? 0,
      d.electricityProduction ?? 0,
      d.interestRate ?? 0,
      d.exchangeRate ?? 0,
      d.mineralExportValue ?? 0,
      d.mineralImportValue ?? 0,
    ]);
    const hasAnyEco = ecoVecs.some((eco) => eco.some((v) => v !== 0));
    features = hasAnyEco
      ? sorted.map((d, i) => [xs[i], ...ecoVecs[i]])
      : xs.map((x) => [x]);
  } else {
    features = xs.map((x) => [x]);
  }

  const n = features.length;
  const numCols = features[0].length;

  const X: number[][] = features.map((row) => [1, ...row]);
  const Xt = transpose(X);
  const XtX = matMul(Xt, X);
  const XtY = matVecMul(Xt, ys);

  let coeffs: number[];
  try {
    coeffs = solveLinear(XtX, XtY);
  } catch {
    const slope = (ys[n - 1] - ys[0]) / (xs[n - 1] - xs[0] || 1);
    const intercept = ys[0] - slope * xs[0];
    coeffs = [intercept, slope];
  }

  const trainPredicted = X.map((row) => row.reduce((sum, x, j) => sum + x * coeffs[j], 0));
  const residuals = ys.map((y, i) => y - trainPredicted[i]);
  const residualStd = stdDev(residuals);

  const metrics = computeMetrics(ys, trainPredicted);
  const firstPeriod = `${sorted[0].year}-${String(sorted[0].month).padStart(2, "0")}`;
  const lastPeriod = `${sorted[n - 1].year}-${String(sorted[n - 1].month).padStart(2, "0")}`;

  const predictions: ForecastPoint[] = targets.map((t) => {
    const tIdx = monthIndex(t.year, t.month) - baseIdx;
    const row = [1, tIdx, ...new Array(numCols - 1).fill(0)];
    const predicted = safeNum(row.slice(0, coeffs.length).reduce((sum, x, j) => sum + x * coeffs[j], 0));
    const z = 1.96;
    const margin = z * residualStd;
    return {
      year: t.year,
      month: t.month,
      value: Math.max(0, predicted),
      confidenceLow: Math.max(0, safeNum(predicted - margin)),
      confidenceHigh: Math.max(0, safeNum(predicted + margin)),
    };
  });

  return {
    predictions,
    metrics: {
      ...metrics,
      trainingPeriod: `${firstPeriod} to ${lastPeriod}`,
    },
  };
}

export function exponentialSmoothing(
  trainingData: DataPoint[],
  targets: Array<{ year: number; month: number }>
): { predictions: ForecastPoint[]; metrics: ModelMetrics } {
  if (trainingData.length < 3) {
    throw new Error("Not enough training data (need at least 3 data points)");
  }

  const sorted = [...trainingData].sort((a, b) => monthIndex(a.year, a.month) - monthIndex(b.year, b.month));
  const ys = sorted.map((d) => d.value);
  const n = ys.length;

  const alpha = 0.3;
  const beta = 0.1;

  let level = ys[0];
  let trend = ys.length > 1 ? ys[1] - ys[0] : 0;
  const smoothed: number[] = [level];

  for (let i = 1; i < n; i++) {
    const prevLevel = level;
    level = alpha * ys[i] + (1 - alpha) * (level + trend);
    trend = beta * (level - prevLevel) + (1 - beta) * trend;
    smoothed.push(level);
  }

  const metrics = computeMetrics(ys, smoothed);
  const firstPeriod = `${sorted[0].year}-${String(sorted[0].month).padStart(2, "0")}`;
  const lastPeriod = `${sorted[n - 1].year}-${String(sorted[n - 1].month).padStart(2, "0")}`;

  const residualStd = stdDev(ys.map((y, i) => y - smoothed[i]));

  const predictions: ForecastPoint[] = targets.map((t, i) => {
    const stepsAhead = i + 1;
    const predicted = level + stepsAhead * trend;
    const margin = 1.96 * residualStd * Math.sqrt(stepsAhead);
    return {
      year: t.year,
      month: t.month,
      value: Math.max(0, predicted),
      confidenceLow: Math.max(0, predicted - margin),
      confidenceHigh: Math.max(0, predicted + margin),
    };
  });

  return {
    predictions,
    metrics: {
      ...metrics,
      trainingPeriod: `${firstPeriod} to ${lastPeriod}`,
    },
  };
}

export function arima(
  trainingData: DataPoint[],
  targets: Array<{ year: number; month: number }>
): { predictions: ForecastPoint[]; metrics: ModelMetrics } {
  if (trainingData.length < 6) {
    throw new Error("ARIMA needs at least 6 data points");
  }

  const sorted = [...trainingData].sort((a, b) => monthIndex(a.year, a.month) - monthIndex(b.year, b.month));
  const ys = sorted.map((d) => d.value);
  const n = ys.length;

  const diffs: number[] = [];
  for (let i = 1; i < n; i++) {
    diffs.push(ys[i] - ys[i - 1]);
  }

  const phi = computeAR1(diffs);
  const diffMean = diffs.reduce((a, b) => a + b, 0) / diffs.length;

  const arimaSmoothed: number[] = [...ys];
  const lastDiff = diffs[diffs.length - 1];
  const lastY = ys[n - 1];

  const residualStd = stdDev(diffs.map((d, i) => (i > 0 ? d - phi * diffs[i - 1] - (1 - phi) * diffMean : 0)).slice(1));
  const firstPeriod = `${sorted[0].year}-${String(sorted[0].month).padStart(2, "0")}`;
  const lastPeriod = `${sorted[n - 1].year}-${String(sorted[n - 1].month).padStart(2, "0")}`;

  let prevDiff = lastDiff;
  let prevY = lastY;
  const predictions: ForecastPoint[] = targets.map((t, i) => {
    const forecastDiff = phi * prevDiff + (1 - phi) * diffMean;
    const predicted = prevY + forecastDiff;
    prevDiff = forecastDiff;
    prevY = predicted;
    const margin = 1.96 * residualStd * Math.sqrt(i + 1);
    return {
      year: t.year,
      month: t.month,
      value: Math.max(0, predicted),
      confidenceLow: Math.max(0, predicted - margin),
      confidenceHigh: Math.max(0, predicted + margin),
    };
  });

  const trainPredicted = ys.map((_, i) => (i === 0 ? ys[0] : ys[i - 1] + phi * (ys[i - 1] - (i > 1 ? ys[i - 2] : ys[i - 1])) + (1 - phi) * diffMean));
  const metrics = computeMetrics(ys, trainPredicted);

  return {
    predictions,
    metrics: {
      ...metrics,
      trainingPeriod: `${firstPeriod} to ${lastPeriod}`,
    },
  };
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

export function ensembleForecast(
  trainingData: DataPoint[],
  targets: Array<{ year: number; month: number }>,
  useEconomicIndicators: boolean
): { predictions: ForecastPoint[]; metrics: ModelMetrics } {
  const models: Array<{ predictions: ForecastPoint[]; metrics: ModelMetrics }> = [];

  try {
    models.push(linearRegression(trainingData, targets, useEconomicIndicators));
  } catch {}
  try {
    models.push(exponentialSmoothing(trainingData, targets));
  } catch {}
  try {
    models.push(arima(trainingData, targets));
  } catch {}

  if (models.length === 0) {
    throw new Error("No models could be run");
  }

  const predictions: ForecastPoint[] = targets.map((t, i) => {
    const vals = models.map((m) => m.predictions[i].value);
    const lows = models.map((m) => m.predictions[i].confidenceLow);
    const highs = models.map((m) => m.predictions[i].confidenceHigh);
    const avg = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / arr.length;
    return {
      year: t.year,
      month: t.month,
      value: avg(vals),
      confidenceLow: Math.min(...lows),
      confidenceHigh: Math.max(...highs),
    };
  });

  const firstMetrics = models[0].metrics;
  const maes = models.map((m) => m.metrics.mae).filter((v) => v != null) as number[];
  const rmses = models.map((m) => m.metrics.rmse).filter((v) => v != null) as number[];
  const mapes = models.map((m) => m.metrics.mape).filter((v) => v != null) as number[];
  const r2s = models.map((m) => m.metrics.r2).filter((v) => v != null) as number[];
  const avg = (arr: number[]) => (arr.length > 0 ? arr.reduce((a, b) => a + b, 0) / arr.length : null);

  return {
    predictions,
    metrics: {
      mae: avg(maes),
      rmse: avg(rmses),
      mape: avg(mapes),
      r2: avg(r2s),
      trainingPeriod: firstMetrics.trainingPeriod,
    },
  };
}

function transpose(matrix: number[][]): number[][] {
  return matrix[0].map((_, j) => matrix.map((row) => row[j]));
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
      for (let k = col; k <= n; k++) {
        aug[row][k] -= factor * aug[col][k];
      }
    }
  }

  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    x[i] = aug[i][n];
    for (let j = i + 1; j < n; j++) {
      x[i] -= aug[i][j] * x[j];
    }
    x[i] /= aug[i][i];
  }
  return x;
}
