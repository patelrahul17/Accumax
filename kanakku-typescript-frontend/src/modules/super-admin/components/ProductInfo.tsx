interface ProductInfoProps {
  productName: string;
  description: string;
}

export default function ProductInfo({
  productName,
  description,
}: ProductInfoProps) {
  return (
    <div className="pm-product-info">
      <div className="pm-field">
        <label>Product Name <span>*</span></label>
        <input
          readOnly
          value={productName}
        />
      </div>

      <div className="pm-field">
        <label>Description</label>
        <textarea
          readOnly
          value={description}
          rows={3}
        />
      </div>
    </div>
  );
}