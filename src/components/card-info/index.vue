<template>
  <div class="card-info" :class="{ noShadow: props.noShadow, borderLess: props.borderLess }">
    <div class="card-info-title" :style="{ 'font-size': props.titleFontSize }">
      <span v-if="props.cardTitle">{{ props.cardTitle }}</span>
      <slot v-else name="title" class="card-title" :style="{ 'font-size': props.titleFontSize }"></slot>
    </div>

    <br v-if="props.showBr" />
    <slot v-if="!props.isDoubleRow"></slot>
    <div class="double-row" v-else>
      <slot></slot>
    </div>
  </div>
</template>

<script setup lang="ts">

defineOptions({ name: 'CardInfo' });

const props = defineProps({
  cardTitle: {
    type: String,
    default: '',
  },
  showBr: {
    type: Boolean,
    default: true,
  },
  noShadow: {
    type: Boolean,
    default: false,
  },
  titleFontSize: {
    type: String,
    default: 'auto',
  },
  isDoubleRow: {
    type: Boolean,
    default: false,
  },
  borderLess: {
    type: Boolean,
    default: false,
  },
});
</script>

<style lang="less">
.card-info {
  padding: 16px;
  background: #fff;
  border-radius: 6px;
  border: 1px solid #e8e8e8;
  -webkit-box-shadow: 3px 3px 8px 2px rgba(0, 0, 0, 0.06);
  box-shadow: 3px 3px 8px 2px rgba(0, 0, 0, 0.06);

  &-title {
    position: relative;
    padding: 0 0 0 10px;

    &::before {
      position: absolute;
      top: 0;
      left: 0;
      content: '';
      display: block;
      height: 100%;
      width: 4px;
      border-radius: 3px;
      background: #0052d9;
    }
  }

  .status-icon {
    display: inline-block;
    width: 8px;
    height: 8px;
    border-radius: var(--td-radius-circle);
    background: var(--td-success-color-5);
  }
}

.borderLess {
  border: none;
  box-shadow: none;
}

.noShadow {
  box-shadow: none;
}

.flex-info {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-start;
  padding: 0 10px;
  margin: 10px 10px;

  .info-content {
    width: 300px;
    text-align: left;
    margin: 10px;

    span {
      display: block;
      padding: 5px 10px;
      vertical-align: middle;
    }

    & > span:nth-child(1) {
      margin-left: 10px;
      text-align: left;
      font-size: 15px;
      font-weight: 600;
      background: #f4f8ff;
      border-radius: 7px;
    }

    & > span:last-child {
      text-align: left;
      margin-left: 10px;
      max-height: 200px;
      overflow-y: auto;
    }
  }
}

.horizontal-info {
  padding: 0 10px;
  margin: 10px 10px;

  .flex-horizontal {
    display: flex;
    border: 1px solid #e8e8e8;
    &:not(:last-child) {
      border-bottom: 0;
    }
    span {
      display: inline-block;
      word-break: break-all;
      padding: 10px 0;

      pre {
        margin: 0;
        white-space: break-spaces;
      }
    }

    & > span:nth-child(1) {
      background: #f2f6fc;
      -webkit-box-flex: 0;
      -ms-flex: 0 0 180px;
      flex: 0 0 180px;
      min-width: 180px;
      padding-right: 20px;
      text-align: right;
      font-weight: 600;
    }
    &:nth-child(1) {
      border-top: 1px solid #e8e8e8;
    }
    &:last-child {
      border-bottom: 1px solid #e8e8e8;
    }
    & > span:last-child {
      display: block;
      padding-left: 20px;
      width: 80%;
      max-height: 400px;
      overflow-y: auto;
      white-space: pre-line;
    }
  }
}
.double-row {
  .row-container {
    display: flex;
    width: 100%;
    &:last-of-type {
      border-bottom: 1px solid #e8e8e8;
    }
  }
  .lastBorder {
    border: 1px solid #e8e8e8;
    border-top: 0;
    border-right: 0;
  }
  .borderBottom {
    border-bottom: 1px solid #e8e8e8;
  }
  .horizontal-info {
    flex: 1;
    padding: 0;
    margin: 0;
    //max-width: 50%;
    min-width: 50%;
    max-width: 100%;
    border-left: 1px solid #e8e8e8;
    &:last-child {
      border-left: 0;
    }
    .flex-horizontal {
      border-left: 0;
      height: 100%;
      border-bottom: 0;

      &:last-child {
        //border-bottom: 1px solid #e8e8e8;
      }
    }
    .borderLeft {
      border-left: 1px solid #e8e8e8;
    }
  }
}
</style>
