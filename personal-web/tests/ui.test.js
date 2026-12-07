// @vitest-environment jsdom
import {vi,describe,it,expect,beforeEach,afterEach} from 'vitest';
import {mount,flushPromises} from '@vue/test-utils';
vi.mock('../src/api',()=>({startSSO:vi.fn(),finishSSO:vi.fn(),unlockSSO:vi.fn(),login:vi.fn(),sync:vi.fn(),save:vi.fn(),register:vi.fn(),trash:vi.fn(),restore:vi.fn(),clearSession:vi.fn()}));
vi.mock('../src/sdk',()=>({loadCrypto:vi.fn(),loadTotp:vi.fn().mockResolvedValue({generate_totp:()=>({code:'123456',period:30})})}));
import * as api from '../src/api';
import App from '../src/App.vue';
let wrapper;
const item={id:'one',name:'GitHub',username:'alice',password:'private-password',uris:['https://github.com'],notes:'private note',favorite:false,deleted:false,type:1,fields:[],editable:true,raw:{id:'one',name:'encrypted-name',type:1,login:{password:'encrypted-pass'},revisionDate:'revision'}};
beforeEach(()=>{
  vi.clearAllMocks();
  window.matchMedia=()=>({matches:false});
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  HTMLDialogElement.prototype.close=function(){this.open=false;};
  api.login.mockResolvedValue({items:[structuredClone(item)],unreadable:0});
  api.sync.mockResolvedValue({items:[structuredClone(item)],unreadable:0});
  wrapper=mount(App,{attachTo:document.body});
});
afterEach(()=>wrapper.unmount());
async function login(){await wrapper.get('input[type=email]').setValue('fixture@example.invalid');await wrapper.get('input[type=password]').setValue('test password');await wrapper.get('form').trigger('submit');await flushPromises();}
describe('Personal vault interactions',()=>{
  it('clears the password field after login and hides vault passwords by default',async()=>{
    await login();expect(wrapper.find('input[type=password]').exists()).toBe(false);
    await wrapper.get('.item-row').trigger('click');expect(wrapper.text()).not.toContain(item.password);
    const show=wrapper.findAll('button').find(b=>b.text()==='显示');await show.trigger('click');expect(wrapper.text()).toContain(item.password);
  });
  it('opens an existing reactive cipher for editing and preserves original metadata',async()=>{
    await login();await wrapper.get('.item-row').trigger('click');await wrapper.findAll('button').find(b=>b.text()==='编辑项目').trigger('click');await flushPromises();
    expect(wrapper.get('dialog').element.open).toBe(true);
    await wrapper.get('dialog input').setValue('Changed');await wrapper.get('dialog form').trigger('submit');await flushPromises();
    expect(api.save).toHaveBeenCalledWith(expect.objectContaining({name:'Changed'}),expect.objectContaining({id:'one',revisionDate:'revision'}));
    expect(wrapper.get('dialog').element.open).toBe(false);
  });
  it('searches without sending plaintext to the server',async()=>{
    await login();await wrapper.get('input[type=search]').setValue('not-found');expect(wrapper.findAll('.item-row')).toHaveLength(0);expect(api.sync).not.toHaveBeenCalled();
  });
  it('moves a cipher to recoverable trash',async()=>{
    await login();await wrapper.get('.item-row').trigger('click');await wrapper.findAll('button').find(b=>b.text()==='移入回收站').trigger('click');await flushPromises();expect(api.trash).toHaveBeenCalledWith('one');
  });
  it('renders malicious names as text and rejects javascript links',async()=>{
    api.login.mockResolvedValue({items:[{...item,name:'<img src=x onerror=alert(1)>',uris:['javascript:alert(1)']}],unreadable:0});
    await login();await wrapper.get('.item-row').trigger('click');expect(wrapper.find('img').exists()).toBe(false);expect(wrapper.find('a[href^="javascript:"]').exists()).toBe(false);
  });
  it('does not register when password confirmation differs',async()=>{
    await wrapper.findAll('button').find(b=>b.text()==='激活账号').trigger('click');
    await wrapper.get('input[type=email]').setValue('fixture@example.invalid');const fields=wrapper.findAll('input[type=password]');await fields[0].setValue('a long test passphrase');await fields[1].setValue('different long passphrase');await wrapper.get('form').trigger('submit');await flushPromises();expect(api.register).not.toHaveBeenCalled();expect(wrapper.text()).toContain('两次输入');
  });
  it('creates a key with multiline content and clears the editor after save',async()=>{
    await login();await wrapper.findAll('button').find(b=>b.text().includes('新建项目')).trigger('click');await flushPromises();
    await wrapper.get('dialog select').setValue('key');
    await wrapper.get('dialog input').setValue('Server key');
    const field=wrapper.get('dialog section[aria-label="密钥内容"]');
    expect(field.find('textarea').exists()).toBe(false);
    await field.get('button').trigger('click');
    await field.get('textarea').setValue('test-private-key\nsecond-line\n');
    await wrapper.get('dialog form').trigger('submit');await flushPromises();
    expect(api.save).toHaveBeenCalledWith(expect.objectContaining({kind:'key',name:'Server key',secrets:{content:'test-private-key\nsecond-line\n'}}),null);
    expect(wrapper.find('dialog textarea').exists()).toBe(false);
  });
  it('filters certificate entries and hides their contents again when switching items',async()=>{
    const cert={...item,id:'cert',type:2,kind:'certificate',name:'TLS certificate',username:'',uris:[],secrets:{content:'test-certificate-body',privateKey:'test-private-key-body'},filenames:{content:'site.pem'}};
    api.login.mockResolvedValue({items:[item,cert],unreadable:0});
    await login();await wrapper.get('.type-filter select').setValue('certificate');expect(wrapper.findAll('.item-row')).toHaveLength(1);
    await wrapper.get('.item-row').trigger('click');expect(wrapper.text()).not.toContain(cert.secrets.privateKey);
    const field=wrapper.get('aside section[aria-label="配套私钥"]');await field.get('button').trigger('click');
    expect(field.get('textarea').element.value).toBe(cert.secrets.privateKey);
    await wrapper.get('.type-filter select').setValue('login');expect(wrapper.find('aside').exists()).toBe(false);
    await wrapper.get('.type-filter select').setValue('certificate');await wrapper.get('.item-row').trigger('click');
    expect(wrapper.find('aside textarea').exists()).toBe(false);
  });
  it('does not save an empty certificate',async()=>{
    await login();await wrapper.findAll('button').find(b=>b.text().includes('新建项目')).trigger('click');await flushPromises();
    await wrapper.get('dialog select').setValue('certificate');await wrapper.get('dialog input').setValue('Missing cert');
    await wrapper.get('dialog form').trigger('submit');await flushPromises();expect(api.save).not.toHaveBeenCalled();expect(wrapper.text()).toContain('请填写证书内容');
  });
  it('offers standalone authenticator creation and rejects an empty or invalid seed',async()=>{
    await login();await wrapper.findAll('.tabs button').find(b=>b.text().startsWith('验证器')).trigger('click');
    expect(wrapper.text()).toContain('添加第一个验证器');
    await wrapper.findAll('button').find(b=>b.text()==='＋ 添加验证器').trigger('click');await flushPromises();
    await wrapper.get('dialog input').setValue('Microsoft');
    expect(wrapper.find('dialog .password-input').exists()).toBe(false);
    await wrapper.get('dialog form').trigger('submit');await flushPromises();expect(api.save).not.toHaveBeenCalled();
    await wrapper.get('input[aria-label="TOTP 密钥"]').setValue('bad!');
    await wrapper.get('dialog form').trigger('submit');await flushPromises();expect(api.save).not.toHaveBeenCalled();
    const secret='JBSWY3DPEHPK3PXP';await wrapper.get('input[aria-label="TOTP 密钥"]').setValue(secret);
    expect(wrapper.get('input[aria-label="TOTP 密钥"]').attributes('type')).toBe('password');
    await wrapper.get('dialog form').trigger('submit');await flushPromises();
    expect(api.save).toHaveBeenCalledWith(expect.objectContaining({name:'Microsoft',kind:'login',password:'',totp:secret}),null);
    expect(wrapper.find('input[aria-label="TOTP 密钥"]').exists()).toBe(false);
  });
  it('shows only active authenticators with codes and permits clearing a saved secret',async()=>{
    const auth={...item,id:'auth',name:'Microsoft',totp:'JBSWY3DPEHPK3PXP'};
    api.login.mockResolvedValue({items:[item,auth,{...auth,id:'trashed',name:'Deleted OTP',deleted:true}],unreadable:0});
    await login();await wrapper.findAll('.tabs button').find(b=>b.text().startsWith('验证器')).trigger('click');await flushPromises();
    expect(wrapper.findAll('.authenticator-card')).toHaveLength(1);expect(wrapper.text()).toContain('123 456');
    expect(wrapper.text()).not.toContain('Deleted OTP');expect(wrapper.html()).not.toContain(auth.totp);
    await wrapper.get('.authenticator-account').trigger('click');await wrapper.findAll('button').find(b=>b.text()==='编辑项目').trigger('click');await flushPromises();
    expect(wrapper.get('input[aria-label="TOTP 密钥"]').element.value).toBe(auth.totp);
    await wrapper.findAll('button').find(b=>b.text()==='清除密钥').trigger('click');
    await wrapper.get('dialog form').trigger('submit');await flushPromises();
    expect(api.save).toHaveBeenCalledWith(expect.objectContaining({totp:''}),expect.any(Object));
  });
  it('ignores dialog backdrop/padding clicks and closes an unmodified editor directly',async()=>{
    await login();await wrapper.findAll('button').find(b=>b.text().includes('新建项目')).trigger('click');await flushPromises();
    const dialog=wrapper.get('dialog');
    expect(dialog.element.open).toBe(true);
    expect(dialog.attributes('closedby')).toBe('closerequest');
    await dialog.trigger('click');
    expect(dialog.element.open).toBe(true);
    await wrapper.get('button[aria-label="关闭编辑"]').trigger('click');
    expect(dialog.element.open).toBe(false);
  });
  it('guards unsaved editor changes against accidental close, Escape and IME composition',async()=>{
    await login();await wrapper.findAll('button').find(b=>b.text().includes('新建项目')).trigger('click');await flushPromises();
    const dialog=wrapper.get('dialog');
    await wrapper.get('dialog input').setValue('Unsaved secret');
    expect(dialog.attributes('closedby')).toBe('none');
    await dialog.trigger('click');
    expect(dialog.element.open).toBe(true);
    expect(wrapper.find('.discard-confirm').exists()).toBe(false);
    await dialog.trigger('keydown.esc',{isComposing:true});
    expect(dialog.element.open).toBe(true);
    expect(wrapper.find('.discard-confirm').exists()).toBe(false);
    await dialog.trigger('keydown.esc');
    expect(dialog.element.open).toBe(true);
    expect(wrapper.find('.discard-confirm').exists()).toBe(true);
    await wrapper.findAll('button').find(b=>b.text()==='继续编辑').trigger('click');
    expect(wrapper.find('.discard-confirm').exists()).toBe(false);
    expect(wrapper.get('dialog input').element.value).toBe('Unsaved secret');
    await wrapper.get('button[aria-label="关闭编辑"]').trigger('click');
    expect(wrapper.find('.discard-confirm').exists()).toBe(true);
    await wrapper.get('dialog input').setValue('Still editing');
    expect(wrapper.find('.discard-confirm').exists()).toBe(false);
    await dialog.trigger('cancel');
    expect(dialog.element.open).toBe(true);
    expect(wrapper.find('.discard-confirm').exists()).toBe(true);
    await wrapper.findAll('button').find(b=>b.text()==='放弃更改').trigger('click');
    expect(dialog.element.open).toBe(false);
    expect(wrapper.find('dialog form').exists()).toBe(false);
  });
});
