<template>
  <div class="app-shell">
    <aside class="app-side">
      <h1 class="app-title">考古发掘登记台</h1>
      <nav class="nav-list">
        <RouterLink v-for="item in navItems" :key="item.path" :to="item.path" class="nav-item">
          {{ item.label }}
        </RouterLink>
      </nav>
    </aside>
    <main class="app-main">
      <header class="app-head">
        <span class="head-desc">记录田野考古发掘的探方、地层与出土器物，按发掘进度追踪各探方的登记完成情况。</span>
      </header>
      <RouterView :key="$route.path" />
    </main>
  </div>
</template>

<script setup lang="ts">
const navItems = [{ label: "运营概览", path: "/" }, { label: "发掘单元", path: "/excav_unit" }, { label: "地层登记", path: "/stratum_log" }, { label: "器物登记", path: "/artifact_reg" }, { label: "遗迹记录", path: "/feature_log" }, { label: "拍照记录", path: "/photo_record" }, { label: "绘图记录", path: "/drawing_log" }, { label: "采样记录", path: "/sample_log" }, { label: "发掘日志", path: "/daily_log" }, { label: "测绘布方", path: "/grid_survey" }, { label: "文物保护", path: "/conservation" }, { label: "人员排班", path: "/staff_shift" }, { label: "工具核验", path: "/tool_check" }, { label: "墓葬登记", path: "/burial_log" }, { label: "资料移交", path: "/export_log" }, { label: "回填记录", path: "/backfill_log" }, { label: "季度简报", path: "/season_summary" }, { label: "研究札记", path: "/research_note" }, { label: "公众展示", path: "/public_plan" }]
</script>
