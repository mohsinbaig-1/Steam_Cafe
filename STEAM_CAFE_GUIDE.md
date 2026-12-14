# ☕ Steam Cafe — Complete Project Guide (Ultimate Walkthrough)

> **Ek bar parhein aur pura project zehan me baith jaye!**  
> Yeh guide Steam Cafe project ke har aspect (Architecture, Frontend, Backend, Database, Authentication, Cart, Orders, Admin, aur Setup) ko bilkul asaan aur comprehensive andaaz me explain karti hai.

---

## 📌 Table of Contents (Fehrist)
1. [The Big Picture (Yeh Project Kya Hai?)](#1-the-big-picture-yeh-project-kya-hai)
2. [Real-World Analogy (Cafe Kitchen Model)](#2-real-world-analogy-cafe-kitchen-model)
3. [System Architecture (3-Tier Structure)](#3-system-architecture-3-tier-structure)
4. [Folder Structure & Directory Map](#4-folder-structure--directory-map)
5. [Database Models (MongoDB Schemas)](#5-database-models-mongodb-schemas)
6. [Core Flows & Kaise Kaam Karta Hai](#6-core-flows--kaise-kaam-karta-hai)
   - [A. Authentication & Security (JWT & RBAC)](#a-authentication--security-jwt--rbac)
   - [B. Cart & Client Storage Management](#b-cart--client-storage-management)
   - [C. Order Placement & MongoDB ACID Transactions](#c-order-placement--mongodb-acid-transactions)
   - [D. Idempotency (Double-Order Prevention)](#d-idempotency-double-order-prevention)
   - [E. Admin & Staff Dashboard (Live Order Management)](#e-admin--staff-dashboard-live-order-management)
7. [Step-by-Step Running Guide (Local Setup)](#7-step-by-step-running-guide-local-setup)
8. [Demo Logins & Credentials](#8-demo-logins--credentials)
9. [Viva / Interview / Presentation Quick Revision](#9-viva--interview--presentation-quick-revision)

---

## 1. The Big Picture (Yeh Project Kya Hai?)

**Steam Cafe** ek modern, full-stack online food ordering aur cafe management web application hai.

### Iss application ke do main hissay (sides) hain:
1. **Customer Side**:
   - Menu dekhna (Burgers, Pizzas, Fried Chicken, Fries, Shakes & Drinks).
   - Cart me items add/remove karna aur quantity adjust karna.
   - Delivery ya Takeaway choose karna aur checkout karna.
   - Apni order history aur live order status dekhna.

2. **Admin / Staff Side (`/admin`)**:
   - Sabhi incoming orders ko real-time dekhna.
   - Order status update karna (`Pending` ➔ `Preparing` ➔ `Ready` ➔ `Delivered` / `Cancelled`).
   - Inventory (stock) monitor aur update karna.
   - Status, fulfillment type, ya customer ke mutabiq orders filter karna.

---

## 2. Real-World Analogy (Cafe Kitchen Model)

Pura project samajhne ke liye ek aam cafe ka tasawwur karein:

| Real Cafe Component | Steam Cafe Code Me Kahan Hai? | Kaam Kya Hai? |
| :--- | :--- | :--- |
| **Menu Card** | `/menu`, `components/menu/ProductCard.tsx` | Khana aur unki prices dikhana |
| **Customer Ki Tray** | `components/cart/CartProvider.tsx`, `localStorage` | Cart me selected items sambhalna |
| **Cashier / Token Counter** | `services/auth-service`, `app/api/auth/*` | Login, Register, JWT Token issue karna |
| **Kitchen Godown (Stock)** | `models/Inventory.ts`, `/api/v1/inventory` | Check karna ke burger patty/cheese mojood hai ya nahi |
| **Order Receipt (Token)** | `models/Order.ts`, `Idempotency-Key` | Duplicate order rokna aur order save karna |
| **Kitchen Display System (KDS)** | `/admin` Dashboard | Chef/Staff ke liye order status change karna |

---

## 3. System Architecture (3-Tier Structure)

Yeh application 3 main components par mushtamil hai:

```mermaid
flowchart TD
    subgraph Browser ["Client / Browser (Frontend)"]
        UI["Next.js App Router (localhost:3000)"]
        Storage["sessionStorage (JWT Token)\nlocalStorage (Cart & Cached Orders)"]
    end

    subgraph Backend ["Backend & APIs"]
        NextAPI["Next.js Route Handlers (/api/v1/...)"]
        AuthService["Auth Microservice (Express - localhost:4000)"]
    end

    subgraph Database ["Database Layer"]
        Mongo["MongoDB 7.0 Replica Set (rs0)\n(Supports ACID Transactions)"]
        Collections[("Collections: users, products, orders, inventory")]
    end

    UI -->|"Login/Register Requests"| AuthService
    UI -->|"Fetch Menu, Place Orders, Admin Ops"| NextAPI
    AuthService -->|"Store & Validate Passwords (bcrypt)"| Mongo
    NextAPI -->|"Atomic Inventory Decrement & Orders"| Mongo
    Mongo --- Collections
```

### Key Highlights:
1. **Frontend**: Next.js 14 App Router, React 18, TypeScript, Tailwind CSS.
2. **Backend**: 
   - **Next.js Server API Routes** (`app/api/v1/`): Catalog, Cart validation, Order placement, Admin controls.
   - **Auth Microservice** (`services/auth-service`): Express.js server running on port 4000 for user registration & login.
3. **Database**: MongoDB with Replica Set (`rs0`). Replica set is required for **multi-document ACID transactions** (taake order bante waqt inventory decrement aur order creation ek sath commit hon).

---

## 4. Folder Structure & Directory Map

```text
Steam_Cafe/
├── app/                              # Next.js App Router Pages & APIs
│   ├── page.tsx                      # Landing / Home Page
│   ├── menu/page.tsx                 # Menu Page (Categories & Filtering)
│   ├── deals/page.tsx                # Deals & Special Offers Page
│   ├── cart/page.tsx                 # Cart Review Page
│   ├── checkout/page.tsx             # Delivery / Takeaway & Payment Form
│   ├── order-success/page.tsx        # Order Confirmation Screen
│   ├── order-history/page.tsx        # Customer ke past orders
│   ├── admin/page.tsx                # Staff & Admin Management Dashboard
│   ├── login/page.tsx                # User Login Page
│   ├── register/page.tsx             # User Signup Page
│   └── api/                          # Server Endpoints (Route Handlers)
│       ├── auth/                     # /api/auth/login & /api/auth/register
│       └── v1/                       # /api/v1/products, /api/v1/orders, /api/v1/inventory
│
├── components/                       # Reusable React UI Components
│   ├── auth/AuthForm.tsx             # Login / Register shared form logic
│   ├── cart/CartProvider.tsx         # React Context for Global Cart State
│   ├── layout/Navbar.tsx             # Global Navbar (Cart Badge, Profile)
│   ├── layout/Footer.tsx             # Footer
│   └── menu/ProductCard.tsx          # Single Product display card
│
├── lib/                              # Helper functions & Business Logic
│   ├── cart.ts                       # Cart calculations, currency formatting
│   ├── orders.ts                     # Client-side order caching
│   ├── products.ts                   # Static products fallback data
│   └── server/                       # Server-only utilities
│       ├── db.ts                     # Mongoose connection pooling
│       ├── auth.ts                   # JWT validation & requireRole helper
│       └── orders.ts                 # Order parser & inventory validations
│
├── models/                           # Mongoose Schemas
│   ├── User.ts                       # User schema (email, phone, role, passwordHash)
│   ├── Product.ts                    # Product schema (name, category, price, available)
│   ├── Order.ts                      # Order schema (items, subtotal, fulfillment, status)
│   └── Inventory.ts                  # Inventory schema (productId, availableQuantity)
│
├── services/
│   └── auth-service/                 # Standalone Express Auth Microservice (Port 4000)
│       └── src/server.js             # Express app with bcrypt & JWT
│
├── scripts/                          # DB Seeding & Maintenance
│   ├── seed.mjs                      # Seed initial products & inventory
│   ├── seed-all.mjs                  # Full catalog seeder
│   └── fix-admin.mjs                 # Reset/Create admin account (admin@steamcafe.com)
│
├── docker-compose.yml                # MongoDB 7.0 container with Replica Set rs0
├── package.json                      # Next.js dependencies & run scripts
└── README.md                         # Quick repo instructions
```

---

## 5. Database Models (MongoDB Schemas)

Project me 4 main collections hain:

### 1. `users`
- `fullName`: Name of customer/admin.
- `email`: Unique email identifier.
- `phone`: Contact number for delivery.
- `passwordHash`: Bcrypt hashed password (plain password kabhi store nahi hota!).
- `role`: `'customer'` | `'staff'` | `'admin'`.

### 2. `products`
- `productId`: Numeric unique ID (1, 2, 3...).
- `name`: Food name (e.g., "Steam Zinger Burger").
- `category`: `'burgers'` | `'pizza'` | `'chicken'` | `'fries'` | `'drinks'`.
- `price`: Price in PKR.
- `rating`, `badge`, `emoji`, `description`.
- `available`: Boolean (`true`/`false`).

### 3. `inventory`
- `productId`: Foreign key pointing to product.
- `availableQuantity`: Remaining stock in kitchen (e.g., 100).

### 4. `orders`
- `userId`: Reference to User `_id`.
- `idempotencyKey`: Unique string from client to stop duplicate submissions.
- `items`: Array of ordered items (`productId`, `name`, `unitPrice`, `quantity`, `lineTotal`).
- `subtotal`: Total items cost.
- `deliveryFee`: PKR 150 for delivery, 0 for takeaway.
- `total`: `subtotal + deliveryFee`.
- `fulfillment`: `{ type: "delivery"|"takeaway", address?, tableNumber? }`.
- `paymentMethod`: `"cash"` | `"card"`.
- `status`: `"Pending"` | `"Preparing"` | `"Ready"` | `"Delivered"` | `"Cancelled"`.

---

## 6. Core Flows & Kaise Kaam Karta Hai

### A. Authentication & Security (JWT & RBAC)
1. User `/login` par email aur password deta hai.
2. Request `services/auth-service` (Port 4000) ya Next.js `/api/auth/login` par jati hai.
3. Password bcrypt ke zariye verify hota hai.
4. Valid hone par ek **JWT (JSON Web Token)** generate hota hai jisme `sub` (userId), `email`, aur `role` encode hote hain.
5. **Storage Rule**: Token aur safe user data **`sessionStorage`** me rakha jata hai (`steamCafeAuthToken`).
   - *Kyun?* Taki tab band hone par session khatam ho jaye aur XSS ka risk kam se kam ho.

### B. Cart & Client Storage Management
- User kisi bhi product par "Add to Cart" click karta hai to `CartProvider.tsx` React Context state update hoti hai.
- State automatically sync hoti hai **`localStorage` (`steamCafeCart`)** ke sath, taake page refresh karne par cart khali na ho.
- Customer ka optional remembered email `steamCafeRememberedEmail` me rehta hai.

### C. Order Placement & MongoDB ACID Transactions (Sab se ahem point!)
Jab customer checkout par "Place Order" click karta hai:
1. Client ek unique `Idempotency-Key` generate karta hai aur header me bhejta hai.
2. Server check karta hai ke user authenticated hai ya nahi (`authenticateRequest`).
3. **MongoDB Session & Transaction** shuru hoti hai:
   - Saare items ka current stock check hota hai (`availableQuantity >= item.quantity`).
   - Stock atomically decrement hota hai (`$inc: { availableQuantity: -item.quantity }`).
   - Agar kisi item ka stock khatam ho jaye to transaction **abort/rollback** ho jati hai aur user ko error milta hai.
   - Agar sab kuch theek ho to `Order` create hota hai aur transaction **commit** ho jati hai.
   - *Note*: Agar standalone MongoDB chal raha ho jisme replica set na ho, code me graceful fallback mojood hai jo bina transaction ke bhi order process kar deta hai.

### D. Idempotency (Double-Order Prevention)
- Agar user ghalti se "Place Order" button 2-3 bar rapidly daba de, ya internet slow ho kar reconnect ho:
- `OrderModel` ke paas unique compound index hai: `{ userId: 1, idempotencyKey: 1 }`.
- Duplicate key error aane par server naya order banane ki bajaye wahi pehle se bana hua order return kar deta hai (status 200). User se do bar paise nahi katte!

### E. Admin & Staff Dashboard (Live Order Management)
- `/admin` page sirf `staff` aur `admin` roles ke liye accessible hai.
- Admin tamam customer orders live dekh sakta hai.
- Status dropdown se status update karta hai:
  - `Pending` (Order receive hua)
  - `Preparing` (Kitchen me khana ban raha hai)
  - `Ready` (Khana ready hai for pickup/rider)
  - `Delivered` (Customer ko mil gaya)
- Real-time auto-refresh har 10 seconds baad orders update karta hai.

---

## 7. Step-by-Step Running Guide (Local Setup)

Pura project local machine par chalane ke liye sirf 4 asaan steps hain:

### Step 1: Start Database (MongoDB Replica Set)
Terminal me run karein:
```bash
docker compose up -d
```
> Yeh `mongo:7.0` container ko `rs0` replica set ke sath start karta hai port 27017 par.

### Step 2: Install Dependencies & Seed Data
Project root directory me:
```bash
npm install
npm run seed
```
> Yeh saare 16 menu products aur unki initial inventory (100 units each) MongoDB me daal deta hai.

### Step 3: Run Auth Service (Microservice)
Ek alag terminal window open karein:
```bash
cd services/auth-service
npm install
npm start
```
> Auth service `http://localhost:4000` par start ho jayegi.

### Step 4: Run Next.js Frontend
Main project root directory me:
```bash
npm run dev
```
> Browser me open karein: **`http://localhost:3000`**

---

## 8. Demo Logins & Credentials

Aap tests aur demonstration ke liye ye pre-configured accounts use kar sakte hain:

### 👑 Admin Account (Full Access + Admin Dashboard)
- **Email**: `admin@steamcafe.com`
- **Password**: `admin123`
- *Access*: `/admin` panel access, status update, inventory management.
- *(Agar reset karna ho to chalaen: `node scripts/fix-admin.mjs`)*

### 👤 Regular Customer Account
- Aap `/register` page se koi bhi naya account bana sakte hain (e.g. `customer@example.com` / `secret123`), jo by default **`customer`** role rakhta hai.

---

## 9. Viva / Interview / Presentation Quick Revision

Agar koi aap se poochay ke iss project me special kya hai, to ye points yaad rakhein:

1. **Next.js App Router Architecture**:
   - Modern Next.js 14 conventions, server components + client components ka balanced use, aur versioned API route handlers (`/api/v1/*`).
2. **ACID Transactions in NoSQL**:
   - MongoDB me multi-document transactions use ki gayi hain, taake inventory deduction aur order record banna atomic ho (dono honge ya dono fail honge).
3. **Idempotency Key**:
   - Network retry aur accidental double-clicks se bachne ke liye custom `Idempotency-Key` implement kiya gaya hai.
4. **Separation of Concerns (Microservice Auth)**:
   - Auth service alag Node/Express microservice ke taur par design ki gayi hai jo Next.js frontend se decoupled hai.
5. **Secure Storage Practices**:
   - Sensitive auth tokens `sessionStorage` me rakhe gaye hain jabke non-sensitive cart items `localStorage` me hain.
