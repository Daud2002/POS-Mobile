import type { FiscalBlock, FiscalState } from '@/lib/fiscal';

/**
 * DTOs mirroring the NestJS entities in Backend/src/entities.
 *
 * Two things to keep in mind, both inherited from the backend:
 *  - TypeORM returns Postgres `decimal` columns as STRINGS on /orders (the
 *    /invoices endpoint coerces them server-side). Every money field is typed
 *    `number | string` and must be read through `toNumber()` from lib/format.
 *  - `storeId` is not in the JWT payload; it is grafted on by /auth/me.
 */

export type UserRole = 'admin' | 'store_owner' | 'employee';

export type AccountType = 'general' | 'restaurant';

export type EffectiveRole =
  | 'super_admin'
  | 'store_owner'
  | 'restaurant_owner'
  | 'waiter'
  | 'kitchen'
  | 'cashier'
  /** A cashier the owner can hand any of their own modules to, bar Staff. */
  | 'supervisor';

/**
 * A module a user may be granted, mirroring Backend/src/common/permissions.ts.
 *
 * `pos` and `cashier` are both "the till" but are different screens — one per
 * account type — so they stay distinct.
 */
export type PermissionKey =
  | 'dashboard'
  | 'expenses'
  | 'pos'
  | 'cashier'
  | 'kitchen'
  | 'tables'
  | 'products'
  | 'categories'
  | 'orders'
  | 'customers'
  | 'inventory'
  /** Every cashier's drawer and handover. Restaurant only. */
  | 'shifts';

export type OrderStatus =
  | 'pending'
  | 'paid'
  | 'unpaid'
  | 'cancelled'
  | 'refunded'
  | 'completed';

/** 'partial' = more than one method; the amounts are on the order. */
export type PaymentMethod = 'cash' | 'card' | 'check' | 'online' | 'partial';

/** How a partial payment was split. */
export interface PaymentSplit {
  cash: number;
  card: number;
  online: number;
}

/**
 * One line of a tips breakdown as the server sends it: the tips of one order
 * type by one payment method (dine-out is counted as dine-in), so nine lines
 * at most. Read it through `tipCells()` in lib/tips, which drops anything
 * malformed.
 */
export interface TipBreakdownCell {
  orderType: 'dine_in' | 'takeaway' | 'delivery';
  method: 'cash' | 'card' | 'online';
  amount: number;
}

/**
 * Restaurant lifecycle, deliberately a separate union from OrderStatus.
 *
 * Widening OrderStatus would break `Record<OrderStatus, StatusTone>` in
 * constants/statuses.ts and every general-account screen that maps over it.
 * 'none' marks an order that is not part of the restaurant flow.
 */
export type RestaurantOrderStatus =
  | 'none'
  | 'draft'
  | 'requested'
  | 'preparing'
  /** Cooked and passed to the floor. Still unpaid, still holds its table. */
  | 'handed_over'
  | 'completed'
  | 'cancelled';

/** 'dine_out' eats in AND takes a parcel home, so it needs a table too. */
export type RestaurantOrderType =
  | 'none'
  | 'dine_in'
  | 'dine_out'
  | 'takeaway'
  | 'delivery';

export type TableStatus = 'free' | 'reserved';

export interface RestaurantTable {
  id: string;
  storeId: string;
  name: string;
  status: TableStatus;
  currentOrderId?: string | null;
  isActive: boolean;
}

export interface RestaurantOrderItem {
  id: string;
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: Decimal;
  unitCost?: Decimal | null;
  total: Decimal;
  notes?: string | null;
  /** Pack this line to go, on a dine_out order that also eats in. */
  isParcel?: boolean;
  /** Which round this line belongs to. Null while still a draft. */
  sentAt?: string | null;
  /** Served from the counter (a drink) — never on a kitchen ticket. */
  skipKitchen?: boolean;
}

export interface RestaurantOrder {
  id: string;
  /** Internal, globally-unique. Display `orderSequence` instead. */
  orderNumber: string;
  /** Per-store display number, counting from 1. */
  orderSequence?: number | null;
  storeId: string;
  orderStatus: RestaurantOrderStatus;
  orderType: RestaurantOrderType;
  /** Mirror of the legacy `status` column, exposed under a clearer name. */
  paymentStatus: OrderStatus;
  status: OrderStatus;
  tableId?: string | null;
  tableName?: string | null;
  /** Who OPENED the order — the waiter on a seated order. */
  createdById?: string;
  waiterName?: string | null;
  /** Who TOOK THE MONEY — a cashier, never the waiter. Null until paid. */
  settledByName?: string | null;
  settledById?: string | null;
  settledAt?: string | null;
  /** The cashier shift this payment landed in. */
  shiftId?: string | null;
  /**
   * The bill has been printed and is waiting to be paid. From then on the
   * order is LOCKED: no dish, discount, charge or payment method can change.
   * It claims nothing: every till still sees the order. (A counter receipt
   * is not the bill and does not set this; it only moves `billPrintCount`.)
   */
  billPrinted?: boolean;
  billPrintedById?: string | null;
  billPrintedByName?: string | null;
  billPrintedAt?: string | null;
  /** Priced papers printed for the order. The first bill does not count on top of one counter receipt. */
  billPrintCount?: number;
  /** Extra copies beyond that — what the owner's list flags. */
  reprintCount?: number;
  /** Only on the answer to a counter receipt: the figures that paper prints. */
  counterReceipt?: CounterReceiptFigures;
  /** The directory customer, when one is linked (deliveries, credit sales). */
  customerId?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  deliveryAddress?: string | null;
  /**
   * CREDIT SALE: when the customer walked away owing. Set on credit orders
   * only and never cleared — a collected one keeps it, with
   * `paymentStatus: 'paid'` and the collector in `settledByName`.
   */
  creditedAt?: string | null;
  creditedByName?: string | null;
  /** On credit and not paid yet. */
  creditOwing?: boolean;
  items: RestaurantOrderItem[];
  subtotal: Decimal;
  discount: Decimal;
  discountType?: 'amount' | 'percent' | null;
  discountValue?: Decimal | null;
  /** Added on top of the discounted food. Always 0 unless orderType is delivery. */
  deliveryCharge?: Decimal;
  /**
   * Sales tax, at restaurants that report to PRA. `taxRate` is null (or absent
   * from an older server) on every other order; `total` always includes it.
   */
  tax?: Decimal;
  taxRate?: Decimal | null;
  /** The menu prices already contained the tax. */
  taxInclusive?: boolean;
  /** The PRA invoice of this bill. Null when it has none. */
  fiscal?: FiscalBlock | null;
  /** Where the bill stands with PRA, cancelled orders included. */
  fiscalState?: FiscalState | null;
  total: Decimal;
  paymentMethod?: PaymentMethod | null;
  /** How much of `total` arrived by each method; the whole total on one for a single method. */
  paidCash?: Decimal;
  paidCard?: Decimal;
  paidOnline?: Decimal;
  /** The split, already as numbers, when `paymentMethod` is 'partial'. */
  paymentSplit?: PaymentSplit | null;
  /**
   * A tip left when the order was paid: beside `total`, never part of it or
   * of revenue. "0.00" when there is none; absent from a server that predates
   * tips.
   */
  tipAmount?: Decimal;
  /** The method the tip arrived by. Null when there is no tip. */
  tipMethod?: 'cash' | 'card' | 'online' | null;
  notes?: string | null;
  version: number;
  createdAt: string;
}

export interface RestaurantOrderItemPayload {
  productId: string;
  quantity: number;
  notes?: string;
  isParcel?: boolean;
}

export interface CreateRestaurantOrderPayload {
  orderType: 'dine_in' | 'dine_out' | 'takeaway' | 'delivery';
  tableId?: string;
  items: RestaurantOrderItemPayload[];
  isDraft?: boolean;
  customerName?: string;
  customerPhone?: string;
  deliveryAddress?: string;
  notes?: string;
  /** Entered by the cashier as the order is punched. */
  discountType?: 'amount' | 'percent';
  discountValue?: number;
  /** Delivery only; stored as 0 on anything else. */
  deliveryCharge?: number;
  /**
   * Record the bill as printed (and claim the order) as it is created — the
   * till prints from the response. Cashier/owner only; ignored on drafts.
   */
  printBill?: boolean;
  /** Required with printBill at a restaurant that reports to PRA: the tax depends on it. */
  paymentMethod?: string;
}

/** One line to strike off a live order. Omit `quantity` to remove the whole line. */
export interface RemoveOrderItemPayload {
  orderItemId: string;
  quantity?: number;
}

/**
 * One row of an order's history, oldest first: the original lines, every
 * round added or struck off with who did it, and every print of the bill.
 */
export interface OrderEvent {
  id: string;
  type: 'placed' | 'items_added' | 'items_removed' | 'bill_printed';
  actorId: string | null;
  actorName: string | null;
  actorRole: string | null;
  createdAt: string;
  payload: {
    lines: Array<{
      orderItemId?: string | null;
      productId: string | null;
      productName: string | null;
      /** For items_removed this is how many came OFF, not what the line kept. */
      quantity: number;
      unitPrice: number;
      total: number;
      isParcel: boolean;
      notes: string | null;
      skipKitchen: boolean;
    }>;
    totals: {
      subtotal: number;
      discount: number;
      discountType: 'amount' | 'percent' | null;
      discountValue: number | null;
      deliveryCharge: number;
      total: number;
    };
    reprint?: boolean;
    printNumber?: number;
    /** bill_printed: 'counter' for a counter receipt. Absent on the bill and its copies. */
    paper?: 'counter';
    orderStatusAfter?: string;
  };
}

/** The till's money boxes: "absent = keep what is stored, null = clear it". */
export interface BillFiguresBody {
  discountType?: 'amount' | 'percent' | null;
  discountValue?: number | null;
  deliveryCharge?: number | null;
}

/** What a counter receipt says at the bottom. From POST …/counter-receipt. */
export interface CounterReceiptFigures {
  /** The amount without sales tax: dishes, less the discount, plus delivery. */
  total: number;
  /** What it comes to in cash, tax included. Null where no tax is charged. */
  cash: { rate: number; tax: number; total: number } | null;
  /** The same by card or online. */
  digital: { rate: number; tax: number; total: number } | null;
}

export interface OrderHistory {
  orderId: string;
  events: OrderEvent[];
}

/** Envelope returned when an endpoint is called with `withCount=true`. */
export interface Paged<T> {
  items: T[];
  total: number;
  skip: number;
  take: number;
}

export interface RestaurantSalesReport {
  orderCount: number;
  revenue: number;
  cost: number;
  profit: number;
  discountTotal: number;
  /** Collected on delivery orders in the window; already included in `revenue`. */
  deliveryChargeTotal: number;
  /** Sales tax collected for PRA. Not part of `revenue`. Absent from an older server. */
  taxTotal?: number;
  averageOrderValue: number;
  /** Lines sold with no cost price recorded — profit is overstated by these. */
  unknownCostLineCount: number;
  topProducts: { name: string; quantity: number; revenue: number; profit: number }[];
  byWaiter: { name: string; orders: number; revenue: number }[];
  /** Who COLLECTED the money, as opposed to who took the order. */
  byCashier: { name: string; orders: number; revenue: number }[];
  byOrderType: { orderType: string; orders: number; revenue: number }[];
  /**
   * Tips left on the window's orders. Beside `revenue`, never inside it.
   * Absent from a server that predates tips.
   */
  tipTotal?: number;
  /** The same tips by order type and payment method. */
  tipsBreakdown?: TipBreakdownCell[];
}

export type ItemSalesGrouping = 'none' | 'day' | 'month';

/** One item's sales — per item over the window, or per item per day/month. */
export interface ItemSalesRow {
  /** 'YYYY-MM-DD' (day) or 'YYYY-MM' (month) in the requested zone; null when not grouped. */
  period: string | null;
  productId: string;
  name: string;
  category: string | null;
  quantity: number;
  /** Line totals, before any discount taken off the whole order. */
  revenue: number;
}

/** Response of GET /reports/item-sales. */
export interface ItemSalesReport {
  tz: string;
  groupBy: ItemSalesGrouping;
  rows: ItemSalesRow[];
  totals: { quantity: number; revenue: number };
}

/** The six windows GET /reports/profit reports on. */
export type ProfitPeriodKey =
  | 'today'
  | 'thisMonth'
  | 'last3Months'
  | 'last6Months'
  | 'thisYear'
  | 'allTime';

export interface ProfitPeriod {
  orderCount: number;
  /** What the goods sold for — delivery charges excluded. */
  revenue: number;
  /** Σ unitCost × quantity, from the cost snapshot on each line sold. */
  cost: number;
  grossProfit: number;
  /** Lines sold with no cost recorded, so `cost` is understated by them. */
  unknownCostLineCount: number;
  /** Null when the viewer does not hold the expenses module. */
  expenses: number | null;
  netProfit: number | null;
}

export interface ProfitReport {
  tz: string;
  periods: Record<ProfitPeriodKey, ProfitPeriod>;
}

/** A money value as it arrives from the API — always run through `toNumber()`. */
export type Decimal = number | string;

// ------------------------------------------------------------ cashier shifts

export type CashierShiftStatus = 'open' | 'closed' | 'collected';

/**
 * Money taken during a shift, split the way an owner counts it.
 *
 * The `*Sales` figures are bills only. Tips sit beside them and are never
 * added in — `totalReceived` is the one figure that holds both. Every tip
 * field is optional: a server that predates tips sends none of them, and
 * lib/shiftMaths fills them in so such a shift reads as it always did.
 */
export interface ShiftTotals {
  cashSales: number;
  cardSales: number;
  onlineSales: number;
  otherSales: number;
  totalSales: number;
  orderCount: number;
  cashPaidOut: number;
  /** Tips by the method they arrived by. */
  cashTips?: number;
  cardTips?: number;
  onlineTips?: number;
  tipTotal?: number;
  /** The same tips by order type and method — the "Tips" dropdown. */
  tipsBreakdown?: TipBreakdownCell[];
  /** totalSales + tipTotal: everything the cashier took. */
  totalReceived?: number;
  /** cashSales + cashTips. */
  cashReceived?: number;
  /** What the drawer holds before tips are taken out. */
  cashInDrawer?: number;
  /** Card/online tips the store pays out of this drawer; 0 when it does not. */
  tipsFromDrawer?: number;
  /** Card/online tips the drawer could not cover. Almost always 0. */
  tipsOwed?: number;
  /**
   * The cash to hand over, tips already out. On a shift without tips that is
   * openingFloat + cashSales − cashPaidOut, as it always was. Only cash
   * touches the drawer.
   */
  expectedCash: number;
}

export interface CashierShift {
  id: string;
  storeId: string;
  userId: string;
  status: CashierShiftStatus;
  openedAt: string;
  openingFloat: number;
  closedAt?: string | null;
  cashierName?: string | null;
  closedByName?: string | null;
  collectedByName?: string | null;
  /** Frozen at close; null while the shift is still open. */
  cashSales?: number | null;
  cardSales?: number | null;
  onlineSales?: number | null;
  otherSales?: number | null;
  totalSales?: number | null;
  orderCount?: number | null;
  cashPaidOut?: number | null;
  /**
   * Tips, frozen at close with the rest. Absent from a server that predates
   * tips; null while the shift is still open.
   */
  cashTips?: number | null;
  cardTips?: number | null;
  onlineTips?: number | null;
  /** Card/online tips this drawer paid out, as the store's setting stood at close. */
  tipsFromDrawer?: number | null;
  /** The tips by order type and method. NB: `tipBreakdown` here, `tipsBreakdown` in `totals`. */
  tipBreakdown?: TipBreakdownCell[] | null;
  /** The cash to hand over, tips already out. */
  expectedCash?: number | null;
  /** Null after an owner force-close — nobody counted the drawer. */
  countedCash?: number | null;
  difference?: number | null;
  closingNotes?: string | null;
  collectedAmount?: number | null;
  collectedAt?: string | null;
  collectionNotes?: string | null;
  /** Live for an open shift, the snapshot for a closed one. */
  totals?: ShiftTotals;
}

export interface CashierShiftDetail extends CashierShift {
  orders: RestaurantOrder[];
}

export interface CashierDashboard {
  range: {
    cash: number;
    card: number;
    online: number;
    other: number;
    /** Bills only. Tips are reported beside it, never inside it. */
    total: number;
    orderCount: number;
    /** Tips this cashier took in the window. Absent from a server that predates tips. */
    tips?: number;
    tipsBreakdown?: TipBreakdownCell[];
  };
  currentShift: CashierShift | null;
  recentShifts: CashierShift[];
}

/** One row of the owner's "who collected what" table. */
export interface CashierSummaryRow {
  userId: string;
  name: string;
  shifts: number;
  openNow: boolean;
  orders: number;
  cashSales: number;
  cardSales: number;
  onlineSales: number;
  otherSales: number;
  totalSales: number;
  cashPaidOut: number;
  /** Tips across the cashier's shifts. Beside `totalSales`, never inside it. */
  cashTips?: number;
  cardTips?: number;
  onlineTips?: number;
  tipTotal?: number;
  expectedCash: number;
  countedCash: number;
  difference: number;
  collectedAmount: number;
  /** Counted and closed, but not yet handed to the owner. */
  pendingCollection: number;
}

export interface AppUser {
  id: string;
  email: string;
  name: string;
  phone?: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  /** Present only for store_owner and employee; resolved by /auth/me. */
  storeId?: string;
  currency?: string;
  /**
   * The QZ Tray printer NAME configured for the store (e.g. "BP-80"). It is a
   * Windows printer name and therefore meaningless on mobile — the mobile
   * printer binding lives in local storage instead. Kept only for reference.
   */
  printerConfig?: string;
  /** 'general' keeps today's flow; 'restaurant' unlocks the table-service screens. */
  accountType?: AccountType;
  /**
   * Store identity and tenant flags, grafted onto the profile by /auth/me so
   * screens do not each have to fetch the store to know its name or whether
   * the till requires an open shift.
   */
  storeName?: string;
  logoUrl?: string | null;
  shiftsEnabled?: boolean;
  /**
   * The owner's tip switches, set on the web app — this app only reads them.
   * With a method's flag on, the till asks how much was received when a bill
   * is paid that way and records the excess as a tip (lib/tips.ts). Absent
   * from a server that predates tips: no tip box.
   */
  tipsCashEnabled?: boolean;
  tipsCardEnabled?: boolean;
  tipsOnlineEnabled?: boolean;
  /** Card/online tips are paid to staff out of the cash drawer. */
  tipsPaidFromCash?: boolean;
  /** Employee job title. Only meaningful for restaurant tenants. */
  designation?: string;
  printerName?: string;
  /**
   * Server-derived from (role x accountType x designation) — the single value
   * navigation branches on. `role` above is untouched and still drives every
   * existing general-account screen.
   */
  effectiveRole?: EffectiveRole;
  /**
   * Modules this user may open, resolved server-side. Absent when the app is
   * talking to a backend that predates permissions — `permissionsOf()` in
   * lib/access.ts derives a fallback, which matters because a store build can
   * lag the API by a release.
   */
  permissions?: PermissionKey[];
  /**
   * The day the store is paid through ('YYYY-MM-DD'), or null when the
   * platform admin has not recorded a payment. Absent from an API that
   * predates subscriptions; lib/subscription.ts treats both as "no banner".
   */
  subscriptionExpiresAt?: string | null;
  /** Set only on a session a platform admin opened through an impersonation link (web only today). */
  impersonatedBy?: { id: string; name: string | null } | null;
}

export interface LoginResponse {
  accessToken: string;
  /**
   * Opaque, 7-day, rotated on every use. Persisted in SecureStore; it is what
   * keeps a user signed in past the 30-minute access token.
   */
  refreshToken: string;
  user: AppUser;
}

export interface Store {
  id: string;
  userId?: string;
  name: string;
  type?: string;
  plan: string;
  currency: string;
  address?: string;
  phone?: string;
  email?: string;
  printerConfig?: string;
  /** Server-relative; join onto the active API base (assetUrl) before using it as an image src. */
  logoUrl?: string | null;
  /** Restaurant tenants only: cashiers must open a shift before settling. */
  shiftsEnabled?: boolean;
  /** Restaurant tenants only: record tips on payments by this method. */
  tipsCashEnabled?: boolean;
  tipsCardEnabled?: boolean;
  tipsOnlineEnabled?: boolean;
  /** Card/online tips are paid to staff out of the cash drawer. */
  tipsPaidFromCash?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  storeId?: string;
  name: string;
  description?: string;
  image?: string;
  isActive: boolean;
  /**
   * Menu position, lowest first; unique within the store. Null on rows that
   * predate the column — sort those last. See lib/sortOrder.ts.
   */
  sortOrder?: number | null;
  /**
   * Restaurant only: items are served from the counter and never sent to the
   * kitchen. Categories named Drinks/Beverages skip it automatically — see
   * lib/kitchen.ts.
   */
  skipKitchen?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Product {
  id: string;
  storeId?: string;
  name: string;
  description?: string;
  price: Decimal;
  costPrice?: Decimal;
  stock: number;
  lowStockAlertQuantity?: number;
  sku?: string;
  barcode?: string;
  /** Holds an EMOJI, not a URL — e.g. '📦'. The API field is `image`. */
  image?: string;
  isActive: boolean;
  /** Till position across the whole store, lowest first. Null = legacy row. */
  sortOrder?: number | null;
  categoryId?: string;
  category?: Category;
  createdAt: string;
  updatedAt: string;
}

/**
 * Restaurant ingredient stock. `quantity` is in `unit` and may be NEGATIVE:
 * a sale is never refused for want of stock, so a missed stock-in shows up
 * as a deficit to correct rather than a blocked till.
 */
export type InventoryUnit = 'ml' | 'g' | 'bottle';

export interface InventoryItem {
  id: string;
  storeId?: string;
  name: string;
  unit: InventoryUnit;
  /** Bottles per set. Only meaningful for bottle items. */
  packSize: number;
  quantity: number;
  /** At or below this the item is flagged. Null means never flag it. */
  lowStockThreshold: number | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryItemPayload {
  name: string;
  unit: InventoryUnit;
  packSize?: number;
  /** Opening stock, in the item unit. Create only. */
  quantity?: number;
  lowStockThreshold?: number | null;
}

/** Unit and count are not editable: counts only move through stock-in/adjust/sales. */
export interface InventoryItemUpdatePayload {
  name?: string;
  packSize?: number;
  lowStockThreshold?: number | null;
  isActive?: boolean;
}

export interface StockInPayload {
  amount: number;
  /** Bottle items only: `amount` is a number of sets, multiplied by packSize server-side. */
  inPacks?: boolean;
  note?: string;
}

export interface AdjustStockPayload {
  /** The counted quantity on hand, in the item unit. */
  quantity: number;
  note?: string;
}

export type InventoryMovementType = 'stock_in' | 'sale' | 'adjustment';

export interface InventoryMovement {
  id: string;
  inventoryItemId: string;
  type: InventoryMovementType;
  /** Signed, in the item unit: positive in, negative out. */
  quantity: number;
  orderId: string | null;
  note: string | null;
  createdById: string | null;
  createdAt: string;
}

/** One line of a product's recipe: used per ONE unit of the product. */
export interface RecipeLine {
  inventoryItemId: string;
  quantity: number;
}

export interface RecipeIngredient extends RecipeLine {
  name: string;
  unit: InventoryUnit;
  isActive: boolean;
}

export interface Customer {
  id: string;
  /** The tenant. Absent on rows the server has not scoped yet. */
  storeId?: string | null;
  name: string;
  email?: string;
  phone: string;
  address: string;
  city?: string;
  totalSpent: Decimal;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

/** A row of GET /customers/suggest — what the order screen needs to fill itself. */
export interface CustomerSuggestion {
  id: string;
  name: string;
  phone: string;
  address: string;
  city: string | null;
}

export interface OrderItem {
  id: string;
  orderId: string;
  productId: string;
  productName?: string;
  quantity: number;
  unitPrice: Decimal;
  subtotal: Decimal;
  /** The LINE total discount (perUnit × qty), not a per-unit amount. */
  discount: Decimal;
  total: Decimal;
}

export interface Order {
  id: string;
  storeId?: string;
  orderNumber: string;
  customerId?: string;
  customer?: Customer;
  customerName?: string;
  createdById: string;
  status: OrderStatus;
  subtotal: Decimal;
  tax: Decimal;
  discount: Decimal;
  total: Decimal;
  notes?: string;
  paymentMethod?: PaymentMethod;
  createdAt: string;
  updatedAt: string;
  items: OrderItem[];
}

export interface Employee {
  id: string;
  storeId: string;
  userId: string;
  employeeId: string;
  name: string;
  email: string;
  phone?: string;
  address?: string;
  salary?: Decimal;
  joinDate?: string;
  designation: string;
  createdAt: string;
  updatedAt: string;
  /** Employee has no isActive column — it lives on the linked User. */
  user?: { id: string; isActive: boolean };
  /**
   * Modules granted ON TOP of the one the designation always carries. Null
   * means never customised. Read via the /permissions endpoint rather than
   * this field, which the list endpoint may not populate.
   */
  permissions?: string[] | null;
}

/** GET /employees/:id/permissions — what they hold and what may be added. */
export interface EmployeePermissions {
  employeeId: string;
  designation: string;
  /** Always held; not revocable. */
  base: PermissionKey;
  /** What the owner may additionally assign to this designation. */
  grantable: PermissionKey[];
  /** base + granted. */
  permissions: PermissionKey[];
}

/** Owner-maintained bucket an expense is filed under. */
export interface ExpenseCategory {
  id: string;
  storeId: string;
  name: string;
  description?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  /** A–Z; retired ones only when the list was asked for with includeInactive. */
  subcategories?: ExpenseSubcategory[];
}

/**
 * Who or what within a category ("Petrol" → "Ahmad"). Anyone booking an
 * expense can add one by typing a new name; owners and supervisors tidy them.
 */
export interface ExpenseSubcategory {
  id: string;
  storeId: string;
  categoryId: string;
  name: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

/** One row of GET /expenses/breakdown: a category, split by subcategory. */
export interface ExpenseBreakdownCategory {
  /** Null for uncategorized spend. */
  categoryId: string | null;
  name: string;
  total: number;
  count: number;
  subcategories: {
    /** Null for spend in the category with no subcategory. */
    subcategoryId: string | null;
    name: string | null;
    total: number;
    count: number;
  }[];
}

export type ExpensePaymentMethod = 'cash' | 'card' | 'bank' | 'other';

/**
 * A spend booked against the store — one shared ledger, not a personal one.
 *
 * `expenseDate` is a plain 'YYYY-MM-DD', never a timestamp: it is the store's
 * calendar day, so it must not be run through `new Date()` for display or the
 * device timezone can shift it a day.
 */
export interface Expense {
  id: string;
  storeId: string;
  categoryId?: string | null;
  subcategoryId?: string | null;
  title: string;
  amount: Decimal;
  expenseDate: string;
  paymentMethod?: ExpensePaymentMethod | null;
  notes?: string | null;
  createdById?: string | null;
  createdAt: string;
  updatedAt: string;
  category?: ExpenseCategory | null;
  subcategory?: ExpenseSubcategory | null;
  createdBy?: { id: string; name: string } | null;
}

export interface ExpensePayload {
  title: string;
  amount: number;
  categoryId?: string | null;
  /** An existing subcategory of `categoryId`, or null to clear it. */
  subcategoryId?: string | null;
  /** A subcategory by name: found (any case) or created under `categoryId`. */
  subcategoryName?: string;
  expenseDate?: string;
  paymentMethod?: ExpensePaymentMethod;
  notes?: string;
}

export interface ExpenseSummary {
  /** The day these figures cover, echoed back. */
  date: string;
  today: number;
  todayCount: number;
  month: number;
  monthCount: number;
}

/** Response of GET /invoices/:orderId. All decimals are coerced server-side. */
export interface InvoiceData {
  invoiceNumber: string;
  invoiceDate: string;
  order: {
    id: string;
    orderNumber: string;
    createdAt: string;
    status: OrderStatus;
    subtotal: number;
    tax: number;
    discount: number;
    /** Restaurant deliveries only; 0 or absent otherwise. */
    deliveryCharge?: number;
    total: number;
    paymentMethod?: PaymentMethod;
    items: Array<{
      productName: string;
      quantity: number;
      unitPrice: number;
      discount: number;
      subtotal: number;
      total: number;
    }>;
  };
  customer?: {
    id: string;
    name: string;
    email?: string;
    phone?: string;
    address?: string;
  };
  store?: {
    id: string;
    name: string;
    address?: string;
    phone?: string;
    email?: string;
    currency?: string;
  };
}

// --- Request payloads -------------------------------------------------------

export interface CreateOrderItemPayload {
  productId: string;
  quantity: number;
  unitPrice: number;
  /** Line total discount, i.e. perUnitDiscount × quantity. */
  discount: number;
}

export interface CreateOrderPayload {
  paymentMethod: PaymentMethod | null;
  customerId?: string;
  tax: number;
  discount: number;
  status: OrderStatus;
  notes: string;
  /** The server trusts this verbatim — see lib/orderMath.ts. */
  total: number;
  items: CreateOrderItemPayload[];
}

export interface ProductPayload {
  name: string;
  description?: string;
  price: number;
  costPrice?: number | null;
  stock: number;
  lowStockAlertQuantity?: number;
  sku?: string;
  barcode?: string;
  image?: string;
  categoryId?: string;
  isActive?: boolean;
  /** Omit on create to place it last; omit on update to keep its number. */
  sortOrder?: number;
}

export interface CategoryPayload {
  name: string;
  description?: string;
  /** An emoji. Null clears it — undefined would leave a PATCH untouched. */
  image?: string | null;
  /** Omit on create to place it last; omit on update to keep its number. */
  sortOrder?: number;
  /** Restaurant only: never send this category's items to the kitchen. */
  skipKitchen?: boolean;
  /** The web app omits this, which is a bug — mobile always sends it. */
  storeId?: string;
}

export interface CustomerPayload {
  name: string;
  phone: string;
  address: string;
  email?: string;
  city?: string;
}

export interface ExpenseCategoryPayload {
  name: string;
  description?: string;
  isActive?: boolean;
}

export interface EmployeePayload {
  employeeId?: string;
  name: string;
  email: string;
  password?: string;
  phone?: string;
  address?: string;
  salary?: number;
  joinDate?: string;
  designation?: string;
  isActive?: boolean;
}

/** A row of GET /restaurant/credit/customers. */
export interface CreditCustomer {
  customerId: string;
  name: string;
  phone: string | null;
  /** What they still owe, across every unpaid credit order. */
  outstanding: number;
  unpaidCount: number;
  paidCount: number;
  lastCreditedAt: string | null;
  lastOwedAt: string | null;
}

export interface CreditBook {
  customers: CreditCustomer[];
  /** Store-wide, whatever the search box holds. */
  totals: { outstanding: number; customersOwing: number; unpaidCount: number };
}

/** Who owes it, as POST /restaurant/orders/:id/credit takes it. */
export type CreditCustomerChoice =
  | { customerId: string }
  | { customerName: string; customerPhone: string };
