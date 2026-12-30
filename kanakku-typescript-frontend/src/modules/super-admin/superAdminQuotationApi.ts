import axios from "axios";
import Constants from "../../constants/api";
import type { SuperAdminQuotation } from "./types";

type QuotationRecord = Omit<SuperAdminQuotation, "id" | "quotationDate" | "expiryDate" | "createdAt" | "items"> & {
    id: string | number;
    quotationDate: string;
    expiryDate: string;
    createdAt: string;
    items: unknown;
};

function headers(token: string) {
    return { Authorization: `Bearer ${token}` };
}

function getData<T>(response: { data?: { data?: T; message?: string } }): T {
    if (response.data?.data === undefined) {
        throw new Error(response.data?.message ?? "The quotations API returned an invalid response.");
    }
    return response.data.data;
}

function mapQuotation(record: QuotationRecord): SuperAdminQuotation {
    return {
        ...record,
        id: String(record.id),
        productId: record.productId ?? undefined,
        productName: record.productName ?? undefined,
        quotationDate: record.quotationDate.slice(0, 10),
        expiryDate: record.expiryDate.slice(0, 10),
        createdAt: record.createdAt,
        items: Array.isArray(record.items) ? record.items as SuperAdminQuotation["items"] : [],
    };
}

function errorMessage(error: unknown): string {
    if (axios.isAxiosError<{ message?: string }>(error)) {
        return error.response?.data?.message ?? error.message;
    }
    return error instanceof Error ? error.message : "Quotation request failed.";
}

const endpoint = `${Constants.SUPER_ADMIN_CATALOG_URL}/quotations`;

export async function fetchQuotations(token: string): Promise<SuperAdminQuotation[]> {
    try {
        const response = await axios.get(endpoint, { headers: headers(token) });
        const records = getData<QuotationRecord[]>(response);
        if (!Array.isArray(records)) throw new Error("The quotations API returned an invalid list.");
        return records.map(mapQuotation);
    } catch (error) {
        throw new Error(errorMessage(error));
    }
}

export async function saveQuotationApi(
    quotation: SuperAdminQuotation,
    isExisting: boolean,
    token: string,
): Promise<SuperAdminQuotation> {
    try {
        const response = isExisting
            ? await axios.put(`${endpoint}/${quotation.id}`, quotation, { headers: headers(token) })
            : await axios.post(endpoint, quotation, { headers: headers(token) });
        return mapQuotation(getData<QuotationRecord>(response));
    } catch (error) {
        throw new Error(errorMessage(error));
    }
}

export async function deleteQuotationApi(id: string, token: string): Promise<void> {
    try {
        await axios.delete(`${endpoint}/${id}`, { headers: headers(token) });
    } catch (error) {
        throw new Error(errorMessage(error));
    }
}