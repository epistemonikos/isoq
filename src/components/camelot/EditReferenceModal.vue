<template>
  <b-modal id="modal-edit-reference" ref="modal-edit-reference" :title="modalTitle" size="xl" dialog-class="modal-dialog-fullscreen" @ok="handleModalOk"
    @hidden="resetModal" @shown="onModalShownAll" header-bg-variant="custom-blue" no-close-on-esc
    no-close-on-backdrop>
    <template v-if="localReference">
      <!--
        Va ANTES que los carteles de lock, y ellos pasan a `v-else-if`, porque el conflicto
        de versión también deja el editor en solo lectura: sin esto se vería encima el
        «alguien tiene este estudio», que acá es falso — el lock es de esta persona, lo que
        cambió es la fila. Dos carteles diciendo cosas distintas del mismo rechazo.
      -->
      <b-alert v-if="versionConflict" show variant="warning" class="mb-3"
        data-testid="reference-version-conflict">
        <p class="mb-2">{{ $t('version_conflict.message') }}</p>
        <!--
          Los rótulos van como texto y NO como `placeholder`: un placeholder desaparece en
          cuanto la caja tiene valor, y acá siempre lo tiene —el panel existe para mostrar
          dos valores—, así que se veían dos textos sin decir cuál era de quién. Justo lo
          único que hay que responder. Visto en navegador el 2026-08-31.
        -->
        <div v-for="(value, key) in conflictComparison" :key="key" class="mb-2">
          <strong class="text-muted small text-uppercase">{{ labelForKey(key) }}</strong>
          <label class="d-block small mb-0">{{ $t('version_conflict.theirs') }}</label>
          <b-form-textarea :value="value.theirs" readonly rows="2" class="bg-light mb-1"></b-form-textarea>
          <label class="d-block small mb-0">{{ $t('version_conflict.mine') }}</label>
          <b-form-textarea :value="value.mine" readonly rows="2" class="bg-light"></b-form-textarea>
        </div>
        <b-button size="sm" variant="outline-primary" @click="reloadAfterVersionConflict">
          {{ $t('version_conflict.reload') }}
        </b-button>
      </b-alert>
      <b-alert v-else-if="isReadOnly" show variant="warning" class="mb-3"
        data-testid="reference-readonly-notice">
        <font-awesome-icon icon="lock" class="mr-1" />
        {{ $t(readOnlyNoticeKey, { user: lockedByUser }) }}
      </b-alert>
      <!--
        Fuera del fieldset a propósito: adentro, el botón "Sigo trabajando" quedaría
        deshabilitado exactamente cuando el editor está en solo lectura.
      -->
      <InactivityWarning
        :visible="inactivityWarning"
        :seconds-left="inactivitySecondsLeft"
        @keep-working="keepWorkingOnInactivity" />
      <fieldset :disabled="isReadOnly" class="border-0 p-0 m-0">
      <b-row>
        <!-- Menú flotante a la izquierda -->
        <b-col cols="3" class="menu-sidebar">
          <b-button size="sm" variant="success" class="mb-2 w-100" @click="$refs.customFieldsManager.addField()">
            <font-awesome-icon icon="plus" class="mr-1"></font-awesome-icon>
            {{ $t('camelot.step_three.modal.add_field_button') }}
          </b-button>
          <div class="sticky-menu p-2">
            <div class="menu-section-title mb-1">{{ $t('camelot.step_three.study_characteristics') }}</div>
            <div class="menu-section mb-0" v-if="customFields.length > 0">
              <div v-for="(field, index) in customFields" :key="'menu-custom-' + index" class="menu-item"
                :class="{ 'active-menu-item': activeSection === 'custom-field-' + index }"
                @click="scrollToSection('custom-field-' + index)">
                <div class="d-flex align-items-center">
                  <span class="text-truncate mr-1">
                    {{ field.isCamelot ? (field.categoryLabel || field.label) : (field.label ||
                      $t('camelot.step_three.modal.no_title')) }}
                  </span>
                  <img v-if="field.isCamelot" :src="camelotLogo" class="flex-shrink-0" width="16" height="16"
                    v-b-tooltip.hover="$t('camelot.step_three.camelot_field')" />
                </div>
              </div>
            </div>
          </div>
        </b-col>

        <!-- Contenido del formulario -->
        <b-col cols="9">
          <!-- Campos unificados -->
          <div class="mb-4">
            <CustomFieldsManager ref="customFieldsManager" v-model="customFields" @change="onFieldChanged" :with-values="true"
              :show-header="false"
              :show-add-button="false"
              :add-button-text="$t('camelot.step_three.modal.add_field_button')"
              :empty-text="$t('camelot.step_three.modal.no_custom_fields')"
              :move-instruction-text="$t('camelot.step_three.modal.move_instruction')"
              :move-button-text="$t('camelot.step_three.modal.move_button')"
              :delete-button-text="$t('camelot.step_three.delete_button')"
              :label-text="$t('camelot.step_three.modal.title_label')"
              :content-label-text="$t('camelot.step_three.modal.extracted_data_label')"
              :placeholder-label="$t('camelot.step_three.modal.field_title_placeholder')"
              :placeholder-value="$t('camelot.step_three.modal.field_content_placeholder')" id-prefix="custom-field-" />
          </div>
        </b-col>
      </b-row>
      </fieldset>
    </template>
    <template v-else>
      <b-alert show variant="info">{{ $t('camelot.step_three.modal.no_selection') }}</b-alert>
    </template>

    <template #modal-footer="{ ok, cancel }">
      <span v-if="autoSaveStatus === 'saving'" class="text-muted mr-auto small align-self-center">
        <b-spinner small></b-spinner> {{ $t('common.auto_saving') }}
      </span>
      <span v-else-if="autoSaveStatus === 'saved'" class="text-success mr-auto small align-self-center">
        <font-awesome-icon icon="check"></font-awesome-icon> {{ $t('common.auto_saved') }}
      </span>
      <span v-else-if="autoSaveStatus === 'error'" class="text-danger mr-auto small align-self-center"
        data-testid="reference-autosave-error">
        {{ $t('common.auto_save_error') }}
      </span>
      <span v-else class="mr-auto"></span>
      <b-button size="md" variant="secondary" @click="cancel()" :disabled="isSaving">
        {{ $t('common.cancel') }}
      </b-button>
      <b-button size="md" variant="primary" @click="ok()" :disabled="isSaving || hasInvalidCustomFields || isReadOnly">
        <b-spinner v-if="isSaving" small></b-spinner>
        {{ $t('camelot.step_three.modal.save_button') }}
      </b-button>
    </template>
    <RefLockConflictModal
      ref="conflictModal"
      :locked-by="conflictLockedBy"
      :failed-data="conflictData || {}"
      :ref-id="conflictRefId"
      :source="conflictSource"
      @closed="clearConflict"
    />
  </b-modal>
</template>

<script>
import Api from '@/utils/Api'
import LockService from '@/services/lockService'
import * as columnService from '@/services/columnService'
import { fieldsLockKey } from '@/utils/refLockUrls'
import { isVersionRejection } from '@/utils/lockErrors'
import { conflictComparison } from '@/utils/versionConflict'
import Commons from '@/utils/commons'
import { isCustomField, newCustomFieldKey } from '@/utils/customFieldsHelper'
import { copyItemMetadata } from '@/utils/itemMetadata'
import { resolveTableDoc } from '@/utils/tableDocs'
import { withoutVirtualMark } from '@/utils/camelotFields'
import { persistableOrder, isStoredOrder } from '@/utils/columnOrder'
import { writeErrorMessageKey, wasOnlyQueued } from '@/utils/writeErrors'
import _debounce from 'lodash.debounce'
import editorInactivityMixin from '@/mixins/editorInactivityMixin'
import referenceDeletedMixin from '@/mixins/referenceDeletedMixin'
import deniedLockRetryMixin from '@/mixins/deniedLockRetryMixin'
import { REFERENCE_DELETED } from '@/utils/referenceDeleted'
import { lockLostMessageKey, lockDeniedNoticeKey } from '@/utils/lockLostMessage'
import { announcePresence, clearPresence, otherTabActiveOn } from '@/utils/editorPresence'

export default {
  name: 'EditReferenceModal',
  components: {
    CustomFieldsManager: () => import('./CustomFieldsManager.vue'),
    RefLockConflictModal: () => import('./RefLockConflictModal.vue'),
    InactivityWarning: () => import('@/components/common/InactivityWarning.vue')
  },
  mixins: [editorInactivityMixin, referenceDeletedMixin, deniedLockRetryMixin],
  props: {
    reference: {
      type: Object,
      default: null
    },
    charsData: {
      type: Object,
      required: true
    },
    camelot: {
      type: Object,
      required: true
    },
    visibleColumnKeys: {
      type: Array,
      default: () => []
    }
  },
  data () {
    return {
      camelotLogo: require('@/assets/camelot-logo.svg'),
      localReference: null,
      editForm: {},
      customFields: [],
      activeSection: null,
      observer: null,
      isSaving: false,
      // El 409 de un guardado en vuelo llega DESPUÉS de que el modal se cerró, y para
      // entonces `localReference` ya es null: sin esto el guard descarta el conflicto y
      // el texto rechazado se pierde de vista (queda en localStorage y nadie lo lee).
      // Se consume una sola vez porque `ref-lock-conflict` también se emite por 403 y
      // por el replay de la cola: dejarlo vivo abriría el modal sobre un editor cerrado.
      pendingConflictRefId: '',
      // "Cerrá el editor pero NO sueltes el lock": lo usa el caso de la otra pestaña de
      // la misma persona. Sin esto, cerrar por cualquier vía llama a releaseRef y le saca
      // el estudio a quien está escribiendo del otro lado.
      skipReleaseOnClose: false,
      autoSaveStatus: null,
      // La metadata que el servidor estampó en el ÚLTIMO guardado de esta fila, o `null`
      // si todavía no se guardó nada en esta sesión de edición. Los tres estados son
      // distintos a propósito:
      //   null  → nadie escribió todavía: la versión buena es la del prop `charsData`
      //   {_v}  → el servidor confirmó ésta, y es más nueva que la del prop
      //   {}    → se escribió pero el servidor no dijo con qué versión quedó
      // El tercero es el que obliga a que esto sea un objeto y no un número: sabemos que
      // la del prop ya caducó, así que reenviarla sería un 409 garantizado en cada tecleo.
      // Sin la clave, en cambio, la escritura pasa por el camino tolerado.
      confirmedRowMetadata: null,
      // Las claves acuñadas para campos que todavía no existen como columna, indexadas por
      // el `id` estable del campo.
      //
      // Vive FUERA de `customFields` por la misma razón que `committedLabels` vive fuera de
      // `localFields` en `CustomFieldsManager`, y su comentario lo explica mejor que este:
      // el hijo tiene una copia profunda de la lista y la reemite por `v-model` en cada
      // tecla, así que cualquier cosa que el padre escriba DENTRO de un campo se pierde en
      // la próxima pulsación. Escribir la clave de vuelta en `customFields[index].key` es
      // exactamente eso, y por eso un solo campo dejaba una columna por auto-guardado
      // (cuatro, medidas en navegador el 2026-08-31).
      //
      // Por `id` y no por índice: `addField` inserta al principio con `unshift`, así que el
      // índice de un campo cambia en cuanto se agrega otro.
      mintedFieldKeys: {},
      // El conflicto de versión en curso, o `null`. Es un eje distinto del lock: acá la
      // persona SÍ tiene el lock, y el guardado se rechazó porque la fila cambió desde que
      // la leyó. Por eso no puede colgarse del canal de conflicto de locks — nombraría a un
      // dueño que no existe y le diría que perdió algo que todavía tiene.
      versionConflict: null,
      isReadOnly: false,
      lockedByUser: null,
      // Lo que explica el cartel de solo lectura: el motivo del latido si se perdió, o la
      // clave que dio el acquire al negarse. El cartel es el único aviso (sin toast).
      lockLostReason: null,
      lockDeniedKey: null,
      conflictData: null,
      conflictLockedBy: '',
      conflictRefId: '',
      conflictSource: 'live'
    }
  },
  computed: {
    readOnlyNoticeKey () {
      if (this.lockLostReason) return lockLostMessageKey(this.lockLostReason, this.lockedByUser)
      if (this.lockDeniedKey) return this.lockDeniedKey
      return this.lockedByUser ? 'lock.ref_locked_by' : 'lock.ref_locked_by_no_user'
    },
    modalTitle () {
      if (this.localReference) {
        const authorInfo = Commons.parseReference(this.localReference, true, false)
        return `${this.$t('camelot.step_three.modal.title', { reference_id: authorInfo })}`
      }
      return this.$t('camelot.step_three.modal.title')
    },
    /** Lo guardado contra lo que se intentó guardar. La regla es compartida con `crudTables`. */
    conflictComparison () {
      if (!this.versionConflict) return {}
      return conflictComparison(this.versionConflict.item, this.versionConflict.failedData)
    },
    hasInvalidCustomFields () {
      return this.customFields.some(f => !f.isCamelot && !f.locked && (!f.label || !f.label.trim()))
    }
  },
  created () {
    // Devuelve la promesa: `flush()` la propaga, y de eso depende que el guardado por
    // inactividad pueda esperar a que la escritura termine antes de soltar el lock.
    this.autoSaveDebounced = _debounce(function () { return this.performSave(false) }.bind(this), 1500)
  },
  mounted () {
    window.addEventListener('item-version-conflict', this.onVersionConflict)
    window.addEventListener('ref-lock-conflict', this.handleRefLockConflict)
    // The conflict listener only fires on a rejected save. This one fires the moment
    // the lock is gone, so the fields stop accepting input before that.
    window.addEventListener('ref-lock-lost', this.handleRefLockLost)
  },
  beforeDestroy () {
    window.removeEventListener('item-version-conflict', this.onVersionConflict)
    window.removeEventListener('ref-lock-conflict', this.handleRefLockConflict)
    window.removeEventListener('ref-lock-lost', this.handleRefLockLost)
  },
  watch: {
    reference: {
      immediate: true,
      handler (newVal) {
        // Otra fila, otra versión: la metadata absorbida es del estudio anterior y
        // aplicarla acá afirmaría una frescura que nadie midió sobre éste. Y las claves
        // acuñadas son de la sesión de edición del estudio anterior: arrastrarlas haría que
        // el campo nuevo de éste escriba bajo una columna creada para aquél.
        this.confirmedRowMetadata = null
        this.mintedFieldKeys = {}
        if (newVal) {
          this.localReference = { ...newVal }
          this.editForm = { ...newVal }
          this.initializeCustomFields(newVal)
        } else {
          this.resetModal()
        }
      }
    },
    customFields: {
      handler () {
        if (this.observer) {
          this.$nextTick(() => {
            this.initScrollSpy()
          })
        }
      }
    }
  },
  methods: {
    show () {
      this.$bvModal.show('modal-edit-reference')
    },
    hide () {
      this.$bvModal.hide('modal-edit-reference')
    },
    onModalShownAll () {
      this.initScrollSpy()
      this.onModalShown()
    },
    async onModalShown () {
      if (!this.localReference) return
      // Nueva sesión de edición: el conflicto que quedó esperando ya no aplica.
      this.pendingConflictRefId = ''
      await this.acquireStudyLock(this.localReference.id)
    },
    /**
     * Pide el lock del estudio al abrir y, si el cartel promete que se destraba solo, lo
     * vuelve a pedir hasta conseguirlo o cerrar (#428).
     */
    async acquireStudyLock (refId) {
      // Un reintento que se adelantó, o un estudio nuevo: el pendiente ya no corresponde.
      this.cancelDeniedLockRetry()
      const result = await LockService.acquireRef(this.$route.params.id, refId)
      // El modal se cerró (o pasó a otro estudio) mientras llegaba la respuesta. Con el
      // reintento la respuesta puede llegar mucho después de abrir: un lock concedido a
      // un editor que ya no está quedaría tomado hasta el TTL.
      if (!this.localReference || this.localReference.id !== refId) {
        if (result.success) LockService.releaseRef(refId)
        return
      }
      this.lockLostReason = null
      this.lockDeniedKey = null
      if (result.success) {
        this.isReadOnly = false
        this.lockedByUser = null
        // Sólo con el lock en la mano: sin él no hay nada que liberar y la cuenta
        // regresiva sería una amenaza vacía. No hace falta consultar un `canEdit` —
        // acá no existe como prop, y el permiso ya está resuelto en este resultado.
        if (LockService.isEnabled) this.startInactivityWatch()
      } else {
        // Sin toast: lo dice el cartel del editor (`readOnlyNoticeKey`) y se queda. Un
        // 403 no nombra a nadie: es el can_write propio el que cambió.
        // Estudio borrado: el modal lo cierra `referenceDeletedMixin`; el aviso es de
        // OfflineIndicator.
        this.isReadOnly = true
        this.lockedByUser = result.permissionDenied ? null : (result.lockedBy || null)
        if (result.reason !== REFERENCE_DELETED) {
          this.lockDeniedKey = lockDeniedNoticeKey(result)
          // Si el cartel promete que se destraba solo, que sea cierto (#428).
          if (!result.permissionDenied) {
            this.scheduleDeniedLockRetry(result.reason, () => this.acquireStudyLock(refId))
          }
        }
      }
    },
    referenceDeletedOpenStudy () {
      return (this.localReference && this.localReference.id) || null
    },
    closeForDeletedReference () {
      // Sin flush: lo pendiente no tiene adónde ir, el servidor lo rechazaría igual.
      this.isReadOnly = true
      this.hide()
      // `resetModal` es idempotente; acá va siempre, como en el cierre por inactividad.
      this.resetModal()
    },
    handleRefLockLost (event) {
      const detail = (event && event.detail) || {}
      const refId = this.localReference && this.localReference.id
      if (!detail.refId || detail.refId !== refId) return
      this.isReadOnly = true
      // The heartbeat's 409 carries no holder; the banner falls back to a neutral
      // wording rather than hiding itself.
      this.lockedByUser = detail.lockedBy || null
      this.lockLostReason = detail.reason || null
      // Sin lock no queda nada que soltar: el reloj perdió su razón de ser.
      this.stopInactivityWatch()
    },
    /**
     * Thirty minutes with nobody typing. Persist first, close second: the modal's
     * `@hidden` releases the lock, so a save fired after it would travel with no lock
     * behind it and come back 409. Same ordering as Criteria.flushAndRelease.
     */
    /** Publica que esta pestaña sigue con el estudio abierto, y desde cuándo. */
    onInactivityHeartbeat (lastActivityAt) {
      announcePresence(this.localReference && this.localReference.id, lastActivityAt)
    },
    async onInactivityExpired (lastActivityAt) {
      // Otra pestaña de la MISMA persona puede tener este estudio abierto y activo: el
      // backend refresca el lock cuando el user_id coincide, así que las dos creen
      // tenerlo, y /refs no expone con qué sesión distinguirlas. Liberarlo acá se lo
      // sacaría a quien está escribiendo, y guardar nuestra copia vieja pisaría lo suyo.
      const refId = this.localReference && this.localReference.id
      if (otherTabActiveOn(refId, lastActivityAt)) {
        this.skipReleaseOnClose = true
        this.stopInactivityWatch()
        this.hide()
        this.resetModal()
        return
      }
      try {
        // A lost lock has nothing to save — performSave would bail on isReadOnly anyway,
        // but saying it here is what makes the intent testable.
        //
        // Se ESPERA el guardado, y eso no es un detalle: este mecanismo existe para
        // persistir y después soltar el lock, en ese orden. Desde que el alta de columna
        // se fue a su propio endpoint el guardado tiene un `await` adentro, así que sin
        // este `await` el `hide()` y el `resetModal()` del `finally` corrían primero — el
        // PATCH del ítem salía después de liberar el lock, daba 409, y el texto se perdía.
        if (!this.isReadOnly && this.autoSaveDebounced) await this.autoSaveDebounced.flush()
      } finally {
        // A throwing flush must not keep the modal open holding the lock: that is the
        // worst possible ending for a mechanism whose only purpose is to release it.
        // Sin toast (#378): al volver la persona está de nuevo en el paso, y eso basta.
        this.hide()
        // Igual que en StepFour: el `@hidden` puede no llegar (depende de
        // `transitionend`, que no corre con la pestaña oculta) y ahí es donde vive el
        // releaseRef. `resetModal` es idempotente, así que llamarlo de más no molesta.
        this.resetModal()
      }
    },
    /** Recuerda a quién esperar un 409 que va a llegar después del cierre. */
    retainConflictTarget () {
      if (!this.isSaving) return
      this.pendingConflictRefId = (this.localReference && this.localReference.id) || ''
    },
    handleRefLockConflict (event) {
      const { refId, failedData, lockedBy, source } = event.detail
      const open = this.localReference && this.localReference.id
      const expected = refId === open || (refId && refId === this.pendingConflictRefId)
      if (!expected) return
      // The rescue modal below says it: OfflineIndicator's toast would repeat it (#413).
      event.detail.claimed = true
      // Consumido: un segundo conflicto sobre el mismo estudio ya no nos incumbe.
      this.pendingConflictRefId = ''
      this.conflictData = failedData
      this.conflictLockedBy = lockedBy
      this.conflictRefId = refId
      this.conflictSource = source || 'live'
      this.$nextTick(() => {
        if (this.$refs.conflictModal) this.$refs.conflictModal.show()
      })
    },
    clearConflict () {
      this.conflictData = null
      this.conflictLockedBy = ''
      this.conflictRefId = ''
      this.conflictSource = 'live'
    },
    resetModal () {
      clearPresence(this.localReference && this.localReference.id)
      this.stopInactivityWatch()
      this.cancelDeniedLockRetry()
      const suelta = !this.skipReleaseOnClose
      this.skipReleaseOnClose = false
      // Antes de perder localReference, que es contra lo que compara el guard.
      this.retainConflictTarget()
      if (suelta) LockService.releaseRef()
      this.destroyScrollSpy()
      if (this.autoSaveDebounced) this.autoSaveDebounced.cancel()
      this.editForm = {}
      this.customFields = []
      this.activeSection = null
      this.localReference = null
      this.confirmedRowMetadata = null
      this.mintedFieldKeys = {}
      this.versionConflict = null
      this.isSaving = false
      this.autoSaveStatus = null
      this.isReadOnly = false
      this.lockedByUser = null
      this.lockLostReason = null
      this.lockDeniedKey = null
      this.$emit('close')
    },
    initScrollSpy () {
      this.destroyScrollSpy()

      this.$nextTick(() => {
        // Usamos una zona de detección muy estrecha cerca del tope (20% del viewport)
        // Esto actúa como una "línea de disparo" más que como un área
        const options = {
          root: null,
          rootMargin: '-120px 0px -75% 0px',
          threshold: 0
        }

        // Mapa para rastrear qué elementos están cruzando la línea de activación
        const visibleSections = new Map()

        this.observer = new IntersectionObserver((entries) => {
          entries.forEach(entry => {
            if (entry.isIntersecting) {
              visibleSections.set(entry.target.id, entry.boundingClientRect.top)
            } else {
              visibleSections.delete(entry.target.id)
            }
          })

          if (visibleSections.size > 0) {
            // De los elementos que están en la zona activa, elegimos el que tenga el 'top' más pequeño
            // (el que esté más arriba)
            let topmostId = this.activeSection
            let minTop = Infinity

            visibleSections.forEach((top, id) => {
              if (top < minTop) {
                minTop = top
                topmostId = id
              }
            })

            if (this.activeSection !== topmostId) {
              this.activeSection = topmostId
            }
          }
        }, options)

        // Observar secciones
        const observeElements = () => {
          if (this.customFields) {
            this.customFields.forEach((_, index) => {
              const el = document.getElementById('custom-field-' + index)
              if (el) this.observer.observe(el)
            })
          }
        }

        observeElements()
      })
    },
    destroyScrollSpy () {
      if (this.observer) {
        this.observer.disconnect()
        this.observer = null
      }
    },
    initializeCustomFields (itemValues = null) {
      if (!this.charsData || !Array.isArray(this.charsData.fields)) {
        this.customFields = []
        return
      }

      const parsedFields = []

      this.charsData.fields.forEach(field => {
        // Skip system fields
        if (['authors', 'ref_id', 'actions', 'edit'].includes(field.key)) return
        // Skip comments as they are bundled with extractedData
        if (field.key.endsWith('_comments')) return

        const isCamelot = field.key.endsWith('_extractedData')

        const customFieldObj = {
          label: field.label || '',
          value: (itemValues && itemValues[field.key]) || '',
          key: field.key,
          locked: isCamelot,
          isCamelot: isCamelot,
          hasComments: false,
          commentsValue: '',
          commentsKey: '',
          categoryLabel: '',
          extractedDataLabel: '',
          commentsLabel: ''
        }

        if (isCamelot) {
          const commentsKey = field.key.replace('_extractedData', '_comments')
          customFieldObj.hasComments = true
          customFieldObj.commentsKey = commentsKey
          customFieldObj.commentsValue = (itemValues && itemValues[commentsKey]) || ''

          let categoryLabel = field.label
          let extractedDataLabel = this.$t('camelot.step_three.modal.extracted_data_label')
          let commentsLabel = this.$t('camelot.step_three.concerns_label') || 'Comments'

          if (this.camelot && this.camelot.categories) {
            const categoryMatch = this.camelot.categories.find(c => c.options && c.options.some(o => o.key === field.key))
            if (categoryMatch) {
              categoryLabel = categoryMatch.label
              const extOpt = categoryMatch.options.find(o => o.key === field.key)
              if (extOpt) extractedDataLabel = extOpt.label

              const concOpt = categoryMatch.options.find(o => o.key === commentsKey)
              if (concOpt) commentsLabel = concOpt.label
            }
          }

          customFieldObj.categoryLabel = categoryLabel
          customFieldObj.extractedDataLabel = extractedDataLabel
          customFieldObj.commentsLabel = commentsLabel
        }

        parsedFields.push(customFieldObj)
      })

      // Add any undefined custom fields that might only exist on the item
      if (itemValues) {
        Object.keys(itemValues).forEach(key => {
          if (isCustomField(key) && !parsedFields.find(cf => cf.key === key)) {
            parsedFields.push({
              label: key,
              value: itemValues[key] || '',
              key: key,
              locked: false,
              isCamelot: false,
              hasComments: false
            })
          }
        })
      }

      this.customFields = parsedFields
    },
    scrollToSection (id) {
      const element = document.getElementById(id)
      if (element) {
        element.scrollIntoView({ behavior: 'smooth', block: 'start' })
        if (id.includes('custom-field-')) {
          element.classList.add('highlight-new-field')
          setTimeout(() => {
            element.classList.remove('highlight-new-field')
          }, 2000)
        }
      }
    },
    onFieldChanged () {
      this.autoSaveDebounced()
    },
    handleModalOk (bvModalEvent) {
      if (bvModalEvent) bvModalEvent.preventDefault()
      if (this.autoSaveDebounced) this.autoSaveDebounced.cancel()
      this.performSave(true)
    },
    /**
     * Crea las columnas nuevas por su propio endpoint y sólo entonces manda la fila.
     *
     * El alta viajaba dentro del PATCH del ítem, en `fields`. Backend va a ignorar ese
     * campo ahí (warning primero, 400 después), y el día que lo despliegue este camino
     * dejaría de crear columnas EN SILENCIO: el ítem entra, `fields` se descarta, y el
     * valor queda bajo una clave que no está en `fields`, invisible en la tabla.
     *
     * Primero las columnas y después la fila, no al revés: al revés el ítem quedaría un
     * instante con un valor bajo una columna inexistente y cualquier lector concurrente lo
     * vería vacío.
     *
     * Si algo del alta se rechaza, ABORTA TODO — no manda la fila. Antes de partir el
     * request esto no podía pasar (o entraba todo o nada) y esa es la semántica que se
     * conserva. No cuesta trabajo: el texto sigue en el formulario y el modal queda
     * abierto, así que el costo es un reintento. Y `addColumn` es idempotente —clave del
     * cliente, PATCH-upsert— así que si el alta falló a mitad de camino, reintentar no
     * duplica lo que ya se creó.
     */
    async patchItemAfterColumns (item, generatedKeys, wantedOrder = []) {
      const nuevas = Object.entries(generatedKeys)

      // Las columnas son del documento: el orden de esta lista es el de toda la tabla,
      // igual que en «Add or edit columns». Dos cosas lo cambian acá: «Move», y el alta,
      // que el modal muestra arriba pero el servidor agrega al final (`$push`, detrás de las
      // 24 claves CAMELOT). Se manda sólo si difiere del guardado — este modal guarda por
      // tecleo, y sin esa comparación cada pulsación tomaría el lock del documento.
      const storedFields = this.charsData.fields || []
      const order = persistableOrder(wantedOrder, storedFields, Object.values(generatedKeys))
      const reordenar = order.length > 0 && !isStoredOrder(order, storedFields)

      if (nuevas.length || reordenar) {
        // El lock se toma sólo si hay algo que crear, y se suelta enseguida. Sostenerlo
        // mientras alguien tiene un estudio abierto —que puede ser un rato largo—
        // bloquearía a cualquiera que quisiera renombrar una columna, y la unidad de este
        // lock es el documento justamente para no acoplar esas dos cosas.
        const lockKey = fieldsLockKey(this.charsData.id)
        const lock = await LockService.acquireRef(this.$route.params.id, lockKey)

        if (!lock || !lock.success) {
          // El cartel lo ponemos acá porque somos los únicos que sabemos qué se intentaba
          // hacer. Y nombra a quien tiene las columnas en vez de decir «intente
          // nuevamente», que es un consejo falso mientras el lock sea de otra persona.
          this.$notify.warning(
            lock && lock.lockedBy
              ? this.$t('camelot.step_three.columns_modal.locked_by', { name: lock.lockedBy })
              : this.$t('notifications.error')
          )
          const error = new Error('columns lock not acquired')
          error.announced = true
          throw error
        }

        try {
          for (const [index, key] of nuevas) {
            const field = this.customFields[index]
            await columnService.addColumn(
              'isoqf_characteristics', this.charsData.id, (field && field.label) || '', key
            )
          }
          if (reordenar) await this.reorderColumnsSoftly(order)
        } finally {
          // En el `finally` a propósito: un alta rechazada aborta el guardado, pero dejar
          // el lock del documento colgado castigaría a todos los demás por ese rechazo.
          await LockService.releaseRef(lockKey)
        }
      }

      return Api.patch(`/isoqf_characteristics/${this.charsData.id}/item/${item.ref_id}`, item)
    },
    /**
     * Un reorden rechazado NO aborta el guardado, al revés que el alta. Sin la columna el
     * valor quedaría bajo una clave invisible; sin el orden, la columna sólo queda en otro
     * lugar. Perder el texto del estudio por eso sería cambiar lo importante por lo
     * accesorio — pero el fallo se avisa.
     */
    async reorderColumnsSoftly (order) {
      try {
        await columnService.reorderColumns('isoqf_characteristics', this.charsData.id, order)
      } catch (error) {
        const key = writeErrorMessageKey(error, 'camelot.step_three.columns_modal.error_update')
        if (key) this.$notify.warning(this.$t(key))
      }
    },
    /**
     * El servidor rechazó el guardado porque la fila cambió desde que se leyó.
     *
     * `Api.js` ya emitía este evento con todo lo necesario; hasta ahora sólo lo escuchaba
     * `crudTables`, así que acá el 409 no producía NADA en pantalla: el `.catch` ponía
     * `autoSaveStatus = 'error'`, un estado que este template no renderiza en ninguna rama.
     * La persona seguía escribiendo sobre algo que ya no se guardaba. Medido en navegador
     * el 2026-08-31.
     *
     * Se apaga el auto-guardado, y no por prolijidad: cada tecla volvería a mandar la misma
     * versión vieja: un 409 por pulsación, y ninguno puede salir bien hasta recargar.
     *
     * El evento es de `window` y llega a todos los editores abiertos, así que el filtro por
     * estudio no es opcional: sin él, el conflicto de uno bloquearía a los otros.
     */
    /**
     * El nombre de la columna tal como la persona la ve.
     *
     * La comparación viene indexada por la clave interna (`column_1aeaea2d…`), que no le
     * dice nada a nadie. Si la columna ya no está en `fields` —la otra persona pudo
     * borrarla en el mismo movimiento— se muestra la clave, que es fea pero cierta.
     */
    labelForKey (key) {
      const field = (this.charsData.fields || []).find(f => f && f.key === key)
      return (field && field.label) || key
    },
    onVersionConflict (event) {
      const detail = (event && event.detail) || {}
      const refId = this.localReference && this.localReference.id
      if (!refId || detail.refId !== refId) return
      if (this.autoSaveDebounced) this.autoSaveDebounced.cancel()
      this.autoSaveStatus = null
      this.isReadOnly = true
      this.versionConflict = {
        item: detail.item || {},
        failedData: detail.failedData || {},
        currentVersion: detail.currentVersion
      }
    },
    /**
     * Trae la fila al día y devuelve el editor a un estado escribible.
     *
     * El editor no puede recargarse solo: `charsData` es un prop y la fila fresca la tiene
     * el padre, que es quien habla con el servidor. También se limpia la versión absorbida:
     * la que teníamos es la que el servidor acaba de rechazar.
     */
    reloadAfterVersionConflict () {
      this.versionConflict = null
      this.isReadOnly = false
      this.confirmedRowMetadata = null
      this.$emit('reload-chars-data')
    },
    /**
     * Se queda con la versión que el servidor acaba de estampar en esta fila.
     *
     * Sin esto el contador sale del prop `charsData`, que tarda una vuelta entera en
     * volver: emitimos `saved`, `StepThree.handleReferenceSaved` reemplaza `charsData`, y
     * recién ahí el prop baja con la versión nueva. Con auto-guardado por tecleo el segundo
     * guardado no espera esa vuelta, y saldría con el contador viejo: 409 sobre la edición
     * de la propia persona, que es el peor de los 409 porque no hay nadie con quien
     * coordinar. Mismo problema y misma solución que `crudTables.absorbItemVersion`.
     *
     * Se copia SÓLO la metadata, nunca los valores: lo que la persona está escribiendo en
     * este momento no puede ser pisado por la respuesta de su propio guardado anterior.
     *
     * Que el resultado sea `{}` cuando el cuerpo no trae la fila es deliberado y no un
     * fallo: significa «se escribió, pero no sabemos con qué versión quedó». Volver a
     * `charsData` ahí sería peor que no mandar nada — esa versión ya caducó con esta misma
     * escritura, y reenviarla daría 409 en cada tecleo sin más salida que recargar.
     */
    absorbRowVersion (response, refId) {
      const items = (response && response.data && response.data.items) || []
      const saved = items.find(row => row && row.ref_id === refId)
      this.confirmedRowMetadata = copyItemMetadata({}, saved)
    },
    async performSave (closeAfter) {
      if (this.isSaving || this.isReadOnly) return
      this.isSaving = true
      if (!closeAfter) this.autoSaveStatus = 'saving'

      // El ítem se arma desde cero —`ref_id`, `authors` y las celdas del formulario—, así
      // que hay que traerle el `_v` de la fila que el documento ya tiene. Es el gemelo de
      // `fields` y por el motivo contrario: `fields` no debía viajar en este PATCH y
      // viajaba, el `_v` debía viajar y no viajaba. Sin él el servidor acepta la escritura
      // por compatibilidad y deja de comprobar la frescura — sin 409 y sin cartel, que es
      // el único caso en que dos personas sobre el mismo estudio se pisan sin enterarse.
      //
      // Para un estudio sin fila (`find` devuelve `undefined`) no hay contador y
      // `copyItemMetadata` omite la clave: el endpoint por ítem es un upsert, y un 0 de
      // relleno afirmaría una frescura que nadie midió.
      //
      // A partir del segundo guardado la fuente ya no es el prop sino lo que el servidor
      // confirmó (ver `confirmedRowMetadata`): el prop tarda una vuelta entera en volver
      // —emitimos `saved`, el padre reemplaza `charsData`, el prop baja— y con el
      // auto-guardado por tecleo esa vuelta no llega a tiempo.
      const refId = this.localReference.id || ''
      const versionSource = this.confirmedRowMetadata ||
        (this.charsData.items || []).find(row => row && row.ref_id === refId)
      const item = copyItemMetadata({
        ref_id: refId,
        authors: Commons.parseReference(this.localReference, true, false)
      }, versionSource)

      const newFieldsArray = []
      const generatedKeys = {}

      const systemFields = (this.charsData.fields || []).filter(field =>
        ['authors', 'ref_id', 'actions', 'edit'].includes(field.key)
      )

      this.customFields.forEach((field, index) => {
        if (field.label && field.label.trim() !== '') {
          // El registro se consulta ANTES de acuñar: si este campo ya tiene una clave de un
          // guardado anterior, la columna ya existe y volver a acuñar crearía otra.
          let fieldKey = field.key || this.mintedFieldKeys[field.id]
          if (!field.locked && (!fieldKey || !fieldKey.startsWith('column_'))) {
            fieldKey = newCustomFieldKey()
            generatedKeys[index] = fieldKey
            if (field.id) this.mintedFieldKeys[field.id] = fieldKey
          }

          item[fieldKey] = field.value || ''
          newFieldsArray.push({ key: fieldKey, label: field.label })

          if (field.hasComments) {
            item[field.commentsKey] = field.commentsValue || ''
            const existingCommentsField = this.charsData.fields.find(f => f.key === field.commentsKey)
            if (existingCommentsField) {
              newFieldsArray.push(existingCommentsField)
            } else {
              newFieldsArray.push({ key: field.commentsKey, label: this.$t('camelot.step_three.concerns_label') || 'Comments' })
            }
          }
        }
      })

      const customFieldsArray = [...systemFields, ...newFieldsArray]
      const serverFields = this.charsData.fields || []
      const customKeys = new Set(customFieldsArray.map(f => f.key))
      const mergedFields = [
        ...customFieldsArray,
        ...serverFields.filter(sf => !customKeys.has(sf.key))
      ]

      // `fields` ya NO viaja en el PATCH del ítem. Antes sí, y no era un colado: era el
      // camino de creación de columnas de este modal. El endpoint por ítem va a empezar a
      // ignorar ese campo (warning primero, 400 después), así que el día que eso se
      // despliegue el valor quedaría guardado bajo una clave que no está en `fields` —
      // invisible en la tabla, y sin error. El alta se fue a su propio endpoint.
      //
      // `mergedFields` sigue siendo el contenido de la rama POST, que manda el documento
      // completo: ahí `fields` no es un colado sino el cuerpo.
      // `charsData.id` en blanco no significa sólo "no existe": también que el GET falló o
      // que todavía no llegó. Crear en esos casos deja al proyecto con dos documentos, y
      // las lecturas —que toman `data[0]`— caen en cualquiera. Misma regla que el Paso 4,
      // en el mismo lugar: `resolveTableDoc`.
      const destino = await resolveTableDoc({
        knownId: this.charsData.id,
        collection: '/isoqf_characteristics',
        organization: this.$route.params.org_id || '',
        projectId: this.$route.params.id || ''
      })
      if (destino.failed) {
        this.isSaving = false
        this.autoSaveStatus = null
        this.$notify.error(this.$t('notifications.save_error'))
        return
      }
      if (destino.id && !this.charsData.id) this.$set(this.charsData, 'id', destino.id)

      const apiCall = destino.id
        ? this.patchItemAfterColumns(item, generatedKeys, newFieldsArray.map(field => field.key))
        : Api.post('/isoqf_characteristics/', {
          organization: this.$route.params.org_id || '',
          project_id: this.$route.params.id || '',
          items: [item],
          // Sin `withoutVirtualMark` se persistiría la marca de cliente de las claves
          // CAMELOT repuestas, y al releer el documento esas columnas quedarían fuera de
          // todo reorden: guardadas, pero marcadas como si no lo estuvieran.
          fields: withoutVirtualMark(mergedFields)
        })

      return apiCall
        .then(response => {
          this.isSaving = false

          this.absorbRowVersion(response, item.ref_id)

          Object.entries(generatedKeys).forEach(([index, key]) => {
            if (this.customFields[index]) {
              this.customFields[index].key = key
            }
          })

          const savedData = {
            ...this.charsData,
            ...response.data,
            id: response.data.id || this.charsData.id,
            _id: response.data._id || this.charsData._id
          }

          const oldFieldKeys = this.charsData.fields ? this.charsData.fields.map(f => f.key) : []
          const newKeys = customFieldsArray
            .filter(f =>
              f.key !== 'authors' &&
              f.key !== 'ref_id' &&
              f.key !== 'actions' &&
              !oldFieldKeys.includes(f.key)
            )
            .map(f => f.key)

          if (newKeys.length > 0) {
            this.$emit('update:visibleColumnKeys', [...this.visibleColumnKeys, ...newKeys])
          }

          this.$emit('saved', savedData)

          // Encolado sin conexión: todavía no se guardó (lo cuenta la barra offline).
          const queued = wasOnlyQueued(response)
          if (closeAfter) {
            if (!queued) this.$notify.success(this.$t('notifications.saved'))
            this.hide()
          } else if (!queued) {
            this.autoSaveStatus = 'saved'
            setTimeout(() => { this.autoSaveStatus = null }, 2000)
          } else {
            this.autoSaveStatus = null
          }
        })
        .catch(error => {
          this.isSaving = false
          console.error('Error saving reference characteristics:', error)
          // The lock channel already explained this one. 'error' on the auto-save
          // indicator would be just as misleading as the toast: nothing to retry.
          // `announced` cubre el mismo caso un paso antes: el acquire del lock de columnas
          // no llega a mandar request, así que no tiene ni status ni URL que
          // `isLockRejection` pueda leer, y el cartel ya lo puso quien lo rechazó.
          // `isVersionRejection` va junto a los otros dos y por el mismo motivo: el
          // conflicto de versión tiene su propio cartel, con el texto de la otra persona al
          // lado del propio. «No se pudo guardar, intente nuevamente» encima de eso diría
          // dos cosas distintas del mismo evento, y la segunda es un consejo falso:
          // reintentar manda otra vez la misma versión vieja.
          // `writeErrorMessageKey` suma el resto de lo que ya avisó otro canal: el 403
          // (`permission-denied`), el estudio borrado (`reference-deleted`), sin conexión.
          const key = (error.announced || isVersionRejection(error))
            ? null
            : writeErrorMessageKey(error, 'notifications.save_error')
          if (!key) {
            this.autoSaveStatus = null
            return
          }
          if (closeAfter) {
            this.$notify.error(this.$t(key))
          } else {
            this.autoSaveStatus = 'error'
          }
        })
    }
  }
}
</script>

<style scoped>
.sticky-menu {
  position: sticky;
  top: 10px;
  background-color: #f8f9fa;
  border-radius: 4px;
  border: 1px solid #dee2e6;
  max-height: calc(100vh - 200px);
  overflow-y: auto;
}

.menu-section-title {
  font-weight: 600;
  font-size: 0.9rem;
  color: #6c757d;
}

.menu-item {
  padding: 5px 10px;
  margin: 2px 0;
  border-radius: 3px;
  cursor: pointer;
  font-size: 0.85rem;
}

.menu-item:hover {
  background-color: #e9ecef;
  color: #007bff;
}

.active-menu-item {
  font-weight: bold;
  color: #007bff;
  background-color: #e9ecef;
}

.menu-sidebar {
  max-height: 100%;
}

@keyframes highlightBackground {
  0% {
    background-color: rgba(40, 167, 69, 0.2);
  }

  50% {
    background-color: rgba(40, 167, 69, 0.1);
  }

  100% {
    background-color: transparent;
  }
}

.highlight-new-field {
  animation: highlightBackground 2s ease-out;
}

.active-menu-item {
  font-weight: bold;
  color: #007bff;
  background-color: #e9ecef;
}

.menu-sidebar {
  max-height: 100%;
}

@keyframes highlightBackground {
  0% {
    background-color: rgba(40, 167, 69, 0.2);
  }

  50% {
    background-color: rgba(40, 167, 69, 0.1);
  }

  100% {
    background-color: transparent;
  }
}

.highlight-new-field {
  animation: highlightBackground 2s ease-out;
}

html[data-theme="dark"] .sticky-menu {
  background-color: #2a2a2a;
  border-color: #444;
  color: #e0e0e0;
}

html[data-theme="dark"] .menu-section-title {
  color: #aaa;
}

html[data-theme="dark"] .menu-item:hover {
  background-color: #3a3a3a;
  color: #90b8d8;
}

html[data-theme="dark"] .active-menu-item {
  background-color: #2d3d50;
  color: #90b8d8;
}
</style>
