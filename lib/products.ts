import { Product } from "@/types";

export const products: Product[] = [
  { id: 1, name: "Chicken Burger", category: "burgers", price: 260, rating: 4.7, badge: "", emoji: "🍔", description: "Chicken burger with fresh toppings." },
  { id: 2, name: "Zinger Burger", category: "burgers", price: 380, rating: 4.9, badge: "Popular", emoji: "🍔", description: "Crispy zinger chicken burger." },
  { id: 3, name: "Pizza Burger", category: "burgers", price: 430, rating: 4.7, badge: "", emoji: "🍔", description: "A burger with pizza-inspired toppings." },
  { id: 4, name: "Tower Burger", category: "burgers", price: 560, rating: 4.9, badge: "Popular", emoji: "🍔", description: "A towering crispy chicken burger — this one hits different." },
  { id: 5, name: "Teen Spicy Burger", category: "burgers", price: 560, rating: 4.8, badge: "", emoji: "🍔", description: "A spicy chicken burger." },
  { id: 6, name: "Extra Cheese Slice", category: "burgers", price: 80, rating: 4.6, badge: "", emoji: "🧀", description: "Add an extra slice of cheese." },
  { id: 7, name: "Fried Wings (3 Pcs)", category: "chicken", price: 310, rating: 4.7, badge: "", emoji: "🍗", description: "Three pieces of crispy fried wings." },
  { id: 8, name: "Fried Wings (6 Pcs)", category: "chicken", price: 570, rating: 4.8, badge: "Bestseller", emoji: "🍗", description: "Six pieces of crispy fried wings." },
  { id: 9, name: "Flaming Wings (3 Pcs)", category: "chicken", price: 390, rating: 4.8, badge: "", emoji: "🍗", description: "Three pieces of spicy flaming wings." },
  { id: 10, name: "Flaming Wings (6 Pcs)", category: "chicken", price: 590, rating: 4.8, badge: "", emoji: "🍗", description: "Six pieces of spicy flaming wings." },
  { id: 11, name: "Nuggets (5 Pcs)", category: "chicken", price: 280, rating: 4.7, badge: "", emoji: "🍗", description: "Five crispy chicken nuggets." },
  { id: 12, name: "Nuggets (10 Pcs)", category: "chicken", price: 510, rating: 4.8, badge: "", emoji: "🍗", description: "Ten crispy chicken nuggets." },
  { id: 13, name: "Steam Special Roll", category: "rolls", price: 320, rating: 4.8, badge: "Popular", emoji: "🌯", description: "Steam Cafe special paratha roll." },
  { id: 14, name: "Seekh Kabab Paratha", category: "rolls", price: 350, rating: 4.7, badge: "", emoji: "🌯", description: "Seekh kabab wrapped in paratha." },
  { id: 15, name: "Zinger Paratha", category: "rolls", price: 380, rating: 4.8, badge: "", emoji: "🌯", description: "Crispy zinger chicken wrapped in paratha." },
  { id: 16, name: "Aj Behari Kal Daal Roti Pizza (Small)", category: "pizza", price: 700, rating: 4.8, badge: "", emoji: "🍕", description: "Smoky Behari chicken pizza with creamy mayo swirl, small size." },
  { id: 17, name: "Aj Behari Kal Daal Roti Pizza (Medium)", category: "pizza", price: 1200, rating: 4.9, badge: "Bestseller", emoji: "🍕", description: "Smoky Behari chicken pizza with creamy mayo swirl, medium size." },
  { id: 18, name: "Aj Behari Kal Daal Roti Pizza (Large)", category: "pizza", price: 1650, rating: 4.9, badge: "", emoji: "🍕", description: "Smoky Behari chicken pizza with creamy mayo swirl, large size." },
  { id: 19, name: "Pizza Stacker", category: "sandwiches", price: 680, rating: 4.8, badge: "New", emoji: "🥪", description: "A layered pizza-style sandwich." },
  { id: 20, name: "Mexican Sandwich", category: "sandwiches", price: 680, rating: 4.8, badge: "New", emoji: "🥪", description: "A Mexican-style sandwich." }
];

export const getProduct = (id: number) => products.find((product) => product.id === id);
