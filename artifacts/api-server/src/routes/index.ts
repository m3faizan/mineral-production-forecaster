import { Router, type IRouter } from "express";
import healthRouter from "./health";
import mineralsRouter from "./minerals";
import productionRouter from "./production";
import economicIndicatorsRouter from "./economic_indicators";
import forecastRouter from "./forecast";
import dashboardRouter from "./dashboard";
import importRouter from "./import";

const router: IRouter = Router();

router.use(healthRouter);
router.use(mineralsRouter);
router.use(productionRouter);
router.use(economicIndicatorsRouter);
router.use(forecastRouter);
router.use(dashboardRouter);
router.use(importRouter);

export default router;
