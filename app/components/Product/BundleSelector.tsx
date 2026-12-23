import { useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import type { BundleOptionChoice, BundleOptionGroup } from '~/lib/shopify/bundle';

interface BundleSelectorProps {
  groups: BundleOptionGroup[];
  selectedOptions: Record<string, string>;
  onSelectOption: (groupName: string, choiceLabel: string) => void;
}

interface ProductSubGroup {
  productTitle: string;
  imageUrl: string | null;
  imageAlt: string;
  choices: Array<BundleOptionChoice & { shortLabel: string }>;
}

function splitChoiceLabel(choice: BundleOptionChoice): { productTitle: string; shortLabel: string } {
  const separator = ' — ';
  if (choice.label.includes(separator)) {
    const idx = choice.label.indexOf(separator);
    return {
      productTitle: choice.productTitle || choice.label.slice(0, idx).trim(),
      shortLabel: choice.label.slice(idx + separator.length).trim(),
    };
  }
  return {
    productTitle: choice.productTitle || '',
    shortLabel: choice.variantTitle || choice.label,
  };
}

function groupChoicesByProduct(choices: BundleOptionChoice[]): ProductSubGroup[] {
  const map = new Map<string, ProductSubGroup>();

  for (const choice of choices) {
    const { productTitle, shortLabel } = splitChoiceLabel(choice);
    const key = productTitle || '__default__';
    let entry = map.get(key);
    if (!entry) {
      entry = {
        productTitle,
        imageUrl: choice.imageUrl || null,
        imageAlt: choice.imageAlt || productTitle || choice.label,
        choices: [],
      };
      map.set(key, entry);
    } else if (!entry.imageUrl && choice.imageUrl) {
      entry.imageUrl = choice.imageUrl;
    }
    entry.choices.push({ ...choice, shortLabel });
  }

  return Array.from(map.values());
}

export function BundleSelector({
  groups,
  selectedOptions,
  onSelectOption,
}: BundleSelectorProps) {
  // Tracks which product sub-group is expanded when a bundle step has multiple products
  const [activeProducts, setActiveProducts] = useState<Record<string, string>>({});

  const groupedData = useMemo(
    () =>
      groups.map((group) => ({
        group,
        subGroups: groupChoicesByProduct(group.choices),
      })),
    [groups],
  );

  if (!groups || groups.length === 0) return null;

  return (
    <div className="w-full mb-6 space-y-3">
      {/* Step Cards */}
      <div className="space-y-3">
        {groupedData.map(({ group, subGroups }, index) => {
          const selectedLabel = selectedOptions[group.name];
          const selectedChoice = group.choices.find((c) => c.label === selectedLabel);
          const hasMultipleProducts = subGroups.length > 1;

          // Determine which product sub-group is currently active in the UI
          const selectedSubGroup = selectedChoice
            ? subGroups.find((sg) => sg.choices.some((c) => c.label === selectedChoice.label))
            : undefined;
          const activeProductTitle =
            activeProducts[group.name] ||
            selectedSubGroup?.productTitle ||
            subGroups[0]?.productTitle ||
            '';
          const activeSubGroup =
            subGroups.find((sg) => sg.productTitle === activeProductTitle) || subGroups[0];

          return (
            <div
              key={group.name}
              className={`rounded-xl border p-4 transition-colors ${
                selectedChoice
                  ? 'border-gray-300 bg-white'
                  : 'border-gray-200 bg-gray-50/50'
              }`}
            >
              {/* Step Header */}
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 ${
                      selectedChoice
                        ? 'bg-emerald-600 text-white'
                        : 'bg-black text-white'
                    }`}
                  >
                    {selectedChoice ? <Check className="w-3.5 h-3.5" /> : index + 1}
                  </span>
                  <span className="text-sm font-semibold text-gray-900">
                    Choose {group.name}
                  </span>
                </div>

                {selectedChoice ? (
                  <span className="text-xs font-medium text-emerald-700 truncate max-w-[55%]">
                    {selectedChoice.label}
                  </span>
                ) : (
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 flex-shrink-0">
                    Required
                  </span>
                )}
              </div>

              {/* Product Style Selector (shown when a step has multiple products, e.g., Pure White vs Pure Women) */}
              {hasMultipleProducts && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-3">
                  {subGroups.map((sg) => {
                    const isActive = sg.productTitle === activeSubGroup?.productTitle;
                    const hasSelectedInProduct = sg.choices.some(
                      (c) => c.label === selectedLabel,
                    );
                    const hasAvailableVariant = sg.choices.some((c) => c.availableForSale);

                    return (
                      <button
                        key={sg.productTitle}
                        type="button"
                        disabled={!hasAvailableVariant}
                        onClick={() => {
                          setActiveProducts((prev) => ({
                            ...prev,
                            [group.name]: sg.productTitle,
                          }));
                          // Auto-select if this product has only 1 available variant
                          const availableChoices = sg.choices.filter((c) => c.availableForSale);
                          if (availableChoices.length === 1) {
                            onSelectOption(group.name, availableChoices[0].label);
                          }
                        }}
                        className={`flex items-center gap-2.5 p-2 rounded-lg border text-left transition-all ${
                          !hasAvailableVariant
                            ? 'opacity-50 cursor-not-allowed border-gray-200 bg-gray-100'
                            : isActive
                              ? 'border-black bg-white ring-1 ring-black cursor-pointer'
                              : hasSelectedInProduct
                                ? 'border-emerald-500 bg-emerald-50/40 cursor-pointer'
                                : 'border-gray-200 bg-white hover:border-gray-400 cursor-pointer'
                        }`}
                      >
                        {sg.imageUrl && (
                          <img
                            src={sg.imageUrl}
                            alt={sg.imageAlt}
                            className="w-10 h-10 rounded object-cover flex-shrink-0 border border-gray-100"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-gray-900 truncate">
                            {sg.productTitle}
                          </div>
                          <div className="text-[11px] text-gray-500">
                            {sg.choices.filter((c) => c.availableForSale).length} options
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Single-Product Header (when only 1 product exists in this group, e.g. Sleeve Logo Polo) */}
              {!hasMultipleProducts && activeSubGroup?.productTitle && (
                <div className="flex items-center gap-2.5 mb-2.5">
                  {activeSubGroup.imageUrl && (
                    <img
                      src={activeSubGroup.imageUrl}
                      alt={activeSubGroup.imageAlt}
                      className="w-9 h-9 rounded object-cover flex-shrink-0 border border-gray-100"
                    />
                  )}
                  <span className="text-xs font-medium text-gray-700">
                    {activeSubGroup.productTitle}
                  </span>
                </div>
              )}

              {/* Variant / Size Pills (strictly 1 selectable per group) */}
              {activeSubGroup && (
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={group.name}>
                  {activeSubGroup.choices.map((choice) => {
                    const isSelected = selectedLabel === choice.label;
                    const isDisabled = !choice.availableForSale;

                    return (
                      <button
                        key={choice.label}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        disabled={isDisabled}
                        onClick={() => {
                          if (!isDisabled) {
                            onSelectOption(group.name, choice.label);
                          }
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${
                          isDisabled
                            ? 'border-gray-200 bg-gray-100 text-gray-400 line-through cursor-not-allowed'
                            : isSelected
                              ? 'border-black bg-black text-white shadow-xs cursor-pointer'
                              : 'border-gray-300 bg-white text-gray-800 hover:border-black cursor-pointer'
                        }`}
                      >
                        {choice.shortLabel}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
