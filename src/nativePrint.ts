import { Capacitor, registerPlugin } from '@capacitor/core';

const Print = registerPlugin<{ print(): Promise<void> }>('Print');

/** Android and iOS WebViews ignore window.print(), so route it to the native Print plugin. */
export function installNativePrint() {
  if (!Capacitor.isNativePlatform()) return;
  window.print = () => void Print.print().catch(e => alert(`تعذرت الطباعة / Print failed: ${e.message}`));
}
