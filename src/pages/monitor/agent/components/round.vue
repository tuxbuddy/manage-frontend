<template>
  <div v-if="realList.length && roundLast">
    <div v-for="index in roundLast" :key="`round_${index}`">
      <message
        :index="index"
        :roundLast="roundLast"
        :thinking="thinking"
        :taskId="props.taskId"
        :dataList="realList.filter((v: any) => v.round_count && v.round_count === index)"
        @scrollBottom="emit('scrollBottom')"
        @clickOutput="emit('clickOutput', $event)"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import type { PropType } from 'vue';
import { computed } from 'vue';
import Message from './message.vue';

defineOptions({ name: 'MonitorAgentRound' });

const props = defineProps({
  chartList: {
    type: Array as PropType<any[]>,
    default: () => [],
  },
  taskId: {
    type: String,
    default: '',
  },
  taskCount: {
    type: Number,
    default: 0,
  },
  taskCountLast: {
    type: Number,
    default: 0,
  },
});
const emit = defineEmits(['scrollBottom', 'clickOutput']);

const realList = computed(() => props.chartList.filter(v => v?.event_type !== 'stream_ended' &&  v?.event_type !== 'task_ended') || []);
const roundLast = computed(() => realList.value[realList.value.length - 1]?.round_count || 0);
const thinking = computed(() => props.chartList.findIndex(v => v?.event_type === 'stream_ended' || v?.event_type === 'task_ended') < 0);
</script>