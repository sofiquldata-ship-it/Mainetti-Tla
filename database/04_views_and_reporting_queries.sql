-- ============================================================================
-- STEP 04: REUSABLE VIEWS & MIS REPORTING QUERIES (SQL SERVER EXPRESS)
-- Project : Mainetti TLA Solutions Bangladesh Pvt. Ltd. — Operations ERP
-- Design  : Uses CREATE OR ALTER VIEW so you can edit and re-run anytime
--           without dropping dependencies.
--
-- Views Included:
--   1. erp.vw_Master_AllProductOptions   (Unified view of all 5 Option Master tables)
--   2. erp.vw_DailyDeliveryReport        (Daily Delivery Challan MIS Register)
--   3. erp.vw_StockLedger_Summary        (Real-time Inventory Balance per Product/PI)
--   4. erp.vw_PI_Traceability            (End-to-End PI -> PO -> GRN -> Challan)
--   5. erp.vw_SupplierPayables_Summary   (AP Supplier Bill & Payment Ageing)
--   6. erp.vw_CustomerReceivables_Summary(AR Customer Invoice & Collection Summary)
-- ============================================================================

USE [MainettiTlaErp];
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

-- ----------------------------------------------------------------------------
-- 1. UNIFIED MASTER PRODUCT OPTIONS VIEW
-- Combines all 5 dedicated option master tables cleanly for dropdowns & APIs
-- ----------------------------------------------------------------------------
CREATE OR ALTER VIEW erp.vw_Master_AllProductOptions
AS
    SELECT Id, OptionCode AS Code, N'Label / Product Type' AS Category, TypeName AS Name,
           DefaultHsCode, Description, Status, IsDemo, CreatedAt, UpdatedAt
    FROM erp.Master_LabelProductTypes
    UNION ALL
    SELECT Id, OptionCode AS Code, N'Fold / Finish Type' AS Category, FoldFinishName AS Name,
           DefaultHsCode, Description, Status, IsDemo, CreatedAt, UpdatedAt
    FROM erp.Master_FoldFinishTypes
    UNION ALL
    SELECT Id, OptionCode AS Code, N'Mushak Product Type' AS Category, MushakTypeName AS Name,
           DefaultHsCode, Description, Status, IsDemo, CreatedAt, UpdatedAt
    FROM erp.Master_MushakProductTypes
    UNION ALL
    SELECT Id, OptionCode AS Code, N'Unit of Measure' AS Category, UnitName AS Name,
           DefaultHsCode, Description, Status, IsDemo, CreatedAt, UpdatedAt
    FROM erp.Master_UnitsOfMeasure
    UNION ALL
    SELECT Id, OptionCode AS Code, N'Material / Substrate' AS Category, MaterialName AS Name,
           DefaultHsCode, Description, Status, IsDemo, CreatedAt, UpdatedAt
    FROM erp.Master_MaterialsSubstrates
    UNION ALL
    SELECT Id, OptionCode AS Code, N'Payment Term' AS Category, TermName AS Name,
           DefaultHsCode, Description, Status, IsDemo, CreatedAt, UpdatedAt
    FROM erp.Master_PaymentTerms
    UNION ALL
    SELECT Id, OptionCode AS Code, N'Shipping Term' AS Category, TermName AS Name,
           DefaultHsCode, Description, Status, IsDemo, CreatedAt, UpdatedAt
    FROM erp.Master_ShippingTerms
    UNION ALL
    SELECT Id, OptionCode AS Code, N'Shipping Mode' AS Category, ModeName AS Name,
           DefaultHsCode, Description, Status, IsDemo, CreatedAt, UpdatedAt
    FROM erp.Master_ShippingModes;
GO

-- ----------------------------------------------------------------------------
-- 2. DAILY DELIVERY REPORT & DISPATCH MIS VIEW
-- ----------------------------------------------------------------------------
CREATE OR ALTER VIEW erp.vw_DailyDeliveryReport
AS
    SELECT
        h.Id                      AS ChallanId,
        h.ChallanNo,
        h.GatePassNo,
        h.DeliveryDate,
        h.PiNumber,
        h.Retailer,
        h.CustomerName,
        ISNULL(h.DeliveryToName, h.CustomerName) AS DeliveryToName,
        h.VehicleNo,
        h.DriverName,
        h.CartonCount,
        ISNULL(h.TotalPacketQty, 0) AS TotalPacketQty,
        h.NoOfDelivery,
        h.ProductCategory,
        h.TotalDispatchQty,
        h.TotalValueUsd,
        h.TotalValueBdt,
        h.DeliveryClassification,
        ISNULL(h.PodStatus, N'Dispatched') AS PodStatus,
        h.PodDate,
        h.PodReceivedBy,
        (SELECT COUNT(*) FROM erp.Trans_DeliveryChallan_Lines l WHERE l.ChallanId = h.Id) AS LineItemCount
    FROM erp.Trans_DeliveryChallan_Header h;
GO

-- ----------------------------------------------------------------------------
-- 3. REAL-TIME STOCK LEDGER SUMMARY VIEW
-- ----------------------------------------------------------------------------
CREATE OR ALTER VIEW erp.vw_StockLedger_Summary
AS
    SELECT
        sm.Warehouse,
        sm.PiNumber,
        sm.PoNumber,
        sm.ProductCode,
        sm.ProductCodeErp,
        SUM(sm.InQty)                      AS TotalInQty,
        SUM(sm.OutQty)                     AS TotalOutQty,
        SUM(sm.InQty) - SUM(sm.OutQty)     AS CurrentStockQty,
        AVG(sm.UnitCostUsd)                AS AvgUnitCostUsd,
        CAST((SUM(sm.InQty) - SUM(sm.OutQty)) * AVG(sm.UnitCostUsd) AS DECIMAL(18,4)) AS StockValueUsd,
        MAX(sm.TransactionDate)            AS LastMovementDate
    FROM erp.Trans_StockMovements sm
    GROUP BY
        sm.Warehouse,
        sm.PiNumber,
        sm.PoNumber,
        sm.ProductCode,
        sm.ProductCodeErp;
GO

-- ----------------------------------------------------------------------------
-- 4. END-TO-END PI TRACEABILITY VIEW (PI -> PO -> GRN -> DELIVERY CHALLAN)
-- ----------------------------------------------------------------------------
CREATE OR ALTER VIEW erp.vw_PI_Traceability
AS
    SELECT
        pi.Id                       AS PiId,
        pi.PiNumber,
        pi.PiDate,
        pi.CustomerName,
        pi.Retailer,
        pi.Status                   AS PiStatus,
        pi.GrandTotalQty            AS PiOrderQty,
        pi.GrandTotalAmountUsd      AS PiValueUsd,
        ISNULL(poAgg.PoCount, 0)    AS LinkedPoCount,
        ISNULL(poAgg.PoOrderedQty, 0) AS TotalPoOrderedQty,
        ISNULL(poAgg.PoAmountUsd, 0)  AS TotalPoAmountUsd,
        ISNULL(grnAgg.GrnAcceptedQty, 0) AS TotalGrnAcceptedQty,
        ISNULL(chAgg.DeliveredQty, 0)    AS TotalDeliveredQty,
        ISNULL(chAgg.DeliveredValueUsd, 0) AS TotalDeliveredValueUsd,
        pi.GrandTotalQty - ISNULL(chAgg.DeliveredQty, 0) AS BalanceToDeliverQty
    FROM erp.Trans_CustomerPI_Header pi
    OUTER APPLY (
        SELECT
            COUNT(*)                AS PoCount,
            SUM(p.TotalQty)         AS PoOrderedQty,
            SUM(p.TotalAmountUsd)   AS PoAmountUsd
        FROM erp.Trans_SupplierPO_Header p
        WHERE p.PiNumber = pi.PiNumber AND p.Status <> N'Cancelled'
    ) poAgg
    OUTER APPLY (
        SELECT SUM(g.TotalAcceptedQty) AS GrnAcceptedQty
        FROM erp.Trans_GRN_Header g
        INNER JOIN erp.Trans_SupplierPO_Header p ON p.Id = g.PoId OR p.PoNumber = g.PoNumber
        WHERE p.PiNumber = pi.PiNumber
          AND ISNULL(g.VerificationStatus, N'Verified & Posted') = N'Verified & Posted'
    ) grnAgg
    OUTER APPLY (
        SELECT
            SUM(c.TotalDispatchQty) AS DeliveredQty,
            SUM(c.TotalValueUsd)    AS DeliveredValueUsd
        FROM erp.Trans_DeliveryChallan_Header c
        WHERE c.PiNumber = pi.PiNumber
    ) chAgg;
GO

-- ----------------------------------------------------------------------------
-- 5. ACCOUNTS PAYABLE (SUPPLIER BILLS & OUTSTANDING SUMMARY)
-- ----------------------------------------------------------------------------
CREATE OR ALTER VIEW erp.vw_SupplierPayables_Summary
AS
    SELECT
        b.Id,
        b.BillRefNo,
        b.PoNumber,
        b.SupplierName,
        b.BillDate,
        b.DueDate,
        b.Stage,
        b.ThreeWayMatchStatus,
        b.GrossBdt,
        b.VdsBdt,
        b.TdsBdt,
        b.NetPayableBdt,
        ISNULL(b.AmountPaidBdt, 0) AS AmountPaidBdt,
        b.NetPayableBdt - ISNULL(b.AmountPaidBdt, 0) AS OutstandingPayableBdt
    FROM erp.Trans_SupplierBills b;
GO

-- ----------------------------------------------------------------------------
-- 6. ACCOUNTS RECEIVABLE (CUSTOMER INVOICES & COLLECTIONS SUMMARY)
-- ----------------------------------------------------------------------------
CREATE OR ALTER VIEW erp.vw_CustomerReceivables_Summary
AS
    SELECT
        i.Id,
        i.InvoiceNumber,
        i.PiNumber,
        i.ChallanNo,
        i.CustomerName,
        i.Retailer,
        i.InvoiceDate,
        i.DueDate,
        i.Status,
        i.NetReceivableUsd,
        i.CollectedAmountUsd,
        i.NetReceivableUsd - i.CollectedAmountUsd AS OutstandingReceivableUsd,
        i.NetReceivableBdt
    FROM erp.Trans_CustomerInvoices i;
GO

PRINT 'Step 04 complete: All 6 reporting views created/updated successfully.';
GO
