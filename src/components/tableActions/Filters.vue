<template>
  <div>
    <b-row
      v-if="showFilters"
      align-h="end">
      <b-col
        cols="12"
        sm="12">
        <b-card
          class="mt-3"
          bg-variant="light">
          <b-row>
            <b-col
              cols="12"
              sm="9"
              align-self="center">
              <b-form-group
                :label="$t('common.search')">
                <b-input-group>
                  <b-form-input
                    :value="tableSettings.filter"
                    @input="onFilterInput"
                    :placeholder="$t('action_table.search_placeholder')"></b-form-input>
                  <b-input-group-append>
                    <b-button
                      :disabled="!tableSettings.filter"
                      @click="clearFilter">{{ $t('common.clear') }}</b-button>
                  </b-input-group-append>
                </b-input-group>
              </b-form-group>
            </b-col>
            <b-col
              cols="12"
              sm="3"
              align-self="center"
              class="pt-3">
              <b-button
                block
                variant="outline-primary"
                @click="toCSV(type)">
                {{ $t('common.export_to_excel') }}
              </b-button>
            </b-col>
          </b-row>
        </b-card>
      </b-col>
    </b-row>
  </div>
</template>

<script>
import { exportTableToXLSX } from '@/utils/xlsxExporter'
import Commons from '@/utils/commons.js'

export default {
  name: 'bCardFilters',
  props: {
    tableSettings: Object,
    idname: String,
    type: String,
    fields: Array,
    items: Array,
    // Las filas que la tabla está mostrando con la búsqueda activa (evento `filtered` del
    // b-table); null sin búsqueda. El Excel exporta lo que se ve (#416).
    shownItems: {
      type: Array,
      default: null
    },
    showFilters: {
      type: Boolean,
      default: true
    }
  },
  data () {
    return {
      options: [],
      local_fields: this.fields,
      local_items: this.items
    }
  },
  watch: {
    items: function () {
      this.local_items = this.items
    }
  },
  methods: {
    // El texto de búsqueda es del padre: se le avisa y él lo guarda (sin mutar el prop).
    onFilterInput: function (value) {
      this.$emit('update:filter', value)
    },
    clearFilter: function () {
      this.$emit('update:filter', '')
    },
    orderKeys: function (obj) {
      return Commons.orderKeys(obj)
    },
    toCSV: async function (type) {
      const types = {
        'chars_of_studies': 'Characteristics of studies',
        'meth_assessments': 'Methodological assessments',
        'extracted_data': 'Extracted data'
      }
      await exportTableToXLSX({
        fields: this.local_fields,
        items: this.shownItems || this.local_items,
        filename: types[type] || 'exportable_table',
        excludeKeys: ['ref_id']
      })
    }
  }
}
</script>
