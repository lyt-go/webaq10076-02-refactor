<template>
  <section class="page">
    <header class="page-head">
      <div>
        <h2>发掘日志移交包</h2>
        <p>按已登记的移交批次带走封存日志，资料室核对后签收原批次。</p>
      </div>
      <RouterLink to="/export_log">返回资料移交</RouterLink>
    </header>
    <form class="filter-bar" @submit.prevent="download">
      <label class="filter-item">
        <span>移交批次</span>
        <select v-model="selected" required>
          <option value="" disabled>选择已登记移交的批次</option>
          <option v-for="row in available" :key="row.id" :value="row['登记编号']">
            {{ row['登记编号'] }} · {{ row['移交日期'] }} · {{ row['接收单位'] }}
          </option>
        </select>
      </label>
      <button class="btn" type="submit">下载移交包</button>
    </form>
    <form class="filter-bar" @submit.prevent="receive">
      <label class="filter-item">
        <span>交接文件</span>
        <input type="file" accept=".json,application/json" @change="readPackage" />
      </label>
      <button class="btn primary" type="submit" :disabled="!packageToReceive">核验并签收</button>
    </form>
    <p v-if="packageToReceive">
      {{ packageToReceive.handover }} · {{ packageToReceive.recipient }} · {{ packageToReceive.journals.length }} 篇封存日志
    </p>
    <p role="status">{{ message }}</p>
  </section>
</template>

<script setup lang="ts">
import { ref, shallowRef } from 'vue'
import { acceptArchivePackage, buildArchivePackage, readArchivePackage, transferableHandovers } from '@/domain/archive-package'
import type { ArchivePackage } from '@/domain/archive-package'

const available = ref(transferableHandovers())
const selected = ref('')
const packageToReceive = shallowRef<ArchivePackage | null>(null)
const message = ref('')

function describe(error: unknown): string {
  return error instanceof Error ? error.message : '无法读取移交包。'
}

function download() {
  try {
    const handover = buildArchivePackage(selected.value)
    const url = URL.createObjectURL(new Blob([JSON.stringify(handover)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `发掘日志-${handover.handover}.json`
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 0)
    message.value = `已打包 ${handover.journals.length} 篇封存日志。`
  } catch (error) {
    message.value = describe(error)
  }
}

async function readPackage(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  packageToReceive.value = null
  message.value = ''
  if (!file) return
  try {
    const text = await file.text()
    if (input.files?.[0] === file) packageToReceive.value = readArchivePackage(text)
  } catch (error) {
    if (input.files?.[0] === file) message.value = describe(error)
  }
}

function receive() {
  if (!packageToReceive.value) return
  const result = acceptArchivePackage(packageToReceive.value)
  message.value = result.message
  if (!result.ok) return
  available.value = transferableHandovers()
  selected.value = ''
  packageToReceive.value = null
}
</script>
