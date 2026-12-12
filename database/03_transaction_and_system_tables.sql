-- ============================================================================
-- STEP 03: TRANSACTIONAL & SYSTEM TABLES (28 SEPARATE NORMALIZED TABLES)
-- Project : Mainetti TLA Solutions Bangladesh Pvt. Ltd. — Operations ERP
-- Engine  : Microsoft SQL Server Express 2019 / 2022+ (T-SQL)
--
-- Table Groups:
--   A. Sales & Proforma Invoice (PI)   : erp.Trans_CustomerPI_* (4 tables)
--   B. Procurement (PR & Supplier PO)  : erp.Trans_PurchaseRequisitions, erp.Trans_SupplierPO_* (5 tables)
--   C. Store, GRN, QC & Stock Ledger   : erp.Trans_GRN_*, erp.Trans_QualityInspections, erp.Trans_Stock* (5 tables)
--   D. Delivery Challan & Gate Pass    : erp.Trans_DeliveryChallan_* (2 tables)
--   E. Accounts Payable (Bills & Pay)  : erp.Trans_SupplierBills, erp.Trans_SupplierPayment* (3 tables)
--   F. Accounts Receivable (Inv & Rec) : erp.Trans_CustomerInvoice*, erp.Trans_CustomerReceipt* (4 tables)
--   G. System, Settings, Users & Audit : erp.Sys_* (5 tables)
-- ============================================================================

USE [MainettiTlaErp];
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

-- ============================================================================
-- A. CUSTOMER PROFORMA INVOICE (PI) TABLES
-- ============================================================================

IF OBJECT_ID(N'erp.Trans_CustomerPI_Header', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Trans_CustomerPI_Header (
        Id                      NVARCHAR(64)   NOT NULL CONSTRAINT PK_Trans_CustomerPI_Header PRIMARY KEY,
        PiNumber                NVARCHAR(60)   NOT NULL,
        PiDate                  NVARCHAR(30)   NOT NULL,
        CustomerName            NVARCHAR(200)  NOT NULL,
        DeliveryToName          NVARCHAR(200)  NULL,
        CustomerAddress         NVARCHAR(400)  NOT NULL DEFAULT N'',
        CustomerDeliveryAddress NVARCHAR(400)  NOT NULL DEFAULT N'',
        CustomerBin             NVARCHAR(80)   NOT NULL DEFAULT N'',
        Retailer                NVARCHAR(150)  NOT NULL DEFAULT N'',
        CustomerOrderRef        NVARCHAR(160)  NOT NULL DEFAULT N'',
        Currency                NVARCHAR(10)   NOT NULL DEFAULT N'USD',
        PaymentTerms            NVARCHAR(220)  NOT NULL DEFAULT N'',
        ShippingTerm            NVARCHAR(100)  NOT NULL DEFAULT N'',
        ShippingMode            NVARCHAR(100)  NOT NULL DEFAULT N'',
        LeadTimeDays            INT            NULL,
        GlobalDiscountUsd       DECIMAL(16,4)  NULL,
        EstCompletionDate       NVARCHAR(30)   NOT NULL DEFAULT N'',
        Salesperson             NVARCHAR(150)  NOT NULL DEFAULT N'',
        DocumentCost            DECIMAL(16,4)  NULL,
        TransportCost           DECIMAL(16,4)  NULL,
        FreightCost             DECIMAL(16,4)  NULL,
        Status                  NVARCHAR(40)   NOT NULL DEFAULT N'Draft',
        RevisionNo              INT            NULL,
        ApprovedBy              NVARCHAR(150)  NULL,
        ApprovedAt              NVARCHAR(50)   NULL,
        CreatedBy               NVARCHAR(150)  NULL,
        GrandTotalQty           INT            NOT NULL DEFAULT 0,
        GrandTotalAmountUsd     DECIMAL(18,4)  NOT NULL DEFAULT 0,
        TotalNetWeightKgs       DECIMAL(14,4)  NOT NULL DEFAULT 0,
        AmountInWords           NVARCHAR(500)  NOT NULL DEFAULT N'',
        Remarks                 NVARCHAR(500)  NULL,
        CreatedAt               NVARCHAR(50)   NOT NULL DEFAULT N'',
        IsDemo                  BIT            NOT NULL DEFAULT 0,
        UpdatedAtUtc            DATETIME2      NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE UNIQUE INDEX UX_Trans_CustomerPI_Number ON erp.Trans_CustomerPI_Header(PiNumber);
    CREATE INDEX IX_Trans_CustomerPI_StatusDate ON erp.Trans_CustomerPI_Header(Status, PiDate);
END
GO

IF OBJECT_ID(N'erp.Trans_CustomerPI_Lines', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Trans_CustomerPI_Lines (
        Id                    NVARCHAR(64)   NOT NULL CONSTRAINT PK_Trans_CustomerPI_Lines PRIMARY KEY,
        PiId                  NVARCHAR(64)   NOT NULL
                              CONSTRAINT FK_Trans_CustomerPI_Lines_Header
                              REFERENCES erp.Trans_CustomerPI_Header(Id) ON DELETE CASCADE,
        LineOrder             INT            NOT NULL DEFAULT 1,
        ArtworkId             NVARCHAR(64)   NOT NULL DEFAULT N'',
        ArtworkCode           NVARCHAR(100)  NOT NULL DEFAULT N'',
        ProductCode           NVARCHAR(120)  NOT NULL DEFAULT N'',
        ProductCodeErp        NVARCHAR(250)  NOT NULL DEFAULT N'',
        ProductType           NVARCHAR(120)  NULL,
        ProductSize           NVARCHAR(120)  NULL,
        CustomerOrderRef      NVARCHAR(160)  NULL,
        BarcodeNo             NVARCHAR(120)  NULL,
        Description           NVARCHAR(500)  NOT NULL DEFAULT N'',
        Color                 NVARCHAR(120)  NOT NULL DEFAULT N'',
        SizeMark              NVARCHAR(100)  NOT NULL DEFAULT N'',
        Unit                  NVARCHAR(30)   NULL,
        HsCode                NVARCHAR(50)   NOT NULL DEFAULT N'',
        UnitWeightGrams       DECIMAL(12,4)  NOT NULL DEFAULT 0,
        Qty                   INT            NOT NULL DEFAULT 0,
        UnitPriceUsd          DECIMAL(16,6)  NOT NULL DEFAULT 0,
        DiscountPct           DECIMAL(6,2)   NULL,
        TaxPct                DECIMAL(6,2)   NULL,
        DeliverySchedule      NVARCHAR(40)   NULL,
        LineTotalUsd          DECIMAL(18,4)  NOT NULL DEFAULT 0,
        SelectedSupplierName  NVARCHAR(200)  NULL,
        PreferredSupplierName NVARCHAR(200)  NULL,
        PurchasePriceUsd      DECIMAL(16,6)  NULL,
        PurchaseCurrency      NVARCHAR(10)   NULL,
        SupplierOverrideReason NVARCHAR(300) NULL,
        SupplierOverrideBy    NVARCHAR(150)  NULL,
        PriceBookIdSnapshot   NVARCHAR(64)   NULL
    );
    CREATE INDEX IX_Trans_CustomerPI_Lines_PiId ON erp.Trans_CustomerPI_Lines(PiId);
END
GO

IF OBJECT_ID(N'erp.Trans_CustomerPI_Revisions', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Trans_CustomerPI_Revisions (
        RevisionRowId     BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Trans_CustomerPI_Revisions PRIMARY KEY,
        PiId              NVARCHAR(64)   NOT NULL
                          CONSTRAINT FK_Trans_CustomerPI_Revisions_Header
                          REFERENCES erp.Trans_CustomerPI_Header(Id) ON DELETE CASCADE,
        RevisionNo        INT            NOT NULL,
        RevisionDate      NVARCHAR(50)   NOT NULL DEFAULT N'',
        ChangedBy         NVARCHAR(150)  NOT NULL DEFAULT N'',
        Summary           NVARCHAR(500)  NOT NULL DEFAULT N'',
        PreviousAmountUsd DECIMAL(18,4)  NOT NULL DEFAULT 0
    );
    CREATE INDEX IX_Trans_CustomerPI_Revisions_PiId ON erp.Trans_CustomerPI_Revisions(PiId);
END
GO

IF OBJECT_ID(N'erp.Trans_CustomerPI_ApprovalHistory', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Trans_CustomerPI_ApprovalHistory (
        HistoryId      NVARCHAR(64)  NOT NULL CONSTRAINT PK_Trans_CustomerPI_ApprovalHistory PRIMARY KEY,
        PiId           NVARCHAR(64)  NOT NULL
                       CONSTRAINT FK_Trans_CustomerPI_ApprovalHistory_Header
                       REFERENCES erp.Trans_CustomerPI_Header(Id) ON DELETE CASCADE,
        ActionDate     NVARCHAR(50)  NOT NULL DEFAULT N'',
        UserName       NVARCHAR(150) NOT NULL DEFAULT N'',
        UserRole       NVARCHAR(80)  NOT NULL DEFAULT N'',
        PreviousStatus NVARCHAR(40)  NOT NULL DEFAULT N'',
        NewStatus      NVARCHAR(40)  NOT NULL DEFAULT N'',
        Remarks        NVARCHAR(500) NOT NULL DEFAULT N''
    );
    CREATE INDEX IX_Trans_CustomerPI_ApprovalHistory_PiId ON erp.Trans_CustomerPI_ApprovalHistory(PiId);
END
GO

-- ============================================================================
-- B. PROCUREMENT: PURCHASE REQUISITIONS & SUPPLIER PO TABLES
-- ============================================================================

IF OBJECT_ID(N'erp.Trans_PurchaseRequisitions', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Trans_PurchaseRequisitions (
        Id                  NVARCHAR(64)  NOT NULL CONSTRAINT PK_Trans_PurchaseRequisitions PRIMARY KEY,
        PrNumber            NVARCHAR(60)  NOT NULL,
        PrDate              NVARCHAR(30)  NOT NULL,
        RequiredDate        NVARCHAR(30)  NOT NULL,
        RequestedBy         NVARCHAR(150) NOT NULL DEFAULT N'',
        Department          NVARCHAR(120) NOT NULL DEFAULT N'',
        PiId                NVARCHAR(64)  NOT NULL DEFAULT N'',
        PiNumber            NVARCHAR(60)  NOT NULL DEFAULT N'',
        Retailer            NVARCHAR(150) NOT NULL DEFAULT N'',
        ProductCode         NVARCHAR(120) NOT NULL DEFAULT N'',
        ProductCodeErp      NVARCHAR(250) NOT NULL DEFAULT N'',
        Description         NVARCHAR(500) NOT NULL DEFAULT N'',
        RequiredQty         INT           NOT NULL DEFAULT 0,
        AvailableStockQty   INT           NOT NULL DEFAULT 0,
        RequiredPurchaseQty INT           NOT NULL DEFAULT 0,
        PreferredSupplier   NVARCHAR(200) NOT NULL DEFAULT N'',
        ApprovalStatus      NVARCHAR(40)  NOT NULL DEFAULT N'Draft',
        LinkedPoNumber      NVARCHAR(60)  NULL,
        Remarks             NVARCHAR(500) NULL,
        CreatedAt           NVARCHAR(50)  NOT NULL DEFAULT N'',
        IsDemo              BIT           NOT NULL DEFAULT 0,
        UpdatedAtUtc        DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE UNIQUE INDEX UX_Trans_PurchaseRequisitions_No ON erp.Trans_PurchaseRequisitions(PrNumber);
END
GO

IF OBJECT_ID(N'erp.Trans_SupplierPO_Header', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Trans_SupplierPO_Header (
        Id                   NVARCHAR(64)   NOT NULL CONSTRAINT PK_Trans_SupplierPO_Header PRIMARY KEY,
        PoNumber             NVARCHAR(60)   NOT NULL,
        PoDate               NVARCHAR(30)   NOT NULL,
        PiId                 NVARCHAR(64)   NOT NULL DEFAULT N'',
        PiNumber             NVARCHAR(60)   NOT NULL DEFAULT N'',
        PrNumber             NVARCHAR(60)   NULL,
        Retailer             NVARCHAR(150)  NOT NULL DEFAULT N'',
        SupplierName         NVARCHAR(200)  NOT NULL,
        SupplierAddress      NVARCHAR(400)  NOT NULL DEFAULT N'',
        SupplierContact      NVARCHAR(150)  NOT NULL DEFAULT N'',
        SupplierEmail        NVARCHAR(180)  NOT NULL DEFAULT N'',
        DeliverTo            NVARCHAR(400)  NOT NULL DEFAULT N'',
        ExpectedDeliveryDate NVARCHAR(30)   NOT NULL DEFAULT N'',
        Currency             NVARCHAR(10)   NOT NULL DEFAULT N'USD',
        PaymentTerms         NVARCHAR(220)  NULL,
        DeliveryTerms        NVARCHAR(220)  NULL,
        VdsMode              NVARCHAR(20)   NULL,
        TdsMode              NVARCHAR(20)   NULL,
        VdsTdsMode           NVARCHAR(20)   NOT NULL DEFAULT N'excluding',
        ConversionRate       DECIMAL(12,4)  NOT NULL DEFAULT 120,
        Status               NVARCHAR(40)   NOT NULL DEFAULT N'Draft',
        CreatedBy            NVARCHAR(150)  NULL,
        ApprovedBy           NVARCHAR(150)  NULL,
        IssuedAt             NVARCHAR(50)   NULL,
        AcknowledgedAt       NVARCHAR(50)   NULL,
        SupplierConfirmRef   NVARCHAR(150)  NULL,
        ReprintCount         INT            NULL,
        TotalQty             INT            NOT NULL DEFAULT 0,
        TotalAmountUsd       DECIMAL(18,4)  NOT NULL DEFAULT 0,
        TotalPackets         INT            NOT NULL DEFAULT 0,
        CreatedAt            NVARCHAR(50)   NOT NULL DEFAULT N'',
        IsDemo               BIT            NOT NULL DEFAULT 0,
        UpdatedAtUtc         DATETIME2      NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE UNIQUE INDEX UX_Trans_SupplierPO_Number ON erp.Trans_SupplierPO_Header(PoNumber);
    CREATE INDEX IX_Trans_SupplierPO_PI_Supplier ON erp.Trans_SupplierPO_Header(PiNumber, SupplierName, Status);
END
GO

IF OBJECT_ID(N'erp.Trans_SupplierPO_Lines', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Trans_SupplierPO_Lines (
        Id                NVARCHAR(64)   NOT NULL CONSTRAINT PK_Trans_SupplierPO_Lines PRIMARY KEY,
        PoId              NVARCHAR(64)   NOT NULL
                          CONSTRAINT FK_Trans_SupplierPO_Lines_Header
                          REFERENCES erp.Trans_SupplierPO_Header(Id) ON DELETE CASCADE,
        LineOrder         INT            NOT NULL DEFAULT 1,
        PiLineId          NVARCHAR(64)   NOT NULL DEFAULT N'',
        PiNumber          NVARCHAR(60)   NULL,
        ArtworkCode       NVARCHAR(100)  NOT NULL DEFAULT N'',
        ProductCode       NVARCHAR(120)  NOT NULL DEFAULT N'',
        ProductCodeErp    NVARCHAR(250)  NOT NULL DEFAULT N'',
        CustomerOrderRef  NVARCHAR(160)  NULL,
        BarcodeNo         NVARCHAR(120)  NULL,
        ProductType       NVARCHAR(120)  NULL,
        MushakProductName NVARCHAR(160)  NULL,
        HsCode            NVARCHAR(50)   NULL,
        Description       NVARCHAR(500)  NOT NULL DEFAULT N'',
        Color             NVARCHAR(120)  NOT NULL DEFAULT N'',
        SizeMark          NVARCHAR(100)  NOT NULL DEFAULT N'',
        OrderQty          INT            NOT NULL DEFAULT 0,
        UnitPriceUsd      DECIMAL(16,6)  NOT NULL DEFAULT 0,
        LineTotalUsd      DECIMAL(18,4)  NOT NULL DEFAULT 0,
        PcsPerPacket      INT            NOT NULL DEFAULT 2500,
        TotalPackets      INT            NOT NULL DEFAULT 1
    );
    CREATE INDEX IX_Trans_SupplierPO_Lines_PoId ON erp.Trans_SupplierPO_Lines(PoId);
    CREATE INDEX IX_Trans_SupplierPO_Lines_PiLineId ON erp.Trans_SupplierPO_Lines(PiLineId);
END
GO

IF OBJECT_ID(N'erp.Trans_SupplierPO_Amendments', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Trans_SupplierPO_Amendments (
        AmendmentRowId   BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Trans_SupplierPO_Amendments PRIMARY KEY,
        PoId             NVARCHAR(64)   NOT NULL
                         CONSTRAINT FK_Trans_SupplierPO_Amendments_Header
                         REFERENCES erp.Trans_SupplierPO_Header(Id) ON DELETE CASCADE,
        AmendmentNo      INT            NOT NULL,
        AmendmentDate    NVARCHAR(50)   NOT NULL DEFAULT N'',
        AmendedBy        NVARCHAR(150)  NOT NULL DEFAULT N'',
        Reason           NVARCHAR(500)  NOT NULL DEFAULT N'',
        PreviousTotalUsd DECIMAL(18,4)  NOT NULL DEFAULT 0,
        PreviousTotalQty INT            NOT NULL DEFAULT 0
    );
    CREATE INDEX IX_Trans_SupplierPO_Amendments_PoId ON erp.Trans_SupplierPO_Amendments(PoId);
END
GO

IF OBJECT_ID(N'erp.Trans_SupplierPO_ApprovalHistory', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Trans_SupplierPO_ApprovalHistory (
        HistoryId      NVARCHAR(64)  NOT NULL CONSTRAINT PK_Trans_SupplierPO_ApprovalHistory PRIMARY KEY,
        PoId           NVARCHAR(64)  NOT NULL
                       CONSTRAINT FK_Trans_SupplierPO_ApprovalHistory_Header
                       REFERENCES erp.Trans_SupplierPO_Header(Id) ON DELETE CASCADE,
        ActionDate     NVARCHAR(50)  NOT NULL DEFAULT N'',
        UserName       NVARCHAR(150) NOT NULL DEFAULT N'',
        UserRole       NVARCHAR(80)  NOT NULL DEFAULT N'',
        PreviousStatus NVARCHAR(40)  NOT NULL DEFAULT N'',
        NewStatus      NVARCHAR(40)  NOT NULL DEFAULT N'',
        Remarks        NVARCHAR(500) NOT NULL DEFAULT N''
    );
    CREATE INDEX IX_Trans_SupplierPO_ApprovalHistory_PoId ON erp.Trans_SupplierPO_ApprovalHistory(PoId);
END
GO

-- ============================================================================
-- C. STORE, GRN, QUALITY INSPECTIONS & STOCK LEDGER TABLES
-- ============================================================================

IF OBJECT_ID(N'erp.Trans_GRN_Header', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Trans_GRN_Header (
        Id                    NVARCHAR(64)  NOT NULL CONSTRAINT PK_Trans_GRN_Header PRIMARY KEY,
        GrnNumber             NVARCHAR(60)  NOT NULL,
        PoId                  NVARCHAR(64)  NOT NULL DEFAULT N'',
        PoNumber              NVARCHAR(60)  NOT NULL DEFAULT N'',
        SupplierName          NVARCHAR(200) NOT NULL DEFAULT N'',
        SupplierChallanNo     NVARCHAR(100) NOT NULL DEFAULT N'',
        ReceiveDate           NVARCHAR(30)  NOT NULL,
        WarehouseName         NVARCHAR(160) NULL,
        ReceivedBy            NVARCHAR(150) NULL,
        VerificationStatus    NVARCHAR(40)  NULL,
        VerifiedBy            NVARCHAR(150) NULL,
        VerifiedAt            NVARCHAR(50)  NULL,
        OverReceiptApprovedBy NVARCHAR(150) NULL,
        QcStatus              NVARCHAR(40)  NULL,
        InspectorName         NVARCHAR(150) NULL,
        Remarks               NVARCHAR(500) NOT NULL DEFAULT N'',
        TotalReceivedQty      INT           NOT NULL DEFAULT 0,
        TotalRejectedQty      INT           NOT NULL DEFAULT 0,
        TotalAcceptedQty      INT           NOT NULL DEFAULT 0,
        CreatedAt             NVARCHAR(50)  NOT NULL DEFAULT N'',
        IsDemo                BIT           NOT NULL DEFAULT 0,
        UpdatedAtUtc          DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE UNIQUE INDEX UX_Trans_GRN_Number ON erp.Trans_GRN_Header(GrnNumber);
    CREATE INDEX IX_Trans_GRN_PO ON erp.Trans_GRN_Header(PoNumber, ReceiveDate);
END
GO

IF OBJECT_ID(N'erp.Trans_GRN_Lines', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Trans_GRN_Lines (
        GrnLineRowId          BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Trans_GRN_Lines PRIMARY KEY,
        GrnId                 NVARCHAR(64)   NOT NULL
                              CONSTRAINT FK_Trans_GRN_Lines_Header
                              REFERENCES erp.Trans_GRN_Header(Id) ON DELETE CASCADE,
        PoLineId              NVARCHAR(64)   NOT NULL DEFAULT N'',
        ProductCode           NVARCHAR(120)  NOT NULL DEFAULT N'',
        ProductCodeErp        NVARCHAR(250)  NOT NULL DEFAULT N'',
        Description           NVARCHAR(500)  NOT NULL DEFAULT N'',
        Color                 NVARCHAR(120)  NOT NULL DEFAULT N'',
        SizeMark              NVARCHAR(100)  NOT NULL DEFAULT N'',
        OrderedQty            INT            NOT NULL DEFAULT 0,
        PreviouslyReceivedQty INT            NULL,
        ReceivedQty           INT            NOT NULL DEFAULT 0,
        RejectedQty           INT            NOT NULL DEFAULT 0,
        DamageQty             INT            NULL,
        AcceptedQty           INT            NOT NULL DEFAULT 0,
        BalanceQty            INT            NULL,
        UnitPriceUsd          DECIMAL(16,6)  NOT NULL DEFAULT 0
    );
    CREATE INDEX IX_Trans_GRN_Lines_GrnId ON erp.Trans_GRN_Lines(GrnId);
END
GO

IF OBJECT_ID(N'erp.Trans_QualityInspections', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Trans_QualityInspections (
        Id                  NVARCHAR(64)  NOT NULL CONSTRAINT PK_Trans_QualityInspections PRIMARY KEY,
        GrnId               NVARCHAR(64)  NOT NULL DEFAULT N'',
        GrnNumber           NVARCHAR(60)  NOT NULL DEFAULT N'',
        PoNumber            NVARCHAR(60)  NOT NULL DEFAULT N'',
        SupplierName        NVARCHAR(200) NOT NULL DEFAULT N'',
        ProductCode         NVARCHAR(120) NOT NULL DEFAULT N'',
        ReceivedQty         INT           NOT NULL DEFAULT 0,
        AcceptedQty         INT           NOT NULL DEFAULT 0,
        RejectedQty         INT           NOT NULL DEFAULT 0,
        InspectionDate      NVARCHAR(30)  NOT NULL DEFAULT N'',
        Inspector           NVARCHAR(150) NOT NULL DEFAULT N'',
        Result              NVARCHAR(40)  NOT NULL DEFAULT N'Pending Inspection',
        RejectionReason     NVARCHAR(400) NOT NULL DEFAULT N'',
        ReplacementRequired BIT           NOT NULL DEFAULT 0,
        ClaimReference      NVARCHAR(100) NOT NULL DEFAULT N'',
        CreatedAt           NVARCHAR(50)  NOT NULL DEFAULT N'',
        UpdatedAtUtc        DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE INDEX IX_Trans_QualityInspections_Grn ON erp.Trans_QualityInspections(GrnNumber);
END
GO

IF OBJECT_ID(N'erp.Trans_StockMovements', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Trans_StockMovements (
        Id              NVARCHAR(64)  NOT NULL CONSTRAINT PK_Trans_StockMovements PRIMARY KEY,
        TransactionDate NVARCHAR(30)  NOT NULL,
        Warehouse       NVARCHAR(160) NOT NULL DEFAULT N'',
        Location        NVARCHAR(100) NOT NULL DEFAULT N'',
        ProductCode     NVARCHAR(120) NOT NULL DEFAULT N'',
        ProductCodeErp  NVARCHAR(250) NOT NULL DEFAULT N'',
        PiNumber        NVARCHAR(60)  NOT NULL DEFAULT N'',
        PoNumber        NVARCHAR(60)  NOT NULL DEFAULT N'',
        ReferenceDoc    NVARCHAR(100) NOT NULL DEFAULT N'',
        TransactionType NVARCHAR(50)  NOT NULL DEFAULT N'GRN Receipt',
        InQty           INT           NOT NULL DEFAULT 0,
        OutQty          INT           NOT NULL DEFAULT 0,
        UnitCostUsd     DECIMAL(16,6) NOT NULL DEFAULT 0,
        CreatedBy       NVARCHAR(150) NOT NULL DEFAULT N'',
        CreatedAtUtc    DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE INDEX IX_Trans_StockMovements_Lookup ON erp.Trans_StockMovements(ProductCodeErp, PiNumber, TransactionDate);
END
GO

IF OBJECT_ID(N'erp.Trans_StockReservations', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Trans_StockReservations (
        Id             NVARCHAR(64)  NOT NULL CONSTRAINT PK_Trans_StockReservations PRIMARY KEY,
        PiNumber       NVARCHAR(60)  NOT NULL DEFAULT N'',
        ProductCodeErp NVARCHAR(250) NOT NULL DEFAULT N'',
        Warehouse      NVARCHAR(160) NOT NULL DEFAULT N'',
        ReservedQty    INT           NOT NULL DEFAULT 0,
        ReservedBy     NVARCHAR(150) NOT NULL DEFAULT N'',
        ReservedDate   NVARCHAR(30)  NOT NULL DEFAULT N'',
        Status         NVARCHAR(30)  NOT NULL DEFAULT N'Active',
        UpdatedAtUtc   DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
    );
END
GO

-- ============================================================================
-- D. DELIVERY CHALLAN & GATE PASS TABLES
-- ============================================================================

IF OBJECT_ID(N'erp.Trans_DeliveryChallan_Header', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Trans_DeliveryChallan_Header (
        Id                      NVARCHAR(64)   NOT NULL CONSTRAINT PK_Trans_DeliveryChallan_Header PRIMARY KEY,
        ChallanNo               NVARCHAR(60)   NOT NULL,
        GatePassNo              NVARCHAR(60)   NULL,
        DeliveryDate            NVARCHAR(30)   NOT NULL,
        GateExitTime            NVARCHAR(30)   NULL,
        WarehouseName           NVARCHAR(160)  NULL,
        PiId                    NVARCHAR(64)   NOT NULL DEFAULT N'',
        PiNumber                NVARCHAR(60)   NOT NULL DEFAULT N'',
        Retailer                NVARCHAR(150)  NOT NULL DEFAULT N'',
        CustomerName            NVARCHAR(200)  NOT NULL DEFAULT N'',
        DeliveryToName          NVARCHAR(200)  NULL,
        CustomerBillingAddress  NVARCHAR(400)  NOT NULL DEFAULT N'',
        CustomerDeliveryAddress NVARCHAR(400)  NOT NULL DEFAULT N'',
        VehicleNo               NVARCHAR(60)   NOT NULL DEFAULT N'',
        DriverName              NVARCHAR(150)  NOT NULL DEFAULT N'',
        DriverPhone             NVARCHAR(50)   NOT NULL DEFAULT N'',
        CartonCount             INT            NOT NULL DEFAULT 0,
        TotalPacketQty          INT            NULL,
        NoOfDelivery            NVARCHAR(30)   NULL,
        ProductCategory         NVARCHAR(120)  NULL,
        Remarks                 NVARCHAR(500)  NOT NULL DEFAULT N'',
        TotalDispatchQty        INT            NOT NULL DEFAULT 0,
        TotalValueUsd           DECIMAL(18,4)  NOT NULL DEFAULT 0,
        TotalValueBdt           DECIMAL(18,2)  NOT NULL DEFAULT 0,
        DeliveryClassification  NVARCHAR(40)   NOT NULL DEFAULT N'Part Delivery',
        PodStatus               NVARCHAR(40)   NULL,
        PodDate                 NVARCHAR(30)   NULL,
        PodReceivedBy           NVARCHAR(150)  NULL,
        PodRemarks              NVARCHAR(400)  NULL,
        CreatedAt               NVARCHAR(50)   NOT NULL DEFAULT N'',
        IsDemo                  BIT            NOT NULL DEFAULT 0,
        UpdatedAtUtc            DATETIME2      NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE UNIQUE INDEX UX_Trans_DeliveryChallan_No ON erp.Trans_DeliveryChallan_Header(ChallanNo);
    CREATE INDEX IX_Trans_DeliveryChallan_Date ON erp.Trans_DeliveryChallan_Header(DeliveryDate, Retailer);
END
GO

IF OBJECT_ID(N'erp.Trans_DeliveryChallan_Lines', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Trans_DeliveryChallan_Lines (
        ChallanLineRowId       BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Trans_DeliveryChallan_Lines PRIMARY KEY,
        ChallanId              NVARCHAR(64)   NOT NULL
                               CONSTRAINT FK_Trans_DeliveryChallan_Lines_Header
                               REFERENCES erp.Trans_DeliveryChallan_Header(Id) ON DELETE CASCADE,
        PiLineId               NVARCHAR(64)   NOT NULL DEFAULT N'',
        ProductCode            NVARCHAR(120)  NOT NULL DEFAULT N'',
        ProductCodeErp         NVARCHAR(250)  NOT NULL DEFAULT N'',
        CustomerOrderRef       NVARCHAR(160)  NULL,
        Unit                   NVARCHAR(30)   NULL,
        Description            NVARCHAR(500)  NOT NULL DEFAULT N'',
        Color                  NVARCHAR(120)  NOT NULL DEFAULT N'',
        SizeMark               NVARCHAR(100)  NOT NULL DEFAULT N'',
        PiOrderQty             INT            NOT NULL DEFAULT 0,
        PreviouslyDeliveredQty INT            NOT NULL DEFAULT 0,
        DispatchQty            INT            NOT NULL DEFAULT 0,
        PacketQty              INT            NULL,
        ReturnedQty            INT            NULL,
        UnitPriceUsd           DECIMAL(16,6)  NOT NULL DEFAULT 0,
        LineValueUsd           DECIMAL(18,4)  NOT NULL DEFAULT 0,
        LineClassification     NVARCHAR(40)   NOT NULL DEFAULT N'Part Delivery'
    );
    CREATE INDEX IX_Trans_DeliveryChallan_Lines_ChallanId ON erp.Trans_DeliveryChallan_Lines(ChallanId);
END
GO

-- ============================================================================
-- E. ACCOUNTS PAYABLE: SUPPLIER BILLS & PAYMENTS TABLES
-- ============================================================================

IF OBJECT_ID(N'erp.Trans_SupplierBills', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Trans_SupplierBills (
        Id                    NVARCHAR(64)   NOT NULL CONSTRAINT PK_Trans_SupplierBills PRIMARY KEY,
        BillRefNo             NVARCHAR(100)  NOT NULL,
        PoId                  NVARCHAR(64)   NOT NULL DEFAULT N'',
        PoNumber              NVARCHAR(60)   NOT NULL DEFAULT N'',
        SupplierName          NVARCHAR(200)  NOT NULL DEFAULT N'',
        SupplierContact       NVARCHAR(150)  NOT NULL DEFAULT N'',
        SupplierPhone         NVARCHAR(60)   NOT NULL DEFAULT N'',
        SupplierEmail         NVARCHAR(180)  NOT NULL DEFAULT N'',
        GrnDate               NVARCHAR(30)   NOT NULL DEFAULT N'',
        BillDate              NVARCHAR(30)   NOT NULL DEFAULT N'',
        DueDate               NVARCHAR(30)   NULL,
        BilledQty             INT            NOT NULL DEFAULT 0,
        PoOrderedQty          INT            NULL,
        GrnAcceptedQty        INT            NOT NULL DEFAULT 0,
        PoUnitPriceUsd        DECIMAL(16,6)  NOT NULL DEFAULT 0,
        BilledUnitPriceUsd    DECIMAL(16,6)  NULL,
        BilledAmountUsd       DECIMAL(18,4)  NOT NULL DEFAULT 0,
        AdditionalChargesBdt  DECIMAL(18,2)  NULL,
        FinanceUsdToBdtRate   DECIMAL(12,4)  NOT NULL DEFAULT 120,
        GrossBdt              DECIMAL(18,2)  NOT NULL DEFAULT 0,
        VdsBdt                DECIMAL(18,2)  NOT NULL DEFAULT 0,
        TdsBdt                DECIMAL(18,2)  NOT NULL DEFAULT 0,
        NetPayableBdt         DECIMAL(18,2)  NOT NULL DEFAULT 0,
        AmountPaidBdt         DECIMAL(18,2)  NULL,
        ThreeWayMatchStatus   NVARCHAR(40)   NULL,
        ExceptionApprovedBy   NVARCHAR(150)  NULL,
        ExceptionRemarks      NVARCHAR(400)  NULL,
        SignedDhamraiChallan  BIT            NOT NULL DEFAULT 0,
        Mushak63Submitted     BIT            NOT NULL DEFAULT 0,
        TinVerified           BIT            NOT NULL DEFAULT 0,
        ReplacementSlaCleared BIT            NOT NULL DEFAULT 0,
        Stage                 NVARCHAR(50)   NOT NULL DEFAULT N'Docs Incomplete',
        Notes                 NVARCHAR(500)  NOT NULL DEFAULT N'',
        PaidDate              NVARCHAR(30)   NULL,
        CreatedAt             NVARCHAR(50)   NOT NULL DEFAULT N'',
        IsDemo                BIT            NOT NULL DEFAULT 0,
        UpdatedAtUtc          DATETIME2      NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE INDEX IX_Trans_SupplierBills_Supplier ON erp.Trans_SupplierBills(SupplierName, Stage);
END
GO

IF OBJECT_ID(N'erp.Trans_SupplierPayments', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Trans_SupplierPayments (
        Id                 NVARCHAR(64)  NOT NULL CONSTRAINT PK_Trans_SupplierPayments PRIMARY KEY,
        VoucherNumber      NVARCHAR(60)  NOT NULL,
        SupplierName       NVARCHAR(200) NOT NULL DEFAULT N'',
        BillId             NVARCHAR(64)  NOT NULL DEFAULT N'',
        BillRefNo          NVARCHAR(250) NOT NULL DEFAULT N'',
        PoNumber           NVARCHAR(250) NOT NULL DEFAULT N'',
        IsAdvance          BIT           NOT NULL DEFAULT 0,
        PaymentDate        NVARCHAR(30)  NOT NULL DEFAULT N'',
        PaymentMethod      NVARCHAR(40)  NOT NULL DEFAULT N'BEFTN',
        BankAccount        NVARCHAR(250) NOT NULL DEFAULT N'',
        Currency           NVARCHAR(10)  NOT NULL DEFAULT N'BDT',
        GrossBillBdt       DECIMAL(18,2) NOT NULL DEFAULT 0,
        WithholdingBdt     DECIMAL(18,2) NOT NULL DEFAULT 0,
        NetPayableBdt      DECIMAL(18,2) NOT NULL DEFAULT 0,
        PaidAmountBdt      DECIMAL(18,2) NOT NULL DEFAULT 0,
        RemainingAmountBdt DECIMAL(18,2) NOT NULL DEFAULT 0,
        TransactionRef     NVARCHAR(150) NOT NULL DEFAULT N'',
        Status             NVARCHAR(30)  NOT NULL DEFAULT N'Posted',
        ApprovedBy         NVARCHAR(150) NULL,
        Remarks            NVARCHAR(500) NOT NULL DEFAULT N'',
        CreatedBy          NVARCHAR(150) NOT NULL DEFAULT N'',
        CreatedAt          NVARCHAR(50)  NOT NULL DEFAULT N'',
        IsDemo             BIT           NOT NULL DEFAULT 0,
        UpdatedAtUtc       DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE UNIQUE INDEX UX_Trans_SupplierPayments_Voucher ON erp.Trans_SupplierPayments(VoucherNumber);
END
GO

IF OBJECT_ID(N'erp.Trans_SupplierPayment_Allocations', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Trans_SupplierPayment_Allocations (
        AllocationRowId    BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Trans_SupplierPayment_Allocations PRIMARY KEY,
        PaymentId          NVARCHAR(64)  NOT NULL
                           CONSTRAINT FK_Trans_SupplierPayment_Allocations_Header
                           REFERENCES erp.Trans_SupplierPayments(Id) ON DELETE CASCADE,
        BillId             NVARCHAR(64)  NOT NULL DEFAULT N'',
        BillRefNo          NVARCHAR(100) NOT NULL DEFAULT N'',
        PoNumber           NVARCHAR(60)  NOT NULL DEFAULT N'',
        AllocatedAmountBdt DECIMAL(18,2) NOT NULL DEFAULT 0
    );
    CREATE INDEX IX_Trans_SupplierPayment_Allocations_PayId ON erp.Trans_SupplierPayment_Allocations(PaymentId);
END
GO

-- ============================================================================
-- F. ACCOUNTS RECEIVABLE: CUSTOMER INVOICES & RECEIPTS TABLES
-- ============================================================================

IF OBJECT_ID(N'erp.Trans_CustomerInvoices', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Trans_CustomerInvoices (
        Id                 NVARCHAR(64)   NOT NULL CONSTRAINT PK_Trans_CustomerInvoices PRIMARY KEY,
        InvoiceNumber      NVARCHAR(60)   NOT NULL,
        PiId               NVARCHAR(64)   NOT NULL DEFAULT N'',
        PiNumber           NVARCHAR(60)   NOT NULL DEFAULT N'',
        ChallanId          NVARCHAR(64)   NULL,
        ChallanNo          NVARCHAR(60)   NULL,
        CustomerName       NVARCHAR(200)  NOT NULL DEFAULT N'',
        Retailer           NVARCHAR(150)  NOT NULL DEFAULT N'',
        InvoiceDate        NVARCHAR(30)   NOT NULL DEFAULT N'',
        DueDate            NVARCHAR(30)   NOT NULL DEFAULT N'',
        Currency           NVARCHAR(10)   NOT NULL DEFAULT N'USD',
        ConversionRate     DECIMAL(12,4)  NOT NULL DEFAULT 120,
        SubtotalUsd        DECIMAL(18,4)  NOT NULL DEFAULT 0,
        VatTaxPct          DECIMAL(6,2)   NOT NULL DEFAULT 0,
        VatTaxUsd          DECIMAL(18,4)  NOT NULL DEFAULT 0,
        NetReceivableUsd   DECIMAL(18,4)  NOT NULL DEFAULT 0,
        NetReceivableBdt   DECIMAL(18,2)  NOT NULL DEFAULT 0,
        CollectedAmountUsd DECIMAL(18,4)  NOT NULL DEFAULT 0,
        Status             NVARCHAR(40)   NOT NULL DEFAULT N'Issued',
        Remarks            NVARCHAR(500)  NULL,
        CreatedBy          NVARCHAR(150)  NOT NULL DEFAULT N'',
        CreatedAt          NVARCHAR(50)   NOT NULL DEFAULT N'',
        IsDemo             BIT            NOT NULL DEFAULT 0,
        UpdatedAtUtc       DATETIME2      NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE UNIQUE INDEX UX_Trans_CustomerInvoices_No ON erp.Trans_CustomerInvoices(InvoiceNumber);
END
GO

IF OBJECT_ID(N'erp.Trans_CustomerInvoice_Lines', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Trans_CustomerInvoice_Lines (
        Id             NVARCHAR(64)   NOT NULL CONSTRAINT PK_Trans_CustomerInvoice_Lines PRIMARY KEY,
        InvoiceId      NVARCHAR(64)   NOT NULL
                       CONSTRAINT FK_Trans_CustomerInvoice_Lines_Header
                       REFERENCES erp.Trans_CustomerInvoices(Id) ON DELETE CASCADE,
        PiLineId       NVARCHAR(64)   NOT NULL DEFAULT N'',
        ProductCode    NVARCHAR(120)  NOT NULL DEFAULT N'',
        ProductCodeErp NVARCHAR(250)  NOT NULL DEFAULT N'',
        Description    NVARCHAR(500)  NOT NULL DEFAULT N'',
        Qty            INT            NOT NULL DEFAULT 0,
        UnitPriceUsd   DECIMAL(16,6)  NOT NULL DEFAULT 0,
        LineTotalUsd   DECIMAL(18,4)  NOT NULL DEFAULT 0
    );
    CREATE INDEX IX_Trans_CustomerInvoice_Lines_InvId ON erp.Trans_CustomerInvoice_Lines(InvoiceId);
END
GO

IF OBJECT_ID(N'erp.Trans_CustomerReceipts', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Trans_CustomerReceipts (
        Id                   NVARCHAR(64)  NOT NULL CONSTRAINT PK_Trans_CustomerReceipts PRIMARY KEY,
        ReceiptNumber        NVARCHAR(60)  NOT NULL,
        CustomerName         NVARCHAR(200) NOT NULL DEFAULT N'',
        ReceiptDate          NVARCHAR(30)  NOT NULL DEFAULT N'',
        PaymentMethod        NVARCHAR(40)  NOT NULL DEFAULT N'LC Realization',
        BankReference        NVARCHAR(180) NOT NULL DEFAULT N'',
        Currency             NVARCHAR(10)  NOT NULL DEFAULT N'USD',
        ConversionRate       DECIMAL(12,4) NOT NULL DEFAULT 120,
        ReceivedAmountUsd    DECIMAL(18,4) NOT NULL DEFAULT 0,
        AllocatedAmountUsd   DECIMAL(18,4) NOT NULL DEFAULT 0,
        UnallocatedAmountUsd DECIMAL(18,4) NOT NULL DEFAULT 0,
        IsAdvance            BIT           NOT NULL DEFAULT 0,
        Status               NVARCHAR(30)  NOT NULL DEFAULT N'Posted',
        Remarks              NVARCHAR(500) NULL,
        CreatedBy            NVARCHAR(150) NOT NULL DEFAULT N'',
        CreatedAt            NVARCHAR(50)  NOT NULL DEFAULT N'',
        IsDemo               BIT           NOT NULL DEFAULT 0,
        UpdatedAtUtc         DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE UNIQUE INDEX UX_Trans_CustomerReceipts_No ON erp.Trans_CustomerReceipts(ReceiptNumber);
END
GO

IF OBJECT_ID(N'erp.Trans_CustomerReceipt_Allocations', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Trans_CustomerReceipt_Allocations (
        AllocationRowId    BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Trans_CustomerReceipt_Allocations PRIMARY KEY,
        ReceiptId          NVARCHAR(64)  NOT NULL
                           CONSTRAINT FK_Trans_CustomerReceipt_Allocations_Header
                           REFERENCES erp.Trans_CustomerReceipts(Id) ON DELETE CASCADE,
        InvoiceId          NVARCHAR(64)  NOT NULL DEFAULT N'',
        InvoiceNumber      NVARCHAR(60)  NOT NULL DEFAULT N'',
        PiNumber           NVARCHAR(60)  NOT NULL DEFAULT N'',
        AllocatedAmountUsd DECIMAL(18,4) NOT NULL DEFAULT 0
    );
    CREATE INDEX IX_Trans_CustomerReceipt_Allocations_RecId ON erp.Trans_CustomerReceipt_Allocations(ReceiptId);
END
GO

-- ============================================================================
-- G. SYSTEM CONFIGURATION, USERS, APPROVAL LIMITS, AUDIT & IMPORT BATCHES
-- ============================================================================

IF OBJECT_ID(N'erp.Sys_CompanySettings', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Sys_CompanySettings (
        SettingKey          NVARCHAR(30)  NOT NULL CONSTRAINT PK_Sys_CompanySettings PRIMARY KEY DEFAULT N'DEFAULT',
        CompanyName         NVARCHAR(250) NOT NULL DEFAULT N'',
        CompanyAddress      NVARCHAR(400) NOT NULL DEFAULT N'',
        DhamraiStoreAddress NVARCHAR(400) NOT NULL DEFAULT N'',
        BinNo               NVARCHAR(80)  NOT NULL DEFAULT N'',
        TinNo               NVARCHAR(80)  NOT NULL DEFAULT N'',
        CompanyLogoDataUri  NVARCHAR(MAX) NULL,
        DefaultUsdToBdtRate DECIMAL(12,4) NOT NULL DEFAULT 120,
        DefaultVatRatePct   DECIMAL(6,2)  NOT NULL DEFAULT 15,
        DefaultTdsRatePct   DECIMAL(6,2)  NOT NULL DEFAULT 5,
        DefaultVdsRatePct   DECIMAL(6,2)  NOT NULL DEFAULT 10,
        CostingMethod       NVARCHAR(50)  NOT NULL DEFAULT N'Weighted Average Cost',
        BankName            NVARCHAR(160) NOT NULL DEFAULT N'',
        BankBranch          NVARCHAR(160) NOT NULL DEFAULT N'',
        BankAccountNo       NVARCHAR(100) NOT NULL DEFAULT N'',
        BankSwift           NVARCHAR(60)  NOT NULL DEFAULT N'',
        PiPrefix            NVARCHAR(40)  NOT NULL DEFAULT N'MTLA',
        PoPrefix            NVARCHAR(40)  NOT NULL DEFAULT N'PO',
        GrnPrefix           NVARCHAR(40)  NOT NULL DEFAULT N'GRN',
        ChallanPrefix       NVARCHAR(40)  NOT NULL DEFAULT N'CH',
        GatePassPrefix      NVARCHAR(40)  NOT NULL DEFAULT N'GP',
        BillPrefix          NVARCHAR(40)  NOT NULL DEFAULT N'BILL',
        PaymentPrefix       NVARCHAR(40)  NOT NULL DEFAULT N'PV',
        InvoicePrefix       NVARCHAR(40)  NULL,
        ReceiptPrefix       NVARCHAR(40)  NULL,
        FinancialYear       NVARCHAR(20)  NOT NULL DEFAULT N'2026',
        ActiveUserId        NVARCHAR(64)  NOT NULL DEFAULT N'usr-1',
        ExtendedConfigJson  NVARCHAR(MAX) NULL,
        UpdatedAtUtc        DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
    );
END
GO

IF OBJECT_ID(N'erp.Sys_Users', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Sys_Users (
        Id                  NVARCHAR(64)  NOT NULL CONSTRAINT PK_Sys_Users PRIMARY KEY,
        FullName            NVARCHAR(150) NOT NULL,
        Username            NVARCHAR(80)  NULL,
        Email               NVARCHAR(180) NOT NULL,
        Department          NVARCHAR(120) NOT NULL DEFAULT N'',
        RoleName            NVARCHAR(80)  NOT NULL DEFAULT N'Read-Only Auditor',
        Status              NVARCHAR(20)  NOT NULL DEFAULT N'Active'
                            CONSTRAINT CK_Sys_Users_Status CHECK (Status IN (N'Active', N'Inactive')),
        PasswordHash        NVARCHAR(300) NULL,
        PasswordUpdatedAt   NVARCHAR(50)  NULL,
        PagePermissionsJson NVARCHAR(MAX) NULL,
        UpdatedAtUtc        DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
    );
END
GO

IF OBJECT_ID(N'erp.Sys_ApprovalLimits', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Sys_ApprovalLimits (
        Id                  NVARCHAR(64)  NOT NULL CONSTRAINT PK_Sys_ApprovalLimits PRIMARY KEY,
        DocumentType        NVARCHAR(60)  NOT NULL,
        RoleName            NVARCHAR(80)  NOT NULL,
        MaxAmountUsd        DECIMAL(18,2) NOT NULL DEFAULT 0,
        RequireMakerChecker BIT           NOT NULL DEFAULT 0,
        UpdatedAtUtc        DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
    );
END
GO

IF OBJECT_ID(N'erp.Sys_AuditLogs', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Sys_AuditLogs (
        Id          NVARCHAR(64)  NOT NULL CONSTRAINT PK_Sys_AuditLogs PRIMARY KEY,
        Timestamp   NVARCHAR(50)  NOT NULL,
        UserName    NVARCHAR(150) NOT NULL DEFAULT N'',
        UserRole    NVARCHAR(80)  NOT NULL DEFAULT N'',
        ModuleName  NVARCHAR(100) NOT NULL DEFAULT N'',
        ActionName  NVARCHAR(100) NOT NULL DEFAULT N'',
        DocumentRef NVARCHAR(120) NOT NULL DEFAULT N'',
        Details     NVARCHAR(MAX) NOT NULL DEFAULT N''
    );
    CREATE INDEX IX_Sys_AuditLogs_Timestamp ON erp.Sys_AuditLogs(Timestamp DESC);
END
GO

IF OBJECT_ID(N'erp.Sys_ImportBatches', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Sys_ImportBatches (
        Id           NVARCHAR(64)  NOT NULL CONSTRAINT PK_Sys_ImportBatches PRIMARY KEY,
        BatchCode    NVARCHAR(60)  NOT NULL,
        ModuleName   NVARCHAR(100) NOT NULL DEFAULT N'',
        FileName     NVARCHAR(260) NOT NULL DEFAULT N'',
        ImportedAt   NVARCHAR(50)  NOT NULL DEFAULT N'',
        ImportedBy   NVARCHAR(150) NOT NULL DEFAULT N'',
        TotalRows    INT           NOT NULL DEFAULT 0,
        InsertedRows INT           NOT NULL DEFAULT 0,
        UpdatedRows  INT           NOT NULL DEFAULT 0,
        ErrorRows    INT           NOT NULL DEFAULT 0
    );
END
GO

PRINT 'Step 03 complete: All 28 Transactional & System tables verified/created (40 total ERP tables).';
GO
