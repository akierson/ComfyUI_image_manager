import { createApp } from 'vue'
import PrimeVue from 'primevue/config'
import App from './App.vue'
import { primeVueConfig } from './theme/preset'

createApp(App).use(PrimeVue, primeVueConfig).mount('#app')
