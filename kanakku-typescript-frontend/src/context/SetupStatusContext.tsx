import { useEffect, useState, type ReactNode } from "react";
import axios from "axios";
import Constants from "@constants/api";
import { SetupStatusContext } from "./setupStatusStore";
import type { SetupStatus } from "./setupStatusStore";

export const SetupStatusProvider = ({ children }: { children: ReactNode }) => {
    const [status, setStatus] = useState<SetupStatus | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        const loadStatus = async () => {
            try {
                const response = await axios.get(Constants.APP_VERSION_URL);
                const setupData = response?.data?.data;

                if (
                    setupData &&
                    typeof setupData.new_register === "boolean" &&
                    typeof setupData.company_settings === "boolean"
                ) {
                    setStatus({
                        new_register: setupData.new_register,
                        company_settings: setupData.company_settings,
                    });
                } else {
                    console.error("Invalid setup status API response:", response.data);
                    setStatus({ new_register: false, company_settings: false });
                }
            } catch (error) {
                console.error("Failed to load setup status:", error);
                // Keep login available during a setup-status API outage; do not
                // accidentally expose first-run registration as the fallback.
                setStatus({ new_register: false, company_settings: false });
            } finally {
                setIsLoading(false);
            }
        };

        loadStatus();
    }, []);

// Keep sessionStorage synced with state
useEffect(() => {
    if (status && typeof status === "object") {
        sessionStorage.setItem("setupStatus", JSON.stringify(status));
    }
}, [status]);

return (
    <SetupStatusContext.Provider
        value={{
            status: status || {
                new_register: false,
                company_settings: false
            },
            setStatus,
            isLoading
        }}
    >
        {children}
    </SetupStatusContext.Provider>
);
};