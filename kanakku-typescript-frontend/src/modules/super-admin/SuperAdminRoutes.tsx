import { Navigate, Route, Routes } from "react-router-dom";
import SuperAdminLayout from "./SuperAdminLayout";
import { SuperAdminProvider } from "./SuperAdminContext";
import SuperAdminDashboard from "./pages/Dashboard";
import { ActivityLogsPage, PlanManagementPage, PricingManagementPage, RolesPermissionsPage, SettingsPage, SubscriptionManagementPage } from "./pages/BusinessPages";
import { FeatureMasterPage, MenuBuilderPage, ModuleMasterPage, ProductDetailsPage, ProductMasterPage, SubmoduleMasterPage } from "./pages/CatalogPages";
import { AddCustomerPage, CustomerManagementPage } from "./pages/CustomerPages";
import ProductMatrixPage from "./pages/ProductMatrixPage";
import ProductMatrixTemplatesPage from "./pages/ProductMatrixTemplatesPage";
import { QuotationFormPage, QuotationManagementPage } from "./pages/QuotationPages";

export default function SuperAdminRoutes() {
  return (
    <SuperAdminProvider>
      <Routes>
        <Route element={<SuperAdminLayout />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<SuperAdminDashboard />} />
          <Route path="customers" element={<CustomerManagementPage />} />
          <Route path="customers/add" element={<AddCustomerPage />} />
          <Route path="products" element={<ProductMasterPage />} />
          <Route path="products/:productId/matrix/templates" element={<ProductMatrixTemplatesPage />} />
          <Route path="products/:productId/matrix" element={<ProductMatrixPage />} />
          <Route path="products/:productId" element={<ProductDetailsPage />} />
          <Route path="modules" element={<ModuleMasterPage />} />
          <Route path="submodules" element={<SubmoduleMasterPage />} />
          <Route path="features" element={<FeatureMasterPage />} />
          <Route path="menu-builder" element={<MenuBuilderPage />} />
          <Route path="plans" element={<PlanManagementPage />} />
          <Route path="pricing" element={<PricingManagementPage />} />
          <Route path="quotations" element={<QuotationManagementPage />} />
          <Route path="quotations/new" element={<QuotationFormPage />} />
          <Route path="quotations/:quotationId/edit" element={<QuotationFormPage />} />
          <Route path="subscriptions" element={<SubscriptionManagementPage />} />
          <Route path="permissions" element={<RolesPermissionsPage />} />
          <Route path="activity-logs" element={<ActivityLogsPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="dashboard" replace />} />
        </Route>
      </Routes>
    </SuperAdminProvider>
  );
}
