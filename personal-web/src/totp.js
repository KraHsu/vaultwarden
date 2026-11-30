// Validate before calling the SDK: its permissive parser silently accepts HOTP
// and malformed secrets. Never turn those inputs into a plausible wrong code.
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32(value) {
  const text=value.replace(/[\s-]/g,'').toUpperCase();
  if(!/^[A-Z2-7]+=*$/.test(text)) throw new Error('TOTP 密钥应为 Base32 字符（A–Z、2–7），或完整的 otpauth://totp/ 链接。');
  const key=text.replace(/=+$/,'');
  const remainder=key.length%8, padding=text.length-key.length;
  if(![0,2,4,5,7].includes(remainder) || (padding && padding!==(8-remainder)%8))
    throw new Error('TOTP 密钥长度或填充不正确，请重新复制完整密钥。');
  const spare=(key.length*5)%8;
  if(spare && (alphabet.indexOf(key.at(-1)) & ((1<<spare)-1)))
    throw new Error('TOTP 密钥末尾不正确，请重新复制完整密钥。');
  return key;
}
export function parseTotp(input) {
  const text=input.trim();
  if(!text || text.length>4096) throw new Error('请填写有效的 TOTP 密钥或验证器链接（最多 4096 字符）。');
  if(/^steam:\/\//i.test(text)) return {value:`steam://${base32(text.slice(8))}`,name:''};
  if(!text.includes(':')) return {value:base32(text),name:''};
  let uri;
  try {uri=new URL(text);} catch {throw new Error('验证器链接格式不正确。');}
  if(uri.protocol!=='otpauth:' || uri.hostname!=='totp' || uri.username || uri.password || uri.port || uri.hash)
    throw new Error('仅支持 TOTP 验证器链接；HOTP、迁移二维码和推送登录暂不支持。');
  const params=uri.searchParams;
  for(const key of ['secret','algorithm','digits','period']) {
    if(params.getAll(key).length>1) throw new Error('验证器链接含有重复参数，请重新复制。');
  }
  if(params.has('counter')) throw new Error('不支持基于计数器的 HOTP 验证器。');
  params.set('secret',base32(params.get('secret') || ''));
  const algorithm=(params.get('algorithm') ?? 'SHA1').toUpperCase();
  if(!['SHA1','SHA256','SHA512'].includes(algorithm)) throw new Error('不支持此 TOTP 算法，请使用 SHA1、SHA256 或 SHA512。');
  if(params.has('algorithm')) params.set('algorithm',algorithm);
  if(!['6','8'].includes(params.get('digits') ?? '6')) throw new Error('TOTP 验证码仅支持 6 位或 8 位。');
  const period=params.get('period') ?? '30';
  if(!/^[1-9][0-9]*$/.test(period) || Number(period)>86400) throw new Error('TOTP 刷新周期须为 1–86400 秒。');
  let name='';
  try {name=decodeURIComponent(uri.pathname.slice(1));} catch {throw new Error('验证器账号名称编码不正确。');}
  return {value:uri.href,name:name || params.get('issuer') || ''};
}
export function totpAt(client,input,now=Date.now()) {
  if(!Number.isSafeInteger(now) || now<0) throw new Error('设备时间不正确，请校准系统时间。');
  const {code,period}=client.generate_totp(parseTotp(input).value,now);
  if(!Number.isInteger(period) || period<1 || !/^(?:\d{6}|\d{8}|[23456789BCDFGHJKMNPQRTVWXY]{5})$/.test(code))
    throw new Error('无法生成验证码，请检查验证器密钥。');
  const expiresAt=(Math.floor(now/(period*1000))+1)*period*1000;
  return {code,period,expiresAt,remaining:Math.ceil((expiresAt-now)/1000)};
}
