# Mineral Production Forecaster

A full-stack, ML-powered mineral and resource production forecasting platform built for Pakistan. It stores historical monthly production data for key minerals and commodities, and uses 7 machine-learning models to generate short- to medium-term forecasts — complete with confidence intervals, model performance metrics, and economic indicator integration.

![Dashboard](https://img.shields.io/badge/Status-Production%20Ready-00b8cc?style=flat-square) ![License](https://img.shields.io/badge/License-MIT-f5a200?style=flat-square) ![Stack](https://img.shields.io/badge/Stack-TypeScript%20%7C%20React%20%7C%20Node.js%20%7C%20PostgreSQL-070918?style=flat-square)

---

## Features

### Forecasting
- **7 ML models** available per mineral:
  - Linear Regression (with economic indicator features)
  - Exponential Smoothing (Holt-Winters)
  - ARIMA (AutoRegressive Integrated Moving Average)
  - SARIMA (Seasonal ARIMA with Yule-Walker estimation)
  - Theta Method (M3 competition winner — SES + amplified trend)
  - Prophet Lite (piecewise linear + Fourier seasonality + changepoints)
  - Ensemble (R²-weighted combination of any subset of models)
- **Confidence intervals** on all forecasts — calibrated, slowly-widening bands
- **Economic indicators** as features: LSM Index, Electricity Production, Interest Rate, Exchange Rate, CPI, GDP Growth
- **Model performance metrics**: MAE, RMSE, MAPE, R² — with plain-English interpretations and colour-coded quality signals

### Data Management
- Historical monthly production data for 7 minerals: Chromite, Coal, Rock Salt, Sulphur, Limestone, Marble, Silica Sand
- Bulk CSV import with validation and error reporting
- Full CRUD on production records (add, edit, delete)
- Economic indicators panel (add/remove indicators over time)

### UI
- **Palantir Foundry-inspired dark theme**: `#070918` background, teal `#00b8cc` primary, amber `#f5a200` accent
- JetBrains Mono as the primary UI font
- Recharts for interactive forecast visualisation with zooming and tooltips
- Responsive layout — works on desktop and tablet

---

## Architecture

This project is a **pnpm monorepo** with the following packages:

```
.
├── artifacts/
│   ├── api-server/          # Express + Drizzle ORM REST API
│   └── mineral-forecaster/  # React + Vite frontend (SPA)
├── lib/
│   ├── api-spec/            # OpenAPI spec (source of truth)
│   ├── api-zod/             # Auto-generated Zod validation schemas
│   ├── api-client-react/    # Auto-generated React Query API client
│   └── db/                  # Drizzle schema + migrations
```

### Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 18, Vite, TailwindCSS, shadcn/ui, Recharts |
| Backend | Node.js, Express, TypeScript |
| Database | PostgreSQL (Drizzle ORM) |
| Validation | Zod (generated from OpenAPI spec) |
| API Client | TanStack React Query (generated) |
| Package Manager | pnpm workspaces |
| Font | JetBrains Mono (Google Fonts) |

---

## Getting Started

### Prerequisites

- Node.js 18+
- pnpm 8+
- PostgreSQL database (connection string required)

### Installation

```bash
git clone https://github.com/m3faizan/mineral-production-forecaster.git
cd mineral-production-forecaster
pnpm install
```

### Environment Variables

Create a `.env` file in the root or set the following variables:

```env
DATABASE_URL=postgresql://user:password@host:5432/dbname
SESSION_SECRET=your-session-secret
PORT=8080
```

### Database Setup

```bash
pnpm --filter @workspace/db run db:push
```

### Run in Development

Start both the API server and the frontend in separate terminals:

```bash
# Terminal 1 — API server (default: port 8080)
pnpm --filter @workspace/api-server run dev

# Terminal 2 — Frontend (default: port 5173)
pnpm --filter @workspace/mineral-forecaster run dev
```

### Build for Production

```bash
pnpm --filter @workspace/mineral-forecaster run build
pnpm --filter @workspace/api-server run build
```

---

## Forecasting Models

### Linear Regression
Uses historical production values plus selected economic indicator time-series as features. Fits an ordinary least-squares model. Best for minerals with a clear long-term trend correlated to macro indicators.

**Params**: `trainingMonths`, `selectedIndicators`

### Exponential Smoothing (Holt-Winters)
Double exponential smoothing with additive trend component (α for level, β for trend). Handles trending data without seasonality assumptions.

**Params**: `alpha`, `beta`, `trainingMonths`

### ARIMA
AutoRegressive Integrated Moving Average. Differences the series to achieve stationarity (I), then applies AR and MA terms. Suitable for non-seasonal series with auto-correlation.

**Params**: `p` (AR order), `d` (differencing), `q` (MA order), `trainingMonths`

### SARIMA
Extends ARIMA with seasonal AR and MA components estimated via Yule-Walker equations. Captures periodic patterns (e.g. monsoon effects on coal or rock salt production).

**Params**: `p`, `d`, `q`, `P` (seasonal AR), `D` (seasonal differencing), `Q` (seasonal MA), `s` (period), `trainingMonths`

### Theta Method
Winner of the M3 forecasting competition. Decomposes the series into two Theta lines (0 and 2), forecasts each with SES and a trend component, then recombines. Robust on short series.

**Params**: `thetaValue`, `trainingMonths`

### Prophet Lite
Inspired by Facebook Prophet. Fits a piecewise linear trend with automatic changepoint detection, plus Fourier-based seasonality terms. Handles sudden structural breaks well.

**Params**: `nChangepoints`, `changepointScale`, `fourierOrder`, `trainingMonths`

### Ensemble
Weighted combination of any subset of the above models. Weights are proportional to each model's R² score on training data — better-fitting models get more influence.

**Params**: `includeLinear`, `includeExpSmoothing`, `includeArima`, `includeSarima`, `includeTheta`, `includeProphet`, plus all individual model params.

---

## Performance Metrics

| Metric | Meaning | Good Range |
|---|---|---|
| **MAE** | Average absolute forecast error in production units | As low as possible |
| **RMSE** | Like MAE, but large errors count more — sensitive to outliers | As low as possible |
| **MAPE** | Average % error — scale-independent, easy to compare | < 5% excellent, < 10% good |
| **R²** | Fraction of production variance explained by the model | > 0.85 good, > 0.95 excellent |

---

## Minerals Supported

| ID | Mineral | Unit |
|---|---|---|
| 1 | Chromite | Tonnes |
| 2 | Coal | Tonnes |
| 3 | Rock Salt | Tonnes |
| 4 | Sulphur | Tonnes |
| 5 | Limestone | Tonnes |
| 6 | Marble | Tonnes |
| 7 | Silica Sand | Tonnes |

Oil, gas, and LPG support is also accommodated in the data model for future extension.

---

## API Reference

The API is fully described via OpenAPI spec at `lib/api-spec/`. Key endpoints:

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/minerals` | List all minerals |
| `GET` | `/api/production/:mineralId` | Get production records |
| `POST` | `/api/production` | Add a production record |
| `PUT` | `/api/production/:id` | Update a production record |
| `DELETE` | `/api/production/:id` | Delete a production record |
| `POST` | `/api/production/bulk` | Bulk import from CSV |
| `POST` | `/api/forecast/run` | Run a forecast |
| `GET` | `/api/economic-indicators` | List indicators |
| `POST` | `/api/economic-indicators` | Add an indicator value |
| `GET` | `/api/dashboard` | Dashboard summary stats |

---

## Project Structure (Detail)

```
artifacts/api-server/src/
├── routes/
│   ├── forecast.ts          # POST /forecast/run — model dispatch
│   ├── production.ts        # CRUD for production records
│   ├── minerals.ts          # Mineral list
│   ├── dashboard.ts         # Dashboard stats
│   ├── economic_indicators.ts
│   └── import.ts            # Bulk CSV import
├── lib/
│   ├── forecasting.ts       # All 7 ML model implementations
│   └── logger.ts
└── index.ts                 # Express app + route mounting

artifacts/mineral-forecaster/src/
├── pages/
│   ├── forecast.tsx         # Run forecast + chart + metrics
│   ├── forecast-accuracy.tsx
│   ├── production-data.tsx  # View/add/edit/delete records
│   ├── economic-indicators.tsx
│   ├── dashboard.tsx
│   ├── minerals-list.tsx
│   ├── mineral-detail.tsx
│   └── import.tsx           # Bulk CSV import UI
├── index.css                # Palantir Foundry dark theme
└── main.tsx
```

---

## Contributing

Pull requests are welcome. For major changes, please open an issue first.

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/new-model`)
3. Commit your changes (`git commit -m 'feat: add new forecasting model'`)
4. Push to the branch (`git push origin feature/new-model`)
5. Open a Pull Request

---

## License

MIT — see [LICENSE](LICENSE) for details.
