import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import {
  Bell, Boxes, ChevronDown, ChevronLeft, ClipboardList,
  FileText, LayoutDashboard, Menu, PanelLeftClose, PanelLeftOpen,
  Search, Settings, ShieldCheck, Users, X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

type NavEntry = {
  label: string;
  path: string;
  icon: LucideIcon;
  children?: { label: string; path: string }[];
};

const navigation: NavEntry[] = [
  { label: "Dashboard", path: "/super-admin/dashboard", icon: LayoutDashboard },
  { label: "Customer Management", path: "/super-admin/customers", icon: Users },
  {
    label: "Module Management",
    path: "/super-admin/modules",
    icon: Boxes,
    children: [
      { label: "Product Master", path: "/super-admin/products" },
      { label: "Module Master", path: "/super-admin/modules" },
      { label: "Submodule Master", path: "/super-admin/submodules" },
      { label: "Feature Master", path: "/super-admin/features" },
      { label: "Menu / Submenu Builder", path: "/super-admin/menu-builder" },
    ],
  },
  { label: "Plan Management", path: "/super-admin/plans", icon: ClipboardList },
  // { label: "Pricing Management", path: "/super-admin/pricing", icon: BadgeDollarSign },
  { label: "Quotation Management", path: "/super-admin/quotations", icon: FileText },
  // { label: "Subscription Management", path: "/super-admin/subscriptions", icon: CreditCard },
  { label: "Roles & Permissions", path: "/super-admin/permissions", icon: ShieldCheck },
  // { label: "Activity Logs", path: "/super-admin/activity-logs", icon: Activity },
  { label: "Settings", path: "/super-admin/settings", icon: Settings },
];

function SuperAdminSidebar({
  collapsed,
  mobileOpen,
  onClose,
  onCollapse,
}: {
  collapsed: boolean;
  mobileOpen: boolean;
  onClose: () => void;
  onCollapse: () => void;
}) {
  const { pathname } = useLocation();
  const moduleExpanded = pathname.includes("/products") || pathname.includes("/modules") || pathname.includes("/submodules") || pathname.includes("/features") || pathname.includes("/menu-builder");
  const [expanded, setExpanded] = useState(moduleExpanded);

  useEffect(() => {
    if (moduleExpanded) setExpanded(true);
  }, [moduleExpanded]);

  return (
    <>
      {mobileOpen && <button aria-label="Close navigation" onClick={onClose} className="fixed inset-0 z-40 bg-slate-950/35 md:hidden" />}
      <aside className={`fixed inset-y-0 left-0 z-50 flex w-[272px] flex-col border-r border-slate-200 bg-white transition-transform duration-200 md:static md:z-auto md:translate-x-0 ${collapsed ? "md:w-[78px]" : "md:w-[272px]"} ${mobileOpen ? "translate-x-0 shadow-2xl" : "-translate-x-full"}`}>
        <div className={`flex h-[72px] items-center border-b border-slate-100 px-5 ${collapsed ? "md:justify-center md:px-3" : "justify-between"}`}>
          <NavLink to="/super-admin/dashboard" onClick={onClose} className="flex items-center gap-3 overflow-hidden">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm shadow-blue-200">
              <ShieldCheck size={21} />
            </span>
            <span className={`${collapsed ? "md:hidden" : ""}`}>
              <span className="block text-[15px] font-bold tracking-tight text-slate-900">KANAKKU</span>
              <span className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-blue-600">Super Admin</span>
            </span>
          </NavLink>
          <button onClick={onClose} aria-label="Close navigation" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 md:hidden"><X size={18} /></button>
          <button onClick={onCollapse} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} className="hidden rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 md:block">
            {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-3 pt-5">
          {!collapsed && <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-400">Platform</p>}
          <nav aria-label="Super Admin navigation" className="space-y-1">
            {navigation.map((item) => {
              const Icon = item.icon;
              const active = item.children
                ? item.children.some((child) => pathname === child.path || pathname.startsWith(`${child.path}/`))
                : pathname === item.path || pathname.startsWith(`${item.path}/`);
              if (item.children) {
                return (
                  <div key={item.path}>
                    <button
                      onClick={() => collapsed ? onCollapse() : setExpanded((open) => !open)}
                      title={collapsed ? item.label : undefined}
                      aria-expanded={expanded}
                      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium transition-colors ${active ? "bg-blue-50 text-blue-700" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"} ${collapsed ? "md:justify-center md:px-0" : ""}`}
                    >
                      <Icon size={18} className="shrink-0" />
                      <span className={`min-w-0 flex-1 truncate ${collapsed ? "md:hidden" : ""}`}>{item.label}</span>
                      <ChevronDown size={15} className={`shrink-0 transition-transform ${expanded ? "rotate-180" : ""} ${collapsed ? "md:hidden" : ""}`} />
                    </button>
                    {expanded && (!collapsed || mobileOpen) && (
                      <div className="ml-[21px] mt-1 space-y-0.5 border-l border-slate-200 pl-4">
                        {item.children.map((child) => (
                          <NavLink
                            key={child.path}
                            to={child.path}
                            onClick={onClose}
                            className={({ isActive }) => `block rounded-lg px-3 py-2 text-[12px] transition-colors ${isActive ? "font-semibold text-blue-700" : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"}`}
                          >
                            {child.label}
                          </NavLink>
                        ))}
                      </div>
                    )}
                  </div>
                );
              }
              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  onClick={onClose}
                  title={collapsed ? item.label : undefined}
                  className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium transition-colors ${isActive ? "bg-blue-50 text-blue-700" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"} ${collapsed ? "md:justify-center md:px-0" : ""}`}
                >
                  <Icon size={18} className="shrink-0" />
                  <span className={`${collapsed ? "md:hidden" : ""}`}>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
        </div>

        <div className={`mt-auto border-t border-slate-100 p-4 ${collapsed ? "md:px-3" : ""}`}>
          <div className={`flex items-center gap-3 rounded-xl bg-slate-50 p-3 ${collapsed ? "md:justify-center md:px-0" : ""}`}>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-bold text-blue-700">PA</span>
            <div className={`min-w-0 ${collapsed ? "md:hidden" : ""}`}>
              <p className="truncate text-xs font-semibold text-slate-800">Platform Admin</p>
              <p className="truncate text-[10px] text-slate-500">Super administrator</p>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}

function SuperAdminHeader({ onMenuClick, onCollapse, collapsed }: { onMenuClick: () => void; onCollapse: () => void; collapsed: boolean }) {
  const { pathname } = useLocation();
  const currentLabel = navigation.flatMap((item) => [
    ...(item.children ?? []),
    { label: item.label, path: item.path },
  ]).find((item) => pathname === item.path)?.label
    ?? (pathname.endsWith("/matrix/templates") ? "Product Matrix Templates" : pathname.endsWith("/matrix") ? "Product Matrix" : pathname.includes("/customers/add") ? "Add Customer" : pathname.endsWith("/quotations/new") ? "New Quotation" : pathname.includes("/quotations/") ? "Edit Quotation" : "Overview");

  return (
    <header className="flex h-[72px] shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-7">
      <div className="flex min-w-0 items-center gap-3">
        <button onClick={onMenuClick} aria-label="Open navigation" className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 md:hidden"><Menu size={19} /></button>
        <button onClick={onCollapse} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} className="hidden rounded-lg p-2 text-slate-500 hover:bg-slate-100 md:block"><ChevronLeft size={18} className={collapsed ? "rotate-180" : ""} /></button>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-slate-900">{currentLabel}</p>
          <p className="hidden text-[11px] text-slate-500 sm:block">Super Admin <span className="px-1 text-slate-300">/</span> {currentLabel}</p>
        </div>
      </div>
      <div className="flex items-center gap-2 sm:gap-4">
        <label className="hidden h-9 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 text-slate-400 md:flex">
          <Search size={15} />
          <input aria-label="Search dashboard" placeholder="Search..." className="w-32 bg-transparent text-xs text-slate-700 outline-none placeholder:text-slate-400" />
          <kbd className="rounded border border-slate-200 bg-white px-1 text-[9px]">⌘ K</kbd>
        </label>
        <button aria-label="Notifications" className="relative rounded-lg p-2 text-slate-500 hover:bg-slate-100">
          <Bell size={18} />
          <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full border-2 border-white bg-blue-600" />
        </button>
        <div className="flex items-center gap-2 border-l border-slate-200 pl-3">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-900 text-[10px] font-semibold text-white">PA</span>
          <span className="hidden text-xs font-medium text-slate-700 sm:block">Admin</span>
        </div>
      </div>
    </header>
  );
}

export default function SuperAdminLayout() {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  return (
    <div className="flex h-screen min-h-[560px] overflow-hidden bg-slate-50 font-sans text-slate-800">
      <SuperAdminSidebar
        collapsed={collapsed}
        mobileOpen={mobileOpen}
        onClose={() => setMobileOpen(false)}
        onCollapse={() => setCollapsed((value) => !value)}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <SuperAdminHeader
          collapsed={collapsed}
          onMenuClick={() => setMobileOpen(true)}
          onCollapse={() => setCollapsed((value) => !value)}
        />
        <main className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto w-full max-w-[1440px]"><Outlet /></div>
        </main>
      </div>
    </div>
  );
}
