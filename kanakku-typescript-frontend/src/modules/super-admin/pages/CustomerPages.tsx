import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  ArrowLeft, ArrowRight, Building2, Check, CheckCircle2, ChevronRight, Eye,
  Mail, MapPin, Phone, Plus, Search, UserRound, Users,
} from "lucide-react";
import { Button, Card, Field, Modal, PageHeading, SearchInput, Select, StatusBadge, TableEmpty, TextInput } from "../components/Shared";
import { currency } from "../format";
import { useSuperAdmin } from "../useSuperAdmin";
import type { Customer, Subscription } from "../types";

export function CustomerManagementPage() {
  const { customers, features, customerLoading, customerError, updateCustomer } = useSuperAdmin();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All statuses");
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const visibleCustomers = useMemo(() => customers.filter((customer) => {
    const matchesText = `${customer.companyName} ${customer.contactName} ${customer.email} ${customer.plan}`.toLowerCase().includes(query.toLowerCase());
    const matchesStatus = statusFilter === "All statuses" || customer.status === statusFilter;
    return matchesText && matchesStatus;
  }), [customers, query, statusFilter]);
  const activeFeatureIds = new Set(features.filter((feature) => feature.status === "Active").map((feature) => feature.id));

  return (
    <div>
      <PageHeading
        eyebrow="Accounts and tenants"
        title="Customer Management"
        description="Manage customer workspaces, plans and platform access."
        action={<Link to="/super-admin/customers/add" className="inline-flex h-9 items-center gap-2 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700"><Plus size={15} /> Add customer</Link>}
      />
      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card className="flex items-center gap-3 p-4"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600"><Users size={17} /></span><div><p className="text-[10px] text-slate-500">All customers</p><p className="text-lg font-bold text-slate-900">{customers.length}</p></div></Card>
        <Card className="flex items-center gap-3 p-4"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600"><CheckCircle2 size={17} /></span><div><p className="text-[10px] text-slate-500">Active workspaces</p><p className="text-lg font-bold text-slate-900">{customers.filter((customer) => customer.status === "Active").length}</p></div></Card>
        <Card className="flex items-center gap-3 p-4"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600"><Building2 size={17} /></span><div><p className="text-[10px] text-slate-500">On trial</p><p className="text-lg font-bold text-slate-900">{customers.filter((customer) => customer.status === "Trial").length}</p></div></Card>
      </div>
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-xs"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><SearchInput value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search customers..." className="w-full pl-9" /></div>
          <Select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter customers by status" className="w-full sm:w-40">
            <option>All statuses</option><option>Active</option><option>Trial</option><option>Suspended</option>
          </Select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-left">
            <thead className="bg-slate-50 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              <tr><th className="px-5 py-3.5">Customer</th><th className="px-4 py-3.5">Contact</th><th className="px-4 py-3.5">Plan</th><th className="px-4 py-3.5">Modules</th><th className="px-4 py-3.5">Status</th><th className="px-4 py-3.5">Registered</th><th className="px-5 py-3.5 text-right">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleCustomers.length === 0 ? <TableEmpty colSpan={7} message={customerLoading ? "Loading customers..." : customerError ?? "No customers found. Add a customer to get started."} /> : visibleCustomers.map((customer, index) => (
                <tr key={customer.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3.5"><div className="flex items-center gap-3"><span className={`flex h-9 w-9 items-center justify-center rounded-full text-[10px] font-bold ${index % 2 ? "bg-violet-100 text-violet-700" : "bg-blue-100 text-blue-700"}`}>{customer.companyName.split(/\s+/).slice(0, 2).map((part) => part[0]).join("")}</span><div><p className="text-xs font-semibold text-slate-800">{customer.companyName}</p><p className="text-[10px] text-slate-400">{customer.contactName}</p></div></div></td>
                  <td className="px-4 py-3.5"><p className="text-xs text-slate-700">{customer.email}</p><p className="mt-0.5 text-[10px] text-slate-400">{customer.mobile}</p></td>
                  <td className="px-4 py-3.5 text-xs font-medium text-slate-700">{customer.plan}</td>
                  <td className="px-4 py-3.5"><div className="flex max-w-48 flex-wrap gap-1">{customer.modules.slice(0, 2).map((module) => <span key={module} className="rounded-md bg-slate-100 px-2 py-1 text-[9px] text-slate-600">{module}</span>)}{customer.modules.length > 2 && <span className="rounded-md bg-slate-100 px-2 py-1 text-[9px] text-slate-500">+{customer.modules.length - 2}</span>}</div></td>
                  <td className="px-4 py-3.5"><StatusBadge status={customer.status} /></td>
                  <td className="px-4 py-3.5 text-xs text-slate-500">{customer.registrationDate}</td>
                  <td className="px-5 py-3.5"><div className="flex justify-end gap-1">
                    <button aria-label={`View ${customer.companyName}`} onClick={() => setSelectedCustomer(customer)} className="rounded-lg p-2 text-slate-400 hover:bg-blue-50 hover:text-blue-600"><Eye size={15} /></button>
                    <button aria-label={`${customer.status === "Suspended" ? "Activate" : "Suspend"} ${customer.companyName}`} title={customer.status === "Suspended" ? "Activate workspace" : "Suspend workspace"} onClick={() => {
                      const status = customer.status === "Suspended" ? "Active" : "Suspended";
                      void updateCustomer({ ...customer, status }).then(() => {
                        toast.success(`${customer.companyName} is now ${status.toLowerCase()}.`);
                      }).catch((error: unknown) => {
                        toast.error(error instanceof Error ? error.message : "Unable to update customer status.");
                      });
                    }} className="rounded-lg p-2 text-slate-400 hover:bg-amber-50 hover:text-amber-600"><Check size={15} /></button>
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="border-t border-slate-100 px-5 py-3 text-[10px] text-slate-500">Showing {visibleCustomers.length} of {customers.length} customers</div>
      </Card>
      <Modal open={!!selectedCustomer} onClose={() => setSelectedCustomer(null)} title="Customer profile" description={selectedCustomer?.companyName}>
        {selectedCustomer && <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Detail icon={UserRound} label="Contact person" value={selectedCustomer.contactName} />
            <Detail icon={Mail} label="Email" value={selectedCustomer.email} />
            <Detail icon={Phone} label="Mobile" value={selectedCustomer.mobile} />
            <Detail icon={MapPin} label="Address" value={selectedCustomer.address || "Not provided"} />
          </div>
          <div className="rounded-xl bg-slate-50 p-4">
            <p className="text-xs font-semibold text-slate-800">{selectedCustomer.plan} plan</p>
            <p className="mt-1 text-[11px] text-slate-500">Enabled modules: {selectedCustomer.modules.join(", ") || "None"}</p>
            {selectedCustomer.gstNumber && <p className="mt-1 text-[11px] text-slate-500">GST number: {selectedCustomer.gstNumber}</p>}
          </div>
          <div className="space-y-3">
            <h3 className="text-xs font-semibold text-slate-800">Selected modules & access</h3>
            {selectedCustomer.selectedConfiguration?.length ? selectedCustomer.selectedConfiguration.map((module) => (
              <section key={module.moduleId} className="rounded-xl border border-slate-200 p-3.5">
                <h4 className="text-xs font-semibold text-slate-800">{module.moduleName}</h4>
                {module.submodules.length ? (
                  <div className="mt-2 space-y-2.5">
                    {module.submodules.map((submodule) => (
                      <div key={submodule.submoduleId} className="border-l-2 border-blue-100 pl-3">
                        <p className="text-[11px] font-medium text-slate-700">{submodule.submoduleName}</p>
                        {submodule.features.some((feature) => activeFeatureIds.has(feature.featureId)) ? (
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {submodule.features.filter((feature) => activeFeatureIds.has(feature.featureId)).map((feature) => (
                              <span key={feature.featureId} className="rounded-md bg-blue-50 px-2 py-1 text-[10px] text-blue-700">{feature.featureName}</span>
                            ))}
                          </div>
                        ) : <p className="mt-1 text-[10px] text-slate-400">No add-on features selected</p>}
                      </div>
                    ))}
                  </div>
                ) : <p className="mt-1 text-[10px] text-slate-400">No submodules selected</p>}
              </section>
            )) : (
              <p className="rounded-xl border border-dashed border-slate-200 p-4 text-[11px] text-slate-500">
                No submodule or feature selections were saved for this customer.
              </p>
            )}
          </div>
          <div className="flex items-center justify-between"><StatusBadge status={selectedCustomer.status} /><Button variant="secondary" onClick={() => setSelectedCustomer(null)}>Close</Button></div>
        </div>}
      </Modal>
    </div>
  );
}

function Detail({ icon: Icon, label, value }: { icon: typeof UserRound; label: string; value: string }) {
  return <div className="flex gap-2.5 rounded-xl border border-slate-100 p-3"><Icon size={15} className="mt-0.5 shrink-0 text-slate-400" /><div className="min-w-0"><p className="text-[10px] text-slate-400">{label}</p><p className="break-all text-xs font-medium text-slate-700">{value}</p></div></div>;
}

interface CustomerDraft {
  companyName: string;
  contactName: string;
  email: string;
  mobile: string;
  address: string;
  gstNumber: string;
  productId: string;
  planId: string;
  selectedModules: string[];
  selectedSubmodules: string[];
  selectedFeatures: string[];
  billing: "Monthly" | "Yearly";
  startDate: string;
  discount: number;
}

const stepNames = ["Customer info", "Choose plan", "Modules", "Submodules", "Features", "Subscription", "Review"];

function StepPill({ index, active, complete, onClick }: { index: number; active: boolean; complete: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} disabled={!complete && !active} className={`flex shrink-0 items-center gap-2 rounded-full px-3 py-2 text-[10px] font-semibold transition ${active ? "bg-blue-600 text-white" : complete ? "bg-blue-50 text-blue-700 hover:bg-blue-100" : "bg-slate-100 text-slate-400"}`}>
      <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[9px] ${active ? "bg-white/20" : complete ? "bg-blue-100" : "bg-white"}`}>{complete ? <Check size={12} /> : index + 1}</span>
      <span className="hidden sm:inline">{stepNames[index]}</span>
    </button>
  );
}

export function AddCustomerPage() {
  const navigate = useNavigate();
  const { products, modules, submodules, features, plans, catalogLoading, addCustomer } = useSuperAdmin();
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<CustomerDraft>({
    companyName: "",
    contactName: "",
    email: "",
    mobile: "",
    address: "",
    gstNumber: "",
    productId: products[0]?.id ?? "",
    planId: plans[0]?.id ?? "",
    selectedModules: [],
    selectedSubmodules: [],
    selectedFeatures: [],
    billing: "Yearly",
    startDate: new Date().toISOString().slice(0, 10),
    discount: 0,
  });

  useEffect(() => {
    if (!draft.productId && products[0]) {
      setDraft((current) => ({ ...current, productId: products[0].id }));
    }
  }, [products, draft.productId]);

  useEffect(() => {
    const activeFeatureIds = new Set(features.filter((feature) => feature.status === "Active").map((feature) => feature.id));
    setDraft((current) => {
      const selectedFeatures = current.selectedFeatures.filter((featureId) => activeFeatureIds.has(featureId));
      return selectedFeatures.length === current.selectedFeatures.length
        ? current
        : { ...current, selectedFeatures };
    });
  }, [features]);

  const selectedPlan = plans.find((plan) => plan.id === draft.planId);
  const selectedProduct = products.find((product) => product.id === draft.productId);
  const productModules = modules.filter((item) => item.parentProductId === draft.productId);
  const availableSubmodules = submodules.filter((item) => item.parentProductId === draft.productId && draft.selectedModules.includes(item.parentModuleId ?? ""));
  const availableFeatures = features.filter((item) => item.status === "Active" && item.parentProductId === draft.productId && draft.selectedSubmodules.includes(item.parentSubmoduleId ?? ""));
  const selectedFeaturePrice = features.filter((item) => item.status === "Active" && draft.selectedFeatures.includes(item.id)).reduce((total, item) => total + (item.price ?? 0), 0);
  const activeSelectedFeatureCount = draft.selectedFeatures.filter((featureId) => features.some((feature) => feature.id === featureId && feature.status === "Active")).length;
  const basePrice = draft.billing === "Yearly" ? selectedPlan?.yearlyPrice ?? 0 : selectedPlan?.monthlyPrice ?? 0;
  const preDiscountTotal = basePrice + selectedFeaturePrice;
  const totalAmount = Math.max(0, preDiscountTotal * (1 - Math.min(100, Math.max(0, draft.discount)) / 100));

  const patchDraft = (patch: Partial<CustomerDraft>) => setDraft((current) => ({ ...current, ...patch }));
  const toggleSelection = (field: "selectedModules" | "selectedSubmodules" | "selectedFeatures", id: string, values: string[]) => {
    const next = values.includes(id) ? values.filter((value) => value !== id) : [...values, id];
    if (field === "selectedModules") {
      const allowedSubmodules = submodules.filter((item) => next.includes(item.parentModuleId ?? "")).map((item) => item.id);
      const nextSubmodules = draft.selectedSubmodules.filter((value) => allowedSubmodules.includes(value));
      const allowedFeatures = features.filter((item) => item.status === "Active" && nextSubmodules.includes(item.parentSubmoduleId ?? "")).map((item) => item.id);
      patchDraft({ selectedModules: next, selectedSubmodules: nextSubmodules, selectedFeatures: draft.selectedFeatures.filter((value) => allowedFeatures.includes(value)) });
      return;
    }
    if (field === "selectedSubmodules") {
      const allowedFeatures = features.filter((item) => item.status === "Active" && next.includes(item.parentSubmoduleId ?? "")).map((item) => item.id);
      patchDraft({ selectedSubmodules: next, selectedFeatures: draft.selectedFeatures.filter((value) => allowedFeatures.includes(value)) });
      return;
    }
    patchDraft({ selectedFeatures: next });
  };

  const validateStep = () => {
    if (step === 0 && (!draft.companyName.trim() || !draft.contactName.trim() || !draft.productId || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email))) {
      toast.error("Enter the company, contact person, product and a valid email address.");
      return false;
    }
    if (step === 2 && draft.selectedModules.length === 0) {
      toast.error("Select at least one module to continue.");
      return false;
    }
    if (step === 3 && draft.selectedSubmodules.length === 0) {
      toast.error("Select at least one submodule to continue.");
      return false;
    }
    if (step === 5 && !draft.startDate) {
      toast.error("Choose a subscription start date.");
      return false;
    }
    return true;
  };

  const finish = async () => {
    const customerId = `customer-${Date.now()}`;
    const start = new Date(`${draft.startDate}T00:00:00`);
    const expiry = new Date(start);
    if (draft.billing === "Yearly") expiry.setFullYear(expiry.getFullYear() + 1);
    else expiry.setMonth(expiry.getMonth() + 1);
    const selectedConfiguration = modules
      .filter((module) => draft.selectedModules.includes(module.id))
      .map((module) => ({
        moduleId: module.id,
        moduleName: module.name,
        submodules: submodules
          .filter((submodule) => submodule.parentModuleId === module.id && draft.selectedSubmodules.includes(submodule.id))
          .map((submodule) => ({
            submoduleId: submodule.id,
            submoduleName: submodule.name,
            features: features
              .filter((feature) => feature.status === "Active" && feature.parentSubmoduleId === submodule.id && draft.selectedFeatures.includes(feature.id))
              .map((feature) => ({ featureId: feature.id, featureName: feature.name })),
          })),
      }));
    const customer: Customer = {
      id: customerId,
      companyName: draft.companyName.trim(),
      contactName: draft.contactName.trim(),
      email: draft.email.trim(),
      mobile: draft.mobile.trim(),
      address: draft.address.trim(),
      gstNumber: draft.gstNumber.trim(),
      productId: draft.productId,
      productName: selectedProduct?.name ?? "",
      planId: draft.planId,
      plan: selectedPlan?.name ?? "Custom",
      status: "Active",
      registrationDate: new Date().toISOString().slice(0, 10),
      modules: modules.filter((item) => draft.selectedModules.includes(item.id)).map((item) => item.name),
      selectedConfiguration,
    };
    const subscription: Subscription = {
      id: `subscription-${Date.now()}`,
      customerId,
      customerName: customer.companyName,
      plan: customer.plan,
      startDate: draft.startDate,
      expiryDate: expiry.toISOString().slice(0, 10),
      amount: totalAmount,
      status: "Active",
      renewal: "Manual",
      billingCycle: draft.billing,
      discount: draft.discount,
    };
    setSaving(true);
    try {
      await addCustomer(customer, subscription);
      toast.success(`${customer.companyName} has been added.`);
      navigate("/super-admin/customers");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to create customer.");
    } finally {
      setSaving(false);
    }
  };

  const goNext = () => {
    if (!validateStep()) return;
    if (step < stepNames.length - 1) setStep((current) => current + 1);
    else finish();
  };

  return (
    <div>
      <PageHeading eyebrow="Customer onboarding" title="Add a customer" description="Configure a new workspace and its subscription." action={<Link to="/super-admin/customers" className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800"><ArrowLeft size={15} /> Back to customers</Link>} />
      <div className="mb-5 flex gap-2 overflow-x-auto pb-2">
        {stepNames.map((name, index) => <StepPill key={name} index={index} active={step === index} complete={step > index} onClick={() => setStep(index)} />)}
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <Card className="p-5 sm:p-7">
          <div className="mb-6 flex items-start gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600"><span className="text-sm font-bold">{step + 1}</span></span>
            <div><h2 className="text-base font-semibold text-slate-900">{stepNames[step]}</h2><p className="mt-0.5 text-xs text-slate-500">{step === 6 ? "Check the selected configuration before creating the customer." : "Complete this step to continue setting up the workspace."}</p></div>
          </div>

          {step === 0 && <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Company name *"><TextInput value={draft.companyName} onChange={(event) => patchDraft({ companyName: event.target.value })} placeholder="e.g. Northstar Labs" /></Field>
            <Field label="Contact person *"><TextInput value={draft.contactName} onChange={(event) => patchDraft({ contactName: event.target.value })} placeholder="Full name" /></Field>
            <Field label="Email address *"><TextInput type="email" value={draft.email} onChange={(event) => patchDraft({ email: event.target.value })} placeholder="name@company.com" /></Field>
            <Field label="Mobile number"><TextInput type="tel" value={draft.mobile} onChange={(event) => patchDraft({ mobile: event.target.value })} placeholder="+91 98765 43210" /></Field>
            <Field label="Product *"><Select value={draft.productId} onChange={(event) => patchDraft({ productId: event.target.value, selectedModules: [], selectedSubmodules: [], selectedFeatures: [] })} className="w-full"><option value="">Select a product</option>{products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}</Select></Field>
            <Field label="Address" className="sm:col-span-2"><TextInput value={draft.address} onChange={(event) => patchDraft({ address: event.target.value })} placeholder="Business address" /></Field>
            <Field label="GST number"><TextInput value={draft.gstNumber} onChange={(event) => patchDraft({ gstNumber: event.target.value.toUpperCase() })} placeholder="Optional" /></Field>
          </div>}

          {step === 1 && <div className="grid gap-3 sm:grid-cols-2">
            {plans.map((plan) => <button key={plan.id} onClick={() => patchDraft({ planId: plan.id })} className={`rounded-xl border p-4 text-left transition ${draft.planId === plan.id ? "border-blue-500 bg-blue-50/60 ring-2 ring-blue-100" : "border-slate-200 hover:border-blue-200"}`}>
              <div className="flex items-center justify-between"><span className="text-sm font-semibold text-slate-900">{plan.name}</span>{draft.planId === plan.id && <CheckCircle2 size={17} className="text-blue-600" />}</div>
              <p className="mt-1 min-h-8 text-[11px] text-slate-500">{plan.description}</p>
              <p className="mt-3 text-base font-bold text-slate-900">{plan.monthlyPrice ? currency(plan.monthlyPrice) : "Custom"}<span className="text-[10px] font-normal text-slate-500">{plan.monthlyPrice ? " / month" : ""}</span></p>
              <p className="mt-2 text-[10px] text-slate-500">{plan.modules.length} modules · {plan.submodules} submodules · {plan.features} features</p>
            </button>)}
          </div>}

          {step === 2 && <div className="grid gap-3 sm:grid-cols-2">
            {productModules.filter((module) => module.status === "Active").map((module) => {
              const checked = draft.selectedModules.includes(module.id);
              return <button key={module.id} onClick={() => toggleSelection("selectedModules", module.id, draft.selectedModules)} className={`flex items-center gap-3 rounded-xl border p-4 text-left transition ${checked ? "border-blue-500 bg-blue-50/60" : "border-slate-200 hover:border-blue-200"}`}>
                <span className={`flex h-5 w-5 items-center justify-center rounded-md border ${checked ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 bg-white"}`}>{checked && <Check size={13} />}</span>
                <div className="flex-1"><p className="text-xs font-semibold text-slate-800">{module.name}</p><p className="mt-1 text-[10px] text-slate-500">{submodules.filter((item) => item.parentModuleId === module.id).length} submodules</p></div>
                <ChevronRight size={15} className="text-slate-400" />
              </button>;
            })}
          </div>}

          {step === 3 && <div className="space-y-5">
            {modules.filter((module) => draft.selectedModules.includes(module.id)).map((module) => {
              const items = availableSubmodules.filter((item) => item.parentModuleId === module.id);
              return <section key={module.id}><h3 className="mb-2 text-xs font-semibold text-slate-800">{module.name}</h3><div className="grid gap-2 sm:grid-cols-2">
                {items.map((item) => {
                  const checked = draft.selectedSubmodules.includes(item.id);
                  return <button key={item.id} onClick={() => toggleSelection("selectedSubmodules", item.id, draft.selectedSubmodules)} className={`flex items-center gap-3 rounded-lg border px-3 py-3 text-left ${checked ? "border-blue-400 bg-blue-50/60" : "border-slate-200 hover:bg-slate-50"}`}>
                    <span className={`flex h-4 w-4 items-center justify-center rounded border ${checked ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300"}`}>{checked && <Check size={11} />}</span><span className="text-xs font-medium text-slate-700">{item.name}</span>
                  </button>;
                })}
              </div></section>;
            })}
          </div>}

          {step === 4 && <div className="space-y-5">
            {availableSubmodules.filter((item) => draft.selectedSubmodules.includes(item.id)).map((submodule) => {
              const items = features.filter((feature) => feature.parentSubmoduleId === submodule.id && feature.status === "Active");
              return <section key={submodule.id}><h3 className="mb-2 text-xs font-semibold text-slate-800">{submodule.name}</h3><div className="grid gap-2 sm:grid-cols-2">
                {items.length === 0 ? <p className="text-[11px] text-slate-400">No add-on features currently available.</p> : items.map((item) => {
                  const checked = draft.selectedFeatures.includes(item.id);
                  return <button key={item.id} onClick={() => toggleSelection("selectedFeatures", item.id, draft.selectedFeatures)} className={`flex items-center gap-3 rounded-lg border px-3 py-3 text-left ${checked ? "border-blue-400 bg-blue-50/60" : "border-slate-200 hover:bg-slate-50"}`}>
                    <span className={`flex h-4 w-4 items-center justify-center rounded border ${checked ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300"}`}>{checked && <Check size={11} />}</span><span className="flex-1 text-xs font-medium text-slate-700">{item.name}</span>{item.price ? <span className="text-[10px] text-slate-500">+{currency(item.price)}</span> : <span className="text-[10px] text-emerald-600">Included</span>}
                  </button>;
                })}
              </div></section>;
            })}
            {availableFeatures.length === 0 && <div className="rounded-xl bg-slate-50 p-6 text-center text-xs text-slate-500">Choose submodules first to view available features.</div>}
          </div>}

          {step === 5 && <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Billing cycle"><Select value={draft.billing} onChange={(event) => patchDraft({ billing: event.target.value as CustomerDraft["billing"] })} className="w-full"><option>Monthly</option><option>Yearly</option></Select></Field>
            <Field label="Subscription start date"><TextInput type="date" value={draft.startDate} onChange={(event) => patchDraft({ startDate: event.target.value })} /></Field>
            <Field label="Discount (%)"><TextInput type="number" min={0} max={100} value={draft.discount} onChange={(event) => patchDraft({ discount: Number(event.target.value) })} /></Field>
            <div className="rounded-xl bg-blue-50 p-4"><p className="text-[10px] font-medium text-blue-700">Estimated total</p><p className="mt-1 text-lg font-bold text-blue-900">{currency(totalAmount)}</p><p className="mt-1 text-[10px] text-blue-700">{draft.billing} billing · {draft.discount}% discount</p></div>
          </div>}

          {step === 6 && <div className="space-y-4">
            <ReviewGroup title="Customer information" onEdit={() => setStep(0)}><p>{draft.companyName || "Company"} · {draft.contactName || "Contact"}</p><p>{draft.email}{draft.mobile ? ` · ${draft.mobile}` : ""}</p><p>Product: {selectedProduct?.name ?? "Not selected"}</p><p>{draft.address || "No address provided"}</p></ReviewGroup>
            <ReviewGroup title="Plan and access" onEdit={() => setStep(1)}><p>{selectedPlan?.name ?? "Custom"} plan · {draft.selectedModules.length} modules</p><p>{draft.selectedSubmodules.length} submodules · {activeSelectedFeatureCount} add-on features</p><p>{modules.filter((item) => draft.selectedModules.includes(item.id)).map((item) => item.name).join(", ")}</p></ReviewGroup>
            <ReviewGroup title="Subscription" onEdit={() => setStep(5)}><p>{draft.billing} billing · Starts {draft.startDate}</p><p>Discount: {draft.discount}%</p><p className="font-semibold text-slate-800">Total: {currency(totalAmount)}</p></ReviewGroup>
          </div>}

          <div className="mt-8 flex items-center justify-between border-t border-slate-100 pt-5">
            <Button variant="secondary" disabled={step === 0} onClick={() => setStep((current) => Math.max(0, current - 1))}><ArrowLeft size={14} /> Previous</Button>
            <Button disabled={saving || (step === 0 && catalogLoading)} onClick={goNext}>{saving ? "Creating..." : step === stepNames.length - 1 ? "Create customer" : catalogLoading && step === 0 ? "Loading catalogue..." : "Continue"} {step < stepNames.length - 1 && !catalogLoading && <ArrowRight size={14} />}</Button>
          </div>
        </Card>

        <Card className="p-5">
          <h3 className="text-xs font-semibold text-slate-900">Setup progress</h3>
          <p className="mt-1 text-[10px] text-slate-500">Workspace and subscription are stored when created.</p>
          <div className="mt-5 space-y-3">
            {stepNames.map((name, index) => <button key={name} onClick={() => index <= step && setStep(index)} disabled={index > step} className="flex w-full items-center gap-3 text-left disabled:cursor-default">
              <span className={`flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-semibold ${index < step ? "bg-emerald-100 text-emerald-700" : index === step ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-400"}`}>{index < step ? <Check size={13} /> : index + 1}</span>
              <span className={`text-xs ${index === step ? "font-semibold text-blue-700" : index < step ? "text-slate-700" : "text-slate-400"}`}>{name}</span>
            </button>)}
          </div>
          <div className="mt-6 rounded-xl bg-slate-50 p-4">
            <div className="flex items-center justify-between text-[10px]"><span className="text-slate-500">Product</span><span className="font-semibold text-slate-800">{selectedProduct?.name ?? "Not selected"}</span></div>
            <div className="flex items-center justify-between text-[10px]"><span className="text-slate-500">Plan</span><span className="font-semibold text-slate-800">{selectedPlan?.name ?? "Custom"}</span></div>
            <div className="mt-2 flex items-center justify-between text-[10px]"><span className="text-slate-500">Modules</span><span className="font-semibold text-slate-800">{draft.selectedModules.length}</span></div>
            <div className="mt-2 flex items-center justify-between text-[10px]"><span className="text-slate-500">Total</span><span className="font-semibold text-slate-800">{currency(totalAmount)}</span></div>
          </div>
        </Card>
      </div>
    </div>
  );
}

function ReviewGroup({ title, onEdit, children }: { title: string; onEdit: () => void; children: ReactNode }) {
  return <div className="rounded-xl border border-slate-200 p-4"><div className="flex items-center justify-between"><h3 className="text-xs font-semibold text-slate-800">{title}</h3><button onClick={onEdit} className="text-[10px] font-semibold text-blue-600 hover:underline">Edit</button></div><div className="mt-2 space-y-1 text-[11px] text-slate-500">{children}</div></div>;
}
