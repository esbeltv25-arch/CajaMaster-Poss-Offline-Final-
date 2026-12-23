export type CurrencyCode = "CUP" | "USD" | "EUR" | "MLC";

export interface ExchangeRates {
  CUP: number; // base: 1
  USD: number; // e.g. 350
  EUR: number; // e.g. 370
  MLC: number; // e.g. 300
}

export type Product = {
  id: string;
  name: string;
  category: string;
  emoji: string; // fallback icon
  image?: string; // base64 / data URL captured with camera or uploaded
  color: string; // tile accent color
  stock: number;
  price: number; // base price in CUP
  cost: number; // base purchase cost in CUP (for IPV and margin)
  unit: string; // U/M (e.g., "u", "kg", "L", "pq")
  active: boolean;
  lowStockAlert: number;
  barcode?: string;
  createdAt: number;
};

export type SaleItem = {
  productId: string;
  name: string;
  emoji?: string;
  image?: string;
  unit: string;
  qty: number;
  price: number; // in CUP
  cost: number; // in CUP
};

export type PaymentMethod =
  | "cash"
  | "transfermovil"
  | "enzona"
  | "transfer"
  | "mixed";

export type PaymentStatus = "COMPLETADO" | "PENDIENTE" | "FALLIDO" | "CANCELADO";

export type GatewayPayload = {
  provider: "transfermovil" | "enzona" | "manual" | "mixed";
  transactionId?: string;
  deepLinkUrl?: string;
  ussdCode?: string;
  qrCodeData?: string;
  phone?: string;
  accountNumber?: string;
  concept?: string;
  initiatedAt?: number;
  confirmedAt?: number;
  rawResponse?: Record<string, unknown>;
};

export type Sale = {
  id: string;
  ticketNumber: number;
  ts: number;
  items: SaleItem[];
  subtotal: number;
  discount: number;
  total: number; // in CUP
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus; // Standard state: COMPLETADO | PENDIENTE | FALLIDO | CANCELADO
  estado_pago?: PaymentStatus; // Spanish alias matching backend/business requirements
  gatewayReference?: string;
  gatewayPayload?: GatewayPayload;
  syncStatus?: "synced" | "pending_sync";
  cashPaid?: number;
  change?: number;
  currency: CurrencyCode;
  /** CUP per 1 unit of `currency` at the time of the sale (1 for CUP). */
  /** Usuario (vendedor) que registró la venta, si hay usuarios configurados. */
  sellerId?: string;
  sellerName?: string;
  exchangeRate?: number;
  notes?: string;
  /** Annulment (the sale is never deleted: it stays as CANCELADO with who, when and why). */
  annulledAt?: number;
  annulledBy?: string;
  annulReason?: string;
  /** When a PENDIENTE sale was marked paid (a delivery collected later). */
  paidAt?: number;
  /** CUP given back to the customer from the drawer when annulling a sale of an earlier shift. */
  refundedCash?: number;
  /** Home-delivery order this sale comes from (created when the order is marked «Entregado»). */
  deliveryOrderId?: string;
};

export type MovementType =
  | "ENTRY"          // Entrada / Reabastecimiento / Compra (+)
  | "SALE"           // Salida por Venta / Ticket (-)
  | "LOSS"           // Salida por Merma / Rotura / Pérdida (-)
  | "ADJUST"         // Ajuste manual de stock (+/-)
  | "INITIAL"        // Stock inicial por alta de producto (+)
  | "PHYSICAL_COUNT" // Ajuste por Arqueo / Cierre Z (+/-)
  | "RETURN";        // Devolución / Reingreso (+)

export type Movement = {
  id: string;
  ts: number;
  productId: string;
  productName?: string;
  productEmoji?: string;
  productCategory?: string;
  productUnit?: string;
  type: MovementType;
  qty: number; // positive quantity moved
  previousStock?: number;
  resultingStock?: number;
  unitCost: number;
  totalCost?: number;
  notes?: string;
  reason?: string;
  user?: string; // e.g. "Cajero", "Administrador", "Sistema POS", "Cierre Z"
  saleId?: string;
  ticketNumber?: number;
  /** Entries (ENTRY / INITIAL): expiry date of this batch, «YYYY-MM-DD». */
  expiryDate?: string;
  /** Entries: supplier lot / batch number. */
  lot?: string;
  /** LOSS written off as expired: id of the entry (batch) it closes. */
  lotRef?: string;
  /** SALE received from the Caja Central whose stock decrease has not arrived yet (utils/syncKardex). */
  syncPending?: boolean;
};

export type PhysicalCountItem = {
  productId: string;
  name: string;
  unit: string;
  systemStock: number;
  physicalStock: number;
  discrepancy: number; // physicalStock - systemStock
  cost: number;
  price: number;
};

/** Efectivo esperado y contado de una moneda en el cierre. Importes en esa moneda. */
export type CashCurrencyCount = {
  currency: CurrencyCode;
  expected: number;
  counted: number;
  difference: number; // counted - expected (en la moneda)
  rate: number; // CUP por unidad usada para convertir (tasa media de las ventas del día)
};

export type ClosingAnnulment = {
  ticketNumber: number;
  saleTs: number;
  total: number;
  annulledAt: number;
  annulledBy?: string;
  reason?: string;
  /** CUP given back from the drawer (only for sales of an earlier shift). */
  refunded?: number;
};

export type DailyClosing = {
  id: string;
  date: string; // YYYY-MM-DD
  closedAt: number;
  openingCash: number; // Fondo de caja inicial
  cashSales: number; // Ventas en efectivo
  /** Gastos pagados con dinero de la caja durante el turno (CUP) */
  cashExpenses?: number;
  /** Inicio del turno que cubre este cierre (el cierre anterior de ese día, o las 00:00) */
  periodStart?: number;
  /** Dinero devuelto de la caja al anular ventas de turnos anteriores (CUP) */
  cashRefunds?: number;
  /** Ventas anuladas durante el turno (de este turno o de turnos anteriores) */
  annulments?: ClosingAnnulment[];
  transferSales: number; // Ventas por transferencia
  /** Cash sales not collected yet (delivery orders handed over unpaid): in the total, not in the drawer. */
  pendingCashSales?: number;
  /** Cash of delivery orders of earlier shifts collected in this one: it is in the drawer now. */
  lateCashCollections?: number;
  totalSales: number;
  totalTickets: number;
  expectedCash?: number; // Efectivo Esperado (Teórico) = openingCash + cashSales
  countedCash: number; // Efectivo real contado (Físico)
  cashDiscrepancy: number; // Descuadre / Diferencia = countedCash - expectedCash
  inventoryUnitsCounted: number;
  inventoryTotalCost: number;
  inventoryTotalValue: number;
  counts: PhysicalCountItem[];
  billCounts?: Record<number, number>; // Desglose por denominación (ej. 20000, 10000, 5000...)
  /** Arqueo separado por moneda (solo si hubo cobros en efectivo en divisas). */
  cashByCurrency?: CashCurrencyCount[];
  notes?: string;
  cashier?: string;
  /** Movimiento del inventario en el turno (había, entradas, vendido, mermas, ajustes, queda). */
  inventoryFlow?: InventoryFlowItem[];
};

export type InventoryFlowItem = {
  productId: string;
  name: string;
  unit: string;
  inicial: number;
  entradas: number;
  vendido: number;
  mermas: number;
  ajustes: number;
  final: number;
  /** Conteo físico, si se contó ese producto en el cierre */
  contado?: number;
  /** true si tuvo entradas, ventas, mermas o ajustes en el turno */
  moved: boolean;
};

export type Category = {
  id: string;
  name: string;
  color: string;
  icon: string;
};

export interface BusinessTaxonomy {
  accountsLabel: string; // e.g. "Mesas", "Comandas", "Cuentas", "Pedidos", "Mostrador", "Habitaciones"
  accountSingular: string; // e.g. "Mesa", "Comanda", "Cuenta", "Pedido", "Habitación"
  productsLabel: string; // e.g. "Productos", "Artículos", "Platos", "Servicios", "Mercancía"
  productSingular: string; // e.g. "Producto", "Artículo", "Plato", "Servicio"
  checkoutActionLabel: string; // e.g. "Cobrar", "Facturar", "Liquidar", "Cerrar Cuenta", "Finalizar Venta"
  ticketDocumentLabel: string; // e.g. "Ticket", "Factura", "Comprobante", "Boleta", "Recibo"
  cashierRoleLabel: string; // e.g. "Vendedor", "Camarero", "Dependiente", "Mesero", "Cajero"
  inventorySectionLabel: string; // e.g. "Stock", "Almacén", "Inventario", "Existencias"
}

export type BusinessInfo = {
  name: string;
  owner: string;
  taxId?: string; // NIT / RUC / Licencia comercial / NIF / CIF
  /** Fiscal bank account (cuenta bancaria fiscal), printed on invoices. */
  bankAccount?: string;
  /** Licence / authorization number (licencia comercial, autorización de TCP o MIPYME). */
  licenseNumber?: string;
  /** Expiry date of the licence/permit (YYYY-MM-DD) for the renewal reminder. */
  licenseExpiry?: string;
  address: string;
  phone: string;
  email?: string;
  website?: string;
  headerSubtitle?: string; // Slogan / Subtítulo
  footerMessage: string;
  returnPolicy?: string; // Política de devoluciones / Garantía
  wifiInfo?: string; // Información de Wi-Fi del local para el cliente
  defaultTaxRate?: number; // % de impuesto opcional
  taxLabel?: string; // e.g. "IVA", "Tax", "Impuesto", "IGV"
  defaultTipRate?: number; // % de propina opcional
  tipLabel?: string; // e.g. "Propina", "Servicio", "Tip"
  businessType?: "gastronomia" | "retail" | "servicios" | "general";
  taxonomy?: Partial<BusinessTaxonomy>;
};

export type ConnectivityMode = "offline" | "online";

export type DeviceRole = "primary" | "secondary";
export type SyncConnectionMode = "local" | "cloud";
export type SyncConnectionStatus = "connected" | "connecting" | "disconnected" | "error";

export interface ConnectedDevice {
  deviceId: string;
  deviceName: string;
  role: DeviceRole;
  mode: SyncConnectionMode;
  joinedAt: number;
  lastPing: number;
  ip?: string;
  isSelf?: boolean;
}

export interface SyncConfig {
  enabled: boolean;
  role: DeviceRole;
  connectionMode: SyncConnectionMode;
  roomKey: string;
  deviceName: string;
  serverHost?: string; // Custom IP or host for local Wi-Fi e.g. "192.168.1.50:3000"
  autoSyncOnChanges: boolean;
}

export type SyncEventType =
  | "account:update"
  | "account:delete"
  | "sale:new"
  | "stock:update"
  | "product:update"
  | "category:update"
  | "state:snapshot"
  | "state:request";

export interface SyncNetworkEvent {
  type: SyncEventType;
  roomKey: string;
  senderId: string;
  senderName: string;
  senderRole: DeviceRole;
  timestamp: number;
  payload: any;
}

export type OpenAccount = {
  id: string;
  name: string; // e.g. "Cuenta Principal", "Mesa 1", "Barra", "Para Llevar"
  items: SaleItem[];
  discount: number;
  customerName?: string;
  createdAt: number;
  notes?: string;
};

export type PrinterConnectionType = "bluetooth" | "wifi" | "usb" | "ethernet" | "system";
export type PrinterPaperWidth = "58mm" | "80mm";

export interface PrinterDevice {
  id: string;
  name: string;
  connectionType: PrinterConnectionType;
  paperWidth: PrinterPaperWidth;
  ipAddress?: string;
  port?: number;
  bluetoothServiceUuid?: string;
  /** Bluetooth MAC address (classic) or BLE device id of the printer. */
  bluetoothAddress?: string;
  /** "classic" = Bluetooth SPP (most portable printers), "ble" = Bluetooth Low Energy. */
  bluetoothMode?: "classic" | "ble";
  /** "cp850" prints accents and ñ (default); "ascii" removes them for printers that show strange symbols. */
  charset?: "cp850" | "ascii";
  usbVendorId?: number;
  usbProductId?: number;
  autoCut?: boolean;
  openCashDrawer?: boolean;
  isDefault?: boolean;
  createdAt: number;
}

export interface PrinterSettings {
  defaultPrinterId: string | null;
  printers: PrinterDevice[];
  autoOpenSelectorIfNoDefault: boolean;
  autoPrintOnFinishSale: boolean;
  headerGraphicOrEmoji: boolean;
  lineFeedCount: number;
}

export type DeliveryStatus =
  | "NUEVO"
  | "PREPARACION"
  | "LISTO"
  | "EN_RUTA"
  | "ENTREGADO"
  | "CANCELADO";

export type VehicleType =
  | "MOTORCYCLE"
  | "BICYCLE"
  | "CAR"
  | "ELECTRIC_SCOOTER"
  | "WALK";

export type DriverStatus = "AVAILABLE" | "ON_ROUTE" | "OFF_DUTY";

export type DeliveryAssignmentType = "DRIVER" | "AGENCY" | "UNASSIGNED";

export interface DeliveryOrderItem {
  productId?: string;
  name: string;
  emoji?: string;
  qty: number;
  price: number; // in CUP
  unit?: string;
  notes?: string;
}

export interface DeliveryOrder {
  id: string;
  orderNumber: number;
  createdAt: number;
  updatedAt: number;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  customerLocationUrl?: string;
  notes?: string;
  status: DeliveryStatus;
  items: DeliveryOrderItem[];
  itemsSubtotal: number; // in CUP
  deliveryFee: number; // in CUP
  tip?: number; // in CUP
  total: number; // in CUP
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  assignmentType: DeliveryAssignmentType;
  driverId?: string;
  driverName?: string;
  agencyId?: string;
  agencyName?: string;
  trackingCode?: string;
  estimatedMinutes?: number;
  dispatchedAt?: number;
  deliveredAt?: number;
  source: "WHATSAPP" | "MANUAL" | "ONLINE_WEB" | "PHONE";
  whatsappRawText?: string;
  linkedSaleId?: string;
}

export interface DeliveryDriver {
  id: string;
  name: string;
  phone: string;
  identityNumber: string;
  vehicleType: VehicleType;
  licensePlate?: string;
  status: DriverStatus;
  activeDeliveriesCount: number;
  totalCompletedDeliveries: number;
  totalFeesEarned: number;
  totalTipsEarned: number;
  avatarEmoji?: string;
  createdAt: number;
  notes?: string;
}

export interface DeliveryAgency {
  id: string;
  name: string;
  phone: string;
  email?: string;
  baseFee: number;
  contactPerson?: string;
  websiteOrApp?: string;
  /** @deprecated old demo field, no longer used */
  webhookUrl?: string;
  /** @deprecated old demo field, no longer used */
  apiKey?: string;
  notes?: string;
  /** Preset taken from public internet data: what to check before using it (shown as «Sin verificar»). */
  verifyNote?: string;
  active: boolean;
  totalOrdersDispatched: number;
  createdAt: number;
}

/** Business expense (for the Registro de Ingresos y Gastos). Amounts in CUP. */
export type ExpenseCategoryId =
  | "mercancia"
  | "materias_primas"
  | "combustible"
  | "electricidad_agua_gas"
  | "arrendamiento"
  | "salarios"
  | "transporte"
  | "reparaciones"
  | "comunicaciones"
  | "tributos"
  | "seguridad_social"
  | "otros";

export type Expense = {
  id: string;
  /** YYYY-MM-DD (local day the expense belongs to) */
  date: string;
  createdAt: number;
  updatedAt?: number;
  category: ExpenseCategoryId;
  description: string;
  /** Amount in CUP */
  amount: number;
  /** Original currency and amount when it was paid in foreign currency */
  currency?: CurrencyCode;
  originalAmount?: number;
  paymentMethod: "cash" | "transfer";
  /** Paid with money taken from the till */
  fromCashDrawer?: boolean;
  /** Has a receipt / invoice (needed to justify it) */
  hasReceipt?: boolean;
  /** Photo of the invoice/receipt (JPEG data URL, ~100–150 KB). Only on this device: not synced, but in backups. */
  receiptImage?: string;
  supplier?: string;
  user?: string;
};

/** Tax lines used to ESTIMATE the month's taxes in the RIG (editable by the user). */
export type RigTaxBase = "ingresos" | "utilidad" | "salarios";

export type RigTaxLine = {
  id: string;
  label: string;
  percent: number;
  /** ingresos = monthly sales; utilidad = sales − expenses; salarios = wages paid (expense concept «Salarios») */
  base: RigTaxBase;
  enabled: boolean;
  /** Monthly amount exempt, subtracted from the base (e.g. simplified regime minimum). */
  exemptMonthly?: number;
};

export type RigProfile = "tcp_general" | "tcp_simplificado" | "mipyme" | "personalizado";

export type RigSettings = {
  profile?: RigProfile;
  /** Count stock purchases (Stock → Entrada with cost) as «mercancía» expenses */
  includeStockPurchases: boolean;
  taxes: RigTaxLine[];
  /** NIT / identification shown on the RIG PDF */
  taxpayerId?: string;
  taxpayerName?: string;
};

export type AppState = {
  business: BusinessInfo;
  categories: Category[];
  products: Product[];
  sales: Sale[];
  movements: Movement[];
  closings: DailyClosing[];
  rates: ExchangeRates;
  selectedCurrency: CurrencyCode;
  connectivityMode: ConnectivityMode;
  ticketSequence: number;
  openAccounts?: OpenAccount[];
  activeAccountId?: string;
  deliveries?: DeliveryOrder[];
  drivers?: DeliveryDriver[];
  deliveryAgencies?: DeliveryAgency[];
  /** Version of the preset agencies already offered (so a deleted preset is not added again). */
  agencyPresetsVersion?: number;
  deliverySequence?: number;
  expenses?: Expense[];
  rigSettings?: RigSettings;
};
