// import React, { useEffect } from "react";
// import invoice1 from "@assets/invoices/invoice-1.png";
// import invoice2 from "@assets/invoices/invoice-2.png";
// import { Star, Eye } from "lucide-react";
// import axios from "axios";
// import Constants from "@constants/api";
// import { useDispatch, useSelector } from "react-redux";
// import type { AppDispatch, RootState } from "@store/index";
// import Modal from "@components/admin/Modal";
// import { toast } from "sonner";
// import { hasPermission } from "@utils/hasPermission";
// import { fetchSystemSettings } from "@store/systemSettingsSlice";
// import { PageHeader } from "@/context/PageHeaderContext";

// interface InvoiceTemplate {
//     id: number;
//     name: string;
//     image: string;
// }

// const templates: InvoiceTemplate[] = [
//     { id: 1, name: "General Invoice 1", image: invoice1 },
//     { id: 2, name: "General Invoice 2", image: invoice2 },
// ];

// const InvoiceTemplateList: React.FC = () => {
//     const { token } = useSelector((state: RootState) => state.auth);
//     const { data: systemSettings } = useSelector((state: RootState) => state.systemSettings);
//     const permissions = systemSettings?.permissions || [];
//     const [defaultInvoiceTemplate, setDefaultInvoiceTemplate] = React.useState<number | null>(null);
//     const [isModalOpen, setIsModalOpen] = React.useState(false);
//     const [selectedTemplate, setSelectedTemplate] = React.useState<number | null>(null);
//     const dispatch: AppDispatch = useDispatch();
//     const makeDefault = async (id: number) => {
//         try {
//             await axios.post(
//                 Constants.MAKE_INVOICE_TEMPLATE_DEFAULT_URL,
//                 { default_invoice_template: id },
//                 {
//                     headers: { Authorization: `Bearer ${token}` },
//                 }
//             );
//             await fetchDefaultTemplate();
//             if (token) {
//                 dispatch(fetchSystemSettings(token));
//             }
//             toast.success("Template made default successfully");
//         } catch (error) {
//             console.error("Error making invoice template default:", error);
//         }
//     };

//     const fetchDefaultTemplate = async () => {
//         try {
//             const response = await axios.get(Constants.FETCH_DEFAULT_INVOICE_TEMPLATE_URL, {
//                 headers: { Authorization: `Bearer ${token}` },
//             });
//             const data = response.data.data[0] || null;
//             if (data?.default_invoice_template) {
//                 setDefaultInvoiceTemplate(Number(data.default_invoice_template));
//             }
//         } catch (error) {
//             console.error("Error fetching default invoice template:", error);
//         }
//     };

//     useEffect(() => {
//         fetchDefaultTemplate();
//     }, []);

//     const viewTemplate = (id: number) => {
//         setSelectedTemplate(id);
//         setIsModalOpen(true);
//     };
//     return (
//         <div className="p-6">
//             <PageHeader
//                 title={
//                     <span className="flex flex-col">
//                         <span>Invoice Templates</span>
//                         <span className="text-gray-500 text-xs font-normal">
//                             Select a template for your invoices
//                         </span>
//                     </span>
//                 }
//             />

//             {/* Template Cards */}
//             <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
//                 {templates.map((template) => (
//                     <div
//                         key={template.id}
//                         className="bg-white rounded-card shadow-card hover:shadow-md transition overflow-hidden border border-border flex flex-col h-full"
//                     >
//                         {/* Thumbnail */}
//                         <div
//                             onClick={() => viewTemplate(template.id)}
//                             className="relative group h-48 overflow-hidden cursor-pointer"
//                         >
//                             <img
//                                 src={template.image}
//                                 alt={template.name}
//                                 className="w-full h-full object-cover object-top"
//                             />
//                             {/* Hover overlay */}
//                             <div className="absolute inset-0 bg-purple-600 bg-opacity-70 flex items-center justify-center opacity-0 group-hover:opacity-70 transition-opacity duration-200">
//                                 <button className="p-2 rounded-full bg-white/20 hover:bg-white/30 transition-colors cursor-pointer">
//                                     <Eye className="w-6 h-6 text-white" />
//                                 </button>
//                             </div>
//                         </div>

//                         {/* Footer */}
//                         <div className="flex items-center justify-between p-3 mt-auto border-t border-border">
//                             <span className="text-heading font-medium text-sm truncate">
//                                 {template.name}
//                             </span>
//                             <button
//                                 disabled={!hasPermission(permissions, "invoices", "edit")}
//                                 onClick={() => makeDefault(template.id)}
//                                 className="p-1.5 rounded-full hover:bg-purple-100 transition flex-shrink-0 cursor-pointer"
//                             >
//                                 <span
//                                     className={`flex items-center justify-center rounded-full ${defaultInvoiceTemplate === template.id
//                                         ? "bg-purple-600"
//                                         : "bg-white border border-border"
//                                         }`}
//                                 >
//                                     <Star
//                                         className={`w-5 h-5 p-1 rounded-full ${defaultInvoiceTemplate === template.id
//                                             ? "text-white"
//                                             : "text-purple-600"
//                                             }`}
//                                     />
//                                 </span>
//                             </button>
//                         </div>
//                     </div>
//                 ))}
//             </div>

//             {/* Modal */}
//             <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title="Invoice Template">
//                 {selectedTemplate && (
//                     <img
//                         src={templates.find((template) => template.id === selectedTemplate)?.image}
//                         alt={templates.find((template) => template.id === selectedTemplate)?.name}
//                         className="w-full"
//                     />
//                 )}
//             </Modal>
//         </div>
//     );
// };

// export default InvoiceTemplateList;




import React, { useEffect } from "react";
import { Star, Eye } from "lucide-react";
import axios from "axios";
import Constants from "@constants/api";
import { useDispatch, useSelector } from "react-redux";
import type { AppDispatch, RootState } from "@store/index";
import Modal from "@components/admin/Modal";
import { toast } from "sonner";
import { hasPermission } from "@utils/hasPermission";
import { fetchSystemSettings } from "@store/systemSettingsSlice";
import { PageHeader } from "@/context/PageHeaderContext";
import InvoiceTemplateA from "./InvoiceTemplateA";
import InvoiceTemplateB from "./InvoiceTemplateB";
import type { InvoiceData } from "@models/invoice";

interface InvoiceTemplate {
    id: number;
    name: string;
}

const templates: InvoiceTemplate[] = [
    { id: 1, name: "General Invoice 1" },
    { id: 2, name: "General Invoice 2" },
];

// Sample data used only for invoice template previews
const previewInvoiceData: InvoiceData = {
    id: "preview-invoice",
    invoiceNumber: "INV-000020",
    invoiceDate: "2026-12-28",
    dueDate: "2027-01-28",
    referenceNo: "REF-001",
    status: "Draft",
    payment_method: "Bank Transfer",
    currencyCode: "INR",

    taxableAmount: 1500,
    totalDiscount: 100,
    vat: 252,
    TotalAmount: 1652,

    items: [
        {
            id: "item-1",
            name: "Sample Product",
            unit: "Piece",
            qty: 2,
            rate: 800,
            discount: 100,
            tax: 252,
            tax_group_id: "tax-1",
            discount_type: "Fixed",
            discount_value: 100,
            amount: 1500,
        },
    ],

    billFrom: {
        id: "company-1",
        name: "Company",
        email: "company@example.com",
        phone: "9876543210",
        address: "Company Address",
        image: null,
    },

    billTo: {
        id: "customer-1",
        name: "Sample Customer",
        email: "customer@example.com",
        phone: "9876543210",
        billingAddress: {
            name: "Sample Customer",
            addressLine1: "123 Main Road",
            addressLine2: "",
            city: "Surat",
            state: "Gujarat",
            country: "India",
            pincode: "395001",
        },
        image: null,
    },

    notes: "Thank you for your business.",
    termsAndCondition: "Payment due within 30 days.",
    isRecurring: false,
    recurring: null,
    recurringDuration: null,
    sign_type: "digitalSignature",

    signature: {
        id: "",
        name: "",
        image: null,
    },

    createdAt: "2026-12-28T00:00:00.000Z",
    updatedAt: "2026-12-28T00:00:00.000Z",
};

const InvoiceTemplateList: React.FC = () => {
    const { token } = useSelector((state: RootState) => state.auth);

    const { data: systemSettings } = useSelector(
        (state: RootState) => state.systemSettings
    );

    const permissions = systemSettings?.permissions || [];

    const [defaultInvoiceTemplate, setDefaultInvoiceTemplate] =
        React.useState<number | null>(null);

    const [isModalOpen, setIsModalOpen] = React.useState(false);

    const [selectedTemplate, setSelectedTemplate] =
        React.useState<number | null>(null);

    const dispatch: AppDispatch = useDispatch();

    const makeDefault = async (id: number) => {
        try {
            await axios.post(
                Constants.MAKE_INVOICE_TEMPLATE_DEFAULT_URL,
                { default_invoice_template: id },
                {
                    headers: { Authorization: `Bearer ${token}` },
                }
            );

            await fetchDefaultTemplate();

            if (token) {
                dispatch(fetchSystemSettings(token));
            }

            toast.success("Template made default successfully");
        } catch (error) {
            console.error("Error making invoice template default:", error);
        }
    };

    const fetchDefaultTemplate = async () => {
        try {
            const response = await axios.get(
                Constants.FETCH_DEFAULT_INVOICE_TEMPLATE_URL,
                {
                    headers: { Authorization: `Bearer ${token}` },
                }
            );

            const data = response.data.data[0] || null;

            if (data?.default_invoice_template) {
                setDefaultInvoiceTemplate(
                    Number(data.default_invoice_template)
                );
            }
        } catch (error) {
            console.error("Error fetching default invoice template:", error);
        }
    };

    useEffect(() => {
        fetchDefaultTemplate();
    }, []);

    const viewTemplate = (id: number) => {
        setSelectedTemplate(id);
        setIsModalOpen(true);
    };

    const renderInvoiceTemplate = (templateId: number) => {
        if (templateId === 1) {
            return (
                <InvoiceTemplateA
                    invoiceData={previewInvoiceData}
                />
            );
        }

        if (templateId === 2) {
            return (
                <InvoiceTemplateB
                    invoiceData={previewInvoiceData}
                />
            );
        }

        return null;
    };

    return (
        <div className="p-6">
            <PageHeader
                title={
                    <span className="flex flex-col">
                        <span>Invoice Templates</span>
                        <span className="text-gray-500 text-xs font-normal">
                            Select a template for your invoices
                        </span>
                    </span>
                }
            />

            {/* Template Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {templates.map((template) => (
                    <div
                        key={template.id}
                        className="bg-white rounded-card shadow-card hover:shadow-md transition overflow-hidden border border-border flex flex-col h-full"
                    >
                        {/* Dynamic Template Thumbnail */}
                        <div
                            onClick={() => viewTemplate(template.id)}
                            className="relative group h-48 overflow-hidden cursor-pointer bg-white"
                        >
                            <div className="w-full h-full overflow-hidden">
                                <div
                                    style={{
                                        width: "400%",
                                        transform: "scale(0.25)",
                                        transformOrigin: "top left",
                                        pointerEvents: "none",
                                    }}
                                >
                                    {renderInvoiceTemplate(template.id)}
                                </div>
                            </div>

                            {/* Hover Overlay */}
                            <div className="absolute inset-0 bg-purple-600 bg-opacity-70 flex items-center justify-center opacity-0 group-hover:opacity-70 transition-opacity duration-200">
                                <button
                                    type="button"
                                    className="p-2 rounded-full bg-white/20 hover:bg-white/30 transition-colors cursor-pointer"
                                >
                                    <Eye className="w-6 h-6 text-white" />
                                </button>
                            </div>
                        </div>

                        {/* Template Footer */}
                        <div className="flex items-center justify-between p-3 mt-auto border-t border-border">
                            <span className="text-heading font-medium text-sm truncate">
                                {template.name}
                            </span>

                            <button
                                type="button"
                                disabled={
                                    !hasPermission(
                                        permissions,
                                        "invoices",
                                        "edit"
                                    )
                                }
                                onClick={() => makeDefault(template.id)}
                                className="p-1.5 rounded-full hover:bg-purple-100 transition flex-shrink-0 cursor-pointer"
                            >
                                <span
                                    className={`flex items-center justify-center rounded-full ${
                                        defaultInvoiceTemplate === template.id
                                            ? "bg-purple-600"
                                            : "bg-white border border-border"
                                    }`}
                                >
                                    <Star
                                        className={`w-5 h-5 p-1 rounded-full ${
                                            defaultInvoiceTemplate === template.id
                                                ? "text-white"
                                                : "text-purple-600"
                                        }`}
                                    />
                                </span>
                            </button>
                        </div>
                    </div>
                ))}
            </div>

            {/* Invoice Template Preview Modal */}
            <Modal
                isOpen={isModalOpen}
                onClose={() => setIsModalOpen(false)}
                title="Invoice Template"
            >
                {selectedTemplate !== null && (
                    <div className="w-full overflow-auto">
                        {renderInvoiceTemplate(selectedTemplate)}
                    </div>
                )}
            </Modal>
        </div>
    );
};

export default InvoiceTemplateList;
