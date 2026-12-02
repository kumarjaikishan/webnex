import jwt from "jsonwebtoken";
import { db } from "../utils/db.js";

export function requireAuth(req, res, next) {
  if (!process.env.JWT_SECRET) {
    console.error("❌ JWT_SECRET is not configured.");
    return res.status(500).json({ error: "Server authentication is not configured." });
  }

  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Not authenticated." });
  }
  const token = header.slice(7).trim();
  if (!token) {
    return res.status(401).json({ error: "Not authenticated." });
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
    const user = db.findOne("users", (u) => u.id === payload.id);
    if (!user) {
      return res.status(401).json({ error: "Account no longer exists." });
    }

    if (user.tokenVersion && payload.tokenVersion !== user.tokenVersion) {
      return res.status(401).json({ error: "Session expired. Please log in again." });
    }

    if (user.role === "client") {
      const client = db.findOne("clients", (c) => c.id === user.id);
      if (client && client.status === "inactive") {
        return res.status(403).json({ error: "Account is inactive." });
      }
    }

    req.user = {
      id: user.id,
      role: user.role,
      name: user.name,
      email: user.email,
    };
    next();
  } catch {
    return res.status(401).json({ error: "Session expired. Please log in again." });
  }
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: "Not authenticated." });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: "You don't have access to this." });
    }
    next();
  };
}

export function requireAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: "Not authenticated." });
  }
  if (req.user.role !== "admin") {
    return res.status(403).json({ error: "Admin access required." });
  }
  next();
}
