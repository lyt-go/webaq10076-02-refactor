<template>
  <section class="page">
    <h2>剖面复测交接</h2>
    <p>接收现场路线图册登记的复测记录，并按对应方格办理布设。</p>
    <p><a href="/desk.html">打开现场路线图册</a> · <button class="btn" type="button" @click="refresh">重读复测</button></p>
    <p v-if="checks.length === 0">还没有可接收的剖面复测记录。</p>
    <ul v-else>
      <li v-for="check in checks" :key="check.id">
        {{ check.name }} · {{ check.grid }} · {{ check.start }} 至 {{ check.finish }} 米
        <button class="btn" type="button" @click="receive(check.id)">接收并布设 {{ check.grid }}</button>
      </li>
    </ul>
    <p role="status">{{ message }}</p>
    <RouterLink to="/grid_survey">查看测绘布方</RouterLink>
  </section>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { receiveSurveyCheck } from '@/api/local-service'
import { surveyChecks } from '@/data/survey-check'

const checks = ref(surveyChecks())
const message = ref('')

function refresh() {
  checks.value = surveyChecks()
}

function receive(id: string) {
  const result = receiveSurveyCheck(id)
  message.value = result.message
  refresh()
}
</script>
