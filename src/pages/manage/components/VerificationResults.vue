<template>
  <div class="results">
    <table aria-label="逐项复测判定" data-testid="verification-results">
      <thead>
        <tr>
          <th scope="col">指标</th>
          <th scope="col">处理前</th>
          <th scope="col">处理后</th>
          <th scope="col">改善幅度</th>
          <th scope="col">阈值</th>
          <th scope="col">判定</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(row, index) in metrics" :key="row.selector + ':' + index">
          <th scope="row"><code>{{ selectorText(row.selector) }}</code></th>
          <td><span aria-hidden="true">处理前</span>{{ sampleText(row, 'before', false, task && quantileForRow(task, row)) }}</td>
          <td><span aria-hidden="true">处理后</span>{{ sampleText(row, 'after', false, task && quantileForRow(task, row)) }}</td>
          <td><span aria-hidden="true">改善幅度</span>{{ review ? '待复核' : deltaText(row) }}</td>
          <td><span aria-hidden="true">阈值</span>{{ thresholdText(row) }}</td>
          <td>
            <span aria-hidden="true">判定</span>
            <el-tag :type="theme(row.verdict)" size="small">{{ review ? '待复核' : metricLabel(row.verdict) }}</el-tag>
            <small v-if="!review && row.reason">{{ reasonText(row.reason) }}</small>
          </td>
        </tr>
      </tbody>
    </table>
    <p v-if="!review && metrics.some(m => m.delta_basis === 'absolute_baseline')">
      负基线按绝对值计算改善幅度，正号表示向目标方向变化。
    </p>
  </div>
</template>

<script setup lang="ts">
import type { VerificationTask, VerifyMetricEvidence } from '@/manage/api';
import { deltaText, metricLabel, quantileForRow, reasonText, sampleText, thresholdText } from '../utils/verification-evidence';

const props = defineProps<{
  task?: VerificationTask;
  metrics: VerifyMetricEvidence[];
  selectorText: (key: string) => string;
  review: boolean;
}>();

function theme(v: string) {
  if (props.review || v === 'inconclusive') return 'warning';
  return v === 'pass' ? 'success' : 'danger';
}
</script>

<style scoped lang="less">
.results {
  container-type: inline-size;
  font-size: 12px;
  line-height: 1.65;
}

table {
  width: 100%;
  table-layout: fixed;
  border-collapse: collapse;
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}

th, td {
  padding: 6px 8px;
  border: 1px solid var(--el-border-color-lighter);
  text-align: left;
}

th {
  font-weight: 600;
}

thead {
  background: var(--el-fill-color-light);
}

th:first-child, th:last-child {
  width: 19%;
}

code {
  font-size: 12px;
  white-space: normal;
}

td > span[aria-hidden] {
  display: none;
}

small, p {
  display: block;
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--el-text-color-regular);
}

@container (max-width: 710px) {
  table, tbody {
    display: block;
  }

  thead {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  tbody tr {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    margin-bottom: 8px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 6px;
  }

  tbody th:first-child, td:last-child {
    grid-column: 1 / -1;
    width: auto;
  }

  tbody th {
    border: none;
    background: var(--el-fill-color-light);
  }

  td {
    border: none;
    border-top: 1px solid var(--el-border-color-lighter);
  }

  td > span[aria-hidden] {
    display: block;
    color: var(--el-text-color-secondary);
  }

  td:last-child {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 8px;
  }

  small {
    margin-top: 0;
  }
}
</style>
