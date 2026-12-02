import express from "express";
import { v4 as uuid } from "uuid";
import { db } from "../utils/db.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

const router = express.Router();
router.use(requireAuth);

function scoped(req) {
  const all = db.get("contracts");
  if (req.user.role === "admin") return all;
  return all.filter((c) => c.clientId === req.user.id);
}

router.get("/", (req, res) => res.json(scoped(req)));

router.get("/:id", (req, res) => {
  const contracts = scoped(req);
  const contract = contracts.find((c) => c.id === req.params.id);
  if (!contract) return res.status(404).json({ error: "Contract not found." });
  res.json(contract);
});

const ALLOWED_STATUSES = new Set(["draft", "sent", "signed", "active"]);

router.post("/", requireRole("admin"), (req, res) => {
  const { clientId, title, scope, terms, amount, status } = req.body || {};
  const cleanTitle = typeof title === "string" ? title.trim() : "";
  if (!clientId || !cleanTitle) return res.status(400).json({ error: "Client and title are required." });

  const parsedAmount = Number(amount || 0);
  if (isNaN(parsedAmount) || parsedAmount < 0) {
    return res.status(400).json({ error: "Amount must be a valid non-negative number." });
  }

  const finalStatus = status && ALLOWED_STATUSES.has(status) ? status : "draft";
  const bodyText = typeof terms === "string" ? terms : (typeof scope === "string" ? scope : "");

  const contract = db.insert("contracts", {
    id: uuid(),
    clientId,
    title: cleanTitle,
    scope: bodyText,
    terms: bodyText,
    amount: parsedAmount,
    status: finalStatus,
    issuedAt: new Date().toISOString(),
  });
  res.status(201).json(contract);
});

router.put("/:id", requireRole("admin"), (req, res) => {
  const { clientId, title, scope, terms, amount, status } = req.body || {};
  if (title !== undefined && (!title || !String(title).trim())) {
    return res.status(400).json({ error: "Title cannot be empty." });
  }
  if (status !== undefined && !ALLOWED_STATUSES.has(status)) {
    return res.status(400).json({ error: "Invalid contract status." });
  }
  if (amount !== undefined && (isNaN(Number(amount)) || Number(amount) < 0)) {
    return res.status(400).json({ error: "Amount must be a valid non-negative number." });
  }

  const bodyText = typeof terms === "string" ? terms : (typeof scope === "string" ? scope : undefined);
  const patch = {
    ...(clientId !== undefined && { clientId }),
    ...(title !== undefined && { title: String(title).trim() }),
    ...(bodyText !== undefined && { scope: bodyText, terms: bodyText }),
    ...(amount !== undefined && { amount: Number(amount) }),
    ...(status !== undefined && { status }),
  };
  const updated = db.update("contracts", req.params.id, patch);
  if (!updated) return res.status(404).json({ error: "Contract not found." });
  res.json(updated);
});

router.delete("/:id", requireRole("admin"), (req, res) => {
  const removed = db.remove("contracts", req.params.id);
  if (!removed) return res.status(404).json({ error: "Contract not found." });
  res.status(204).end();
});

export default router;
