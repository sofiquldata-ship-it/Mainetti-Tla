import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-react';
import { ArrangeableBlockGrid, ArrangeableFieldGrid } from '../components/ui/ArrangeableGrid';
import { DataColumn, DataTable } from '../components/ui/DataTable';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useErp } from '../context/ErpContext';
import { ProductOptionCategory, ProductOptionMaster } from '../types/erp';
import { FILTER_CONTROL_CLS, FORM_INPUT_CLS } from '../utils/uiStyles';

const OPTION_CATEGORIES: ProductOptionCategory[] = [
  'Label / Product Type',
  'Fold / Finish Type',
  'Mushak Product Type',
  'Unit of Measure',
  'Material / Substrate',
  'Payment Term',
  'Shipping Term',
  'Shipping Mode',
];

export const ProductOptionsPanel: React.FC<{
  defaultCategory?: ProductOptionCategory;
  formOpen?: boolean;
  onToggleForm?: () => void;
}> = ({
  defaultCategory = 'Label / Product Type',
  formOpen: controlledFormOpen,
  onToggleForm,
}) => {
  const { state, can, notify, upsertProductOption, deleteProductOption } = useErp();

  const [localFormOpen, setLocalFormOpen] = useState(true);
  const isFormOpen = controlledFormOpen ?? localFormOpen;
  const toggleForm = onToggleForm ?? (() => setLocalFormOpen((o) => !o));

  const [editingOptId, setEditingOptId] = useState<string | null>(null);
  const [optCategoryFilter, setOptCategoryFilter] = useState<'ALL' | ProductOptionCategory>(defaultCategory);
  const [optForm, setOptForm] = useState<Omit<ProductOptionMaster, 'id' | 'code'>>({
    category: defaultCategory,
    name: '',
    defaultHsCode: '',
    description: '',
    status: 'Active',
  });

  const nextOptionCode = useMemo(() => {
    const maxNum = state.productOptions.reduce((max, o) => {
      const m = o.code.match(/(\d+)$/);
      const n = m ? parseInt(m[1], 10) : 0;
      return n > max ? n : max;
    }, 0);
    return `OPT-${String(maxNum + 1).padStart(4, '0')}`;
  }, [state.productOptions]);

  const handleSaveOption = (e: React.FormEvent) => {
    e.preventDefault();
    if (!can(editingOptId ? 'Edit' : 'Create')) {
      notify('Permission denied for current user role.', 'error');
      return;
    }
    if (!optForm.name.trim()) {
      notify('Option / Product Type Name is required.', 'error');
      return;
    }
    const duplicate = state.productOptions.some(
      (o) =>
        o.id !== editingOptId &&
        o.category === optForm.category &&
        o.name.trim().toLowerCase() === optForm.name.trim().toLowerCase()
    );
    if (duplicate) {
      notify(`"${optForm.name.trim()}" already exists under ${optForm.category}.`, 'warning');
      return;
    }
    const existing = state.productOptions.find((o) => o.id === editingOptId);
    const payload: ProductOptionMaster = {
      ...optForm,
      name: optForm.name.trim(),
      defaultHsCode: optForm.defaultHsCode?.trim() || '',
      description: optForm.description?.trim() || '',
      id: editingOptId || `opt-${Date.now()}`,
      code: existing?.code || nextOptionCode,
    };
    upsertProductOption(payload);
    notify(
      editingOptId
        ? `Updated ${payload.category}: ${payload.name} (${payload.code}).`
        : `Added ${payload.category}: ${payload.name} (${payload.code}).`,
      'success'
    );
    setEditingOptId(null);
    setOptForm({
      category: optForm.category,
      name: '',
      defaultHsCode: '',
      description: '',
      status: 'Active',
    });
  };

  const handleDeleteOption = (opt: ProductOptionMaster) => {
    if (!can('Delete Draft')) {
      notify('Only authorized roles can delete master options.', 'error');
      return;
    }
    const inArtwork = state.artworks.some(
      (a) =>
        a.labelType === opt.name ||
        a.foldType === opt.name ||
        a.unit === opt.name ||
        a.material === opt.name
    );
    const inPriceBook = state.priceBook.some(
      (p) => p.mushakProductType === opt.name || p.productType === opt.name
    );
    if (inArtwork || inPriceBook) {
      notify(
        `Cannot delete "${opt.name}": used in Product / Artwork Master or Price Book. Set status to Inactive instead.`,
        'error'
      );
      return;
    }
    deleteProductOption(opt.id);
    notify(`Removed option ${opt.name} (${opt.code}).`, 'info');
  };

  const filteredOptions = useMemo(() => {
    return state.productOptions.filter((o) =>
      optCategoryFilter === 'ALL' ? true : o.category === optCategoryFilter
    );
  }, [state.productOptions, optCategoryFilter]);

  const optionCols: DataColumn<ProductOptionMaster>[] = [
    {
      key: 'code',
      header: 'Code',
      sortValue: (r) => r.code,
      render: (r) => <span className="font-mono-tabular font-semibold text-[#9E1B32]">{r.code}</span>,
    },
    {
      key: 'category',
      header: 'Category',
      sortValue: (r) => r.category,
      render: (r) => (
        <span className="text-xs font-medium text-[#475569]">{r.category}</span>
      ),
    },
    {
      key: 'name',
      header: 'Option / Value',
      sortValue: (r) => r.name,
      render: (r) => (
        <div>
          <p className="font-medium text-[#0F172A]">{r.name}</p>
          {r.description && <p className="text-[11px] text-[#64748B]">{r.description}</p>}
        </div>
      ),
    },
    {
      key: 'hsCode',
      header: 'Default HS Code',
      sortValue: (r) => r.defaultHsCode || '',
      render: (r) => <span className="font-mono-tabular text-xs text-[#334155]">{r.defaultHsCode || '—'}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (r) => r.status,
      render: (r) => <StatusBadge label={r.status} tone={r.status === 'Active' ? 'success' : 'neutral'} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              upsertProductOption({
                ...r,
                status: r.status === 'Active' ? 'Inactive' : 'Active',
              });
              notify(
                `${r.name} set to ${r.status === 'Active' ? 'Inactive' : 'Active'}.`,
                'info'
              );
            }}
            className="rounded-md px-2 py-1 text-[11px] font-medium text-[#475569] border border-[#E2E8F0] hover:bg-[#F8FAFC] hover:text-[#0F172A] transition-colors whitespace-nowrap"
          >
            {r.status === 'Active' ? 'Deactivate' : 'Activate'}
          </button>
          <button
            type="button"
            onClick={() => {
              if (!isFormOpen) toggleForm();
              setEditingOptId(r.id);
              setOptForm({
                category: r.category,
                name: r.name,
                defaultHsCode: r.defaultHsCode || '',
                description: r.description || '',
                status: r.status,
              });
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="rounded-md px-2.5 py-1 text-xs font-medium text-[#334155] border border-[#E2E8F0] hover:bg-[#F8FAFC] hover:border-[#CBD5E1] transition-colors"
          >
            Edit
          </button>
          <button
            type="button"
            onClick={() => handleDeleteOption(r)}
            className="rounded-md p-1.5 text-[#64748B] hover:text-[#DC2626] hover:bg-[#FEF2F2] transition-colors"
            title="Delete Option"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const inputCls = FORM_INPUT_CLS;
  const activeOptionCode = editingOptId
    ? state.productOptions.find((o) => o.id === editingOptId)?.code
    : nextOptionCode;

  return (
    <ArrangeableBlockGrid
      layoutId="master-data:product-options-sections"
      gridClassName="space-y-4"
      items={[
        {
          key: 'form',
          title: 'Product Type / Trade Lookup Form',
          render: () => (
            <section className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
              <div className="px-4 sm:px-5 py-3 border-b border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between gap-3">
                <div className="min-w-0 flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                  <h2 className="text-sm font-semibold text-[#0F172A] truncate">
                    {editingOptId ? 'Edit Lookup Option' : `Register ${defaultCategory}`}
                  </h2>
                  <span className="text-[#CBD5E1]" aria-hidden="true">·</span>
                  <span className="text-xs font-mono-tabular text-[#64748B]">
                    {activeOptionCode}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={toggleForm}
                  className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-medium text-[#475569] hover:text-[#0F172A] hover:bg-[#F8FAFC] transition-colors whitespace-nowrap shrink-0"
                >
                  {isFormOpen ? (
                    <>
                      <ChevronUp className="h-3.5 w-3.5" />
                      <span>Hide Form</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="h-3.5 w-3.5" />
                      <span>Show Form</span>
                    </>
                  )}
                </button>
              </div>

              {isFormOpen && (
                <form onSubmit={handleSaveOption}>
                  <div className="p-4 sm:p-5">
                    <ArrangeableFieldGrid
                      layoutId="master-data:product-options-form"
                      gridClassName="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-3"
                      items={[
                        {
                          key: 'category',
                          label: 'Option Category *',
                          render: () => (
                            <select
                              value={optForm.category}
                              onChange={(e) =>
                                setOptForm({
                                  ...optForm,
                                  category: e.target.value as ProductOptionCategory,
                                })
                              }
                              className={inputCls}
                            >
                              {OPTION_CATEGORIES.map((cat) => (
                                <option key={cat} value={cat}>
                                  {cat}
                                </option>
                              ))}
                            </select>
                          ),
                        },
                        {
                          key: 'name',
                          label: 'Option / Value Name *',
                          render: () => (
                            <input
                              type="text"
                              required
                              placeholder={`Enter ${optForm.category.toLowerCase()} name`}
                              value={optForm.name}
                              onChange={(e) => setOptForm({ ...optForm, name: e.target.value })}
                              className={inputCls}
                            />
                          ),
                        },
                        {
                          key: 'defaultHsCode',
                          label: 'Default HS Code',
                          render: () => (
                            <input
                              type="text"
                              placeholder="e.g. 5807.10.00"
                              value={optForm.defaultHsCode || ''}
                              onChange={(e) =>
                                setOptForm({ ...optForm, defaultHsCode: e.target.value })
                              }
                              className={`${inputCls} font-mono-tabular`}
                            />
                          ),
                        },
                        {
                          key: 'status',
                          label: 'Status',
                          render: () => (
                            <select
                              value={optForm.status}
                              onChange={(e) =>
                                setOptForm({
                                  ...optForm,
                                  status: e.target.value as 'Active' | 'Inactive',
                                })
                              }
                              className={inputCls}
                            >
                              <option value="Active">Active</option>
                              <option value="Inactive">Inactive</option>
                            </select>
                          ),
                        },
                        {
                          key: 'description',
                          label: 'Specification / Usage Notes',
                          className: 'sm:col-span-2 lg:col-span-4',
                          render: () => (
                            <input
                              type="text"
                              placeholder="Optional compliance, packaging, or Mushak usage note..."
                              value={optForm.description || ''}
                              onChange={(e) =>
                                setOptForm({ ...optForm, description: e.target.value })
                              }
                              className={inputCls}
                            />
                          ),
                        },
                      ]}
                    />
                  </div>

                  <div className="px-4 sm:px-5 py-3 bg-[#F8FAFC] border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-[#64748B]">
                      Auto-synced with Product Master, Price Book, and Proforma Invoice dropdowns.
                    </span>
                    <div className="flex items-center gap-2 ml-auto">
                      {editingOptId && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingOptId(null);
                            setOptForm({
                              category: defaultCategory,
                              name: '',
                              defaultHsCode: '',
                              description: '',
                              status: 'Active',
                            });
                          }}
                          className="h-9 px-3.5 rounded-lg border border-[#CBD5E1] bg-white text-xs font-medium text-[#334155] hover:bg-[#F1F5F9] transition-colors whitespace-nowrap"
                        >
                          Cancel
                        </button>
                      )}
                      <button
                        type="submit"
                        className="h-9 inline-flex items-center gap-1.5 rounded-lg bg-[#9E1B32] px-4 text-xs font-semibold text-white hover:bg-[#7D1527] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>{editingOptId ? 'Update Option' : 'Save Option'}</span>
                      </button>
                    </div>
                  </div>
                </form>
              )}
            </section>
          ),
        },
        {
          key: 'table',
          title: 'Product & Artwork Options Table',
          render: () => (
            <DataTable
              tableId="product-options"
              data={filteredOptions}
              columns={optionCols}
              rowKey={(r) => r.id}
              searchPlaceholder="Search option code, category, product type, HS code..."
              searchFilter={(r, q) =>
                `${r.code} ${r.category} ${r.name} ${r.defaultHsCode || ''} ${r.description || ''}`
                  .toLowerCase()
                  .includes(q)
              }
              filterToolbar={
                <select
                  value={optCategoryFilter}
                  onChange={(e) =>
                    setOptCategoryFilter(e.target.value as 'ALL' | ProductOptionCategory)
                  }
                  className={FILTER_CONTROL_CLS}
                >
                  <option value="ALL">
                    All Categories ({state.productOptions.length})
                  </option>
                  {OPTION_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat} ({state.productOptions.filter((o) => o.category === cat).length})
                    </option>
                  ))}
                </select>
              }
            />
          ),
        },
      ]}
    />
  );
};
