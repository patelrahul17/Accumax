"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || function (mod) {
    if (mod && mod.__esModule) return mod;
    var result = {};
    if (mod != null) for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
    __setModuleDefault(result, mod);
    return result;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.importGeoDataset = importGeoDataset;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const client_1 = require("@prisma/client");
const crypto_1 = require("crypto");
async function importGeoDataset() {
    const prisma = new client_1.PrismaClient();
    try {
        const dataPath = path.join(__dirname, 'data', 'geo-countries-states.json');
        const raw = fs.readFileSync(dataPath, 'utf8');
        const sourceCountries = JSON.parse(raw);
        console.log(`[geo] Loaded ${sourceCountries.length} countries from ${dataPath}`);
        const existingCountries = await prisma.country.findMany({
            select: { id: true, iso2: true },
        });
        const existingCountryByIso2 = new Map();
        for (const row of existingCountries) {
            if (row.iso2) {
                existingCountryByIso2.set(row.iso2.toUpperCase(), row.id);
            }
        }
        let countriesInserted = 0;
        let countriesUpdated = 0;
        const sourceIdToKanakkuId = new Map();
        for (const src of sourceCountries) {
            if (!src.name) {
                console.warn(`[geo] Skipping country with no name (source id=${src.id})`);
                continue;
            }
            const iso2Upper = src.iso2 ? src.iso2.toUpperCase() : null;
            const existingId = iso2Upper ? existingCountryByIso2.get(iso2Upper) : undefined;
            const fields = {
                name: src.name,
                iso3: src.iso3 ?? null,
                iso2: src.iso2 ?? null,
                phonecode: src.phonecode ?? null,
                capital: src.capital ?? null,
                currency: src.currency ?? null,
                native: src.native ?? null,
                region: src.region ?? null,
                subregion: src.subregion ?? null,
            };
            let kanakkuId;
            if (existingId) {
                await prisma.country.update({ where: { id: existingId }, data: fields });
                kanakkuId = existingId;
                countriesUpdated++;
            }
            else {
                kanakkuId = (0, crypto_1.randomUUID)();
                await prisma.country.create({ data: { id: kanakkuId, ...fields } });
                countriesInserted++;
                if (iso2Upper)
                    existingCountryByIso2.set(iso2Upper, kanakkuId);
            }
            sourceIdToKanakkuId.set(src.id, kanakkuId);
        }
        console.log(`[geo] Countries — inserted: ${countriesInserted}, updated: ${countriesUpdated}`);
        const existingStates = await prisma.state.findMany({
            select: { id: true, country_id: true, state_code: true, name: true },
        });
        const dbStateByCodeKey = new Map();
        const dbStateByNameKey = new Map();
        const dbStateIds = new Set();
        for (const row of existingStates) {
            dbStateIds.add(row.id);
            if (row.country_id && row.state_code) {
                dbStateByCodeKey.set(`${row.country_id}:${row.state_code.toUpperCase()}`, row.id);
            }
            else if (row.country_id && row.name) {
                dbStateByNameKey.set(`${row.country_id}:${row.name.toLowerCase()}`, row.id);
            }
        }
        let statesInserted = 0;
        let statesUpdated = 0;
        const seenByCodeKey = new Map(dbStateByCodeKey);
        const seenByNameKey = new Map(dbStateByNameKey);
        const newStates = [];
        for (const src of sourceCountries) {
            const kanakkuCountryId = sourceIdToKanakkuId.get(src.id);
            if (!kanakkuCountryId)
                continue;
            for (const state of src.states ?? []) {
                if (!state.name)
                    continue;
                const stateCode = state.iso2 ?? state.iso3166_2 ?? null;
                const stateCodeUpper = stateCode ? stateCode.toUpperCase() : null;
                const fields = {
                    name: state.name,
                    country_id: kanakkuCountryId,
                    state_code: stateCode,
                };
                const codeKey = stateCodeUpper
                    ? `${kanakkuCountryId}:${stateCodeUpper}`
                    : null;
                const matchedByCode = codeKey ? seenByCodeKey.get(codeKey) : undefined;
                const nameKey = `${kanakkuCountryId}:${state.name.toLowerCase()}`;
                const matchedByName = seenByNameKey.get(nameKey);
                const matchedId = matchedByCode ?? matchedByName;
                if (matchedId) {
                    if (dbStateIds.has(matchedId)) {
                        await prisma.state.update({ where: { id: matchedId }, data: fields });
                        statesUpdated++;
                        if (codeKey) {
                            seenByCodeKey.set(codeKey, matchedId);
                        }
                        else {
                            seenByNameKey.set(nameKey, matchedId);
                        }
                    }
                }
                else {
                    const newId = (0, crypto_1.randomUUID)();
                    newStates.push({ id: newId, ...fields });
                    if (codeKey) {
                        seenByCodeKey.set(codeKey, newId);
                    }
                    else {
                        seenByNameKey.set(nameKey, newId);
                    }
                }
            }
        }
        if (newStates.length > 0) {
            const BATCH = 500;
            for (let i = 0; i < newStates.length; i += BATCH) {
                const chunk = newStates.slice(i, i + BATCH);
                await prisma.state.createMany({ data: chunk, skipDuplicates: true });
            }
            statesInserted = newStates.length;
        }
        console.log(`[geo] States — inserted: ${statesInserted}, updated: ${statesUpdated}`);
        console.log('[geo] Import complete.');
    }
    finally {
        await prisma.$disconnect();
    }
}
if (require.main === module) {
    importGeoDataset()
        .then(() => process.exit(0))
        .catch((err) => {
        console.error('[geo] Import failed:', err);
        process.exit(1);
    });
}
//# sourceMappingURL=importGeoDataset.js.map