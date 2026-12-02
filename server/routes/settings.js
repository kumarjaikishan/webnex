import express from "express";
import { v4 as uuid } from "uuid";
import { db } from "../utils/db.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

const router = express.Router();

const ALLOWED_KEYS = new Set([
  "showGhost",
  "hero3DStyle",
  "backgroundStyle",
  "paymentDetails",
]);

function buildSettingsObject(list) {
  const obj = (list || []).reduce((acc, curr) => {
    if (curr?.key) acc[curr.key] = curr.value;
    return acc;
  }, {});

  if (obj.showGhost === undefined) obj.showGhost = true;
  if (obj.hero3DStyle === undefined) obj.hero3DStyle = "cyber_bot";
  if (obj.backgroundStyle === undefined) obj.backgroundStyle = "cyber_grid";
  return obj;
}

// Public — Frontend gets public site appearance settings only (never sensitive paymentDetails)
router.get("/", (req, res) => {
  try {
    const all = buildSettingsObject(db.get("settings"));
    res.json({
      showGhost: all.showGhost,
      hero3DStyle: all.hero3DStyle,
      backgroundStyle: all.backgroundStyle,
    });
  } catch (err) {
    console.error("Error retrieving settings:", err);
    res.status(500).json({ error: "Failed to get settings" });
  }
});

// Admin only — Full settings including paymentDetails
router.get("/admin", requireAuth, requireRole("admin"), (req, res) => {
  try {
    res.json(buildSettingsObject(db.get("settings")));
  } catch (err) {
    console.error("Error retrieving admin settings:", err);
    res.status(500).json({ error: "Failed to get settings" });
  }
});

// Admin only — Update settings
router.post("/", requireAuth, requireRole("admin"), (req, res) => {
  try {
    const newSettings = req.body;
    if (!newSettings || typeof newSettings !== "object" || Array.isArray(newSettings)) {
      return res.status(400).json({ error: "Invalid settings payload." });
    }

    const keys = Object.keys(newSettings).filter((k) => ALLOWED_KEYS.has(k));
    if (keys.length === 0) {
      return res.status(400).json({ error: "No valid setting keys provided." });
    }

    const currentList = db.get("settings") || [];
    const settingsMap = new Map();
    currentList.forEach((item) => {
      if (item?.key) settingsMap.set(item.key, { ...item });
    });

    keys.forEach((key) => {
      if (key === "paymentDetails" && newSettings.paymentDetails && typeof newSettings.paymentDetails === "object") {
        const pd = newSettings.paymentDetails;
        const sanitized = {
          beneficiaryName: String(pd.beneficiaryName || "").trim(),
          bankName: String(pd.bankName || "").trim(),
          accountNumber: String(pd.accountNumber || "").trim(),
          ifscCode: String(pd.ifscCode || "").trim().toUpperCase(),
          upiId: String(pd.upiId || "").trim(),
        };
        if (settingsMap.has(key)) {
          settingsMap.set(key, { ...settingsMap.get(key), value: sanitized });
        } else {
          settingsMap.set(key, { id: uuid(), key, value: sanitized });
        }
        return;
      }

      if (settingsMap.has(key)) {
        settingsMap.set(key, { ...settingsMap.get(key), value: newSettings[key] });
      } else {
        settingsMap.set(key, { id: uuid(), key, value: newSettings[key] });
      }
    });

    const updatedList = Array.from(settingsMap.values());
    db.save("settings", updatedList);

    return res.json({ message: "Settings updated successfully", settings: buildSettingsObject(updatedList) });
  } catch (err) {
    console.error("Error updating settings:", err);
    return res.status(500).json({ error: "Failed to update settings" });
  }
});

export default router;
