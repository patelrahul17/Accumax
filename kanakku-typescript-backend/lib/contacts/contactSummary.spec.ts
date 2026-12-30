import { describe, it, expect } from 'vitest';
import { buildContactSummary } from './contactSummary';

describe('buildContactSummary', () => {
  it('buckets 12 trailing months and computes balances', () => {
    const now = new Date('2026-06-15T00:00:00Z');
    const res = buildContactSummary([
      { date: new Date('2026-06-01'), received: 1000, paid: 0 },
      { date: new Date('2026-05-01'), received: 0, paid: 300 },
      { date: new Date('2025-01-01'), received: 999, paid: 0 }, // older than 12 months -> excluded from months, still in totals? no: totals only over window
    ], now);
    expect(res.months).toHaveLength(12);
    expect(res.months[11]).toMatchObject({ label: '2026-06', received: 1000, paid: 0 });
    expect(res.months[10]).toMatchObject({ label: '2026-05', received: 0, paid: 300 });
    expect(res.totalReceived).toBe(1000);
    expect(res.totalPaid).toBe(300);
    expect(res.balance).toBe(700);
    expect(res.theyOwe).toBe(700);
    expect(res.youOwe).toBe(0);
  });

  it('youOwe when paid exceeds received', () => {
    const now = new Date('2026-06-15T00:00:00Z');
    const res = buildContactSummary([{ date: new Date('2026-06-01'), received: 0, paid: 500 }], now);
    expect(res.balance).toBe(-500);
    expect(res.theyOwe).toBe(0);
    expect(res.youOwe).toBe(500);
  });
});
