import Capacitor

// The app's own plugins go in here; the ones from packages are found by themselves.
class MainViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(ContactsPlugin())
        bridge?.registerPluginInstance(SyncFilePlugin())
    }
}
