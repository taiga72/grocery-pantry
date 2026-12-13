import Capacitor

/// The app's web view, with the plugins that live in this project registered (Main.storyboard uses this class).
class MainViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(WebAuthPlugin())
        bridge?.registerPluginInstance(ShareInboxPlugin())
    }
}
