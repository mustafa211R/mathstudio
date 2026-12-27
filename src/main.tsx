import {Capacitor} from '@capacitor/core';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './fonts';
import './index.css';
import { installPwa } from './pwa';
import { installNativeDownloads } from './nativeFiles';
import { installNativePrint } from './nativePrint';

installNativeDownloads();
installNativePrint();
installPwa();

// iOS zooms the whole page when a field with small text gets focus.
if (Capacitor.getPlatform() === 'ios') {
  document.querySelector('meta[name="viewport"]')?.setAttribute('content', 'width=device-width, initial-scale=1.0, maximum-scale=1.0, viewport-fit=cover');
}

createRoot(document.getElementById('root')!).render(<App />);
