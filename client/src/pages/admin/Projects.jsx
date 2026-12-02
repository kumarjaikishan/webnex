import { useEffect, useState } from "react";
import api from "../../api/client.js";
import GearboxLoader from "../../components/GearboxLoader.jsx";
import { toast } from "sonner";
import { useConfirm } from "../../context/ConfirmContext.jsx";

export default function AdminProjects() {
  const confirm = useConfirm();
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    title: "",
    summary: "",
    tags: "",
    liveUrl: "",
    coverColor: "#3A6B63",
    featured: false,
  });

  function load() {
    setLoadError("");
    api.get("/projects")
      .then((r) => setProjects(r.data || []))
      .catch((err) => {
        console.error("Failed to load projects", err);
        setLoadError("Failed to load portfolio projects.");
        toast.error("Failed to load portfolio projects.");
      })
      .finally(() => setLoading(false));
  }
  useEffect(load, []);

  async function handleAdd(e) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      await api.post("/projects", {
        ...form,
        title: form.title.trim(),
        summary: form.summary.trim(),
        liveUrl: form.liveUrl.trim(),
        tags: form.tags.split(",").map((t) => t.trim()).filter(Boolean),
      });
      setForm({ title: "", summary: "", tags: "", liveUrl: "", coverColor: "#3A6B63", featured: false });
      toast.success("Project added!");
      load();
    } catch (err) {
      toast.error(err.response?.data?.error || "Failed to add project.");
    } finally {
      setSubmitting(false);
    }
  }

  async function remove(p) {
    const ok = await confirm({
      title: "Remove Project",
      message: `Are you sure you want to remove "${p.title}"?`,
      confirmText: "Remove",
      variant: "danger",
    });
    if (!ok) return;
    try {
      await api.delete(`/projects/${p.id}`);
      toast.success("Project removed.");
      load();
    } catch {
      toast.error("Failed to remove project.");
    }
  }

  const input = "w-full rounded-lg bg-void border border-edge px-4 py-2.5 text-sm text-paper focus-ring outline-none";

  return (
    <div>
      <h1 className="font-display text-3xl mb-8">Portfolio</h1>
      <form onSubmit={handleAdd} className="rounded-2xl border border-edge bg-panel p-6 mb-10 grid sm:grid-cols-2 gap-4">
        <input required placeholder="Project title" className={input} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        <input placeholder="Tags (comma separated)" className={input} value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} />
        <input placeholder="Live URL (optional)" className={input} value={form.liveUrl} onChange={(e) => setForm({ ...form, liveUrl: e.target.value })} />
        <div className="flex items-center gap-3">
          <label className="text-xs font-mono text-mist">Cover Color:</label>
          <input type="color" value={form.coverColor} onChange={(e) => setForm({ ...form, coverColor: e.target.value })} className="h-9 w-14 rounded bg-void border border-edge cursor-pointer" />
        </div>
        <textarea required placeholder="Summary" rows={2} className={`${input} sm:col-span-2`} value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} />
        <label className="flex items-center gap-2 text-sm text-mist">
          <input type="checkbox" checked={form.featured} onChange={(e) => setForm({ ...form, featured: e.target.checked })} />
          Feature on homepage
        </label>
        <button
          type="submit"
          disabled={submitting}
          className="sm:col-span-2 px-6 py-2.5 rounded-full bg-grad-primary text-void font-medium hover:brightness-110 transition w-fit disabled:opacity-50"
        >
          {submitting ? "Adding..." : "Add project"}
        </button>
      </form>

      {loading ? (
        <GearboxLoader label="Loading projects..." />
      ) : loadError ? (
        <div className="p-8 text-center rounded-2xl border border-rose-500/30 bg-rose-500/5 space-y-3">
          <p className="text-rose-300 text-sm">{loadError}</p>
          <button type="button" onClick={load} className="px-4 py-2 rounded-xl bg-panel border border-edge text-xs font-mono text-paper">
            Retry
          </button>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 gap-4">
          {projects.map((p) => (
            <div key={p.id} className="rounded-2xl border border-edge bg-panel p-5 space-y-2">
              <div className="flex justify-between items-start gap-2">
                <h3 className="font-display text-lg text-paper">{p.title}</h3>
                <button type="button" onClick={() => remove(p)} className="text-mist hover:text-red-400 text-xs font-mono shrink-0">remove</button>
              </div>
              <p className="text-sm text-mist">{p.summary}</p>
              {Array.isArray(p.tags) && p.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {p.tags.map((t) => (
                    <span key={t} className="text-[10px] font-mono px-2 py-0.5 rounded bg-void border border-edge text-mist">{t}</span>
                  ))}
                </div>
              )}
            </div>
          ))}
          {projects.length === 0 && (
            <p className="text-sm text-mist sm:col-span-2 py-4">No portfolio projects added yet.</p>
          )}
        </div>
      )}
    </div>
  );
}
