import axios from "axios";
import Constants from "../../constants/api";
import type { Customer, CustomerModuleSelection, Subscription } from "./types";

type CustomerRecord = Omit<Customer, "status" | "modules" | "selectedConfiguration" | "registrationDate" | "plan"> & {
  productId: string | number | null;
  planName: string;
  status: string;
  modules: unknown;
  selectedConfiguration: unknown;
  registrationDate: string;
};

type SubscriptionRecord = Omit<Subscription, "status" | "renewal" | "amount" | "plan"> & {
  planName: string;
  status: string;
  renewal: string;
  amount: number | string;
  discount?: number | string;
};

type CustomerListResponse = {
  customers: CustomerRecord[];
  subscriptions: SubscriptionRecord[];
};

function headers(token: string) {
  return { Authorization: `Bearer ${token}` };
}

function getData<T>(response: { data?: { data?: T; message?: string } }): T {
  if (response.data?.data === undefined) {
    throw new Error(response.data?.message ?? "The customer API returned an invalid response.");
  }
  return response.data.data;
}

function mapCustomer(record: CustomerRecord): Customer {
  return {
    ...record,
    id: String(record.id),
    productId: record.productId === null ? undefined : String(record.productId),
    plan: record.planName,
    status: record.status as Customer["status"],
    registrationDate: record.registrationDate.slice(0, 10),
    modules: Array.isArray(record.modules) ? record.modules.filter((value): value is string => typeof value === "string") : [],
    selectedConfiguration: Array.isArray(record.selectedConfiguration)
      ? record.selectedConfiguration as CustomerModuleSelection[]
      : [],
  };
}

function mapSubscription(record: SubscriptionRecord): Subscription {
  return {
    ...record,
    id: String(record.id),
    plan: record.planName,
    amount: Number(record.amount),
    discount: record.discount === undefined ? 0 : Number(record.discount),
    status: record.status as Subscription["status"],
    renewal: record.renewal as Subscription["renewal"],
    startDate: record.startDate.slice(0, 10),
    expiryDate: record.expiryDate.slice(0, 10),
  };
}

function errorMessage(error: unknown): string {
  if (axios.isAxiosError<{ message?: string }>(error)) {
    return error.response?.data?.message ?? error.message;
  }
  return error instanceof Error ? error.message : "Customer request failed.";
}

const endpoint = `${Constants.SUPER_ADMIN_CATALOG_URL}/customers`;

export async function fetchSuperAdminCustomers(token: string): Promise<{ customers: Customer[]; subscriptions: Subscription[] }> {
  try {
    const response = await axios.get(endpoint, { headers: headers(token) });
    const data = getData<CustomerListResponse>(response);
    if (!Array.isArray(data.customers) || !Array.isArray(data.subscriptions)) {
      throw new Error("The customer API returned an invalid list.");
    }
    return { customers: data.customers.map(mapCustomer), subscriptions: data.subscriptions.map(mapSubscription) };
  } catch (error) {
    throw new Error(errorMessage(error));
  }
}

export async function createSuperAdminCustomer(
  customer: Customer,
  subscription: Subscription,
  token: string,
): Promise<{ customer: Customer; subscription: Subscription }> {
  try {
    const response = await axios.post(endpoint, { customer, subscription }, { headers: headers(token) });
    const data = getData<{ customer: CustomerRecord; subscription: SubscriptionRecord }>(response);
    return { customer: mapCustomer(data.customer), subscription: mapSubscription(data.subscription) };
  } catch (error) {
    throw new Error(errorMessage(error));
  }
}

export async function updateSuperAdminCustomerStatus(
  id: string,
  status: Customer["status"],
  token: string,
): Promise<Customer> {
  try {
    const response = await axios.patch(`${endpoint}/${id}/status`, { status }, { headers: headers(token) });
    return mapCustomer(getData<CustomerRecord>(response));
  } catch (error) {
    throw new Error(errorMessage(error));
  }
}