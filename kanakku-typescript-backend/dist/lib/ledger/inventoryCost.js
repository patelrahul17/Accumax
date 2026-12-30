"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.applyReceipt = applyReceipt;
exports.applyIssue = applyIssue;
const money_1 = require("./money");
function applyReceipt(state, qtyIn, unitCost) {
    const qIn = (0, money_1.toDecimal)(qtyIn);
    if (qIn.lessThanOrEqualTo(0))
        return state;
    const newQty = state.quantityOnHand.plus(qIn);
    if (newQty.lessThanOrEqualTo(0)) {
        return { quantityOnHand: newQty, avgCost: state.avgCost };
    }
    const unit = (0, money_1.toDecimal)(unitCost);
    if (state.quantityOnHand.lessThanOrEqualTo(0)) {
        return { quantityOnHand: newQty, avgCost: unit.lessThan(0) ? money_1.ZERO : unit };
    }
    const totalCost = state.quantityOnHand.times(state.avgCost).plus(qIn.times(unit));
    const blended = totalCost.dividedBy(newQty);
    return { quantityOnHand: newQty, avgCost: blended.lessThan(0) ? money_1.ZERO : blended };
}
function applyIssue(state, qtyOut) {
    const qOut = (0, money_1.toDecimal)(qtyOut);
    if (qOut.lessThanOrEqualTo(0))
        return { state, cogs: money_1.ZERO };
    const cogs = qOut.times(state.avgCost);
    return { state: { quantityOnHand: state.quantityOnHand.minus(qOut), avgCost: state.avgCost }, cogs };
}
//# sourceMappingURL=inventoryCost.js.map