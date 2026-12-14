import { products as defaultProducts } from "@/lib/products";
import { InventoryModel } from "@/models/Inventory";
import { ProductModel } from "@/models/Product";

/**
 * Ensures the products and inventory collections have initial records
 * when running against an empty database.
 */
export async function ensureCatalogAndInventory() {
  const count = await ProductModel.countDocuments();
  if (count === 0) {
    for (const p of defaultProducts) {
      await ProductModel.updateOne(
        { productId: p.id },
        {
          $setOnInsert: {
            productId: p.id,
            name: p.name,
            category: p.category,
            price: p.price,
            rating: p.rating,
            badge: p.badge || "",
            emoji: p.emoji,
            description: p.description,
            available: true
          }
        },
        { upsert: true }
      );
      await InventoryModel.updateOne(
        { productId: p.id },
        { $setOnInsert: { availableQuantity: 100 } },
        { upsert: true }
      );
    }
  }
}
