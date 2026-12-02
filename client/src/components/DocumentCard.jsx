import React, { useState, useRef, useEffect, useLayoutEffect, useMemo, forwardRef, useImperativeHandle } from "react";
import { toast } from "sonner";

/**
 * Splits React children into measurable, page-breakable blocks so long text
 * (e.g. Agreements, Welcome Notes) and multi-section bodies (e.g. Invoices)
 * paginate cleanly without cutting lines in half.
 */
function extractContentBlocks(children) {
  const result = [];
  React.Children.toArray(children).forEach((child, idx) => {
    if (!React.isValidElement(child)) {
      if (child !== null && child !== undefined && String(child).trim() !== "") {
        result.push(<div key={`txt-${idx}`}>{child}</div>);
      }
      return;
    }

    // If child is a text container with a single multi-line string (e.g. Agreements / Notes)
    const innerChildren = child.props?.children;
    if (
      typeof innerChildren === "string" &&
      innerChildren.includes("\n") &&
      innerChildren.length > 220
    ) {
      const paragraphs = innerChildren.split(/\n{2,}/).filter((p) => p.trim() !== "");
      if (paragraphs.length > 1) {
        paragraphs.forEach((para, pIdx) => {
          result.push(
            <div key={`p-${idx}-${pIdx}`} className={child.props.className || ""}>
              {para}
            </div>
          );
        });
        return;
      }
    }

    result.push(React.cloneElement(child, { key: child.key || `blk-${idx}` }));
  });
  return result;
}

const DocumentCard = forwardRef(function DocumentCard(
  {
    docType, // "INVOICE" | "AGREEMENT" | "WELCOME NOTE"
    docNumber,
    date,
    secondaryDate, // e.g. Due Date or Kickoff Date
    secondaryDateLabel = "Due Date",
    clientName,
    clientEmail,
    projectTitle,
    status,
    children,
    notes,
    onPrint,
    onCopy,
    onClose,
    copiedText = "Copy Text",
    isCopied = false,
    isPage = false,
    onDownloadingChange,
    showCardActions = true,
    showSignature = true,
  },
  ref
) {
  const [downloading, setDownloading] = useState(false);
  const [pageAssignments, setPageAssignments] = useState(null); // array of arrays of item keys
  const [a4PageHeight, setA4PageHeight] = useState(1123);
  const cardRef = useRef(null);
  const measureContainerRef = useRef(null);
  const headerMeasureRef = useRef(null);
  const footerMeasureRef = useRef(null);

  const contentBlocks = useMemo(() => extractContentBlocks(children), [children]);

  const rawLines = typeof notes === "string" ? notes.split(/\r?\n/).map((l) => l.trim()).filter(Boolean) : [];
  const isInvoice = docType === "INVOICE";
  const isThankYouLine = (line) => /^(thank\s*you|thanks|we\s+truly\s+appreciate)/i.test(line);
  const thankYouLines = isInvoice ? rawLines.filter(isThankYouLine) : [];
  const noteLines = isInvoice ? rawLines.filter((l) => !isThankYouLine(l)) : rawLines;
  const filteredNotes = isInvoice ? noteLines.join("\n") : notes;
  const appreciationText =
    thankYouLines.length > 0
      ? thankYouLines.join(" ")
      : isInvoice
      ? "Thank you for partnering with Webnex Labs! We truly appreciate your business."
      : "";

  const paginate = () => {
    const container = measureContainerRef.current;
    if (!container) return;

    const w = container.offsetWidth || 794;
    const pageH = Math.round(w * (297 / 210));
    setA4PageHeight(pageH);

    const headerH = headerMeasureRef.current?.offsetHeight || 136;
    const footerH = footerMeasureRef.current?.offsetHeight || 48;
    const bodyVerticalPadding = 56; // py-5 (40px) + 16px safety buffer for print font metrics
    const availableBodyH = Math.max(240, pageH - headerH - footerH - bodyVerticalPadding);

    const itemEls = Array.from(container.querySelectorAll("[data-page-item]"));
    if (itemEls.length === 0) {
      setPageAssignments([["meta"]]);
      return;
    }

    const pages = [];
    let currentPage = [];
    let currentHeight = 0;
    const gap = 14;

    itemEls.forEach((el) => {
      const id = el.getAttribute("data-page-item");
      const h = el.offsetHeight || 0;
      const needed = currentPage.length === 0 ? h : currentHeight + gap + h;

      if (currentPage.length > 0 && needed > availableBodyH) {
        pages.push(currentPage);
        currentPage = [id];
        currentHeight = h;
      } else {
        currentPage.push(id);
        currentHeight = needed;
      }
    });

    if (currentPage.length > 0) {
      pages.push(currentPage);
    }

    setPageAssignments(pages);
  };

  useLayoutEffect(() => {
    paginate();
    const el = measureContainerRef.current;
    if (!el) return;
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(paginate) : null;
    if (ro) ro.observe(el);
    return () => ro?.disconnect();
  }, [docType, docNumber, date, secondaryDate, clientName, clientEmail, projectTitle, status, notes, showSignature, contentBlocks.length]);

  const totalPages = pageAssignments ? pageAssignments.length : 1;

  const cleanClient = (clientName || "client").trim().replace(/[^a-zA-Z0-9_-]/g, "_").replace(/^_+|_+$/g, "");
  const cleanDocNum = (docNumber || "").trim().replace(/[^a-zA-Z0-9_-]/g, "_").replace(/^_+|_+$/g, "");
  const cleanType = (docType || "document").trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  const defaultPdfName = cleanDocNum
    ? `${cleanType}_${cleanDocNum}.pdf`
    : `${cleanType}_${cleanClient}.pdf`;

  const handlePrint = () => {
    const originalTitle = document.title;
    document.title = defaultPdfName.replace(".pdf", "");

    if (onPrint) {
      onPrint();
    } else {
      window.print();
    }

    setTimeout(() => {
      document.title = originalTitle;
    }, 1000);
  };

  const handleDirectDownloadPdf = async () => {
    if (downloading || !cardRef.current) return;
    setDownloading(true);
    if (onDownloadingChange) onDownloadingChange(true);
    const toastId = toast.loading("Generating high-resolution PDF...");
    try {
      const { downloadElementAsPdf } = await import("../utils/pdfExport.js");
      await downloadElementAsPdf(cardRef.current, defaultPdfName);
      toast.success(defaultPdfName, { id: toastId });
    } catch (err) {
      console.error("Failed to generate direct PDF:", err);
      toast.info("Opening system print dialog to save PDF...", { id: toastId });
      handlePrint();
    } finally {
      setDownloading(false);
      if (onDownloadingChange) onDownloadingChange(false);
    }
  };

  useImperativeHandle(ref, () => ({
    downloadPdf: handleDirectDownloadPdf,
    print: handlePrint,
  }));

  const renderWatermark = () => (
    <div
      className="absolute inset-0 flex items-center justify-center pointer-events-none select-none z-0 overflow-hidden printable-page-watermark"
      style={{ opacity: 0.12 }}
      aria-hidden="true"
    >
      <div className="flex flex-col items-center justify-center text-center transform -rotate-12 scale-110 sm:scale-130 print:scale-130">
        <div className="flex items-center gap-4 sm:gap-6">
          <div className="relative w-16 h-20 sm:w-22 sm:h-26 shrink-0 flex items-center justify-center">
            <svg viewBox="0 0 40 50" className="w-full h-full drop-shadow-sm">
              <path d="M5 25 C5 10, 20 5, 22 5 C22 20, 10 35, 5 25 Z" fill="#f5b842" />
              <path d="M22 5 C25 5, 38 15, 35 30 C30 45, 12 45, 22 5 Z" fill="none" stroke="#1e293b" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <div className="text-left">
            <div className="flex items-baseline gap-2">
              <span className="font-display text-5xl sm:text-7xl font-black tracking-tight text-gray-950 uppercase">
                WEBNEX
              </span>
              <span className="font-display text-5xl sm:text-7xl font-black tracking-tight text-[#f5b842] uppercase">
                LABS
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  const renderHeader = (measureRef) => (
    <div
      ref={measureRef}
      className="relative bg-[#20222a] text-white pt-6 pb-12 px-6 sm:px-8 overflow-hidden shrink-0"
    >
      <div className="relative z-10 flex flex-col sm:flex-row sm:items-start justify-between gap-6 pb-2">
        <div className="flex items-center gap-3.5">
          <div className="relative w-9 h-11 shrink-0 flex items-center justify-center">
            <svg viewBox="0 0 40 50" className="w-full h-full drop-shadow-sm">
              <path d="M5 25 C5 10, 20 5, 22 5 C22 20, 10 35, 5 25 Z" fill="#f5b842" />
              <path d="M22 5 C25 5, 38 15, 35 30 C30 45, 12 45, 22 5 Z" fill="none" stroke="#ffffff" strokeWidth="2.5" />
            </svg>
          </div>
          <div className="inline-flex flex-col w-fit">
            <div className="flex items-baseline gap-1.5 leading-none">
              <span className="font-display text-2xl sm:text-3xl font-black tracking-tight text-white uppercase">
                WEBNEX
              </span>
              <span className="font-display text-2xl sm:text-3xl font-black tracking-tight text-[#f5b842] uppercase">
                LABS
              </span>
            </div>
            <div className="flex items-center justify-between w-full text-[10px] font-mono tracking-widest text-gray-400 uppercase mt-1 leading-none">
              <span>WEB</span>
              <span>•</span>
              <span>DESIGN</span>
              <span>•</span>
              <span>DEVELOPMENT</span>
            </div>
          </div>
        </div>
        {docType ? (
          <div className="text-left sm:text-right sm:self-center">
            <div className="inline-block text-left">
              <span className="font-display text-2xl sm:text-3xl font-medium tracking-[2px] text-white/90 uppercase drop-shadow-sm block">
                {docType}
              </span>
              <div className="h-[2px] w-3/4 bg-[#f5b842] rounded-full mt-1" />
            </div>
          </div>
        ) : null}
      </div>

      <div className="absolute inset-x-0 -bottom-1 leading-none pointer-events-none w-full overflow-hidden">
        <svg viewBox="0 0 1200 131" preserveAspectRatio="none" className="w-full h-14 sm:h-20 block">
          <path d="M0,45 C300,110 550,20 850,75 C1050,110 1150,60 1200,40 L1200,131 L0,131 Z" fill="#9ba1ad" opacity="0.85" />
          <path d="M0,65 C250,125 500,50 780,95 C1000,130 1120,95 1200,80 L1200,131 L0,131 Z" fill="#d9dce2" opacity="0.95" />
          <path d="M0,90 C220,135 450,75 750,115 C950,140 1100,115 1200,105 L1200,131 L0,131 Z" fill="#ffffff" />
        </svg>
      </div>
    </div>
  );

  const renderFooter = (pageNum, total, measureRef) => (
    <div
      ref={measureRef}
      className="w-full relative h-11 sm:h-12 print:h-12 flex overflow-hidden mt-auto mb-0 leading-none shrink-0 print-theme-bottom-stripe printable-page-footer"
    >
      <svg viewBox="0 0 1000 48" preserveAspectRatio="none" className="w-full h-full block absolute inset-0 pointer-events-none">
        <polygon points="0,14 510,14 455,48 0,48" fill="#f5b842" />
        <polygon points="435,48 495,0 1000,0 1000,48" fill="#181a20" />
      </svg>

      <div className="relative z-10 w-full h-full flex items-center justify-between px-6 sm:px-10 font-mono select-none">
        <div className="pt-3 text-[10px] sm:text-[11px] font-bold text-gray-950 tracking-wider whitespace-nowrap">
          Page {pageNum} of {total}
        </div>

        <div className="flex items-center gap-3 sm:gap-5 text-white font-bold text-[10px] sm:text-[11px] tracking-wide self-center pt-1 sm:pt-0">
          <div className="flex items-center gap-1.5">
            <span className="text-[#f5b842] text-[11px] leading-none">🌐</span>
            <a
              href="https://webnex.battlefiesta.in"
              target="_blank"
              rel="noreferrer"
              className="text-white hover:text-[#f5b842] hover:underline font-bold tracking-tight transition"
              style={{ color: "#ffffff" }}
            >
              webnex.battlefiesta.in
            </a>
          </div>
          <span className="text-gray-500 text-[10px] select-none">•</span>
          <div className="flex items-center gap-1.5">
            <span className="text-[#f5b842] text-[11px] leading-none">📞</span>
            <span className="text-white font-bold tracking-wide" style={{ color: "#ffffff" }}>
              +91 8210539367
            </span>
          </div>
        </div>
      </div>
    </div>
  );

  const metaElement = (
    <div className="flex flex-col sm:flex-row justify-between items-start gap-4 pb-4 border-b border-gray-200 text-xs">
      <div className="space-y-1 text-left">
        <p className="font-mono text-[10px] text-gray-500 font-bold uppercase tracking-wider">
          {docType === "INVOICE" ? "INVOICED TO" : "PREPARED FOR"}
        </p>
        <p className="font-bold text-gray-950 text-sm">{clientName || "Client Name"}</p>
        {clientEmail && <p className="text-gray-500 font-mono text-[11px]">{clientEmail}</p>}
        {projectTitle && (
          <p className="text-gray-600 font-medium text-xs mt-1">
            <span className="text-gray-400">Project:</span> {projectTitle}
          </p>
        )}
      </div>

      <div className="font-mono text-xs w-full sm:w-auto">
        <table className="border-collapse p-0 m-0 border-0 text-left sm:text-left ml-auto">
          <tbody>
            <tr>
              <td className="py-0.5 pr-2 text-gray-500 font-bold text-gray-700 whitespace-nowrap">
                {docType === "INVOICE" ? "Inv No." : "Doc Ref"}
              </td>
              <td className="py-0.5 px-1.5 text-gray-400 font-bold">:</td>
              <td className="py-0.5 pl-2 text-right text-gray-950 font-bold font-mono text-[13px] whitespace-nowrap">
                {docNumber || "DRAFT"}
              </td>
            </tr>
            <tr>
              <td className="py-0.5 pr-2 text-gray-500 whitespace-nowrap">Date</td>
              <td className="py-0.5 px-1.5 text-gray-400 font-bold">:</td>
              <td className="py-0.5 pl-2 text-right text-gray-900 whitespace-nowrap">
                {date || new Date().toISOString().split("T")[0]}
              </td>
            </tr>
            {secondaryDate && (
              <tr>
                <td className="py-0.5 pr-2 text-gray-500 whitespace-nowrap">{secondaryDateLabel}</td>
                <td className="py-0.5 px-1.5 text-gray-400 font-bold">:</td>
                <td className="py-0.5 pl-2 text-right text-gray-900 font-semibold whitespace-nowrap">
                  {secondaryDate}
                </td>
              </tr>
            )}
            {status && (
              <tr>
                <td className="py-0.5 pr-2 text-gray-500 whitespace-nowrap">Status</td>
                <td className="py-0.5 px-1.5 text-gray-400 font-bold">:</td>
                <td
                  className={`py-0.5 pl-2 text-right font-bold uppercase whitespace-nowrap ${
                    String(status).toLowerCase().includes("partial")
                      ? "text-cyan-700"
                      : String(status).toLowerCase().includes("pending")
                      ? "text-amber-500"
                      : String(status).toLowerCase().includes("overdue")
                      ? "text-rose-600"
                      : "text-emerald-600"
                  }`}
                >
                  {status}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  const notesElement = filteredNotes ? (
    isInvoice ? (
      <div className="pt-1 text-xs text-gray-600">
        <p className="font-mono uppercase text-[10px] text-gray-800 mb-1 font-bold tracking-wider">
          Notes & Terms
        </p>
        <ul className="space-y-0.5 leading-snug font-sans text-gray-700">
          {noteLines.map((line, idx) => (
            <li key={idx} className="flex items-start gap-1.5">
              <span className="text-gray-500 select-none">•</span>
              <span>{line.replace(/^[•\-*]\s*/, "")}</span>
            </li>
          ))}
        </ul>
      </div>
    ) : (
      <div className="pt-1 text-xs text-gray-600">
        <p className="font-mono uppercase text-[10px] text-gray-800 mb-0.5 font-bold tracking-wider">
          Notes & Terms
        </p>
        <div className="leading-snug whitespace-pre-line font-sans text-gray-700">
          {filteredNotes}
        </div>
      </div>
    )
  ) : null;

  const signatureElement =
    showSignature || appreciationText ? (
      docType === "AGREEMENT" && showSignature ? (
        <div className="grid grid-cols-2 gap-8 items-end pt-3 print:break-inside-avoid">
          {/* Left: Webnex Labs Pre-filled Signature */}
          <div className="relative flex flex-col items-start text-left">
            <div
              className="absolute left-1/2 -translate-x-1/2 bottom-8 w-11 h-14 pointer-events-none select-none z-0 opacity-[0.16]"
              aria-hidden="true"
            >
              <svg viewBox="0 0 40 50" className="w-full h-full">
                <path d="M5 25 C5 10, 20 5, 22 5 C22 20, 10 35, 5 25 Z" fill="#f5b842" />
                <path d="M22 5 C25 5, 38 15, 35 30 C30 45, 12 45, 22 5 Z" fill="none" stroke="#1e293b" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>

            <img
              src="/sign.webp"
              alt="Authorized Signature"
              crossOrigin="anonymous"
              className="relative z-10 h-14 sm:h-16 w-auto object-contain mb-1 select-none pointer-events-none"
            />
            <div className="relative z-10 w-full border-t border-gray-300 pt-1.5 space-y-0.5">
              <p className="font-mono text-[10px] uppercase tracking-wider text-gray-500 font-semibold">
                For Webnex Labs • Authorized Signatory
              </p>
              <p className="text-xs font-bold text-gray-900">
                Jai Kishan Kumar
              </p>
              <p className="text-[10px] text-gray-500 font-mono">
                Founder & Lead Developer • Date: {date || new Date().toISOString().split("T")[0]}
              </p>
            </div>
          </div>

          {/* Right: Client Signature Block */}
          <div className="flex flex-col items-start text-left">
            <div className="h-14 sm:h-16 mb-1" />
            <div className="w-full border-t border-gray-300 pt-1.5 space-y-0.5">
              <p className="font-mono text-[10px] uppercase tracking-wider text-gray-500 font-semibold">
                For Client • Authorized Signatory
              </p>
              <p className="text-xs font-bold text-gray-900">
                {clientName || "Client Representative"}
              </p>
              <p className="text-[10px] text-gray-500 font-mono">
                Name & Designation • Date: _______________
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pt-1 print:break-inside-avoid">
          {appreciationText ? (
            <div className="text-left max-w-md pb-1">
              <p className="text-xs font-medium text-gray-800 leading-snug">
                {appreciationText}
              </p>
            </div>
          ) : (
            <div />
          )}

          {showSignature && (
            <div className="relative flex flex-col items-end text-right min-w-[180px] ml-auto shrink-0">
              <div
                className="absolute left-1/2 -translate-x-1/2 bottom-4 w-11 h-14 pointer-events-none select-none z-0 opacity-[0.16]"
                aria-hidden="true"
              >
                <svg viewBox="0 0 40 50" className="w-full h-full">
                  <path d="M5 25 C5 10, 20 5, 22 5 C22 20, 10 35, 5 25 Z" fill="#f5b842" />
                  <path d="M22 5 C25 5, 38 15, 35 30 C30 45, 12 45, 22 5 Z" fill="none" stroke="#1e293b" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>

              <img
                src="/sign.webp"
                alt="Authorized Signature"
                crossOrigin="anonymous"
                className="relative z-10 h-14 sm:h-16 w-auto object-contain mb-1 select-none pointer-events-none"
              />
              <div className="relative z-10 w-full border-t border-gray-300 pt-1">
                <p className="font-mono text-[10px] uppercase tracking-wider text-gray-500 font-semibold">
                  Authorized Signatory
                </p>
                <p className="text-xs font-bold text-gray-900">
                  Webnex Labs
                </p>
              </div>
            </div>
          )}
        </div>
      )
    ) : null;

  const itemRegistry = {
    meta: metaElement,
    ...(notesElement ? { notes: notesElement } : {}),
    ...(signatureElement ? { signature: signatureElement } : {}),
  };
  contentBlocks.forEach((blk, idx) => {
    itemRegistry[`blk-${idx}`] = blk;
  });

  const allItemKeys = [
    "meta",
    ...contentBlocks.map((_, idx) => `blk-${idx}`),
    ...(notesElement ? ["notes"] : []),
    ...(signatureElement ? ["signature"] : []),
  ];

  const pagesToRender = pageAssignments && pageAssignments.length > 0 ? pageAssignments : [allItemKeys];

  return (
    <div ref={cardRef} className="relative space-y-6 print:space-y-0 printable-document max-w-[794px] mx-auto print:max-w-none">
      {/* Hidden off-flow measurement staging container */}
      <div
        ref={measureContainerRef}
        className="absolute inset-x-0 top-0 opacity-0 pointer-events-none -z-50 bg-white no-print"
        aria-hidden="true"
      >
        {renderHeader(headerMeasureRef)}
        <div className="px-6 sm:px-10 py-5 space-y-3.5">
          {allItemKeys.map((key) => (
            <div key={key} data-page-item={key}>
              {itemRegistry[key]}
            </div>
          ))}
        </div>
        {renderFooter(1, 1, footerMeasureRef)}
      </div>

      {/* Rendered A4 Pages (Each page has fixed top header, fitted content, and fixed bottom footer) */}
      {pagesToRender.map((pageKeys, pageIdx) => (
        <div
          key={pageIdx}
          className="a4-page-sheet bg-white text-gray-900 border-0 rounded-2xl overflow-hidden flex flex-col justify-between relative shadow-2xl print-theme-light print:rounded-none print:shadow-none"
          style={{ minHeight: `${a4PageHeight}px`, height: `${a4PageHeight}px` }}
        >
          {renderWatermark()}
          {renderHeader()}

          <div className="px-6 sm:px-10 py-5 space-y-3.5 relative z-10 flex-1 overflow-hidden">
            {pageKeys.map((key) => (
              <React.Fragment key={key}>{itemRegistry[key]}</React.Fragment>
            ))}
          </div>

          {renderFooter(pageIdx + 1, pagesToRender.length)}
        </div>
      ))}

      {/* Optional Card Actions Bar (Hidden in Print & PDF) */}
      {showCardActions && (
        <div className="flex flex-wrap justify-between items-center gap-3 pt-4 border-t border-gray-200 printable-document-actions no-print bg-white rounded-2xl p-4">
          <div className="flex items-center gap-3 flex-wrap">
            <button
              type="button"
              onClick={handleDirectDownloadPdf}
              disabled={downloading}
              className="px-4 py-2 rounded-xl bg-grad-primary text-void text-xs font-bold shadow hover:brightness-110 transition focus-ring flex items-center gap-1.5 disabled:opacity-50"
            >
              <span>{downloading ? "⏳" : "📥"}</span>
              <span>{downloading ? "Generating PDF..." : "Direct Download PDF"}</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="px-4 py-2 rounded-xl bg-gray-900 text-white border border-gray-800 text-xs font-semibold hover:bg-gray-800 transition focus-ring flex items-center gap-1.5 shadow-sm"
            >
              <span>🖨️</span>
              <span>Print / Save PDF</span>
            </button>

            {onCopy && (
              <button
                type="button"
                onClick={onCopy}
                className="px-4 py-2 rounded-xl border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 text-xs transition"
              >
                {isCopied ? "✓ Copied!" : `📋 ${copiedText}`}
              </button>
            )}
          </div>

          {onClose && (
            <button
              onClick={onClose}
              className="px-5 py-2 rounded-xl bg-grad-primary text-void text-xs font-bold hover:brightness-110 transition focus-ring"
            >
              Close
            </button>
          )}
        </div>
      )}
    </div>
  );
});

export default DocumentCard;
