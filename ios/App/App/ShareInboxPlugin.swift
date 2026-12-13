import Capacitor
import Foundation

/// Hands the web side what the share sheet (KusinaShare) left in the App Group folder, then empties the folder.
/// Resolves {found: false}, or {found: true, url, images: [base64 JPEG], total, at} (at: Unix seconds).
@objc(ShareInboxPlugin)
public class ShareInboxPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ShareInboxPlugin"
    public let jsName = "ShareInbox"
    public let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "take", returnType: CAPPluginReturnPromise)]

    @objc func take(_ call: CAPPluginCall) {
        guard let box = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group.com.kimsantiago.kusina") else {
            return call.resolve(["found": false])
        }
        let inbox = box.appendingPathComponent("share-inbox", isDirectory: true)
        guard let data = try? Data(contentsOf: inbox.appendingPathComponent("share.json")),
              let note = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            return call.resolve(["found": false])
        }
        let count = note["images"] as? Int ?? 0
        let images = (0..<count).compactMap { i in
            (try? Data(contentsOf: inbox.appendingPathComponent("image-\(i + 1).jpg")))?.base64EncodedString()
        }
        try? FileManager.default.removeItem(at: inbox)
        call.resolve([
            "found": true,
            "url": note["url"] as? String ?? NSNull(),
            "images": images,
            "total": note["total"] as? Int ?? images.count,
            "at": note["at"] as? Double ?? 0,
        ])
    }
}
