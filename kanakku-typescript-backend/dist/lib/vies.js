"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.validateVatOnline = validateVatOnline;
const euVat_1 = require("./euVat");
const VIES_REST_URL = 'https://ec.europa.eu/taxation_customs/vies/rest-api/check-vat-number';
const DEFAULT_TIMEOUT_MS = 5000;
async function validateVatOnline(vat, opts) {
    const parsed = (0, euVat_1.parseVatNumber)(vat);
    const structuralValid = parsed.valid;
    if (!(0, euVat_1.isEuMember)(parsed.country)) {
        return { checked: false, valid: structuralValid, source: 'offline' };
    }
    const timeoutMs = opts?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const resp = await fetch(VIES_REST_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ countryCode: parsed.country, vatNumber: parsed.number }),
            signal: controller.signal,
        });
        if (!resp.ok) {
            return { checked: false, valid: structuralValid, source: 'offline' };
        }
        const body = (await resp.json());
        const valid = body.valid === true;
        const name = typeof body.name === 'string' && body.name.trim() !== '' ? body.name : undefined;
        return name !== undefined
            ? { checked: true, valid, name, source: 'vies' }
            : { checked: true, valid, source: 'vies' };
    }
    catch {
        return { checked: false, valid: structuralValid, source: 'offline' };
    }
    finally {
        clearTimeout(timer);
    }
}
//# sourceMappingURL=vies.js.map