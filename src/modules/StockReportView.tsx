import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  Eye,
  FileSpreadsheet,
  Layers,
  Package,
  PackageCheck,
  Printer,
  RotateCcw,
  Truck,
  Warehouse,
} from 'lucide-react';
import { DataColumn, DataTable } from '../components/ui/DataTable';
import { MintSection } from '../components/ui/MintSection';
import { Modal } from '../components/ui/Modal';
import { StatusBadge, StatusTone } from '../components/ui/StatusBadge';
import { useErp } from '../context/ErpContext';
import { ModuleKey } from '../types/erp';
import {
  formatCurrencyBdt,
  formatCurrencyUsd,
  formatDate,
  formatNumber,
  isCustomerPiApproved,
} from '../utils/calculations';
import { FILTER_CONTROL_CLS } from '../utils/uiStyles';

interface StockReportViewProps {
  onNavigate?: (module: ModuleKey) => void;
}

type DecisionFilterTab =
  | 'all'
  | 'in-hand'
  | 'ready-dispatch'
  | 'not-delivered'
  | 'partial-delivered'
  | 'fully-delivered'
  | 'shortage';

type ViewMode = 'order-wise' | 'product-wise';
type SummaryTab = 'customer' | 'warehouse';

type DeliveryState = 'Fully Delivered' | 'Partially Delivered' | 'Not Delivered' | 'Surplus Stock';
type DecisionStatus =
  | 'Delivered'
  | 'Ready to Dispatch'
  | 'Partial Ready'
  | 'Awaiting GRN'
  | 'PO Required'
  | 'Shortage';

interface StockDecisionRow {
  key: string;
  model: string;
  productType: string;
  productCode: string;
  productCodeErp: string;
  description: string;
  color: string;
  sizeMark: string;
  dimensions: string;
  styleNumber: string;
  piNumber: string;
  piDate: string;
  poNumber: string;
  customerName: string;
  retailer: string;
  supplierName: string;
  warehouseName: string;
  estCompletionDate: string;
  orderQty: number;
  poOrderedQty: number;
  receivedQty: number;
  acceptedQty: number;
  rejectedQty: number;
  pendingReceiptQty: number;
  deliveredQty: number;
  returnedQty: number;
  inHandStockQty: number;
  reservedQty: number;
  freeAvailableQty: number;
  undeliveredBalanceQty: number;
  readyToDispatchQty: number;
  shortageQty: number;
  deliveryPct: number;
  unitPriceUsd: number;
  stockValueUsd: number;
  stockValueBdt: number;
  lastReceiveDate: string;
  lastDeliveryDate: string;
  lastDeliveryChallanNo: string;
  deliveryState: DeliveryState;
  decisionStatus: DecisionStatus;
  isOverdue: boolean;
}

interface ConsolidatedProductRow {
  key: string;
  model: string;
  productType: string;
  productCode: string;
  productCodeErp: string;
  description: string;
  color: string;
  sizeMark: string;
  dimensions: string;
  styleNumbers: string[];
  retailers: string[];
  customers: string[];
  warehouses: string[];
  piNumbers: string[];
  poNumbers: string[];
  piCount: number;
  lastPiDate: string;
  lastReceiveDate: string;
  lastDeliveryDate: string;
  orderQty: number;
  poOrderedQty: number;
  acceptedQty: number;
  pendingReceiptQty: number;
  deliveredQty: number;
  inHandStockQty: number;
  reservedQty: number;
  freeAvailableQty: number;
  undeliveredBalanceQty: number;
  readyToDispatchQty: number;
  shortageQty: number;
  deliveryPct: number;
  stockValueUsd: number;
  stockValueBdt: number;
  deliveryState: DeliveryState;
  decisionStatus: DecisionStatus;
}

const getTodayLocalIso = (): string => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const getDecisionTone = (status: DecisionStatus): StatusTone => {
  switch (status) {
    case 'Delivered':
      return 'success';
    case 'Ready to Dispatch':
      return 'indigo';
    case 'Partial Ready':
      return 'warning';
    case 'Awaiting GRN':
      return 'warning';
    case 'PO Required':
      return 'danger';
    case 'Shortage':
      return 'danger';
    default:
      return 'neutral';
  }
};

const getDeliveryStateTone = (state: DeliveryState): StatusTone => {
  switch (state) {
    case 'Fully Delivered':
      return 'success';
    case 'Partially Delivered':
      return 'warning';
    case 'Not Delivered':
      return 'danger';
    case 'Surplus Stock':
      return 'indigo';
    default:
      return 'neutral';
  }
};

const classifyRow = (params: {
  orderQty: number;
  poOrderedQty: number;
  pendingReceiptQty: number;
  deliveredQty: number;
  inHandStockQty: number;
  undeliveredBalanceQty: number;
}): { deliveryState: DeliveryState; decisionStatus: DecisionStatus } => {
  const {
    orderQty,
    poOrderedQty,
    pendingReceiptQty,
    deliveredQty,
    inHandStockQty,
    undeliveredBalanceQty,
  } = params;

  let deliveryState: DeliveryState = 'Not Delivered';
  if (undeliveredBalanceQty === 0 && deliveredQty > 0) {
    deliveryState = 'Fully Delivered';
  } else if (deliveredQty > 0 && undeliveredBalanceQty > 0) {
    deliveryState = 'Partially Delivered';
  } else if (orderQty === 0 && inHandStockQty > 0) {
    deliveryState = 'Surplus Stock';
  } else {
    deliveryState = 'Not Delivered';
  }

  let decisionStatus: DecisionStatus = 'Shortage';
  if (undeliveredBalanceQty === 0 && deliveredQty > 0) {
    decisionStatus = 'Delivered';
  } else if (undeliveredBalanceQty > 0 && inHandStockQty >= undeliveredBalanceQty) {
    decisionStatus = 'Ready to Dispatch';
  } else if (undeliveredBalanceQty > 0 && inHandStockQty > 0) {
    decisionStatus = 'Partial Ready';
  } else if (undeliveredBalanceQty > 0 && poOrderedQty === 0) {
    decisionStatus = 'PO Required';
  } else if (undeliveredBalanceQty > 0 && pendingReceiptQty > 0) {
    decisionStatus = 'Awaiting GRN';
  } else if (undeliveredBalanceQty === 0 && inHandStockQty > 0) {
    decisionStatus = 'Ready to Dispatch';
  } else {
    decisionStatus = 'Shortage';
  }

  return { deliveryState, decisionStatus };
};

const csvEscape = (value: string | number): string => {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

export const StockReportView: React.FC<StockReportViewProps> = ({ onNavigate }) => {
  const { state, stockLedger, notify } = useErp();

  const [viewMode, setViewMode] = useState<ViewMode>('order-wise');
  const [activeTab, setActiveTab] = useState<DecisionFilterTab>('all');
  const [summaryTab, setSummaryTab] = useState<SummaryTab>('customer');
  const [customerFilter, setCustomerFilter] = useState('ALL');
  const [retailerFilter, setRetailerFilter] = useState('ALL');
  const [productTypeFilter, setProductTypeFilter] = useState('ALL');
  const [warehouseFilter, setWarehouseFilter] = useState('ALL');
  const [supplierFilter, setSupplierFilter] = useState('ALL');
  const [selectedOrderRow, setSelectedOrderRow] = useState<StockDecisionRow | null>(null);
  const [selectedProductSku, setSelectedProductSku] = useState<string | null>(null);

  const todayIso = useMemo(() => getTodayLocalIso(), []);
  const defaultWarehouse = state.warehouses[0]?.name || 'Dhamrai Central Store';
  const usdToBdtRate = state.settings.defaultUsdToBdtRate || 120;

  // Build unified Stock Decision rows combining PO/GRN StockLedger + approved PI lines without POs yet
  const allOrderRows = useMemo<StockDecisionRow[]>(() => {
    const approvedPIs = state.customerPIs.filter(isCustomerPiApproved);
    const unapprovedPiNumbers = new Set(
      state.customerPIs.filter((pi) => !isCustomerPiApproved(pi)).map((pi) => pi.piNumber)
    );
    const piMap = new Map(approvedPIs.map((pi) => [pi.piNumber, pi]));
    const poMap = new Map(state.supplierPOs.map((po) => [po.poNumber, po]));

    // Lookup maps for Product Master (Artwork) and Price Book to populate Model, Product Type, Size & Style
    const artworkByErp = new Map(
      state.artworks
        .filter((a) => Boolean(a.productCodeErp))
        .map((a) => [a.productCodeErp, a])
    );
    const artworkByCode = new Map(
      state.artworks
        .filter((a) => Boolean(a.productCode))
        .map((a) => [a.productCode, a])
    );
    const artworkById = new Map(state.artworks.map((a) => [a.id, a]));
    const priceBookByCode = new Map(
      state.priceBook
        .filter((pb) => Boolean(pb.productCode))
        .map((pb) => [pb.productCode, pb])
    );

    // Map delivery details per (piNumber, sku)
    const deliveryMetaMap = new Map<
      string,
      {
        netDelivered: number;
        returnedQty: number;
        lastDeliveryDate: string;
        lastChallanNo: string;
      }
    >();

    for (const ch of state.deliveryChallans) {
      for (const line of ch.lines) {
        const skuKey = line.productCodeErp || line.productCode;
        const mapKey = `${ch.piNumber}__${skuKey}`;
        const prev = deliveryMetaMap.get(mapKey) || {
          netDelivered: 0,
          returnedQty: 0,
          lastDeliveryDate: '',
          lastChallanNo: '',
        };
        const returned = line.returnedQty || 0;
        const net = Math.max(0, line.dispatchQty - returned);
        const isNewer = Boolean(
          ch.deliveryDate && (!prev.lastDeliveryDate || ch.deliveryDate >= prev.lastDeliveryDate)
        );
        deliveryMetaMap.set(mapKey, {
          netDelivered: prev.netDelivered + net,
          returnedQty: prev.returnedQty + returned,
          lastDeliveryDate: isNewer ? ch.deliveryDate : prev.lastDeliveryDate,
          lastChallanNo: isNewer ? ch.challanNo : prev.lastChallanNo,
        });
      }
    }

    // Map latest warehouse per (poNumber, sku) from verified GRNs & stock movements
    const warehouseByPoSku = new Map<string, string>();
    for (const grn of state.grnStock) {
      if (grn.verificationStatus === 'Rejected') continue;
      const wh = grn.warehouseName || defaultWarehouse;
      for (const line of grn.lines) {
        const sku = line.productCodeErp || line.productCode;
        warehouseByPoSku.set(`${grn.poNumber}__${sku}`, wh);
      }
    }
    for (const mv of state.stockMovements) {
      if (!mv.warehouse) continue;
      const sku = mv.productCodeErp || mv.productCode;
      if (mv.poNumber && !warehouseByPoSku.has(`${mv.poNumber}__${sku}`)) {
        warehouseByPoSku.set(`${mv.poNumber}__${sku}`, mv.warehouse);
      }
    }

    const coveredPiSkuKeys = new Set<string>();
    const rows: StockDecisionRow[] = [];

    for (const s of stockLedger) {
      if (s.piNumber && unapprovedPiNumbers.has(s.piNumber)) continue;
      const skuKey = s.productCodeErp || s.productCode;
      const piSkuKey = `${s.piNumber}__${skuKey}`;
      coveredPiSkuKeys.add(piSkuKey);

      const linkedPi = piMap.get(s.piNumber);
      const linkedPiLine = linkedPi?.lines.find(
        (l) => (l.productCodeErp || l.productCode) === skuKey
      );
      const linkedPo = poMap.get(s.poNumber);
      const linkedPoLine = linkedPo?.lines.find(
        (l) => `${linkedPo.id}__${l.id}` === s.key || (l.productCodeErp || l.productCode) === skuKey
      );
      const artwork =
        (linkedPiLine?.artworkId ? artworkById.get(linkedPiLine.artworkId) : undefined) ||
        artworkByErp.get(s.productCodeErp) ||
        artworkByCode.get(s.productCode);
      const pbMatch = priceBookByCode.get(s.productCode);

      const delMeta = deliveryMetaMap.get(piSkuKey);

      const model =
        artwork?.customSpecs?.model ||
        artwork?.customSpecs?.chipModel ||
        artwork?.productName ||
        linkedPoLine?.artworkCode ||
        linkedPiLine?.artworkCode ||
        artwork?.artworkCode ||
        '—';
      const productType =
        linkedPoLine?.productType ||
        linkedPiLine?.productType ||
        artwork?.labelType ||
        pbMatch?.productType ||
        '—';
      const dimensions =
        linkedPiLine?.productSize ||
        (artwork?.width && artwork?.length
          ? `${artwork.width}×${artwork.length} ${artwork.unit || 'MM'}`
          : '');
      const styleNumber =
        linkedPoLine?.customerOrderRef ||
        linkedPiLine?.customerOrderRef ||
        linkedPi?.customerOrderRef ||
        artwork?.customSpecs?.styleNo ||
        artwork?.customSpecs?.styleNumber ||
        '—';

      const orderQty = Math.max(linkedPiLine?.qty || 0, s.orderQty);
      const poOrderedQty = s.orderQty;
      const pendingReceiptQty = Math.max(0, poOrderedQty - s.acceptedQty);
      const deliveredQty = s.deliveredQty;
      const returnedQty = delMeta?.returnedQty || 0;
      const inHandStockQty = s.currentStockQty;
      const reservedQty = s.reservedQty;
      const freeAvailableQty = s.availableUnreservedQty;
      const undeliveredBalanceQty = Math.max(0, orderQty - deliveredQty);
      const readyToDispatchQty = Math.min(undeliveredBalanceQty, freeAvailableQty);
      const shortageQty = Math.max(0, undeliveredBalanceQty - inHandStockQty);
      const deliveryPct =
        orderQty > 0 ? Math.min(100, Math.round((deliveredQty / orderQty) * 100)) : 0;

      const estCompletionDate = linkedPi?.estCompletionDate || '';
      const isOverdue = Boolean(
        undeliveredBalanceQty > 0 && estCompletionDate && estCompletionDate < todayIso
      );

      const { deliveryState, decisionStatus } = classifyRow({
        orderQty,
        poOrderedQty,
        pendingReceiptQty,
        deliveredQty,
        inHandStockQty,
        undeliveredBalanceQty,
      });

      rows.push({
        key: s.key,
        model,
        productType,
        productCode: s.productCode,
        productCodeErp: s.productCodeErp,
        description: s.description,
        color: s.color || artwork?.color || '—',
        sizeMark: s.sizeMark || artwork?.sizeMark || '—',
        dimensions,
        styleNumber,
        piNumber: s.piNumber,
        piDate: linkedPi?.piDate || linkedPo?.poDate || '',
        poNumber: s.poNumber,
        customerName: linkedPi?.customerName || '—',
        retailer: s.retailer || linkedPi?.retailer || '—',
        supplierName: s.supplierName || '—',
        warehouseName: warehouseByPoSku.get(`${s.poNumber}__${skuKey}`) || defaultWarehouse,
        estCompletionDate,
        orderQty,
        poOrderedQty,
        receivedQty: s.receivedQty,
        acceptedQty: s.acceptedQty,
        rejectedQty: s.rejectedQty,
        pendingReceiptQty,
        deliveredQty,
        returnedQty,
        inHandStockQty,
        reservedQty,
        freeAvailableQty,
        undeliveredBalanceQty,
        readyToDispatchQty,
        shortageQty,
        deliveryPct,
        unitPriceUsd: s.unitPriceUsd,
        stockValueUsd: s.stockValueUsd,
        stockValueBdt: s.stockValueBdt,
        lastReceiveDate: s.lastReceiveDate || '',
        lastDeliveryDate: delMeta?.lastDeliveryDate || '',
        lastDeliveryChallanNo: delMeta?.lastChallanNo || '',
        deliveryState,
        decisionStatus,
        isOverdue,
      });
    }

    // Add approved Customer PI lines that do NOT yet have a Supplier PO issued
    for (const pi of approvedPIs) {
      for (const line of pi.lines) {
        const skuKey = line.productCodeErp || line.productCode;
        const piSkuKey = `${pi.piNumber}__${skuKey}`;
        if (coveredPiSkuKeys.has(piSkuKey)) continue;
        coveredPiSkuKeys.add(piSkuKey);

        const artwork =
          (line.artworkId ? artworkById.get(line.artworkId) : undefined) ||
          artworkByErp.get(line.productCodeErp) ||
          artworkByCode.get(line.productCode);
        const pbMatch = priceBookByCode.get(line.productCode);

        const model =
          artwork?.customSpecs?.model ||
          artwork?.customSpecs?.chipModel ||
          artwork?.productName ||
          line.artworkCode ||
          artwork?.artworkCode ||
          '—';
        const productType =
          line.productType || artwork?.labelType || pbMatch?.productType || '—';
        const dimensions =
          line.productSize ||
          (artwork?.width && artwork?.length
            ? `${artwork.width}×${artwork.length} ${artwork.unit || 'MM'}`
            : '');
        const styleNumber =
          line.customerOrderRef ||
          pi.customerOrderRef ||
          artwork?.customSpecs?.styleNo ||
          artwork?.customSpecs?.styleNumber ||
          '—';

        const delMeta = deliveryMetaMap.get(piSkuKey);
        const deliveredQty = delMeta?.netDelivered || 0;
        const returnedQty = delMeta?.returnedQty || 0;
        const orderQty = line.qty;
        const undeliveredBalanceQty = Math.max(0, orderQty - deliveredQty);
        const deliveryPct =
          orderQty > 0 ? Math.min(100, Math.round((deliveredQty / orderQty) * 100)) : 0;
        const isOverdue = Boolean(
          undeliveredBalanceQty > 0 && pi.estCompletionDate && pi.estCompletionDate < todayIso
        );

        const { deliveryState, decisionStatus } = classifyRow({
          orderQty,
          poOrderedQty: 0,
          pendingReceiptQty: 0,
          deliveredQty,
          inHandStockQty: 0,
          undeliveredBalanceQty,
        });

        rows.push({
          key: `pi_only__${pi.id}__${line.id}`,
          model,
          productType,
          productCode: line.productCode,
          productCodeErp: line.productCodeErp || line.productCode,
          description: line.description,
          color: line.color || artwork?.color || '—',
          sizeMark: line.sizeMark || artwork?.sizeMark || '—',
          dimensions,
          styleNumber,
          piNumber: pi.piNumber,
          piDate: pi.piDate || '',
          poNumber: 'No PO Yet',
          customerName: pi.customerName,
          retailer: pi.retailer,
          supplierName: line.selectedSupplierName || line.preferredSupplierName || 'Unassigned',
          warehouseName: defaultWarehouse,
          estCompletionDate: pi.estCompletionDate || '',
          orderQty,
          poOrderedQty: 0,
          receivedQty: 0,
          acceptedQty: 0,
          rejectedQty: 0,
          pendingReceiptQty: 0,
          deliveredQty,
          returnedQty,
          inHandStockQty: 0,
          reservedQty: 0,
          freeAvailableQty: 0,
          undeliveredBalanceQty,
          readyToDispatchQty: 0,
          shortageQty: undeliveredBalanceQty,
          deliveryPct,
          unitPriceUsd: line.unitPriceUsd,
          stockValueUsd: 0,
          stockValueBdt: 0,
          lastReceiveDate: '',
          lastDeliveryDate: delMeta?.lastDeliveryDate || '',
          lastDeliveryChallanNo: delMeta?.lastChallanNo || '',
          deliveryState,
          decisionStatus,
          isOverdue,
        });
      }
    }

    return rows;
  }, [
    stockLedger,
    state.customerPIs,
    state.supplierPOs,
    state.artworks,
    state.priceBook,
    state.deliveryChallans,
    state.grnStock,
    state.stockMovements,
    defaultWarehouse,
    todayIso,
  ]);

  // Filter options
  const filterOptions = useMemo(() => {
    const customers = Array.from(
      new Set(allOrderRows.map((r) => r.customerName).filter((v) => v && v !== '—'))
    ).sort();
    const retailers = Array.from(
      new Set(allOrderRows.map((r) => r.retailer).filter((v) => v && v !== '—'))
    ).sort();
    const productTypes = Array.from(
      new Set(allOrderRows.map((r) => r.productType).filter((v) => v && v !== '—'))
    ).sort();
    const warehouses = Array.from(
      new Set(allOrderRows.map((r) => r.warehouseName).filter(Boolean))
    ).sort();
    const suppliers = Array.from(
      new Set(
        allOrderRows
          .map((r) => r.supplierName)
          .filter((v) => v && v !== '—' && v !== 'Unassigned')
      )
    ).sort();
    return { customers, retailers, productTypes, warehouses, suppliers };
  }, [allOrderRows]);

  // Apply dropdown filters first (before decision tab) so tab counts reflect current scope
  const scopedOrderRows = useMemo(() => {
    return allOrderRows.filter((row) => {
      if (customerFilter !== 'ALL' && row.customerName !== customerFilter) return false;
      if (retailerFilter !== 'ALL' && row.retailer !== retailerFilter) return false;
      if (productTypeFilter !== 'ALL' && row.productType !== productTypeFilter) return false;
      if (warehouseFilter !== 'ALL' && row.warehouseName !== warehouseFilter) return false;
      if (supplierFilter !== 'ALL' && row.supplierName !== supplierFilter) return false;
      return true;
    });
  }, [
    allOrderRows,
    customerFilter,
    retailerFilter,
    productTypeFilter,
    warehouseFilter,
    supplierFilter,
  ]);

  // Consolidated product-wise rows from scoped rows
  const scopedProductRows = useMemo<ConsolidatedProductRow[]>(() => {
    const map = new Map<
      string,
      {
        model: string;
        productType: string;
        productCode: string;
        productCodeErp: string;
        description: string;
        color: string;
        sizeMark: string;
        dimensions: string;
        styleNumbers: Set<string>;
        retailers: Set<string>;
        customers: Set<string>;
        warehouses: Set<string>;
        pis: Set<string>;
        pos: Set<string>;
        lastPiDate: string;
        lastReceiveDate: string;
        lastDeliveryDate: string;
        orderQty: number;
        poOrderedQty: number;
        acceptedQty: number;
        pendingReceiptQty: number;
        deliveredQty: number;
        inHandStockQty: number;
        reservedQty: number;
        freeAvailableQty: number;
        undeliveredBalanceQty: number;
        readyToDispatchQty: number;
        shortageQty: number;
        stockValueUsd: number;
        stockValueBdt: number;
      }
    >();

    for (const r of scopedOrderRows) {
      const skuKey = r.productCodeErp || r.productCode;
      const prev = map.get(skuKey) || {
        model: r.model,
        productType: r.productType,
        productCode: r.productCode,
        productCodeErp: r.productCodeErp,
        description: r.description,
        color: r.color,
        sizeMark: r.sizeMark,
        dimensions: r.dimensions,
        styleNumbers: new Set<string>(),
        retailers: new Set<string>(),
        customers: new Set<string>(),
        warehouses: new Set<string>(),
        pis: new Set<string>(),
        pos: new Set<string>(),
        lastPiDate: '',
        lastReceiveDate: '',
        lastDeliveryDate: '',
        orderQty: 0,
        poOrderedQty: 0,
        acceptedQty: 0,
        pendingReceiptQty: 0,
        deliveredQty: 0,
        inHandStockQty: 0,
        reservedQty: 0,
        freeAvailableQty: 0,
        undeliveredBalanceQty: 0,
        readyToDispatchQty: 0,
        shortageQty: 0,
        stockValueUsd: 0,
        stockValueBdt: 0,
      };
      if (prev.model === '—' && r.model !== '—') prev.model = r.model;
      if (prev.productType === '—' && r.productType !== '—') prev.productType = r.productType;
      if (!prev.dimensions && r.dimensions) prev.dimensions = r.dimensions;
      if (r.styleNumber && r.styleNumber !== '—') prev.styleNumbers.add(r.styleNumber);
      if (r.retailer && r.retailer !== '—') prev.retailers.add(r.retailer);
      if (r.customerName && r.customerName !== '—') prev.customers.add(r.customerName);
      if (r.warehouseName) prev.warehouses.add(r.warehouseName);
      if (r.piNumber) prev.pis.add(r.piNumber);
      if (r.poNumber && r.poNumber !== 'No PO Yet') prev.pos.add(r.poNumber);
      if (r.piDate && (!prev.lastPiDate || r.piDate > prev.lastPiDate)) {
        prev.lastPiDate = r.piDate;
      }
      if (r.lastReceiveDate && (!prev.lastReceiveDate || r.lastReceiveDate > prev.lastReceiveDate)) {
        prev.lastReceiveDate = r.lastReceiveDate;
      }
      if (
        r.lastDeliveryDate &&
        (!prev.lastDeliveryDate || r.lastDeliveryDate > prev.lastDeliveryDate)
      ) {
        prev.lastDeliveryDate = r.lastDeliveryDate;
      }
      prev.orderQty += r.orderQty;
      prev.poOrderedQty += r.poOrderedQty;
      prev.acceptedQty += r.acceptedQty;
      prev.pendingReceiptQty += r.pendingReceiptQty;
      prev.deliveredQty += r.deliveredQty;
      prev.inHandStockQty += r.inHandStockQty;
      prev.reservedQty += r.reservedQty;
      prev.freeAvailableQty += r.freeAvailableQty;
      prev.undeliveredBalanceQty += r.undeliveredBalanceQty;
      prev.readyToDispatchQty += r.readyToDispatchQty;
      prev.shortageQty += r.shortageQty;
      prev.stockValueUsd += r.stockValueUsd;
      prev.stockValueBdt += r.stockValueBdt;
      map.set(skuKey, prev);
    }

    return Array.from(map.entries()).map(([key, v]) => {
      const deliveryPct =
        v.orderQty > 0 ? Math.min(100, Math.round((v.deliveredQty / v.orderQty) * 100)) : 0;
      const { deliveryState, decisionStatus } = classifyRow({
        orderQty: v.orderQty,
        poOrderedQty: v.poOrderedQty,
        pendingReceiptQty: v.pendingReceiptQty,
        deliveredQty: v.deliveredQty,
        inHandStockQty: v.inHandStockQty,
        undeliveredBalanceQty: v.undeliveredBalanceQty,
      });
      return {
        key,
        model: v.model,
        productType: v.productType,
        productCode: v.productCode,
        productCodeErp: v.productCodeErp,
        description: v.description,
        color: v.color,
        sizeMark: v.sizeMark,
        dimensions: v.dimensions,
        styleNumbers: Array.from(v.styleNumbers),
        retailers: Array.from(v.retailers),
        customers: Array.from(v.customers),
        warehouses: Array.from(v.warehouses),
        piNumbers: Array.from(v.pis),
        poNumbers: Array.from(v.pos),
        piCount: v.pis.size,
        lastPiDate: v.lastPiDate,
        lastReceiveDate: v.lastReceiveDate,
        lastDeliveryDate: v.lastDeliveryDate,
        orderQty: v.orderQty,
        poOrderedQty: v.poOrderedQty,
        acceptedQty: v.acceptedQty,
        pendingReceiptQty: v.pendingReceiptQty,
        deliveredQty: v.deliveredQty,
        inHandStockQty: v.inHandStockQty,
        reservedQty: v.reservedQty,
        freeAvailableQty: v.freeAvailableQty,
        undeliveredBalanceQty: v.undeliveredBalanceQty,
        readyToDispatchQty: v.readyToDispatchQty,
        shortageQty: v.shortageQty,
        deliveryPct,
        stockValueUsd: v.stockValueUsd,
        stockValueBdt: v.stockValueBdt,
        deliveryState,
        decisionStatus,
      };
    });
  }, [scopedOrderRows]);

  // Helper predicate for Decision Filter Tabs
  const matchesTab = <
    T extends {
      inHandStockQty: number;
      readyToDispatchQty: number;
      deliveredQty: number;
      undeliveredBalanceQty: number;
      shortageQty: number;
      deliveryState: DeliveryState;
    },
  >(
    row: T,
    tab: DecisionFilterTab
  ): boolean => {
    switch (tab) {
      case 'in-hand':
        return row.inHandStockQty > 0;
      case 'ready-dispatch':
        return row.readyToDispatchQty > 0;
      case 'not-delivered':
        return row.deliveryState === 'Not Delivered';
      case 'partial-delivered':
        return row.deliveryState === 'Partially Delivered';
      case 'fully-delivered':
        return row.deliveryState === 'Fully Delivered';
      case 'shortage':
        return row.shortageQty > 0;
      case 'all':
      default:
        return true;
    }
  };

  const tabCounts = useMemo(() => {
    const source = viewMode === 'order-wise' ? scopedOrderRows : scopedProductRows;
    return {
      all: source.length,
      'in-hand': source.filter((r) => matchesTab(r, 'in-hand')).length,
      'ready-dispatch': source.filter((r) => matchesTab(r, 'ready-dispatch')).length,
      'not-delivered': source.filter((r) => matchesTab(r, 'not-delivered')).length,
      'partial-delivered': source.filter((r) => matchesTab(r, 'partial-delivered')).length,
      'fully-delivered': source.filter((r) => matchesTab(r, 'fully-delivered')).length,
      shortage: source.filter((r) => matchesTab(r, 'shortage')).length,
    };
  }, [viewMode, scopedOrderRows, scopedProductRows]);

  const filteredOrderRows = useMemo(
    () => scopedOrderRows.filter((r) => matchesTab(r, activeTab)),
    [scopedOrderRows, activeTab]
  );

  const filteredProductRows = useMemo(
    () => scopedProductRows.filter((r) => matchesTab(r, activeTab)),
    [scopedProductRows, activeTab]
  );

  // Executive KPIs computed over current scoped rows
  const kpis = useMemo(() => {
    let totalOrdered = 0;
    let totalInHand = 0;
    let totalReserved = 0;
    let totalFreeAvailable = 0;
    let totalDelivered = 0;
    let totalUndelivered = 0;
    let totalReadyNow = 0;
    let totalShortage = 0;
    let totalPendingGrn = 0;
    let totalStockValueUsd = 0;
    let totalStockValueBdt = 0;
    let inHandSkuCount = 0;
    let fullyDeliveredCount = 0;
    let partialDeliveredCount = 0;
    let notDeliveredCount = 0;
    let shortageLinesCount = 0;
    let overdueLinesCount = 0;

    const inHandSkuSet = new Set<string>();

    for (const r of scopedOrderRows) {
      totalOrdered += r.orderQty;
      totalInHand += r.inHandStockQty;
      totalReserved += r.reservedQty;
      totalFreeAvailable += r.freeAvailableQty;
      totalDelivered += r.deliveredQty;
      totalUndelivered += r.undeliveredBalanceQty;
      totalReadyNow += r.readyToDispatchQty;
      totalShortage += r.shortageQty;
      totalPendingGrn += r.pendingReceiptQty;
      totalStockValueUsd += r.stockValueUsd;
      totalStockValueBdt += r.stockValueBdt;

      if (r.inHandStockQty > 0) inHandSkuSet.add(r.productCodeErp || r.productCode);
      if (r.deliveryState === 'Fully Delivered') fullyDeliveredCount += 1;
      else if (r.deliveryState === 'Partially Delivered') partialDeliveredCount += 1;
      else if (r.deliveryState === 'Not Delivered') notDeliveredCount += 1;
      if (r.shortageQty > 0) shortageLinesCount += 1;
      if (r.isOverdue) overdueLinesCount += 1;
    }

    inHandSkuCount = inHandSkuSet.size;
    const overallDeliveryPct =
      totalOrdered > 0 ? Math.min(100, Math.round((totalDelivered / totalOrdered) * 100)) : 0;

    return {
      totalOrdered,
      totalInHand,
      totalReserved,
      totalFreeAvailable,
      totalDelivered,
      totalUndelivered,
      totalReadyNow,
      totalShortage,
      totalPendingGrn,
      totalStockValueUsd,
      totalStockValueBdt,
      inHandSkuCount,
      fullyDeliveredCount,
      partialDeliveredCount,
      notDeliveredCount,
      shortageLinesCount,
      overdueLinesCount,
      overallDeliveryPct,
    };
  }, [scopedOrderRows]);

  // Breakdown summaries (Customer & Warehouse)
  const customerSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        customerName: string;
        retailers: Set<string>;
        lineCount: number;
        orderQty: number;
        deliveredQty: number;
        inHandStockQty: number;
        undeliveredBalanceQty: number;
        readyToDispatchQty: number;
        shortageQty: number;
        stockValueUsd: number;
      }
    >();

    for (const r of scopedOrderRows) {
      const key = r.customerName || 'Unassigned';
      const prev = map.get(key) || {
        customerName: key,
        retailers: new Set<string>(),
        lineCount: 0,
        orderQty: 0,
        deliveredQty: 0,
        inHandStockQty: 0,
        undeliveredBalanceQty: 0,
        readyToDispatchQty: 0,
        shortageQty: 0,
        stockValueUsd: 0,
      };
      if (r.retailer && r.retailer !== '—') prev.retailers.add(r.retailer);
      prev.lineCount += 1;
      prev.orderQty += r.orderQty;
      prev.deliveredQty += r.deliveredQty;
      prev.inHandStockQty += r.inHandStockQty;
      prev.undeliveredBalanceQty += r.undeliveredBalanceQty;
      prev.readyToDispatchQty += r.readyToDispatchQty;
      prev.shortageQty += r.shortageQty;
      prev.stockValueUsd += r.stockValueUsd;
      map.set(key, prev);
    }

    return Array.from(map.values())
      .map((item) => ({
        ...item,
        retailerList: Array.from(item.retailers).join(', ') || '—',
        deliveryPct:
          item.orderQty > 0 ? Math.min(100, Math.round((item.deliveredQty / item.orderQty) * 100)) : 0,
      }))
      .sort((a, b) => b.undeliveredBalanceQty - a.undeliveredBalanceQty);
  }, [scopedOrderRows]);

  const warehouseSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        warehouseName: string;
        skuSet: Set<string>;
        acceptedQty: number;
        deliveredQty: number;
        inHandStockQty: number;
        reservedQty: number;
        freeAvailableQty: number;
        pendingReceiptQty: number;
        stockValueUsd: number;
        stockValueBdt: number;
      }
    >();

    for (const r of scopedOrderRows) {
      const key = r.warehouseName || defaultWarehouse;
      const prev = map.get(key) || {
        warehouseName: key,
        skuSet: new Set<string>(),
        acceptedQty: 0,
        deliveredQty: 0,
        inHandStockQty: 0,
        reservedQty: 0,
        freeAvailableQty: 0,
        pendingReceiptQty: 0,
        stockValueUsd: 0,
        stockValueBdt: 0,
      };
      if (r.inHandStockQty > 0) prev.skuSet.add(r.productCodeErp || r.productCode);
      prev.acceptedQty += r.acceptedQty;
      prev.deliveredQty += r.deliveredQty;
      prev.inHandStockQty += r.inHandStockQty;
      prev.reservedQty += r.reservedQty;
      prev.freeAvailableQty += r.freeAvailableQty;
      prev.pendingReceiptQty += r.pendingReceiptQty;
      prev.stockValueUsd += r.stockValueUsd;
      prev.stockValueBdt += r.stockValueBdt;
      map.set(key, prev);
    }

    return Array.from(map.values())
      .map((item) => ({
        ...item,
        activeSkuCount: item.skuSet.size,
      }))
      .sort((a, b) => b.inHandStockQty - a.inHandStockQty);
  }, [scopedOrderRows, defaultWarehouse]);

  // Drill-down detail records for selected row or product SKU
  const drilldownData = useMemo(() => {
    if (!selectedOrderRow && !selectedProductSku) return null;

    const targetSku = selectedOrderRow
      ? selectedOrderRow.productCodeErp || selectedOrderRow.productCode
      : selectedProductSku!;
    const targetPi = selectedOrderRow?.piNumber || null;

    const matchingOrders = allOrderRows.filter((r) => {
      const skuMatch = (r.productCodeErp || r.productCode) === targetSku;
      if (!skuMatch) return false;
      if (targetPi) return r.piNumber === targetPi;
      return true;
    });

    const relatedPoNumbers = new Set(matchingOrders.map((r) => r.poNumber));
    const relatedPiNumbers = new Set(matchingOrders.map((r) => r.piNumber));

    const grnReceipts = state.grnStock
      .filter((g) => relatedPoNumbers.has(g.poNumber))
      .flatMap((g) =>
        g.lines
          .filter((l) => (l.productCodeErp || l.productCode) === targetSku)
          .map((l) => ({
            id: `${g.id}__${l.poLineId}`,
            grnNumber: g.grnNumber,
            receiveDate: g.receiveDate,
            poNumber: g.poNumber,
            supplierChallanNo: g.supplierChallanNo,
            warehouseName: g.warehouseName || defaultWarehouse,
            receivedQty: l.receivedQty,
            acceptedQty: l.acceptedQty,
            rejectedQty: l.rejectedQty + (l.damageQty || 0),
            verificationStatus: g.verificationStatus || 'Verified & Posted',
          }))
      )
      .sort((a, b) => b.receiveDate.localeCompare(a.receiveDate));

    const deliveryHistory = state.deliveryChallans
      .filter((c) => relatedPiNumbers.has(c.piNumber))
      .flatMap((c) =>
        c.lines
          .filter((l) => (l.productCodeErp || l.productCode) === targetSku)
          .map((l) => ({
            id: `${c.id}__${l.piLineId}`,
            challanNo: c.challanNo,
            deliveryDate: c.deliveryDate,
            piNumber: c.piNumber,
            customerName: c.customerName,
            vehicleNo: c.vehicleNo,
            dispatchQty: l.dispatchQty,
            returnedQty: l.returnedQty || 0,
            netQty: Math.max(0, l.dispatchQty - (l.returnedQty || 0)),
            classification: l.lineClassification,
            podStatus: c.podStatus || 'Dispatched',
          }))
      )
      .sort((a, b) => b.deliveryDate.localeCompare(a.deliveryDate));

    const movements = state.stockMovements
      .filter((m) => {
        const skuMatch = (m.productCodeErp || m.productCode) === targetSku;
        if (!skuMatch) return false;
        if (targetPi) return m.piNumber === targetPi;
        return true;
      })
      .sort((a, b) => b.transactionDate.localeCompare(a.transactionDate));

    const totals = matchingOrders.reduce(
      (acc, r) => ({
        orderQty: acc.orderQty + r.orderQty,
        poOrderedQty: acc.poOrderedQty + r.poOrderedQty,
        acceptedQty: acc.acceptedQty + r.acceptedQty,
        pendingReceiptQty: acc.pendingReceiptQty + r.pendingReceiptQty,
        deliveredQty: acc.deliveredQty + r.deliveredQty,
        returnedQty: acc.returnedQty + r.returnedQty,
        inHandStockQty: acc.inHandStockQty + r.inHandStockQty,
        reservedQty: acc.reservedQty + r.reservedQty,
        freeAvailableQty: acc.freeAvailableQty + r.freeAvailableQty,
        undeliveredBalanceQty: acc.undeliveredBalanceQty + r.undeliveredBalanceQty,
        readyToDispatchQty: acc.readyToDispatchQty + r.readyToDispatchQty,
        shortageQty: acc.shortageQty + r.shortageQty,
        stockValueUsd: acc.stockValueUsd + r.stockValueUsd,
        stockValueBdt: acc.stockValueBdt + r.stockValueBdt,
      }),
      {
        orderQty: 0,
        poOrderedQty: 0,
        acceptedQty: 0,
        pendingReceiptQty: 0,
        deliveredQty: 0,
        returnedQty: 0,
        inHandStockQty: 0,
        reservedQty: 0,
        freeAvailableQty: 0,
        undeliveredBalanceQty: 0,
        readyToDispatchQty: 0,
        shortageQty: 0,
        stockValueUsd: 0,
        stockValueBdt: 0,
      }
    );

    const primary = matchingOrders[0];

    return {
      targetSku,
      targetPi,
      primary,
      matchingOrders,
      grnReceipts,
      deliveryHistory,
      movements,
      totals,
    };
  }, [
    selectedOrderRow,
    selectedProductSku,
    allOrderRows,
    state.grnStock,
    state.deliveryChallans,
    state.stockMovements,
    defaultWarehouse,
  ]);

  const hasActiveFilters =
    customerFilter !== 'ALL' ||
    retailerFilter !== 'ALL' ||
    productTypeFilter !== 'ALL' ||
    warehouseFilter !== 'ALL' ||
    supplierFilter !== 'ALL' ||
    activeTab !== 'all';

  const resetAllFilters = () => {
    setCustomerFilter('ALL');
    setRetailerFilter('ALL');
    setProductTypeFilter('ALL');
    setWarehouseFilter('ALL');
    setSupplierFilter('ALL');
    setActiveTab('all');
  };

  // Export Multi-Sheet Excel Workbook (.xlsx)
  const handleExportExcel = () => {
    const orderSheetRows = filteredOrderRows.map((r) => ({
      'Order Date': formatDate(r.piDate, '-'),
      Buyer: r.retailer,
      'PI Number': r.piNumber,
      'PO Number': r.poNumber,
      Customer: r.customerName,
      'Style Number': r.styleNumber,
      'Product Type': r.productType,
      'Product Code': r.productCode,
      'ERP Code': r.productCodeErp,
      Size: r.sizeMark,
      Dimensions: r.dimensions || '-',
      Colour: r.color,
      'Size Qty': r.orderQty,
      Model: r.model,
      Description: r.description,
      Supplier: r.supplierName,
      Warehouse: r.warehouseName,
      'PO Ordered Qty': r.poOrderedQty,
      'Goods Received Date': formatDate(r.lastReceiveDate, '-'),
      'GRN Accepted Qty': r.acceptedQty,
      'Pending Receipt Qty': r.pendingReceiptQty,
      'Delivery Date': formatDate(r.lastDeliveryDate, '-'),
      'Delivered Qty (Net)': r.deliveredQty,
      'Returned Qty': r.returnedQty,
      'In-Hand Stock Balance': r.inHandStockQty,
      'Reserved Qty': r.reservedQty,
      'Free Available Qty': r.freeAvailableQty,
      'Undelivered Balance Qty': r.undeliveredBalanceQty,
      'Ready to Dispatch Now': r.readyToDispatchQty,
      'Shortage Qty': r.shortageQty,
      'Delivery %': `${r.deliveryPct}%`,
      'Delivery Status': r.deliveryState,
      'Decision Status': r.decisionStatus,
      'Stock Value (USD)': Number(r.stockValueUsd.toFixed(2)),
      'Stock Value (BDT)': Number(r.stockValueBdt.toFixed(2)),
      'Last Challan No': r.lastDeliveryChallanNo || '-',
    }));

    const productSheetRows = filteredProductRows.map((p) => ({
      'Order Date': formatDate(p.lastPiDate, '-'),
      Buyer: p.retailers.join(', ') || '-',
      'PI Number': p.piNumbers.join(', ') || '-',
      'PO Number': p.poNumbers.join(', ') || 'No PO Yet',
      Customer: p.customers.join(', ') || '-',
      'Style Number': p.styleNumbers.join(', ') || '-',
      'Product Type': p.productType,
      'Product Code': p.productCode,
      'ERP Code': p.productCodeErp,
      Size: p.sizeMark,
      Dimensions: p.dimensions || '-',
      Colour: p.color,
      'Size Qty': p.orderQty,
      Model: p.model,
      Description: p.description,
      'PI Count': p.piCount,
      'Goods Received Date': formatDate(p.lastReceiveDate, '-'),
      'Total Accepted (GRN)': p.acceptedQty,
      'Pending From Supplier': p.pendingReceiptQty,
      'Delivery Date': formatDate(p.lastDeliveryDate, '-'),
      'Total Delivered Qty': p.deliveredQty,
      'Total In-Hand Balance': p.inHandStockQty,
      'Free Available': p.freeAvailableQty,
      'Total Undelivered Balance': p.undeliveredBalanceQty,
      'Ready to Dispatch': p.readyToDispatchQty,
      'Shortage Qty': p.shortageQty,
      'Delivery %': `${p.deliveryPct}%`,
      'Delivery Status': p.deliveryState,
      'Decision Status': p.decisionStatus,
      'Stock Value (USD)': Number(p.stockValueUsd.toFixed(2)),
      'Stock Value (BDT)': Number(p.stockValueBdt.toFixed(2)),
    }));

    const customerSheetRows = customerSummary.map((c) => ({
      Customer: c.customerName,
      Retailers: c.retailerList,
      'Order Lines': c.lineCount,
      'Ordered Qty': c.orderQty,
      'Delivered Qty': c.deliveredQty,
      'Delivery %': `${c.deliveryPct}%`,
      'In-Hand Stock Balance': c.inHandStockQty,
      'Undelivered Balance': c.undeliveredBalanceQty,
      'Ready to Dispatch': c.readyToDispatchQty,
      'Shortage Qty': c.shortageQty,
      'In-Hand Stock Value (USD)': Number(c.stockValueUsd.toFixed(2)),
      'In-Hand Stock Value (BDT)': Number((c.stockValueUsd * usdToBdtRate).toFixed(2)),
    }));

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(orderSheetRows.length > 0 ? orderSheetRows : [{ Note: 'No rows' }]),
      'Stock Report (PI-PO)'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        productSheetRows.length > 0 ? productSheetRows : [{ Note: 'No rows' }]
      ),
      'Product Consolidated'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        customerSheetRows.length > 0 ? customerSheetRows : [{ Note: 'No rows' }]
      ),
      'Customer Summary'
    );
    XLSX.writeFile(wb, `Mainetti_Stock_Report_${todayIso}.xlsx`);
    notify('Stock Report Excel exported (3 sheets).', 'success');
  };

  // Export CSV (respecting current View Mode & active filters)
  const handleExportCsv = () => {
    let headers: string[] = [];
    let csvRows: Array<Array<string | number>> = [];

    if (viewMode === 'order-wise') {
      headers = [
        'Order Date',
        'Buyer',
        'PI Number',
        'PO Number',
        'Customer',
        'Style Number',
        'Product Type',
        'Product Code',
        'ERP Code',
        'Size',
        'Colour',
        'Size Qty',
        'Model',
        'Warehouse',
        'Goods Received Date',
        'GRN Accepted',
        'Pending GRN',
        'Delivery Date',
        'Delivered Qty',
        'In-Hand Balance',
        'Free Available',
        'Undelivered Balance',
        'Ready to Dispatch',
        'Shortage Qty',
        'Delivery %',
        'Delivery Status',
        'Decision Status',
        'Stock Value USD',
      ];
      csvRows = filteredOrderRows.map((r) => [
        formatDate(r.piDate, '-'),
        r.retailer,
        r.piNumber,
        r.poNumber,
        r.customerName,
        r.styleNumber,
        r.productType,
        r.productCode,
        r.productCodeErp,
        r.sizeMark,
        r.color,
        r.orderQty,
        r.model,
        r.warehouseName,
        formatDate(r.lastReceiveDate, '-'),
        r.acceptedQty,
        r.pendingReceiptQty,
        formatDate(r.lastDeliveryDate, '-'),
        r.deliveredQty,
        r.inHandStockQty,
        r.freeAvailableQty,
        r.undeliveredBalanceQty,
        r.readyToDispatchQty,
        r.shortageQty,
        `${r.deliveryPct}%`,
        r.deliveryState,
        r.decisionStatus,
        r.stockValueUsd.toFixed(2),
      ]);
    } else {
      headers = [
        'Order Date',
        'Buyer',
        'PI Number',
        'PO Number',
        'Customer',
        'Style Number',
        'Product Type',
        'Product Code',
        'ERP Code',
        'Size',
        'Colour',
        'Size Qty',
        'Model',
        'PI Count',
        'Goods Received Date',
        'GRN Accepted',
        'Pending GRN',
        'Delivery Date',
        'Delivered Qty',
        'In-Hand Balance',
        'Free Available',
        'Undelivered Balance',
        'Ready to Dispatch',
        'Shortage Qty',
        'Delivery %',
        'Delivery Status',
        'Decision Status',
        'Stock Value USD',
      ];
      csvRows = filteredProductRows.map((p) => [
        formatDate(p.lastPiDate, '-'),
        p.retailers.join(' / ') || '—',
        p.piNumbers.join(' / ') || '—',
        p.poNumbers.join(' / ') || 'No PO Yet',
        p.customers.join(' / ') || '—',
        p.styleNumbers.join(' / ') || '—',
        p.productType,
        p.productCode,
        p.productCodeErp,
        p.sizeMark,
        p.color,
        p.orderQty,
        p.model,
        p.piCount,
        formatDate(p.lastReceiveDate, '-'),
        p.acceptedQty,
        p.pendingReceiptQty,
        formatDate(p.lastDeliveryDate, '-'),
        p.deliveredQty,
        p.inHandStockQty,
        p.freeAvailableQty,
        p.undeliveredBalanceQty,
        p.readyToDispatchQty,
        p.shortageQty,
        `${p.deliveryPct}%`,
        p.deliveryState,
        p.decisionStatus,
        p.stockValueUsd.toFixed(2),
      ]);
    }

    const csvString = [headers, ...csvRows]
      .map((line) => line.map(csvEscape).join(','))
      .join('\r\n');
    const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Mainetti_Stock_Report_${viewMode}_${todayIso}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify(`Exported ${csvRows.length} rows to CSV.`, 'success');
  };

  // Order-Wise Table Columns
  const orderColumns = useMemo<DataColumn<StockDecisionRow>[]>(
    () => [
      {
        key: 'orderDate',
        header: 'Order Date',
        sortValue: (r) => r.piDate || '',
        render: (r) => (
          <div className="min-w-[92px] font-mono-tabular text-xs font-medium text-[#0F172A] whitespace-nowrap">
            {formatDate(r.piDate)}
          </div>
        ),
      },
      {
        key: 'buyer',
        header: 'Buyer',
        sortValue: (r) => r.retailer,
        render: (r) => (
          <div
            className="min-w-[105px] text-xs font-semibold text-[#0F172A] truncate max-w-[150px]"
            title={r.retailer}
          >
            {r.retailer || '—'}
          </div>
        ),
      },
      {
        key: 'piNumber',
        header: 'PI Number',
        sortValue: (r) => r.piNumber,
        render: (r) => (
          <div className="min-w-[115px] font-mono-tabular text-xs font-semibold text-[#0F172A] whitespace-nowrap">
            {r.piNumber || '—'}
          </div>
        ),
      },
      {
        key: 'poNumber',
        header: 'PO Number',
        sortValue: (r) => r.poNumber,
        render: (r) => (
          <div className="min-w-[115px] font-mono-tabular text-xs whitespace-nowrap">
            <span
              className={
                r.poNumber === 'No PO Yet'
                  ? 'text-[#DC2626] font-semibold'
                  : 'text-[#334155] font-semibold'
              }
            >
              {r.poNumber || '—'}
            </span>
          </div>
        ),
      },
      {
        key: 'customer',
        header: 'Customer',
        sortValue: (r) => r.customerName,
        render: (r) => (
          <div className="min-w-[140px]">
            <div
              className="text-xs font-medium text-[#0F172A] truncate max-w-[180px]"
              title={r.customerName}
            >
              {r.customerName || '—'}
            </div>
            {r.warehouseName && (
              <div className="text-[10px] text-[#64748B] truncate max-w-[180px]">
                {r.warehouseName}
              </div>
            )}
          </div>
        ),
      },
      {
        key: 'styleNumber',
        header: 'Style Number',
        sortValue: (r) => r.styleNumber,
        render: (r) => (
          <div className="min-w-[110px] font-mono-tabular text-xs font-semibold text-[#1E293B] whitespace-nowrap">
            {r.styleNumber}
          </div>
        ),
      },
      {
        key: 'productType',
        header: 'Product Type',
        sortValue: (r) => r.productType,
        render: (r) => (
          <div className="min-w-[110px] text-xs font-medium text-[#334155] whitespace-nowrap">
            {r.productType}
          </div>
        ),
      },
      {
        key: 'productCode',
        header: 'Product Code',
        sortValue: (r) => r.productCode,
        render: (r) => (
          <div className="min-w-[125px]">
            <div className="font-mono-tabular font-semibold text-[#0F172A] text-xs whitespace-nowrap">
              {r.productCode}
            </div>
            {r.productCodeErp && r.productCodeErp !== r.productCode && (
              <div
                className="font-mono-tabular text-[10px] text-[#64748B] truncate max-w-[155px]"
                title={r.productCodeErp}
              >
                {r.productCodeErp}
              </div>
            )}
          </div>
        ),
      },
      {
        key: 'size',
        header: 'Size',
        sortValue: (r) => r.sizeMark,
        render: (r) => (
          <div className="min-w-[75px] whitespace-nowrap">
            <div className="font-mono-tabular text-xs font-semibold text-[#0F172A]">
              {r.sizeMark}
            </div>
            {r.dimensions && (
              <div className="font-mono-tabular text-[10px] text-[#64748B]">{r.dimensions}</div>
            )}
          </div>
        ),
      },
      {
        key: 'color',
        header: 'Colour',
        sortValue: (r) => r.color,
        render: (r) => (
          <div className="min-w-[85px] text-xs font-medium text-[#334155] whitespace-nowrap">
            {r.color}
          </div>
        ),
      },
      {
        key: 'ordered',
        header: 'Size Qty',
        align: 'right',
        sortValue: (r) => r.orderQty,
        render: (r) => (
          <div className="text-right font-mono-tabular">
            <div className="text-xs font-semibold text-[#0F172A]">{formatNumber(r.orderQty)}</div>
            <div className="text-[10px] text-[#64748B]">
              {r.poOrderedQty > 0 ? `PO ${formatNumber(r.poOrderedQty)}` : 'No PO'}
            </div>
          </div>
        ),
      },
      {
        key: 'model',
        header: 'Model',
        sortValue: (r) => r.model,
        render: (r) => (
          <div className="min-w-[115px] font-mono-tabular text-xs font-semibold text-[#0F172A] whitespace-nowrap">
            {r.model}
          </div>
        ),
      },
      {
        key: 'goodsReceivedDate',
        header: 'Goods Received Date',
        sortValue: (r) => r.lastReceiveDate || '',
        render: (r) => (
          <div className="min-w-[115px] font-mono-tabular text-xs whitespace-nowrap">
            {r.lastReceiveDate ? (
              <span className="font-medium text-[#065F46]">{formatDate(r.lastReceiveDate)}</span>
            ) : (
              <span className="text-[#94A3B8]">Not Received</span>
            )}
          </div>
        ),
      },
      {
        key: 'received',
        header: 'Received (GRN)',
        align: 'right',
        sortValue: (r) => r.acceptedQty,
        render: (r) => (
          <div className="text-right font-mono-tabular">
            <div className="text-xs font-semibold text-[#0F172A]">
              {formatNumber(r.acceptedQty)}
            </div>
            {r.pendingReceiptQty > 0 ? (
              <div className="text-[10px] font-medium text-[#D97706]">
                +{formatNumber(r.pendingReceiptQty)} due
              </div>
            ) : (
              <div className="text-[10px] text-[#64748B]">
                {formatDate(r.lastReceiveDate)}
              </div>
            )}
          </div>
        ),
      },
      {
        key: 'deliveryDate',
        header: 'Delivery Date',
        sortValue: (r) => r.lastDeliveryDate || '',
        render: (r) => (
          <div className="min-w-[105px] font-mono-tabular text-xs whitespace-nowrap">
            {r.lastDeliveryDate ? (
              <div>
                <div className="font-medium text-[#1D4ED8]">{formatDate(r.lastDeliveryDate)}</div>
                {r.lastDeliveryChallanNo && (
                  <div className="text-[10px] text-[#64748B]">{r.lastDeliveryChallanNo}</div>
                )}
              </div>
            ) : (
              <span className="text-[#94A3B8]">Pending</span>
            )}
          </div>
        ),
      },
      {
        key: 'delivered',
        header: 'Delivered',
        align: 'right',
        sortValue: (r) => r.deliveredQty,
        render: (r) => (
          <div className="text-right font-mono-tabular min-w-[92px]">
            <div className="text-xs font-semibold text-[#047857]">
              {formatNumber(r.deliveredQty)}
            </div>
            <div className="mt-1 flex items-center justify-end gap-1.5">
              <div className="w-12 h-1.5 rounded-full bg-[#E2E8F0] overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    r.deliveryPct >= 100
                      ? 'bg-[#059669]'
                      : r.deliveryPct > 0
                        ? 'bg-[#D97706]'
                        : 'bg-[#CBD5E1]'
                  }`}
                  style={{ width: `${r.deliveryPct}%` }}
                />
              </div>
              <span className="text-[10px] text-[#475569]">{r.deliveryPct}%</span>
            </div>
            {r.returnedQty > 0 && (
              <div className="text-[10px] text-[#DC2626]">Ret: {formatNumber(r.returnedQty)}</div>
            )}
          </div>
        ),
      },
      {
        key: 'inHand',
        header: 'Stock In Hand',
        align: 'right',
        sortValue: (r) => r.inHandStockQty,
        render: (r) => (
          <div className="text-right font-mono-tabular">
            <div
              className={`text-xs font-bold ${
                r.inHandStockQty > 0 ? 'text-[#059669]' : 'text-[#94A3B8]'
              }`}
            >
              {formatNumber(r.inHandStockQty)}
            </div>
            <div className="text-[10px] text-[#64748B]">
              {r.reservedQty > 0
                ? `Free ${formatNumber(r.freeAvailableQty)}`
                : r.inHandStockQty > 0
                  ? formatCurrencyUsd(r.stockValueUsd)
                  : 'Zero stock'}
            </div>
          </div>
        ),
      },
      {
        key: 'undelivered',
        header: 'Not Delivered',
        align: 'right',
        sortValue: (r) => r.undeliveredBalanceQty,
        render: (r) => (
          <div className="text-right font-mono-tabular">
            <div
              className={`text-xs font-bold ${
                r.undeliveredBalanceQty === 0
                  ? 'text-[#64748B]'
                  : r.shortageQty > 0
                    ? 'text-[#DC2626]'
                    : 'text-[#1D4ED8]'
              }`}
            >
              {formatNumber(r.undeliveredBalanceQty)}
            </div>
            {r.undeliveredBalanceQty > 0 ? (
              <div className="text-[10px]">
                {r.shortageQty > 0 ? (
                  <span className="font-semibold text-[#DC2626]">
                    Short {formatNumber(r.shortageQty)}
                  </span>
                ) : (
                  <span className="font-medium text-[#059669]">Covered in hand</span>
                )}
              </div>
            ) : (
              <div className="text-[10px] text-[#059669]">Done</div>
            )}
          </div>
        ),
      },
      {
        key: 'deliveryState',
        header: 'Delivery Status',
        sortValue: (r) => r.deliveryState,
        render: (r) => (
          <div className="space-y-0.5">
            <StatusBadge label={r.deliveryState} tone={getDeliveryStateTone(r.deliveryState)} />
            {r.isOverdue && (
              <div className="text-[10px] font-semibold text-[#DC2626] flex items-center gap-1">
                <Clock className="h-3 w-3" />
                Overdue ({formatDate(r.estCompletionDate)})
              </div>
            )}
          </div>
        ),
      },
      {
        key: 'decision',
        header: 'Decision / Action',
        sortValue: (r) => r.decisionStatus,
        render: (r) => (
          <div className="flex items-center justify-between gap-2">
            <StatusBadge label={r.decisionStatus} tone={getDecisionTone(r.decisionStatus)} />
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setSelectedProductSku(null);
                setSelectedOrderRow(r);
              }}
              className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-medium text-[#334155] hover:border-[#9E1B32] hover:text-[#9E1B32] transition-colors whitespace-nowrap"
              title="View full stock & delivery breakdown"
            >
              <Eye className="h-3 w-3" />
              <span>Details</span>
            </button>
          </div>
        ),
      },
    ],
    []
  );

  // Product-Wise Consolidated Table Columns
  const productColumns = useMemo<DataColumn<ConsolidatedProductRow>[]>(
    () => [
      {
        key: 'orderDate',
        header: 'Order Date',
        sortValue: (r) => r.lastPiDate || '',
        render: (r) => (
          <div className="min-w-[92px] font-mono-tabular text-xs font-medium text-[#0F172A] whitespace-nowrap">
            {formatDate(r.lastPiDate)}
          </div>
        ),
      },
      {
        key: 'buyer',
        header: 'Buyer',
        sortValue: (r) => r.retailers.join(', '),
        render: (r) => (
          <div
            className="min-w-[105px] text-xs font-semibold text-[#0F172A] truncate max-w-[155px]"
            title={r.retailers.join(', ') || '—'}
          >
            {r.retailers.join(', ') || '—'}
          </div>
        ),
      },
      {
        key: 'piNumbers',
        header: 'PI Number',
        sortValue: (r) => r.piNumbers.join(', '),
        render: (r) => (
          <div
            className="min-w-[115px] font-mono-tabular text-xs font-semibold text-[#0F172A] truncate max-w-[165px]"
            title={r.piNumbers.join(', ') || '—'}
          >
            {r.piNumbers.length > 0 ? r.piNumbers.join(', ') : '—'}
          </div>
        ),
      },
      {
        key: 'poNumbers',
        header: 'PO Number',
        sortValue: (r) => r.poNumbers.join(', '),
        render: (r) => (
          <div
            className="min-w-[115px] font-mono-tabular text-xs truncate max-w-[165px]"
            title={r.poNumbers.join(', ') || 'No PO Yet'}
          >
            {r.poNumbers.length > 0 ? (
              <span className="font-semibold text-[#334155]">{r.poNumbers.join(', ')}</span>
            ) : (
              <span className="font-semibold text-[#DC2626]">No PO Yet</span>
            )}
          </div>
        ),
      },
      {
        key: 'customer',
        header: 'Customer',
        sortValue: (r) => r.customers.join(', '),
        render: (r) => (
          <div
            className="min-w-[140px] text-xs font-medium text-[#0F172A] truncate max-w-[180px]"
            title={r.customers.join(', ') || '—'}
          >
            {r.customers.join(', ') || '—'}
          </div>
        ),
      },
      {
        key: 'styleNumber',
        header: 'Style Number',
        sortValue: (r) => r.styleNumbers.join(', '),
        render: (r) => (
          <div
            className="min-w-[115px] font-mono-tabular text-xs font-semibold text-[#1E293B] truncate max-w-[160px]"
            title={r.styleNumbers.join(', ') || '—'}
          >
            {r.styleNumbers.length > 0 ? r.styleNumbers.join(', ') : '—'}
          </div>
        ),
      },
      {
        key: 'productType',
        header: 'Product Type',
        sortValue: (r) => r.productType,
        render: (r) => (
          <div className="min-w-[110px] text-xs font-medium text-[#334155] whitespace-nowrap">
            {r.productType}
          </div>
        ),
      },
      {
        key: 'productCode',
        header: 'Product Code',
        sortValue: (r) => r.productCode,
        render: (r) => (
          <div className="min-w-[125px]">
            <div className="font-mono-tabular font-semibold text-[#0F172A] text-xs whitespace-nowrap">
              {r.productCode}
            </div>
            {r.productCodeErp && r.productCodeErp !== r.productCode && (
              <div
                className="font-mono-tabular text-[10px] text-[#64748B] truncate max-w-[155px]"
                title={r.productCodeErp}
              >
                {r.productCodeErp}
              </div>
            )}
          </div>
        ),
      },
      {
        key: 'size',
        header: 'Size',
        sortValue: (r) => r.sizeMark,
        render: (r) => (
          <div className="min-w-[75px] whitespace-nowrap">
            <div className="font-mono-tabular text-xs font-semibold text-[#0F172A]">
              {r.sizeMark}
            </div>
            {r.dimensions && (
              <div className="font-mono-tabular text-[10px] text-[#64748B]">{r.dimensions}</div>
            )}
          </div>
        ),
      },
      {
        key: 'color',
        header: 'Colour',
        sortValue: (r) => r.color,
        render: (r) => (
          <div className="min-w-[85px] text-xs font-medium text-[#334155] whitespace-nowrap">
            {r.color}
          </div>
        ),
      },
      {
        key: 'ordered',
        header: 'Size Qty',
        align: 'right',
        sortValue: (r) => r.orderQty,
        render: (r) => (
          <div className="text-right font-mono-tabular">
            <div className="text-xs font-semibold text-[#0F172A]">{formatNumber(r.orderQty)}</div>
            <div className="text-[10px] text-[#64748B]">
              GRN {formatNumber(r.acceptedQty)}
            </div>
          </div>
        ),
      },
      {
        key: 'model',
        header: 'Model',
        sortValue: (r) => r.model,
        render: (r) => (
          <div className="min-w-[115px] font-mono-tabular text-xs font-semibold text-[#0F172A] whitespace-nowrap">
            {r.model}
          </div>
        ),
      },
      {
        key: 'goodsReceivedDate',
        header: 'Goods Received Date',
        sortValue: (r) => r.lastReceiveDate || '',
        render: (r) => (
          <div className="min-w-[115px] font-mono-tabular text-xs whitespace-nowrap">
            {r.lastReceiveDate ? (
              <span className="font-medium text-[#065F46]">{formatDate(r.lastReceiveDate)}</span>
            ) : (
              <span className="text-[#94A3B8]">Not Received</span>
            )}
          </div>
        ),
      },
      {
        key: 'deliveryDate',
        header: 'Delivery Date',
        sortValue: (r) => r.lastDeliveryDate || '',
        render: (r) => (
          <div className="min-w-[105px] font-mono-tabular text-xs whitespace-nowrap">
            {r.lastDeliveryDate ? (
              <span className="font-medium text-[#1D4ED8]">{formatDate(r.lastDeliveryDate)}</span>
            ) : (
              <span className="text-[#94A3B8]">Pending</span>
            )}
          </div>
        ),
      },
      {
        key: 'delivered',
        header: 'Total Delivered',
        align: 'right',
        sortValue: (r) => r.deliveredQty,
        render: (r) => (
          <div className="text-right font-mono-tabular min-w-[92px]">
            <div className="text-xs font-semibold text-[#047857]">
              {formatNumber(r.deliveredQty)}
            </div>
            <div className="mt-1 flex items-center justify-end gap-1.5">
              <div className="w-12 h-1.5 rounded-full bg-[#E2E8F0] overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    r.deliveryPct >= 100
                      ? 'bg-[#059669]'
                      : r.deliveryPct > 0
                        ? 'bg-[#D97706]'
                        : 'bg-[#CBD5E1]'
                  }`}
                  style={{ width: `${r.deliveryPct}%` }}
                />
              </div>
              <span className="text-[10px] text-[#475569]">{r.deliveryPct}%</span>
            </div>
          </div>
        ),
      },
      {
        key: 'inHand',
        header: 'Total In Hand',
        align: 'right',
        sortValue: (r) => r.inHandStockQty,
        render: (r) => (
          <div className="text-right font-mono-tabular">
            <div
              className={`text-xs font-bold ${
                r.inHandStockQty > 0 ? 'text-[#059669]' : 'text-[#94A3B8]'
              }`}
            >
              {formatNumber(r.inHandStockQty)}
            </div>
            <div className="text-[10px] text-[#64748B]">
              {r.inHandStockQty > 0 ? formatCurrencyUsd(r.stockValueUsd) : 'Out of stock'}
            </div>
          </div>
        ),
      },
      {
        key: 'undelivered',
        header: 'Not Delivered',
        align: 'right',
        sortValue: (r) => r.undeliveredBalanceQty,
        render: (r) => (
          <div className="text-right font-mono-tabular">
            <div
              className={`text-xs font-bold ${
                r.undeliveredBalanceQty === 0
                  ? 'text-[#64748B]'
                  : r.shortageQty > 0
                    ? 'text-[#DC2626]'
                    : 'text-[#1D4ED8]'
              }`}
            >
              {formatNumber(r.undeliveredBalanceQty)}
            </div>
            {r.shortageQty > 0 ? (
              <div className="text-[10px] font-semibold text-[#DC2626]">
                Short {formatNumber(r.shortageQty)}
              </div>
            ) : r.readyToDispatchQty > 0 ? (
              <div className="text-[10px] font-medium text-[#059669]">
                Ready {formatNumber(r.readyToDispatchQty)}
              </div>
            ) : (
              <div className="text-[10px] text-[#64748B]">—</div>
            )}
          </div>
        ),
      },
      {
        key: 'pendingGrn',
        header: 'Supplier Due',
        align: 'right',
        sortValue: (r) => r.pendingReceiptQty,
        render: (r) => (
          <span
            className={`font-mono-tabular text-xs font-semibold ${
              r.pendingReceiptQty > 0 ? 'text-[#D97706]' : 'text-[#94A3B8]'
            }`}
          >
            {formatNumber(r.pendingReceiptQty)}
          </span>
        ),
      },
      {
        key: 'decision',
        header: 'Decision / Action',
        sortValue: (r) => r.decisionStatus,
        render: (r) => (
          <div className="flex items-center justify-between gap-2">
            <StatusBadge label={r.decisionStatus} tone={getDecisionTone(r.decisionStatus)} />
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setSelectedOrderRow(null);
                setSelectedProductSku(r.key);
              }}
              className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-medium text-[#334155] hover:border-[#9E1B32] hover:text-[#9E1B32] transition-colors whitespace-nowrap"
            >
              <Eye className="h-3 w-3" />
              <span>Details</span>
            </button>
          </div>
        ),
      },
    ],
    []
  );

  const decisionTabs: Array<{
    id: DecisionFilterTab;
    label: string;
    count: number;
    tone: 'neutral' | 'emerald' | 'indigo' | 'amber' | 'rose';
  }> = [
    { id: 'all', label: 'All Stock', count: tabCounts.all, tone: 'neutral' },
    { id: 'in-hand', label: 'In Hand (Balance)', count: tabCounts['in-hand'], tone: 'emerald' },
    {
      id: 'ready-dispatch',
      label: 'Ready to Dispatch',
      count: tabCounts['ready-dispatch'],
      tone: 'indigo',
    },
    {
      id: 'not-delivered',
      label: 'Not Delivered',
      count: tabCounts['not-delivered'],
      tone: 'rose',
    },
    {
      id: 'partial-delivered',
      label: 'Partial Delivered',
      count: tabCounts['partial-delivered'],
      tone: 'amber',
    },
    {
      id: 'fully-delivered',
      label: 'Fully Delivered',
      count: tabCounts['fully-delivered'],
      tone: 'emerald',
    },
    {
      id: 'shortage',
      label: 'Shortage / Action',
      count: tabCounts.shortage,
      tone: 'rose',
    },
  ];

  const getTabClasses = (
    tab: (typeof decisionTabs)[number],
    isActive: boolean
  ): string => {
    if (isActive) {
      if (tab.tone === 'rose') return 'bg-[#DC2626] text-white border-[#DC2626]';
      if (tab.tone === 'emerald') return 'bg-[#059669] text-white border-[#059669]';
      if (tab.tone === 'indigo') return 'bg-[#1D4ED8] text-white border-[#1D4ED8]';
      if (tab.tone === 'amber') return 'bg-[#D97706] text-white border-[#D97706]';
      return 'bg-[#0F172A] text-white border-[#0F172A]';
    }
    return 'bg-white text-[#334155] border-[#CBD5E1] hover:border-[#64748B] hover:bg-[#F8FAFC]';
  };

  return (
    <div className="space-y-3 min-w-0">
      {/* Page Header & Action Bar */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between bg-white border border-[#E2E8F0] rounded-xl px-3.5 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Boxes className="h-4.5 w-4.5 text-[#9E1B32] shrink-0" />
            <h1 className="text-sm sm:text-base font-bold text-[#0F172A] tracking-tight truncate">
              Stock Report &amp; Delivery Decision Console
            </h1>
          </div>
          <p className="text-[11px] sm:text-xs text-[#64748B] mt-0.5">
            Live position of products in hand, remaining stock balance, delivered volume, undelivered orders, and supplier pipeline.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0 no-print">
          {/* View Mode Segmented Switch */}
          <div className="inline-flex rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('order-wise')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'order-wise'
                  ? 'bg-[#0F172A] text-white'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              By PI &amp; Order
            </button>
            <button
              type="button"
              onClick={() => setViewMode('product-wise')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'product-wise'
                  ? 'bg-[#0F172A] text-white'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              By Product SKU
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#F8FAFC] transition-colors whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>CSV</span>
          </button>

          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#059669] bg-[#059669] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#047857] transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span>Excel</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#F8FAFC] transition-colors whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print</span>
          </button>
        </div>
      </div>

      {/* 4 Executive Decision KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
        {/* Card 1: Stock In Hand */}
        <div className="bg-white border border-[#E2E8F0] border-l-4 border-l-[#059669] rounded-xl p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#475569]">
              Products In Hand (Balance)
            </span>
            <PackageCheck className="h-4 w-4 text-[#059669] shrink-0" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-xl sm:text-2xl font-bold text-[#0F172A] font-mono-tabular">
              {formatNumber(kpis.totalInHand)}
            </span>
            <span className="text-xs font-medium text-[#64748B]">PCS</span>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 text-[11px] text-[#475569] font-mono-tabular">
            <span>{kpis.inHandSkuCount} SKUs in store</span>
            <span className="font-semibold text-[#059669]">
              {formatCurrencyUsd(kpis.totalStockValueUsd)}
            </span>
          </div>
          <div className="mt-0.5 flex items-center justify-between text-[10px] text-[#64748B] font-mono-tabular">
            <span>Free: {formatNumber(kpis.totalFreeAvailable)}</span>
            <span>{formatCurrencyBdt(kpis.totalStockValueBdt)}</span>
          </div>
        </div>

        {/* Card 2: Delivered Volume */}
        <div className="bg-white border border-[#E2E8F0] border-l-4 border-l-[#1D4ED8] rounded-xl p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#475569]">
              Delivered Volume
            </span>
            <Truck className="h-4 w-4 text-[#1D4ED8] shrink-0" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-xl sm:text-2xl font-bold text-[#0F172A] font-mono-tabular">
              {formatNumber(kpis.totalDelivered)}
            </span>
            <span className="text-xs font-medium text-[#64748B]">
              / {formatNumber(kpis.totalOrdered)} PCS
            </span>
          </div>
          <div className="mt-1.5 flex items-center gap-2">
            <div className="flex-1 h-1.5 rounded-full bg-[#E2E8F0] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#1D4ED8]"
                style={{ width: `${kpis.overallDeliveryPct}%` }}
              />
            </div>
            <span className="text-[11px] font-bold text-[#1D4ED8] font-mono-tabular">
              {kpis.overallDeliveryPct}%
            </span>
          </div>
          <div className="mt-1 flex items-center justify-between text-[10px] text-[#64748B] font-mono-tabular">
            <span>Full: {kpis.fullyDeliveredCount}</span>
            <span>Partial: {kpis.partialDeliveredCount}</span>
          </div>
        </div>

        {/* Card 3: Not Delivered / Pending Dispatch */}
        <div className="bg-white border border-[#E2E8F0] border-l-4 border-l-[#D97706] rounded-xl p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#475569]">
              Not Delivered (Pending)
            </span>
            <ClipboardList className="h-4 w-4 text-[#D97706] shrink-0" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-xl sm:text-2xl font-bold text-[#0F172A] font-mono-tabular">
              {formatNumber(kpis.totalUndelivered)}
            </span>
            <span className="text-xs font-medium text-[#64748B]">PCS left</span>
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono-tabular">
            <span className="text-[#059669] font-semibold">
              Ready now: {formatNumber(kpis.totalReadyNow)}
            </span>
            <span className="text-[#DC2626] font-semibold">
              Short: {formatNumber(kpis.totalShortage)}
            </span>
          </div>
          <div className="mt-0.5 text-[10px] text-[#64748B] font-mono-tabular">
            {kpis.notDeliveredCount} lines with 0% delivered so far
          </div>
        </div>

        {/* Card 4: Supplier Pipeline & Alerts */}
        <div className="bg-white border border-[#E2E8F0] border-l-4 border-l-[#DC2626] rounded-xl p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#475569]">
              Pending GRN &amp; Shortage
            </span>
            <AlertTriangle className="h-4 w-4 text-[#DC2626] shrink-0" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-xl sm:text-2xl font-bold text-[#0F172A] font-mono-tabular">
              {formatNumber(kpis.totalPendingGrn)}
            </span>
            <span className="text-xs font-medium text-[#64748B]">PCS due in</span>
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono-tabular">
            <span
              className={
                kpis.shortageLinesCount > 0 ? 'font-semibold text-[#DC2626]' : 'text-[#059669]'
              }
            >
              {kpis.shortageLinesCount} shortage line(s)
            </span>
            <span
              className={
                kpis.overdueLinesCount > 0 ? 'font-semibold text-[#DC2626]' : 'text-[#64748B]'
              }
            >
              {kpis.overdueLinesCount} overdue
            </span>
          </div>
          <div className="mt-0.5 text-[10px] text-[#64748B]">
            Ordered on PO but not yet received via GRN
          </div>
        </div>
      </div>

      {/* Decision Filter Tabs + Dropdown Scope Filters */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-3 space-y-2.5 no-print">
        <div className="flex flex-wrap items-center gap-1.5">
          {decisionTabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${getTabClasses(
                  tab,
                  isActive
                )}`}
              >
                <span>{tab.label}</span>
                <span
                  className={`font-mono-tabular text-[11px] px-1.5 py-0.2 rounded ${
                    isActive ? 'bg-white/20 text-white' : 'bg-[#F1F5F9] text-[#475569]'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 items-end pt-1 border-t border-[#F1F5F9]">
          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wide text-[#64748B] mb-0.5">
              Product Type
            </label>
            <select
              value={productTypeFilter}
              onChange={(e) => setProductTypeFilter(e.target.value)}
              className={`w-full ${FILTER_CONTROL_CLS}`}
            >
              <option value="ALL">All Types ({filterOptions.productTypes.length})</option>
              {filterOptions.productTypes.map((pt) => (
                <option key={pt} value={pt}>
                  {pt}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wide text-[#64748B] mb-0.5">
              Customer
            </label>
            <select
              value={customerFilter}
              onChange={(e) => setCustomerFilter(e.target.value)}
              className={`w-full ${FILTER_CONTROL_CLS}`}
            >
              <option value="ALL">All Customers ({filterOptions.customers.length})</option>
              {filterOptions.customers.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wide text-[#64748B] mb-0.5">
              Retailer / Buyer
            </label>
            <select
              value={retailerFilter}
              onChange={(e) => setRetailerFilter(e.target.value)}
              className={`w-full ${FILTER_CONTROL_CLS}`}
            >
              <option value="ALL">All Retailers ({filterOptions.retailers.length})</option>
              {filterOptions.retailers.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wide text-[#64748B] mb-0.5">
              Warehouse / Store
            </label>
            <select
              value={warehouseFilter}
              onChange={(e) => setWarehouseFilter(e.target.value)}
              className={`w-full ${FILTER_CONTROL_CLS}`}
            >
              <option value="ALL">All Warehouses ({filterOptions.warehouses.length})</option>
              {filterOptions.warehouses.map((w) => (
                <option key={w} value={w}>
                  {w}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wide text-[#64748B] mb-0.5">
              Supplier
            </label>
            <select
              value={supplierFilter}
              onChange={(e) => setSupplierFilter(e.target.value)}
              className={`w-full ${FILTER_CONTROL_CLS}`}
            >
              <option value="ALL">All Suppliers ({filterOptions.suppliers.length})</option>
              {filterOptions.suppliers.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-end gap-2">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 h-10 sm:h-8 px-3 rounded border border-[#CBD5E1] bg-white text-xs font-semibold text-[#475569] hover:text-[#0F172A] hover:bg-[#F8FAFC] transition-colors whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset Filters</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Stock & Delivery Decision Table */}
      <MintSection
        stepNumber="10.1"
        title={
          viewMode === 'order-wise'
            ? 'Stock Balance & Delivery Register (By PI & Order)'
            : 'Consolidated Product Stock Position (By Product SKU)'
        }
        subtitle={
          viewMode === 'order-wise'
            ? 'Click any row to inspect GRN receipts, delivery challans, stock movements, and take dispatch/procurement action.'
            : 'Aggregated total stock in hand, delivered volume, and undelivered balance per product across all PIs.'
        }
        compact
      >
        {viewMode === 'order-wise' ? (
          <DataTable
            tableId="stock-report-order-wise-v5"
            data={filteredOrderRows}
            columns={orderColumns}
            rowKey={(r) => r.key}
            compact
            defaultSortKey="inHand"
            defaultSortDir="desc"
            searchPlaceholder="Search order date, buyer, PI no, PO no, customer, style, product type, code, size, colour..."
            searchFilter={(r, q) =>
              r.model.toLowerCase().includes(q) ||
              r.productType.toLowerCase().includes(q) ||
              r.productCode.toLowerCase().includes(q) ||
              r.productCodeErp.toLowerCase().includes(q) ||
              r.styleNumber.toLowerCase().includes(q) ||
              r.description.toLowerCase().includes(q) ||
              r.piNumber.toLowerCase().includes(q) ||
              formatDate(r.piDate, '').toLowerCase().includes(q) ||
              r.piDate.toLowerCase().includes(q) ||
              formatDate(r.lastReceiveDate, '').toLowerCase().includes(q) ||
              r.lastReceiveDate.toLowerCase().includes(q) ||
              formatDate(r.lastDeliveryDate, '').toLowerCase().includes(q) ||
              r.lastDeliveryDate.toLowerCase().includes(q) ||
              r.poNumber.toLowerCase().includes(q) ||
              r.customerName.toLowerCase().includes(q) ||
              r.retailer.toLowerCase().includes(q) ||
              r.supplierName.toLowerCase().includes(q) ||
              r.color.toLowerCase().includes(q) ||
              r.sizeMark.toLowerCase().includes(q) ||
              r.dimensions.toLowerCase().includes(q)
            }
            onRowClick={(row) => {
              setSelectedProductSku(null);
              setSelectedOrderRow(row);
            }}
            emptyTitle="No stock records match the selected view"
            emptyDescription="Adjust filters or receive goods in Goods Inventory / create Customer PIs to populate stock tracking."
            emptyAction={
              hasActiveFilters ? (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1E293B]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Clear Filters
                </button>
              ) : onNavigate ? (
                <button
                  type="button"
                  onClick={() => onNavigate('goods-inventory')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#9E1B32] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#7F1528]"
                >
                  <PackageCheck className="h-3.5 w-3.5" />
                  Go to Goods Inventory
                </button>
              ) : undefined
            }
          />
        ) : (
          <DataTable
            tableId="stock-report-product-wise-v5"
            data={filteredProductRows}
            columns={productColumns}
            rowKey={(r) => r.key}
            compact
            defaultSortKey="inHand"
            defaultSortDir="desc"
            searchPlaceholder="Search order date, buyer, PI no, PO no, customer, style, product type, code, size, colour..."
            searchFilter={(r, q) =>
              r.model.toLowerCase().includes(q) ||
              r.productType.toLowerCase().includes(q) ||
              r.productCode.toLowerCase().includes(q) ||
              r.productCodeErp.toLowerCase().includes(q) ||
              r.styleNumbers.some((x) => x.toLowerCase().includes(q)) ||
              r.piNumbers.some((x) => x.toLowerCase().includes(q)) ||
              r.poNumbers.some((x) => x.toLowerCase().includes(q)) ||
              formatDate(r.lastPiDate, '').toLowerCase().includes(q) ||
              r.lastPiDate.toLowerCase().includes(q) ||
              formatDate(r.lastReceiveDate, '').toLowerCase().includes(q) ||
              r.lastReceiveDate.toLowerCase().includes(q) ||
              formatDate(r.lastDeliveryDate, '').toLowerCase().includes(q) ||
              r.lastDeliveryDate.toLowerCase().includes(q) ||
              r.description.toLowerCase().includes(q) ||
              r.retailers.some((x) => x.toLowerCase().includes(q)) ||
              r.customers.some((x) => x.toLowerCase().includes(q)) ||
              r.color.toLowerCase().includes(q) ||
              r.sizeMark.toLowerCase().includes(q) ||
              r.dimensions.toLowerCase().includes(q)
            }
            onRowClick={(row) => {
              setSelectedOrderRow(null);
              setSelectedProductSku(row.key);
            }}
            emptyTitle="No consolidated products match the selected filter"
            emptyDescription="Switch tabs or clear active filters to view all products."
            emptyAction={
              hasActiveFilters ? (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1E293B]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Clear Filters
                </button>
              ) : undefined
            }
          />
        )}
      </MintSection>

      {/* Customer & Warehouse Decision Summary Breakdown */}
      <MintSection
        stepNumber="10.2"
        title="Management Breakdown — Customer Delivery Status & Warehouse Stock Value"
        subtitle="Compare undelivered commitments per customer against available stock in each warehouse."
        compact
        rightSlot={
          <div className="inline-flex rounded-md border border-[#A7F3D0] bg-white p-0.5 no-print">
            <button
              type="button"
              onClick={() => setSummaryTab('customer')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded transition-colors ${
                summaryTab === 'customer'
                  ? 'bg-[#065F46] text-white'
                  : 'text-[#065F46] hover:bg-[#ECFDF5]'
              }`}
            >
              <Layers className="h-3 w-3" />
              <span>By Customer ({customerSummary.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSummaryTab('warehouse')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded transition-colors ${
                summaryTab === 'warehouse'
                  ? 'bg-[#065F46] text-white'
                  : 'text-[#065F46] hover:bg-[#ECFDF5]'
              }`}
            >
              <Warehouse className="h-3 w-3" />
              <span>By Warehouse ({warehouseSummary.length})</span>
            </button>
          </div>
        }
      >
        <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            {summaryTab === 'customer' ? (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
                    <th className="py-2 px-3">Customer / Retailer</th>
                    <th className="py-2 px-3 text-right">Ordered</th>
                    <th className="py-2 px-3 text-right">Delivered</th>
                    <th className="py-2 px-3 text-right">In Hand</th>
                    <th className="py-2 px-3 text-right">Not Delivered</th>
                    <th className="py-2 px-3 text-right">Ready Now</th>
                    <th className="py-2 px-3 text-right">Shortage</th>
                    <th className="py-2 px-3 text-right">Fulfillment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9] text-xs">
                  {customerSummary.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-6 text-center text-[#64748B]">
                        No customer stock data available for the current filter.
                      </td>
                    </tr>
                  ) : (
                    customerSummary.map((c) => (
                      <tr key={c.customerName} className="hover:bg-[#F8FAFC]">
                        <td className="py-2 px-3">
                          <div className="font-semibold text-[#0F172A]">{c.customerName}</div>
                          <div className="text-[10px] text-[#64748B]">
                            {c.retailerList} · {c.lineCount} line(s)
                          </div>
                        </td>
                        <td className="py-2 px-3 text-right font-mono-tabular text-[#0F172A]">
                          {formatNumber(c.orderQty)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-tabular font-semibold text-[#047857]">
                          {formatNumber(c.deliveredQty)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-tabular font-bold text-[#059669]">
                          {formatNumber(c.inHandStockQty)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-tabular font-semibold text-[#1D4ED8]">
                          {formatNumber(c.undeliveredBalanceQty)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-tabular text-[#059669]">
                          {formatNumber(c.readyToDispatchQty)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-tabular">
                          <span
                            className={
                              c.shortageQty > 0
                                ? 'font-bold text-[#DC2626]'
                                : 'text-[#94A3B8]'
                            }
                          >
                            {formatNumber(c.shortageQty)}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right font-mono-tabular font-semibold text-[#334155]">
                          {c.deliveryPct}%
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
                    <th className="py-2 px-3">Warehouse / Store</th>
                    <th className="py-2 px-3 text-right">Active SKUs</th>
                    <th className="py-2 px-3 text-right">GRN Accepted</th>
                    <th className="py-2 px-3 text-right">Delivered</th>
                    <th className="py-2 px-3 text-right">In-Hand Balance</th>
                    <th className="py-2 px-3 text-right">Free Available</th>
                    <th className="py-2 px-3 text-right">Supplier Due</th>
                    <th className="py-2 px-3 text-right">Stock Value (USD / BDT)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9] text-xs">
                  {warehouseSummary.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-6 text-center text-[#64748B]">
                        No warehouse data available for the current filter.
                      </td>
                    </tr>
                  ) : (
                    warehouseSummary.map((w) => (
                      <tr key={w.warehouseName} className="hover:bg-[#F8FAFC]">
                        <td className="py-2 px-3 font-semibold text-[#0F172A]">
                          {w.warehouseName}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-tabular text-[#334155]">
                          {w.activeSkuCount}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-tabular text-[#0F172A]">
                          {formatNumber(w.acceptedQty)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-tabular text-[#047857]">
                          {formatNumber(w.deliveredQty)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-tabular font-bold text-[#059669]">
                          {formatNumber(w.inHandStockQty)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-tabular text-[#334155]">
                          {formatNumber(w.freeAvailableQty)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-tabular text-[#D97706]">
                          {formatNumber(w.pendingReceiptQty)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-tabular">
                          <div className="font-semibold text-[#0F172A]">
                            {formatCurrencyUsd(w.stockValueUsd)}
                          </div>
                          <div className="text-[10px] text-[#64748B]">
                            {formatCurrencyBdt(w.stockValueBdt)}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </MintSection>

      {/* Stock & Delivery Drill-Down Modal */}
      <Modal
        open={Boolean(drilldownData)}
        onClose={() => {
          setSelectedOrderRow(null);
          setSelectedProductSku(null);
        }}
        maxWidthClass="max-w-5xl"
        title={
          drilldownData
            ? `${drilldownData.targetSku}${drilldownData.targetPi ? ` · ${drilldownData.targetPi}` : ' · All Linked Orders'}`
            : 'Stock Details'
        }
        subtitle={
          drilldownData?.primary
            ? `${drilldownData.primary.description} · ${drilldownData.primary.retailer}${
                drilldownData.targetPi ? ` · Customer: ${drilldownData.primary.customerName}` : ''
              }`
            : undefined
        }
        headerActions={
          onNavigate && drilldownData ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {drilldownData.totals.readyToDispatchQty > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedOrderRow(null);
                    setSelectedProductSku(null);
                    onNavigate('delivery-challan');
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#1D4ED8] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1E40AF] whitespace-nowrap"
                >
                  <Truck className="h-3.5 w-3.5" />
                  <span>Dispatch Now</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              )}
              {drilldownData.totals.pendingReceiptQty > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedOrderRow(null);
                    setSelectedProductSku(null);
                    onNavigate('goods-inventory');
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#059669] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#047857] whitespace-nowrap"
                >
                  <PackageCheck className="h-3.5 w-3.5" />
                  <span>Receive GRN</span>
                </button>
              )}
              {drilldownData.totals.shortageQty > 0 &&
                drilldownData.totals.pendingReceiptQty === 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedOrderRow(null);
                      setSelectedProductSku(null);
                      onNavigate('po-issue');
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#9E1B32] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#7F1528] whitespace-nowrap"
                  >
                    <Package className="h-3.5 w-3.5" />
                    <span>Issue PO</span>
                  </button>
                )}
            </div>
          ) : undefined
        }
      >
        {drilldownData && (
          <div className="space-y-4">
            {/* Product Identity Attributes Strip */}
            {drilldownData.primary && (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 border border-[#E2E8F0] rounded-lg p-2.5 bg-white">
                <div>
                  <div className="text-[10px] font-semibold uppercase text-[#64748B]">
                    Order Date
                  </div>
                  <div className="text-xs font-bold font-mono-tabular text-[#0F172A] mt-0.5">
                    {formatDate(drilldownData.primary.piDate)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase text-[#64748B]">Buyer</div>
                  <div className="text-xs font-semibold text-[#0F172A] mt-0.5 truncate">
                    {drilldownData.primary.retailer || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase text-[#64748B]">
                    PI Number
                  </div>
                  <div className="text-xs font-bold font-mono-tabular text-[#0F172A] mt-0.5 truncate">
                    {Array.from(
                      new Set(drilldownData.matchingOrders.map((m) => m.piNumber).filter(Boolean))
                    ).join(', ') || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase text-[#64748B]">
                    PO Number
                  </div>
                  <div className="text-xs font-bold font-mono-tabular text-[#0F172A] mt-0.5 truncate">
                    {Array.from(
                      new Set(
                        drilldownData.matchingOrders
                          .map((m) => m.poNumber)
                          .filter((po) => po && po !== 'No PO Yet')
                      )
                    ).join(', ') || 'No PO Yet'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase text-[#64748B]">Customer</div>
                  <div className="text-xs font-semibold text-[#0F172A] mt-0.5 truncate">
                    {drilldownData.primary.customerName || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase text-[#64748B]">
                    Style Number
                  </div>
                  <div className="text-xs font-bold font-mono-tabular text-[#0F172A] mt-0.5 truncate">
                    {Array.from(
                      new Set(
                        drilldownData.matchingOrders
                          .map((m) => m.styleNumber)
                          .filter((s) => s && s !== '—')
                      )
                    ).join(', ') || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase text-[#64748B]">
                    Product Type
                  </div>
                  <div className="text-xs font-semibold text-[#0F172A] mt-0.5 truncate">
                    {drilldownData.primary.productType}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase text-[#64748B]">
                    Product Code
                  </div>
                  <div className="text-xs font-bold font-mono-tabular text-[#0F172A] mt-0.5 truncate">
                    {drilldownData.primary.productCode}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase text-[#64748B]">Size</div>
                  <div className="text-xs font-bold font-mono-tabular text-[#0F172A] mt-0.5">
                    {drilldownData.primary.sizeMark}
                    {drilldownData.primary.dimensions
                      ? ` (${drilldownData.primary.dimensions})`
                      : ''}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase text-[#64748B]">Colour</div>
                  <div className="text-xs font-semibold text-[#0F172A] mt-0.5 truncate">
                    {drilldownData.primary.color}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase text-[#64748B]">
                    Goods Received Date
                  </div>
                  <div className="text-xs font-bold font-mono-tabular text-[#065F46] mt-0.5">
                    {formatDate(
                      drilldownData.grnReceipts[0]?.receiveDate ||
                        drilldownData.primary.lastReceiveDate,
                      'Not Received'
                    )}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase text-[#64748B]">
                    Delivery Date
                  </div>
                  <div className="text-xs font-bold font-mono-tabular text-[#1D4ED8] mt-0.5">
                    {formatDate(
                      drilldownData.deliveryHistory[0]?.deliveryDate ||
                        drilldownData.primary.lastDeliveryDate,
                      'Pending'
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Quantity Reconciliation Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
              <div className="border border-[#E2E8F0] rounded-lg p-2.5 bg-[#F8FAFC]">
                <div className="text-[10px] font-semibold uppercase text-[#64748B]">Ordered</div>
                <div className="text-base font-bold font-mono-tabular text-[#0F172A] mt-0.5">
                  {formatNumber(drilldownData.totals.orderQty)}
                </div>
                <div className="text-[10px] text-[#64748B] font-mono-tabular">
                  PO: {formatNumber(drilldownData.totals.poOrderedQty)}
                </div>
              </div>

              <div className="border border-[#E2E8F0] rounded-lg p-2.5 bg-[#F8FAFC]">
                <div className="text-[10px] font-semibold uppercase text-[#64748B]">
                  GRN Accepted
                </div>
                <div className="text-base font-bold font-mono-tabular text-[#0F172A] mt-0.5">
                  {formatNumber(drilldownData.totals.acceptedQty)}
                </div>
                <div className="text-[10px] text-[#D97706] font-mono-tabular">
                  Due: {formatNumber(drilldownData.totals.pendingReceiptQty)}
                </div>
              </div>

              <div className="border border-[#A7F3D0] rounded-lg p-2.5 bg-[#ECFDF5]">
                <div className="text-[10px] font-semibold uppercase text-[#065F46]">
                  Stock In Hand
                </div>
                <div className="text-base font-bold font-mono-tabular text-[#065F46] mt-0.5">
                  {formatNumber(drilldownData.totals.inHandStockQty)}
                </div>
                <div className="text-[10px] text-[#047857] font-mono-tabular">
                  Free: {formatNumber(drilldownData.totals.freeAvailableQty)}
                </div>
              </div>

              <div className="border border-[#BFDBFE] rounded-lg p-2.5 bg-[#EFF6FF]">
                <div className="text-[10px] font-semibold uppercase text-[#1E40AF]">Delivered</div>
                <div className="text-base font-bold font-mono-tabular text-[#1E40AF] mt-0.5">
                  {formatNumber(drilldownData.totals.deliveredQty)}
                </div>
                <div className="text-[10px] text-[#1D4ED8] font-mono-tabular">
                  Returned: {formatNumber(drilldownData.totals.returnedQty)}
                </div>
              </div>

              <div className="border border-[#FDE68A] rounded-lg p-2.5 bg-[#FFFBEB]">
                <div className="text-[10px] font-semibold uppercase text-[#92400E]">
                  Not Delivered
                </div>
                <div className="text-base font-bold font-mono-tabular text-[#92400E] mt-0.5">
                  {formatNumber(drilldownData.totals.undeliveredBalanceQty)}
                </div>
                <div className="text-[10px] text-[#059669] font-mono-tabular">
                  Ready: {formatNumber(drilldownData.totals.readyToDispatchQty)}
                </div>
              </div>

              <div
                className={`border rounded-lg p-2.5 ${
                  drilldownData.totals.shortageQty > 0
                    ? 'border-[#FECACA] bg-[#FEF2F2]'
                    : 'border-[#E2E8F0] bg-[#F8FAFC]'
                }`}
              >
                <div
                  className={`text-[10px] font-semibold uppercase ${
                    drilldownData.totals.shortageQty > 0 ? 'text-[#991B1B]' : 'text-[#64748B]'
                  }`}
                >
                  Shortage / Value
                </div>
                <div
                  className={`text-base font-bold font-mono-tabular mt-0.5 ${
                    drilldownData.totals.shortageQty > 0 ? 'text-[#DC2626]' : 'text-[#059669]'
                  }`}
                >
                  {drilldownData.totals.shortageQty > 0
                    ? formatNumber(drilldownData.totals.shortageQty)
                    : '0 (OK)'}
                </div>
                <div className="text-[10px] text-[#475569] font-mono-tabular">
                  {formatCurrencyUsd(drilldownData.totals.stockValueUsd)}
                </div>
              </div>
            </div>

            {/* Linked Orders Table (shown when viewing consolidated SKU across multiple PIs) */}
            {!drilldownData.targetPi && drilldownData.matchingOrders.length > 0 && (
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#334155] mb-1.5">
                  Order-Wise Breakdown ({drilldownData.matchingOrders.length} PI/PO Lines)
                </h4>
                <div className="border border-[#E2E8F0] rounded-lg overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] text-[#475569]">
                        <th className="py-1.5 px-2.5">PI / PO</th>
                        <th className="py-1.5 px-2.5">Customer</th>
                        <th className="py-1.5 px-2.5 text-right">Ordered</th>
                        <th className="py-1.5 px-2.5 text-right">GRN</th>
                        <th className="py-1.5 px-2.5 text-right">Delivered</th>
                        <th className="py-1.5 px-2.5 text-right">In Hand</th>
                        <th className="py-1.5 px-2.5 text-right">Not Delivered</th>
                        <th className="py-1.5 px-2.5">Decision</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F5F9]">
                      {drilldownData.matchingOrders.map((o) => (
                        <tr key={o.key}>
                          <td className="py-1.5 px-2.5 font-mono-tabular font-semibold">
                            {o.piNumber} / {o.poNumber}
                          </td>
                          <td className="py-1.5 px-2.5">{o.customerName}</td>
                          <td className="py-1.5 px-2.5 text-right font-mono-tabular">
                            {formatNumber(o.orderQty)}
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono-tabular">
                            {formatNumber(o.acceptedQty)}
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono-tabular text-[#047857]">
                            {formatNumber(o.deliveredQty)}
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono-tabular font-bold text-[#059669]">
                            {formatNumber(o.inHandStockQty)}
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono-tabular font-semibold text-[#1D4ED8]">
                            {formatNumber(o.undeliveredBalanceQty)}
                          </td>
                          <td className="py-1.5 px-2.5">
                            <StatusBadge
                              label={o.decisionStatus}
                              tone={getDecisionTone(o.decisionStatus)}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* GRN Receipts & Delivery Challans Side-by-Side */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#334155] mb-1.5 flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#059669]" />
                  <span>GRN Receipts ({drilldownData.grnReceipts.length})</span>
                </h4>
                <div className="border border-[#E2E8F0] rounded-lg overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] text-[#475569]">
                        <th className="py-1.5 px-2.5">GRN / Date</th>
                        <th className="py-1.5 px-2.5">Warehouse</th>
                        <th className="py-1.5 px-2.5 text-right">Accepted</th>
                        <th className="py-1.5 px-2.5 text-right">Rej</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F5F9]">
                      {drilldownData.grnReceipts.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-4 text-center text-[#64748B]">
                            No GRN receipts recorded yet.
                          </td>
                        </tr>
                      ) : (
                        drilldownData.grnReceipts.map((g) => (
                          <tr key={g.id}>
                            <td className="py-1.5 px-2.5 font-mono-tabular">
                              <div className="font-semibold text-[#0F172A]">{g.grnNumber}</div>
                              <div className="text-[10px] text-[#64748B]">
                                {formatDate(g.receiveDate)} · {g.supplierChallanNo}
                              </div>
                            </td>
                            <td className="py-1.5 px-2.5 text-[11px] text-[#334155]">
                              {g.warehouseName}
                            </td>
                            <td className="py-1.5 px-2.5 text-right font-mono-tabular font-semibold text-[#059669]">
                              {formatNumber(g.acceptedQty)}
                            </td>
                            <td className="py-1.5 px-2.5 text-right font-mono-tabular text-[#DC2626]">
                              {formatNumber(g.rejectedQty)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#334155] mb-1.5 flex items-center gap-1.5">
                  <Truck className="h-3.5 w-3.5 text-[#1D4ED8]" />
                  <span>Delivery Challans ({drilldownData.deliveryHistory.length})</span>
                </h4>
                <div className="border border-[#E2E8F0] rounded-lg overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] text-[#475569]">
                        <th className="py-1.5 px-2.5">Challan / Date</th>
                        <th className="py-1.5 px-2.5">Vehicle</th>
                        <th className="py-1.5 px-2.5 text-right">Net Qty</th>
                        <th className="py-1.5 px-2.5">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F5F9]">
                      {drilldownData.deliveryHistory.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-4 text-center text-[#64748B]">
                            Not delivered yet — no delivery challans found.
                          </td>
                        </tr>
                      ) : (
                        drilldownData.deliveryHistory.map((d) => (
                          <tr key={d.id}>
                            <td className="py-1.5 px-2.5 font-mono-tabular">
                              <div className="font-semibold text-[#0F172A]">{d.challanNo}</div>
                              <div className="text-[10px] text-[#64748B]">
                                {formatDate(d.deliveryDate)}
                              </div>
                            </td>
                            <td className="py-1.5 px-2.5 text-[11px] text-[#334155]">
                              {d.vehicleNo || '—'}
                            </td>
                            <td className="py-1.5 px-2.5 text-right font-mono-tabular font-semibold text-[#1D4ED8]">
                              {formatNumber(d.netQty)}
                              {d.returnedQty > 0 && (
                                <span className="block text-[10px] text-[#DC2626]">
                                  (-{formatNumber(d.returnedQty)} ret)
                                </span>
                              )}
                            </td>
                            <td className="py-1.5 px-2.5">
                              <StatusBadge
                                label={d.classification}
                                tone={d.classification === 'Full Delivery' ? 'success' : 'warning'}
                              />
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Stock Movement Audit Trail */}
            {drilldownData.movements.length > 0 && (
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#334155] mb-1.5">
                  Stock Movement Ledger ({drilldownData.movements.length})
                </h4>
                <div className="border border-[#E2E8F0] rounded-lg overflow-x-auto max-h-48 overflow-y-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] text-[#475569]">
                        <th className="py-1.5 px-2.5">Date</th>
                        <th className="py-1.5 px-2.5">Type</th>
                        <th className="py-1.5 px-2.5">Ref Doc</th>
                        <th className="py-1.5 px-2.5">Warehouse</th>
                        <th className="py-1.5 px-2.5 text-right">In</th>
                        <th className="py-1.5 px-2.5 text-right">Out</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F5F9]">
                      {drilldownData.movements.map((m) => (
                        <tr key={m.id}>
                          <td className="py-1.5 px-2.5 font-mono-tabular text-[#475569]">
                            {formatDate(m.transactionDate)}
                          </td>
                          <td className="py-1.5 px-2.5 font-medium text-[#0F172A]">
                            {m.transactionType}
                          </td>
                          <td className="py-1.5 px-2.5 font-mono-tabular text-[#334155]">
                            {m.referenceDoc}
                          </td>
                          <td className="py-1.5 px-2.5 text-[#475569]">{m.warehouse}</td>
                          <td className="py-1.5 px-2.5 text-right font-mono-tabular font-semibold text-[#059669]">
                            {m.inQty > 0 ? `+${formatNumber(m.inQty)}` : '—'}
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono-tabular font-semibold text-[#DC2626]">
                            {m.outQty > 0 ? `-${formatNumber(m.outQty)}` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};
