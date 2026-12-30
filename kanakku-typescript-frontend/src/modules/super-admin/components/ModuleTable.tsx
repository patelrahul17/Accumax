// import { useState } from "react";
// import type { ProductModule } from "../types/productMatrix.types";

// interface Props {
//   modules: ProductModule[];
//   onFeatureToggle: (id: string) => void;
//   onPriceChange: (id: string, price: number) => void;
// }

// export default function ModuleTable({
//   modules,
//   onFeatureToggle,
//   onPriceChange,
// }: Props) {
//   const [editing, setEditing] = useState<string | null>(null);

//   return (
//     <div className="pm-table-wrapper">
//       <table className="pm-table">
//         <thead>
//           <tr>
//             <th>#</th>
//             <th>Module</th>
//             <th>Sub Module</th>
//             <th>Features</th>
//             <th>Price (₹)</th>
//             <th>Actions</th>
//           </tr>
//         </thead>
//         <tbody>
//           {modules.map((module, mi) => {
//             const moduleRows = module.subModules.reduce(
//               (sum, sub) => sum + sub.features.length, 0
//             );

//             return module.subModules.map((sub, si) => {
//               const isEditing = editing === sub.id;

//               return sub.features.map((feature, fi) => (
//                 <tr key={feature.id}>
//                   {si === 0 && fi === 0 && (
//                     <>
//                       <td rowSpan={moduleRows}>{mi + 1}</td>
//                       <td rowSpan={moduleRows}>
//                         <span className="pm-module-badge">{module.name}</span>
//                       </td>
//                     </>
//                   )}

//                   {fi === 0 && (
//                     <td rowSpan={sub.features.length}>
//                       <span className="pm-submodule-badge">{sub.name}</span>
//                     </td>
//                   )}

//                   <td>
//                     <label className="pm-feature">
//                       <input
//                         type="checkbox"
//                         checked={feature.selected}
//                         onChange={() => onFeatureToggle(feature.id)}
//                       />
//                       {feature.name}
//                     </label>
//                   </td>

//                   <td>
//                     <input
//                       className="pm-price-input"
//                       type="number"
//                       min="0"
//                       step="0.01"
//                       value={feature.price}
//                       readOnly={!isEditing}
//                       onChange={(e) =>
//                         onPriceChange(
//                           feature.id,
//                           Math.max(0, Number(e.target.value) || 0)
//                         )
//                       }
//                     />
//                   </td>

//                   {fi === 0 && (
//                     <td rowSpan={sub.features.length}>
//                       <button
//                         className="pm-edit-button"
//                         type="button"
//                         onClick={() =>
//                           setEditing(isEditing ? null : sub.id)
//                         }
//                       >
//                         {isEditing ? "✓ Save Price" : "✎ Edit Price"}
//                       </button>
//                     </td>
//                   )}
//                 </tr>
//               ));
//             });
//           })}
//         </tbody>
//       </table>
//     </div>
//   );
// }


// import { Fragment, useState } from "react";
// import { ChevronDown, ChevronRight } from "lucide-react";
// import type { ProductModule } from "../types/productMatrix.types";

// interface Props {
//   modules: ProductModule[];
//   onFeatureToggle: (id: string) => void;
//   onPriceChange: (id: string, price: number) => void;
// }

// export default function ModuleTable({
//   modules,
//   onFeatureToggle,
//   onPriceChange,
// }: Props) {
//   const [editing, setEditing] = useState<string | null>(null);
//   const [expandedSubmodules, setExpandedSubmodules] = useState<string[]>([]);

//   const getModuleFeatures = (module: ProductModule) =>
//     module.subModules.flatMap((sub) => sub.features);

//   const getSelectionStatus = (
//     features: { selected: boolean }[]
//   ) => {
//     const selectedCount = features.filter((f) => f.selected).length;

//     return {
//       checked:
//         features.length > 0 && selectedCount === features.length,
//       indeterminate:
//         selectedCount > 0 && selectedCount < features.length,
//     };
//   };

//   const handleModuleToggle = (module: ProductModule) => {
//     const features = getModuleFeatures(module);
//     const allSelected =
//       features.length > 0 &&
//       features.every((f) => f.selected);

//     features.forEach((feature) => {
//       if (feature.selected === allSelected) {
//         onFeatureToggle(feature.id);
//       }
//     });
//   };

//   const handleSubmoduleToggle = (
//     sub: ProductModule["subModules"][number]
//   ) => {
//     const allSelected =
//       sub.features.length > 0 &&
//       sub.features.every((f) => f.selected);

//     sub.features.forEach((feature) => {
//       if (feature.selected === allSelected) {
//         onFeatureToggle(feature.id);
//       }
//     });
//   };

//   const toggleDropdown = (id: string) => {
//     setExpandedSubmodules((current) =>
//       current.includes(id)
//         ? current.filter((item) => item !== id)
//         : [...current, id]
//     );
//   };

//   return (
//     <div className="pm-table-wrapper">
//       <table className="pm-table pm-dropdown-table">
//         <thead>
//           <tr>
//             <th>#</th>
//             <th>Module</th>
//             <th>Sub Module</th>
//             <th>Features</th>
//             <th>Price (₹)</th>
//             <th>Actions</th>
//           </tr>
//         </thead>

//         <tbody>
//           {modules.map((module, mi) => {
//             const moduleFeatures = getModuleFeatures(module);
//             const moduleStatus = getSelectionStatus(moduleFeatures);

//             const moduleRows = module.subModules.reduce(
//               (total, sub) =>
//                 total +
//                 1 +
//                 (expandedSubmodules.includes(sub.id)
//                   ? sub.features.length
//                   : 0),
//               0
//             );

//             return (
//               <Fragment key={module.id}>
//                 {module.subModules.map((sub, si) => {
//                   const isExpanded = expandedSubmodules.includes(sub.id);
//                   const isEditing = editing === sub.id;
//                   const subStatus = getSelectionStatus(sub.features);

//                   return (
//                     <Fragment key={sub.id}>
//                       {/* Submodule Header Row */}
//                       <tr className="pm-submodule-row">

//                         {si === 0 && (
//                           <>
//                             <td rowSpan={moduleRows}>
//                               {mi + 1}
//                             </td>

//                             <td
//                               rowSpan={moduleRows}
//                               className="pm-module-cell"
//                             >
//                               <label className="pm-feature">
//                                 <input
//                                   type="checkbox"
//                                   checked={moduleStatus.checked}
//                                   ref={(el) => {
//                                     if (el) {
//                                       el.indeterminate =
//                                         moduleStatus.indeterminate;
//                                     }
//                                   }}
//                                   onChange={() =>
//                                     handleModuleToggle(module)
//                                   }
//                                 />

//                                 <span className="pm-module-badge">
//                                   {module.name}
//                                 </span>
//                               </label>
//                             </td>
//                           </>
//                         )}

//                         <td
//                           rowSpan={
//                             isExpanded
//                               ? sub.features.length + 1
//                               : 1
//                           }
//                         >
//                           <div className="pm-submodule-header">
//                             <label className="pm-feature">
//                               <input
//                                 type="checkbox"
//                                 checked={subStatus.checked}
//                                 ref={(el) => {
//                                   if (el) {
//                                     el.indeterminate =
//                                       subStatus.indeterminate;
//                                   }
//                                 }}
//                                 onChange={() =>
//                                   handleSubmoduleToggle(sub)
//                                 }
//                               />

//                               <span className="pm-submodule-badge">
//                                 {sub.name}
//                               </span>
//                             </label>

//                             <button
//                               type="button"
//                               className="pm-dropdown-button"
//                               onClick={() =>
//                                 toggleDropdown(sub.id)
//                               }
//                               aria-expanded={isExpanded}
//                             >
//                               {isExpanded ? (
//                                 <ChevronDown size={17} />
//                               ) : (
//                                 <ChevronRight size={17} />
//                               )}
//                             </button>
//                           </div>
//                         </td>

//                         <td>
//                           <span className="pm-feature-count">
//                             {sub.features.length} Features
//                           </span>
//                         </td>

//                         <td className="pm-empty-price">—</td>

//                         <td>
//                           <button
//                             type="button"
//                             className="pm-dropdown-button pm-view-button"
//                             onClick={() =>
//                               toggleDropdown(sub.id)
//                             }
//                           >
//                             {isExpanded ? "Hide" : "View"}
//                           </button>
//                         </td>
//                       </tr>

//                       {/* Feature Rows - Correct Column Alignment */}
//                       {isExpanded &&
//                         sub.features.map((feature, fi) => (
//                           <tr
//                             key={feature.id}
//                             className="pm-feature-detail-row"
//                           >
//                             {/* Features column */}
//                             <td>
//                               <label className="pm-feature">
//                                 <input
//                                   type="checkbox"
//                                   checked={feature.selected}
//                                   onChange={() =>
//                                     onFeatureToggle(feature.id)
//                                   }
//                                 />

//                                 {feature.name}
//                               </label>
//                             </td>

//                             {/* Price column */}
//                             <td>
//                               <input
//                                 className="pm-price-input"
//                                 type="number"
//                                 min="0"
//                                 step="0.01"
//                                 value={feature.price}
//                                 readOnly={!isEditing}
//                                 onChange={(e) =>
//                                   onPriceChange(
//                                     feature.id,
//                                     Math.max(
//                                       0,
//                                       Number(e.target.value) || 0
//                                     )
//                                   )
//                                 }
//                               />
//                             </td>

//                             {/* Actions column */}
//                             {fi === 0 && (
//                               <td rowSpan={sub.features.length}>
//                                 <button
//                                   type="button"
//                                   className="pm-edit-button"
//                                   onClick={() =>
//                                     setEditing(
//                                       isEditing ? null : sub.id
//                                     )
//                                   }
//                                 >
//                                   {isEditing
//                                     ? "✓ Save Price"
//                                     : "✎ Edit Price"}
//                                 </button>
//                               </td>
//                             )}
//                           </tr>
//                         ))}
//                     </Fragment>
//                   );
//                 })}
//               </Fragment>
//             );
//           })}
//         </tbody>
//       </table>

//       <style>{`
//         .pm-dropdown-table {
//           width: 100%;
//           border-collapse: collapse;
//         }

//         .pm-dropdown-table td {
//           vertical-align: middle;
//         }

//         .pm-dropdown-table .pm-module-cell {
//           vertical-align: top;
//           padding-top: 20px;
//         }

//         .pm-submodule-header {
//           display: flex;
//           align-items: center;
//           justify-content: space-between;
//           gap: 10px;
//         }

//         .pm-dropdown-button {
//           display: inline-flex;
//           align-items: center;
//           justify-content: center;
//           min-width: 32px;
//           height: 30px;
//           border: 1px solid #e2d5fa;
//           border-radius: 6px;
//           background: white;
//           color: #7137df;
//           cursor: pointer;
//         }

//         .pm-dropdown-button:hover {
//           background: #f4efff;
//         }

//         .pm-view-button {
//           padding: 0 12px;
//           font-size: 12px;
//           font-weight: 600;
//         }

//         .pm-feature-count {
//           display: inline-block;
//           background: #f5f3fa;
//           color: #64748b;
//           padding: 5px 9px;
//           border-radius: 5px;
//           font-size: 12px;
//           white-space: nowrap;
//         }

//         .pm-feature-detail-row {
//           background: #fff;
//         }

//         .pm-feature-detail-row td {
//           padding: 12px;
//         }

//         .pm-empty-price {
//           color: #94a3b8;
//         }

//         .pm-dropdown-table input[type="checkbox"] {
//           accent-color: #7137df;
//           cursor: pointer;
//           flex-shrink: 0;
//         }

//         .pm-dropdown-table .pm-feature {
//           white-space: normal;
//         }

//         .pm-price-input {
//           max-width: 135px;
//           width: 100%;
//         }
//       `}</style>
//     </div>
//   );
// }

import { Fragment, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { ProductModule } from "../types/productMatrix.types";

interface Props {
  modules: ProductModule[];
  onFeatureToggle: (id: string) => void;
  onPriceChange: (id: string, price: number) => void;
}

export default function ModuleTable({
  modules,
  onFeatureToggle,
  onPriceChange,
}: Props) {
  const [editing, setEditing] = useState<string | null>(null);
  const [expandedSubmodules, setExpandedSubmodules] = useState<string[]>([]);

  const getModuleFeatures = (module: ProductModule) =>
    module.subModules.flatMap((sub) => sub.features);

  const getSelectionStatus = (
    features: { selected: boolean }[]
  ) => {
    const selectedCount = features.filter((f) => f.selected).length;

    return {
      checked:
        features.length > 0 && selectedCount === features.length,
      indeterminate:
        selectedCount > 0 && selectedCount < features.length,
    };
  };

  const handleModuleToggle = (module: ProductModule) => {
    const features = getModuleFeatures(module);

    const allSelected =
      features.length > 0 &&
      features.every((f) => f.selected);

    features.forEach((feature) => {
      if (feature.selected === allSelected) {
        onFeatureToggle(feature.id);
      }
    });
  };

  const handleSubmoduleToggle = (
    sub: ProductModule["subModules"][number]
  ) => {
    const allSelected =
      sub.features.length > 0 &&
      sub.features.every((f) => f.selected);

    sub.features.forEach((feature) => {
      if (feature.selected === allSelected) {
        onFeatureToggle(feature.id);
      }
    });
  };

  const toggleDropdown = (id: string) => {
    setExpandedSubmodules((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id]
    );
  };

  return (
    <div className="pm-table-wrapper">
      <table className="pm-table pm-dropdown-table">
        <thead>
          <tr>
            <th>#</th>
            <th>Module</th>
            <th>Sub Module</th>
            <th>Features</th>
            <th>Price (₹)</th>
            <th>Actions</th>
          </tr>
        </thead>

        <tbody>
          {modules.map((module, mi) => {
            const moduleFeatures = getModuleFeatures(module);
            const moduleStatus = getSelectionStatus(moduleFeatures);

            const moduleRows = module.subModules.reduce(
              (total, sub) =>
                total +
                1 +
                (expandedSubmodules.includes(sub.id)
                  ? sub.features.length
                  : 0),
              0
            );

            return (
              <Fragment key={module.id}>
                {module.subModules.map((sub, si) => {
                  const isExpanded = expandedSubmodules.includes(sub.id);
                  const isEditing = editing === sub.id;
                  const subStatus = getSelectionStatus(sub.features);

                  return (
                    <Fragment key={sub.id}>
                      {/* Submodule Header */}
                      <tr className="pm-submodule-row">
                        {si === 0 && (
                          <>
                            <td rowSpan={moduleRows}>
                              {mi + 1}
                            </td>

                            <td
                              rowSpan={moduleRows}
                              className="pm-module-cell"
                            >
                              <label className="pm-feature">
                                <input
                                  type="checkbox"
                                  checked={moduleStatus.checked}
                                  ref={(el) => {
                                    if (el) {
                                      el.indeterminate =
                                        moduleStatus.indeterminate;
                                    }
                                  }}
                                  onChange={() =>
                                    handleModuleToggle(module)
                                  }
                                />

                                <span className="pm-module-badge">
                                  {module.name}
                                </span>
                              </label>
                            </td>
                          </>
                        )}

                        <td
                          rowSpan={
                            isExpanded
                              ? sub.features.length + 1
                              : 1
                          }
                          className="pm-submodule-cell"
                        >
                          <div className="pm-submodule-header">
                            <label className="pm-feature">
                              <input
                                type="checkbox"
                                checked={subStatus.checked}
                                ref={(el) => {
                                  if (el) {
                                    el.indeterminate =
                                      subStatus.indeterminate;
                                  }
                                }}
                                onChange={() =>
                                  handleSubmoduleToggle(sub)
                                }
                              />

                              <span className="pm-submodule-badge">
                                {sub.name}
                              </span>
                            </label>

                            <button
                              type="button"
                              className="pm-dropdown-button"
                              onClick={() => toggleDropdown(sub.id)}
                              aria-expanded={isExpanded}
                            >
                              {isExpanded ? (
                                <ChevronDown size={17} />
                              ) : (
                                <ChevronRight size={17} />
                              )}
                            </button>
                          </div>
                        </td>

                        <td>
                          <span className="pm-feature-count">
                            {sub.features.length} Features
                          </span>
                        </td>

                        <td className="pm-empty-price">—</td>

                        <td>
                          <button
                            type="button"
                            className="pm-dropdown-button pm-view-button"
                            onClick={() => toggleDropdown(sub.id)}
                          >
                            {isExpanded ? "Hide" : "View"}
                          </button>
                        </td>
                      </tr>

                      {/* Expanded Feature Rows */}
                      {isExpanded &&
                        sub.features.map((feature) => (
                          <tr
                            key={feature.id}
                            className="pm-feature-detail-row"
                          >
                            {/* Feature Name */}
                            <td>
                              <label className="pm-feature">
                                <input
                                  type="checkbox"
                                  checked={feature.selected}
                                  onChange={() =>
                                    onFeatureToggle(feature.id)
                                  }
                                />

                                {feature.name}
                              </label>
                            </td>

                            {/* Feature Price */}
                            <td>
                              <input
                                className="pm-price-input"
                                type="number"
                                min="0"
                                step="1"
                                value={feature.price}
                                readOnly={!isEditing}
                                onChange={(e) => {
                                  const value = e.target.value;

                                  onPriceChange(
                                    feature.id,
                                    value === ""
                                      ? 0
                                      : Math.max(
                                          0,
                                          Math.floor(Number(value) || 0)
                                        )
                                  );
                                }}
                              />
                            </td>

                            {/* Edit Price */}
                            {sub.features[0].id === feature.id && (
                              <td rowSpan={sub.features.length}>
                                <button
                                  type="button"
                                  className="pm-edit-button"
                                  onClick={() =>
                                    setEditing(
                                      isEditing ? null : sub.id
                                    )
                                  }
                                >
                                  {isEditing
                                    ? "✓ Save Price"
                                    : "✎ Edit Price"}
                                </button>
                              </td>
                            )}
                          </tr>
                        ))}
                    </Fragment>
                  );
                })}
              </Fragment>
            );
          })}
        </tbody>
      </table>

      <style>{`
        .pm-dropdown-table {
          width: 100%;
          border-collapse: collapse;
        }

        .pm-dropdown-table td {
          vertical-align: middle;
        }

        .pm-dropdown-table .pm-module-cell {
          vertical-align: top;
          padding-top: 20px;
        }

        /* Submodule always stays at the top */
        .pm-dropdown-table .pm-submodule-cell {
          vertical-align: top !important;
          padding-top: 18px;
        }

        .pm-submodule-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
        }

        .pm-dropdown-button {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          min-width: 32px;
          height: 30px;
          border: 1px solid #e2d5fa;
          border-radius: 6px;
          background: white;
          color: #7137df;
          cursor: pointer;
        }

        .pm-dropdown-button:hover {
          background: #f4efff;
        }

        .pm-view-button {
          padding: 0 12px;
          font-size: 12px;
          font-weight: 600;
        }

        .pm-feature-count {
          display: inline-block;
          background: #f5f3fa;
          color: #64748b;
          padding: 5px 9px;
          border-radius: 5px;
          font-size: 12px;
          white-space: nowrap;
        }

        .pm-feature-detail-row {
          background: #fff;
        }

        .pm-feature-detail-row td {
          padding: 12px;
        }

        .pm-empty-price {
          color: #94a3b8;
        }

        .pm-dropdown-table input[type="checkbox"] {
          accent-color: #7137df;
          cursor: pointer;
          flex-shrink: 0;
        }

        .pm-dropdown-table .pm-feature {
          white-space: normal;
        }

        .pm-price-input {
          max-width: 135px;
          width: 100%;
        }
      `}</style>
    </div>
  );
}
