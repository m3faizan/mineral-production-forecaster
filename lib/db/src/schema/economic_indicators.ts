import { pgTable, serial, timestamp, integer, real } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const economicIndicatorsTable = pgTable("economic_indicators", {
  id: serial("id").primaryKey(),
  year: integer("year").notNull(),
  month: integer("month").notNull(),
  lsmIndex: real("lsm_index"),
  electricityProduction: real("electricity_production"),
  interestRate: real("interest_rate"),
  exchangeRate: real("exchange_rate"),
  mineralExportValue: real("mineral_export_value"),
  mineralImportValue: real("mineral_import_value"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const insertEconomicIndicatorSchema = createInsertSchema(economicIndicatorsTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertEconomicIndicator = z.infer<typeof insertEconomicIndicatorSchema>;
export type EconomicIndicator = typeof economicIndicatorsTable.$inferSelect;
