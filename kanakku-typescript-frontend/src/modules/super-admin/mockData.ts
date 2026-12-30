
import type {
  Activity,
  CatalogItem,
  Customer,
  Plan,
  Product,
  Subscription,
  SuperAdminQuotation
} from "./types";

// Product Master - Dynamic API data
export const initialProducts: Product[] = [];

// Module Master - Dynamic API data
export const initialModules: CatalogItem[] = [];

// Submodule Master - Dynamic API data
export const initialSubmodules: CatalogItem[] = [];

// Feature Master - Dynamic API data
export const initialFeatures: CatalogItem[] = [];

export const initialCustomers: Customer[] = [
];

export const initialPlans: Plan[] = [
  {
    id: "basic",
    name: "Basic",
    description: "A simple start for growing teams.",
    modules: ["HRMS"],
    submodules: 4,
    features: 8,
    monthlyPrice: 999,
    yearlyPrice: 9990,
    status: "Active"
  },
  {
    id: "standard",
    name: "Standard",
    description: "More tools for teams ready to scale.",
    modules: ["HRMS", "Accounts"],
    submodules: 8,
    features: 18,
    monthlyPrice: 1999,
    yearlyPrice: 19990,
    status: "Active"
  },
  {
    id: "premium",
    name: "Premium",
    description: "The complete workspace for your business.",
    modules: ["HRMS", "Accounts", "Inventory", "Asset"],
    submodules: 16,
    features: 42,
    monthlyPrice: 3999,
    yearlyPrice: 39990,
    status: "Active"
  },
  {
    id: "custom",
    name: "Custom",
    description: "A tailored plan built around your needs.",
    modules: ["Choose modules"],
    submodules: 0,
    features: 0,
    monthlyPrice: 0,
    yearlyPrice: 0,
    status: "Active"
  }
];

export const initialQuotations: SuperAdminQuotation[] = [
  {
    id: "quote-5",
    quotationNumber: "SA-QT-000005",
    customerId: "customer-1",
    customerName: "Northstar Labs",
    customerEmail: "aarav@northstar.example",
    customerMobile: "+91 98765 43210",
    planId: "premium",
    planName: "Premium",
    billingCycle: "Yearly",
    quotationDate: "2026-12-02",
    expiryDate: "2027-01-01",
    salesPerson: "Platform Admin",
    currencyCode: "INR",
    taxTreatment: "Standard",
    status: "Draft",
    items: [
      {
        id: "quote-5-plan",
        kind: "plan",
        name: "Premium Plan - Yearly",
        description: "HRMS, Accounts, Inventory and Asset",
        unit: "year",
        quantity: 1,
        rate: 39990,
        discount: 0,
        tax: 18
      }
    ],
    notes: "Annual subscription renewal.",
    createdAt: "2026-12-02T10:42:00.000Z"
  },
  {
    id: "quote-4",
    quotationNumber: "SA-QT-000004",
    customerId: "customer-2",
    customerName: "Olive & Oak Studio",
    customerEmail: "mira@oliveoak.example",
    customerMobile: "+91 98220 11223",
    planId: "standard",
    planName: "Standard",
    billingCycle: "Yearly",
    quotationDate: "2026-12-01",
    expiryDate: "2026-12-31",
    salesPerson: "Platform Admin",
    currencyCode: "INR",
    taxTreatment: "Standard",
    status: "Sent",
    items: [
      {
        id: "quote-4-plan",
        kind: "plan",
        name: "Standard Plan - Yearly",
        description: "HRMS and Accounts",
        unit: "year",
        quantity: 1,
        rate: 19990,
        discount: 0,
        tax: 18
      }
    ],
    notes: "Annual subscription proposal.",
    createdAt: "2026-12-01T09:16:00.000Z"
  },
  {
    id: "quote-3",
    quotationNumber: "SA-QT-000003",
    customerId: "customer-3",
    customerName: "Brightpath Services",
    customerEmail: "rohan@brightpath.example",
    customerMobile: "+91 97654 32100",
    planId: "basic",
    planName: "Basic",
    billingCycle: "Monthly",
    quotationDate: "2026-11-29",
    expiryDate: "2026-12-29",
    salesPerson: "Platform Admin",
    currencyCode: "INR",
    taxTreatment: "Standard",
    status: "Accepted",
    items: [
      {
        id: "quote-3-plan",
        kind: "plan",
        name: "Basic Plan - Monthly",
        description: "HRMS",
        unit: "month",
        quantity: 1,
        rate: 999,
        discount: 0,
        tax: 18
      }
    ],
    notes: "Monthly subscription.",
    createdAt: "2026-11-29T11:30:00.000Z"
  },
  {
    id: "quote-2",
    quotationNumber: "SA-QT-000002",
    customerId: "customer-4",
    customerName: "Cedar Works",
    customerEmail: "isha@cedarworks.example",
    customerMobile: "+91 98100 55667",
    planId: "premium",
    planName: "Premium",
    billingCycle: "Yearly",
    quotationDate: "2026-11-25",
    expiryDate: "2026-12-25",
    salesPerson: "Platform Admin",
    currencyCode: "INR",
    taxTreatment: "Standard",
    status: "Declined",
    items: [
      {
        id: "quote-2-plan",
        kind: "plan",
        name: "Premium Plan - Yearly",
        description: "HRMS and Asset",
        unit: "year",
        quantity: 1,
        rate: 39990,
        discount: 0,
        tax: 18
      }
    ],
    notes: "Annual subscription proposal.",
    createdAt: "2026-11-25T13:05:00.000Z"
  },
  {
    id: "quote-1",
    quotationNumber: "SA-QT-000001",
    customerId: "customer-5",
    customerName: "Bluebird Foods",
    customerEmail: "kabir@bluebird.example",
    customerMobile: "+91 98900 22110",
    planId: "standard",
    planName: "Standard",
    billingCycle: "Yearly",
    quotationDate: "2026-11-20",
    expiryDate: "2026-12-20",
    salesPerson: "Platform Admin",
    currencyCode: "INR",
    taxTreatment: "Standard",
    status: "Sent",
    items: [
      {
        id: "quote-1-plan",
        kind: "plan",
        name: "Standard Plan - Yearly",
        description: "Accounts and Inventory",
        unit: "year",
        quantity: 1,
        rate: 19990,
        discount: 0,
        tax: 18
      }
    ],
    notes: "Annual subscription proposal.",
    createdAt: "2026-11-20T08:30:00.000Z"
  }
];

export const initialSubscriptions: Subscription[] = [
];

export const initialActivities: Activity[] = [
  {
    id: "act-1",
    action: "New customer registered",
    actor: "Platform Admin",
    target: "Northstar Labs",
    date: "Today, 10:42 AM",
    type: "Customer"
  },
  {
    id: "act-2",
    action: "Subscription renewed",
    actor: "System",
    target: "Olive & Oak Studio",
    date: "Today, 09:16 AM",
    type: "Subscription"
  },
  {
    id: "act-3",
    action: "Feature updated",
    actor: "Platform Admin",
    target: "Biometric Integration",
    date: "Yesterday, 04:32 PM",
    type: "Module"
  },
  {
    id: "act-4",
    action: "Customer access suspended",
    actor: "Platform Admin",
    target: "Bluebird Foods",
    date: "Yesterday, 01:05 PM",
    type: "Security"
  }
];
