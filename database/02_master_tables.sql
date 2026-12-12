-- ============================================================================
-- STEP 02: DEDICATED MASTER DATA TABLES (12 SEPARATE TABLES)
-- Project : Mainetti TLA Solutions Bangladesh Pvt. Ltd. — Operations ERP
-- Engine  : Microsoft SQL Server Express 2019 / 2022+ (T-SQL)
-- Design  : Every Master section has its own clearly named, separate table:
--   1.  erp.Master_Customers            (Garment Factory / Customer Master)
--   2.  erp.Master_Retailers            (Buyer / Retailer Brand Master)
--   3.  erp.Master_Suppliers            (Vendor / Supplier Master)
--   4.  erp.Master_Warehouses           (Store / Warehouse Master)
--   5.  erp.Master_Vehicles             (Delivery Van / Fleet Master)
--   6.  erp.Master_LabelProductTypes    (Product / Label Type Dropdown Master)
--   7.  erp.Master_FoldFinishTypes      (Fold / Finish Type Dropdown Master)
--   8.  erp.Master_MushakProductTypes   (Mushak 6.3 Category Dropdown Master)
--   9.  erp.Master_UnitsOfMeasure       (Unit of Measure / UOM Master)
--   10. erp.Master_MaterialsSubstrates  (Material / Substrate Master)
--   11. erp.Master_ProductsArtworks     (Product, Artwork & Technical Spec Master)
--   12. erp.Master_SupplierPriceBook    (Supplier Price Book & Rate Mapping)
--
-- Maintainability: All tables use IF OBJECT_ID(...) IS NULL guards,
--                  clear column names, and standard CreatedAt/UpdatedAt audit columns.
-- ============================================================================

USE [MainettiTlaErp];
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

-- ----------------------------------------------------------------------------
-- 1. CUSTOMER MASTER (Garment Factories / Buying Houses)
-- ----------------------------------------------------------------------------
IF OBJECT_ID(N'erp.Master_Customers', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Master_Customers (
        Id               NVARCHAR(64)   NOT NULL CONSTRAINT PK_Master_Customers PRIMARY KEY,
        CustomerCode     NVARCHAR(40)   NOT NULL,
        CustomerName     NVARCHAR(200)  NOT NULL,
        BillingAddress   NVARCHAR(400)  NOT NULL DEFAULT N'',
        DeliveryAddress  NVARCHAR(400)  NOT NULL DEFAULT N'',
        City             NVARCHAR(100)  NOT NULL DEFAULT N'Dhaka',
        ContactPerson    NVARCHAR(150)  NOT NULL DEFAULT N'',
        Phone            NVARCHAR(60)   NOT NULL DEFAULT N'',
        Email            NVARCHAR(180)  NOT NULL DEFAULT N'',
        TinNo            NVARCHAR(80)   NOT NULL DEFAULT N'',
        BinNo            NVARCHAR(80)   NOT NULL DEFAULT N'',
        PaymentTerms     NVARCHAR(200)  NOT NULL DEFAULT N'',
        CreditLimitUsd   DECIMAL(18,2)  NOT NULL DEFAULT 0,
        Currency         NVARCHAR(10)   NOT NULL DEFAULT N'USD',
        Status           NVARCHAR(20)   NOT NULL DEFAULT N'Active'
                         CONSTRAINT CK_Master_Customers_Status CHECK (Status IN (N'Active', N'Inactive')),
        Remarks          NVARCHAR(500)  NULL,
        IsDemo           BIT            NOT NULL DEFAULT 0,
        CreatedAt        DATETIME2      NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt        DATETIME2      NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE UNIQUE INDEX UX_Master_Customers_Code ON erp.Master_Customers(CustomerCode);
    CREATE INDEX IX_Master_Customers_Name ON erp.Master_Customers(CustomerName);
END
GO

-- ----------------------------------------------------------------------------
-- 2. RETAILER / BUYER BRAND MASTER
-- ----------------------------------------------------------------------------
IF OBJECT_ID(N'erp.Master_Retailers', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Master_Retailers (
        Id               NVARCHAR(64)   NOT NULL CONSTRAINT PK_Master_Retailers PRIMARY KEY,
        RetailerCode     NVARCHAR(40)   NOT NULL,
        RetailerName     NVARCHAR(150)  NOT NULL,
        Country          NVARCHAR(100)  NOT NULL DEFAULT N'',
        BrandReference   NVARCHAR(200)  NOT NULL DEFAULT N'',
        Status           NVARCHAR(20)   NOT NULL DEFAULT N'Active'
                         CONSTRAINT CK_Master_Retailers_Status CHECK (Status IN (N'Active', N'Inactive')),
        Remarks          NVARCHAR(500)  NULL,
        IsDemo           BIT            NOT NULL DEFAULT 0,
        CreatedAt        DATETIME2      NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt        DATETIME2      NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE UNIQUE INDEX UX_Master_Retailers_Code ON erp.Master_Retailers(RetailerCode);
    CREATE INDEX IX_Master_Retailers_Name ON erp.Master_Retailers(RetailerName);
END
GO

-- ----------------------------------------------------------------------------
-- 3. SUPPLIER / VENDOR MASTER
-- ----------------------------------------------------------------------------
IF OBJECT_ID(N'erp.Master_Suppliers', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Master_Suppliers (
        Id               NVARCHAR(64)   NOT NULL CONSTRAINT PK_Master_Suppliers PRIMARY KEY,
        SupplierCode     NVARCHAR(40)   NOT NULL,
        SupplierName     NVARCHAR(200)  NOT NULL,
        Address          NVARCHAR(400)  NOT NULL DEFAULT N'',
        ContactPerson    NVARCHAR(150)  NOT NULL DEFAULT N'',
        Phone            NVARCHAR(60)   NOT NULL DEFAULT N'',
        Email            NVARCHAR(180)  NOT NULL DEFAULT N'',
        CcEmails         NVARCHAR(400)  NOT NULL DEFAULT N'',
        BinNo            NVARCHAR(80)   NOT NULL DEFAULT N'',
        TinNo            NVARCHAR(80)   NOT NULL DEFAULT N'',
        BankName         NVARCHAR(160)  NOT NULL DEFAULT N'',
        BankAccount      NVARCHAR(100)  NOT NULL DEFAULT N'',
        RoutingNumber    NVARCHAR(60)   NOT NULL DEFAULT N'',
        PaymentTerms     NVARCHAR(200)  NOT NULL DEFAULT N'',
        Currency         NVARCHAR(10)   NOT NULL DEFAULT N'BDT',
        LeadTimeWd       INT            NOT NULL DEFAULT 7,
        Rating           DECIMAL(4,2)   NOT NULL DEFAULT 4.5,
        ApprovalStatus   NVARCHAR(30)   NOT NULL DEFAULT N'Approved'
                         CONSTRAINT CK_Master_Suppliers_Approval CHECK (ApprovalStatus IN (N'Approved', N'Under Review', N'Suspended')),
        DefaultVdsMode   NVARCHAR(20)   NOT NULL DEFAULT N'excluding',
        DefaultTdsMode   NVARCHAR(20)   NOT NULL DEFAULT N'excluding',
        Remarks          NVARCHAR(500)  NULL,
        IsDemo           BIT            NOT NULL DEFAULT 0,
        CreatedAt        DATETIME2      NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt        DATETIME2      NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE UNIQUE INDEX UX_Master_Suppliers_Code ON erp.Master_Suppliers(SupplierCode);
    CREATE INDEX IX_Master_Suppliers_Name ON erp.Master_Suppliers(SupplierName);
END
GO

-- ----------------------------------------------------------------------------
-- 4. WAREHOUSE / STORE MASTER
-- ----------------------------------------------------------------------------
IF OBJECT_ID(N'erp.Master_Warehouses', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Master_Warehouses (
        Id                  NVARCHAR(64)  NOT NULL CONSTRAINT PK_Master_Warehouses PRIMARY KEY,
        WarehouseCode       NVARCHAR(40)  NOT NULL,
        WarehouseName       NVARCHAR(160) NOT NULL,
        Address             NVARCHAR(350) NOT NULL DEFAULT N'',
        LocationRackDefault NVARCHAR(80)  NOT NULL DEFAULT N'RACK-A1-BIN01',
        ManagerName         NVARCHAR(150) NOT NULL DEFAULT N'',
        Status              NVARCHAR(20)  NOT NULL DEFAULT N'Active'
                            CONSTRAINT CK_Master_Warehouses_Status CHECK (Status IN (N'Active', N'Inactive')),
        IsDemo              BIT           NOT NULL DEFAULT 0,
        CreatedAt           DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt           DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE UNIQUE INDEX UX_Master_Warehouses_Code ON erp.Master_Warehouses(WarehouseCode);
END
GO

-- ----------------------------------------------------------------------------
-- 5. VEHICLE / DELIVERY FLEET MASTER
-- ----------------------------------------------------------------------------
IF OBJECT_ID(N'erp.Master_Vehicles', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Master_Vehicles (
        Id               NVARCHAR(64)  NOT NULL CONSTRAINT PK_Master_Vehicles PRIMARY KEY,
        VehicleCode      NVARCHAR(40)  NOT NULL,
        VehicleNumber    NVARCHAR(60)  NOT NULL,
        VehicleType      NVARCHAR(40)  NOT NULL DEFAULT N'Covered Van',
        DriverName       NVARCHAR(150) NOT NULL DEFAULT N'',
        DriverPhone      NVARCHAR(50)  NOT NULL DEFAULT N'',
        CapacityKg       DECIMAL(12,2) NOT NULL DEFAULT 0,
        OwnershipType    NVARCHAR(40)  NOT NULL DEFAULT N'Company Owned',
        Status           NVARCHAR(30)  NOT NULL DEFAULT N'Available'
                         CONSTRAINT CK_Master_Vehicles_Status CHECK (Status IN (N'Available', N'On Trip', N'Maintenance')),
        IsDemo           BIT           NOT NULL DEFAULT 0,
        CreatedAt        DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt        DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE UNIQUE INDEX UX_Master_Vehicles_Code ON erp.Master_Vehicles(VehicleCode);
    CREATE INDEX IX_Master_Vehicles_Number ON erp.Master_Vehicles(VehicleNumber);
END
GO

-- ----------------------------------------------------------------------------
-- 6. LABEL / PRODUCT TYPE MASTER (Dropdown Master)
-- ----------------------------------------------------------------------------
IF OBJECT_ID(N'erp.Master_LabelProductTypes', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Master_LabelProductTypes (
        Id               NVARCHAR(64)  NOT NULL CONSTRAINT PK_Master_LabelProductTypes PRIMARY KEY,
        OptionCode       NVARCHAR(40)  NOT NULL,
        TypeName         NVARCHAR(160) NOT NULL,
        DefaultHsCode    NVARCHAR(50)  NULL,
        Description      NVARCHAR(350) NULL,
        Status           NVARCHAR(20)  NOT NULL DEFAULT N'Active'
                         CONSTRAINT CK_Master_LabelProductTypes_Status CHECK (Status IN (N'Active', N'Inactive')),
        IsDemo           BIT           NOT NULL DEFAULT 0,
        CreatedAt        DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt        DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE UNIQUE INDEX UX_Master_LabelProductTypes_Code ON erp.Master_LabelProductTypes(OptionCode);
    CREATE INDEX IX_Master_LabelProductTypes_Name ON erp.Master_LabelProductTypes(TypeName);
END
GO

-- ----------------------------------------------------------------------------
-- 7. FOLD / FINISH TYPE MASTER (Dropdown Master)
-- ----------------------------------------------------------------------------
IF OBJECT_ID(N'erp.Master_FoldFinishTypes', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Master_FoldFinishTypes (
        Id               NVARCHAR(64)  NOT NULL CONSTRAINT PK_Master_FoldFinishTypes PRIMARY KEY,
        OptionCode       NVARCHAR(40)  NOT NULL,
        FoldFinishName   NVARCHAR(160) NOT NULL,
        DefaultHsCode    NVARCHAR(50)  NULL,
        Description      NVARCHAR(350) NULL,
        Status           NVARCHAR(20)  NOT NULL DEFAULT N'Active'
                         CONSTRAINT CK_Master_FoldFinishTypes_Status CHECK (Status IN (N'Active', N'Inactive')),
        IsDemo           BIT           NOT NULL DEFAULT 0,
        CreatedAt        DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt        DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE UNIQUE INDEX UX_Master_FoldFinishTypes_Code ON erp.Master_FoldFinishTypes(OptionCode);
END
GO

-- ----------------------------------------------------------------------------
-- 8. MUSHAK PRODUCT TYPE MASTER (Dropdown Master for VAT / Mushak 6.3)
-- ----------------------------------------------------------------------------
IF OBJECT_ID(N'erp.Master_MushakProductTypes', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Master_MushakProductTypes (
        Id               NVARCHAR(64)  NOT NULL CONSTRAINT PK_Master_MushakProductTypes PRIMARY KEY,
        OptionCode       NVARCHAR(40)  NOT NULL,
        MushakTypeName   NVARCHAR(160) NOT NULL,
        DefaultHsCode    NVARCHAR(50)  NULL,
        Description      NVARCHAR(350) NULL,
        Status           NVARCHAR(20)  NOT NULL DEFAULT N'Active'
                         CONSTRAINT CK_Master_MushakProductTypes_Status CHECK (Status IN (N'Active', N'Inactive')),
        IsDemo           BIT           NOT NULL DEFAULT 0,
        CreatedAt        DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt        DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE UNIQUE INDEX UX_Master_MushakProductTypes_Code ON erp.Master_MushakProductTypes(OptionCode);
END
GO

-- ----------------------------------------------------------------------------
-- 9. UNITS OF MEASURE (UOM) MASTER (Dropdown Master)
-- ----------------------------------------------------------------------------
IF OBJECT_ID(N'erp.Master_UnitsOfMeasure', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Master_UnitsOfMeasure (
        Id               NVARCHAR(64)  NOT NULL CONSTRAINT PK_Master_UnitsOfMeasure PRIMARY KEY,
        OptionCode       NVARCHAR(40)  NOT NULL,
        UnitName         NVARCHAR(100) NOT NULL,
        DefaultHsCode    NVARCHAR(50)  NULL,
        Description      NVARCHAR(350) NULL,
        Status           NVARCHAR(20)  NOT NULL DEFAULT N'Active'
                         CONSTRAINT CK_Master_UnitsOfMeasure_Status CHECK (Status IN (N'Active', N'Inactive')),
        IsDemo           BIT           NOT NULL DEFAULT 0,
        CreatedAt        DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt        DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE UNIQUE INDEX UX_Master_UnitsOfMeasure_Code ON erp.Master_UnitsOfMeasure(OptionCode);
END
GO

-- ----------------------------------------------------------------------------
-- 10. MATERIAL / SUBSTRATE MASTER (Dropdown Master)
-- ----------------------------------------------------------------------------
IF OBJECT_ID(N'erp.Master_MaterialsSubstrates', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Master_MaterialsSubstrates (
        Id               NVARCHAR(64)  NOT NULL CONSTRAINT PK_Master_MaterialsSubstrates PRIMARY KEY,
        OptionCode       NVARCHAR(40)  NOT NULL,
        MaterialName     NVARCHAR(160) NOT NULL,
        DefaultHsCode    NVARCHAR(50)  NULL,
        Description      NVARCHAR(350) NULL,
        Status           NVARCHAR(20)  NOT NULL DEFAULT N'Active'
                         CONSTRAINT CK_Master_MaterialsSubstrates_Status CHECK (Status IN (N'Active', N'Inactive')),
        IsDemo           BIT           NOT NULL DEFAULT 0,
        CreatedAt        DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt        DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE UNIQUE INDEX UX_Master_MaterialsSubstrates_Code ON erp.Master_MaterialsSubstrates(OptionCode);
END
GO

-- ----------------------------------------------------------------------------
-- 10B. PAYMENT TERM MASTER (Dropdown Master)
-- ----------------------------------------------------------------------------
IF OBJECT_ID(N'erp.Master_PaymentTerms', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Master_PaymentTerms (
        Id               NVARCHAR(64)  NOT NULL CONSTRAINT PK_Master_PaymentTerms PRIMARY KEY,
        OptionCode       NVARCHAR(40)  NOT NULL,
        TermName         NVARCHAR(200) NOT NULL,
        DefaultHsCode    NVARCHAR(50)  NULL,
        Description      NVARCHAR(350) NULL,
        Status           NVARCHAR(20)  NOT NULL DEFAULT N'Active'
                         CONSTRAINT CK_Master_PaymentTerms_Status CHECK (Status IN (N'Active', N'Inactive')),
        IsDemo           BIT           NOT NULL DEFAULT 0,
        CreatedAt        DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt        DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE UNIQUE INDEX UX_Master_PaymentTerms_Code ON erp.Master_PaymentTerms(OptionCode);
END
GO

-- ----------------------------------------------------------------------------
-- 10C. SHIPPING TERM MASTER (Dropdown Master)
-- ----------------------------------------------------------------------------
IF OBJECT_ID(N'erp.Master_ShippingTerms', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Master_ShippingTerms (
        Id               NVARCHAR(64)  NOT NULL CONSTRAINT PK_Master_ShippingTerms PRIMARY KEY,
        OptionCode       NVARCHAR(40)  NOT NULL,
        TermName         NVARCHAR(100) NOT NULL,
        DefaultHsCode    NVARCHAR(50)  NULL,
        Description      NVARCHAR(350) NULL,
        Status           NVARCHAR(20)  NOT NULL DEFAULT N'Active'
                         CONSTRAINT CK_Master_ShippingTerms_Status CHECK (Status IN (N'Active', N'Inactive')),
        IsDemo           BIT           NOT NULL DEFAULT 0,
        CreatedAt        DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt        DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE UNIQUE INDEX UX_Master_ShippingTerms_Code ON erp.Master_ShippingTerms(OptionCode);
END
GO

-- ----------------------------------------------------------------------------
-- 10D. SHIPPING MODE MASTER (Dropdown Master)
-- ----------------------------------------------------------------------------
IF OBJECT_ID(N'erp.Master_ShippingModes', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Master_ShippingModes (
        Id               NVARCHAR(64)  NOT NULL CONSTRAINT PK_Master_ShippingModes PRIMARY KEY,
        OptionCode       NVARCHAR(40)  NOT NULL,
        ModeName         NVARCHAR(100) NOT NULL,
        DefaultHsCode    NVARCHAR(50)  NULL,
        Description      NVARCHAR(350) NULL,
        Status           NVARCHAR(20)  NOT NULL DEFAULT N'Active'
                         CONSTRAINT CK_Master_ShippingModes_Status CHECK (Status IN (N'Active', N'Inactive')),
        IsDemo           BIT           NOT NULL DEFAULT 0,
        CreatedAt        DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt        DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE UNIQUE INDEX UX_Master_ShippingModes_Code ON erp.Master_ShippingModes(OptionCode);
END
GO

-- ----------------------------------------------------------------------------
-- 11. PRODUCT, ARTWORK & TECHNICAL SPECIFICATION MASTER
-- ----------------------------------------------------------------------------
IF OBJECT_ID(N'erp.Master_ProductsArtworks', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Master_ProductsArtworks (
        Id                      NVARCHAR(64)   NOT NULL CONSTRAINT PK_Master_ProductsArtworks PRIMARY KEY,
        ArtworkCode             NVARCHAR(100)  NOT NULL,
        FileName                NVARCHAR(260)  NOT NULL DEFAULT N'',
        LabelType               NVARCHAR(120)  NOT NULL DEFAULT N'',
        Retailer                NVARCHAR(150)  NOT NULL DEFAULT N'',
        Customer                NVARCHAR(200)  NOT NULL DEFAULT N'',
        ProductCode             NVARCHAR(120)  NOT NULL,
        ProductName             NVARCHAR(250)  NULL,
        ProductCategory         NVARCHAR(100)  NULL,
        BarcodeNo               NVARCHAR(120)  NOT NULL DEFAULT N'',
        Color                   NVARCHAR(120)  NOT NULL DEFAULT N'',
        SizeMark                NVARCHAR(100)  NOT NULL DEFAULT N'',
        Unit                    NVARCHAR(30)   NOT NULL DEFAULT N'MM',
        Width                   DECIMAL(12,3)  NOT NULL DEFAULT 0,
        Length                  DECIMAL(12,3)  NOT NULL DEFAULT 0,
        FoldType                NVARCHAR(100)  NOT NULL DEFAULT N'',
        Material                NVARCHAR(160)  NULL,
        FrontBackColor          NVARCHAR(120)  NOT NULL DEFAULT N'',
        FrontColor              NVARCHAR(100)  NULL,
        BackColor               NVARCHAR(100)  NULL,
        CylinderGearSize        NVARCHAR(100)  NOT NULL DEFAULT N'',
        NoOfPlates              INT            NOT NULL DEFAULT 0,
        PlateThickness          NVARCHAR(80)   NOT NULL DEFAULT N'',
        PlatesUps               INT            NOT NULL DEFAULT 0,
        StitchingValue          NVARCHAR(80)   NOT NULL DEFAULT N'',
        PlatesAvailable         NVARCHAR(10)   NOT NULL DEFAULT N'No',
        Revision                NVARCHAR(40)   NOT NULL DEFAULT N'Rev 1.0',
        PreviousRevisionId      NVARCHAR(64)   NULL,
        WorkflowStatus          NVARCHAR(40)   NOT NULL DEFAULT N'Approved',
        ProductStatus           NVARCHAR(40)   NULL,
        DefaultSellingPriceUsd  DECIMAL(16,6)  NULL,
        CreatedBy               NVARCHAR(120)  NULL,
        CreatedDate             NVARCHAR(30)   NULL,
        EffectiveDate           NVARCHAR(30)   NOT NULL DEFAULT N'',
        Remarks                 NVARCHAR(500)  NULL,
        CustomSpecsJson         NVARCHAR(MAX)  NULL,
        ProductCodeErp          NVARCHAR(250)  NOT NULL,
        TechnicalDescription    NVARCHAR(500)  NOT NULL DEFAULT N'',
        UpdatedAt               NVARCHAR(50)   NOT NULL DEFAULT N'',
        IsDemo                  BIT            NOT NULL DEFAULT 0,
        CreatedAtUtc            DATETIME2      NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAtUtc            DATETIME2      NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE INDEX IX_Master_ProductsArtworks_ArtworkCode ON erp.Master_ProductsArtworks(ArtworkCode);
    CREATE INDEX IX_Master_ProductsArtworks_ProductCode ON erp.Master_ProductsArtworks(ProductCode, Retailer);
    CREATE INDEX IX_Master_ProductsArtworks_ErpCode ON erp.Master_ProductsArtworks(ProductCodeErp);
END
GO

-- ----------------------------------------------------------------------------
-- 12. SUPPLIER PRICE BOOK & PRODUCT-SUPPLIER RATE MAPPING MASTER
-- ----------------------------------------------------------------------------
IF OBJECT_ID(N'erp.Master_SupplierPriceBook', N'U') IS NULL
BEGIN
    CREATE TABLE erp.Master_SupplierPriceBook (
        Id                    NVARCHAR(64)   NOT NULL CONSTRAINT PK_Master_SupplierPriceBook PRIMARY KEY,
        SupplierName          NVARCHAR(200)  NOT NULL,
        SupplierAddress       NVARCHAR(400)  NOT NULL DEFAULT N'',
        ContactPerson         NVARCHAR(150)  NOT NULL DEFAULT N'',
        Phone                 NVARCHAR(60)   NOT NULL DEFAULT N'',
        Email                 NVARCHAR(180)  NOT NULL DEFAULT N'',
        CcEmails              NVARCHAR(400)  NOT NULL DEFAULT N'',
        Retailer              NVARCHAR(150)  NOT NULL DEFAULT N'',
        ProductCode           NVARCHAR(120)  NOT NULL,
        SupplierProductCode   NVARCHAR(120)  NULL,
        ProductType           NVARCHAR(120)  NOT NULL DEFAULT N'',
        MushakProductType     NVARCHAR(120)  NOT NULL DEFAULT N'',
        HsCode                NVARCHAR(50)   NOT NULL DEFAULT N'',
        Uom                   NVARCHAR(30)   NULL,
        Width                 DECIMAL(12,3)  NULL,
        Length                DECIMAL(12,3)  NULL,
        Height                DECIMAL(12,3)  NULL,
        Moq                   INT            NULL,
        IsPreferred           BIT            NOT NULL DEFAULT 0,
        AgreedLeadTimeWd      INT            NOT NULL DEFAULT 7,
        WeightPerPcsGrams     DECIMAL(12,4)  NOT NULL DEFAULT 0,
        DevelopmentStatus     NVARCHAR(60)   NULL,
        ApprovalStatus        NVARCHAR(40)   NOT NULL DEFAULT N'Approved',
        Remarks               NVARCHAR(500)  NULL,
        InputCurrency         NVARCHAR(10)   NOT NULL DEFAULT N'BDT',
        TaxMode               NVARCHAR(20)   NOT NULL DEFAULT N'Inclusive',
        BuyingPriceInVatTds   DECIMAL(16,6)  NOT NULL DEFAULT 0,
        ConversionRate        DECIMAL(12,4)  NOT NULL DEFAULT 120,
        VatRatePct            DECIMAL(6,2)   NOT NULL DEFAULT 15,
        TdsRatePct            DECIMAL(6,2)   NOT NULL DEFAULT 5,
        VdsRatePct            DECIMAL(6,2)   NOT NULL DEFAULT 10,
        VatAmountBdt          DECIMAL(16,6)  NOT NULL DEFAULT 0,
        TdsAmountBdt          DECIMAL(16,6)  NOT NULL DEFAULT 0,
        ActualVdsBdt          DECIMAL(16,6)  NOT NULL DEFAULT 0,
        NetBuyingPriceBdt     DECIMAL(16,6)  NOT NULL DEFAULT 0,
        NetPoUnitPriceUsd     DECIMAL(16,6)  NOT NULL DEFAULT 0,
        SellingPriceUsd       DECIMAL(16,6)  NOT NULL DEFAULT 0,
        EffectiveFrom         NVARCHAR(30)   NOT NULL DEFAULT N'',
        EffectiveTo           NVARCHAR(30)   NOT NULL DEFAULT N'',
        UpdatedAt             NVARCHAR(50)   NOT NULL DEFAULT N'',
        IsDemo                BIT            NOT NULL DEFAULT 0,
        CreatedAtUtc          DATETIME2      NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAtUtc          DATETIME2      NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE INDEX IX_Master_PriceBook_Lookup ON erp.Master_SupplierPriceBook(ProductCode, SupplierName, Retailer);
    CREATE INDEX IX_Master_PriceBook_Approval ON erp.Master_SupplierPriceBook(ApprovalStatus, IsPreferred);
END
GO

PRINT 'Step 02 complete: All 12 dedicated erp.Master_* tables verified/created.';
GO
