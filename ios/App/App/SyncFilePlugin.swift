import Capacitor
import UIKit
import UniformTypeIdentifiers

// The one locked sync file, wherever the person puts it (iCloud Drive, Google Drive, Dropbox). The app keeps a
// bookmark to that one file and can reach nothing else. The same shape as the Android plugin.
@objc(SyncFilePlugin)
public class SyncFilePlugin: CAPPlugin, CAPBridgedPlugin, UIDocumentPickerDelegate {
    public let identifier = "SyncFilePlugin"
    public let jsName = "SyncFile"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "pick", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "write", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "release", returnType: CAPPluginReturnPromise)
    ]
    private static let limit = 200 * 1024 * 1024
    private var waiting: CAPPluginCall?

    @objc func pick(_ call: CAPPluginCall) {
        let create = call.getBool("create", false)
        DispatchQueue.main.async {
            guard let host = self.bridge?.viewController else { call.reject("The file screen could not be opened."); return }
            self.waiting?.resolve()
            self.waiting = call
            let picker: UIDocumentPickerViewController
            if create {
                let blank = FileManager.default.temporaryDirectory.appendingPathComponent("TapDex.tapdexsync")
                try? FileManager.default.removeItem(at: blank)
                FileManager.default.createFile(atPath: blank.path, contents: Data())
                // Moved, not copied, so the app keeps its hold on the file where it lands.
                picker = UIDocumentPickerViewController(forExporting: [blank], asCopy: false)
            } else {
                picker = UIDocumentPickerViewController(forOpeningContentTypes: [.data])
            }
            picker.delegate = self
            host.present(picker, animated: true)
        }
    }

    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let call = waiting else { return }
        waiting = nil
        guard let url = urls.first else { call.resolve(); return }
        let held = url.startAccessingSecurityScopedResource()
        defer { if held { url.stopAccessingSecurityScopedResource() } }
        do {
            let mark = try url.bookmarkData()
            call.resolve(["uri": mark.base64EncodedString(), "name": url.lastPathComponent])
        } catch {
            call.reject("That place does not let the app open the file again later. Try another, such as iCloud Drive.")
        }
    }

    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        waiting?.resolve()
        waiting = nil
    }

    private func file(_ call: CAPPluginCall) -> URL? {
        guard let mark = Data(base64Encoded: call.getString("uri") ?? "") else { return nil }
        var stale = false
        return try? URL(resolvingBookmarkData: mark, bookmarkDataIsStale: &stale)
    }

    @objc func read(_ call: CAPPluginCall) {
        DispatchQueue.global(qos: .userInitiated).async {
            guard let url = self.file(call) else { call.resolve(["missing": true]); return }
            let held = url.startAccessingSecurityScopedResource()
            defer { if held { url.stopAccessingSecurityScopedResource() } }
            var failed: NSError?
            // Coordinated, so that a file still in the cloud is fetched first.
            NSFileCoordinator().coordinate(readingItemAt: url, options: [], error: &failed) { at in
                do {
                    let size = try at.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0
                    if size > SyncFilePlugin.limit { call.reject("That file is too big to be a sync file."); return }
                    call.resolve(["data": try Data(contentsOf: at).base64EncodedString()])
                } catch CocoaError.fileReadNoSuchFile {
                    call.resolve(["missing": true])
                } catch {
                    call.reject("The sync file could not be read. Is the phone online?")
                }
            }
            if failed != nil { call.reject("The sync file could not be read. Is the phone online?") }
        }
    }

    @objc func write(_ call: CAPPluginCall) {
        DispatchQueue.global(qos: .userInitiated).async {
            let sorry = "The sync file could not be written. Is the phone online?"
            guard let url = self.file(call), let data = Data(base64Encoded: call.getString("data") ?? "") else { call.reject(sorry); return }
            let held = url.startAccessingSecurityScopedResource()
            defer { if held { url.stopAccessingSecurityScopedResource() } }
            var failed: NSError?
            NSFileCoordinator().coordinate(writingItemAt: url, options: .forReplacing, error: &failed) { at in
                do { try data.write(to: at); call.resolve() } catch { call.reject(sorry) }
            }
            if failed != nil { call.reject(sorry) }
        }
    }

    // A bookmark needs no giving back.
    @objc func release(_ call: CAPPluginCall) { call.resolve() }
}
