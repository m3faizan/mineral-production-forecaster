import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, mineralsTable } from "@workspace/db";
import {
  CreateMineralBody,
  GetMineralParams,
  GetMineralResponse,
  UpdateMineralParams,
  UpdateMineralBody,
  UpdateMineralResponse,
  DeleteMineralParams,
  ListMineralsResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/minerals", async (req, res): Promise<void> => {
  const minerals = await db.select().from(mineralsTable).orderBy(mineralsTable.name);
  res.json(ListMineralsResponse.parse(minerals));
});

router.post("/minerals", async (req, res): Promise<void> => {
  const parsed = CreateMineralBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [mineral] = await db.insert(mineralsTable).values(parsed.data).returning();
  res.status(201).json(GetMineralResponse.parse(mineral));
});

router.get("/minerals/:id", async (req, res): Promise<void> => {
  const params = GetMineralParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [mineral] = await db.select().from(mineralsTable).where(eq(mineralsTable.id, params.data.id));
  if (!mineral) {
    res.status(404).json({ error: "Mineral not found" });
    return;
  }
  res.json(GetMineralResponse.parse(mineral));
});

router.patch("/minerals/:id", async (req, res): Promise<void> => {
  const params = UpdateMineralParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const parsed = UpdateMineralBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [mineral] = await db
    .update(mineralsTable)
    .set(parsed.data)
    .where(eq(mineralsTable.id, params.data.id))
    .returning();
  if (!mineral) {
    res.status(404).json({ error: "Mineral not found" });
    return;
  }
  res.json(UpdateMineralResponse.parse(mineral));
});

router.delete("/minerals/:id", async (req, res): Promise<void> => {
  const params = DeleteMineralParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [mineral] = await db.delete(mineralsTable).where(eq(mineralsTable.id, params.data.id)).returning();
  if (!mineral) {
    res.status(404).json({ error: "Mineral not found" });
    return;
  }
  res.sendStatus(204);
});

export default router;
