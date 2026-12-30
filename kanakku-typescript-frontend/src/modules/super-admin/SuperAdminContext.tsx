import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { useSelector } from "react-redux";
import type { RootState } from "../../store";
import { initialPlans } from "./mockData";
import { SuperAdminContext } from "./superAdminStore";
import {
  deleteCatalogItemApi,
  deleteProductApi,
  fetchCatalogItems,
  fetchProducts,
  saveCatalogItemApi,
  saveProductApi,
} from "./superAdminCatalogApi";
import { deleteQuotationApi, fetchQuotations, saveQuotationApi } from "./superAdminQuotationApi";
import { createSuperAdminCustomer, fetchSuperAdminCustomers, updateSuperAdminCustomerStatus } from "./superAdminCustomerApi";
import type {
  CatalogItem,
  CatalogKind,
  Customer,
  Plan,
  Product,
  PricingRate,
  PricingSettings,
  Subscription,
  SuperAdminQuotation,
} from "./types";

export function SuperAdminProvider({ children }: { children: ReactNode }) {
  const { token } = useSelector((state: RootState) => state.auth);
  const [products, setProducts] = useState<Product[]>([]);
  const [modules, setModules] = useState<CatalogItem[]>([]);
  const [submodules, setSubmodules] = useState<CatalogItem[]>([]);
  const [features, setFeatures] = useState<CatalogItem[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerLoading, setCustomerLoading] = useState(true);
  const [customerError, setCustomerError] = useState<string | null>(null);
  const [plans, setPlans] = useState(initialPlans);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [quotations, setQuotations] = useState<SuperAdminQuotation[]>([]);
  const [quotationLoading, setQuotationLoading] = useState(true);
  const [quotationError, setQuotationError] = useState<string | null>(null);
  const [pricingRates, setPricingRates] = useState<Record<string, PricingRate>>({});
  const [pricingSettings, setPricingSettings] = useState<PricingSettings>({ additionalFeatureCharge: 99, defaultDiscount: 10 });

  useEffect(() => {
    let active = true;
    if (!token) {
      setCatalogLoading(false);
      setCatalogError("Sign in to load the product catalogue.");
      return () => { active = false; };
    }

    setCatalogLoading(true);
    setCatalogError(null);
    Promise.all([
      fetchProducts(token),
      fetchCatalogItems(token, "module"),
      fetchCatalogItems(token, "submodule"),
      fetchCatalogItems(token, "feature"),
    ]).then(([nextProducts, nextModules, nextSubmodules, nextFeatures]) => {
      if (!active) return;
      setProducts(nextProducts);
      setModules(nextModules);
      setSubmodules(nextSubmodules);
      setFeatures(nextFeatures);
    }).catch((error: unknown) => {
      if (!active) return;
      const message = error instanceof Error ? error.message : "Unable to load the product catalogue.";
      setCatalogError(message);
      console.error("Failed to load Super Admin product catalogue:", error);
    }).finally(() => {
      if (active) setCatalogLoading(false);
    });

    return () => { active = false; };
  }, [token]);

  useEffect(() => {
    let active = true;
    if (!token) {
      setCustomers([]);
      setSubscriptions([]);
      setCustomerLoading(false);
      setCustomerError("Sign in to load customers.");
      return () => { active = false; };
    }

    setCustomerLoading(true);
    setCustomerError(null);
    fetchSuperAdminCustomers(token).then(({ customers: nextCustomers, subscriptions: nextSubscriptions }) => {
      if (!active) return;
      setCustomers(nextCustomers);
      setSubscriptions(nextSubscriptions);
    }).catch((error: unknown) => {
      if (!active) return;
      const message = error instanceof Error ? error.message : "Unable to load customers.";
      setCustomerError(message);
      console.error("Failed to load Super Admin customers:", error);
    }).finally(() => {
      if (active) setCustomerLoading(false);
    });

    return () => { active = false; };
  }, [token]);

  useEffect(() => {
    let active = true;
    if (!token) {
      setQuotations([]);
      setQuotationLoading(false);
      setQuotationError("Sign in to load quotations.");
      return () => { active = false; };
    }

    setQuotationLoading(true);
    setQuotationError(null);
    fetchQuotations(token).then((nextQuotations) => {
      if (active) setQuotations(nextQuotations);
    }).catch((error: unknown) => {
      if (!active) return;
      const message = error instanceof Error ? error.message : "Unable to load quotations.";
      setQuotationError(message);
      console.error("Failed to load Super Admin quotations:", error);
    }).finally(() => {
      if (active) setQuotationLoading(false);
    });

    return () => { active = false; };
  }, [token]);

  const saveProduct = async (product: Product): Promise<Product> => {
    if (!token) throw new Error("Sign in to save products.");
    const savedProduct = await saveProductApi(product, token);
    setProducts((items) => items.some((item) => item.id === savedProduct.id)
      ? items.map((item) => item.id === savedProduct.id ? savedProduct : item)
      : [...items, savedProduct]);
    return savedProduct;
  };

  const deleteProduct = async (id: string): Promise<void> => {
    if (!token) throw new Error("Sign in to delete products.");
    await deleteProductApi(id, token);
    setProducts((items) => items.filter((item) => item.id !== id));
    setModules((items) => items.filter((item) => item.parentProductId !== id));
    setSubmodules((items) => items.filter((item) => item.parentProductId !== id));
    setFeatures((items) => items.filter((item) => item.parentProductId !== id));
  };

  const saveCatalogItem = async (kind: CatalogKind, item: CatalogItem): Promise<CatalogItem> => {
    if (!token) throw new Error("Sign in to save catalogue items.");
    const savedItem = await saveCatalogItemApi(kind, item, token);
    const update = (items: CatalogItem[]) => items.some((entry) => entry.id === savedItem.id)
      ? items.map((entry) => entry.id === savedItem.id ? savedItem : entry)
      : [...items, savedItem];
    if (kind === "module") setModules(update);
    if (kind === "submodule") setSubmodules(update);
    if (kind === "feature") setFeatures(update);
    return savedItem;
  };

  const deleteCatalogItem = async (kind: CatalogKind, id: string): Promise<void> => {
    if (!token) throw new Error("Sign in to delete catalogue items.");
    await deleteCatalogItemApi(kind, id, token);
    if (kind === "module") {
      setModules((items) => items.filter((item) => item.id !== id));
      setSubmodules((items) => items.filter((item) => item.parentModuleId !== id));
      setFeatures((items) => items.filter((item) => item.parentModuleId !== id));
    }
    if (kind === "submodule") {
      setSubmodules((items) => items.filter((item) => item.id !== id));
      setFeatures((items) => items.filter((item) => item.parentSubmoduleId !== id));
    }
    if (kind === "feature") setFeatures((items) => items.filter((item) => item.id !== id));
  };

  const savePlan = (plan: Plan) => {
    setPlans((items) => items.some((item) => item.id === plan.id)
      ? items.map((item) => item.id === plan.id ? plan : item)
      : [...items, plan]);
  };

  const addCustomer = async (customer: Customer, subscription: Subscription): Promise<void> => {
    if (!token) throw new Error("Sign in to create customers.");
    const saved = await createSuperAdminCustomer(customer, subscription, token);
    setCustomers((items) => [saved.customer, ...items]);
    setSubscriptions((items) => [saved.subscription, ...items]);
  };

  const updateCustomer = async (customer: Customer): Promise<void> => {
    if (!token) throw new Error("Sign in to update customers.");
    const savedCustomer = await updateSuperAdminCustomerStatus(customer.id, customer.status, token);
    setCustomers((items) => items.map((item) => item.id === savedCustomer.id ? savedCustomer : item));
  };

  const savePricingRate = (id: string, rate: PricingRate) => {
    setPricingRates((items) => ({ ...items, [id]: rate }));
  };

  const savePricingSettings = (settings: PricingSettings) => {
    setPricingSettings(settings);
  };

  const saveQuotation = async (quotation: SuperAdminQuotation): Promise<SuperAdminQuotation> => {
    if (!token) throw new Error("Sign in to save quotations.");
    const isExisting = quotations.some((item) => item.id === quotation.id);
    const savedQuotation = await saveQuotationApi(quotation, isExisting, token);
    setQuotations((items) => items.some((item) => item.id === savedQuotation.id)
      ? items.map((item) => item.id === savedQuotation.id ? savedQuotation : item)
      : [savedQuotation, ...items]);
    return savedQuotation;
  };

  const deleteQuotation = async (id: string): Promise<void> => {
    if (!token) throw new Error("Sign in to delete quotations.");
    await deleteQuotationApi(id, token);
    setQuotations((items) => items.filter((item) => item.id !== id));
  };

  return (
    <SuperAdminContext.Provider value={{
      products, modules, submodules, features, catalogLoading, catalogError, customers, customerLoading, customerError, plans, subscriptions, quotations, quotationLoading, quotationError, pricingRates, pricingSettings,
      saveProduct, deleteProduct, saveCatalogItem, deleteCatalogItem, savePlan, addCustomer, updateCustomer,
      savePricingRate, savePricingSettings, saveQuotation, deleteQuotation,
    }}>
      {children}
    </SuperAdminContext.Provider>
  );
}
