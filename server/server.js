import express from "express";
import cors from "cors";
import dotenv from "dotenv";

import { db, ensureConnected } from "./utils/db.js";
import authRoutes from "./routes/auth.js";
import projectRoutes from "./routes/projects.js";
import clientRoutes from "./routes/clients.js";
import contractRoutes from "./routes/contracts.js";
import maintenanceRoutes from "./routes/maintenance.js";
import reminderRoutes from "./routes/reminders.js";
import noteRoutes from "./routes/notes.js";
import contactRoutes from "./routes/contact.js";
import invoiceRoutes from "./routes/invoices.js";
import settingsRoutes from "./routes/settings.js";

dotenv.config();
const app = express();

// Simple in-memory rate limiter for sensitive/public endpoints
function createRateLimiter(maxRequests, windowMs) {
  const hits = new Map();
  return (req, res, next) => {
    const key = req.ip || req.headers["x-forwarded-for"] || "unknown";
    const now = Date.now();
    const record = hits.get(key);
    if (!record || now > record.resetAt) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    record.count += 1;
    if (record.count > maxRequests) {
      return res.status(429).json({ error: "Too many requests. Please try again later." });
    }
    next();
  };
}

const allowedOrigins = (process.env.CLIENT_ORIGIN || "")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
        return cb(null, true);
      }
      if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
        return cb(null, true);
      }
      return cb(new Error("Not allowed by CORS"));
    },
  })
);

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});

app.use(express.json({ limit: "2mb" }));

// Ensure MongoDB initial load has completed before handling API data routes
app.use("/api", async (req, res, next) => {
  if (req.path === "/health") return next();
  await ensureConnected();
  next();
});

app.use("/api/auth/login", createRateLimiter(25, 15 * 60 * 1000));
app.use("/api/contact", (req, res, next) => {
  if (req.method === "POST") return createRateLimiter(15, 15 * 60 * 1000)(req, res, next);
  return next();
});

app.use("/api/auth", authRoutes);
app.use("/api/projects", projectRoutes);
app.use("/api/clients", clientRoutes);
app.use("/api/contracts", contractRoutes);
app.use("/api/maintenance", maintenanceRoutes);
app.use("/api/reminders", reminderRoutes);
app.use("/api/notes", noteRoutes);
app.use("/api/contact", contactRoutes);
app.use("/api/invoices", invoiceRoutes);
app.use("/api/settings", settingsRoutes);

// Root Health & Welcome Check
app.get("/", (req, res) => {
  res.json({
    status: "healthy",
    message: "Webnex Devfolio API is online and running!",
    uptime: `${Math.floor(process.uptime())}s`,
    timestamp: new Date().toISOString(),
  });
});

// Detailed API Health Route
app.get("/api/health", (req, res) => {
  const dbConnected = db.isMongoConnected();
  res.status(dbConnected ? 200 : 503).json({
    status: dbConnected ? "healthy" : "degraded",
    dbConnected,
    service: "Webnex Devfolio Backend",
    timestamp: new Date().toISOString(),
    uptime: `${Math.floor(process.uptime())}s`,
  });
});

app.use("/api", (req, res) => {
  res.status(404).json({ error: "API endpoint not found." });
});

app.use((err, req, res, next) => {
  if (err?.type === "entity.parse.failed" || err?.status === 400) {
    return res.status(400).json({ error: "Invalid JSON request body." });
  }
  console.error(err);
  res.status(500).json({ error: "Something went wrong on our end." });
});

if (!process.env.VERCEL) {
  const PORT = process.env.PORT || 5002;
  app.listen(PORT, () => console.log(`API running on port ${PORT}`));
}

export default app;
