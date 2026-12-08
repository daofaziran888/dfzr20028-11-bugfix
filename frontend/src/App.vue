<template>
  <div class="app-shell">
    <aside class="app-side">
      <h1 class="app-title">古树名木巡查记录助手</h1>
      <nav class="nav-list">
        <RouterLink v-for="item in navItems" :key="item.path" :to="item.path" class="nav-item">
          {{ item.label }}
        </RouterLink>
      </nav>
    </aside>
    <main class="app-main">
      <header class="app-head">
        <span class="head-desc">巡查员在野外记录古树的生长数据、病虫害与养护措施，支持离线录入与数据导出。</span>
      </header>
      <RouterView :key="$route.path" />
    </main>
  </div>
</template>

<script setup lang="ts">
const navItems = [{ label: "运营概览", path: "/" }, { label: "树木档案", path: "/tree" }, { label: "生长监测", path: "/growth" }, { label: "病虫害记录", path: "/pest" }, { label: "防治措施", path: "/control" }, { label: "现场记录", path: "/field-record" }, { label: "土壤检测", path: "/soil" }, { label: "养护记录", path: "/maintain" }, { label: "巡查路线", path: "/route" }, { label: "巡查记录", path: "/patrol" }, { label: "破坏事件", path: "/damage" }, { label: "复壮工程", path: "/restore" }, { label: "标识牌管理", path: "/signboard" }, { label: "影像档案", path: "/photo" }, { label: "围栏管理", path: "/fence" }, { label: "风险评估", path: "/hazard" }, { label: "苗木繁育", path: "/seedling" }, { label: "离线草稿", path: "/draft" }, { label: "专家会诊", path: "/expert" }, { label: "认养记录", path: "/donation" }, { label: "环境记录", path: "/env_data" }, { label: "导出报告", path: "/export" }]
</script>
