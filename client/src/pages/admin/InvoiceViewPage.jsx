import React, { useEffect, useState } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { Landmark, Edit2, CreditCard, ArrowLeft, Printer, Download } from "lucide-react";
import api from "../../api/client.js";
import DocumentCard from "../../components/DocumentCard.jsx";
import GearboxLoader from "../../components/GearboxLoader.jsx";
import { CreateInvoiceModal, PaymentModal } from "../../components/invoices";

export default function InvoiceViewPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [invoice, setInvoice] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const docCardRef = React.useRef(null);

  // Bank & settlement details fallback from settings
  const [bankSettings, setBankSettings] = useState({
    beneficiaryName: "Jai Kishan Kumar",
    upiId: "8210539367@fam",
    bankName: "State Bank of India",
    accountNumber: "39001234567",
    ifscCode: "SBIN0001234",
  });

  function fetchInvoice() {
    setError(null);
    api
      .get(`/invoices/${id}`)
      .then((res) => {
        setInvoice(res.data);
      })
      .catch((err) => {
        console.error("Failed to load invoice", err);
        setError("Invoice not found or inaccessible.");
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    api
      .get(`/invoices/${id}`)
      .then((res) => {
        if (active) setInvoice(res.data);
      })
      .catch((err) => {
        console.error("Failed to load invoice", err);
        if (active) setError("Invoice not found or inaccessible.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    api
      .get("/settings/admin")
      .then((res) => {
        if (active && res.data) {
          const pd = res.data.paymentDetails || {};
          setBankSettings({
            beneficiaryName: pd.beneficiaryName || res.data.paymentBeneficiary || res.data.soleProprietorName || "Jai Kishan Kumar",
            upiId: pd.upiId || res.data.paymentUpiId || "8210539367@fam",
            bankName: pd.bankName || res.data.paymentBankName || "State Bank of India",
            accountNumber: pd.accountNumber || res.data.paymentAccountNumber || "39001234567",
            ifscCode: pd.ifscCode || res.data.paymentIfsc || "SBIN0001234",
          });
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [id]);

  useEffect(() => {
    if (showEditModal || showPaymentModal) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "auto";
    }
    return () => {
      document.body.style.overflow = "auto";
    };
  }, [showEditModal, showPaymentModal]);

  const getUpiQrUrl = (upiIdVal, nameVal, amountVal, invoiceNumVal) => {
    const params = new URLSearchParams({
      pa: upiIdVal?.trim() || "8210539367@fam",
      pn: nameVal?.trim() || "Webnex Labs",
      cu: "INR",
      tn: `Invoice ${invoiceNumVal || "Webnex"}`,
    });
    const amt = Number(amountVal || 0);
    if (amt > 0) {
      params.set("am", amt.toFixed(2));
    }
    const upiString = `upi://pay?${params.toString()}`;
    return `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(upiString)}&margin=1`;
  };

  if (loading) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center">
        <GearboxLoader label="Loading invoice..." />
      </div>
    );
  }

  if (error || !invoice) {
    return (
      <div className="max-w-xl mx-auto my-16 p-8 bg-panel border border-edge rounded-2xl text-center space-y-4">
        <span className="text-4xl">⚠️</span>
        <h2 className="text-xl font-bold text-paper">Invoice Not Found</h2>
        <p className="text-mist text-sm">{error || "The requested invoice does not exist."}</p>
        <Link
          to="/admin/invoices"
          className="inline-block px-5 py-2.5 rounded-xl bg-grad-primary text-void font-bold text-sm"
        >
          ← Back to Invoices
        </Link>
      </div>
    );
  }

  // Prefer invoice-specific paymentDetails if explicitly customized, otherwise fall back to latest saved bankSettings
  const pd = {
    ...bankSettings,
    ...(invoice.paymentDetails || {}),
  };

  const isFullySettled = invoice.status === "Paid" || (Number(invoice.balanceDue) <= 0 && (Number(invoice.amountPaid) > 0 || Number(invoice.discount) > 0));
  const remainingDue =
    invoice.balanceDue !== undefined && invoice.balanceDue !== null && !isNaN(Number(invoice.balanceDue))
      ? Number(invoice.balanceDue)
      : invoice.status === "Paid"
      ? 0
      : Number(invoice.totalAmount || 0);
  const displayNotes =
    invoice.notes?.trim() ||
    (isFullySettled
      ? "Payment has been received in full. Receipt recorded for your records."
      : "Payment is due within 14 days via Bank Transfer (IMPS/NEFT) or UPI.\nPlease share payment confirmation / UTR reference after settlement.");

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 space-y-6 print:p-0 print:m-0 print:max-w-full print:w-full print:space-y-0">
      {/* Top Breadcrumb & Action Bar (Hidden during Print) */}
      <div className="bg-panel/80 border border-edge/80 rounded-2xl p-3 sm:px-4 sm:py-3 shadow-lg backdrop-blur-md flex flex-wrap items-center justify-between gap-3 no-print">
        {/* Left: Back Link & Invoice Number / Status */}
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate("/admin/invoices")}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-void/60 border border-edge text-xs font-mono text-mist hover:text-paper hover:border-cyan/40 transition"
          >
            <ArrowLeft size={13} />
            <span className="whitespace-nowrap">Invoices</span>
          </button>
          <div className="h-4 w-px bg-edge hidden sm:block" />
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono text-mist hidden sm:inline">Status:</span>
            <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold uppercase tracking-wider ${invoice.status === "Paid"
                ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/30"
                : invoice.status === "Partially Paid"
                  ? "bg-cyan/10 text-cyan border border-cyan/30"
                  : "bg-amber-500/10 text-amber-400 border border-amber-500/30"
              }`}>
              {invoice.status}
            </span>
          </div>
        </div>

        {/* Right: Actions */}
        <div className="flex items-center gap-2 flex-wrap ml-auto">
          <button
            type="button"
            onClick={() => setShowPaymentModal(true)}
            className="px-3 sm:px-3.5 py-1.5 rounded-xl bg-cyan/15 border border-cyan/40 text-cyan hover:bg-cyan/25 font-semibold text-xs transition flex items-center gap-1.5 shadow-sm active:scale-[0.98]"
          >
            <CreditCard size={13} />
            <span>Record Payment</span>
          </button>
          <button
            type="button"
            onClick={() => setShowEditModal(true)}
            className="px-3 sm:px-3.5 py-1.5 rounded-xl bg-void/60 border border-edge text-paper hover:bg-white/5 hover:border-cyan/40 font-semibold text-xs transition flex items-center gap-1.5 active:scale-[0.98]"
          >
            <Edit2 size={13} className="text-mist" />
            <span>Edit</span>
          </button>
          <button
            type="button"
            onClick={() => (docCardRef.current?.print ? docCardRef.current.print() : window.print())}
            className="px-3 sm:px-3.5 py-1.5 rounded-xl bg-void/60 border border-edge text-paper hover:bg-white/5 hover:border-cyan/40 font-semibold text-xs transition flex items-center gap-1.5 active:scale-[0.98]"
            title="Print invoice"
          >
            <Printer size={13} className="text-mist" />
            <span className="hidden sm:inline">Print</span>
          </button>
          <button
            type="button"
            disabled={downloadingPdf}
            onClick={() => docCardRef.current?.downloadPdf?.()}
            className="px-3.5 sm:px-4 py-1.5 rounded-xl bg-grad-primary text-void font-bold text-xs shadow hover:brightness-110 transition flex items-center gap-1.5 disabled:opacity-50 active:scale-[0.98]"
          >
            <Download size={13} />
            <span>{downloadingPdf ? "Generating..." : "Download PDF"}</span>
          </button>
        </div>
      </div>

      {/* Full Dedicated Invoice Document Card */}
      <DocumentCard
        ref={docCardRef}
        onDownloadingChange={setDownloadingPdf}
        docType="INVOICE"
        docNumber={invoice.invoiceNumber}
        date={invoice.issueDate}
        secondaryDate={invoice.dueDate}
        secondaryDateLabel="Due Date"
        clientName={invoice.clientName}
        clientEmail={invoice.clientEmail}
        projectTitle={invoice.showProjectTitle === false ? "" : invoice.projectTitle}
        status={invoice.status}
        notes={displayNotes}
        isPage={true}
        showCardActions={false}
        onPrint={() => window.print()}
        onClose={() => navigate("/admin/invoices")}
      >
        {/* TWO-TONE TABLE: Gold ITEM DESCRIPTION + Slate Dark Headers */}
        <div className="overflow-hidden rounded-lg border border-gray-200 mt-2">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="font-mono text-xs font-bold">
                <th className="py-2.5 px-4 bg-[#f5b842] text-gray-950 tracking-wider uppercase">
                  ITEM DESCRIPTION
                </th>
                <th className="py-2.5 px-3 bg-[#262832] text-white text-right tracking-wider uppercase">
                  PRICE
                </th>
                <th className="py-2.5 px-3 bg-[#262832] text-white text-center tracking-wider uppercase">
                  QTY
                </th>
                <th className="py-2.5 px-4 bg-[#262832] text-white text-right tracking-wider uppercase">
                  TOTAL
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 font-sans">
              {(invoice.items || []).map((it, idx) => {
                const subText =
                  it.subDescription !== undefined
                    ? it.subDescription
                    : it.subtitle !== undefined
                      ? it.subtitle
                      : "Bespoke software engineering & digital implementation";
                return (
                  <tr key={idx} className={idx % 2 === 1 ? "bg-gray-50/60" : "bg-white"}>
                    <td className="py-3 px-4 text-gray-900 font-medium">
                      <p className="font-semibold text-sm text-gray-900">{it.description}</p>
                      {subText && (
                        <p className="text-[11px] text-gray-500 font-normal mt-0.5">
                          {subText}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right text-gray-800 font-mono">
                      ₹{Number(it.price || 0).toLocaleString()}
                    </td>
                    <td className="py-3 px-3 text-center text-gray-800 font-mono">
                      {it.quantity || 1}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-gray-950">
                      ₹{(Number(it.quantity || 1) * Number(it.price || 0)).toLocaleString()}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* PAYMENT INFO & GOLDEN GRAND TOTAL BANNER */}
        <div className="flex flex-col sm:flex-row items-end justify-between gap-4 pt-4 border-t border-gray-200">
          <div className="text-xs font-mono space-y-1 text-left">
            <p className="font-bold uppercase text-gray-900 tracking-wider text-[11px]">PAYMENT INFO</p>
            <p className="text-gray-500">Method: Direct UPI / IMPS Settlement</p>
            <p className="text-gray-500">
              Status: {isFullySettled ? "Payment Received (Settled)" : invoice.status === "Partially Paid" ? "Partially Paid" : "Payment Due Upon Receipt"}
            </p>
          </div>

          <div className="w-full sm:w-80 text-right text-xs">
            {(invoice.taxPercent > 0 || (invoice.items?.length || 0) > 1) && (
              <div className="space-y-1.5 pb-2">
                <div className="flex justify-between px-2">
                  <span className="font-mono text-gray-500">Sub Total</span>
                  <span className="font-mono font-semibold text-gray-900">
                    ₹{invoice.subtotal?.toLocaleString()}
                  </span>
                </div>
                {invoice.taxPercent > 0 && (
                  <div className="flex justify-between px-2">
                    <span className="font-mono text-gray-500">GST ({invoice.taxPercent}%)</span>
                    <span className="font-mono font-semibold text-gray-900">
                      ₹{(invoice.subtotal * (invoice.taxPercent / 100)).toLocaleString()}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Golden Yellow Grand Total Banner */}
            <div
              className="bg-[#f5b842] text-gray-950 rounded font-mono font-black shadow-sm"
              style={{
                marginTop: "6px",
                marginBottom: "0px",
                padding: "0 16px",
                height: "44px",
                minHeight: "44px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                boxSizing: "border-box",
              }}
            >
              <span
                className="uppercase text-xs font-bold text-gray-950 tracking-wider"
                style={{
                  lineHeight: "44px",
                  height: "44px",
                  display: "inline-flex",
                  alignItems: "center",
                }}
              >
                {isFullySettled
                  ? "TOTAL PAID"
                  : invoice.status === "Partially Paid"
                  ? "TOTAL AMOUNT"
                  : "TOTAL DUE"}
              </span>
              <span
                className="text-base text-gray-950 font-black"
                style={{
                  lineHeight: "44px",
                  height: "44px",
                  display: "inline-flex",
                  alignItems: "center",
                }}
              >
                ₹{invoice.totalAmount?.toLocaleString()}
              </span>
            </div>

            {/* Settlement Concession, Payments Received & Remaining Balance breakdown */}
            {(isFullySettled || Number(invoice.amountPaid) > 0 || Number(invoice.discount) > 0 || (invoice.payments && invoice.payments.length > 0)) && (
              <div className="space-y-1.5 pt-3 border-t border-gray-200 mt-2">
                {Number(invoice.discount) > 0 && (
                  <div className="flex justify-between px-2 text-xs font-mono">
                    <span className="text-gray-600">
                      Settlement Concession / Off
                      {invoice.discountReason ? ` (${invoice.discountReason})` : ""}
                    </span>
                    <span className="font-semibold text-cyan-700">
                      -₹{Number(invoice.discount).toLocaleString()}
                    </span>
                  </div>
                )}

                {((!isFullySettled && Number(invoice.amountPaid) > 0) ||
                  (invoice.payments && invoice.payments.length > 1) ||
                  (isFullySettled && Number(invoice.discount) > 0 && Number(invoice.amountPaid) > 0)) && (
                  <div className="flex justify-between px-2 text-xs font-mono">
                    <span className="text-gray-600">
                      Amount Received ({invoice.payments?.length || 1} payment{(invoice.payments?.length || 1) === 1 ? "" : "s"})
                    </span>
                    <span className="font-semibold text-emerald-700">
                      ₹{Number(invoice.amountPaid || 0).toLocaleString()}
                    </span>
                  </div>
                )}

                <div className={`flex justify-between px-2 pt-2 border-t border-dashed border-gray-300 font-mono font-bold text-xs ${isFullySettled ? "text-emerald-700" : "text-amber-700"
                  }`}>
                  <span className="uppercase tracking-wider">
                    {isFullySettled ? "Balance Due" : "Remaining Balance Due"}
                  </span>
                  <span className="text-sm">
                    {isFullySettled ? "₹0.00" : `₹${remainingDue.toLocaleString()}`}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* PAYMENT INSTALLMENTS RECEIVED TABLE */}
        {Array.isArray(invoice.payments) && invoice.payments.length > 0 && (
          <div className="mt-4 pt-4 border-t border-gray-200">
            <p className="font-mono text-[11px] font-bold text-gray-800 uppercase tracking-wider mb-2">
              PAYMENT INSTALLMENTS RECEIVED
            </p>
            <div className="overflow-hidden rounded-lg border border-gray-200">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-gray-100 font-mono text-[10px] text-gray-700 uppercase">
                    <th className="py-2 px-3">Date</th>
                    <th className="py-2 px-3">Payment Method</th>
                    <th className="py-2 px-3">Transaction Ref / Note</th>
                    <th className="py-2 px-3 text-right">Amount Received</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 font-mono text-xs">
                  {invoice.payments.map((p, idx) => (
                    <tr key={p.id || idx} className="bg-white">
                      <td className="py-2.5 px-3 text-gray-800">{p.date}</td>
                      <td className="py-2.5 px-3 text-gray-600">{p.method || "UPI"}</td>
                      <td className="py-2.5 px-3 text-gray-500 font-sans text-[11px]">
                        {p.reference || p.note ? (
                          <>
                            {p.reference && <strong className="font-mono text-gray-800">{p.reference} </strong>}
                            {p.note && <span>({p.note})</span>}
                          </>
                        ) : (
                          <span className="font-mono text-gray-400">
                            {String(p.method || "").toLowerCase().includes("cash") ? "-" : "N/A"}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold text-emerald-700">
                        +₹{Number(p.amount).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* BANK SETTLEMENT & DYNAMIC SCAN-TO-PAY UPI QR CODE */}
        <div className="mt-6 pt-4 border-t border-gray-200 bg-gray-50/20 backdrop-blur-[2px] p-4 rounded-xl border border-gray-200/60">
          <div className="flex flex-col sm:flex-row items-center sm:items-start justify-between gap-4">
            {/* Bank Details */}
            <div className="space-y-1.5 text-xs flex-1">
              <p className="font-mono text-[11px] font-bold text-gray-800 uppercase tracking-wider flex items-center gap-1.5">
                <Landmark className="w-3.5 h-3.5 text-gray-900 shrink-0 stroke-[2.2]" /> BANK & SETTLEMENT INSTRUCTIONS
              </p>
              <table className="border-collapse p-0 m-0 border-0 text-left pt-1">
                <tbody className="space-y-1 text-gray-600">
                  {pd.bankName && (
                    <tr>
                      <td className="py-0.5 pr-2 font-mono text-gray-900 font-semibold whitespace-nowrap">Bank</td>
                      <td className="py-0.5 px-1.5 text-gray-400 font-bold">:</td>
                      <td className="py-0.5 pl-1.5 text-gray-900">{pd.bankName}</td>
                    </tr>
                  )}
                  <tr>
                    <td className="py-0.5 pr-2 font-mono text-gray-900 font-semibold whitespace-nowrap">A/c Holder</td>
                    <td className="py-0.5 px-1.5 text-gray-400 font-bold">:</td>
                    <td className="py-0.5 pl-1.5 text-gray-900">
                      {(pd.beneficiaryName || "Jai Kishan Kumar").replace(/\s*\(Webnex\s+Labs?\)/i, "").trim()}
                    </td>
                  </tr>
                  {pd.accountNumber && (
                    <tr>
                      <td className="py-0.5 pr-2 font-mono text-gray-900 font-semibold whitespace-nowrap">A/c No.</td>
                      <td className="py-0.5 px-1.5 text-gray-400 font-bold">:</td>
                      <td className="py-0.5 pl-1.5 font-mono text-gray-900 font-bold tracking-[0.5px]">{pd.accountNumber}</td>
                    </tr>
                  )}
                  {pd.ifscCode && (
                    <tr>
                      <td className="py-0.5 pr-2 font-mono text-gray-900 font-semibold whitespace-nowrap">IFSC</td>
                      <td className="py-0.5 px-1.5 text-gray-400 font-bold">:</td>
                      <td className="py-0.5 pl-1.5 font-mono text-gray-900 uppercase">{pd.ifscCode.toUpperCase()}</td>
                    </tr>
                  )}
                  {pd.upiId && (
                    <tr>
                      <td className="pt-2 pb-0.5 pr-2 font-mono text-gray-900 font-semibold whitespace-nowrap">UPI ID</td>
                      <td className="pt-2 pb-0.5 px-1.5 text-gray-400 font-bold">:</td>
                      <td className="pt-2 pb-0.5 pl-1.5">
                        <span className="font-mono text-gray-900 font-semibold select-all">
                          {pd.upiId}
                        </span>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* UPI QR Code Container (hidden when paid in full) */}
            {!isFullySettled && pd.upiId ? (
              <div className="flex flex-col items-center text-center bg-white p-3 rounded-2xl shadow-md border border-gray-200 shrink-0 max-w-[190px]">
                <div className="relative">
                  <img
                    src={getUpiQrUrl(
                      pd.upiId,
                      pd.beneficiaryName,
                      remainingDue,
                      invoice.invoiceNumber
                    )}
                    alt="Scan to Pay via UPI"
                    crossOrigin="anonymous"
                    className="w-32 h-32 object-contain rounded-lg"
                  />
                  <div className="absolute inset-0 border border-black/10 rounded-lg pointer-events-none" />
                </div>

                <span className="font-mono text-xs text-gray-900 font-bold mt-2 block w-full">
                  ₹{remainingDue.toLocaleString()} Due
                </span>
                <span className="font-mono text-[10px] text-gray-700 font-medium block w-full">
                  Scan to Pay Balance
                </span>
                <span className="font-mono text-[8px] text-gray-500 mt-0.5 block w-full whitespace-nowrap">
                  GPay • PhonePe • Paytm • BHIM
                </span>
              </div>
            ) : null}
          </div>
        </div>
      </DocumentCard>

      {/* Edit Invoice Modal */}
      {invoice && (
        <CreateInvoiceModal
          isOpen={showEditModal}
          onClose={() => setShowEditModal(false)}
          onInvoiceCreated={fetchInvoice}
          editingInvoice={invoice}
          defaultPaymentDetails={pd}
        />
      )}

      {/* Payment & Installment Ledger Modal */}
      {invoice && (
        <PaymentModal
          isOpen={showPaymentModal}
          invoice={invoice}
          onClose={() => setShowPaymentModal(false)}
          onPaymentUpdated={(updated) => {
            setInvoice(updated);
          }}
        />
      )}
    </div>
  );
}
