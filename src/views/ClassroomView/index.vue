<template>
  <div class="classroom-container" ref="wrapRef">
    <!-- Layer 0: Classroom background -->
    <img
      v-if="classroomBgUrl"
      class="classroom-bg"
      :src="classroomBgUrl"
      alt="classroom"
    />
    <div v-else class="classroom-bg classroom-bg-fallback" />

    <!-- Layer 1: Blackboard text overlay -->
    <div class="blackboard-area">
      <div class="board-content">
        <div
          v-for="(line, index) in boardLines"
          :key="index"
          class="board-line"
        >
          {{ line }}
        </div>
      </div>
    </div>

    <!-- Layer 2: Avatar (Gaussian splatting renders into this) -->
    <div class="avatar-container" ref="remoteVideoContainerRef">
      <video
        v-if="!avatarType"
        class="remote-video"
        v-show="streamState === 'open'"
        ref="remoteVideoRef"
        autoplay
        playsinline
        :muted="volumeMuted"
      />
    </div>

    <!-- Layer 3: Avatar subtitle bar -->
    <div v-if="currentSpokenText" class="subtitle-bar">
      <span class="subtitle-text">{{ currentSpokenText }}</span>
    </div>

    <!-- Layer 3b: User transcript bar -->
    <div v-if="currentHumanText" class="user-transcript-bar">
      <span class="user-transcript-text">{{ currentHumanText }}</span>
    </div>

    <!-- Controls overlay -->
    <div class="classroom-controls">
      <ActionGroup />
    </div>

    <!-- Local video (small PIP) -->
    <div
      v-show="hasCamera && !cameraOff && streamState === 'open'"
      class="local-video-pip"
      ref="localVideoContainerRef"
    >
      <video
        class="local-video"
        ref="localVideoRef"
        autoplay
        muted
        playsinline
      />
    </div>

    <!-- Start button / chat input when not connected -->
    <div class="classroom-bottom-bar">
      <template v-if="(!hasMic || micMuted) && streamState === 'open'">
        <ChatInput
          :replying="replying"
          @interrupt="onInterrupt"
          @send="onSend"
          @stop="videoChatState.startWebRTC"
        />
      </template>
      <template v-else-if="webcamAccessed">
        <ChatBtn
          @start-chat="onStartChat"
          :audio-source-callback="audioSourceCallback"
          :streamState="streamState"
          wave-color="#7873F6"
        />
      </template>
    </div>

    <!-- Webcam permission prompt -->
    <WebcamPermission v-if="!webcamAccessed" class="permission-overlay" />

    <!-- GS loading indicator -->
    <div v-if="avatarType === 'lam' && gsLoadPercent < 1 && streamState === 'open'" class="gs-loading">
      Loading avatar... {{ Math.round(gsLoadPercent * 100) }}%
    </div>
  </div>
</template>

<script setup lang="ts">
import ActionGroup from '@/components/ActionGroup.vue'
import ChatBtn from '@/components/ChatBtn.vue'
import ChatInput from '@/components/ChatInput.vue'
import WebcamPermission from '@/components/WebcamPermission.vue'
import { BoardParser } from '@/helpers/boardParser'
import { useVideoChatStore } from '@/store'
import { useVisionStore } from '@/store/vision'
import { storeToRefs } from 'pinia'
import { onMounted, ref } from 'vue'

const visionState = useVisionStore()
const videoChatState = useVideoChatStore()

const wrapRef = ref<HTMLDivElement>()
const localVideoContainerRef = ref<HTMLDivElement>()
const remoteVideoContainerRef = ref<HTMLDivElement>()
const localVideoRef = ref<HTMLVideoElement>()
const remoteVideoRef = ref<HTMLVideoElement>()

const classroomBgUrl = ref('')

// Load classroom background: try backend endpoint, fall back to local public asset
fetch('/openavatarchat/classroom-bg')
  .then((res) => {
    if (res.ok) {
      classroomBgUrl.value = '/openavatarchat/classroom-bg'
    } else {
      classroomBgUrl.value = './classroom_bg.png'
    }
  })
  .catch(() => {
    classroomBgUrl.value = './classroom_bg.png'
  })

const {
  hasCamera,
  hasMic,
  micMuted,
  cameraOff,
  webcamAccessed,
  streamState,
  avatarType,
  volumeMuted,
  replying,
  boardLines,
  currentSpokenText,
  currentHumanText,
  gsLoadPercent,
} = storeToRefs(videoChatState)

onMounted(() => {
  visionState.wrapperRef = wrapRef.value
  visionState.remoteVideoContainerRef = remoteVideoContainerRef.value
  visionState.localVideoContainerRef = localVideoContainerRef.value
  visionState.localVideoRef = localVideoRef.value
  visionState.remoteVideoRef = remoteVideoRef.value
  visionState.isLandscape = true

  // DEV: uncomment to test blackboard rendering without backend
  // simulateBoard()
})

function simulateBoard() {
  const mockChunks = [
    '好，我来讲一下完全平方公式。\n',
    '[BOARD]\n完全平方公式：\n',
    '(a+b)² = a² + 2ab + b²\n',
    '(a-b)² = a² - 2ab + b²\n[/BOARD]',
    '\n简单来说，就是头平方，加两倍头乘尾，再加尾平方。',
  ]
  let i = 0
  const interval = setInterval(() => {
    if (i >= mockChunks.length) {
      const flushed = boardParser.flush()
      if (flushed.spoken) videoChatState.currentSpokenText += flushed.spoken
      clearInterval(interval)
      return
    }
    const parsed = boardParser.feed(mockChunks[i])
    if (parsed.spoken) videoChatState.currentSpokenText += parsed.spoken
    for (const block of parsed.boardBlocks) videoChatState.boardLines.push(block)
    i++
  }, 800)
}

const audioSourceCallback = () => videoChatState.localStream

const boardParser = new BoardParser()

function onStartChat() {
  videoChatState.startWebRTC().then(() => {
    initChatDataChannel()
  })
}

function initChatDataChannel() {
  if (!videoChatState.chatDataChannel) return
  videoChatState.chatDataChannel.addEventListener('message', (event) => {
    const data = JSON.parse(event.data)
    if (data.type === 'chat') {
      const isNew = !videoChatState.chatRecords.some((item) => item.id === data.id)

      if (data.role === 'human') {
        if (isNew) {
          // New user utterance: clear stale avatar text, start fresh human text
          videoChatState.currentSpokenText = ''
          boardParser.reset()
          videoChatState.currentHumanText = data.message
        } else {
          // Streaming ASR: append to current human text
          videoChatState.currentHumanText += data.message
        }
      } else if (data.role === 'avatar') {
        if (isNew) {
          // First chunk of new avatar response: clear previous avatar text
          videoChatState.currentSpokenText = ''
          boardParser.reset()
        }
        // Parse board tags from avatar text
        const parsed = boardParser.feed(data.message)
        if (parsed.spoken) {
          videoChatState.currentSpokenText += parsed.spoken
        }
        for (const block of parsed.boardBlocks) {
          videoChatState.boardLines.push(block)
        }
      }

      // Keep in chatRecords for history
      const index = videoChatState.chatRecords.findIndex((item) => item.id === data.id)
      if (index !== -1) {
        const item = videoChatState.chatRecords[index]
        item.message += data.message
        videoChatState.chatRecords.splice(index, 1, item)
        videoChatState.chatRecords = [...videoChatState.chatRecords]
      } else {
        videoChatState.chatRecords = [
          ...videoChatState.chatRecords,
          { id: data.id, role: data.role || 'human', message: data.message },
        ]
      }
    } else if (data.type === 'avatar_end') {
      // Flush remaining buffered text
      const flushed = boardParser.flush()
      if (flushed.spoken) {
        videoChatState.currentSpokenText += flushed.spoken
      }
      videoChatState.replying = false
    }
  })
}

function onInterrupt() {
  if (videoChatState.chatDataChannel) {
    videoChatState.chatDataChannel.send(JSON.stringify({ type: 'stop_chat' }))
  }
}

function onSend(message: string) {
  if (!message || !videoChatState.chatDataChannel) return
  videoChatState.chatDataChannel.send(JSON.stringify({ type: 'chat', data: message }))
  videoChatState.replying = true
  videoChatState.currentHumanText = message
  videoChatState.currentSpokenText = ''
  boardParser.reset()
}
</script>

<style lang="less" scoped>
@import './index.less';
</style>
