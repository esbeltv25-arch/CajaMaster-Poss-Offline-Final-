/**
 * Detailed user manual of CajaMaster POS (step by step, one chapter per function).
 *
 * Single source of truth: the same content is shown inside the app (Guía → «Manual completo»)
 * and exported as the detailed PDF (utils/detailedManualPdf.ts). When a feature changes,
 * update it here and both stay in sync.
 */

export interface ManualSection {
  title: string;
  /** Short paragraph before the steps. */
  intro?: string;
  /** Numbered steps, in order. */
  steps?: string[];
  /** Unordered list (options, fields, meanings). */
  bullets?: string[];
  /** Useful advice. */
  tips?: string[];
  /** Important warning. */
  warning?: string;
  /** Marked as «Nuevo». */
  isNew?: boolean;
  /** Screenshots of the app (files in public/manual/), shown after the text. */
  images?: ManualImage[];
}

export interface ManualImage {
  /** File name inside public/manual/ */
  file: string;
  caption: string;
}

/** URL of a manual screenshot (works on the web, in the APK and in OTA bundles). */
export function manualImageUrl(file: string): string {
  return `${import.meta.env.BASE_URL || "/"}manual/${file}`;
}

export interface ManualChapter {
  id: string;
  icon: string;
  title: string;
  summary: string;
  /** Marked as «Nuevo» (added in recent versions). */
  isNew?: boolean;
  sections: ManualSection[];
}

export const MANUAL_EDITION = "Edición 1.4 · noviembre 2026";

export const MANUAL_CHAPTERS: ManualChapter[] = [
  {
    id: "inicio",
    icon: "🚀",
    title: "Primeros pasos",
    summary: "Activar la licencia, configurar el negocio y dejar la app lista para vender.",
    sections: [
      {
        title: "Activar la licencia",
        images: [{ file: "activacion.jpg", caption: "Pantalla de activación: arriba el ID del dispositivo con los botones de WhatsApp y Telegram; abajo, «Pegar clave» y «ACTIVAR LICENCIA»." }],
        intro:
          "La primera vez que abres la app aparece la pantalla de activación. Cada licencia es única para un dispositivo: no se puede copiar a otro teléfono.",
        steps: [
          "Copia el «ID del dispositivo» que aparece en pantalla (formato CM-XXXX-XXXX-XXXX).",
          "Toca «Enviar por WhatsApp» o «Enviar por Telegram»: se abre el chat de CajaMaster con tu ID ya incluido: en WhatsApp (+32 488 24 90 02) solo tienes que enviar el mensaje; en Telegram se abre el bot @CajaMaster_POSBot, que te responde al momento con los pasos y avisa al equipo. También puedes escribir a contacto@cajamasterpos.com.",
          "Cuando recibas la clave de activación (empieza por CM1-), pégala con el botón «Pegar clave» (es larga: mejor pegarla que escribirla).",
          "No hace falta copiar solo la clave: puedes copiar el mensaje entero de WhatsApp o Telegram (mantén pulsado el mensaje → Copiar) y tocar «Pegar clave». La app toma solo la clave (desde la 1.6.76). Lo mismo con el código CMIA de CajaMaster IA en Ajustes.",
          "Toca «ACTIVAR LICENCIA». Si la clave es correcta, la app se abre y queda activada sin necesidad de internet.",
        ],
        tips: ["Puedes consultar el estado de la licencia en Ajustes → Licencia → «Consultar Estado»."],
        warning: "Una clave generada para otro dispositivo no funciona en el tuyo. Si cambias de teléfono, pide una licencia nueva.",
      },
      {
        title: "Datos del negocio",
        intro: "Estos datos aparecen en los tickets, en el cierre Z y en los informes.",
        steps: [
          "Ve a Ajustes → «Datos del Establecimiento» y toca «Personalizar».",
          "Escribe el nombre del negocio, propietario, identificación fiscal, teléfono y dirección.",
          "Opcional: encabezado del ticket, mensaje al pie, impuesto (%) y propina (%) predeterminados.",
          "Guarda los cambios.",
        ],
      },
      {
        title: "Plantilla de tu sector y categorías",
        steps: [
          "En Ajustes → «Plantillas Rápidas por Sector» elige Gastronomía, Comercio minorista, Servicios o «Limpio / En blanco».",
          "La plantilla crea categorías y parámetros de ejemplo; después puedes cambiarlas en Ajustes → «Categorías del Catálogo» → «Administrar».",
        ],
        warning: "Aplicar una plantilla reinicia el catálogo y los datos de la app. Úsala solo al empezar, o después de hacer una copia de seguridad.",
      },
      {
        title: "Formato de pantalla y aspecto",
        bullets: [
          "Formato de pantalla (Ajustes → Tema & Modo Visual): «Móvil», «Tablet / Mostrador» o escritorio. Elige el que mejor se vea en tu equipo.",
          "Modo oscuro y temas de color: en la misma sección.",
          "«Tamaño y márgenes» → «Tamaño de letra y botones»: agranda toda la app (letras, botones e iconos) de 90% a 140% con los botones Normal / Grande / Muy grande, A− / A+ o la barra. Cada formato (Móvil, Tablet, Escritorio) recuerda su propio tamaño.",
          "En la misma ventana: márgenes superior e inferior, por si la cámara del teléfono tapa los títulos o los botones del sistema tapan el botón de cobrar.",
        ],
      },
    ],
  },
  {
    id: "caja",
    icon: "🛒",
    title: "Caja: vender y cobrar",
    summary: "Añadir productos al ticket, cuentas y mesas, descuentos y todas las formas de cobro.",
    sections: [
      {
        title: "Añadir productos al ticket",
        images: [{ file: "caja.jpg", caption: "Pestaña CAJA: buscador, categorías y productos. El número amarillo indica cuántas unidades hay en el ticket; abajo a la derecha, el botón para cobrar." }],
        steps: [
          "Abre la pestaña «CAJA».",
          "Toca un producto para añadir una unidad. Cada toque suma otra.",
          "Para encontrar un producto usa el buscador de arriba o la barra de categorías.",
          "Cambia la vista del catálogo (tarjetas grandes, cuadrícula o lista) con los botones de la derecha.",
          "En el móvil, el botón flotante «COBRAR» muestra el total y abre el ticket.",
        ],
        tips: ["Los productos con poco stock muestran un aviso; si no queda stock no se pueden vender."],
      },
      {
        title: "Vender escaneando el código de barras",
        isNew: true,
        intro:
          "Si tus productos tienen código de barras (o le pusiste uno en su ficha), puedes añadirlos al ticket escaneándolos, con la cámara del teléfono o con una pistola lectora USB o Bluetooth.",
        steps: [
          "Con la cámara: en «CAJA» toca «📷 Escanear» (a la derecha del buscador). La primera vez, permite el uso de la cámara.",
          "Apunta al código de barras dentro del recuadro, a unos 10–20 cm, con buena luz. Al leerlo suena un pitido y el producto se suma al ticket.",
          "La cámara se queda abierta: escanea el siguiente producto. Para sumar otra unidad del mismo producto, apártalo del recuadro y vuelve a acercarlo: mientras siga delante de la cámara no se cuenta dos veces.",
          "Toca «Listo» o la ✕ para cerrar la cámara y cobrar como siempre.",
          "Con una pistola lectora: no hace falta tocar nada. Con la pantalla «CAJA» abierta, dispara al código y el producto se añade solo (también si el cursor está en el buscador).",
        ],
        bullets: [
          "«✓ Café añadido (2)»: se sumó una unidad; entre paréntesis, las que lleva el ticket.",
          "La pantalla de la cámara respeta los mismos márgenes que el resto de la app (Ajustes → Tema & Modo Visual → «Tamaño y márgenes»): el título y «Cerrar» no quedan bajo la barra de estado, ni la casilla «O escribe el código…» bajo los botones del teléfono (desde la 1.6.79).",
          "«⚠️ está agotado» o «No hay más en stock»: no se añade; registra una entrada en STOCK si realmente hay mercancía.",
          "«Código … no registrado»: ningún producto tiene ese código. Toca «Crear producto» y se abre la ficha nueva con el código ya escrito.",
        ],
        tips: [
          "Si la cámara no lee un código (arrugado, brillante o muy pequeño), escribe los números en la casilla «O escribe el código…» de abajo y toca «OK».",
          "Con poca luz, usa el botón de la linterna 🔦 (solo en teléfonos que lo permiten).",
          "Los códigos UPC (12 dígitos, de EE. UU.) y EAN-13 con un 0 delante se reconocen como el mismo producto.",
        ],
      },
      {
        title: "Modificar el ticket",
        bullets: [
          "Botones + y −: cambian la cantidad de cada línea.",
          "Papelera: elimina la línea.",
          "«Vaciar»: borra todo el ticket actual.",
          "«+ Aplicar Descuento»: descuento en la moneda de cobro; se descuenta del total.",
        ],
      },
      {
        title: "Mesas y cuentas abiertas",
        intro: "Puedes tener varias cuentas abiertas a la vez (mesas, clientes que esperan, pedidos para llevar).",
        steps: [
          "Toca «Mesas / Cuentas» → «+» para crear una cuenta nueva y ponle un nombre (por ejemplo «Mesa 4»).",
          "Cambia entre cuentas tocando su nombre; cada una guarda sus productos.",
          "Para renombrar una cuenta, toca el lápiz ✏️.",
          "Al cobrar una cuenta, se cierra y desaparece de la lista.",
        ],
      },
      {
        title: "Elegir la moneda de cobro",
        intro:
          "Los precios se guardan en CUP. Con el selector de moneda de la barra superior (CUP ⇄) eliges en qué moneda cobras: CUP, USD, EUR o MLC. Todos los importes de la pantalla de cobro se muestran en esa moneda usando la tasa configurada.",
        tips: ["Las tasas se configuran en Ajustes → «Moneda & Tipos de Cambio» (ver capítulo «Monedas y tasas»)."],
      },
      {
        title: "Cobrar en efectivo",
        images: [{ file: "cobro.jpg", caption: "Cobro en efectivo: total a cobrar, método «Efectivo», efectivo recibido, billetes rápidos y el «CAMBIO A DEVOLVER»." }],
        steps: [
          "Toca «Cobrar» y elige «Efectivo».",
          "El campo «Efectivo recibido» empieza vacío: escribe lo que entrega el cliente o toca los billetes rápidos (se suman).",
          "«Exacto» rellena el importe justo del total.",
          "Si falta dinero aparece «FALTA POR COBRAR» y no se puede confirmar la venta.",
          "Si sobra, aparece «CAMBIO A DEVOLVER» con el vuelto exacto.",
          "Confirma la venta.",
        ],
      },
      {
        title: "Configurar Transfermóvil y EnZona (una sola vez)",
        images: [{ file: "pagos-ajustes.jpg", caption: "Ajustes → «Cobros con Transfermóvil y EnZona»: arriba el QR de Pago en Línea ya guardado; debajo, la tarjeta y el móvil a confirmar para las transferencias." }],
        steps: [
          "Ve a Ajustes → «Cobros con Transfermóvil y EnZona».",
          "Pago en Línea (recomendado): haz una captura o foto nítida del QR de pago de tu negocio (el que lleva el logo de Transfermóvil en el centro) y toca «Subir foto del QR». La app lo lee y lo guarda.",
          "Transferencia: escribe tu número de tarjeta (16 dígitos) y el móvil a confirmar y toca «Guardar». Con eso la app genera el QR de transferencia. Si subes una foto de tu QR de transferencia, rellena la tarjeta y el móvil sola.",
          "EnZona (opcional): sube una foto del QR de cobro de tu comercio.",
        ],
        tips: [
          "El Pago en Línea es el que exige la normativa a los negocios, y el cliente recibe bonificación. La transferencia queda como alternativa.",
          "Estos datos viajan en la copia de seguridad total.",
        ],
      },
      {
        title: "Cobrar por Transfermóvil o EnZona",
        images: [
          { file: "pagos-cobro.jpg", caption: "Cobro con Transfermóvil: pestañas «Pago en Línea» y «Transferencia», el QR, el importe y «Mostrar al cliente». Sin número de transacción, el botón dice «REGISTRAR PENDIENTE»." },
          { file: "pagos-cliente.jpg", caption: "«Mostrar al cliente»: el QR a pantalla completa con el importe, para que el cliente lo escanee. Toca la pantalla para volver." },
          { file: "pagos-transferencia.jpg", caption: "Transferencia: tarjeta y móvil a confirmar para dictarlos. Al escribir el número de transacción del SMS, el botón pasa a «CONFIRMAR COBRO»." },
          { file: "pagos-pendiente.jpg", caption: "Historial: una venta pendiente «⏳ Esperando el SMS». «Marcar pagado» pide el número de transacción y, al confirmar, la venta queda cobrada." },
        ],
        steps: [
          "En el cobro elige «Transfermóvil» o «EnZona». Aparecen tu QR y el importe.",
          "Si tienes los dos QR de Transfermóvil, elige arriba «Pago en Línea» o «Transferencia».",
          "Toca «Mostrar al cliente» para ver el QR a pantalla completa con el importe. El cliente lo escanea con su app y paga desde su teléfono.",
          "Si no puede escanear, díctale la tarjeta y el móvil a confirmar que aparecen debajo del QR.",
          "Cuando te llegue el SMS, escribe el número de transacción y confirma. La venta queda cobrada y el número sale en el ticket.",
          "Si el SMS aún no ha llegado, deja «Aún no llega el SMS» y registra la venta como pendiente.",
        ],
        tips: [
          "No hace falta internet en la caja: el pago lo hace el cliente desde su teléfono.",
          "Las ventas pendientes se ven en el Historial de Tickets con «⏳ Esperando el SMS». Cuando llegue, toca «Marcar pagado», escribe el número de transacción y confirma.",
          "Un pedido a domicilio en efectivo entregado sin cobrar sale como «🛵 Por cobrar (pedido a domicilio)». Su ticket dice «Por cobrar al entregar» en vez de «Efectivo entregado». Cuando te den el dinero, toca «✓ Marcar cobrado»: la venta y el pedido quedan pagados.",
        ],
      },
      {
        title: "Pago mixto (parte efectivo y parte transferencia)",
        steps: [
          "En el cobro elige «Mixto».",
          "Escribe en «Parte pagada en efectivo» cuánto entregó el cliente en efectivo.",
          "El resto se registra automáticamente como transferencia. La app te muestra el reparto antes de confirmar.",
          "El recibo muestra las dos partes: «Pagado en efectivo» y «Por transferencia». Mientras la transferencia no esté confirmada, esa línea lleva la etiqueta «PENDIENTE» y el total dice «TOTAL A PAGAR». Cuando la confirmas con «Marcar pagado», pasa a «TOTAL PAGADO».",
        ],
      },
      {
        title: "Ticket, recibo e historial",
        images: [{ file: "recibo.jpg", caption: "Recibo tras la venta: botones PDF, WhatsApp y Telegram arriba; el importe en la moneda del cobro y su equivalente en divisas." }],
        bullets: [
          "Tras cobrar se abre el recibo: puedes imprimirlo, guardarlo en PDF o enviarlo por WhatsApp o Telegram.",
          "El recibo indica la moneda del cobro y «Atendido por» con el nombre del vendedor del turno.",
          "Historial de Tickets (icono de recibo en la barra superior de Caja): todas las ventas, «Ver Recibo» y «Marcar Pagado» para transferencias pendientes.",
        ],
      },
      {
        title: "Anular una venta",
        isNew: true,
        intro: "Las ventas nunca se borran. Si hubo un error, se anulan y queda constancia.",
        steps: [
          "En CAJA toca el botón del historial de tickets (🧾).",
          "Busca el ticket y toca «Anular» (solo el administrador lo ve si hay usuarios).",
          "Escribe el motivo (obligatorio) y elige si los productos vuelven al inventario.",
          "Si la venta es de un turno anterior y se cobró en efectivo, marca «Devolví el dinero de la caja» cuando le devuelvas el dinero al cliente.",
        ],
        bullets: [
          "El ticket queda como ANULADA con la fecha, quién la anuló y el motivo; el recibo lo muestra igual.",
          "En el recibo de una venta anulada el total dice «TOTAL ANULADO» y, en vez de «¡Gracias por su compra!», pone «Venta anulada: este ticket no vale como comprobante de pago».",
          "Deja de contar en las ventas, el cierre, el IPVE y el Registro de Ingresos y Gastos.",
          "Se anota en el registro de auditoría y se avisa a los demás equipos sincronizados.",
          "El cierre Z muestra el apartado «Ventas anuladas en el turno» (ticket, importe, quién, cuándo y motivo).",
          "El dinero devuelto de ventas de turnos anteriores se resta de «Debe haber en la caja» como «Devoluciones pagadas de la caja». Si la venta es del mismo turno no hace falta: ya no se suma.",
          "Si la devolución es mayor que el efectivo que debería haber en la caja (fondo + ventas en efectivo del turno), la app te avisa y te pide confirmarlo. Si ese dinero salió de otro sitio (tu bolsillo, la caja fuerte, una transferencia), desmarca «Devolví el dinero de la caja».",
        ],
        images: [
          { file: "anular-devolucion.jpg", caption: "Anular una venta de un turno anterior: motivo, «Devolver los productos al inventario» y «Devolví el dinero de la caja»." },
          { file: "z-devoluciones.jpg", caption: "Cierre Z: «− Devoluciones pagadas de la caja» en la cuenta de la caja y el apartado «Ventas anuladas en el turno»." },
        ],
      },
    ],
  },
  {
    id: "monedas",
    icon: "💱",
    title: "Monedas y tasas de cambio",
    summary: "Tasas del mercado informal (elTOQUE) o manuales, con tu propio ajuste por divisa.",
    isNew: true,
    sections: [
      {
        title: "Cómo funcionan las monedas",
        bullets: [
          "La moneda base es el peso cubano (CUP). Precios, costos y totales se guardan en CUP.",
          "USD, EUR y MLC se convierten con la tasa del momento: «1 USD = X CUP».",
          "Los importes se muestran con el código de la moneda (CUP, USD, EUR, MLC), nunca con el signo «$», para evitar confusiones.",
        ],
      },
      {
        title: "Configurar las tasas",
        images: [{ file: "tasas.jpg", caption: "Ajustes → Moneda & Tipos de Cambio: para cada divisa, «elTOQUE» o «Manual», el ajuste en CUP y el botón «Guardar y aplicar tasas»." }],
        steps: [
          "Ve a Ajustes → «Moneda & Tipos de Cambio».",
          "Para cada divisa elige «elTOQUE» (sigue la tasa del mercado informal) o «Manual» (tú escribes el valor).",
          "Con elTOQUE puedes poner un «Ajuste (CUP)»: por ejemplo −10 aplica 10 CUP menos que la tasa de elTOQUE, +15 aplica 15 CUP más.",
          "En «Manual» escribe la tasa: el campo se puede borrar por completo y escribir el número nuevo.",
          "Toca «Guardar y aplicar tasas».",
        ],
      },
      {
        title: "Actualización automática desde elTOQUE",
        bullets: [
          "«Actualizar ahora» consulta las tasas al momento (necesita internet).",
          "Con la casilla de actualización automática, la app consulta al abrirse y cada 3 horas si hay internet.",
          "Las divisas en modo «Manual» nunca se cambian solas.",
          "La tasa de elTOQUE es una referencia del mercado informal; tú decides la que aplicas.",
          "Solo el dólar (USD) y el euro (EUR) siguen a elTOQUE. El MLC es siempre «Manual»: elTOQUE dejó de publicar su tasa en diciembre de 2026 porque casi no hay ofertas y la cifra ya no era fiable. En la fila del MLC el botón «elTOQUE» está apagado y hay una nota. Para cambiarlo: 1) escribe la tasa que usas en «Tasa manual»; 2) pulsa «Guardar y aplicar tasas».",
          "Si antes tenías el MLC en «elTOQUE», al actualizar la app pasa sola a «Manual» y conserva la tasa que tenías en ese momento. Revísala.",
          "Junto a cada tasa sale cómo la calculó elTOQUE: «mediana», cuando hubo ofertas suficientes (la más fiable), o «media móvil (pocas ofertas)», cuando hubo pocas ese día y se usa la media de los últimos días.",
          "Debajo de «Tasas de elTOQUE» aparece «Otras (solo referencia)» con las demás tasas que publica elTOQUE, como Zelle, CAD, MXN o la tarjeta Clásica. Son solo informativas: no se usan para cobrar. Pueden aparecer o desaparecer según el día, porque elTOQUE solo publica las que tienen ofertas suficientes.",
          "Protección contra tasas absurdas: si elTOQUE da una cifra que no es creíble (menos de 50 CUP, o más del doble o menos de la mitad de la última tasa de elTOQUE del último mes; en una instalación nueva solo se aplica el mínimo de 50 CUP, desde la 1.6.77), la app NO la aplica y mantiene la tasa que tenías.",
          "Cuando pasa eso verás un aviso amarillo «⚠️» en la tarjeta de tasas, con la cifra que dio elTOQUE y la tasa que se mantiene.",
          "Si acabas de restaurar una copia en otro teléfono, el aviso puede venir de una consulta anterior a la restauración. Mientras la tarjeta de la divisa no esté en rojo, la tasa que tienes es buena («se mantiene la que tienes ahora») y puedes cobrar en esa moneda.",
          "Si la tasa que ya tenías también es errónea (por ejemplo, se guardó antes de esta protección), la tarjeta de esa divisa se pone en rojo con «⛔ Tasa no creíble» y la app NO deja cobrar en esa moneda: en la pantalla de cobro sale un aviso rojo y los botones «Rápido» y «Confirmar cobro» se bloquean.",
          "Para desbloquearlo: 1) Ajustes → Moneda & Tipos de Cambio; 2) en la divisa marcada en rojo pulsa «Manual»; 3) escribe la tasa real; 4) pulsa «Guardar y aplicar tasas». Mientras tanto puedes cobrar en CUP.",
        ],
        tips: [
          "Si ves el aviso amarillo y cobras en esa moneda: 1) pon esa divisa en «Manual»; 2) escribe la tasa real; 3) pulsa «Guardar y aplicar tasas». Cuando elTOQUE vuelva a dar una cifra normal, puedes volver a ponerla en «elTOQUE».",
          "Si el botón «Actualizar ahora» se ve apagado y al pulsarlo dice «Falta la clave de la API de elTOQUE», en la misma tarjeta pulsa «Clave de la API de elTOQUE» → «Configurar».",
        ],
      },
      {
        title: "Tasas sin internet (modo avión o sin datos)",
        isNew: true,
        intro: "Sin internet no se pueden consultar las tasas de elTOQUE, pero la app sigue cobrando con las tasas que ya tenías. La tarjeta te lo dice claramente.",
        steps: [
          "Abre Ajustes → Moneda & Tipos de Cambio.",
          "Pulsa «Actualizar ahora». Sin conexión, en un par de segundos sale debajo el mensaje «📡 Sin conexión a internet… Se mantienen las tasas actuales». No se queda pensando ni se bloquea.",
          "A partir de ahí verás el aviso gris «📡 Sin conexión a internet» y el botón dirá «Sin internet». (En el móvil Android el aviso sale después de pulsar el botón: el teléfono no le dice a la app que está en modo avión hasta que intenta conectarse. En un ordenador sale solo.)",
          "Si necesitas cambiar una tasa sin internet: 1) en esa divisa pulsa «Manual»; 2) escribe la tasa; 3) pulsa «Guardar y aplicar tasas». Verás «✓ Tasas guardadas y aplicadas». Esto funciona sin conexión.",
          "Cuando vuelva internet, pulsa otra vez el botón: si consigue las tasas, el aviso desaparece y el botón vuelve a decir «Actualizar ahora».",
        ],
        tips: [
          "Los mensajes de «Actualizar ahora» (bien o mal) salen justo debajo del botón, no al final de la tarjeta.",
        ],
      },
    ],
  },
  {
    id: "inventario",
    icon: "📦",
    title: "Inventario y stock",
    summary: "Crear productos con foto, precio, costo y alertas; entradas, mermas y ajustes con historial.",
    sections: [
      {
        title: "Crear un producto",
        images: [{ file: "producto.jpg", caption: "Ficha de producto: foto («Tomar Foto»), nombre, categoría, stock, precio de venta y costo." }],
        steps: [
          "Abre la pestaña «STOCK» y toca «+ AÑADIR PRODUCTO».",
          "Foto: «Tomar Foto» con la cámara o elige una imagen; también puedes usar un icono.",
          "Escribe el nombre (obligatorio). Con la Inteligencia Artificial configurada en Ajustes, «Sugerir con IA» propone categoría y datos.",
          "Elige la categoría.",
          "Escribe el precio de venta y el costo: la app calcula el margen y la ganancia por unidad.",
          "Escribe el stock disponible y el aviso de stock bajo (por ejemplo 5). Si el producto caduca (yogur, carne, medicinas…), aparecen «Caduca el» y «Lote» para esas primeras unidades; son opcionales.",
          "Opcional: código de barras / SKU. Toca «📷 Escanear» para leerlo con la cámara (o dispara la pistola lectora con el cursor en esa casilla); si el producto no trae código, «Generar Código» crea uno interno. También puedes elegir un color de identificación.",
          "Toca «REGISTRAR PRODUCTO EN CATÁLOGO».",
        ],
        tips: [
          "Los campos numéricos se pueden borrar por completo antes de escribir; ya no se queda un «0» pegado.",
          "Si el código que escribes o escaneas ya pertenece a otro producto, aparece un aviso en rojo: cada producto debe tener su propio código, si no el escáner no sabría cuál vender.",
        ],
      },
      {
        title: "Editar o eliminar un producto",
        images: [{ file: "stock.jpg", caption: "Pestaña STOCK: valoración del inventario, botones «Movimiento», «Categorías», PDF y Excel, y avisos de stock bajo." }],
        steps: [
          "En «STOCK» toca el producto para abrir su ficha, cambia lo que necesites y guarda.",
          "Para eliminarlo, usa el botón de eliminar del producto en la lista de STOCK y confirma.",
        ],
        warning: "Eliminar un producto no borra las ventas antiguas, pero ya no se podrá vender.",
      },
      {
        title: "Entradas, mermas y ajustes (Kardex)",
        images: [{ file: "movimiento.jpg", caption: "Registrar Movimiento de Stock: tipo (Entrada, Salida / Merma, Ajuste Físico), producto, cantidad, costo, motivo y responsable." }],
        intro: "Cada cambio de existencias queda registrado con fecha, motivo y responsable.",
        steps: [
          "En «STOCK», toca «Movimiento» en el producto: se abre «Registrar Movimiento de Stock».",
          "Elige el tipo: «Entrada (+)» (compra o reingreso), «Salida / Merma (−)» (rotura, vencimiento) o «Ajuste Físico» (fijar la existencia real).",
          "Escribe la cantidad y, en entradas, el costo unitario.",
          "Elige o escribe el motivo; el responsable se rellena con el usuario del turno.",
          "Toca «Confirmar Movimiento».",
        ],
        tips: [
          "Consulta todos los movimientos en «Historial / Kardex» de la pestaña STOCK.",
          "Con varios equipos conectados, lo que cambia en otro equipo también queda en el Kardex de este: las ventas de la terminal salen como «Venta #N» y los cambios de existencia como «Ajuste» con el responsable «Sincronización» y el motivo «Existencia actualizada desde otro equipo». Así, en el PDF del Kardex, el «antes → después» de cada fila empieza donde terminó la anterior.",
          "Los pedidos a domicilio y los repartidores se juntan entre equipos: un equipo que no tiene un pedido nunca lo borra del otro. Si los dos tienen el mismo pedido, se queda la versión cambiada más tarde.",
          "Ventas que la Caja Central reenvía a una terminal (las que no le llegaron al momento): en el Kardex de la terminal salen como «Venta #N» con la nota «Venta hecha en otro equipo», no como ajuste. Si la venta llega antes que la existencia, la fila queda un momento con el mismo «antes» y «después» y se completa sola cuando llega la existencia.",
          "Al abrir la versión 1.6.47 la app corrige sola las filas antiguas de ese tipo: los ajustes «Existencia actualizada desde otro equipo» que eran en realidad ventas pasan a «Venta #N». Los ajustes que hiciste a mano no se tocan.",
          "En el PDF del Kardex, la tarjeta «Ajustes de stock» muestra cuánto subió o bajó la existencia por ajustes (con su signo) y cuántos ajustes hubo.",
        ],
      },
      {
        title: "Fecha de caducidad y lote de cada entrada",
        isNew: true,
        intro:
          "Para productos que vencen, anota la fecha de caducidad (y si quieres el número de lote) cada vez que entra mercancía. La app te avisará antes de que venzan. Es opcional: los productos sin fecha funcionan igual que siempre.",
        steps: [
          "En «STOCK», toca «Movimiento» en el producto (o escanéalo) y deja el tipo «Entrada (+)».",
          "Escribe la cantidad y el costo como siempre.",
          "En «Caduca el», elige la fecha impresa en el envase. En «Lote», escribe el número de lote del proveedor si lo trae (por ejemplo L2304).",
          "Toca «Confirmar Movimiento». Cada entrada es un lote distinto con su propia fecha.",
          "En «Historial / Kardex», toca el movimiento: en su detalle verás «Lote L2304 · caduca el 15/01/2027» (en pantallas anchas también aparece debajo del motivo).",
        ],
        bullets: [
          "¿Cuánto queda de cada lote? La app lo calcula sola: supone que se venden primero las unidades que entraron antes (lo normal en la estantería). Por eso no tienes que elegir el lote al vender.",
          "Si colocas lo nuevo delante y lo viejo se queda atrás, la estimación puede no coincidir: cuenta lo que hay y corrige con «Ajuste Físico».",
        ],
        tips: [
          "Con varios dispositivos, registra las entradas en la caja principal: las fechas de caducidad se guardan en el equipo donde se registra la entrada y viajan en sus copias de seguridad.",
        ],
      },
      {
        title: "Productos por vencer: aviso y baja como merma",
        isNew: true,
        steps: [
          "Cuando un lote está vencido o vence pronto, en «STOCK» aparece arriba un aviso: «⏰ 1 lote vencido · 2 por vencer en 7 días». Tócalo.",
          "Se abre «Productos por vencer»: cada fila muestra el producto, el lote, la fecha, cuántos días faltan (o hace cuántos venció) y cuántas unidades quedan.",
          "Arriba eliges con cuántos días de antelación avisar: 3, 7, 15 o 30 días. La app lo recuerda.",
          "Si el producto ya venció o lo vas a retirar, toca «Dar de baja» y confirma: se registra una merma con el motivo «Caducado (lote L2304), vence 15/01/2027».",
          "Ese lote desaparece del aviso. La merma sale en el Kardex, en el cierre de caja y en el IPV.",
        ],
        tips: [
          "Revisa el aviso una vez al día, al abrir: lo que vence en 2–3 días puedes venderlo con descuento antes de tener que tirarlo.",
          "Si algo de un lote ya no está (se vendió o se rompió), corrige el stock con «Ajuste Físico»; el aviso se recalcula solo.",
        ],
      },
      {
        title: "Recibir mercancía escaneando",
        isNew: true,
        intro: "Cuando llega un pedido del proveedor, escanea cada producto para registrar la entrada sin buscarlo en la lista.",
        steps: [
          "Abre la pestaña «STOCK» y toca «📷 Escanear» (junto al buscador), o dispara la pistola lectora al código.",
          "Si el producto ya existe, se abre «Registrar Movimiento de Stock» con ese producto y el tipo «Entrada (+)» ya elegidos.",
          "Escribe la cantidad recibida, el costo unitario y, si vence, la fecha de caducidad y el lote. Toca «Confirmar Movimiento».",
          "Si el código no está registrado, se abre la ficha de «Nuevo producto» con el código ya puesto: completa nombre, precio, costo y stock, y guarda.",
          "Repite con el siguiente producto del pedido.",
        ],
      },
      {
        title: "Pistola lectora USB o Bluetooth: cómo conectarla",
        isNew: true,
        intro:
          "Sirve cualquier lector de códigos de barras que funcione «como teclado» (modo HID), que es el modo normal de casi todos, también de los baratos. La app reconoce la lectura porque llega muy rápido (mucho más rápido de lo que escribe una persona). Normalmente termina con «Enter», pero también funciona si la pistola no lo envía.",
        steps: [
          "USB en el ordenador: conéctala al puerto USB. No hace falta instalar nada.",
          "USB en el teléfono o tableta Android: usa un adaptador OTG (USB-C o micro-USB a USB) y conéctala.",
          "Bluetooth: enciende la pistola en modo emparejar (mira su manual; a menudo se escanea un código de su manual llamado «Bluetooth HID» o «Pair»). En el teléfono ve a Ajustes → Bluetooth y elígela en la lista.",
          "Para probarla, abre una nota o el buscador de «CAJA» y dispara a un código: deben aparecer los números. Si aparecen, ya funciona en la app.",
          "Lo normal es que al final de cada lectura envíe «Enter» (sufijo CR); viene así de fábrica en la mayoría. Si la tuya no lo envía, también funciona: la app toma el código cuando la pistola deja de escribir (un cuarto de segundo después). En ese caso el código tiene que tener al menos 6 caracteres, como casi todos los de productos.",
        ],
        tips: [
          "En Android, con una pistola Bluetooth conectada puede ocultarse el teclado de la pantalla: es normal, porque el sistema cree que hay un teclado físico. Para volver a verlo, apaga la pistola o actívalo en la barra de notificaciones.",
          "Si los números salen cambiados (por ejemplo «&é\"» en vez de «123»), la pistola está configurada con teclado francés u otro idioma: en su manual escanea el código de «US keyboard» o «English».",
          "Las pistolas Bluetooth a veces envían el código a trompicones (una pequeña pausa en medio). La app lo tiene en cuenta y lo lee igual.",
          "Prueba rápida en la tienda: con «CAJA» abierta, dispara a un producto que tenga el código guardado en su ficha. Debe salir «✓ Nombre añadido (1)» y sonar un pitido. Si sale «Código … no registrado», el producto no tiene ese código: pulsa «Crear producto» o ponlo en su ficha.",
          "La pistola solo actúa en las pantallas «CAJA» y «STOCK» y en la casilla del código de barras de la ficha. Mientras escribes en otra casilla (nombre, precio…) la app no la toma como escáner.",
        ],
      },
      {
        title: "Mermas, roturas y consumo interno",
        isNew: true,
        images: [
          { file: "merma.jpg", caption: "Merma: tipo «Salida / Merma (−)», producto, cantidad y motivo «Rotura / Deterioro». Abajo se ve cómo quedará la existencia (36 → 34)." },
          { file: "z-mermas.jpg", caption: "En el cierre Z, la columna «Merma» muestra lo perdido en el turno (Refresco Cola −2)." },
        ],
        intro: "Una merma es mercancía que sale del inventario sin venderse: se rompe, se vence, se la toma el personal o desaparece. Registrarla mantiene las existencias reales y explica las diferencias en el IPV.",
        steps: [
          "En «STOCK», toca «Movimiento» en el producto.",
          "Elige el tipo «Salida / Merma (−)».",
          "Escribe la cantidad perdida (el costo se rellena solo).",
          "Elige el motivo y toca «Confirmar Movimiento».",
        ],
        bullets: [
          "Motivos ya preparados: «Producto vencido o caducado», «Rotura / Deterioro en almacén o tienda», «Consumo interno / Degustación del personal» y «Pérdida / Extravío no justificado». También puedes escribir el tuyo.",
          "Resta la existencia y queda en el Kardex con fecha, cantidad, costo, motivo y responsable.",
          "Aparece en el cierre Z (columna «Merma» del movimiento del inventario), en el IPVE del período valorada al costo, y en el registro de auditoría.",
          "No mueve dinero de la caja: es una pérdida de mercancía, no de efectivo.",
        ],
        tips: ["Anota las mermas el mismo día: así el conteo del cierre cuadra y sabes cuánto pierdes cada mes por roturas o vencimientos."],
      },
      {
        title: "Devoluciones de clientes: ¿anular la venta o hacer una entrada?",
        isNew: true,
        intro: "Depende de si la venta está registrada en la app.",
        bullets: [
          "Hay ticket de la venta: ANULA la venta desde el historial de tickets (🧾) en CAJA (ver «Anular una venta» en el capítulo de ventas). Así deja de contar como venta, los productos vuelven al inventario y, si devuelves el dinero de una venta de otro turno, el cierre lo resta de la caja.",
          "No hay ticket (la mercancía vuelve sin una venta registrada): en STOCK → «Movimiento» → «Entrada (+)» con el motivo «Devolución de cliente». Solo suma existencias; no toca ventas ni caja.",
          "Si el producto devuelto viene roto y no se puede vender: anula la venta (o haz la entrada) y después registra una merma con el motivo «Rotura / Deterioro».",
        ],
        warning: "No uses «Entrada» para una venta que tiene ticket: la venta seguiría contando y el cierre no cuadraría.",
      },
      {
        title: "Alertas de stock bajo",
        bullets: [
          "Cuando un producto baja de su aviso de stock, aparece la campana roja en la barra superior.",
          "Ajustes → «Alertas de Stock & Notificaciones»: sonido, vibración y notificaciones del sistema. «Emitir Alerta de Prueba» comprueba que funcionan.",
        ],
        steps: [
          "Pon el umbral de cada producto: STOCK → editar el producto → «UMBRAL DE ALERTA (STOCK BAJO)» (por ejemplo 5) → guardar.",
          "Cuando una venta o una salida deja el producto en el umbral o por debajo, suena, vibra y sale arriba el aviso «⚠️ Stock Crítico: (producto) — Quedan sólo X u». Si llega a 0, el aviso es «🚨 Producto Agotado».",
          "Desde el aviso: «Reponer +5 u» suma 5 unidades al momento (queda en el Kardex como «Reposición rápida»); «Ver Stock» abre el inventario.",
          "La campana roja de arriba muestra cuántos productos están en alerta. Tócala para ver la lista («Centro de Alertas de Stock») y reponer con +5 / +10 o editar el producto.",
          "En STOCK, el botón «Stock Bajo (N)» muestra solo esos productos, con la existencia, el mínimo y cuánto falta.",
        ],
        tips: [
          "La «Alerta de prueba» es solo un ejemplo: no usa ningún producto real ni cambia existencias.",
          "Si «Reponer +5 u» no es lo que llegó, mejor registra la entrada real en STOCK → «Movimiento» → «Entrada (+)» con su costo.",
        ],
      },
    ],
  },
  {
    id: "usuarios",
    icon: "👤",
    title: "Usuarios, turnos y seguridad",
    summary: "Cada vendedor con su PIN, ventas y cierres a su nombre, y bloqueo de pantalla.",
    isNew: true,
    sections: [
      {
        title: "Activar los usuarios (una sola vez)",
        images: [{ file: "usuarios.jpg", caption: "Ajustes → Usuarios y turnos: turno abierto, lista de usuarios, «Seguridad de la pantalla» y el formulario «Añadir usuario»." }],
        intro: "Es opcional. Mientras no crees usuarios, la app funciona sin PIN.",
        steps: [
          "Ve a Ajustes → «Usuarios y turnos».",
          "Escribe tu nombre y un PIN de 4 a 6 números, repítelo y toca «Crear administrador y activar turnos». El primer usuario siempre es Administrador y su turno queda abierto.",
          "Crea un usuario para cada vendedor: nombre, rol «Vendedor», su PIN y «Crear usuario».",
        ],
        tips: [
          "Crea al menos dos administradores (por ejemplo tú y una persona de confianza): si un administrador olvida su PIN, el otro puede cambiárselo.",
        ],
        warning: "Los PIN no se pueden recuperar. Solo un administrador puede crear usuarios, cambiar PIN o eliminar usuarios.",
      },
      {
        title: "Empezar y cambiar de turno",
        images: [{ file: "turno.jpg", caption: "«¿Quién trabaja ahora?»: cada persona toca su nombre y escribe su PIN." }],
        steps: [
          "Sin turno abierto aparece «¿Quién trabaja ahora?». Cada persona toca su nombre y escribe su PIN.",
          "El nombre del vendedor del turno se ve en la barra superior.",
          "Para cambiar de vendedor, toca ese nombre (o «Cambiar de usuario» en Ajustes) y entra el siguiente con su PIN.",
          "Al registrar el cierre de caja Z, el turno termina y la app pide el siguiente usuario.",
        ],
        bullets: [
          "Cada venta guarda el vendedor; el recibo muestra «Atendido por».",
          "Los movimientos de stock y el cierre Z quedan a nombre del usuario del turno.",
        ],
      },
      {
        title: "Bloquear la pantalla",
        intro: "El bloqueo protege la caja si el teléfono o la tablet se queda sin vigilancia. El turno sigue abierto y la venta en curso no se pierde.",
        bullets: [
          "Candado 🔒 de la barra superior (o «Bloquear ahora» en Ajustes): bloquea al instante.",
          "«Pedir PIN al abrir la app»: pide el PIN al abrir la app y al volver a ella tras más de 30 segundos fuera.",
          "«Bloquear si nadie toca la pantalla durante un tiempo»: escribe los minutos (1 a 240) o usa los botones 1, 2, 5, 10, 15, 30 min o 1 hora. Cada toque reinicia el contador, y cerrar la app no lo reinicia.",
        ],
        tips: ["Las opciones de seguridad están en Ajustes → Usuarios y turnos → «Seguridad de la pantalla». Solo un administrador puede cambiarlas."],
      },
      {
        title: "Desbloquear",
        images: [{ file: "bloqueo.jpg", caption: "Pantalla bloqueada: indica de quién es el turno; «Otro usuario» permite que entre otra persona con su propio PIN." }],
        steps: [
          "En la pantalla bloqueada, escribe el PIN del vendedor del turno o el de un administrador y toca «Entrar».",
          "Si entra otra persona, toca «Otro usuario», elige su nombre y escribe su PIN: empieza su propio turno y lo que venda queda a su nombre.",
        ],
        tips: ["El PIN de otro vendedor no desbloquea el turno de un compañero."],
      },
      {
        title: "PIN equivocado varias veces",
        intro: "Para que nadie pueda adivinar un PIN probando números, la app hace esperar después de varios fallos seguidos.",
        steps: [
          "Los 5 primeros PIN equivocados solo muestran «PIN incorrecto». A partir del tercero, la app avisa de cuántos intentos quedan.",
          "Al 5.º fallo el teclado se apaga y sale «⏳ Demasiados PIN incorrectos. Espera 30 s…» con la cuenta atrás.",
          "Cuando termina la espera, escribe el PIN correcto. Cada nuevo fallo dobla la espera (1 min, 2 min, 4 min… hasta 15 min como máximo).",
          "Al acertar el PIN, el contador vuelve a cero.",
        ],
        tips: [
          "Cerrar y volver a abrir la app no quita la espera.",
          "Si un vendedor olvidó su PIN, no hace falta esperar: un administrador entra con el suyo y se lo cambia en Ajustes → Usuarios y turnos → «Cambiar PIN».",
        ],
      },
      {
        title: "Qué puede hacer un vendedor",
        intro: "Cuando el turno es de un usuario con rol «Vendedor», la app esconde las partes del dueño.",
        bullets: [
          "Puede: vender en la Caja, cobrar, usar Mesas/Cuentas y Envíos, consultar el Stock (existencias y precio de venta) y hacer el cierre de caja Z de su turno.",
          "No ve: las pestañas IPVE y AJUSTES (desaparecen de la barra de abajo), el engranaje de Ajustes, «Respaldos», ni la configuración de varios equipos.",
          "En Stock no ve costos, valoración, Kardex ni los botones +Stock, Editar, Eliminar, Movimiento, Categorías, PDF, Excel o «+» (crear producto). Arriba sale «👀 Modo vendedor».",
          "Si escanea un código en Stock, la app solo le busca el producto en la lista.",
          "No puede anular ventas (eso ya era solo del administrador).",
          "Puede ver el aviso de lotes vencidos, pero no «Dar de baja»: le sale «Avisa a un administrador».",
          "Puede anotar gastos nuevos, pero no cambiar ni borrar un gasto ya guardado: le sale «🔒 Solo un administrador puede cambiar o borrar un gasto ya anotado».",
        ],
        steps: [
          "Si un vendedor llega a una parte del dueño (por ejemplo desde un aviso), sale «🔒 Solo para el administrador».",
          "Toca «Volver a la Caja» para seguir vendiendo.",
          "O toca «Cambiar de usuario» para que entre el administrador con su PIN.",
        ],
        tips: ["Para hacer entradas de mercancía o cambiar precios, entra como administrador y luego vuelve a pasar el turno al vendedor."],
      },
    ],
  },
  {
    id: "cierre",
    icon: "🧾",
    title: "Cierre de caja (Informe Z)",
    summary: "Arqueo del turno por moneda, calculadora de billetes, ventas por vendedor y descuadres.",
    sections: [
      {
        title: "Qué muestra el cierre",
        bullets: [
          "«Ventas del turno»: todas las ventas desde el último cierre Z, aunque ese cierre fuera ayer. Si es el primer cierre del día, el informe dice «desde el inicio del día».",
          "Ventas en efectivo, transferencias, número de tickets y total del turno.",
          "Ventas por vendedor (si hay usuarios).",
          "Responsable del turno: el usuario que hace el cierre.",
        ],
      },
      {
        title: "Hacer el arqueo paso a paso",
        images: [{ file: "cierre-billetes.jpg", caption: "Arqueo: fondo de caja inicial, efectivo contado y la Calculadora de Billetes de Cuba con los billetes de 20.000 y 10.000." }, { file: "cierre-monedas.jpg", caption: "Efectivo por moneda: lo esperado en cada moneda (CUP y divisas) y la casilla para escribir lo contado." }],
        steps: [
          "Abre la pestaña «CIERRE».",
          "Escribe el «Fondo de caja inicial» (el efectivo con el que empezó el turno).",
          "Cuenta el efectivo en CUP con la «Calculadora de Billetes de Cuba» (incluye los billetes de 10.000 y 20.000): escribe cuántas piezas hay de cada billete y la app suma.",
          "En «Efectivo por moneda» escribe lo contado en cada divisa (USD, EUR, MLC) si cobraste en divisas.",
          "Compara «Efectivo teórico esperado» con lo contado: verde = caja cuadrada, azul = sobrante, rojo = faltante.",
          "Opcional: cuenta el inventario físico producto por producto para comparar con el stock del sistema.",
          "Escribe observaciones si hace falta y toca «CERRAR DÍA Y REGISTRAR BALANCE Z».",
          "Primero se abre la «Vista previa del Informe Z». Arriba un cartel amarillo dice que el turno todavía no está cerrado. Revisa las cifras: puedes sacar el PDF, el Excel o mandarlo por WhatsApp sin cerrar nada.",
          "Si algo no cuadra, toca «Volver sin cerrar», la ✕ de arriba o fuera del informe. El turno sigue abierto y puedes corregir el conteo.",
          "Cuando esté todo bien, toca «✅ Confirmar y cerrar el turno». Solo entonces se guarda el cierre, se hace la copia de seguridad y aparece «✅ Turno cerrado».",
          "Si al abrir la app sale «No se pudieron leer los datos guardados», ciérrala del todo (quítala de las apps recientes) y ábrela otra vez antes de vender o cerrar caja.",
          "Si te faltan cierres o ventas: Ajustes → Copia de seguridad → «📤 Restaurar». Si arriba sale «🗂️ Copias apartadas automáticamente», toca «Revisar» en la que tenga más cierres: verás qué contiene y solo se restaura si tocas «Confirmar y Restaurar». En Ajustes → Diagnóstico, «Arranques recientes» dice si hubo algún problema al abrir la app.",
          "La copia de seguridad automática del cierre ya lleva ese cierre dentro. Si algún día la restauras, el turno sigue cerrado y no vuelven a salir sus ventas.",
        ],
      },
      {
        title: "Después del cierre",
        images: [{ file: "informe-z.jpg", caption: "Informe Z: balance de caja, arqueo por moneda y descuadre, con botones para PDF, Excel, WhatsApp, Telegram, correo y copiar." }],
        bullets: [
          "El Informe Z queda en «Historial de Cierres Registrados» → «Ver Z-Report».",
          "Desde el informe: enviar por WhatsApp o Telegram, correo, copiar el texto o imprimir / guardar PDF con líneas de firma.",
          "«Exportar Historial (Excel)»: archivo de Excel (.xlsx) que se abre bien en Excel de Windows, Mac y Android, y en Google Sheets.",
          "Excel de un solo cierre: abre el Informe Z y toca «Excel». Elige «Almacenamiento Interno» (se guarda en Documentos) o compartir. El archivo se llama «Cierre_Caja_Z_(fecha)_(negocio).xlsx» y lleva: negocio, cajero, fecha (o «Fecha del turno» y «Cerrado el» si se cerró otro día), datos fiscales, el balance de caja con el descuadre y las observaciones, y el inventario contado.",
          "Para abrirlo en Android: toca el archivo en «Archivos → Documentos» o en WhatsApp; se abre con Excel, Google Sheets o WPS Office.",
          "Si está activado, se guarda una copia de seguridad automática al cerrar (ver capítulo «Copias de seguridad»).",
          "Pedidos a domicilio en efectivo que aún no te han pagado: cuentan en el total vendido, pero no en «debe haber en la caja», porque ese dinero lo trae el repartidor. En el Cierre y en el Informe Z salen en una línea aparte: «Efectivo por cobrar (pedidos a domicilio)».",
          "Cuando el repartidor te dé el dinero, márcalo: en el pedido (Pago → Pagado) o en el Historial de Tickets con «✓ Marcar cobrado». Si lo cobras en un turno posterior, ese Cierre lo suma a la caja con la línea «+ Cobros de pedidos a domicilio de turnos anteriores».",
          "Al cerrar un Informe Z ya registrado (desde el historial) aparece el cartel «✅ Turno cerrado» con el nombre de quien cerró, las horas del turno, los tickets, el total vendido y si la caja cuadra. Así el vendedor sabe que su turno terminó.",
          "Con usuarios y PIN, toca «Pasar al turno siguiente (pedir PIN)»: se abre «¿Quién trabaja ahora?» y la siguiente persona entra con su PIN. Sin usuarios, el botón dice «Empezar el turno siguiente».",
        ],
        tips: ["Puedes hacer varios cierres en el mismo día (uno por turno): cada uno cuenta solo las ventas desde el anterior."],
      },
      {
        title: "Se me olvidó el cierre / el turno pasa de medianoche",
        isNew: true,
        intro:
          "El turno no termina a las 12 de la noche: termina cuando haces el cierre Z. Si se te olvidó cerrar, o tu negocio abre de noche (bar, cafetería, discoteca), no pierdes nada: el cierre siguiente incluye todas las ventas desde el último cierre.",
        steps: [
          "Si te das cuenta esa misma noche (por ejemplo a las 2 de la madrugada): abre «CIERRE» y hazlo como siempre. Arriba verás «⏰ Este turno viene del … y no se cerró». La hora que indica es cuando empezó el turno, es decir, el cierre anterior (o el comienzo del día si no había ninguno), y es la misma que saldrá en el Informe Z («Turno: desde el …»).",
          "Cuenta el dinero que hay en la caja en ese momento y toca «CERRAR DÍA Y REGISTRAR BALANCE Z».",
          "El Informe Z se guarda con la fecha del día en que empezó el turno, y su línea «Turno» dice desde qué día y hora hasta qué día y hora (por ejemplo «desde el 09/12 18:00 hasta el 10/12 02:05»). Si cierras días después, la cabecera lo dice claro: «Fecha del turno: 10/12/2026 • Cerrado el 14/12/2026 a las 14:39»; así nadie lo confunde con un cierre hecho el día 10.",
          "Si te das cuenta a la mañana siguiente: al abrir «CAJA» aparece el aviso «⏰ Falta el cierre Z del turno del …». Toca «Cerrar ahora» y haz el cierre ANTES de la primera venta del día.",
        ],
        bullets: [
          "Si vendes sin haber hecho el cierre pendiente, esas ventas nuevas también entran en ese cierre (un solo informe para los dos días). No se pierde nada, pero es mejor cerrar antes para que cada día tenga su informe.",
          "El aviso de CAJA sale a partir de las 5 de la madrugada, para no molestar a los negocios que siguen abiertos pasada la medianoche.",
          "Con varios dispositivos, el cierre lo hace la caja principal: los terminales secundarios no muestran este aviso.",
        ],
        tips: [
          "Para no olvidarlo: haz el cierre como último paso del día, antes de apagar las luces, y pon una alarma en el teléfono a la hora de cerrar.",
          "El IPV se calcula con las ventas y movimientos de cada día, no con el cierre: las ventas de ayer siguen saliendo en el IPV de ayer aunque cierres hoy. Solo los ajustes del recuento físico que hagas en ese cierre quedan con la fecha y hora en que cierras.",
        ],
      },
      {
        title: "Gastos del negocio",
        isNew: true,
        images: [
          { file: "gastos-cierre.jpg", caption: "Pestaña CIERRE: la tarjeta «Gastos y Registro de Ingresos (RIG)» dice cuánto has gastado hoy y cuánto salió de la caja. Abajo, «＋ Anotar gasto» y «📒 Registro del mes»." },
          { file: "gastos-lista.jpg", caption: "Lista de gastos del mes, agrupados por día. Arriba, los totales del mes (ingresos, gastos y ganancia) y lo gastado en cada concepto. El gasto con «📎 foto» tiene la foto de su factura." },
          { file: "gasto-nuevo.jpg", caption: "Nuevo gasto: concepto (Mercancías para vender), qué compraste, importe y moneda, fecha, forma de pago y proveedor." },
        ],
        intro: "Anota lo que pagas para saber tu ganancia real y tener el Registro de Ingresos y Gastos listo para la ONAT. Está en la pestaña CIERRE, tarjeta «Gastos y Registro de Ingresos (RIG)».",
        steps: [
          "Abre la pestaña «CIERRE» y toca «＋ Anotar gasto».",
          "Toca «＋ Registrar un gasto».",
          "Elige el concepto: mercancías para vender, materias primas e insumos, combustible, electricidad/agua/gas, alquiler, salarios, transporte, reparaciones, teléfono e internet, impuestos y tasas, seguridad social u otros gastos.",
          "Escribe qué compraste o pagaste (por ejemplo «2 cajas de cerveza» o «Corriente de noviembre») y el importe.",
          "Si lo pagaste en USD, EUR o MLC, toca la moneda: la app lo pasa a CUP con la tasa configurada y te muestra el resultado debajo.",
          "Revisa la fecha (por defecto es hoy; cámbiala si anotas un gasto de otro día) y elige «💵 Efectivo» o «📲 Transf.».",
          "Escribe el proveedor si quieres (a quién le pagaste).",
          "Si el dinero salió de la caja registradora, marca «Salió del dinero de la caja».",
          "Deja marcado «Tengo factura o comprobante» si tienes el papel; desmárcalo si no lo tienes.",
          "Si quieres, añade la foto de la factura (ver «Fotos de los comprobantes»).",
          "Toca «Guardar gasto». Aparece en la lista, en el día que le corresponde.",
        ],
        bullets: [
          "Para corregir un gasto, tócalo en la lista: se abre el mismo formulario con sus datos. Cambia lo que haga falta y toca «Guardar gasto».",
          "Para borrarlo, ábrelo y toca «Eliminar». Los gastos editados y borrados quedan anotados en el «Registro de actividad».",
          "Con ‹ y › arriba cambias de mes. Los recuadros de arriba muestran los ingresos, los gastos y la ganancia (o pérdida) del mes que estás viendo.",
          "Debajo del botón verde verás cuánto has gastado en cada concepto ese mes.",
          "En la lista, cada gasto indica el concepto, la forma de pago, «de la caja» si salió de la caja, el proveedor y «sin comprobante» si no tiene papel.",
          "Si usas varios teléfonos sincronizados, los gastos se ven en todos (sin las fotos: cada foto se queda en el teléfono que la hizo).",
        ],
        tips: [
          "Las compras de mercancía que registras en Stock como «Entrada» con costo ya cuentan como gasto en el Registro (si está activada esa opción en «Ajustar»). No las anotes otra vez aquí, o se contarían dos veces.",
          "Anota los gastos el mismo día: es más fácil acordarse y el cierre de caja cuadra mejor.",
        ],
      },
      {
        title: "Gastos pagados con el dinero de la caja",
        isNew: true,
        intro: "Si pagas algo con el efectivo de la caja (por ejemplo, el pan o unas bolsas), ese dinero ya no estará cuando cuentes al cerrar. Marcando «Salió del dinero de la caja» el cierre lo tiene en cuenta.",
        bullets: [
          "El cierre de caja resta esos gastos del efectivo esperado: Efectivo esperado = Fondo inicial + Ventas en efectivo − Gastos de la caja − Devoluciones pagadas.",
          "En el informe Z aparece la línea «Gastos pagados de la caja» con el total del turno.",
          "La tarjeta de gastos en CIERRE te dice cuánto salió hoy de la caja.",
          "Si lo pagaste con tu propio dinero o por transferencia, NO marques la casilla: la caja no se toca.",
          "Si los gastos y devoluciones anotados como pagados de la caja suman más que lo que había, el efectivo esperado sale negativo y el cierre lo explica con un aviso. El efectivo contado nunca puede ser negativo (como mínimo 0): cuenta lo que hay de verdad y la diferencia saldrá como sobrante.",
        ],
        warning: "Si se te olvida marcar la casilla, al cerrar te faltará ese dinero. Abre el gasto, márcala y guarda antes de hacer el cierre.",
      },
      {
        title: "Fotos de los comprobantes",
        isNew: true,
        images: [
          { file: "gasto-foto-vacia.jpg", caption: "Al final del formulario está el recuadro «📷 FOTO DEL COMPROBANTE (opcional)» con los botones «📷 Hacer foto» y «🖼️ De la galería»." },
          { file: "gasto-foto.jpg", caption: "Con la foto puesta se ve una miniatura, lo que ocupa (aquí 21 KB) y los botones «Cambiar» y «Quitar foto»." },
          { file: "gasto-visor.jpg", caption: "Al tocar «📎 foto» en la lista se abre la factura en grande con la fecha, el proveedor y el importe. Botones: «📤 Compartir», «✏️ Cambiar» y «Cerrar»." },
        ],
        intro: "Puedes guardar la foto de la factura, el vale o el recibo de cada gasto. Así tienes el papel siempre a mano, aunque se pierda o se borre la tinta, y puedes enseñarlo a la ONAT o a tu contador.",
        steps: [
          "Al anotar o editar un gasto, baja hasta «📷 FOTO DEL COMPROBANTE (opcional)».",
          "Toca «📷 Hacer foto» para usar la cámara, o «🖼️ De la galería» si ya tienes la foto en el teléfono (por ejemplo, una factura que te mandaron por WhatsApp).",
          "Haz la foto con buena luz, con el papel entero y recto. La app la reduce sola para que ocupe poco (normalmente entre 50 y 150 KB), sin dejar de leerse.",
          "Verás la miniatura. Tócala para verla en grande. Si salió mal, toca «Cambiar»; para quitarla, «Quitar foto».",
          "Toca «Guardar gasto». En la lista aparece la etiqueta «📎 foto».",
        ],
        bullets: [
          "Al poner una foto, la casilla «Tengo factura o comprobante» se marca sola.",
          "Toca «📎 foto» en la lista para ver la factura en grande sin abrir el gasto.",
          "«📤 Compartir» guarda la foto en Documentos y abre el menú de compartir del teléfono: puedes mandarla por WhatsApp, Telegram, correo…",
          "«✏️ Cambiar» abre el gasto para poner otra foto o quitarla.",
          "La foto no se guarda en la galería del teléfono: solo vive dentro de CajaMaster.",
          "Las fotos se guardan en este teléfono y en sus copias de seguridad. NO se envían a los otros dispositivos sincronizados, para no gastar datos ni espacio en ellos. En los demás teléfonos el gasto se ve igual, pero sin la foto.",
          "Si restauras una copia de seguridad hecha en este teléfono, las fotos vuelven con ella.",
        ],
        tips: [
          "La foto es opcional: puedes anotar el gasto sin ella y añadirla luego tocando el gasto.",
          "Guarda también el papel original: la foto es un respaldo, no lo sustituye ante la ONAT.",
        ],
      },
      {
        title: "Registro de Ingresos y Gastos (RIG)",
        isNew: true,
        images: [
          { file: "rig.jpg", caption: "Pestaña «📒 Registro (RIG)»: botones PDF, Compartir y Excel; la casilla para adjuntar las fotos de los comprobantes y la tabla de ingresos y gastos por día." },
          { file: "rig-tributos.jpg", caption: "Más abajo: qué parte de tus gastos tiene comprobante (aquí 93 %), los ingresos del año frente al límite de 500 000 CUP y los tributos estimados del mes." },
        ],
        intro: "Resumen del mes listo para tu contabilidad y para la ONAT. En CIERRE toca «📒 Registro del mes», o la pestaña «📒 Registro (RIG)» dentro de Gastos.",
        bullets: [
          "Importante: la app te ayuda a llevar el registro, pero no es un sistema homologado por la ONAT. Revisa el registro y los tributos con tu contador antes de declarar.",
          "Muestra día a día lo que vendiste, lo que gastaste y el resultado. «Ver todos los días» muestra también los días sin movimiento.",
          "Ingresos: las ventas del mes (las anuladas no cuentan). Debajo de la tabla ves cuánto cobraste en efectivo y cuánto por transferencia.",
          "Gastos: los gastos que anotaste y, si está activado en «Ajustar», las compras de mercancía registradas en Stock con costo.",
          "Usa ‹ y › para cambiar de mes.",
          "«Gastos con comprobante»: qué parte de tus gastos anotados tiene factura o comprobante. La ONAT pide respaldar al menos el 80 % para poder deducirlos. En verde si llegas; en amarillo te dice cuánto dinero en gastos te falta por respaldar.",
          "«Tributos estimados»: en «Ajustar» elige tu tipo de negocio y la app pone los porcentajes. TCP Régimen General: 10 % ventas o servicios + 5 % pago a cuenta de ingresos personales. TCP Régimen Simplificado: 20 % sobre los ingresos menos el mínimo exento mensual. MIPYME/CNA: 10 % ventas + 1 % contribución territorial.",
          "Si anotas gastos de «Salarios», se añaden el 5 % por la fuerza de trabajo y el 14 % de seguridad social sobre esos salarios.",
          "Puedes cambiar cualquier porcentaje o activar la contribución territorial del 1 % si te corresponde.",
          "El PDF lleva el titular, el NIT y la licencia de Ajustes → Datos del Establecimiento. Si en «Ajustar» escribes otro nombre o NIT, se usan esos.",
        ],
        warning: "Los tributos son una estimación: comprueba los porcentajes de tu régimen con la ONAT o con tu contador antes de declarar.",
      },
      {
        title: "Exportar el Registro: PDF, Excel y fotos",
        isNew: true,
        images: [
          { file: "rig-anexo.jpg", caption: "Anexo al final del PDF: «ANEXO · COMPROBANTES DE GASTOS» con cada foto, su fecha, proveedor, concepto e importe (4 fotos por página)." },
        ],
        steps: [
          "Abre el Registro del mes que quieres (‹ y › para cambiar de mes).",
          "Si quieres incluir las fotos de las facturas, marca «Adjuntar al PDF las fotos de los comprobantes». Solo aparece si ese mes hay gastos con foto, e indica cuántas son y cuánto crecerá el PDF.",
          "Toca «📄 PDF» para guardarlo en el teléfono, o «📤 Compartir» para mandarlo directamente por WhatsApp, Telegram, correo…",
          "Toca «📊 Excel» para guardar el registro como hoja de cálculo (.xlsx). Se guarda en Documentos y se abre el menú para compartirlo.",
        ],
        bullets: [
          "El PDF trae: los totales del mes, la tabla día a día, los gastos por concepto, el detalle de cada gasto y los tributos estimados.",
          "Con la casilla marcada se añade al final el anexo con las fotos de los comprobantes, en el orden de los gastos.",
          "La casilla viene desmarcada cada vez: tú decides cuándo quieres el PDF con fotos (más completo) y cuándo sin ellas (más ligero para enviar).",
          "Cada foto suma unos 50–150 KB al PDF. Con muchas fotos el archivo puede pasar de unos pocos MB: piensa en el espacio de tu teléfono y en los datos si lo vas a enviar.",
          "El Excel no lleva fotos: solo los números.",
        ],
      },
      {
        title: "Preguntas frecuentes sobre gastos",
        isNew: true,
        bullets: [
          "¿Compré mercancía: la anoto como gasto o como entrada en Stock? — Si la vas a vender, mejor como «Entrada» en Stock con su costo: sube las existencias y cuenta como gasto en el Registro. Anótala como gasto solo si no llevas esa mercancía en el inventario.",
          "¿Por qué no me cuadra la caja después de pagar algo? — Probablemente no marcaste «Salió del dinero de la caja». Abre el gasto, márcalo y guarda.",
          "¿Pagué en dólares? — Elige USD al anotarlo: la app lo pasa a CUP con la tasa configurada y guarda también el importe en dólares.",
          "¿Me equivoqué de fecha o de importe? — Toca el gasto en la lista, corrígelo y guarda.",
          "¿Por qué en el otro teléfono no veo la foto? — Las fotos no se sincronizan: se quedan en el teléfono donde se hicieron y en sus copias de seguridad.",
          "¿Ocupan mucho las fotos? — Poco: cada una suele quedar entre 50 y 150 KB. 100 facturas ocupan más o menos lo mismo que una sola foto normal de la cámara.",
          "¿Se pierden las fotos si cambio de teléfono? — No, si pasas una copia de seguridad del teléfono viejo al nuevo: las fotos van dentro.",
          "¿Qué pasa si borro un gasto? — Se borra también su foto.",
        ],
      },
      {
        title: "Límite anual de ingresos (TCP)",
        isNew: true,
        intro: "Si tu perfil es TCP, el Registro muestra cuánto has ingresado en el año y qué parte es de 500 000 CUP, la referencia del trabajo por cuenta propia.",
        bullets: [
          "Barra verde: vas lejos del límite.",
          "Barra amarilla a partir del 80 %: prepárate para un posible cambio de régimen o para constituir una MIPYME.",
          "Las ventas anuladas no cuentan.",
        ],
        warning: "Comprueba con la ONAT la cifra vigente para tu actividad.",
      },
    ],
  },
  {
    id: "reportes",
    icon: "📊",
    title: "Reportes IPVE",
    summary: "Informe oficial de precios, ventas y existencias con costo, utilidad y firmas.",
    sections: [
      {
        title: "Generar el informe",
        images: [{ file: "ipve.jpg", caption: "Pestaña IPVE: periodo del informe y botones para compartir, imprimir o descargar el documento oficial en PDF." }],
        steps: [
          "Abre la pestaña «IPVE».",
          "Elige el periodo: hoy, semana, mes, mes anterior, todo o un rango «Desde / Hasta».",
          "Revisa los totales: importe vendido, costo de mercancía, ganancia bruta y valor del stock final.",
          "Toca «Descargar Documento Oficial PDF» para guardarlo, compartirlo o imprimirlo.",
          "Toca «Descargar en Excel» para tener el mismo informe como hoja de cálculo (.xlsx): una fila por producto con inicial, entradas, mermas, final, vendido, costo, precio, importe, utilidad y margen. Arriba lleva el negocio, el responsable, el período y los datos fiscales (NIT, licencia y cuenta fiscal), igual que el PDF.",
        ],
        tips: [
          "«Compartir» crea el PDF y abre el menú del sistema (WhatsApp, Telegram, correo). «Descargar Documento Oficial PDF» lo guarda en el teléfono.",
          "En un móvil los botones de PDF y Excel están debajo de «Compartir» e «Imprimir», en cualquier modo de diseño (Teléfono, Tablet o Pantalla completa). En una pantalla ancha están arriba a la derecha.",
        ],
      },
      {
        title: "Cómo leer las columnas (y comprobar que cuadra)",
        isNew: true,
        bullets: [
          "INV. INICIAL: lo que había al empezar el período. ENTRADAS: la mercancía que entró (compras, devoluciones). DISP. VENTA = inicial + entradas.",
          "MERMAS: lo que salió sin venderse. VENDIDO: unidades vendidas (las ventas anuladas no cuentan).",
          "«Ajuste Físico» (recuento): fija la existencia real. Si contaste más de lo que decía la app, la diferencia suma en ENTRADAS (sobrante); si contaste menos, suma en MERMAS (faltante).",
          "INV. FINAL = disponible − mermas − vendido. Ejemplo: 41 entradas − 6 mermas − 1 vendido = 34.",
          "Si todo cuadra, el informe dice «Control Oficial Verificado» y, en el pie, «Verificado Conforme (100% Cuadre)».",
          "«Stock Final en Existencia» y su valoración cuentan solo la mercancía que hay de verdad: un producto con inventario final negativo cuenta como 0 ahí (no resta valor).",
          "IMPORTE (vendido): es el dinero que se cobró de verdad en los tickets del período, al precio de cada venta y con los descuentos. Si cambiaste el precio de un producto, las ventas anteriores siguen contando al precio de entonces.",
          "PRECIO: el precio al que se vendió. Si se vendió a precios distintos (por ejemplo antes y después de un cambio, o con descuento), muestra el precio medio cobrado (importe ÷ unidades). La «Valoración a Precio de Venta» de lo que queda en existencia usa el precio de hoy.",
          "«Cobrado en Efectivo» + «Transferencias / Pagos Digitales» = IMPORTE total, sin decimales raros: cada uno es la suma real de los tickets cobrados de esa forma.",
        ],
        steps: [
          "Para comprobarlo: 1) en «Caja» → historial de tickets, suma los tickets del período (sin los anulados); 2) compara con el IMPORTE total del IPV: deben ser iguales; 3) el efectivo del IPV debe coincidir con la suma de los tickets en efectivo.",
        ],
      },
      {
        title: "Aviso «vendido sin entrada registrada» (inventario negativo)",
        isNew: true,
        intro: "Si se vende un producto que, según la app, no tenía existencias (por ejemplo, se dio de alta con stock 0 y nunca se registró su entrada), el inventario final sale en negativo. El informe lo muestra tal cual, en rojo, para que lo veas; nunca lo esconde poniendo 0.",
        bullets: [
          "En pantalla aparece un aviso rojo con los productos afectados, y su INV. FINAL sale en rojo (por ejemplo −2).",
          "En un terminal, «Diagnóstico» muestra «Ventas solo en este terminal (antes de vincular)» si tiene ventas que la caja principal no tiene: por eso su informe puede tener más ventas que el de la caja.",
          "En el PDF, el encabezado dice «[REVISAR] … vendidos sin entrada registrada» y el pie «Revisar: inventario final negativo» en lugar de «100% Cuadre».",
          "Si después das entrada a mercancía de ese producto, el IPV hace como el almacén (que se quedó en 0, no en negativo): las unidades vendidas sin existencias cuentan como entrada no registrada, y el INV. FINAL vuelve a coincidir con «STOCK» (desde la 1.6.78).",
          "Productos creados en otro equipo (por ejemplo en la web de la caja principal): el informe parte de su existencia real de hoy y calcula hacia atrás, así que el INV. FINAL coincide con lo que hay en «STOCK». Las entradas que se hicieron en el otro equipo antes de la versión 1.6.39 no dejaron rastro en este equipo: quedan sumadas en el INV. INICIAL.",
        ],
        steps: [
          "Mira qué productos salen en el aviso.",
          "Antes de nada, mira la existencia del producto en «STOCK». Si allí la cantidad ya es la real, NO registres una entrada (sumarías mercancía que no existe): usa «Ajuste Físico» con esa misma cantidad.",
          "Si la mercancía sí entró y en «STOCK» falta, regístrala: toca «Movimiento» en el producto → «Entrada (+)», con la cantidad que llegó y su costo.",
          "Si fue un error de conteo, corrígelo con «Ajuste Físico» (fija la existencia real).",
          "Vuelve a generar el informe: el aviso desaparece cuando cuadra.",
        ],
        tips: ["Para que el informe cuadre desde el principio, registra siempre una «Entrada (+)» cuando llega mercancía, y da de alta los productos con su stock real."],
      },
      {
        title: "Con varios dispositivos: el informe oficial, en la caja principal",
        isNew: true,
        bullets: [
          "La caja principal recibe todas las ventas de los terminales (cada venta espera su confirmación), así que su informe es el completo. Saca el IPV oficial y el cierre desde ella.",
          "Los terminales también reciben las ventas y anulaciones de la caja principal. Cada pocos minutos, y cada vez que se reconectan, comparan con la caja un resumen por día y reciben lo que les falte. Si un terminal estuvo sin conexión, se pone al día solo.",
          "Las ventas que un terminal hizo antes de vincularse con la caja se quedan solo en ese terminal: no se añaden a la caja principal, para no mezclar ventas de antes con el informe oficial.",
        ],
      },
      {
        title: "Personalizar el encabezado y las firmas",
        steps: [
          "Toca «Editar Encabezado».",
          "Cambia el nombre del establecimiento, títulos, responsable, teléfono, dirección y los cargos de las firmas.",
          "«Guardar Cambios». «Valores por defecto» restaura los originales.",
        ],
      },
      {
        title: "Otras opciones",
        bullets: [
          "«Exportar Excel» y «Exportar JSON»: datos del informe para Excel o auditoría.",
          "«Vista Tabla» o «Vista Fichas Móvil» según tu pantalla.",
          "Analista con IA: preguntas sobre ventas y stock en lenguaje natural (necesita la IA configurada en Ajustes e internet). Cuando preguntas cuánto hay de un producto, usa la existencia real de «STOCK» (desde la 1.6.78). Aun así, la IA puede equivocarse: para cifras exactas mira STOCK o el IPV.",
          "Con la respuesta del analista: «🔊 Escuchar» la lee en voz alta (pulsa «⏹ Detener» para parar), «📄 Guardar PDF» o «📤 Compartir PDF» crea un informe con la pregunta y la respuesta, y «💬 Enviar texto» o «📋 Copiar» la pasan a WhatsApp, Telegram u otra app.",
          "El panel interno de capital inmovilizado y riesgos no se incluye en el PDF oficial.",
        ],
      },
    ],
  },
  {
    id: "envios",
    icon: "🛵",
    title: "Envíos a domicilio",
    summary: "Pedidos desde WhatsApp o Telegram, repartidores propios, agencias y avisos al cliente.",
    sections: [
      {
        title: "Crear un pedido",
        images: [{ file: "envio-nuevo.jpg", caption: "Nuevo pedido a domicilio: «Pegar WhatsApp / Telegram» o el formulario con cliente, teléfono, dirección y productos." }],
        steps: [
          "Abre la pestaña «ENVÍOS» → «Nuevo pedido».",
          "Opción rápida: «Pegar WhatsApp / Telegram», toca «📋 Pegar» (o pega el mensaje del cliente a mano) y toca «Autocompletar Formulario». Revisa siempre lo que ha leído, sobre todo la forma de pago.",
          "Revisa o escribe cliente, teléfono y dirección exacta (opcional: enlace GPS / Google Maps).",
          "Añade los productos. Si pides más de lo que hay en stock, sale un aviso amarillo («Solo hay N en stock»): da entrada a la mercancía antes, o el almacén se queda en 0 y el IPV marcará la diferencia.",
          "Escribe tarifa de envío, propina y tiempo estimado.",
          "Elige método de pago (efectivo al entregar o Transfermóvil) y estado del pago.",
          "Guarda el pedido.",
        ],
      },
      {
        title: "Despachar y seguir el pedido",
        isNew: true,
        steps: [
          "En la tarjeta del pedido avanza el estado: «Preparar 📦» → «Marcar Listo 📦» → «Despachar 🛵».",
          "En «¿Quién lo lleva?» elige «Repartidor propio» (de tu lista) o «Agencia de mensajería» (solo salen las agencias activas).",
          "Si es una agencia y te da un código de envío, escríbelo (es opcional). Elige el tiempo estimado de entrega.",
          "Toca «Poner en ruta 🛵».",
          "Aparecen dos botones: «Enviar el pedido a…» abre WhatsApp con el mensaje para el repartidor o la agencia (dónde recoger, a quién entregar, la dirección, lo que lleva, cuánto cobrar y el código). Si la agencia solo tiene teléfono fijo, el botón copia el mensaje y abre la llamada; si solo tiene web, abre su web.",
          "«Avisar al cliente» abre WhatsApp con el aviso de que el pedido va en camino. Toca «Listo» al terminar.",
          "Cuando llegue, abre el pedido y toca «Entregado» (o «Marcar Entregado» en la tarjeta).",
        ],
        tips: ["Los botones de WhatsApp y Telegram de cada pedido abren un mensaje editable con plantillas rápidas (confirmación, en preparación, en camino, entregado y comprobante)."],
      },
      {
        title: "El pedido entregado es una venta",
        isNew: true,
        bullets: [
          "Al marcar un pedido como «Entregado» se registra solo como venta: descuenta el stock y entra en el Cierre, el IPV y el RIG como cualquier venta de la Caja.",
          "La venta lleva los productos y una línea «Servicio de envío (pedido #N)» con la tarifa de envío. La propina no entra en la venta: es del repartidor.",
          "Si el pedido aún no está pagado, la venta queda «pendiente de cobro». Cuando el cliente pague, abre el pedido y toca «⏳ Pendiente» para pasarlo a «✅ Cobrado»: la venta se actualiza sola.",
          "En el detalle del pedido verás «🧾 Registrado como venta #…» con el número del ticket.",
          "Si te equivocaste y vuelves el pedido a otro estado, o lo cancelas, la venta se anula y el stock vuelve al inventario.",
          "Si cambias los productos, la tarifa o la forma de pago de un pedido ya entregado, la venta se rehace con los datos nuevos.",
          "Borrar un pedido entregado de la lista no borra su venta: sigue en el historial y en el Cierre.",
        ],
      },
      {
        title: "Eliminar pedidos",
        bullets: [
          "Papelera en cada pedido: lo elimina definitivamente (pide confirmación).",
          "Botón para limpiar todos los pedidos ya entregados o cancelados de una vez.",
          "Una instalación nueva ya no trae pedidos de demostración.",
        ],
      },
      {
        title: "Repartidores",
        bullets: [
          "Pestaña «Repartidores»: nombre, teléfono, CI, vehículo (moto, moto eléctrica, bicicleta, carro o a pie), chapa, estado y notas.",
          "Contacto directo por WhatsApp o Telegram desde la tarjeta de cada repartidor.",
          "Lleva la cuenta de entregas, tarifas y propinas de cada uno; «Liquidar» pone su balance a cero cuando le pagas.",
        ],
      },
      {
        title: "Agencias de mensajería",
        isNew: true,
        steps: [
          "Abre «ENVÍOS» → pestaña «Agencias».",
          "La app trae algunas agencias conocidas de Cuba (Mandao Express, Tu Mensajero, Correos de Cuba · Mensajería, Manso Express y Cubapack). Son datos públicos de internet y cada una lleva el aviso «⚠️ Sin verificar».",
          "Antes de usar una, llama o escribe para confirmar teléfono, zona y tarifa. Toca «Editar», corrige lo que haga falta y marca «He comprobado los datos con la agencia»: el aviso desaparece.",
          "Borra con la papelera las que no vayas a usar.",
          "Para añadir la tuya toca «Añadir agencia»: nombre (obligatorio), teléfono o WhatsApp y/o web, correo, persona de contacto, tarifa habitual (0 = a consultar) y zona, horario y condiciones.",
          "En cada tarjeta: «💬 WhatsApp» si tiene móvil, «📞 Llamar» si es un teléfono fijo, o «🌐 Pedir en su web».",
        ],
        tips: [
          "Las agencias de ejemplo de versiones anteriores (Mandao Logistics, EnZona Envíos, Mensajería Express Habana, con «claves API» de mentira) se borran solas al actualizar, salvo que algún pedido tuyo las use. También se limpian si llegan desde otro equipo sin actualizar o desde una copia de seguridad antigua.",
          "La app no se conecta sola con las agencias: el pedido se les envía por WhatsApp, llamada o su web.",
        ],
      },
    ],
  },
  {
    id: "compartir",
    icon: "📤",
    title: "Compartir por WhatsApp y Telegram",
    summary: "Cómo se envían tickets, cierres, pedidos y el ID de activación.",
    isNew: true,
    sections: [
      {
        title: "Dónde se puede compartir",
        bullets: [
          "Activación: enviar el ID del dispositivo.",
          "Recibo de una venta.",
          "Informe Z y resumen del cierre de caja.",
          "Mensajes de pedidos de envío y contacto con repartidores.",
          "Informe IPVE en PDF (con el menú «Compartir» del sistema).",
        ],
      },
      {
        title: "Cómo funciona Telegram",
        intro:
          "La app envía el texto directamente a la app de Telegram, sin pasar por el navegador. Telegram abre su lista de chats con el mensaje listo: elige el chat, grupo o canal y envía.",
        bullets: [
          "Funciona con Telegram y sus variantes habituales (Telegram X, Plus, Nekogram, exteraGram…).",
          "Si no tienes Telegram instalado, aparece el menú de Android para «Compartir con…» otra app.",
        ],
      },
    ],
  },
  {
    id: "dispositivos",
    icon: "📡",
    title: "Varios dispositivos (sincronización)",
    summary: "Cómo trabajan juntos la caja principal y los demás teléfonos (vendedores, camareros, segundas cajas): roles, modos de conexión, qué se comparte y seguridad.",
    isNew: true,
    sections: [
      {
        title: "La idea general",
        intro:
          "Varios teléfonos o tablets del mismo negocio pueden trabajar sobre los mismos datos a la vez. Sirve para cualquier tipo de negocio: en una tienda, dos vendedores cobran cada uno en su teléfono y todas las ventas llegan a la caja principal; en un restaurante, un camarero toma el pedido de la Mesa 4 y aparece al instante en la caja, que cobra. Siempre hay un dispositivo que manda (la caja principal) y los demás se conectan a él.",
      },
      {
        title: "Los dos papeles (roles)",
        bullets: [
          "Caja principal (Caja central): tiene la base de datos maestra (productos, precios, stock, cuentas abiertas y ventas). Debe haber solo uno por negocio.",
          "Cuando un dispositivo se conecta, la caja principal le envía una copia completa del estado actual.",
          "La caja principal hace de repetidor: si un terminal envía un cambio, ella lo reenvía a los demás.",
          "Terminal secundario (vendedor, camarero, segunda caja…): se conecta a la principal y descarga de ella el catálogo, los precios y las cuentas o mesas. Puede vender, tomar pedidos y añadir productos a las cuentas; cada cambio se envía a la principal.",
          "Si un secundario se desconecta y vuelve, pide otra vez la copia completa a la principal para ponerse al día.",
        ],
        images: [{ file: "sincronizacion.jpg", caption: "«Configuración & Rol»: el rol de este dispositivo (Caja principal o Terminal secundario) y el modo de conexión (Nube / P2P o Red Local Wi-Fi)." }],
      },
      {
        title: "Ejemplos de uso",
        isNew: true,
        bullets: [
          "Tienda con varios vendedores: la caja principal en el mostrador y cada vendedor con su teléfono como terminal secundario. Todos venden del mismo catálogo y el stock baja en todos; el cierre Z de la caja principal recoge todas las ventas.",
          "Dos puntos de venta de la misma empresa: en modo Nube funciona aunque estén en sitios distintos, porque va por internet. Comparten catálogo y stock, así que encaja cuando venden de un mismo almacén. Si cada punto tiene su propio stock, mejor usar una licencia y una sala distinta en cada uno.",
          "Restaurante o cafetería: los camareros toman los pedidos por mesa en su teléfono y la caja principal cobra, o el propio camarero cobra desde su terminal.",
        ],
        tips: [
          "La caja principal es el centro: si está apagada, las ventas de los terminales se guardan y se entregan solas cuando vuelve a estar en línea.",
          "Para identificar cada equipo, ponle un nombre claro en «Nombre del Dispositivo / Terminal» (por ejemplo «Vendedor 1» o «Caja tienda 2»).",
        ],
      },
      {
        title: "La clave de sala (PIN de vinculación)",
        intro: "Todos los dispositivos de un negocio comparten una clave de sala, por ejemplo CM-7KQ4-M9XT. Funciona como la llave de un grupo privado: sirve para entrar en la sala y para cifrar todo lo que se envía.",
        bullets: [
          "Solo se escuchan entre sí los dispositivos con la misma clave; los mensajes con otra clave se ignoran.",
          "El código QR que muestra la caja principal contiene esa clave: escanearlo en el secundario evita tener que escribirla.",
          "«Generar Nuevo» cambia la clave: los dispositivos que tenían la antigua quedan fuera y hay que volver a vincularlos.",
          "Si tu sala todavía usa una clave corta antigua (CM- y 4 números), la app muestra «Clave de sala corta» con el botón «Generar clave segura». Úsalo y vuelve a vincular los terminales con el QR nuevo.",
        ],
        images: [{ file: "sync-qr.jpg", caption: "«Vincular / Código QR»: la clave de sala (PIN de vinculación), «Copiar PIN», «Generar Nuevo» y el código QR para vincular los terminales." }],
      },
      {
        title: "Modo A: Red local Wi-Fi (sin internet)",
        bullets: [
          "Todos los dispositivos conectados al mismo Wi-Fi: el router del local o la Zona Wi-Fi de un teléfono.",
          "La caja principal abre un pequeño servidor dentro de la propia app (puerto 8787). Los secundarios se conectan a la dirección IP de la principal en ese Wi-Fi, la que aparece en pantalla (por ejemplo 192.168.1.35).",
          "Ventajas: no necesita internet, es muy rápido y los datos no salen del local.",
          "Requisito: la caja principal debe ser un teléfono o tablet con la app instalada (APK); un navegador no puede abrir un servidor.",
          "Los secundarios también deben ser teléfonos o tablets con la APK. La versión de escritorio (en el navegador del ordenador) solo puede conectarse en el modo Nube / P2P.",
          "¿No hay router en el local? Un teléfono puede crear el Wi-Fi: mira la sección siguiente, «Sin router: el Wi-Fi lo crea un teléfono».",
        ],
        tips: [
          "Si el router se reinicia, la IP de la caja principal puede cambiar: vuelve a vincular los secundarios con la IP nueva.",
          "¿Ordenador + móviles? Usa el modo Nube / P2P (necesita internet), o un teléfono o tablet como caja principal en Wi-Fi local.",
        ],
      },
      {
        title: "Sin router: el Wi-Fi lo crea un teléfono",
        isNew: true,
        intro: "Si el local no tiene router, cualquier teléfono puede crear la red Wi-Fi con su «Zona Wi-Fi» (también llamada «Punto de acceso» o «Anclaje de red»). Los demás teléfonos se conectan a ella y CajaMaster se sincroniza en modo «Red Local Wi-Fi». No hace falta internet, ni datos, ni saldo.",
        steps: [
          "En el teléfono de la caja principal, apaga los «Datos móviles» (así no se gasta saldo).",
          "En ese mismo teléfono activa la «Zona Wi-Fi»: Ajustes del teléfono → «Conexiones» o «Redes» → «Zona Wi-Fi / Punto de acceso». Apunta el nombre de la red y la contraseña que aparecen ahí (puedes cambiarlos).",
          "En cada uno de los demás teléfonos, abre el Wi-Fi y conéctate a esa red con su contraseña, como a cualquier Wi-Fi. Si el teléfono avisa de que «no hay internet», elige mantener la conexión.",
          "En la caja principal, abre CajaMaster: Ajustes → «Sincronización Multidispositivo» → rol «Caja principal» → modo «Red Local Wi-Fi». En «Vincular / Código QR» aparecen el QR y la dirección de la caja (en la Zona Wi-Fi suele empezar por 192.168.).",
          "En cada terminal: rol «Terminal Secundario» → modo «Red Local Wi-Fi» → «Escanear QR» y apunta al código de la caja principal.",
          "Comprueba en «Diagnóstico» que el estado es «En Línea» y haz una venta de prueba en un terminal: debe aparecer en el historial de la caja principal.",
        ],
        tips: [
          "El teléfono que crea la Zona Wi-Fi gasta más batería: tenlo enchufado durante el turno.",
          "Algunos teléfonos apagan la Zona Wi-Fi sola si nadie la usa durante un rato. Desactiva esa opción en los ajustes de la Zona Wi-Fi («Apagar automáticamente» o «Tiempo de espera»).",
          "Lo más sencillo es que la Zona Wi-Fi la cree el teléfono de la caja principal. Si la crea otro teléfono también funciona: la caja principal se conecta a esa red igual que los demás.",
          "Si apagas y enciendes la Zona Wi-Fi, la dirección de la caja puede cambiar: vuelve a escanear el QR en los terminales.",
          "El ordenador (versión web) no puede usar este modo: solo teléfonos y tablets con la app instalada.",
        ],
      },
      {
        title: "Modo B: Nube / P2P (por internet)",
        intro: "Para dispositivos que no están en el mismo Wi-Fi, o cuando el Wi-Fi del local no deja que los equipos se conecten entre sí.",
        bullets: [
          "Conexión directa entre dispositivos (WebRTC / PeerJS): un servidor público solo sirve para que se «presenten»; después los datos van directamente de un dispositivo a otro.",
          "Servidores de mensajes en la nube (MQTT): si la conexión directa falla, los mensajes pasan por tres servidores públicos a la vez (HiveMQ, EMQX y Mosquitto). Basta con que los dos equipos lleguen a uno de ellos; en «Diagnóstico» verás cuántos están conectados (por ejemplo «2 de 3 conectados»).",
          "Relé de CajaMaster (puerto 443): algunas redes (oficinas, hoteles, wifi públicas) bloquean la conexión directa y los servidores MQTT. Por eso hay un cuarto camino, el servidor de CajaMaster, que usa el mismo puerto que cualquier página web y casi nunca está bloqueado. Los mensajes van cifrados con la clave de la sala, así que el servidor no puede leerlos. En «Diagnóstico» verás «Relé CajaMaster: 🟢 Conectado».",
          "Todas las vías funcionan a la vez. Cada mensaje lleva un identificador único, así que aunque llegue por varias se aplica una sola vez.",
          "Cada venta de un secundario espera la confirmación de la caja principal. Si se pierde por el camino (el teléfono se bloqueó, cambió de red o se quedó sin internet), se reenvía sola en cuanto vuelven a estar conectados. En «Diagnóstico» el secundario muestra «Ventas sin confirmar por la caja».",
          "Requisito: internet en todos los dispositivos.",
          "Los servidores públicos solo ven un código derivado de la clave y mensajes cifrados: no pueden leer tus datos ni deducir la clave.",
        ],
      },
      {
        title: "Qué se comparte",
        bullets: [
          "Cuentas y mesas (crear, cambiar, cerrar): por ejemplo, un terminal añade 2 cervezas a la Mesa 4 o a la cuenta de un cliente.",
          "Ventas nuevas: un ticket cobrado en cualquier terminal.",
          "Pagos por Transfermóvil o EnZona: si una venta queda «PENDIENTE» y alguien pulsa «Marcar pagado» (en la caja o en un terminal), en unos segundos sale como «COMPLETADO» en todos los equipos, con el número de transacción. Si un equipo estaba sin conexión, se pone al día solo cuando vuelve (en unos minutos).",
          "Historial de ventas y anulaciones de las últimas 5 semanas: el terminal compara cada pocos minutos un resumen por día con la caja principal y recibe solo los días que no coinciden (por ejemplo, ventas de la caja hechas mientras el terminal estaba sin conexión o antes de vincularlo).",
          "Stock: al vender, baja en todos los dispositivos.",
          "Productos (crear, editar, borrar): por ejemplo, cambias un precio en la caja central.",
          "Categorías: por ejemplo, creas la categoría «Postres».",
          "Copia completa: cuando un dispositivo se conecta o la pide.",
          "Cada pocos segundos los dispositivos se envían una señal de «sigo aquí»; así la lista de equipos conectados sabe quién está en línea. En un terminal, «Equipos Conectados» muestra el propio terminal («ESTE EQUIPO») y la Caja Central; en la caja se ven todos.",
        ],
        images: [{ file: "sync-equipos.jpg", caption: "«Equipos Conectados»: las terminales sincronizadas en esta sala, con su rol, modo y estado." }],
      },
      {
        title: "Qué NO se comparte (es de cada dispositivo)",
        bullets: [
          "Usuarios, PIN y turnos: cada teléfono tiene los suyos. Si Ana trabaja en dos teléfonos, hay que crearla en los dos.",
          "El bloqueo de pantalla y sus opciones.",
          "La licencia: cada dispositivo necesita la suya.",
          "Los ajustes de pantalla: modo oscuro, tamaño de letra, márgenes e impresora.",
        ],
      },
      {
        title: "Si dos personas cambian lo mismo",
        bullets: [
          "Gana el último cambio que llega: si dos personas modifican la misma mesa casi a la vez, se queda la versión que llegó la última.",
          "La caja principal es la referencia: al reconectarse, un secundario recibe su copia y se pone al día.",
        ],
        tips: ["Funciona mejor si cada persona lleva sus propias cuentas o mesas y se evita que dos personas editen la misma cuenta a la vez."],
      },
      {
        title: "¿Qué equipo debe ser la caja principal?",
        isNew: true,
        intro: "El equipo que ya venía usando el negocio (el que tiene el historial de ventas) debe ser la caja principal, y los demás se vinculan a él. Las ventas que un equipo hizo antes de convertirse en terminal secundario se quedan solo en ese equipo: no pasan al IPV ni al cierre de la caja principal.",
        bullets: [
          "Si intentas convertir en terminal un equipo que ya tiene ventas, la app avisa: «Este equipo ya tiene N ventas».",
          "«Hacer de este equipo la caja principal (recomendado)»: se queda como caja principal y te lleva a su código QR para vincular los demás.",
          "«Continuar como terminal secundario»: sigue adelante; sus ventas anteriores se quedan solo en él. Haz antes una copia de seguridad para conservar ese historial.",
          "En un terminal, «Diagnóstico» muestra «Ventas solo en este terminal (antes de vincular)» si tiene ventas que la caja principal no tiene.",
        ],
      },
      {
        title: "Conectar los dispositivos paso a paso",
        steps: [
          "En la caja principal: Ajustes → «Sincronización Multidispositivo» → «Vincular / Ajustar» → rol «Caja principal».",
          "Elige el modo: «Red Local Wi-Fi» (mismo router o la Zona Wi-Fi de un teléfono, sin internet) o «Modo Nube / P2P» (por internet).",
          "Abre la pestaña «Vincular / Código QR»: aparecen el QR y la clave de sala.",
          "En cada uno de los demás teléfonos: rol «Terminal Secundario» → «Escanear QR» y apunta al código (o escribe la clave; en modo Wi-Fi, también la IP de la caja principal).",
          "El secundario descarga todo. Comprueba en «Equipos Conectados» que aparece, o usa «Diagnóstico».",
        ],
        images: [{ file: "sync-diagnostico.jpg", caption: "«Diagnóstico»: estado de la sincronización, vías activas (P2P, nube, Wi-Fi local), paquetes enviados y recibidos, y «Emitir Ping» para probar la conexión." }],
      },
      {
        title: "Seguridad: los mensajes viajan cifrados",
        isNew: true,
        bullets: [
          "Desde la versión 1.4.6, todo lo que se envía entre dispositivos (ventas, productos, cuentas, stock y la copia completa) viaja cifrado (AES-256) con una llave que sale de la clave de sala.",
          "Solo los dispositivos que conocen la clave de sala pueden leer los mensajes o enviar cambios válidos. Un mensaje alterado o sin cifrar se descarta.",
          "En los servidores de internet (modo Nube) la sala aparece con un código derivado de la clave, que no permite deducirla. Lo único visible es el tipo de mensaje (por ejemplo «venta nueva»), nunca su contenido.",
          "Las claves nuevas tienen el formato CM-XXXX-XXXX: hay cientos de miles de millones de combinaciones, mucho más difíciles de adivinar que las antiguas de 4 números.",
          "Todos los dispositivos de la sala deben tener la versión 1.4.6 o superior: un dispositivo con una versión anterior no puede comunicarse con los nuevos.",
        ],
        warning: "La clave de sala es la llave de tus datos compartidos: no la publiques. Si alguien de fuera la ha visto, genera una nueva («Generar Nuevo») y vuelve a vincular tus dispositivos. Para el trabajo diario dentro del local, la Red Local Wi-Fi sigue siendo la opción más privada.",
      },
    ],
  },
  {
    id: "impresoras",
    icon: "🖨️",
    title: "Impresoras térmicas",
    summary: "Bluetooth, Wi-Fi/IP o impresión del sistema (PDF). Cómo vincularla, probarla y resolver problemas.",
    sections: [
      {
        title: "Qué impresoras funcionan",
        intro: "La app habla el idioma estándar de las impresoras de tickets (ESC/POS), el que usan casi todas las térmicas de 58 y 80 mm: Xprinter, GOOJPRT, MTP-II, PT-210, «POS-58», Munbyn, Netum, Epson TM, etc.",
        bullets: [
          "Bluetooth: la forma más habitual con el teléfono. Funcionan las portátiles «clásicas» (las que se emparejan en los ajustes de Bluetooth de Android) y las BLE.",
          "Wi-Fi o cable de red (Ethernet): la impresora tiene una IP en tu red local y recibe los tickets por el puerto 9100.",
          "Impresora del Sistema / PDF: abre la pantalla de impresión de Android, desde donde puedes elegir una impresora con su propio servicio de impresión instalado o «Guardar como PDF». Es también la opción para impresoras USB.",
          "Ancho de papel: 58 mm imprime 32 columnas y 80 mm imprime 48. Si eliges mal el ancho, el ticket sale cortado o estrecho.",
        ],
        warning: "La impresión directa por Bluetooth clásico, por Wi-Fi y la pantalla de impresión de Android necesitan la APK 1.6.24 o posterior (no llegan por actualización automática). Con una APK anterior la app te avisa al intentarlo.",
      },
      {
        title: "Vincular una impresora Bluetooth",
        images: [{ file: "impresora.jpg", caption: "Gestión de impresoras: impresoras vinculadas, «Vincular Nueva», «Probar» e «Imprimir con esta»." }],
        steps: [
          "Enciende la impresora y pon papel.",
          "En Android: Ajustes → Bluetooth → busca la impresora y emparéjala. Si pide PIN suele ser 0000 o 1234.",
          "En CajaMaster: Ajustes → «Impresoras & Terminales Térmicas» → «Gestionar» → «Vincular Nueva» → «Bluetooth».",
          "Pulsa «Emparejadas»: aparece la lista de dispositivos emparejados (las impresoras salen primero, con 🖨️). Toca la tuya.",
          "Si tu impresora no aparece ahí porque es BLE (no se empareja en Android), pulsa «Buscar BLE» y elígela.",
          "Elige el ancho de papel (58 u 80 mm), revisa las opciones y pulsa «Guardar y Vincular Impresora».",
          "Pulsa «Probar» para imprimir el ticket de prueba.",
        ],
        tips: [
          "La primera vez Android puede pedir el permiso «Dispositivos cercanos»: acéptalo, sin él la app no puede hablar con la impresora.",
        ],
      },
      {
        title: "Vincular una impresora Wi-Fi o de red",
        steps: [
          "Conecta la impresora a la misma red Wi-Fi (o al mismo router) que el teléfono.",
          "Averigua su IP: casi todas la imprimen al mantener pulsado el botón FEED al encenderla (hoja de autotest).",
          "«Vincular Nueva» → «Wi-Fi (Red)» o «Ethernet LAN» → escribe la IP (ej. 192.168.1.100) y el puerto (normalmente 9100).",
          "Elige el ancho de papel, guarda y pulsa «Probar».",
        ],
        tips: [
          "Si el router cambia la IP de la impresora, deja de imprimir: lo ideal es fijarle la IP en el router (reserva DHCP).",
        ],
      },
      {
        title: "El ticket de prueba",
        intro: "Al pulsar «Probar» sale un ticket con los datos de la conexión y tres comprobaciones:",
        bullets: [
          "Regla de ancho: una línea de guiones con números que debe ocupar justo una línea de papel. Si se parte en dos, has elegido 80 mm con papel de 58; si queda muy corta, al revés.",
          "Acentos y símbolos: «áéíóú ÁÉÍÓÚ ñÑ ¿? ¡!» deben salir tal cual.",
          "Total de prueba en negrita.",
        ],
      },
      {
        title: "Opciones de cada impresora",
        bullets: [
          "Corte automático: corta el papel al final del ticket (solo impresoras con cuchilla; en las portátiles no hace nada).",
          "Apertura de cajón: abre el cajón portamonedas conectado a la impresora al imprimir.",
          "Imprimir acentos y ñ: activado por defecto. Si en el papel salen signos raros o letras chinas en lugar de tildes, desactívalo (se cambia tocando la impresora en la lista) y se imprimirá sin tildes: «Cafeteria», «Nino».",
          "«Establecer como Predeterminada»: se usa siempre sin preguntar.",
          "«Imprimir automáticamente al cobrar» (pestaña Ajustes): al registrar la venta imprime el ticket solo. Funciona con impresoras Bluetooth o Wi-Fi; con «Sistema / PDF» no, para no abrir una pantalla en cada venta.",
        ],
      },
      {
        title: "Qué se puede imprimir",
        bullets: [
          "El recibo de cada venta (botón «Imprimir» del recibo), con los datos del negocio, los fiscales y el método de pago. Las ventas anuladas salen marcadas como «VENTA ANULADA».",
          "El cierre de caja (informe Z) con el arqueo, los billetes, las anulaciones, el inventario del turno y la firma.",
          "El IPV del período desde Reportes.",
          "Los textos largos (nombre del negocio, dirección, productos, política de devoluciones) se reparten en varias líneas: no se corta nada.",
        ],
      },
      {
        title: "Si no imprime",
        bullets: [
          "«No se pudo conectar con la impresora»: comprueba que está encendida, con papel y cerca; que está emparejada en Android y que ningún otro teléfono está conectado a ella en ese momento.",
          "No aparece en «Emparejadas»: emparéjala primero en los ajustes de Bluetooth de Android, o usa «Buscar BLE».",
          "Wi-Fi: «No se pudo conectar con 192.168.x.x»: el teléfono y la impresora deben estar en la misma red; revisa la IP con la hoja de autotest.",
          "Salen signos raros en vez de acentos: desactiva «Imprimir acentos y ñ» en esa impresora.",
          "Sale cortado por la derecha o con saltos raros: el ancho de papel no es el correcto (58/80 mm).",
          "Sin impresora: usa «Impresora del Sistema / PDF» o los botones PDF y WhatsApp del recibo.",
        ],
      },
    ],
  },
  {
    id: "respaldos",
    icon: "💾",
    title: "Copias de seguridad",
    summary: "Guardar y restaurar todos tus datos. Imprescindible antes de reinstalar, borrar datos o cambiar de teléfono.",
    sections: [
      {
        title: "Hacer una copia total",
        images: [{ file: "respaldo.jpg", caption: "Gestor de Respaldos: «Respaldo Total del Sistema (JSON)» guarda todo; también hay copias parciales y Excel." }],
        steps: [
          "Ajustes → «Copias de Seguridad & Respaldos JSON» → «Abrir Gestor de Respaldos».",
          "Toca «Respaldo Total del Sistema (JSON)».",
          "Guárdala en el teléfono y, sobre todo, envíatela FUERA del teléfono: a ti mismo por WhatsApp o Telegram, al correo o a Google Drive. Si el teléfono se rompe o se pierde, la copia que solo está dentro se pierde con él.",
        ],
        bullets: [
          "Qué guarda: productos con sus fotos, existencias, ventas (también las anuladas), cierres Z, gastos con las fotos de los comprobantes, movimientos, envíos, datos del negocio y fiscales, usuarios con sus PIN, registro de auditoría, impresoras y ajustes de bloqueo.",
          "Qué NO guarda: la licencia (cada teléfono tiene la suya), las claves de sincronización y de pasarelas o IA, ni el turno abierto.",
          "El archivo se llama «CajaMaster_Respaldo_<fecha>_<hora>_Manual.json». Con fotos puede pesar varios MB: es normal.",
          "«Productos y Ventas», «solo inventario» y los Excel son exportaciones para consultar; no sirven para restaurar.",
          "Con varios dispositivos, haz la copia en la caja principal: es la que tiene todo el historial. Los terminales solo reciben las ventas de la caja de las últimas 5 semanas, además de las suyas.",
        ],
      },
      {
        title: "Copia automática al cerrar caja",
        steps: [
          "En el Gestor, pestaña «Respaldo Automático», activa «Respaldo Automático al Cerrar Caja».",
          "En cada cierre Z se guarda en silencio una copia total «…_CierreZ.json» en la carpeta Documentos → CajaMaster del teléfono (app «Archivos»). Las copias hechas antes de la versión 1.6.74 están en Documentos → Documents.",
        ],
        tips: ["Una vez por semana, envía la última copia de Documentos fuera del teléfono (WhatsApp, Telegram o correo)."],
      },
      {
        title: "Restaurar una copia",
        steps: [
          "En el Gestor, pestaña «Restaurar» → «Seleccionar Archivo JSON» y elige la copia (de Documentos, Descargas, WhatsApp, Telegram…).",
          "La app comprueba que es una copia total y te muestra un resumen: negocio, fecha, productos, ventas, cierres, gastos, fotos, usuarios y registros de auditoría. Revísalo.",
          "Toca «Confirmar y Restaurar Base de Datos». La app guarda antes una copia de lo que había, restaura y se reinicia sola.",
          "Si hay usuarios, la app pide quién entra: cada uno usa su PIN de siempre.",
          "Si la copia se hizo cuando el negocio no tenía usuarios, al restaurarla el teléfono se queda sin usuarios y sin PIN, aunque antes tuviera otros (desde la 1.6.55). Lo mismo con el registro de auditoría y las impresoras: queda exactamente lo que tenía la copia.",
        ],
        warning: "Restaurar sustituye los datos actuales por los de la copia. Si te equivocas de archivo, usa «Deshacer» (ver abajo).",
      },
      {
        title: "Deshacer una restauración",
        steps: [
          "En la pestaña «Restaurar» aparece «Copia de antes de la última restauración» con su fecha.",
          "Toca «Deshacer» y confirma: vuelven los datos que había justo antes de restaurar.",
        ],
        bullets: [
          "En el teléfono esa copia previa también se guarda en Documentos como «…_AntesDeRestaurar.json».",
          "Si restauraste para probar la copia de otro negocio y luego quieres volver a tus datos, usa «Deshacer» o restaura tu «…_AntesDeRestaurar.json». Desde la 1.6.55 también desaparecen los usuarios y la auditoría del otro negocio.",
        ],
      },
      {
        title: "Pasar a otro teléfono o tras borrar los datos",
        steps: [
          "En el teléfono viejo, haz una copia total y envíatela por WhatsApp, Telegram o correo.",
          "En el teléfono nuevo instala CajaMaster y actívalo con SU licencia: la licencia va ligada a cada teléfono (pide una para el nuevo con su identificador).",
          "Si solo has borrado los datos del mismo teléfono, vuelve a escribir tu clave de licencia de siempre.",
          "Gestor de Respaldos → «Restaurar» → elige la copia → revisa el resumen → «Confirmar».",
          "Comprueba un par de cosas: número de ventas, el stock de un producto, que los usuarios entran con su PIN y Ajustes → Registro de auditoría → verificar integridad.",
        ],
        tips: [
          "No uses los dos teléfonos como la misma caja a la vez: tras pasar los datos, trabaja en el nuevo (o vincúlalos con la sincronización entre dispositivos).",
          "Las copias de versiones anteriores a la 1.6.25 también se pueden restaurar: traen los datos del negocio, pero no los usuarios ni la auditoría (se conservan los del teléfono).",
        ],
      },
      {
        title: "Si algo falla",
        bullets: [
          "«Es una exportación parcial»: has elegido «Productos y Ventas», un inventario o un Excel. Busca el archivo «CajaMaster_Respaldo_…json».",
          "«No es una copia de seguridad de CajaMaster»: el archivo está dañado o no es de la app (por ejemplo, un PDF).",
          "El archivo sale en gris y no se puede elegir: guárdalo primero en Descargas o en Documentos (desde WhatsApp: abrir el archivo → «Guardar») y vuelve a intentarlo.",
        ],
      },
    ],
  },
  {
    id: "actualizaciones",
    icon: "🔄",
    title: "Actualizaciones de la app",
    summary: "Recibir versiones nuevas sin reinstalar.",
    sections: [
      {
        title: "Actualización automática",
        steps: [
          "Con internet, al abrir la app aparece «Nueva versión disponible» cuando hay una actualización.",
          "Toca instalar. La app descarga la actualización y se reinicia con la versión nueva.",
          "Tus datos no se pierden.",
        ],
        tips: ["Puedes buscar actualizaciones a mano en Ajustes → «Actualizaciones de la App» → «Comprobar GitHub»."],
      },
      {
        title: "Actualización con archivo ZIP (sin internet)",
        steps: [
          "Recibe el archivo ZIP de actualización (por WhatsApp, Telegram, USB…).",
          "Ajustes → «Actualizaciones de la App» → «Instalar Archivo ZIP» y elige el archivo.",
          "Cierra la app por completo y vuelve a abrirla.",
        ],
      },
      {
        title: "Instalar un APK nuevo",
        bullets: [
          "Normalmente, un APK nuevo se instala encima sin perder datos.",
          "Si Android dice que hay un conflicto con la app instalada, haz primero una copia de seguridad, desinstala, instala el nuevo APK y restaura la copia.",
          "Si Android bloquea la instalación, permite «Instalar apps de esta fuente» para tu navegador.",
        ],
      },
    ],
  },
  {
    id: "ajustes",
    icon: "⚙️",
    title: "Otros ajustes",
    summary: "Conectividad, inteligencia artificial, licencia y mantenimiento.",
    sections: [
      {
        title: "Dueño a distancia (ver el negocio desde otro país)",
        isNew: true,
        intro: "El dueño puede ver las ventas, gastos y existencias desde cualquier lugar, en el teléfono o en el navegador, sin licencia y sin poder cambiar nada.",
        steps: [
          "En el teléfono de la tienda: Ajustes → «Dueño a distancia» → «Activar en este negocio». Aparece un código que empieza por CMD-.",
          "Toca «Enviar al dueño» y mándaselo por WhatsApp o Telegram: lleva un enlace y el código.",
          "El dueño abre el enlace en el navegador (desde la 1.6.75 empieza por app.cajamasterpos.com; los enlaces antiguos siguen funcionando mientras tanto), o en la app toca «Soy el dueño: ver mi negocio a distancia» (en la pantalla de activación) o Ajustes → «Ver un negocio como dueño» y escribe el código.",
        ],
        bullets: [
          "Ve: ventas de hoy, la semana y el mes, ganancia, efectivo y transferencias, gastos, resultado e impuestos estimados del mes, gráfico de 14 días, lo más vendido, vendedores, productos por acabarse, último cierre con descuadre e inventario valorado.",
          "Monedas: todas las cifras están en pesos cubanos (CUP); lo cobrado en USD, EUR o MLC se pasa a CUP con la tasa del momento de cada venta. El «≈ USD» que aparece debajo es solo una equivalencia a la tasa de hoy del negocio, y la pantalla dice cuál es (por ejemplo, 1 USD = 410 CUP).",
          "«Cobrado por moneda»: lo que entró realmente en cada moneda, sin convertir, hoy y en el mes (por ejemplo, 280 000 CUP y 50 USD).",
          "Estadísticas: ventas y gastos de los últimos 12 meses (toca un mes para ver ventas, gastos, resultado, ticket medio y cuánto subió o bajó respecto al mes anterior), gráficos de tarta de cómo te pagan y de ventas por categoría del mes, y en qué días de la semana y a qué horas vendes más (últimos 90 días).",
          "El teléfono de la tienda envía el resumen cuando tiene internet: al hacer cambios, cada 5 minutos y cuando el dueño toca «Actualizar». Si estuvo sin internet, el dueño ve el último resumen y la hora en que se envió.",
          "Funciona también en redes con cortafuegos (oficinas, hoteles): si la conexión directa está bloqueada, a los pocos segundos la app usa una conexión alternativa por la web y arriba pone «conexión alternativa».",
          "El resumen va cifrado de extremo a extremo con el código: nadie más puede leerlo. No se envían clientes, PIN ni la licencia.",
          "Si alguien más consiguió el código, toca «Código nuevo»: el anterior deja de funcionar.",
          "Botón «Actualizar» (arriba a la derecha, en la pantalla del dueño): al pulsarlo dice «Pidiendo datos…» con la flecha girando. Si la tienda contesta, sale «✓ Datos actualizados» y las cifras cambian en unos segundos. Si no contesta en unos 25 segundos, avisa que la tienda no ha enviado datos nuevos (su teléfono puede estar sin internet o con la app cerrada) y deja el último resumen.",
          "Si en la tienda se pulsa «Código nuevo», quien tenga abierto el enlace viejo ve en pocos segundos «🔑 Este código ya no es válido» y las cifras desaparecen. Para seguir: pulsa «Escribir el código nuevo», escribe el código nuevo (o abre el enlace nuevo que te mande la tienda) y vuelven a salir los datos.",
          "Si en la tienda se pulsa «Desactivar», el dueño ve «⏸️ «Dueño a distancia» está desactivado en la tienda». Cuando lo vuelvan a activar, los datos aparecen solos.",
          "Si en 20 segundos no llega nada de la tienda, la pantalla pone «Sin respuesta» y explica qué revisar: 1) que el código es el actual (si se cambió el código, el enlace viejo ya no sirve), 2) que el teléfono de la tienda tiene internet y «Dueño a distancia» activado, 3) que la app de la tienda se ha abierto. Con «Escribir otro código» puedes poner el correcto.",
        ],
      },
      {
        title: "Registro de auditoría",
        isNew: true,
        intro: "Ajustes → «Registro de auditoría» guarda quién hizo qué y cuándo en las operaciones delicadas.",
        steps: [
          "Ve a Ajustes y baja hasta «Registro de auditoría».",
          "Mira la etiqueta verde «✓ Íntegro · N registros»: quiere decir que nadie ha tocado el registro.",
          "Toca «Ver registro» para ver las 60 últimas operaciones, de la más reciente a la más antigua, con su número, fecha y hora, y quién la hizo (👤).",
          "Toca «Exportar a Excel» para guardar o compartir el listado completo. Lleva las columnas N.º, Fecha, Hora, Usuario, Equipo, Operación, Detalle y Huella.",
        ],
        bullets: [
          "Anota: ventas anuladas, cambios de precio o costo, productos creados o eliminados, ajustes de existencias y mermas, cierres de caja, gastos modificados o borrados, cambios en los datos del negocio y en el perfil fiscal, copias restauradas y reinicios.",
          "También anota los usuarios: quién creó o eliminó un usuario, quién cambió un PIN (nunca guarda el PIN) y cada vez que alguien se equivoca de PIN 5 veces o más seguidas («PIN: demasiados intentos», con el usuario que intentaba abrir y la espera que le tocó).",
          "Las fechas del detalle van en formato día/mes/año, igual que en el resto de la app.",
          "No se puede editar ni borrar desde la app. Cada registro lleva una huella del anterior: si alguien lo manipula, la tarjeta muestra «⚠ Alterado».",
          "«Exportar a Excel» crea el listado completo para un inspector o para tu contador.",
          "No se borra al restaurar una copia ni al reiniciar los datos.",
        ],
      },
      {
        title: "Datos fiscales y vencimiento de la licencia",
        isNew: true,
        bullets: [
          "En los datos del negocio puedes poner el NIT, la cuenta bancaria fiscal y el número de licencia o autorización. Se escriben una sola vez y salen en los recibos (pantalla, PDF, WhatsApp, Telegram e impresora), en el informe Z (pantalla, PDF, texto, impresora y Excel), en el IPV, en el Registro de Ingresos y Gastos, en el inventario y en el Kardex.",
          "Pon la fecha en que vence tu licencia o permiso: desde 30 días antes la app te avisa abajo en la pantalla (puedes ocultar el aviso por ese día).",
        ],
      },
      {
        title: "Opciones",
        bullets: [
          "Modo de conectividad: Offline (todo funciona sin internet) u Online (pasarelas de pago, sincronización por internet, tasas de elTOQUE).",
          "Inteligencia Artificial: elige el proveedor y toca «Probar Conexión». Se usa para sugerir productos, redactar ofertas y analizar ventas.",
          "«✨ CajaMaster IA» es la opción más sencilla: ahora está en fase beta y va incluida gratis con tu licencia (hasta 30 consultas al mes), sin cuentas ni claves. Toca «Pedir por WhatsApp» o «Pedir por Telegram» (la solicitud va ya escrita con tu ID), pega el código «CMIA-…» que te devuelven y verás cuántas consultas te quedan este mes.",
          "Si tu código de CajaMaster IA caduca o gastas las consultas del mes, el Analista lo dice al preguntar y muestra los botones «Renovar por WhatsApp» y «Renovar por Telegram»: el mensaje va ya escrito con el ID del equipo. Cuando te manden el código nuevo, pégalo en Ajustes → Inteligencia Artificial y pulsa «Guardar». Mientras tanto puedes elegir otro proveedor con tu propia clave (por ejemplo Z.ai).",
          "Con CajaMaster IA, «Probar Conexión» comprueba el código y además hace una pregunta corta de verdad a la IA (no gasta consultas). Si todo va bien dice «¡Suscripción activa! … La IA respondió correctamente». Si la IA del servidor falla, lo dice con un «Detalle técnico» (por ejemplo «429 1113 Insufficient balance»): haz una captura y mándasela a tu proveedor.",
          "Si el Analista tarda y dice «El servicio de IA no respondió», debajo sale el mismo «Detalle técnico». Esa consulta no se descuenta.",
          "La IA de CajaMaster usa modelos gratuitos que a veces están «saturados» unos segundos (en el detalle sale «429 1305 … overloaded»). El servidor ya no se rinde al primer fallo: va probando los modelos por turnos, con pausas cortas, durante unos 50 segundos, y si uno tarda demasiado lo deja para el final. Por eso a veces la respuesta tarda 20-40 segundos: espera sin cerrar la pantalla.",
          "Si aun así sale «El servicio de IA no respondió», espera un minuto y pulsa «Preguntar» otra vez. No depende de tu conexión ni de tu red (Wi-Fi o datos): el fallo es del servicio de IA, y esa consulta no se descuenta.",
          "También puedes usar tu propia clave gratuita: Google Gemini, Z.ai (GLM), Qwen (Alibaba), SiliconFlow, OpenRouter, Groq, DeepSeek u otro servicio compatible. Cada uno trae «¿Cómo consigo la clave?» con los pasos. Desde Cuba Google Gemini no funciona: usa CajaMaster IA o un proveedor chino.",
          "Licencia: estado, ID del dispositivo y «Revocar / Reinstalar» (pide confirmación).",
          "«Bloquear Terminal (Cerrar Sesión)»: vuelve a la pantalla de activación.",
          "«Purgar Datos / Restablecer Catálogo»: borra datos para empezar de cero. Haz antes una copia de seguridad.",
        ],
      },
    ],
  },
  {
    id: "problemas",
    icon: "🛟",
    title: "Solución de problemas",
    summary: "Respuestas rápidas a las dudas más comunes.",
    sections: [
      {
        title: "Preguntas frecuentes",
        bullets: [
          "Telegram no se abre al compartir: actualiza la app a la versión 1.4.3 o superior. Si no tienes Telegram, elige otra app en el menú «Compartir con…».",
          "Olvidé mi PIN: otro administrador puede ponerte uno nuevo en Ajustes → Usuarios y turnos → «Cambiar PIN».",
          "La caja no cuadra: revisa el fondo inicial, las ventas por transferencia (no cuentan como efectivo) y el efectivo contado en cada divisa.",
          "Las tasas no se actualizan: necesitas internet y la clave de la API de elTOQUE. Las divisas en «Manual» no se actualizan solas.",
          "Un campo numérico no deja borrar: actualiza a la última versión; ahora todos los campos se pueden vaciar.",
          "Las letras o los botones se ven pequeños: Ajustes → Tema & Modo Visual → «Tamaño y márgenes» → «Tamaño de letra y botones» (por ejemplo «Grande», 115%).",
          "El otro teléfono no se conecta: en Wi-Fi local deben estar en el mismo Wi-Fi (router o Zona Wi-Fi de un teléfono) y escanear el QR de nuevo si la caja cambió de red; prueba el modo Nube / P2P o revisa «Diagnóstico».",
          "La app pide PIN muy seguido: un administrador puede aumentar los minutos del bloqueo automático o desactivar «Pedir PIN al abrir la app».",
          "No veo el aviso de actualización: comprueba la conexión y toca «Comprobar GitHub» en Ajustes.",
          "¿La app es un sistema fiscal oficial? No. CajaMaster es una herramienta de gestión y control del negocio: no es un sistema homologado ni certificado por la ONAT ni por el Ministerio de Finanzas y Precios, y sus tickets no sustituyen a las facturas ni a los documentos oficiales que te exija la ley. Los tributos que calcula son una estimación: revísalos con tu contador antes de declarar.",
        ],
      },
    ],
  },
];

/** Plain text of a chapter, used by the search box. */
export function chapterSearchText(ch: ManualChapter): string {
  return [
    ch.title,
    ch.summary,
    ...ch.sections.flatMap((s) => [s.title, s.intro || "", ...(s.steps || []), ...(s.bullets || []), ...(s.tips || []), s.warning || ""]),
  ]
    .join(" ")
    .toLowerCase();
}
