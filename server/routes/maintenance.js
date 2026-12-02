import express from "express";
import { v4 as uuid } from "uuid";
import { db } from "../utils/db.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { generateNextInvoiceNumber } from "../utils/invoiceNumber.js";

const router = express.Router();
router.use(requireAuth);

function scoped(req) {
  const all = db.get("maintenance") || [];
  if (req.user.role === "admin") return all;
  return all.filter((m) => m.clientId === req.user.id);
}

function formatLocalDate(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function addMonthsClamped(date, monthsToAdd) {
  const targetMonth = date.getMonth() + monthsToAdd;
  const year = date.getFullYear() + Math.floor(targetMonth / 12);
  const month = ((targetMonth % 12) + 12) % 12;
  const lastDayOfTargetMonth = new Date(year, month + 1, 0).getDate();
  const day = Math.min(date.getDate(), lastDayOfTargetMonth);
  return new Date(year, month, day);
}

// Helper to advance nextDueDate by billing cycle safely in local time
export function getNextCycleDate(baseDateStr, cycle = "monthly") {
  let date = /^\d{4}-\d{2}-\d{2}$/.test(baseDateStr || "")
    ? new Date(`${baseDateStr}T00:00:00`)
    : new Date(baseDateStr);
  if (isNaN(date.getTime())) {
    date = new Date();
  }
  const c = (cycle || "").toLowerCase();
  let next;
  if (c === "quarterly") {
    next = addMonthsClamped(date, 3);
  } else if (c === "semi-yearly" || c === "semi-annually" || c === "half-yearly") {
    next = addMonthsClamped(date, 6);
  } else if (c === "yearly" || c === "annually") {
    next = addMonthsClamped(date, 12);
  } else {
    next = addMonthsClamped(date, 1);
  }
  return formatLocalDate(next);
}

// Core helper: generates a pending maintenance invoice for a plan
export function generateInvoiceForPlan(plan, force = false, customOptions = {}) {
  const clients = db.get("clients") || [];
  const existingInvoices = db.get("invoices") || [];
  const client = clients.find((c) => c.id === plan.clientId) || {
    name: plan.clientName || "Client",
    email: plan.clientEmail || "client@domain.com",
    company: plan.companyName || "",
  };

  const todayStr = formatLocalDate();
  const currentMonthStr = todayStr.substring(0, 7);
  const issueDate = customOptions.issueDate || todayStr;
  const targetPeriodMonth = customOptions.periodMonth || issueDate.substring(0, 7);

  // Check if an active (non-deleted) invoice exists for this plan and period
  const activeExistingInvoice = existingInvoices.find(
    (inv) =>
      inv.maintenancePlanId === plan.id &&
      (inv.periodMonth
        ? inv.periodMonth === targetPeriodMonth
        : inv.issueDate?.substring(0, 7) === targetPeriodMonth)
  );

  if (!force && activeExistingInvoice) {
    return {
      success: false,
      alreadyInvoiced: true,
      message: `Invoice for this period (${targetPeriodMonth}) currently exists (${activeExistingInvoice.invoiceNumber}).`,
    };
  }

  const issueRefDate = new Date(`${issueDate}T00:00:00`);
  const invoiceNum = generateNextInvoiceNumber(existingInvoices, "INV", issueRefDate);
  const defaultDue = new Date();
  defaultDue.setDate(defaultDue.getDate() + 7);
  const invoiceDueDate = customOptions.dueDate || plan.nextDueDate || formatLocalDate(defaultDue);

  // Parse target period month name (e.g. "November 2026")
  let periodDate = /^\d{4}-\d{2}-\d{2}$/.test(issueDate) ? new Date(`${issueDate}T00:00:00`) : new Date();
  if (customOptions.periodMonth && /^\d{4}-\d{2}$/.test(customOptions.periodMonth)) {
    const [y, m] = customOptions.periodMonth.split("-");
    periodDate = new Date(parseInt(y, 10), parseInt(m, 10) - 1, 1);
  }
  const formattedPeriodName = isNaN(periodDate.getTime())
    ? targetPeriodMonth
    : periodDate.toLocaleDateString("en-US", { month: "long", year: "numeric" });

  const customPlanTitle = customOptions.planTitle || plan.planTitle || "Website Maintenance Plan";
  const customAmount = customOptions.amount !== undefined && customOptions.amount !== "" ? Number(customOptions.amount) : Number(plan.amount);
  if (isNaN(customAmount) || customAmount < 0) {
    return {
      success: false,
      message: "Invalid invoice amount specified.",
    };
  }

  const newInvoice = {
    id: uuid(),
    invoiceNumber: invoiceNum,
    clientId: plan.clientId,
    clientCompany: client.company || "",
    clientName: client.name,
    clientEmail: client.email,
    projectTitle: `${customPlanTitle} (${plan.cycle || "monthly"})`,
    showProjectTitle: true,
    items: [
      {
        description: customPlanTitle,
        subDescription: `${plan.cycle ? plan.cycle.charAt(0).toUpperCase() + plan.cycle.slice(1) : "Monthly"} retainer & system care (${formattedPeriodName})`,
        quantity: 1,
        price: customAmount,
        amount: customAmount,
      },
    ],
    taxPercent: 0,
    subtotal: customAmount,
    totalAmount: customAmount,
    discount: 0,
    discountReason: "",
    payments: [],
    amountPaid: 0,
    balanceDue: customAmount,
    issueDate,
    dueDate: invoiceDueDate,
    status: customAmount === 0 ? "Paid" : "Pending",
    notes: `Thank you for your continued partnership with Webnex Labs! We appreciate the opportunity to keep your digital systems running smoothly for ${formattedPeriodName}.\n\n• Retainer payment is kindly due upon receipt via Bank Transfer (IMPS/NEFT) or UPI.\n• Please share your payment confirmation / UTR reference once settled.`,
    paymentDetails: null,
    isMaintenance: true,
    maintenancePlanId: plan.id,
    periodMonth: targetPeriodMonth,
    createdAt: new Date().toISOString(),
  };

  db.insert("invoices", newInvoice);

  // Only advance schedule if this invoice is for current or future period (don't corrupt schedule on past catch-up invoices)
  let updatedPlan = plan;
  if (targetPeriodMonth >= currentMonthStr || !plan.nextDueDate) {
    const nextDueDateStr = getNextCycleDate(invoiceDueDate, plan.cycle);
    updatedPlan = db.update("maintenance", plan.id, {
      lastInvoicedDate: issueDate,
      lastInvoicedMonth: targetPeriodMonth,
      lastInvoiceId: newInvoice.id,
      lastInvoiceNumber: invoiceNum,
      nextDueDate: nextDueDateStr,
    });
  }

  return {
    success: true,
    invoice: newInvoice,
    plan: updatedPlan,
  };
}

// Explicit Auto Billing Runner (triggered by admin endpoint, NOT GET)
export function runAutoBilling() {
  const plans = db.get("maintenance") || [];
  const todayStr = formatLocalDate();
  const currentMonthStr = todayStr.substring(0, 7);

  const autoPlans = plans.filter((p) => {
    if (p.status !== "active") return false;
    if (p.billingMode === "manual") return false;
    if (!p.nextDueDate || p.nextDueDate <= todayStr) {
      if (p.lastInvoicedMonth === currentMonthStr) return false;
      return true;
    }
    return false;
  });

  const generated = [];
  autoPlans.forEach((plan) => {
    const res = generateInvoiceForPlan(plan, false);
    if (res.success) {
      generated.push(res.invoice);
    }
  });

  return generated;
}

// GET /api/maintenance - Pure read-only list of maintenance plans
router.get("/", (req, res) => {
  res.json(scoped(req));
});

// POST /api/maintenance/run-auto-billing - Admin triggers auto-billing check safely
router.post("/run-auto-billing", requireRole("admin"), (req, res) => {
  try {
    const generated = runAutoBilling();
    res.json({ generatedCount: generated.length, invoices: generated });
  } catch (err) {
    console.error("Auto billing error:", err);
    res.status(500).json({ error: "Failed to run auto-billing." });
  }
});

// POST /api/maintenance - Create new maintenance plan (Admin only)
router.post("/", requireRole("admin"), (req, res) => {
  const { clientId, amount, cycle, nextDueDate, planTitle, notes, billingMode, dayOfMonth, status } = req.body || {};
  const parsedAmount = Number(amount);
  if (!clientId || isNaN(parsedAmount) || parsedAmount <= 0) {
    return res.status(400).json({ error: "Client and a valid positive amount are required." });
  }

  const client = db.findOne("clients", (c) => c.id === clientId);
  if (!client) {
    return res.status(404).json({ error: "Selected client not found." });
  }

  const defaultDue = new Date();
  defaultDue.setDate(defaultDue.getDate() + 30);

  const plan = {
    id: uuid(),
    clientId,
    clientName: client.name || "Client",
    clientEmail: client.email || "",
    planTitle: planTitle ? String(planTitle).trim() : "Monthly Website Care & Maintenance",
    amount: parsedAmount,
    cycle: cycle || "monthly",
    billingMode: billingMode === "manual" ? "manual" : "auto",
    dayOfMonth: Number(dayOfMonth) || 1,
    nextDueDate: nextDueDate || formatLocalDate(defaultDue),
    lastInvoicedDate: null,
    lastInvoicedMonth: null,
    lastInvoiceId: null,
    lastInvoiceNumber: null,
    notes: notes || "Includes software updates, security backups, and uptime monitoring.",
    status: status === "paused" ? "paused" : "active",
    createdAt: new Date().toISOString(),
  };

  db.insert("maintenance", plan);
  res.status(201).json(plan);
});

// POST /api/maintenance/:id/generate-invoice - 1-Click Generate Single Plan Invoice (Admin only)
router.post("/:id/generate-invoice", requireRole("admin"), (req, res) => {
  const plan = db.findOne("maintenance", (m) => m.id === req.params.id);
  if (!plan) {
    return res.status(404).json({ error: "Maintenance plan not found." });
  }

  const force = req.query.force === "true" || req.body?.force === true;
  const customOptions = {
    issueDate: req.body?.issueDate,
    dueDate: req.body?.dueDate,
    periodMonth: req.body?.periodMonth,
    planTitle: req.body?.planTitle,
    amount: req.body?.amount,
  };

  const result = generateInvoiceForPlan(plan, force, customOptions);

  if (!result.success) {
    return res.status(400).json({
      error: result.message,
      alreadyInvoiced: !!result.alreadyInvoiced,
      lastInvoiceNumber: plan.lastInvoiceNumber,
      lastInvoiceId: plan.lastInvoiceId,
    });
  }

  res.status(201).json({
    message: `Invoice ${result.invoice.invoiceNumber} generated successfully with status Pending!`,
    invoice: result.invoice,
    plan: result.plan,
  });
});

// POST /api/maintenance/generate-invoices - Batch generate for due active auto plans
router.post("/generate-invoices", requireRole("admin"), (req, res) => {
  const plans = db.get("maintenance") || [];
  const todayStr = formatLocalDate();
  const activeDuePlans = plans.filter(
    (p) => p.status === "active" && p.billingMode !== "manual" && (!p.nextDueDate || p.nextDueDate <= todayStr)
  );

  if (activeDuePlans.length === 0) {
    return res.status(200).json({
      message: "No active auto-billing plans are currently due.",
      invoices: [],
    });
  }

  const generatedInvoices = [];
  activeDuePlans.forEach((plan) => {
    const resPlan = generateInvoiceForPlan(plan, false);
    if (resPlan.success) {
      generatedInvoices.push(resPlan.invoice);
    }
  });

  if (generatedInvoices.length === 0) {
    return res.status(200).json({
      message: "All due active plans are already invoiced for this period.",
      invoices: [],
    });
  }

  res.status(201).json({
    message: `Successfully generated ${generatedInvoices.length} maintenance invoice(s).`,
    invoices: generatedInvoices,
  });
});

// PUT /api/maintenance/:id - Update plan (Admin only)
router.put("/:id", requireRole("admin"), (req, res) => {
  const { clientId, amount, cycle, nextDueDate, planTitle, notes, billingMode, status } = req.body || {};
  const existing = db.findOne("maintenance", (m) => m.id === req.params.id);
  if (!existing) return res.status(404).json({ error: "Plan not found." });

  if (amount !== undefined && (isNaN(Number(amount)) || Number(amount) <= 0)) {
    return res.status(400).json({ error: "Amount must be a positive number." });
  }
  if (status !== undefined && !["active", "paused"].includes(status)) {
    return res.status(400).json({ error: "Invalid plan status." });
  }

  const patch = {
    ...(planTitle !== undefined && { planTitle: String(planTitle).trim() }),
    ...(amount !== undefined && { amount: Number(amount) }),
    ...(cycle !== undefined && { cycle }),
    ...(nextDueDate !== undefined && { nextDueDate }),
    ...(notes !== undefined && { notes }),
    ...(billingMode !== undefined && { billingMode: billingMode === "manual" ? "manual" : "auto" }),
    ...(status !== undefined && { status }),
  };

  if (clientId !== undefined && clientId !== existing.clientId) {
    const client = db.findOne("clients", (c) => c.id === clientId);
    if (!client) return res.status(404).json({ error: "Selected client not found." });
    patch.clientId = clientId;
    patch.clientName = client.name;
    patch.clientEmail = client.email;
  }

  const updated = db.update("maintenance", req.params.id, patch);
  res.json(updated);
});

// DELETE /api/maintenance/:id - Delete plan (Admin only)
router.delete("/:id", requireRole("admin"), (req, res) => {
  const removed = db.remove("maintenance", req.params.id);
  if (!removed) return res.status(404).json({ error: "Plan not found." });
  res.status(204).end();
});

export default router;
