import { pgTable, text, serial, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const mineralsTable = pgTable("minerals", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  unit: text("unit").notNull(),
  category: text("category").notNull(),
  description: text("description"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const insertMineralSchema = createInsertSchema(mineralsTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertMineral = z.infer<typeof insertMineralSchema>;
export type Mineral = typeof mineralsTable.$inferSelect;
