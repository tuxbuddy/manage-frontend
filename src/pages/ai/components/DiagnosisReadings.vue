<template>
  <details class="diagnosis-readings" @click.stop>
    <summary>{{ view.summary }}</summary>
    <ol aria-label="按采样时间排列的引用">
      <li v-for="row in view.rows" :key="row.id">
        <div class="diagnosis-readings__source">
          <span>{{ row.id }} · {{ row.target }}</span>
          <span :class="{ 'is-missing': !row.value }">{{ row.label }}</span>
        </div>
        <div class="diagnosis-readings__measure">
          <code>{{ row.kind }}</code>
          <strong v-if="row.value">{{ row.value }}</strong>
        </div>
        <time :datetime="row.instant">{{ row.time }}</time>
      </li>
    </ol>
    <p>{{ view.note }}</p>
  </details>
</template>

<script setup lang="ts">
import type { Citations } from '../utils/citations';

defineProps<{ view: Citations }>();
</script>

<style lang="less" scoped>
.diagnosis-readings {
  min-width: 0;
  margin-top: 6px;
  container-type: inline-size;
  font-size: 12px;
  color: var(--td-text-color-primary);
  font-variant-numeric: tabular-nums;
  line-height: 1.65;
  overflow-wrap: anywhere;

  summary {
    cursor: pointer;
    width: fit-content;
    max-width: 100%;
    color: var(--td-brand-color-active);
    padding: 4px 0;
    font-size: 13px;
    font-weight: 600;

    &:focus-visible {
      outline: 2px solid var(--td-brand-color);
      outline-offset: 1px;
    }
  }

  ol {
    list-style: none;
    padding: 0;
    margin: 4px 0 0;
  }

  li {
    padding: 8px 0;
    border-top: 1px solid var(--td-component-stroke);
  }

  code {
    min-width: 0;
    color: inherit;
    font-size: inherit;
    background: transparent;
    overflow-wrap: anywhere;
    white-space: normal;
    padding: 0;
  }

  time,
  p {
    color: var(--td-text-color-secondary);
  }

  p {
    margin: 4px 0;
  }
}

.diagnosis-readings__source,
.diagnosis-readings__measure {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 2px 8px;
}

.diagnosis-readings__source {
  color: var(--td-text-color-secondary);

  span {
    overflow-wrap: anywhere;
  }

  .is-missing {
    color: var(--td-warning-color-active);
    font-weight: 600;
  }
}

.diagnosis-readings__measure {
  margin: 3px 0;

  strong {
    font-size: 14px;
    font-weight: 600;
  }
}

@container (max-width: 178px) {
  .diagnosis-readings__measure {
    align-items: flex-start;
    flex-direction: column;
  }
}

@container (min-width: 570px) {
  .diagnosis-readings li {
    display: grid;
    grid-template-columns: minmax(110px, 1fr) minmax(0, 1.25fr) minmax(0, 0.8fr) minmax(152px, 1.1fr) auto;
    align-items: baseline;
    gap: 10px;
    padding: 12px 0;
  }

  .diagnosis-readings__source,
  .diagnosis-readings__measure {
    display: contents;
  }

  .diagnosis-readings__source span:last-child {
    grid-column: 5;
    grid-row: 1;
  }
}
</style>
