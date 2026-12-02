import { useEffect, useState, useMemo } from "react";
import { Mail, Phone, Calendar, Building, MessageSquare, Trash2, MessageCircle, ChevronDown, ChevronUp, Search, X, Save } from "lucide-react";
import api from "../../api/client.js";
import { toast } from "sonner";
import { useConfirm } from "../../context/ConfirmContext.jsx";
import GearboxLoader from "../../components/GearboxLoader.jsx";

export default function ContactInquiries() {
  const confirm = useConfirm();
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [expandedId, setExpandedId] = useState(null);
  const [noteDrafts, setNoteDrafts] = useState({});
  const [savingNoteId, setSavingNoteId] = useState(null);

  useEffect(() => {
    fetchMessages();
  }, []);

  const fetchMessages = async () => {
    setLoadError("");
    try {
      const res = await api.get("/contact");
      const sorted = [...(res.data || [])].sort(
        (a, b) => new Date(b.receivedAt || 0) - new Date(a.receivedAt || 0)
      );
      setMessages(sorted);
    } catch (err) {
      console.error("Failed to load contact messages", err);
      setLoadError("Failed to load contact inquiries.");
      toast.error("Failed to load contact inquiries.");
    } finally {
      setLoading(false);
    }
  };

  const toggleExpand = (id, msgNotes = "") => {
    setExpandedId((prev) => (prev === id ? null : id));
    setNoteDrafts((prev) => (prev[id] === undefined ? { ...prev, [id]: msgNotes || "" } : prev));
  };

  const handleSaveNotes = async (id) => {
    setSavingNoteId(id);
    try {
      const notes = noteDrafts[id] ?? "";
      await api.put(`/contact/${id}`, { notes });
      setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, notes } : m)));
      toast.success("Admin notes saved");
    } catch {
      toast.error("Failed to save notes");
    } finally {
      setSavingNoteId(null);
    }
  };

  const handleStatusUpdate = async (id, newStatus, e) => {
    if (e) e.stopPropagation();
    try {
      await api.put(`/contact/${id}`, { status: newStatus });
      setMessages((prev) =>
        prev.map((m) => (m.id === id ? { ...m, status: newStatus } : m))
      );
      const labels = {
        new: "New Lead",
        contacted: "Contacted",
        converted: "Converted (Won)",
        archived: "Archived",
      };
      toast.success(`Inquiry marked as: ${labels[newStatus] || newStatus}`);
    } catch (err) {
      toast.error("Failed to update status");
    }
  };

  const handleDelete = async (id, name, e) => {
    if (e) e.stopPropagation();
    const ok = await confirm({
      title: "Delete Inquiry",
      message: `Are you sure you want to delete inquiry from ${name || "this client"}?`,
      confirmText: "Delete Inquiry",
      variant: "danger",
    });
    if (!ok) return;
    try {
      await api.delete(`/contact/${id}`);
      setMessages((prev) => prev.filter((m) => m.id !== id));
      if (expandedId === id) setExpandedId(null);
      toast.success("Inquiry deleted successfully");
    } catch (err) {
      toast.error("Failed to delete inquiry");
    }
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case "converted":
        return "bg-emerald-500/15 text-emerald-400 border-emerald-500/30";
      case "contacted":
        return "bg-amber-500/15 text-amber-400 border-amber-500/30";
      case "archived":
        return "bg-mist/10 text-mist border-mist/20";
      case "new":
      default:
        return "bg-cyan/15 text-cyan border-cyan/40";
    }
  };

  const statusCounts = useMemo(() => {
    const counts = { all: messages.length, new: 0, contacted: 0, converted: 0, archived: 0 };
    messages.forEach((m) => {
      const s = m.status || "new";
      if (counts[s] !== undefined) counts[s] += 1;
    });
    return counts;
  }, [messages]);

  const filteredMessages = useMemo(() => {
    const q = search.trim().toLowerCase();
    return messages.filter((m) => {
      const s = m.status || "new";
      if (filter !== "all" && s !== filter) return false;
      if (!q) return true;
      return (
        m.name?.toLowerCase().includes(q) ||
        m.email?.toLowerCase().includes(q) ||
        m.phone?.toLowerCase().includes(q) ||
        m.subject?.toLowerCase().includes(q) ||
        m.businessType?.toLowerCase().includes(q) ||
        m.message?.toLowerCase().includes(q)
      );
    });
  }, [messages, filter, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-edge pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-paper flex items-center gap-2">
            <span>📩</span> Contact Inquiries & Leads
          </h1>
          <p className="text-xs font-mono text-mist mt-1">
            Click any inquiry row to expand and view full message & contact details.
          </p>
        </div>

        {/* Search + Filter Pills */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-mist" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search inquiries..."
              className="w-full sm:w-52 pl-8 pr-7 py-1.5 rounded-xl bg-void border border-edge text-xs text-paper focus:outline-none focus:border-cyan"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-mist hover:text-paper"
                aria-label="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 bg-void p-1 rounded-xl border border-edge">
            {["all", "new", "contacted", "converted", "archived"].map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`px-2.5 py-1 rounded-lg text-xs font-mono uppercase transition ${
                  filter === f
                    ? "bg-cyan/15 text-cyan border border-cyan/40 font-bold"
                    : "text-mist hover:text-paper"
                }`}
              >
                {f} ({statusCounts[f] ?? 0})
              </button>
            ))}
          </div>
        </div>
      </div>

      {loading ? (
        <GearboxLoader label="Loading contact inquiries..." />
      ) : loadError ? (
        <div className="p-10 text-center space-y-3 border border-rose-500/30 rounded-2xl bg-rose-500/5">
          <p className="text-rose-300 text-sm">{loadError}</p>
          <button
            type="button"
            onClick={fetchMessages}
            className="px-4 py-2 rounded-xl bg-void border border-edge text-xs font-mono text-paper hover:border-cyan transition"
          >
            Retry
          </button>
        </div>
      ) : filteredMessages.length === 0 ? (
        <div className="p-12 text-center space-y-3 border border-edge rounded-2xl bg-panel/50">
          <MessageSquare size={36} className="mx-auto text-mist/40" />
          <h3 className="font-display text-lg font-semibold text-paper">No Inquiries Found</h3>
          <p className="text-mist text-xs max-w-sm mx-auto">
            {filter === "all"
              ? "When visitors fill out the contact form on your website, their entries will appear here instantly."
              : `No inquiries matching the "${filter}" filter.`}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredMessages.map((msg) => {
            const isExpanded = expandedId === msg.id;
            const currentStatus = msg.status || "new";
            const rawDigits = (msg.phone || "").replace(/[^0-9]/g, "");
            const waPhone =
              rawDigits.length === 10
                ? `91${rawDigits}`
                : rawDigits.length === 11 && rawDigits.startsWith("0")
                ? `91${rawDigits.slice(1)}`
                : rawDigits;

            return (
              <div
                key={msg.id}
                className={`rounded-2xl border transition-all duration-200 overflow-hidden shadow-lg ${
                  isExpanded
                    ? "bg-panel border-cyan/50 shadow-cyan/5 ring-1 ring-cyan/30"
                    : "bg-panel/80 border-edge hover:border-cyan/30 hover:bg-panel"
                }`}
              >
                {/* COMPACT SUMMARY BAR (Always Visible / Click to Expand) */}
                <div
                  onClick={() => toggleExpand(msg.id, msg.notes)}
                  className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="h-10 w-10 shrink-0 rounded-xl bg-cyan/10 border border-cyan/30 flex items-center justify-center font-bold text-cyan font-display text-sm">
                      {msg.name?.charAt(0)?.toUpperCase() || "U"}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-display text-base font-bold text-paper truncate">{msg.name}</h3>
                        <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full border uppercase font-semibold shrink-0 ${getStatusBadge(currentStatus)}`}>
                          {currentStatus}
                        </span>
                        {msg.businessType && (
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-void border border-edge text-mist hidden md:inline">
                            {msg.businessType}
                          </span>
                        )}
                      </div>
                      <p className="font-mono text-xs text-cyan truncate mt-0.5">
                        {msg.subject || "Project Inquiry"}
                        <span className="text-mist text-[11px] font-sans font-normal ml-2">
                          — {msg.message ? (msg.message.length > 65 ? `${msg.message.slice(0, 65)}…` : msg.message) : "No message text"}
                        </span>
                      </p>
                    </div>
                  </div>

                  {/* Actions & Chevron Button */}
                  <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                    {/* Status Changer Select */}
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center gap-1 bg-void px-2.5 py-1 rounded-xl border border-edge"
                    >
                      <span className="text-[10px] font-mono text-mist uppercase">Status:</span>
                      <select
                        value={currentStatus}
                        onChange={(e) => handleStatusUpdate(msg.id, e.target.value, e)}
                        className="bg-transparent font-mono text-xs text-paper focus:outline-none cursor-pointer uppercase font-semibold"
                      >
                        <option value="new" className="bg-void text-paper">NEW LEAD</option>
                        <option value="contacted" className="bg-void text-paper">CONTACTED</option>
                        <option value="converted" className="bg-void text-paper">CONVERTED (WON)</option>
                        <option value="archived" className="bg-void text-paper">ARCHIVED</option>
                      </select>
                    </div>

                    {/* Quick WhatsApp */}
                    {waPhone && (
                      <a
                        href={`https://wa.me/${waPhone}?text=${encodeURIComponent(`Hello ${msg.name}, thank you for reaching out to Webnex Labs!`)}`}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/20 transition text-xs flex items-center gap-1 font-mono"
                        title="Chat on WhatsApp"
                      >
                        <MessageCircle size={14} />
                      </a>
                    )}

                    {/* Quick Email */}
                    {msg.email && (
                      <a
                        href={`mailto:${msg.email}?subject=Re: ${encodeURIComponent(msg.subject || "Project Inquiry - Webnex Labs")}`}
                        onClick={(e) => e.stopPropagation()}
                        className="p-2 rounded-xl bg-cyan/10 text-cyan border border-cyan/30 hover:bg-cyan/20 transition text-xs flex items-center gap-1 font-mono"
                        title="Reply via Email"
                      >
                        <Mail size={14} />
                      </a>
                    )}

                    {/* Delete Button */}
                    <button
                      type="button"
                      onClick={(e) => handleDelete(msg.id, msg.name, e)}
                      className="p-2 rounded-xl border border-edge text-mist hover:text-rose-400 hover:border-rose-500/30 hover:bg-rose-500/10 transition"
                      title="Delete Inquiry"
                    >
                      <Trash2 size={15} />
                    </button>

                    {/* Expand/Collapse Chevron Icon */}
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      className="p-1.5 rounded-xl text-mist hover:text-paper"
                      aria-label="Toggle details"
                    >
                      {isExpanded ? <ChevronUp size={18} className="text-cyan" /> : <ChevronDown size={18} />}
                    </button>
                  </div>
                </div>

                {/* EXPANDABLE BODY (Revealed when clicked) */}
                {isExpanded && (
                  <div className="p-5 pt-0 space-y-4 border-t border-edge/60 mt-1">
                    {/* Metadata Details Grid */}
                    <div className="grid gap-3 sm:grid-cols-3 font-mono text-xs text-mist bg-void/60 p-3.5 rounded-xl border border-edge/50 mt-3">
                      <div className="flex items-center gap-2">
                        <Phone size={14} className="text-cyan shrink-0" />
                        <div>
                          <p className="text-[10px] text-mist/60 uppercase">Phone / WhatsApp</p>
                          <span className="text-paper font-semibold select-all">{msg.phone || "Not Provided"}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 truncate">
                        <Mail size={14} className="text-cyan shrink-0" />
                        <div className="truncate">
                          <p className="text-[10px] text-mist/60 uppercase">Email Address</p>
                          <span className="text-paper font-semibold select-all truncate">{msg.email || "Not Provided"}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Building size={14} className="text-cyan shrink-0" />
                        <div>
                          <p className="text-[10px] text-mist/60 uppercase">Business Category</p>
                          <span className="text-paper font-semibold">{msg.businessType || "General Web Project"}</span>
                        </div>
                      </div>
                    </div>

                    {/* Full Message Text Box + Timestamp */}
                    <div className="text-sm leading-relaxed text-mist">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                        <p className="text-xs font-mono text-cyan uppercase font-bold flex items-center gap-1.5">
                          <MessageSquare size={13} /> Full Project Description & Requirements:
                        </p>
                        <span className="font-mono text-[11px] text-mist/60 flex items-center gap-1">
                          <Calendar size={12} />
                          Received:{" "}
                          {msg.receivedAt
                            ? new Date(msg.receivedAt).toLocaleDateString("en-IN", {
                                day: "numeric",
                                month: "short",
                                year: "numeric",
                                hour: "2-digit",
                                minute: "2-digit",
                              })
                            : "Recently"}
                        </span>
                      </div>
                      <div className="bg-void p-4 rounded-xl border border-edge text-paper whitespace-pre-wrap font-sans text-sm leading-relaxed shadow-inner">
                        {msg.message || "No project description provided."}
                      </div>
                    </div>

                    {/* Admin Internal Notes */}
                    <div className="space-y-2 pt-1">
                      <label className="text-[11px] font-mono text-mist uppercase tracking-wider block">
                        Internal Admin Notes
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={noteDrafts[msg.id] ?? msg.notes ?? ""}
                          onChange={(e) => setNoteDrafts((prev) => ({ ...prev, [msg.id]: e.target.value }))}
                          placeholder="Add follow-up notes, call summary, or quote status..."
                          className="flex-1 rounded-xl bg-void border border-edge px-3.5 py-2 text-xs text-paper focus:outline-none focus:border-cyan"
                        />
                        <button
                          type="button"
                          disabled={savingNoteId === msg.id}
                          onClick={() => handleSaveNotes(msg.id)}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan/10 border border-cyan/30 text-cyan text-xs font-mono font-semibold hover:bg-cyan/20 transition disabled:opacity-50 shrink-0"
                        >
                          <Save size={13} />
                          <span>{savingNoteId === msg.id ? "Saving..." : "Save Note"}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
