import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useSelector } from "react-redux";
import { ArrowLeft, Boxes } from "lucide-react";
import ProductInfo from "../components/ProductInfo";
import PriceSummary from "../components/PriceSummary";
import ModuleTable from "../components/ModuleTable";
import { Button, PageHeading } from "../components/Shared";
import { defaultPricingRate } from "../pricing";
import {
  createProductMatrixTemplate,
  getProductMatrixTemplate,
  listProductMatrixTemplates,
  updateProductMatrixTemplate,
} from "../services/productMatrixService";
import { useSuperAdmin } from "../useSuperAdmin";
import type { DiscountType, ProductModule } from "../types/productMatrix.types";
import type { RootState } from "../../../store";

const productMatrixStyles = `
.pm-page { padding: 22px 28px; background: #f7f7fc; min-height: 100%; color: #1e293b; }
.pm-breadcrumb { font-size: 13px; color: #64748b; margin-bottom: 20px; }
.pm-breadcrumb span { margin: 0 10px; }
.pm-card { background: #fff; border: 1px solid #e5e7eb; border-radius: 13px; padding: 22px; box-shadow: 0 2px 8px rgba(15, 23, 42, .04); }
.pm-header { display: flex; justify-content: space-between; align-items: center; gap: 16px; margin-bottom: 20px; }
.pm-header > div { display: flex; align-items: center; gap: 15px; }
.pm-title-icon { width: 50px; height: 50px; display: grid; place-items: center; background: #f0ebff; color: #7137df; border-radius: 12px; }
.pm-header h2 { font-size: 23px; margin: 0 0 5px; }
.pm-header p, .pm-section-heading p { color: #64748b; font-size: 13px; margin: 0; }
.pm-product-info { display: grid; grid-template-columns: 1fr 1.5fr; gap: 20px; margin-bottom: 20px; }
.pm-template-fields { display: grid; grid-template-columns: 1fr 1.5fr; gap: 20px; margin-bottom: 24px; }
.pm-field { display: flex; flex-direction: column; gap: 8px; }
.pm-field label { font-size: 14px; font-weight: 600; }
.pm-field label span { color: #ef4444; }
.pm-field input, .pm-field textarea { width: 100%; box-sizing: border-box; padding: 12px; border: 1px solid #dce0e8; border-radius: 8px; outline: none; font: inherit; font-size: 14px; resize: vertical; }
.pm-field input:focus, .pm-field textarea:focus, .pm-discount-controls input:focus, .pm-discount-controls select:focus { border-color: #7539e8; box-shadow: 0 0 0 3px rgba(117, 57, 232, .08); }
.pm-summary { border: 1px solid #e7e2f6; border-radius: 11px; padding: 18px; margin: 20px 0 28px; background: #fff; }
.pm-summary-heading { display: flex; justify-content: space-between; align-items: center; }
.pm-summary-heading h3 { margin: 4px 0 0; font-size: 19px; }
.pm-muted { color: #8b91a1; font-size: 12px; }
.pm-summary-icon { background: #f0ebff; color: #7137df; width: 38px; height: 38px; display: grid; place-items: center; border-radius: 9px; font-weight: 700; }
.pm-stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin: 18px 0; }
.pm-stat { padding: 13px; background: #f8f7fc; border-radius: 8px; display: flex; flex-direction: column; gap: 8px; }
.pm-stat span, .pm-price-footer span { font-size: 12px; color: #64748b; }
.pm-stat strong { font-size: 17px; }
.pm-discount { border-top: 1px solid #eeeaf5; border-bottom: 1px solid #eeeaf5; padding: 17px 0; display: flex; align-items: center; justify-content: space-between; gap: 15px; }
.pm-discount h4 { margin: 0 0 5px; }
.pm-discount p { margin: 0; color: #8b91a1; font-size: 12px; }
.pm-discount-controls { display: flex; gap: 10px; }
.pm-discount-controls select, .pm-discount-controls input { padding: 10px; border: 1px solid #dce0e8; border-radius: 7px; background: white; min-width: 130px; }
.pm-price-footer { max-width: 350px; margin: 15px 0 0 auto; display: grid; gap: 12px; }
.pm-price-footer > div { display: flex; justify-content: space-between; gap: 20px; }
.pm-price-footer strong { font-size: 14px; }
.pm-discount-text { color: #dc5555; }
.pm-final-price { background: #f0eaff; color: #5020b5; border-radius: 8px; padding: 13px; align-items: center; }
.pm-final-price span, .pm-final-price strong { color: #5020b5; font-size: 16px; font-weight: 700; }
.pm-section-heading { margin: 25px 0 17px; }
.pm-section-heading h3 { margin: 0 0 5px; font-size: 18px; }
.pm-table-wrapper { width: 100%; overflow-x: auto; }
.pm-table { width: 100%; border-collapse: collapse; min-width: 850px; }
.pm-table th { background: #f0eff7; text-align: left; padding: 14px 12px; font-size: 13px; font-weight: 700; white-space: nowrap; }
.pm-table td { border: 1px solid #e9eaf0; padding: 11px 12px; font-size: 13px; vertical-align: middle; }
.pm-module-badge, .pm-submodule-badge { display: inline-block; padding: 7px 12px; border-radius: 6px; background: #e4edff; color: #2454a0; font-weight: 700; }
.pm-submodule-badge { background: #eee6ff; color: #5827b8; }
.pm-feature { display: flex; align-items: center; gap: 10px; cursor: pointer; white-space: nowrap; }
.pm-feature input { accent-color: #7038df; width: 17px; height: 17px; }
.pm-price-input { width: 135px; box-sizing: border-box; padding: 9px; border: 1px solid #dce0e8; border-radius: 7px; font-size: 13px; }
.pm-price-input:not([readonly]) { border-color: #7137df; background: #faf8ff; }
.pm-edit-button { padding: 9px 11px; border: 1px solid #d8c9fa; border-radius: 7px; background: white; color: #6633c9; cursor: pointer; white-space: nowrap; font-size: 12px; }
.pm-edit-button:hover { background: #f4efff; }
.pm-save-section { display: flex; justify-content: flex-end; margin-top: 25px; padding-top: 18px; border-top: 1px solid #eeeaf5; }
.pm-save-button { border: none; border-radius: 8px; background: #7137df; color: white; padding: 12px 24px; font-size: 14px; font-weight: 600; cursor: pointer; }
.pm-save-button:hover { background: #5925c4; }
.pm-save-button:disabled { opacity: .6; cursor: not-allowed; }
@media (max-width: 768px) {
  .pm-page { padding: 14px; }
  .pm-card { padding: 14px; }
  .pm-product-info { grid-template-columns: 1fr; }
  .pm-template-fields { grid-template-columns: 1fr; }
  .pm-stats { grid-template-columns: repeat(2, 1fr); }
  .pm-discount { align-items: flex-start; flex-direction: column; }
  .pm-discount-controls { width: 100%; }
  .pm-discount-controls input, .pm-discount-controls select { min-width: 0; width: 50%; }
  .pm-header { align-items: flex-start; flex-direction: column; }
}
`;

// export default function ProductMatrixPage() {
//   const { productId = "" } = useParams();
//   const navigate = useNavigate();
//   const [searchParams] = useSearchParams();
//   const templateId = searchParams.get("templateId");
//   const { token } = useSelector((state: RootState) => state.auth);
//   const {
//     products, modules: catalogModules, submodules, features, pricingRates,
//     catalogLoading, catalogError, saveCatalogItem, savePricingRate,
//   } = useSuperAdmin();
//   const product = products.find((item) => item.id === productId);
//   const [modules, setModules] = useState<ProductModule[]>([]);
//   const [templateName, setTemplateName] = useState("");
//   const [templateDescription, setTemplateDescription] = useState("");
//   const [discountType, setDiscountType] = useState<DiscountType>("percentage");
//   const [discountValue, setDiscountValue] = useState(0);
//   const [saving, setSaving] = useState(false);
//   const [templateCount, setTemplateCount] = useState(0);
//   const [templateLoading, setTemplateLoading] = useState(Boolean(templateId));
//   const [templateError, setTemplateError] = useState<string | null>(null);

//   const productMatrixModules = useMemo<ProductModule[]>(() => catalogModules
//     .filter((module) => module.parentProductId === productId)
//     .map((module) => ({
//       id: module.id,
//       name: module.name,
//       subModules: submodules
//         .filter((submodule) => submodule.parentModuleId === module.id)
//         .map((submodule) => ({
//           id: submodule.id,
//           name: submodule.name,
//           features: features
//             .filter((feature) => feature.parentSubmoduleId === submodule.id)
//             .map((feature) => ({
//               id: feature.id,
//               name: feature.name,
//               price: pricingRates[feature.id]?.monthly
//                 ?? defaultPricingRate("Features", feature, features.indexOf(feature)).monthly,
//               selected: false,
//             })),
//         })),
//     })), [catalogModules, submodules, features, pricingRates, productId]);

//   useEffect(() => {
//     setModules((current) => productMatrixModules.map((module) => {
//       const currentModule = current.find((item) => item.id === module.id);
//       return {
//         ...module,
//         subModules: module.subModules.map((submodule) => {
//           const currentSubmodule = currentModule?.subModules.find((item) => item.id === submodule.id);
//           return {
//             ...submodule,
//             features: submodule.features.map((feature) => {
//               const currentFeature = currentSubmodule?.features.find((item) => item.id === feature.id);
//               return {
//                 ...feature,
//                 selected: currentFeature?.selected ?? feature.selected,
//                 price: currentFeature?.price ?? feature.price,
//               };
//             }),
//           };
//         }),
//       };
//     }));
//   }, [productMatrixModules]);

//   useEffect(() => {
//     let active = true;
//     if (!templateId) {
//       setTemplateName("");
//       setTemplateDescription("");
//       setDiscountType("percentage");
//       setDiscountValue(0);
//       setTemplateError(null);
//       setTemplateLoading(false);
//       return () => {
//         active = false;
//       };
//     }

//     setTemplateLoading(true);
//     setTemplateError(null);
//     void getProductMatrixTemplate(productId, templateId, token ?? "")
//       .then((template) => {
//         if (!active) return;
//         if (!Array.isArray(template.modules)) {
//           throw new Error("The saved template contains invalid module data.");
//         }
//         setTemplateName(template.templateName);
//         setTemplateDescription(template.templateDescription ?? "");
//         setModules(template.modules);
//         setDiscountType(template.discountType);
//         setDiscountValue(Number(template.discountValue));
//       })
//       .catch((error: unknown) => {
//         if (active) {
//           const message = error instanceof Error ? error.message : "Unable to load Product Matrix template.";
//           setTemplateError(message);
//           toast.error(message);
//         }
//       })
//       .finally(() => {
//         if (active) setTemplateLoading(false);
//       });

//     return () => {
//       active = false;
//     };
//   }, [productId, templateId, token]);

//   const summary = useMemo(() => {
//     let total = 0;
//     let featureCount = 0;
//     let subModuleCount = 0;
//     let moduleCount = 0;

//     modules.forEach((module) => {
//       let moduleHasSelection = false;
//       module.subModules.forEach((submodule) => {
//         const selected = submodule.features.filter((feature) => feature.selected);
//         if (selected.length > 0) {
//           subModuleCount += 1;
//           moduleHasSelection = true;
//         }
//         selected.forEach((feature) => {
//           total += feature.price;
//           featureCount += 1;
//         });
//       });
//       if (moduleHasSelection) moduleCount += 1;
//     });

//     return { total, featureCount, subModuleCount, moduleCount };
//   }, [modules]);

//   const toggleFeature = (featureId: string) => {
//     setModules((current) => current.map((module) => ({
//       ...module,
//       subModules: module.subModules.map((submodule) => ({
//         ...submodule,
//         features: submodule.features.map((feature) => feature.id === featureId
//           ? { ...feature, selected: !feature.selected }
//           : feature),
//       })),
//     })));
//   };

//   const updatePrice = (featureId: string, price: number) => {
//     setModules((current) => current.map((module) => ({
//       ...module,
//       subModules: module.subModules.map((submodule) => ({
//         ...submodule,
//         features: submodule.features.map((feature) => feature.id === featureId
//           ? { ...feature, price }
//           : feature),
//       })),
//     })));
//   };

//   const handleSave = async () => {
//     if (!product) {
//       toast.error("The selected product is unavailable.");
//       return;
//     }
//     if (!templateName.trim() || !templateDescription.trim()) {
//       toast.error("Template name and description are required.");
//       return;
//     }

//     const selectedFeatures = modules.flatMap((module) =>
//       module.subModules.flatMap((submodule) =>
//         submodule.features
//           .filter((feature) => feature.selected)
//           .map((feature) => ({
//             module: module.name,
//             subModule: submodule.name,
//             featureId: feature.id,
//             featureName: feature.name,
//             price: feature.price,
//           })),
//       ),
//     );

//     if (selectedFeatures.length === 0) {
//       toast.error("Select at least one feature.");
//       return;
//     }

//     setSaving(true);
//     try {
//       const discountAmount = discountType === "percentage"
//         ? summary.total * Math.min(100, Math.max(0, discountValue)) / 100
//         : Math.min(summary.total, Math.max(0, discountValue));

//       for (const module of modules) {
//         for (const submodule of module.subModules) {
//           for (const feature of submodule.features) {
//             const catalogFeature = features.find((item) => item.id === feature.id);
//             if (!catalogFeature) {
//               throw new Error(`Feature "${feature.name}" no longer exists in the catalogue.`);
//             }

//             const fallbackRate = defaultPricingRate("Features", catalogFeature, features.indexOf(catalogFeature));
//             const persistedMonthlyPrice = catalogFeature.monthlyPrice ?? catalogFeature.price ?? fallbackRate.monthly;
//             const currentRate = pricingRates[feature.id]?.monthly ?? fallbackRate.monthly;
//             const yearlyPrice = pricingRates[feature.id]?.yearly ?? catalogFeature.yearlyPrice ?? fallbackRate.yearly;
//             if (feature.price !== persistedMonthlyPrice) {
//               await saveCatalogItem("feature", {
//                 ...catalogFeature,
//                 price: feature.price,
//                 monthlyPrice: feature.price,
//                 yearlyPrice,
//               });
//             }
//             if (feature.price !== currentRate) {
//               savePricingRate(feature.id, { monthly: feature.price, yearly: yearlyPrice });
//             }
//           }
//         }
//       }

//       const payload = {
//         productId,
//         productName: product.name,
//         description: product.description,
//         templateName: templateName.trim(),
//         templateDescription: templateDescription.trim(),
//         modules,
//         selectedFeatures,
//         subtotal: summary.total,
//         discountType,
//         discountValue,
//         discountAmount,
//         finalPrice: Math.max(0, summary.total - discountAmount),
//       };

//       if (templateId) {
//         await updateProductMatrixTemplate(productId, templateId, payload, token ?? "");
//       } else {
//         await createProductMatrixTemplate(payload, token ?? "");
//       }

//       toast.success(templateId ? "Product Matrix template updated." : "Product Matrix template saved.");
//       navigate(`/super-admin/products/${productId}/matrix/templates`);
//     } catch (error) {
//       toast.error(error instanceof Error ? error.message : "Unable to save Product Matrix template.");
//     } finally {
//       setSaving(false);
//     }
//   };

//   if (catalogLoading) {
//     return <PageHeading eyebrow="Product catalogue" title="Loading Product Matrix" description="Loading the selected product and its features." />;
//   }

//   if (!product) {
//     return (
//       <PageHeading
//         eyebrow="Product catalogue"
//         title="Product not found"
//         description={catalogError ?? "This product is unavailable."}
//         action={<Button variant="secondary" onClick={() => navigate("/super-admin/products")}><ArrowLeft size={15} /> Back to Product Master</Button>}
//       />
//     );
//   }

//   if (templateLoading) {
//     return <PageHeading eyebrow="Product catalogue" title="Loading Product Matrix template" description="Loading the selected template configuration." />;
//   }

//   if (templateError) {
//     return (
//       <PageHeading
//         eyebrow="Product catalogue"
//         title="Unable to load template"
//         description={templateError}
//         action={<Button variant="secondary" onClick={() => navigate(`/super-admin/products/${productId}/matrix/templates`)}>Back to Templates</Button>}
//       />
//     );
//   }

//   return (
//     <div className="pm-page">
//       <style>{productMatrixStyles}</style>
//       <div className="pm-breadcrumb">
//         Module Management <span>›</span> Product Matrix
//       </div>

//       <div className="pm-header">
//         <div>
//           <div className="pm-title-icon"><Boxes size={25} /></div>
//           <div>
//             <h2>Product Matrix</h2>
//             <p>Manage product, modules, sub-modules, features and pricing.</p>
//           </div>
//         </div>
//         <div className="flex flex-wrap gap-2">
//           <Button variant="secondary" onClick={() => navigate(`/super-admin/products/${productId}/matrix/templates`)}>Templates</Button>
//           <Button variant="secondary" onClick={() => navigate("/super-admin/products")}><ArrowLeft size={15} /> Back to Product Master</Button>
//         </div>
//       </div>

//       <div className="pm-card">
//         <ProductInfo
//           productName={product.name}
//           description={product.description}
//         />

//         <PriceSummary
//           total={summary.total}
//           discountType={discountType}
//           discountValue={discountValue}
//           onDiscountTypeChange={setDiscountType}
//           onDiscountValueChange={setDiscountValue}
//           moduleCount={summary.moduleCount}
//           subModuleCount={summary.subModuleCount}
//           featureCount={summary.featureCount}
//         />

//         <div className="pm-template-fields">
//           <div className="pm-field">
//             <label htmlFor="pm-template-name">Template Name <span>*</span></label>
//             <input
//               id="pm-template-name"
//               required
//               maxLength={191}
//               value={templateName}
//               onChange={(event) => setTemplateName(event.target.value)}
//               placeholder="Enter template name"
//             />
//           </div>
//           <div className="pm-field">
//             <label htmlFor="pm-template-description">Template Description <span>*</span></label>
//             <textarea
//               id="pm-template-description"
//               required
//               value={templateDescription}
//               onChange={(event) => setTemplateDescription(event.target.value)}
//               placeholder="Enter template description"
//               rows={3}
//             />
//           </div>
//         </div>

//         <div className="pm-section-heading">
//           <div>
//             <h3>Module Configuration</h3>
//             <p>Select the modules, sub-modules and features for this product.</p>
//           </div>
//         </div>

//         {modules.some((module) => module.subModules.some((submodule) => submodule.features.length > 0))
//           ? <ModuleTable modules={modules} onFeatureToggle={toggleFeature} onPriceChange={updatePrice} />
//           : <p className="py-8 text-center text-sm text-slate-400">No features have been added to this product.</p>}

//         <div className="pm-save-section">
//           <button
//             type="button"
//             className="pm-save-button"
//             onClick={() => void handleSave()}
//             disabled={saving || templateLoading}
//           >
//             {saving ? "Saving..." : templateId ? "Update Template" : "Save Template"}
//           </button>
//         </div>
//       </div>
//     </div>
//   );
// }


export default function ProductMatrixPage() {
  const { productId = "" } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const templateId = searchParams.get("templateId");

  const { token } = useSelector((state: RootState) => state.auth);

  const {
    products,
    modules: catalogModules,
    submodules,
    features,
    pricingRates,
    catalogLoading,
    catalogError,
    saveCatalogItem,
    savePricingRate,
  } = useSuperAdmin();

  const product = products.find((item) => item.id === productId);

  const [modules, setModules] = useState<ProductModule[]>([]);
  const [templateName, setTemplateName] = useState("");
  const [templateDescription, setTemplateDescription] = useState("");
  const [discountType, setDiscountType] = useState<DiscountType>("percentage");
  const [discountValue, setDiscountValue] = useState(0);
  const [saving, setSaving] = useState(false);

  // Total saved templates count
  const [templateCount, setTemplateCount] = useState(0);

  const [templateLoading, setTemplateLoading] = useState(Boolean(templateId));
  const [templateError, setTemplateError] = useState<string | null>(null);

  // Fetch saved templates count using existing API
  useEffect(() => {
    let active = true;

    const fetchTemplateCount = async () => {
      if (!productId || !token) {
        setTemplateCount(0);
        return;
      }

      try {
        const templates = await listProductMatrixTemplates(
          productId,
          token
        );

        if (active) {
          setTemplateCount(templates.length);
        }
      } catch (error) {
        console.error("Failed to load template count:", error);

        if (active) {
          setTemplateCount(0);
        }
      }
    };

    void fetchTemplateCount();

    return () => {
      active = false;
    };
  }, [productId, token]);

  const productMatrixModules = useMemo<ProductModule[]>(
    () =>
      catalogModules
        .filter((module) => module.parentProductId === productId)
        .map((module) => ({
          id: module.id,
          name: module.name,
          subModules: submodules
            .filter((submodule) => submodule.parentModuleId === module.id)
            .map((submodule) => ({
              id: submodule.id,
              name: submodule.name,
              features: features
                .filter((feature) => feature.parentSubmoduleId === submodule.id && feature.status === "Active")
                .map((feature) => ({
                  id: feature.id,
                  name: feature.name,
                  price:
                    pricingRates[feature.id]?.monthly ??
                    defaultPricingRate(
                      "Features",
                      feature,
                      features.indexOf(feature)
                    ).monthly,
                  selected: false,
                })),
            })),
        })),
    [catalogModules, submodules, features, pricingRates, productId]
  );

  useEffect(() => {
    setModules((current) =>
      productMatrixModules.map((module) => {
        const currentModule = current.find(
          (item) => item.id === module.id
        );

        return {
          ...module,
          subModules: module.subModules.map((submodule) => {
            const currentSubmodule = currentModule?.subModules.find(
              (item) => item.id === submodule.id
            );

            return {
              ...submodule,
              features: submodule.features.map((feature) => {
                const currentFeature = currentSubmodule?.features.find(
                  (item) => item.id === feature.id
                );

                return {
                  ...feature,
                  selected: currentFeature?.selected ?? feature.selected,
                  price: currentFeature?.price ?? feature.price,
                };
              }),
            };
          }),
        };
      })
    );
  }, [productMatrixModules]);

  // Load existing template
  useEffect(() => {
    let active = true;

    if (!templateId) {
      setTemplateName("");
      setTemplateDescription("");
      setDiscountType("percentage");
      setDiscountValue(0);
      setTemplateError(null);
      setTemplateLoading(false);

      return () => {
        active = false;
      };
    }

    if (catalogLoading) {
      return () => {
        active = false;
      };
    }

    setTemplateLoading(true);
    setTemplateError(null);

    void getProductMatrixTemplate(productId, templateId, token ?? "")
      .then((template) => {
        if (!active) return;

        if (!Array.isArray(template.modules)) {
          throw new Error(
            "The saved template contains invalid module data."
          );
        }

        setTemplateName(template.templateName);
        setTemplateDescription(template.templateDescription ?? "");
        const activeFeatureIds = new Set(
          features.filter((feature) => feature.status === "Active").map((feature) => feature.id)
        );
        setModules(template.modules.map((module) => ({
          ...module,
          subModules: module.subModules.map((submodule) => ({
            ...submodule,
            features: submodule.features.filter((feature) => activeFeatureIds.has(feature.id)),
          })),
        })));
        setDiscountType(template.discountType);
        setDiscountValue(Number(template.discountValue));
      })
      .catch((error: unknown) => {
        if (active) {
          const message =
            error instanceof Error
              ? error.message
              : "Unable to load Product Matrix template.";

          setTemplateError(message);
          toast.error(message);
        }
      })
      .finally(() => {
        if (active) setTemplateLoading(false);
      });

    return () => {
      active = false;
    };
  }, [catalogLoading, features, productId, templateId, token]);

  // Calculate selected counts and price
  const summary = useMemo(() => {
    let total = 0;
    let featureCount = 0;
    let subModuleCount = 0;
    let moduleCount = 0;

    modules.forEach((module) => {
      let moduleHasSelection = false;

      module.subModules.forEach((submodule) => {
        const selected = submodule.features.filter(
          (feature) => feature.selected
        );

        if (selected.length > 0) {
          subModuleCount += 1;
          moduleHasSelection = true;
        }

        selected.forEach((feature) => {
          total += feature.price;
          featureCount += 1;
        });
      });

      if (moduleHasSelection) {
        moduleCount += 1;
      }
    });

    return {
      total,
      featureCount,
      subModuleCount,
      moduleCount,
    };
  }, [modules]);

  const toggleFeature = (featureId: string) => {
    setModules((current) =>
      current.map((module) => ({
        ...module,
        subModules: module.subModules.map((submodule) => ({
          ...submodule,
          features: submodule.features.map((feature) =>
            feature.id === featureId
              ? { ...feature, selected: !feature.selected }
              : feature
          ),
        })),
      }))
    );
  };

  const updatePrice = (featureId: string, price: number) => {
    setModules((current) =>
      current.map((module) => ({
        ...module,
        subModules: module.subModules.map((submodule) => ({
          ...submodule,
          features: submodule.features.map((feature) =>
            feature.id === featureId
              ? { ...feature, price }
              : feature
          ),
        })),
      }))
    );
  };

  // Save template
  const handleSave = async () => {
    if (!product) {
      toast.error("The selected product is unavailable.");
      return;
    }

    if (!templateName.trim() || !templateDescription.trim()) {
      toast.error("Template name and description are required.");
      return;
    }

    const selectedFeatures = modules.flatMap((module) =>
      module.subModules.flatMap((submodule) =>
        submodule.features
          .filter((feature) => feature.selected)
          .map((feature) => ({
            module: module.name,
            subModule: submodule.name,
            featureId: feature.id,
            featureName: feature.name,
            price: feature.price,
          }))
      )
    );

    if (selectedFeatures.length === 0) {
      toast.error("Select at least one feature.");
      return;
    }

    setSaving(true);

    try {
      const discountAmount =
        discountType === "percentage"
          ? summary.total *
            Math.min(100, Math.max(0, discountValue)) / 100
          : Math.min(summary.total, Math.max(0, discountValue));

      for (const module of modules) {
        for (const submodule of module.subModules) {
          for (const feature of submodule.features) {
            const catalogFeature = features.find(
              (item) => item.id === feature.id
            );

            if (!catalogFeature) {
              throw new Error(
                `Feature "${feature.name}" no longer exists in the catalogue.`
              );
            }

            const fallbackRate = defaultPricingRate(
              "Features",
              catalogFeature,
              features.indexOf(catalogFeature)
            );

            const persistedMonthlyPrice =
              catalogFeature.monthlyPrice ??
              catalogFeature.price ??
              fallbackRate.monthly;

            const currentRate =
              pricingRates[feature.id]?.monthly ??
              fallbackRate.monthly;

            const yearlyPrice =
              pricingRates[feature.id]?.yearly ??
              catalogFeature.yearlyPrice ??
              fallbackRate.yearly;

            if (feature.price !== persistedMonthlyPrice) {
              await saveCatalogItem("feature", {
                ...catalogFeature,
                price: feature.price,
                monthlyPrice: feature.price,
                yearlyPrice,
              });
            }

            if (feature.price !== currentRate) {
              savePricingRate(feature.id, {
                monthly: feature.price,
                yearly: yearlyPrice,
              });
            }
          }
        }
      }

      const payload = {
        productId,
        productName: product.name,
        description: product.description,
        templateName: templateName.trim(),
        templateDescription: templateDescription.trim(),
        modules,
        selectedFeatures,
        subtotal: summary.total,
        discountType,
        discountValue,
        discountAmount,
        finalPrice: Math.max(0, summary.total - discountAmount),
      };

      if (templateId) {
        await updateProductMatrixTemplate(
          productId,
          templateId,
          payload,
          token ?? ""
        );
      } else {
        await createProductMatrixTemplate(payload, token ?? "");
      }

      toast.success(
        templateId
          ? "Product Matrix template updated."
          : "Product Matrix template saved."
      );

      navigate(
        `/super-admin/products/${productId}/matrix/templates`
      );
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Unable to save Product Matrix template."
      );
    } finally {
      setSaving(false);
    }
  };

  if (catalogLoading) {
    return (
      <PageHeading
        eyebrow="Product catalogue"
        title="Loading Product Matrix"
        description="Loading the selected product and its features."
      />
    );
  }

  if (!product) {
    return (
      <PageHeading
        eyebrow="Product catalogue"
        title="Product not found"
        description={catalogError ?? "This product is unavailable."}
        action={
          <Button
            variant="secondary"
            onClick={() => navigate("/super-admin/products")}
          >
            <ArrowLeft size={15} /> Back to Product Master
          </Button>
        }
      />
    );
  }

  if (templateLoading) {
    return (
      <PageHeading
        eyebrow="Product catalogue"
        title="Loading Product Matrix template"
        description="Loading the selected template configuration."
      />
    );
  }

  if (templateError) {
    return (
      <PageHeading
        eyebrow="Product catalogue"
        title="Unable to load template"
        description={templateError}
        action={
          <Button
            variant="secondary"
            onClick={() =>
              navigate(
                `/super-admin/products/${productId}/matrix/templates`
              )
            }
          >
            Back to Templates
          </Button>
        }
      />
    );
  }

  return (
    <div className="pm-page">
      <style>{productMatrixStyles}</style>

      <div className="pm-breadcrumb">
        Module Management <span>›</span> Product Matrix
      </div>

      <div className="pm-header">
        <div>
          <div className="pm-title-icon">
            <Boxes size={25} />
          </div>

          <div>
            <h2>Product Matrix</h2>
            <p>
              Manage product, modules, sub-modules, features and pricing.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">

          {/* Templates Button with Saved Count */}
          <Button
            variant="secondary"
            onClick={() =>
              navigate(
                `/super-admin/products/${productId}/matrix/templates`
              )
            }
          >
            Templates

            <span className="ml-2 rounded-full bg-violet-100 px-2 py-0.5 text-xs font-bold text-violet-700">
              {templateCount}
            </span>
          </Button>

          <Button
            variant="secondary"
            onClick={() => navigate("/super-admin/products")}
          >
            <ArrowLeft size={15} />
            Back to Product Master
          </Button>
        </div>
      </div>

      <div className="pm-card">

        <ProductInfo
          productName={product.name}
          description={product.description}
        />

        <PriceSummary
          total={summary.total}
          discountType={discountType}
          discountValue={discountValue}
          onDiscountTypeChange={setDiscountType}
          onDiscountValueChange={setDiscountValue}
          moduleCount={summary.moduleCount}
          subModuleCount={summary.subModuleCount}
          featureCount={summary.featureCount}
        />

        <div className="pm-template-fields">
          <div className="pm-field">
            <label htmlFor="pm-template-name">
              Template Name <span>*</span>
            </label>

            <input
              id="pm-template-name"
              required
              maxLength={191}
              value={templateName}
              onChange={(event) =>
                setTemplateName(event.target.value)
              }
              placeholder="Enter template name"
            />
          </div>

          <div className="pm-field">
            <label htmlFor="pm-template-description">
              Template Description <span>*</span>
            </label>

            <textarea
              id="pm-template-description"
              required
              value={templateDescription}
              onChange={(event) =>
                setTemplateDescription(event.target.value)
              }
              placeholder="Enter template description"
              rows={3}
            />
          </div>
        </div>

        <div className="pm-section-heading">
          <div>
            <h3>Module Configuration</h3>
            <p>
              Select the modules, sub-modules and features for this product.
            </p>
          </div>
        </div>

        {modules.some((module) =>
          module.subModules.some(
            (submodule) => submodule.features.length > 0
          )
        ) ? (
          <ModuleTable
            modules={modules}
            onFeatureToggle={toggleFeature}
            onPriceChange={updatePrice}
          />
        ) : (
          <p className="py-8 text-center text-sm text-slate-400">
            No features have been added to this product.
          </p>
        )}

        <div className="pm-save-section">
          <button
            type="button"
            className="pm-save-button"
            onClick={() => void handleSave()}
            disabled={saving || templateLoading}
          >
            {saving
              ? "Saving..."
              : templateId
                ? "Update Template"
                : "Save Template"}
          </button>
        </div>

      </div>
    </div>
  );
}
