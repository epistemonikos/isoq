import { isRetryableLockLoss } from '@/utils/lockLostMessage'

/**
 * Cada cuánto vuelve a pedir el lock un editor que lo tiene negado por otra granularidad.
 * El mismo ritmo que el sondeo de `/refs`: es lo que tarda el resto de la pantalla en
 * enterarse de que la otra persona soltó.
 */
export const DENIED_LOCK_RETRY_MS = 15000

/**
 * Reintento del acquire cuando el cartel promete que se destraba solo (#428).
 *
 * El texto de `lock.locked_at_another_granularity` dice que el aviso desaparece solo cuando
 * la otra persona termina. Eso es cierto sólo si alguien vuelve a preguntar: la negativa
 * del acquire es una respuesta única y ningún sondeo la limpia. Este mixin es ese alguien.
 *
 * Qué motivos se reintentan lo decide `isRetryableLockLoss` (allowlist): un motivo
 * desconocido no reintenta, y su cartel tampoco promete nada.
 *
 * El editor es dueño del resto: `attempt` vuelve a correr su propio acquire (con sus
 * guardas de «sigue abierto en esta fila») y, si la respuesta es otra negativa
 * reintentable, vuelve a llamar a `scheduleDeniedLockRetry`. Al cerrar el editor o cambiar
 * de estudio hay que llamar a `cancelDeniedLockRetry`; al destruirse se cancela solo.
 */
export default {
  beforeDestroy () {
    this.cancelDeniedLockRetry()
  },
  methods: {
    /** Programa un reintento si `reason` se destraba solo. Devuelve si lo programó. */
    scheduleDeniedLockRetry (reason, attempt) {
      this.cancelDeniedLockRetry()
      if (!isRetryableLockLoss(reason)) return false
      // Fuera de `data` a propósito: es un handle de temporizador, no estado que se dibuje.
      this.$_deniedLockRetryTimer = setTimeout(() => {
        this.$_deniedLockRetryTimer = null
        attempt()
      }, DENIED_LOCK_RETRY_MS)
      return true
    },
    cancelDeniedLockRetry () {
      if (this.$_deniedLockRetryTimer) clearTimeout(this.$_deniedLockRetryTimer)
      this.$_deniedLockRetryTimer = null
    }
  }
}
