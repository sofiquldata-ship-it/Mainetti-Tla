# Mainetti TLA ERP — Local SQL Server Express Setup Guide (English & বাংলা)

This guide explains how to run the **Mainetti TLA Bangladesh Operations ERP** on your local computer connected to **Microsoft SQL Server Express (`SQLEXPRESS`)**.

---

## 1. Prerequisites on Your Local Computer
1. **Node.js v20+** installed ([nodejs.org](https://nodejs.org)).
2. **Microsoft SQL Server Express (2019 or 2022)** + **SQL Server Management Studio (SSMS)**.

---

## 2. Enable TCP/IP & SQL Login in SQL Server Express (Important!)
1. Open **SQL Server Configuration Manager** (Windows Search).
2. Go to **SQL Server Network Configuration** -> **Protocols for SQLEXPRESS**.
3. Right-click **TCP/IP** -> **Enable**.
4. Right-click **TCP/IP** -> **Properties** -> **IP Addresses** tab -> scroll to **IPAll**:
   - Set **TCP Dynamic Ports** to blank (empty).
   - Set **TCP Port** to `1433`.
5. Go to **SQL Server Services** -> right-click **SQL Server (SQLEXPRESS)** -> **Restart**.
6. In **SSMS**, right-click your server -> **Properties** -> **Security** -> select **SQL Server and Windows Authentication mode**, then restart SQL Server.
7. Enable a SQL login (e.g., create a dedicated user `erp_user` with `db_owner` role on `MainettiTlaErp`, or enable `sa` with a strong password).

---

## 3. Run the 5 Modular SQL Scripts in SSMS (In Exact Order)
Open each file from the `/database/` folder in SSMS and press **F5 (Execute)**:

1. `database/01_create_database_and_schema.sql` — Creates database `MainettiTlaErp` at `E:\MY_APP_2026\Mainetti Tla App\Database\` (`MainettiTlaErp.mdf` & `MainettiTlaErp_log.ldf`) and schema `erp`. (If SSMS shows `Access is denied`, right-click the `Database` folder -> Properties -> Security -> grant Full Control/Modify to `NT SERVICE\MSSQL$SQLEXPRESS`.)
2. `database/02_master_tables.sql` — Creates **12 dedicated Master Data tables** (`erp.Master_*`):
   - `erp.Master_Customers`
   - `erp.Master_Retailers`
   - `erp.Master_Suppliers`
   - `erp.Master_Warehouses`
   - `erp.Master_Vehicles`
   - `erp.Master_LabelProductTypes`
   - `erp.Master_FoldFinishTypes`
   - `erp.Master_MushakProductTypes`
   - `erp.Master_UnitsOfMeasure`
   - `erp.Master_MaterialsSubstrates`
   - `erp.Master_ProductsArtworks`
   - `erp.Master_SupplierPriceBook`
3. `database/03_transaction_and_system_tables.sql` — Creates **28 dedicated Transactional & System tables** (`erp.Trans_*` and `erp.Sys_*`) for PI, PR, PO, GRN, QC, Stock, Delivery Challan, Supplier Bills/Payments, Customer Invoices/Receipts, Settings, Users, and Audit Logs.
4. `database/04_views_and_reporting_queries.sql` — Creates 6 reusable MIS views (`CREATE OR ALTER VIEW`).
5. `database/05_stored_procedures.sql` — Creates all modular Stored Procedures (`CREATE OR ALTER PROCEDURE`).

> **Easy Future Updates:** All scripts are **idempotent** (`IF OBJECT_ID IS NULL` / `CREATE OR ALTER`). You can modify any View or Stored Procedure anytime and simply re-run it with **F5**.

---

## 4. Configure `.env` in Project Root
Copy `.env.example` to `.env` and fill in your local SQL Server Express details:

```env
DB_SERVER=localhost
DB_INSTANCE=SQLEXPRESS
DB_PORT=1433
DB_NAME=MainettiTlaErp
DB_USER=sa
DB_PASSWORD=YourStrongPasswordHere
DB_ENCRYPT=false
DB_TRUST_SERVER_CERTIFICATE=true
PORT=3000
```

> **Note:** If you set `DB_PORT=1433` (static port), `DB_INSTANCE` can be left blank or set to `SQLEXPRESS`. Using static port `1433` is the fastest and most reliable setup on Windows.

---

## 5. Run the App Locally
```bash
npm install
npm run dev
```
Open **`http://localhost:3000`** in your browser!
- When SQL Server Express is connected, the app automatically loads and saves every Master record, PI, PO, GRN, Challan, and Payment into its own individual SQL Server table.
- To inspect row counts in SSMS anytime, run:
  ```sql
  EXEC erp.usp_Sys_GetTableSummary;
  ```

---

## সংক্ষেপে বাংলা নির্দেশনা (Quick Bengali Steps)
1. আপনার কম্পিউটারে **SQL Server Configuration Manager** থেকে `SQLEXPRESS`-এর **TCP/IP Enable** করুন এবং **IPAll -> TCP Port = 1433** সেট করে সার্ভিস রিস্টার্ট করুন।
2. **SSMS** ওপেন করে `database/` ফোল্ডারের ৫টি SQL ফাইল (`01_` থেকে `05_`) সিরিয়াল অনুযায়ী চালিয়ে দিন (F5)।
3. প্রজেক্ট ফোল্ডারে `.env.example` কপি করে `.env` নামে সেভ করুন এবং আপনার `DB_USER` ও `DB_PASSWORD` বসিয়ে দিন।
4. টার্মিনালে `npm install` এবং তারপর `npm run dev` রান করুন।
5. ব্রাউজারে `http://localhost:3000` ওপেন করলেই অ্যাপটি অটোমেটিক আপনার লোকাল SQL Server Express ডাটাবেজের ৪০টি আলাদা টেবিলের সাথে সিঙ্ক হয়ে যাবে।
