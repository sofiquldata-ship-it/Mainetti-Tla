export type LabelType = string;
export type FoldType = string;
export type YesNo = 'Yes' | 'No';
export type MushakProductType = string;
export type ApprovalStatus = 'Approved' | 'Under Development';
export type CurrencyCode = 'BDT' | 'USD';

export type ProductOptionCategory =
  | 'Label / Product Type'
  | 'Fold / Finish Type'
  | 'Mushak Product Type'
  | 'Unit of Measure'
  | 'Material / Substrate'
  | 'Payment Term'
  | 'Shipping Term'
  | 'Shipping Mode';

export interface ProductOptionMaster {
  id: string;
  code: string;
  category: ProductOptionCategory;
  name: string;
  defaultHsCode?: string;
  description?: string;
  status: 'Active' | 'Inactive';
  isDemo?: boolean;
}

export type ArtworkWorkflowStatus =
  | 'Draft'
  | 'Under Review'
  | 'Customer Approval'
  | 'Approved'
  | 'Superseded';

export type ProductLifecycleStatus =
  | 'Draft'
  | 'Pending Approval'
  | 'Active'
  | 'Inactive'
  | 'Discontinued';

export interface ArtworkItem {
  id: string;
  artworkCode: string;
  fileName: string;
  labelType: LabelType;
  retailer: string;
  customer: string;
  productCode: string;
  productName?: string;
  productCategory?: string;
  barcodeNo: string;
  color: string;
  sizeMark: string;
  unit: string;
  width: number;
  length: number;
  foldType: FoldType;
  material?: string;
  frontBackColor: string;
  frontColor?: string;
  backColor?: string;
  cylinderGearSize: string;
  noOfPlates: number;
  plateThickness: string;
  platesUps: number;
  stitchingValue: string;
  platesAvailable: YesNo;
  revision: string;
  previousRevisionId?: string;
  workflowStatus: ArtworkWorkflowStatus;
  productStatus?: ProductLifecycleStatus;
  defaultSellingPriceUsd?: number;
  createdBy?: string;
  createdDate?: string;
  effectiveDate: string;
  remarks?: string;
  customSpecs?: Record<string, string>;
  productCodeErp: string;
  technicalDescription: string;
  updatedAt: string;
  isDemo?: boolean;
}

export interface PriceBookItem {
  id: string;
  supplierName: string;
  supplierAddress: string;
  contactPerson: string;
  phone: string;
  email: string;
  ccEmails: string;
  retailer: string;
  productCode: string;
  supplierProductCode?: string;
  productType: string;
  mushakProductType: MushakProductType;
  hsCode: string;
  uom?: string;
  width?: number;
  length?: number;
  height?: number;
  moq?: number;
  isPreferred?: boolean;
  agreedLeadTimeWd: number;
  weightPerPcsGrams: number;
  developmentStatus?: string;
  approvalStatus: ApprovalStatus;
  remarks?: string;
  inputCurrency: CurrencyCode;
  taxMode: 'Inclusive' | 'Exclusive';
  buyingPriceInVatTds: number;
  conversionRate: number;
  vatRatePct: number;
  tdsRatePct: number;
  vdsRatePct: number;
  vatAmountBdt: number;
  tdsAmountBdt: number;
  actualVdsBdt: number;
  netBuyingPriceBdt: number;
  netPoUnitPriceUsd: number;
  sellingPriceUsd: number;
  effectiveFrom: string;
  effectiveTo: string;
  updatedAt: string;
  isDemo?: boolean;
}

export interface CustomerMaster {
  id: string;
  customerCode: string;
  name: string;
  billingAddress: string;
  deliveryAddress: string;
  city: string;
  contactPerson: string;
  phone: string;
  email: string;
  tinNo: string;
  binNo: string;
  paymentTerms: string;
  creditLimitUsd: number;
  currency: CurrencyCode;
  status: 'Active' | 'Inactive';
  remarks?: string;
  isDemo?: boolean;
}

export interface RetailerMaster {
  id: string;
  retailerCode: string;
  name: string;
  country: string;
  brandReference: string;
  status: 'Active' | 'Inactive';
  remarks?: string;
  isDemo?: boolean;
}

export interface SupplierMaster {
  id: string;
  supplierCode: string;
  name: string;
  address: string;
  contactPerson: string;
  phone: string;
  email: string;
  ccEmails: string;
  binNo: string;
  tinNo: string;
  bankName: string;
  bankAccount: string;
  routingNumber: string;
  paymentTerms: string;
  currency: CurrencyCode;
  leadTimeWd: number;
  rating: number;
  approvalStatus: 'Approved' | 'Under Review' | 'Suspended';
  defaultVdsMode?: TaxInclusionMode;
  defaultTdsMode?: TaxInclusionMode;
  remarks?: string;
  isDemo?: boolean;
}

export interface WarehouseMaster {
  id: string;
  code: string;
  name: string;
  address: string;
  locationRackDefault: string;
  managerName: string;
  status: 'Active' | 'Inactive';
  isDemo?: boolean;
}

export interface CustomerPILine {
  id: string;
  artworkId: string;
  artworkCode: string;
  productCode: string;
  productCodeErp: string;
  productType?: string;
  productSize?: string;
  customerOrderRef?: string;
  barcodeNo?: string;
  description: string;
  color: string;
  sizeMark: string;
  unit?: string;
  hsCode: string;
  unitWeightGrams: number;
  qty: number;
  unitPriceUsd: number;
  discountPct?: number;
  taxPct?: number;
  deliverySchedule?: string;
  lineTotalUsd: number;
  // Immutable Historical Snapshot of Supplier & Cost at PI Creation/Approval
  selectedSupplierName?: string;
  preferredSupplierName?: string;
  purchasePriceUsd?: number;
  purchaseCurrency?: CurrencyCode;
  supplierOverrideReason?: string;
  supplierOverrideBy?: string;
  priceBookIdSnapshot?: string;
}

export type PIStatus =
  | 'Draft'
  | 'Submitted'
  | 'Under Approval'
  | 'Approved'
  | 'Rejected'
  | 'Sent to Customer'
  | 'Confirmed'
  | 'Open'
  | 'In Production'
  | 'Partial Delivered'
  | 'Completed'
  | 'On Hold'
  | 'Cancelled';

export interface PIRevisionEntry {
  revisionNo: number;
  date: string;
  changedBy: string;
  summary: string;
  previousAmountUsd: number;
}

export interface ApprovalHistoryEntry {
  id: string;
  date: string;
  userName: string;
  userRole: string;
  previousStatus: string;
  newStatus: string;
  remarks: string;
}

export interface CustomerPI {
  id: string;
  piNumber: string;
  piDate: string;
  customerName: string;
  deliveryToName?: string;
  customerAddress: string;
  customerDeliveryAddress: string;
  customerBin: string;
  retailer: string;
  customerOrderRef: string;
  currency?: CurrencyCode;
  paymentTerms: string;
  shippingTerm: string;
  shippingMode: string;
  leadTimeDays?: number;
  globalDiscountUsd?: number;
  estCompletionDate: string;
  salesperson: string;
  documentCost?: number;
  transportCost?: number;
  freightCost?: number;
  status: PIStatus;
  revisionNo?: number;
  revisions?: PIRevisionEntry[];
  approvalHistory?: ApprovalHistoryEntry[];
  approvedBy?: string;
  approvedAt?: string;
  createdBy?: string;
  lines: CustomerPILine[];
  grandTotalQty: number;
  grandTotalAmountUsd: number;
  totalNetWeightKgs: number;
  amountInWords: string;
  remarks?: string;
  createdAt: string;
  isDemo?: boolean;
}

export interface PurchaseRequisition {
  id: string;
  prNumber: string;
  prDate: string;
  requiredDate: string;
  requestedBy: string;
  department: string;
  piId: string;
  piNumber: string;
  retailer: string;
  productCode: string;
  productCodeErp: string;
  description: string;
  requiredQty: number;
  availableStockQty: number;
  requiredPurchaseQty: number;
  preferredSupplier: string;
  approvalStatus: 'Draft' | 'Submitted' | 'Approved' | 'Rejected' | 'Converted to PO';
  linkedPoNumber?: string;
  remarks?: string;
  createdAt: string;
  isDemo?: boolean;
}

export interface SupplierPOLine {
  id: string;
  piLineId: string;
  piNumber?: string;
  artworkCode: string;
  productCode: string;
  productCodeErp: string;
  customerOrderRef?: string;
  barcodeNo?: string;
  productType?: string;
  mushakProductName?: string;
  hsCode?: string;
  description: string;
  color: string;
  sizeMark: string;
  orderQty: number;
  unitPriceUsd: number;
  lineTotalUsd: number;
  pcsPerPacket: number;
  totalPackets: number;
}

export type POStatus =
  | 'Draft'
  | 'Submitted'
  | 'Procurement Review'
  | 'Finance Approval'
  | 'Approved'
  | 'Issued to Supplier'
  | 'Acknowledged'
  | 'Open'
  | 'Partial GRN'
  | 'GRN Completed'
  | 'Closed'
  | 'On Hold'
  | 'Cancelled';

export interface POAmendmentEntry {
  amendmentNo: number;
  date: string;
  amendedBy: string;
  reason: string;
  previousTotalUsd: number;
  previousTotalQty: number;
}

export type TaxInclusionMode = 'excluding' | 'including';
export type PoVdsTdsMode = 'excluding' | 'including' | 'mixed';

export interface SupplierPO {
  id: string;
  poNumber: string;
  poDate: string;
  piId: string;
  piNumber: string;
  prNumber?: string;
  retailer: string;
  supplierName: string;
  supplierAddress: string;
  supplierContact: string;
  supplierEmail: string;
  deliverTo: string;
  expectedDeliveryDate: string;
  currency?: CurrencyCode;
  paymentTerms?: string;
  deliveryTerms?: string;
  vdsMode?: TaxInclusionMode;
  tdsMode?: TaxInclusionMode;
  vdsTdsMode?: PoVdsTdsMode;
  conversionRate: number;
  status: POStatus;
  createdBy?: string;
  approvedBy?: string;
  issuedAt?: string;
  acknowledgedAt?: string;
  supplierConfirmRef?: string;
  approvalHistory?: ApprovalHistoryEntry[];
  amendments?: POAmendmentEntry[];
  reprintCount?: number;
  lines: SupplierPOLine[];
  totalQty: number;
  totalAmountUsd: number;
  totalPackets: number;
  createdAt: string;
  isDemo?: boolean;
}

export interface GrnLineItem {
  poLineId: string;
  productCode: string;
  productCodeErp: string;
  description: string;
  color: string;
  sizeMark: string;
  orderedQty: number;
  previouslyReceivedQty?: number;
  receivedQty: number;
  rejectedQty: number;
  damageQty?: number;
  acceptedQty: number;
  balanceQty?: number;
  unitPriceUsd: number;
}

export type GrnVerificationStatus = 'Pending Verification' | 'Verified & Posted' | 'Rejected';

export interface GrnRecord {
  id: string;
  grnNumber: string;
  poId: string;
  poNumber: string;
  supplierName: string;
  supplierChallanNo: string;
  receiveDate: string;
  warehouseName?: string;
  receivedBy?: string;
  verificationStatus?: GrnVerificationStatus;
  verifiedBy?: string;
  verifiedAt?: string;
  overReceiptApprovedBy?: string;
  qcStatus?: 'Pending Inspection' | 'Passed' | 'Partially Passed' | 'Rejected';
  inspectorName?: string;
  remarks: string;
  lines: GrnLineItem[];
  totalReceivedQty: number;
  totalRejectedQty: number;
  totalAcceptedQty: number;
  createdAt: string;
  isDemo?: boolean;
}

export interface QualityInspection {
  id: string;
  grnId: string;
  grnNumber: string;
  poNumber: string;
  supplierName: string;
  productCode: string;
  receivedQty: number;
  acceptedQty: number;
  rejectedQty: number;
  inspectionDate: string;
  inspector: string;
  result: 'Pending Inspection' | 'Passed' | 'Partially Passed' | 'Rejected';
  rejectionReason: string;
  replacementRequired: boolean;
  claimReference: string;
  createdAt: string;
}

export interface StockMovement {
  id: string;
  transactionDate: string;
  warehouse: string;
  location: string;
  productCode: string;
  productCodeErp: string;
  piNumber: string;
  poNumber: string;
  referenceDoc: string;
  transactionType:
    | 'GRN Receipt'
    | 'Customer Delivery'
    | 'Delivery Return'
    | 'Stock Adjustment (+)'
    | 'Stock Adjustment (-)'
    | 'Warehouse Transfer';
  inQty: number;
  outQty: number;
  unitCostUsd: number;
  createdBy: string;
}

export interface StockReservation {
  id: string;
  piNumber: string;
  productCodeErp: string;
  warehouse: string;
  reservedQty: number;
  reservedBy: string;
  reservedDate: string;
  status: 'Active' | 'Released' | 'Consumed';
}

export type StockStatus = 'Full Stock' | 'Partial Stock' | 'Low Stock' | 'Out of Stock' | 'Delivered';

export interface StockLedgerRow {
  key: string;
  productCode: string;
  productCodeErp: string;
  description: string;
  color: string;
  sizeMark: string;
  retailer: string;
  supplierName: string;
  piNumber: string;
  poNumber: string;
  orderQty: number;
  receivedQty: number;
  rejectedQty: number;
  acceptedQty: number;
  reservedQty: number;
  deliveredQty: number;
  currentStockQty: number;
  availableUnreservedQty: number;
  pendingBalanceQty: number;
  unitPriceUsd: number;
  stockValueUsd: number;
  stockValueBdt: number;
  lastReceiveDate?: string;
  lastChallanNo?: string;
  status: StockStatus;
}

export type BillStage =
  | 'GRN Done (Bill Pending)'
  | 'Docs Incomplete'
  | 'Submitted to Finance'
  | 'Approved'
  | 'Partially Paid'
  | 'Paid';

export interface BillCompliance {
  signedDhamraiChallan: boolean;
  mushak63Submitted: boolean;
  tinVerified: boolean;
  replacementSlaCleared: boolean;
}

export interface SupplierBill {
  id: string;
  billRefNo: string;
  poId: string;
  poNumber: string;
  supplierName: string;
  supplierContact: string;
  supplierPhone: string;
  supplierEmail: string;
  grnDate: string;
  billDate: string;
  dueDate?: string;
  billedQty: number;
  poOrderedQty?: number;
  grnAcceptedQty: number;
  poUnitPriceUsd: number;
  billedUnitPriceUsd?: number;
  billedAmountUsd: number;
  additionalChargesBdt?: number;
  financeUsdToBdtRate: number;
  grossBdt: number;
  vdsBdt: number;
  tdsBdt: number;
  netPayableBdt: number;
  amountPaidBdt?: number;
  threeWayMatchStatus?: 'Matched' | 'Qty Mismatch' | 'Price Mismatch' | 'Exception Approved';
  exceptionApprovedBy?: string;
  exceptionRemarks?: string;
  compliance: BillCompliance;
  stage: BillStage;
  notes: string;
  paidDate?: string;
  createdAt: string;
  isDemo?: boolean;
}

export interface SupplierPaymentAllocation {
  billId: string;
  billRefNo: string;
  poNumber: string;
  allocatedAmountBdt: number;
}

export interface SupplierPayment {
  id: string;
  voucherNumber: string;
  supplierName: string;
  billId: string;
  billRefNo: string;
  poNumber: string;
  allocations?: SupplierPaymentAllocation[];
  isAdvance?: boolean;
  paymentDate: string;
  paymentMethod: 'BEFTN' | 'RTGS' | 'Cheque' | 'Account Transfer';
  bankAccount: string;
  currency: CurrencyCode;
  grossBillBdt: number;
  withholdingBdt: number;
  netPayableBdt: number;
  paidAmountBdt: number;
  remainingAmountBdt: number;
  transactionRef: string;
  status: 'Posted' | 'Reversed';
  approvedBy?: string;
  remarks: string;
  createdBy: string;
  createdAt: string;
  isDemo?: boolean;
}

export interface DeliveryChallanLine {
  piLineId: string;
  productCode: string;
  productCodeErp: string;
  customerOrderRef?: string;
  unit?: string;
  description: string;
  color: string;
  sizeMark: string;
  piOrderQty: number;
  previouslyDeliveredQty: number;
  dispatchQty: number;
  packetQty?: number;
  returnedQty?: number;
  unitPriceUsd: number;
  lineValueUsd: number;
  lineClassification: 'Full Delivery' | 'Part Delivery';
}

export type PODStatus =
  | 'Draft'
  | 'Dispatched'
  | 'In Transit'
  | 'Delivered (POD Confirmed)'
  | 'Returned';

export interface DeliveryChallan {
  id: string;
  challanNo: string;
  gatePassNo?: string;
  deliveryDate: string;
  gateExitTime?: string;
  warehouseName?: string;
  piId: string;
  piNumber: string;
  retailer: string;
  customerName: string;
  deliveryToName?: string;
  customerBillingAddress: string;
  customerDeliveryAddress: string;
  vehicleNo: string;
  driverName: string;
  driverPhone: string;
  cartonCount: number;
  totalPacketQty?: number;
  noOfDelivery?: string;
  productCategory?: string;
  remarks: string;
  lines: DeliveryChallanLine[];
  totalDispatchQty: number;
  totalValueUsd: number;
  totalValueBdt: number;
  deliveryClassification: 'Full Delivery' | 'Part Delivery';
  podStatus?: PODStatus;
  podDate?: string;
  podReceivedBy?: string;
  podRemarks?: string;
  createdAt: string;
  isDemo?: boolean;
}

// Module G: Commercial Accounts Receivable (Customer Invoices & Collections)
export type CustomerInvoiceStatus =
  | 'Draft'
  | 'Issued'
  | 'Partially Paid'
  | 'Paid'
  | 'Overdue'
  | 'Cancelled';

export interface CustomerInvoiceLine {
  id: string;
  piLineId: string;
  productCode: string;
  productCodeErp: string;
  description: string;
  qty: number;
  unitPriceUsd: number;
  lineTotalUsd: number;
}

export interface CustomerInvoice {
  id: string;
  invoiceNumber: string;
  piId: string;
  piNumber: string;
  challanId?: string;
  challanNo?: string;
  customerName: string;
  retailer: string;
  invoiceDate: string;
  dueDate: string;
  currency: CurrencyCode;
  conversionRate: number;
  subtotalUsd: number;
  vatTaxPct: number;
  vatTaxUsd: number;
  netReceivableUsd: number;
  netReceivableBdt: number;
  collectedAmountUsd: number;
  status: CustomerInvoiceStatus;
  lines: CustomerInvoiceLine[];
  remarks?: string;
  createdBy: string;
  createdAt: string;
  isDemo?: boolean;
}

export interface CustomerReceiptAllocation {
  invoiceId: string;
  invoiceNumber: string;
  piNumber: string;
  allocatedAmountUsd: number;
}

export interface CustomerReceipt {
  id: string;
  receiptNumber: string;
  customerName: string;
  receiptDate: string;
  paymentMethod: 'LC Realization' | 'TT' | 'BEFTN' | 'Cheque' | 'Cash';
  bankReference: string;
  currency: CurrencyCode;
  conversionRate: number;
  receivedAmountUsd: number;
  allocatedAmountUsd: number;
  unallocatedAmountUsd: number;
  isAdvance?: boolean;
  allocations: CustomerReceiptAllocation[];
  status: 'Posted' | 'Reversed';
  remarks?: string;
  createdBy: string;
  createdAt: string;
  isDemo?: boolean;
}

export interface VehicleMaster {
  id: string;
  vehicleCode: string;
  vehicleNumber: string;
  vehicleType: 'Covered Van' | 'Pickup Truck' | 'Cargo Mini-Van';
  driverName: string;
  driverPhone: string;
  capacityKg: number;
  ownershipType: 'Company Owned' | '3PL Contracted';
  status: 'Available' | 'On Trip' | 'Maintenance';
  isDemo?: boolean;
}

export type ErpRole =
  | 'Super Admin'
  | 'ERP Administrator'
  | 'Management'
  | 'Product Development'
  | 'Sales Executive'
  | 'TS Executive'
  | 'Commercial Executive'
  | 'Procurement Officer'
  | 'Procurement Manager'
  | 'Store Officer'
  | 'Store Manager'
  | 'Quality Inspector'
  | 'Logistics Officer'
  | 'Accounts Executive'
  | 'Finance Manager'
  | 'Dispatch Officer'
  | 'Security Officer'
  | 'Read-Only Auditor';

export type PermissionAction =
  | 'View'
  | 'Create'
  | 'Edit'
  | 'Delete Draft'
  | 'Submit'
  | 'Approve'
  | 'Reject'
  | 'Post'
  | 'Cancel'
  | 'Export'
  | 'Print'
  | 'Manage Settings';

export type PageAccessLevel = 'none' | 'read' | 'write';

export type UserPagePermissions = Partial<Record<ModuleKey, PageAccessLevel>>;

export interface ErpUser {
  id: string;
  fullName: string;
  username?: string;
  email: string;
  department: string;
  role: ErpRole;
  status: 'Active' | 'Inactive';
  passwordHash?: string;
  passwordUpdatedAt?: string;
  pagePermissions?: UserPagePermissions;
}

export interface ApprovalLimitConfig {
  id: string;
  documentType: 'Proforma Invoice' | 'Supplier PO' | 'Supplier Payment' | 'Stock Adjustment';
  role: ErpRole;
  maxAmountUsd: number;
  requireMakerChecker: boolean;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  userName: string;
  userRole: ErpRole;
  module: string;
  action: string;
  documentRef: string;
  details: string;
}

export interface ImportBatchRecord {
  id: string;
  batchCode: string;
  moduleName: string;
  fileName: string;
  importedAt: string;
  importedBy: string;
  totalRows: number;
  insertedRows: number;
  updatedRows: number;
  errorRows: number;
}

export interface ErpNotification {
  id: string;
  category: 'Procurement' | 'Store' | 'Finance' | 'Delivery';
  severity: 'critical' | 'warning' | 'info';
  title: string;
  description: string;
  targetModule: ModuleKey;
  refNo: string;
}

export interface DocumentNumberConfig {
  piPrefix: string;
  poPrefix: string;
  grnPrefix: string;
  challanPrefix: string;
  gatePassPrefix: string;
  billPrefix: string;
  paymentPrefix: string;
  invoicePrefix?: string;
  receiptPrefix?: string;
  financialYear: string;
}

export interface ErpThemeConfig {
  presetId: string;
  primaryColor: string;
  primaryHoverColor: string;
  primarySoftColor: string;
  sidebarBgColor: string;
  sidebarActiveColor: string;
  sectionHeaderBg: string;
  sectionBorderColor: string;
  sectionStepBg: string;
}

export interface ErpSettings {
  companyName: string;
  shortBrandName?: string;
  appSubtitle?: string;
  companyAddress: string;
  dhamraiStoreAddress: string;
  factoryCountry?: string;
  officePhone?: string;
  officeEmail?: string;
  websiteUrl?: string;
  authorizedSignatory?: string;
  binNo: string;
  tinNo: string;
  companyLogoDataUri?: string;
  poTermsNote?: string;
  piTermsNote?: string;
  challanReceiptNote?: string;
  challanDeclarationNote?: string;
  theme?: ErpThemeConfig;
  defaultUsdToBdtRate: number;
  defaultVatRatePct: number;
  defaultTdsRatePct: number;
  defaultVdsRatePct: number;
  costingMethod: 'Weighted Average Cost' | 'FIFO';
  bankName: string;
  bankBranch: string;
  bankAccountNo: string;
  bankSwift: string;
  documentNumbers: DocumentNumberConfig;
  retailers: string[];
  customers: CustomerMaster[];
  fieldCustomizations?: Record<string, { hidden?: boolean; readOnly?: boolean; mandatory?: boolean }>;
}

export interface ErpDatabaseState {
  artworks: ArtworkItem[];
  priceBook: PriceBookItem[];
  productOptions: ProductOptionMaster[];
  retailerMasters: RetailerMaster[];
  supplierMasters: SupplierMaster[];
  warehouses: WarehouseMaster[];
  customerPIs: CustomerPI[];
  purchaseRequisitions: PurchaseRequisition[];
  supplierPOs: SupplierPO[];
  grnStock: GrnRecord[];
  qualityInspections: QualityInspection[];
  stockMovements: StockMovement[];
  stockReservations: StockReservation[];
  supplierBills: SupplierBill[];
  supplierPayments: SupplierPayment[];
  deliveryChallans: DeliveryChallan[];
  customerInvoices: CustomerInvoice[];
  customerReceipts: CustomerReceipt[];
  vehicles: VehicleMaster[];
  users: ErpUser[];
  activeUserId: string;
  approvalLimits: ApprovalLimitConfig[];
  auditLogs: AuditLogEntry[];
  importBatches: ImportBatchRecord[];
  settings: ErpSettings;
}

export type ApprovalRequestStatus = 'Pending' | 'Approved' | 'Rejected';

export type ApprovalRequestType = 'PRICE_BOOK_CHANGE' | 'PI_REVISION' | 'PO_CHANGE';

export interface ApprovalRequestDiffItem {
  section: string;
  field: string;
  oldValue: string;
  newValue: string;
  highlight?: boolean;
}

export interface ErpApprovalRequest {
  id: string;
  requestType: ApprovalRequestType;
  status: ApprovalRequestStatus;
  documentId: string;
  documentRef: string;
  poNumber?: string;
  piNumber?: string;
  supplierName?: string;
  customerName?: string;
  retailer?: string;
  title: string;
  summary: string;
  reason: string;
  changes: ApprovalRequestDiffItem[];
  requestedBy: string;
  requestedByRole: ErpRole;
  requestedAt: string;
  reviewedBy?: string;
  reviewedByRole?: ErpRole;
  reviewedAt?: string;
  decisionRemarks?: string;
  targetModule: ModuleKey;
}

export type ModuleKey =
  | 'dashboard'
  | 'pi-traceability'
  | 'master-data'
  | 'artwork'
  | 'pricebook'
  | 'customer-pi'
  | 'order-analysis'
  | 'pending-po-orders'
  | 'po-issue'
  | 'purchase-req'
  | 'supplier-po'
  | 'goods-inventory'
  | 'stock-report'
  | 'grn-stock'
  | 'supplier-bills'
  | 'supplier-payments'
  | 'delivery-challan'
  | 'delivery-report'
  | 'challan-status'
  | 'customer-invoices'
  | 'reports'
  | 'super-admin'
  | 'admin-center'
  | 'app-settings';
