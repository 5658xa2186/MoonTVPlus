// 關掉 MoonTVPlus 的永久記憶體設定快取（getConfig 直接回傳 cachedConfig，無 TTL）。
//
// 背景：src/lib/config.ts 的 getConfig() 一旦把設定讀進記憶體就永久回傳，
// clearConfigCache() 只清得到「當次請求那個 isolate」的快取，且只有
// /api/admin/reload 會呼叫它——備份匯入／改設定寫進 D1 時完全不會清快取。
// Cloudflare Workers 是多 isolate 執行、請求會散到不同 isolate，
// 所以匯入備份後，後台顯示成功，但前台／其他 isolate 仍回傳舊設定——
// 片源一直不更新（0800.gofunai.eu.cc 的 lunatv 站是同類問題，但那邊有 5 分鐘 TTL
// 會自己過期；MoonTVPlus 完全沒有 TTL，永遠不會自己好）。
// 拿掉永久快取捷徑後，每次 getConfig() 都直接讀 D1，後台永遠看到最新設定；
// D1 讀取便宜，對個人站的流量來說成本可忽略。
// 錨點對不上就失敗停下。

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const CONFIG_PATH = join(process.cwd(), 'src', 'lib', 'config.ts');

const ANCHOR = `export async function getConfig(): Promise<AdminConfig> {
  // 直接使用内存缓存
  if (cachedConfig) {
    return cachedConfig;
  }`;

const REPLACEMENT = `export async function getConfig(): Promise<AdminConfig> {
  // Cloudflare Workers 多 isolate：永久記憶體快取會跨 isolate 不同步，匯入備份後後台看不到新片源，改為每次直接讀 D1`;

const src = readFileSync(CONFIG_PATH, 'utf8');
const count = src.split(ANCHOR).length - 1;
if (count !== 1) {
  console.error(
    `[Config cache patch] 錨點在 src/lib/config.ts 出現 ${count} 次（預期 1 次），請檢查上游是否改了 config.ts`,
  );
  process.exit(1);
}
writeFileSync(CONFIG_PATH, src.replace(ANCHOR, REPLACEMENT));
console.log('[Config cache patch] 已拿掉 getConfig() 的永久記憶體快取（每次直接讀 D1）');
