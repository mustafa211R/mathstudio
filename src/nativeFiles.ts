import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { isIosHomeScreen } from './pwa';

/** iOS: keep a copy in the app's Documents folder (visible in Files), then open the share sheet. */
async function saveIos(base64: string, file: string) {
  const { uri } = await Filesystem.writeFile({ path: `MathStudio/${file}`, data: base64, directory: Directory.Documents, recursive: true });
  try {
    await Share.share({ title: file, files: [uri] });
  } catch (e) {
    // Closing the share sheet is not an error: the file is already saved.
    if (!/cancel/i.test(e instanceof Error ? e.message : String(e))) throw e;
  }
}

/** Android WebView ignores <a download>, so exports are written to Download/MathStudio instead. */
async function save(data: Promise<Blob>, name: string) {
  try {
    const blob = await data;
    const base64 = await new Promise<string>((ok, fail) => {
      const r = new FileReader();
      r.onload = () => ok(String(r.result).split(',')[1] ?? '');
      r.onerror = () => fail(r.error);
      r.readAsDataURL(blob);
    });
    const safe = name.replace(/[\\/:*?"<>|]/g, '_');
    const dot = safe.lastIndexOf('.');
    const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 17);
    const file = dot > 0 ? `${safe.slice(0, dot)}-${stamp}${safe.slice(dot)}` : `${safe}-${stamp}`;
    if (Capacitor.getPlatform() === 'ios') return await saveIos(base64, file);
    // Needed on Android 10 and older; newer versions may reject the request, so ignore that.
    await Filesystem.requestPermissions().catch(() => undefined);
    await Filesystem.writeFile({ path: `Download/MathStudio/${file}`, data: base64, directory: Directory.ExternalStorage, recursive: true });
    alert(`تم الحفظ / Saved: Download/MathStudio/${file}`);
  } catch (e) {
    alert(`تعذر الحفظ / Save failed: ${e instanceof Error ? e.message : e}`);
  }
}

/** iPhone home-screen web app: <a download> is unreliable there, so use the share sheet ("Save to Files"). */
async function shareWeb(data: Promise<Blob>, name: string) {
  try {
    const blob = await data;
    const files = [new File([blob], name, { type: blob.type || 'application/octet-stream' })];
    if (!navigator.canShare?.({ files })) throw new Error('هذا النوع لا يمكن مشاركته / This file type cannot be shared');
    try {
      await navigator.share({ files });
    } catch (e) {
      if ((e as Error).name === 'NotAllowedError') offerShare(files);
      else if ((e as Error).name !== 'AbortError') throw e;
    }
  } catch (e) {
    alert(`تعذر الحفظ / Save failed: ${e instanceof Error ? e.message : e}`);
  }
}

/** iOS only opens the share sheet right after a tap; large exports need a second one. */
function offerShare(files: File[]) {
  const button = document.createElement('button');
  button.textContent = `حفظ الملف / Save ${files[0].name}`;
  button.style.cssText = 'position:fixed;left:16px;right:16px;bottom:64px;z-index:30000;padding:14px;border:0;border-radius:12px;background:#3b82f6;color:#fff;font:600 15px system-ui';
  button.onclick = () => { button.remove(); void navigator.share({ files }).catch(() => undefined); };
  document.body.appendChild(button);
}

export function installNativeDownloads() {
  if (!Capacitor.isNativePlatform() && !isIosHomeScreen()) return;
  const keep = Capacitor.isNativePlatform() ? save : shareWeb;
  // fetch() starts at once, before the caller revokes the blob URL.
  const handle = (a: HTMLAnchorElement) => void keep(fetch(a.href).then(r => r.blob()), a.download || 'file');
  const patch = (win: Window & typeof globalThis) => {
    const proto = win.HTMLAnchorElement.prototype;
    const click = proto.click;
    proto.click = function () { if (this.hasAttribute('download')) handle(this); else click.call(this); };
    win.document.addEventListener('click', e => {
      const a = (e.target as Element).closest?.('a[download]');
      if (a) { e.preventDefault(); handle(a as HTMLAnchorElement); }
    }, true);
  };
  patch(window);
  // The Image Lab runs in a same-origin iframe and calls this hook.
  (window as any).__patchDownloads = patch;
}
