"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.toHttpError = toHttpError;
exports.sendPrismaError = sendPrismaError;
exports.prismaErrorHandler = prismaErrorHandler;
const client_1 = require("@prisma/client");
function toHttpError(err) {
    if (err instanceof client_1.Prisma.PrismaClientKnownRequestError) {
        switch (err.code) {
            case 'P2002': {
                const target = err.meta?.target;
                const fields = Array.isArray(target) ? target.join(', ') : String(target ?? 'value');
                return { status: 409, message: `A record with this ${fields} already exists` };
            }
            case 'P2003': {
                const field = err.meta?.field_name ?? 'reference';
                return { status: 400, message: `Related ${field} does not exist` };
            }
            case 'P2025':
                return { status: 404, message: err.meta?.cause ?? 'Record not found' };
            default:
                return { status: 400, message: `Database error (${err.code})` };
        }
    }
    if (err instanceof client_1.Prisma.PrismaClientValidationError) {
        const lines = err.message.trim().split('\n');
        const detail = lines.reverse().find((l) => /Argument|Invalid|Expected/i.test(l))?.trim();
        return { status: 400, message: detail ?? 'Invalid data submitted' };
    }
    return { status: 500, message: err instanceof Error ? err.message : String(err) };
}
function sendPrismaError(res, err) {
    const { status, message } = toHttpError(err);
    res.status(status).json({ success: false, message });
    return true;
}
function prismaErrorHandler(err, _req, res, next) {
    if (res.headersSent) {
        next(err);
        return;
    }
    const { status, message } = toHttpError(err);
    if (status >= 500) {
        console.error('Unhandled error:', err);
    }
    res.status(status).json({ success: false, message });
}
module.exports = { toHttpError, sendPrismaError, prismaErrorHandler };
module.exports.toHttpError = toHttpError;
module.exports.sendPrismaError = sendPrismaError;
module.exports.prismaErrorHandler = prismaErrorHandler;
//# sourceMappingURL=prismaError.js.map