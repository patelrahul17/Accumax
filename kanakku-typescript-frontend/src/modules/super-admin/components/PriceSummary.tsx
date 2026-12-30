import type { DiscountType } from "../types/productMatrix.types";

interface Props {
  total: number;
  discountType: DiscountType;
  discountValue: number;
  onDiscountTypeChange: (value: DiscountType) => void;
  onDiscountValueChange: (value: number) => void;
  moduleCount: number;
  subModuleCount: number;
  featureCount: number;
}

const currency = (value: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
  }).format(value);

export default function PriceSummary({
  total,
  discountType,
  discountValue,
  onDiscountTypeChange,
  onDiscountValueChange,
  moduleCount,
  subModuleCount,
  featureCount,
}: Props) {
  const discountAmount =
    discountType === "percentage"
      ? (total * Math.min(100, Math.max(0, discountValue))) / 100
      : Math.min(total, Math.max(0, discountValue));

  const finalPrice = Math.max(0, total - discountAmount);

  return (
    <div className="pm-summary">
      <div className="pm-summary-heading">
        <div>
          <span className="pm-muted">Selected configuration</span>
          <h3>Price Summary</h3>
        </div>
        <span className="pm-summary-icon">₹</span>
      </div>

      <div className="pm-stats">
        <div className="pm-stat">
          <span>Modules</span>
          <strong>{moduleCount}</strong>
        </div>
        <div className="pm-stat">
          <span>Sub Modules</span>
          <strong>{subModuleCount}</strong>
        </div>
        <div className="pm-stat">
          <span>Selected Features</span>
          <strong>{featureCount}</strong>
        </div>
        <div className="pm-stat">
          <span>Selected Price</span>
          <strong>{currency(total)}</strong>
        </div>
      </div>

      <div className="pm-discount">
        <div>
          <h4>Discount</h4>
          <p>Apply discount to the total selected price.</p>
        </div>

        <div className="pm-discount-controls">
          <select
            value={discountType}
            onChange={(e) =>
              onDiscountTypeChange(e.target.value as DiscountType)
            }
          >
            <option value="percentage">Percentage (%)</option>
            <option value="fixed">Fixed Amount (₹)</option>
          </select>

          <input
            type="number"
            min="0"
            max={discountType === "percentage" ? 100 : total}
            value={discountValue}
            onChange={(e) =>
              onDiscountValueChange(
                Math.max(0, Number(e.target.value) || 0)
              )
            }
            placeholder="Enter discount"
          />
        </div>
      </div>

      <div className="pm-price-footer">
        <div>
          <span>Subtotal</span>
          <strong>{currency(total)}</strong>
        </div>

        <div>
          <span>Discount Amount</span>
          <strong className="pm-discount-text">
            - {currency(discountAmount)}
          </strong>
        </div>

        <div className="pm-final-price">
          <span>Final Price</span>
          <strong>{currency(finalPrice)}</strong>
        </div>
      </div>
    </div>
  );
}