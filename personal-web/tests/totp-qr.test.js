// @vitest-environment jsdom
import {it,expect,vi,afterEach} from 'vitest';
import {mount,flushPromises} from '@vue/test-utils';
import fixture from './fixtures/totp-qr.json';
import {readTotpQr} from '../src/totp-qr';
import TotpEditor from '../src/TotpEditor.vue';
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});
function canvasFixture() {
  const scale=4,width=(fixture.size+8)*scale;
  const data=new Uint8ClampedArray(width*width*4).fill(255);
  for(let y=0;y<fixture.size;y++)for(let x=0;x<fixture.size;x++)if(fixture.data[y*fixture.size+x]==='1')
    for(let dy=0;dy<scale;dy++)for(let dx=0;dx<scale;dx++){
      const offset=(((y+4)*scale+dy)*width+(x+4)*scale+dx)*4;
      data[offset]=data[offset+1]=data[offset+2]=0;
    }
  const bitmap={width,height:width,close:vi.fn()};
  vi.stubGlobal('createImageBitmap',vi.fn().mockResolvedValue(bitmap));
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue({drawImage:vi.fn(),getImageData:()=>({data,width,height:width})});
  return {bitmap,data};
}
it('decodes a real test QR locally, validates its TOTP URI and clears the pixel buffer',async()=>{
  const {bitmap,data}=canvasFixture();
  const result=await readTotpQr(new File(['fixture'],'qr.png',{type:'image/png'}));
  expect(result.name).toBe('Example:alice@example.invalid');expect(result.value).toContain('digits=8');
  expect(result.value).toContain('secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  expect(bitmap.close).toHaveBeenCalledOnce();expect(data.every(x=>x===0)).toBe(true);
});
it('rejects non-images and oversized files before decoding',async()=>{
  const decode=vi.fn();vi.stubGlobal('createImageBitmap',decode);
  await expect(readTotpQr({type:'image/svg+xml',size:10})).rejects.toThrow('PNG');
  await expect(readTotpQr({type:'image/png',size:11*1024*1024})).rejects.toThrow('10 MiB');
  expect(decode).not.toHaveBeenCalled();
});
it('does not emit a secret after its editor is closed during image decoding',async()=>{
  const {bitmap}=canvasFixture();let resolve;
  createImageBitmap.mockReturnValue(new Promise(r=>{resolve=r;}));
  const wrapper=mount(TotpEditor);
  const input=wrapper.get('input[type=file]');Object.defineProperty(input.element,'files',{value:[new File(['fixture'],'qr.png',{type:'image/png'})]});
  await input.trigger('change');expect(wrapper.emitted('importing')[0]).toEqual([true]);
  wrapper.unmount();resolve(bitmap);await flushPromises();
  expect(wrapper.emitted('update:modelValue')).toBeUndefined();
});
