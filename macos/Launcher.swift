import Cocoa

final class Launcher: NSObject, NSApplicationDelegate {
    let server = Process()
    let output = Pipe()
    let dashboard = URL(string: "http://127.0.0.1:8765/")!
    let termination = DispatchSource.makeSignalSource(signal: SIGTERM, queue: .main)
    var ready = false
    var quitting = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        let menu = NSMenu()
        let item = menu.addItem(withTitle: "Branchview", action: nil, keyEquivalent: "")
        let actions = NSMenu()
        actions.addItem(withTitle: "Open dashboard", action: #selector(showDashboard), keyEquivalent: "o").target = self
        actions.addItem(withTitle: "Quit Branchview", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        item.submenu = actions
        NSApp.mainMenu = menu

        server.executableURL = Bundle.main.executableURL!.deletingLastPathComponent().appendingPathComponent("BranchviewServer")
        server.arguments = ["--no-browser"]
        server.standardOutput = output
        server.standardInput = FileHandle.nullDevice
        server.terminationHandler = { _ in
            DispatchQueue.main.async {
                if !self.quitting { self.fail() }
            }
        }
        do { try server.run() } catch { fail(); return }
        signal(SIGTERM, SIG_IGN)
        termination.setEventHandler { NSApp.terminate(nil) }
        termination.resume()
        // Wait for this child to bind successfully before opening the browser.
        DispatchQueue.global().async {
            var buffer = Data()
            while true {
                let bytes = self.output.fileHandleForReading.availableData
                if bytes.isEmpty { break }
                buffer.append(bytes)
                if buffer.range(of: Data("Branchview is at http://127.0.0.1:8765/".utf8)) != nil {
                    DispatchQueue.main.async {
                        self.ready = true
                        self.showDashboard()
                    }
                    while !self.output.fileHandleForReading.availableData.isEmpty {}
                    break
                }
            }
        }
    }

    @objc func showDashboard() {
        if ready && server.isRunning { NSWorkspace.shared.open(dashboard) }
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        showDashboard()
        return true
    }

    func fail() {
        let alert = NSAlert()
        alert.messageText = "Branchview could not run"
        alert.informativeText = "Check that port 8765 is free and that your Branchview workspace is writable with valid settings."
        NSApp.activate(ignoringOtherApps: true)
        alert.runModal()
        NSApp.terminate(nil)
    }

    func applicationWillTerminate(_ notification: Notification) {
        quitting = true
        if server.isRunning { server.terminate(); server.waitUntilExit() }
    }
}

let app = NSApplication.shared
let launcher = Launcher()
app.delegate = launcher
app.setActivationPolicy(.regular)
app.run()
