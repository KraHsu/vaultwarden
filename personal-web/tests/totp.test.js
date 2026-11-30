import {describe,it,expect} from 'vitest';
import {createRequire} from 'node:module';
import {parseTotp,totpAt} from '../src/totp';
const sdk=createRequire(import.meta.url)('@bitwarden/sdk-internal');
sdk.init_sdk('off','off',0);
const client=new sdk.PasswordManagerClient({},null,new sdk.ManagedSettingsClient());
const vault=client.vault(),totp=vault.totp();vault.free();client.free();
const secret='GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
function base32(text) {
  const bits=[...Buffer.from(text)].map(b=>b.toString(2).padStart(8,'0')).join('');
  return bits.match(/.{1,5}/g).map(b=>'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[parseInt(b.padEnd(5,'0'),2)]).join('');
}
describe('RFC 6238 Appendix B, using the pinned Bitwarden SDK',()=>{
  const vectors=[
    [59,'94287082','46119246','90693936'],
    [1111111109,'07081804','68084774','25091201'],
    [1111111111,'14050471','67062674','99943326'],
    [1234567890,'89005924','91819424','93441116'],
    [2000000000,'69279037','90698825','38618901'],
    [20000000000,'65353130','77737706','47863826'],
  ];
  for(const [index,algorithm,length] of [[1,'SHA1',20],[2,'SHA256',32],[3,'SHA512',64]]) {
    for(const vector of vectors) it(`${algorithm} at ${vector[0]} seconds`,()=>{
      const key=base32('1234567890'.repeat(7).slice(0,length));
      const result=totpAt(totp,`otpauth://totp/Fixture?secret=${key}&algorithm=${algorithm}&digits=8`,vector[0]*1000);
      expect(result.code).toBe(vector[index]);expect(result.period).toBe(30);
    });
  }
});
it('handles period boundaries, defaults, custom periods and leading zeroes',()=>{
  expect(totpAt(totp,secret,59999)).toMatchObject({code:'287082',remaining:1,expiresAt:60000});
  expect(totpAt(totp,secret,60000)).toMatchObject({code:'359152',remaining:30,expiresAt:90000});
  expect(totpAt(totp,secret,1111111109000).code).toBe('081804');
  expect(totpAt(totp,`otpauth://totp/Test?secret=${secret}&period=60`,119999)).toMatchObject({code:'287082',period:60,remaining:1});
  expect(totpAt(totp,'steam://JBSWY3DPEHPK3PXP',59000)).toMatchObject({code:'2YXGV',period:30});
});
it('normalizes pasted secrets and extracts a QR account label without discarding parameters',()=>{
  expect(parseTotp(' jbsw-y3dp ehpk3pxp ').value).toBe('JBSWY3DPEHPK3PXP');
  expect(parseTotp('MY======').value).toBe('MY');
  const parsed=parseTotp(`otpauth://totp/Example%3Aalice%40example.invalid?secret=${secret}&algorithm=sha256&digits=8&period=60&issuer=Example`);
  expect(parsed.name).toBe('Example:alice@example.invalid');
  expect(parsed.value).toContain('algorithm=SHA256');expect(parsed.value).toContain('period=60');
});
it.each(['','invalid!','ABC','MZ','MY=','https://example.com','otpauth-migration://offline?data=test',
  `otpauth://hotp/Test?secret=${secret}&counter=1`,
  ...['secret=bad!','secret='+secret+'&secret='+secret,'algorithm=MD5','algorithm=','digits=7','period=0','period=-1','period=1.5','period=86401','counter=1'].map(param=>`otpauth://totp/Test?secret=${secret}&${param}`),
])('rejects invalid or unsupported input instead of producing a plausible code: %s',input=>{
  expect(()=>parseTotp(input)).toThrow();
});
