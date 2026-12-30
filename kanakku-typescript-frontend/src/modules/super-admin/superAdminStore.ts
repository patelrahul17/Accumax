import { createContext } from "react";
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

export interface SuperAdminState {
  products: Product[];
  modules: CatalogItem[];
  submodules: CatalogItem[];
  features: CatalogItem[];
  catalogLoading: boolean;
  catalogError: string | null;
  customers: Customer[];
  customerLoading: boolean;
  customerError: string | null;
  plans: Plan[];
  subscriptions: Subscription[];
  quotations: SuperAdminQuotation[];
  quotationLoading: boolean;
  quotationError: string | null;
  pricingRates: Record<string, PricingRate>;
  pricingSettings: PricingSettings;
  saveProduct: (product: Product) => Promise<Product>;
  deleteProduct: (id: string) => Promise<void>;
  saveCatalogItem: (kind: CatalogKind, item: CatalogItem) => Promise<CatalogItem>;
  deleteCatalogItem: (kind: CatalogKind, id: string) => Promise<void>;
  savePlan: (plan: Plan) => void;
  addCustomer: (customer: Customer, subscription: Subscription) => Promise<void>;
  updateCustomer: (customer: Customer) => Promise<void>;
  savePricingRate: (id: string, rate: PricingRate) => void;
  savePricingSettings: (settings: PricingSettings) => void;
  saveQuotation: (quotation: SuperAdminQuotation) => Promise<SuperAdminQuotation>;
  deleteQuotation: (id: string) => Promise<void>;
}

export const SuperAdminContext = createContext<SuperAdminState | null>(null);
