"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.forecastCashFlow = forecastCashFlow;
const client_1 = require("@prisma/client");
const ZERO = new client_1.Prisma.Decimal(0);
function firstOfMonth(d) {
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
}
function addMonths(d, n) {
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
}
function sameMonth(d, bucket) {
    return d.getUTCFullYear() === bucket.getUTCFullYear() && d.getUTCMonth() === bucket.getUTCMonth();
}
function forecastCashFlow(input) {
    const { openingCash, inflows, outflows, months, fromMonthIndex } = input;
    const firstBucket = firstOfMonth(fromMonthIndex);
    const bucketStarts = [];
    for (let i = 0; i < months; i++) {
        bucketStarts.push(addMonths(firstBucket, i));
    }
    const lastBucket = bucketStarts[bucketStarts.length - 1];
    const horizonEnd = addMonths(lastBucket, 1);
    const inflowBuckets = bucketStarts.map(() => ZERO);
    const outflowBuckets = bucketStarts.map(() => ZERO);
    let droppedBeyondHorizon = 0;
    function assignItem(items, buckets) {
        for (const item of items) {
            const amt = new client_1.Prisma.Decimal(item.amount);
            if (item.date >= horizonEnd) {
                droppedBeyondHorizon++;
                continue;
            }
            if (item.date < firstBucket) {
                buckets[0] = buckets[0].plus(amt);
                continue;
            }
            for (let i = 0; i < bucketStarts.length; i++) {
                if (sameMonth(item.date, bucketStarts[i])) {
                    buckets[i] = buckets[i].plus(amt);
                    break;
                }
            }
        }
    }
    assignItem(inflows, inflowBuckets);
    assignItem(outflows, outflowBuckets);
    let running = new client_1.Prisma.Decimal(openingCash);
    const resultBuckets = bucketStarts.map((monthStart, i) => {
        const inflow = inflowBuckets[i];
        const outflow = outflowBuckets[i];
        const net = inflow.minus(outflow);
        running = running.plus(net);
        return {
            monthStart,
            inflow: inflow.toFixed(4),
            outflow: outflow.toFixed(4),
            net: net.toFixed(4),
            runningCash: running.toFixed(4),
        };
    });
    return { buckets: resultBuckets, droppedBeyondHorizon };
}
//# sourceMappingURL=cashFlowForecast.js.map