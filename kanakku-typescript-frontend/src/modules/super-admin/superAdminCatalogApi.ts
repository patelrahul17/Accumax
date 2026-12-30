import axios from "axios";
import Constants from "../../constants/api";
import type { CatalogItem, Product } from "./types";

type CatalogKind = "module" | "submodule" | "feature";
type CatalogRecord = {
  id: string;
  name: string;
  code: string;
  description: string;
  icon: string;
  displayOrder: number;
  status: "Active" | "Inactive";
  productId: string | number;
  moduleId?: string;
  submoduleId?: string;
  monthlyPrice: number | string;
  yearlyPrice: number | string;
};

function headers(token: string) {
  return { Authorization: `Bearer ${token}` };
}

function responseData<T>(response: { data?: { data?: T; message?: string } }): T {
  if (response.data?.data === undefined) {
    throw new Error(response.data?.message ?? "The catalogue API returned an invalid response.");
  }
  return response.data.data;
}

function mapCatalogItem(record: CatalogRecord): CatalogItem {
  const monthlyPrice = Number(record.monthlyPrice);
  const yearlyPrice = Number(record.yearlyPrice);
  return {
    id: record.id,
    name: record.name,
    code: record.code,
    description: record.description,
    icon: record.icon,
    displayOrder: record.displayOrder,
    status: record.status,
    parentProductId: String(record.productId),
    ...(record.moduleId ? { parentModuleId: record.moduleId } : {}),
    ...(record.submoduleId ? { parentSubmoduleId: record.submoduleId } : {}),
    monthlyPrice,
    yearlyPrice,
    price: monthlyPrice,
  };
}

function errorMessage(error: unknown): string {
  if (axios.isAxiosError<{ message?: string }>(error)) {
    return error.response?.data?.message ?? error.message;
  }
  return error instanceof Error ? error.message : "Catalogue request failed.";
}

async function getList<T>(path: string, token: string): Promise<T[]> {
  try {
    const response = await axios.get(path, { headers: headers(token) });
    const data = responseData<unknown>(response);
    if (!Array.isArray(data)) throw new Error("The catalogue API returned an invalid list.");
    return data as T[];
  } catch (error) {
    throw new Error(errorMessage(error));
  }
}

export async function fetchProducts(token: string): Promise<Product[]> {
  const products = await getList<Omit<Product, "id"> & { id: string | number }>(
    `${Constants.SUPER_ADMIN_CATALOG_URL}/products`,
    token,
  );
  return products.map((product) => ({ ...product, id: String(product.id) }));
}

export async function fetchCatalogItems(token: string, kind: CatalogKind): Promise<CatalogItem[]> {
  const path = `${Constants.SUPER_ADMIN_CATALOG_URL}/${kind === "module" ? "modules" : `${kind}s`}`;
  const records = await getList<CatalogRecord>(path, token);
  return records.map(mapCatalogItem);
}

export async function saveProductApi(product: Product, token: string): Promise<Product> {
  try {
    const path = `${Constants.SUPER_ADMIN_CATALOG_URL}/products`;
    const response = product.id
      ? await axios.put(`${path}/${product.id}`, product, { headers: headers(token) })
      : await axios.post(path, product, { headers: headers(token) });
    const savedProduct = responseData<Omit<Product, "id"> & { id: string | number }>(response);
    return { ...savedProduct, id: String(savedProduct.id) };
  } catch (error) {
    throw new Error(errorMessage(error));
  }
}

export async function deleteProductApi(id: string, token: string): Promise<void> {
  try {
    await axios.delete(`${Constants.SUPER_ADMIN_CATALOG_URL}/products/${id}`, { headers: headers(token) });
  } catch (error) {
    throw new Error(errorMessage(error));
  }
}

export async function saveCatalogItemApi(kind: CatalogKind, item: CatalogItem, token: string): Promise<CatalogItem> {
  const path = `${Constants.SUPER_ADMIN_CATALOG_URL}/${kind === "module" ? "modules" : `${kind}s`}`;
  const payload = {
    name: item.name,
    code: item.code,
    description: item.description,
    icon: item.icon,
    displayOrder: item.displayOrder,
    status: item.status,
    productId: item.parentProductId,
    ...(item.parentModuleId ? { moduleId: item.parentModuleId } : {}),
    ...(item.parentSubmoduleId ? { submoduleId: item.parentSubmoduleId } : {}),
    monthlyPrice: item.monthlyPrice ?? item.price ?? 0,
    yearlyPrice: item.yearlyPrice ?? (item.monthlyPrice ?? item.price ?? 0) * 10,
  };
  try {
    const response = item.id
      ? await axios.put(`${path}/${item.id}`, payload, { headers: headers(token) })
      : await axios.post(path, payload, { headers: headers(token) });
    return mapCatalogItem(responseData<CatalogRecord>(response));
  } catch (error) {
    throw new Error(errorMessage(error));
  }
}

export async function deleteCatalogItemApi(kind: CatalogKind, id: string, token: string): Promise<void> {
  const path = `${Constants.SUPER_ADMIN_CATALOG_URL}/${kind === "module" ? "modules" : `${kind}s`}/${id}`;
  try {
    await axios.delete(path, { headers: headers(token) });
  } catch (error) {
    throw new Error(errorMessage(error));
  }
}
