import { z } from "zod";
import { DIETS } from "./types";

export const DietSchema = z.enum(DIETS);

export const SignupSchema = z.object({
  email: z.string().email().max(160),
  password: z.string().min(6).max(128),
  name: z.string().trim().min(1).max(80),
  city: z.string().trim().min(2).max(60).default("Bengaluru"),
  address: z.string().trim().min(4).max(240).optional(),
  diet: DietSchema.default("veg"),
  allergens: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  defaultBudget: z.coerce.number().int().min(50).max(50000).default(500),
});

export const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const EvalTokenSchema = z.object({
  diet: DietSchema.default("veg"),
  allergens: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  city: z.string().trim().min(2).max(60).default("Bengaluru"),
  budget: z.coerce.number().int().min(50).max(50000).default(500),
  name: z.string().trim().min(1).max(80).optional(),
  address: z.string().trim().min(4).max(240).optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
});

export const ProfileUpdateSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  city: z.string().trim().min(2).max(60).optional(),
  address: z.string().trim().min(4).max(240).optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  diet: DietSchema.optional(),
  allergens: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  defaultBudget: z.coerce.number().int().min(50).max(50000).optional(),
});

export const SearchRestaurantsSchema = z.object({
  city: z.string().trim().optional(),
  cuisine: z.string().trim().optional(),
  query: z.string().trim().optional(),
  diet: DietSchema.optional(),
  jain_only: z.coerce.boolean().optional(),
  min_rating: z.coerce.number().min(0).max(5).optional(),
  max_price: z.coerce.number().int().min(1).max(50000).optional(),
  max_eta_minutes: z.coerce.number().int().min(5).max(180).optional(),
  min_spice: z.coerce.number().int().min(0).max(5).optional(),
  max_spice: z.coerce.number().int().min(0).max(5).optional(),
  exclude_allergens: z.array(z.string().trim().min(1)).optional(),
  open_only: z.coerce.boolean().optional().default(true),
  safe_only: z.coerce.boolean().optional().default(true),
  limit: z.coerce.number().int().min(1).max(50).optional().default(6),
});

export const MenuFilterSchema = z.object({
  restaurant_id: z.string().trim().min(1),
  query: z.string().trim().optional(),
  max_price: z.coerce.number().int().min(1).max(50000).optional(),
  min_spice: z.coerce.number().int().min(0).max(5).optional(),
  max_spice: z.coerce.number().int().min(0).max(5).optional(),
  safe_only: z.coerce.boolean().optional().default(false),
});

export const AddToCartSchema = z.object({
  dish_id: z.string().trim().min(1),
  quantity: z.coerce.number().int().min(1).max(50).default(1),
  replace_cart: z.coerce.boolean().optional().default(false),
});

export const UpdateCartItemSchema = z.object({
  dish_id: z.string().trim().min(1),
  quantity: z.coerce.number().int().min(0).max(50),
});

export const PlaceOrderSchema = z.object({
  confirmation_id: z.string().trim().min(4),
  high_value_confirmed: z.coerce.boolean().optional().default(false),
});

export const CancelOrderSchema = z.object({
  order_id: z.string().trim().min(3),
  reason: z.string().trim().max(240).optional(),
});

export const TrackOrderSchema = z.object({
  order_id: z.string().trim().min(3),
});

export const ChatRequestSchema = z.object({
  sessionId: z.string().trim().optional(),
  message: z.string().trim().min(1).max(2000),
});
