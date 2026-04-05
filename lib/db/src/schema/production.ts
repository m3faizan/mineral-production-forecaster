import { pgTable, text, serial, timestamp, integer, real } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const productionTable = pgTable("production", {
  id: serial("id").primaryKey(),
  mineralId: integer("mineral_id").notNull(),
  year: integer("year").notNull(),
  month: integer("month").notNull(),
  value: real("value").notNull(),
  dataType: text("data_type").notNull().default("actual"),
  confidenceLow: real("confidence_low"),
  confidenceHigh: real("confidence_high"),
  modelUsed: text("model_used"),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const insertProductionSchema = createInsertSchema(productionTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertProduction = z.infer<typeof insertProductionSchema>;
export type Production = typeof productionTable.$inferSelect;
