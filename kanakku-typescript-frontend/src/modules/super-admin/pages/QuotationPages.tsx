import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useSelector } from "react-redux";
import { ArrowLeft, CalendarDays, ChevronDown, ChevronRight, Eye, FileText, Pencil, Plus, Printer, Search, Trash2 } from "lucide-react";
import { Button, Card, Field, Modal, PageHeading, SearchInput, Select, TableEmpty, TextArea, TextInput } from "../components/Shared";
import { defaultPricingRate, type PricingCategory } from "../pricing";
import { listProductMatrixTemplates } from "../services/productMatrixService";
import { useSuperAdmin } from "../useSuperAdmin";
import type { ProductMatrixTemplate } from "../types/productMatrix.types";
import type {
    CatalogItem,
    Customer,
    Plan,
    Product,
    QuotationItemKind,
    QuotationLineItem,
    QuotationStatus,
    SuperAdminQuotation,
} from "../types";
import type { RootState } from "../../../store";

type BillingCycle = SuperAdminQuotation["billingCycle"];
type TaxTreatment = SuperAdminQuotation["taxTreatment"];
type PriceMap = Record<string, { monthly: number; yearly: number }>;

function makeLineItem(
    kind: QuotationItemKind,
    name: string,
    description: string,
    rate: number,
    billingCycle: BillingCycle,
    discount: number,
    catalogItemId?: string,
): QuotationLineItem {
    return {
        id: `line-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        catalogItemId,
        kind,
        name,
        description,
        unit: billingCycle === "Yearly" ? "year" : "month",
        quantity: 1,
        rate,
        discount,
        tax: 18,
    };
}

function configurationDescription(customer: Customer, features: CatalogItem[]) {
    if (!customer.selectedConfiguration?.length) return customer.modules.join(", ") || "No modules selected";
    const activeFeatureIds = new Set(features.filter((feature) => feature.status === "Active").map((feature) => feature.id));
    return customer.selectedConfiguration.map((module) => {
        const submodules = module.submodules.map((submodule) => {
            const featureNames = submodule.features
                .filter((feature) => activeFeatureIds.has(feature.featureId))
                .map((feature) => feature.featureName);
            return featureNames.length ? `${submodule.submoduleName} (${featureNames.join(", ")})` : submodule.submoduleName;
        });
        return `${module.moduleName}: ${submodules.join(", ") || "No submodules selected"}`;
    }).join(" | ");
}

function catalogRate(
    item: CatalogItem,
    category: PricingCategory,
    index: number,
    billingCycle: BillingCycle,
    pricingRates: PriceMap,
) {
    const rate = pricingRates[item.id] ?? defaultPricingRate(category, item, index);
    return billingCycle === "Yearly" ? rate.yearly : rate.monthly;
}

function buildCustomerItems(
    customer: Customer,
    plan: Plan,
    billingCycle: BillingCycle,
    defaultDiscount: number,
    modules: CatalogItem[],
    submodules: CatalogItem[],
    features: CatalogItem[],
    pricingRates: PriceMap,
) {
    const planPrice = billingCycle === "Yearly" ? plan.yearlyPrice : plan.monthlyPrice;
    const items = [makeLineItem("plan", `${plan.name} Plan - ${billingCycle}`, configurationDescription(customer, features), planPrice, billingCycle, defaultDiscount)];
    const configuration = customer.selectedConfiguration ?? [];

    configuration.forEach((selection) => {
        const module = modules.find((item) => item.id === selection.moduleId);
        if (!module || (plan.name !== "Custom" && plan.modules.includes(module.name))) return;
        items.push(makeLineItem(
            "module", module.name, module.description || `${module.name} module`,
            catalogRate(module, "Modules", modules.indexOf(module), billingCycle, pricingRates),
            billingCycle, defaultDiscount, module.id,
        ));
    });

    if (plan.name === "Custom") {
        configuration.forEach((selection) => selection.submodules.forEach((selected) => {
            const item = submodules.find((submodule) => submodule.id === selected.submoduleId);
            if (!item) return;
            items.push(makeLineItem(
                "submodule", item.name, item.description || `${item.name} submodule`,
                catalogRate(item, "Submodules", submodules.indexOf(item), billingCycle, pricingRates),
                billingCycle, defaultDiscount, item.id,
            ));
        }));
    }

    configuration.forEach((selection) => selection.submodules.forEach((submodule) => submodule.features.forEach((selected) => {
        const feature = features.find((item) => item.id === selected.featureId && item.status === "Active");
        if (!feature) return;
        const rate = catalogRate(feature, "Features", features.indexOf(feature), billingCycle, pricingRates);
        items.push(makeLineItem("feature", selected.featureName, feature.description || "Selected customer feature", rate, billingCycle, defaultDiscount, selected.featureId));
    })));
    return items;
}

function totals(items: QuotationLineItem[]) {
    return items.reduce((result, item) => {
        const gross = Math.max(0, item.quantity) * Math.max(0, item.rate);
        const discount = gross * Math.min(100, Math.max(0, item.discount)) / 100;
        const taxable = Math.max(0, gross - discount);
        const tax = taxable * Math.max(0, item.tax) / 100;
        result.subtotal += gross;
        result.discount += discount;
        result.tax += tax;
        result.total += taxable + tax;
        return result;
    }, { subtotal: 0, discount: 0, tax: 0, total: 0 });
}

function formatAmount(amount: number, currencyCode = "INR") {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency: currencyCode, maximumFractionDigits: 2 }).format(amount);
}

function dateLabel(value: string) {
    if (!value) return "—";
    const date = new Date(`${value}T00:00:00`);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function QuotationStatusBadge({ status }: { status: QuotationStatus }) {
    const styles: Record<QuotationStatus, string> = {
        Draft: "bg-slate-100 text-slate-600",
        Sent: "bg-blue-50 text-blue-700",
        Accepted: "bg-emerald-50 text-emerald-700",
        Declined: "bg-rose-50 text-rose-700",
    };
    return <span className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-semibold ${styles[status]}`}>{status}</span>;
}

export function QuotationManagementPage() {
    const { quotations, features, deleteQuotation } = useSuperAdmin();
    const navigate = useNavigate();
    const [query, setQuery] = useState("");
    const [statusFilter, setStatusFilter] = useState("All statuses");
    const [selectedQuotation, setSelectedQuotation] = useState<SuperAdminQuotation | null>(null);
    const activeFeatureIds = useMemo(
        () => new Set(features.filter((feature) => feature.status === "Active").map((feature) => feature.id)),
        [features],
    );
    const visibleItems = (quotation: SuperAdminQuotation) => quotation.items.filter((item) => (
        item.kind !== "feature" || (item.catalogItemId !== undefined && activeFeatureIds.has(item.catalogItemId))
    ));
    const visible = useMemo(() => quotations.filter((quotation) => (
        `${quotation.quotationNumber} ${quotation.customerName} ${quotation.planName}`.toLowerCase().includes(query.toLowerCase())
        && (statusFilter === "All statuses" || quotation.status === statusFilter)
    )), [quotations, query, statusFilter]);
    const counts = {
        Draft: quotations.filter((item) => item.status === "Draft").length,
        Sent: quotations.filter((item) => item.status === "Sent").length,
        Accepted: quotations.filter((item) => item.status === "Accepted").length,
        Declined: quotations.filter((item) => item.status === "Declined").length,
    };

    return (
        <div>
            <PageHeading eyebrow="Customer billing" title="Quotation Management" description="Create and track customer quotations using your Super Admin plans, catalogue and pricing." action={<Button onClick={() => navigate("/super-admin/quotations/new")}><Plus size={15} /> New quotation</Button>} />
            <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
                {Object.entries(counts).map(([label, count]) => <Card key={label} className="flex items-center justify-between p-4"><div><p className="text-[10px] text-slate-500">{label} quotations</p><p className="mt-1 text-xl font-bold text-slate-900">{count}</p></div><FileText size={17} className={label === "Accepted" ? "text-emerald-500" : label === "Declined" ? "text-rose-500" : "text-blue-500"} /></Card>)}
            </div>
            <Card className="overflow-hidden">
                <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="relative w-full sm:max-w-xs"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><SearchInput value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search quotations..." className="w-full pl-9" /></div>
                    <Select aria-label="Filter quotations by status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option>All statuses</option><option>Draft</option><option>Sent</option><option>Accepted</option><option>Declined</option></Select>
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full min-w-[900px] text-left">
                        <thead className="bg-slate-50 text-[10px] font-semibold uppercase tracking-wide text-slate-500">                        <tr><th className="px-5 py-3.5">Quotation</th><th className="px-4 py-3.5">Customer</th><th className="px-4 py-3.5">Product</th><th className="px-4 py-3.5">Plan</th><th className="px-4 py-3.5">Quote date</th><th className="px-4 py-3.5">Expiry date</th><th className="px-4 py-3.5">Amount</th><th className="px-4 py-3.5">Status</th><th className="px-5 py-3.5 text-right">Actions</th></tr></thead>
                        <tbody className="divide-y divide-slate-100">
                            {visible.length === 0 ? <TableEmpty colSpan={9} message="No quotations found. Create a quotation to get started." /> : visible.map((quotation) => (
                                <tr key={quotation.id} className="hover:bg-slate-50/70">
                                    <td className="px-5 py-3.5"><p className="text-xs font-semibold text-slate-800">{quotation.quotationNumber}</p><p className="mt-0.5 text-[10px] text-slate-400">{quotation.billingCycle} billing</p></td>
                                    <td className="px-4 py-3.5"><p className="text-xs font-medium text-slate-700">{quotation.customerName}</p><p className="mt-0.5 text-[10px] text-slate-400">{quotation.customerEmail}</p></td>
                                    <td className="px-4 py-3.5 text-xs font-medium text-slate-700">{quotation.productName ?? "One Stack ERP"}</td>
                                    <td className="px-4 py-3.5 text-xs text-slate-600">{quotation.planName}</td>
                                    <td className="px-4 py-3.5 text-xs text-slate-500">{dateLabel(quotation.quotationDate)}</td>
                                    <td className="px-4 py-3.5 text-xs text-slate-500">{dateLabel(quotation.expiryDate)}</td>
                                    <td className="px-4 py-3.5 text-xs font-semibold text-slate-800">{formatAmount(totals(visibleItems(quotation)).total, quotation.currencyCode)}</td>
                                    <td className="px-4 py-3.5"><QuotationStatusBadge status={quotation.status} /></td>
                                    <td className="px-5 py-3.5"><div className="flex justify-end gap-1">
                                        <Button variant="ghost" aria-label={`View ${quotation.quotationNumber}`} onClick={() => setSelectedQuotation(quotation)}><Eye size={14} /></Button>
                                        <Button variant="ghost" aria-label={`Edit ${quotation.quotationNumber}`} onClick={() => navigate(`/super-admin/quotations/${quotation.id}/edit`)}><Pencil size={14} /></Button>
                                        <Button variant="ghost" aria-label={`Delete ${quotation.quotationNumber}`} onClick={() => {
                                            if (window.confirm(`Delete quotation ${quotation.quotationNumber}?`)) {
                                                deleteQuotation(quotation.id);
                                                toast.success("Quotation deleted.");
                                            }
                                        }}><Trash2 size={14} className="text-rose-500" /></Button>
                                    </div></td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                <div className="border-t border-slate-100 px-5 py-3 text-[10px] text-slate-500">Showing {visible.length} of {quotations.length} quotations</div>
            </Card>
            <Modal open={!!selectedQuotation} onClose={() => setSelectedQuotation(null)} title={selectedQuotation?.quotationNumber ?? "Quotation"} description="Quotation details">
                {selectedQuotation && <QuotationDetails quotation={selectedQuotation} items={visibleItems(selectedQuotation)} />}
            </Modal>
        </div>
    );
}

function QuotationDetails({ quotation, items }: { quotation: SuperAdminQuotation; items: SuperAdminQuotation["items"] }) {
    const amounts = totals(items);
    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-sm font-semibold text-slate-900">{quotation.customerName}</p><p className="mt-1 text-xs text-slate-500">{quotation.customerEmail} · {quotation.customerMobile}</p></div><QuotationStatusBadge status={quotation.status} /></div>
            <div className="grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-4"><Info label="Product" value={quotation.productName ?? "One Stack ERP"} /><Info label="Template" value={quotation.templateName ?? "—"} /><Info label="Plan" value={`${quotation.planName} · ${quotation.billingCycle}`} /><Info label="Quotation date" value={dateLabel(quotation.quotationDate)} /><Info label="Valid until" value={dateLabel(quotation.expiryDate)} /></div>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[500px] text-left text-xs"><thead className="bg-slate-50 text-[10px] uppercase text-slate-500"><tr><th className="px-3 py-2.5">Item</th><th className="px-3 py-2.5">Qty</th><th className="px-3 py-2.5">Rate</th><th className="px-3 py-2.5 text-right">Amount</th></tr></thead>
                    <tbody className="divide-y divide-slate-100">{items.map((item) => <tr key={item.id}><td className="px-3 py-3"><p className="font-medium text-slate-800">{item.name}</p><p className="mt-0.5 text-[10px] text-slate-500">{item.description}</p></td><td className="px-3 py-3 text-slate-600">{item.quantity}</td><td className="px-3 py-3 text-slate-600">{formatAmount(item.rate, quotation.currencyCode)}</td><td className="px-3 py-3 text-right font-medium text-slate-800">{formatAmount(totals([item]).total, quotation.currencyCode)}</td></tr>)}</tbody>
                </table>
            </div>
            <div className="ml-auto max-w-xs space-y-2 border-t border-slate-100 pt-4 text-xs"><AmountRow label="Subtotal" amount={amounts.subtotal} code={quotation.currencyCode} /><AmountRow label="Discount" amount={-amounts.discount} code={quotation.currencyCode} /><AmountRow label="Tax" amount={amounts.tax} code={quotation.currencyCode} /><AmountRow label="Total" amount={amounts.total} code={quotation.currencyCode} strong /></div>
            {quotation.notes && <div className="rounded-xl border border-slate-100 p-3"><p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Notes</p><p className="mt-1 text-xs text-slate-700">{quotation.notes}</p></div>}
        </div>
    );
}

export function QuotationFormPage() {
    const { quotationId } = useParams();
    const navigate = useNavigate();
    const { token } = useSelector((state: RootState) => state.auth);
    const {
        customers, products, plans, modules, submodules, features, catalogLoading, catalogError, pricingRates, pricingSettings, quotations, saveQuotation,
    } = useSuperAdmin();
    const existing = quotations.find((quotation) => quotation.id === quotationId);
    const [draft, setDraft] = useState<SuperAdminQuotation>(() => existing ?? createQuotationDraft(customers, products, plans, modules, submodules, features, pricingRates, pricingSettings.defaultDiscount, quotations));
    const [moduleQuery, setModuleQuery] = useState("");
    const [catalogStatusFilter, setCatalogStatusFilter] = useState("All statuses");
    const [productTemplates, setProductTemplates] = useState<ProductMatrixTemplate[]>([]);
    const [templatesLoading, setTemplatesLoading] = useState(false);
    const [expandedModules, setExpandedModules] = useState<Set<string>>(new Set(["hrms"]));
    const [expandedSubmodules, setExpandedSubmodules] = useState<Set<string>>(new Set(["hrms-0", "hrms-1"]));
    const amountTotals = useMemo(() => totals(draft.items), [draft.items]);
    const currentCustomer = customers.find((customer) => customer.id === draft.customerId);
    const currentPlan = plans.find((plan) => plan.id === draft.planId);
    const currentProduct = products.find((product) => product.id === draft.productId) ?? products[0];
    const selectedProductId = draft.productId ?? currentProduct?.id ?? "";
    const updateDraft = <K extends keyof SuperAdminQuotation>(key: K, value: SuperAdminQuotation[K]) => setDraft((current) => ({ ...current, [key]: value }));

    useEffect(() => {
        let active = true;
        if (!selectedProductId || !token) {
            setProductTemplates([]);
            setTemplatesLoading(false);
            return () => {
                active = false;
            };
        }

        setTemplatesLoading(true);
        void listProductMatrixTemplates(selectedProductId, token)
            .then((templates) => {
                if (!active) return;
                setProductTemplates(templates);
                setDraft((current) => {
                    if (current.productId !== selectedProductId || !current.templateId) return current;
                    const selectedTemplate = templates.find((template) => template.id === current.templateId);
                    return selectedTemplate
                        ? { ...current, templateName: selectedTemplate.templateName }
                        : { ...current, templateId: null, templateName: null };
                });
            })
            .catch((error: unknown) => {
                if (active) {
                    setProductTemplates([]);
                    toast.error(error instanceof Error ? error.message : "Unable to load product templates.");
                }
            })
            .finally(() => {
                if (active) setTemplatesLoading(false);
            });

        return () => {
            active = false;
        };
    }, [selectedProductId, token]);

    useEffect(() => {
        if (catalogLoading || catalogError) return;
        const activeFeatureIds = new Set(features.filter((feature) => feature.status === "Active").map((feature) => feature.id));
        setDraft((current) => {
            const items = current.items.filter((item) => item.kind !== "feature"
                || (item.catalogItemId !== undefined && activeFeatureIds.has(item.catalogItemId)));
            return items.length === current.items.length ? current : { ...current, items };
        });
    }, [catalogError, catalogLoading, features]);

    const selectProduct = (productId: string) => {
        const product = products.find((item) => item.id === productId);
        if (!product) return;
        const allowedModuleIds = modules.filter((item) => item.parentProductId === product.id).map((item) => item.id);
        const allowedSubmoduleIds = submodules.filter((item) => item.parentProductId === product.id).map((item) => item.id);
        setDraft((current) => ({
            ...current,
            productId: product.id,
            productName: product.name,
            templateId: null,
            templateName: null,
            items: current.items.filter((item) => item.kind === "plan"
                || (item.kind === "module" && allowedModuleIds.includes(item.catalogItemId ?? ""))
                || (item.kind === "submodule" && allowedSubmoduleIds.includes(item.catalogItemId ?? ""))
                || (item.kind === "feature" && features.some((feature) => feature.id === item.catalogItemId && feature.parentProductId === product.id))),
        }));
    };

    const selectTemplate = (templateId: string) => {
        const template = productTemplates.find((item) => item.id === templateId);
        if (!template) {
            setDraft((current) => ({ ...current, templateId: null, templateName: null }));
            return;
        }

        const selectedFeatures = template.modules.flatMap((module) =>
            module.subModules.flatMap((submodule) =>
                submodule.features
                    .filter((feature) => feature.selected && features.some((item) => item.id === feature.id && item.status === "Active"))
                    .map((feature) => ({ ...feature, moduleName: module.name, submoduleName: submodule.name }))
            )
        );
        if (!selectedFeatures.length) {
            toast.error("This template has no selected features to add to the quotation.");
            return;
        }

        const unavailableFeature = selectedFeatures.find((selected) =>
            !features.some((feature) => feature.id === selected.id && feature.parentProductId === selectedProductId && feature.status === "Active")
        );
        if (unavailableFeature) {
            toast.error(`Template feature "${unavailableFeature.name}" is no longer available for this product.`);
            return;
        }

        const subtotal = selectedFeatures.reduce((sum, feature) => sum + Number(feature.price), 0);
        const templateDiscount = template.discountType === "percentage"
            ? Number(template.discountValue)
            : subtotal > 0
                ? Math.min(subtotal, Number(template.discountAmount)) / subtotal * 100
                : 0;
        const selectedModuleIds = new Set<string>();
        const selectedSubmoduleIds = new Set<string>();
        template.modules.forEach((module) => module.subModules.forEach((submodule) => {
            if (submodule.features.some((feature) => feature.selected)) {
                selectedModuleIds.add(module.id);
                selectedSubmoduleIds.add(submodule.id);
            }
        }));
        setExpandedModules(selectedModuleIds);
        setExpandedSubmodules(selectedSubmoduleIds);

        setDraft((current) => ({
            ...current,
            templateId: template.id,
            templateName: template.templateName,
            items: [
                ...current.items.filter((item) => item.kind === "plan"),
                ...selectedFeatures.map((selected) => {
                    const catalogFeature = features.find((feature) => feature.id === selected.id);
                    const line = makeLineItem(
                        "feature",
                        selected.name,
                        `${selected.moduleName} · ${selected.submoduleName}${catalogFeature?.description ? ` · ${catalogFeature.description}` : ""}`,
                        Number(selected.price),
                        current.billingCycle,
                        templateDiscount,
                        selected.id,
                    );
                    if (current.taxTreatment !== "Standard") line.tax = 0;
                    return line;
                }),
            ],
        }));
    };

    const selectCustomer = (customerId: string) => {
        const customer = customers.find((item) => item.id === customerId);
        if (!customer) return;
        const plan = plans.find((item) => item.name === customer.plan) ?? plans[0];
        if (!plan) return;
        setDraft((current) => ({
            ...current,
            customerId: customer.id,
            customerName: customer.companyName,
            customerEmail: customer.email,
            customerMobile: customer.mobile,
            planId: plan.id,
            planName: plan.name,
            items: buildCustomerItems(customer, plan, current.billingCycle, pricingSettings.defaultDiscount, modules, submodules, features, pricingRates),
        }));
    };

    const selectPlan = (planId: string) => {
        const plan = plans.find((item) => item.id === planId);
        if (!plan) return;
        setDraft((current) => ({
            ...current,
            planId: plan.id,
            planName: plan.name,
            items: currentCustomer ? buildCustomerItems(currentCustomer, plan, current.billingCycle, pricingSettings.defaultDiscount, modules, submodules, features, pricingRates) : current.items,
        }));
    };

    const changeBillingCycle = (billingCycle: BillingCycle) => {
        setDraft((current) => ({
            ...current,
            billingCycle,
            items: current.items.map((item) => {
                const unit = billingCycle === "Yearly" ? "year" : "month";
                if (item.kind === "plan") {
                    const plan = plans.find((entry) => entry.id === current.planId);
                    return { ...item, unit, rate: plan ? billingCycle === "Yearly" ? plan.yearlyPrice : plan.monthlyPrice : item.rate };
                }
                if (!item.catalogItemId) return { ...item, unit };
                const catalogItem = [...modules, ...submodules, ...features].find((entry) => entry.id === item.catalogItemId);
                if (!catalogItem) return { ...item, unit };
                const templateFeature = current.templateId
                    ? productTemplates
                        .find((template) => template.id === current.templateId)
                        ?.modules.flatMap((module) => module.subModules.flatMap((submodule) => submodule.features))
                        .find((feature) => feature.id === item.catalogItemId && feature.selected)
                    : undefined;
                if (templateFeature) return { ...item, unit, rate: Number(templateFeature.price) };
                const category: PricingCategory = item.kind === "module" ? "Modules" : item.kind === "submodule" ? "Submodules" : "Features";
                const collection = item.kind === "module" ? modules : item.kind === "submodule" ? submodules : features;
                return { ...item, unit, rate: catalogRate(catalogItem, category, collection.indexOf(catalogItem), billingCycle, pricingRates) };
            }),
        }));
    };

    const toggleCatalogLine = (kind: QuotationItemKind, item: CatalogItem, rate: number) => {
        setDraft((current) => {
            const relatedSubmoduleIds = kind === "module"
                ? submodules.filter((submodule) => submodule.parentModuleId === item.id).map((submodule) => submodule.id)
                : kind === "submodule" ? [item.id] : [];
            const relatedFeatureIds = kind === "feature"
                ? [item.id]
                : features.filter((feature) => feature.status === "Active" && (kind === "module"
                    ? relatedSubmoduleIds.includes(feature.parentSubmoduleId ?? "")
                    : feature.parentSubmoduleId === item.id)).map((feature) => feature.id);
            const exists = current.items.some((line) => (
                (line.kind === kind && line.catalogItemId === item.id)
                || (kind === "module" && line.kind === "submodule" && relatedSubmoduleIds.includes(line.catalogItemId ?? ""))
                || (kind !== "feature" && line.kind === "feature" && relatedFeatureIds.includes(line.catalogItemId ?? ""))
            ));
            if (exists) {
                return {
                    ...current,
                    items: current.items.filter((line) => !(
                        (line.kind === kind && line.catalogItemId === item.id)
                        || (kind === "module" && line.kind === "submodule" && relatedSubmoduleIds.includes(line.catalogItemId ?? ""))
                        || (kind !== "feature" && line.kind === "feature" && relatedFeatureIds.includes(line.catalogItemId ?? ""))
                    )),
                };
            }
            const line = makeLineItem(kind, item.name, item.description, rate, current.billingCycle, pricingSettings.defaultDiscount, item.id);
            if (current.taxTreatment !== "Standard") line.tax = 0;
            return { ...current, items: [...current.items, line] };
        });
    };

    const toggleSet = (set: Set<string>, id: string, update: (value: Set<string>) => void) => {
        const next = new Set(set);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        update(next);
    };

    const save = (status: QuotationStatus) => {
        if (!currentCustomer || !currentPlan) {
            toast.error("Choose a customer and plan before saving.");
            return;
        }
        if (draft.items.length === 0) {
            toast.error("Add at least one item before saving the quotation.");
            return;
        }
        if (!draft.quotationDate || !draft.expiryDate) {
            toast.error("Quotation and expiry dates are required.");
            return;
        }
        if (draft.expiryDate < draft.quotationDate) {
            toast.error("Expiry date cannot be before the quotation date.");
            return;
        }
        saveQuotation({
            ...draft,
            productId: draft.productId ?? currentProduct?.id,
            productName: draft.productName ?? currentProduct?.name,
            customerName: currentCustomer.companyName,
            customerEmail: currentCustomer.email,
            customerMobile: currentCustomer.mobile,
            planName: currentPlan.name,
            status,
            createdAt: existing?.createdAt ?? new Date().toISOString(),
        });
        toast.success(status === "Sent" ? "Quotation saved and marked as sent." : "Quotation saved as draft.");
        navigate("/super-admin/quotations");
    };

    if (quotationId && !existing) {
        return <PageHeading eyebrow="Customer billing" title="Quotation not found" description="This quotation may have been deleted or is not available in the current mock data." action={<Button variant="secondary" onClick={() => navigate("/super-admin/quotations")}><ArrowLeft size={15} /> Back to quotations</Button>} />;
    }

    return (
        <div>
            <PageHeading eyebrow="Customer billing" title={existing ? `Edit ${existing.quotationNumber}` : "Create Quotation"} description="Prepare a customer quote using the live Super Admin customer, plan, module and pricing data." action={<Link to="/super-admin/quotations"><Button variant="secondary"><ArrowLeft size={15} /> Back to quotations</Button></Link>} />
            <Card className="overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/60 px-5 py-4 sm:px-7">
                    <div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600"><FileText size={19} /></span><div><h2 className="text-sm font-semibold text-slate-900">{draft.quotationNumber}</h2><p className="mt-0.5 text-[10px] text-slate-500">Prepared by {draft.salesPerson || "Platform Admin"}</p></div></div>
                    <QuotationStatusBadge status={draft.status} />
                </div>
                <div className="space-y-7 p-5 sm:p-7">
                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                        <Field label="Customer"><Select value={draft.customerId} onChange={(event) => selectCustomer(event.target.value)} className="w-full">{customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.companyName} — {customer.contactName}</option>)}</Select></Field>
                        <Field label="Product"><Select value={draft.productId ?? products[0]?.id ?? ""} onChange={(event) => selectProduct(event.target.value)} className="w-full">{products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}</Select></Field>
                        <Field label="Product Matrix Template"><Select value={draft.templateId ?? ""} disabled={templatesLoading} onChange={(event) => selectTemplate(event.target.value)} className="w-full"><option value="">{templatesLoading ? "Loading templates..." : "No template"}</option>{productTemplates.map((template) => <option key={template.id} value={template.id}>{template.templateName}</option>)}</Select>{draft.templateId && productTemplates.find((template) => template.id === draft.templateId)?.templateDescription && <p className="mt-1 text-[10px] leading-4 text-slate-500">{productTemplates.find((template) => template.id === draft.templateId)?.templateDescription}</p>}</Field>
                        <Field label="Plan"><Select value={draft.planId} onChange={(event) => selectPlan(event.target.value)} className="w-full">{plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name} · {plan.status}</option>)}</Select></Field>
                        <Field label="Billing cycle"><Select value={draft.billingCycle} onChange={(event) => changeBillingCycle(event.target.value as BillingCycle)} className="w-full"><option>Monthly</option><option>Yearly</option></Select></Field>
                        <Field label="Quotation date"><div className="relative"><CalendarDays size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><TextInput type="date" value={draft.quotationDate} onChange={(event) => updateDraft("quotationDate", event.target.value)} className="pl-9" /></div></Field>
                        <Field label="Expiry date"><div className="relative"><CalendarDays size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><TextInput type="date" value={draft.expiryDate} onChange={(event) => updateDraft("expiryDate", event.target.value)} className="pl-9" /></div></Field>
                        <Field label="Sales person"><TextInput value={draft.salesPerson} onChange={(event) => updateDraft("salesPerson", event.target.value)} placeholder="Sales person" /></Field>
                    </div>

                    <div className="grid gap-4 md:grid-cols-2">
                        <div className="rounded-xl border border-slate-200 p-4"><p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">Quotation from</p><p className="mt-3 text-sm font-semibold text-slate-900">Kanakku</p><p className="mt-1 text-xs leading-5 text-slate-500">Super Admin · SaaS Subscription Services<br />India · Billing currency: INR</p></div>
                        <div className="rounded-xl border border-slate-200 p-4"><p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">Quotation for</p><p className="mt-3 text-sm font-semibold text-slate-900">{currentCustomer?.companyName ?? "Select a customer"}</p><p className="mt-1 text-xs leading-5 text-slate-500">{currentCustomer?.contactName}<br />{currentCustomer?.email} · {currentCustomer?.mobile}</p>{currentCustomer?.address && <p className="mt-1 text-xs text-slate-500">{currentCustomer.address}</p>}{currentCustomer?.gstNumber && <p className="mt-1 text-xs text-slate-500">GSTIN: {currentCustomer.gstNumber}</p>}</div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                        <Field label="Tax treatment"><Select value={draft.taxTreatment} onChange={(event) => {
                            const taxTreatment = event.target.value as TaxTreatment;
                            setDraft((current) => ({ ...current, taxTreatment, items: current.items.map((item) => ({ ...item, tax: taxTreatment === "Standard" ? 18 : 0 })) }));
                        }} className="w-full"><option>Standard</option><option>Zero-rated</option><option>Exempt</option><option>Reverse Charge</option><option>Out of scope</option></Select></Field>
                        <div className="flex items-end rounded-xl bg-blue-50/60 px-4 py-3 text-xs leading-5 text-blue-800">Customer configuration is used to prefill this quote. Custom-plan rates and additional feature charges come from Pricing Management.</div>
                    </div>

                    <div>
                        <div className="mb-4 rounded-2xl border border-slate-200 bg-gradient-to-r from-white to-blue-50/60 p-5">
                            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                                <div className="flex items-center gap-4"><span className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-600 text-white"><Plus size={22} /></span><div><p className="text-[10px] font-bold uppercase tracking-[0.14em] text-blue-600">Product</p><p className="mt-1 text-lg font-bold text-slate-950">{currentProduct?.name ?? draft.productName ?? "Selected Product"}</p><p className="mt-0.5 text-xs text-slate-500">{currentProduct?.description ?? "Selected product configuration"}</p></div></div>
                                <div className="border-t border-slate-200 pt-3 text-right sm:border-l sm:border-t-0 sm:pl-6 sm:pt-0"><p className="text-xs font-semibold text-slate-800">Total Selected Price</p><p className="mt-1 text-2xl font-bold text-blue-700">{formatAmount(draft.items.filter((item) => item.kind !== "plan").reduce((sum, item) => sum + (item.quantity * item.rate), 0))}</p></div>
                            </div>
                        </div>
                        <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"><h3 className="text-sm font-bold text-slate-900">Modules</h3><div className="flex gap-2"><div className="relative"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><SearchInput value={moduleQuery} onChange={(event) => setModuleQuery(event.target.value)} placeholder="Search modules..." className="w-44 pl-8" /></div><Select aria-label="Filter modules" value={catalogStatusFilter} onChange={(event) => setCatalogStatusFilter(event.target.value)}><option>All statuses</option><option>Active</option><option>Inactive</option></Select></div></div>
                        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                            {modules.filter((item) => item.parentProductId === (draft.productId ?? products[0]?.id) && (catalogStatusFilter === "All statuses" || item.status === catalogStatusFilter) && `${item.name} ${item.description}`.toLowerCase().includes(moduleQuery.toLowerCase())).map((module) => {
                                const moduleSubmodules = submodules.filter((item) => item.parentModuleId === module.id);
                                const moduleFeatureIds = features.filter((feature) => feature.status === "Active" && moduleSubmodules.some((submodule) => submodule.id === feature.parentSubmoduleId)).map((feature) => feature.id);
                                const moduleSelected = draft.items.some((line) => (
                                    (line.kind === "module" && line.catalogItemId === module.id)
                                    || (line.kind === "submodule" && moduleSubmodules.some((submodule) => submodule.id === line.catalogItemId))
                                    || (line.kind === "feature" && moduleFeatureIds.includes(line.catalogItemId ?? ""))
                                ));
                                const moduleRate = catalogRate(module, "Modules", modules.indexOf(module), draft.billingCycle, pricingRates);
                                const moduleExpanded = expandedModules.has(module.id);
                                return (
                                    <Card key={module.id} className={`overflow-hidden p-0 ${moduleSelected ? "border-blue-400" : ""}`}>
                                        <div className="p-4">
                                            <div className="flex items-start gap-3"><input type="checkbox" checked={moduleSelected} onChange={() => toggleCatalogLine("module", module, moduleRate)} className="mt-1 h-4 w-4 rounded border-slate-300 accent-blue-600" aria-label={`Select ${module.name}`} /><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600"><FileText size={16} /></span><div className="min-w-0 flex-1"><div className="flex items-start justify-between gap-2"><div><p className="text-sm font-bold text-slate-900">{module.name}</p><p className="mt-1 text-[10px] leading-4 text-slate-500">{module.description}</p></div><button type="button" onClick={() => toggleSet(expandedModules, module.id, setExpandedModules)} className="text-slate-500">{moduleExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</button></div><p className="mt-2 text-xs font-bold text-slate-800">{formatAmount(moduleRate)}<span className="font-normal text-slate-500"> / year</span></p></div></div>
                                        </div>
                                        {moduleExpanded && <div className="border-t border-slate-100 px-3 pb-3 pt-2">
                                            <p className="mb-2 text-[10px] font-semibold text-slate-600">Submodules ({moduleSubmodules.filter((sub) => draft.items.some((line) => (line.kind === "submodule" && line.catalogItemId === sub.id) || (line.kind === "feature" && features.some((feature) => feature.status === "Active" && feature.parentSubmoduleId === sub.id && feature.id === line.catalogItemId)))).length} selected)</p>
                                            {moduleSubmodules.map((submodule) => {
                                                const subFeatures = features.filter((feature) => feature.status === "Active" && feature.parentSubmoduleId === submodule.id);
                                                const subSelected = draft.items.some((line) => (
                                                    (line.kind === "submodule" && line.catalogItemId === submodule.id)
                                                    || (line.kind === "feature" && subFeatures.some((feature) => feature.id === line.catalogItemId))
                                                ));
                                                const subRate = catalogRate(submodule, "Submodules", submodules.indexOf(submodule), draft.billingCycle, pricingRates);
                                                const subExpanded = expandedSubmodules.has(submodule.id);
                                                return <div key={submodule.id} className="mb-2"><div className="flex items-start gap-2 rounded-lg px-1 py-2"><input type="checkbox" checked={subSelected} onChange={() => toggleCatalogLine("submodule", submodule, subRate)} className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-blue-600" /><span className="flex h-6 w-6 items-center justify-center rounded bg-slate-100 text-slate-500"><CalendarDays size={12} /></span><div className="min-w-0 flex-1"><div className="flex items-center justify-between"><p className="text-xs font-semibold text-slate-800">{submodule.name}</p><button type="button" onClick={() => toggleSet(expandedSubmodules, submodule.id, setExpandedSubmodules)} className="text-slate-400">{subExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</button></div><p className="mt-1 text-[10px] font-bold text-slate-700">{formatAmount(subRate)}<span className="font-normal text-slate-500"> / year</span></p></div></div>
                                                    {subExpanded && <div className="ml-7 border-l border-slate-100 pl-2"><p className="px-2 py-1 text-[9px] font-semibold text-slate-500">Features ({subFeatures.filter((feature) => draft.items.some((line) => line.kind === "feature" && line.catalogItemId === feature.id)).length} selected)</p>{subFeatures.map((feature) => {
                                                        const featureLine = draft.items.find((line) => line.kind === "feature" && line.catalogItemId === feature.id);
                                                        const featureSelected = Boolean(featureLine);
                                                        let featureRate = featureLine?.rate ?? catalogRate(feature, "Features", features.indexOf(feature), draft.billingCycle, pricingRates);
                                                        if (!pricingRates[feature.id] && featureRate === 0) featureRate = draft.billingCycle === "Yearly" ? pricingSettings.additionalFeatureCharge * 10 : pricingSettings.additionalFeatureCharge;
                                                        return <label key={feature.id} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 hover:bg-slate-50"><input type="checkbox" checked={featureSelected} onChange={() => toggleCatalogLine("feature", feature, featureRate)} className="h-3.5 w-3.5 rounded border-slate-300 accent-blue-600" /><span className="min-w-0 flex-1 truncate text-[10px] text-slate-700">{feature.name}</span><span className="text-[9px] font-semibold text-slate-700">{formatAmount(featureRate)} / year</span></label>;
                                                    })}</div>}
                                                </div>;
                                            })}
                                            {moduleSubmodules.length === 0 && <button type="button" className="w-full rounded-lg border border-dashed border-blue-200 py-3 text-xs font-semibold text-blue-600">+ Add submodules</button>}
                                        </div>}
                                    </Card>
                                );
                            })}
                        </div>
                        {modules.filter((item) => item.parentProductId === (draft.productId ?? products[0]?.id) && (catalogStatusFilter === "All statuses" || item.status === catalogStatusFilter) && `${item.name} ${item.description}`.toLowerCase().includes(moduleQuery.toLowerCase())).length === 0 && <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center text-xs text-slate-400">No modules found</div>}
                    </div>

                    <div className="grid gap-5 lg:grid-cols-[1fr_320px]"><Field label="Notes / terms"><TextArea value={draft.notes} onChange={(event) => updateDraft("notes", event.target.value)} placeholder="Add payment terms, validity or notes for the customer..." /></Field>
                        <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4"><AmountRow label="Subtotal" amount={amountTotals.subtotal} /><AmountRow label="Discount" amount={-amountTotals.discount} /><AmountRow label="Tax" amount={amountTotals.tax} /><div className="my-3 border-t border-slate-200" /><AmountRow label="Total" amount={amountTotals.total} strong /><p className="mt-2 text-right text-[10px] text-slate-400">Prices in Indian Rupees (INR)</p></div>
                    </div>
                    <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-5 sm:flex-row sm:justify-between"><Button variant="secondary" onClick={() => window.print()}><Printer size={14} /> Print</Button><div className="flex flex-col gap-2 sm:flex-row"><Button variant="secondary" onClick={() => save("Draft")}>Save as draft</Button><Button onClick={() => save("Sent")}>Save &amp; mark sent</Button></div></div>
                </div>
            </Card>
        </div>
    );
}

function createQuotationDraft(
    customers: Customer[],
    products: Product[],
    plans: Plan[],
    modules: CatalogItem[],
    submodules: CatalogItem[],
    features: CatalogItem[],
    pricingRates: PriceMap,
    defaultDiscount: number,
    existingQuotes: SuperAdminQuotation[],
): SuperAdminQuotation {
    const customer = customers[0];
    const plan = plans.find((item) => item.name === customer?.plan) ?? plans[0];
    const product = products[0];
    const today = new Date();
    const expiry = new Date(today);
    expiry.setDate(expiry.getDate() + 30);
    const dateString = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    const lastQuoteNumber = existingQuotes.reduce((maximum, quotation) => {
        const number = Number(quotation.quotationNumber.match(/(\d+)$/)?.[1] ?? 0);
        return Math.max(maximum, number);
    }, 0);
    return {
        id: `quote-${lastQuoteNumber + 1}`,
        quotationNumber: `SA-QT-${String(lastQuoteNumber + 1).padStart(6, "0")}`,
        productId: product?.id,
        productName: product?.name,
        templateId: null,
        templateName: null,
        customerId: customer?.id ?? "",
        customerName: customer?.companyName ?? "",
        customerEmail: customer?.email ?? "",
        customerMobile: customer?.mobile ?? "",
        planId: plan?.id ?? "",
        planName: plan?.name ?? "",
        billingCycle: "Yearly",
        quotationDate: dateString(today),
        expiryDate: dateString(expiry),
        salesPerson: "Platform Admin",
        currencyCode: "INR",
        taxTreatment: "Standard",
        status: "Draft",
        items: customer && plan ? buildCustomerItems(customer, plan, "Yearly", defaultDiscount, modules, submodules, features, pricingRates) : [],
        notes: "",
        createdAt: today.toISOString(),
    };
}

function Info({ label, value }: { label: string; value: string }) {
    return <div><p className="text-[10px] text-slate-500">{label}</p><p className="mt-1 text-xs font-medium text-slate-800">{value}</p></div>;
}

function AmountRow({ label, amount, code = "INR", strong = false }: { label: string; amount: number; code?: string; strong?: boolean }) {
    return <div className={`flex items-center justify-between py-1.5 ${strong ? "text-sm font-bold text-slate-900" : "text-xs text-slate-500"}`}><span>{label}</span><span className={amount < 0 ? "text-rose-600" : ""}>{formatAmount(amount, code)}</span></div>;
}