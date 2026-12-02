import express from "express";
import { v4 as uuid } from "uuid";
import { db } from "../utils/db.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

const router = express.Router();

// Public — anyone visiting the portfolio can see projects
router.get("/", (req, res) => {
  const projects = [...(db.get("projects") || [])].sort(
    (a, b) => (a.order ?? 999) - (b.order ?? 999)
  );
  res.json(projects);
});

// Admin only — manage the showcase
router.post("/", requireAuth, requireRole("admin"), (req, res) => {
  const { title, summary, tags, coverColor, liveUrl, featured } = req.body || {};
  const cleanTitle = typeof title === "string" ? title.trim() : "";
  const cleanSummary = typeof summary === "string" ? summary.trim() : "";
  if (!cleanTitle || !cleanSummary) {
    return res.status(400).json({ error: "Title and summary are required." });
  }

  const existing = db.get("projects") || [];
  const maxOrder = existing.reduce((max, p) => Math.max(max, Number(p.order) || 0), 0);

  const project = {
    id: uuid(),
    title: cleanTitle,
    summary: cleanSummary,
    tags: Array.isArray(tags) ? tags.map((t) => String(t).trim()).filter(Boolean) : [],
    coverColor: typeof coverColor === "string" && coverColor.trim() ? coverColor.trim() : "#3A6B63",
    liveUrl: typeof liveUrl === "string" ? liveUrl.trim() : "",
    featured: !!featured,
    order: maxOrder + 1,
  };
  res.status(201).json(db.insert("projects", project));
});

router.put("/:id", requireAuth, requireRole("admin"), (req, res) => {
  const { title, summary, tags, coverColor, liveUrl, featured, order } = req.body || {};
  const patch = {
    ...(title !== undefined && { title: String(title).trim() }),
    ...(summary !== undefined && { summary: String(summary).trim() }),
    ...(tags !== undefined && {
      tags: Array.isArray(tags) ? tags.map((t) => String(t).trim()).filter(Boolean) : [],
    }),
    ...(coverColor !== undefined && { coverColor: String(coverColor).trim() }),
    ...(liveUrl !== undefined && { liveUrl: String(liveUrl).trim() }),
    ...(featured !== undefined && { featured: Boolean(featured) }),
    ...(order !== undefined && !isNaN(Number(order)) && { order: Number(order) }),
  };
  const updated = db.update("projects", req.params.id, patch);
  if (!updated) return res.status(404).json({ error: "Project not found." });
  res.json(updated);
});

router.delete("/:id", requireAuth, requireRole("admin"), (req, res) => {
  const removed = db.remove("projects", req.params.id);
  if (!removed) return res.status(404).json({ error: "Project not found." });
  res.status(204).end();
});

export default router;
