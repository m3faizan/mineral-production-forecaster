import { Switch, Route, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Layout } from "@/components/layout";
import Dashboard from "@/pages/dashboard";
import MineralsList from "@/pages/minerals-list";
import MineralDetail from "@/pages/mineral-detail";
import ProductionData from "@/pages/production-data";
import EconomicIndicators from "@/pages/economic-indicators";
import Forecast from "@/pages/forecast";
import ForecastAccuracy from "@/pages/forecast-accuracy";
import Import from "@/pages/import";
import NotFound from "@/pages/not-found";

const queryClient = new QueryClient();

function Router() {
  return (
    <Layout>
      <Switch>
        <Route path="/" component={Dashboard} />
        <Route path="/minerals" component={MineralsList} />
        <Route path="/minerals/:id" component={MineralDetail} />
        <Route path="/production" component={ProductionData} />
        <Route path="/economic-indicators" component={EconomicIndicators} />
        <Route path="/forecast" component={Forecast} />
        <Route path="/forecast-accuracy" component={ForecastAccuracy} />
        <Route path="/import" component={Import} />
        <Route component={NotFound} />
      </Switch>
    </Layout>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <Router />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
