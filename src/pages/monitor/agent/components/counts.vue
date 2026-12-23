<template>
  <div v-if="countList.length">
    <round
      v-for="index in countList"
      :key="`task_count_${index}`"
      :type="props.type"
      :taskId="props.taskId"
      :taskCount="index"
      :taskCountLast="taskCountLast"
      :chartList="props.chartList.filter(v => v.task_count === index)"
      @scrollBottom="emit('scrollBottom')"
      @clickOutput="emit('clickOutput', $event)"
    />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { PropType } from 'vue';
import Round from './round.vue';

defineOptions({ name: 'MonitorAgentCounts' });

const props = defineProps({
  chartList: {
    type: Array as PropType<any[]>,
    default: () => [],
  },
  type: {
    type: String,
    default: '',
  },
  taskId: {
    type: String,
    default: '',
  },
  taskCount: {
    type: Number,
    default: 0,
  },
});

const emit = defineEmits(['scrollBottom', 'clickOutput']);

const countList = computed(() => (props.chartList.length ? [...new Set(props.chartList.map(v => v.task_count))] : []));
const taskCountLast = computed(() => countList.value[countList.value.length - 1]);
</script>

