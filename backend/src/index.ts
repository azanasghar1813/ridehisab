import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { actionHandlers, actionSchemas, type ActionName } from "./actions.js";
import { connectDb } from "./db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
const app = new Hono();

app.use("/api/*", cors());

app.get("/api/health", (c) => c.json({ ok: true }));

app.get("/api/app-version", (c) =>
  c.json({
    versionCode: Number(process.env.APP_VERSION_CODE) || 2,
    versionName: process.env.APP_VERSION_NAME || "1.1.0",
    apkUrl:
      process.env.APK_DOWNLOAD_URL ||
      "https://github.com/azanasghar1813/ridehisab/releases/latest/download/app-release.apk",
    notes:
      process.env.APP_RELEASE_NOTES ||
      "Floating panel quick actions, History date filter & delete, Bike launcher icon, and in-app updates.",
  }),
);

app.post("/api/actions/:action", async (c) => {
  const name = c.req.param("action") as ActionName;
  if (!(name in actionSchemas)) {
    return c.json({ error: `Unknown action: ${name}` }, 404);
  }

  let body: unknown = {};
  try {
    const text = await c.req.text();
    body = text ? JSON.parse(text) : {};
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  const parsed = actionSchemas[name].safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Validation failed" }, 400);
  }

  try {
    await connectDb();
    const handler = actionHandlers[name] as (args: unknown) => Promise<unknown>;
    const result = await handler(parsed.data);
    return c.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Database or server error";
    return c.json({ error: message }, 500);
  }
});

// Serve built frontend in production when frontend/dist exists
const frontendDist = path.resolve(__dirname, "../../frontend/dist");
if (fs.existsSync(frontendDist)) {
  app.use("/*", async (c, next) => {
    await next();
    const p = c.req.path;
    if (p === "/" || p === "/index.html" || p === "/sw.js" || p === "/manifest.webmanifest") {
      c.header("Cache-Control", "no-store, no-cache, must-revalidate");
    }
  });
  app.use("/*", serveStatic({ root: path.relative(process.cwd(), frontendDist) }));
  app.get("*", (c) => {
    c.header("Cache-Control", "no-store, no-cache, must-revalidate");
    const html = fs.readFileSync(path.join(frontendDist, "index.html"), "utf-8");
    return c.html(html);
  });
}

const port = Number(process.env.PORT) || 3001;

connectDb().catch((err) => {
  console.warn("MongoDB not connected yet (will retry on request):", err instanceof Error ? err.message : err);
});

console.log(`RideHisab backend running on http://localhost:${port}`);
serve({ fetch: app.fetch, port });
