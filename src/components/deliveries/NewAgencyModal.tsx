import { useState, type FormEvent } from "react";
import { NumericInput } from "../NumericInput";
import { motion } from "motion/react";
import { IconX, IconBuilding } from "../Icons";
import { actions } from "../../store";
import type { DeliveryAgency } from "../../types";

export function NewAgencyModal({
  agencyToEdit,
  isOpen,
  onClose,
}: {
  agencyToEdit?: DeliveryAgency | null;
  isOpen: boolean;
  onClose: () => void;
}) {
  const [name, setName] = useState(agencyToEdit?.name || "");
  const [phone, setPhone] = useState(agencyToEdit?.phone || "");
  const [email, setEmail] = useState(agencyToEdit?.email || "");
  const [baseFee, setBaseFee] = useState<number>(agencyToEdit ? Number(agencyToEdit.baseFee) || 0 : 0);
  const [contactPerson, setContactPerson] = useState(agencyToEdit?.contactPerson || "");
  const [websiteOrApp, setWebsiteOrApp] = useState(agencyToEdit?.websiteOrApp || "");
  const [checked, setChecked] = useState(false);
  const [notes, setNotes] = useState(agencyToEdit?.notes || "");
  const [active, setActive] = useState(agencyToEdit?.active ?? true);

  if (!isOpen) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || (!phone.trim() && !websiteOrApp.trim())) {
      alert("Escribe el nombre de la agencia y su teléfono (o su web si solo se pide por allí).");
      return;
    }

    if (agencyToEdit) {
      actions.updateDeliveryAgency(agencyToEdit.id, {
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim() || undefined,
        baseFee,
        contactPerson: contactPerson.trim() || undefined,
        websiteOrApp: websiteOrApp.trim() || undefined,
        webhookUrl: undefined,
        apiKey: undefined,
        notes: notes.trim() || undefined,
        ...(checked ? { verifyNote: undefined } : {}),
        active,
      });
    } else {
      actions.addDeliveryAgency({
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim() || undefined,
        baseFee,
        contactPerson: contactPerson.trim() || undefined,
        websiteOrApp: websiteOrApp.trim() || undefined,
        notes: notes.trim() || undefined,
        active,
      });
    }

    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 15 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95 }}
        className="bg-white rounded-3xl w-full max-w-md shadow-2xl flex flex-col max-h-[calc(90vh/var(--app-scale,1))] overflow-hidden border border-slate-100"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/80">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-500/10 text-blue-600 flex items-center justify-center font-bold">
              <IconBuilding size={20} />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900 leading-tight">
                {agencyToEdit ? "Editar agencia" : "Nueva agencia de mensajería"}
              </h2>
              <p className="text-xs text-slate-500 font-medium">
                Datos para enviarle pedidos por WhatsApp o llamada
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-200/70 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition cursor-pointer"
          >
            <IconX size={16} />
          </button>
        </div>

        {/* Form Body */}
        <form id="agency-form" onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-4 space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Nombre de la agencia *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Mensajería Rápida"
                className="w-full text-xs px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:ring-2 focus:ring-slate-900 focus:outline-hidden"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Teléfono o WhatsApp
              </label>
              <input
                type="tel"
                
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Ej. +53 5 123 4567"
                className="w-full text-xs px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:ring-2 focus:ring-slate-900 focus:outline-hidden"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Tarifa habitual (CUP, 0 = a consultar)
              </label>
              <NumericInput
                
                min={0}
                value={baseFee}
                onValueChange={(n) => setBaseFee(n)}
                placeholder="0"
                className="w-full text-xs px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-bold"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Persona de contacto
              </label>
              <input
                type="text"
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
                placeholder="Ej. despacho, o el nombre de quien atiende"
                className="w-full text-xs px-3 py-2 rounded-xl border border-slate-200 bg-slate-50"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Web
              </label>
              <input
                type="url"
                value={websiteOrApp}
                onChange={(e) => setWebsiteOrApp(e.target.value)}
                placeholder="https://..."
                className="w-full text-xs px-3 py-2 rounded-xl border border-slate-200 bg-slate-50"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Correo
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="contacto@agencia.cu"
                className="w-full text-xs px-3 py-2 rounded-xl border border-slate-200 bg-slate-50"
              />
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Zona, horario y condiciones
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. zona que cubren, horario, hasta cuántos kg, cómo cobran…"
              className="w-full text-xs px-3 py-2 rounded-xl border border-slate-200 bg-slate-50"
            />
          </div>

          {/* Active switch */}
          <label className="flex items-center gap-2 pt-1 text-xs font-bold text-slate-800 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="rounded-sm text-slate-900 focus:ring-slate-900"
            />
            <span>Agencia activa (aparece al despachar pedidos)</span>
          </label>
          {agencyToEdit?.verifyNote && (
            <label className="flex items-start gap-2 text-xs font-bold text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-2.5 py-2 cursor-pointer select-none">
              <input
                id="agency-checked"
                type="checkbox"
                checked={checked}
                onChange={(e) => setChecked(e.target.checked)}
                className="mt-0.5 rounded-sm"
              />
              <span>
                He comprobado los datos con la agencia (quita el aviso «Sin verificar»: {agencyToEdit.verifyNote})
              </span>
            </label>
          )}
        </form>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-100 flex items-center justify-end gap-2 bg-slate-50/80">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 font-bold text-xs cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="agency-form"
            className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-xs shadow-md transition cursor-pointer"
          >
            {agencyToEdit ? "Guardar cambios" : "Añadir agencia"}
          </button>
        </div>
      </motion.div>
    </div>
  );
}
