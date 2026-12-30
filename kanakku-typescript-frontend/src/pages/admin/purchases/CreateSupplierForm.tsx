import { useEffect, useState } from "react";
import Modal from "@components/admin/Modal";
import { Trash2Icon } from "lucide-react";
import ImageCropperUpload from "@components/common/ImageCropperUpload";
import axios, { AxiosError } from "axios";
import Constants from "@constants/api";
import { toast } from "sonner";
import { useSelector } from "react-redux";
import type { RootState } from "@store/index";
import RowRadioButtonsGroup from "@components/admin/RowRadioButtonsGroup";
import SubmitButton from "@components/admin/SubmitButton";
import { isValidPhone, PHONE_ERROR } from "@utils/validation";
import { Button, FormField, Select } from "@components/ui";

interface CountryOption {
    id: string;
    name: string;
}

interface StateOption {
    id: string;
    name: string;
}

interface SupplierFormData {
    id?: string;
    supplier_name: string;
    supplier_email: string;
    supplier_phone: string;
    balance?: number;
    balance_type?: 'credit' | 'debit' | '';
    profileImage?: File | null;
    profile_image_preview_url?: string
    profile_image_removed?: boolean
    countryId?: string;
    stateId?: string;
}
const initialFormState: SupplierFormData = {
    supplier_name: '',
    supplier_email: '',
    supplier_phone: '',
    balance: 0,
    balance_type: 'credit',
    profileImage: null,
    profile_image_preview_url: '',
    profile_image_removed: false,
    countryId: '',
    stateId: '',
};

interface CreateSupplierFormProps {
    title?: string;
    buttonTitle?: string;
    isOpen: boolean;
    onClose: () => void;
    onSuccess: (newSupplier: SupplierResponse) => void
}

interface SupplierResponse {
    id: string;
    supplier_name: string;
    supplier_email: string;
    supplier_phone: string;
    balance: number;
    balance_type: 'credit' | 'debit' | '' | null;
    profileImage: string;
    stateId?: string | null;
    countryId?: string | null;
}
const CreateSupplierForm: React.FC<CreateSupplierFormProps> = ({ title, isOpen, onClose, onSuccess }) => {
    const [formData, setformData] = useState<SupplierFormData>(initialFormState);
    const [formErrors, setFormErrors] = useState<{ [key: string]: string }>({});
    const { token } = useSelector((state: RootState) => state.auth);
    const [isSubmitting, setIsSubmitting] = useState(false);

    const [countries, setCountries] = useState<CountryOption[]>([]);
    const [states, setStates] = useState<StateOption[]>([]);
    const [isLoadingCountries, setIsLoadingCountries] = useState(false);
    const [isLoadingStates, setIsLoadingStates] = useState(false);

    useEffect(() => {
        if (isOpen) {
            setformData(initialFormState);
            setFormErrors({});
        }
    }, [isOpen]);

    useEffect(() => {
        const fetchCountries = async () => {
            try {
                setIsLoadingCountries(true);
                const response = await axios.get(Constants.FETCH_COUNTRIES_URL, {
                    headers: { 'Authorization': `Bearer ${token}` },
                });
                setCountries((response.data || []).map((c: { id: string; name: string }) => ({ id: String(c.id), name: c.name })));
            } catch (error) {
                console.error('Failed to load countries:', error);
            } finally {
                setIsLoadingCountries(false);
            }
        };
        fetchCountries();
    }, [token]);

    useEffect(() => {
        if (!formData.countryId) {
            setStates([]);
            return;
        }
        const fetchStates = async () => {
            try {
                setIsLoadingStates(true);
                const response = await axios.get(`${Constants.FETCH_STATES_URL}/${formData.countryId}`, {
                    headers: { 'Authorization': `Bearer ${token}` },
                });
                setStates((response.data || []).map((s: { id: string; name: string }) => ({ id: String(s.id), name: s.name })));
            } catch (error) {
                console.error('Failed to load states:', error);
            } finally {
                setIsLoadingStates(false);
            }
        };
        fetchStates();
    }, [formData.countryId, token]);
    const handleImageDelete = () => {
        setformData({
            ...formData,
            profileImage: null,
            profile_image_preview_url: '',
            profile_image_removed: true
        })
    }

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const { name, value } = e.target;
        setformData({
            ...formData,
            [name]: value
        })
    }

    const handleCountryChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
        setformData({ ...formData, countryId: e.target.value, stateId: '' });
    };

    const handleStateChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
        setformData({ ...formData, stateId: e.target.value });
    };

    const validateSupplierForm = () => {
        const newErrors: { [key: string]: string } = {};
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

        // Name
        if (!formData.supplier_name) {
            newErrors.supplier_name = 'Supplier name is required';
        } else if (formData.supplier_name.length < 3) {
            newErrors.supplier_name = 'Supplier name must be at least 3 characters';
        } else if (formData.supplier_name.length > 50) {
            newErrors.supplier_name = 'Supplier name must be less than 50 characters';
        }

        // Email
        if (!formData.supplier_email) {
            newErrors.supplier_email = 'Supplier email is required';
        } else if (!emailRegex.test(formData.supplier_email)) {
            newErrors.supplier_email = 'Supplier email is invalid';
        }

        // Phone
        if (!formData.supplier_phone) {
            newErrors.supplier_phone = 'Supplier phone is required';
        } else if (!isValidPhone(formData.supplier_phone)) {
            newErrors.supplier_phone = PHONE_ERROR;
        }

        // Balance type
        if (formData.balance && formData.balance < 0) {
            newErrors.balance = 'Balance must be greater than 0';
        } else if (formData.balance && formData.balance > 0 && formData.balance_type === '') {
            newErrors.balance_type = 'Balance type is required';
        }

        setFormErrors(newErrors);
        return Object.keys(newErrors).length === 0;
    };


    const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        if (!validateSupplierForm()) return;
        try {
            setIsSubmitting(true);
            const data = new FormData();
            data.append('supplier_name', formData.supplier_name);
            data.append('supplier_email', formData.supplier_email);
            data.append('supplier_phone', formData.supplier_phone);
            data.append('balance', String(formData.balance));
            data.append('balance_type', formData.balance_type ?? '');
            if (formData.profileImage instanceof File) {
                data.append('profileImage', formData.profileImage);
            }
            if (formData.profile_image_removed) {
                data.append('profile_image_removed', 'true');
            }
            if (formData.countryId) data.append('countryId', formData.countryId);
            if (formData.stateId) data.append('stateId', formData.stateId);

            const response = await axios.post(Constants.CREATE_SUPPLIER_URL, data, {
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'multipart/form-data'
                }
            });
            toast.success('Supplier created successfully');
            onSuccess(response.data.data);
        } catch (error: any | AxiosError) {
            setFormErrors(error?.response?.data?.errors || {});
            toast.error('Something went wrong');
        } finally {
            setIsSubmitting(false);
        }
    }
    return (
        <>
            <Modal isOpen={isOpen} onClose={onClose} title={title ?? 'Create Supplier'}>
                <form onSubmit={handleSubmit} className="space-y-4">
                    <label className="block font-medium text-sm text-heading">Profile Image</label>
                    <div className="flex items-start gap-4 mb-4">
                        <ImageCropperUpload
                            value={formData.profile_image_preview_url || undefined}
                            aspect={1}
                            accept="image/png, image/jpeg"
                            label="Upload Image"
                            onCropped={(file) => setformData(prev => ({
                                ...prev,
                                profileImage: file,
                                profile_image_preview_url: URL.createObjectURL(file),
                                profile_image_removed: false,
                            }))}
                        />
                        {formData.profile_image_preview_url && (
                            <button
                                type="button"
                                className="mt-1 text-sm font-medium text-danger hover:opacity-80 flex items-center gap-1 cursor-pointer"
                                onClick={handleImageDelete}
                                title="Remove Image"
                            >
                                <Trash2Icon size={14} />
                                Remove
                            </button>
                        )}
                    </div>


                    {/* Name */}
                    <FormField
                        label="Name"
                        required
                        name="supplier_name"
                        value={formData.supplier_name}
                        onChange={handleChange}
                        type="text"
                        placeholder="Enter Name"
                        error={formErrors.supplier_name}
                    />

                    {/* Email & Phone */}
                    <div className="flex gap-4">
                        <FormField
                            label="Email"
                            required
                            name="supplier_email"
                            value={formData.supplier_email}
                            onChange={handleChange}
                            type="email"
                            placeholder="Enter Email Address"
                            error={formErrors.supplier_email}
                            containerClassName="flex-1"
                        />
                        <FormField
                            label="Phone Number"
                            required
                            name="supplier_phone"
                            value={formData.supplier_phone}
                            onChange={handleChange}
                            type="tel"
                            placeholder="Enter Phone Number"
                            error={formErrors.supplier_phone}
                            containerClassName="flex-1"
                        />
                    </div>

                    {/* Balance */}
                    <FormField
                        label="Balance"
                        name="balance"
                        value={formData.balance}
                        onChange={handleChange}
                        type="number"
                        placeholder="Enter Balance Amount"
                        error={formErrors.balance}
                    />

                    {/* Balance Type */}
                    <div>
                        <label className="block font-medium text-sm text-heading mb-1">Mode</label>
                        <RowRadioButtonsGroup
                            name="balance_type"
                            value={formData.balance_type ? formData.balance_type : 'credit'}
                            onChange={handleChange}
                            options={[{ label: 'Credit', value: 'credit' }, { label: 'Debit', value: 'debit' }]}
                        />
                        {formErrors.balance_type && <p className="text-danger text-xs mt-1">{formErrors.balance_type}</p>}
                    </div>

                    {/* Country & State */}
                    <div className="flex gap-4">
                        <Select
                            label="Country"
                            name="countryId"
                            value={formData.countryId ?? ''}
                            onChange={handleCountryChange}
                            containerClassName="flex-1"
                            options={[
                                { value: '', label: isLoadingCountries ? 'Loading...' : '— Select country (optional) —' },
                                ...countries.map((c) => ({ value: c.id, label: c.name })),
                            ]}
                        />
                        <Select
                            label="State"
                            name="stateId"
                            value={formData.stateId ?? ''}
                            onChange={handleStateChange}
                            disabled={!formData.countryId || isLoadingStates}
                            containerClassName="flex-1"
                            options={[
                                {
                                    value: '',
                                    label: !formData.countryId ? '— Select country first —' : isLoadingStates ? 'Loading...' : '— Select state (optional) —',
                                },
                                ...states.map((s) => ({ value: s.id, label: s.name })),
                            ]}
                        />
                    </div>

                    {/* Buttons */}
                    <div className="flex justify-end pt-4 gap-2">
                        <Button
                            type="button"
                            variant="white"
                            onClick={onClose}
                        >
                            Cancel
                        </Button>
                        <SubmitButton
                            isLoading={isSubmitting}
                            isDisabled={isSubmitting}
                            mode="create"
                        />
                    </div>
                </form>
            </Modal>
        </>
    );
}


export default CreateSupplierForm;