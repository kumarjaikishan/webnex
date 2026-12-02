import express from "express";
import bcrypt from "bcryptjs";
import { v4 as uuid } from "uuid";
import { db } from "../utils/db.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

const router = express.Router();
router.use(requireAuth);

// Admin: list all clients (with a summary of their CRM data attached)
router.get("/", requireRole("admin"), (req, res) => {
  const clients = db.get("clients");
  const contracts = db.get("contracts");
  const maintenance = db.get("maintenance");
  const reminders = db.get("reminders");

  const contractCounts = new Map();
  for (const x of contracts) {
    contractCounts.set(x.clientId, (contractCounts.get(x.clientId) || 0) + 1);
  }

  const maintByClient = new Map();
  for (const x of maintenance) {
    const prev = maintByClient.get(x.clientId);
    if (!prev || (prev.status !== "active" && x.status === "active")) {
      maintByClient.set(x.clientId, x);
    }
  }

  const openReminderCounts = new Map();
  for (const x of reminders) {
    if (!x.done) {
      openReminderCounts.set(x.clientId, (openReminderCounts.get(x.clientId) || 0) + 1);
    }
  }

  const enriched = clients.map((c) => ({
    ...c,
    contractCount: contractCounts.get(c.id) || 0,
    maintenancePlan: maintByClient.get(c.id) || null,
    openReminders: openReminderCounts.get(c.id) || 0,
  }));
  res.json(enriched);
});

// Admin: create a client (also creates their portal login)
router.post("/", requireRole("admin"), (req, res) => {
  const { name, email, company, password, notes } = req.body || {};
  if (typeof name !== "string" || typeof email !== "string" || typeof password !== "string") {
    return res.status(400).json({ error: "Name, email and a starting password are required." });
  }
  const cleanName = name.trim();
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanName || !cleanEmail || !password.trim()) {
    return res.status(400).json({ error: "Name, email and a starting password are required." });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({ error: "Please enter a valid email address." });
  }
  if (password.length < 6 || password.length > 72) {
    return res.status(400).json({ error: "Password must be between 6 and 72 characters." });
  }

  const exists = db.findOne("users", (u) => u.email?.toLowerCase() === cleanEmail);
  if (exists) return res.status(409).json({ error: "A user with this email already exists." });

  const clientId = uuid();
  db.insert("users", {
    id: clientId,
    role: "client",
    name: cleanName,
    email: cleanEmail,
    passwordHash: bcrypt.hashSync(password, 10),
    tokenVersion: 1,
    createdAt: new Date().toISOString(),
  });
  const client = db.insert("clients", {
    id: clientId,
    name: cleanName,
    email: cleanEmail,
    company: typeof company === "string" ? company.trim() : "",
    notes: typeof notes === "string" ? notes.trim() : "",
    status: "active",
    createdAt: new Date().toISOString(),
  });
  res.status(201).json(client);
});

// A logged-in client can see their own record; admin can see any
router.get("/:id", (req, res) => {
  if (req.user.role !== "admin" && req.user.id !== req.params.id) {
    return res.status(403).json({ error: "You don't have access to this." });
  }
  const client = db.findOne("clients", (c) => c.id === req.params.id);
  if (!client) return res.status(404).json({ error: "Client not found." });
  if (req.user.role !== "admin") {
    const { notes: _internalNotes, ...clientSafe } = client;
    return res.json(clientSafe);
  }
  res.json(client);
});

router.put("/:id", requireRole("admin"), (req, res) => {
  const { name, email, company, password, status, notes } = req.body || {};
  const client = db.findOne("clients", (c) => c.id === req.params.id);
  if (!client) return res.status(404).json({ error: "Client not found." });

  const cleanName = typeof name === "string" ? name.trim() : undefined;
  const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : undefined;
  if (cleanName !== undefined && !cleanName) {
    return res.status(400).json({ error: "Client name cannot be empty." });
  }
  if (cleanEmail !== undefined) {
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: "Please enter a valid email address." });
    }
    if (cleanEmail !== (client.email || "").toLowerCase()) {
      const existingUser = db.findOne(
        "users",
        (u) => u.email?.toLowerCase() === cleanEmail && u.id !== client.id
      );
      if (existingUser) {
        return res.status(409).json({ error: "A user with this email already exists." });
      }
    }
  }
  if (status !== undefined && !["active", "inactive"].includes(status)) {
    return res.status(400).json({ error: "Invalid status value." });
  }
  if (password !== undefined && typeof password === "string" && password.trim().length > 0) {
    if (password.trim().length < 6 || password.trim().length > 72) {
      return res.status(400).json({ error: "Password must be between 6 and 72 characters." });
    }
  }

  const clientPatch = {
    ...(cleanName !== undefined && { name: cleanName }),
    ...(cleanEmail !== undefined && { email: cleanEmail }),
    ...(company !== undefined && { company: String(company).trim() }),
    ...(status !== undefined && { status }),
    ...(notes !== undefined && { notes: String(notes) }),
  };
  const updated = db.update("clients", req.params.id, clientPatch);

  // Sync to users collection for portal login authentication
  const existingUser = db.findOne("users", (u) => u.id === req.params.id);
  const userPatch = {
    ...(cleanName !== undefined && { name: cleanName }),
    ...(cleanEmail !== undefined && { email: cleanEmail }),
  };
  if (password && typeof password === "string" && password.trim().length > 0) {
    userPatch.passwordHash = bcrypt.hashSync(password.trim(), 10);
    userPatch.tokenVersion = (existingUser?.tokenVersion || 1) + 1;
  }
  db.update("users", req.params.id, userPatch);

  // Sync updated name/email/company to related records so invoices & maintenance stay linked
  if (cleanName !== undefined || cleanEmail !== undefined || company !== undefined) {
    const oldEmail = (client.email || "").toLowerCase();
    (db.get("invoices") || []).forEach((inv) => {
      if (inv.clientId === client.id || (oldEmail && inv.clientEmail?.toLowerCase() === oldEmail)) {
        db.update("invoices", inv.id, {
          clientId: client.id,
          ...(cleanName !== undefined && { clientName: cleanName }),
          ...(cleanEmail !== undefined && { clientEmail: cleanEmail }),
          ...(company !== undefined && { clientCompany: String(company).trim() }),
        });
      }
    });
    (db.get("maintenance") || []).forEach((m) => {
      if (m.clientId === client.id) {
        db.update("maintenance", m.id, {
          ...(cleanName !== undefined && { clientName: cleanName }),
          ...(cleanEmail !== undefined && { clientEmail: cleanEmail }),
        });
      }
    });
    (db.get("notes") || []).forEach((n) => {
      if (n.clientId === client.id) {
        db.update("notes", n.id, {
          ...(cleanName !== undefined && { clientName: cleanName }),
          ...(cleanEmail !== undefined && { clientEmail: cleanEmail }),
          ...(company !== undefined && { companyName: String(company).trim() }),
        });
      }
    });
  }

  res.json(updated);
});

router.delete("/:id", requireRole("admin"), (req, res) => {
  const client = db.findOne("clients", (c) => c.id === req.params.id);
  if (!client) return res.status(404).json({ error: "Client not found." });

  db.remove("clients", req.params.id);

  const user = db.findOne("users", (u) => u.id === req.params.id);
  if (user && user.role === "client") {
    db.remove("users", req.params.id);
  }

  // Cascade-remove non-accounting CRM records so no orphan plans/reminders remain
  ["contracts", "maintenance", "reminders", "notes"].forEach((col) => {
    const records = (db.get(col) || []).filter((r) => r.clientId === req.params.id);
    records.forEach((r) => db.remove(col, r.id));
  });

  res.status(204).end();
});

export default router;
