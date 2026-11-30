import initWasm from '@bitwarden/sdk-internal/bitwarden_wasm_internal_bg.wasm?init';
import * as bindings from '@bitwarden/sdk-internal/bitwarden_wasm_internal_bg.js';
import { init, init_sdk, PureCrypto, PasswordManagerClient, ManagedSettingsClient } from '@bitwarden/sdk-internal';
let ready;
export function loadCrypto() {
  ready ??= initWasm({ './bitwarden_wasm_internal_bg.js': bindings }).then(instance => {
    init(instance.exports);
    init_sdk('off', 'off', 0);
    return PureCrypto;
  });
  return ready;
}
let totpClient;
export async function loadTotp() {
  await loadCrypto();
  if(!totpClient) {
    // This client has no session or account keys; TOTP is an entirely local SDK operation.
    const client=new PasswordManagerClient({},null,new ManagedSettingsClient());
    const vault=client.vault();
    totpClient=vault.totp();
    vault.free();client.free();
  }
  return totpClient;
}
