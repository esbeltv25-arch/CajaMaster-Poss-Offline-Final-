import { useEffect, useState, useCallback } from "react";
import { paymentMethodLabel } from "./utils/paymentMethod";
import { readStoredState, saveState, onStorageError, clearStoredState } from "./services/stateStorage";
import type {
  AppState,
  Category,
  Product,
  Sale,
  SaleItem,
  Movement,
  MovementType,
  DailyClosing,
  CurrencyCode,
  ExchangeRates,
  ConnectivityMode,
  BusinessInfo,
  BusinessTaxonomy,
  OpenAccount,
  PaymentMethod,
  PaymentStatus,
  GatewayPayload,
  DeliveryOrder,
  DeliveryDriver,
  DeliveryAgency,
  DeliveryStatus,
  DriverStatus,
  DeliveryOrderItem,
  Expense,
  RigSettings,
  RigProfile,
  RigTaxLine,
} from "./types";
import { DEFAULT_RATES, roundCurrency } from "./utils/currency";
import { checkAndNotifyStockBreaches } from "./utils/notifications";
import { linkMergedSales, settlePendingSales } from "./utils/syncKardex";
import { syncService } from "./services/multiDeviceSync";
import { getSession, currentUserName } from "./services/userSession";
import { saveToInternalOrDownload } from "./utils/fileStorage";
import { buildBackupPayload, recordBackupInHistory } from "./utils/backupEngine";
import { logAudit, auditDay } from "./services/auditLog";
import { saleCashPart, saleFromEarlierShift } from "./utils/annulments";


export const BUSINESS_PROFILE_STORAGE_KEY = "cajamaster_business_profile_v1";

export const DEFAULT_TAXONOMY: BusinessTaxonomy = {
  accountsLabel: "Mesas / Cuentas",
  accountSingular: "Mesa",
  productsLabel: "Productos",
  productSingular: "Producto",
  checkoutActionLabel: "Cobrar",
  ticketDocumentLabel: "Ticket de Venta",
  cashierRoleLabel: "Vendedor / Cajero",
  inventorySectionLabel: "Stock / Almacén",
};

export const SECTOR_TAXONOMIES: Record<"gastronomia" | "retail" | "servicios" | "general", BusinessTaxonomy> = {
  gastronomia: {
    accountsLabel: "Mesas / Comandas",
    accountSingular: "Mesa",
    productsLabel: "Platos & Bebidas",
    productSingular: "Plato",
    checkoutActionLabel: "Cobrar Comanda",
    ticketDocumentLabel: "Ticket de Consumo",
    cashierRoleLabel: "Camarero / Mesero",
    inventorySectionLabel: "Despensa & Stock",
  },
  retail: {
    accountsLabel: "Mostrador / Carritos",
    accountSingular: "Carrito",
    productsLabel: "Artículos / Catálogo",
    productSingular: "Artículo",
    checkoutActionLabel: "Cobrar Venta",
    ticketDocumentLabel: "Comprobante de Venta",
    cashierRoleLabel: "Dependiente / Cajero",
    inventorySectionLabel: "Almacén & Existencias",
  },
  servicios: {
    accountsLabel: "Clientes / Órdenes",
    accountSingular: "Cliente",
    productsLabel: "Servicios & Tarifas",
    productSingular: "Servicio",
    checkoutActionLabel: "Facturar Servicio",
    ticketDocumentLabel: "Recibo de Servicio",
    cashierRoleLabel: "Especialista / Agente",
    inventorySectionLabel: "Repuestos & Materiales",
  },
  general: DEFAULT_TAXONOMY,
};

export const DEFAULT_BUSINESS_INFO: BusinessInfo = {
  name: "Mi Comercio POS",
  owner: "Administración",
  taxId: "",
  address: "Calle Principal #123",
  phone: "+53 50000000",
  email: "",
  website: "",
  headerSubtitle: "Punto de Venta & Facturación",
  footerMessage: "¡Gracias por su compra! Vuelva pronto.",
  returnPolicy: "Conserve su ticket para devoluciones o garantías.",
  wifiInfo: "",
  defaultTaxRate: 0,
  taxLabel: "Impuesto (IVA)",
  defaultTipRate: 0,
  tipLabel: "Propina / Servicio",
  businessType: "general",
  taxonomy: DEFAULT_TAXONOMY,
};

export const DEFAULT_CATEGORIES: Category[] = [
  { id: "cat_general", name: "General", color: "#0E3A2F", icon: "📦" },
  { id: "cat_alimentos", name: "Alimentos", color: "#D4A24E", icon: "🍔" },
  { id: "cat_bebidas", name: "Bebidas", color: "#3498DB", icon: "🥤" },
  { id: "cat_servicios", name: "Servicios", color: "#8E44AD", icon: "⚡" },
];

export const TEMPLATE_PRESETS: Record<
  "gastronomia" | "retail" | "servicios" | "clean",
  { label: string; description: string; icon: string; categories: Category[]; defaultUnit: string; taxonomy: BusinessTaxonomy }
> = {
  gastronomia: {
    label: "Gastronomía (Restaurantes, Bares, Cafeterías)",
    description: "Configurado para bebidas, porciones, platos, raciones y cuentas por mesa",
    icon: "🍽️",
    defaultUnit: "porción",
    taxonomy: SECTOR_TAXONOMIES.gastronomia,
    categories: [
      { id: "cat_cafe", name: "Cafetería", color: "#6B3F1D", icon: "☕" },
      { id: "cat_bebidas", name: "Bebidas", color: "#3498DB", icon: "🥤" },
      { id: "cat_platos", name: "Platos Fuertes", color: "#D4A24E", icon: "🍽️" },
      { id: "cat_entrantes", name: "Entrantes & Tapas", color: "#E67E22", icon: "🥪" },
      { id: "cat_postres", name: "Postres", color: "#E84393", icon: "🍰" },
      { id: "cat_cocteles", name: "Coctelería & Bar", color: "#F1C40F", icon: "🍹" },
    ],
  },
  retail: {
    label: "Comercio Minorista / Retail (Minisuper, Tiendas)",
    description: "Optimizado para lectura de código de barras, unidades físicas y control de stock",
    icon: "🛒",
    defaultUnit: "u",
    taxonomy: SECTOR_TAXONOMIES.retail,
    categories: [
      { id: "cat_abarrotes", name: "Abarrotes", color: "#0E3A2F", icon: "🥫" },
      { id: "cat_lacteos", name: "Lácteos & Embutidos", color: "#D4A24E", icon: "🧀" },
      { id: "cat_snacks", name: "Snacks & Dulces", color: "#E67E22", icon: "🍪" },
      { id: "cat_bebidas_r", name: "Bebidas & Jugos", color: "#3498DB", icon: "🧃" },
      { id: "cat_aseo", name: "Aseo & Limpieza", color: "#16A085", icon: "🧼" },
      { id: "cat_ropa", name: "Ropa & Accesorios", color: "#8E44AD", icon: "👕" },
      { id: "cat_ferreteria", name: "Ferretería & Hogar", color: "#5D4037", icon: "🔧" },
    ],
  },
  servicios: {
    label: "Servicios Profesionales & Talleres",
    description: "Tarifas por hora, servicios, mano de obra y repuestos",
    icon: "💼",
    defaultUnit: "servicio",
    taxonomy: SECTOR_TAXONOMIES.servicios,
    categories: [
      { id: "cat_servicios_gen", name: "Servicios Básicos", color: "#0E3A2F", icon: "💼" },
      { id: "cat_mano_obra", name: "Mano de Obra", color: "#D4A24E", icon: "🛠️" },
      { id: "cat_mantenimiento", name: "Mantenimiento", color: "#E67E22", icon: "⚡" },
      { id: "cat_repuestos", name: "Repuestos & Piezas", color: "#3498DB", icon: "🔩" },
      { id: "cat_asesoria", name: "Consultoría / Hora", color: "#8E44AD", icon: "📋" },
    ],
  },
  clean: {
    label: "Lienzo en Blanco (100% Personalizado)",
    description: "Comienza desde cero con categorías generales para configurar a tu medida",
    icon: "✨",
    defaultUnit: "u",
    taxonomy: DEFAULT_TAXONOMY,
    categories: [
      { id: "cat_general", name: "General", color: "#0E3A2F", icon: "📦" },
    ],
  },
};

export const DEFAULT_DRIVERS: DeliveryDriver[] = [
  {
    id: "drv_1",
    name: "Carlos Mendoza",
    phone: "52345678",
    identityNumber: "92041512345",
    vehicleType: "MOTORCYCLE",
    licensePlate: "P-452109",
    status: "AVAILABLE",
    activeDeliveriesCount: 0,
    totalCompletedDeliveries: 14,
    totalFeesEarned: 4200,
    totalTipsEarned: 650,
    avatarEmoji: "🏍️",
    createdAt: Date.now() - 86400000 * 10,
    notes: "Repartidor principal de zona Vedado y Playa",
  },
  {
    id: "drv_2",
    name: "Yurisleidis Peña",
    phone: "53456789",
    identityNumber: "95112045678",
    vehicleType: "ELECTRIC_SCOOTER",
    licensePlate: "E-88321",
    status: "AVAILABLE",
    activeDeliveriesCount: 0,
    totalCompletedDeliveries: 8,
    totalFeesEarned: 2400,
    totalTipsEarned: 300,
    avatarEmoji: "⚡",
    createdAt: Date.now() - 86400000 * 5,
    notes: "Moto eléctrica Mishozuki, entregas rápidas centro",
  },
  {
    id: "drv_3",
    name: "Roberto Gómez",
    phone: "54567890",
    identityNumber: "88081298765",
    vehicleType: "BICYCLE",
    status: "OFF_DUTY",
    activeDeliveriesCount: 0,
    totalCompletedDeliveries: 22,
    totalFeesEarned: 5500,
    totalTipsEarned: 890,
    avatarEmoji: "🚲",
    createdAt: Date.now() - 86400000 * 20,
    notes: "Biciclo con caja térmica",
  },
];

/**
 * Preset delivery agencies: public data found on the internet (reviewed 14/12/2026, rechecked 21/12/2026). They may be out of date:
 * each card says so and the user confirms / edits / deletes them. No fake API keys or counters.
 */
export const AGENCY_PRESETS_VERSION = 2;
const PRESET_CREATED = Date.UTC(2026, 11, 21);
export const DEFAULT_AGENCIES: DeliveryAgency[] = [
  {
    id: "ag_preset_mandao",
    name: "Mandao Express",
    phone: "+53 51966554",
    baseFee: 0,
    websiteOrApp: "https://mandao.app",
    notes: "Delivery de restaurantes, tiendas y agromercados, y paquetería puerta a puerta para negocios. En La Habana, todos los días de 10:00 a 18:00, paquetes de hasta 4 kg; también ha operado en Matanzas, Varadero, Cienfuegos, Santa Clara, Trinidad y Holguín.",
    verifyNote: "la empresa sigue activa (revisado el 21/12/2026), pero el teléfono es de 2021-2022.",
    active: true,
    totalOrdersDispatched: 0,
    createdAt: PRESET_CREATED,
  },
  {
    id: "ag_preset_tumensajero",
    name: "Tu Mensajero",
    phone: "",
    baseFee: 0,
    websiteOrApp: "https://tumensajero.app",
    notes: "Plataforma: publicas el envío y mensajeros independientes te hacen ofertas, dentro de la ciudad o entre provincias, sin comisiones. No tiene teléfono directo: se pide desde su web (también por WhatsApp desde allí).",
    verifyNote: "web activa al revisarla el 21/12/2026 (también en tu-mensajero-web.vercel.app).",
    active: true,
    totalOrdersDispatched: 0,
    createdAt: PRESET_CREATED,
  },
  {
    id: "ag_preset_correos",
    name: "Correos de Cuba · Mensajería (EMCI)",
    phone: "+53 50954577",
    email: "atencion.cliente@mci.correos.cu",
    baseFee: 0,
    websiteOrApp: "https://www.correos.cu",
    notes: "Estatal. Mensajería expresa de documentos y paquetes urgentes para empresas estatales y privadas en todo el país. Centro de llamadas 80244644; mensajería 76491435 y 76417338; WhatsApp 50954577 y 50954558. Operaciones: diroperaciones@mci.correos.cu.",
    verifyNote: "mismos datos en correos.cu al revisarlo el 21/12/2026.",
    active: true,
    totalOrdersDispatched: 0,
    createdAt: PRESET_CREATED,
  },
  {
    id: "ag_preset_manso",
    name: "Manso Express (Santa Clara)",
    phone: "+53 54860644",
    email: "mansoexpresscuba@gmail.com",
    baseFee: 0,
    websiteOrApp: "https://www.mansoexpress.site/",
    notes: "Taxi y paquetería desde Santa Clara hacia toda Cuba, según su propia web.",
    verifyNote: "datos de su propia web (activa el 21/12/2026), sin confirmación independiente.",
    active: true,
    totalOrdersDispatched: 0,
    createdAt: PRESET_CREATED,
  },
  {
    id: "ag_preset_cubapack",
    name: "Cubapack (Cimex)",
    phone: "80000724",
    email: "atencionalcliente@cimex.com.cu",
    baseFee: 0,
    notes: "Estatal (Corporación Cimex). Mensajería y entrega a domicilio de cargas nacionales e internacionales. El 80000724 es el número único gratuito de Cimex (24 h): pide que te pasen con Cubapack.",
    verifyNote: "número general de Cimex publicado en 2025 (revisado el 21/12/2026).",
    active: true,
    totalOrdersDispatched: 0,
    createdAt: PRESET_CREATED,
  },
];

/** Merges two lists by id; for the same id the one with the newest updatedAt/createdAt wins. */
function mergeById<T extends { id: string; updatedAt?: number; createdAt?: number }>(local: T[], remote?: T[]): T[] {
  if (!Array.isArray(remote)) return local;
  const map = new Map<string, T>();
  for (const x of local) if (x && x.id) map.set(x.id, x);
  for (const r of remote) {
    if (!r || !r.id) continue;
    const l = map.get(r.id);
    const lt = l ? l.updatedAt || l.createdAt || 0 : -1;
    const rt = r.updatedAt || r.createdAt || 0;
    if (!l || rt >= lt) map.set(r.id, r); // ties: remote, as before (drivers have no updatedAt)
  }
  return [...map.values()].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

/** The fictitious demo agencies of earlier versions (fake phones and «API» keys). */
const OLD_DEMO_AGENCY_IDS = new Set(["ag_mandao", "ag_enzona", "ag_habana_express"]);

/**
 * Removes the old demo agencies (kept only if an order still points to them, without the fake API data)
 * and offers the current presets once. Agencies the user created are never touched.
 */
export function migrateDeliveryAgencies(saved: DeliveryAgency[] | undefined, deliveries: DeliveryOrder[], presetsVersion?: number): { agencies: DeliveryAgency[]; version: number } {
  const inUse = new Set(deliveries.map((d) => d.agencyId).filter(Boolean));
  let list: DeliveryAgency[] = Array.isArray(saved) ? saved : [];
  list = list
    .filter((a) => a && (!OLD_DEMO_AGENCY_IDS.has(a.id) || inUse.has(a.id)))
    .map((a) => (OLD_DEMO_AGENCY_IDS.has(a.id) ? { ...a, webhookUrl: undefined, apiKey: undefined, notes: "Agencia de ejemplo de una versión anterior: revisa o borra sus datos." } : a));
  if ((presetsVersion || 0) < AGENCY_PRESETS_VERSION) {
    const have = new Set(list.map((a) => a.id));
    list = [...list, ...DEFAULT_AGENCIES.filter((a) => !have.has(a.id))];
  }
  return { agencies: list, version: AGENCY_PRESETS_VERSION };
}

export const DEFAULT_DELIVERIES: DeliveryOrder[] = [
  {
    id: "del_1",
    orderNumber: 101,
    createdAt: Date.now() - 1000 * 60 * 18,
    updatedAt: Date.now() - 1000 * 60 * 5,
    customerName: "Alejandro Pérez",
    customerPhone: "52123456",
    customerAddress: "Calle 23 #456 e/ J e I, Apto 3B, Vedado",
    customerLocationUrl: "https://maps.google.com/?q=23.134,-82.385",
    notes: "Tocar el timbre del apto 3B en el 2do piso",
    status: "EN_RUTA",
    items: [
      { name: "Hamburguesa Especial Res", emoji: "🍔", qty: 2, price: 950, unit: "u" },
      { name: "Cerveza Cristal 350ml", emoji: "🍺", qty: 2, price: 400, unit: "u" },
    ],
    itemsSubtotal: 2700,
    deliveryFee: 300,
    tip: 100,
    total: 3100,
    paymentMethod: "transfermovil",
    paymentStatus: "COMPLETADO",
    assignmentType: "DRIVER",
    driverId: "drv_1",
    driverName: "Carlos Mendoza",
    estimatedMinutes: 20,
    dispatchedAt: Date.now() - 1000 * 60 * 5,
    source: "WHATSAPP",
  },
  {
    id: "del_2",
    orderNumber: 102,
    createdAt: Date.now() - 1000 * 60 * 10,
    updatedAt: Date.now() - 1000 * 60 * 10,
    customerName: "Beatriz Morales",
    customerPhone: "53887766",
    customerAddress: "Av. 5ta #11202 e/ 112 y 114, Playa",
    notes: "Llamar al llegar a la reja blanca",
    status: "PREPARACION",
    items: [
      { name: "Pizza Jamón y Queso Familiar", emoji: "🍕", qty: 1, price: 1200, unit: "u" },
      { name: "Refresco TuKola 1.5L", emoji: "🥤", qty: 1, price: 650, unit: "u" },
    ],
    itemsSubtotal: 1850,
    deliveryFee: 350,
    tip: 0,
    total: 2200,
    paymentMethod: "cash",
    paymentStatus: "PENDIENTE",
    assignmentType: "UNASSIGNED",
    source: "WHATSAPP",
  },
  {
    id: "del_3",
    orderNumber: 103,
    createdAt: Date.now() - 1000 * 60 * 3,
    updatedAt: Date.now() - 1000 * 60 * 3,
    customerName: "Dr. Ernesto Ramos",
    customerPhone: "54223344",
    customerAddress: "Calle L #302 e/ 19 y 21, Vedado (Clínica)",
    notes: "Entregar en recepción a nombre del Dr. Ramos",
    status: "NUEVO",
    items: [
      { name: "Sándwich Cubano Clásico", emoji: "🥪", qty: 2, price: 750, unit: "u" },
      { name: "Café Expreso Doble", emoji: "☕", qty: 2, price: 250, unit: "u" },
    ],
    itemsSubtotal: 2000,
    deliveryFee: 250,
    tip: 150,
    total: 2400,
    paymentMethod: "enzona",
    paymentStatus: "PENDIENTE",
    assignmentType: "UNASSIGNED",
    source: "PHONE",
  },
];

function buildCleanState(businessType: "gastronomia" | "retail" | "servicios" | "general" | "clean" = "general"): AppState {
  const presetKey = (businessType === "general" || businessType === "clean") ? "clean" : businessType;
  const categories = TEMPLATE_PRESETS[presetKey]?.categories || DEFAULT_CATEGORIES;
  const sectorTaxonomy = TEMPLATE_PRESETS[presetKey]?.taxonomy || DEFAULT_TAXONOMY;

  return {
    business: {
      ...DEFAULT_BUSINESS_INFO,
      name: "Mi Comercio POS",
      businessType: businessType === "clean" ? "general" : businessType,
      taxonomy: sectorTaxonomy,
    },
    categories,
    products: [],
    sales: [],
    movements: [],
    closings: [],
    rates: DEFAULT_RATES,
    selectedCurrency: "CUP",
    connectivityMode: "offline",
    ticketSequence: 1,
    openAccounts: [
      {
        id: "acc_1",
        name: "Cuenta Principal",
        items: [],
        discount: 0,
        createdAt: Date.now(),
      },
    ],
    activeAccountId: "acc_1",
    // No demo orders/drivers in a real business: they inflated counters and reports
    deliveries: [],
    drivers: [],
    deliveryAgencies: DEFAULT_AGENCIES,
    agencyPresetsVersion: AGENCY_PRESETS_VERSION,
    deliverySequence: 100,
  };
}

/** Sales must never carry base64 pictures: they multiplied the saved data size. */
function stripSaleImages(sale: Sale): Sale {
  if (!sale || !Array.isArray(sale.items)) return sale;
  if (!sale.items.some((it) => (it as SaleItem).image)) return sale;
  return { ...sale, items: sale.items.map(({ image: _img, ...it }) => it) };
}

function loadState(): AppState {
  try {
    // 1. Try to load dedicated business profile if present
    let savedBusinessProfile: Partial<BusinessInfo> | null = null;
    try {
      const rawBiz = localStorage.getItem(BUSINESS_PROFILE_STORAGE_KEY);
      if (rawBiz) {
        savedBusinessProfile = JSON.parse(rawBiz);
      }
    } catch {}

    // Loaded from IndexedDB (or localStorage) before the app started: see services/stateStorage
    const parsed = readStoredState();
    {
      if (parsed && typeof parsed === "object") {
        const base = buildCleanState();
        const accounts =
          Array.isArray(parsed.openAccounts) && parsed.openAccounts.length > 0
            ? parsed.openAccounts
            : base.openAccounts;
        const activeId =
          parsed.activeAccountId && accounts?.some((a: any) => a.id === parsed.activeAccountId)
            ? parsed.activeAccountId
            : accounts?.[0]?.id || "acc_1";

        // Category migration/recovery
        let categories: Category[] = Array.isArray(parsed.categories) && parsed.categories.length > 0
          ? parsed.categories
          : DEFAULT_CATEGORIES;

        // Make sure products' categories are represented if any
        if (Array.isArray(parsed.products) && parsed.products.length > 0) {
          const catNames = new Set(categories.map((c) => c.name.toLowerCase()));
          parsed.products.forEach((p: Product) => {
            if (p.category && !catNames.has(p.category.toLowerCase())) {
              catNames.add(p.category.toLowerCase());
              categories.push({
                id: "cat_" + Math.random().toString(36).substring(2, 8),
                name: p.category,
                color: p.color || "#0E3A2F",
                icon: p.emoji || "📦",
              });
            }
          });
        }

        const loadedProducts: Product[] = Array.isArray(parsed.products) ? parsed.products : [];
        const prodMap = new Map(loadedProducts.map((p) => [p.id, p]));

        const rawMovements: Movement[] = Array.isArray(parsed.movements) ? parsed.movements : [];
        const enrichedMovements: Movement[] = rawMovements.map((m) => {
          const p = prodMap.get(m.productId);
          return {
            ...m,
            productName: m.productName || p?.name || "Producto",
            productEmoji: m.productEmoji || p?.emoji || "📦",
            productCategory: m.productCategory || p?.category || "General",
            productUnit: m.productUnit || p?.unit || "u",
            user: m.user || "Cajero",
            totalCost: m.totalCost !== undefined ? m.totalCost : m.qty * (m.unitCost || p?.cost || 0),
          };
        });

        // Delivery state recovery/defaults
        const DEMO_DELIVERY_IDS = new Set(DEFAULT_DELIVERIES.map((d) => d.id));
        const DEMO_DRIVER_IDS = new Set(DEFAULT_DRIVERS.map((d) => d.id));
        const deliveries: DeliveryOrder[] = (Array.isArray(parsed.deliveries) ? parsed.deliveries : []).filter(
          (d: DeliveryOrder) => !DEMO_DELIVERY_IDS.has(d.id)
        );
        const driversInUse = new Set(deliveries.map((d: any) => d.driverId).filter(Boolean));
        const drivers: DeliveryDriver[] = (Array.isArray(parsed.drivers) ? parsed.drivers : []).filter(
          (d: DeliveryDriver) => !DEMO_DRIVER_IDS.has(d.id) || driversInUse.has(d.id)
        );
        const migratedAgencies = migrateDeliveryAgencies(parsed.deliveryAgencies, deliveries, parsed.agencyPresetsVersion);
        const deliveryAgencies: DeliveryAgency[] = migratedAgencies.agencies;
        const agencyPresetsVersion = migratedAgencies.version;
        const deliverySequence = typeof parsed.deliverySequence === "number"
          ? parsed.deliverySequence
          : Math.max(100, ...deliveries.map((d) => Number(d.orderNumber) || 0));

        const mergedBusiness: BusinessInfo = {
          ...DEFAULT_BUSINESS_INFO,
          ...(parsed.business || {}),
          ...(savedBusinessProfile || {}),
          taxonomy: {
            ...DEFAULT_TAXONOMY,
            ...(parsed.business?.taxonomy || {}),
            ...(savedBusinessProfile?.taxonomy || {}),
          },
        };

        return {
          ...base,
          ...parsed,
          categories,
          products: loadedProducts,
          sales: Array.isArray(parsed.sales) ? parsed.sales.map(stripSaleImages) : [],
          // One-off repair: sales received from the Caja Central that show up as sync adjustments
          movements: (() => {
            try {
              return linkMergedSales(enrichedMovements, Array.isArray(parsed.sales) ? parsed.sales : [], loadedProducts, false);
            } catch {
              return enrichedMovements;
            }
          })(),
          closings: Array.isArray(parsed.closings) ? parsed.closings : [],
          expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
          openAccounts: accounts.map((a: OpenAccount) => ({
            ...a,
            items: Array.isArray(a.items) ? a.items.map(({ image: _img, ...it }: SaleItem) => it) : [],
          })),
          activeAccountId: activeId,
          rates: { ...DEFAULT_RATES, ...(parsed.rates || {}) },
          business: mergedBusiness,
          deliveries,
          drivers,
          deliveryAgencies,
          agencyPresetsVersion,
          deliverySequence,
        };
      }
    }
  } catch (err) {
    console.error("Error loading state:", err);
  }
  const s = buildCleanState();
  void saveState(s);
  return s;
}

let _state: AppState = loadState();
const listeners = new Set<() => void>();

let storageWarningShown = false;

/**
 * Saves the whole state (see services/stateStorage: IndexedDB, photos apart). Serialising can
 * take a moment with many photos, so it is done shortly AFTER the screen has been updated
 * (see schedulePersist), not inside every tap.
 */
function persistNow() {
  if (persistTimer !== null) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  void saveState(_state);
}

// Saving failed (storage full or broken): data would be lost on restart. Tell the user once.
onStorageError(() => {
  if (storageWarningShown || typeof window === "undefined") return;
  storageWarningShown = true;
  setTimeout(() => {
    try {
      window.alert(
        "⚠️ NO SE PUDIERON GUARDAR LOS ÚLTIMOS CAMBIOS.\n\n" +
          "Puede que el teléfono esté sin espacio libre. Haz ahora una copia de seguridad (Ajustes → Copia de seguridad) " +
          "y libera espacio en el teléfono (fotos, vídeos o apps que no uses)."
      );
    } catch {}
  }, 0);
});

let persistTimer: ReturnType<typeof setTimeout> | null = null;
/** Groups quick successive changes (several taps) into one save, ~0.25 s later. */
function schedulePersist() {
  if (persistTimer !== null) return;
  persistTimer = setTimeout(persistNow, 250);
}

function emit() {
  // Update the screen first, save right after
  listeners.forEach((l) => l());
  schedulePersist();
}

if (typeof window !== "undefined") {
  // Leaving or closing the app: save immediately (pending changes included)
  window.addEventListener("beforeunload", () => persistNow());
  window.addEventListener("pagehide", () => persistNow());
  window.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") persistNow();
  });
}

/** Currency selected in the top bar (display/checkout currency). Amounts are stored in CUP. */
/** Current exchange rates (CUP per unit). */
/** Current state and change notifications, for services outside React (e.g. the owner summary). */
export function getState(): AppState {
  return _state;
}
export function subscribeStore(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getStoreRates(): ExchangeRates {
  return _state.rates;
}

export function getDisplayCurrency(): CurrencyCode {
  return _state.selectedCurrency || "CUP";
}

export function useStore() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const fn = () => setTick((t) => t + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return _state;
}

function broadcastAccount(id?: string, actionType: "created" | "updated" = "updated") {
  const targetId = id || _state.activeAccountId;
  const acc = (_state.openAccounts || []).find((a) => a.id === targetId);
  if (acc) {
    syncService.broadcastAccountUpdate(acc, actionType);
  }
}

/**
 * Tax profiles for the RIG estimate (Cuba). They are only a starting point:
 * the user can edit every percentage and must check them with the ONAT or an accountant.
 */
export const RIG_PROFILES: Record<Exclude<RigProfile, "personalizado">, { label: string; note: string; taxes: RigTaxLine[] }> = {
  tcp_general: {
    label: "TCP · Régimen General",
    note: "10 % ventas o servicios y 5 % de pago a cuenta del impuesto sobre ingresos personales. Si tienes trabajadores contratados: 5 % fuerza de trabajo y 14 % seguridad social sobre los salarios.",
    taxes: [
      { id: "ventas", label: "Impuesto sobre las ventas o servicios", percent: 10, base: "ingresos", enabled: true },
      { id: "ingresos_personales", label: "Pago a cuenta del impuesto sobre ingresos personales", percent: 5, base: "ingresos", enabled: true },
      { id: "territorial", label: "Contribución territorial para el desarrollo local (si aplica)", percent: 1, base: "ingresos", enabled: false },
      { id: "fuerza_trabajo", label: "Impuesto por la utilización de la fuerza de trabajo", percent: 5, base: "salarios", enabled: true },
      { id: "seguridad_social", label: "Contribución a la seguridad social (trabajadores)", percent: 14, base: "salarios", enabled: true },
    ],
  },
  tcp_simplificado: {
    label: "TCP · Régimen Simplificado",
    note: "Cuota consolidada del 20 % sobre los ingresos del mes, descontando el mínimo exento mensual. Para TCP sin trabajadores y con ingresos anuales pequeños autorizados por la ONAT.",
    taxes: [
      { id: "cuota_consolidada", label: "Cuota consolidada (régimen simplificado)", percent: 20, base: "ingresos", enabled: true, exemptMonthly: 3260 },
    ],
  },
  mipyme: {
    label: "MIPYME / CNA",
    note: "10 % ventas o servicios y 1 % de contribución territorial (las nuevas pueden estar exentas los 2 primeros años). Con trabajadores: 5 % fuerza de trabajo y 14 % seguridad social. El impuesto sobre utilidades (35 % anual, pagos trimestrales) no se incluye aquí.",
    taxes: [
      { id: "ventas", label: "Impuesto sobre las ventas o servicios", percent: 10, base: "ingresos", enabled: true },
      { id: "territorial", label: "Contribución territorial para el desarrollo local", percent: 1, base: "ingresos", enabled: true },
      { id: "fuerza_trabajo", label: "Impuesto por la utilización de la fuerza de trabajo", percent: 5, base: "salarios", enabled: true },
      { id: "seguridad_social", label: "Contribución a la seguridad social (trabajadores)", percent: 14, base: "salarios", enabled: true },
    ],
  },
};

export const DEFAULT_RIG_SETTINGS: RigSettings = {
  profile: "tcp_general",
  includeStockPurchases: true,
  taxes: RIG_PROFILES.tcp_general.taxes,
};

export function getRigSettings(): RigSettings {
  const r = _state.rigSettings;
  if (!r) return DEFAULT_RIG_SETTINGS;
  return { ...DEFAULT_RIG_SETTINGS, ...r, taxes: Array.isArray(r.taxes) ? r.taxes : DEFAULT_RIG_SETTINGS.taxes };
}

/** Tax regime chosen by the user (Gastos → RIG), to print it on receipts. Empty if never chosen. */
export function getFiscalRegimeLabel(): string {
  const r = _state.rigSettings;
  if (!r || !r.profile || r.profile === "personalizado") return "";
  return RIG_PROFILES[r.profile as Exclude<RigProfile, "personalizado">]?.label || "";
}

/**
 * Kardex entry for a stock change that arrived from another device (multi-device sync). Without it
 * the stock jumped with no trace and the Kardex «antes → después» did not chain. Returns null when
 * nothing changed.
 */
function syncStockMovement(p: Product, prevStock: number, nextStock: number, isNewHere = false): Movement | null {
  const prev = Number(prevStock) || 0;
  const next = Math.max(0, Number(nextStock) || 0);
  if (!isNewHere && next === prev) return null;
  if (isNewHere && next === 0) return null;
  const diff = next - prev;
  return {
    id: "msync_" + p.id + "_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
    ts: Date.now(),
    productId: p.id,
    productName: p.name,
    productEmoji: p.emoji,
    productCategory: p.category,
    productUnit: p.unit,
    type: isNewHere ? "INITIAL" : "ADJUST",
    qty: Math.abs(diff),
    previousStock: prev,
    resultingStock: next,
    unitCost: p.cost,
    totalCost: (p.cost || 0) * Math.abs(diff),
    user: "Sincronización",
    reason: isNewHere ? "Producto recibido de otro equipo" : "Existencia actualizada desde otro equipo",
    notes: `Sincronización entre equipos (${prev} -> ${next} ${p.unit || "u"})`,
  };
}

function mergeExpenses(local: Expense[] = [], remote: Expense[] = []): Expense[] {
  const map = new Map<string, Expense>();
  for (const e of local) map.set(e.id, e);
  for (const e of remote) {
    const cur = map.get(e.id);
    if (!cur || (e.updatedAt || e.createdAt) >= (cur.updatedAt || cur.createdAt)) {
      // The receipt photo stays on the device that took it (it is not synced): keep the local one
      map.set(e.id, cur?.receiptImage && !e.receiptImage ? { ...e, receiptImage: cur.receiptImage } : e);
    }
  }
  return [...map.values()].sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));
}

export const actions = {
  // Category actions (CRUD)
  addCategory(category: Omit<Category, "id"> | Category): Category {
    const newCat: Category = {
      ...category,
      id: "id" in category && category.id ? category.id : "cat_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6),
      name: category.name.trim(),
      color: category.color || "#0E3A2F",
      icon: category.icon || "📦",
    };
    // Avoid duplicate names case-insensitively
    const exists = _state.categories.find(
      (c) => c.name.toLowerCase() === newCat.name.toLowerCase() && c.id !== newCat.id
    );
    if (!exists) {
      _state = {
        ..._state,
        categories: [..._state.categories, newCat],
      };
      emit();
      syncService.broadcastCategoriesUpdate(_state.categories);
    }
    return newCat;
  },

  updateCategory(id: string, updates: Partial<Category>) {
    const prevCat = _state.categories.find((c) => c.id === id);
    _state = {
      ..._state,
      categories: _state.categories.map((c) => (c.id === id ? { ...c, ...updates } : c)),
    };

    // If name changed, optionally update existing products with this category
    if (prevCat && updates.name && updates.name !== prevCat.name) {
      _state.products = _state.products.map((p) =>
        p.category === prevCat.name ? { ...p, category: updates.name!.trim() } : p
      );
    }

    emit();
    syncService.broadcastCategoriesUpdate(_state.categories);
  },

  deleteCategory(id: string, fallbackCategoryName = "General") {
    const catToDelete = _state.categories.find((c) => c.id === id);
    if (!catToDelete) return;

    // Remaining categories
    const remaining = _state.categories.filter((c) => c.id !== id);
    // If no remaining, create at least 1 default
    if (remaining.length === 0) {
      remaining.push({ id: "cat_general", name: "General", color: "#0E3A2F", icon: "📦" });
    }

    const replacement = fallbackCategoryName || remaining[0].name;

    // Update products that were assigned to the deleted category
    _state = {
      ..._state,
      categories: remaining,
      products: _state.products.map((p) =>
        p.category === catToDelete.name ? { ...p, category: replacement } : p
      ),
    };
    emit();
    syncService.broadcastCategoriesUpdate(_state.categories);
  },

  setCategories(categories: Category[]) {
    _state = {
      ..._state,
      categories: categories.length > 0 ? categories : DEFAULT_CATEGORIES,
    };
    emit();
    syncService.broadcastCategoriesUpdate(_state.categories);
  },

  applyBusinessPreset(presetKey: "gastronomia" | "retail" | "servicios" | "clean") {
    const preset = TEMPLATE_PRESETS[presetKey];
    if (!preset) return;
    _state = {
      ..._state,
      categories: preset.categories,
      business: {
        ..._state.business,
        businessType: presetKey === "clean" ? "general" : presetKey,
      },
    };
    emit();
    syncService.broadcastFullStateSnapshot(_state);
  },

  // Product actions
  addOrUpdateProduct(p: Product, isNew: boolean, initialLot?: { expiryDate?: string; lot?: string }) {
    // Ensure product category is registered in categories list
    if (p.category) {
      const catExists = _state.categories.some(
        (c) => c.name.toLowerCase() === p.category.toLowerCase()
      );
      if (!catExists) {
        _state.categories = [
          ..._state.categories,
          {
            id: "cat_" + Date.now(),
            name: p.category.trim(),
            color: p.color || "#0E3A2F",
            icon: p.emoji || "📦",
          },
        ];
      }
    }

    if (isNew) {
      _state = { ..._state, products: [p, ..._state.products] };
      const initMovement: Movement = {
        id: "m_init_" + p.id + "_" + Date.now(),
        ts: Date.now(),
        productId: p.id,
        productName: p.name,
        productEmoji: p.emoji,
        productCategory: p.category,
        productUnit: p.unit,
        type: "INITIAL",
        qty: p.stock,
        previousStock: 0,
        resultingStock: p.stock,
        unitCost: p.cost,
        totalCost: p.cost * p.stock,
        user: currentUserName("Administrador"),
        reason: "Alta inicial de producto",
        notes: "Inventario inicial al registrar el producto en catálogo",
        ...(p.stock > 0 && initialLot?.expiryDate ? { expiryDate: initialLot.expiryDate } : {}),
        ...(p.stock > 0 && initialLot?.lot?.trim() ? { lot: initialLot.lot.trim() } : {}),
      };
      _state.movements = [initMovement, ..._state.movements];
      logAudit("producto_creado", `${p.name} · precio ${p.price} · costo ${p.cost} · existencia ${p.stock} ${p.unit}`, currentUserName("Administrador"));
    } else {
      const prev = _state.products.find((x) => x.id === p.id);
      if (prev && (prev.price !== p.price || prev.cost !== p.cost)) {
        logAudit(
          "precio_cambiado",
          `${p.name}: precio ${prev.price} → ${p.price}; costo ${prev.cost} → ${p.cost}`,
          currentUserName("Administrador")
        );
      }
      _state = {
        ..._state,
        products: _state.products.map((x) => (x.id === p.id ? p : x)),
      };
      if (prev && p.stock !== prev.stock) {
        const diff = p.stock - prev.stock;
        const editMovement: Movement = {
          id: "m_edit_" + p.id + "_" + Date.now(),
          ts: Date.now(),
          productId: p.id,
          productName: p.name,
          productEmoji: p.emoji,
          productCategory: p.category,
          productUnit: p.unit,
          type: diff > 0 ? "ENTRY" : "ADJUST",
          qty: Math.abs(diff),
          previousStock: prev.stock,
          resultingStock: p.stock,
          unitCost: p.cost,
          totalCost: p.cost * Math.abs(diff),
          user: currentUserName("Administrador"),
          reason: diff > 0 ? "Reabastecimiento / Edición de catálogo" : "Ajuste directo de existencias",
          notes: `Modificación directa de catálogo (${prev.stock} -> ${p.stock} ${p.unit})`,
        };
        _state.movements = [editMovement, ..._state.movements];
        logAudit("stock_ajustado", `${p.name}: ${prev.stock} → ${p.stock} ${p.unit} (edición de catálogo)`, currentUserName("Administrador"));
      }
    }
    emit();
    syncService.broadcastProductUpdate(p);
  },

  deleteProduct(id: string) {
    const gone = _state.products.find((p) => p.id === id);
    if (gone) logAudit("producto_eliminado", `${gone.name} · existencia ${gone.stock} ${gone.unit} · precio ${gone.price}`, currentUserName("Administrador"));
    _state = {
      ..._state,
      products: _state.products.filter((p) => p.id !== id),
    };
    emit();
    syncService.broadcastProductDelete(id);
  },

  adjustStock(
    productId: string,
    newStock: number,
    reason = "Ajuste manual",
    user = currentUserName("Cajero"),
    customType?: MovementType
  ) {
    const p = _state.products.find((x) => x.id === productId);
    if (!p) return;
    const diff = newStock - p.stock;
    if (diff === 0) return;

    const prevProducts = _state.products;
    const safeNewStock = Math.max(0, newStock);
    const updatedProducts = _state.products.map((x) =>
      x.id === productId ? { ...x, stock: safeNewStock } : x
    );

    const movType: MovementType = customType || (diff > 0 ? "ENTRY" : "ADJUST");

    const newMov: Movement = {
      id: "madj_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5),
      ts: Date.now(),
      productId,
      productName: p.name,
      productEmoji: p.emoji,
      productCategory: p.category,
      productUnit: p.unit,
      type: movType,
      qty: Math.abs(diff),
      previousStock: p.stock,
      resultingStock: safeNewStock,
      unitCost: p.cost,
      totalCost: p.cost * Math.abs(diff),
      user: user || "Cajero",
      reason: reason || (diff > 0 ? "Reabastecimiento de existencias" : "Ajuste de inventario"),
      notes: reason,
    };

    _state = {
      ..._state,
      products: updatedProducts,
      movements: [newMov, ..._state.movements],
    };
    emit();
    checkAndNotifyStockBreaches(prevProducts, updatedProducts);
    syncService.broadcastStockUpdate(productId, safeNewStock);
  },

  registerStockMovement(params: {
    productId: string;
    type: MovementType;
    qty: number;
    reason: string;
    notes?: string;
    user?: string;
    unitCost?: number;
    /** Entries: batch expiry «YYYY-MM-DD» and lot number. */
    expiryDate?: string;
    lot?: string;
    /** LOSS of an expired batch: id of that batch's entry. */
    lotRef?: string;
  }) {
    const { productId, type, qty, reason, notes, user = currentUserName("Cajero"), unitCost } = params;
    const isEntry = type === "ENTRY" || type === "INITIAL";
    const p = _state.products.find((x) => x.id === productId);
    if (!p || qty <= 0) return;

    const prevStock = p.stock;
    let newStock = prevStock;

    if (type === "ENTRY" || type === "INITIAL" || type === "RETURN") {
      newStock = prevStock + qty;
    } else if (type === "SALE" || type === "LOSS") {
      newStock = Math.max(0, prevStock - qty);
    } else if (type === "ADJUST") {
      newStock = Math.max(0, qty); // In explicit adjust mode, qty can represent target stock or diff
    }

    const resolvedCost = unitCost !== undefined && unitCost >= 0 ? unitCost : p.cost;
    const diffQty = type === "ADJUST" ? Math.abs(newStock - prevStock) : qty;

    const mov: Movement = {
      id: "mov_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      ts: Date.now(),
      productId: p.id,
      productName: p.name,
      productEmoji: p.emoji,
      productCategory: p.category,
      productUnit: p.unit,
      type,
      qty: diffQty,
      previousStock: prevStock,
      resultingStock: newStock,
      unitCost: resolvedCost,
      totalCost: resolvedCost * diffQty,
      user,
      reason,
      notes: notes || reason,
      ...(isEntry && params.expiryDate ? { expiryDate: params.expiryDate } : {}),
      ...(isEntry && params.lot?.trim() ? { lot: params.lot.trim() } : {}),
      ...(type === "LOSS" && params.lotRef ? { lotRef: params.lotRef } : {}),
    };

    const prevProducts = _state.products;
    const updatedProducts = _state.products.map((prod) =>
      prod.id === productId ? { ...prod, stock: newStock, cost: resolvedCost } : prod
    );

    _state = {
      ..._state,
      products: updatedProducts,
      movements: [mov, ..._state.movements],
    };
    if (type === "LOSS") logAudit("merma", `${p.name}: −${diffQty} ${p.unit} · ${reason}`, user);
    else if (type === "ADJUST" || type === "PHYSICAL_COUNT") logAudit("stock_ajustado", `${p.name}: ${prevStock} → ${newStock} ${p.unit} · ${reason}`, user);

    emit();
    checkAndNotifyStockBreaches(prevProducts, updatedProducts);
    syncService.broadcastStockUpdate(productId, newStock);
    return mov;
  },

  // Account / Open Tab Actions ("Cuentas Abiertas / Mesas / Clientes")
  createAccount(customName?: string): string {
    const accounts = _state.openAccounts || [];
    const count = accounts.length + 1;
    const name = (customName && customName.trim()) || `Cuenta ${count}`;
    const newAcc: OpenAccount = {
      id: "acc_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5),
      name,
      items: [],
      discount: 0,
      createdAt: Date.now(),
    };
    _state = {
      ..._state,
      openAccounts: [...accounts, newAcc],
      activeAccountId: newAcc.id,
    };
    emit();
    syncService.broadcastAccountUpdate(newAcc, "created");
    return newAcc.id;
  },

  setActiveAccount(id: string) {
    const accounts = _state.openAccounts || [];
    if (accounts.some((a) => a.id === id)) {
      _state = { ..._state, activeAccountId: id };
      emit();
    }
  },

  renameAccount(id: string, newName: string) {
    const clean = newName.trim();
    if (!clean) return;
    const accounts = (_state.openAccounts || []).map((a) =>
      a.id === id ? { ...a, name: clean } : a
    );
    _state = { ..._state, openAccounts: accounts };
    emit();
    broadcastAccount(id, "updated");
  },

  deleteAccount(id: string) {
    const accounts = _state.openAccounts || [];
    const filtered = accounts.filter((a) => a.id !== id);
    if (filtered.length === 0) {
      const fresh: OpenAccount = {
        id: "acc_" + Date.now(),
        name: "Cuenta 1",
        items: [],
        discount: 0,
        createdAt: Date.now(),
      };
      _state = {
        ..._state,
        openAccounts: [fresh],
        activeAccountId: fresh.id,
      };
    } else {
      const nextActive =
        _state.activeAccountId === id ? filtered[0].id : _state.activeAccountId;
      _state = {
        ..._state,
        openAccounts: filtered,
        activeAccountId: nextActive,
      };
    }
    emit();
    syncService.broadcastAccountDelete(id);
  },

  addItemToActiveAccount(p: Product, qtyToAdd = 1) {
    if (p.stock <= 0) return;
    let accounts = _state.openAccounts && _state.openAccounts.length > 0 ? [..._state.openAccounts] : [];
    let activeId = _state.activeAccountId || accounts[0]?.id || "acc_1";

    if (accounts.length === 0 || !accounts.some((a) => a.id === activeId)) {
      const defaultAcc: OpenAccount = {
        id: activeId,
        name: "Cuenta 1",
        items: [],
        discount: 0,
        createdAt: Date.now(),
      };
      accounts = [defaultAcc, ...accounts.filter((a) => a.id !== activeId)];
    }

    const updatedAccounts = accounts.map((acc) => {
      if (acc.id !== activeId) return acc;
      const existing = acc.items.find((i) => i.productId === p.id);
      let newItems: SaleItem[];
      if (existing) {
        const nextQty = Math.min(p.stock, existing.qty + qtyToAdd);
        newItems = acc.items.map((i) =>
          i.productId === p.id ? { ...i, qty: nextQty } : i
        );
      } else {
        const nextQty = Math.min(p.stock, qtyToAdd);
        newItems = [
          ...acc.items,
          {
            productId: p.id,
            name: p.name,
            emoji: p.emoji,
            unit: p.unit,
            price: p.price,
            cost: p.cost,
            qty: nextQty,
          },
        ];
      }
      return { ...acc, items: newItems };
    });

    _state = { ..._state, openAccounts: updatedAccounts, activeAccountId: activeId };
    emit();
    broadcastAccount(activeId, "updated");
  },

  setItemQtyInActiveAccount(productId: string, qty: number) {
    const p = _state.products.find((x) => x.id === productId);
    const maxStock = p ? p.stock : 999999;
    const accounts = _state.openAccounts || [];
    const activeId = _state.activeAccountId || accounts[0]?.id;

    const updatedAccounts = accounts.map((acc) => {
      if (acc.id !== activeId) return acc;
      if (qty <= 0) {
        return { ...acc, items: acc.items.filter((i) => i.productId !== productId) };
      }
      const safeQty = Math.min(maxStock, qty);
      return {
        ...acc,
        items: acc.items.map((i) =>
          i.productId === productId ? { ...i, qty: safeQty } : i
        ),
      };
    });

    _state = { ..._state, openAccounts: updatedAccounts };
    emit();
    broadcastAccount(activeId, "updated");
  },

  decItemInActiveAccount(productId: string) {
    const accounts = _state.openAccounts || [];
    const activeId = _state.activeAccountId || accounts[0]?.id;

    const updatedAccounts = accounts.map((acc) => {
      if (acc.id !== activeId) return acc;
      const newItems = acc.items.flatMap((i) => {
        if (i.productId !== productId) return [i];
        if (i.qty <= 1) return [];
        return [{ ...i, qty: i.qty - 1 }];
      });
      return { ...acc, items: newItems };
    });

    _state = { ..._state, openAccounts: updatedAccounts };
    emit();
    broadcastAccount(activeId, "updated");
  },

  removeItemFromActiveAccount(productId: string) {
    const accounts = _state.openAccounts || [];
    const activeId = _state.activeAccountId || accounts[0]?.id;

    const updatedAccounts = accounts.map((acc) => {
      if (acc.id !== activeId) return acc;
      return {
        ...acc,
        items: acc.items.filter((i) => i.productId !== productId),
      };
    });

    _state = { ..._state, openAccounts: updatedAccounts };
    emit();
    broadcastAccount(activeId, "updated");
  },

  clearActiveAccount() {
    const accounts = _state.openAccounts || [];
    const activeId = _state.activeAccountId || accounts[0]?.id;

    const updatedAccounts = accounts.map((acc) => {
      if (acc.id !== activeId) return acc;
      return { ...acc, items: [], discount: 0, notes: undefined, customerName: undefined };
    });

    _state = { ..._state, openAccounts: updatedAccounts };
    emit();
    broadcastAccount(activeId, "updated");
  },

  setDiscountInActiveAccount(discount: number) {
    const accounts = _state.openAccounts || [];
    const activeId = _state.activeAccountId || accounts[0]?.id;

    const updatedAccounts = accounts.map((acc) => {
      if (acc.id !== activeId) return acc;
      return { ...acc, discount: Math.max(0, discount) };
    });

    _state = { ..._state, openAccounts: updatedAccounts };
    emit();
    broadcastAccount(activeId, "updated");
  },

  setNotesInActiveAccount(notes: string) {
    const accounts = _state.openAccounts || [];
    const activeId = _state.activeAccountId || accounts[0]?.id;

    const updatedAccounts = accounts.map((acc) => {
      if (acc.id !== activeId) return acc;
      return { ...acc, notes: notes.trim() || undefined };
    });

    _state = { ..._state, openAccounts: updatedAccounts };
    emit();
    broadcastAccount(activeId, "updated");
  },

  setCustomerNameInActiveAccount(name: string) {
    const accounts = _state.openAccounts || [];
    const activeId = _state.activeAccountId || accounts[0]?.id;

    const updatedAccounts = accounts.map((acc) => {
      if (acc.id !== activeId) return acc;
      return { ...acc, customerName: name.trim() || undefined };
    });

    _state = { ..._state, openAccounts: updatedAccounts };
    emit();
    broadcastAccount(activeId, "updated");
  },

  // Sales Registration
  registerSale(params: {
    items: SaleItem[];
    subtotal: number;
    discount?: number;
    total: number;
    paymentMethod: PaymentMethod;
    paymentStatus?: PaymentStatus;
    estado_pago?: PaymentStatus;
    gatewayReference?: string;
    gatewayPayload?: GatewayPayload;
    syncStatus?: "synced" | "pending_sync";
    cashPaid?: number;
    change?: number;
    currency: CurrencyCode;
    exchangeRate?: number;
    notes?: string;
    /** Sale made outside the till (home delivery): the open table/account is left alone. */
    keepAccounts?: boolean;
    deliveryOrderId?: string;
  }): Sale {
    const {
      items,
      subtotal,
      discount = 0,
      total,
      paymentMethod,
      cashPaid,
      change,
      currency,
      exchangeRate,
      notes,
      gatewayReference,
      gatewayPayload,
    } = params;

    // Default status logic: cash is immediately COMPLETADO.
    // Online gateways default to PENDIENTE unless explicitly provided otherwise.
    const resolvedStatus: PaymentStatus =
      params.paymentStatus ||
      params.estado_pago ||
      (paymentMethod === "cash" ? "COMPLETADO" : "PENDIENTE");

    const isOnline = _state.connectivityMode === "online" && (typeof navigator === "undefined" || navigator.onLine);
    const resolvedSyncStatus: "synced" | "pending_sync" =
      params.syncStatus || (isOnline ? "synced" : "pending_sync");

    const sale: Sale = {
      // Random suffix: two synced devices selling in the same millisecond must not collide
      id: "s_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
      ticketNumber: _state.ticketSequence,
      ts: Date.now(),
      items: items.map(({ image: _img, ...it }) => ({
        ...it,
        price: roundCurrency(it.price),
        cost: roundCurrency(it.cost),
      })),
      subtotal: roundCurrency(subtotal),
      discount: roundCurrency(discount),
      total: roundCurrency(total),
      paymentMethod,
      paymentStatus: resolvedStatus,
      estado_pago: resolvedStatus,
      gatewayReference,
      gatewayPayload,
      syncStatus: resolvedSyncStatus,
      cashPaid: cashPaid !== undefined ? roundCurrency(cashPaid) : undefined,
      change: change !== undefined ? roundCurrency(change) : undefined,
      currency,
      // CUP per 1 unit of the currency used at checkout (1 for CUP)
      exchangeRate: currency === "CUP" ? 1 : exchangeRate,
      // Who sold it (active shift), when users are configured
      sellerId: getSession()?.userId,
      sellerName: getSession()?.userName,
      notes,
      ...(params.deliveryOrderId ? { deliveryOrderId: params.deliveryOrderId } : {}),
    };

    const prevProducts = _state.products;
    const saleMovements: Movement[] = [];

    const updatedProducts = _state.products.map((p) => {
      const it = items.find((i) => i.productId === p.id);
      if (it) {
        const nextStock = Math.max(0, p.stock - it.qty);
        saleMovements.push({
          id: `m_sale_${sale.id}_${p.id}_${Date.now()}`,
          ts: sale.ts,
          productId: p.id,
          productName: p.name,
          productEmoji: p.emoji,
          productCategory: p.category,
          productUnit: p.unit,
          type: "SALE",
          qty: it.qty,
          previousStock: p.stock,
          resultingStock: nextStock,
          unitCost: p.cost,
          totalCost: p.cost * it.qty,
          user: sale.sellerName || "Cajero",
          saleId: sale.id,
          ticketNumber: sale.ticketNumber,
          reason: `Venta Ticket #${sale.ticketNumber}`,
          notes: `Salida automática por Venta - Ticket #${sale.ticketNumber} (${paymentMethodLabel(sale.paymentMethod)})`,
        });
        return { ...p, stock: nextStock };
      }
      return p;
    });

    // Clear active account after sale
    const accounts = _state.openAccounts || [];
    const activeId = params.keepAccounts ? undefined : _state.activeAccountId || accounts[0]?.id;
    let nextAccounts = accounts;
    let nextActiveId = params.keepAccounts ? _state.activeAccountId : activeId;

    if (params.keepAccounts) {
      // home delivery: the till's open account is not touched
    } else if (accounts.length > 1) {
      // Remove closed account and activate first available
      nextAccounts = accounts.filter((a) => a.id !== activeId);
      nextActiveId = nextAccounts[0]?.id;
    } else {
      // Reset single account
      nextAccounts = accounts.map((a) =>
        a.id === activeId ? { ...a, items: [], discount: 0, notes: undefined, customerName: undefined } : a
      );
    }

    _state = {
      ..._state,
      sales: [sale, ..._state.sales],
      movements: [...saleMovements, ..._state.movements],
      products: updatedProducts,
      ticketSequence: _state.ticketSequence + 1,
      openAccounts: nextAccounts,
      activeAccountId: nextActiveId,
    };

    emit();
    checkAndNotifyStockBreaches(prevProducts, updatedProducts);
    syncService.broadcastNewSale(sale);
    // Close the charged table/account on the other devices too
    if (activeId) {
      if (accounts.length > 1) {
        syncService.broadcastAccountDelete(activeId);
      } else {
        const resetAcc = nextAccounts.find((a) => a.id === activeId);
        if (resetAcc) syncService.broadcastAccountUpdate(resetAcc, "updated");
      }
    }
    return sale;
  },

  updateSalePaymentStatus(
    saleId: string,
    status: PaymentStatus,
    gatewayReference?: string
  ) {
    const before = _state.sales.find((s) => s.id === saleId);
    if (!before) return;
    actions.applySalePayment(saleId, status, gatewayReference);
    // The other devices (Caja Central / terminals) must see that the SMS arrived
    if (before.paymentStatus !== status) syncService.broadcastSalePayment(saleId, status, gatewayReference || before.gatewayReference);
  },

  /** A cash sale handed over unpaid (home delivery) was collected: the sale and its order become paid. */
  markSaleCollected(saleId: string) {
    const sale = _state.sales.find((s) => s.id === saleId);
    if (!sale || sale.paymentStatus === "CANCELADO") return;
    actions.updateSalePaymentStatus(saleId, "COMPLETADO");
    if (sale.paymentMethod === "cash") {
      _state = { ..._state, sales: _state.sales.map((s) => (s.id === saleId ? { ...s, cashPaid: s.total, change: 0 } : s)) };
    }
    const order = (_state.deliveries || []).find((o) => o.linkedSaleId === saleId || o.id === sale.deliveryOrderId);
    if (order && order.paymentStatus !== "COMPLETADO") {
      _state = { ..._state, deliveries: (_state.deliveries || []).map((o) => (o.id === order.id ? { ...o, paymentStatus: "COMPLETADO", updatedAt: Date.now() } : o)) };
    }
    emit();
  },

  /** Sets a sale's payment state (no broadcast). Never touches an annulled sale. */
  applySalePayment(saleId: string, status: PaymentStatus, gatewayReference?: string) {
    if (!_state.sales.some((s) => s.id === saleId && s.paymentStatus !== "CANCELADO")) return;
    _state = {
      ..._state,
      sales: _state.sales.map((s) => {
        if (s.id !== saleId) return s;
        return {
          ...s,
          paymentStatus: status,
          estado_pago: status,
          paidAt: status === "COMPLETADO" ? s.paidAt || (s.paymentStatus !== "COMPLETADO" ? Date.now() : undefined) : undefined,
          gatewayReference: gatewayReference || s.gatewayReference,
          gatewayPayload: s.gatewayPayload
            ? {
                ...s.gatewayPayload,
                confirmedAt: status === "COMPLETADO" ? Date.now() : s.gatewayPayload.confirmedAt,
              }
            : undefined,
        };
      }),
    };
    emit();
  },

  /**
   * Annuls a sale (it is never deleted): it stays as CANCELADO with who, when and why, the goods go
   * back to stock and the annulment is written to the audit log. Returns false if not possible.
   */
  annulSale(saleId: string, reason: string, restock = true, refundCash = false): boolean {
    const sale = _state.sales.find((s) => s.id === saleId);
    if (!sale || sale.paymentStatus === "CANCELADO" || !reason.trim()) return false;
    const user = currentUserName("Administrador");
    // Money back from the drawer only makes sense for a cash sale already counted in an earlier closing
    const refund = refundCash && saleFromEarlierShift(sale, _state.closings, Date.now(), _state.sales) ? roundCurrency(saleCashPart(sale)) : 0;
    const annul = {
      annulledAt: Date.now(),
      annulledBy: user,
      annulReason: reason.trim().slice(0, 200),
      ...(refund > 0 ? { refundedCash: refund } : {}),
    };
    _state = {
      ..._state,
      sales: _state.sales.map((s) => (s.id === saleId ? { ...s, paymentStatus: "CANCELADO", estado_pago: "CANCELADO", ...annul } : s)),
    };
    logAudit("venta_anulada", `Ticket #${sale.ticketNumber} · ${sale.total} CUP · motivo: ${annul.annulReason}${restock ? " · mercancía devuelta al inventario" : ""}${refund > 0 ? ` · devueltos ${refund} CUP de la caja` : ""}`, user);
    emit();
    if (restock) {
      for (const it of sale.items) {
        if (!_state.products.some((p) => p.id === it.productId)) continue;
        actions.registerStockMovement({
          productId: it.productId,
          type: "RETURN",
          qty: Number(it.qty) || 0,
          reason: `Anulación ticket #${sale.ticketNumber}`,
          user,
        });
      }
    }
    syncService.broadcastSaleAnnul(saleId, annul);
    return true;
  },

  /**
   * Terminal: sales sent by the Caja Central to fill gaps (sales or annulments that did not arrive).
   * Stock is not touched: it comes from the Caja Central's catalogue. Returns the sales this
   * terminal annulled but the Caja Central still has as valid (their annulment is sent again).
   */
  mergeSalesFromPrimary(incoming: Sale[]): string[] {
    const reannul: string[] = [];
    if (!Array.isArray(incoming) || !incoming.length) return reannul;
    const byId = new Map(_state.sales.map((s) => [s.id, s] as [string, Sale]));
    let changed = false;
    let maxTicket = _state.ticketSequence;
    const added: Sale[] = [];
    for (const remote of incoming) {
      if (!remote || !remote.id) continue;
      maxTicket = Math.max(maxTicket, (remote.ticketNumber || 0) + 1);
      const local = byId.get(remote.id);
      if (!local) {
        byId.set(remote.id, stripSaleImages(remote));
        added.push(remote);
        changed = true;
      } else if (remote.paymentStatus === "CANCELADO" && local.paymentStatus !== "CANCELADO") {
        byId.set(remote.id, {
          ...local,
          paymentStatus: "CANCELADO",
          estado_pago: "CANCELADO",
          annulledAt: remote.annulledAt,
          annulledBy: remote.annulledBy,
          annulReason: remote.annulReason,
          ...(remote.refundedCash ? { refundedCash: remote.refundedCash } : {}),
        });
        changed = true;
      } else if (local.paymentStatus === "CANCELADO" && remote.paymentStatus !== "CANCELADO") {
        reannul.push(local.id);
      } else if (local.paymentStatus === "PENDIENTE" && remote.paymentStatus === "COMPLETADO") {
        // Marked paid at the Caja Central while this terminal missed the message
        byId.set(remote.id, {
          ...local,
          paymentStatus: "COMPLETADO",
          estado_pago: "COMPLETADO",
          gatewayReference: remote.gatewayReference || local.gatewayReference,
          ...(remote.gatewayPayload ? { gatewayPayload: remote.gatewayPayload } : {}),
        });
        changed = true;
      } else if (local.paymentStatus === "COMPLETADO" && remote.paymentStatus === "PENDIENTE") {
        // Marked paid on this terminal but the Caja Central missed it: send it again
        reannul.push(local.id);
      }
    }
    if (changed || maxTicket !== _state.ticketSequence) {
      _state = {
        ..._state,
        sales: changed ? [...byId.values()].sort((a, b) => b.ts - a.ts) : _state.sales,
        // Kardex rows for those sales (the stock itself comes with the Caja Central's catalogue)
        movements: added.length ? linkMergedSales(_state.movements, added, _state.products) : _state.movements,
        ticketSequence: maxTicket,
      };
      emit();
    }
    return reannul;
  },

  /** Another device marked a pending Transfermóvil / EnZona sale as paid (or failed). */
  applyRemoteSalePayment(saleId: string, status: PaymentStatus, gatewayReference?: string) {
    const local = _state.sales.find((s) => s.id === saleId);
    if (!local || local.paymentStatus === "CANCELADO" || local.paymentStatus === status) return;
    // An already paid sale never goes back to «pending»
    if (local.paymentStatus === "COMPLETADO" && status === "PENDIENTE") return;
    if (status !== "COMPLETADO" && status !== "FALLIDO") return;
    actions.applySalePayment(saleId, status, gatewayReference);
  },

  applyRemoteSaleAnnul(saleId: string, annul: { annulledAt: number; annulledBy: string; annulReason: string; refundedCash?: number }) {
    if (!_state.sales.some((s) => s.id === saleId && s.paymentStatus !== "CANCELADO")) return;
    _state = {
      ..._state,
      sales: _state.sales.map((s) => (s.id === saleId ? { ...s, paymentStatus: "CANCELADO", estado_pago: "CANCELADO", ...annul } : s)),
    };
    emit();
  },

  markSalesSynced(saleIds: string[]) {
    const idSet = new Set(saleIds);
    _state = {
      ..._state,
      sales: _state.sales.map((s) => {
        if (idSet.has(s.id)) {
          return { ...s, syncStatus: "synced" };
        }
        return s;
      }),
    };
    emit();
  },

  // Daily Closing & Physical Inventory Count
  registerDailyClosing(closing: Omit<DailyClosing, "id" | "closedAt">): DailyClosing {
    const openingCash = roundCurrency(closing.openingCash);
    const cashSales = roundCurrency(closing.cashSales);
    const transferSales = roundCurrency(closing.transferSales);
    const totalSales = roundCurrency(closing.totalSales);
    // [Efectivo Esperado (Teórico)] = [Fondo Inicial] + [Ventas en Efectivo]
    const expectedCash = roundCurrency(closing.expectedCash ?? (openingCash + cashSales));
    const countedCash = roundCurrency(closing.countedCash);
    // [Descuadre / Diferencia] = [Efectivo Contado (Físico)] - [Efectivo Esperado (Teórico)]
    const cashDiscrepancy = roundCurrency(countedCash - expectedCash);

    const fullClosing: DailyClosing = {
      ...closing,
      openingCash,
      cashSales,
      transferSales,
      totalSales,
      expectedCash,
      countedCash,
      cashDiscrepancy,
      inventoryTotalCost: roundCurrency(closing.inventoryTotalCost),
      inventoryTotalValue: roundCurrency(closing.inventoryTotalValue),
      counts: closing.counts.map((c) => ({
        ...c,
        cost: roundCurrency(c.cost),
        price: roundCurrency(c.price),
      })),
      cashier: closing.cashier || getSession()?.userName || undefined,
      id: "closing_" + Date.now(),
      closedAt: Date.now(),
    };

    const prevProducts = _state.products;
    const closingMovements: Movement[] = [];

    // Apply physical count adjustments if any
    const updatedProducts = _state.products.map((p) => {
      const match = closing.counts.find((c) => c.productId === p.id);
      if (match) {
        const diff = match.physicalStock - match.systemStock;
        if (diff !== 0) {
          closingMovements.push({
            id: `m_close_${fullClosing.id}_${p.id}_${Date.now()}`,
            ts: fullClosing.closedAt,
            productId: p.id,
            productName: p.name,
            productEmoji: p.emoji,
            productCategory: p.category,
            productUnit: p.unit,
            type: "PHYSICAL_COUNT",
            qty: Math.abs(diff),
            previousStock: match.systemStock,
            resultingStock: match.physicalStock,
            unitCost: p.cost,
            totalCost: p.cost * Math.abs(diff),
            user: fullClosing.cashier || "Responsable de Caja",
            reason: diff < 0 ? "Faltante / Merma Arqueo Z" : "Sobrante Físico Arqueo Z",
            notes: `Arqueo Físico Cierre Z: Sistema ${match.systemStock} ${p.unit} vs Físico ${match.physicalStock} ${p.unit} (Diferencia: ${diff > 0 ? "+" : ""}${diff} ${p.unit})`,
          });
        }
        return { ...p, stock: Math.max(0, match.physicalStock) };
      }
      return p;
    });

    _state = {
      ..._state,
      closings: [fullClosing, ..._state.closings],
      movements: [...closingMovements, ..._state.movements],
      products: updatedProducts,
    };
    logAudit(
      "cierre_caja",
      `${auditDay(fullClosing.date)} · ventas ${totalSales} · esperado ${expectedCash} · contado ${countedCash} · descuadre ${cashDiscrepancy}${closingMovements.length ? ` · ${closingMovements.length} ajustes de inventario` : ""}`,
      fullClosing.cashier || currentUserName("Cajero")
    );

    emit();
    checkAndNotifyStockBreaches(prevProducts, updatedProducts);
    return fullClosing;
  },

  // Currency & Settings
  setSelectedCurrency(c: CurrencyCode) {
    _state = { ..._state, selectedCurrency: c };
    emit();
  },

  setExchangeRates(rates: ExchangeRates) {
    _state = { ..._state, rates: { ..._state.rates, ...rates } };
    emit();
  },

  setConnectivityMode(mode: ConnectivityMode) {
    _state = { ..._state, connectivityMode: mode };
    emit();
  },

  updateBusinessInfo(biz: Partial<BusinessInfo>) {
    const mergedTaxonomy = {
      ...DEFAULT_TAXONOMY,
      ...(_state.business?.taxonomy || {}),
      ...(biz.taxonomy || {}),
    };
    const updatedBusiness: BusinessInfo = {
      ..._state.business,
      ...biz,
      taxonomy: mergedTaxonomy,
    };
    const changed = (Object.keys(biz) as (keyof BusinessInfo)[]).filter(
      (k) => k !== "taxonomy" && JSON.stringify(_state.business?.[k] ?? "") !== JSON.stringify(biz[k] ?? "")
    );
    if (changed.length) logAudit("datos_negocio", `Campos: ${changed.join(", ")}`, currentUserName("Administrador"));
    _state = { ..._state, business: updatedBusiness };
    try {
      localStorage.setItem(BUSINESS_PROFILE_STORAGE_KEY, JSON.stringify(updatedBusiness));
    } catch (e) {
      console.warn("Failed to persist business profile", e);
    }
    emit();
    syncService.broadcastFullStateSnapshot(_state);
  },

  // Backup & Restore
  restoreBackup(data: AppState) {
    // Merge over a clean state so backups from older versions (missing lists)
    // never leave undefined arrays that would crash the screens.
    const base = buildCleanState();
    const d: any = data || {};
    logAudit("copia_restaurada", `Copia con ${(d.sales || []).length} ventas y ${(d.products || []).length} productos`, currentUserName("Administrador"));
    const arr = (v: any, fallback: any[]) => (Array.isArray(v) ? v : fallback);
    const { _app, _version, _exportedAt, _totalProducts, _totalSales, _totalClosings, ...clean } = d;
    const accounts = arr(clean.openAccounts, base.openAccounts);
    const safeAccounts = accounts.length > 0 ? accounts : base.openAccounts;
    _state = {
      ...base,
      ...clean,
      products: arr(clean.products, []),
      categories: arr(clean.categories, base.categories).length > 0 ? clean.categories : base.categories,
      sales: arr(clean.sales, []),
      movements: arr(clean.movements, []),
      closings: arr(clean.closings, []),
      expenses: arr(clean.expenses, []),
      openAccounts: safeAccounts,
      activeAccountId: safeAccounts.some((a: OpenAccount) => a.id === clean.activeAccountId)
        ? clean.activeAccountId
        : safeAccounts[0].id,
      deliveries: arr(clean.deliveries, base.deliveries),
      drivers: arr(clean.drivers, base.drivers),
      // Old backups carry the demo agencies: same cleanup as at start-up.
      ...(() => {
        const m = migrateDeliveryAgencies(arr(clean.deliveryAgencies, base.deliveryAgencies), arr(clean.deliveries, base.deliveries), clean.agencyPresetsVersion);
        return { deliveryAgencies: m.agencies, agencyPresetsVersion: m.version };
      })(),
      ticketSequence: typeof clean.ticketSequence === "number" ? clean.ticketSequence : base.ticketSequence,
      rates: { ...DEFAULT_RATES, ...(clean.rates || {}) },
      business: { ...base.business, ...(clean.business || {}) },
    };
    // The business profile is also kept apart and wins at start-up: keep it in step,
    // otherwise the old data of the business would come back after reopening the app.
    try {
      localStorage.setItem(BUSINESS_PROFILE_STORAGE_KEY, JSON.stringify(_state.business));
    } catch {}
    emit();
  },

  /** Writes the data to disk now and waits for it (before reloading the app). */
  async flushToDisk(): Promise<void> {
    if (persistTimer !== null) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
    await saveState(_state);
  },

  exportBackup() {
    // Same complete copy as the Backup Manager (with users, PINs, audit log and settings)
    const payload = buildBackupPayload(_state, "MANUAL_USER");
    recordBackupInHistory(payload.metadata);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    saveToInternalOrDownload(blob, payload.metadata.filename);
  },

  exportSalesJson() {
    const d = new Date();
    const pad = (n: number) => n.toString().padStart(2, "0");
    const dateStr = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    
    const exportPayload = {
      _app: "CajaMaster Pro",
      _type: "sales_history",
      _exportedAt: d.toISOString(),
      business: _state.business,
      rates: _state.rates,
      totalSalesCount: _state.sales.length,
      sales: _state.sales,
    };

    const blob = new Blob([JSON.stringify(exportPayload, null, 2)], {
      type: "application/json",
    });
    saveToInternalOrDownload(blob, `cajamaster_ventas_${dateStr}.json`);
  },

  exportInventoryJson() {
    const d = new Date();
    const pad = (n: number) => n.toString().padStart(2, "0");
    const dateStr = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    
    const exportPayload = {
      _app: "CajaMaster Pro",
      _type: "inventory_catalog",
      _exportedAt: d.toISOString(),
      business: _state.business,
      totalProductsCount: _state.products.length,
      products: _state.products,
    };

    const blob = new Blob([JSON.stringify(exportPayload, null, 2)], {
      type: "application/json",
    });
    saveToInternalOrDownload(blob, `cajamaster_inventario_${dateStr}.json`);
  },

  resetData(businessType: "gastronomia" | "retail" | "servicios" | "general" | "clean" = "general") {
    logAudit("datos_reiniciados", `Plantilla: ${businessType} · se borraron ${_state.sales.length} ventas`, currentUserName("Administrador"));
    void clearStoredState();
    _state = buildCleanState(businessType);
    emit();
    syncService.broadcastFullStateSnapshot(_state);
  },

  // Remote Synchronization Handlers (Inbound from other terminals)
  applyRemoteAccountUpdate(account: OpenAccount, _senderName?: string) {
    if (!account || !account.id) return;
    const accounts = _state.openAccounts || [];
    const index = accounts.findIndex((a) => a.id === account.id);
    let updatedAccounts: OpenAccount[];
    if (index >= 0) {
      updatedAccounts = accounts.map((a) => (a.id === account.id ? account : a));
    } else {
      updatedAccounts = [...accounts, account];
    }
    _state = { ..._state, openAccounts: updatedAccounts };
    emit();
  },

  applyRemoteAccountDelete(accountId: string) {
    if (!accountId) return;
    const accounts = _state.openAccounts || [];
    const filtered = accounts.filter((a) => a.id !== accountId);
    if (filtered.length === 0) {
      const fresh: OpenAccount = {
        id: "acc_" + Date.now(),
        name: "Cuenta 1",
        items: [],
        discount: 0,
        createdAt: Date.now(),
      };
      _state = {
        ..._state,
        openAccounts: [fresh],
        activeAccountId: fresh.id,
      };
    } else {
      const nextActive =
        _state.activeAccountId === accountId ? filtered[0].id : _state.activeAccountId;
      _state = {
        ..._state,
        openAccounts: filtered,
        activeAccountId: nextActive,
      };
    }
    emit();
  },

  applyRemoteSale(sale: Sale, _senderName?: string) {
    if (!sale || !sale.id) return;
    // Prevent duplicates
    if (_state.sales.some((s) => s.id === sale.id)) return;

    const prevProducts = _state.products;
    const saleMovements: Movement[] = [];
    const updatedProducts = _state.products.map((p) => {
      const it = sale.items?.find((i) => i.productId === p.id);
      if (!it) return p;
      const nextStock = Math.max(0, p.stock - it.qty);
      saleMovements.push({
        id: `m_sale_${sale.id}_${p.id}_${Date.now()}`,
        ts: sale.ts || Date.now(),
        productId: p.id,
        productName: p.name,
        productEmoji: p.emoji,
        productCategory: p.category,
        productUnit: p.unit,
        type: "SALE",
        qty: it.qty,
        previousStock: p.stock,
        resultingStock: nextStock,
        unitCost: p.cost,
        totalCost: p.cost * it.qty,
        user: sale.sellerName || _senderName || "Otro equipo",
        saleId: sale.id,
        ticketNumber: sale.ticketNumber,
        reason: `Venta Ticket #${sale.ticketNumber}`,
        notes: `Venta hecha en otro equipo${_senderName ? ` (${_senderName})` : ""} - Ticket #${sale.ticketNumber} (${paymentMethodLabel(sale.paymentMethod)})`,
      });
      return { ...p, stock: nextStock };
    });

    _state = {
      ..._state,
      sales: [stripSaleImages(sale), ..._state.sales],
      products: updatedProducts,
      movements: saleMovements.length ? [...saleMovements, ..._state.movements] : _state.movements,
      ticketSequence: Math.max(_state.ticketSequence, (sale.ticketNumber || 0) + 1),
    };
    emit();
    checkAndNotifyStockBreaches(prevProducts, updatedProducts);
  },

  applyRemoteStock(productId: string, stock: number) {
    if (!productId || stock === undefined) return;
    const prevProducts = _state.products;
    const cur = _state.products.find((p) => p.id === productId);
    const settled = cur ? settlePendingSales(_state.movements, productId, cur.stock, stock) : { movements: _state.movements, prev: 0 };
    const mov = cur ? syncStockMovement(cur, settled.prev, stock) : null;
    const updatedProducts = _state.products.map((p) =>
      p.id === productId ? { ...p, stock: Math.max(0, stock) } : p
    );
    _state = { ..._state, products: updatedProducts, movements: mov ? [mov, ...settled.movements] : settled.movements };
    emit();
    checkAndNotifyStockBreaches(prevProducts, updatedProducts);
  },

  applyRemoteProductDelete(productId: string) {
    if (!productId) return;
    if (!_state.products.some((p) => p.id === productId)) return;
    _state = { ..._state, products: _state.products.filter((p) => p.id !== productId) };
    emit();
  },

  applyRemoteProduct(product: Product) {
    if (!product || !product.id) return;
    const cur = _state.products.find((p) => p.id === product.id);
    let updatedProducts: Product[];
    if (cur) {
      updatedProducts = _state.products.map((p) => (p.id === product.id ? product : p));
    } else {
      updatedProducts = [product, ..._state.products];
    }
    const mov = syncStockMovement(product, cur ? cur.stock : 0, product.stock, !cur);
    _state = { ..._state, products: updatedProducts, movements: mov ? [mov, ..._state.movements] : _state.movements };
    emit();
  },

  applyRemoteCategories(categories: Category[]) {
    if (!Array.isArray(categories) || categories.length === 0) return;
    _state = { ..._state, categories };
    emit();
  },

  applyRemoteFullState(remoteState: Partial<AppState>) {
    if (!remoteState) return;
    const syncMovs: Movement[] = [];
    let baseMovs = _state.movements;
    if (remoteState.products && remoteState.products.length > 0) {
      for (const rp of remoteState.products) {
        const cur = _state.products.find((p) => p.id === rp.id);
        let prev = cur ? cur.stock : 0;
        if (cur) {
          const settled = settlePendingSales(baseMovs, rp.id, cur.stock, rp.stock);
          baseMovs = settled.movements;
          prev = settled.prev;
        }
        const mov = syncStockMovement(rp, prev, rp.stock, !cur);
        if (mov) syncMovs.push(mov);
      }
    }
    _state = {
      ..._state,
      movements: syncMovs.length ? [...syncMovs, ...baseMovs] : baseMovs,
      categories: remoteState.categories && remoteState.categories.length > 0 ? remoteState.categories : _state.categories,
      products: remoteState.products && remoteState.products.length > 0 ? remoteState.products : _state.products,
      rates: remoteState.rates ? { ..._state.rates, ...remoteState.rates } : _state.rates,
      openAccounts: remoteState.openAccounts && remoteState.openAccounts.length > 0 ? remoteState.openAccounts : _state.openAccounts,
      business: remoteState.business ? { ..._state.business, ...remoteState.business } : _state.business,
      ticketSequence: remoteState.ticketSequence ? Math.max(_state.ticketSequence, remoteState.ticketSequence) : _state.ticketSequence,
      // Orders and drivers are merged by id (newest wins): a device that does not have them
      // must never wipe the orders of this one.
      deliveries: mergeById(_state.deliveries || [], remoteState.deliveries),
      drivers: mergeById(_state.drivers || [], remoteState.drivers),
      deliverySequence: Math.max(_state.deliverySequence || 100, remoteState.deliverySequence || 0),
      // A device on an older version still sends the demo agencies: clean them on arrival too.
      ...(remoteState.deliveryAgencies
        ? (() => {
            const m = migrateDeliveryAgencies(
              remoteState.deliveryAgencies,
              remoteState.deliveries || _state.deliveries || [],
              // Older devices send no version: their list lacks the presets, so they are added back.
              remoteState.agencyPresetsVersion
            );
            return { deliveryAgencies: m.agencies, agencyPresetsVersion: m.version };
          })()
        : {}),
      expenses: Array.isArray(remoteState.expenses) ? mergeExpenses(_state.expenses, remoteState.expenses) : _state.expenses,
      rigSettings: remoteState.rigSettings || _state.rigSettings,
    };
    emit();
  },

  // --- EXPENSES (Registro de Ingresos y Gastos) ---
  addExpense(data: Omit<Expense, "id" | "createdAt">): Expense {
    const e: Expense = {
      ...data,
      amount: roundCurrency(Math.max(0, Number(data.amount) || 0)),
      id: "gas_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
      createdAt: Date.now(),
      user: data.user || currentUserName("Administrador"),
    };
    _state = { ..._state, expenses: mergeExpenses(_state.expenses, [e]) };
    emit();
    syncService.broadcastExpense(e);
    return e;
  },

  updateExpense(id: string, updates: Partial<Expense>) {
    const cur = (_state.expenses || []).find((e) => e.id === id);
    if (!cur) return;
    logAudit("gasto_editado", `${auditDay(cur.date)} · ${cur.description || cur.category}: ${cur.amount} → ${updates.amount ?? cur.amount}`, currentUserName("Administrador"));
    const next: Expense = {
      ...cur,
      ...updates,
      id,
      amount: updates.amount !== undefined ? roundCurrency(Math.max(0, Number(updates.amount) || 0)) : cur.amount,
      updatedAt: Date.now(),
    };
    if (!next.receiptImage) delete next.receiptImage;
    // Replaced directly (not merged): merging would keep a receipt photo that the user removed
    _state = { ..._state, expenses: (_state.expenses || []).map((e) => (e.id === id ? next : e)) };
    emit();
    syncService.broadcastExpense(next);
  },

  deleteExpense(id: string) {
    const cur = (_state.expenses || []).find((e) => e.id === id);
    if (cur) logAudit("gasto_eliminado", `${auditDay(cur.date)} · ${cur.description || cur.category} · ${cur.amount} CUP`, currentUserName("Administrador"));
    _state = { ..._state, expenses: (_state.expenses || []).filter((e) => e.id !== id) };
    emit();
    syncService.broadcastExpenseDelete(id);
  },

  applyRemoteExpense(e: Expense) {
    _state = { ..._state, expenses: mergeExpenses(_state.expenses, [e]) };
    emit();
  },

  applyRemoteExpenseDelete(id: string) {
    _state = { ..._state, expenses: (_state.expenses || []).filter((e) => e.id !== id) };
    emit();
  },

  setRigSettings(settings: RigSettings) {
    const prev = _state.rigSettings as any;
    if (JSON.stringify(prev || null) !== JSON.stringify(settings)) {
      logAudit("perfil_fiscal", `Perfil: ${settings.profile ?? "personalizado"} · ${settings.taxes.filter((t) => t.enabled).map((t) => `${t.label} ${t.percent}%`).join(", ")}`, currentUserName("Administrador"));
    }
    _state = { ..._state, rigSettings: settings };
    emit();
  },

  // --- DELIVERIES & FLEET ACTIONS ---
  /**
   * A home-delivery order becomes a real sale when it is marked «Entregado»: ticket, stock out,
   * Cierre / IPV / RIG. The delivery fee is a separate line (a service, not an inventory product);
   * the tip belongs to the courier and is not business income. Returns the sale id.
   */
  createSaleForDelivery(orderId: string): string | undefined {
    const order = (_state.deliveries || []).find((o) => o.id === orderId);
    if (!order || !order.items.length && !order.deliveryFee) return undefined;
    const linked = order.linkedSaleId ? _state.sales.find((s) => s.id === order.linkedSaleId) : undefined;
    if (linked && linked.paymentStatus !== "CANCELADO") return linked.id;
    const items: SaleItem[] = order.items
      .filter((it) => (Number(it.qty) || 0) > 0)
      .map((it, i) => {
        const p = it.productId ? _state.products.find((x) => x.id === it.productId) : undefined;
        return {
          productId: p ? p.id : `envio_libre_${i}`,
          name: p ? p.name : it.name,
          emoji: p?.emoji || it.emoji,
          unit: p?.unit || it.unit || "u",
          qty: Number(it.qty) || 0,
          price: Number(it.price) || 0,
          cost: p ? Number(p.cost) || 0 : 0,
        };
      });
    if ((Number(order.deliveryFee) || 0) > 0) {
      items.push({ productId: "envio_tarifa", name: `Servicio de envío (pedido #${order.orderNumber})`, emoji: "🛵", unit: "servicio", qty: 1, price: Number(order.deliveryFee) || 0, cost: 0 });
    }
    const total = items.reduce((a, it) => a + it.price * it.qty, 0);
    const tip = Number(order.tip) || 0;
    const sale = actions.registerSale({
      items,
      subtotal: total,
      total,
      paymentMethod: order.paymentMethod,
      paymentStatus: order.paymentStatus === "COMPLETADO" ? "COMPLETADO" : "PENDIENTE",
      cashPaid: order.paymentMethod === "cash" && order.paymentStatus === "COMPLETADO" ? total : undefined,
      change: order.paymentMethod === "cash" && order.paymentStatus === "COMPLETADO" ? 0 : undefined,
      currency: "CUP",
      notes: `Pedido a domicilio #${order.orderNumber} · ${order.customerName || "cliente"}${order.driverName ? ` · repartidor: ${order.driverName}` : order.agencyName ? ` · agencia: ${order.agencyName}` : ""}${tip > 0 ? ` · propina de ${tip} CUP para el repartidor (no incluida)` : ""}`,
      keepAccounts: true,
      deliveryOrderId: order.id,
    });
    _state = { ..._state, deliveries: (_state.deliveries || []).map((o) => (o.id === orderId ? { ...o, linkedSaleId: sale.id } : o)) };
    emit();
    return sale.id;
  },

  /** The order went back from «Entregado» or was cancelled: its sale is annulled and the goods return to stock. */
  annulSaleForDelivery(orderId: string, reason: string) {
    const order = (_state.deliveries || []).find((o) => o.id === orderId);
    if (!order?.linkedSaleId) return;
    const sale = _state.sales.find((s) => s.id === order.linkedSaleId);
    if (sale && sale.paymentStatus !== "CANCELADO") actions.annulSale(sale.id, reason, true, false);
    _state = { ..._state, deliveries: (_state.deliveries || []).map((o) => (o.id === orderId ? { ...o, linkedSaleId: undefined } : o)) };
    emit();
  },

  addDeliveryOrder(orderData: Partial<DeliveryOrder> & { customerName: string; customerAddress: string; items: DeliveryOrderItem[] }): DeliveryOrder {
    // Never reuse an order number: also look at the orders and at the «pedido #N» of delivery sales
    const seq =
      Math.max(
        _state.deliverySequence || 100,
        ...(_state.deliveries || []).map((d) => Number(d.orderNumber) || 0),
        ..._state.sales
          .filter((s) => s.deliveryOrderId)
          .flatMap((s) => s.items.map((it) => Number((/pedido #(\d+)/.exec(it.name || "") || [])[1]) || 0))
      ) + 1;
    const itemsSubtotal = orderData.items.reduce((acc, it) => acc + (it.price * it.qty), 0);
    const deliveryFee = orderData.deliveryFee || 0;
    const tip = orderData.tip || 0;
    const total = orderData.total !== undefined ? orderData.total : (itemsSubtotal + deliveryFee + tip);

    const newOrder: DeliveryOrder = {
      id: "del_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6),
      orderNumber: seq,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      customerName: orderData.customerName,
      customerPhone: orderData.customerPhone || "",
      customerAddress: orderData.customerAddress,
      customerLocationUrl: orderData.customerLocationUrl,
      notes: orderData.notes,
      status: orderData.status || "NUEVO",
      items: orderData.items,
      itemsSubtotal,
      deliveryFee,
      tip,
      total,
      paymentMethod: orderData.paymentMethod || "cash",
      paymentStatus: orderData.paymentStatus || "PENDIENTE",
      assignmentType: orderData.assignmentType || "UNASSIGNED",
      driverId: orderData.driverId,
      driverName: orderData.driverName,
      agencyId: orderData.agencyId,
      agencyName: orderData.agencyName,
      trackingCode: orderData.trackingCode,
      estimatedMinutes: orderData.estimatedMinutes || 25,
      dispatchedAt: orderData.status === "EN_RUTA" ? Date.now() : undefined,
      deliveredAt: orderData.status === "ENTREGADO" ? Date.now() : undefined,
      source: orderData.source || "MANUAL",
      whatsappRawText: orderData.whatsappRawText,
    };

    const currentDeliveries = _state.deliveries || [];
    _state = {
      ..._state,
      deliveries: [newOrder, ...currentDeliveries],
      deliverySequence: seq,
    };

    if (newOrder.driverId && (newOrder.status === "EN_RUTA" || newOrder.status === "LISTO")) {
      const drivers = _state.drivers || [];
      _state.drivers = drivers.map((d) =>
        d.id === newOrder.driverId
          ? {
              ...d,
              status: newOrder.status === "EN_RUTA" ? "ON_ROUTE" : d.status,
              activeDeliveriesCount: d.activeDeliveriesCount + 1,
            }
          : d
      );
    }

    emit();
    if (newOrder.status === "ENTREGADO") actions.createSaleForDelivery(newOrder.id);
    return newOrder;
  },

  updateDeliveryOrder(id: string, updates: Partial<DeliveryOrder>) {
    const currentDeliveries = _state.deliveries || [];
    _state = {
      ..._state,
      deliveries: currentDeliveries.map((order) => {
        if (order.id !== id) return order;
        const updated = { ...order, ...updates, updatedAt: Date.now() };
        if (updates.items || updates.deliveryFee !== undefined || updates.tip !== undefined) {
          const itemsSubtotal = (updates.items || order.items).reduce((acc, it) => acc + (it.price * it.qty), 0);
          const deliveryFee = updates.deliveryFee !== undefined ? updates.deliveryFee : order.deliveryFee;
          const tip = updates.tip !== undefined ? updates.tip : (order.tip || 0);
          updated.itemsSubtotal = itemsSubtotal;
          updated.deliveryFee = deliveryFee;
          updated.tip = tip;
          updated.total = itemsSubtotal + deliveryFee + tip;
        }
        return updated;
      }),
    };
    emit();
    const after = (_state.deliveries || []).find((o) => o.id === id);
    if (!after?.linkedSaleId) return;
    if (updates.items || updates.deliveryFee !== undefined || updates.paymentMethod) {
      // A delivered order was changed: its sale is redone so the ticket, stock and Cierre match
      actions.annulSaleForDelivery(id, `Pedido a domicilio #${after.orderNumber} modificado`);
      actions.createSaleForDelivery(id);
    } else if (updates.paymentStatus) {
      const sale = _state.sales.find((s) => s.id === after.linkedSaleId);
      const st: PaymentStatus = updates.paymentStatus === "COMPLETADO" ? "COMPLETADO" : "PENDIENTE";
      if (sale && sale.paymentStatus !== "CANCELADO" && sale.paymentStatus !== st) {
        if (st === "COMPLETADO") actions.markSaleCollected(sale.id);
        else {
          actions.updateSalePaymentStatus(sale.id, st);
          _state = { ..._state, sales: _state.sales.map((x) => (x.id === sale.id ? { ...x, cashPaid: undefined, change: undefined } : x)) };
          emit();
        }
      }
    }
  },

  updateDeliveryStatus(
    id: string,
    status: DeliveryStatus,
    driverId?: string,
    agencyId?: string,
    trackingCode?: string
  ) {
    const currentDeliveries = _state.deliveries || [];
    const targetOrder = currentDeliveries.find((o) => o.id === id);
    if (!targetOrder) return;

    let driverName = targetOrder.driverName;
    let agencyName = targetOrder.agencyName;
    let assignmentType = targetOrder.assignmentType;

    if (driverId) {
      const driver = (_state.drivers || []).find((d) => d.id === driverId);
      if (driver) {
        driverName = driver.name;
        assignmentType = "DRIVER";
      }
    } else if (agencyId) {
      const agency = (_state.deliveryAgencies || []).find((a) => a.id === agencyId);
      if (agency) {
        agencyName = agency.name;
        assignmentType = "AGENCY";
      }
    }

    const dispatchedAt = status === "EN_RUTA" ? (targetOrder.dispatchedAt || Date.now()) : targetOrder.dispatchedAt;
    const deliveredAt = status === "ENTREGADO" ? (targetOrder.deliveredAt || Date.now()) : targetOrder.deliveredAt;

    if (status === "ENTREGADO" && targetOrder.status !== "ENTREGADO") {
      const activeDriverId = driverId || targetOrder.driverId;
      if (activeDriverId) {
        const drivers = _state.drivers || [];
        _state.drivers = drivers.map((d) => {
          if (d.id === activeDriverId) {
            return {
              ...d,
              status: "AVAILABLE",
              activeDeliveriesCount: Math.max(0, d.activeDeliveriesCount - 1),
              totalCompletedDeliveries: d.totalCompletedDeliveries + 1,
              totalFeesEarned: d.totalFeesEarned + targetOrder.deliveryFee,
              totalTipsEarned: d.totalTipsEarned + (targetOrder.tip || 0),
            };
          }
          return d;
        });
      }

      const activeAgencyId = agencyId || targetOrder.agencyId;
      if (activeAgencyId) {
        const agencies = _state.deliveryAgencies || [];
        _state.deliveryAgencies = agencies.map((a) => {
          if (a.id === activeAgencyId) {
            return {
              ...a,
              totalOrdersDispatched: a.totalOrdersDispatched + 1,
            };
          }
          return a;
        });
      }
    }

    _state = {
      ..._state,
      deliveries: currentDeliveries.map((o) =>
        o.id === id
          ? {
              ...o,
              status,
              driverId: driverId !== undefined ? driverId : o.driverId,
              driverName,
              agencyId: agencyId !== undefined ? agencyId : o.agencyId,
              agencyName,
              trackingCode: trackingCode !== undefined ? trackingCode : o.trackingCode,
              assignmentType,
              dispatchedAt,
              deliveredAt,
              updatedAt: Date.now(),
            }
          : o
      ),
    };
    emit();
    // Delivered → it is a sale (stock, Cierre, IPV). Leaving «Entregado» (cancelled or sent back) → the sale is annulled.
    if (status === "ENTREGADO") actions.createSaleForDelivery(id);
    else if (targetOrder.linkedSaleId) {
      actions.annulSaleForDelivery(
        id,
        status === "CANCELADO" ? `Pedido a domicilio #${targetOrder.orderNumber} cancelado` : `Pedido a domicilio #${targetOrder.orderNumber} devuelto a «${status}»`
      );
    }
  },

  /** Removes every delivered or cancelled order. Returns how many were removed. */
  deleteFinishedDeliveries(): number {
    const current = _state.deliveries || [];
    const kept = current.filter((o) => o.status !== "ENTREGADO" && o.status !== "CANCELADO");
    const removed = current.length - kept.length;
    if (removed > 0) {
      _state = { ..._state, deliveries: kept };
      emit();
    }
    return removed;
  },

  deleteDeliveryOrder(id: string) {
    const currentDeliveries = _state.deliveries || [];
    _state = {
      ..._state,
      deliveries: currentDeliveries.filter((o) => o.id !== id),
    };
    emit();
  },

  // Drivers Management
  addDeliveryDriver(driverData: Omit<DeliveryDriver, "id" | "createdAt" | "activeDeliveriesCount" | "totalCompletedDeliveries" | "totalFeesEarned" | "totalTipsEarned">): DeliveryDriver {
    const newDriver: DeliveryDriver = {
      ...driverData,
      id: "drv_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6),
      activeDeliveriesCount: 0,
      totalCompletedDeliveries: 0,
      totalFeesEarned: 0,
      totalTipsEarned: 0,
      createdAt: Date.now(),
    };
    const currentDrivers = _state.drivers || [];
    _state = {
      ..._state,
      drivers: [...currentDrivers, newDriver],
    };
    emit();
    return newDriver;
  },

  updateDeliveryDriver(id: string, updates: Partial<DeliveryDriver>) {
    const currentDrivers = _state.drivers || [];
    _state = {
      ..._state,
      drivers: currentDrivers.map((d) => (d.id === id ? { ...d, ...updates } : d)),
    };
    emit();
  },

  deleteDeliveryDriver(id: string) {
    const currentDrivers = _state.drivers || [];
    _state = {
      ..._state,
      drivers: currentDrivers.filter((d) => d.id !== id),
    };
    emit();
  },

  setDriverStatus(id: string, status: DriverStatus) {
    const currentDrivers = _state.drivers || [];
    _state = {
      ..._state,
      drivers: currentDrivers.map((d) => (d.id === id ? { ...d, status } : d)),
    };
    emit();
  },

  resetDriverEarnings(id: string) {
    const currentDrivers = _state.drivers || [];
    _state = {
      ..._state,
      drivers: currentDrivers.map((d) => (d.id === id ? { ...d, totalFeesEarned: 0, totalTipsEarned: 0 } : d)),
    };
    emit();
  },

  // Agencies Management
  addDeliveryAgency(agencyData: Omit<DeliveryAgency, "id" | "createdAt" | "totalOrdersDispatched">): DeliveryAgency {
    const newAgency: DeliveryAgency = {
      ...agencyData,
      id: "ag_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6),
      totalOrdersDispatched: 0,
      createdAt: Date.now(),
    };
    const currentAgencies = _state.deliveryAgencies || [];
    _state = {
      ..._state,
      deliveryAgencies: [...currentAgencies, newAgency],
    };
    emit();
    return newAgency;
  },

  updateDeliveryAgency(id: string, updates: Partial<DeliveryAgency>) {
    const currentAgencies = _state.deliveryAgencies || [];
    _state = {
      ..._state,
      deliveryAgencies: currentAgencies.map((a) => (a.id === id ? { ...a, ...updates } : a)),
    };
    emit();
  },

  deleteDeliveryAgency(id: string) {
    const currentAgencies = _state.deliveryAgencies || [];
    _state = {
      ..._state,
      deliveryAgencies: currentAgencies.filter((a) => a.id !== id),
    };
    emit();
  },
};

// Wire SyncService listeners to store actions
if (typeof window !== "undefined") {
  syncService.onRemoteAccount(({ account, senderName }) => {
    actions.applyRemoteAccountUpdate(account, senderName);
  });
  syncService.onRemoteAccountDelete(({ accountId }) => {
    actions.applyRemoteAccountDelete(accountId);
  });
  syncService.onRemoteSale(({ sale, senderName }) => {
    actions.applyRemoteSale(sale, senderName);
  });
  syncService.onRemoteStock(({ productId, stock }) => {
    actions.applyRemoteStock(productId, stock);
  });
  syncService.onRemoteProduct(({ product }) => {
    actions.applyRemoteProduct(product);
  });
  syncService.onRemoteProductDelete(({ productId }) => {
    actions.applyRemoteProductDelete(productId);
  });
  syncService.onRemoteCategories(({ categories }) => {
    actions.applyRemoteCategories(categories);
  });
  syncService.onRemoteExpense(({ expense }) => actions.applyRemoteExpense(expense));
  syncService.onRemoteExpenseDelete(({ id }) => actions.applyRemoteExpenseDelete(id));
  syncService.onRemoteSaleAnnul(({ saleId, annul }) => actions.applyRemoteSaleAnnul(saleId, annul));
  syncService.onRemoteSalePayment(({ saleId, status, gatewayReference }) => actions.applyRemoteSalePayment(saleId, status, gatewayReference));
  syncService.setSalesProvider(() => _state.sales);
  syncService.onRemoteSalesBatch(({ sales }) => {
    for (const id of actions.mergeSalesFromPrimary(sales)) {
      const s = _state.sales.find((x) => x.id === id);
      if (s && s.paymentStatus === "COMPLETADO") {
        syncService.broadcastSalePayment(id, "COMPLETADO", s.gatewayReference);
        continue;
      }
      if (s && s.annulledAt) {
        syncService.broadcastSaleAnnul(id, {
          annulledAt: s.annulledAt,
          annulledBy: s.annulledBy || "",
          annulReason: s.annulReason || "",
          ...(s.refundedCash ? { refundedCash: s.refundedCash } : {}),
        });
      }
    }
  });
  syncService.onRemoteSnapshot(({ state }) => {
    actions.applyRemoteFullState(state);
  });
  syncService.onStateRequested(() => {
    syncService.broadcastFullStateSnapshot(_state);
  });
  // Auto-start sync service on load
  setTimeout(() => {
    syncService.start();
  }, 100);
}

export function useTicket() {
  const store = useStore();
  const accounts = store.openAccounts || [];
  let active = accounts.find((a) => a.id === store.activeAccountId);
  if (!active && accounts.length > 0) {
    active = accounts[0];
  }
  const currentAccount = active || {
    id: "acc_1",
    name: "Cuenta 1",
    items: [],
    discount: 0,
    createdAt: Date.now(),
  };

  const items = currentAccount.items || [];
  const discount = roundCurrency(currentAccount.discount || 0);
  const subtotal = roundCurrency(items.reduce((a, b) => a + (b.qty * (b.price || 0)), 0));
  const total = Math.max(0, roundCurrency(subtotal - discount));

  const add = useCallback((p: Product, qtyToAdd = 1) => {
    actions.addItemToActiveAccount(p, qtyToAdd);
  }, []);

  const setItemQty = useCallback((id: string, qty: number) => {
    actions.setItemQtyInActiveAccount(id, qty);
  }, []);

  const dec = useCallback((id: string) => {
    actions.decItemInActiveAccount(id);
  }, []);

  const remove = useCallback((id: string) => {
    actions.removeItemFromActiveAccount(id);
  }, []);

  const clear = useCallback(() => {
    actions.clearActiveAccount();
  }, []);

  const setDiscount = useCallback((d: number) => {
    actions.setDiscountInActiveAccount(d);
  }, []);

  const setNotes = useCallback((n: string) => {
    actions.setNotesInActiveAccount(n);
  }, []);

  const setCustomerName = useCallback((n: string) => {
    actions.setCustomerNameInActiveAccount(n);
  }, []);

  const createAccount = useCallback((name?: string) => {
    return actions.createAccount(name);
  }, []);

  const switchAccount = useCallback((id: string) => {
    actions.setActiveAccount(id);
  }, []);

  const renameAccount = useCallback((id: string, name: string) => {
    actions.renameAccount(id, name);
  }, []);

  const deleteAccount = useCallback((id: string) => {
    actions.deleteAccount(id);
  }, []);

  return {
    account: currentAccount,
    accounts,
    activeAccountId: currentAccount.id,
    items,
    add,
    dec,
    setItemQty,
    remove,
    clear,
    subtotal,
    discount,
    setDiscount,
    total,
    notes: currentAccount.notes || "",
    setNotes,
    customerName: currentAccount.customerName || "",
    setCustomerName,
    createAccount,
    switchAccount,
    renameAccount,
    deleteAccount,
  };
}
