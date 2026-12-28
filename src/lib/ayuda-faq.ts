// Preguntas frecuentes públicas de /ayuda. Texto de Soporte Garra (faq-publica.md).
export type AyudaItem = { q: string; a: string }
export type AyudaSection = { id: string; title: string; items: AyudaItem[] }

export const AYUDA_TITLE = "Preguntas frecuentes"
export const AYUDA_INTRO = `Lo habitual para usar Garra, en corto. Si no encuentras lo que buscas, escríbenos a [contacto@migarra.app](mailto:contacto@migarra.app). No te pediremos la contraseña, ni los datos de tu tarjeta, ni las claves de tu banco.`

export const AYUDA_SECTIONS: AyudaSection[] = [
  {
    id: "que-es",
    title: "Qué es Garra",
    items: [
      {
        q: "¿Qué es Garra?",
        a: `Garra es una aplicación de finanzas personales para llevar cuentas, gastos, inversiones, bienes y deudas en un solo sitio, y ver cuánto tienes de verdad y a dónde va cada euro. Está pensada para usarse sin hojas de cálculo y sin conectar tu banco. Es un proyecto personal en fase de pruebas.`,
      },
      {
        q: "¿Garra se conecta a mi banco?",
        a: `No. No se conecta a tu banco ni te pide las claves. Los datos los introduces tú, a mano o importando un archivo de movimientos.`,
      },
      {
        q: "¿Qué puedo hacer con Garra?",
        a: `- Ver tu patrimonio (cuentas, vivienda, coche y deudas como la hipoteca) en una cifra.
- Seguir inversiones (fondos y acciones, ganancia y aportaciones). Es una función de Pro.
- Llevar gastos fijos (alquiler, nómina, suscripciones y cuotas) en una agenda que avisa antes de cada pago.
- Importar los movimientos del banco y elegir cuáles guardar.
- Apuntar un gasto en dos toques con el atajo del iPhone (función de Pro; si ya lo usabas en Gratis, lo conservas).
- Ver cómo evoluciona tu patrimonio (función de Pro).
- Ver el nuevo Resumen del año en Analíticas (función de Pro).
- Descargar una copia de tus datos desde Configuración (función de Pro).
- Crear metas de ahorro, con lo que llevas, lo que te falta y una barra de progreso.
- Ocultar las cifras con un toque.
- Usar el Conector IA (ChatGPT, Claude y Grok Bot) para consultar cuentas y apuntar gastos (función de Pro; si ya lo usabas en Gratis, lo conservas).`,
      },
      {
        q: "¿Cómo se empieza?",
        a: `1. Crea tu cuenta con tu correo y empieza en el plan Gratis.
2. Añade tus cuentas: pon el saldo de cada una o importa los movimientos del banco.
3. Apunta gastos desde el móvil y revisa cómo vas cada mes.`,
      },
      {
        q: "¿Puedo probarla sin registrarme?",
        a: `Sí. Hay una prueba con datos de ejemplo: puedes tocarlo todo y nada se guarda. En la web, pulsa «Probar la demo sin cuenta».`,
      },
      {
        q: "¿Funciona en el móvil y en el ordenador?",
        a: `Sí. Está pensada para el móvil y el ordenador, y puedes añadirla a la pantalla de inicio como una aplicación.`,
      },
      {
        q: "¿Garra me da asesoramiento financiero?",
        a: `No. Los resúmenes, puntuaciones, objetivos y gráficos son orientativos. Garra no ofrece asesoramiento financiero, fiscal ni de inversión. Las decisiones sobre tu dinero son tuyas.`,
      },
      {
        q: "¿Puedo conectar Garra con ChatGPT, Claude o Grok Bot?",
        a: `Sí, con el Conector IA (ChatGPT, Claude y Grok Bot), incluido en Pro (también durante el mes de prueba). Tú autorizas la conexión y puedes quitarla cuando quieras desde Configuración. Si ya la usabas en Gratis, la conservas. Cómo se conecta está explicado en la [guía del Conector IA](https://www.migarra.app/mcp). Si te atascas, escríbenos a [contacto@migarra.app](mailto:contacto@migarra.app).`,
      },
      {
        q: "¿Garra puede cambiar o dejar de estar disponible?",
        a: `Sí, puede ocurrir. Puede tener fallos, cambiar de aspecto o de funciones, o dejar de estar disponible en algún momento. Si cambia algo importante de las condiciones o de los planes, te lo diremos en la aplicación.`,
      },
    ],
  },
  {
    id: "cuenta",
    title: "Tu cuenta",
    items: [
      {
        q: "¿Cómo creo una cuenta?",
        a: `En [migarra.app/login](https://www.migarra.app/login?modo=registro), o pulsa «Crear cuenta» en la web. Te registras con tu correo y empiezas en el plan Gratis. Al crear la cuenta aceptas las [Condiciones de uso](/terminos) y la [Política de privacidad](/privacidad).`,
      },
      {
        q: "¿Cómo entro en Garra?",
        a: `Con tu correo y tu contraseña, en [migarra.app/login](https://www.migarra.app/login). También puedes entrar sin contraseña, con un enlace enviado a tu correo.`,
      },
      {
        q: "¿Qué hago si olvido la contraseña?",
        a: `En [migarra.app/login](https://www.migarra.app/login) pulsa «¿Olvidaste la contraseña?», escribe tu correo y «Enviar enlace». Te llega el correo «Recupera tu acceso a Garra» (revisa también la carpeta de no deseado). Al abrirlo, pulsa «Continuar», escribe la contraseña nueva dos veces (mínimo 8 caracteres) y «Guardar y entrar».

El enlace sirve una sola vez y caduca al cabo de un tiempo (normalmente 1 hora). Si caducó o ya se usó, la página deja pedir otro. En soporte nunca pedimos tu contraseña.`,
      },
      {
        q: "¿Puedo entrar sin contraseña?",
        a: `Sí. En [migarra.app/login](https://www.migarra.app/login) pulsa «Entrar sin contraseña (enlace por email)». Te llega el correo «Tu enlace para entrar en Garra» con el botón «Entrar en Garra»; luego pulsa «Continuar». Revisa también la carpeta de no deseado. Esta opción no crea cuentas.

El enlace sirve una sola vez y caduca al cabo de un tiempo (normalmente 1 hora). Si caducó o ya se usó, la página deja pedir otro.`,
      },
      {
        q: "¿Puedo compartir mi cuenta?",
        a: `No. Usa una contraseña segura y no compartas tu cuenta.`,
      },
      {
        q: "¿Puedo entrar con una cuenta de Google o de Apple?",
        a: `No. El acceso es en [migarra.app/login](https://www.migarra.app/login), con tu correo y contraseña o con un enlace enviado a tu correo.`,
      },
    ],
  },
  {
    id: "planes",
    title: "Planes y precios",
    items: [
      {
        q: "¿Qué planes hay y cuánto cuestan?",
        a: `- **Gratis**: 0 € para siempre, sin tarjeta.
- **Pro mensual**: 1,99 € al mes. El primer mes es gratis; a partir del segundo mes se cobra 1,99 € al mes. Puedes cancelar cuando quieras.
- **Pro de por vida**: 9,99 € en un solo pago.

El detalle de cada plan está en [Precios](/precios).`,
      },
      {
        q: "¿Qué incluye el plan Gratis?",
        a: `Hasta 3 cuentas, hasta 2 metas de ahorro, importar movimientos del banco (sin límite de importaciones) y la puntuación financiera. Puedes usarlo el tiempo que quieras, sin tarjeta.

No incluye inversiones, historial de patrimonio, análisis avanzado (la página Analíticas; en Gratis aparece «Solo en Pro» y los datos se conservan), la descarga de una copia desde la aplicación, el Conector IA (ChatGPT, Claude y Grok Bot) ni el atajo del iPhone. Si ya usabas esa conexión o el atajo en Gratis, los conservas.`,
      },
      {
        q: "¿Qué incluye Pro?",
        a: `Cuentas y metas de ahorro ilimitadas, inversiones, historial de patrimonio, análisis avanzado con el nuevo Resumen del año, descarga de una copia de tus datos, importar movimientos, puntuación financiera, Conector IA (ChatGPT, Claude y Grok Bot) y el atajo del iPhone. Lo mismo en el plan mensual y en el de por vida.`,
      },
      {
        q: "¿El primer mes del Pro mensual es gratis?",
        a: `Sí. Dejas la tarjeta, no se cobra nada el primer mes y a partir del segundo mes se cobra 1,99 € al mes. Si cancelas durante la prueba, no hay cobro.`,
      },
      {
        q: "Si bajo a Gratis, ¿se borra algo?",
        a: `No. Tus cuentas, movimientos y metas se quedan. En Gratis no podrás añadir más de 3 cuentas o 2 metas, ni usar inversiones, historial, análisis avanzado o la descarga desde la aplicación, pero nada de lo que ya tienes se elimina.`,
      },
      {
        q: "¿Cómo funciona la puntuación financiera?",
        a: `Sale en Inicio como una nota de 0 a 100: Excelente, Sólido, Mejorable o Frágil. Se reparte en ahorro (hasta 40), balance del mes (hasta 20), cambio de patrimonio frente al mes anterior (hasta 20) y fondo de emergencia (20). Se ven «Tus factores» y cómo se calcula. Está en Gratis y en Pro.`,
      },
      {
        q: "¿Qué es el análisis avanzado?",
        a: `Es la página Analíticas, de Pro. En Gratis aparece «Solo en Pro» y los datos se conservan. Incluye la evolución del patrimonio y el balance mensual con objetivos; los gastos por categoría, por tienda de supermercado y por cuenta; el presupuesto frente a lo gastado; los próximos pagos y el gasto por día; necesidades frente a caprichos y la regla 50/30/20; y las categorías que suben o bajan frente a la media reciente. También son de Pro el desglose por categorías al pulsar una barra del gráfico en Inicio y descargar un resumen en PDF.`,
      },
    ],
  },
  {
    id: "inversiones",
    title: "Inversiones",
    items: [
      {
        q: "¿Cómo añado mis inversiones a la cartera?",
        a: "Inversiones es una función de Pro. Garra solo sirve para llevar el seguimiento: no compra ni vende nada por ti.\n\n1. Abre Inversiones y pulsa «Nueva cuenta» para crear tu cuenta de inversión (por ejemplo, tu bróker o tu cuenta de fondos).\n2. Busca la acción, el fondo o el ETF, o añádelo a mano si no aparece.\n3. Indica los datos de tu compra y la comisión, si la hubo, y pulsa «Confirmar inversión».\n4. Para añadir más inversiones a una cuenta que ya existe, pulsa «Añadir posición».\n\nSi ya tenías esa inversión antes de usar Garra, marca «¿Ya la tenías antes?». Así se guarda como punto de partida y no cuenta como aportación de este mes.",
      },
      {
        q: "¿Cómo apunto una aportación a mis inversiones?",
        a: "Si has pasado dinero desde otra cuenta a tu cuenta de inversión, apúntalo en Movimientos como «Traspaso». Después, en Inversiones, pulsa «Añadir posición» y registra la compra en esa cuenta. Si es un activo que ya tienes en la misma cuenta, la compra se suma a tu posición.\n\nSi inviertes una cantidad fija cada semana o cada mes, puedes usar «Programar aportes (DCA)» al añadir o editar la inversión. Estas aportaciones suman unidades a tu inversión, pero no descuentan el dinero de ninguna cuenta, así que apunta también el movimiento correspondiente.\n\nEn «Avanzado» puedes ver las aportaciones de los últimos 12 meses.",
      },
      {
        q: "¿Cómo sigo la evolución de mi cartera?",
        a: "En Inversiones verás lo que vale hoy tu cartera, la ganancia o pérdida y el gráfico «Evolución de la cartera». También muestra el efectivo que tienes en la cuenta y aún no has invertido. En «Avanzado» está el reparto por tipo de activo.\n\nSi vendes, abre la inversión y pulsa «Vender» para indicar cuánto vendiste y a qué precio. Desde ahí también puedes editarla o eliminarla si la apuntaste por error. Los precios son orientativos y pueden no coincidir exactamente con los de tu bróker.",
      },
    ],
  },
  {
    id: "metas",
    title: "Metas de ahorro",
    items: [
      {
        q: "¿Cómo creo una meta de ahorro?",
        a: "Ve a Cuentas, busca «Metas de ahorro» y pulsa «Nueva meta». Ponle un nombre (por ejemplo, «Viaje»), indica cuánto quieres ahorrar y la fecha límite, y marca la cuenta o las cuentas donde guardarás ese dinero. Pulsa «Crear».\n\nEl plan Gratis permite hasta 2 metas de ahorro. Con Pro puedes crear todas las que quieras.",
      },
      {
        q: "¿Cómo añado dinero a una meta?",
        a: "La meta suma el saldo de las cuentas que marcaste, así que no hay que apuntar el ahorro dos veces. Si pasas dinero desde otra cuenta tuya, apúntalo como «Traspaso» hacia la cuenta de la meta. Si es dinero nuevo, apúntalo como «Ingreso» en esa cuenta. Garra no mueve dinero real entre tus cuentas.",
      },
      {
        q: "¿Cómo veo o cambio el progreso de una meta?",
        a: "En Inicio y en Cuentas verás una barra con el porcentaje conseguido y lo que llevas ahorrado respecto al objetivo. Si todavía no has llegado, Garra te indica cuánto necesitas ahorrar al mes para alcanzarla en la fecha elegida. Cuando llegas al objetivo, la barra se pone verde.\n\nPara cambiar el nombre, el objetivo, la fecha o las cuentas, pulsa el nombre de la meta.",
      },
    ],
  },
  {
    id: "resumen-anual",
    title: "Resumen del año",
    items: [
      {
        q: "¿Dónde veo el Resumen del año?",
        a: "Es una función nueva de Pro. Abre Analíticas, despliega «Resumen del año» y elige el año. Verás tus ingresos, tus gastos, tu ahorro, los meses y gastos más destacados y, si los tienes, tus aportaciones a inversiones y tus metas. Se calcula con los movimientos que ya tienes y no cuenta los traspasos entre tus cuentas.\n\nTambién puedes descargar una tarjeta para compartirlo y ocultar las cantidades en euros si lo prefieres.",
      },
    ],
  },
  {
    id: "importar",
    title: "Importar movimientos",
    items: [
      {
        q: "¿Puedo importar los movimientos de mi banco?",
        a: `Sí, también en Gratis. En Movimientos, pulsa «Importar del banco», elige el archivo y decide qué movimientos guardar. También puedes apuntar el saldo o los movimientos a mano. Revisa lo que importas. Nunca te pediremos las claves de tu banco.`,
      },
      {
        q: "¿El archivo se envía a los servidores de Garra?",
        a: `No. El archivo se lee en tu dispositivo y no se envía. Solo se guarda lo que confirmas, y la importación se puede deshacer.`,
      },
      {
        q: "¿Qué bancos y tipos de archivo valen?",
        a: `No hay una lista cerrada de bancos. Se mencionan, entre otros, BBVA, ING, Santander, CaixaBank, Sabadell, Revolut, N26 y MyInvestor. Admite archivos CSV o TXT. Detecta solo las columnas, el separador y el formato de la fecha y del importe.

Están probados BBVA, ING, Sabadell, Revolut, N26 y los formatos antiguos de CaixaBank y Santander (columnas Debe y Haber), además del archivo que exporta Garra.

El archivo necesita una columna de fecha y otra de importe (o cargos y abonos por separado). Antes de importar puedes revisar qué columna es cada cosa.`,
      },
      {
        q: "¿Cuáles son los pasos para importar?",
        a: `1. En Movimientos, pulsa «Importar del banco» (también en Gratis).
2. Elige un archivo CSV o TXT. Antes de importar puedes revisar qué columna es cada cosa.
3. Confirma qué movimientos guardar. Si coinciden la fecha, el importe y una descripción parecida en esa cuenta, aparece «Ya existe en Garra» y sale desmarcado.
4. Solo se guarda lo que confirmas. La importación se puede deshacer.

Si el archivo no es CSV ni TXT, descárgalo del banco en CSV. Si pesa más de 10 MB o tiene más de 20.000 filas, usa un periodo más corto. Si no encuentra movimientos, verás: «No encontramos movimientos en el archivo. ¿Es el CSV de movimientos de tu banco?». Si no reconoce la fecha o el importe, se eligen a mano. Las filas sin fecha o sin importe se saltan y avisa de cuántas son.

Si tu archivo no se lee bien, escríbenos a [contacto@migarra.app](mailto:contacto@migarra.app). No nos envíes las claves de tu banco.`,
      },
      {
        q: "¿El plan Gratis tiene un tope al importar?",
        a: `No. En Gratis no hay límite de importaciones.`,
      },
    ],
  },
  {
    id: "atajo",
    title: "Atajo del iPhone",
    items: [
      {
        q: "¿Cómo instalo el atajo del iPhone?",
        a: `Es una función de Pro (si ya lo usabas en Gratis, lo conservas). En Configuración → «Claves para Atajos de iPhone»:

1. Crea la clave y cópiala: solo se muestra una vez.
2. Toca «Instalar el Atajo» y después «Añadir atajo».
3. Abre el atajo y, la primera vez, pega la clave.

Si no pasa nada, abre Garra en Safari en el iPhone. El atajo se llama «Apuntar en Garra» y pregunta si es un gasto, un ingreso o un traspaso, la cuenta, la categoría, el importe y una descripción opcional. Si la clave deja de valer, crea otra; si pierdes el móvil, anúlala desde Configuración.`,
      },
    ],
  },
  {
    id: "privacidad",
    title: "Privacidad y datos",
    items: [
      {
        q: "¿Mis datos están seguros? ¿Dónde se guardan?",
        a: `Tus datos se guardan en un servidor de la Unión Europea (Suecia), con acceso restringido para que cada persona solo vea lo suyo. Solo tu cuenta puede verlos. Garra no se conecta a tu banco ni te pide sus claves, no vende tus datos y no usa herramientas de publicidad ni de seguimiento.`,
      },
      {
        q: "¿Qué datos guarda Garra?",
        a: `Tu correo, para crear la cuenta y poder entrar. Los datos financieros que tú apuntas: cuentas, saldos, movimientos, categorías, metas, inversiones y ajustes. Los comentarios que nos envías, con la página en la que estabas y el tipo de navegador. Avisos técnicos de error (sin importes, correos ni claves), para poder arreglar fallos.

Nunca te piden ni guardan las claves de tu banco. El cobro lo procesa Stripe; Garra no guarda los datos de tu tarjeta.`,
      },
      {
        q: "¿Para qué se usan?",
        a: `Solo para que la aplicación funcione: mostrarte tus cuentas, gráficos y resúmenes, y mejorar Garra con tus comentarios. No se venden datos ni se ceden a otras empresas para publicidad.`,
      },
      {
        q: "¿Cuánto tiempo se conservan?",
        a: `Mientras tengas la cuenta. Si la eliminas, se borran tus datos. Los avisos técnicos de error se conservan solo el tiempo necesario para arreglar fallos.`,
      },
      {
        q: "¿Qué derechos tengo sobre mis datos?",
        a: `Puedes acceder a tus datos, corregirlos o borrarlos cuando quieras. Casi todo se puede editar o eliminar desde la propia aplicación. También puedes reclamar ante la Agencia Española de Protección de Datos ([aepd.es](https://www.aepd.es)). El detalle está en la [Política de privacidad](/privacidad).`,
      },
      {
        q: "¿Cómo borro mi cuenta y mis datos?",
        a: `Ve a Configuración → «Borrar mi cuenta». El borrado es inmediato y definitivo. Si no puedes entrar, escríbenos a [contacto@migarra.app](mailto:contacto@migarra.app) con el correo de tu cuenta y lo haremos. No te pediremos la contraseña.`,
      },
      {
        q: "¿Puedo descargar una copia de mis datos?",
        a: `Sí. En la aplicación, exportar es una función de Pro (desde Configuración). Si estás en Gratis, puedes pedir una copia por correo a [contacto@migarra.app](mailto:contacto@migarra.app).`,
      },
      {
        q: "¿Hay seguimiento o publicidad?",
        a: `Solo lo imprescindible para mantenerte conectado (y para la prueba sin cuenta) y para que la aplicación cargue rápido, también sin conexión. No hay seguimiento ni publicidad.`,
      },
      {
        q: "Si conecto Garra con un chat, ¿qué pasa con mis datos?",
        a: `Los datos que consultes o apuntes a través del Conector IA (ChatGPT, Claude y Grok Bot) salen hacia el servicio que hayas conectado (por ejemplo ChatGPT, Claude o Grok Bot) para poder atenderte. Tú decides cuándo conectar o quitar el acceso.`,
      },
    ],
  },
  {
    id: "pagos",
    title: "Pagos y cancelación",
    items: [
      {
        q: "¿Cómo se paga Pro?",
        a: `El cobro lo procesa Stripe. En el Pro mensual dejas la tarjeta; el primer mes no se cobra. El Pro de por vida es un pago único.`,
      },
      {
        q: "¿Garra guarda los datos de mi tarjeta?",
        a: `No. El cobro lo procesa Stripe y Garra no guarda los datos de tu tarjeta. No nos envíes nunca el número de tu tarjeta ni las claves del banco.`,
      },
      {
        q: "¿Puedo cancelar cuando quiera?",
        a: `Sí, el Pro mensual se puede cancelar cuando quieras. Si lo haces durante el mes de prueba, no hay cobro. Si cancelas después, sigues con Pro hasta el final del periodo ya pagado.`,
      },
      {
        q: "¿Cómo cancelo el Pro mensual?",
        a: `Ve a Configuración → «Tu plan» → «Gestionar suscripción». Si necesitas ayuda, escríbenos a [contacto@migarra.app](mailto:contacto@migarra.app).`,
      },
      {
        q: "¿El Pro de por vida se puede cancelar?",
        a: `No hay nada que cancelar: es un pago único, sin renovación.`,
      },
    ],
  },
  {
    id: "soporte",
    title: "Si algo no va bien",
    items: [
      {
        q: "¿Cómo contacto con Garra?",
        a: `El canal oficial es [contacto@migarra.app](mailto:contacto@migarra.app). No te pediremos la contraseña ni las claves de tu banco. En la aplicación también está «Enviar comentario» (menú lateral o «Más» en el móvil; también en la prueba sin cuenta), pero el canal oficial es el correo.`,
      },
      {
        q: "No puedo entrar y quiero borrar mi cuenta",
        a: `Escríbenos a [contacto@migarra.app](mailto:contacto@migarra.app) con el correo de tu cuenta y lo haremos. El borrado, cuando se hace desde la aplicación (Configuración → «Borrar mi cuenta»), es inmediato y definitivo. No te pediremos la contraseña.`,
      },
      {
        q: "¿Por qué no veo inversiones, historial, la copia de datos, Analíticas, la conexión con el chat o el atajo del iPhone?",
        a: `Son funciones de Pro. En Gratis, la página Analíticas aparece como «Solo en Pro» y los datos se conservan. También son de Pro el desglose por categorías al pulsar una barra del gráfico en Inicio y descargar un resumen en PDF. Si ya usabas la conexión con el chat o el atajo en Gratis, los conservas. Si bajas de Pro a Gratis, tus datos no se borran, pero esas funciones quedan limitadas.`,
      },
      {
        q: "La aplicación tiene un fallo, ¿qué hago?",
        a: `Garra está en fase de pruebas y puede tener fallos. Escríbenos a [contacto@migarra.app](mailto:contacto@migarra.app).`,
      },
      {
        q: "¿Qué hago si un dato o un cálculo no es correcto?",
        a: `Los datos los introduces tú, y conviene revisarlos, sobre todo lo que importas. Si tienes Pro, puedes descargar una copia desde Configuración; si estás en Gratis, puedes pedirla por correo a [contacto@migarra.app](mailto:contacto@migarra.app). Si no se resuelve, escríbenos a esa misma dirección.`,
      },
    ],
  },
]

export const AYUDA_QUESTION_COUNT = AYUDA_SECTIONS.reduce((n, s) => n + s.items.length, 0)
