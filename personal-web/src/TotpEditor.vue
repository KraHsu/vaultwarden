<script setup>
import {ref,onUnmounted} from 'vue';
import {readTotpQr} from './totp-qr';
const props=defineProps({modelValue:{type:String,default:''},disabled:Boolean});
const emit=defineEmits(['update:modelValue','suggest-name','importing']);
const visible=ref(false),error=ref(''),importing=ref(false);
let version=0;
onUnmounted(()=>{version++;emit('importing',false);});
async function importQr(event) {
  const file=event.target.files?.[0];event.target.value='';if(!file)return;
  const current=++version;importing.value=true;error.value='';emit('importing',true);
  try {
    const result=await readTotpQr(file);
    if(current!==version)return;
    emit('update:modelValue',result.value);emit('suggest-name',result.name);
  } catch(e) {if(current===version)error.value=e.message || '无法读取二维码图片。';}
  finally {if(current===version){importing.value=false;emit('importing',false);}}
}
</script>
<template>
  <section class="secret-field" aria-label="验证器设置">
    <label>TOTP 密钥 / 验证器链接<input :value="modelValue" @input="emit('update:modelValue',$event.target.value)" :type="visible?'text':'password'" :disabled="disabled || importing" aria-label="TOTP 密钥" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="4096" placeholder="粘贴密钥或 otpauth://totp/ 链接"></label>
    <div class="secret-actions"><button type="button" :disabled="disabled" @click="visible=!visible">{{visible?'隐藏密钥':'显示密钥'}}</button><label class="file-picker">{{importing?'识别中…':'导入二维码图片'}}<input type="file" aria-label="导入验证器二维码" accept="image/png,image/jpeg,image/webp" :disabled="disabled || importing" @change="importQr"></label><button v-if="modelValue" type="button" :disabled="disabled || importing" @click="emit('update:modelValue','')">清除密钥</button></div>
    <p class="small-note">从网站的「验证器应用」设置获取密钥或二维码。图片仅在本机识别，密钥加密保存。</p>
    <p v-if="error" class="error" role="alert">{{error}}</p>
  </section>
</template>
