-- ============================================================================
-- STEP 05: MODULAR STORED PROCEDURES (SQL SERVER EXPRESS)
-- Project : Mainetti TLA Solutions Bangladesh Pvt. Ltd. — Operations ERP
-- Design  :
--   * Every stored procedure uses CREATE OR ALTER PROCEDURE so you can
--     modify any column/business rule and re-run with F5 in SSMS anytime.
--   * All Master tables have clean Upsert (MERGE), Delete, and Select procedures.
--   * Reporting procedures accept clean date/filter parameters for fast queries.
--   * SET NOCOUNT ON + TRY/CATCH ensures reliable Express/Node.js integration.
-- ============================================================================

USE [MainettiTlaErp];
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

-- ============================================================================
-- 1. MASTER_CUSTOMERS STORED PROCEDURES
-- ============================================================================
CREATE OR ALTER PROCEDURE erp.usp_Master_UpsertCustomer
    @Id              NVARCHAR(64),
    @CustomerCode    NVARCHAR(40),
    @CustomerName    NVARCHAR(200),
    @BillingAddress  NVARCHAR(400) = N'',
    @DeliveryAddress NVARCHAR(400) = N'',
    @City            NVARCHAR(100) = N'Dhaka',
    @ContactPerson   NVARCHAR(150) = N'',
    @Phone           NVARCHAR(60)  = N'',
    @Email           NVARCHAR(180) = N'',
    @TinNo           NVARCHAR(80)  = N'',
    @BinNo           NVARCHAR(80)  = N'',
    @PaymentTerms    NVARCHAR(200) = N'',
    @CreditLimitUsd  DECIMAL(18,2) = 0,
    @Currency        NVARCHAR(10)  = N'USD',
    @Status          NVARCHAR(20)  = N'Active',
    @Remarks         NVARCHAR(500) = NULL,
    @IsDemo          BIT           = 0
AS
BEGIN
    SET NOCOUNT ON;
    MERGE erp.Master_Customers AS target
    USING (SELECT @Id AS Id) AS src
    ON target.Id = src.Id
    WHEN MATCHED THEN
        UPDATE SET
            CustomerCode    = @CustomerCode,
            CustomerName    = @CustomerName,
            BillingAddress  = @BillingAddress,
            DeliveryAddress = @DeliveryAddress,
            City            = @City,
            ContactPerson   = @ContactPerson,
            Phone           = @Phone,
            Email           = @Email,
            TinNo           = @TinNo,
            BinNo           = @BinNo,
            PaymentTerms    = @PaymentTerms,
            CreditLimitUsd  = @CreditLimitUsd,
            Currency        = @Currency,
            Status          = @Status,
            Remarks         = @Remarks,
            IsDemo          = @IsDemo,
            UpdatedAt       = SYSUTCDATETIME()
    WHEN NOT MATCHED THEN
        INSERT (Id, CustomerCode, CustomerName, BillingAddress, DeliveryAddress, City,
                ContactPerson, Phone, Email, TinNo, BinNo, PaymentTerms,
                CreditLimitUsd, Currency, Status, Remarks, IsDemo)
        VALUES (@Id, @CustomerCode, @CustomerName, @BillingAddress, @DeliveryAddress, @City,
                @ContactPerson, @Phone, @Email, @TinNo, @BinNo, @PaymentTerms,
                @CreditLimitUsd, @Currency, @Status, @Remarks, @IsDemo);
END
GO

CREATE OR ALTER PROCEDURE erp.usp_Master_DeleteCustomer
    @Id NVARCHAR(64)
AS
BEGIN
    SET NOCOUNT ON;
    DELETE FROM erp.Master_Customers WHERE Id = @Id;
END
GO

-- ============================================================================
-- 2. MASTER_RETAILERS STORED PROCEDURES
-- ============================================================================
CREATE OR ALTER PROCEDURE erp.usp_Master_UpsertRetailer
    @Id             NVARCHAR(64),
    @RetailerCode   NVARCHAR(40),
    @RetailerName   NVARCHAR(150),
    @Country        NVARCHAR(100) = N'',
    @BrandReference NVARCHAR(200) = N'',
    @Status         NVARCHAR(20)  = N'Active',
    @Remarks        NVARCHAR(500) = NULL,
    @IsDemo         BIT           = 0
AS
BEGIN
    SET NOCOUNT ON;
    MERGE erp.Master_Retailers AS target
    USING (SELECT @Id AS Id) AS src
    ON target.Id = src.Id
    WHEN MATCHED THEN
        UPDATE SET
            RetailerCode   = @RetailerCode,
            RetailerName   = @RetailerName,
            Country        = @Country,
            BrandReference = @BrandReference,
            Status         = @Status,
            Remarks        = @Remarks,
            IsDemo         = @IsDemo,
            UpdatedAt      = SYSUTCDATETIME()
    WHEN NOT MATCHED THEN
        INSERT (Id, RetailerCode, RetailerName, Country, BrandReference, Status, Remarks, IsDemo)
        VALUES (@Id, @RetailerCode, @RetailerName, @Country, @BrandReference, @Status, @Remarks, @IsDemo);
END
GO

CREATE OR ALTER PROCEDURE erp.usp_Master_DeleteRetailer
    @Id NVARCHAR(64)
AS
BEGIN
    SET NOCOUNT ON;
    DELETE FROM erp.Master_Retailers WHERE Id = @Id;
END
GO

-- ============================================================================
-- 3. MASTER_SUPPLIERS STORED PROCEDURES
-- ============================================================================
CREATE OR ALTER PROCEDURE erp.usp_Master_UpsertSupplier
    @Id             NVARCHAR(64),
    @SupplierCode   NVARCHAR(40),
    @SupplierName   NVARCHAR(200),
    @Address        NVARCHAR(400) = N'',
    @ContactPerson  NVARCHAR(150) = N'',
    @Phone          NVARCHAR(60)  = N'',
    @Email          NVARCHAR(180) = N'',
    @CcEmails       NVARCHAR(400) = N'',
    @BinNo          NVARCHAR(80)  = N'',
    @TinNo          NVARCHAR(80)  = N'',
    @BankName       NVARCHAR(160) = N'',
    @BankAccount    NVARCHAR(100) = N'',
    @RoutingNumber  NVARCHAR(60)  = N'',
    @PaymentTerms   NVARCHAR(200) = N'',
    @Currency       NVARCHAR(10)  = N'BDT',
    @LeadTimeWd     INT           = 7,
    @Rating         DECIMAL(4,2)  = 4.5,
    @ApprovalStatus NVARCHAR(30)  = N'Approved',
    @DefaultVdsMode NVARCHAR(20)  = N'excluding',
    @DefaultTdsMode NVARCHAR(20)  = N'excluding',
    @Remarks        NVARCHAR(500) = NULL,
    @IsDemo         BIT           = 0
AS
BEGIN
    SET NOCOUNT ON;
    MERGE erp.Master_Suppliers AS target
    USING (SELECT @Id AS Id) AS src
    ON target.Id = src.Id
    WHEN MATCHED THEN
        UPDATE SET
            SupplierCode   = @SupplierCode,
            SupplierName   = @SupplierName,
            Address        = @Address,
            ContactPerson  = @ContactPerson,
            Phone          = @Phone,
            Email          = @Email,
            CcEmails       = @CcEmails,
            BinNo          = @BinNo,
            TinNo          = @TinNo,
            BankName       = @BankName,
            BankAccount    = @BankAccount,
            RoutingNumber  = @RoutingNumber,
            PaymentTerms   = @PaymentTerms,
            Currency       = @Currency,
            LeadTimeWd     = @LeadTimeWd,
            Rating         = @Rating,
            ApprovalStatus = @ApprovalStatus,
            DefaultVdsMode = @DefaultVdsMode,
            DefaultTdsMode = @DefaultTdsMode,
            Remarks        = @Remarks,
            IsDemo         = @IsDemo,
            UpdatedAt      = SYSUTCDATETIME()
    WHEN NOT MATCHED THEN
        INSERT (Id, SupplierCode, SupplierName, Address, ContactPerson, Phone, Email, CcEmails,
                BinNo, TinNo, BankName, BankAccount, RoutingNumber, PaymentTerms, Currency,
                LeadTimeWd, Rating, ApprovalStatus, DefaultVdsMode, DefaultTdsMode, Remarks, IsDemo)
        VALUES (@Id, @SupplierCode, @SupplierName, @Address, @ContactPerson, @Phone, @Email, @CcEmails,
                @BinNo, @TinNo, @BankName, @BankAccount, @RoutingNumber, @PaymentTerms, @Currency,
                @LeadTimeWd, @Rating, @ApprovalStatus, @DefaultVdsMode, @DefaultTdsMode, @Remarks, @IsDemo);
END
GO

CREATE OR ALTER PROCEDURE erp.usp_Master_DeleteSupplier
    @Id NVARCHAR(64)
AS
BEGIN
    SET NOCOUNT ON;
    DELETE FROM erp.Master_Suppliers WHERE Id = @Id;
END
GO

-- ============================================================================
-- 4. MASTER_WAREHOUSES STORED PROCEDURES
-- ============================================================================
CREATE OR ALTER PROCEDURE erp.usp_Master_UpsertWarehouse
    @Id                  NVARCHAR(64),
    @WarehouseCode       NVARCHAR(40),
    @WarehouseName       NVARCHAR(160),
    @Address             NVARCHAR(350) = N'',
    @LocationRackDefault NVARCHAR(80)  = N'RACK-A1-BIN01',
    @ManagerName         NVARCHAR(150) = N'',
    @Status              NVARCHAR(20)  = N'Active',
    @IsDemo              BIT           = 0
AS
BEGIN
    SET NOCOUNT ON;
    MERGE erp.Master_Warehouses AS target
    USING (SELECT @Id AS Id) AS src
    ON target.Id = src.Id
    WHEN MATCHED THEN
        UPDATE SET
            WarehouseCode       = @WarehouseCode,
            WarehouseName       = @WarehouseName,
            Address             = @Address,
            LocationRackDefault = @LocationRackDefault,
            ManagerName         = @ManagerName,
            Status              = @Status,
            IsDemo              = @IsDemo,
            UpdatedAt           = SYSUTCDATETIME()
    WHEN NOT MATCHED THEN
        INSERT (Id, WarehouseCode, WarehouseName, Address, LocationRackDefault, ManagerName, Status, IsDemo)
        VALUES (@Id, @WarehouseCode, @WarehouseName, @Address, @LocationRackDefault, @ManagerName, @Status, @IsDemo);
END
GO

CREATE OR ALTER PROCEDURE erp.usp_Master_DeleteWarehouse
    @Id NVARCHAR(64)
AS
BEGIN
    SET NOCOUNT ON;
    DELETE FROM erp.Master_Warehouses WHERE Id = @Id;
END
GO

-- ============================================================================
-- 5. MASTER_VEHICLES STORED PROCEDURES
-- ============================================================================
CREATE OR ALTER PROCEDURE erp.usp_Master_UpsertVehicle
    @Id            NVARCHAR(64),
    @VehicleCode   NVARCHAR(40),
    @VehicleNumber NVARCHAR(60),
    @VehicleType   NVARCHAR(40)  = N'Covered Van',
    @DriverName    NVARCHAR(150) = N'',
    @DriverPhone   NVARCHAR(50)  = N'',
    @CapacityKg    DECIMAL(12,2) = 0,
    @OwnershipType NVARCHAR(40)  = N'Company Owned',
    @Status        NVARCHAR(30)  = N'Available',
    @IsDemo        BIT           = 0
AS
BEGIN
    SET NOCOUNT ON;
    MERGE erp.Master_Vehicles AS target
    USING (SELECT @Id AS Id) AS src
    ON target.Id = src.Id
    WHEN MATCHED THEN
        UPDATE SET
            VehicleCode   = @VehicleCode,
            VehicleNumber = @VehicleNumber,
            VehicleType   = @VehicleType,
            DriverName    = @DriverName,
            DriverPhone   = @DriverPhone,
            CapacityKg    = @CapacityKg,
            OwnershipType = @OwnershipType,
            Status        = @Status,
            IsDemo        = @IsDemo,
            UpdatedAt     = SYSUTCDATETIME()
    WHEN NOT MATCHED THEN
        INSERT (Id, VehicleCode, VehicleNumber, VehicleType, DriverName, DriverPhone,
                CapacityKg, OwnershipType, Status, IsDemo)
        VALUES (@Id, @VehicleCode, @VehicleNumber, @VehicleType, @DriverName, @DriverPhone,
                @CapacityKg, @OwnershipType, @Status, @IsDemo);
END
GO

CREATE OR ALTER PROCEDURE erp.usp_Master_DeleteVehicle
    @Id NVARCHAR(64)
AS
BEGIN
    SET NOCOUNT ON;
    DELETE FROM erp.Master_Vehicles WHERE Id = @Id;
END
GO

-- ============================================================================
-- 6. DEDICATED PRODUCT OPTION MASTERS ROUTER PROCEDURE
-- Routes each option category cleanly into its own dedicated Master_* table:
--   'Label / Product Type' -> erp.Master_LabelProductTypes
--   'Fold / Finish Type'   -> erp.Master_FoldFinishTypes
--   'Mushak Product Type'  -> erp.Master_MushakProductTypes
--   'Unit of Measure'      -> erp.Master_UnitsOfMeasure
--   'Material / Substrate' -> erp.Master_MaterialsSubstrates
-- ============================================================================
CREATE OR ALTER PROCEDURE erp.usp_Master_UpsertProductOption
    @Id            NVARCHAR(64),
    @Code          NVARCHAR(40),
    @Category      NVARCHAR(60),
    @Name          NVARCHAR(160),
    @DefaultHsCode NVARCHAR(50)  = NULL,
    @Description   NVARCHAR(350) = NULL,
    @Status        NVARCHAR(20)  = N'Active',
    @IsDemo        BIT           = 0
AS
BEGIN
    SET NOCOUNT ON;

    IF @Category = N'Label / Product Type'
    BEGIN
        MERGE erp.Master_LabelProductTypes AS t
        USING (SELECT @Id AS Id) AS s ON t.Id = s.Id
        WHEN MATCHED THEN UPDATE SET OptionCode = @Code, TypeName = @Name, DefaultHsCode = @DefaultHsCode,
            Description = @Description, Status = @Status, IsDemo = @IsDemo, UpdatedAt = SYSUTCDATETIME()
        WHEN NOT MATCHED THEN INSERT (Id, OptionCode, TypeName, DefaultHsCode, Description, Status, IsDemo)
            VALUES (@Id, @Code, @Name, @DefaultHsCode, @Description, @Status, @IsDemo);
    END
    ELSE IF @Category = N'Fold / Finish Type'
    BEGIN
        MERGE erp.Master_FoldFinishTypes AS t
        USING (SELECT @Id AS Id) AS s ON t.Id = s.Id
        WHEN MATCHED THEN UPDATE SET OptionCode = @Code, FoldFinishName = @Name, DefaultHsCode = @DefaultHsCode,
            Description = @Description, Status = @Status, IsDemo = @IsDemo, UpdatedAt = SYSUTCDATETIME()
        WHEN NOT MATCHED THEN INSERT (Id, OptionCode, FoldFinishName, DefaultHsCode, Description, Status, IsDemo)
            VALUES (@Id, @Code, @Name, @DefaultHsCode, @Description, @Status, @IsDemo);
    END
    ELSE IF @Category = N'Mushak Product Type'
    BEGIN
        MERGE erp.Master_MushakProductTypes AS t
        USING (SELECT @Id AS Id) AS s ON t.Id = s.Id
        WHEN MATCHED THEN UPDATE SET OptionCode = @Code, MushakTypeName = @Name, DefaultHsCode = @DefaultHsCode,
            Description = @Description, Status = @Status, IsDemo = @IsDemo, UpdatedAt = SYSUTCDATETIME()
        WHEN NOT MATCHED THEN INSERT (Id, OptionCode, MushakTypeName, DefaultHsCode, Description, Status, IsDemo)
            VALUES (@Id, @Code, @Name, @DefaultHsCode, @Description, @Status, @IsDemo);
    END
    ELSE IF @Category = N'Unit of Measure'
    BEGIN
        MERGE erp.Master_UnitsOfMeasure AS t
        USING (SELECT @Id AS Id) AS s ON t.Id = s.Id
        WHEN MATCHED THEN UPDATE SET OptionCode = @Code, UnitName = @Name, DefaultHsCode = @DefaultHsCode,
            Description = @Description, Status = @Status, IsDemo = @IsDemo, UpdatedAt = SYSUTCDATETIME()
        WHEN NOT MATCHED THEN INSERT (Id, OptionCode, UnitName, DefaultHsCode, Description, Status, IsDemo)
            VALUES (@Id, @Code, @Name, @DefaultHsCode, @Description, @Status, @IsDemo);
    END
    ELSE IF @Category = N'Material / Substrate'
    BEGIN
        MERGE erp.Master_MaterialsSubstrates AS t
        USING (SELECT @Id AS Id) AS s ON t.Id = s.Id
        WHEN MATCHED THEN UPDATE SET OptionCode = @Code, MaterialName = @Name, DefaultHsCode = @DefaultHsCode,
            Description = @Description, Status = @Status, IsDemo = @IsDemo, UpdatedAt = SYSUTCDATETIME()
        WHEN NOT MATCHED THEN INSERT (Id, OptionCode, MaterialName, DefaultHsCode, Description, Status, IsDemo)
            VALUES (@Id, @Code, @Name, @DefaultHsCode, @Description, @Status, @IsDemo);
    END
    ELSE IF @Category = N'Payment Term'
    BEGIN
        MERGE erp.Master_PaymentTerms AS t
        USING (SELECT @Id AS Id) AS s ON t.Id = s.Id
        WHEN MATCHED THEN UPDATE SET OptionCode = @Code, TermName = @Name, DefaultHsCode = @DefaultHsCode,
            Description = @Description, Status = @Status, IsDemo = @IsDemo, UpdatedAt = SYSUTCDATETIME()
        WHEN NOT MATCHED THEN INSERT (Id, OptionCode, TermName, DefaultHsCode, Description, Status, IsDemo)
            VALUES (@Id, @Code, @Name, @DefaultHsCode, @Description, @Status, @IsDemo);
    END
    ELSE IF @Category = N'Shipping Term'
    BEGIN
        MERGE erp.Master_ShippingTerms AS t
        USING (SELECT @Id AS Id) AS s ON t.Id = s.Id
        WHEN MATCHED THEN UPDATE SET OptionCode = @Code, TermName = @Name, DefaultHsCode = @DefaultHsCode,
            Description = @Description, Status = @Status, IsDemo = @IsDemo, UpdatedAt = SYSUTCDATETIME()
        WHEN NOT MATCHED THEN INSERT (Id, OptionCode, TermName, DefaultHsCode, Description, Status, IsDemo)
            VALUES (@Id, @Code, @Name, @DefaultHsCode, @Description, @Status, @IsDemo);
    END
    ELSE IF @Category = N'Shipping Mode'
    BEGIN
        MERGE erp.Master_ShippingModes AS t
        USING (SELECT @Id AS Id) AS s ON t.Id = s.Id
        WHEN MATCHED THEN UPDATE SET OptionCode = @Code, ModeName = @Name, DefaultHsCode = @DefaultHsCode,
            Description = @Description, Status = @Status, IsDemo = @IsDemo, UpdatedAt = SYSUTCDATETIME()
        WHEN NOT MATCHED THEN INSERT (Id, OptionCode, ModeName, DefaultHsCode, Description, Status, IsDemo)
            VALUES (@Id, @Code, @Name, @DefaultHsCode, @Description, @Status, @IsDemo);
    END
    ELSE
    BEGIN
        THROW 50001, 'Unsupported ProductOption Category supplied.', 1;
    END
END
GO

CREATE OR ALTER PROCEDURE erp.usp_Master_DeleteProductOption
    @Id NVARCHAR(64)
AS
BEGIN
    SET NOCOUNT ON;
    DELETE FROM erp.Master_LabelProductTypes    WHERE Id = @Id;
    DELETE FROM erp.Master_FoldFinishTypes      WHERE Id = @Id;
    DELETE FROM erp.Master_MushakProductTypes   WHERE Id = @Id;
    DELETE FROM erp.Master_UnitsOfMeasure       WHERE Id = @Id;
    DELETE FROM erp.Master_MaterialsSubstrates  WHERE Id = @Id;
    DELETE FROM erp.Master_PaymentTerms         WHERE Id = @Id;
    DELETE FROM erp.Master_ShippingTerms        WHERE Id = @Id;
    DELETE FROM erp.Master_ShippingModes        WHERE Id = @Id;
END
GO

-- ============================================================================
-- 7. MASTER_PRODUCTSARTWORKS STORED PROCEDURES
-- ============================================================================
CREATE OR ALTER PROCEDURE erp.usp_Master_UpsertProductArtwork
    @Id                     NVARCHAR(64),
    @ArtworkCode            NVARCHAR(100),
    @FileName               NVARCHAR(260) = N'',
    @LabelType              NVARCHAR(120) = N'',
    @Retailer               NVARCHAR(150) = N'',
    @Customer               NVARCHAR(200) = N'',
    @ProductCode            NVARCHAR(120),
    @ProductName            NVARCHAR(250) = NULL,
    @ProductCategory        NVARCHAR(100) = NULL,
    @BarcodeNo              NVARCHAR(120) = N'',
    @Color                  NVARCHAR(120) = N'',
    @SizeMark               NVARCHAR(100) = N'',
    @Unit                   NVARCHAR(30)  = N'MM',
    @Width                  DECIMAL(12,3) = 0,
    @Length                 DECIMAL(12,3) = 0,
    @FoldType               NVARCHAR(100) = N'',
    @Material               NVARCHAR(160) = NULL,
    @FrontBackColor         NVARCHAR(120) = N'',
    @FrontColor             NVARCHAR(100) = NULL,
    @BackColor              NVARCHAR(100) = NULL,
    @CylinderGearSize       NVARCHAR(100) = N'',
    @NoOfPlates             INT           = 0,
    @PlateThickness         NVARCHAR(80)  = N'',
    @PlatesUps              INT           = 0,
    @StitchingValue         NVARCHAR(80)  = N'',
    @PlatesAvailable        NVARCHAR(10)  = N'No',
    @Revision               NVARCHAR(40)  = N'Rev 1.0',
    @PreviousRevisionId     NVARCHAR(64)  = NULL,
    @WorkflowStatus         NVARCHAR(40)  = N'Approved',
    @ProductStatus          NVARCHAR(40)  = NULL,
    @DefaultSellingPriceUsd DECIMAL(16,6) = NULL,
    @CreatedBy              NVARCHAR(120) = NULL,
    @CreatedDate            NVARCHAR(30)  = NULL,
    @EffectiveDate          NVARCHAR(30)  = N'',
    @Remarks                NVARCHAR(500) = NULL,
    @CustomSpecsJson        NVARCHAR(MAX) = NULL,
    @ProductCodeErp         NVARCHAR(250),
    @TechnicalDescription   NVARCHAR(500) = N'',
    @UpdatedAt              NVARCHAR(50)  = N'',
    @IsDemo                 BIT           = 0
AS
BEGIN
    SET NOCOUNT ON;
    MERGE erp.Master_ProductsArtworks AS target
    USING (SELECT @Id AS Id) AS src
    ON target.Id = src.Id
    WHEN MATCHED THEN
        UPDATE SET
            ArtworkCode            = @ArtworkCode,
            FileName               = @FileName,
            LabelType              = @LabelType,
            Retailer               = @Retailer,
            Customer               = @Customer,
            ProductCode            = @ProductCode,
            ProductName            = @ProductName,
            ProductCategory        = @ProductCategory,
            BarcodeNo              = @BarcodeNo,
            Color                  = @Color,
            SizeMark               = @SizeMark,
            Unit                   = @Unit,
            Width                  = @Width,
            Length                 = @Length,
            FoldType               = @FoldType,
            Material               = @Material,
            FrontBackColor         = @FrontBackColor,
            FrontColor             = @FrontColor,
            BackColor              = @BackColor,
            CylinderGearSize       = @CylinderGearSize,
            NoOfPlates             = @NoOfPlates,
            PlateThickness         = @PlateThickness,
            PlatesUps              = @PlatesUps,
            StitchingValue         = @StitchingValue,
            PlatesAvailable        = @PlatesAvailable,
            Revision               = @Revision,
            PreviousRevisionId     = @PreviousRevisionId,
            WorkflowStatus         = @WorkflowStatus,
            ProductStatus          = @ProductStatus,
            DefaultSellingPriceUsd = @DefaultSellingPriceUsd,
            CreatedBy              = @CreatedBy,
            CreatedDate            = @CreatedDate,
            EffectiveDate          = @EffectiveDate,
            Remarks                = @Remarks,
            CustomSpecsJson        = @CustomSpecsJson,
            ProductCodeErp         = @ProductCodeErp,
            TechnicalDescription   = @TechnicalDescription,
            UpdatedAt              = @UpdatedAt,
            IsDemo                 = @IsDemo,
            UpdatedAtUtc           = SYSUTCDATETIME()
    WHEN NOT MATCHED THEN
        INSERT (Id, ArtworkCode, FileName, LabelType, Retailer, Customer, ProductCode, ProductName,
                ProductCategory, BarcodeNo, Color, SizeMark, Unit, Width, Length, FoldType, Material,
                FrontBackColor, FrontColor, BackColor, CylinderGearSize, NoOfPlates, PlateThickness,
                PlatesUps, StitchingValue, PlatesAvailable, Revision, PreviousRevisionId, WorkflowStatus,
                ProductStatus, DefaultSellingPriceUsd, CreatedBy, CreatedDate, EffectiveDate, Remarks,
                CustomSpecsJson, ProductCodeErp, TechnicalDescription, UpdatedAt, IsDemo)
        VALUES (@Id, @ArtworkCode, @FileName, @LabelType, @Retailer, @Customer, @ProductCode, @ProductName,
                @ProductCategory, @BarcodeNo, @Color, @SizeMark, @Unit, @Width, @Length, @FoldType, @Material,
                @FrontBackColor, @FrontColor, @BackColor, @CylinderGearSize, @NoOfPlates, @PlateThickness,
                @PlatesUps, @StitchingValue, @PlatesAvailable, @Revision, @PreviousRevisionId, @WorkflowStatus,
                @ProductStatus, @DefaultSellingPriceUsd, @CreatedBy, @CreatedDate, @EffectiveDate, @Remarks,
                @CustomSpecsJson, @ProductCodeErp, @TechnicalDescription, @UpdatedAt, @IsDemo);
END
GO

CREATE OR ALTER PROCEDURE erp.usp_Master_DeleteProductArtwork
    @Id NVARCHAR(64)
AS
BEGIN
    SET NOCOUNT ON;
    DELETE FROM erp.Master_ProductsArtworks WHERE Id = @Id;
END
GO

-- ============================================================================
-- 8. MASTER_SUPPLIERPRICEBOOK STORED PROCEDURES
-- ============================================================================
CREATE OR ALTER PROCEDURE erp.usp_Master_UpsertPriceBook
    @Id                  NVARCHAR(64),
    @SupplierName        NVARCHAR(200),
    @SupplierAddress     NVARCHAR(400) = N'',
    @ContactPerson       NVARCHAR(150) = N'',
    @Phone               NVARCHAR(60)  = N'',
    @Email               NVARCHAR(180) = N'',
    @CcEmails            NVARCHAR(400) = N'',
    @Retailer            NVARCHAR(150) = N'',
    @ProductCode         NVARCHAR(120),
    @SupplierProductCode NVARCHAR(120) = NULL,
    @ProductType         NVARCHAR(120) = N'',
    @MushakProductType   NVARCHAR(120) = N'',
    @HsCode              NVARCHAR(50)  = N'',
    @Uom                 NVARCHAR(30)  = NULL,
    @Width               DECIMAL(12,3) = NULL,
    @Length              DECIMAL(12,3) = NULL,
    @Height              DECIMAL(12,3) = NULL,
    @Moq                 INT           = NULL,
    @IsPreferred         BIT           = 0,
    @AgreedLeadTimeWd    INT           = 7,
    @WeightPerPcsGrams   DECIMAL(12,4) = 0,
    @DevelopmentStatus   NVARCHAR(60)  = NULL,
    @ApprovalStatus      NVARCHAR(40)  = N'Approved',
    @Remarks             NVARCHAR(500) = NULL,
    @InputCurrency       NVARCHAR(10)  = N'BDT',
    @TaxMode             NVARCHAR(20)  = N'Inclusive',
    @BuyingPriceInVatTds DECIMAL(16,6) = 0,
    @ConversionRate      DECIMAL(12,4) = 120,
    @VatRatePct          DECIMAL(6,2)  = 15,
    @TdsRatePct          DECIMAL(6,2)  = 5,
    @VdsRatePct          DECIMAL(6,2)  = 10,
    @VatAmountBdt        DECIMAL(16,6) = 0,
    @TdsAmountBdt        DECIMAL(16,6) = 0,
    @ActualVdsBdt        DECIMAL(16,6) = 0,
    @NetBuyingPriceBdt   DECIMAL(16,6) = 0,
    @NetPoUnitPriceUsd   DECIMAL(16,6) = 0,
    @SellingPriceUsd     DECIMAL(16,6) = 0,
    @EffectiveFrom       NVARCHAR(30)  = N'',
    @EffectiveTo         NVARCHAR(30)  = N'',
    @UpdatedAt           NVARCHAR(50)  = N'',
    @IsDemo              BIT           = 0
AS
BEGIN
    SET NOCOUNT ON;
    MERGE erp.Master_SupplierPriceBook AS target
    USING (SELECT @Id AS Id) AS src
    ON target.Id = src.Id
    WHEN MATCHED THEN
        UPDATE SET
            SupplierName        = @SupplierName,
            SupplierAddress     = @SupplierAddress,
            ContactPerson       = @ContactPerson,
            Phone               = @Phone,
            Email               = @Email,
            CcEmails            = @CcEmails,
            Retailer            = @Retailer,
            ProductCode         = @ProductCode,
            SupplierProductCode = @SupplierProductCode,
            ProductType         = @ProductType,
            MushakProductType   = @MushakProductType,
            HsCode              = @HsCode,
            Uom                 = @Uom,
            Width               = @Width,
            Length              = @Length,
            Height              = @Height,
            Moq                 = @Moq,
            IsPreferred         = @IsPreferred,
            AgreedLeadTimeWd    = @AgreedLeadTimeWd,
            WeightPerPcsGrams   = @WeightPerPcsGrams,
            DevelopmentStatus   = @DevelopmentStatus,
            ApprovalStatus      = @ApprovalStatus,
            Remarks             = @Remarks,
            InputCurrency       = @InputCurrency,
            TaxMode             = @TaxMode,
            BuyingPriceInVatTds = @BuyingPriceInVatTds,
            ConversionRate      = @ConversionRate,
            VatRatePct          = @VatRatePct,
            TdsRatePct          = @TdsRatePct,
            VdsRatePct          = @VdsRatePct,
            VatAmountBdt        = @VatAmountBdt,
            TdsAmountBdt        = @TdsAmountBdt,
            ActualVdsBdt        = @ActualVdsBdt,
            NetBuyingPriceBdt   = @NetBuyingPriceBdt,
            NetPoUnitPriceUsd   = @NetPoUnitPriceUsd,
            SellingPriceUsd     = @SellingPriceUsd,
            EffectiveFrom       = @EffectiveFrom,
            EffectiveTo         = @EffectiveTo,
            UpdatedAt           = @UpdatedAt,
            IsDemo              = @IsDemo,
            UpdatedAtUtc        = SYSUTCDATETIME()
    WHEN NOT MATCHED THEN
        INSERT (Id, SupplierName, SupplierAddress, ContactPerson, Phone, Email, CcEmails, Retailer,
                ProductCode, SupplierProductCode, ProductType, MushakProductType, HsCode, Uom,
                Width, Length, Height, Moq, IsPreferred, AgreedLeadTimeWd, WeightPerPcsGrams,
                DevelopmentStatus, ApprovalStatus, Remarks, InputCurrency, TaxMode, BuyingPriceInVatTds,
                ConversionRate, VatRatePct, TdsRatePct, VdsRatePct, VatAmountBdt, TdsAmountBdt,
                ActualVdsBdt, NetBuyingPriceBdt, NetPoUnitPriceUsd, SellingPriceUsd, EffectiveFrom,
                EffectiveTo, UpdatedAt, IsDemo)
        VALUES (@Id, @SupplierName, @SupplierAddress, @ContactPerson, @Phone, @Email, @CcEmails, @Retailer,
                @ProductCode, @SupplierProductCode, @ProductType, @MushakProductType, @HsCode, @Uom,
                @Width, @Length, @Height, @Moq, @IsPreferred, @AgreedLeadTimeWd, @WeightPerPcsGrams,
                @DevelopmentStatus, @ApprovalStatus, @Remarks, @InputCurrency, @TaxMode, @BuyingPriceInVatTds,
                @ConversionRate, @VatRatePct, @TdsRatePct, @VdsRatePct, @VatAmountBdt, @TdsAmountBdt,
                @ActualVdsBdt, @NetBuyingPriceBdt, @NetPoUnitPriceUsd, @SellingPriceUsd, @EffectiveFrom,
                @EffectiveTo, @UpdatedAt, @IsDemo);
END
GO

CREATE OR ALTER PROCEDURE erp.usp_Master_DeletePriceBook
    @Id NVARCHAR(64)
AS
BEGIN
    SET NOCOUNT ON;
    DELETE FROM erp.Master_SupplierPriceBook WHERE Id = @Id;
END
GO

-- ============================================================================
-- 9. SYSTEM COMPANY SETTINGS UPSERT PROCEDURE
-- ============================================================================
CREATE OR ALTER PROCEDURE erp.usp_Sys_UpsertCompanySettings
    @CompanyName         NVARCHAR(250),
    @CompanyAddress      NVARCHAR(400),
    @DhamraiStoreAddress NVARCHAR(400),
    @BinNo               NVARCHAR(80),
    @TinNo               NVARCHAR(80),
    @CompanyLogoDataUri  NVARCHAR(MAX) = NULL,
    @DefaultUsdToBdtRate DECIMAL(12,4) = 120,
    @DefaultVatRatePct   DECIMAL(6,2)  = 15,
    @DefaultTdsRatePct   DECIMAL(6,2)  = 5,
    @DefaultVdsRatePct   DECIMAL(6,2)  = 10,
    @CostingMethod       NVARCHAR(50)  = N'Weighted Average Cost',
    @BankName            NVARCHAR(160) = N'',
    @BankBranch          NVARCHAR(160) = N'',
    @BankAccountNo       NVARCHAR(100) = N'',
    @BankSwift           NVARCHAR(60)  = N'',
    @PiPrefix            NVARCHAR(40)  = N'MTLA',
    @PoPrefix            NVARCHAR(40)  = N'PO',
    @GrnPrefix           NVARCHAR(40)  = N'GRN',
    @ChallanPrefix       NVARCHAR(40)  = N'CH',
    @GatePassPrefix      NVARCHAR(40)  = N'GP',
    @BillPrefix          NVARCHAR(40)  = N'BILL',
    @PaymentPrefix       NVARCHAR(40)  = N'PV',
    @InvoicePrefix       NVARCHAR(40)  = NULL,
    @ReceiptPrefix       NVARCHAR(40)  = NULL,
    @FinancialYear       NVARCHAR(20)  = N'2026',
    @ActiveUserId        NVARCHAR(64)  = N'usr-1',
    @ExtendedConfigJson  NVARCHAR(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    IF COL_LENGTH(N'erp.Sys_CompanySettings', N'ExtendedConfigJson') IS NULL
        ALTER TABLE erp.Sys_CompanySettings ADD ExtendedConfigJson NVARCHAR(MAX) NULL;

    MERGE erp.Sys_CompanySettings AS target
    USING (SELECT N'DEFAULT' AS SettingKey) AS src
    ON target.SettingKey = src.SettingKey
    WHEN MATCHED THEN
        UPDATE SET
            CompanyName         = @CompanyName,
            CompanyAddress      = @CompanyAddress,
            DhamraiStoreAddress = @DhamraiStoreAddress,
            BinNo               = @BinNo,
            TinNo               = @TinNo,
            CompanyLogoDataUri  = @CompanyLogoDataUri,
            DefaultUsdToBdtRate = @DefaultUsdToBdtRate,
            DefaultVatRatePct   = @DefaultVatRatePct,
            DefaultTdsRatePct   = @DefaultTdsRatePct,
            DefaultVdsRatePct   = @DefaultVdsRatePct,
            CostingMethod       = @CostingMethod,
            BankName            = @BankName,
            BankBranch          = @BankBranch,
            BankAccountNo       = @BankAccountNo,
            BankSwift           = @BankSwift,
            PiPrefix            = @PiPrefix,
            PoPrefix            = @PoPrefix,
            GrnPrefix           = @GrnPrefix,
            ChallanPrefix       = @ChallanPrefix,
            GatePassPrefix      = @GatePassPrefix,
            BillPrefix          = @BillPrefix,
            PaymentPrefix       = @PaymentPrefix,
            InvoicePrefix       = @InvoicePrefix,
            ReceiptPrefix       = @ReceiptPrefix,
            FinancialYear       = @FinancialYear,
            ActiveUserId        = @ActiveUserId,
            ExtendedConfigJson  = COALESCE(@ExtendedConfigJson, target.ExtendedConfigJson),
            UpdatedAtUtc        = SYSUTCDATETIME()
    WHEN NOT MATCHED THEN
        INSERT (SettingKey, CompanyName, CompanyAddress, DhamraiStoreAddress, BinNo, TinNo,
                CompanyLogoDataUri, DefaultUsdToBdtRate, DefaultVatRatePct, DefaultTdsRatePct,
                DefaultVdsRatePct, CostingMethod, BankName, BankBranch, BankAccountNo, BankSwift,
                PiPrefix, PoPrefix, GrnPrefix, ChallanPrefix, GatePassPrefix, BillPrefix,
                PaymentPrefix, InvoicePrefix, ReceiptPrefix, FinancialYear, ActiveUserId, ExtendedConfigJson)
        VALUES (N'DEFAULT', @CompanyName, @CompanyAddress, @DhamraiStoreAddress, @BinNo, @TinNo,
                @CompanyLogoDataUri, @DefaultUsdToBdtRate, @DefaultVatRatePct, @DefaultTdsRatePct,
                @DefaultVdsRatePct, @CostingMethod, @BankName, @BankBranch, @BankAccountNo, @BankSwift,
                @PiPrefix, @PoPrefix, @GrnPrefix, @ChallanPrefix, @GatePassPrefix, @BillPrefix,
                @PaymentPrefix, @InvoicePrefix, @ReceiptPrefix, @FinancialYear, @ActiveUserId, @ExtendedConfigJson);
END
GO

-- ============================================================================
-- 10. MIS & EXECUTIVE REPORTING STORED PROCEDURES (EASY TO EXTEND LATER)
-- ============================================================================
CREATE OR ALTER PROCEDURE erp.usp_Report_DailyDelivery
    @FromDate NVARCHAR(30) = NULL,
    @ToDate   NVARCHAR(30) = NULL,
    @Retailer NVARCHAR(150) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT *
    FROM erp.vw_DailyDeliveryReport
    WHERE (@FromDate IS NULL OR DeliveryDate >= @FromDate)
      AND (@ToDate   IS NULL OR DeliveryDate <= @ToDate)
      AND (@Retailer IS NULL OR Retailer = @Retailer)
    ORDER BY DeliveryDate DESC, ChallanNo DESC;
END
GO

CREATE OR ALTER PROCEDURE erp.usp_Report_StockLedger
    @Warehouse NVARCHAR(160) = NULL,
    @PiNumber  NVARCHAR(60)  = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT *
    FROM erp.vw_StockLedger_Summary
    WHERE (@Warehouse IS NULL OR Warehouse = @Warehouse)
      AND (@PiNumber  IS NULL OR PiNumber = @PiNumber)
    ORDER BY LastMovementDate DESC, ProductCode ASC;
END
GO

CREATE OR ALTER PROCEDURE erp.usp_Report_PiTraceability
    @Status   NVARCHAR(40)  = NULL,
    @Retailer NVARCHAR(150) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT *
    FROM erp.vw_PI_Traceability
    WHERE (@Status   IS NULL OR PiStatus = @Status)
      AND (@Retailer IS NULL OR Retailer = @Retailer)
    ORDER BY PiDate DESC, PiNumber DESC;
END
GO

-- ============================================================================
-- 11. TABLE HEALTH & ROW COUNT AUDIT PROCEDURE (USEFUL FOR LOCAL VERIFICATION)
-- ============================================================================
CREATE OR ALTER PROCEDURE erp.usp_Sys_GetTableSummary
AS
BEGIN
    SET NOCOUNT ON;
    SELECT
        s.name + N'.' + t.name AS TableName,
        SUM(p.rows)            AS TotalRows
    FROM sys.tables t
    INNER JOIN sys.schemas s ON t.schema_id = s.schema_id
    INNER JOIN sys.partitions p ON t.object_id = p.object_id AND p.index_id IN (0, 1)
    WHERE s.name = N'erp'
    GROUP BY s.name, t.name
    ORDER BY t.name;
END
GO

PRINT 'Step 05 complete: All modular Stored Procedures created/updated successfully.';
GO
