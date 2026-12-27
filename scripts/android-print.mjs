import { readFileSync, writeFileSync } from 'node:fs';
const dir = 'android/app/src/main/java/com/mathstudio/app';
writeFileSync(`${dir}/PrintPlugin.java`, `package com.mathstudio.app;

import android.content.Context;
import android.print.PrintAttributes;
import android.print.PrintManager;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "Print")
public class PrintPlugin extends Plugin {
    @PluginMethod
    public void print(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                PrintManager manager = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                manager.print("MathStudio", getBridge().getWebView().createPrintDocumentAdapter("MathStudio"), new PrintAttributes.Builder().build());
                call.resolve();
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        });
    }
}
`);
const main = `${dir}/MainActivity.java`;
let java = readFileSync(main, 'utf8');
if (!java.includes('PrintPlugin')) java = java.replace('super.onCreate(', 'registerPlugin(PrintPlugin.class);\n        super.onCreate(');
writeFileSync(main, java);
console.log('Android printing added.');
