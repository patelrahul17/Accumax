export type CatalogKind = "module" | "submodule" | "feature";
export type RecordStatus = "Active" | "Inactive";

export interface Product {
  id: string;
  name: string;
  description: string;
  owner: string;
  displayOrder: number;
  status: RecordStatus;
}

export interface CatalogItem {
  id: string;
  name: string;
  code: string;
  description: string;
  icon: string;
  displayOrder: number;
  status: RecordStatus;
  parentProductId?: string;
  parentModuleId?: string;
  parentSubmoduleId?: string;
  price?: number;
  monthlyPrice?: number;
  yearlyPrice?: number;
}

export interface Customer {
  id: string;
  companyName: string;
  contactName: string;
  email: string;
  mobile: string;
  plan: string;
  status: "Active" | "Trial" | "Suspended";
  registrationDate: string;
  modules: string[];
  selectedConfiguration?: CustomerModuleSelection[];
  address?: string;
  gstNumber?: string;
  productId?: string;
  productName?: string;
  planId?: string;
}

export interface CustomerModuleSelection {
  moduleId: string;
  moduleName: string;
  submodules: {
    submoduleId: string;
    submoduleName: string;
    features: {
      featureId: string;
      featureName: string;
    }[];
  }[];
}

export interface Plan {
  id: string;
  name: string;
  description: string;
  modules: string[];
  submodules: number;
  features: number;
  monthlyPrice: number;
  yearlyPrice: number;
  status: RecordStatus;
}

export interface PricingRate {
  monthly: number;
  yearly: number;
}

export interface PricingSettings {
  additionalFeatureCharge: number;
  defaultDiscount: number;
}

export type QuotationStatus = "Draft" | "Sent" | "Accepted" | "Declined";
export type QuotationItemKind = "plan" | "module" | "submodule" | "feature";

export interface QuotationLineItem {
  id: string;
  catalogItemId?: string;
  kind: QuotationItemKind;
  name: string;
  description: string;
  unit: string;
  quantity: number;
  rate: number;
  discount: number;
  tax: number;
}

export interface SuperAdminQuotation {
  id: string;
  quotationNumber: string;
  productId?: string;
  productName?: string;
  templateId?: string | null;
  templateName?: string | null;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerMobile: string;
  planId: string;
  planName: string;
  billingCycle: "Monthly" | "Yearly";
  quotationDate: string;
  expiryDate: string;
  salesPerson: string;
  currencyCode: string;
  taxTreatment: "Standard" | "Zero-rated" | "Exempt" | "Reverse Charge" | "Out of scope";
  status: QuotationStatus;
  items: QuotationLineItem[];
  notes: string;
  createdAt: string;
}

export interface Subscription {
  id: string;
  customerId: string;
  customerName: string;
  plan: string;
  startDate: string;
  expiryDate: string;
  amount: number;
  status: "Active" | "Expired" | "Pending" | "Suspended";
  renewal: "Auto-renew" | "Manual" | "Not applicable";
  billingCycle?: "Monthly" | "Yearly";
  discount?: number;
}

export interface Activity {
  id: string;
  action: string;
  actor: string;
  target: string;
  date: string;
  type: "Customer" | "Module" | "Subscription" | "Security";
}
