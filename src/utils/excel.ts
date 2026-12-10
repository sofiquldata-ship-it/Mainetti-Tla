import * as XLSX from 'xlsx';
import {
  ArtworkItem,
  DeliveryChallan,
  GrnRecord,
  PriceBookItem,
  StockLedgerRow,
  SupplierBill,
} from '../types/erp';
import { formatDate } from './calculations';

export function exportArtworksToExcel(artworks: ArtworkItem[]) {
  const rows = artworks.map((a) => ({
    'Artwork Code': a.artworkCode,
    Revision: a.revision || 'Rev 1',
    'Workflow Status': a.workflowStatus || 'Approved',
    'File Name': a.fileName,
    'Label Type': a.labelType,
    Retailer: a.retailer,
    Customer: a.customer,
    'Product Code': a.productCode,
    'Barcode No': a.barcodeNo,
    Color: a.color,
    'Size Mark': a.sizeMark,
    Unit: a.unit,
    'Width (MM)': a.width,
    'Length (MM)': a.length,
    'Fold Type': a.foldType,
    Material: a.material || '',
    'Type Specific Specs': a.customSpecs
      ? Object.entries(a.customSpecs)
          .map(([k, v]) => `${k}: ${v}`)
          .join(' | ')
      : '',
    'Front/Back Color': a.frontBackColor,
    'Cylinder Gear Size': a.cylinderGearSize,
    'No of Plates': a.noOfPlates,
    'Plate Thickness': a.plateThickness,
    'Plates Ups': a.platesUps,
    'Stitching Value': a.stitchingValue,
    'Plates Available': a.platesAvailable,
    'Product Code-ERP': a.productCodeErp,
    'Technical Description': a.technicalDescription,
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Artwork Master');
  XLSX.writeFile(wb, `Mainetti_Artwork_Master_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportPriceBookToExcel(priceBook: PriceBookItem[]) {
  const rows = priceBook.map((p) => ({
    'Supplier Name': p.supplierName,
    'Supplier Address': p.supplierAddress,
    'Contact Person': p.contactPerson,
    Phone: p.phone,
    Email: p.email,
    'CC Emails': p.ccEmails,
    Retailer: p.retailer,
    'Product Code': p.productCode,
    'Product Type': p.productType,
    'Mushak Product Type': p.mushakProductType,
    'HS Code': p.hsCode,
    UOM: p.uom || '',
    Width: p.width ?? '',
    Length: p.length ?? '',
    Height: p.height ?? '',
    'Agreed Lead Time (WD)': p.agreedLeadTimeWd,
    'Weight/Pcs (g)': p.weightPerPcsGrams,
    'Development Status': p.developmentStatus || '',
    'Approval Status': p.approvalStatus,
    Remarks: p.remarks || '',
    'Tax Mode': p.taxMode || 'Inclusive',
    'Input Currency': p.inputCurrency,
    'Buying Price (In-VAT & TDS)': p.buyingPriceInVatTds,
    'Conv Rate': p.conversionRate,
    'VAT %': p.vatRatePct,
    'TDS %': p.tdsRatePct ?? 5,
    'VDS %': p.vdsRatePct ?? 10,
    'VAT Amount (BDT)': Number(p.vatAmountBdt.toFixed(4)),
    'TDS (BDT)': Number(p.tdsAmountBdt.toFixed(4)),
    'Actual VDS (BDT)': Number(p.actualVdsBdt.toFixed(4)),
    'Net Buying Price (BDT)': Number(p.netBuyingPriceBdt.toFixed(4)),
    'Net PO Unit Price (USD)': Number(p.netPoUnitPriceUsd.toFixed(6)),
    'Selling Price (USD)': Number(p.sellingPriceUsd.toFixed(4)),
    'Effective From': formatDate(p.effectiveFrom, ''),
    'Effective To': formatDate(p.effectiveTo, ''),
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Supplier Price Book');
  XLSX.writeFile(wb, `Mainetti_Supplier_PriceBook_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportStockLedgerToExcel(stockRows: StockLedgerRow[], grnRecords?: GrnRecord[]) {
  const rows = stockRows.map((s) => ({
    'PI Number': s.piNumber,
    'PO Number': s.poNumber,
    'Received Date': formatDate(s.lastReceiveDate, 'Not Received'),
    'Last Challan No': s.lastChallanNo || '',
    Retailer: s.retailer,
    Supplier: s.supplierName,
    'Product Code-ERP': s.productCodeErp,
    Description: s.description,
    Color: s.color,
    Size: s.sizeMark,
    'Order Qty': s.orderQty,
    'Received Qty': s.receivedQty,
    'Rejected Qty': s.rejectedQty,
    'Accepted Qty': s.acceptedQty,
    'Reserved Qty': s.reservedQty,
    'Delivered Qty': s.deliveredQty,
    'Current Stock Qty': s.currentStockQty,
    'Available Unreserved Qty': s.availableUnreservedQty,
    'Pending Balance Qty': s.pendingBalanceQty,
    'Unit Price (USD)': Number(s.unitPriceUsd.toFixed(4)),
    'Stock Value (USD)': Number(s.stockValueUsd.toFixed(2)),
    'Stock Value (BDT)': Number(s.stockValueBdt.toFixed(2)),
    Status: s.status,
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Inventory Balance');

  if (grnRecords && grnRecords.length > 0) {
    const grnRows: Record<string, string | number>[] = [];
    for (const g of grnRecords) {
      for (const l of g.lines) {
        grnRows.push({
          'GRN Number': g.grnNumber,
          'Received Date': formatDate(g.receiveDate, ''),
          'Supplier Challan No': g.supplierChallanNo,
          'PO Number': g.poNumber,
          Supplier: g.supplierName,
          Warehouse: g.warehouseName || 'Dhamrai Central Store',
          'Product Code': l.productCode,
          'Product Code-ERP': l.productCodeErp,
          'Received Qty': l.receivedQty,
          'Accepted Qty': l.acceptedQty,
          'Rejected Qty': l.rejectedQty,
          'Damage Qty': l.damageQty || 0,
          'Verification Status': g.verificationStatus || 'Verified & Posted',
          'Received By': g.receivedBy || '',
          Remarks: g.remarks || '',
        });
      }
    }
    if (grnRows.length > 0) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(grnRows), 'GRN Receipt History');
    }
  }

  XLSX.writeFile(wb, `Mainetti_Stock_Ledger_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

/**
 * 4-Sheet Daily Delivery MIS Excel Workbook matching Section 17 of Master Prompt:
 * Sheet 1: Daily Summary
 * Sheet 2: Delivery Details
 * Sheet 3: Customer Summary
 * Sheet 4: Vehicle Summary
 */
export function exportDailyDeliveryMisReport(params: {
  challans: DeliveryChallan[];
  fromDate: string;
  toDate: string;
  usdToBdtRate: number;
}) {
  const { challans, fromDate, toDate } = params;

  const uniqueBuyers = new Set(challans.map((c) => c.retailer)).size;
  const uniquePIs = new Set(challans.map((c) => c.piNumber)).size;
  const uniqueCustomers = new Set(challans.map((c) => c.customerName)).size;
  const uniqueVans = new Set(challans.map((c) => c.vehicleNo.trim().toUpperCase())).size;
  const totalVolumePcs = challans.reduce((s, c) => s + c.totalDispatchQty, 0);
  const totalValueUsd = challans.reduce((s, c) => s + c.totalValueUsd, 0);
  const totalValueBdt = challans.reduce((s, c) => s + c.totalValueBdt, 0);
  const fullDeliveryCount = challans.filter((c) => c.deliveryClassification === 'Full Delivery').length;
  const partDeliveryCount = challans.filter((c) => c.deliveryClassification === 'Part Delivery').length;

  // Group by Date for Daily Summary
  const byDateMap = new Map<string, DeliveryChallan[]>();
  for (const c of challans) {
    const list = byDateMap.get(c.deliveryDate) || [];
    list.push(c);
    byDateMap.set(c.deliveryDate, list);
  }

  const dailySummaryRows = Array.from(byDateMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, list]) => ({
      Date: formatDate(date, date),
      'Total Buyers': new Set(list.map((c) => c.retailer)).size,
      'Total PIs': new Set(list.map((c) => c.piNumber)).size,
      'Total Customers': new Set(list.map((c) => c.customerName)).size,
      'Total Dispatch Quantity (Pcs)': list.reduce((s, c) => s + c.totalDispatchQty, 0),
      'Total Delivery Value USD': Number(list.reduce((s, c) => s + c.totalValueUsd, 0).toFixed(2)),
      'Total Delivery Value BDT': Number(list.reduce((s, c) => s + c.totalValueBdt, 0).toFixed(2)),
      'Full Deliveries': list.filter((c) => c.deliveryClassification === 'Full Delivery').length,
      'Partial Deliveries': list.filter((c) => c.deliveryClassification === 'Part Delivery').length,
      'Total Vans': new Set(list.map((c) => c.vehicleNo.trim().toUpperCase())).size,
    }));

  dailySummaryRows.push({
    Date: `TOTAL (${fromDate ? formatDate(fromDate) : 'All'} to ${toDate ? formatDate(toDate) : 'All'})`,
    'Total Buyers': uniqueBuyers,
    'Total PIs': uniquePIs,
    'Total Customers': uniqueCustomers,
    'Total Dispatch Quantity (Pcs)': totalVolumePcs,
    'Total Delivery Value USD': Number(totalValueUsd.toFixed(2)),
    'Total Delivery Value BDT': Number(totalValueBdt.toFixed(2)),
    'Full Deliveries': fullDeliveryCount,
    'Partial Deliveries': partDeliveryCount,
    'Total Vans': uniqueVans,
  });

  // Sheet 2: Delivery Details
  const detailRows: Record<string, string | number>[] = [];
  for (const c of challans) {
    for (const l of c.lines) {
      detailRows.push({
        Challan: c.challanNo,
        'Gate Pass': c.gatePassNo || '-',
        PI: c.piNumber,
        Customer: c.customerName,
        Retailer: c.retailer,
        Product: l.productCodeErp,
        Description: l.description,
        Quantity: l.dispatchQty,
        'Packet Qty': l.packetQty || 0,
        'Value USD': Number(l.lineValueUsd.toFixed(2)),
        Vehicle: c.vehicleNo,
        'Delivery Date': formatDate(c.deliveryDate, ''),
        Classification: l.lineClassification,
      });
    }
  }

  // Sheet 3: Customer Summary
  const byCustomer = new Map<
    string,
    { pis: Set<string>; qty: number; valueUsd: number; valueBdt: number }
  >();
  for (const c of challans) {
    const curr = byCustomer.get(c.customerName) || {
      pis: new Set<string>(),
      qty: 0,
      valueUsd: 0,
      valueBdt: 0,
    };
    curr.pis.add(c.piNumber);
    curr.qty += c.totalDispatchQty;
    curr.valueUsd += c.totalValueUsd;
    curr.valueBdt += c.totalValueBdt;
    byCustomer.set(c.customerName, curr);
  }
  const customerSummaryRows = Array.from(byCustomer.entries()).map(([customer, stats]) => ({
    Customer: customer,
    'Total PIs': stats.pis.size,
    'Total Quantity (Pcs)': stats.qty,
    'Total Value (USD)': Number(stats.valueUsd.toFixed(2)),
    'Total Value (BDT)': Number(stats.valueBdt.toFixed(2)),
  }));

  // Sheet 4: Vehicle Summary
  const byVehicle = new Map<string, { trips: number; qty: number; valueBdt: number }>();
  for (const c of challans) {
    const v = c.vehicleNo.trim().toUpperCase();
    const curr = byVehicle.get(v) || { trips: 0, qty: 0, valueBdt: 0 };
    curr.trips += 1;
    curr.qty += c.totalDispatchQty;
    curr.valueBdt += c.totalValueBdt;
    byVehicle.set(v, curr);
  }
  const vehicleSummaryRows = Array.from(byVehicle.entries()).map(([vehicle, stats]) => ({
    Vehicle: vehicle,
    'Total Trips': stats.trips,
    'Total Quantity (Pcs)': stats.qty,
    'Total Delivery Value (BDT)': Number(stats.valueBdt.toFixed(2)),
  }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dailySummaryRows), 'Daily Summary');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detailRows), 'Delivery Details');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(customerSummaryRows), 'Customer Summary');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(vehicleSummaryRows), 'Vehicle Summary');

  XLSX.writeFile(wb, `Mainetti_Daily_Delivery_MIS_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportBillsToExcel(bills: SupplierBill[]) {
  const rows = bills.map((b) => ({
    'Bill Ref No': b.billRefNo,
    'PO Number': b.poNumber,
    Supplier: b.supplierName,
    'GRN Date': formatDate(b.grnDate, ''),
    'Bill Date': formatDate(b.billDate, ''),
    'Billed Qty': b.billedQty,
    'GRN Accepted Qty': b.grnAcceptedQty,
    'PO Unit Price (USD)': Number(b.poUnitPriceUsd.toFixed(5)),
    'Billed Amount (USD)': Number(b.billedAmountUsd.toFixed(2)),
    'Finance Rate': b.financeUsdToBdtRate,
    'Gross BDT': Number(b.grossBdt.toFixed(2)),
    'VDS 10% (BDT)': Number(b.vdsBdt.toFixed(2)),
    'TDS 5% (BDT)': Number(b.tdsBdt.toFixed(2)),
    'Net Payable (BDT)': Number(b.netPayableBdt.toFixed(2)),
    'Paid (BDT)': Number((b.amountPaidBdt || 0).toFixed(2)),
    'Outstanding (BDT)': Number(Math.max(0, b.netPayableBdt - (b.amountPaidBdt || 0)).toFixed(2)),
    Stage: b.stage,
    'Challan Signed': b.compliance.signedDhamraiChallan ? 'Yes' : 'No',
    'Mushak 6.3': b.compliance.mushak63Submitted ? 'Yes' : 'No',
    'TIN Verified': b.compliance.tinVerified ? 'Yes' : 'No',
    '3-Day SLA Cleared': b.compliance.replacementSlaCleared ? 'Yes' : 'No',
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Supplier Bills AP');
  XLSX.writeFile(wb, `Mainetti_Supplier_Bills_AP_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportGenericReportToExcel(
  reportTitle: string,
  sheetName: string,
  rows: Record<string, string | number | boolean>[]
) {
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  const safeName = reportTitle.replace(/[^a-z0-9]+/gi, '_');
  XLSX.writeFile(wb, `Mainetti_${safeName}_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export interface ParsedExcelWorkbook {
  fileName: string;
  sheetNames: string[];
  sheets: Record<string, { headers: string[]; rows: Record<string, unknown>[] }>;
}

export async function inspectExcelWorkbook(file: File): Promise<ParsedExcelWorkbook> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheets: Record<string, { headers: string[]; rows: Record<string, unknown>[] }> = {};
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
    const headers = rows.length > 0 ? Object.keys(rows[0]) : [];
    sheets[name] = { headers, rows };
  }
  return {
    fileName: file.name,
    sheetNames: wb.SheetNames,
    sheets,
  };
}

export function downloadImportErrorsExcel(
  moduleName: string,
  errors: Array<{ rowNumber: number; identifier: string; errorMessage: string }>
) {
  const ws = XLSX.utils.json_to_sheet(
    errors.map((e) => ({
      'Row #': e.rowNumber,
      Identifier: e.identifier,
      'Validation Error': e.errorMessage,
    }))
  );
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Import Errors');
  XLSX.writeFile(wb, `Import_Errors_${moduleName.replace(/\s+/g, '_')}.xlsx`);
}

export interface ImportedMasterPayload {
  artworks?: Partial<ArtworkItem>[];
  priceBook?: Partial<PriceBookItem>[];
  summaryMessage: string;
}

export async function parseMasterExcelFile(file: File): Promise<ImportedMasterPayload> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheetNames = wb.SheetNames;

  const artworks: Partial<ArtworkItem>[] = [];
  const priceBook: Partial<PriceBookItem>[] = [];

  for (const name of sheetNames) {
    const ws = wb.Sheets[name];
    const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws);
    if (jsonRows.length === 0) continue;

    const firstKeys = Object.keys(jsonRows[0]).join(' ').toLowerCase();
    if (name.toLowerCase().includes('artwork') || firstKeys.includes('artwork code')) {
      for (const r of jsonRows) {
        artworks.push({
          artworkCode: String(r['Artwork Code'] ?? r['artworkCode'] ?? ''),
          fileName: String(r['File Name'] ?? r['fileName'] ?? ''),
          labelType: (String(r['Label Type'] ?? 'Care Label') as ArtworkItem['labelType']),
          retailer: String(r['Retailer'] ?? 'JAJU'),
          customer: String(r['Customer'] ?? ''),
          productCode: String(r['Product Code'] ?? ''),
          barcodeNo: String(r['Barcode No'] ?? ''),
          color: String(r['Color'] ?? ''),
          sizeMark: String(r['Size Mark'] ?? ''),
          unit: String(r['Unit'] ?? 'MM'),
          width: Number(r['Width (MM)'] ?? r['Width'] ?? 30),
          length: Number(r['Length (MM)'] ?? r['Length'] ?? 60),
          foldType: (String(r['Fold Type'] ?? 'Fold') as ArtworkItem['foldType']),
          frontBackColor: String(r['Front/Back Color'] ?? 'Black on White'),
          cylinderGearSize: String(r['Cylinder Gear Size'] ?? '100T'),
          noOfPlates: Number(r['No of Plates'] ?? 2),
          plateThickness: String(r['Plate Thickness'] ?? '1.14mm'),
          platesUps: Number(r['Plates Ups'] ?? 4),
          stitchingValue: String(r['Stitching Value'] ?? '4mm'),
          platesAvailable: (String(r['Plates Available'] ?? 'Yes') as ArtworkItem['platesAvailable']),
        });
      }
    } else if (name.toLowerCase().includes('price') || firstKeys.includes('supplier name')) {
      for (const r of jsonRows) {
        priceBook.push({
          supplierName: String(r['Supplier Name'] ?? ''),
          supplierAddress: String(r['Supplier Address'] ?? ''),
          contactPerson: String(r['Contact Person'] ?? ''),
          phone: String(r['Phone'] ?? ''),
          email: String(r['Email'] ?? ''),
          ccEmails: String(r['CC Emails'] ?? ''),
          retailer: String(r['Retailer'] ?? 'JAJU'),
          productCode: String(r['Product Code'] ?? ''),
          productType: String(r['Product Type'] ?? 'Hang Tag'),
          mushakProductType: (String(r['Mushak Product Type'] ?? 'HANG TAG') as PriceBookItem['mushakProductType']),
          hsCode: String(r['HS Code'] ?? '4821.10.00'),
          agreedLeadTimeWd: Number(r['Agreed Lead Time (WD)'] ?? 7),
          weightPerPcsGrams: Number(r['Weight/Pcs (g)'] ?? 1.5),
          approvalStatus: (String(r['Approval Status'] ?? 'Approved') as PriceBookItem['approvalStatus']),
          inputCurrency: (String(r['Input Currency'] ?? 'BDT') as PriceBookItem['inputCurrency']),
          buyingPriceInVatTds: Number(r['Buying Price (In-VAT & TDS)'] ?? 1.5),
          conversionRate: Number(r['Conv Rate'] ?? 120),
          vatRatePct: Number(r['VAT %'] ?? 15),
          sellingPriceUsd: Number(r['Selling Price (USD)'] ?? 0.015),
        });
      }
    }
  }

  return {
    artworks,
    priceBook,
    summaryMessage: `Parsed ${artworks.length} artwork rows and ${priceBook.length} price book rows from ${sheetNames.length} sheet(s).`,
  };
}

export function exportFullBackupJson(data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `mainetti_tla_erp_backup_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
