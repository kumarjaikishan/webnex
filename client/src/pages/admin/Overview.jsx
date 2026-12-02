import { useEffect, useState, useMemo } from "react";
import { Link } from "react-router-dom";
import api from "../../api/client.js";
import GearboxLoader from "../../components/GearboxLoader.jsx";
import { ArrowUpRight, AlertTriangle } from "lucide-react";

function getLocalMonthStr(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function getMonthlyEquivalent(amount, cycle = "monthly") {
  const val = Number(amount || 0);
  const c = String(cycle || "monthly").toLowerCase();
  if (c === "quarterly") return val / 3;
  if (c === "semi-yearly" || c === "semi-annually" || c === "half-yearly") return val / 6;
  if (c === "yearly" || c === "annually") return val / 12;
  return val;
}

export default function Overview() {
  const [clients, setClients] = useState([]);
  const [reminders, setReminders] = useState([]);
  const [maintenance, setMaintenance] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [inquiries, setInquiries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [period, setPeriod] = useState("all"); // "month" | "year" | "all"

  useEffect(() => {
    let active = true;
    Promise.all([
      api.get("/clients"),
      api.get("/reminders"),
      api.get("/maintenance"),
      api.get("/invoices"),
      api.get("/contact").catch(() => ({ data: [] })),
    ])
      .then(([cRes, rRes, mRes, iRes, msgRes]) => {
        if (!active) return;
        setClients(cRes.data || []);
        setReminders(rRes.data || []);
        setMaintenance(mRes.data || []);
        setInvoices(iRes.data || []);
        setInquiries(msgRes.data || []);
      })
      .catch((err) => {
        if (!active) return;
        console.error("Failed to load overview metrics:", err);
        setLoadError("Unable to load some dashboard metrics. Please refresh.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const currentMonthStr = getLocalMonthStr();
  const currentYearStr = String(new Date().getFullYear());

  // Filter records based on selected period
  const filteredData = useMemo(() => {
    const isDateInPeriod = (dateStr) => {
      if (typeof dateStr !== "string" || !dateStr) return false;
      if (period === "all") return true;
      if (period === "month") return dateStr.startsWith(currentMonthStr);
      if (period === "year") return dateStr.startsWith(currentYearStr);
      return true;
    };

    const periodInvoices = invoices.filter((inv) =>
      isDateInPeriod(inv.issueDate || inv.createdAt)
    );

    const getPaid = (inv) =>
      inv.amountPaid !== undefined && inv.amountPaid !== null && !isNaN(Number(inv.amountPaid))
        ? Number(inv.amountPaid)
        : inv.status === "Paid"
        ? Number(inv.totalAmount || 0)
        : 0;

    const getDue = (inv) =>
      inv.balanceDue !== undefined && inv.balanceDue !== null && !isNaN(Number(inv.balanceDue))
        ? Number(inv.balanceDue)
        : inv.status === "Paid"
        ? 0
        : Number(inv.totalAmount || 0);

    const collectedRevenue = periodInvoices.reduce((sum, inv) => sum + getPaid(inv), 0);

    const maintenanceCollected = periodInvoices
      .filter((inv) => inv.isMaintenance || inv.invoiceNumber?.includes("MNT"))
      .reduce((sum, inv) => sum + getPaid(inv), 0);

    const pendingRevenue = periodInvoices.reduce((sum, inv) => sum + getDue(inv), 0);

    const activeMRR = Math.round(
      maintenance
        .filter((m) => m.status === "active")
        .reduce((sum, m) => sum + getMonthlyEquivalent(m.amount, m.cycle), 0)
    );

    const periodInquiries = inquiries.filter((msg) =>
      isDateInPeriod(msg.receivedAt || msg.createdAt)
    );

    const activeClientsAll = clients.filter((c) => c.status !== "inactive");
    const periodClients = period === "all"
      ? activeClientsAll
      : clients.filter((c) => isDateInPeriod(c.createdAt));

    return {
      collectedRevenue,
      maintenanceCollected,
      pendingRevenue,
      activeMRR,
      inquiriesCount: periodInquiries.length,
      clientsCount: periodClients.length,
    };
  }, [invoices, inquiries, clients, maintenance, period, currentMonthStr, currentYearStr]);

  const sortedInquiries = useMemo(
    () => [...inquiries].sort((a, b) => new Date(b.receivedAt || 0) - new Date(a.receivedAt || 0)),
    [inquiries]
  );

  const openReminders = useMemo(
    () =>
      reminders
        .filter((r) => !r.done)
        .sort((a, b) => String(a.dueDate || "9999-12-31").localeCompare(String(b.dueDate || "9999-12-31"))),
    [reminders]
  );

  if (loading) {
    return (
      <div className="py-20">
        <GearboxLoader label="Loading dashboard overview..." />
      </div>
    );
  }

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Header with Period Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-edge pb-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-paper mb-1">Overview & Analytics</h1>
          <p className="text-xs font-mono text-mist">
            Real-time financial metrics, actual collected revenue, and pipeline status.
          </p>
        </div>

        {/* Time Period Filter Tabs */}
        <div className="inline-flex items-center p-1 rounded-xl bg-void/80 border border-edge self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setPeriod("month")}
            className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold transition ${
              period === "month"
                ? "bg-cyan text-void shadow-sm"
                : "text-mist hover:text-paper"
            }`}
          >
            This Month
          </button>
          <button
            type="button"
            onClick={() => setPeriod("year")}
            className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold transition ${
              period === "year"
                ? "bg-cyan text-void shadow-sm"
                : "text-mist hover:text-paper"
            }`}
          >
            This Year ({currentYearStr})
          </button>
          <button
            type="button"
            onClick={() => setPeriod("all")}
            className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold transition ${
              period === "all"
                ? "bg-cyan text-void shadow-sm"
                : "text-mist hover:text-paper"
            }`}
          >
            All Time
          </button>
        </div>
      </div>

      {/* Primary Financial & Core Metrics */}
      {loadError && (
        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-mono flex items-center gap-2">
          <AlertTriangle size={14} />
          <span>{loadError}</span>
        </div>
      )}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-edge bg-panel p-5 space-y-1">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] text-mist uppercase tracking-wider">
              Active Retainer MRR
            </span>
          </div>
          <p className="font-display text-2xl sm:text-3xl font-bold text-cyan">
            ₹{filteredData.activeMRR.toLocaleString("en-IN")}/mo
          </p>
          <p className="text-[10px] font-mono text-mist">
            ₹{filteredData.maintenanceCollected.toLocaleString("en-IN")} collected (included in total)
          </p>
        </div>

        <div className="rounded-2xl border border-edge bg-panel p-5 space-y-1">
          <span className="font-mono text-[11px] text-mist uppercase tracking-wider">
            Total Revenue Collected
          </span>
          <p className="font-display text-2xl sm:text-3xl font-bold text-emerald-400">
            ₹{filteredData.collectedRevenue.toLocaleString("en-IN")}
          </p>
          <p className="text-[10px] font-mono text-mist">
            ₹{Math.max(0, filteredData.collectedRevenue - filteredData.maintenanceCollected).toLocaleString("en-IN")} projects + ₹{filteredData.maintenanceCollected.toLocaleString("en-IN")} maintenance
          </p>
        </div>

        <div className="rounded-2xl border border-edge bg-panel p-5 space-y-1">
          <span className="font-mono text-[11px] text-mist uppercase tracking-wider">
            Pending / Due Invoices
          </span>
          <p className="font-display text-2xl sm:text-3xl font-bold text-amber-400">
            ₹{filteredData.pendingRevenue.toLocaleString("en-IN")}
          </p>
          <p className="text-[10px] font-mono text-mist">
            Awaiting client settlement
          </p>
        </div>

        <div className="rounded-2xl border border-edge bg-panel p-5 space-y-1">
          <span className="font-mono text-[11px] text-mist uppercase tracking-wider">
            {period === "all" ? "Active Clients" : "New Clients Added"}
          </span>
          <p className="font-display text-2xl sm:text-3xl font-bold text-paper">
            {filteredData.clientsCount}
          </p>
          <p className="text-[10px] font-mono text-mist">
            {inquiries.length} total contact inquiries
          </p>
        </div>
      </div>

      {/* Secondary Metrics Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs font-mono">
        <div className="p-3.5 rounded-xl bg-void/60 border border-edge flex items-center justify-between">
          <span className="text-mist">New Inquiries ({period === "all" ? "Total" : period === "month" ? "Month" : "Year"}):</span>
          <span className="font-bold text-cyan text-sm">{filteredData.inquiriesCount}</span>
        </div>
        <div className="p-3.5 rounded-xl bg-void/60 border border-edge flex items-center justify-between">
          <span className="text-mist">Open Reminders:</span>
          <span className="font-bold text-paper text-sm">{openReminders.length}</span>
        </div>
        <div className="p-3.5 rounded-xl bg-void/60 border border-edge flex items-center justify-between col-span-2 sm:col-span-1">
          <span className="text-mist">Active Maintenance Plans:</span>
          <span className="font-bold text-emerald-400 text-sm">
            {maintenance.filter((m) => m.status === "active").length} active
          </span>
        </div>
      </div>

      {/* Recent Inquiries List */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-xl font-bold text-paper">Recent Form Submissions</h2>
          <Link to="/admin/inquiries" className="font-mono text-xs text-cyan hover:underline inline-flex items-center gap-1">
            <span>View All ({inquiries.length})</span>
            <ArrowUpRight size={13} />
          </Link>
        </div>
        <div className="rounded-2xl border border-edge bg-panel divide-y divide-edge">
          {sortedInquiries.slice(0, 4).map((msg) => (
            <div key={msg.id} className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-paper">{msg.name} <span className="text-mist font-normal font-mono text-xs">({msg.businessType || "Inquiry"})</span></p>
                <p className="font-mono text-xs text-cyan truncate">{msg.phone || msg.email || "No contact info"}</p>
              </div>
              <span className="font-mono text-xs text-mist shrink-0">
                {msg.receivedAt ? new Date(msg.receivedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "Recent"}
              </span>
            </div>
          ))}
          {sortedInquiries.length === 0 && (
            <p className="px-5 py-6 text-sm text-mist">No contact form inquiries yet.</p>
          )}
        </div>
      </div>

      {/* Upcoming Reminders */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-xl font-bold text-paper">Upcoming Reminders</h2>
          <Link to="/admin/reminders" className="font-mono text-xs text-cyan hover:underline inline-flex items-center gap-1">
            <span>Manage Reminders</span>
            <ArrowUpRight size={13} />
          </Link>
        </div>
        <div className="rounded-2xl border border-edge bg-panel divide-y divide-edge">
          {openReminders.slice(0, 6).map((r) => {
            const client = clients.find((c) => c.id === r.clientId);
            return (
              <div key={r.id} className="px-5 py-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-paper truncate">{r.title}</p>
                  <p className="font-mono text-xs text-mist">{client?.name || "General Reminder"}</p>
                </div>
                <span className="font-mono text-xs text-cyan shrink-0">{r.dueDate}</span>
              </div>
            );
          })}
          {openReminders.length === 0 && (
            <p className="px-5 py-6 text-sm text-mist">Nothing due — you're all caught up.</p>
          )}
        </div>
      </div>
    </div>
  );
}
