import Constants from "../../../constants/api";
import type {
  ProductMatrixTemplate,
  ProductMatrixTemplatePayload,
} from "../types/productMatrix.types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

async function request<T>(
  path: string,
  token: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  if (!token) throw new Error("Sign in to manage Product Matrix templates.");

  const response = await fetch(`${Constants.SUPER_ADMIN_CATALOG_URL}/product-matrix${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const responseText = await response.text();
  let payload: unknown;
  try {
    payload = responseText ? JSON.parse(responseText) : null;
  } catch {
    if (!response.ok) throw new Error(responseText || "Product Matrix request failed.");
    throw new Error("The server returned an invalid Product Matrix response.");
  }

  if (!response.ok) {
    const message = isRecord(payload) && typeof payload.message === "string"
      ? payload.message
      : "Product Matrix request failed.";
    throw new Error(message);
  }
  if (!isRecord(payload) || payload.success !== true) {
    throw new Error(isRecord(payload) && typeof payload.message === "string"
      ? payload.message
      : "Product Matrix request failed.");
  }
  return payload.data as T;
}

export async function listProductMatrixTemplates(
  productId: string,
  token: string,
): Promise<ProductMatrixTemplate[]> {
  return request<ProductMatrixTemplate[]>(
    `/products/${encodeURIComponent(productId)}/templates`,
    token,
  );
}

export async function getProductMatrixTemplate(
  productId: string,
  templateId: string,
  token: string,
): Promise<ProductMatrixTemplate> {
  return request<ProductMatrixTemplate>(
    `/products/${encodeURIComponent(productId)}/templates/${encodeURIComponent(templateId)}`,
    token,
  );
}

export async function createProductMatrixTemplate(
  data: ProductMatrixTemplatePayload,
  token: string,
): Promise<ProductMatrixTemplate> {
  return request<ProductMatrixTemplate>(
    `/products/${encodeURIComponent(data.productId)}/templates`,
    token,
    "POST",
    data,
  );
}

export async function updateProductMatrixTemplate(
  productId: string,
  templateId: string,
  data: ProductMatrixTemplatePayload,
  token: string,
): Promise<ProductMatrixTemplate> {
  return request<ProductMatrixTemplate>(
    `/products/${encodeURIComponent(productId)}/templates/${encodeURIComponent(templateId)}`,
    token,
    "PUT",
    data,
  );
}

export async function deleteProductMatrixTemplate(
  productId: string,
  templateId: string,
  token: string,
): Promise<void> {
  await request<void>(
    `/products/${encodeURIComponent(productId)}/templates/${encodeURIComponent(templateId)}`,
    token,
    "DELETE",
  );
}

export async function saveProductMatrix(data: unknown, token: string): Promise<unknown> {
  return request<unknown>("/templates", token, "POST", data);
}
