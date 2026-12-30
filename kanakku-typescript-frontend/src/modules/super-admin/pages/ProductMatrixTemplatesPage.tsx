import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useSelector } from "react-redux";
import { Boxes, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button, PageHeading } from "../components/Shared";
import {
  deleteProductMatrixTemplate,
  listProductMatrixTemplates,
} from "../services/productMatrixService";
import { useSuperAdmin } from "../useSuperAdmin";
import type { ProductMatrixTemplate } from "../types/productMatrix.types";
import type { RootState } from "../../../store";

function formatCurrency(value: number | string): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
  }).format(Number(value) || 0);
}

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString();
}

export default function ProductMatrixTemplatesPage() {
  const { productId = "" } = useParams();
  const navigate = useNavigate();
  const { token } = useSelector((state: RootState) => state.auth);
  const { products, features, catalogLoading, catalogError } = useSuperAdmin();
  const product = products.find((item) => item.id === productId);
  const activeFeatureIds = new Set(features.filter((feature) => feature.status === "Active").map((feature) => feature.id));
  const [templates, setTemplates] = useState<ProductMatrixTemplate[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadTemplates = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      setTemplates(await listProductMatrixTemplates(productId, token ?? ""));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to load Product Matrix templates.";
      setLoadError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, [productId, token]);

  useEffect(() => {
    if (productId) void loadTemplates();
  }, [loadTemplates, productId]);

  const visibleTemplates = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    if (!query) return templates;
    return templates.filter((template) =>
      template.templateName.toLocaleLowerCase().includes(query)
      || (template.templateDescription ?? "").toLocaleLowerCase().includes(query),
    );
  }, [search, templates]);

  const openEditor = (templateId?: string) => {
    const basePath = `/super-admin/products/${productId}/matrix`;
    navigate(templateId
      ? `${basePath}?templateId=${encodeURIComponent(templateId)}`
      : basePath);
  };

  const handleDelete = async (template: ProductMatrixTemplate) => {
    if (!window.confirm(`Delete template "${template.templateName}"?`)) return;
    try {
      await deleteProductMatrixTemplate(productId, template.id, token ?? "");
      setTemplates((current) => current.filter((item) => item.id !== template.id));
      toast.success("Product Matrix template deleted.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to delete Product Matrix template.");
    }
  };

  if (catalogLoading) {
    return <PageHeading eyebrow="Product catalogue" title="Loading templates" description="Loading the selected product." />;
  }

  if (!product) {
    return (
      <PageHeading
        eyebrow="Product catalogue"
        title="Product not found"
        description={catalogError ?? "This product is unavailable."}
        action={<Button variant="secondary" onClick={() => navigate("/super-admin/products")}>Back to Product Master</Button>}
      />
    );
  }

  return (
    <div className="space-y-5">
      <PageHeading
        eyebrow={product.name}
        title="Product Matrix Templates"
        description="Search, edit and manage saved configuration templates."
        action={<Button onClick={() => openEditor()}><Plus size={16} /> Add Template</Button>}
      />

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <Boxes size={17} className="text-violet-600" />
            Saved templates
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">{templates.length}</span>
          </div>
          <label className="flex h-9 w-full items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 text-slate-400 sm:max-w-xs">
            <Search size={15} />
            <input
              aria-label="Search templates"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search templates..."
              className="min-w-0 flex-1 bg-transparent text-xs text-slate-700 outline-none placeholder:text-slate-400"
            />
          </label>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left">
            <thead className="bg-[#f0eff7] text-xs font-semibold text-slate-700">
              <tr>
                <th className="px-4 py-3">#</th>
                <th className="px-4 py-3">Template Name</th>
                <th className="px-4 py-3">Description</th>
                <th className="px-4 py-3">Modules</th>
                <th className="px-4 py-3">Submodules</th>
                <th className="px-4 py-3">Features</th>
                <th className="px-4 py-3">Total Price</th>
                <th className="px-4 py-3">Created Date</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={9} className="px-4 py-12 text-center text-sm text-slate-500">Loading templates...</td></tr>
              ) : loadError ? (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center">
                    <p className="text-sm font-medium text-rose-600">{loadError}</p>
                    <button type="button" onClick={() => void loadTemplates()} className="mt-2 text-xs font-semibold text-violet-700 hover:text-violet-900">
                      Try again
                    </button>
                  </td>
                </tr>
              ) : visibleTemplates.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center">
                    <p className="text-sm font-medium text-slate-700">
                      {search ? "No templates match your search." : "No templates saved for this product yet."}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      {search ? "Try another search term." : "Add a template to save a reusable module and feature configuration."}
                    </p>
                  </td>
                </tr>
              ) : visibleTemplates.map((template, index) => (
                <tr key={template.id} className="text-xs text-slate-600 hover:bg-slate-50/70">
                  <td className="px-4 py-3.5">{index + 1}</td>
                  <td className="px-4 py-3.5 font-semibold text-slate-800">{template.templateName}</td>
                  <td className="max-w-xs px-4 py-3.5">
                    <span className="block truncate" title={template.templateDescription ?? ""}>
                      {template.templateDescription || "—"}
                    </span>
                  </td>
                  <td className="px-4 py-3.5">
                    {template.modules?.filter((module) =>
                      module.subModules.some((submodule) => submodule.features.some((feature) => feature.selected && activeFeatureIds.has(feature.id))),
                    ).length ?? 0}
                  </td>
                  <td className="px-4 py-3.5">
  {template.modules?.reduce(
    (total, module) =>
      total +
      (module.subModules?.filter((submodule) =>
        submodule.features?.some((feature) => feature.selected && activeFeatureIds.has(feature.id))
      ).length ?? 0),
    0
  ) ?? 0}
</td>
                  <td className="px-4 py-3.5">{template.selectedFeatures?.filter((feature) => activeFeatureIds.has(feature.featureId)).length ?? 0}</td>
                  <td className="px-4 py-3.5 font-medium text-slate-800">{formatCurrency(template.finalPrice)}</td>
                  <td className="px-4 py-3.5">{formatDate(template.createdAt)}</td>
                  <td className="px-4 py-3.5">
                    <div className="flex justify-end gap-1">
                      <button
                        type="button"
                        title={`Edit ${template.templateName}`}
                        aria-label={`Edit ${template.templateName}`}
                        onClick={() => openEditor(template.id)}
                        className="rounded-lg p-2 text-slate-400 hover:bg-violet-50 hover:text-violet-600"
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        type="button"
                        title={`Delete ${template.templateName}`}
                        aria-label={`Delete ${template.templateName}`}
                        onClick={() => void handleDelete(template)}
                        className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
