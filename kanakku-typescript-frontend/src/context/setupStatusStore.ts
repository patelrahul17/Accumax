import { createContext } from "react";

export interface SetupStatus {
    new_register: boolean;
    company_settings: boolean;
}

interface SetupContextProps {
    status: SetupStatus;
    setStatus: (status: SetupStatus) => void;
    isLoading: boolean;
}

export const SetupStatusContext = createContext<SetupContextProps | undefined>(undefined);
