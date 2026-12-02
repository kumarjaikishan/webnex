import express from "express";
import { v4 as uuid } from "uuid";
import { db } from "../utils/db.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

const router = express.Router();
router.use(requireAuth);

function scoped(req) {
  const all = db.get("notes");
  if (req.user.role === "admin") return all;
  return all.filter((n) => n.clientId === req.user.id);
}

router.get("/", (req, res) => res.json(scoped(req)));

router.get("/:id", (req, res) => {
  const note = scoped(req).find((n) => n.id === req.params.id);
  if (!note) return res.status(404).json({ error: "Note not found" });
  res.json(note);
});

// welcome | thankyou | issue — sent from admin to a client
router.post("/", requireRole("admin"), (req, res) => {
  const {
    clientId,
    type,
    customTitle,
    message,
    clientName,
    clientEmail,
    companyName,
    projectTitle,
    kickoffDate,
    portalUrl,
  } = req.body || {};
  const cleanMessage = typeof message === "string" ? message.trim() : "";
  if (!clientId || !type || !cleanMessage) {
    return res.status(400).json({ error: "Client, type and message are required." });
  }

  const client =
    clientId !== "client-generic" ? db.findOne("clients", (c) => c.id === clientId) : null;

  const note = db.insert("notes", {
    id: uuid(),
    clientId,
    clientName: clientName || client?.name || "",
    clientEmail: clientEmail || client?.email || "",
    companyName: companyName || client?.company || "",
    projectTitle: projectTitle || "",
    kickoffDate: kickoffDate || "",
    portalUrl: portalUrl || "",
    customTitle: customTitle || "",
    type,
    message: cleanMessage,
    sentAt: new Date().toISOString(),
  });
  res.status(201).json(note);
});

router.put("/:id", requireRole("admin"), (req, res) => {
  const {
    clientId,
    type,
    customTitle,
    message,
    clientName,
    clientEmail,
    companyName,
    projectTitle,
    kickoffDate,
    portalUrl,
  } = req.body || {};
  const patch = {
    ...(clientId !== undefined && { clientId }),
    ...(type !== undefined && { type }),
    ...(customTitle !== undefined && { customTitle }),
    ...(message !== undefined && { message: String(message) }),
    ...(clientName !== undefined && { clientName }),
    ...(clientEmail !== undefined && { clientEmail }),
    ...(companyName !== undefined && { companyName }),
    ...(projectTitle !== undefined && { projectTitle }),
    ...(kickoffDate !== undefined && { kickoffDate }),
    ...(portalUrl !== undefined && { portalUrl }),
  };
  const updated = db.update("notes", req.params.id, patch);
  if (!updated) return res.status(404).json({ error: "Note not found" });
  res.json(updated);
});

router.delete("/:id", requireRole("admin"), (req, res) => {
  const removed = db.remove("notes", req.params.id);
  if (!removed) return res.status(404).json({ error: "Note not found" });
  res.status(204).end();
});

export default router;
