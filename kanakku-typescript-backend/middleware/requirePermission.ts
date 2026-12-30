import type { Request, Response, NextFunction, RequestHandler } from 'express';

export type PermAction = 'view' | 'create' | 'edit' | 'delete';

/**
 * Gate a route by the caller's role permission for a module + action.
 * Allows when the module's `allowAll` or the specific action flag is true.
 * Relies on req.actor populated by `protect`. No user_type is consulted —
 * the Owner passes because the Owner role grants allowAll on every module.
 */
export function requirePermission(moduleSlug: string, action: PermAction): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    const p = req.actor?.perms.get(moduleSlug);
    if (p && (p.allowAll || p[action])) {
      next();
      return;
    }
    res.status(403).json({ success: false, message: 'Permission denied' });
  };
}

// CommonJS interop for legacy JS route files.
module.exports = { requirePermission };
module.exports.requirePermission = requirePermission;
