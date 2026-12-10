import React, { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { ArrangeableBlockGrid, ArrangeableFieldGrid } from '../components/ui/ArrangeableGrid';
import { DataColumn, DataTable } from '../components/ui/DataTable';
import { MintSection } from '../components/ui/MintSection';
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

export const ProductOptionsPanel: React.FC<{ defaultCategory?: ProductOptionCategory }> = ({
  defaultCategory = 'Label / Product Type',
}) => {
  const { state, can, notify, upsertProductOption, deleteProductOption } = useErp();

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
      header: 'Master Category',
      sortValue: (r) => r.category,
      render: (r) => (
        <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#F1F5F9] text-[11px] font-semibold text-[#334155]">
          {r.category}
        </span>
      ),
    },
    {
      key: 'name',
      header: 'Option / Product Type Name',
      sortValue: (r) => r.name,
      render: (r) => (
        <div>
          <p className="font-semibold text-[#0F172A]">{r.name}</p>
          {r.description && <p className="text-[11px] text-[#64748B]">{r.description}</p>}
        </div>
      ),
    },
    {
      key: 'hsCode',
      header: 'Default HS Code',
      sortValue: (r) => r.defaultHsCode || '',
      render: (r) => <span className="font-mono-tabular text-xs">{r.defaultHsCode || '-'}</span>,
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
            className="rounded px-2 py-1 text-[11px] font-medium text-[#475569] border border-[#CBD5E1] hover:bg-[#F1F5F9]"
          >
            {r.status === 'Active' ? 'Deactivate' : 'Activate'}
          </button>
          <button
            type="button"
            onClick={() => {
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
            className="rounded px-2 py-1 text-xs font-medium text-[#334155] border border-[#CBD5E1] hover:bg-[#F1F5F9]"
          >
            Edit
          </button>
          <button
            type="button"
            onClick={() => handleDeleteOption(r)}
            className="rounded p-1.5 text-[#64748B] hover:text-[#9E1B32] hover:bg-[#F9EBEE]"
            title="Delete Option"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const inputCls = FORM_INPUT_CLS;

  return (
    <ArrangeableBlockGrid
      layoutId="master-data:product-options-sections"
      gridClassName="space-y-2.5"
      items={[
        {
          key: 'form',
          title: 'Section 01 — Product Type / Artwork Option Form',
          render: () => (
            <MintSection
              stepNumber="01"
              title={
                editingOptId
                  ? 'Edit Product / Artwork Option'
                  : 'Register New Product Type / Artwork Option (Auto-Synced to Product Master & Price Book)'
              }
            >
              <form onSubmit={handleSaveOption} className="space-y-3.5">
                <ArrangeableFieldGrid
                  layoutId="master-data:product-options-form"
                  gridClassName="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5"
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
                      label: 'Option / Product Type Name *',
                      render: () => (
                        <input
                          type="text"
                          required
                          value={optForm.name}
                          onChange={(e) => setOptForm({ ...optForm, name: e.target.value })}
                          className={inputCls}
                        />
                      ),
                    },
                    {
                      key: 'defaultHsCode',
                      label: 'Default HS Code (Optional)',
                      render: () => (
                        <input
                          type="text"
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
                      className: 'sm:col-span-2 lg:col-span-3',
                      render: () => (
                        <input
                          type="text"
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

                <div className="flex items-center justify-end gap-2">
                  {editingOptId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingOptId(null);
                        setOptForm({
                          category: 'Label / Product Type',
                          name: '',
                          defaultHsCode: '',
                          description: '',
                          status: 'Active',
                        });
                      }}
                      className="h-9 px-3 rounded-lg border border-[#CBD5E1] bg-white text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9]"
                    >
                      Cancel
                    </button>
                  )}
                  <button
                    type="submit"
                    className="h-9 inline-flex items-center gap-1.5 rounded-lg bg-[#9E1B32] px-4 text-xs font-semibold text-white hover:bg-[#7D1527] whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{editingOptId ? 'Update Option' : 'Save Option'}</span>
                  </button>
                </div>
              </form>
            </MintSection>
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
                    All Option Categories ({state.productOptions.length})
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
