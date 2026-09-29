import { z } from "zod";

const uuid = z.uuid();
const money = z.string().regex(/^-?(?:0|[1-9]\d*)$/);
const quantity = z.string().regex(/^(?:0|[1-9]\d{0,11})(?:\.\d{1,6})?$/);

const supplierSchema = z.object({ id: uuid, name: z.string() }).strict();
const scopeItemSchema = z.object({ id: uuid, name: z.string(), unit: z.string(), costDomain: z.string() }).strict();
const quoteItemSchema = z.object({
  id: uuid, scopeItemId: uuid, name: z.string(), unit: z.string(), quantity,
  unitPrice: z.string(), lineCents: money,
}).strict();
const quoteSchema = z.object({
  id: uuid, title: z.string(), counterpartyId: uuid, supplierName: z.string(), quoteGroupId: uuid,
  revisionNumber: z.number().int().positive(), supersedesQuoteId: uuid.nullable(), quotedOn: z.string(),
  expiresOn: z.string().nullable(), expectedDeliveryOn: z.string().nullable(), paymentTerms: z.string(),
  freightCents: money, discountCents: money, grossCents: money, netCents: money,
  decision: z.enum(["accepted", "rejected"]).nullable(), orderId: uuid.nullable(), items: z.array(quoteItemSchema),
}).strict();
const orderItemSchema = z.object({
  id: uuid, operationItemId: uuid, name: z.string(), unit: z.string(), quantity, recognizedQuantity: quantity, remainingQuantity: quantity,
  netCents: money, recognizedCents: money, remainingCents: money,
}).strict();
const deliverySchema = z.object({
  id: uuid, occurredOn: z.string(), notes: z.string(), recognizedCents: money,
  items: z.array(z.object({ orderItemId: uuid, quantity, recognizedCents: money }).strict()),
}).strict();
const orderSchema = z.object({
  id: uuid, quoteId: uuid, supplierName: z.string(), title: z.string(), operationId: uuid,
  operationStatus: z.enum(["confirmed", "closed", "cancelled"]), operationVersion: z.number().int().positive(),
  confirmedTotalCents: money, createdAt: z.string(), remainingCents: money, remainingItemCount: z.number().int(),
  items: z.array(orderItemSchema), deliveries: z.array(deliverySchema),
}).strict();

export const purchasingWorkspaceSchema = z.object({
  suppliers: z.array(supplierSchema),
  scopeItems: z.array(scopeItemSchema),
  quotes: z.array(quoteSchema),
  orders: z.array(orderSchema),
}).strict();

export type PurchasingWorkspace = z.infer<typeof purchasingWorkspaceSchema>;

interface RpcResult {
  data: unknown;
  error: { code?: string; message: string } | null;
}

export async function fetchPurchasingWorkspace(client: unknown, workId: string): Promise<PurchasingWorkspace> {
  const rpcClient = client as { rpc(name: string, args: Record<string, string>): PromiseLike<RpcResult> };
  const result = await rpcClient.rpc("get_supplier_purchasing_workspace", { p_work_id: workId });
  if (result.error) throw Object.assign(new Error(result.error.message), { code: result.error.code });
  return purchasingWorkspaceSchema.parse(result.data);
}
