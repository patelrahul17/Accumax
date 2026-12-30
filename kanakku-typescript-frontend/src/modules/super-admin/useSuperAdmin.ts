import { useContext } from "react";
import { SuperAdminContext } from "./superAdminStore";

export function useSuperAdmin() {
  const context = useContext(SuperAdminContext);
  if (!context) throw new Error("useSuperAdmin must be used within SuperAdminProvider");
  return context;
}
