import type { Metadata } from "next"
import { LegalPage } from "../legal-page"

export const metadata: Metadata = { title: "Política de privacidad", description: "Consulta qué datos guarda Garra, para qué los usa, cuánto tiempo los conserva y cómo ejercer tus derechos o borrar tu cuenta." }

export default function PrivacidadPage() {
  return (
    <LegalPage title="Política de privacidad" intro="Garra es una app para llevar tus finanzas personales. Aquí te contamos, sin letra pequeña, qué datos guardamos, para qué y qué puedes hacer con ellos.">
      <section>
        <h2>Quién es el responsable</h2>
        <p>Garra es un proyecto personal en fase de pruebas, gestionado por su creador. Para cualquier cuestión sobre tus datos o para ejercer tus derechos, el canal oficial de soporte es <a className="text-primary hover:underline" href="mailto:contacto@migarra.app">contacto@migarra.app</a>. Si no puedes entrar en tu cuenta, escríbenos ahí e indica el email de esa cuenta. No te pediremos la contraseña, ni los datos de tu tarjeta, ni las claves de tu banco. En la app también está <strong>«Enviar comentario»</strong> (menú lateral o «Más» en el móvil; también funciona en la demo), pero el canal oficial es el email.</p>
      </section>
      <section>
        <h2>Qué datos guardamos</h2>
        <ul>
          <li><strong>Tu email</strong>, para crear tu cuenta y poder entrar.</li>
          <li><strong>Los datos financieros que tú apuntas</strong>: cuentas, saldos, movimientos, categorías, metas, inversiones y ajustes.</li>
          <li><strong>Los comentarios que nos envías</strong>, con la página en la que estabas y el tipo de navegador.</li>
          <li><strong>Avisos técnicos de error</strong> (sin importes, emails ni claves), para poder arreglar fallos.</li>
        </ul>
        <p><strong>Nunca te pedimos ni guardamos las claves de tu banco.</strong> Garra no se conecta a tu banco: los datos los introduces tú.</p>
      </section>
      <section>
        <h2>Para qué los usamos</h2>
        <p>Solo para que la app funcione: mostrarte tus cuentas, gráficos y resúmenes, y mejorar Garra con tus comentarios. <strong>No vendemos tus datos ni los cedemos a terceros para publicidad.</strong> Para saber qué páginas se visitan usamos la analítica de visitas de Vercel: no utiliza cookies y solo trabaja con datos agregados y anónimos, sin identificarte.</p>
        <p>Si te haces Pro, el cobro lo procesa <strong>Stripe</strong>, que actúa como encargado del pago. Garra no guarda los datos de tu tarjeta.</p>
        <p>Si usas el <strong>Conector IA (ChatGPT, Claude y Grok Bot)</strong>, los datos que consultes o apuntes a través de esa conexión salen hacia ese servicio para poder atenderte. Tú decides cuándo conectar o revocar el acceso. Si ya lo usabas en el plan gratis, lo conservas.</p>
      </section>
      <section>
        <h2>Dónde se guardan</h2>
        <p>Tus datos se guardan en <strong>Supabase</strong>, en un servidor de la Unión Europea (Estocolmo, Suecia), con acceso restringido para que cada usuario solo pueda ver lo suyo. La web se sirve desde <strong>Vercel</strong>. Ambos actúan como proveedores técnicos de Garra.</p>
      </section>
      <section>
        <h2>Importar movimientos del banco</h2>
        <p>Cuando importas un archivo CSV de tu banco, el archivo se lee <strong>en tu propio dispositivo</strong>: no se sube a ningún sitio. Solo se guardan los movimientos que eliges importar, igual que si los apuntaras a mano.</p>
      </section>
      <section>
        <h2>Cookies y almacenamiento local</h2>
        <p>Solo usamos lo imprescindible: una cookie de sesión para mantenerte conectado (y otra para la demo) y el almacenamiento local del navegador para que la app cargue rápido y funcione sin conexión. No hay cookies de publicidad ni de seguimiento.</p>
      </section>
      <section>
        <h2>Tus derechos</h2>
        <p>Puedes ejercer los derechos de <strong>acceso, rectificación, supresión, oposición, limitación del tratamiento y portabilidad</strong>, y retirar un consentimiento cuando el tratamiento se base en él.</p>
        <p>Casi todo lo puedes editar o eliminar desde la propia app. Para eliminar tu cuenta y todos tus datos, ve a Configuración → «Borrar mi cuenta»: el borrado es inmediato y definitivo.</p>
        <p>La descarga de una copia desde Configuración es una función de <strong>Pro</strong>. Si estás en Gratis, o si no puedes usar esa descarga, puedes pedirnos una copia escribiendo a <a className="text-primary hover:underline" href="mailto:contacto@migarra.app">contacto@migarra.app</a> con el email de tu cuenta.</p>
        <p>Si no puedes entrar y quieres que borremos tu cuenta, escríbenos a <a className="text-primary hover:underline" href="mailto:contacto@migarra.app">contacto@migarra.app</a> con el email de la cuenta, y lo haremos. No te pediremos la contraseña.</p>
        <p>También puedes reclamar ante la Agencia Española de Protección de Datos (AEPD): <a className="text-primary hover:underline" href="https://www.aepd.es" rel="noopener noreferrer">aepd.es</a>.</p>
      </section>
      <section>
        <h2>Cuánto tiempo</h2>
        <p>Guardamos tus datos mientras tengas la cuenta. Si la eliminas, borramos tus datos. Los avisos técnicos de error se conservan solo el tiempo necesario para arreglar fallos.</p>
      </section>
      <section>
        <h2>Cambios</h2>
        <p>Si cambiamos algo importante de esta política, te lo diremos en la app. Para cualquier duda sobre tus datos: <a className="text-primary hover:underline" href="mailto:contacto@migarra.app">contacto@migarra.app</a>.</p>
      </section>
    </LegalPage>
  )
}
