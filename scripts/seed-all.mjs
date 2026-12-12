/**
 * Full catalog + inventory seeder
 * Run: node scripts/seed-all.mjs
 */
import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";
import fs from "fs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const req = createRequire(import.meta.url);

// Load .env.local
for (const line of fs.readFileSync(path.join(rootDir, ".env.local"), "utf8").split(/\r?\n/)) {
  const m = line.match(/^([^#=]+)=(.*)$/);
  if (m) process.env[m[1].trim()] = m[2].trim();
}

const mongoose = req(path.join(rootDir, "node_modules/mongoose"));

await mongoose.connect(process.env.MONGODB_URI, {
  dbName: process.env.MONGODB_DB_NAME ?? "steam_cafe",
  serverSelectionTimeoutMS: 5000
});
console.log("✅ Connected to:", process.env.MONGODB_DB_NAME ?? "steam_cafe");

const db = mongoose.connection.db;

// ── Current menu products ────────────────────────────────────────────────────
const products = [
  { id: 1, name: "Chicken Burger", category: "burgers", price: 260, rating: 0, badge: "", emoji: "🍔", description: "Chicken burger with fresh toppings." },
  { id: 2, name: "Zinger Burger", category: "burgers", price: 380, rating: 0, badge: "", emoji: "🍔", description: "Crispy zinger chicken burger." },
  { id: 3, name: "Pizza Burger", category: "burgers", price: 430, rating: 0, badge: "", emoji: "🍔", description: "A burger with pizza-inspired toppings." },
  { id: 4, name: "Tower Burger", category: "burgers", price: 560, rating: 0, badge: "Popular", emoji: "🍔", description: "A towering crispy chicken burger." },
  { id: 5, name: "Teen Spicy Burger", category: "burgers", price: 560, rating: 0, badge: "", emoji: "🍔", description: "A spicy chicken burger." },
  { id: 6, name: "Extra Cheese Slice", category: "burgers", price: 80, rating: 0, badge: "", emoji: "🧀", description: "Add an extra slice of cheese." },
  { id: 7, name: "Fried Wings (3 Pcs)", category: "chicken", price: 310, rating: 0, badge: "", emoji: "🍗", description: "Three pieces of crispy fried wings." },
  { id: 8, name: "Fried Wings (6 Pcs)", category: "chicken", price: 570, rating: 0, badge: "", emoji: "🍗", description: "Six pieces of crispy fried wings." },
  { id: 9, name: "Flaming Wings (3 Pcs)", category: "chicken", price: 390, rating: 0, badge: "", emoji: "🍗", description: "Three pieces of spicy flaming wings." },
  { id: 10, name: "Flaming Wings (6 Pcs)", category: "chicken", price: 590, rating: 0, badge: "", emoji: "🍗", description: "Six pieces of spicy flaming wings." },
  { id: 11, name: "Nuggets (5 Pcs)", category: "chicken", price: 280, rating: 0, badge: "", emoji: "🍗", description: "Five crispy chicken nuggets." },
  { id: 12, name: "Nuggets (10 Pcs)", category: "chicken", price: 510, rating: 0, badge: "", emoji: "🍗", description: "Ten crispy chicken nuggets." },
  { id: 13, name: "Steam Special Roll", category: "rolls", price: 320, rating: 0, badge: "", emoji: "🌯", description: "Steam Cafe special paratha roll." },
  { id: 14, name: "Seekh Kabab Paratha", category: "rolls", price: 350, rating: 0, badge: "", emoji: "🌯", description: "Seekh kabab wrapped in paratha." },
  { id: 15, name: "Zinger Paratha", category: "rolls", price: 380, rating: 0, badge: "", emoji: "🌯", description: "Crispy zinger chicken wrapped in paratha." },
  { id: 16, name: "Aj Behari Kal Daal Roti Pizza (Small)", category: "pizza", price: 700, rating: 0, badge: "", emoji: "🍕", description: "Aj Behari Kal Daal Roti pizza, small size." },
  { id: 17, name: "Aj Behari Kal Daal Roti Pizza (Medium)", category: "pizza", price: 1200, rating: 0, badge: "", emoji: "🍕", description: "Aj Behari Kal Daal Roti pizza, medium size." },
  { id: 18, name: "Aj Behari Kal Daal Roti Pizza (Large)", category: "pizza", price: 1650, rating: 0, badge: "", emoji: "🍕", description: "Aj Behari Kal Daal Roti pizza, large size." },
  { id: 19, name: "Pizza Stacker", category: "sandwiches", price: 680, rating: 0, badge: "New", emoji: "🥪", description: "A layered pizza-style sandwich." },
  { id: 20, name: "Mexican Sandwich", category: "sandwiches", price: 680, rating: 0, badge: "New", emoji: "🥪", description: "A Mexican-style sandwich." },
];

let seeded = 0;
let inventorySeeded = 0;

for (const p of products) {
  // Upsert product (always mark available: true)
  const r = await db.collection("products").updateOne(
    { productId: p.id },
    {
      $set: {
        productId: p.id,
        name: p.name,
        category: p.category,
        price: p.price,
        rating: p.rating,
        badge: p.badge,
        emoji: p.emoji,
        description: p.description,
        available: true
      }
    },
    { upsert: true }
  );
  if (r.upsertedCount > 0 || r.modifiedCount > 0) seeded++;

  // Upsert inventory — always ensure at least 100 stock
  const inv = await db.collection("inventories").updateOne(
    { productId: p.id },
    { $max: { availableQuantity: 100 } },   // only increase, never decrease
    { upsert: true }
  );
  if (inv.upsertedCount > 0 || inv.modifiedCount > 0) inventorySeeded++;
}

console.log(`✅ Products seeded/updated: ${seeded} / ${products.length}`);
console.log(`✅ Inventory seeded/updated: ${inventorySeeded} / ${products.length}`);

// Final check
const totalProducts = await db.collection("products").countDocuments({ available: true });
const totalInventory = await db.collection("inventories").countDocuments({ availableQuantity: { $gt: 0 } });
console.log(`\n📊 Final state:`);
console.log(`   Available products: ${totalProducts}`);
console.log(`   In-stock inventory: ${totalInventory}`);

await mongoose.disconnect();
console.log("\n🎉 Done! All products are now available. Try placing your order.");

