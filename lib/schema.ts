import { z } from "zod";
import { ACTIONS, CATEGORIES, LOCATIONS, type PantryRequest } from "./api";

export const pantryRequestSchema = z
  .strictObject({
    barcode: z.string().regex(/^\d{4,14}$/, "must be 4 to 14 digits"),
    action: z.enum(ACTIONS),
    quantity_g: z.number().min(0).max(1_000_000).optional(),
    location: z.enum(LOCATIONS).optional(),
    category: z.enum(CATEGORIES).optional(),
    name: z.string().trim().min(1).max(200).optional(),
    expires_on: z.iso.date().optional(),
    note: z.string().trim().min(1).max(1000).optional(),
  })
  .refine((body) => body.action !== "set" || body.quantity_g !== undefined, {
    path: ["quantity_g"],
    message: "is required for set",
  })
  .refine((body) => body.action === "set" || body.quantity_g !== 0, {
    path: ["quantity_g"],
    message: "must be more than 0",
  }) satisfies z.ZodType<PantryRequest>;
