import type { Metadata } from "next"
import { LegalPage } from "../legal-page"

export const metadata: Metadata = { title: "Condiciones de uso", description: "Lee las condiciones de uso de Garra: planes, pagos, cancelación del Pro mensual y uso de tu cuenta." }

export default function TerminosPage() {
  return (
    <LegalPage title="Condiciones de uso" intro="Al crear tu cuenta o usar Garra aceptas estas condiciones. Son cortas a propósito.">
      <section>
        <h2>Planes y cobro</h2>
        <p>Garra ofrece un plan <strong>gratis</strong> (con límites en cuentas y metas) y un plan <strong>Pro</strong>, mensual o de por vida. Los precios vigentes están siempre en <a className="text-primary hover:underline" href="/precios">/precios</a>. El cobro lo procesa Stripe; Garra no guarda los datos de tu tarjeta.</p>
        <p>El Pro mensual se puede cancelar cuando quieras: sigues con Pro hasta el final del periodo ya pagado o, si estás en el mes de prueba, no hay cobro si cancelas durante esa prueba. El Pro de por vida es un pago único. Si bajas a Gratis, tus datos se quedan; solo se limitan las funciones de Pro. Quien ya usaba el Conector IA o el Atajo de iPhone en Gratis los conserva. Cómo cancelar el Pro mensual está explicado en <a className="text-primary hover:underline" href="/ayuda#cancelacion">Ayuda · Cancelación</a>.</p>
      </section>
      <section>
        <h2>Garra sigue evolucionando</h2>
        <p>Garra puede tener fallos, cambiar de aspecto o de funciones, o dejar de estar disponible en algún momento. Si cambia algo importante de las condiciones o de los planes, te lo diremos en la app.</p>
      </section>
      <section>
        <h2>No es asesoramiento financiero</h2>
        <p>Los resúmenes, puntuaciones, objetivos y gráficos son orientativos. <strong>Garra no ofrece asesoramiento financiero, fiscal ni de inversión.</strong> Las decisiones sobre tu dinero son tuyas.</p>
      </section>
      <section>
        <h2>Tus datos, tu responsabilidad</h2>
        <p>Los datos los introduces tú (a mano o importando archivos de tu banco). Eres responsable de que sean correctos y de revisar lo que importas. Usa una contraseña segura y no compartas tu cuenta.</p>
      </section>
      <section>
        <h2>Uso adecuado</h2>
        <p>No uses Garra para fines ilegales ni intentes acceder a datos de otras personas o dañar el servicio. Podemos suspender cuentas que lo hagan.</p>
      </section>
      <section>
        <h2>El servicio, tal cual</h2>
        <p>Garra se ofrece «tal cual», sin garantías. Hacemos lo posible para que funcione bien y para no perder datos, pero, si tienes Pro, te recomendamos descargar de vez en cuando una copia de tus datos desde Configuración. En Gratis esa descarga no está incluida en la app: puedes pedirnos una copia escribiendo a <a className="text-primary hover:underline" href="mailto:contacto@migarra.app">contacto@migarra.app</a>. No respondemos de pérdidas derivadas de errores de cálculo, interrupciones del servicio o datos incorrectos.</p>
      </section>
      <section>
        <h2>Cambios y contacto</h2>
        <p>Podemos actualizar estas condiciones; si el cambio es importante, te lo diremos en la app. Para cualquier duda, el canal oficial de soporte es <a className="text-primary hover:underline" href="mailto:contacto@migarra.app">contacto@migarra.app</a> (también tienes la página de <a className="text-primary hover:underline" href="/ayuda">Ayuda</a>). El tratamiento de tus datos se explica en la <a className="text-primary hover:underline" href="/privacidad">Política de privacidad</a>.</p>
      </section>
    </LegalPage>
  )
}
