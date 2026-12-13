import ImageIO
import UIKit
import UniformTypeIdentifiers

/// "Kusina" in the share sheet. Saves a shared web link, or the first 4 photos (counting them all), into the App Group
/// folder, then opens Kusina, whose ShareInboxPlugin picks them up and opens Add a recipe with them.
class ShareViewController: UIViewController {
    static let group = "group.com.kimsantiago.kusina"
    static let maxPhotos = 4

    private let label = UILabel()
    private let done = UIButton(type: .system)

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        label.text = "Sending to Kusina…"
        label.numberOfLines = 0
        label.textAlignment = .center
        done.setTitle("Done", for: .normal)
        done.isHidden = true
        done.addTarget(self, action: #selector(finish), for: .touchUpInside)
        let stack = UIStackView(arrangedSubviews: [label, done])
        stack.axis = .vertical
        stack.spacing = 16
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            stack.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            stack.leadingAnchor.constraint(greaterThanOrEqualTo: view.leadingAnchor, constant: 24),
        ])
        Task { await save() }
    }

    private func save() async {
        guard let box = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: Self.group) else {
            return show("Kusina couldn't save this. Open Kusina and add it there.")
        }
        let inbox = box.appendingPathComponent("share-inbox", isDirectory: true)
        try? FileManager.default.removeItem(at: inbox)
        try? FileManager.default.createDirectory(at: inbox, withIntermediateDirectories: true)

        var url: String?
        var saved = 0
        var total = 0
        let providers = (extensionContext?.inputItems as? [NSExtensionItem] ?? []).flatMap { $0.attachments ?? [] }
        for p in providers {
            if p.hasItemConformingToTypeIdentifier(UTType.image.identifier) {
                total += 1
                guard saved < Self.maxPhotos, let jpeg = await jpeg(from: p) else { continue }
                saved += 1
                try? jpeg.write(to: inbox.appendingPathComponent("image-\(saved).jpg"))
            } else if url == nil, p.hasItemConformingToTypeIdentifier(UTType.url.identifier),
                      let u = webURL(try? await p.loadItem(forTypeIdentifier: UTType.url.identifier)) {
                url = u.absoluteString
            }
        }
        // Written last, so Kusina never picks up a share that is still being saved.
        let note: [String: Any] = ["url": url ?? NSNull(), "images": saved, "total": total, "at": Date().timeIntervalSince1970]
        guard saved > 0 || url != nil, let json = try? JSONSerialization.data(withJSONObject: note),
              (try? json.write(to: inbox.appendingPathComponent("share.json"), options: .atomic)) != nil else {
            return show("Kusina couldn't read this. Share a web link or photos.")
        }
        openKusina()
    }

    /// A web link, however the app hands it over: a URL, or the link as a string or as text data.
    private func webURL(_ item: NSSecureCoding?) -> URL? {
        var u = item as? URL
        if u == nil, let s = item as? String { u = URL(string: s.trimmingCharacters(in: .whitespacesAndNewlines)) }
        if u == nil, let d = item as? Data, let s = String(data: d, encoding: .utf8) {
            u = URL(string: s.trimmingCharacters(in: .whitespacesAndNewlines))
        }
        guard let u, let scheme = u.scheme?.lowercased(), scheme == "http" || scheme == "https" else { return nil }
        return u
    }

    /// Longest edge Kusina sends on (Add a recipe shrinks to this anyway): a share extension has little memory, and a
    /// 24-48 MP photo decoded whole would use most of it.
    static let maxEdge = 2576

    /// Any image the share gives (a file, raw data or a UIImage; HEIC, PNG or JPEG) as an upright JPEG, at most maxEdge.
    private func jpeg(from p: NSItemProvider) async -> Data? {
        let item = try? await p.loadItem(forTypeIdentifier: UTType.image.identifier)
        var source: CGImageSource?
        if let u = item as? URL { source = CGImageSourceCreateWithURL(u as CFURL, nil) }
        else if let d = item as? Data { source = CGImageSourceCreateWithData(d as CFData, nil) }
        if let source {
            // Reads a scaled-down copy straight from the file, turned the right way up, without decoding it full size.
            let options: [CFString: Any] = [
                kCGImageSourceCreateThumbnailFromImageAlways: true,
                kCGImageSourceCreateThumbnailWithTransform: true,
                kCGImageSourceThumbnailMaxPixelSize: Self.maxEdge,
            ]
            if let cg = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) {
                return UIImage(cgImage: cg).jpegData(compressionQuality: 0.85)
            }
        }
        // Some apps hand over a UIImage: already decoded, so just encode it.
        return (item as? UIImage)?.jpegData(compressionQuality: 0.85)
    }

    /// A share extension can't use UIApplication.shared; the app object is found up the responder chain.
    @MainActor private func openKusina() {
        guard let target = URL(string: "com.kimsantiago.kusina://share") else { return show("Saved. Open Kusina to add it.") }
        var r: UIResponder? = self
        while let next = r {
            if let app = next as? UIApplication {
                app.open(target, options: [:]) { ok in
                    DispatchQueue.main.async { ok ? self.finish() : self.show("Saved. Open Kusina to add it.") }
                }
                return
            }
            r = next.next
        }
        show("Saved. Open Kusina to add it.")
    }

    @MainActor private func show(_ text: String) {
        label.text = text
        done.isHidden = false
    }

    @objc private func finish() {
        extensionContext?.completeRequest(returningItems: nil, completionHandler: nil)
    }
}
