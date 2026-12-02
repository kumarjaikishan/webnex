import express from "express";
import { v4 as uuid } from "uuid";
import { db } from "../utils/db.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

const router = express.Router();
router.use(requireAuth);

function scoped(req) {
  const all = db.get("reminders");
  if (req.user.role === "admin") return all;
  return all.filter((r) => r.clientId === req.user.id);
}

router.get("/", (req, res) => res.json(scoped(req)));

router.post("/", requireRole("admin"), (req, res) => {
  const { clientId, title, dueDate, type } = req.body || {};
  const cleanTitle = typeof title === "string" ? title.trim() : "";
  if (!cleanTitle || !dueDate) {
    return res.status(400).json({ error: "Title and due date are required." });
  }
  const reminder = db.insert("reminders", {
    id: uuid(),
    clientId: clientId || "general",
    title: cleanTitle,
    dueDate,
    type: type || "general", // maintenance | contract | issue | general | payment_reminder
    done: false,
    lastRemindedAt: null,
    reminderCount: 0,
    createdAt: new Date().toISOString(),
  });
  res.status(201).json(reminder);
});

router.put("/:id", requireRole("admin"), (req, res) => {
  const { clientId, title, dueDate, type, done } = req.body || {};
  if (title !== undefined && (!title || !String(title).trim())) {
    return res.status(400).json({ error: "Title cannot be empty." });
  }
  const patch = {
    ...(clientId !== undefined && { clientId: clientId || "general" }),
    ...(title !== undefined && { title: String(title).trim() }),
    ...(dueDate !== undefined && { dueDate }),
    ...(type !== undefined && { type }),
    ...(done !== undefined && { done: Boolean(done) }),
  };
  const updated = db.update("reminders", req.params.id, patch);
  if (!updated) return res.status(404).json({ error: "Reminder not found." });
  res.json(updated);
});

router.post("/:id/send-reminder", requireRole("admin"), (req, res) => {
  const existing = db.findOne("reminders", (r) => r.id === req.params.id);
  if (!existing) return res.status(404).json({ error: "Reminder not found." });
  const updated = db.update("reminders", req.params.id, {
    lastRemindedAt: new Date().toISOString(),
    reminderCount: (existing.reminderCount || 0) + 1,
  });
  res.json(updated);
});

router.delete("/:id", requireRole("admin"), (req, res) => {
  const removed = db.remove("reminders", req.params.id);
  if (!removed) return res.status(404).json({ error: "Reminder not found." });
  res.status(204).end();
});

export default router;
