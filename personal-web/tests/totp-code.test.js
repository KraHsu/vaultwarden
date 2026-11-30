// @vitest-environment jsdom
import {it,expect,vi,afterEach} from 'vitest';
import {mount,flushPromises} from '@vue/test-utils';
vi.mock('../src/sdk',()=>({loadTotp:vi.fn()}));
import {loadTotp} from '../src/sdk';
import TotpCode from '../src/TotpCode.vue';
const secret='JBSWY3DPEHPK3PXP';
let wrapper;
afterEach(()=>{wrapper?.unmount();vi.useRealTimers();vi.restoreAllMocks();});
it('refreshes at a boundary and copies a fresh unformatted code even before the next timer tick',async()=>{
  vi.useFakeTimers();vi.setSystemTime(59999);
  const generate_totp=vi.fn((key,now)=>({code:now<60000?'123456':'007890',period:30}));
  loadTotp.mockResolvedValue({generate_totp});
  const writeText=vi.fn().mockResolvedValue();Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText}});
  wrapper=mount(TotpCode,{props:{secret}});await flushPromises();
  expect(wrapper.text()).toContain('123 456');expect(wrapper.text()).toContain('1 秒后更新');
  expect(wrapper.html()).not.toContain(secret);
  vi.setSystemTime(60000);await wrapper.get('button').trigger('click');await flushPromises();
  expect(writeText).toHaveBeenCalledWith('007890');expect(wrapper.text()).toContain('007 890');expect(wrapper.text()).toContain('30 秒后更新');
  vi.advanceTimersByTime(1000);await flushPromises();expect(wrapper.text()).toContain('29 秒后更新');
  wrapper.unmount();wrapper=null;const calls=generate_totp.mock.calls.length;
  vi.advanceTimersByTime(1000);expect(generate_totp).toHaveBeenCalledTimes(calls);
});
it('clears the previous code and disables copying for an invalid replacement',async()=>{
  loadTotp.mockResolvedValue({generate_totp:()=>({code:'123456',period:30})});
  wrapper=mount(TotpCode,{props:{secret}});await flushPromises();
  await wrapper.setProps({secret:'bad!'});expect(wrapper.text()).not.toContain('123 456');expect(wrapper.get('button').element.disabled).toBe(true);
});
it('does not start a timer when the user closes the item before SDK loading completes',async()=>{
  vi.useFakeTimers();let resolve;
  loadTotp.mockReturnValue(new Promise(r=>{resolve=r;}));
  wrapper=mount(TotpCode,{props:{secret}});wrapper.unmount();wrapper=null;
  const generate_totp=vi.fn();resolve({generate_totp});await flushPromises();
  expect(generate_totp).not.toHaveBeenCalled();expect(vi.getTimerCount()).toBe(0);
});
