-- ============================================================================
-- STEP 01: CREATE DATABASE & ERP SCHEMA (SQL SERVER EXPRESS)
-- Project : Mainetti TLA Solutions Bangladesh Pvt. Ltd. — Operations ERP
-- Engine  : Microsoft SQL Server Express 2019 / 2022+ (T-SQL)
-- Usage   : Run this script FIRST in SSMS (SQL Server Management Studio).
--           Safe to re-run anytime (Idempotent).
-- ============================================================================

IF DB_ID(N'MainettiTlaErp') IS NULL
BEGIN
    CREATE DATABASE [MainettiTlaErp];
    PRINT 'Database [MainettiTlaErp] created successfully.';
END
ELSE
BEGIN
    PRINT 'Database [MainettiTlaErp] already exists. Skipping creation.';
END
GO

USE [MainettiTlaErp];
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

IF NOT EXISTS (SELECT 1 FROM sys.schemas WHERE name = N'erp')
BEGIN
    EXEC(N'CREATE SCHEMA [erp]');
    PRINT 'Schema [erp] created successfully.';
END
ELSE
BEGIN
    PRINT 'Schema [erp] already exists.';
END
GO
