import mongoose from "mongoose";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envPath = path.resolve(__dirname, "../.env.local");

if (fs.existsSync(envPath)) {
  const content = fs.readFileSync(envPath, "utf-8");
  for (const line of content.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const [key, ...values] = trimmed.split("=");
    if (key && !process.env[key.trim()]) {
      process.env[key.trim()] = values.join("=").trim();
    }
  }
}

const uri = process.env.MONGODB_URI || "mongodb://localhost:27017/steam_cafe";
const dbName = process.env.MONGODB_DB_NAME || "steam_cafe";

const products = [
  { productId: 1, name: "Chicken Burger", category: "burgers", price: 260, rating: 0, badge: "", emoji: "🍔", description: "Chicken burger with fresh toppings.", available: true },
  { productId: 2, name: "Zinger Burger", category: "burgers", price: 380, rating: 0, badge: "", emoji: "🍔", description: "Crispy zinger chicken burger.", available: true },
  { productId: 3, name: "Pizza Burger", category: "burgers", price: 430, rating: 0, badge: "", emoji: "🍔", description: "A burger with pizza-inspired toppings.", available: true },
  { productId: 4, name: "Tower Burger", category: "burgers", price: 560, rating: 0, badge: "Popular", emoji: "🍔", description: "A towering crispy chicken burger.", available: true },
  { productId: 5, name: "Teen Spicy Burger", category: "burgers", price: 560, rating: 0, badge: "", emoji: "🍔", description: "A spicy chicken burger.", available: true },
  { productId: 6, name: "Extra Cheese Slice", category: "burgers", price: 80, rating: 0, badge: "", emoji: "🧀", description: "Add an extra slice of cheese.", available: true },
  { productId: 7, name: "Fried Wings (3 Pcs)", category: "chicken", price: 310, rating: 0, badge: "", emoji: "🍗", description: "Three pieces of crispy fried wings.", available: true },
  { productId: 8, name: "Fried Wings (6 Pcs)", category: "chicken", price: 570, rating: 0, badge: "", emoji: "🍗", description: "Six pieces of crispy fried wings.", available: true },
  { productId: 9, name: "Flaming Wings (3 Pcs)", category: "chicken", price: 390, rating: 0, badge: "", emoji: "🍗", description: "Three pieces of spicy flaming wings.", available: true },
  { productId: 10, name: "Flaming Wings (6 Pcs)", category: "chicken", price: 590, rating: 0, badge: "", emoji: "🍗", description: "Six pieces of spicy flaming wings.", available: true },
  { productId: 11, name: "Nuggets (5 Pcs)", category: "chicken", price: 280, rating: 0, badge: "", emoji: "🍗", description: "Five crispy chicken nuggets.", available: true },
  { productId: 12, name: "Nuggets (10 Pcs)", category: "chicken", price: 510, rating: 0, badge: "", emoji: "🍗", description: "Ten crispy chicken nuggets.", available: true },
  { productId: 13, name: "Steam Special Roll", category: "rolls", price: 320, rating: 0, badge: "", emoji: "🌯", description: "Steam Cafe special paratha roll.", available: true },
  { productId: 14, name: "Seekh Kabab Paratha", category: "rolls", price: 350, rating: 0, badge: "", emoji: "🌯", description: "Seekh kabab wrapped in paratha.", available: true },
  { productId: 15, name: "Zinger Paratha", category: "rolls", price: 380, rating: 0, badge: "", emoji: "🌯", description: "Crispy zinger chicken wrapped in paratha.", available: true },
  { productId: 16, name: "Aj Behari Kal Daal Roti Pizza (Small)", category: "pizza", price: 700, rating: 0, badge: "", emoji: "🍕", description: "Aj Behari Kal Daal Roti pizza, small size.", available: true },
  { productId: 17, name: "Aj Behari Kal Daal Roti Pizza (Medium)", category: "pizza", price: 1200, rating: 0, badge: "", emoji: "🍕", description: "Aj Behari Kal Daal Roti pizza, medium size.", available: true },
  { productId: 18, name: "Aj Behari Kal Daal Roti Pizza (Large)", category: "pizza", price: 1650, rating: 0, badge: "", emoji: "🍕", description: "Aj Behari Kal Daal Roti pizza, large size.", available: true },
  { productId: 19, name: "Pizza Stacker", category: "sandwiches", price: 680, rating: 0, badge: "New", emoji: "🥪", description: "A layered pizza-style sandwich.", available: true },
  { productId: 20, name: "Mexican Sandwich", category: "sandwiches", price: 680, rating: 0, badge: "New", emoji: "🥪", description: "A Mexican-style sandwich.", available: true }
];

async function seed() {
  console.log(`Connecting to MongoDB at: ${uri}`);
  try {
    await mongoose.connect(uri, { dbName });
    console.log("Connected to MongoDB successfully.");

    const db = mongoose.connection.db;
    const productsCollection = db.collection("products");
    const inventoryCollection = db.collection("inventory");

    await productsCollection.createIndex({ productId: 1 }, { unique: true });
    await inventoryCollection.createIndex({ productId: 1 }, { unique: true });

    let productsUpserted = 0;
    let inventoryUpserted = 0;

    for (const product of products) {
      await productsCollection.updateOne(
        { productId: product.productId },
        { $set: product },
        { upsert: true }
      );
      productsUpserted++;

      await inventoryCollection.updateOne(
        { productId: product.productId },
        { $setOnInsert: { availableQuantity: 50 } },
        { upsert: true }
      );
      inventoryUpserted++;
    }

    console.log(`Successfully seeded ${productsUpserted} products and ensured inventory for ${inventoryUpserted} items.`);
  } catch (error) {
    console.error("Database seeding failed:", error.message);
    process.exit(1);
  } finally {
    await mongoose.disconnect();
    console.log("Disconnected from MongoDB.");
  }
}

seed();

