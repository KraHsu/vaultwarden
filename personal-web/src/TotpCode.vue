<script setup>
import {ref,computed,watch,onMounted,onUnmounted} from 'vue';
import {loadTotp} from './sdk';
import {totpAt} from './totp';
const props=defineProps({secret:{type:String,required:true}});
const emit=defineEmits(['notice']);
const result=ref(null),error=ref('');
let client,timer,alive=true;
const display=computed(()=>result.value?.code.replace(/^(\d{3,4})(\d{3,4})$/,'$1 $2') || '—');
function tick() {
  if(!client || !alive)return;
  try {result.value=totpAt(client,props.secret);error.value='';}
  catch(e) {result.value=null;error.value=e.message;}
}
watch(()=>props.secret,()=>{result.value=null;error.value='';tick();});
onMounted(async()=>{
  try {client=await loadTotp();if(!alive)return;tick();timer=setInterval(tick,250);}
  catch {if(alive)error.value='验证器加载失败，请刷新后重试。';}
  if(alive)document.addEventListener('visibilitychange',tick);
});
onUnmounted(()=>{alive=false;clearInterval(timer);document.removeEventListener('visibilitychange',tick);result.value=null;client=null;});
async function copyCode() {
  tick(); // Recompute on the click, including when a background timer was throttled.
  if(!result.value)return;
  try {await navigator.clipboard.writeText(result.value.code);if(alive)emit('notice','验证码已复制');}
  catch {if(alive)emit('notice','浏览器未允许复制，请手动选择验证码。');}
}
</script>
<template>
  <section class="totp-code" aria-label="动态验证码">
    <div class="secret-heading"><span>动态验证码 · TOTP</span><span v-if="result" class="totp-remaining">{{result.remaining}} 秒后更新</span></div>
    <div class="totp-value"><code aria-label="当前验证码">{{display}}</code><button type="button" class="secondary" :disabled="!result" @click="copyCode" aria-label="复制验证码">复制</button></div>
    <progress v-if="result" :value="result.remaining" :max="result.period" aria-label="验证码剩余有效时间"></progress>
    <p v-if="error" class="error" role="alert">{{error}}</p>
    <p v-else class="small-note">由设备时间计算，请保持系统时间准确。</p>
  </section>
</template>
