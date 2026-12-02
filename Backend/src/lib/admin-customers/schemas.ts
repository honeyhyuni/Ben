import { z } from "zod";

export const customerQuery = z.object({
  q: z.string().trim().max(100).default(""),
  status: z.enum(["ALL", "ACTIVE", "SUSPENDED"]).default("ALL"),
  managerUserId: z.uuid().optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
}).strict();
export const managerQuery = customerQuery.pick({ q: true, page: true, pageSize: true });
const reason = z.string().trim().min(1).max(500);
export const managerInput = z.object({ managerUserId: z.uuid().nullable(), reason }).strict();
export const statusInput = z.object({ active: z.boolean(), reason }).strict();
export type CustomerQuery = z.infer<typeof customerQuery>;
