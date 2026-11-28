import express, { type Express } from "express";
import { errorHandler } from "./middleware/error-handler.js";

export function createApp(): Express {
  const app = express();

  app.disable("x-powered-by");
  app.use(express.json({ limit: "256kb" }));
  app.get("/health", (_request, response) => {
    response.json({ status: "ok" });
  });
  app.use((_request, response) => {
    response.status(404).json({ message: "Not Found" });
  });

  app.use(errorHandler);

  return app;
}
