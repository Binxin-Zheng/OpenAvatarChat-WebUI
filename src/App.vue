<script setup lang="ts">
import WebcamPermission from '@/components/WebcamPermission.vue'
import { antdLocale, locale } from '@/langs'
import VideoChat from '@/views/VideoChat/index.vue'
import ClassroomView from '@/views/ClassroomView/index.vue'
import { ConfigProvider } from 'ant-design-vue'
import { useVideoChatStore } from './store'
import { storeToRefs } from 'pinia'
const videoChatState = useVideoChatStore()
videoChatState.init()
const { classroomMode } = storeToRefs(videoChatState)
</script>
<template>
  <ConfigProvider :locale="antdLocale[locale]">
    <div :class="['wrap', { 'wrap-classroom': classroomMode }]">
      <template v-if="classroomMode">
        <ClassroomView />
      </template>
      <template v-else>
        <WebcamPermission v-if="!videoChatState.webcamAccessed" />
        <VideoChat />
      </template>
    </div>
  </ConfigProvider>
</template>
<style lang="less" scoped>
.wrap {
  background-image: url(@/assets/background.png);
  height: calc(max(80vh, 100%));
  background-size: 100% 100%;
  background-repeat: no-repeat;
  position: relative;
  *::-webkit-scrollbar {
    display: none;
  }
}
.wrap-classroom {
  background-image: none;
  background: #000;
  height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
}
</style>
