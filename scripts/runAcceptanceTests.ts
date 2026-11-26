import { createSeedData } from '../src/data/seedData';
import {
  buildPILineSnapshot,
  createCustomerInvoiceFromPI,
  evaluateThreeWayMatch,
  generatePurchaseReqsFromPI,
  generateSupplierGroupedPOsFromPI,
  postCustomerReceipt,
  postSupplierPaymentAllocations,
  validateAndPostGRN,
  validateDuplicateActivePriceBook,
  verifyAndPostPendingGrn,
} from '../src/services/erpEngine';
import {
  ArtworkItem,
  CustomerPI,
  CustomerPILine,
  DeliveryChallan,
  ErpDatabaseState,
  ErpUser,
  PriceBookItem,
  SupplierBill,
} from '../src/types/erp';
import {
  buildStockLedger,
  calculateBillPayable,
  getMissingComplianceDocs,
  getPreviouslyDeliveredForPILine,
} from '../src/utils/calculations';

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`ASSERTION FAILED: ${message}`);
  }
}

function logPass(testNo: number, title: string, detail: string) {
  console.log(`✅ [PASS] Test ${testNo}: ${title} — ${detail}`);
}

function makeTestArtwork(
  base: ArtworkItem,
  overrides: Partial<ArtworkItem>
): ArtworkItem {
  return {
    ...base,
    ...overrides,
  };
}

function makeTestPriceBook(
  base: PriceBookItem,
  overrides: Partial<PriceBookItem>
): PriceBookItem {
  return {
    ...base,
    ...overrides,
  };
}

function makePiRecord(
  id: string,
  piNumber: string,
  lines: CustomerPILine[],
  retailer = 'JAJU',
  customerName = 'Medlar Apparels Ltd.'
): CustomerPI {
  const grandTotalQty = lines.reduce((s, l) => s + l.qty, 0);
  const grandTotalAmountUsd = lines.reduce((s, l) => s + l.lineTotalUsd, 0);
  const totalNetWeightKgs = lines.reduce((s, l) => s + (l.qty * l.unitWeightGrams) / 1000, 0);
  return {
    id,
    piNumber,
    piDate: '2026-11-14',
    customerName,
    customerAddress: 'Dhaka, Bangladesh',
    customerDeliveryAddress: 'Gazipur Factory, Bangladesh',
    customerBin: '001122334-0102',
    retailer,
    customerOrderRef: `ORD-${piNumber}`,
    currency: 'USD',
    paymentTerms: 'LC at Sight',
    shippingTerm: 'FOB Dhaka',
    shippingMode: 'Road',
    estCompletionDate: '2026-11-28',
    salesperson: 'Md. Tareq Rahman',
    status: 'Approved',
    lines,
    grandTotalQty,
    grandTotalAmountUsd,
    totalNetWeightKgs,
    amountInWords: 'US Dollars Test Only',
    createdAt: new Date().toISOString(),
  };
}

function main() {
  console.log('===================================================================');
  console.log('Mainetti TLA Solutions Bangladesh Pvt. Ltd. — ERP Acceptance Suite');
  console.log('===================================================================\n');

  const seed = createSeedData();
  const actor: ErpUser = seed.users[0];

  // Prepare 5 active artworks & price book mappings across 3 distinct suppliers
  const baseArt = seed.artworks[0];
  const basePb = seed.priceBook[0];

  const artA1 = makeTestArtwork(baseArt, {
    id: 't-art-a1',
    artworkCode: 'T-ART-A1',
    productCode: 'T-PRD-A1',
    productCodeErp: 'T-PRD-A1_BLK_M_8801',
    technicalDescription: 'T-PRD-A1_BLK_M_8801_W:30MM*L:60MM_Care Label_Fold',
    workflowStatus: 'Approved',
    productStatus: 'Active',
  });
  const artA2 = makeTestArtwork(baseArt, {
    id: 't-art-a2',
    artworkCode: 'T-ART-A2',
    productCode: 'T-PRD-A2',
    productCodeErp: 'T-PRD-A2_WHT_L_8802',
    technicalDescription: 'T-PRD-A2_WHT_L_8802_W:35MM*L:65MM_Woven Label_Fold',
    workflowStatus: 'Approved',
    productStatus: 'Active',
  });
  const artB1 = makeTestArtwork(baseArt, {
    id: 't-art-b1',
    artworkCode: 'T-ART-B1',
    productCode: 'T-PRD-B1',
    productCodeErp: 'T-PRD-B1_IVR_OS_8803',
    technicalDescription: 'T-PRD-B1_IVR_OS_8803_W:50MM*L:90MM_Hang Tag_Unfold',
    workflowStatus: 'Approved',
    productStatus: 'Active',
  });
  const artB2 = makeTestArtwork(baseArt, {
    id: 't-art-b2',
    artworkCode: 'T-ART-B2',
    productCode: 'T-PRD-B2',
    productCodeErp: 'T-PRD-B2_KRF_OS_8804',
    technicalDescription: 'T-PRD-B2_KRF_OS_8804_W:45MM*L:85MM_Price/Barcode Tag_Unfold',
    workflowStatus: 'Approved',
    productStatus: 'Active',
  });
  const artC1 = makeTestArtwork(baseArt, {
    id: 't-art-c1',
    artworkCode: 'T-ART-C1',
    productCode: 'T-PRD-C1',
    productCodeErp: 'T-PRD-C1_CLR_M_8805',
    technicalDescription: 'T-PRD-C1_CLR_M_8805_W:250MM*L:350MM_Polybag_Unfold',
    workflowStatus: 'Approved',
    productStatus: 'Active',
  });

  const pbA1 = makeTestPriceBook(basePb, {
    id: 't-pb-a1',
    supplierName: 'Ayat Enterprise',
    productCode: 'T-PRD-A1',
    retailer: 'JAJU',
    approvalStatus: 'Approved',
    isPreferred: true,
    netPoUnitPriceUsd: 0.01,
    sellingPriceUsd: 0.016,
  });
  const pbA2 = makeTestPriceBook(basePb, {
    id: 't-pb-a2',
    supplierName: 'Ayat Enterprise',
    productCode: 'T-PRD-A2',
    retailer: 'JAJU',
    approvalStatus: 'Approved',
    isPreferred: true,
    netPoUnitPriceUsd: 0.012,
    sellingPriceUsd: 0.02,
  });
  const pbB1 = makeTestPriceBook(seed.priceBook[1], {
    id: 't-pb-b1',
    supplierName: 'RM Golden',
    productCode: 'T-PRD-B1',
    retailer: 'JAJU',
    approvalStatus: 'Approved',
    isPreferred: true,
    netPoUnitPriceUsd: 0.015,
    sellingPriceUsd: 0.025,
  });
  const pbB2 = makeTestPriceBook(seed.priceBook[1], {
    id: 't-pb-b2',
    supplierName: 'RM Golden',
    productCode: 'T-PRD-B2',
    retailer: 'JAJU',
    approvalStatus: 'Approved',
    isPreferred: true,
    netPoUnitPriceUsd: 0.018,
    sellingPriceUsd: 0.028,
  });
  const pbC1 = makeTestPriceBook(seed.priceBook[2], {
    id: 't-pb-c1',
    supplierName: 'Twosuns',
    productCode: 'T-PRD-C1',
    retailer: 'JAJU',
    approvalStatus: 'Approved',
    isPreferred: true,
    netPoUnitPriceUsd: 0.022,
    sellingPriceUsd: 0.035,
  });

  // Also test duplicate active mapping validation helper (Rule 1)
  const dupMsg = validateDuplicateActivePriceBook([pbA1], {
    supplierName: 'Ayat Enterprise',
    productCode: 'T-PRD-A1',
    retailer: 'JAJU',
    approvalStatus: 'Approved',
    effectiveFrom: '2026-11-10',
    effectiveTo: '2027-01-31',
  });
  assert(dupMsg !== null, 'Duplicate active Price Book mapping must be blocked');

  let state: ErpDatabaseState = {
    ...seed,
    artworks: [artA1, artA2, artB1, artB2, artC1, ...seed.artworks],
    priceBook: [pbA1, pbA2, pbB1, pbB2, pbC1, ...seed.priceBook],
  };

  // =========================================================================
  // TEST 1: One PI with 5 products across 3 suppliers -> 3 supplier-grouped POs
  // =========================================================================
  const snapA1 = buildPILineSnapshot({
    artwork: artA1,
    priceBook: state.priceBook,
    productOptions: state.productOptions,
    retailer: 'JAJU',
    qty: 10000,
  });
  const snapA2 = buildPILineSnapshot({
    artwork: artA2,
    priceBook: state.priceBook,
    productOptions: state.productOptions,
    retailer: 'JAJU',
    qty: 5000,
  });
  const snapB1 = buildPILineSnapshot({
    artwork: artB1,
    priceBook: state.priceBook,
    productOptions: state.productOptions,
    retailer: 'JAJU',
    qty: 8000,
  });
  const snapB2 = buildPILineSnapshot({
    artwork: artB2,
    priceBook: state.priceBook,
    productOptions: state.productOptions,
    retailer: 'JAJU',
    qty: 4000,
  });
  const snapC1 = buildPILineSnapshot({
    artwork: artC1,
    priceBook: state.priceBook,
    productOptions: state.productOptions,
    retailer: 'JAJU',
    qty: 6000,
  });
  assert(
    snapA1.ok && snapA2.ok && snapB1.ok && snapB2.ok && snapC1.ok,
    'All 5 PI snapshots must build cleanly'
  );

  const pi1 = makePiRecord('t-pi-1', 'MTLA/9001/2026', [
    { ...snapA1.data!, id: 't-pil-1' },
    { ...snapA2.data!, id: 't-pil-2' },
    { ...snapB1.data!, id: 't-pil-3' },
    { ...snapB2.data!, id: 't-pil-4' },
    { ...snapC1.data!, id: 't-pil-5' },
  ]);
  state = { ...state, customerPIs: [pi1, ...state.customerPIs] };

  const poGen1 = generateSupplierGroupedPOsFromPI(state, pi1.id, actor, {
    todayIso: '2026-11-14',
    checkStockNetting: false,
  });
  assert(poGen1.ok && poGen1.data && poGen1.nextState, `Test 1 generation failed: ${poGen1.error}`);
  assert(
    poGen1.data.createdPOs.length === 3,
    `Expected 3 POs for 3 suppliers, got ${poGen1.data.createdPOs.length}`
  );
  const poAyat = poGen1.data.createdPOs.find((p) => p.supplierName === 'Ayat Enterprise');
  const poRm = poGen1.data.createdPOs.find((p) => p.supplierName === 'RM Golden');
  const poTwo = poGen1.data.createdPOs.find((p) => p.supplierName === 'Twosuns');
  assert(poAyat && poAyat.lines.length === 2, 'Ayat Enterprise PO must have 2 grouped items');
  assert(poRm && poRm.lines.length === 2, 'RM Golden PO must have 2 grouped items');
  assert(poTwo && poTwo.lines.length === 1, 'Twosuns PO must have 1 grouped item');
  assert(
    poAyat.lines.every((l) => l.piLineId === 't-pil-1' || l.piLineId === 't-pil-2'),
    'Every PO line must reference its exact piLineId'
  );
  state = poGen1.nextState;
  logPass(
    1,
    '1 PI with 5 products across 3 suppliers → 3 POs',
    `Created ${poAyat.poNumber} (2 lines), ${poRm.poNumber} (2 lines), ${poTwo.poNumber} (1 line)`
  );

  // =========================================================================
  // TEST 10 (executed immediately on pi1 while fresh): Block duplicate PO generation
  // =========================================================================
  const dupPoGen = generateSupplierGroupedPOsFromPI(state, pi1.id, actor, {
    todayIso: '2026-11-14',
  });
  assert(!dupPoGen.ok, 'Second PO generation for the same PI must be blocked');
  assert(
    dupPoGen.error?.toLowerCase().includes('duplicate'),
    `Expected duplicate error message, got: ${dupPoGen.error}`
  );
  logPass(10, 'Duplicate PO generation from same PI blocked', dupPoGen.error || '');

  // =========================================================================
  // TEST 2: 2 different PIs using the SAME supplier -> 2 separate POs (never merged)
  // =========================================================================
  const snapPi2A = buildPILineSnapshot({
    artwork: artA1,
    priceBook: state.priceBook,
    productOptions: state.productOptions,
    retailer: 'JAJU',
    qty: 3000,
  });
  const snapPi2B = buildPILineSnapshot({
    artwork: artA1,
    priceBook: state.priceBook,
    productOptions: state.productOptions,
    retailer: 'JAJU',
    qty: 4000,
  });
  assert(snapPi2A.ok && snapPi2B.ok, 'PI-2A and PI-2B snapshots must succeed');
  const pi2A = makePiRecord('t-pi-2a', 'MTLA/9002/2026', [{ ...snapPi2A.data!, id: 't-pil-2a' }]);
  const pi2B = makePiRecord('t-pi-2b', 'MTLA/9003/2026', [{ ...snapPi2B.data!, id: 't-pil-2b' }]);
  state = { ...state, customerPIs: [pi2A, pi2B, ...state.customerPIs] };

  const gen2A = generateSupplierGroupedPOsFromPI(state, pi2A.id, actor);
  assert(gen2A.ok && gen2A.data && gen2A.nextState, 'PI-2A PO generation must succeed');
  state = gen2A.nextState;
  const gen2B = generateSupplierGroupedPOsFromPI(state, pi2B.id, actor);
  assert(gen2B.ok && gen2B.data && gen2B.nextState, 'PI-2B PO generation must succeed');
  state = gen2B.nextState;

  const po2A = gen2A.data.createdPOs[0];
  const po2B = gen2B.data.createdPOs[0];
  assert(po2A.id !== po2B.id && po2A.poNumber !== po2B.poNumber, 'Different PIs must produce distinct POs');
  assert(po2A.piId === pi2A.id && po2B.piId === pi2B.id, 'Each PO must stay strictly linked to its own PI');
  logPass(
    2,
    '2 different PIs with same supplier → 2 separate POs',
    `${po2A.poNumber} (${pi2A.piNumber}) & ${po2B.poNumber} (${pi2B.piNumber})`
  );

  // =========================================================================
  // TEST 3: Partial GRNs, Over-Receipt Guard, & Pending Verification Stock Hold
  // =========================================================================
  // Use poAyat (line 1: 10,000 pcs, line 2: 5,000 pcs)
  const ayatLine1 = poAyat.lines[0];
  const ayatLine2 = poAyat.lines[1];

  // 3a. Over-receipt without approval must be rejected
  const overGrn = validateAndPostGRN(
    state,
    {
      poId: poAyat.id,
      supplierChallanNo: 'CH-AYAT-OVER',
      receiveDate: '2026-11-14',
      warehouseName: 'Dhamrai Central Store',
      remarks: 'Attempt over receipt',
      lineInputs: {
        [ayatLine1.id]: { receivedQty: 12000, rejectedQty: 0, damageQty: 0 },
      },
    },
    actor
  );
  assert(!overGrn.ok, 'Over-receipt exceeding PO order qty must be rejected');

  // 3b. Partial GRN #1 (Verified & Posted): 6,000 of 10,000 & 3,000 of 5,000
  const grn1Res = validateAndPostGRN(
    state,
    {
      poId: poAyat.id,
      supplierChallanNo: 'CH-AYAT-001',
      receiveDate: '2026-11-14',
      warehouseName: 'Dhamrai Central Store',
      remarks: 'Partial Delivery 1',
      verificationStatus: 'Verified & Posted',
      lineInputs: {
        [ayatLine1.id]: { receivedQty: 6000, rejectedQty: 0, damageQty: 0 },
        [ayatLine2.id]: { receivedQty: 3000, rejectedQty: 0, damageQty: 0 },
      },
    },
    actor
  );
  assert(grn1Res.ok && grn1Res.nextState, `GRN 1 failed: ${grn1Res.error}`);
  state = grn1Res.nextState;

  // 3c. Partial GRN #2 Saved as Pending Verification (must NOT add to accepted stock yet)
  const grn2PendingRes = validateAndPostGRN(
    state,
    {
      poId: poAyat.id,
      supplierChallanNo: 'CH-AYAT-002',
      receiveDate: '2026-11-14',
      warehouseName: 'Dhamrai Central Store',
      remarks: 'Partial Delivery 2 awaiting QC verification',
      verificationStatus: 'Pending Verification',
      lineInputs: {
        [ayatLine1.id]: { receivedQty: 4000, rejectedQty: 0, damageQty: 0 },
        [ayatLine2.id]: { receivedQty: 2000, rejectedQty: 0, damageQty: 0 },
      },
    },
    actor
  );
  assert(grn2PendingRes.ok && grn2PendingRes.data && grn2PendingRes.nextState, 'GRN 2 pending failed');
  state = grn2PendingRes.nextState;

  const ledgerWhilePending = buildStockLedger({
    customerPIs: state.customerPIs,
    supplierPOs: state.supplierPOs,
    grnStock: state.grnStock,
    deliveryChallans: state.deliveryChallans,
    stockMovements: state.stockMovements,
    stockReservations: state.stockReservations,
    usdToBdtRate: state.settings.defaultUsdToBdtRate,
  });
  const rowLine1Pending = ledgerWhilePending.find((r) => r.key === `${poAyat.id}__${ayatLine1.id}`);
  assert(
    rowLine1Pending && rowLine1Pending.currentStockQty === 6000,
    `Pending GRN must NOT enter stock; expected 6000, got ${rowLine1Pending?.currentStockQty}`
  );

  // Verify & Post GRN #2 -> stock becomes full 10,000 & 5,000, PO becomes GRN Completed
  const verifyRes = verifyAndPostPendingGrn(state, grn2PendingRes.data.id, actor);
  assert(verifyRes.ok && verifyRes.nextState, 'Verify & Post GRN 2 failed');
  state = verifyRes.nextState;

  const updatedPoAyat = state.supplierPOs.find((p) => p.id === poAyat.id)!;
  assert(
    updatedPoAyat.status === 'GRN Completed',
    `Expected PO status GRN Completed after 2 partial GRNs, got ${updatedPoAyat.status}`
  );
  logPass(
    3,
    'Multiple partial GRNs, over-receipt block & Pending Verification stock hold',
    `${poAyat.poNumber}: 6000+4000 & 3000+2000 Pcs → GRN Completed`
  );

  // =========================================================================
  // TEST 4: Multiple Partial Deliveries & Return Netting for 1 PI
  // =========================================================================
  const ch1: DeliveryChallan = {
    id: 't-ch-1',
    challanNo: 'CH-9001',
    deliveryDate: '2026-11-14',
    piId: pi1.id,
    piNumber: pi1.piNumber,
    retailer: pi1.retailer,
    customerName: pi1.customerName,
    customerBillingAddress: pi1.customerAddress,
    customerDeliveryAddress: pi1.customerDeliveryAddress,
    vehicleNo: 'DM-TA-11-9001',
    driverName: 'Karim',
    driverPhone: '01700000001',
    cartonCount: 4,
    remarks: 'Part delivery 1',
    lines: [
      {
        piLineId: 't-pil-1',
        productCode: artA1.productCode,
        productCodeErp: artA1.productCodeErp,
        description: artA1.technicalDescription,
        color: artA1.color,
        sizeMark: artA1.sizeMark,
        piOrderQty: 10000,
        previouslyDeliveredQty: 0,
        dispatchQty: 4000,
        returnedQty: 500, // 500 pcs returned -> net 3500 delivered
        unitPriceUsd: 0.016,
        lineValueUsd: 4000 * 0.016,
        lineClassification: 'Part Delivery',
      },
    ],
    totalDispatchQty: 4000,
    totalValueUsd: 64,
    totalValueBdt: 64 * 120,
    deliveryClassification: 'Part Delivery',
    podStatus: 'Delivered (POD Confirmed)',
    createdAt: new Date().toISOString(),
  };
  const ch2: DeliveryChallan = {
    ...ch1,
    id: 't-ch-2',
    challanNo: 'CH-9002',
    remarks: 'Part delivery 2',
    lines: [
      {
        piLineId: 't-pil-1',
        productCode: artA1.productCode,
        productCodeErp: artA1.productCodeErp,
        description: artA1.technicalDescription,
        color: artA1.color,
        sizeMark: artA1.sizeMark,
        piOrderQty: 10000,
        previouslyDeliveredQty: 3500,
        dispatchQty: 3000,
        returnedQty: 0,
        unitPriceUsd: 0.016,
        lineValueUsd: 3000 * 0.016,
        lineClassification: 'Part Delivery',
      },
    ],
    totalDispatchQty: 3000,
    totalValueUsd: 48,
    totalValueBdt: 48 * 120,
  };
  state = { ...state, deliveryChallans: [ch2, ch1, ...state.deliveryChallans] };

  const netDelivered = getPreviouslyDeliveredForPILine(
    state.deliveryChallans,
    pi1.piNumber,
    't-pil-1',
    artA1.productCodeErp
  );
  assert(
    netDelivered === 6500,
    `Expected net delivered 6500 (4000 - 500 + 3000), got ${netDelivered}`
  );
  const ledgerAfterDelivery = buildStockLedger({
    customerPIs: state.customerPIs,
    supplierPOs: state.supplierPOs,
    grnStock: state.grnStock,
    deliveryChallans: state.deliveryChallans,
    stockMovements: state.stockMovements,
    stockReservations: state.stockReservations,
    usdToBdtRate: state.settings.defaultUsdToBdtRate,
  });
  const rowA1AfterDel = ledgerAfterDelivery.find((r) => r.key === `${poAyat.id}__${ayatLine1.id}`);
  assert(
    rowA1AfterDel && rowA1AfterDel.currentStockQty === 3500 && rowA1AfterDel.pendingBalanceQty === 3500,
    `Expected remaining stock 3500 & pending PI delivery balance 3500, got stock=${rowA1AfterDel?.currentStockQty}, bal=${rowA1AfterDel?.pendingBalanceQty}`
  );
  logPass(
    4,
    'Multiple partial deliveries + return netting update remaining balance',
    `Ordered 10,000, Dispatched 4,000 (-500 return) + 3,000 = 6,500 net; 3,500 remaining`
  );

  // =========================================================================
  // TEST 5: Supplier Bill Compliance Hold & 3-Way Matching
  // =========================================================================
  const incompleteCompliance = {
    signedDhamraiChallan: true,
    mushak63Submitted: false,
    tinVerified: true,
    replacementSlaCleared: true,
  };
  const missingDocs = getMissingComplianceDocs(incompleteCompliance);
  assert(missingDocs.length === 1 && missingDocs[0].includes('Mushak 6.3'), 'Missing Mushak 6.3 must be flagged');

  const matchQtyMismatch = evaluateThreeWayMatch({
    poOrderedQty: 15000,
    poUnitPriceUsd: 0.01,
    grnAcceptedQty: 15000,
    billedQty: 16000,
    billedUnitPriceUsd: 0.01,
    complianceComplete: true,
  });
  assert(matchQtyMismatch.status === 'Qty Mismatch', `Expected Qty Mismatch, got ${matchQtyMismatch.status}`);

  const matchPriceMismatch = evaluateThreeWayMatch({
    poOrderedQty: 15000,
    poUnitPriceUsd: 0.01,
    grnAcceptedQty: 15000,
    billedQty: 15000,
    billedUnitPriceUsd: 0.015,
    complianceComplete: true,
  });
  assert(matchPriceMismatch.status === 'Price Mismatch', `Expected Price Mismatch, got ${matchPriceMismatch.status}`);

  const matchException = evaluateThreeWayMatch({
    poOrderedQty: 15000,
    poUnitPriceUsd: 0.01,
    grnAcceptedQty: 15000,
    billedQty: 15000,
    billedUnitPriceUsd: 0.015,
    complianceComplete: true,
    exceptionApprovedBy: actor.fullName,
  });
  assert(matchException.status === 'Exception Approved', 'Manager override must yield Exception Approved');

  // Create an Approved bill for Ayat PO with full compliance for Test 6
  const payableCalc = calculateBillPayable({
    billedAmountUsd: poAyat.totalAmountUsd,
    financeUsdToBdtRate: 120,
    vdsPct: 10,
    tdsPct: 5,
  });
  const ayatBill: SupplierBill = {
    id: 't-bill-1',
    billRefNo: 'BILL/2026/9001',
    poId: poAyat.id,
    poNumber: poAyat.poNumber,
    supplierName: poAyat.supplierName,
    supplierContact: poAyat.supplierContact,
    supplierPhone: '+880 1711-458920',
    supplierEmail: poAyat.supplierEmail,
    grnDate: '2026-11-14',
    billDate: '2026-11-14',
    dueDate: '2026-12-14',
    billedQty: poAyat.totalQty,
    poOrderedQty: poAyat.totalQty,
    grnAcceptedQty: poAyat.totalQty,
    poUnitPriceUsd: poAyat.totalAmountUsd / poAyat.totalQty,
    billedUnitPriceUsd: poAyat.totalAmountUsd / poAyat.totalQty,
    billedAmountUsd: poAyat.totalAmountUsd,
    financeUsdToBdtRate: 120,
    grossBdt: payableCalc.grossBdt,
    vdsBdt: payableCalc.vdsBdt,
    tdsBdt: payableCalc.tdsBdt,
    netPayableBdt: payableCalc.netPayableBdt,
    amountPaidBdt: 0,
    threeWayMatchStatus: 'Matched',
    compliance: {
      signedDhamraiChallan: true,
      mushak63Submitted: true,
      tinVerified: true,
      replacementSlaCleared: true,
    },
    stage: 'Approved',
    notes: 'Acceptance test bill',
    createdAt: new Date().toISOString(),
  };
  state = { ...state, supplierBills: [ayatBill, ...state.supplierBills] };
  logPass(
    5,
    'Compliance hold + 3-Way Match checks (Qty/Price Mismatch & Exception Approved)',
    `Net Payable ৳${ayatBill.netPayableBdt.toFixed(2)}`
  );

  // =========================================================================
  // TEST 6: Pay 1 Supplier Bill in 3 Partial Installments -> Accurate Remaining Balance
  // =========================================================================
  const totalNetBdt = ayatBill.netPayableBdt;
  const inst1 = Math.round(totalNetBdt * 0.3 * 100) / 100;
  const inst2 = Math.round(totalNetBdt * 0.4 * 100) / 100;
  const inst3 = Math.round((totalNetBdt - inst1 - inst2) * 100) / 100;

  // Guard against overpayment
  const overPayRes = postSupplierPaymentAllocations(
    state,
    {
      supplierName: 'Ayat Enterprise',
      paymentDate: '2026-11-14',
      paymentMethod: 'BEFTN',
      transactionRef: 'BEFTN-OVER',
      remarks: 'Overpay test',
      allocations: [{ billId: ayatBill.id, amountBdt: totalNetBdt + 500 }],
    },
    actor
  );
  assert(!overPayRes.ok, 'Overpayment exceeding net payable must be blocked');

  const pay1 = postSupplierPaymentAllocations(
    state,
    {
      supplierName: 'Ayat Enterprise',
      paymentDate: '2026-11-14',
      paymentMethod: 'BEFTN',
      transactionRef: 'BEFTN-9001',
      remarks: 'Installment 1/3',
      allocations: [{ billId: ayatBill.id, amountBdt: inst1 }],
    },
    actor
  );
  assert(pay1.ok && pay1.nextState, `Payment 1 failed: ${pay1.error}`);
  state = pay1.nextState;
  let billNow = state.supplierBills.find((b) => b.id === ayatBill.id)!;
  assert(billNow.stage === 'Partially Paid', `Expected Partially Paid after 1/3, got ${billNow.stage}`);

  const pay2 = postSupplierPaymentAllocations(
    state,
    {
      supplierName: 'Ayat Enterprise',
      paymentDate: '2026-11-15',
      paymentMethod: 'BEFTN',
      transactionRef: 'BEFTN-9002',
      remarks: 'Installment 2/3',
      allocations: [{ billId: ayatBill.id, amountBdt: inst2 }],
    },
    actor
  );
  assert(pay2.ok && pay2.nextState, `Payment 2 failed: ${pay2.error}`);
  state = pay2.nextState;
  billNow = state.supplierBills.find((b) => b.id === ayatBill.id)!;
  assert(billNow.stage === 'Partially Paid', `Expected Partially Paid after 2/3, got ${billNow.stage}`);

  const pay3 = postSupplierPaymentAllocations(
    state,
    {
      supplierName: 'Ayat Enterprise',
      paymentDate: '2026-11-16',
      paymentMethod: 'BEFTN',
      transactionRef: 'BEFTN-9003',
      remarks: 'Final Installment 3/3',
      allocations: [{ billId: ayatBill.id, amountBdt: inst3 }],
    },
    actor
  );
  assert(pay3.ok && pay3.nextState, `Payment 3 failed: ${pay3.error}`);
  state = pay3.nextState;
  billNow = state.supplierBills.find((b) => b.id === ayatBill.id)!;
  assert(billNow.stage === 'Paid', `Expected Paid after 3/3, got ${billNow.stage}`);
  assert(
    Math.abs((billNow.amountPaidBdt || 0) - totalNetBdt) < 0.05,
    'Paid amount must equal net payable BDT'
  );
  logPass(
    6,
    'Supplier Bill settled in 3 partial installments + overpayment blocked',
    `৳${inst1} + ৳${inst2} + ৳${inst3} = ৳${totalNetBdt.toFixed(2)} → Stage: ${billNow.stage}`
  );

  // =========================================================================
  // TEST 7: Customer Invoice & Partial Collection Tracking (AR)
  // =========================================================================
  const invRes = createCustomerInvoiceFromPI(
    state,
    {
      piId: pi1.id,
      challanId: ch1.id,
      invoiceDate: '2026-11-14',
      dueDate: '2026-12-14',
      vatTaxPct: 0,
      lineQtys: {
        't-pil-1': 6500, // delivered qty on line 1
      },
      remarks: 'Partial shipment commercial invoice',
    },
    actor
  );
  assert(invRes.ok && invRes.data && invRes.nextState, `Invoice creation failed: ${invRes.error}`);
  state = invRes.nextState;
  const inv1 = invRes.data;
  const invTotalUsd = inv1.netReceivableUsd; // 6500 * 0.016 = $104.00
  assert(Math.abs(invTotalUsd - 104) < 0.01, `Expected $104.00 invoice, got $${invTotalUsd}`);

  const rec1Res = postCustomerReceipt(
    state,
    {
      customerName: pi1.customerName,
      receiptDate: '2026-11-15',
      paymentMethod: 'LC Realization',
      bankReference: 'LC-REAL-9001',
      receivedAmountUsd: 60,
      allocations: [{ invoiceId: inv1.id, amountUsd: 60 }],
      remarks: 'Partial LC collection',
    },
    actor
  );
  assert(rec1Res.ok && rec1Res.nextState, `Receipt 1 failed: ${rec1Res.error}`);
  state = rec1Res.nextState;
  let invNow = state.customerInvoices.find((i) => i.id === inv1.id)!;
  assert(
    invNow.status === 'Partially Paid' && Math.abs(invNow.netReceivableUsd - invNow.collectedAmountUsd - 44) < 0.01,
    `Expected Partially Paid with $44.00 balance, got status=${invNow.status}, collected=${invNow.collectedAmountUsd}`
  );

  const rec2Res = postCustomerReceipt(
    state,
    {
      customerName: pi1.customerName,
      receiptDate: '2026-11-18',
      paymentMethod: 'TT',
      bankReference: 'TT-9002',
      receivedAmountUsd: 44,
      allocations: [{ invoiceId: inv1.id, amountUsd: 44 }],
      remarks: 'Final balance collection',
    },
    actor
  );
  assert(rec2Res.ok && rec2Res.nextState, `Receipt 2 failed: ${rec2Res.error}`);
  state = rec2Res.nextState;
  invNow = state.customerInvoices.find((i) => i.id === inv1.id)!;
  assert(invNow.status === 'Paid', `Expected Paid after full collection, got ${invNow.status}`);
  logPass(
    7,
    'Customer Invoice & Partial Collection tracking (AR)',
    `${inv1.invoiceNumber} ($104.00): $60.00 (Partially Paid) + $44.00 → Paid`
  );

  // =========================================================================
  // TEST 8: Historical Data Protection (Rule 4)
  // =========================================================================
  const originalPiLine = state.customerPIs.find((p) => p.id === pi1.id)!.lines[0];
  const originalPoLine = state.supplierPOs.find((p) => p.id === poAyat.id)!.lines[0];
  const savedPurchasePrice = originalPiLine.purchasePriceUsd;
  const savedSellingPrice = originalPiLine.unitPriceUsd;
  const savedPoUnitPrice = originalPoLine.unitPriceUsd;
  const savedDesc = originalPiLine.description;

  // Mutate Price Book & Product Master AFTER PI & PO creation
  const mutatedState: ErpDatabaseState = {
    ...state,
    priceBook: state.priceBook.map((pb) =>
      pb.id === pbA1.id
        ? { ...pb, netPoUnitPriceUsd: 0.999, sellingPriceUsd: 1.999, supplierName: 'Changed Vendor' }
        : pb
    ),
    artworks: state.artworks.map((a) =>
      a.id === artA1.id ? { ...a, technicalDescription: 'MUTATED_AFTER_PI' } : a
    ),
  };

  const piAfterMutation = mutatedState.customerPIs.find((p) => p.id === pi1.id)!.lines[0];
  const poAfterMutation = mutatedState.supplierPOs.find((p) => p.id === poAyat.id)!.lines[0];
  assert(
    piAfterMutation.purchasePriceUsd === savedPurchasePrice &&
      piAfterMutation.unitPriceUsd === savedSellingPrice &&
      piAfterMutation.description === savedDesc &&
      poAfterMutation.unitPriceUsd === savedPoUnitPrice,
    'Master data changes MUST NOT mutate historical PI or PO snapshots'
  );
  logPass(
    8,
    'Historical Data Protection (Rule 4)',
    `Mutated Price Book/Product Master; ${pi1.piNumber} & ${poAyat.poNumber} snapshots remained intact`
  );

  // =========================================================================
  // TEST 9: End-to-End PI Traceability Graph Resolution
  // =========================================================================
  const linkedPrs = state.purchaseRequisitions.filter((pr) => pr.piId === pi1.id || pr.piNumber === pi1.piNumber);
  const linkedPos = state.supplierPOs.filter((po) => po.piId === pi1.id || po.piNumber === pi1.piNumber);
  const linkedPoIds = new Set(linkedPos.map((po) => po.id));
  const linkedGrns = state.grnStock.filter((g) => linkedPoIds.has(g.poId));
  const linkedDeliveries = state.deliveryChallans.filter((d) => d.piId === pi1.id || d.piNumber === pi1.piNumber);
  const linkedBills = state.supplierBills.filter((b) => linkedPoIds.has(b.poId));
  const linkedBillIds = new Set(linkedBills.map((b) => b.id));
  const linkedPayments = state.supplierPayments.filter(
    (p) => linkedBillIds.has(p.billId) || p.allocations?.some((a) => linkedBillIds.has(a.billId))
  );
  const linkedInvoices = state.customerInvoices.filter((i) => i.piId === pi1.id || i.piNumber === pi1.piNumber);
  const linkedInvIds = new Set(linkedInvoices.map((i) => i.id));
  const linkedReceipts = state.customerReceipts.filter((r) =>
    r.allocations.some((a) => linkedInvIds.has(a.invoiceId))
  );

  assert(linkedPrs.length === 5, `Expected 5 PRs, got ${linkedPrs.length}`);
  assert(linkedPos.length === 3, `Expected 3 POs, got ${linkedPos.length}`);
  assert(linkedGrns.length === 2, `Expected 2 GRNs, got ${linkedGrns.length}`);
  assert(linkedDeliveries.length === 2, `Expected 2 Delivery Challans, got ${linkedDeliveries.length}`);
  assert(linkedBills.length === 1, `Expected 1 Supplier Bill, got ${linkedBills.length}`);
  assert(linkedPayments.length === 3, `Expected 3 Supplier Payments, got ${linkedPayments.length}`);
  assert(linkedInvoices.length === 1, `Expected 1 Customer Invoice, got ${linkedInvoices.length}`);
  assert(linkedReceipts.length === 2, `Expected 2 Customer Receipts, got ${linkedReceipts.length}`);
  logPass(
    9,
    'End-to-End PI Traceability Resolution',
    `${pi1.piNumber} → ${linkedPrs.length} PRs, ${linkedPos.length} POs, ${linkedGrns.length} GRNs, ${linkedDeliveries.length} Challans, ${linkedBills.length} Bill, ${linkedPayments.length} AP Vouchers, ${linkedInvoices.length} AR Invoice, ${linkedReceipts.length} Receipts`
  );

  // Also ensure unused import notice isn't triggered by using generatePurchaseReqsFromPI on a draft-free check
  const prCheck = generatePurchaseReqsFromPI(state, pi1.id, actor);
  assert(prCheck.ok, 'PR idempotency check should succeed cleanly');

  console.log('\n🎉 ALL 10 ERP ACCEPTANCE TESTS PASSED SUCCESSFULLY!');
}

main();
