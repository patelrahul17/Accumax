import { useEffect, useState, type FC } from 'react';
import Modal from '@components/admin/Modal';
import { CirclePlusIcon, Edit, Trash2Icon } from 'lucide-react';
import ImageCropperUpload from '@components/common/ImageCropperUpload';
import RowRadioButtonsGroup from '@components/admin/RowRadioButtonsGroup';
import Constants from '@constants/api';
import axios, { AxiosError } from 'axios';
import { toast } from "sonner";
import { useSelector } from 'react-redux';
import type { RootState } from '@store/index';
import Table from '@components/admin/Table';
import TableRow from '@components/admin/TableRow';
import type { Action } from '@components/admin/tableActions';
import { useSearchParams } from 'react-router-dom';
import PaginationWrapper from '@components/admin/PaginationWrapper';
import DeleteConfirmationModal from '@components/admin/DeleteConfirmationModal';
import { hasPermission } from '@utils/hasPermission';
import LoaderSpinner from '@components/admin/LoaderSpinner';
import useDateFormatter from '@hooks/useDateFormatter';
import ProfileCard from '@components/admin/ProfileImage';
import SubmitButton from '@components/admin/SubmitButton';
import CurrencySelect from '@components/admin/CurrencySelect';
import { useCurrencies } from '@hooks/useCurrencies';
import { isValidPhone, PHONE_ERROR } from '@utils/validation';
import { PageHeader } from '@/context/PageHeaderContext';
import { Button, FormField, Select } from '@components/ui';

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
    currencyCode?: string;
    countryId?: string | null;
    stateId?: string | null;
}

interface CountryOption {
    id: string;
    name: string;
}

interface StateOption {
    id: string;
    name: string;
}

interface Supplier {
    id: string;
    supplier_name: string;
    supplier_email: string;
    supplier_phone: string;
    balance: number;
    balance_type: 'credit' | 'debit' | '';
    profileImage: string;
    createdAt: string;
    closing_balance: number | null;
    currencyCode?: string | null;
    countryId?: string | null;
    stateId?: string | null;
}

interface SupplierPagination {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
}
const SupplierList: FC = () => {
    const [showModal, setShowModal] = useState<boolean>(false);
    const { token } = useSelector((state: RootState) => state.auth);
    const [suppliers, setSuppliers] = useState<Supplier[]>([]);
    const [isEditMode, setIsEditMode] = useState<boolean>(false);
    const [showDeleteModal, setShowDeleteModal] = useState<boolean>(false);
    const [itemToDelete, setItemToDelete] = useState<any>({});
    const [searchParams, setSearchParams] = useSearchParams();
    const [pagination, setPagination] = useState<SupplierPagination>({ total: 0, page: 1, limit: 10, totalPages: 1 });
    const search = searchParams.get('search') || '';
    const limit = Number(searchParams.get('limit') || 10);
    const page = Number(searchParams.get('page') || 1);
    const { data: systemSettings } = useSelector((state: RootState) => state.systemSettings);
    const permissions = systemSettings?.permissions || [];
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
    const [isDeleting, setIsDeleting] = useState<boolean>(false);
    const { formatDate } = useDateFormatter();
    const { defaultCurrencyCode, resolveCurrency } = useCurrencies();
    const [countries, setCountries] = useState<CountryOption[]>([]);
    const [states, setStates] = useState<StateOption[]>([]);
    const [isLoadingCountries, setIsLoadingCountries] = useState(false);
    const [isLoadingStates, setIsLoadingStates] = useState(false);
    const [formData, setformData] = useState<SupplierFormData>({
        supplier_name: '',
        supplier_email: '',
        supplier_phone: '',
        balance: 0,
        balance_type: 'credit',
        profileImage: null,
        profile_image_preview_url: '',
        profile_image_removed: false,
        currencyCode: '',
        countryId: '',
        stateId: '',
    });
    const [formErrors, setFormErrors] = useState<{ [key: string]: string }>({});
    // Edit/Delete render as inline primary buttons; permission gating handled per-action by TableRow via `requirePermission`.
    const tableActions: Action<Supplier>[] = [
        {
            label: 'Edit',
            icon: <Edit size={14} />,
            primary: true,
            requirePermission: { moduleSlug: 'suppliers', action: 'edit' },
            onClick: (item: Supplier) => { handleEditClick(item) }
        },
        {
            label: 'Delete',
            icon: <Trash2Icon size={14} />,
            primary: true,
            variant: 'danger',
            requirePermission: { moduleSlug: 'suppliers', action: 'delete' },
            onClick: (item: Supplier) => { handleDeleteClick(item) }
        }
    ];

    const canEdit = hasPermission(permissions, 'suppliers', 'edit');
    const canDelete = hasPermission(permissions, 'suppliers', 'delete');
    const showActions = canEdit || canDelete;

    const tableHeaders = ['#', 'Supplier', 'Phone', 'Created On', 'Currency', 'Closing Balance', 'Action'];
    if (!showActions) {
        tableHeaders.pop();
    }
    const openCreateSupplier = () => {
        setShowModal(true);
        setFormErrors({});
        setStates([]);
        setformData({
            supplier_name: '',
            supplier_email: '',
            supplier_phone: '',
            balance: 0,
            balance_type: 'credit',
            profileImage: null,
            profile_image_preview_url: '',
            currencyCode: defaultCurrencyCode || '',
            countryId: '',
            stateId: '',
        });
        setIsEditMode(false);
        setShowDeleteModal(false);
    }

    const handleEditClick = (item: any) => {
        const editFormData = {
            ...item,
            profile_image_preview_url: item.profileImage,
            profile_image_removed: false,
            currencyCode: item.currencyCode || defaultCurrencyCode,
        };
        setformData(editFormData);
        setIsEditMode(true);
        setShowModal(true);
    }

    const handleDeleteClick = (supplier: any) => {
        setItemToDelete(supplier);
        setShowDeleteModal(true);
    }

    const confirmDelete = async () => {
        if (!itemToDelete) return;
        try {
            setIsDeleting(true);
            await axios.delete(`${Constants.DELETE_SUPPLIER_URL}/${itemToDelete.id}`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            toast.success('Supplier deleted successfully');
            fetchSuppliers();
            setShowDeleteModal(false);
            setItemToDelete(null);
        } catch (error) {
            console.error('Failed to delete supplier:', error);
            toast.error('Failed to delete supplier.');
        } finally {
            setIsDeleting(false);
        }
    }

    const handleSearch = (keyword: string) => {
        setSearchParams({ search: keyword, limit: String(limit), page: '1' });
    }

    const handlePageLengthChange = (limit: number) => {
        setSearchParams({ search, limit: String(limit), page: '1' });
    }

    const handlePageChange = (page: number) => {
        setSearchParams({
            search: search || '',
            limit: limit ? String(limit) : '10',
            page: String(page)
        });
    }

    useEffect(() => {
        fetchSuppliers(search, limit, page);
    }, [search, limit, page]);

    // For new suppliers: seed currencyCode from the company default once it loads
    useEffect(() => {
        if (!isEditMode && defaultCurrencyCode) {
            setformData(prev => ({
                ...prev,
                currencyCode: prev.currencyCode || defaultCurrencyCode,
            }));
        }
    }, [defaultCurrencyCode, isEditMode]);

    // Fetch countries once on mount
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

    // Fetch states when countryId changes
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

    const fetchSuppliers = async (search?: string, limit?: number, page?: number) => {

        try {
            setIsLoading(true);
            const response = await axios.get(Constants.GET_SUPPLIERS_URL, {
                params: { search, limit, page },
                headers: { 'Authorization': `Bearer ${token}` }
            });
            setSuppliers(response.data.data.suppliers);
            setPagination(response.data.data.pagination);
        } catch (error) {
            console.error("Error fetching suppliers:", error);
            toast.error("Failed to fetch suppliers.");
        } finally {
            setIsLoading(false);
        }
    }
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
            data.append('balance_type', formData.balance_type ?? 'credit');
            if (formData.currencyCode) {
                data.append('currencyCode', formData.currencyCode);
            }
            if (formData.countryId) data.append('countryId', formData.countryId);
            if (formData.stateId) data.append('stateId', formData.stateId);
            if (formData.profileImage instanceof File) {
                data.append('profileImage', formData.profileImage);
            }
            if (formData.profile_image_removed) {
                data.append('profile_image_removed', 'true');
            }
            if (isEditMode) {

                await axios.put(`${Constants.UPDATE_SUPPLIER_URL}/${formData.id}`, data, {
                    headers: {
                        'Authorization': `Bearer ${token}`,
                        'Content-Type': 'multipart/form-data'
                    }
                });
                toast.success('Supplier updated successfully');
            } else {
                await axios.post(Constants.CREATE_SUPPLIER_URL, data, {
                    headers: {
                        'Authorization': `Bearer ${token}`,
                        'Content-Type': 'multipart/form-data'
                    }
                });
                toast.success('Supplier created successfully');
            }
            fetchSuppliers();
            setShowModal(false);
        } catch (error: any | AxiosError) {
            setFormErrors(error?.response?.data?.errors || {});
            toast.error('Something went wrong');
        } finally {
            setIsSubmitting(false);
        }
    }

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
        if (name === 'balance') {
            //allow only numbers for balance amount
            const numericValue = value.replace(/[^0-9]/g, '');
            setformData({
                ...formData,
                balance: numericValue === '' ? 0 : Number(numericValue)
            });
        } else {
            setformData({
                ...formData,
                [name]: value
            })
        }
    }

    const handleCountryChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
        setformData({ ...formData, countryId: e.target.value, stateId: '' });
    };

    const handleStateChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
        setformData({ ...formData, stateId: e.target.value });
    };

    const from = (pagination.page - 1) * pagination.limit + 1;
    const to = Math.min(pagination.page * pagination.limit, pagination.total);

    return (
        <div className="space-y-4">
            <PageHeader title="Supplier">
                {hasPermission(permissions, 'suppliers', 'create') &&
                    <Button
                        onClick={openCreateSupplier}
                        leftIcon={<CirclePlusIcon size={14} />}>
                        New Supplier
                    </Button>
                }
            </PageHeader>
            {/* Search Input & PageLength */}
            <div className="flex justify-between items-center">
                <FormField
                    type="text"
                    placeholder="Search..."
                    value={search}
                    onChange={(e) => handleSearch(e.target.value)}
                    containerClassName="w-full md:w-64"
                />
                <Select
                    value={limit}
                    onChange={(e) => handlePageLengthChange(Number(e.target.value))}
                    options={[10, 25, 50].map((num) => ({ value: num, label: `${num} / page` }))}
                />
            </div>
            <Table headers={tableHeaders}>
                {!isLoading && suppliers && suppliers.map((supplier, index) => (
                    <TableRow
                        key={supplier.id}
                        index={index + 1}
                        row={supplier}
                        columns={[
                            <ProfileCard
                                name={supplier.supplier_name}
                                imageUrl={supplier.profileImage}
                                email={supplier.supplier_email}
                            />,
                            supplier.supplier_phone,
                            formatDate(supplier.createdAt, systemSettings?.dateFormat.format || 'd-m-Y'),
                            supplier.currencyCode || defaultCurrencyCode || '—',
                            `${resolveCurrency(supplier.currencyCode).symbol}${Number(supplier.closing_balance ?? 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`,
                        ]}
                        actions={showActions ? tableActions : undefined}
                        onRowClick={(item) => handleEditClick(item)}
                    />
                ))}
                {!isLoading && suppliers.length === 0 && (
                    <tr>
                        <td colSpan={7} className="text-center py-4 font-semibold">No Suppliers Found</td>
                    </tr>
                )}

                {isLoading && (
                    <tr key="table-loader">
                        <td className="text-center py-2 text-gray-950  font-semibold" colSpan={8}>
                            <LoaderSpinner />
                        </td>
                    </tr>
                )}
            </Table>

            <PaginationWrapper
                count={pagination.totalPages}
                page={page}
                from={from}
                to={to}
                total={pagination.total}
                onChange={(_, newPage) => handlePageChange(newPage)}
                paginationVariant="outlined"
                paginationShape="rounded"
            />
            <Modal isOpen={showModal} onClose={() => setShowModal(false)} title={isEditMode ? 'Update Supplier' : 'Create Supplier'}>
                <form onSubmit={handleSubmit} className="space-y-6">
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
                            <Button
                                variant="ghost"
                                size="sm"
                                className="mt-1 text-danger hover:opacity-80"
                                onClick={handleImageDelete}
                                title="Remove Image"
                                leftIcon={<Trash2Icon size={14} />}
                            >
                                Remove
                            </Button>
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
                            containerClassName="flex-1"
                            name="supplier_email"
                            value={formData.supplier_email}
                            onChange={handleChange}
                            type="email"
                            placeholder="Enter Email Address"
                            error={formErrors.supplier_email}
                        />
                        <FormField
                            label="Phone Number"
                            required
                            containerClassName="flex-1"
                            name="supplier_phone"
                            value={formData.supplier_phone}
                            onChange={handleChange}
                            type="tel"
                            maxLength={20}
                            placeholder="Enter Phone Number"
                            error={formErrors.supplier_phone}
                        />
                    </div>

                    {/* Currency */}
                    <div>
                        <CurrencySelect
                            value={formData.currencyCode || ''}
                            onChange={(code) => setformData(prev => ({ ...prev, currencyCode: code }))}
                            label="Currency"
                        />
                    </div>

                    {/* Country & State */}
                    <div className="flex gap-4">
                        <Select
                            label="Country"
                            containerClassName="flex-1"
                            name="countryId"
                            value={formData.countryId ?? ''}
                            onChange={handleCountryChange}
                        >
                            <option value="">{isLoadingCountries ? 'Loading...' : '— Select country (optional) —'}</option>
                            {countries.map((c) => (
                                <option key={c.id} value={c.id}>{c.name}</option>
                            ))}
                        </Select>
                        <Select
                            label="State"
                            containerClassName="flex-1"
                            name="stateId"
                            value={formData.stateId ?? ''}
                            onChange={handleStateChange}
                            disabled={!formData.countryId || isLoadingStates}
                        >
                            <option value="">
                                {!formData.countryId ? '— Select country first —' : isLoadingStates ? 'Loading...' : '— Select state (optional) —'}
                            </option>
                            {states.map((s) => (
                                <option key={s.id} value={s.id}>{s.name}</option>
                            ))}
                        </Select>
                    </div>

                    {/* Balance */}
                    <FormField
                        label="Balance"
                        name="balance"
                        value={formData.balance}
                        onChange={handleChange}
                        type="text"
                        maxLength={10}
                        placeholder="Enter Balance Amount"
                        error={formErrors.balance}
                    />

                    {/* Balance Type */}
                    <FormField label="Mode" error={formErrors.balance_type}>
                        <RowRadioButtonsGroup
                            name="balance_type"
                            value={formData.balance_type ? formData.balance_type : 'credit'}
                            onChange={handleChange}
                            options={[{ label: 'Credit', value: 'credit' }, { label: 'Debit', value: 'debit' }]}
                        />
                    </FormField>

                    {/* Buttons */}
                    <div className="flex justify-end pt-4 gap-2">
                        <Button
                            variant="white"
                            onClick={() => setShowModal(false)}
                        >
                            Cancel
                        </Button>
                        <SubmitButton isDisabled={isSubmitting} isLoading={isSubmitting} mode={isEditMode ? 'edit' : 'create'} />
                    </div>
                </form>
            </Modal>

            <DeleteConfirmationModal
                isOpen={showDeleteModal}
                onClose={() => setShowDeleteModal(false)}
                onConfirm={confirmDelete}
                isDeleting={isDeleting}
                title="Confirm Deletion"
                message={`Are you sure you want to delete this supplier? ${itemToDelete?.supplier_name} will be permanently deleted.`}
            >
            </DeleteConfirmationModal>
        </div>
    );
}

export default SupplierList;