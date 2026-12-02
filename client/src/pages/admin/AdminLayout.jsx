import { useState, useEffect } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { LayoutDashboard, Mail, Users, FileText, FileCheck, HeartHandshake, Bell, StickyNote, Wrench, FolderGit2, Settings, ChevronDown, ChevronUp, LogOut } from "lucide-react";
import { WebnexLogoIcon } from "../../components/BrandLogo.jsx";
import { useAuth } from "../../context/AuthContext.jsx";

const navItems = [
  { to: "/admin", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/admin/inquiries", label: "Inquiries", icon: Mail },
  { to: "/admin/clients", label: "Clients", icon: Users },
  { to: "/admin/invoices", label: "Invoices", icon: FileText },
  { to: "/admin/contracts", label: "Agreements", icon: FileCheck },
  { to: "/admin/welcome-notes", label: "Welcome Notes", icon: HeartHandshake },
  { to: "/admin/reminders", label: "Reminders", icon: Bell },
  { to: "/admin/notes", label: "Notes & Cards", icon: StickyNote },
  { to: "/admin/maintenance", label: "Maintenance", icon: Wrench },
  { to: "/admin/projects", label: "Portfolio", icon: FolderGit2 },
  { to: "/admin/settings", label: "Settings", icon: Settings },
];

export default function AdminLayout() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  const currentTab = navItems.find((item) =>
    item.end
      ? location.pathname === item.to || location.pathname === `${item.to}/`
      : location.pathname === item.to || location.pathname.startsWith(`${item.to}/`)
  ) || navItems[0];

  function handleLogout() {
    logout();
    navigate("/login", { replace: true });
  }

  return (
    <div className="w-full px-4 sm:px-6 lg:px-8 xl:px-10 py-6 sm:py-8 grid md:grid-cols-[240px_1fr] lg:grid-cols-[250px_1fr] gap-6 sm:gap-8 items-start print:m-0 print:p-0 print:w-full print:max-w-full print:block print:border-0">
      {/* MOBILE ADMIN DROPDOWN & SCROLLABLE BAR */}
      <div className="md:hidden space-y-3 no-print">
        <div className="flex items-center justify-between bg-panel border border-edge p-3 rounded-xl">
          <div className="flex items-center gap-2.5">
            <currentTab.icon size={18} className="text-cyan" />
            <span className="font-mono text-xs font-semibold text-paper uppercase tracking-wider">
              {currentTab.label}
            </span>
          </div>
          <button
            type="button"
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-void/60 border border-edge text-xs font-mono text-mist hover:text-paper transition"
          >
            <span>Navigation</span>
            {mobileMenuOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>

        {/* Collapsible Mobile Menu */}
        {mobileMenuOpen && (
          <div className="grid grid-cols-2 gap-2 bg-panel border border-edge p-3 rounded-2xl shadow-xl">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-mono transition-all ${isActive
                      ? "bg-grad-primary text-void font-bold shadow-sm"
                      : "text-mist hover:bg-white/5 hover:text-paper"
                    }`
                  }
                >
                  <Icon size={15} />
                  <span className="truncate">{item.label}</span>
                </NavLink>
              );
            })}
          </div>
        )}

        {/* Quick Horizontal Scroll Pills on Mobile */}
        <div className="w-full overflow-x-auto overflow-y-hidden touch-pan-x py-1.5 -mx-4 px-4 sm:mx-0 sm:px-0 flex items-center gap-2 [scrollbar-width:none] [-ms-overflow-style:none] [-webkit-overflow-scrolling:touch]">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={`pill-${item.to}`}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-mono whitespace-nowrap transition-all shrink-0 select-none ${isActive
                    ? "bg-cyan/15 text-cyan border border-cyan/30 font-bold shadow-sm"
                    : "bg-panel border border-edge text-mist hover:text-paper"
                  }`
                }
              >
                <Icon size={13} />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </div>
      </div>

      {/* DESKTOP SIDEBAR */}
      <aside className="hidden md:block space-y-1.5 bg-panel border border-edge p-4 rounded-2xl sticky top-20 self-start max-h-[calc(100vh-6rem)] overflow-y-auto [scrollbar-width:none] [-ms-overflow-style:none] no-print">
        <div className="px-3 pb-3 mb-2 border-b border-edge/60 flex items-center gap-2.5">
          <WebnexLogoIcon className="w-5 h-7 drop-shadow-[0_0_8px_rgba(245,184,66,0.3)]" />
          <div>
            <div className="flex items-baseline gap-1 font-display text-xs font-black tracking-wider uppercase">
              <span className="text-white">WEBNEX</span>
              <span className="text-[#f5b842]">CRM</span>
            </div>
            <p className="text-[10px] text-mist font-mono">Management Portal</p>
          </div>
        </div>

        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-mono transition-all ${isActive
                  ? "bg-grad-primary text-void font-bold shadow-md"
                  : "text-mist hover:bg-white/5 hover:text-paper"
                }`
              }
            >
              <Icon size={16} />
              <span>{item.label}</span>
            </NavLink>
          );
        })}

        <div className="pt-3 mt-3 border-t border-edge/60 px-2 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-medium text-paper truncate">{user?.name || "Admin"}</p>
            <p className="text-[10px] font-mono text-mist truncate">{user?.email || ""}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            className="p-2 rounded-lg text-mist hover:text-rose-400 hover:bg-rose-500/10 transition shrink-0"
          >
            <LogOut size={15} />
          </button>
        </div>
      </aside>

      {/* MAIN VIEW AREA */}
      <main className="min-w-0 print:w-full print:max-w-full print:p-0 print:m-0">
        <Outlet />
      </main>
    </div>
  );
}
