import { Router, type IRouter } from "express";
import { eq, and, inArray } from "drizzle-orm";
import { db, productionTable } from "@workspace/db";
import {
  CreateProductionRecordBody,
  GetProductionRecordParams,
  GetProductionRecordResponse,
  UpdateProductionRecordParams,
  UpdateProductionRecordBody,
  UpdateProductionRecordResponse,
  DeleteProductionRecordParams,
  ListProductionDataResponse,
  ListProductionDataQueryParams,
  BatchUpdateProductionBody,
  BatchDeleteProductionBody,
} from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/production", async (req, res): Promise<void> => {
  const query = ListProductionDataQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: query.error.message });
    return;
  }

  const { mineralId, fromYear, fromMonth, toYear, toMonth, dataType } = query.data;

  const conditions = [];
  if (mineralId != null) {
    conditions.push(eq(productionTable.mineralId, mineralId));
  }
  if (dataType && dataType !== "all") {
    conditions.push(eq(productionTable.dataType, dataType));
  }

  let rows = await db
    .select()
    .from(productionTable)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(productionTable.year, productionTable.month);

  if (fromYear != null && fromMonth != null) {
    rows = rows.filter((r) => r.year > fromYear || (r.year === fromYear && r.month >= fromMonth));
  }
  if (toYear != null && toMonth != null) {
    rows = rows.filter((r) => r.year < toYear || (r.year === toYear && r.month <= toMonth));
  }

  res.json(ListProductionDataResponse.parse(rows));
});

router.post("/production", async (req, res): Promise<void> => {
  const parsed = CreateProductionRecordBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [record] = await db.insert(productionTable).values(parsed.data).returning();
  res.status(201).json(GetProductionRecordResponse.parse(record));
});

router.patch("/production/batch", async (req, res): Promise<void> => {
  const parsed = BatchUpdateProductionBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const { ids, data } = parsed.data;
  const updateData: Record<string, unknown> = { updatedAt: new Date() };
  if (data.value !== undefined) updateData.value = data.value;
  if (data.dataType !== undefined) updateData.dataType = data.dataType;
  if (data.notes !== undefined) updateData.notes = data.notes;

  const updated = await db
    .update(productionTable)
    .set(updateData)
    .where(inArray(productionTable.id, ids))
    .returning({ id: productionTable.id });

  res.json({ updated: updated.length });
});

router.delete("/production/batch", async (req, res): Promise<void> => {
  const parsed = BatchDeleteProductionBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const { ids } = parsed.data;
  await db.delete(productionTable).where(inArray(productionTable.id, ids));
  res.json({ deleted: ids.length });
});

router.get("/production/:id", async (req, res): Promise<void> => {
  const params = GetProductionRecordParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [record] = await db.select().from(productionTable).where(eq(productionTable.id, params.data.id));
  if (!record) {
    res.status(404).json({ error: "Production record not found" });
    return;
  }
  res.json(GetProductionRecordResponse.parse(record));
});

router.patch("/production/:id", async (req, res): Promise<void> => {
  const params = UpdateProductionRecordParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const parsed = UpdateProductionRecordBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [record] = await db
    .update(productionTable)
    .set(parsed.data)
    .where(eq(productionTable.id, params.data.id))
    .returning();
  if (!record) {
    res.status(404).json({ error: "Production record not found" });
    return;
  }
  res.json(UpdateProductionRecordResponse.parse(record));
});

router.delete("/production/:id", async (req, res): Promise<void> => {
  const params = DeleteProductionRecordParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [record] = await db.delete(productionTable).where(eq(productionTable.id, params.data.id)).returning();
  if (!record) {
    res.status(404).json({ error: "Production record not found" });
    return;
  }
  res.sendStatus(204);
});

export default router;
