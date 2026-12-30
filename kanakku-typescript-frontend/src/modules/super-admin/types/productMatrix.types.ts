export type DiscountType = "percentage" | "fixed";

export interface ProductFeature {
  id: string;
  name: string;
  price: number;
  selected: boolean;
}

export interface ProductSubModule {
  id: string;
  name: string;
  features: ProductFeature[];
}

export interface ProductModule {
  id: string;
  name: string;
  subModules: ProductSubModule[];
}

export interface ProductMatrixSelectedFeature {
  module: string;
  subModule: string;
  featureId: string;
  featureName: string;
  price: number;
}

export interface ProductMatrixTemplatePayload {
  productId: string;
  productName: string;
  description: string;
  templateName: string;
  templateDescription: string;
  modules: ProductModule[];
  selectedFeatures: ProductMatrixSelectedFeature[];
  subtotal: number;
  discountType: DiscountType;
  discountValue: number;
  discountAmount: number;
  finalPrice: number;
}

export interface ProductMatrixTemplate extends Omit<ProductMatrixTemplatePayload, "templateDescription" | "subtotal" | "discountValue" | "discountAmount" | "finalPrice"> {
  id: string;
  templateDescription: string | null;
  subtotal: number | string;
  discountValue: number | string;
  discountAmount: number | string;
  finalPrice: number | string;
  createdAt: string;
  updatedAt: string;
}
