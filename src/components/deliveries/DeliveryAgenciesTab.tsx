import { useState } from "react";
import { motion } from "motion/react";
import { IconPlus, IconPhone, IconGlobe, IconTrash } from "../Icons";
import { useStore, actions } from "../../store";
import { formatCurrency } from "../../utils/currency";
import type { DeliveryAgency } from "../../types";
import { ConfirmationModal } from "../ConfirmationModal";
import { getWhatsAppChatUrl, isLandlinePhone } from "../../utils/whatsappDelivery";

/** Ajustes-style metric card */
function Metric({ label, icon, value, tone = "text-slate-900" }: { label: string; icon: string; value: string | number; tone?: string }) {
  return (
    <div className="p-3 sm:p-3.5 bg-white rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between overflow-hidden">
      <div className="flex items-center justify-between gap-1.5 mb-1.5">
        <span className="text-[10px] sm:text-[11px] font-extrabold text-slate-500 uppercase tracking-wide truncate">{label}</span>
        <span className="w-6 h-6 sm:w-7 sm:h-7 rounded-xl bg-slate-100 flex items-center justify-center text-xs shrink-0">{icon}</span>
      </div>
      <p className={`text-lg sm:text-2xl font-black truncate ${tone}`}>{value}</p>
    </div>
  );
}

export function DeliveryAgenciesTab({
  onOpenNewAgency,
  onEditAgency,
}: {
  onOpenNewAgency: () => void;
  onEditAgency: (agency: DeliveryAgency) => void;
}) {
  const state = useStore();
  const agencies = state.deliveryAgencies || [];
  const [agencyToDelete, setAgencyToDelete] = useState<DeliveryAgency | null>(null);

  const activeCount = agencies.filter((a) => a.active).length;
  const totalDispatched = agencies.reduce((acc, a) => acc + (Number(a.totalOrdersDispatched) || 0), 0);
  const withFee = agencies.filter((a) => (Number(a.baseFee) || 0) > 0);
  const avgFee = withFee.length ? Math.round(withFee.reduce((acc, a) => acc + a.baseFee, 0) / withFee.length) : 0;
  const hasPresets = agencies.some((a) => a.verifyNote);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        <Metric label="Agencias" icon="🏢" value={agencies.length} />
        <Metric label="Activas" icon="🟢" value={activeCount} tone="text-emerald-600" />
        <Metric label="Pedidos enviados" icon="📦" value={totalDispatched} tone="text-blue-600" />
        <Metric label="Tarifa media" icon="🏷️" value={avgFee > 0 ? formatCurrency(avgFee, state.selectedCurrency, state.rates) : "—"} />
      </div>

      {hasPresets && (
        <p id="agencies-verify-note" className="text-[11px] leading-snug text-amber-900 bg-amber-50 border border-amber-200 rounded-2xl px-3 py-2">
          ⚠️ Las agencias que vienen de serie son <b>datos públicos tomados de internet</b> y pueden haber cambiado. Antes de enviarles un
          pedido, llama o escribe para confirmar teléfono, zona y tarifa, y corrígelos con «Editar». Borra las que no uses y añade la tuya con
          «Añadir agencia».
        </p>
      )}

      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-extrabold text-slate-800 uppercase tracking-wider truncate min-w-0">Agencias de mensajería</h3>
        <button
          type="button"
          id="btn-add-agency"
          onClick={onOpenNewAgency}
          className="px-3.5 py-2 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-black text-xs flex items-center gap-1.5 shadow-sm transition cursor-pointer shrink-0"
        >
          <IconPlus size={15} />
          <span>Añadir agencia</span>
        </button>
      </div>

      {agencies.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {agencies.map((agency) => {
            const wa = agency.phone && !isLandlinePhone(agency.phone) ? getWhatsAppChatUrl(agency.phone) : "";
            const fee = Number(agency.baseFee) || 0;
            return (
              <motion.div
                key={agency.id}
                layout
                className="agency-card p-4 bg-white rounded-3xl border border-slate-200/80 shadow-2xs hover:shadow-md transition flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <div className="w-10 h-10 rounded-2xl bg-blue-500/10 text-blue-700 flex items-center justify-center text-lg font-bold shrink-0">
                        🏢
                      </div>
                      <div className="min-w-0 flex-1">
                        <h4 className="text-xs font-extrabold text-slate-900 leading-snug">{agency.name}</h4>
                        <p className="text-[11px] text-slate-500">
                          Tarifa base:{" "}
                          <span className="font-bold text-slate-800">
                            {fee > 0 ? formatCurrency(fee, state.selectedCurrency, state.rates) : "a consultar"}
                          </span>
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => actions.updateDeliveryAgency(agency.id, { active: !agency.active })}
                      className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full transition cursor-pointer shrink-0 ${
                        agency.active ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200" : "bg-slate-100 text-slate-500 hover:bg-slate-200"
                      }`}
                    >
                      {agency.active ? "🟢 Activa" : "⚪ Desactivada"}
                    </button>
                  </div>

                  <div className="space-y-1.5 mb-3 text-[11px]">
                    {agency.phone && (
                      <div className="flex items-center justify-between text-slate-600 gap-2">
                        <span>Teléfono:</span>
                        <a href={`tel:${agency.phone.replace(/[^\d+]/g, "")}`} className="font-bold text-slate-800 hover:underline flex items-center gap-1">
                          <IconPhone size={12} /> {agency.phone}
                        </a>
                      </div>
                    )}
                    {agency.email && (
                      <div className="flex items-center justify-between text-slate-600 gap-2">
                        <span>Correo:</span>
                        <a href={`mailto:${agency.email}`} className="font-medium text-slate-800 hover:underline truncate">
                          {agency.email}
                        </a>
                      </div>
                    )}
                    {agency.contactPerson && (
                      <div className="flex items-center justify-between text-slate-600 gap-2">
                        <span>Contacto:</span>
                        <span className="font-medium text-slate-800 truncate max-w-[180px]">{agency.contactPerson}</span>
                      </div>
                    )}
                    {agency.websiteOrApp && (
                      <div className="flex items-center justify-between text-slate-600 gap-2">
                        <span>Web:</span>
                        <a href={agency.websiteOrApp} target="_blank" rel="noopener noreferrer" className="font-bold text-blue-600 hover:underline flex items-center gap-1">
                          <IconGlobe size={12} /> Abrir web ↗
                        </a>
                      </div>
                    )}
                    <div className="flex items-center justify-between text-slate-600 gap-2">
                      <span>Pedidos enviados con ella:</span>
                      <span className="font-black text-slate-900">{Number(agency.totalOrdersDispatched) || 0}</span>
                    </div>
                  </div>

                  {agency.notes && <p className="text-[10.5px] text-slate-600 mb-2 leading-relaxed">📌 {agency.notes}</p>}
                  {agency.verifyNote && (
                    <p className="agency-verify text-[10.5px] text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-2 py-1 mb-2 leading-snug">
                      ⚠️ Sin verificar: {agency.verifyNote} Confirma los datos antes de usarla.
                    </p>
                  )}
                </div>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs gap-1.5 flex-wrap">
                  {wa ? (
                    <a
                      href={wa}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-extrabold flex items-center gap-1 cursor-pointer transition"
                    >
                      💬 WhatsApp
                    </a>
                  ) : agency.phone ? (
                    <a
                      href={`tel:${agency.phone.replace(/\s/g, "")}`}
                      className="px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-extrabold flex items-center gap-1 cursor-pointer transition"
                    >
                      📞 Llamar
                    </a>
                  ) : agency.websiteOrApp ? (
                    <a
                      href={agency.websiteOrApp}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-[11px] font-extrabold flex items-center gap-1 cursor-pointer transition"
                    >
                      🌐 Pedir en su web
                    </a>
                  ) : (
                    <span />
                  )}
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onEditAgency(agency)}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer transition shrink-0"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => setAgencyToDelete(agency)}
                      className="w-7 h-7 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center transition cursor-pointer shrink-0"
                      aria-label="Eliminar agencia"
                    >
                      <IconTrash size={13} />
                    </button>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      ) : (
        <div className="py-12 px-4 text-center bg-white rounded-3xl border border-slate-200/80 space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto text-xl">🏢</div>
          <h3 className="text-sm font-extrabold text-slate-800">No tienes agencias de mensajería</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Añade la agencia o mensajería con la que trabajas (nombre, teléfono o WhatsApp, zona y tarifa) para enviarle pedidos.
          </p>
          <button
            type="button"
            onClick={onOpenNewAgency}
            className="mt-2 px-4 py-2 bg-slate-900 text-white font-extrabold text-xs rounded-xl shadow-xs hover:bg-slate-800 transition cursor-pointer"
          >
            Añadir agencia
          </button>
        </div>
      )}

      <ConfirmationModal
        isOpen={Boolean(agencyToDelete)}
        title="¿Eliminar agencia?"
        message={`¿Seguro que quieres eliminar «${agencyToDelete?.name}»? Los pedidos ya enviados con ella no se borran.`}
        confirmText="Sí, eliminar"
        cancelText="Cancelar"
        danger={true}
        onConfirm={() => {
          if (agencyToDelete) {
            actions.deleteDeliveryAgency(agencyToDelete.id);
            setAgencyToDelete(null);
          }
        }}
        onClose={() => setAgencyToDelete(null)}
      />
    </div>
  );
}
