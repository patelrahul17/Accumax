"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.escapeCsvCell = escapeCsvCell;
exports.toCsv = toCsv;
function escapeCsvCell(value) {
    let s;
    if (value == null) {
        s = '';
    }
    else if (value instanceof Date) {
        s = Number.isNaN(value.getTime()) ? '' : value.toISOString();
    }
    else if (typeof value === 'object') {
        s = String(value);
    }
    else {
        s = String(value);
    }
    if (s.length > 0 && /^[=+\-@\t\r]/.test(s)) {
        s = `'${s}`;
    }
    if (/[",\n\r]/.test(s)) {
        return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
}
function toCsv(rows, columns, options) {
    const cols = columns && columns.length > 0
        ? columns
        : Object.keys(rows[0] ?? {}).map((k) => ({ key: k }));
    const lines = [];
    lines.push(cols.map((c) => escapeCsvCell(c.header ?? c.key)).join(','));
    for (const row of rows) {
        lines.push(cols.map((c) => escapeCsvCell(row[c.key])).join(','));
    }
    const body = lines.join('\r\n');
    const bom = options?.bom === false ? '' : '﻿';
    return bom + body;
}
//# sourceMappingURL=csv.js.map