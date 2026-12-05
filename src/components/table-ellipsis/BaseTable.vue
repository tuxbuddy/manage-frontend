<template>
  <div class="base-table">
    <table>
      <colgroup>
        <col class="fixed-column" />
        <col class="auto-column" />
        <col class="fixed-column" />
        <col class="auto-column" />
      </colgroup>
      <tbody>
        <slot></slot>
      </tbody>
    </table>
  </div>
</template>

<script setup>
const props = defineProps({});
</script>

<style>
.base-table {
  --odd-width: 200px;
  --even-width: auto;
  --border-color: #e8e8e8;
  --odd-bg: #f2f6fc;

  width: 100%;
  overflow-x: auto;

  table {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
  }

  td,
  th {
    border: 1px solid var(--border-color);
    padding: 14px;
    vertical-align: top;
    word-break: break-word;
  }

  .is-odd {
    width: 200px !important;
    background-color: var(--odd-bg);
    font-weight: 600;
    text-align: right;
    min-width: 200px !important;
  }

  td:not(.is-odd),
  th:not(.is-odd) {
    width: var(--even-width);
  }

  /* 固定列定义 */
  col.fixed-column {
    width: 200px !important;
    min-width: 200px;
  }

  /* 自动扩展列 */
  col.auto-column {
    width: calc((100% - 400px) / 2);
    /* 总宽减两个固定列后平分 */
  }

  @media (max-width: 768px) {
    .base-table {
      min-width: 600px;
    }

    td,
    th {
      padding: 10px;
      font-size: 0.9em;
    }
  }
}
</style>
