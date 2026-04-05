import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import { db, economicIndicatorsTable } from "@workspace/db";
import {
  CreateEconomicIndicatorBody,
  UpdateEconomicIndicatorParams,
  UpdateEconomicIndicatorBody,
  UpdateEconomicIndicatorResponse,
  DeleteEconomicIndicatorParams,
  ListEconomicIndicatorsResponse,
  ListEconomicIndicatorsQueryParams,
} from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/economic-indicators", async (req, res): Promise<void> => {
  const query = ListEconomicIndicatorsQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: query.error.message });
    return;
  }

  const { fromYear, fromMonth, toYear, toMonth } = query.data;

  let rows = await db
    .select()
    .from(economicIndicatorsTable)
    .orderBy(economicIndicatorsTable.year, economicIndicatorsTable.month);

  if (fromYear != null && fromMonth != null) {
    rows = rows.filter((r) => r.year > fromYear || (r.year === fromYear && r.month >= fromMonth));
  }
  if (toYear != null && toMonth != null) {
    rows = rows.filter((r) => r.year < toYear || (r.year === toYear && r.month <= toMonth));
  }

  res.json(ListEconomicIndicatorsResponse.parse(rows));
});

router.post("/economic-indicators", async (req, res): Promise<void> => {
  const parsed = CreateEconomicIndicatorBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [record] = await db.insert(economicIndicatorsTable).values(parsed.data).returning();
  res.status(201).json(record);
});

router.patch("/economic-indicators/:id", async (req, res): Promise<void> => {
  const params = UpdateEconomicIndicatorParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const parsed = UpdateEconomicIndicatorBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [record] = await db
    .update(economicIndicatorsTable)
    .set(parsed.data)
    .where(eq(economicIndicatorsTable.id, params.data.id))
    .returning();
  if (!record) {
    res.status(404).json({ error: "Indicator record not found" });
    return;
  }
  res.json(UpdateEconomicIndicatorResponse.parse(record));
});

router.delete("/economic-indicators/:id", async (req, res): Promise<void> => {
  const params = DeleteEconomicIndicatorParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [record] = await db
    .delete(economicIndicatorsTable)
    .where(eq(economicIndicatorsTable.id, params.data.id))
    .returning();
  if (!record) {
    res.status(404).json({ error: "Indicator record not found" });
    return;
  }
  res.sendStatus(204);
});

export default router;
