import { createRouter, createWebHistory } from 'vue-router'

import Overview from '@/views/Overview.vue'
import WorkbenchView from '@/views/WorkbenchView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'overview', component: Overview },
    { path: '/survey-check-in', name: 'survey-check-in', component: () => import('@/views/SurveyCheckIn.vue') },
    { path: '/archive-workspace', name: 'archive-workspace', component: () => import('@/views/ArchiveWorkspace.vue') },
    { path: '/:moduleKey', name: 'module', component: WorkbenchView, props: true },
  ],
})

export default router
