import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft, Boxes, Building2, ChevronRight, ClipboardList, Package, Pencil, Plus, Search, Sparkles,
  Trash2, Users, BriefcaseBusiness,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Button, Card, Field, Modal, PageHeading, SearchInput, Select, TableEmpty, TextArea, TextInput } from "../components/Shared";
import { StatusToggle } from "../components/StatusToggle";
import { useSuperAdmin } from "../useSuperAdmin";
import type { CatalogItem, CatalogKind, Product, RecordStatus } from "../types";

const iconByName: Record<string, LucideIcon> = { Users, BriefcaseBusiness, Boxes, Building2, Package, Sparkles };
const kindText: Record<CatalogKind, { title: string; singular: string; description: string }> = {
  module: { title: "Module Master", singular: "module", description: "Create and organize the products available across your platform." },
  submodule: { title: "Submodule Master", singular: "submodule", description: "Manage the submodules available inside each product module." },
  feature: { title: "Feature Master", singular: "feature", description: "Configure optional features and their add-on pricing." },
};

function getParentModuleId(item: CatalogItem, submodules: CatalogItem[]): string | undefined {
  return item.parentModuleId
    ?? submodules.find((submodule) => submodule.id === item.parentSubmoduleId)?.parentModuleId;
}

function CatalogManager({ kind }: { kind: CatalogKind }) {
  const { products, modules, submodules, features, saveCatalogItem, deleteCatalogItem } = useSuperAdmin();
  const [searchParams] = useSearchParams();
  const rows = kind === "module" ? modules : kind === "submodule" ? submodules : features;
  const config = kindText[kind];
  const initialProductId = searchParams.get("productId") ?? "";
  const initialModuleId = searchParams.get("moduleId") ?? "";
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All statuses");
  const [productFilter, setProductFilter] = useState(initialProductId || "All products");
  const [moduleFilter, setModuleFilter] = useState(initialModuleId || "All modules");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [draft, setDraft] = useState<CatalogItem | null>(null);

  const visibleRows = useMemo(() => rows.filter((item) => {
    const matchesText = `${item.name} ${item.code} ${item.description}`.toLowerCase().includes(query.toLowerCase());
    const matchesStatus = statusFilter === "All statuses" || item.status === statusFilter;
    const matchesProduct = productFilter === "All products" || item.parentProductId === productFilter;
    const matchesModule = moduleFilter === "All modules" || getParentModuleId(item, submodules) === moduleFilter || (kind === "module" && item.id === moduleFilter);
    return matchesText && matchesStatus && matchesProduct && matchesModule;
  }), [rows, query, statusFilter, productFilter, moduleFilter, kind, submodules]);

  const newItem = (): CatalogItem => {
    const parentProductId = products[0]?.id ?? "";
    const parentModule = modules.find((item) => item.parentProductId === parentProductId);
    const parentSubmodule = submodules.find((item) => item.parentModuleId === parentModule?.id);
    return {
      id: "",
      name: "",
      code: "",
      description: "",
      icon: kind === "module" ? "Boxes" : kind === "feature" ? "Sparkles" : "Package",
      displayOrder: rows.length + 1,
      status: "Active",
      parentProductId,
      ...(kind !== "module" ? { parentModuleId: parentModule?.id ?? "" } : {}),
      ...(kind === "feature" ? { parentSubmoduleId: parentSubmodule?.id ?? "", price: 0 } : {}),
    };
  };

  const openNew = () => {
    setDraft(newItem());
    setDialogOpen(true);
  };

  const openEdit = (item: CatalogItem) => {
    setDraft({ ...item, ...(kind === "feature" ? { parentModuleId: getParentModuleId(item, submodules) ?? "" } : {}) });
    setDialogOpen(true);
  };

  const save = async () => {
    if (!draft?.name.trim() || !draft.code.trim()) {
      toast.error("Name and code are required.");
      return;
    }
    if (!draft.parentProductId) {
      toast.error("Select a parent product.");
      return;
    }
    if (kind !== "module" && !draft.parentModuleId) {
      toast.error("Select a parent module.");
      return;
    }
    if (kind === "feature" && !draft.parentSubmoduleId) {
      toast.error("Select a parent submodule.");
      return;
    }
    try {
      await saveCatalogItem(kind, { ...draft, name: draft.name.trim(), code: draft.code.trim() });
      setDialogOpen(false);
      toast.success(`${config.singular[0].toUpperCase()}${config.singular.slice(1)} saved.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : `Unable to save ${config.singular}.`);
    }
  };

  const handleDelete = async (item: CatalogItem) => {
    if (window.confirm(`Delete "${item.name}"?`)) {
      try {
        await deleteCatalogItem(kind, item.id);
        toast.success(`${config.singular[0].toUpperCase()}${config.singular.slice(1)} deleted.`);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : `Unable to delete ${config.singular}.`);
      }
    }
  };

  const parentModuleName = (id?: string) => modules.find((module) => module.id === id)?.name ?? "—";
  const parentSubmoduleName = (id?: string) => submodules.find((submodule) => submodule.id === id)?.name ?? "—";
  const parentProductName = (id?: string) => products.find((product) => product.id === id)?.name ?? "—";
  const availableModules = modules.filter((item) => item.parentProductId === draft?.parentProductId);
  const availableSubmodules = submodules.filter((item) => item.parentModuleId === draft?.parentModuleId);
  const contextProduct = products.find((item) => item.id === initialProductId);
  const pageAction = <Button onClick={openNew}><Plus size={15} /> Add {config.singular}</Button>;
  const contextCatalogTotal = (kind === "feature" || kind === "submodule") && initialProductId
    ? rows
      .filter((item) => item.parentProductId === initialProductId)
      .reduce((total, item) => total + (item.monthlyPrice ?? item.price ?? 0), 0)
    : 0;

  useEffect(() => {
    setProductFilter(initialProductId || "All products");
    setModuleFilter(initialModuleId || "All modules");
    if (initialProductId || initialModuleId) {
      const focusedElement = document.activeElement;
      if (focusedElement instanceof HTMLSelectElement) focusedElement.blur();
    }
  }, [initialProductId, initialModuleId]);

  const toggleCatalogStatus = (item: CatalogItem, status: RecordStatus) => (
    saveCatalogItem(kind, { ...item, status }).then(() => undefined)
  );

  return (
    <div>
      <PageHeading
        eyebrow="Product catalogue"
        title={config.title}
        description={contextProduct ? `${config.description} Showing items for ${contextProduct.name}.` : config.description}
        action={pageAction}
      />
      {(kind === "feature" || kind === "submodule") && contextProduct && (
        <Card className="mb-4 flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-blue-600">Product</p>
            <h2 className="mt-1 text-2xl font-bold text-slate-950">{contextProduct.name}</h2>
            <p className="mt-1 text-xs text-slate-500">{contextProduct.description || `Product ${kind} catalogue`}</p>
          </div>
          <div className="min-w-40 text-right">
            <p className="text-xs font-medium text-slate-500">Total {kind} price</p>
            <p className="mt-1 text-2xl font-bold text-blue-700">{formatCurrency(contextCatalogTotal)}</p>
          </div>
        </Card>
      )}
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-xs">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <SearchInput value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`Search ${config.singular}s...`} className="w-full pl-9" />
          </div>
          <div className="flex gap-2">
            <Select value={productFilter} onChange={(event) => setProductFilter(event.target.value)} aria-label="Filter by product" className="flex-1 sm:w-44">
              <option>All products</option>
              {products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
            </Select>
            {kind !== "module" && (
              <Select value={moduleFilter} onChange={(event) => setModuleFilter(event.target.value)} aria-label="Filter by module" className="flex-1 sm:w-44">
                <option>All modules</option>
                {modules.map((module) => <option key={module.id} value={module.id}>{module.name}</option>)}
              </Select>
            )}
            <Select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter by status" className="flex-1 sm:w-36">
              <option>All statuses</option>
              <option>Active</option>
              <option>Inactive</option>
            </Select>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left">
            <thead className="bg-slate-50 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3.5">{config.singular}</th>
                <th className="px-4 py-3.5">Product</th>
                {kind !== "module" && <th className="px-4 py-3.5">Parent module</th>}
                {kind === "feature" && <th className="px-4 py-3.5">Submodule</th>}
                {kind === "feature" && <th className="px-4 py-3.5">Price</th>}
                <th className="px-4 py-3.5">Order</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleRows.length === 0 ? <TableEmpty colSpan={kind === "module" ? 5 : kind === "feature" ? 8 : 6} /> : visibleRows.map((item) => {
                const Icon = iconByName[item.icon] ?? Boxes;
                return (
                  <tr key={item.id} className="transition hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600"><Icon size={17} /></span>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-800">{item.name}</p>
                          <p className="mt-0.5 truncate text-[10px] text-slate-400">{item.code} · {item.description}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600">{parentProductName(item.parentProductId)}</td>
                    {kind !== "module" && <td className="px-4 py-3.5 text-xs text-slate-600">{parentModuleName(getParentModuleId(item, submodules))}</td>}
                    {kind === "feature" && <td className="px-4 py-3.5 text-xs text-slate-600">{parentSubmoduleName(item.parentSubmoduleId)}</td>}
                    {kind === "feature" && <td className="px-4 py-3.5 text-xs font-medium text-slate-700">₹{item.price ?? 0}</td>}
                    <td className="px-4 py-3.5 text-xs text-slate-500">{item.displayOrder}</td>
                    <td className="px-4 py-3.5"><StatusToggle label={`${config.singular} ${item.name}`} status={item.status} onToggle={(status) => toggleCatalogStatus(item, status)} /></td>
                    <td className="px-5 py-3.5">
                      <div className="flex justify-end gap-1">
                        <button aria-label={`Edit ${item.name}`} onClick={() => openEdit(item)} className="rounded-lg p-2 text-slate-400 hover:bg-blue-50 hover:text-blue-600"><Pencil size={15} /></button>
                        <button aria-label={`Delete ${item.name}`} onClick={() => handleDelete(item)} className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={15} /></button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-[10px] text-slate-500">
          <span>Showing {visibleRows.length} of {rows.length} {config.singular}s</span>
        </div>
      </Card>

      <Modal open={dialogOpen} onClose={() => setDialogOpen(false)} title={`${draft?.id ? "Edit" : "Add"} ${config.singular}`} description="Configure this catalogue item for the platform.">
        {draft && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={`${config.singular[0].toUpperCase()}${config.singular.slice(1)} name`}>
              <TextInput autoFocus value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="Enter a name" />
            </Field>
            <Field label="Code">
              <TextInput value={draft.code} onChange={(event) => setDraft({ ...draft, code: event.target.value.toUpperCase() })} placeholder="e.g. HRMS" />
            </Field>
            <Field label="Product">
              <Select value={draft.parentProductId ?? ""} onChange={(event) => {
                const parentProductId = event.target.value;
                const nextModule = modules.find((item) => item.parentProductId === parentProductId);
                const nextSubmodule = submodules.find((item) => item.parentModuleId === nextModule?.id);
                setDraft({
                  ...draft,
                  parentProductId,
                  ...(kind !== "module" ? { parentModuleId: nextModule?.id ?? "" } : {}),
                  ...(kind === "feature" ? { parentSubmoduleId: nextSubmodule?.id ?? "" } : {}),
                });
              }} className="w-full">
                <option value="">Select a product</option>
                {products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
              </Select>
            </Field>
            {kind !== "module" && (
              <Field label="Parent module">
                <Select value={draft.parentModuleId ?? ""} onChange={(event) => {
                  const parentModuleId = event.target.value;
                  const nextSubmodule = submodules.find((item) => item.parentModuleId === parentModuleId);
                  const parentModule = modules.find((item) => item.id === parentModuleId);
                  setDraft({ ...draft, parentModuleId, parentProductId: parentModule?.parentProductId ?? draft.parentProductId, ...(kind === "feature" ? { parentSubmoduleId: nextSubmodule?.id ?? "" } : {}) });
                }} className="w-full">
                  <option value="">Select a module</option>
                  {availableModules.map((module) => <option key={module.id} value={module.id}>{module.name}</option>)}
                </Select>
              </Field>
            )}
            {kind === "feature" && (
              <>
                <Field label="Parent submodule">
                  <Select value={draft.parentSubmoduleId ?? ""} onChange={(event) => setDraft({ ...draft, parentSubmoduleId: event.target.value })} className="w-full">
                    <option value="">Select a submodule</option>
                    {availableSubmodules.map((submodule) => <option key={submodule.id} value={submodule.id}>{submodule.name}</option>)}
                  </Select>
                </Field>
                <Field label="Feature price (₹)">
                  <TextInput type="number" min={0} value={draft.price ?? 0} onChange={(event) => setDraft({ ...draft, price: Number(event.target.value) })} />
                </Field>
              </>
            )}
            <Field label="Icon">
              <Select value={draft.icon} onChange={(event) => setDraft({ ...draft, icon: event.target.value })} className="w-full">
                {Object.keys(iconByName).map((icon) => <option key={icon}>{icon}</option>)}
              </Select>
            </Field>
            <Field label="Display order">
              <TextInput type="number" min={1} value={draft.displayOrder} onChange={(event) => setDraft({ ...draft, displayOrder: Number(event.target.value) })} />
            </Field>
            <Field label="Status">
              <Select value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value as CatalogItem["status"] })} className="w-full">
                <option>Active</option>
                <option>Inactive</option>
              </Select>
            </Field>
            <Field label="Description" className="sm:col-span-2">
              <TextArea value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} placeholder="Add a short description" />
            </Field>
            <div className="flex justify-end gap-2 sm:col-span-2">
              <Button variant="secondary" onClick={() => setDialogOpen(false)}>Cancel</Button>
              <Button onClick={save}>Save {config.singular}</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export function ProductMasterPage() {
  const { products, modules, submodules, features, saveProduct, deleteProduct } = useSuperAdmin();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All statuses");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [draft, setDraft] = useState<Product | null>(null);

  const toggleProductStatus = (product: Product, status: RecordStatus) => (
    saveProduct({ ...product, status }).then(() => undefined)
  );

  const visibleProducts = products.filter((product) => (
    `${product.name} ${product.description} ${product.owner}`.toLowerCase().includes(query.toLowerCase())
    && (statusFilter === "All statuses" || product.status === statusFilter)
  ));

  const openNew = () => setDraft({
    id: "",
    name: "",
    description: "",
    owner: "",
    displayOrder: products.length + 1,
    status: "Active",
  });

  const save = async () => {
    if (!draft?.name.trim()) {
      toast.error("Product name is required.");
      return;
    }
    if (!draft.owner.trim()) {
      toast.error("Product owner is required.");
      return;
    }
    try {
      await saveProduct({ ...draft, name: draft.name.trim(), description: draft.description.trim(), owner: draft.owner.trim() });
      setDialogOpen(false);
      toast.success("Product saved.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to save product.");
    }
  };

  const remove = async (product: Product) => {
    if (window.confirm(`Delete "${product.name}"?`)) {
      try {
        await deleteProduct(product.id);
        toast.success("Product deleted.");
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Unable to delete product.");
      }
    }
  };

  return (
    <div>
      <PageHeading
        eyebrow="Product catalogue"
        title="Product Master"
        description="Create products and assign modules, submodules and features to each product."
        action={<Button onClick={() => { openNew(); setDialogOpen(true); }}><Plus size={15} /> Add product</Button>}
      />
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-xs">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <SearchInput value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search products..." className="w-full pl-9" />
          </div>
          <Select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter products by status" className="w-full sm:w-36">
            <option>All statuses</option><option>Active</option><option>Inactive</option>
          </Select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left">
            <thead className="bg-slate-50 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                <tr><th className="px-5 py-3.5">Product Name</th><th className="px-4 py-3.5">Modules/SubModules/Features</th><th className="px-4 py-3.5">Owner</th><th className="px-4 py-3.5">Order</th><th className="px-4 py-3.5">Status</th><th className="px-5 py-3.5 text-right">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleProducts.length === 0 ? <TableEmpty colSpan={6} message="No products found." /> : visibleProducts.map((product) => (
                <tr key={product.id} className="transition hover:bg-slate-50/70">
                  <td className="px-5 py-3.5"><div className="flex items-center gap-3"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600"><Boxes size={17} /></span><div><p className="text-xs font-semibold text-slate-800">{product.name}</p><p className="mt-0.5 max-w-md truncate text-[10px] text-slate-400">{product.description || "No description"}</p></div></div></td>
                  {/* <td className="px-4 py-3.5 text-xs text-slate-600">{product.owner}</td> */}
                  <td className="px-4 py-3.5">
                    <div className="flex items-center gap-1.5">
                      {([
                        ["M", modules.filter((item) => item.parentProductId === product.id).length, "modules"],
                        ["S", submodules.filter((item) => item.parentProductId === product.id).length, "submodules"],
                        ["F", features.filter((item) => item.parentProductId === product.id && item.status === "Active").length, "features"],
                      ] as const).map(([label, count, kind]) => (
                        <Link key={label} to={`/super-admin/products/${product.id}`} aria-label={`View ${count} ${kind} for ${product.name}`} title={`View ${kind}`} className="inline-flex h-7 min-w-10 items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[10px] font-semibold text-slate-600 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700">
                          <span className="text-blue-600">{label}</span><span>{count}</span>
                        </Link>
                      ))}
                    </div>
                  </td>

                    <td className="px-4 py-3.5 text-xs text-slate-600">{product.owner}</td>
                  <td className="px-4 py-3.5 text-xs text-slate-500">{product.displayOrder}</td>
                  <td className="px-4 py-3.5"><StatusToggle label={`Product ${product.name}`} status={product.status} onToggle={(status) => toggleProductStatus(product, status)} /></td>
                  <td className="px-5 py-3.5"><div className="flex justify-end gap-1"><Link to={`/super-admin/products/${product.id}/matrix`} aria-label={`Open product matrix for ${product.name}`} title="Product matrix" className="rounded-lg p-2 text-slate-400 hover:bg-blue-50 hover:text-blue-600"><ClipboardList size={15} /></Link><button aria-label={`Edit ${product.name}`} onClick={() => { setDraft({ ...product }); setDialogOpen(true); }} className="rounded-lg p-2 text-slate-400 hover:bg-blue-50 hover:text-blue-600"><Pencil size={15} /></button><button aria-label={`Delete ${product.name}`} onClick={() => remove(product)} className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={15} /></button></div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="border-t border-slate-100 px-5 py-3 text-[10px] text-slate-500">Showing {visibleProducts.length} of {products.length} products</div>
      </Card>

      <Modal open={dialogOpen} onClose={() => setDialogOpen(false)} title={`${draft?.id ? "Edit" : "Add"} product`} description="Configure the product available in quotations and module management.">
        {draft && <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Product name"><TextInput autoFocus value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="e.g. One Stack ERP" /></Field>
          <Field label="Owner"><TextInput value={draft.owner} onChange={(event) => setDraft({ ...draft, owner: event.target.value })} placeholder="e.g. Platform Admin" /></Field>
          <Field label="Display order"><TextInput type="number" min={1} value={draft.displayOrder} onChange={(event) => setDraft({ ...draft, displayOrder: Number(event.target.value) })} /></Field>
          <Field label="Status"><Select value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value as Product["status"] })} className="w-full"><option>Active</option><option>Inactive</option></Select></Field>
          <Field label="Description" className="sm:col-span-2"><TextArea value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} placeholder="Add a short product description" /></Field>
          <div className="flex justify-end gap-2 sm:col-span-2"><Button variant="secondary" onClick={() => setDialogOpen(false)}>Cancel</Button><Button onClick={save}>Save product</Button></div>
        </div>}
      </Modal>
    </div>
  );
}

function catalogMonthlyPrice(item: CatalogItem): string {
  return formatCurrency(item.monthlyPrice ?? item.price ?? 0);
}

function formatCurrency(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(amount);
}

function newCatalogItem(
  kind: CatalogKind,
  product: Product,
  siblings: CatalogItem[],
  parentModuleId?: string,
  parentSubmoduleId?: string,
): CatalogItem {
  return {
    id: "",
    name: "",
    code: "",
    description: "",
    icon: kind === "module" ? "Boxes" : kind === "feature" ? "Sparkles" : "Package",
    displayOrder: siblings.length + 1,
    status: "Active",
    parentProductId: product.id,
    ...(kind !== "module" ? { parentModuleId } : {}),
    ...(kind === "feature" ? { parentSubmoduleId, price: 0, monthlyPrice: 0, yearlyPrice: 0 } : { monthlyPrice: 0, yearlyPrice: 0 }),
  };
}

export function ProductDetailsPage() {
  const { productId = "" } = useParams();
  const navigate = useNavigate();
  const {
    products, modules, submodules, features, catalogLoading, catalogError,
    saveProduct, saveCatalogItem, deleteCatalogItem,
  } = useSuperAdmin();
  const product = products.find((item) => item.id === productId);
  const productModules = modules.filter((item) => item.parentProductId === productId);
  const [editorKind, setEditorKind] = useState<CatalogKind>("module");
  const [draft, setDraft] = useState<CatalogItem | null>(null);

  const openNew = (kind: CatalogKind, module?: CatalogItem, submodule?: CatalogItem) => {
    if (!product) return;
    const siblings = kind === "module"
      ? productModules
      : kind === "submodule"
        ? submodules.filter((item) => item.parentModuleId === module?.id)
        : features.filter((item) => item.parentSubmoduleId === submodule?.id);
    setEditorKind(kind);
    setDraft(newCatalogItem(kind, product, siblings, module?.id, submodule?.id));
  };

  const openEdit = (kind: CatalogKind, item: CatalogItem) => {
    setEditorKind(kind);
    setDraft({ ...item });
  };

  const saveItem = async () => {
    if (!draft?.name.trim() || !draft.code.trim()) {
      toast.error("Name and code are required.");
      return;
    }
    if (editorKind !== "module" && !draft.parentModuleId) {
      toast.error("A parent module is required.");
      return;
    }
    if (editorKind === "feature" && !draft.parentSubmoduleId) {
      toast.error("A parent submodule is required.");
      return;
    }
    try {
      await saveCatalogItem(editorKind, {
        ...draft,
        name: draft.name.trim(),
        code: draft.code.trim().toUpperCase(),
        price: draft.monthlyPrice ?? draft.price ?? 0,
      });
      setDraft(null);
      toast.success(`${editorKind[0].toUpperCase()}${editorKind.slice(1)} saved.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : `Unable to save ${editorKind}.`);
    }
  };

  const removeItem = async (kind: CatalogKind, item: CatalogItem) => {
    if (!window.confirm(`Delete "${item.name}"?`)) return;
    try {
      await deleteCatalogItem(kind, item.id);
      toast.success(`${kind[0].toUpperCase()}${kind.slice(1)} deleted.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : `Unable to delete ${kind}.`);
    }
  };

  if (catalogLoading) {
    return <PageHeading eyebrow="Product catalogue" title="Loading product details" description="Retrieving the selected product and its catalogue." />;
  }

  if (!product) {
    return <PageHeading eyebrow="Product catalogue" title="Product not found" description={catalogError ?? "This product is unavailable."} action={<Button variant="secondary" onClick={() => navigate("/super-admin/products")}><ArrowLeft size={15} /> Back to Product Master</Button>} />;
  }

  return (
    <div>
      <PageHeading
        eyebrow="Product catalogue"
        title="Product Details"
        description="Manage the modules, submodules and features available in this product."
        action={<Button variant="secondary" onClick={() => navigate("/super-admin/products")}><ArrowLeft size={15} /> Back to Product Master</Button>}
      />
      <section className="mb-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600"><Boxes size={19} /></span>
            <div className="min-w-0">
              <h2 className="text-lg font-semibold text-slate-900">{product.name}</h2>
              <p className="mt-1 text-sm text-slate-500">{product.description || "No description provided."}</p>
              <p className="mt-2 text-[11px] text-slate-500">Owner: <span className="font-medium text-slate-700">{product.owner}</span></p>
            </div>
          </div>
          <StatusToggle label={`Product ${product.name}`} status={product.status} onToggle={(status) => saveProduct({ ...product, status }).then(() => undefined)} />
        </div>
      </section>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Product structure</h2>
          <p className="mt-1 text-xs text-slate-500">{productModules.length} modules · {submodules.filter((item) => item.parentProductId === productId).length} submodules · {features.filter((item) => item.parentProductId === productId && item.status === "Active").length} features</p>
        </div>
        <Button onClick={() => openNew("module")}><Plus size={15} /> Add module</Button>
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left">
            <thead className="bg-slate-50 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              <tr><th className="px-5 py-3.5">Module</th><th className="px-4 py-3.5">Submodule</th><th className="px-4 py-3.5">Features</th><th className="px-5 py-3.5 text-right">Actions</th></tr>
            </thead>
            {productModules.map((module) => {
              const moduleSubmodules = submodules.filter((item) => item.parentModuleId === module.id);
              const rows = moduleSubmodules.length ? moduleSubmodules : [null];
              return (
                <tbody key={module.id} className="divide-y divide-slate-100">
                  {rows.map((submodule, index) => {
                    const submoduleFeatures = submodule
                      ? features.filter((item) => item.parentSubmoduleId === submodule.id && item.status === "Active")
                      : [];
                    const moduleMasterSearch = new URLSearchParams({ productId, moduleId: module.id }).toString();
                    const submoduleMasterSearch = submodule
                      ? new URLSearchParams({ productId, moduleId: module.id }).toString()
                      : "";
                    return (
                      <tr key={submodule?.id ?? `${module.id}-empty`} className={index % 2 ? "bg-slate-50/50 hover:bg-slate-50" : "bg-white hover:bg-slate-50/60"}>
                        {index === 0 && (
                          <td rowSpan={rows.length} className="border-r border-slate-100 px-5 py-3.5 align-top">
                            <Link
                              to={`/super-admin/modules?${moduleMasterSearch}`}
                              className="flex items-center gap-2 text-left group"
                              title={`Open Module Master for ${product.name}`}
                            >
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600"><Boxes size={15} /></span>
                              <span>
                                <span className="block text-xs font-semibold text-slate-800 group-hover:text-blue-700">{module.name}</span>
                                <span className="mt-0.5 block text-[10px] text-slate-400">{module.code}</span>
                              </span>
                            </Link>
                          </td>
                        )}
                        <td className="px-4 py-3.5">
                          {submodule ? (
                            <Link
                              to={`/super-admin/submodules?${submoduleMasterSearch}`}
                              className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 hover:text-blue-700"
                              title={`Open Submodule Master for ${product.name}`}
                            >
                              <Package size={14} className="text-slate-400" />
                              <span>
                                <span className="block">{submodule.name}</span>
                                <span className="mt-0.5 block text-[10px] font-normal text-slate-400">{submodule.code}</span>
                              </span>
                            </Link>
                          ) : <span className="text-xs text-slate-400">—</span>}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex flex-nowrap gap-1 overflow-x-auto whitespace-nowrap">
                            {submoduleFeatures.length
                              ? submoduleFeatures.map((feature) => {
                                const featureSearch = new URLSearchParams({ productId, moduleId: module.id }).toString();
                                return (
                                  <Link
                                    key={feature.id}
                                    to={`/super-admin/features?${featureSearch}`}
                                    title={`Open Feature Master for ${product.name}`}
                                    className="shrink-0 whitespace-nowrap rounded-md bg-blue-50 px-2 py-1 text-[10px] text-blue-700 hover:bg-blue-100 hover:text-blue-800"
                                  >
                                    {feature.name} ({catalogMonthlyPrice(feature)})
                                  </Link>
                                );
                              })
                              : <span className="text-xs text-slate-400">—</span>}
                          </div>
                        </td>
                      
                        <td className="px-5 py-3.5">
                          <div className="flex justify-end gap-1">
                            {submodule && <>
                              <button type="button" title="Add feature" aria-label={`Add feature to ${submodule.name}`} onClick={() => openNew("feature", module, submodule)} className="rounded-lg p-2 text-blue-600 hover:bg-blue-50"><Plus size={15} /></button>
                              <button type="button" title="Edit submodule" aria-label={`Edit ${submodule.name}`} onClick={() => openEdit("submodule", submodule)} className="rounded-lg p-2 text-slate-400 hover:bg-blue-50 hover:text-blue-600"><Pencil size={14} /></button>
                              <button type="button" title="Delete submodule" aria-label={`Delete ${submodule.name}`} onClick={() => void removeItem("submodule", submodule)} className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={14} /></button>
                            </>}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              );
            })}
            {productModules.length === 0 && <tbody><TableEmpty colSpan={5} message="No modules have been added to this product." /></tbody>}
          </table>
        </div>
      </Card>

      <Modal open={!!draft} onClose={() => setDraft(null)} title={`${draft?.id ? "Edit" : "Add"} ${editorKind}`} description={`Configure this ${editorKind} for ${product.name}.`}>
        {draft && <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name"><TextInput autoFocus value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder={`Enter ${editorKind} name`} /></Field>
          <Field label="Code"><TextInput value={draft.code} onChange={(event) => setDraft({ ...draft, code: event.target.value.toUpperCase() })} placeholder="Unique code" /></Field>
          {editorKind === "feature" && <Field label="Parent submodule"><Select value={draft.parentSubmoduleId ?? ""} onChange={(event) => setDraft({ ...draft, parentSubmoduleId: event.target.value })} className="w-full">{submodules.filter((item) => item.parentModuleId === draft.parentModuleId).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>}
          <Field label="Monthly price (₹)"><TextInput type="number" min={0} value={draft.monthlyPrice ?? draft.price ?? 0} onChange={(event) => setDraft({ ...draft, monthlyPrice: Number(event.target.value), price: Number(event.target.value) })} /></Field>
          <Field label="Yearly price (₹)"><TextInput type="number" min={0} value={draft.yearlyPrice ?? 0} onChange={(event) => setDraft({ ...draft, yearlyPrice: Number(event.target.value) })} /></Field>
          <Field label="Display order"><TextInput type="number" min={1} value={draft.displayOrder} onChange={(event) => setDraft({ ...draft, displayOrder: Number(event.target.value) })} /></Field>
          <Field label="Status"><Select value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value as CatalogItem["status"] })} className="w-full"><option>Active</option><option>Inactive</option></Select></Field>
          <Field label="Description" className="sm:col-span-2"><TextArea value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} placeholder="Add a short description" /></Field>
          <div className="flex justify-end gap-2 sm:col-span-2"><Button variant="secondary" onClick={() => setDraft(null)}>Cancel</Button><Button onClick={() => void saveItem()}>Save {editorKind}</Button></div>
        </div>}
      </Modal>
    </div>
  );
}

export function ModuleMasterPage() {
  return <CatalogManager kind="module" />;
}

export function SubmoduleMasterPage() {
  return <CatalogManager kind="submodule" />;
}

export function FeatureMasterPage() {
  return <CatalogManager kind="feature" />;
}

export function MenuBuilderPage() {
  const { modules, submodules, saveCatalogItem, deleteCatalogItem } = useSuperAdmin();
  const [moduleFilter, setModuleFilter] = useState(modules[0]?.id ?? "");
  const [query, setQuery] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newCode, setNewCode] = useState("");
  const selectedModuleId = moduleFilter || modules[0]?.id || "";
  const selectedModule = modules.find((module) => module.id === selectedModuleId);
  const filteredModules = selectedModuleId ? modules.filter((module) => module.id === selectedModuleId) : modules;
  const search = query.trim().toLowerCase();

  const addMenuItem = async () => {
    if (!newName.trim() || !newCode.trim() || !selectedModule) {
      toast.error("Choose a module and enter a menu name and code.");
      return;
    }
    const item: CatalogItem = {
      id: "",
      name: newName.trim(),
      code: newCode.trim().toUpperCase(),
      description: `${newName.trim()} menu item.`,
      icon: "Package",
      displayOrder: submodules.filter((entry) => entry.parentModuleId === selectedModuleId).length + 1,
      status: "Active",
      parentProductId: selectedModule.parentProductId,
      parentModuleId: selectedModuleId,
    };
    try {
      await saveCatalogItem("submodule", item);
      setDialogOpen(false);
      setNewName("");
      setNewCode("");
      toast.success("Menu item added to the selected module.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to add menu item.");
    }
  };

  return (
    <div>
      <PageHeading
        eyebrow="Navigation configuration"
        title="Menu / Submenu Builder"
        description="Preview and manage the module navigation available to customer workspaces."
        action={<Button onClick={() => setDialogOpen(true)}><Plus size={15} /> Add menu item</Button>}
      />
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-800">Customer menu structure</h2>
            <p className="mt-1 text-[11px] text-slate-500">Toggle a submenu to include or exclude it from the preview.</p>
          </div>
          <div className="flex gap-2">
            <SearchInput value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search menu..." className="w-full sm:w-48" />
            <Select value={selectedModuleId} onChange={(event) => setModuleFilter(event.target.value)} aria-label="Choose module" className="w-40">
              {modules.map((module) => <option key={module.id} value={module.id}>{module.name}</option>)}
            </Select>
          </div>
        </div>
        <div className="space-y-4 p-4 sm:p-6">
          {filteredModules.map((module) => {
            const children = submodules.filter((item) => item.parentModuleId === module.id && item.name.toLowerCase().includes(search));
            const activeCount = children.filter((item) => item.status === "Active").length;
            return (
              <div key={module.id} className="overflow-hidden rounded-xl border border-slate-200">
                <div className="flex items-center justify-between gap-3 bg-blue-50/70 px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-blue-600 shadow-sm"><Boxes size={16} /></span>
                    <div><p className="text-xs font-semibold text-slate-800">{module.name}</p><p className="text-[10px] text-slate-500">{children.length} submenu items</p></div>
                  </div>
                  <StatusToggle label={`Module ${module.name}`} status={module.status} onToggle={(status) => saveCatalogItem("module", { ...module, status }).then(() => undefined)} />
                </div>
                <div className="divide-y divide-slate-100">
                  {children.length === 0 ? <p className="px-4 py-5 text-xs text-slate-400">No menu items match this filter.</p> : children.map((item) => (
                    <div key={item.id} className="flex items-center gap-3 px-4 py-3">
                      <ChevronRight size={14} className="text-slate-400" />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-slate-700">{item.name}</p>
                        <p className="text-[10px] text-slate-400">{item.code}</p>
                      </div>
                      <StatusToggle label={`Submodule ${item.name}`} status={item.status} onToggle={(status) => saveCatalogItem("submodule", { ...item, status }).then(() => undefined)} />
                      <button aria-label={`Delete ${item.name}`} onClick={async () => {
                        if (window.confirm(`Delete menu item "${item.name}"?`)) {
                          try {
                            await deleteCatalogItem("submodule", item.id);
                          } catch (error) {
                            toast.error(error instanceof Error ? error.message : "Unable to delete menu item.");
                          }
                        }
                      }} className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={15} /></button>
                    </div>
                  ))}
                </div>
                <div className="border-t border-slate-100 bg-slate-50 px-4 py-2 text-[10px] text-slate-500">{activeCount} of {children.length} submenu items enabled</div>
              </div>
            );
          })}
        </div>
      </Card>
      <Modal open={dialogOpen} onClose={() => setDialogOpen(false)} title="Add a menu item" description="New menu items are added as submodules in this prototype.">
        <div className="space-y-4">
          <Field label="Parent module">
            <Select value={moduleFilter} onChange={(event) => setModuleFilter(event.target.value)} className="w-full">
              {modules.map((module) => <option key={module.id} value={module.id}>{module.name}</option>)}
            </Select>
          </Field>
          <Field label="Menu name"><TextInput value={newName} onChange={(event) => setNewName(event.target.value)} placeholder="e.g. Leave Requests" /></Field>
          <Field label="Menu code"><TextInput value={newCode} onChange={(event) => setNewCode(event.target.value)} placeholder="e.g. HR-LEAVE" /></Field>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setDialogOpen(false)}>Cancel</Button><Button onClick={addMenuItem}>Add menu item</Button></div>
        </div>
      </Modal>
    </div>
  );
}
