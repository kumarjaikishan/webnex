import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { db } from "../utils/db.js";
import { requireAuth } from "../middleware/auth.js";

const router = express.Router();

router.post("/login", (req, res) => {
  if (!process.env.JWT_SECRET) {
    return res.status(500).json({ error: "Server authentication is not configured." });
  }

  const { email, password } = req.body || {};
  if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
    return res.status(400).json({ error: "Email and password are required." });
  }

  const normalizedEmail = email.trim().toLowerCase();
  const user = db.findOne("users", (u) => u.email?.toLowerCase() === normalizedEmail);
  if (!user || !bcrypt.compareSync(password, user.passwordHash)) {
    return res.status(401).json({ error: "Incorrect email or password." });
  }

  if (user.role === "client") {
    const client = db.findOne("clients", (c) => c.id === user.id);
    if (client && client.status === "inactive") {
      return res.status(403).json({ error: "Your account has been deactivated. Please contact support." });
    }
  }

  const token = jwt.sign(
    {
      id: user.id,
      role: user.role,
      name: user.name,
      email: user.email,
      tokenVersion: user.tokenVersion || 1,
    },
    process.env.JWT_SECRET,
    { expiresIn: "7d", algorithm: "HS256" }
  );
  res.json({
    token,
    user: { id: user.id, role: user.role, name: user.name, email: user.email },
  });
});

router.get("/me", requireAuth, (req, res) => {
  res.json({ user: req.user });
});

// Change Password Endpoint (Protected)
router.post("/change-password", requireAuth, async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (typeof currentPassword !== "string" || typeof newPassword !== "string" || !currentPassword || !newPassword) {
    return res.status(400).json({ error: "Current and new password are required." });
  }

  if (newPassword.length < 6 || newPassword.length > 72) {
    return res.status(400).json({ error: "New password must be between 6 and 72 characters." });
  }

  if (newPassword === currentPassword) {
    return res.status(400).json({ error: "New password must be different from your current password." });
  }

  const user = db.findOne("users", (u) => u.id === req.user.id);
  if (!user) {
    return res.status(404).json({ error: "User account not found." });
  }

  const isMatch = bcrypt.compareSync(currentPassword, user.passwordHash);
  if (!isMatch) {
    return res.status(400).json({ error: "Current password does not match." });
  }

  const newHash = bcrypt.hashSync(newPassword, 10);
  const nextTokenVersion = (user.tokenVersion || 1) + 1;
  db.update("users", user.id, {
    passwordHash: newHash,
    tokenVersion: nextTokenVersion,
    updatedAt: new Date().toISOString(),
  });

  const newToken = jwt.sign(
    {
      id: user.id,
      role: user.role,
      name: user.name,
      email: user.email,
      tokenVersion: nextTokenVersion,
    },
    process.env.JWT_SECRET,
    { expiresIn: "7d", algorithm: "HS256" }
  );

  res.json({ ok: true, token: newToken, message: "Password updated successfully!" });
});

export default router;
