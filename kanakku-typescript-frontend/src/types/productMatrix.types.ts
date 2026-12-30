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

export interface ProductMatrix {
  productName: string;
  description: string;
  modules: ProductModule[];
}

export type DiscountType = "percentage" | "fixed";