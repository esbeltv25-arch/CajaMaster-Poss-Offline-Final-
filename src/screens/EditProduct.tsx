import { useState, useEffect, type ReactNode, useRef, type ChangeEvent } from "react";
import { saveProductDraftForCamera, useRestoredCameraPhoto, consumeRestoredCameraPhoto, type ProductDraft } from "../services/productDraft";
import { allowLeavingApp, leftAppDone } from "../services/userSession";
import { NumericInput } from "../components/NumericInput";
import { actions, useStore } from "../store";
import { TopBar } from "../components/Layout";
import {
  IconCamera,
  IconPlus,
  IconMinus,
  IconCheck,
  IconEdit,
  IconTrash,
  IconImage,
  IconBarcode,
  IconSparkles,
} from "../components/Icons";
import { CameraCaptureModal } from "../components/CameraCaptureModal";
import { CategoryManagerModal } from "../components/CategoryManagerModal";
import { compressImage } from "../utils/imageUtils";
import { suggestProductDetails, hasGeminiApiKey } from "../services/geminiService";
import type { Product } from "../types";
import { BarcodeScannerModal } from "../components/BarcodeScannerModal";
import { barcodeOwner } from "../services/barcodeScan";

const EMOJI_PALETTE = [
  "☕", "🥤", "🥖", "🍗", "🍕", "🍦", "💧", "🍪", "🥪", "🍂",
  "🥭", "🍫", "🍎", "🍌", "🥑", "🥩", "🧀", "🍞", "🧁", "🍰",
  "🍺", "🍷", "🍸", "🍹", "🧼", "🧴", "🍬", "🥚", "🥫", "🚬",
  "📦", "💼", "🛠️", "⚡", "🔩", "📋", "👕", "👟", "🔧", "✂️",
  "💻", "🖥️", "📱", "⌨️", "🖱️", "💾", "🔋", "🔌", "🖨️", "📡",
  "🎧", "🔊", "🎙️", "📷", "📺", "📻", "🎬", "🎮",
  "💡", "🛋️", "🛏️", "🪴", "⏰", "🔨", "🪚", "🪛", "🧰", "🚪", "🪑", "🔑", "🎨", "🧱",
  "🧹", "🧻", "🪥", "🧽", "🧺", "🪣", "🚿",
  "🛒", "🏷️", "📚", "🎒", "🧸", "⚽", "🏀", "👓", "💍", "⌚", "🎁", "🛍️",
  "👗", "🥾", "🧢", "💈", "💅", "💄", "🩺", "🩹", "🚕", "🚗", "🚲", "🛵", "🏍️", "🚚"
];

const COLORS = [
  "#0E3A2F", "#6B3F1D", "#C0392B", "#D4A24E", "#A0522D",
  "#E67E22", "#F1C40F", "#3498DB", "#8E44AD", "#16A085",
  "#E84393", "#5D4037", "#1E293B", "#059669"
];

const UNITS_OF_MEASURE = [
  { value: "u", label: "u (Unidades / Piezas)" },
  { value: "porción", label: "porción (Porción / Ración)" },
  { value: "kg", label: "kg (Kilogramos)" },
  { value: "g", label: "g (Gramos)" },
  { value: "lb", label: "lb (Libras)" },
  { value: "oz", label: "oz (Onzas)" },
  { value: "L", label: "L (Litros)" },
  { value: "ml", label: "ml (Mililitros)" },
  { value: "servicio", label: "servicio (Servicio Profesional)" },
  { value: "hora", label: "hora (Tarifa por Hora)" },
  { value: "pq", label: "pq (Paquete)" },
  { value: "caja", label: "caja (Caja / Bulto)" },
  { value: "par", label: "par (Par)" },
  { value: "m", label: "m (Metros)" },
];

export function EditProductScreen({
  initial: initialProp,
  draft,
  preset,
  onClose,
}: {
  initial?: Product;
  /** Values for a new product (e.g. the barcode just scanned). */
  preset?: Partial<Product>;
  /** Form saved before the camera when Android closed the app (reopened at start-up). */
  draft?: ProductDraft;
  onClose: () => void;
}) {
  const store = useStore();
  const categories = store.categories || [];
  const draftProduct = draft?.productId ? (store.products || []).find((p) => p.id === draft.productId) : undefined;
  const baseProduct = initialProp ?? draftProduct;
  // Form values: the saved draft (if any) over the product being edited
  const initial: Partial<Product> | undefined = draft
    ? { ...(baseProduct || {}), ...draft.fields }
    : baseProduct ?? (preset ? { ...preset } : undefined);

  const isNew = !baseProduct;
  const [name, setName] = useState(initial?.name ?? "");
  const [category, setCategory] = useState(
    initial?.category ?? (categories[0]?.name || "General")
  );
  const [stock, setStock] = useState(initial?.stock ?? 1);
  const [cost, setCost] = useState<number>(initial?.cost ?? 0);
  const [price, setPrice] = useState<number>(initial?.price ?? 0);
  const [unit, setUnit] = useState(initial?.unit ?? "u");
  const [barcode, setBarcode] = useState(initial?.barcode ?? "");
  const [scanOpen, setScanOpen] = useState(false);
  // New product: optional expiry date and lot of the initial stock
  const [initialExpiry, setInitialExpiry] = useState("");
  const [initialLot, setInitialLot] = useState("");
  const duplicateOwner = barcode.trim() ? barcodeOwner(store.products || [], barcode, initial?.id) : undefined;
  const [active, setActive] = useState(initial?.active ?? true);
  const [emoji, setEmoji] = useState(initial?.emoji ?? "📦");
  const [image, setImage] = useState<string | undefined>(initial?.image);
  const [color, setColor] = useState(initial?.color ?? "#0E3A2F");
  const [lowAlert, setLowAlert] = useState(initial?.lowStockAlert ?? 5);

  // Photo taken while Android had closed the app: arrives after the app restarts
  const restoredPhoto = useRestoredCameraPhoto();
  const [restoredToast, setRestoredToast] = useState<string | null>(
    draft ? "Se recuperó el producto que estabas creando antes de abrir la cámara." : null
  );
  useEffect(() => {
    if (!restoredPhoto) return;
    let cancelled = false;
    (async () => {
      try {
        const blob = await (await fetch(restoredPhoto)).blob();
        const compressed = await compressImage(blob, 600, 600, 0.85);
        if (!cancelled) {
          setImage(compressed);
          setRestoredToast("✓ Foto recuperada.");
        }
      } catch (e) {
        console.error("Error recovering camera photo", e);
      } finally {
        consumeRestoredCameraPhoto();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [restoredPhoto]);
  useEffect(() => {
    if (!restoredToast) return;
    const t = setTimeout(() => setRestoredToast(null), 5000);
    return () => clearTimeout(t);
  }, [restoredToast]);

  const [showCameraModal, setShowCameraModal] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [isSuggestingAI, setIsSuggestingAI] = useState(false);
  const [aiSuggestionToast, setAiSuggestionToast] = useState<string | null>(null);
  const filePickerRef = useRef<HTMLInputElement | null>(null);

  const hasAiKey = hasGeminiApiKey();

  const handleSuggestWithAI = async () => {
    if (!name.trim()) {
      setAiSuggestionToast("Escribe primero el nombre del producto.");
      setTimeout(() => setAiSuggestionToast(null), 2500);
      return;
    }
    if (!hasAiKey) {
      setAiSuggestionToast("Configura la Inteligencia Artificial en Ajustes para usar la IA.");
      setTimeout(() => setAiSuggestionToast(null), 3500);
      return;
    }

    setIsSuggestingAI(true);
    try {
      const existingCatNames = categories.map((c) => c.name);
      const suggestion = await suggestProductDetails(name, existingCatNames, store.business?.name);

      if (suggestion.category) {
        setCategory(suggestion.category);
      }
      if (suggestion.emoji) setEmoji(suggestion.emoji);
      if (suggestion.color) setColor(suggestion.color);
      if (suggestion.unit) setUnit(suggestion.unit);
      if (suggestion.suggestedPrice && price === 0) setPrice(suggestion.suggestedPrice);
      if (suggestion.suggestedCost && cost === 0) setCost(suggestion.suggestedCost);

      setAiSuggestionToast(`✨ ¡Completado con IA! (${suggestion.emoji} ${suggestion.category})`);
    } catch (err: any) {
      setAiSuggestionToast(err.message || "Error al consultar a la IA.");
    } finally {
      setIsSuggestingAI(false);
      setTimeout(() => setAiSuggestionToast(null), 3000);
    }
  };

  const margin = price > 0 && cost > 0 ? ((price - cost) / price) * 100 : 0;
  const profit = price - cost;

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    leftAppDone();
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImage(file, 600, 600, 0.85);
      setImage(dataUrl);
    } catch (err) {
      console.error("Error processing image upload", err);
    }
  };

  const handleGenerateSku = () => {
    const randomCode = "SKU-" + Math.floor(100000 + Math.random() * 900000);
    setBarcode(randomCode);
  };

  function save() {
    if (!name.trim()) return;
    const finalCategory = category.trim() || categories[0]?.name || "General";

    const p: Product = {
      id: initial?.id ?? "p_" + Date.now(),
      name: name.trim(),
      category: finalCategory,
      stock: Math.max(0, Math.floor(stock)),
      cost: Math.max(0, cost),
      price: Math.max(0, price),
      unit,
      active,
      emoji,
      image,
      color,
      barcode: barcode.trim() || undefined,
      lowStockAlert: Math.max(0, Math.floor(lowAlert)),
      createdAt: initial?.createdAt ?? Date.now(),
    };
    actions.addOrUpdateProduct(p, isNew, isNew ? { expiryDate: initialExpiry || undefined, lot: initialLot } : undefined);
    onClose();
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-transparent">
      <TopBar
        title={isNew ? "Nuevo Producto / Servicio" : "Ficha de Producto"}
        subtitle="Registro de catálogo e inventario"
        onBack={onClose}
      />

      <div className="flex-1 overflow-y-auto px-4 md:px-6 pb-8 space-y-4 text-slate-800">
        {/* Visual Media Card (Camera & Photo / Emoji) */}
        <div className="flex flex-col items-center gap-3 pt-2">
          <div className="relative group">
            <div
              className="w-36 h-36 rounded-3xl overflow-hidden shadow-xl border-4 border-white flex items-center justify-center relative bg-slate-900"
              style={{
                background: image
                  ? "#0F172A"
                  : `linear-gradient(135deg, ${color}35, ${color}70)`,
              }}
            >
              {image ? (
                <img
                  src={image}
                  alt="Foto de producto"
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <span className="text-6xl select-none">{emoji}</span>
              )}
            </div>

            {/* Quick remove photo button if image exists */}
            {image && (
              <button
                onClick={() => setImage(undefined)}
                className="absolute -top-2 -right-2 w-8 h-8 rounded-full bg-rose-600 text-white flex items-center justify-center shadow-lg hover:bg-rose-700 transition cursor-pointer"
                title="Quitar foto"
              >
                <IconTrash size={14} />
              </button>
            )}
          </div>

          {/* Media Capture Action Buttons */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowCameraModal(true)}
              className="px-3.5 py-2 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs flex items-center gap-1.5 shadow-xs transition active:scale-95 cursor-pointer"
            >
              <IconCamera size={16} /> Tomar Foto
            </button>

            <button
              onClick={() => { allowLeavingApp(); filePickerRef.current?.click(); }}
              className="p-2 rounded-2xl neu-sm text-slate-700 hover:text-slate-950 transition cursor-pointer"
              title="Subir imagen desde archivo"
            >
              <IconImage size={18} />
            </button>

            <button
              onClick={() => setShowEmojiPicker(true)}
              className="p-2 rounded-2xl neu-sm text-slate-700 hover:text-slate-950 transition cursor-pointer"
              title="Elegir icono / emoji representativo"
            >
              <IconEdit size={18} />
            </button>
          </div>

          <input
            ref={filePickerRef}
            type="file"
            accept="image/png,image/jpeg,image/jpg,image/webp,image/gif"
            onChange={handleFileUpload}
            className="hidden"
          />
        </div>

        {/* Active Toggle Switch */}
        <div className="flex justify-center">
          <button
            onClick={() => setActive(!active)}
            className={`px-4 py-1.5 rounded-full text-xs font-bold tracking-wide flex items-center gap-2 transition cursor-pointer ${
              active
                ? "bg-emerald-100 text-emerald-900 border border-emerald-300"
                : "bg-rose-100 text-rose-900 border border-rose-300"
            }`}
          >
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                active ? "bg-emerald-600 animate-pulse" : "bg-rose-600"
              }`}
            />
            PRODUCTO {active ? "ACTIVO PARA VENTA" : "INACTIVO (OCULTO EN CAJA)"}
          </button>
        </div>

        {aiSuggestionToast && (
          <div className="p-3 bg-purple-900 text-white font-extrabold text-xs rounded-2xl flex items-center justify-between shadow-lg animate-pop">
            <span>{aiSuggestionToast}</span>
            <button
              type="button"
              onClick={() => setAiSuggestionToast(null)}
              className="text-xs text-purple-300 font-bold"
            >
              ✕
            </button>
          </div>
        )}

        {/* Product Name & AI Autocomplete Button */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-[11px] tracking-widest font-extrabold text-slate-500 uppercase">
              NOMBRE DEL PRODUCTO / SERVICIO *
            </label>
            <button
              type="button"
              onClick={handleSuggestWithAI}
              disabled={isSuggestingAI}
              className={`text-[11px] font-black flex items-center gap-1 transition cursor-pointer px-2.5 py-1 rounded-xl active:scale-95 ${
                hasAiKey
                  ? "bg-purple-100 hover:bg-purple-200 text-purple-900 border border-purple-300 shadow-2xs"
                  : "bg-slate-100 text-slate-500 hover:text-slate-700"
              }`}
              title={
                hasAiKey
                  ? "Completar categoría, icono, unidad y margen automáticamente con IA"
                  : "Configura la IA en Ajustes para habilitarla"
              }
            >
              {isSuggestingAI ? (
                <>
                  <div className="w-3 h-3 border-2 border-purple-900 border-t-transparent rounded-full animate-spin" />
                  <span>Analizando...</span>
                </>
              ) : (
                <>
                  <IconSparkles size={12} className={hasAiKey ? "text-purple-700" : "text-slate-400"} />
                  <span>Sugerir con IA</span>
                </>
              )}
            </button>
          </div>
          <div className="neu-inset rounded-2xl flex items-center">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Café Expreso, Camisa Polo, Hamburguesa Especial"
              className="w-full bg-transparent outline-none px-4 h-12 text-[var(--color-ink)] font-extrabold text-sm placeholder:opacity-40"
              autoFocus={isNew}
            />
          </div>
        </div>

        {/* Dynamic Category & Unit */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <div className="flex items-baseline justify-between mb-1">
              <label className="text-[11px] tracking-widest font-extrabold text-slate-500 uppercase">
                CATEGORÍA
              </label>
              <button
                type="button"
                onClick={() => setShowCategoryModal(true)}
                className="text-[10.5px] font-black text-amber-700 hover:text-amber-800 flex items-center gap-0.5 cursor-pointer"
              >
                <span>⚙️ Gestionar</span>
              </button>
            </div>
            <div className="neu-inset rounded-2xl flex items-center pr-2">
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="flex-1 bg-transparent outline-none px-4 h-12 text-[var(--color-ink)] font-bold text-xs appearance-none cursor-pointer"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.icon || "📦"} {c.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setShowCategoryModal(true)}
                className="w-7 h-7 rounded-xl bg-amber-400/90 text-slate-950 font-bold flex items-center justify-center text-xs shrink-0 cursor-pointer shadow-xs"
                title="Añadir nueva categoría"
              >
                +
              </button>
            </div>
          </div>

          <Field label="UNIDAD DE MEDIDA (U/M)">
            <select
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              className="w-full bg-transparent outline-none px-4 h-12 text-[var(--color-ink)] font-bold text-xs appearance-none cursor-pointer"
            >
              {UNITS_OF_MEASURE.map((u) => (
                <option key={u.value} value={u.value}>
                  {u.label}
                </option>
              ))}
            </select>
          </Field>
        </div>

        {/* Stock Level Selector */}
        <div>
          <label className="text-[11px] tracking-widest font-extrabold text-slate-500 mb-1.5 block uppercase">
            STOCK DISPONIBLE EN TIENDA / INVENTARIO
          </label>
          <div className="neu-inset rounded-2xl flex items-center justify-between px-3 h-14">
            <button
              type="button"
              onClick={() => setStock((s) => Math.max(0, s - 1))}
              className="w-10 h-10 rounded-full neu-sm flex items-center justify-center font-bold text-slate-800 cursor-pointer"
            >
              <IconMinus size={16} />
            </button>
            <div className="flex items-baseline gap-2">
              <NumericInput
                
                min="0"
                value={stock}
                onValueChange={(n) => setStock(n)} integer
                className="w-24 text-center bg-transparent outline-none font-extrabold text-2xl text-[var(--color-ink)]"
              />
              <span className="text-xs text-slate-500 font-bold">{unit}</span>
            </div>
            <button
              type="button"
              onClick={() => setStock((s) => s + 1)}
              className="w-10 h-10 rounded-full neu-sm flex items-center justify-center font-bold text-slate-800 dark:text-slate-200 cursor-pointer"
            >
              <IconPlus size={16} />
            </button>
          </div>
          {isNew && stock > 0 && (
            <div className="grid grid-cols-2 gap-2 mt-2">
              <label className="text-[11px] font-bold text-slate-500">
                Caduca el (opcional)
                <input
                  id="input-initial-expiry"
                  type="date"
                  value={initialExpiry}
                  onChange={(e) => setInitialExpiry(e.target.value)}
                  className="mt-1 w-full neu-inset rounded-xl px-3 h-10 bg-transparent outline-none text-xs font-bold text-[var(--color-ink)]"
                />
              </label>
              <label className="text-[11px] font-bold text-slate-500">
                Lote (opcional)
                <input
                  id="input-initial-lot"
                  value={initialLot}
                  onChange={(e) => setInitialLot(e.target.value)}
                  placeholder="Ej. L2304"
                  maxLength={40}
                  className="mt-1 w-full neu-inset rounded-xl px-3 h-10 bg-transparent outline-none text-xs font-bold text-[var(--color-ink)]"
                />
              </label>
            </div>
          )}
        </div>

        {/* Cost & Price in CUP */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="PRECIO DE VENTA (CUP) *" hint="Precio público">
            <div className="flex items-center px-4 h-12 gap-1.5">
              <span className="text-slate-400 font-bold text-xs">CUP</span>
              <NumericInput
                
                min="0"
                step="any"
                value={price || ""}
                onValueChange={(n) => setPrice(n)}
                placeholder="0.00"
                className="flex-1 bg-transparent outline-none font-extrabold text-base text-[var(--color-ink)]"
              />
            </div>
          </Field>

          <Field label="COSTO DE COMPRA (CUP)" hint="Para balance de ganancias">
            <div className="flex items-center px-4 h-12 gap-1.5">
              <span className="text-slate-400 font-bold text-xs">CUP</span>
              <NumericInput
                
                min="0"
                step="any"
                value={cost || ""}
                onValueChange={(n) => setCost(n)}
                placeholder="0.00"
                className="flex-1 bg-transparent outline-none font-extrabold text-base text-[var(--color-ink)]"
              />
            </div>
          </Field>
        </div>

        {/* Profit Margin Preview Card */}
        {price > 0 && (
          <div className="p-3.5 rounded-2xl bg-slate-900 text-white flex items-center justify-between shadow-sm">
            <div>
              <span className="text-[10px] font-black text-slate-400 uppercase block tracking-wider">
                Margen & Ganancia Unitaria
              </span>
              <div className="text-xs font-bold text-slate-200">
                Ganancia neta: <span className="text-emerald-400 font-extrabold">CUP {profit.toFixed(2)}</span>
              </div>
            </div>
            <div className="text-right">
              <span
                className={`inline-block px-2.5 py-1 rounded-xl text-xs font-black ${
                  margin > 35
                    ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                    : margin > 15
                    ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                    : "bg-rose-500/20 text-rose-300 border border-rose-500/40"
                }`}
              >
                {margin.toFixed(1)}% Margen
              </span>
            </div>
          </div>
        )}

        {/* Barcode / SKU with Autogenerate button */}
        <div>
          <div className="flex items-baseline justify-between mb-1">
            <label className="text-[11px] tracking-widest font-extrabold text-slate-500 uppercase">
              CÓDIGO DE BARRAS / SKU (OPCIONAL)
            </label>
            <button
              type="button"
              onClick={handleGenerateSku}
              className="text-[10.5px] font-bold text-amber-700 hover:text-amber-800 flex items-center gap-1 cursor-pointer"
            >
              <IconSparkles size={12} />
              <span>Generar Código</span>
            </button>
          </div>
          <div className="neu-inset rounded-2xl flex items-center px-4 h-12 gap-2">
            <IconBarcode size={18} className="text-slate-400" />
            <input
              id="input-product-barcode"
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              placeholder="Ej. 780123456789 o SKU-84920"
              className="flex-1 min-w-0 bg-transparent outline-none text-[var(--color-ink)] font-mono text-xs font-bold"
            />
            <button
              type="button"
              id="btn-scan-product-barcode"
              onClick={() => setScanOpen(true)}
              className="shrink-0 px-2.5 py-1.5 rounded-xl bg-slate-900 text-white text-[11px] font-bold cursor-pointer"
            >
              📷 Escanear
            </button>
          </div>
          {duplicateOwner && (
            <p id="barcode-duplicate-warning" className="text-[11px] font-bold text-rose-700 px-1">
              ⚠️ Este código ya lo tiene «{duplicateOwner.name}». Cada producto debe tener un código distinto.
            </p>
          )}
          <BarcodeScannerModal
            isOpen={scanOpen}
            onClose={() => setScanOpen(false)}
            onCode={(code) => setBarcode(code)}
            title="Escanear el código del producto"
          />
        </div>

        {/* Low Stock Alert Threshold */}
        <Field label="UMBRAL DE ALERTA (STOCK BAJO)">
          <NumericInput
            
            min="0"
            value={lowAlert}
            onValueChange={(n) => setLowAlert(n)} integer
            className="w-full bg-transparent outline-none px-4 h-12 text-[var(--color-ink)] font-bold text-sm"
          />
        </Field>

        {/* Card Accent Color */}
        <div>
          <label className="text-[11px] tracking-widest font-extrabold text-slate-500 mb-2 block uppercase">
            COLOR DE IDENTIFICACIÓN
          </label>
          <div className="flex gap-2 flex-wrap">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                className={`w-8 h-8 rounded-full border-2 transition cursor-pointer ${
                  color === c
                    ? "border-amber-400 scale-110 shadow-md ring-2 ring-amber-400/40"
                    : "border-white"
                }`}
                style={{ background: c }}
              />
            ))}
          </div>
        </div>

        {/* Save & Cancel Actions */}
        <div className="pt-3 space-y-2">
          <button
            id="save-product-btn"
            onClick={save}
            disabled={!name.trim()}
            className="w-full h-14 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-xs shadow-xl flex items-center justify-center gap-2 transition disabled:opacity-40 active:scale-[0.98] cursor-pointer"
          >
            <IconCheck size={18} className="text-amber-400" />
            <span>{isNew ? "REGISTRAR PRODUCTO EN CATÁLOGO" : "GUARDAR CAMBIOS DE PRODUCTO"}</span>
          </button>

          <button
            onClick={onClose}
            className="w-full py-3 rounded-2xl text-slate-600 hover:text-slate-900 font-bold text-xs transition cursor-pointer"
          >
            Cancelar
          </button>
        </div>
      </div>

      {/* Category Manager Modal */}
      <CategoryManagerModal
        isOpen={showCategoryModal}
        onClose={() => setShowCategoryModal(false)}
        onSelectCategory={(newCat) => setCategory(newCat)}
      />

      {/* Camera Capture Modal */}
      <CameraCaptureModal
        isOpen={showCameraModal}
        onClose={() => setShowCameraModal(false)}
        onCapture={(img) => setImage(img)}
        currentImage={image}
        productName={name}
        onBeforeNativeCamera={() =>
          saveProductDraftForCamera(baseProduct?.id, {
            name, category, stock, cost, price, unit, barcode, active, emoji, image, color, lowStockAlert: lowAlert,
          })
        }
      />
      {restoredToast && (
        <div
          id="product-restored-toast"
          className="fixed left-1/2 -translate-x-1/2 bottom-24 z-[80] px-4 py-2.5 rounded-2xl bg-emerald-600 text-white text-xs font-bold shadow-lg max-w-[90vw] text-center"
        >
          {restoredToast}
        </div>
      )}

      {/* Emoji Picker Sheet */}
      {showEmojiPicker && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/40 backdrop-blur-xs"
          onClick={() => setShowEmojiPicker(false)}
        >
          <div
            className="w-full bg-white rounded-t-3xl p-5 animate-slide-up shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-1.5 rounded-full bg-slate-200 mx-auto mb-4" />
            <h3 className="font-extrabold text-sm text-slate-900 mb-3">
              Selecciona un Icono para el Catálogo
            </h3>
            <div className="grid grid-cols-6 sm:grid-cols-8 gap-2.5 max-h-60 overflow-y-auto p-1">
              {EMOJI_PALETTE.map((e) => (
                <button
                  key={e}
                  type="button"
                  onClick={() => {
                    setEmoji(e);
                    setShowEmojiPicker(false);
                  }}
                  className={`aspect-square rounded-2xl text-2xl flex items-center justify-center transition cursor-pointer ${
                    emoji === e
                      ? "bg-slate-900 text-white scale-105 shadow-md"
                      : "bg-slate-100 hover:bg-slate-200"
                  }`}
                >
                  {e}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between mb-1">
        <label className="text-[11px] tracking-widest font-extrabold text-slate-500 uppercase">
          {label}
        </label>
        {hint && (
          <span className="text-[10px] text-amber-700 font-bold">{hint}</span>
        )}
      </div>
      <div className="neu-inset rounded-2xl">{children}</div>
    </div>
  );
}
