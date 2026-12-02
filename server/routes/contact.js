import express from "express";
import { v4 as uuid } from "uuid";
import { db } from "../utils/db.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

const router = express.Router();

const ALLOWED_STATUSES = new Set(["new", "contacted", "converted", "archived"]);

// Public — the "Contact" form on the portfolio site
router.post("/", (req, res) => {
  const { name, phone, email, businessType, subject, message } = req.body || {};
  const cleanName = typeof name === "string" ? name.trim().slice(0, 120) : "";
  const cleanPhone = typeof phone === "string" ? phone.trim().slice(0, 30) : "";
  const cleanEmail = typeof email === "string" ? email.trim().slice(0, 160) : "";

  if (!cleanName || (!cleanPhone && !cleanEmail)) {
    return res.status(400).json({ error: "Name and at least phone or email are required." });
  }
  if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({ error: "Please enter a valid email address." });
  }

  db.insert("messages", {
    id: uuid(),
    name: cleanName,
    phone: cleanPhone,
    email: cleanEmail,
    businessType: typeof businessType === "string" ? businessType.trim().slice(0, 120) : "",
    subject: typeof subject === "string" && subject.trim() ? subject.trim().slice(0, 160) : "New Project Inquiry",
    message: typeof message === "string" ? message.trim().slice(0, 5000) : "",
    notes: "",
    status: "new", // "new" | "contacted" | "converted" | "archived"
    receivedAt: new Date().toISOString(),
  });
  res.status(201).json({ ok: true });
});

// GET /api/contact - Admin view all messages (newest first)
router.get("/", requireAuth, requireRole("admin"), (req, res) => {
  const messages = [...(db.get("messages") || [])].sort(
    (a, b) => new Date(b.receivedAt || 0) - new Date(a.receivedAt || 0)
  );
  res.json(messages);
});

// PUT /api/contact/:id - Admin update status or notes
router.put("/:id", requireAuth, requireRole("admin"), (req, res) => {
  const { status, notes } = req.body || {};
  if (status !== undefined && !ALLOWED_STATUSES.has(status)) {
    return res.status(400).json({ error: "Invalid inquiry status." });
  }
  const patch = {
    ...(status !== undefined && { status }),
    ...(notes !== undefined && { notes: String(notes).slice(0, 2000) }),
  };
  const updated = db.update("messages", req.params.id, patch);
  if (!updated) {
    return res.status(404).json({ error: "Message not found" });
  }
  res.json(updated);
});

// DELETE /api/contact/:id - Admin delete inquiry
router.delete("/:id", requireAuth, requireRole("admin"), (req, res) => {
  const removed = db.remove("messages", req.params.id);
  if (!removed) {
    return res.status(404).json({ error: "Message not found" });
  }
  res.json({ ok: true });
});

export default router;
