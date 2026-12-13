import AuthenticationServices
import Capacitor

/// Sign-in with a provider such as Google. Google refuses to run inside an app's own web view, so this opens
/// Apple's sign-in sheet (a real Safari page) and hands back the address it finished on. The web side calls it
/// as the "WebAuth" plugin (src/lib/nativeAuth.ts).
@objc(WebAuthPlugin)
public class WebAuthPlugin: CAPPlugin, CAPBridgedPlugin, ASWebAuthenticationPresentationContextProviding {
    public let identifier = "WebAuthPlugin"
    public let jsName = "WebAuth"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise)
    ]

    private var session: ASWebAuthenticationSession?

    /// Opens `url` and resolves with the `callbackScheme://…` address the provider redirected to.
    @objc func start(_ call: CAPPluginCall) {
        guard let url = URL(string: call.getString("url") ?? ""), let scheme = call.getString("callbackScheme") else {
            call.reject("A url and a callbackScheme are required.")
            return
        }
        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            let session = ASWebAuthenticationSession(url: url, callbackURLScheme: scheme) { [weak self] callback, error in
                self?.session = nil
                if let callback = callback {
                    call.resolve(["url": callback.absoluteString])
                } else if (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin {
                    call.reject("Sign-in was cancelled.", "cancelled")
                } else {
                    call.reject(error?.localizedDescription ?? "Sign-in didn’t finish.")
                }
            }
            session.presentationContextProvider = self
            self.session = session
            if !session.start() { call.reject("Couldn’t open the sign-in page.") }
        }
    }

    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        return bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }
}
