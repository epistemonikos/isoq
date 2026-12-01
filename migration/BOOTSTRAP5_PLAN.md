# Plan de migración: Bootstrap-Vue 2.23 (BS4) → Bootstrap 5 nativo

Estado: **plan, sin código migrado**. Medido sobre `develop` @ `d7636bfe` el 2026-12-01.
Alcance: sacar `bootstrap-vue` y pasar de Bootstrap 4.6.2 a Bootstrap 5.3.x **manteniendo Vue 2.7
(Options API)**, Vuex 3, Vue Router 3, Webpack 4 y Node 14. Nada de esto cambia el contrato con el
backend.

Los conteos salen de grep/scripts sobre `src/` y `tests/unit/` (los comandos están en el Anexo A,
para volver a medir antes de empezar cada fase).

---

## 1. Inventario medido

### 1.1 Volumen

| Qué | Cantidad |
|---|---|
| Archivos `.vue` en `src/` | 94 |
| Archivos de `src/` que usan algo de BSV (`<b-*>`, `v-b-*`, `$bv*`) | 94 (todos, contando `.js`) |
| Plugins BSV registrados a mano en `src/main.js:16-48, 82-112` | 31 |
| Specs (`tests/unit/**/*.spec.js`) | 386 |
| Specs que importan `bootstrap-vue` | 151 (148 hacen `localVue.use(BootstrapVue)`) |

### 1.2 Componentes `<b-*>` (ocurrencias / archivos)

Ordenados por peso en la migración, no por cantidad.

**Con comportamiento (los delicados)**

| Componente | Ocurr. | Arch. | Archivos / notas |
|---|---:|---:|---|
| `b-modal` | 53 | 32 | ver §1.3 |
| `b-table` | 34 | 26 (23 `.vue`) | `crudTables`, `ViewTable`, `editListEvidenceProfile` (3), `evidenceProfileForm` (3), `ShareProjectModal` (2), `editListExtractedData`, `editListCharsOfStudies`, `editListMethAssessments`, `StepThree`, `CamelotStepFourTable`, `AssessmentTable`, `CamelotAssessmentSummaryTable`, previews CAMELOT (2), `displayTableData` ×2, `UploadReferences`, `viewOrganization`, `viewProject`, `Browse`, `AdminUsersTab`, `AdminAuditTab`, `UserProjectsModal`. Las 3 menciones en `.js` (`columnService`, `tableColumns`, `tableSearchViewMixin`) son comentarios. |
| `b-table-simple` + `b-thead/b-tbody/b-tr/b-th/b-td` | 4+2+4+13+20+30 | 3-5 | Puramente presentacional: pasa a `<table>` nativo. |
| `b-tabs` / `b-tab` | 12 / 29 | 9 / 8 | `viewProject.vue:50` (**`lazy`**, pasos 1-4), `StepFour.vue:92` (**`@activate-tab` cancelable**), `evidenceProfileForm` (4), `Criteria`, `PrivacyAndTerms`, `AdminPanel` (`lazy` por pestaña), `previewContentSoQf`, `UploadReferences`, `ShareProjectModal`. |
| `b-dropdown` (+`-item`, `-divider`, `-form`) | 9 (+31, 3, 2) | 7 | `ViewTable` (3), `actionButtons`, `viewOrganization`, `AdminUsersTab` (`boundary="window"`), `CamelotStepFourHeader`, `TableColumnFilter` y `CamelotAssessmentSummaryTable` (estas dos con `MODAL_SAFE_DROPDOWN`, opciones de **Popper v1**). |
| `b-sidebar` | 4 | 4 | `StepFour`, `CamelotStepFourHeader`, `CamelotAssessmentSummaryTable`, `CustomFieldsManager`. Se abren con `v-b-toggle`. |
| `b-collapse` | 2 | 2 | `Menu.vue` (navbar), `viewProject.vue` (info del proyecto, `v-b-toggle.info-project`). Además `StepFour.vue:1705` emite `bv::toggle::collapse` por `$root`. |
| `b-tooltip` (componente) | 4 | 2 | `StepFour.vue:198,222,241`, `CamelotAssessmentCard.vue:7` (por `target` id). |
| `b-pagination` | 5 | 5 | `crudTables`, `Browse`, `viewOrganization`, `AdminUsersTab`, `AdminAuditTab`. |
| `b-form-file` | 2 | 2 | `UploadReferences.vue:34`, `crudTables.vue:289` (ambos `plain`). |
| `b-navbar*`, `b-nav*` | 1+1+1+1 / 3+22+2 | 1 / 5 | `Menu.vue` y navegación. |

**Formularios** (v-model en ≥ 56 controles; `:state=` en 53 lugares)

| Componente | Ocurr. | Arch. |
|---|---:|---:|
| `b-form-group` | 77 | 23 |
| `b-form-input` (+`b-input`) | 46 (+2) | 20 |
| `b-form-textarea` (6 con `max-rows`: autoalto) | 34 | 15 |
| `b-form-radio` / `-group` | 23 / 9 | 3 / 4 |
| `b-form-checkbox` / `-group` | 21 / 1 | 14 / 1 |
| `b-form-select` (+`b-select`, `-option`) | 16 (+4, 2) | 11 |
| `b-form-invalid-feedback` / `b-form-text` / `b-form` | 16 / 3 / 7 | 6 / 1 / 7 |
| `b-input-group` / `-append` | 5 / 5 | 4 / 4 |

**Presentacionales** (reemplazo directo por marcado nativo)

| Componente | Ocurr. | Arch. |
|---|---:|---:|
| `b-button` (56 con `block`/`pill`/`left`/`right`, props que en BS5 son clases distintas) | 189 | 49 |
| `b-col` / `b-row` / `b-container` | 155 / 88 / 52 | 31 / 31 / 25 |
| `b-alert` (94 `show` fijo, 2 `:show`, 6 `dismissible`) | 106 | 44 |
| `b-spinner` | 53 | 34 |
| `b-link` | 38 | 16 |
| `b-card` / `b-card-text` | 30 / 4 | 15 / 4 |
| `b-badge`, `b-img`, `b-embed`, `b-progress`, `b-list-group(-item)` | 8, 4, 1, 1, 1+1 | — |

### 1.3 `b-modal`: eventos, props y API programática

- **Eventos en las 53 etiquetas**: `@hidden` 32, `@ok` 22, `@cancel` 11, `@ok.prevent` 10, `@show` 10,
  `@hide` 3, `@shown` 1.
- **Props usados**: `id` 43, `title` 43, `ref` 39, `ok-title` 36, `ok-variant` 27, `cancel-variant` 24,
  `size` 21, `ok-disabled` 21, `no-close-on-backdrop` 13, `no-close-on-esc` 13, `scrollable` 9,
  `ok-only` 7, `hide-footer` 6, `cancel-title` 5, `hide-header-close` 3, `dialog-class` 3,
  `centered` 2, `return-focus` 2, `visible` 1, `busy` 1, `cancel-disabled` 1, `header-bg-variant` 1,
  `header-class`/`body-class`/`footer-class` 1. Slots: `modal-title` 9, `modal-footer` 7.
- **Handlers que miran el `BvModalEvent`**:
  - `editListExtractedData.vue:325-332` `confirmRowWrite`: `preventDefault()`, espera el PATCH y
    `$bvModal.hide(modalId)` sólo si salió bien (#404).
  - `editListExtractedData.vue:429-431` y `crudTables.vue:1173-1175` `on…Hide`: leen
    `bvEvent.defaultPrevented` para armar `closingInFlight` (guarda del doble clic con lock colgado).
  - `StepFour.vue:1079-1093` `onAssessmentModalHide`: filtra por **`bvEvt.trigger === 'headerclose'`**;
    los cierres programáticos (inactividad, lock perdido) deben pasar sin freno para soltar locks.
  - `StepFour.vue:1047-1065` `onActivateTab`: `preventDefault()` sobre el evento de `b-tabs`.
  - `@ok`/`@ok.prevent` con `preventDefault` en `evidenceProfileForm.vue:1330`, `editListEvidenceProfile.vue:873`,
    `ViewTable.vue:1119`, `viewProject.vue:1016,1177`, `EditReferenceModal.vue:616`, `PublishModal.vue:206`,
    los modales de organización y los 8 de administración.
- **`@show` síncrono** (los props llegan un tick tarde): `evidenceProfileForm.vue:7` + `:1054`
  (`onModalShow`) y el comentario de `:1535`; `ViewTable.vue` `noteModalShown(...)`;
  `viewProject.vue` `onSortModalShow`, `onCategoriesModalShow`, `onProjectEditorOpen`.
- **Programático**: `$bvModal.hide` 23, `$bvModal.show` 14, `$bvModal.msgBoxConfirm` 5
  (`crudTables.vue:985,1558,1749`, `ManageColumnsButton.vue:209`, `utils/project.js:44` = aviso de
  Megan), en 12 archivos; además 81 llamadas `this.$refs[…].show()/hide()`.
- **Semántica de BSV que hoy se usa sin nombrarla** (leída en
  `node_modules/bootstrap-vue/src/components/modal/modal.js`):
  1. Render **perezoso y teletransportado**: sin `static`, el contenido no existe mientras el modal
     está cerrado (`render`: `isHidden ? h() : h(BVTransporter, …)`, l.1016-1019). Los hijos se
     crean al abrir y se destruyen tras `hidden`.
  2. `show()` con el modal abierto o abriéndose es no-op (no emite `show`); durante un cierre,
     espera al `hidden` y reabre (l.423-436).
  3. `ok`/`cancel`/`headerclose` emiten **el mismo objeto** que el `hide` que sigue (l.461-472).
  4. `trigger` del `hide`: `'ok' | 'cancel' | 'headerclose' | 'esc' | 'backdrop' | 'event'`
     (`$bvModal.hide(id)`) `| null` (`ref.hide()`) `| 'toggle'`. Sólo `'FORCE'` no es cancelable.
  5. `hidden` llega tras la transición + `$nextTick`, sin `trigger` (l.585-592). Un `hide`
     cancelado no tiene `hidden`.
  6. Destruir el componente con el modal abierto **no emite `hidden`** (l.379-388).
  7. Apilamiento: `modalManager` sube el `z-index` de cada modal abierto encima de otro.
- **Default en inglés**: BSV pone «OK»/«Cancel» si falta `ok-title`/`cancel-title`, y no hay
  configuración global (`main.js` no pasa `BVConfig`). **26 de los 53 modales** muestran ese texto
  sin traducir (p. ej. los 8 de `admin/modals`, `editListEvidenceProfile.vue:567,616,630`,
  `editListExtractedData.vue:142`, `evidenceProfileForm.vue:3`, `ViewTable.vue:205,244,270,310,316`,
  `crudTables.vue:106,185,245`, `viewProject.vue:265,361`, `ProjectFormModal`, `RemoveProjectModal`,
  `LeaveProjectModal`). Viola la regla 3 hoy mismo.
- **Hallazgo lateral**: `crudTables.vue:267` tiene `id="\`import-table-${this.type}\`"` **sin `:`**:
  el id es el string literal con backticks. Hoy no rompe (se abre por `ref`), pero dos `crudTables`
  en la misma pantalla comparten id. Un registro por id (§2.3) lo convertiría en bug: corregirlo en la Fase 1a.

### 1.4 Directivas y servicios

| Qué | Cantidad | Archivos |
|---|---:|---|
| `v-b-tooltip` (101 `.hover`) | 103 | 22: `editListEvidenceProfile` 25, `evidenceProfileForm` 23, `ViewTable` 11, `editList` 5, `CamelotStepFourTable` 4, `UploadReferences` 4, `crudTables` 4, `StepThree` 3, `editListCharsOfStudies` 3, `editListMethAssessments` 3, `viewOrganization` 3, y 11 archivos con 1-2 |
| `v-b-modal` | 8 | `videoHelp` 6, `editListEvidenceProfile`, `crudTables` |
| `v-b-toggle` | 6 | `StepFour`, `CamelotStepFourHeader`, `CamelotAssessmentSummaryTable` (2), `viewProject`, `previewContentSoQf` |
| `$bvToast.toast` | 20 | 8: `OfflineIndicator` 5, `editList` 3, `viewProject` 3, `previewContentWorksheet` 3, `plugins/notify.js` 3, `crudTables`, `ManageColumnsButton`, `previewContentSoQf` |
| `$notify.*` (envuelve `$bvToast`) | 64 | `plugins/notify.js` es el único punto: toaster `b-toaster-bottom-right` |
| `$root.$emit('bv::…')` | 1 | `StepFour.vue:1705` |

### 1.5 Clases de BS4 que cambian en BS5

Contadas sólo dentro de `class="…"`, `*-class="…"` y strings `'…'` (no texto libre):

| BS4 → BS5 | Ocurr. | Arch. |
|---|---:|---:|
| `ml-*`/`mr-*` → `ms-*`/`me-*` | 146 | 43 |
| `font-weight-*` → `fw-*` | 114 | 27 |
| `border-left/right` → `border-start/end` | 20 | 4 (`CamelotStepFourTable`, `StepFour`, `CamelotAssessmentSummaryTable`, `CamelotAssessmentsTablePreview`) |
| `text-left/right` → `text-start/end` | 13 | 9 |
| `font-italic` → `fst-italic` | 8 | 6 |
| `custom-control*`/`custom-select` → `form-check*`/`form-select` | 6 | 2 (`CustomFieldsManager`, `EditReferenceModal`) |
| `float-left/right` → `float-start/end` | 5 | 4 |
| `pl-*`/`pr-*` → `ps-*`/`pe-*` | 4 | 2 |
| `close` → `btn-close` | 2 | 2 (`EditReferenceModal`, `viewProject`) |
| `form-row`, `btn-block`, `no-gutters`, `sr-only`, `badge-*`, `data-toggle/target/dismiss`, `media`, `jumbotron`, `embed-responsive`, `dropdown-menu-right` | 0 | — |

Lo que BSV genera por dentro y también cambia: `form-group` (77 `b-form-group`; BS5 no tiene la
clase), `custom-control` de los 44 checkbox/radio, `custom-select`, `input-group-append` (5),
`badge-*` de `b-badge`, `close` del header del modal, `btn-block` de los 56 `b-button block…`.

En estilos (`<style>` y `main.scss`): `.custom-control-label` 19 y `.custom-control-input` 11
(`main.scss`, `AssessmentForm.vue`, `editListEvidenceProfile.vue`, `ViewTable.vue`),
`.custom-select` 1, `.close` 3, `.b-table*` 9 (`b-table-sticky-column`, `b-table-striped`),
`.b-sidebar-outer` 1 (`StepFour.vue`), `.modal-*` 20 (la mayoría siguen existiendo en BS5).

### 1.6 SCSS, tema oscuro, jQuery y Popper

- `src/assets/styles/main.scss` (867 líneas, lo importa `App.vue:89`): l.1-38 importa BS4 por
  partes (incluye `custom-forms`, que no existe en BS5); l.41 `@import 'bootstrap-vue/src/index.scss'`;
  l.45+ variables propias como CSS custom properties (`--blue-primary`, `--modal-header-bg`, …).
- `build/utils.js:60-80`: `sass` 1.97.3 (dart) + `sass-loader` 10.5.2, `quietDeps: true`,
  `additionalData` con `@use "sass:math"/"sass:color"/"sass:map"`. Ya es dart-sass moderno: BS5 compila.
- **Tema oscuro**: `main.scss:420` `html[data-theme="dark"] { … }` (≈ 223 líneas) redefine variables y
  pisa clases de BS4/BSV (`.nav-link` 6, `.page-link` 4, `.b-table-sticky-column` 4, `.custom-select`,
  `.close`, `.b-table`, `.form-control`, `.dropdown-*`, `.card-*`, `.alert-*`, `.modal-*`). Hay 10
  bloques `html[data-theme="dark"]` en 7 archivos. El atributo lo pone `App.vue:37-75` (y lo fuerza a
  `light` al imprimir). BS 5.3 trae modos de color con **`data-bs-theme`**: no choca, pero hay que
  decidir si se refleja (§3, Fase 4).
- **jQuery 3.7.1**: en `package.json`, **ningún import en `src/`**. Dependencia muerta.
- **`popper.js` 1.16.1**: sin import propio; lo usa BSV (dropdowns, tooltips). El único acople propio
  son las opciones Popper v1 de `src/utils/modalSafeDropdown.js:18-22`
  (`boundary: 'viewport'`, `popperOpts: { positionFixed: true }`), arreglo de #391/#397.
- **`portal-vue` 2.1.7**: sin import propio; lo usa BSV para toasts.

---

## 2. Estrategia recomendada

### 2.1 Opciones evaluadas

| Opción | Veredicto | Por qué |
|---|---|---|
| **bootstrap-vue-next** | **Descartada** | Exige Vue 3. Arrastraría Vue Router 4, Vuex 4 (o Pinia), vue-i18n 9, test-utils 2, vue-loader 16+ y una revisión de los 386 specs. Es otra migración, no esta. |
| **BSV 2.23 sobre CSS de BS5** | Descartada | BSV es BS4-only y sin mantenimiento (última versión 2.23.1, 2022). Genera marcado BS4 (`custom-control`, `form-group`, `input-group-append`, `close`, `.arrow` del tooltip) que se rompe con CSS de BS5. |
| **Big-bang** (rama larga que cambia todo) | Descartada | 94 archivos, 386 specs, 53 modales con locks. No se puede verificar en navegador por partes, choca con todo lo que entre a `develop` mientras tanto, y una regresión de locks no se encuentra en un diff de ese tamaño. |
| **(a) Wrappers propios + puente de clases + cambio de motor** | **Recomendada** | Ver §2.2. |

### 2.2 La estrategia: costura propia, motor intercambiable

La idea es separar **dónde se llama** de **qué lo implementa**, y que cada paso se pueda mergear solo:

1. **Wrappers con la API mínima que se usa hoy, primero sobre BSV.** `IsoqModal`, `IsoqTable`,
   `v-isoq-tooltip`, `IsoqTabs`/`IsoqTab`, `IsoqDropdown`, `IsoqSidebar`, `IsoqCollapse`, y los servicios
   `$modals` (show/hide por id), `$confirm` (reemplaza `msgBoxConfirm`) y `$notify` (que ya existe).
   Por dentro siguen siendo BSV: cambiar los sitios de llamada no cambia nada visible. Sólo se
   expone lo medido en §1 (no reimplementamos BSV entero).
2. **Puente de clases BS5 sobre BS4.** Un `bs5-bridge.scss` temporal que define, con los mapas y
   mixins de BS4, las clases de BS5 que vamos a usar (`ms-*`, `me-*`, `ps-*`, `pe-*` con sus
   breakpoints, `fw-*`, `fst-italic`, `text-start/end`, `float-start/end`, `border-start/end`,
   `form-check*`, `form-select`, `btn-close`, `visually-hidden`, `.tooltip-arrow`). Con eso el marcado
   se puede reescribir **ya con nombres de BS5** archivo por archivo, sin esperar el cambio de CSS.
3. **Cambio de motor por wrapper**, con BS4 todavía cargado: cada wrapper deja BSV y pasa a una
   implementación propia (modal, tabs, tabla, sidebar, collapse) o a la JS de BS5 (tooltip,
   dropdown, toast). Los sitios de llamada no se tocan.
4. **Cambio de CSS BS4 → BS5** al final, cuando ya no queda marcado BS4: se borra el puente y
   `bootstrap-vue/src/index.scss`. Es el único paso que no se puede partir (los dos CSS no conviven)
   pero, hecho lo anterior, es casi un no-op de marcado y se revisa en navegador una sola vez.

**Trade-offs**

- A favor: cada fase es chica y reversible; los locks se tocan en **una** fase (motor de
  `IsoqModal`) con un contrato escrito y testeado antes; los wrappers son nuestros, así que una futura
  migración a Vue 3 porta 8 componentes en vez de 94 archivos.
- En contra: código temporal (puente SCSS, motor BSV de los wrappers) que hay que acordarse de
  borrar (la Fase 5 lo fija con guardas); los sitios de llamada se editan una vez para los wrappers y
  otra para las clases (son ediciones distintas y mecánicas); los wrappers propios son código a
  mantener (≈ 1.500-2.000 líneas en total con tests) en vez de una dependencia.
- Motor del modal: **implementación propia, no `bootstrap/js/dist/modal`**. La JS de BS5 no tiene
  `ok`/`cancel`/`trigger`, documenta que **no soporta modales anidados** (y aquí hay al menos 5 casos,
  §4 R2), su focus-trap pelea con otro modal abierto, y no tiene render perezoso. Una máquina de
  estados propia (≈ 300 líneas) que usa las clases CSS de BS5 (`.modal`, `.modal-backdrop`,
  `.fade/.show`, `body.modal-open`) da control total del contrato. Tooltip, dropdown y toast sí usan
  la JS de BS5: no tienen ciclo de eventos del que dependa lógica propia.

### 2.3 Contrato de `IsoqModal` (lo que no puede cambiar)

Se escribe primero como spec (`tests/unit/components/common/IsoqModal.contract.spec.js`) contra el
motor BSV; el motor propio tiene que pasar **el mismo spec** sin tocarlo.

**Props** (sólo los medidos en §1.3): `id`, `title`, `size`, `okTitle`, `cancelTitle`, `okVariant`,
`cancelVariant`, `okOnly`, `okDisabled`, `cancelDisabled`, `hideFooter`, `hideHeaderClose`,
`noCloseOnBackdrop`, `noCloseOnEsc`, `scrollable`, `centered`, `dialogClass`, `headerClass`,
`bodyClass`, `footerClass`, `headerBgVariant`, `busy`, `returnFocus`, `visible`.
`okTitle`/`cancelTitle` tienen default **`$t('common.ok')`/`$t('common.cancel')`** (arregla los 26 de §1.3).

**Slots**: default, `modal-title`, `modal-footer` (con scope `{ ok, cancel, close, hide }`).

**Métodos**: `show()`, `hide(trigger?)`; y el registro global `this.$modals.show(id)` /
`this.$modals.hide(id)` (este último con `trigger = 'event'`, como `$bvModal.hide`).

**Eventos e invariantes** (todos con un objeto `IsoqModalEvent` con `type`, `trigger`, `cancelable`,
`defaultPrevented`, `preventDefault()`, `componentId`, de forma que `@ok.prevent` siga funcionando):

| # | Invariante | Lo usa |
|---|---|---|
| I1 | `show` se emite **síncrono** dentro de `show()`, **antes** de montar el contenido; cancelable. | `evidenceProfileForm.vue:1054,1535`, `ViewTable` `noteModalShown`, `viewProject` `on*Show` |
| I2 | `show()` con el modal abierto o abriéndose es no-op y no emite nada. | `editListExtractedData.vue` `beginRowEditor` (comentario de `staleHiddenPending`) |
| I3 | `show()` durante un cierre espera al `hidden` y reabre (emite un `show` nuevo). | mismo, y `crudTables` `closingInFlight` |
| I4 | Botón OK → `ok(evt)` y luego `hide(evt)` con **el mismo objeto**, `trigger: 'ok'`; igual `cancel`/`'cancel'`, X → `'headerclose'`, Esc → `'esc'`, fondo → `'backdrop'`, `$modals.hide` → `'event'`, `ref.hide()` → `null`. | `StepFour.vue:1082` |
| I5 | Si alguien llama `preventDefault()` en `ok`/`hide`, el modal sigue abierto, el contenido sigue montado y **no** llega `hidden`. | `confirmRowWrite`, `settlePendingWrites`, `@ok.prevent` |
| I6 | Todo `hidden` sigue a un `hide` no cancelado; llega después de la transición y un `$nextTick`; sin `trigger`. | `onRowEditorHide`/`onEditModalHide` (`closingInFlight`) y todo `@hidden` que suelta un lock (#404) |
| I7 | El contenido se monta al aceptar el `show` y se destruye tras `hidden` (render perezoso). | Estado de formularios que se reinicia al reabrir; hijos con `beforeDestroy` |
| I8 | Destruir el `IsoqModal` abierto **no** emite `hidden` (como BSV). Los locks se sueltan en el `beforeDestroy` del dueño, como hoy. | `StepFour`, `crudTables`, `editListExtractedData` |
| I9 | Apilado: un modal abierto sobre otro queda encima (z-index + backdrop propios), el foco queda atrapado sólo en el de arriba y al cerrarlo vuelve al de abajo. | §4 R2 |
| I10 | El contenido se teletransporta a `body` (o el motor propio se monta como hijo de `body`), para que `position: fixed` y los modales a pantalla completa no queden recortados por un ancestro. | `fullscreenModals.spec.js`, `.modal-dialog-fullscreen` |

`$confirm(message, { title, okTitle, cancelTitle, okVariant, … })` devuelve `Promise<true | false | null>`
(OK / Cancel / cerrado por X, Esc o fondo), igual que `msgBoxConfirm`, montando un `IsoqModal`
efímero con el `$i18n` de la raíz.

---

## 3. Fases

Cada fase es una rama `feature/bs5-<fase>` desde `develop`, TDD (rojo → verde), `npx jest` completo
verde y `npx eslint --ext .js,.vue src` sin errores nuevos antes del merge `--no-ff`.

Leyenda: [J] sin navegador (jest basta) · [N1] navegador, un usuario · [N2] navegador con **dos
usuarios** (episte.lo + localhost) por locks.

### Fase 0 — Preparación ([J], + [N1] corto)

- Sacar `jquery` de `package.json` (no se importa en ningún lado). Verificar `npm run build:test`.
- `tests/unit/guards/bsvInventory.spec.js`: cuenta `<b-*>`, `v-b-*`, `$bv*` y clases BS4 de §1.5 y
  **falla si sube** (trinquete: el número sólo puede bajar). Cada fase actualiza los topes a la baja.
- Arreglar `crudTables.vue:267` (`id` sin `:`).
- Agregar `$t` a los 26 modales con «OK»/«Cancel» por defecto y a las 3 tablas con `show-empty` sin
  texto (`editListCharsOfStudies.vue:30`, `editListExtractedData.vue:29`, `editListMethAssessments.vue:31`).
  Test sobre el DOM renderizado (regla 4). [N1]: abrir dos o tres modales en `es`/`pt`.

### Fase 1 — Wrappers sobre BSV ([J] salvo 1a)

Cada sub-fase se mergea sola. Los sitios de llamada cambian; lo que se ve, no.

- **1a `IsoqModal` + `$modals` + `$confirm`** ([J] + [N2] de humo). Primero el spec de contrato
  (§2.3, I1-I10) contra BSV; después migrar los 53 modales, 37 `$bvModal.show/hide`, 5
  `msgBoxConfirm` y 8 `v-b-modal`. Navegador: los cuatro editores con lock (extracted data,
  `crudTables`, Paso 4 CAMELOT, evidence profile) con dos usuarios, sólo humo: el motor sigue siendo BSV.
- **1b Toasts** ([J]). `plugins/notify.js` deja de depender de `$bvToast` hacia una interfaz
  `toaster.push({ title, body, variant, autoHideDelay, noAutoHide })`; los 17 `$bvToast.toast` directos
  (`OfflineIndicator`, `editList`, `viewProject`, `previewContentWorksheet`, …) pasan a `$notify` con
  opciones. Mantiene la regla «un evento, un canal»: el cambio no agrega ni quita avisos (el spec
  cuenta las llamadas por evento).
- **1c `v-isoq-tooltip`** ([J]). Misma sintaxis (`.hover`, `:title`); los 4 `<b-tooltip target>` pasan
  a directiva sobre el elemento. Motor: `VBTooltip` de BSV.
- **1d `IsoqTable`** ([J]). API: `fields` (string u objeto con `key`, `label`, `class`, `thClass` 30,
  `tdClass` 18, `formatter` 10, `sortable` 14, `stickyColumn` 1), `items`, `busy`, `showEmpty`,
  `emptyText`, `filter` + `filterFunction` + `@filtered`, `currentPage`/`perPage`, `sortBy`/`sortDesc`
  (`.sync`), `sortCompare`, `noLocalSorting` + `@sort-changed`, `responsive`, `striped`, `hover`,
  `bordered`, `small`, `stickyHeader`, `headVariant`, `outlined`, `theadTrClass`, `captionTop`,
  `selectable`; slots `cell(key)`, `cell()`, `head(key)`, `head()`, `table-busy`, `empty`, `thead-top`,
  `row-details` (+ `toggleDetails`/`_showDetails`). `data.index` = índice **en la página mostrada**,
  igual que BSV. Los `b-table-simple` pasan a `<table class="table">` nativo.
  **Decisión de orden**: los `sort-by="authors"` (`crudTables.vue:40`,
  `charsOfStudies/displayTableData.vue:8`, `methAssessments/displayTableData.vue:9`,
  `UploadReferences.vue:187`) se reemplazan por pre-ordenar con `sortByAuthors`/`sortByStudyLabel` en
  quien llama (CLAUDE.md: «ordena quien llama»). Un test por tabla sobre el orden del DOM.
- **1e `IsoqTabs`, `IsoqDropdown`, `IsoqSidebar`, `IsoqCollapse`** ([J]). `IsoqTabs`: `v-model`, `lazy`
  (desmonta la pestaña inactiva: `Criteria.vue:253` depende de eso), `@activate-tab(new, prev, evt)`
  cancelable (`StepFour.vue:1047`), `@input`, `pills`, `card`, `vertical`, `nav-class`,
  `nav-wrapper-class`, `content-class`, `active-nav-item-class`, `align`. Los 6 `v-b-toggle` y el
  `$root.$emit('bv::toggle::collapse')` de `StepFour.vue:1705` pasan a un registro
  `this.$toggles.toggle(id)`.

### Fase 2 — Puente de clases y marcado nativo ([J] por archivo, [N1] por lote)

- `src/assets/styles/bs5-bridge.scss` (§2.2), importado después de BS4 en `main.scss`.
- Renombrar las clases de §1.5 (≈ 320 ocurrencias) y los selectores de estilos (`.custom-control-*`
  30, `.custom-select`, `.close`).
- Reemplazar presentacionales por marcado nativo con clases BS5: `b-container/row/col`, `b-alert`,
  `b-spinner`, `b-link`, `b-card`, `b-badge`, `b-img`, `b-embed`, `b-progress`, `b-list-group`,
  `b-button` (`block` → `w-100`/`d-grid`; `variant` → `btn-*`), `b-navbar*`/`b-nav*`, `b-pagination` →
  `IsoqPagination` (chico, propio).
- Formularios: `IsoqFormGroup` (label, `label-for`, `description`, `invalid-feedback`, `state`; en BS5
  `form-group` → `mb-3`), y controles nativos con `form-control`/`form-select`/`form-check` + clase
  `is-invalid`/`is-valid` desde `state` (53). Los 6 `max-rows` necesitan una directiva de autoalto
  (`v-autosize`). Los 2 `b-form-file plain` ya son un `<input type="file">`: reemplazo directo.
- Lotes por área (organización, admin, Paso 1-2, CAMELOT, previews/exportables), uno por PR.
  [N1] por lote: claro y oscuro, `es`/`en`, y una impresión si el lote toca previews.

### Fase 3 — Cambio de motor de los wrappers ([N2] en 3a, [N1] en el resto)

Los sitios de llamada no cambian; los specs de contrato de la Fase 1 son la red.

- **3a `IsoqModal` propio** ([N2] obligatorio). Máquina de estados con clases BS5 (§2.3), gestor de
  apilado propio, focus-trap sólo en el de arriba, compensación de scrollbar en `body`. Matriz de dos
  usuarios: guardar con lock en vuelo y cerrar (#404), doble clic con lock colgado
  (`closingInFlight`), perder el lock con el modal abierto (cartel, no error genérico), inactividad
  del Paso 4 (cierre programático que **no** pasa por el guard), X del Paso 4 con celda incompleta
  (guard), guard de explicación y recordatorio de OA **encima** del modal del Paso 4, `$confirm`
  dentro de «Manage columns», y estudio borrado por otro con el editor abierto (`reference-deleted`).
- **3b `v-isoq-tooltip` → `bootstrap/js/dist/tooltip`** ([N1]). `dispose()` en `unbind`,
  `setContent` en `componentUpdated` cuando cambia `title`, sin mostrar si el título es vacío.
- **3c `IsoqDropdown` → `bootstrap/js/dist/dropdown`** ([N1]). `modalSafeDropdown.js` pasa a Popper 2:
  `popperConfig: { strategy: 'fixed', modifiers: [{ name: 'preventOverflow', options: { rootBoundary: 'viewport' } }] }`.
  Reprobar #391 (filtro CAMELOT) y #397 («Show all» del filtro de columnas) dentro de un modal
  `scrollable`, con la hoja scrolleada.
- **3d `IsoqTable` propio** ([N1]). Render con `<table>`; mantiene `data.index`, `table-busy`,
  `stickyColumn`, paginación y filtro. Revisar en navegador `preserveScrollMixin` con la tabla de
  `crudTables` y la de findings (§4 R6).
- **3e `IsoqTabs`/`IsoqSidebar`/`IsoqCollapse` propios** ([N1]). Sidebar = marcado de offcanvas de BS5
  manejado por Vue (con estilos propios mientras siga BS4, porque BS4 no trae offcanvas).
- **3f Toaster propio** con `bootstrap/js/dist/toast` o sólo clases ([N1]): toasts que sobreviven al
  cambio de ruta (montado en `App.vue`), `noAutoHide`, orden de llegada.

### Fase 4 — CSS de BS4 a BS5 y retiro de BSV ([N1] extenso, [N2] de humo)

- `npm i bootstrap@5.3.x @popperjs/core@2.11.x` (versión exacta fijada); `npm rm bootstrap-vue popper.js portal-vue`.
- `main.scss`: imports de BS5 (`functions`, `variables`, `variables-dark`, `maps`, `mixins`, `utilities`,
  luego componentes; `custom-forms` desaparece), borrar `bootstrap-vue/src/index.scss` y el puente.
- Tema oscuro: mantener `html[data-theme="dark"]` y sus variables propias; revisar los selectores que
  pisaban clases BS4/BSV (§1.6). Decidir aparte si `App.vue` también pone `data-bs-theme` (daría
  componentes BS5 oscuros nativos y permitiría borrar overrides, pero cambia colores: no en este PR).
- Quitar los 31 `Vue.use(...Plugin)` de `main.js`.
- [N1]: recorrido de todas las pantallas en claro y oscuro, `es`/`en`/`pt`, impresión/exportables,
  ancho de teléfono. [N2]: repetir la matriz de 3a en versión corta.

### Fase 5 — Limpieza y guardas definitivas ([J])

- `bsvInventory.spec.js` pasa a exigir **cero** `<b-*>`, `v-b-*`, `$bv*`, `bootstrap-vue` y clases BS4.
- Actualizar `fullscreenModals.spec.js`, `exportFollowsScreen.spec.js` y `exportToExcelLabel.spec.js`
  (leen el código fuente buscando `<b-modal`/`<b-…`).
- CLAUDE.md: stack (`Bootstrap 5.3 + wrappers Isoq*`), la regla de `IsoqModal` y el contrato I1-I10.

---

## 4. Riesgos

| # | Riesgo | Dónde | Mitigación |
|---|---|---|---|
| R1 | **El motor nuevo del modal cambia el orden u omite un evento y un lock queda colgado o se suelta con un PATCH en vuelo** (#404). | `editListExtractedData.vue:325-332, 429-431`; `crudTables.vue:1173-1175`; `StepFour.vue:945, 1079-1093, 1589`; `evidenceProfileForm.vue:7, 1054, 1535` | Contrato I1-I10 escrito y verde contra BSV **antes** de cambiar el motor; el motor propio pasa el mismo spec; matriz [N2] de la Fase 3a. |
| R2 | **Modales apilados**: BS5 no los soporta y su focus-trap entra en bucle con dos modales. | `StepFour.vue:297` (guard) y `:323` (OA) sobre `:13`; `RefLockConflictModal` sobre el Paso 4; `ManageColumnsButton.vue:209` y `crudTables.vue:985,1749` (`msgBoxConfirm` con un modal abierto); `evidenceProfileForm.vue:716-776` sobre `:3`; `ViewTable.vue:310,316` y `editListEvidenceProfile.vue:616,630` sobre el de referencias | Gestor de apilado propio (I9) y no `bootstrap/js/dist/modal`; un caso de navegador por cada par listado. |
| R3 | **Orden de estudios e índice de fila**: `sort-by` de BSV ordena aunque ningún campo sea `sortable`; quitarlo o reimplementarlo distinto reordena filas, y `data.index` apunta a otra fila. | `crudTables.vue:40` + `:73` (`data.index` con paginación → `addContentDataTable`); `charsOfStudies/displayTableData.vue:8`; `methAssessments/displayTableData.vue:9`; `UploadReferences.vue:187`; `ViewTable.vue:11` (`displayNumber`); CLAUDE.md «El orden de los estudios» | Pre-ordenar en quien llama con `sortByAuthors`/`sortFindings` (ya es la regla); test de orden sobre el DOM por tabla; `IsoqTable` documenta que `data.index` es la posición en la página mostrada. |
| R4 | **`b-tabs lazy` y `activate-tab` cancelable**: si las pestañas de pasos dejan de desmontar, `Criteria` no suelta el lock al cambiar de paso; si el evento no es cancelable, se pierde el guard de explicación. | `viewProject.vue:50-51`; `Criteria.vue:253`; `StepFour.vue:92-93, 1047-1065` | Spec de `IsoqTabs`: destruye la pestaña inactiva con `lazy`; `preventDefault()` deja la pestaña anterior. |
| R5 | **Dropdown dentro de modal `scrollable`** (#391, #397) con Popper 2: otras opciones, otro resultado. | `src/utils/modalSafeDropdown.js:18-22`; `TableColumnFilter.vue:56-66`; `CamelotAssessmentSummaryTable.vue:240-283`; `AdminUsersTab.vue:59` (`boundary="window"`) | Traducir a `strategy: 'fixed'` + `rootBoundary: 'viewport'`; reprobar los dos issues en navegador con la página scrolleada. |
| R6 | **`table-busy` + `preserveScrollMixin`**: si `IsoqTable` no reemplaza el `tbody` igual, cambia cuánto se acorta el documento y vuelve el salto al tope. | 8 archivos con `table-busy` (`crudTables.vue:85`, `viewProject`, `ViewTable`, `editListEvidenceProfile`, `viewOrganization` ×2, `AdminUsersTab` ×2, …); `crudTables.vue:642-646`; `preserveScrollMixin.js:62` | Mismo DOM en modo busy; jsdom no tiene layout → verificación en navegador (CLAUDE.md «Scroll al guardar»). |
| R7 | **Tooltips que sobreviven al componente** (`dispose` faltante → tooltip huérfano en `body` o error al destruir). 103 directivas, muchas dentro de filas de tabla que se recrean en cada recarga. | `editListEvidenceProfile` (25), `evidenceProfileForm` (23), `ViewTable` (11); `UploadReferences.vue:35` (tooltip sobre control deshabilitado offline) | `dispose()` en `unbind`; spec que monta/desmonta 100 veces y cuenta `.tooltip` en `body`; los specs de `UploadReferences` ya espían un getter por esto. |
| R8 | **i18n**: BSV mete textos en inglés por defecto; un wrapper sin defaults traducidos los perpetúa, uno con defaults distintos cambia lo que ya está bien. | 26 modales (§1.3); 3 tablas con `show-empty` (§Fase 0); `aria-label` de `b-pagination` | Fase 0 lo corrige antes; los wrappers usan `$t` por defecto; regla 3 de CLAUDE.md. |
| R9 | **Webpack 4 / Node 14 / Jest 27 con BS5**: el acorn de Webpack 4 no parsea `?.`/`??`; el `module` de `bootstrap` apunta a `bootstrap.esm.js`; Jest no transforma `node_modules` salvo lo listado. | `build/webpack.base.conf.js:38-42` (`babel-loader` sólo incluye `src`); `jest.config.js` (`transformIgnorePatterns`) | Importar por componente desde `bootstrap/js/dist/*.js` (UMD ya transpilado); si hace falta el ESM, sumar `bootstrap` y `@popperjs/core` al `include` de `babel-loader` y a `transformIgnorePatterns`. Probar `npm run build:test` con Node 14.21.3 **en la Fase 3b**, que es la primera que importa JS de BS5. Fijar versiones exactas (5.3.x, @popperjs/core 2.11.x) ya verificadas contra Node 14. |
| R10 | **Tema oscuro**: ≈ 223 líneas pisan clases de BS4/BSV que en BS5 cambian o desaparecen (`.custom-select`, `.close`, `.b-table-*`); BS 5.3 además trae sus propias variables `--bs-*`. | `main.scss:420+`; 10 bloques en 7 archivos; `App.vue:37-75` | Renombrar selectores en la Fase 2 (con el puente) y revisar en oscuro por lote; `data-bs-theme` queda como decisión aparte. |
| R11 | Specs que leen el código fuente buscando `<b-modal` dan falsos verdes al migrar (la regex deja de encontrar el modal y el test no exige que exista). | `tests/unit/guards/fullscreenModals.spec.js:20-22`, `exportFollowsScreen.spec.js`, `exportToExcelLabel.spec.js` | Actualizar la regex en la misma PR que migra cada modal/tabla, y que el guard falle si no encuentra el elemento. |

---

## 5. Impacto en los tests

**Medido** (`tests/unit/`, 386 specs):

- 151 specs importan `bootstrap-vue`; 148 hacen `localVue.use(BootstrapVue)`.
- 75 mockean `$bvModal`/`$bvToast` (62 `$bvModal:` en `mocks`, 36 `.show`, 26 `.hide`, 12 `msgBoxConfirm`,
  14 `$bvToast:`).
- 21 stubbean `'b-modal'`, 13 `'b-button'`, 5 `'b-table'`; 8 buscan `BDropdown` y 1 `BModal` con
  `findComponent`.
- 4 disparan `$emit('ok'|'hidden'|…)` a mano y 2 construyen eventos con `trigger: 'headerclose'|…`.
- 14 afirman sobre el DOM de tablas (`find('table'|'tr'|'td'…)`): son la red de la regla 4 para
  `IsoqTable`, tienen que quedar verdes sin tocarse en la Fase 3d.
- 194 usan `shallowMount`, 71 `mount`.

**Cómo stubbearlos**

- Un helper único `tests/unit/helpers/isoqUi.js` con `installIsoqUi(localVue)` (registra los
  wrappers reales) y `isoqStubs` (stubs que renderizan slots: `IsoqModal` con `default`,
  `modal-title`, `modal-footer` siempre visibles, y `IsoqTable` que pinta `cell(...)`). Reemplaza los
  148 `localVue.use(BootstrapVue)` con un codemod.
- Los mocks de `$bvModal`/`$bvToast` pasan a `$modals`/`$confirm`/`$notify`. `$notify` ya tiene mock
  global en `tests/unit/setup.js`; agregar ahí `$modals` y `$confirm`, así 75 specs dejan de declararlos.
- `IsoqModalEvent` se exporta para que los specs construyan eventos con `trigger` sin imitar la
  forma de BSV a mano (patrón «mocks con la forma real»).

**Guardas nuevas**

1. `guards/bsvInventory.spec.js` — trinquete de §1 (Fase 0) que termina en cero (Fase 5).
2. `components/common/IsoqModal.contract.spec.js` — I1-I10, corre contra los dos motores (Fases 1a y 3a).
3. `guards/modalI18nDefaults.spec.js` — ningún `IsoqModal` con pie visible sin título traducido
   (lo resuelve el default, pero fija que nadie pase un literal).
4. `guards/tableNoImplicitSort.spec.js` — ninguna `IsoqTable` de estudios con `sort-by`: ordena quien llama.
5. `guards/tooltipDispose.spec.js` — montar/desmontar no deja `.tooltip` en `body`.
6. `guards/noPopperV1Options.spec.js` — nada de `positionFixed`/`popperOpts` (Popper 1) tras la Fase 3c.

---

## 6. Estimación gruesa

Días-persona de una persona que conoce el repo, incluyendo tests y verificación en navegador.

| Fase | Contenido | Verificación | Días |
|---|---|---|---:|
| 0 | jQuery fuera, trinquete, i18n de modales/tablas, id de `crudTables` | [J] + [N1] corto | 1-2 |
| 1a | `IsoqModal` + `$modals` + `$confirm` sobre BSV, 53 modales | [J] + [N2] humo | 4-6 |
| 1b | Toasts | [J] | 1 |
| 1c | `v-isoq-tooltip` (103 + 4) | [J] | 1 |
| 1d | `IsoqTable` + pre-orden explícito (34 tablas) | [J] | 3-4 |
| 1e | Tabs, dropdown, sidebar, collapse | [J] | 2-3 |
| 2 | Puente + ≈ 320 clases + presentacionales + formularios | [J] + [N1] por lote | 6-9 |
| 3a | Motor propio del modal + matriz de dos usuarios | [N2] | 5-7 |
| 3b-3f | Tooltip, dropdown, tabla, tabs/sidebar/collapse, toaster | [N1] | 6-8 |
| 4 | CSS BS5, retiro de BSV/popper.js/portal-vue, tema oscuro | [N1] extenso + [N2] humo | 4-6 |
| 5 | Guardas definitivas, CLAUDE.md | [J] | 1 |
| | **Total** | | **≈ 34-48** |

Lo más incierto es la Fase 3a (apilado y foco) y la 4 (tema oscuro): si hay que recortar, la
Fase 4 puede salir sin tocar `data-bs-theme`.

---

## Anexo A — Comandos para volver a medir

```bash
# Componentes y directivas
grep -rhoE '<b-[a-z-]+' src | sort | uniq -c | sort -rn
grep -rhoE 'v-b-[a-z-]+' src | sort | uniq -c
grep -rhoE '\$bv(Modal|Toast)\.[a-zA-Z]+' src | sort | uniq -c
# Archivos por componente
grep -rcE '<b-modal([ >/]|$)' src | grep -v ':0$'
# Specs
grep -rlE 'bootstrap-vue' tests | wc -l
grep -rlE '\$bvModal|\$bvToast' tests | wc -l
```

Los conteos de clases (§1.5) y de eventos/props/defaults de modales (§1.3) salen de dos scripts de
Python que recorren las etiquetas multilínea; conviene convertirlos en el `bsvInventory.spec.js` de la
Fase 0 para no depender de ellos.
