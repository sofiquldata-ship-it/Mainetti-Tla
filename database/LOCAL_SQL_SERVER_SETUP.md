# Mainetti TLA ERP — Local SQL Server Express Setup & Auto-Update Guide (English & বাংলা)

This app **automatically creates and updates** your Microsoft SQL Server Express database, tables, columns, views, and stored procedures whenever the app starts — **no manual SQL queries required in SSMS**.

---

## 1. Prerequisites on Your Local PC
1. **Node.js v20+** ([nodejs.org](https://nodejs.org)).
2. **Microsoft SQL Server Express (2019 or 2022)**.

### Enable TCP/IP & SQL Login (One-Time SQL Server Setup)
1. Open **SQL Server Configuration Manager** -> **SQL Server Network Configuration** -> **Protocols for SQLEXPRESS**.
2. Right-click **TCP/IP** -> **Enable**.
3. Open **TCP/IP Properties** -> **IP Addresses** -> **IPAll**:
   - Clear **TCP Dynamic Ports**
   - Set **TCP Port** = `1433`
4. Restart **SQL Server (SQLEXPRESS)** in Windows Services.
5. In **SSMS** -> Server **Properties** -> **Security** -> enable **SQL Server and Windows Authentication mode** (then restart SQL Server) and ensure your SQL login (e.g. `sa` or custom `sysadmin`/`dbcreator` login) has a password.

---

## 2. Run Locally (Zero Manual SQL Needed!)
1. Double-click **`Start-Mainetti-ERP.bat`** (or run `npm install` then `npm run dev` in terminal).
2. Open **`http://localhost:3000`** in your browser.
3. On first launch, if `.env` is not set yet, click **Configure Local SQL Server Connection** right in the browser, enter your existing SQL Server & Database Name (e.g. `MainettiTlaErp`), and click **Connect to Existing DB & Save**.
   - The server connects strictly to your **existing database** (it does **not** create a new database).
   - It automatically updates schema `[erp]`, any missing tables/columns, **views**, and **stored procedures** without touching existing data.
   - It saves your connection both to `.env` inside the project AND to your Windows profile (`%LOCALAPPDATA%\Mainetti-TLA-ERP\db.config.json`) outside the project folder.

---

## 3. How Git Updates & File Replacement Work Safely (No Lost Data, No Broken DB!)
Whenever you push changes to Git, download the updated code, and **replace the files** in your local PC folder:
1. **Database Connection Never Breaks:** Even if replacing the folder overwrites or removes `.env`, the app automatically reads your saved SQL connection from `%LOCALAPPDATA%\Mainetti-TLA-ERP\db.config.json`.
2. **Database Schema Updates Automatically:** When you run **`Start-Mainetti-ERP.bat`** (or `npm run dev`), the server checks SHA-256 hashes in `erp.Sys_SchemaMigrations` and automatically:
   - Adds any **new tables** or **new columns** (`ALTER TABLE ... ADD`) inside your existing database without touching existing data.
   - Updates all **SQL Views & Stored Procedures** (`CREATE OR ALTER`).
   - Updates npm packages (`npm install`) if new dependencies were added.

---

## সংক্ষেপে বাংলা গাইড (প্রতিদিন ও কোড আপডেটের পর করণীয়)
1. প্রথমবার পিসিতে SQL Server Express-এর **TCP/IP (Port 1433)** ও **SQL Authentication** অন করুন।
2. প্রজেক্ট ফোল্ডারের **`Start-Mainetti-ERP.bat`** ডাবল-ক্লিক করে চালু করুন এবং ব্রাউজারে `http://localhost:3000` খুলুন।
3. প্রথমবার ব্রাউজারে **Configure Local SQL Server Connection** অংশে আপনার বিদ্যমান (existing) ডাটাবেজের নাম, ইউজার ও পাসওয়ার্ড দিয়ে **Connect to Existing DB & Save** চাপুন—অ্যাপ কোনো নতুন ডাটাবেজ তৈরি না করেই আপনার বর্তমান ডাটাবেজে শুধু নতুন টেবিল, কলাম, ভিউ ও স্টোরড প্রসিডিউর অটোমেটিক আপডেট করে নেবে।
4. **ভবিষ্যতে Git থেকে নতুন কোড ডাউনলোড করে ফোল্ডার রিপ্লেস করলে:**
   - আপনার ডাটাবেজ কানেকশন (`%LOCALAPPDATA%\Mainetti-TLA-ERP\db.config.json`-এ সেভ থাকায়) নষ্ট হবে না।
   - পুরনো কোনো ডাটা না মুছেই অ্যাপ চালু হওয়ার সাথে সাথে বিদ্যমান ডাটাবেজ অটোমেটিক আপডেট হয়ে যাবে।
