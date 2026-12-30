import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  ArrowUpDown, Check, ClipboardList, CreditCard, Eye, Pencil,
  Plus, Search, Settings2, Shield, SlidersHorizontal,
} from "lucide-react";
import { Button, Card, Field, Modal, PageHeading, SearchInput, Select, StatusBadge, TableEmpty, TextArea, TextInput } from "../components/Shared";
import { currency } from "../format";
import { initialActivities } from "../mockData";
import { defaultPricingRate, type PricingCategory } from "../pricing";
import { useSuperAdmin } from "../useSuperAdmin";
import type { Activity, Plan, RecordStatus } from "../types";

function PlanForm({
  plan,
  onSave,
  onClose,
}: {
  plan: Plan;
  onSave: (plan: Plan) => void;
  onClose: () => void;
}) {
  const { modules, submodules, features } = useSuperAdmin();
  const [draft, setDraft] = useState(plan);
  const setField = <K extends keyof Plan>(key: K, value: Plan[K]) => setDraft((current) => ({ ...current, [key]: value }));
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Plan name"><TextInput value={plan.name} onChange={(event) => setField("name", event.target.value)} placeholder="e.g. Growth" /></Field>
        <Field label="Status"><Select value={plan.status} onChange={(event) => setField("status", event.target.value as RecordStatus)} className="w-full"><option>Active</option><option>Inactive</option></Select></Field>
        <Field label="Monthly price (₹)"><TextInput type="number" min={0} value={plan.monthlyPrice} onChange={(event) => setField("monthlyPrice", Number(event.target.value))} /></Field>
        <Field label="Yearly price (₹)"><TextInput type="number" min={0} value={plan.yearlyPrice} onChange={(event) => setField("yearlyPrice", Number(event.target.value))} /></Field>
        <Field label="Description" className="sm:col-span-2"><TextArea value={plan.description} onChange={(event) => setField("description", event.target.value)} placeholder="Describe who this plan is for" /></Field>
      </div>
      <div>
        <p className="mb-2 text-xs font-medium text-slate-700">Included modules</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {modules.map((module) => {
            const checked = draft.modules.includes(module.name);
            return <label key={module.id} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2.5 text-xs text-slate-700">
              <input type="checkbox" checked={checked} onChange={() => {
                const next = checked ? draft.modules.filter((name) => name !== module.name) : [...draft.modules.filter((name) => name !== "Choose modules"), module.name];
                const selectedIds = modules.filter((item) => next.includes(item.name)).map((item) => item.id);
                setDraft((current) => ({
                  ...current,
                  modules: next,
                  submodules: submodules.filter((item) => selectedIds.includes(item.parentModuleId ?? "")).length,
                  features: features.filter((item) => item.status === "Active" && selectedIds.includes(item.parentModuleId ?? "")).length,
                }));
              }} className="h-4 w-4 rounded border-slate-300 accent-blue-600" />
              {module.name}
            </label>;
          })}
        </div>
      </div>
      <div className="flex justify-end gap-2 border-t border-slate-100 pt-4"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => {
        if (!draft.name.trim()) {
          toast.error("Plan name is required.");
          return;
        }
        onSave(draft);
        onClose();
        toast.success("Plan saved locally.");
      }}>Save plan</Button></div>
    </div>
  );
}

export function PlanManagementPage() {
  const { plans, savePlan } = useSuperAdmin();
  const [dialogPlan, setDialogPlan] = useState<Plan | null>(null);
  const [viewPlan, setViewPlan] = useState<Plan | null>(null);

  const openNew = () => setDialogPlan({ id: `plan-${Date.now()}`, name: "", description: "", modules: [], submodules: 0, features: 0, monthlyPrice: 0, yearlyPrice: 0, status: "Active" });
  const save = (plan: Plan) => savePlan(plan);

  return (
    <div>
      <PageHeading eyebrow="Commercial setup" title="Plan Management" description="Package modules, features and billing into customer-ready plans." action={<Button onClick={openNew}><Plus size={15} /> Add plan</Button>} />
      <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-4">
        {plans.map((plan, index) => (
          <Card key={plan.id} className={`flex flex-col p-5 ${index === 2 ? "border-blue-200 ring-1 ring-blue-100" : ""}`}>
            <div className="flex items-start justify-between"><span className={`flex h-10 w-10 items-center justify-center rounded-xl ${index === 2 ? "bg-blue-600 text-white" : "bg-blue-50 text-blue-600"}`}><ClipboardList size={18} /></span><StatusBadge status={plan.status} /></div>
            <h2 className="mt-4 text-base font-semibold text-slate-900">{plan.name}</h2>
            <p className="mt-1 min-h-9 text-xs text-slate-500">{plan.description}</p>
            <div className="mt-4 border-y border-slate-100 py-4">
              <p className="text-xl font-bold text-slate-900">{plan.monthlyPrice ? currency(plan.monthlyPrice) : "Custom"}<span className="text-xs font-normal text-slate-500">{plan.monthlyPrice ? " / month" : ""}</span></p>
              <p className="mt-1 text-[10px] text-slate-500">{plan.yearlyPrice ? `${currency(plan.yearlyPrice)} billed yearly` : "Talk to sales for pricing"}</p>
            </div>
            <div className="my-4 space-y-2.5 text-[11px] text-slate-600">
              <p className="flex items-center gap-2"><Check size={14} className="text-emerald-500" />{plan.modules.join(", ") || "No modules selected"}</p>
              <p className="flex items-center gap-2"><Check size={14} className="text-emerald-500" />{plan.submodules} selected submodules</p>
              <p className="flex items-center gap-2"><Check size={14} className="text-emerald-500" />{plan.features} included features</p>
            </div>
            <div className="mt-auto flex gap-2">
              <Button variant="secondary" className="flex-1" onClick={() => setViewPlan(plan)}><Eye size={14} /> View</Button>
              <Button variant="secondary" aria-label={`Edit ${plan.name}`} onClick={() => setDialogPlan({ ...plan })}><Pencil size={14} /> Edit</Button>
            </div>
          </Card>
        ))}
      </div>
      <Modal open={!!dialogPlan} onClose={() => setDialogPlan(null)} title={`${dialogPlan && plans.some((item) => item.id === dialogPlan.id) ? "Edit" : "Add"} plan`} description="Select included modules and set the billing prices.">
        {dialogPlan && <PlanForm plan={dialogPlan} onSave={save} onClose={() => setDialogPlan(null)} />}
      </Modal>
      <Modal open={!!viewPlan} onClose={() => setViewPlan(null)} title={`${viewPlan?.name ?? ""} plan details`}>
        {viewPlan && <div className="space-y-4">
          <p className="text-sm text-slate-600">{viewPlan.description}</p>
          <div className="grid grid-cols-2 gap-3"><InfoBox label="Monthly" value={currency(viewPlan.monthlyPrice)} /><InfoBox label="Yearly" value={currency(viewPlan.yearlyPrice)} /><InfoBox label="Submodules" value={String(viewPlan.submodules)} /><InfoBox label="Features" value={String(viewPlan.features)} /></div>
          <div className="rounded-xl bg-slate-50 p-4"><p className="text-xs font-semibold text-slate-700">Included modules</p><p className="mt-2 text-xs text-slate-500">{viewPlan.modules.join(", ") || "None selected"}</p></div>
          <div className="flex justify-end"><Button variant="secondary" onClick={() => setViewPlan(null)}>Close</Button></div>
        </div>}
      </Modal>
    </div>
  );
}

function InfoBox({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl border border-slate-100 p-3"><p className="text-[10px] text-slate-500">{label}</p><p className="mt-1 text-sm font-semibold text-slate-800">{value}</p></div>;
}

export function PricingManagementPage() {
  const { modules, submodules, features, pricingRates, pricingSettings, savePricingRate, savePricingSettings } = useSuperAdmin();
  const [category, setCategory] = useState<PricingCategory>("Modules");
  const rows = useMemo(() => [
    ...modules.map((item, index) => ({ id: item.id, name: item.name, category: "Modules" as const, ...(pricingRates[item.id] ?? defaultPricingRate("Modules", item, index)) })),
    ...submodules.map((item) => ({ id: item.id, name: item.name, category: "Submodules" as const, ...(pricingRates[item.id] ?? defaultPricingRate("Submodules", item)) })),
    ...features.filter((item) => item.status === "Active").map((item) => ({ id: item.id, name: item.name, category: "Features" as const, ...(pricingRates[item.id] ?? defaultPricingRate("Features", item)) })),
  ], [modules, submodules, features, pricingRates]);
  const filteredRows = rows.filter((row) => row.category === category);
  const updateRow = (id: string, key: "monthly" | "yearly", value: number) => {
    const row = rows.find((item) => item.id === id);
    if (row) savePricingRate(id, { monthly: key === "monthly" ? value : row.monthly, yearly: key === "yearly" ? value : row.yearly });
  };

  return (
    <div>
      <PageHeading eyebrow="Revenue configuration" title="Pricing Management" description="Configure billing rates and discounts for catalogue items." />
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <Card className="p-4"><div className="flex items-center gap-2 text-slate-500"><CreditCard size={15} /><span className="text-[10px] font-medium">Monthly plans</span></div><p className="mt-2 text-sm font-semibold text-slate-900">Flexible recurring rates</p></Card>
        <Card className="p-4"><div className="flex items-center gap-2 text-slate-500"><SlidersHorizontal size={15} /><span className="text-[10px] font-medium">Yearly billing</span></div><p className="mt-2 text-sm font-semibold text-slate-900">Set annual discounts</p></Card>
        <Card className="p-4"><div className="flex items-center gap-2 text-slate-500"><Settings2 size={15} /><span className="text-[10px] font-medium">Add-on pricing</span></div><p className="mt-2 text-sm font-semibold text-slate-900">Optional feature charges</p></Card>
      </div>
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div><h2 className="text-sm font-semibold text-slate-900">Catalogue pricing</h2><p className="mt-0.5 text-[10px] text-slate-500">Prices are mock values until backend integration.</p></div>
          <div className="flex flex-wrap gap-2">
            {(["Modules", "Submodules", "Features"] as PricingCategory[]).map((value) => <button key={value} onClick={() => setCategory(value)} className={`rounded-lg px-3 py-2 text-[10px] font-semibold ${category === value ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>{value}</button>)}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-left">
            <thead className="bg-slate-50 text-[10px] font-semibold uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3.5">Item</th><th className="px-4 py-3.5">Monthly price</th><th className="px-4 py-3.5">Yearly price</th><th className="px-5 py-3.5">Billing note</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRows.map((row) => <tr key={row.id}><td className="px-5 py-3.5"><p className="text-xs font-semibold text-slate-800">{row.name}</p><p className="mt-0.5 text-[10px] text-slate-400">{row.category.slice(0, -1)} pricing</p></td><td className="px-4 py-3"><PriceInput value={row.monthly} onChange={(value) => updateRow(row.id, "monthly", value)} /></td><td className="px-4 py-3"><PriceInput value={row.yearly} onChange={(value) => updateRow(row.id, "yearly", value)} /></td><td className="px-5 py-3.5 text-[10px] text-slate-500">{row.monthly === 0 ? "Included" : "Per customer"}</td></tr>)}
            </tbody>
          </table>
        </div>
        <div className="grid gap-4 border-t border-slate-100 bg-slate-50/60 p-4 sm:grid-cols-3">
          <Field label="Additional feature charge (₹)"><TextInput type="number" min={0} value={pricingSettings.additionalFeatureCharge} onChange={(event) => savePricingSettings({ ...pricingSettings, additionalFeatureCharge: Number(event.target.value) })} /></Field>
          <Field label="Default discount (%)"><TextInput type="number" min={0} max={100} value={pricingSettings.defaultDiscount} onChange={(event) => savePricingSettings({ ...pricingSettings, defaultDiscount: Number(event.target.value) })} /></Field>
          <div className="flex items-end"><Button className="w-full" onClick={() => toast.success("Pricing configuration saved locally.")}>Save pricing</Button></div>
        </div>
      </Card>
    </div>
  );
}

function PriceInput({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return <div className="flex h-9 w-32 items-center rounded-lg border border-slate-200 bg-white px-2.5 focus-within:border-blue-400 focus-within:ring-4 focus-within:ring-blue-50"><span className="text-[11px] text-slate-400">₹</span><input type="number" min={0} value={value} onChange={(event) => onChange(Number(event.target.value))} className="w-full bg-transparent pl-1 text-xs text-slate-700 outline-none" /></div>;
}

export function SubscriptionManagementPage() {
  const { subscriptions } = useSuperAdmin();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All statuses");
  const [renewalFilter, setRenewalFilter] = useState("All renewal types");
  const visible = useMemo(() => subscriptions.filter((item) => {
    const textMatch = `${item.customerName} ${item.plan}`.toLowerCase().includes(query.toLowerCase());
    const statusMatch = statusFilter === "All statuses" || item.status === statusFilter;
    const renewalMatch = renewalFilter === "All renewal types" || item.renewal === renewalFilter;
    return textMatch && statusMatch && renewalMatch;
  }), [subscriptions, query, statusFilter, renewalFilter]);
  const counts = {
    Active: subscriptions.filter((item) => item.status === "Active").length,
    Pending: subscriptions.filter((item) => item.status === "Pending").length,
    Expired: subscriptions.filter((item) => item.status === "Expired").length,
    Suspended: subscriptions.filter((item) => item.status === "Suspended").length,
  };

  return (
    <div>
      <PageHeading eyebrow="Customer billing" title="Subscription Management" description="Track subscription periods, billing and renewal status." />
      <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {Object.entries(counts).map(([label, count]) => <Card key={label} className="flex items-center justify-between p-4"><div><p className="text-[10px] text-slate-500">{label} subscriptions</p><p className="mt-1 text-xl font-bold text-slate-900">{count}</p></div><span className={`rounded-xl p-2 ${label === "Active" ? "bg-emerald-50 text-emerald-600" : label === "Pending" ? "bg-amber-50 text-amber-600" : label === "Expired" ? "bg-slate-100 text-slate-600" : "bg-rose-50 text-rose-600"}`}><CreditCard size={17} /></span></Card>)}
      </div>
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full lg:max-w-xs"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><SearchInput value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search subscriptions..." className="w-full pl-9" /></div>
          <div className="flex flex-wrap gap-2">
            <Select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter by subscription status"><option>All statuses</option><option>Active</option><option>Expired</option><option>Pending</option><option>Suspended</option></Select>
            <Select value={renewalFilter} onChange={(event) => setRenewalFilter(event.target.value)} aria-label="Filter by renewal"><option>All renewal types</option><option>Auto-renew</option><option>Manual</option><option>Not applicable</option></Select>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-left">
            <thead className="bg-slate-50 text-[10px] font-semibold uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3.5">Customer</th><th className="px-4 py-3.5">Plan</th><th className="px-4 py-3.5">Start date</th><th className="px-4 py-3.5">Expiry date</th><th className="px-4 py-3.5">Amount</th><th className="px-4 py-3.5">Renewal</th><th className="px-5 py-3.5">Status</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {visible.length === 0 ? <TableEmpty colSpan={7} /> : visible.map((item) => <tr key={item.id} className="hover:bg-slate-50/70">
                <td className="px-5 py-3.5 text-xs font-semibold text-slate-800">{item.customerName}</td><td className="px-4 py-3.5 text-xs text-slate-600">{item.plan}</td><td className="px-4 py-3.5 text-xs text-slate-500">{item.startDate}</td><td className="px-4 py-3.5 text-xs text-slate-500">{item.expiryDate}</td><td className="px-4 py-3.5 text-xs font-semibold text-slate-700">{currency(item.amount)}</td><td className="px-4 py-3.5 text-[10px] text-slate-600">{item.renewal}</td><td className="px-5 py-3.5"><StatusBadge status={item.status} /></td>
              </tr>)}
            </tbody>
          </table>
        </div>
        <div className="border-t border-slate-100 px-5 py-3 text-[10px] text-slate-500">Showing {visible.length} of {subscriptions.length} subscriptions</div>
      </Card>
    </div>
  );
}

type Permission = { key: string; label: string };
const permissions: Permission[] = [
  { key: "customers", label: "Customers" },
  { key: "catalogue", label: "Product catalogue" },
  { key: "plans", label: "Plans & pricing" },
  { key: "billing", label: "Subscriptions" },
  { key: "audit", label: "Activity logs" },
];

export function RolesPermissionsPage() {
  const roles = [
    { name: "Super Admin", members: 2, description: "Full platform access" },
    { name: "Operations Admin", members: 4, description: "Customer and subscription operations" },
    { name: "Billing Manager", members: 3, description: "Plans, pricing and billing" },
    { name: "Support Agent", members: 8, description: "Read-only customer support access" },
  ];
  const [selectedRole, setSelectedRole] = useState(roles[0].name);
  const [matrix, setMatrix] = useState<Record<string, Record<string, boolean>>>(() => Object.fromEntries(roles.map((role) => [
    role.name,
    Object.fromEntries(permissions.flatMap((permission) => ["view", "create", "edit", "delete"].map((action) => [
      `${permission.key}-${action}`,
      role.name === "Super Admin" || (role.name !== "Support Agent" && action === "view"),
    ]))),
  ])));
  const selected = roles.find((role) => role.name === selectedRole) ?? roles[0];

  const toggle = (permission: string) => setMatrix((current) => ({
    ...current,
    [selectedRole]: { ...current[selectedRole], [permission]: !current[selectedRole]?.[permission] },
  }));

  return (
    <div>
      <PageHeading eyebrow="Access control" title="Roles & Permissions" description="Review platform roles and manage their access scope." action={<Button onClick={() => toast.success("Role changes saved locally.")}>Save changes</Button>} />
      <div className="grid gap-5 xl:grid-cols-[320px_minmax(0,1fr)]">
        <Card className="overflow-hidden">
          <div className="border-b border-slate-100 px-4 py-4"><h2 className="text-sm font-semibold text-slate-900">Platform roles</h2><p className="mt-1 text-[10px] text-slate-500">{roles.length} roles configured</p></div>
          <div className="divide-y divide-slate-100">
            {roles.map((role) => <button key={role.name} onClick={() => setSelectedRole(role.name)} className={`flex w-full items-center gap-3 px-4 py-4 text-left ${selectedRole === role.name ? "bg-blue-50/70" : "hover:bg-slate-50"}`}>
              <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${selectedRole === role.name ? "bg-blue-100 text-blue-700" : "bg-slate-100 text-slate-500"}`}><Shield size={17} /></span><span className="min-w-0 flex-1"><span className="block text-xs font-semibold text-slate-800">{role.name}</span><span className="mt-0.5 block truncate text-[10px] text-slate-500">{role.description}</span></span><span className="text-[10px] text-slate-400">{role.members}</span>
            </button>)}
          </div>
          <div className="border-t border-slate-100 p-4"><Button variant="secondary" className="w-full" onClick={() => toast.info("Adding platform roles is a UI-only prototype feature.")}><Plus size={14} /> Add role</Button></div>
        </Card>
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div><h2 className="text-sm font-semibold text-slate-900">{selected.name} permissions</h2><p className="mt-1 text-[10px] text-slate-500">Toggle permissions for this platform role.</p></div>
            <StatusBadge status={`${selected.members} members`} />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-left">
              <thead className="bg-slate-50 text-[10px] font-semibold uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3">Resource</th><th className="px-4 py-3 text-center">View</th><th className="px-4 py-3 text-center">Create</th><th className="px-4 py-3 text-center">Edit</th><th className="px-4 py-3 text-center">Delete</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {permissions.map((permission) => <tr key={permission.key}>
                  <td className="px-5 py-3.5 text-xs font-medium text-slate-700">{permission.label}</td>
                  {["view", "create", "edit", "delete"].map((action) => {
                    const key = `${permission.key}-${action}`;
                    const enabled = matrix[selectedRole]?.[key] ?? (action === "view");
                    return <td key={action} className="px-4 py-3 text-center"><button aria-label={`${enabled ? "Revoke" : "Grant"} ${action} ${permission.label}`} onClick={() => toggle(key)} className={`inline-flex h-6 w-10 items-center rounded-full p-0.5 transition ${enabled ? "bg-blue-600" : "bg-slate-200"}`}><span className={`h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${enabled ? "translate-x-4" : ""}`} /></button></td>;
                  })}
                </tr>)}
              </tbody>
            </table>
          </div>
          <div className="border-t border-slate-100 bg-slate-50/70 px-5 py-3 text-[10px] text-slate-500">Role changes are mock-only and do not alter customer workspace permissions.</div>
        </Card>
      </div>
    </div>
  );
}

export function ActivityLogsPage() {
  const [query, setQuery] = useState("");
  const [type, setType] = useState("All activity types");
  const activities: Activity[] = initialActivities;
  const visible = activities.filter((item) => {
    const matchesText = `${item.action} ${item.actor} ${item.target}`.toLowerCase().includes(query.toLowerCase());
    return matchesText && (type === "All activity types" || item.type === type);
  });
  const iconTone = (item: Activity) => item.type === "Customer" ? "bg-blue-50 text-blue-600" : item.type === "Subscription" ? "bg-emerald-50 text-emerald-600" : item.type === "Module" ? "bg-violet-50 text-violet-600" : "bg-amber-50 text-amber-600";

  return (
    <div>
      <PageHeading eyebrow="Audit trail" title="Activity Logs" description="Review recent administrative actions across the platform." action={<Button variant="secondary" onClick={() => toast.success("Activity export prepared (mock).")}><ArrowUpDown size={14} /> Export logs</Button>} />
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <Card className="p-4"><p className="text-[10px] text-slate-500">Events today</p><p className="mt-1 text-xl font-bold text-slate-900">24</p></Card>
        <Card className="p-4"><p className="text-[10px] text-slate-500">Admin actions</p><p className="mt-1 text-xl font-bold text-slate-900">18</p></Card>
        <Card className="p-4"><p className="text-[10px] text-slate-500">System events</p><p className="mt-1 text-xl font-bold text-slate-900">6</p></Card>
      </div>
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-xs"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><SearchInput value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search activity..." className="w-full pl-9" /></div>
          <Select value={type} onChange={(event) => setType(event.target.value)} aria-label="Filter activity type" className="w-full sm:w-48"><option>All activity types</option><option>Customer</option><option>Module</option><option>Subscription</option><option>Security</option></Select>
        </div>
        <div className="divide-y divide-slate-100">
          {visible.length === 0 ? <div className="py-12 text-center text-sm text-slate-400">No matching activities.</div> : visible.map((activity) => (
            <div key={activity.id} className="flex items-start gap-3 px-5 py-4">
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${iconTone(activity)}`}><ClipboardList size={16} /></span>
              <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><p className="text-xs font-semibold text-slate-800">{activity.action}</p><StatusBadge status={activity.type} /></div><p className="mt-1 text-[10px] text-slate-500">Target: <span className="font-medium text-slate-700">{activity.target}</span> · Performed by {activity.actor}</p></div>
              <span className="shrink-0 text-[10px] text-slate-400">{activity.date}</span>
            </div>
          ))}
        </div>
        <div className="border-t border-slate-100 px-5 py-3 text-[10px] text-slate-500">Showing {visible.length} of {activities.length} recent events. Sample activity data only.</div>
      </Card>
    </div>
  );
}

export function SettingsPage() {
  const [saved, setSaved] = useState({ platformName: "Kanakku", supportEmail: "support@kanakku.example", timezone: "Asia/Kolkata", dateFormat: "DD MMM YYYY", maintenanceMode: false, newCustomerAlerts: true, renewalAlerts: true });

  return (
    <div>
      <PageHeading eyebrow="Platform preferences" title="Settings" description="Configure general platform information and administrator notifications." action={<Button onClick={() => toast.success("Settings saved locally.")}>Save changes</Button>} />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-5">
          <Card className="p-5 sm:p-6">
            <div className="mb-5 flex items-center gap-3"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600"><Settings2 size={17} /></span><div><h2 className="text-sm font-semibold text-slate-900">General settings</h2><p className="mt-0.5 text-[10px] text-slate-500">Basic platform information for this prototype.</p></div></div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Platform name"><TextInput value={saved.platformName} onChange={(event) => setSaved({ ...saved, platformName: event.target.value })} /></Field>
              <Field label="Support email"><TextInput type="email" value={saved.supportEmail} onChange={(event) => setSaved({ ...saved, supportEmail: event.target.value })} /></Field>
              <Field label="Default timezone"><Select value={saved.timezone} onChange={(event) => setSaved({ ...saved, timezone: event.target.value })} className="w-full"><option>Asia/Kolkata</option><option>UTC</option><option>Europe/London</option><option>America/New_York</option></Select></Field>
              <Field label="Date format"><Select value={saved.dateFormat} onChange={(event) => setSaved({ ...saved, dateFormat: event.target.value })} className="w-full"><option>DD MMM YYYY</option><option>MM/DD/YYYY</option><option>YYYY-MM-DD</option></Select></Field>
            </div>
          </Card>
          <Card className="p-5 sm:p-6">
            <div className="mb-4"><h2 className="text-sm font-semibold text-slate-900">Notifications</h2><p className="mt-1 text-[10px] text-slate-500">Choose which platform events administrators should be notified about.</p></div>
            <div className="divide-y divide-slate-100">
              <ToggleSetting title="New customer registrations" description="Notify platform administrators when a customer signs up." checked={saved.newCustomerAlerts} onChange={(checked) => setSaved({ ...saved, newCustomerAlerts: checked })} />
              <ToggleSetting title="Subscription renewals" description="Send a reminder before a customer subscription expires." checked={saved.renewalAlerts} onChange={(checked) => setSaved({ ...saved, renewalAlerts: checked })} />
              <ToggleSetting title="Maintenance mode" description="Display a maintenance banner to customer workspaces." checked={saved.maintenanceMode} onChange={(checked) => setSaved({ ...saved, maintenanceMode: checked })} />
            </div>
          </Card>
        </div>
        <Card className="h-fit p-5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600"><Shield size={18} /></span>
          <h2 className="mt-4 text-sm font-semibold text-slate-900">Prototype settings</h2>
          <p className="mt-2 text-xs leading-5 text-slate-500">These settings are held in browser memory only. Backend persistence and platform authentication are intentionally not connected yet.</p>
          <div className="mt-5 rounded-xl border border-blue-100 bg-blue-50/60 p-3"><p className="text-[10px] font-semibold text-blue-800">UI-only mode</p><p className="mt-1 text-[10px] leading-4 text-blue-700">No existing Kanakku API, database or customer dashboard is changed by this panel.</p></div>
        </Card>
      </div>
    </div>
  );
}

function ToggleSetting({ title, description, checked, onChange }: { title: string; description: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return <div className="flex items-center justify-between gap-4 py-4"><div><p className="text-xs font-medium text-slate-800">{title}</p><p className="mt-1 text-[10px] text-slate-500">{description}</p></div><button role="switch" aria-checked={checked} aria-label={title} onClick={() => onChange(!checked)} className={`flex h-6 w-10 shrink-0 items-center rounded-full p-0.5 transition ${checked ? "bg-blue-600" : "bg-slate-200"}`}><span className={`h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${checked ? "translate-x-4" : ""}`} /></button></div>;
}
