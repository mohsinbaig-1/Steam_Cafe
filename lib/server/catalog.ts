import { connectToDatabase } from "@/lib/server/db";
import { products as defaultProducts } from "@/lib/products";
import { InventoryModel } from "@/models/Inventory";
import { ProductModel } from "@/models/Product";
import type { Product, ProductCategory } from "@/types";

export const DEFAULT_STOCK = 100;
export const PRODUCT_CATEGORIES: ProductCategory[] = [
  "burgers",
  "pizza",
  "chicken",
  "rolls",
  "sandwiches",
  "fries",
  "drinks"
];

export class CatalogInputError extends Error {
  readonly status = 400;

  constructor(message: string) {
    super(message);
    this.name = "CatalogInputError";
  }
}

type LeanProductDoc = {
  productId: number;
  name: string;
  category: ProductCategory;
  price: number;
  rating: number;
  badge?: string;
  emoji: string;
  description: string;
  available?: boolean;
};

type LeanInventoryDoc = {
  productId: number;
  availableQuantity: number;
};

/**
 * Ensures the MongoDB product catalog and baseline inventory records exist.
 */
export async function ensureCatalogAndInventory() {
  const count = await ProductModel.countDocuments();
  if (count < defaultProducts.length) {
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
        { $setOnInsert: { availableQuantity: DEFAULT_STOCK } },
        { upsert: true }
      );
    }
  }
}

export function toCatalogProduct(
  doc: LeanProductDoc,
  stockByProductId: Map<number, number>
): Product {
  const availableQuantity = stockByProductId.get(doc.productId) ?? DEFAULT_STOCK;
  const available = doc.available !== false;
  return {
    id: doc.productId,
    name: doc.name,
    category: doc.category,
    price: doc.price,
    rating: doc.rating,
    badge: doc.badge ?? "",
    emoji: doc.emoji,
    description: doc.description,
    available,
    availableQuantity,
    inStock: available && availableQuantity > 0
  };
}

/**
 * Fetches catalog products merged with live inventory quantities.
 */
export async function getCatalogProducts(
  category?: string | null,
  options?: { includeUnavailable?: boolean }
): Promise<Product[]> {
  await connectToDatabase();
  await ensureCatalogAndInventory();

  const normalizedCategory = category?.trim();
  const filter: Record<string, unknown> = {};
  if (!options?.includeUnavailable) {
    filter.available = true;
    filter.category = { $in: PRODUCT_CATEGORIES };
  }
  if (normalizedCategory && normalizedCategory !== "all") {
    if (!isProductCategory(normalizedCategory)) return [];
    filter.category = normalizedCategory;
  }

  const [productDocs, inventoryDocs] = await Promise.all([
    ProductModel.find(filter).sort({ productId: 1 }).lean<LeanProductDoc[]>(),
    InventoryModel.find().lean<LeanInventoryDoc[]>()
  ]);

  const stockByProductId = new Map<number, number>(
    inventoryDocs.map((inv) => [inv.productId, inv.availableQuantity])
  );

  return productDocs.map((doc) => toCatalogProduct(doc, stockByProductId));
}

/**
 * Fetches a single product merged with its live inventory quantity.
 */
export async function getCatalogProductById(
  productId: number,
  options?: { includeUnavailable?: boolean }
): Promise<Product | null> {
  await connectToDatabase();
  await ensureCatalogAndInventory();

  const filter: Record<string, unknown> = { productId };
  if (!options?.includeUnavailable) {
    filter.available = true;
  }

  const [productDoc, inventoryDoc] = await Promise.all([
    ProductModel.findOne(filter).lean<LeanProductDoc | null>(),
    InventoryModel.findOne({ productId }).lean<LeanInventoryDoc | null>()
  ]);

  if (!productDoc) return null;

  const stockByProductId = new Map<number, number>();
  if (inventoryDoc) {
    stockByProductId.set(productId, inventoryDoc.availableQuantity);
  }

  return toCatalogProduct(productDoc, stockByProductId);
}

function isProductCategory(value: unknown): value is ProductCategory {
  return typeof value === "string" && PRODUCT_CATEGORIES.includes(value as ProductCategory);
}

export type CreateProductInput = {
  name: string;
  category: ProductCategory;
  price: number;
  rating: number;
  badge: string;
  emoji: string;
  description: string;
  available: boolean;
  availableQuantity: number;
};

export function parseCreateProductInput(body: Record<string, unknown>): CreateProductInput {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name || name.length > 120) {
    throw new CatalogInputError("Product name is required (max 120 characters).");
  }

  if (!isProductCategory(body.category)) {
    throw new CatalogInputError(`Category must be one of: ${PRODUCT_CATEGORIES.join(", ")}.`);
  }

  if (typeof body.price !== "number" || !Number.isFinite(body.price) || body.price < 0) {
    throw new CatalogInputError("Price must be a non-negative number.");
  }

  const rating = body.rating === undefined ? 4.8 : body.rating;
  if (typeof rating !== "number" || !Number.isFinite(rating) || rating < 0 || rating > 5) {
    throw new CatalogInputError("Rating must be a number between 0 and 5.");
  }

  const description = typeof body.description === "string" ? body.description.trim() : "";
  if (!description || description.length > 500) {
    throw new CatalogInputError("Description is required (max 500 characters).");
  }

  const emoji = typeof body.emoji === "string" ? body.emoji.trim() : "";
  if (!emoji || emoji.length > 16) {
    throw new CatalogInputError("Emoji is required (max 16 characters).");
  }

  const badge = typeof body.badge === "string" ? body.badge.trim().slice(0, 40) : "";
  const available = body.available === undefined ? true : Boolean(body.available);

  const availableQuantity =
    body.availableQuantity === undefined ? DEFAULT_STOCK : body.availableQuantity;
  if (
    typeof availableQuantity !== "number" ||
    !Number.isInteger(availableQuantity) ||
    availableQuantity < 0
  ) {
    throw new CatalogInputError("Initial stock quantity must be a non-negative integer.");
  }

  return {
    name,
    category: body.category,
    price: body.price,
    rating,
    badge,
    emoji,
    description,
    available,
    availableQuantity
  };
}

export function parseUpdateProductInput(body: Record<string, unknown>): Partial<Omit<CreateProductInput, "availableQuantity">> {
  const updates: Partial<Omit<CreateProductInput, "availableQuantity">> = {};

  if (body.name !== undefined) {
    if (typeof body.name !== "string" || !body.name.trim() || body.name.trim().length > 120) {
      throw new CatalogInputError("Product name must be between 1 and 120 characters.");
    }
    updates.name = body.name.trim();
  }

  if (body.category !== undefined) {
    if (!isProductCategory(body.category)) {
      throw new CatalogInputError(`Category must be one of: ${PRODUCT_CATEGORIES.join(", ")}.`);
    }
    updates.category = body.category;
  }

  if (body.price !== undefined) {
    if (typeof body.price !== "number" || !Number.isFinite(body.price) || body.price < 0) {
      throw new CatalogInputError("Price must be a non-negative number.");
    }
    updates.price = body.price;
  }

  if (body.rating !== undefined) {
    if (typeof body.rating !== "number" || !Number.isFinite(body.rating) || body.rating < 0 || body.rating > 5) {
      throw new CatalogInputError("Rating must be a number between 0 and 5.");
    }
    updates.rating = body.rating;
  }

  if (body.badge !== undefined) {
    if (typeof body.badge !== "string") {
      throw new CatalogInputError("Badge must be a string.");
    }
    updates.badge = body.badge.trim().slice(0, 40);
  }

  if (body.emoji !== undefined) {
    if (typeof body.emoji !== "string" || !body.emoji.trim() || body.emoji.trim().length > 16) {
      throw new CatalogInputError("Emoji must be between 1 and 16 characters.");
    }
    updates.emoji = body.emoji.trim();
  }

  if (body.description !== undefined) {
    if (typeof body.description !== "string" || !body.description.trim() || body.description.trim().length > 500) {
      throw new CatalogInputError("Description must be between 1 and 500 characters.");
    }
    updates.description = body.description.trim();
  }

  if (body.available !== undefined) {
    if (typeof body.available !== "boolean") {
      throw new CatalogInputError("Available must be a boolean.");
    }
    updates.available = body.available;
  }

  if (Object.keys(updates).length === 0) {
    throw new CatalogInputError("At least one valid product field must be provided for update.");
  }

  return updates;
}
