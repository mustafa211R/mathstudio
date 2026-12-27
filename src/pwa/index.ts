import { Capacitor } from '@capacitor/core';

type PackFile = { url: string; size: number; hash: string };
type Packs = { text: PackFile[]; math: PackFile[] };

const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;
export const isWebApp = !Capacitor.isNativePlatform() && 'serviceWorker' in navigator && 'caches' in window;
export const isIosHomeScreen = () => !Capacitor.isNativePlatform() && ios && standalone();

const root = () => new URL('./', window.location.href);
const DISMISSED = 'ms-offline-dismissed';

async function missing(files: PackFile[]) {
  const cache = await caches.open('ms-packs');
  const out: PackFile[] = [];
  for (const f of files) if (!(await cache.match(new URL(`${f.url}?v=${f.hash}`, root()).href))) out.push(f);
  return out;
}

async function download(files: PackFile[], progress: (done: number) => void) {
  const cache = await caches.open('ms-packs');
  let done = 0;
  for (const f of files) {
    const res = await fetch(new URL(f.url, root()), { cache: 'no-store' });
    if (res.status !== 200) throw new Error(`HTTP ${res.status}: ${f.url}`);
    const chunks: BlobPart[] = [];
    const reader = res.body!.getReader();
    for (;;) {
      const { done: end, value } = await reader.read();
      if (end) break;
      chunks.push(value);
      done += value.length;
      progress(done);
    }
    const body = new Blob(chunks);
    if (body.size !== f.size) throw new Error(`Incomplete download: ${f.url}`);
    await cache.put(new URL(`${f.url}?v=${f.hash}`, root()).href, new Response(body, { headers: res.headers }));
  }
}

const mb = (n: number) => `${(n / 1048576).toFixed(n < 10485760 ? 1 : 0)} MB`;

export async function openOfflinePanel() {
  document.getElementById('ms-offline')?.remove();
  const box = document.createElement('div');
  box.id = 'ms-offline';
  box.dir = 'rtl';
  box.setAttribute('role', 'dialog');
  box.style.cssText = 'position:fixed;inset-inline:12px;bottom:calc(32px + env(safe-area-inset-bottom,0px));margin:auto;max-width:420px;max-height:75vh;overflow:auto;z-index:20000;background:#1c222b;color:#e8edf5;border:1px solid #3b4657;border-radius:14px;padding:16px;font:14px/1.7 "IBM Plex Sans Arabic",system-ui,sans-serif;box-shadow:0 12px 40px rgba(0,0,0,.45)';
  const button = 'font:inherit;border:0;border-radius:9px;padding:8px 14px;cursor:pointer';
  const install = !standalone()
    ? `<p style="margin:8px 0;padding:8px 10px;background:#252d39;border-radius:9px">${ios
      ? 'للتثبيت على الآيفون: افتح الرابط في Safari ← زر <b>المشاركة</b> ← <b>إضافة إلى الشاشة الرئيسية</b>. ثم افتح التطبيق من أيقونته ونزّل النماذج من هناك.'
      : 'للتثبيت: من قائمة المتصفح اختر <b>تثبيت التطبيق</b> أو <b>إضافة إلى الشاشة الرئيسية</b>.'}</p>`
    : '';
  box.innerHTML = `<b style="font-size:16px">العمل دون إنترنت</b>${install}<p data-status style="margin:8px 0">جارٍ الفحص…</p>
    <progress data-bar max="1" value="0" style="width:100%;display:none"></progress>
    <div style="display:flex;gap:8px;margin-top:10px">
      <button data-get style="${button};background:#3b82f6;color:#fff;display:none"></button>
      <button data-close style="${button};background:#313a48;color:#e8edf5">إغلاق</button>
    </div>`;
  document.body.appendChild(box);
  const status = box.querySelector<HTMLElement>('[data-status]')!;
  const bar = box.querySelector<HTMLProgressElement>('[data-bar]')!;
  const get = box.querySelector<HTMLButtonElement>('[data-get]')!;
  box.querySelector<HTMLButtonElement>('[data-close]')!.onclick = () => {
    try { localStorage.setItem(DISMISSED, '1'); } catch { /* private mode */ }
    box.remove();
  };

  try {
    await navigator.serviceWorker.ready;
    const packs: Packs = await (await fetch(new URL('pwa-packs.json', root()))).json();
    const need = await missing([...packs.text, ...packs.math]);
    const total = need.reduce((s, f) => s + f.size, 0);
    const noMath = packs.math.length ? '' : ' (هذه النسخة منشورة دون نموذج المعادلات المكتوبة باليد)';
    if (!need.length) { status.textContent = `التطبيق جاهز للعمل دون إنترنت ✓${noMath}`; return; }
    status.textContent = `التطبيق الأساسي محفوظ. بقيت نماذج التعرف على النصوص${packs.math.length ? ' والمعادلات' : ''}: ${mb(total)}. يُفضّل استعمال Wi-Fi.${noMath}`;
    get.textContent = `تنزيل (${mb(total)})`;
    get.style.display = '';
    get.onclick = async () => {
      get.disabled = true;
      bar.style.display = '';
      try {
        await navigator.storage?.persist?.();
        await download(need, done => { bar.value = done / total; status.textContent = `جارٍ التنزيل… ${mb(done)} من ${mb(total)}`; });
        status.textContent = `اكتمل التنزيل. التطبيق جاهز للعمل دون إنترنت ✓${noMath}`;
        get.style.display = 'none';
      } catch (e) {
        const full = e instanceof DOMException && e.name === 'QuotaExceededError';
        status.textContent = full ? 'لا توجد مساحة كافية على الجهاز.' : 'انقطع التنزيل. تأكد من الإنترنت ثم أعد المحاولة، ولن يُعاد تنزيل الملفات المكتملة.';
        get.disabled = false;
        get.textContent = 'إعادة المحاولة';
        get.onclick = () => void openOfflinePanel();
      }
      bar.style.display = 'none';
    };
  } catch {
    status.textContent = 'تعذر الفحص. افتح التطبيق مرة وأنت متصل بالإنترنت ثم أعد المحاولة.';
  }
}

export function installPwa() {
  if (!isWebApp || !import.meta.env.PROD) return;
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register(new URL('sw.js', root())).then(() => {
      let seen = false;
      try { seen = !!localStorage.getItem(DISMISSED); } catch { /* private mode */ }
      if (!seen) void openOfflinePanel();
    }).catch(e => console.warn('Offline mode unavailable', e));
  });
}
