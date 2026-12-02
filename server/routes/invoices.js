import express from "express";
import { v4 as uuid } from "uuid";
import { db } from "../utils/db.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";
import { generateNextInvoiceNumber } from "../utils/invoiceNumber.js";

const router = express.Router();

function formatLocalDate(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function computeLineAmount(item) {
  if (!item || typeof item !== "object") return 0;
  if (item.price !== undefined && item.price !== null && item.price !== "") {
    const qty = item.quantity !== undefined && item.quantity !== null && item.quantity !== "" ? Number(item.quantity) : 1;
    const price = Number(item.price) || 0;
    return Math.max(0, qty) * Math.max(0, price);
  }
  return Math.max(0, Number(item.amount) || 0);
}

/**
 * Recomputes invoice financials: subtotal, totalAmount, payments, discount, amountPaid, balanceDue, and status.
 */
export function recomputeInvoice(invoice) {
  if (!invoice) return null;

  const itemList = Array.isArray(invoice.items) ? invoice.items : [];
  const rawSubtotal = itemList.reduce((acc, item) => acc + computeLineAmount(item), 0);
  const subtotal = Math.round(rawSubtotal * 100) / 100;
  const taxRate = Math.max(0, Number(invoice.taxPercent) || 0);
  const totalAmount = Math.round((subtotal + subtotal * (taxRate / 100)) * 100) / 100;

  const payments = Array.isArray(invoice.payments) ? invoice.payments : [];
  let amountPaid = Math.round(payments.reduce((acc, p) => acc + (Number(p.amount) || 0), 0) * 100) / 100;
  const discount = Math.max(0, Math.round((Number(invoice.discount) || 0) * 100) / 100);

  // Legacy fallback: if invoice was manually marked Paid and has no payments array
  if (payments.length === 0 && invoice.status === "Paid") {
    amountPaid = Math.max(0, Math.round((totalAmount - discount) * 100) / 100);
  }

  const balanceDue = Math.max(0, Math.round((totalAmount - amountPaid - discount) * 100) / 100);

  let status = invoice.status || "Pending";
  if (balanceDue <= 0 && (amountPaid > 0 || discount > 0 || invoice.status === "Paid" || totalAmount === 0)) {
    status = "Paid";
  } else if (amountPaid > 0 || discount > 0) {
    status = "Partially Paid";
  } else {
    status = "Pending";
  }

  return {
    ...invoice,
    subtotal,
    totalAmount,
    discount,
    discountReason: invoice.discountReason || "",
    payments,
    amountPaid,
    balanceDue,
    status,
  };
}

function clientOwnsInvoice(inv, user) {
  if (inv.clientId && inv.clientId === user.id) return true;
  if (inv.clientEmail && user.email && inv.clientEmail.toLowerCase() === user.email.toLowerCase()) return true;
  return false;
}

// GET /api/invoices - list invoices (Admin: all, Client: matching client email/id)
router.get("/", requireAuth, (req, res) => {
  const invoices = db.get("invoices") || [];
  const processed = invoices.map(recomputeInvoice);

  if (req.user.role === "admin") {
    return res.json(processed);
  }
  res.json(processed.filter((inv) => clientOwnsInvoice(inv, req.user)));
});

// GET /api/invoices/:id - get single invoice by id or invoiceNumber
router.get("/:id", requireAuth, (req, res) => {
  const invoices = db.get("invoices") || [];
  const raw = invoices.find(
    (inv) => inv.id === req.params.id || inv.invoiceNumber === req.params.id
  );
  if (!raw) {
    return res.status(404).json({ error: "Invoice not found." });
  }
  if (req.user.role !== "admin" && !clientOwnsInvoice(raw, req.user)) {
    return res.status(403).json({ error: "Access denied." });
  }
  res.json(recomputeInvoice(raw));
});

// POST /api/invoices - create invoice (Admin only)
router.post("/", requireAuth, requireAdmin, (req, res) => {
  const {
    invoiceNumber,
    clientId,
    clientCompany,
    clientName,
    clientEmail,
    projectTitle,
    showProjectTitle,
    items,
    taxPercent,
    issueDate,
    dueDate,
    status,
    notes,
    paymentDetails,
    discount,
    discountReason,
  } = req.body || {};

  if (!clientName || !clientEmail) {
    return res.status(400).json({ error: "Client name and email are required." });
  }

  const taxRate = Number(taxPercent || 0);
  const initialDiscount = Number(discount || 0);
  if (isNaN(taxRate) || taxRate < 0 || isNaN(initialDiscount) || initialDiscount < 0) {
    return res.status(400).json({ error: "Tax and discount must be valid non-negative numbers." });
  }

  const existingInvoices = db.get("invoices") || [];
  const resolvedIssueDate = issueDate || formatLocalDate();
  const parsedIssue = new Date(`${resolvedIssueDate}T00:00:00`);
  const assignedInvoiceNumber =
    invoiceNumber?.trim() || generateNextInvoiceNumber(existingInvoices, "INV", parsedIssue);

  if (existingInvoices.some((inv) => inv.invoiceNumber === assignedInvoiceNumber)) {
    return res.status(409).json({ error: `Invoice number ${assignedInvoiceNumber} already exists.` });
  }

  const itemList = Array.isArray(items) ? items : [];
  const dueLocal = new Date();
  dueLocal.setDate(dueLocal.getDate() + 14);

  const draftInvoice = {
    id: uuid(),
    invoiceNumber: assignedInvoiceNumber,
    clientId: clientId || null,
    clientCompany: clientCompany || "",
    clientName: String(clientName).trim(),
    clientEmail: String(clientEmail).trim(),
    projectTitle: projectTitle || "",
    showProjectTitle: showProjectTitle !== false,
    items: itemList,
    taxPercent: taxRate,
    discount: initialDiscount,
    discountReason: discountReason || "",
    payments: [],
    amountPaid: 0,
    issueDate: resolvedIssueDate,
    dueDate: dueDate || formatLocalDate(dueLocal),
    status: status === "Paid" ? "Paid" : "Pending",
    notes:
      notes ||
      "Payment is due within 14 days via Bank Transfer (IMPS/NEFT) or UPI.\nPlease share payment confirmation / UTR reference after settlement.",
    paymentDetails: paymentDetails || null,
    createdAt: new Date().toISOString(),
  };

  const finalInvoice = recomputeInvoice(draftInvoice);
  db.insert("invoices", finalInvoice);
  res.status(201).json(finalInvoice);
});

// PUT /api/invoices/:id - update invoice details or status (Admin only)
router.put("/:id", requireAuth, requireAdmin, (req, res) => {
  const existing = db.findOne("invoices", (inv) => inv.id === req.params.id);
  if (!existing) {
    return res.status(404).json({ error: "Invoice not found." });
  }

  const allowedKeys = [
    "clientId",
    "clientCompany",
    "clientName",
    "clientEmail",
    "projectTitle",
    "showProjectTitle",
    "items",
    "taxPercent",
    "issueDate",
    "dueDate",
    "status",
    "notes",
    "paymentDetails",
    "discount",
    "discountReason",
  ];
  const patch = {};
  for (const k of allowedKeys) {
    if (req.body[k] !== undefined) patch[k] = req.body[k];
  }

  if (patch.taxPercent !== undefined && (isNaN(Number(patch.taxPercent)) || Number(patch.taxPercent) < 0)) {
    return res.status(400).json({ error: "Tax percent must be a non-negative number." });
  }
  if (patch.discount !== undefined && (isNaN(Number(patch.discount)) || Number(patch.discount) < 0)) {
    return res.status(400).json({ error: "Discount must be a non-negative number." });
  }

  const merged = { ...existing, ...patch };
  const recomputed = recomputeInvoice(merged);

  db.update("invoices", req.params.id, recomputed);
  res.json(recomputed);
});

// POST /api/invoices/:id/payments - record a payment installment (Admin only)
router.post("/:id/payments", requireAuth, requireAdmin, (req, res) => {
  const invoice = db.findOne("invoices", (inv) => inv.id === req.params.id);
  if (!invoice) {
    return res.status(404).json({ error: "Invoice not found." });
  }

  const current = recomputeInvoice(invoice);
  if (current.balanceDue <= 0) {
    return res.status(400).json({ error: "This invoice is already fully paid." });
  }

  const paymentAmount = Math.round(Number(req.body.amount) * 100) / 100;
  if (isNaN(paymentAmount) || paymentAmount <= 0) {
    return res.status(400).json({ error: "Valid payment amount greater than 0 is required." });
  }
  if (paymentAmount > current.balanceDue + 0.01) {
    return res.status(400).json({ error: `Payment cannot exceed remaining balance (₹${current.balanceDue}).` });
  }

  const newPayment = {
    id: uuid(),
    amount: paymentAmount,
    date: req.body.date || formatLocalDate(),
    method: req.body.method || "UPI",
    reference: req.body.reference ? String(req.body.reference).trim() : "",
    note: req.body.note ? String(req.body.note).trim() : "",
    createdAt: new Date().toISOString(),
  };

  const existingPayments = Array.isArray(invoice.payments) ? invoice.payments : [];
  const recomputed = recomputeInvoice({
    ...invoice,
    payments: [...existingPayments, newPayment],
  });
  db.update("invoices", invoice.id, recomputed);

  res.status(201).json(recomputed);
});

// DELETE /api/invoices/:id/payments/:paymentId - delete a payment installment (Admin only)
router.delete("/:id/payments/:paymentId", requireAuth, requireAdmin, (req, res) => {
  const invoice = db.findOne("invoices", (inv) => inv.id === req.params.id);
  if (!invoice) {
    return res.status(404).json({ error: "Invoice not found." });
  }

  const existingPayments = Array.isArray(invoice.payments) ? invoice.payments : [];
  const updatedPayments = existingPayments.filter((p) => p.id !== req.params.paymentId);
  if (updatedPayments.length === existingPayments.length) {
    return res.status(404).json({ error: "Payment record not found." });
  }

  const recomputed = recomputeInvoice({
    ...invoice,
    payments: updatedPayments,
  });
  db.update("invoices", invoice.id, recomputed);

  res.json(recomputed);
});

// POST /api/invoices/:id/settle - apply settlement discount / concession (Admin only)
router.post("/:id/settle", requireAuth, requireAdmin, (req, res) => {
  const invoice = db.findOne("invoices", (inv) => inv.id === req.params.id);
  if (!invoice) {
    return res.status(404).json({ error: "Invoice not found." });
  }

  const currentRecomputed = recomputeInvoice(invoice);
  let discountVal = Number(req.body.discount);

  if (req.body.settleBalance) {
    discountVal = (Number(invoice.discount) || 0) + currentRecomputed.balanceDue;
  }

  if (isNaN(discountVal) || discountVal < 0) {
    return res.status(400).json({ error: "Valid discount amount is required." });
  }

  const maxAllowedDiscount = Math.max(0, Math.round((currentRecomputed.totalAmount - currentRecomputed.amountPaid) * 100) / 100);
  const cappedDiscount = Math.min(Math.round(discountVal * 100) / 100, maxAllowedDiscount);

  const merged = {
    ...invoice,
    discount: cappedDiscount,
    discountReason:
      req.body.discountReason && String(req.body.discountReason).trim()
        ? String(req.body.discountReason).trim()
        : invoice.discountReason || "Full & final settlement concession",
  };

  const recomputed = recomputeInvoice(merged);
  db.update("invoices", invoice.id, recomputed);

  res.json(recomputed);
});

// DELETE /api/invoices/:id - delete invoice (Admin only)
router.delete("/:id", requireAuth, requireAdmin, (req, res) => {
  const invoice = db.findOne("invoices", (inv) => inv.id === req.params.id);
  if (!invoice) {
    return res.status(404).json({ error: "Invoice not found." });
  }
  db.remove("invoices", req.params.id);

  // If this was a maintenance invoice, reset the plan's cached lastInvoiced fields if it referenced this invoice
  if (invoice.maintenancePlanId) {
    const plan = db.findOne("maintenance", (m) => m.id === invoice.maintenancePlanId);
    if (plan && (plan.lastInvoiceId === invoice.id || plan.lastInvoiceNumber === invoice.invoiceNumber)) {
      db.update("maintenance", plan.id, {
        lastInvoicedDate: null,
        lastInvoicedMonth: null,
        lastInvoiceId: null,
        lastInvoiceNumber: null,
      });
    }
  }

  res.json({ ok: true });
});

export default router;
