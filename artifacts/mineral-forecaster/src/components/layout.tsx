import { Link, useLocation } from "wouter";
import { 
  BarChart3, 
  Database, 
  LineChart, 
  Activity, 
  TrendingUp, 
  Upload,
  Pickaxe
} from "lucide-react";

export function Layout({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();

  const navItems = [
    { href: "/", label: "Dashboard", icon: BarChart3 },
    { href: "/minerals", label: "Minerals", icon: Pickaxe },
    { href: "/production", label: "Production Data", icon: Database },
    { href: "/economic-indicators", label: "Economic Indicators", icon: Activity },
    { href: "/forecast", label: "Run Forecast", icon: LineChart },
    { href: "/forecast-accuracy", label: "Forecast Accuracy", icon: TrendingUp },
    { href: "/import", label: "Bulk Import", icon: Upload },
  ];

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <aside className="w-64 bg-sidebar border-r border-sidebar-border flex flex-col">
        <div className="h-16 flex items-center px-6 border-b border-sidebar-border">
          <Pickaxe className="w-6 h-6 text-accent mr-3" />
          <span className="font-semibold text-lg text-sidebar-foreground">ResForecaster</span>
        </div>
        <nav className="flex-1 overflow-y-auto py-4">
          <ul className="space-y-1 px-3">
            {navItems.map((item) => {
              const isActive = location === item.href || (item.href !== "/" && location.startsWith(item.href));
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link 
                    href={item.href}
                    className={`flex items-center px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                      isActive 
                        ? "bg-sidebar-primary text-sidebar-primary-foreground" 
                        : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                    }`}
                  >
                    <Icon className="w-4 h-4 mr-3" />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </aside>
      <main className="flex-1 overflow-y-auto bg-background">
        {children}
      </main>
    </div>
  );
}
