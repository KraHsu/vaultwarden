import {parseTotp} from './totp';
export async function readTotpQr(file) {
  if(!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size>10*1024*1024)
    throw new Error('请选择不超过 10 MiB 的 PNG、JPEG 或 WebP 二维码图片。');
  const bitmap=await createImageBitmap(file);
  try {
    if(bitmap.width*bitmap.height>20000000) throw new Error('图片过大，请裁剪到二维码区域后再导入。');
    const canvas=document.createElement('canvas');
    const scale=Math.min(1,2048/Math.max(bitmap.width,bitmap.height));
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const context=canvas.getContext('2d',{willReadFrequently:true});
    if(!context)throw new Error('浏览器无法读取图片，请改为粘贴密钥。');
    context.drawImage(bitmap,0,0,canvas.width,canvas.height);
    const pixels=context.getImageData(0,0,canvas.width,canvas.height);
    try {
      const {default:jsQR}=await import('jsqr');
      const code=jsQR(pixels.data,pixels.width,pixels.height,{inversionAttempts:'attemptBoth'});
      if(!code)throw new Error('没有识别到二维码，请选择清晰的完整二维码图片。');
      // QR codes must identify their protocol; never interpret an arbitrary URL as a key.
      if(!/^otpauth:\/\/totp\//i.test(code.data))throw new Error('此二维码不是 TOTP 验证器二维码，不支持推送登录或批量迁移二维码。');
      return parseTotp(code.data);
    } finally {pixels.data.fill(0);canvas.width=canvas.height=0;}
  } finally {bitmap.close();}
}
