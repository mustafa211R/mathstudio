import UIKit
import Capacitor

class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(PrintPlugin())
    }
}

/// window.print() for the app: opens the iOS print sheet (which can also save as PDF).
@objc(PrintPlugin)
public class PrintPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PrintPlugin"
    public let jsName = "Print"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "print", returnType: CAPPluginReturnPromise)
    ]

    @objc func print(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let webView = self.bridge?.webView, let view = self.bridge?.viewController?.view else {
                call.reject("No web view")
                return
            }
            let controller = UIPrintInteractionController.shared
            let info = UIPrintInfo(dictionary: nil)
            info.jobName = "MathStudio"
            info.outputType = .general
            controller.printInfo = info
            controller.printFormatter = webView.viewPrintFormatter()

            let shown: Bool
            if UIDevice.current.userInterfaceIdiom == .pad {
                let anchor = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
                shown = controller.present(from: anchor, in: view, animated: true, completionHandler: nil)
            } else {
                shown = controller.present(animated: true, completionHandler: nil)
            }
            if shown { call.resolve() } else { call.reject("Printing is not available") }
        }
    }
}
