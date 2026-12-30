"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createOrUpdateGeneralSetting = createOrUpdateGeneralSetting;
exports.listGeneralSettings = listGeneralSettings;
exports.getCompanySettings = getCompanySettings;
exports.updateCompanySettings = updateCompanySettings;
exports.getBasicDetails = getBasicDetails;
exports.updateCompanySetup = updateCompanySetup;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
const applyPack_1 = require("../lib/ledger/applyPack");
const resolvePackCode_1 = require("../lib/ledger/resolvePackCode");
const seedTransactionCategories_1 = require("../prisma/seedTransactionCategories");
const ensureDefaultTaxGroup_1 = require("../lib/tax/ensureDefaultTaxGroup");
const euVat_1 = require("../lib/euVat");
function validateTaxIdentifiers(updates) {
    const vatRaw = updates.vatNumber;
    if (typeof vatRaw === 'string' && vatRaw.trim() !== '') {
        if (!(0, euVat_1.parseVatNumber)(vatRaw).valid) {
            return 'Invalid VAT number format.';
        }
    }
    const abnRaw = updates.abn;
    if (typeof abnRaw === 'string' && abnRaw.trim() !== '') {
        const digits = abnRaw.replace(/[\s-]/g, '');
        if (!/^[0-9]{11}$/.test(digits)) {
            return 'Invalid ABN format (expected 11 digits).';
        }
    }
    const nzRaw = updates.nzGstNumber;
    if (typeof nzRaw === 'string' && nzRaw.trim() !== '') {
        const digits = nzRaw.replace(/[\s-]/g, '');
        if (!/^[0-9]{8,9}$/.test(digits)) {
            return 'Invalid NZ GST number format (expected 8-9 digits).';
        }
    }
    return null;
}
function handleUnauthorized(res, err) {
    if (err instanceof tenantScope_1.UnauthorizedError) {
        res.status(err.status).json({ success: false, message: err.message });
        return true;
    }
    return false;
}
function deleteOldFile(filePath) {
    if (!filePath)
        return;
    try {
        const fullPath = path_1.default.join(__dirname, '..', filePath);
        if (fs_1.default.existsSync(fullPath)) {
            fs_1.default.unlinkSync(fullPath);
        }
    }
    catch (err) {
        console.error('Error deleting old file:', err);
    }
}
function buildBaseUrl(req) {
    return `${req.protocol}://${req.get('host')}`;
}
const IMAGE_FIELDS = ['siteLogo', 'favicon', 'companyLogo', 'companyBanner'];
function decorateImageUrls(settings, baseUrl) {
    const out = { ...settings };
    for (const field of IMAGE_FIELDS) {
        const value = settings[field];
        if (value) {
            const cleanedPath = String(value).replace(/^[\\/]+/, '');
            out[field] = `${baseUrl}/${cleanedPath.replace(/\\/g, '/')}`;
        }
    }
    return out;
}
async function createOrUpdateGeneralSetting(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { settings } = req.body;
        if (!settings || !Array.isArray(settings) || settings.length === 0) {
            res.status(400).json({
                success: false,
                message: 'Request must include an array of settings with key, value, and optional groupSlug',
            });
            return;
        }
        const user = await prisma_1.prisma.user.findUnique({ where: { id: userId } });
        if (!user) {
            res.status(404).json({ success: false, message: 'User not found' });
            return;
        }
        const results = [];
        for (const { key, value, groupSlug = 'general' } of settings) {
            if (!key || value === undefined) {
                results.push({
                    key,
                    status: 'failed',
                    message: 'Key and value are required',
                });
                continue;
            }
            const existing = await prisma_1.prisma.generalSetting.findUnique({ where: { key } });
            if (existing) {
                await prisma_1.prisma.generalSetting.update({
                    where: { key },
                    data: {
                        value: value,
                        groupSlug,
                        updatedBy: user.id,
                    },
                });
                results.push({
                    key,
                    value,
                    groupSlug,
                    status: 'updated',
                    message: 'Setting updated successfully',
                });
            }
            else {
                await prisma_1.prisma.generalSetting.create({
                    data: {
                        key,
                        value: value,
                        groupSlug,
                        createdBy: user.id,
                        updatedBy: user.id,
                    },
                });
                results.push({
                    key,
                    value,
                    groupSlug,
                    status: 'created',
                    message: 'Setting created successfully',
                });
            }
        }
        res.status(200).json({
            success: true,
            message: 'General settings processed successfully',
            data: results,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Error creating/updating general settings:', err);
        res.status(500).json({
            success: false,
            message: 'Error creating/updating general settings',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function listGeneralSettings(req, res) {
    try {
        const { groupSlug } = req.query;
        const where = {};
        if (groupSlug)
            where.groupSlug = groupSlug;
        const settings = await prisma_1.prisma.generalSetting.findMany({
            where,
            include: {
                createdByUser: { select: { id: true, firstName: true, lastName: true, email: true } },
                updatedByUser: { select: { id: true, firstName: true, lastName: true, email: true } },
            },
            orderBy: { createdAt: 'desc' },
        });
        res.status(200).json({
            success: true,
            data: settings,
        });
    }
    catch (err) {
        console.error('Error fetching general settings:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching general settings',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getCompanySettings(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const settings = await prisma_1.prisma.companySettings.findUnique({
            where: { userId },
        });
        if (!settings) {
            res.status(404).json({
                success: false,
                message: 'Company settings not found',
                data: null,
            });
            return;
        }
        const baseUrl = buildBaseUrl(req);
        const settingsData = decorateImageUrls(settings, baseUrl);
        const [country, state, city] = await Promise.all([
            settings.country
                ? prisma_1.prisma.country.findUnique({
                    where: { id: settings.country },
                    select: { id: true, name: true, iso3: true, iso2: true, phonecode: true, currency: true },
                })
                : Promise.resolve(null),
            settings.state
                ? prisma_1.prisma.state.findUnique({
                    where: { id: settings.state },
                    select: { id: true, name: true, state_code: true },
                })
                : Promise.resolve(null),
            settings.city
                ? prisma_1.prisma.city.findUnique({
                    where: { id: settings.city },
                    select: { id: true, name: true },
                })
                : Promise.resolve(null),
        ]);
        settingsData.locationDetails = {
            country: country
                ? {
                    id: country.id,
                    name: country.name,
                    iso3: country.iso3,
                    iso2: country.iso2,
                    phonecode: country.phonecode,
                    currency: country.currency,
                }
                : null,
            state: state
                ? {
                    id: state.id,
                    name: state.name,
                    code: state.state_code,
                }
                : null,
            city: city
                ? {
                    id: city.id,
                    name: city.name,
                }
                : null,
        };
        res.status(200).json({
            success: true,
            data: settingsData,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Get company settings error:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching company settings',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function autoInitLedgerForUser(userId) {
    try {
        const mappings = await prisma_1.prisma.ledgerAccountMapping.count({ where: { userId } });
        if (mappings === 0) {
            const settings = await prisma_1.prisma.companySettings.findUnique({
                where: { userId },
                select: { countryCode: true, countryId: true, ledgerInitialized: true },
            });
            const savedCountryCode = settings?.countryCode ?? null;
            let memberIso2 = savedCountryCode && /^[A-Z]{2}$/i.test(savedCountryCode) && savedCountryCode.toUpperCase() !== 'EU'
                ? savedCountryCode.toUpperCase()
                : null;
            if (!memberIso2 && settings?.countryId) {
                memberIso2 =
                    (await prisma_1.prisma.country.findUnique({
                        where: { id: settings.countryId },
                        select: { iso2: true },
                    }))?.iso2?.toUpperCase() ?? null;
            }
            const packCode = (0, resolvePackCode_1.resolvePackCode)(memberIso2);
            const wasInitialized = settings?.ledgerInitialized === true;
            await prisma_1.prisma.$transaction(async (tx) => {
                if (wasInitialized) {
                    await tx.companySettings.update({
                        where: { userId },
                        data: { ledgerInitialized: false },
                    });
                }
                await (0, applyPack_1.applyPack)(tx, {
                    userId,
                    countryCode: packCode,
                    memberCountryCode: memberIso2,
                    goLiveDate: new Date(),
                });
                if (wasInitialized) {
                    await tx.companySettings.update({
                        where: { userId },
                        data: { ledgerInitialized: true },
                    });
                }
            });
            console.log(`[ledger auto-init] initialized pack ${packCode} for user ${userId}`);
        }
        const catResult = await (0, seedTransactionCategories_1.seedTransactionCategoriesForUser)(userId);
        if (catResult.created || catResult.migrated) {
            console.log(`[onboarding] seeded transaction categories for user ${userId} ` +
                `(created ${catResult.created}, migrated ${catResult.migrated})`);
        }
        const taxResult = await (0, ensureDefaultTaxGroup_1.ensureDefaultTaxGroup)(userId);
        if (taxResult.created) {
            console.log(`[onboarding] ensured default tax group for user ${userId}`);
        }
    }
    catch (ledgerErr) {
        console.warn('ledger auto-init skipped (non-fatal):', ledgerErr);
    }
}
async function updateCompanySettings(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const updates = { ...req.body };
        const currentSettings = await prisma_1.prisma.companySettings.findUnique({
            where: { userId },
        });
        const files = req.files;
        if (files) {
            for (const field of IMAGE_FIELDS) {
                const uploaded = files[field];
                if (uploaded && uploaded[0]) {
                    if (currentSettings && currentSettings[field]) {
                        deleteOldFile(currentSettings[field]);
                    }
                    updates[field] = `/uploads/company/${uploaded[0].filename}`;
                }
            }
        }
        const ALLOWED_FIELDS = new Set([
            'companyName',
            'email',
            'phone',
            'address',
            'city',
            'state',
            'country',
            'pincode',
            'siteLogo',
            'favicon',
            'companyLogo',
            'companyBanner',
            'fax',
            'taxRegime',
            'countryId',
            'stateId',
            'publicBaseUrl',
            'merchantUpiId',
            'merchantName',
            'gstin',
            'vatNumber',
            'abn',
            'nzGstNumber',
            'viesValidationEnabled',
            'bankAutoPostEnabled',
            'itemPickerShowRate',
            'itemPickerShowStock',
            'itemPickerShowImage',
        ]);
        for (const key of Object.keys(updates)) {
            if (!ALLOWED_FIELDS.has(key)) {
                delete updates[key];
            }
        }
        if ('viesValidationEnabled' in updates) {
            const v = updates.viesValidationEnabled;
            updates.viesValidationEnabled = v === true || v === 'true' || v === '1' || v === 1;
        }
        if ('bankAutoPostEnabled' in updates) {
            const v = updates.bankAutoPostEnabled;
            updates.bankAutoPostEnabled = v === true || v === 'true' || v === '1' || v === 1;
        }
        if ('itemPickerShowRate' in updates) {
            const v = updates.itemPickerShowRate;
            updates.itemPickerShowRate = v === true || v === 'true' || v === '1' || v === 1;
        }
        if ('itemPickerShowStock' in updates) {
            const v = updates.itemPickerShowStock;
            updates.itemPickerShowStock = v === true || v === 'true' || v === '1' || v === 1;
        }
        if ('itemPickerShowImage' in updates) {
            const v = updates.itemPickerShowImage;
            updates.itemPickerShowImage = v === true || v === 'true' || v === '1' || v === 1;
        }
        const taxError = validateTaxIdentifiers(updates);
        if (taxError) {
            res.status(400).json({ success: false, message: taxError });
            return;
        }
        const data = updates;
        const settings = await prisma_1.prisma.companySettings.upsert({
            where: { userId },
            update: data,
            create: {
                userId,
                companyName: data.companyName ?? '',
                email: data.email ?? '',
                phone: data.phone ?? '',
                address: data.address ?? '',
                city: data.city ?? '',
                state: data.state ?? '',
                country: data.country ?? '',
                pincode: data.pincode ?? '',
                siteLogo: data.siteLogo ?? '',
                favicon: data.favicon ?? '',
                companyLogo: data.companyLogo ?? '',
                companyBanner: data.companyBanner ?? '',
                fax: data.fax ?? null,
            },
        });
        const baseUrl = buildBaseUrl(req);
        const settingsData = decorateImageUrls(settings, baseUrl);
        await autoInitLedgerForUser(userId);
        res.status(200).json({
            success: true,
            message: 'Company settings updated successfully',
            data: settingsData,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Update company settings error:', err);
        const files = req.files;
        if (files) {
            for (const fileType of Object.keys(files)) {
                const arr = files[fileType];
                if (arr && arr[0]) {
                    const filePath = path_1.default.join(__dirname, '../uploads/company', arr[0].filename);
                    if (fs_1.default.existsSync(filePath)) {
                        fs_1.default.unlinkSync(filePath);
                    }
                }
            }
        }
        res.status(500).json({
            success: false,
            message: 'Error updating company settings',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
function cleanObject(obj) {
    if (!obj)
        return obj;
    const { createdAt: _ca, updatedAt: _ua, isDeleted: _id, __v: _v, ...rest } = obj;
    void _ca;
    void _ua;
    void _id;
    void _v;
    return rest;
}
async function getBasicDetails(req, res) {
    try {
        const userIdParam = req.query.userId ?? undefined;
        let userId;
        try {
            userId = (0, tenantScope_1.requireUserId)(req);
        }
        catch {
            userId = undefined;
        }
        userId = userId ?? userIdParam;
        let actingUserId;
        try {
            actingUserId = (0, tenantScope_1.requireActingUserId)(req);
        }
        catch {
            actingUserId = undefined;
        }
        actingUserId = actingUserId ?? userIdParam ?? userId;
        if (!userId || !actingUserId) {
            res.status(400).json({ message: 'User ID is required' });
            return;
        }
        const baseUrl = buildBaseUrl(req);
        const user = await prisma_1.prisma.user.findUnique({ where: { id: actingUserId } });
        if (!user) {
            res.status(404).json({
                success: false,
                message: 'User not found',
            });
            return;
        }
        let role = null;
        let permissions = [];
        if (user.roleId) {
            const fetchedRole = await prisma_1.prisma.role.findUnique({ where: { id: user.roleId } });
            if (fetchedRole && !fetchedRole.deletedAt) {
                role = {
                    id: fetchedRole.id,
                    roleName: fetchedRole.roleName,
                    status: fetchedRole.status,
                    deletedAt: fetchedRole.deletedAt,
                };
                permissions = await prisma_1.prisma.permission.findMany({
                    where: { roleId: fetchedRole.id, deletedAt: null },
                    include: { module: true },
                });
            }
        }
        const [defaultCurrency, companySettings, userLocalization, defaultDateFormat, defaultTimeFormat, defaultTimezone, invoiceTemplate, invoicePrefixSetting, invoiceNumberTypeSetting,] = await Promise.all([
            prisma_1.prisma.currency.findFirst({
                where: { isDeleted: false, isDefault: true },
            }),
            prisma_1.prisma.companySettings.findUnique({ where: { userId } }),
            prisma_1.prisma.localization.findFirst({
                where: { isActive: true, userId },
                include: { dateFormat: true, timeFormat: true, timezone: true },
                orderBy: { createdAt: 'desc' },
            }),
            prisma_1.prisma.dateFormat.findFirst({
                where: { isDeleted: false, isActive: true },
                orderBy: { createdAt: 'asc' },
            }),
            prisma_1.prisma.timeFormat.findFirst({
                where: { isDeleted: false, isActive: true },
                orderBy: { createdAt: 'asc' },
            }),
            prisma_1.prisma.timezone.findFirst({
                orderBy: { createdAt: 'asc' },
            }),
            prisma_1.prisma.invoiceTemplate.findFirst({
                where: { userId },
                orderBy: { createdAt: 'desc' },
            }),
            prisma_1.prisma.generalSetting.findUnique({ where: { key: 'invoicePrefix' } }),
            prisma_1.prisma.generalSetting.findUnique({ where: { key: 'invoiceNumberType' } }),
        ]);
        const defaultValues = {
            currency: {
                _id: null,
                name: 'Default Currency',
                code: 'USD',
                symbol: '$',
                status: true,
                isDefault: true,
                createdBy: null,
            },
            company: {
                _id: null,
                companyLogo: '',
                companyName: 'Default Company',
                favicon: '',
                siteLogo: '',
                email: 'contact@default.com',
                phone: '',
                city: '',
                country: '',
                fax: '',
                pincode: '',
                state: '',
                address: '',
                companyBanner: '',
            },
            dateFormat: {
                _id: null,
                title: 'DD-MM-YYYY',
                format: 'DD-MM-YYYY',
                isActive: true,
            },
            timeFormat: {
                _id: null,
                name: 'H:i:s',
                format: 'H:i:s',
                isActive: true,
            },
            timezone: {
                _id: null,
                name: 'UTC',
                utc_offset: '+00:00',
            },
            role: {
                id: null,
                roleName: 'Default Role',
                status: true,
            },
            permissions: [],
            invoiceTemplate: {
                _id: null,
                default_invoice_template: 'default-template',
                userId,
                createdAt: null,
                updatedAt: null,
            },
        };
        const invoicePrefix = invoicePrefixSetting?.value && typeof invoicePrefixSetting.value === 'string'
            ? invoicePrefixSetting.value
            : 'INV_';
        const invoiceNumberType = invoiceNumberTypeSetting?.value && typeof invoiceNumberTypeSetting.value === 'string'
            ? invoiceNumberTypeSetting.value
            : 'auto';
        let processedCompanySettings = null;
        if (companySettings) {
            processedCompanySettings = cleanObject(companySettings);
            for (const key of IMAGE_FIELDS) {
                const raw = companySettings[key];
                processedCompanySettings[key] = raw ? `${baseUrl}${raw}` : '';
            }
        }
        const responseData = {
            currency: cleanObject(defaultCurrency) ?? defaultValues.currency,
            company: processedCompanySettings ?? defaultValues.company,
            dateFormat: cleanObject(userLocalization?.dateFormat ??
                defaultDateFormat) ?? defaultValues.dateFormat,
            timeFormat: cleanObject(userLocalization?.timeFormat ??
                defaultTimeFormat) ?? defaultValues.timeFormat,
            timezone: cleanObject(userLocalization?.timezone ??
                defaultTimezone) ?? defaultValues.timezone,
            startWeek: userLocalization?.startWeek ?? 'Monday',
            role: role
                ? { id: role.id, roleName: role.roleName, status: role.status }
                : defaultValues.role,
            permissions: permissions.length
                ? permissions.map((permission) => ({
                    id: permission.id,
                    roleId: permission.roleId?.toString() ?? null,
                    moduleId: permission.module?.id?.toString() ?? null,
                    moduleName: permission.module?.moduleName ?? null,
                    moduleSlug: permission.module?.moduleSlug ?? null,
                    moduleStatus: permission.module ? true : null,
                    moduleCreatedAt: permission.module?.createdAt ?? null,
                    moduleUpdatedAt: permission.module?.updatedAt ?? null,
                    create: permission.create,
                    edit: permission.edit,
                    delete: permission.delete,
                    view: permission.view,
                    allowAll: permission.allowAll,
                    deletedAt: permission.deletedAt,
                    createdAt: permission.createdAt,
                    updatedAt: permission.updatedAt,
                }))
                : defaultValues.permissions,
            invoiceTemplate: cleanObject(invoiceTemplate) ??
                defaultValues.invoiceTemplate,
            invoicePrefix,
            invoiceNumberType,
        };
        res.status(200).json({
            success: true,
            message: 'Basic details fetched successfully',
            data: responseData,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Error fetching basic details:', err);
        res.status(500).json({
            success: false,
            message: 'Server error. Please try again later.',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function updateCompanySetup(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const user = await prisma_1.prisma.user.findUnique({ where: { id: userId } });
        if (!user) {
            res.status(404).json({ success: false, message: 'User not found' });
            return;
        }
        const { companyName, address, country, state, city, pincode, currencyId, timezoneId, dateFormatId, } = req.body;
        if (!companyName || !country || !state || !city) {
            res.status(400).json({
                success: false,
                message: 'Company Name, Country, State, and City are required.',
            });
            return;
        }
        const currency = currencyId
            ? await prisma_1.prisma.currency.findUnique({ where: { id: currencyId } })
            : null;
        const timezone = timezoneId
            ? await prisma_1.prisma.timezone.findUnique({ where: { id: timezoneId } })
            : null;
        const dateFormat = dateFormatId
            ? await prisma_1.prisma.dateFormat.findUnique({ where: { id: dateFormatId } })
            : null;
        const countryRow = country
            ? await prisma_1.prisma.country.findUnique({ where: { id: country } })
            : null;
        if (currencyId && !currency)
            throw new Error('Invalid Currency selected.');
        if (timezoneId && !timezone)
            throw new Error('Invalid Timezone selected.');
        if (dateFormatId && !dateFormat)
            throw new Error('Invalid Date Format selected.');
        let companyLogoUrl = null;
        if (req.file) {
            companyLogoUrl = `/uploads/company/${req.file.filename}`;
        }
        let companySettings = await prisma_1.prisma.companySettings.findUnique({ where: { userId } });
        const result = await prisma_1.prisma.$transaction(async (tx) => {
            if (companySettings) {
                if (companyLogoUrl && companySettings.siteLogo) {
                    deleteOldFile(companySettings.siteLogo);
                }
                companySettings = await tx.companySettings.update({
                    where: { userId },
                    data: {
                        companyName: companyName,
                        address: address ?? companySettings.address,
                        country: country,
                        ...(countryRow ? { countryId: country } : {}),
                        state: state,
                        city: city,
                        pincode: pincode ?? companySettings.pincode,
                        ...(companyLogoUrl ? { siteLogo: companyLogoUrl } : {}),
                    },
                });
            }
            else {
                companySettings = await tx.companySettings.create({
                    data: {
                        companyName: companyName,
                        email: user.email || 'info@example.com',
                        phone: user.phone || '9876543212',
                        address: address ?? '',
                        country: country,
                        ...(countryRow ? { countryId: country } : {}),
                        state: state,
                        city: city,
                        pincode: pincode ?? '',
                        siteLogo: companyLogoUrl ?? '',
                        userId,
                    },
                });
            }
            let localization = await tx.localization.findFirst({
                where: { userId, isActive: true },
            });
            const firstActiveTimeFormat = await tx.timeFormat.findFirst({
                where: { isActive: true },
            });
            const timeFormatId = firstActiveTimeFormat?.id ?? null;
            if (localization) {
                const locUpdates = {};
                if (timezoneId)
                    locUpdates.timezoneId = timezoneId;
                if (dateFormatId)
                    locUpdates.dateFormatId = dateFormatId;
                localization = await tx.localization.update({
                    where: { id: localization.id },
                    data: locUpdates,
                });
            }
            else if ((timezoneId || dateFormatId) && timeFormatId && timezoneId && dateFormatId) {
                localization = await tx.localization.create({
                    data: {
                        userId,
                        timezoneId,
                        dateFormatId,
                        timeFormatId,
                        startWeek: 'Monday',
                        isActive: true,
                    },
                });
            }
            if (currencyId && currency) {
                await tx.currency.updateMany({
                    where: { isDefault: true },
                    data: { isDefault: false },
                });
                await tx.currency.update({
                    where: { id: currencyId },
                    data: { isDefault: true, status: true },
                });
            }
            return { companySettings, localization };
        });
        await autoInitLedgerForUser(userId);
        const baseUrl = buildBaseUrl(req);
        const responseData = {
            companySettings: {
                ...result.companySettings,
                companyLogo: result.companySettings.companyLogo
                    ? `${baseUrl}${result.companySettings.companyLogo}`
                    : null,
            },
            localization: result.localization
                ? {
                    timezone: result.localization.timezoneId,
                    dateFormat: result.localization.dateFormatId,
                    timeFormat: result.localization.timeFormatId,
                }
                : null,
            currency: currency
                ? {
                    id: currency.id,
                    _id: currency.id,
                    name: currency.name,
                    code: currency.code,
                    symbol: currency.symbol,
                    isDefault: currency.isDefault,
                }
                : null,
        };
        res.status(200).json({
            success: true,
            message: 'Company setup updated successfully',
            data: responseData,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Error updating company setup:', err);
        if (req.file) {
            try {
                const filePath = path_1.default.join(__dirname, '../uploads/company', req.file.filename);
                if (fs_1.default.existsSync(filePath)) {
                    fs_1.default.unlinkSync(filePath);
                }
            }
            catch (fileError) {
                console.error('Error cleaning up file:', fileError);
            }
        }
        res.status(500).json({
            success: false,
            message: 'Failed to update company setup',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
void {};
module.exports = {
    getCompanySettings,
    updateCompanySettings,
    getBasicDetails,
    updateCompanySetup,
    createOrUpdateGeneralSetting,
    listGeneralSettings,
};
module.exports.getCompanySettings = getCompanySettings;
module.exports.updateCompanySettings = updateCompanySettings;
module.exports.getBasicDetails = getBasicDetails;
module.exports.updateCompanySetup = updateCompanySetup;
module.exports.createOrUpdateGeneralSetting = createOrUpdateGeneralSetting;
module.exports.listGeneralSettings = listGeneralSettings;
//# sourceMappingURL=CompanySettingsController.js.map