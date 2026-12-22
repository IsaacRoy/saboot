export const REASONS = ["not_received", "not_as_described", "unauthorised"] as const;
export type Reason = (typeof REASONS)[number];

export const PROOFS = ["confirm", "video", "otp", "openbox"] as const;
export type Proof = (typeof PROOFS)[number];

export type Category = "electronics" | "fashion" | "beauty" | "home";
export type Method = "upi" | "card" | "netbanking";

/** Everything the engine may look at before an order ships. Money is in rupees. */
export interface Order {
  id: string;
  paymentId: string;
  customer: string;
  item: string;
  category: Category;
  amount: number;
  method: Method;
  courier: string;
  courierLossRate: number;
  city: string;
  hardPincode: boolean;
  addressScore: number;
  pastOrders: number;
  pastDisputes: number;
  shipsElsewhere: boolean;
  hour: number;
}

export type Risk = Record<Reason, number>;

export interface Delivery {
  status: "pending" | "delivered" | "lost" | "returned";
  at?: string;
  note: string;
}

export interface CollectedProof {
  proof: Proof;
  at: string;
  detail: string;
}

export interface Message {
  id: string;
  at: string;
  text: string;
}

export type Says = "received" | "faulty" | "recognises";
export interface Fact {
  messageId: string;
  says: Says;
  quote: string;
}

export interface Dispute {
  id: string;
  paymentId: string;
  reason: Reason;
  amount: number;
  respondBy: string;
}

export interface OrderFile {
  order: Order;
  delivery: Delivery;
  proofs: CollectedProof[];
  messages: Message[];
}
