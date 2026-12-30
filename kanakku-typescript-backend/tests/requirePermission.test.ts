// tests/requirePermission.test.ts
import { describe, it, expect, vi } from 'vitest';
import { requirePermission } from '../middleware/requirePermission';

function mkRes() {
  const res: any = {};
  res.status = vi.fn(() => res);
  res.json = vi.fn(() => res);
  return res;
}
const perm = (o: Partial<Record<string, boolean>> = {}) => ({
  view: false, create: false, edit: false, delete: false, allowAll: false, ...o,
});

describe('requirePermission', () => {
  it('allows when the action flag is true', () => {
    const req: any = { actor: { perms: new Map([['invoices', perm({ view: true })]]) } };
    const res = mkRes(); const next = vi.fn();
    requirePermission('invoices', 'view')(req, res, next);
    expect(next).toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });

  it('allows when allowAll is true regardless of action', () => {
    const req: any = { actor: { perms: new Map([['invoices', perm({ allowAll: true })]]) } };
    const res = mkRes(); const next = vi.fn();
    requirePermission('invoices', 'delete')(req, res, next);
    expect(next).toHaveBeenCalled();
  });

  it('403s when the action flag is false', () => {
    const req: any = { actor: { perms: new Map([['invoices', perm({ view: true })]]) } };
    const res = mkRes(); const next = vi.fn();
    requirePermission('invoices', 'create')(req, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it('403s when the module is absent or actor missing', () => {
    const res1 = mkRes(); const next1 = vi.fn();
    requirePermission('customers', 'view')({ actor: { perms: new Map() } } as any, res1, next1);
    expect(res1.status).toHaveBeenCalledWith(403);

    const res2 = mkRes(); const next2 = vi.fn();
    requirePermission('customers', 'view')({} as any, res2, next2);
    expect(res2.status).toHaveBeenCalledWith(403);
  });
});
