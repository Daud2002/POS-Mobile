import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, StyleSheet, Pressable, ScrollView, Platform } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Printer, Receipt, Ban, Plus, Minus, BadgeCheck, Pencil, ChefHat, Undo2, NotebookPen,
} from 'lucide-react-native';

import { restaurantApi, storesApi, productsApi, categoriesApi, shiftsApi } from '@/api/services';
import { queryKeys } from '@/api/queryKeys';
import { Columns, Screen } from '@/components/layout';
import { useGrid } from '@/hooks/useLayout';
import { Button, ConfirmDialog, EmptyState, Input, SearchInput, Sheet, Text, useToast } from '@/components/ui';
import { iconFor } from '@/constants/emojis';
import { useStoreId } from '@/hooks/useStoreId';
import { useStoreCurrency } from '@/hooks/useStoreCurrency';
import { useRealtime } from '@/hooks/useRealtime';
import { RealtimeEvents } from '@/lib/socket';
import { toNumber } from '@/lib/format';
import { sortBySortOrder } from '@/lib/sortOrder';
import { categorySkipsKitchen } from '@/lib/kitchen';
import {
  orderDestination,
  orderDisplayStatus,
  orderLabel,
  orderStatusLabel,
} from '@/lib/orderLabel';
import {
  DEFAULT_DELIVERY_CHARGE,
  discountTextOf,
  orderTotal,
  parseChargeInput,
  parseDiscountInput,
  previewDiscount,
} from '@/lib/discount';
import { NO_SLIPS, anySlip, methodsForPrintedBill, paperError, type Slips } from '@/lib/billPapers';
import { paymentMethodLabel } from '@/lib/payment';
import {
  isTipMethod,
  planSettlement,
  tipPolicyOf,
  tipWasDropped,
  type TipMethod,
} from '@/lib/tips';
import { fiscalPreview, fiscalPrintWarning } from '@/lib/fiscal';
import { effectiveRoleOf } from '@/lib/roles';
import { usePrinter } from '@/features/printing/hooks/usePrinter';
import { ShiftBar } from '@/features/shifts/components/ShiftBar';
import { receiptFromRestaurantOrder } from '@/features/printing/templates/receiptFromOrder';
import { kitchenTicketFromOrder } from '@/features/printing/templates/kitchenTicket.template';
import { tint, useTheme } from '@/theme';
import type {
  BillFiguresBody,
  CounterReceiptFigures,
  CreditCustomerChoice,
  Decimal,
  RestaurantOrder,
  RestaurantOrderItem,
} from '@/api/types';
import { useAuth } from '@/app/providers/AuthProvider';
import { ConnectionBanner } from '../components/ConnectionBanner';
import { FiscalBanner } from '../components/FiscalBanner';
import { FiscalTotals, PaymentMethodPicker, SlipPicker } from '../components/FiscalBill';
import { useFiscalStatus } from '../hooks/useFiscalStatus';
import { CustomerSuggestions } from '../components/CustomerSuggestions';
import { CreditCustomerPicker } from '../components/CreditCustomerPicker';
import { AmountReceived } from '../components/TipEntry';

/**
 * The method a bill was printed for, when the till still offers it: a billed
 * order opens on that method, because that is how it has to be paid.
 */
const oneMethod = (method?: string | null) => (method && method !== 'partial' && method !== 'check' ? method : '');

/** The till takes one method for the whole bill; the planner still wants the split boxes. */
const NO_SPLIT = { cash: 0, card: 0, online: 0 };

type NewOrderType = 'takeaway' | 'delivery';

/** How old the profile may be before the till re-reads it on opening a bill. */
const PROFILE_MAX_AGE_MS = 3 * 60_000;

interface CartLine {
  productId: string;
  name: string;
  icon: string;
  price: number;
  quantity: number;
  /** Kitchen instruction for this line, printed on the ticket. */
  notes?: string;
  /** Served from the counter, not cooked. Decided by the category. */
  skipKitchen: boolean;
}

interface MenuProduct {
  id: string;
  name: string;
  price: Decimal;
  categoryId?: string;
  image?: string | null;
}

/**
 * Open orders, most-ready first.
 *
 * A bill that is already printed is the one a cashier is mid-way through:
 * the customer is waiting to pay. Then the handed-over orders, whose
 * food is out. Sinking either below tickets the kitchen has not started is
 * backwards for the person holding the card machine.
 */
const STATUS_PRIORITY: Record<string, number> = {
  bill_printed: 0,
  handed_over: 1,
  preparing: 2,
  requested: 3,
  draft: 4,
};

/** Adds one of a product to a list of cart lines, merging onto an existing line. */
function appendLine(prev: CartLine[], product: MenuProduct, icon: string, skipKitchen: boolean): CartLine[] {
  const found = prev.find((l) => l.productId === product.id);
  if (found) {
    return prev.map((l) => (l.productId === product.id ? { ...l, quantity: l.quantity + 1 } : l));
  }
  return [...prev, {
    productId: product.id,
    name: product.name,
    // Resolved once, here: a cart line carries no category of its own.
    icon,
    price: toNumber(product.price),
    quantity: 1,
    skipKitchen,
  }];
}

function bumpLine(prev: CartLine[], productId: string, delta: number): CartLine[] {
  return prev
    .map((l) => (l.productId === productId ? { ...l, quantity: l.quantity + delta } : l))
    .filter((l) => l.quantity > 0);
}

/**
 * The till.
 *
 * THREE STEPS, in this order (since 2026-12-29):
 *
 * 1. RECEIPTS. With "Kitchen receipt" or "Counter receipt" ticked the print
 *    button prints those slips and the order stays open: nothing is paid,
 *    nothing is reported to PRA, and the order can still be changed.
 * 2. THE BILL. With neither ticked the button prints the customer's bill: the
 *    tax is fixed for the payment method (cash unless the cashier says
 *    otherwise) and PRA gets its invoice. From here the order is LOCKED: no
 *    dish, discount, charge or payment method can change, which is the point:
 *    PRA never has to be sent a credit for a bill that was edited later. Only
 *    a copy can be printed.
 * 3. MARK AS PAID. The money, and the tip where the owner records tips. The
 *    order is closed, counted as revenue, and leaves the till.
 *
 * Neither paper claims the order: it stays in front of every till, with
 * "bill by …" showing whose paper is out, until somebody marks it paid — so a
 * second cashier can take the money when the first is busy or gone home.
 */
export function RestaurantCashierScreen() {
  const theme = useTheme();
  // The dish tiles: two across on a phone, as many as fit in a tablet's dialog.
  const menuGrid = useGrid({ minItemWidth: 150, gap: 8, compactItemWidth: '48%' });
  const toast = useToast();
  const storeId = useStoreId();
  const { user, refresh: refreshProfile } = useAuth();
  const { format, currency } = useStoreCurrency();
  const queryClient = useQueryClient();
  const { printReceipt, printKitchenTicket, hasPrinter } = usePrinter();

  const [selected, setSelected] = useState<RestaurantOrder | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [discountText, setDiscountText] = useState('');
  const [deliveryChargeText, setDeliveryChargeText] = useState('');
  /** How the customer pays. Cash until the cashier says otherwise; the tax on the bill follows it. */
  const [paymentMethod, setPaymentMethod] = useState<string>('cash');
  /**
   * Tips, on stores that record them: "Amount received" (blank = exactly the
   * bill). What is above the bill is the tip.
   */
  const [receivedText, setReceivedText] = useState('');
  /** Which slips the print button gives for the open order. Neither means its bill. */
  const [slips, setSlips] = useState<Slips>(NO_SLIPS);

  /**
   * The owner's switches (shifts, which tips to record) ride on the profile,
   * and this app can stay open for days. Re-read it when the till opens and
   * whenever a bill is opened for payment — at most once every few minutes —
   * so a switch the owner flips mid-shift reaches a running phone without a
   * restart. A failed read keeps the profile it has.
   */
  const profileReadAt = useRef(0);
  const refreshProfileIfStale = useCallback(() => {
    if (Date.now() - profileReadAt.current < PROFILE_MAX_AGE_MS) return;
    profileReadAt.current = Date.now();
    void refreshProfile();
  }, [refreshProfile]);
  useEffect(() => {
    refreshProfileIfStale();
  }, [refreshProfileIfStale]);
  /** A receipt or the bill is being printed. */
  const [printing, setPrinting] = useState(false);
  /** "Mark as paid" is in flight. */
  const [settling, setSettling] = useState(false);
  /**
   * "Add to credit sales": the checkout sheet switches to a customer picker
   * (a second sheet on top of this one would be a nested Modal, which iOS
   * does not present reliably).
   */
  const [creditMode, setCreditMode] = useState(false);
  const [creditChoice, setCreditChoice] = useState<CreditCustomerChoice | null>(null);
  const [crediting, setCrediting] = useState(false);

  /**
   * Editing the lines of the selected order. Removals are staged per line
   * (how many to take off); additions are their own cart. Nothing is sent
   * until one of the two save buttons.
   */
  const [editing, setEditing] = useState(false);
  const [removals, setRemovals] = useState<Record<string, number>>({});
  const [additions, setAdditions] = useState<CartLine[]>([]);
  const [saving, setSaving] = useState(false);
  /** Which save button is running, for its spinner. */
  const [sendingToKitchen, setSendingToKitchen] = useState<boolean | null>(null);
  /**
   * The lines changed AFTER a counter receipt was printed, so the paper in
   * the customer's hand is wrong. A reminder only: the bill is worked out
   * afresh when it prints. Cleared by the next counter receipt, or by moving
   * to another order.
   */
  const [billStale, setBillStale] = useState(false);

  /**
   * The open-drawer gate. Opening and closing a shift lives on the My Shift
   * tab now; the till only needs to know whether settling is allowed.
   */
  const shiftQuery = useQuery({
    queryKey: queryKeys.currentShift(),
    queryFn: () => shiftsApi.current(),
    enabled: !!user?.shiftsEnabled,
  });
  const shift = shiftQuery.data ?? null;
  const shiftBlocked = !!user?.shiftsEnabled && !shift;
  /**
   * Cashiers and supervisors need the drawer open for everything else that
   * changes what the till will collect too — punching, editing, printing and
   * cancelling; the server answers 409 without one. Owners only need it to
   * settle, which `shiftBlocked` covers.
   */
  const role = effectiveRoleOf(user);
  const tillBlocked = shiftBlocked && (role === 'cashier' || role === 'supervisor');

  // Takeaway / delivery composer — the cashier's own order entry.
  const [composerOpen, setComposerOpen] = useState(false);
  const [orderType, setOrderType] = useState<NewOrderType>('takeaway');
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  /**
   * Which customer field has focus, so the suggestion list searches on what
   * is being typed there. Null when none does, which hides the list.
   */
  const [customerField, setCustomerField] = useState<'name' | 'phone' | 'address' | null>(null);
  /**
   * Hides the list a beat after the field blurs, so a tap on a suggestion
   * lands before the list it was on disappears.
   */
  const blurCustomerField = (field: 'name' | 'phone' | 'address') => {
    setTimeout(() => setCustomerField((f) => (f === field ? null : f)), 150);
  };
  const [composerDiscount, setComposerDiscount] = useState('');
  const [composerCharge, setComposerCharge] = useState(String(DEFAULT_DELIVERY_CHARGE));
  const [creating, setCreating] = useState(false);

  /**
   * PRA reporting. Where it is on, the sales tax depends on how the customer
   * pays. Cash is ticked to begin with (the owner's choice, 2026-12-28), so
   * the till shows one total; the cashier changes it when the customer says
   * card or online, before the bill prints.
   */
  const { status: fiscal, refresh: refreshFiscal, retry: retryFiscal, retrying: retryingFiscal } = useFiscalStatus();
  const [composerMethod, setComposerMethod] = useState('cash');
  /**
   * The order just placed, to open once the new-order sheet is off screen,
   * with the way of paying picked for it. See `openPlaced`.
   */
  const placed = useRef<{ order: RestaurantOrder; method: string } | null>(null);

  const ordersQuery = useQuery({
    queryKey: queryKeys.restaurantOrders('open'),
    queryFn: () =>
      restaurantApi
        // Every open order in the restaurant, whichever till printed it.
        .listOrders({ orderStatus: 'requested,preparing,handed_over,draft' })
        .then((rows) =>
          [...rows].sort(
            (a, b) =>
              (STATUS_PRIORITY[orderDisplayStatus(a)] ?? 9) -
              (STATUS_PRIORITY[orderDisplayStatus(b)] ?? 9),
          ),
        ),
  });

  const storeQuery = useQuery({
    queryKey: queryKeys.store(storeId ?? ''),
    queryFn: () => storesApi.getById(storeId as string),
    enabled: !!storeId,
    staleTime: 10 * 60 * 1000,
  });

  const productsQuery = useQuery({
    queryKey: queryKeys.activeProducts(storeId ?? ''),
    queryFn: () => productsApi.listActive(storeId as string),
    enabled: !!storeId,
  });

  const categoriesQuery = useQuery({
    queryKey: queryKeys.categories(storeId ?? ''),
    queryFn: () => categoriesApi.list(storeId as string),
    enabled: !!storeId,
  });

  const refresh = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['restaurant'] });
  }, [queryClient]);

  const { connected } = useRealtime({
    events: [
      RealtimeEvents.orderCreated,
      RealtimeEvents.orderUpdated,
      RealtimeEvents.orderItemsAdded,
      RealtimeEvents.orderItemsRemoved,
      RealtimeEvents.tableUpdated,
    ],
    onChange: refresh,
  });

  const orders = useMemo(() => ordersQuery.data ?? [], [ordersQuery.data]);
  const allProducts = productsQuery.data ?? [];
  // The owner's menu order, the same one the web till shows.
  const categories = useMemo(
    () => sortBySortOrder(categoriesQuery.data ?? []),
    [categoriesQuery.data],
  );

  /**
   * Keep the open bill in sync when a waiter adds a round to it — and close
   * it if it has left this till's list, which happens when another till
   * settles or cancels it.
   */
  useEffect(() => {
    if (!selected) return;
    const fresh = orders.find((o) => o.id === selected.id);
    if (fresh) {
      setSelected(fresh);
    } else if (!ordersQuery.isLoading) {
      setSelected(null);
    }
  }, [orders]); // eslint-disable-line react-hooks/exhaustive-deps

  // Menu is organised by category, so the composer filters the same way the
  // waiter screen does. Sorted AFTER filtering, so one category reads in the
  // same relative order its dishes have under "All".
  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortBySortOrder(
      allProducts.filter((p) => {
        if (activeCategory !== 'all' && p.categoryId !== activeCategory) return false;
        return q ? p.name?.toLowerCase().includes(q) : true;
      }),
    );
  }, [allProducts, search, activeCategory]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of allProducts) {
      if (p.categoryId) counts.set(p.categoryId, (counts.get(p.categoryId) ?? 0) + 1);
    }
    return counts;
  }, [allProducts]);

  const categoryById = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );

  /** A dish with no icon of its own borrows its category's. */
  const iconOf = (product: { categoryId?: string; image?: string | null }) =>
    iconFor(product, product.categoryId ? categoryById.get(product.categoryId) : null);

  const lineFor = (prev: CartLine[], product: MenuProduct) =>
    appendLine(
      prev,
      product,
      iconOf(product),
      categorySkipsKitchen(product.categoryId ? categoryById.get(product.categoryId) : null),
    );

  const setNotesOn =
    (setLines: (update: (prev: CartLine[]) => CartLine[]) => void) =>
    (productId: string, notes: string) =>
      setLines((prev) => prev.map((l) => (l.productId === productId ? { ...l, notes } : l)));

  // -------------------------------------------------------------- compose

  const cartSubtotal = cart.reduce((sum, l) => sum + l.price * l.quantity, 0);
  const cartDiscount = previewDiscount(composerDiscount, cartSubtotal);
  const cartCharge = orderType === 'delivery' ? parseChargeInput(composerCharge) : 0;
  const cartTotal = orderTotal(cartSubtotal, cartDiscount, cartCharge, orderType);
  /** Drinks alone never reach the kitchen, and the till should say so. */
  const cartNeedsKitchen = cart.some((l) => !l.skipKitchen);
  const cartBill = {
    lines: cart.map((l) => l.price * l.quantity),
    discount: cartDiscount,
    deliveryCharge: cartCharge,
  };

  /** Which payment methods the owner records tips for; all off on most stores. */
  const tipPolicy = useMemo(() => tipPolicyOf(user), [user]);

  const resetComposer = () => {
    setComposerOpen(false);
    setCart([]);
    setCustomerName('');
    setCustomerPhone('');
    setDeliveryAddress('');
    setCustomerField(null);
    setComposerDiscount('');
    setComposerCharge(String(DEFAULT_DELIVERY_CHARGE));
    setComposerMethod('cash');
  };

  // ----------------------------------------------------------- the papers

  /**
   * Prints from the SERVER's numbers, never the local preview, so paper
   * always matches what was stored. With `counter` it is the counter receipt.
   */
  const printPaper = async (order: RestaurantOrder, counter?: CounterReceiptFigures | null) => {
    if (!hasPrinter) return;
    const result = await printReceipt(
      receiptFromRestaurantOrder({ order, store: storeQuery.data, currency, counter }),
    );
    if (!result.ok) toast.error(result.error ?? 'Receipt printing failed');
  };

  /** The till's own copy of the kitchen ticket: what the kitchen cooks, no prices. */
  const printKitchenSlip = async (order: RestaurantOrder) => {
    const ticket = kitchenTicketFromOrder(order as any);
    if (!ticket.items.length) {
      toast.info('Nothing on this order goes to the kitchen, so no kitchen receipt printed');
      return;
    }
    if (!hasPrinter) return;
    const result = await printKitchenTicket(ticket);
    if (!result.ok) toast.error(result.error ?? 'Kitchen receipt printing failed');
  };

  /**
   * Prints the ticked slips for an order that stays open, and returns the
   * order as the server now has it. The kitchen receipt is this till's own
   * copy and asks the server nothing. The counter receipt does: it fixes the
   * discount and charge it shows, and is printed from what comes back. Throws
   * when the server refuses.
   */
  const printSlips = async (
    order: RestaurantOrder,
    which: Slips,
    figures: BillFiguresBody,
  ): Promise<RestaurantOrder> => {
    if (which.kitchen) await printKitchenSlip(order);
    if (!which.counter) return order;
    const slip = await restaurantApi.counterReceipt(order.id, figures);
    await printPaper(slip, slip.counterReceipt);
    return slip;
  };

  /**
   * The new order's button only places the order: it is created with its
   * discount and charge and goes to the kitchen. Nothing prints. The order
   * then opens, where the cashier ticks a receipt to print or prints the
   * customer's bill, exactly as for an order a waiter sent. A draft is saved
   * quietly and stays in the list.
   */
  const createOrder = async (asDraft: boolean) => {
    if (!cart.length) {
      toast.error('Add at least one item');
      return;
    }
    if (orderType === 'delivery' && !deliveryAddress.trim()) {
      toast.error('A delivery order needs an address');
      return;
    }
    // Captured now: the composer is cleared as soon as the order exists.
    const method = composerMethod;
    const toKitchen = cartNeedsKitchen;

    setCreating(true);
    try {
      const { discountType, discountValue } = parseDiscountInput(composerDiscount);
      const order = await restaurantApi.createOrder({
        orderType,
        items: cart.map((l) => ({
          productId: l.productId,
          quantity: l.quantity,
          notes: l.notes?.trim() || undefined,
        })),
        isDraft: asDraft,
        customerName: customerName.trim() || undefined,
        customerPhone: customerPhone.trim() || undefined,
        deliveryAddress: orderType === 'delivery' ? deliveryAddress.trim() : undefined,
        discountType: discountType ?? undefined,
        discountValue: discountValue ?? undefined,
        deliveryCharge: orderType === 'delivery' ? parseChargeInput(composerCharge) : undefined,
      });
      resetComposer();
      refresh();

      if (asDraft) {
        toast.success('Draft saved');
        return;
      }

      // Straight on to its receipts and bill. iOS opens it once the new-order
      // sheet has finished closing (the sheet's `onDismissed`).
      placed.current = { order, method };
      if (Platform.OS !== 'ios') openPlaced();
      toast.success(
        toKitchen
          ? 'Order sent to the kitchen. Print its receipt or its bill here.'
          : 'Order placed. Print its receipt or its bill here.',
      );
    } catch (error: any) {
      toast.error(error?.message ?? 'Failed to create order');
      // PRA reporting may have just been switched on for this restaurant.
      refreshFiscal();
    } finally {
      setCreating(false);
    }
  };

  // ------------------------------------------------------------- checkout

  /** The bill is out: the order is locked, and only the payment is left. */
  const billPrinted = !!selected?.billPrinted;
  /** A counter receipt went out, and the bill has not yet. */
  const receiptOut = !billPrinted && toNumber(selected?.billPrintCount) > 0;
  /** Some priced paper is in the customer's hand. */
  const billWasPrinted = billPrinted || receiptOut;
  /** Only the owner or a supervisor cancels once a paper is out (the server checks too). */
  const mayCancel = !billWasPrinted || role === 'restaurant_owner' || role === 'supervisor';
  const isDelivery = selected?.orderType === 'delivery';

  /**
   * What the bill will say once the staged edits are saved: the existing
   * lines less whatever is marked for removal, plus the additions. With
   * nothing staged this is simply the order as stored.
   */
  const previewSubtotal = useMemo(() => {
    const kept = (selected?.items ?? []).reduce((sum, i) => {
      const left = Math.max(toNumber(i.quantity) - (removals[i.id] ?? 0), 0);
      return sum + toNumber(i.unitPrice) * left;
    }, 0);
    const added = additions.reduce((sum, l) => sum + l.price * l.quantity, 0);
    return kept + added;
  }, [selected, removals, additions]);

  const discountPreview = useMemo(
    () => previewDiscount(discountText, previewSubtotal),
    [discountText, previewSubtotal],
  );
  const chargePreview = isDelivery ? parseChargeInput(deliveryChargeText) : 0;

  /** The bill on screen line by line, which is how its tax is worked out. */
  const taxableBill = useMemo(
    () => ({
      lines: [
        ...(selected?.items ?? []).map(
          (i) => toNumber(i.unitPrice) * Math.max(toNumber(i.quantity) - (removals[i.id] ?? 0), 0),
        ),
        ...additions.map((l) => l.price * l.quantity),
      ],
      discount: discountPreview,
      deliveryCharge: chargePreview,
    }),
    [selected, removals, additions, discountPreview, chargePreview],
  );
  const billTotal =
    fiscalPreview(fiscal, paymentMethod, taxableBill)?.total ??
    orderTotal(previewSubtotal, discountPreview, chargePreview, selected?.orderType);
  /** What goes on credit. A billed order owes its bill; an unbilled one is reported to PRA as cash. */
  const creditTotal = billPrinted
    ? toNumber(selected?.total)
    : fiscalPreview(fiscal, 'cash', taxableBill)?.total ?? billTotal;

  const hasItemChanges = additions.length > 0 || Object.values(removals).some((q) => q > 0);
  const remainingCount = (selected?.items ?? []).reduce(
    (n, i) => n + Math.max(toNumber(i.quantity) - (removals[i.id] ?? 0), 0),
    0,
  );

  const takesTip = isTipMethod(paymentMethod) && tipPolicy[paymentMethod];

  /** A tick is on: the button prints receipts and the order stays open. */
  const printsSlips = anySlip(slips);

  /**
   * How a printed bill may be paid. Where the restaurant reports to PRA the
   * bill was taxed for one way of paying and cannot change, so the others are
   * greyed out. Null while any way will do.
   */
  const payableBy = methodsForPrintedBill(selected);

  /**
   * What the money is taken against: the PRINTED bill, which is the figure
   * the server charges. A tip is "received minus the bill".
   */
  const payable = billPrinted ? toNumber(selected?.total) : billTotal;

  /** The payment as it stands, or the reason it cannot be taken yet. */
  const plan = planSettlement({
    total: payable,
    paymentMethod,
    policy: tipPolicy,
    receivedText,
    split: NO_SPLIT,
    tipMethod: null,
  });

  /** A tip typed for one method must not ride along onto another. */
  const choosePaymentMethod = (method: string) => {
    setPaymentMethod(method);
    setReceivedText('');
  };

  /**
   * Another till may print the bill while this one has the order open. The
   * picker then follows the way it was printed, since that is the only way it
   * can be paid now.
   */
  const printedFor = billPrinted ? oneMethod(selected?.fiscal?.paymentMethod) : '';
  useEffect(() => {
    if (printedFor && payableBy && !payableBy.includes(paymentMethod)) choosePaymentMethod(printedFor);
  }, [printedFor]); // eslint-disable-line react-hooks/exhaustive-deps

  const discardEdits = () => {
    setEditing(false);
    setRemovals({});
    setAdditions([]);
  };

  const openOrder = (order: RestaurantOrder) => {
    // About to take money: make sure the owner's switches are current.
    refreshProfileIfStale();
    setSelected(order);
    // The boxes show what the order already carries, printed or not.
    setDiscountText(discountTextOf(order));
    setDeliveryChargeText(
      order.orderType === 'delivery' ? String(toNumber(order.deliveryCharge)) : '',
    );
    // Cash, until the cashier says otherwise. A billed order opens the way
    // its bill was printed, which is how it has to be paid.
    setPaymentMethod(oneMethod(order.fiscal?.paymentMethod) || 'cash');
    setReceivedText('');
    setSlips(NO_SLIPS);
    discardEdits();
    setBillStale(false);
    setCreditMode(false);
    setCreditChoice(null);
  };

  /**
   * Opens the order the new-order sheet just placed, paying the way the
   * cashier picked there. iOS cannot put up a sheet while another is still
   * sliding away (the new one never appears), so there this waits for the
   * new-order sheet to be gone; Android calls it at once.
   */
  const openPlaced = () => {
    const next = placed.current;
    placed.current = null;
    if (!next) return;
    openOrder(next.order);
    setPaymentMethod(next.method);
  };

  const closeOrder = () => {
    setSelected(null);
    setDiscountText('');
    setDeliveryChargeText('');
    setPaymentMethod('cash');
    setReceivedText('');
    setSlips(NO_SLIPS);
    discardEdits();
    setBillStale(false);
    setCreditMode(false);
    setCreditChoice(null);
  };

  /** Dishes can be added and struck off until the bill is printed; never after. */
  const canEdit =
    !!selected && selected.orderStatus !== 'draft' && !billPrinted && !printing && !settling && !saving;

  /** What the till sends the server for the money boxes as they stand. */
  const billFigures = (type: string | null | undefined) => {
    const { discountType, discountValue } = parseDiscountInput(discountText);
    return {
      // null clears a discount the cashier blanked out; the server keeps the
      // stored one only when the field is absent altogether.
      discountType: discountType ?? null,
      discountValue: discountValue ?? null,
      deliveryCharge: type === 'delivery' ? parseChargeInput(deliveryChargeText) : undefined,
    };
  };

  /** "Print receipt": the ticked slips of the open order. Nothing is billed or paid. */
  const printTickedSlips = async () => {
    if (!selected) return;
    setPrinting(true);
    try {
      const updated = await printSlips(selected, slips, billFigures(selected.orderType));
      if (slips.counter) {
        setSelected(updated);
        setBillStale(false);
        refresh();
      }
      if (hasPrinter) toast.success('Receipt printed. Print the bill when the customer is ready to pay.');
      else toast.warning('No printer is paired, so nothing came out on paper. Pair one in Settings › Printer.');
    } catch (error: any) {
      toast.error(paperError(error, 'Failed to print the receipt'));
    } finally {
      setPrinting(false);
    }
  };

  /**
   * "Print bill": the customer's bill, with the discount and charge as they
   * stand in the boxes and the tax for the chosen way of paying. The server
   * fixes the figures, reports the bill to PRA and LOCKS the order; the paper
   * is printed from what it returns. Nothing is paid yet.
   *
   * The total on screen goes along: this print cannot be undone, so the
   * server refuses it when the order moved underneath this till.
   */
  const printBill = async () => {
    if (!selected) return;
    const order = selected;
    setPrinting(true);
    try {
      const bill = await restaurantApi.printBill(order.id, {
        ...billFigures(order.orderType),
        ...(fiscal.enabled ? { paymentMethod } : {}),
        expectedTotal: Math.round(billTotal * 100) / 100,
      });
      setSelected(bill);
      setBillStale(false);
      setSlips(NO_SLIPS);
      refresh();
      await printPaper(bill);
      const warning = fiscalPrintWarning(bill);
      if (warning) {
        toast.warning(warning);
        refreshFiscal();
      } else {
        toast.success('Bill printed. Mark it paid once the money is in.');
      }
    } catch (error: any) {
      toast.error(paperError(error, 'Failed to print the bill'));
      // PRA reporting may have just been switched on, or the order may have moved.
      refreshFiscal();
      refresh();
    } finally {
      setPrinting(false);
    }
  };

  /** Another copy of a bill that is already out. Nothing changes but the print count. */
  const reprintBill = async () => {
    if (!selected) return;
    setPrinting(true);
    try {
      const bill = await restaurantApi.printBill(selected.id, {});
      setSelected(bill);
      refresh();
      await printPaper(bill);
      const warning = fiscalPrintWarning(bill);
      if (warning) {
        toast.warning(warning);
        refreshFiscal();
      } else {
        toast.success('Bill reprinted');
      }
    } catch (error: any) {
      toast.error(error?.message ?? 'Failed to reprint the bill');
      refreshFiscal();
    } finally {
      setPrinting(false);
    }
  };

  /**
   * "Mark as paid": the money, and the tip with it. Charges exactly what was
   * printed, closes the order and takes it off the till.
   *
   * Deliberately prints NOTHING. The customer already holds the bill, and a
   * second slip at payment time is paper nobody asked for.
   */
  const markPaid = async () => {
    if (!selected) return;
    if (!plan.body) {
      toast.error(plan.problem || 'This payment cannot be taken as entered');
      return;
    }
    setSettling(true);
    try {
      const paid = await restaurantApi.settle(selected.id, plan.body);
      // A store server older than this till drops the tip without a word. The
      // bill is paid either way; only claim the tip when it was really stored.
      const dropped = tipWasDropped(plan.body, paid);
      if (dropped) {
        toast.warning('Paid, but the tip was not recorded. This till’s server needs an update.');
      }
      const done = selected.tableName ? `Paid — ${selected.tableName} is now free` : 'Paid';
      toast.success(
        plan.tip > 0 && !dropped ? `${done} · tip ${format(plan.tip)} recorded` : done,
      );
      closeOrder();
      refresh();
    } catch (error: any) {
      toast.error(error?.message ?? 'Failed to mark the order paid');
      refreshFiscal();
      // The owner may have just changed which tips are recorded: re-read the
      // switches so the box matches what the server will accept.
      if (plan.tip > 0) void refreshProfile();
    } finally {
      setSettling(false);
    }
  };

  /** Marks one more of an existing line for removal, up to the whole line. */
  const removeOne = (item: RestaurantOrderItem) => {
    setEditing(true);
    setRemovals((prev) => ({
      ...prev,
      [item.id]: Math.min((prev[item.id] ?? 0) + 1, toNumber(item.quantity)),
    }));
  };

  const restoreOne = (item: RestaurantOrderItem) =>
    setRemovals((prev) => ({ ...prev, [item.id]: Math.max((prev[item.id] ?? 0) - 1, 0) }));

  /**
   * Sends the staged edits — and only the edits. Additions go first so an
   * order can have every original line replaced: the server refuses a
   * removal that would leave nothing, and it sees the additions before it
   * does. With `sendToKitchen` the kitchen hears about the change on the
   * spot (a round ticket, or a cancellation ticket for anything it was still
   * cooking); without it, the change stays at the counter.
   *
   * Returns the updated order, or null when nothing (or only half) landed.
   *
   * The selected order may be swapped for a fresh copy mid-sequence (each
   * step raises order:updated and the list refetches), which is why the id
   * and the staged data are captured up front rather than read from state.
   */
  const saveEdits = async (sendToKitchen: boolean): Promise<RestaurantOrder | null> => {
    if (!selected || !hasItemChanges) return null;
    if (remainingCount === 0 && additions.length === 0) {
      toast.error('That would leave nothing on the order — cancel it instead');
      return null;
    }
    const id = selected.id;
    // A counter receipt is out: after this edit it no longer matches the order.
    const wasPrinted = toNumber(selected.billPrintCount) > 0;
    const toAdd = additions.map((l) => ({
      productId: l.productId,
      quantity: l.quantity,
      notes: l.notes?.trim() || undefined,
    }));
    const toRemove = Object.entries(removals)
      .filter(([, quantity]) => quantity > 0)
      .map(([orderItemId, quantity]) => ({ orderItemId, quantity }));

    setSaving(true);
    let updated: RestaurantOrder | null = null;
    try {
      if (toAdd.length) {
        updated = await restaurantApi.addItems(id, toAdd, { sendToKitchen });
      }
      if (toRemove.length) {
        updated = await restaurantApi.removeItems(id, toRemove, { sendToKitchen });
      }
      discardEdits();
      if (updated) setSelected(updated);
      // The counter receipt in the customer's hand no longer matches.
      setBillStale(wasPrinted);
      refresh();
      return updated;
    } catch (error: any) {
      if (updated) {
        // The additions landed; only the removals did not.
        toast.error(`Dishes were added, but not removed: ${error?.message ?? 'unknown error'}`);
        discardEdits();
        setBillStale(wasPrinted);
        refresh();
      } else {
        toast.error(error?.message ?? 'Failed to update the order');
      }
      return null;
    } finally {
      setSaving(false);
    }
  };

  /**
   * The two ways out of an edit. Both only save it: nothing prints by itself,
   * because the next paper is the cashier's choice — a fresh counter receipt,
   * or the bill once the customer is ready to pay.
   *
   * "Send to kitchen & update" sends the change as a round (and a
   * cancellation ticket for struck dishes still cooking), as a waiter's
   * would. "Update order" keeps it away from the kitchen altogether: the
   * dishes are handed over from the counter, so no ticket prints.
   */
  const updateOrder = async (sendToKitchen: boolean) => {
    setSendingToKitchen(sendToKitchen);
    try {
      const updated = await saveEdits(sendToKitchen);
      if (updated) toast.success(sendToKitchen ? 'Order updated and sent to the kitchen' : 'Order updated');
    } finally {
      setSendingToKitchen(null);
    }
  };

  /**
   * The customer leaves without paying: the order goes on their credit. It
   * closes the order and frees the table like a payment would, but nothing is
   * collected — the money is taken later, from the Credit tab, by whoever is
   * on the till then. No printed bill is needed; when there is none, the
   * boxes' discount and charge are what the customer owes.
   */
  const putOnCredit = async () => {
    if (!selected || !creditChoice) return;
    setCrediting(true);
    try {
      const updated = await restaurantApi.credit(selected.id, {
        ...creditChoice,
        ...(billPrinted ? {} : billFigures(selected.orderType)),
      });
      const who = updated?.customerName || 'the customer';
      toast.success(
        selected.tableName
          ? `On ${who}'s credit — ${selected.tableName} is now free`
          : `On ${who}'s credit`,
      );
      closeOrder();
      refresh();
    } catch (error: any) {
      toast.error(error?.message ?? 'Failed to put the order on credit');
    } finally {
      setCrediting(false);
    }
  };

  const cancel = async () => {
    if (!selected) return;
    try {
      await restaurantApi.cancel(selected.id);
      toast.success('Order cancelled');
      closeOrder();
      refresh();
    } catch (error: any) {
      toast.error(error?.message ?? 'Failed to cancel');
    }
  };

  /** A pill row shared by the payment and order-type choices. */
  const pill = (active: boolean) => [
    styles.pill,
    {
      borderRadius: theme.radius.md,
      borderColor: active ? theme.colors.primary : theme.colors.border,
      backgroundColor: active ? tint(theme.colors.primary, 0.1) : 'transparent',
    },
  ];

  /**
   * The menu: search, category chips and the dish grid. Used by the composer
   * and by the checkout sheet's edit mode, so a dish is picked the same way
   * whether it starts an order or joins one.
   */
  const renderMenu = (onPick: (product: MenuProduct) => void) => (
    <>
      <SearchInput value={search} onChangeText={setSearch} placeholder="Search dishes…" />

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.categoryRow}
      >
        <Pressable
          onPress={() => setActiveCategory('all')}
          style={[
            styles.categoryPill,
            {
              borderRadius: theme.radius.full,
              borderColor:
                activeCategory === 'all' ? theme.colors.primary : theme.colors.border,
              backgroundColor:
                activeCategory === 'all' ? tint(theme.colors.primary, 0.1) : 'transparent',
            },
          ]}
        >
          <Text variant="caption">All ({allProducts.length})</Text>
        </Pressable>
        {categories.map((category) => (
          <Pressable
            key={category.id}
            onPress={() => setActiveCategory(category.id)}
            style={[
              styles.categoryPill,
              {
                borderRadius: theme.radius.full,
                borderColor:
                  activeCategory === category.id ? theme.colors.primary : theme.colors.border,
                backgroundColor:
                  activeCategory === category.id
                    ? tint(theme.colors.primary, 0.1)
                    : 'transparent',
              },
            ]}
          >
            <Text variant="caption">
              {category.image ? `${category.image} ` : ''}
              {category.name} ({categoryCounts.get(category.id) ?? 0})
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      <View style={styles.productGrid} onLayout={menuGrid.onLayout}>
        {filteredProducts.length === 0 && (
          <Text variant="caption" color="mutedForeground">No dishes in this category.</Text>
        )}
        {filteredProducts.map((product) => (
          <Pressable
            key={product.id}
            onPress={() => onPick(product as MenuProduct)}
            style={[
              styles.productCard,
              { width: menuGrid.itemWidth },
              {
                borderColor: theme.colors.border,
                borderRadius: theme.radius.md,
                backgroundColor: theme.colors.card,
              },
            ]}
          >
            <Text style={{ fontSize: 20, lineHeight: 26 }}>{iconOf(product)}</Text>
            <Text variant="bodySemibold" numberOfLines={2}>{product.name}</Text>
            <Text variant="caption" color="mutedForeground">
              {format(toNumber(product.price))}
            </Text>
          </Pressable>
        ))}
      </View>
    </>
  );

  /** Per-line qty/notes controls, shared by the cart and the additions list. */
  const renderCartLines = (
    lines: CartLine[],
    setLines: (update: (prev: CartLine[]) => CartLine[]) => void,
  ) =>
    lines.map((line) => (
      <View key={line.productId} style={{ gap: theme.spacing.xs }}>
        <View style={styles.itemRow}>
          <Text style={{ fontSize: 16, lineHeight: 22 }}>{line.icon}</Text>
          <Text variant="body" style={{ flex: 1 }} numberOfLines={1}>{line.name}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Pressable onPress={() => setLines((prev) => bumpLine(prev, line.productId, -1))} hitSlop={8}>
              <Minus size={14} color={theme.colors.foreground} />
            </Pressable>
            <Text variant="bodySemibold">{line.quantity}</Text>
            <Pressable onPress={() => setLines((prev) => bumpLine(prev, line.productId, 1))} hitSlop={8}>
              <Plus size={14} color={theme.colors.foreground} />
            </Pressable>
          </View>
        </View>
        {/* Per-line kitchen note, exactly as the waiter screen offers — it
            prints on the kitchen ticket. Drinks never reach the kitchen, so
            they take none. */}
        {!line.skipKitchen && (
          <Input
            value={line.notes ?? ''}
            onChangeText={(text) => setNotesOn(setLines)(line.productId, text)}
            placeholder="Note for kitchen…"
          />
        )}
      </View>
    ));

  return (
    // The whole window on a tablet, so the open orders sit side by side.
    <Screen scrollable refreshing={ordersQuery.isRefetching} onRefresh={refresh} width="full">
      <View style={{ gap: theme.spacing.md }}>
        <ConnectionBanner connected={connected} />
        <FiscalBanner status={fiscal} onRetry={retryFiscal} retrying={retryingFiscal} />
        {/* Only while it blocks the till: the open drawer itself lives on the My Shift tab. */}
        {tillBlocked && !shiftQuery.isLoading ? <ShiftBar /> : null}
        <View style={styles.headerRow}>
          <Text variant="h2">Cashier · {orders.length} open</Text>
          <Button
            size="sm"
            onPress={() => {
              placed.current = null;
              setComposerOpen(true);
            }}
            icon={<Plus size={16} color={theme.colors.primaryForeground} />}
            label="New order"
          />
        </View>

        {orders.length === 0 && !ordersQuery.isLoading ? (
          <EmptyState
            icon={<Receipt size={28} color={theme.colors.mutedForeground} />}
            title="No open orders"
            description="Orders sent by waiters, and every other open order in the restaurant, appear here."
          />
        ) : (
          // One order under another on a phone; in columns on a tablet.
          <Columns minItemWidth={340} gap={theme.spacing.md}>
          {orders.map((order) => (
            <Pressable
              key={order.id}
              onPress={() => openOrder(order)}
              style={[
                styles.row,
                {
                  borderRadius: theme.radius.md,
                  backgroundColor: theme.colors.card,
                  borderColor: order.billPrinted ? tint(theme.colors.success, 0.6) : theme.colors.border,
                },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text variant="bodySemibold" numberOfLines={1}>
                  {orderDestination(order)}
                  {order.customerName ? ` · ${order.customerName}` : ''}
                  {/* The bill is out — the customer is waiting to pay. Short
                      of that, a counter receipt; otherwise the kitchen being
                      done is the cue to reach for it next. */}
                  {order.billPrinted ? (
                    <Text variant="caption" style={{ color: theme.colors.success }}>
                      {'  '}Bill printed
                    </Text>
                  ) : toNumber(order.billPrintCount) > 0 ? (
                    <Text variant="caption" style={{ color: theme.colors.warning }}>
                      {'  '}Receipt printed
                    </Text>
                  ) : order.orderStatus === 'handed_over' ? (
                    <Text variant="caption" style={{ color: theme.colors.success }}>
                      {'  '}Ready to bill
                    </Text>
                  ) : null}
                </Text>
                <Text variant="caption" color="mutedForeground" numberOfLines={1}>
                  {orderLabel(order)} · {order.waiterName ?? 'Unknown'} ·{' '}
                  {order.items?.length ?? 0} items · {orderStatusLabel(order.orderStatus)}
                  {/* Whose paper is out, so a second till knows who to ask. */}
                  {order.billPrinted && order.billPrintedByName ? ` · bill by ${order.billPrintedByName}` : ''}
                </Text>
              </View>
              <Text variant="bodySemibold">{format(toNumber(order.total))}</Text>
            </Pressable>
          ))}
          </Columns>
        )}
      </View>

      {/* ------------------------------------------------- checkout sheet */}
      <Sheet
        open={!!selected}
        onClose={closeOrder}
        title={selected ? (creditMode ? 'Add to credit sales' : orderDestination(selected)) : ''}
        description={
          selected && creditMode
            ? `${orderLabel(selected)} · ${format(creditTotal)} goes on the customer's account. Nothing is collected now — mark it paid from the Credit tab when they pay.`
            : selected
            ? `${orderLabel(selected)} · ${orderStatusLabel(orderDisplayStatus(selected))}${
                toNumber(selected.reprintCount) > 0 ? ` · reprinted ×${toNumber(selected.reprintCount)}` : ''
              }`
            : undefined
        }
        footer={
          selected ? (
            creditMode ? (
              <View style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
                <Button
                  variant="outline"
                  label="Back"
                  onPress={() => setCreditMode(false)}
                  disabled={crediting}
                  icon={<Undo2 size={16} color={theme.colors.foreground} />}
                  style={{ flex: 1 }}
                />
                <Button
                  label="Put on credit"
                  onPress={putOnCredit}
                  loading={crediting}
                  disabled={!creditChoice || tillBlocked}
                  icon={<NotebookPen size={16} color={theme.colors.primaryForeground} />}
                  style={{ flex: 1 }}
                />
              </View>
            ) : editing ? (
              /*
                The cashier chooses whether the change goes to the kitchen.
                Both only save it; the next paper is printed from the buttons
                that come back afterwards.
              */
              <View style={{ flex: 1, gap: theme.spacing.sm }}>
                <Button
                  onPress={() => updateOrder(true)}
                  loading={sendingToKitchen === true}
                  disabled={!hasItemChanges || tillBlocked || saving || printing}
                  icon={<ChefHat size={16} color={theme.colors.primaryForeground} />}
                  label="Send to kitchen & update"
                />
                <Button
                  variant="outline"
                  onPress={() => updateOrder(false)}
                  loading={sendingToKitchen === false}
                  disabled={!hasItemChanges || tillBlocked || saving || printing}
                  icon={<Pencil size={16} color={theme.colors.foreground} />}
                  label="Update order"
                />
                <Button
                  variant="outline"
                  onPress={discardEdits}
                  disabled={saving || printing}
                  icon={<Undo2 size={16} color={theme.colors.foreground} />}
                  label="Discard changes"
                />
              </View>
            ) : (
              /*
                Before the bill: one print button and two tick boxes. Ticked,
                those receipts print and the order stays open; neither, the
                customer's bill prints, which locks the order. After the
                bill: a copy, and then Mark as paid once the money is in.
              */
              <View style={{ flex: 1, gap: theme.spacing.sm }}>
                {billPrinted ? (
                  <Button
                    variant="outline"
                    onPress={reprintBill}
                    loading={printing}
                    disabled={settling || tillBlocked}
                    icon={<Printer size={16} color={theme.colors.foreground} />}
                    label="Reprint bill"
                  />
                ) : (
                  <>
                    <SlipPicker
                      value={slips}
                      onChange={setSlips}
                      disabled={printing || settling || selected.orderStatus === 'draft'}
                    />
                    <Button
                      onPress={printsSlips ? printTickedSlips : printBill}
                      loading={printing}
                      disabled={settling || selected.orderStatus === 'draft' || tillBlocked}
                      icon={<Printer size={16} color={theme.colors.primaryForeground} />}
                      label={printsSlips ? 'Print receipt' : 'Print bill'}
                    />
                  </>
                )}
                {/* Not there until the bill is printed: nothing to pay against before that. */}
                {billPrinted && (
                  <Button
                    onPress={markPaid}
                    loading={settling}
                    disabled={
                      printing ||
                      // Less received than the bill.
                      !plan.body ||
                      // The server rejects this too; disabling here is only so the
                      // cashier is told why before they try.
                      shiftBlocked
                    }
                    icon={<BadgeCheck size={16} color={theme.colors.primaryForeground} />}
                    label={plan.tip > 0 ? `Mark as paid · tip ${format(plan.tip)}` : 'Mark as paid'}
                  />
                )}
                {/*
                  The customer will pay later. Unlike Mark as paid this needs
                  no printed bill — an order can go on credit at any point
                  before it is paid — but it still closes the order, so a
                  cashier without a drawer cannot do it.
                */}
                <Button
                  variant="outline"
                  onPress={() => {
                    setCreditChoice(null);
                    setCreditMode(true);
                  }}
                  disabled={printing || settling || selected.orderStatus === 'draft' || tillBlocked}
                  icon={<NotebookPen size={16} color={theme.colors.foreground} />}
                  label="Add to credit sales"
                />
                <View style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
                  <Button
                    variant="outline"
                    onPress={() => setEditing(true)}
                    disabled={!canEdit || tillBlocked}
                    icon={<Pencil size={16} color={theme.colors.foreground} />}
                    label="Edit items"
                  />
                  <Button
                    variant="outline"
                    onPress={() => setConfirmCancel(true)}
                    disabled={printing || settling || tillBlocked || !mayCancel}
                    icon={<Ban size={16} color={theme.colors.destructive} />}
                    label="Cancel order"
                  />
                </View>
                {billWasPrinted && !mayCancel ? (
                  <Text variant="caption" color="mutedForeground">
                    {billPrinted ? 'The bill' : 'A receipt'} has been printed. Only the owner or a supervisor can cancel
                    this order; otherwise take the payment, or put it on credit.
                  </Text>
                ) : null}
              </View>
            )
          ) : undefined
        }
      >
        {selected && creditMode && (
          <CreditCustomerPicker key={selected.id} order={selected} onChange={setCreditChoice} />
        )}
        {selected && !creditMode && (
          <>
            {/* The bill is out: the order is locked, and only the money is left. */}
            {billPrinted && (
              <View
                style={[
                  styles.notice,
                  { backgroundColor: tint(theme.colors.success, 0.12), borderRadius: theme.radius.md },
                ]}
              >
                <BadgeCheck size={16} color={theme.colors.success} />
                <Text variant="caption" style={{ flex: 1 }}>
                  Bill printed
                  {selected.billPrintedByName ? ` by ${selected.billPrintedByName}` : ''}. It cannot
                  be changed any more. Mark it paid once the money is in.
                </Text>
              </View>
            )}
            {/* A counter receipt is out, and this till changed the lines
                since. The bill itself is worked out afresh. */}
            {receiptOut && billStale && !editing && (
              <View
                style={[
                  styles.notice,
                  { backgroundColor: tint(theme.colors.warning, 0.12), borderRadius: theme.radius.md },
                ]}
              >
                <Printer size={16} color={theme.colors.warning} />
                <Text variant="caption" style={{ flex: 1 }}>
                  Order updated since the counter receipt was printed. Print it again if the
                  customer needs the new amount.
                </Text>
              </View>
            )}
            {receiptOut && !billStale && !editing && (
              <View
                style={[
                  styles.notice,
                  { backgroundColor: theme.colors.muted, borderRadius: theme.radius.md },
                ]}
              >
                <Receipt size={16} color={theme.colors.mutedForeground} />
                <Text variant="caption" style={{ flex: 1 }}>
                  Counter receipt printed. Print the bill when the customer is ready to pay.
                </Text>
              </View>
            )}
            {editing && (
              <View
                style={[
                  styles.notice,
                  { backgroundColor: tint(theme.colors.warning, 0.12), borderRadius: theme.radius.md },
                ]}
              >
                <Pencil size={16} color={theme.colors.warning} />
                <Text variant="caption" style={{ flex: 1 }}>
                  Editing. Use − to strike lines off and pick dishes below to add them. Nothing
                  changes until you save: send the change to the kitchen, or keep it at the
                  counter with "Update order".
                </Text>
              </View>
            )}

            <View style={{ gap: theme.spacing.xs }}>
              {(selected.items ?? []).map((item) => {
                const removing = removals[item.id] ?? 0;
                const left = Math.max(toNumber(item.quantity) - removing, 0);
                return (
                  <View key={item.id} style={styles.itemRow}>
                    <Text
                      variant="body"
                      style={[
                        { flex: 1 },
                        left === 0 ? { textDecorationLine: 'line-through', color: theme.colors.mutedForeground } : null,
                      ]}
                      numberOfLines={2}
                    >
                      {left} × {item.productName}
                      {removing > 0 && left > 0 ? (
                        <Text variant="caption" style={{ color: theme.colors.destructive }}>
                          {'  '}(−{removing})
                        </Text>
                      ) : null}
                      {item.isParcel ? (
                        <Text variant="caption" style={{ color: theme.colors.info }}>
                          {'  '}(parcel)
                        </Text>
                      ) : null}
                      {item.notes ? (
                        <Text variant="caption" style={{ color: theme.colors.warning }}>
                          {'  '}— {item.notes}
                        </Text>
                      ) : null}
                    </Text>
                    {canEdit && (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                        <Pressable
                          onPress={() => removeOne(item)}
                          disabled={left === 0}
                          hitSlop={8}
                          style={{ opacity: left === 0 ? 0.4 : 1 }}
                        >
                          <Minus size={14} color={theme.colors.destructive} />
                        </Pressable>
                        {removing > 0 && (
                          <Pressable onPress={() => restoreOne(item)} hitSlop={8}>
                            <Plus size={14} color={theme.colors.foreground} />
                          </Pressable>
                        )}
                      </View>
                    )}
                    <Text variant="body" style={{ minWidth: 64, textAlign: 'right' }}>
                      {format(toNumber(item.unitPrice) * left)}
                    </Text>
                  </View>
                );
              })}

              {additions.length > 0 && (
                <View style={[styles.totals, { borderColor: theme.colors.border, gap: theme.spacing.sm }]}>
                  <Text variant="caption" color="mutedForeground" style={{ textTransform: 'uppercase' }}>
                    Adding
                  </Text>
                  {renderCartLines(additions, setAdditions)}
                </View>
              )}
            </View>

            <View style={[styles.totals, { borderColor: theme.colors.border }]}>
              <View style={styles.itemRow}>
                <Text variant="caption" color="mutedForeground">Subtotal</Text>
                <Text variant="body">{format(previewSubtotal)}</Text>
              </View>
              {discountPreview > 0 && (
                <View style={styles.itemRow}>
                  <Text variant="caption" style={{ color: theme.colors.destructive }}>Discount</Text>
                  <Text variant="body" style={{ color: theme.colors.destructive }}>
                    -{format(discountPreview)}
                  </Text>
                </View>
              )}
              {isDelivery && chargePreview > 0 && (
                <View style={styles.itemRow}>
                  <Text variant="caption" color="mutedForeground">Delivery charges</Text>
                  <Text variant="body">{format(chargePreview)}</Text>
                </View>
              )}
              {fiscal.enabled ? (
                <FiscalTotals status={fiscal} method={paymentMethod} bill={taxableBill} format={format} />
              ) : (
                <View style={styles.itemRow}>
                  <Text variant="bodySemibold">Total</Text>
                  <Text variant="bodySemibold">{format(billTotal)}</Text>
                </View>
              )}
            </View>

            {/* Cash unless the customer says otherwise. Where the restaurant
                reports to PRA the tax above follows it, and once the bill is
                printed it has to be paid that way. */}
            {selected.orderStatus !== 'draft' && (
              <View style={{ gap: theme.spacing.sm }}>
                <Text variant="caption">{billPrinted ? 'Paid by' : 'Customer is paying by'}</Text>
                <PaymentMethodPicker
                  value={paymentMethod}
                  onChange={choosePaymentMethod}
                  disabled={printing || settling || saving}
                  allowed={payableBy}
                />
                {payableBy ? (
                  <Text variant="caption" color="mutedForeground">
                    The bill was printed for {paymentMethodLabel(printedFor).toLowerCase()}, so it is paid that way.
                  </Text>
                ) : null}
              </View>
            )}

            {/* The figures of a printed bill stand: the boxes show them, and no more. */}
            <Input
              label="Discount"
              value={discountText}
              onChangeText={setDiscountText}
              placeholder="250 or 25%"
              autoCapitalize="none"
              editable={selected.orderStatus !== 'draft' && !billPrinted}
              hint={
                billPrinted
                  ? undefined
                  : 'Type 250 for a flat amount off, or 25% for a quarter off. The next receipt or bill applies whatever is in the boxes.'
              }
            />

            {isDelivery && (
              <Input
                label="Delivery charge"
                value={deliveryChargeText}
                onChangeText={setDeliveryChargeText}
                placeholder={String(DEFAULT_DELIVERY_CHARGE)}
                keyboardType="decimal-pad"
                editable={!billPrinted}
                hint={billPrinted ? undefined : 'Added on top of the discounted order. Clear it for a free delivery.'}
              />
            )}

            {editing && (
              <View style={{ gap: theme.spacing.sm }}>
                <Text variant="caption" color="mutedForeground" style={{ textTransform: 'uppercase' }}>
                  Add dishes
                </Text>
                {renderMenu((product) => setAdditions((prev) => lineFor(prev, product)))}
              </View>
            )}

            {/*
              The owner records tips for this method: ask what was received,
              now that the bill is out and the money is being taken. Blank
              means exactly the bill.
            */}
            {billPrinted && takesTip && (
              <AmountReceived
                key={selected.id}
                total={payable}
                method={paymentMethod as TipMethod}
                value={receivedText}
                onChange={setReceivedText}
                money={format}
              />
            )}

            {selected.orderStatus === 'draft' && (
              <Text variant="caption" color="mutedForeground">
                This is still a draft. A waiter must send it to the kitchen first.
              </Text>
            )}
            {!billPrinted && selected.orderStatus !== 'draft' && !editing && (
              <Text variant="caption" color="mutedForeground">
                {printsSlips
                  ? 'Print receipt prints the ticked receipts. The order stays open and can still be changed.'
                  : 'After the bill is printed the order cannot be changed. Then mark it paid once the money is in.'}
                {!hasPrinter ? ' No printer is paired, so nothing comes out on paper.' : ''}
              </Text>
            )}
            {billPrinted && selected.tableName ? (
              <Text variant="caption" color="mutedForeground">
                Marking it paid frees {selected.tableName} for the next customer.
              </Text>
            ) : null}
            {tillBlocked ? (
              <Text variant="caption" style={{ color: theme.colors.warning }}>
                Open your shift first — printing, editing, cancelling and taking payment are
                all counted against your drawer.
              </Text>
            ) : shiftBlocked ? (
              <Text variant="caption" style={{ color: theme.colors.warning }}>
                Open your shift on the My Shift tab first — payments have to be counted
                against a drawer.
              </Text>
            ) : null}
            {selected.orderStatus !== 'draft' && !editing ? (
              <Text variant="caption" color="mutedForeground">
                Credit sales leave the till unpaid — collect them later from the Credit tab.
              </Text>
            ) : null}
          </>
        )}
      </Sheet>

      {/* ------------------------------------------------- composer sheet */}
      <Sheet
        open={composerOpen}
        onClose={() => setComposerOpen(false)}
        // A menu to pick from: the wide dialog on a tablet, for more dishes per row.
        size="lg"
        title={`New ${orderType} order`}
        onDismissed={openPlaced}
        footer={
          <View style={{ flex: 1, gap: theme.spacing.sm }}>
            {/*
              Only places the order. Its receipts and its bill are printed
              afterwards, from the order as it opens.
            */}
            <Button
              onPress={() => createOrder(false)}
              loading={creating}
              disabled={!cart.length || tillBlocked}
              icon={<ChefHat size={16} color={theme.colors.primaryForeground} />}
              label={cart.length > 0 && !cartNeedsKitchen ? 'Place order' : 'Send order to kitchen'}
            />
            <Button
              variant="outline"
              onPress={() => createOrder(true)}
              disabled={creating || !cart.length || tillBlocked}
              label="Save as draft"
            />
            {tillBlocked ? (
              <Text variant="caption" style={{ color: theme.colors.warning }}>
                Open your shift first — new orders are counted against your drawer.
              </Text>
            ) : cart.length > 0 ? (
              <Text variant="caption" color="mutedForeground">
                {cartNeedsKitchen
                  ? 'The order goes to the kitchen and nothing prints yet. It then opens to print its receipt or its bill.'
                  : 'Drinks only — nothing goes to the kitchen. The order opens to print its receipt or its bill.'}
              </Text>
            ) : null}
          </View>
        }
      >
        <View style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
          {(['takeaway', 'delivery'] as const).map((type) => (
            <Pressable key={type} onPress={() => setOrderType(type)} style={pill(orderType === type)}>
              <Text variant="caption" style={{ textTransform: 'capitalize' }}>{type}</Text>
            </Pressable>
          ))}
        </View>

        <View style={{ gap: theme.spacing.sm }}>
          {/* The directory, above the fields, as the cashier types into any of them. */}
          <CustomerSuggestions
            visible={customerField !== null}
            query={
              customerField === 'name'
                ? customerName
                : customerField === 'phone'
                  ? customerPhone
                  : customerField === 'address'
                    ? deliveryAddress
                    : ''
            }
            onSelect={(customer) => {
              setCustomerName(customer.name);
              setCustomerPhone(customer.phone);
              if (customer.address) setDeliveryAddress(customer.address);
              setCustomerField(null);
            }}
          />
          <Input
            value={customerName}
            onChangeText={setCustomerName}
            placeholder="Customer name"
            onFocus={() => setCustomerField('name')}
            onBlur={() => blurCustomerField('name')}
            autoComplete="off"
          />
          <Input
            value={customerPhone}
            onChangeText={setCustomerPhone}
            placeholder="Phone"
            keyboardType="phone-pad"
            onFocus={() => setCustomerField('phone')}
            onBlur={() => blurCustomerField('phone')}
            autoComplete="off"
          />
          {orderType === 'delivery' && (
            <Input
              value={deliveryAddress}
              onChangeText={setDeliveryAddress}
              placeholder="Delivery address (required)"
              onFocus={() => setCustomerField('address')}
              onBlur={() => blurCustomerField('address')}
              autoComplete="off"
            />
          )}
          {/* The receipt or bill prints as the order is sent, so its figures are set here. */}
          <View style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
            <Input
              containerStyle={{ flex: 1 }}
              label="Discount"
              value={composerDiscount}
              onChangeText={setComposerDiscount}
              placeholder="250 or 25%"
              autoCapitalize="none"
            />
            {orderType === 'delivery' && (
              <Input
                containerStyle={{ flex: 1 }}
                label="Delivery charge"
                value={composerCharge}
                onChangeText={setComposerCharge}
                placeholder={String(DEFAULT_DELIVERY_CHARGE)}
                keyboardType="decimal-pad"
              />
            )}
          </View>
        </View>

        {renderMenu((product) => setCart((prev) => lineFor(prev, product)))}

        {cart.length > 0 && (
          <View style={[styles.totals, { borderColor: theme.colors.border, gap: theme.spacing.sm }]}>
            {renderCartLines(cart, setCart)}
            <View style={styles.itemRow}>
              <Text variant="caption" color="mutedForeground">Subtotal</Text>
              <Text variant="body">{format(cartSubtotal)}</Text>
            </View>
            {cartDiscount > 0 && (
              <View style={styles.itemRow}>
                <Text variant="caption" style={{ color: theme.colors.destructive }}>Discount</Text>
                <Text variant="body" style={{ color: theme.colors.destructive }}>-{format(cartDiscount)}</Text>
              </View>
            )}
            {orderType === 'delivery' && cartCharge > 0 && (
              <View style={styles.itemRow}>
                <Text variant="caption" color="mutedForeground">Delivery charges</Text>
                <Text variant="body">{format(cartCharge)}</Text>
              </View>
            )}
            {fiscal.enabled ? (
              <FiscalTotals status={fiscal} method={composerMethod} bill={cartBill} format={format} />
            ) : (
              <View style={styles.itemRow}>
                <Text variant="bodySemibold">Total</Text>
                <Text variant="bodySemibold">{format(cartTotal)}</Text>
              </View>
            )}
            {/* Cash unless the customer says otherwise. */}
            <Text variant="caption">Customer is paying by</Text>
            <PaymentMethodPicker value={composerMethod} onChange={setComposerMethod} disabled={creating} />
          </View>
        )}
      </Sheet>
      <ConfirmDialog
        open={confirmCancel}
        title="Cancel this order?"
        description={
          selected?.fiscal
            ? 'Its bill was reported to PRA, so its PRA invoice is cancelled too. The kitchen keeps any food already made, and the table is freed.'
            : 'The kitchen keeps any food already made, and the table is freed.'
        }
        confirmLabel="Cancel order"
        declineLabel="Keep"
        onConfirm={async () => {
          setConfirmCancel(false);
          await cancel();
        }}
        onDecline={() => setConfirmCancel(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    borderWidth: 1, padding: 14,
  },
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  totals: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 12, gap: 4 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10 },
  pill: { flex: 1, borderWidth: 1, paddingVertical: 10, alignItems: 'center' },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  categoryRow: { flexDirection: 'row', gap: 8 },
  categoryPill: { borderWidth: 1, paddingHorizontal: 12, paddingVertical: 6 },
  productGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  productCard: { width: '48%', borderWidth: 1, padding: 12, gap: 4 },
});
