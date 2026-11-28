import { Hono } from "hono";

const app = new Hono();

app.get("/api/health", (context) => context.json({ game: "Snow Rescue", status: "ok" }));

export default app;
