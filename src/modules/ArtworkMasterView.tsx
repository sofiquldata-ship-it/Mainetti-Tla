import React, { useMemo, useState } from 'react';
import { DateInput } from '../components/ui/DateInput';
import {
  CopyPlus,
  Download,
  Edit3,
  GripVertical,
  Layers,
  Move,
  Plus,
  RotateCcw,
  Save,
  Tags,
  Trash2,
} from 'lucide-react';
import { ArrangeableBlockGrid, ArrangeableFieldGrid } from '../components/ui/ArrangeableGrid';
import { DataColumn, DataTable } from '../components/ui/DataTable';
import { MintSection } from '../components/ui/MintSection';
import { StatusBadge, getToneForStatus } from '../components/ui/StatusBadge';
import { useErp } from '../context/ErpContext';
import { ArtworkItem, ArtworkWorkflowStatus, FoldType, LabelType, ProductLifecycleStatus, YesNo } from '../types/erp';
import { buildArtworkFormulas } from '../utils/calculations';
import { exportArtworksToExcel } from '../utils/excel';
import { FILTER_CONTROL_CLS, FORM_INPUT_CLS, FORM_LABEL_CLS } from '../utils/uiStyles';
import { ProductOptionsPanel } from './ProductOptionsPanel';

interface SpecFieldDef {
  key: string;
  label: string;
  placeholder: string;
}

type ProductCategoryGroup = 'Label' | 'Paper' | 'Tag Loop' | 'Other Product';

const PRODUCT_GROUPS: Array<{
  key: ProductCategoryGroup;
  label: string;
  defaultSubType: string;
}> = [
  { key: 'Label', label: 'Label', defaultSubType: 'Care Label' },
  { key: 'Paper', label: 'Paper', defaultSubType: 'Hang Tag' },
  { key: 'Tag Loop', label: 'Tag Loop', defaultSubType: 'Tag Loop' },
  { key: 'Other Product', label: 'Other Product', defaultSubType: 'Polybag' },
];

function getProductGroupForType(labelType: string): ProductCategoryGroup {
  const lt = (labelType || '').toLowerCase();
  if (lt.includes('loop')) return 'Tag Loop';
  if (lt.includes('label') || lt.includes('sticker')) return 'Label';
  if (
    lt.includes('tag') ||
    lt.includes('paper') ||
    lt.includes('belly') ||
    lt.includes('sleeve') ||
    lt.includes('carton') ||
    lt.includes('box') ||
    lt.includes('card') ||
    lt.includes('ticket')
  ) {
    return 'Paper';
  }
  return 'Other Product';
}

interface ProductTypeProfile {
  badge: string;
  formTitle: string;
  defaultUnit: string;
  defaultFold: string;
  defaultMaterial: string;
  codePlaceholder: string;
  sizeLabel: string;
  sizePlaceholder: string;
  colorPlaceholder: string;
  showCylinderPlates: boolean;
  toolingLabel: string;
  extraFields: SpecFieldDef[];
}

function getProductTypeProfile(labelType: string): ProductTypeProfile {
  const lt = labelType.toLowerCase();

  if (lt.includes('woven')) {
    return {
      badge: 'Woven Trim Spec',
      formTitle: `Register ${labelType} Specification`,
      defaultUnit: 'MM',
      defaultFold: 'End Fold',
      defaultMaterial: 'Damask Woven',
      codePlaceholder: 'e.g. JJ-WL-1545',
      sizeLabel: 'Size / Tab Label',
      sizePlaceholder: 'e.g. M, L, MAIN',
      colorPlaceholder: 'e.g. BLACK-GOLD',
      showCylinderPlates: false,
      toolingLabel: 'Loom Setup Ready',
      extraFields: [
        { key: 'weaveDensity', label: 'Weave Quality / Density', placeholder: 'e.g. High-Density Damask 100D' },
        { key: 'yarnSpec', label: 'Warp / Weft Yarn Spec', placeholder: 'e.g. 50D Poly + Lurex Gold' },
        { key: 'edgeCut', label: 'Edge / Cut Method', placeholder: 'e.g. Ultrasonic Soft Edge' },
        { key: 'backingType', label: 'Backing / Fusible', placeholder: 'e.g. None / Heat Seal / Paper' },
      ],
    };
  }

  if (lt.includes('heat transfer')) {
    return {
      badge: 'Heat Transfer Spec',
      formTitle: `Register ${labelType} Specification`,
      defaultUnit: 'MM',
      defaultFold: 'Sheet Form',
      defaultMaterial: 'PET Heat Transfer Film',
      codePlaceholder: 'e.g. TB-HT-4040',
      sizeLabel: 'Size Mark',
      sizePlaceholder: 'e.g. S, M, L, XL',
      colorPlaceholder: 'e.g. SILVER-MATTE',
      showCylinderPlates: false,
      toolingLabel: 'Screen / Film Ready',
      extraFields: [
        { key: 'peelType', label: 'Peel Method', placeholder: 'e.g. Cold Peel / Hot Peel' },
        { key: 'pressTemp', label: 'Press Temp (°C)', placeholder: 'e.g. 155°C - 165°C' },
        { key: 'dwellPressure', label: 'Dwell Time & Pressure', placeholder: 'e.g. 10-12 Sec · 4.0 Bar' },
        { key: 'washFastness', label: 'Wash Fastness Grade', placeholder: 'e.g. 60°C Home Wash (5 Cycles)' },
      ],
    };
  }

  if (lt.includes('rfid')) {
    return {
      badge: 'RFID Smart Tag Spec',
      formTitle: `Register ${labelType} Specification`,
      defaultUnit: 'MM',
      defaultFold: 'Die Cut',
      defaultMaterial: '350 GSM FSC Art Card',
      codePlaceholder: 'e.g. MC-RFID-4585',
      sizeLabel: 'Tag Format / Size',
      sizePlaceholder: 'e.g. 45x85MM',
      colorPlaceholder: 'e.g. WHITE-BLACK',
      showCylinderPlates: false,
      toolingLabel: 'Die & Inlay Ready',
      extraFields: [
        { key: 'chipModel', label: 'RFID Chip / Inlay Model', placeholder: 'e.g. Impinj Monza R6 / NXP UCODE 8' },
        { key: 'frequency', label: 'RF Frequency & Protocol', placeholder: 'e.g. UHF 860-960MHz EPC Gen2' },
        { key: 'encodingFormat', label: 'EPC Encoding Format', placeholder: 'e.g. SGTIN-96 GS1 Serialized' },
        { key: 'surfaceFinish', label: 'Paper GSM & Lamination', placeholder: 'e.g. 350 GSM Matte Lamination' },
      ],
    };
  }

  if (lt.includes('sticker')) {
    return {
      badge: 'Sticker & Adhesive Spec',
      formTitle: `Register ${labelType} Specification`,
      defaultUnit: 'MM',
      defaultFold: 'Roll Form',
      defaultMaterial: 'Thermal Coated Paper',
      codePlaceholder: 'e.g. JJ-ST-5030',
      sizeLabel: 'Label Format / SKU',
      sizePlaceholder: 'e.g. CARTON / POLY',
      colorPlaceholder: 'e.g. WHITE',
      showCylinderPlates: false,
      toolingLabel: 'Die-Cut Roller Ready',
      extraFields: [
        { key: 'adhesiveType', label: 'Adhesive Grade', placeholder: 'e.g. Permanent Acrylic / Freezer' },
        { key: 'rollCore', label: 'Roll Core & Qty/Roll', placeholder: 'e.g. 76mm Core · 1,000 Pcs/Roll' },
        { key: 'windingDir', label: 'Winding & Gap Pitch', placeholder: 'e.g. Outside Wound · 3mm Gap' },
        { key: 'ribbonCompat', label: 'Thermal Ribbon Type', placeholder: 'e.g. Wax-Resin / Direct Thermal' },
      ],
    };
  }

  if (lt.includes('hang tag') || lt.includes('price') || lt.includes('belly') || lt.includes('tissue')) {
    return {
      badge: 'Tag & Paperboard Spec',
      formTitle: `Register ${labelType} Specification`,
      defaultUnit: 'MM',
      defaultFold: 'Die Cut',
      defaultMaterial: '350 GSM FSC Art Card',
      codePlaceholder: 'e.g. JJ-HT-5090',
      sizeLabel: 'Size / Dept Code',
      sizePlaceholder: 'e.g. M, L, ONE-SIZE',
      colorPlaceholder: 'e.g. IVORY / KRAFT',
      showCylinderPlates: true,
      toolingLabel: 'Die & Offset Plates Ready',
      extraFields: [
        { key: 'paperGsm', label: 'Paper / Board GSM', placeholder: 'e.g. 350 GSM FSC Art Card / 300 GSM Kraft' },
        { key: 'stringEyelet', label: 'String / Eyelet / Punch', placeholder: 'e.g. 3mm Hole + Cotton String + Brass Eyelet' },
        { key: 'surfaceFinish', label: 'Lamination / Foil / UV', placeholder: 'e.g. Matte Lam + Gold Foil + Emboss' },
        { key: 'perforation', label: 'Perforation / Price Stub', placeholder: 'e.g. 15mm Bottom Perforated Stub' },
      ],
    };
  }

  if (lt.includes('polybag') || lt.includes('carton') || lt.includes('box')) {
    return {
      badge: 'Packaging Spec',
      formTitle: `Register ${labelType} Specification`,
      defaultUnit: 'MM',
      defaultFold: 'Unfold',
      defaultMaterial: lt.includes('polybag') ? 'LDPE / Recycled Poly' : '300 GSM Kraft Paper',
      codePlaceholder: lt.includes('polybag') ? 'e.g. PB-LDPE-2635' : 'e.g. CTN-5PLY-6040',
      sizeLabel: 'Garment / Box Grade',
      sizePlaceholder: 'e.g. S-XL / 5-PLY',
      colorPlaceholder: 'e.g. CLEAR / BROWN',
      showCylinderPlates: false,
      toolingLabel: 'Print Cylinder Ready',
      extraFields: [
        { key: 'thicknessPly', label: 'Thickness (Micron / Ply)', placeholder: 'e.g. 40 Micron LDPE / 5-Ply AB Flute' },
        { key: 'gussetHeight', label: 'Flap / Gusset / Height (MM)', placeholder: 'e.g. 40mm Flap + 50mm Bottom Gusset' },
        { key: 'closureType', label: 'Closure & Adhesive', placeholder: 'e.g. Resealable Peel & Seal Tape' },
        { key: 'warningVent', label: 'Air Holes & Warning Print', placeholder: 'e.g. 2x 6mm Punch + 5-Lang Suffocation' },
      ],
    };
  }

  if (lt.includes('hanger') || lt.includes('button') || lt.includes('snap') || lt.includes('trim')) {
    return {
      badge: 'Accessory & Hardware Spec',
      formTitle: `Register ${labelType} Specification`,
      defaultUnit: 'MM',
      defaultFold: 'Unfold',
      defaultMaterial: 'Recycled PS / PP Resin',
      codePlaceholder: 'e.g. HNG-TOP-420',
      sizeLabel: 'Size / Ligne / Width',
      sizePlaceholder: 'e.g. 17 INCH / 24L',
      colorPlaceholder: 'e.g. MATTE-BLACK / NICKEL',
      showCylinderPlates: false,
      toolingLabel: 'Injection / Die Mold Ready',
      extraFields: [
        { key: 'hookFastener', label: 'Hook / Fastener / Shank', placeholder: 'e.g. 360° Swivel Chrome Hook / 4-Hole' },
        { key: 'unitWeightG', label: 'Unit Weight (Grams)', placeholder: 'e.g. 85g / pcs' },
        { key: 'logoMethod', label: 'Logo Branding Method', placeholder: 'e.g. Embossed / Pad Print / Laser' },
        { key: 'complianceCert', label: 'Compliance / Eco Cert', placeholder: 'e.g. GRS Recycled / Nickel-Free Oeko-Tex' },
      ],
    };
  }

  if (lt.includes('loop')) {
    return {
      badge: 'Tag Loop Spec',
      formTitle: `Register ${labelType} Specification`,
      defaultUnit: 'MM',
      defaultFold: 'Unfold',
      defaultMaterial: 'Cotton / Nylon Lock Cord',
      codePlaceholder: 'e.g. JJ-TL-180',
      sizeLabel: 'Loop Length / Grade',
      sizePlaceholder: 'e.g. 5 INCH / 180MM',
      colorPlaceholder: 'e.g. BLACK / NATURAL',
      showCylinderPlates: false,
      toolingLabel: 'Mold / Lock Ready',
      extraFields: [
        { key: 'lockMechanism', label: 'Lock / Pin Mechanism', placeholder: 'e.g. Snap Bullet Lock / Aluminum Seal' },
        { key: 'cordMaterial', label: 'Cord / Filament Spec', placeholder: 'e.g. Waxed Cotton / Recycled Poly Yarn' },
        { key: 'pullStrength', label: 'Pull / Tensile Strength', placeholder: 'e.g. Min 4.5 Kgf' },
        { key: 'packingBundle', label: 'Bundle / Carton Packing', placeholder: 'e.g. 1,000 Pcs/Bundle · 10,000/Box' },
      ],
    };
  }

  if (lt.includes('care') || lt.includes('size')) {
    return {
      badge: 'Printed / Care Label Spec',
      formTitle: `Register ${labelType} Specification`,
      defaultUnit: 'MM',
      defaultFold: 'Fold',
      defaultMaterial: 'Satin (Double / Single Face)',
      codePlaceholder: 'e.g. JJ-CL-3060',
      sizeLabel: 'Size Mark',
      sizePlaceholder: 'e.g. M, L, ONE-SIZE',
      colorPlaceholder: 'e.g. OFF-WHITE',
      showCylinderPlates: true,
      toolingLabel: 'Plates Available',
      extraFields: [],
    };
  }

  // Generic / Custom Product Type added by user in Options
  return {
    badge: 'Custom Product Spec',
    formTitle: `Register ${labelType} Specification`,
    defaultUnit: 'MM',
    defaultFold: 'Unfold',
    defaultMaterial: '',
    codePlaceholder: 'e.g. PRD-CUSTOM-01',
    sizeLabel: 'Size / Spec Grade',
    sizePlaceholder: 'e.g. STD / M / 15MM',
    colorPlaceholder: 'e.g. BLACK / NATURAL',
    showCylinderPlates: true,
    toolingLabel: 'Tooling / Plates Ready',
    extraFields: [
      { key: 'specDetail1', label: 'Primary Technical Spec', placeholder: 'e.g. Weight, GSM, Micron, or Gauge' },
      { key: 'specDetail2', label: 'Finish / Attachment Method', placeholder: 'e.g. Matte, Gloss, Sew-in, Adhesive' },
      { key: 'packingStd', label: 'Standard Packing / Bundle', placeholder: 'e.g. 1,000 Pcs / Polybag' },
      { key: 'complianceStd', label: 'Compliance / Buyer Standard', placeholder: 'e.g. FSC / GRS / Oeko-Tex 100' },
    ],
  };
}

interface ArtworkFormState {
  id: string | null;
  artworkCode: string;
  fileName: string;
  labelType: LabelType;
  retailer: string;
  customer: string;
  productCode: string;
  barcodeNo: string;
  color: string;
  sizeMark: string;
  unit: string;
  width: string;
  length: string;
  foldType: FoldType;
  material: string;
  frontBackColor: string;
  frontColor: string;
  backColor: string;
  cylinderGearSize: string;
  noOfPlates: string;
  plateThickness: string;
  platesUps: string;
  stitchingValue: string;
  platesAvailable: YesNo;
  revision: string;
  previousRevisionId?: string;
  workflowStatus: ArtworkWorkflowStatus;
  productStatus: ProductLifecycleStatus;
  defaultSellingPriceUsd: string;
  effectiveDate: string;
  remarks: string;
  customSpecs: Record<string, string>;
}

const EMPTY_FORM = (): ArtworkFormState => {
  return {
    id: null,
    artworkCode: '',
    fileName: '',
    labelType: '' as any,
    retailer: '',
    customer: '',
    productCode: '',
    barcodeNo: '',
    color: '',
    sizeMark: '',
    unit: '',
    width: '',
    length: '',
    foldType: '' as any,
    material: '',
    frontBackColor: '',
    frontColor: '',
    backColor: '',
    cylinderGearSize: '',
    noOfPlates: '',
    plateThickness: '',
    platesUps: '',
    stitchingValue: '',
    platesAvailable: '' as any,
    revision: '',
    workflowStatus: '' as any,
    productStatus: '' as any,
    defaultSellingPriceUsd: '',
    effectiveDate: '',
    remarks: '',
    customSpecs: {},
  };
};

export const ArtworkMasterView: React.FC = () => {
  const { state, can, upsertArtwork, deleteArtwork, notify } = useErp();

  const [selectedGroup, setSelectedGroup] = useState<ProductCategoryGroup>('Label');
  const [showOptionsPanel, setShowOptionsPanel] = useState(false);
  const [form, setForm] = useState<ArtworkFormState>(() => EMPTY_FORM());
  const [directoryGroupFilter, setDirectoryGroupFilter] = useState<'ACTIVE_TAB' | 'ALL'>('ACTIVE_TAB');
  const [retailerFilter, setRetailerFilter] = useState('ALL');
  const [workflowFilter, setWorkflowFilter] = useState('ALL');

  const allActiveLabelTypes = useMemo(() => {
    const active = state.productOptions
      .filter((o) => o.category === 'Label / Product Type' && o.status === 'Active')
      .map((o) => o.name);
    const existing = state.artworks.map((a) => a.labelType).filter(Boolean);
    return Array.from(new Set([...active, ...existing, ...(form.labelType ? [form.labelType] : [])]));
  }, [state.productOptions, state.artworks, form.labelType]);

  const groupSubTypeOptions = useMemo(() => {
    const matching = allActiveLabelTypes.filter((lt) => getProductGroupForType(lt) === selectedGroup);
    if (matching.length > 0) {
      return Array.from(
        new Set([
          ...matching,
          ...(form.labelType && getProductGroupForType(form.labelType) === selectedGroup ? [form.labelType] : []),
        ])
      );
    }
    const fallback = PRODUCT_GROUPS.find((g) => g.key === selectedGroup)?.defaultSubType || 'Other Product';
    return [fallback];
  }, [allActiveLabelTypes, selectedGroup, form.labelType]);

  const foldTypeOptions = useMemo(() => {
    const active = state.productOptions
      .filter((o) => o.category === 'Fold / Finish Type' && o.status === 'Active')
      .map((o) => o.name);
    const existing = state.artworks.map((a) => a.foldType).filter(Boolean);
    return Array.from(new Set([...active, ...existing, ...(form.foldType ? [form.foldType] : [])]));
  }, [state.productOptions, state.artworks, form.foldType]);

  const unitOptions = useMemo(() => {
    const active = state.productOptions
      .filter((o) => o.category === 'Unit of Measure' && o.status === 'Active')
      .map((o) => o.name);
    return Array.from(new Set([...active, ...(form.unit ? [form.unit] : [])]));
  }, [state.productOptions, form.unit]);

  const materialOptions = useMemo(() => {
    return state.productOptions
      .filter((o) => o.category === 'Material / Substrate' && o.status === 'Active')
      .map((o) => o.name);
  }, [state.productOptions]);

  const countByGroup = useMemo(() => {
    const map = new Map<ProductCategoryGroup, number>();
    for (const a of state.artworks) {
      const grp = getProductGroupForType(a.labelType);
      map.set(grp, (map.get(grp) || 0) + 1);
    }
    return map;
  }, [state.artworks]);

  const activeProfile = useMemo(
    () => getProductTypeProfile(form.labelType),
    [form.labelType]
  );

  const handleSelectGroupTab = (groupKey: ProductCategoryGroup) => {
    setSelectedGroup(groupKey);
    setDirectoryGroupFilter('ACTIVE_TAB');
    setShowOptionsPanel(false);
    setForm((prev) => {
      if (prev.id) return prev;
      return {
        ...EMPTY_FORM(),
        retailer: prev.retailer,
        customer: prev.customer,
      };
    });
  };

  const liveFormulas = useMemo(() => {
    const base = buildArtworkFormulas({
      productCode: form.productCode,
      color: form.color,
      sizeMark: form.sizeMark,
      barcodeNo: form.barcodeNo,
      width: Number(form.width) || 0,
      length: Number(form.length) || 0,
      labelType: form.labelType,
      foldType: form.foldType,
    });
    const extraParts = activeProfile.extraFields
      .map((f) => form.customSpecs[f.key]?.trim())
      .filter(Boolean);
    const matPart = form.material.trim() ? `_${form.material.trim()}` : '';
    const extraSuffix = extraParts.length > 0 ? `_${extraParts.join('_')}` : '';
    return {
      productCodeErp: base.productCodeErp,
      technicalDescription: `${base.technicalDescription}${matPart}${extraSuffix}`,
    };
  }, [
    form.productCode,
    form.color,
    form.sizeMark,
    form.barcodeNo,
    form.width,
    form.length,
    form.labelType,
    form.foldType,
    form.material,
    form.customSpecs,
    activeProfile.extraFields,
  ]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!can(form.id ? 'Edit' : 'Create')) {
      notify('Current user role lacks permission to save Product / Artwork.', 'error');
      return;
    }
    if (!form.artworkCode.trim() || !form.productCode.trim()) {
      notify('Artwork / Spec Code and Product Code are required.', 'error');
      return;
    }

    const cleanedCustomSpecs: Record<string, string> = {};
    for (const f of activeProfile.extraFields) {
      const val = form.customSpecs[f.key]?.trim();
      if (val) cleanedCustomSpecs[f.key] = val;
    }

    const item: ArtworkItem = {
      id: form.id || `art-${Date.now()}`,
      artworkCode: form.artworkCode.trim(),
      fileName: form.fileName.trim() || `${form.artworkCode.trim()}.ai`,
      labelType: form.labelType,
      retailer: form.retailer,
      customer: form.customer,
      productCode: form.productCode.trim(),
      barcodeNo: form.barcodeNo.trim(),
      color: form.color.trim(),
      sizeMark: form.sizeMark.trim(),
      unit: form.unit.trim() || 'MM',
      width: Number(form.width) || 0,
      length: Number(form.length) || 0,
      foldType: form.foldType,
      material: form.material.trim() || undefined,
      frontBackColor: form.frontBackColor.trim(),
      frontColor: form.frontColor.trim(),
      backColor: form.backColor.trim(),
      cylinderGearSize: form.cylinderGearSize.trim(),
      noOfPlates: Number(form.noOfPlates) || 0,
      plateThickness: form.plateThickness.trim(),
      platesUps: Number(form.platesUps) || 1,
      stitchingValue: form.stitchingValue.trim(),
      platesAvailable: form.platesAvailable,
      revision: form.revision.trim() || 'Rev 1',
      previousRevisionId: form.previousRevisionId,
      workflowStatus: form.workflowStatus,
      productStatus: form.productStatus,
      defaultSellingPriceUsd: form.defaultSellingPriceUsd ? Number(form.defaultSellingPriceUsd) : undefined,
      effectiveDate: form.effectiveDate || '2026-11-14',
      remarks: form.remarks.trim(),
      customSpecs: Object.keys(cleanedCustomSpecs).length > 0 ? cleanedCustomSpecs : undefined,
      productCodeErp: liveFormulas.productCodeErp,
      technicalDescription: liveFormulas.technicalDescription,
      updatedAt: new Date().toISOString(),
    };

    upsertArtwork(item);
    notify(
      form.id
        ? `Updated ${item.labelType}: ${item.artworkCode} (${item.revision})`
        : `Saved ${item.labelType}: ${item.artworkCode}`
    );
    setForm(EMPTY_FORM());
  };

  const handleEdit = (row: ArtworkItem) => {
    setSelectedGroup(getProductGroupForType(row.labelType));
    setShowOptionsPanel(false);
    setForm({
      id: row.id,
      artworkCode: row.artworkCode,
      fileName: row.fileName,
      labelType: row.labelType,
      retailer: row.retailer,
      customer: row.customer,
      productCode: row.productCode,
      barcodeNo: row.barcodeNo,
      color: row.color,
      sizeMark: row.sizeMark,
      unit: row.unit,
      width: String(row.width),
      length: String(row.length),
      foldType: row.foldType,
      material: row.material || '',
      frontBackColor: row.frontBackColor,
      frontColor: row.frontColor || '',
      backColor: row.backColor || '',
      cylinderGearSize: row.cylinderGearSize,
      noOfPlates: String(row.noOfPlates),
      plateThickness: row.plateThickness,
      platesUps: String(row.platesUps),
      stitchingValue: row.stitchingValue,
      platesAvailable: row.platesAvailable,
      revision: row.revision || 'Rev 1',
      previousRevisionId: row.previousRevisionId,
      workflowStatus: row.workflowStatus || 'Approved',
      productStatus:
        row.productStatus ||
        (row.workflowStatus === 'Approved' ? 'Active' : 'Pending Approval'),
      defaultSellingPriceUsd:
        row.defaultSellingPriceUsd !== undefined ? String(row.defaultSellingPriceUsd) : '',
      effectiveDate: row.effectiveDate || '2026-11-14',
      remarks: row.remarks || '',
      customSpecs: row.customSpecs ? { ...row.customSpecs } : {},
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCreateNewRevision = (row: ArtworkItem) => {
    if (!can('Create')) {
      notify('Permission denied for creating revision.', 'error');
      return;
    }
    const revNumMatch = (row.revision || 'Rev 1').match(/(\d+)/);
    const nextRevNum = revNumMatch ? parseInt(revNumMatch[1], 10) + 1 : 2;
    const nextRev = `Rev ${nextRevNum}`;

    if (row.workflowStatus === 'Approved') {
      upsertArtwork({ ...row, workflowStatus: 'Superseded', updatedAt: new Date().toISOString() });
    }

    setSelectedGroup(getProductGroupForType(row.labelType));
    setShowOptionsPanel(false);
    setForm({
      id: null,
      artworkCode: row.artworkCode,
      fileName: row.fileName.replace(/\.ai$/i, `_v${nextRevNum}.ai`),
      labelType: row.labelType,
      retailer: row.retailer,
      customer: row.customer,
      productCode: row.productCode,
      barcodeNo: row.barcodeNo,
      color: row.color,
      sizeMark: row.sizeMark,
      unit: row.unit,
      width: String(row.width),
      length: String(row.length),
      foldType: row.foldType,
      material: row.material || '',
      frontBackColor: row.frontBackColor,
      frontColor: row.frontColor || '',
      backColor: row.backColor || '',
      cylinderGearSize: row.cylinderGearSize,
      noOfPlates: String(row.noOfPlates),
      plateThickness: row.plateThickness,
      platesUps: String(row.platesUps),
      stitchingValue: row.stitchingValue,
      platesAvailable: row.platesAvailable,
      revision: nextRev,
      previousRevisionId: row.id,
      workflowStatus: 'Draft',
      productStatus: 'Draft',
      defaultSellingPriceUsd:
        row.defaultSellingPriceUsd !== undefined ? String(row.defaultSellingPriceUsd) : '',
      effectiveDate: '2026-11-14',
      remarks: `Revision ${nextRev} cloned from ${row.revision}`,
      customSpecs: row.customSpecs ? { ...row.customSpecs } : {},
    });
    notify(`Prepared ${nextRev} draft for ${row.artworkCode}. Update specs and save.`, 'info');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleWorkflowStep = (row: ArtworkItem, nextStatus: ArtworkWorkflowStatus) => {
    if (nextStatus === 'Approved' && !can('Approve')) {
      notify('Current user role lacks Approve permission.', 'error');
      return;
    }
    upsertArtwork({
      ...row,
      workflowStatus: nextStatus,
      productStatus:
        nextStatus === 'Approved'
          ? 'Active'
          : row.productStatus || 'Pending Approval',
      updatedAt: new Date().toISOString(),
    });
    notify(`Product ${row.artworkCode} (${row.revision}) moved to ${nextStatus}.`, 'success');
  };

  const handleLifecycleChange = (row: ArtworkItem, nextLifecycle: ProductLifecycleStatus) => {
    if (nextLifecycle === 'Active' && !can('Approve')) {
      notify('Current user role lacks Approve permission to Activate products.', 'error');
      return;
    }
    upsertArtwork({
      ...row,
      productStatus: nextLifecycle,
      workflowStatus: nextLifecycle === 'Active' ? 'Approved' : row.workflowStatus,
      updatedAt: new Date().toISOString(),
    });
    notify(`Product ${row.productCode} lifecycle set to ${nextLifecycle}.`, 'success');
  };

  const handleDelete = (row: ArtworkItem) => {
    if (!can('Delete Draft')) {
      notify('Permission denied to delete product spec.', 'error');
      return;
    }
    deleteArtwork(row.id);
    notify(`Deleted ${row.labelType} ${row.artworkCode}`, 'info');
    if (form.id === row.id) {
      setForm(EMPTY_FORM());
    }
  };

  const filteredArtworks = useMemo(() => {
    return state.artworks.filter((a) => {
      if (
        directoryGroupFilter === 'ACTIVE_TAB' &&
        getProductGroupForType(a.labelType) !== selectedGroup
      ) {
        return false;
      }
      if (
        retailerFilter !== 'ALL' &&
        (a.retailer || '').trim().toUpperCase() !== retailerFilter.trim().toUpperCase()
      ) {
        return false;
      }
      if (workflowFilter !== 'ALL' && a.workflowStatus !== workflowFilter) return false;
      return true;
    });
  }, [state.artworks, directoryGroupFilter, selectedGroup, retailerFilter, workflowFilter]);

  const columns: DataColumn<ArtworkItem>[] = [
    {
      key: 'artworkCode',
      header: 'Spec / Artwork & Rev',
      sortValue: (r) => r.artworkCode,
      render: (r) => (
        <div>
          <div className="flex items-center gap-1.5">
            <span className="font-mono-tabular font-bold text-[#9E1B32]">{r.artworkCode}</span>
            <span className="px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[10px] font-bold text-[#334155]">
              {r.revision || 'Rev 1'}
            </span>
          </div>
          <p className="text-[11px] text-[#64748B] truncate max-w-[160px]">{r.fileName}</p>
        </div>
      ),
    },
    {
      key: 'productCodeErp',
      header: 'Product Code-ERP & Technical Desc',
      sortValue: (r) => r.productCodeErp,
      render: (r) => (
        <div className="max-w-[260px]">
          <p className="font-mono-tabular text-xs font-semibold text-[#0F172A] truncate">
            {r.productCodeErp}
          </p>
          <p className="text-[11px] text-[#475569] truncate" title={r.technicalDescription}>
            {r.technicalDescription}
          </p>
        </div>
      ),
    },
    {
      key: 'labelType',
      header: 'Type / Spec / Material',
      sortValue: (r) => r.labelType,
      render: (r) => {
        const extraSummary = r.customSpecs
          ? Object.values(r.customSpecs).filter(Boolean).slice(0, 2).join(' · ')
          : '';
        return (
          <div className="text-xs">
            <p className="font-semibold text-[#0F172A]">{r.labelType}</p>
            <p className="text-[#64748B]">
              {r.width}×{r.length} {r.unit} · {r.foldType}
            </p>
            <p className="text-[10px] text-[#475569] truncate max-w-[180px]">
              {r.material ? `${r.material} · ` : ''}
              {extraSummary || r.frontBackColor}
            </p>
          </div>
        );
      },
    },
    {
      key: 'retailer',
      header: 'Retailer / Customer',
      sortValue: (r) => r.retailer,
      render: (r) => (
        <div className="text-xs">
          <p className="font-bold text-[#0F172A]">{r.retailer}</p>
          <p className="text-[#64748B] truncate max-w-[150px]">{r.customer}</p>
        </div>
      ),
    },
    {
      key: 'plates',
      header: 'Tooling / Plates',
      render: (r) => (
        <div className="text-xs tabular-nums">
          <p className="text-[#0F172A]">
            {r.cylinderGearSize || 'N/A'} · {r.noOfPlates}P ({r.platesUps} Ups)
          </p>
          <StatusBadge
            label={r.platesAvailable === 'Yes' ? 'Ready' : 'Pending'}
            tone={getToneForStatus(r.platesAvailable)}
          />
        </div>
      ),
    },
    {
      key: 'workflow',
      header: 'Status & Approval',
      sortValue: (r) => r.productStatus || r.workflowStatus,
      render: (r) => {
        const prodStatus =
          r.productStatus || (r.workflowStatus === 'Approved' ? 'Active' : 'Pending Approval');
        return (
          <div className="space-y-1">
            <div className="flex items-center gap-1 flex-wrap">
              <StatusBadge
                label={prodStatus}
                tone={
                  prodStatus === 'Active'
                    ? 'success'
                    : prodStatus === 'Discontinued' || prodStatus === 'Inactive'
                    ? 'danger'
                    : 'warning'
                }
              />
              <StatusBadge
                label={r.workflowStatus || 'Approved'}
                tone={getToneForStatus(r.workflowStatus || 'Approved')}
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {prodStatus !== 'Active' && (
                <button
                  type="button"
                  onClick={() => handleLifecycleChange(r, 'Active')}
                  className="text-[10px] font-semibold text-[#059669] hover:underline"
                >
                  Activate for PI ✓
                </button>
              )}
              {r.workflowStatus === 'Draft' && (
                <button
                  type="button"
                  onClick={() => handleWorkflowStep(r, 'Under Review')}
                  className="text-[10px] font-semibold text-[#4F46E5] hover:underline"
                >
                  Submit Review →
                </button>
              )}
              {r.workflowStatus === 'Under Review' && (
                <button
                  type="button"
                  onClick={() => handleWorkflowStep(r, 'Customer Approval')}
                  className="text-[10px] font-semibold text-[#D97706] hover:underline"
                >
                  Send Customer →
                </button>
              )}
              {r.workflowStatus === 'Customer Approval' && (
                <button
                  type="button"
                  onClick={() => handleWorkflowStep(r, 'Approved')}
                  className="text-[10px] font-semibold text-[#059669] hover:underline"
                >
                  Approve ✓
                </button>
              )}
            </div>
          </div>
        );
      },
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => handleCreateNewRevision(r)}
            className="p-1.5 rounded-md border border-[#CBD5E1] text-[#334155] hover:bg-[#F1F5F9]"
            title="Create New Revision"
          >
            <CopyPlus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleEdit(r)}
            className="p-1.5 rounded-md border border-[#CBD5E1] text-[#334155] hover:bg-[#F1F5F9]"
            title="Edit Product Spec"
          >
            <Edit3 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleDelete(r)}
            className="p-1.5 rounded-md border border-[#FECACA] text-[#B91C1C] hover:bg-[#FEF2F2]"
            title="Delete Product Spec"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const inputCls = FORM_INPUT_CLS;
  const labelCls = FORM_LABEL_CLS;

  return (
    <div className="space-y-2">
      {/* Header + Action Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F172A] tracking-tight">
            Product, Artwork & Technical Master
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowOptionsPanel((cur) => !cur)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              showOptionsPanel
                ? 'border-[#9E1B32] bg-[#9E1B32] text-white'
                : 'border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F1F5F9]'
            }`}
          >
            <Tags className="h-3.5 w-3.5" />
            <span>
              {showOptionsPanel
                ? 'Back to Product Entry'
                : `Manage Product Types & Options (${state.productOptions.length})`}
            </span>
          </button>
          {!showOptionsPanel && (
            <button
              type="button"
              onClick={() => {
                exportArtworksToExcel(filteredArtworks);
                notify('Exported Product Master to .xlsx');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9] whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5 text-[#9E1B32]" />
              <span>Export Excel (.xlsx)</span>
            </button>
          )}
        </div>
      </div>

      {/* 4 Product Category Tabs: Label | Paper | Tag Loop | Other Product */}
      <div className="rounded-xl border border-[#E5E7EB] bg-white p-2 flex flex-wrap items-center gap-2">
        {PRODUCT_GROUPS.map((grp) => {
          const isActive = !showOptionsPanel && selectedGroup === grp.key;
          const cnt = countByGroup.get(grp.key) || 0;
          return (
            <button
              key={grp.key}
              type="button"
              onClick={() => handleSelectGroupTab(grp.key)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-[#9E1B32] text-white shadow-sm'
                  : 'text-[#475569] hover:bg-[#F1F5F9]'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>{grp.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-mono-tabular ${
                  isActive ? 'bg-white/20 text-white' : 'bg-[#F1F5F9] text-[#334155]'
                }`}
              >
                {cnt}
              </span>
            </button>
          );
        })}
      </div>

      {showOptionsPanel ? (
        <ProductOptionsPanel />
      ) : (
        <ArrangeableBlockGrid
          layoutId="artwork:sections"
          gridClassName="space-y-2"
          items={[
            {
              key: 'entryForm',
              title: 'Product Entry Form',
              render: () => (
                <MintSection
                  stepNumber="01"
                  hideHeader
                  title={
                    form.id
                      ? `Edit ${form.labelType} (${form.artworkCode} · ${form.revision})`
                      : activeProfile.formTitle
                  }
                >
                  <form onSubmit={handleSubmit} className="space-y-2">
                    <ArrangeableFieldGrid
                      layoutId="artwork:main-form"
                      gridClassName="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
                      items={[
                        {
                          key: 'artworkCode',
                          label: 'Artwork / Spec Code *',
                          labelClassName: labelCls,
                          render: () => (
                            <input
                              type="text"
                              required
                              value={form.artworkCode}
                              onChange={(e) => setForm({ ...form, artworkCode: e.target.value })}
                              className={inputCls}
                            />
                          ),
                        },
                        {
                          key: 'fileName',
                          label: 'File Name',
                          labelClassName: labelCls,
                          render: () => (
                            <input
                              type="text"
                              value={form.fileName}
                              onChange={(e) => setForm({ ...form, fileName: e.target.value })}
                              className={inputCls}
                            />
                          ),
                        },
                        {
                          key: 'revisionDate',
                          label: 'Revision & Effective Date',
                          labelClassName: labelCls,
                          render: () => (
                            <div className="grid grid-cols-2 gap-1.5">
                              <input
                                type="text"
                                value={form.revision}
                                onChange={(e) => setForm({ ...form, revision: e.target.value })}
                                className={`${inputCls} font-mono-tabular`}
                              />
                              <DateInput
                                value={form.effectiveDate}
                                onChange={(val) =>
                                  setForm({ ...form, effectiveDate: val })
                                }
                                className={inputCls}
                              />
                            </div>
                          ),
                        },
                        {
                          key: 'lifecycleApproval',
                          label: 'Product Lifecycle & Approval',
                          labelClassName: labelCls,
                          render: () => (
                            <div className="grid grid-cols-2 gap-1.5">
                              <select
                                value={form.productStatus}
                                onChange={(e) => {
                                  const nextProd = e.target.value as ProductLifecycleStatus;
                                  setForm({
                                    ...form,
                                    productStatus: nextProd,
                                    workflowStatus:
                                      nextProd === 'Active' ? 'Approved' : form.workflowStatus,
                                  });
                                }}
                                className={inputCls}
                              >
                                <option value="">-- Select Status --</option>
                                <option value="Draft">Draft</option>
                                <option value="Pending Approval">Pending Approval</option>
                                <option value="Active">Active (PI Ready)</option>
                                <option value="Inactive">Inactive</option>
                                <option value="Discontinued">Discontinued</option>
                              </select>
                              <select
                                value={form.workflowStatus}
                                onChange={(e) => {
                                  const nextWf = e.target.value as ArtworkWorkflowStatus;
                                  setForm({
                                    ...form,
                                    workflowStatus: nextWf,
                                    productStatus:
                                      nextWf === 'Approved' ? 'Active' : form.productStatus,
                                  });
                                }}
                                className={inputCls}
                              >
                                <option value="">-- Select Workflow --</option>
                                <option value="Draft">Draft</option>
                                <option value="Under Review">Under Review</option>
                                <option value="Customer Approval">Customer Approval</option>
                                <option value="Approved">Approved</option>
                                <option value="Superseded">Superseded</option>
                              </select>
                            </div>
                          ),
                        },
                        {
                          key: 'labelType',
                          label: 'Product / Label Type *',
                          labelClassName: labelCls,
                          render: () => (
                            <select
                              value={form.labelType}
                              onChange={(e) => {
                                const nextType = e.target.value as LabelType;
                                if (!nextType) {
                                  setForm({ ...form, labelType: '' as any, customSpecs: {} });
                                  return;
                                }
                                const prof = getProductTypeProfile(nextType);
                                setForm({
                                  ...form,
                                  labelType: nextType,
                                  unit: prof.defaultUnit,
                                  foldType: prof.defaultFold,
                                  material: prof.defaultMaterial,
                                  customSpecs: {},
                                });
                              }}
                              className={inputCls}
                            >
                              <option value="">-- Select Type --</option>
                              {groupSubTypeOptions.map((lt) => (
                                <option key={lt} value={lt}>
                                  {lt}
                                </option>
                              ))}
                            </select>
                          ),
                        },
                        {
                          key: 'retailer',
                          label: 'Retailer',
                          labelClassName: labelCls,
                          render: () => (
                            <select
                              value={form.retailer}
                              onChange={(e) => setForm({ ...form, retailer: e.target.value })}
                              className={inputCls}
                            >
                              <option value="">-- Select Retailer --</option>
                              {state.settings.retailers.map((r) => (
                                <option key={r} value={r}>
                                  {r}
                                </option>
                              ))}
                            </select>
                          ),
                        },
                        {
                          key: 'customer',
                          label: 'Customer',
                          labelClassName: labelCls,
                          render: () => (
                            <select
                              value={form.customer}
                              onChange={(e) => setForm({ ...form, customer: e.target.value })}
                              className={inputCls}
                            >
                              <option value="">-- Select Customer --</option>
                              {state.settings.customers.map((c) => (
                                <option key={c.id} value={c.name}>
                                  {c.name}
                                </option>
                              ))}
                            </select>
                          ),
                        },
                        {
                          key: 'productCode',
                          label: 'Product Code *',
                          labelClassName: labelCls,
                          render: () => (
                            <input
                              type="text"
                              required
                              value={form.productCode}
                              onChange={(e) => setForm({ ...form, productCode: e.target.value })}
                              className={inputCls}
                            />
                          ),
                        },
                        {
                          key: 'barcodeNo',
                          label: 'Barcode / EAN No',
                          labelClassName: labelCls,
                          render: () => (
                            <input
                              type="text"
                              value={form.barcodeNo}
                              onChange={(e) => setForm({ ...form, barcodeNo: e.target.value })}
                              className={inputCls}
                            />
                          ),
                        },
                        {
                          key: 'color',
                          label: 'Color',
                          labelClassName: labelCls,
                          render: () => (
                            <input
                              type="text"
                              value={form.color}
                              onChange={(e) => setForm({ ...form, color: e.target.value })}
                              className={inputCls}
                            />
                          ),
                        },
                        {
                          key: 'sizeMark',
                          label: activeProfile.sizeLabel,
                          labelClassName: labelCls,
                          render: () => (
                            <input
                              type="text"
                              value={form.sizeMark}
                              onChange={(e) => setForm({ ...form, sizeMark: e.target.value })}
                              className={inputCls}
                            />
                          ),
                        },
                        {
                          key: 'dimensions',
                          label: 'Unit / Width / Length',
                          labelClassName: labelCls,
                          render: () => (
                            <div className="grid grid-cols-3 gap-2">
                              <select
                                value={form.unit}
                                onChange={(e) => setForm({ ...form, unit: e.target.value })}
                                className={inputCls}
                              >
                                <option value="">-- Unit --</option>
                                {unitOptions.map((u) => (
                                  <option key={u} value={u}>
                                    {u}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="number"
                                step="0.1"
                                value={form.width}
                                onChange={(e) => setForm({ ...form, width: e.target.value })}
                                className={inputCls}
                              />
                              <input
                                type="number"
                                step="0.1"
                                value={form.length}
                                onChange={(e) => setForm({ ...form, length: e.target.value })}
                                className={inputCls}
                              />
                            </div>
                          ),
                        },
                        {
                          key: 'foldType',
                          label: 'Fold / Finish Type',
                          labelClassName: labelCls,
                          render: () => (
                            <select
                              value={form.foldType}
                              onChange={(e) =>
                                setForm({ ...form, foldType: e.target.value as FoldType })
                              }
                              className={inputCls}
                            >
                              <option value="">-- Select Fold --</option>
                              {foldTypeOptions.map((ft) => (
                                <option key={ft} value={ft}>
                                  {ft}
                                </option>
                              ))}
                            </select>
                          ),
                        },
                        {
                          key: 'material',
                          label: 'Material / Substrate',
                          labelClassName: labelCls,
                          render: () => (
                            <>
                              <input
                                type="text"
                                list="artwork-materials-list"
                                value={form.material}
                                onChange={(e) => setForm({ ...form, material: e.target.value })}
                                className={inputCls}
                              />
                              <datalist id="artwork-materials-list">
                                {materialOptions.map((m) => (
                                  <option key={m} value={m} />
                                ))}
                              </datalist>
                            </>
                          ),
                        },
                        {
                          key: 'frontBackColor',
                          label: 'Front Color / Back Color',
                          labelClassName: labelCls,
                          render: () => (
                            <div className="grid grid-cols-2 gap-1.5">
                              <input
                                type="text"
                                value={form.frontColor}
                                onChange={(e) =>
                                  setForm({
                                    ...form,
                                    frontColor: e.target.value,
                                    frontBackColor: `${e.target.value} / ${form.backColor}`,
                                  })
                                }
                                className={inputCls}
                              />
                              <input
                                type="text"
                                value={form.backColor}
                                onChange={(e) =>
                                  setForm({
                                    ...form,
                                    backColor: e.target.value,
                                    frontBackColor: `${form.frontColor} / ${e.target.value}`,
                                  })
                                }
                                className={inputCls}
                              />
                            </div>
                          ),
                        },
                        {
                          key: 'platesAvailable',
                          label: activeProfile.toolingLabel,
                          labelClassName: labelCls,
                          render: () => (
                            <select
                              value={form.platesAvailable}
                              onChange={(e) =>
                                setForm({ ...form, platesAvailable: e.target.value as YesNo })
                              }
                              className={inputCls}
                            >
                              <option value="">-- Select --</option>
                              <option value="Yes">Yes</option>
                              <option value="No">No</option>
                            </select>
                          ),
                        },
                        ...activeProfile.extraFields.map((field) => ({
                          key: `extra:${field.key}`,
                          label: field.label,
                          labelClassName: labelCls,
                          render: () => (
                            <input
                              type="text"
                              value={form.customSpecs[field.key] || ''}
                              onChange={(e) =>
                                setForm({
                                  ...form,
                                  customSpecs: {
                                    ...form.customSpecs,
                                    [field.key]: e.target.value,
                                  },
                                })
                              }
                              className={inputCls}
                            />
                          ),
                        })),
                        ...(activeProfile.showCylinderPlates
                          ? [
                              {
                                key: 'cylinderGearSize',
                                label: 'Cylinder / Die Gear Size',
                                labelClassName: labelCls,
                                render: () => (
                                  <input
                                    type="text"
                                    value={form.cylinderGearSize}
                                    onChange={(e) =>
                                      setForm({ ...form, cylinderGearSize: e.target.value })
                                    }
                                    className={inputCls}
                                  />
                                ),
                              },
                              {
                                key: 'platesCountUps',
                                label: 'No of Plates / Plates Ups',
                                labelClassName: labelCls,
                                render: () => (
                                  <div className="grid grid-cols-2 gap-2">
                                    <input
                                      type="number"
                                      value={form.noOfPlates}
                                      onChange={(e) =>
                                        setForm({ ...form, noOfPlates: e.target.value })
                                      }
                                      className={inputCls}
                                    />
                                    <input
                                      type="number"
                                      value={form.platesUps}
                                      onChange={(e) =>
                                        setForm({ ...form, platesUps: e.target.value })
                                      }
                                      className={inputCls}
                                    />
                                  </div>
                                ),
                              },
                              {
                                key: 'plateThicknessMargin',
                                label: 'Plate Thickness / Stitching',
                                labelClassName: labelCls,
                                render: () => (
                                  <div className="grid grid-cols-2 gap-2">
                                    <input
                                      type="text"
                                      value={form.plateThickness}
                                      onChange={(e) =>
                                        setForm({ ...form, plateThickness: e.target.value })
                                      }
                                      className={inputCls}
                                    />
                                    <input
                                      type="text"
                                      value={form.stitchingValue}
                                      onChange={(e) =>
                                        setForm({ ...form, stitchingValue: e.target.value })
                                      }
                                      className={inputCls}
                                    />
                                  </div>
                                ),
                              },
                            ]
                          : []),
                        {
                          key: 'defaultSellingPriceUsd',
                          label: 'Default Selling Price (USD)',
                          labelClassName: labelCls,
                          render: () => (
                            <input
                              type="number"
                              step="0.0001"
                              min="0"
                              value={form.defaultSellingPriceUsd}
                              onChange={(e) =>
                                setForm({ ...form, defaultSellingPriceUsd: e.target.value })
                              }
                              className={inputCls}
                            />
                          ),
                        },
                        {
                          key: 'remarks',
                          label: 'Revision / Technical Remarks',
                          labelClassName: labelCls,
                          render: () => (
                            <input
                              type="text"
                              value={form.remarks}
                              onChange={(e) => setForm({ ...form, remarks: e.target.value })}
                              className={inputCls}
                            />
                          ),
                        },
                      ]}
                    />

                    <div className="flex items-center justify-end gap-2 pt-2">
                      {form.id && (
                        <button
                          type="button"
                          onClick={() => setForm(EMPTY_FORM())}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9]"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Cancel Edit</span>
                        </button>
                      )}
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#9E1B32] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7D1527] transition-colors"
                      >
                        {form.id ? <Save className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                        <span>
                          {form.id ? `Update ${form.labelType}` : `Save ${form.labelType}`}
                        </span>
                      </button>
                    </div>
                  </form>
                </MintSection>
              ),
            },
            {
              key: 'directoryTable',
              title: 'Technical Directory Table',
              render: () => (
          <MintSection
            stepNumber="02"
            title={
              directoryGroupFilter === 'ALL'
                ? 'All Product & Artwork Specifications'
                : `${selectedGroup} Technical Directory`
            }
            subtitle={`${filteredArtworks.length} registered specifications`}
          >
            <DataTable
              data={filteredArtworks}
              columns={columns}
              rowKey={(r) => r.id}
              searchPlaceholder="Search spec code, product ERP code, barcode, customer, material..."
              searchFilter={(r, q) =>
                [
                  r.artworkCode,
                  r.revision,
                  r.fileName,
                  r.labelType,
                  r.material || '',
                  r.productCode,
                  r.productCodeErp,
                  r.technicalDescription,
                  r.barcodeNo,
                  r.customer,
                  r.retailer,
                  r.workflowStatus,
                  r.customSpecs ? Object.values(r.customSpecs).join(' ') : '',
                ]
                  .join(' ')
                  .toLowerCase()
                  .includes(q)
              }
              filterToolbar={
                <>
                  <select
                    value={directoryGroupFilter}
                    onChange={(e) => setDirectoryGroupFilter(e.target.value as 'ACTIVE_TAB' | 'ALL')}
                    className={FILTER_CONTROL_CLS}
                  >
                    <option value="ACTIVE_TAB">Selected Group ({selectedGroup})</option>
                    <option value="ALL">All 4 Product Groups ({state.artworks.length})</option>
                  </select>
                  <select
                    value={workflowFilter}
                    onChange={(e) => setWorkflowFilter(e.target.value)}
                    className={FILTER_CONTROL_CLS}
                  >
                    <option value="ALL">All Workflow States</option>
                    <option value="Draft">Draft</option>
                    <option value="Under Review">Under Review</option>
                    <option value="Customer Approval">Customer Approval</option>
                    <option value="Approved">Approved</option>
                    <option value="Superseded">Superseded</option>
                  </select>
                  <select
                    value={retailerFilter}
                    onChange={(e) => setRetailerFilter(e.target.value)}
                    className={FILTER_CONTROL_CLS}
                  >
                    <option value="ALL">All Retailers</option>
                    {state.settings.retailers.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </>
              }
            />
          </MintSection>
              ),
            },
          ]}
        />
      )}
    </div>
  );
};
